# Hands that do the work (UI-123)

View > Show hands. Off at first, kept on this computer, never in a card. The hands are cut out of card with the program's own
scissors at the card's skill level. The code is in `app/src/hands/`.

## The set

| File | What it does |
| --- | --- |
| `settings.ts` | The switch and the colour of the card. The only file loaded at the start. |
| `shape.ts` | Outlines and folds of the poses, as plain numbers. |
| `cut.ts` | Cuts a pose out, glues cuff and sleeve on, keeps the picture. |
| `fold.ts` | Folds a hand in space for scenes with depth: every finger goes down until it touches. |
| `flat.ts` | Draws a hand on a flat canvas over the card, with its shadow. |
| `path.ts` | The way of a hand: in from the nearest edge, work, out again. |

Poses: **open** (closes round a thing), **flat** (smooths, presses down), **pinch** (fingers under, thumb over), **point** (one
finger), **grip** (round a tool). The leading hand is the right one, or the left one when the card says "I cut with my left hand".

## Rules

1. A hand never covers what has to be seen or clicked. It holds a thing at its edge and comes from below, from its own side. A press of
   the pointer ends it at once. While a piece is dragged, the hand gets see-through as soon as the pointer slows down to aim.
2. It never takes the pointer. Where the person's own pointer does the work, the hand follows and never leads.
3. Less motion: no hands. Turned off: nothing is loaded and nothing is drawn.
4. A hand is drawn on the canvas of the animation, so it is never in an export or a print. (The films of step 5 are the exception: they are made with hands or without.)
5. The paper decides. A hand follows the motion that is there; no animation gets longer because of it, except placing: a piece
   takes about 1.6 seconds with a hand and 0.7 without, because the hand has to come and go.

## Every animation

Step 1 to 5 is the order of work. "-" in the last column: no hand is planned.

| Animation | Where | Hand | Pose | Step |
| --- | --- | --- | --- | --- |
| Crumple the card: squeeze | `crumple/` | both | open, closing | 1 |
| Crumple: throw and fetch | `crumple/` | leading | open, closed round the ball | 1 |
| Crumple: open out | `crumple/` | both | pinch at two corners | 1 |
| Crumple: smooth | `crumple/` | leading, the other holds the card | flat | 1 |
| A new piece is laid on the card | `fx/overlay/arrivals.ts` | leading | pinch, then point to press | 2 |
| A button or an eye is dropped | `fx/overlay/arrivals.ts` | leading | pinch, lets go | 2 |
| A sticker is laid and rubbed | `fx/overlay/arrivals.ts` | leading | pinch, then point rubs | 2 |
| A strip of tape is laid | `fx/overlay/arrivals.ts` | leading | point runs along it | 2 |
| Yarn is laid along its line | `fx/overlay/arrivals.ts` | leading | pinch at its end | 2 |
| Moving a piece with the pointer | `fx/overlay/arrivals.ts` | leading | pinch at the edge of the piece | 2 |
| Letters that come one by one | `fx/overlay/arrivals.ts` | leading | one hand for all of them: point goes from letter to letter | 2 |
| Glue under a new piece | `fx/overlay/arrivals.ts` | leading | grip round the bottle | 3 |
| Sewing on | `fx/overlay/needle.ts` | leading | pinch at the needle | 3 |
| Glue stroke, glue gun, pen, brush | `ui/viewport/`, `glue/` | leading | grip; the tip of the tool is at the pointer | 3 |
| Glitter: pour, shake | `glitter/` | leading | grip round the pot | 3 |
| Glitter: blow | `glitter/` | no hand, because it is breath | - | - |
| Match | `burn/BurnLayer.tsx` | leading | pinch at the end of the match | 3 |
| Candle behind the card (a light, nothing is moved) | `candle/` | no hand, because it stands behind the card | - | - |
| Candle film: the candle is lit | `candle/film.ts` | leading | pinch at the match | 5 |
| Scissors on the cutting mat | `ui/ai/mat/` | no hand, because the line under the pointer has to be seen | - | - |
| Mug of cocoa | `spill/SpillLayer.tsx` | leading | grip at the handle; the knock is the side of the hand | 3 |
| Snowflake: fold, snip, open | `snowflake/` | both | flat to fold; no hand while snipping, because the pointer is the scissors | 3 |
| Delete: rip | `fx/rip.ts` | both | pinch on both sides of the tear | 4 |
| Delete: crumple a piece | `fx/crumple.ts` | leading | open, closing | 4 |
| Delete: peel or pick off | `fx/overlay/pickOff.ts` | leading | pinch | 4 |
| Delete: fade | `fx/` | no hand, because the person asked for no animation | - | - |
| Tidy the desk with the broom | `desk/` | leading | grip round the broom | 4 |
| Scraps that fall while cutting | `desk/` | no hand, because they fall by themselves | - | - |
| New sheet of handmade paper | `papermill/` | both | flat, pressing the sheet | 4 |
| Fold the card, open the card | `ui/pages/card3d/` | leading | pinch at the outer edge | 5 |
| Tilt the view | `ui/viewport/tiltMove.ts` | no hand, because the eye moves and not the paper | - | - |
| Pull tabs, wheels, sliders | `mech/ui/MechLayer.tsx` | leading | pinch at the tab, only while the program shows it off | 5 |
| Pop-up card | `ui/popup/PopupView.tsx` | both | pinch at the two outer edges | 5 |
| Envelope for the receiver | `envelope/player/` | both | pinch; the page has no settings, so the maker's choice goes with it | 5 |
| Advent doors for the receiver | `advent/player/` | leading | pinch at the door; as the envelope | 5 |
| Making-of film | `film/film.ts` | both | all of them | 5 |
| Toy theatre | `theatre/` | leading | pinch at the curtain string and for the stagehand's mishaps; the figures play by themselves | 5 |
| Music box film | `musicbox/film.ts` | leading | pinch at the crank | 5 |
| Your pet sings (film) | `puppet/film.ts` | both | grip round the scissors, pinch at the split pin | 5 |
| Quick view | `quick/` | as for moving a piece | pinch | 2 or later |
| Card comes alive | `alive/` | no hand, because the point is that nobody touches it | - | - |
| Fifty years | `timemachine/` | no hand, because time does it | - | - |
| Little sibling, paper cat | `sibling/`, `cat/` | they keep their own | - | - |
| Undo and redo | `fx/overlay/stage.ts` | no hand, because it is time running backwards | - | - |
