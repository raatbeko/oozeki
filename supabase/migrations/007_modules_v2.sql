-- Курс модулдарга бөлүнөт: ар бир модулда 4–5 кыска видео, үй тапшырма жана кошумча сабактар.

-- Пункттун түрү (иконка ушундан), подгруппа («Кошумча сабактар») жана секунд менен узактык
alter table public.lessons
  add column if not exists kind text not null default 'video' check (kind in ('video', 'homework', 'qa')),
  add column if not exists section text check (char_length(section) <= 60),
  add column if not exists duration_sec int check (duration_sec between 0 and 36000);

-- Видеонун таймкоддору: [{ "t": 135, "ky": "…", "ru": "…" }]
alter table public.lesson_content
  add column if not exists chapters jsonb not null default '[]'::jsonb;

-- Көрүлгөн видеолор / аткарылган тапшырмалар
create table if not exists public.lesson_progress (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
alter table public.lesson_progress enable row level security;
create policy "own progress read" on public.lesson_progress for select using (user_id = auth.uid() or private.is_admin());
create policy "own progress add" on public.lesson_progress for insert with check (user_id = auth.uid() and private.can_view_lesson(lesson_id));
create policy "own progress remove" on public.lesson_progress for delete using (user_id = auth.uid());

-- Үй тапшырмалар: бир сабакка бир жооп (кайра жөнөтсө — жаңыланат). Жазуу /api/homework аркылуу гана.
create table if not exists public.homework (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  body text not null default '' check (char_length(body) <= 4000),
  image_path text,
  status text not null default 'sent' check (status in ('sent', 'accepted', 'returned')),
  comment text check (char_length(comment) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (user_id, lesson_id)
);
create index if not exists homework_status_idx on public.homework (status, updated_at desc);
alter table public.homework enable row level security;
create policy "own homework read" on public.homework for select using (user_id = auth.uid() or private.is_admin());

-- Скриншоттор үчүн жабык bucket (шилтеме сервер аркылуу, убактылуу)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('homework', 'homework', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
