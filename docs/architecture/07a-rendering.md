## 7. Rendering

### 7.0 Render modes

- **What.** One card, several ways to draw it (View > Renderer, `?renderer=`): `standard` (the compositor below),
  `three` ("3D paper": `three/`, design `docs/THREE_RENDERER.md`) and `raytrace`, which is registered but says it is
  not part of this version.
- **Where.** `engine/renderModes.ts` (registry and the `EngineRenderer` interface), `state/renderMode.ts` (the choice,
  kept per browser), `ui/viewport/renderModeSync.ts`. 3D paper: `three/mode.ts`, `three/scene3d/` (the card as a neutral
  3D scene, no renderer in it), `three/render/` (`ThreeRenderer` extends `Renderer` and replaces only its scene passes),
  `three/material/`.
- **To add a mode.** Add its id to `RenderModeId` and `ORDER`, then `registerRenderMode({ id, label, hint, load })`.
  The loaded module exports `availability(gl)` (with a plain-words reason when it cannot run) and `create(host)`, which
  returns an `EngineRenderer`. `dispose()` frees everything the mode made.
- **Keep.** A mode is loaded on first use (three.js is not in the first bundle) and `renderModes.ts` imports nothing
  heavy. A switch never touches the document, the builds, hit testing, zoom or undo, and the mode is never stored in
  the card. A mode that cannot run leaves the standard one. Every kind of thing on a card must show in every mode.
- **Guard.** `engine/__tests__/renderModes.test.ts`, `renderModeDispose.test.ts`,
  `three/scene3d/__tests__/everyKind.test.ts` (nothing missing in 3D), the tests in `three/render/__tests__`.

### 7.1 Exports, second engines, film and quick card

- **Exports.** `Engine.exportPng(scale, quality, copy)` renders the card, or a throw-away copy of it; the card is never
  changed. `export/choices.ts` (pure) turns "What is it for?" into an `ExportPlan`; `run.ts` renders and encodes it
  (`imageMeta.ts` DPI, `pdf.ts`); `fold.ts`, `paperPlan.ts`, `paperDraw.ts` lay out folded prints, bleed and marks;
  `kit.ts` and `kitDraw.ts` the cut-out kit; `bare.ts` with `shot.ts` leaves a white card's paper bare in print.
- **Second engine.** The engine on screen has only the open page's pieces cut. `export/engineFor.ts` `onEngine(copy,
  fn)` gives the live engine when the copy has the same pieces, else one spare off-screen engine
  (`new Engine({ viewport: false })`), one job at a time, in the user's render mode; `releaseSpare()` frees it. "Save every page" and the History preview (and page thumbnails) make their own the same way
  (`engine/offscreen.ts`: create, follow the render mode, dispose); the film makes its own.
- **Film** (`film/`): the making of the card as stop motion, encoded in the browser. `plan.ts` (pure) reads the undo
  history; `film.ts` photographs the states; `sink.ts`, `mp4.ts`, `webm.ts` write the video; `ui/SendFilm.tsx`.
  **Keep:** the film shows nothing that is no longer on the card's way to the finished one (see the head of `plan.ts`).
  **Guard:** `film/__tests__/film.test.ts`, `app/tests/ui/export-film.mjs`.
- **Singing pet** (`puppet/`, "Your pet sings" in Save or send): a film made from the card, which is not changed. The
  choices are `project.puppet` (versioned, undoable, saved). `ui/PuppetFilm.tsx` is loaded only when chosen; `face.ts`
  guesses eyes and mouth (no model, often wrong, the person drags the points); `barks.ts` and `pitch.ts` find barks in a
  sound file or microphone recording and tune them; `sound.ts` is the computer-made voices; `film.ts` draws the film and
  writes it through `film/sink.ts`. Recordings that come with the program go in `recordings.ts` with their licence and
  credit (`ui/SoundCredits.tsx` shows them in About); the cut pieces are in `app/public/sounds/`, are fetched only when a pet sings, and the computer voice stands in if they cannot be read. **Guard:** `puppet/__tests__/`.
- **Scissors in films** (`sound/scissors.ts`): one real CC0 recording of the blades, cut into short snips and slow closings
  (`app/public/sounds/scissors-*.wav`), with the paper made by the computer on top (`sound/synth.ts`). A snip's time is
  the moment the blades meet. If the pieces cannot be read, the paper alone is heard. **Guard:** `sound/__tests__/scissors.test.ts`.
- **Quick card** (`quick/`, design `docs/MINIMAL_VERSION.md`): occasion, skill, words and photo give a finished card.
  `composeCard.ts` is a pure function (same input, same project to the last seed); `QuickApp.tsx` the screens;
  `entry.ts` which of the two apps opens (`?demo` and `?dialog` links open the full one). **Guard:**
  `quick/__tests__/`, `app/tests/quick/`.
- **Keep, for every export.** Exports never draw the desk, never use a preview build and never change the card. The
  same card exported twice on a GPU can differ by one level in a few values; compare pictures over several takes
  (`app/tests/ui/groupsCanvas.mjs`).
- **Guard.** `export/__tests__/`, `app/tests/ui/export*.mjs`. Guard for the engines: `export/__tests__/engineFor.test.ts`.

### Scene passes

`app/src/render/Renderer.ts` composites the card bottom to top into an accumulation target at card resolution times
the render scale (`app/src/render/contracts.ts` has the details):

- table surface (when the capture shows it), then the background card (paper shader, card edge, card shadow);
- per image / text / shape layer, per piece: glue underlay (`glue/gluePass.ts`: smears, beads, overspray), a
  height-aware soft shadow, the paper piece (paper shading, print model, edges, folds, lift; writes the height
  buffer), a height copy, then the piece overlay (tape corners, glitter-glue beads, hot-glue blobs);
- tape layers and glue-brush layers (`glue/gluePass.ts`);
- craft box layers (`craftbox/`, section 4) and glitter layers (`glitter/render/`);
- the shape of the card's own sheet (below);
- the capture stage (7.3), then `present()`: the desk (it follows the UI theme when the card's own table is not shown),
  the card's drop shadow and the finished image with pan and zoom.

The accumulation target has two attachments: colour (sRGB-encoded, premultiplied, RGBA16F when available; may exceed 1
in highlights) and height (mm above the table, read by shadows). Passes that only colour bind just the colour
attachment (`target.bindDrawBuffers([true, false])`). Paper micro-structure, formation, wear and crumple textures are
baked on the GPU (`render/resources.ts`, `render/imperfections.ts`) instead of being computed per pixel in the piece
shader. While the user drags, the engine renders at a lower resolution (`engine.setInteracting`).

**The sheet at rest** (`app/src/sheet/`, RND-179). A card on a table is not flat. `sheetAtRest` is the one description of how it lies, pure and
seeded by the project id: one bend about the grain (straight across: paper does not stretch), a corner or two that lift, one or two shallow
folds that run in from an edge where a thumb held it, long low ridges, cockle on thin paper, all resting on the table, plus the clouds of the pulp (a tone, at most 1 %). It gives height, slope and tone at any mm. `card.ts` has the numbers per
paper and `cardSheet(project)`, which is null when the card lies dead flat: `handling` 0, a crumpled card (it has its own shape), or
`finish.pressed` (set by `export/shot.ts` when the picture is ink for a printer or a cut-out kit). Skill makes it flatter or more bent,
never quite flat; a scanner lid presses it to a quarter.

`render-sheet` (`render/sheetDraw.ts`) draws it as one quad over the finished card: the light on the bent sheet divided by the light on a
flat one, with the same lamps and room, so everything glued down follows and what stands on foam does not. The map (1 texel per mm) is
baked once per sheet. The shadow on the table and on the desk reads the height of the card's edge at 16 points (`rimOf`, `sheetRim`). The outline draws back by up
to 0.8 mm at the corner that stands highest (`liftedCorner`, `SHEET_CORNER`: in the card's own cut edge with a table in the picture, in the
card composite without one); full Evenness makes it straight again. Pieces that hang over, their heights and their shadows end at the
same outline. Glue, ink, glitter and the marks on the card are cut at the plain rectangle, and what they leave outside the lifted outline is put back (`render/cornerKeep.ts`). `sheetLight` decides how much of the bend's light is seen: none at full Evenness, and otherwise so much of its
steady change from side to side that lamp and bend together stay between 10 and 14 % (a lamp that changes more by itself keeps its own).
3D paper lays its card mesh on the same sheet (`scene3d/build.ts`; `cardSheet().key` is part of every mesh key), and glued paper, tape and glue
follow the bend: each lies as close as on a flat card (`everyKind.test.ts`). Ray traced does the same through `raytrace/shape/life.ts`, with a worn
tip on top. `SceneOptions.flat` leaves the card flat for whoever bends it afterwards: the pop-up (still flat) and the folded card, whose panels
bend by `panelSheet` (long bends only, growing from the fold; the panel underneath half as much, `card3d/book.ts` `bentOf`).

### 7.2 The light rig and the room

**Data.** `project.lighting` holds the main light: direction it comes from (`azimuthDeg`, 0 = from the right, 90 =
from the top; `elevationDeg`), strength, softness and the amount of room light. `lighting.rig` (`SceneRig` in
`app/src/model/types.ts`) adds:

- the main light's kind, colour temperature (Kelvin) and distance;
- up to 3 fill lights (`FillLight`: kind, on / off, 1800 to 10000 K, strength, softness, direction, distance 300 to
  8000 mm or infinitely far; at most one fill casts a real shadow), so at most 4 lights;
- evenness (the flat white card varies by at most 12 % x `unevenness`; the light on the bend of the sheet, 7.1, follows the same setting), the room (`environmentId`, its rotation or
  "follow the main light"), reflection strength, the room's tree lights and their palette, the photographer;
- the Mood: white balance (auto, or a camera Kelvin), the grade (-0.5 frosty .. 0 neutral .. 0.5 "Christmas warm" ..
  1 very warm) and exposure (+-1 stop).

Light kinds: Lamp, Softbox, Window, Sun, Candle, Tree lights, Fireplace. Rooms: Warm evening, Living room, Fireside, Candles,
Daylight window, Snowy day, Kitchen, Studio, Scanner lid, and Plain grey (no room bake). Presets: Warm evening (where
Diorama and Victorian start: nothing of Christmas in the room), Christmas evening, Cosy fireside, Candlelight, Daylight window, Snowy day, Kitchen table, Studio, Scanner lamp. The data is in
`app/src/model/sceneData.ts`; pure helpers (Kelvin and warmth, presets, editing operations, sections, `restyleScene`,
`normalizeRig`) are in `app/src/model/scene.ts`. An unknown preset id falls back to Daylight window.

**GPU.** `computeLight` in `app/src/render/light.ts` turns the project into `LightInfo` (a collapsed single main light
for the glue, present and glint consumers) and `RigGpu` (contract in `render/contracts.ts`): each light a blackbody of
its Kelvin with seeded colour and strength jitter, a finite-distance falloff tempered by the evenness cap, the
photographer's soft shade at the near edge, an ambient SH9 from the room, two shadow slots, and the camera white
balance and exposure folded into the light colours on the CPU. A flat, unshadowed sheet at the card centre shows
exactly its own colour. `shadePaper` in `app/src/render/shaders/rig.ts` is the one paper shading function, shared by
the piece and table programs (loop bound `RIG_N` = 4). The room (`app/src/render/environment.ts`, rooms defined
procedurally in `render/environmentDefs.ts`) is baked into a 256 x 256 hemi-octahedral map with 9 pre-filtered mip
levels with the rig's lights painted in (gloss, foil and glitter reflect it), plus a 64 x 64 bake of the room alone,
read back once per room and projected to SH9 for the ambient. The capture asks the lights for what it needs: a scanner
lamp replaces the room, hand-held captures add the photographer, and an on-camera flash is one more light (it replaces
the dimmest fill when 4 are on). Cards without a rig render with `legacyRig`, an equivalent single lamp.

### 7.3 The capture stage

How the card is "photographed" is `project.finish.capture` (`CaptureSettings`: a mode, a seed for "New variation" and
one block of settings per mode). `app/src/model/capture.ts` has the defaults, presets, normalisation, the white
balance (one control) and what a capture asks of the lights; `app/src/model/captureLayout.ts` has the framing, the
scene / frame / image rects, the surround (table, scanner lid, backdrop), stamps and the export size;
`app/src/model/captureStyles.ts` has each style's capture. The old `finish.mode / vignette / grain / showSurface`
fields are kept as a mirror (`withCapture`); nothing outside the capture model reads them directly (test
`app/src/__tests__/legacyFinishReads.test.ts`).

What this build renders is `SHIPPED_FEATURES` in `app/src/render/capture/caps.ts`: Clean, Digital camera, Phone,
Film (colour, tungsten, black and white, high speed, disposable, instant), Scanner (colour, photocopy), VHS, CRT,
90s computer art, Studio render and Old photo (sepia, cyanotype, tintype). Not shipped: the toy camera and a few
sub-looks named in that file. VHS, CRT and their like are drawn by the card composite (`render/shaders/screenLook.ts`)
over a clean optical scene. A file that asks for something not shipped is drawn with the nearest shipped look
(`renderableCapture`); nothing is rewritten just by looking.

Two chains (`app/src/render/capture/`):

- **Optical** (`CaptureStage.ts`, parameters from `uniforms.ts`, geometry from `plan.ts`): `lin` (half-resolution
  linear colour + circle of confusion, mipmapped), a glow / halation pyramid, then `render-capture` at output resolution
  (depth of field, lens, glow, tone curve from a 1024-texel LUT in `toneLut.ts`, grain from one baked 1024 x 1024 grain
  texture in `grain.ts`, white balance as one linear gain) and the marks pass (`marks.ts`: dust, hairs, toner specks,
  drum streaks; placed in canvas coordinates). A mode or sub-type is a vector of numbers, never new shader code.
- **Native raster** (`NativeStage.ts`, `native.ts`; the 2000s digicam): the scene is drawn at native resolution x
  supersample in horizontal bands, downsampled and given sensor noise (`render-raster`), JPEG-compressed with real
  8 x 8 DCT blocks (`render-video`), then scaled to the output (`render-capture-native`).

**Exports** (`Engine.exportPng`, the Export dialog) are rendered in tiles. Every tile renders an apron and every origin
is aligned to `alignPx` (at least 64), so tiles never seam; the coarse glow levels come from one whole-frame prepass
(long side at most 1024 px) that every tile samples in frame coordinates. The viewport and every export tiling see the
same picture. The date stamp of the film camera comes from a glyph atlas made on the CPU (`glyphs.ts`).

**Save or send** (`ui/dialogs/ExportDialog.tsx`) asks what the file is for; the logic is in `app/src/export/`. `choices.ts`
(pure) turns a choice into an `ExportPlan`: a throw-away copy of the card (`Engine.exportPng(scale, copy)`; the card is
never changed), pixel and millimetre size, DPI. `run.ts` renders and encodes it (`imageMeta.ts` writes the DPI, `pdf.ts`
the PDF). `fold.ts`/`paperPlan.ts` lay out folded cards, bleed and marks (`paperDraw.ts` draws them; a card with pages
supplies its own back and inside, else the inside right takes a typed message); `kit.ts` packs and `kitDraw.ts` draws the
cut-out kit from the built pieces' printed colour and cut outlines. A copy whose pieces the editor has not cut (another
page) is rendered by a second engine (`engineFor.ts`). Printing (File > Print, Ctrl+P) opens the same dialog on "Print at
home"; `ui/menus/printCard.ts` sends the pages to the browser, and `printCard(project)` prints a card with no dialog.

**The card comes alive** (`app/src/alive/`, View > "Card comes alive"): after ten minutes without input (at most once a day,
a week after "Put everything back", never with reduced motion) the lamp goes out and the pieces walk. `door.ts` is its one
timer; `install.ts` holds it back (the paper cat's `blocked()`, plus typing, an open menu, 3D paper, Ray traced, a cat on
the desk) and, while the lamp is out, swallows the key or click that wakes it. `plan.ts` decides where each piece ends up
from its glue, the maker's skill and the tape rule; the card is **not touched** while the show runs (autosave, save and
print see the card as it was) and the change is applied as one undo step only when somebody is back. `stage.ts`,
`rules.ts`, `separate.ts`, `show.ts` and `gl.ts` draw it on a canvas of their own over the desk, loaded on use. It plays
in the Standard look only.

**Envelope** (`app/src/envelope/`, under "Send to someone"): one self-contained web page the receiver tears open. `art.ts`
(app side, loaded on use) makes the envelope from real cards of its own (paper, tape, handwriting at the card's skill)
and the card's finished pictures; `page.ts` puts them into the HTML with a Content-Security-Policy that allows only the
page's own script and style by hash; `player/` is what runs in the receiver's browser (its own small WebGL2 renderer and
the tear). `app/envelopePlugin.ts` bundles `player/` into the `virtual:envelope-player` module (text and hashes), so the
player must import nothing that does not belong in the file. The file may hold pictures only: never project data, file
names or typed text (the name on the envelope is part of its picture).

### 7.4 Render programs, rules and the compile budget

| Program | What | Compiled |
|---|---|---|
| `render-piece` | Paper pieces (the biggest program) | Warm-up, first |
| `render-table` | Table surface and background card | Warm-up |
| `render-desk` | Viewport work surface (mat on a table, lit by the rig's light), the world pass of `present()`; not on the export path | Warm-up, first frame (lane W1); compile gate 0.50 x `render-table`, with `render-present` at most 1.05 x the old combined present (`WORLD_PROGRAMS` in `contracts.ts`) |
| `render-present` | Viewport card composite: the card, its frame edge and the exposed-table fade, premultiplied over the world pass | Warm-up |
| `render-present-view` | The same composite for the view frame (zoom x dpr above 1): `texelFetch` 1:1 at the snapped device origin, bilinear for a draft region (lane W2) | Warm-up |
| `render-capture`, `render-capture-util`, `render-grain-bake` | Optical capture, its helper passes, the grain bake | Warm-up |
| `render-shadow`, `render-height` | Height-aware shadows, height copy | Warm-up |
| `render-paper-bake`, `render-paper2-bake`, `render-wear-bake`, `render-crumple-bake` | Baked paper textures | Warm-up |
| `render-env-bake`, `render-env-filter` | Room bake and pre-filter | Warm-up, last |
| `render-capture-marks`, `render-raster`, `render-video`, `render-capture-native` | Marks pass and the native raster chain | "Idle": after the first frame if the current capture needs them, or when the Render tab is first opened |
| `render-piece-full`, `render-lit`, `render-table-lit`, `render-ink`, `render-peel`, `render-present*-look`, `render-look-export` | The full piece variant, the lit-shade passes, ink, peel marks and the screen looks | See the list at the top of `render/Renderer.ts` |
| `glue-surface-<type>`, `glue-tape-<kind>`, `glue-copy`, `glue-tent-*` | Glue and tape passes (`glue/gluePass.ts`) | Warm-up (the glue pass's own `warmUp`) |

**Warm-up.** `Renderer.warmUp()` hands every program to the driver at once; they compile in parallel on the driver's
threads (`KHR_parallel_shader_compile`), completion is polled and never waited for (without the extension: one per
tick). Until the warm-up ends the engine's status is "warming" and no frame is rendered (a render would force a
blocking compile); after 90 s (`WARM_TIMEOUT_MS` in `engine/Engine.ts`) it renders anyway and redraws once the
warm-up settles. The log gets `[renderer] shaders ready in N ms` with per-program times (`Renderer.warmTimes`). The
Render tab's gallery tiles show "Preparing..." until their idle program is ready (`CAPTURE_CAPS.ready`).

**Rules** (`render/contracts.ts`, requirements NFR-093 to NFR-099):

- All WebGL extensions are enabled in the `GLKit` constructor, before any compile (enabling one later stalls ANGLE).
- Every program writes one colour output; anything needing a second target is a new small program.
- New render features go into new small programs, not into `render-piece`.
- Capture programs: `textureLod` / `texelFetch` only, no non-constant loops, palettes / LUTs / curves are textures,
  `u_seed` is a float, every heavy helper has one call site, no per-mode branches around heavy helpers.
- Avoid big loops and extra program variants: compile cost on ANGLE / D3D11 grows with them.
- Everything random is seeded (`app/src/util/random.ts`), so a card re-renders identically.

**Compile budget.** Cold compile time on ANGLE / D3D11 is the bottleneck on Windows, and `render-piece` is at its cap.
The ledger (NFR-093): `render-piece` at most 1.20x the reference (shared by all additions to the piece shader, which
must be ALU-only, outside loops, with no new samplers), `render-shadow` at most 70 ms, a new small program at most
60 ms, and each capture program below its share of `render-table`'s compile time (`maxCompileVsTable` in
`CAPTURE_PROGRAMS`). Measure the cold compile before and after every shader change. The warm `render-piece` compile
is still about 2.2 s (NFR-090).

**The present is two passes (lane W1).** `Renderer.present()` first draws the world: `render-desk` over the whole
canvas (the mat and table of `workSurfaceFor(canvas, hand, look)`, which the Viewport hands the engine through
`ui/viewport/workSurfaceView.ts`; the view, zoom, pan and dpr; the rig's light as a `DeskLight` from `deskLightFor`,
which is the work light when the Render view is off). Then it composites the card with `render-present` (premultiplied
`ONE, ONE_MINUS_SRC_ALPHA` over the world pass). The card composite is byte-identical to the old one inside the card
and within one LSB on the anti-aliased frame edge; the fixed light, the `deskDim` and the 25 % vignette of the old
present shader are gone. The desk's shadow caster is the frame rectangle (the card rectangle when the render draws
its own table, `showTable`). The pure helpers are `render/deskPass.ts` (surface and light choice, the per-frame
uniforms) and `ui/viewport/panClamp.ts` (the view rectangle keeps overlapping the mat by 64 CSS px per axis, which replaced the older view-centre rule; wheel zoom, drag and
sideways wheel all clamp; Fit and the minimum zoom are unchanged). `renderToPixels` and `Renderer.render` do not touch
the desk: an export contains no desk. `Renderer.debugFlags.presentParts` ('both', 'desk', 'card', 'cardWhite') lets the
identity gate read the two passes apart.

**Design notes.** The desk is not part of the card: it is the room the card lies in, so it is drawn by its own program,
in device pixels from millimetres (zoom changes only `u_pxPerMm`), and is skipped (early-out, vec4(0)) where the card
covers it. The old present shader mixed the desk and the card in one 38 kB program (about 1 s cold compile); the split
costs 0.57 x that in total (`render-desk` 545 ms, `render-present` 14 ms, measured with `tests/zoom/compilebench.mjs`).

**The view frame (lane W2).** Two render paths, chosen in `Engine.frame()` by S = zoom x dpr (`viewScale` in
`render/viewRegion.ts`, exact to 1/4096):

- S <= 1: the whole-frame path, unchanged (`Renderer.render`: the frame at a 1/4-octave scale, mipmapped, two frames in
  the LRU of `render/frameLru.ts`). Gate G1 holds it byte-identical.
- S > 1: `Renderer.renderView` renders only the visible region of the frame, plus a margin, at S exactly, into ONE
  persistent view frame, and `present()` shows it 1:1 with `render-present-view`. The region is rendered by
  `renderRegion`, the same function an export tile uses (`renderToPixels` calls it per tile), with the export's
  arithmetic: tile origins on the 64 px capture grid (`VIEW_ALIGN = alignFor(COARSEST_LEVEL)`), the canvas rect from
  the float frame size, the scene and capture apron, and the whole-frame glare prepass. A view therefore equals an
  export at scale S, cropped (gate G2: max 2 LSB, 0 px over 2 LSB, dpr 1 to 2, S 2 to 8, aligned and +32 px origins).

The pure parts live in `render/viewRegion.ts` (`regionFor`, `viewPlan`, `regionCovers`, `snapOrigin`, `glideScale`,
`acceptsScale`, the GPU-slow filter) and `render/frameLru.ts` (`bucketDims`, `viewFrameDims`, `viewFrameExpired`), with
randomised property tests. The rules:

- The device origin of the picture is snapped to a whole device pixel (`snapOrigin`), so a pan moves the texture by
  whole pixels: no resampling, no crawl (G13). The desk, the card's edge coverage and the overlays keep the true pan
  (the picture is at most half a device pixel from it; the fetch is held inside the frame's last texel).
- Budget: the view frame holds at most 4.5 Mpx (`VIEW_FRAME_MAX_PX`, 4.5 x 2^20 px, 126 MB at 28 B/px), sized in 256 px
  buckets, grown at once, shrunk only after 5 s too big, never allocated per frame. Over budget the pan margin goes
  first (up to 256 px when settled, 128 to 256 px for a draft), then the scale drops (S_eff, magnified bilinearly).
  The 1204 x 889 px gate window needs 2496 x 1856 at dpr 2, which keeps S exact.
- A pan that stays inside the region, with the capture apron, is present-only. Leaving it re-renders the region.
- Zoom glide: while the zoom changes, the region is rendered at S rounded UP to 1/8 octave (`glideScale`), so a stale
  region is at most 1.09 x minified and is reused across small steps; the settle signal (150 ms) re-renders at S. A
  draft over the budget steps its S_eff down on the same 1/8-octave grid (stable from frame to frame, so it is reused)
  and fits the existing frame instead of reallocating it; a shown region is never more than 1.09 x from S unless the
  budget forces it (gate G14).
- Drag: the region stays at S. A GPU fence placed after each frame tells whether the GPU kept up; when it falls behind
  (smoothed share of late frames over 0.5) a drag renders at max(1, S / 2), and below S = 1 at most 0.5 as before.
- Entering the view mode disposes the whole-frame frames; leaving it keeps the view frame 3 s, then disposes it.
- The glare prepass of the view is cached per scene and capture, keyed by `OpticalCapture.glowEpoch`.
- Gate hooks: `engine.readViewRegion()` (the region's pixels and placement) and `renderer.gpuAccounting()` (the bytes
  of all frame targets by kind, the peak, the largest single allocation, the makeFrame count).

Design notes: rendering the export tile in the viewport makes "what you see is what you export" a property of the code
rather than of tuning, and keeps the zoom range open (the cost is the visible pixels, not the card size). One frame,
not a tile cache, because a tile cache must redraw edges on every pan and adds seams; the tile cache stays the
conditional lane W9 for displays above the budget at dpr 2.
