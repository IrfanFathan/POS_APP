-- F-02: Sequential per-store bill numbers (`bill_no`) with isolated transactional counter,
-- hardened SECURITY DEFINER insert assignment, concurrency-safe create_sale allocation,
-- and migration-only verified backfill.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Isolated 1-row-per-store bill counter (no direct client access)
create table public.store_bill_counters (
  store_id uuid primary key references public.stores(id) on delete restrict,
  last_bill_no integer not null default 0 check (last_bill_no >= 0),
  updated_at timestamptz not null default now()
);

alter table public.store_bill_counters enable row level security;
revoke all on public.store_bill_counters from public, anon, authenticated;

-- 2. Add nullable bill_no on sales prior to deterministic backfill
alter table public.sales
  add column bill_no integer;

-- 3. Snapshot pre-backfill row count and full-row checksum (excluding new bill_no)
create temporary table _f02_sales_audit on commit drop as
select
  count(*)::bigint as row_count,
  md5(
    coalesce(
      string_agg(
        concat_ws(
          '|',
          id,
          store_id,
          staff_id,
          coalesce(customer_id::text, ''),
          payment_mode,
          subtotal_paise,
          discount_paise,
          total_paise,
          paid_paise,
          due_paise,
          coalesce(voided_at::text, ''),
          coalesce(voided_by::text, ''),
          coalesce(void_reason, ''),
          created_at::text,
          coalesce(idempotency_key::text, '')
        ),
        E'\n' order by id
      ),
      ''
    )
  ) as data_checksum
from public.sales;

-- 4. Migration-transaction-only exception on sales append-only trigger:
-- allows ONLY setting NULL bill_no -> positive integer by postgres/supabase_admin
-- while all other columns remain strictly unchanged and DELETE stays forbidden.
create or replace function public.guard_sales_append_only_and_void()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'sales rows are append-only and cannot be deleted';
  end if;

  if current_user in ('postgres', 'supabase_admin')
     and session_user in ('postgres', 'supabase_admin')
     and old.bill_no is null
     and new.bill_no is not null
     and new.bill_no > 0
     and new.id is not distinct from old.id
     and new.store_id is not distinct from old.store_id
     and new.staff_id is not distinct from old.staff_id
     and new.customer_id is not distinct from old.customer_id
     and new.payment_mode is not distinct from old.payment_mode
     and new.subtotal_paise is not distinct from old.subtotal_paise
     and new.discount_paise is not distinct from old.discount_paise
     and new.total_paise is not distinct from old.total_paise
     and new.paid_paise is not distinct from old.paid_paise
     and new.due_paise is not distinct from old.due_paise
     and new.voided_at is not distinct from old.voided_at
     and new.voided_by is not distinct from old.voided_by
     and new.void_reason is not distinct from old.void_reason
     and new.created_at is not distinct from old.created_at
     and new.idempotency_key is not distinct from old.idempotency_key then
    return new;
  end if;

  raise exception 'Backfill guard: unexpected sales mutation during migration';
end;
$$;

revoke all on function public.guard_sales_append_only_and_void() from public, anon, authenticated;

-- 5. Deterministic backfill per store (created_at ASC, id ASC) covering active and voided sales
with numbered as (
  select
    id,
    row_number() over (
      partition by store_id
      order by created_at asc, id asc
    )::integer as seq_no
  from public.sales
)
update public.sales s
   set bill_no = n.seq_no
  from numbered n
 where s.id = n.id;

-- Seed per-store counter for all existing stores
insert into public.store_bill_counters (store_id, last_bill_no, updated_at)
select
  st.id,
  coalesce(max(s.bill_no), 0)::integer,
  pg_catalog.now()
from public.stores st
left join public.sales s
  on s.store_id = st.id
group by st.id
on conflict (store_id) do update
  set last_bill_no = excluded.last_bill_no,
      updated_at = pg_catalog.now();

-- 6. Lock down constraints and immediately restore strict runtime append-only trigger (zero exception left)
alter table public.sales
  alter column bill_no set not null;

alter table public.sales
  add constraint sales_bill_no_positive_check check (bill_no > 0);

alter table public.sales
  add constraint sales_store_bill_no_unique unique (store_id, bill_no);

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
     or new.bill_no is distinct from old.bill_no then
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

-- 7. Verify post-backfill row count, checksum invariance, and store counter parity
do $$
declare
  v_audit record;
  v_post_count bigint;
  v_post_checksum text;
  v_bad_store record;
begin
  select row_count, data_checksum into v_audit from _f02_sales_audit;

  select
    count(*)::bigint,
    md5(
      coalesce(
        string_agg(
          concat_ws(
            '|',
            id,
            store_id,
            staff_id,
            coalesce(customer_id::text, ''),
            payment_mode,
            subtotal_paise,
            discount_paise,
            total_paise,
            paid_paise,
            due_paise,
            coalesce(voided_at::text, ''),
            coalesce(voided_by::text, ''),
            coalesce(void_reason, ''),
            created_at::text,
            coalesce(idempotency_key::text, '')
          ),
          E'\n' order by id
        ),
        ''
      )
    )
  into v_post_count, v_post_checksum
  from public.sales;

  if v_post_count is distinct from v_audit.row_count then
    raise exception 'F-02 backfill count mismatch: expected %, got %', v_audit.row_count, v_post_count;
  end if;

  if v_post_checksum is distinct from v_audit.data_checksum then
    raise exception 'F-02 backfill modified non-bill_no data: expected %, got %', v_audit.data_checksum, v_post_checksum;
  end if;

  select st.id, count(s.id) as sale_cnt, min(s.bill_no) as min_bn, max(s.bill_no) as max_bn, c.last_bill_no
    into v_bad_store
    from public.stores st
    left join public.sales s on s.store_id = st.id
    left join public.store_bill_counters c on c.store_id = st.id
   group by st.id, c.last_bill_no
  having c.last_bill_no is null
      or c.last_bill_no <> coalesce(max(s.bill_no), 0)
      or (count(s.id) > 0 and (min(s.bill_no) <> 1 or max(s.bill_no) <> count(s.id)));

  if found then
    raise exception 'F-02 backfill store sequence invariant failed for store %', v_bad_store.id;
  end if;
end $$;

-- 8. Hardened BEFORE INSERT trigger allocating per-store sequential bill_no
create or replace function public.assign_sale_bill_no()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and new.store_id is distinct from public.current_store_id() then
    raise exception 'Cannot insert sale for another store'
      using errcode = '42501';
  end if;

  if new.bill_no is not null then
    raise exception 'bill_no is server-assigned and cannot be supplied by clients'
      using errcode = '42501';
  end if;

  insert into public.store_bill_counters (store_id, last_bill_no, updated_at)
  values (new.store_id, 1, pg_catalog.now())
  on conflict (store_id) do update
    set last_bill_no = public.store_bill_counters.last_bill_no + 1,
        updated_at = pg_catalog.now()
  returning last_bill_no into new.bill_no;

  return new;
end;
$$;

revoke all on function public.assign_sale_bill_no() from public, anon, authenticated;

create trigger trg_sales_assign_bill_no
  before insert on public.sales
  for each row
  execute function public.assign_sale_bill_no();

-- 9. Update create_sale RPC: keep SECURITY INVOKER, place per-store advisory lock as late as possible
-- right before write section + re-check idempotency under READ COMMITTED, and return bill_no.
drop function if exists public.create_sale(uuid, text, integer, integer, jsonb, uuid);

create or replace function public.create_sale(
  p_customer_id uuid,
  p_payment_mode text,
  p_discount_paise integer,
  p_paid_paise integer,
  p_items jsonb,
  p_idempotency_key uuid default null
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

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Sale items must be a JSON array'
      using errcode = '22023';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 200 then
    raise exception 'A sale must contain between 1 and 200 items'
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

  -- Late per-store lock right before write section (keeps reads/validation lock-free;
  -- different stores hash to distinct keys so cross-store sales run in parallel)
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_store_id::text, 20260201)
  );

  -- Post-lock idempotency re-check under READ COMMITTED catches simultaneous retries cleanly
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

  -- bill_no is assigned deterministically by trg_sales_assign_bill_no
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
    idempotency_key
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
    p_idempotency_key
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

revoke execute on function public.create_sale(uuid, text, integer, integer, jsonb, uuid) from public, anon;
grant execute on function public.create_sale(uuid, text, integer, integer, jsonb, uuid) to authenticated;

commit;

