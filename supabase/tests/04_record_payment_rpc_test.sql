begin;
select plan(17);

do $$
declare
  v_store_a uuid;
  v_store_b uuid;
  v_cashier_a uuid;
  v_inactive_staff_a uuid;
  v_customer_a uuid;
  v_customer_a2 uuid;
  v_customer_a_inactive uuid;
  v_customer_b uuid;
begin
  select id into v_store_a from public.stores where name = 'Malabar Poultry' limit 1;
  select user_id into v_cashier_a from public.staff where store_id = v_store_a and role = 'cashier' limit 1;
  select id into v_customer_a from public.customers where store_id = v_store_a and name = 'Rahim Hotel' limit 1;

  insert into public.customers (store_id, name, phone) values (v_store_a, 'Second Customer A', '9847099988') returning id into v_customer_a2;
  insert into public.customers (store_id, name, is_active) values (v_store_a, 'Archived Customer A', false) returning id into v_customer_a_inactive;

  v_inactive_staff_a := gen_random_uuid();
  insert into auth.users (id, email, aud, role, raw_user_meta_data, created_at, updated_at)
  values (v_inactive_staff_a, 'inactive-pay-test@example.local', 'authenticated', 'authenticated', '{}'::jsonb, now(), now());
  insert into public.staff (store_id, user_id, name, phone, role, is_active)
  values (v_store_a, v_inactive_staff_a, 'Inactive Cashier', '9999988877', 'cashier', false);

  insert into public.stores (name) values ('Other Store Payment Test') returning id into v_store_b;
  insert into public.customers (store_id, name, phone) values (v_store_b, 'Store B Buyer', '9999911111') returning id into v_customer_b;

  perform set_config('test.store_a', v_store_a::text, true);
  perform set_config('test.cashier_a', v_cashier_a::text, true);
  perform set_config('test.inactive_staff_a', v_inactive_staff_a::text, true);
  perform set_config('test.customer_a', v_customer_a::text, true);
  perform set_config('test.customer_a2', v_customer_a2::text, true);
  perform set_config('test.customer_a_inactive', v_customer_a_inactive::text, true);
  perform set_config('test.customer_b', v_customer_b::text, true);
  perform set_config('test.idem_key', gen_random_uuid()::text, true);
end $$;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.cashier_a'), 'role', 'authenticated')::text,
  true
);

-- Baseline balance for Rahim Hotel
select set_config(
  'test.start_balance',
  public.get_customer_balance(current_setting('test.customer_a')::uuid)::text,
  true
);

-- 1. Happy path: record ₹100 cash payment
select set_config(
  'test.entry_1',
  (
    select entry_id::text
      from public.record_customer_payment(
        current_setting('test.customer_a')::uuid,
        10000,
        'cash',
        'Counter cash',
        current_setting('test.idem_key')::uuid
      )
  ),
  true
);

select is(
  public.get_customer_balance(current_setting('test.customer_a')::uuid),
  current_setting('test.start_balance')::bigint - 10000,
  'cash payment reduces computed balance by exact paise amount'
);

-- 2. Idempotent retry returns same entry_id and replayed = true
select is(
  (
    select entry_id::text
      from public.record_customer_payment(
        current_setting('test.customer_a')::uuid,
        10000,
        'cash',
        'Counter cash',
        current_setting('test.idem_key')::uuid
      )
  ),
  current_setting('test.entry_1'),
  'retrying with same idempotency_key returns existing entry_id'
);

select is(
  (
    select replayed
      from public.record_customer_payment(
        current_setting('test.customer_a')::uuid,
        10000,
        'cash',
        'Counter cash',
        current_setting('test.idem_key')::uuid
      )
  ),
  true,
  'retrying with same idempotency_key sets replayed = true'
);

select is(
  public.get_customer_balance(current_setting('test.customer_a')::uuid),
  current_setting('test.start_balance')::bigint - 10000,
  'idempotent retry does not double-record payment'
);

-- 3. Balance view & summary RPC match get_customer_balance exactly
select is(
  (
    select balance_paise
      from public.customer_balances
     where customer_id = current_setting('test.customer_a')::uuid
  ),
  public.get_customer_balance(current_setting('test.customer_a')::uuid),
  'customer_balances view matches get_customer_balance()'
);

select is(
  (
    select computed_balance_paise
      from public.get_customer_ledger_summary(current_setting('test.customer_a')::uuid)
  ),
  public.get_customer_balance(current_setting('test.customer_a')::uuid),
  'get_customer_ledger_summary() matches get_customer_balance()'
);

-- 4. Reusing idempotency key with different customer rejected
select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a2')::uuid, 10000, 'cash', 'Counter cash', current_setting('test.idem_key')::uuid)$$,
  '23505',
  null,
  'reusing idempotency_key across different customers is rejected'
);

-- 5. Reusing idempotency key with mismatched amount rejected
select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a')::uuid, 20000, 'cash', 'Counter cash', current_setting('test.idem_key')::uuid)$$,
  '23505',
  null,
  'reusing idempotency_key with mismatched amount is rejected'
);

-- 6. Reusing idempotency key with mismatched payment mode rejected
select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a')::uuid, 10000, 'upi', 'Counter cash', current_setting('test.idem_key')::uuid)$$,
  '23505',
  null,
  'reusing idempotency_key with mismatched payment mode is rejected'
);

-- 7. Overpayment creates negative (advance) balance
select public.record_customer_payment(
  current_setting('test.customer_a')::uuid,
  500000,
  'upi',
  'Advance deposit',
  gen_random_uuid()
);

select ok(
  public.get_customer_balance(current_setting('test.customer_a')::uuid) < 0,
  'overpayment produces negative advance balance'
);

-- 8. Validation errors
select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a')::uuid, 0, 'cash', '', gen_random_uuid())$$,
  '22023',
  null,
  'zero payment amount is rejected'
);

select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a')::uuid, 500, 'credit', '', gen_random_uuid())$$,
  '22023',
  null,
  'non-cash/upi payment mode is rejected'
);

select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a')::uuid, 500, 'cash', repeat('x', 201), gen_random_uuid())$$,
  '22023',
  null,
  'payment note exceeding 200 chars is rejected'
);

-- 9. Cross-store & inactive customer rejected
select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_b')::uuid, 500, 'cash', '', gen_random_uuid())$$,
  '23503',
  null,
  'recording payment for another store customer is rejected'
);

select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a_inactive')::uuid, 500, 'cash', '', gen_random_uuid())$$,
  '23503',
  null,
  'recording payment for inactive customer is rejected'
);

-- 10. Deactivated staff rejected
select set_config(
  'request.jwt.claims',
  json_build_object('sub', current_setting('test.inactive_staff_a'), 'role', 'authenticated')::text,
  true
);

select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a')::uuid, 500, 'cash', '', gen_random_uuid())$$,
  '42501',
  null,
  'deactivated staff cannot record payments'
);

-- 11. anon cannot execute record_customer_payment
reset role;
set local role anon;
select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a')::uuid, 500, 'cash', '', gen_random_uuid())$$,
  '42501',
  null,
  'anon role cannot execute record_customer_payment'
);

reset role;
select * from finish();
rollback;
