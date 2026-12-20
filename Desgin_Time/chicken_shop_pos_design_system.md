---
name: "Chicken Shop POS"
description: "Mobile-first Material 3 design system for a high-contrast, one-handed chicken shop point-of-sale PWA in Kerala."
---

# Design System: Chicken Shop POS

Source of truth for UI. Mockups are generated in Google Stitch and saved as screenshots in /design. If a screenshot and this file disagree, ask me.

## Overview

Chicken Shop POS is a fast, high-contrast, mobile-first point-of-sale PWA built for busy counter staff, managers, and shop owners in Kerala. The interface follows a **Material 3** utility-first aesthetic: crisp white surfaces over a warm off-white canvas (`#FFF8F5`), anchored by a bold deep red primary (`#B71C1C`) and warm orange accent (`#F57C00`). Every interaction is tuned for one-handed operation on a 360px phone—prioritizing 3-tap sales, large 48px+ touch targets, numeric keypads, and zero unnecessary typing.

## Principles
- Mobile-first at 360x800. Tablet/landscape layout for the counter is a later step.
- Sale screen is the home screen. Fewest taps wins.
- Minimal typing: use tiles, chips, number pads and toggles.
- Large touch targets (min 48px), high contrast (WCAG 2.1 AA).
- Plain words in errors, always with a Retry button.

## Tokens
- Primary: #B71C1C (deep red)
- Accent: #F57C00 (warm orange)
- Background: #FFF8F5
- Surface: #FFFFFF
- Success: #2E7D32
- Danger / outstanding debit: #C62828
- Text: #212121, secondary text #616161
- Font: Inter (fallback Roboto)
- Radius: 16px cards, 12px buttons, full-round chips
- Spacing scale: 4, 8, 12, 16, 24
- Style: Material 3 components
- Currency: Rupee symbol, e.g. ₹220/kg. Weight in kg or g.

## Colors

The palette preserves the shop's high-contrast **deep red** primary (`#B71C1C`) and **warm orange** accent (`#F57C00`) on a warm `#FFF8F5` background and crisp `#FFFFFF` cards. Functional status colors (`#2E7D32` success and `#C62828` danger/outstanding debit) remain distinct from brand actions so cashiers can spot unpaid credit balances and completed sales at a glance.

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

**Inter** (with Roboto fallback) provides clean tabular legibility for rupee prices, weights in kg/g, and PIN/number pads on 360px screens. Numerals use `tabular-nums` in prices, totals, and keypad buttons so amounts align cleanly during fast counter entry.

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

## Screens
1. Login: phone + 4 digit PIN keypad, logo on top.
2. Store setup (owner): name, address, phone, logo, Invite staff card.
3. Sale (home): category chips, 2-column product tile grid (photo, name, price per unit), sticky cart bar (item count, total, Checkout), customer selector top right (default Walk-in).
4. Weight entry: bottom sheet, big number pad, live line total, skin/skinless and cut options, Add to cart.
5. Cart and payment: item list, discount, total, payment mode buttons (Cash, UPI, Credit), paid amount for partial, customer picker with + New customer, Complete Sale.
6. Thank you: green check, customer name, total, Send bill on WhatsApp, New Sale.
7. Customers: searchable list with outstanding balance in red. Detail: balance card, Record Payment, Repeat Last Order, Remind on WhatsApp, history timeline.
8. Products: grouped by category, photo, price, active toggle, Add product button. Edit screen with photo upload, unit, price, price history link.
9. Staff: list with role badge and active toggle. Detail with permission switches (edit price, void, discount, view reports).
10. Today dashboard: total card, Cash/UPI/Credit cards, top items chart, outstanding debit, recent sales with staff name.
11. Sales log: filters (date, staff, mode), detail with Void (reason required).

## States every screen needs
Loading, empty, error with Retry, no permission message.

## Components to build once and reuse
ProductTile, CategoryChip, NumberPad, CartBar, PaymentModeButton, CustomerRow, BalanceBadge, RoleBadge, PermissionSwitch, StatCard, EmptyState, ErrorRetry.

### Component Kit files

Styled HTML sticker sheets in `components/`, with `<!-- COMPONENT: name -->`
comment markers. Read each file before use.

- **Alert** → `@components/alert.html` — `alert-info`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Chip** → `@components/chip.html` — `chip-action`, `chip-input`, `chip-with-icon`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`

## Sample content for mockups and seed data
Broiler Chicken ₹220/kg, Country Chicken ₹380/kg, Chicken Legs, Boneless, Eggs ₹7/piece.

## Stitch prompt header (reuse for every new screen)
"Mobile-first POS app for a chicken shop in Kerala. Phone 360x800. Material 3, high contrast, large touch targets. Primary #B71C1C, accent #F57C00, background #FFF8F5, font Inter, radius 16px, rupee currency. Bottom nav: Sell, Customers, Products, Reports, More."

## Android version (later)
Keep the same tokens, components and screens. Map tokens to a Flutter ThemeData when that phase starts.
