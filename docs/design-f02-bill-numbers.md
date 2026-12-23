# Design Specification — `F-02`: Sequential Per-Store Bill Numbers

- **Status:** Approved with owner decisions — ready for local implementation
- **Branch:** `ui-audit-2026-12-23`
- **Problem:** Bill numbers across the app currently use `sale.id.slice(0, 6).toUpperCase()` (a 6-character random UUID prefix such as `#A3F90C`), which is not sequential, is hard to read aloud or match over phone/WhatsApp, and shows no chronological order per shop.

## Approved Owner Decisions
1. **Display format:** `B-000123` (`formatBillNumber(billNo)` — `B-` prefix + 6-digit zero-padded integer, expanding naturally above `999999`), with raw `integer` `bill_no` stored in `public.sales`.
2. **Counter lifecycle:** Continuous monotonic counter per store (`1, 2, 3, ...`, no annual April 1 reset).
3. **Prefix configuration:** Fixed `B-` prefix for now (no store settings toggle in Batch 3).
4. **Customer history timeline:** Display formatted bill numbers on credit sales and void reversals in customer account history (`Bill B-000123 • Sale ₹760...` and `Bill B-000123 • Void reversal ₹760`).

---

## 1. Schema Design

### Isolated Counter Table (`public.store_bill_counters`)
- `public.stores` has `stores_update_owner` RLS (owner-only updates). Storing the bill counter on `stores` would force cashier checkouts to cross an owner-settings boundary and contend with store/WhatsApp configuration saves.
- Therefore, keep a dedicated 1-row-per-store counter table:
  ```sql
  create table public.store_bill_counters (
    store_id uuid primary key references public.stores(id) on delete restrict,
    last_bill_no integer not null default 0 check (last_bill_no >= 0),
    updated_at timestamptz not null default now()
  );

  alter table public.store_bill_counters enable row level security;
  revoke all on public.store_bill_counters from public, anon, authenticated;
  ```
- **Least privilege:** `public`, `anon`, and `authenticated` hold zero grants and zero RLS policies on `public.store_bill_counters`. Only `postgres` / `service_role` and the `BEFORE INSERT` trigger on `public.sales` mutate it.

### Columns & Constraints on `public.sales`
- Add `bill_no integer` (nullable only inside the migration transaction prior to backfill completion):
  - Backfill sets every row per store to `1..N`.
  - Enforce inside the same migration transaction after backfill:
    ```sql
    alter table public.sales alter column bill_no set not null;
    alter table public.sales add constraint sales_bill_no_positive_check check (bill_no > 0);
    alter table public.sales add constraint sales_store_bill_no_unique unique (store_id, bill_no);
    ```
- `(store_id, bill_no)` unique constraint enforces per-store uniqueness at the storage engine level and indexes chronological bill lookups/sorts.

---

## 2. Hardened `SECURITY DEFINER` Trigger & Client-Supplied `bill_no` Handling

### Trigger definition (`public.assign_sale_bill_no()`)
```sql
create or replace function public.assign_sale_bill_no()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.bill_no is not null then
    raise exception 'bill_no is server-assigned and cannot be supplied by clients'
      using errcode = '42501';
  end if;

  insert into public.store_bill_counters (store_id, last_bill_no, updated_at)
  values (new.store_id, 1, pg_catalog.now())
  on conflict (store_id) do update
    set last_bill_no = public.store_bill_counters.last_bill_no + 1,
        updated_at = pg_catalog.now()
  returning last_bill_no into new.bill_no;

  return new;
end;
$$;

revoke all on function public.assign_sale_bill_no() from public, anon, authenticated;

create trigger trg_sales_assign_bill_no
  before insert on public.sales
  for each row
  execute function public.assign_sale_bill_no();
```

### Hardening Checklist
1. **`SET search_path = ''` + fully qualified identifiers:** Prevents object-shadowing attacks across schemas (`public.store_bill_counters`, `pg_catalog.now()`).
2. **`REVOKE ALL ... FROM public, anon, authenticated`:** No PostgREST client can invoke `assign_sale_bill_no()` directly via RPC. Postgres executes it exclusively as a `BEFORE INSERT` trigger after `sales_insert_store` RLS (`WITH CHECK`) passes.
3. **Reject client-supplied `bill_no` (`42501`) instead of silently overwriting:**
   - Why reject rather than overwrite? `create_sale()` never specifies `bill_no` in `INSERT INTO public.sales (...)`, so legitimate checkouts always enter the trigger with `new.bill_no IS NULL`. A non-null `new.bill_no` on `INSERT` can only originate from a direct PostgREST `INSERT` or a bugged client attempting to forge a bill number. Rejecting with `42501` (`insufficient_privilege`) makes tampering immediately observable in logs/tests rather than masking bad client payloads, while legitimate inserts leaving `bill_no` `NULL` still work atomically.
   - At the HTTP layer, [`POST /api/sales`](file:///home/irfan/develop/POS_APP/app/api/sales/route.ts) passes only validated fields into `create_sale`, so any client-sent `billNo` in JSON is also ignored/rejected cleanly.

---

## 3. Assignment Inside `create_sale`, Lock Placement, and Sale Latency Impact

[`create_sale`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220120500_create_sale_idempotency_and_hardening.sql) remains `SECURITY INVOKER` so all native RLS checks on `sales`, `sale_items`, `ledger_entries`, `customers`, `products`, and `categories` stay active.

### Execution Order & Late Lock Placement
Locks are placed **as late as possible**—only after all read-only validation succeeds:

1. **Auth context check** (`current_store_id()`, `current_staff_id()`).
2. **Pre-lock fast-path idempotency check (no lock):**
   - Query `public.sales WHERE store_id = v_store_id AND idempotency_key = p_idempotency_key`. Non-racing network retries return the saved sale and `bill_no` immediately without locking.
3. **Full input validation & authoritative item/price calculation (no lock):**
   - Validate `p_payment_mode`, `discount` permission, active customer check (`public.customers`), `1..200` items, product/category active state, integer paise line totals, subtotal, discount, paid, and due bounds.
   - Invalid requests fail in microseconds with zero lock acquisition and zero counter impact.
4. **Acquire per-store lock RIGHT before database writes:**
   ```sql
   perform pg_catalog.pg_advisory_xact_lock(
     pg_catalog.hashtextextended(v_store_id::text, 20260201)
   );
   ```
5. **Post-lock idempotency re-check (`READ COMMITTED` safe):**
   - Immediately re-query `public.sales WHERE store_id = v_store_id AND idempotency_key = p_idempotency_key`.
   - If two flaky-network retries raced simultaneously with the same `idempotency_key`, the second request blocks on step 4 until the first commits, then Postgres `READ COMMITTED` refreshes its statement snapshot on step 5 and returns the committed `sale_id` and `bill_no` cleanly—never double-billing and never bumping the counter a second time.
6. **Atomic write block:**
   - `INSERT INTO public.sales (...)` (leaves `bill_no` omitted/`NULL` -> `trg_sales_assign_bill_no` atomically increments `public.store_bill_counters` for `v_store_id` and assigns `new.bill_no`).
   - `INSERT INTO public.sale_items (...)`
   - Conditional `INSERT INTO public.ledger_entries (...)` if `v_due_paise > 0`.
7. **Transaction `COMMIT`** releases both the counter row lock and per-store advisory lock.

### Expected Effect on Sale Time & Throughput
- **Why this avoids deadlocks:** Every write transaction acquires the single per-store advisory key first, then touches `store_bill_counters` for `v_store_id`, then `sales` / `sale_items` / `ledger_entries`—one uniform lock hierarchy with zero lock cycles.
- **Cross-store isolation:** Different `store_id` values hash to independent 64-bit advisory keys and lock separate `store_bill_counters` rows, so **Store A and Store B incur zero waiting on each other**.
- **Single-store sale latency impact:** Validation and catalog lookups run lock-free; the lock covers only 3–4 single-statement writes (`~1–3 ms` local Postgres, `~5–10 ms` pooled remote Postgres). Even with 2–3 cashiers hitting "Complete sale" simultaneously in one shop, queueing adds only a few milliseconds per concurrent checkout and remains imperceptible vs. `0.36s` total sale completion time.

---

## 4. Temporary Migration-Only Append-Only Exception & Immutability Proof

### Problem with Runtime Append-Only Guards
Currently [`guard_sales_append_only_and_void`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220100611_sales_and_ledger.sql#L286-L315) blocks:
- All `DELETE`s on `public.sales`.
- All `UPDATE`s on already-voided rows (`old.voided_at is not null`).
- Any `UPDATE` that modifies non-void columns.

Therefore, existing active and voided rows cannot be backfilled unless a strictly temporary exception runs during the migration itself.

### Migration-Transaction-Only Mechanism (Zero Runtime Bypass Left Behind)
All steps run inside **one migration transaction (`BEGIN; ... COMMIT;`)**:
1. Add nullable `bill_no integer` on `public.sales` and create `public.store_bill_counters`.
2. Snapshot `pre_count` and a pre-backfill MD5 checksum across every existing column of `public.sales` ordered by `id` into an `ON COMMIT DROP` temporary table `_f02_sales_audit`.
3. **Migration-only trigger body:** Temporarily replace `public.guard_sales_append_only_and_void()` inside the transaction to allow `UPDATE` **only** when:
   - `current_user in ('postgres', 'supabase_admin')` and `session_user in ('postgres', 'supabase_admin')`, AND
   - `old.bill_no is null and new.bill_no is not null and new.bill_no > 0`, AND
   - **Every other column** (`id`, `store_id`, `staff_id`, `customer_id`, `payment_mode`, `subtotal_paise`, `discount_paise`, `total_paise`, `paid_paise`, `due_paise`, `voided_at`, `voided_by`, `void_reason`, `created_at`, `idempotency_key`) satisfies `IS NOT DISTINCT FROM` its `old.*` value.
   - `DELETE` and any other mutation remain blocked even mid-migration.
4. **Backfill `bill_no` deterministically (`created_at ASC, id ASC` per store)** and seed `public.store_bill_counters` with `max(bill_no)` (`0` if store has no sales).
5. **Lock constraints & immediately overwrite trigger BEFORE `COMMIT`:**
   - `alter table public.sales alter column bill_no set not null;`
   - `alter table public.sales add constraint sales_bill_no_positive_check check (bill_no > 0);`
   - `alter table public.sales add constraint sales_store_bill_no_unique unique (store_id, bill_no);`
   - **Replace `public.guard_sales_append_only_and_void()` again with the permanent strict function**, removing the migration exception completely and adding `or new.bill_no is distinct from old.bill_no` to the immutable check. No GUC setting (`current_setting(...)`) exists at runtime, and `old.bill_no` is never `NULL` anyway.
6. **In-migration checksum assertion (`DO` block before `COMMIT`):**
   - Compare `count(*)`, zero `NULL` `bill_no`, contiguous `1..N` per store, counter parity (`store_bill_counters.last_bill_no = max(bill_no)`), and byte-for-byte MD5 equality against `_f02_sales_audit`. Any mismatch aborts the entire migration.

### Post-Migration Immutability Proof Test
In [`supabase/tests/06_bill_numbers_test.sql`](file:///home/irfan/develop/POS_APP/supabase/tests/06_bill_numbers_test.sql), pgTAP explicitly runs as **both**:
- `postgres` (`RESET ROLE` / default test connection owner): attempts `UPDATE public.sales SET bill_no = bill_no + 1 WHERE id = ...` on both an active sale and a voided sale -> asserts `throws_ok` (PostgreSQL `BEFORE UPDATE` triggers always enforce against superusers/owners unless explicitly disabled via superuser DDL).
- `service_role` and `authenticated` (store owner attempting `bill_no` edit alone AND attempting to alter `bill_no` inside a void `UPDATE`): both throw `guard_sales_append_only_and_void` exceptions.

---

## 5. Voids & Rollbacks (Gap Policy)

- [`void_sale`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220130000_phase6_reports_and_void.sql) sets `voided_at`, `voided_by`, and `void_reason` only. `bill_no` is immutable and **numbers are never reused**.
- Unlike a PostgreSQL `SEQUENCE`, `store_bill_counters` is transactional: if `create_sale` fails validation or rolls back on an error, the counter increment also rolls back cleanly so failed checkouts leave **no gaps**. Gaps between active bills exist only where a committed bill was later voided (remaining visible with its original `B-000123` number).

---

## 6. Display Surfaces (`B-000123`)

Shared helper `formatBillNumber(billNo: number): string` in [`lib/format.ts`](file:///home/irfan/develop/POS_APP/lib/format.ts) formats positive safe integers as `B-${String(billNo).padStart(6, "0")}` (e.g., `B-000001`, `B-000123`). Replaced `sale.id.slice(0, 6).toUpperCase()` across every surface:

| Surface | Changes |
|---|---|
| `POST /api/sales` & Thank You | Return `billNo` from `create_sale` -> API response; `getSaleReceipt` selects `bill_no`; [`ThankYouClient.tsx`](file:///home/irfan/develop/POS_APP/components/sales/ThankYouClient.tsx) shows `Bill B-000123`. |
| WhatsApp bill | [`buildWhatsAppBillUrl`](file:///home/irfan/develop/POS_APP/lib/sales/validation.ts) uses `Bill B-000123 • Customer`. |
| Sales Log & CSV export | `getSalesLogData` & `getSalesForCsvExport` select `bill_no`; [`SalesLogClient.tsx`](file:///home/irfan/develop/POS_APP/components/reports/SalesLogClient.tsx) shows `B-000123` and matches searches by formatted string (`B-000123`), unpadded digits (`123`), or customer name; CSV exports `B-000123` in `"Bill #"`. |
| Sale Detail & Void sheet | `getSaleDetailData` selects `bill_no`; [`app/reports/sales/[id]/page.tsx`](file:///home/irfan/develop/POS_APP/app/reports/sales/[id]/page.tsx) displays `Bill B-000123`; [`VoidSaleSheet.tsx`](file:///home/irfan/develop/POS_APP/components/reports/VoidSaleSheet.tsx) displays `Void bill B-000123`. |
| Customer History | `getCustomerDetail` in [`lib/customers/queries.ts`](file:///home/irfan/develop/POS_APP/lib/customers/queries.ts) selects `bill_no` on the disambiguated `sales!ledger_entries_store_sale_fkey` relation; [`CustomerDetailClient.tsx`](file:///home/irfan/develop/POS_APP/components/customers/CustomerDetailClient.tsx) prefixes credit sale debits (`Bill B-000123 • Sale ₹...`) and void reversals (`Bill B-000123 • Void reversal ₹...`). |
| Reports summary | Aggregate metrics (`totalBills`, `voidedBills`, per-staff counts) require no schema change and link into `/reports/sales`. |

---

## 7. Test Suite & Parallel Multi-Connection Concurrency Script

### pgTAP (`supabase/tests/06_bill_numbers_test.sql`)
- Multi-store backfill ordering (`created_at ASC, id ASC`) across active & voided sales, counter seeding, and MD5 column checksum invariance.
- `bill_no` immutability under **`postgres` (`reset role`)**, **`service_role`**, and **`authenticated`** (both standalone `UPDATE` and void+tamper `UPDATE`).
- Void preserves `bill_no`; next sale increments continuously without reuse.
- `assign_sale_bill_no` rejects client-supplied `bill_no` (`42501`); direct PostgREST `store_bill_counters` access denied (`42501`).
- Sequential & duplicate-key idempotency (`bill_no` preserved, counter unchanged); rolled-back `create_sale` leaves counter unchanged; cross-store isolation preserved.

### Multi-Connection Concurrency Script (`scripts/test-bill-no-concurrency.mjs`)
- Guards strictly against non-local URLs (`127.0.0.1` / `localhost` only) and `CI`/`VERCEL`.
- Opens parallel authenticated PostgREST/Postgres connections across **several staff in Store A** (owner + manager + cashier) AND **Store B** simultaneously (`Promise.all`), including a storm of concurrent duplicate requests sharing the **same `idempotency_key`**.
- Asserts:
  1. Zero HTTP 5xx, zero unique violations (`23505`), zero deadlocks (`40P01`).
  2. Store A assigned strictly contiguous gapless numbers `(startA + 1) .. (startA + countA)` in valid monotonic progression per store.
  3. Store B independently assigned contiguous numbers `(startB + 1) .. (startB + countB)` without interference.
  4. All concurrent retries with the same `idempotency_key` returned identical `sale.id` and `billNo`, advancing the counter once.

### Vitest & Playwright E2E
- Unit tests (`lib/format.test.ts`, `lib/sales/validation.test.ts`, `app/api/sales/route.test.ts`, `SalesLogClient.test.tsx`, `ThankYouClient.test.tsx`, `CustomerDetailClient.test.tsx`, `app/api/reports/export/route.test.ts`).
- E2E on `:3100`: make 2 sales (`B-000001`, `B-000002`), void `B-000001`, make 3rd sale (`B-000003`), verify Customer Detail credit/void history shows `Bill B-000001` / `Bill B-000002`.

---

## 8. Production Rollout & Rollback Runbook

> **Never apply to production without explicit owner approval.** Rehearse locally first.

### Phase A — Backup & Local Rehearsal (Safe, Local Only)
1. **Manual production backup (before any touch):**
   ```bash
   pg_dump "$PROD_DIRECT_DB_URL" --format=custom --no-owner --no-privileges \
     --file="backups/prod-pre-f02-$(date +%Y%m%d-%H%M).dump"
   pg_restore --list "backups/prod-pre-f02-*.dump" | head
   ```
   Verify backup file is non-empty and recent Supabase snapshot/PITR is healthy.
2. **Restore into local PostgreSQL (`127.0.0.1` only) & rehearse:**
   - Start clean local DB (`supabase db reset --local`), load anonymized/local production-shaped snapshot (multi-store, active & voided sales, existing ledger entries), compute pre-migration checksums, apply the `F-02` migration SQL, run `supabase test db --local`, `supabase db lint --local`, `psql ... -f scripts/f02-post-migration-checks.sql`, and `node scripts/test-bill-no-concurrency.mjs`, and verify UI screens on `http://localhost:3100`.
3. **Approval gate:** Present migration SQL, checksum verification output, test results, and ECC `database-reviewer` + `security-reviewer` reports to owner and wait for explicit approval.

### Backward Compatibility & Deploy Order (Migration First, Then App)
- **Mandatory deploy order:** **1) Apply database migration first -> 2) Verify `scripts/f02-post-migration-checks.sql` -> 3) Deploy updated Next.js app second.**
- **Why old production app code keeps working safely between steps 1 and 3:**
  - `public.create_sale(uuid, text, integer, integer, jsonb, uuid)` keeps its exact 6-parameter signature and existing column names (`sale_id`, `subtotal_paise`, `discount_paise`, `total_paise`, `paid_paise`, `due_paise`, `created_at`, `customer_balance_paise`), adding `bill_no` in the `RETURNS TABLE` set. PostgREST / `.rpc("create_sale", ...)` JSON serialization simply includes an extra `bill_no` field that the previous TypeScript build ignores, while `trg_sales_assign_bill_no` (`BEFORE INSERT`) populates `bill_no` automatically on every new sale.
  - Existing `SELECT` queries on `public.sales` that omit `bill_no` continue returning the exact columns they request without errors.
  - Conversely, deploying the **new app before the migration** would break receipt/sales/customer queries expecting `sales.bill_no` — hence migration **must** always run first.
  - Verified explicitly by pgTAP tests 17 and 18 in [`supabase/tests/06_bill_numbers_test.sql`](file:///home/irfan/develop/POS_APP/supabase/tests/06_bill_numbers_test.sql).

### Phase B — Production Maintenance Window (Shop Closed Only)
1. Confirm shop is closed and verify zero active checkout transactions:
   ```sql
   select pid, state, query_start, left(query, 80)
     from pg_stat_activity
    where datname = current_database()
      and state <> 'idle'
      and query ilike '%create_sale%';
   ```
   The migration also sets `set local lock_timeout = '5s';` and `set local statement_timeout = '60s';` right after `begin;` so it fails fast instead of queueing behind any unexpected open transaction or checkout write.
2. Record pre-migration production checksum & row count from `public.sales`.
3. Apply the single migration (`supabase db push` or `psql "$PROD_DIRECT_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20261223131500_sequential_bill_numbers.sql`).
4. **Post-migration read-only verification (`scripts/f02-post-migration-checks.sql`):**
   - Run the read-only verification script:
     ```bash
     psql "$PROD_DIRECT_DB_URL" -v ON_ERROR_STOP=1 -f scripts/f02-post-migration-checks.sql
     ```
   - Confirm all 6 checks return `PASS` (`sales_row_count`, `no_null_or_non_positive_bill_no`, `unique_bill_no_per_store`, `store_counters_equal_max_bill_no`, `constraints_and_triggers_present`, `strict_guard_function_in_place`).
   - Confirm pre/post non-`bill_no` MD5 checksum matches if pre-snapshot was taken.
5. Deploy updated Next.js build displaying `B-000123`, then run one live owner verification sale (verify Sales Log, Thank You, Sale Detail, and Customer Detail).

### Import & Disaster Recovery (DR) Restore Caveat
- **Caveat:** `trg_sales_assign_bill_no` (`BEFORE INSERT ON public.sales`) rejects any row with a pre-supplied `bill_no` (`SQLSTATE 42501: bill_no is server-assigned and cannot be supplied by clients`), and `trg_sales_force_created_at` overwrites `created_at := now()` on normal `INSERT`. Therefore, replaying plain SQL `INSERT` statements or running `pg_restore` into an already-migrated live table with triggers enabled **will reject historical rows or reassign new `bill_no`/`created_at` values**.
- **Required DR restore procedure:**
  1. **Schema + data clean restore (recommended):** Restore `pg_dump --format=custom` into an **empty/fresh database** (`pg_restore --clean --if-exists --no-owner --no-privileges`) so `pg_restore` loads table rows *before* creating `trg_sales_assign_bill_no`, `trg_sales_force_created_at`, and `trg_sales_append_only_and_void`.
  2. **Data-only restore into an existing schema:** Use `pg_restore --data-only --disable-triggers --no-owner --no-privileges` (or run offline with `SET session_replication_role = replica;` only for that maintenance session, returning immediately to `SET session_replication_role = origin;` afterwards) so historical `bill_no` and `created_at` load verbatim, and keep `store_bill_counters` synchronized.
  3. **Mandatory post-restore verification:** Re-enable/confirm triggers (`tgenabled = 'O'`) and run `scripts/f02-post-migration-checks.sql` before opening traffic, ensuring `store_bill_counters.last_bill_no = coalesce(max(bill_no), 0)` for every store.

### Phase C — Forward Rollback Plan
- **Rollback option 1 (Immediate pre-launch abort):** If a defect is found right after migration before real customer bills are printed/sent, restore from the pre-F-02 `pg_dump` backup (`backups/prod-pre-f02-*.dump`) during the same closed-shop window following the DR procedure above.
- **Rollback option 2 (Forward compatibility rollback migration if live bills were already issued):** Never drop committed `bill_no` values once printed or sent on WhatsApp. Apply a forward SQL migration that:
  1. Drops `trg_sales_assign_bill_no` (or leaves `bill_no` populated for future audits while setting `bill_no` default/nullable via scoped trigger adjustment) and restores the previous 8-column `create_sale(...)` return shape so an older Next.js Vercel deployment can serve traffic immediately while preserving every already-issued bill number in `public.sales.bill_no`.
  2. Rolls back the Vercel frontend deployment to the prior release cleanly.

See [`docs/release-runbook.md`](file:///home/irfan/develop/POS_APP/docs/release-runbook.md) for the complete branch-level release runbook separating `[agent]` and `[owner]` responsibilities.
