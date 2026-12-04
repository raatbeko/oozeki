-- Finik онлайн-төлөмү. payments таблицасы өзгөрбөйт: ийгиликтүү төлөм ага 'approved' болуп түшөт,
-- txn_id 'finik:…' деп башталат (админкада ушундан таанылат).
create table public.finik_orders (
  id uuid primary key,                         -- Finik'ке кеткен PaymentId
  user_id uuid not null references auth.users (id) on delete cascade,
  course_id text not null references public.courses (id),
  tariff_id uuid not null references public.tariffs (id),
  level int not null,
  amount int not null check (amount > 0),      -- сом
  env text not null check (env in ('beta', 'prod')),
  status text not null default 'created' check (status in ('created', 'failed', 'paid', 'review')),
  pay_url text,
  expires_at timestamptz not null,
  payment_id uuid references public.payments (id) on delete set null,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index finik_orders_user_idx on public.finik_orders (user_id, course_id, created_at desc);

-- Ар бир webhook бир жолу гана иштетилет
create table public.finik_events (
  env text not null,
  event_id text not null,
  order_id uuid not null,                      -- атайын FK жок: белгисиз заказ да сакталат
  transaction_id text not null,
  amount numeric not null,
  result text not null,
  created_at timestamptz not null default now(),
  primary key (env, event_id)
);
create index finik_events_created_idx on public.finik_events (created_at desc);

-- Браузер бул таблицаларды көрбөйт жана жазбайт: сервер гана
alter table public.finik_orders enable row level security;
alter table public.finik_events enable row level security;
revoke all on public.finik_orders, public.finik_events from anon, authenticated;
grant select, insert, update on public.finik_orders, public.finik_events to service_role;

-- Кол тамгасы текшерилген webhook'ту бир транзакцияда иштетет.
create or replace function public.finik_settle(
  p_env text, p_event text, p_txn text, p_order uuid, p_amount numeric, p_account_ok boolean
) returns text language plpgsql security definer set search_path = '' as $$
declare
  o public.finik_orders%rowtype;
  v_result text;
  v_level int;
  v_payment uuid;
begin
  insert into public.finik_events (env, event_id, order_id, transaction_id, amount, result)
  values (p_env, p_event, p_order, p_txn, p_amount, 'processing')
  on conflict do nothing;
  if not found then return 'duplicate'; end if;

  select * into o from public.finik_orders where id = p_order and env = p_env for update;
  if not found then
    v_result := 'unknown_order';
  elsif o.status = 'paid' then
    v_result := 'double_paid';
  elsif not coalesce(p_account_ok, false) then
    v_result := 'account_missing';
  elsif p_amount is distinct from o.amount::numeric then
    v_result := 'amount_mismatch';
  elsif p_env = 'beta' then
    -- Сыноо төлөмү эч качан курс ачпайт жана кирешеге кошулбайт
    update public.finik_orders set status = 'paid', paid_at = now() where id = o.id;
    v_result := 'test_ok';
  else
    -- Бир адамдын бир курс боюнча эки төлөмү кезек менен иштетилет
    perform pg_advisory_xact_lock(hashtextextended(o.user_id::text || '|' || o.course_id, 0));
    select level into v_level from public.enrollments where user_id = o.user_id and course_id = o.course_id;
    v_result := case when coalesce(v_level, 0) >= o.level then 'already_open' else 'granted' end;

    insert into public.payments (user_id, course_id, tariff_id, amount_expected, txn_id, status, reviewed_at)
    values (o.user_id, o.course_id, o.tariff_id, o.amount, 'finik:' || o.id::text, 'approved', now())
    returning id into v_payment;

    if v_result = 'granted' then
      insert into public.enrollments as e (user_id, course_id, level, payment_id, granted_at)
      values (o.user_id, o.course_id, o.level, v_payment, now())
      on conflict (user_id, course_id) do update
        set level = excluded.level, payment_id = excluded.payment_id, granted_by = null, granted_at = excluded.granted_at
        where e.level < excluded.level;
      insert into public.chat_messages (user_id, course_id, role, content)
      values (o.user_id, o.course_id, 'assistant', '🎉 Төлөм ырасталды — курс ачылды! / Оплата подтверждена — курс открыт!');
    end if;
    update public.finik_orders set status = 'paid', paid_at = now(), payment_id = v_payment where id = o.id;
  end if;

  if v_result in ('account_missing', 'amount_mismatch') then
    update public.finik_orders set status = 'review' where id = o.id;
  end if;
  update public.finik_events set result = v_result where env = p_env and event_id = p_event;
  return v_result;
end $$;
revoke all on function public.finik_settle(text, text, text, uuid, numeric, boolean) from public, anon, authenticated;
grant execute on function public.finik_settle(text, text, text, uuid, numeric, boolean) to service_role;
