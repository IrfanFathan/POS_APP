begin;
select plan(17);

do $$
declare
  v_store_a uuid;
  v_store_b uuid;
  v_owner_a uuid;
  v_cashier_a uuid;
  v_inactive_a uuid;
  v_customer_a uuid;
  v_product_a uuid;
  v_sale_b uuid;
  v_staff_b uuid;
  v_owner_b uuid;
begin
  select id into v_store_a from public.stores where name = 'Malabar Poultry' limit 1;
  select user_id into v_owner_a from public.staff where store_id = v_store_a and role = 'owner' limit 1;
  select user_id into v_cashier_a from public.staff where store_id = v_store_a and role = 'cashier' limit 1;
  select id into v_customer_a from public.customers where store_id = v_store_a and name = 'Rahim Hotel' limit 1;
  select id into v_product_a from public.products where store_id = v_store_a and is_active = true limit 1;

  v_inactive_a := gen_random_uuid();
  insert into auth.users (id, email, aud, role, raw_user_meta_data, created_at, updated_at)
  values (v_inactive_a, 'inactive-void@example.local', 'authenticated', 'authenticated', '{}'::jsonb, now(), now());
  insert into public.staff (store_id, user_id, name, phone, role, can_edit_price, can_void, can_discount, can_view_reports, is_active)
  values (v_store_a, v_inactive_a, 'Inactive Mgr', '9999900033', 'manager', false, true, false, true, false);

  perform set_config('test.store_a', v_store_a::text, true);
  perform set_config('test.owner_a', v_owner_a::text, true);
  perform set_config('test.cashier_a', v_cashier_a::text, true);
  perform set_config('test.inactive_a', v_inactive_a::text, true);
  perform set_config('test.customer_a', v_customer_a::text, true);
  perform set_config('test.product_a', v_product_a::text, true);

  insert into public.stores (name) values ('Store B Void Test') returning id into v_store_b;
  v_owner_b := gen_random_uuid();
  insert into auth.users (id, email, aud, role, raw_user_meta_data, created_at, updated_at)
  values (v_owner_b, 'owner-b-void@example.local', 'authenticated', 'authenticated', '{}'::jsonb, now(), now());
  insert into public.staff (store_id, user_id, name, phone, role, can_edit_price, can_void, can_discount, can_view_reports, is_active)
  values (v_store_b, v_owner_b, 'Owner B', '9999900022', 'owner', true, true, true, true, true)
  returning id into v_staff_b;
  insert into public.sales (store_id, staff_id, payment_mode, subtotal_paise, discount_paise, total_paise, paid_paise, due_paise)
  values (v_store_b, v_staff_b, 'cash', 10000, 0, 10000, 10000, 0)
  returning id into v_sale_b;
  perform set_config('test.sale_b', v_sale_b::text, true);
end $$;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.owner_a'), 'role', 'authenticated')::text,
  true
);

-- Baseline customer balance
select set_config(
  'test.balance_before',
  public.get_customer_balance(current_setting('test.customer_a')::uuid)::text,
  true
);

-- Create credit sale via create_sale
select set_config(
  'test.sale_credit',
  (
    select sale_id::text
      from public.create_sale(
        current_setting('test.customer_a')::uuid,
        'credit',
        0,
        0,
        jsonb_build_array(
          jsonb_build_object(
            'product_id', current_setting('test.product_a')::uuid,
            'quantity', 1000,
            'options', '{}'::jsonb
          )
        ),
        gen_random_uuid()
      )
  ),
  true
);

select set_config(
  'test.sales_total_before_void',
  (
    select total_sales_paise::text
      from public.get_sales_report(now() - interval '1 day', now() + interval '1 day', null)
  ),
  true
);

-- 1. Credit sale increased customer balance
select ok(
  public.get_customer_balance(current_setting('test.customer_a')::uuid) > current_setting('test.balance_before')::bigint,
  'credit sale increases customer balance before void'
);

-- 2. get_sales_report works for owner
select ok(
  (
    select total_bills >= 1 and total_sales_paise > 0
      from public.get_sales_report(now() - interval '1 day', now() + interval '1 day', null)
  ),
  'owner can execute get_sales_report and sees credit sale'
);

-- 3. get_sales_report rejects > 367 day range
select throws_ok(
  $$select * from public.get_sales_report(now() - interval '400 days', now(), null)$$,
  '22023',
  null,
  'get_sales_report rejects ranges exceeding 366 days'
);

-- 4. Blank / tab-only void reason rejected
select throws_ok(
  $$select * from public.void_sale(current_setting('test.sale_credit')::uuid, E' \t\r\n ')$$,
  '22023',
  null,
  'blank or whitespace void reason is rejected'
);

-- 5. Cross-store void rejected
select throws_ok(
  $$select * from public.void_sale(current_setting('test.sale_b')::uuid, 'Wrong store')$$,
  '23503',
  null,
  'voiding another store sale is rejected'
);

-- 6. Cashier cannot void or view reports
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.cashier_a'), 'role', 'authenticated')::text,
  true
);

select throws_ok(
  $$select * from public.void_sale(current_setting('test.sale_credit')::uuid, 'Cashier attempt')$$,
  '42501',
  null,
  'cashier cannot execute void_sale'
);

select throws_ok(
  $$select * from public.get_sales_report(now() - interval '1 day', now() + interval '1 day', null)$$,
  '42501',
  null,
  'cashier cannot execute get_sales_report'
);

select is(
  public.has_permission('view_reports'),
  false,
  'has_permission(view_reports) is false for cashier'
);

-- 7. Deactivated staff cannot void or view reports
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.inactive_a'), 'role', 'authenticated')::text,
  true
);

select throws_ok(
  $$select * from public.void_sale(current_setting('test.sale_credit')::uuid, 'Inactive attempt')$$,
  '42501',
  null,
  'deactivated staff cannot execute void_sale'
);

select throws_ok(
  $$select * from public.get_sales_report(now() - interval '1 day', now() + interval '1 day', null)$$,
  '42501',
  null,
  'deactivated staff cannot execute get_sales_report'
);

-- 8. Owner voids credit sale with 200-char reason and balance returns to exact baseline
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.owner_a'), 'role', 'authenticated')::text,
  true
);

select ok(
  (
    select reversed_due_paise > 0
      from public.void_sale(current_setting('test.sale_credit')::uuid, repeat('r', 200))
  ),
  'void_sale succeeds with 200-char reason and reverses credit debit'
);

select is(
  public.get_customer_balance(current_setting('test.customer_a')::uuid),
  current_setting('test.balance_before')::bigint,
  'void_sale restores customer balance exactly to pre-sale baseline'
);

-- 9. Voiding an already-voided sale is rejected with 23505
select throws_ok(
  $$select * from public.void_sale(current_setting('test.sale_credit')::uuid, 'Duplicate void')$$,
  '23505',
  null,
  'voiding an already-voided sale is rejected with 23505'
);

-- 10. Voided sale counted in voided_bills and excluded from total_sales_paise
select ok(
  (
    select voided_bills >= 1
      and total_sales_paise < current_setting('test.sales_total_before_void')::bigint
      from public.get_sales_report(now() - interval '1 day', now() + interval '1 day', null)
  ),
  'get_sales_report counts voided sale and excludes it from total_sales_paise'
);

-- 11. anon cannot execute void_sale or get_sales_report or has_permission
reset role;
set local role anon;
select throws_ok(
  $$select * from public.void_sale(current_setting('test.sale_credit')::uuid, 'Anon')$$,
  '42501',
  null,
  'anon role cannot execute void_sale'
);

select throws_ok(
  $$select * from public.get_sales_report(now() - interval '1 day', now() + interval '1 day', null)$$,
  '42501',
  null,
  'anon role cannot execute get_sales_report'
);

select throws_ok(
  $$select public.has_permission('view_reports')$$,
  '42501',
  null,
  'anon role cannot execute has_permission'
);

reset role;
select * from finish();
rollback;
