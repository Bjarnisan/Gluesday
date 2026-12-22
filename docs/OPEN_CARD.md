# A card that opens

The owner asked for all four pages at once: front, inside left, inside right, back. This is the design of the first
version. The geometry of the fold itself is in `docs/research/PAPER_BENDING.md`.

## What the document holds

`Project.opening` is absent on a single card, so an old card is simply a front and nothing else changes.

```ts
opening?: {
  v: 1;                        // version of this block; a newer one is refused, not half read
  fold: 'side' | 'top';
  open: 'front' | 'inside-left' | 'inside-right' | 'back';
  parked: { [page]?: { face, layers, groups?, peels? } };  // every page except the open one
}
```

`project.layers`, `project.background`, `project.groups` and `project.peels` are **the open page**. Turning a page parks
them and takes the other page out. Every tool, panel, menu and renderer therefore works on the open page without
knowing that pages exist. A page that was never used is not stored at all.

The research note suggested a `face` tag on every layer instead, because it thought swapping would break undo. It does
not: an undo step is a snapshot of the whole document, parked pages included. Undo across pages puts the card back as it
was, on the page where the change was made. The tag would have needed changes in about 20 files.

Turning a page is not an undo step and does not make a saved card "changed".

## Per page and per card

| Per page | Per card |
|---|---|
| pieces, groups, peel marks | paper (one sheet, folded), its edge, the table under it |
| colour of the face, printed picture and its framing | size, light, camera, style, skill and other piece defaults |

A page not yet used has the paper's own colour; on dyed-through paper it has the card's colour.
The style is the card's: changing it recolours every page and restyles their pieces, in one undo step.

## The fold

- `side`: the fold is the front's left edge. Open, you see inside left and inside right.
- `top`: the fold is the front's top edge. The card opens upwards; the same two pages are called inside top and inside
  bottom.
- The size of the card (portrait or landscape) is the size of one page. Opened, it is twice as wide (side) or twice as
  tall (top).
- Pieces do not cross the fold in this version. Each belongs to one page.
- Where the pages sit on the sheet: outside = back beside front, inside = left beside right (`SHEET` in
  `model/pages.ts`). The print work and the 3D view read this.
- **Every page reads upright on the finished card**, lying, standing or turned over like a page (sideways). So in a top
  fold the back is turned half round on the unfolded sheet, its top at the fold. The back is still edited, shown in the
  strip and saved on its own the right way up.
- Printed on both sides, the sheet must be turned on the edge the app names; on the other edge the inside comes out upside
  down (`export/__tests__/readsUpright.test.ts`).

## In the interface

A card gets pages from Edit, or from the menu on the
bare card: "Fold the card". Only then a small strip of four pages
appears at the bottom of the card view, with a small real render of each page, made when the browser is idle. Fit
leaves room for it. A single card shows nothing new.

- Click a page to turn to it. PageUp and PageDown turn too.
- A piece's menu has "Move to" and "Copy to" for the other three pages. The piece keeps its place on the page.
- "Make it a single card" keeps the front. It asks first when other pages have pieces, and Undo brings them back.

## Export

"Save every page" in the strip gives one zip: a PNG per page and the open spread (the two inside pages side by side, or
one above the other, with the fold). The fold is a soft valley in one sheet (`ui/pages/foldLine.ts`): the side
facing the lamp a little lighter, the other darker, a broken line of worn fibres at the bottom, straight at every level, and clumsier for
young hands. The Export dialog stays as it is and exports the open page. Anything else that
needs a page calls `pageProject(project, page)`, which returns an ordinary single card.

## The folded card in 3D

Only in the 3D paper mode, only for a folded card: Closed, Open and Standing beside the page strip. The outer edge of the
front can be dragged. A page in the strip turns the card to that page and editing goes on flat; so does Escape.

`ui/pages/card3d`: `book.ts` turns the four page scenes into one folded sheet at any angle (pure geometry, both folds),
`cardView.ts` moves it and hands it to the renderer through `ThreeRenderer.pose`, `project.ts` places the grip. Nothing
is stored with the card. The crease, its skew and how far the card closes follow the skill. Exports are always flat.

Drawing and handwriting stay on their own page's leaf, and every kind of layer is tested on every turned page of both
folds (`card3d/__tests__/everyKindPosed.test.ts`). While the card moves a picture gets one light pass (hard shadow
edges); it softens when it stops.

Not yet: light through paper on the folded sheet (off), relief of crayon and paint lit for the turned page (it is lit as
if the page lay flat), dragging the edge of a standing card.

## Known limits of this version

- A crooked fold shows in the open spread only (off centre, askew, unevenly pressed; always a straight line). The spread's outer edges stay a rectangle:
  closed edges that do not meet show in the 3D view.
- The thumbnail of a saved file shows the page that was open.
- The saved undo history grows faster on a card where you turn pages often.
