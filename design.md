---
name: "Chicken Shop POS"
description: "Mobile-first Material 3 design system for a high-contrast, one-handed chicken shop point-of-sale PWA in Kerala."
---

# Design System: Chicken Shop POS

Source of truth for UI. Mockups are generated in Google Stitch and saved as screenshots in /design. If a screenshot and this file disagree, ask me.

## Overview

Chicken Shop POS is a fast, high-contrast, mobile-first point-of-sale PWA built for busy counter staff, managers, and shop owners in Kerala. The interface follows a **Material 3** utility-first aesthetic: crisp white surfaces over a warm off-white canvas (`#FFF8F5`), anchored by a bold deep red primary (`#B71C1C`) and warm orange accent (`#F57C00`). Every interaction is tuned for one-handed operation on a 360px phone—prioritizing fast 5-tap quick-chip sales (8 taps via keypad), large 48px+ touch targets, numeric keypads, and zero unnecessary typing.

## Principles
- Mobile-first at 360x800. Tablet/landscape layout for the counter is a later step.
- Sale screen is the home screen. Fewest taps wins.
- Minimal typing: use tiles, chips, number pads and toggles.
- Large touch targets (min 48px), high contrast (WCAG 2.1 AA).
- Plain words in errors, always with a Retry button.

## Tokens
The YAML blocks in this file (colors, typography, spacing, rounded, motion) are the single source of truth. Put them into tailwind.config and CSS variables. Never hand-copy hex values into components.

## Colors

The palette preserves the shop's high-contrast **deep red** primary (`#B71C1C`) and **warm orange** accent (`#F57C00`) on a warm `#FFF8F5` background and crisp `#FFFFFF` cards. Functional status colors (`#2E7D32` success and `#C62828` danger/outstanding debit) remain distinct from brand actions. Exact button rules are in "Button colour rules" below.
- **Outline (`#755754`)**: borders of inputs, switches, unselected chips and secondary buttons.
- **Never use orange (`#F57C00`) as text or thin icons on white.** Use it only as a fill with `on-accent` text.

```yaml
colors:
  primary: "#B71C1C"
  on-primary: "#FFFFFF"
  primary-container: "#FFDAD6"
  on-primary-container: "#410002"
  accent: "#F57C00"
  on-accent: "#311300"
  accent-container: "#FFEDE4"
  on-accent-container: "#502400"
  background: "#FFF8F5"
  on-background: "#212121"
  surface: "#FFFFFF"
  on-surface: "#212121"
  on-surface-variant: "#616161"
  surface-container-low: "#FFF8F5"
  surface-container: "#F2F0F0"
  surface-container-high: "#E4E2E2"
  outline: "#755754"
  outline-variant: "#E4E2E2"
  success: "#2E7D32"
  on-success: "#FFFFFF"
  success-container: "#C8FFBF"
  on-success-container: "#003909"
  danger: "#C62828"
  on-danger: "#FFFFFF"
  danger-container: "#FFDAD6"
  on-danger-container: "#410003"
  text: "#212121"
  text-secondary: "#616161"
```

## Typography

**Inter** (with **Noto Sans Malayalam** and Roboto fallbacks) provides clean tabular legibility for rupee prices, Malayalam product names, weights in kg/g, and PIN/number pads on 360px screens. Numerals use `tabular-nums` with `en-IN` number formatting (e.g. `₹1,420`, `₹220/kg`) so amounts align cleanly during fast counter entry.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.5px
    fontFeature: "tnum"
  headline-lg:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: 0px
  title-lg:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
```

## Layout & Spacing

A mobile-first **Fluid Grid** anchored at `360x800` with `16px` page margins, `12px` grid gutters for the 2-column product tile grid, and a strict `4, 8, 12, 16, 24` spacing scale. All interactive controls (tiles, chips, keypad keys, nav items, action buttons) maintain a minimum `48px` touch target height for reliable one-handed use at the counter.

```yaml
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  touch-min: 48px
```

## Elevation & Depth

Hierarchy relies on tonal surface contrast (`#FFF8F5` background vs `#FFFFFF` cards) paired with crisp `1px` `outline-variant` borders (`#E4E2E2`). Sticky action bars (such as `CartBar` and bottom navigation) and modal bottom sheets (Weight entry) use subtle upward elevation shadows (`0 -2px 10px rgba(33, 33, 33, 0.08)`) so floating controls remain unmistakable over scrolling product grids.

## Shapes

Rounded Material 3 geometry softens high-contrast functional blocks: `16px` for cards and bottom sheets, `12px` for primary/secondary buttons and keypad keys, and full-pill (`9999px`) for category chips, role badges, and status pills.

```yaml
rounded:
  sm: 8px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 24px
  card: 16px
  button: 12px
  chip: 9999px
  full: 9999px
```

## Motion & Micro-interaction

Motion is brisk and functional so fast counter taps never feel delayed. Button presses and chip selections respond within `100ms`, while weight-entry bottom sheets and confirmation states enter smoothly over `220ms` with standard Material deceleration. Nothing loops except explicit loading indicators.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, plain-spoken, and reassuring—written for busy shop staff.
- **Capitalisation:** Sentence case for headings, buttons, and error messages; Title Case for navigation tabs (`Sell`, `Customers`, `Products`, `Reports`, `More`).
- **Action Labels:** Short verb-noun phrases (`Complete Sale`, `Add to cart`, `Record Payment`, `Repeat Last Order`, `Send bill on WhatsApp`).
- **Errors & Empty States:** Always state what failed in plain words with a prominent `Retry` button—never silent failures or technical error codes.
- **Numbers & Units:** Format integer paise as `₹220` or `₹220/kg` and integer grams as `500g` or `1.5 kg` at display time only.

## Navigation
Bottom bar: Sell, Customers, Products, Reports, More.
Cashier sees Sell and Customers only. Manager adds Products and Reports. Owner sees all, plus Staff and Store in More.

## Screens (Stitch export folder -> build as a route or sheet)
Reference screens are in /design (HTML and images from Stitch). Use them for layout and content only. Rebuild in Next.js, do not copy the HTML.
- login
- owner_signup_and_store_setup (2 steps)
- sale (home), weight_entry (bottom sheet, with empty-weight error state)
- cart_and_payment (includes customer picker sheet and + New customer)
- thank_you
- customers, customer_detail (includes Record payment sheet and Remind sheet)
- products, product_edit, price_change_confirmation (sheet), price_history, category_manager
- reports, sales_log, sale_detail (includes Void sheet)
- more, profile (includes Change PIN sheet)
- staff, invite_staff (sheet), staff_detail (permission switches, Deactivate dialog)
- store_details, whatsapp_and_bill_settings, printer_settings (marked "Coming later" until hardware is connected)

## States every screen needs
Loading, empty, error with Retry, no permission message.

## Components to build once and reuse
ProductTile, CategoryChip, NumberPad, CartBar, PaymentModeButton, CustomerRow, BalanceBadge, RoleBadge, PermissionSwitch, StatCard, EmptyState, ErrorRetry.

### Component Kit files
The Stitch sticker sheets (components/*.html) are not part of the repo. Build each component once in code, with all states: default, pressed, focus, disabled, loading, error.
Also build: Switch, TextField, BottomSheet, BottomNav, SegmentedControl, Alert, Dialog, Toast.

## Button colour rules (these override any earlier wording)
- Green `#2E7D32` = commits or finishes: Complete Sale, Checkout, Save, Save payment, Save PIN, Confirm price, Create store, Send invite, Send on WhatsApp (inside the Remind sheet only).
- Outlined green (`#2E7D32` border on `surface`) = secondary WhatsApp send action on the Thank You screen (`Send bill on WhatsApp`), so filled red `New Sale` remains the primary action.
- Red `#B71C1C` = starts or adds, plus brand: app bar, selected tab, selected chip, Add to cart, Add product, Add category, Add customer, New Sale, Next.
- Neutral outlined (border `outline`) = secondary: Cancel, Reset PIN, Test print, Export CSV.
- Outlined danger = risky action that opens a confirm dialog: Void sale, Deactivate staff.
- Filled danger `#C62828` = only the final confirm inside a delete, void or deactivate dialog.
- Retry = outlined primary button with a refresh icon. Never a filled danger button.
- Outstanding debit = danger text plus an icon plus the word "due". Never brand red, never color alone. Text on `danger-container` uses `on-danger-container`; text on `success-container` uses `on-success-container`.
- Disabled = `surface-container-high` fill with `on-surface-variant` text, plus a short hint saying why.

## Accessibility rules (WCAG 2.1 AA, every component)
- Actions are `<button>`. Use `<a>` only for navigation. Never style a link as a submit button.
- Every dialog and bottom sheet: role="dialog", aria-modal, aria-labelledby, focus moves in, focus is trapped, Escape and a close button work, focus returns to the trigger.
- Every input has a `<label>` or aria-label. A placeholder is never the label.
- Icon-only buttons have aria-label. Decorative icons have aria-hidden="true".
- One global focus-visible ring on all interactive elements (2px, primary or outline color, 2px offset).
- Selected chips and tabs show a check icon or equal cue, not color alone. Unselected chip, input and switch borders use `outline`, not `outline-variant`.
- Errors use role="alert" with plain words and a Retry. Live totals, due balances and the weight total use aria-live="polite".
- Touch targets: 48px minimum, 64px for keypad keys, Checkout, Complete Sale and Add to cart (exception: compact keypad sheets below 700px viewport height such as 360x640 step down to 56px keypad keys and 56px Add to cart / primary CTA so all 4 keypad rows, header, live readout, and CTA remain unoccluded without scrolling).
- Product photo alt is empty when the product name is next to it. Otherwise use the product name.
- Layout must not break at 200% zoom.

## Mobile and platform rules
- Viewport meta includes viewport-fit=cover. Fixed bars (CartBar, bottom nav, bottom sheets) add padding-bottom: env(safe-area-inset-bottom). Use dvh, not vh.
- CartBar sits above the bottom nav. Scroll areas get bottom padding so nothing hides behind either bar.
- Bottom sheets: max-height 90dvh on viewports >= 700px tall (e.g. 360x800) with 64px keypad keys and 64px primary CTA; below 700px viewport height (e.g. 360x640), compact keypad sheets may expand up to max-height 96dvh and step down to 56px keypad keys / 56px primary CTA because adding the Weight/Amount mode toggle and derived-weight readout exceeds 576px (90dvh of 640px) if kept at 64px. Header, line total and the primary button stay pinned, and the middle part scrolls. Weight entry must work on both 360x640 and 360x800 phones.
- Product photos: convert on upload to WebP, about 400px square, 100 KB or less. Serve with width and height set and lazy loading. Show a placeholder when there is no photo.
- Malayalam: Noto Sans Malayalam fallback, line-height at least 1.5 for Malayalam text, names may wrap to 2 lines. Test with Malayalam product names, not only English.
- Numbers: Intl en-IN formatting, tabular-nums, rupee symbol. Weights in g or kg.
- Role-based navigation: cashier sees Sell and Customers. Manager adds Products and Reports. Owner sees all, plus Staff and Store in More. Hide what a role cannot use. The server (RLS) is the real check.

## Do not port from the Stitch export
- "State preview" toggle bars and the inline demo scripts (they only simulate loading, empty, error and permission states).
- Tailwind CDN script, runtime Google Fonts link, Material Symbols CDN link, darkMode config (no dark theme for now).
- Mock names, amounts and the six sample product photos. Use them only for seed data.
- Implement states for real: loading skeleton, empty, error with Retry, no permission.

## Known gaps to design in code
Loading skeletons, tablet and landscape counter layout, cashier and manager navigation variants, Malayalam content check, printer hardware flow.

## Sample content for mockups and seed data
Broiler Chicken ₹220/kg, Country Chicken ₹380/kg, Chicken Legs, Boneless, Eggs ₹7/piece.

## Stitch prompt header (reuse for every new screen)
"Mobile-first POS app for a chicken shop in Kerala. Phone 360x800. Material 3, high contrast, large touch targets. Primary #B71C1C, accent #F57C00, background #FFF8F5, font Inter, radius 16px, rupee currency. Bottom nav: Sell, Customers, Products, Reports, More."

## Android version (later)
Keep the same tokens, components and screens. Map tokens to a Flutter ThemeData when that phase starts.
