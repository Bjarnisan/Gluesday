# The joint hot glue (branch `exp/glue-joint`, first delivery)

Code: `app/src/glue/sim/joint/`. Nothing is wired into the program. Built on `exp/glue-bead`, with `exp/glue-thread`
(954d097b) and `exp/glue-film` (df3dcc33) merged in; their files are untouched and imported.

## The chain

| Part | From | File |
|---|---|---|
| Hand: pauses, lifts, height, regrips. The ONLY source of unevenness | bead | `../bead/hand.ts` |
| Gun: trigger to flow and temperature (delay, ooze, stroke, heater limits, chamber gives the burst) | bead | `../bead/gun.ts` |
| Thread between nozzle and glue: lag, coils, hairs that set in the air | thread | `../thread/chain.ts` |
| Card: height field, alive only behind the nozzle | new, rules from film and wet | `field.ts` |
| Numbers | film's, two named guesses | `params.ts` |
| One call: `solveJoint(case, cell, { skill, seed, drop, pressArea })` | | `solve.ts` |
| Pictures in the program's own look | | `look/` |

`field.ts` is NOT film's solver (that takes 20-340 s). It is a cheap stand-in with film's rules:
- Molten glue moves towards its rest shape, `gamma * laplace(surface) - weight * surface = constant`: a cap when small,
  a puddle when large. What a cell gives up goes to the molten cells within 2.5 mm, so volume is exact and two blobs that
  do not touch do not trade glue. Nine-point laplacian. This is a relaxation with one rate number, not a flow solve.
- Contact line as in film: dry cells are exactly dry; glue enters one only when it stands steeper than 20 degrees over
  its last cell, at the speed of Cox and Voinov with the viscosity of that column; steeper than 45 degrees it rolls over
  at once. Never draws back.
- Only glue younger than `SPREAD_SECONDS` (2.5 s for 1.5 mm, more when thicker) is worked out.
- New glue on glue that is still soft makes all of it molten again; on set glue the old becomes ground.
- Press: pressure under a flat plate (Reynolds squeeze, zero at the free edge of the glue), force limited to 20 N: the
  hand takes longer and gives up 4 s after the asked time. Glue that leaves under the edge of the piece is free again.
- The drop on the nozzle is carried: `onNozzle` out, `drop` in.
- God-like: the case as it is, a feeder without a stroke, and what would drool in the air stays in the nozzle: no hairs,
  nothing between dots.

Handed out besides the bench result: `landTemp` (C at which each cell's glue landed: hot = glossy, cool = dull) and `rest`
(for a pressed piece: thickness of the glue that carries it per cell, 0 where nothing touches it, -1 beside the piece),
`pressGap`, `pressForce`, `pressHeld`.

## Numbers

Film's: 7.4 Pa s at 177 C, E/R 4100 K, setting below 90 C, 28 mN/m, 0.95 g/cm3, nozzle 175 C, full flow 174 mm3/s,
hole 0.9 mm radius. Gun shape from bead (rise 0.2 s, ooze 0.6 s, keeps 0.6 of the pressure at release), stroke 700 mm3.
GUESSES, each one named constant in `params.ts`:
- `MELT_IN_SECONDS = 20`: how long a new line still melts into an old one (1.5 mm glue; grows with thickness squared).
- `PRESS_FLAT_SECONDS = 12`: how long a hand's 20 N can still press it flat (same scaling; judged by the thickest glue within 2 mm).
- `relax = 3 mm2/s` (how fast the rest shape is reached), `tanRoll = 1` (roll-over), the 20 N.

## Times (the target was under 0.3 s for a normal line)

Whole solve, best of 3, in the browser page that made the pictures, on a full computer (other agents running):

| Case (seconds of hand) | 0.5 mm cells | 0.25 mm cells |
|---|---|---|
| line, God-like / Weekend / Daycare (4.4-5.8 s) | 180 / 109 / 162 ms | 524 / 571 / 819 ms |
| dots (7.9-14.5 s) | 121 / 333 / 393 ms | 723 / 1235 / 1597 ms |
| press-edge (2.6-3.7 s, then the press) | about 200 ms (vitest) | 1391 / 1398 / 1345 ms |

So: **0.5 mm cells meet the target for a line, 0.25 mm cells do not (0.5-0.8 s).** Where it goes at 0.5 mm (vitest, line):
thread 10-30 ms, field 100-200 ms. The field's cost is the explicit relaxation: 3 / (0.2 cell^2) sweeps per simulated
second (60 at 0.5 mm, 240 at 0.25 mm) over the cells behind the nozzle; the press at 0.25 mm is plain SOR over the sheet.
Not tried yet: a coarse-to-fine sweep or an implicit step (wet's), which would remove the factor 4 in sweeps; the press
solve only over the piece. Until then the choice is 0.5 mm cells with the sub-cell outline, or tables taught by film.
I did not switch to tables.

## Checks

`npx vitest run src/glue/sim/joint --maxWorkers=1`: volume kept within 1 % in all nine runs (in = field + hairs + nozzle +
beside the sheet - rounding), same bytes twice, God-like has no hairs and nothing between the dots, a pressed piece rests
low and a rim stands outside its edge. `npx tsc -b --noEmit` clean.

## What the pictures show, bluntly

- Dots: round domes of the right size (8-11 mm for 60-110 mm3), growing with the squeeze; Daycare joins two with drool.
  Against the real photo: real blobs are taller and steeper at the foot, with one sharp highlight and a tail; ours are
  flatter and the program's map tops out at 2.4 mm, so thick blobs are pressed together in the PICTURE (a ring shows).
- Line: start blob from the wait, even bead, tapering tail. God-like and Weekend crafter are nearly the same and both
  still read as piped: too straight and too even next to today's. The hand gives little at Weekend on a 3 s line.
- Press near an edge: the bead becomes a film with a raised front; a small rim outside the edge. The piece stops at
  0.57-0.81 mm instead of 0.3: 20 N is not enough in the time. The rim is smaller than film's and does not roll up
  over the edge (a height field cannot).
- Outline is cut from 0.25 mm cells with a sub-cell foot; at 0.5 mm cells blobs get corners.
- `landTemp` is handed out but the program's shader has no use for it yet: dull and glossy parts are NOT in the pictures.
- Hairs are in the map but nearly invisible at this size.
- Not done in this delivery: resolution test, skill-order test, crossing, high nozzle, the bench `press` zigzag.

## Run it

```
cd app
npx vitest run src/glue/sim/joint --maxWorkers=1
npx vite --config src/glue/sim/joint/look/vite.config.mjs          # a server only for these pictures, port 5199
node scripts/shot.mjs --url "http://localhost:5199/src/glue/sim/joint/look/look.html?case=dots&cell=0.25" out.png --wait 40000
```
The look server answers the one import of `./strokes` by `glue/gluePass.ts` with `look/strokesShim.ts`, which hands the
program's own hot glue shader our map instead of a painted one. No program file is changed. With `JOINT_PHOTOS=<folder>`
and `&photo=<file>&crop=x,y,w,h&mm=<mm across>` a real photo is put beside it: internal only, never commit such a picture.

## Stage 1: the good, slow one (`good.ts`)

Same chain, but the glue on the card is the film study's real solver (`../film/film.ts`), fed by the bead hand and gun and
the thread chain. `__tests__/good.run.test.ts` runs jobs `case:skill:cell` and saves each result outside the repository
(`.json` with sizes, volumes, seed, hairs; `.height.f32`, `.land.f32`, `.end.f32`, `.rest.f32`), so a quick version can be
taught by them. `look.html?saved=<folder>` draws saved results through the program's shader (smoothed, outline from the
program's distance transform, one height scale per result because the program's map tops out at 2.4 mm).
State when this was written: line (three levels) and dots (God-like, Weekend crafter) done at 0.25 mm cells; dots at
Daycare, and the 0.125 mm runs of a dab and a short line (does a finer cell still change the result?) were still running.
Not done: corner, crossing, high nozzle, press near an edge with this solver; the ray tracer; a renderer that shows
landing temperature (dull and glossy) and milky thickness; anything that overhangs (a height field cannot: pulled tails,
coils, the rim rolling over a piece's edge are carried as hairs only or not at all).
Also changed: the hand (`../bead/hand.ts`) got the quicker corrections of the arm on top of the slow drift, so that a
line is wavy and not only slowly off; the gun's ooze after release was cut (0.3 s, 0.4 of the pressure kept: a guess).
`joint.test.ts`: the press limit is now film's reference (0.3 mm with 20 N); the cheap field of `solve.ts` FAILS it (0.42-0.57 mm).

## Stage 1, second round: height, surface, light, tails

Asked for after the first pictures: domes instead of flat discs, a smooth surface, a judgement in real light, tails and threads
that look like glue, and the Weekend crafter a third of the way to Daycare.

### Why a run seemed to stand still

It was not the solver. The whole first set (ten runs) had cost two minutes of processor time; the computer was full and a
process at below-normal priority got about 7 % of one core. One real fault was found on the way: with 0.125 mm cells a thin
thread landed on a single cell, a spike that made the film cut every step into its smallest pieces (the dab did not reach one
simulated second in 90 s of processor time). Glue now never lands on less than half a millimetre across, whatever the cells
(`LAND_MIN` in `good.ts`); the same dab then took a few seconds.

### Height (measured, `measure.mjs` in the scratchpad: height, width, steepest foot)

Real photos in `references/06b-hot-glue`: both usable ones are taken from straight above, so the height cannot be measured on
them, only the width (10 to 12.5 mm against the chip and the board's hole spacing) and that the flanks are steep (a dark band
inside the rim all round). The notes of that folder estimate 0.2 to 0.4 of the width.

The dab of 74 mm3, 0.25 mm cells, God-like:

| what was changed | height / width | foot |
| --- | --- | --- |
| as delivered (175 C at the nozzle) | 0.24 | 53 deg |
| rest angle of the contact line 40, 60 deg instead of 20 | 0.24, 0.25 | 53 deg |
| contact line 3.6 times slower | 0.24 | 53 deg |
| contact to the paper ten times better | 0.25 | 54 deg |
| nozzle held at 4 mm, nozzle rising with the glue | 0.21, 0.22 | 48, 50 deg |
| 150 C at the nozzle | 0.29 | 58 deg |
| 130 C at the nozzle | 0.35 | 64 deg |
| **140 C at the nozzle (taken)** | **0.31** | **62 deg** |

So it is not the nozzle pressing, not the contact angle and not the cooling at the rim: at 175 C the glue is thin enough
(7.4 Pa s) to sink into the flat cap that its weight and surface tension ask for within a second, before the rim sets. Only the
temperature (the viscosity) moves that. `GOOD_GUN` in `good.ts` therefore has 140 C. This is a CALIBRATED GUESS against the
photos, not a published number: small craft guns do run cooler at the tip than in the chamber, but I have no measurement.

### Do finer cells still change the result

God-like, 140 C. Dab: 0.5 mm cells 2.10 mm high and 8.7 mm across; 0.25 mm 2.44 and 7.9; 0.125 mm 2.41 and 7.9. The dab no
longer changes below 0.25 mm. Short line (26 mm): 0.5 mm cells 1.59 mm high, covering 156 mm2; 0.25 mm 1.75 and 143;
0.125 mm 1.87 and 131. The line DOES still change at 0.25 mm (7 % in height, 9 % in area between 0.25 and 0.125): a bead is
narrower than a dab and its flank is only a few cells. Lines need 0.125 mm cells at least. Whether 0.125 is enough is NOT shown: the
run with 0.0625 mm cells broke down (the film's thickness became not-a-number), so for a line the claim "finer cells no
longer change the result" is not proven.

### Surface and light: an own renderer (`look/trace.html`, `look/trace.ts`)

The photo ray tracer was not used: it takes a whole project and builds the glue's shape itself (`raytrace/matter/bead.ts`
bulges the app's map into a dome of its own), so a height field of ours cannot be fed to it without changing program files.
The own renderer follows the height field with the ray (WebGL, in the look server): refraction at 1.5, the length of the way
through the glue gives the yellow (absorption per mm as in the reference notes) and the milk (scattering), the paper below is
lit through the glue, one window with a cross is mirrored, and the mirror is blurred where the glue landed cold (landing
temperature map). Camera from above or from the side (`elev`). A result that is missing is shown as NOT READY.

The chequered pattern and the ragged highlights of the first pictures came from the program's map and shader (8 bit, 2.4 mm
range), not from the cells: the same 0.25 mm results are smooth here.

### Tails and threads (what the height field cannot do)

The thread solver is already a true 3D solve (a chain of viscous segments with gravity, cooling and breaking), so no new 3D
method was needed for the tail, only to stop flattening its results:
- threads and tails stay rods in the air with the solver's own positions and radii (0.03 to 0.2 mm), drawn at true thickness;
- a piece fatter than it is long is a lump, not a thread: it is put into the film and becomes the foot of the tail;
- the foot of a rod was fixed while the dab was still sinking, so it is led down into the glue with a flare, and an end left
  in the air is drawn out to a point (`rooted` in `trace.ts`: drawing only, the saved data is as the solver left it);
- the holder breaks the thread with a twist on lifting off, more often with skill (`wipeChance`, a GUESS: Daycare 15 %,
  Weekend crafter 65 % of the lifts). That is why there is no longer a thread between every pair of dots.

Still not possible in a height field and not done: a coil of thread piling up (high nozzle), and glue rolling over the edge
of a pressed piece. Coils would have to stay rods too; the rolled rim needs a real 3D free surface (not tried).

### Weekend crafter

The hand's own skill scale is steep at the top (0.5 strays a fifth of what 0 does). `handSkill` bends the level before the
hand gets it, so that the Weekend crafter strays about a third of what Daycare does.
## Stage 1, third round: the marks of a hand

Real glue is not as clean as round two drew it. All of this is in `good.ts`, by skill, and none of it for God-like:

- **A tip that has fallen over.** On some lifts the glue hanging at the nozzle is cut where it is thinnest and its lower part is
  laid on the dab as a short cone (a rod with its own thickness, at most 0.6 mm3; the rest goes into the film). `tipChance`:
  0.55 (1 - skill), so about half the dots at Daycare and a good quarter at Weekend crafter. The film solver would swallow
  it, so it never enters the film. No new solver.
- **Dents** where the nozzle left glue that had begun to set (0.3 mm deep at Daycare, the volume moved to a ring around it).
- **A thin skirt** in places along the outline (0.03 to 0.05 mm, in patches). It is added, not taken from the bead: about 1 %
  of the volume, not balanced.
- **Bubbles**, a few, as balls inside the glue (drawn by the renderer; the height is not changed).
- **God-like stops clean**: with the trigger let go nothing leaves the gun, so there is no droplet after a line and no thread.
  What the gun still gives stays in the nozzle and comes down with the next glue (the volumes still add up).

Renderer (`look/trace.ts`): the rim line follows the light (dark away from it, nearly gone towards it; it is still painted
from the slope, not traced), more milk where the glue is thickest, the skin is slightly wavy and the window is mirrored as
two soft patches. New: blue paper, one paper per row (`papers=`), and a row `today:<case>:<skill>` that draws the SHAPE the
program gives hot glue today (its own map from `glue/strokes.ts`, read back as heights) with this renderer's light.

## Stage 2: the quick version (`quick.ts`)

No film solve and no thread solve. The hand and the gun are the same as in the slow one. Every point of the path then gets
one cap (half an ellipsoid in a lump, a parabola across a bead) and the glue is the HIGHEST of the caps. What the slow runs
taught, and nothing else, sets their size:

- set hot glue is 0.315 times as high as it is wide while it is small (`SHAPE`), a bead a tenth flatter (`BEAD`);
- no lump passes about 2.9 mm (`CAP`): more glue makes it wider; a lump that sits on a bead stays a quarter lower (`DRAIN`);
- the width follows from the glue within 3 mm of a point on the sheet (not along the path: a crossing finds the older bead);
- whether a point is in a bead or in a lump is read from the glue between 3 and 6 mm away (a bead goes on, a lump does not);
- in a lump the caps are drawn to the middle of the lump, so a hand that trembles on the spot makes one dab and not a heap;
- a lump runs out into its bead (its width falls by 0.3 mm per mm of path at most), and a light blur stands in for the skin;
- caps beside each other hold more than came down, so all are narrowed together until they hold the volume (at most three
  rounds), and the heights are then scaled by the last per cent (`fit` in the result, 0.96 to 1.00 in all cases below);
- God-like carries what the gun still gives after the trigger to the next glue, as the slow one does; for the others the
  last dribble joins the end of the bead; a speck under 0.5 mm3 on its own is not laid.

NOT in it: threads, tips, bubbles, dents, the skirt, the droplet after a line, the difference between melting into hot glue
and lying on cold glue, a pressed piece, the nozzle ploughing through glue. The slow one stays in the repo as the reference;
`quick.test.ts` compares the two on a dab at every run (and on more cases with `GLUE_QUICK_FULL=1`), `quick.run.test.ts`
compares against saved slow results and writes the quick results beside them for the renderer.

How it was tuned, honestly: `SHAPE`, `CAP` and `BEAD` on the God-like dab, line and dots. Everything else (bead or lump, the
pull to the middle, `DRAIN`, the taper, the narrowing) was written while looking at ALL the results with seeds 11, 23 and 37,
so those are NOT blind. The rule was then frozen (commit `702bf97d`) and only after that compared with slow runs of seed 41
and with the Daycare crossing: that is the blind set.

### Quick against slow (0.25 mm cells; targets: height within 10 %, outline within 0.5 mm)

"Height" compares the highest point, "outline" is the mean distance between the two outlines (cells that are glue in one and
not in the other, spread along the slow outline; glue counts from 0.1 mm, so the skirt is left out).

Blind (compared only after the rule was frozen; seed 41 unless noted):

| case | level | height quick / slow (mm) | | outline (mm) |
|---|---|---|---|---|
| dab | Weekend crafter | 2.64 / 2.68 | -1 % | 0.25 |
| short line | Weekend crafter | 2.21 / 2.17 | +2 % | 0.30 |
| line | Weekend crafter | 2.21 / 2.17 | +2 % | 0.27 |
| dots | Weekend crafter | 2.63 / 2.84 | -7 % | 0.22 |
| crossing | Weekend crafter | 2.21 / 2.17 | +2 % | 0.40 |
| high nozzle | Weekend crafter | 2.30 / 2.23 | +3 % | **0.73** |
| corners | Weekend crafter | 2.25 / 2.43 | -8 % | 0.42 |
| line | Daycare | 2.56 / 2.56 | 0 % | **0.52** |
| dots | Daycare | 2.76 / 3.08 | **-10.4 %** | **1.39** |
| crossing (seed 11) | Daycare | 2.53 / 2.41 | +5 % | **0.59** |
| high nozzle (seed 11) | Daycare | 2.54 / 2.39 | +6 % | **0.75** |

Height: 10 of 11 within 10 % (the Daycare dots are 10.4 % low). Outline: 6 of 11 within 0.5 mm. Every Weekend crafter case
but the high nozzle passes both; no Daycare case passes the outline. The high nozzle fails because the slow glue falls 8 mm
as a thread that swings and coils before it lands, which the quick one does not know.

Seen while the rule was written (NOT blind; seeds 11, 23, 37): 19 cases, height within 10 % in all (-9 % to +10 %), outline
within 0.5 mm in 15; over it: high nozzle Weekend crafter 0.53, Daycare dots 0.93 and 1.21, Daycare corners 0.64.

### Time (target: under 50 ms for a 10 cm stroke, under 1 s for a card)

Measured on a machine that was fully loaded by other work, so the clock is an upper bound:

| | best of 9, one 10 cm stroke | 30 strokes of 10 cm, processor time |
|---|---|---|
| 0.25 mm cells | 8 to 11 ms | 0.39 to 0.50 s |
| 0.125 mm cells | 31 to 60 ms | 0.84 to 1.33 s |

At 0.25 mm cells (the program's hot glue map has 0.22 mm cells today) both targets are met; at 0.125 mm the card is not.
The slow one takes 1 to 60 s of processor for the same cases (and many times that on the clock when the machine is busy).
## Stage 2, second round: the quick version's gaps (rule frozen at `591502b0`)

What was changed in `quick.ts`, each for a gap that the first comparison showed:

- **The knob at the end of a bead.** It was the dribble after the trigger, all put on the last point. Now the dribble is laid
  where the hand goes for at most 1.5 mm (a short tail) and the rest stays on the nozzle as a drop that comes down with the
  next glue, as in the slow solver. A God-like stop takes 3.5 mm3 of the bead's end up with the nozzle (the slow one leaves
  7 to 13 mm3 on the nozzle there). The end is now as high as the slow one's (1.5 against 1.5 mm at Weekend crafter; 1.4 and
  0.9 against 1.4 and 1.2 at God-like: a little too thin at the very end now).
- **Daycare dots as double blobs.** Three causes, three rules: all the glue whose stamps end on one spot makes ONE cap as wide
  as that much glue lies (before: the widest single stamp); glue that starts to come while the nozzle is still up hangs as a
  drop until it reaches down to the sheet or weighs 20 mm3, and lands where the nozzle is by then (before: a smear along the
  way in); too little glue per mm from a lifted nozzle (under 0.6 mm2) is a thread, not a bead, and stays with the nozzle.
- **The high nozzle's swing.** Above 4 mm the path is moved sideways by two waves that never fall in step (up to 1 mm) and
  the glue comes in bunches (up to 40 % more or less), from the height alone. The first try (after the freeze, changed by eye
  from the picture: it looked like a string of pearls) had waves of 5 and 12 mm; they are 9 and 19 mm now. The high rows of
  the first blind table are from before that change (after it: Weekend crafter 0.71, Daycare 0.86 mm). The phase is from the seed: it cannot match the
  slow one's, so the outline number of the high cases does not fall by it (and is not meant to).
- **The marks of a hand as ready shapes.** `marks.ts` now holds the dent, the skirt and the bubbles for BOTH solvers (the
  same code, the same seed row). The quick one adds a fallen tip (a cone, chance `tipChance`) or, when the hand does not wipe
  (`wipeChance`), a thread in a slack bow to where the next glue came down. They cost one pass over the cells.
- **The skirt's volume.** What the skirt holds is now taken from the glue beside it (slow and quick): the volume balances.

Blind set (slow runs with seed 53 that were started before the rule was frozen and compared only after), 0.25 mm cells:

| case | highest quick / slow (mm) | outline (mm) |
|---|---|---|
| dab, Weekend crafter | 2.64 / 2.66 (-1 %) | 0.22 |
| dab, Daycare | 2.58 / 2.53 (+2 %) | 0.22 |
| line, Weekend crafter | 2.34 / 2.25 (+4 %) | 0.31 |
| line, Daycare | 2.58 / 2.50 (+3 %) | 0.48 |
| short line, Daycare | 2.55 / 2.51 (+2 %) | **0.51** |
| dots, Weekend crafter | 2.74 / 2.83 (-3 %) | 0.24 |
| dots, Daycare | 2.57 / 3.01 (**-15 %**) | **1.02** |
| crossing, Weekend crafter | 2.25 / 2.46 (-8 %) | 0.44 |
| crossing, Daycare | 2.58 / 2.51 (+3 %) | **0.77** |
| corners, Weekend crafter | 2.34 / 2.26 (+3 %) | 0.38 |
| corners, Daycare | 2.50 / 2.50 (0 %) | **0.64** |
| high nozzle, Weekend crafter | 2.39 / 2.27 (+5 %) | **0.70** |
| high nozzle, Daycare | 2.54 / 2.46 (+3 %) | **0.88** |

Height: 12 of 13 within 10 %. Outline: 7 of 13 within 0.5 mm. Bluntly: Weekend crafter is inside the target everywhere but
under the high nozzle; Daycare is not, except the dab and the line. Daycare dots went from 1.39 to about 1.0 mm (seen sets:
0.93, 0.92, 0.98): the double blobs are gone from the outline map, but the biggest dots are a ring of 1 mm too wide, because
the slow ones stand higher (3.0 to 3.1 mm) than the quick rule's cap of 2.9 mm lets them, and in the picture two of five
Daycare dots still show a lower shelf beside the dome. A second blind set (seed 71 and dots with seed 67) is below.

Tried and NOT kept: counting glue beyond 3 mm as "bead" only above a third of the near glue. It made the outlines of clean
lines much better (0.29 to 0.11 mm) but every bead start 10 to 16 % too high, and did nothing for the Daycare dots.

What the pictures show that the numbers do not: the quick bead is lumpier along its length than the slow one at Daycare
(single caps show as small bumps where the hand slowed), and its end has a small nub where the slow one ends round.

Time on a busy machine (two slow runs and renders beside it): 0.25 mm cells 12 to 21 ms for a 10 cm stroke, 0.45 to 0.67 s
of processor for 30 strokes; 0.125 mm cells 24 to 50 ms and 1.1 to 1.7 s (the card target is not met there).

Second blind set (seed 71, and dots with seed 67; compared once, after the swing was changed, nothing changed since):

| case | highest quick / slow (mm) | outline (mm) |
|---|---|---|
| line, Weekend crafter | 2.36 / 2.15 (+10 %) | 0.26 |
| short line, Weekend crafter | 2.29 / 2.15 (+7 %) | 0.32 |
| dots, Weekend crafter | 2.66 / 2.68 (-1 %) | 0.26 |
| high nozzle, Weekend crafter | 2.39 / 2.21 (+8 %) | **0.72** |
| line, Daycare | 2.56 / 2.44 (+5 %) | **0.57** |
| crossing, Daycare | 2.60 / 2.44 (+7 %) | **0.56** |
| corners, Daycare | 2.61 / 2.42 (+8 %) | **0.59** |
| dots, Daycare (seed 67) | 2.99 / 2.88 (+4 %) | **0.82** |
| dots, Daycare (seed 71) | 2.68 / 2.80 (-4 %) | **1.29** |

Height: all within 10 % (the line at the limit; bead starts are steadily 5 to 10 % too high). Outline: 3 of 9 within
0.5 mm, and none of the Daycare cases. The Daycare gap is NOT closed: line, crossing and corners sit at 0.55 to 0.65 mm, dots
at 0.8 to 1.3 mm.

## Stage 2, third round: the warm glue settles (`settle` in `quick.ts`)

What gave the quick one away in every picture: small bumps along the bead that break the long highlight into dashes. They
are leftovers of laying glue cap by cap; warm glue pulls them flat. After laying down, the surface now settles as a thin film
under surface tension, dh/dt = -div(m grad(lap h)): the volume is kept exactly (every flow is taken from one cell and given
to its neighbour, none to dry cells), and the glue moves only where it is thick, m = min(1, (h / 1.5 mm)^3): thick glue is
warm longest, the thin foot has set, so the outline stays. It runs on 0.5 mm cells for 200 steps and what moved is added to
the fine cells.

Measured two ways on a NEW blind set (seed 83, slow runs started before the step was written, compared once):

- by numbers: nothing lost. Heights all within 10 %, outlines as before (5 of 10 within 0.5 mm; Daycare dots 1.0, crossing
  0.87, high 0.71 and 0.87, short line 0.64);
- by the unbroken highlight along the bead (`glint`: the stretch of the ridge whose slope stays under 0.05; longest / mean, mm):

| case | quick before | quick settled | slow |
|---|---|---|---|
| line, Weekend crafter | 45 / 17.8 | 45 / 27.6 | 63 / 32.0 |
| line, Daycare | 32 / 8.9 | 38 / 11.6 | 37 / 8.4 |
| high nozzle, Weekend crafter | 17 / 3.6 | 28 / 5.4 | 25 / 5.3 |
| high nozzle, Daycare | 7 / 3.1 | 14 / 4.7 | 12 / 4.1 |
| corners, Weekend crafter | 20 / 7.4 | 20 / 6.1 | 25 / 5.5 |
| short line, Daycare | 6 / 3.0 | 6 / 3.6 | 5 / 2.5 |

The highlight is now as long as the slow one's on four of six beads; the Weekend line's longest stretch is still 45 against
63 mm (one break is left where the hand slowed), corners did not change.

Second try, three times as long (600 steps): no longer highlights, heights 3 to 4 % higher everywhere (bead starts 14 % over
the slow one). Not kept. So the step does what it can at 200 steps; what is left (the lower shelf beside big Daycare dots,
the Daycare outlines) is not bumps but where the glue was put, and settling does not move that. The cap for big lone dots
does not follow from this rule within the time it runs (a dab rises by 2 to 4 %), so it was not raised.

Time: no difference that can be measured on the loaded machine (with and without: 27 to 31 ms a stroke, 0.95 s a card of 30
strokes at 0.25 mm cells while ten other jobs ran; 12 to 21 ms and 0.45 to 0.67 s earlier the same day with less load).

What the slow solver costs (processor, one thread, 0.25 mm cells, this machine under load): a line of 7 cm 6 to 21 s, dots
16 to 59 s, corners 28 to 60 s; so 10 to 30 s for a 10 cm stroke and 5 to 15 minutes for a card of 30 strokes on one
thread. It is pure TypeScript without DOM or clock and already reports progress once per simulated second, so it can run
in a worker, one stroke per worker, with a stop between steps. At 0.125 mm cells it is 8 to 16 times slower: hours, not usable.

## In the program (`app/src/glue/hotSim/`, branch team/hot-glue)

What the program stores for hot glue is a list of strokes: the path and a width. No speed, no heights. So a card made before
simply gets the new look, and nothing in a file changes. A stroke becomes a job (path moved to its own corner, width, skill,
seed) and the job's key, with a version number, is what a worked-out shape is kept under.

- `stroke.ts`: the job, its key, and the hand that lays it: 0.2 s of squeezing at the start, 22 mm/s along the path, release,
  3 mm of drift, lift. The gun's flow is set so that this pace gives the width that was drawn. A stroke of one point is a
  held dab.
- `cache.ts`: the quick shape comes from a worker (newest stroke first); the slow shape is laid for the photo by `laySlow`
  on at most cores minus two and never more than four workers, with a line of progress, a stop, and the quick shape for a
  stroke that fails or is stopped. Both are kept for the session (96 MB each, oldest out).
- `apply.ts`: puts the shapes into the layer's map that all views read (`strokes.ts buildHotLayerMap`): the outline as the
  coded distance, the thickness as a share of 2.4 mm, bent over softly above 2 mm. The thickness runs out to zero over
  0.45 mm at the outline, no step. Glue thinner than 0.09 mm is outside the live outline.
- Today's glue is made first, as before. Where today's glue has something beside the bead (droplets, the blobs of threads)
  it stays and joins the new shape; the list of threads is today's, unchanged. A layer with a piece pressed into it, or lying
  under it, keeps today's glue altogether.
- Live (Standard, and the 3D and Ray traced views while drawing): today's glue until the worker's shape has come, then the
  view is drawn again. A 3D build and a written file work the shapes out on the spot.
- Photo (`raytrace/RayRenderer.ts load`): the build names the strokes it wants, `laySlow` lays them, the card is built again
  with them. `fromScene3d.ts` does not round the study's glue a second time.

- Photo heights (`three/scene3d/glueField.ts trueHeights`): the height field of a photo takes the shapes' own heights, so a
  lump may stand above 2.4 mm; the outline and the run-out are the map's. The glue mesh of a photo carries the study's
  threads, fallen tips (`strands`) and bubbles in the scene's mm.

Measured in the browser (harness scene hot-glue-lay, 30 strokes, 12 cores, the machine busy with other work): live, all 30
asked at once, ready after 1.5 s in the worker with the page never held up for more than 10 ms; slow, 46 to 70 s of clock
time on four workers. Not yet timed with the machine to itself.

Not done, said plainly: a folded card's photo and the small pictures of the angles use the quick shapes; the landing
temperature is not handed over; pressed pieces and squeeze-out are today's; a stroke's speed is not stored, so it cannot be
used; laid strokes are kept for the session only.

### Round C (after the first pictures)

- The hand's path. The study lays its glue along the path today's hand walks (`glue/handPath.ts`, thinned to 0.05 mm), not
  along the drawn one: Daycare wanders as far as it did, Weekend crafter in between, and today's threads and droplets, which
  are made from the same walk, lie where the new bead is.
- Threads hang on the glue (`apply.ts hangThreads`): a thread of today that does not start at the outline of the glue is
  moved, as it is, to start just inside the nearest outline. In the 3D views it is today's tube. In a photo every thread is in
  `GlueMesh.strands` (x, y, z, radius): it leaves at the height the glue has there, comes down over 4 mm and lies on the card.
  `threads.test.ts`: all five levels, 20 seeds each, every thread starts within 0.3 mm of the outline.
- Pulled tips (`stroke.ts withTips`): the study's thick strands (radius over 0.12 mm) are put into the heights, so every view
  and the photo show them. Bluntly: the study's own tip is 2 mm long and up to 0.5 mm thick, which at 0.25 mm cells is lost
  in a 4.6 mm dab; it is therefore drawn out to 1.8 times its length, lies on the surface under it and is never thinner than
  0.15 mm (0.31 at its root). That stretch is a choice for the eye, not a result. Per 40 dots: most at Daycare, none at
  God-like. A tip that STANDS (a spike) cannot be a height field's: it is a fallen one in every view.
- God-like (`stroke.ts idealBead`): a line at skill 1 is not solved but written down: the study's own bead across (a
  parabola as high as `heightIn` says) along the drawn path, the same width from start to end, round ends of the same size.
  No lump, nub or ripple; quick and slow are the same. Dots at God-like stay the solver's.
- Where beads cross (`apply.ts shapesAt`): the cube root of the sum of the cubes of the heights instead of the higher of the
  two. No crease along the diagonal, and the crossing stands higher than a single bead (1.26 times for two equal ones).
- The outline (`apply.ts`): next to the outline the distance is read from the height itself (how far the surface is from the
  level that counts as the edge, along its slope) and then smoothed three times, so the 0.25 mm cells no longer show as
  scallops. A photo's map has its own outline: glue from 0.01 mm on and 0.1 mm outside that, run out over the last 0.12 mm,
  so that the thin skirt (0.03 to 0.07 mm) is in the mesh.
- Room around a path is 6 mm (was 10): less to solve.

### Round D (what Round C got wrong, and what replaced it)

- Tips. The ridge laid on top of the dab read as a scratch. A pulled tip is now what today's glue has: the glue itself
  drawn out to a point (`stroke.ts withTips`). It grows out of the glue 1.4 mm inside the rim, as high as the glue is there
  and a third of the dab wide, runs to a point 0.5 to 2 mm outside the rim, and is joined like two crossing beads. The
  study gives only where the nozzle left and which way the tip fell. A tip with no rim within 5 mm melts away.
- God-like corners: the path's corners are rounded (by the bead's width, at most half of each leg) before the bead is
  written down, so the ridge bends round the corner and there is no crease.
- Daycare lays more unevenly: the hand's pace varies along a stroke in slow waves of 8 to 20 mm, so the glue per mm goes
  from 0.75 to 1.7 times at Daycare (a quarter of that swing at Weekend crafter, none at God-like). Never under 0.75: with
  less, half a stroke came out as specks and was not laid at all.
- The end of a line (`stroke.ts evenEnd`): the solvers leave the last glue as a row of drops. Along the last 9 mm the
  heights are evened along the path over 5 mm, fully from Weekend crafter up, not at Daycare. This is a mend on top of the
  solvers, not a rule inside them.
- A thread starts on glue that is drawn: at least 0.2 mm thick within two cells (`apply.ts hangThreads`; test).
- The photo's outline is the live one moved out by 0.25 mm, not the outline of the thinnest glue: the skirt comes in patches
  3 to 6 mm apart (`sim/joint/marks.ts`), and its own outline showed as a row of small bumps along one side of a bead.
- Open: in a photo with the clear glue the long threads are nearly invisible (a clear hair of 0.13 mm on green); the
  photo's Daycare beads (slow solver) are thinner than the live ones (quick solver) in places.

### Pressed pieces and glue over cut-outs: what it needs (the next step, not done)

Most hot glue on a card holds a piece. Today such a layer keeps today's glue altogether: `strokes.ts buildHotLayerMap` has
`const sim = ... && !press?.above.length && !press?.below.length`. That one line is where BOTH open jobs come in: a piece
pressed INTO the glue (above) and glue laid OVER pieces, steps and windows (below; the study in `sim/cross/`, branch
exp/glue-cross).

1. The ground. The solver must be given what lies under the stroke: per 0.25 mm cell the top of the highest piece, and air
   under a raised one (`sim/cross/ground.ts` GroundGrid, plain typed arrays, so it can be posted to a worker). `PressPiece`
   (`glue/hotPress.ts`) has outline rings and the height of the top; it needs `under` (the piece's underside) and a material.
2. The key. `StrokeJob.ground` is in `jobKey` already and `groundKey(pieces, box)` makes it from the outlines (seen from the
   stroke's corner), tops and undersides to 0.01 mm: a piece under a stroke that moves or changes height lays the stroke
   again. Nothing sets it yet. The same key must take the pieces pressed in from above.
3. The pressed shape. The slow solver has it (`good.ts`, `pressArea`); the quick one does not. Reference case
   (`joint.test.ts`, "a pressed piece rests at its gap and a rim stands outside its edge", failing on exp/glue-joint): the
   quick version stops the piece at 0.61 mm where the reference run reaches 0.3 mm. The quick version needs: the glue under
   the piece flattened to the gap the piece comes to rest at, the volume that was above the gap moved out sideways (width
   times 1.5 to 2 for a bead of 4 mm pressed to 0.3), and a rim standing outside the edge of the piece.
4. The piece's rest height. `fromScene3d.ts pressed()` lifts the piece by today's glue; with the study it must take the gap
   from the shape (the photo's `trueHeights`), or a field stands through the piece.
5. Order in time. A stroke laid before the piece is pressed, a piece laid on cold glue and glue laid over the piece are three
   cases; the model knows the order of the layers only, which is enough for the first and the third.
6. The live map holds one thickness per cell. Air under a bridge (`pocket`) and glue that ran in under a raised edge (`below`)
   can be shown in a photo first.

### Known fault: at Daycare the quick shape and the slow one differ too much (measured 23 Dec, not mended)

What one sees while working (quick) is not what the photo shows (slow). The same job, a 20 mm line of 4 mm, three seeds, the
area where the glue is thicker than 0.09 mm: at Daycare the two outlines share 0.77 of their joint area (1 = the same), at
Weekend crafter 0.84; the quick one is wider at both (6.05 against 5.45 mm2 per mm of line at Daycare, 5.24 against 4.72 at
Weekend). In the pictures: the upright arm of the Daycare cross is a thin line in the photo and a full bead in the views.
Target when it is taken up: 0.9 at every level.

### Pressed pieces, first step (`hotSim/press.ts`, `hotSim/pressed.ts`; photo only)

Decided by the coordinator: everyone who draws glue reads one interface (per cell top, thickness, pocket, and one mesh);
glue is grouped by what touches; a group on level paper keeps the per-stroke shapes, a group that crosses a step of 0.1 mm
or more goes through `sim/cross/crossGlue` as a whole (key: `jobKey` plus `groundKey`); a pressed piece is a step after
either, written against the interface.

`pressPiece(w, h, cell, thick, under, options)` takes the thickness per cell and the cells the piece covers, nothing else.
The piece is a stiff plate; a hand pushes it down with 3 to 12 N (by Pressing) at a point that lies beside the middle the
less skill there is. Where glue touches the plate, pressure follows the Reynolds squeeze film (conjugate gradients, one
solve for each of the plate's three speeds and one for what is too much); the three speeds follow from the balance of the
hand's force and moments against the glue's, so glue under one side holds that side up. Thin glue cools quickly (time with
thickness squared, 0.45 s at 0.3 mm), its viscosity rises, and that stops the plate. Glue moves from cell to cell only:
volume in equals volume out but for rounding. What comes out at the rim stands at a slope of 0.7 and comes over the edge
where its roll is 0.35 mm higher than the piece's top. `pressGroup` presses each piece of a layer in turn and hands back
one shape.

Numbers (`press.test.ts`, a 16 mm square, card 0.3 mm, 0.25 mm cells):

| case | glue mm3 in → out | squeezed out | on the piece | piece lies at | time |
| --- | --- | --- | --- | --- | --- |
| a dot in the middle, God-like | 13.750 → 13.750 | 0 | 0 | 0.11 to 0.14 mm | 0.6 s of work |
| a line 2 mm inside one edge, Weekend | 25.242 → 25.242 | 11.4 (10.0 at that edge, 0 elsewhere) | 1.4 | 0.03 to 0.18 mm, higher at the glue | 3 s |
| the same line in the middle | 25.242 → 25.242 | 0 | 0 | 0.03 to 0.33 mm (it tips over the line) | 3 s |
| a thick line under the edge, Daycare | 114.79 → 114.79 | 64.7 | 22.0 | 0.04 to 0.26 mm | 12 s |

Second step the same day (`hotSim/free.ts`, after the owner's "the transition from glue to green paper and glue to cutout
looks wrong"): what comes out no longer stands like sand at a largest slope. `settleFree` gives it the shape of a liquid
at constant volume: one pressure in all wet cells (the curvature of the surface is one constant, found so that the volume
is the one that came in), zero at dry card half a cell beyond the last wet cell; the front runs on over the next cell
where it stands steeper than 1.08 times the contact angle and draws back where it lies flatter than 0.9 times. Against a
piece the glue wets the cut side: it climbs 0.15 mm and is never lower than the paper's underside; the upper edge is a
lower bound and no cap (held AT the edge, the roll was a flat lobe 0.45 mm high: a roll that is higher leans on the side
and stands over the edge, as in the real frames). `contactTan(x, y, seed, paper)` is the ONE rule for the angle: 40 to 55 degrees on plain card in waves of 5 mm, a
finer ragged part by roughness, steeper on paper that cools fast, flatter on paper that soaks little, 32 to 58 at most.
Measured on the line 2 mm inside an edge: front 38.7 to 50.0 degrees, profile across the roll in 0.25 mm cells
0.13 0.34 0.52 0.68 0.81 0.91 0.98 1.01 mm. Coming over the edge is switched off for now (the numbers "on the piece" in the
table above are from before); beside a pressed piece free glue thinner than 0.04 mm is drawn back into the roll.

Not there yet: the glue that came up on the piece is counted but not drawn (it needs a glue body laid after the piece);
the scene lays the piece on the glue's top as it does for any glue (bent over it), it does not yet take the plate's own
height and tilt; the piece is stiff (thin paper would bend over a bead); glue that was laid long before the piece is as
soft as fresh glue; the views (Standard, 3D) still show today's pressed glue, only the photo has this; no quick version.

## A mesh for the photo ray tracer (`app/src/raytrace/matter/field.ts`, prepared, not used)

`raytrace/matter/bead.ts` bulges a dome of its own over the program's glue map. A glue that brings its own height field must
not get that dome. Prepared, in a new file so that `bead.ts` stays exactly as it is and every other glue is untouched:

- `fieldMesh(field, material)`: the top surface of the height field, ending on the sheet along the outline, with
  uv = (thickness mm, distance to the outline mm), which is what the clear matter reads for every bead;
- `threadMesh(threads, field, material)`: threads and tips as the UPPER HALF of a tube only (the clear matter takes the depth
  from uv.x, not from where the ray leaves, so a closed tube would be met twice).

NOT done, because it is a change to a program file and nothing makes such a glue in the program yet: the switch in
`fromScene3d.ts` where the bead mesh is chosen. Notes from the owner of the matter files for whoever makes it: the tracer has
y down (see `down()` there); the order of the top vertices only matters to `domed`, `brushedOut`, `pressed` and `wool`, so the
field mesh must bypass them; `pressed()` also returns the rise of the piece, so a field must be kept from standing through a
pressed piece (the slow solver already gives the pressed shape); the clear shader adds slow waves of its own to hot glue,
which come on top of the field's. Tested by `field.test.ts` (shape of the meshes only: no picture has been traced with them).

## Open (written down, not done)

- The rim line in `trace.ts` is painted from the slope and follows the light; it is not traced.
- Glue rolling over the edge of a pressed piece (needs a real 3D free surface), and a coil of thread under a high nozzle.
- The 0.0625 mm run broke down (NaN); the line is not proven converged beyond 0.125 mm.
- The Daycare pressed line runs against the edge of its sheet (the case is too small for that hand): 9 of 302 mm3 are not
  accounted for in that one run.
- The quick version: Daycare outlines are 0.5 to 1.0 mm off (dots worst); its beads are lumpier than the slow one's; no
  pressed piece; its tips and threads are not counted in the volume (under 0.6 mm3 each); at 0.125 mm cells a card takes
  more than 1 s.
- 140 C at the nozzle is a calibrated guess (it gives the height over width of the real dabs), not a measured value.
