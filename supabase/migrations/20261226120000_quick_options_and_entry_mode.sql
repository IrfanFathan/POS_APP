-- Quick weight, quick amount, and entry_mode ('weight' | 'amount')
-- Local & production-safe migration with strict lock/statement timeouts.

begin;

set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- =====================================================================
-- 1. Validation & derivation helpers
-- =====================================================================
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
  v_i integer;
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

  for v_i in 1..v_len loop
    v_val := p_arr[v_i];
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
  v_grams integer;
begin
  if p_unit_price_paise is null or p_unit_price_paise <= 0 then
    raise exception 'Unit price must be greater than zero for amount mode'
      using errcode = '22023';
  end if;

  if p_amount_paise is null or p_amount_paise <= 0 then
    raise exception 'Entered amount must be greater than zero'
      using errcode = '22023';
  end if;

  v_grams := round((p_amount_paise::numeric * 1000.0) / p_unit_price_paise::numeric)::integer;
  if v_grams < 1 then
    raise exception 'Amount is too small to buy 1 g at this price'
      using errcode = '22023';
  end if;

  return v_grams;
end;
$$;

-- =====================================================================
-- 2. Store-level default quick options (owner-editable via stores_update_owner)
-- =====================================================================
alter table public.stores
  add column if not exists quick_weights_g integer[] not null default array[100, 200, 250, 500, 1000, 2000],
  add column if not exists quick_amounts_paise integer[] not null default array[10000, 20000, 50000],
  add column if not exists quick_counts integer[] not null default array[1, 6, 12, 30];

alter table public.stores
  drop constraint if exists stores_quick_weights_check,
  drop constraint if exists stores_quick_amounts_check,
  drop constraint if exists stores_quick_counts_check;

alter table public.stores
  add constraint stores_quick_weights_check
    check (public.validate_quick_option_array(quick_weights_g, 1, 20000, 6, 1, false)),
  add constraint stores_quick_amounts_check
    check (public.validate_quick_option_array(quick_amounts_paise, 1000, 1000000, 6, 100, false)),
  add constraint stores_quick_counts_check
    check (public.validate_quick_option_array(quick_counts, 1, 1000, 6, 1, false));

-- =====================================================================
-- 3. Per-product quick option overrides (manager/owner editable; empty allowed)
-- =====================================================================
alter table public.products
  add column if not exists use_store_quick_defaults boolean not null default true,
  add column if not exists quick_weights_g integer[] null,
  add column if not exists quick_amounts_paise integer[] null,
  add column if not exists quick_counts integer[] null;

alter table public.products
  drop constraint if exists products_quick_weights_check,
  drop constraint if exists products_quick_amounts_check,
  drop constraint if exists products_quick_counts_check,
  drop constraint if exists products_quick_defaults_consistency;

alter table public.products
  add constraint products_quick_weights_check
    check (public.validate_quick_option_array(quick_weights_g, 1, 20000, 6, 1, true)),
  add constraint products_quick_amounts_check
    check (public.validate_quick_option_array(quick_amounts_paise, 1000, 1000000, 6, 100, true)),
  add constraint products_quick_counts_check
    check (public.validate_quick_option_array(quick_counts, 1, 1000, 6, 1, true)),
  add constraint products_quick_defaults_consistency
    check (
      not use_store_quick_defaults
      or (
        quick_weights_g is null
        and quick_amounts_paise is null
        and quick_counts is null
      )
    );

-- =====================================================================
-- 4. sale_items & order_items entry_mode ('weight' | 'amount')
-- =====================================================================
alter table public.sale_items
  add column if not exists entry_mode text not null default 'weight';

alter table public.sale_items
  drop constraint if exists sale_items_entry_mode_check,
  drop constraint if exists sale_items_amount_mode_unit_check,
  drop constraint if exists sale_items_line_total_consistency_check;

alter table public.sale_items
  add constraint sale_items_entry_mode_check
    check (entry_mode in ('weight', 'amount')),
  add constraint sale_items_amount_mode_unit_check
    check (entry_mode = 'weight' or unit = 'kg'),
  add constraint sale_items_line_total_consistency_check
    check (
      (
        entry_mode = 'weight'
        and (
          (unit = 'kg' and line_total_paise = round((quantity::numeric * unit_price_paise::numeric) / 1000.0)::integer)
          or (unit in ('piece', 'pack') and line_total_paise = quantity * unit_price_paise)
        )
      )
      or (
        entry_mode = 'amount'
        and unit = 'kg'
        and unit_price_paise > 0
        and line_total_paise > 0
        and abs(
          line_total_paise - round((quantity::numeric * unit_price_paise::numeric) / 1000.0)::integer
        ) <= (ceil(unit_price_paise::numeric / 2000.0)::integer + 1)
      )
    );

alter table public.order_items
  add column if not exists entry_mode text not null default 'weight';

alter table public.order_items
  drop constraint if exists order_items_entry_mode_check,
  drop constraint if exists order_items_amount_mode_unit_check,
  drop constraint if exists order_items_line_total_consistency_check;

alter table public.order_items
  add constraint order_items_entry_mode_check
    check (entry_mode in ('weight', 'amount')),
  add constraint order_items_amount_mode_unit_check
    check (entry_mode = 'weight' or unit = 'kg'),
  add constraint order_items_line_total_consistency_check
    check (
      (
        entry_mode = 'weight'
        and (
          (
            unit = 'kg'
            and line_total_paise = round((
              (case when pricing_basis = 'live_weight' then planned_quantity else coalesce(final_quantity, planned_quantity) end)::numeric
              * unit_price_paise::numeric
            ) / 1000.0)::integer
          )
          or (
            unit in ('piece', 'pack')
            and line_total_paise = (case when pricing_basis = 'live_weight' then planned_quantity else coalesce(final_quantity, planned_quantity) end) * unit_price_paise
          )
        )
      )
      or (
        entry_mode = 'amount'
        and unit = 'kg'
        and unit_price_paise > 0
        and line_total_paise > 0
        and abs(
          line_total_paise - round((planned_quantity::numeric * unit_price_paise::numeric) / 1000.0)::integer
        ) <= (ceil(unit_price_paise::numeric / 2000.0)::integer + 1)
      )
    );

-- =====================================================================
-- 5. Integrity triggers for sale_items & order_items
-- =====================================================================
create or replace function public.guard_sale_item_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product record;
  v_order_id uuid;
  v_order_item record;
  v_expected_line_total integer;
  v_expected_grams integer;
begin
  if new.entry_mode is null or new.entry_mode not in ('weight', 'amount') then
    raise exception 'Invalid sale item entry_mode';
  end if;

  select s.order_id
    into v_order_id
    from public.sales s
   where s.store_id = new.store_id
     and s.id = new.sale_id;

  if v_order_id is not null then
    -- Completing an open order: authorize snapshot price & billable values from order_items
    select
      oi.product_id,
      oi.unit,
      oi.unit_price_paise,
      oi.pricing_basis,
      oi.planned_quantity,
      oi.final_quantity,
      oi.line_total_paise,
      oi.entry_mode
      into v_order_item
      from public.order_items oi
     where oi.store_id = new.store_id
       and oi.order_id = v_order_id
       and oi.product_id = new.product_id
       and oi.unit = new.unit
       and oi.unit_price_paise = new.unit_price_paise
       and oi.entry_mode = new.entry_mode
       and oi.line_total_paise = new.line_total_paise
       and new.quantity = case
         when oi.entry_mode = 'amount' then oi.planned_quantity
         when oi.pricing_basis = 'live_weight' then oi.planned_quantity
         else coalesce(oi.final_quantity, oi.planned_quantity)
       end
     limit 1;

    if not found then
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

  if new.entry_mode = 'amount' then
    if new.unit <> 'kg' then
      raise exception 'Amount mode is only supported for kg products';
    end if;
    v_expected_grams := public.derive_grams_from_amount_paise(new.line_total_paise, new.unit_price_paise);
    if new.quantity is distinct from v_expected_grams then
      raise exception 'sale_items.quantity must match derived grams for entered amount';
    end if;
    return new;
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
  v_expected_grams integer;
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

  if new.entry_mode is null or new.entry_mode not in ('weight', 'amount') then
    raise exception 'Invalid order item entry_mode'
      using errcode = '22023';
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
    -- UPDATE: snapshot identity, price, unit, entry_mode, and pricing_basis are strictly immutable
    if new.id is distinct from old.id
       or new.store_id is distinct from old.store_id
       or new.order_id is distinct from old.order_id
       or new.product_id is distinct from old.product_id
       or new.product_name is distinct from old.product_name
       or new.unit is distinct from old.unit
       or new.unit_price_paise is distinct from old.unit_price_paise
       or new.pricing_basis is distinct from old.pricing_basis
       or new.entry_mode is distinct from old.entry_mode
       or new.created_at is distinct from old.created_at then
      raise exception 'Snapshot product fields on order_items cannot be modified'
        using errcode = '42501';
    end if;

    if new.planned_quantity is distinct from old.planned_quantity
       and v_order_status <> 'new' then
      raise exception 'Planned quantity cannot be changed after preparation starts'
        using errcode = '42501';
    end if;

    if new.entry_mode = 'amount' and new.line_total_paise is distinct from old.line_total_paise then
      raise exception 'Amount-mode order line total stays fixed'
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

  if new.entry_mode = 'amount' then
    if new.unit <> 'kg' then
      raise exception 'Amount mode is only supported for kg products'
        using errcode = '22023';
    end if;
    v_expected_grams := public.derive_grams_from_amount_paise(new.line_total_paise, new.unit_price_paise);
    if new.planned_quantity is distinct from v_expected_grams then
      raise exception 'order_items.planned_quantity must match derived grams for entered amount'
        using errcode = '22023';
    end if;
    return new;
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

-- =====================================================================
-- 6. RPCs: create_sale, create_order, update_order_items, update_order_weights, get_sales_report
-- =====================================================================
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

      v_subtotal_paise := v_subtotal_paise + v_order_item.line_total_paise;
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
    -- Direct quick checkout path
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
        when jsonb_typeof(v_item -> 'options') = 'object' then v_item -> 'options'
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
        if v_quantity > 500000 then
          raise exception 'Derived weight exceeds 500000 g maximum'
            using errcode = '22023';
        end if;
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

      v_subtotal_paise := v_subtotal_paise + v_line_total;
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
      when jsonb_typeof(v_item -> 'options') = 'object' then v_item -> 'options'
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
      if v_quantity > 500000 then
        raise exception 'Derived weight exceeds 500000 g maximum'
          using errcode = '22023';
      end if;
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

    v_subtotal_paise := v_subtotal_paise + v_line_total;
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
      when jsonb_typeof(v_item -> 'options') = 'object' then v_item -> 'options'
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
      if v_quantity > 500000 then
        raise exception 'Derived weight exceeds 500000 g maximum'
          using errcode = '22023';
      end if;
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

    v_subtotal_paise := v_subtotal_paise + v_line_total;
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

create or replace function public.update_order_weights(
  p_order_id uuid,
  p_expected_version integer,
  p_weights jsonb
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
           oi.entry_mode, oi.planned_quantity, oi.final_quantity, oi.line_total_paise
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

    if v_existing_item.entry_mode = 'amount' then
      -- Amount line: entered rupee total stays fixed; planned weight stays the derived target
      v_planned_qty := v_existing_item.planned_quantity;
      v_new_line_total := v_existing_item.line_total_paise;
    else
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
    end if;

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
    jsonb_build_object('changes', v_changes)
  );

  return query
  select p_order_id, v_order.version + 1, v_new_subtotal, v_order.discount_paise, v_new_total;
end;
$$;

create or replace function public.get_sales_report(
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_staff_id uuid default null
)
returns table(
  total_bills bigint,
  voided_bills bigint,
  total_sales_paise bigint,
  cash_paise bigint,
  upi_paise bigint,
  split_paid_paise bigint,
  credit_paise bigint,
  outstanding_due_paise bigint,
  due_customer_count bigint,
  top_items jsonb,
  sales_by_staff jsonb
)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_total_bills bigint := 0;
  v_voided_bills bigint := 0;
  v_total_sales_paise bigint := 0;
  v_cash_paise bigint := 0;
  v_upi_paise bigint := 0;
  v_split_paid_paise bigint := 0;
  v_credit_paise bigint := 0;
  v_outstanding_due_paise bigint := 0;
  v_due_customer_count bigint := 0;
  v_top_items jsonb := '[]'::jsonb;
  v_sales_by_staff jsonb := '[]'::jsonb;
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

  select
    count(*) filter (where s.voided_at is null)::bigint,
    count(*) filter (where s.voided_at is not null)::bigint,
    coalesce(sum(s.total_paise) filter (where s.voided_at is null), 0)::bigint,
    coalesce(sum(s.paid_paise) filter (where s.voided_at is null and s.payment_mode = 'cash'), 0)::bigint,
    coalesce(sum(s.paid_paise) filter (where s.voided_at is null and s.payment_mode = 'upi'), 0)::bigint,
    coalesce(sum(s.paid_paise) filter (where s.voided_at is null and s.payment_mode = 'split'), 0)::bigint,
    coalesce(sum(s.due_paise) filter (where s.voided_at is null), 0)::bigint
    into
      v_total_bills,
      v_voided_bills,
      v_total_sales_paise,
      v_cash_paise,
      v_upi_paise,
      v_split_paid_paise,
      v_credit_paise
    from public.sales s
   where s.store_id = v_store_id
     and s.created_at >= p_start_at
     and s.created_at < p_end_at
     and (p_staff_id is null or s.staff_id = p_staff_id);

  select
    coalesce(sum(cb.balance_paise) filter (where cb.balance_paise > 0), 0)::bigint,
    count(*) filter (where cb.balance_paise > 0)::bigint
    into v_outstanding_due_paise, v_due_customer_count
    from public.customer_balances cb
   where cb.store_id = v_store_id;

  select coalesce(jsonb_agg(item_row order by item_row.revenue_paise desc, item_row.product_name asc), '[]'::jsonb)
    into v_top_items
    from (
      select
        si.product_id,
        si.product_name,
        si.unit,
        sum(si.quantity)::bigint as qty_sum,
        sum(si.line_total_paise)::bigint as revenue_paise,
        bool_or(si.entry_mode = 'amount') as has_derived_quantity
      from public.sale_items si
      join public.sales s
        on s.store_id = si.store_id
       and s.id = si.sale_id
      where s.store_id = v_store_id
        and s.voided_at is null
        and s.created_at >= p_start_at
        and s.created_at < p_end_at
        and (p_staff_id is null or s.staff_id = p_staff_id)
      group by si.product_id, si.product_name, si.unit
      order by revenue_paise desc, si.product_name asc
      limit 5
    ) as item_row;

  select coalesce(jsonb_agg(staff_row order by staff_row.total_paise desc, staff_row.staff_name asc), '[]'::jsonb)
    into v_sales_by_staff
    from (
      select
        s.staff_id,
        st.name as staff_name,
        count(*)::bigint as bills_count,
        sum(s.total_paise)::bigint as total_paise
      from public.sales s
      join public.staff st
        on st.store_id = s.store_id
       and st.id = s.staff_id
      where s.store_id = v_store_id
        and s.voided_at is null
        and s.created_at >= p_start_at
        and s.created_at < p_end_at
        and (p_staff_id is null or s.staff_id = p_staff_id)
      group by s.staff_id, st.name
      order by total_paise desc, st.name asc
    ) as staff_row;

  return query
  select
    v_total_bills,
    v_voided_bills,
    v_total_sales_paise,
    v_cash_paise,
    v_upi_paise,
    v_split_paid_paise,
    v_credit_paise,
    v_outstanding_due_paise,
    v_due_customer_count,
    v_top_items,
    v_sales_by_staff;
end;
$$;

commit;

