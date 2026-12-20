-- Phase 2 Task 4: Atomic service_role RPC for owner-initiated staff invitations.
-- Inserts both public.staff and private.staff_pins in one transaction.
-- Only manager or cashier roles can be created via invite.

create or replace function public.admin_create_staff_with_pin(
  p_store_id uuid,
  p_user_id uuid,
  p_name text,
  p_phone text,
  p_role text,
  p_pin_hash text,
  p_can_edit_price boolean default false,
  p_can_void boolean default false,
  p_can_discount boolean default false,
  p_can_view_reports boolean default false
)
returns table (
  staff_id uuid,
  store_id uuid,
  user_id uuid,
  name text,
  phone text,
  role text,
  can_edit_price boolean,
  can_void boolean,
  can_discount boolean,
  can_view_reports boolean,
  is_active boolean
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff_id uuid;
  v_can_edit_price boolean;
  v_can_void boolean;
  v_can_discount boolean;
  v_can_view_reports boolean;
begin
  if p_role not in ('manager', 'cashier') then
    raise exception 'Invite role must be manager or cashier'
      using errcode = '22023';
  end if;

  if length(btrim(coalesce(p_pin_hash, ''))) = 0 then
    raise exception 'PIN hash is required'
      using errcode = '22023';
  end if;

  v_can_edit_price := case when p_role = 'cashier' then false else coalesce(p_can_edit_price, false) end;
  v_can_void := case when p_role = 'cashier' then false else coalesce(p_can_void, false) end;
  v_can_discount := coalesce(p_can_discount, false);
  v_can_view_reports := case when p_role = 'cashier' then false else coalesce(p_can_view_reports, false) end;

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
    p_store_id,
    p_user_id,
    btrim(p_name),
    p_phone,
    p_role,
    v_can_edit_price,
    v_can_void,
    v_can_discount,
    v_can_view_reports,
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

  return query
  select
    s.id,
    s.store_id,
    s.user_id,
    s.name,
    s.phone,
    s.role,
    s.can_edit_price,
    s.can_void,
    s.can_discount,
    s.can_view_reports,
    s.is_active
  from public.staff s
  where s.id = v_staff_id;
end;
$$;

revoke execute on function public.admin_create_staff_with_pin(uuid, uuid, text, text, text, text, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.admin_create_staff_with_pin(uuid, uuid, text, text, text, text, boolean, boolean, boolean, boolean) to service_role;

