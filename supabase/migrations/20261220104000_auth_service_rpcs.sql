-- Phase 2 Task 1: service_role-only RPCs bridging public API to private.staff_pins and private.auth_attempts.
-- EXECUTE is explicitly revoked from public, anon, and authenticated.

create or replace function public.admin_get_staff_auth(p_phone text)
returns table (
  staff_id uuid,
  store_id uuid,
  user_id uuid,
  name text,
  role text,
  is_active boolean,
  pin_hash text,
  failed_attempts integer,
  lockout_count integer,
  locked_until timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    s.id as staff_id,
    s.store_id,
    s.user_id,
    s.name,
    s.role,
    s.is_active,
    p.pin_hash,
    coalesce(p.failed_attempts, 0) as failed_attempts,
    coalesce(p.lockout_count, 0) as lockout_count,
    p.locked_until
  from public.staff s
  left join private.staff_pins p on p.staff_id = s.id
  where s.phone = p_phone
  limit 1;
$$;

create or replace function public.admin_count_recent_auth_failures(
  p_phone text,
  p_ip text,
  p_phone_window_minutes integer default 15,
  p_ip_window_minutes integer default 60
)
returns table (
  phone_ip_failures integer,
  ip_failures integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (
      select count(*)::integer
      from private.auth_attempts a
      where a.phone = p_phone
        and a.ip_address = p_ip
        and a.succeeded = false
        and a.created_at >= now() - make_interval(mins => p_phone_window_minutes)
    ) as phone_ip_failures,
    (
      select count(*)::integer
      from private.auth_attempts a
      where a.ip_address = p_ip
        and a.succeeded = false
        and a.created_at >= now() - make_interval(mins => p_ip_window_minutes)
    ) as ip_failures;
$$;

create or replace function public.admin_record_auth_attempt(
  p_phone text,
  p_ip text,
  p_succeeded boolean
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.auth_attempts (phone, ip_address, succeeded)
  values (p_phone, p_ip, p_succeeded);
$$;

create or replace function public.admin_record_pin_failure(p_staff_id uuid)
returns table (
  failed_attempts integer,
  remaining_attempts integer,
  locked_until timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_failed integer;
  v_lockouts integer;
  v_locked_until timestamptz;
begin
  select p.failed_attempts, p.lockout_count, p.locked_until
    into v_failed, v_lockouts, v_locked_until
    from private.staff_pins p
   where p.staff_id = p_staff_id
   for update;

  if not found then
    return query select 0, 0, null::timestamptz;
    return;
  end if;

  if v_locked_until is not null and v_locked_until > now() then
    return query select v_failed, 0, v_locked_until;
    return;
  end if;

  v_failed := v_failed + 1;

  if v_failed >= 5 then
    v_lockouts := v_lockouts + 1;
    v_locked_until := now() + case when v_lockouts <= 1 then interval '15 minutes' else interval '60 minutes' end;
    v_failed := 0;

    update private.staff_pins
       set failed_attempts = v_failed,
           lockout_count = v_lockouts,
           locked_until = v_locked_until,
           updated_at = now()
     where staff_id = p_staff_id;

    return query select v_failed, 0, v_locked_until;
    return;
  end if;

  update private.staff_pins
     set failed_attempts = v_failed,
         locked_until = null,
         updated_at = now()
   where staff_id = p_staff_id;

  return query select v_failed, (5 - v_failed), null::timestamptz;
end;
$$;

create or replace function public.admin_reset_pin_failures(p_staff_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.staff_pins
     set failed_attempts = 0,
         lockout_count = 0,
         locked_until = null,
         updated_at = now()
   where staff_id = p_staff_id;
$$;

create or replace function public.admin_upsert_staff_pin(
  p_staff_id uuid,
  p_pin_hash text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.staff_pins (staff_id, pin_hash, failed_attempts, lockout_count, locked_until, updated_at)
  values (p_staff_id, p_pin_hash, 0, 0, null, now())
  on conflict (staff_id) do update
    set pin_hash = excluded.pin_hash,
        failed_attempts = 0,
        lockout_count = 0,
        locked_until = null,
        updated_at = now();
$$;

revoke execute on function public.admin_get_staff_auth(text) from public, anon, authenticated;
revoke execute on function public.admin_count_recent_auth_failures(text, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.admin_record_auth_attempt(text, text, boolean) from public, anon, authenticated;
revoke execute on function public.admin_record_pin_failure(uuid) from public, anon, authenticated;
revoke execute on function public.admin_reset_pin_failures(uuid) from public, anon, authenticated;
revoke execute on function public.admin_upsert_staff_pin(uuid, text) from public, anon, authenticated;

grant execute on function public.admin_get_staff_auth(text) to service_role;
grant execute on function public.admin_count_recent_auth_failures(text, text, integer, integer) to service_role;
grant execute on function public.admin_record_auth_attempt(text, text, boolean) to service_role;
grant execute on function public.admin_record_pin_failure(uuid) to service_role;
grant execute on function public.admin_reset_pin_failures(uuid) to service_role;
grant execute on function public.admin_upsert_staff_pin(uuid, text) to service_role;

