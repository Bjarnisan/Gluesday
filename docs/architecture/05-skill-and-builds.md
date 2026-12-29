## 5. The skill ladder

One module, `app/src/model/skill.ts`, defines the skill ladder for the whole app. Every skill value the user sees or
that is stored (`look.cut.skill`, the cutting mat) is a ladder value from 0 to 1. Rename a level there, in one place.

| Level | Value | Who |
|---|---|---|
| Daycare | 0 | Very young hands: chops and tears more than cuts, cheap thin paper, a streaky print, glue everywhere |
| Kindergarten | 0.25 | Age 5: follows a thick line with big wobbles, far too much glue |
| Weekend crafter | 0.5 | An ordinary adult with decent supplies: neat enough, the odd slip and lifted corner |
| Master paper artist | 0.75 | The best real hands with the best materials: almost perfect |
| God-like | 1 | No mistakes at all, slightly better than the tool and materials physically allow, yet still paper and glue |

- **No gating.** Every tool, paper and glue is available at every level. Skill sets how well things are made AND the
  quality of the materials and kit (paper uniformity, print quality, glue grade, blade sharpness, laser set-up).
  Every cut tool spans clumsy (Daycare) to almost perfect (Master paper artist) to flawless (God-like).
- **Calibration.** The cut generators are calibrated on the hand-precision research index (0 = Daycare hand .. 1 = expert).
  `ladderToResearch(s)` converts a ladder value (knots `RESEARCH_KNOTS`; Weekend crafter = research 0.75, Master =
  research 1); the conversion happens once, where the value leaves the model (`app/src/cut/index.ts`).
- **Above Master.** `beyondHumanScale(s)` scales gross mistakes and hand jitter: 1 up to Master, 0 at God-like.
  `beyondPhysicsScale(s)` scales the tool's physical limits (smallest curve or detail, kerf, char width, tear fibre
  wander, grain deflection, laser registration): 1 up to Master, `GOD_LIKE_PHYSICS` = 0.75 at God-like. What a tool's
  edge is stays recognisable: a torn edge still shows fibres, never a vector outline.
- **UI.** `SKILL_CHIPS` (stop chips with the full name and description as tooltip), `skillLabel` ("Weekend crafter +"
  between stops) and `formatSkill` ("Weekend crafter · 50"). Like every slider, skill reads like its title: more
  skill is on the right.
- **UI craft** (`app/src/ui/craft/`). The app's own paper looks as well made as the card's skill, or as a level pinned in
  View > App look (`gluesday.ui.look`). `craft.ts` turns the skill into named amounts and publishes them as CSS custom
  properties on `<html>`; `CRAFT_VARS` is the one list of them. Weekend crafter is the plain look: multipliers 1, flaws 0. They
  are for looks only, never for a box, a font or a hit area; `data-craft-geometry="fixed"` keeps a part out of it. Changes play as a
  paper wave (`makerSignal.ts` decides when, `wave.ts` how); a new kit piece whose paper is its `::before` joins with
  `data-craft-piece`.
- **Pointers.** `app/src/ui/craft/cursors.ts` owns every mouse pointer. Write plain CSS (`cursor: pointer`): a Vite plugin in
  `cursorWords.ts` routes the word through a custom property. Inline styles use `cursorVar('pointer')`. A test scans for others.

---

## 6. Building pieces: workers and caches

### The layer builder and its cache (`app/src/build/builder.ts`)

- A layer is rebuilt only when something that affects its pixels changes, never on a move or rotation. The build key
  hashes all of it; `BuiltPiece.version` / `BuiltLayer.version` is `<layer id>:<hash>` (`:lo` for a preview).
- Scale is bucketed to 1/8 octave (`bucketScale`), so dragging a scale handle does not rebuild every frame; the
  renderer stretches the last build meanwhile. Image layers build at most 3200 px on their long side
  (`MAX_IMAGE_BUILD_DIM` in `build/imageSources.ts`); imported photos are downscaled to 4000 px (`project/photos.ts`).
- Per layer at most one full build runs; newer requests coalesce (the latest wins) and a superseded build is cancelled
  (its queued worker jobs never start). Builds of deleted layers are cancelled and dropped.
- A heavy layer (last full build of 140 ms or more, `PREVIEW_MIN_MS`) that the user edits in a gesture is rebuilt at
  half build scale ("preview"), then at full scale once edits pause for 220 ms (`IDLE_MS`) or the pointer is released.
  `ensure()` and `Engine.whenIdle()` resolve on full builds only, so exports and the harness never see a preview.

### Workers

| Worker | Files | What it does | Without it |
|---|---|---|---|
| Piece workers | `app/src/build/worker/pieceWorker.ts` (entry), `handler.ts`, `pool.ts`, `protocol.ts`; driven by `app/src/build/pieceJobs.ts` | Cut + rasterize: signed distance field, fields, glue map, albedo; resampling of image masks | Main thread, bit-identical results |
| Magic wand | `app/src/ai/wand.worker.ts`, `ai/wand.ts` | The cutting mat's magic wand (the picture is sent once, each click only sends a point) | Main thread |
| UI textures | `app/src/ui/theme/textures.worker.ts`, `textures.ts`, `textureGen.ts` | Procedural paper, desk and tape textures of the UI themes | Main thread |

The **piece worker pool** has min(4, hardwareConcurrency - 1) module workers (half the cores, at most 8, on processors with ten or more), spawned lazily. Each runs one job at a
time from a central priority queue (previews first; cancelled jobs never start). Pictures and masks are sent once per
worker and cached there (LRU); idle workers prefer jobs whose resources they already hold. Large arrays travel as
transferables. Sources (fonts, shapes, Canvas2D fills) are always made on the main thread. Two kinds of job need two
round trips, pinned to the worker that keeps the cut in between: "printed" fills (the main thread draws the fill over
the exact texture rect after the cut) and tape-corner layers (the glue map needs the rings of every piece of the
layer). A worker that fails to start, crashes or cannot read a message makes its jobs fail with
`WorkerUnavailableError`, and the builder falls back to the main thread.

### GPU-side caches

- `PieceCache` (`app/src/render/resources.ts`): a piece's textures by `BuiltPiece.version`: albedo (RGBA8, mipmapped),
  fields (RGBA16F), glue map, and coverage + lift (mipmapped, with an empty border so wide penumbrae never hit the
  texture edge).
- The glue and tape passes keep their own LRU texture caches (`app/src/glue/gluePass.ts`).
- Room bakes are keyed by content (room, lights, yaw, fairy lights, photographer), never by the view: pan, zoom,
  render scale and export tiles never re-bake.
- Viewport frames: an LRU of 2 frames (`app/src/render/frameLru.ts`). Each frame keeps what the capture passes need
  from its scene render, so a capture-only edit (camera look, grain) re-runs only the capture. The native raster
  capture keeps its band frame outside that LRU.

---

### Handmade paper (`app/src/papermill`)

"New paper" on the desk turns the scraps into a sheet. `Project.sheets` (`{v:1, list}`) keeps only each sheet's recipe (seed, skill, pulp colour, bit colours, place on the desk); `maps.ts` makes colour and height (200 mm square, 8 px/mm) from it, the same every time. A piece uses a sheet through `look.paper {type:'handmade', sheetId}`; `resolveLook` attaches the recipe, and `build/rasterize.ts` lays colour and lumps on the piece, in the piece workers too. A card of a sheet gets its picture from `cardSheetImage` as the background image of the render. `warm.worker.ts` draws the maps ahead, so laying a sheet on the card does not stall. `handmade` is deliberately not in `PAPER_TYPES`: it exists only as a sheet the user made.

---
