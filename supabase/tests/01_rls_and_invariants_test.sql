begin;
select plan(41);

-- Test fixtures: Store B + secondary Store A manager without edit_price + initial Store A sale
do $$
declare
  v_store_a constant uuid := '11111111-1111-4111-8111-111111111111';
  v_store_b constant uuid := '22222222-2222-4222-8222-222222222222';
  v_store_b_uid constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9';
  v_store_b_staff constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9';
  v_mgr_limited_uid constant uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
  v_mgr_limited_staff constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb4';
  v_cat_b constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc9';
  v_prod_b constant uuid := 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9';
  v_cust_b constant uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee9';
  v_sale_a constant uuid := 'f0000000-0000-4000-8000-000000000001';
begin
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  values
    (
      v_store_b_uid,
      '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'owner.b@chickenshop.local',
      '$2a$10$demoPlaceholderHashOnlyForLocalSeed0000000000000000000',
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      v_mgr_limited_uid,
      '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'manager.limited@chickenshop.local',
      '$2a$10$demoPlaceholderHashOnlyForLocalSeed0000000000000000000',
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    );

  insert into public.stores (id, name, address, phone)
  values (v_store_b, 'Kochi Poultry', 'Ernakulam, Kerala', '9847999999');

  insert into public.staff (
    id, store_id, user_id, name, phone, role,
    can_edit_price, can_void, can_discount, can_view_reports, is_active
  )
  values
    (v_store_b_staff, v_store_b, v_store_b_uid, 'Babu', '9847999999', 'owner', true, true, true, true, true),
    (v_mgr_limited_staff, v_store_a, v_mgr_limited_uid, 'Manoj', '9847000004', 'manager', false, false, true, true, true);

  insert into public.categories (id, store_id, name, sort_order)
  values (v_cat_b, v_store_b, 'Broiler', 1);

  insert into public.products (id, store_id, category_id, name, unit, price_paise)
  values (v_prod_b, v_store_b, v_cat_b, 'Broiler B', 'kg', 23000);

  insert into public.customers (id, store_id, name, phone)
  values (v_cust_b, v_store_b, 'Store B Hotel', '9847222001');

  insert into storage.objects (bucket_id, name, owner)
  values ('product-images', v_store_a::text || '/broiler.webp', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1');

  -- Historical cash sale in Store A at 22000 paise/kg
  insert into public.sales (
    id, store_id, staff_id, customer_id, payment_mode,
    subtotal_paise, discount_paise, total_paise, paid_paise, due_paise
  )
  values (
    v_sale_a, v_store_a, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3', null, 'cash',
    22000, 0, 22000, 22000, 0
  );

  insert into public.sale_items (
    store_id, sale_id, product_id, product_name, unit, unit_price_paise, quantity, line_total_paise
  )
  values (
    v_store_a, v_sale_a, 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
    'Broiler Chicken', 'kg', 22000, 1000, 22000
  );
end $$;

-- =====================================================================
-- 1. Cross-store reads and writes blocked (Store B owner vs Store A)
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9","role":"authenticated"}', true);

select is(
  (select count(*)::int from public.stores where id = '11111111-1111-4111-8111-111111111111'),
  0,
  'Store B owner cannot read Store A in stores'
);

select is(
  (select count(*)::int from public.products where store_id = '11111111-1111-4111-8111-111111111111'),
  0,
  'Store B owner cannot read Store A products'
);

select is(
  (select count(*)::int from public.sales where store_id = '11111111-1111-4111-8111-111111111111'),
  0,
  'Store B owner cannot read Store A sales'
);

select is(
  (select count(*)::int from storage.objects where bucket_id = 'product-images' and name like '11111111-1111-4111-8111-111111111111/%'),
  0,
  'Store B owner cannot read Store A product images in storage'
);

select throws_ok(
  $$insert into public.customers (store_id, name) values ('11111111-1111-4111-8111-111111111111', 'Intruder')$$,
  '42501',
  null,
  'Store B owner cannot insert customer into Store A'
);

select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('product-images', '11111111-1111-4111-8111-111111111111/evil.webp')$$,
  '42501',
  null,
  'Store B owner cannot upload image into Store A storage prefix'
);

-- Cross-store update affects 0 rows
update public.stores set name = 'Hacked' where id = '11111111-1111-4111-8111-111111111111';

reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select name from public.stores where id = '11111111-1111-4111-8111-111111111111'),
  'Malabar Poultry',
  'Store B owner update did not modify Store A'
);

-- =====================================================================
-- 2. Composite foreign keys & staff guardrails
-- =====================================================================
select throws_ok(
  $$insert into public.sale_items (
      store_id, sale_id, product_id, product_name, unit, unit_price_paise, quantity, line_total_paise
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'f0000000-0000-4000-8000-000000000001',
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd9',
      'Broiler B', 'kg', 23000, 1000, 23000
    )$$,
  '23503',
  null,
  'Composite FK blocks sale_items pointing to product in another store'
);

select throws_ok(
  $$update public.staff set store_id = '22222222-2222-4222-8222-222222222222'
     where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3'$$,
  'P0001',
  null,
  'staff store_id cannot be reassigned'
);

-- =====================================================================
-- 3. Cashier/manager permission guards & sale item price integrity
-- =====================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3","role":"authenticated"}', true);

update public.products set price_paise = 100 where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
update public.sales
   set voided_at = now(),
       voided_by = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
       void_reason = 'Cashier attempt'
 where id = 'f0000000-0000-4000-8000-000000000001';

select throws_ok(
  $$insert into public.products (store_id, category_id, name, unit, price_paise)
    values ('11111111-1111-4111-8111-111111111111', 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'Wings', 'kg', 18000)$$,
  '42501',
  null,
  'Cashier cannot insert products'
);

select throws_ok(
  $$insert into public.price_history (store_id, product_id, old_price_paise, new_price_paise)
    values ('11111111-1111-4111-8111-111111111111', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 22000, 100)$$,
  '42501',
  null,
  'Cashier cannot insert directly into price_history'
);

select throws_ok(
  $$insert into public.sales (
      store_id, staff_id, customer_id, payment_mode,
      subtotal_paise, discount_paise, total_paise, paid_paise, due_paise
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
      null, 'cash', 22000, 1000, 21000, 21000, 0
    )$$,
  '42501',
  null,
  'Cashier without can_discount cannot record discounted sale'
);

select throws_ok(
  $$insert into public.sale_items (
      store_id, sale_id, product_id, product_name, unit, unit_price_paise, quantity, line_total_paise
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'f0000000-0000-4000-8000-000000000001',
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      'Broiler Chicken', 'kg', 100, 1000, 100
    )$$,
  'P0001',
  null,
  'Cashier cannot tamper with sale_items unit_price_paise'
);

select throws_ok(
  $$insert into public.ledger_entries (
      store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, note
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
      null,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
      'debit', 50000, 'Fake debt'
    )$$,
  '42501',
  null,
  'Cashier cannot insert unbacked debit ledger entry (RLS)'
);

select throws_ok(
  $$insert into public.staff (
      store_id, user_id, name, phone, role,
      can_edit_price, can_void, can_discount, can_view_reports
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9',
      'Escalated', '9847000099', 'owner', true, true, true, true
    )$$,
  '42501',
  null,
  'Cashier cannot escalate privileges by inserting staff'
);

select throws_ok(
  $$select count(*) from private.staff_pins$$,
  '42501',
  null,
  'authenticated cannot access private.staff_pins'
);

select throws_ok(
  $$select * from public.admin_get_staff_auth('9847000001')$$,
  '42501',
  null,
  'authenticated cannot execute service_role-only admin_get_staff_auth'
);

-- Credit sale without customer rejected by DB CHECK constraint
select throws_ok(
  $$insert into public.sales (
      store_id, staff_id, customer_id, payment_mode,
      subtotal_paise, discount_paise, total_paise, paid_paise, due_paise
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
      null, 'credit', 22000, 0, 22000, 0, 22000
    )$$,
  '23514',
  null,
  'Credit sale without customer is rejected at database level'
);

-- Cash sale with unpaid due even with customer_id is rejected
select throws_ok(
  $$insert into public.sales (
      store_id, staff_id, customer_id, payment_mode,
      subtotal_paise, discount_paise, total_paise, paid_paise, due_paise
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
      'cash', 22000, 0, 22000, 10000, 12000
    )$$,
  '23514',
  null,
  'Cash sale with due_paise > 0 is rejected at database level'
);

-- Limited manager (can_edit_price = false) blocked from updating price_paise
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4","role":"authenticated"}', true);

select throws_ok(
  $$update public.products set price_paise = 19000 where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'$$,
  'P0001',
  null,
  'Manager without can_edit_price cannot change product price'
);

reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select price_paise from public.products where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'),
  22000,
  'Cashier price update had no effect'
);

select is(
  (select voided_at from public.sales where id = 'f0000000-0000-4000-8000-000000000001'),
  null::timestamptz,
  'Cashier void attempt had no effect'
);

-- =====================================================================
-- 4. Appended rows cannot be edited/deleted (trigger + privilege tests)
-- =====================================================================
select throws_ok(
  $$insert into public.price_history (store_id, product_id, old_price_paise, new_price_paise)
    values ('11111111-1111-4111-8111-111111111111', 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 22000, 999)$$,
  'P0001',
  null,
  'Direct insert into price_history is blocked even for privileged role'
);

select throws_ok(
  $$update public.sale_items set unit_price_paise = 1 where sale_id = 'f0000000-0000-4000-8000-000000000001'$$,
  'P0001',
  null,
  'sale_items append-only trigger blocks UPDATE even for privileged role'
);

select throws_ok(
  $$delete from public.sales where id = 'f0000000-0000-4000-8000-000000000001'$$,
  'P0001',
  null,
  'sales append-only trigger blocks DELETE even for privileged role'
);

select throws_ok(
  $$insert into public.ledger_entries (
      store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, note
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
      null,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3',
      'debit', 50000, 'Fake debt'
    )$$,
  '23514',
  null,
  'Unbacked debit ledger entry with null sale_id is rejected by CHECK constraint even for privileged role'
);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","role":"authenticated"}', true);

select throws_ok(
  $$update public.sale_items set unit_price_paise = 1 where sale_id = 'f0000000-0000-4000-8000-000000000001'$$,
  '42501',
  null,
  'authenticated cannot update sale_items'
);

select throws_ok(
  $$delete from public.sale_items where sale_id = 'f0000000-0000-4000-8000-000000000001'$$,
  '42501',
  null,
  'authenticated cannot delete sale_items'
);

select throws_ok(
  $$delete from public.sales where id = 'f0000000-0000-4000-8000-000000000001'$$,
  '42501',
  null,
  'authenticated cannot delete sales'
);

select throws_ok(
  $$update public.sales set total_paise = 100 where id = 'f0000000-0000-4000-8000-000000000001'$$,
  'P0001',
  null,
  'Non-void update to sales total_paise is blocked by trigger'
);

select throws_ok(
  $$update public.staff set is_active = false where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'$$,
  'P0001',
  null,
  'Sole active owner cannot deactivate self'
);

-- =====================================================================
-- 5. Price change writes price_history and keeps existing sale_items intact
-- =====================================================================
update public.products set price_paise = 24500 where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';

select is(
  (select old_price_paise || '->' || new_price_paise
     from public.price_history
    where product_id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'
    order by created_at desc, id desc
    limit 1),
  '22000->24500',
  'Updating product price automatically records price_history'
);

select is(
  (select unit_price_paise from public.sale_items where sale_id = 'f0000000-0000-4000-8000-000000000001'),
  22000,
  'Existing sale_items retain original sale-time price after product price change'
);

-- =====================================================================
-- 6. Balance matches ledger after sales, payments, and void
-- =====================================================================
-- Credit sale 1: total 44000, paid 10000, due 34000
insert into public.sales (
  id, store_id, staff_id, customer_id, payment_mode,
  subtotal_paise, discount_paise, total_paise, paid_paise, due_paise
) values (
  'f0000000-0000-4000-8000-000000000002',
  '11111111-1111-4111-8111-111111111111',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
  'credit', 44000, 0, 44000, 10000, 34000
);

-- Cross-customer debit referencing sale 00000002 (Rahim) on Customer 00000002 (Suresh) must fail!
select throws_ok(
  $$insert into public.ledger_entries (
      store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, note
    ) values (
      '11111111-1111-4111-8111-111111111111',
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
      'f0000000-0000-4000-8000-000000000002',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      'debit', 34000, 'Cross-customer tampering'
    )$$,
  '42501',
  null,
  'Correlated customer_id check blocks debiting Customer B for Customer A sale'
);

insert into public.ledger_entries (
  store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, note
) values (
  '11111111-1111-4111-8111-111111111111',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
  'f0000000-0000-4000-8000-000000000002',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'debit', 34000, 'Credit balance'
);

-- Payment: 14000
insert into public.ledger_entries (
  store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, payment_mode, note
) values (
  '11111111-1111-4111-8111-111111111111',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
  null,
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'payment', 14000, 'cash', 'Partial settlement'
);

-- Credit sale 2: total 22000, paid 0, due 22000 -> running due 42000
insert into public.sales (
  id, store_id, staff_id, customer_id, payment_mode,
  subtotal_paise, discount_paise, total_paise, paid_paise, due_paise
) values (
  'f0000000-0000-4000-8000-000000000003',
  '11111111-1111-4111-8111-111111111111',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
  'credit', 22000, 0, 22000, 0, 22000
);

insert into public.ledger_entries (
  store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, note
) values (
  '11111111-1111-4111-8111-111111111111',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
  'f0000000-0000-4000-8000-000000000003',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'debit', 22000, 'Second credit order'
);

select is(
  public.get_customer_balance('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'),
  42000::bigint,
  'Balance equals sum(debits) - sum(payments) before void'
);

-- Void Credit sale 2 and insert reversal -> balance returns to 20000
update public.sales
   set voided_at = now(),
       voided_by = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
       void_reason = 'Wrong weight entered'
 where id = 'f0000000-0000-4000-8000-000000000003';

-- Attempting to void an already-voided sale affects 0 rows under RLS and throws under trigger
update public.sales
   set voided_at = now(),
       voided_by = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
       void_reason = 'Second void'
 where id = 'f0000000-0000-4000-8000-000000000003';

insert into public.ledger_entries (
  store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, note
) values (
  '11111111-1111-4111-8111-111111111111',
  'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
  'f0000000-0000-4000-8000-000000000003',
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
  'reversal', 22000, 'Void reversal'
);

select is(
  (select void_reason from public.sales where id = 'f0000000-0000-4000-8000-000000000003'),
  'Wrong weight entered',
  'Voided sale cannot be updated a second time'
);

select is(
  (select balance_paise from public.customer_balances where customer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'),
  20000::bigint,
  'customer_balances view reflects debit - payment - void reversal accurately'
);

select throws_ok(
  $$update public.ledger_entries set amount_paise = 1 where customer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'$$,
  '42501',
  null,
  'ledger_entries cannot be updated'
);

select throws_ok(
  $$delete from public.ledger_entries where customer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'$$,
  '42501',
  null,
  'ledger_entries cannot be deleted'
);

-- =====================================================================
-- 7. Deactivated staff immediately loses all access
-- =====================================================================
update public.staff
   set is_active = false
 where id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3","role":"authenticated"}', true);

select is(
  (select count(*)::int from public.products),
  0,
  'Deactivated cashier cannot read any products'
);

select throws_ok(
  $$insert into public.customers (store_id, name) values ('11111111-1111-4111-8111-111111111111', 'Blocked')$$,
  '42501',
  null,
  'Deactivated cashier cannot insert customers'
);

reset role;
select set_config('request.jwt.claims', '', true);

select * from finish();
rollback;
