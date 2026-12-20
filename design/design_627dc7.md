# Design System: Chicken Shop POS
 
Source of truth for UI. Mockups are generated in Google Stitch and saved as screenshots in /design. If a screenshot and this file disagree, ask me.
 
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
 
## Sample content for mockups and seed data
Broiler Chicken ₹220/kg, Country Chicken ₹380/kg, Chicken Legs, Boneless, Eggs ₹7/piece.
 
## Stitch prompt header (reuse for every new screen)
"Mobile-first POS app for a chicken shop in Kerala. Phone 360x800. Material 3, high contrast, large touch targets. Primary #B71C1C, accent #F57C00, background #FFF8F5, font Inter, radius 16px, rupee currency. Bottom nav: Sell, Customers, Products, Reports, More."
 
## Android version (later)
Keep the same tokens, components and screens. Map tokens to a Flutter ThemeData when that phase starts.