# Held piece trial: how the drag looks

Pictures for judging the held piece trial (render/heldAbove.ts on cloud/arm-held-above, 093a1afd, with main
b9634671 merged in), from the demo card and the packed cards only.

Each picture has three columns:

1. **main**: the last picture of the drag as main b9634671 draws it.
2. **trial**: the last picture of the same drag with `?heldabove=1`.
3. **finished**: the trial's picture after letting go.

All three show the same piece, moved the same way. Selection marks, snap guides and the distance tag are hidden.
`-whole` is the whole view at a third of its size; `-crop` is 640 x 480 screen pixels at real size around where
the piece ends up. The numbers on each picture compare it with the one to its left: the largest difference of a
pixel (0 to 255), the mean, and how many pixels differ by more than 8.

| Case | Pictures | Trial against main (crop) | Trial against finished (crop) | Main against finished (crop) |
|---|---|---|---|---|
| A piece with its shadow (demo) | demo-shadow | max 54, mean 0.09 | max 111, mean 3.41 | max 111, mean 3.43 |
| Dragged over the card's edge (demo) | demo-edge | the same | max 110, mean 3.36 | max 110, mean 3.36 |
| Hot glue over the piece (packed-solid) | solid-hot | max 233, mean 4.66 | max 218, mean 2.57 | max 233, mean 6.90 |
| Glossy paper: shadow and glare (packed-solid) | solid-glare | max 74, mean 2.45 | max 95, mean 1.52 | max 104, mean 3.76 |
| Glossy piece dragged over the card's edge (packed-solid) | solid-edge | max 210, mean 6.05 | max 183, mean 1.46 | max 224, mean 7.04 |
| Thin see-through paper above, laid over (packed) | packed-thin | max 190, mean 3.88 | max 177, mean 0.84 | max 202, mean 4.58 |
| The 239: packed-solid, a piece in the middle (b) | solid-middle | max 35, mean 0.07 | max 204, mean 8.45 | max 204, mean 8.46 |
| A cut-out with a bump over it (demo, 25ec8063) | demo-bump | max 119, mean 1.96 | max 119, mean 2.24 | max 88, mean 0.29 |

What the pictures show:

- **Demo.** While dragging, the piece's lifted shadow lies under it. It goes when the piece is let go, on main as
  well; that is most of the difference to the finished picture.
- **Hot glue.** Over the moved piece, hot glue keeps the shape it had where the piece was picked (the owner's
  rule), and settles anew after letting go.
- **Packed cards.** Main draws a crowded card's drag pictures as softer drafts, so the trial's last picture of
  the drag is nearer to the finished card than main's.
- **Over the card's edge (b).** A piece dragged over the card's edge shows whole while it is dragged. If it is not
  set to stick out, it is trimmed at the card's edge when let go. That jump is main's own: there the trial differs
  from main by at most 35. It is what makes the 239.
- **Thin paper above.** The trial normally draws a drag with a see-through sheet above the usual way. Here it was
  made to lay the sheet over (the test option `--see-through`), to show how that would look.
- **A cut-out with a bump over it (added later, trial at 25ec8063).** Neither card has an opaque piece lying half over a
  raised one, so the case is made for the picture: on the demo the star is raised 3 mm on foam pads, the tree is put
  half over it, and the star is dragged out from under it. While the star is dragged, the tree keeps the shape it had
  over the star where it was picked: its upper half stands raised, with its shadow beside it. It lies flat once the
  star is let go. Main draws the tree flat during the drag already. The crop is around the tree's top, not around
  where the star ends up.

The pictures were made by `tests/perf/heldabove.mjs --no-handles` (with `--want hot|glare|thin`, `--far 5` for the
edge, `--bump` for the bump, and `--index` for the same piece on main) on this computer's Edge, at a device scale of 1.5.
