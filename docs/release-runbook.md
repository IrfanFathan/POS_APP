# Release Runbook: Branch `ui-audit-2026-12-23` -> Production

> **Safety rule:** Every step below is marked `[agent]` or `[owner]`.
> **Agents MUST NEVER run any `[owner]` step** (no production backups, no staging/production `supabase` links or pushes, no `main` merges, and no production Vercel deployments without explicit owner execution/approval).

---

## Scope of Release

Branch `ui-audit-2026-12-23` delivers UI/UX audit Batches 1–4 plus database migration `20261223131500_sequential_bill_numbers.sql` (`F-02`):

- **Schema & RPC change (`F-02`):** Adds `public.store_bill_counters`, backfills `public.sales.bill_no` (`NOT NULL`, `> 0`, `UNIQUE (store_id, bill_no)`), installs `assign_sale_bill_no()` (`BEFORE INSERT`) and strict `guard_sales_append_only_and_void()`, and adds `bill_no` to the `RETURNS TABLE` result of `public.create_sale(uuid, text, integer, integer, jsonb, uuid)`.
- **Deploy order guarantee:** **Database migration FIRST -> verify with `scripts/f02-post-migration-checks.sql` -> Application deploy SECOND.**
  - Why: Old production app code continues to work after the migration because `create_sale` keeps `p_idempotency_key uuid DEFAULT NULL` and `p_order_id uuid DEFAULT NULL`, so 6-argument positional and PostgREST named `.rpc("create_sale", { p_customer_id, p_payment_mode, p_discount_paise, p_paid_paise, p_items, p_idempotency_key })` callers without `p_order_id` or `entry_mode` continue to succeed (defaulting `entry_mode` to `'weight'`) and ignore extra returned columns (`bill_no`), while `trg_sales_assign_bill_no` auto-assigns `bill_no` on every new sale. Verified by pgTAP (`supabase/tests/08_quick_options_test.sql` tests #16–#17) and live PostgREST `.rpc("create_sale", { 6 named args })`. Deploying the new app *before* the migration would fail queries selecting `sales.bill_no`, `orders`, `quick_weights_g`, or `entry_mode`.

---

## Stage 1 — Pre-Release Drift Check & Local Verification

1. `[agent]` **Verify full local test & build gate on clean branch:**
   - Run `npm test && npm run typecheck && npm run lint && npm run build`.
   - Run `npx supabase db reset --local && npx supabase test db --local && npx supabase db lint --local`.
   - Run `node scripts/test-bill-no-concurrency.mjs` and read-only checks `scripts/f02-post-migration-checks.sql` against local Postgres (`127.0.0.1`).
   - Reset synthetic audit state cleanly via `npm run db:reset-audit` and run Playwright E2E against production build on `:3100`.
2. `[owner]` **Check production migration drift before doing anything else:**
   - Link/authenticate Supabase CLI in a read-only check against the production project ref (never commit `.supabase/` or credentials):
     ```bash
     npx supabase migration list --linked
     npx supabase db diff --linked --schema public
     ```
   - Confirm:
     - All prior `20261220*` migrations are already marked applied on production in `supabase_migrations.schema_migrations`.
     - Only `20261223131500_sequential_bill_numbers.sql` shows as pending locally.
     - `db diff` reports **no unexpected manual hotfixes or drifted objects** in `public` that would conflict with `20261223131500_sequential_bill_numbers.sql`.
   - **Stop if unexpected drift exists** and reconcile before continuing.

---

## Stage 2 — Staging Project Setup & Sanitized Dump Rehearsal

1. `[owner]` **Create (or verify) a separate Supabase staging project:**
   - Provision a dedicated staging Supabase project (never reuse the production project or production service-role key).
   - Ensure staging has the exact baseline migrations `20261220100542` through `20261220130000` (or restore structure cleanly).
2. `[owner]` **Take a manual production backup before exporting/restoring:**
   ```bash
   mkdir -p backups
   pg_dump "$PROD_DIRECT_DB_URL" --format=custom --no-owner --no-privileges \
     --file="backups/prod-pre-f02-$(date +%Y%m%d-%H%M).dump"
   pg_restore --list "backups/prod-pre-f02-*.dump" | head -n 40
   ```
   - Never commit `backups/` (store securely outside the git working tree or verify ignored).
3. `[owner]` **Restore production dump into STAGING only (never production, never expose real customer PII unnecessarily):**
   - **DR / Restore Caveat:** Once `F-02` (`20261223131500_sequential_bill_numbers.sql`) is applied to a database, `trg_sales_assign_bill_no` rejects any `INSERT` containing a client-supplied `bill_no` (`SQLSTATE 42501`), and `trg_sales_force_created_at` overwrites `created_at := now()`. When restoring into staging *before* `F-02`, the legacy triggers `trg_sales_force_created_at` and `trg_sales_append_only_and_void` still exist on migrated tables.
   - Restore cleanly into staging:
     - **Preferred:** Restore the full dump (`pg_restore --clean --if-exists --no-owner --no-privileges -d "$STAGING_DIRECT_DB_URL" backups/prod-pre-f02-*.dump`) so triggers are recreated *after* table data is loaded, OR
     - **If loading data-only into an existing schema:** Run with `--disable-triggers` (`pg_restore --data-only --disable-triggers --no-owner --no-privileges -d "$STAGING_DIRECT_DB_URL" ...`) so historical `bill_no` and `created_at` values are preserved instead of rejected or overwritten.
   - Optionally anonymize customer names/phones and reset staging test PINs in staging (`admin_upsert_staff_pin` with non-production PINs only).
4. `[owner]` **Rehearse the `F-02` migration on staging:**
   - Check active connections on staging, then run:
     ```bash
     psql "$STAGING_DIRECT_DB_URL" -v ON_ERROR_STOP=1 \
       -f supabase/migrations/20261223131500_sequential_bill_numbers.sql
     ```
   - Record staging migration history (`npx supabase migration list` against staging, or `psql` if applying manually via `supabase db push` linked to staging).
5. `[owner]` **Run post-migration checks on staging:**
   ```bash
   psql "$STAGING_DIRECT_DB_URL" -v ON_ERROR_STOP=1 \
     -f scripts/f02-post-migration-checks.sql
   ```
   - Every check row (`sales_row_count`, `no_null_or_non_positive_bill_no`, `unique_bill_no_per_store`, `store_counters_equal_max_bill_no`, `constraints_and_triggers_present`, `strict_guard_function_in_place`) MUST output `PASS`.
   - Also test the *pre-F-02* app code temporarily against the *migrated* staging DB if needed, confirming checkout + history still succeed before deploying the preview.

---

## Stage 3 — Vercel Preview Against Staging

1. `[owner]` **Configure Vercel Preview environment variables (scoped to Preview only, NOT Production):**
   - Point Vercel Preview env vars (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PIN_PEPPER`) to the **staging** Supabase project.
   - Never expose production service-role keys to preview deployments.
2. `[owner]` **Push branch `ui-audit-2026-12-23` / open PR to trigger Vercel Preview deployment.**
3. `[owner]` (or `[agent]` if preview URL + staging creds are explicitly handed over later) **Verify preview end-to-end against staging:**
   - Log in with staging PIN, check `/sell`, `WeightEntrySheet` quick weights & `Last:` chip, complete 2 sales (`B-...`), void 1 bill, verify Sales Log search (`B-` prefix & unpadded digits), Sale Detail, Thank You (outlined green WhatsApp button), Customer Detail (`Repeat Last Order`, `Record payment`, filled green `Send on WhatsApp` in Remind sheet with settings template), `/products` & `/customers` mobile layout and Malayalam rendering, and `/more/printer`.
   - Confirm zero browser console errors and zero HTTP 500s.

---

## Stage 4 — Production Maintenance Window (Shop Closed Only)

1. `[owner]` **Confirm shop is closed** (zero active cashiers or mid-checkout tablets).
2. `[owner]` **Take fresh manual production backup immediately before migration:**
   ```bash
   pg_dump "$PROD_DIRECT_DB_URL" --format=custom --no-owner --no-privileges \
     --file="backups/prod-window-pre-f02-$(date +%Y%m%d-%H%M).dump"
   ```
   - Verify backup file size is non-zero and Supabase PITR/daily snapshot is healthy.
3. `[owner]` **Verify zero open checkout transactions & record baseline row count / checksum:**
   ```sql
   select pid, state, query_start, left(query, 80)
     from pg_stat_activity
    where datname = current_database()
      and state <> 'idle'
      and query ilike '%create_sale%';

   select count(*) as baseline_sales_count from public.sales;
   ```
4. `[owner]` **Apply `F-02` migration FIRST (while old production app remains running safely):**
   - `20261223131500_sequential_bill_numbers.sql` runs inside `begin; ... commit;` with `set local lock_timeout = '5s';` and `set local statement_timeout = '60s';`, failing fast if any unexpected lock is held.
   - Apply via linked Supabase CLI (`npx supabase db push` after verifying `migration list` shows ONLY `20261223131500_sequential_bill_numbers.sql` pending).
5. `[owner]` **Run strictly read-only post-migration checks immediately:**
   ```bash
   psql "$PROD_DIRECT_DB_URL" -v ON_ERROR_STOP=1 \
     -f scripts/f02-post-migration-checks.sql
   ```
   - Confirm all 6 checks report `PASS` and `sales_row_count` matches `baseline_sales_count`.
6. `[owner]` **Merge PR (`ui-audit-2026-12-23` -> `main`) & trigger Vercel Production deploy:**
   - Wait for Vercel Production build to become `Ready`.
7. `[owner]` **Production smoke test (1 live verification sale or voided test check):**
   - Open production POS on phone (`360x640` / real counter phone), sign in as owner, verify `/sell`, `/products`, `/customers`, and `/reports/sales` render sequential `B-000xxx` bill numbers.
   - Complete one verification sale (check `Thank You`, `Sales Log`, `Sale Detail`), void it with reason `"Post-release smoke test"` if non-revenue, and confirm next `create_sale` (if tested) increments cleanly without reusing voided numbers.

---

## Stage 5 — Rollback & Disaster Recovery Procedures

### A. Immediate Abort (Defect Found Before Real Customer Bills Are Issued)
- `[owner]` Roll back Vercel Production deployment to the previous production build.
- `[owner]` Restore `backups/prod-window-pre-f02-*.dump` into a clean target or via `--disable-triggers` during the same closed window, verifying row counts after restore.

### B. App Rollback After Bills Were Issued (Keep Database `F-02` Intact)
- `[owner]` Because old app code works cleanly against the migrated `F-02` database (Step 4 deploy-order rule), you can roll back **Vercel Production alone** immediately to restore prior UI behavior *without* losing `bill_no` continuity or breaking `create_sale`.
- Only if the `create_sale` 9-column return shape itself ever caused an incompatibility: apply a forward SQL migration that preserves `public.sales.bill_no` & `trg_sales_assign_bill_no` and wraps `create_sale` cleanly — never `DROP COLUMN bill_no` after real bills have been shown or sent via WhatsApp.

### C. Disaster Recovery (DR) Restore of an `F-02`-Migrated Database
- `[owner]` Because `trg_sales_assign_bill_no` raises `42501` if `INSERT` supplies a non-null `bill_no`, and `trg_sales_force_created_at` overwrites `created_at`:
  1. **Preferred DR path:** Restore the custom-format `pg_dump` into a **clean empty database** (`pg_restore --clean --if-exists --no-owner --no-privileges`) so PostgreSQL loads `public.sales` rows before attaching triggers.
  2. **Into an existing schema (`--data-only`):** Run `pg_restore --data-only --disable-triggers --no-owner --no-privileges` (or execute the maintenance restore inside a single session with `SET session_replication_role = replica;` followed immediately by `SET session_replication_role = origin;`), restoring `public.sales`, `public.sale_items`, `public.ledger_entries`, and `public.store_bill_counters` together.
  3. **Post-DR gate:** Always run `psql ... -f scripts/f02-post-migration-checks.sql` and verify `store_counters_equal_max_bill_no = PASS` before reopening checkout traffic.
