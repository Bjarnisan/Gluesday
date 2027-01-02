# The tests: what takes the time, and what does not hang on a busy computer (1 Jan 2027)

Measured in the cloud: 4 slow cores, nothing else running, every file once with one worker (vitest's times, from a reporter of my own that also asks for
the processor time), the 30 slowest once more. All 841 files: `docs/speed-tests.csv`.

| The whole suite | Before | Now |
|---|---|---|
| three workers, one run after the other | 925 s | 834 s |
| the 54 files that were changed (times of all workers added up) | 1202 s | 897 s |
| one worker | 2362 s | 2210 s, on a computer that was 4 % slower that hour |
| tests | 8602 | 8799 (long ones are several now, none is gone) |
| tests with the general limit of 5 s that take more than 5 s here | 23 | 1 |

Of 2275 s in the files, 2004 are the tests themselves, 191 importing, 65 building in hooks, 15 waiting for a timer. 97 % of what the slowest tests do is the
program's own work: little is left to gain in the tests, the rest is in cutting, crumpling, glue and scenes themselves.

## The 30 slowest (seconds; * changed; the split is of the first run)

| Test file | Before | again | Now | importing | building in hooks | waiting | the tests | What it works out |
|---|---|---|---|---|---|---|---|---|
| `craftbox/craftbox.test.ts` | 123.2 | 122.2 | 116.3 * | 0.3 | 0.0 | 0.0 | 122.9 | painting 1,200 pairs of pictures of craft things |
| `ui/pages/card3d/cardViewRest.test.ts` | 81.2 | 80.6 | 50.4 * | 1.1 | 0.0 | 0.0 | 80.1 | posing the folded card, 22,900 frames |
| `three/scene3d/offPage.test.ts` | 61.7 | 60.2 | 44.9 * | 0.1 | 0.0 | 0.0 | 61.6 | hot glue and scenes, made by stand-in workers and by the page |
| `glue/hotSim/threads.test.ts` | 61.6 | 60.4 | 45.4 * | 0.1 | 0.0 | 0.0 | 61.5 | the map of hot glue, 200 times |
| `crumple/creases.test.ts` | 59.4 | 59.5 | 58.6 | 0.1 | 0.0 | 0.0 | 59.3 | crumpling twelve cards (the owner asked for twelve) |
| `raytrace/shape/crumpledLegs.test.ts` | 52.3 | 51.9 | 36.4 * | 0.5 | 5.6 | 0.0 | 46.2 | outlines, distances to them, setting cards on their feet |
| `glitter/sim.test.ts` | 49.8 | 49.7 | 58.5 * | 0.1 | 0.0 | 0.0 | 49.7 | blowing glitter about, 151 times |
| `three/scene3d/sameAfterMoves.test.ts` | 44.6 | 43.9 | 36.4 * | 0.0 | 0.0 | 0.0 | 44.5 | hot glue and scenes, after every move |
| `raytrace/photo/needsGlue.test.ts` | 40.2 | 40.5 | 33.2 * | 1.1 | 0.6 | 0.0 | 38.6 | scenes of photos with glue, 128 |
| `burn/worker.test.ts` | 38.6 | 39.6 | 31.2 * | 0.6 | 0.0 | 0.0 | 38.0 | what fire leaves, by the page, in steps and by a worker |
| `mech/strip.test.ts` | 36.1 | 37.1 | 33.7 * | 0.3 | 0.0 | 0.0 | 35.8 | cutting the pieces of 75 mechanisms at five levels |
| `build/ownTear.test.ts` | 31.5 | 36.7 | 34.7 | 0.5 | 0.0 | 0.0 | 31.0 | scenes of torn cards in all views |
| `cut/lettering.test.ts` | 30.4 | 35.7 | 31.7 | 0.2 | 0.0 | 0.0 | 30.2 | cutting letters |
| `raytrace/shape.test.ts` | 26.9 | 33.1 | 29.2 | 0.6 | 0.0 | 0.0 | 26.4 | scenes of photos |
| `raytrace/photo/person.test.ts` | 25.4 | 29.2 | 21.2 * | 0.7 | 0.0 | 0.0 | 24.7 | the person behind the camera, 300 pictures; and checks |
| `burn/burn.test.ts` | 24.3 | 24.2 | 14.2 * | 0.3 | 0.0 | 0.0 | 24.0 | burning a whole card, second by second |
| `holes/mesh.test.ts` | 24.0 | 28.7 | 24.9 | 0.5 | 0.0 | 0.0 | 23.5 | scenes with holes |
| `render/peelBook.test.ts` | 21.7 | 25.7 | 20.0 * | 0.0 | 0.0 | 0.0 | 21.7 | painting marks; comparing |
| `cut/hinge.test.ts` | 21.6 | 26.7 | 19.2 * | 0.1 | 0.0 | 0.0 | 21.5 | outlines of cards with a shape |
| `project/history/adversarial_store.test.ts` | 21.5 | 23.8 | 22.4 | 0.7 | 0.0 | 0.0 | 20.9 | undo histories |
| `glue/hotSim/quickMatch.test.ts` | 21.0 | 22.4 | 22.5 | 0.0 | 0.0 | 0.0 | 20.9 | the slow shape of hot glue, 20 strokes |
| `raytrace/photo/needsGuess.test.ts` | 20.9 | 29.7 | 16.7 * | 0.6 | 0.1 | 0.0 | 20.3 | scenes of photos |
| `cut/everyCut.test.ts` | 20.6 | 25.2 | 21.1 | 0.2 | 0.0 | 0.0 | 20.4 | cutting 600 pieces |
| `cut/oldCuts.test.ts` | 20.4 | 26.9 | 20.9 | 0.1 | 0.0 | 0.0 | 20.3 | cutting 480 pieces |
| `three/scene3d/stampKept.test.ts` | 19.1 | 23.5 | 6.5 * | 0.5 | 0.0 | 0.0 | 18.6 | the same scenes by a builder that keeps and a new one |
| `raytrace/shape/burntRim.test.ts` | 19.1 | 24.4 | 20.7 | 0.6 | 0.0 | 0.0 | 18.5 | scenes of burnt cards |
| `ui/pages/card3d/burntFolded.test.ts` | 18.8 | 24.6 | 19.6 | 0.6 | 12.8 | 0.0 | 5.5 | folded burnt cards (in beforeAll) |
| `ui/pages/card3d/leafShape.test.ts` | 18.8 | 22.8 | 15.3 * | 0.5 | 0.0 | 0.0 | 18.3 | folded cards with a shape |
| `raytrace/shape/beside.test.ts` | 18.3 | 23.7 | 19.6 | 0.5 | 8.2 | 0.0 | 9.6 | sheets of photos, by workers and the page |
| `three/scene3d/rim.test.ts` | 18.0 | 22.8 | 20.3 | 0.6 | 0.0 | 0.0 | 17.4 | scenes of torn cards |

## What was waste
- **The same thing again.** The form of a wad of cotton for the full picture and for the coarse one; the cut of the same outline for every way it is folded;
  the scene of the same card by a new builder on the way back; where a layout fits on a shape (1,744 of 1,764 times); the lamps of a photo for every colour of card.
- **Pictures nobody looks at.** A folded card was posed 22,900 times and looked at only where it rests. The stand-in for the engine now misses three of four frames on the way, as a
  busy engine does, and none from a little before the card rests, where the fault would be.
- **A whole card where half a one asks the same:** is it the same by the other way?
- **`expect` for each of a million places** (12 million calls, now 5). It is called for the place that fails.
- Tried, and no gain: a larger space for young objects, the flags of the compiler, a smaller resolution for craft things.

## Seconds that are work now
`util/__tests__/workOf.ts` counts how often each stretch of the program's code is run. The engine does that itself (V8's precise coverage), so nothing in the
program is changed. The number is the same every time and on every computer. Used by: marginBleed, glueMess (big rect, spray), glueMap (big piece), cursors, rest, cut (AI
preview), snowflake, glitter/spots, glitter/sim. The limits are 1.4 to 2.5 times what the work is today (spots: 5, of a list that is 55 times as long).
It does not see time inside the engine's own functions (sort, fill, unzip).

A clock of their own, which goes on only when the test says so: dragStill, quickRaces, panelPick, pageWork, menuWork, stepRunner, held, onItsWay. offPage: no worker answers
before the first picture has been taken.

**Left as they are,** because a count would not ask the same: `limits` (refused before anything is unpacked), `cleanImage` (copying, inside the engine), `deposit` (400 damaged files),
`adversarial_hostile`, `openAhead` (let go within a second). Their limits are 1 to 10 s for work of half a second at most.

**What can still fail on a very busy computer:** the general limit of 5 s for a test. With twelve other programs on the four cores these still went over it: `tornLine` (wide in
places), `glitter/actions` (three of the blows), `glueMess` (30 letters, spray). Nearest to it with nothing else running: `crumple/film` (a card four times as large, 8 s here: one throw,
it cannot be parted), then none over 4.7 s. A limit of their own would help them, and that is the owner's to say.

**`standingWhite`** took 4.1 of its 5 s alone, and up to 15 s beside twelve other programs (1 Jan). The test is as it was; the program does what it asks in a fifth of the time, and a
photo with it, the same to the last bit: a card that is put down asks only the spots that can be the lowest (`ui/pages/card3d/book.ts` lowestOnes: of 4,000 a few hundred), and how bright
each spot of a lamp is, which goes by its shape, is found out once (`raytrace/photo/light.ts` spotsOf). Now 0.9 s at most, 3.0 s beside twelve other programs.

**`holes/mesh`** 19.1 s instead of 24.4, **`raytrace/shape`** 25.4 instead of 27.1, **`build/ownTear`** 32.2 instead of 32.9 (1 Jan, `cloud/quick-holes`): filling and tracing outlines. That every
builder in the last two works out anew how the same bent card lies is not kept from one to the next: it would save 2 s of the one and nothing of the other, and the program never asks twice
(its builder for photos stays, and the sheet itself is kept, `sheet/card.ts` cardSheet). A standing or a flat bent card is photographed in the time it took.

**`cut/lettering`** 29 s instead of 34 (1 Jan, `cloud/quick-letters`). Half of what is left is the test's own (it fills every letter at three pixels a mm and counts its bays), the rest cutting.
Tried, and no gain: plain sweeps down the columns in the distances that glue asks for (`glue/sdf.ts`).

## Each changed file still fails when its fault is put back

| Test file | Fault put back | In |
|---|---|---|
| `build/cardEdgeField` | a large card takes its front for a flap | `build/cardEdgeField.ts` |
| `build/marginBleed` | a pixel looks all along its row | `build/marginBleed.ts` |
| `burn/burn` | an edge that is burnt again takes more than may go | `burn/edges.ts` |
| `burn/rag` | marks alone have a hole in them | `build/burnPiece.ts` |
| `burn/tape` | 3D paper does not know of the line the tape tore on | `three/scene3d/build.ts` |
| `burn/worker` | the worker singes the edges with another seed | `burn/result.ts` |
| `craftbox/bodies` | a burnt pom-pom is not black | `craftbox/pompom.ts` |
| `craftbox/cotton` | the shadows count with less height than a wad has | `craftbox/model.ts` |
| `craftbox/craftbox` | the coarse wad of cotton is drawn too wide | `craftbox/cottonSprite.ts` |
| `craftbox/rest` | every round looks at all pairs of points | `craftbox/rest.ts` |
| `crumple/cracks` | a sheet with many folds breaks in all of them | `crumple/cracks.ts` |
| `cut/cut` | the cut of a small picture is worked out at four times the size | `cut/index.ts` |
| `cut/hinge` | a shape is not cut off at the fold | `cut/hinge.ts` |
| `export/outline` | clear tape whitens what is solid too | `export/outline.ts` |
| `glitter/sim` | every flake is blown four times over | `glitter/sim2/blow2.ts` |
| `glitter/spots` | a huge list is gone through to its end | `glitter/spots/record.ts` |
| `glitter/sim2/sim2` | a flake that leaves the card is not counted | `glitter/sim2/blow2.ts` |
| `glue/glueMap` | the glue is worked out four times as fine | `glue/glueMap.ts` |
| `glue/glueMess` | the glue is worked out four times as fine | `glue/glueMap.ts` |
| `glue/glueMess` | the mist scans all its margin for each bit of a stroke (the first version) | `glue/strokes.ts` |
| `glue/tapeLook` | a rip jumps by half a thread | `glue/tapeLook.ts` |
| `glue/hotSim/memo` | a remembered part is taken for another one | `glue/hotSim/over.ts` |
| `glue/hotSim/threads` | threads are not hung on the new glue | `glue/strokes.ts` |
| `holes/form` | the back of a hole goes as deep as it likes | `holes/form.ts` |
| `mech/strip` | a mechanism may reach into the strip | `mech/make.ts` |
| `model/groupsFuzz` | a piece in a hidden group shows | `model/groups.ts` |
| `quick/composeCard` | letters take a colour whatever lies under them | `quick/composeCard.ts` |
| `quick/composeCard` | letters have the colour of the card | `quick/composeCard.ts` |
| `quick/quickRaces` | the quick view never asks whether a card is old | `ui/version/VersionLine.tsx` |
| `raytrace/photo/limit` | the guard lets everything pass | `raytrace/photo/places/limit.ts` |
| `raytrace/photo/needs` | a tracer that lacks something is taken all the same | `raytrace/photo/ready.ts` |
| `raytrace/photo/needsGlue` | the guess forgets that hot glue has a body | `raytrace/photo/needs.ts` |
| `raytrace/photo/needsGuess` | the guess forgets the body of crepe tape | `raytrace/photo/needs.ts` |
| `raytrace/photo/person` | whoever takes the photo stands 40 cm further in | `raytrace/photo/person/pose.ts` |
| `raytrace/photo/person` | the hand is a hand's breadth further in and lower | `raytrace/photo/person/pose.ts` |
| `raytrace/photo/photo` | the slider of the room light does nothing | `raytrace/photo/light.ts` |
| `raytrace/photo/refused` | an error of the graphics card is not looked at | `raytrace/photo/take.ts` |
| `raytrace/shape/crumpledLegs` | the feet of a crumpled card do not give way | `ui/pages/card3d/legs.ts` |
| `raytrace/shape/foldMark` | the inside is as broken as an outside | `raytrace/shape/foldMark.ts` |
| `raytrace/shape/foldMark` | the broken line of a fold is a centimetre beside it | `raytrace/shape/foldMark.ts` |
| `raytrace/shape/standShaped` | a card is left standing on the edge of its foot | `raytrace/shape/standing.ts` |
| `render/onItsWay` | it draws again before all is there | `render/onItsWay.ts` |
| `render/peelBook` | undo leaves the last mark in the map | `render/peelBake.ts` |
| `snowflake/geometry` | surprise cuts go deeper than the sheet can bear | `snowflake/surprise.ts` |
| `snowflake/geometry` | each snip goes through the whole sheet again for every one before it | `snowflake/geometry.ts` |
| `three/render/held` | a hand that moves asks for glue at every place | `three/render/ThreeRenderer.ts` |
| `three/scene3d/offPage` | a page that was put away goes on asking | `three/scene3d/follow.ts` |
| `three/scene3d/pinchedAgain` | the triangles stay where the crease was before | `three/scene3d/build.ts` |
| `three/scene3d/sameAfterMoves` | a press is found again whatever lies under it now | `glue/strokes.ts` |
| `three/scene3d/stampKept` | what a top covers is remembered by its size, not by the top itself | `three/scene3d/build.ts` |
| `ui/craft/cursors` | every pointer is drawn for all levels at once | `ui/craft/cursors.ts` |
| `ui/menus/menuWork` | the closed menu bar follows every change of the card | `ui/menus/MenuBar.tsx` |
| `ui/pages/card3d/cardViewRest` | the last picture is of the frame before the card came to rest | `ui/pages/card3d/cardView.ts` |
| `ui/pages/card3d/cardViewRest` | the panel stops a hair from where it was sent | `ui/pages/card3d/cardView.ts` |
| `ui/pages/card3d/everyKindPosed` | a card that stands is not lifted onto the table | `ui/pages/card3d/book.ts` |
| `ui/pages/card3d/leafShape` | a card with a shape is put down 3 mm too low | `ui/pages/card3d/book.ts` |
| `ui/panels/pageWork` | a row of the list is drawn for every change of its piece | `ui/panels/listView.ts` |
| `ui/panels/panelPick` | the panel does not wait for the end of a drag | `ui/panels/panelPick.ts` |
| `ui/viewport/dragStill` | the version line asks at every step of a drag | `ui/version/VersionLine.tsx` |
| `ui/viewport/dragStill` | the desk is drawn for every change of the card | `desk/ui/DeskLayer.tsx` |
| `util/stepRunner` | a window that was put away holds the work up | `util/stepRunner.ts` |

(`dragStill` first did not: its clock stood still during the drag. Now 8 ms pass at every step.)

## Found on the way: a fault in the program (mended since: `docs/KEPT_IN_3D.md`)
A film of glue looks at the ground a little beyond its own box (`three/scene3d/build.ts`, `layDown`: `grow`), but its key names only what touches the box itself. A piece
that is moved to within half a millimetre of that box leaves the film as it was, up to 0.32 mm wrong at its rim, until something else about it changes. To see it: in
`three/scene3d/__tests__/keepEqual.test.ts` make the card half as wide and high; "star turned" then fails for `top/main#under`. (The test itself is unchanged.)
