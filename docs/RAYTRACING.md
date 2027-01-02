# Ray tracing the card

Can Gluesday render the card with ray tracing, what does it bring, and what does it cost? Measured 21-22 December 2026 on the
development PC (Windows 11, RTX 3080 10 GB, Ryzen 5 3600), while other programs used the same graphics card: times vary by
about 1.5x between runs.

## Answer

**Yes, in the browser, with nothing to install.** "Ray traced" is a third choice in the render mode switch, beside Standard and
3D paper. It is our own path tracer in WebGPU compute shaders (`app/src/raytrace/`).

- First traced picture about 1 s after an edit, finished 2.5-4 s after it (demo card, 1.1 million pixel view).
- A 1500 x 2100 px export at 256 samples takes 7-8 s, one of 3000 x 4200 px about 30 s. Noise is then below one step of 255.
- As fast as the two professional tracers we tried on the RTX hardware, and the same picture: within 0.3 % of Mitsuba 3
  on a test scene, and hard to tell apart by eye on two real cards.

**Use it for:** the final picture, and as the reference when tuning the two fast renderers.
**Not for live editing:** 3D paper now has nearly the same shadows and draws at once (see "Against the reference").
**It does not cure flat light.** That comes from the lamps and the tone curve all modes share (see "Flat light on white card").

## Options compared

| Option | Runs in | Licence | Install | Hardware ray tracing | Thin paper that lets light through | Verdict |
|---|---|---|---|---|---|---|
| **Own WebGPU tracer** | browser | ours | 62 kB of script | no (browsers do not offer it) | yes, built for it | **Chosen** |
| three-gpu-pathtracer 0.0.31 | browser, WebGPU only | MIT | three, three-mesh-bvh | no | glass-like thin walls and solid subsurface; we found no diffuse thin sheet | Not measured. Its own README calls the WebGPU version not yet stable |
| Mitsuba 3.9.1 | Python | BSD | 213 MB (43 MB download) | yes, OptiX | with a small material of our own | Best reference tool for developers |
| Blender Cycles (bpy 5.3.1) | Python 3.13 only | GPL-3.0 | 820 MB (340 MB download) | yes, OptiX | translucent mix, close to ours | Works, not worth its cost |

WebGPU has no ray tracing in its standard. The request (gpuweb issue 535) is open, and two proposals from October 2026 are still
under discussion. If they are accepted, the tracer's own search tree could be replaced by the hardware's, with the rest kept.

All four work offline. None is a spectral render here: Mitsuba can do that, but the app's colours are sRGB to begin with.

## Measurements

Same hand-made scene everywhere (86,000 triangles: curled page, tissue, stacked card, letters), 1500 x 2100 px. Noise = RMS
difference from that program's own 1024-sample picture, in steps of 255. "Filtered" = with a denoiser.

| Samples | Own tracer: time | noise | filtered | Mitsuba: time | noise | filtered | Cycles: time | noise | filtered (OptiX) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 0.11 s | 20.4 | 20.4 | - | - | - | 0.54 s | 48.4 | 3.46 |
| 4 | 0.18 s | 7.3 | 2.5 | - | - | - | 1.2 s | 12.0 | 1.75 |
| 16 | 0.5-0.9 s | 3.3 | 1.3 | 1.3 s | 7.6 | 5.3 | 2.7 s | 4.4 | 0.97 |
| 64 | 1.6 s | 1.5 | 0.9 | 2.7 s | 3.7 | 2.8 | 4.5 s | 1.9 | 0.69 |
| 256 | 6-9 s | 0.75 | 0.7 | 10 s | 1.7 | 1.3 | 13.7 s | 1.0 | 0.55 |
| 1024 | 27-37 s | - | - | 41 s | - | - | 79 s | - | - |

- **Recognisable** at 4 samples, **clean to the eye** at 64 filtered, **finished** at 256.
- The numbers compare whole programs, not only ray speed: Cycles' times include writing the picture file, and each program mixes
  its samples differently.
- **Start-up:** own tracer about 2.5-3 s on first use (paper textures 1.2 s, shaders 1.4 s), then nothing. Mitsuba 1.3-6 s to
  import plus 1.5 s per scene. Cycles 16 s to import, 1.8 s per scene, 7.7 s for its first picture.
- **Intel's denoiser** in Cycles added about 22 s per picture and was no better than OptiX's.
- **Graphics memory, own tracer:** demo card 71 MB for the scene and 55 MB for the view; a 1500 x 2100 picture needs 151 MB plus
  101 MB while filtering. Peak memory of Mitsuba and Cycles was not measured.

### In the app (demo card, 27,000 triangles)

| Step | Time |
|---|---|
| Card to 3D sheets (`three/scene3d`) | 120-370 ms |
| Converting for the tracer | 30-110 ms |
| Search tree and upload | 180-490 ms |
| First traced picture after an edit | 0.9-1.0 s (of which 0.22 s waits for the next edit) |
| First traced picture after a zoom (sheets are kept) | 0.4 s |
| Finished (256 samples) after an edit | 2.4-2.8 s |
| First traced picture after choosing the mode | 4-5.5 s |

Again on 22 December with 12 bounces and more kinds of layer, the processor 1-99 % busy with other programs, mostly above 60 % (median of 5,
development server): choosing the mode 4.3 s to the first traced picture and 6.6 s to the finished one, an edit 0.8 s and 3.0 s, an export
of 1500 x 2100 px 6.7 s and of 3000 x 4200 px 27 s. With the processor at 100 % it was 7.2, 10.2, 1.1, 3.9, 8.3 and 34 s. Until the first
traced picture Standard's own is shown.

Relief and shine for ink, tape and glue (later the same day) cost about 0.2 s more to compile the shaders (2.9 to 3.15 s), and the first
switch in a new browser is probably 1-1.5 s slower. The rest is as fast as before. Old and new built app in turns, 4 rounds, the processor at 100 % from other programs, median. Switch in a new browser 9.4 s before and
10.2 s after to the first picture, 12.1 and 13.6 s to the finished one (the ranges just overlap: 11.3-13.2 and 13.1-14.8 s); a second switch 8.0 and 7.9 s, 11.9 and 11.0 s;
export of 1500 x 2100 px 8.9 and 8.8 s. Edits varied too much to compare (1.3-7.2 s). On a less busy machine the new version has not been timed.

The mode is loaded when it is chosen. Standard loads as much as before, 3D paper 2 kB more, and both start as fast as without it (built
app, 5 starts each in turns, median: Standard 1.9 s with and 1.8 s without, 3D paper 3.6 s with and without).

### Is it right?

**Test scene.** Our picture and Mitsuba's, both at 1024 samples: mean brightness 0.6063 and 0.6036, median difference per
30 x 30 px block 0.31 %. The largest differences (about 5 %) are at the thin lines where two sheets meet. Against Cycles the
median is 0.57 %; its paper material is a close stand-in, not the same formula.

### Against the reference

Two real cards, each rendered by all three modes and by Mitsuba (1024 samples, 92-105 s). "Hard" = the example card in low light
from the left, pieces glued loosely, tissue paper. Numbers are colour differences (CIELAB, mean of 30 x 30 px blocks, glue and tape
left out); below about 1 is not visible, 5 is plain to see. `scripts/raytrace-ref.mjs` repeats all of it.

| Picture | Example: mean | in shadows (median) | Hard: mean | in shadows (median) |
|---|---|---|---|---|
| Our tracer, same basic paper, no camera curve | 0.14 | 0.8 | 0.12 | 0.3 |
| Ray traced, exported | 1.02 | 3.3 | 1.42 | 4.4 |
| 3D paper, exported | 1.00 | 2.6 | 1.40 | 3.8 |
| Standard, exported | 1.24 | 6.5 | 2.38 | 8.8 |

- All four were first brought to the reference's white level. The first row compares like with like: the light is right.
- The first row was 0.30 and 0.32 (shadows 1.1 and 1.0) before two changes, measured together. Ink now tints light whichever side it
  comes from: the darker of the two faces counts, as in the reference. And light is followed for 12 bounces instead of 6: thin
  sheets that touch pass light back and forth, and 6 lost up to 5-12 % in the darkest spots. The price is about 20-40 % more time.
- One choice of ours remains: a lamp gives a flat sheet 1.1 % less than its stated strength.
- `scripts/raytrace-ink.mjs` checks light through a printed sheet against sums done by hand (within 0.4 % + 1 %).
- Much of what is left in the three export rows is the camera curve and paper detail, which the reference does not have. They
  rank the modes; they are not the tracer's error.
- **3D paper is as close to the reference as Ray traced is, by these numbers.** By eye it differs where light goes *through* paper:
  the tissue moon is clearly too dark in it, and right in Ray traced.
- **Standard was about twice as far off in the shadows** when this was measured. Its shadows have changed since (they now
  follow the lifted paper, see below) and the comparison has not been run again.
- The reference draws no tape, glue or print detail; tape and glue are left out of the numbers.

## What looks better, honestly

Same card, light from low on the left, pieces glued loosely. Compared with real photos (`references/`,
22 foam-raised card with mats and cut-outs, 16 stacked prints in hard sun).

**Clearly better than Standard**
- **Shadows come from the real shape.** Standard works each shadow out from a piece's outline and height map
  (ender/shaders/shadow.ts, ender/shadowMap.ts): it follows the ray to the lamp up to where it meets the lifted sheet,
  starts at the edge that lies down, gets softer with height, and adds a separate darkening round the edge for the room light.
  That is one lamp and one fill from outlines, with no light bouncing between the pieces. Traced shadows come from the shape
  itself, under every lamp and the whole room. (Before 22 December Standard drew one shifted copy of a piece, and the gain was
  much larger.)
- Pieces shade each other and the light bounces between them, without tuning.
- Tape and tissue let the real thing below show through, darker where they lie on dark paper.
- The card can be tilted, with the same light.

**About the same**
- A flat, well-glued card in soft window light. There is little shadow to improve, and most people would not see the difference.

**Still behind Standard**
- Wrinkles from wet glue and creases in tape that lies over an edge are weaker or missing: the shared 3D scene has no such shapes.
- Glitter card is darker than in Standard in the dim rooms (studio, fireside, candles, flatbed scanner).
- Curved thin paper can show small flat facets close up (the scene's triangles are about 1 mm).

Some of what Standard has more of is not realism. Its pale scratches on dyed letters are listed as a fault in
`docs/research/REALISM_GAPS.md`; the traced letters do not have them.

### Flat light on white card

The realism review found that white card is too even: about 4 % brightness range over the sheet, against 13-30 % in three real
photos. We measured 15 patches of plain white card on the example card (range = (brightest - darkest) / brightest):

| Set-up | Light on the paper (traced) | Ray traced, exported | 3D paper | Standard |
|---|---|---|---|---|
| Today's light | 2.4 % | 2.7 % | 4.7 % | 2.9 % |
| Window at 1200 mm, warm bounce near (the review's brief 2) | 8.7 % | 4.5 % | - | 5.0 % |
| Window at 600 mm, full natural falloff (test only) | 25.8 % | 11.3 % | - | - |

**Ray tracing alone changes nothing here.** It computes the light it is given, and today's window is so far away that there is
hardly any falloff to compute. With a near window the light has the range of real photos, but the tone curve then hides about half
of it. Both causes are shared by all modes, so fixing the lamps and the curve helps all three at once. The 600 mm row goes past the
owner's 15 % limit on uneven light and needs the owner's decision.

### What shiny things mirror

The room light above is nine smooth numbers: enough for matte paper, nothing to see in a mirror. So there is a second, sharp picture of
a room (256 x 256, `room.ts`), baked by Standard's own environment code when the lights or the room change. It is the Light tab's room
(its lamps follow the rig's direction, colour and strength, and Reflections scales it); "Plain grey" gets a photographer's desk room:
a window where the key lamp is, a ceiling lamp, walls, a floor and two dark things. Only the sharp part of a surface's mirror
reflection looks into it (roughness under 0.15 fully, over 0.4 not at all), and only bounces that left a mirror do. Matte paper and
the white card are unchanged. Lamps are still sampled directly, so the room adds the window frame and walls round their highlights.

Straight down, the rays are parallel, but the room is looked up as a mirror seen from Standard's camera above the card would
(`away` in `shaders.ts`). Three things are matched by eye to Standard and are not physics: a photo print takes in a little less of a
bright window than a mirror (`soft`), some chips of glitter card are turned to the main lamp and whitened (`GLINT_SHARE`), and
glitter glue keeps less of its painted colour (`GEL_DEEP`, `GEL_TINT`). Foil uses the facet field of 3D paper and Standard.

## What ray tracing cannot fix

- Wrong shapes: cut lines, tears, curls and glue ridges come from the geometry. More detail there helps every 3D mode.
- Paper colour and texture: these come from the material's numbers, not from the light.
- The camera look (film, scanner, phone) is a separate step afterwards. It already works on traced pictures.

## What is missing in the mode

No kind of layer is left out. `everyKind.test.ts` checks that each one reaches the tracer, `scripts/raytrace-kinds.mjs` that it shows
in the picture. What has no shape in the shared 3D scene (clear stickers, the marks of lifted pieces, any new kind) is a flat picture
made by Standard, with its shadow painted in. Buttons, eyes, yarn and wool have their real shape (`craft.ts`); the way a clear dome bends the
light over an eye is left out.

- **Flat glue, tape and glitter are pictures, not shapes.** (Hot glue, thick white glue and glitter glue are real shapes: tinted by
  their thickness, with a shine; they do not bend the light behind them.) The app's own passes paint the pictures, and the tracer lays them on the card as
  see-through films. They cast and receive shadows, and their highlights are traced, so they move when the card is tilted. Their
  relief is still painted for the card's light, and glue ridges throw no shadow.
- Poured glitter keeps its painted colours, and each flake also gets a mirror of its own direction (`flakeSkin` in `films.ts`), so glints
  move with the tilt. The mirrors are not the very flakes that were painted. The glints of clear stickers are still painted.
- Cotton wool has no real light inside it in the live picture. Its walls away from the lamp are lit as if they faced up, and its loose
  fibres shade half as much. In a photo it is a cloud (`matter/wool.ts`): light goes in, is turned from fibre to fibre and comes out
  elsewhere, its outside is thin haze, and loose fibres curl on it. How deep a point lies is looked up in a map of its heights.
- On a folded corner the print on its hidden side does not tint the light that comes through.
- The thin ghost of the back print, and paler paper at grazing angles.
- The table is Standard's own picture of it, laid flat: it receives shadows but has no relief.
- Views over 4.5 million pixels are traced smaller and scaled up. Exports are always full size.

## How it works

- `mode.ts` tells the switch whether WebGPU is there, and why not if it is missing. `RayRenderer.ts` extends the standard Renderer:
  Standard's picture shows at once, and the traced one replaces it as it improves. An edit starts it again, a zoom reuses the
  sheets. An export is always traced to the end, also when it is asked for while the view is still
  being refined. One that cannot be traced fails with a message; it never silently becomes a Standard picture.
- `fromScene3d.ts` turns the shared 3D scene into the tracer's. `paper.ts` takes the 3D paper mode's own numbers and textures,
  `materials.ts` and `surface.ts` add ink, toner, halftone, coating, foil and flakes, `films.ts` adds tape, glue and glitter.
- A second picture beside a film's colour, its *skin* (`skin.ts`), says which way each point leans, how much it mirrors and how sharply.
  Ink gets it from its mark map, tape and flat glue from the app's own glue pass (`u_mirror` in `glue/shaders.ts`), craft box things from
  their pictures. The numbers for ink and glue are shared with 3D paper (`three/render/markLook.ts`).
- Films can lie at the same height. A ray passes them in the order of their numbers, so none is skipped.
- The search tree (`wide.ts`, `search.ts`) has four children a node, 64 bytes with boxes in steps of 1/255. Paper is one-sided to a ray, so tops,
  undersides and cut sides are three trees under one root, and each child says how steep its faces are at most: a ray on its way up passes
  by all tops at once. The older tree (`bvh.ts`) is still made for its order, which settles which of two faces at the same height counts.
  The old way stays behind a switch (`Way`) for the speed test (`raytest/`, Help).
- A search must always end: Windows restarts the graphics driver after two seconds. An empty place in a node has a box turned inside out and a
  leaf behind it, never the root. And should a tree or a driver ever be at fault: every loop on the graphics card ends by its count
  (`MOST_TURNS` 65,536 for a search, `MOST_FILMS` 4,096 for the films a ray passes). The longest search measured on eleven scenes, live and in
  photos, took 559 turns, and no ray passed more than 8 films, so the counts change no picture. `__tests__/loops.test.ts` reads the programs for
  loops without a count. They cost nothing that can be measured where they are in use; a photo of the example whose light walks as it used to
  (way 'new') is 6 to 7 % slower with them, for reasons of the driver's compiler.
- Where a photo's time goes (development PC, white card): about a third is light walking inside the paper, a quarter is shadow rays, 1 to 3 % is the
  shade between fibres. `walks.ts` makes the walks ahead for every photo and saves nearly all of that third (NFR-167): 65,536 walks for each
  depth of paper, new ones for every batch of samples, and each dot draws from them. The grains of noise are others than before, not more of them.
- To compare two ways of making noise, change only the chance numbers. Another `seed` of the scene also makes other paper (its clouds, the lines
  of the print, the threads of the tape), up to 16 of 255 steps over a mm, and hides what one looks for.
- Tried and dropped: paths that restart at once in one flat loop (up to 33 % slower), boxes of a node tested one by one (photos 22 % slower),
  exact boxes instead of steps (3 % less memory a ray), lamps
  read in place instead of copied (at most 1.4 %, within chance).
- The cut edge and the back of a sheet have one rule for all views (`model/paperSides.ts`): paper of one colour has it all through, tinted card too;
  a printed sheet shows the core and back of its kind of paper; foil, glitter, glossy photo and wrapping paper are pale inside and behind.
- `tracer.ts` and `shaders.ts` trace in short slices (about 28 ms), so the page stays usable. The random numbers are seeded: the
  same card gives the same picture on the same machine, but for a step or two of 255 in about a hundred pixels (the samples are
  summed in batches as large as the time allows).
- Checks: `scripts/raytrace-modes.mjs` drives the switch like a user, `scripts/raytrace-app.mjs` renders and exports the app's
  card, `scripts/raytrace-lab.mjs` measures speed and noise, `scripts/raytrace-ref.mjs` compares all modes with Mitsuba.

### Paper is thinner than usual ray tracing expects

Tracers usually start a bounced ray slightly above the surface, so it does not hit that surface again. Sheets of 0.1 mm that touch
make this fail: the ray may start on the far side of the neighbour, and light leaks in. Starting with no offset left visibly more
noise (2.2 against 1.5 steps after filtering).

We do the reverse. Every face counts only from outside, and a bounced ray starts 0.015 mm **inside** its own sheet. It cannot hit its
own face, but still meets a neighbour that touches or dips in slightly. This also removed the hard shadow edge that coarse curved
meshes usually show. A depth of 0.05 mm made contact shadows of thin sheets too wide; 0.015 and 0.004 mm are nearly equal
(0.31 % and 0.30 % from Mitsuba), and 0.015 tolerates more overlap. No leaks were seen on the demo card.

### Photo quality: the shape of sheets and tape (`raytrace/shape/`)

Live quality is untouched: its meshes are the same to the last bit. With quality `photo` a scene builder of its own gets
`SceneOptions.photo` (`three/scene3d/photo.ts`), and `fromScene3D` gets `quality: 'photo'`.

- The bare card is the sheet of `sheet/card.ts`, the same in all render modes, but in photo quality it lies lower (`life.ts` `lies`): its long bend a quarter as high, its lifted corner 0.4,
  its soft waves 0.8, and low parts settle on the table. Real cards do: along 13 edges in 8 photos the shadow is 0.25 % of the edge wide in the middle, 2.7 % at most, ours were up to 6 %.
  One card in six lies as high as in the other modes. This height takes the place of the scene's own small bow (`life.ts` `bow`), it is never added to it. A crumpled card has its own shape
  and gets none.
- `outline.ts` is the card's own outline: corners blunt by some tenths of a millimetre, edges that waver by less than that, now and then a dent,
  and one tip bent up a little. All by eye. It follows Handling and skill; God-like and a card never handled keep the plain rectangle, a
  burnt or crumpled card its own outline. A card with a shape, or a torn one, has the outline it was cut along (`three/scene3d/rim.ts`).
- Pieces are draped over what lies on the card, and the long bend of the card is added afterwards (`build.ts` `layDown`). Draped over the
  bent card itself, thin tips stood half a millimetre up, and tape over them showed a dark dimple that read as a stain.
- `SceneBuilder.buildSteps()` and `fromScene3DSteps()` do the same work in small parts, so that the page can answer in between (longest
  part measured on the demo card with a busy machine: 0.18 s).
- `life.ts` says how a glued piece lies. **Where the glue holds, it touches** (0.02 mm, `SETTLED_MM`): a tenth of a millimetre all along
  an edge drew the same dark line round every piece, the first thing three viewers named. Everything that lifts asks `held()`, which comes
  from the glue map: free is how far it is to glue that holds. A gap between two strokes of a glue stick is held from both sides and stays down; at
  the outline it may come up, along some of it, and no two pieces alike.
- Loose edges and corners stand where Standard has them too: the lift field of the piece (`build/rasterize.ts`, `build/cornerLift.ts`), so the
  setting Lifted edges works at any skill. `lifted()` takes away the faint lift it has everywhere. In a style that lies flat, Height
  counts in true millimetres here: the edges stand clear by about that, up to 2 to 4 mm.
- Some places come up without being asked. `comesUp()`: about every third piece of a Weekend crafter has one that stands 1 to 3 mm clear, bent up
  from a line across the paper (Daycare many, Master few and low, God-like none, none either with Lifted edges at 0). It is the highest place of
  the same field, so Standard and the photo agree on where. On top of it half of the pieces were pressed down in the middle only: along part of
  their outline they stand a few tenths of a mm up (`SLACK`). How far in that goes follows the broadest part of the piece (`deepOf`): a letter stays down.
- **A bend of its own** (`bend.ts`): about half of the pieces of a real collage are lit evenly; most of the others have one soft fold with a light and a dark
  face, or go up towards one end. So a piece gets one of three shapes or none, decided by its id: a ridge, a flap or a roll. It is laid where the glue
  holds least. A sheet over 85 mm gets strips and wedges along its edges. The faces are planes; thick card bends little, God-like not at all. A bend
  is a kink of the paper (`Lies.kept`), added after `asPaper`, which would iron it out; `layDown` counts it when it lets the piece down, so that it touches.
  The soft swells are weaker on every piece that was not torn (`CALM`, `SOFT`). Card stock bends less than school paper of the same thickness.
  Lifted edges, light pressing and Wrinkles bring bends from any hand. The angles are by eye.
- A piece that crosses the edge of a higher sheet is let down only beside it, so it had a step like a cliff there; the height now runs out over some mm (`runOut`).
  `clearOf` then lifts the corners of a triangle that would cut through what lies below.
- Teeth, points and thin arms are free tips (`tips.ts`): what a disc that fits well into the broad part of a piece cannot reach. The corner of a card, a circle and the
  stroke of a letter are none. A piece is loose or not by its id (`LOOSE`, `LOOSE_LARGE`: 43 and 60 % at Weekend crafter, none at God-like; chosen, not counted). On a loose one some of the tips that are
  thin or over 7 mm long stand up, the longest twice as often and to about 3 mm, and it gets no fold as well. All others stay nearly down: with every tip up a card looked lumpy,
  with none a tree looked printed on it.
- The inside of a fold (`book.ts`, only when `fine`): the board goes on bending for a couple of mm on both sides, and the round is tighter in a card
  that stands open. A wide smooth round mirrored the lamp: a pale line in the shade.
- What a fold leaves for good (`foldMark.ts`): the board is wide and round where it turned over (more so the thicker it is), with a shallow groove and
  low swellings that come and go, and broken fibres, most at the two ends. The crease is scored by hand, up to 2 mm beside the middle and askew, so
  the picture of a page is drawn out to it over the last 12 mm (`onPicture`). An opened card does not lie flat again: it keeps 1.3 to 4.3 degrees
  (`staysOpen`) and rests on one of its halves.
- A window (`holes.ts`) is a real hole here: through the card and every piece below it, with a wall as thick as the paper. The table shows through, or a scrap of
  tissue paper behind it. The live pictures paint it. Tape, glue and films below
  the window in the list are cut too; what is stuck on later spans it. Pieces glued behind the card are seen through it. Like the tissue they lie inside the card's
  thickness, all together no thicker than `STACK` of it, so they look a little less deep than they are.
- A shadow beside an edge needs a gap AND light from one side. Measured on the flowers card: one lamp gives black shadows where the soft studio light, on
  the same shapes, gives hardly any.
- Wet glue leaves shapes, not shading: ridges along the grain (5 mm apart and up to 0.3 mm high in copy paper, a few hundredths in card), short slanting
  puckers and lumps, and two to five long bent folds that follow the outline (`wet.ts`: measured on the letters of a real card, relative to their size).
  The film of glue itself is uneven, more from a clumsy hand. God-like has none of it.
- **Paper gives way as paper does** (`plate.ts`). It hardly stretches, so it makes no dome and no row of even waves: it bends one way at a time, and
  a bend it does not want is gathered into a narrow line between flat faces. A piece over an edge (`layOn`) spans from high spot to high spot and is
  held where the film of glue reached. What `life.ts` asks of it (swells, puckers; not its own bend and its dents) goes through `asPaper`, the slow swells of the card itself
  through `gathered`. Solved as a plate that yields, coarse lattice first; numbers by eye. It settles on its lowest fiftieth, not on the point
  of one tip. Laid with the smooth `drape` of the live scene, two edges 3 mm apart gave two soft ripples in every piece above them. Tape still uses that.
- **Narrow and small pieces** (`rest()` in `plate.ts`, `LONG`, `SHORT`, `SMALL`). A 3 mm strip with one end on another piece stood out at that height for
  its whole length: too narrow for the coarse rounds that bring a sheet down as a whole. Such a piece gets eight times the rounds on its own grid instead.
  Balanced on its own middle a tiny piece still stays up.
- **When a bend stays** is said in one place, `yields.ts`: beyond about 0.8 % stretch at the outside of the bend (an estimate), so sooner in card than in thin
  paper. Its widths and how much is left when it is laid flat are estimates too.
- `kinks.ts`: dents are short crooked lines, steep on one side and long on the other, of very different lengths, most of them where hands
  held the sheet; more in thin paper, none from a perfect hand. A folded corner is a line across it. They are height in the mesh, no longer slopes in the shader. The
  same list gives `Sheet3D.creases`, a small map of where the fibres broke, for the look of the line (`matter/`). The folds that cutting left
  (`CutResult.creases`: paper that slipped in the blades or was bent over at a tip) are such lines too (`cutKinks`). A crumpled card has its own folds
  instead. The panels of a folded card have the slow faces but no dents yet.
- Tape has pinched wrinkles, trapped air and ends that do not lie down, and holds down what it goes over.
- `edges.ts` replaces the smooth wall of a cut by an uneven, bulging one with a burr and loose fibres (three-sided hairs, 5-6 µm thick
  each way). It keeps the rims of both faces exactly and only stands outwards, so nothing gapes. `look.ts` holds the numbers per tool.
- `tear.ts` is the torn edge as a shape. It asks nothing new: the piece's fields already hold both lines of a tear (`cut/tornLine.ts`), and
  Standard draws its pale band from them, so a tear is as wide and on the same side in every mode. Between the lines the sheet has split:
  a small step where the printed skin ends, then a gentle slope of felt: bumps of about 0.15 mm on a mesh of 0.07 mm, and some 150 short
  fibres per mm² lying across it (`edges.ts` `felt`), with a fuzz of finer ones along the rim. Bigger lumps looked like crumbled plaster, a steep
  slope like a bevel. `look.ts` `feltColour` keeps the hue: light takes on the dye at every fibre it meets, and yellow turned orange. Where the
  BACK skin came away the print runs to the outline; that paper is missing from below, so the face stays up and there is air under it
  (taken off the top, stars and letters looked like clay). Heights by eye; the colour of the band is `materials.ts`.
- White glue brushed out on the card is a thin body too, from the same height maps as the beads (`three/scene3d/glue.ts`). Painted, it
  brought hard dark lines along its rim that no lamp in the photo made.
- `film.ts` traces the outline of the painted tape and gives it a side as thick as the tape. The loose fibres painted along the edge are
  taken off first, from the colour and from the gloss: from close by they were flat white teeth. The soft rim of the picture is kept, the traced
  side is evened out, and the face ends exactly where the side stands (`rimOf`, read by `meetClear` in `matter/clear.ts`): each of the three
  alone left a fine regular saw along the straight side.
- `creases.ts` is a crumpled card. The baked creases hold the paper twice: slopes with every fold drawn out sharp (what Standard lights) and
  the height of the simulation's mesh, blunt. Sheets built on that height looked like heavy cloth. The height is now fitted to the slopes
  (least squares, held to the old height beyond 4 mm), the mesh is 0.32 mm fine along the folds only, and pieces that were on the card when it
  was crumpled take the very same folds. Where print broke, the white core shows (`Scene3D.cracks`), as in Standard.
- `facets.ts` then makes those folds the folds of paper. Cloth bends in curves; paper hardly stretches, so it breaks into flat facets with straight
  folds between corner points. The height is simplified to such facets (edges collapsed while they are less than about 0.16 mm off); hard folds
  are sharp, more so near a corner point, soft ones stay bends, and a third of what the facets left out comes back as slow waves. Where folds meet the
  sheet is pinched to a point with one to three short arms (`pinches`, seeded, not simulated); they never change how high the sheet stands over
  more than 3.5 mm, and paper that comes down to the table lies on it. The folds arrive straight already (`crumple/lines.ts straightened`), so cracks in the print lie on them as they are (`CreaseMap.bits`).
  All these sizes are for card and shrink in thinner paper (`fineOf`: tissue half), as the ball itself has more and finer folds there (`crumple/story.ts` `stepFor`).
  Folds in white look softer than real ones, but are not wider: light changes to dark over 0.64 mm (middle value; half of them 0.53 to 0.92), on
  a photo of real white paper over 1.12 (0.67 to 1.73), both brought to the same sharpness. So they stay as they are.
- `onGlue.ts`: a bead is laid with a flat top and then drawn up into a dome (`matter/bead.ts`). Poured glitter was drowned in it: films now ride up on
  the dome, and paper and craft things press it flat under them.
- Clear film gets no side (it was a dark line), and the cloth threads painted at the torn ends of duct tape go whole: their thick bits stayed as loose crumbs.
- **The rim of a burnt hole** (`shape/charred.ts`). One question decides, how far a spot is from what the fire took (`SheetMaterial.charred`, from the
  same outline the hole is cut by): the face is char up to about half a mm from it, then brown; the cut side within 0.5 mm of it is char, so a
  heart keeps its own pale sides; loose fibres within 1.2 mm are singed off. On a folded card the marks lie on the very face of the panel
  (`standing.ts` `marksOn`), which near the fold is drawn along by up to 2 mm: only placed, they left a white line on the hole's side towards the fold.
  The paper gets thin there: 25 % of the sheet at the very rim, whole 1 mm further in, smoothstep between, both faces coming in alike
  (`RIM_SHARE`, `THINS_MM`; the share is chosen, not measured). Char only darkens what was painted: laid over a black scorch it was a paler line.
- **No two burnt holes alike** (`burn/rag.ts`, `burn/sim.ts`, `burn/look.ts`). Most of the unevenness is in the long waves (12 to 40 mm) and between holes: some nearly
  round, some lobed, a notch now and then, the char wide on one side and thin on the other. The fine teeth (0.1 to 0.8 mm) come from one tile that every view reads, and are
  written into the burn map (`BurnMap.edge`), so the hole is the same in Standard, 3D paper and photo. Measured on 24 holes against 8 real ones, % of the size
  of the hole, mean (spread): 2-4 waves round it 5.9 (3.4), real 5.3 (3.4); 5-12 waves 2.5 (0.8), real 2.4 (1.3); 13-40 waves 0.9 (0.3), real 0.8 (0.2).
- **Maps saved by 1.0.0** have no `edge`: 1.0.0 drew the teeth over a plain edge. They get them when they are read (`withTeeth` in `model/burn.ts`), the file stays as it is.
  The teeth are mirrored about the middle of the map, since the two faces of a leaf have mirrored maps and must keep one hole.
- **The rim curls** (`three/scene3d/burntSheet.ts`): the last few mm bend up or down by turns round the hole, more where the char is wide; on a table never down into it, and
  flat where something is glued on. A shape in photos and in 3D paper of a flat card, light and shade in Standard. Pages of a folded card in 3D paper, and
  burnt pieces, do not bend. Not made: cracks, hanging flaps, an ash line, and a burnt card edge that leaves its straight line.
- **The paper under the marks** (`FACE_MM`) is char itself for the last 0.5 mm, as far as the cut side (at 0.3 a triangle here and there at the rim stayed white: the outline follows the fire map only roughly). The marks' film lies 0.02 mm above it (`GAP_MM`): seen at a slant, past the
  film's edge, a sliver of white paper was a thin grey line round the hole.
- **Marks on a white card** (`offWhite`). The painter (`three/render/flat.ts`) makes the marks opaque where the card is lighter than 98 %: all of a
  burnt white card was under a coat of plain white, without its paper. In a photo the card's colour is taken out of that picture again. And the
  marks go on to the very edge of the card (`toEdges`): they ended half a mm short of it, in spots.
- **Marks at the card's own edge** (`overSide`, `unmarked`). `toEdges` also has to know a picture that was cut close round its marks (every flat card's):
  only the sides near the edge are carried on. The marks go over the cut side too, in the tone of the face beside them, and no loose fibre stands out where
  the paper is marked. Without these three a row of white dots stood along the edge where the brown ran over it.
- **A hole burnt in from the edge of a folded card** (`burntRings` in `three/scene3d/build.ts`, `SLIVER_MM`). The traced hole closes up to 0.4 mm inside the edge, so
  a strip as thin as a hair was left across the gap. A hole nearer than 0.5 mm to the edge now takes the edge; 3D paper has the same outline.
- **An edge that was burnt** (card or piece cut with the "burned" edge; `firedBy`, `edgeFire` in `three/scene3d/build.ts`). For a photo it is the rim of a burn like any
  other: the same distance, char, thin rim and burnt side as round a hole, no recipe of its own. No picture has these marks, so the photo makes them
  (`edgeMarks`), lying on the paper under everything else: the brown of every burn in the program (`burn/look.ts`) times the paper's own colour at that spot,
  2 to 7 mm in as Standard has it. All edges of a folded card but its fold. Its outline is still the one every view has: a plain rectangle stays straight.
- **Marks are mixed in light** (`filmFor`). A film holds the light it gives, encoded, and the share it covers. Taken apart in the sRGB numbers instead, tan
  (0.80, 0.55, 0.29) was seen as (0.74, 0.62, 0.57): scorch on white card looked grey and a little purple.
- Thread and yarn have light and grooves painted in; traced light darkened them a second time. `craft.ts` `evened` takes most of the painted shade back,
  and their sides are whole (the soft rim of the picture, drawn down the sides, was a comb of white lines).
- In a photo yarn is no picture any more (`yarn.ts`): plies wound round each other, each with strands that turn the other way, a nap of short fibres along them,
  and hairs on all sides that rest on the card. It lies along the line the other views draw (`yarnLines` in `craftbox/sprites.ts`), but no bend is tighter than
  about its own width: short kinks go, wide bends stay. Measured in real photos (references 07, 11, 12, 18): about 3.4 mm thick (the sheet taken for US letter),
  dull, ridges about 0.8 of that apart at some 30 degrees to it, in some wools hardly there, and from where one looks at a card no single hair is seen.
  Wool is no rope: six loose plies whose twist drifts and which swell and thin out. Cord is three hard, even plies, ridges 0.6 of its width apart.
  How much the twist drifts, how many hairs, and how deep the grooves are, is by eye.
- Each ply carries a picture of fibres made in code (`yarnFibres`), wound along with its strands; the colour is divided by its mean, so the yarn keeps its own.
  Without it the plies looked like modelling clay. Where yarn is cut the plies are closed. Burnt yarn stays the old picture: only that knows what the fire took.
- White glue squeezed out beside it (`squeezed.ts`): a long, flat bead on one side, 5 to 16 mm as on the real letter K, only from a hand below about Weekend
  crafter, where Standard paints its dabs. Its foot meets the paper at some 20 to 25 degrees, which is a guess, not a measurement. It is pressed flat under the
  plies themselves: under the yarn's old relief, which is wider, a crushed strip of it stayed in sight.
- The burr's inner flank looks back over the face. Its normals must follow the winding, not "outwards": faces are one-sided, so a wrong
  one is a hole, seen as broken white lines along the cut.
- `scripts/raytrace-shape.mjs` shoots close-ups in either quality under a low lamp.

Graphics memory while a photo is taken (every buffer and texture of the tracer together, highest at once), normal quality (2250 x 3000 dots),
27 Dec 2026, RTX 3080:

| Card | Triangles | Memory |
|---|---|---|
| Blank white card | 129,000 | 984 MB |
| Demo card (7 layers) | 534,000 | 1034 MB |
| One of every kind: glue, glitter, wool, marks | 732,000 | 1056 MB |

A very best photo of the demo card (6000 x 8000 dots, in parts) takes 981 MB, of the white card 803 MB. The walks made ahead are 1 to 2 MB of it.
There is no fixed limit for photos; the 512 MB in docs/REQUIREMENTS.md are for the ordinary view.

Older numbers, photos of 1400 x 1050 on a shared machine (search tree: the worker's own time). They are lower because the picture is smaller, and
the program has changed since:

| Card | Triangles | Memory | Search tree |
|---|---|---|---|
| Demo card (7 layers) | 441,000 (live 35,000) | 630 MB | 2.1-2.8 s |
| Birthday example (13 layers) | 576,000 | 650 MB | 2.0 s |
| Demo card, everything torn | 1,535,000, more than half of it loose fibres | 773 MB | 4.9-14.6 s |
| Demo card three times over, a third torn, wet glue (21 layers) | 2,087,000 | 853 MB | 12-14 s |

The search tree is built by a worker (`photo/heavy.ts`): the page goes on meanwhile. Where two times are given, the longer ones were taken
with the processor almost fully taken by other programs; they have not been repeated on a quiet machine.

## Taking a photo (`raytrace/photo/`)

**View > Take a photo…**, or the button under *Send to someone*, *Post online* and *Just the picture* in Save or send. It is a second quality of the same tracer:
`traceWgsl('photo')`. What only a photo needs is not in the live shader at all, and none of it is loaded before the window opens.

- **Light** (`light.ts`). The lamps of the Light tab keep their side, colour and strength, and become things in a room: a window with
  panes, a round shade, a flame. A lamp set very high comes down a little, a window much more: it shines along the table at about
  26 degrees (`windowHeight`), or a white card would show neither its bow nor its surface. How much darker the far side is stands in one
  number, `FALL_OFF` (0.38 = 38 % less light over 150 mm at the most; `FALL_OFF_OTHER`, 0.55, for lamps and flames); the distance follows from it. The bend of the card comes on top: together at most what this photo may have (`places/limit.ts` `mostDarker`: "as uneven as real photos are"; 25 % holds everywhere else).
  **How even is real light?** In 33 real photos of a card or sheet that lies (37 measured, 5 left out for a flash or somebody's shadow), the darker side against the lighter one, 10 / 50 / 90 % of them: by day 4 / 11 / 28 %, by lamp
  5 / 20 / 43 %; corner to corner 9 / 22 / 48 and 10 / 37 / 62. The numbers were 0.24 and 0.15 before, and ours came to 9 to 12 by day and 8 by lamp: too even.
  **The limit is kept photo by photo** (`places/limit.ts` `within`): it works out how much darker the darkest ninth of the card (a side or a corner) will be than the lightest in the finished picture, with
  the bend of the card, its colour, the second lamp, the exposure and the corners of the lens. If that is past the limit of this photo the main lamp goes further away, just as far as it takes, with the same light in the middle and
  looking as large from there: shadows keep their place and their edge. Of a card that stands each page the lamp falls on is looked at by itself (`darkerPages`). The limit is one throw for each shot (`mostDarker`), from the darkest place of the sheet in real photos: by lamp 10 / 23 / 38 / 57 / 64 % (one in ten, a quarter, half, three quarters, nine in ten), never under 18;
  by day 30 to 55. Before it was 30 % for all, and as nearly every lamp of ours went past that by itself, nearly every photo by lamp came out at the limit: all alike. Real ones differ, and that is what was missing. A shadow that comes on top keeps 10 % of it. A white sheet at the middle of the card
  gets exactly what the Light tab says, so light falls off to one side by itself. The room (the same picture the mirrors see, without
  the lamps) gives an eighth of the light. By day the window is a little warm and the room a little cool (`WINDOW_TINT`, `ROOM_TINT`). It is drawn from by an alias table and weighed against the scattered rays, so there are no fireflies.
  **White paper by lamp** (`standingWhite.ts` `aimByLamp`). The camera takes the whole colour of the lamp away and leaves white paper a little warm: red/green 1.03 and blue/green 0.88 under a
  lamp shade, 1.05 and 0.80 by a flame (with less red it looked green). In real photos of white paper by lamp that look white it is 1.00 to 1.08 and 0.82 to 0.91. Before, 30 % of the lamp's colour stayed on top of what the
  camera missed, and white paper came out at 1.24 to 1.44 and 0.60 to 0.68: beige, and outside the owner's limits (0.94 to 1.08, 0.70 to 1.05), which were only checked on what the camera missed.
  **By the colour, not the name** (`casual.ts` `warmLit`): a window that was given the colour of a lamp (3500 K and lower; 4000 K and up are still daylight) is balanced in this way too. Balanced as daylight, the camera
  took away the lamp's colour and left the blue that its own balance had given the room: white paper came out at blue/green 0.97 to 1.05, bluish; a real photo by such a light has 0.88. Now 0.72 to 0.90.
  Without a shot number (`take: null`) the 30 % are still there. And in the evening it does not make
  the card as bright as by day (`EVENING`, 0.42 to 0.5 stops less with a lamp, candles or a fire as the main light; a dark card loses a third of that,
  or dark letters on it would be lost). The card's own Exposure comes on top (`exposureOf`); before, a photo ignored it.
- **Shadows by lamp** (`light.ts` `LOOKS`). They were narrow, flat and had an edge as sharp as a knife. Measured with the letters of one card before anything was changed: without the noise filter
  (500 samples) the shadow is as wide and as deep, so it is not the filter; more light from the room (4 to 20 %) makes it paler, not wider; the curve does not touch its width. It was the lamp: the
  fall-off of the light put it 4 to 9 m away then, where it was a point (1.1 degrees; a real shade beside a card is some 10), and it hung at 36 to 42 degrees in every shot. Now it is as large as it
  looks from the card (half as wide as 0.1 to 0.2 of the way to it) and shines from 23 to 26 degrees (24 to 34 until 26 Dec: beside lifted pieces shadows were 0.9 mm wide in the middle, real ones 2.1), and the room gives a
  little more in the hardest shots. That widens them by a tenth to a fifth, not to the real 2.1 mm: a lamp at 14 to 20 degrees gave about two fifths, but the test `lampSize.test.ts` holds the lamp above 22 degrees.
- **Light from shot to shot** (`casual.ts` `lightOf`, `ShotLight` in `light.ts`). A card's first shot is a window with its room (`hard` 0.35 to 0.6, 20 to 28 % of the light from the room, as low as before: about 80 % of the
  relief that a bare lamp gave on white card). The others get 10 to 50 % from the room by day, 21 % in the middle and less where the light is hard (`ROOM_LEAST`, `roomOf`); by lamp
  it may be less. Measured in 16 real photos of paper (and two tables) in clear direct light with a hard shadow, spots set by hand, light in the shadow against light beside it in the
  finished picture: 3.7 to 42 %, half of them 5.6 to 17.5, 10 in the middle. Shots 0 to 5 of a card of coloured paper had 2.8 to 9.3, 4.4 in the middle. About half of the others are
  `hard`: the main light is smaller and lower. In every shot the studio's three lamps overhead and the room give less than the Light tab says, in a hard one
  hardly anything, and the main light gives what they lose, so white paper stays as light. Reason, measured beside a real card of coloured paper: 40 % of
  the edges there are darker than half. The same card, glued as the program glues it, had 6 % under the studio light; without the lamps overhead
  27 %; without the second lamp still only 7 %. The room is next: with almost none of it the darkest place by a window goes from 21 to 4 of 255 (in 243
  photographers' pictures the darkest thousandth is at 8, half of them between 2 and 21). A sheet larger than `LARGE` (60 cm) from corner to corner
  loses less per mm; up to there `places/limit.ts` sees to `MOST_DARKER`. Looking into a card that stands, the lamp is mostly to one side of the middle of the fold (`into`), so that one page lies in more shade than the other. **Room light** in the Light tab moves the room's share of every shot (`withRoomLight`): nothing happens at the number the card's style starts with, further right
  shadows get lighter, further left deeper, and the ready lights go by their own number.
  To compare with a real photo, call `take` without a shot number: that is the light of the first shot, with the camera where one asks (`take: { n, words: [], still: true }` for
  another one). `take: null` gives the lamps just as the Light tab has them, with three soft ones overhead: nobody sees that light in the program, no bend of the paper shows in it, and it
  is only there to check that nothing else changed.
  `light: { second: 0 }` beside a shot number turns the second lamp off. **Measure shadows only in real shots, on a card as the program glues it**: pieces lifted by hand
  and light without a shot number gave numbers three to four times too good.
- **The darkest places** (`black.ts`). In 108 photos of cards and paper the darkest thousandth, hundredth and twentieth of the picture are at 9, 18 and 36 of
  255. But most of those have something black in them (print, a pen, a dark table). In 22 where nothing is black and the darkest place is a shadow at the paper it is at 37, half of them
  between 27 and 50; a white card of ours is at 41, so nothing is missing there. After a shot is traced, `blackOf()` looks for its
  darkest places and takes part of that away, only below middle grey (`PIVOT`), so white and mid tones stay to a tenth of a step. A black card keeps its paper.
- **The dark end of the curve** (`photo/wgsl.ts` `straight`). Below middle grey a shot goes down more gently than it did (and than `take: null` still does): with the steep end, black paper came
  out at 0.010 of white where a real one has 0.019, and a shadow that keeps a tenth of the light kept a twentieth. White moves by less than a tenth of a step in the curve itself. The copy of the curve
  in `places/shade.ts`, by which the second lamp and the shadows from outside are judged, is the old one on purpose: it is the stricter of the two by about 0.3 % on white paper.
- **Noise in the darks.** The sensor's grain is calmer where the picture is nearly black (`CALM`): beside 60 real photos it was twice too strong there, and right from middle grey up. And the noise
  filter follows a page that is bent and seen from the side (`SLOPE_WGSL`): a neighbour had to be as high to 0.05 mm, which there not even the next dot is, so the back of a card that stands kept all its specks.
- **Shine.** Light above white paper was cut off at 1.7 times paper, and in strong colours at once. It now goes on (`roll`, `PAST`), and the last few steps up to white are laid out stop by stop
  (`high`): silver foil went from 8.3 to 4.0 % flat white, the red in gold from 14 to 10 % by a window. White paper is below `HIGH` and is the same to the dot. Glints of glitter still go white, as they do in photos.
- **Yellow and orange** (`WARM`). Real photos show them brighter than ours did, so the photo's camera lifts strong warm colours a little more. It goes by the colour (much red, hardly any blue), so white, grey, red,
  green and blue do not move.
- **Camera** (`camera.ts`). Four ready angles. The distance follows from the card, and the camera stands on the side the light comes
  from, so that it falls across the card (against a low window the table glares and colours go pale). `bright` is the exposure: the
  brightest part of a white card is about 245 of 255 and nothing is clipped, as a phone does it with a white subject. The shoulder of the
  curve begins late, or glue and the surface of the paper would drown in the white. The lens opening follows from how much blur the furthest corner may have (0.03 % of the picture on the first angle: about a pixel, so the grain of the table is sharp in front as well).
  *Only the card* is straight down, cropped to the edges, without blur. The curve adds contrast round the middle and rolls off to white.
- **Table** (`table.ts`, `wood.ts`). The program's own surfaces with relief and shine. Wood keeps its boards, joints and tones, and
  gets the grain of a sawn log: year rings as tilted cylinders, crowded with open vessels where each year begins, pale flecks across the
  grain where the saw ran along the pith rays, boards of different trees, a satin varnish that fills the vessels only partly. A vessel has
  its real size, 0.05 to 0.2 mm across, one or two pixels of a photo. So the table is painted in tiles (`tiles`), each 1.6 times as fine as the
  picture shows it there, coarse where no camera looks; before, one square was half as fine as the picture in front and the grain looked brushed on.
  The varnish is dull enough (roughness about 0.43) that the window's light on the far side of the table leaves the wood to be seen.
- **A used table** (`wear.ts`; the owner chose "used"). Scratches that waver, press now more and now less and skip; one to four dents, without a rim,
  longer along the grain; splinters gone from the edges of the boards, no two alike; joints rubbed pale; on four tables of ten the ring of a cup,
  always behind the card. The mat has old cuts along its lines, ink that is a little rubbed, some lint. All of it follows from the card's id (`wearOf`),
  so a card always lies on the same table. Nothing lies under or within 14 mm of the card, and scratches fade out towards it. `LIVED_IN` turns it off, for comparing.
- **A dark wooden table** (`photo/places/varnish.ts`; its boards and stain: `render/shaders/darkWood.ts`, which the other views share). Boards of
  different widths, glued without a gap: a joint shows here and there, so no seam repeats. Stain in long clouds, torn fibres in some places. Its
  varnish makes it look real: a broad soft shine that takes the colour out of the wood and shows nicks and hair scratches; pale dust. Tilt and
  roughness are stored in 8 bits, so both get a fine dither, or the shine has contours like a map. The noise filter divides by the colour of
  the wood; for white shine on nearly black wood that gave stripes of pink and cyan, so a scene with such a table uses a second version of
  the filter (`denoiseWgsl(quality, true)`). Every other scene keeps the first one. Open pores and single fibres (`pore`, as in the oak) are
  drawn up to 0.4 mm to a texel: they are what is sharp about this wood; without them it looks out of focus beside the card.
- **The oak from close by** (`wood.ts`, `NEAR`). Below about 0.1 mm of table to a pixel the streaks give way to what they are made of: pores in rows
  where a year begins, each a chain of cells, brown with a pale lip (nearly black and wider until 26 Dec, which read as holes); a thin line where a year ends; small pale flecks; calm wood between. From
  further off the table looks as it did, but it is not identical: in three photos on oak (480 x 640) 4 to 10 pixels differ by one step of 255 from
  those before this was added. Nobody sees it; it is known and accepted. The old version gives 0 against itself, so it is not noise of the
  comparison. Likely cause, not proven: the driver rounds a longer shader differently. Mat, felt and "nothing" are identical.
- **Grey studio paper** (`photo/places/greyPaper.ts`). Pulp, long waves from the roll, a few half-moons where fingers bent it, rubbed places, dust; each
  card has its own grey. Behind a card that stands it goes up in a curve (`photo/places/behind.ts`). "Nothing (just the card)" is as it was.
- **A wall behind a card that stands** (`photo/places/behind.ts`; a switch in the photo window, off by itself). A painted wall 13 to 45 cm behind it,
  with a gap where the table ends. It is really there: the shadow of the card falls on it. Lamps that would stand in it or behind it go round the card
  to its front and give as much as before; if the main light shines from behind, there is no wall. In about half of the cards a strip of
  painted wood runs along its foot. What stands upright has axes of its own (`leaf`, as the pages of a card that stands): the noise filter
  tells an edge by a step in height, and would smooth a wall row by row, like brushed metal.
- **The slit under a card that stands** (`shape/standing.ts`, `SLIT`). Each half touches the table at the fold and near its outer corner, and is up
  to a mm above it in between: one looks into the dark under the card. On a dead straight edge it seemed to float. Only the lowest 12 mm move.
- **Cutting mat** (`mat.ts`, `matLook.ts`). *Cutting mat* is the mat of the straight-down view: `workSurface.ts` says how large it is, where the
  card lies on it and which colours it has in this look, and the print is the text of `shaders/desk.ts` itself (`MAT_PRINT_FUNCS`, `MAT_INK`),
  so lines and digits are where one sees them while working. It is a body: 3 mm thick, rounded corners and edge, on the oak, which lies turned
  under it as `tablePlacement` says. A photo adds the fine grain of moulded plastic (0.2-0.5 mm, 3 to 5 % light and dark, as measured on a real
  mat), a dull shine, and ink that is thin in the pits.
- **The job** (`job.ts`) lives outside the window, on an engine of its own (`session.ts`) with a copy of the card. The window can be
  closed; the photo goes on. *Stop and keep it* ends it early, *Cancel* drops it. If the graphics card fails, the last picture is kept.
- **Nothing stands still while it gets ready.** The frame shows the card at once, as the program draws it but seen from the camera
  (`sketch.ts`). The search tree, the fibre mats and the paper's textures are made by workers (`heavy.ts`, same bytes as on the page; the
  page does it itself where no worker starts). Sheets are built in steps (`buildSteps`, `fromScene3DSteps`), films and textures go one by
  one, with a pause every 16 ms (`breathe`; what is in hand is finished first, so a step should stay under 30; a frame is waited
  for only when none was drawn for a while). The sheets of the scene are laid by workers and the page together (`shape/sceneBeside.ts`): a worker gets
  the piece, its layer and the heights under it as plain data and lays it with the same builder (`three/scene3d/apart.ts`, `layApart`); which
  sheets may be laid at the same time says `three/scene3d/abreast.ts`. The edge of a card with a shape goes along
  (`rim.ts`, `packRim`), and so do the creases under the piece on a crumpled card, if it has 40 layers or more (`crumple/heights.ts`, `part`); the page
  lays the sheets of a crumpled card that is wet, pinched or poked as well. Each worker has a memory of its own, some 120 MB: so the idle workers that
  made the pieces are sent home first (`build/worker/pool.ts`, `goHome`), and a computer that says it has 4 GB or less gets one (`util/littleMemory.ts`). What the tracer needs of each
  sheet (`shape/sheetWork.ts`: its face, its cut side, what fire did to it) is made by workers and the page together, whoever is free, longest first
  (`shape/sheetsBeside.ts`, `shape/crew.ts`); the scene is the same to the last bit whoever made what. Before a picture is read back from the graphics card, `painted` waits until it is finished, and
  all films are read into one buffer: both used to stop the page for a second and more (waiting, and collecting garbage). To see what stops
  the page, sample it while a timer looks for gaps. The shader compiles meanwhile; the first time ever that is most of the wait, later the browser
  has it. A search for a hit is copied into every place of the shader that calls `traceRay`: do not add one lightly. The same goes for any
  function called several times side by side; a loop with one call builds faster and gives the same picture.
- **The shader holds only what the card needs** (`needs.ts`). Glue and tape, crepe, drawing, glitter, foil, glossy coats, printed dots and dull
  glue bodies each stand between marks in the shader's text and are left out if nothing on the card is made of them. Pictures stay the same,
  dot for dot. With all of them the driver took 26 s on a busy computer, with none 9. `needsOfCard` guesses from the project, so that the
  driver starts at once (`ready.ts`); `needsOf` looks at the finished materials, and if the guess was short the shader is built once more
  (`tracerFor`, before a picture is drawn). `setScene` refuses a scene with something its shader does not know: a wrong guess costs time, never
  a part of the picture.
  A new kind of matter with a lot of code of its own gets a mark and a line in both.
- **The phone** (`PHOTO_PRESENT_WGSL`, `device.ts`). A little grain, 1 to 1.5 steps of 255 where it is dark and less on white, as measured in photos
  of paper on tables; faint clouds of colour; the trace of an outline that a phone's sharpening leaves; and strong colours that are full before white is. No blur.
  Each camera has its own: a pocket camera is softer, does not sharpen and has more grain in the colours; the good camera has no full colours. The seed is the card's. Not on small pictures
  (made smaller, a photo loses its grain) and not on *Only the card*.
- The small pictures of all angles share one scene; only the camera moves.
- The same card gives the same bytes: samples are summed in fixed batches.
- Checks: `photo.test.ts`, `needs.test.ts`, `heavy.test.ts`, `scripts/photo-ui.mjs` (the whole way as a first-time user), `scripts/raytrace-photo.mjs` (one picture).

- **Felt, linen, kraft** (`cloth.ts`, `kraft.ts`): the colours of `surface()`, seen from a chair. Felt: nine layers of short curled hairs over soft
  tufts, a few loose light ones on top. Linen: the program's 0.55 mm plain weave with threads that are thick and thin, not quite straight, and slubs;
  where a thread is finer than the picture can show it fades to faint stripes, so nothing shimmers. Kraft: a sheet that lay folded, was crushed once
  and smoothed by hand: folds, fields that lean a degree or two, long fibres, splinters of bark. Unevenness by size (rms of the light, at
  0.4-0.8 / 0.8-1.6 / 1.6-3.2 mm; scale of the photos estimated): felt 4.5 / 4.1 / 3.0 % (red felt in a photo 2.9 / 2.9 / 1.8, a rough green one
  15 / 9.5 / 5.6), linen 8.5 / 2.6 / 1.7 (7.4 / 3.3 / 1.8), kraft 2.3 / 1.8 / 1.3 (1.9 / 1.5 / 1.2). They carry no marks of use of their own.

Not done yet: adaptive sampling, a hidden-tab measurement, remembering the angle in the card.

### Framing it yourself, and the hand that takes it (`photo/framing.ts`, `photo/person/`)

- **Framing** starts from a ready view: round the card, higher or lower, tipped, zoomed, nearer or further, the card moved in the frame. One
  drags the picture (or scrolls, pinches, uses keys or the sliders). `wrongWith` stops the camera before the lens is under the table or in the
  card, before the card leaves the frame and before the picture sees past the end of the table or the wall. While a new picture is traced the last
  one is leant over (`ui/warp.ts`), exact for what is flat at the card's height.
- **Zoom** is the lens alone (0.5 to 5 times, from the same place), as on a phone: buttons on the picture, a slider, wheel, pinch, plus and minus.
  The wheel keeps what is under the pointer where it is. "Camera nearer" is the other thing: the camera itself goes closer. A zoomed picture is
  prepared as sharp as it is shown.
- **The hand with a phone** is a body of our own lofts and slabs in mm (`person/pose.ts`): the phone at the place of the lens, one hand round it,
  an arm that bends to reach. It is in the traced scene, so its shadow and its dim reflection are the tracer's own. It is moved back until none
  of it is in the picture. It is the only choice, with every camera look (the owner, 26 Dec; for a day there were two hands, a pocket camera and
  a whole person).
- **The shadow** is never painted. The lamps are turned round the card and the main one raised or lowered (`person/cast.ts`), always from the
  side the photographer stands on. A shadow is known by its outline, so of all such places the one is taken from which the edge of the phone and
  the finger joints fall in the picture, seen from their broad side, with about the asked share of the card shaded and little of it bare arm.
  The lamp is at least 2.5 m off: from nearer, the shadow of a phone is twice a phone, and only a piece of it finds room on the card.
- **Soft, and never deep** (`softOf`): the main light is parted in two. 70 to 40 % of it comes from a lamp of 0.35 to 2.45 degrees (half), which
  gives the shape; the rest comes from the same side but from all round hand and phone (14 degrees). In the middle of "Softness": 0.93 degrees and
  55 %. Making the one lamp larger instead (3 degrees) gave a dark cloud nobody would take for a hand.
- Where less than 0.4 of the outline can be had (a card that stands) no shape is tried for: a little soft shade is all.
- With nobody and nothing framed the picture is made by the same steps as before.

### With the flash (`photo/flash.ts`)

- The room is worked out as for any photo, with its evening-out and its second light. Then the LED is added: a lamp 4 mm wide beside the lens, with a beam of its own (`RtLight.beam`).
  The place on the card where it is brightest sets the exposure, so the room stays at its share (`roomShare`) there. The lamps and the room's picture are not made weaker for it:
  the exposure is lowered instead, and with it goes all that things mirror (`matter/gleam.ts` is in fixed numbers).
- In the shader the first lamp is still the window or the lamp: what a room looks like in a mirror goes by that. What must go by the strongest light asks `lead()`: folds, glints of
  flakes, threads of glue. Foil does not count the flash for its walls (`matter/mirror.ts`), or it would show a bright room.
- A glossy print mirrors no lamp of a photo (one soft shape is drawn for it), but it does mirror the flash: with a harder coat (`PRINT_BY_FLASH`), and from where it lies (`printBend` turns
  prints towards a window, so that each catches it: not here).
- `leaned()` leans the phone for each shot, on top of `casual.ts`; `aim()` then puts the card back in its place in the picture.
- Fur by the flash (`matter/body.ts`, BY THE FLASH OF A PHONE): a hair that points at the light is lit as if it faced it, and the light gets down past the hairs in its way (`FUR_LETS`, 2 mm on average;
  fluffy balls and cotton wool 0.3 of both, `FUR_BALL`). Tinsel is metal and needs none of it.
- From above `PhotoAngle.own` takes the phone's lens: `aim()` looks how near it comes with that, and zooms a little where that would be nearer than `FLASH.nearest`.
- With the flash off the shader multiplies by 1 and asks the first lamp: the same dots.

### A card that folds (`raytrace/shape/standing.ts`)

A folding card is photographed standing, lying open or shut. The photo window asks "How is the card?" for such a card only. It starts with
what 3D paper shows at that moment, as far open as the card was drawn; from a page view it starts with standing.

- **One description.** Where every spot of every page is comes from 3D paper's book (`ui/pages/card3d/book.ts`; `folded.ts` holds what
  both share: spring, reach, creases, the bend of the board). `Book.fine` makes the round of the fold in steps of 0.04 mm.
- **Made flat, then bent.** Each page is built lying flat, with all that knows "up" as z (edges, glue, wool, tape), and then its points
  are moved. A panel is one board with a page on either side: two faces, one cut edge, no seam; light passes both pages.
- **In the shader** the search for hits stays in the world. At a hit everything is worked out in the page's own frame
  (`photo/wgsl.ts`, A CARD THAT STANDS). A frame is 12 numbers per material (`RtMaterial.leaf`), behind the materials in `scn`. The need
  `leaf` keeps all of it out of the shader for a flat card: its photo is the same to the last byte.
- **Put down.** `putDown` finds the plane the card rests on, so a crease that is a little askew makes the card lean. It stands up to
  0.09 rad more or less open than asked, by the card's id. A test checks that both panels touch the table. The front
  is turned to the lamp, the back page is left in half shade (`FROM_LAMP`).
- **A crumpled card's fold** goes where the creases that cross it push it: at the fold both panels are moved by one and the same way (`pushed`),
  worked out from how high each side's creases stand there. The creases come to 7 mm from it; in 3D paper they fade out over 20.
- **The fold.** Where ink or a coloured face went round it, a thin broken line of bare board shows (`foldLine`).
- **Exposure** follows the front, but the other panel may not burn out (`exposed`).
- **Things on the table** keep clear of where the card really is and of what it hides from the camera (`covered` in `photo/things/index.ts`);
  a sheet that lies there is still its plain box.

#### Doors that stand open
- **How the card was left** (`mech/left.ts`): `MechLayer` writes how far each part stands (`useMech.left`) when it comes to a stop. `asLeft` lays what
  moves in the plane of the card where it was left (a figure pulled up, a wheel turned) and says how far each door is open; a door that is
  off while somebody works behind it hangs there wide open. The angle and the bow of the paper are asked of the same `Player` that moves the card on screen.
- **`shape/doors.ts`**: the card is built without what rides on an open door. Each door is a flat scene of its own, shut; then its meshes are cut
  into strips along the crease (`sliced`) and bent round it (`placeOf`). On a folding card they then go through the place of their page.
- The crease is as round as the paper and tape at it are thick, and a little more: with a tighter one the inside goes through itself and shows specks.
- The outline of an open door is in the picture (`aim`, `more`). The back of a door is the back of its paper (`paperSides.ts`).

#### Pop-up cards
- A pop-up is a folded card that is open, by the angle it was left at (`popup/left.ts`). What stands on it, and the strips that hold it, come from the
  pop-up's own plan (`popup/photo.ts`); `shape/popup.ts` makes each a flat scene of its own and puts it where it goes, a strip bent round its folds.
- The strips are at most a third as wide as their piece and as short as they can be, and stand behind it where the plan is free to choose
  (`popup/solver.ts`), as somebody who makes one hides them. A strip has the colour of the card or its piece all through.
- The wall is turned further from the lamp than the front of a standing card (`WALL_FROM_LAMP`): its pieces then throw their shadows beside themselves.
- Limits: the end of a strip on the front of another piece takes one colour from it, and other ways of putting a pop-up down cannot be chosen.

#### Advent calendars
- `advent/photo.ts` makes the calendar as somebody would with a knife: the card with its numbers on, and a sheet of brown paper with the surprises behind it.
  Doors, numbers and surprises are those of the calendar that is sent (`advent/make.ts`). A quarter of the doors stand open, the first days;
  which ones never depends on today.
- The knife went through everything at once, so the card is made whole and flat and its finished bodies are cut (`shape/leaves.ts`), then the doors are
  bent up as the glued ones are (`shape/calendar.ts`). A shut door stands off by a hair, unless the hand was perfect.
- The photo window asks what lies on the table: the calendar, or the card it was made from.

There is no quick sketch of a standing card or a calendar: the frame shows a spinner until the first small picture.

### Photo quality: paper as a body

Only in photo quality (`RayTracer.create('photo')`), but for old and wrinkled paper: those two are in the live shader as well. All of it is in `raytrace/matter/`.

**Old paper** (`matter/age.ts`, the Ageing of the card and of each piece): the photo never read it, so an old sheet was as new. Now it goes slowly from pale to
brown, further along the edges and some centimetres in from them, with a few damp stains, uneven fibres and specks; blotches of 3 to 15 mm are faint and soft, as on
a letter of 1778 (hard ones, as on paper soaked in tea, read as camouflage). Strengths measured on photos of old kraft and of old sheets; the numbers stand in
the file. Each layer of noise lies turned another way and bent by a slower one: straight on their grid, stains ended in long sides and square corners. The live view
takes the same law and the same stains. White card also turns yellow as a whole (`YELLOW`, set by the hue of real old sheets beside something white); kraft hardly does (`/*AGED*/` in `surface.ts`; a photo ages the bare sheet inside `body.ts` instead).

**Wrinkled paper** (`smoothed.ts`, the Wrinkle of the card and of each piece; live and photo): every sheet is a piece of one large sheet, 300 mm wide, that the
crumpling (`src/crumple`) worked out beforehand; each is cut from another place of it and turned another way. `scripts/smoothed-sheet.mjs` makes its picture
(`smoothed.png`, 1.2 MB, fetched the first time a tracer starts): slopes, and where the print broke. It is light and shade only: the sheet stays flat, and so
do its edge and its shadow. Before, the facets of the 3D paper mode were tried: in a photo they looked like broken glass and repeated.

- **Which matter a body has** is one word, `RtMaterial.matter`, and one small table, `table.ts`. Whoever makes a new body picks a word.
- **Light walks inside the sheet** (`body.ts`). It goes in, is turned at every fibre and comes out beside the point it went in, on the back,
  or through the cut edge. How often it is turned follows from how much light the paper type lets through. How much of each colour is lost
  comes from a table made by the same walk (`walk.ts`), so a sheet keeps the colour the app gives it (test: within 0.02).
- **Fibres are laid one by one** (`fibres.ts`): a coarse mat for construction, watercolour and kraft paper, a fine one for printer paper and
  card. 10 mm tiles, 0.005 mm per texel, two of unlike size over each other. Fibres shade each other and take dye unevenly.
  Under the fine mat lies the same mat once more, coarse and soft (`clumps`): bundles about 0.2 x 0.05 mm, pressed to low ridges. `swell` takes
  out what is broader: 1 mm lumps are true to copy paper in low light, but in a photo from a chair they read as a plastered wall.
  What is finer than about two pixels is averaged away (`matLod`), so a photo from further off has less relief, not noise. They are
  real height, so they show in low light and are quiet from above. Printer paper has 0.8 of the relief of card.
- **Printed dots and toner** (`print.ts`) are Standard's own rule, with its inks and its noise, in the piece's own mm: the same dots, blotches and
  specks lie in the same places in both. The walk gets the bare ink of each dot and spreads the light under them by itself. The noise filter is
  told the colour with that spread worked out by Standard's formula, so it keeps the dots. A screen is only faded to an even tint when its dots
  come near to one a pixel, where they would make moire: before that the rays of a pixel make the mean, as a camera does. The live view keeps its
  simpler dots, now also in the size the user chose.
- **Ink** is passed once going in and once coming out, and follows the height of the fibres.

What the eye decided, against real photos: how flat each paper is pressed, how uneven the dye is, and the shine of a fibre. The last is
0.015 to 0.019, not the 0.04 of cellulose: with 0.04 every deep colour got a grey haze that photos of dyed card do not have.

Getting ready takes 9 to 14 s the first time (compiling the shader is most of it, the fibre mats about 4 s). A sample costs about 1.5 to 3
times a live one.

**Glue and tape** (`clear.ts`, words `glue-dry`, `glue-wet`, `glue-hot`, `tape-clear`, `tape-masking`, `tape-washi`):

- A ray is mirrored by the skin or goes in, bent, and loses colour by the way it has inside. Milk, crepe paper and print in it scatter
  light back, on the way in and on the way out. A glue body says how thick it is (uv.x, mm) and how far its outline is (uv.y, mm).
- Paper that is wetted throws light against the skin from below, and more than half of it comes back down. That is why paper under dried
  glue or well pressed tape is darker and deeper in colour. Tape more than 0.1 mm off the paper has air under it, and stays pale.
- Masking tape has its crepe as real relief (`crepe()`), not as painted light: fine wavy ridges across the strip, everywhere, 2 to 3 mm long,
  that run into each other (reference 07 crepe-roll-texture, compared at the same number of pixels per mm). Single folds on a flat strip looked like brown marks, folds in fixed columns stood in rows. For a photo the app's picture of a tape is painted as if
  the lamp hung straight above; the photo's own light does the rest.
- **The noise filter is told how unevenly dye and ink were taken up** (`dyeSeen`). Before, it took that for noise: printed green kept 65 % of its finest grain at 600 samples, brown 72 %;
  now 86 and 95 % (measured against a separate picture of 3000 samples; dyed, white and torn paper kept 91 to 100 % all along). Without a filter 3000 samples still have twice as much noise as fibre.
- **Very best** (`fine.ts`) is 8000 dots along the long side: four times as many each way as Quick, 0.03 to 0.045 mm of the card for a dot. It was 3000 dots and 1200 samples and looked no different from Good, and the reason was
  the lens: it was made softer with the size of the picture (0.05 mm on the card, whatever the size), and the opening blurred the far end on top. So more dots and more samples only gave a cleaner picture of the same softness.
  Beside real close-ups of paper three things were missing: single crisp fibres (ours were soft lumps and pale worms), crisp edges with a side one can see (ours had a soft dark line), and a surface that is calm from afar and fine from near
  (ours had 1 mm clouds in place of fibres one could not see). Now the lens is 0.45 dots soft, the opening 0.3 times and the phone's outline along edges 0.3 times as strong; `F_FINE` in the shader draws the pale fibres and hairs
  as thin as they are, more of the dye in the fibres and less in clouds, and rough fibres on cut sides. An old digicam keeps its own dots: there Very best is 1200 samples, as before.
  - 48 million dots do not fit in the graphics card at once. First comes the whole picture at a quarter of the size, 200 samples: that is what one looks at, what gives the black point, and what is kept when it is stopped early.
    Then 12 parts of about 2150 x 2150 dots (at most `MOST`), from the middle of the card outwards, each filtered and developed by itself: 80 bytes a dot, 370 MB, less than the whole picture of Good (540). Each part has 72 dots too many all round, as far as the
    filter looks, and every dot has the same random numbers in both parts it is in: no seam (steps at the borders are no larger than anywhere else, 0.5 to 1 of 255). The card gets 150 samples a dot (200 look the same), parts with nothing but table 45 % of that; when the card fills the picture each part gets fewer, and "Only the card" has 6000 dots, so no view takes longer.
  - The window shows a third of the size (`handy`), and "Make it more real" works on that; Save gives all the dots. A click on the finished photo shows it dot for dot (`ui/CloseLook.tsx`).
  - Tried and dropped: 6000 dots through the old lens (nothing), letting very bright light through (`clampL` 20 times: nothing), no filter (300 to 800 samples are nearly clean, but softer to look at than filtered and sharpened).
  - Before that: 3600 dots and 2500 samples, about
  27 minutes, and looked no different. More bounces (40), no limit on bright light, finer meshes, marks painted twice as fine and loose fibres on the faces were tried at 600 samples and changed nothing one sees.
- **Ink-jet print is made of drops** (`matter/drops.ts`, photos only). Cyan, magenta, yellow and black each lie in round drops, 600 places to the inch, in an even but irregular order (blue noise, 1024 x 1024 texels under the print noise in `walkTex`). Dark colours get some black, pale greys are thin black. The share an ink covers is solved so that the mean colour stays: against perfectly even ink the demo's tree and bauble are within 1.5 % per colour. `SAME` in that sum says how often light leaves through the drop it came in through; it was found by comparing means, so measure again if a drop's colour or size changes. Each ink also has weak bands and thin places of its own (`OWN_INK` in `matter/body.ts`): stronger, and dark green looks like moss at arm's length. The grain belongs to the piece: it moves and turns with it, and is the same at every photo size. Laser, newsprint and riso prints keep their own rules (`matter/print.ts`).
- **Dyed construction paper is seen by its dye, hardly by its ridges** (`DYED_FELT`, `DYED_CLUMPS` in `matter/`, `slowCloud`, photos only). It shows half the felt of an undyed sheet, half of that slope is turned a quarter so that a lamp from one side draws no streaks, and the dye has weak clouds of some 5 to 10 mm. Measured beside two real cards at the same scale. White sheets, kraft and card are as they were.
- **The noise filter** treats two colours on one sheet as an edge (`COLOUR_EDGE`). Without it a red line grew along the tree's trunk. In a photo with a number of a shot it fits the paper's surface over
  9 x 9 dots (`WIDE_FIT`), and weighs how light a dot is as it is seen, on the colour of the paper (`eyeOf`): in light alone (seen, divided by the paper's colour) dark red card has next to no green to
  divide by, every small gleam counted as something real, and stayed as a lone bright dot.
  And it fits how light follows the slope of the paper in each neighbourhood (`RELIEF_FIT`), so relief stays and only the rest is smoothed.
  Before, 200 samples kept 1/4 of the fine tooth but 3/5 of the lumps; now both are within 5 % of 1600 samples without a filter.
  What a sample's choice between mirror and see-through weighed is no colour, and is kept out of what the filter puts back (`fair`): the far rim
  of dried glue was a dotted line.
- **Colours**: a neighbouring fibre stops some light, which then takes on the dye twice. The dye is made paler by just that much
  (`STOPPED`), so that dyed and printed paper is as rich as in the live picture.

Glossy photo paper keeps the coating it has in the live picture; the photo's own room gives it a window to mirror.

**What shiny things mirror in a photo** (`gleam.ts`). The room of a photo gives an eighth of the light and is an even haze, 6 to 18 % as bright as a
white card, and the window is forty times brighter than white: foil was black but for the facets that faced the window. So by day there
are more windows, a lit ceiling and a lamp over the table, and only the sharp part of a mirror's reflection sees them (as the sharp room of the live
picture). Paper, shadows and colours do not change. The windows are narrow: a wide one lay over a whole piece of glossy paper as an even veil. In the
evening rooms there is what their own lamps light: the wall behind each, as bright as the lamp makes a card, and the ceiling, with a round pool from a lamp shade.

In a shot the fairy lights are a tree in the room (`TREE` in `light.ts`: 1.8 to 2.6 m off, 0.9 m wide), not one bulb where the rig has them: that bulb threw a second hard shadow. On paper its light is one
soft glow without an edge. Only what mirrors sharply (foil, glossy paper, glue) sees single small bulbs (`glowSeen` in `photo/wgsl.ts`). Both hold the same light in all. The bulbs are not made smaller or brighter than
they are, because one path of light may bring at most 25 times white, and anything above that is lost: tiny bright bulbs took the shine away from glue and glossy paper.

Dried white glue is clear and touches about a third of the paper below. Where all of it
touched, the light that its skin threw back down made white card beige.

Newspaper and magazine paper show the page on their back (`backPage.ts`, drawn into the picture of the piece): the same page as Standard, letter for letter.

A piece without a print is a sheet dyed in its own colour: its clouds, pale specks and its own small difference in shade come from `model/papers.ts`
(`paleness`, `gainOf`, `specksOf`), as in 3D paper. It varies in how light it is, never in hue.

**Hot glue** is hazy, not white. A photo of a real blob some 4 mm high shows two fifths of the contrast of what is below it and only about 0.06 more light, and on wood
it is darker than the wood. So its haze sends most light on, a little aside (`HOT_HAZE`, `HOT_ASIDE`: what lies under it is soft), and little back (`milk` of `glue-hot`):
glue up to 2 mm is clear (`HOT_CLEAR`), a thick middle cloudy. Its shape comes from the glue gun study as it is (`GlueMesh.sim`), with its threads and air bubbles as lists
(`matter/field.ts` draws them). A bubble mirrors at its rim (`glue-air`); smooth, each was a grain of hard points, so it is drawn a little dull, as through haze.
Glue without the study's shape is rounded like a drop (`HOT` in `bead.ts`).
A bead is also a **lens** (`lensLight` in `clear.ts`). For each lamp and each piece of room it is worked out where light that lands on the paper under the glue came in through
the skin, and how tightly it was gathered there. So a drop is bright inside and has a narrow dark line along its outline, on the side away from the lamp. The skin is taken for a
curved patch with the height, slope and bend of the triangle the eye looks through, so uneven normals along an outline show as uneven light. Without this the paper was lit as
if it lay bare, and glue looked like grey foil laid on it. `LENS_ROUND` is light that gets there by other ways, fitted to the darkest place in real beads (0.53 to 0.58 of the
paper beside them). The fibres under clear glue keep 0.6 of their relief (`WET_RELIEF`), and the noise filter knows them. A cut edge that stands in glue gets less light
(`LENS_WALL`). Read off videos of glue on brown, pale and printed paper: docs/research/HOT_GLUE_ON_PAPER.md.
Bare coloured paper is soaked where hot glue ran into it, so its dye shows deeper and warmer (`SOAKED`, on kraft fitted to the same videos); coated paper is not. The glue is
drawn right from its outline, and its shadow begins there at nothing (`HOT_FOOT`): what was not drawn, or hovered a hair over the card, still cast a shadow and left a dark
line round every pool. The waves in its skin are slow ones: waves that bend quicker than the bead itself break a mirrored window into scraps.
A long thread is not clear like the body: drawn thin it cools at once and turns whitish. So it scatters a share of the light whatever its thickness (`THREAD_MILK`, more in
some stretches than in others), lets nearly all through (`THREAD_PASS`) and has a shadow. One light line runs along the side of the lamp (`THREAD_LINE`), wider than a real
lamp would draw it, so that a thread as thin as a hair can be seen from above as well. First fitted to threads of clear glue in a photo (reference 06): 1.8 to 3.2 times as light as
wood, 0.8 times as light as pale tape. Ours were made clearer after that, by eye. Those real threads were not hot glue: no photo shows such close up.

By candlelight and at the fireside a small flame
lights a tall streak on the wall above it (`GLEAM_STREAK` in `gleam.ts`); glossy paper mirrors that, drawn wide since it is never quite even (`gleamWave`).

Light that leaves the paper under clear glue starts from the skin of the glue. It must first get past any sheet that stands in it (`bed` in `body.ts`):
without that the shadow beside an edge broke off where glue covered it, and what was left on bare card looked like stains.

Glitter card is flakes edge to edge, each with its own share of the light in the heap (`cardShare`). With the same for all, it read as felt with dots.
One flake in five is undyed (`BARE_SHARE`): it flashes in the colour of the lamp, so white by day. The owner chose this, between real glitter card (deep,
few sparks) and Standard (bright, many white ones).

- A bead of white glue bulges like a drop (`bead.ts`): a flat clear top would mirror the whole window and look painted white.
- White glue brushed out thin (`glue-smear`, `brushedOut()` in `bead.ts`) is seen by its shine: a smooth film, a low rim where the edge
  dried first, and card below that went slightly wavy and is a few per cent darker. It is not painted darker.
- A dried glue stick (`stick.ts`) is nearly clear. The app paints it as damp glue; in a photo most of that darkening goes, a trace of a veil and
  the crumbs stay, and its sheen is stronger. It is seen on dark or glossy paper, in low light. How strong is an estimate: there was no real photo of it.
- Washi is mostly stained clear paper (`milk` = the share that is stain), so writing below shows through in the colour of the tape.

**Ink** (`dyeAt()` in `body.ts`): each fibre takes a little more or less of it, the tallest tips stay paler, and edges in a print creep
about 0.05 mm along the fibres (`CREEP`, less for toner). The mean colour is kept. Toner has a smooth, slightly glossy skin where it is thick.
Inkjet ink on plain paper makes it a little smoother and glossier where there is much of it, in patches (`INK_SHEEN`, an estimate): that shine moves
with the lamps, unlike a highlight that is part of the picture.
Felt tip (`ink-felt`) is dye in the paper with no skin. Crayon, pencil and paint (`ink-wax`) lie on top: they catch on what stands up.

**Creases** (`crease.ts`): where a sheet was bent too far its fibres let go of each other. `shape/kinks.ts` says where, as a small picture per sheet
(`Sheet3D.creases`: distance to the line, how broken, inside or outside of the bend). There the paper scatters more, by one rule for all three colours
(Kubelka and Munk), so dyed paper gets paler and white hardly changes. Ink, toner, coating and foil crack and show the core. The line is a few tenths of
a mm wide, wanders and comes and goes. Plain paper keeps its faint shine there: without it the line on deep red came out darker, not paler.

**Torn edges** (`tornBand()` in `materials.ts`): the pale band lies where the build says the printed skin ends (`cut/tornLine.ts`), as in
Standard: wide on one side of a tear, nearly gone on the other. No coating there. The live picture still guesses its width.

**Foil** (`foilSlope()`; on cards with `foiledAs` 2 its creases are looked up where they are on the piece, `foilOwn()`): the facet field of the live picture, blurred, for the large turns, and over it folds in three sizes
(`creases()`) that are pinched where they start and run out smoothly. Slow bows, and a clear lacquer that mirrors 4 % white.

**Glitter** (`glitter.ts`): six-sided chips that lie as they fell, each a small mirror. No glint is painted. Glitter card has them all over,
poured glitter (`glitter`) where the app's picture has some, glitter glue (`glue-glitter`) in tinted gel. A chip is the same chip at any size.
Chips in glue lie at every depth and lean up to about 40 degrees. Light is bent going in and coming out; what a steep chip keeps inside goes
from chip to chip and comes out in the colour of the glue (`CHIP_GLOW`, also in a heap of loose glitter).

Not done yet: duct and electrical tape are as in the live picture.

**Things on the table** (`photo/things/`, a switch in the photo window, off unless asked for): real bodies beyond the card and down one side
of it. A used pencil, its shavings, offcuts with the edge a shape of this card left, sometimes a thread; scissors if the card was cut with
them, a glue stick or bottle if glued with one, a crayon if drawn on, a needle if sewn. All made in code, placed from the card's seed,
never on the card and never where their shadow (from the main lamp) reaches it. No new shader code; off gives the same photo byte for
byte. Between the card and the camera lie only small, light things, and a pencil along the edge; a larger tool with no room elsewhere is left
out. Places are chosen for the first picture and kept; a tool of which another choice would show only a sliver, or little but its shadow,
is left out of that picture, and "Only the card" has none. A card that stands or lies open uses its own camera choices.

**A second light in every shot** (`photo/places/second.ts`). Across one plain white sheet in a real photo it gets 8 to 31 % darker and red against
blue changes by 3 to 25 %; under one lamp and an even haze the colour changed by 1 %, which reads as grey paper. So every shot has a second lamp
from one side: warm by day, bluish in the evening (a screen or a window). `shade.ts` works out the light at 35 places of a white card, and
`settle()` picks the lamp's share from it: enough for the colour change this shot is to have (2 to 30 %; 14 to 21 % in a card's first shot), as long
as the darkest place keeps within 24 % (the card's bend comes on top). It is added before `whiteAt()` and `shareOut()` (light.ts), so the camera
takes its colour away in the middle and only the ends differ. Not with a flash, and not without a shot number. `developed()` in `shade.ts` is a copy
of the camera's curve for white in `photo/wgsl.ts`: change both.
A shadow gets only what shines in from elsewhere, so by day it was lit by that orange lamp alone and came out brown: red against blue was 1.4 to 4 times
that of the lit paper (worst under *Snowy day*). In photos of shadows on white paper it is 1.04 to 1.4 by day. So `tintShade()` gives all white lamps
but the main one the colour with which a shadow comes to `SHADE_DAY` or `SHADE_LAMP`, as bright as they were. Lamps with a colour (green, red) keep it. The
In the evening the light of the room is also warmer than its lamps (`WALLS` in `light.ts`), as walls and wood give it back. The
colour change over the sheet then no longer comes from the lamp but from the lens (`lensTint()` in `casual.ts`, `drift` in the present pass): red up and blue
down towards one side and the corners, nothing in the middle. So a shadow shifts together with the paper it lies on.
When the card stands, the main light keeps all of its strength: the front gets little back from the second lamp and would turn grey. The side that faces the second lamp gets at most 15 % of what the front gets, or it would be as bright and orange.

**A soft shadow in half of the shots** (`photo/places/shadow.ts`, chosen by the shot number). Somebody bending over from one side, an upright bar or
a few leaves stand between the main light and the card, as real bodies outside every camera's picture. No edge is narrower than 125 mm, and the
darkest place of the card stays within `DARKEST` (24 % darker in the picture, below the 30 % of `MOST_DARKER`); with the bend and the colour of the card it is made smaller until it keeps the limit (`fits`). The aim is that the darker quarter of
the card is 10 to 18 % darker than the lighter one, as a shadow in one corner is not seen. In such a shot the main light itself falls off less
(`loss` times `SHADED`, 0.85) to leave room for it, and the exposure rises by `gain`, 25 % at most. If nothing fits (a flash, a candle too near) there is none.
The search looks at the lamps only; in the picture the light from the room makes the shadow a little fainter than it says.

**The white of a card that stands** (`photo/standingWhite.ts`, by day). The camera takes away the colour of the light on the pages that are in the picture, not of that on the table: under
*Snowy day* white card was blue in every shot, and by the window in 5 of 100. What has at least half the light of the lightest spot stays within the limits for white (red/green 0.94 to 1.08,
blue/green 0.70 to 1.15); a shot that would come near a limit is brought down smoothly, also of a card that lies.
Each light keeps its own aim (`aimOf`): near neutral by the window, a little cool by snow light, where an orange lamp that is on gives a tenth of what it did. A page in deeper shade keeps the colour of what lights it. With *Look inside* the lamp stands 130 degrees round,
on the viewer's side, and turns 19 degrees at most (`INTO`): behind a page it left the table between them black.

**What the surroundings do to white.** The tracer carries this by itself; nothing is added by hand. A sheet that lies flat looks at the ceiling: it
is the same white on wood and on the green mat, and a flat coloured piece leaves no tint beside it. A sheet that stands does get it, strongest at
its foot: 15 % more red against blue over wood than over a grey table, 2 % more green over the mat. `photo/places/walls.ts` makes the room itself
cooler on the window's side, warmer across from it, with one coloured side; a flat sheet keeps exactly its white. Only for a shot with a number.

Pictures to measure: `scripts/raytrace-places.mjs`.

The scissors (`things/scissors.ts`) are two ground steel blades under a slotted screw and two moulded handles built from one outline each.
They were judged cut out on black among photographs of real ones: the black adult's pair holds up; a child's pair and orange handles are
still picked out, so cards get the black pair.

A flat polished blade mirrors the window all over and reads as white paper, whatever colour the steel is given. So no blade is flat:
each is crowned across, bent along and rolled its own way (in the normals), which leaves the lamp as a streak with an edge and lets the
rest mirror the room; the surface is satin, with fine grinding lines from edge to back and duller smears. Both points come down to the
table. The plastic ends round over the steel. Checked in the picture under six lights: no blade is white all over, though under the snow
and kitchen lights much of a blade is still pale. Still short of a photograph: the steel mirrors smooth bands rather than a room, and
the handles are too clean, with no mould line.

What is left, as named by fresh blind viewers (23 Dec; six renders 7-10 % 'photograph', four real photos 90-98 %): the steel shows
smooth light and dark bands where a room should show, with even grinding and no nicks; the handles have no mould line, dust or wear; the
joint has no depth and the screw no washer. Part of the score is the test itself: the six renders share one card, offcuts and wood.
Measured: under snow light 25 % and under kitchen light 1 % of the steel's pixels are still nearly pure white (>= 245 of 255).
Triangles cost nothing that could be measured: halving every thing's mesh gave the same samples per second (medians 55 to 59, with
single runs swinging four-fold from other use of the GPU). That was measured before the blades' mesh was made finer.

## Making a photo more real (`raytrace/photo/redraw/`, `backend/ai/redraw.py`)

A finished photo can be drawn once more by FLUX.2 klein (the generator that is installed anyway), at up to 1.8 megapixels (1152 x 1536: about 8 s for "A little", 13 s with the example, 5.4 GB of graphics memory at the peak, 7.4 GB while the model loads).

- **A little**: the model gets only the photo with 45 % noise on it. Paper and light become more real, the card stays.
- **More** (94 % noise): the model also sees the photo as its example. More lifelike; small things may change. A third step at 97.5 % noise was tried and taken out: once colour and shape are the exact photo's, it looked like More, with more faults along the edges.
- Words to the model: the table and the light of the card, what is written on it, and that everything stays as it is.
- **Colour from the exact photo, light and texture from the generator** (`compose.ts`): every dot gets the generator's lightness and the exact photo's colour. Of the generator's own colour only the finest grain is let through, at most 3 of 255 (`GRAIN_COLOUR`), so white paper gets no more colour than that. The generator moves edges by some dots; where the exact photo has several colours close together, the colour is taken from the dots near by that are as light and as coloured as the redrawn one. The price: the generator's warmer or cooler light is not kept.
- **Moved back first** (`align.ts`): the generator moves and stretches what it draws, at "Most" by 30 to 60 dots. Stretch by stretch the redrawn picture is pushed back onto the exact one before anything else is done.
- A strongly coloured dot is made at most 14 % lighter or darker than the paper round it was (`COLOURED`), so a green piece stays that green.
- **Outlines** of the card and of every piece: in a narrow band (0.4 % of the long side) the exact dots win (`outlineBand`).
- **Marks** that the generator puts on plain paper are replaced by the exact photo at that spot.
- **Photo pieces** are put back from the exact photo, times one brightness that is carried in from the redrawn surroundings. The masks come from the sheets of the scene, projected with the camera of the shot (`keepMask.ts`).
- **A picture printed on the card** keeps every line of its own: only the slow light and a little grain are taken (`asPrint`).
- **Fine detail** of the exact photo comes back where the two show the same thing at the smaller size.
- **The same card?** `check.ts` compares the two at 600 dots, only on the card and outside photos: a changed spot of 45 dots or more, or a small spot of colour that lost its colour, and it is drawn again (three times in all). Then the window says so.
- All of this runs in a worker (`attempt.ts`), so the window keeps answering; Stop ends the worker.
- The ray tracer lets go of the graphics card before the model is asked.

## If we want a Python tracer as well

**Mitsuba, for developers.** `pip install mitsuba numpy pillow` in a separate environment, never in the app's `backend\.venv`. It
works with the app's Python 3.12. The CPU variant also needs LLVM, which is not on this machine; the graphics card variant needs
an NVIDIA card. Its licence allows shipping.

**Cycles, not recommended.**
- *Licence.* The `bpy` package is GPL-3.0. Shipping it with Gluesday, or shipping our own script that imports it, would put that
  combined work under the GPL: source available, same licence, for everyone who gets it. The public repo makes the source part easy,
  but the licence choice for the combined part would no longer be ours. Calling a Blender the user installed themselves, as a separate
  program with files in and out, is generally treated as separate works. This is a developer's reading, not legal advice.
  For this reason the Cycles test script is not in the repo.
- *Second Python.* `bpy` 5.3.1 needs exactly Python 3.13, and the app uses 3.12. It would need a second interpreter (38 MB) and
  environment (782 MB), its own update path, and a separate process with a 16 s start.
- *Gain.* None that we could see over the browser tracer.

## Recommendation

1. **Keep all three modes.** 3D paper for looking while you edit, **Ray traced for the final picture**, labelled as slower.
2. **Fix the light and the tone curve first** (briefs 1 and 2 in `REALISM_GAPS.md`). That is the largest visible gain left, and it
   reaches every mode. Ray tracing is not a substitute for it.
3. **Use Ray traced to tune 3D paper**, starting with light through tissue and other thin paper.
4. **Do not build a Python route.** Keep the Mitsuba script as a cross-check for developers.

If 3D paper gets light through paper right, the visible gain of Ray traced over it becomes small. It is then still worth keeping as
the yardstick, but not worth much more work.

| Next step | Effort | Why |
|---|---|---|
| Near window and a gentler tone curve | small | flat white card is what gives the picture away most |
| Glue ridges and tape creases as shapes in `scene3d` | medium | helps both 3D modes; team/three has begun with glue |
| Light through thin paper in 3D paper | small to medium | its largest remaining error |
| Finer triangles where paper bends | small | removes the facets |

**Risks**
- WebGPU is needed. Current Edge and Chrome on Windows have it; Firefox, Safari and other graphics cards were not tested. The mode
  says so when it cannot run.
- A slow graphics card has only been guarded against (short slices), not tried.
- The mode extends Standard's `Renderer`, so large changes there can break it. `scripts/raytrace-modes.mjs` is the quick check.
