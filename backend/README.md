# Gluesday: local AI backend

FastAPI server on `http://127.0.0.1:8765`. It provides AI selection (SAM 2.1 plus Grounding DINO), automatic
cut-out (BiRefNet), image generation (SDXL-Lightning for fast mode, FLUX.2 klein 4B for quality mode),
project storage, and the reference-photo library. In production it also serves `app/dist`.

Everything runs locally. No network is used at runtime unless `CCC_ALLOW_DOWNLOAD=1` is set.

## Run

| What | Command |
|---|---|
| Whole app (build `app/dist` if missing, start the backend detached, open Edge in app mode) | `start.bat` or `powershell -File start.ps1 [-Rebuild] [-Restart] [-Stop] [-NoBrowser]` |
| Backend only, in the foreground (for frontend work; Vite on :5173 proxies `/api`) | `powershell -File backend\dev.ps1 [-Restart] [-Stop]` |
| One-time setup without the AI part (`start.ps1` does this by itself) | `py -3.12 -m venv backend\.venv` then `backend\.venv\Scripts\python.exe -m pip install --require-hashes -r backend\requirements-light.lock.txt` (Python 3.12 to 3.14, Intel, AMD or ARM) |
| One-time setup with the AI part (NVIDIA card, Python 3.12) | `py -3.12 -m venv backend\.venv` then `backend\.venv\Scripts\python.exe -m pip install --require-hashes -r backend\requirements.lock.txt` |
| One-time setup with the AI selection on an ARM computer (Snapdragon, no NVIDIA card, ARM Python 3.12): selection and cut-out on the processor, no picture making | `py -3.12-arm64 -m venv backend\.venv` then `backend\.venv\Scripts\python.exe -m pip install --require-hashes -r backend\requirements-arm.lock.txt` then `backend\.venv\Scripts\python.exe backend\download_models.py sam2 gdino birefnet` (2.3 GB) |
| Server unit test (no models; temp folders): pages, headers, body limits, picture formats, thumbnails, settings, pinned models | `backend\.venv\Scripts\python.exe -I backend\tests\server_test.py` |
| The server without the AI part: cards are saved and opened, the AI says it is not there | `backend\.venv\Scripts\python.exe -I backend\tests\light_test.py` |
| Pictures from words on the NPU (`ai/npu_words.py`, off unless `backend/models/npu-words.json` switches it on for one computer): off without the file, on with it (a stand-in NPU process), the Windows part missing, a wrong checksum, a model that does not load, let go after the pause | `backend\.venv\Scripts\python.exe -I backend\tests\npu_words_test.py` |
| HEIC photos to JPEG (`POST /api/image/heic`, Windows' own decoder): refusals, every orientation tag, no camera notes; `--photo` also sends a real one | `backend\.venv\Scripts\python.exe -I backend\tests\heic_test.py [--photo some.heic]` |
| Models (~25 GB, official repos, pinned revisions, stored in `backend\models`) | `backend\.venv\Scripts\python.exe backend\download_models.py` (`--check` only reports) |
| Smoke test (server must be running): every endpoint on every `app/public/samples/*.jpg`, checks mask content, writes overlays to `<dir>` | `backend\.venv\Scripts\python.exe backend\tests\smoke.py --out <dir> [--no-gen] [--no-quality]` |
| Concurrency stress test: clicks, matting, health and prepares hammered while fast/quality generations swap models; fails on any error, wrong mask, health > 2 s or click p95 > 3 s | `backend\.venv\Scripts\python.exe backend\tests\stress.py [--rounds 4] [--no-quality]` |
| Project storage unit test (no server, no GPU; uses a temp folder): `.gluesday` save/list/load/delete, older `.xmascard` files, bad names | `backend\.venv\Scripts\python.exe backend\tests\projects_test.py` |
| App log / crash handling unit test (no GPU; temp folders): `/api/log` origin, content-type and size checks, line format, log injection, rotation, the crash marker, `/api/log/open`, a real native crash in a child process. `--no-server` skips the last part, which imports `server.py` (~15 s) | `backend\.venv\Scripts\python.exe -I backend\tests\applog_test.py [--no-server]` |

### Logs and crash reports

Everything is in `backend\logs` (or `CCC_LOG_DIR`):

| File | What |
|---|---|
| `server.log` | the backend's own log (rotating, 2 MB × 2) |
| `console.out.log`, `console.err.log` | stdout / stderr when started by `start.ps1` |
| `app.log` | the app's log, shipped by the frontend through `POST /api/log` (rotating, 2 MB × 5: `app.log.1` … `app.log.5`) |
| `crash.log` | `faulthandler` output: a Python traceback of every thread when the backend dies of a native crash (torch/CUDA segfault, access violation), and uncaught exceptions. One `===== backend pid N started … =====` line per run; moved to `crash.log.1` at start once over 1 MB |
| `backend.running` | the unclean-shutdown marker (`{pid, started}`), see below |

`app.log` is plain text, one entry per line, in local time; the stack and extra lines are indented below it, so
a message can never pass for an entry of its own (line breaks of any kind only start an indented line, control
characters are shown escaped):

```
===== session s-7f3k2a started 2026-12-18 21:42:00 · build 0.1.0 abc1234 · Edge 143 · 1920x1080@1.25 =====
    data: {"userAgent":"Mozilla/5.0 …","screen":"1920x1080","devicePixelRatio":1.25,…}
2026-12-18 21:42:03.123  ERROR  s-7f3k2a  render  Cannot read properties of undefined  {"region":"RightPanel"}
    TypeError: Cannot read properties of undefined (reading 'x')
    at Rx (http://127.0.0.1:8765/assets/main-D849ZfZh.js:1:23456)
```

It is the same text as the frontend's `formatEntry()` (`app/src/diag/log.ts`), so the log viewer can merge the
file with the browser's own copy. To turn minified frames into source lines:
`node app/scripts/symbolicate.mjs backend\logs\app.log [--dist app/dist]` (uses the build's `.map` files; the
build that ran must still be in `--dist`).

**Crash detection.** `backend.running` is written at start (touched every 30 s) and removed on a clean shutdown
(Ctrl+C, the console window closed). If it is still there at the next start and its process is gone, the
previous backend crashed: it is logged and reported once per run in `/api/health` as `previous_crash`. Not a
crash: another backend still running with that pid; Windows shut down within an hour of the marker's last touch
(registry `ShutdownTime`); the computer booted after it (power cut). A deliberate stop is never a crash:
`start.ps1 -Restart` / `-Stop` and `backend\dev.ps1 -Restart` / `-Stop` remove the marker before they stop the
backend, and `backend\dev.ps1` also removes its own marker on Ctrl+C or a normal exit. Ending `python.exe` from
Task Manager still counts as a crash (`scripts\__tests__\backend-dev-marker.test.ps1` checks both scripts).

Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `CCC_PORT` | `8765` | Port the server listens on |
| `CCC_HOST` | `127.0.0.1` | Address the server listens on. Anything but this computer is ignored (with a warning) unless `CCC_ALLOW_NETWORK=1` is set too: the server has no password |
| `CCC_ALLOW_NETWORK` | off | The second yes for `CCC_HOST`. The request guard still answers only requests addressed to `localhost` / `127.0.0.1` |
| `CCC_PRELOAD` | `matting` | What to load at start. `fast` / `quality` / `all` also load the generators into RAM (first generation is faster; costs about 7 GB of RAM each) |
| `CCC_VRAM_RESERVE_GB` | `1.5` | VRAM left to the desktop and browser. PyTorch is capped at total minus this |
| `CCC_GEN_IDLE_S` | `120` | Seconds an idle generator stays on the GPU before it is parked in RAM (moving it back takes 1-2.5 s) |
| `CCC_PROJECTS_DIR` | `<repo>\projects` | Where projects are stored |
| `CCC_LOG_DIR` | `backend\logs` | Where the logs, `crash.log` and the `backend.running` marker go (`start.ps1` honours it too) |
| `CCC_ALLOW_DOWNLOAD` | off | Let the server download missing models itself. Off: the server sets `HF_HUB_OFFLINE=1`, so the model libraries never go online either |

## Models

| Feature | Model (Hugging Face repo @ revision) | Licence | Notes |
|---|---|---|---|
| Click / box selection | `facebook/sam2.1-hiera-large` @ `665f8e2` | Apache-2.0 | transformers `Sam2Model`, bf16. Image embeddings are cached per `image_id` (LRU of 12) |
| Text selection ("the dog") | `IDEA-Research/grounding-dino-base` @ `12bdfa3`, then SAM 2.1 | Apache-2.0 | Boxes from text, then a SAM mask per box |
| Text selection, preferred | `facebook/sam3` @ `3c879f3` | SAM licence, **gated** | See "SAM 3 gating" below. Used automatically if present |
| Cut-out / matting | `ZhengPeng7/BiRefNet` @ `e2bf8e4` | MIT | `trust_remote_code`, pinned to a reviewed revision (pure torch/timm/kornia/einops code). fp16 at 1024², then a guided-filter edge refine at full resolution. Its `deform_conv2d` is swapped for a pure-PyTorch DCNv2 when running on the interactive CUDA stream (see below) |
| Generate, fast | `ByteDance/SDXL-Lightning` 4-step UNet @ `c9a24f4` on `stabilityai/stable-diffusion-xl-base-1.0` @ `4621659` | CreativeML OpenRAIL++-M | fp16 UNet, bf16 VAE (fp16 gives NaNs), tiled decode. Prompts over 75 CLIP tokens are encoded in 75-token chunks (A1111-style, up to 300 tokens) instead of being cut off |
| Generate, quality | `black-forest-labs/FLUX.2-klein-4B` @ `e7b7dc2` | Apache-2.0 | Transformer and Qwen3 text encoder are stored in fp8 and compute in bf16. The text encoder is cut to the 28 layers FLUX reads, and streamed through the GPU layer by layer when VRAM is short |

**SAM 3 gating.** `facebook/sam3` needs manual approval on Hugging Face plus a login token. It is not
downloaded by default and nothing here works around the gate. To use it:
1. Request access on huggingface.co.
2. Run `hf auth login`.
3. Run `download_models.py --with-sam3`.

`/api/health` explains this in `models.segment.note`. Text prompts work without SAM 3, through Grounding DINO
plus SAM 2.1 (`text_backend: "gdino"`).

## API

The contract is in `docs/ARCHITECTURE.md`. Notes and extra fields:

- `GET /api/health` returns `{ok, device, gpu, warmup, models:{segment|matting|generate:{available, loaded, name, note, ...}}, vram, uptime_s}`.
  It never waits for the GPU (answers in < 50 ms even during a generation).
  - `warmup` is `{segment, matting, done, seconds}`: SAM 2.1 and BiRefNet are loaded and run once after the start
    (~6 s), when the page has said `POST /api/drawn` (docs/ARCHITECTURE.md, "The order of a start"). `segment.warming` / `matting.warming` are true while the first request would still wait for a
    load (warm-up running, model dropped or being moved); `ready` means on the GPU. The app says "warming up"
    instead of looking stuck.
  - `segment.text` and `segment.text_backend` (`sam3` | `gdino` | `none`) say whether text prompts work.
  - `generate.qualities.fast|quality` gives `{available, loaded, loading, error, name}`. `loading` is true while
    the model is being read from disk (first request: 10-40 s); `error` is the last load failure, if any.
  - `generate.loading` (any generator loading), `generate.busy` (a generation is running) and
    `generate.queued` (requests waiting behind it) are there for "warming up" / "queued" messages.
  - `previous_crash` is `null`, or `{at, at_text, started, pid, reason, crash_log_tail}` when the backend that ran
    before this one did not shut down cleanly. `at` and `started` are ms since 1970 (`at` is its last sign of life
    or the crash.log write). `crash_log_tail` is the text that run left in `crash.log` (≤ 60 lines, ≤ 8 KB, the home
    folder shown as `%USERPROFILE%`), `""` if it was killed without a trace. The app shows it once and remembers
    `at`.
- App log (`applog.py`). Requests that carry an `Origin` header must come from the app (`http://127.0.0.1:8765`,
  `http://localhost:8765`) or the CORS list (the Vite dev server), else 403; the `Host` must be this computer
  (localhost, 127.0.0.1 or ::1: against DNS rebinding), else 403. Other websites can neither write the log nor open
  files.
  - `POST /api/log` (`Content-Type: application/json`, else 415) with `{session, entries:[{seq, t, level, source,
    msg, stack?, data?, kind?}]}` returns `{ok, acked, written}`. `acked` is the highest `seq` of the batch.
    - Limits: body ≤ 512 KB and ≤ 200 entries (else 413); a message over 8 KB, a stack over 16 KB and data over
      4 KB are cut, not refused. `session` is 1-64 of `A-Z a-z 0-9 _ . : -` (else 400).
    - `t` is the client's time (ms since 1970), written in local time. `level`: debug, info, warn, error (fatal or
      critical: CRITICAL). `kind:'header'` (or header-like data) writes the `===== session … =====` line.
    - An entry sent twice (the browser re-sends what was never acknowledged) is written once: by `seq` per session
      within one backend run, by its text across a backend restart.
  - `GET /api/log?session=<id>&tail=<n>` returns `{path, folder, lines, entries, truncated, files}`: that session's
    entries from `app.log` and its rotated copies, the last `tail` lines (default 2000, max 20000; whole entries
    only). Without `session`: the tail of the newest entries. `path` / `folder` are absolute.
  - `GET /api/log?file=server&tail=<n>` returns `{path, folder, lines, sections}`: `lines` is the tail of
    `server.log`, then the last 300 lines of `crash.log` and of `console.err.log` (when not empty), each under a
    `===== crash.log (last N lines) =====` line; `sections` has the three apart (`{name, path, exists, lines}`).
    The home folder is shown as `%USERPROFILE%`.
  - `POST /api/log/open` with exactly `{which: 'app'|'server'|'folder'}` (anything else: 400) opens `app.log` or
    `server.log` in the default viewer (`os.startfile`, normally Notepad), or Explorer with `app.log` selected. It
    never takes a path. Not on Windows: 501.
- Errors: 400 for bad input (not an image, empty prompt, bad names), 404 for an unknown image_id or project,
  503 when a feature is unavailable (no CUDA GPU, model missing) or VRAM ran out. The body is `{detail}`.
- `POST /api/segment/prepare` (multipart `image`) returns `{image_id, width, height, cached, ms}`. The image_id is
  the content hash, so preparing the same photo again is instant (~3 ms).
- `POST /api/segment` returns `{masks:[b64 PNG, L mode, full size], scores, ms, backend, boxes?, labels?}`, best first.
  - Points are full-resolution pixels; `labels` are 1 (add) or 0 (remove).
  - `multimask` defaults to true for a single click (3 candidates).
  - Text: `masks[0]` is the union of all detected instances, followed by each instance (`union: true`,
    `instances: n`, `boxes` / `labels` in instance order). Click / box prompts return `union: false`
    (alternative outlines). The cutting mat offers the instances separately: one, several or all.
  - Masks have a ~1 px anti-aliased edge; specks and pin-holes are removed.
  - **404 means the image_id is no longer cached: call prepare again.**
- `POST /api/matting` (multipart `image`; optional form fields `soft`, `clean`, `use_alpha`) returns `{mask, source, ms}`.
  - If the upload is a PNG with a real alpha channel and `use_alpha` is true (default), that alpha is returned
    (`source:"alpha"`).
- `POST /api/generate` returns `{images:[{image, mask?, seed, bbox?, coverage?, touches_edge?}], quality, model,
  prompt_used, width, height, steps, seconds, per_image_seconds, queue_seconds}`.
  - Sizes are clamped to 512..1536. `count` is 1..6. Images use seeds `seed+i`.
  - `negative` is ignored: both models are guidance-distilled.
  - The prompt may come in parts: `subject`, `style`, `extra` (with `prompt` empty or the joined text for
    older helpers). Then the cut-out phrase goes right after the subject, see "Generator prompt lab".
  - `cutout:true`:
    - adds an "isolated on plain white" prompt template;
    - in fast mode, also starts from a noise latent nudged towards white in a smooth bowl shape (0 in the
      centre, rising towards the edges). SDXL-Lightning ignores "white background" otherwise;
    - returns a BiRefNet `mask` plus the subject's `bbox` [x0, y0, x1, y1] (px, exclusive), `coverage`
      (fraction of the picture) and `touches_edge`. The app trims the picture to bbox + margin before the
      cutting mat, so the subject fills the mat.
  - `lab` (testing only): `{template, shape, bias, width, power}` overrides, used by `tests/prompt_lab.py`.
  - Generations run one at a time; concurrent requests queue (`queue_seconds` says how long this one waited).
- Projects (`projects/<name>.gluesday`):
  - `GET /api/projects` returns `[{name, updatedAt (ms), size}]`.
  - `GET|PUT|DELETE /api/projects/{name}`. The body is the `.gluesday` zip.
  - `GET /api/projects/{name}/thumbnail` reads `assets/thumbnail.png`.
  - PUT streams to a temporary file, checks that it is a zip containing `project.json` with no unsafe paths, and
    keeps the previous version in `projects/.backups/`. DELETE moves the file to `projects/.trash/`, which keeps
    the newest 40 entries for 30 days.
  - Older `<name>.xmascard` files (from before the app was renamed to Gluesday; same zip layout) are listed,
    served, given thumbnails and deleted like `.gluesday` files. A name means `<name>.gluesday` if it exists,
    else `<name>.xmascard`, and the list shows each name once. PUT always writes `<name>.gluesday` and moves an
    old `<name>.xmascard` into `projects/.backups/`; DELETE moves both to `.trash/`.
  - Names are 1-120 characters; Windows-reserved names and path characters are rejected. A trailing
    `.gluesday` / `.xmascard` in the name is ignored.
- `GET /api/references` returns `{categories:[{slug, title, notes_md, images:[{file, url, thumb, width, height,
  bytes, title, description, license, author, source_page, subtopic}]}], thumb_widths}`, read from
  `references/*/manifest.json` and `NOTES.md`.
  - Folders starting with `_` or `.` (e.g. `references/_thumbs`) are not categories; 0-byte files are skipped.
  - The listing (~1.1 MB JSON) is cached and sent gzip-compressed (~0.34 MB) when the browser accepts it.
  - `url` is `/api/references/files/<cat>/<file>`, which works through the Vite `/api` proxy.
  - `/references/<cat>/<file>` serves the same files.
  - `?w=<px>` on either route returns a resized JPEG (width rounded up to 160/320/520/1024/1600), made once
    with Pillow and cached under `references/_thumbs/` (520 px is shared with the static gallery's
    thumbnails); `thumb` is the 320 px one. A 4 MB photo becomes ~15 KB at 320 px.
- `POST /api/models/unload` drops every model from VRAM and RAM.

## VRAM / RAM strategy (RTX 3080 10 GB, 32 GB RAM)

- On Windows the driver silently spills to shared memory when VRAM runs out, which is 10 to 50 times slower.
  To prevent that:
  - PyTorch is capped at total minus `CCC_VRAM_RESERVE_GB` (8.5 GB of 10), so it raises OOM (HTTP 503)
    instead of spilling.
  - `ai/vram.py` budgets ahead of time with `torch.cuda.mem_get_info`.
- Models load lazily. They are parked on the CPU by priority and least-recent use: generators first,
  SAM 2.1 last.
- SAM 2.1 (0.4 GB) and BiRefNet (0.43 GB) stay resident and are warmed up at start.
- Generators keep a CPU "shadow" copy (`ai/offload.py`), so parking them is free and loading them back is a
  single copy.
- A request whose model does not fit waits, up to 90 s, for other requests' models to finish rather than
  overcommitting. Loading a model into RAM does not block other requests, and neither does copying a model
  to the GPU (state `moving`: its VRAM is reserved up front, the copy runs outside the manager lock).
- Clicks, prepares and matting run on a high-priority CUDA stream (`vram.interactive()`), so their kernels
  overtake a running generation's instead of queueing behind ~2-5 s of denoising work. torchvision's
  `deform_conv2d` CUDA kernel ignores the current stream (it gave NaN mattes there), so BiRefNet uses a
  pure-PyTorch DCNv2 on that stream (max error vs torchvision 1e-5 fp32; mattes identical to ±0.04/255).
- FLUX's 3.6 GB text encoder needs the GPU only for prompts that are not cached. If it does not fit next to
  the transformer it is streamed one decoder layer at a time (peak +1.0 GB instead of +3.6 GB, encode 1.0 s
  instead of 0.6 s, bit-identical embeddings), so SAM and BiRefNet are not evicted for it.
- RAM budget is 55 % of system RAM, and generators are dropped when free system RAM falls below
  max(3 GB, 10 %). SDXL-Lightning takes about 7 GB of RAM and FLUX.2 klein about 7.2 GB.
- Room for the browser (its WebGL card renderer shares the 10 GB): a housekeeping thread (every 4 s, only
  when nothing is running) parks generators idle for `CCC_GEN_IDLE_S` (120 s) and Grounding DINO idle for
  180 s to RAM (free, CPU shadow copies; ~1 s to move back), and returns PyTorch's cached-but-unused blocks
  to the driver. The VRAM reserve kept free for others is `CCC_VRAM_RESERVE_GB` (default 1.5). Idle after
  warm-up the helper holds ~0.9 GB (was 2.9-3.4 GB reserved, ~2 GB of it allocator cache).

## Generator prompt lab

`tests/prompt_lab.py` (backend running) makes 7 Christmas subjects (snowman, robin, holly, reindeer,
gingerbread man, santa, bauble; the app's quick-pick phrases) × the app's style phrases (parsed from
`app/src/ui/ai/prompts.ts`) in fast mode with fixed seeds, and scores each picture on a 256² copy:
clean white border (outer 2.5 % band ≥ 97 % white), backdrop (non-white area that is not the subject),
medallion (a backdrop that surrounds the subject without touching the frame: a round vignette / disc / panel
that would be cut out with the subject) and whether the subject mask touches the edge. Contact sheets and
`results.json` go to `--out`. `--rescore <dir>` recomputes the metrics; `--summary <results.json>` prints
them.

```
python tests/prompt_lab.py --out <dir> --variants A,Z --cutout-phrases
```

84 pictures each (7 subjects × 12 styles), SDXL-Lightning 4 steps, 1024²:

| | clean border | backdrop | medallion | touches edge | coverage (median) | s / image |
|---|---|---|---|---|---|---|
| before: template at the end, bowl bias 0.06 | 100 % | 19.0 % | 13.1 % | 6.0 % | 0.31 | 1.54 |
| after: "isolated on a plain white background" right after the subject, positive words only, bowl 0.06 | 100 % | 14.3 % | 10.7 % | 11.9 % | 0.30 | 1.64 |

Variants tried on 35 pictures (5 styles) each:

- no white bias: clean border 0 %, backdrop 97 %: the bias is what keeps the margins white.
- border-only bias (lifts only the outer frame, meant to avoid round hints): backdrop 60-71 %, medallion or
  panel 57-71 %: SDXL paints a rectangular card inside the lifted frame. Squircle / corner fields and 0.04 /
  0.08 strengths: within noise of the bowl.
- "no frame, no border, no background scenery" in the prompt: more frames and scenery (CLIP has no
  negation, and Lightning runs without CFG, so the negative prompt can't remove them).
- The remaining round backdrops come from the style words: vintage 33 %, victorian 43 %, watercolour 20 %
  vs 3 % for no style and cartoon (robin and santa are the most affected subjects). Replacing "christmas
  card illustration" / "die-cut paper scrap" in those styles did not help (victorian got worse);
  watercolour without "on textured paper" helped a little and is used for cut-outs (`cutoutPhrase`).
- "Touches edge" after the change is mostly hanging threads of ornaments (bauble, felt), not cut-off subjects.

## Measured (RTX 3080 10 GB, desktop and browser on the same GPU)

All times were measured through HTTP, including PNG encoding. Photos are 1.2-2.7 MP.

| Step | Time |
|---|---|
| prepare (SAM 2.1 embedding) | 130-480 ms (cached: 1-25 ms) |
| click (3 candidate masks) | 75-95 ms; follow-up clicks with a negative point: 25-55 ms |
| box | 30-55 ms |
| text (Grounding DINO + SAM) | 280-330 ms (first ever: ~2 s, includes loading Grounding DINO) |
| matting (BiRefNet + refine) | 175-220 ms total, 110-120 ms inference |
| generate fast 1024² | 1.5-1.8 s per image (cut-out mask included); count=2: 3.1 s; first request ~7 s (RAM preloaded) to ~15 s (from disk) |
| generate quality 1024² | 4.3-4.5 s per image; count=2: 8.2 s; first request ~33 s while loading |

While generations alternate fast/quality (`stress.py --rounds 3`, warm): click median 213 ms, p95 771 ms,
max 1.0 s; matting median 1.6 s, max 2.6 s; health median 3 ms; no errors. Before the interactive stream and
the streamed text encoder: click p95 4.5 s, max 9 s.

VRAM (allocated by PyTorch):

| State | VRAM |
|---|---|
| Idle | 0.9 GB |
| Fast mode active | 5.9 GB, peak 7.4 GB |
| Quality mode active | 3.9 GB, peak 7.9 GB |
| Cap | 9.0 GB |
