# Security Review — Quick Options & Entry Mode

- **Reviewer:** `security-reviewer`
- **Scope Reviewed:**
  - Design spec: `docs/design-quick-options.md`
  - Migration: `supabase/migrations/20261226120000_quick_options_and_entry_mode.sql`
  - Feature diff: `quick-options.diff`
  - Tests: `supabase/tests/08_quick_options_test.sql`, `e2e/quick-options.spec.ts`, `lib/format.test.ts`, `lib/catalog/validation.test.ts`, `lib/store/validation.test.ts`, `lib/sales/validation.test.ts`, `lib/invoice/template.test.ts`, `app/api/sales/route.test.ts`, `components/sales/WeightEntrySheet.test.tsx`, `components/catalog/ProductEditForm.test.tsx`, `components/store/StoreDetailsForm.test.tsx`, `components/reports/ReportsClient.test.tsx`
- **Overall Verdict:** **APPROVE WITH REMEDIATIONS** — No **CRITICAL** or **HIGH** vulnerabilities found in the reviewed diff and migration. Server-side financial calculations, RLS/permission boundaries, and append-only ledger invariants are properly preserved. Five **MEDIUM**/**LOW** issues and several test-coverage gaps should be addressed before release.

---

## 1. Executive Summary & Positive Security Controls

The Quick Options & Entry Mode feature introduces configurable quick-entry chip presets (`stores` defaults and `products` overrides) and dual `weight` / `amount` entry mode for `kg` items across checkout, open orders, receipts, reports, and repeat orders.

**Key security strengths observed:**
1. **Authoritative Server-Side Pricing & Weight Derivation:** `create_sale`, `create_order`, and `update_order_items` never trust client-supplied `quantity`, `unit_price_paise`, or `line_total_paise` in `amount` mode. `quantity` is recomputed server-side from `products.price_paise` via `public.derive_grams_from_amount_paise`, and `guard_sale_item_integrity()` / `guard_order_items_invariants()` re-verify the exact derivation on insert/update.
2. **Minimum & Non-Zero Guards:** `derive_grams_from_amount_paise` rejects `unit_price_paise <= 0`, `amount_paise <= 0`, and amounts yielding `< 1 g` (`SQLSTATE 22023`), preventing zero-gram or zero-price line items.
3. **Least-Privilege Separation (Quick Options vs. Price Editing):** Store-level defaults on `public.stores` remain restricted to `owner` (`stores_update_owner`), while per-product quick options on `public.products` are editable by `owner` and `manager` without requiring `edit_price` (trigger `trg_products_price_permission` remains scoped to `price_paise, unit`, and `ProductEditForm` omits `pricePaise`/`unit` when `canEditPrice` is `false`). Cashiers are blocked by both RLS and API checks.
4. **Open-Order Fixed-Amount Immutability:** `update_order_weights` and `guard_order_items_invariants()` prevent altering `entry_mode` or `line_total_paise` on `'amount'` order lines when recording `final_quantity`, and `create_sale` enforces snapshot parity against `order_items`.
5. **SQL Injection & `search_path` Hygiene:** All new and updated PL/pgSQL functions set `search_path = ''`, explicitly schema-qualify references (`public.*`, `pg_catalog.*`), and use parameterized inputs / typed JSONB extraction.
6. **Client Storage & Rendering Safety:** `SellClient.tsx` and `WeightEntrySheet.tsx` validate `sessionStorage` (`pos_last_entry_v1` / `pos_last_qty_v1`) with strict `Number.isSafeInteger` and range checks; `QuickOptionsEditor.tsx` uses strict integer/decimal regexes; no raw HTML injection sinks are introduced.

---

## 2. Findings

### [MEDIUM-1] Integer (`int4`) Overflow in `derive_grams_from_amount_paise` & `v_subtotal_paise` Causes Unhandled 500s
- **Locations:**
  - `supabase/migrations/20261226120000_quick_options_and_entry_mode.sql`: `derive_grams_from_amount_paise` (line 86), `create_sale` (lines 727–745), `create_order` (lines 1168–1188), `update_order_items` (lines 1480–1500)
- **Details:**
  1. In `derive_grams_from_amount_paise(p_amount_paise, p_unit_price_paise)`, `v_grams` is declared as `integer` (`int4`, max `2,147,483,647`), and the division result is cast `::integer` **before** `create_sale`/`create_order`/`update_order_items` checks `if v_quantity > 500000`. Because `create_sale` permits `p_amount_paise` up to `100,000,000` (₹10,00,000), any active `kg` product with `price_paise <= 46` (e.g., ₹0.46/kg) and `amount_paise = 100,000,000` computes `round(100,000,000 * 1000 / 46) = 2,173,913,043 > 2,147,483,647`, throwing `numeric_value_out_of_range` (`22003`) instead of `22023`.
  2. In `create_sale`, `create_order`, and `update_order_items`, `v_subtotal_paise` and `v_total_paise` are `integer` (`int4`), yet up to `200` items may each carry `v_line_total` up to `100,000,000` paise (`200 * 100,000,000 = 20,000,000,000 > 2,147,483,647`). Submitting >= 22 high-amount items overflows `v_subtotal_paise` with `22003` (HTTP 500).
- **Remediation:**
  - In `derive_grams_from_amount_paise`, compute into `v_grams_num numeric := round((p_amount_paise::numeric * 1000.0) / p_unit_price_paise::numeric);`, enforce `if v_grams_num > 500000 then raise exception 'Derived weight exceeds 500000 g maximum' using errcode = '22023'; end if;`, and only then return `v_grams_num::integer`.
  - Accumulate `v_subtotal_paise` in `bigint` (or reject when `v_subtotal_paise + v_line_total > 2147483647` with `SQLSTATE '22023'`) before writing to `sales`/`orders`.

---

### [MEDIUM-2] `PATCH /api/products/[id]` Can Trigger Unhandled DB Constraint Violation (`products_quick_defaults_consistency`)
- **Locations:**
  - `app/api/products/[id]/route.ts` (diff lines 174–192)
  - `lib/catalog/validation.ts` (`updateProductSchema`, lines 139–160)
  - `supabase/migrations/20261226120000_quick_options_and_entry_mode.sql` (`products_quick_defaults_consistency`, lines 142–150)
- **Details:**
  When `PATCH /api/products/[id]` receives a partial update containing `quickWeightsG`, `quickAmountsPaise`, or `quickCounts` while omitting `useStoreQuickDefaults` on a product whose `use_store_quick_defaults` is currently `true` in the DB, `updateProductSchema` accepts the payload and `route.ts` sends `quick_weights_g = [...]` without `use_store_quick_defaults = false`. Postgres then rejects the update with `23514` (`products_quick_defaults_consistency`), producing an unexpected 5xx error instead of a clean `400 Bad Request`.
- **Remediation:**
  In `app/api/products/[id]/route.ts`, compute `const effectiveUseStoreDefaults = parsed.data.useStoreQuickDefaults ?? existing.use_store_quick_defaults ?? true;`. If `effectiveUseStoreDefaults === true` and any of `quickWeightsG`, `quickAmountsPaise`, or `quickCounts` is non-null in the request (when `useStoreQuickDefaults` wasn't explicitly flipped to `false`), return `400 Bad Request` cleanly.

---

### [MEDIUM-3] `getRepeatOrderForSell` Does Not Skip `pricePaise === 0`, `< MIN_AMOUNT_ENTRY_PAISE`, or `> 500,000 g` Items in Amount Mode
- **Locations:**
  - `lib/customers/queries.ts` (diff lines 500–517)
- **Details:**
  In `getRepeatOrderForSell`:
  1. When `row.entry_mode === "amount"` and `live.pricePaise === 0` (product price was later set to ₹0), the `if (live.pricePaise > 0)` check is skipped, so the item is still added to the cart with `entryMode: "amount"`, `amountPaise: row.line_total_paise`, and `currentPricePaise: 0`. Submitting the repeated order fails at `create_sale` with `22023`. (Design doc Section 4 explicitly requires skipping when live price is ₹0.)
  2. If `amountPaise < MIN_AMOUNT_ENTRY_PAISE` (`1000` paise — possible for legacy/direct-RPC sales such as the 250p 1 g boundary) or if a price drop causes `deriveGramsFromAmountPaise(amountPaise, live.pricePaise) > 500_000`, the item is still queued into the cart and then rejected by `saleItemInputSchema` / `create_sale` at checkout.
- **Remediation:**
  In `getRepeatOrderForSell`, when `isAmountMode` is `true`, skip the item (with an explicit reason) if `live.pricePaise <= 0`, `amountPaise < MIN_AMOUNT_ENTRY_PAISE`, or `derivedQuantity > 500_000`.

---

### [LOW-1] Unvalidated `options.actual_weight_g` Accepted on Direct `POST /api/sales` & Unchecked Before `formatGrams`
- **Locations:**
  - `lib/sales/validation.ts` (`saleItemInputSchema`, line 31)
  - `lib/sales/queries.ts` (line 382), `lib/reports/queries.ts` (line 663)
  - `lib/invoice/template.ts` (`formatDerivedWeightLabel`, line 96)
- **Details:**
  1. `saleItemInputSchema` accepts `options.actual_weight_g` on `POST /api/sales` (direct quick checkout), and `create_sale` stores client `v_options` verbatim when `p_order_id is null`. A modified client can pass `actual_weight_g` on a direct quick sale (which has no butcher weigh-out) and cause `InvoiceTemplate` to display `"Amount entry • weighed X g"`.
  2. `lib/sales/queries.ts` and `lib/reports/queries.ts` only check `typeof opt.actual_weight_g === "number"` before passing it to `formatDerivedWeightLabel` -> `formatGrams` (which throws `RangeError` on non-integer or negative numbers if malformed JSONB ever enters `sale_items.options` via direct RPC).
- **Remediation:**
  - Remove `actual_weight_g` from `saleItemInputSchema` (it is only authored server-side in `create_sale` when `p_order_id is not null`), and/or strip `actual_weight_g` from `v_options` in the direct-checkout branch of `create_sale`.
  - Guard `actualWeightG` in `lib/sales/queries.ts` and `lib/reports/queries.ts` with `Number.isSafeInteger(opt.actual_weight_g) && opt.actual_weight_g > 0`.

---

### [LOW-2] `WeightEntrySheet` Allows Selecting Amount-Mode `Last` Chip When `pricePaise === 0`
- **Locations:**
  - `components/sales/WeightEntrySheet.tsx` (`sanitizeLastEntry`, lines 129–148; chip `onClick`, lines 605–618)
- **Details:**
  When `product.pricePaise <= 0`, `SegmentedControl` disables the `"Amount (₹)"` option, but `sanitizeLastEntry` still surfaces a saved `{ entryMode: "amount" }` `Last` chip from `sessionStorage`. Clicking that chip sets `entryMode` to `"amount"` despite the toggle being disabled. Checkout remains safe because `amountDerivedError` blocks `Add to cart` (and DB blocks `price_paise <= 0`).
- **Remediation:**
  In `sanitizeLastEntry` (or when checking `validLastEntry`), suppress amount-mode `Last` entries when `product.pricePaise <= 0`.

---

### [INFO-1] Incomplete Open-Order Edit Surface in Provided Diff (`app/api/orders/[id]/items/route.ts` Not Present)
- **Locations:**
  - `supabase/migrations/20261226120000_quick_options_and_entry_mode.sql` (`update_order_items`, lines 1344–1603)
  - `app/api/orders/route.ts` (diff lines 1–14)
- **Details:**
  The migration updates `update_order_items` to support `entry_mode` and `amount_paise`, and `app/api/orders/route.ts` (`POST`) forwards them to `create_order`. No corresponding diff was present in `quick-options.diff` for an item-editing route (e.g., `app/api/orders/[id]/items/route.ts`) or order-editing UI, and no `app/api/orders/route.test.ts` test was included in the reviewed test suite. Ensure any existing `update_order_items` API handler/schema also forwards `entry_mode` and `amount_paise` and rejects invalid payloads consistently with `POST /api/orders`.

---

## 3. OWASP Top 10 & Security Checklist Verification

| Check | Status | Notes |
|---|---|---|
| **A01 Broken Access Control** | Pass | `stores` defaults owner-only (`stores_update_owner`); `products` quick options manager/owner without `edit_price` (`products_update_manager`, `trg_products_price_permission`); cashiers blocked; cross-store isolation verified in pgTAP tests 5–8. |
| **A02 Cryptographic Failures** | N/A | No secrets, credentials, or crypto primitives added. |
| **A03 Injection (SQL / XSS / CSV)** | Pass | `search_path = ''` on all SQL functions; parameterized queries; JSX auto-escaping; WhatsApp text URI-encoded; `QuickOptionsEditor` uses strict numeric regexes. |
| **A04 Insecure Design (Business Logic)** | Pass (minor edge cases) | Server recomputes derived grams and totals from catalog `price_paise`; `< 1 g` blocked (`22023`); amount-mode open-order totals immutable across weigh-out. See MEDIUM-1, MEDIUM-3. |
| **A05 Security Misconfiguration** | Pass | Migration sets `lock_timeout = '5s'`, `statement_timeout = '60s'`, uses `NOT NULL DEFAULT` for zero-downtime backfill, and runs inside a transaction. |
| **A06 Vulnerable Components** | N/A | No dependency changes in diff. |
| **A07 Identification & Authentication** | Pass | All RPCs check `current_store_id()`, `current_staff_id()`, and role permissions (`discount`, `create_order`, `edit_order_weight`, `view_reports`). |
| **A08 Software & Data Integrity** | Pass | Table `CHECK` constraints (`validate_quick_option_array`, `products_quick_defaults_consistency`, `sale_items_line_total_consistency_check`, `order_items_line_total_consistency_check`) + triggers (`guard_sale_item_integrity`, `guard_order_items_invariants`). |
| **A09 Logging & Monitoring** | Pass | `order_events` and `idempotency_key` handling preserved in `create_sale`, `create_order`, `update_order_items`, and `update_order_weights`. |
| **A10 SSRF** | N/A | No outbound URL fetching added. |

---

## 4. Recommended Security Test Additions

Before merging, add test cases covering:
1. **`supabase/tests/08_quick_options_test.sql`:**
   - Reject `entry_mode = 'amount'` on `'piece'`/`'pack'` products and `price_paise = 0` products in `create_sale` and `create_order`.
   - Verify `create_sale` ignores a spoofed client `quantity` (e.g., `amount_paise: 20000, quantity: 500000` stores `quantity = 909`).
   - Verify `create_sale` rejects `amount_paise` deriving `> 500,000 g` with `22023` (including `price_paise <= 46` with `amount_paise = 100000000`).
   - Verify `products_quick_defaults_consistency` rejects `use_store_quick_defaults = true` with non-null `quick_weights_g`.
   - Verify `guard_order_items_invariants` blocks direct `UPDATE` attempts to mutate `entry_mode` or `line_total_paise` on an `'amount'` order item.
2. **API Route Tests (`app/api/products/[id]/route.test.ts`, `app/api/store/route.test.ts`, `app/api/orders/route.test.ts`):**
   - Manager (`canEditPrice = false`) allowed to update `quickWeightsG`/`quickAmountsPaise` via `PATCH /api/products/[id]` while `pricePaise`/`unit` changes remain `403`; cashier returns `403`.
   - Conflicting `PATCH /api/products/[id]` (`quickWeightsG` sent while `use_store_quick_defaults = true`) returns `400` rather than `500`.
   - Cashier/manager returns `403` on `PATCH /api/store` quick defaults.
   - `POST /api/orders` forwards `entry_mode` and `amount_paise` cleanly.
