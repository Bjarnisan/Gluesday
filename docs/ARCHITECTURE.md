# Gluesday — architecture & team brief

**Gluesday** (glue + Tuesday) is a desktop-style web app (runs locally) for making cards, invitations, posters and
collages that look like **real printed paper that was physically cut out, glued and layered**. It started as a
Christmas card maker ("Cut & Paste Christmas"); Christmas stays a featured theme (styles, demo card, quick-picks), but
the app is no longer Christmas-only. The repository folder, tools, venv and paths keep the old
`ChristmasCardCreator` name. Think Photoshop, but every element is a paper piece: printed on a chosen
paper type, cut with a chosen tool (scissors / craft knife / torn / burned / folded / pinking / deckle / laser) at a
chosen **skill level**, stuck down with a chosen glue (glue stick, PVA, rubber cement, spray, glitter glue, hot glue,
foam pads, tape), lit by a lamp and casting shadows. The look must be convincingly **hand-crafted**: imperfect edges,
white paper core at cuts, fibres at tears, glue smears, lifted corners, paper texture, print artefacts.

The owner used to make elaborate photoshopped cards; gen-AI made that too easy, so this year the card must look
hand-made. Realism of the paper simulation is THE priority. The UI itself is also styled as cut paper (several UI
themes). There are 7 project styles (2.5D diorama, cut-out cartoon, kindergarten, punk zine, scrapbook, Victorian
scraps, burnt & rustic) that can be switched at any time.

## Toolchain (Windows 11, no admin rights used)

- Node 26 portable: `C:\Source\ChristmasCardCreator\tools\node` (not on PATH). In PowerShell prefix commands with
  `$env:PATH = "C:\Source\ChristmasCardCreator\tools\node;" + $env:PATH;`
- Git portable: `tools\git\cmd\git.exe`.
- Python 3.12 + venv: `backend\.venv\Scripts\python.exe` (torch 2.11 + CUDA 12.8, RTX 3080 10 GB).
- Frontend: `app/` — Vite 8 + React 19 + TypeScript 7 + zustand + immer + fflate. Raw WebGL2 (helpers in
  `src/render/glkit.ts`).
- **The Vite dev server is already running on http://localhost:5173** (terminal tab owned by the lead). Do NOT start
  another one. If it is down, start it in the background: `powershell -NoProfile -File C:\Source\ChristmasCardCreator\scripts\dev.ps1`.
- Typecheck: `cd app; npx tsc --noEmit -p tsconfig.json` — must stay at 0 errors for YOUR files. Other agents are
  editing other files concurrently; if an error is in a file you don't own, ignore it (don't "fix" other people's files).
- Unit tests: vitest (`npx vitest run <path>`), node environment — only for pure logic (geometry etc.).
- **Visual testing**: `node scripts/shot.mjs "scene=<name>&scale=0.5&..." <out.png>` renders a harness scene with headless
  Edge (GPU WebGL2) and saves a screenshot; then LOOK at it with the Read tool. Scenes live in
  `app/src/harness/scenes/*.ts` (auto-discovered; each file exports `scenes: Record<string, SceneFn>`; a scene may
  return an array of `{label, project}` to render a comparison grid). Put screenshots in your scratch folder, not in
  the repo. Full UI screenshots: `node scripts/shot.mjs --url "http://localhost:5173/" out.png --width 1600 --height 1000`.
- Reference photos & research notes: `C:\Source\ChristmasCardCreator\references\<category>\` (images, `NOTES.md`,
  `manifest.json`) and `references\research\RENDERING.md`, `LOCAL_AI.md`. Research may still be in progress — read
  what exists, and re-check later. **Compare your renders against the reference photos** (view them with Read).

## Pipeline

```
Project (model/types.ts, immutable, zustand store state/store.ts with undo)
  └─ Engine (engine/Engine.ts): watches project, builds layers, renders, presents, hit-tests, exports
       ├─ LayerBuilder (build/builder.ts): cached per layer (key = everything that affects pixels)
       │    sources:  image  -> build/imageSources.ts   (AI mask of the photo)
       │              text   -> fonts/lettering.ts      (one PieceSource per glyph, + backings)
       │              shape  -> build/shapes.ts         (stars, trees, hearts... from coloured paper)
       │    cut:      cut/index.ts  cutPiece(source, pxPerMm) -> CutResult (tool + skill + margin)
       │    raster:   build/rasterize.ts  rasterizePiece(source, cut, pxPerMm) -> BuiltPiece
       │              (AA polygon raster, signed distance field, flaps/creases/slits/lift, albedo, glue map)
       │    glue map: glue/glueMap.ts  buildGlueMap(...)  (called by rasterize)
       └─ Renderer (render/Renderer.ts): WebGL2 compositor (contracts in render/contracts.ts)
            background card + table surface
            per piece: glue underlay (glue/gluePass.ts) -> height-aware shadow -> paper shading (+height buffer)
            tape layers & glue-brush layers (glue/gluePass.ts)
            finish (photo/scan look) -> present to viewport with pan/zoom
```

Contracts (read these first; don't change them without need — if you must extend, ADD optional fields):
`src/model/types.ts`, `src/build/types.ts`, `src/render/contracts.ts`, `src/render/glkit.ts`, `src/state/store.ts`,
`src/ui/kit/index.tsx` (component API), `src/assets/assetStore.ts`.

Units: canvas px at the card DPI (300 dpi → 11.81 px/mm). Physical params are mm. Build px = canvas px at the layer's
build scale. Shaders must be written in canvas-px/mm units so the look is resolution independent, and must
anti-alias/fade high-frequency detail (halftone dots, fibres) when rendering at reduced scale (viewport at 0.3×).

## Ownership (one owner per file; integrate through the contracts)

| Area | Files | Owner |
|---|---|---|
| Core model/store/engine/builder/harness/glkit/contracts, App.tsx | `model/types.ts units.ts look.ts factory.ts cutTools.ts glues.ts capture.ts captureLayout.ts`, `state/`, `engine/`, `build/builder.ts build/types.ts build/imageSources.ts`, `render/glkit.ts render/contracts.ts`, `harness/main.ts harness/determinism.ts`, `ui/App.tsx ui/app.css`, `main.tsx` | lead |
| Geometry & cut tools & rasterizer | `src/geometry/**`, `src/cut/**`, `build/rasterize.ts`, `harness/scenes/cuts.ts`, tests | cut agent |
| Renderer, paper & print shaders, finish, presenter, paper registry | `src/render/**` except glkit/contracts, `model/papers.ts`, `harness/scenes/render.ts` | render agent |
| Glue & tape | `src/glue/**`, `harness/scenes/glue.ts` | glue agent |
| Fonts/lettering & paper shapes | `src/fonts/**` (except loadFonts.ts — may extend), `build/shapes.ts`, `harness/scenes/fonts.ts` | fonts agent |
| UI theme system, kit, menus, dialogs (new/export/about), status bar | `src/ui/theme/**`, `src/ui/kit/**`, `src/ui/menus/**`, `src/ui/dialogs/**` | theme agent |
| Panels & viewport interaction | `src/ui/panels/**`, `src/ui/viewport/**` | panels agent |
| AI frontend (cutting mat, generate, assets panel, API client) | `src/ai/**`, `src/ui/ai/**` | ai-frontend agent |
| AI/project backend (FastAPI) | `backend/**`, `start.ps1`, `start.bat` | backend agent |
| Project save/load, autosave, styles content, references browser | `src/project/**`, `src/ui/project/**`, `src/ui/references/**`, `model/styles.ts`, `model/captureStyles.ts` (style data; its compare logic: lead) | project agent |

## Backend API (FastAPI on 127.0.0.1:8765; Vite proxies /api in dev; in production it also serves app/dist)

- `GET /api/health` → `{ ok, device, gpu, models: { segment|matting|generate: { available, loaded, name, note } } }`
- `POST /api/segment/prepare` multipart `image` → `{ image_id, width, height }` (encodes + caches embeddings)
- `POST /api/segment` JSON `{ image_id, points: [[x,y]...], labels: [1|0...], box?: [x0,y0,x1,y1], text?: string, multimask?: bool }`
  → `{ masks: [<base64 PNG, single channel, full image size>], scores: [..] }` (best first). `text` only if the
  model supports text prompts (health tells).
- `POST /api/matting` multipart `image` → `{ mask: <base64 PNG> }` (automatic subject / background removal)
- `POST /api/generate` JSON `{ prompt, negative?, width?, height?, steps?, seed?, quality?: 'fast'|'quality', count?, cutout?: bool }`
  → `{ images: [{ image: <base64 PNG>, mask?: <base64 PNG>, seed }] }`
- `GET /api/projects` → `[{ name, updatedAt, size }]`; `GET /api/projects/{name}` → zip bytes;
  `PUT /api/projects/{name}` body = zip bytes; `DELETE /api/projects/{name}`; `GET /api/projects/{name}/thumbnail`
- `GET /api/references` → `{ categories: [{ slug, title, notes_md, images: [{ file, url, title, description, license, author, source_page }] }] }`;
  files served at `/references/<category>/<file>`.

## Project file

`<name>.gluesday` = zip: `project.json` (Project, `format: 'gluesday'`) + `assets/<assetId>.<ext>` (originals, masks,
generated, references, thumbnail). Saved under `C:\Source\ChristmasCardCreator\projects\` via the backend, or
downloaded/uploaded in the browser.

Backward compatibility (mandatory): files from before the rename are `<name>.xmascard` with `format: 'xmascard'` and
the same layout. Everything that opens, lists, drops or imports project files accepts both extensions and both format
ids (constants in `src/project/zip.ts`: `PROJECT_EXT`, `PROJECT_EXTS`, `PROJECT_FORMATS`; backend `projects.py`:
`EXT`, `LEGACY_EXTS`). New files are always written as `.gluesday` / `'gluesday'`. The backend resolves a name to
`<name>.gluesday`, else `<name>.xmascard`; saving moves an old same-name `.xmascard` into `projects\.backups\`.
Kept on purpose (renaming them would lose user data): the IndexedDB autosave database `cut-paste-christmas`
(`src/project/idb.ts`) and the localStorage keys.

Capture modes (`finish.capture`, `model/capture.ts`): files from before capture modes have no `capture` block and keep
none (`migrateFinish` in `src/project/zip.ts`; the capture is derived from the legacy `mode` / `vignette` / `grain`). A
new build writes the block plus the legacy fields as its mirror (`withCapture`), so an older build still opens the file;
an older build's edit of the legacy fields wins on reload. Nothing outside the capture model reads the legacy fields
directly (guard: `src/__tests__/legacyFinishReads.test.ts`). The renderer gets what the derived capture cannot carry
(the scan vignette, a photo grain above 1 / noisePerGrain) through `legacyLook(finish)`, which is null as soon as a
capture block exists; such capture-less files also keep the old scan levels, depth blur and no dither (gate P).

Layer stacking (`engine/stacking.ts`): a layer rests on an earlier layer only where their outlines overlap (tested on
the decimated outline rings, not the bounding boxes), so a piece never floats above a neighbour it merely shares a
bounding box with. Harness `stack=box` restores the box test for A/B against older baseline images.

## Quality bar

- Realism first: every effect must be checked visually against reference photos, at 100% and at viewport zoom.
- Deterministic: all randomness seeded (util/random.ts) so a project re-renders identically; "re-cut" = new seed.
- Performance: a 5×7 card (1500×2100) with ~30 pieces should re-render in < 50 ms on the RTX 3080; piece builds
  of a full-card photo < 400 ms.
- No network at runtime except the local backend. No external fonts/CDNs.
