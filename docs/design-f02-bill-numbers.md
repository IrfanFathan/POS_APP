# Design Specification — `F-02`: Sequential Per-Store Bill Numbers

- **Status:** Design only (no migration or code written yet; awaiting owner approval)
- **Branch:** `ui-audit-2026-12-23`
- **Problem:** Bill numbers across the app currently use `sale.id.slice(0, 6).toUpperCase()` (a 6-character random UUID prefix such as `#A3F90C`), which is not sequential, is hard to read aloud or match over phone/WhatsApp, and shows no chronological order per shop.

---

## 1. Schema Design

### Why NOT reuse `public.stores` for the mutable counter?
- `public.stores` has `stores_update_owner` RLS (only `owner` can `UPDATE` store settings; `cashier` and `manager` cannot). Storing a counter on `public.stores` would force checkout transactions by cashiers to touch `stores` (requiring elevated privileges across an unrelated settings table) and create lock contention with store/WhatsApp setting saves.
- Instead, keep the mutable counter isolated in its own 1-row-per-store table.

### New table: `public.store_bill_counters`
```sql
create table public.store_bill_counters (
  store_id uuid primary key references public.stores(id) on delete restrict,
  last_bill_no integer not null default 0 check (last_bill_no >= 0),
  updated_at timestamptz not null default now()
);

alter table public.store_bill_counters enable row level security;
revoke all on public.store_bill_counters from public, anon, authenticated;
```
- **Least privilege:** `authenticated` and `anon` have **zero** table grants and **zero** RLS policies on `public.store_bill_counters`. Staff can never read, reset, or pre-bump the counter via PostgREST or Supabase SDK. Only `service_role` / `postgres` and the internal `BEFORE INSERT` trigger on `public.sales` write to it.

### Columns & constraints on `public.sales`
- Add `bill_no integer` (nullable only during the backfill step inside the single migration transaction; supports up to `2,147,483,647` bills per store and stays safely within JS `Number.isSafeInteger`).
- After the backfill step completes cleanly, alter and constrain inside the same migration transaction:
  - `alter table public.sales alter column bill_no set not null;`
  - `alter table public.sales add constraint sales_bill_no_positive_check check (bill_no > 0);`
  - `alter table public.sales add constraint sales_store_bill_no_unique unique (store_id, bill_no);`
- `sales_store_bill_no_unique` backs per-store uniqueness and indexes `(store_id, bill_no)` for fast bill lookups/sorting.

---

## 2. Assignment Inside `create_sale`, Concurrency Safety, and Idempotency

Currently [`create_sale`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220120500_create_sale_idempotency_and_hardening.sql) runs with `SECURITY INVOKER` so every insert/read on `sales`, `sale_items`, `ledger_entries`, `customers`, `products`, and `categories` obeys native RLS. We preserve `SECURITY INVOKER` on `create_sale` and combine three mechanisms:

1. **Pre-validation before any lock:**
   - Fast-path check `SELECT ... FROM public.sales WHERE store_id = v_store_id AND idempotency_key = p_idempotency_key` returns immediately (no lock taken) on non-racing retries.
   - All validation (active staff, payment mode, discount permission, active customer, `1..200` valid active items, totals/due rules) completes before any counter lock or insert, so invalid inputs never touch the counter.
2. **Per-store serialization + post-lock idempotency re-check (`create_sale`):**
   - If two concurrent requests arrive at the same millisecond for the **same `store_id`** (especially two simultaneous retries with the **same `p_idempotency_key`**), acquire a transaction-scoped advisory lock keyed exclusively on `store_id`:
     ```sql
     perform pg_advisory_xact_lock(hashtextextended(v_store_id::text, 20260201));
     ```
   - Immediately **re-query** `public.sales WHERE store_id = v_store_id AND idempotency_key = p_idempotency_key`. Under Postgres `READ COMMITTED`, if a racing request committed while this transaction waited for the advisory lock, the re-query sees the committed row and returns the existing `sale_id` and `bill_no` without inserting or bumping the counter.
   - **Cross-store parallelism:** Store A and Store B hash to separate `store_id` keys, so checkouts in different stores run in parallel without blocking each other.
3. **Trigger-enforced counter allocation (`BEFORE INSERT` on `public.sales`):**
   - A private trigger function `public.assign_sale_bill_no()` (`SECURITY DEFINER`, `set search_path = ''`, `REVOKE EXECUTE FROM public, anon, authenticated`) fires on `BEFORE INSERT ON public.sales`:
     - Always overwrites any client-supplied `new.bill_no` (cannot be forged via direct table `INSERT` if someone bypasses `create_sale`):
       ```sql
       insert into public.store_bill_counters (store_id, last_bill_no, updated_at)
       values (new.store_id, 1, now())
       on conflict (store_id) do update
         set last_bill_no = public.store_bill_counters.last_bill_no + 1,
             updated_at = now()
       returning last_bill_no into new.bill_no;
       ```
     - No callable `RPC` function for incrementing counters exists on `public` or `private` for `authenticated` callers.
4. **Updated `create_sale` return shape:**
   - Return `bill_no integer` alongside `sale_id`, `subtotal_paise`, `discount_paise`, `total_paise`, `paid_paise`, `due_paise`, `created_at`, and `customer_balance_paise`.
   - `POST /api/sales` passes `billNo` in `{ sale: { ..., billNo } }` while UI routes read `billNo` cleanly.

---

## 3. Voids

- [`void_sale`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220130000_phase6_reports_and_void.sql) sets `voided_at`, `voided_by`, and `void_reason` only; **`sales.bill_no` is never modified or cleared**.
- `guard_sales_append_only_and_void()` explicitly rejects any `UPDATE` where `new.bill_no is distinct from old.bill_no`.
- Voided bills remain visible in the Sales Log (with strikethrough and `Voided` badge), Sale Detail, Customer History, and CSV export (`VOIDED`) with their original bill number. **Numbers are never reused.**

---

## 4. Backfill of Existing Sales & Append-Only Trigger Proof

### Trigger interaction
- Currently [`guard_sales_append_only_and_void`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261220100611_sales_and_ledger.sql#L286-L315) rejects:
  1. All `DELETE` operations on `public.sales`.
  2. Any `UPDATE` on an already-voided row (`old.voided_at is not null`).
  3. Any `UPDATE` on an active row that changes columns other than setting `voided_at`, `voided_by`, and `void_reason`.
- That blocks backfilling `bill_no` on both active and previously voided rows unless a temporary migration-only transition is used.

### Migration-only scoped transition (zero runtime bypass)
Inside a single transaction (`BEGIN; ... COMMIT;`) in the migration:
1. Add nullable `bill_no integer` to `public.sales` and create `public.store_bill_counters`.
2. **Pre-backfill checksum snapshot:** Store an MD5 aggregate over every existing column of `public.sales` ordered by `id`:
   ```sql
   md5(coalesce(string_agg(
     concat_ws('|', id, store_id, staff_id, coalesce(customer_id::text, ''), payment_mode,
       subtotal_paise, discount_paise, total_paise, paid_paise, due_paise,
       coalesce(voided_at::text, ''), coalesce(voided_by::text, ''), coalesce(void_reason, ''),
       created_at::text, coalesce(idempotency_key::text, '')),
     E'\n' order by id
   ), ''))
   ```
   Also record `count(*)` before backfill.
3. **Replace trigger temporarily (migration-scoped only):** Update `guard_sales_append_only_and_void()` inside the transaction to allow `UPDATE` **only** when transitioning `old.bill_no is null` to `new.bill_no > 0` by `current_user in ('postgres', 'supabase_admin')` while requiring **all other columns (including `voided_at`, `voided_by`, `void_reason`, amounts, `created_at`, `customer_id`, `staff_id`) to be identical (`not distinct from`)**. Wait: no GUC like `set app.allow_backfill = true` is exposed at runtime, and `DELETE` remains blocked even during step 4.
4. **Deterministic backfill (`created_at`, `id` order per store):**
   ```sql
   with numbered as (
     select
       id,
       row_number() over (
         partition by store_id
         order by created_at asc, id asc
       )::integer as seq_no
     from public.sales
   )
   update public.sales s
      set bill_no = n.seq_no
     from numbered n
    where s.id = n.id;
   ```
   Seed `public.store_bill_counters`:
   ```sql
   insert into public.store_bill_counters (store_id, last_bill_no)
   select st.id, coalesce(max(s.bill_no), 0)
     from public.stores st
     left join public.sales s on s.store_id = st.id
    group by st.id
   on conflict (store_id) do update
     set last_bill_no = excluded.last_bill_no,
         updated_at = now();
   ```
5. **Lock down constraints & restore strict permanent trigger (still inside same transaction):**
   - `alter table public.sales alter column bill_no set not null;`
   - `alter table public.sales add constraint sales_bill_no_positive_check check (bill_no > 0);`
   - `alter table public.sales add constraint sales_store_bill_no_unique unique (store_id, bill_no);`
   - Immediately `create or replace function public.guard_sales_append_only_and_void()` removing the temporary `old.bill_no is null` clause completely and adding `or new.bill_no is distinct from old.bill_no` to the immutable check.
6. **In-migration proof `DO` block:**
   - Assert `count(*) = pre_count`.
   - Assert post-backfill MD5 checksum over all existing columns matches the pre-backfill checksum **byte-for-byte** (raises exception and rolls back entire migration if anything else changed).
   - Assert every store's backfilled `bill_no` starts at `1` and matches `max(bill_no) = count(*)` with zero gaps and matches `store_bill_counters.last_bill_no`.

Because steps 2–6 execute in one atomic migration transaction and step 5 removes the backfill branch before `COMMIT`, **no runtime role (`anon`, `authenticated`, or `service_role`) can ever use the backfill path or update `bill_no`.**

---

## 5. Display Format & Every UI/Export Call Site

### Shared formatter (`lib/format.ts`)
- Add one shared pure formatter `formatBillNumber(billNo: number, options?)` (placeholder final format pending Decision #1 below; proposed default `B-000123`, e.g. zero-padded to 6 digits). Keep raw `billNo: number` on API/query types alongside `billNumber: string` (or formatted at read/render).
- Remove `sale.id.slice(0, 6).toUpperCase()` generation across queries; retain `sale.id` strictly as the internal route UUID.

### All display and query locations
| Surface | Current implementation | Planned change |
|---|---|---|
| **Thank You screen** | [`getSaleReceipt`](file:///home/irfan/develop/POS_APP/lib/sales/queries.ts#L283) sets `shortId`; [`ThankYouClient.tsx`](file:///home/irfan/develop/POS_APP/components/sales/ThankYouClient.tsx#L66) renders `Bill #{receipt.shortId}` | Select `bill_no` on `sales`; display `Bill {billNumber}` |
| **WhatsApp bill** | [`buildWhatsAppBillUrl`](file:///home/irfan/develop/POS_APP/lib/sales/validation.ts#L108) uses `Bill #${input.billShortId}` | Pass formatted `billNumber` (`Bill B-000123 • Customer`); keep compatible with `F-14` custom WhatsApp templates in Batch 4 |
| **Sales Log & search** | [`getSalesLogData`](file:///home/irfan/develop/POS_APP/lib/reports/queries.ts#L142); [`SalesLogClient.tsx`](file:///home/irfan/develop/POS_APP/components/reports/SalesLogClient.tsx#L72) filters `shortId` & shows `#{sale.shortId}` | Select `bill_no`; display formatted `billNumber`; match search against formatted string, unpadded digits (e.g. `123` matches `B-000123`), and `customerName` |
| **Sale Detail & Void sheet** | [`getSaleDetailData`](file:///home/irfan/develop/POS_APP/lib/reports/queries.ts#L467); [`app/reports/sales/[id]/page.tsx`](file:///home/irfan/develop/POS_APP/app/reports/sales/[id]/page.tsx#L66) title `Bill #{shortId}`; [`VoidSaleSheet.tsx`](file:///home/irfan/develop/POS_APP/components/reports/VoidSaleSheet.tsx#L177) `Void bill #{shortId}` | Select `bill_no`; show formatted `billNumber` in header title and `VoidSaleSheet` title |
| **CSV Export** | [`getSalesForCsvExport`](file:///home/irfan/develop/POS_APP/lib/reports/queries.ts#L348); [`buildSalesCsv`](file:///home/irfan/develop/POS_APP/lib/reports/validation.ts#L230) `"Bill #"` column | Export formatted `billNumber` (wrapped in `escapeCsvCell`) in `"Bill #"` column |
| **Reports screen** | [`ReportsClient.tsx`](file:///home/irfan/develop/POS_APP/components/reports/ReportsClient.tsx) shows aggregate totals & staff `billsCount` | No per-bill numbers displayed on aggregate summary cards; links through to `/reports/sales` |
| **Customer History** | [`getCustomerDetail`](file:///home/irfan/develop/POS_APP/lib/customers/queries.ts#L234) selects `sales!ledger_entries_store_sale_fkey(total_paise, paid_paise, due_paise, voided_at)`; [`CustomerDetailClient.tsx`](file:///home/irfan/develop/POS_APP/components/customers/CustomerDetailClient.tsx#L351-L364) renders `"Sale ₹X..."` / `"Void reversal ₹X"` without bill # | Add `bill_no` to `getCustomerDetail`'s `sales` select and show the bill number (e.g. `Bill B-000123 • Sale ₹760...`) on sale debit and void reversal timeline entries |

---

## 6. Failed or Rolled-Back Sales (Gap Policy)

- Unlike Postgres `SEQUENCE` (`nextval()`), which does not roll back on transaction abort and leaves gaps after any validation or insert error, `public.store_bill_counters` is an ordinary transactional table.
- Because `assign_sale_bill_no()` updates `store_bill_counters` **inside the same SQL transaction** as `INSERT INTO public.sales` (and only *after* pre-validation passes), any failed validation, item/integrity trigger error, foreign-key violation, or rolled-back checkout **also rolls back the counter increment**.
- A subsequent sale that waits behind a rolled-back transaction sees the rolled-back `last_bill_no` and receives the exact next number with **zero gaps from failed sales**.
- Gaps between *active* bills occur only when a completed sale is explicitly **voided**, which intentionally keeps its original bill number and never reuses it.

---

## 7. Test Plan (Written First, Verified Red -> Green)

### Database pgTAP tests (`supabase/tests/06_bill_numbers_test.sql` + existing suites)
1. **Backfill on existing multi-store data:** Seed 2 stores with active and voided sales (`created_at` ordered, including identical timestamps broken by `id`); verify contiguous `1..N` per store, voided bills retain sequential slots, `store_bill_counters.last_bill_no = N`, `bill_no IS NOT NULL`, and pre/post column checksums match identically.
2. **Parallel sales in same store:** Run concurrent `create_sale` invocations (verified both in Vitest/Node async `Promise.all` against local Postgres and serial SQL sequence checks); assert distinct contiguous `(store_id, bill_no)` values with zero `23505` errors.
3. **Two stores in parallel:** Create sales concurrently across Store A and Store B; verify each store counts independently (`A: 1, 2, ...` and `B: 1, 2, ...`) with zero lock deadlock or cross-store leakage.
4. **Idempotent retry with same key:**
   - Sequential retry with same `p_idempotency_key` returns exact same `sale_id` and `bill_no`; `store_bill_counters.last_bill_no` does not increase.
   - Concurrent duplicate retry (`Promise.all` with identical `p_idempotency_key`) returns the same `sale_id` and `bill_no` for both calls cleanly, incrementing counter once.
5. **Rollback does not consume numbers:** Force a `create_sale` error (e.g., invalid product or insufficient permission); assert `store_bill_counters.last_bill_no` does not advance.
6. **Void immutability:** Void a bill via `void_sale`; assert `bill_no` stays unchanged, `UPDATE sales SET bill_no = ...` fails for both `authenticated` and `service_role`, and next sale gets `last_bill_no + 1`.
7. **RLS & isolation:**
   - Cashier can `create_sale` and receive `bill_no`.
   - Direct `SELECT`/`INSERT`/`UPDATE`/`DELETE` on `store_bill_counters` fails with permission error for `anon` and `authenticated`.
   - Direct `INSERT INTO public.sales (..., bill_no) VALUES (..., 9999)` cannot spoof `bill_no` (trigger overwrites with next counter value).
   - Cross-store reads/updates of `sales` remain blocked.

### Application & E2E tests
- **Vitest (`lib/format.test.ts`, `lib/sales/validation.test.ts`, `app/api/sales/route.test.ts`, `SalesLogClient.test.tsx`, `ThankYouClient.test.tsx`, `CustomerDetailClient.test.tsx`, `app/api/reports/export/route.test.ts`):** Verify formatting, unpadded numeric search (`"12"` matching `B-000012`), CSV cell escaping, WhatsApp URL bill number, and customer timeline bill number.
- **Playwright E2E (`e2e/bill-numbers.spec.ts` on `:3100`):** Complete 2 sales in a fresh store (`Bill 1`, `Bill 2`), void Bill 1 in Sales Log (stays `#1` with Voided status), complete a 3rd sale -> becomes `Bill 3` across Thank You, Customer Detail, and Sales Log.

---

## 8. Production Rollout & Rollback Plan

> Never modify production without explicit owner sign-off. All migration steps must run locally first.

1. **Pre-migration backup:** Take a fresh logical backup (`pg_dump` schema + data) and confirm Supabase PITR / daily snapshot is current before touching production.
2. **Dry-run on production-shaped dump locally:**
   - Load a local snapshot (`127.0.0.1` only) shaped like production (multi-store, existing active & voided sales).
   - Run the migration and inspect: `supabase test db`, `supabase db lint --local`, pre/post checksum verification, and app smoke flows (`:3100`).
3. **Owner approval gate:** Share local migration output, `database-reviewer` report, and `security-reviewer` report; wait for explicit approval to deploy.
4. **Coordinated deploy sequence:**
   - Step A: Apply the DB migration (`bill_no` added + backfilled + `NOT NULL` + `create_sale` updated to return `bill_no` alongside existing fields). Existing deployed app continues working seamlessly during Step A because `create_sale` parameters are backward-compatible and `bill_no` is assigned automatically by `assign_sale_bill_no()` on insert.
   - Step B: Post-migration SQL check on production (`count(*) where bill_no is null = 0`, checksum verified, counter `>= max(bill_no)` per store).
   - Step C: Deploy updated Next.js app displaying `bill_no`.
5. **Rollback plan:**
   - **If UI issue occurs after Step C:** Instant Vercel rollback to previous deployment (DB migration stays safe; new sales continue receiving sequential `bill_no`).
   - **If migration fails mid-transaction in Step A:** Single transaction (`BEGIN; ... COMMIT;`) automatically rolls back cleanly with zero partial changes.
   - **If a schema rollback is ever required after Step A:** Restore from the pre-migration backup snapshot (avoid ad-hoc dropping of committed sequential bill numbers once printed/shared with customers).

---

## 9. Risks & Open Decisions for Owner

| # | Item | Options & Recommendation | Why it matters now |
|---|---|---|---|
| **1** | **Bill number display format** | **Option A:** `B-000123` (recommended default — concise, clearly distinct from amounts, works in search for both `123` and `B-000123`).<br>**Option B:** Plain `#1`, `#12`, `#123` (simplest on small receipts).<br>**Option C:** Zero-padded `#000123`.<br>**Option D:** Financial-year prefix e.g. `2627/0001` or `INV-2627-0001` (for future GST invoices). | Confirm with your accountant whether future GST bills need a financial-year prefix (`<= 16 chars` under Indian GST invoice rules). Storing integer `bill_no` works with Options A–C immediately; if FY reset is needed later (Decision #2), that affects schema too. |
| **2** | **Continuous counter vs April 1 FY reset** | **Continuous (`1, 2, 3...` forever per store, recommended for non-GST counter)** vs **Reset each April 1 IST financial year (`(store_id, fiscal_year, bill_no)`)**. | If your accountant anticipates GST/FY resets later, adding a nullable/default `fiscal_year` key on `store_bill_counters` or keeping continuous numbering now is easiest to decide up front. |
| **3** | **Customer Detail timeline display** | Show `Bill B-000123 • Sale ₹760...` (and `Void reversal` bill #) on customer history cards vs keeping history text amount-only. | Helps resolve WhatsApp/credit disputes fast by phone, even for cashiers without Reports access. |
| **4** | **Store-level custom prefix setting** | Fixed prefix (`B-`) vs per-store configurable prefix on `/more/whatsapp` (Bill Settings). | Keeping fixed `B-` is simpler for Batch 3; store prefix can be added later without changing `bill_no` integers. |
| **5** | **Concurrent lock duration risk** | Locking per store during `create_sale` (typically 2–10 ms). | Minimal contention for single-counter / 2–3 staff chicken shops because validation happens *before* locking and different stores do not contend at all. |

