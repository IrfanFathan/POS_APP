# Chicken Shop POS — Deployment, Backups & Owner Handover

## 1. Environment Variables (never commit `.env.local`)

Copy `.env.example` to `.env.local` and set:
- `NEXT_PUBLIC_SUPABASE_URL` — your Supabase project HTTPS URL (`http://127.0.0.1:54321` for local dev only)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from the Vercel Supabase integration) — Supabase anon/publishable key
- `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY` from the Vercel Supabase integration) — Supabase service/secret key (server-only; used strictly by PIN auth, owner signup, staff invite/reset/deactivate API routes)
- `PIN_PEPPER` — long random secret string (e.g. `openssl rand -hex 32`); rotating this invalidates all staff PINs

> **Note:** Local `supabase-demo` keys are automatically rejected when `NEXT_PUBLIC_SUPABASE_URL` points to a remote Supabase project; `env.ts` and `admin.ts` fall back to `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY` if set.

## 2. Database Deployment (Supabase)

1. Link your production Supabase project:
   ```bash
   npx supabase link --project-ref <your-project-ref>
   ```
2. Push all migrations in order (do **not** run `supabase/seed.sql` in production):
   ```bash
   npx supabase db push
   ```
3. Verify schema & policies:
   - Private bucket `product-images` exists (`public = false`, `image/webp`).
   - RLS is enabled on every table in `public`.
   - `private.staff_pins` and `private.auth_attempts` are inaccessible to `anon` and `authenticated`.
4. First owner onboarding: open `/signup` on the deployed URL and create the real shop and owner account (phone + 4-digit PIN).

## 3. Web App Deployment (Next.js)

- Build command: `npm run build`
- Start command: `npm run start`
- Node version: 20+ (LTS) or 24
- Set the 4 environment variables above in your host (Vercel, Docker, or VPS).
- Enforce HTTPS so cookies (`HttpOnly`, `SameSite=Lax`, `Secure`), `crypto.randomUUID()`, and PWA install work reliably on Android phones.
- On Android Chrome: open the app → menu → **Install app / Add to Home screen**.

## 4. Backups & Recovery

- **Supabase automated backups:** Enable Daily Backups (or Point-in-Time Recovery on Pro plans) inside Supabase Dashboard → Database → Backups.
- **Manual weekly backup (owner/admin):**
  ```bash
  pg_dump "$DATABASE_URL" --format=custom --no-owner --file="backup-$(date +%F).dump"
  ```
- **CSV accounting archive:** From **Reports → Export CSV** export monthly bills (UTF-8 BOM, opens cleanly in Excel/Google Sheets including Malayalam names and `₹` totals).
- **Important:** `sales`, `sale_items`, `ledger_entries`, and `price_history` are **append-only**. Never manually delete rows; fix mistakes via **Void sale** so customer debit reversals remain auditable.

## 5. Security & Verification Checks Before Go-Live

Run locally or in CI:
```bash
npm run typecheck
npm run lint
npm test
npm run build
npx supabase test db
npx supabase db lint --local
npm run test:e2e
```

## 6. Owner Handover Guide (Daily Shop Operations)

### Roles & Permissions
- **Owner:** Full access — Staff, Store details, WhatsApp/bill settings, Products & prices, Reports, Void, Customers, Sell.
- **Manager:** Products & categories, Sell, Customers, and optional toggles controlled by the owner (`Edit price`, `Void`, `Discount`, `View reports`).
- **Cashier:** Sell and Customers only. Cannot edit prices, void bills, or view reports.

### Common Tasks
- **Add staff or reset a forgotten PIN:** Go to **More → Staff → + Add staff** (or tap a staff member → **Reset PIN**).
- **Staff leaves the shop:** Go to **More → Staff → [Name] → Deactivate staff**. Access is revoked immediately while past bills stay intact.
- **Change chicken price:** Go to **Products → [Item]**, enter the new price, and confirm inside the price-change sheet. Old bills keep their original price; changes appear in **Price history**.
- **Credit / partial payment sale:** On **Sell**, pick the customer first, then choose **Credit** or **Split** inside the Cart sheet.
- **Record a customer payment:** Go to **Customers → [Name] → Record payment**. Payments exceeding due balance trigger an **Advance** warning confirmation.
- **Void a wrong bill:** Go to **Reports → Sales Log → [Bill] → Void sale**, select or enter a reason, and confirm. Any credit debit is reversed automatically.
- **WhatsApp bills & reminders:** Configure default templates and bill footer under **More → WhatsApp & bill settings**. Reminders are disabled for customers with no saved phone number.
- **Thermal printer:** Currently marked **Coming later** under **More → Printer**; use **Print** on the Thank You screen or share on WhatsApp.

### Physical Device Checklist (Before Full Counter Rollout)
Test on at least one real Android phone over mobile data / shop Wi-Fi:
- Install to Home screen and verify status bar / gesture bar safe areas.
- Open **Weight entry**, **Cart**, **Record payment**, and **Void sale** sheets at 360×640 — confirm the primary green/red button stays pinned and tappable.
- Test one-handed thumb reach for keypad, quick weight chips, and `Checkout`.
- Verify Malayalam product names display crisply on **Sell**, **Products**, and **Cart**.
