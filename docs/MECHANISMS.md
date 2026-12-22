# Parts that move

A door, a pull-up, a jumping jack and a wheel with a window, ready made, on the card itself. In: the craft box ("Parts that
move"), or right-click a piece ("Make it move") or the bare card ("Add something that moves").

## What it is made of

Ordinary pieces with a tag, `layer.moves` (`MoveTag` in `model/types.ts`, version field `v`, checked by `mech/tag.ts` when a
file is opened). The renderer knows nothing about it: at rest the card is drawn as always, in Standard, 3D paper and Ray
traced. Without a tag on the card nothing of `mech/` but `tag.ts`, `menu.ts` and `state.ts` is loaded.

| file | does |
| --- | --- |
| `make.ts` | lays the pieces, with real measures: hinge strip, stops, foot, lip, pins, toothed edge |
| `room.ts` | how much of the card a mechanism needs, its swing included; `make.ts` moves and, if need be, shrinks it until it fits |
| `pinned.ts` | a crumpled card: what is held by a pin or a pocket stays with it, whatever its glue does |
| `resolve.ts` | reads the mechanisms from the card: what rides on what, how far it goes, what paper could not do |
| `physics.ts` | how a part follows the hand: friction, the jam at Daycare, what it does when it is let go |
| `player.ts` | draws the moving card on a 2D canvas from finished pictures (also in the receiver's page) |
| `art.ts` | makes those pictures with the program's own renderer |
| `work.ts` | takes the door or cover off, holds the figure up, and puts it back |
| `send/` | the file for the receiver |
| `build.ts` | folds, holes and steps for the cut-out kit |
| `ui/` | the yellow handle on the card, and the note in the panel |

A piece rides on what lies under its middle, as with glue. `moves.on` says it outright ("This piece is stuck to").

## How the real ones are built

- Door: scored strip glued along one edge, a lip to lift it by.
- Pull-up: a strip with a lip and a wide foot behind a pocket glued along its sides and bottom. The foot is wider than the
  opening between the stops, so it cannot come out.
- Jumping jack: limbs pinned behind the body a little below their upper end; the string joins those ends.
- Wheel: between card and cover, one split pin, the edge sticks out for a finger.

## Skill

Below 0.3 the first pull jams halfway; letting go and pulling again always reaches the end. Up to 0.8 it may catch for a
moment. God-like glides. At Daycare tape holds it together.

## Giving it away

Save or send > Send to someone > "A card they can move" (only there when something moves). One web page file, made like the
envelope's: `mechPlugin.ts` builds `send/main.ts` into text, `send/page.ts` puts it in a page with a Content-Security-Policy
by hash. In it: pictures from a canvas, measures, the script. Not in it: names, the project, anything typed, any address.
`bareConfig` copies field by field, so a new field stays out until somebody adds it there.

Print at home > Cut-out kit prints the parts with fold lines, crosses for the pins and rings for the string, and a page of
steps (`export/kitDraw.ts`).

Its first page numbers the wheel and its cover, not what is stuck on the wheel; the steps name those pieces. Numbers never
lie on each other (`placeNumbers` in `export/kit.ts`).

## With other things

- Crumpled: the creases are in the pictures of the parts, so they go with the part, on the back of a door too.
- Pop-up card: a mechanism stands up as one thing, with its pins and eyes, and does not move.
- A card that opens: each page has its own.

## Limits

- A door over a picture wider than half the card opens past the edge of the card, and says so.
- Ray traced: the pictures of the moving parts come from the Standard renderer (a traced one takes too long).
- In the tilted 3D view the handles are hidden: the card is flat only from above.
- One page of a four-page card at a time.
- Nothing has been built in paper yet.
