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
  ([section 9](08-files-and-crashes.md#9-autosave-crashes-and-the-log)); `scripts/__tests__/backend-dev-marker.test.ps1` checks this.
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
real reference photos, [section 11](10-helper-and-rest.md#11-references-and-research)). Harness scenes live in
`app/src/harness/scenes/*.ts` (auto-discovered; each file exports `scenes: Record<string, SceneFn>`; a scene may return
`{label, project}[]` to render a comparison grid). Scenes are deterministic (`app/src/harness/determinism.ts`). Useful
harness options: `workers=0|N` (main thread or N piece workers: the images must be identical), `ids=fixed`, `rig=0`
(the classic single lamp), `stack=box` (the old stacking rule, for A/B), `capmask=1` (capture masks).

---
