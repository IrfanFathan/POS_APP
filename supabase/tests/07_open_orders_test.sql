begin;
select plan(25);

-- Setup: two isolated stores, owner/cashier staff, products (final_weight and live_weight), customers
do $$
declare
  v_store_a uuid;
  v_store_b uuid;
  v_owner_a uuid;
  v_manager_a uuid;
  v_cashier_a uuid;
  v_owner_b uuid;
  v_staff_a_owner uuid;
  v_staff_a_cashier uuid;
  v_cust_a uuid;
  v_prod_broiler uuid;
  v_prod_live uuid;
  v_cat_b uuid;
  v_prod_b uuid;
begin
  select id into v_store_a from public.stores where name = 'Malabar Poultry' limit 1;
  select user_id into v_owner_a from public.staff where store_id = v_store_a and role = 'owner' limit 1;
  select user_id into v_manager_a from public.staff where store_id = v_store_a and role = 'manager' limit 1;
  select user_id, id into v_cashier_a, v_staff_a_cashier from public.staff where store_id = v_store_a and role = 'cashier' limit 1;
  select id into v_staff_a_owner from public.staff where user_id = v_owner_a;
  select id into v_cust_a from public.customers where store_id = v_store_a and name = 'Rahim Hotel' limit 1;
  select id into v_prod_broiler from public.products where store_id = v_store_a and name like 'Broiler%' limit 1;

  -- Add a live_weight product in Store A
  insert into public.products (store_id, category_id, name, unit, price_paise, pricing_basis, is_active)
  select v_store_a, p.category_id, 'Live Bird Test', 'kg', 15000, 'live_weight', true
    from public.products p
   where p.id = v_prod_broiler
  returning id into v_prod_live;

  -- Create Store B
  insert into public.stores (name, timezone) values ('Store B Orders', 'Asia/Kolkata') returning id into v_store_b;
  v_owner_b := gen_random_uuid();
  insert into auth.users (id, email, aud, role, raw_user_meta_data, created_at, updated_at)
  values (v_owner_b, 'owner-b-orders@example.local', 'authenticated', 'authenticated', '{}'::jsonb, now(), now());
  insert into public.staff (
    store_id, user_id, name, phone, role,
    can_edit_price, can_void, can_discount, can_view_reports,
    can_create_order, can_mark_ready, can_edit_order_weight, can_cancel_order, is_active
  )
  values (v_store_b, v_owner_b, 'Owner B Orders', '9999900301', 'owner', true, true, true, true, true, true, true, true, true);

  insert into public.categories (store_id, name, sort_order) values (v_store_b, 'Broiler B', 1) returning id into v_cat_b;
  insert into public.products (store_id, category_id, name, unit, price_paise, is_active)
  values (v_store_b, v_cat_b, 'Broiler B', 'kg', 20000, true)
  returning id into v_prod_b;

  perform set_config('test.store_a', v_store_a::text, true);
  perform set_config('test.store_b', v_store_b::text, true);
  perform set_config('test.owner_a', v_owner_a::text, true);
  perform set_config('test.manager_a', v_manager_a::text, true);
  perform set_config('test.cashier_a', v_cashier_a::text, true);
  perform set_config('test.owner_b', v_owner_b::text, true);
  perform set_config('test.staff_a_owner', v_staff_a_owner::text, true);
  perform set_config('test.staff_a_cashier', v_staff_a_cashier::text, true);
  perform set_config('test.cust_a', v_cust_a::text, true);
  perform set_config('test.prod_broiler', v_prod_broiler::text, true);
  perform set_config('test.prod_live', v_prod_live::text, true);
  perform set_config('test.prod_b', v_prod_b::text, true);
end $$;

-- 1. store_token_counters blocks direct client access
select set_config('request.jwt.claim.sub', current_setting('test.owner_a'), true);
set local role authenticated;
select throws_ok(
  'select * from public.store_token_counters',
  '42501',
  null,
  'authenticated clients cannot read store_token_counters directly'
);

-- 2. Direct INSERT into orders with client-supplied token_no is rejected (42501)
select throws_ok(
  format(
    'insert into public.orders (store_id, token_no, created_by) values (%L::uuid, 99, %L::uuid)',
    current_setting('test.store_a'),
    current_setting('test.staff_a_owner')
  ),
  '42501',
  null,
  'direct insert with client-supplied token_no is rejected'
);

-- 3. Cashier defaults: can_create_order=true, can_edit_order_weight=true, can_mark_ready=false, can_cancel_order=false
reset role;
select is(
  (select can_create_order and can_edit_order_weight and (not can_mark_ready) and (not can_cancel_order)
     from public.staff where id = current_setting('test.staff_a_cashier')::uuid),
  true,
  'cashier open-order permission defaults match design'
);

-- 4. Create an order as Cashier A (final_weight broiler 1000g @ 22000 + live_weight bird 1500g @ 15000 = 22000 + 22500 = 44500)
select set_config('request.jwt.claim.sub', current_setting('test.cashier_a'), true);
set local role authenticated;
do $$
declare
  v_res record;
  v_idem constant uuid := '99999999-9999-4999-8999-999999999001';
begin
  select * into v_res
    from public.create_order(
      null,
      'Curry cut',
      0,
      jsonb_build_array(
        jsonb_build_object('product_id', current_setting('test.prod_broiler')::uuid, 'quantity', 1000),
        jsonb_build_object('product_id', current_setting('test.prod_live')::uuid, 'quantity', 1500)
      ),
      v_idem
    );
  perform set_config('test.order_1', v_res.order_id::text, true);
  perform set_config('test.order_1_token', v_res.token_no::text, true);
end $$;

select is(
  (select total_paise from public.orders where id = current_setting('test.order_1')::uuid),
  44500,
  'create_order computes expected initial subtotal/total in paise'
);

-- 5. Idempotency: repeating create_order with same idempotency_key returns existing order & same token
select is(
  (select order_id from public.create_order(
    null, 'Curry cut', 0,
    jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_broiler')::uuid, 'quantity', 1000)),
    '99999999-9999-4999-8999-999999999001'::uuid
  )),
  current_setting('test.order_1')::uuid,
  'create_order idempotency returns same order_id without consuming a new token'
);

-- 6. Cashier without can_mark_ready cannot transition order to preparing
select throws_ok(
  format(
    'select * from public.transition_order_status(%L::uuid, 1, ''preparing'')',
    current_setting('test.order_1')
  ),
  '42501',
  null,
  'cashier without can_mark_ready cannot move order to preparing'
);

-- 7. Owner marks preparing (version 1 -> 2)
select set_config('request.jwt.claim.sub', current_setting('test.owner_a'), true);
select is(
  (select version from public.transition_order_status(current_setting('test.order_1')::uuid, 1, 'preparing')),
  2,
  'owner transitions order new -> preparing and bumps version to 2'
);

-- 8. Optimistic locking: stale version 1 fails with SQLSTATE 40001
select throws_ok(
  format(
    'select * from public.transition_order_status(%L::uuid, 1, ''ready'')',
    current_setting('test.order_1')
  ),
  '40001',
  null,
  'stale version rejected with 40001 optimistic locking error'
);

-- 9. Weight update: final_weight broiler 1250g -> 27500; live_weight bird dressed 1050g stays billed at 1500g live = 22500 -> total 50000
do $$
declare
  v_broiler_item uuid;
  v_live_item uuid;
  v_res record;
begin
  select id into v_broiler_item
    from public.order_items
   where order_id = current_setting('test.order_1')::uuid
     and product_id = current_setting('test.prod_broiler')::uuid;

  select id into v_live_item
    from public.order_items
   where order_id = current_setting('test.order_1')::uuid
     and product_id = current_setting('test.prod_live')::uuid;

  select * into v_res
    from public.update_order_weights(
      current_setting('test.order_1')::uuid,
      2,
      jsonb_build_array(
        jsonb_build_object('order_item_id', v_broiler_item, 'final_quantity', 1250),
        jsonb_build_object('order_item_id', v_live_item, 'final_quantity', 1050)
      )
    );
  perform set_config('test.order_1_v3_total', v_res.total_paise::text, true);
end $$;

select is(
  current_setting('test.order_1_v3_total')::integer,
  50000,
  'final_weight recalculates from final_quantity while live_weight bills planned_quantity'
);

-- 10. Snapshot price immutability: owner changes broiler price to 30000 AFTER order creation;
-- completing order still bills at snapshot 22000/kg!
update public.products
   set price_paise = 30000
 where id = current_setting('test.prod_broiler')::uuid;

-- Mark ready (version 3 -> 4)
select is(
  (select status from public.transition_order_status(current_setting('test.order_1')::uuid, 3, 'ready')),
  'ready',
  'order transitions preparing -> ready'
);

-- 11. Complete order on credit without customer fails (22023)
select throws_ok(
  format(
    'select * from public.complete_open_order(%L::uuid, 4, null, ''credit'', 0, 0, gen_random_uuid())',
    current_setting('test.order_1')
  ),
  '22023',
  null,
  'credit completion requires a customer'
);

-- 12. Complete order on credit with Rahim Hotel -> creates 1 sale, 1 bill_no, 1 ledger debit at snapshot total 50000
do $$
declare
  v_res record;
  v_req constant uuid := '99999999-9999-4999-8999-999999999002';
begin
  select * into v_res
    from public.complete_open_order(
      current_setting('test.order_1')::uuid,
      4,
      current_setting('test.cust_a')::uuid,
      'credit',
      0,
      0,
      v_req
    );
  perform set_config('test.order_1_sale_id', v_res.sale_id::text, true);
  perform set_config('test.order_1_bill_no', v_res.bill_no::text, true);
  perform set_config('test.order_1_total_completed', v_res.total_paise::text, true);
end $$;

select is(
  current_setting('test.order_1_total_completed')::integer,
  50000,
  'completed sale uses snapshot order prices even after product catalog price increased'
);

-- 13. Same complete_request_id replay succeeds idempotently without creating a second sale
select is(
  (select sale_id from public.complete_open_order(
    current_setting('test.order_1')::uuid, 4, current_setting('test.cust_a')::uuid,
    'credit', 0, 0, '99999999-9999-4999-8999-999999999002'::uuid
  )),
  current_setting('test.order_1_sale_id')::uuid,
  'same complete_request_id replays existing sale_id idempotently'
);

-- 14. Different staff / new complete_request_id on already-completed order fails with 40001 conflict
select throws_ok(
  format(
    'select * from public.complete_open_order(%L::uuid, 4, %L::uuid, ''cash'', 0, 50000, gen_random_uuid())',
    current_setting('test.order_1'),
    current_setting('test.cust_a')
  ),
  '40001',
  null,
  'concurrent/second completion with different request id returns 40001 conflict'
);

-- 15. Completed order is immutable
select throws_ok(
  format(
    'update public.orders set notes = ''tamper'', version = version + 1 where id = %L::uuid',
    current_setting('test.order_1')
  ),
  '42501',
  null,
  'completed order cannot be updated'
);

-- 16. Direct create_sale with p_order_id outside complete_open_order is blocked
select throws_ok(
  format(
    'select * from public.create_sale(null, ''cash'', 0, 1000, ''[]''::jsonb, gen_random_uuid(), %L::uuid)',
    current_setting('test.order_1')
  ),
  '42501',
  null,
  'direct create_sale with p_order_id is blocked outside complete_open_order'
);

-- 17. Quick checkout (create_sale without order_id) continues working at new catalog price (30000)
select is(
  (select total_paise from public.create_sale(
    null, 'cash', 0, 30000,
    jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_broiler')::uuid, 'quantity', 1000)),
    gen_random_uuid()
  )),
  30000,
  'quick checkout create_sale remains unchanged and uses current catalog price'
);

-- 18. Cancellation after prep: does NOT consume store_bill_counters; records is_waste
do $$
declare
  v_bill_before integer;
  v_bill_after integer;
  v_o2 record;
  v_cancel record;
begin
  reset role;
  select last_bill_no into v_bill_before from public.store_bill_counters where store_id = current_setting('test.store_a')::uuid;

  perform set_config('request.jwt.claim.sub', current_setting('test.owner_a'), true);
  set local role authenticated;

  select * into v_o2
    from public.create_order(
      null, '', 0,
      jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_broiler')::uuid, 'quantity', 500)),
      gen_random_uuid()
    );
  perform public.transition_order_status(v_o2.order_id, 1, 'preparing');
  select * into v_cancel from public.cancel_open_order(v_o2.order_id, 2, 'Customer left', true);

  reset role;
  select last_bill_no into v_bill_after from public.store_bill_counters where store_id = current_setting('test.store_a')::uuid;

  perform set_config('test.order_2', v_o2.order_id::text, true);
  perform set_config('test.bill_unchanged', (v_bill_before = v_bill_after)::text, true);
  perform set_config('test.order_2_waste', v_cancel.is_waste::text, true);
end $$;

select is(current_setting('test.bill_unchanged')::boolean, true, 'cancelled order never increments store_bill_counters');
select is(current_setting('test.order_2_waste')::boolean, true, 'cancelled-after-prep order records is_waste=true');

-- 19. Cashier even with cancel_order=true cannot cancel an order already in preparing without manager/owner
reset role;
update public.staff set can_cancel_order = true where id = current_setting('test.staff_a_cashier')::uuid;
select set_config('request.jwt.claim.sub', current_setting('test.owner_a'), true);
set local role authenticated;
do $$
declare
  v_o3 record;
begin
  select * into v_o3
    from public.create_order(
      null, '', 0,
      jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_broiler')::uuid, 'quantity', 500)),
      gen_random_uuid()
    );
  perform public.transition_order_status(v_o3.order_id, 1, 'preparing');
  perform set_config('test.order_3', v_o3.order_id::text, true);
end $$;

select set_config('request.jwt.claim.sub', current_setting('test.cashier_a'), true);
select throws_ok(
  format(
    'select * from public.cancel_open_order(%L::uuid, 2, ''Attempt'', true)',
    current_setting('test.order_3')
  ),
  '42501',
  null,
  'cashier cannot cancel an order after preparation started'
);

-- 20. Store isolation: Store B owner sees 0 orders from Store A and starts at token T-1
select set_config('request.jwt.claim.sub', current_setting('test.owner_b'), true);
select is(
  (select count(*)::integer from public.orders where store_id = current_setting('test.store_a')::uuid),
  0,
  'Store B cannot read Store A orders via RLS'
);

select is(
  (select token_no from public.create_order(
    null, '', 0,
    jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_b')::uuid, 'quantity', 1000)),
    gen_random_uuid()
  )),
  1,
  'Store B daily token counter starts independently at T-1'
);

-- 21. Daily token reset across store-local midnight (Store C had 42 orders yesterday -> first order today gets T-1)
reset role;
select set_config('request.jwt.claim.sub', '', true);
do $$
declare
  v_store_c uuid;
  v_owner_c uuid;
  v_cat_c uuid;
  v_prod_c uuid;
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
begin
  insert into public.stores (name, timezone) values ('Store C Midnight', 'Asia/Kolkata') returning id into v_store_c;
  v_owner_c := gen_random_uuid();
  insert into auth.users (id, email, aud, role, raw_user_meta_data, created_at, updated_at)
  values (v_owner_c, 'owner-c-orders@example.local', 'authenticated', 'authenticated', '{}'::jsonb, now(), now());
  insert into public.staff (store_id, user_id, name, phone, role, can_edit_price, can_void, can_discount, can_view_reports, is_active)
  values (v_store_c, v_owner_c, 'Owner C', '9999900302', 'owner', true, true, true, true, true);
  insert into public.categories (store_id, name, sort_order) values (v_store_c, 'Chicken C', 1) returning id into v_cat_c;
  insert into public.products (store_id, category_id, name, unit, price_paise, is_active)
  values (v_store_c, v_cat_c, 'Broiler C', 'kg', 20000, true) returning id into v_prod_c;

  insert into public.store_token_counters (store_id, token_date, last_token_no)
  values (v_store_c, v_today_ist - 1, 42);

  perform set_config('test.owner_c', v_owner_c::text, true);
  perform set_config('test.prod_c', v_prod_c::text, true);
end $$;

select set_config('request.jwt.claim.sub', current_setting('test.owner_c'), true);
set local role authenticated;
select is(
  (select token_no from public.create_order(
    null, '', 0,
    jsonb_build_array(jsonb_build_object('product_id', current_setting('test.prod_c')::uuid, 'quantity', 1000)),
    gen_random_uuid()
  )),
  1,
  'token counter resets to T-1 on a new store-local calendar day'
);

-- 22. order_events is append-only (UPDATE/DELETE rejected)
select throws_ok(
  format(
    'update public.order_events set reason = ''hack'' where order_id = %L::uuid',
    current_setting('test.order_1')
  ),
  null,
  null,
  'order_events cannot be updated'
);

-- 23. get_orders_report returns counts and waste metrics accurately while sales report ignores open/cancelled orders
select set_config('request.jwt.claim.sub', current_setting('test.owner_a'), true);
select is(
  (select (total_orders = 3 and completed_orders = 1 and cancelled_orders = 1 and waste_orders_count = 1 and open_orders_now = 1)
     from public.get_orders_report(now() - interval '1 day', now() + interval '1 day', null)),
  true,
  'get_orders_report aggregates total, completed, cancelled, waste, and live open orders accurately'
);

select * from finish();
rollback;
