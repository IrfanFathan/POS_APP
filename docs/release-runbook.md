# Release Runbook: Feature Branch -> `main` -> Production

> **Safety rule:** Every step below is marked `[agent]` or `[owner]`.
> **Agents MUST NEVER run any `[owner]` step** (no production backups, no staging/production `supabase` links or pushes, no `main` merges, and no production Vercel deployments without explicit owner execution/approval).

---

## Release Order (Mandatory — Never Deploy Code Before Database Migrations)

Every schema-changing release **MUST** follow this exact sequence (see [scripts/apply-migrations-checklist.md](file:///home/irfan/develop/POS_APP/scripts/apply-migrations-checklist.md) for copy-paste `[owner]` commands):

1. **`[owner]` Manual Backup:** Take a custom-format `pg_dump` directly from production (`PROD_DIRECT_DB_URL`) outside the repo and verify its TOC with `pg_restore --list`.
2. **`[owner]` Local / Staging Dry Run:** Restore the production dump locally or to staging, test applying pending migrations (`npx supabase db push --db-url ...`), run `scripts/f02-post-migration-checks.sql` and `scripts/schema-contract-check.sql` (`100% PASS`), then preview against staging. Also run `npx supabase db push --linked --dry-run` against production.
3. **`[owner]` Apply Migrations (Closed Shop Only):** Run `npx supabase db push --linked` during a closed-shop maintenance window after confirming zero active checkout transactions.
4. **`[owner]` Read-Only Post-Checks (+ Reload If Needed):** Run `scripts/f02-post-migration-checks.sql` (`12/12 PASS`) and `scripts/schema-contract-check.sql` (`0 FAIL` rows). If any stale PostgREST error appears, run `NOTIFY pgrst, 'reload schema';`.
5. **`[owner]` Promote / Deploy Application:** Only after Step 4 is `100% PASS`, merge/promote the application deployment to Vercel Production (`cutbill`) and run per-role smoke tests.

### Incident Postmortem (2026-12-26: Code Deployed Before Migrations)

- **What happened:** PR #2 (`feat/new-design-setup` -> `main`, merge commit `a1c8f8c`) triggered an automatic Vercel Hobby Production deploy (`dpl_E3tK37tGAvWuqeNiQyomJ86AavmY` on `cutbill.vercel.app`) **before** `20261226120000_quick_options_and_entry_mode.sql` and `20261226123000_quick_options_review_hardening.sql` were applied to production Supabase (`gmcjqpfuularvicakafb`).
- **Impact:** Production PostgREST rejected requests across `/products`, `/sell`, and `/sell/thank-you/[id]` with `HTTP 400` / Postgres `42703` (`products.use_store_quick_defaults`, `stores.quick_weights_g`, `sale_items.entry_mode` missing — `38` errors in 24h logs).
- **How to avoid repeating it:**
  1. **Decouple Vercel Production deploys from ordinary `main` merges** (see exact settings in **Stopping Vercel Auto-Deploy on `main`** below).
  2. Never merge schema-dependent PRs to the live Production branch before completing Steps 1–4 of the Release Order during a closed-shop window.
  3. Run `scripts/schema-contract-check.sql` immediately after `db push` and before promoting the Production deployment.

### Stopping Vercel Auto-Deploy on `main` (Exact Settings for `cutbill` Hobby Plan)

On `cutbill` (`team_Vq6vsuFFxXqUFMSGBqmMzhWy`, Hobby plan), change either of these in the **Vercel Dashboard** (do not wait for Pro-only Deployment Checks):

1. **Recommended — Dedicated `production` release branch (`Settings -> Environments / Git -> Production Branch`):**
   - Set **Production Branch** from `main` to `production` (create branch `production` from the last DB-matched commit).
   - Effect: Merging PRs into `main` creates **Preview** deployments only (pointed at Staging Supabase env vars via Vercel **Preview** scope), and **never** touches `cutbill.vercel.app`.
   - Release flow: Backup -> Staging/Dry Run -> `db push` to Production Supabase -> `f02-post-migration-checks.sql` & `schema-contract-check.sql` (`ALL PASS`) -> `git push origin main:production` (or fast-forward PR `main -> production`) triggers the Production deploy.
2. **Alternative (single-branch workflow) — Custom `Ignored Build Step` (`Settings -> Build and Deployment -> Ignored Build Step`):**
   - Keep **Production Branch = `main`**, set **Ignored Build Step** to **Run my Bash command**, and use:
     `if [ "$VERCEL_ENV" = "production" ] && git diff --name-only HEAD^ HEAD | grep -q "^supabase/migrations/"; then exit 0; fi; exit 1`
     *(or run `psql "$PROD_DIRECT_DB_URL" -f scripts/schema-contract-check.sql` and fail/cancel when any `FAIL` row exists, or skip all `VERCEL_ENV=production` builds unless triggered manually via Vercel Deploy Hook / `vercel deploy --prod` after migrations).*
   - Effect: PRs touching migrations build Preview normally, while Production auto-deploys from `main` are blocked/skipped until migrations are applied and you manually trigger **Redeploy / Promote** in Vercel -> Deployments.

---

## Scope of Release

Branch `feat/new-design-setup` consolidates all pending work on a single branch ahead of `main`:

- **UI / UX & Design System:** UI/UX audit Batches 1–4, Airbnb-inspired light UI tokens, Gayathri Malayalam font, standardized canonical invoice & WhatsApp templates, persistent bottom navigation, POS product search/cart improvements, responsive analytics Reports dashboard, and viewport-aware bottom sheet sizing (`90dvh` / `64px` at `>= 700px` height; `96dvh` / `56px` compact mode at `< 700px` height).
- **Database Migrations (4 pending files, applied strictly in filename order):**
  1. `20261223131500_sequential_bill_numbers.sql` (`F-02` sequential `B-000123` bill numbers)
  2. `20261225100000_open_orders.sql` (Open Orders butchering queue, token counters, deferred payment)
  3. `20261226120000_quick_options_and_entry_mode.sql` (Store/product quick weights, amounts & counts + `sale_items`/`order_items` `entry_mode`)
  4. `20261226123000_quick_options_review_hardening.sql` (Derivation overflow guard, bigint subtotal overflow guard, strip client `actual_weight_g`)

---

## Migration Schedule, Lock Behaviour & Backward Compatibility

Every migration below wraps its work in `begin; ... commit;` with `set local lock_timeout = '5s';` and `set local statement_timeout = '60s';` so any blocked lock fails fast within `5s` rather than queuing counter traffic. Run **during a closed-shop maintenance window**.

| Order | Migration File | Key DDL / Data Work | Lock Behaviour | Expected Duration |
|---|---|---|---|---|
| **1** | `20261223131500_sequential_bill_numbers.sql` | Creates `public.store_bill_counters`; adds `sales.bill_no`; disables `trg_sales_append_only_and_void`, backfills `bill_no` deterministically + verifies pre/post row MD5 checksum, re-enables trigger; sets `NOT NULL`, adds `CHECK (> 0)` + `UNIQUE (store_id, bill_no)`; installs `assign_sale_bill_no()` + strict `guard_sales_append_only_and_void()`; updates `create_sale`. | `ACCESS EXCLUSIVE` on `public.sales` for `ALTER TABLE`, backfill `UPDATE` (with append-only trigger briefly disabled inside the transaction), constraint validation, and unique index build; brief `SHARE ROW EXCLUSIVE` for trigger creation. | **< 2–5 s** (linear in `public.sales` row count) |
| **2** | `20261225100000_open_orders.sql` | Adds open-order settings columns to `stores` (`timezone`, `default_pricing_basis`, wait thresholds, `whatsapp_ready_template`), `products.pricing_basis`, and `staff.can_*` open-order flags + `UPDATE public.staff` owner defaults; creates `store_token_counters`, `orders`, `order_items`, `order_events` + indexes + RLS + triggers; adds `sales.order_id` + `sales_store_order_fkey` + `sales_store_order_id_unique_idx` (`CREATE UNIQUE INDEX` non-concurrently); updates `create_sale` (adds 7th param `p_order_id uuid default null`), `guard_sales_append_only_and_void`, `guard_sale_item_integrity`, and adds 8 open-order/report RPCs. | Metadata-only `ACCESS EXCLUSIVE` on `stores`, `products`, `staff`, and `sales`; row locks on `staff` during backfill `UPDATE`; `SHARE ROW EXCLUSIVE` on `sales` & `orders` for FK constraint; `SHARE` lock on `public.sales` while building `sales_store_order_id_unique_idx`. Zero contention creating the 4 new tables. | **< 2 s** (on typical shop row counts) |
| **3** | `20261226120000_quick_options_and_entry_mode.sql` | Adds helper functions `validate_quick_option_array` & `derive_grams_from_amount_paise`; adds `NOT NULL DEFAULT` integer arrays on `stores` (`quick_weights_g`, `quick_amounts_paise`, `quick_counts`); adds `use_store_quick_defaults` + nullable `quick_*` arrays on `products`; adds `entry_mode text not null default 'weight'` on `sale_items` and `order_items`; attaches `CHECK` constraints across all 4 tables; updates triggers (`guard_sale_item_integrity`, `guard_order_items_invariants`) and RPCs (`create_sale`, `create_order`, `update_order_items`, `update_order_weights`, `get_sales_report`). | Postgres 11+ metadata-only `ADD COLUMN ... NOT NULL DEFAULT` (zero table rewrites); brief `ACCESS EXCLUSIVE` on `stores`, `products`, `sale_items`, and `order_items` during immediate `CHECK` validation scans. | **< 2–3 s** (linear in `sale_items` row count) |
| **4** | `20261226123000_quick_options_review_hardening.sql` | Replaces `validate_quick_option_array`, `derive_grams_from_amount_paise`, `create_sale`, `create_order`, and `update_order_items` (`numeric` pre-cast `> 500000` overflow guard, `bigint` multi-item subtotal accumulation, and stripping direct client `actual_weight_g`). | Pure `CREATE OR REPLACE FUNCTION` — zero `ALTER TABLE`, zero table scans, zero table data locks (brief catalog/function replacement only). | **< 200 ms** |

### Deploy Order & Legacy `create_sale` Compatibility Proof

- **Mandatory order:** **Database migrations (1 -> 4) FIRST -> Verify with `scripts/f02-post-migration-checks.sql` -> Application deploy SECOND.**
  - Deploying the new Next.js app *before* the migrations would fail server queries selecting `sales.bill_no`, `orders`, `stores.quick_weights_g`, or `sale_items.entry_mode`.
- **Verified backward compatibility (previous 6-arg `create_sale` call shape):**
  - The current `public.create_sale(uuid, text, integer, integer, jsonb, uuid, uuid)` keeps both trailing arguments optional (`p_idempotency_key uuid DEFAULT NULL::uuid`, `p_order_id uuid DEFAULT NULL::uuid`), with no ambiguous overloaded 6-argument sibling.
  - **Tested & Verified Result:** Both SQL 6-argument calls (positional and PostgreSQL named-argument `p_customer_id => ...`, omitting `p_order_id` and item `entry_mode`) in [supabase/tests/08_quick_options_test.sql](file:///home/irfan/develop/POS_APP/supabase/tests/08_quick_options_test.sql) (tests #16–#17) **and** a live PostgREST `.rpc("create_sale", { p_customer_id, p_payment_mode, p_discount_paise, p_paid_paise, p_items, p_idempotency_key })` call matching the previous `app/api/sales/route.ts` shape succeeded cleanly against the migrated database — defaulting `entry_mode` to `'weight'`, computing `line_total_paise = round(quantity * unit_price_paise / 1000)`, assigning sequential `bill_no`, and allowing old clients to ignore extra returned columns (`bill_no`).

---

## Stage 1 — Local Gate & Pre-Release Production Drift Check

1. `[agent]` **Verify full local gate on `feat/new-design-setup`:**
   - `npm run typecheck && npm run lint && npm test && npm run build`
   - `npx supabase db reset --local && npx supabase test db && npx supabase db lint --local`
   - `docker exec -i supabase_db_POS_APP psql -U postgres -v ON_ERROR_STOP=1 < scripts/f02-post-migration-checks.sql` (must show `12/12 PASS` on fresh DB)
   - `npm run db:reset-audit && PORT=3100 PLAYWRIGHT_BASE_URL=http://127.0.0.1:3100 npx playwright test`
   - Confirm working tree is clean (`git status -s`) with zero unpushed production changes.
2. `[owner]` **Check production migration drift before touching staging or production:**
   - Authenticate Supabase CLI and run a read-only check against production (never commit `.supabase/` or secrets):
     ```bash
     npx supabase migration list --linked
     npx supabase db diff --linked --schema public
     ```
   - Confirm all prior `20261220*` migrations are applied on production, only the 4 pending migrations (`20261223131500`..`20261226123000`) are unapplied, and `db diff` shows zero unexpected hotfixes/drift. **Stop if unexpected drift exists.**

---

## Stage 2 — Staging Rehearsal (Sanitized Production Dump)

1. `[owner]` **Provision or verify dedicated Supabase staging project:**
   - Confirm staging uses a separate project ref and separate service-role / anon keys from production, starting from baseline `20261220100542`–`20261220130000`.
2. `[owner]` **Take a manual pre-release production backup:**
   ```bash
   mkdir -p backups
   pg_dump "$PROD_DIRECT_DB_URL" --format=custom --no-owner --no-privileges \
     --file="backups/prod-pre-release-$(date +%Y%m%d-%H%M).dump"
   pg_restore --list "backups/prod-pre-release-*.dump" | head -n 40
   ```
   - Keep `backups/` out of the git repository.
3. `[owner]` **Restore production snapshot into STAGING only:**
   - **DR / Restore Caveat:** Once `20261223131500` (`trg_sales_assign_bill_no`) or `20261225100000` (`trg_orders_assign_token_no`) is present on a target DB, direct `INSERT`s supplying `bill_no` or `token_no` are rejected with `SQLSTATE 42501`, and `force_created_at` triggers overwrite `created_at`.
   - Restore cleanly using full dump (`pg_restore --clean --if-exists --no-owner --no-privileges -d "$STAGING_DIRECT_DB_URL" backups/prod-pre-release-*.dump`) or, for data-only loads into an already-migrated schema, use `--data-only --disable-triggers`.
   - Sanitize staging PII / reset test staff PINs (`admin_upsert_staff_pin` with non-production PINs only).
4. `[owner]` **Rehearse all 4 migrations on staging in strict order:**
   ```bash
   for m in \
     supabase/migrations/20261223131500_sequential_bill_numbers.sql \
     supabase/migrations/20261225100000_open_orders.sql \
     supabase/migrations/20261226120000_quick_options_and_entry_mode.sql \
     supabase/migrations/20261226123000_quick_options_review_hardening.sql; do
     echo "Applying $m ..."
     psql "$STAGING_DIRECT_DB_URL" -v ON_ERROR_STOP=1 -f "$m"
   done
   ```
   - Record staging migration history (`npx supabase db push --linked` against staging, or insert into `supabase_migrations.schema_migrations` if staging is CLI-managed).
   - Measure total elapsed lock/migration duration on real row counts to confirm generous headroom inside `statement_timeout = '60s'`.
5. `[owner]` **Run read-only post-migration verification on staging:**
   ```bash
   psql "$STAGING_DIRECT_DB_URL" -v ON_ERROR_STOP=1 \
     -f scripts/f02-post-migration-checks.sql
   ```
   - Confirm **all 12 checks output `PASS`**:
     1. `sales_row_count` (`total_sales` matches pre-migration baseline)
     2. `no_null_or_non_positive_bill_no` (`null=0, non_positive=0`)
     3. `unique_bill_no_per_store` (`duplicate_groups=0`)
     4. `store_counters_equal_max_bill_no` (`all_stores_match`)
     5. `constraints_and_triggers_present` (`create_sale_7arg_2def=true` + F-02 constraints/triggers)
     6. `strict_guard_function_in_place` (`blocks_bill_no_update=true, no_migration_bypass=true`)
     7. `open_orders_rls_enabled` (all 9 core/order/counter tables `true`)
     8. `open_orders_schema_and_constraints` (`columns=16/16, constraints=5/5`)
     9. `open_orders_triggers_and_rpcs` (`triggers=9/9, rpcs=true`)
     10. `quick_options_columns_and_data` (`columns=9/9, bad_sale_modes=0, bad_order_modes=0`)
     11. `quick_options_constraints_present` (`validated_constraints=13/13`)
     12. `quick_options_functions_and_triggers` (`validate_fn=true, derive_fn=true, sale_item_trg=true, order_item_trg=true`)
   - Optionally smoke-test one checkout from the previous production app build against the migrated staging DB to verify zero downtime before upgrading the app.

---

## Stage 3 — Vercel Preview Against Staging

1. `[owner]` **Point Vercel Preview environment variables at STAGING only** (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PIN_PEPPER`). Never expose production keys to preview builds.
2. `[owner]` **Push `feat/new-design-setup` / open PR to build Vercel Preview.**
3. `[owner]` (or `[agent]` if preview URL + staging credentials are explicitly handed over later) **Smoke-test the Preview build against staging:**
   - Sign in on a phone viewport (`360x640` & `360x800`), verify `/store` default quick options, `/products/[id]` `Use store defaults` toggle & confirmation dialog, `/sell` Weight & Amount (`₹`) modes + `Last:` chip + keypad clearance, `/orders/pending` & `/orders/queue` token flow (including fixed-amount lines across weigh-out), `/sell/thank-you/[id]` canonical invoice (`~909 g`) & WhatsApp bill text, `/customers/[id]` `Repeat last order`, and `/reports` Top 5 `~` note. Confirm zero console/500 errors.

---

## Stage 4 — Production Maintenance Window (Shop Closed Only)

1. `[owner]` **Confirm shop is closed** (zero active cashiers or open tablets mid-checkout).
2. `[owner]` **Take fresh manual production backup right before applying migrations:**
   ```bash
   pg_dump "$PROD_DIRECT_DB_URL" --format=custom --no-owner --no-privileges \
     --file="backups/prod-window-pre-release-$(date +%Y%m%d-%H%M).dump"
   ```
   - Verify backup size is non-zero and Supabase PITR/daily backup is active.
3. `[owner]` **Verify zero active checkout transactions & record baseline `sales` count:**
   ```sql
   select pid, state, query_start, left(query, 80)
     from pg_stat_activity
    where datname = current_database()
      and state <> 'idle'
      and (query ilike '%create_sale%' or query ilike '%sales%');

   select count(*) as baseline_sales_count from public.sales;
   ```
4. `[owner]` **Apply the 4 migrations FIRST (via linked `npx supabase db push` after verifying `migration list` shows only these 4 pending):**
   - Each migration runs with `lock_timeout = '5s'` and `statement_timeout = '60s'`, aborting safely if a lock is held.
5. `[owner]` **Run read-only post-migration checks immediately on production:**
   ```bash
   psql "$PROD_DIRECT_DB_URL" -v ON_ERROR_STOP=1 \
     -f scripts/f02-post-migration-checks.sql
   ```
   - Confirm **all 12 checks output `PASS`** and `sales_row_count` matches `baseline_sales_count`.
6. `[owner]` **Merge `feat/new-design-setup` -> `main` & wait for Vercel Production deploy to become `Ready`.**
7. `[owner]` **Production smoke test (phone `360x640` / counter device):**
   - Sign in as owner, confirm sequential `B-000xxx` bill numbers, test opening an item in Weight & Amount modes, optionally run 1 test sale + void it cleanly if non-revenue, and confirm next bill number increments cleanly without reusing voided numbers.

---

## Stage 5 — Rollback & Disaster Recovery Procedures

### A. Immediate Abort (Defect Found Before Real Customer Traffic)
- `[owner]` Roll back Vercel Production to the previous deployment.
- `[owner]` Restore `backups/prod-window-pre-release-*.dump` into a clean target during the closed window and verify row counts match `baseline_sales_count`.

### B. App-Only Rollback After Real Bills / Orders Were Created (Preserve DB)
- `[owner]` Because old 6-arg `create_sale` calls remain compatible with the migrated database, rolling back **Vercel Production alone** restores the prior UI safely for standard quick checkouts without losing sequential `bill_no` continuity or breaking checkout. Never drop `bill_no`, `orders`, or `entry_mode` columns after real production bills have been issued.

### C. Disaster Recovery (DR) Restore of a Migrated Production Database
- `[owner]` Because `trg_sales_assign_bill_no`, `trg_orders_assign_token_no`, and `*_force_created_at` enforce server-generated numbers/timestamps:
  1. **Preferred DR path:** Restore the custom `pg_dump` into a **clean empty database** (`pg_restore --clean --if-exists --no-owner --no-privileges`) so table data loads before triggers are attached.
  2. **Data-only into an existing schema:** Use `pg_restore --data-only --disable-triggers --no-owner --no-privileges` (restoring `public.sales`, `public.sale_items`, `public.store_bill_counters`, `public.orders`, `public.order_items`, `public.order_events`, and `public.store_token_counters` together).
  3. **Post-DR verification gate:** Run `psql ... -f scripts/f02-post-migration-checks.sql` and require **all 12 checks = `PASS`** before reopening counter access.
