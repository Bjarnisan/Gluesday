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

## Not done

- Standard, which shows one page at a time, and printing: each page ends at its fold, as before.
- Cards with a shape, or a torn or burnt edge: paper is still cut at the fold there. Craft things go over it.
- Glue, glitter, paint and what is written end at the page, as they do at the edge of any card.
