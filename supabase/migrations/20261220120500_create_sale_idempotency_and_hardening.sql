-- Phase 4 security & reliability hardening:
-- 1. Idempotency key on public.sales so flaky-network retries never double-bill or double-debit.
-- 2. Strict direct-RPC validation in create_sale (NULL payment mode, quantity bounds, options size, active category).

alter table public.sales
  add column if not exists idempotency_key uuid;

create unique index if not exists sales_store_idempotency_key_idx
  on public.sales (store_id, idempotency_key)
  where idempotency_key is not null;

drop function if exists public.create_sale(uuid, text, integer, integer, jsonb);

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

  -- Idempotent retry return: never create a duplicate sale or double-debit
  if p_idempotency_key is not null then
    select s.id, s.subtotal_paise, s.discount_paise, s.total_paise,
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
  returning id, public.sales.created_at
  into v_sale_id, v_created_at;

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

