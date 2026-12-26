# Database Review — Quick Options & Entry Mode

- **Reviewer Role:** Database Reviewer (PostgreSQL / Supabase)
- **Verdict:** **Approve with minor follow-up fixes** (no blocking schema, RLS, or data-corruption bugs found; 2 medium API/data-layer edge cases and several test/DDL hardening items identified).
- **Review Basis:** Static inspection of the design specification, migration SQL, feature diff, pgTAP suite, Vitest suites, and Playwright E2E spec listed below (no database commands or test runners were executed during this review).

---

## 1. Materials Inspected

- Design specification: [design-quick-options.md](file:///home/irfan/develop/POS_APP/docs/design-quick-options.md)
- Migration: [20261226120000_quick_options_and_entry_mode.sql](file:///home/irfan/develop/POS_APP/supabase/migrations/20261226120000_quick_options_and_entry_mode.sql)
- Feature diff: [quick-options.diff](file:///home/irfan/.gemini/antigravity/brain/6b039839-23c7-4d9b-9d96-4acc2bc90ea2/scratch/quick-options.diff)
- Database & app tests:
  - [08_quick_options_test.sql](file:///home/irfan/develop/POS_APP/supabase/tests/08_quick_options_test.sql)
  - [quick-options.spec.ts](file:///home/irfan/develop/POS_APP/e2e/quick-options.spec.ts)
  - [format.test.ts](file:///home/irfan/develop/POS_APP/lib/format.test.ts)
  - [catalog/validation.test.ts](file:///home/irfan/develop/POS_APP/lib/catalog/validation.test.ts)
  - [store/validation.test.ts](file:///home/irfan/develop/POS_APP/lib/store/validation.test.ts)
  - [sales/validation.test.ts](file:///home/irfan/develop/POS_APP/lib/sales/validation.test.ts)
  - [template.test.ts](file:///home/irfan/develop/POS_APP/lib/invoice/template.test.ts)
  - [app/api/sales/route.test.ts](file:///home/irfan/develop/POS_APP/app/api/sales/route.test.ts)
  - [WeightEntrySheet.test.tsx](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.test.tsx)
  - [ProductEditForm.test.tsx](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.test.tsx)
  - [StoreDetailsForm.test.tsx](file:///home/irfan/develop/POS_APP/components/store/StoreDetailsForm.test.tsx)
  - [ReportsClient.test.tsx](file:///home/irfan/develop/POS_APP/components/reports/ReportsClient.test.tsx)

---

## 2. Schema Design, Data Types & Migration Safety

### Strengths
1. **Improved column types (`integer[]` vs `jsonb`):** Although [design-quick-options.md](file:///home/irfan/develop/POS_APP/docs/design-quick-options.md) originally proposed `jsonb` arrays, [20261226120000_quick_options_and_entry_mode.sql](file:///home/irfan/develop/POS_APP/supabase/migrations/20261226120000_quick_options_and_entry_mode.sql) uses native `integer[]` columns on `public.stores` and `public.products`. This is better Postgres practice: tighter storage, automatic rejection of non-integer/string/boolean/float elements at type-parse time, and simpler validation logic.
2. **Transaction & timeout hygiene:** The migration wraps DDL and function replacements in `begin; ... commit;` with `set local lock_timeout = '5s';` and `set local statement_timeout = '60s';`, preventing long lock queues in production.
3. **Zero-rewrite column additions:** Adding `NOT NULL DEFAULT` columns with constant defaults (`integer[]` literals on `stores`, `boolean` on `products`, `'weight'` on `sale_items.entry_mode` and `order_items.entry_mode`) is metadata-only in PostgreSQL 11+ and backfills existing rows cleanly.
4. **Validation helper (`public.validate_quick_option_array`):**
   - Rejects multidimensional arrays (`array_ndims(p_arr) is distinct from 1`), lengths `> p_max_len` (6), `NULL` elements, out-of-range values, step mismatches (`v_val % p_step <> 0` for whole-rupee paise multiples of `100`), duplicates, and unsorted arrays (`v_val <= v_prev`).
   - Correctly checks `v_len = 0` before `array_ndims` (since `array_ndims('{}'::integer[])` is `NULL`) and safely rejects non-1-based lower-bound arrays such as `'[2:3]={100,200}'::integer[]` because `p_arr[1]` evaluates to `NULL`.
   - Enforces `p_allow_empty = false` on `stores` (1–6 items) and `p_allow_empty = true` on `products` (0–6 items, allowing `[]` to intentionally suppress quick chips).

### Observations (Low Severity)
- **Table lock on `ADD CONSTRAINT ... CHECK` for `sale_items` and `order_items`:** [20261226120000_quick_options_and_entry_mode.sql](file:///home/irfan/develop/POS_APP/supabase/migrations/20261226120000_quick_options_and_entry_mode.sql#L165-L237) attaches `CHECK` constraints directly on `sale_items` and `order_items` without `NOT VALID` + `VALIDATE CONSTRAINT`. While safe on small/new tables, on a large historical `sale_items` table this holds `ACCESS EXCLUSIVE` for the full table scan. Using `NOT VALID` followed by `VALIDATE CONSTRAINT` (which takes `SHARE UPDATE EXCLUSIVE`) is safer for zero-downtime production rollouts.
- **Pre-constraint diagnostic guard omitted:** Section 7.1 of [design-quick-options.md](file:///home/irfan/develop/POS_APP/docs/design-quick-options.md) mentioned a pre-flight `DO $$` guard before attaching `sale_items` `CHECK` constraints. The migration relies directly on `ADD CONSTRAINT` validation instead (atomic rollback on failure, acceptable).

---

## 3. Integrity Constraints, Triggers & Integer Math

### Strengths
1. **Server-authoritative amount-mode derivation:** `public.create_sale`, `public.create_order`, and `public.update_order_items` ignore any client-supplied `quantity` when `entry_mode = 'amount'`, computing `quantity := public.derive_grams_from_amount_paise(v_amount_paise, v_product.price_paise)` from the authoritative catalog `products.price_paise` and storing the exact entered `v_amount_paise` as `line_total_paise`.
2. **Mathematically sound `CHECK` tolerance:**
   - For `entry_mode = 'weight'`, strict equality is preserved (`round((quantity::numeric * unit_price_paise::numeric) / 1000.0)::integer` for `kg`, `quantity * unit_price_paise` for `piece`/`pack`).
   - For `entry_mode = 'amount'`, `sale_items_line_total_consistency_check` and `order_items_line_total_consistency_check` enforce `unit = 'kg'`, `unit_price_paise > 0`, `line_total_paise > 0`, and `abs(line_total_paise - round((quantity::numeric * unit_price_paise::numeric) / 1000.0)::integer) <= (ceil(unit_price_paise::numeric / 2000.0)::integer + 1)`. By triangle inequality ($|A - R| \le P/2000 + 0.5$), every valid derived weight satisfies this bound, while `guard_sale_item_integrity()` and `guard_order_items_invariants()` enforce the **exact** forward formula on `INSERT`/`UPDATE`.
3. **Open orders fixed-amount preservation:**
   - `guard_order_items_invariants` blocks changing `entry_mode`, `unit_price_paise`, or `line_total_paise` on `'amount'` order items and keeps `planned_quantity` pinned to the derived target grams.
   - `update_order_weights` updates `final_quantity` (actual weighed grams) while leaving `line_total_paise` and `planned_quantity` untouched for `entry_mode = 'amount'`.
   - `create_sale` (when `p_order_id is not null`) copies `planned_quantity` into `sale_items.quantity` and records `final_quantity` in `sale_items.options.actual_weight_g`, guaranteeing `sale_items_line_total_consistency_check` never fails even when a butcher gives a generous cut (verified in `08_quick_options_test.sql` test #14).
4. **TypeScript/SQL formula parity:** `deriveGramsFromAmountPaise` in [lib/format.ts](file:///home/irfan/develop/POS_APP/lib/format.ts#L148-L169) uses `Math.round((amountPaise * 1000) / unitPricePaise)`. For all positive `int4` prices and `amountPaise <= 100_000_000` yielding `<= 500_000 g`, IEEE-754 double division has precision `~1e-10`, well below the minimum distance to a half-integer boundary (`1 / (2 * P) >= 2.3e-10`), so it matches Postgres `round(numeric)` exactly.

### Issues & Edge Cases
1. **[LOW] Potential `integer` (`int4`) overflow inside `derive_grams_from_amount_paise` on sub-rupee prices:**
   - In [20261226120000_quick_options_and_entry_mode.sql](file:///home/irfan/develop/POS_APP/supabase/migrations/20261226120000_quick_options_and_entry_mode.sql#L82), `v_grams := round((p_amount_paise::numeric * 1000.0) / p_unit_price_paise::numeric)::integer;` casts straight to `int4` before `create_sale` / `create_order` checks `if v_quantity > 500000`.
   - For any realistic price (`>= 47` paise/kg, i.e., `>= ₹0.47/kg`), `100_000_000 * 1000 / 47 < 2^31 - 1`. However, if a product has `price_paise` between `1` and `46` paise/kg and `amount_paise = 100_000_000`, `::integer` raises unhandled SQLSTATE `22003` (`integer out of range`) instead of `22023` (`Derived weight exceeds 500000 g maximum`). Assigning to `numeric` or checking `> 500000` (or casting `::bigint` first) avoids `22003`.
2. **[LOW] `compute_order_item_line_total` left untouched:**
   - Unlike the plan in `docs/design-quick-options.md` §7.1, `compute_order_item_line_total` was not updated in the migration; instead, `guard_order_items_invariants` and `update_order_weights` short-circuit `if entry_mode = 'amount'` before calling it. This is safe today, though any future SQL caller invoking `compute_order_item_line_total` directly on an `'amount'` item would compute a weight-based total instead of the fixed `line_total_paise`.

---

## 4. Security, RLS, Permissions & Concurrency

### Strengths
- **Function security hygiene:** Every function created or replaced sets `search_path = ''` and fully schema-qualifies all references (`public.`, `pg_catalog.`). `create_sale`, `create_order`, `update_order_items`, `update_order_weights`, and `get_sales_report` remain `SECURITY INVOKER`. Trigger functions (`guard_sale_item_integrity`, `guard_order_items_invariants`) are `SECURITY DEFINER` with `search_path = ''`, and `guard_order_items_invariants` wraps `(select auth.uid())` in a `SELECT` for initPlan evaluation.
- **Permission split (`products` vs `stores`):**
  - Managers with `can_edit_price = false` can customize per-product `use_store_quick_defaults` and `quick_*` columns without triggering `trg_products_price_permission` (verified by `08_quick_options_test.sql` test #6), while cashiers remain blocked by RLS (`test #5`) and cross-store owners are isolated (`test #7`).
  - Store-level defaults on `public.stores` remain owner-only via `stores_update_owner` (`test #6` and `test #8`), and `admin_create_store_with_owner` inherits defaults cleanly from `NOT NULL DEFAULT` column definitions.
- **Concurrency & idempotency:** `create_sale` and `create_order` retain lock-free + post-advisory-lock idempotency checks (`pg_catalog.hashtextextended`). `update_order_items` and `update_order_weights` lock `orders ... for update` before touching `order_items`, preventing concurrent row-lock deadlocks and version skew.
- **Reporting integrity (`get_sales_report`):** `top_items` adds `bool_or(si.entry_mode = 'amount') as has_derived_quantity` cleanly without altering `total_sales_paise`, payment mode totals, customer balances, or `void_sale` semantics.

---

## 5. Application / API Data-Layer Findings

1. **[MEDIUM] Partial `PATCH /api/products/[id]` can trigger unhandled DB constraint violation (`23514`):**
   - In [app/api/products/[id]/route.ts](file:///home/irfan/develop/POS_APP/app/api/products/[id]/route.ts) (diff lines 65–85), `PATCH` only clears `quick_weights_g`, `quick_amounts_paise`, and `quick_counts` to `null` when `parsed.data.useStoreQuickDefaults === true`.
   - If a product currently has `use_store_quick_defaults = true` in the database and a caller sends a partial update omitting `useStoreQuickDefaults` (e.g. `{ quickWeightsG: [250, 500] }`), `payload.quick_weights_g` is set while `use_store_quick_defaults` remains `true`, violating `products_quick_defaults_consistency` (`23514`) at the DB layer rather than returning a clean `400` validation error (or inferring/requiring `useStoreQuickDefaults: false`).
   - Also note in [ProductEditForm.tsx](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.tsx) (diff lines 608–611): when saving `useStoreQuickDefaults = false` on a `kg` product, it sends the initialized `quickCounts` array too (and `quickWeightsG`/`quickAmountsPaise` on `piece`/`pack` products) rather than `null`. While allowed by the DB constraint, sending `null` for non-applicable unit fields keeps product rows cleaner if a product's unit is later changed.

2. **[MEDIUM] `getRepeatOrderForSell` does not skip `amount`-mode items when live product price is `₹0` or derived weight `> 500 kg`:**
   - In [lib/customers/queries.ts](file:///home/irfan/develop/POS_APP/lib/customers/queries.ts) (diff lines 2950–2970):
     ```ts
     if (isAmountMode) {
       amountPaise = row.line_total_paise;
       if (live.pricePaise > 0) {
         try {
           quantity = deriveGramsFromAmountPaise(amountPaise, live.pricePaise);
         } catch {
           skippedItems.push({ productName: live.name, reason: "inactive" });
           continue;
         }
       }
     }
     ```
   - If the product's live catalog price was updated to `0` (`₹0/kg`) after the original sale, `if (live.pricePaise > 0)` is skipped, so the item is **not** skipped—it is added to the repeat cart with `entryMode: "amount"` and `pricePaise: 0`, which will subsequently fail at checkout in `create_sale` (`Unit price must be greater than zero for amount mode`).
   - Similarly, if the product price dropped enough that `deriveGramsFromAmountPaise(amountPaise, live.pricePaise) > 500_000`, `getRepeatOrderForSell` does not skip it, causing `create_sale` to reject it with `Derived weight exceeds 500000 g maximum`.
   - Recommendation: skip `amount`-mode items whenever `live.pricePaise <= 0`, `deriveGramsFromAmountPaise(...)` throws, or derived grams `> 500_000` (matching [design-quick-options.md](file:///home/irfan/develop/POS_APP/docs/design-quick-options.md) §4).

3. **[LOW] Fallback `SellProduct` in `SellClient.handleEditCartItem` passes empty quick arrays:**
   - In `components/sales/SellClient.tsx` (diff lines 1560–1575), the fallback `SellProduct` constructed when an item isn't found in `initialProducts` sets `quickWeightsG: [], quickAmountsPaise: [], quickCounts: []`. Fine as a last-resort fallback since active products resolve from `initialProducts`.

4. **[LOW] Minor UI copy grammar in `ReportsClient.tsx`:**
   - `components/reports/ReportsClient.tsx` line 865 renders `"Quantities marked with ~ includes estimated weight from amount sales."` (`includes` -> `include`).

---

## 6. Test Coverage Review

### pgTAP ([08_quick_options_test.sql](file:///home/irfan/develop/POS_APP/supabase/tests/08_quick_options_test.sql))
- **Well tested:** Store defaults, `stores` `CHECK` constraints (unsorted, `> 6`, non-whole-rupee paise), cashier RLS blocks, manager-without-`edit_price` product override (including empty `'{}'`), cross-store tenant isolation, owner store default updates, `create_sale` `amount` rounding (`₹200` @ `₹220/kg` -> `909 g`), exact `1 g` boundary (`250p` @ `250000p/kg`), `< 1 g` rejection (`22023`), `sale_items` `CHECK` tolerance rejection (`23514`), property-style SQL sweep across 11 prices × 11 amounts, open orders (`create_order` -> `update_order_weights` -> `complete_open_order` retaining `20000` and `options.actual_weight_g = '950'`), and backfill non-null check.
- **[LOW] Duplicate assertion with typo UUID in test #10:** Lines 216–226 of [08_quick_options_test.sql](file:///home/irfan/develop/POS_APP/supabase/tests/08_quick_options_test.sql#L216-L240) pass `"product_id":"dddddddddd-dddd-4ddd-8ddd-dddddddddd11"` (10 `d`s in the first segment, invalid UUID) with `null` SQLSTATE before repeating the intended test on lines 229–239 with the valid UUID. That first `throws_ok` only passes due to UUID cast failure and should be removed (updating `plan(21)` -> `plan(20)` or replacing it with a real test below).
- **Recommended pgTAP additions:**
  1. `products_quick_defaults_consistency` rejection (`use_store_quick_defaults = true` with non-null `quick_weights_g`).
  2. `entry_mode = 'amount'` rejected on `piece`/`pack` products and on `price_paise = 0` (`kg`) products.
  3. `create_sale` ignoring tampered client `quantity` when `entry_mode = 'amount'` (e.g., passing `amount_paise: 20000, quantity: 5000` persists `909`).
  4. `get_sales_report` returning `has_derived_quantity = true` on `top_items` when `'amount'` lines exist and `false` when only `'weight'` lines exist.
  5. `guard_sale_item_integrity` still rejecting tampered `line_total_paise` on `entry_mode = 'weight'` items.
  6. `update_order_items` with `entry_mode = 'amount'`.

### Unit & E2E Tests
- **Strong coverage** across [format.test.ts](file:///home/irfan/develop/POS_APP/lib/format.test.ts) (13×11 property matrix + `1 g` boundary), [catalog/validation.test.ts](file:///home/irfan/develop/POS_APP/lib/catalog/validation.test.ts), [store/validation.test.ts](file:///home/irfan/develop/POS_APP/lib/store/validation.test.ts), [sales/validation.test.ts](file:///home/irfan/develop/POS_APP/lib/sales/validation.test.ts), [template.test.ts](file:///home/irfan/develop/POS_APP/lib/invoice/template.test.ts), [app/api/sales/route.test.ts](file:///home/irfan/develop/POS_APP/app/api/sales/route.test.ts), [WeightEntrySheet.test.tsx](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.test.tsx), [ProductEditForm.test.tsx](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.test.tsx), [StoreDetailsForm.test.tsx](file:///home/irfan/develop/POS_APP/components/store/StoreDetailsForm.test.tsx), [ReportsClient.test.tsx](file:///home/irfan/develop/POS_APP/components/reports/ReportsClient.test.tsx), and [quick-options.spec.ts](file:///home/irfan/develop/POS_APP/e2e/quick-options.spec.ts) (`360×640` keypad geometry, store defaults update, `Use store defaults` confirmation dialog, Amount mode checkout, WhatsApp text, and Repeat Last Order).
- **Minor E2E/API test gaps:** Saving a custom per-product quick-option override and verifying it on `/sell` is not covered in [quick-options.spec.ts](file:///home/irfan/develop/POS_APP/e2e/quick-options.spec.ts) (only toggling back to defaults is tested there), and `getRepeatOrderForSell` has no dedicated unit test for the `entry_mode = 'amount'` live-price-change / `pricePaise = 0` cases.

---

## 7. Actionable Summary

| Priority | Location | Action |
|---|---|---|
| **Medium** | [app/api/products/[id]/route.ts](file:///home/irfan/develop/POS_APP/app/api/products/[id]/route.ts) | Guard partial `PATCH` updates against sending non-null `quick_*` arrays when `use_store_quick_defaults` resolves to `true` (return `400` instead of letting DB `23514` trigger). |
| **Medium** | [lib/customers/queries.ts](file:///home/irfan/develop/POS_APP/lib/customers/queries.ts) | In `getRepeatOrderForSell`, skip `amount`-mode items when `live.pricePaise <= 0` or derived grams `> 500_000` (in addition to `< 1 g`). |
| **Low** | [08_quick_options_test.sql](file:///home/irfan/develop/POS_APP/supabase/tests/08_quick_options_test.sql#L216-L240) | Remove the invalid-UUID duplicate `throws_ok` (`dddddddddd-...`) and add pgTAP cases for `products_quick_defaults_consistency`, `piece`/`pack`/`0`-price `amount` rejection, tampered client `quantity` override, `get_sales_report.has_derived_quantity`, and `update_order_items`. |
| **Low** | [20261226120000_quick_options_and_entry_mode.sql](file:///home/irfan/develop/POS_APP/supabase/migrations/20261226120000_quick_options_and_entry_mode.sql#L82) | In `derive_grams_from_amount_paise`, compute into `numeric`/`bigint` (or cap `> 500000`) before `::integer` to avoid `22003` overflow if `price_paise < 47` with large amounts; consider `NOT VALID` + `VALIDATE CONSTRAINT` for `sale_items`/`order_items` if deployed to large live tables. |
| **Low** | [ProductEditForm.tsx](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.tsx) / `ReportsClient.tsx` | Send `null` for non-applicable unit quick-option arrays on `ProductEditForm` save; fix `"Quantities ... includes"` -> `"include"` in `ReportsClient.tsx`. |
