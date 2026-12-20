-- Phase 1 Task 2: Customers, sales, sale_items, ledger_entries, append-only/void triggers, and computed balance.
-- Integer paise and integer quantities only. Balance is always computed from ledger_entries.

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  phone text check (phone is null or phone ~ '^[0-9]{10,15}$'),
  notes text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_store_id_id_unique unique (store_id, id)
);

alter table public.customers enable row level security;

create trigger trg_customers_set_updated_at
  before update on public.customers
  for each row
  execute function public.set_updated_at();

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  staff_id uuid not null,
  customer_id uuid,
  payment_mode text not null check (payment_mode in ('cash', 'upi', 'credit', 'split')),
  subtotal_paise integer not null check (subtotal_paise >= 0),
  discount_paise integer not null default 0 check (discount_paise >= 0 and discount_paise <= subtotal_paise),
  total_paise integer not null check (total_paise >= 0),
  paid_paise integer not null check (paid_paise >= 0),
  due_paise integer not null check (due_paise >= 0),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text,
  created_at timestamptz not null default now(),
  constraint sales_store_id_id_unique unique (store_id, id),
  constraint sales_store_id_customer_unique unique (store_id, id, customer_id),
  constraint sales_store_staff_fkey
    foreign key (store_id, staff_id)
    references public.staff(store_id, id)
    on delete restrict,
  constraint sales_store_customer_fkey
    foreign key (store_id, customer_id)
    references public.customers(store_id, id)
    on delete restrict,
  constraint sales_store_voided_by_fkey
    foreign key (store_id, voided_by)
    references public.staff(store_id, id)
    on delete restrict,
  constraint sales_total_check
    check (total_paise = subtotal_paise - discount_paise),
  constraint sales_paid_due_check
    check (paid_paise + due_paise = total_paise),
  constraint sales_credit_requires_customer_check
    check (
      (payment_mode in ('cash', 'upi') and due_paise = 0)
      or (payment_mode = 'credit' and customer_id is not null and due_paise > 0)
      or (payment_mode = 'split' and (due_paise = 0 or customer_id is not null))
    ),
  constraint sales_void_fields_check
    check (
      (voided_at is null and voided_by is null and void_reason is null)
      or (
        voided_at is not null
        and voided_by is not null
        and void_reason is not null
        and length(btrim(void_reason)) > 0
      )
    )
);

alter table public.sales enable row level security;

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  sale_id uuid not null,
  product_id uuid not null,
  product_name text not null check (length(btrim(product_name)) > 0),
  unit text not null check (unit in ('kg', 'piece', 'pack')),
  unit_price_paise integer not null check (unit_price_paise >= 0),
  quantity integer not null check (quantity > 0),
  line_total_paise integer not null check (line_total_paise >= 0),
  options jsonb not null default '{}'::jsonb check (jsonb_typeof(options) = 'object'),
  created_at timestamptz not null default now(),
  constraint sale_items_store_sale_fkey
    foreign key (store_id, sale_id)
    references public.sales(store_id, id)
    on delete restrict,
  constraint sale_items_store_product_fkey
    foreign key (store_id, product_id)
    references public.products(store_id, id)
    on delete restrict
);

alter table public.sale_items enable row level security;

create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  customer_id uuid not null,
  sale_id uuid,
  staff_id uuid not null,
  entry_type text not null check (entry_type in ('debit', 'payment', 'reversal')),
  amount_paise integer not null check (amount_paise > 0),
  payment_mode text check (payment_mode is null or payment_mode in ('cash', 'upi')),
  note text not null default '',
  created_at timestamptz not null default now(),
  constraint ledger_entries_payment_mode_required_check
    check (
      (entry_type = 'payment' and payment_mode is not null)
      or (entry_type <> 'payment' and payment_mode is null)
    ),
  constraint ledger_entries_reversal_sale_check
    check (entry_type <> 'reversal' or sale_id is not null),
  constraint ledger_entries_debit_sale_check
    check (entry_type <> 'debit' or sale_id is not null),
  constraint ledger_entries_store_customer_fkey
    foreign key (store_id, customer_id)
    references public.customers(store_id, id)
    on delete restrict,
  constraint ledger_entries_store_sale_fkey
    foreign key (store_id, sale_id)
    references public.sales(store_id, id)
    on delete restrict,
  constraint ledger_entries_store_sale_customer_fkey
    foreign key (store_id, sale_id, customer_id)
    references public.sales(store_id, id, customer_id)
    on delete restrict,
  constraint ledger_entries_store_staff_fkey
    foreign key (store_id, staff_id)
    references public.staff(store_id, id)
    on delete restrict
);

alter table public.ledger_entries enable row level security;

-- Enforce append-only on sale_items and ledger_entries
revoke update, delete on public.sale_items, public.ledger_entries from public, anon, authenticated;
revoke delete on public.sales from public, anon, authenticated;

create or replace function public.force_created_at_now()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := now();
  return new;
end;
$$;

revoke execute on function public.force_created_at_now() from public, anon, authenticated;

create trigger trg_sales_force_created_at
  before insert on public.sales
  for each row
  execute function public.force_created_at_now();

create trigger trg_sale_items_force_created_at
  before insert on public.sale_items
  for each row
  execute function public.force_created_at_now();

create trigger trg_ledger_entries_force_created_at
  before insert on public.ledger_entries
  for each row
  execute function public.force_created_at_now();

create or replace function public.guard_sale_item_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product record;
  v_expected_line_total integer;
begin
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

create trigger trg_sale_items_integrity
  after insert on public.sale_items
  for each row
  execute function public.guard_sale_item_integrity();

create or replace function public.guard_ledger_entry_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.entry_type = 'reversal' then
    if not exists (
      select 1
        from public.ledger_entries d
       where d.store_id = new.store_id
         and d.sale_id = new.sale_id
         and d.customer_id = new.customer_id
         and d.entry_type = 'debit'
         and d.amount_paise = new.amount_paise
    ) then
      raise exception 'Reversal ledger entry requires a matching debit entry for the sale';
    end if;
  end if;

  return new;
end;
$$;

revoke execute on function public.guard_ledger_entry_integrity() from public, anon, authenticated;

create trigger trg_ledger_entries_integrity
  before insert on public.ledger_entries
  for each row
  execute function public.guard_ledger_entry_integrity();

create or replace function public.prevent_append_only_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Table %.% is append-only; % operations are forbidden', tg_table_schema, tg_table_name, tg_op;
end;
$$;

revoke execute on function public.prevent_append_only_mutation() from public, anon, authenticated;

create trigger trg_sale_items_append_only
  before update or delete on public.sale_items
  for each row
  execute function public.prevent_append_only_mutation();

create trigger trg_ledger_entries_append_only
  before update or delete on public.ledger_entries
  for each row
  execute function public.prevent_append_only_mutation();

-- Enforce append-only on sales except a one-time void transition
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
     or new.created_at is distinct from old.created_at then
    raise exception 'Only voided_at, voided_by, and void_reason may be updated on sales';
  end if;

  if new.voided_at is null
     or new.voided_by is null
     or new.void_reason is null
     or length(btrim(new.void_reason)) = 0 then
    raise exception 'Voiding a sale requires voided_at, voided_by, and a non-empty void_reason';
  end if;

  new.voided_at := now();
  return new;
end;
$$;

revoke execute on function public.guard_sales_append_only_and_void() from public, anon, authenticated;

create trigger trg_sales_append_only_and_void
  before update or delete on public.sales
  for each row
  execute function public.guard_sales_append_only_and_void();

-- Computed customer balance (never stored)
create or replace view public.customer_balances
with (security_invoker = true) as
select
  c.store_id,
  c.id as customer_id,
  coalesce(
    sum(
      case
        when le.entry_type = 'debit' then le.amount_paise
        when le.entry_type in ('payment', 'reversal') then -le.amount_paise
        else 0
      end
    ),
    0
  )::bigint as balance_paise
from public.customers c
left join public.ledger_entries le
  on le.store_id = c.store_id
 and le.customer_id = c.id
group by c.store_id, c.id;

create or replace function public.get_customer_balance(p_customer_id uuid)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    sum(
      case
        when le.entry_type = 'debit' then le.amount_paise
        when le.entry_type in ('payment', 'reversal') then -le.amount_paise
        else 0
      end
    ),
    0
  )::bigint
  from public.ledger_entries le
  where le.customer_id = p_customer_id;
$$;

