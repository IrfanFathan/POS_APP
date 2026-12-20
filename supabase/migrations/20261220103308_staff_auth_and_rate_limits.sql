-- Phase 2 Task 1: Private PIN auth storage, rate-limiting table, global staff phone uniqueness,
-- and revoking direct authenticated INSERT on public.staff (staff onboarding moves server-side).

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

-- Enforce globally unique staff phone so login only requires phone + 4-digit PIN
alter table public.staff drop constraint if exists staff_store_phone_unique;
alter table public.staff add constraint staff_phone_unique unique (phone);

-- Close Security Finding #3: revoke direct INSERT on public.staff from authenticated
drop policy if exists staff_insert_owner on public.staff;
revoke insert on public.staff from authenticated;

-- Mirror storage path depth/traversal checks on UPDATE for symmetry with INSERT
drop policy if exists product_images_update_manager on storage.objects;
create policy product_images_update_manager
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select public.current_store_id()::text)
    and (select public.current_staff_role()) in ('owner', 'manager')
  )
  with check (
    bucket_id = 'product-images'
    and name !~ '\.\.'
    and array_length(storage.foldername(name), 1) = 1
    and (storage.foldername(name))[1] = (select public.current_store_id()::text)
    and (select public.current_staff_role()) in ('owner', 'manager')
  );

-- Private PIN credentials & lockout state (never accessible to anon or authenticated)
create table private.staff_pins (
  staff_id uuid primary key references public.staff(id) on delete cascade,
  pin_hash text not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  lockout_count integer not null default 0 check (lockout_count >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table private.staff_pins enable row level security;
revoke all on public.staff from public, anon;
revoke all on private.staff_pins from public, anon, authenticated;
grant select, insert, update, delete on private.staff_pins to service_role;

-- Private auth attempt log for IP + phone sliding-window throttling
create table private.auth_attempts (
  id bigserial primary key,
  phone text not null,
  ip_address text not null,
  succeeded boolean not null default false,
  created_at timestamptz not null default now()
);

create index auth_attempts_phone_ip_created_idx
  on private.auth_attempts (phone, ip_address, created_at desc);

create index auth_attempts_ip_created_idx
  on private.auth_attempts (ip_address, created_at desc);

alter table private.auth_attempts enable row level security;
revoke all on private.auth_attempts from public, anon, authenticated;
revoke all on sequence private.auth_attempts_id_seq from public, anon, authenticated;
grant select, insert, delete on private.auth_attempts to service_role;
grant usage, select on sequence private.auth_attempts_id_seq to service_role;

