begin;
select plan(8);

-- Seed IDs: Owner aaaaaaaa-...-1, Cashier aaaaaaaa-...-3, Product dddddddd-...-1 (Broiler, kg, ₹220), Customer eeeeeeee-...-1 (Rahim Hotel)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","role":"authenticated"}', true);

-- 1. Credit without customer rejected
select throws_ok(
  $$select * from public.create_sale(
    null,
    'credit',
    0,
    0,
    '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","quantity":1000,"options":{"cut":"Curry cut"}}]'::jsonb
  )$$,
  '22023',
  null,
  'credit sale without customer is rejected'
);

-- 2. Split sale without customer when unpaid > 0 rejected
select throws_ok(
  $$select * from public.create_sale(
    null,
    'split',
    0,
    10000,
    '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","quantity":1000,"options":{}}]'::jsonb
  )$$,
  '22023',
  null,
  'split sale with due > 0 without customer is rejected'
);

-- 3. NULL payment mode rejected cleanly with 22023
select throws_ok(
  $$select * from public.create_sale(
    null,
    null,
    0,
    0,
    '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","quantity":1000,"options":{}}]'::jsonb
  )$$,
  '22023',
  null,
  'null payment mode is rejected with 22023'
);

-- 4. Valid cash sale computes line total & subtotal from DB price
select results_eq(
  $$select r.subtotal_paise, r.discount_paise, r.total_paise, r.paid_paise, r.due_paise
    from public.create_sale(
      null,
      'cash',
      0,
      0,
      '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","quantity":1250,"options":{"skin":"Skinless"}}]'::jsonb
    ) as r$$,
  $$values (27500, 0, 27500, 27500, 0)$$,
  'cash sale computes exact integer paise total from authoritative DB product price'
);

-- 5. Valid split credit sale with idempotency key writes sale + debit once
select results_eq(
  $$select r.subtotal_paise, r.discount_paise, r.total_paise, r.paid_paise, r.due_paise, (r.customer_balance_paise >= 17500)
    from public.create_sale(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'::uuid,
      'split',
      2000,
      8000,
      '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","quantity":1250,"options":{}}]'::jsonb,
      '99999999-9999-4999-8999-999999999999'::uuid
    ) as r$$,
  $$values (27500, 2000, 25500, 8000, 17500, true)$$,
  'split sale applies discount, calculates due, and writes ledger debit in one transaction'
);

-- 6. Retrying with same idempotency key returns existing sale with NO duplicate debit
select results_eq(
  $$select r.sale_id = s.id
    from public.create_sale(
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'::uuid,
      'split',
      2000,
      8000,
      '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","quantity":1250,"options":{}}]'::jsonb,
      '99999999-9999-4999-8999-999999999999'::uuid
    ) as r
    join public.sales s on s.idempotency_key = '99999999-9999-4999-8999-999999999999'::uuid$$,
  $$values (true)$$,
  'idempotent retry returns the original sale without inserting a duplicate'
);

-- 7. Exactly one debit entry was created for the retried split sale
select results_eq(
  $$select count(*)::integer
    from public.ledger_entries
    where customer_id = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'::uuid
      and entry_type = 'debit'
      and amount_paise = 17500$$,
  $$values (1)$$,
  'ledger_entries records exactly one debit entry despite idempotent retry'
);

-- 8. Cashier cannot apply discount when lacking discount permission
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3","role":"authenticated"}', true);
select throws_ok(
  $$select * from public.create_sale(
    null,
    'cash',
    1000,
    0,
    '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","quantity":1000,"options":{}}]'::jsonb
  )$$,
  '42501',
  null,
  'cashier without discount permission cannot apply discount'
);

select * from finish();
rollback;
