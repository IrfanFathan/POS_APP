# Accessibility Architecture Review — Quick Options & Entry Mode (WCAG 2.2 AA)

- **Reviewer Role:** Senior Accessibility Architect (`a11y-architect`)
- **Target Feature:** Store/Product Quick Options & Dual `Weight` / `Amount (₹)` Entry Mode
- **Platform:** Responsive Web POS (360×640 mobile touch & keyboard/screen-reader desktop/tablet)
- **Standard:** WCAG 2.2 Level AA + Project 48 px Touch Target Standard (`min-h-touch-min`)
- **Materials Reviewed:**
  - [`docs/design-quick-options.md`](file:///home/irfan/develop/POS_APP/docs/design-quick-options.md)
  - [`supabase/migrations/20261226120000_quick_options_and_entry_mode.sql`](file:///home/irfan/develop/POS_APP/supabase/migrations/20261226120000_quick_options_and_entry_mode.sql)
  - Feature diff (`quick-options.diff`, 6,192 lines)
  - Tests: [`e2e/quick-options.spec.ts`](file:///home/irfan/develop/POS_APP/e2e/quick-options.spec.ts), [`WeightEntrySheet.test.tsx`](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.test.tsx), [`ProductEditForm.test.tsx`](file:///home/irfan/develop/POS_APP/components/catalog/ProductEditForm.test.tsx), [`StoreDetailsForm.test.tsx`](file:///home/irfan/develop/POS_APP/components/store/StoreDetailsForm.test.tsx), [`ReportsClient.test.tsx`](file:///home/irfan/develop/POS_APP/components/reports/ReportsClient.test.tsx), [`08_quick_options_test.sql`](file:///home/irfan/develop/POS_APP/supabase/tests/08_quick_options_test.sql), and unit/API tests.

---

## Executive Summary

**Overall Verdict:** **Conditionally Approved — Requires Remediation Before Merge**

The implementation demonstrates strong foundational accessibility awareness in several key areas: logical DOM/tab order in `WeightEntrySheet` (verified by unit tests), unclipped `2px` focus-ring padding on the horizontal chip scroll container (`px-1.5 py-1.5`), explicit `aria-label`s on remove/clear buttons, `aria-live="polite"` on the derived weight readout, `48×48 px` / `64 px` touch targets on the billing keypad, and `360×640` viewport fit assertions in Playwright.

However, the review identified **2 High-severity** and **6 Medium-severity** WCAG 2.2 AA and interaction-accessibility gaps—most notably **non-interactive preview chips exposed as focusable `<button>` elements (`pointer-events-none`)** in `QuickOptionsEditor` and `ProductEditForm`, **missing focus-visible indicators and suppressed browser outlines** in `QuickOptionsEditor`, **premature `role="alert"` interruptions on the first keystroke in `Amount (₹)` mode**, **missing explanatory text when `Amount (₹)` is disabled (`pricePaise === 0`)**, and **unpronounced `~` (tilde) prefixes** in screen readers on invoices and reports.

| Severity | Count | Summary |
|---|---:|---|
| **Critical / Blocker** | 0 | No complete keyboard traps or unlabelled primary CTAs found. |
| **High** | 2 | (1) Inert preview `<Chip className="pointer-events-none">` exposes up to 18 phantom buttons to keyboard/SR users; (2) `QuickOptionListEditor` suppresses `<input>` outline (`focus:outline-none` + 1px color change) and omits `focus-visible` rings on Remove & unit toggle buttons. |
| **Medium** | 6 | (3) Premature `role="alert"` mid-typing `"200"` + contradictory `"Enter whole rupees"` helper; (4) Missing disabled explanation for `Amount (₹)` when `pricePaise <= 0` (spec parity gap); (5) `40×40 px` Remove and `38 px` `g`/`kg` buttons fall below 48 px POS standard + focus loss when `atLimit` disables Add; (6) Missing `aria-invalid`, `aria-describedby`, upfront range hints, and section headings in `QuickOptionListEditor`; (7) `Last` chip mode-switch surprise inside `Quick weights`/`Quick amounts` group; (8) Screen readers skip/misread `~` in `InvoiceTemplate` and `ReportsClient`. |
| **Low / Polish** | 3 | Hardcoded `quick-${kind}-input` IDs, missing live confirmation when chips are added/removed, grammar/clarity polish in `ReportsClient` & `OrderWeightSheet`. |

---

## 1. Detailed Findings & Remediation Specifications

### Finding 1 (High): Read-Only Preview Chips Exposed as Focusable `<button>` Elements
- **Files:**
  - `components/catalog/QuickOptionsEditor.tsx` (`POS chip preview` block)
  - `components/catalog/ProductEditForm.tsx` (`Using shop defaults` block)
- **Observed Code:**
  ```tsx
  <Chip key={val} selected={false} className="pointer-events-none">
    {formatQuickOptionChip(kind, val, unitSuffix)}
  </Chip>
  ```
- **WCAG 2.2 Criteria Violated:**
  - **4.1.2 Name, Role, Value (A)** — Non-interactive visual previews are announced as interactive `button` controls (`aria-pressed="false"` / `button`).
  - **2.4.3 Focus Order (A)** — Keyboard and switch-access users must tab through up to **18 dead buttons** on `/store` (3 editors × up to 6 preview chips) and up to **9–12 dead buttons** on `/products/[id]` when `Use store defaults` is ON. CSS `pointer-events-none` only blocks mouse/touch events; it does not remove `<button>` from the tab order or accessibility tree.
- **Accessibility Tree Impact:** Screen reader announces `"100 g, button"` / `"₹100, button"`; activating `Enter` or `Space` does nothing.
- **Recommended Fix:** Render non-interactive preview chips as `<span>` (or `<ul>`/`<li>` badges) with matching pill styling, or add a non-interactive variant/prop (e.g., `as="span"` / `readOnly`) to `Chip` that does not render `<button>` or `tabIndex`.

---

### Finding 2 (High): Missing Focus Indicators & Suppressed Browser Outline in `QuickOptionListEditor`
- **File:** `components/catalog/QuickOptionsEditor.tsx`
- **Observed Code:**
  - Input: `focus:border-primary focus:outline-none` (suppresses native focus ring and relies solely on a 1px border color change).
  - Remove `<button>`: `inline-flex h-10 w-10 items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container hover:text-on-surface` (no `focus-visible:` outline/ring).
  - Weight unit toggle (`g` / `kg`): `min-h-[38px] min-w-[44px] rounded-sm px-sm text-label-md font-semibold` (no `focus-visible:` outline/ring).
- **WCAG 2.2 Criteria Violated:**
  - **2.4.7 Focus Visible (AA)** & **2.4.11 Focus Appearance (Minimum)**
  - **1.4.1 Use of Color (A)** — Input focus state is communicated only by a 1px border hue shift (`outline` -> `primary`).
- **Recommended Fix:**
  - On `<input>`: replace `focus:outline-none` with `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary` (or `focus:ring-2 focus:ring-primary/30`).
  - On Remove `<button>` and `g`/`kg` toggle `<button>`s: add `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary`.

---

### Finding 3 (Medium): Premature `role="alert"` on First Keystroke & Contradictory Helper Text in `Amount (₹)` Mode
- **File:** `components/sales/WeightEntrySheet.tsx`
- **Observed Code:**
  ```tsx
  if (isAmountMode && enteredAmountPaise > 0) {
    if (enteredAmountPaise < MIN_AMOUNT_ENTRY_PAISE) {
      amountDerivedError = `Minimum ${formatPaise(MIN_AMOUNT_ENTRY_PAISE)}`;
    }
    ...
  }
  ```
  Paired with:
  ```tsx
  <span data-testid="derived-quantity-live" aria-live="polite">
    {derivedAmountGrams > 0
      ? `about ${formatDerivedWeightLabel(derivedAmountGrams)}`
      : "Enter whole rupees"}
  </span>
  ```
  And footer `<p id={emptyHintId} role="alert"><span>{errorText}</span></p>`.
- **WCAG 2.2 Criteria Violated / UX Impact:**
  - **4.1.3 Status Messages (AA)** / **3.3.1 Error Identification (A):** When a cashier enters `₹200` or `₹500` on the keypad, the very first digit (`"2"` -> `₹2`) mounts `role="alert"` (`aria-live="assertive"`), interrupting VoiceOver/TalkBack mid-entry with `"Minimum ₹10"` and flashing a red error before the user has finished typing. (Notably, Weight mode explicitly avoided this via the prior comment *"Avoid flashing an error mid-entry"*).
  - **3.3.2 Labels or Instructions (A):** When `rawValue === "5"`, `derived-quantity-live` reads `"Enter whole rupees"` even though `5` is already whole rupees—contradicting the `"Minimum ₹10"` alert.
- **Note on Existing Tests:** [`e2e/quick-options.spec.ts`](file:///home/irfan/develop/POS_APP/e2e/quick-options.spec.ts#L114-L116) and [`WeightEntrySheet.test.tsx`](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.test.tsx#L252-L253) currently assert that tapping `"5"` immediately shows `role="alert"` `"Minimum ₹10"`.
- **Recommended Fix:**
  1. Show `"Enter whole rupees (min ₹10)"` when empty, and `"Below ₹10 minimum"` (non-alert neutral/polite helper) while `1..9` is typed—or keep `aria-live="polite"` during active typing and escalate to `role="alert"` only if the user presses `Add to cart` / `Enter` or blurs/pauses. (If immediate feedback is desired by product/test spec, use a polite status cue during typing rather than an assertive `role="alert"`.)
  2. When `enteredAmountPaise` is `100..900` (`₹1..₹9`), still display the math preview if `>= 1 g` (e.g., `"about 23 g (min ₹10)"`) or `"Minimum ₹10"` instead of `"Enter whole rupees"`.

---

### Finding 4 (Medium): Missing Explanatory Text When `Amount (₹)` Is Disabled (`pricePaise <= 0`)
- **Files:** `components/sales/WeightEntrySheet.tsx` vs. [`docs/design-quick-options.md`](file:///home/irfan/develop/POS_APP/docs/design-quick-options.md#L56)
- **Observed Code:**
  ```tsx
  {
    value: "amount",
    label: "Amount (₹)",
    disabled: product.pricePaise <= 0,
  }
  ```
- **WCAG 2.2 Criteria Violated:**
  - **3.3.2 Labels or Instructions (A)** & Cognitive Accessibility — Section 2.1 of the design spec required explanatory text (`"Set a price per kg to bill by amount"`) when `product.pricePaise === 0`, which was omitted in `WeightEntrySheet.tsx`. A cashier or screen reader user encountering a disabled `Amount (₹)` radio has no explanation for why it cannot be selected.
- **Recommended Fix:** Render `<p id={amountDisabledHintId} className="text-label-sm text-on-surface-variant">Set a price per kg to bill by amount</p>` when `isKg && product.pricePaise <= 0`, and associate it with the `SegmentedControl` via `aria-describedby`.

---

### Finding 5 (Medium): Sub-48 px Touch Targets & Focus Loss on `atLimit` in `QuickOptionListEditor`
- **File:** `components/catalog/QuickOptionsEditor.tsx`
- **Observed Code:**
  - Chip Remove `<button>`: `h-10 w-10` (**40×40 px**) inside a `min-h-touch-min` (`48 px`) wrapper.
  - Weight unit toggle (`g` / `kg`): `min-h-[38px] min-w-[44px]` (**38 px height**).
  - Input & `"Add ..."` button: `disabled={atLimit}` (`values.length >= 6`).
  - Remove button when last default remains: `disabled={disabled || blockDelete}` (`!allowEmpty && values.length <= 1`).
- **WCAG 2.2 & Project Standards:**
  - Passes **WCAG 2.2 SC 2.5.8 Target Size (Minimum)** (`24×24 px` + spacing), **but fails** the project's `48×48 px` (`min-h-touch-min`) POS touch target standard (`44×44 px` AAA SC 2.5.5).
  - **2.4.3 Focus Order (A):** When a user clicks `"Add amount"` (or presses `Enter`) to add the **6th** option, `atLimit` becomes `true`, immediately disabling both the `<input>` and `"Add ..."` `<Button>`. In browsers, disabling the currently focused control drops focus to `document.body`.
  - **3.3.2 / 4.1.2:** When `atLimit` disables the input/button or `blockDelete` disables the last chip's Remove button, there is no programmatically associated explanation (`aria-describedby`) telling screen reader users *why* the control is disabled.
- **Recommended Fix:**
  1. Increase Remove button to `h-12 w-12` (`48×48 px`, or `min-h-touch-min min-w-touch-min`) and unit toggle buttons to `min-h-touch-min min-w-touch-min`.
  2. When adding the 6th item via button click or `Enter`, move focus to the list heading/status message (`tabIndex={-1}`) and render a helper note (`id={limitHintId}`, `"Maximum 6 options reached. Remove one to add another."`) wired via `aria-describedby` on the disabled input/Add button.
  3. On `blockDelete`, expose `aria-describedby` pointing to `"Keep at least 1 store default option."`.

---

### Finding 6 (Medium): Incomplete Form Semantics, Error Linking, & Duplicate ID Risk in `QuickOptionListEditor`
- **File:** `components/catalog/QuickOptionsEditor.tsx`
- **Observed Issues:**
  1. `const inputId = \`quick-\${kind}-input\`;` — hardcoded ID instead of React `useId()`.
  2. `<input>` lacks `aria-invalid={Boolean(error)}` and `aria-describedby` linking it to `<p id={errorId} role="alert">` and an upfront format/range hint (e.g., `"1 g to 20 kg"`, `"Whole rupees, ₹10–₹10,000"`, `"Whole numbers, 1–1,000"`).
  3. Sub-section header `<span className="text-label-lg text-on-surface">{title}</span>` is a `<span>` instead of a semantic `<h3>` (under `<h2>Quick options</h2>` / `<h2>Default quick options</h2>`), preventing screen reader heading navigation between the three editors.
- **WCAG 2.2 Criteria:** **1.3.1 Info and Relationships (A)**, **3.3.1 Error Identification (A)**, **3.3.2 Labels or Instructions (A)**, **4.1.2 Name, Role, Value (A)**.
- **Recommended Fix:** Use `useId()` for `inputId`, `hintId`, `errorId`, and `headingId`; render `<h3 id={headingId}>`; show upfront range hints; set `aria-invalid={Boolean(error)}` and `aria-describedby` on `<input>`; and wire the chip list (`role="list"`) with `aria-labelledby={headingId}`.

---

### Finding 7 (Medium): Unannounced Mode-Switch & Mismatched Group Label on `Last` Chip in `WeightEntrySheet`
- **File:** `components/sales/WeightEntrySheet.tsx`
- **Observed Code:**
  - The quick-chips container is `<div role="group" aria-label={isAmountMode ? "Quick amounts" : isKg ? "Quick weights" : "Quick quantities"}>`.
  - When `validLastEntry` is `{ entryMode: "amount", amountPaise: 20000 }`, the `"Last: ₹200"` chip appears inside `"Quick weights"` while in `Weight` mode, and tapping it silently switches `entryMode` to `"amount"`, removes the `kg`/`g` toggle, and replaces the `.` key on the keypad with `Clear`.
- **WCAG 2.2 Criteria:** **1.3.1 Info and Relationships (A)**, **3.2.2 On Input (A)** (Predictable context change).
- **Recommended Fix:**
  - Add descriptive `aria-label` when the `Last` chip crosses modes: e.g., `aria-label="Last: ₹200, switches to Amount mode"` (and `"Last: 1.5 kg, switches to Weight mode"` when in Amount mode), and announce mode changes in a polite status region when triggered from the `Last` chip.
  - Also consider a more neutral group label like `aria-label="Quick entry options"` when a cross-mode `Last` chip is present.

---

### Finding 8 (Medium): Screen Readers Drop or Misread `~` (Tilde) on Derived Weights
- **Files:**
  - `components/invoice/InvoiceTemplate.tsx` (`~${formatDerivedWeightLabel(item.quantity)}`)
  - `components/reports/ReportsClient.tsx` (`~${rawQtyLabel}` + footnote `"Quantities marked with ~ includes estimated weight from amount sales."`)
  - `components/sales/CartSheet.tsx` (in `qtyLabel` variable; note visible row uses `"about ..."`, which is good)
  - `lib/orders/validation.ts` (`target ~${fmt(item.plannedQuantity)}`)
- **WCAG 2.2 Criteria:** **1.1.1 Non-text Content (A)**, **1.3.1 Info and Relationships (A)**.
- **Impact:** Screen readers at standard punctuation verbosity skip `~` entirely, reading `~909 g` as `"909 g"` and `~1.909 kg` as `"1.909 kg"`—making estimated weights indistinguishable from exact weighed items.
- **Recommended Fix:**
  Replace raw `~` text with screen-reader-safe markup:
  ```tsx
  <span aria-hidden="true">~</span>
  <span className="sr-only">about </span>
  {formatDerivedWeightLabel(item.quantity)}
  ```
  And fix the plural agreement in `ReportsClient.tsx`: `"Quantities marked with ~ include estimated weight from amount sales."`

---

### Finding 9 (Low): Minor Polish & Test Coverage Gaps
1. **Unannounced `QuickOptionListEditor` mutations:** Adding or removing a chip updates the list visually without a polite live status announcement (`"₹150 added"` / `"500 g removed"`). Adding an `aria-live="polite" className="sr-only"` status region improves screen reader confirmation (`WCAG 4.1.3`).
2. **Unannounced silent reset on `Entry mode` switch:** In `WeightEntrySheet.tsx`, `handleEntryModeSwitch` clears `rawValue` to `""`. If a value was already entered, announcing `"Cleared entry, switched to Amount mode"` in a polite region prevents confusion.
3. **`OrderWeightSheet.tsx` wording:** `"Fixed amount (weight only)"` could be clearer for cognitive accessibility (e.g., `"Fixed amount (total stays ₹200)"`).
4. **Automated A11y Test Gaps:**
   - [`e2e/quick-options.spec.ts`](file:///home/irfan/develop/POS_APP/e2e/quick-options.spec.ts) verifies `360×640` bounding boxes and overflow, but does **not** run `@axe-core/playwright` scans on `/store`, `/products/[id]`, or `WeightEntrySheet` (both modes), nor does it test keyboard navigation (`Tab`, `ArrowRight`/`ArrowLeft` on `SegmentedControl`, `Enter` on `QuickOptionListEditor`, `Escape` on `Clear custom quick options?` dialog) or **200% zoom / text reflow** at `360×640`.

---

## 2. Accessibility Tree & Screen Reader Walkthrough

### A. `WeightEntrySheet` (`Amount (₹)` Mode, Broiler Chicken ₹220/kg)
1. **Dialog Root:** `role="dialog"`, modal, labeled by product header (`"Broiler Chicken • ₹220/kg"`).
2. **Close Button:** `role="button"`, name `"Close"`, `48×48 px`.
3. **Mode Switcher:** `role="radiogroup"`, name `"Entry mode"` → `radio "Weight" (unchecked)`, `radio "Amount (₹)" (checked)`. *(Gap: when `pricePaise === 0`, `"Amount (₹)"` is `disabled` without `aria-describedby` explanation.)*
4. **Readout Box:**
   - Live region 1 (`aria-live="polite" aria-atomic="true"`): `"₹ 200"`.
   - Live region 2 (`aria-live="polite"`): `"about 909 g"`. *(Gap: when `"5"` is typed, reads `"Enter whole rupees"` while footer `role="alert"` simultaneously interrupts with `"Minimum ₹10"`.)*
   - Clear Button: `role="button"`, name `"Clear amount"`, `48×48 px`.
5. **Quick Chips Strip:** `role="group"`, name `"Quick amounts"` → `"Last: ₹200"` (`aria-pressed="true"`), `"₹100"`, `"₹200"`, `"₹500"`.
6. **Keypad:** `role="group"`, name `"Amount numeric keypad"` → `1..9`, `Clear` (replaces `Decimal point`), `0`, `Backspace` (`64 px` keys).
7. **Variants:** `role="group"`, name `"Cutting and packing options"` (follows keypad in DOM & tab order).
8. **Footer:** `line-total` (`"₹200"`) or `role="alert"` error, plus `button "Add to cart"` (`min-h-[64px]`).

### B. `QuickOptionListEditor` (in `/store` and `/products/[id]`)
1. **Section Header:** `<span>` title + `"3 / 6"` counter. *(Gap: should be `<h3>`.)*
2. **Active Chips:** `role="list"` → `listitem` with text (`"₹100"`) + `button "Remove ₹100"` (`40×40 px`, no `focus-visible` ring).
3. **Add Form:** `label "Add quick amount (₹)"` → `textbox` (`focus:outline-none`, no `aria-invalid`/`aria-describedby`) → (`weight` only: `group "Weight input unit"` with `button "g"`, `button "kg"`, `38 px` height, no `focus-visible` ring) → `button "Add amount"`.
4. **POS Chip Preview:** *"POS chip preview"* → **up to 6 inert `<button>` elements** (`Chip` with `pointer-events-none`) that pollute keyboard Tab order and screen reader output.

---

## 3. WCAG 2.2 Level AA Compliance Matrix

| Criterion | Status | Notes |
|---|---|---|
| **1.1.1 Non-text Content (A)** | Partial | Icons use `aria-hidden="true"`, remove/clear buttons have `aria-label`. **Gap:** `~` prefix needs `<span className="sr-only">about </span>`. |
| **1.3.1 Info & Relationships (A)** | Partial | `WeightEntrySheet` groups & DOM order are solid. **Gaps:** `QuickOptionListEditor` lacks `<h3>`, `aria-describedby` error/hint links, and unique `useId()`; cross-mode `Last` chip sits in `Quick weights`/`Quick amounts`. |
| **1.3.2 Meaningful Sequence (A)** | Pass | `WeightEntrySheet` DOM order matches visual mobile & tablet layout (`keypad` before `variants`). |
| **1.4.1 Use of Color (A)** | Partial | Chips, toggles, and errors use text/icons/ARIA states. **Gap:** `QuickOptionListEditor` `<input>` focus relies only on 1px border color change. |
| **1.4.3 / 1.4.11 Contrast (AA)** | Needs Verification | Uses design-system tokens (`on-surface`, `danger`, `outline`); run `@axe-core/playwright` to verify rendered contrast ratios. |
| **1.4.4 Resize Text / 1.4.10 Reflow (AA)** | Partial / Risk | `360×640` at 100% zoom passes E2E (`quick-options.spec.ts`). **Risk:** Taller `pinnedSubheader` in `Amount (₹)` mode must be tested at 200% zoom. |
| **2.1.1 Keyboard (A)** | Fail | Inert `POS chip preview` & `Using shop defaults` `<Chip className="pointer-events-none">` expose non-functional `<button>`s to keyboard users. |
| **2.4.3 Focus Order (A)** | Fail | Inert preview `<button>`s disrupt Tab flow; disabling `<input>`/`Add` at 6/6 (`atLimit`) causes focus loss to `document.body`. |
| **2.4.7 / 2.4.11 Focus Visible & Appearance (AA)** | Fail | `QuickOptionListEditor` `<input>` uses `focus:outline-none`, and `Remove` / `g` / `kg` buttons lack `focus-visible` rings. (`WeightEntrySheet` horizontal strip properly pads `py-1.5 px-1.5`.) |
| **2.5.8 Target Size (Minimum) (AA)** | Pass (with POS-target gap) | All controls >= 24×24 px; `WeightEntrySheet` is >= 48–64 px. **Project gap:** `QuickOptionListEditor` Remove (`40×40 px`) and `g`/`kg` (`38 px`) are < 48 px. |
| **3.2.2 On Input (A)** | Partial | Tapping `Last: ₹200` from `Weight` mode switches mode & keypad without warning. |
| **3.3.1 Error Identification (A)** | Partial | Errors exist and are clear, **but** `WeightEntrySheet` fires `role="alert"` prematurely on first digit (`"2"` of `"200"`), and `QuickOptionListEditor` lacks `aria-invalid`/`aria-describedby`. |
| **3.3.2 Labels or Instructions (A)** | Fail | Missing `"Set a price per kg to bill by amount"` explanation when `pricePaise <= 0`; missing range/disabled hints in `QuickOptionListEditor`; contradictory `"Enter whole rupees"` text when typing `₹5`. |
| **4.1.2 Name, Role, Value (A)** | Fail | Read-only preview `<Chip>`s expose `role="button"`; `QuickOptionListEditor` lacks `aria-invalid` and disabled reasons. |
| **4.1.3 Status Messages (AA)** | Partial | `derived-quantity-live` uses `aria-live="polite"`; `role="alert"` is over-eager during Amount typing; `QuickOptionListEditor` lacks add/remove live confirmation. |

---

## 4. Recommended Action Checklist (Before Saving/Approving Final Release)

1. **Replace `<Chip className="pointer-events-none">`** in `QuickOptionsEditor.tsx` and `ProductEditForm.tsx` with non-interactive `<span>` / `<li>` pills so zero phantom buttons appear in Tab order or the accessibility tree.
2. **Restore visible focus rings** in `QuickOptionsEditor.tsx`: add `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary` to `<input>`, `Remove` buttons, and `g`/`kg` toggle buttons (remove `focus:outline-none`), and bring `Remove` and `g`/`kg` buttons up to `min-h-touch-min` (`48 px`).
3. **Improve `QuickOptionsEditor.tsx` semantics:** use `useId()`, promote section labels to `<h3>`, add upfront range instructions, bind `aria-invalid` + `aria-describedby` to errors/limits, handle focus when `atLimit` is reached, and announce add/remove actions via `aria-live="polite"`.
4. **Fix `WeightEntrySheet.tsx` Amount-mode messaging:**
   - Render `"Set a price per kg to bill by amount"` when `product.pricePaise <= 0`.
   - Fix the contradictory `"Enter whole rupees"` helper when `1..9` is typed and avoid assertive `role="alert"` interruption mid-typing (or align E2E/unit test expectations to polite live validation while typing + `role="alert"` on submit).
   - Clarify `aria-label` on cross-mode `Last` chips (e.g., `"Last: ₹200, switches to Amount mode"`).
5. **Add `sr-only` `"about "` before `~` symbols** in `InvoiceTemplate.tsx`, `ReportsClient.tsx`, and `OrderDetail`/`OrderWeightSheet` views, and fix the plural typo in `ReportsClient.tsx`.
6. **Add `@axe-core/playwright` + keyboard-navigation + 200% zoom assertions** to `e2e/quick-options.spec.ts`.
