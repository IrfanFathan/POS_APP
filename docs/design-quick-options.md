# Design Specification — Quick Weight, Quick Amount & Entry Mode

- **Status:** Draft for Owner Approval (**Design only — no migrations or code written yet**)
- **Scope:** Configurable store defaults and optional per-product overrides for quick weights, quick rupee amounts, and quick piece/pack counts, plus dual `Weight` / `Amount` billing mode across checkout, receipts, reports, repeat orders, WhatsApp sharing, and open orders.
- **References:** [`agent.md`](file:///home/irfan/develop/POS_APP/agent.md), [`instruction.md`](file:///home/irfan/develop/POS_APP/instruction.md), [`design.md`](file:///home/irfan/develop/POS_APP/design.md), [`plan.md`](file:///home/irfan/develop/POS_APP/plan.md), [`docs/design-open-orders.md`](file:///home/irfan/develop/POS_APP/docs/design-open-orders.md), [`20261220100542_core_catalog_and_staff.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220100542_core_catalog_and_staff.sql), [`20261220100611_sales_and_ledger.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220100611_sales_and_ledger.sql), [`20261220100712_rls_policies_and_storage.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220100712_rls_policies_and_storage.sql), [`20261220113000_guard_product_unit_permission.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220113000_guard_product_unit_permission.sql), [`20261223131500_sequential_bill_numbers.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261223131500_sequential_bill_numbers.sql), [`20261225100000_open_orders.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261225100000_open_orders.sql).

---

## 1. Settings Data Model, Constraints, RLS & Permissions

### 1.1 Store-Level Defaults (`public.stores`)
Add three `jsonb` array columns to `public.stores` so defaults apply store-wide out of the box and work identically in `admin_create_store_with_owner` for newly created stores:

| Column | Type & Default | Valid Elements | Purpose |
|---|---|---|---|
| `quick_weights_g` | `jsonb not null default '[100, 200, 250, 500, 1000, 2000]'::jsonb` | `0..6` unique strictly sorted integers, `1..20000` (1 g to 20 kg) | Default weight chips for `kg` products |
| `quick_amounts_paise` | `jsonb not null default '[10000, 20000, 50000]'::jsonb` | `0..6` unique strictly sorted integer multiples of `100`, `1000..1000000` (₹10 to ₹10,000 in paise) | Default rupee amount chips for `kg` products |
| `quick_counts` | `jsonb not null default '[1, 6, 12, 30]'::jsonb` | `0..6` unique strictly sorted integers, `1..1000` | Default count chips for `piece` and `pack` products |

*Why paise for `quick_amounts_paise`?* Matches Hard Rule #2 (no floats, all money stored in integer paise) while enforcing whole-rupee presets via `val % 100 = 0`. Defaults correspond to `100 g, 200 g, 250 g, 500 g, 1 kg, 2 kg` and `₹100, ₹200, ₹500`, plus `1, 6, 12, 30` counts.

### 1.2 Per-Product Override (`public.products`)
Add switch and nullable override lists to `public.products`:

| Column | Type & Default | Valid Elements | Purpose |
|---|---|---|---|
| `use_store_quick_defaults` | `boolean not null default true` | `true` or `false` | When `true`, Sell screen resolves store defaults; when `false`, uses product overrides |
| `quick_weights_g` | `jsonb` (nullable, default `null`) | When non-null: `0..6` unique sorted integers `1..20000` | Optional product weight chips override (`unit = 'kg'`) |
| `quick_amounts_paise` | `jsonb` (nullable, default `null`) | When non-null: `0..6` unique sorted multiples of `100` in `1000..1000000` | Optional product amount chips override (`unit = 'kg'`) |
| `quick_counts` | `jsonb` (nullable, default `null`) | When non-null: `0..6` unique sorted integers `1..1000` | Optional count chips override (`unit in ('piece', 'pack')`) |

**Invariant `CHECK` constraint on `public.products`:**
- `use_store_quick_defaults = true` requires override columns to be `NULL` (or ignored on read; nulling on toggle keeps DB state unambiguous: `(not use_store_quick_defaults) or (quick_weights_g is null and quick_amounts_paise is null and quick_counts is null)`). Wait — see *Open Decision #1* on whether toggling back to `"Use store defaults"` should preserve old custom lists or clear them.
- `quick_weights_g` / `quick_amounts_paise` / `quick_counts` validated by a shared `IMMUTABLE` SQL function `public.is_valid_quick_int_list(p_arr jsonb, p_min integer, p_max integer, p_step integer default 1, p_max_len integer default 6) returns boolean`:
  1. `jsonb_typeof(p_arr) = 'array'` and `jsonb_array_length(p_arr) <= p_max_len`.
  2. Each element matches `jsonb_typeof(elem) = 'number'` and `(elem::text) ~ '^[0-9]+$'` (rejects floats like `12.5`, negatives, strings, booleans, nulls).
  3. Each value `v` satisfies `p_min <= v <= p_max` and `v % p_step = 0`.
  4. Strictly increasing adjacent elements (`v[i] < v[i+1]`), enforcing **both uniqueness and ascending sort** directly at database level.

**Runtime Resolution Rule (Sell & Product API):**
- If `product.use_store_quick_defaults = true`: use `store.quick_weights_g`, `store.quick_amounts_paise`, `store.quick_counts`.
- If `product.use_store_quick_defaults = false`: use `coalesce(product.quick_*, store.quick_*)` (if overridden to an empty array `[]`, show no quick chips for that mode, allowing custom keypad entry only).
- `piece` and `pack` products ignore weight/amount chips and render resolved `quick_counts`.

### 1.3 RLS Policies & Role Permissions
- **Products (`public.products`):**
  - Existing RLS policy `products_update_manager` (`20261220100712_rls_policies_and_storage.sql`) already permits `role in ('owner', 'manager')` within `current_store_id()` to update `products`.
  - Existing trigger `trg_products_price_permission` (`20261220113000_guard_product_unit_permission.sql`) fires **only** `BEFORE UPDATE OF price_paise, unit` and calls `has_permission('edit_price')`.
  - **Therefore:** Managers (even with `can_edit_price = false`) and Owners can edit `use_store_quick_defaults`, `quick_weights_g`, `quick_amounts_paise`, and `quick_counts` on existing products via `PATCH /api/products/[id]`, without touching `price_paise` or `unit` and without requiring `edit_price`. Cashiers remain blocked by both RLS and API (`403 Forbidden`).
  - *(Note: On `/products/new`, `products_insert_manager` requires `has_permission('edit_price')` because creating a product sets its initial price. That remains unchanged.)*
- **Store defaults (`public.stores`):**
  - Existing RLS policy `stores_update_owner` restricts updates on `public.stores` to `owner` (`PATCH /api/store`). Cashiers and managers have `SELECT` only on `stores`. See *Open Decision #2* if managers who can manage products should also be able to edit store defaults.

---

## 2. Billing Flow & `WeightEntrySheet` Behavior

### 2.1 Mode Toggle (`unit = 'kg'` only)
- Products with `unit in ('piece', 'pack')` keep count-only entry (`entry_mode = 'weight'` semantically as unit count) and display configured `quick_counts` (e.g., `1`, `6`, `12`, `30`).
- Products with `unit = 'kg'` gain a top `SegmentedControl` inside `WeightEntrySheet`: **`Weight`** (default) | **`Amount`**.
  - **Weight mode:** Shows `kg` / `g` toggle, configured `quick_weights_g` chips (`100g`, `200g`, `250g`, `500g`, `1 kg`, `2 kg`), 64 px numeric keypad (`.`, `0`, backspace), and `Line total: ₹X`.
  - **Amount mode:**
    - Pinned readout shows `₹` prefix and integer/decimal rupees typed on the 64 px keypad (`Clear` + keypad) or tapped via configured `quick_amounts_paise` chips (`₹100`, `₹200`, `₹500`).
    - Derived weight updates live inside an `aria-live="polite"` region right under/beside the readout: e.g., **`about 909 g`** (or `about 1.364 kg` for `>= 1000 g` — using `formatGrams`).
    - Edge case: if `product.pricePaise === 0`, the `Amount` option is disabled with explanatory text (`"Set a price per kg to bill by amount"`).

### 2.2 Per-Product `Last` Chip (Remembers Mode & Value)
Upgrade `sessionStorage` entry (`pos_last_entry_v2` with backward-safe parsing of integer `pos_last_qty_v1`):
```ts
type LastEntryDraft =
  | { entryMode: "weight"; value: number } // value = grams or unit count
  | { entryMode: "amount"; value: number }; // value = amountPaise
```
- **When opening a product:** Never auto-fills or auto-adds (`quantity-display` starts empty/`0`, `Add to cart` disabled).
- **Display on chip:** Renders `"Last: 1.5 kg"` / `"Last: 6 piece"` if last confirmed was weight/count, or **`"Last: ₹200"`** if last confirmed was amount mode.
- **Tapping the `Last` chip:** Switches the toggle cleanly to that saved `entryMode` AND fills `value` into the display (so `"Last: ₹200"` switches to `Amount` mode and sets ₹200, computing `"about 909 g"`). Same safe validation guards reject non-integer/corrupt storage data.

---

## 3. Line Semantics, Math, Minimums & DB `CHECK` Constraints

### 3.1 `public.sale_items` Schema Additions
Add one column (preserving strict append-only guarantees):
- `entry_mode text not null default 'weight' check (entry_mode in ('weight', 'amount'))`

Backfill: Existing rows automatically receive `'weight'` cleanly when the column is added with `NOT NULL DEFAULT 'weight'`.

### 3.2 Authoritative Integer Formulas (Zero Floats)
Let `P = unit_price_paise` (integer `>= 0`).

1. **`entry_mode = 'weight'`:**
   - Input is exact integer `Q = quantity` (`1..500000` grams for `kg`, or units for `piece`/`pack`).
   - Exact line total:
     - For `kg`: `L = round(Q * P / 1000)` -> TypeScript integer math: `Math.floor((Q * P + 500) / 1000)`.
     - For `piece`/`pack`: `L = Q * P`.
   - Table `CHECK`: exact equality (`line_total_paise = round((quantity::numeric * unit_price_paise::numeric) / 1000.0)::integer` for `kg`, `line_total_paise = quantity * unit_price_paise` otherwise).

2. **`entry_mode = 'amount'`:**
   - Allowed **only** when `unit = 'kg'` and `unit_price_paise > 0`.
   - Input is exact integer `A = line_total_paise` (`1..100000000` paise, entered in rupees/paise).
   - Server & client derive `quantity` (grams) rounded to the **nearest integer gram**:
     - SQL: `Q := round((A::numeric * 1000.0) / P::numeric)::integer`
     - TypeScript (exact half-up integer math, matching SQL `round(numeric)`):
       ```ts
       // For A > 0, P > 0: floor((2 * A * 1000 + P) / (2 * P))
       export function deriveGramsFromAmountPaise(amountPaise: number, pricePerKgPaise: number): number {
         return Math.floor((2 * amountPaise * 1000 + pricePerKgPaise) / (2 * pricePerKgPaise));
       }
       ```
     - Example (`P = 22000`, `₹220/kg`; `A = 20000`, `₹200`):
       $\lfloor (2 \cdot 20000 \cdot 1000 + 22000) / 44000 \rfloor = \lfloor 40022000 / 44000 \rfloor = 909\text{ g}$.
       Line total stored in DB: `line_total_paise = 20000` (exact ₹200 entered!).

### 3.3 Minimum Derived Quantity & Too-Small Amounts
- **Minimum derived quantity:** **`1 g`** (`sale_items.quantity > 0` invariant).
- When `A` is small enough that `round(A * 1000 / P) = 0` (i.e., `2 * A * 1000 < P`, meaning `A < ceil(P / 2000)` paise — for example, at `₹400/kg`, `40000 / 2000 = 20` paise, so anything `< ₹0.20` derives `0 g`):
  - **Minimum billable amount for 1 g:** `minAmountPaise = Math.ceil(P / 2000)` (or integer `Math.floor((P + 1999) / 2000)`).
  - **UI (`WeightEntrySheet`):** Displays explicit inline alert/hint (`"Minimum ₹X for 1 g at current price"` or if user enters `< minAmountPaise`), keeps `Add to cart` disabled, and prevents adding a `0 g` line. (Also caps `A` so derived grams never exceed `500,000 g` (`500 kg`), disabling `Add to cart` with `"Maximum 500 kg per item"`.)
  - **Server (`create_sale` & `create_order` & `/api/sales`):** Rejects with SQLSTATE `22023` (`"Amount is too small for at least 1 g at this product price"` -> HTTP `400`).

### 3.4 Database `CHECK` Tolerance & Trigger Verification
For any `entry_mode = 'amount'` line where $Q = \operatorname{round}(1000 A / P)$:
- $|Q - 1000 A / P| \le 0.5\text{ g} \implies |Q \cdot P / 1000 - A| \le P / 2000$ paise.
- Adding `1` paisa for `round(Q * P / 1000)` integer rounding gives the exact table `CHECK` on `public.sale_items`:
```sql
alter table public.sale_items
  add constraint sale_items_entry_mode_unit_check
    check (entry_mode = 'weight' or (unit = 'kg' and unit_price_paise > 0)),
  add constraint sale_items_line_total_integrity_check
    check (
      case
        when entry_mode = 'weight' and unit = 'kg' then
          line_total_paise = round((quantity::numeric * unit_price_paise::numeric) / 1000.0)::integer
        when entry_mode = 'weight' then
          line_total_paise = quantity * unit_price_paise
        else
          line_total_paise > 0
          and abs(
            line_total_paise - round((quantity::numeric * unit_price_paise::numeric) / 1000.0)::integer
          ) <= (ceil(unit_price_paise::numeric / 2000.0)::integer + 1)
      end
    );
```
- **Trigger hardening (`guard_sale_item_integrity`):**
  - While the table `CHECK` bounds tolerated variance (`<= half-gram of price + 1p`) on disk, `guard_sale_item_integrity()` verifies the **exact** forward formula on `INSERT`:
    - Quick checkout (`order_id is null`): for `'amount'`, enforces `new.unit = 'kg'`, `v_product.price_paise > 0`, and `new.quantity = round((new.line_total_paise::numeric * 1000.0) / new.unit_price_paise::numeric)::integer`.
    - Order completion (`order_id is not null`): verifies `new.entry_mode`, `new.quantity`, `new.unit_price_paise`, and `new.line_total_paise` match `public.order_items`!
- **Discounts:** Subtotal remains `sum(sale_items.line_total_paise)`. Existing `sales` checks (`total_paise = subtotal_paise - discount_paise`, `paid_paise + due_paise = total_paise`) apply cleanly after line totals.

---

## 4. End-to-End Impact Across All Flows

| Layer / Screen | Change Required | Preserved Invariants |
|---|---|---|
| **`create_sale` RPC** | Accept per-item `entry_mode` (`'weight' \| 'amount'`, default `'weight'`) & `amount_paise` (when `'amount'`). Never trust client-supplied `quantity` for `'amount'` lines — compute `quantity` from authoritative `products.price_paise` and set `line_total_paise = amount_paise`. Write `entry_mode` to `sale_items`. | `SECURITY INVOKER`, per-store advisory lock, `bill_no`, idempotency, credit checks, append-only ledger |
| **Zod & `/api/sales`** | Extend `saleItemInputSchema` in `lib/sales/validation.ts` as a backward-compatible union/schema supporting `entryMode?: 'weight' \| 'amount'` and `amountPaise`. Forward `entry_mode` & `amount_paise` in `rpcItems`. | Existing `{ productId, quantity }` callers remain valid |
| **Cart (`SellClient`, `CartSheet`)** | Add `entryMode: 'weight' \| 'amount'` & `amountPaise?: number` to `CartItemDraft`. Compute subtotal via shared `computeCartItemLineTotalPaise(item)` so `amount` lines never drift by ±2p. Show `"By amount • ~909 g"` pill in `CartSheet`; clicking Edit re-opens `WeightEntrySheet` in `Amount` mode with prefilled ₹. | Credit + Walk-in guard, Split calculation, discount logic, `Preview bill` parity |
| **Canonical Invoice (`InvoiceTemplate`, `ThankYouClient`, `SaleDetailClient`)** | Pass `entryMode` on `InvoiceLineItem`, `SaleReceiptItem`, `SaleDetailData`. In `InvoiceTemplate`, show `~909 g` + subtle `"By amount"` cue in Qty cell while keeping exact ₹ Amount in Amount column. | Top/bottom candy stripes, currency formatting, A4 / 80 mm / 58 mm print/PDF parity |
| **WhatsApp Bill Text (`buildWhatsAppInvoiceText`)** | For `entryMode === 'amount'`, format line as: **`${name}${variants} ${amount} (about ${qtyLabel} at ${rate})`** — e.g. `Broiler Chicken ₹200 (about 909 g at ₹220/kg)`. For `weight` lines, keep exact current format. | Same text shared across Thank You, Sale Detail, and Copy |
| **Sales Log & CSV Export** | `SalesLogClient` lists sale headers (unchanged). `SaleDetailClient` displays `entryMode` lines. `buildSalesCsv` exports per-sale headers (unchanged; exact ₹ totals match `sales`). | UTF-8 BOM, CSV formula neutralization |
| **Reports (`get_sales_report`, `ReportsClient`)** | `top_items.revenue_paise` remains exact. In `get_sales_report`, add `derived_qty_sum` (or `has_amount_lines`) per top item; `ReportsClient` renders derived-included weight totals clearly as `~54.9 kg (incl. est. by amount)` or `54 kg` when pure weight, plus subtle footnote if any item includes estimated grams. | Zero change to total revenue, payment breakdown, staff totals, or due balances |
| **Customer History (`CustomerDetailClient`)** | Ledger timeline shows sale header totals & links to `/sell/thank-you/[saleId]` (reprint). No change to ledger math. | Recomputed balance audit intact |
| **Repeat Last Order (`getRepeatOrderForSell`, `SellClient`)** | Select `entry_mode, line_total_paise` from `sale_items`. When `entry_mode === 'amount'`: preserve `entryMode: 'amount'`, copy `amountPaise: row.line_total_paise` (repeat customer's ₹ order!), recompute estimated grams at live catalog price, show `"Price changed"` notice if rate changed, or skip with reason if live price is ₹0 / `< minAmountPaise`. | Skips inactive/unit-changed items cleanly |
| **Void (`void_sale`)** | **Unchanged.** Voids sale header and inserts `reversal` ledger entry. `sale_items` stays append-only. | Full ledger/void immutability preserved |

---

## 5. Open Orders Compatibility (`orders` & `order_items`)

Because the codebase already includes `public.orders` and `public.order_items` (`20261225100000_open_orders.sql`), open orders integrate cleanly:
1. **`order_items` schema update:** Add `entry_mode text not null default 'weight' check (entry_mode in ('weight', 'amount'))` + `check (entry_mode = 'weight' or (unit = 'kg' and unit_price_paise > 0))`, plus update `guard_order_items_invariants` to apply the exact same formula/tolerance rules as `sale_items`.
2. **Creating an order (`create_order`, `update_order_items`):** Amount lines copy `entry_mode = 'amount'`, set `planned_quantity` = derived grams (`target weight`, e.g., `909 g`), and set `line_total_paise = amountPaise`.
3. **Butcher entering final weight (`update_order_weights`, `ButcherQueueClient`, `OrderWeightSheet`, `OrderDetailClient`):**
   - For **`entry_mode = 'amount'`** lines, **`line_total_paise` stays permanently fixed at the entered amount** even after `final_quantity` is recorded!
   - `planned_quantity` acts purely as the target weight for the butcher (`Target: ~909 g`), `final_quantity` records the actual weighed pack weight for kitchen/pack transparency, and `compute_order_item_line_total` returns `oi.line_total_paise` unchanged when `entry_mode = 'amount'`.
   - `OrderDetailClient` and `OrderWeightSheet` display `"By ₹200 • Target ~909 g (price fixed)"` so staff know weighing does not change the customer's ₹200 charge.
4. **Completing the order (`complete_open_order` -> `create_sale`):**
   - Copies `entry_mode` from `order_items` into `sale_items` (`quantity` = `coalesce(final_quantity, planned_quantity)` for actual packed weight, or target weight — wait: note in `sale_items`, if `final_quantity` on a fixed-amount line differs slightly from `round(amount * 1000 / price)` by more than half a gram—e.g. butcher gave `930 g` generous cut for ₹200!—then `sale_items.quantity` MUST store the **target derived grams** matching the CHECK tolerance while `sale_items.options.packed_quantity` records the actual `930 g` weigh-out, OR `sale_items` stores `final_quantity` only for `entry_mode = 'weight'`! Specifying `sale_items.quantity = round(amount * 1000 / price)` and `options.actual_weight_g = final_quantity` guarantees the `sale_items` half-gram+1p CHECK invariant **never fails** even on a generous butcher cut!).

---

## 6. UI Layout, Accessibility & Stitch Design List

### 6.1 `WeightEntrySheet` (360×640 Pinned Compliance — F-04)
- **Layout structure at `360×640`:**
  - **Pinned Header (`shrink-0`):** Product 40×40 thumbnail + name + price rate (`+ In cart: ...`), Close (`48×48`), compact mode toggle (`Weight` | `Amount` `SegmentedControl` for `kg` items), and pinned readout box (`₹200` + live `aria-live="polite"` `"about 909 g"` OR weight display + `Clear` + `kg/g`).
  - **Scrollable Middle (`flex-1 min-h-0 overflow-y-auto`):** Horizontal quick-chip strip (`flex-nowrap overflow-x-auto py-1 px-1` so `2px` focus-visible rings are **never clipped**, plus `"Last: ₹200"` / `"Last: 1.5 kg"` chip first), compact 64 px `NumberPad` (`gap-xs`), followed cleanly in DOM & tab order by cutting/packing variant chips.
  - **Pinned Footer (`shrink-0`):** Line total / inline minimum-amount alert + full-width 64 px `Add to cart` button (`min-h-[64px]`).
- **Accessibility:** No color-only state (selected mode/chip uses check icon or `border-2` + text label), `aria-live="polite"` on derived weight and line total, `role="alert"` on invalid/too-small amounts, >= 48 px touch targets throughout (64 px keypad keys & commit CTA).

### 6.2 `ProductEditForm` — `"Quick options"` Section
- Placed cleanly after Variants in `/products/[id]` and `/products/new`:
  - Heading: **`Quick options`** + subtitle (`"Shortcut buttons shown on the billing keypad"`).
  - Switch (`min 48 px` row): **`Use store defaults`** (checked by default).
    - When **ON**: Shows read-only preview pills of the store's defaults (`Weights: 100g, 200g...` + `Amounts: ₹100, ₹200...` for `kg`, or `Counts: 1, 6, 12, 30` for `piece`/`pack`).
    - When **OFF**: Renders custom chip manager(s) matching the product's `unit`:
      - Up to 6 removable pills (each pill has `X` remove button with `aria-label="Remove 500g"` + >= 48 px tap target or accessible delete button).
      - Inline value input + `Add` button enforcing limits (`1–20,000 g` / `₹10–₹10,000` / `1–1,000` count), positive whole numbers, automatic ascending sort, and duplicate rejection (`role="alert"` inline feedback).
      - Quick `"Reset to store defaults"` action button.

### 6.3 `StoreDetailsForm` (`/store`) — `"Default quick options"` Section
- Added cleanly after `Open orders & timings` card:
  - Heading: **`Default quick options`** + helper (`"Used across all products unless overridden per product"`).
  - Sub-sections using reusable `QuickOptionsListEditor` component:
    1. **Quick weights (grams, max 6, 1 g – 20 kg)** — displays formatted chips (`100g`, `250g`, `1 kg`, `2 kg`), add input with numeric `kg`/`g` helper or grams input, remove buttons.
    2. **Quick amounts (rupees, max 6, ₹10 – ₹10,000)** — displays formatted chips (`₹100`, `₹200`, `₹500`), add input (`₹` prefix), remove buttons.
    3. **Quick counts for piece/pack (max 6, 1 – 1,000)** — displays formatted chips (`1`, `6`, `12`, `30`), add input, remove buttons.
  - Note: All inputs have explicit `<label>`s, focus rings, `malayalam-text` compatibility, and inline validation.

### 6.4 Screens & States for Google Stitch Design
Please create/export screens in Stitch for the following views & states before/alongside UI implementation (using `design.md` mobile 360×800 / Airbnb system aesthetic):
1. **`weight_entry_weight_mode`** (`360×640`): `kg` product in `Weight` mode showing `Weight | Amount` segmented control, `"Last: 500g"` + store quick weight chips, 64 px keypad, variants, and pinned `Add to cart`.
2. **`weight_entry_amount_mode`** (`360×640`): `kg` product in `Amount` mode showing `₹200` readout, live `"about 909 g"` helper, quick amount chips (`₹100`, `₹200`, `₹500`), `"Last: ₹200"` chip, keypad, and disabled/error state when amount `< ₹1` / `< 1 g`.
3. **`product_quick_options_inherited`** (`360×800`): Product edit screen with `"Quick options"` section, `"Use store defaults"` ON, showing inherited preview pills (both `edit_price = true` and locked-price manager `edit_price = false` variants).
4. **`product_quick_options_custom`** (`360×800`): Product edit screen with `"Use store defaults"` OFF, showing removable custom weight/amount (or piece count) chips, max-6 state, and inline validation error state.
5. **`store_default_quick_options`** (`360×800`): Store details `"Default quick options"` card showing Default quick weights, Default quick amounts, and Default quick counts editors.
6. **`invoice_and_whatsapp_amount_line`**: Receipt/Thank-You card showing an amount-entered line (`~909 g` / `By amount`, exact `₹200`) alongside a standard weight-entered line.

---

## 7. Migration Plan, Risks & Testing Strategy

### 7.1 Zero-Downtime Local Migration Plan
Single additive + backwards-compatible migration `YYYYMMDDHHMMSS_quick_options_and_entry_mode.sql`:
1. `ALTER TABLE public.stores ADD COLUMN ... quick_weights_g / quick_amounts_paise / quick_counts` with `DEFAULT`s (`[100,200,250,500,1000,2000]`, `[10000,20000,50000]`, `[1,6,12,30]`) + `CHECK` constraints via `public.is_valid_quick_int_list`.
2. `ALTER TABLE public.products ADD COLUMN ... use_store_quick_defaults / quick_weights_g / quick_amounts_paise / quick_counts` + `CHECK` constraints.
3. `ALTER TABLE public.sale_items ADD COLUMN ... entry_mode text NOT NULL DEFAULT 'weight'` (backfills all existing rows cleanly as `'weight'`), verify existing rows satisfy exact weight equality (`DO $$ ... RAISE EXCEPTION` guard if any anomaly exists), then attach `sale_items_entry_mode_unit_check` and `sale_items_line_total_integrity_check`.
4. `ALTER TABLE public.order_items ADD COLUMN ... entry_mode text NOT NULL DEFAULT 'weight'` + constraints; update `compute_order_item_line_total`, `guard_order_items_invariants`, `guard_sale_item_integrity`, `create_sale`, `create_order`, `update_order_items`, `update_order_weights`, `complete_open_order`, `admin_create_store_with_owner`, and `get_sales_report`.
5. Zero existing RPC calls break because `entry_mode` defaults to `'weight'` across both `p_items` JSONB elements and table columns.

### 7.2 Risks & Mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| Existing `sale_items` test/seed rows failing strict CHECK on migration | Migration rollback | `guard_sale_item_integrity()` enforced exact weight math since Phase 1; run pre-constraint `SELECT` verification in migration & test `supabase db reset --local` first |
| Float drift between client `"about 909 g"` and server `round(numeric)` | Off-by-1g mismatch on UI vs receipt | Use identical integer half-up helper (`Math.floor((2 * A * 1000 + P) / (2 * P))`) verified by parity tests against SQL `round(numeric)` |
| Manager without `edit_price` blocked from saving Product Quick Options | Breaks Requirement 1 | Keep `trg_products_price_permission` strictly `OF price_paise, unit` and never send `pricePaise`/`unit` in `PATCH` unless changed/`canEditPrice` |
| Long chip lists / focus ring clipping at `360×640` | Fails F-04 / axe / zoom checks | Cap lists at 6 items, keep vertical padding (`py-1 px-1`) on horizontal scroll containers, enforce `min-h-[64px]` CTA visibility in Playwright E2E |
| Butcher cuts generous weight on fixed-amount open order exceeding CHECK tolerance | Completion `create_sale` fails | Store `round(amount * 1000 / price)` in `sale_items.quantity` and record actual `final_quantity` in `sale_items.options.actual_weight_g` |

### 7.3 TDD & Review Execution Plan (Post-Approval)
1. **Failing tests first:**
   - **pgTAP (`supabase/tests/`):** Store & product quick-option constraints (max 6, positive integers, duplicates/unsorted rejected, limits 20 kg & ₹10–₹10,000), manager-without-`edit_price` allowed to update product quick options, cashier blocked, `sale_items` `CHECK` & trigger accepting `'weight'` exact match, `'amount'` derived grams within tolerance, rejecting `'amount'` on `piece`/`pack` or `0`-price or `<1 g`, rejecting `'weight'` variance, `create_sale` computing derived grams server-side, `create_order`/`update_order_weights` keeping `'amount'` total fixed.
   - **Vitest (`lib/` & `components/`):** Shared integer math (`deriveGramsFromAmountPaise`, min-amount boundary, `computeCartItemLineTotalPaise`), `QuickOptionsListEditor`, `StoreDetailsForm`, `ProductEditForm` (toggle + disabled `edit_price`), `WeightEntrySheet` (Weight/Amount toggle, derived `"about X g"`, min-amount error, `"Last: ₹200"` mode switching), `CartSheet`, `InvoiceTemplate`, `buildWhatsAppInvoiceText`, `ReportsClient` derived-qty label, `getRepeatOrderForSell` preserving `entryMode`.
   - **Playwright E2E (`e2e/`):** `360×640` `WeightEntrySheet` pinned geometry + keyboard navigation, end-to-end Amount-mode sale (`₹200` on `₹220/kg`) through Thank You, WhatsApp preview text, and Repeat Last Order.
2. Run migration locally (`supabase db reset --local`), `supabase test db`, `supabase db lint --local`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`.
3. Run ECC `database-reviewer`, `security-reviewer`, `a11y-architect`, `react-reviewer`, and `code-reviewer` (reporting immediately if any subagent is unavailable).
4. Capture before & after screenshots at `360×640` and desktop, then stop for owner approval (**local database only**).

---

## 8. Open Decisions for Owner Approval

Please confirm your preference on these 5 design choices before I start implementation:

1. **Product `"Use store defaults"` toggle behavior:** When an owner/manager flips `"Use store defaults"` back **ON**, should we clear the product's custom columns to `NULL` (clean DB invariant `(not use_store_quick_defaults) or (quick_weights_g is null ...)`), or keep the previous custom values saved in the DB disabled so toggling back **OFF** later restores them? *(Recommendation: keep custom columns `NULL` when ON so stale lists never accumulate, or keep them in component draft state until saved.)*
2. **Who can edit store-level default quick options (`stores` table)?** Requirement 1 mentions *"who can edit (people who may manage products, not the price-edit permission)"*. Right now per-product overrides (`products`) are editable by **owners and managers** regardless of `edit_price`, while **store defaults (`stores`)** in `/store` are restricted to **owner** by `stores_update_owner` RLS. Should store-level defaults remain **owner-only** in `/store` (with per-product overrides open to managers), OR should **managers** also be allowed to edit store-level quick defaults via a dedicated RPC?
3. **Keypad decimals in `Amount` mode:** Should the cashier keypad in `Amount` mode accept **whole rupees only** (no `.` decimal button, fastest entry since retail amounts like `₹150` / `₹200` are whole rupees, and configured chips are `₹10`–`₹10,000` whole rupees) OR allow decimal paise (e.g. `₹150.50`)? *(Minimum 1 g guard still protects against sub-gram amounts in both cases.)*
4. **Minimum amount floor in `Amount` mode UI:** At `₹220/kg`, mathematically `1 g` is `₹0.11` (`11` paise). Should the UI allow any positive amount down to the 1 g floor (`>= ₹1` or `ceil(price/2000)` paise), or enforce a practical shop floor like **`>= ₹1`** (or `>= ₹5`) while DB enforces `>= ceil(price/2000)` (`1 g` minimum)?
5. **Empty override array (`[]`) vs requiring `>= 1` value:** If a user turns `"Use store defaults"` OFF for a product, should saving an **empty list (`[]`)** be allowed (intentionally hiding quick chips on that product so cashiers must type on the keypad), or should an overridden list require **at least 1** chip (`1..6`)?

