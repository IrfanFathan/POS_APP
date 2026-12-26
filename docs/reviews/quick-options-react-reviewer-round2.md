# React Review Report — Quick Options & Entry Mode

**Verdict:** **Block** (2 HIGH issues, 3 MEDIUM issues; 0 CRITICAL issues)

> **Verification scope:** Static review of the diff, design docs, migrations, tests, and surrounding `.tsx`/`.ts` files (no shell execution tool was available in this session to run `npm run lint`, `tsc --noEmit`, or Vitest/Playwright directly). By inspection of [eslint.config.mjs](file:///home/irfan/develop/POS_APP/eslint.config.mjs#L1-L36), the project extends `eslint-config-next/core-web-vitals` (which configures `eslint-plugin-react-hooks`) and enables `jsx-a11y/*` rules as errors.

---

## HIGH Findings

[HIGH] Missing `aria-live="polite"` on `Line total` and Weight/Count quantity readout
File: [components/sales/WeightEntrySheet.tsx](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L462-L582)
Issue: In `WeightEntrySheetInner`, `aria-live="polite"` was removed from both the `quantity-display` container and the footer `Line total` container, leaving only `derived-quantity-live` (rendered solely in `Amount` mode) as a live region.
Why: Screen reader users tapping quick weight/count chips or numeric keypad keys receive no spoken feedback for the updated weight/quantity or line total, regressing WCAG 2.1 AA live status feedback and violating `design.md` ("Live totals, due balances and the weight total use aria-live=\"polite\"").
Fix: Restore `aria-live="polite" aria-atomic="true"` on the `Line total` container (lines 557–582), and keep a polite live announcement for the non-amount `quantity-display` readout (lines 464–486).

[HIGH] `OrderCollectPaymentSheet` Bill Preview miscalculates amount-mode open order lines
File: [components/orders/OrderCollectPaymentSheet.tsx](file:///home/irfan/develop/POS_APP/components/orders/OrderCollectPaymentSheet.tsx#L176-L187)
Issue: `previewInvoice` omits `entryMode` and `lineTotalPaise` and passes `finalQuantity ?? plannedQuantity` as `quantity` to `buildInvoicePreviewData`, even when `item.entryMode === "amount"`.
Why: When an open order includes an amount-mode line whose butcher-weighed `finalQuantity` differs from the derived target `plannedQuantity` (e.g. ₹200 ordered at ₹220/kg -> `plannedQuantity = 909`, `finalQuantity = 950`), `buildInvoicePreviewData` falls back to `entryMode: "weight"` and recalculates `lineTotalPaise` as ₹209 instead of ₹200, causing Bill Preview and its WhatsApp preview text to disagree with `order.totalPaise` and the completed sale receipt.
Fix: Pass `entryMode: item.entryMode`, `lineTotalPaise: item.lineTotalPaise`, and `quantity: item.entryMode === "amount" ? item.plannedQuantity : item.pricingBasis === "live_weight" ? item.plannedQuantity : (item.finalQuantity ?? item.plannedQuantity)` (and extend `buildInvoicePreviewData` in [lib/invoice/template.ts](file:///home/irfan/develop/POS_APP/lib/invoice/template.ts#L118-L160) to forward `actualWeightG` for amount-mode open order previews). Also show the amount-mode target/weighed summary in the items list at [components/orders/OrderCollectPaymentSheet.tsx](file:///home/irfan/develop/POS_APP/components/orders/OrderCollectPaymentSheet.tsx#L380-L401).

---

## MEDIUM Findings

[MEDIUM] Disabled `"Amount (₹)"` explanatory hint is not associated via `aria-describedby`
File: [components/sales/WeightEntrySheet.tsx](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L438-L458)
Issue: `amountDisabledHintId` is created with `useId()` and placed on `<p id={amountDisabledHintId}>Set a price per kg to bill by amount</p>`, but is never wired to `SegmentedControl` or the disabled `"Amount (₹)"` radio button.
Why: Assistive technology inspecting the `"Entry mode"` radiogroup when `pricePaise === 0` cannot programmatically discover why `"Amount (₹)"` is disabled.
Fix: Support `ariaDescribedBy?: string` in [components/ui/SegmentedControl.tsx](file:///home/irfan/develop/POS_APP/components/ui/SegmentedControl.tsx#L14-L70) and pass `!canUseAmountMode ? amountDisabledHintId : undefined` from `WeightEntrySheetInner`.

[MEDIUM] Duplicate `"POS chip preview"` accessible list names when multiple editors render
File: [components/catalog/QuickOptionsEditor.tsx](file:///home/irfan/develop/POS_APP/components/catalog/QuickOptionsEditor.tsx#L357)
Issue: Every `QuickOptionListEditor` renders `<ul aria-label="POS chip preview">` with the same static label, resulting in 2 identical list labels on `ProductEditForm` (`kg` products) and 3 on `StoreDetailsForm`.
Why: Screen reader users navigating by lists cannot distinguish which preview list corresponds to weights, amounts, or counts.
Fix: Use a unique label derived from `title`, e.g., `aria-label={`${title} preview`}`.

[MEDIUM] `ProductEditForm` exceeds 200 lines and re-prompts clear confirmation on stale `initialProduct`
File: [components/catalog/ProductEditForm.tsx](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.tsx#L603-L710)
Issue: `ProductEditForm` is 874 lines long, and `hasSavedCustom` (`initialProduct?.useStoreQuickDefaults === false || ...` at line 619) remains `true` after the user confirms `"Clear & use store defaults"` until the form is saved, causing a redundant re-prompt if they toggle OFF and ON again before saving.
Why: Large monolithic form components hinder maintainability, and checking stale `initialProduct` state triggers an unnecessary confirmation dialog when local state already equals store defaults.
Fix: Extract the `"Quick options"` section and its confirmation `Dialog` (lines 603–710 and 842–871) into a focused subcomponent, and trigger confirmation only when local custom lists differ from `effectiveStoreDefaults` (or track an explicit `pendingClearConfirmed` / dirty custom state).

---

## Passed Checks (No Issues Found)

- **Hook Rules & Dependencies:** No conditional hooks, no direct state mutations, and `useMemo`/`useEffect` dependency arrays and cleanups (`SellClient` `feedbackTimerRef` cleanup, `StoreDetailsForm` `savedOverride` pattern, `SellPage` `key={sellKey}` reset) are sound.
- **RSC / Client Boundaries & Security:** `app/products/[id]/page.tsx`, `app/products/new/page.tsx`, `app/sell/page.tsx`, and `app/store/page.tsx` fetch via server queries and pass serializable props to Client Components; no `dangerouslySetInnerHTML`, no `NEXT_PUBLIC_*` secrets, and `sessionStorage` (`pos_last_entry_v1`) stores only strictly validated draft integers.
- **Invoice, WhatsApp & Reports Parity:** `ThankYouClient`, `SaleDetailClient`, `CartSheet`, `InvoiceTemplate`, `buildWhatsAppInvoiceText`, and `ReportsClient` correctly preserve `entryMode === "amount"` fixed totals and `~` / `"about ..."` accessible labels.
