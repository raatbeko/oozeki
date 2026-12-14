-- Чынжырды күн сайын 19:00–19:50 (Бишкек) ар 10 мүнөттө чакырат: бир адамга күнүнө бирден ашык кетпейт (tg_drip_claim).
-- Сыр ушул жерде түзүлөт жана Vault'та гана турат: кодго да, Vercel'ге да жазылбайт.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'tg_drip_secret', 'pg_cron -> /api/telegram')
where not exists (select 1 from vault.secrets where name = 'tg_drip_secret');

create or replace function public.tg_drip_ok(p_secret text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select extensions.digest(p_secret, 'sha256') = extensions.digest(decrypted_secret, 'sha256') from vault.decrypted_secrets where name = 'tg_drip_secret'), false)
$$;
revoke all on function public.tg_drip_ok(text) from public, anon, authenticated;
grant execute on function public.tg_drip_ok(text) to service_role;

create or replace function private.tg_drip_call()
returns bigint language sql security definer set search_path = '' as $$
  select net.http_post(
    url := 'https://oozeki.app/api/telegram',
    headers := jsonb_build_object('content-type', 'application/json', 'x-drip-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'tg_drip_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000)
$$;
revoke all on function private.tg_drip_call() from public, anon, authenticated;

select cron.schedule('tg-drip', '*/10 13 * * *', 'select private.tg_drip_call()');
