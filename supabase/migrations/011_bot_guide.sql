-- Бекер гайд (?start=bashtoo) жана 5 билдирүүлүк чынжыр. Ким келгенин жана эмне жөнөтүлгөнүн сервер гана көрөт.
create table if not exists public.tg_subs (
  telegram_id bigint primary key,
  source text not null,
  started_at timestamptz not null default now(),
  step smallint not null default 0,            -- акыркы жөнөтүлгөн билдирүү (0 = гайд гана)
  next_at timestamptz,                         -- кийинкиси качан; null = жөнөтүлбөйт
  status text not null default 'active' check (status in ('active', 'paid', 'stopped', 'blocked', 'done')),
  tried_at timestamptz                         -- «Байкап көрдүм» басылган
);
alter table public.tg_subs enable row level security;
revoke all on public.tg_subs from public, anon, authenticated;
grant select, insert, update, delete on public.tg_subs to service_role;
create index if not exists tg_subs_due on public.tg_subs (next_at) where status = 'active';

-- Ар бир билдирүү бир адамга бир гана жолу: ачкыч (адам, кадам)
create table if not exists public.tg_sub_sends (
  telegram_id bigint not null references public.tg_subs (telegram_id) on delete cascade,
  step smallint not null,
  at timestamptz not null default now(),
  result text not null default 'claimed',      -- claimed | sent | blocked | failed
  primary key (telegram_id, step)
);
alter table public.tg_sub_sends enable row level security;
revoke all on public.tg_sub_sends from public, anon, authenticated;
grant select, insert, update, delete on public.tg_sub_sends to service_role;

-- 1, 3, 5, 8, 12-күн, Бишкек убактысы менен 19:00
create or replace function private.tg_drip_at(p_start timestamptz, p_step int)
returns timestamptz language sql stable set search_path = '' as $$
  select (((p_start at time zone 'Asia/Bishkek')::date + (array[1, 3, 5, 8, 12])[p_step]) + time '19:00') at time zone 'Asia/Bishkek'
$$;

create or replace function private.tg_paid(p_tg bigint)
returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.tg_links l join public.enrollments e on e.user_id = l.user_id where l.telegram_id = p_tg and e.level > 0)
$$;

-- Биринчи «Старт» жазылат; кайра басса эч нерсе өзгөрбөйт
create or replace function public.tg_sub_start(p_tg bigint, p_source text)
returns void language sql security definer set search_path = '' as $$
  insert into public.tg_subs (telegram_id, source, status, next_at)
  select p_tg, p_source, case when p.paid then 'paid' else 'active' end, case when p.paid then null else private.tg_drip_at(now(), 1) end
  from (select private.tg_paid(p_tg) as paid) p
  on conflict (telegram_id) do nothing
$$;

-- Убактысы келгендерди бөлүп алат. Адегенде белгиленет, анан жөнөтүлөт: катар иштеген эки чакыруу бир адамды албайт.
create or replace function public.tg_drip_claim(p_limit int)
returns table (telegram_id bigint, step smallint) language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  update public.tg_subs s set status = 'paid', next_at = null
    where s.status = 'active' and s.next_at <= now() and private.tg_paid(s.telegram_id);
  return query
  with due as (
    select s.telegram_id from public.tg_subs s
    where s.status = 'active' and s.next_at <= now() and s.step < 5
    order by s.next_at limit p_limit for update skip locked
  ), upd as (
    update public.tg_subs s set
      step = s.step + 1,
      status = case when s.step + 1 = 5 then 'done' else 'active' end,
      -- сервер бир нече күн иштебей калса да, күнүнө бирден ашык билдирүү кетпейт
      next_at = case when s.step + 1 = 5 then null else greatest(
        private.tg_drip_at(s.started_at, s.step + 2),
        (((now() at time zone 'Asia/Bishkek')::date + 1) + time '19:00') at time zone 'Asia/Bishkek') end
    from due where s.telegram_id = due.telegram_id
    returning s.telegram_id, s.step
  )
  insert into public.tg_sub_sends as x (telegram_id, step) select u.telegram_id, u.step from upd u returning x.telegram_id, x.step;
end $$;

-- sent | blocked | failed | retry (Telegram так кабыл албаса: кадам кайтарылат, кийинки чакырууда жөнөтүлөт)
create or replace function public.tg_drip_result(p_tg bigint, p_step int, p_result text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_result = 'retry' then
    delete from public.tg_sub_sends where telegram_id = p_tg and step = p_step;
    update public.tg_subs set step = p_step - 1,
      next_at = case when status in ('active', 'done') then now() end,
      status = case when status = 'done' then 'active' else status end
      where telegram_id = p_tg and step = p_step;
    return;
  end if;
  update public.tg_sub_sends set result = p_result, at = now() where telegram_id = p_tg and step = p_step;
  if p_result = 'blocked' then
    update public.tg_subs set status = 'blocked', next_at = null where telegram_id = p_tg;
  end if;
end $$;

-- Эсеп: канча келди, канчасы сатып алды, кайсы билдирүүдөн кийин (0 = гайддан кийин дароо)
create or replace view public.tg_funnel with (security_invoker = true) as
select s.telegram_id, s.source, s.started_at, s.status, s.step, s.tried_at, b.bought_at,
  case when b.bought_at is not null then coalesce((select max(x.step) from public.tg_sub_sends x where x.telegram_id = s.telegram_id and x.result = 'sent' and x.at <= b.bought_at), 0) end as bought_after_step
from public.tg_subs s
left join lateral (
  select min(e.granted_at) as bought_at from public.tg_links l join public.enrollments e on e.user_id = l.user_id
  where l.telegram_id = s.telegram_id and e.level > 0 and e.granted_at >= s.started_at
) b on true;
revoke all on public.tg_funnel from public, anon, authenticated;
grant select on public.tg_funnel to service_role;

revoke all on function private.tg_drip_at(timestamptz, int), private.tg_paid(bigint), public.tg_sub_start(bigint, text), public.tg_drip_claim(int), public.tg_drip_result(bigint, int, text) from public, anon, authenticated;
grant execute on function public.tg_sub_start(bigint, text), public.tg_drip_claim(int), public.tg_drip_result(bigint, int, text) to service_role;
