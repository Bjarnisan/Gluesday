# Spill cocoa

Right-click the bare card (or the Edit menu's fire group) and take **Spill cocoa**. A mug comes out beside the card with a
paper slip. What is spilt is dried and becomes part of the card.

## Parts

| File | What it does |
|---|---|
| `spill/session.ts` | Is the mug out. The only part loaded with the app besides the drawing of an existing stain. |
| `spill/sim.ts` | The liquid on a grid: film flow with momentum and a pinning threshold, uptake, creep, dye, drying, towel. |
| `spill/card.ts`, `view.ts`, `mug.ts`, `table.ts` | The user's card as ground, the live wet picture, the mug, the hand's side of it. |
| `spill/keep.ts` | The dried marks become `project.spill` and `layer.spill`, and slid pieces move: one undo step. |
| `spill/wick.ts` | The gap under a paper edge: the stain touches every piece it reaches, all the way round. |
| `model/spill.ts` | The stored map (`v: 1`, checked on load), in the thing's own coordinates, so it goes where the thing goes. |
| `build/spillPiece.ts`, `render/spillCard.ts`, `spill/look.ts` | The stain on built pieces and on the card. |
| `spill/relief.ts` | The waves as a height map: lit in the flat view, built into the sheets of 3D paper and ray traced. |

A card without a stain runs none of the drawing code (`hasSpill`).

## Controls

"Knock it over" (or Enter, or click the mug); arrows tip the card while it is wet; "Paper towel", then press to dab and
drag to rub (arrows move it, Space presses); "Set it down", then click or arrows and Enter, for a ring; "Let it dry"
(or wait); Escape puts the mug away; Ctrl+Z takes it back. The hands are the card's own skill.

## What the physics rests on

- A capillary front in paper advances roughly as the square root of time (Washburn, 1921): diffusion of water content
  with a wetness threshold and fibre noise. Constants chosen by eye, not measured.
- A dried stain is darkest at its edge (Deegan et al., Nature 389, 1997). The crisp ring is drawn from the furthest reach
  of the wet, not produced by the flow. The waves are noise scaled by how wet a place was, not a plate simulation.

References were cited from memory and not looked up.

## Not done

Handwriting and glitter do not move when their glue gives way. Lifted corners are only shown while wet. In the fifty years picture, the stain on a coloured piece ages like that piece's ink.
