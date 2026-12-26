# Code Review Report — Quick Options & Entry Mode

Reviewed against [`design-quick-options.md`](file:///home/irfan/develop/POS_APP/docs/design-quick-options.md), [`20261226120000_quick_options_and_entry_mode.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261226120000_quick_options_and_entry_mode.sql), `quick-options.diff`, and all 11 specified test suites.

## Scope & Overall Assessment

The implementation covers:
- **Database & RPCs:** Store-level defaults (`quick_weights_g`, `quick_amounts_paise`, `quick_counts`), per-product overrides (`use_store_quick_defaults`, nullable `quick_*` arrays), `entry_mode` (`'weight' | 'amount'`) on `sale_items` and `order_items`, `CHECK` constraints, trigger invariants (`guard_sale_item_integrity`, `guard_order_items_invariants`), and RPCs (`create_sale`, `create_order`, `update_order_items`, `update_order_weights`, `get_sales_report`).
- **Validation & APIs:** Zod schemas and API handlers for `/api/store`, `/api/products`, `/api/products/[id]`, `/api/sales`, and `/api/orders`.
- **UI & Flows:** `QuickOptionListEditor`, `StoreDetailsForm`, `ProductEditForm` (including `canEditPrice = false` manager support and clear confirmation dialog), `WeightEntrySheet` (`Weight` / `Amount (₹)` toggle, whole-rupee keypad, live `about X g` region, `₹10` minimum, mode-aware `Last` chip), `CartSheet`, `SellClient`, `OrderWeightSheet`, `InvoiceTemplate`, `buildWhatsAppInvoiceText`, `ReportsClient`, and `getRepeatOrderForSell`.
- **Tests:** pgTAP DB & RLS tests (`08_quick_options_test.sql`), Vitest unit/component tests, and `360x640` Playwright E2E coverage (`e2e/quick-options.spec.ts`).

Security, RLS tenant isolation, permission boundaries (owner-only store defaults vs. manager-without-`edit_price` product overrides), server-side `quantity`/`line_total_paise` derivation, and open-order fixed-amount semantics are well-implemented. One `HIGH` behavioral bug in Repeat Last Order, one `MEDIUM` UI edge case, and a few `LOW` hardening items were identified.

---

## Findings

### [HIGH] `getRepeatOrderForSell` does not skip `amount`-mode items when live product price is `₹0` (or derived weight exceeds `500 kg`)

File: [`lib/customers/queries.ts`](file:///home/irfan/develop/POS_APP/lib/customers/queries.ts#L500-L516)

```ts
    const isAmountMode = row.entry_mode === "amount" && live.unit === "kg";
    let quantity = row.quantity;
    let amountPaise: number | undefined;
    if (isAmountMode) {
      amountPaise = row.line_total_paise;
      if (live.pricePaise > 0) {
        try {
          quantity = deriveGramsFromAmountPaise(amountPaise, live.pricePaise);
        } catch {
          skippedItems.push({
            productName: live.name,
            reason: "inactive",
          });
          continue;
        }
      }
    }
```

**Failure scenario:**
1. **Input / State:** A customer's previous sale includes an `entry_mode = 'amount'` item (e.g. `Broiler Chicken`, `₹200` / `20000` paise, `909 g` at `₹220/kg`). Later, an owner/manager sets that product's `price_paise` to `0` (`is_active = true`). Staff clicks **Repeat last order** from the customer detail page.
2. **Outcome:** Because `if (live.pricePaise > 0)` evaluates to `false`, the `amount`-mode item is **not** skipped; it is pushed to `items` with `entryMode: "amount"`, `amountPaise: 20000`, `quantity: 909`, and `currentPricePaise: 0`. `SellClient` loads it into the cart (`₹200 (about 909 g at ₹0/kg)`), and submitting checkout via `POST /api/sales` calls `create_sale` -> `derive_grams_from_amount_paise(20000, 0)`, which fails with SQLSTATE `22023` (`"Unit price must be greater than zero for amount mode"`), blocking the entire sale.
3. **Additional boundary:** If `live.pricePaise` drops enough that `deriveGramsFromAmountPaise(amountPaise, live.pricePaise) > 500_000`, or if `row.line_total_paise < 1000` (`MIN_AMOUNT_ENTRY_PAISE`), the cart likewise receives an item that fails `saleItemInputSchema` / `create_sale` validation (`500,000 g` max / `₹10` minimum).

**Why existing guards do not catch it:**
- `products` allows `price_paise = 0` on active products.
- `getRepeatOrderForSell` only validates inside `if (live.pricePaise > 0)` rather than rejecting `live.pricePaise <= 0` (also deviating from [`design-quick-options.md`](file:///home/irfan/develop/POS_APP/docs/design-quick-options.md) Section 4: *"skip with reason if live price is ₹0 / `< minAmountPaise`"*).
- `SellClient` initializes `cartItems` directly from `repeatOrder.items` without filtering `amount`-mode rows with `currentPricePaise <= 0`.

**Fix:**
```ts
    if (isAmountMode) {
      amountPaise = row.line_total_paise;
      if (live.pricePaise <= 0 || amountPaise < MIN_AMOUNT_ENTRY_PAISE) {
        skippedItems.push({ productName: live.name, reason: "inactive" });
        continue;
      }
      try {
        quantity = deriveGramsFromAmountPaise(amountPaise, live.pricePaise);
        if (quantity > 500_000) {
          skippedItems.push({ productName: live.name, reason: "inactive" });
          continue;
        }
      } catch {
        skippedItems.push({ productName: live.name, reason: "inactive" });
        continue;
      }
    }
```

---

### [MEDIUM] `WeightEntrySheet` `"Last: ₹X"` chip stays visible and switches into disabled `Amount` mode when `product.pricePaise <= 0`

File: [`components/sales/WeightEntrySheet.tsx`](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L129-L147) and [`components/sales/WeightEntrySheet.tsx`](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L604-L626)

**Issue:** `SegmentedControl` disables the `Amount (₹)` option when `product.pricePaise <= 0`, but `sanitizeLastEntry` does not check `product.pricePaise > 0`. If a cashier sold a `kg` product by amount earlier in the session and its price is later set to `0`, opening the sheet still renders `"Last: ₹200"`, and tapping it calls `setEntryMode("amount")` + `setRawValue("200")`, forcing the sheet into the disabled `Amount` mode with an error alert (`"Set a positive price before billing by amount"`).

**Fix:** Only accept `lastEntry.entryMode === "amount"` in `sanitizeLastEntry` when `isKg && product.pricePaise > 0`.

---

### [LOW] `derive_grams_from_amount_paise` casts to `::integer` before checking the `500,000 g` cap

File: [`supabase/migrations/20261226120000_quick_options_and_entry_mode.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261226120000_quick_options_and_entry_mode.sql#L61-L92)

**Issue:** `v_grams := round((p_amount_paise::numeric * 1000.0) / p_unit_price_paise::numeric)::integer;` casts to 32-bit `integer` before callers (`create_sale`, `create_order`, `update_order_items`) check `if v_quantity > 500000`. For extreme inputs within RPC bounds (`p_amount_paise = 100000000` and `p_unit_price_paise <= 46`), `round(...)` exceeds `2,147,483,647` and raises an unhandled SQLSTATE `22003` (`integer out of range`) instead of `22023`.

**Fix:** Compute into a `numeric` variable and raise `22023` when `v_grams_num > 500000` (or `> 2147483647`) prior to `::integer`.

---

### [LOW] Consolidated API validation, module ordering, and test hygiene notes

1. **Partial `PATCH /api/products/[id]` invariant:** In [`lib/catalog/validation.ts`](file:///home/irfan/develop/POS_APP/lib/catalog/validation.ts#L155-L158) and [`app/api/products/[id]/route.ts`](file:///home/irfan/develop/POS_APP/app/api/products/[id]/route.ts#L174-L192), if an API caller sends `quickWeightsG`/`quickAmountsPaise`/`quickCounts` without `useStoreQuickDefaults: false` on a product currently using store defaults, `updateProductSchema` passes and the request hits the Postgres `products_quick_defaults_consistency` (`23514`) `CHECK` constraint rather than returning a `400` Zod validation error. (UI callers always include `useStoreQuickDefaults`.)
2. **Import placement:** [`lib/store/validation.ts`](file:///home/irfan/develop/POS_APP/lib/store/validation.ts#L1-L11) places `import { normalizeIndianPhone } from "@/lib/auth/phone";` after `export const STORE_DEFAULT_QUICK_*` constants. Move all imports to the top of the file.
3. **Malformed UUID in pgTAP test:** [`supabase/tests/08_quick_options_test.sql`](file:///home/irfan/develop/POS_APP/supabase/tests/08_quick_options_test.sql#L211-L221) passes a 10-character first UUID segment (`dddddddddd-dddd-4ddd-8ddd-dddddddddd11`) with `errcode = null`, so that assertion passes on UUID parsing rather than `< 1 g` derivation (though the immediately following assertion on lines 225–235 tests the valid UUID with `errcode = '22023'`). Remove the redundant typo test and update `select plan(...)` accordingly.

---

## Review Summary

| Severity | Count | Status |
|----------|-------|--------|
| CRITICAL | 0     | pass   |
| HIGH     | 1     | warn   |
| MEDIUM   | 1     | info   |
| LOW      | 2     | note   |

Verdict: WARNING — 1 HIGH issue (`getRepeatOrderForSell` handling of `₹0`/out-of-range live prices for `amount`-mode repeat orders) should be resolved before merge.
