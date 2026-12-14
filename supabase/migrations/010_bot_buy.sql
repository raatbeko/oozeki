-- Курсту боттон сатып алуу: бот ачкан аккаунтту (почтасыз) кийин сайттагы аккаунтка кошуу.
-- telegram_id коюлса — код ушул Telegram'дын «Ооба, байлоо» ырастоосун күтүп турат.
alter table public.tg_tokens add column if not exists telegram_id bigint;

create or replace function public.tg_merge(p_token text, p_tg bigint)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_to uuid;
  v_from uuid;
begin
  delete from public.tg_tokens where token = p_token and telegram_id = p_tg and expires_at > now() returning user_id into v_to;
  if v_to is null then return 'expired'; end if;

  select user_id into v_from from public.tg_links where telegram_id = p_tg for update;
  if v_from is null then return 'no_link'; end if;
  if v_from = v_to then return 'same'; end if;
  -- Бот ачкан аккаунт гана кошулат: белгини сервер гана коёт (app_metadata)
  if not exists (select 1 from auth.users where id = v_from and raw_app_meta_data ->> 'tg_bot' = 'true') then return 'not_bot'; end if;
  if exists (select 1 from public.tg_links where user_id = v_to) then return 'has_tg'; end if;

  -- Ушул учурда келген Finik webhook'у кезек күтөт, анан жаңы ээсин көрөт
  perform 1 from public.finik_orders where user_id = v_from for update;
  update public.finik_orders set user_id = v_to where user_id = v_from;
  update public.payments set user_id = v_to where user_id = v_from;
  update public.chat_messages set user_id = v_to where user_id = v_from;
  insert into public.enrollments as e (user_id, course_id, level, payment_id, granted_by, granted_at)
    select v_to, course_id, level, payment_id, granted_by, granted_at from public.enrollments where user_id = v_from
    on conflict (user_id, course_id) do update
      set level = excluded.level, payment_id = excluded.payment_id, granted_by = excluded.granted_by, granted_at = excluded.granted_at
      where e.level < excluded.level;
  update public.lesson_progress p set user_id = v_to where user_id = v_from
    and not exists (select 1 from public.lesson_progress x where x.user_id = v_to and x.lesson_id = p.lesson_id);
  update public.homework h set user_id = v_to where user_id = v_from
    and not exists (select 1 from public.homework x where x.user_id = v_to and x.lesson_id = h.lesson_id);
  update public.tg_links set user_id = v_to, linked_at = now() where telegram_id = p_tg;
  delete from auth.users where id = v_from; -- калганы cascade менен өчөт
  return 'merged';
end $$;
revoke all on function public.tg_merge(text, bigint) from public, anon, authenticated;
grant execute on function public.tg_merge(text, bigint) to service_role;
