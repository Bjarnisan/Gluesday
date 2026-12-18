# The side bars are boards lying on the work surface

Ledger: UI-94 (a different texture from the work surface), UI-95 (clearly a different level). Source: the owner's messages of
18 Dec: "the background of the side bars has to be a different texture from the work surface" and "the side bars also need
to be clearly on a different level from the rest of the background so they are visually separated".

## What was wrong

`.toolbar` and `.rightpanel` had no background, border or shadow: they were transparent and showed the page background
(`theme.css` `body`: a colour, a vignette and the CSS desk texture). The work surface is a different layer (the WebGL
table drawn in the viewport). In Construction Paper both were the same green grid mat, in Corkboard both were brown
cork and kraft, in Holiday both were linen, in Midnight both were felt (luminance ratio 1.1 : 1). The menu bar and the
status bar already had a paper sheet with a shadow, so they read as paper on the desk; the side bars had nothing.

## The design

Each bar is a sheet of mount board laid over the work surface, under the menu bar and status bar. Level order: table and
work surface, then boards, then panels, tabs and the sticky note, then chips.

- **Drawn by** the kit `PaperSheet`, the same component as the menu bar, so every look keeps its own edge: the inner edge
  (right edge of the tool strip, left edge of the right panel) is cut, torn or deckled by `boardEdgeKind(theme)` (torn on
  Newsprint and Midnight, the look's own cut elsewhere); the outer, top and bottom edges are straight and run under the
  window edge, the menu bar and the status bar.
- **Colour** per look (`themes.ts` `colors.board`, `boardEdge`, `boardInk`, exported as `--ui-board`, `--ui-board-edge`,
  `--ui-board-ink`): kraft chipboard `#85694f`, construction lilac `#7a63c4`, newsprint black stock `#2a2a2a`, holiday
  burgundy `#6f222b`, midnight near-black navy `#0a0f1f`, corkboard slate `#3f5468`. The colours sit outside the panel
  papers and tab-flag colours, so nothing placed on a board can vanish.
- **Texture** from the kit paper family only (`--tex-paper`, `--tex-mottle`): kraft fibre, construction, newsprint,
  cardstock, dark and aged paper. The work surface is always the desk or surface family (wood, cutting mat, toner, linen,
  felt, cork, kraft desk, none), so a bar texture can never equal a work-surface texture, including a future wooden
  table. The CSS desk texture no longer shows behind the bars.
- **Thickness**: the lighter paper core shows 3 px (2 px on the torn looks) beyond the dyed face along the inner edge.
- **Cast shadow**: a hard 1 px underside line on the inner edge (so the edge reads over light surfaces such as wood and
  linen), then the kit's soft shadows (blur 8 px or less, no other blur). The left board casts down and right onto the
  work surface (light from the top left); the right board's shadow would fall off screen, so towards the work surface it
  gets only the ambient and downward shadow (x offset 0) and relies on the rim.
- **Overlap**: each sheet reaches 4 px (8 px on the torn looks, `--ui-board-over`, so the tear stays clear of the tool
  buttons and hotkey chips) over the work surface and 12 px under the menu bar and status bar. Paint only: no layout
  rectangle changes, the sheets are `pointer-events: none`.
- **Marks drawn straight on a board** (focus rings of the tools and tabs, the layer-list fold grip) use `--ui-board-ink`.
- Nothing animates, so Less motion needs nothing.

## Where the CSS lives, and why it has extra classes

`ui/theme/theme.css` loads BEFORE `kit.css`, `panels.css` and `app.css`, so a rule there with the same specificity as a
later rule loses. The board rules therefore carry one extra class (`.pk-sheet.bar-sheet-l`, `.rightpanel.rp`,
`.toolbar .tb-help`, `.rightpanel .rp-split .rp-split-grip` ...) and work wherever they are placed. The prototype that
hid this was appended last; the version here was checked in the real position. `.rp` is `overflow: visible !important`
now (it was hidden, which clipped the right board's shadow); the panel contents still scroll inside `.rp-body` and
`.rp-props`.

## Measured (headless Edge, the real app, six looks, 1440x900 and 1024x700)

- Layout: 96 rectangles (tool strip, viewport, canvas, right panel, menu bar, status bar, every tool button and tab) are
  identical before and after in every look at both sizes; tools stay 44x44; a click in the overlap hits the canvas.
- Luminance step between a bar and the surface (before to after): kraft 1.31 to 1.64, construction 1.56 to 1.76,
  newsprint 3.9 to 3.4 (the bar is now black stock with a rim and a shadow), holiday 4.1 to 3.7, midnight 1.10 to 1.22
  (carried by the blue board against the red felt and by the rim), corkboard 1.32 to 1.79. The surface darkens next to
  the left bar edge by 0.43 to 0.63 (about 4 times the old 0.07 to 0.13).
- All 36 look and work-surface pairs were read at 25 % size; every pair reads as a raised board, including over wood.

## Tests

`ui/theme/__tests__/boards.test.ts`: every look declares the three colours; the board ink is at least 4.5 : 1 on its board;
the rim is at least 2.5 : 1; a board is not its look's desk colour; a board texture kind is never a surface kind; the edge
kind rule. Layout identity is a headless measurement (above), not a unit test.

## Known limits

- The weakest pairs: the Kraft board over the "kraft desk" surface (luminance 1.19, the same brown hue; legible through the
  rim, the line and the shadow) and Midnight over felt (1.22).
- The left board's lit rim sits on its inner (right) edge, the unlit side. The kit's rim convention is top and left; the
  bright rim is what separates the board on dark surfaces. A strict kit-lighting version would shade that edge instead.
- Focus rings on the lilac and chipboard boards measure 4.5 : 1 against the board colour and about 3.4 to 4.1 : 1 against
  the textured pixels; that meets the 3 : 1 rule for a focus indicator without a 4.5 margin everywhere.
- Pre-existing, not changed here: the tab flags are 33 to 36 px tall (below 44), the hotkey chips on the tools use a 10 px
  font, and at a 280 px panel width the Refs tab touches the panel's right edge.

## Open questions (non-blocking)

Should the boards also be taped or pinned down (`PaperSheet tape="corners"` gives masking tape, washi, silver tape or pins
per look)? Should the Tabs low-contrast check compare against the board colour instead of the desk colour? Should the
per-look CSS desk texture be retired now that the boards cover it, or reused by the finite-mat-on-table job?
