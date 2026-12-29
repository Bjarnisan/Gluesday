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
| `GET`, `PUT`, `DELETE /api/projects/{name}` | The `.gluesday` zip bytes (see [section 8](08-files-and-crashes.md#8-project-files-history-and-compatibility)) |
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
- **In the app**: the Refs tab (`app/src/ui/references/ReferencesPanel.tsx`) and the full-screen Reference library
  (`ReferenceLibrary.tsx`, data in `library.ts`, notes rendered by `Markdown.tsx`), with capture badges
  (`CaptureBadge.tsx`) and a remembered "Real photos only" switch (`RealOnlyToggle.tsx`). Pictures can be added to
  the card's mood board (`app/src/project/moodboard.ts`: saved in the card as `reference` assets, long side at most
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
  [Compatibility to add later](../REQUIREMENTS.md#compatibility-to-add-later).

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
- **No gating by skill**: every tool, paper and glue is available at every level ([section 5](05-skill-and-builds.md#5-the-skill-ladder)).
- **UI text** is plain, friendly English and names no brands or products (a test checks the Render tab's camera
  names).
- **Requirements**: cite the IDs a change touches; the ledger is updated with the change ([section 12](#12-the-requirements-ledger)).
