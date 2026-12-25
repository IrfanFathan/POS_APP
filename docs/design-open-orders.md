# Design Specification — Open Orders for Butchering Workflow

- **Status:** Draft for Owner Approval (design only — no migrations or code written yet)
- **Scope:** Multi-order open-ticket workflow for chicken shops where customers are billed/queued first, meat is cut/dressed (`new` -> `preparing` -> `ready`), final weight is entered, and payment is completed afterwards (`completed`), while keeping quick checkout for instant items unchanged.
- **References:** [`agent.md`](file:///home/irfan/develop/POS_APP/agent.md), [`instruction.md`](file:///home/irfan/develop/POS_APP/instruction.md), [`design.md`](file:///home/irfan/develop/POS_APP/design.md), [`plan.md`](file:///home/irfan/develop/POS_APP/plan.md), [`docs/design-f02-bill-numbers.md`](file:///home/irfan/develop/POS_APP/docs/design-f02-bill-numbers.md), [`20261220100611_sales_and_ledger.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220100611_sales_and_ledger.sql), [`20261220130000_phase6_reports_and_void.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220130000_phase6_reports_and_void.sql), [`20261223131500_sequential_bill_numbers.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261223131500_sequential_bill_numbers.sql).

---

## 1. Data Model & Sale Completion Path

### Architectural Principle
`public.sales`, `public.sale_items`, and `public.ledger_entries` remain **strictly append-only** financial records. Open orders live in separate mutable tables (`public.orders` and `public.order_items`) plus an append-only audit log (`public.order_events`). An order becomes a `sales` row **only at completion** (`ready` -> `completed`), inside one atomic PostgreSQL transaction.

### Entity Relationship Overview
```
public.stores (1) ──< public.orders (N) ──< public.order_items (M)
                           │                       │
                           │ (1:N append-only)     └── snapshot price & pricing_basis
                           ▼
                    public.order_events
                           │
                           │ (on completion ONLY: idempotency_key = orders.id)
                           ▼
                    public.sales ──> public.sale_items + public.ledger_entries
```

### New Tables

#### `public.orders`
| Column | Type & Constraints | Purpose |
|---|---|---|
| `id` | `uuid primary key default gen_random_uuid()` | Order ID; also passed as `idempotency_key` to `create_sale` at completion |
| `store_id` | `uuid not null references public.stores(id) on delete restrict` | Tenant boundary |
| `token_no` | `integer not null check (token_no > 0)` | Server-assigned daily token (`1, 2, 3...`), immutable |
| `token_date` | `date not null` | Store-local calendar date when created, immutable |
| `status` | `text not null default 'new' check (status in ('new','preparing','ready','completed','cancelled'))` | Order lifecycle state |
| `version` | `integer not null default 1 check (version >= 1)` | Optimistic concurrency lock counter |
| `customer_id` | `uuid` | Nullable (`Walk-in`), composite FK `(store_id, customer_id) -> customers(store_id, id)` |
| `created_by` | `uuid not null` | Composite FK `(store_id, created_by) -> staff(store_id, id)` |
| `prepared_by` | `uuid` | Nullable, composite FK `(store_id, prepared_by) -> staff(store_id, id)` |
| `completed_by` | `uuid` | Nullable, composite FK `(store_id, completed_by) -> staff(store_id, id)` |
| `cancelled_by` | `uuid` | Nullable, composite FK `(store_id, cancelled_by) -> staff(store_id, id)` |
| `sale_id` | `uuid` | Nullable, set only when `completed`; composite FK `(store_id, sale_id) -> sales(store_id, id)` |
| `subtotal_paise` | `integer not null default 0 check (subtotal_paise >= 0)` | Server-computed sum of `order_items.line_total_paise` |
| `discount_paise` | `integer not null default 0 check (discount_paise >= 0 and discount_paise <= subtotal_paise)` | Planned/applied discount (requires `discount` permission) |
| `total_paise` | `integer not null default 0 check (total_paise = subtotal_paise - discount_paise)` | Server-computed net order total |
| `notes` | `text not null default '' check (char_length(notes) <= 200)` | Cut/packing instructions |
| `cancel_reason` | `text` | Required non-empty (`<= 200` chars) iff `status = 'cancelled'` |
| `is_waste` | `boolean not null default false` | True only if cancelled after prep and meat cannot be resold |
| `preparing_at` | `timestamptz` | Timestamp when prep started |
| `ready_at` | `timestamptz` | Timestamp when marked ready |
| `completed_at` | `timestamptz` | Timestamp when payment completed |
| `cancelled_at` | `timestamptz` | Timestamp when cancelled |
| `idempotency_key` | `uuid` | Client retry key for `create_order` |
| `created_at` | `timestamptz not null default now()` | Forced by `force_created_at_now()` |
| `updated_at` | `timestamptz not null default now()` | Maintained by `set_updated_at()` |

**Key constraints & indexes on `public.orders`:**
- `unique (store_id, id)` (for composite FKs).
- `unique (store_id, token_date, token_no)` (guarantees zero duplicate daily tokens per store).
- `unique (store_id, sale_id) where sale_id is not null` (one sale per order).
- `unique (store_id, idempotency_key) where idempotency_key is not null` (idempotent `create_order`).
- Check constraint ensuring `status = 'completed' <=> (sale_id is not null and completed_at is not null and completed_by is not null)` and `status = 'cancelled' <=> (cancelled_at is not null and cancelled_by is not null and length(btrim(cancel_reason)) > 0)` and `not (is_waste and status <> 'cancelled')`.
- Partial index `orders_store_active_idx on public.orders (store_id, created_at asc) where status in ('new', 'preparing', 'ready')` for fast Sell strip & Butcher Queue queries.
- Reporting index `orders_store_created_idx on public.orders (store_id, created_at desc)`.

#### `public.order_items`
| Column | Type & Constraints | Purpose |
|---|---|---|
| `id` | `uuid primary key default gen_random_uuid()` | Line ID |
| `store_id` | `uuid not null references public.stores(id) on delete restrict` | Tenant boundary |
| `order_id` | `uuid not null` | Composite FK `(store_id, order_id) -> orders(store_id, id) on delete restrict` |
| `product_id` | `uuid not null` | Composite FK `(store_id, product_id) -> products(store_id, id) on delete restrict` |
| `product_name` | `text not null check (length(btrim(product_name)) > 0)` | Snapshot at order time |
| `unit` | `text not null check (unit in ('kg', 'piece', 'pack'))` | Snapshot at order time |
| `unit_price_paise` | `integer not null check (unit_price_paise >= 0)` | Snapshot price from `products.price_paise` at order time |
| `pricing_basis` | `text not null default 'final_weight' check (pricing_basis in ('live_weight', 'final_weight'))` | Snapshot of pricing rule (Section 4) |
| `planned_quantity` | `integer not null check (planned_quantity > 0 and planned_quantity <= 500000)` | Initial grams (`kg`) or units (`piece`/`pack`) |
| `final_quantity` | `integer check (final_quantity is null or (final_quantity > 0 and final_quantity <= 500000))` | Actual weighed grams/units entered before completion |
| `line_total_paise` | `integer not null check (line_total_paise >= 0)` | Server-computed from `unit_price_paise` and billable quantity |
| `options` | `jsonb not null default '{}'::jsonb` | Variants/cut style (`octet_length <= 1024`) |
| `created_at` / `updated_at` | `timestamptz not null default now()` | Server-maintained |

### Completion Path into `create_sale` (Critical Trigger Interaction)
Currently, [`create_sale`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261223131500_sequential_bill_numbers.sql) reads `products.price_paise` directly, and [`guard_sale_item_integrity`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220100611_sales_and_ledger.sql#L194-L234) (`AFTER INSERT ON public.sale_items`) rejects any row where `sale_items.unit_price_paise <> products.price_paise` or `products.is_active = false`.

If a product's price changes (or a product is deactivated) while an order is waiting in the butcher queue, completion **must** use the order's snapshot `unit_price_paise` rather than the newer catalog price.

**Design solution (zero impact on quick checkout):**
1. Add nullable, immutable `order_id uuid` on `public.sales` with composite FK `(store_id, order_id) -> public.orders(store_id, id)` and partial unique index `unique (store_id, order_id) where order_id is not null`.
2. Add `p_order_id uuid default null` to `create_sale(...)` (keeping the existing 6-argument positional signature backward-compatible via default value):
   - **Quick checkout (`p_order_id is null`):** Runs **100% identically** to today — reads live `products.price_paise`, requires `products.is_active` and `categories.is_active`, and `guard_sale_item_integrity` enforces `unit_price_paise = products.price_paise`.
   - **Order completion (`complete_open_order` RPC):** Calls `create_sale(..., p_idempotency_key => v_order.id, p_order_id => v_order.id)` inside the same transaction:
     - `create_sale` validates that the order belongs to `v_store_id`, reads each line's authoritative `unit_price_paise`, `product_name`, `unit`, billable quantity, and `line_total_paise` directly from `public.order_items` (never trusting client prices), and inserts into `public.sales` with `idempotency_key = v_order.id` and `order_id = v_order.id`.
     - `guard_sale_item_integrity()` sees `s.order_id is not null` on the parent `sales` row and validates `new.unit_price_paise`, `new.unit`, and `new.line_total_paise` against `public.order_items` (for that `order_id` and `product_id`) instead of `products.price_paise`.
     - `trg_sales_assign_bill_no` assigns the sequential `bill_no` (`B-000123`).
     - If `due_paise > 0`, `create_sale` writes the `ledger_entries` debit as usual.
     - `complete_open_order` updates `orders` (`status = 'completed'`, `sale_id = v_sale_id`, `completed_by = v_staff_id`, `completed_at = now()`, `version = version + 1`) and appends the `'completed'` row to `order_events`.
3. **Why double-tap / retry creates exactly one sale and one bill number:**
   - `orders.id` is the `idempotency_key` on `public.sales`.
   - `complete_open_order` locks the `orders` row `FOR UPDATE` first, and `create_sale` runs under the per-store advisory lock + `sales_store_idempotency_key_idx` + `sales_store_order_id_unique_idx`. Any retry returns the existing `(sale_id, bill_no)` cleanly without incrementing `store_bill_counters` again.

---

## 2. Statuses, Transitions, Permissions, and `order_events`

### Statuses & Allowed Transitions
| From | Allowed To | Triggered By / Context |
|---|---|---|
| *(none)* | `new` | `create_order`: Customer billed/queued at counter; token `T-N` assigned |
| `new` | `preparing` | `transition_order_status`: Butcher/counter starts cutting & dressing |
| `new` | `ready` | `transition_order_status`: Optional shortcut for pre-packed / quick-cut items *(Open Decision #4)* |
| `preparing` | `ready` | `transition_order_status`: Meat cut & weighed; ready for customer pickup & payment |
| `ready` | `completed` | `complete_open_order`: Payment collected (`cash`/`upi`/`credit`/`split`) -> creates `sales` + `B-000123` |
| `new`, `preparing`, `ready` | `cancelled` | `cancel_open_order`: Reason required (`1..200` chars); waste flag captured if after prep |
| `completed`, `cancelled` | *(none)* | Terminal states — strictly immutable in DB trigger |

*Note:* Backwards status moves (e.g. `ready -> preparing`) are disallowed to keep waiting-time timestamps (`preparing_at`, `ready_at`) and audit history unambiguous. Weight/item edits remain allowed while status is `new`, `preparing`, or `ready` (subject to permissions).

### Permissions (Server-Enforced Toggles)
Add 4 boolean columns to `public.staff` (with `staff_owner_permissions_check` ensuring owners always have all `true`), surfaced in `StaffDetailClient` and `lib/auth/permissions.ts` (`has_permission(text)`):

| Permission Key | DB Column | Default: Owner | Default: Manager | Default: Cashier | Scope |
|---|---|---|---|---|---|
| `create_order` | `can_create_order` | `true` (locked) | `true` | `true` | Create open orders (`new`) & edit items while `new` |
| `mark_order_ready` | `can_mark_ready` | `true` (locked) | `true` | `false` (toggleable) | Transition `new -> preparing`, `preparing -> ready`, `new -> ready` |
| `edit_order_weight` | `can_edit_order_weight` | `true` (locked) | `true` | `true` (toggleable) | Enter/update `final_quantity` (or `planned_quantity` while `new`) |
| `cancel_order` | `can_cancel_order` | `true` (locked) | `true` | `false` (toggleable) | Cancel an open order with reason *(see Open Decision #3 for post-prep rule)* |

*Note:* Existing `can_discount` continues to gate any discount on an order or at completion. Existing `can_edit_price` is never used on orders because order item unit prices always snapshot `products.price_paise`.

### Append-Only `public.order_events` Table
Every state change, creation, item edit, weight adjustment, completion, or cancellation inserts an immutable audit row inside the same transaction:
- Columns: `id`, `store_id`, `order_id`, `staff_id` (who), `event_type` (`created`, `items_updated`, `weight_updated`, `status_changed`, `completed`, `cancelled`), `from_status`, `to_status`, `reason` (`text`, non-null for `cancelled`), `metadata` (`jsonb`, e.g., `{"item_id": "...", "product_name": "...", "old_qty": 1000, "new_qty": 1080, "old_total_paise": 22000, "new_total_paise": 23760}` or `{"sale_id": "...", "bill_no": 123}`), `created_at` (server `now()`).
- Hardening: `REVOKE UPDATE, DELETE ON public.order_events FROM public, anon, authenticated;` + `BEFORE UPDATE OR DELETE` trigger calling `prevent_append_only_mutation()`.

---

## 3. Daily Per-Store Token Numbering (`T-1`, `T-2`...) & F-02 Bill Counter Interaction

### Store Timezone & Isolated Counter Table
1. Add `timezone text not null default 'Asia/Kolkata'` to `public.stores` (validated against `pg_timezone_names` so invalid IANA names are rejected).
2. Create an isolated 1-row-per-store counter table `public.store_token_counters` (mirroring `public.store_bill_counters` from [`docs/design-f02-bill-numbers.md`](file:///home/irfan/develop/POS_APP/docs/design-f02-bill-numbers.md)):
   ```sql
   create table public.store_token_counters (
     store_id uuid primary key references public.stores(id) on delete restrict,
     token_date date not null,
     last_token_no integer not null default 0 check (last_token_no >= 0),
     updated_at timestamptz not null default now()
   );
   alter table public.store_token_counters enable row level security;
   revoke all on public.store_token_counters from public, anon, authenticated;
   ```
3. **Hardened `SECURITY DEFINER` Trigger (`assign_order_token_no()`):**
   - `BEFORE INSERT ON public.orders`, `SET search_path = ''`, `REVOKE ALL FROM public, anon, authenticated`.
   - Rejects any client-supplied `token_no` or `token_date` (`42501`).
   - Resolves `v_today := (pg_catalog.now() at time zone v_timezone)::date` from `public.stores`.
   - Atomically upserts `public.store_token_counters`:
     - Same `token_date` -> `last_token_no + 1`.
     - New `token_date` (midnight crossed in the store's timezone) -> resets `last_token_no := 1` and updates `token_date := v_today`.
   - Assigns `new.token_date := v_today` and `new.token_no := last_token_no`.
4. **Display format:** `formatTokenNumber(tokenNo)` in [`lib/format.ts`](file:///home/irfan/develop/POS_APP/lib/format.ts) renders `T-1`, `T-2`, `T-12` (unpadded, distinct at a glance from 6-digit `B-000123`).

### Concurrency Safety & Interaction with `store_bill_counters` (`F-02`)
- **Separate lock namespaces:** `create_order` acquires `pg_advisory_xact_lock(hashtextextended(v_store_id::text, 20260301))` right before `INSERT INTO public.orders` (plus post-lock idempotency re-check), while `create_sale` uses salt `20260201`. Creating open orders **never blocks** completing sales, and Store A **never blocks** Store B.
- **Transactional rollback safety:** Because `store_token_counters` is transactional (not a Postgres `SEQUENCE`), failed validations or rolled-back `create_order` calls leave no token gaps.
- **Cancelled orders never consume bill numbers:** `store_bill_counters` is touched **only** by `trg_sales_assign_bill_no` (`BEFORE INSERT ON public.sales`). Cancelling an order updates `orders.status = 'cancelled'` and never inserts into `sales`, keeping `B-000123` strictly contiguous across completed sales and quick checkouts.

---

## 4. Weights, Snapshot Prices, and Live-Weight vs Final-Weight Rule

### Snapshot Price & Recalculation
- When an item is added to an order, `order_items.unit_price_paise` snapshots `products.price_paise` at that moment. Subsequent price edits in `/products` write `price_history` and affect **future** orders/sales only.
- `order_items.planned_quantity` records the initial weight (grams) or count (`piece`/`pack`).
- `order_items.final_quantity` starts `null` and is filled in once the butcher finishes cutting/weighing (e.g., `1000` g planned -> `1065` g final).
- Whenever `final_quantity` (or `planned_quantity` while `new`) is saved, the server recalculates `line_total_paise` from the **snapshot** `unit_price_paise` using the exact integer rounding rule in [`computeLineTotalPaise`](file:///home/irfan/develop/POS_APP/lib/format.ts#L103-L123), and updates `orders.subtotal_paise` and `orders.total_paise` in the same transaction.

### Live-Weight vs Final-Weight Price Rule
Chicken shops commonly price birds in one of two ways:
1. **`final_weight` (Dressed/Net Weight Billing):** Customer asks for ~1 kg dressed chicken (`planned_quantity = 1000g`). Butcher cleans/cuts it, weighs the dressed meat (`final_quantity = 1060g`), and the customer pays for the **final dressed weight** (`coalesce(final_quantity, planned_quantity)` * `unit_price_paise`).
2. **`live_weight` (Live-Bird Weight Billing):** Customer chooses a live bird weighed on the scale before dressing (`planned_quantity = 1500g` at the live rate, e.g. `₹150/kg` = `₹225`). After dressing, the packed meat weighs less (`final_quantity = 1050g`), which is recorded for yield transparency and packing verification, **but the customer is billed on `planned_quantity` (live weight)**, not the dressed `final_quantity`.

**Schema & Behavior:**
- Store default: `stores.default_pricing_basis text not null default 'final_weight' check (default_pricing_basis in ('live_weight', 'final_weight'))`.
- Optional per-product override: `products.pricing_basis text check (pricing_basis is null or pricing_basis in ('live_weight', 'final_weight'))`.
- Order item snapshot: `order_items.pricing_basis` snapshots `coalesce(product.pricing_basis, store.default_pricing_basis)` at order creation so mid-order setting edits do not mutate open bills.
- **Billable quantity formula (shared in SQL & TypeScript):**
  ```text
  if pricing_basis == 'live_weight':
    billable_quantity = planned_quantity   -- final_quantity recorded for pack/yield info only
  else: # 'final_weight'
    billable_quantity = coalesce(final_quantity, planned_quantity)
  ```
- At completion, `sale_items.quantity` stores `billable_quantity` (so `sale_items.line_total_paise = computeLineTotalPaise(billable_quantity, unit_price_paise, unit)` always holds), while `sale_items.options` optionally carries `planned_quantity`, `final_quantity`, and `pricing_basis` for receipt display (`"1.5 kg live -> 1.05 kg dressed"`).
- **Owner confirmation needed:** Which default (`stores.default_pricing_basis` + per-product override, or strictly per-product / strictly per-store) and initial value (`final_weight` vs `live_weight`) you prefer *(Open Decision #1)*.

---

## 5. Payment Pending vs Credit, and Advance Payments Analysis

### Payment Pending vs Credit
- **Payment Pending** is an **open order state** (`status in ('new', 'preparing', 'ready')`). No sale exists yet, no bill number is issued, and **zero rows are written to `ledger_entries`**.
- **Credit** is a **sale payment mode** selected **at completion** (`ready -> completed`).
  - Cash / UPI -> `paid_paise = total_paise`, `due_paise = 0`, no ledger entry.
  - Credit -> requires an active `customer_id` (Walk-in blocked with inline error + disabled `Complete Sale`), `paid_paise = 0`, `due_paise = total_paise`, creates `ledger_entries (entry_type = 'debit')`.
  - Split -> `due_paise = total_paise - paid_paise`; if `due_paise > 0`, requires an active `customer_id` and creates a `debit` entry.
- An order may initially be created for a `Walk-in` customer and have a customer picked (or `+ New customer` created inline) right before completion if they ask for Credit.

### Advance Payments (Out of Scope Now — Design Options & Risks)
1. **Option A — `advance_paid_paise` column on `orders`:**
   - *Pros:* Works even for Walk-in customers; simple field on `orders`.
   - *Cons / Risks:* Cash enters the drawer before a `sales` row exists, breaking daily cash totals in `Reports`; cancelling an order requires a separate cash/UPI refund ledger/audit trail; easy to miscount if an order rolls past midnight.
2. **Option B — Customer ledger credit via `record_customer_payment` prior to completion:**
   - *Pros:* Uses existing append-only `ledger_entries (entry_type = 'payment')`; cash drawer matches daily payment reports.
   - *Cons / Risks:* Cannot support Walk-in customers without forcing customer registration; mixes genuine old-debt payments with temporary order deposits; if cancelled, staff must manually handle customer credit balance.
3. **Option C — Dedicated `order_payments` append-only table (`advance` / `refund`):**
   - *Pros:* Full accounting clarity for Walk-in advances, partial prepayments, and cancellation refunds.
   - *Cons / Risks:* Doubles payment UI complexity (payment mode at order creation + settlement/refund at completion), complicates daily shift reconciliation across two tables (`sales` + `order_payments`).
- **Recommendation:** Keep advances out of scope in v1 so `sales` + `ledger_entries` remain the single source of truth for money movement.

---

## 6. Concurrency & Post-Preparation Cancellation

### 6.1 Two Staff Editing the Same Order (Optimistic Locking)
- `orders.version` starts at `1` and increments (`version = version + 1`) on every update (`items`, `final_quantity`, `customer_id`, `notes`, `status`).
- Every mutation RPC accepts `p_expected_version integer`, acquires `SELECT ... FROM public.orders WHERE store_id = v_store_id AND id = p_order_id FOR UPDATE`, and verifies `v_order.version = p_expected_version`.
- On mismatch, PostgreSQL raises SQLSTATE `40001` (`'Someone changed this order. Reload to see the latest details.'`).
- The API route maps `40001` to **HTTP `409 Conflict`** (`code: "ORDER_VERSION_CONFLICT"`), and the UI shows a plain-language alert (`"Someone changed this order. Tap Reload to see the latest items and weights."`) with a `Reload` button (`RefreshCw` icon).

### 6.2 Two Staff Completing the Same Order
- Both requests call `POST /api/orders/[id]/complete` -> `complete_open_order(p_order_id, p_expected_version, ...)`.
- Staff A acquires `FOR UPDATE` on `orders`, completes `create_sale(..., p_idempotency_key => v_order.id, p_order_id => v_order.id)`, sets `orders.status = 'completed'`, `orders.sale_id = v_sale_id`, increments `version`, and commits.
- Staff B unblocks on `FOR UPDATE` and sees `status = 'completed'`:
  - **Same client retry** (matching `complete_request_id` or idempotent replay): returns existing `{ saleId, billNo }` with HTTP `200` so flaky mobile networks succeed smoothly.
  - **Different staff / concurrent tap** (new `complete_request_id` or stale `version`): returns HTTP `409 Conflict` (`"Order T-12 was already completed (Bill B-000123)."`) with a direct `View Receipt` action linking to `/sell/thank-you/[saleId]`.
- In all cases, `sales_store_idempotency_key_idx` + `sales_store_order_id_unique_idx` guarantee **at most 1 sale and 1 bill number**.

### 6.3 Cancellation After Preparation
- **Permission:** Cancelling while `new` requires `can_cancel_order`. Cancelling after preparation started (`preparing` or `ready`) requires `owner`/`manager` (or `can_cancel_order` + `can_void` — *Open Decision #3*).
- **Reason:** Mandatory preset or custom reason (`1..200` chars, e.g., `"Customer left"`, `"Wrong cut"`, `"Quality issue"`, `"Duplicate token"`), persisted in `orders.cancel_reason` and `order_events.reason`.
- **Waste tracking (`is_waste`):**
  - If `old.status = 'new'`, `is_waste` is forced `false` (no chicken cut yet).
  - If `old.status in ('preparing', 'ready')`, the Cancel dialog presents a Switch `"Count cut meat as waste?"` defaulted **ON** (`is_waste = true`), allowing staff to toggle OFF only if the pack can be resold intact.
  - Recorded on `orders.is_waste` and `order_events.metadata` (alongside the order's `total_paise` at cancellation time) for Reports visibility without touching `sales`.

---

## 7. RLS, Permissions, Store Isolation & Append-Only Compliance

### Security & Tenant Isolation Matrix
| Table | `SELECT` | `INSERT` | `UPDATE` | `DELETE` | Triggers / Guards |
|---|---|---|---|---|---|
| `store_token_counters` | None (`0` grants) | None | None | None | Mutated solely by `SECURITY DEFINER` `assign_order_token_no()` |
| `orders` | `store_id = current_store_id()` | `store_id = current_store_id()` and `created_by = current_staff_id()` and `has_permission('create_order')` | `store_id = current_store_id()` and `old.status not in ('completed','cancelled')` | Revoked | `guard_orders_invariants()` enforces immutable `store_id`/`token_no`/`token_date`/`created_by`/`created_at`, valid status transitions, permission checks, and terminal immutability |
| `order_items` | `store_id = current_store_id()` | Parent `order` in store & non-terminal | Parent `order` in store & non-terminal | Only when parent `order.status = 'new'` (or via `update_order_items` RPC while `new`/`preparing`) | `guard_order_items_invariants()` snapshots/locks `unit_price_paise`, `unit`, `pricing_basis`, recomputes `line_total_paise`, blocks changes on `completed`/`cancelled` |
| `order_events` | `store_id = current_store_id()` | `store_id = current_store_id()` and `staff_id = current_staff_id()` | Revoked | Revoked | `prevent_append_only_mutation()` + `force_created_at_now()` |
| `sales` | Unchanged | Unchanged (+ optional `order_id`) | Void-only unchanged | Revoked | `guard_sales_append_only_and_void()` adds `new.order_id is distinct from old.order_id` to immutable fields |
| `sale_items` | Unchanged | Unchanged | Revoked | Revoked | `guard_sale_item_integrity()` checks `products.price_paise` when `sales.order_id is null`, or `order_items.unit_price_paise` when `sales.order_id is not null` |
| `ledger_entries` | Unchanged | Unchanged | Revoked | Revoked | Unchanged |

All RPCs (`create_order`, `update_order_items`, `update_order_weights`, `transition_order_status`, `complete_open_order`, `cancel_open_order`, `get_orders_report`) use `SECURITY INVOKER` + `set search_path = ''`, keeping native RLS active at all times.

---

## 8. UI Plan (Matching `design.md`) & Stitch Screen List

All components follow [`design.md`](file:///home/irfan/develop/POS_APP/design.md): `360x800` mobile-first, `48px` minimum touch targets (`64px` for keypad, `Complete Sale`, `Add to cart`), `env(safe-area-inset-bottom)`, `90dvh` bottom sheets, `Inter` + `Noto Sans Malayalam` (`line-height: 1.5`), `en-IN` tabular rupees/grams, `aria-live="polite"` on totals/timers, and zero color-only indicators.

### Waiting Time Visual Rules (Icon + Text + Color, Configurable Store Thresholds)
Add `order_warn_minutes integer not null default 10` (`1..120`) and `order_urgent_minutes integer not null default 20` (`warn < urgent <= 240`) on `public.stores` (editable by Owner in `/store`).

| Elapsed Wait Time | Surface & Text Token | Icon (`aria-hidden="true"`) | Visible Text Label | Screen Reader (`aria-label`) |
|---|---|---|---|---|
| `< warn_minutes` (`0–9m`) | `bg-surface-container` + `text-on-surface` | `Clock` | `4m` | `Waiting 4 minutes` |
| `warn..urgent-1` (`10–19m`) | `bg-accent-container` (`#FFEDE4`) + `text-on-accent-container` (`#502400`) | `AlertTriangle` | `14m • Slow` | `Waiting 14 minutes, Slow` |
| `>= urgent_minutes` (`20m+`) | `bg-danger-container` (`#FFDAD6`) + `text-on-danger-container` (`#410003`) | `AlertCircle` | `24m • Urgent` | `Waiting 24 minutes, Urgent` |

*Compliance with `design.md`:* Orange `#F57C00` is never used as text or thin icon on white; warm alerts always use `accent-container` + `on-accent-container`.

### Button Color Roles for Open Order Actions
- **Red (`#B71C1C` primary):** `New Order`, `Start Preparing`, `Save as Order` (or `+ Add item`)
- **Green (`#2E7D32` success):** `Mark Ready`, `Save Weights`, `Complete & Pay` / `Complete Sale`
- **Outlined Green (`#2E7D32` border on `surface`):** `Send Ready on WhatsApp` (and `Send bill on WhatsApp`)
- **Neutral Outlined (`outline`):** `Edit Weights`, `Reload`, `Queue`, `Pending`
- **Outlined Danger:** `Cancel Order` (opens confirmation dialog)
- **Filled Danger (`#C62828`):** Only `Confirm Cancel` inside the final confirmation `Dialog`

### Screens & Surfaces
1. **Orders Strip on `/sell` (Quick Checkout Unchanged):**
   - Sits compactly above the category chips on `/sell` only when open orders feature is active (collapsible / single horizontal row of `48px`-tall token chips).
   - Shows active count + horizontal token pills (`T-12 • Ready`, `T-14 • 14m Slow`, `T-15 • 22m Urgent`), plus two 48px navigation pills: **`Queue (N)`** (`/orders/queue`) and **`Pay (M)`** (`/orders/pending`).
   - **Quick Checkout untouched:** Tapping product tiles -> `WeightEntrySheet` -> `CartBar` -> `CartSheet` -> `Complete Sale` remains the exact same 5-tap flow for eggs/packed items.
   - Inside `CartSheet`, an additional secondary button/mode **`Save as Order (Pay Later)`** lets staff send the current cart straight to the butcher queue as a new token without re-entering items!
2. **New Order Confirmation Sheet / Banner:**
   - Displays huge `T-12` (`display-lg`), customer name (`Walk-in` or customer), item count, estimated total, and two 48px+ actions: `Back to Sell` (red) and `View Order` (outlined).
3. **Order Detail (`/orders/[id]`):**
   - Header: Token `T-12`, status pill (with icon), waiting badge, customer link/picker (`+ Change customer` while open), order notes.
   - Line items list: Malayalam-safe product name, variant chips, snapshot rate (`₹220/kg`), `Planned` qty, `Final` qty button (`Tap to weigh` -> reuses `NumberPad` / `WeightEntrySheet` sheet with `kg`/`g` toggle and `64px` keys), `live_weight` vs `final_weight` helper note (`"Billed on live weight 1.5 kg"` when applicable), and `aria-live="polite"` total.
   - Action bar pinned safely above `BottomNav`: status-appropriate primary action (`Start Preparing` / `Mark Ready` / `Complete & Pay`), `Send Ready on WhatsApp` (when `ready` & customer has phone), `Cancel Order` (outlined danger).
   - Activity history (`order_events`) timeline below items.
4. **Butcher Queue / Kitchen View (`/orders/queue`):**
   - Accessible from Sell strip (and optional top shortcut for staff with `mark_order_ready` / `edit_order_weight`).
   - Filter chips with check icon: `All Active (6)`, `New (2)`, `Preparing (3)`, `Ready (1)`.
   - Auto-refreshes every 10s (pauses when sheet open, plus `Refresh` button and offline `ErrorRetry` banner).
   - High-contrast kitchen cards: huge `T-12` + waiting badge (icon + text + color), item breakdown with cut variants (`Skinless`, `Curry cut`) and planned weights, 48px+ `Start Preparing`, `Enter Weight`, and green `Mark Ready` buttons.
5. **Payment Pending List (`/orders/pending`):**
   - Segmented tabs (`Ready to Pay` / `In Prep` / `Today's History`) + search by token (`12` or `T-12`) or customer name/phone.
   - Cards show `T-12`, customer name, waiting badge, final weight status (`"Final weights entered"` vs `"Using planned weight"`), total (`₹480`), and green **`Collect Payment`** button -> opens payment completion sheet (`Cash` / `UPI` / `Credit` / `Split`, discount if allowed, customer picker if Credit/Split) -> redirects to existing `/sell/thank-you/[saleId]`.
6. **"Order Ready" WhatsApp Message:**
   - Add `whatsapp_ready_template text not null default ''` (`<= 500` chars) on `public.stores`, editable with live preview in `/more/whatsapp`.
   - Default template: `"Hi {customer}, your order {token} at {store} is ready! Total: {total}. Please collect at the counter."`
   - Button opens `https://wa.me/91<phone>?text=...` (same link mechanism as existing WhatsApp bill/reminder). Disabled with `"Add customer phone to send on WhatsApp"` when Walk-in or missing phone.

### Screens & States for Stitch Design
Use the standard `design.md` Stitch prompt header (`"Mobile-first POS app for a chicken shop in Kerala. Phone 360x800. Material 3, high contrast, large touch targets. Primary #B71C1C, accent #F57C00, background #FFF8F5, font Inter, radius 16px, rupee currency. Bottom nav: Sell, Customers, Products, Reports, More."`):

1. **`sell_with_orders_strip`**: Default (3 active tokens including 1 slow & 1 urgent), empty strip (0 open orders -> compact `+ New Order` / `Queue` bar), loading skeleton.
2. **`cart_sheet_save_order`**: Cart with items showing both `Complete Sale` (green) and `Save as Order` (red/outlined), Walk-in vs selected customer, order note field.
3. **`order_token_created_sheet`**: Confirmation sheet showing `Token T-12`, item summary, `Back to Sell` and `View Order`.
4. **`butcher_queue`**: Active queue (`New`, `Preparing`, `Ready` filter chips), kitchen cards with Malayalam names, cut variants, `Slow`/`Urgent` wait badges (icon+text+color), empty queue state, network error with `Retry`.
5. **`order_detail`**: Open order (`preparing`/`ready`), line items with planned vs final weight badges, `live_weight` indicator, optimistic-lock conflict alert (`"Someone changed this order"` + `Reload`), Cancel dialog (`Confirm Cancel` + waste toggle).
6. **`payment_pending_list`**: `Ready to Pay` tab, search bar, order cards with `Collect Payment`, empty pending state, permission-denied state.
7. **`order_collect_payment_sheet`**: Payment mode selector (`Cash`/`UPI`/`Credit`/`Split`), customer picker enforcement for Credit, `Complete Sale` (`64px` green button).

---

## 9. Reports Integration

- **Zero contamination of sales totals:** `get_sales_report`, `/reports/sales`, CSV export, and `customer_balances` continue querying `public.sales` (`voided_at is null`) and `public.ledger_entries` only. Open and cancelled orders **never** count as sales or revenue.
- **New `get_orders_report(p_start_at, p_end_at, p_staff_id)` RPC** (gated by `has_permission('view_reports')`, 367-day cap matching `get_sales_report`):
  - **Daily / Range Order Counts:**
    - `total_orders` (all orders created in range)
    - `completed_orders` (became sales)
    - `cancelled_orders` (split into `cancelled_before_prep` vs `cancelled_after_prep`, plus `waste_orders_count` and `waste_estimated_paise` where `is_waste = true`)
    - `open_orders_now` (current active `new` + `preparing` + `ready` snapshot)
  - **Average Waiting Time:**
    - `avg_prep_minutes`: `round(avg(extract(epoch from (ready_at - created_at)) / 60.0))` across orders in range where `ready_at is not null`
    - `avg_total_minutes`: `round(avg(extract(epoch from (completed_at - created_at)) / 60.0))` across completed orders in range
    - `urgent_exceeded_count`: count of orders whose wait (`coalesce(ready_at, now()) - created_at`) exceeded `stores.order_urgent_minutes`
  - **UI on `/reports`:** New `"Orders & Wait Time"` section below payment modes (with `StatCard`s for `Total orders`, `Avg wait time`, `Completed`, `Cancelled (Waste)`), plus a link to `/reports/orders` (searchable order log showing tokens `T-12`, linked `B-000123`, cancelled reasons with strikethrough, and wait durations).

---

## 10. Tests, Risks, Migration & Release Plan, and Open Decisions

### Test Plan
1. **pgTAP (`supabase/tests/07_open_orders_test.sql`):**
   - Multi-tenant RLS isolation across Owner / Manager / Cashier / deactivated staff.
   - Permission gates (`can_create_order`, `can_mark_ready`, `can_edit_order_weight`, `can_cancel_order`, `can_discount`) and immutability of `completed`/`cancelled` rows and `order_events`.
   - Daily token numbering: `store_token_counters` zero direct grants, client `token_no` rejected (`42501`), midnight rollover in store timezone resets to `T-1` on next `token_date`.
   - Snapshot pricing: changing `products.price_paise` or deactivating product after order creation still completes using `order_items.unit_price_paise` without triggering `guard_sale_item_integrity` errors.
   - `final_weight` vs `live_weight` recalculation accuracy.
   - Optimistic locking (`version` mismatch -> `40001`), double-completion idempotency (`1` sale, `1` `bill_no`, `1` ledger debit), cancelled order leaves `store_bill_counters` untouched.
   - Regression: existing quick checkout `create_sale(...)` (6-arg call) unchanged.
2. **Concurrency Script (`scripts/test-order-concurrency.mjs`, local-only):**
   - Parallel `create_order` burst across 2 stores -> gapless `T-1..T-N` per store.
   - Parallel `complete_open_order` race on the same order -> 1 success (`200`/`201`) + `N-1` `409` conflicts, exactly 1 `sales` row and 1 `bill_no`.
3. **Vitest Unit & Component Tests:**
   - `formatTokenNumber`, `computeOrderItemBillableQty`, `buildWhatsAppOrderReadyUrl`, waiting-threshold classification (`normal` / `slow` / `urgent`), API route `409` & permission tests, UI component tests (Malayalam names, `aria-live`, button color roles).
4. **Playwright E2E (`e2e/open-orders.spec.ts`):**
   - Full lifecycle: create order -> Butcher Queue `Start Preparing` -> enter final weight -> `Mark Ready` -> Payment Pending `Collect Payment` -> verify `/sell/thank-you/[id]` shows `B-000123` and Reports increments order count & average wait time.
   - Quick checkout regression check (5-tap flow unchanged).
   - `360x640` sheet layout, `200%` zoom, and `@axe-core/playwright` (`0` violations).

### Risks & Mitigations
| Risk | Impact | Mitigation |
|---|---|---|
| `guard_sale_item_integrity` rejects snapshot price at completion after a mid-day rate change | Orders cannot be completed | Scope trigger bypass strictly to `sales.order_id is not null` validated against `public.order_items` inside the completion transaction |
| Two staff overwrite each other's final weight or double-bill an order | Wrong bill or double charge | `orders.version` optimistic lock (`409` + Reload), `FOR UPDATE` row lock, and `idempotency_key = order.id` on `sales` |
| Token & Bill locks contend under rush-hour traffic | Slow counter checkouts | Separate advisory lock salts (`20260301` vs `20260201`) and separate counter tables; quick checkout never touches order locks |
| Midnight reset off-by-5.5h if DB uses UTC `current_date` | Tokens reset at 5:30 AM IST | Explicitly compute `(now() at time zone stores.timezone)::date` inside `assign_order_token_no()` |
| Open/cancelled orders accidentally summed in revenue | Inflated daily sales | Keep `orders` separate from `sales`; all existing report/balance queries stay exclusively on `sales` + `ledger_entries` |
| Butcher Queue misses updates or drains battery | Stale kitchen screen | Lightweight 10s polling (only while tab visible & no sheet open) + manual `Refresh` + clear offline `ErrorRetry` |

### Migration & Release Plan (Local First, Never Auto-Apply to Production)
1. **Owner sign-off** on Open Decisions below + Stitch designs.
2. **Migration Phase:** Single transactional migration (with `lock_timeout = '5s'`, `statement_timeout = '60s'`):
   - Alter `stores` (`timezone`, `default_pricing_basis`, `order_warn_minutes`, `order_urgent_minutes`, `whatsapp_ready_template`), `staff` (4 permission columns + constraints), `products` (`pricing_basis`), `sales` (nullable `order_id` + `guard_sales_append_only_and_void` + `guard_sale_item_integrity` update).
   - Create `store_token_counters`, `orders`, `order_items`, `order_events`, indexes, RLS policies, triggers, and RPCs.
3. **Local verification:** `supabase db reset --local`, `supabase test db --local`, `supabase db lint --local`, `scripts/test-order-concurrency.mjs`, Vitest, `tsc`, ESLint, `next build`, Playwright E2E on `:3100`.
4. **Backward-compatible deploy order:** Backup production (`pg_dump`) -> closed-shop maintenance window -> apply DB migration first (6-arg `create_sale` & existing `sales` callers keep working seamlessly) -> run read-only post-migration verification SQL -> deploy Next.js app second -> owner live smoke test.
5. **Rollback:** Pre-launch abort via `pg_dump` restore; post-launch forward rollback by reverting Vercel app deployment (existing quick-checkout routes remain unaffected).

---

## 11. Open Decisions for Your Approval

Please confirm your preferences on these 7 items before I write any migrations or code:

1. **Live-weight vs Final-weight default (`[I will tell you which]`):**
   - Should the shop have a **store-level default** (`stores.default_pricing_basis`) with an optional **per-product override** (`products.pricing_basis`), or strictly one or the other?
   - And which should be the initial default for new stores/products: **`final_weight`** (dressed meat weight) or **`live_weight`** (pre-dress bird weight)?
2. **Permission toggles & roles:**
   - Approve adding `can_create_order`, `can_mark_ready`, `can_edit_order_weight`, and `can_cancel_order` on `staff` while keeping the existing 3 roles (`owner`, `manager`, `cashier`)?
   - Confirm default toggles for `cashier` (proposed: `can_create_order = true`, `can_edit_order_weight = true`, `can_mark_ready = false`, `can_cancel_order = false` — all toggleable by Owner).
3. **Cancellation after preparation (`preparing` / `ready`):**
   - Should cancelling an order *after* preparation started require `owner`/`manager` (or `can_void`), or is `can_cancel_order` sufficient?
   - Should `is_waste` default to `true` (with a toggle for resellable packs) when cancelling from `preparing`/`ready`?
4. **Status transition shortcuts:**
   - Allow `new -> ready` (for already dressed/packed items), or strictly enforce `new -> preparing -> ready -> completed`?
5. **Waiting time thresholds & timezone:**
   - Confirm defaults: amber (`Slow`) at **10 min**, red (`Urgent`) at **20 min** (configurable by Owner in `/store`), and store timezone default **`Asia/Kolkata`** (IST).
6. **WhatsApp "Order Ready" method:**
   - Confirm using the existing link-based `https://wa.me/91...` flow (with editable template in `/more/whatsapp`), matching Thank You bills and customer reminders.
7. **Sell screen UX:**
   - Confirm adding the compact `Open Orders` strip above category chips on `/sell` and a `Save as Order` option inside `CartSheet` so Quick Checkout stays untouched.

