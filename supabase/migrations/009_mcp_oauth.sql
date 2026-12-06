-- MCP сервери үчүн OAuth 2.1 (Claude'го «Коннектор кошуу» → oozeki аккаунту менен кирүү).
-- Кодтор жана токендер sha256-хэш катары гана сакталат. RLS күйүк, саясат жок → сервер (secret key) гана колдонот.

create table if not exists public.oauth_clients (
  id text primary key,
  name text,
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);

create table if not exists public.oauth_codes (
  code_hash text primary key,
  client_id text not null references public.oauth_clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  redirect_uri text not null,
  challenge text not null,
  expires_at timestamptz not null
);

create table if not exists public.oauth_tokens (
  token_hash text primary key,
  kind text not null check (kind in ('access', 'refresh')),
  client_id text not null references public.oauth_clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists oauth_tokens_user_idx on public.oauth_tokens(user_id);

alter table public.oauth_clients enable row level security;
alter table public.oauth_codes enable row level security;
alter table public.oauth_tokens enable row level security;
