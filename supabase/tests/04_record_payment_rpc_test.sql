begin;
select plan(10);

do $$
declare
  v_store_a uuid;
  v_store_b uuid;
  v_cashier_a uuid;
  v_customer_a uuid;
  v_customer_b uuid;
begin
  select id into v_store_a from public.stores where name = 'Malabar Poultry' limit 1;
  select user_id into v_cashier_a from public.staff where store_id = v_store_a and role = 'cashier' limit 1;
  select id into v_customer_a from public.customers where store_id = v_store_a and name = 'Rahim Hotel' limit 1;

  insert into public.stores (name) values ('Other Store Payment Test') returning id into v_store_b;
  insert into public.customers (store_id, name, phone) values (v_store_b, 'Store B Buyer', '9999911111') returning id into v_customer_b;

  perform set_config('test.store_a', v_store_a::text, true);
  perform set_config('test.cashier_a', v_cashier_a::text, true);
  perform set_config('test.customer_a', v_customer_a::text, true);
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

-- 3. Balance view matches get_customer_balance exactly
select is(
  (
    select balance_paise
      from public.customer_balances
     where customer_id = current_setting('test.customer_a')::uuid
  ),
  public.get_customer_balance(current_setting('test.customer_a')::uuid),
  'customer_balances view matches get_customer_balance()'
);

-- 4. Overpayment creates negative (advance) balance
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

-- 5. Zero amount rejected
select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a')::uuid, 0, 'cash', '', gen_random_uuid())$$,
  '22023',
  null,
  'zero payment amount is rejected'
);

-- 6. Invalid payment mode rejected
select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a')::uuid, 500, 'credit', '', gen_random_uuid())$$,
  '22023',
  null,
  'non-cash/upi payment mode is rejected'
);

-- 7. Cross-store customer rejected
select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_b')::uuid, 500, 'cash', '', gen_random_uuid())$$,
  '23503',
  null,
  'recording payment for another store customer is rejected'
);

-- 8. Oversized note rejected
select throws_ok(
  $$select * from public.record_customer_payment(current_setting('test.customer_a')::uuid, 500, 'cash', repeat('x', 201), gen_random_uuid())$$,
  '22023',
  null,
  'payment note exceeding 200 chars is rejected'
);

reset role;
select * from finish();
rollback;

