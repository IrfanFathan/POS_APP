# Safe Migration Application Checklist (`[owner]` Only)

> Every step below is marked **`[owner]`** and uses secret placeholders (`<...>`).
> **Never commit real database URLs, service-role keys, or backup files to git.**
> Confirm the shop is closed (zero active cashiers) before running Step 5 against production.

---

## Step 1 — Manual Production Backup (`[owner]`)

Take a fresh custom-format backup directly from production Postgres before touching any schema:

```bash
mkdir -p ../pos-backups
export PROD_DIRECT_DB_URL="<postgresql://postgres:<PROD_DB_PASSWORD>@db.<PROD_PROJECT_REF>.supabase.co:5432/postgres?sslmode=require>"

pg_dump "$PROD_DIRECT_DB_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="../pos-backups/prod-pre-migration-$(date +%Y%m%d-%H%M).dump"

pg_restore --list "../pos-backups/prod-pre-migration-"*.dump | head -n 40
```

**Expected result:** Non-empty `.dump` file in `../pos-backups/` (outside the repo), and `pg_restore --list` prints your `public` schema objects cleanly.

---

## Step 2 — Local Rehearsal Against Restored Production Backup (`[owner]`)

Verify that the un-applied migrations run cleanly and fast against a local copy of real production data before running them on live production:

```bash
# Ensure local Supabase is running cleanly, then restore production snapshot locally
npx supabase status
export LOCAL_DB_URL="postgresql://postgres:postgres@127.0.0.1:54322/postgres"

pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  --no-privileges \
  --dbname="$LOCAL_DB_URL" \
  "../pos-backups/prod-pre-migration-"*.dump

# Apply ONLY the pending migrations against the restored local snapshot
npx supabase db push --db-url "$LOCAL_DB_URL"

# Verify 100% PASS on both read-only check scripts locally
psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f scripts/f02-post-migration-checks.sql
psql "$LOCAL_DB_URL" -v ON_ERROR_STOP=1 -f scripts/schema-contract-check.sql
```

*(Note: After finishing local rehearsal, reset your local dev DB cleanly with `npx supabase db reset --local` or `npm run db:reset-audit` so no production data remains on disk.)*

---

## Step 3 — Link & Inspect Production Migration History (`[owner]`)

Verify CLI link points to the intended production project ref (`<PROD_PROJECT_REF>`) and check which migrations are pending:

```bash
npx supabase link --project-ref "<PROD_PROJECT_REF>" --password "<PROD_DB_PASSWORD>"
npx supabase migration list --linked
```

**What `PASS` looks like:**
- Applied remotely matches repo through `20261225100000_open_orders` (version `20261225155813`).
- Pending locally (not yet applied remotely): ONLY
  1. `20261226120000_quick_options_and_entry_mode`
  2. `20261226123000_quick_options_review_hardening`
- **Stop** if any unexpected extra or missing migration appears.

---

## Step 4 — Dry-Run Push Against Production (`[owner]`)

Preview every DDL/function statement Supabase CLI plans to execute without applying anything:

```bash
npx supabase db push --linked --dry-run
```

**Expected result:** Prints only `20261226120000_quick_options_and_entry_mode.sql` and `20261226123000_quick_options_review_hardening.sql` with `Would apply migration ...`.

---

## Step 5 — Real Migration Push (`[owner]`, Closed-Shop Window Only)

Confirm zero active cashier/checkout queries are running, record baseline `sales` count, then apply:

```bash
psql "$PROD_DIRECT_DB_URL" -c "
  select pid, state, query_start, left(query, 80)
    from pg_stat_activity
   where datname = current_database()
     and state <> 'idle'
     and (query ilike '%create_sale%' or query ilike '%sales%');
  select count(*) as baseline_sales_count from public.sales;
"

npx supabase db push --linked
```

**Lock & Timeout Behaviour:** Both migrations wrap work in `begin; ... commit;` with `set local lock_timeout = '5s';` and `set local statement_timeout = '60s';`, so any lock conflict aborts safely without queuing live connections.

---

## Step 6 — Read-Only Post-Checks (`[owner]`)

Run both strictly read-only verification scripts immediately after `db push`:

```bash
psql "$PROD_DIRECT_DB_URL" -v ON_ERROR_STOP=1 -f scripts/f02-post-migration-checks.sql
psql "$PROD_DIRECT_DB_URL" -v ON_ERROR_STOP=1 -f scripts/schema-contract-check.sql
```

**What `PASS` looks like:**
- Every single row in `scripts/f02-post-migration-checks.sql` (`12/12` checks) reports `status = PASS`, and `sales_row_count` (`total_sales=...`) matches `baseline_sales_count` from Step 5.
- Every single row in `scripts/schema-contract-check.sql` (sorted `FAIL`-first at the top if any fail) reports `status = PASS`, with **zero `FAIL` rows**.

---

## Step 7 — Reload PostgREST Schema Cache (`[owner]`, Only If Needed)

Supabase normally reloads PostgREST automatically on DDL events. If any `/rest/v1/*` request returns stale `PGRST202` / `PGRST204` after migrations succeed, force an immediate reload:

```bash
psql "$PROD_DIRECT_DB_URL" -c "NOTIFY pgrst, 'reload schema';"
```

Then wait ~5 seconds and re-check the failing route.

---

## Step 8 — Promote Vercel Deployment & Run Per-Role Smoke Tests (`[owner]`)

Only **after** Steps 6–7 are `100% PASS`: deploy/promote the matching application commit to Production on Vercel, then test every role in a phone browser (`360x640` / counter phone):

1. **`[owner]` Owner smoke test:**
   - Open `/store` -> confirm `Default quick options` weights/amounts/counts load cleanly (`100g–2kg`, `₹100–₹500`, `1–30`), edit nothing or save a harmless toggle/restore.
   - Open `/products` -> confirm product cards and WebP photos load cleanly; open one product (`/products/[id]`) -> verify `Quick options` toggle and defaults preview load cleanly.
   - Open `/sell` -> tap a `kg` product -> verify `Weight | Amount (₹)` toggle, enter `₹200` (check `about X g` live readout), complete `1` test sale, confirm `/sell/thank-you/[id]` loads `~X g` & `B-000xxx`. Void that test sale if non-revenue (`reason: "Post-migration smoke test"`).
   - Open `/orders/queue` and `/reports` -> confirm queue loads cleanly and reports show without error.
2. **`[owner]` Manager smoke test (tested with a manager account where `can_edit_price = false`):**
   - Open `/products` -> `/products/[id]` -> confirm price & unit remain locked while `Quick options` override is editable, and `Retry` / navigation work cleanly.
   - Open `/sell`, `/customers`, and `/reports` (if `can_view_reports = true`) -> verify zero 4xx/5xx errors.
3. **`[owner]` Cashier smoke test (cashier account):**
   - Open `/sell` -> verify product list + quick chips load cleanly and completing a bill redirects to `/sell/thank-you/[id]` without schema errors.
   - Confirm `/products` and `/store` show `"No permission"` / blocked access cleanly (cashiers cannot change store defaults or product quick options).
