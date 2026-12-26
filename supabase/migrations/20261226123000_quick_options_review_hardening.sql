-- Review hardening for Quick Options & Entry Mode:
-- 1. Fix PL/pgSQL loop variable shadow warning in validate_quick_option_array
-- 2. Prevent int4 overflow in derive_grams_from_amount_paise before 500,000 g check
-- 3. Accumulate subtotal in bigint across multi-item RPCs and raise SQLSTATE 22023 on overflow
-- 4. Strip client-supplied actual_weight_g on direct create_sale quick checkout

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

create or replace function public.validate_quick_option_array(
  p_arr integer[],
  p_min integer,
  p_max integer,
  p_max_len integer,
  p_step integer default 1,
  p_allow_empty boolean default false
)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_len integer;
  v_val integer;
  v_prev integer := null;
begin
  if p_arr is null then
    return true;
  end if;

  v_len := coalesce(pg_catalog.cardinality(p_arr), 0);
  if v_len = 0 then
    return p_allow_empty;
  end if;

  if pg_catalog.array_ndims(p_arr) is distinct from 1 or v_len > p_max_len then
    return false;
  end if;

  for v_idx in 1..v_len loop
    v_val := p_arr[v_idx];
    if v_val is null
       or v_val < p_min
       or v_val > p_max
       or (v_val % p_step) <> 0 then
      return false;
    end if;

    if v_prev is not null and v_val <= v_prev then
      return false;
    end if;
    v_prev := v_val;
  end loop;

  return true;
end;
$$;

create or replace function public.derive_grams_from_amount_paise(
  p_amount_paise integer,
  p_unit_price_paise integer
)
returns integer
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_grams_num numeric;
begin
  if p_unit_price_paise is null or p_unit_price_paise <= 0 then
    raise exception 'Unit price must be greater than zero for amount mode'
      using errcode = '22023';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'Entered amount must be greater than zero'
      using errcode = '22023';
  end if;

  v_grams_num := round((p_amount_paise::numeric * 1000.0) / p_unit_price_paise::numeric);
  if v_grams_num < 1 then
    raise exception 'Amount is too small to buy 1 g at this price'
      using errcode = '22023';
  end if;

  if v_grams_num > 500000 then
    raise exception 'Derived weight exceeds 500000 g maximum'
      using errcode = '22023';
  end if;

  return v_grams_num::integer;
end;
$$;

create or replace function public.create_sale(
  p_customer_id uuid,
  p_payment_mode text,
  p_discount_paise integer,
  p_paid_paise integer,
  p_items jsonb,
  p_idempotency_key uuid default null,
  p_order_id uuid default null
)
returns table(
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
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_existing record;
  v_item jsonb;
  v_product_id uuid;
  v_entry_mode text;
  v_amount_paise integer;
  v_quantity integer;
  v_options jsonb;
  v_product record;
  v_order_item record;
  v_line_total integer;
  v_subtotal_bigint bigint := 0;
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
    for v_order_item in
      select
        oi.product_id,
        oi.product_name,
        oi.unit,
        oi.unit_price_paise,
        oi.pricing_basis,
        oi.entry_mode,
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
        when v_order_item.entry_mode = 'amount' then v_order_item.planned_quantity
        when v_order_item.pricing_basis = 'live_weight' then v_order_item.planned_quantity
        else coalesce(v_order_item.final_quantity, v_order_item.planned_quantity)
      end;

      v_subtotal_bigint := v_subtotal_bigint + v_order_item.line_total_paise;
      if v_subtotal_bigint > 2147483647 then
        raise exception 'Sale subtotal exceeds maximum supported amount'
          using errcode = '22023';
      end if;

      v_prepared_items := v_prepared_items || jsonb_build_array(
        jsonb_build_object(
          'product_id', v_order_item.product_id,
          'product_name', v_order_item.product_name,
          'unit', v_order_item.unit,
          'unit_price_paise', v_order_item.unit_price_paise,
          'entry_mode', v_order_item.entry_mode,
          'quantity', v_quantity,
          'line_total_paise', v_order_item.line_total_paise,
          'options', coalesce(v_order_item.options, '{}'::jsonb) || jsonb_build_object(
            'pricing_basis', v_order_item.pricing_basis,
            'planned_quantity', v_order_item.planned_quantity,
            'final_quantity', v_order_item.final_quantity
          ) || case
            when v_order_item.entry_mode = 'amount' and v_order_item.final_quantity is not null
              then jsonb_build_object('actual_weight_g', v_order_item.final_quantity)
            else '{}'::jsonb
          end
        )
      );
    end loop;

    if jsonb_array_length(v_prepared_items) = 0 then
      raise exception 'Order has no items to complete'
        using errcode = '22023';
    end if;
  else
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

      v_entry_mode := coalesce(nullif(btrim(v_item ->> 'entry_mode'), ''), 'weight');
      if v_entry_mode not in ('weight', 'amount') then
        raise exception 'Invalid item entry_mode'
          using errcode = '22023';
      end if;

      begin
        v_product_id := (v_item ->> 'product_id')::uuid;
        if v_entry_mode = 'amount' then
          v_amount_paise := (v_item ->> 'amount_paise')::integer;
        else
          v_quantity := (v_item ->> 'quantity')::integer;
        end if;
      exception when invalid_text_representation or numeric_value_out_of_range then
        raise exception 'Invalid product_id, quantity, or amount_paise'
          using errcode = '22023';
      end;

      v_options := case
        when jsonb_typeof(v_item -> 'options') = 'object'
          then (v_item -> 'options') - 'actual_weight_g'
        else '{}'::jsonb
      end;

      if octet_length(v_options::text) > 1024 then
        raise exception 'Item options payload is too large'
          using errcode = '22023';
      end if;

      if v_product_id is null then
        raise exception 'Each item requires a valid product_id'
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

      if v_entry_mode = 'amount' then
        if v_product.unit <> 'kg' then
          raise exception 'Amount mode is only supported for kg products'
            using errcode = '22023';
        end if;
        if v_amount_paise is null or v_amount_paise <= 0 or v_amount_paise > 100000000 then
          raise exception 'Amount must be between 1 and 100000000 paise'
            using errcode = '22023';
        end if;
        v_quantity := public.derive_grams_from_amount_paise(v_amount_paise, v_product.price_paise);
        v_line_total := v_amount_paise;
      else
        if v_quantity is null or v_quantity <= 0 or v_quantity > 500000 then
          raise exception 'Each item requires a valid quantity between 1 and 500000'
            using errcode = '22023';
        end if;
        if v_product.unit = 'kg' then
          v_line_total := round((v_quantity::numeric * v_product.price_paise::numeric) / 1000.0)::integer;
        else
          v_line_total := v_quantity * v_product.price_paise;
        end if;
      end if;

      v_subtotal_bigint := v_subtotal_bigint + v_line_total;
      if v_subtotal_bigint > 2147483647 then
        raise exception 'Sale subtotal exceeds maximum supported amount'
          using errcode = '22023';
      end if;

      v_prepared_items := v_prepared_items || jsonb_build_array(
        jsonb_build_object(
          'product_id', v_product.id,
          'product_name', v_product.name,
          'unit', v_product.unit,
          'unit_price_paise', v_product.price_paise,
          'entry_mode', v_entry_mode,
          'quantity', v_quantity,
          'line_total_paise', v_line_total,
          'options', v_options
        )
      );
    end loop;
  end if;

  v_subtotal_paise := v_subtotal_bigint::integer;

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
    entry_mode,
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
    elem ->> 'entry_mode',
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

create or replace function public.create_order(
  p_customer_id uuid,
  p_notes text,
  p_discount_paise integer,
  p_items jsonb,
  p_idempotency_key uuid default null
)
returns table(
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
  v_entry_mode text;
  v_amount_paise integer;
  v_quantity integer;
  v_options jsonb;
  v_product record;
  v_basis text;
  v_line_total integer;
  v_subtotal_bigint bigint := 0;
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

    v_entry_mode := coalesce(nullif(btrim(v_item ->> 'entry_mode'), ''), 'weight');
    if v_entry_mode not in ('weight', 'amount') then
      raise exception 'Invalid item entry_mode'
        using errcode = '22023';
    end if;

    begin
      v_product_id := (v_item ->> 'product_id')::uuid;
      if v_entry_mode = 'amount' then
        v_amount_paise := (v_item ->> 'amount_paise')::integer;
      else
        v_quantity := (v_item ->> 'quantity')::integer;
      end if;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Invalid product_id, quantity, or amount_paise'
        using errcode = '22023';
    end;

    v_options := case
      when jsonb_typeof(v_item -> 'options') = 'object'
        then (v_item -> 'options') - 'actual_weight_g'
      else '{}'::jsonb
    end;

    if octet_length(v_options::text) > 1024 then
      raise exception 'Item options payload is too large'
        using errcode = '22023';
    end if;

    if v_product_id is null then
      raise exception 'Each item requires a valid product_id'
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

    if v_entry_mode = 'amount' then
      if v_product.unit <> 'kg' then
        raise exception 'Amount mode is only supported for kg products'
          using errcode = '22023';
      end if;
      if v_amount_paise is null or v_amount_paise <= 0 or v_amount_paise > 100000000 then
        raise exception 'Amount must be between 1 and 100000000 paise'
          using errcode = '22023';
      end if;
      v_quantity := public.derive_grams_from_amount_paise(v_amount_paise, v_product.price_paise);
      v_line_total := v_amount_paise;
    else
      if v_quantity is null or v_quantity <= 0 or v_quantity > 500000 then
        raise exception 'Each item requires a valid quantity between 1 and 500000'
          using errcode = '22023';
      end if;
      v_line_total := public.compute_order_item_line_total(
        v_product.unit,
        v_product.price_paise,
        v_basis,
        v_quantity,
        null
      );
    end if;

    v_subtotal_bigint := v_subtotal_bigint + v_line_total;
    if v_subtotal_bigint > 2147483647 then
      raise exception 'Order subtotal exceeds maximum supported amount'
        using errcode = '22023';
    end if;

    v_prepared_items := v_prepared_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'unit', v_product.unit,
        'unit_price_paise', v_product.price_paise,
        'pricing_basis', v_basis,
        'entry_mode', v_entry_mode,
        'planned_quantity', v_quantity,
        'line_total_paise', v_line_total,
        'options', v_options
      )
    );
  end loop;

  v_subtotal_paise := v_subtotal_bigint::integer;

  if v_discount_paise > v_subtotal_paise then
    raise exception 'Discount cannot exceed subtotal'
      using errcode = '22023';
  end if;

  v_total_paise := v_subtotal_paise - v_discount_paise;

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
    entry_mode,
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
    elem ->> 'entry_mode',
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

create or replace function public.update_order_items(
  p_order_id uuid,
  p_expected_version integer,
  p_customer_id uuid,
  p_notes text,
  p_discount_paise integer,
  p_items jsonb
)
returns table(
  order_id uuid,
  version integer,
  subtotal_paise integer,
  discount_paise integer,
  total_paise integer
)
language plpgsql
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
  v_entry_mode text;
  v_amount_paise integer;
  v_quantity integer;
  v_options jsonb;
  v_product record;
  v_basis text;
  v_line_total integer;
  v_subtotal_bigint bigint := 0;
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

    v_entry_mode := coalesce(nullif(btrim(v_item ->> 'entry_mode'), ''), 'weight');
    if v_entry_mode not in ('weight', 'amount') then
      raise exception 'Invalid item entry_mode'
        using errcode = '22023';
    end if;

    begin
      v_product_id := (v_item ->> 'product_id')::uuid;
      if v_entry_mode = 'amount' then
        v_amount_paise := (v_item ->> 'amount_paise')::integer;
      else
        v_quantity := (v_item ->> 'quantity')::integer;
      end if;
    exception when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'Invalid product_id, quantity, or amount_paise'
        using errcode = '22023';
    end;

    v_options := case
      when jsonb_typeof(v_item -> 'options') = 'object'
        then (v_item -> 'options') - 'actual_weight_g'
      else '{}'::jsonb
    end;

    if octet_length(v_options::text) > 1024 then
      raise exception 'Item options payload is too large'
        using errcode = '22023';
    end if;

    if v_product_id is null then
      raise exception 'Each item requires a valid product_id'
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

    if v_entry_mode = 'amount' then
      if v_product.unit <> 'kg' then
        raise exception 'Amount mode is only supported for kg products'
          using errcode = '22023';
      end if;
      if v_amount_paise is null or v_amount_paise <= 0 or v_amount_paise > 100000000 then
        raise exception 'Amount must be between 1 and 100000000 paise'
          using errcode = '22023';
      end if;
      v_quantity := public.derive_grams_from_amount_paise(v_amount_paise, v_product.price_paise);
      v_line_total := v_amount_paise;
    else
      if v_quantity is null or v_quantity <= 0 or v_quantity > 500000 then
        raise exception 'Each item requires a valid quantity between 1 and 500000'
          using errcode = '22023';
      end if;
      v_line_total := public.compute_order_item_line_total(
        v_product.unit,
        v_product.price_paise,
        v_basis,
        v_quantity,
        null
      );
    end if;

    v_subtotal_bigint := v_subtotal_bigint + v_line_total;
    if v_subtotal_bigint > 2147483647 then
      raise exception 'Order subtotal exceeds maximum supported amount'
        using errcode = '22023';
    end if;

    v_prepared_items := v_prepared_items || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_product.id,
        'product_name', v_product.name,
        'unit', v_product.unit,
        'unit_price_paise', v_product.price_paise,
        'pricing_basis', v_basis,
        'entry_mode', v_entry_mode,
        'planned_quantity', v_quantity,
        'line_total_paise', v_line_total,
        'options', v_options
      )
    );
  end loop;

  v_subtotal_paise := v_subtotal_bigint::integer;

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
    entry_mode,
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
    elem ->> 'entry_mode',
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

commit;

