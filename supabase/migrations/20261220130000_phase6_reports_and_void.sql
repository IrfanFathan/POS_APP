-- Phase 6: Atomic void_sale RPC, server-side sales report RPC, WhatsApp settings columns,
-- and SQL alignment for has_permission('view_reports').

-- 1. Additional WhatsApp template settings on public.stores (bounded lengths)
alter table public.stores
  add column if not exists whatsapp_reminder_template text not null default '',
  add column if not exists whatsapp_ask_before_send boolean not null default true;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conname = 'stores_whatsapp_reminder_len_check'
       and conrelid = 'public.stores'::regclass
  ) then
    alter table public.stores
      add constraint stores_whatsapp_reminder_len_check
      check (char_length(whatsapp_reminder_template) <= 500);
  end if;
end $$;

-- 2. Align has_permission('view_reports') strictly with app layer (owner OR manager with toggle)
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

-- 3. Atomic void_sale RPC: marks sale voided and reverses any ledger debit in one transaction
create or replace function public.void_sale(
  p_sale_id uuid,
  p_reason text
)
returns table (
  sale_id uuid,
  voided_at timestamptz,
  voided_by uuid,
  void_reason text,
  reversed_due_paise integer,
  customer_balance_paise bigint
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_store_id uuid;
  v_staff_id uuid;
  v_reason text := btrim(coalesce(p_reason, ''), E' \t\r\n');
  v_sale record;
  v_voided_at timestamptz;
  v_reversed_paise integer := 0;
  v_balance_paise bigint := 0;
  v_debit_exists boolean := false;
  v_reversal_exists boolean := false;
begin
  v_store_id := public.current_store_id();
  v_staff_id := public.current_staff_id();

  if v_store_id is null or v_staff_id is null then
    raise exception 'Active store staff record required to void a sale'
      using errcode = '42501';
  end if;

  if not public.has_permission('void') then
    raise exception 'Permission void is required to void a sale'
      using errcode = '42501';
  end if;

  if p_sale_id is null then
    raise exception 'Sale ID is required'
      using errcode = '22023';
  end if;

  if length(v_reason) = 0 or length(v_reason) > 200 then
    raise exception 'Void reason must be between 1 and 200 characters'
      using errcode = '22023';
  end if;

  -- Plain SELECT (not FOR UPDATE) because sales_update_void RLS hides already-voided rows
  select s.id, s.customer_id, s.due_paise, s.voided_at
    into v_sale
    from public.sales s
   where s.store_id = v_store_id
     and s.id = p_sale_id;

  if not found then
    raise exception 'Sale not found in store'
      using errcode = '23503';
  end if;

  if v_sale.voided_at is not null then
    raise exception 'Sale is already voided'
      using errcode = '23505';
  end if;

  update public.sales s
     set voided_at = now(),
         voided_by = v_staff_id,
         void_reason = v_reason
   where s.store_id = v_store_id
     and s.id = p_sale_id
     and s.voided_at is null
  returning s.voided_at
  into v_voided_at;

  if not found or v_voided_at is null then
    raise exception 'Sale is already voided'
      using errcode = '23505';
  end if;

  if v_sale.due_paise > 0 and v_sale.customer_id is not null then
    select exists (
      select 1
        from public.ledger_entries le
       where le.store_id = v_store_id
         and le.sale_id = p_sale_id
         and le.customer_id = v_sale.customer_id
         and le.entry_type = 'debit'
         and le.amount_paise = v_sale.due_paise
    ) into v_debit_exists;

    select exists (
      select 1
        from public.ledger_entries le
       where le.store_id = v_store_id
         and le.sale_id = p_sale_id
         and le.entry_type = 'reversal'
    ) into v_reversal_exists;

    if v_debit_exists and not v_reversal_exists then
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
        v_sale.customer_id,
        p_sale_id,
        v_staff_id,
        'reversal',
        v_sale.due_paise,
        null,
        left('Sale voided: ' || v_reason, 200)
      );
      v_reversed_paise := v_sale.due_paise;
    end if;

    v_balance_paise := public.get_customer_balance(v_sale.customer_id);
  end if;

  return query
  select
    p_sale_id,
    v_voided_at,
    v_staff_id,
    v_reason,
    v_reversed_paise,
    v_balance_paise;
end;
$$;

revoke execute on function public.void_sale(uuid, text) from public, anon;
grant execute on function public.void_sale(uuid, text) to authenticated;

-- 4. Server-side aggregated sales report RPC (no PostgREST 1,000-row truncation)
create or replace function public.get_sales_report(
  p_start_at timestamptz,
  p_end_at timestamptz,
  p_staff_id uuid default null
)
returns table (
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
security invoker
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
        sum(si.line_total_paise)::bigint as revenue_paise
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

revoke execute on function public.get_sales_report(timestamptz, timestamptz, uuid) from public, anon;
grant execute on function public.get_sales_report(timestamptz, timestamptz, uuid) to authenticated;
