# HR+ design

Read this before any UI work. The values live as CSS variables in
`src/app/globals.css` (`:root` for light, `.dark` for dark, one block per
colour scheme) and are exposed to Tailwind through `@theme inline`. Use the
tokens, never raw hex: `scripts/checks/tokens.cjs` lists any that slip in.

## Feel

A calm, paper-like work tool. One warm accent, quiet surfaces, real data on
screen. Things move only to explain what happened (a row collapsing when
removed, a number rolling in, a sheet sliding up). No gradients on text, no
glass, no orbs or blobs as filler, no infinite animations in the app.

## Colour

Three schemes, each with light and dark. The accent is the only loud colour:
use it for the main action on a screen and almost nothing else.

| Token | Marigold (default) light / dark | Use |
| --- | --- | --- |
| `paper` | `#f5f6f9` / `#0f1528` | Page background |
| `surface` | `#ffffff` / `#151d35` | Panels, cards, dialogs |
| `surface-2` | `#eef0f5` / `#1b2442` | Hover, table heads, quiet fills |
| `field` | `#eef0f6` / `#1b2442` | Inputs |
| `ink` | `#18203a` / `#eceff7` | Text, primary icons |
| `ink-2` | `#4a536e` / `#b0b7cb` | Secondary text |
| `ink-3` | `#5f6882` / `#8a92a8` | Metadata, hints (still 4.5:1) |
| `line` / `line-strong` | `#e1e4eb` `#c9cedb` / `#253053` `#34406a` | Borders, dividers |
| `marigold` (accent) | `#e39b12` / `#f3b23a` | Main action, focus of a screen |
| `marigold-ink` | `#8a5a00` / `#f3b23a` | Accent as text |
| `teal` | `#0d7a6e` / `#45c4b0` | Success, approved, money in |
| `rose` | `#be3d57` / `#f07c92` | Errors, destructive, rejected |
| `sky` | `#2f6bd8` / `#7aa5f5` | Info, links, focus ring |
| `*-soft` | tints of the above | Pill and banner backgrounds |
| `brand` | `#22305e` / `#1b2550` | Sign-in and marketing surfaces |
| `scrim` | `#0b1020` at 40–45% | Backdrop behind dialogs and the phone menu |

Other schemes swap the accent and brand: **Harbor** accent `#1f5fd1`, brand
`#2550e0`; **Grove** accent `#c2562b`, brand `#1f4d3a`.

Rules: never colour alone (pair with an icon or word); text meets WCAG 2.2 AA
in both modes; status colours mean the same thing everywhere (teal good, rose
bad, marigold needs attention, sky information).

## Type

- Display: **Bricolage Grotesque** (`font-display`) for h1–h3, big numbers, card titles. Weight ~620, tracking −0.015em, line-height 1.15, `text-wrap: balance`.
- Text: **Instrument Sans** (`font-sans`), 15px base, line-height 1.5, `text-wrap: pretty`. Numbers in tables and stats use `.tabular`.
- Scale (≈1.2): xs 12 · sm 14 · base 15 · lg 18 · xl 21.6 · 2xl 26 · 3xl 31 · 4xl 41.6 · 5xl 57.6 px.
- On phones, form fields are at least 16px so iPhone doesn't zoom.

## Space, shape, depth

- Spacing on Tailwind's 4px grid. Tight inside a group (gap-1.5 to 3), looser between groups (gap-5 to 8, py-12 to 16 between page sections).
- Radius: panels 14px (`--radius-panel`), controls 8px (`--radius-control`), pills full. Nested corners: inner radius = outer radius − padding.
- Shadow: one token (`--shadow`), used for raised things only (featured card, open menu, dialog). Panels are flat with a 1px `line` border.
- Touch targets at least 44px; buttons have space between them.

## Components (`src/components/ui.tsx`, `ui-base.tsx`)

- `Button` (`accent` for the one main action, `outline`, `ghost`, `destructive`), `SubmitButton` (shows working, blocks a second tap).
- `Panel` (titled card), `Stat` and `KpiTile` (size by their own width with container queries), `Pill`/`StatusPill`, `Avatar`, `Progress`, `Segmented`, `EmptyState` (one button that fills the empty state), `PageHeader`.
- `Dialog`/`DialogContent`: centred on wider screens, a **bottom sheet on phones** with a grab bar (drag down to close) and a Save row that sticks above the keyboard. `side="right"` is a full-height side panel.
- `FormDialog`: keeps what was typed on any error, shows "Still saving…" after 6 s, and the conflict note when someone else saved first.
- Deletes don't ask "Are you sure?": they happen at once and the toast offers **Undo** (`deletedToast`, server keeps the rows 10 minutes). Only actions that can't be undone (finalising payroll, deleting the company) still confirm.
- Toasts (sonner): short; errors that need action stay until dismissed.

## Motion

- Under 300ms for UI changes, springs for things that move, nothing for things that don't need to.
- Always a `prefers-reduced-motion` version (no movement, same information).
- Small details we use: numbers roll in (`Odometer`), approve stamp, row collapse on remove, theme wipe, tab bar tucking away on scroll.
- Decorative motion is CSS on the compositor (transform, opacity), never JavaScript every frame.

## Layout

- Page layout uses media queries; cards that appear in both wide and narrow places use container queries.
- Works from 320px (400% zoom) with nothing cut off; long text wraps on phones rather than hiding behind "…".
- Long sections below the first screen use `.cv-auto` (content-visibility) with a remembered height.
- Phones: bottom tab bar, popups as sheets, main feature one tap from home.

## Words

Plain, specific, in the product's voice: say what happened, who can fix it
and the next step. No "Something went wrong", no "Welcome back!", no
buzzwords, no "(s)" plurals, no claims we can't prove.
