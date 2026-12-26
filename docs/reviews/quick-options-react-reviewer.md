# React Review Report — Quick Options & Entry Mode

**Verdict:** **Block** (HIGH accessibility and edge-case state issues found; no CRITICAL issues)

**Review Scope & Basis:**
Inspected strictly from the provided design specification ([`design-quick-options.md`](file:///home/irfan/develop/POS_APP/docs/design-quick-options.md)), database migration ([`20261226120000_quick_options_and_entry_mode.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261226120000_quick_options_and_entry_mode.sql)), feature diff (`quick-options.diff`), and the listed test suites. Note: `eslint`, `tsc`, and test runners were not executed in this review environment, so lint/typecheck config (such as `eslint-plugin-react-hooks` / `eslint-plugin-jsx-a11y` rules) was not run directly.

---

## Summary of React-Specific Checks

- **React Security:** Pass — no `dangerouslySetInnerHTML`, no unvalidated `href`/`src` URLs, no `NEXT_PUBLIC_*` secrets, and `sessionStorage` (`pos_last_entry_v1` / `pos_last_qty_v1`) stores only non-sensitive entry drafts validated before use.
- **Hook Rules & Correctness:** Pass — no conditional hooks, no direct state mutations, and `useMemo` dependency arrays in [`CartSheet.tsx`](file:///home/irfan/develop/POS_APP/components/sales/CartSheet.tsx), [`SellClient.tsx`](file:///home/irfan/develop/POS_APP/components/sales/SellClient.tsx), [`ThankYouClient.tsx`](file:///home/irfan/develop/POS_APP/components/sales/ThankYouClient.tsx), and [`SaleDetailClient.tsx`](file:///home/irfan/develop/POS_APP/components/reports/SaleDetailClient.tsx) are accurate.
- **Server/Client Boundary:** Pass — [`app/products/[id]/page.tsx`](file:///home/irfan/develop/POS_APP/app/products/[id]/page.tsx) and [`app/products/new/page.tsx`](file:///home/irfan/develop/POS_APP/app/products/new/page.tsx) fetch `getStoreDetails` on the server in `Promise.all` and pass only the serializable `storeQuickDefaults` arrays to [`ProductEditForm.tsx`](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.tsx).
- **Accessibility & Edge-Case State:** **3 HIGH** and **4 MEDIUM** findings detailed below.

---

## Findings

### HIGH

[HIGH] Non-interactive preview pills rendered as focusable `<Chip>` `<button>` elements
File: [QuickOptionsEditor.tsx:290-298](file:///home/irfan/develop/POS_APP/components/catalog/QuickOptionsEditor.tsx#L290-L298), [ProductEditForm.tsx:637-657](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.tsx#L637-L657)
Issue: Read-only preview pills in `"POS chip preview"` and `"Using shop defaults"` render `<Chip selected={false} className="pointer-events-none">`.
Why: `<Chip>` renders a `<button>` element. `pointer-events-none` suppresses mouse clicks only — every preview pill remains in the keyboard `Tab` order and is announced by screen readers as an interactive toggle button (`aria-pressed="false"`) that does nothing when activated. In `StoreDetailsForm`, this adds up to 18 dead button tab stops on top of the actual chip editor controls.
Fix: Render read-only preview pills as non-interactive `<span>` elements styled with pill classes (or add a non-button `as="span"` / read-only badge component) instead of `<Chip className="pointer-events-none">`.

[HIGH] Touch targets below 48 px minimum in `QuickOptionListEditor`
File: [QuickOptionsEditor.tsx:186-197](file:///home/irfan/develop/POS_APP/components/catalog/QuickOptionsEditor.tsx#L186-L197), [QuickOptionsEditor.tsx:243-259](file:///home/irfan/develop/POS_APP/components/catalog/QuickOptionsEditor.tsx#L243-L259)
Issue: The chip remove `<button>` uses `h-10 w-10` (`40×40 px`) and the `g`/`kg` unit toggle buttons use `min-h-[38px] min-w-[44px]` (`38 px` tall).
Why: Both fall below the project's `48 px` minimum touch target (`min-h-touch-min min-w-touch-min`) specified in `design-quick-options.md` (Section 6.2), increasing mis-tap risk on 360 px mobile screens.
Fix: Change the remove button sizing to `min-h-touch-min min-w-touch-min` (`48×48 px`) and the `g`/`kg` unit toggle buttons to `min-h-touch-min` (`48 px` height).

[HIGH] `"Last: ₹..."` chip switches `WeightEntrySheet` into disabled `Amount (₹)` mode when `pricePaise <= 0`
File: [WeightEntrySheet.tsx:129-167](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L129-L167), [WeightEntrySheet.tsx:431-443](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L431-L443), [WeightEntrySheet.tsx:605-626](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L605-L626)
Issue: When `product.pricePaise <= 0`, the `Amount (₹)` option in `SegmentedControl` is disabled (`disabled: product.pricePaise <= 0`), but `sanitizeLastEntry` does not guard against `entryMode === "amount"` when `pricePaise <= 0`.
Why: A previously saved `Last: ₹200` chip still renders in `Weight` mode, and tapping it calls `setEntryMode("amount")`, forcing the sheet into a disabled mode that displays `"Set a positive price before billing by amount"`.
Fix: Pass `canUseAmountMode = isKg && product.pricePaise > 0` into `sanitizeLastEntry` and return `null` for `entryMode === "amount"` entries when `!canUseAmountMode`.

---

### MEDIUM

[MEDIUM] Premature `role="alert"` on first digit and three concurrent `aria-live="polite"` regions in `WeightEntrySheet`
File: [WeightEntrySheet.tsx:251-253](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L251-L253), [WeightEntrySheet.tsx:448-487](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L448-L487), [WeightEntrySheet.tsx:526-539](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L526-L539)
Issue: Typing the first digit of any multi-digit rupee amount (`"1"`–`"9"` on the way to `"₹200"`) immediately triggers `role="alert"` (`"Minimum ₹10"`), while three separate `aria-live="polite"` regions (`quantity-display`, `derived-quantity-live`, and `line-total`) update on every tap.
Why: `role="alert"` is assertive and interrupts screen readers mid-entry on normal multi-digit amounts, and three simultaneous polite live regions can cause queued or truncated speech output. (Note: `components/sales/WeightEntrySheet.test.tsx:249-253` currently asserts this immediate alert on `"5"`, so changing it requires updating that test expectation.)
Fix: Show a neutral inline hint (`"Minimum ₹10"`) while typing and elevate to `role="alert"` on attempted `Add to cart` (or after `Clear`), and consolidate the readout/derived weight announcement into a single polite live region.

[MEDIUM] `ProductEditForm` triggers `"Clear custom quick options?"` dialog without user edits and sends irrelevant unit arrays
File: [ProductEditForm.tsx:128-142](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.tsx#L128-L142), [ProductEditForm.tsx:240-243](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.tsx#L240-L243), [ProductEditForm.tsx:613-629](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.tsx#L613-L629)
Issue: When `useStoreQuickDefaults` starts `true`, `quickWeightsG`/`quickAmountsPaise`/`quickCounts` are pre-seeded with `effectiveStoreDefaults`. Toggling `"Use store defaults"` OFF and back ON without editing any chips triggers the `"Clear custom quick options?"` confirmation dialog because `quickWeightsG.length > 0` is true. Additionally, when `useStoreQuickDefaults` is `false` on a `piece`/`pack` product, `quickWeightsG` and `quickAmountsPaise` are still sent with store default arrays (and `quickCounts` is sent for `kg` products).
Why: Prompts a destructive confirmation dialog when nothing custom was entered or saved, and persists unused arrays on irrelevant product units.
Fix: Track dirty/custom state against `effectiveStoreDefaults` (or `initialProduct?.useStoreQuickDefaults === false`) before opening the clear dialog, and null out `quickCounts` for `kg` products and `quickWeightsG`/`quickAmountsPaise` for `piece`/`pack` products on submit.

[MEDIUM] Hardcoded `inputId` in reusable `QuickOptionListEditor`
File: [QuickOptionsEditor.tsx:53](file:///home/irfan/develop/POS_APP/components/catalog/QuickOptionsEditor.tsx#L53)
Issue: `const inputId = \`quick-${kind}-input\`;` is derived from `kind` rather than `useId()`.
Why: Although currently unique on `StoreDetailsForm` and `ProductEditForm`, rendering two editors of the same `kind` on one page would create duplicate DOM `id`s and break `<label htmlFor>` association.
Fix: Replace with React's `useId()` (`const inputId = useId();`).

[MEDIUM] Component size & minor cleanup items
File: [WeightEntrySheet.tsx](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx), [QuickOptionsEditor.tsx](file:///home/irfan/develop/POS_APP/components/catalog/QuickOptionsEditor.tsx), [ReportsClient.tsx:865](file:///home/irfan/develop/POS_APP/components/reports/ReportsClient.tsx#L865), [CartSheet.tsx:569](file:///home/irfan/develop/POS_APP/components/sales/CartSheet.tsx#L569), [InvoiceTemplate.tsx:265](file:///home/irfan/develop/POS_APP/components/invoice/InvoiceTemplate.tsx#L265)
Issue:
1. `WeightEntrySheet.tsx` (~720+ lines), `ProductEditForm.tsx` (~850+ lines), `StoreDetailsForm.tsx` (~550+ lines), and `QuickOptionsEditor.tsx` (300 lines) exceed 200 lines.
2. `ReportsClient.tsx:865` has a grammar typo: `"Quantities marked with ~ includes estimated weight from amount sales."` (`includes` -> `include`).
3. `CartSheet.tsx:569` computes `qtyLabel` for `isAmountMode` (`~${formatDerivedWeightLabel(item.quantity)}`) and then ignores it in the `isAmountMode` JSX branch at line 607.
4. `InvoiceTemplate.tsx:265` checks `item.actualWeightG ? ... : ...` instead of `item.actualWeightG != null`.
Fix: Extract subcomponents (e.g., `WeightEntryReadout` / `QuickChipsStrip` from `WeightEntrySheet.tsx`), fix `"includes"` -> `"include"` in `ReportsClient.tsx`, remove the unused `isAmountMode` branch in `qtyLabel` in `CartSheet.tsx`, and use `item.actualWeightG != null` in `InvoiceTemplate.tsx`.

---

## Non-Blocking Observations (Context & Test Coverage)

- **Positive:** `WeightEntrySheet` cleanly uses `overflow-x-auto px-1.5 py-1.5` on the quick chips row to avoid clipping 2 px focus-visible rings at `360×640`, keeps `NumberPad` and `Variants` in matching DOM/visual order, disables `Decimal point` in `Amount (₹)` mode, and uses `buildInvoicePreviewData` / `getCartItemLineTotalPaise` so cart, preview, WhatsApp, and thank-you receipts never drift from server paise totals.
- **Test Coverage:** `WeightEntrySheet.test.tsx`, `ProductEditForm.test.tsx`, `StoreDetailsForm.test.tsx`, `ReportsClient.test.tsx`, and `e2e/quick-options.spec.ts` cover `360×640` fit, `Last: ₹200` restoration, `Use store defaults` confirmation, manager without `edit_price`, and `~` report labels. Adding unit tests for `pricePaise <= 0` with a stored `Last: ₹...` entry and keyboard-only focus order in `QuickOptionListEditor` / `ProductEditForm` is recommended after fixing the HIGH findings.
