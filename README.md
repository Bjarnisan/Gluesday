# The bent rims of poked holes in 3D paper (`cloud/hole-rims-3d`, CUT-243 there)

**Finished: `cloud/hole-rims-3d` at `e5ea060e` is ready to be looked at in 3D paper.** Its suite fails only where main does here (`sameBits`, `threadFit`).

One sample card, **before** and **after**: the same card, ids and seeds; only the mark `pokedAs` differs. Open it with a build of the branch and choose
3D paper. Two rows of four holes (pin, awl, pencil, punch), made by an unsure and by a sure hand, two rows of holes that share their paper, and eight holes through
two glued sheets.

| Picture | |
|---|---|
| `1-from-above.png` | From above the painted rim was good already; now it is the paper. Two pencil holes beside each other have the strip between them that the photo shows |
| `2-from-the-side.png` | Seen from the side the rim has height and the tongues hang into the hole |
| `3-in-a-glued-piece.png` | The same through a glued sheet |
| `4-the-photo.png` | The photo, whose code lays the holes here too |

## What it costs (65 holes, drawn by the processor, each picture to its end)

| | Painted rims | Bent rims |
|---|---|---|
| A picture of a drag | 1.41 s | 1.38 s |
| A picture of a turn | 1.37 s | 1.47 s (7 % more) |
| First laying of 48 holes | 0.4 s | 1.8 s, in steps of 0.14 s at the most |
| One hole more | 0.2 s | 0.5 s, in steps |
| Nothing changed | nothing | nothing |

The shares are what counts, not the seconds. On a graphics card the 7 % should be less, for it is only triangles: not measured.

**Worth a look on a graphics card:** a turn of this card, a drag of the red sheet (its light must go along), and a card that stands open (painted rims, as before).
Painted as before: tape with holes, a card that stands open, and Ray traced while one works.
