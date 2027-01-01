# Pieces that lie over the fold of a card

Pictures only: this branch is never merged. The code is on `cloud/over-fold`, how it behaves as the card opens and closes in `docs/research/OVER_FOLD.md` there. Before above,
after below; every piece is on the right inside page and reaches 30 to 44 mm past the fold.

| File | What it shows |
| --- | --- |
| `standing-inside.png` | The card half open, in 3D paper. **Look at this one first.** From the top: cord, pipe cleaner, tissue, construction paper, card stock. Tissue follows the fold, card stock spans it with a round bend. Before, cord and pipe cleaner went on through the left leaf, and paper was cut off |
| `open.png` | The same card lying open, with a strip of clear tape as well |
| `hole-mended.png` | **Not a photo:** the photo's own bodies close up at the fold, without light. Above standing, below open. The white wedge in the blue strip and its cure |
| `*-before.gluesday`, `*-after.gluesday` | The same card with its fold at the side and at the top, to open and to photograph |

There is no real photo here: the ray tracer needs more memory than the machine without a graphics card has. That a photo places every piece on the other leaf is held by a
test (`app/src/raytrace/shape/__tests__/overFold.test.ts`), not seen.

The brighter-looking stripe in the bend of the card stock is the room's sheen missing there, where it faces the eye; its light is the same.

Drawn without a graphics card.
