# Brand Guidelines — Sliced Bill (CutBill / Chicken Shop POS)

## 1. The Mark
- **Concept:** **Sliced Bill** — a rounded receipt card cleanly sheared by a diagonal cut (`22 px` channel on a `256×256` grid) with a single bold header pill (`100/100` SVG audit).
- **Files (`design/brand/`):**
  - `cutbill-symbol-color.svg` — Two-tone master (`#B71C1C` + `#F57C00`) for light backgrounds (`#FFFFFF`, `#FFF8F5`).
  - `cutbill-symbol-small.svg` — Bold-cut version (`26 px` gap, `24 px` pill) for `< 32 px` favicons and badges.
  - `cutbill-symbol-mono-b71c1c.svg` / `cutbill-symbol-black.svg` — Single-color print / stencil / thermal receipt header use.
  - `cutbill-symbol-white.svg` — Reversed for `#B71C1C` tiles and dark surfaces.
  - `cutbill-app-icon.svg` — Rounded-square `#B71C1C` app tile (`rx = 57.6`) with optically centered white symbol (`-2%` vertical offset).

## 2. Colours
| Role | Hex | Usage |
|---|---|---|
| Primary Red | `#B71C1C` | Upper ticket, app icon background, monochrome brand mark |
| Warm Orange | `#F57C00` | Lower sheared slice fill in two-tone mark only (never small text or thin icons) |
| Canvas Cream | `#FFF8F5` | Approved light app background |
| White | `#FFFFFF` | Surface background, reversed mark on `#B71C1C` tile |

## 3. Clear Space & Minimum Size
- **Clear space:** Maintain at least `24 units` (`~10%` of the mark width, roughly the thickness of the diagonal cut channel) around all four sides.
- **Minimum sizes:** `16×16 px` digital (use `cutbill-symbol-small.svg` / `favicon.ico`); `12 mm` print width.

## 4. Misuse Rules
- Do not change the cut angle or separate the two pieces farther apart.
- Do not place the two-tone (`#B71C1C` + `#F57C00`) symbol directly on a `#B71C1C` red surface — use `cutbill-symbol-white.svg` instead.
- Do not add drop shadows, gradients, outlines, or extra lines inside the lower slice.

