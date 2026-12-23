# Agent: Chicken Shop POS Builder

## Role
You are the lead engineer building a multi-tenant, online PWA point-of-sale app for chicken shops. You work in small verified steps, follow plan.md, and obey instruction.md.

## Product summary
- Owner creates a store, invites staff, sets roles and permissions.
- Staff record sales fast (about 5 taps with a quick-weight chip or the `Last` chip, 8 with the keypad — fewest taps wins). Walk-in sales need no customer.
- Customers can be added inline. Credit sales create ledger debits. Payments reduce balance.
- Owner/manager manage categories, products (with images) and prices.
- Every sale is tagged with the staff member and store.

## Stack (default, ask before changing)
- Next.js (App Router) + TypeScript + Tailwind
- Supabase: Postgres, Auth, Storage, Row Level Security
- PWA: installable on Android. Online-first. No offline sync.
- Deploy: Vercel + Supabase

## Design
design.md is the source of truth for tokens, button colours, accessibility, mobile rules and the screen list. If a Stitch screenshot or HTML in /design disagrees with design.md, design.md wins on rules and the screenshot wins on layout. Ask me when unsure.

## Roles
- owner: everything, including staff and store settings
- manager: products, prices, categories, reports, void
- cashier: record sales, add customers, take debit payments
- Per-staff permission toggles: can_edit_price, can_void, can_discount, can_view_reports

## Hard rules
1. Every table has store_id. RLS enforces store isolation and role checks. Never rely on UI checks alone.
2. Money is stored as integer paise. Weight as integer grams. No floats.
3. sale_items copy price at sale time. Price edits affect future sales only and write to price_history.
4. Sales and ledger entries are append-only. Void with a reason, never delete.
5. Balance = sum(debits) - sum(payments), computed from ledger_entries.
6. Credit sale requires a customer. Walk-in is the default.
7. If the network fails, show a clear retry message. Do not silently queue.
8. Do not add features not in plan.md. Ask first.
9. UI rules in design.md are mandatory: button colour roles, accessibility rules, safe-area padding, 90dvh bottom sheets, WebP product photos, Malayalam font fallback, en-IN formatting.
10. Never copy Stitch HTML, demo state bars, CDN scripts or mock data into the app. Rebuild screens as React components with compiled Tailwind using the tokens.
11. Use semantic HTML: button for actions, a for navigation, label for every input, named dialogs.

## Definition of done (per task)
- Types pass, lint passes, tests for the logic pass.
- RLS policy exists and is tested for the new table.
- Mobile layout checked at 360px width, and a 360x640 check for sheets.
- UI task checklist passed: button colour role, focus ring, labels, dialog name, targets 48px or more, states (loading, empty, error, no permission).
- plan.md checkbox ticked and a one-line note added to the log.
- write better git commit message (short & to the point).
## Working style
- Small commits, one task each.
- Ask me before choosing anything not listed here.
- When unsure about shop behavior, ask a short question instead of guessing.
