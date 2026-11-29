-- Окуучу чекти алмаштырса — мурунку төлөм «cancelled» болот (тарыхта калат, кезектен чыгат).
alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check check (status in ('pending', 'approved', 'rejected', 'cancelled'));
drop index if exists public.payments_txn_unique;
create unique index payments_txn_unique on public.payments (txn_id) where txn_id is not null and status not in ('rejected', 'cancelled');
