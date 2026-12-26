begin;
select plan(28);

-- Test setup: Reuse Store A, Store B (created below), Manager without edit_price, Cashier, Owner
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
  v_prod_expensive constant uuid := 'dddddddd-dddd-4ddd-8ddd-dddddddddd11';
  v_prod_piece uuid;
begin
  select id into v_prod_piece
  from public.products
  where store_id = v_store_a and unit = 'piece'
  limit 1;
  perform set_config('test.piece_prod', v_prod_piece::text, true);
  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  )
  values
    (
      v_store_b_uid,
      '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'owner.b.qo@chickenshop.local',
      '$2a$10$demoPlaceholderHashOnlyForLocalSeed0000000000000000000',
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    ),
    (
      v_mgr_limited_uid,
      '00000000-0000-0000-0000-000000000000',
      'authenticated', 'authenticated',
      'manager.limited.qo@chickenshop.local',
      '$2a$10$demoPlaceholderHashOnlyForLocalSeed0000000000000000000',
      now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
    )
  on conflict (id) do nothing;

  insert into public.stores (id, name, address, phone)
  values (v_store_b, 'Kochi Poultry QO', 'Ernakulam, Kerala', '9847999998')
  on conflict (id) do nothing;

  insert into public.staff (
    id, store_id, user_id, name, phone, role,
    can_edit_price, can_void, can_discount, can_view_reports, is_active
  )
  values
    (v_store_b_staff, v_store_b, v_store_b_uid, 'Babu QO', '9847999998', 'owner', true, true, true, true, true),
    (v_mgr_limited_staff, v_store_a, v_mgr_limited_uid, 'Manoj QO', '9847000094', 'manager', false, false, true, true, true)
  on conflict (id) do nothing;

  insert into public.categories (id, store_id, name, sort_order)
  values (v_cat_b, v_store_b, 'Broiler QO', 1)
  on conflict (id) do nothing;

  insert into public.products (id, store_id, category_id, name, unit, price_paise)
  values
    (v_prod_b, v_store_b, v_cat_b, 'Broiler B', 'kg', 23000),
    (v_prod_expensive, v_store_a, 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', 'Saffron Bird', 'kg', 250000)
  on conflict (id) do nothing;
end $$;

-- 1. Existing seeded store has expected quick defaults
select is(
  (select quick_weights_g from public.stores where id = '11111111-1111-4111-8111-111111111111'),
  array[100, 200, 250, 500, 1000, 2000],
  'new store defaults quick_weights_g to 100g..2kg'
);

-- 2. Existing seeded store has expected quick amounts defaults
select is(
  (select quick_amounts_paise from public.stores where id = '11111111-1111-4111-8111-111111111111'),
  array[10000, 20000, 50000],
  'new store defaults quick_amounts_paise to Rs 100, 200, 500'
);

-- 3. Existing seeded store has expected quick counts defaults
select is(
  (select quick_counts from public.stores where id = '11111111-1111-4111-8111-111111111111'),
  array[1, 6, 12, 30],
  'new store defaults quick_counts to 1, 6, 12, 30'
);

-- 4. Store quick_weights_g CHECK rejects duplicates, >6 items, >20000g, or unsorted values
select throws_ok(
  $$update public.stores set quick_weights_g = array[500, 250] where id = '11111111-1111-4111-8111-111111111111'$$,
  '23514',
  null,
  'stores_quick_weights_check rejects unsorted weights'
);

select throws_ok(
  $$update public.stores set quick_weights_g = array[100, 200, 250, 500, 1000, 2000, 3000] where id = '11111111-1111-4111-8111-111111111111'$$,
  '23514',
  null,
  'stores_quick_weights_check rejects more than 6 entries'
);

select throws_ok(
  $$update public.stores set quick_amounts_paise = array[10050] where id = '11111111-1111-4111-8111-111111111111'$$,
  '23514',
  null,
  'stores_quick_amounts_check rejects non-whole-rupee paise amounts'
);

-- 5. Cashier cannot update stores defaults or product quick options
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3","role":"authenticated"}', true);

update public.stores
set quick_weights_g = array[250, 500]
where id = '11111111-1111-4111-8111-111111111111';

select is(
  (select quick_weights_g from public.stores where id = '11111111-1111-4111-8111-111111111111'),
  array[100, 200, 250, 500, 1000, 2000],
  'cashier cannot modify store quick defaults'
);

update public.products
set use_store_quick_defaults = false,
    quick_weights_g = array[250, 500]
where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';

select is(
  (select use_store_quick_defaults from public.products where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'),
  true,
  'cashier cannot modify product quick options'
);

-- 6. Manager WITHOUT edit_price CAN override product quick options, including empty list '{}', but CANNOT update store defaults
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4","role":"authenticated"}', true);

update public.stores
set quick_amounts_paise = array[15000, 25000]
where id = '11111111-1111-4111-8111-111111111111';

select is(
  (select quick_amounts_paise from public.stores where id = '11111111-1111-4111-8111-111111111111'),
  array[10000, 20000, 50000],
  'manager cannot modify owner-only store quick defaults'
);

update public.products
set use_store_quick_defaults = false,
    quick_weights_g = '{}'::integer[],
    quick_amounts_paise = array[10000, 30000]
where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';

select is(
  (select array[use_store_quick_defaults::text, coalesce(quick_weights_g::text, 'null'), quick_amounts_paise::text]
   from public.products where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'),
  array['false', '{}', '{10000,30000}'],
  'manager without edit_price can customize product quick options including empty list'
);

-- 7. Cross-store isolation: Store B owner cannot read or mutate Store A quick options
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9","role":"authenticated"}', true);

select is(
  (select count(*)::integer from public.stores where id = '11111111-1111-4111-8111-111111111111'),
  0,
  'Store B owner cannot read Store A defaults'
);

update public.products
set quick_amounts_paise = array[99900]
where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';

-- Verify Store A product untouched by Store B
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","role":"authenticated"}', true);

select is(
  (select quick_amounts_paise from public.products where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'),
  array[10000, 30000],
  'Store B owner cannot modify Store A product quick options'
);

-- 8. Owner CAN update store defaults
update public.stores
set quick_amounts_paise = array[10000, 25000, 50000]
where id = '11111111-1111-4111-8111-111111111111';

select is(
  (select quick_amounts_paise from public.stores where id = '11111111-1111-4111-8111-111111111111'),
  array[10000, 25000, 50000],
  'owner can update store quick defaults'
);

-- 9. create_sale with entry_mode = 'amount' creates derived quantity (Rs 200 @ Rs 220/kg -> 909g) and exact line_total_paise = 20000
select set_config(
  'test.amount_sale_id',
  (
    select sale_id::text
    from public.create_sale(
      null,
      'cash',
      0,
      0,
      '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","entry_mode":"amount","amount_paise":20000,"quantity":909,"options":{"variants":["Skinless"]}}]'::jsonb
    )
  ),
  true
);

select results_eq(
  $$select si.entry_mode, si.quantity, si.line_total_paise
    from public.sale_items si
    where si.sale_id = current_setting('test.amount_sale_id')::uuid$$,
  $$values ('amount'::text, 909, 20000)$$,
  'create_sale persists entry_mode=amount with rounded grams and exact entered amount_paise'
);

-- 10. Amount too small to buy 1 g is rejected (100p at 250000p/kg -> round(0.4) = 0 g)
select throws_ok(
  $$select * from public.create_sale(
    null,
    'cash',
    0,
    0,
    '[{"product_id":"dddddddd-dddd-4ddd-8ddd-dddddddddd11","entry_mode":"amount","amount_paise":100,"quantity":1,"options":{}}]'::jsonb
  )$$,
  '22023',
  null,
  'create_sale rejects amount too small to buy 1 g with SQLSTATE 22023'
);

-- 10b. Large amount on cheap kg price rejects > 500000 g with 22023 instead of 22003 integer overflow
select throws_ok(
  $$select public.derive_grams_from_amount_paise(100000000, 10)$$,
  '22023',
  null,
  'derive_grams_from_amount_paise raises 22023 instead of int4 overflow when derived > 500000 g'
);

-- 10c. Amount mode rejects non-kg products
select throws_ok(
  format(
    'select * from public.create_sale(null, ''cash'', 0, 0, %L::jsonb)',
    jsonb_build_array(
      jsonb_build_object(
        'product_id', current_setting('test.piece_prod'),
        'entry_mode', 'amount',
        'amount_paise', 10000,
        'quantity', 10,
        'options', '{}'::jsonb
      )
    )::text
  ),
  '22023',
  null,
  'create_sale rejects amount mode on piece products'
);

-- 10d. Tampered client quantity is ignored in amount mode and recomputed server-side
select set_config(
  'test.tampered_qty_sale_id',
  (
    select sale_id::text
    from public.create_sale(
      null,
      'cash',
      0,
      0,
      '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","entry_mode":"amount","amount_paise":20000,"quantity":50000,"options":{"actual_weight_g":999}}]'::jsonb
    )
  ),
  true
);

select results_eq(
  $$select si.quantity, si.line_total_paise, (si.options ? 'actual_weight_g')
    from public.sale_items si
    where si.sale_id = current_setting('test.tampered_qty_sale_id')::uuid$$,
  $$values (909, 20000, false)$$,
  'create_sale overrides client quantity and strips client actual_weight_g on direct quick checkout'
);

-- 10e. products_quick_defaults_consistency rejects non-null list when use_store_quick_defaults = true
reset role;
select throws_ok(
  $$update public.products
    set use_store_quick_defaults = true, quick_weights_g = array[250, 500]
    where id = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'$$,
  '23514',
  null,
  'products_quick_defaults_consistency rejects custom array while use_store_quick_defaults = true'
);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","role":"authenticated"}', true);

-- 11. Boundary: exact 1 g amount succeeds (e.g. 250p at 250000p/kg -> round(250 * 1000 / 250000) = 1 g)
select set_config(
  'test.one_gram_sale_id',
  (
    select sale_id::text
    from public.create_sale(
      null,
      'cash',
      0,
      0,
      '[{"product_id":"dddddddd-dddd-4ddd-8ddd-dddddddddd11","entry_mode":"amount","amount_paise":250,"quantity":1,"options":{}}]'::jsonb
    )
  ),
  true
);

select results_eq(
  $$select si.entry_mode, si.quantity, si.line_total_paise
    from public.sale_items si
    where si.sale_id = current_setting('test.one_gram_sale_id')::uuid$$,
  $$values ('amount'::text, 1, 250)$$,
  'create_sale allows exact 1 g minimum boundary'
);

-- 12. sale_items CHECK rejects grossly mismatched amount line
reset role;
select throws_ok(
  $$insert into public.sale_items (
      store_id, sale_id, product_id, product_name, unit, unit_price_paise, entry_mode, quantity, line_total_paise
    )
    values (
      '11111111-1111-4111-8111-111111111111',
      current_setting('test.amount_sale_id')::uuid,
      'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
      'Broiler', 'kg', 22000, 'amount', 909, 25000
    )$$,
  '23514',
  null,
  'sale_items CHECK rejects amount line outside half-gram + 1p tolerance'
);

-- 13. Property-style SQL verification over unit_price Rs 1..Rs 2000/kg and amount Rs 10..Rs 10000
select lives_ok(
  $$do $prop$
  declare
    v_price integer;
    v_amount integer;
    v_grams integer;
    v_recomputed integer;
    v_tol integer;
  begin
    foreach v_price in array array[100, 150, 700, 1550, 12000, 22000, 22100, 38000, 99900, 150000, 200000] loop
      foreach v_amount in array array[1000, 1100, 2500, 5000, 10000, 20000, 33300, 50000, 123400, 500000, 1000000] loop
        v_grams := round((v_amount::numeric * 1000.0) / v_price::numeric)::integer;
        if v_grams < 1 then
          raise exception 'Expected derived grams >= 1 for price % amount %', v_price, v_amount;
        end if;
        v_recomputed := round((v_grams::numeric * v_price::numeric) / 1000.0)::integer;
        v_tol := ceil(v_price::numeric / 2000.0)::integer + 1;
        if abs(v_amount - v_recomputed) > v_tol then
          raise exception 'Tolerance exceeded for price % amount %: grams=%, recomputed=%, tol=%',
            v_price, v_amount, v_grams, v_recomputed, v_tol;
        end if;
      end loop;
    end loop;
  end
  $prop$ $$,
  'property-style SQL sweep passes half-gram + 1p CHECK tolerance across all sampled prices and amounts'
);

-- 14. Open orders: amount line keeps entered line_total_paise across update_order_weights and complete_open_order
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","role":"authenticated"}', true);

select lives_ok(
  $$do $ord$
  declare
    v_ord record;
    v_item_id uuid;
    v_comp record;
    v_si record;
  begin
    select * into v_ord
    from public.create_order(
      null,
      'Amount order test',
      0,
      '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","entry_mode":"amount","amount_paise":20000,"quantity":909,"options":{"variants":["Curry cut"]}}]'::jsonb
    );

    select id into v_item_id from public.order_items where order_id = v_ord.order_id;
    perform * from public.transition_order_status(v_ord.order_id, 1, 'preparing');

    perform * from public.update_order_weights(
      v_ord.order_id,
      2,
      jsonb_build_array(jsonb_build_object('order_item_id', v_item_id, 'final_quantity', 950))
    );

    if (select line_total_paise from public.order_items where id = v_item_id) <> 20000 then
      raise exception 'Expected order_items.line_total_paise to stay fixed at 20000 after final weight entry';
    end if;

    perform public.transition_order_status(v_ord.order_id, 3, 'ready');

    select * into v_comp from public.complete_open_order(v_ord.order_id, 4, null, 'cash', 0, 20000);
    select entry_mode, line_total_paise, options->>'actual_weight_g' as actual_w
      into v_si
      from public.sale_items
      where sale_id = v_comp.sale_id;

    if v_si.entry_mode <> 'amount' or v_si.line_total_paise <> 20000 or v_si.actual_w <> '950' then
      raise exception 'Expected sale_items to retain amount=20000 and actual_weight_g=950, got %', v_si;
    end if;

    -- Update order items in amount mode keeps entry_mode='amount'
    declare
      v_new_ord record;
      v_new_item_id uuid;
    begin
      select * into v_new_ord
      from public.create_order(
        null,
        'Initial weight line',
        0,
        '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","quantity":500,"options":{}}]'::jsonb
      );
      perform * from public.update_order_items(
        v_new_ord.order_id,
        1,
        null,
        'Switched to amount',
        0,
        '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","entry_mode":"amount","amount_paise":15000,"options":{}}]'::jsonb
      );
      select id into v_new_item_id from public.order_items where order_id = v_new_ord.order_id;
      if (select entry_mode = 'amount' and planned_quantity = 682 and line_total_paise = 15000 from public.order_items where id = v_new_item_id) is distinct from true then
        raise exception 'update_order_items did not persist amount entry cleanly';
      end if;
    end;
  end
  $ord$ $$,
  'open orders preserve amount line total across butcher weight entry and completion'
);

-- 14b. get_sales_report marks has_derived_quantity=true when amount-mode sales exist
select is(
  (
    select bool_or((elem->>'has_derived_quantity')::boolean)
    from public.get_sales_report(now() - interval '1 day', now() + interval '1 day', null) r,
         jsonb_array_elements(r.top_items) elem
    where elem->>'product_id' = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'
  ),
  true,
  'get_sales_report sets has_derived_quantity=true for products sold by amount'
);

-- 14c. guard_order_items_invariants blocks mutating amount line total directly
reset role;
select throws_ok(
  $$update public.order_items set line_total_paise = 25000 where entry_mode = 'amount'$$,
  '42501',
  null,
  'guard_order_items_invariants blocks direct mutation of amount line_total_paise'
);

-- 15. Backfill check: seeded historical sale_items default to weight
reset role;
select is(
  (select count(*)::integer from public.sale_items where entry_mode is null),
  0,
  'no sale_items have null entry_mode'
);

-- 16. Legacy compatibility: old API route 6-arg named call (without p_order_id or entry_mode) still succeeds cleanly
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1","role":"authenticated"}', true);

select set_config(
  'test.legacy_named_sale_id',
  (
    select sale_id::text
    from public.create_sale(
      p_customer_id => null::uuid,
      p_payment_mode => 'cash',
      p_discount_paise => 0,
      p_paid_paise => 11000,
      p_items => '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","quantity":500,"options":{"variants":["Skinless"]}}]'::jsonb,
      p_idempotency_key => 'ffffffff-1111-4111-8111-111111111101'::uuid
    )
  ),
  true
);

select results_eq(
  $$select si.entry_mode, si.quantity, si.line_total_paise, (s.bill_no > 0), s.order_id is null
    from public.sale_items si
    join public.sales s on s.id = si.sale_id
    where si.sale_id = current_setting('test.legacy_named_sale_id')::uuid$$,
  $$values ('weight'::text, 500, 11000, true, true)$$,
  'old API route 6-arg named create_sale call defaults p_order_id=NULL and entry_mode=weight'
);

-- 17. Legacy compatibility: 6-arg positional create_sale call (without p_order_id) also succeeds
select results_eq(
  $$select r.sale_id is not null, r.bill_no > 0, r.total_paise
    from public.create_sale(
      null,
      'cash',
      0,
      11000,
      '[{"product_id":"dddddddd-dddd-4ddd-8ddd-ddddddddddd1","quantity":500,"options":{}}]'::jsonb,
      'ffffffff-1111-4111-8111-111111111102'::uuid
    ) as r$$,
  $$values (true, true, 11000)$$,
  'legacy 6-arg positional create_sale call succeeds without p_order_id'
);

select * from finish();
rollback;
