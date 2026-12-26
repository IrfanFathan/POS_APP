-- Read-only post-migration verification checks across F-02 Bill Numbers, Open Orders,
-- and Quick Options & Entry Mode.
-- Safe to run against local, staging, or production after applying all migrations through
-- supabase/migrations/20261226123000_quick_options_review_hardening.sql.
-- Performs zero writes and outputs PASS or FAIL per check.

with
  sales_stats as (
    select
      count(*)::bigint as total_sales,
      count(*) filter (where bill_no is null)::bigint as null_bill_nos,
      count(*) filter (where bill_no <= 0)::bigint as non_positive_bill_nos,
      count(distinct (store_id, bill_no))::bigint as distinct_store_bill_pairs
    from public.sales
  ),
  dup_pairs as (
    select count(*)::bigint as duplicate_groups
    from (
      select store_id, bill_no
      from public.sales
      group by store_id, bill_no
      having count(*) > 1
    ) d
  ),
  store_counter_mismatches as (
    select
      count(*)::bigint as mismatch_count,
      coalesce(string_agg(st.name || ' (' || st.id::text || ')', ', ' order by st.id), '') as stores_list
    from public.stores st
    left join public.sales s on s.store_id = st.id
    left join public.store_bill_counters c on c.store_id = st.id
    group by st.id, st.name, c.last_bill_no
    having coalesce(c.last_bill_no, 0) <> coalesce(max(s.bill_no), 0)
        or (count(s.id) > 0 and c.last_bill_no is null)
  ),
  mismatch_summary as (
    select
      count(*)::bigint as mismatch_count,
      coalesce(string_agg(stores_list, ', '), '') as bad_stores
    from store_counter_mismatches
  ),
  f02_object_checks as (
    select
      exists (
        select 1
        from pg_attribute a
        join pg_class c on c.oid = a.attrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname = 'sales'
          and a.attname = 'bill_no'
          and a.attnotnull
          and not a.attisdropped
      ) as has_not_null_bill_no,
      exists (
        select 1
        from pg_constraint con
        join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname = 'sales'
          and con.conname = 'sales_bill_no_positive_check'
          and con.convalidated
      ) as has_positive_check,
      exists (
        select 1
        from pg_constraint con
        join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname = 'sales'
          and con.conname = 'sales_store_bill_no_unique'
          and con.convalidated
      ) as has_unique_constraint,
      exists (
        select 1
        from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname = 'sales'
          and t.tgname = 'trg_sales_assign_bill_no'
          and not t.tgisinternal
          and t.tgenabled = 'O'
      ) as has_assign_trigger,
      exists (
        select 1
        from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname = 'sales'
          and t.tgname = 'trg_sales_append_only_and_void'
          and not t.tgisinternal
          and t.tgenabled = 'O'
      ) as has_guard_trigger,
      to_regprocedure('public.assign_sale_bill_no()') is not null as has_assign_fn,
      to_regprocedure('public.guard_sales_append_only_and_void()') is not null as has_guard_fn,
      exists (
        select 1
        from pg_proc p
        where p.oid = to_regprocedure('public.create_sale(uuid,text,integer,integer,jsonb,uuid,uuid)')
          and p.pronargs = 7
          and p.pronargdefaults = 2
          and pg_catalog.lower(coalesce(pg_catalog.pg_get_function_arguments(p.oid), ''))
              like '%p_idempotency_key uuid default null::uuid, p_order_id uuid default null::uuid%'
      ) as has_create_sale_fn
  ),
  guard_fn_check as (
    select
      def like '%new.bill_no is distinct from old.bill_no%' as blocks_bill_no_update,
      def not like '%old.bill_no is null%' as has_no_migration_bypass
    from (
      select pg_catalog.lower(
        coalesce(
          pg_catalog.pg_get_functiondef(to_regprocedure('public.guard_sales_append_only_and_void()')),
          ''
        )
      ) as def
    ) s
  ),
  open_orders_rls as (
    select
      coalesce(bool_and(c.relrowsecurity), false) as all_enabled,
      count(*) filter (where c.relrowsecurity)::integer as enabled_count,
      coalesce(string_agg(t.relname || '=' || coalesce(c.relrowsecurity::text, 'missing'), ', ' order by t.relname), '') as detail
    from (
      values
        ('store_bill_counters'),
        ('store_token_counters'),
        ('orders'),
        ('order_items'),
        ('order_events'),
        ('sales'),
        ('sale_items'),
        ('stores'),
        ('products')
    ) as t(relname)
    left join pg_namespace n on n.nspname = 'public'
    left join pg_class c on c.relnamespace = n.oid and c.relname = t.relname
  ),
  open_orders_schema as (
    select
      (
        select count(*)::integer
        from (
          values
            ('stores', 'timezone', true),
            ('stores', 'default_pricing_basis', true),
            ('stores', 'order_warn_minutes', true),
            ('stores', 'order_urgent_minutes', true),
            ('stores', 'whatsapp_ready_template', true),
            ('products', 'pricing_basis', false),
            ('staff', 'can_create_order', true),
            ('staff', 'can_mark_ready', true),
            ('staff', 'can_edit_order_weight', true),
            ('staff', 'can_cancel_order', true),
            ('sales', 'order_id', false),
            ('orders', 'token_no', true),
            ('orders', 'status', true),
            ('orders', 'version', true),
            ('order_items', 'pricing_basis', true),
            ('order_events', 'event_type', true)
        ) as req(tbl, col, req_not_null)
        join pg_namespace n on n.nspname = 'public'
        join pg_class c on c.relnamespace = n.oid and c.relname = req.tbl
        join pg_attribute a on a.attrelid = c.oid and a.attname = req.col and not a.attisdropped
        where (not req.req_not_null or a.attnotnull)
      ) as valid_columns_count,
      (
        select count(*)::integer
        from (
          values
            ('stores', 'stores_default_pricing_basis_check'),
            ('stores', 'stores_order_wait_thresholds_check'),
            ('stores', 'stores_whatsapp_ready_len_check'),
            ('products', 'products_pricing_basis_check'),
            ('staff', 'staff_owner_permissions_check')
        ) as req(tbl, conname)
        join pg_namespace n on n.nspname = 'public'
        join pg_class c on c.relnamespace = n.oid and c.relname = req.tbl
        join pg_constraint con on con.conrelid = c.oid and con.conname = req.conname and con.convalidated
      ) as valid_constraints_count
  ),
  open_orders_behavior as (
    select
      (
        select count(*)::integer
        from (
          values
            ('stores', 'trg_stores_guard_timezone'),
            ('staff', 'trg_staff_default_owner_open_order_perms'),
            ('orders', 'trg_orders_force_created_at'),
            ('orders', 'trg_orders_assign_token_no'),
            ('orders', 'trg_orders_guard_invariants'),
            ('order_items', 'trg_order_items_force_created_at'),
            ('order_items', 'trg_order_items_guard_invariants'),
            ('order_events', 'trg_order_events_force_created_at'),
            ('order_events', 'trg_order_events_append_only')
        ) as req(tbl, tgname)
        join pg_namespace n on n.nspname = 'public'
        join pg_class c on c.relnamespace = n.oid and c.relname = req.tbl
        join pg_trigger t on t.tgrelid = c.oid and t.tgname = req.tgname and not t.tgisinternal and t.tgenabled = 'O'
      ) as valid_triggers_count,
      (
        to_regprocedure('public.create_order(uuid,text,integer,jsonb,uuid)') is not null
        and to_regprocedure('public.update_order_weights(uuid,integer,jsonb)') is not null
        and to_regprocedure('public.update_order_items(uuid,integer,uuid,text,integer,jsonb)') is not null
        and to_regprocedure('public.update_order_details(uuid,integer,uuid,text,integer)') is not null
        and to_regprocedure('public.transition_order_status(uuid,integer,text)') is not null
        and to_regprocedure('public.complete_open_order(uuid,integer,uuid,text,integer,integer,uuid)') is not null
        and to_regprocedure('public.cancel_open_order(uuid,integer,text,boolean)') is not null
        and to_regprocedure('public.get_orders_report(timestamptz,timestamptz,uuid)') is not null
      ) as has_rpcs
  ),
  quick_options_cols_data as (
    select
      (
        select count(*)::integer
        from (
          values
            ('stores', 'quick_weights_g', true),
            ('stores', 'quick_amounts_paise', true),
            ('stores', 'quick_counts', true),
            ('products', 'use_store_quick_defaults', true),
            ('products', 'quick_weights_g', false),
            ('products', 'quick_amounts_paise', false),
            ('products', 'quick_counts', false),
            ('sale_items', 'entry_mode', true),
            ('order_items', 'entry_mode', true)
        ) as req(tbl, col, req_not_null)
        join pg_namespace n on n.nspname = 'public'
        join pg_class c on c.relnamespace = n.oid and c.relname = req.tbl
        join pg_attribute a on a.attrelid = c.oid and a.attname = req.col and not a.attisdropped
        where (not req.req_not_null or a.attnotnull)
      ) as valid_columns_count,
      (select count(*)::bigint from public.sale_items where entry_mode is null or entry_mode not in ('weight', 'amount')) as bad_sale_entry_modes,
      (select count(*)::bigint from public.order_items where entry_mode is null or entry_mode not in ('weight', 'amount')) as bad_order_entry_modes
  ),
  quick_options_constraints as (
    select
      count(*)::integer as valid_constraints_count
    from (
      values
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
    ) as req(tbl, conname)
    join pg_namespace n on n.nspname = 'public'
    join pg_class c on c.relnamespace = n.oid and c.relname = req.tbl
    join pg_constraint con on con.conrelid = c.oid and con.conname = req.conname and con.convalidated
  ),
  quick_options_behavior as (
    select
      exists (
        select 1
        from pg_proc p
        where p.oid = to_regprocedure('public.validate_quick_option_array(integer[],integer,integer,integer,integer,boolean)')
          and p.pronargs = 6
          and p.pronargdefaults = 2
      ) as has_validate_fn,
      to_regprocedure('public.derive_grams_from_amount_paise(integer,integer)') is not null as has_derive_fn,
      exists (
        select 1
        from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname = 'sale_items'
          and t.tgname = 'trg_sale_items_integrity'
          and not t.tgisinternal
          and t.tgenabled = 'O'
      ) as has_sale_item_trigger,
      exists (
        select 1
        from pg_trigger t
        join pg_class c on c.oid = t.tgrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname = 'order_items'
          and t.tgname = 'trg_order_items_guard_invariants'
          and not t.tgisinternal
          and t.tgenabled = 'O'
      ) as has_order_item_trigger
  )
select
  check_name,
  status,
  detail
from (
  select
    1 as ord,
    'sales_row_count' as check_name,
    'PASS' as status,
    'total_sales=' || ss.total_sales::text as detail
  from sales_stats ss

  union all

  select
    2,
    'no_null_or_non_positive_bill_no',
    case when ss.null_bill_nos = 0 and ss.non_positive_bill_nos = 0 then 'PASS' else 'FAIL' end,
    'null=' || ss.null_bill_nos::text || ', non_positive=' || ss.non_positive_bill_nos::text
  from sales_stats ss

  union all

  select
    3,
    'unique_bill_no_per_store',
    case when dp.duplicate_groups = 0 and ss.distinct_store_bill_pairs = ss.total_sales then 'PASS' else 'FAIL' end,
    'duplicate_groups=' || dp.duplicate_groups::text || ', distinct_pairs=' || ss.distinct_store_bill_pairs::text || '/' || ss.total_sales::text
  from dup_pairs dp
  cross join sales_stats ss

  union all

  select
    4,
    'store_counters_equal_max_bill_no',
    case when ms.mismatch_count = 0 then 'PASS' else 'FAIL' end,
    case when ms.mismatch_count = 0 then 'all_stores_match' else 'mismatched=' || ms.bad_stores end
  from mismatch_summary ms

  union all

  select
    5,
    'constraints_and_triggers_present',
    case
      when oc.has_not_null_bill_no
       and oc.has_positive_check
       and oc.has_unique_constraint
       and oc.has_assign_trigger
       and oc.has_guard_trigger
       and oc.has_assign_fn
       and oc.has_guard_fn
       and oc.has_create_sale_fn
      then 'PASS'
      else 'FAIL'
    end,
    concat_ws(
      ', ',
      'not_null=' || oc.has_not_null_bill_no::text,
      'pos_check=' || oc.has_positive_check::text,
      'unique_idx=' || oc.has_unique_constraint::text,
      'assign_trg=' || oc.has_assign_trigger::text,
      'guard_trg=' || oc.has_guard_trigger::text,
      'create_sale_7arg_2def=' || oc.has_create_sale_fn::text
    )
  from f02_object_checks oc

  union all

  select
    6,
    'strict_guard_function_in_place',
    case when gf.blocks_bill_no_update and gf.has_no_migration_bypass then 'PASS' else 'FAIL' end,
    'blocks_bill_no_update=' || gf.blocks_bill_no_update::text || ', no_migration_bypass=' || gf.has_no_migration_bypass::text
  from guard_fn_check gf

  union all

  select
    7,
    'open_orders_rls_enabled',
    case when rls.all_enabled and rls.enabled_count = 9 then 'PASS' else 'FAIL' end,
    rls.detail
  from open_orders_rls rls

  union all

  select
    8,
    'open_orders_schema_and_constraints',
    case when oos.valid_columns_count = 16 and oos.valid_constraints_count = 5 then 'PASS' else 'FAIL' end,
    'columns=' || oos.valid_columns_count::text || '/16, constraints=' || oos.valid_constraints_count::text || '/5'
  from open_orders_schema oos

  union all

  select
    9,
    'open_orders_triggers_and_rpcs',
    case when oob.valid_triggers_count = 9 and oob.has_rpcs then 'PASS' else 'FAIL' end,
    'triggers=' || oob.valid_triggers_count::text || '/9, rpcs=' || oob.has_rpcs::text
  from open_orders_behavior oob

  union all

  select
    10,
    'quick_options_columns_and_data',
    case when qcd.valid_columns_count = 9 and qcd.bad_sale_entry_modes = 0 and qcd.bad_order_entry_modes = 0 then 'PASS' else 'FAIL' end,
    'columns=' || qcd.valid_columns_count::text || '/9, bad_sale_modes=' || qcd.bad_sale_entry_modes::text || ', bad_order_modes=' || qcd.bad_order_entry_modes::text
  from quick_options_cols_data qcd

  union all

  select
    11,
    'quick_options_constraints_present',
    case when qc.valid_constraints_count = 13 then 'PASS' else 'FAIL' end,
    'validated_constraints=' || qc.valid_constraints_count::text || '/13'
  from quick_options_constraints qc

  union all

  select
    12,
    'quick_options_functions_and_triggers',
    case when qb.has_validate_fn and qb.has_derive_fn and qb.has_sale_item_trigger and qb.has_order_item_trigger then 'PASS' else 'FAIL' end,
    concat_ws(
      ', ',
      'validate_fn=' || qb.has_validate_fn::text,
      'derive_fn=' || qb.has_derive_fn::text,
      'sale_item_trg=' || qb.has_sale_item_trigger::text,
      'order_item_trg=' || qb.has_order_item_trigger::text
    )
  from quick_options_behavior qb
) checks
order by ord;
