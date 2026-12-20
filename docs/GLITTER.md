# Glitter: design and first slice

Status, 19 Dec: the owner asked "what happened to the glitter? I don't see a way of actually adding glitter". The
design below (revision 2, 18 Dec) is complete but nothing of it is built, because it waited for prerequisites that
are not built either. This file now starts with the first slice: the smallest build on the current code that lets a
person add glitter. The full design follows as Part B and stays the target. Where the slice differs from the design,
this section wins until the L5 wave (section 1.12).

Parts:
- Part A: the first slice (section 1).
- Part B: the design, revision 2 (sections 0 to 16 of the design, unchanged except the amendments in section 2).
- Part C: the build brief rules, revision 2, and the open questions with defaults.

The numbers measured on 19 Dec come from a throw-away Node prototype of the slice simulation (design notes, not in
the repo). It is crude: no wind field, 1 mm hop steps, random cling. Its timings are real for the loop shape; its
shares are not calibrated and are not gates.

---

## 1. The first slice: glitter you can add now

### 1.1 What it delivers

A new tool, key J. The person paints glue (white glue), pours glitter along it or over all of it, and blows. The blow
sends loose glitter towards the top of the screen. Afterwards:
- the glued shapes keep glitter;
- some flakes stay elsewhere (strays, small drifts at the lower levels);
- some flakes catch on the edges of pieces below (seams);
- the rest leaves the card at the top edge and is counted and dropped (no desk in the slice).

It saves, reopens, exports, undoes and redoes with identical output, and it follows the skill ladder.

### 1.2 Prerequisites: required, stubbed, done simply

| Prerequisite in the design | Slice decision | Why |
|---|---|---|
| Workers for the simulation | **Not used.** The sim is a pure module (typed arrays in, typed arrays out, no DOM), run on the main thread in slices of at most 8 ms with a counter-based RNG, so slicing never changes the result. Worker-ready for the L5 wave. | Measured in the prototype: a pour of 153,000 flakes (lettering, 10 mm stream) 15-24 ms; a pour of 777,000 (whole A6 card, Amount 2) 46-54 ms; the blow of 153,000 flakes 51-85 ms; of 777,000 flakes 311-532 ms. All of that is under the gates in 1.9 even before slicing. |
| New flake program (four-program plan, compile 179-215 ms in the design's prototype) | **One new small program, `glitter-slots`**, compiled in the glue warm-up. Not the four-program plan. No holographic, iridescent or grid program. Gate: cold compile at most 60 ms (NFR-093 ledger rule for a small program). `npm run zoom:compile` does NOT measure it (it checks only `Renderer.RENDER_PROGRAMS`, and the glue programs are not in that list); measure with `node tests/zoom/compilebench.mjs --module /src/glitter/render/shaders.ts --fs GLITTER_SLOTS_FS --vs GLITTER_SLOTS_VS --label glitter-slots --runs 7` (the module exports both sources as strings), and record the number by hand in the ledger. **Review finding (19 Dec, measured on the dev machine, ANGLE/D3D11, cold):** `glue-surface-5` compiles in 260 ms; a lite `glitter-slots` (the shared `G_COMMON` and `G_LIGHT` prelude, `texelFetch` lattice, 3 x 3 hex loop, `flakeColor` with `diffuseL`/`roomL`/`specL`, nothing else) already takes 72 ms (min 68); the same with a 2 x 2 neighbourhood 70 ms; with the lamp and room helpers replaced by a constant 54 ms. The hex shape is not the cost, the lighting helpers are, and the statistical path, `u_flat` and the chunky per-fragment shading are still to add. So 60 ms is not reachable with the lamp glint model. Decision rule for the lane: build the full model first; if it is over 60 ms, cut in this order: chunky per-fragment shading, `roomL`, then `specL`; the program may land at up to 100 ms with the lamp glint intact only with an exception row in the NFR-093 ledger that the owner approves (open question Q8). Warm-up compiles all glue programs in parallel with `render-piece` (2.4 s), so the wall-clock cost of a 100 ms program is close to zero. The sampler is a plain `sampler2D` on an R8 texture (not `usampler2D`): the warm-up prime draw binds a float dummy texture to every unit. Upload with `UNPACK_ALIGNMENT` 1 (525 is not a multiple of 4). | The existing gel program `glue-surface-5` is not reused: its flake loop reads a filtered density map, and a filtered 8-bit map cannot hold one stray flake (1/255 and the 0.004 cutoff in `glueFS(5)`). The slice stores one bit of presence per flake slot and reads it with `texelFetch`. The flake hex shape and glint maths are copied from `glitterFlakes` in `glue/shaders.ts`. |
| Shared default room (`ROOM_ENV_DEFAULT`, `u_envM`) | **Stubbed.** The program uses the same lights as the glue pass: `setLight(p, ctx)`, the single collapsed key lamp plus the analytic `roomL`/`envL`. A baked room already exists in `render/environment.ts`, but the glue shaders do not read it, and the slice does not change that. | Zero new plumbing. G-R5 (numeric glint statistics under the shared room) and G-R4 are reported as expected failures, never tuned around (design S2). |
| Contact / mixer wave (lifted edges, heights, debris under) | **Skipped.** Seam step height is the piece's paper thickness plus its `elevationMm`, from the piece ring and layer data. No lifted-edge rule, no debris height map, glitter writes no height. | Glue layers do not write height today either (`copyHeight(f, null)` after a glue layer). |
| Glue wet / glue clock | **Skipped.** Glue is always wet (design G-Q2). Grab per glue type is a small table (section 1.5). | No clock exists in v1. |
| Capture merge | **Not needed.** The layer draws in the scene pass, so every capture mode and the export tiling see it. | Check by headless gates G-D3, G-D4. |
| History H2/H3a, regenerable assets | **Not needed.** Undo is the store's whole-project snapshots (`past`/`future`, 150 deep): one `updateProject` per pour or blow, committed when the job ends (see 1.5; the design's "commit at the press, pending deposit" needs H2 and is deferred). The deposit is an immutable content-hash asset, so a snapshot just points at it. The history file codec (`project/history/*`) is built but not wired in, so "regenerable" is deferred. | The asset store never evicts, so the blob of an undone step stays in memory for the session (at most 150 steps x 400 KB, accepted). `buildProjectZip` and autosave pack every entry of `project.assets` (not only `referencedAssetIds`), so each action deletes the replaced deposit's meta from `draft.assets` when no other layer uses it; the undo snapshot still holds that meta. (Review fix, 19 Dec.) |
| Keeps registry (For keeps), desk deposit, uidesign L1-L3, printadjust, workspace `deposit()` | **Deferred** to the L5 wave. Blown-off flakes are counted in `stats.offCard` and dropped. | Each needs an owner's code that does not exist. |
| Deposit as GLD1 (12 B per explicit flake, 4-bit grids) | **A smaller format, `GLS1`**: per ink a slot lattice, see 1.4. Not compatible with GLD1; the L5 wave decodes `GLS1` through `decodeDeposit` version dispatch and writes GLD1. | No users yet (no migration work), but the version byte and the seam stay. |
| Interface level kit | **Required**, small: `LevelScope` ids and one budget row (1.7). | The Simple interface rules are in force. |

### 1.3 Layer model (new kind `'glitter'`)

```ts
// model/types.ts: one new member of LayerKind and Layer
interface GlitterLayer extends LayerBase {
  kind: 'glitter';
  v: 1;                        // GlitterLayer version, normalizeGlitterLayer is the seam
  depositId: ID | null;        // 'gd' + 16 hex of the content hash; asset 'assets/<id>.glitter'
  actions: GlitterAction[];    // the recipe, at most 200, kept for L5 replay, not replayed in the slice; each pour
                               // path is simplified to at most 128 points at least 1 mm apart (project.json size)
  inks: string[];              // ink ids in lattice order, at most 8
  seq: number;                 // the counter that keys the RNG of the next action
  stats: { held: number; stray: number; seam: number; offCard: number };
}
type GlitterAction =
  | { k: 'pour'; seed: number; ink: string; size: 'fine' | 'medium' | 'chunky'; amount: number; streamMm: number;
      path: [number, number][] | null /* card mm; null = over all glue */; skill: number }
  | { k: 'blow'; seed: number; strength: 'gentle' | 'normal' | 'hard'; dirDeg: 0 /* up */; skill: number };
```

- The deposit is in absolute card millimetres, from the card's top-left. The app works in canvas pixels
  (`project.canvas.widthPx/heightPx/dpi`, the card is `[0, 0, widthPx, heightPx]`), so every input is converted with
  `mm = px * 25.4 / dpi` (`pxPerMm = dpi / 25.4`, as `Engine` and `gluePass` do) and the draw maps lattice texels to
  canvas px with the inverse. `layer.transform` is the identity and is ignored by the render, so a group move or rotate
  never shifts a deposit (a glitter layer has no handles). The header stores the card size the deposit was made on; if
  the project's canvas size differs later, the deposit is drawn anchored at the top-left, clipped, not rescaled.
- Known limitation of the slice (owner-visible, deferred to the L5 follow rule): glitter does not follow the glue or the
  pieces under it. Move a glued piece, or move or flip a group that holds the glue, and the glitter stays where it was
  poured; a piece moved onto glitter that sits above its layer in the stack is drawn under the glitter. A glitter layer
  inside a group hides, shows and locks with the group but is skipped by every group move, turn, flip and stretch.
- `createGlitterLayer(project)` lives in `glitter/model.ts`; `model/factory.ts` is not touched.
- `normalizeGlitterLayer` clamps everything and drops a `depositId` that is not in `project.assets`.
- The glitter layer is selectable from the Layers panel and not hit-testable in the viewport:
  `Engine.hitTest` falls through for a layer with no built piece, `outlines` returns nothing, `layerBounds`
  returns null, and `ui/viewport/geometry.ts` `layerLocal`/`layerFrame` return null for unknown kinds (all verified in
  the code, review 19 Dec). So the slice needs no Engine.ts hunk for selection, outlines or hit testing; the one
  one-line Engine.ts hunk it does need is `whenIdle` waiting for the deposit decode (see 1.4).
- `build/builder.ts` `isPieceLayer` is image, text and shape only, so the builder skips the new kind.
- Renderer: `if (!rl.built) continue;` already skips an unknown kind, so a project with a glitter layer renders
  without error before the Renderer hunk lands.

Where it sits in the layer order:
- A pour appends to the top of the stack when the topmost layer is not glitter. If the topmost layer is a glitter
  layer, a pour adds to that layer. One glitter layer therefore holds one pour-and-blow session.
- A blow acts on every glitter layer on the card (design M2), as one undo step labelled "Blow".
- Pieces and glue added later stack above it and cover it. The Layers panel's existing restack moves it; the
  deposit is not re-simulated when it moves (keep / follow / shed is the L5 wave).
- Glue counts for a pour only where no piece above that glue layer (in stack order) covers the cell.

### 1.4 The deposit asset (`GLS1`)

- A flake slot lattice per ink, anchored at the card's top-left, with pitch equal to the flake size: fine 0.2 mm,
  medium 0.5 mm, chunky 1.0 mm. (Ultrafine 0.1 mm is not in the slice.) A6 (105 x 148 mm): fine 525 x 740 =
  388,500 slots, medium 62,160, chunky 15,540.
- One byte per slot: bit 0 held on glue, bit 1 caught at a seam, bits 2-4 loose count (0-7, 7 = a deep drift),
  bits 5-7 reserved. One flake draws per occupied slot; a loose count above 1 draws the slot larger and denser
  (drift look).
- File: magic `GLS1`, a version byte, card width and height in 0.01 mm (u32), ink count, per ink the pitch (u16, 0.01
  mm), its colour id and the lattice, run-length coded. The zip deflates it (level 6, non-image extension).
- Size target: at most 150 KB typical (lettering, fine, one ink), at most 400 KB worst (whole A6, Amount 6, fine).
- Asset record: `kind: 'glitter'` (one new member of `AssetKind` in `model/types.ts`; NOT `'generated'`: `StylePanel`
  and `ui/ai/sources.ts` list every `'source'` or `'generated'` asset as a picture, so a deposit would show up as an AI
  picture and fail to decode), mime `application/x-gluesday-glitter`, name `glitter.glitter`, `width`/`height` 0, id =
  content hash. The id is two FNV-1a 32 passes over the bytes (as `project/history/format.ts` `fnv1a32`) written as 16
  hex digits, so it is computed synchronously (WebCrypto is async and would break the one-step commit). Registered
  synchronously with `registerAsset(meta, blob)` and added to `project.assets` in the same `updateProject` call as the
  layer change.
- In-memory: `DepositCache`, LRU of decoded deposits keyed by id (`glitter/deposit/cache.ts`), never smaller than the
  number of visible glitter layers (at least 8), so a card with many glitter layers does not thrash.
- **Opening a card and undo need the decoded deposit before a frame draws, and the blob is async** (`Blob.arrayBuffer`).
  Two things follow (review fix, 19 Dec). First, `Renderer.sceneKey` keys the scene cache on layer identity and not on
  assets, so a deposit that finishes decoding after the first frame would never appear until something else changed:
  `drawGlitterLayer` returns without drawing and requests the decode, and the decode's completion bumps a `glitterEpoch`
  that the Renderer hunk pushes into `sceneKey` (`if (rl.layer.kind === 'glitter') k.push(epoch(rl.layer.depositId))`)
  and calls `engine.requestRender()`. Second, exports and the headless gates must not render before it is ready:
  `Engine.whenIdle()` gets one line, `await whenGlitterReady()` (the registry of in-flight decodes, resolved at once when
  none). That is an **Engine.ts hunk, so it waits for the zoom job like the Renderer ones**; the claim "no Engine.ts
  hunk" in 1.3 and 1.10 is amended accordingly. The decode starts in `registerAsset` for this mime (a hook in
  `assets/assetStore.ts`, not on the zoom job's list), so it is usually done before the first frame.

### 1.5 The simulation (`glitter/sim/*`)

Inputs, built on the main thread (target 4 ms, gate 12 ms on the demo card: stamping a long stroke and rasterising many
rings at 0.25 mm is more than 4 ms on a busy card):
- Glue field: visible glue layers (all paintable glues except the gel `glitter-glue`; paintable = `PAINTABLE_GLUES` in
  `toolPrefs.ts`: glue stick, PVA, rubber cement, spray, glitter glue, hot glue), strokes stamped as discs on a 0.25 mm
  field, with a grab per glue: PVA 0.95, rubber cement 0.9, glue stick 0.8, spray 0.6, hot glue 0 (it is set before the
  glitter is poured, so it holds none; the slice skips it as it skips the gel). Stroke points are layer-local canvas px
  and the glue layer can have a transform: apply `layerMatrix(layer, null)` and scale the width by the layer scale
  (`Engine.hitTest` does the same), then convert px to mm. Cells covered by a piece above the glue layer are zeroed.
  (`buildStrokeMap` is not reused: its RGBA map is made for the glue shader and for render density, and the sim must
  have no DOM.)
- Step field: every visible piece's rings rasterised on the same field, the step height of a piece = paper thickness +
  `elevationMm` (default 0.3 mm for card), 0 for bare card. The rasteriser is `rasterizeRings(rings, ox, oy, cell, w, h)`
  in **`glue/sdf.ts`** (pure, even-odd, takes a cell size); the function of the same name in `fonts/geom.ts` has no cell
  size (it fills a mask pixel for pixel) and must not be used. The builds come from the public `engine.builder.latest(id)`
  (`BuiltPiece.rings` are layer-local build px: map them with `layerMatrix(layer, built)`; `paper.thicknessMm` and
  `elevationMm` are on the piece), after `await engine.whenIdle()` so no layer is stale or missing. `actions.ts` imports the
  `engine` singleton from `engine/Engine.ts`; the sim modules stay DOM-free and receive plain typed arrays.
- Card size in mm, the flake size, the blow direction (screen top = decreasing y).

Pour (committed on pointer-up, one undo step "Pour glitter"):
- The stream: 4-30 mm wide (default 10), centred on the dragged path, or the glue field dilated by 5 mm for
  "Cover all glue". Flake count = area x monolayer density x Amount: monolayer fine 25 per mm2 (0.2 mm), medium 4 per
  mm2, chunky 1 per mm2; Amount 0.6-6, default 2 (right = more).
- Wander: the path jitter in mm by level, Daycare 4, Kindergarten 2.5, Weekend 1.2, Master 0.5, God-like 0 (starting
  values, to be calibrated).
- A flake that lands on a glue cell with no held flake sticks with probability grab squared. The rest are loose
  (excess heaps, loose count rises).
- Measured (prototype, fine, Amount 2): a 10 mm stream along 6 lettering-like strokes (881 mm2 of glue) = 153,000
  flakes; 99.6 % of the glue area ends up covered (24.9 of 25 flakes per mm2 held); 14 % of the poured flakes stick,
  the other 86 % are loose excess for the blow.

Job protocol (review fix, 19 Dec: the first draft said "committed at once", which cannot work with a content-hash deposit
id, because the id is known only when the simulation ends; the design's pending deposit needs history H2):
- One job at a time (`glitterBusy` in `toolPrefs`). While it runs, Pour, Blow, B and the flyout buttons are disabled, the
  status line says "Blowing...", and the tool does not accept a new pour. A second press is ignored, not queued.
- The inputs are copied at the start. When the last slice ends, ONE `updateProject` (label "Pour glitter" or "Blow")
  writes the deposit, the layer fields and the asset meta, and removes the replaced deposit's meta.
- The result is applied only if the glitter layer still exists, still has the `depositId` it had at the start, and
  `project.id` is unchanged. Otherwise it is dropped and the status line says "The card changed, so that blow was
  cancelled." (This covers an Undo, a Delete or opening another card while the job runs.) Edits that do not touch the
  layer do not cancel it.
- No animation in the slice: the result appears when the job ends (at most 1.5 s typical, 4 s worst). The design's
  falling grains and flying flakes (FxLayer) are in the deferred list.

Blow (simulated in queued slices of at most 8 ms, one undo step "Blow" committed when the job ends):
- Breaths: one 0.45 s breath per 40 mm row, stations every 16 mm, so 4 on A6 (design G-Q12). Level scales how much of
  each row the breath covers (`puffCoverage`), the aim error in degrees (Daycare 25, Kindergarten 15, Weekend 8,
  Master 3, God-like 0, starting values) and the strength: Gentle 6, Normal 12 (default), Hard 25 m/s.
- Each breath moves every loose flake in its reach one hop towards the top; a flake that clings (probability by level,
  see skill) does not move. A moving flake ends in one of: held (lands on glue, grab squared), caught (seam rule),
  loose again, or off the card at the top edge (counted).
- Patchy glue (19 Dec 2026, GLU-130..138; `sim/patch.ts`, skill `patchiness` 1 / .9 / .75 / .55 / 0 at God-like): a baked
  noise map (12 / 4.5 / 1.6 mm octaves) thins the glue's density and a fixed draw per slot decides if the slot can hold a
  flake, so bare patches stay bare; the same map (seeded by the lattice key) is used by the blow's stick test. The rim of the
  glue is thinned unevenly (`featherGlueEdges`). A second blow lets caught flakes go by how far the new direction is from the
  catch direction (stored in bits 5-7 of the slot byte); a hard breath also strips held flakes, more where the glue is thin.
  Edge catches: `SEAM_SCALE` .42, `LEE_SCALE` .35, clumped by `edgeLuck`, thinner wedge, scaled by the wall's angle to the wind
  (`faceOn`) and by the material (`CATCH_MULT`; tape is slippery and a tape edge is a low sloped step). Pours with patchiness 0
  are byte-identical to the old pour.
- Turbulence (owner request, 19 Dec 2026: "the wind should have more turbulence so the glitter isn't just blown in a
  straight line; glitter gets everywhere"; `glitter/sim/turbulence.ts`, `BlowParams.turbulence`, default
  `DEFAULT_TURBULENCE` 0.7, 0 = the straight blow above, byte for byte). A breath swirls: per station two smooth eddy
  fields (16 mm features) push neighbouring flakes together, one sideways and one along the wind, and every flake also
  gusts on its own; the hop is the wind plus these pushes, so its heading fans out (about 70 degrees at most at the
  default, no flake is blown back) and its length varies (0.25 to 2.5 times). A rough breath is also a little wider
  (`JET_WIDEN_*`), so flakes the swirls scatter are still inside a later breath's reach. No trig is used (a shear of the
  heading and one sqrt), so the determinism rule below holds. Measured on a 30 mm strip on a bare A6 card, normal strength,
  mean of six seeds: sideways spread of what is left 4 mm straight, 17 mm at the default (about four times wider); the
  straight blow leaves 9 % of the glitter on the card, the default about 30 to 40 %. A rough hop can land back in its own
  slot: the slot's count is read again after the hops (a latent flake-conservation bug the straight blow could never
  trigger). Cost: the worst blow (whole A6, Amount 6, Daycare) is 3.5 to 3.9 s against 2.5 s straight (limit 4 s;
  gates.mjs); a typical blow 0.5 s. The calibration bands of 1.6 and the sim tests that pin aim, exit share and retention
  describe the straight blow and run with `turbulence: 0`.
- Seam rules (from the design, kept as is): windward up-step: catch probability = clamp((h/L - 0.1) / 0.4) with h the
  step height and L the flake size; lee band behind a raise: `leeTrapP` 0.12 x `seamCatch`, `leeFill` 0.075; a
  lifted edge is skipped in the slice. `seamCatch` by level: 1 / 0.9 / 0.7 / 0.6 / 0.5. Fine glitter catches at least
  5 times chunky per mm of edge by the same rule (design G-S3).
- Leftover loose flakes at the end are the strays; where loose count piles up they are the drifts (Daycare and
  Kindergarten, design G-S5).
- Determinism: every draw is `rnd(seed, flake index, step, slot)`, a counter hash; no `Math.exp/sin/pow/log/atan2` in
  a decision (design 3.2). Pour and blow are pure functions of (deposit before, action), so a replay is exact.

Measured (prototype, A6, fine, one Normal-like blow, 1 mm hop steps, no wind field):

| Case | Flakes | Pour | Blow (4 breaths) |
|---|---|---|---|
| Lettering, 10 mm stream, Daycare | 153,028 | 15 ms | 51 ms |
| Lettering, Weekend crafter | 153,028 | 15 ms | 85 ms |
| Lettering, God-like | 153,028 | 20 ms | 76 ms |
| Whole A6 card, Amount 2, Daycare | 777,000 | 54 ms | 311 ms |
| Whole A6 card, Amount 2, Master | 777,000 | 46 ms | 532 ms |

The real sim will be slower (breath fields, per-station checks): plan for 2 to 3 times. The gates in 1.9 have that
room.

### 1.6 Skill and materials

- The skill is read once, when the job starts: `effectiveDefault(project, 'skill')` from `state/pieceDefaults.ts`
  (= `project.pieceDefaults?.skill ?? styleDefaultOf(project.styleId, 'skill')`; glue and glitter layers have no skill of
  their own and are not in `DEFAULT_FOLLOWING_KINDS`, so no `PieceDefaults` code changes), and stored in the action. A later change of the card's
  skill does not change a saved deposit.
- Five levels, no gating: every control exists at every level. Mistakes are scaled by `beyondHumanScale(skill)` (0 at
  God-like: no mistakes: no wander, no aim error, full breath coverage); physics (cling) by `beyondPhysicsScale`
  (0.75 at God-like: cling x 0.75, seams still catch, so a tiny physical floor remains).
- Effects in the slice: pour wander, breath aim error, breath coverage, cling, seam catch, drifts. Retention (off-glue
  flakes left after the default Normal blow) bands to calibrate to: Daycare 8-15 %, Kindergarten 4-8 %, Weekend
  crafter 1-3 %, Master paper artist 0.3-1 %, God-like 0.05-0.3 %. Retention is measured on a bare card with no pieces
  (seam catching is gated separately; the throw-away prototype's scene had a seam ring and counted its caught flakes,
  which is one reason its shares read high). The slice gate is monotone across levels and
  within x0.5-x2 of the band, mean of 8 seeds on A6 (the design's own sim measured 31, 28, 7.1, 0.9, 0.05 %: the first
  three were x2-3.5 high and are the first calibration task, design G-Q16 order).
- Materials: the paper under a flake changes cling (design G-Q6): tissue x1.5, watercolour x1.3, cardboard x1.2, foil,
  vellum and glossy x0.8. The slice reads the piece's paper material where a flake rests on a piece, and uses x1 on bare card.
  Skill sets the material's quality as well, through the same effects, and nothing else.
- Skill never changes what the person may choose.

### 1.7 The tool and the interface

- `ToolId` gains `'glitter'`. Key **J** (G is glue); **B** blows while the tool is active (design G-Q1). The tool
  strip goes from 7 to 8 tools, exactly the Simple ceiling (`toolstrip` 8).
- Flyout `glitter`, three steps as a checklist (Glue, Pour, Blow), no auto-advance (design M3; the requirements row
  GLU-081 says tabs advance by themselves, and revision 2 wins).
  - **Glue:** the glue brush, forced to white glue (PVA), size from `glueBrushMm`. A drag runs the existing
    `startGlue` gesture, so a smear is an ordinary glue layer. Shapes, Words and "on a piece" glue are deferred.
  - **Pour:** colour chips, flake-size chips, Amount slider, Stream slider, a "Cover all glue" button. A drag on
    the card pours along the path (cursor 10 mm ring).
  - **Blow:** strength chips (Gentle, Normal, Hard) and a Blow button; a second press blows again.
    The 8-way dial is deferred: the direction is the top. "Tap off" is deferred.
- Colours in the slice (solid, no brand names): gold, silver, red, green, blue, copper, pink, purple, snow white.
  Holographic, iridescent, mixes and "any colour" are deferred. Glint colours: gold `#f0b030` with body `#a8741a`;
  the others get the design's table (`GLITTER_COLORS`).
- Defaults: gold, Fine, Amount 2, Stream 10, Normal, towards the top (design G-Q5). Last-used values are kept for the
  session in `toolPrefs`.
- Levels (Simple interface kit): in Simple the flyout shows the step chips, the colour chips, Amount and the step's
  action button (4 controls); All adds flake size, Stream and strength. Add `flyout:glitter` to `ui/level/budgets.ts`
  with `simple: 4` (the glue flyout has 3, so this needs the owner's OK, see open questions) and
  `props:glitter` with `simple: 3`.
- Properties for a selected glitter layer (`GlitterProps` in `KindProps.tsx`): colour list, Pour more, Blow, Remove
  last (undo of the last action by the history), Clear. The Position section is not shown. Layers panel: the row icon
  is the existing `'sparkle'`, the label "Glitter", no height cell (like tape and glue), thumbnail = a small
  gold-dotted swatch.
- Status hints: one sentence per step (`TOOL_HINTS.glitter`), no brand names (grep-gated).

### 1.8 How it looks

- Drawn in the scene pass, in layer order, after the glue layers, with the same blend as glue, scissored to the card
  (`cardScissor`). No height write, no shadow of its own; pieces stacked above it shade as usual.
- (G5, 19 Dec: the loop is now 2 x 2 candidates per fragment; every flake has its own brightness, a gradient and
  two-tone facets with a bright rim, coloured glints, and a hard-edged shadow and dark fill instead of soft smudges;
  gates G-B1 and G-K1 hold this; the program compiles in 144-154 ms, see NFR-148 in REQUIREMENTS.md.)
- Flake: a hex per slot, the neighbour loop from `glitterFlakes`, a hashed tilt per slot, glint from the key
  lamp plus the analytic room; chunky flakes shaded per fragment, fine flakes below 2 px use the statistical average
  path (coverage times colour). A loose count above 1 draws the slot with coverage x1.4 (a drift).
- With the render lights (Render view on): glints follow the camera and the lamps: a flake lights up only when its
  tilt reflects the key lamp, and the rest of the bed reads as the body colour. The multi-lamp rig, the baked room and
  the photographer patch do not reach this program in the slice.
- With Render view off: `WORK_LIGHTING` (one soft lamp, no rig, Clean capture) arrives through `ctx`. The program has
  one extra uniform, `u_flat`, set from the same lighting object: body colour with a fixed per-flake variation of
  plus or minus 12 % and the single lamp's glint, so the glitter is visible and does not shimmer while the person
  works. Gate: mean luminance of a poured glue area at least 0.45 of the paper's in the working view.
- Export always uses the full render; the capture modes, the zoom job's view frames and the export tiling see the same
  scene pass, so nothing glitter-specific is needed there.
- Judged only against REAL photos and scans in `references/26-glitter-and-stickers/glitter/` (licences in
  `NOTES.md` there): #1-5 are REAL postcard lettering scans (solid fill, edge ragged by about one grain, no resolvable
  strays at Master and above); #7 is a REAL classroom card (sparse specks plus a few small drifts at Kindergarten);
  #18 is a REAL pour-pile photo (halo density falls at least 10 times within 6 flake widths); #21 a REAL purple hex
  bed and #22 a REAL gold bauble, both for glint statistics (G-R5, expected failure). Every render the slice makes
  is labelled RENDERED in the review sheet and never used as a reference.

### 1.9 Performance and the compile ledger

Gates (pass/fail, headless, one run per scenario, three consecutive runs under the limit):
- Pour on 50 x 50 mm of glue (125,000 fine flakes at Amount 2): at most 80 ms on the main thread.
- Pour over the whole A6 card at Amount 2: at most 300 ms.
- "Blowing..." status within 100 ms of the Blow press (the first-breath animation gate of the design needs the pending
  deposit and the FxLayer and is deferred).
- Blow typical (lettering, fine, at most 200,000 loose flakes): at most 1.5 s in 8 ms slices.
- Blow worst case (whole A6, Amount 6, Daycare): at most 4 s in slices; no slice over 12 ms; no long task over 50 ms.
- Draw: at most 0.3 ms GPU time added for a lettering-sized deposit at 1x; texture memory at most 1.5 MB for the
  A6 fine lattice (R8, 525 x 740).
- Compile: `glitter-slots` at most 60 ms cold, `render-piece` unchanged at 1.20x or less of its baseline; record
  before and after in the ledger table of `docs/ARCHITECTURE.md` section 7.4 when the lane lands (a doc edit by the
  owner of that file, not this lane).
- Input: building the sim inputs at most 4 ms (the design's 3.1 gate).

### 1.10 Files

New (no conflict with any open job):
- `app/src/glitter/model.ts` (types, `createGlitterLayer`, `normalizeGlitterLayer`, `GLITTER_INKS`, limits).
- `app/src/glitter/skill.ts` (`glitterSkillEffects(skill)`, the level table).
- `app/src/glitter/sim/{rng,field,pour,blow,seams,run}.ts` (pure, no DOM; `run.ts` is the sliced driver).
- `app/src/glitter/deposit/{format,cache,asset}.ts` (`GLS1` encode/decode, LRU, hash id, register).
- `app/src/glitter/actions.ts` (the two store actions: `pourGlitter`, `blowGlitter`, each one `updateProject`).
- `app/src/glitter/render/glitterPass.ts` and `shaders.ts` (the `glitter-slots` program, texture upload, draw).
- `app/src/glitter/ui/{GlitterFlyout,GlitterProps,gesture}.tsx` and `glitterThumb.tsx`.
- `app/src/harness/scenes/glitter.ts` (auto-discovered by `import.meta.glob('./scenes/*.ts')` in `harness/main.ts`).
- Unit tests in `app/src/glitter/__tests__/*.test.ts` (vitest; `tsconfig.json` includes only `src`, so a test under
  `app/tests/` would run but never be type-checked, and no existing unit test lives there). Headless GPU gates are
  scripts, `app/tests/glitter/*.mjs`, like `app/tests/zoom/*.mjs` (playwright against :5173).

Hunks in existing files (small, each in one `// glitter slice` block):

| File | Hunk | Waits for the zoom job (W2)? |
|---|---|---|
| `app/src/render/Renderer.ts` ~line 1599 | the draw loop: `if (layer.kind === 'tape' \|\| layer.kind === 'glue' \|\| layer.kind === 'glitter')` and a branch calling `this.glue.drawGlitterLayer?.(ctx, layer, rl)` after `this.cardScissor()` (verified: the loop at line 1597 is `if (layer.kind === 'tape' \|\| layer.kind === 'glue') { try { restore(); ... } ... this.copyHeight(f, null); continue; }`); about 5 lines, plus one line in `sceneKey` (~1227) for the decode epoch (1.4) | **Yes** (W2 edits Renderer.ts) |
| `app/src/render/contracts.ts` | `drawGlitterLayer?(ctx, layer, rl): void` on `GluePassApi` (verified: `GluePassApi` at ~line 193 has `drawTapeLayer`/`drawGlueLayer`; an optional member breaks no stub); the `Layer` union comes from `model/types.ts` | No (not on W2's list), but land it with the Renderer hunk |
| `app/src/glue/gluePass.ts` | `drawGlitterLayer` delegates to `glitter/render/glitterPass.ts`; `glueProgramList()` gains `glitter-slots` so the glue warm-up compiles it; `dispose` frees the lattice textures | No |
| `app/src/engine/Engine.ts` | one line in `whenIdle` (~569): `await whenGlitterReady()` (see 1.4); nothing for hit test, outlines or bounds | **Yes** (W2 edits Engine.ts) |
| `app/src/model/types.ts` | `LayerKind` and `Layer` gain `'glitter'`; `AssetKind` gains `'glitter'`; `GlitterLayer` re-exported from `glitter/model.ts` | No |
| `app/src/project/zip.ts` | `LAYER_KINDS` (~line 202, a literal `new Set([...])` that `migrate.test.ts` parses by regex: keep that shape); `normalizeGlitterLayer` runs on the ASSEMBLED layer in `normalizeProject` after the `{...kindDefaults, ...raw}` spread (`kindDefaults` only supplies defaults that `raw` then overrides, so clamping there does nothing), after `p.assets` is filled so a missing deposit can be dropped; `kindDefaults` (~329) gets a `'glitter'` case for the defaults; `referencedAssetIds` (~370) adds `depositId`; `MIME_EXT` (~70) adds `'application/x-gluesday-glitter': 'glitter'` (not in `levelFor`'s stored list, so it is deflated) | No |
| `app/src/assets/assetStore.ts` | `registerAsset` hook: for the glitter mime, start the deposit decode (1.4) | No |
| `app/src/project/history/restore.ts` | `CARD_LAYER_KINDS` add `'glitter'` (the test that it equals zip's `LAYER_KINDS` stays green) | No |
| `app/src/state/store.ts` | `ToolId` gains `'glitter'` | No |
| `app/src/ui/viewport/shortcuts.ts` | `TOOL_KEYS` j: 'glitter'; `TOOL_HINTS.glitter`; B while the tool is active calls `blowGlitter` | No |
| `app/src/ui/panels/Toolbar.tsx`, `toolPrefs.ts` | `TOOLS` entry (icon `'sparkle'`), `FLYOUTS.glitter` renders `GlitterFlyout`; prefs `glitterInk`, `glitterSize`, `glitterAmount`, `glitterStreamMm`, `glitterStrength`, `glitterStep` | No |
| `app/src/ui/viewport/Viewport.tsx` | `Gesture` gains the pour gesture; `pointerdown` for tool `'glitter'`: step Glue calls `startGlue` with PVA (today `startGlue(p)` reads `prefs.glueType` and joins a selected glue layer of that type: give it an optional glue-type argument; a selected glitter layer never joins), step Pour starts the pour gesture; `finish` starts `pourGlitter` | No (not on W2's list) |
| `app/src/ui/panels/groupCardText.ts` | `KIND_WORDS` gains `{ kind: 'glitter', one: 'glitter', many: 'glitter' }` | No |
| tests that list the kinds | `model/__tests__/groups.test.ts` (the `Record<Layer['kind'], true>` at ~line 70 and the `CARD_LAYER_KINDS` check at ~68) and `project/history/__tests__/migrate.test.ts` (~145) gain `'glitter'` | No |
| `app/src/ui/panels/LayersPanel.tsx`, `LayerThumb.tsx`, `layerOps.ts`, `KindProps.tsx`, `PropertiesPanel.tsx`, `ContextMenu.tsx` | `KIND_ICON`, `KIND_LABEL`, the height cell rule, `GlitterThumb`, `GlitterProps` section, "Pour more glitter" / "Blow" context items | No |
| `app/src/ui/level/budgets.ts` | rows `flyout:glitter`, `props:glitter`; toolstrip stays 8 | No |
| `app/src/ui/viewport/groupCanvas.ts`, `groupsOps.ts`, `groupTurn.ts`, `stretch.ts` | `kind === 'glue'` special cases: leave glitter out of every group transform (it has no frame); `applyFlip` skips it | No |

`npm run typecheck` finds every `Record<LayerKind, ...>` site that needs a `'glitter'` entry (known: `KIND_LABEL` in
`layerOps.ts:279`, `KIND_ICON` in `LayersPanel.tsx:43`).

What waits for the zoom job (W2: Renderer.ts, finish.ts, Engine.ts, capture/*):
1. The Renderer.ts draw-loop hunk (5 lines). Until it lands the layer is stored, saved, listed and undoable but not
   drawn.
2. Nothing in finish.ts or capture/*. In Engine.ts only one line: `whenIdle` awaits `whenGlitterReady()` (1.4). In
   Renderer.ts, besides the draw-loop hunk, one line in `sceneKey` (the `glitterEpoch`, 1.4); the three Renderer/Engine
   lines land together after the zoom job.
3. Later (not in the slice): viewport hit test and outline for strays (Engine.ts), the desk deposit.

Everything else goes into new files or files outside W2's list, so lanes 1-4 below can run now.

### 1.11 Tests and headless gates

Identity (review addition): `npm run zoom:identity` (`tests/zoom/golden/identity-baseline.json`) stays green with the
glitter code in: a project without a glitter layer must render byte-identically (the Renderer hunks are no-ops without
a glitter layer, the new program is compiled but never drawn). Run it after the Renderer hunk lands, and again after
every later change to the hunk.

Unit (`app/src/glitter/__tests__/`):
- RNG and sim: same input gives the same bytes; slicing at 1 ms and at 50 ms gives the same bytes; no flake changes
  when one other flake is removed (locality, design G-D2).
- `GLS1` round trip and re-encode identity; hash id stable; size at most 150 KB for the lettering case, 400 KB worst.
- `normalizeGlitterLayer` clamps, drops a missing deposit; `LAYER_KINDS === CARD_LAYER_KINDS` still holds; the
  project round trip through `packProject`/`unpackProject` keeps the layer and its deposit; `referencedAssetIds`
  lists the deposit; an old build's unknown-kind skip is unchanged.
- Skill table: the five levels and four midpoints are monotone; God-like has no wander, no aim error, full coverage.

Sim gates (Node, 8 seeds, A6, fine gold, Normal blow):
- **Pour lands mostly on glue:** at least 98 % of held flakes lie on glue cells; at least 90 % of glue cells (not
  covered above) hold a flake after the pour (prototype: 99.6 % of the glue area); loose excess outside the glue is not
  counted as a miss.
- **Blown flakes drift towards the top:** the mean y of loose flakes falls (moves up the screen) by at least
  `0.5 x hop` per breath, the mean x change stays within 3 x the aim error at that level, and at least 80 % of the
  flakes that leave the card leave through the top edge at Master and God-like (at Daycare at least 60 %).
- **Stray share:** off-glue flakes still on the card after the default blow, as a share of flakes that were loose
  after the pour: within x0.5-x2 of the band at each level and monotone falling (the retention bands in 1.6).
- **Seam catching:** around a raised 0.3 mm piece, the windward edge line holds at least 5 times the stray density
  2-10 mm below it; the lee line is present and at most half of the windward line; fine at least 5 times chunky per
  mm of edge; `seamCatch` lowers the count by level.
- **Determinism:** two runs, byte-identical deposits; a run split in different slices, byte-identical.
- **Undo / redo / save / reopen / export:** pour, blow, undo twice, redo twice: the project and the exported PNG at
  300 dpi are byte-identical to the first run; save then reopen gives the same deposit id and a PNG within 0 bytes
  of the pre-save export (same GPU, `?ids=fixed`); autosave round trip includes the deposit.
- **Render, headless shots** (`node scripts/shot.mjs`, harness scene `glitter`, `?ids=fixed`): lettering with the
  five levels side by side, a seam scene (raised star over card), work view and render view, 1x and 4x zoom. Judged
  by eye, side by side with the REAL photos named in 1.8 (every RENDERED image is labelled so), plus the numeric
  gates: poured area mean luminance at least 0.45 of the paper's in the working view; flake coverage of the solid bed
  at least 0.8 at 4x.
- **UI:** usability pass headless at :5173 (never stop the server): J selects the tool, the three steps in order, a
  pour, a blow, one undo each, Simple and All level counts within budget, flyout keyboard paths (B blows), status
  text per step, no brand names in strings.

### 1.12 What is deferred to the full L5 wave

- Blow variants: the 8-way dial, Tap off, Blow again with a stronger setting per region, steep breaths.
- The desk: blown-off glitter lands on the workspace desk through `deposit()`.
- The keeps registry (For keeps), follow / shed / release rules for later changes under the glitter, "Pour and blow
  again" chip.
- Sticker interplay (glitter sticker face, debris under a sticker).
- Workers, GLD1 and explicit flakes, the grids for far-zoom fine glitter, ultrafine flakes.
- Holographic, iridescent, mixes, any colour; the multi-lamp room, the baked room reach and G-R5.
- Glue Shapes, Words and "on a piece" glue; lifted edges; second layer when pressed, skinned glue, flood.
- Recipe replay and the regenerable asset.
- Animation of the pour and the blow (falling grains, flying flakes), the live preview of the stream while dragging, the
  pending deposit and the commit at the press (needs history H2).
- Hit-testing and outlines of strays in the viewport.

### 1.13 Order of work (lanes and sizes)

| Lane | Work | Size | Needs |
|---|---|---|---|
| G0 | Model, kind plumbing: types, `normalizeGlitterLayer`, zip, restore, store `ToolId`, panel entries (Layers row, label, thumb stub), unit tests, project round trip | S | nothing |
| G1 | Sim and deposit: `sim/*`, `skill.ts`, `deposit/*`, determinism, locality, size, speed gates in Node | M | G0 |
| G2 | Render program: `glitter-slots`, texture cache, `drawGlitterLayer`, harness scene, compile gate with `compilebench`, shots | M | G0; the Renderer.ts hunk waits for the zoom job |
| G3 | Tool and interface: flyout, gesture, B key, Properties, level budget rows, status hints, actions with undo | M | G0, G1 (a stub sim is enough to start) |
| G4 | Calibration and review: retention bands (G-Q16 order), seam gates, REAL-photo side-by-side sheet, usability pass, export and reopen gates | M | G1, G2, G3 |
| L5 | The deferred list in 1.12 | L | prerequisites of the design |

G0, G1 and G2 (without the Renderer hunk) can run in parallel after G0 starts. The Renderer.ts hunk is the only
step that waits for the zoom job.

### 1.14 Open questions for the owner (non-blocking, each with its default)

| # | Question | Default taken |
|---|---|---|
| Q1 | May the glitter flyout have four controls in Simple (the glue flyout has three)? | Yes, `flyout:glitter` Simple 4. |
| Q2 | Should "Cover all glue" exist in the slice, besides pouring along a path? | Yes. |
| Q3 | Should a Blow with no loose glitter on the card say so or do nothing? | Status line: "Nothing loose to blow." No history step. |
| Q4 | May the glitter layer be hit-tested in the viewport later (clicking a stray selects it)? | Not in the slice; Layers panel only. |
| Q5 | Is white glue (PVA) the right forced glue for the Glue step? | Yes; the glue layer remains an ordinary glue layer the person can retype. |
| Q6 | Are the five starting values for pour wander and aim error acceptable until calibrated? | Yes, calibrated in G4 against the retention bands. |
| Q7 | Copy the two `contract.ts` files (168 KB and 102 KB) into the repo for the L5 wave? | No; kept in the design notes and copied when L5 starts. |
| Q8 | The lamp glint model compiles in about 70 to 100 ms, over the 60 ms rule for a new small program (measured in review, see the program row in 1.2). May the ledger carry an exception of up to 100 ms for `glitter-slots`? | Yes, with a ledger row; otherwise the cut order in 1.2 applies and the glint loses its lamp and room terms. |
| Q9 | Glitter does not follow the glue or pieces it was poured on (move a piece and the glitter stays). Acceptable for the first slice? | Yes; the follow rule is in the L5 wave. |

---

## 2. Amendments to the design, 19 Dec

These change Part B and Part C. The design text below is otherwise unchanged.

1. **Sliders read like their title** (owner rule): right is more of what the title says. The brief rule "messy-to-neat
   controls keep neat on the right" is replaced; where the design says "neat on the right", the control names stay
   and the direction follows the title.
2. **Default style** is the flat cut-and-glue style; glitter works in it without raised pieces and writes no height.
3. **No backward compatibility work yet** stays; the version fields and seams stay (`GlitterLayer.v`,
   `Deposit.version`, `SIM_VERSION`, `normalizeGlitterLayer`).
4. **Slice first:** the design's Part B waits for L5; section 1 is the build order.
5. **Tool key** J and B are free. Checked in review (19 Dec): the single keys in use are v, h, t, s, l, p, g
   (`TOOL_KEYS`), R (Render view) and M (Simple / All, `LEVEL_KEY`), plus Space, Delete, Backspace, arrows, Enter and F2;
   no other `keydown` listener in `app/src` binds J or B. Lane G3 re-checks when it lands.
6. **Checklist, no auto-advance** (revision 2, M3) overrides the requirements row GLU-081 ("tabs advance by
   themselves"); that row is to be amended by its owner.
7. **Interface level kit** (`ui/level/*`) exists; every new control declares its tier, and the budgets in
   `ui/level/budgets.ts` get glitter rows (section 1.7).
8. **Skill ladder** is `model/skill.ts` (five levels); no gating; God-like makes no mistakes; physics at 0.75.
9. **Real references only:** every reference is labelled REAL or RENDERED; calibrate only on REAL photos on plain paper.
10. **Compile rule:** a new small program is at most 60 ms cold (NFR-093); the design's 250 ms per program (gate
    G-P1) is replaced by 60 ms for any program the slice or the wave adds, and the four-program plan is kept only
    if every program meets it. The slice's one program is measured to need an exception, see 1.2 and Q8.
11. **Commit when the job ends, no animation** (review, 19 Dec): the design's commit at the press with a pending deposit
    needs history H2 and the FxLayer; the slice commits one undo step when the simulation ends (1.5, job protocol).
12. **Deposit asset kind `'glitter'`**, not `'generated'` (1.4).

---

# Part B: the design, revision 2 (18 Dec)

Note on sources: this part is copied from the design notes. It names `contract.ts` (types, pure reference functions
and a self-test, 165 checks) and a review log; neither is in the repo (see question Q7). Where the text says "this
folder", it means the design notes.


## Poured-and-blown glitter: design (revision 2)
2026-12-18. The contract is `contract.ts` in this folder: types, pure reference functions and a reference simulation,
with `contractSelfTest()`. It type-checks under `--strict` with `--ignoreConfig`, and `node run_selftest.mjs`
reports 165 checks passed and 0 failed in about 5 s.

**Revision 2 (reviser, 2026-12-18).** This revision folds in the realism and product critiques and the glitter
prototype's tuned constants. Each finding and its resolution is in the review log (design notes, not in the repo); the build brief is
Part C (the build brief). What changed:
- **Ladder:** five levels from `model/skill.ts`. God-like makes no mistakes; physics ×0.75 (§8).
- **Blow:** a default Blow is 2-4 sweeping breaths, not 46-89 puffs (§1.3, §3.2).
- **Excess split by coverage:** the excess splits into flat flakes and heaps by coverage, so drifts form (§3.2).
- **Seams:** the lee line is weaker and breaks up (§3.2).
- **Desk:** owned by the workspace (§2.3, §5.2).
- **Room:** one shared default room for glints (§6.2).
- **Chunky flakes:** shaded per fragment (§6.2).
- **Jobs:** they queue and never cancel; the step is committed at once (§3.3).
- **One Blow moves all loose glitter** on the card (§4).
- **Checklist tabs** instead of auto-advance (§1).
- **For keeps:** inverses go through markdesign's registry (§1.4).
- **Roles:** retargeted to the owners of the shared files (§12).

**The user's request.** "Place glue first, then pour glitter, and blow it off towards the top of the screen. Mostly
the part with glue will be the only part with glitter, but some glitter remains other places and glitter also gets
caught on seams between layers." Stray glitter also lands on the desk around the card (workspace note).

**Evidence labels in this document:**

| Label | Meaning |
|---|---|
| **[src]** | Verified in the research notes (design notes), with the DOIs listed in §16 |
| **[est]** | An estimate (research or this design) to be tuned against the gates |
| **[photo]** | A cue measured on a real photo or scan in `references/26-glitter-and-stickers/glitter/` |
| **[code]** | Checked in the app source on 2026-12-18 |

All glitter reference images are real photos or real scans (CC/PD, Flickr; NOTES.md there), not renders.

---------------------------------------------------------------------------------------------------------------------

## 0. Decisions in one page

| # | Decision |
|---|---|
| D1 | **A new z-ordered layer kind `'glitter'` (GlitterLayer).** Glue stays in GlueLayer, which gains `areas`, `host`, `source` and `glittered` (§2.2). The glitter layer is not an extension of GlueLayer because: (a) one pour lands on many things at once (glue, bare card, piece faces, seams, the desk); (b) its draw order and height must sit above the glue and the pieces it fell on; (c) a deposit is binary data with its own life (assets, cache, undo). |
| D2 | **Store the result, plus the recipe.** The recipe is `actions[]`: pours with path, amount and seed; blows with resolved breaths. The resulting flakes go in a binary deposit asset (GLD1, 12 B per explicit flake, 4-bit count grids for fine held glitter). The app never re-simulates automatically. "Pour and blow again" replays the recipe on the card as it is now, as one undo step. |
| D3 | **Flakes are grouped per ref:** the card, a glue layer or one piece, in that ref's local mm. Held glitter therefore follows its glue and its piece with no simulation. Loose and caught glitter follow the per-mode display rules in §5. **The desk is not a ref** (H5): glitter blown off the card is handed to the workspace as `deposit()` events (per ink: count, size, colour, edge mask, direction), and the workspace owns its drawing, Tidy up and export. |
| D4 | **A deterministic simulation in a dedicated worker** (the ai/wand.ts pattern, with a main-thread fallback). It works on a 0.25 mm field built from rings, glue maps, contact heights and lift masks. Per-parcel counter-based RNG makes it order-independent and local. Only basic IEEE operations are used, plus the deterministic dExp/dLn/dSinCos/dAtan2. |
| D5 | **Physics from the research:** wet glue holds the first layer (p = grab²); a blow is **2-4 sweeping breaths** of a 3D wall jet (each 0.45 s, expanded into stations every 16 mm); fluid and impact thresholds use hysteresis; flakes slide and hop. The excess above about one local monolayer stays heaped (drifts), only the bottom layer lies flat. Seams catch flakes three ways: windward up-steps (a corner wedge that fills up), lee bands (shear × 0.2, caught only where room is left, so the line breaks up and stays below half the windward line) and lifted edges. Loose glitter leaves over the top edge onto the desk, or onto a catch sheet for tidy makers. |
| D6 | **Rendering** is a new small `glitter` pass with four tiny programs. PIECE_FS is never grown. Explicit flakes are instanced; fine ones are shaded once per instance, chunky ones (≥ 10 px on screen) per fragment with a cupped normal. All flakes are lit by the rig lights and by **the shared default room** (render-environment tab, `ROOM_ENV_DEFAULT`, a baked texture in PassContext), with holographic diffraction. Fine held glitter is drawn procedurally from the count grids, with a binomial statistical path below one pixel per cell. Glints stay HDR into capture. Deposit height goes into the height buffer, so later pieces drape over glitter. |
| D7 | **Animations** run in uidesign's `vp-fx` FxLayer (`app/src/fx/overlay`): grains fall while pouring; blown flakes fly from keyframes streamed per breath. They never block input, and Less motion gives a ≤ 90 ms fade. The undo step is committed at the press (pending deposit), so end states never depend on motion. |
| D8 | **Skill uses no new channel.** Spread, Gluing, Press, Place and Tidy drive glue patchiness, flood, the second layer, pour aim, spill, clumps, tapping off, aim, breath wobble, puff coverage, seam catch, smudges and the desk share. Every option works at every one of the five levels. |

---------------------------------------------------------------------------------------------------------------------

## 1. User flow

One tool, **Glitter**, proposed key **J** (G is taken by glue: `shortcuts.ts` `TOOL_KEYS` [code]). It has three
steps shown as a **checklist** in its flyout: **Glue · Pour · Blow** (M3).
- A step gets a tick (`GLITTER_UI.stepDone`) once it has been done on this layer.
- **The tool never switches tabs by itself.** It moves on only when the user starts the next action (presses Pour,
  starts a pour drag, presses Blow or B) or clicks a tab. A glue shape drawn in three strokes therefore costs no
  extra clicks, and pouring twice or blowing twice just works.
- Each step also works on its own: you can pour without glue, or blow any glitter.

### 1.1 Glue first

The Glue tab reuses the glue brush and glue layers. The default glue is **White glue** ('pva', grab 1). The other
chips are Glitter glue, Glue stick and Spray; `GLITTER_GLUES` sets the chip order, and every paintable glue stays
reachable.

| Mode | Gesture | Result (GlueLayer) |
|---|---|---|
| **Brush** | Drag, as with the glue tool. Size is 0.5-40 mm (default 4 mm: the real postcard strokes are 1-2.5 mm [photo #1-5]). | strokes, `source:'brush'` |
| **Shape** | Drag out one of the shape tool's outlines (rectangle, ellipse, star, heart and so on). | `areas` (filled rings), `source:'shape'` |
| **Words** | Type the words in the flyout, set **Letter height** (6-60 mm, default 15 mm; neat-or-messy does not apply, so it is a plain size slider), then click where they go. A **ghost preview** of the glue letters follows the pointer before the click (L6). The skeleton font (`fonts/skeleton.ts` getSkeleton/sampleStroke [code]) writes them as glue strokes. Stroke width defaults to 2 mm. | strokes, `source:'words'` |
| **On a piece** | Click a piece or a cut-out lettering layer, or use **Glue the selected piece** (a flyout button and a context-menu item, so there is a keyboard path, L5). Choose **Cover it** (its cut outline, inset 0.3 mm) or **Outline it** (a band 3 mm wide just inside the outline). | `areas` or strokes in the HOST's local px, `host:{id}`, `source:'cover'/'outline'`, plus `sourceRef: {pieceId, ringHash}` (M8) |

- **Glue on a piece follows it.** It moves, rotates, scales and restacks with the piece, and is deleted with it, in
  the same undo step (engine/glueHost.ts `effectiveGlueMatrix`).
- Words clicked onto a piece are hosted by that piece in the same way.
- **When the glue is put down,** a new glue layer is pushed on top, as `startGlue` does today
  (`Viewport.tsx:384-405` [code]). Strokes made while the same glue layer is selected add to it.
- **Freshness:** glue that has never had glitter poured on it is "fresh"; `glittered` is unset. "Shake over the glue"
  targets fresh glue.
- **Wetness:** glue layers have no glue clock in v1 (markdesign: glue layers are neither movers nor targets). Glue
  painted for glitter stays open until glittered (open question Q2).
- **Cover it follows its source (M8).** A Cover it or Outline it area keeps `sourceRef` = the piece id plus a hash of
  its cut rings. When the rings change (a text edit, a re-cut, a style switch that changes the outline), the area is
  re-derived from the new outline at once, because the glue has not been glittered yet. If it has been glittered,
  the panel offers **Pour and blow again**. The "Pieces changed" chip compares ring-geometry hashes, never
  `BuiltPiece.version`, so a style switch that leaves outlines alone never shows it (test).
- **Bare glue shows as glue (R14).** Where glitter is patchy, the glue under it is drawn by the real glue-layer path,
  so it is a clear glossy film that slightly darkens and saturates the paper. The glitter pass never tints it.
  - Skinned and starved patches are smoothed blobs, or streaks along the stroke, never thresholded grid noise.
  - Daycare flood is a glossy halo 0.5-1.5 mm wide beyond the lines.
  - The prototype's flat pink maze-like channels came from a stand-in, and the calibration harness must use the real
    glue path.

### 1.2 Pour

| Control | Default | Meaning |
|---|---|---|
| Colour chips | Gold (last used is remembered for this session; `toolPrefs` is in memory, L9) | 12 colours + "Any colour" + two mixes (§6.6) |
| Flakes | Fine | Ultrafine · Fine · Medium · Chunky · Mix (Small and Extra chunky are in the properties panel) |
| Amount | 2 | Slider from "A pinch" (0.6) to "Loads" (6). The value is flake layers left at the stream centre by one pass at 60 mm/s; `pourRateFor()` converts it. |
| Stream width | 10 mm | Ranges from 4 to 30 mm. |
| **Shake over the glue** | (button) | One click pours over all fresh glue the way a hand shakes a jar (R12, `mode: 'cover'`). The path follows an offset of each glue outline 3-6 mm outside it, plus a fill inside. It has low-frequency wander, dwell variation, rounded turns and a stream width varied ±30 %, with coverage capped at the glue offset. Revision 1 used a bounding box at 1.5× and a machine raster, which gave rectangles. The halo rule stays (×10 fall within about 3 flake widths, [photo #18]). |
| **Pour along the glue** | (button) | For lettering and thin lines (`mode: 'outline'`): the stream runs along each glue line, offset inwards by half the stream width, the way people pour into a glue line. |

Both auto paths are resolved to points when the action is committed, so a replay never re-derives them.

- **The pour gesture.** Drag over the card. Grains fall from the pointer. Holding still pours more: the tool adds a
  path point every 100 ms while held, and the dwell integral in `simulatePour` counts it.
- **Keyboard pour (L5).** With the card focused, the arrow keys move the pour point (1 mm steps, 5 mm with Shift)
  and holding Space pours.
- **Undo.** One gesture is one undo step: "Pour gold glitter".
- **Which layer receives it.** The pour goes into the selected glitter layer if one is selected; otherwise it creates
  a new one, on top.
- **Spill is not a slider.** It comes from the Place skill: stream wander, the outer halo and clumps (§8). The halo of
  bouncing flakes is always present: it falls about 10× within about 3 flake widths [photo #18].
- **Pouring off the glue** is allowed. A status line warns once: "No fresh glue here: the glitter will not stick. Put
  glue down first, or pour anyway."

### 1.3 Blow

| Control | Default | Meaning |
|---|---|---|
| **Blow** (or **B**) | (button) | Runs the default plan (`defaultBlowPlan`, `BLOW_PLAN`): **2-4 sweeping breaths** on an A6 card and never more than 6 on any card (H2, M4; research: one normal breath clears heaped excess over about 15 cm, and a blow is 2-4 puffs of 0.3-0.5 s). Each breath is 0.45 s and sweeps across one 40 mm row of the loose glitter's footprint, from upwind (apex 40 mm upwind), extended downwind to the card edge with an 8 mm margin; odd rows are staggered. The sim expands a breath into stations every 16 mm (≤ 24). A sloppy sweep covers `puffCoverage` of the width, and each breath carries a seeded wobble of aim, apex, spread and steepness (`wob`, scaled by `BLOW_PLAN.wobble` 0.5). Breath time `blowSeconds` = n·0.45 + (n−1)·0.2 s: 1.9 s for 3 breaths. |
| Strength | Normal | Gentle 6 · Normal 12 · Hard 25 m/s at the mouth. These lie inside the measured 6-64 m/s range for breath at 25 mm from the lips, whose mean is about 12 m/s [src Geoghegan 2017]. |
| Blow towards | **The top** | 8-way dial plus free angle. "The top" means up the screen; the angle is converted from screen to canvas through the view. |
| Aimed blow | (drag on the card) | Press where the breath meets the card, release where it should go: one puff per drag. A drag gesture is one undo step. |
| **Blow again** | (button) | The same as Blow, on what is left. Its undo label is "Blow again". |
| **Tap off the extra** | (button) | Tips the card in the blow direction: heaped loose glitter slides off. |

- **Physics.** A flat flake on bare paper needs about 8 m/s of breath to start moving; a heaped or tilted one needs
  about 4.5 m/s. A Normal breath carries flat flakes about 80-100 mm, so the rows overlap.
- **Seam catch.** Fine flakes stop at a card-thickness step. Chunky ones mostly ride over (§3.2).
- **Where blown glitter ends up.** It goes off the far edge onto the desk. Glitter hands the workspace one
  `deposit()` event per ink when the step is committed (`deskDeposits`, `DESK_HANDOFF`): count ≤ 400 per event,
  flake size, colour, the edge mask of the card edges crossed (1 top, 2 right, 4 bottom, 8 left) and the mean
  downwind direction. The workspace scatters the specks in its 40 mm band and owns Tidy up (keeps 30 %) and export.
  A tidy maker blows most of it onto a catch sheet and pours it back into the jar (`deskShare`).
- **Never blocked (H2, M4).** Pressing Blow commits the undo step "Blow" at once, with a pending deposit. The worker
  streams one `breath` message per breath, so flakes visibly move ≤ 400 ms after the press. A second action queues
  behind the running job; only undoing that same step (or Stop) cancels it. Undo therefore removes the blow, never
  the pour before it. While it runs, a "Blowing…" chip shows and the viewport uses uidesign's 'progress' cursor. The
  first visible change is the breath cone, drawn at once on the press; flakes start moving with the first streamed
  breath, ≤ 400 ms after the press.
- **Wet glitter never moves.** It is held by more than 1000× the force a blow can apply [src research §2.1]. A Hard
  blow can lift flakes off skinned (almost dry) glue spots.

### 1.4 Undo granularity

| Step | Undo label | Dry fit / Stuck down | For keeps (hardcore) |
|---|---|---|---|
| Glue stroke / shape / words / on a piece | existing glue labels; "Glue for glitter" | ordinary | the glue clock does not apply to glue layers in v1, so ordinary |
| Pour gesture | "Pour gold glitter" | ordinary | **"Tipped off the loose glitter"**: a new step that moves every loose flake of the layer to the desk; held glitter stays |
| Blow / aimed blow / Blow again | "Blow" / "Blow again" | ordinary | refused: "For keeps: blown glitter can't be put back." |
| Tap off | "Tap off" | ordinary | refused |
| Colour or size change | "Change glitter colour/size" | ordinary (render-only palette edit) | refused: "For keeps: glitter that is down stays the colour it is." |
| Pour and blow again (was "Redo the glitter", L1) | "Pour and blow again" | ordinary | allowed (it is a new physical act) |
| Delete layer | "Delete" | ordinary | first delete = **Brush off** (a residue stays, the layer is renamed "… (brushed off)"); a second delete = **Pick out the last bits** (layer removed) |
| Delete a glue layer that holds glitter (L12) | "Delete" | the held glitter hides with its glue; undo restores both | the held glitter goes **with** the glue in the same step, with the shake-off animation; status "For keeps: the glitter on that glue came off with it." |

- In the glued modes (Stuck down and For keeps), deleting a glitter layer is "Brush off". In Stuck down, ordinary
  undo restores it.
- **For keeps goes through markdesign (M1).** markdesign's For keeps undo is an `UndoOverride` (`keepsUndo.ts`) with
  `invertPhysically`, `keepsBarrier` and `startKeepsRun`; it is not a generic merge for glitter.
  - Glitter registers its inverses there (`GlitterKeepsRegistration {kind: 'glitter', inverse: glitterKeepsInverse}`),
    a registry markdesign's M1-core role adds.
  - The inverse of a pour is `{apply}`: a new committed step "Tipped off the loose glitter".
  - Blow, tap, brush-off and recolour return `{refuse: reason}`. markdesign **skips** a refused step with
    `status.keepsSkipped` ("For keeps: blowing can't be undone, so it was skipped."). It never turns it into a
    barrier that blocks undo of older steps.
  - markdesign tests: undoing past a blow skips it and reaches the pour; a refused step never blocks older ones.

---------------------------------------------------------------------------------------------------------------------

## 2. Data model

### 2.1 GlitterLayer (model/types.ts)

`GlitterLayer = LayerBase & { kind:'glitter' } & GlitterLayerFields` (contract §5). Its fields:

| Field | Content |
|---|---|
| `v: 1` | The format version |
| `palette` | ≤ 16 inks, each a colour plus a size and an optional mix |
| `actions[]` | ≤ 400 entries: `pour {seed, ink, mode ('path', 'cover', 'outline'), path (x,y,t mm/ms, ≤ 512 points), widthMm, rate}`, `blow {seed, puffs[] (≤ 6 breaths, each with an optional sweep end bx/by and wobble wob, resolved incl. skill jitter), strength, how}`, `tap {seed, dir}`. Each action also stores the `fieldHash` of the input it ran on (H4). |
| `depositId` | The GLD1 asset, or null (pending while a blow runs) |
| `refs[]` / `refPoses[]` | Index 0 is '@card'. Index 1 '@desk' is reserved and sim-internal only: no flake in a deposit ever points at it (H5). Each other ref has its pose at deposit time (x, y, rot, scale, flip, geometry key). At most 255 refs, because the trap owner is a u8; the encoder asserts (L2). |
| `variant` | A render-hash salt. A copy gets a new one, so copies are imperfect. |
| `seq` | The PeelState seq at deposit time |
| `stats` | |
| `brushedOff?` | |

Other model rules:

- **Factory.** `createGlitterLayer` gives an identity transform, elevation 0 and the name "Gold glitter". The transform
  is not editable: canRotate, canScale and move are all false, as for glue. Trying to drag it shows "Glitter stays
  where it landed. Blow it, tap it off or brush it off."
- **Hit test (H3).** A glitter layer is hit like `hitGlue`, never by its flake bounds: strays, seam lines and desk
  hand-offs stretch bounds over the whole card, and a glitter layer usually sits on top.
  - Only **held** flakes on the layer's own glue count. They are rasterised into a 1 mm occupancy grid at deposit time.
  - A click hits when ≥ 30 % of the cells within 2 mm are occupied.
  - Strays, trapped seam flakes and anything on the desk are never hittable.
  - Test: a click on a bare piece under a stray patch selects the piece.
- **Outline** (selection box) uses the same occupancy grid.
- **Seam.** `normalizeGlitterLayer` (contract) guards every field and is called from `normalizeProject`. It does no
  migrations.

### 2.2 GlueLayer additions

| Field | Content |
|---|---|
| `areas?: GlueArea[]` | Filled rings in glue-local px, or host-local px when hosted. A pure area painter is added to `glue/strokes.ts`, giving the same StrokeMap channels as a stroke: R under, G visible glue, B bead, A gel. |
| `host?: {id}` | Strokes and areas are in host-local px; the glue draws with the host's current matrix. |
| `source?` | 'brush', 'shape', 'words', 'cover' or 'outline' |
| `glittered?` | The seq of the first pour over it |
| `sourceRef?: {pieceId, ringHash}` | For Cover it / Outline it: which outline the area came from (M8) |

### 2.3 Deposit = stored result (GLD1 asset)

| Part | Content |
|---|---|
| Header | 24 B |
| Per group | 12 B: ref, counts |
| Explicit flakes | 12 B each: x, y int16 at 0.01 mm (±327 mm: every card preset, max 210 mm, fits; revision 1's "covers A3" claim was wrong, and the encoder now asserts instead of clamping, L2); rot u8; tilt u8 (sqrt-mapped); azimuth u8; class+jitter u8; ink+variant u8; state(4 bits)+moved(1)+stack(2) u8; z u8 at 5 µm; owner u8 (asserted ≤ 255) |
| Fine grids | Held flakes finer than 0.6 mm, as counts 0-15 per 0.25 mm cell (4 bits). The lattice is fixed and anchored at the ref's local origin, so extending the glue never shifts flakes; this fixes the stroke-map-origin anchoring noted in code-map §2.3. Flake j of cell c is regenerated at draw time from hash(variant, ref, cell, j). |

**Storage and caching.**

- **The asset.** It is stored as `assets/<id>.glitter` with mime `application/x-gluesday-glitter` and AssetKind
  'generated' (width and height 0). It is deflated by zip (level 6 for non-images [code]). `referencedAssetIds` must
  list it [code: zip.ts], otherwise it is dropped on save.
- **The id is the content hash** (`depositId`: 'gd' + 16 hex), so identical deposits share one asset.
- **DepositCache** is an LRU of 8 decoded deposits plus their GPU textures. The immer store holds only ids, typed
  arrays are never mutated, and an undo swaps the id. A small history diff is enough, because only the id and the
  `actions` tail change.
- **Memory.** The last 20 deposit versions per layer stay in memory. An older history step whose deposit was evicted
  regenerates it by replaying `actions` on that step's project snapshot.
- **Replay is exact only on the same field (H4).** The sim input is packed only from **full** builds at the fixed
  0.25 mm field scale, never from a half-scale preview or a stale `builder.latest()`: the packer awaits
  `engine.ensure(id, {full: true})`. `fieldHash` (the hash of the packed input) is stored with each action.
  - On regeneration, a matching hash gives identical bytes (G-D1).
  - A different hash marks the step "needs Pour and blow again" and keeps the saved deposit, if one exists. It never
    silently produces different glitter.
- **History assets.** historydesign's `planTrim` (picture budget 8 MiB) may drop a deposit that only history needs.
  The deposit is registered with historydesign as a **regenerable** asset (`neededAssetIds` lists it with
  `regen: 'glitter-replay'`), so trimming it never ends the history side; it is replayed on demand under the H4 rule.

**Flake states** (contract `FLAKE`):

| State | Meaning |
|---|---|
| `held` | Wetted into glue |
| `heldBead` | Caught on a wet squeeze-out bead or exposed sticker adhesive |
| `rest` | A flat stray |
| `heap` | Loose and piled |
| `trapUp`, `trapLee`, `trapLift` | Caught at a seam; `owner` is the ref of the piece whose edge caught it |
| `heldWeak` | On skinned glue |
| `desk` | Sim-internal only: flakes that left the card. They are counted into the workspace hand-off and never written to the deposit (H5). |

### 2.4 Size budgets (contract `GLITTER_LIMITS`, `BUDGETS`)

**Worked examples.**

| Case | Flakes | Storage |
|---|---|---|
| A6 lettering, 600 mm² of glue, Fine 0.38 mm | 8.5 flakes/mm² held ≈ 5k flakes | grid ≈ 4.8 KB |
| The same lettering, Ultrafine | ≈ 18k flakes | the same grid size |
| The same lettering, Chunky | ≈ 300 explicit flakes | 3.6 KB |
| A 50 × 50 mm patch, Fine | 21k held | 20 KB grid |
| Loose and caught glitter after a blow | typically 1-4k explicit | ≤ 48 KB |
| The desk | not stored: workspace events (≤ 400 specks per ink per step) | 0 |

**Caps.**

- 40k explicit flakes per layer and 60k per card (the instancing cap; research gives 30-60k [est]).
- Sim parcels: `parcelCapFor(poured area)` = clamp(⌈area·4⌉, 60k, 200k) (M5), derived from the footprint instead
  of a fixed 60k that silently truncated big pours. Heaps are consolidated per 1 mm block, ink and host after every
  pour (`consolidateHeaps`). Anything still over the cap is counted (`dropped`), and the status says so
  (`status.tooMuch`), never silently.
- Deposit asset: ≤ 150 KB typical and ≤ 600 KB at the caps (deflated).
- Decoded memory: ≤ 8 MB per layer on the CPU and ≤ 4 MB of instance data per card on the GPU.

---------------------------------------------------------------------------------------------------------------------

## 3. Deterministic simulation

### 3.1 Inputs (`GlitterSimInputPacked`, built on the main thread in ≤ 4 ms, packed losslessly as transferables)

- **The field.** Built in the worker on a 0.25 mm lattice over the region of interest: the loose footprint plus the
  card downwind, capped at 32 MB. Surfaces are applied in draw order, so the later (higher) surface wins.

| Source | What it gives the field |
|---|---|
| **Pieces** | BuiltPiece rings via `packRings` [code: protocol.ts:21-54], rasterised with `glue/sdf.ts rasterizeRings`. Top height comes from contactdesign `PieceContactInfo` (`contactElevMm` + thickness), so steps equal `lowerStepMm`. `host` is set to the piece's ref. |
| **Glue layers** | `buildStrokeMap` G channel and the new area painter. `wet = GLITTER_GRAB[type] × G`, set only where the glue is exposed (no later piece above it). A glittered glue cell starts with capacity reduced by its bed (lower glitter layers count too); loose flakes on a bed use `CLING_MULT.glitterBed`. |
| **Wet beads** | Pieces glued with wet glues (pva, glitter-glue) where `effectiveWetness(mode, maker.glueWet, clockWet)` ≥ 0.25 (markdesign) get a 0.5-1.5 mm bead band just outside the edge: the `bead` flag, held by that piece. |
| **Lift** | BuiltPiece `fields.A` and the edges role's lift mask. Where an edge lifts ≥ 0.1 mm, the cells just outside it get `liftMouth` with owner = that piece. |
| **Stickers** (sticker designer) | Face cling 0.6; edge step 0.07-0.1 mm (puffy 1-3 mm) [src sticker-research]. Exposed adhesive at lifted sticker edges and adhesive bleed set `bead`. A glitter sticker's own glitter never sheds. |
| **Paper cling** (`CLING_MULT`) | paper 1; fibrous 4 (torn-edge fringe band, felt, cotton wool) [est 3-5×]; foil 0.8; sticker face 0.6. Paper roughness raises the threshold [src Raupach 1993]. |
| **Skill faults** | `applyGlueFaults`: smooth 2 mm patches of skinned glue (wet × 0.15) and starved glue (none). |

- **Pour paths, blow breaths and the action seeds** come from the recipe.
- **Full builds only (H4).** Every surface is taken from a full build at the fixed field scale; see §2.3.

### 3.2 Rules (contract §7-§9; numbers marked in the contract)

**Threshold.** τc = μ·ρ·g·t·(1+a), with μ = 0.35 and per-flake cling a ~ LogNormal(median 0.3, σ_ln 0.8) [est from
src Shao & Lu 2000; Esders 2023; Matsusaka 2010].

- Flat PET flakes have a median of 0.31 Pa (u\* 0.51 m/s).
- Heaped or tilted flakes start at 0.3 τc ≈ 0.09 Pa.
- A moving flake stops below 0.65 τc, the impact threshold of about 0.8 u\* [src Kok 2012].
- Weights: 0.69 Pa for 50 µm PET and 0.59 Pa for 25 µm aluminium [src McCrone, verified].

**Puff field.**

- Umax = U0·min(1, 5.8·d/s), with d = 10 mm [src Pope/Hussein jet decay].
- Half-width b = 0.27·s + 10 mm (lateral spread 0.27 [src Chalmers 125273]; 10 mm is the jet width where it meets the
  card [est]).
- U = Umax·exp(−ln2·(n/b)²), with the flow direction radial from the apex.
- τ = Cf·½·ρ·U², with Cf = 0.0075 [est].
- Steep (low-skill) puffs act as an impinging jet: calm at the centre, a ring peak at 1.5 d, then radial outflow
  [method src Phares 2000].

**Breaths and stations (revision 2).** A breath sweeps: `expandBreath` turns one breath from (x, y) to (bx, by) into
stations every 16 mm (≤ 24). Each station is a puff with the per-station wobble applied deterministically. Stations
where no loose parcel can move are skipped exactly: the check uses the unsheltered τ, so a skip never changes the
result.

**Transport** (prototype-tuned). Each station has 20 sub-steps. Moving parcels take exponential steps with a mean of
3 mm × clamp(τ/τc, 0.5, 4); a hop (chance 0.1-0.4, rising with τ/τc) is 3× longer. A lateral jitter of σ 0.15 rad is
added. This halves the cost of revision 1's 40 × 1.5 mm and gives the same travel.

**Pour.**

| Rule | Detail |
|---|---|
| Stream | Stamps no further apart than R/2. Each carries its dwell time, so the layers at a cell are rate × Σ dt·(1 − (d/R)²)². |
| Extras | A halo (8 % of the centre level, e-folding 1.3 flake widths [photo #18]), spill and clumps (Place skill). |
| Wet glue | Captures the first layer only: p = grab², limited by monolayer capacity (`MONOLAYER_PACKING` 2.2 flake areas per unit area, so 1 − e^−2.2 = 89 % cover, prototype-tuned) [src research §2.1]. A flake wider than a cell is captured only if its whole footprint has room (`footCap`/`footTake`), so chunky flakes fill and stop. Pressing adds a partial second layer. |
| The excess (R3) | **Split by coverage, not by state.** On bare card, a 1 mm block takes flat flakes only up to `looseFlatPacking` 0.55 of its area (`looseArea`); the rest stays **heaped** (τc × 0.3, the most mobile class), and so does anything on held glitter. A heap that stops where a breath fades is a **drift**; only the bottom layer and isolated flakes become flat strays with their own cling. |
| Off the card | Counted per ink and edge into the workspace hand-off (§1.3). |

**Traps.**

| Trap | Rule |
|---|---|
| **Windward up-step** | A sliding flake at a rise h is caught with p = clamp((h/L − 0.1)/0.4) [est, research §1.5; Moffatt corner eddies]. Hopping flakes pass. The corner is a loosely packed wedge at the angle of repose and holds about 16 ultrafine flakes per mm of a 0.3 mm edge; it is full at fill 1, after which flakes ride over the pile as a ramp. A long flake fills every cell it spans. |
| **Lee band** (R6, L11) | Within 5·h behind a down-step, shear × 0.2 [src Armaly 1983]. Flakes as long as the band stick out (shelter fades with apex/w). A flake stopping there is caught with `leeTrapP` 0.12 × `seamCatch` [est, no photo: gap]. A flake that starts inside the band is hit by a gust with chance 1 − that, and then feels the full unsheltered τ, so the line breaks into clumps and gaps. The lee corner holds `leeFill` 0.075 of a monolayer, which is the critic's 0.2 rescaled for packing 2.2. A trap takes only what fits, and the rest stays heaped and moves on. Until a real seam photo exists, the lee line is gated at ≤ half the windward line (G-S2). |
| **Lifted edges** | Wedge traps: 0.6 × `seamCatch` per sliding entry. |
| **Beads and exposed adhesive** | Capture everything that touches them. |

**Other rules.**

- **Splitting.** A heap parcel that stops on bare surface gives flat strays only up to the block's flat room. Each
  stray has its own cling (× `clingScale`, which is 0.75 at God-like). The rest stays a heap. This is how strays
  **and** drifts form.
- **Consolidation.** After every pour, heap parcels are merged per 1 mm block, class, ink and host into a few parcels
  (`consolidateHeaps`). This cuts the parcel count without changing what moves.
- **Hard blows** lift flakes from skinned glue when τ > 1.2 Pa.
- **Finger smudges** (Tidy): clusters of 6-20 flakes within 1.5 mm, 5-30 mm from the pour, with 3× cling.
- **Tap off** slides that share of the heaps off the edge (prototype-tuned tilts: held fine 12° / σ 0.1 / 15-40°,
  held chunky 7° / 0.08 / 15-35°, rest 9° / 0.03 / 15-35°, contract `TILT`).
- **Off the card:** the sim keeps a per-ink count, edge mask and mean direction; the workspace scatters the specks
  (§1.3).

**Determinism and locality.**

- Every random draw is `rnd(seed, parcel id, step, slot)`. Parcels are processed in index order, and new parcels are
  appended (with child ids derived from the parent).
- With no shared capacities (no glue, no corners), dropping one parcel changes no other parcel's path (G-D2, tested).
- No `Math.exp/sin/pow/log/atan2` is used in decisions: ECMA-262 lets them be implementation-approximated
  [src ECMA-262]. The worker and the main thread therefore give the same bytes.

**Reference results, revision 2** (contract self-test, Node, unoptimised):

| Check | Result |
|---|---|
| Seam rig (fine, 0.3 mm piece edge, Weekend crafter), per mm² of band | Windward line 43.0, strays 2-10 mm below 0.95, lee line 14.3 (one third of windward), far above 1.3 |
| Per mm of edge, windward | fine 31.2, chunky 1.25 |
| Drifts after one blow | Daycare 25 % of loose off-glue flakes in heaps, Master 0 % |
| Chunky held on a 24 × 10 mm glue patch | 354 against a one-layer room of 330 |
| Locality (G-D2) | 28,379 flakes the same, 0 changed |
| Weekend crafter with a raised piece in the way, incl. seam-caught | 3.17 % |

**Retention, revision 2** (`RETENTION_MEASURED_REV2`: one default Normal blow, fine gold; 8 seeds on the 40 × 70
rig, 3 seeds on an A6 card with a 10 mm glue band):

| Level | Band (G-R9 accepts ×0.5-×2) | 40 × 70 rig | A6 card |
|---|---|---|---|
| Daycare | 8-15 % | 26 % | 31 % |
| (0.125) | — | 25.5 % | 33.5 % |
| Kindergarten | 4-8 % | 23 % | 28 % |
| (0.375) | — | 17 % | 22.6 % |
| Weekend crafter | 1-3 % | 8.7 % | 7.1 % |
| (0.625) | — | 3.7 % | 1.5 % |
| Master paper artist | 0.3-1 % | 2.9 % | 0.9 % |
| (0.875) | — | 0.72 % | 0.23 % |
| God-like (physics floor) | 0.05-0.3 % | 0.14 % | 0.05 % |

- On the A6 card the default blow is **4 breaths** (29-32 stations).
- Measured blow time in Node: 1.1 s at Daycare, about 0.77 s at Weekend crafter and 0.11-0.17 s at Master and
  God-like.
- **Calibration (G-cal, before UI hand-off).**
  - Master and God-like are in band.
  - Weekend crafter is about ×2.4-2.9 high.
  - Daycare and Kindergarten are ×2-3.5 high, with a very wide seed spread on the small rig.
  - G-cal tunes, in this order: `BLOW_PLAN.wobble`, the skill's `apexJitterMm` and `aimJitterRad`, then `puffCoverage`.
  - G-R9 is judged on the A6 card (and on the largest preset), 8 seeds; the one-seed self-test only checks that
    Daycare keeps the most and God-like the least.

### 3.3 Worker and time budget

**Where it runs.**

- `glitter/glitter.worker.ts` is a dedicated module worker. `glitter/simClient.ts` provides the job id, cancel and a
  main-thread fallback that runs the same code in ≤ 8 ms slices.
- The build worker pool is closed to piece jobs [code: protocol.ts:123-148], so glitter does not compete with layer
  rebuilds.

**Measured, not claimed (M4).** These are the prototype's `log_perf.json` numbers (Node, one thread, revision 1
rules):
- a full-card fine gold pour took 284 ms;
- a blow of 29-30 stations took 2.85 s each (5.7 s for two), leaving 174k parcels, because revision 1 split every
  stopped heap;
- a chunky blow took 0.61 s;
- the flake pass took 0.05-0.09 ms on the GPU;
- glitter-flake compiled in 179-215 ms.

With revision 2 the reference blow above runs in 0.1-1.1 s in Node, thanks to the coverage split, consolidation and
the inert skip.

**Budgets** (`BUDGETS`) on the reference machine, A6:

| Job | Budget |
|---|---|
| Pour of a 50 × 50 mm cover / a full card | ≤ 80 ms / ≤ 300 ms |
| First breath's keyframes after the press | ≤ 400 ms |
| A whole default blow, typical (≤ 25k parcels) / at the caps | ≤ 1.5 s / ≤ 4 s |
| Main thread per action | ≤ 6 ms, with no long task > 16 ms |

- **Jobs queue per layer (H2).** A new action never cancels the running one. `cancel` is sent only when the step
  itself is undone before it finished.
- The breath overlay (§7) starts at once, and flakes move as each breath's keyframes arrive, so a blow feels
  immediate even while the worker runs.

**Output.** The worker streams a `breath` message per breath (keyframes for ≤ 16k moved parcels × 12 keyframes, as
int16), then `done` with:
- the deposit bytes;
- the refs and poses;
- the stats;
- the desk hand-off (`GlitterDeskDeposit[]`);
- the `dropped` count.

---------------------------------------------------------------------------------------------------------------------

## 4. What a blow and a re-blow act on

- **Blow, Blow again and Tap move all loose glitter on the card (M2), as a real breath does.** Every glitter layer's
  deposit is decoded, and its loose flakes (rest, heap, heldWeak) become parcels again. Held glitter stays.
  - Each parcel keeps its layer. Flakes that settle again go back into **their own** layer's deposit; flakes caught
    on another layer's glue become held there and move to that layer.
  - The result is **one undo step** labelled "Blow" that swaps the deposit ids of every touched layer together.
  - The jobs of all touched layers run as one queued job.
  - A per-layer blow ("Blow only this glitter") exists only in the layer's context menu, if at all; it is not in the
    flyout.
- **Caught flakes** are released only if the new flow turns away from the wall they lean on
  (`trapReleases(settle dir, flow)`, dot < −0.3).
- **The field is rebuilt from the card as it is now** (full builds, H4). A piece moved since the last action
  therefore traps new glitter at its new edges.

---------------------------------------------------------------------------------------------------------------------

## 5. Later changes beneath: keep, follow, shed, release (never an automatic re-sim)

### 5.1 Ref change classes

Each ref's current pose is compared with `refPoses`:

| Class | Condition |
|---|---|
| `gone` | The layer was deleted or hidden |
| `reshaped` | Scale, flip or geometry key changed. This matches markdesign "replace". |
| `moved` | x, y or rotation changed |
| `same` | Otherwise |

**Counted.** A change is counted when markdesign has a peel event of that mover with seq > the layer's `seq` and
`isCounted(e, st)`: m 's', or a dry-fit event with seq ≤ include. Without peel data the change is uncounted.

### 5.2 Display rules (`resolveFlake`, contract §11; tested)

| Flake | Dry fit (or uncounted) | Stuck down / For keeps (counted) |
|---|---|---|
| Held (glue, bead) | follows its glue and its glue's host | follows; with a gone host it goes too |
| Resting/heaped on a moved piece | follows the piece | sheds `shedShare` (0.6-0.9 by Tidy) at its OLD canvas position as strays on what is under it; the rest stays on the piece |
| Caught at the edge of a piece that moved or was removed | hidden: the trap never was | stays where it is as a flat stray, a glitter outline of where the edge was (half of the lifted-edge flakes go with the piece) |
| On a deleted host | hidden | falls where the host was (`dropOld`) |
| On a reshaped host, outside its new outline | hidden | falls (`dropOld`) |

- The uniforms come from `PeelEvent.sd` (the latest counted event of that mover) and the flake id, so shedding is
  seeded and stable.
- Glitter left behind shows only in the glued modes, which keeps Dry fit clean, as markdesign intends.
- **Brush off** keeps a state-specific share (contract `BRUSH_OFF_KEEP`): about 4 % of held glitter, 25 % of
  windward-caught and 50 % of wedged flakes. What comes off is handed to the workspace desk like a blow; Tidy up is
  the workspace's (it keeps 30 % of desk glitter).
- **Glitter under a later piece (M7).** Heaps and seam lines poured before a piece or sticker was laid over them
  should telegraph through as bumps. contact's render-under looks only at lower piece bounding boxes, so glitter asks
  contactdesign for a **"debris under"** input: a per-card height map at 1 mm built from the deposits' occupancy
  grids (heaps and seam lines), added to `hread` in the overlap pass. Glitter produces it; contact's render-contact
  role consumes it. The test is a 50 mm vinyl sticker laid over a Daycare seam line, which shows a ridge of
  ≥ 2 L* along the line.

### 5.3 Z-order invariants

- **Each flake is depth-tested** against `hread` at the glitter layer's draw and discarded if the surface there is
  more than 0.02 mm above its host's top. Windward-caught flakes sample 0.5 apex upstream of their centre, away from
  the wall they lean on.
- `hread` is refreshed after every piece and every glue/tape layer [code: Renderer.ts:1209, :1649]. A piece moved
  later onto glitter that lies on a lower surface therefore hides it, wherever the glitter layer sits.
- **Restacks.** When a host is restacked above its glitter layer, the glitter layer moves to just above it in the same
  undo step. If the user explicitly moves the glitter layer down, the user wins. Hosted glue layers stay directly
  above their host.

### 5.4 Recompute vs keep

The default is **keep**. Recompute is explicit: **Pour and blow again** in the properties panel replays all actions
on the card as it is now, as one undo step.

When hosts changed since the deposit, the panel shows a quiet chip: "Pieces under the glitter changed. Pour and blow
again?" It is never automatic. The test compares ring-geometry hashes (M8), so a style switch, a reprint or a rebuild
that leaves the outlines alone never shows it.

---------------------------------------------------------------------------------------------------------------------

## 6. Rendering

### 6.1 Pass and programs

**The pass.**

- New: `glitter/render/glitterPass.ts`, implementing `GlitterPassApi {drawGlitterLayer(ctx, layer, rl, hw), warmUp,
  dispose}`.
- The Renderer branch in drawScene: `kind === 'glitter'` → restore, draw colour, draw height into `f.hw`, restore,
  `copyHeight`. This mirrors the glue branch [code: Renderer.ts:1195-1211].

**Four small programs**, each with one fragment output, never PIECE_FS:

| Program | Purpose |
|---|---|
| `glitter-flake` | Instanced explicit flakes; instance data in an RGBA32F NEAREST texture via texelFetch, `drawArraysInstanced(TRIANGLES, 0, 6, n)` on `kit.quadVao` (the CaptureStage.ts:396-415 precedent [code]) |
| `glitter-grid` | Procedural fine glitter over each grid's bounding quad |
| `glitter-flake-h` | The height variant of the flake program |
| `glitter-grid-h` | The height variant of the grid program |

**Compiling.**

- No `getExtension` after compiles start.
- **When they compile (L4).** Revision 1's "idle-compiled after the first frame" path no longer exists: since CP-10,
  idle programs compile only when wanted. The programs compile:
  - when the Glitter tool is **first selected**;
  - or when a project with a glitter layer opens.
  - They are never on the warm-up critical path of a glitter-free card.
  - Until they are ready, the capture "Preparing…" chip shows (capture §6.2 rule), exports wait, and the viewport
    shows the glitter on its next frame.
  - Measured: glitter-flake compiles in 179-215 ms (budget ≤ 250 ms).

**Draws into acc** enable only the colour attachment [rule].

**Height** is the deposit height above the host's top (stack × 0.03 mm, caught flakes up to 0.3 mm, held 0.02 mm),
written into the height buffer. Later pieces and stickers therefore drape over glitter through contactdesign
`render-under`. Glitter poured before a sticker makes bumps of radius r ≈ (18·D·δ²/Γ)^¼ [src sticker-research].

### 6.2 Explicit flakes: tilt distribution and per-instance shading

| Population | Tilt |
|---|---|
| Glue monolayer | half-normal σ 8° (fine) or 4° (chunky), plus 5 % at 15-35° |
| Heaps | σ 17°, 3 % on edge |
| Strays | σ 6° |
| Windward-caught | 50 % leaning 30-80°, with the normal facing upstream |
| Lee | σ 10° |
| Lifted | σ 20° with 20 % at 30-60° |

These are [est, research §3.2], contract `TILT`. Only a few percent sparkle; the rest read as coloured grit.

**Shading.**

- **Fine flakes** have one normal, so the whole glint is computed once per instance. The prototype drew 6 vertices
  per instance, which ran the vertex shading 6× (M5). The build therefore runs a per-instance pass instead: a
  1-texel-per-flake bake into an RGBA16F texture, redone only when the scene re-renders. The flake draw reads that
  texel. The fragment shader only rasterises the antialiased hexagon, so cost scales with instances, not pixels.
- **Chunky flakes up close (R10).** Instances at least 10 px across (`GLINT.perFragmentMinPx`) are shaded **per
  fragment** with a seeded cupped normal (2-4° across the flake) and a faint bright or dark rim at the cut edge.
  Then a 1.57 mm hex at 20 px/mm shows a partial, edge-to-edge glint like real chunky glitter [photo #22] and never
  reads as a flat grey hexagon. The cost scales only with on-screen chunky pixels (gate G-R7).
- **Per rig light** (up to 4, `rigDir` for direction and falloff, `u_lShp` for angular size; [code: rig.ts]):
  - H = normalize(L+V) and δ = 2·angle(n, H).
  - Lobe σR = sqrt((α/2)² + (2σf)² + fp²).
  - Radiance = F·E/(2πσR²)·exp(−δ²/2σR²), which is energy-conserving (tested: it integrates to F·E).
  - σf = 1.5° (+1° in wet glue); F = fCoat + fMetal·tint (0.05 + 0.75; dyed coat 0.03); fp is the footprint
    widening for flakes under 3 px (1.5°, min 1.5 px, prototype-tuned) [src Chermain 2021].
- **Room reflections are not optional (R1, R2, M6).** Each flake also mirrors **the shared default room**
  (`ROOM_ENV_DEFAULT`), owned by the render-environment tab:
  - ceiling 1.5, structure 1.4 (ceiling lamp and window structure within 10-20° of straight up);
  - the camera's or photographer's dark silhouette at the view direction, strength 0.93 and σ 0.24 rad;
  - ambient 0.22 / 0.22 / 0.235.
  - It reaches the glitter pass as a small baked texture with `u_envM` in PassContext. This brings revision 1's
    "later" item forward: an order-2 SH cannot hold a 14° dark patch, and without it most off-mirror flakes come out
    bright and the bed reads as pale sand.
  - The same room lights foil, gloss vinyl and gel stickers, so there is one camera-darkness value for both features.
  - This is a prerequisite owned by the render-environment tab. Until it lands, G-R5 and the sticker G4 are expected
    to fail and are reported, not tuned around.
- **Body** = dye × 0.1 × `shIrr(n)`, plus the room term above.
- **Colours tuned for a dark-enough bed (R1):**
  - gold glint `#f0b030`, body `#a8741a`;
  - holo-silver body `#8a8c94`;
  - holo-gold glint `#f4c860`, body `#8f7034`.
  - Targets under the default rig (G-R5): p5-p95 ≥ 4 stops; bed median / white paper median 0.20-0.35; gold sRGB B/R
    0.15-0.25.
- **Self-shadow:** an 8-step march in the vertex shader over `u_height`, towards each light, reaching ≤ 3 mm.
- **Wet glue.** Flakes in thick or flooded glue are dimmer and sunk: F × (1 − 0.3·flood) and σf + wetBlur
  [src research §2.1]. The glue's own gloss comes from the existing glue layer draw underneath.

**Glint density check** (contract `glintShare`). Take a lobe above 2× paper white, one 45° lamp and the camera
overhead. About 4.5 % of glue-held fine flakes glint on the far half of the card and about 0.4 % at the centre.
Research says only a few % sparkle.

**Calibration targets.**

- The GT postcard scans show about one glint per 1-2 mm of stroke under scanner light [photo #1-5].
- Glint geometry: with the overhead camera and lamps at 20-68° elevation, glints come from tilted flakes, not flat
  ones [code: sceneData; mechresearch R-23].

### 6.3 Holographic and iridescent

**Holographic** (25 µm aluminium with an embossed grating, period 0.5-1 µm [src McCrone]; here 0.7-1.0 µm, per flake
from `vari`):

- The first order follows the grating equation λ = d·|(L+V)·g| [src Stam 1999; GPU Gems ch. 8], with efficiency 0.3
  [est 0.2-0.4] and a weight across the grooves.
- The colour comes from a cheap spectral ramp (`spectralRgb`).
- The zero order gives a silver mirror glint as well.
- Gate G-R6 requires ≥ 3 hue bins among glinting holographic flakes under one light.

**Iridescent and Snow white:** a thin-film tint shift with angle. The default is a two-colour lerp by cos θ; the
fuller method is Belcour & Barla 2017 [src].

### 6.4 Fine held glitter (grids)

**Zoomed in** (cell ≥ 1 px): `glitter-grid` evaluates the 3×3 neighbouring cells, each with ≤ its count of hashed
flakes (position, tilt and rotation from hash(variant, ref, cell, j)), using the same lobe per pixel.

**Below one pixel per cell:** a statistical path. Each pixel's expected glint energy is drawn with binomial counting
on a fixed per-mm lattice anchored at the ref origin, deterministic per LOD [src Deliot & Belcour 2023; Zirr &
Kaplanyan 2016].

**LOD rules.**

- The LOD switch depends only on pxPerMm, never on time or interaction state.
- Glint energy per mm² stays within ±15 % across the switch (G-D5).
- At ≥ 10 px/mm the set of glinting explicit flakes is identical across zooms.
- This replaces today's zoom-dependent sub-2-px gel glitter mode for the new glitter only; the existing piece
  'glitter-glue' gel is unchanged.
- **Not prototyped yet (M5).** The prototype built only the explicit-flake program. G-render's first task is to
  prototype `glitter-grid` with its binomial far-zoom path and to measure G-D5 (frames, compile time against
  render-piece). The plan stays at four programs only if each passes its compile gate (≤ 0.25 × render-piece,
  ≤ 250 ms). Otherwise far-zoom fine glitter falls back to explicit flakes up to the instancing cap.

### 6.5 Fine vs chunky; sub-pixel

- Explicit flakes at ≥ 1.5 px are instanced hexagons. Below that they are drawn as an energy-conserving splat:
  radiance × min(1, flake area / pixel area).
- Chunky glitter keeps per-flake identity at every zoom.
- Fine held glitter uses the grids (§6.4).

### 6.6 Colours (no brand names; contract `GLITTER_COLORS`)

| Colours | Material |
|---|---|
| Gold, Silver, Red, Green, Blue, Copper, Pink, Purple | Metallic PET, 50 µm |
| Holographic, Holographic gold | Aluminium, 25 µm |
| Iridescent, Snow white | |
| Any colour | Metal tint from a colour picker |

- Tints reuse the existing `GLITTER_COLORS` hexes where they overlap [code: gluePass.ts:60-71].
- Two mixes: **Christmas mix** (red, green, and gold with 10 % chunky) and **Snowfall**.
- **Re-colouring an ink** is render-only: one undo step, refused in For keeps.

### 6.7 Determinism and no flicker

- Everything comes from deposit + variant + hash. There is no time uniform and no Math.random.
- `?ids=fixed` gives byte-identical renders (G-D3).
- **Panning (R13).** A 1 px pan changes the summed glint **energy** of every flake ≥ 1.5 px by ≤ 10 % (G-D6, measured
  per flake id above a radiance threshold, not on thresholded screen pixels). The prototype kept 41 of 45 glint
  pixels but changed some pixels by 155/255; a sub-pixel shift legitimately moves a lobe edge. Where a flake still
  flips, fp is raised for flakes under 4 px, or the splat footprint is snapped so a pan alone cannot cross the glint
  threshold.
- Interaction drops the scale to ≤ 0.5 [code]. That changes only footprint widening and splat weights, not which
  flakes glint.

### 6.8 Capture interplay and export tiling

**Capture.**

- Glints are written HDR into the RGBA16F acc. They are not clamped before capture (`GLINT.clampBeforeCapture =
  false`); on the RGBA8 fallback they clip at 1.
- Capture glow and halation are linear with no threshold, and the bright pyramid clamps at 16 [capturefinal]. Glitter
  therefore blooms in the film, phone and VHS modes with no special case.
- **Scanner mode** must give grey grit with sparse bright points, the validation target (G-R2 vs the GT postcard
  scans).
- There is no star filter. If wanted, it is an image-based capture option owned by the capture role (§13 Q9).
- **Bloom gate (L10).** Glints reach about 180× paper white, so each capture mode is checked on a glitter card:
  - in Clean, no halo extends more than 2 px beyond a flake;
  - in the camera modes, bloom comes only from the capture bloom stage, with its radius and clipped-pixel share
    inside the capture role's limits (G-R8).

**Export tiling.**

- Flakes are positioned in mm. A tile draws every instance overlapping it plus a margin of one flake.
- Grid and statistical lattices are anchored at the ref origin, not the tile. LOD depends only on pxPerMm, which is
  equal across tiles. Seams are therefore ≤ 1/255 (G-D4).
- Desk glitter is the workspace's: it appears in exports only when the workspace's "Scraps in the picture" is on
  (default off).

---------------------------------------------------------------------------------------------------------------------

## 7. Animations (uidesign motion rules)

**Where they draw.**

- Both play in uidesign's FxLayer: the `<canvas class="vp-fx">` with its own WebGL2 context, in
  `app/src/fx/overlay/` (`FxLayer.tsx`, `fxGl.ts`), owned by uidesign. It is created lazily, has pointer-events none
  and needs no Renderer edits (M10).
  - Glitter does not touch those files. It asks uidesign for a small registration API,
    `registerFx(id, program, budget)`, and its effects live in `glitter/fx/{pourFx,blowFx,shakeOffFx}.ts`.
- WebGL2 points, with a Canvas2D fallback of ≤ 4000 dots.
- The scene is never re-rendered per frame: a per-frame layer change re-renders every piece [code map §8].

**Pour.**

- While dragging, grains fall from the pointer in about 120 ms and gather on the overlay in the ink's colours, density
  following the stream profile.
- On release the worker runs (≤ 80 ms). The committed deposit then cross-fades in over 150 ms as the overlay fades
  out.

**Blow.**

- The undo step is committed at the press, with a pending deposit (H2).
- A breath cone appears at once and lasts the breath (0.45 s): a soft white streak sweeping from the apex along the
  row.
- Breath keyframes arrive one breath at a time (`breath` messages). The overlay flies those parcels, about 250 ms per
  breath, with an ease-out, while the scene still shows the before-state minus the flakes in flight. The desk-bound
  ones leave the card.
- On `done`, the scene draws the after-state with moved flakes hidden (`u_hideMoved`, the deposit's moved bit) until
  the last flight lands.
- Then the overlay clears and `u_hideMoved` turns off, which costs one scene re-render.

**Delete and brush-off (M9).**
- Deleting or brushing off glitter uses a uidesign **'shake off'** outcome, requested from uidesign fx-core
  (`fx/delete/choose.ts`), played by fx-overlay.
  - The loose and brushed flakes slide off toward the downwind card edge and the desk as particles; ≤ 950 ms in all.
  - Reduced motion is a 90 ms fade.
  - uidesign and workspace skip their paper-discard scrap for glitter layers: the desk gets the hand-off events
    instead.
- In For keeps, deleting a glue layer plays the same shake-off for the glitter it held (L12).

**Rules.**

- Never blocking: a new gesture, action, undo or mode switch fast-forwards the animation to its end at once. The
  job itself keeps running in the queue.
- Durations are the same at every level; skill changes only the path (wobble, jitter), as in uidesign §4.2.
- **Less motion** (`html[data-motion="reduced"]`): no falling grains and no flight, only a ≤ 90 ms fade from before to
  after. End states never depend on motion: the deposit is committed before any animation.
- The glitter cursor is uidesign's 'glitter' kind, with glyphs per ladder step.

---------------------------------------------------------------------------------------------------------------------

## 8. Skill effects (contract `glitterSkillEffects`; no new channel, no gating)

- Inputs are the resolved per-channel ladder values, read when the action is committed and converted once with
  `ladderToResearch`.
- **The ladder is skill.ts's.** It has five levels: Daycare 0, Kindergarten 0.25, Weekend crafter 0.5, Master paper
  artist 0.75 and God-like 1. The research knots are (0,0), (0.25,0.25), (0.5,0.75), (0.75,1) and (1,1). The mirrors
  in contract §3 are deleted on merge and imported from `model/skill.ts` (H1, R9).
- **God-like makes no mistakes.** Every mistake term, its "best human" floor included, is multiplied by
  `beyondHumanScale` (1 up to Master, 0 at God-like).
- **Physics stays.** Physical limits are multiplied by `beyondPhysicsScale` (0.75 at God-like): cling
  (`clingScale`). Seams always catch some glitter (`seamCatch` ≥ 0.5).
- Revision 1's "God-like halves the remaining errors" rule is gone.
- Every effect is a look or behaviour change. Nothing is ever disabled.

| Effect | Channel | Daycare | Kindergarten | Weekend crafter | Master paper artist | God-like |
|---|---|---|---|---|---|---|
| Skinned / starved glue patches | Spread / Gluing | 30 % / 15.5 % | 20 % / 8.9 % | 4.6 % / 1.4 % | 1 % / 0.5 % | 0 / 0 |
| Flood (flakes sink and dim; glue creeps up to 1.5 mm) | Gluing | 0.6 | 0.34 | 0.04 | 0 | 0 |
| Second layer when pressed | Press | 0 | 6 % | 19 % | 25 % | 25 % |
| Pour aim wander / spill / clumps per 10 mm | Place | 6.3 mm / 26 % / 0.42 | 4.2 mm / 15 % / 0.24 | 1.05 mm / 2.6 % / 0.04 | 0.3 mm / 1 % / 0.02 | 0 / 0 / 0 |
| Heaped excess tapped off before blowing | Tidy | 0 | 0 | 42 % | 85 % | 95 % |
| Breath aim error / apex jitter / strength spread | Tidy | 22° / ±18 mm / 60 % | 15° / ±13 mm / 42 % | 4.5° / ±5.8 mm / 16 % | 2° / ±4 mm / 10 % | 0 / 0 / 0 |
| Steep breaths (radial scatter) | Tidy | 30 % | 17 % | 2 % | 0 | 0 |
| Share of each row a breath actually sweeps (`puffCoverage`) | Tidy | 80 % | 89 % | 99 % | 100 % | 100 % |
| Finger smudges per pour | Tidy | 3 | 1.7 | 0.2 | 0 | 0 |
| Blown-off glitter landing on the desk (rest on a catch sheet) | Tidy | 100 % | 100 % | 55 % | 10 % | 10 % |
| Seam catch (lee and lift chances ×) | Tidy | 1 | 0.9 | 0.7 | 0.6 | 0.5 |
| Stray cling (physics) | Tidy | ×1 | ×1 | ×1 | ×1 | ×0.75 |

**Coverage and retention gate (G-R9).** Off-glue retention after the default Normal blow, averaged over 8 seeds on
the A6 card and on the largest preset, must lie within ×0.5-×2 of the band [est research §2.5] and fall
monotonically across the five levels and the midpoints (`RETENTION_TARGETS`):

| Level | Band |
|---|---|
| Daycare | 8-15 % |
| Kindergarten | 4-8 % |
| Weekend crafter | 1-3 % |
| Master paper artist | 0.3-1 % |
| God-like | 0.05-0.3 % (the physics floor with no mistakes and cling ×0.75; revision 1's < 0.2 % was not reachable, M17) |

Measured values and the calibration order are in §3.2. The calibration constants are `BLOW_PLAN.wobble`, the skill's
`apexJitterMm`/`aimJitterRad`, `puffCoverage`, then `PHYS.clingMedian`/`clingSigmaLn`.

---------------------------------------------------------------------------------------------------------------------

## 9. Controls and UI

All text is plain words, with no brand names. Strings are in contract `GLITTER_UI`.

**Toolbar and keys.**

- The toolbar gets a **Glitter** button after Glue, and `FLYOUTS.glitter` = GlitterFlyout (Toolbar.tsx `FLYOUTS`
  [code]). `TOOL_KEYS` maps j to glitter. The hint reads "Glitter: put glue down, pour glitter over it, then blow
  the loose glitter away. It blows towards the top of the screen."
- `toolPrefs` stores glitterGlue, glitterGlueMode, colour, size, amount, width, strength, direction, letter height and
  the last words. `toolPrefs` is an in-memory store, so these are **remembered for this session** (L9). Persisting
  them is a later choice for the prefs owner.
- **Order by impact** in each tab:
  - Pour: Colour, Flakes, Amount, the two auto-pour buttons, Stream width.
  - Blow: Blow, Blow towards, Strength, Blow again, Tap off.
- **Neat on the right:** the only messy-to-neat control here is the skill itself, which keeps the app's rule. Amount
  and Stream width are sizes, not messy-to-neat controls.

**Flyout tabs.**

| Tab | Contents |
|---|---|
| **Glue** ✓ | Chips: Brush · Shape · Words · On a piece; then the glue chips, the size slider, (Words) a text field and **Letter height**, (On a piece) **Glue the selected piece**. |
| **Pour** ✓ | Colour row (12 + Any colour + 2 mixes) · Flakes chips · Amount slider (A pinch … Loads) · "Shake over the glue" · "Pour along the glue" · Stream width. |
| **Blow** ✓ | **Blow** (B) · "Blow towards: The top" dial · Strength chips (Gentle · Normal · Hard) · **Blow again** · "Tap off the extra". |

**Properties panel** (a GlitterProps section in KindProps):

- palette editing (re-colour, re-size, all render-only);
- "Pour more", "Pour and blow again", "Brush off" (glued modes) or "Delete";
- the "Pick out the last bits" state;
- a stats line: "About 5,200 flakes on glue, 140 loose, 320 caught at edges, 900 blown onto the desk."

**Other panels.**

- Layers panel: icon 'glitter', label "Glitter". Glitter writes height, so it is not in the "no height" kinds.
- The layer thumbnail is an SVG sprinkle in the ink colours.
- The context menu adds "Blow", "Pour and blow again" and "Glue the selected piece" (M10). G-ui adds them in its own
  `// glitter wave: glitter` block after the owners hand off:
  - `ContextMenu.tsx` after uidesign ui-motion-shell;
  - `layerOps.ts` (host-follow, restack) and `shortcuts.ts` (J, B) after uidesign copy S2;
  - `Toolbar.tsx`, `KindProps.tsx`, `LayersPanel.tsx`, `LayerThumb.tsx` and `PropertiesPanel.tsx` after uidesign
    ui-flat-sweep;
  - `state/store.ts` (`ToolId`) after historydesign H2.

**Accessibility (L5).**

- Every flyout control is keyboard-reachable. Blow takes Enter and B.
- **The direction dial** is `role="slider"` with `aria-valuetext` ("The top", "Top right", …). It handles the arrow
  keys in 45° steps and calls `preventDefault` on every key it handles, so the global handler never nudges the
  selection. Test: arrow keys on the focused dial change the direction and move no layer.
- Keyboard pour: the arrow keys move the pour point and Space pours (§1.2).
- Status messages go to the existing live region.
- **Usability pass (before UI hand-off).** A playwright run on the dev server (:5173, never stopped) walks the
  default path: glue a word, Pour along the glue, Blow, Blow again, undo twice, then For keeps undo. It records the
  clicks, checks that a 3-stroke glue shape costs no extra clicks (M3), and checks that every control is reachable by
  keyboard.

---------------------------------------------------------------------------------------------------------------------

## 10. Performance gates (contract `BUDGETS`, `GATES`)

| Gate | Limit |
|---|---|
| Flake counts | ≤ 40k explicit per layer, ≤ 60k per card; parcels `parcelCapFor(area)` 60k-200k with a counted, reported overflow; desk: workspace events only; grids unbounded but 0.5 B per cell |
| Sim | pour ≤ 80 ms (full card ≤ 300 ms, measured 284); first breath ≤ 400 ms; blow ≤ 1.5 s typical, ≤ 4 s at the caps (revision 1 claimed 350 ms; the prototype measured 2.85 s per pass); field ≤ 32 MB |
| Breaths (G-U1) | default Blow ≤ 4 breaths on A6, ≤ 6 on any card, breath time ≤ 2.5 s on A6; God-like never more breaths than Daycare |
| Never blocked (G-U2) | the undo step commits at the press; a second action queues; the first breath animates ≤ 400 ms after the press |
| Main thread | ≤ 6 ms per action, no long task > 16 ms; animation ≤ 3 ms per frame at 16k parcels; overlay GPU ≤ 1 ms |
| Frame | Glitter pass on scene re-render ≤ +1.5 ms at scale 1 and ≤ +0.8 ms at scale 0.5, with 60k explicit + 100k gridded flakes (inside contactdesign P6); 0 on idle frames (scene cache). Measured flake pass 0.05-0.09 ms |
| Compile | each glitter program ≤ 0.25 × render-piece and ≤ 250 ms (glitter-flake measured 179-215 ms); compiled on first tool select or when a glitter card opens; 0 % added to the warm-up critical path of a glitter-free card |
| Undo / redo | ≤ 20 ms to first frame on a deposit cache hit |
| Asset | ≤ 150 KB typical, ≤ 600 KB at the caps |

---------------------------------------------------------------------------------------------------------------------

## 11. Tests

| Kind | Tests |
|---|---|
| **Contract port parity** | The worker sim produces byte-identical settled sets and deposits to `contract.ts` on the self-test rigs (flat, seam, glue, skill ladder), on worker and main fallback (G-D1). |
| **Unit** | Deterministic math vs Math.* tolerances; the GLD1 round trip and re-encode identity; the owner and coordinate asserts; `normalizeGlitterLayer` guards; `resolveFlake` table; `glitterKeepsInverse`; `defaultBlowPlan` determinism, breath count and coverage; `expandBreath`; glint energy conservation; holographic λ in the visible range; `deskDeposits`. |
| **Sim gates** | G-S1 (wet holds under hard blows; chunky held), G-S2 (per mm² of band: windward line ≥ 5× strays below; lee line present and ≤ half of windward), G-S3 (fine ≥ 5× chunky per mm of edge by count, ≥ 3× by covered area), G-S4 (desk hand-off: one event per ink, downwind edge; no desk flakes in the deposit), G-S5 (drifts at Daycare; at Weekend crafter+ no off-glue cluster > 1 flake/mm² over > 5 mm², unmeasured until G-cal; no heap > 1 mm² on bare card at Master+), G-R9 (retention bands, five levels + midpoints, 8 seeds, A6 and the largest preset), G-D2 (locality), G-U1 (breaths), G-U2 (never blocked). |
| **Harness scenes** (`harness/scenes/glitter*.ts`, `?ids=fixed`) | glitter-lettering (words in glue, fine gold, blown); glitter-seam (fine silver around a raised star piece); glitter-ladder (the five levels side by side); glitter-holo; glitter-chunky (≥ 10 px per flake); glitter-perf (caps); glitter-scanner (scanner capture vs GT postcards); glitter-keeps (For keeps tip-off and skipped refusals); glitter-later (move and delete hosts in each mode); glitter-under (a sticker over a seam line, M7). |
| **Render** | G-D3 byte-identical; G-D4 viewport vs export ≤ 2/255, tile seams ≤ 1/255; G-D5 zoom stability; G-D6 no flicker (per-flake energy); G-R7 chunky partial glint; G-R8 bloom per capture mode. |
| **Photo-checked look** (GT real photos and scans; side-by-side review, numeric where noted) | G-R1 lettering vs scans #1-5 (solid fill, edge ragged by about one grain, no resolvable strays at Master paper artist and above); G-R2 scanner grit; G-R3 the classroom card #7 at Kindergarten (sparse specks plus a few small drifts, no sharp scatter edge, density decays over ≥ 10 mm); G-R4 pour halo #18 (≥ 10× within 6 flake widths); **G-R5 numeric under `ROOM_ENV_DEFAULT`**: p5-p95 ≥ 4 stops, bed/paper median 0.20-0.35, gold B/R 0.15-0.25, glinting share 1-8 % (#21/#22, #1-5); G-R6 holo bed ≤ 0.5 of paper. A real seam photo (plain card, glue, glitter, blow) is to be found before the lee strength is tuned (L11). |
| **UI** | Flyout keyboard paths; dial preventDefault; checklist (no auto-advance; a 3-stroke glue shape costs no extra clicks); Less motion end states; one undo step per gesture; one "Blow" step across layers; the status texts; no brand names in strings (grep gate); the playwright usability pass (§9). |
| **Model** | `CARD_LAYER_KINDS === LAYER_KINDS` (`project/history/restore.ts`); `referencedAssetIds` includes deposits; historydesign `neededAssetIds` marks deposits regenerable; undo across evicted deposits regenerates identical bytes when `fieldHash` matches and reports "needs Pour and blow again" when it differs; the hit test ignores strays; the cross-design id test (M16) covers 'glitter' in every kind list. |

---------------------------------------------------------------------------------------------------------------------

## 12. Roles and owned files

The authoritative role table, owned files, HIGH-file owners, sequencing and gates are in
**Part C (the build brief)**. In short:
- **Glitter roles own new files** under `app/src/glitter/` and `harness/scenes/glitter*.ts`.
- **Shared files are edited only after capture phase A merges and their owners hand off**, each in one
  `// glitter wave: glitter` block by the one role named in the brief's HIGH table:
  - `model/types.ts` (after contact model-mixer);
  - `project/zip.ts` (after historydesign H3a; `project/history/restore.ts` is never touched, because after Gate 0 it
    imports zip's `LAYER_KINDS`);
  - `render/contracts.ts` and `render/Renderer.ts` (after contact render-contact and uidesign render hand off);
  - `engine/Engine.ts` (after render-contact, markdesign M3b and uidesign render E1).
  - `model/factory.ts` is not touched: `createGlitterLayer` lives in `glitter/model.ts`.
- **Shared UI files** get a `// glitter wave: glitter` block only after their owners hand off (§9): uidesign
  ui-motion-shell (context menu), copy (layer ops, shortcuts), ui-flat-sweep (panels), historydesign H2 (store).
- **Files that other designs own outright are requests, never edits:**
  - uidesign fx-overlay: `registerFx` in `fx/overlay/`; fx-core: the 'shake off' outcome in `chooseDeleteOutcome`;
  - contact: "debris under", and the `glue/strokes.ts` area painter, coordinated with glue-build;
  - markdesign: the keeps registry;
  - workspace: `deposit()`;
  - historydesign: regenerable assets;
  - render-environment: the room in PassContext.

Order:
1. G-model, G-sim and G-cal start at once (contract port, the A6 calibration).
2. G-field and G-glue follow after contact S1 (render-contact: contact info) and S2 (glue-build: painters).
3. G-render follows after capture phase A merges and render-environment exposes the room.
4. G-ui and G-fx come next, after uidesign fx-overlay (FxLayer, `registerFx`) and the UI handoffs above.
5. G-modes follows after markdesign M1-core, with the keeps registry.
6. G-test runs throughout, and the playwright usability pass comes before UI hand-off.

---------------------------------------------------------------------------------------------------------------------

## 13. Open questions (with defaults)

| # | Question | Default |
|---|---|---|
| Q1 | Tool key | **J** (G is glue) |
| Q2 | Glue painted for glitter: does it dry? | It stays open until glittered (glue layers have no clock in v1). A later glue clock for glue layers would set `wet` from it. |
| Q3 | Does Blow move loose glitter of other glitter layers? | **Yes** (M2): one Blow moves all loose glitter on the card, as one undo step. |
| Q4 | Lee line strength (no seam photo yet) | `leeTrapP` 0.12 × seamCatch, `leeFill` 0.075, gated at ≤ half the windward line. Re-tune when a real seam photo is found (reference gap, L11). |
| Q5 | Defaults | Gold, Fine, Amount 2, width 10 mm, Normal, towards the top; the last-used values are remembered for this session. |
| Q6 | Which materials are fibrous (cling ×4)? | Torn-edge fringe bands and felt or cotton-wool papers if added. Tissue ×1.5, watercolour ×1.3, cardboard ×1.2, foil, vellum and glossy ×0.8. |
| Q7 | Show the "Pour and blow again?" chip when hosts change? | Yes, a quiet chip in the panel, keyed on ring hashes; never automatic. |
| Q8 | Desk glitter in exports | Off (the workspace's "Scraps in the picture" decides). |
| Q9 | A star or cross filter for glints | Not in v1; a capture-owned image-based option later. |
| Q10 | A hard blow at the apex lifting skinned-glue flakes (1.2 Pa) | On. |
| Q11 | Should Daycare sometimes blow towards the user (down the screen)? | No. Aim error and steep puffs are enough. |
| Q12 | Breaths per default Blow | 2-4 on A6, ≤ 6 on any card (one breath per 40 mm row). |
| Q13 | Camera / photographer darkness in the shared room | 0.93 strength, σ 0.24 rad, one value for glitter and stickers; the render-environment tab owns it. |
| Q14 | A per-layer Blow | Not in v1. If wanted, "Blow only this glitter" in the layer's context menu; never in the flyout. |
| Q15 | Keep the deposit when `fieldHash` differs on regeneration? | Keep the saved deposit if present; otherwise mark the step "needs Pour and blow again". Never silently re-simulate. |

---------------------------------------------------------------------------------------------------------------------

## 14. Compatibility to add later (no work now)

- **Deposit format.** GLD2 or later decoders go behind `decodeDeposit` version dispatch. `normalizeGlitterLayer` is
  the seam, called from `normalizeProject`. It keeps only the version field: revision 1's `v > 1` "shown as saved"
  path was forward-compatibility work and is gone (L7). Unknown future versions take the generic `normalizeProject`
  path when there are users.
- **Owner width.** If cards ever need more than 255 refs, owner goes to u16 in GLD2.
- **SIM_VERSION** changes. Old deposits stay as saved, and "Pour and blow again" uses the new simulation.
- **GlueLayer fields.** `areas`, `host`, `source`, `sourceRef` and `glittered` are optional. Older builds skip the
  unknown 'glitter' kind with a warning (`normalizeProject`, the `LAYER_KINDS` check, zip.ts about line 271); no
  migration is added.
- **Recipe replay.** `fieldHash` mismatches give "needs Pour and blow again". A cross-version parity gate between sim
  versions can come later.
- **Glue clock.** Adding one for glue layers is markdesign v2, and Q2's default then changes.
- **Gel glitter.** The existing piece 'glitter-glue' gel glitter and `glitterColorFor(seed)` could later share the new
  colour table and flake shader. They are not touched now.
- **Desk glitter** is workspace data (`DeskEvent 'glitter'`), behind the workspace's own version seam.
- **Persisted tool prefs.** If `toolPrefs` becomes persisted, the glitter keys go behind its seam.

---------------------------------------------------------------------------------------------------------------------

## 15. Risks

| Risk | Mitigation |
|---|---|
| **Calibration.** Daycare, Kindergarten and Weekend crafter keep ×2-3.5 too much off-glue glitter (§3.2); Master and God-like are in band. | G-cal tunes `BLOW_PLAN.wobble`, the jitters and `puffCoverage` on A6 with 8 seeds; G-R9 blocks UI hand-off. |
| **Blow cost** in the browser worker is unmeasured for revision 2 (Node: 0.1-1.1 s). | G-sim measures it first; breaths stream, so even a slow blow never blocks (G-U2). |
| **The shared room** may land late. | G-R5 and the sticker G4 are reported as expected failures until it lands; never tuned around with a stand-in. |
| **Missing evidence.** There is no seam or blow-off photo, so the lee and windward strengths are estimates. | They are kept as tunables, and the gap is listed in the reference NOTES. The reference gallery script does not recurse into folder 26 yet (verify note), so these images do not show in `references/index.html` until it is fixed. |
| **Conflicts** in Renderer, contracts, Engine and types with capture phase A | Glitter code stays in new files, and the HIGH-file edits are small and listed per role. |
| **Memory from history deposits** | An LRU plus deterministic regeneration from snapshots (§2.3). |

---------------------------------------------------------------------------------------------------------------------

## 16. Citations (verified in the research notes (design notes); summaries in this document's own words)

**Particle and wind physics**

- Kok et al. 2012, Rep. Prog. Phys. 75, 106901, https://doi.org/10.1088/0034-4885/75/10/106901: thresholds and
  hysteresis.
- Shao & Lu 2000, JGR 105, https://doi.org/10.1029/2000JD900304: threshold friction velocity.
- Esders et al. 2023, ACP 23, https://doi.org/10.5194/acp-23-15835-2023: wind transport of plastic particles.
- Raupach, Gillette & Leys 1993, JGR 98, https://doi.org/10.1029/92JD01922: roughness raises the threshold.
- Matsusaka et al. 2010, Chem. Eng. Sci. 65, https://doi.org/10.1016/j.ces.2010.07.005: triboelectric cling.

**Flow over steps and corners**

- Armaly et al. 1983, JFM 127, https://doi.org/10.1017/S0022112083002839: backward-facing step.
- Moffatt 1964, JFM 18, https://doi.org/10.1017/S0022112064000015: corner eddies.

**Breath and jets**

- Geoghegan et al. 2017, Int. J. Legal Med. 131, https://doi.org/10.1007/s00414-017-1545-2: breath speed.
- Hussein, Capp & George 1994, JFM 258, https://doi.org/10.1017/S002211209400323X, and Pope 2000,
  https://doi.org/10.1017/CBO9780511840531: round-jet decay.
- Eriksson, Johansson & Löfdahl 1991, https://research.chalmers.se/en/publication/125273: wall-jet spreading rates.
- Phares, Smedley & Flagan 2000, JFM 418, https://doi.org/10.1017/S002211200000121X: impinging jet shear.

**Glitter material**

- Blackledge, Gaenzle & Jones, McCrone Modern Microscopy, https://www.mccrone.com/mm/holographic-glitter/: flake
  build and grating period.

**Rendering**

- Stam 1999, https://doi.org/10.1145/311535.311546, and GPU Gems ch. 8,
  https://developer.nvidia.com/gpugems/gpugems/part-i-natural-effects/chapter-8-simulating-diffraction: diffraction.
- Belcour & Barla 2017, https://doi.org/10.1145/3072959.3073620: iridescence.
- Chermain et al. 2021, https://doi.org/10.1145/3451257: glint anti-aliasing.
- Deliot & Belcour 2023, https://doi.org/10.1111/cgf.14866: binomial glints.
- Zirr & Kaplanyan 2016, https://doi.org/10.1145/2856400.2856409: multiscale glints.

**Determinism**

- ECMA-262 Math object, https://tc39.es/ecma262/#sec-function-properties-of-the-math-object: implementation-
  approximated functions.

**Reference images (real photos and scans, not renders)** in
`references/26-glitter-and-stickers/glitter/`, with licences in NOTES.md there:

| # | Image |
|---|---|
| #1-5 | postcard lettering scans |
| #7 | `strays__classroom-card-blue-glitter-patch-and-strays__flickr.jpg` |
| #18 | `pour__three-colour-glitter-piles-spilled__flickr.jpg` |
| #21 | purple hex bed |
| #22 | gold bauble |


---

# Part C: build brief rules and open questions, revision 2

The build brief of the design notes, then the open questions with defaults (all work proceeds on the default unless the owner says otherwise). Sticker items of the shared notes are in docs/STICKERS_DESIGN.md.

## Build brief: glitter

The user asked for this:
- an option to add glitter: put glue down first, pour glitter, then blow;
- the blow sends the glitter towards the top of the screen;
- mostly only the glued part keeps glitter, but some stays elsewhere, and some catches on the seams between layers.

Read first:
- Part B (this design) (revision 2);
- the contract (design notes, not in the repo) (tsc --strict clean; `contractSelfTest()` 165 passed, 0 failed);
- the open questions (end of this file);
- the review log (design notes, not in the repo).

The contract is the source of truth for every number. On merge, its mirrors (skill ladder, workspace desk types,
markdesign keeps types) are deleted and imported from their owners.

Paths below are under `app/`.

## Rules for every role

- **Skill ladder.** It is `src/model/skill.ts`: Daycare 0, Kindergarten 0.25, Weekend crafter 0.5, Master paper
  artist 0.75 and God-like 1, plus the four midpoints for gates.
  - God-like makes no mistakes (`beyondHumanScale` = 0).
  - Physics still applies at God-like (`beyondPhysicsScale` 0.75: cling × 0.75, seams still catch).
  - Skill never gates a tool, option or control.
- **Messy-to-neat controls** keep neat on the right. Names stay (only the direction flips).
- **Order** settings by impact.
- **UI text** names no brands. It is grep-gated against `GLITTER_UI`.
- **Blown-off glitter lands on the desk.** The desk is the workspace's: glitter calls `GlitterDeskApi.deposit()`
  once per ink when the step is committed, and stores no desk flakes itself.
- **No backward-compatibility work.** Keep `GlitterLayer.v`, `Deposit.version`, `SIM_VERSION` and the single seam
  (`normalizeGlitterLayer`, called from `normalizeProject`).
- **Before UI hand-off**, do a playwright usability pass on the dev server at :5173. Never stop that server.
- **Shared files** are edited only after their owner hands off, inside one `// glitter wave: glitter` block, and
  only by the role named in the HIGH table below. Nobody else's block is edited.
- **References.** Calibrate only against real photos and scans (each labelled real or render). Never against a
  render.

## Roles and owned files (disjoint)

| Role | Owns (new files) | Shared blocks (HIGH table) |
|---|---|---|
| **G-model** | `src/glitter/model.ts` (types, `normalizeGlitterLayer`, `createGlitterLayer`, ref table asserts ≤ 255), `src/glitter/deposit.ts` (GLD1 codec with the coordinate and owner asserts, `depositId`, LRU `DepositCache`), `src/glitter/__tests__/{model,deposit}.test.ts` | `src/model/types.ts`, `src/project/zip.ts` |
| **G-sim** | `src/glitter/sim/{math,field,pour,blow,breaths,tap,smudge,settle,desk,plan}.ts` (port of contract §2, §7-§10: `expandBreath`, the coverage split, `consolidateHeaps`, the lee rules, `deskDeposits`), `src/glitter/glitter.worker.ts` (job queue, no cancel except an undo of that step, `breath` streaming), `src/glitter/simClient.ts`, `src/glitter/__tests__/sim*.test.ts` | none |
| **G-field** | `src/glitter/sim/input.ts` (main-thread packer from **full** builds at 0.25 mm, `fieldHash`, rings, contact info, glue maps, lift masks, beads, sticker adhesive via `GLITTER_GRAB`), `src/glitter/debrisUnder.ts` (the 1 mm heap/seam height map handed to contact, M7) | none |
| **G-glue** | `src/engine/glueHost.ts` (`effectiveGlueMatrix`), `src/glitter/words.ts` (skeleton words → strokes, letter height 6-60 mm), `src/glitter/hit.ts` (H3: held-flake 1 mm occupancy grid, ≥ 30 % of cells within 2 mm), `src/glitter/hostFollow.ts` (host-follow and restack rules as pure functions), `src/glitter/sourceRef.ts` (M8 ring hash) | `src/glue/strokes.ts` (area painter; no other design claims it), `src/engine/Engine.ts` (the one glitter block: hit test, outline, glue-host matrix, the call into G-render's `glitterRenderInput`) |
| **G-render** | `src/glitter/render/{glitterPass,shaders,rigUpload,renderInput,glintBake,grid}.ts` (explicit flakes with per-instance glint bake, per-fragment chunky ≥ 10 px, `glitter-grid` prototype first, M5), `src/glitter/__tests__/render*.test.ts` | `src/render/contracts.ts`, `src/render/Renderer.ts` |
| **G-ui** | `src/glitter/ui/{GlitterFlyout,GlitterProps,BlowDial,StepsChecklist}.tsx`, `src/glitter/ui/strings.ts` (= contract `GLITTER_UI`), `src/glitter/ui/__tests__/*`, `tests/glitter/usability.spec.ts` (playwright) | `src/state/store.ts`, `src/ui/panels/{Toolbar,toolPrefs,KindProps,LayersPanel,LayerThumb,PropertiesPanel}`, `src/ui/viewport/{ContextMenu,shortcuts,Viewport}`, `src/ui/panels/layerOps.ts`, `src/ui/kit/icons.tsx` |
| **G-fx** | `src/glitter/fx/{pourFx,blowFx,shakeOffFx}.ts` (registered through uidesign fx-overlay's `registerFx`) | none (requests only) |
| **G-modes** | `src/glitter/resolve.ts` (ref change classes, `resolveFlake`, brush off, the For keeps inverses `glitterKeepsInverse`, glue-delete-takes-glitter L12) | none (registers with markdesign's keeps registry) |
| **G-test** | `harness/scenes/glitter*.ts` (lettering, seam, ladder, holo, chunky, perf, scanner, keeps, later, under), gate scripts, the GT comparison sheets | none (harness auto-globs scenes) |
| **G-cal** | calibration runs and the contract constant edits they produce (`BLOW_PLAN.wobble`, the skill's `apexJitterMm`/`aimJitterRad`, `puffCoverage`, `PHYS.clingMedian`/`clingSigmaLn`, lee strength) | none |

### HIGH table: shared files, one owner each

| File | Glitter role | What goes in the block | Wait for (handoff) |
|---|---|---|---|
| `src/model/types.ts` | G-model | `LayerKind 'glitter'`, `GlitterLayer` in the union, optional `GlueLayer.areas/host/source/sourceRef/glittered` | capture phase A merged; contact model-mixer S0a |
| `src/project/zip.ts` | G-model | `'glitter'` in `LAYER_KINDS`, `kindDefaults`, the `normalizeGlitterLayer` call, deposits in `referencedAssetIds`, `.gld` ext/mime | historydesign Gate 0 (exports `LAYER_KINDS`) and H3a |
| `src/engine/Engine.ts` | G-glue | hit test / outline via `hitGlitter` and `effectiveGlueMatrix`; `renderInput` calls `glitterRenderInput` | render-contact, markdesign M3b, uidesign render E1 |
| `src/render/contracts.ts` | G-render | `GlitterPassApi`, `RenderLayer.glitter?` | render-contact |
| `src/render/Renderer.ts` | G-render | the glitter pass in drawScene, the program list (compile on first tool select or on opening a glitter card), sceneKey parts, binding the shared room (`u_envM`) | render-contact and uidesign render (E1/B1) hand off; capture phase B; the render-environment room in PassContext |
| `src/glue/strokes.ts` | G-glue | the area painter (shape, words, on a piece) | contact glue-build S2 (painters) merged, to avoid churn |
| `src/state/store.ts` | G-ui | `ToolId 'glitter'` | historydesign H2 |
| `src/ui/panels/{Toolbar,toolPrefs,KindProps,LayersPanel,LayerThumb,PropertiesPanel}` | G-ui | Glitter button and `FLYOUTS.glitter`; prefs (session only); `GlitterProps`; icon and label; sprinkle thumbnail | uidesign ui-flat-sweep (after markdesign M4) |
| `src/ui/viewport/ContextMenu.tsx` | G-ui | Blow, Pour and blow again, Glue the selected piece | uidesign ui-motion-shell; historydesign H2 |
| `src/ui/viewport/shortcuts.ts`, `src/ui/panels/layerOps.ts` | G-ui | J tool key, B blow; calls into `glitter/hostFollow.ts` | uidesign copy S2 |
| `src/ui/viewport/Viewport.tsx` | G-ui | the pour gesture and keyboard pour (arrows plus Space) | historydesign H2 (preview parts), markdesign M4, uidesign fx-overlay mount, workspace |
| `src/ui/kit/icons.tsx` | G-ui | the glitter icon | uidesign ui-paper-kit |

`src/model/factory.ts` and `src/project/history/restore.ts` are not touched. After Gate 0, restore.ts imports zip's
`LAYER_KINDS`.

### Requests to other designs (never edits)

| To | Request |
|---|---|
| render-environment tab | `ROOM_ENV_DEFAULT` (ceiling 1.5, structure 1.4, camera darkness 0.93 at σ 0.24 rad, ambient 0.22/0.22/0.235) as a baked room texture with `u_envM` in PassContext. One room for glitter and stickers. This is a prerequisite for G-R5. |
| uidesign fx-overlay | `registerFx(id, program, budget)` on `<FxLayer/>` (`src/fx/overlay/`) for pour, blow and shake-off particles. |
| uidesign fx-core | a `'shake off'` delete outcome for glitter layers in `chooseDeleteOutcome` (≤ 950 ms; reduced motion 90 ms fade), with no paper-discard scrap for glitter layers. |
| workspace | `GlitterDeskApi.deposit({k:'glitter', c, sz, n ≤ 400, edge, dir, band?, sd?})` at commit, per ink; `sampleDeskGlitter` for the preview. Tidy up (keeps 30 %) and "Scraps in the picture" stay the workspace's. |
| markdesign M1-core | a keeps registry, so glitter registers `GlitterKeepsRegistration {kind:'glitter', inverse}`. A refused step is **skipped** with `status.keepsSkipped`, never turned into a barrier. Plus tests: undo past a blow reaches the pour, and a refusal never blocks older steps. |
| historydesign | deposits listed by `neededAssetIds` as regenerable (`regen: 'glitter-replay'`), so `planTrim` may drop them without ending the history side. |
| contact render-contact | a "debris under" input: the per-card 1 mm height map from `glitter/debrisUnder.ts`, added to `hread` in the overlap pass (M7). |
| contact glue-build | none for glitter (the area painter is in `glue/strokes.ts`). The sticker's `GLITTER_GRAB.sticker 0.5` is read by G-field. |
| capture owners | bloom limits per capture mode for G-R8. The "Preparing…" chip covers glitter programs until they compile. |

## Sequencing

0. **G-model, G-sim and G-cal start now.**
   - G-sim ports the contract.
   - G-cal runs A6 calibration in Node: G-R9 is ×2-3.5 high at Daycare to Weekend crafter, and Master and God-like
     are in band.
1. **G-field and G-glue** start after contact S1 (render-contact: `engine/contact.ts`) and S2 (glue-build: painters).
2. **G-render** starts after capture phase A merges, then after render-contact and uidesign render hand off
   `Renderer.ts`.
   - Its first task is the `glitter-grid` prototype and the G-D5 compile measurement (M5).
   - G-R5 waits for the render-environment room. It is reported as an expected failure until then, and never tuned
     around with a stand-in.
3. **G-ui and G-fx** start after uidesign ui-flat-sweep, ui-motion-shell and copy S2, fx-overlay (`registerFx`) and
   historydesign H2.
4. **G-modes** starts after markdesign M1-core (keeps registry) and workspace (deposit API).
5. **G-test** runs throughout. The playwright usability pass and G-R9 inside its band block the UI hand-off.

## Gates (contract `GATES`)

- **Determinism**
  - G-D1: byte-identical deposits.
  - G-D2: locality.
  - G-D3: `?ids=fixed`.
  - G-D4: viewport vs export ≤ 2/255; tile seams ≤ 1/255.
  - G-D5: zoom stability.
  - G-D6: a 1 px pan changes each flake's glint energy by ≤ 10 %.
- **Sim**
  - G-S1: wet glue holds; chunky held.
  - G-S2: per mm² of band, the windward line is ≥ 5× the strays, and the lee line is present and ≤ half of windward.
  - G-S3: fine ≥ 5× chunky per mm of edge by count, and ≥ 3× by covered area.
  - G-S4: desk hand-off, no desk flakes in the deposit.
  - G-S5:
    - drifts at Daycare (≥ 20 %);
    - at Weekend crafter and up, no off-glue cluster > 1 flake/mm² over > 5 mm² (not yet measured: G-cal);
    - no heap > 1 mm² at Master and up.
- **Look**
  - G-R1 to G-R4: GT postcards, the classroom card #7, the pour halo #18.
  - G-R5, numeric under `ROOM_ENV_DEFAULT`: p5-p95 ≥ 4 stops, bed/paper 0.20-0.35, gold B/R 0.15-0.25, glinting share
    1-8 %.
  - G-R6: holo.
  - G-R7: chunky partial glint at ≥ 10 px.
  - G-R8: bloom.
  - G-R9: retention bands, five levels plus midpoints, 8 seeds, on A6 and the largest preset.
- **Use**
  - G-U1: ≤ 4 breaths on A6, ≤ 6 on any card, ≤ 2.5 s, God-like breaths ≤ Daycare breaths.
  - G-U2: commit at the press, queue, first breath ≤ 400 ms.
- **Perf**
  - G-P1: `BUDGETS` on `glitter-perf`.
    - Pour ≤ 80 ms, full card ≤ 300 ms.
    - First breath ≤ 400 ms.
    - Blow ≤ 1.5 s typical, ≤ 4 s at the caps.
    - Compile ≤ 250 ms per program.
    - Main thread ≤ 6 ms per action.
- **UI**
  - Keyboard paths.
  - The dial's `preventDefault`.
  - The checklist (no auto-advance).
  - One undo step per gesture, and one "Blow" step across layers.
  - The brand-name grep.
  - The cross-design id test (M16).

## Measured numbers to start from (contract self-test, Node)

**Retention (`RETENTION_MEASURED_REV2`)**, 40 × 70 rig / A6:

| Level | 40 × 70 rig | A6 |
|---|---|---|
| Daycare | 26 % | 31 % |
| Kindergarten | 23 % | 28 % |
| Weekend crafter | 8.7 % | 7.1 % |
| Master paper artist | 2.9 % | 0.9 % |
| God-like | 0.14 % | 0.05 % |

**Bands:** 8-15 / 4-8 / 1-3 / 0.3-1 / 0.05-0.3 %.

**Seam rig** (fine, 0.3 mm step, Weekend crafter, per mm²): windward 43.0, strays 0.95, lee 14.3, far 1.3.

**Per mm of edge:** fine 31.2, chunky 1.25.

**Drifts:** 25 % at Daycare, 0 % at Master.

**Blow:** 4 breaths and 29-32 stations on A6. In Node it takes 0.1-1.1 s.

**Prototype (revision 1 rules):**
- full-card pour 284 ms;
- one blow pass 2.85 s;
- flake pass 0.05-0.09 ms;
- glitter-flake compile 179-215 ms.


## Open questions shared with stickers

| # | Question | Default |
|---|---|---|
| S1 | One camera/photographer darkness value for glitter, foil, gloss vinyl, clear film and puffy gel? | **Yes.** It is 0.93 strength at σ 0.24 rad, in the one shared default room (`ROOM_ENV_DEFAULT`: ceiling 1.5, structure 1.4, ambient 0.22/0.22/0.235). The render-environment tab owns it, and it reaches shaders through PassContext `u_envM`. |
| S2 | What happens to gates while the shared room has not landed? | Glitter G-R5 and sticker G4, G14 and G15 are reported as expected failures. They are never tuned against a stand-in rig. |
| S3 | Does glitter or debris under a later piece or sticker telegraph through? | **Yes**, through contact's requested "debris under" input: a 1 mm height map of heaps and seam lines, added to `hread` (M7). |
| S4 | Who owns blown-off glitter and sticker liners on the desk? | **The workspace.** Glitter calls `deposit()` per ink at commit (n ≤ 400). The sticker exposes `deskLiner` / `backingScrap`, and the workspace records one `LinerEvent` at put-down. Tidy up (keeps 30 %) and "Scraps in the picture" (default off) are the workspace's. |
| S5 | Order inside a shared file where both parts add a block | The sticker block lands first (one-liners), then the glitter block. Each block has exactly one owning role. |


## Open questions: glitter

| # | Question | Default |
|---|---|---|
| G-Q1 | Tool key | **J** (G is glue); **B** blows while the tool is active. |
| G-Q2 | Does glue painted for glitter dry? | No. It stays open until glittered (glue layers have no clock in v1). A later glue clock would set `wet`. |
| G-Q3 | Does Blow move loose glitter of other glitter layers? | **Yes** (M2). One Blow moves all loose glitter on the card, as one undo step labelled "Blow". |
| G-Q4 | Lee-line strength (no real seam photo yet) | `leeTrapP` 0.12 × `seamCatch`, `leeFill` 0.075, gust rule on. Gated at ≤ half the windward line. Re-tune when a real seam photo is found (L11). |
| G-Q5 | Defaults | Gold, Fine, Amount 2, stream width 10 mm, Normal, towards the top, letter height 15 mm. The last-used values are remembered **for this session** (L9). |
| G-Q6 | Which materials are fibrous? | Cling ×4 for torn-edge fringe bands and felt or cotton-wool papers if added. Tissue ×1.5, watercolour ×1.3, cardboard ×1.2; foil, vellum and glossy ×0.8. |
| G-Q7 | Show "Pour and blow again?" when hosts change? | Yes, as a quiet chip in the panel, keyed on ring-geometry hashes (M8). Never automatic. |
| G-Q8 | Desk glitter in exports | Off. The workspace's "Scraps in the picture" decides. |
| G-Q9 | Star or cross filter on glints | Not in v1. Later, an image-based capture option owned by capture. |
| G-Q10 | A hard blow at the apex lifting skinned-glue flakes (τ > 1.2 Pa) | On. |
| G-Q11 | Should Daycare sometimes blow towards the user? | No. Aim error and steep breaths are enough. |
| G-Q12 | Breaths per default Blow | 2-4 on A6 and ≤ 6 on any card: one 0.45 s breath per 40 mm row, stations every 16 mm. |
| G-Q13 | A per-layer Blow | Not in v1. If wanted later, "Blow only this glitter" in the layer's context menu; never in the flyout. |
| G-Q14 | Replaying a step whose `fieldHash` differs (an evicted deposit) | Keep the saved deposit if present; otherwise mark the step "needs Pour and blow again". Never silently re-simulate. |
| G-Q15 | Glue delete in For keeps when the glue holds glitter | The held glitter goes with the glue in the same step, with the shake-off animation (L12). |
| G-Q16 | Order of calibration knobs for G-R9 (still ×2-3.5 high at Daycare to Weekend crafter) | `BLOW_PLAN.wobble`, then the skill's `apexJitterMm`/`aimJitterRad`, then `puffCoverage`, then `PHYS.clingMedian`/`clingSigmaLn`. Judged on A6 and the largest preset, 8 seeds. |
| G-Q17 | Keep the four-program glitter plan? | Only if `glitter-grid` passes its compile gate in the G-render prototype (M5). Otherwise far-zoom fine glitter falls back to explicit flakes up to the instancing cap. |


## Compatibility to add later (no work now): glitter

There are no users yet, so neither part writes migrations, legacy parity gates or old-file readers. Each keeps a
version field and the single seam (`normalizeProject` calling `normalizeGlitterLayer` / `normalizeSticker`). When
there are users, these will need care:

**Glitter**
- **Deposit format (GLD1).** GLD2 or later decoders go behind `decodeDeposit` version dispatch.
  - The owner byte becomes u16 if a card ever needs more than 255 refs.
  - Coordinates are int16 at 0.01 mm (±327 mm): a wider desk or card needs GLD2.
- **`SIM_VERSION`.** Old deposits stay as saved, and "Pour and blow again" uses the new simulation. A cross-version
  parity gate can come later.
- **Recipe replay.** A `fieldHash` mismatch marks the step "needs Pour and blow again". No old-sim replayer is kept.
- **GlueLayer fields.** `areas`, `host`, `source`, `sourceRef` and `glittered` are optional. Older builds skip the
  unknown 'glitter' kind with a warning (the `LAYER_KINDS` check in `normalizeProject`).
- **Glue clock.** A clock for glue layers is markdesign v2, and G-Q2 changes then.
- **Gel glitter.** The existing piece 'glitter-glue' gel and `glitterColorFor(seed)` may later share the new colour
  table and flake shader.
- **Desk glitter** is workspace data behind the workspace's own version seam.
- **Tool prefs.** If `toolPrefs` becomes persisted, the glitter keys go behind its seam.

