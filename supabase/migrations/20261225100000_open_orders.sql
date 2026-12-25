-- Open Orders for Butchering Workflow
-- Adds mutable orders / order_items, append-only order_events, daily per-store token counters,
-- staff open-order permissions, live-weight vs final-weight pricing basis, optimistic locking,
-- order completion into immutable sales via create_sale, and order reporting.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Store settings: timezone, default pricing basis, wait-time thresholds, Order Ready WhatsApp template
alter table public.stores
  add column if not exists timezone text not null default 'Asia/Kolkata',
  add column if not exists default_pricing_basis text not null default 'final_weight',
  add column if not exists order_warn_minutes integer not null default 10,
  add column if not exists order_urgent_minutes integer not null default 20,
  add column if not exists whatsapp_ready_template text not null default '';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'stores_default_pricing_basis_check'
       and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores
      add constraint stores_default_pricing_basis_check
      check (default_pricing_basis in ('live_weight', 'final_weight'));
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'stores_order_wait_thresholds_check'
       and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores
      add constraint stores_order_wait_thresholds_check
      check (
        order_warn_minutes >= 1
        and order_warn_minutes <= 120
        and order_urgent_minutes > order_warn_minutes
        and order_urgent_minutes <= 240
      );
  end if;

  if not exists (
    select 1 from pg_constraint
     where conname = 'stores_whatsapp_ready_len_check'
       and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores
      add constraint stores_whatsapp_ready_len_check
      check (char_length(whatsapp_ready_template) <= 500);
  end if;
end $$;

create or replace function public.guard_store_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.timezone is null
     or pg_catalog.length(pg_catalog.btrim(new.timezone)) = 0
     or not exists (
       select 1
         from pg_catalog.pg_timezone_names tz
        where tz.name = new.timezone
     ) then
    raise exception 'Invalid store timezone: %', coalesce(new.timezone, 'NULL')
      using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_store_timezone() from public, anon, authenticated;

drop trigger if exists trg_stores_guard_timezone on public.stores;
create trigger trg_stores_guard_timezone
  before insert or update of timezone on public.stores
  for each row
  execute function public.guard_store_timezone();

-- 2. Optional per-product pricing_basis override (null inherits store default_pricing_basis)
alter table public.products
  add column if not exists pricing_basis text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'products_pricing_basis_check'
       and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_pricing_basis_check
      check (pricing_basis is null or pricing_basis in ('live_weight', 'final_weight'));
  end if;
end $$;

-- 3. Staff open-order permissions (create order, mark ready, change final weight, cancel)
alter table public.staff
  add column if not exists can_create_order boolean not null default true,
  add column if not exists can_mark_ready boolean not null default false,
  add column if not exists can_edit_order_weight boolean not null default true,
  add column if not exists can_cancel_order boolean not null default false;

update public.staff
   set can_create_order = true,
       can_mark_ready = case when role in ('owner', 'manager') then true else false end,
       can_edit_order_weight = true,
       can_cancel_order = case when role in ('owner', 'manager') then true else false end;

alter table public.staff
  drop constraint if exists staff_owner_permissions_check;

alter table public.staff
  add constraint staff_owner_permissions_check check (
    role <> 'owner'
    or (
      can_edit_price
      and can_void
      and can_discount
      and can_view_reports
      and can_create_order
      and can_mark_ready
      and can_edit_order_weight
      and can_cancel_order
    )
  );

-- Ensure owner inserts omitting the new open-order flags stay backward-compatible with legacy callers/tests
create or replace function public.default_owner_open_order_permissions()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role = 'owner' then
    new.can_create_order := true;
    new.can_mark_ready := true;
    new.can_edit_order_weight := true;
    new.can_cancel_order := true;
  end if;
  return new;
end;
$$;

revoke execute on function public.default_owner_open_order_permissions() from public, anon, authenticated;

drop trigger if exists trg_staff_default_owner_open_order_perms on public.staff;
create trigger trg_staff_default_owner_open_order_perms
  before insert on public.staff
  for each row
  execute function public.default_owner_open_order_permissions();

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
          when 'view_reports' then s.role = 'owner' or (s.role = 'manager' and s.can_view_reports)
          when 'can_view_reports' then s.role = 'owner' or (s.role = 'manager' and s.can_view_reports)
          when 'create_order' then s.role = 'owner' or s.can_create_order
          when 'can_create_order' then s.role = 'owner' or s.can_create_order
          when 'mark_order_ready' then s.role = 'owner' or s.can_mark_ready
          when 'can_mark_ready' then s.role = 'owner' or s.can_mark_ready
          when 'edit_order_weight' then s.role = 'owner' or s.can_edit_order_weight
          when 'can_edit_order_weight' then s.role = 'owner' or s.can_edit_order_weight
          when 'cancel_order' then s.role = 'owner' or s.can_cancel_order
          when 'can_cancel_order' then s.role = 'owner' or s.can_cancel_order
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

revoke execute on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated, service_role;

-- Update admin_create_store_with_owner to explicitly set all 8 owner permission flags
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
    can_create_order,
    can_mark_ready,
    can_edit_order_weight,
    can_cancel_order,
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

revoke execute on function public.admin_create_store_with_owner(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_create_store_with_owner(uuid, text, text, text, text, text, text) to service_role;

-- Update admin_create_staff_with_pin cleanly (backward-compatible defaults for new permissions)
drop function if exists public.admin_create_staff_with_pin(uuid, uuid, text, text, text, text, boolean, boolean, boolean, boolean);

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
  p_can_view_reports boolean default false,
  p_can_create_order boolean default true,
  p_can_mark_ready boolean default false,
  p_can_edit_order_weight boolean default true,
  p_can_cancel_order boolean default false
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
  can_create_order boolean,
  can_mark_ready boolean,
  can_edit_order_weight boolean,
  can_cancel_order boolean,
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
  v_can_create_order boolean;
  v_can_mark_ready boolean;
  v_can_edit_order_weight boolean;
  v_can_cancel_order boolean;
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
  v_can_create_order := coalesce(p_can_create_order, true);
  v_can_mark_ready := coalesce(p_can_mark_ready, false);
  v_can_edit_order_weight := coalesce(p_can_edit_order_weight, true);
  v_can_cancel_order := coalesce(p_can_cancel_order, false);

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
    can_create_order,
    can_mark_ready,
    can_edit_order_weight,
    can_cancel_order,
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
    v_can_create_order,
    v_can_mark_ready,
    v_can_edit_order_weight,
    v_can_cancel_order,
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
    s.can_create_order,
    s.can_mark_ready,
    s.can_edit_order_weight,
    s.can_cancel_order,
    s.is_active
  from public.staff s
  where s.id = v_staff_id;
end;
$$;

revoke execute on function public.admin_create_staff_with_pin(uuid, uuid, text, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.admin_create_staff_with_pin(uuid, uuid, text, text, text, text, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean) to service_role;

-- 4. Isolated daily token counter per store (zero direct client access)
create table public.store_token_counters (
  store_id uuid primary key references public.stores(id) on delete restrict,
  token_date date not null,
  last_token_no integer not null default 0 check (last_token_no >= 0),
  updated_at timestamptz not null default now()
);

alter table public.store_token_counters enable row level security;
revoke all on public.store_token_counters from public, anon, authenticated;

-- 5. Orders, order_items, and append-only order_events
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  token_no integer not null check (token_no > 0),
  token_date date not null,
  status text not null default 'new' check (status in ('new', 'preparing', 'ready', 'completed', 'cancelled')),
  version integer not null default 1 check (version >= 1),
  customer_id uuid,
  created_by uuid not null,
  prepared_by uuid,
  completed_by uuid,
  cancelled_by uuid,
  sale_id uuid,
  subtotal_paise integer not null default 0 check (subtotal_paise >= 0),
  discount_paise integer not null default 0 check (discount_paise >= 0 and discount_paise <= subtotal_paise),
  total_paise integer not null default 0 check (total_paise = subtotal_paise - discount_paise),
  notes text not null default '' check (char_length(notes) <= 200),
  cancel_reason text,
  is_waste boolean not null default false,
  preparing_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  idempotency_key uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_store_id_id_unique unique (store_id, id),
  constraint orders_store_token_unique unique (store_id, token_date, token_no),
  constraint orders_store_customer_fkey
    foreign key (store_id, customer_id)
    references public.customers(store_id, id)
    on delete restrict,
  constraint orders_store_created_by_fkey
    foreign key (store_id, created_by)
    references public.staff(store_id, id)
    on delete restrict,
  constraint orders_store_prepared_by_fkey
    foreign key (store_id, prepared_by)
    references public.staff(store_id, id)
    on delete restrict,
  constraint orders_store_completed_by_fkey
    foreign key (store_id, completed_by)
    references public.staff(store_id, id)
    on delete restrict,
  constraint orders_store_cancelled_by_fkey
    foreign key (store_id, cancelled_by)
    references public.staff(store_id, id)
    on delete restrict,
  constraint orders_store_sale_fkey
    foreign key (store_id, sale_id)
    references public.sales(store_id, id)
    on delete restrict,
  constraint orders_completed_fields_check
    check (
      (status = 'completed' and sale_id is not null and completed_at is not null and completed_by is not null)
      or (status <> 'completed' and sale_id is null and completed_at is null and completed_by is null)
    ),
  constraint orders_cancelled_fields_check
    check (
      (
        status = 'cancelled'
        and cancelled_at is not null
        and cancelled_by is not null
        and cancel_reason is not null
        and length(btrim(cancel_reason)) > 0
        and char_length(cancel_reason) <= 200
      )
      or (
        status <> 'cancelled'
        and cancelled_at is null
        and cancelled_by is null
        and cancel_reason is null
        and is_waste = false
      )
    )
);

alter table public.orders enable row level security;

create unique index orders_store_sale_unique_idx
  on public.orders (store_id, sale_id)
  where sale_id is not null;

create unique index orders_store_idempotency_key_idx
  on public.orders (store_id, idempotency_key)
  where idempotency_key is not null;

create index orders_store_active_idx
  on public.orders (store_id, created_at asc)
  where status in ('new', 'preparing', 'ready');

create index orders_store_created_idx
  on public.orders (store_id, created_at desc);

create index orders_store_customer_idx
  on public.orders (store_id, customer_id, created_at desc)
  where customer_id is not null;

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  order_id uuid not null,
  product_id uuid not null,
  product_name text not null check (length(btrim(product_name)) > 0),
  unit text not null check (unit in ('kg', 'piece', 'pack')),
  unit_price_paise integer not null check (unit_price_paise >= 0),
  pricing_basis text not null default 'final_weight' check (pricing_basis in ('live_weight', 'final_weight')),
  planned_quantity integer not null check (planned_quantity > 0 and planned_quantity <= 500000),
  final_quantity integer check (final_quantity is null or (final_quantity > 0 and final_quantity <= 500000)),
  line_total_paise integer not null check (line_total_paise >= 0),
  options jsonb not null default '{}'::jsonb check (jsonb_typeof(options) = 'object' and octet_length(options::text) <= 1024),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint order_items_store_id_id_unique unique (store_id, id),
  constraint order_items_store_order_fkey
    foreign key (store_id, order_id)
    references public.orders(store_id, id)
    on delete restrict,
  constraint order_items_store_product_fkey
    foreign key (store_id, product_id)
    references public.products(store_id, id)
    on delete restrict
);

alter table public.order_items enable row level security;

create index order_items_store_order_idx
  on public.order_items (store_id, order_id, created_at asc);

create index order_items_store_product_idx
  on public.order_items (store_id, product_id);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  order_id uuid not null,
  staff_id uuid not null,
  event_type text not null check (event_type in ('created', 'items_updated', 'weight_updated', 'status_changed', 'completed', 'cancelled')),
  from_status text check (from_status is null or from_status in ('new', 'preparing', 'ready', 'completed', 'cancelled')),
  to_status text not null check (to_status in ('new', 'preparing', 'ready', 'completed', 'cancelled')),
  reason text check (reason is null or char_length(reason) <= 200),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object' and octet_length(metadata::text) <= 2048),
  created_at timestamptz not null default now(),
  constraint order_events_store_order_fkey
    foreign key (store_id, order_id)
    references public.orders(store_id, id)
    on delete restrict,
  constraint order_events_store_staff_fkey
    foreign key (store_id, staff_id)
    references public.staff(store_id, id)
    on delete restrict
);

alter table public.order_events enable row level security;

create index order_events_store_order_created_idx
  on public.order_events (store_id, order_id, created_at asc);

-- Link optional immutable order_id on public.sales (null for quick checkouts)
alter table public.sales
  add column if not exists order_id uuid;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'sales_store_order_fkey'
       and conrelid = 'public.sales'::regclass
  ) then
    alter table public.sales
      add constraint sales_store_order_fkey
      foreign key (store_id, order_id)
      references public.orders(store_id, id)
      on delete restrict;
  end if;
end $$;

create unique index if not exists sales_store_order_id_unique_idx
  on public.sales (store_id, order_id)
  where order_id is not null;

-- 6. Grants & RLS policies for orders, order_items, order_events
revoke delete on public.orders from public, anon, authenticated;
revoke update, delete on public.order_events from public, anon, authenticated;

grant select, insert, update on public.orders to authenticated;
grant select, insert, update, delete on public.order_items to authenticated;
grant select, insert on public.order_events to authenticated;

create policy orders_select_store
  on public.orders
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

create policy orders_insert_store
  on public.orders
  for insert
  to authenticated
  with check (
    store_id = (select public.current_store_id())
    and created_by = (select public.current_staff_id())
    and status = 'new'
    and (select public.has_permission('create_order'))
    and (discount_paise = 0 or (select public.has_permission('discount')))
  );

create policy orders_update_store
  on public.orders
  for update
  to authenticated
  using (
    store_id = (select public.current_store_id())
  )
  with check (
    store_id = (select public.current_store_id())
  );

create policy order_items_select_store
  on public.order_items
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

create policy order_items_insert_store
  on public.order_items
  for insert
  to authenticated
  with check (
    store_id = (select public.current_store_id())
    and exists (
      select 1
        from public.orders o
       where o.store_id = (select public.current_store_id())
         and o.id = public.order_items.order_id
         and o.status = 'new'
    )
  );

create policy order_items_update_store
  on public.order_items
  for update
  to authenticated
  using (
    store_id = (select public.current_store_id())
    and exists (
      select 1
        from public.orders o
       where o.store_id = (select public.current_store_id())
         and o.id = public.order_items.order_id
         and o.status in ('new', 'preparing', 'ready')
    )
  )
  with check (
    store_id = (select public.current_store_id())
  );

create policy order_items_delete_store
  on public.order_items
  for delete
  to authenticated
  using (
    store_id = (select public.current_store_id())
    and exists (
      select 1
        from public.orders o
       where o.store_id = (select public.current_store_id())
         and o.id = public.order_items.order_id
         and o.status = 'new'
    )
  );

create policy order_events_select_store
  on public.order_events
  for select
  to authenticated
  using (store_id = (select public.current_store_id()));

create policy order_events_insert_store
  on public.order_events
  for insert
  to authenticated
  with check (
    store_id = (select public.current_store_id())
    and staff_id = (select public.current_staff_id())
    and exists (
      select 1
        from public.orders o
       where o.store_id = (select public.current_store_id())
         and o.id = public.order_events.order_id
    )
  );

-- 7. Triggers on orders, order_items, order_events
create trigger trg_orders_force_created_at
  before insert on public.orders
  for each row
  execute function public.force_created_at_now();

create trigger trg_order_items_force_created_at
  before insert on public.order_items
  for each row
  execute function public.force_created_at_now();

create trigger trg_order_events_force_created_at
  before insert on public.order_events
  for each row
  execute function public.force_created_at_now();

create trigger trg_order_events_append_only
  before update or delete on public.order_events
  for each row
  execute function public.prevent_append_only_mutation();

-- Hardened BEFORE INSERT trigger assigning daily per-store token_no in store timezone
create or replace function public.assign_order_token_no()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_timezone text;
  v_today date;
begin
  if (select auth.uid()) is not null
     and new.store_id is distinct from public.current_store_id() then
    raise exception 'Cannot insert order for another store'
      using errcode = '42501';
  end if;

  if new.token_no is not null or new.token_date is not null then
    raise exception 'token_no and token_date are server-assigned and cannot be supplied by clients'
      using errcode = '42501';
  end if;

  select st.timezone
    into v_timezone
    from public.stores st
   where st.id = new.store_id;

  if not found then
    raise exception 'Store not found'
      using errcode = '23503';
  end if;

  v_today := (pg_catalog.now() at time zone v_timezone)::date;

  insert into public.store_token_counters (store_id, token_date, last_token_no, updated_at)
  values (new.store_id, v_today, 1, pg_catalog.now())
  on conflict (store_id) do update
    set last_token_no = case
          when public.store_token_counters.token_date = excluded.token_date
            then public.store_token_counters.last_token_no + 1
          else 1
        end,
        token_date = excluded.token_date,
        updated_at = pg_catalog.now()
  returning token_date, last_token_no
  into new.token_date, new.token_no;

  return new;
end;
$$;

revoke all on function public.assign_order_token_no() from public, anon, authenticated;

create trigger trg_orders_assign_token_no
  before insert on public.orders
  for each row
  execute function public.assign_order_token_no();

-- Guard orders lifecycle, optimistic version increment, permissions, and terminal immutability
create or replace function public.guard_orders_invariants()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'orders cannot be deleted; cancel instead'
      using errcode = '42501';
  end if;

  if old.status in ('completed', 'cancelled') then
    raise exception 'Completed and cancelled orders are immutable'
      using errcode = '42501';
  end if;

  if new.id is distinct from old.id
     or new.store_id is distinct from old.store_id
     or new.token_no is distinct from old.token_no
     or new.token_date is distinct from old.token_date
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at
     or new.idempotency_key is distinct from old.idempotency_key then
    raise exception 'Order identity fields cannot be modified'
      using errcode = '42501';
  end if;

  if new.version is distinct from old.version + 1 then
    raise exception 'Order version must increment by 1 on update'
      using errcode = '40001';
  end if;

  -- Allowed state transitions
  if new.status <> old.status then
    if not (
      (old.status = 'new' and new.status in ('preparing', 'ready', 'cancelled'))
      or (old.status = 'preparing' and new.status in ('ready', 'cancelled'))
      or (old.status = 'ready' and new.status in ('completed', 'cancelled'))
    ) then
      raise exception 'Invalid order status transition from % to %', old.status, new.status
        using errcode = '22023';
    end if;
  end if;

  -- Server-enforced permissions when invoked by authenticated clients
  if (select auth.uid()) is not null then
    if new.discount_paise is distinct from old.discount_paise
       and new.discount_paise > 0
       and not public.has_permission('discount') then
      raise exception 'Permission discount is required to apply a discount'
        using errcode = '42501';
    end if;

    if new.status in ('preparing', 'ready') and new.status <> old.status then
      if not public.has_permission('mark_order_ready') then
        raise exception 'Permission mark_order_ready is required'
          using errcode = '42501';
      end if;
    end if;

    if new.status = 'cancelled' then
      if not public.has_permission('cancel_order') then
        raise exception 'Permission cancel_order is required'
          using errcode = '42501';
      end if;
      if old.status in ('preparing', 'ready')
         and public.current_staff_role() not in ('owner', 'manager')
         and not public.has_permission('void') then
        raise exception 'Manager or owner permission required to cancel after preparation started'
          using errcode = '42501';
      end if;
    end if;
  end if;

  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.guard_orders_invariants() from public, anon, authenticated;

create trigger trg_orders_guard_invariants
  before update or delete on public.orders
  for each row
  execute function public.guard_orders_invariants();

-- Helper: compute line total in integer paise from pricing basis
create or replace function public.compute_order_item_line_total(
  p_unit text,
  p_unit_price_paise integer,
  p_pricing_basis text,
  p_planned_quantity integer,
  p_final_quantity integer
)
returns integer
language sql
immutable
set search_path = ''
as $$
  select
    case
      when p_unit = 'kg' then
        round(
          (
            (case
              when p_pricing_basis = 'live_weight' then p_planned_quantity
              else coalesce(p_final_quantity, p_planned_quantity)
            end)::numeric * p_unit_price_paise::numeric
          ) / 1000.0
        )::integer
      else
        (
          case
            when p_pricing_basis = 'live_weight' then p_planned_quantity
            else coalesce(p_final_quantity, p_planned_quantity)
          end
        ) * p_unit_price_paise
    end;
$$;

revoke execute on function public.compute_order_item_line_total(text, integer, text, integer, integer) from public, anon;
grant execute on function public.compute_order_item_line_total(text, integer, text, integer, integer) to authenticated, service_role;

-- Guard order_items snapshot prices, parent terminal state, and line_total calculation
create or replace function public.guard_order_items_invariants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_status text;
  v_product record;
  v_store_basis text;
  v_expected_basis text;
  v_expected_total integer;
begin
  if tg_op = 'DELETE' then
    select o.status
      into v_order_status
      from public.orders o
     where o.store_id = old.store_id
       and o.id = old.order_id;

    if v_order_status is distinct from 'new' then
      raise exception 'Order items can only be deleted while order status is new'
        using errcode = '42501';
    end if;
    return old;
  end if;

  select o.status
    into v_order_status
    from public.orders o
   where o.store_id = new.store_id
     and o.id = new.order_id;

  if not found then
    raise exception 'Order not found in store'
      using errcode = '23503';
  end if;

  if v_order_status in ('completed', 'cancelled') then
    raise exception 'Cannot modify items on a completed or cancelled order'
      using errcode = '42501';
  end if;

  if tg_op = 'INSERT' then
    if v_order_status <> 'new' then
      raise exception 'New items can only be added while order status is new'
        using errcode = '42501';
    end if;

    select p.unit, p.price_paise, p.pricing_basis, p.is_active, c.is_active as category_active
      into v_product
      from public.products p
      join public.categories c
        on c.store_id = p.store_id
       and c.id = p.category_id
     where p.store_id = new.store_id
       and p.id = new.product_id;

    if not found then
      raise exception 'Product not found in store'
        using errcode = '23503';
    end if;

    if not v_product.is_active or not v_product.category_active then
      raise exception 'Inactive product cannot be added to an order'
        using errcode = '22023';
    end if;

    select st.default_pricing_basis
      into v_store_basis
      from public.stores st
     where st.id = new.store_id;

    v_expected_basis := coalesce(v_product.pricing_basis, v_store_basis, 'final_weight');

    if new.unit is distinct from v_product.unit then
      raise exception 'order_items.unit must match product unit'
        using errcode = '22023';
    end if;

    if new.unit_price_paise is distinct from v_product.price_paise then
      raise exception 'order_items.unit_price_paise must match current product price'
        using errcode = '42501';
    end if;

    if new.pricing_basis is distinct from v_expected_basis then
      raise exception 'order_items.pricing_basis must match configured product/store pricing basis'
        using errcode = '22023';
    end if;
  else
    -- UPDATE: snapshot identity, price, unit, and pricing_basis are strictly immutable
    if new.id is distinct from old.id
       or new.store_id is distinct from old.store_id
       or new.order_id is distinct from old.order_id
       or new.product_id is distinct from old.product_id
       or new.product_name is distinct from old.product_name
       or new.unit is distinct from old.unit
       or new.unit_price_paise is distinct from old.unit_price_paise
       or new.pricing_basis is distinct from old.pricing_basis
       or new.created_at is distinct from old.created_at then
      raise exception 'Snapshot product fields on order_items cannot be modified'
        using errcode = '42501';
    end if;

    if new.planned_quantity is distinct from old.planned_quantity
       and v_order_status <> 'new' then
      raise exception 'Planned quantity cannot be changed after preparation starts'
        using errcode = '42501';
    end if;

    if (select auth.uid()) is not null
       and new.final_quantity is distinct from old.final_quantity
       and not public.has_permission('edit_order_weight') then
      raise exception 'Permission edit_order_weight is required to change final weight'
        using errcode = '42501';
    end if;

    new.updated_at := pg_catalog.now();
  end if;

  v_expected_total := public.compute_order_item_line_total(
    new.unit,
    new.unit_price_paise,
    new.pricing_basis,
    new.planned_quantity,
    new.final_quantity
  );

  if new.line_total_paise is distinct from v_expected_total then
    raise exception 'order_items.line_total_paise does not match snapshot price and quantity'
      using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_order_items_invariants() from public, anon, authenticated;

create trigger trg_order_items_guard_invariants
  before insert or update or delete on public.order_items
  for each row
  execute function public.guard_order_items_invariants();

-- 8. Update sales append-only trigger (protect order_id) & sale_item integrity (allow order snapshot prices)
create or replace function public.guard_sales_append_only_and_void()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'sales rows are append-only and cannot be deleted';
  end if;

  if old.voided_at is not null then
    raise exception 'Voided sales are immutable and cannot be updated again';
  end if;

  if new.id is distinct from old.id
     or new.store_id is distinct from old.store_id
     or new.staff_id is distinct from old.staff_id
     or new.customer_id is distinct from old.customer_id
     or new.payment_mode is distinct from old.payment_mode
     or new.subtotal_paise is distinct from old.subtotal_paise
     or new.discount_paise is distinct from old.discount_paise
     or new.total_paise is distinct from old.total_paise
     or new.paid_paise is distinct from old.paid_paise
     or new.due_paise is distinct from old.due_paise
     or new.created_at is distinct from old.created_at
     or new.idempotency_key is distinct from old.idempotency_key
     or new.bill_no is distinct from old.bill_no
     or new.order_id is distinct from old.order_id then
    raise exception 'Only voided_at, voided_by, and void_reason may be updated on sales';
  end if;

  if new.voided_at is null
     or new.voided_by is null
     or new.void_reason is null
     or pg_catalog.length(pg_catalog.btrim(new.void_reason)) = 0 then
    raise exception 'Voiding a sale requires voided_at, voided_by, and a non-empty void_reason';
  end if;

  new.voided_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.guard_sales_append_only_and_void() from public, anon, authenticated;

create or replace function public.guard_sale_item_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product record;
  v_order_id uuid;
  v_expected_line_total integer;
begin
  select s.order_id
    into v_order_id
    from public.sales s
   where s.store_id = new.store_id
     and s.id = new.sale_id;

  if v_order_id is not null then
    -- Completing an open order: authorize snapshot price & billable quantity from public.order_items
    if not exists (
      select 1
        from public.order_items oi
       where oi.store_id = new.store_id
         and oi.order_id = v_order_id
         and oi.product_id = new.product_id
         and oi.unit = new.unit
         and oi.unit_price_paise = new.unit_price_paise
         and new.quantity = case
           when oi.pricing_basis = 'live_weight' then oi.planned_quantity
           else coalesce(oi.final_quantity, oi.planned_quantity)
         end
         and new.line_total_paise = oi.line_total_paise
    ) then
      raise exception 'sale_items row does not match open order item snapshot';
    end if;

    return new;
  end if;

  -- Direct quick checkout: must match active catalog product and current price
  select p.unit, p.price_paise, p.is_active
    into v_product
    from public.products p
   where p.store_id = new.store_id
     and p.id = new.product_id;

  if not found then
    raise exception 'Product does not exist in store';
  end if;

  if not v_product.is_active then
    raise exception 'Inactive product cannot be added to a sale';
  end if;

  if new.unit is distinct from v_product.unit then
    raise exception 'sale_items.unit must match product unit';
  end if;

  if new.unit_price_paise is distinct from v_product.price_paise then
    raise exception 'sale_items.unit_price_paise must match current product price';
  end if;

  if new.unit = 'kg' then
    v_expected_line_total := round((new.quantity::numeric * new.unit_price_paise::numeric) / 1000.0)::integer;
  else
    v_expected_line_total := new.quantity * new.unit_price_paise;
  end if;

  if new.line_total_paise is distinct from v_expected_line_total then
    raise exception 'sale_items.line_total_paise does not match unit price and quantity';
  end if;

  return new;
end;
$$;

revoke execute on function public.guard_sale_item_integrity() from public, anon, authenticated;

-- 9. Update create_sale with optional p_order_id (only allowed via complete_open_order)
drop function if exists public.create_sale(uuid, text, integer, integer, jsonb, uuid);

create or replace function public.create_sale(
  p_customer_id uuid,
  p_payment_mode text,
  p_discount_paise integer,
  p_paid_paise integer,
  p_items jsonb,
  p_idempotency_key uuid default null,
  p_order_id uuid default null
)
returns table (
  sale_id uuid,
  bill_no integer,
  subtotal_paise integer,
  discount_paise integer,
  total_paise integer,
  paid_paise integer,
  due_paise integer,
  created_at timestamptz,
  customer_balance_paise integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_existing record;
  v_item jsonb;
  v_product_id uuid;
  v_quantity integer;
  v_options jsonb;
  v_product record;
  v_order_item record;
  v_line_total integer;
  v_subtotal_paise integer := 0;
  v_discount_paise integer := coalesce(p_discount_paise, 0);
  v_total_paise integer := 0;
  v_paid_paise integer := coalesce(p_paid_paise, 0);
  v_due_paise integer := 0;
  v_sale_id uuid;
  v_bill_no integer;
  v_created_at timestamptz;
  v_balance_paise integer := 0;
  v_prepared_items jsonb := '[]'::jsonb;
  v_item_count integer;
begin
  v_store_id := public.current_store_id();
  v_staff_id := public.current_staff_id();

  if v_store_id is null or v_staff_id is null then
    raise exception 'Active store staff record required to create a sale'
      using errcode = '42501';
  end if;

  if p_order_id is not null
     and pg_catalog.current_setting('app.completing_open_order', true) is distinct from 'on' then
    raise exception 'Order-linked sales can only be created via complete_open_order'
      using errcode = '42501';
  end if;

  -- Fast-path idempotent check (lock-free)
  if p_idempotency_key is not null then
    select s.id, s.bill_no, s.subtotal_paise, s.discount_paise, s.total_paise,
           s.paid_paise, s.due_paise, s.created_at, s.customer_id
      into v_existing
      from public.sales s
     where s.store_id = v_store_id
       and s.idempotency_key = p_idempotency_key
     limit 1;

    if found then
      if v_existing.customer_id is not null then
        v_balance_paise := public.get_customer_balance(v_existing.customer_id);
      end if;
      return query
      select
        v_existing.id,
        v_existing.bill_no,
        v_existing.subtotal_paise,
        v_existing.discount_paise,
        v_existing.total_paise,
        v_existing.paid_paise,
        v_existing.due_paise,
        v_existing.created_at,
        v_balance_paise;
      return;
    end if;
  end if;

  if p_payment_mode is null or p_payment_mode not in ('cash', 'upi', 'credit', 'split') then
    raise exception 'Invalid payment mode'
      using errcode = '22023';
  end if;

  if v_discount_paise < 0 then
    raise exception 'Discount cannot be negative'
      using errcode = '22023';
  end if;

  if v_discount_paise > 0 and not public.has_permission('discount') then
    raise exception 'Permission discount is required to apply a discount'
      using errcode = '42501';
  end if;

  if v_paid_paise < 0 then
    raise exception 'Paid amount cannot be negative'
      using errcode = '22023';
  end if;

  if p_customer_id is not null then
    if not exists (
      select 1
        from public.customers c
       where c.store_id = v_store_id
         and c.id = p_customer_id
         and c.is_active = true
    ) then
      raise exception 'Customer not found in store'
        using errcode = '23503';
    end if;
  end if;

  if p_order_id is not null then
    -- Authoritative snapshot items from public.order_items
    for v_order_item in
      select
        oi.product_id,
        oi.product_name,
        oi.unit,
        oi.unit_price_paise,
        oi.pricing_basis,
        oi.planned_quantity,
        oi.final_quantity,
        oi.line_total_paise,
        oi.options
      from public.order_items oi
      where oi.store_id = v_store_id
        and oi.order_id = p_order_id
      order by oi.created_at asc, oi.id asc
    loop
      v_quantity := case
        when v_order_item.pricing_basis = 'live_weight' then v_order_item.planned_quantity
        else coalesce(v_order_item.final_quantity, v_order_item.planned_quantity)
      end;

      v_subtotal_paise := v_subtotal_paise + v_order_item.line_total_paise;
      v_prepared_items := v_prepared_items || jsonb_build_array(
        jsonb_build_object(
          'product_id', v_order_item.product_id,
          'product_name', v_order_item.product_name,
          'unit', v_order_item.unit,
          'unit_price_paise', v_order_item.unit_price_paise,
          'quantity', v_quantity,
          'line_total_paise', v_order_item.line_total_paise,
          'options', coalesce(v_order_item.options, '{}'::jsonb) || jsonb_build_object(
            'pricing_basis', v_order_item.pricing_basis,
            'planned_quantity', v_order_item.planned_quantity,
            'final_quantity', v_order_item.final_quantity
          )
        )
      );
    end loop;

    if jsonb_array_length(v_prepared_items) = 0 then
      raise exception 'Order has no items to complete'
        using errcode = '22023';
    end if;
  else
    -- Standard quick checkout path (unchanged)
    if p_items is null or jsonb_typeof(p_items) <> 'array' then
      raise exception 'Sale items must be a JSON array'
        using errcode = '22023';
    end if;

    v_item_count := jsonb_array_length(p_items);
    if v_item_count < 1 or v_item_count > 200 then
      raise exception 'A sale must contain between 1 and 200 items'
        using errcode = '22023';
    end if;

    for v_item in select value from jsonb_array_elements(p_items) loop
      if jsonb_typeof(v_item) <> 'object' then
        raise exception 'Each sale item must be an object'
          using errcode = '22023';
      end if;

      begin
        v_product_id := (v_item ->> 'product_id')::uuid;
        v_quantity := (v_item ->> 'quantity')::integer;
      exception when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'Invalid product_id or quantity'
          using errcode = '22023';
      end;

      v_options := case
        when jsonb_typeof(v_item -> 'options') = 'object' then v_item -> 'options'
        else '{}'::jsonb
      end;

      if octet_length(v_options::text) > 1024 then
        raise exception 'Item options payload is too large'
          using errcode = '22023';
      end if;

      if v_product_id is null or v_quantity is null or v_quantity <= 0 or v_quantity > 500000 then
        raise exception 'Each item requires a valid product_id and quantity between 1 and 500000'
          using errcode = '22023';
      end if;

      select p.id, p.name, p.unit, p.price_paise, p.is_active, c.is_active as category_active
        into v_product
        from public.products p
        join public.categories c
          on c.store_id = p.store_id
         and c.id = p.category_id
       where p.store_id = v_store_id
         and p.id = v_product_id;

      if not found then
        raise exception 'Product not found in store'
          using errcode = '23503';
      end if;

      if not v_product.is_active or not v_product.category_active then
        raise exception 'Inactive product cannot be added to a sale'
          using errcode = '22023';
      end if;

      if v_product.unit = 'kg' then
        v_line_total := round((v_quantity::numeric * v_product.price_paise::numeric) / 1000.0)::integer;
      else
        v_line_total := v_quantity * v_product.price_paise;
      end if;

      v_subtotal_paise := v_subtotal_paise + v_line_total;
      v_prepared_items := v_prepared_items || jsonb_build_array(
        jsonb_build_object(
          'product_id', v_product.id,
          'product_name', v_product.name,
          'unit', v_product.unit,
          'unit_price_paise', v_product.price_paise,
          'quantity', v_quantity,
          'line_total_paise', v_line_total,
          'options', v_options
        )
      );
    end loop;
  end if;

  if v_discount_paise > v_subtotal_paise then
    raise exception 'Discount cannot exceed subtotal'
      using errcode = '22023';
  end if;

  v_total_paise := v_subtotal_paise - v_discount_paise;

  if p_payment_mode in ('cash', 'upi') then
    v_paid_paise := v_total_paise;
    v_due_paise := 0;
  elsif p_payment_mode = 'credit' then
    if p_customer_id is null then
      raise exception 'Choose a customer for credit sales'
        using errcode = '22023';
    end if;
    if v_total_paise <= 0 then
      raise exception 'Credit sale total must be greater than zero'
        using errcode = '22023';
    end if;
    v_paid_paise := 0;
    v_due_paise := v_total_paise;
  else
    if v_paid_paise > v_total_paise then
      raise exception 'Paid amount cannot exceed total'
        using errcode = '22023';
    end if;
    v_due_paise := v_total_paise - v_paid_paise;
    if v_due_paise > 0 and p_customer_id is null then
      raise exception 'Choose a customer for unpaid balance'
        using errcode = '22023';
    end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_store_id::text, 20260201)
  );

  if p_idempotency_key is not null then
    select s.id, s.bill_no, s.subtotal_paise, s.discount_paise, s.total_paise,
           s.paid_paise, s.due_paise, s.created_at, s.customer_id
      into v_existing
      from public.sales s
     where s.store_id = v_store_id
       and s.idempotency_key = p_idempotency_key
     limit 1;

    if found then
      if v_existing.customer_id is not null then
        v_balance_paise := public.get_customer_balance(v_existing.customer_id);
      end if;
      return query
      select
        v_existing.id,
        v_existing.bill_no,
        v_existing.subtotal_paise,
        v_existing.discount_paise,
        v_existing.total_paise,
        v_existing.paid_paise,
        v_existing.due_paise,
        v_existing.created_at,
        v_balance_paise;
      return;
    end if;
  end if;

  insert into public.sales (
    store_id,
    staff_id,
    customer_id,
    payment_mode,
    subtotal_paise,
    discount_paise,
    total_paise,
    paid_paise,
    due_paise,
    idempotency_key,
    order_id
  )
  values (
    v_store_id,
    v_staff_id,
    p_customer_id,
    p_payment_mode,
    v_subtotal_paise,
    v_discount_paise,
    v_total_paise,
    v_paid_paise,
    v_due_paise,
    p_idempotency_key,
    p_order_id
  )
  returning id, public.sales.bill_no, public.sales.created_at
  into v_sale_id, v_bill_no, v_created_at;

  insert into public.sale_items (
    store_id,
    sale_id,
    product_id,
    product_name,
    unit,
    unit_price_paise,
    quantity,
    line_total_paise,
    options
  )
  select
    v_store_id,
    v_sale_id,
    (elem ->> 'product_id')::uuid,
    elem ->> 'product_name',
    elem ->> 'unit',
    (elem ->> 'unit_price_paise')::integer,
    (elem ->> 'quantity')::integer,
    (elem ->> 'line_total_paise')::integer,
    elem -> 'options'
  from jsonb_array_elements(v_prepared_items) as elem;

  if v_due_paise > 0 then
    insert into public.ledger_entries (
      store_id,
      customer_id,
      sale_id,
      staff_id,
      entry_type,
      amount_paise,
      payment_mode,
      note
    )
    values (
      v_store_id,
      p_customer_id,
      v_sale_id,
      v_staff_id,
      'debit',
      v_due_paise,
      null,
      case when p_payment_mode = 'split' then 'Partial credit sale' else 'Credit sale' end
    );
  end if;

  if p_customer_id is not null then
    v_balance_paise := public.get_customer_balance(p_customer_id);
  end if;

  return query
  select
    v_sale_id,
    v_bill_no,
    v_subtotal_paise,
    v_discount_paise,
    v_total_paise,
    v_paid_paise,
    v_due_paise,
    v_created_at,
    v_balance_paise;
end;
$$;

revoke execute on function public.create_sale(uuid, text, integer, integer, jsonb, uuid, uuid) from public, anon;
grant execute on function public.create_sale(uuid, text, integer, integer, jsonb, uuid, uuid) to authenticated;

-- 10. Open Order RPCs (SECURITY INVOKER, set search_path = '')

-- 10a. create_order
create or replace function public.create_order(
  p_customer_id uuid,
  p_notes text,
  p_discount_paise integer,
  p_items jsonb,
  p_idempotency_key uuid default null
)
returns table (
  order_id uuid,
  token_no integer,
  token_date date,
  status text,
  version integer,
  subtotal_paise integer,
  discount_paise integer,
  total_paise integer,
  created_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_store_basis text;
  v_existing record;
  v_notes text := btrim(coalesce(p_notes, ''));
  v_discount_paise integer := coalesce(p_discount_paise, 0);
  v_item_count integer;
  v_item jsonb;
  v_product_id uuid;
  v_quantity integer;
  v_options jsonb;
  v_product record;
  v_basis text;
  v_line_total integer;
  v_subtotal_paise integer := 0;
  v_total_paise integer := 0;
  v_prepared_items jsonb := '[]'::jsonb;
  v_order_id uuid;
  v_token_no integer;
  v_token_date date;
  v_created_at timestamptz;
begin
  v_store_id := public.current_store_id();
  v_staff_id := public.current_staff_id();

  if v_store_id is null or v_staff_id is null then
    raise exception 'Active store staff record required to create an order'
      using errcode = '42501';
  end if;

  if not public.has_permission('create_order') then
    raise exception 'Permission create_order is required to create an order'
      using errcode = '42501';
  end if;

  if p_idempotency_key is not null then
    select o.id, o.token_no, o.token_date, o.status, o.version,
           o.subtotal_paise, o.discount_paise, o.total_paise, o.created_at
      into v_existing
      from public.orders o
     where o.store_id = v_store_id
       and o.idempotency_key = p_idempotency_key
     limit 1;

    if found then
      return query
      select v_existing.id, v_existing.token_no, v_existing.token_date, v_existing.status,
             v_existing.version, v_existing.subtotal_paise, v_existing.discount_paise,
             v_existing.total_paise, v_existing.created_at;
      return;
    end if;
  end if;

  if char_length(v_notes) > 200 then
    raise exception 'Order notes must be 200 characters or fewer'
      using errcode = '22023';
  end if;

  if v_discount_paise < 0 then
    raise exception 'Discount cannot be negative'
      using errcode = '22023';
  end if;

  if v_discount_paise > 0 and not public.has_permission('discount') then
    raise exception 'Permission discount is required to apply a discount'
      using errcode = '42501';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Order items must be a JSON array'
      using errcode = '22023';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 200 then
    raise exception 'An order must contain between 1 and 200 items'
      using errcode = '22023';
  end if;

  if p_customer_id is not null then
    if not exists (
      select 1
        from public.customers c
       where c.store_id = v_store_id
         and c.id = p_customer_id
         and c.is_active = true
    ) then
      raise exception 'Customer not found in store'
        using errcode = '23503';
    end if;
  end if;

  select st.default_pricing_basis
    into v_store_basis
    from public.stores st
   where st.id = v_store_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each order item must be an object'
        using errcode = '22023';
    end if;

    begin
      v_product_id := (v_item ->> 'product_id')::uuid;
      v_quantity := (v_item ->> 'quantity')::integer;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Invalid product_id or quantity'
        using errcode = '22023';
    end;

    v_options := case
      when jsonb_typeof(v_item -> 'options') = 'object' then v_item -> 'options'
      else '{}'::jsonb
    end;

    if octet_length(v_options::text) > 1024 then
      raise exception 'Item options payload is too large'
        using errcode = '22023';
    end if;

    if v_product_id is null or v_quantity is null or v_quantity <= 0 or v_quantity > 500000 then
      raise exception 'Each item requires a valid product_id and quantity between 1 and 500000'
        using errcode = '22023';
    end if;

    select p.id, p.name, p.unit, p.price_paise, p.pricing_basis, p.is_active, c.is_active as category_active
      into v_product
      from public.products p
      join public.categories c
        on c.store_id = p.store_id
       and c.id = p.category_id
     where p.store_id = v_store_id
       and p.id = v_product_id;

    if not found then
      raise exception 'Product not found in store'
        using errcode = '23503';
    end if;

    if not v_product.is_active or not v_product.category_active then
      raise exception 'Inactive product cannot be added to an order'
        using errcode = '22023';
    end if;

    v_basis := coalesce(v_product.pricing_basis, v_store_basis, 'final_weight');
    v_line_total := public.compute_order_item_line_total(
      v_product.unit,
      v_product.price_paise,
      v_basis,
      v_quantity,
      null
    );

    v_subtotal_paise := v_subtotal_paise + v_line_total;
    v_prepared_items := v_prepared_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'unit', v_product.unit,
        'unit_price_paise', v_product.price_paise,
        'pricing_basis', v_basis,
        'planned_quantity', v_quantity,
        'line_total_paise', v_line_total,
        'options', v_options
      )
    );
  end loop;

  if v_discount_paise > v_subtotal_paise then
    raise exception 'Discount cannot exceed subtotal'
      using errcode = '22023';
  end if;

  v_total_paise := v_subtotal_paise - v_discount_paise;

  -- Separate advisory lock namespace from create_sale (20260301 vs 20260201)
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_store_id::text, 20260301)
  );

  if p_idempotency_key is not null then
    select o.id, o.token_no, o.token_date, o.status, o.version,
           o.subtotal_paise, o.discount_paise, o.total_paise, o.created_at
      into v_existing
      from public.orders o
     where o.store_id = v_store_id
       and o.idempotency_key = p_idempotency_key
     limit 1;

    if found then
      return query
      select v_existing.id, v_existing.token_no, v_existing.token_date, v_existing.status,
             v_existing.version, v_existing.subtotal_paise, v_existing.discount_paise,
             v_existing.total_paise, v_existing.created_at;
      return;
    end if;
  end if;

  insert into public.orders (
    store_id,
    status,
    version,
    customer_id,
    created_by,
    subtotal_paise,
    discount_paise,
    total_paise,
    notes,
    idempotency_key
  )
  values (
    v_store_id,
    'new',
    1,
    p_customer_id,
    v_staff_id,
    v_subtotal_paise,
    v_discount_paise,
    v_total_paise,
    v_notes,
    p_idempotency_key
  )
  returning id, public.orders.token_no, public.orders.token_date, public.orders.created_at
  into v_order_id, v_token_no, v_token_date, v_created_at;

  insert into public.order_items (
    store_id,
    order_id,
    product_id,
    product_name,
    unit,
    unit_price_paise,
    pricing_basis,
    planned_quantity,
    final_quantity,
    line_total_paise,
    options
  )
  select
    v_store_id,
    v_order_id,
    (elem ->> 'product_id')::uuid,
    elem ->> 'product_name',
    elem ->> 'unit',
    (elem ->> 'unit_price_paise')::integer,
    elem ->> 'pricing_basis',
    (elem ->> 'planned_quantity')::integer,
    null,
    (elem ->> 'line_total_paise')::integer,
    elem -> 'options'
  from jsonb_array_elements(v_prepared_items) as elem;

  insert into public.order_events (
    store_id,
    order_id,
    staff_id,
    event_type,
    from_status,
    to_status,
    reason,
    metadata
  )
  values (
    v_store_id,
    v_order_id,
    v_staff_id,
    'created',
    null,
    'new',
    null,
    jsonb_build_object(
      'token_no', v_token_no,
      'token_date', v_token_date,
      'item_count', v_item_count,
      'total_paise', v_total_paise
    )
  );

  return query
  select
    v_order_id,
    v_token_no,
    v_token_date,
    'new'::text,
    1::integer,
    v_subtotal_paise,
    v_discount_paise,
    v_total_paise,
    v_created_at;
end;
$$;

revoke execute on function public.create_order(uuid, text, integer, jsonb, uuid) from public, anon;
grant execute on function public.create_order(uuid, text, integer, jsonb, uuid) to authenticated;

-- 10b. update_order_weights (updates final_quantity—or planned_quantity while new—and recalculates totals)
create or replace function public.update_order_weights(
  p_order_id uuid,
  p_expected_version integer,
  p_weights jsonb
)
returns table (
  order_id uuid,
  version integer,
  subtotal_paise integer,
  discount_paise integer,
  total_paise integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_order record;
  v_entry jsonb;
  v_item_id uuid;
  v_final_qty integer;
  v_planned_qty integer;
  v_existing_item record;
  v_new_line_total integer;
  v_new_subtotal integer := 0;
  v_new_total integer := 0;
  v_changes jsonb := '[]'::jsonb;
begin
  v_store_id := public.current_store_id();
  v_staff_id := public.current_staff_id();

  if v_store_id is null or v_staff_id is null then
    raise exception 'Active store staff record required'
      using errcode = '42501';
  end if;

  if not public.has_permission('edit_order_weight') then
    raise exception 'Permission edit_order_weight is required'
      using errcode = '42501';
  end if;

  if p_order_id is null or p_expected_version is null then
    raise exception 'Order ID and version are required'
      using errcode = '22023';
  end if;

  if p_weights is null or jsonb_typeof(p_weights) <> 'array' or jsonb_array_length(p_weights) = 0 then
    raise exception 'Weights array is required'
      using errcode = '22023';
  end if;

  select o.id, o.status, o.version, o.subtotal_paise, o.discount_paise
    into v_order
    from public.orders o
   where o.store_id = v_store_id
     and o.id = p_order_id
   for update;

  if not found then
    raise exception 'Order not found in store'
      using errcode = '23503';
  end if;

  if v_order.status in ('completed', 'cancelled') then
    raise exception 'This order is already % and cannot be edited', v_order.status
      using errcode = '40001';
  end if;

  if v_order.version is distinct from p_expected_version then
    raise exception 'Someone changed this order. Reload to see the latest details.'
      using errcode = '40001';
  end if;

  for v_entry in select value from jsonb_array_elements(p_weights) loop
    if jsonb_typeof(v_entry) <> 'object' then
      raise exception 'Each weight update must be an object'
        using errcode = '22023';
    end if;

    begin
      v_item_id := (v_entry ->> 'order_item_id')::uuid;
      v_final_qty := case
        when (v_entry -> 'final_quantity') is null or jsonb_typeof(v_entry -> 'final_quantity') = 'null'
          then null
        else (v_entry ->> 'final_quantity')::integer
      end;
      v_planned_qty := case
        when (v_entry -> 'planned_quantity') is null or jsonb_typeof(v_entry -> 'planned_quantity') = 'null'
          then null
        else (v_entry ->> 'planned_quantity')::integer
      end;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Invalid weight update values'
        using errcode = '22023';
    end;

    if v_final_qty is not null and (v_final_qty <= 0 or v_final_qty > 500000) then
      raise exception 'Final quantity must be between 1 and 500000'
        using errcode = '22023';
    end if;

    if v_planned_qty is not null and (v_planned_qty <= 0 or v_planned_qty > 500000) then
      raise exception 'Planned quantity must be between 1 and 500000'
        using errcode = '22023';
    end if;

    select oi.id, oi.product_name, oi.unit, oi.unit_price_paise, oi.pricing_basis,
           oi.planned_quantity, oi.final_quantity, oi.line_total_paise
      into v_existing_item
      from public.order_items oi
     where oi.store_id = v_store_id
       and oi.order_id = p_order_id
       and oi.id = v_item_id
     for update;

    if not found then
      raise exception 'Order item not found'
        using errcode = '23503';
    end if;

    if v_planned_qty is null then
      v_planned_qty := v_existing_item.planned_quantity;
    end if;

    v_new_line_total := public.compute_order_item_line_total(
      v_existing_item.unit,
      v_existing_item.unit_price_paise,
      v_existing_item.pricing_basis,
      v_planned_qty,
      v_final_qty
    );

    update public.order_items oi
       set planned_quantity = v_planned_qty,
           final_quantity = v_final_qty,
           line_total_paise = v_new_line_total
     where oi.store_id = v_store_id
       and oi.id = v_existing_item.id;

    v_changes := v_changes || jsonb_build_array(
      jsonb_build_object(
        'item_id', v_existing_item.id,
        'product_name', v_existing_item.product_name,
        'old_final', v_existing_item.final_quantity,
        'new_final', v_final_qty,
        'old_total', v_existing_item.line_total_paise,
        'new_total', v_new_line_total
      )
    );
  end loop;

  select coalesce(sum(oi.line_total_paise), 0)::integer
    into v_new_subtotal
    from public.order_items oi
   where oi.store_id = v_store_id
     and oi.order_id = p_order_id;

  if v_order.discount_paise > v_new_subtotal then
    raise exception 'Updated subtotal (%) is lower than order discount (%)', v_new_subtotal, v_order.discount_paise
      using errcode = '22023';
  end if;

  v_new_total := v_new_subtotal - v_order.discount_paise;

  update public.orders o
     set subtotal_paise = v_new_subtotal,
         total_paise = v_new_total,
         version = v_order.version + 1
   where o.store_id = v_store_id
     and o.id = p_order_id;

  insert into public.order_events (
    store_id,
    order_id,
    staff_id,
    event_type,
    from_status,
    to_status,
    reason,
    metadata
  )
  values (
    v_store_id,
    p_order_id,
    v_staff_id,
    'weight_updated',
    v_order.status,
    v_order.status,
    null,
    jsonb_build_object(
      'changes', v_changes,
      'subtotal_paise', v_new_subtotal,
      'total_paise', v_new_total
    )
  );

  return query
  select p_order_id, v_order.version + 1, v_new_subtotal, v_order.discount_paise, v_new_total;
end;
$$;

revoke execute on function public.update_order_weights(uuid, integer, jsonb) from public, anon;
grant execute on function public.update_order_weights(uuid, integer, jsonb) to authenticated;

-- 10b-2. update_order_items (replace items on a 'new' order with optimistic version check)
create or replace function public.update_order_items(
  p_order_id uuid,
  p_expected_version integer,
  p_customer_id uuid,
  p_notes text,
  p_discount_paise integer,
  p_items jsonb
)
returns table (
  order_id uuid,
  version integer,
  subtotal_paise integer,
  discount_paise integer,
  total_paise integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_store_basis text;
  v_order record;
  v_notes text := btrim(coalesce(p_notes, ''));
  v_discount_paise integer := coalesce(p_discount_paise, 0);
  v_item_count integer;
  v_item jsonb;
  v_product_id uuid;
  v_quantity integer;
  v_options jsonb;
  v_product record;
  v_basis text;
  v_line_total integer;
  v_subtotal_paise integer := 0;
  v_total_paise integer := 0;
  v_prepared_items jsonb := '[]'::jsonb;
begin
  v_store_id := public.current_store_id();
  v_staff_id := public.current_staff_id();

  if v_store_id is null or v_staff_id is null then
    raise exception 'Active store staff record required'
      using errcode = '42501';
  end if;

  if not public.has_permission('create_order') then
    raise exception 'Permission create_order is required'
      using errcode = '42501';
  end if;

  if p_order_id is null or p_expected_version is null then
    raise exception 'Order ID and version are required'
      using errcode = '22023';
  end if;

  if char_length(v_notes) > 200 then
    raise exception 'Order notes must be 200 characters or fewer'
      using errcode = '22023';
  end if;

  if v_discount_paise < 0 then
    raise exception 'Discount cannot be negative'
      using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Order items must be a JSON array'
      using errcode = '22023';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 200 then
    raise exception 'An order must contain between 1 and 200 items'
      using errcode = '22023';
  end if;

  select o.id, o.status, o.version, o.discount_paise
    into v_order
    from public.orders o
   where o.store_id = v_store_id
     and o.id = p_order_id
   for update;

  if not found then
    raise exception 'Order not found in store'
      using errcode = '23503';
  end if;

  if v_order.status <> 'new' then
    raise exception 'Items can only be added or removed while order status is new'
      using errcode = '40001';
  end if;

  if v_order.version is distinct from p_expected_version then
    raise exception 'Someone changed this order. Reload to see the latest details.'
      using errcode = '40001';
  end if;

  if v_discount_paise is distinct from v_order.discount_paise
     and v_discount_paise > 0
     and not public.has_permission('discount') then
    raise exception 'Permission discount is required to apply a discount'
      using errcode = '42501';
  end if;

  if p_customer_id is not null then
    if not exists (
      select 1
        from public.customers c
       where c.store_id = v_store_id
         and c.id = p_customer_id
         and c.is_active = true
    ) then
      raise exception 'Customer not found in store'
        using errcode = '23503';
    end if;
  end if;

  select st.default_pricing_basis
    into v_store_basis
    from public.stores st
   where st.id = v_store_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each order item must be an object'
        using errcode = '22023';
    end if;

    begin
      v_product_id := (v_item ->> 'product_id')::uuid;
      v_quantity := (v_item ->> 'quantity')::integer;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Invalid product_id or quantity'
        using errcode = '22023';
    end;

    v_options := case
      when jsonb_typeof(v_item -> 'options') = 'object' then v_item -> 'options'
      else '{}'::jsonb
    end;

    if octet_length(v_options::text) > 1024 then
      raise exception 'Item options payload is too large'
        using errcode = '22023';
    end if;

    if v_product_id is null or v_quantity is null or v_quantity <= 0 or v_quantity > 500000 then
      raise exception 'Each item requires a valid product_id and quantity between 1 and 500000'
        using errcode = '22023';
    end if;

    select p.id, p.name, p.unit, p.price_paise, p.pricing_basis, p.is_active, c.is_active as category_active
      into v_product
      from public.products p
      join public.categories c
        on c.store_id = p.store_id
       and c.id = p.category_id
     where p.store_id = v_store_id
       and p.id = v_product_id;

    if not found then
      raise exception 'Product not found in store'
        using errcode = '23503';
    end if;

    if not v_product.is_active or not v_product.category_active then
      raise exception 'Inactive product cannot be added to an order'
        using errcode = '22023';
    end if;

    v_basis := coalesce(v_product.pricing_basis, v_store_basis, 'final_weight');
    v_line_total := public.compute_order_item_line_total(
      v_product.unit,
      v_product.price_paise,
      v_basis,
      v_quantity,
      null
    );

    v_subtotal_paise := v_subtotal_paise + v_line_total;
    v_prepared_items := v_prepared_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'unit', v_product.unit,
        'unit_price_paise', v_product.price_paise,
        'pricing_basis', v_basis,
        'planned_quantity', v_quantity,
        'line_total_paise', v_line_total,
        'options', v_options
      )
    );
  end loop;

  if v_discount_paise > v_subtotal_paise then
    raise exception 'Discount cannot exceed subtotal'
      using errcode = '22023';
  end if;

  v_total_paise := v_subtotal_paise - v_discount_paise;

  delete from public.order_items oi
   where oi.store_id = v_store_id
     and oi.order_id = p_order_id;

  insert into public.order_items (
    store_id,
    order_id,
    product_id,
    product_name,
    unit,
    unit_price_paise,
    pricing_basis,
    planned_quantity,
    final_quantity,
    line_total_paise,
    options
  )
  select
    v_store_id,
    p_order_id,
    (elem ->> 'product_id')::uuid,
    elem ->> 'product_name',
    elem ->> 'unit',
    (elem ->> 'unit_price_paise')::integer,
    elem ->> 'pricing_basis',
    (elem ->> 'planned_quantity')::integer,
    null,
    (elem ->> 'line_total_paise')::integer,
    elem -> 'options'
  from jsonb_array_elements(v_prepared_items) as elem;

  update public.orders o
     set customer_id = p_customer_id,
         notes = v_notes,
         subtotal_paise = v_subtotal_paise,
         discount_paise = v_discount_paise,
         total_paise = v_total_paise,
         version = v_order.version + 1
   where o.store_id = v_store_id
     and o.id = p_order_id;

  insert into public.order_events (
    store_id,
    order_id,
    staff_id,
    event_type,
    from_status,
    to_status,
    reason,
    metadata
  )
  values (
    v_store_id,
    p_order_id,
    v_staff_id,
    'items_updated',
    v_order.status,
    v_order.status,
    null,
    jsonb_build_object(
      'item_count', v_item_count,
      'subtotal_paise', v_subtotal_paise,
      'total_paise', v_total_paise
    )
  );

  return query
  select p_order_id, v_order.version + 1, v_subtotal_paise, v_discount_paise, v_total_paise;
end;
$$;

revoke execute on function public.update_order_items(uuid, integer, uuid, text, integer, jsonb) from public, anon;
grant execute on function public.update_order_items(uuid, integer, uuid, text, integer, jsonb) to authenticated;

-- 10c. update_order_details (customer/notes/discount while open, without changing status)
create or replace function public.update_order_details(
  p_order_id uuid,
  p_expected_version integer,
  p_customer_id uuid,
  p_notes text,
  p_discount_paise integer default null
)
returns table (
  order_id uuid,
  version integer,
  customer_id uuid,
  notes text,
  discount_paise integer,
  total_paise integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_order record;
  v_notes text := btrim(coalesce(p_notes, ''));
  v_discount integer;
  v_total integer;
begin
  v_store_id := public.current_store_id();
  v_staff_id := public.current_staff_id();

  if v_store_id is null or v_staff_id is null then
    raise exception 'Active store staff record required'
      using errcode = '42501';
  end if;

  if char_length(v_notes) > 200 then
    raise exception 'Order notes must be 200 characters or fewer'
      using errcode = '22023';
  end if;

  select o.id, o.status, o.version, o.subtotal_paise, o.discount_paise
    into v_order
    from public.orders o
   where o.store_id = v_store_id
     and o.id = p_order_id
   for update;

  if not found then
    raise exception 'Order not found in store'
      using errcode = '23503';
  end if;

  if v_order.status in ('completed', 'cancelled') then
    raise exception 'This order is already % and cannot be edited', v_order.status
      using errcode = '40001';
  end if;

  if v_order.version is distinct from p_expected_version then
    raise exception 'Someone changed this order. Reload to see the latest details.'
      using errcode = '40001';
  end if;

  if p_customer_id is not null then
    if not exists (
      select 1
        from public.customers c
       where c.store_id = v_store_id
         and c.id = p_customer_id
         and c.is_active = true
    ) then
      raise exception 'Customer not found in store'
        using errcode = '23503';
    end if;
  end if;

  v_discount := coalesce(p_discount_paise, v_order.discount_paise);
  if v_discount < 0 or v_discount > v_order.subtotal_paise then
    raise exception 'Discount must be between 0 and subtotal'
      using errcode = '22023';
  end if;

  if v_discount is distinct from v_order.discount_paise
     and v_discount > 0
     and not public.has_permission('discount') then
    raise exception 'Permission discount is required to apply a discount'
      using errcode = '42501';
  end if;

  v_total := v_order.subtotal_paise - v_discount;

  update public.orders o
     set customer_id = p_customer_id,
         notes = v_notes,
         discount_paise = v_discount,
         total_paise = v_total,
         version = v_order.version + 1
   where o.store_id = v_store_id
     and o.id = p_order_id;

  insert into public.order_events (
    store_id,
    order_id,
    staff_id,
    event_type,
    from_status,
    to_status,
    reason,
    metadata
  )
  values (
    v_store_id,
    p_order_id,
    v_staff_id,
    'items_updated',
    v_order.status,
    v_order.status,
    null,
    jsonb_build_object(
      'customer_id', p_customer_id,
      'discount_paise', v_discount,
      'total_paise', v_total
    )
  );

  return query
  select p_order_id, v_order.version + 1, p_customer_id, v_notes, v_discount, v_total;
end;
$$;

revoke execute on function public.update_order_details(uuid, integer, uuid, text, integer) from public, anon;
grant execute on function public.update_order_details(uuid, integer, uuid, text, integer) to authenticated;

-- 10d. transition_order_status (new -> preparing | ready, preparing -> ready)
create or replace function public.transition_order_status(
  p_order_id uuid,
  p_expected_version integer,
  p_to_status text
)
returns table (
  order_id uuid,
  status text,
  version integer,
  preparing_at timestamptz,
  ready_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_order record;
  v_now timestamptz := pg_catalog.now();
  v_preparing_at timestamptz;
  v_ready_at timestamptz;
begin
  v_store_id := public.current_store_id();
  v_staff_id := public.current_staff_id();

  if v_store_id is null or v_staff_id is null then
    raise exception 'Active store staff record required'
      using errcode = '42501';
  end if;

  if not public.has_permission('mark_order_ready') then
    raise exception 'Permission mark_order_ready is required'
      using errcode = '42501';
  end if;

  if p_to_status is null or p_to_status not in ('preparing', 'ready') then
    raise exception 'Target status must be preparing or ready'
      using errcode = '22023';
  end if;

  select o.id, o.status, o.version, o.preparing_at, o.ready_at, o.prepared_by
    into v_order
    from public.orders o
   where o.store_id = v_store_id
     and o.id = p_order_id
   for update;

  if not found then
    raise exception 'Order not found in store'
      using errcode = '23503';
  end if;

  if v_order.status in ('completed', 'cancelled') then
    raise exception 'This order is already %', v_order.status
      using errcode = '40001';
  end if;

  if v_order.version is distinct from p_expected_version then
    raise exception 'Someone changed this order. Reload to see the latest details.'
      using errcode = '40001';
  end if;

  if not (
    (v_order.status = 'new' and p_to_status in ('preparing', 'ready'))
    or (v_order.status = 'preparing' and p_to_status = 'ready')
  ) then
    raise exception 'Cannot move order from % to %', v_order.status, p_to_status
      using errcode = '22023';
  end if;

  v_preparing_at := case
    when p_to_status = 'preparing' then coalesce(v_order.preparing_at, v_now)
    else v_order.preparing_at
  end;
  v_ready_at := case
    when p_to_status = 'ready' then v_now
    else v_order.ready_at
  end;

  update public.orders o
     set status = p_to_status,
         prepared_by = coalesce(v_order.prepared_by, v_staff_id),
         preparing_at = v_preparing_at,
         ready_at = v_ready_at,
         version = v_order.version + 1
   where o.store_id = v_store_id
     and o.id = p_order_id;

  insert into public.order_events (
    store_id,
    order_id,
    staff_id,
    event_type,
    from_status,
    to_status,
    reason,
    metadata
  )
  values (
    v_store_id,
    p_order_id,
    v_staff_id,
    'status_changed',
    v_order.status,
    p_to_status,
    null,
    '{}'::jsonb
  );

  return query
  select p_order_id, p_to_status, v_order.version + 1, v_preparing_at, v_ready_at;
end;
$$;

revoke execute on function public.transition_order_status(uuid, integer, text) from public, anon;
grant execute on function public.transition_order_status(uuid, integer, text) to authenticated;

-- 10e. complete_open_order (atomically creates 1 sale via create_sale using order_id as idempotency_key)
create or replace function public.complete_open_order(
  p_order_id uuid,
  p_expected_version integer,
  p_customer_id uuid,
  p_payment_mode text,
  p_discount_paise integer,
  p_paid_paise integer,
  p_complete_request_id uuid default null
)
returns table (
  order_id uuid,
  token_no integer,
  sale_id uuid,
  bill_no integer,
  subtotal_paise integer,
  discount_paise integer,
  total_paise integer,
  paid_paise integer,
  due_paise integer,
  created_at timestamptz,
  customer_balance_paise integer,
  version integer,
  already_completed boolean
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_order record;
  v_existing_sale record;
  v_sale record;
  v_discount_paise integer;
  v_balance_paise integer := 0;
begin
  v_store_id := public.current_store_id();
  v_staff_id := public.current_staff_id();

  if v_store_id is null or v_staff_id is null then
    raise exception 'Active store staff record required to complete an order'
      using errcode = '42501';
  end if;

  if p_order_id is null or p_expected_version is null then
    raise exception 'Order ID and version are required'
      using errcode = '22023';
  end if;

  select o.id, o.token_no, o.status, o.version, o.customer_id, o.sale_id,
         o.subtotal_paise, o.discount_paise
    into v_order
    from public.orders o
   where o.store_id = v_store_id
     and o.id = p_order_id
   for update;

  if not found then
    raise exception 'Order not found in store'
      using errcode = '23503';
  end if;

  if v_order.status = 'completed' then
    -- Idempotent replay only if matching complete_request_id exists on the completion event
    if p_complete_request_id is not null and exists (
      select 1
        from public.order_events oe
       where oe.store_id = v_store_id
         and oe.order_id = p_order_id
         and oe.event_type = 'completed'
         and (oe.metadata ->> 'complete_request_id') = p_complete_request_id::text
    ) then
      select s.id, s.bill_no, s.subtotal_paise, s.discount_paise, s.total_paise,
             s.paid_paise, s.due_paise, s.created_at, s.customer_id
        into v_existing_sale
        from public.sales s
       where s.store_id = v_store_id
         and s.id = v_order.sale_id;

      if v_existing_sale.customer_id is not null then
        v_balance_paise := public.get_customer_balance(v_existing_sale.customer_id);
      end if;

      return query
      select
        v_order.id,
        v_order.token_no,
        v_existing_sale.id,
        v_existing_sale.bill_no,
        v_existing_sale.subtotal_paise,
        v_existing_sale.discount_paise,
        v_existing_sale.total_paise,
        v_existing_sale.paid_paise,
        v_existing_sale.due_paise,
        v_existing_sale.created_at,
        v_balance_paise,
        v_order.version,
        true;
      return;
    end if;

    raise exception 'Someone already completed this order.'
      using errcode = '40001';
  end if;

  if v_order.status = 'cancelled' then
    raise exception 'This order was already cancelled.'
      using errcode = '40001';
  end if;

  if v_order.version is distinct from p_expected_version then
    raise exception 'Someone changed this order. Reload to see the latest details.'
      using errcode = '40001';
  end if;

  if v_order.status <> 'ready' then
    raise exception 'Order must be marked ready before completing payment'
      using errcode = '22023';
  end if;

  v_discount_paise := coalesce(p_discount_paise, v_order.discount_paise);

  if p_customer_id is not null then
    if not exists (
      select 1
        from public.customers c
       where c.store_id = v_store_id
         and c.id = p_customer_id
         and c.is_active = true
    ) then
      raise exception 'Customer not found in store'
        using errcode = '23503';
    end if;
  end if;

  perform pg_catalog.set_config('app.completing_open_order', 'on', true);

  begin
    select *
      into v_sale
      from public.create_sale(
        p_customer_id,
        p_payment_mode,
        v_discount_paise,
        p_paid_paise,
        '[]'::jsonb,
        v_order.id,
        v_order.id
      );
  exception when others then
    perform pg_catalog.set_config('app.completing_open_order', 'off', true);
    raise;
  end;

  perform pg_catalog.set_config('app.completing_open_order', 'off', true);

  update public.orders o
     set status = 'completed',
         customer_id = p_customer_id,
         discount_paise = v_sale.discount_paise,
         subtotal_paise = v_sale.subtotal_paise,
         total_paise = v_sale.total_paise,
         sale_id = v_sale.sale_id,
         completed_by = v_staff_id,
         completed_at = v_sale.created_at,
         version = v_order.version + 1
   where o.store_id = v_store_id
     and o.id = p_order_id;

  insert into public.order_events (
    store_id,
    order_id,
    staff_id,
    event_type,
    from_status,
    to_status,
    reason,
    metadata
  )
  values (
    v_store_id,
    p_order_id,
    v_staff_id,
    'completed',
    v_order.status,
    'completed',
    null,
    jsonb_build_object(
      'sale_id', v_sale.sale_id,
      'bill_no', v_sale.bill_no,
      'payment_mode', p_payment_mode,
      'total_paise', v_sale.total_paise,
      'complete_request_id', p_complete_request_id
    )
  );

  return query
  select
    v_order.id,
    v_order.token_no,
    v_sale.sale_id,
    v_sale.bill_no,
    v_sale.subtotal_paise,
    v_sale.discount_paise,
    v_sale.total_paise,
    v_sale.paid_paise,
    v_sale.due_paise,
    v_sale.created_at,
    v_sale.customer_balance_paise,
    v_order.version + 1,
    false;
end;
$$;

revoke execute on function public.complete_open_order(uuid, integer, uuid, text, integer, integer, uuid) from public, anon;
grant execute on function public.complete_open_order(uuid, integer, uuid, text, integer, integer, uuid) to authenticated;

-- 10f. cancel_open_order
create or replace function public.cancel_open_order(
  p_order_id uuid,
  p_expected_version integer,
  p_reason text,
  p_is_waste boolean default null
)
returns table (
  order_id uuid,
  status text,
  version integer,
  cancelled_at timestamptz,
  is_waste boolean
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_order record;
  v_reason text := btrim(coalesce(p_reason, ''), E' \t\r\n');
  v_now timestamptz := pg_catalog.now();
  v_is_waste boolean;
begin
  v_store_id := public.current_store_id();
  v_staff_id := public.current_staff_id();

  if v_store_id is null or v_staff_id is null then
    raise exception 'Active store staff record required to cancel an order'
      using errcode = '42501';
  end if;

  if not public.has_permission('cancel_order') then
    raise exception 'Permission cancel_order is required'
      using errcode = '42501';
  end if;

  if p_order_id is null or p_expected_version is null then
    raise exception 'Order ID and version are required'
      using errcode = '22023';
  end if;

  if length(v_reason) = 0 or char_length(v_reason) > 200 then
    raise exception 'Cancel reason must be between 1 and 200 characters'
      using errcode = '22023';
  end if;

  select o.id, o.status, o.version, o.total_paise
    into v_order
    from public.orders o
   where o.store_id = v_store_id
     and o.id = p_order_id
   for update;

  if not found then
    raise exception 'Order not found in store'
      using errcode = '23503';
  end if;

  if v_order.status in ('completed', 'cancelled') then
    raise exception 'This order is already %', v_order.status
      using errcode = '40001';
  end if;

  if v_order.version is distinct from p_expected_version then
    raise exception 'Someone changed this order. Reload to see the latest details.'
      using errcode = '40001';
  end if;

  if v_order.status in ('preparing', 'ready')
     and public.current_staff_role() not in ('owner', 'manager')
     and not public.has_permission('void') then
    raise exception 'Manager or owner permission required to cancel after preparation started'
      using errcode = '42501';
  end if;

  v_is_waste := case
    when v_order.status = 'new' then false
    else coalesce(p_is_waste, true)
  end;

  update public.orders o
     set status = 'cancelled',
         cancelled_by = v_staff_id,
         cancelled_at = v_now,
         cancel_reason = v_reason,
         is_waste = v_is_waste,
         version = v_order.version + 1
   where o.store_id = v_store_id
     and o.id = p_order_id;

  insert into public.order_events (
    store_id,
    order_id,
    staff_id,
    event_type,
    from_status,
    to_status,
    reason,
    metadata
  )
  values (
    v_store_id,
    p_order_id,
    v_staff_id,
    'cancelled',
    v_order.status,
    'cancelled',
    v_reason,
    jsonb_build_object(
      'is_waste', v_is_waste,
      'estimated_paise', v_order.total_paise
    )
  );

  return query
  select p_order_id, 'cancelled'::text, v_order.version + 1, v_now, v_is_waste;
end;
$$;

revoke execute on function public.cancel_open_order(uuid, integer, text, boolean) from public, anon;
grant execute on function public.cancel_open_order(uuid, integer, text, boolean) to authenticated;

-- 11. Server-side aggregated orders report RPC (open/cancelled orders separate from sales)
create or replace function public.get_orders_report(
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_staff_id uuid default null
)
returns table (
  total_orders bigint,
  completed_orders bigint,
  cancelled_orders bigint,
  cancelled_after_prep_orders bigint,
  waste_orders_count bigint,
  waste_estimated_paise bigint,
  open_orders_now bigint,
  avg_prep_minutes numeric,
  avg_total_minutes numeric,
  urgent_exceeded_count bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_urgent_minutes integer;
  v_total_orders bigint := 0;
  v_completed_orders bigint := 0;
  v_cancelled_orders bigint := 0;
  v_cancelled_after_prep bigint := 0;
  v_waste_count bigint := 0;
  v_waste_paise bigint := 0;
  v_open_now bigint := 0;
  v_avg_prep numeric := 0;
  v_avg_total numeric := 0;
  v_urgent_count bigint := 0;
begin
  v_store_id := public.current_store_id();
  if v_store_id is null or not public.has_permission('view_reports') then
    raise exception 'Permission view_reports is required'
      using errcode = '42501';
  end if;

  if p_start_at is null or p_end_at is null or p_end_at <= p_start_at then
    raise exception 'Invalid date range'
      using errcode = '22023';
  end if;

  if p_end_at - p_start_at > interval '367 days' then
    raise exception 'Date range cannot exceed 366 days'
      using errcode = '22023';
  end if;

  select st.order_urgent_minutes
    into v_urgent_minutes
    from public.stores st
   where st.id = v_store_id;

  v_urgent_minutes := coalesce(v_urgent_minutes, 20);

  select
    count(*)::bigint,
    count(*) filter (where o.status = 'completed')::bigint,
    count(*) filter (where o.status = 'cancelled')::bigint,
    count(*) filter (where o.status = 'cancelled' and (o.preparing_at is not null or o.ready_at is not null))::bigint,
    count(*) filter (where o.status = 'cancelled' and o.is_waste = true)::bigint,
    coalesce(sum(o.total_paise) filter (where o.status = 'cancelled' and o.is_waste = true), 0)::bigint,
    coalesce(
      round(
        avg(extract(epoch from (o.ready_at - o.created_at)) / 60.0)
        filter (where o.ready_at is not null),
        1
      ),
      0
    ),
    coalesce(
      round(
        avg(extract(epoch from (o.completed_at - o.created_at)) / 60.0)
        filter (where o.completed_at is not null),
        1
      ),
      0
    ),
    count(*) filter (
      where extract(epoch from (coalesce(o.ready_at, o.cancelled_at, pg_catalog.now()) - o.created_at)) / 60.0 >= v_urgent_minutes
    )::bigint
    into
      v_total_orders,
      v_completed_orders,
      v_cancelled_orders,
      v_cancelled_after_prep,
      v_waste_count,
      v_waste_paise,
      v_avg_prep,
      v_avg_total,
      v_urgent_count
    from public.orders o
   where o.store_id = v_store_id
     and o.created_at >= p_start_at
     and o.created_at < p_end_at
     and (p_staff_id is null or o.created_by = p_staff_id);

  select count(*)::bigint
    into v_open_now
    from public.orders o
   where o.store_id = v_store_id
     and o.status in ('new', 'preparing', 'ready')
     and (p_staff_id is null or o.created_by = p_staff_id);

  return query
  select
    v_total_orders,
    v_completed_orders,
    v_cancelled_orders,
    v_cancelled_after_prep,
    v_waste_count,
    v_waste_paise,
    v_open_now,
    v_avg_prep,
    v_avg_total,
    v_urgent_count;
end;
$$;

revoke execute on function public.get_orders_report(timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.get_orders_report(timestamptz, timestamptz, uuid) to authenticated;

commit;
