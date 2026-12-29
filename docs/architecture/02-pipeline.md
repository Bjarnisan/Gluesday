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
