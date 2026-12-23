# Build Plan

Tick each box when done. Do phases in order. Do not skip ahead.
UI tasks must pass the UI task checklist in instruction.md.

## Phase 0: Setup
- [x] Create Next.js + TS + Tailwind project, PWA manifest and icons, viewport-fit=cover
- [x] Create Supabase project, env vars, client helpers
- [x] Folder structure: app/, lib/, components/, supabase/migrations/, design/
- [x] Put Stitch exports in /design (reference only)
- [x] Move tokens from design.md YAML into tailwind.config and CSS variables
- [x] Self-host Inter and Noto Sans Malayalam, add an icon set (no CDN)
- [x] Global base styles: focus-visible ring, safe-area padding helpers, en-IN money formatter
- [x] Reusable base components with all states: Button (green, red, outlined, outlined danger, danger), Chip (with check), TextField, Switch, SegmentedControl, BottomSheet, Dialog, Alert, ErrorRetry, EmptyState, Skeleton, NumberPad

## Phase 1: Schema and security
- [x] Migration: stores, staff, categories, products, price_history
- [x] Migration: customers, sales, sale_items, ledger_entries
- [x] Indexes on store_id, created_at, customer_id
- [x] RLS policies per table and per role
- [x] Helper SQL functions: current_store_id(), has_permission(name)
- [x] Seed script with demo store, owner, cashier, sample products
- [x] RLS tests: cashier cannot edit price, cross-store reads blocked

## Phase 2: Auth, store and staff
- [x] Login screen (phone + PIN keypad, wrong PIN, inactive account, error states)
- [x] Owner signup and store setup (2 steps)
- [x] Role-based bottom nav and route guards (hide what a role cannot use)
- [x] Staff list, invite staff sheet, staff detail with permission switches
- [x] Deactivate staff dialog (logs out immediately, history kept)
- [x] Store details, profile and change PIN

## Phase 3: Catalog management
- [x] Image pipeline: upload, resize, convert to WebP (about 400px, 100 KB or less), store in Supabase Storage, placeholder when missing
- [x] Category manager: add, edit, reorder, delete blocked when products exist
- [x] Products list and product edit (unit, variants, active switch)
- [x] Price edit goes through the confirmation sheet and writes price_history
- [x] Price history screen
- [x] Read-only price field for staff without the price permission

## Phase 4: Sale screen (core)
- [x] Sale screen: category chips, 2-column product tiles, Walk-in selector, CartBar above bottom nav
- [x] Weight entry sheet: 64px keypad, kg/g toggle, quick chips, options, live total, empty-weight error, 90dvh with pinned button
- [x] Cart and payment: items, discount (permission), payment modes, paid amount, live due label
- [x] Customer picker sheet with inline + New customer
- [x] Credit requires a customer (inline error, disabled button)
- [x] Save sale + sale_items + ledger debit in one transaction
- [x] Thank you screen: due card, WhatsApp bill link, New Sale, sync error with Retry

## Phase 5: Customers and debit
- [x] Customer list with search, filters, total due
- [x] Customer detail: balance card, history timeline with running balance
- [x] Record payment sheet (cannot exceed balance without an Advance warning)
- [x] Repeat last order into a new cart at current prices, with a price-changed note
- [x] Remind sheet (WhatsApp, editable preview, disabled without phone)
- [x] Balance recompute check from ledger

## Phase 6: Reports and control
- [x] Reports: date range, staff filter, totals, mode cards, due card, top items chart with text labels, sales by staff, CSV export
- [x] Sales log with filters, voided shown with strikethrough
- [x] Sale detail and Void sheet (reason required, debit reversal warning)
- [x] WhatsApp and bill settings with live preview
- [x] Printer settings screen (marked Coming later)

## Phase 7: Quality pass
- [x] Accessibility pass: labels, dialog names, focus order, screen reader check, 200% zoom
- [x] Test Malayalam product names on Sale, Products and Cart
- [ ] Test on a real Android phone: safe areas, 360x640 sheets, one-handed use *(verified in Chrome 360×640 & 320×640 emulation; physical Android checklist ready in `HANDOVER.md`)*
- [x] Performance: image sizes, lazy loading, loading skeletons
- [x] Tablet and landscape counter layout
- [x] Deploy, backups, owner handover notes

## Later (not now)
- Android app (Flutter), Bluetooth scale and printer, stock and wastage tracking, multi-store switcher, GST bills

## Log
- 2026-12-20: Phase 0 Task 1 — Scaffolded Next.js 16.5.3 + TS + Tailwind v3, PWA manifest/icons, viewport-fit=cover, Vitest/RTL, strict jsx-a11y ESLint rules; typecheck, lint, test, build pass; ecc-code-reviewer & ecc-react-reviewer approved.
- 2026-12-20: Phase 0 Task 2 — Initialized local Supabase (`supabase init`), `.env.example`, Zod v4 `httpUrl` env validation, and browser/server SSR helpers; 8 tests, typecheck, and lint pass; ecc-code-reviewer & ecc-typescript-reviewer reviewed and fixes applied.
- 2026-12-20: Phase 0 Task 3 — Verified root folder structure (`app/`, `lib/`, `components/`, `supabase/migrations/`, `design/`).
- 2026-12-20: Phase 0 Task 4 — Extracted Stitch reference HTML/docs and 6 deduplicated product PNGs into `design/` (excluded from tsc, eslint, Vitest, Next build).
- 2026-12-20: Phase 0 Task 5 — Ported all colors, typography, spacing, radii, motion, and elevation tokens from `design.md` YAML into `app/globals.css` and `tailwind.config.ts`; ecc-code-reviewer approved.
- 2026-12-20: Phase 0 Task 6 — Self-hosted `@fontsource-variable/inter` and `@fontsource/noto-sans-malayalam` in `app/layout.tsx`, configured `lucide-react` and local `product-placeholder.svg`; typecheck, lint, test, and build pass.
- 2026-12-20: Phase 0 Task 7 — Added global `focus-visible` ring, safe-area padding helpers, `.text-display-lg` `tnum`, `.malayalam-text` line-height, `cn`, and integer `en-IN` paise/grams formatters (`lib/format.ts`, 10 tests); ecc-code-reviewer & ecc-typescript-reviewer approved.
- 2026-12-20: Phase 0 Task 8 — Built and tested all 12 base UI components (`components/ui/*`) plus `useDialogFocus`; typecheck, lint, 17 test files (40 tests), and `next build` pass; ecc-a11y-architect, ecc-react-reviewer & ecc-code-reviewer approved.
- 2026-12-20: Phase 1 Task 1 — Created migration `20261220100542_core_catalog_and_staff.sql` (`stores`, `staff`, `categories`, `products`, `price_history` with RLS enabled, composite FKs, role permission constraints, and automatic `price_history` trigger).
- 2026-12-20: Phase 1 Task 2 — Created migration `20261220100611_sales_and_ledger.sql` (`customers`, `sales`, `sale_items`, `ledger_entries`, append-only/void-only triggers, credit-requires-customer constraint, and computed `customer_balances` view + `get_customer_balance` function).
- 2026-12-20: Phase 1 Task 3 — Created migration `20261220100646_indexes.sql` adding indexes on `store_id`, `created_at`, `customer_id`, all FKs, and single-debit/single-reversal partial unique indexes.
- 2026-12-20: Phase 1 Task 4 — Created migration `20261220100657_rls_helpers.sql` (`current_store_id()`, `current_staff_id()`, `current_staff_role()`, `has_permission(text)`) with `SECURITY DEFINER`, fixed `search_path`, active-staff checks, and least-privilege grants.
- 2026-12-20: Phase 1 Task 5 — Created migration `20261220100712_rls_policies_and_storage.sql` with least-privilege grants, store/role/permission RLS policies, product price-edit guard, and private store-scoped `product-images` bucket.
- 2026-12-20: Phase 1 Task 6 — Created `supabase/seed.sql` with demo store (`Malabar Poultry`), owner, manager, cashier, 4 categories, 5 sample products (with Malayalam names), and 3 sample customers; verified via local `supabase start`.
- 2026-12-20: Phase 1 Task 7 — Created pgTAP suite `supabase/tests/01_rls_and_invariants_test.sql` (39 tests covering cross-store RLS/storage isolation, composite FKs, cashier/manager permission blocks, deactivated staff lockout, append-only/void triggers, price/total integrity, credit-requires-customer constraint, price_history trigger, and computed ledger balance); `supabase test db` (39/39) and `supabase db lint --local` pass; `ecc-database-reviewer` (APPROVE) and `ecc-security-reviewer` (WARNING — Phase 1 fixes verified, Phase 2/4 RPC gates tracked) reviewed.
- 2026-12-20: Phase 2 Task 1 — Built private PIN auth migrations (`private.staff_pins`, `private.auth_attempts`, `service_role` RPCs), scrypt/pepper verification, rate-limited `/api/auth/pin-login` & `/api/auth/logout`, and `LoginForm` (`/login`); `supabase test db` (41/41), `typecheck`, `lint`, `vitest` (23 files, 61 tests), and `next build` pass; `ecc-a11y-architect`, `ecc-react-reviewer`, and `ecc-security-reviewer` approved.
- 2026-12-20: Phase 2 Task 2 — Created atomic `admin_create_store_with_owner` + signup rate-limit migration (`20261220105000_owner_signup_rpc.sql`), `validateJsonPostOrigin` CSRF guard, `/api/auth/owner-signup`, and 2-step `OwnerSignupForm` (`/signup`); 41 pgTAP tests, 25 Vitest files (70 tests), `typecheck`, `lint`, and `next build` pass; `ecc-react-reviewer`, `ecc-a11y-architect`, and `ecc-security-reviewer` approved.
- 2026-12-20: Phase 2 Task 3 — Built `proxy.ts` Next.js 16 auth middleware, role/permission helpers (`lib/auth/permissions.ts`, `lib/auth/session.ts`), `AppShell`, `BottomNav`, `NoPermission`, `LogoutButton`, `RoleBadge`, and route shells (`/`, `/sell`, `/customers`, `/products`, `/reports`, `/more`); `typecheck`, `lint`, `vitest` (28 files, 82 tests), and `next build` pass; `ecc-security-reviewer`, `ecc-react-reviewer`, and `ecc-a11y-architect` approved.
- 2026-12-20: Phase 2 Task 4 — Created atomic `admin_create_staff_with_pin` RPC + pgTAP suite (`20261220111000_staff_invite_rpc.sql`, `02_staff_invite_rpc_test.sql`), owner-only staff invite/update/PIN-reset API routes, loading boundaries, `/staff` & `/staff/[id]` views, `InviteStaffSheet`, and `StaffDetailClient`; 45 pgTAP tests, 34 Vitest files (103 tests), `typecheck`, `lint`, and `next build` pass; `ecc-security-reviewer`, `ecc-react-reviewer`, and `ecc-a11y-architect` approved.
- 2026-12-20: Phase 2 Task 5 — Built owner-only `POST /api/staff/[id]/deactivate` (Auth ban before soft-deactivate with `.select("id").single()` guard and unban compensation), `proxy.ts` 401 JSON handling for `/api/*`, `Deactivate staff` `Dialog` in `StaffDetailClient` (draft reset, `saveAlertRef` focus, responsive 1/2-col footer), `malayalam-text` on `Dialog` title, and tests; `typecheck`, `lint`, `vitest` (35 files, 113 tests), and `next build` pass; `ecc-a11y-architect`, `ecc-react-reviewer`, and `ecc-security-reviewer` approved.
- 2026-12-20: Phase 2 Task 6 — Built owner-only `/store` (`StoreDetailsForm`, `PATCH /api/store`, `lib/store/*`) and all-role `/profile` (`ProfileClient`, `POST /api/auth/change-pin` with scrypt verification + lockout failure tracking), loading skeletons (`role="status"`), grapheme-safe `getStaffInitials`, `malayalam-text` on `AppShell` subtitle, exact JSON media-type check in `request-guard.ts`, and tests; `typecheck`, `lint`, `vitest` (40 files, 135 tests), and `next build` pass; `ecc-react-reviewer`, `ecc-security-reviewer`, and `ecc-a11y-architect` approved.
- 2026-12-20: Phase 3 — Built WebP <= 100 KB image pipeline (`lib/catalog/image-pipeline.ts`, `signed-images.ts`, `POST /api/products/image` with `Content-Length`/FourCC/UUID guards, `ProductImagePicker`), category manager (`/products/categories`, `/api/categories*`, Move Up/Down keyboard reorder, delete blocked with products), products list/create/edit (`/products`, `/products/new`, `/products/[id]`, `/api/products*`, price confirmation `BottomSheet`, read-only locked price & unit without `edit_price` + DB migration `20261220113000_guard_product_unit_permission.sql`), price history (`/products/[id]/history`), and `Chip`/`SegmentedControl`/`Switch`/`BottomSheet` polish; 45 pgTAP tests, 0 DB lint errors, 49 Vitest files (160 tests), `typecheck`, `lint`, and `next build` pass; `ecc-security-reviewer`, `ecc-react-reviewer`, and `ecc-a11y-architect` approved.
- 2026-12-20: Phase 4 — Built atomic idempotent `create_sale` RPC (`20261220114500_create_sale_rpc.sql`, `20261220120500_create_sale_idempotency_and_hardening.sql`, `03_create_sale_rpc_test.sql`), `POST /api/sales`, `POST /api/customers`, `/sell` (`SellClient` with safe-area `CartBar`, 64px `Checkout`, 2-col grid, `WeightEntrySheet` with pinned line total & `Add to cart`, `CustomerPickerSheet` with inline `+ New customer`, `CartSheet` with permission-gated discount, Cash/UPI/Credit/Split, live due, Credit+Walk-in guard, idempotency key), and `/sell/thank-you/[id]` (`ThankYouClient` with due card, WhatsApp bill link, `Balance unavailable` guard, Print, `New Sale`, sync error `Retry`); 53 pgTAP tests, 0 DB lint errors, 54 Vitest files (172 tests), `typecheck`, `lint`, and `next build` pass; `ecc-a11y-architect`, `ecc-security-reviewer`, and `ecc-react-reviewer` approved.
- 2026-12-20: Phase 5 — Built idempotent `record_customer_payment` & full-table `get_customer_ledger_summary` RPCs (`20261220123000_record_payment_rpc.sql`, `04_record_payment_rpc_test.sql`), `lib/customers/{validation,queries}.ts`, `PATCH /api/customers/[id]`, `POST /api/customers/[id]/payments`, duplicate-phone `409` handling in `POST /api/customers`, `/customers` (`CustomersListClient` + `CustomerFormSheet`), `/customers/[id]` (`CustomerDetailClient` with balance recompute check, IST date-grouped running balance timeline, `RecordPaymentSheet` with advance warning confirmation & ₹10L cap, `RemindCustomerSheet` with live editable WhatsApp link), and `Repeat last order` integration in `/sell` (`SellClient` at current prices with price-changed/skipped/inactive-customer notices); 70 pgTAP tests, 0 DB lint errors, 62 Vitest files (197 tests), `typecheck`, `lint`, and `next build` pass; `ecc-security-reviewer`, `ecc-react-reviewer`, and `ecc-a11y-architect` approved.
- 2026-12-20: Phase 6 — Built atomic `void_sale` RPC (RLS-safe plain SELECT, `IF NOT FOUND` guard, duplicate-reversal check, 200-char note cap), server-side `get_sales_report` RPC (367-day cap), `stores` WhatsApp template columns + length check, `has_permission('view_reports')` SQL alignment (`20261220130000_phase6_reports_and_void.sql`, `05_void_sale_and_reports_test.sql`), `lib/reports/{validation,queries}.ts`, `POST /api/sales/[id]/void`, paginated formula-injection-safe CSV export `GET /api/reports/export` (UTF-8 BOM, up to 10k rows), owner-only `PATCH /api/store/whatsapp`, `/reports` (`ReportsClient`), `/reports/sales` (`SalesLogClient` with voided strikethrough & custom range preserved), `/reports/sales/[id]` (`SaleDetailClient` + `VoidSaleSheet`), `/more/whatsapp` (`WhatsAppSettingsForm` with live previews), and `/more/printer` (`Coming later`); 87 pgTAP tests, 0 DB lint errors, 70 Vitest files (214 tests), `typecheck`, `lint`, and `next build` pass; `ecc-a11y-architect`, `ecc-react-reviewer`, and `ecc-security-reviewer` approved.
- 2026-12-20: Phase 7 — Fixed `staff!sales_store_staff_fkey(name)` embed in `lib/sales/queries.ts` (verified live in checkout→thank-you E2E), swept remaining Phase 5/6 a11y/UI polish (`app/more/page.tsx` rows, `RemindCustomerSheet` hint ID, `RecordPaymentSheet` trailing-dot error, `CustomerFormSheet` notes ARIA linkage, `CartSheet` invalid-discount border & split `Wallet` icon, `BottomSheet` body scroll lock & disabled close styling, `app/customers/[id]/page.tsx` `uuidParamSchema`), added responsive tablet/landscape counter layouts (`AppShell`, `BottomNav` dynamic `--bottom-nav-height`, `SellClient`, `ProductsListClient`, `CustomersListClient`, `SalesLogClient`, `ReportsClient`), added `components/sales/MalayalamNames.test.tsx`, installed `@playwright/test` with `playwright.config.ts` & `e2e/quality-pass.spec.ts` (PWA, `viewport-fit=cover`, Malayalam names, 320/360/200%-zoom/1024×768 checks), and wrote `HANDOVER.md`; 87 pgTAP tests, 0 DB lint errors, 71 Vitest files (217 tests), `typecheck`, `lint` (0 errors), `next build`, and 2/2 Playwright Chrome E2E tests pass.
- 2026-12-20: Prod Signup Fix — Diagnosed `401 UNAUTHORIZED_INVALID_API_KEY` (`iss: "supabase-demo"` in `SUPABASE_SERVICE_ROLE_KEY`) on `/api/auth/owner-signup`; updated `lib/supabase/env.ts` & `lib/supabase/admin.ts` to reject `supabase-demo` JWTs on remote URLs and fall back to Vercel Supabase integration keys (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY`), hardened `owner-signup` error logging/`503` handling + `OwnerSignupForm` `ErrorRetry` states, and added regression tests.
- 2026-12-23: UI Audit Phases 1–3 (`ui-audit-2026-12-23`) — Audited all screens, 3 roles, states, 5 viewports (`360x640`–`1024x768`), `200%` zoom, keyboard navigation, `@axe-core/playwright`, and `:3100` CDP Slow-4G timings against synthetic local audit dataset (`supabase/audit-data.sql`); wrote `docs/ui-audit-2026-12-23.md` (`26` findings, `5` batches).
- 2026-12-23: Batch 1 (`F-01`, `F-03`, `F-06`, `F-16`, `F-18`) — Fixed `PGRST201` ambiguous `ledger_entries->sales` FK in `lib/customers/queries.ts` (unblocking Customer Detail, Record Payment, Repeat Last Order, and Remind on WhatsApp), fixed `360px` BottomNav `"Customers"` truncation at `12px`, changed ₹0 dues card on Reports to `success-container`, enforced `48px` minimum width on `SegmentedControl` (+ `CartSheet` ARIA polish), unified `formatPaymentMode`/`formatIstTime` cleanly without CSS `capitalize`, and archived before/after screenshots under `design/screenshots/changes/`. Verified with Vitest (`72` files, `229` tests), `typecheck`, `lint`, Playwright E2E (`3/3` on `:3100`), Slow-4G Customer Detail transition (`850 ms`) + Tasks (d)/(e) (`4 taps / 1.13s`, `3 taps / 1.06s`), and ECC `a11y-architect`, `react-reviewer`, and `code-reviewer`.
- 2026-12-23: Housekeeping + Batch 2 (`F-04`, `F-05`, `F-07`) — Added local-only `npm run db:reset-audit` script (`scripts/reset-audit-db.mjs` with CI/Vercel + `127.0.0.1`/`localhost` guards); moved `CartSheet` focus to `"Back to products"` when removing the last item (`Button.tsx` `ref` prop); compacted `BottomSheet`, `NumberPad`, `WeightEntrySheet`, and `RecordPaymentSheet` so all 12 `64px` keypad keys, pinned readout/amount, and pinned primary button fit within strict `90dvh` (`576px`) at `360x640` with linear DOM/focus order (`F-04`); added tap-to-fill per-product `"Last: X"` weight chip via validated integer `sessionStorage` without auto-fill or auto-add (`F-05`); added `AppShellSkeleton` across all `16` `loading.tsx` boundaries plus `ThankYouLoading` matching `APP_SHELL_CONTAINER_WIDTH`, red header, and bottom dock with `sr-only` `role="status"` inside `<main>` (`F-07`). Archived before/after screenshots in `design/screenshots/changes/F-04/`, `F-05/`, `F-07/`. Verified on `:3100` (`73` Vitest files / `253` tests, `tsc`, `lint` 0 errors, `next build`, `3/3` Playwright E2E, `0` axe violations on both keypad sheets, Task (a) `5 taps / 0.36s` with chips and `8 taps / 0.47s` on keypad) and resolved ECC `a11y-architect`, `react-reviewer`, and `code-reviewer` findings.
- 2026-12-23: Batch 3 (`F-02`) — Designed (`docs/design-f02-bill-numbers.md`) and built locally sequential per-store `B-000123` bill numbers (`supabase/migrations/20261223131500_sequential_bill_numbers.sql`): isolated `store_bill_counters` table (zero client grants), `sales.bill_no` (`NOT NULL`, `> 0`, `unique (store_id, bill_no)`), migration-transaction-only append-only backfill with pre/post MD5 checksum verification and immediate strict trigger restoration, hardened `SECURITY DEFINER` `assign_sale_bill_no()` trigger (`set search_path = ''`, cross-tenant `42501` check, client-supplied `bill_no` `42501` rejection), and late per-store `pg_advisory_xact_lock` + post-lock `READ COMMITTED` idempotency check in `create_sale`. Updated `/api/sales`, `formatBillNumber`, Thank You, WhatsApp bill, Sales Log & numeric search, Sale Detail, `VoidSaleSheet`, CSV export, Customer Detail ledger timeline, `audit-data.sql`, pgTAP (`6` files / `103` tests), `scripts/test-bill-no-concurrency.mjs` (`20` parallel connections, `0` deadlocks), and `e2e/bill-numbers.spec.ts`. Verified locally (`supabase db reset --local`, `103/103` pgTAP, `db lint`, `73` Vitest files / `258` tests, `tsc`, `lint` 0 errors, `next build`, `4/4` Playwright E2E on `:3100`) and addressed ECC `database-reviewer` (`APPROVE`) + `security-reviewer` (`APPROVE`) LOW notes; held back from production pending owner approval.

## Decisions
- **Stitch exports (`design/`):** Extract `Desgin_Time/stitch_pos_design_system_development.zip` into `design/` as reference only. No screen PNGs exist, so use each screen's `code.html` as a layout guide only. Keep one copy of each unique product image (do not duplicate the 6 large PNGs). Exclude `design/` from `tsc`, `eslint`, Vitest, and the Next.js build.
- **ECC vs Project Rules:** Project rules override ECC wherever they disagree. Ignore ECC `design-quality.md` anti-Material directives; `design.md` is the design authority (Material 3, fixed radii, light theme only).
- **Library approval:** ECC's "adopt existing libraries" means propose and ask first; do not install anything unapproved. Approved packages: current stable `next` (check at install time), `tailwindcss@3` with `tailwind.config.ts`, `@fontsource-variable/inter`, `@fontsource/noto-sans-malayalam`, `lucide-react`, `vitest`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `@supabase/supabase-js`, `@supabase/ssr`, `zod` (and `playwright` in Phase 7).
- **Naming:** React components use `PascalCase.tsx`. Hooks, utils, and lib files use `kebab-case.ts`.
- **Rules vs Layout:** `design.md` wins on rules (colors, accessibility, safe areas, sheets). Stitch HTML wins on layout. Ask only if a layout would break a rule.
- **Supabase:** Run local `supabase init` and create `.env.example` in Phase 0. Connect a real Supabase project at the start of Phase 1. Never commit keys or put them in chat; use `.env.local`.
- **Measured Task (a) speed (2026-12-23, `http://localhost:3100` production build, `360x640`):** Fewest taps wins without removing confirmation or auto-adding items. One item by weight (from product tile tap to completed `/sell/thank-you/[id]` receipt) takes **5 taps** (`0.17s` UI flow / `0.36s` total to receipt) using a quick-weight chip or the per-product `"Last: X"` chip, and **8 taps** (`0.27s` UI flow / `0.47s` total to receipt) when keying a 4-key weight such as `1.25 kg` on the numeric keypad.
