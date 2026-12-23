-- Synthetic audit dataset for local UI/UX inspection ONLY (127.0.0.1).
-- DO NOT run on production. Uses local seed store Malabar Poultry (11111111-1111-4111-8111-111111111111).
-- Creates: 2 extra edge-case products (long name w/ no photo, Malayalam name), 1 historical price change,
-- 2 extra customers (long name w/ no phone, Malayalam name), 30 sales over 7 days (cash, upi, credit, split,
-- large amount, 1 voided sale with reversal), and ledger payments leaving exactly 2 customers with dues.

BEGIN;
SET LOCAL session_replication_role = replica;

DO $$
DECLARE
  v_store constant uuid := '11111111-1111-4111-8111-111111111111';
  v_owner constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
  v_manager constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
  v_cashier constant uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3';

  v_cat_broiler constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
  v_cat_country constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
  v_cat_cuts constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3';
  v_cat_eggs constant uuid := 'cccccccc-cccc-4ccc-8ccc-ccccccccccc4';

  v_p1 constant uuid := 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1'; -- Broiler Chicken (ബ്രോയിലർ ചിക്കൻ) 22000/kg
  v_p2 constant uuid := 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2'; -- Country Chicken (നാടൻ കോഴി) 38000/kg
  v_p3 constant uuid := 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3'; -- Chicken Legs 26000/kg
  v_p4 constant uuid := 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4'; -- Boneless 32000/kg
  v_p5 constant uuid := 'dddddddd-dddd-4ddd-8ddd-ddddddddddd5'; -- Eggs (മുട്ട) 700/piece
  v_p6 constant uuid := 'dddddddd-dddd-4ddd-8ddd-ddddddddddd6'; -- Long name, no photo
  v_p7 constant uuid := 'dddddddd-dddd-4ddd-8ddd-ddddddddddd7'; -- Malayalam name

  v_c1 constant uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'; -- Rahim Hotel (due)
  v_c2 constant uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'; -- Suresh Catering (due)
  v_c3 constant uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3'; -- Fathima Mess (paid up)
  v_c4 constant uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4'; -- Very long name, no phone (paid up)
  v_c5 constant uuid := 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee5'; -- Malayalam customer name (paid up)

  v_store_count integer;
  v_sale_id uuid;
  v_ts timestamptz;
  v_staff uuid;
  v_cust uuid;
  v_mode text;
  v_qty1 integer;
  v_qty2 integer;
  v_line1 integer;
  v_line2 integer;
  v_sub integer;
  v_disc integer;
  v_tot integer;
  v_paid integer;
  v_due integer;
  i integer;
  v_base_day timestamptz := date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata';
BEGIN
  SELECT count(*) INTO v_store_count FROM public.stores;
  IF v_store_count <> 1 OR NOT EXISTS (SELECT 1 FROM public.stores WHERE id = v_store AND name = 'Malabar Poultry') THEN
    RAISE EXCEPTION 'ABORT: audit-data.sql only runs against isolated local Malabar Poultry seed DB (found % stores)', v_store_count;
  END IF;

  IF EXISTS (SELECT 1 FROM public.sales WHERE store_id = v_store) THEN
    RAISE EXCEPTION 'ABORT: sales already exist in Malabar Poultry; reset or clean before re-running audit-data.sql';
  END IF;

  -- Extra edge-case products (one very long name with no photo, one Malayalam name)
  INSERT INTO public.products (id, store_id, category_id, name, unit, price_paise, variants, image_path)
  VALUES
    (
      v_p6,
      v_store,
      v_cat_cuts,
      'Fresh Farm-Raised Skinless Curry Cut Broiler Chicken Special Family Pack (Extra Clean)',
      'kg',
      28000,
      '["Skinless","Curry Cut","Biriyani Cut"]'::jsonb,
      NULL
    ),
    (
      v_p7,
      v_store,
      v_cat_country,
      'നാടൻ കോഴി കറി കട്ട് സ്പെഷ്യൽ',
      'kg',
      40000,
      '["തൊലി കളഞ്ഞത്","കറി കട്ട്"]'::jsonb,
      NULL
    )
  ON CONFLICT (id) DO NOTHING;

  -- Add historical price changes so Price History shows clear old -> new entries
  INSERT INTO public.price_history (id, store_id, product_id, old_price_paise, new_price_paise, changed_by, created_at)
  VALUES
    ('f1000000-0000-4000-8000-000000000001', v_store, v_p1, 20000, 21000, v_owner, now() - interval '10 days'),
    ('f1000000-0000-4000-8000-000000000002', v_store, v_p1, 21000, 22000, v_manager, now() - interval '3 days'),
    ('f1000000-0000-4000-8000-000000000003', v_store, v_p6, NULL, 28000, v_owner, now() - interval '6 days'),
    ('f1000000-0000-4000-8000-000000000004', v_store, v_p7, NULL, 40000, v_owner, now() - interval '6 days')
  ON CONFLICT (id) DO NOTHING;

  -- Extra edge-case customers
  INSERT INTO public.customers (id, store_id, name, phone, notes)
  VALUES
    (v_c4, v_store, 'Malabar Grand Convention Centre & Catering Services Kozhikode', NULL, 'No phone saved — invoice printed only'),
    (v_c5, v_store, 'കോട്ടയ്ക്കൽ തട്ടുകട (Kottakkal Thattukada)', '9847111005', 'Evening order')
  ON CONFLICT (id) DO NOTHING;

  -- 28 varied sales across the past 7 days (days 6..0 ago)
  FOR i IN 1..28 LOOP
    v_sale_id := ('99000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid;
    -- Spread: i 1..8 today, 9..13 yesterday, 14..28 across 2..6 days ago
    IF i <= 8 THEN
      v_ts := v_base_day + interval '7 hours' + (i * interval '35 minutes');
    ELSIF i <= 13 THEN
      v_ts := v_base_day - interval '1 day' + interval '8 hours' + ((i - 8) * interval '45 minutes');
    ELSE
      v_ts := v_base_day - (((i - 12) % 5 + 2) || ' days')::interval + interval '9 hours' + (i * interval '15 minutes');
    END IF;
    IF v_ts > now() - interval '2 minutes' THEN
      v_ts := now() - interval '5 minutes' - (i * interval '1 minute');
    END IF;

    v_staff := CASE (i % 3)
      WHEN 0 THEN v_cashier
      WHEN 1 THEN v_owner
      ELSE v_manager
    END;

    -- Mode mix: cash, upi, credit, split
    v_mode := CASE
      WHEN i IN (2, 7, 11, 16, 22, 26) THEN 'upi'
      WHEN i IN (3, 10, 15, 20, 25) THEN 'credit'
      WHEN i IN (5, 13, 19, 27) THEN 'split'
      ELSE 'cash'
    END;

    v_cust := CASE
      WHEN v_mode IN ('credit', 'split') THEN
        CASE
          WHEN i IN (3, 5, 10, 19) THEN v_c1
          WHEN i IN (13, 15, 20, 25) THEN v_c2
          ELSE v_c3
        END
      WHEN i IN (4, 14) THEN v_c4
      WHEN i IN (6, 17) THEN v_c5
      WHEN i IN (8, 21) THEN v_c3
      ELSE NULL -- Walk-in
    END;

    -- Varied quantities (grams) and products
    IF i % 5 = 0 THEN
      -- Boneless + Eggs
      v_qty1 := 1500;
      v_line1 := round((v_qty1::numeric * 32000::numeric) / 1000.0)::integer; -- ₹480
      v_qty2 := 24;
      v_line2 := v_qty2 * 700; -- ₹168
      v_sub := v_line1 + v_line2;
    ELSIF i % 4 = 0 THEN
      -- Malayalam Country Chicken Cut + Long name pack
      v_qty1 := 2000;
      v_line1 := round((v_qty1::numeric * 40000::numeric) / 1000.0)::integer; -- ₹800
      v_qty2 := 1250;
      v_line2 := round((v_qty2::numeric * 28000::numeric) / 1000.0)::integer; -- ₹350
      v_sub := v_line1 + v_line2;
    ELSE
      -- Broiler + Legs
      v_qty1 := 1000 + ((i % 4) * 500);
      v_line1 := round((v_qty1::numeric * 22000::numeric) / 1000.0)::integer;
      v_qty2 := 750;
      v_line2 := round((v_qty2::numeric * 26000::numeric) / 1000.0)::integer; -- ₹195
      v_sub := v_line1 + v_line2;
    END IF;

    v_disc := CASE WHEN i IN (4, 12, 22) THEN 2000 ELSE 0 END;
    v_tot := v_sub - v_disc;

    IF v_mode IN ('cash', 'upi') THEN
      v_paid := v_tot;
      v_due := 0;
    ELSIF v_mode = 'credit' THEN
      v_paid := 0;
      v_due := v_tot;
    ELSE
      v_paid := (v_tot / 2);
      v_due := v_tot - v_paid;
    END IF;

    INSERT INTO public.sales (
      id, store_id, staff_id, customer_id, bill_no, payment_mode,
      subtotal_paise, discount_paise, total_paise, paid_paise, due_paise,
      created_at
    ) VALUES (
      v_sale_id, v_store, v_staff, v_cust, i, v_mode,
      v_sub, v_disc, v_tot, v_paid, v_due,
      v_ts
    );

    IF i % 5 = 0 THEN
      INSERT INTO public.sale_items (store_id, sale_id, product_id, product_name, unit, unit_price_paise, quantity, line_total_paise, options, created_at)
      VALUES
        (v_store, v_sale_id, v_p4, 'Boneless', 'kg', 32000, v_qty1, v_line1, '{"variants":["Cubes"]}'::jsonb, v_ts),
        (v_store, v_sale_id, v_p5, 'Eggs (മുട്ട)', 'piece', 700, v_qty2, v_line2, '{}'::jsonb, v_ts);
    ELSIF i % 4 = 0 THEN
      INSERT INTO public.sale_items (store_id, sale_id, product_id, product_name, unit, unit_price_paise, quantity, line_total_paise, options, created_at)
      VALUES
        (v_store, v_sale_id, v_p7, 'നാടൻ കോഴി കറി കട്ട് സ്പെഷ്യൽ', 'kg', 40000, v_qty1, v_line1, '{"variants":["കറി കട്ട്"]}'::jsonb, v_ts),
        (v_store, v_sale_id, v_p6, 'Fresh Farm-Raised Skinless Curry Cut Broiler Chicken Special Family Pack (Extra Clean)', 'kg', 28000, v_qty2, v_line2, '{"variants":["Skinless","Curry Cut"]}'::jsonb, v_ts);
    ELSE
      INSERT INTO public.sale_items (store_id, sale_id, product_id, product_name, unit, unit_price_paise, quantity, line_total_paise, options, created_at)
      VALUES
        (v_store, v_sale_id, v_p1, 'Broiler Chicken (ബ്രോയിലർ ചിക്കൻ)', 'kg', 22000, v_qty1, v_line1, '{"variants":["Skinless","Curry Cut"]}'::jsonb, v_ts),
        (v_store, v_sale_id, v_p3, 'Chicken Legs', 'kg', 26000, v_qty2, v_line2, '{"variants":["Whole"]}'::jsonb, v_ts);
    END IF;

    IF v_due > 0 THEN
      INSERT INTO public.ledger_entries (store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, payment_mode, note, created_at)
      VALUES (
        v_store, v_cust, v_sale_id, v_staff, 'debit', v_due, NULL,
        CASE WHEN v_mode = 'split' THEN 'Partial credit sale' ELSE 'Credit sale' END,
        v_ts
      );
    END IF;
  END LOOP;

  -- Sale #29: Large amount bulk catering sale today (Suresh Catering) — ₹1,12,200 (split: ₹50,000 paid, ₹62,200 due)
  v_sale_id := '99000000-0000-4000-8000-000000000029';
  v_ts := now() - interval '45 minutes';
  INSERT INTO public.sales (
    id, store_id, staff_id, customer_id, bill_no, payment_mode,
    subtotal_paise, discount_paise, total_paise, paid_paise, due_paise, created_at
  ) VALUES (
    v_sale_id, v_store, v_owner, v_c2, 29, 'split',
    11220000, 0, 11220000, 5000000, 6220000, v_ts
  );
  INSERT INTO public.sale_items (store_id, sale_id, product_id, product_name, unit, unit_price_paise, quantity, line_total_paise, options, created_at)
  VALUES
    (v_store, v_sale_id, v_p1, 'Broiler Chicken (ബ്രോയിലർ ചിക്കൻ)', 'kg', 22000, 300000, 6600000, '{"variants":["Skinless","Biriyani Cut"]}'::jsonb, v_ts),
    (v_store, v_sale_id, v_p2, 'Country Chicken (നാടൻ കോഴി)', 'kg', 38000, 100000, 3800000, '{"variants":["Curry Cut"]}'::jsonb, v_ts),
    (v_store, v_sale_id, v_p5, 'Eggs (മുട്ട)', 'piece', 700, 1200, 840000, '{}'::jsonb, v_ts); -- 66000+38000+8400 = 112400 -> wait! Let's fix subtotal to match 6600000+3800000+840000 = 11240000!
  UPDATE public.sales
     SET subtotal_paise = 11240000, total_paise = 11240000, due_paise = 6240000
   WHERE id = v_sale_id;
  INSERT INTO public.ledger_entries (store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, payment_mode, note, created_at)
  VALUES (v_store, v_c2, v_sale_id, v_owner, 'debit', 6240000, NULL, 'Partial credit sale', v_ts);

  -- Sale #30: Voided credit sale today (Rahim Hotel) with debit + reversal
  v_sale_id := '99000000-0000-4000-8000-000000000030';
  v_ts := now() - interval '90 minutes';
  INSERT INTO public.sales (
    id, store_id, staff_id, customer_id, bill_no, payment_mode,
    subtotal_paise, discount_paise, total_paise, paid_paise, due_paise,
    voided_at, voided_by, void_reason, created_at
  ) VALUES (
    v_sale_id, v_store, v_cashier, v_c1, 30, 'credit',
    76000, 0, 76000, 0, 76000,
    v_ts + interval '5 minutes', v_manager, 'Wrong weight entered', v_ts
  );
  INSERT INTO public.sale_items (store_id, sale_id, product_id, product_name, unit, unit_price_paise, quantity, line_total_paise, options, created_at)
  VALUES
    (v_store, v_sale_id, v_p2, 'Country Chicken (നാടൻ കോഴി)', 'kg', 38000, 2000, 76000, '{"variants":["Skinless"]}'::jsonb, v_ts);
  INSERT INTO public.ledger_entries (store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, payment_mode, note, created_at)
  VALUES
    (v_store, v_c1, v_sale_id, v_cashier, 'debit', 76000, NULL, 'Credit sale', v_ts),
    (v_store, v_c1, v_sale_id, v_manager, 'reversal', 76000, NULL, 'Sale voided: Wrong weight entered', v_ts + interval '5 minutes');

  -- Payments: settle Fathima Mess (v_c3) completely, and record partial payment on Rahim Hotel (v_c1) & Suresh Catering (v_c2)
  -- leaving EXACTLY 2 customers (Rahim Hotel & Suresh Catering) with positive due balances
  INSERT INTO public.ledger_entries (store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, payment_mode, note, created_at)
  SELECT v_store, v_c3, NULL, v_owner, 'payment', coalesce(sum(amount_paise), 0), 'upi', 'Full GPay settlement', now() - interval '20 minutes'
  FROM public.ledger_entries
  WHERE store_id = v_store AND customer_id = v_c3 AND entry_type = 'debit'
  HAVING coalesce(sum(amount_paise), 0) > 0;

  INSERT INTO public.ledger_entries (store_id, customer_id, sale_id, staff_id, entry_type, amount_paise, payment_mode, note, created_at)
  VALUES
    (v_store, v_c1, NULL, v_cashier, 'payment', 50000, 'cash', 'Morning cash payment', now() - interval '3 hours'),
    (v_store, v_c2, NULL, v_manager, 'payment', 1000000, 'upi', 'NEFT/UPI advance part payment', now() - interval '15 minutes');

  -- Ensure bill_no matches chronological created_at order and sync per-store counter
  WITH ordered AS (
    SELECT id, row_number() OVER (ORDER BY created_at ASC, id ASC)::integer AS seq_no
    FROM public.sales
    WHERE store_id = v_store
  )
  UPDATE public.sales s
     SET bill_no = ordered.seq_no + 1000
    FROM ordered
   WHERE s.id = ordered.id;

  UPDATE public.sales
     SET bill_no = bill_no - 1000
   WHERE store_id = v_store;

  INSERT INTO public.store_bill_counters (store_id, last_bill_no, updated_at)
  SELECT v_store, coalesce(max(bill_no), 0)::integer, now()
    FROM public.sales
   WHERE store_id = v_store
  ON CONFLICT (store_id) DO UPDATE
    SET last_bill_no = EXCLUDED.last_bill_no,
        updated_at = now();
END $$;

COMMIT;

-- Sanity check
SELECT c.name, cb.balance_paise
FROM public.customers c
JOIN public.customer_balances cb ON cb.customer_id = c.id
WHERE c.store_id = '11111111-1111-4111-8111-111111111111'
ORDER BY cb.balance_paise DESC;

