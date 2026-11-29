-- Курстар платформасы: колдонуучулар, курстар, тарифтер, сабактар, төлөмдөр, жеткиликтүүлүк.
-- Эреже: кардар (браузер) бул таблицаларга эч нерсе жазбайт. Бардык жазуу — сервер аркылуу
-- (Vercel функциялары, SUPABASE_SECRET_KEY). Браузер RLS боюнча өзүнө тиешелүүнү гана окуйт.

-- ── Профиль ─────────────────────────────────────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- Жаңы колдонуучу кирээри менен профиль түзүлөт (Google'дон аты, сүрөтү).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    new.email,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'), 80),
    -- Google'дун сүрөтү гана (башка дарек — админкада трекинг-пиксель болуп калбасын)
    case when new.raw_user_meta_data ->> 'avatar_url' like 'https://lh3.googleusercontent.com/%'
      then new.raw_user_meta_data ->> 'avatar_url' end
  )
  on conflict (id) do nothing;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Мурунтан бар колдонуучулар үчүн профиль.
insert into public.profiles (id, email, full_name, avatar_url)
select u.id, u.email,
  left(coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'), 80),
  case when u.raw_user_meta_data ->> 'avatar_url' like 'https://lh3.googleusercontent.com/%' then u.raw_user_meta_data ->> 'avatar_url' end
from auth.users u
on conflict (id) do nothing;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

-- ── Курс, тариф, модуль, сабак ──────────────────────────
create table if not exists public.courses (
  id text primary key,                       -- slug: 'claude-code'
  title_ky text not null,
  title_ru text not null,
  description_ky text not null default '',
  description_ru text not null default '',
  cover_url text,
  published boolean not null default false,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.tariffs (
  id uuid primary key default gen_random_uuid(),
  course_id text not null references public.courses (id) on delete cascade,
  level int not null check (level between 1 and 9),
  title_ky text not null,
  title_ru text not null,
  price_som int not null check (price_som >= 0),
  features_ky text[] not null default '{}',
  features_ru text[] not null default '{}',
  active boolean not null default true,
  unique (course_id, level)
);

create table if not exists public.modules (
  id uuid primary key default gen_random_uuid(),
  course_id text not null references public.courses (id) on delete cascade,
  title_ky text not null,
  title_ru text not null,
  sort int not null default 0,
  required_level int not null default 1   -- ушул деңгээлдеги тариф же жогору ачат
);

-- Сабактын «витринасы»: аталышы, узактыгы — программада баарына көрүнөт.
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules (id) on delete cascade,
  title_ky text not null,
  title_ru text not null,
  duration_min int,
  sort int not null default 0,
  is_free_preview boolean not null default false,
  published boolean not null default true
);

-- Сабактын мазмуну (текст, видео) — өзүнчө таблица, жеткиликтүүлүк болсо гана окулат.
create table if not exists public.lesson_content (
  lesson_id uuid primary key references public.lessons (id) on delete cascade,
  body_ky text not null default '',
  body_ru text not null default '',
  video_id text,                              -- Bunny Stream / YouTube ID
  video_provider text not null default 'bunny' check (video_provider in ('bunny', 'youtube')),
  files jsonb not null default '[]'           -- [{ "name": "...", "url": "..." }]
);

-- ── Төлөм жана жеткиликтүүлүк ───────────────────────────
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id text not null references public.courses (id),
  tariff_id uuid not null references public.tariffs (id),
  amount_expected int not null,
  receipt_path text,                          -- storage: receipts/<user>/<file>
  receipt_hash text,
  extracted jsonb,                            -- ЖИ чектен окуганы: сумма, дата, алуучу, txn_id
  ai_flags text[] not null default '{}',      -- 'amount_mismatch', 'duplicate', 'unreadable', ...
  txn_id text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reject_reason text,
  reviewed_by uuid references auth.users (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists payments_txn_unique on public.payments (txn_id) where txn_id is not null and status <> 'rejected';
-- Бир курска бир эле учурда бир гана текшерилүүчү чек
create unique index if not exists payments_one_pending on public.payments (user_id, course_id) where status = 'pending';
create index if not exists payments_status_idx on public.payments (status, created_at desc);

create table if not exists public.enrollments (
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id text not null references public.courses (id) on delete cascade,
  level int not null,
  payment_id uuid references public.payments (id),
  granted_by uuid references auth.users (id),
  granted_at timestamptz not null default now(),
  primary key (user_id, course_id)
);

create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id text not null references public.courses (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  attachment_path text,
  created_at timestamptz not null default now()
);
create index if not exists chat_messages_user_idx on public.chat_messages (user_id, course_id, created_at);

-- Сабакты көрө алабы: бекер превью же курска жетиштүү деңгээл.
create or replace function public.can_view_lesson(p_lesson uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.lessons l
    join public.modules m on m.id = l.module_id
    join public.courses c on c.id = m.course_id
    left join public.enrollments e on e.course_id = m.course_id and e.user_id = auth.uid()
    where l.id = p_lesson
      and (
        public.is_admin()
        or (l.published and c.published and (l.is_free_preview or e.level >= m.required_level))
      )
  )
$$;

-- ── Лимиттер (атомардуу эсептегич; сервер гана чакырат) ──
create table if not exists public.rate_counters (
  user_id uuid not null,
  bucket text not null,
  window_start timestamptz not null default now(),
  count int not null default 0,
  primary key (user_id, bucket)
);

create or replace function public.hit_rate(p_user uuid, p_bucket text, p_window_sec int, p_limit int)
returns boolean language plpgsql security definer set search_path = public as $$
declare c int;
begin
  insert into public.rate_counters as r (user_id, bucket, window_start, count)
  values (p_user, p_bucket, now(), 1)
  on conflict (user_id, bucket) do update set
    count = case when r.window_start < now() - make_interval(secs => p_window_sec) then 1 else r.count + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_sec) then now() else r.window_start end
  returning count into c;
  return c <= p_limit;
end $$;
revoke execute on function public.hit_rate(uuid, text, int, int) from public, anon, authenticated;

-- ── RLS ─────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.tariffs enable row level security;
alter table public.modules enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_content enable row level security;
alter table public.payments enable row level security;
alter table public.enrollments enable row level security;
alter table public.chat_messages enable row level security;
alter table public.rate_counters enable row level security;

-- Браузер эч нерсе жазбайт: жазуу укугу такыр жок (кийин кокус «update own» саясаты кошулса да is_admin ачылбасын).
revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;
revoke all on public.rate_counters from anon, authenticated;
-- Төлөмдөн студент абалын гана көрөт: ЖИ эмне окуганы жана белгилер — админге гана (сервер аркылуу).
revoke select on public.payments from anon, authenticated;
grant select (id, user_id, course_id, tariff_id, amount_expected, status, reject_reason, created_at) on public.payments to authenticated;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select using (id = auth.uid() or public.is_admin());

drop policy if exists "published courses" on public.courses;
create policy "published courses" on public.courses for select using (published or public.is_admin());

drop policy if exists "active tariffs" on public.tariffs;
create policy "active tariffs" on public.tariffs for select using (
  (active and exists (select 1 from public.courses c where c.id = course_id and c.published)) or public.is_admin()
);

drop policy if exists "modules of published" on public.modules;
create policy "modules of published" on public.modules for select using (
  exists (select 1 from public.courses c where c.id = course_id and c.published) or public.is_admin()
);

drop policy if exists "lessons of published" on public.lessons;
create policy "lessons of published" on public.lessons for select using (
  (published and exists (
    select 1 from public.modules m join public.courses c on c.id = m.course_id
    where m.id = module_id and c.published
  )) or public.is_admin()
);

drop policy if exists "content if access" on public.lesson_content;
create policy "content if access" on public.lesson_content for select using (public.can_view_lesson(lesson_id));

drop policy if exists "own payments" on public.payments;
create policy "own payments" on public.payments for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "own enrollments" on public.enrollments;
create policy "own enrollments" on public.enrollments for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists "own chat" on public.chat_messages;
create policy "own chat" on public.chat_messages for select using (user_id = auth.uid() or public.is_admin());

-- ── Чектер үчүн жабык bucket ────────────────────────────
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;
-- Политика жок: чекти сервер жүктөйт жана админге убактылуу (signed) шилтеме менен көрсөтөт.

-- ── Үлгү курс (шаблон) ──────────────────────────────────
insert into public.courses (id, title_ky, title_ru, description_ky, description_ru, published, sort)
values ('claude-code', 'Claude Code нөлдөн', 'Claude Code с нуля',
  'Программист болбосоң да, Claude Code менен сайт, бот жана монтаж жасаганды үйрөнөсүң.',
  'Даже если ты не программист, научишься делать с Claude Code сайты, ботов и монтаж.',
  false, 1)
on conflict (id) do nothing;

insert into public.tariffs (course_id, level, title_ky, title_ru, price_som, features_ky, features_ru)
values ('claude-code', 1, 'Негизги', 'Базовый', 1990,
  array['Бардык негизги сабактар', 'Жабык Telegram-топ'],
  array['Все основные уроки', 'Закрытая Telegram-группа'])
on conflict (course_id, level) do nothing;
