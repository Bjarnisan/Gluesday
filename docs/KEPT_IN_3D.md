# What is kept in 3D paper and photos, and how far it reads (1 Jan 2027)

A builder (`three/scene3d/build.ts`) keeps what it made and makes it anew when its key changes. A key named what touches the box of a sheet; but a sheet
reads the ground beyond its box, and what lies there writes beyond its own. A piece moved to beside it, without touching, left it as it was until something
else changed. Found with a film of glue, by the tests (`docs/SPEED_TESTS.md`); it was so for every sheet.

## How it was looked for
- One thing on a small card (44 of them: papers, glues, tape, the craft box) and another (paper, button, tape, white glue, hot glue) moved to 6 mm down to
  0.02 mm from it, on four sides; in 3D paper and in a photo. After every step: is it what a builder makes that knows nothing?
- Seven cards (flat, with a burnt edge, heart, hot glue, craft box, burnt hole, crumpled) whose pieces go about at random, about 4,000 moves, the last 1,284 with the finished code. The burnt edge only in 3D paper.

## What was looked at

| Kept | Reads beyond its box | Was there a gap | Now |
|---|---|---|---|
| film of glue under a piece, glue layer as a film | 1 cell of the ground (0.4 mm, photo 0.2) | yes: beside paper up to 0.5 mm wrong (photo 1.4), beside a button 2 mm | the key names all within 4 cells: 2 that are read, 2 that a neighbour lies beyond its outline (the most `latticeUnder` allows both) |
| paper, flap, sticker, foil folded over | 1 cell, foil nearly 2 | yes, the same | the same |
| tape | 1 cell; in a photo nearly 2 | photo: yes, up to 1.7 mm beside a button; 3D paper: none seen | the same |
| long fibres of torn washi; a piece on pads | as far as the fibres go (5 mm at most); pads stick out by half a millimetre | fibres: yes, seen at 3 mm; pads: with their paper | the key names all within 6 mm more; whether it is laid anew goes by the ground under the fibres themselves |
| paper pressed on hot glue (photo) | hot glue within 8 and 40 mm holds it flat | yes, up to 0.4 mm | the key says how it is held, one answer for each 2 mm |
| the card's burnt edge, and the films on the card with it | what is glued on within 9.5 mm of the edge holds it down | yes: up to 2.6 mm (3D paper) | the key names what comes that near |
| glue layer over a burnt hole | where the papers under it end | yes: its name had only their number, so its triangles stayed | its name goes by what is open |
| cord, wool, pipe cleaners under paper, and the paper over them | the strand: paper within 4 mm | no: named by its place, 4 mm wide | - |
| buttons, eyes, cotton wool, pom-poms, pins | up to 4 mm (small cotton wool) | no: it asks for all in a circle round its picture, which has an empty rim | - |
| what presses pom-poms and wool down | nothing | no: kept with the very meshes over it | - |
| hot glue and other glue with a body | the ground under it | no: looks at the ground itself (`glue.ts` planKey) | - |
| strips of tape that hold paper down in a photo | 8.5 mm | no: all strips are in the key | - |
| rim of a burnt hole | all that is glued on | no: all meshes are in its key | - |
| marks of lifted pieces, tissue behind a window, what is glued behind, page behind a hole | only the card | no | - |
| sheets for the tracer | nothing of their own | no: the same to the last bit | - |

## What it costs
In 3D paper a sheet near which something moved asks whether the ground under it is another, and lies as it lay if not: a drag that stays clear makes as many
sheets as before (`beyondBox.test.ts`). A card with a burnt edge takes longer when something is put down near that edge, because it was not done
before: see below. In a photo a sheet with something within 0.8 mm is laid anew.

## The burnt edge, next to what was put down (1 Jan, `cloud/burnt-edge-quick`)
A card of ordinary size, its edge burnt, with six pieces and two lines of glue; in the cloud, medians of 12 moves near the edge and 10 that stay clear, three runs.

| One build after a move | Before | Now |
|---|---|---|
| near the edge | 701 ms, 934 steps | 372 ms, 258 steps |
| clear of it | 303 ms | 319 ms (306 in a fourth run: the same but for the noise) |
| longest single step, near the edge | 62 to 68 ms | 64 to 70 ms: the map of how far all is from the edge, in every build |
| memory of the page after it | 128 MB | 115 MB |

Most of the 0.4 s was all 293,000 points of the card, and those of the films on it, set out and bent anew; then the noise of the lift and a distance map of the
whole sheet. Now `burntSheet.ts` keeps how the edge lifts where nothing holds it, looks only 3.5 mm round what does, compares the lift with the one before,
and bends the points again where it is another (`bentAnew`), from the unrounded numbers they were first made from. The rest is copied. The same to the last
bit: `burntHeld.test.ts` (it also counts the work: 1.7 million against 9.1), `samescene` with names, and 112 builds of four cards compared with the code before.
Not so on a card that has a burnt hole as well: its mesh is bent round the hole first, with all that lies on it, and is another each time.

**What was left,** about 260 of the 320 ms of every build of such a card, also of one where nothing near the edge moved: the card's singed picture and that map. Kept since:

## The card's burnt edge and its brown (1 Jan, `cloud/singed-kept`)
`build.ts` Singed: how far all is from the card's burnt edge, and the card's picture with the brown along it.

| Kept | Is made from | Is known by |
|---|---|---|
| the map of the edge (`cardEdge`) | size of the card, its outline, where the fold is | width and height in mm, the key of the outline (`cut/cardOutline.ts`; none for a plain rectangle), fold and page |
| the picture (`singedCard`) | that map, the card's colour, whether it has a shape | the map's name, colour, shape |

Neither reads what is glued on, nor holes and marks of a fire: those come on top (`firedBy`, films). Creases are painted on a copy (`pinched.ts`), the graphics card only reads.
One set for each page that a builder has made meshes of; it goes when the card is not burnt any more, with the page, and with the card.

| One build after a move (same card as above, two runs) | Before | Now |
|---|---|---|
| near the edge | 303, 318 ms | 84, 86 ms |
| clear of it | 254, 283 ms | 59, 61 ms |
| longest single step, near the edge | 55, 60 ms | 7, 8 ms |
| memory of the page after it | 117 MB | 124 MB |

`singedKept.test.ts`: 17 cards, each another in one thing, in one builder. That the shape is in the name of the picture no test can see: a card with a shape has another outline too.
