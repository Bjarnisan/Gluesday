# Gluesday: architecture and team brief

**Gluesday** (glue + Tuesday) is a desktop-style web app that runs on this computer. It makes cards, invitations,
posters and collages that look like **real printed paper that was cut out, glued and layered by hand**. It started as
a Christmas card maker ("Cut & Paste Christmas"); Christmas stays a featured theme (styles, the demo card, quick
picks), but the app is not Christmas-only. The repository folder, the tools, the venv, a few storage names and the
`CCC_*` environment variables keep the old `ChristmasCardCreator` name.

Think of a photo editor where every element is a paper piece: printed on a chosen paper type, cut with a chosen tool
(scissors, craft knife, torn by hand, burned, folded, pinking shears, deckle scissors, die / laser cut) at a chosen
**skill level**, stuck down with a chosen glue (glue stick, white school glue, rubber cement, spray, glitter glue, hot
glue, foam pads, tape, or loose), lit by a light rig in a room, and photographed or scanned by a chosen camera. The
look must be convincingly **hand-made**: imperfect edges, a white paper core at cuts, fibres at tears, glue smears,
lifted corners, paper texture, print artefacts. Realism of the paper is THE priority. The UI itself looks like cut
paper (six UI themes).

This file describes the code as it is. What is written but not switched on is listed in
[section 13](#13-written-but-not-wired-in), what is only designed in [section 14](#14-designed-not-built-yet).
`docs/REQUIREMENTS.md` is the requirements ledger: it tracks every request and the status of every requirement
([section 12](#12-the-requirements-ledger)).

**Contents**

1. [Toolchain and running it](#1-toolchain-and-running-it)
2. [The big picture](#2-the-big-picture)
3. [Frontend pipeline and code map](#3-frontend-pipeline-and-code-map)
4. [Document, styles and undo](#4-document-styles-and-undo)
5. [The skill ladder](#5-the-skill-ladder)
6. [Building pieces: workers and caches](#6-building-pieces-workers-and-caches)
7. [Rendering](#7-rendering): render modes, exports and second engines, scene passes, light rig and room, capture stage, render programs and the compile budget, the Render tab
8. [Project files, history and compatibility](#8-project-files-history-and-compatibility)
9. [Autosave, crashes and the log](#9-autosave-crashes-and-the-log)
10. [Backend](#10-backend): request guard, API, AI models
11. [References and research](#11-references-and-research)
12. [The requirements ledger](#12-the-requirements-ledger)
13. [Written but not wired in](#13-written-but-not-wired-in)
14. [Designed, not built yet](#14-designed-not-built-yet)
15. [Quality bar and conventions](#15-quality-bar-and-conventions)

---

## 1. Toolchain and running it

### Toolchain (Windows 11, no admin rights used)

| What | Where |
|---|---|
| Node 26, portable | `tools\node` (not on PATH) |
| Git, portable | `tools\git\cmd\git.exe` |
| Python 3.12 and its venv | `backend\.venv\Scripts\python.exe` (torch 2.11 + CUDA 12.8; built and measured on an RTX 3080 10 GB) |
| Frontend | `app/`: Vite 8, React 19, TypeScript 7, zustand, immer, fflate, raw WebGL2 (helpers in `app/src/render/glkit.ts`); fonts bundled through `@fontsource` (no CDN) |
| Backend | `backend/`: FastAPI + uvicorn, local AI models through transformers / diffusers (`backend/requirements.txt`, `backend/README.md`) |

`tools\`, `backend\.venv\`, the model weights (`backend\models\`) and the reference images are not in the repository
(see `README.md`). In PowerShell, put the portable tools on PATH first:

```powershell
$env:PATH = "C:\Source\ChristmasCardCreator\tools\node;C:\Source\ChristmasCardCreator\tools\git\cmd;" + $env:PATH
```

### Development

- **Frontend dev server**: `powershell -NoProfile -File scripts\dev.ps1` serves http://localhost:5173/ (Vite,
  `strictPort`) and proxies `/api` to the backend on 127.0.0.1:8765 (`app/vite.config.ts`). It normally already runs
  in the lead's terminal tab: **do not start a second one, and do not stop or restart it.**
- **Backend only, in the foreground**: `powershell -File backend\dev.ps1 [-Restart | -Stop]` (checks the models,
  then runs `backend/server.py`). A clean stop (Ctrl+C, a normal exit, `-Stop` or `-Restart`) removes its own
  `backend.running` marker, so only a real crash is reported on the next start
  ([section 9](#9-autosave-crashes-and-the-log)); `scripts/__tests__/backend-dev-marker.test.ps1` checks this.
- **URL options** of the app: `?demo=1` loads the demo card (dev server and test build,
  `npm run build:test`, only); `?tab=layers|style|scene|assets|references` opens a
  right-panel tab (`scene` is the Render tab); `?view=ask|quick|full` picks the quick card or the full app
  (`quick/entry.ts`); `?renderer=standard|three` picks a render mode for that load; `?render=0|1` the Render view.
- **Other pages** served by Vite: `harness.html` (render harness), `cutdebug.html`, `fontdebug.html`,
  `gluedebug.html`, `materialdebug.html` (3D paper materials), `src/ui/kit/gallery.html` (UI kit gallery) and `tests/project/index.html` (project test bench),
  all under `app/`.
- `npm run build` writes `app/dist` with source maps and an embedded build id (package version, build time, short git
  hash; `__GLUESDAY_BUILD__` in `app/vite.config.ts`, read by `app/src/diag/buildInfo.ts`; it never fails the build
  when git is missing).

### `start.ps1`: the whole app

`start.bat` runs `start.ps1`, which:

1. builds `app\dist` with the portable Node if it is missing (`npm ci` the first time, exactly what `package-lock.json` lists; then `npm run build`);
2. sets up Python the first time;
3. starts the backend detached (through WMI, no window, `CCC_LAUNCHED_BY=start.ps1`), appending its stdout / stderr to
   `console.out.log` / `console.err.log` in the log folder. A backend that already runs from this repository is reused;
4. opens Edge in app mode (`msedge --app=http://127.0.0.1:<port>/`), or the default browser, as soon as the backend's port is
   open, and then waits up to 90 s for `GET /api/health`. A backend that falls over while loading is told at once;
5. when it has started the backend itself: runs `backend\download_models.py --check` and, when models are missing, asks whether
   to download them now (about 25 GB from the official repositories; without them the app works and the AI buttons stay disabled).

**The order of a start.** Nothing slow stands before the window. `server.py` takes its port before it loads anything heavy
(`_take_port`), so a window opened early waits for its page instead of being refused. PyTorch and the models come last: the page
says `POST /api/drawn` when the first picture of the card is on screen, or when it has no card to draw yet and is still (`app/src/ai/drawn.ts`), and only then does the warm-up
begin, for its first 15 s below the usual priority, because both need the whole processor. Without that word it begins 45 s after the page was
handed out, or 8 s after the start if nobody asks for the page. An AI request does not wait for any of this: it loads what it
needs itself, at the usual priority, and the warm-up waits for it before each of its steps. `steady_loop.py` is Python's event
loop with one fault mended: on Windows a caller that hung up before it was accepted closed the backend's port for good, and it
ran on without answering anybody. `backend/tests/start_test.py` holds all of this.

| Flag | What it does |
|---|---|
| (none) | Steps 1 to 5 |
| `-Rebuild` | Rebuilds `app\dist` even if it exists |
| `-Restart` | Stops the running backend first. It removes the `backend.running` marker before stopping it, so a deliberate restart is not reported as a crash |
| `-Stop` | Stops the running backend and removes its marker (a deliberate stop, not a crash), then exits |
| `-NoBrowser` | Everything except opening the app window |

`start.ps1` honours `CCC_PORT` (the address it waits for and opens) and `CCC_LOG_DIR` (where the console logs and the
marker go).

### Environment variables

All are optional. The `CCC_` prefix comes from the old folder name.

| Variable | Default | Read by | Meaning |
|---|---|---|---|
| `CCC_PORT` | `8765` | `backend/ai/config.py`, `start.ps1`, `backend/dev.ps1`, `app/vite.config.ts` | Port of the backend |
| `CCC_HOST` | `127.0.0.1` | `backend/ai/config.py` | Address the backend listens on. Anything but this computer is ignored unless `CCC_ALLOW_NETWORK` is on |
| `CCC_ALLOW_NETWORK` | off (`1` = on) | `backend/ai/config.py` | The second yes for `CCC_HOST`; the backend has no password and warns about it |
| `CCC_PRELOAD` | `matting` | `backend/server.py` | What the start-up warm-up loads besides SAM 2.1: a value containing `matting` (BiRefNet), `fast` and / or `quality` (the generators into RAM, about 7 GB each) or `all`. Anything else (e.g. `none`) warms up SAM 2.1 only |
| `CCC_VRAM_RESERVE_GB` | `1.5` | `backend/server.py` | VRAM left to the desktop and the browser's WebGL; PyTorch is capped at total minus this |
| `CCC_GEN_IDLE_S` | `120` | `backend/ai/generate.py` | Seconds an idle generator stays on the GPU before it is parked in RAM |
| `CCC_PROJECTS_DIR` | `<repo>\projects` | `backend/ai/config.py` | Where projects are stored (tests point it at a temporary folder) |
| `CCC_DIST_DIR` | `<repo>\app\dist` | `backend/ai/config.py` | The built app the backend serves, e.g. `app\dist-test` for `app/tests/csp.mjs`. A folder without `index.html` and `assets` is ignored |
| `CCC_LOG_DIR` | `backend\logs` | `backend/server.py`, `start.ps1`, `backend/dev.ps1` | Logs, `crash.log` and the `backend.running` marker |
| `CCC_ALLOW_DOWNLOAD` | off (`1` = on) | `backend/ai/config.py` | Lets the backend download a missing model itself. Off: no network at runtime |
| `CCC_LAUNCHED_BY` | unset (= started by hand) | `backend/applog.py` | Set by `start.ps1` only; tells the crash detection who started the backend |

### Checks and tests

| What | Command |
|---|---|
| Typecheck (0 errors in the files you own; other jobs may be mid-edit in theirs) | `cd app; npx tsc --noEmit -p tsconfig.json` |
| Unit tests (vitest, node environment, pure logic) | `cd app; npx vitest run [path]`. Tests live in `app/src/**/__tests__/` and next to files as `*.test.ts(x)` |
| Screenshot a harness scene (headless Edge, GPU WebGL2; needs the dev server) | `cd app; node scripts/shot.mjs "scene=<name>&scale=0.5&..." <out.png>`; any page: `node scripts/shot.mjs --url "http://localhost:5173/" <out.png> --width 1600 --height 1000` |
| End-to-end in the real app (headless Edge) | `cd app; node tests/project/roundtrip.mjs` (save, open, autosave), `node tests/project/screens.mjs`, `node tests/diag/crash.mjs` (crash recovery and logging) |
| Render tab gallery thumbnails | `cd app; node scripts/capture-thumbs.mjs [--modes film,phone] [--check]` writes `app/public/capture-thumbs/<mode>.webp` (250 KB together at most) |
| Map minified stack frames in a log to source lines | `cd app; node scripts/symbolicate.mjs <app.log> [--dist dist]` |
| Backend tests without a GPU | `backend\.venv\Scripts\python.exe backend\tests\projects_test.py`, `references_test.py`, `guard_test.py`, `-I backend\tests\applog_test.py [--no-server]` |
| Backend tests with a running backend | `backend\tests\smoke.py`, `stress.py`, `prompt_lab.py` (see `backend/README.md`) |
| Static reference gallery | `node scripts/build-reference-gallery.mjs` writes `references/index.html` |

**Visual checks.** Put screenshots in your own temporary folder, never in the repository, and LOOK at them (and at the
real reference photos, [section 11](#11-references-and-research)). Harness scenes live in
`app/src/harness/scenes/*.ts` (auto-discovered; each file exports `scenes: Record<string, SceneFn>`; a scene may return
`{label, project}[]` to render a comparison grid). Scenes are deterministic (`app/src/harness/determinism.ts`). Useful
harness options: `workers=0|N` (main thread or N piece workers: the images must be identical), `ids=fixed`, `rig=0`
(the classic single lamp), `stack=box` (the old stacking rule, for A/B), `capmask=1` (capture masks).

---

## 2. The big picture

```mermaid
flowchart LR
  subgraph App["Browser window: the app (app/src)"]
    UI["React UI<br/>ui/**"] --> Store["Store<br/>state/store.ts"]
    Store --> Engine["Engine<br/>engine/Engine.ts"]
    Engine --> Builder["LayerBuilder<br/>build/builder.ts"]
    Builder <--> Workers["Piece workers<br/>build/worker/*"]
    Engine --> Renderer["Renderer and capture stage<br/>render/**"]
    Store --> Autosave["Autosave<br/>project/autosave.ts"]
    Diag["Diagnostics and log<br/>diag/**"]
  end
  Autosave --> IDB[("IndexedDB")]
  Diag --> LS[("localStorage")]
  subgraph Backend["Backend: FastAPI on 127.0.0.1:8765 (backend/)"]
    Guard["Request guard<br/>guard.py"] --> Server["server.py"]
    Server --> AI["AI models<br/>ai/*"]
    Server --> Projects["projects.py"]
    Server --> Refs["references.py"]
    Server --> AppLog["applog.py"]
  end
  UI -- "/api/*" --> Guard
  Diag -- "POST /api/log" --> Guard
  Projects --> PD[("projects/")]
  Refs --> RD[("references/")]
  AppLog --> LD[("backend/logs/")]
  AI --> MD[("backend/models/")]
```

In development Vite serves the app on :5173 and proxies `/api`; in production the backend serves `app/dist` itself.
Nothing talks to the network at runtime except the app to its own backend.

---

## 3. Frontend pipeline and code map

```
Project (app/src/model/types.ts), held in the zustand store (state/store.ts: immer, undo)
  └─ Engine (engine/Engine.ts): watches the project, builds layers, renders, presents, hit-tests, exports
       ├─ LayerBuilder (build/builder.ts): one cached build per layer (key = everything that affects pixels)
       │    sources, main thread:  image -> build/imageSources.ts  (the photo + its mask)
       │                           text  -> fonts/lettering.ts     (one PieceSource per glyph, + backings)
       │                           shape -> build/shapes.ts        (stars, trees, hearts... of coloured paper)
       │    pieces, piece workers (build/pieceJobs.ts + build/worker/*; main-thread fallback):
       │      cut:      cut/index.ts  cutPiece(source, pxPerMm) -> CutResult (tool + skill + margin)
       │      raster:   build/rasterize.ts  rasterizePiece(...) -> BuiltPiece
       │                (AA polygon raster, signed distance field, flaps / creases / slits / lift, albedo, glue map)
       │      glue map: glue/glueMap.ts  buildGlueMap(...)  (called by rasterize)
       └─ Renderer (render/Renderer.ts): WebGL2 compositor (contracts in render/contracts.ts)
            lights:  render/light.ts computeLight -> LightInfo + RigGpu; the room: render/environment.ts
            scene:   table surface -> background card
                     per piece: glue underlay (glue/gluePass.ts) -> height-aware shadow -> paper (+ height) -> overlay
                     tape layers and glue-brush layers (glue/gluePass.ts)
            capture: render/capture/* : the optical chain, or the native raster chain -> final RGBA8
            present: desk + card drop shadow + the finished image with pan / zoom
```

**Contracts** (read these first; extend them with new optional fields rather than changing them):
`app/src/model/types.ts`, `app/src/build/types.ts`, `app/src/render/contracts.ts`, `app/src/render/glkit.ts`,
`app/src/state/store.ts`, `app/src/ui/kit/index.tsx` (component API), `app/src/assets/assetStore.ts`,
`app/src/build/worker/protocol.ts` (main thread to worker), `app/src/model/scene.ts` + `sceneData.ts` (render
environment, "CONTRACT v1"), `app/src/model/capture.ts` + `captureLayout.ts` (capture contract) and
`app/src/project/history/format.ts` (undo history in files).

**Units.** Canvas px at the card DPI (300 dpi = 11.81 px/mm). Physical parameters are mm. Build px = canvas px at the
layer's build scale. Shaders work in canvas px and mm, so the look does not depend on resolution, and they must
anti-alias or fade high-frequency detail (halftone dots, fibres) when the viewport renders at reduced scale (0.3x).
Canvas space is x right, y down, z up out of the card.

**Layer stacking** (`app/src/engine/stacking.ts`): a layer rests on an earlier layer only where their real outlines
overlap (decimated outline rings, not bounding boxes), so a piece never floats above a neighbour it merely shares a
bounding box with. The harness option `stack=box` brings back the old box test for A/B renders.
On a card with `Project.liesAs` it rests on as many sheets as lie on each other at one spot (`restsOn`), and not on the whole chain of pieces
that hang together: glued pieces come down on the card beside a lap. 3D paper and photos lay the sheet itself that way (`three/scene3d/lieDown.ts`).

### Code map

Each file has one owner at a time, and jobs integrate through the contracts. Parallel jobs touch only the files their
brief lists; many files name their owning role in an `OWNER:` note.

| Area | Files |
|---|---|
| Model (pure: no DOM, GL or React) | `app/src/model/`: `types.ts` (the document), `units.ts`, `factory.ts` (new cards, `applyStyle`), `look.ts`, `styles.ts`, `papers.ts` (16 paper types), `cutTools.ts` (8 tools), `glues.ts` (9 glues), `skill.ts` (the ladder), `scene.ts` + `sceneData.ts` (lights, rooms, presets), `capture.ts` + `captureLayout.ts` + `captureStyles.ts` (capture) |
| State | `app/src/state/store.ts` |
| Engine | `app/src/engine/`: `Engine.ts`, `stacking.ts`, `layerGeometry.ts` (tape and glue-brush hit testing) |
| Building | `app/src/build/`: `builder.ts`, `pieceJobs.ts`, `rasterize.ts`, `imageSources.ts`, `shapes.ts`, `maskResample.ts`, `types.ts`, `worker/*` |
| Geometry and cutting | `app/src/geometry/**` (polygons, rasters, distance transforms, contours, noise), `app/src/cut/**` (region, then one module per tool) |
| Lettering | `app/src/fonts/**` (paper-cut, printed, ransom, stencil, punched and snowflake lettering) |
| Glue and tape | `app/src/glue/**` |
| Render modes, 3D paper | `app/src/engine/renderModes.ts`, `app/src/three/**` (section 7.0) |
| Save or send, film, quick card | `app/src/export/**`, `app/src/film/**`, `app/src/quick/**` (section 7.1) |
| Your card in fifty years (a view only) | `app/src/timemachine/**`, `ui/dialogs/YearsDialog.tsx` (`docs/TIME_VIEW.md`) |
| Cards that open | `app/src/model/pages.ts`, `app/src/ui/pages/**` (section 4) |
| Handwriting and drawing | `app/src/fonts/handwriting/**`, `app/src/build/{drawing,drawn,written,ink*}.ts`, `build/marks/**` (section 4) |
| Craft box, glitter, stickers | `app/src/craftbox/**`, `app/src/glitter/**`, `app/src/model/sticker*.ts`, `app/src/sticker/**` (section 4) |
| Parts that move | `app/src/mech/**` (docs/MECHANISMS.md) |
| Desk and hand motion | `app/src/desk/**` (scraps beside the card), `app/src/motion/handMotion.ts` |
| How a plain sheet lies | `app/src/sheet/**`, `app/src/render/sheetDraw.ts` (section 7.1) |
| Crumpling the card | `app/src/crumple/**`, `app/src/render/creaseDraw.ts` (section 4) |
| The question about the last card at the start | `app/src/project/lastCard.ts` (what is remembered), `lastCardQuestion.ts` (when it is asked; `diag/startup.ts` calls it), `app/src/ui/viewport/LastCardQuestion.tsx` |
| Rendering | `app/src/render/`: `Renderer.ts`, `light.ts`, `environment.ts`, `environmentDefs.ts`, `imperfections.ts`, `resources.ts`, `frameLru.ts`, `glkit.ts`, `contracts.ts`, `util.ts`, `shaders/*`, `capture/*` |
| Projects | `app/src/project/`: `io.ts`, `zip.ts`, `autosave.ts`, `idb.ts`, `lifecycle.ts`, `styleSwitch.ts`, `styleFollow.ts`, `moodboard.ts`, `photos.ts`, `history/*` |
| Diagnostics | `app/src/diag/*` (logic), `app/src/ui/diag/*` (crash screen, notes, log viewer, error boundaries) |
| AI frontend | `app/src/ai/*` (API client, status polling, mask operations, magic wand), `app/src/ui/ai/**` (cutting mat, generate dialog, assets panel) |
| Assets | `app/src/assets/assetStore.ts` (bytes of photos, masks, generated pictures, references) |
| UI shell | `app/src/ui/App.tsx`, `ui/kit/**` (paper-styled components), `ui/theme/**` (six UI themes), `ui/menus/**`, `ui/dialogs/**`, `ui/panels/**` (toolbar, layers, properties, style, `scene/` = the Render tab), `ui/viewport/**`, `ui/project/**`, `ui/references/**` |
| Delete motion | `app/src/fx/`: how a removed piece leaves (`outcome.ts`, seeded), its course (`plan.ts`, `pose.ts`, `rip.ts`, `crumple.ts`, `timing.ts`), pace and frustration in memory only (`mood.ts`), store watcher (`director.ts`), desk events (`events.ts`, `onRemoved`), 2D-canvas player (`overlay/**`). Decoration only: it never edits the card |
| Harness and debug pages | `app/src/harness/**` |
| Backend | `backend/server.py`, `guard.py`, `applog.py`, `projects.py`, `references.py`, `download_models.py`, `ai/*` |

---

## 4. Document, styles and undo

**The project** (`Project` in `app/src/model/types.ts`): `format` and `version`, id, name, timestamps, `styleId`,
`canvas` (size in px, dpi, preset), `background` (the card: paper, colour, an optional full-bleed picture, its edge
finish and the table it lies on), `lighting` (main light, plus
the optional light rig `lighting.rig`), `finish` (the capture `finish.capture`, paper texture and handling marks),
`layers` (bottom to top), `assets` (metadata only; the bytes live in `app/src/assets/assetStore.ts` and in the saved
zip) and `referenceAssetIds` (pictures kept from the reference library).

**Layers** have seven kinds: `image` (a photo or generated picture plus its mask), `text` (cut-out lettering, or
writing and drawing), `shape` (paper shapes), `tape`, `glue` (brush strokes), `glitter` and `craft`. Every layer has a transform, an elevation, a seed and `look` overrides.

**Looks** are resolved in `app/src/model/look.ts`: style defaults, then the style's per-kind defaults, then the layer's
own overrides (`cut`, `paper`, `glue`). The properties panel writes overrides and can reset them to the style
(`app/src/ui/panels/LookSections.tsx`, `layerOps.ts`).

**Styles** (`app/src/model/styles.ts`): Cut & Glue (the default, and the fallback for an unknown id:
`DEFAULT_STYLE_ID` in `model/styleIds.ts`, with each style's maker skill in `STYLE_SKILL`), 2.5D Paper Diorama,
Cut-out Cartoon, Kindergarten Art Time, Punk Zine Collage, Vintage Scrapbook, Victorian Scraps, Burnt & Rustic,
Painted Paper Cut-outs, Silhouette Papercut and Painted Tissue Collage. A style sets
the default look, the lettering, the card and a whole render environment (lights, room, mood, camera; see
`STYLE_SCENES` in `app/src/model/sceneData.ts` and the style captures in `app/src/model/captureStyles.ts`). The style
can be switched at any time through `app/src/project/styleSwitch.ts`: one undo step; layer overrides are kept;
lettering that still uses the old style's font and palette follows (`project/styleFollow.ts`, keeping each line's
width); the render environment follows section by section, so a section the user picked or edited by hand is kept
(`restyleScene` in `app/src/model/scene.ts`).

### Undo

All edits go through `updateProject(recipe, {label, coalesce, noHistory})` in `app/src/state/store.ts` (immer; the
document is immutable). `past` and `future` hold whole project snapshots (immer shares unchanged parts) with a label,
at most 150 steps (`MAX_HISTORY`). Edits with the same `coalesce` key within 1.2 s merge into one step (slider drags,
moves); `endCoalesce()` on pointer-up makes two quick drags two steps. `noHistory` edits (the rest of a LightPad
gesture, for example) change the card without a step. Feature modules add helpers that call the store; they do not
add actions to `store.ts`. Undo history in saved files and the autosave is in [section 8](#8-project-files-history-and-compatibility).

### Layer groups

The design is `docs/LAYER_GROUPS.md` (its "Amendments after review" win over the text below them). A group is an
organising folder, not paper: a name, an eye and a lock. It never changes how a piece is built, cut, printed, shaded,
glued or stacked; the only thing it can change in a picture is visibility. The first release is one level deep (one
constant, `MAX_GROUP_DEPTH` in `model/groups.ts`; the model, the heal and the fuzz tests handle any depth).

- **Storage is a sidecar.** `Project.layers` stays the one flat bottom-to-top list of pieces. The optional
  `Project.groups` holds `{ v, list: [{ id, name, visible, locked }], parent: { childId: groupId } }`; it is absent
  when there are no groups, so a card without groups packs byte for byte as before. Group ids are `g_1`, `g_2`, ... from
  a counter (`newGroupId`, minted outside the recipe, never a random draw, so `?ids=fixed` runs do not shift).
- **Invariant.** The deep members of every group occupy one interval of `layers`. `healGroups` (`model/groupsHeal.ts`)
  restores it, moving as little as it can; it runs after every `updateProject` and in `setProject` (so an autosave
  recovery is healed too) and on every file load (`normalizeGroups` in `project/zip.ts`, one warning, never throws).
- **Selection stays a list of piece ids.** A group is picked when all its pieces are picked (`selectionUnits`,
  `unitFor`, `deepMembers`). Eye and lock on a group are the group's own flags and are inherited (`groupIndex`
  gives `visible(layer)` and `locked(layer)`); the pieces keep their own flags, and ungroup bakes the group's state
  into them. The engine has four reads of this (setProject, renderInput, hitTest, whenIdle); no other module reads
  `layer.visible` or `layer.locked` for a decision (the scan test of GRP-10 is G3's).
- **Operations** are pure mutators in `model/groupsOps.ts` and the store-facing functions in `state/groupOps.ts`
  (group, ungroup, move in and out, restack, rename, hide, lock, delete, duplicate, copy, paste, flip). Each rehearses
  its mutator on the committed project, then makes exactly one `updateProject` call (one undo step with a plain
  label); a refusal or a no-op makes none and sets the status line. `state/groupTurn.ts` turns a picked group by 15
  degrees (the same baked rotate as a multi-selection).
- **Open or closed** is a view setting in `state/groupUi.ts` (`localStorage` key `lp-closed:<project.id>`): never in
  the file, never an undo step, never "unsaved changes"; ids of groups that are gone are pruned.
- **The Layers list** (`ui/panels/LayersPanel.tsx`, `GroupRow.tsx`, `treeCells.tsx`) is a flat-DOM `role="tree"` of
  treeitem rows, built from `visibleRows` (`state/groupUi.ts`); the pure parts are `treeKeys.ts` (keys),
  `dropPlan.ts` (drag and drop, which rehearses the model's own move so the list never promises a refused move) and
  `treeWords.ts` (every row string). The Properties group card is `GroupCard.tsx`; the canvas menu and the keys
  (`ContextMenu.tsx`, `shortcuts.ts`) call the same `state/groupOps.ts`.
- **Simple and All.** Every group control declares its level through `ui/panels/groupLevels.ts` (the table of section
  10 of the design); the first release's controls are all `basic`.
- **Tests.** vitest for the model (a fuzz of 3000 runs of 40 steps), the operations, the words, the keys and the
  drop plan; `app/tests/ui/groups.mjs` (headless Edge on the dev server: group and ungroup by list, button, menu and
  keys, caret and reload, drag and drop, a keyboard-only run, hide and lock cascade, delete, duplicate, paste, file
  round trip with an old flat file and damaged groups blocks, crash restore, hit boxes and text sizes in six looks at
  1440x900 and 1024x700, reduced motion, the flat-card gate, Simple and All; `--shots <dir>` also writes the
  six-look screenshots).
- **On the canvas:** groups are picked, moved, turned, scaled and flipped as one (`ui/viewport/**`,
  `ui/panels/groupBox.ts`). A flip or turn clicked before a new cut has landed waits for it, and doing it twice gives
  back the old places (`state/groupOps.ts`, `state/groupTurn.ts`; `app/tests/ui/groupsCanvas.mjs`, and the unit tests
  in `state/__tests__`).

### Pages (a card that opens)

- **What.** Four pages on one folded sheet. `project.layers`, `groups`, `peels` and the face of `background` are
  always the OPEN page; the others wait in `project.opening.parked` (`model/pages.ts`, pure; design
  `docs/OPEN_CARD.md`). `ui/pages/`: the page strip, turning, sending pieces to a page, "Save every page"
  (`savePages.ts`) and the fold drawn on the open spread (`foldLine.ts`).
- **Keep.** Everything that edits or renders works on the open page without knowing about pages. An undo step holds all
  pages. A style change reaches parked pages too. Anything that must see the whole card uses `allLayers`.
- **Guard.** `model/__tests__/pages.test.ts`, `app/tests/ui/export-pages.mjs`.

### Writing and drawing

- **What.** A `text` layer with `written` is ink, not cut pieces. Its letters come from the hand alphabet
  (`fonts/handwriting/`); `written.strokes` holds a free drawing (`build/drawing.ts`: the stored form). The media
  (felt-tip, crayon, pencil, poster paint) are in `build/marks/`; the work runs in `build/inkWorker.ts` with the same
  function on the main thread as a fallback (`build/inkClient.ts`, `inkRun.ts`).
- **Keep.** A stroke is rendered once and kept, so a new stroke costs one stroke (`build/drawn.ts`). Ink goes with the
  piece it was drawn on. Seeded: a card redraws the same.
- **Bite.** Pen and paper are kept apart (`build/marks/bite.ts`): the worker says what the tip would leave (`Grip`), the sheet under each dot what of it
  stays. Writing and strokes over pieces are laid on their sheets by the page (`build/settle.ts`, strokes a few in each picture), strokes on the card alone by the
  worker (`marks/bed.ts`); a photo asks its own bumps (`raytrace/matter/grip.ts`). What changes a drawing's ink later must change its grip too (`marks/gripParts.ts`).
- **Dent.** The groove a ballpoint or pencil presses (`build/marks/dent.ts`) is in the third and fourth channel of the ink's map, a
  height in two bytes; every view shades the paper by it. What erases or parts ink must write it with `setHeight` (0 is a pit).
- **Guard.** `build/__tests__/drawing.test.ts`, `inkMix.test.ts`, `build/marks/__tests__/hand.test.ts`,
  `fonts/handwriting/__tests__/write.test.ts`.

### A drawing into paper

- **What.** A photo or scan of a drawing becomes ordinary `polygon` shape layers on the person's own card (`app/src/drawing/`,
  window `ui/dialogs/DrawingDialog.tsx`; File menu, right-click menu, the note on an empty card). Coloured areas are
  pieces, lines are strips, a black or pencil outline stays a strip on top of the colour inside it. An outline that is
  not coloured in is a filled shape, or (choice "Only the lines") its strips. The pieces arrive as one group, "Drawing".
  With fewer colours, a small piece never takes the paper of what it lies on.
- **How.** In a worker (`drawing.worker.ts`, cancel = terminate), pure: `sheet.ts` finds the sheet and flattens a
  crooked shot; `ink.ts` divides out uneven light, removes ruled lines and sorts pixels by pen; `vectorize.ts` makes
  outlines; `toPieces.ts` makes the layers. No AI, no network, and the photo is not stored in the card.
- **Skill.** Cut and glue come from the card like any piece; landing error is `place.piece` (halved, capped).
- **Refusals.** A nearly empty page and a picture that is mostly not bare paper get a plain message.
- **Guard.** `drawing/__tests__/vectorize.test.ts` (pictures made by the program; no real drawing has been read yet).

### Craft box

- **What.** Things glued on that are not paper: cotton wool, buttons, googly eyes, yarn (`craftbox/model.ts`,
  `place.ts`, `ui.tsx`). Each is a relief sprite (colour, normals, top and underside height) built on the CPU
  (`sprites.ts`, `build.ts`); `craftPass.ts` draws its shadow through the relief, the thing under the card's rig and its
  height.
- **Pom-pom** (RND-226). One generator, `craftbox/pompom.ts` (fibres and film strips from the piece's seed), three users: the painted relief
  (`pomSprite.ts`), the ball in 3D paper (`three/scene3d/pom.ts`, look in `three/render/pomLook.ts`) and in photos (`raytrace/shape/pom.ts`).
  The scene builder makes the finer mesh itself when it builds for a photo, so the ball turns with a folded card. What is glued on later
  presses its strips down (`pressPoms`).
- **A pipe cleaner as a handle** (RND-228, `CraftLayer.handle`). `craftbox/handle.ts` works out the line of the wire in 3D once (arch, and the two ends
  that are twisted on), and how hairs give way (`settled`); three users: the painted relief (`handleSprite.ts`), blades of fur in 3D paper and every
  hair in photos (`three/scene3d/handle.ts`, with the hairs of `raytrace/shape/pipe.ts`). What is glued on later does not climb it. Its two
  holes are `pokes` like any other, kept by `state/handleHoles.ts`: every change of the card goes through `withHandleHoles` in `updateProject`, which
  looks whether each foot stands in a hole and pokes, moves or closes the handle's own (their numbers are in `handle.holes`), in the same undo step.
  While something is dragged the old holes stay; they are put right when it is let go.
- **Keep.** A sprite is keyed by what the thing is (`craftSpec`), never by where it lies, so a move builds nothing.
- **Guard.** `craftbox/__tests__/craftbox.test.ts`, `craftbox/__tests__/pompom.test.ts`, `craftbox/__tests__/handle.test.ts`.

### Needle and thread

- **What.** Sewn lines and words are craft box things (`craft: 'thread'`); a sewn piece is held by `glue.type: 'stitched'`; a
  button may be sewn on (`sewn`: the thread colour). `craftbox/stitches.ts` plans holes and thread (pure), `thread.ts`
  paints them, `holes.ts` paints any pierced hole, `sewn.ts` makes a piece's seam and the marks, `seamLayer.ts` lays the
  seam as its own sprite after the piece (so all three renderers draw it), `backSide.ts` shows the reverse on the inside
  page of a card that opens. `fx/overlay/needle.ts` is the needle, on screen and in films.
- **Keep.** A card without thread takes none of these paths. A cut thread leaves holes: a peel mark (`holes`) on the card and
  `pricked` on the piece.
- **Guard.** `craftbox/__tests__/stitches.test.ts`.

### Pin holes

- **What.** `craft: 'pins'` layers keep their holes (x, y, radius), made once by `craftbox/pins.ts` as the hand's skill had it.
  A pierced piece keeps its share in `punctures`, by the pins layer that made them; `punctureLayers` turns that into layers
  that exist only for drawing. `pinSprite.ts` stamps the holes, `ui/viewport/pinTool.ts` is the needle on the card,
  `candle/flat.ts` `paintShine` lights them (and those of sewn things).
- **Keep.** Holes in the card are drawn under every piece; a card without pins takes none of these paths. Shine is the
  lighter of two, never their sum, so that close holes do not read as an open window.
- **With the rest of the card.** A spot under a pin picture is the card's: the holes take no part in the fire's grid (so
  no spill lies "on" them), burn where the card burns, and are drawn left for right on the back of the leaf of a card that
  opens. The layers made for pierced pieces carry the piece's burn and stain. Pins cannot be part of a mechanism; a part
  that moves takes the holes it was pricked with.
- **The flame** (`candle/flame.ts`) is a place as well as a brightness. The light pass moves its source with it; where a
  hole is (noted in the alpha of the light filter) each one also changes by itself. A still screen and every still
  picture use `STEADY`, the middle.
- **Guard.** `craftbox/__tests__/pins.test.ts`.

### Poked holes

The Holes tool (under Cut; `ui/viewport/holeTool.ts`, `ui/panels/HoleFlyout.tsx`) opens the paper; the pin holes above only let light through.
All of it is in `docs/HOLES.md`. In short: `model/pokes.ts` is what is saved (`pokes` of the card, of a page and of a layer), `holes/make.ts`
says where a hand of some skill pokes and through what, `holes/shape.ts` makes the outline and `holes/stamp.ts` the picture of the rim.
`Engine.asDrawn` joins the holes of the card to its `burn` (`holes/drawn.ts`, never saved), so whatever looks through a burnt hole looks
through these. Code that means fire itself (char, thin rims, curl) must ask `fireOf(burn)`, not `burn`.

### Glitter and stickers

- **Glitter.** A `glitter` layer is a deposit poured on glue and blown (`glitter/model.ts`, `actions.ts`; the
  simulation in `glitter/sim/`, its result a binary asset in `glitter/deposit/`, drawn by `glitter/render/`; design
  `docs/GLITTER.md`). **Keep:** each action is one undo step; the glitter follows the glue it was poured on
  (`follow.ts`); `Engine.whenIdle` waits for deposits to decode, so an export never meets a missing one. **Guard:**
  `glitter/__tests__/`, `engine/__tests__/whenIdleGlitter.test.ts`, `app/tests/glitter/`.
- **Stickers.** `layer.sticker` on a picture, shape or lettering layer: a die-cut outline, machine-clean at every
  skill (`model/sticker.ts`, `stickerContour.ts`, `build/stickerSource.ts`; `ui/panels/StickerSection.tsx`; design
  `docs/STICKERS_DESIGN.md`). **Guard:** `model/__tests__/sticker.test.ts`, `stickerContour.test.ts`,
  `build/__tests__/stickerSource.test.ts`. The laying slip is not switched on (section 13).

### The paper cat

- **What.** A cut-paper cat that visits the desk (`app/src/cat/`). Only the door loads with the app (`choice.ts`, `door.ts`, `install.ts`: one sleeping timeout and passive listeners). `visit.ts` is imported 90 s before a visit is due; the pieces are then cut one at a time in idle moments by an offscreen engine (`sprites.ts`), once per skill level.
- **Keep.** The cat is a canvas of its own over the desk view, never part of the card or an export. It sits only on bare desk (`seat.ts`) and walks under the card and the controls. Its canvas takes no pointer input: only a click squarely on the cat, with Select or Pan, is its own. Its two choices live on the computer (`localStorage`), not in the card. Paw prints (off by default) become one undoable layer (`prints.ts`).
- **Walk.** `gait.ts`: four beats (left hind, left front, right hind, right front), driven by distance walked, never by the clock, so a planted paw cannot slide (`gait.test.ts`). `rig.ts` bends two- and three-part legs to reach the paws; sitting down, getting up and turning round are fixed frames (`visit.ts`).
- **Guard.** `cat/__tests__/`, `app/tests/ui/cat.mjs` (needs the dev server).

### The card's shape and pieces over its edge

`background.shape` (`model/cardShapes.ts`, with a version `v`) is the drawn line; missing = rectangle. `cut/cardOutline.ts` cuts
along it with the card's edge tool and the maker's skill and is **the one outline of the card**: whoever needs to know where the
card ends asks `cardOutline(p)`, as rings, or as the distance picture of `build/cardEdgeField.ts`. It returns null for a plain
rectangle that is not torn, and then nothing here runs.

`background.overEdge` and `layer.overEdge` (`'cut'` | `'out'`) say what happens to pieces beyond it; ask `sticksOut(p, layer)`.
`beyondCard(p)` says how much room the picture needs around the card: an exported picture can then be larger than the card, so code
that lays a picture over the card uses `engine.exportCard`, `asCut` or `asRectangle`. A view that cannot draw shapes gets
`asRectangle(p)`, and `ui/cardShape/words.ts` says so to the person.

3D paper, Ray traced and the photo have one scene (`three/scene3d/build.ts`). `three/scene3d/rim.ts` turns the outline into its
millimetres: the card's sheet starts from `rim.rings`, windows are cut out of that, pieces, films and glue end at it, and "on the card"
is `rim.inside(x, y) > 0`. Cutting one outline by another is `geometry/cutAway.ts`, for the edge and for windows. A piece that may stick
out is not cut; beyond the edge it lies on the card's height as if the card went on, less its sag. `Scene3D.roomMm` tells cameras and
shadow maps how much further to look; a photo takes the exact box, `reachOf(p)`. `rimOf(p)` is null for a plain rectangle, which goes
the way it always went: `tests/shapes/meshes.mjs` compares all its meshes and keys.

A card that opens has one outline for its four pages. `pageProject` tells the shape which page it is on (`CardShape.leaf`, never saved;
ask `leafOf(p)`), and `cardOutline` mirrors it for the pages seen from the other side. `cut/hinge.ts` moves the drawn shape over the fold
until it has a straight stretch there; the cut runs on past the fold and is clipped at it, so the hand's wander never shows on the fold.
`unfolded(rings, fold)` is the open sheet, for print. In 3D and in the photo `Book.rims` holds the outlines and
`ui/pages/card3d/leafMesh.ts` the panels; without a shape there is none of that. `tests/shapes/opens.mjs` compares rectangular cards that open.

Beside a card with nothing around it the picture is see-through (`render/cutSheet.ts`). Every renderer therefore has to leave in the alpha
of the scene how much paper there is: 3D paper does it in its resolve step, Ray traced keeps what the standard scene below it says.

### Crumpling the card

Edit menu (and right-click on the card): *Crumple the card…*, *Smooth it more*, *Put the loose pieces back*. All of it is in
`app/src/crumple/` and is loaded when it is used.

- **Calculation** (`sim.ts`, `story.ts`, in `worker.ts`): a thin sheet of about 3 mm triangles with hinges that stay bent. One sheet
  from the first grip to the last frame, in mm and seconds with the desk at z = 0: four presses between two hands with a turn and a
  small spring back between, the throw, a slow relax where it lies, a hand that fetches it, three pulls at the corners, two strokes
  of the palm. The first press bulges the sheet like a dome. (It was a vault from top to bottom, and that laid bands of folds across the sheet, on a
  white A4 plain to see; counted over the smoothed sheet, folds now favour no direction: 0.03 to 0.04 of all their length, before 0.08.) It
  sends its frames while it works; those frames are the film. About 8 s of processor time for a 5 x 7 in card.
  `storyOf` is a generator, so the worker can listen in between: after *Skip* (`hurry`) and with reduced motion it sends no more
  frames, leaves the throw out and takes longer steps to the same kind of card. Fine folds cost time: 8 s for a 5 x 7 in card, up to 20 s
  for a large or thin sheet. The note then has a line that shows how far it is (`StoryNews.far`), and the rest of the app can be used in
  the meantime: menus, panels and scrolling. Any change to the card stops it, with a word about it. Esc stops it too, unless a menu, a
  window or a field is what it is for.
- **How it was handled** (`temper.ts`): the seed picks a kind (`SHARE`) and everything that goes with it: how soon the paper gives way, the size
  of its folds, where the sheet bulges, up to four long nearly straight folds (`sim.ts Fold`: the mesh is laid along them, so they are sharp
  all the way), how much of a crease stays, and broad waves of 34 to 74 mm. *Light*: few folds, 1.6 cm of bends on every cm2, waves of a few mm.
  *Usual*: 3.5 cm. *Crushed*: small facets all over, 6 to 7 cm; the hands leave its ball a little more room, or it ends smaller than the others. The waves come up over the last 0.75 s, when the hands let go.
- **A head start** (`show/run.ts getReady`): the calculation begins when the pointer or the focus is on the menu item, or when the
  question about loose pieces opens. It is dropped after 20 s, or as soon as the card is another one.
- **The throw** (`throw.ts`): the ball as a stiff lumpy body under real gravity; what touches the desk are its own points. It keeps
  0.52 of its speed (27 % of the height) in a bounce. Up to 260 launches are tried from the seed; the one that ends in view with most
  of the picture upwards (`survey.ts sight`: print, and pieces that will probably stay on) is taken. The eye of the film rises with the
  size of the card (`eyeOver`), as the throw does.
- **The film** (`show/`): `run.ts` plays the frames on their own clock, `stage.ts` draws them on a small WebGL canvas over the view, with
  the engine's picture of the card on the sheet and the hands as shadows only (pale and without an edge at a distance, clearly dark where palm and fingers close round the paper, gone past the wrist); the real card is
  lifted off the desk meanwhile (`engine.liftCard`). Over the last 1.5 s every point moves to where the card will be drawn (`edge.ts`) and
  the film's light gives way to a picture of the finished card, so the last frame is that card (`Finish`); the start does the same
  the other way round when the card was crumpled before. `bits.ts`: when a loose piece comes off (at the press that tore it, or a bounce) and how it flutters down to
  where `desk/record.ts` puts it. The view leans back for the throw (`ui.zoom`, `panX`, `panY`) and is put back in every case. The film's
  time (`clock.ts`) goes at most 0.05 s on per picture, so a page that stalls delays the film and never skips any of it. Whenever there is
  nothing more to play yet the hands go on kneading; at the end the palm strokes once more until the picture of the card is there. Work on the
  main thread is done in pieces between two pictures, the programs that draw creases are compiled before the film starts
  (`engine.creasesSoon`), and the lifted card is not drawn again behind it. *Skip* goes to the end as soon as the shortened calculation is done; *Stop* and Esc
  leave the card as it was.
- **Record** (`record.ts`): `project.crease` (version 1) names up to three sheets, stored as assets of kind `crease` (`format.ts`,
  about 75 KB each), how much relief is left (`relief`, never under 0.24), and where each piece lay at the time. A card that was never
  crumpled has no such key.
- **What comes loose** (`survey.ts`, `loosen.ts`): the real glue map of every piece (kind, amount, dried or not) against how
  sharply the sheet bent at that spot. A piece stays, hangs (turned about the glue that is left) or falls beside the card
  (`desk/record.ts`). Tape, glue smears, glitter and craft things stay on. Only the open page has pieces that can come loose.
- **Drawing** (`render/creaseDraw.ts`): `bake.ts` makes a slope and height map of the sheets; small programs of their own, compiled
  the first time a creased card is drawn, shade the finished card under the current light. The piece shader knows nothing of it. The
  creases are drawn once above everything that lay on the card then, and pieces added or moved later get none or keep their own.
- **Cracks in print** (`cracks.ts`, from the folds in `lines.ts`): `straightened` first lays every fold along a ruler (the mesh lets it wander up to
  0.75 mm), and relief and cracks both use that. Long folds that stayed sharp break most, as thin lines with gaps; an edge of a facet under some
  3 mm hardly breaks. Where folds meet the print flakes off: next to nothing at most such places, a ragged patch of a few mm along the sharpest fold at a few.
  Between them lies a web of very faint hairs, and specks: tiny and faint anywhere, a few larger ragged ones beside cracks only. All of it is kept as short strokes in mm (`CreaseMap.bits`), not as a picture:
  read from a picture of the map's size hairs came out in crumbs. Real blue print has 1.84 cm of plainly white line on every cm2. The more folds a sheet has
  the less each has to give (`LOAD`): without that, thin crushed paper had 3.3.
  **Cards from version 1.0.0 keep their look:** the file holds the sheet, not the drawing. A sheet made since then has a mark (`format.ts` `ruled`); one without it is
  drawn with the cracks of that time (`cracksV1.ts`, `raytrace/shape/onFoldsV1.ts`; `crumple/__tests__/v1.test.ts` holds it to numbers made with the old code).
  Change how sheets are drawn again and the mark needs a new value, and the drawing of today a copy. Version 1.0.0 opens new sheets too and draws them its own way.
- **3D paper and Ray traced**: the scene's ground gets the height of the sheet (`heights.ts`), so everything lies on the real creased
  sheet. The white cracks in the ink are not drawn there.
- **The outline** (`edge.ts`, one source for everybody): the sheet stores how far each point ended from its flat place; the paper near
  the edge (26 mm in) is drawn there, the middle stays dot for dot. Never outside the flat card. Standard paints the card flat as
  always and then moves the finished picture (`render/edgeWarp.ts`: in the scene when a table is around the card, when the picture is
  laid on the desk otherwise); the 3D modes move the points of their sheets (`three/scene3d/build.ts`). Straight by `straightEdge`:
  print, cut-out kit, the two inside pages in one picture, moving parts, the advent calendar. A file without a table: see-through beyond
  the edge if it was asked for with `cutOut` (PNG, envelope, thumbnails, films), else straight. `crease.edge` is never stored.
  The 3D card view (closed, open, standing) makes its own four faces: `ui/pages/card3d/book.ts crumpleOf` gives them the creases and
  the outline, running out to nothing at the fold. The outline drawn round a picked piece follows too (`viewport/geometry.ts followEdge`).
  Without creases nothing of this runs or is compiled.

### Glue, wet and dried

- **What.** White glue and glitter glue can be left "Still wet": `wet: true` on a piece's glue look or on a glue brush
  layer. Absent means dried, the default at every skill level. Wet is opaque, glossy and raised; dried school glue is
  clear (`glue/shaders.ts`, `u_wet`; the control is in `ui/panels/LookSections.tsx` and `KindProps.tsx`).
- **Apart from that**, `model/glueCure.ts` sets how long a glue takes to set, which decides how much a lifted piece
  tears (peel marks).
- **Guard.** `glue/__tests__/stillWet.test.ts` (look and file); `model/__tests__/glueCure.test.ts` guards the curing.

### What hands leave behind (`app/src/marks`, RND-240)

- **What.** On a card made at a low skill: dried glue past an edge, crumbs and wiped smears of it, clear and glossy; colour of dark paper on lighter paper beside it, on the
  rim of a light piece and under the next finger; fingerprints at the card's edge; the pale core at the corners of a strongly coloured card. A few places a card.
- **Who rules it** (`amount.ts`). Glue: each piece's glue mess. All else: the skill of keeping tidy times "Handling marks". None from Master paper artist up.
- **How.** `plan.ts` chooses places from the built pieces, `paint.ts` paints each as a small picture (10 dots a mm), `layers.ts` keeps them as ink
  (`BuiltPiece.ink`; `gloss`: dried glue, which shines however clear it is and, in photos, covers evenly where wax catches on the fibres: `raytrace/matter/clear.ts`, slick). They travel in `RenderInput.hands`, beside the layers and not among them, or hot
  glue would be pressed by them and a dragged piece in 3D paper built anew at each step. 3D paper and photos lay them on the finished sheets
  (`three/scene3d/build.ts`); the Standard view has them among its layers (`marks/among.ts`).
- **When.** Only `amount.ts` and `among.ts` are there from the start; the rest is loaded after the first picture, and the plan is made in steps once the card
  has come to rest. Files and photos wait for it. While a piece is in the hand nothing is planned.
- **Saved.** `Project.markedAs`; the marks themselves are not saved, they come out the same each time.
- **Guard.** `marks/__tests__/handMarks.test.ts`, `raytrace/photo/__tests__/needsHands.test.ts`. Pictures: harness scene `making-marks`.

---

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
  paper wave (`makerSignal.ts` decides when, `wave.ts` how: a few pieces a picture, the root once, half way); a new kit piece whose paper is its `::before` joins with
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
- Where more layers are to be made anew than can be worked on at once (the skill of the whole card), they take turns
  (`takeTurns`): one layer more than there are workers at a time, each begun with the value of that moment. While the hand is
  at work each gets previews only, those in sight, the one with the fewest first and then the one that changes most on the
  screen for its work (`Engine.onScreenPx`, the workers' time for its last build). New layers do not stand in line.
- A piece cut anew takes the place of the one on screen when it is on the graphics card: up to 100 000 texels in the frame
  itself, more in slices between the frames (`Engine.forScreen`). Until then the layer counts as being built. Files always take
  the newest.
- What the first picture of an opened card needs beside its pieces (peel marks, glue, the bend of the sheet) is begun when the
  card is set (`Renderer.foresee`).
- The workers also make reliefs that are no pieces (`build/relief.ts`): a glue stroke and the bend of the card's sheet in another
  hand. The one that is there stays until then, and the picture says so (`PassContext.lack`, `olderWillDo`).

### Workers

| Worker | Files | What it does | Without it |
|---|---|---|---|
| Piece workers | `app/src/build/worker/pieceWorker.ts` (entry), `handler.ts`, `pool.ts`, `protocol.ts`; driven by `app/src/build/pieceJobs.ts` | Cut + rasterize: signed distance field, fields, glue map, albedo; resampling of image masks. At rest after the start each cuts four small practice pieces that nobody sees (`practice.ts`): a worker's first cut takes two to four times as long as its later ones. And all that fire does (`burn/work.ts`, asked for by `burn/ask.ts`) | Main thread, bit-identical results |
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

**Dust in photos** (RND-223, `raytrace/matter/dust.ts`): a photo of a card with `dustedAs` adds a few tiny bodies to the traced scene (paper bits, lint,
fluff), placed per piece from its id and outline; the amount follows `finish.handling`. The other two views do not draw it.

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
threads (`KHR_parallel_shader_compile`), completion is polled and never waited for (without the extension: as many
per tick as there is time for). It begins before React puts the page together (`main.tsx`, `engine/early.ts`). What a card with nothing
on it is drawn with (`BARE`, and `render-piece-blank`) is handed over first, and that card waits for nothing else (`standIns.ts` `bareCard`). Until the warm-up ends the engine's status is "warming" and no frame is rendered (a render would force a
blocking compile); after 90 s (`WARM_TIMEOUT_MS` in `engine/Engine.ts`) it renders anyway and redraws once the
warm-up settles. **In a browser that has not made these programs yet** (`render/madeBefore.ts`: a note tied to their
texts, so an update counts as new) the whole piece program and the table, tape and glue that the card is not drawn with are handed over once its picture is out, or at once
when a card, a tool or a file wants them (`render/programSteps.ts`, `BESIDE`), the small ones that only some cards need right before (`render/rarePrograms.ts`);
a card that is only asked about yet counts as one that is opened (`Engine.expectCard`), and at a later start the small ones that only it needs are begun then and waited for (`Renderer.rareSoon`); at every later start all go in one go, in the same order as ever, but a card waits only for the glue that is on it, and those of `BARE` are asked about before all others (`GLKit.first`). Whoever sends something that takes long there says so (`GLKit.sent`), and nobody asks the graphics process anything before it is through with that (`through`): the page would stand still for it (NFR-210). **Drawing in software** (`gpu/software.ts`: no graphics card) only what every card needs and the piece
programs are handed over at once; table, tape and glue follow one at a time with a rest between, once the picture is out and
nothing has gone on for 3 s (`render/programSteps.ts`), or at once if somebody waits (a card that has them, the tool in hand, a
file). There the tiny first draw (`prime`) is left out where the browser makes a program anew for its real draw. What is asked
for after the start comes at most two at a time, only while the page is in sight, and after `pagehide` nothing is handed
over or asked (`render/pageSight.ts`). In software no picture is begun from `beforeunload` on either: the browser reads each
one back, and the page stands still that long. The log gets `[renderer] shaders ready in N ms` with per-program times (`Renderer.warmTimes`). The
Render tab's gallery tiles show "Preparing..." until their idle program is ready (`CAPTURE_CAPS.ready`).

**What the start reads.** The windows, the closed panes on the right, what leaves and arrives and the folded card's 3D view are parts that come
`later` (`util/later.tsx`): fetched one after the other once the card stands there, or when they are opened. So is the program of the properties panel, and code the page runs only after a press or when a
worker has failed (`laterCode`). None of it while a card that was said yes to is on its way (`project/onItsWay.ts`, only where the drawing programs are kept). Not React's `lazy`, which keeps back for
0.3 s what has come once its empty place was shown. The first thing on the screen (the start question, the quick card) is there before React begins.
`util/__tests__/later.test.tsx` follows every import from `main.tsx` and names the road by which one of them comes in again. The page's own script is `start.ts`, which only begins
`main.tsx`: at once, or one screen frame on where `frame.js` has put up the frame of the last start. What asks for its size on the page while that is first put together does so through `ui/kit/sizeAtStart.ts`, or the browser lays out the whole page in the middle of it (NFR-210). The program is one file, which `index.html` names with its styles (`firstPlugin.ts`). The build takes
the comments out of the shaders' texts (`glslPlugin.ts`).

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

### 7.5 The Render tab

The right panel has five tabs: Layers, Style, **Render** (it says Light), Assets and History (`app/src/ui/panels/RightPanel.tsx`). The
Render tab (`app/src/ui/panels/scene/ScenePanel.tsx`) is where the card is photographed. Its sections:

- **Presets**, and "Style's scene" to reset everything to the style;
- **Lights**: the LightPad (`LightPad.tsx`: the lights seen from above, drag a puck to move a light; keyboard
  accessible), the light list and editor (`KelvinSlider.tsx` for colour temperature) and evenness;
- **Room** (with the photographer for hand-held captures);
- **Mood** (grade, exposure and the one white-balance control);
- **Camera**: the look gallery (`CaptureGallery.tsx`, thumbnails from `app/public/capture-thumbs/`), the controls of
  the current look (`CaptureControls.tsx`) and the table. The section is described as data in `captureUi.ts`
  (unit-tested: control budget, tooltips, undo labels, generic names only); `captureCaps.ts` hides every tile and
  control the renderer does not ship;
- **Paper**: paper texture (0 to 2, 1 = calibrated on real paper) and handling marks.

Each section shows when it differs from the style's scene and can go back to it. All edits go through
`app/src/ui/panels/scene/sceneOps.ts`: presets, resets, add / remove / duplicate / make-main and toggles are one undo
step each; a LightPad drag is one step; sliders coalesce per light and field. The first edit of a card without a rig
creates the rig in that same step. Opening the tab starts compiling the idle capture programs.

### 7.5b The candle behind the card, windows and secrets

What is kept (`model/candle.ts`): `Project.candle` (`v`, `on`, `light`), `ShapeLayer.window` (`v`, `tissue`: a colour, or null for an open hole) and `behind` on a piece glued behind the card. A card without any of them has none of the keys.

- `Engine.renderInput` takes windows and secrets out of `layers` and hands them over as `RenderInput.candle`. The three renderers therefore draw the card as always, and `Renderer.sceneAndCandle` draws the light and the holes over the result (`candle/pass.ts`, loaded on first use). Without a candle, a window or a secret the field is absent and nothing extra runs.
- How much light a sheet lets through is one table for all three renderers, the foam pads and the candle: `sheetTransmittance` in `model/papers.ts`. `model/transmission.ts` adds what only a light behind needs (colour, clouds, tape, glue).
- The night camera (`nightExposure`) exposes up to 2.5 times longer for a card that lets little light through (`cardThrough`). Bright parts keep their exposure.
- Glue is drawn from its own stroke maps (`glue/strokes.ts`), so brush marks and ridges show. The tissue behind a window (`candle/tissue.ts`) is the hole made 5 to 10 mm larger and cut with the scissors code at the card's skill.
- The flame (`candle/flame.ts`) is a calm 12 s loop at 15 frames a second. A flicker repeats only the last pass. It stops in a hidden tab, for reduced motion, during a drag and after 60 s without input.
- "Look behind the card" (`ui.behindView`) shows the front as a ghost and the secrets on top, not mirrored. Picking follows it (`inView`).
- Print copies (`export/choices.ts`) put the candle out and set `print`: windows are white with a cut line. `candle/film.ts` makes the film of one loop; the send dialog offers it while the candle is lit. The other films and the card in fifty years are photographed under a lamp, with the candle out (`candleOut`).
- A crumpled card: `filter()` multiplies the card's own creases (`CreasePass.sheet`) into the light: each facet by its angle to the flame, darker along the folds, lighter where the print cracked. While the card is being crumpled the lamp is on and the candle put aside (`ui.byLamp`, `candleOut`), so no glow is left on the empty desk.
- Parts that move (`mech/art.ts`) are photographed by candlelight too. Windows and secrets are in every one of those pictures and never count as a piece on or over a moving part.
- Not covered: the tilted view and the folded card standing open show neither candle nor windows; glitter does not block the light.

### 7.6 Zoom and texture classes

How each class of texture reaches the screen at a zoom (the full per-class table of sizes in mm, footprint fades and
float strategy, RND-141, comes with the detail lanes of `docs/ZOOM_TEXTURES.md`):

| Range | Path | What a texture class shows |
|---|---|---|
| S = zoom x dpr <= 1 | whole frame at a 1/4-octave scale, mipmapped (7.4) | each class at the frame's scale, minified; byte-identical to before lane W2 (G1) |
| S > 1 | the view frame at S exactly (7.4, lane W2) | each class as the export at scale S draws it: paper tooth, fibres, print screens, cut and torn edges, tape, glue, lettering and the capture (grain, glare, lens) are evaluated per device pixel, so edges stay about one device pixel wide at every zoom and the view equals the export crop (G2) |
| desk (mat and table) | `render-desk`, per device pixel from mm (lane W1) | analytic at every zoom; drawn at the true pan |

Design notes: one rule serves all classes. Nothing is magnified from a lower-resolution frame above S = 1 (except a
glide draft, within 1.09 x, and the S_eff fallback when the window exceeds the budget), so a class gains visible detail
exactly when its shader has detail at that scale; the detail lanes add the finer octaves, the view frame does not
need to change for them.

---

### Fire (the match, and "Burn the edges")

The user holds a match over their own card (Edit menu or a right-click on the card: `burn/session.ts`, which is all of
it that ships at start-up). `burn/BurnLayer.tsx` lies over the viewport while the match is out.

- **What burns** is stored per thing, in its own coordinates (`model/burn.ts`, a small versioned map of scorch, gone
  and melt): `Project.burn` for the card, `LayerBase.burn` for a layer. So a burn moves with its piece. What fire
  took is ash: it makes no scraps on the desk (`desk/session.ts` burntAway).
- **How it looks afterwards**: `build/burnPiece.ts` turns holes into the piece's real outline (every renderer, the
  export, the print and hit testing see them) and browns and curls the surface; `render/burnCard.ts` does the card.
  Glue and glitter are drawn by their own passes, which read the card's burn as a small texture (`burn/charTex.ts`):
  hot glue browns and bubbles, glitter stays and blackens. A hole shows the cutting mat, or the table when the table is
  shown, in all three renderers; a card that opens shows the inside page (`burn/underPage.ts`, Standard renderer only)
  and gets the mirrored burn on the other face of the sheet.
- **While it burns**: `burn/sim.ts` (grid, pure) holds up to four stacked levels, each of the real paper's kind and
  thickness (`burn/grid.ts`); `burn/view.ts` draws the card from one picture per level, so a hole shows what really is
  underneath. The flame never flashes; with reduced motion it stands still.
- **Nothing waits after a press**: the pictures and the grid are made once, when the match is taken (about 1 s), and the
  fire goes on in the same grid. The builder rebuilds the card behind the live view, which leaves when the real picture
  is ready. Undo and redo put the grid back from memory (one snapshot per project the match has seen).
- **Paper tape** (masking, washi; strips with `TapeLayer.charV`, `burn/tape.ts`) burns as a glued piece of paper and gets a burn map of its own. It has no built
  pieces: its outline is cut by `build/tapeHoles.ts` (as `ownEdge`, for all views), its brown and char come from `burn/tapeFire.ts` into a program of
  its own in the tape pass (`tapeFS(kind, debug, true)`). Other tape, and older strips, shrink and darken.
- **Beside the page**: what the fire did is worked out by the piece workers, as jobs of plain numbers (`burn/work.ts` lists them; `burn/ask.ts` asks): the
  marks (`burn/result.ts`), each burnt piece (`build/burnPiece.ts`), the card's own colours (`render/burnCard.ts`), what is left beyond a burnt edge
  (`render/burntShape.ts`). Each is one generator, which a worker runs to its end and a page without workers runs in steps, so the bits are the same
  (`burn/__tests__/worker.test.ts`). Large arrays are copied in steps and then handed over. A draw that lacks one of them says so (`Renderer.lack`).
- **Large changes in 3D paper** (a burn among them): the Engine asks the renderer once for every picture on screen what it shows (`EngineRenderer.shownFor`). While a card of which
  much changed (`three/render/held.ts` `muchChanged`) is built in steps and made ready (`ThreeRenderer.dress`), that is all of the card from before, never a mix; a file never asks. It is
  not begun before all pieces are cut, and thrown away when the card changes meanwhile. `Engine.whenShown` waits for the new card: before something over the card is taken away.
  A card that stands open is made ready the same way (`poseSoon`, `ScenePose.late`).
- **One changed thing in 3D paper** goes the same way (`anew.one`), with two differences: what is on its way is finished and shown before the next is begun (typing, a slider), and a
  hand that takes hold of a piece has it finished at once. `SceneBuilder` lays only those sheets anew whose ground differs (`Cached.rest`, `on`: all else in the key, and the cells under
  the sheet by name, as `layDown` noted them); a burnt edge is cut up by the plan kept from the last time (`burntSheet.ts` `CutPlan`).
- **Made ready before a card is shown** (`ThreeRenderer.dressNow`, in slices): the films of tape and glue (`DecalPainter.ahead`, `FlatPainter.ahead`), what fire left on tape and the programs only
  such a card needs (`filmsReady`), the looks and shapes of sheets, films and glue (`SheetSet.ahead`), and where each kept sum differs (`changedAhead`). three deletes a program with its last material:
  `programShelf.ts` keeps one emptied material of each, up to 96. Hot glue that comes while an open card is made ready does not throw it away: it is shown, and built again with that in steps.
- **Nothing keeps an earlier card**: a key that is kept names its objects and does not hold them (`Renderer.ts` `named`), a sum keeps of its card only what it compares (`sumMask.ts` `seenOf`), a
  finished job is let go. The small pictures of the pages and of the history use the builds of the card on screen and it uses theirs (`LayerBuilder.borrowFrom`): same key, same build.
  `tests/perf/changes3d.mjs --memory yes` tells what the page holds after each change, `--heap <change>` who holds it.
- **What the time until a change is seen is made of** tells `tests/perf/changes3d.mjs --when yes` (`whenBook.mjs`): the pieces (by the workers), then the scene, then what is made ready. To keep it short:
  the cut of a piece that is as it was cut stays with its build (`build/builder.ts` `own`), so that it only burns; burnt pieces are browned by the workers while others are still being cut
  (`ThreeRenderer.layerBuilt`, `singeAsk`); outlines are cut by each other along their rims only (`geometry/coverRuns.ts`); a builder puts the other pages of a folded card aside (`SceneBuilder.turnTo`) and can
  begin with what another has made (`startFrom`); the table in the look from the side is not painted while pieces are still coming (`useTiltedDesk.ts`). An engine off screen that is done for now keeps
  nothing of the card (`Engine.putAway`).
- **A strip picture in 3D** has its scene built in steps when nothing else waits (`ThreeRenderer.readyFile`), its hot glue awaited from the workers (`follow.ts`), which is what a file
  presses itself. **The table in the look from the side** (`desk/ui/useTiltedDesk.ts`) is painted in steps, one painting at a time; `desk/ready.ts` has it made before the look begins.
- **The torn edge of a card** is made beside the page for every view: `build/cardEdgeSoon.ts` asks a piece worker for the outline and its distances, and what calls `cardOutline` or `cardEdgeField`
  afterwards finds them. `Engine.edgeAway` keeps the last picture until then (not under a hand), `Engine.ownSoon` tears what lies across the edge, and `Engine.edgesReady` has all of it ready before a file is drawn.
- **Meanwhile the edit counts as made** (`state/unfinished.ts`): the store has it worked out on the page at once and written before any other edit,
  undo, redo or another card, and so does every press of the hand or a key except on what is marked `data-unfinished-ok` (picking a piece, the match).
  Burns are written in the order they were made, with what was picked then (`updateProject` `asOf`). Tests: `burn/__tests__/meanwhile.test.ts`.
- **One press = one undo step**, worked out when the fire is out. Escape or Ctrl+Z while it burns leaves nothing.
- **Skill is the hand** (`burn/hand.ts`): shake, lag, how long it holds on, how far the fire gets from the flame.
  God-like burns exactly where it points.
- The fire goes out by itself when 42 % of the card shows as a hole (counted where the picture cuts it, `HOLE_F`);
  "Burn the edges" keeps to the same limit. In a development build `window.gluesdayBurnSpeed` runs the fire that many
  times faster (to try the stop).
- **"Burn the edges" of a folded card** burns its three open sides on all four pages, as if it was held shut (`burn/edges.ts` OpenSides): one job beside the page
  (`burn/result.ts` openSteps), the outer face of each sheet first, whose holes the inner face then has (`MarksAsk.through`), and one undo step.
- **With other things**: creases are left out where the card is gone (`render/shaders/crease.ts`), and the ball of
  "Crumple the card" is see-through there (`crumple/show/holes.ts`). By candlelight a hole is as open as a window
  without tissue and brown paper lets less through (`candle/pass.ts`). A moving part takes its holes with it
  (`mech/burnt.ts`); one whose pin, fold or pocket edge is gone stands still, and a pin or button with no paper round it
  drops off (`burn/grid.ts`). The status line says which part stopped and why (`mech/stopped.ts`); the screen, the
  cut-out kit and "A card they can move" all read the card with `resolveMechanisms`, so they agree.
- **What hangs on nothing** comes off when the fire is out (`Sim.crumble`): charred slivers under about 3.5 mm crumble,
  and a scrap cut loose all round (less than an eighth of the card) falls away. The whole stack counts as one, so a
  scrap something is glued across stays. This can take the hole a little past the 42 %.
- Glue smeared out beyond a piece's outline goes where what it lies on goes. The card's map is one cell wider than the
  card all round, so that no thread of paper is left along its edge.

## 8. Project files, history and compatibility

### The `.gluesday` file

```
<name>.gluesday             a plain zip
  project.json              the Project (format 'gluesday', version 1)
  assets/<assetId>.<ext>    one file per entry in project.assets: originals, masks, generated pictures, references
  assets/thumbnail.png      a small rendered preview (optional; not in project.assets)
```

`project.json` has a `groups` key only when the card has groups (never an empty one); see
[Layer groups](#layer-groups). A damaged `groups` block (and one from a newer version) is repaired or dropped on
open with one warning; the card always opens.

Pictures are stored, everything else is deflated (`app/src/project/zip.ts`). Reading accepts a zip that wraps
everything in one folder and a bare `project.json`; a missing asset is a warning, not a failure.
`app/src/project/io.ts` saves to the backend (`Ctrl+S`, save as, open, list, delete) and falls back to a browser
download when the backend is not running; dropping a project file opens it, dropping photos imports them
(`project/lifecycle.ts`). The page writes the card's description and its undo steps; the photos are read, cleaned of
camera notes and zipped in a worker (`project/pack.ts`; on the page itself when there is no worker, with the same bytes).
`Ctrl+S` while a save runs is followed by another save if the card has changed since that one began. On disk the backend keeps projects in `projects\` (or `CCC_PROJECTS_DIR`): a save streams to
a temporary file, checks that it is a zip with a `project.json` and no unsafe paths, and keeps the previous version in
`projects\.backups\`; a delete moves the file to `projects\.trash\` (newest 40 entries, 30 days).

### Undo and redo history in the file

Saved files and the autosave carry the undo and redo steps (`project/io.ts`, `project/autosave.ts`, History panel). A
card counts as unchanged only when both its state and its redo list equal what was saved or opened (`isCleanState`;
DOC-062): save, edit, undo is "unsaved". With "Saved cards keep: Off" the file holds no redo steps, so they are not
compared. A redo step that would bring back a picture the card no longer has is not written. The code is in
`app/src/project/history/`:

| Module | What |
|---|---|
| `format.ts` | Formats, limits and shared types: `history.json` in the zip (format `gluesday-history`, `v` 1; a reader that finds a higher `v` ignores the history and still opens the card), 150 steps per side, size budgets, and the store API the codec expects (`installHistory`, `jumpBy`, `jumpTo`) |
| `diff.ts` | A structural diff chain: arrays of objects with unique `id`s are matched by id, `apply` is copy-on-write, untrusted steps are validated |
| `file.ts` | Writing and reading `history.json`. Private by default: a saved file never carries a picture the card no longer has, unless "Also keep photos you removed" is on (undo side only, 8 MiB) |
| `record.ts` | The autosave record's history: the full in-memory history (150 steps per side, 4 MB of step JSON, 64 MiB of pictures) |
| `trim.ts`, `restore.ts` | How much fits; restoring a chain newest first, every snapshot through `normalizeProject` (a piece that did not change is read once). A limit on the counted work, not on the time, stops only a damaged file, so a busy computer never costs a step |
| `nav.ts`, `prefs.ts` | Undo / redo by n steps, History list rows; the "Saved cards keep: Off / 20 / 50 / 150 steps" preference (default 150 since 19 Dec, owner decision history-steps) |
| `plan.ts`, `openGuard.ts` | Crash restore: offering the card "without the last change", and asking before opening a card that crashed |

Requirements: DOC-046 to DOC-063 in the ledger.

### Versions and compatibility

**Decision (U022, requirements NFR-055 to NFR-059): Gluesday has no users yet, so there is no backward compatibility
for now.** No migrations, no legacy-parity work and no new readers for old formats. Two things stay so that
compatibility can be added later:

- **Version fields** on everything stored: `project.json` `version` (1; `CURRENT_VERSION` in
  `app/src/project/zip.ts`: a file from a newer version is refused with a clear message), the autosave record `v`, the
  IndexedDB `DB_VERSION` (`app/src/project/idb.ts`), the log mirror `v` and `history.json` `v` (`HISTORY_VERSION`).
- **One seam**: `normalizeProject(json, warnings)` in `app/src/project/zip.ts`. Opening a file goes through it, and the
  history codec runs every snapshot through it; conversions of old data go there and nowhere else. An autosave restore
  currently installs the stored project as it is.

Compatibility code from before this decision is still there and may stay until it gets in the way: the `.xmascard`
reader (frontend `PROJECT_EXTS` / `PROJECT_FORMATS`; backend `LEGACY_EXTS` in `backend/projects.py`), the
`migrateFinish` and legacy-mirror logic of the capture, `legacyRig` for cards without a rig, the IndexedDB name
`cut-paste-christmas` and the localStorage keys. New work does not add to it. What will be needed once there are users
is listed in `docs/REQUIREMENTS.md`, section
[Compatibility to add later](REQUIREMENTS.md#compatibility-to-add-later).

---

## 9. Autosave, crashes and the log

```mermaid
flowchart TD
  Boot["Page load: main.tsx imports diag/boot.ts first"] --> Install["installDiagnostics: session marker, log, error capture"]
  Install --> Prev{"How did the previous session end?"}
  Prev -- "closed normally" --> Corner["'Unsaved work found!' corner note, if a closed window left unsaved work"]
  Prev -- "crashed" --> Crash["Crash note: restore the card or its earlier copy, start fresh, throw it away, or reopen the saved card"]
  Crash --> ViewLog["'Do you want to view the log file?' then the log viewer"]
  ViewLog --> Corner
  Install --> Helper{"Did the backend crash last time? (/api/health previous_crash)"}
  Helper -- "yes, not shown yet" --> HelperNote["'The AI helper stopped unexpectedly last time.' with its log"]
```

**Session marker and crash detection** (`app/src/diag/session.ts`). Every page load is a session with a short id. A
map in localStorage (`gluesday.sessions`) records running / closed / crashed; localStorage writes are synchronous, so
the marker survives a renderer crash. Each session holds a Web Lock (`gluesday.session.<id>`) for its whole life: a
"running" session without its lock crashed, one with its lock is another open window. Without Web Locks a 5 s
heartbeat decides.

**A start that was cut short** (`app/src/diag/startMark.ts`). The browser writes localStorage to the disk about 5 s later, so
when all of it is killed in the first seconds of a start the marker is lost. A copy of it stands in a small IndexedDB
database (`gluesday-start`), on the disk before a card is loaded (at the page's start, at Restore, at opening), and goes
once the card is drawn and 7 s have passed. A session that said goodbye never counts. One such start is a line in the log;
two in a row are told with the crash note, as a crash that comes again. `app/tests/diag/start-killed.mjs` kills a real browser.

**Frontend log** (`app/src/diag/log.ts`): `log.debug / info / warn / error(source, message, data?)`. A ring of the last
1000 entries; a crash-surviving mirror of the last ~300 entries in localStorage (`gluesday.log.<session>`, last 3
sessions); shipped to the backend with `POST /api/log` every 2 s (right away after an error, a keepalive post on
page hide, a queue with back-off while the backend is down, and unacknowledged entries of earlier sessions re-sent at
the next start). The session header and the first 30 warnings and errors are never dropped. `installDiagnostics`
(`diag/install.ts`, run first from `main.tsx` through `diag/boot.ts`) captures uncaught errors, unhandled rejections,
console errors and warnings, WebGL context loss (a note asks to reload), long tasks and memory, and shows at most one
"Something went wrong (it's in the log)." note per minute. `diag/breadcrumbs.ts` logs dialogs, status messages, busy
work, card changes and style switches.

**Error boundaries.** The top-level boundary (`main.tsx`, `ui/diag/ErrorBoundary.tsx`) shows the crash screen
(`ui/diag/CrashScreen.tsx`: "Oops, something came unglued.", reload, view the log) after `diag/fatal.ts` marks the
session crashed, logs the error and tries a forced autosave for up to 3 s; a plain page without React is the last
resort. Each region (toolbar, viewport, right panel, dialogs) has its own boundary (`ui/diag/RegionBoundary.tsx`): "This
panel came unglued", logged at error level, the rest keeps working and the session is not marked crashed.

**Autosave** (`app/src/project/autosave.ts`, `idb.ts`) writes the card and its pictures to IndexedDB: one record pair
per browser window (`autosave:<session>` and its earlier copy `autosave-prev:<session>`, rotated at most every 5
minutes; pictures in a shared `blobs` store). It saves 2.5 s after the last change (at the latest 12 s into continuous
editing, in an idle moment; while a hand drags something it waits until the hand is still, but not beyond those 12 s:
`project/hand.ts`), every 20 s as a safety net, when the tab is hidden, synchronously on page hide, and as a
checkpoint before risky work (export, generate, cutting mat, photo import, opening another card). At start-up the pairs
of windows that are gone are checked: unsaved work is offered (the crashed window's own card first), saved or empty
pairs are deleted, at most 10 recoverable pairs are kept.

**Startup flow** (`app/src/diag/startup.ts`, started by `project/lifecycle.ts`): see the diagram. The notes live in
their own React root (`ui/diag/DiagHost.tsx`) and wait for one another, so they never overlap.

**Log viewer** (Help, "Crash log...", `ui/diag/LogViewer.tsx`): session picker and level filter; the lines come from
the log file (`GET /api/log`) merged with the browser's own copy (`diag/logSource.ts`), so it works when the backend is
down; open the file or its folder, copy, save as text, and the backend's own log.

**Backend side** (`backend/applog.py`): `app.log` (the frontend's log as plain text, one line per entry, 2 MB x 5
rotated copies), `crash.log` (faulthandler: a traceback of every thread when the backend dies of a native crash, and
uncaught exceptions), `server.log` (2 MB x 2) and the console logs, all in `backend\logs\` (or `CCC_LOG_DIR`). The
marker `backend.running` is written at start, touched every 30 s and removed on a clean shutdown. Found at the next
start while its process is gone, it means the previous backend crashed (not when Windows shut down soon after the
marker's last touch, or the computer restarted since); `/api/health` then reports `previous_crash` once per run.

**Debugging aids.** The build id is in every session header. `app/scripts/symbolicate.mjs` maps minified frames back
to source lines with the build's source maps. DEV builds only: `window.__gluesdayDiag.crash('render' | 'region' |
'error' | 'rejection' | 'context' | 'hang')` (`app/src/diag/devCrash.ts`) and `window.__projectIO`
(`app/src/project/devHooks.ts`) for the end-to-end tests.

---

## 10. Backend

FastAPI on 127.0.0.1:8765 (`backend/server.py`). Modules: `guard.py` (request guard), `applog.py` (log, crash handlers
and marker), `projects.py` (project storage), `references.py` (reference library), `download_models.py`, and `ai/`
(`config.py` paths and environment, `hub.py` model files, `segment.py`, `matting.py`, `generate.py`, `vram.py` GPU
memory manager, `offload.py`, `refine.py`, `maskops.py`, `imageutil.py`). `backend/README.md` has the full field lists,
the models and their licences, the VRAM strategy and measured timings.

### Request guard (`backend/guard.py`)

The backend listens on 127.0.0.1, but any web page the user opens could still send it requests (CORS stops a page from
reading answers, not from sending a form post that saves, deletes or starts a GPU job). The guard is the outermost
middleware and checks every request:

- **Host** must be sent, once, and name this computer (`localhost`, `127.0.0.1`, `::1`), which also stops DNS rebinding;
- **Origin**, when present, must be the app itself (the backend's own address);
- **Sec-Fetch-Site**, when present, must be `same-origin` or `none` (typed, a bookmark). A link in another page may open
  the start page `/` in a tab, and nothing else.

Anything else gets 403. Requests without an Origin (same-origin reads, scripts, tests) pass. The log endpoints add a
JSON-only rule (415). The Vite dev and preview servers are not on the list: their proxy (`app/vite.config.ts`) puts the
backend's address in the Origin of requests from the page it serves itself, so another program on the same port gets
nothing. Other limits: a request body is at most 1 MB, a picture 256 MB, a project 2 GB (413); a picture
is refused by the size in its header, above 8192 pixels a side or 40 million in all, before it is decoded (400).

What it does not do: tell people apart. Every program and every account on this computer can ask it for the saved cards, and
with `CCC_ALLOW_NETWORK=1` every device on the network can.

Every answer carries the security headers (`guard.SECURITY_HEADERS`): a **Content-Security-Policy** that lets the pages
load only what the backend serves, plus `blob:` / `data:` pictures, films, fonts and workers the app makes itself;
`X-Frame-Options`, `nosniff`, a same-origin referrer and opener policy. **A feature that needs something new (another
host, an inline script, `eval`, WebAssembly, an iframe with a page in it) works on the dev server and fails in the built
app until the policy allows it**: try new features in the build. Tests: `backend/tests/guard_test.py`, `server_test.py`,
and `app/tests/csp.mjs` (the test build in a browser, served with `CCC_DIST_DIR`; lists every violation).

### API

There is no `/docs` or `/openapi.json` (those pages load scripts from the internet); this is the list.

| Method and path | What |
|---|---|
| `GET /api/health` | `{ok, device, gpu, models: {segment, matting, generate}, vram, warmup, uptime_s, version, previous_crash}`; never waits for the GPU. The app polls it (`app/src/ai/status.ts`) |
| `POST /api/drawn` | The page says, once, that its first picture is on screen: the AI part may get ready; returns `{ok}` |
| `POST /api/models/unload` | Drops every model from VRAM and RAM (they load again on next use); returns `{ok, vram}` |
| `POST /api/segment/prepare` | Multipart `image`: `{image_id, width, height, cached, ms}`; caches the image embedding (`image_id` is the content hash) |
| `POST /api/segment` | JSON `{image_id, points, labels, box?, text?, multimask?}`: `{masks (base64 PNG, best first), scores, ...}`. 404 means the image is no longer cached: prepare again |
| `POST /api/matting` | Multipart `image`: `{mask, source, ms}` (automatic subject cut-out) |
| `POST /api/image/heic` | Multipart `image` (a HEIC/HEIF photo, by its first bytes): `image/jpeg`, upright and without the camera's notes, by Windows' own decoder (`backend/heic.py`; also without the AI part). 400 if not HEIC, 415 with what to do if Windows cannot read it |
| `POST /api/generate` | JSON `{prompt (or subject / style / extra), width?, height?, steps?, seed?, quality: 'fast' \| 'quality', count?, cutout?}`: `{images: [{image, mask?, seed, bbox?, ...}], ...}`. One generation at a time; others queue |
| `GET /api/projects` | `[{name, updatedAt, size}]` |
| `GET`, `PUT`, `DELETE /api/projects/{name}` | The `.gluesday` zip bytes (see [section 8](#8-project-files-history-and-compatibility)) |
| `GET /api/projects/{name}/thumbnail` | The file's `assets/thumbnail.png` |
| `GET /api/references` | `{categories: [{slug, title, notes_md, images: [...]}], thumb_widths}`, gzip-compressed when accepted |
| `GET /api/references/files/{category}/{file}[?w=px]` | A reference image, or a resized JPEG cached under `references/_thumbs/`; also served at `/references/{category}/{file}` |
| `POST /api/log` | `{session, entries}`: `{ok, acked, written}`. JSON only; at most 512 KB and 200 entries; an entry sent twice is written once |
| `GET /api/log` | `?session=<id>&tail=<n>`: that session's lines from `app.log` and its rotated copies; `?file=server`: `server.log` plus the tails of `crash.log` and `console.err.log` |
| `POST /api/log/open` | `{which: 'app' \| 'server' \| 'folder'}`: opens a fixed log file, or the folder, on this computer. It never takes a path |
| `GET /{path}` | Production: `app/dist` with a single-page fallback |

Errors: 400 for bad input, 404 for an unknown image or project, 503 when a feature is unavailable (no CUDA GPU, model
missing) or VRAM ran out; the body is `{detail}`.

### AI models

Click and box selection with SAM 2.1; text selection with Grounding DINO plus SAM 2.1 (SAM 3 is used when it was
downloaded); automatic cut-out with BiRefNet; picture generation with SDXL-Lightning ("fast") and FLUX.2 klein 4B
("quality"). Everything runs locally; models are fetched up front by `backend/download_models.py` (pinned revisions,
stored in `backend\models\`). SAM 2.1 and BiRefNet stay on the GPU and are warmed up at start; generators are loaded
lazily and parked in RAM when idle, so the browser's WebGL keeps room. In the app: the cutting mat
(`app/src/ui/ai/CuttingMat.tsx`, `ui/ai/mat/*`) for selecting and cutting, the generate dialog
(`ui/ai/GenerateDialog.tsx`, prompt phrases in `ui/ai/prompts.ts`) and the assets panel.

---

## 11. References and research

- **Reference photos**: `references/<NN-topic>/` (27 folders: scissors cuts, knife cuts, torn and burned edges, folds,
  glue, tape, paper types, print and halftone, styles, lettering, Christmas crafts, paper UI, paper macro textures,
  light on paper, capture looks, layer contact, peel marks, laser-cut paper, glitter and stickers, craft workspace
  mess, and more). Each has a `manifest.json` (file, title, description, licence, author, source page) and a
  `NOTES.md`. The images themselves are git-ignored (third-party); the manifests and notes are in the repository.
- **Real versus rendered.** Every manifest entry says how it was captured: `capture` (`photo`, `scan`,
  `photo-composite`, `render`, `digital-illustration`, `ai-generated`, `screenshot`, or unlabelled), `realism_use`
  (`ground-truth` or `mood-only`), `capture_note` and `capture_disputed`. **Realism is calibrated only on real photos
  and scans of plain paper (ground truth); renders and illustrations are mood only.**
- **Research notes**: `references/research/RENDERING.md`, `RENDER_REALISM.md`, `PAPER_MECHANICS.md`, `LOCAL_AI.md`.
- **Backend**: `backend/references.py` lists the folders (folders starting with `_` or `.` are skipped), caches and
  gzips the listing, and makes resized previews on demand under `references/_thumbs/` (git-ignored, safe to delete).
- **In the app**: the full-screen Reference library, from Help and About
  (`app/src/ui/references/ReferenceLibrary.tsx`, data in `library.ts`, notes rendered by `Markdown.tsx`), with capture badges
  (`CaptureBadge.tsx`) and a remembered "Real photos only" switch (`RealOnlyToggle.tsx`). Pictures can be kept
  with the card (`app/src/project/moodboard.ts`; they lie in the Assets tab: saved in the card as `reference` assets, long side at most
  2400 px).
- **Static gallery**: `references/index.html`, built by `scripts/build-reference-gallery.mjs` (badges, filters such as
  "Real photos and scans only" and "Calibration set"), for review without running the app.
- **Sample photos** for tests: `app/public/samples/` (sources in `SOURCES.md`).

---

## 12. The requirements ledger

`docs/REQUIREMENTS.md` lists everything Gluesday is meant to do and how far along each item is:

- every user request word for word (Appendix A, U001 onwards), and the requirements that carry it;
- requirements by area with IDs: CUT (cutting), SKL (skill), PAP (paper), GLU (glue, layer contact, glitter and
  stickers), CLR (colour adjustments), RND (rendering), TXT (lettering), AI, DOC (document and editing), UI, REF
  (references, research and explainer), NFR (process and non-functional);
- a status per requirement (*Met*, *Partly met*, *In progress*, *Designed*, *Planned*, *Not started*, *Standing rule*,
  *Superseded*) with evidence as `path:line`, a test name or a commit, and an owner;
- "Recent changes to fast-moving requirements", "Open decisions", and
  [Compatibility to add later](REQUIREMENTS.md#compatibility-to-add-later).

Every change to the app is checked against the requirement IDs it touches, and the ledger is updated with it. Design
notes that are not in the repository are cited there by short name, for example "contact design (design notes, not in
repo)". Keeping this file current is requirement NFR-052.

---

## 13. Written but not wired in

Code with tests that the running app does not use. Do not count on it showing in a card.

| What | Where |
|---|---|
| Zoom detail pass (`render-detail`) | `render/shaders/detail.ts`, `render/detailParams.ts` |
| Sticker laying slip | `sticker/laySlip.ts` |
| Paper bending geometry | `model/paperBend.ts` |

---

## 14. Designed, not built yet

| Design | What it adds |
|---|---|
| maker skill mixer (`docs/SKILL_MODEL.md` E.3) | A master fader plus seven channels in place of the one skill value |
| ray-traced render mode | The 3D card with traced light (the mode is registered and says it is not there) |
| toy camera and the other unshipped capture sub-looks | See `render/capture/caps.ts` |

---

## 15. Quality bar and conventions

- **Realism first.** Check every effect visually against real reference photos, at 100 % and at viewport zoom.
- **Deterministic.** All randomness is seeded (`app/src/util/random.ts`), so a card re-renders identically; "re-cut"
  and "New variation" pick a new seed.
- **Performance.** A 5 x 7 inch card at 300 dpi (1500 x 2100) with about 30 pieces re-renders in under 50 ms on the RTX
  3080; building the pieces of a full-card photo takes under 400 ms. Respect the compile budget (7.4).
- **Local only.** No network at runtime except the app's own backend; no external fonts or CDNs.
- **Defaults are usable untouched**: a new card looks good without changes, with at most a very subtle blur.
- **Sliders read like their title**: the right end of every slider means more of what the title names (Wonkiness
  right = wonkier, Roughness right = rougher, Skill right = more skilled), the thumb sits at the stored amount, and the
  end labels read low to high of the title. Controls keep their natural names (Wonkiness stays Wonkiness). A title may
  name the good end (Evenness, JPEG quality), and then right is the good end. The slider button shows the effect it
  controls (UI-96, UI-97, UI-98; an earlier "neat on the right" rule was withdrawn on 18 Dec).
- **No gating by skill**: every tool, paper and glue is available at every level ([section 5](#5-the-skill-ladder)).
- **UI text** is plain, friendly English and names no brands or products (a test checks the Render tab's camera
  names).
- **Requirements**: cite the IDs a change touches; the ledger is updated with the change ([section 12](#12-the-requirements-ledger)).

## The little sibling (`app/src/sibling`)

A second visitor to the desk, off unless switched on (View > Little sibling). Loaded with the app: `choice.ts` (the switch, the note's state, taking off), `install.ts` and `SiblingNote.tsx`. It uses the paper cat's door (`cat/door.ts`) with its own `DoorTimes` and rules (`door.ts`, tested without a window); while off there is no door. `visit.ts` and the rest load on the first visit.

- **When**: still for 25 s, nothing open, typed, drawn or poured, no cat (each visitor's `busy` looks for the other's canvas), something done since its last visit, and no selected piece touched in the last minute. Pointer, key, wheel, drag, a change to the card or a moved view ends a visit.
- **Shown, then added**: on the way a thing is only shown (`engine.setProject` with a card that has it, Standard view only); one `updateProject` adds it on arrival. Borrowing your piece is only ever shown, so it cannot be saved moved.
- **Its things** are ordinary layers with `sibling: 1` and Daycare looks, in one group. `pourTarget`, the glue tool and the pen skip them, so your glitter, glue and drawing stay in layers of your own. `recordDesk` passes over them (no offcuts), and both copy rules (`state/recutRules.ts`) drop the mark. Its pour runs through `pourGlitter({ own })`, which leaves your tool settings, selection and busy flag alone and drops the result if you have moved.
- **Where**: `places.ts` keeps off every visible piece, tape, glue and poured path; a plain shape over 55 % of the card counts as paper; a picture used as the card's paper means it adds nothing.
- **The hand** (`hand.ts`) is construction paper cut by the app as the cat is (`cat/sprites.ts`), on its own canvas that takes no pointer input and is in no export.
- **3D paper and Ray traced**: the hand comes, the piece appears when it arrives. Not while the card is tilted.

## The toy theatre (`app/src/theatre`)

The things on the card act a little play, watched or filmed (DOC-283). Loaded only when asked for: `ui/ShowDialog` (File > Put on a show) and `ui/SendShow` (Save or send > A show) are lazy; `model/show.ts` (the saved cast) is the only part loaded with the app.

- **Reading the card** (`parts.ts`): an off-screen Standard engine renders one picture of the whole card, and one more for each player that something else lies over; each is cut along its outline. `cast.ts` (pure) decides what is stuck onto what and suggests the parts.
- **The play** (`play.ts`, pure and seeded from the card): tracks of key poses for every piece. A move asked for while the last one runs waits its turn. `motion.ts` measures speed picture by picture for the tests.
- **The stage** (`stage.ts`, `gl.ts`, `geometry.ts`): its own small WebGL2 renderer (three shadow maps, several samples a picture). The backdrop is lit evenly (a row of small lights would print each flat on it several times); a near-white card gets a sky of paper strips under it.
- **Show and film** (`show.ts`, `sound.ts`): the film uses `film/sink.ts` and `sound/mix.ts`.

## Paper snowflakes (`app/src/snowflake`)

A sheet folded to a 30 degree wedge, snipped, and opened out. A piece on the card is a shape layer with `snow` (versioned recipe: sheet size, seed, skill, the snips as cut, and which part this is). `geometry.ts` is pure and seeded: the snips are made once in wedge coordinates, `unfold` samples the sheet back through the twelve reflections (plus each layer's slip, which is zero on a fold) and every part that is no longer joined is its own outline. A line that goes right across the packet on its own is a trim (the offcut is binned); paper freed because snips meet is kept as pieces. `source.ts` hands the outline to the normal piece build with `punched` (the cut is already made) and `folds` (the creases: lift and groove, stamped by `rasterize.ts`). `SnowflakeDialog.tsx` is the snipping table, loaded on first use. The sheet is unfolded in a worker (`unfold.worker.ts`), since that is seconds of pixel work for a card with a few flakes. `surprise.ts` plans the "Surprise me" snips (mixtures of rim, middle and shapes, with bridges sized by skill). The creases are both a lean in the lift field and a faint tone in the colour (the lamp alone does not show a few degrees at card size). Ways in: the Shapes flyout, the File menu, right-click on the card; a snipped piece opens again by double-click. Not done: the lace shadow from a lamp behind (needs renderer work).
