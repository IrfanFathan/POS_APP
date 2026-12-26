# WCAG 2.2 Level AA Accessibility Architecture Review — Quick Options & Entry Mode + Responsive Sheet Sizing

## Verdict: **REQUEST CHANGES (2 High, 3 Medium, 2 Low findings)**

The Quick Options & Entry Mode implementation demonstrates strong accessibility architecture in several core areas: modal focus trapping and restoration ([use-dialog-focus.ts](file:///home/irfan/develop/POS_APP/lib/use-dialog-focus.ts)), roving-tabindex radiogroups ([SegmentedControl.tsx](file:///home/irfan/develop/POS_APP/components/ui/SegmentedControl.tsx)), `Label in Name` preservation on cross-mode `Last:` chips ([WeightEntrySheet.tsx](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L636-L640)), non-interactive POS previews (`<ul><li>` instead of phantom buttons in [QuickOptionsEditor.tsx](file:///home/irfan/develop/POS_APP/components/catalog/QuickOptionsEditor.tsx#L349-L369)), screen-reader-friendly `~` replacements (`aria-hidden="true"` + `sr-only` `"about ..."` in [InvoiceTemplate.tsx](file:///home/irfan/develop/POS_APP/components/invoice/InvoiceTemplate.tsx#L237-L244) and [ReportsClient.tsx](file:///home/irfan/develop/POS_APP/components/reports/ReportsClient.tsx#L911-L919)), and responsive `360x640` vs `360x800` sheet sizing ([globals.css](file:///home/irfan/develop/POS_APP/app/globals.css#L208-L224)).

However, **two High-severity WCAG 2.2 AA failures** prevent full Level AA sign-off:
1. A **feature regression** in [WeightEntrySheet.tsx](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L463-L585) removed `aria-live="polite"` from both the Weight-mode quantity readout and the footer `Line total` readout.
2. **Pre-existing token contrast violations** in [globals.css](file:///home/irfan/develop/POS_APP/app/globals.css#L7-L25) (`--color-primary: #ff385c` at `3.52:1` vs white; `--color-outline: #c1c1c1` at `1.80:1` vs white) directly break WCAG 2.2 SC 1.4.3 / SC 1.4.11 on new and modified controls—and active `SegmentedControl` radios are currently excluded from axe-core in [quick-options.spec.ts](file:///home/irfan/develop/POS_APP/e2e/quick-options.spec.ts#L11-L12).

---

## 1. Accessibility Tree Walkthroughs

### 1.1 `WeightEntrySheet` (`360x640` & `360x800`, `kg` product)
1. **Dialog Activation (`BottomSheet` + `useDialogFocus`):**
   - `role="dialog"`, `aria-modal="true"`, `aria-labelledby` -> `"Broiler Chicken"` (`<h2>`), subtitle `"₹220/kg • In cart: ..."` (`text-primary-active` `#e00b41`, `4.89:1`).
   - Product thumbnail `<img alt="">` is suppressed from the accessibility tree to avoid duplicate product name announcement.
   - Focus moves immediately into the dialog on the first focusable element: `button "Close sheet"` (`48x48`). `Tab`/`Shift+Tab` wraps cleanly inside the sheet; `Escape` closes and restores focus to the triggering product tile (or `Checkout` button when editing via `CartSheet`).
2. **Pinned Mode & Readout Subheader:**
   - `radiogroup "Entry mode"` containing `radio "Weight"` (`aria-checked="true"`, `tabIndex=0`) and `radio "Amount (₹)"` (`aria-checked="false"`, `tabIndex=-1`, or `disabled` when `pricePaise === 0`). Arrow keys cycle enabled radios.
   - Readout (`Weight` mode): shows `"0"` + `"kg"` (**missing `aria-live="polite"` — Finding #1**), `button "Clear weight"` (`48x48`), and `radiogroup "Weight unit"` (`"kg"` | `"g"`).
   - Readout (`Amount (₹)` mode): shows `"₹"` + `"0"`, `status` live region `data-testid="derived-quantity-live"` (`aria-live="polite"`) announcing `"Enter whole rupees (min ₹10)"` -> `"Below ₹10 minimum"` -> `"about 909 g"`, and `button "Clear amount"` (`48x48`).
3. **Scrollable Middle (Quick Chips -> Keypad -> Variants):**
   - `group "Quick weights"` (or `"Quick amounts"` / `"Quick quantities"`): horizontal strip with `py-1 px-1.5` padding preserving 2px+2px focus outlines. When a prior entry exists in the opposite mode, `Chip` announces `"Last: ₹200, switches to Amount mode"` (`aria-pressed`), satisfying SC 2.5.3 Label in Name while staying mounted on tap so focus does not drop.
   - `group "Weight numeric keypad"` / `"Amount numeric keypad"` (`NumberPad`): `1`–`9`, `.` (Weight `kg` only) or `C` (`"Clear"` in Amount/`g`), `0`, `"Backspace"` (`56px` min-height `<700px` viewport height; `64px` min-height `>=700px`).
   - `group "Cutting and packing options"`: variant toggle chips (`aria-pressed`). Follows keypad directly in DOM and mobile visual order (no `order-last` mismatch).
4. **Pinned Footer:**
   - Displays `"Line total"` + `"₹200"` (**missing `aria-live="polite"` — Finding #1**), or `role="status"` `"Minimum ₹10"` when `0 < amount < ₹10`, or `role="alert"` `"Enter a weight"` / `"Enter at least ₹10"` after clearing.
   - Primary CTA `"Add to cart"` / `"Update item"` (`min-h-[56px]` at `<700px` height; `min-h-[64px]` at `>=700px`), linked via `aria-describedby={emptyHintId}` when disabled.

### 1.2 `ProductEditForm` — `"Quick options"` Section & Confirmation Dialog
1. `switch "Use store defaults"` (`aria-checked="true|false"`, `aria-labelledby`, `aria-describedby` -> `"Turn off to set custom quick buttons or hide chips for this product"`, `48x48` switch target). Editable by owners and managers without `edit_price`.
2. **When ON:** `list "Shop default quick options"` displays non-interactive `<li>` pills (`min-h-[36px]`, zero phantom buttons).
3. **When OFF:** `QuickOptionListEditor` per applicable type (`weight`, `amount`, `count`):
   - `<h3>` heading (`tabIndex={-1}`, target for programmatic focus when reaching max 6 items so focus is not lost to `<body>` when input/Add button disable).
   - `aria-live="polite"` `sr-only` status announcing `"150 added (4 of 6)."` / `"₹150 removed."`.
   - Removable chips list (`aria-labelledby={headingId}`) with `button "Remove ₹150"` (`48x48`); when `allowEmpty={false}` and `values.length === 1` (`StoreDetailsForm`), `aria-describedby` points to `"Keep at least 1 store default option."`.
   - `<label htmlFor>` + `<input type="text">` (`48px` height) with `aria-invalid` and `aria-describedby` linked to range hint, limit hint, and `role="alert"` errors; weight editor adds `group "Weight input unit"` (`"g"` | `"kg"` with `aria-pressed`, `48x48`).
4. **Clear Confirmation (`Dialog`):** When flipping `"Use store defaults"` ON after customizing, opens `role="dialog"` `"Clear custom quick options?"` (`aria-modal="true"`, `aria-labelledby`, `aria-describedby`), traps focus, closes on `Escape`, and returns focus to the switch.

### 1.3 `RecordPaymentSheet` & `OrderWeightSheet` (`360x640` / `360x800`)
- **`RecordPaymentSheet`:** Passes `compact` to `BottomSheet` (`96dvh` at `<700px`), `NumberPad` (`56px` keys at `<700px`), and `Save payment` CTA (`56px` at `<700px`). Pinned subheader holds `input "Payment amount in rupees"` (`48px`) + `sr-only` `aria-live="polite"` `"Payment amount ₹1,589.50"`; invalid submissions link `aria-invalid="true"` + `aria-describedby` to `Alert` (`role="alert"`). Optional note follows keypad in DOM and visual order.
- **`OrderWeightSheet`:** Announces `"Fixed amount (total stays ₹200)"` and `aria-live="polite"` line total in footer, with `56px` `<700px` keypad and CTA (`compact-sheet-cta`). *(See Finding #6 regarding missing `compact` prop on `BottomSheet`.)*

---

## 2. WCAG 2.2 Level AA Compliance Mapping

| Criterion | Status | Evidence / Notes |
|---|---|---|
| **1.1.1 Non-text Content (A)** | **PASS** | `alt=""` on `WeightEntrySheet` & `CartSheet` thumbnails adjacent to visible product names; decorative icons have `aria-hidden="true"`; icon-only buttons have `aria-label` (`Close sheet`, `Clear amount`, `Remove ₹150`, `Backspace`). |
| **1.3.1 Info & Relationships (A)** | **PARTIAL** | Semantic `<section>`, `<h2>`/`<h3>`, `<ul>/<li>`, `<label htmlFor>`, `role="group"`, `role="radiogroup"`, `aria-describedby` on `QuickOptionsEditor`, `RecordPaymentSheet`, and `Switch`. **Gap:** `amountDisabledHintId` in `WeightEntrySheet` is unreferenced (`aria-describedby` missing on disabled `Amount (₹)` option). |
| **1.3.2 Meaningful Sequence (A)** | **PASS** | Mobile DOM and visual order align 1:1 in `WeightEntrySheet` (Quick chips -> Keypad -> Variants) and `RecordPaymentSheet` (Chips/Mode -> Keypad -> Note). *(Minor `md:` grid visual-vs-tab jump noted in Low findings.)* |
| **1.4.1 Use of Color (A)** | **PASS** | Selected `Chip` and `SegmentedControl` render a `Check` icon; `RecordPaymentSheet` modes show `Check`; amount estimates use `about` / `~` + explanatory notes. |
| **1.4.3 Contrast (Minimum) (AA)** | **FAIL** | `#222222` (`15.91:1`), `#6a6a6a` (`5.41:1` on `#fff`, `5.05:1` on `#f7f7f7`), `#2e7d32` (`5.13:1`), `#c13515` (`5.54:1`), and `#e00b41` (`4.89:1`) pass. **Fails:** `--color-primary` `#ff385c` with `#ffffff` (and `#ff385c` text on `#ffffff`) is **`3.52:1` (< 4.5:1)** on enabled `Add to cart` (`16px` semi-bold), active `SegmentedControl` tabs, selected `Chip`s, `QuickOptionsEditor` `g`/`kg` toggle, `NumberPad` `C` key, and `CartSheet` line totals. |
| **1.4.10 Reflow (AA)** | **PASS** | `360x640` and `360x800` verified with zero horizontal document overflow (`scrollWidth <= clientWidth`), pinned header/footer, and `overflow-y-auto` middle; `QuickOptionsEditor` & `StoreDetailsForm` wrap cleanly at `max-w-2xl`. |
| **1.4.11 Non-text Contrast (AA)** | **FAIL** | Focus ring (`#ff385c` vs `#ffffff` = `3.52:1`) passes `3.0:1`. **Fails:** `--color-outline` `#c1c1c1` vs `#ffffff` is **`1.80:1` (< 3.0:1)** on text `<input>` borders (`QuickOptionsEditor`, `RecordPaymentSheet`) and unchecked `Switch` track (`#f7f7f7` track / `#ffffff` thumb / `#c1c1c1` border). |
| **2.1.1 Keyboard & 2.1.2 No Keyboard Trap (A)** | **PASS** | Full keyboard operability across `BottomSheet`, `Dialog`, `SegmentedControl` (roving tabindex + arrow keys), `NumberPad`, `Switch`, `Chip`, and `QuickOptionsEditor` (`Enter` adds chip without accidental form submit); `Escape` closes and restores focus. |
| **2.4.3 Focus Order (A)** | **PASS** | Logical top-to-bottom mobile tab order; programmatic focus move to `<h3>` when `QuickOptionsEditor` reaches 6 items prevents focus loss when input/`Add` button disable. |
| **2.4.7 Focus Visible (AA) & 2.4.11 Focus Not Obscured (AA)** | **PARTIAL** | Global `2px solid` + `2px` offset `:focus-visible` ring on all controls; horizontal quick-chip strip uses `px-1.5 py-1` to prevent clipping. **Gap:** `BottomSheet` `compact` body uses `py-0.5` (`2px`), clipping 2px of top/bottom focus outlines on edge `NumberPad` keys when quick chips are absent. |
| **2.5.3 Label in Name (A)** | **PASS** | Cross-mode `"Last: ₹200"` chip uses `aria-label="Last: ₹200, switches to Amount mode"` (exact prefix match). |
| **2.5.8 Target Size (Minimum) (AA)** | **PASS** | All interactive buttons/inputs/switches/remove icons are `>= 48x48` (`NumberPad` & `Add to cart` / `Save payment` / `Save weight` are `>= 56px` at `<700px` height and `>= 64px` at `>=700px`), well above WCAG 24px minimum and compliant with `design.md`. |
| **3.3.1 Error Identification & 3.3.3 Error Suggestion (A/AA)** | **PASS** | Plain-word inline errors with range/format suggestions (`Minimum ₹10`, `Enter a weight between 1 g and 20 kg`, etc.) wired via `aria-invalid` + `aria-describedby`. |
| **4.1.2 Name, Role, Value (A)** | **PASS** | Native `<button>`, `role="dialog"`, `role="switch"` (`aria-checked`), `role="radiogroup"`/`"radio"` (`aria-checked`), `aria-pressed` on toggle chips. |
| **4.1.3 Status Messages (AA)** | **FAIL** | **Regression:** `WeightEntrySheet` removed `aria-live="polite"` from Weight-mode quantity display and `Line total` footer. (`QuickOptionsEditor`, `Amount` derived weight, and `RecordPaymentSheet` live regions work properly.) |

---

## 3. Findings by Severity

### High (Blocks WCAG 2.2 AA Sign-Off)

1. **`aria-live="polite"` removed from Weight-mode quantity readout and `Line total` in `WeightEntrySheet`** *(Feature regression — SC 4.1.3)*
   - **Location:** [WeightEntrySheet.tsx#L463-L585](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L463-L585)
   - **Issue:** Compared to the pre-diff implementation, `aria-live="polite" aria-atomic="true"` was removed from both the `quantity-display` wrapper (used in Weight/count mode) and the footer `Line total` container. Only `derived-quantity-live` in Amount mode retains `aria-live="polite"`. Screen reader users tapping keypad digits or quick weight chips receive zero spoken confirmation of weight or line total changes (also violates [design.md](file:///home/irfan/develop/POS_APP/design.md#L241)).
   - **Remediation:** Restore `aria-live="polite" aria-atomic="true"` on the Weight/count `quantity-display` wrapper (when `!isAmountMode`) and on the footer `Line total` container.

2. **`--color-primary` (`#ff385c`) fails 4.5:1 text contrast (`3.52:1` vs `#ffffff`) across primary CTAs, selected chips, active segmented tabs, and primary-colored labels** *(Pre-existing token affecting new/modified UI — SC 1.4.3)*
   - **Locations:** [globals.css#L7-L10](file:///home/irfan/develop/POS_APP/app/globals.css#L7-L10), [SegmentedControl.tsx#L91-L97](file:///home/irfan/develop/POS_APP/components/ui/SegmentedControl.tsx#L91-L97), [Button.tsx#L28](file:///home/irfan/develop/POS_APP/components/ui/Button.tsx#L28), [WeightEntrySheet.tsx#L588](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L588), [Chip.tsx#L27](file:///home/irfan/develop/POS_APP/components/ui/Chip.tsx#L27), [QuickOptionsEditor.tsx#L314](file:///home/irfan/develop/POS_APP/components/catalog/QuickOptionsEditor.tsx#L314), [NumberPad.tsx#L73](file:///home/irfan/develop/POS_APP/components/ui/NumberPad.tsx#L73), [CartSheet.tsx#L611](file:///home/irfan/develop/POS_APP/components/sales/CartSheet.tsx#L611)
   - **Issue:** `#ff385c` on `#ffffff` (and `#ffffff` on `#ff385c`) measures **3.52:1**, failing WCAG 2.2 AA (`4.5:1`) for normal text and `16px` semi-bold (`text-title-md`) button text. Notice [quick-options.spec.ts#L11-L12](file:///home/irfan/develop/POS_APP/e2e/quick-options.spec.ts#L11-L12) explicitly excludes `[role="radio"][aria-checked="true"]` from axe-core, and scans `WeightEntrySheet` before `Add to cart` is enabled or any `Chip` is selected.
   - **Remediation:** Align `--color-primary` (or text/fill primary surface token) to a `>= 4.5:1` value with `#ffffff`—either `--color-primary-active: #e00b41` (`4.89:1`, already used on `WeightEntrySheet` subtitle) or [design.md](file:///home/irfan/develop/POS_APP/design.md#L33)'s `#B71C1C` (`6.91:1`)—and remove the `.exclude('[role="radio"][aria-checked="true"]')` suppression plus add an axe scan after selecting a chip and enabling `Add to cart`.

---

### Medium

3. **`--color-outline` (`#c1c1c1`) fails 3.0:1 non-text contrast (`1.80:1` vs `#ffffff`) on inputs and unchecked `Switch` tracks** *(Pre-existing token affecting new/modified UI — SC 1.4.11)*
   - **Locations:** [globals.css#L24](file:///home/irfan/develop/POS_APP/app/globals.css#L24), [QuickOptionsEditor.tsx#L291](file:///home/irfan/develop/POS_APP/components/catalog/QuickOptionsEditor.tsx#L291), [Switch.tsx#L67-L95](file:///home/irfan/develop/POS_APP/components/ui/Switch.tsx#L67-L95), [RecordPaymentSheet.tsx#L271](file:///home/irfan/develop/POS_APP/components/customers/RecordPaymentSheet.tsx#L271)
   - **Issue:** `#c1c1c1` on `#ffffff` is **1.80:1** (`#f7f7f7` switch track vs `#ffffff` surface/thumb is `1.07:1`), making text input boxes and unchecked `Use store defaults` switches hard to perceive for low-vision users. [design.md](file:///home/irfan/develop/POS_APP/design.md#L48) specifies `#755754` (`~5.87:1`).
   - **Remediation:** Darken `--color-outline` to a token achieving `>= 3.0:1` against `#ffffff` and `#f7f7f7` (e.g., `#755754` per `design.md` or `#767676` neutral gray at `4.54:1` on `#ffffff`).

4. **Orphaned `amountDisabledHintId` leaves disabled `Amount (₹)` option without programmatic explanation** *(SC 1.3.1 / SC 4.1.2)*
   - **Location:** [WeightEntrySheet.tsx#L215](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L215), [WeightEntrySheet.tsx#L441-L458](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L441-L458)
   - **Issue:** `<p id={amountDisabledHintId}>Set a price per kg to bill by amount</p>` is rendered when `pricePaise === 0`, but `amountDisabledHintId` is never passed to `aria-describedby` on `SegmentedControl` or its disabled `Amount (₹)` radio button.
   - **Remediation:** Support `ariaDescribedBy` (or per-option `describedBy`) on `SegmentedControl` and bind `amountDisabledHintId` when `!canUseAmountMode`.

5. **Focus-visible ring clipping (`2px`) at top/bottom edges of `compact` `BottomSheet` scrollable body** *(SC 2.4.7 / SC 2.4.11)*
   - **Locations:** [BottomSheet.tsx#L159](file:///home/irfan/develop/POS_APP/components/ui/BottomSheet.tsx#L159), [globals.css#L118-L120](file:///home/irfan/develop/POS_APP/app/globals.css#L118-L120)
   - **Issue:** Global `:focus-visible` outlines extend `4px` outward (`2px` outline + `2px` offset), while `BottomSheet` with `compact=true` applies `py-0.5` (`2px`) to the `overflow-y-auto` body. When quick chips are hidden (empty override + no `Last:` entry), `NumberPad` top/bottom row focus outlines clip by `2px`.
   - **Remediation:** Change `compact ? "py-0.5" : "py-md"` to `compact ? "py-1" : "py-md"` (`4px` top/bottom padding; still fits cleanly inside `96dvh` at `360x640`).

---

### Low / Informational

6. **`OrderWeightSheet` omits `compact` on `BottomSheet` while using `compact` `NumberPad` and `compact-sheet-cta`**
   - **Location:** [OrderWeightSheet.tsx#L175-L218](file:///home/irfan/develop/POS_APP/components/orders/OrderWeightSheet.tsx#L175-L218)
   - **Issue:** Without `compact` on `<BottomSheet>`, the sheet stays capped at `90dvh` (`576px` at `360x640`) instead of `96dvh` (`compact-sheet-surface`), making the scrollable middle tighter if an error alert + 2-line Malayalam title appear together.
   - **Remediation:** Add `compact` to `<BottomSheet>` in `OrderWeightSheet.tsx` for consistency with `WeightEntrySheet` and `RecordPaymentSheet`.

7. **Minor polish items (non-blocking):**
   - **Duplicate Clear controls (`WeightEntrySheet`):** In `Amount (₹)` and `g` Weight modes, both `"Clear amount"`/`"Clear weight"` (subheader) and `NumberPad`'s `C` (`"Clear"`) render simultaneously.
   - **Cart icon-button labels (`CartSheet`):** [CartSheet.tsx#L618-L634](file:///home/irfan/develop/POS_APP/components/sales/CartSheet.tsx#L618-L634) sets Edit/Remove `aria-label` to `"Edit Broiler Chicken 909 g"` on amount-mode items rather than `"Edit Broiler Chicken ₹200 (about 909 g)"`.
   - **Unmount during save (`QuickOptionsEditor`):** [QuickOptionsEditor.tsx#L254](file:///home/irfan/develop/POS_APP/components/catalog/QuickOptionsEditor.tsx#L254) unmounts the add-input controls via `{!disabled && ...}` while `saving`, causing minor layout shift instead of keeping them mounted and `disabled`.
   - **Tablet (`md:`) tab order (`WeightEntrySheet`):** [WeightEntrySheet.tsx#L608](file:///home/irfan/develop/POS_APP/components/sales/WeightEntrySheet.tsx#L608) grid places Quick chips (top-left), Keypad (right), Variants (bottom-left), creating a `left -> right -> left` tab jump at `>=768px` (mobile `360x640`/`360x800` order is 1:1).
