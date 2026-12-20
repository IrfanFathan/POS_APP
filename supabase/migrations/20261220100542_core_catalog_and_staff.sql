-- Phase 1 Task 1: Core catalog, store, staff, and automatic price_history
-- Money is stored as integer paise (>= 0). No floats.
-- Every tenant table carries store_id and uses composite foreign keys to prevent cross-store links.

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  address text not null default '',
  phone text not null default '',
  logo_path text,
  bill_header text not null default '',
  bill_footer text not null default 'Thank you for your business!',
  whatsapp_template text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.stores enable row level security;

create trigger trg_stores_set_updated_at
  before update on public.stores
  for each row
  execute function public.set_updated_at();

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  phone text not null check (phone ~ '^[0-9]{10,15}$'),
  role text not null check (role in ('owner', 'manager', 'cashier')),
  can_edit_price boolean not null default false,
  can_void boolean not null default false,
  can_discount boolean not null default false,
  can_view_reports boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_store_id_id_unique unique (store_id, id),
  constraint staff_user_id_unique unique (user_id),
  constraint staff_store_phone_unique unique (store_id, phone),
  constraint staff_owner_permissions_check check (
    role <> 'owner'
    or (can_edit_price and can_void and can_discount and can_view_reports)
  ),
  constraint staff_cashier_restricted_check check (
    role <> 'cashier'
    or (not can_edit_price and not can_void)
  )
);

alter table public.staff enable row level security;

create trigger trg_staff_set_updated_at
  before update on public.staff
  for each row
  execute function public.set_updated_at();

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_store_id_id_unique unique (store_id, id),
  constraint categories_store_name_unique unique (store_id, name)
);

alter table public.categories enable row level security;

create trigger trg_categories_set_updated_at
  before update on public.categories
  for each row
  execute function public.set_updated_at();

create table public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  category_id uuid not null,
  name text not null check (length(btrim(name)) > 0),
  unit text not null check (unit in ('kg', 'piece', 'pack')),
  price_paise integer not null check (price_paise >= 0),
  variants jsonb not null default '[]'::jsonb check (jsonb_typeof(variants) = 'array'),
  image_path text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_store_id_id_unique unique (store_id, id),
  constraint products_store_category_fkey
    foreign key (store_id, category_id)
    references public.categories(store_id, id)
    on delete restrict
);

alter table public.products enable row level security;

create trigger trg_products_set_updated_at
  before update on public.products
  for each row
  execute function public.set_updated_at();

create table public.price_history (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  product_id uuid not null,
  old_price_paise integer check (old_price_paise is null or old_price_paise >= 0),
  new_price_paise integer not null check (new_price_paise >= 0),
  changed_by uuid,
  created_at timestamptz not null default now(),
  constraint price_history_store_product_fkey
    foreign key (store_id, product_id)
    references public.products(store_id, id)
    on delete restrict,
  constraint price_history_store_staff_fkey
    foreign key (store_id, changed_by)
    references public.staff(store_id, id)
    on delete restrict
);

alter table public.price_history enable row level security;

-- Block direct writes, updates, and deletes on price_history; only trigger writes are permitted.
revoke insert, update, delete on public.price_history from public, anon, authenticated;

create or replace function public.guard_price_history_direct_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    raise exception 'price_history is append-only and cannot be modified or deleted';
  end if;

  if pg_trigger_depth() < 2
     or current_setting('app.writing_price_history', true) is distinct from 'on' then
    raise exception 'price_history can only be written by the product price trigger';
  end if;

  return new;
end;
$$;

revoke execute on function public.guard_price_history_direct_write() from public, anon, authenticated;

create trigger trg_price_history_guard
  before insert or update or delete on public.price_history
  for each row
  execute function public.guard_price_history_direct_write();

create or replace function public.record_product_price_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_auth_uid uuid;
  v_staff_id uuid;
begin
  if tg_op = 'UPDATE' and new.price_paise is not distinct from old.price_paise then
    return new;
  end if;

  v_auth_uid := auth.uid();
  if v_auth_uid is not null then
    select s.id
      into v_staff_id
      from public.staff s
     where s.user_id = v_auth_uid
       and s.store_id = new.store_id
       and s.is_active = true
     limit 1;

    if v_staff_id is null then
      raise exception 'Active store staff record required to change product price';
    end if;
  end if;

  perform set_config('app.writing_price_history', 'on', true);

  insert into public.price_history (
    store_id,
    product_id,
    old_price_paise,
    new_price_paise,
    changed_by
  ) values (
    new.store_id,
    new.id,
    case when tg_op = 'INSERT' then null else old.price_paise end,
    new.price_paise,
    v_staff_id
  );

  perform set_config('app.writing_price_history', 'off', true);
  return new;
end;
$$;

revoke execute on function public.record_product_price_history() from public, anon, authenticated;

create trigger trg_products_record_price_history
  after insert or update of price_paise on public.products
  for each row
  execute function public.record_product_price_history();

