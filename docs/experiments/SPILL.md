# Experiment: spill the cocoa

A mug of cocoa stands on the desk by the card. Knock it over and it runs over the user's own card. Only with `?spill=1`.
Code: `app/src/spill/`; the one hook is in `ui/viewport/Viewport.tsx`.

## Parts

| File | What it does |
|---|---|
| `sim.ts` | The liquid on a grid (about 0.7 mm cells): film flow with momentum and a pinning threshold, uptake into paper, creep, dye, drying, towel. Pure, tested in node. |
| `card.ts` | The user's card as ground: heights, papers, wax, dye, which piece is where. Uses the fire's grid (`burn/grid.ts`). |
| `view.ts` | The card drawn live: wet, stained, dyed, cockled, the liquid and the marshmallows. |
| `mug.ts` | The mug, traced as a solid. |
| `table.ts` | The hand's side of it: falls, ring, towel, tilt, pieces that come unstuck, keeping the result. |
| `store.ts` | What stays is `project.spill`, written as one undo step. |

## Controls

Click the mug (or "Knock it over"); arrow keys or the round pad tilt the card while it is wet; "Paper towel" then press
(dab) and drag (rub); "Set the mug down" then click the card for a ring; "Let it dry" (or wait); Ctrl+Z gives the card
back. "Hands" picks the skill, starting at the card's own.

## What the physics rests on

- Uptake: a capillary front in paper advances roughly as the square root of time (E. W. Washburn, "The dynamics of
  capillary flow", Physical Review 17, 1921). Here it is diffusion of water content with a wetness threshold and fibre
  noise, which gives that law and a ragged front. The constants are chosen by eye and are not measured.
- The dark outline of a dried stain: evaporation is fastest at the pinned edge, so liquid flows outward and leaves its
  particles there (R. D. Deegan et al., "Capillary flow as the origin of ring stains from dried liquid drops", Nature
  389, 1997). The simulation moves pigment with the water, but **the crisp ring is drawn from the furthest reach of the
  wet**, not produced by the flow: the grid is too coarse to concentrate it enough.
- Colour lagging behind the water in the paper is as in paper chromatography. Cockling is a noise field scaled by how
  wet a place has been; it is not a plate simulation.

References were cited from memory and not looked up for this experiment.

## Not done

The renderer does not know `project.spill`: exported pictures, the films, the envelope player and 3D paper show a clean
card. While a stain is on the card the live picture covers the renderer's, so selection and drags are not shown on the
stained picture until it has been read again. Card pages of a card that opens are not handled. Handwriting and glitter do
not move when their glue gives way. Headless capture: `node app/scripts/spill-film.mjs <url> <folder> flood|towel|drop|ring [--film]`.
