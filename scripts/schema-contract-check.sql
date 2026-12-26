-- Strictly read-only database schema contract verification.
-- Compares every table/view, critical column, validated constraint, function signature,
-- and behavioral definition that the POS_APP Next.js codebase depends on against pg_catalog
-- and information_schema of whichever database this script is run against.
-- Performs ZERO writes, reads ZERO customer/sales rows, and is never exposed as an app route.

with
  required_relations as (
    select *
    from (
      values
        ('BASE TABLE', 'stores'),
        ('BASE TABLE', 'staff'),
        ('BASE TABLE', 'categories'),
        ('BASE TABLE', 'products'),
        ('BASE TABLE', 'price_history'),
        ('BASE TABLE', 'customers'),
        ('BASE TABLE', 'sales'),
        ('BASE TABLE', 'sale_items'),
        ('BASE TABLE', 'ledger_entries'),
        ('BASE TABLE', 'store_bill_counters'),
        ('BASE TABLE', 'store_token_counters'),
        ('BASE TABLE', 'orders'),
        ('BASE TABLE', 'order_items'),
        ('BASE TABLE', 'order_events'),
        ('VIEW', 'customer_balances')
    ) as r(expected_type, rel_name)
  ),
  relation_checks as (
    select
      1 as grp_ord,
      'relation' as contract_group,
      'public.' || r.rel_name as item_name,
      case
        when t.table_type = r.expected_type then 'PASS'
        else 'FAIL'
      end as status,
      case
        when t.table_type is null then 'missing ' || lower(r.expected_type)
        when t.table_type <> r.expected_type then 'expected ' || r.expected_type || ', got ' || t.table_type
        else lower(t.table_type) || ' exists'
      end as detail
    from required_relations r
    left join information_schema.tables t
      on t.table_schema = 'public'
     and t.table_name = r.rel_name
  ),
  required_columns as (
    select *
    from (
      values
        -- stores
        ('stores', 'id', true),
        ('stores', 'name', true),
        ('stores', 'address', true),
        ('stores', 'phone', true),
        ('stores', 'bill_header', true),
        ('stores', 'bill_footer', true),
        ('stores', 'whatsapp_template', true),
        ('stores', 'whatsapp_reminder_template', true),
        ('stores', 'whatsapp_ask_before_send', true),
        ('stores', 'timezone', true),
        ('stores', 'default_pricing_basis', true),
        ('stores', 'order_warn_minutes', true),
        ('stores', 'order_urgent_minutes', true),
        ('stores', 'whatsapp_ready_template', true),
        ('stores', 'quick_weights_g', true),
        ('stores', 'quick_amounts_paise', true),
        ('stores', 'quick_counts', true),
        -- staff
        ('staff', 'id', true),
        ('staff', 'store_id', true),
        ('staff', 'user_id', true),
        ('staff', 'name', true),
        ('staff', 'phone', true),
        ('staff', 'role', true),
        ('staff', 'can_edit_price', true),
        ('staff', 'can_void', true),
        ('staff', 'can_discount', true),
        ('staff', 'can_view_reports', true),
        ('staff', 'can_create_order', true),
        ('staff', 'can_mark_ready', true),
        ('staff', 'can_edit_order_weight', true),
        ('staff', 'can_cancel_order', true),
        ('staff', 'is_active', true),
        -- categories & products
        ('categories', 'id', true),
        ('categories', 'store_id', true),
        ('categories', 'name', true),
        ('categories', 'sort_order', true),
        ('categories', 'is_active', true),
        ('products', 'id', true),
        ('products', 'store_id', true),
        ('products', 'category_id', true),
        ('products', 'name', true),
        ('products', 'unit', true),
        ('products', 'price_paise', true),
        ('products', 'variants', true),
        ('products', 'image_path', false),
        ('products', 'pricing_basis', false),
        ('products', 'is_active', true),
        ('products', 'use_store_quick_defaults', true),
        ('products', 'quick_weights_g', false),
        ('products', 'quick_amounts_paise', false),
        ('products', 'quick_counts', false),
        -- customers & balances
        ('customers', 'id', true),
        ('customers', 'store_id', true),
        ('customers', 'name', true),
        ('customers', 'phone', false),
        ('customers', 'notes', false),
        ('customers', 'is_active', true),
        ('customer_balances', 'store_id', false),
        ('customer_balances', 'customer_id', false),
        ('customer_balances', 'balance_paise', false),
        -- sales & sale_items
        ('sales', 'id', true),
        ('sales', 'store_id', true),
        ('sales', 'staff_id', true),
        ('sales', 'customer_id', false),
        ('sales', 'payment_mode', true),
        ('sales', 'subtotal_paise', true),
        ('sales', 'discount_paise', true),
        ('sales', 'total_paise', true),
        ('sales', 'paid_paise', true),
        ('sales', 'due_paise', true),
        ('sales', 'bill_no', true),
        ('sales', 'order_id', false),
        ('sales', 'voided_at', false),
        ('sales', 'voided_by', false),
        ('sales', 'void_reason', false),
        ('sales', 'idempotency_key', false),
        ('sale_items', 'id', true),
        ('sale_items', 'store_id', true),
        ('sale_items', 'sale_id', true),
        ('sale_items', 'product_id', true),
        ('sale_items', 'product_name', true),
        ('sale_items', 'unit', true),
        ('sale_items', 'unit_price_paise', true),
        ('sale_items', 'entry_mode', true),
        ('sale_items', 'quantity', true),
        ('sale_items', 'line_total_paise', true),
        ('sale_items', 'options', true),
        -- orders, order_items, counters
        ('orders', 'id', true),
        ('orders', 'store_id', true),
        ('orders', 'token_no', true),
        ('orders', 'token_date', true),
        ('orders', 'status', true),
        ('orders', 'version', true),
        ('orders', 'sale_id', false),
        ('order_items', 'id', true),
        ('order_items', 'order_id', true),
        ('order_items', 'pricing_basis', true),
        ('order_items', 'entry_mode', true),
        ('order_items', 'planned_quantity', true),
        ('order_items', 'final_quantity', false),
        ('order_items', 'line_total_paise', true),
        ('store_bill_counters', 'store_id', true),
        ('store_bill_counters', 'last_bill_no', true),
        ('store_token_counters', 'store_id', true),
        ('store_token_counters', 'token_date', true),
        ('store_token_counters', 'last_token_no', true)
    ) as c(tbl, col, req_not_null)
  ),
  column_checks as (
    select
      2 as grp_ord,
      'column' as contract_group,
      c.tbl || '.' || c.col as item_name,
      case
        when col_info.column_name is null then 'FAIL'
        when c.req_not_null and col_info.is_nullable <> 'NO' then 'FAIL'
        else 'PASS'
      end as status,
      case
        when col_info.column_name is null then 'missing column'
        when c.req_not_null and col_info.is_nullable <> 'NO' then 'expected NOT NULL, got nullable'
        else col_info.data_type || case when col_info.is_nullable = 'NO' then ' NOT NULL' else ' nullable' end
      end as detail
    from required_columns c
    left join information_schema.columns col_info
      on col_info.table_schema = 'public'
     and col_info.table_name = c.tbl
     and col_info.column_name = c.col
  ),
  required_constraints as (
    select *
    from (
      values
        ('sales', 'sales_bill_no_positive_check'),
        ('sales', 'sales_store_bill_no_unique'),
        ('stores', 'stores_default_pricing_basis_check'),
        ('stores', 'stores_order_wait_thresholds_check'),
        ('stores', 'stores_whatsapp_ready_len_check'),
        ('products', 'products_pricing_basis_check'),
        ('staff', 'staff_owner_permissions_check'),
        ('stores', 'stores_quick_weights_check'),
        ('stores', 'stores_quick_amounts_check'),
        ('stores', 'stores_quick_counts_check'),
        ('products', 'products_quick_weights_check'),
        ('products', 'products_quick_amounts_check'),
        ('products', 'products_quick_counts_check'),
        ('products', 'products_quick_defaults_consistency'),
        ('sale_items', 'sale_items_entry_mode_check'),
        ('sale_items', 'sale_items_amount_mode_unit_check'),
        ('sale_items', 'sale_items_line_total_consistency_check'),
        ('order_items', 'order_items_entry_mode_check'),
        ('order_items', 'order_items_amount_mode_unit_check'),
        ('order_items', 'order_items_line_total_consistency_check')
    ) as rc(tbl, conname)
  ),
  constraint_checks as (
    select
      3 as grp_ord,
      'constraint' as contract_group,
      rc.tbl || '.' || rc.conname as item_name,
      case
        when con.oid is not null and con.convalidated then 'PASS'
        else 'FAIL'
      end as status,
      case
        when con.oid is null then 'missing constraint'
        when not con.convalidated then 'constraint exists but NOT VALID'
        else 'validated'
      end as detail
    from required_constraints rc
    left join pg_namespace n on n.nspname = 'public'
    left join pg_class cls on cls.relnamespace = n.oid and cls.relname = rc.tbl
    left join pg_constraint con on con.conrelid = cls.oid and con.conname = rc.conname
  ),
  required_functions as (
    select *
    from (
      values
        ('public.create_sale(uuid,text,integer,integer,jsonb,uuid,uuid)', 7, 2, 'entry_mode'),
        ('public.void_sale(uuid,text)', 2, 0, null),
        ('public.record_customer_payment(uuid,integer,text,text,uuid)', 5, 2, null),
        ('public.get_customer_ledger_summary(uuid)', 1, 0, null),
        ('public.get_sales_report(timestamptz,timestamptz,uuid)', 3, 1, 'has_derived_quantity'),
        ('public.create_order(uuid,text,integer,jsonb,uuid)', 5, 1, 'entry_mode'),
        ('public.update_order_weights(uuid,integer,jsonb)', 3, 0, 'entry_mode'),
        ('public.update_order_items(uuid,integer,uuid,text,integer,jsonb)', 6, 0, 'entry_mode'),
        ('public.update_order_details(uuid,integer,uuid,text,integer)', 5, 1, null),
        ('public.transition_order_status(uuid,integer,text)', 3, 0, null),
        ('public.complete_open_order(uuid,integer,uuid,text,integer,integer,uuid)', 7, 1, null),
        ('public.cancel_open_order(uuid,integer,text,boolean)', 4, 1, null),
        ('public.get_orders_report(timestamptz,timestamptz,uuid)', 3, 1, null),
        ('public.validate_quick_option_array(integer[],integer,integer,integer,integer,boolean)', 6, 2, null),
        ('public.derive_grams_from_amount_paise(integer,integer)', 2, 0, '500000'),
        ('public.guard_sale_item_integrity()', 0, 0, 'entry_mode'),
        ('public.guard_order_items_invariants()', 0, 0, 'entry_mode'),
        ('public.guard_sales_append_only_and_void()', 0, 0, 'bill_no'),
        ('public.assign_sale_bill_no()', 0, 0, 'store_bill_counters'),
        ('public.admin_create_store_with_owner(uuid,text,text,text,text,text,text)', 7, 0, null),
        ('public.admin_create_staff_with_pin(uuid,uuid,text,text,text,text,boolean,boolean,boolean,boolean,boolean,boolean,boolean,boolean)', 14, 8, null)
    ) as rf(sig, expected_nargs, expected_ndefaults, required_body_token)
  ),
  function_checks as (
    select
      4 as grp_ord,
      'function' as contract_group,
      rf.sig as item_name,
      case
        when p.oid is null then 'FAIL'
        when p.pronargs <> rf.expected_nargs or p.pronargdefaults <> rf.expected_ndefaults then 'FAIL'
        when rf.required_body_token is not null
         and pg_catalog.lower(coalesce(pg_catalog.pg_get_functiondef(p.oid), '')) not like '%' || pg_catalog.lower(rf.required_body_token) || '%'
        then 'FAIL'
        else 'PASS'
      end as status,
      case
        when p.oid is null then 'missing signature'
        when p.pronargs <> rf.expected_nargs or p.pronargdefaults <> rf.expected_ndefaults
          then 'args=' || p.pronargs::text || ' (expected ' || rf.expected_nargs::text || '), defaults=' || p.pronargdefaults::text || ' (expected ' || rf.expected_ndefaults::text || ')'
        when rf.required_body_token is not null
         and pg_catalog.lower(coalesce(pg_catalog.pg_get_functiondef(p.oid), '')) not like '%' || pg_catalog.lower(rf.required_body_token) || '%'
          then 'signature present, missing hardened/current body token: ' || rf.required_body_token
        else 'args=' || p.pronargs::text || ', defaults=' || p.pronargdefaults::text
      end as detail
    from required_functions rf
    left join pg_proc p on p.oid = to_regprocedure(rf.sig)
  ),
  all_checks as (
    select grp_ord, contract_group, item_name, status, detail from relation_checks
    union all
    select grp_ord, contract_group, item_name, status, detail from column_checks
    union all
    select grp_ord, contract_group, item_name, status, detail from constraint_checks
    union all
    select grp_ord, contract_group, item_name, status, detail from function_checks
  )
select
  contract_group,
  item_name,
  status,
  detail
from all_checks
order by
  case when status = 'FAIL' then 0 else 1 end,
  grp_ord,
  item_name;
