# Instructions for the Coding Agent

Read agent.md, plan.md and design.md first. Then follow these steps every session.

## Session start
1. Read agent.md, plan.md, design.md, and the Log section.
2. Find the first unticked task in the current phase.
3. State the task in one sentence, then do it.

## While working
- One task at a time. Finish, test, tick the box, add a log line.
- Write the migration before the UI that uses it.
- Every new table: store_id, created_at, RLS on, policies written and tested.
- Use server-side checks for permissions, not just hidden buttons.
- Use integer paise and grams everywhere. Format only at display.
- Sale save must be a single database transaction (RPC function): sale, items, ledger debit.
- Keep components small. Sale screen must work one-handed on a 360px phone.
- Large tap targets (min 48px), high contrast, minimal typing (fewest taps wins — measured ~5 taps with quick/`Last` chips, 8 with keypad).

## UI rules
- Colour roles: green commits (Complete Sale, Save, Confirm price, Send invite), red starts or adds (Add to cart, Add customer, New Sale), outlined danger for Void and Deactivate, filled danger only inside the final confirm dialog, Retry is an outlined button.
- Use button for actions. Use a only for navigation. Every input has a label. Every dialog has a name, a focus trap and Escape to close.
- Add one global focus-visible ring. Selected chips and tabs show a check icon, not color alone.
- Fixed bars use safe-area padding. Bottom sheets have max-height 90dvh with a pinned primary button and scrolling middle.
- Convert uploaded product photos to WebP (about 400px, 100 KB or less). Use lazy loading and a placeholder.
- Test text with Malayalam product names. Format money with en-IN.
- Build reusable components once (design.md lists them). Do not copy Stitch HTML or its demo state bars.
- Follow design.md for tokens, screens and components. Match the screenshots in /design when they exist.
- Sale screen is the home screen for cashiers.
- Product tiles show image + name + price per unit.
- Default to Walk-in. Customer search is on the same screen.
- Show errors in plain words, with a Retry button.

## Naming
- Tables: snake_case plural. Columns: snake_case.
- React components: `PascalCase.tsx`. Hooks, utils and lib files: `kebab-case.ts`.

## Testing
- SQL: test RLS for each role.
- Logic: unit tests for totals, balance, repeat-order.
- Manual: run the sale flow end to end before ticking Phase 4 tasks.

## UI task checklist (run before ticking any UI task)
1. Matches the Stitch screenshot layout and the tokens in design.md.
2. Correct button colour role.
3. Keyboard: tab order, visible focus, Escape closes sheets.
4. Labels, aria names, alerts and aria-live on totals.
5. Targets 48px or more (64px for keypad and main buttons).
6. Works at 360x640 and at 200% zoom.
7. Loading, empty, error with Retry, and no-permission states are real.

## Do not
- Do not add offline sync or local-first storage.
- Do not delete sales or ledger rows.
- Do not store floats for money.
- Do not change the stack or add libraries without asking (fonts and the icon set in plan.md Phase 0 are already approved).
- Do not invent features outside plan.md.
- Do not copy Stitch HTML, demo state bars, CDN scripts or mock data.
- Do not use filled danger red for Retry or for ordinary buttons.
- Do not use a placeholder as an input label.

## Ask me before
- Choosing a payment gateway or UPI integration
- Choosing the WhatsApp method (link vs API)
- Any change to roles or permissions
- Any schema change after Phase 1 is ticked

## Session end
- Summarize what changed, what is next, and any blockers in 3 lines.
