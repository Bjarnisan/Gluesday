# Pieces that lie over the fold, on the inside of a card

What happens to a piece on an inside page (or on the back) that reaches past the fold, and how it is to be. 1 January 2027.

## How it was

- **Craft things** (cord, wool, pipe cleaners, tinsel, buttons, eyes, pom-poms, pins) are never trimmed. On the *left* inside page and on the
  *front* they went round the fold and on over the other leaf (`ui/pages/card3d/book.ts` `swing`, which holds for the whole sheet). On the *right* inside
  page and on the *back* they went straight on in the plane of their own leaf: lying open their end sank into the other leaf, standing it came
  out through the paper outside. Those two leaves are placed by a formula of their own, and it does not know the other leaf.
- **Paper and tape** were cut off at the fold, like at every other edge of a page (`model/pages.ts` `pageProject`): half of the piece was missing.

## What a real one does when the card opens and closes

The fold is a hinge along one line. A piece glued over it is held on both leaves, up to some distance from the line, and free in between.

| The card | Thin paper, tissue | Construction paper, felt, cord, wool | Card stock, board, a pipe cleaner |
| --- | --- | --- | --- |
| Lies open | Lies on both leaves and dips with the valley | The same, the dip filled a little | Spans the valley: a straight bridge of some mm |
| Half open, standing | Folds in the card's own line: a sharp crease | A round bend of 2 to 3 mm to either side, a little air behind it | A rounder one, 4 to 6 mm to either side; clear air behind it, its surface the chord of the corner |
| Nearly shut | Folded with the card | The round gets tighter, as the corner has less room | The same; it is pressed into the corner, and holds the card open a little (as thick things inside do already) |
| Shut | Flat between the leaves | Flat, a tight round | Flat, folded for good |
| Opened again | As before | As before | As before, with the mark of its bend (not shown) |

So: how far from the fold a piece leaves the page goes by how stiff it is and how thick, never by the angle; the round it makes there goes by the angle
alone. Nothing moves along the page: what is glued 20 mm from the fold stays there. On the outside (front and back) the fold is a ridge and not a corner: there
everything lies tight round it, and nothing bridges.

## How it is made

- A mark of the card, `Project.crossedAs` 1: new cards, and old ones after Update card. Without it a card is as it was.
- One way for 3D paper and photos, as both place their pages with `book.ts`: past the crease the right page and the back hand over to the leaf
  that swings, at the same height over the page.
- On the inside, within `bridge` mm to either side of the crease, a point lies on a round curve that leaves the one page and meets the other along them, at its own height over that curve.
- Paper and tape keep what lies past the fold, as far as the other leaf reaches; at the other edges they are trimmed as before. They lie on top of what is on that leaf.

- A card with a shape, or a torn or burnt edge (`crossedAs` 2; with 1, which cards made on 1 and 2 January have, paper is cut off at the fold there): what goes over ends at the edge of the other leaf. Both leaves are one shape (`cut/hinge.ts` bothLeaves), and along the fold runs no edge.

## Pages one by one: Standard and printing

What they showed before (measured 2 January 2027 on a card with seven pieces over the fold, on all four pages, `docs/research/over-fold-2` on `cloud/over-fold-2-pictures`): Standard drew
the open page alone, and everything stopped in one straight line at the fold; turned to the other page, nothing of it was there. The pictures of the pages, the picture of the open card, the sheet
printed at home and the one for a print shop are made of the same pages: each piece was printed half, on both faces of the sheet, and its other half was missing beside it.

- The other half is the very piece, laid where it is on that page (`model/overPage.ts`): the same id, seed and build. So nothing is cut twice, and its two halves are two parts of one picture.
  Where the pages meet on the printed sheet the step from pixel to pixel across the fold is the one beside it (1.5 to 2 of 255).
- It lies on top of what is on that page. Where two pieces of two pages go over the fold and meet, one of them is on top on both sides of it: that of the inside right, and of the front.
- A bow at the end of a strand goes over as well where the strand itself ends before the fold (`craftbox/knot.ts` BOW_REACH).
- It is drawn only: it is in no list, and cannot be picked there. A page that has nothing of its own is printed if something comes over. A kit has each piece once.
- It costs no picture more: some pieces more are drawn in the one there is (1.26 s instead of 1.24 without a graphics card, within what it differs by itself), and only on a card that has any.

## Between the leaves, and fancy scissors (`crossedAs` 2)

- The two leaves of a heart part above and below the fold. What may stick out (`background.overEdge` 'out', as new cards have it) is whole there, in Standard, in the picture of the open card, in 3D paper and in photos: from leaf to leaf it lies on both and bends in the fold. The page is handed on with `overEdge` 'gap' (`model/cardShapes.ts` asPage); what has that ends at the card's outline with the gap filled in (`cut/hinge.ts` spanned): the line from the fold to the nearest peak on either side is left out.
- Through the gap one sees what is glued on the outside. Under an open card it was pushed down through the table at the fold; now it is pressed flat on it (`overFold.ts` onTable).
- A rectangle cut with deckle or pinking scissors had their teeth along its fold too, so nothing could go over it. It was cut while it was shut: its fold is straight now and both leaves have the same line (`cut/snippedRect.ts`), and it has an outline of its own as a burnt card has.
- A view that puts all pages together takes the open page as the flat view has it. With the half that comes over in it, a piece of the page beside it was there twice, and standing its own half was gone (only on `cloud/over-fold-2` and -3, never released): that half is left out there (`Engine.renderInput`).

## Not done

- What sticks out of a card with a shape anywhere but between its leaves is trimmed: a card stands on its edge, and what hung down there would go through the table. On paper the line to cut runs along the card itself, so what spans the gap is cut there.
- Glue, glitter, paint and what is written end at the page, as they do at the edge of any card; so does the glue under a piece.
- On the screen each page has its own light, so the two halves differ by what the bare pages differ by; printed they do not.
