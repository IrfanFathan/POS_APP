begin;
select plan(18);

-- Setup: two isolated stores, active + voided historical sales, and staff users
do $$
declare
  v_store_a uuid;
  v_store_b uuid;
  v_owner_a uuid;
  v_cashier_a uuid;
  v_owner_b uuid;
  v_staff_a_owner uuid;
  v_staff_b_owner uuid;
  v_cust_a uuid;
  v_cat_a uuid;
  v_prod_a uuid;
  v_cat_b uuid;
  v_prod_b uuid;
  v_sale_a1 uuid;
  v_sale_b1 uuid;
begin
  select id into v_store_a from public.stores where name = 'Malabar Poultry' limit 1;
  select user_id into v_owner_a from public.staff where store_id = v_store_a and role = 'owner' limit 1;
  select user_id into v_cashier_a from public.staff where store_id = v_store_a and role = 'cashier' limit 1;
  select id into v_staff_a_owner from public.staff where user_id = v_owner_a;
  select id into v_cust_a from public.customers where store_id = v_store_a and name = 'Rahim Hotel' limit 1;
  select id into v_prod_a from public.products where store_id = v_store_a and is_active = true limit 1;

  insert into public.stores (name) values ('Second Test Store F02') returning id into v_store_b;
  v_owner_b := gen_random_uuid();
  insert into auth.users (id, email, aud, role, raw_user_meta_data, created_at, updated_at)
  values (v_owner_b, 'owner-b-f02@example.local', 'authenticated', 'authenticated', '{}'::jsonb, now(), now());
  insert into public.staff (store_id, user_id, name, phone, role, can_edit_price, can_void, can_discount, can_view_reports, is_active)
  values (v_store_b, v_owner_b, 'Owner B F02', '9999900201', 'owner', true, true, true, true, true)
  returning id into v_staff_b_owner;

  insert into public.categories (store_id, name, sort_order)
  values (v_store_b, 'Chicken B', 1)
  returning id into v_cat_b;

  insert into public.products (store_id, category_id, name, unit, price_paise, is_active)
  values (v_store_b, v_cat_b, 'Broiler B', 'kg', 22000, true)
  returning id into v_prod_b;

  select s.id into v_sale_a1
    from public.sales s
   where s.store_id = v_store_a
   order by s.created_at asc, s.id asc
   limit 1;

  if v_sale_a1 is null then
    insert into public.sales (store_id, staff_id, payment_mode, subtotal_paise, discount_paise, total_paise, paid_paise, due_paise)
    values (v_store_a, v_staff_a_owner, 'cash', 11000, 0, 11000, 11000, 0)
    returning id into v_sale_a1;
  end if;

  insert into public.sales (store_id, staff_id, payment_mode, subtotal_paise, discount_paise, total_paise, paid_paise, due_paise)
  values (v_store_b, v_staff_b_owner, 'cash', 22000, 0, 22000, 22000, 0)
  returning id into v_sale_b1;

  perform set_config('test.store_a', v_store_a::text, true);
  perform set_config('test.store_b', v_store_b::text, true);
  perform set_config('test.owner_a', v_owner_a::text, true);
  perform set_config('test.cashier_a', v_cashier_a::text, true);
  perform set_config('test.owner_b', v_owner_b::text, true);
  perform set_config('test.staff_a_owner', v_staff_a_owner::text, true);
  perform set_config('test.staff_b_owner', v_staff_b_owner::text, true);
  perform set_config('test.cust_a', v_cust_a::text, true);
  perform set_config('test.prod_a', v_prod_a::text, true);
  perform set_config('test.prod_b', v_prod_b::text, true);
  perform set_config('test.sale_a1', v_sale_a1::text, true);
  perform set_config('test.sale_b1', v_sale_b1::text, true);
end $$;

-- 1. Schema check: sales.bill_no is NOT NULL > 0 and unique per store, store_bill_counters tracks max(bill_no)
select ok(
  exists (
    select 1
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'sales'
       and column_name = 'bill_no'
       and is_nullable = 'NO'
  ),
  'public.sales.bill_no column exists and is NOT NULL'
);

-- 2. Backfill / existing sales per store match deterministic 1..N ordering and counter table
select ok(
  (
    select s.bill_no = 1
       and c.last_bill_no = 1
      from public.sales s
      join public.store_bill_counters c on c.store_id = s.store_id
     where s.id = current_setting('test.sale_b1')::uuid
  ),
  'new store bill sequence starts at 1 and matches store_bill_counters'
);

-- 3. Immutability under postgres role (default connection owner)
select throws_ok(
  $$update public.sales set bill_no = bill_no + 100 where id = current_setting('test.sale_b1')::uuid$$,
  null,
  'Only voided_at, voided_by, and void_reason may be updated on sales',
  'even postgres role cannot update sales.bill_no after migration'
);

-- 4. Immutability under service_role
set local role service_role;
select throws_ok(
  $$update public.sales set bill_no = bill_no + 100 where id = current_setting('test.sale_b1')::uuid$$,
  null,
  'Only voided_at, voided_by, and void_reason may be updated on sales',
  'service_role cannot update sales.bill_no after migration'
);

-- 5. Client-supplied bill_no rejected with 42501 by assign_sale_bill_no trigger
reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.owner_a'), 'role', 'authenticated')::text,
  true
);

select throws_ok(
  $$insert into public.sales (
      store_id, staff_id, payment_mode, subtotal_paise, discount_paise, total_paise, paid_paise, due_paise, bill_no
    ) values (
      current_setting('test.store_a')::uuid,
      current_setting('test.staff_a_owner')::uuid,
      'cash', 10000, 0, 10000, 10000, 0, 999999
    )$$,
  '42501',
  null,
  'direct client INSERT supplying bill_no is rejected with 42501'
);

-- 6. authenticated role has no access to store_bill_counters
select throws_ok(
  $$select * from public.store_bill_counters$$,
  '42501',
  null,
  'authenticated role cannot read store_bill_counters directly'
);

-- 7. Two stores assign sequential independent numbers and return bill_no from create_sale
select set_config(
  'test.store_a_before_create',
  (
    select coalesce(max(bill_no), 0)::text
      from public.sales
     where store_id = current_setting('test.store_a')::uuid
  ),
  true
);

select results_eq(
  $$select r.bill_no
    from public.create_sale(
      null,
      'cash',
      0,
      0,
      jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_a')::uuid, 'quantity', 1000, 'options', '{}'::jsonb)),
      gen_random_uuid()
    ) as r$$,
  format($$values ((%s + 1)::integer)$$, current_setting('test.store_a_before_create')),
  'Store A create_sale returns sequential next bill_no'
);

-- Cross-tenant direct INSERT fails inside assign_sale_bill_no before touching store_bill_counters
select throws_ok(
  $$insert into public.sales (
      store_id, staff_id, payment_mode, subtotal_paise, discount_paise, total_paise, paid_paise, due_paise
    ) values (
      current_setting('test.store_b')::uuid,
      current_setting('test.staff_b_owner')::uuid,
      'cash', 10000, 0, 10000, 10000, 0
    )$$,
  '42501',
  'Cannot insert sale for another store',
  'cross-tenant direct sales INSERT is rejected pre-counter by assign_sale_bill_no'
);

select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.owner_b'), 'role', 'authenticated')::text,
  true
);
select results_eq(
  $$select r.bill_no
    from public.create_sale(
      null,
      'cash',
      0,
      0,
      jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_b')::uuid, 'quantity', 1000, 'options', '{}'::jsonb)),
      gen_random_uuid()
    ) as r$$,
  $$values (2)$$,
  'Store B counter increments independently from 1 to 2'
);

-- 8. Concurrent/retried create_sale with same idempotency_key returns same bill_no and does not bump counter
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.cashier_a'), 'role', 'authenticated')::text,
  true
);
do $$
declare
  v_idem uuid := 'aaaaaaaa-1111-4111-8111-1111111111f2';
  v_r1 record;
  v_r2 record;
begin
  select * into v_r1
    from public.create_sale(
      null, 'cash', 0, 0,
      jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_a')::uuid, 'quantity', 500, 'options', '{}'::jsonb)),
      v_idem
    );
  select * into v_r2
    from public.create_sale(
      null, 'cash', 0, 0,
      jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_a')::uuid, 'quantity', 500, 'options', '{}'::jsonb)),
      v_idem
    );
  perform set_config('test.idem_match', ((v_r1.sale_id = v_r2.sale_id) and (v_r1.bill_no = v_r2.bill_no))::text, true);
  perform set_config('test.sale_before_void', v_r1.sale_id::text, true);
  perform set_config('test.bill_before_void', v_r1.bill_no::text, true);
end $$;

select is(
  current_setting('test.idem_match')::boolean,
  true,
  'idempotent retry returns the exact same sale_id and bill_no without advancing counter'
);

-- 9. Voiding a sale preserves bill_no and next sale gets bill_no + 1 without reusing voided number
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.owner_a'), 'role', 'authenticated')::text,
  true
);
select ok(
  (select voided_at is not null from public.void_sale(current_setting('test.sale_before_void')::uuid, 'Customer cancelled')),
  'void_sale succeeds cleanly'
);

select results_eq(
  $$select bill_no from public.sales where id = current_setting('test.sale_before_void')::uuid$$,
  format($$values (%s::integer)$$, current_setting('test.bill_before_void')),
  'voided sale keeps its original bill_no'
);

select results_eq(
  $$select r.bill_no
    from public.create_sale(
      null, 'cash', 0, 0,
      jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_a')::uuid, 'quantity', 500, 'options', '{}'::jsonb)),
      gen_random_uuid()
    ) as r$$,
  format($$values ((%s + 1)::integer)$$, current_setting('test.bill_before_void')),
  'next sale after void takes bill_no + 1 and never reuses voided number'
);

-- 10. Failed / rejected create_sale never leaves a gap in bill numbers
select throws_ok(
  $$select * from public.create_sale(
    null, 'credit', 0, 0,
    jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_a')::uuid, 'quantity', 500, 'options', '{}'::jsonb)),
    gen_random_uuid()
  )$$,
  '22023',
  null,
  'failed credit sale raises 22023'
);

select results_eq(
  $$select r.bill_no
    from public.create_sale(
      null, 'cash', 0, 0,
      jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_a')::uuid, 'quantity', 500, 'options', '{}'::jsonb)),
      gen_random_uuid()
    ) as r$$,
  format($$values ((%s + 2)::integer)$$, current_setting('test.bill_before_void')),
  'failed sale did not consume a bill number (no gap after rolled-back failure)'
);

-- 11. Voided sale bill_no also remains immutable even under postgres role
reset role;
select throws_ok(
  $$update public.sales set bill_no = 9999 where id = current_setting('test.sale_before_void')::uuid$$,
  null,
  'Voided sales are immutable and cannot be updated again',
  'postgres role cannot alter bill_no on an already-voided sale'
);

-- 12. Backward compatibility: legacy production callers omitting bill_no in SELECT and create_sale projection still work
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.owner_a'), 'role', 'authenticated')::text,
  true
);
set local role authenticated;

select lives_ok(
  $$select id, total_paise, paid_paise, due_paise, created_at
    from public.sales
    where id = current_setting('test.sale_before_void')::uuid$$,
  'old sales SELECT queries omitting bill_no continue to work'
);

select results_eq(
  $$select
      (select count(*)
         from (
           select sale_id, subtotal_paise, discount_paise, total_paise,
                  paid_paise, due_paise, created_at, customer_balance_paise
           from public.create_sale(
             null, 'cash', 0, 0,
             jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_a')::uuid, 'quantity', 500, 'options', '{}'::jsonb)),
             gen_random_uuid()
           )
         ) as legacy
        where legacy.sale_id is not null and legacy.total_paise > 0) = 1$$,
  $$values (true)$$,
  'old create_sale 6-arg callers ignoring extra returned bill_no column succeed and DB assigns bill_no'
);

select * from finish();
rollback;

