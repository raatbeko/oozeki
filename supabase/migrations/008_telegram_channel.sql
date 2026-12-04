-- Курстун жабык Telegram-каналы: бот сайттагы аккаунтту Telegram менен байлайт жана төлөгөндөрдүн арызын гана кабыл алат.
alter table public.courses add column if not exists tg_chat_id bigint;

create table if not exists public.tg_links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  telegram_id bigint not null unique,
  username text,
  linked_at timestamptz not null default now()
);
alter table public.tg_links enable row level security;
create policy "own tg link" on public.tg_links for select using (user_id = auth.uid() or private.is_admin());

-- /start үчүн бир жолку коддор (сервер гана окуйт)
create table if not exists public.tg_tokens (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.tg_tokens enable row level security;

-- Бот админ болгон каналдар (админкада тандоо үчүн)
create table if not exists public.tg_chats (
  id bigint primary key,
  title text,
  is_admin boolean not null default true,
  updated_at timestamptz not null default now()
);
alter table public.tg_chats enable row level security;
