-- F-02 strictly read-only post-migration verification checks.
-- Safe to run against production or staging after applying
-- supabase/migrations/20261223131500_sequential_bill_numbers.sql.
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
  object_checks as (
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
      to_regprocedure('public.create_sale(uuid,text,integer,integer,jsonb,uuid)') is not null as has_create_sale_fn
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
      'create_sale=' || oc.has_create_sale_fn::text
    )
  from object_checks oc

  union all

  select
    6,
    'strict_guard_function_in_place',
    case when gf.blocks_bill_no_update and gf.has_no_migration_bypass then 'PASS' else 'FAIL' end,
    'blocks_bill_no_update=' || gf.blocks_bill_no_update::text || ', no_migration_bypass=' || gf.has_no_migration_bypass::text
  from guard_fn_check gf
) checks
order by ord;
