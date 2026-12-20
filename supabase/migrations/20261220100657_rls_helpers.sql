-- Phase 1 Task 4 (ordered before policies): Security-definer RLS helper functions
-- All helpers enforce is_active = true so deactivated staff lose access immediately.
-- Fixed search_path = '' prevents search_path hijacking.

create or replace function public.current_store_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.store_id
    from public.staff s
   where s.user_id = (select auth.uid())
     and s.is_active = true
   limit 1;
$$;

create or replace function public.current_staff_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
    from public.staff s
   where s.user_id = (select auth.uid())
     and s.is_active = true
   limit 1;
$$;

create or replace function public.current_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.role
    from public.staff s
   where s.user_id = (select auth.uid())
     and s.is_active = true
   limit 1;
$$;

create or replace function public.has_permission(permission_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select
        case permission_name
          when 'edit_price' then s.role = 'owner' or (s.role = 'manager' and s.can_edit_price)
          when 'can_edit_price' then s.role = 'owner' or (s.role = 'manager' and s.can_edit_price)
          when 'void' then s.role = 'owner' or (s.role = 'manager' and s.can_void)
          when 'can_void' then s.role = 'owner' or (s.role = 'manager' and s.can_void)
          when 'discount' then s.role = 'owner' or s.can_discount
          when 'can_discount' then s.role = 'owner' or s.can_discount
          when 'view_reports' then s.role = 'owner' or s.can_view_reports
          when 'can_view_reports' then s.role = 'owner' or s.can_view_reports
          else false
        end
      from public.staff s
      where s.user_id = (select auth.uid())
        and s.is_active = true
      limit 1
    ),
    false
  );
$$;

revoke execute on function public.current_store_id() from public, anon;
revoke execute on function public.current_staff_id() from public, anon;
revoke execute on function public.current_staff_role() from public, anon;
revoke execute on function public.has_permission(text) from public, anon;

grant execute on function public.current_store_id() to authenticated, service_role;
grant execute on function public.current_staff_id() to authenticated, service_role;
grant execute on function public.current_staff_role() to authenticated, service_role;
grant execute on function public.has_permission(text) to authenticated, service_role;

