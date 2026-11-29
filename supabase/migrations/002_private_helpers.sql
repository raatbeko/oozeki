-- Служебные функции — в закрытую схему private: RLS'те иштейт, бирок /rest/v1/rpc аркылуу чакырылбайт.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

create or replace function private.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;

create or replace function private.can_view_lesson(p_lesson uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.lessons l
    join public.modules m on m.id = l.module_id
    join public.courses c on c.id = m.course_id
    left join public.enrollments e on e.course_id = m.course_id and e.user_id = auth.uid()
    where l.id = p_lesson
      and (
        private.is_admin()
        or (l.published and c.published and (l.is_free_preview or e.level >= m.required_level))
      )
  )
$$;
revoke all on function private.is_admin() from public;
revoke all on function private.can_view_lesson(uuid) from public;
grant execute on function private.is_admin() to anon, authenticated;
grant execute on function private.can_view_lesson(uuid) to anon, authenticated;

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for select using (id = auth.uid() or private.is_admin());
drop policy if exists "published courses" on public.courses;
create policy "published courses" on public.courses for select using (published or private.is_admin());
drop policy if exists "active tariffs" on public.tariffs;
create policy "active tariffs" on public.tariffs for select using (
  (active and exists (select 1 from public.courses c where c.id = course_id and c.published)) or private.is_admin()
);
drop policy if exists "modules of published" on public.modules;
create policy "modules of published" on public.modules for select using (
  exists (select 1 from public.courses c where c.id = course_id and c.published) or private.is_admin()
);
drop policy if exists "lessons of published" on public.lessons;
create policy "lessons of published" on public.lessons for select using (
  (published and exists (
    select 1 from public.modules m join public.courses c on c.id = m.course_id
    where m.id = module_id and c.published
  )) or private.is_admin()
);
drop policy if exists "content if access" on public.lesson_content;
create policy "content if access" on public.lesson_content for select using (private.can_view_lesson(lesson_id));
drop policy if exists "own payments" on public.payments;
create policy "own payments" on public.payments for select using (user_id = auth.uid() or private.is_admin());
drop policy if exists "own enrollments" on public.enrollments;
create policy "own enrollments" on public.enrollments for select using (user_id = auth.uid() or private.is_admin());
drop policy if exists "own chat" on public.chat_messages;
create policy "own chat" on public.chat_messages for select using (user_id = auth.uid() or private.is_admin());

drop function if exists public.can_view_lesson(uuid);
drop function if exists public.is_admin();

drop policy if exists "no access" on public.rate_counters;
create policy "no access" on public.rate_counters for select using (false);
