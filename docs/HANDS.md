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
| `room.ts` | A hand at a point of a flat view, as plain numbers: size, arm, see-through. Here is **`PLACE_MS`**, the one number for the pace. |
| `hold.ts` | Draws such a hand, with or without a tool in it. |
| `tools.ts` | Crayon, felt-tip, pencil, brush, glue, glitter tube and broom, cut out of card. The glue is the plain one of the pointer drawing. |
| `snip.ts` | Scissors held by the rings: two halves cut out of card, in the right order with finger and thumb. |
| `atPointer.ts`, `ToolHand.tsx` | The hand that holds the tool the person works with. |
| `holding.ts`, `over.ts` | Hands that hold on to something that moves by itself or with the pointer: a card's edge, a tab, a door. |
| `packed.ts`, `received.ts` | Pictures of the maker's hands for a page a receiver opens, and drawing them there. |
| `film/hands.ts` | Hands in the program's own films, picture by picture. |
| `who.ts` | Whose hands they are, and loading them for another scene only when the switch is on. |

Poses: **open** (closes round a thing), **flat** (smooths, presses down), **pinch** (fingers over, thumb under), **tips** (a small
piece between the ends of forefinger and thumb), **point** (one finger), **grip** (round a tool), **snip** (forefinger and thumb in the
rings of a pair of scissors). The leading hand is the right one, or the left one when the card says "I cut with my left hand".

**What lies over what.** The hand is seen from above, palm down: the back of the hand and the fingers are over whatever is held, the
thumb is under it and under the palm. It is seen where it would be, at its base beside the palm. A thin tool (pen, pencil, brush)
lies over the palm with the end of the forefinger on it; a bottle, a tube and the hand brush lie under the whole hand. In the
scissors the thumb goes through its own ring, under the palm.

## Rules

1. A hand never covers what has to be seen or clicked. It holds a thing at its edge and comes from below, from its own side. A press of
   the pointer ends it at once. While a piece is dragged, the hand gets see-through as soon as the pointer slows down to aim.
2. It never takes the pointer. Where the person's own pointer does the work, the hand follows and never leads.
3. Less motion: no hands. Turned off: nothing is loaded and nothing is drawn. What is sent (a page or a film) goes by the switch of its
   maker alone: on = the hands are in the file, off = they are not. No setting of the receiver changes that; only less motion hides them.
4. A hand is drawn on the canvas of the animation, so it is never in an export or a print. (The films and the receiver's pages are the exception: they are made with hands or without, as the switch is when they are made.)
5. The paper decides. A hand follows the motion that is there; no animation gets longer because of it, except where the
   hand has to come and go. A piece takes about 1 second with a hand (the owner's choice) and 0.7 without: 0.22 s to come, 0.6 s for the
   work, 0.18 s to leave. A piece that rips may take 1.5 s (the owner's choice); one that comes off whole keeps to about a second. All of it follows from `PLACE_MS` in `room.ts`, and every other hand over the card comes and goes as fast.
6. A piece less than about 6 cm across is held with the finger tips at its rim (`takes` in `shape.ts`) and pressed near its rim, so that
   it is always seen. An edge is taken by the hand on whose side it is, and an edge at the top from the side, so that no arm goes over the
   piece. A door is opened by one finger from the side where it opens, which lets go when the door stands up (`doorFinger` in `holding.ts`).
   A sheet that is torn is held by its outer edges, each hand from its own side, so that the tear runs free between them (`apart` in `leaveHands.ts`).
7. Over a card that is small for a hand, the hand is smaller and comes in over the nearer edge, so that little of the card is covered.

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
| Glue under a new piece | `fx/overlay/arrivals.ts` | no hand: a bottle that comes and goes first would double the second a piece takes | - | - |
| Sewing on, pricking holes | `fx/overlay/needle.ts` | leading; none when several pieces are sewn at once | pinch at the end of the needle | 3 |
| Glue stroke, pen, brush | `hands/ToolHand.tsx` | leading | grip; the tip of the tool is at the pointer; waits 0.65 s for the next stroke | 3 |
| Glitter: pour | `hands/ToolHand.tsx` | leading | grip round the tube, shaking it a little above the card | 3 |
| Glitter: blow | `glitter/` | no hand, because it is breath | - | - |
| Match | `burn/BurnLayer.tsx` | leading | pinch at the end of the match | 3 |
| Candle behind the card (a light, nothing is moved) | `candle/` | no hand, because it stands behind the card | - | - |
| Candle film: the candle is lit | `candle/film.ts` | no hand, because the candle is lit behind the card, where nobody would see it | - | - |
| Scissors on the cutting mat | `ui/ai/mat/` | no hand, because the line under the pointer has to be seen | - | - |
| Mug of cocoa | `spill/SpillLayer.tsx` | leading | grip at the handle; flat for the knock and for the paper towel | 3 |
| Snowflake: fold, snip, open | `snowflake/hands.ts` | both, turn about | pinch at the edge that moves; no hand while snipping, because the pointer is the scissors | 3 |
| Delete: rip | `fx/overlay/leaveHands.ts` | in half: both, each its own part from its own side; a corner: one carries the piece away, the other the torn off part | tips at the outer edges; point on a corner that stays | 4 |
| Delete: crumple a piece, wad up tape | `fx/overlay/leaveHands.ts` | leading | open, closing to a grip | 4 |
| Delete: tear up | `fx/overlay/leaveHands.ts` | both, from the sides | tips at the outer edges | 4 |
| Delete: put aside, flick away, fold a sticker | `fx/overlay/leaveHands.ts` | leading | pinch, then it carries the piece off or lets go | 4 |
| Delete: several pieces at once | `fx/overlay/leaveHands.ts` | leading | one flat hand sweeps over all of them | 4 |
| Delete: peel or pick off | `fx/overlay/pickOff.ts` | leading | pinch | 4 |
| Delete: fade | `fx/` | no hand, because the person asked for no animation | - | - |
| Tidy or clean the desk with the broom | `desk/ui/deskHands.ts` | leading | grip round the broom, lifted over the card | 4 |
| Take a piece back from the desk | `desk/ui/deskHands.ts`, `fx/overlay/arrivals.ts` | leading | pinch, see-through while it aims; the same hand presses it down | 4 |
| Scraps that fall while cutting | `desk/` | no hand, because they fall by themselves | - | - |
| New sheet of handmade paper | `papermill/` | no hand, because the finished sheet only sinks the last bit onto the desk | - | - |
| Fold the card, open the card | `ui/pages/card3d/` | leading | pinch low at the outer edge, so that the arm goes under the picture | 5 |
| Tilt the view | `ui/viewport/tiltMove.ts` | no hand, because the eye moves and not the paper | - | - |
| Doors, pull tabs, jumping jack, wheels | `mech/ui/MechLayer.tsx` | the one on that side | a door: point at its free edge, from outside; a tab or a wheel: tips at its rim; a string: pinch. When the program shows it off and when the pointer pulls it | 5 |
| Pop-up card | `ui/popup/PopupView.tsx` | both | pinch at the two outer edges, while the slider moves | 5 |
| Envelope for the receiver | `envelope/player/` | both | pinch; the page has no settings, so the maker's choice goes with it | 5 |
| Moving card for the receiver | `mech/send/`, `mech/hold.ts` | as on the card in the program | the same; only the poses that the card needs are in the file | 5 |
| Advent doors for the receiver | `advent/player/` | the one on that side; both for a double door | point at the free edge, from outside; as the envelope | 5 |
| Making-of film | `film/film.ts` | both | all of them. With scissors the hand stays on its own side of the cut and glides after it, finger and thumb in the rings; a sheet is torn between two hands at its outer edges | 5 |
| Toy theatre | `theatre/` | the stagehand's own paper glove, with the switch on or off: it belongs to the play | - | - |
| Music box film | `musicbox/film.ts` | the one on the side of the box | tips at the crank. With hands on, a box on the right has its crank below the strip, so that the arm lies over neither the comb nor the card | 5 |
| Your pet sings (film) | `puppet/film.ts` | leading | snip: finger and thumb in the scissors, point presses the split pin and the eyes | 5 |
| Quick view | `quick/` | as for moving a piece | pinch | 2 or later |
| Card comes alive | `alive/` | no hand, because the point is that nobody touches it | - | - |
| Fifty years | `timemachine/` | no hand, because time does it | - | - |
| Little sibling, paper cat | `sibling/`, `cat/` | they keep their own | - | - |
| Anything that leaves or lands while the view is tilted | `fx/overlay/stage.ts` | no hand: these are flat hands, seen from above | - | - |
| Undo and redo | `fx/overlay/stage.ts` | no hand, because it is time running backwards | - | - |
