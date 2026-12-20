-- Phase 2 Task 2: Atomic owner+store+pin bootstrap RPC and signup rate-limit check.
-- service_role-only; EXECUTE revoked from public, anon, and authenticated.

create or replace function public.admin_create_store_with_owner(
  p_user_id uuid,
  p_owner_name text,
  p_owner_phone text,
  p_pin_hash text,
  p_store_name text,
  p_address text,
  p_store_phone text
)
returns table (
  store_id uuid,
  staff_id uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
begin
  insert into public.stores (name, address, phone)
  values (p_store_name, coalesce(p_address, ''), p_store_phone)
  returning id into v_store_id;

  insert into public.staff (
    store_id,
    user_id,
    name,
    phone,
    role,
    can_edit_price,
    can_void,
    can_discount,
    can_view_reports,
    is_active
  )
  values (
    v_store_id,
    p_user_id,
    p_owner_name,
    p_owner_phone,
    'owner',
    true,
    true,
    true,
    true,
    true
  )
  returning id into v_staff_id;

  insert into private.staff_pins (
    staff_id,
    pin_hash,
    failed_attempts,
    lockout_count,
    locked_until,
    updated_at
  )
  values (v_staff_id, p_pin_hash, 0, 0, null, now());

  return query select v_store_id, v_staff_id;
end;
$$;

create or replace function public.admin_count_recent_signup_attempts(
  p_ip text,
  p_window_minutes integer default 60
)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from private.auth_attempts a
  where a.phone like 'signup:%'
    and a.ip_address = p_ip
    and a.created_at >= now() - make_interval(mins => p_window_minutes);
$$;

revoke execute on function public.admin_create_store_with_owner(uuid, text, text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.admin_count_recent_signup_attempts(text, integer) from public, anon, authenticated;

grant execute on function public.admin_create_store_with_owner(uuid, text, text, text, text, text, text) to service_role;
grant execute on function public.admin_count_recent_signup_attempts(text, integer) to service_role;

