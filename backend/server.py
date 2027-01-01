"""Gluesday - local backend (FastAPI on 127.0.0.1:8765).

AI: segmentation (SAM 2.1 + text prompts), matting (BiRefNet), image generation (SDXL-Lightning / FLUX.2 klein).
Storage: projects (.gluesday zips; older .xmascard files are still read) and the reference photo library.
Logs: backend/logs (server.log; app.log, the frontend's log via /api/log; crash.log from faulthandler) and the
unclean-shutdown marker backend.running, see applog.py.
Serves app/dist in production.

Run:  backend\\.venv\\Scripts\\python.exe backend\\server.py      (or start.ps1 at the repo root)
API:  see docs/ARCHITECTURE.md "Backend API" and backend/README.md.
"""
from __future__ import annotations

import contextlib
import importlib.util
import logging
import logging.handlers
import mimetypes
import os
import re
import socket
import sys
import threading
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

# Before anything else: a helper without a window is slowed by Windows to save power, about 5 times on a Snapdragon (fullspeed.py)
import fullspeed  # noqa: E402

_FULL_SPEED = fullspeed.full_speed()

# The server goes online for one thing only, asking whether there is a newer Gluesday (updates.py). What the AI needs
# was fetched by download_models.py. This also stops the
# libraries' own look-ups (a newer version, a converted file). Set before any of them is imported.
if os.environ.get("CCC_ALLOW_DOWNLOAD", "0") != "1":
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"

from ai import config  # noqa: E402  (must be first: sets HF_HOME)
from ai.config import BACKEND_DIR, DIST_DIR, HOST, MODELS, PORT, REFERENCES_DIR  # noqa: E402


def _take_port() -> socket.socket:
    """The port, before anything heavy is loaded: whoever calls meanwhile waits for the answer instead of being refused, so
    start.ps1 can open the window at once."""
    s = socket.socket(socket.AF_INET6 if ":" in HOST else socket.AF_INET, socket.SOCK_STREAM)
    try:
        s.bind((HOST, PORT))
        s.listen(256)
    except OSError as e:
        print(f"Port {PORT} is taken: is the helper running already? ({e})", file=sys.stderr, flush=True)
        sys.exit(1)
    return s


_PORT_TAKEN = _take_port() if __name__ == "__main__" else None

LOG_DIR = Path(os.environ.get("CCC_LOG_DIR") or (BACKEND_DIR / "logs"))
LOG_DIR.mkdir(parents=True, exist_ok=True)
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
                    datefmt="%H:%M:%S")
_fh = logging.handlers.RotatingFileHandler(LOG_DIR / "server.log", maxBytes=2_000_000, backupCount=2,
                                           encoding="utf-8")
_fh.setFormatter(logging.Formatter("%(asctime)s %(levelname)-7s %(name)s: %(message)s"))
logging.getLogger().addHandler(_fh)
for noisy in ("httpx", "httpcore", "urllib3", "huggingface_hub", "diffusers", "transformers", "accelerate"):
    logging.getLogger(noisy).setLevel(logging.WARNING)
log = logging.getLogger("ccc.server")
if _FULL_SPEED:
    log.info("processor: %s", _FULL_SPEED)

# Before torch & co: a native crash (torch/CUDA segfault, access violation) then leaves a Python traceback of
# every thread in logs/crash.log, and uncaught exceptions are logged as CRITICAL.
import applog  # noqa: E402
import guard  # noqa: E402

applog.install_crash_handlers(LOG_DIR)

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile  # noqa: E402
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse  # noqa: E402
from pydantic import BaseModel, Field  # noqa: E402

import heic  # noqa: E402
import projects  # noqa: E402
import references  # noqa: E402
import updates  # noqa: E402

# The AI part needs PyTorch and more (requirements.txt). A computer without a suitable graphics card has only
# requirements-light.txt: then everything but the AI works, above all saving and opening cards.
# Loading it takes 5 to 25 s, so it never holds up the page: _load_ai() runs once the page has drawn its card (_warmup), or
# at the first request that needs it (which waits). Until then torch, segment and the others below are None.
AI_MISSING = "The AI part is not installed on this computer. Everything else works."
AI_OFF: str | None = None if importlib.util.find_spec("torch") else AI_MISSING
AI_LOADED = False
torch = imageutil = segment = vram = manager = None
_ai_lock = threading.Lock()

from ai import hub  # noqa: E402  (imports nothing heavy by itself)
from ai import npu_words  # noqa: E402  (nor this: off unless a file on this computer switches it on)


def _load_ai() -> None:
    """Loads PyTorch and the AI modules, once; a second caller waits for the first."""
    global AI_OFF, AI_LOADED, torch, imageutil, segment, vram, manager
    if AI_OFF or AI_LOADED:
        return
    with _ai_lock:
        if AI_OFF or AI_LOADED:
            return
        t0 = time.time()
        try:
            import torch as _torch
            from ai import imageutil as _imageutil, segment as _segment, vram as _vram
        except Exception as e:  # noqa: BLE001  (also a broken install: a card must still be saved)
            if not (isinstance(e, ModuleNotFoundError) and e.name == "torch"):
                log.exception("the AI part could not be loaded")
            AI_OFF = AI_MISSING
            return
        for lib in ("transformers", "diffusers"):
            try:
                quiet = importlib.import_module(f"{lib}.utils").logging
                quiet.set_verbosity_error()
                quiet.disable_progress_bar()  # "Loading pipeline components" bars would flood console.err.log
            except Exception:  # noqa: BLE001
                pass
        torch, imageutil, segment, vram, manager = _torch, _imageutil, _segment, _vram, _vram.manager
        if _serving:
            _ai_begins()
        AI_LOADED = True
        log.info("the AI part is loaded (%.1f s)", time.time() - t0)


def _need_ai():
    """For every request that needs the AI part: it goes before the warm-up, at full speed."""
    global _ai_requests
    with _use_lock:
        _ai_requests += 1
        _step_back(False)
    _begin_ai.set()
    try:
        _load_ai()
        if AI_OFF:
            raise HTTPException(503, AI_OFF)
        yield
    finally:
        with _use_lock:
            _ai_requests -= 1


_begin_ai = threading.Event()  # the card is drawn, or somebody asked for the AI
_use_lock = threading.Lock()
_ai_requests = 0               # AI requests that are being answered
_usual_class = 0


def _step_back(yes: bool) -> None:
    """Lets every other program go first (the browser that is preparing the picture), or takes the helper's own place again.
    The whole process: PyTorch's threads do not take over the priority of the one that calls them."""
    global _usual_class
    if sys.platform != "win32":
        return
    import ctypes
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.GetCurrentProcess.restype = ctypes.c_void_p
    k.GetPriorityClass.argtypes, k.SetPriorityClass.argtypes = [ctypes.c_void_p], [ctypes.c_void_p, ctypes.c_uint32]
    me = k.GetCurrentProcess()
    _usual_class = _usual_class or k.GetPriorityClass(me)
    if _usual_class:
        k.SetPriorityClass(me, 0x4000 if yes else _usual_class)  # BELOW_NORMAL_PRIORITY_CLASS


# Windows takes MIME types from the registry, which often lacks (or gets wrong) the web ones: fonts and source
# maps would be served as text/plain, and some machines map .js to text/plain (module scripts then refuse to
# load). Pin them for the production build in app/dist.
for _ext, _mt in {".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".html": "text/html",
                  ".json": "application/json", ".map": "application/json", ".wasm": "application/wasm",
                  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
                  ".otf": "font/otf", ".webp": "image/webp", ".avif": "image/avif", ".png": "image/png",
                  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".ico": "image/x-icon",
                  ".webmanifest": "application/manifest+json", ".md": "text/markdown"}.items():
    mimetypes.add_type(_mt, _ext)

STARTED = time.time()
# (no /docs, /redoc or /openapi.json: those pages load scripts from the internet; the routes are in docs/ARCHITECTURE.md)
app = FastAPI(title="Gluesday backend", version="1.0", docs_url=None, redoc_url=None, openapi_url=None)

# Every request must name this computer as Host and come from the app itself: other websites, and pages that other
# programs serve on this computer, cannot save, delete or start GPU jobs (guard.py, NFR-042). The Vite dev server is
# not listed: its proxy speaks for its own page (app/vite.config.ts), so nothing else on its port is trusted.
APP_ORIGINS = [f"http://127.0.0.1:{PORT}", f"http://localhost:{PORT}"]
MAX_IMAGE_BYTES = 256 * 1024 ** 2  # one picture; imageutil.MAX_SIDE limits its pixels
MAX_REDRAW_BYTES = 32 * 1024 ** 2  # a finished photo, a few megapixels
MAX_HEIC_BYTES = 64 * 1024 ** 2  # a phone photo is 2-10 MB
guard.install(app, APP_ORIGINS, {
    "/api/projects/": projects.MAX_BYTES,
    "/api/segment/prepare": MAX_IMAGE_BYTES,
    "/api/matting": MAX_IMAGE_BYTES,
    "/api/redraw": MAX_REDRAW_BYTES,
    "/api/peel": MAX_IMAGE_BYTES,
    "/api/image/heic": MAX_HEIC_BYTES,
})

# the app's log file: POST/GET /api/log, POST /api/log/open (registered before the SPA fallback route).
# Requests that carry an Origin must come from the app itself.
applog.configure(LOG_DIR, APP_ORIGINS)
app.include_router(applog.router)

# a newer version? GET /api/update, POST /api/update/start (updates.py, NFR-305; nothing goes online until the page asks)
app.include_router(updates.router(updates.Updates(BACKEND_DIR.parent, LOG_DIR / "update-check.json")))


# ------------------------------------------------------------------------------------------------
# errors
# ------------------------------------------------------------------------------------------------
def _fail(e: Exception):
    """Maps internal exceptions to HTTP errors with a helpful message."""
    if isinstance(e, HTTPException):
        raise e
    if isinstance(e, (ValueError, projects.BadName, projects.BadProject)):  # (imageutil.BadImage is a ValueError)
        raise HTTPException(400, str(e))
    if isinstance(e, (hub.ModelMissing, hub.ModelGated, hub.Unavailable)):
        raise HTTPException(503, str(e))
    if AI_LOADED and isinstance(e, torch.cuda.OutOfMemoryError):
        log.error("CUDA OOM: %s", e)
        torch.cuda.empty_cache()
        raise HTTPException(503, "GPU out of memory - close other GPU-heavy apps or try a smaller size")
    log.exception("request failed")
    # (an OSError names the file with its full path: that is for the log, the page gets the reason)
    raise HTTPException(500, f"{type(e).__name__}: {e.strerror or e}" if isinstance(e, OSError) else f"{type(e).__name__}: {e}")


# ------------------------------------------------------------------------------------------------
# health
# ------------------------------------------------------------------------------------------------
def _gpu_name() -> str | None:
    if not AI_LOADED:
        return None
    try:
        return torch.cuda.get_device_name(0) if torch.cuda.is_available() else None
    except Exception:  # noqa: BLE001
        return None


def _models_on_disk() -> dict:
    """The answer while PyTorch is still on its way: what was downloaded, and that it is warming up."""
    def there(*keys: str) -> bool:
        return any(hub.on_disk(k) for k in keys)

    soon = {"loaded": False, "warming": True, "ready": False, "note": "The AI part is getting ready.", "error": None}
    text = there("gdino", "sam3")
    # (making pictures needs CUDA, as in generate.available)
    makes = hub.cuda_likely()
    fast, quality = makes and there("sdxl_lightning") and there("sdxl_base"), makes and there("flux2_klein")
    npu = not (fast or quality) and npu_words.available()
    return {
        "segment": {**soon, "available": there("sam2", "sam2_tiny"), "name": "SAM 2.1", "text": text,
                    "text_backend": "sam3" if there("sam3") else "gdino" if text else "none"},
        "matting": {**soon, "available": there("birefnet", "birefnet_lite"), "name": "BiRefNet"},
        "redraw": {"available": quality, "name": MODELS["flux2_klein"].repo, "note": soon["note"]},
        "generate": {**soon, **_npu_status()} if npu else {
            **soon, "available": fast or quality, "warming": False, "loading": False, "busy": False, "queued": 0, "name": "",
            "qualities": {q: {"available": av, "loaded": False, "loading": False, "name": q, "error": None}
                          for q, av in (("fast", fast), ("quality", quality))}},
    }


def _npu_status() -> dict:
    """Pictures from words by the small model on the NPU (switched on for this computer only, see ai/npu_words.py)."""
    busy = AI_LOADED and _gen_busy()
    return {"available": True, "loaded": npu_words.npu.loaded, "loading": False, "warming": False, "busy": busy,
            "queued": 0, "name": npu_words.TITLE, "note": npu_words.SMALL, "small": npu_words.SMALL, "error": None,
            "qualities": {"fast": {"available": True, "loaded": npu_words.npu.loaded, "loading": False,
                                   "name": npu_words.TITLE, "error": None},
                          "quality": {"available": False, "loaded": False, "loading": False, "name": "", "error": None}}}


def _gen_busy() -> bool:
    from ai import generate as gen

    return gen.busy()


def _health_models() -> dict:
    if AI_OFF:
        off = {"available": False, "loaded": False, "warming": False, "ready": False, "note": AI_OFF, "error": None}
        return {"segment": {**off, "name": "", "text": False, "text_backend": "none"}, "matting": {**off, "name": ""},
                "redraw": {"available": False, "name": "", "note": AI_OFF},
                "generate": {**off, "loading": False, "busy": False, "queued": 0, "name": "", "qualities": {}}}
    if not AI_LOADED:
        return _models_on_disk()
    from ai import generate as gen
    from ai import matting

    text_backend = segment.text_backend()
    sam3_present = hub.is_downloaded("sam3")
    seg_note_parts = []
    if text_backend == "sam3":
        seg_note_parts.append("Text prompts by SAM 3 (gated model, downloaded with your HF account).")
    elif text_backend == "gdino":
        seg_note_parts.append(
            "Text prompts via Grounding DINO boxes + SAM 2.1. SAM 3 (better text prompts) is gated on "
            "Hugging Face (facebook/sam3, manual approval + login token) and is not installed: request access, "
            "run `hf auth login`, then `python backend/download_models.py --with-sam3`."
        )
    else:
        seg_note_parts.append("Text prompts unavailable (Grounding DINO not downloaded).")
    seg_note_parts.append("Click/box prompts by SAM 2.1; embeddings cached per image_id (LRU %d)." % segment.CACHE_SIZE)

    fast_av, q_av = gen.available("fast"), gen.available("quality")
    # without them, and only when switched on for this computer: the small model on the NPU (ai/npu_words.py)
    npu_av = not (fast_av or q_av) and npu_words.available()
    gen_note = (
        "fast = SDXL-Lightning 4-step (~1.5-2 s per 1024px image once loaded); quality = FLUX.2 [klein] 4B "
        "(4 steps, ~4.5 s per image, much better prompt following). The first request of a mode loads it "
        "(fast ~15 s, quality ~35 s; `loading` is true meanwhile). Switching modes costs ~1 s. Both are "
        "guidance-distilled, so `negative` is ignored. cutout:true adds an 'isolated on plain white' template "
        "(+ a start latent nudged towards white at the edges in fast mode) and returns a BiRefNet mask. One "
        "generation runs at a time; others queue (`busy`, `queued`)."
    )
    if not torch.cuda.is_available():
        gen_note = "Image generation needs a CUDA GPU. " + gen_note
    sam_key, mat_key = hub.pick("sam2"), hub.pick("birefnet")  # the small ones without CUDA
    sam_av = hub.is_downloaded(sam_key)
    mat_av = hub.is_downloaded(mat_key)
    return {
        "segment": {
            "available": sam_av,
            "loaded": segment.sam2.loaded,
            # warming: the first click would wait for the model to load (start-up warm-up still running, or
            # the model was dropped from memory); ready: on the GPU, clicks answer in ~0.1 s
            "warming": sam_av and (not WARMUP["segment"] or segment.sam2.loading
                                   or segment.sam2.state == "moving"),
            "ready": sam_av and segment.sam2.on_gpu,
            "name": ("SAM 2.1 tiny" if sam_key == "sam2_tiny" else "SAM 2.1 Hiera-L")
            + (f" (quick first look on the {segment.sam2.quick.device})" if segment.sam2.quick else "")
            + (" + SAM 3" if sam3_present else " + Grounding DINO (text)"),
            "note": " ".join(seg_note_parts),
            "text": text_backend != "none",
            "text_backend": text_backend,
            "error": segment.sam2.error,
        },
        "matting": {
            "available": mat_av,
            "loaded": matting.birefnet.loaded,
            "warming": mat_av and (not WARMUP["matting"] or matting.birefnet.loading
                                   or matting.birefnet.state == "moving"),
            "ready": mat_av and matting.birefnet.on_gpu,
            "name": "BiRefNet lite" if mat_key == "birefnet_lite" else "BiRefNet (general)",
            "note": "Automatic subject cut-out; returns an anti-aliased mask (soft=true for a soft matte).",
            "error": matting.birefnet.error,
        },
        "redraw": {"available": q_av, "name": gen.quality.title,
                   "note": "Draws a finished photo once more, so that it looks more like a photograph."},
        "generate": _npu_status() if npu_av else {
            "available": fast_av or q_av,
            "loaded": gen.fast.loaded or gen.quality.loaded,
            "loading": gen.fast.loading or gen.quality.loading,
            "busy": gen.busy(),
            "queued": gen.queued(),
            "name": "SDXL-Lightning (fast) / FLUX.2 klein 4B (quality)",
            "note": gen_note,
            "qualities": {
                "fast": {"available": fast_av, "loaded": gen.fast.loaded, "loading": gen.fast.loading,
                         "name": gen.fast.title, "error": gen.fast.error},
                "quality": {"available": q_av, "loaded": gen.quality.loaded, "loading": gen.quality.loading,
                            "name": gen.quality.title, "error": gen.quality.error},
            },
        },
    }


@app.get("/api/health")
def health(request: Request):
    return {
        "ok": True,
        "device": "cuda" if AI_LOADED and torch.cuda.is_available() else "cpu",
        "ai": AI_OFF is None,
        "gpu": _gpu_name(),
        "models": _health_models(),
        "vram": manager.stats() if manager else None,
        "warmup": dict(WARMUP),
        "uptime_s": round(time.time() - STARTED),
        "version": app.version,
        # the backend that ran before this one stopped without a clean shutdown: {at (ms), at_text, started,
        # pid, reason, crash_log_tail}, else null. The crash.log tail only for the app itself (not another site)
        "previous_crash": applog.previous_crash_for(request),
    }


@app.post("/api/drawn")
def drawn():
    """The page says that its first picture of the card is on screen: the AI part may now get ready."""
    _begin_ai.set()
    return {"ok": True}


@app.post("/api/models/unload", dependencies=[Depends(_need_ai)])
def unload_models():
    """Frees all model memory (VRAM + RAM). Models reload lazily on next use."""
    manager.unload_all()
    return {"ok": True, "vram": manager.stats()}


# ------------------------------------------------------------------------------------------------
# segmentation
# ------------------------------------------------------------------------------------------------
@app.post("/api/segment/prepare", dependencies=[Depends(_need_ai)])
def segment_prepare(image: UploadFile = File(...)):
    t0 = time.time()
    try:
        data = image.file.read()
        image_id = segment.image_id_for(data)
        e = segment.cache.get(image_id)
        cached = e is not None
        if e is None:
            im = imageutil.decode_image(data)
            with vram.interactive():
                e = segment.prepare(im, image_id)
            segment.remember_image(image_id, im)
        # refining: a quick first look; better answers follow (GET /api/segment/refined says when)
        return {"image_id": image_id, "width": e.width, "height": e.height, "cached": cached,
                "refining": not e.refined.is_set(), "ms": round((time.time() - t0) * 1000)}
    except Exception as ex:  # noqa: BLE001
        _fail(ex)


@app.get("/api/segment/refined", dependencies=[Depends(_need_ai)])
def segment_refined(image_id: str, wait: float = 30.0):
    """Answers once the photo's features are SAM 2.1's own (after a quick first look), or after `wait` seconds."""
    done = segment.wait_refined(image_id, max(0.0, min(wait, 60.0)))
    if done is None:
        raise HTTPException(404, "unknown image_id (evicted from cache?) - POST /api/segment/prepare again")
    return {"image_id": image_id, "refined": done}


class SegmentReq(BaseModel):
    image_id: str
    points: list[list[float]] = Field(default_factory=list)
    labels: list[int] = Field(default_factory=list)
    box: list[float] | None = None
    text: str | None = None
    multimask: bool | None = None
    clean: bool = True
    preview: bool = False  # a hover preview: small masks, not cleaned


@app.post("/api/segment", dependencies=[Depends(_need_ai)])
def segment_run(req: SegmentReq):
    try:
        if req.box is not None and len(req.box) != 4:
            raise ValueError("box must be [x0, y0, x1, y1]")
        box = None
        if req.box is not None:
            x0, y0, x1, y1 = req.box
            box = [min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)]
        try:
            with vram.interactive():
                res = segment.segment(req.image_id, req.points, req.labels or None, box, req.text, req.multimask,
                                      req.clean, preview=req.preview and not req.text)
        except KeyError:
            raise HTTPException(404, "unknown image_id (evicted from cache?) - POST /api/segment/prepare again")
        res["masks"] = [imageutil.png_b64(m) for m in res["masks"]]
        return res
    except Exception as ex:  # noqa: BLE001
        _fail(ex)


class AlikeReq(BaseModel):
    image_id: str
    point: list[float]
    only: bool = False  # the clicked thing alone


@app.post("/api/segment/alike", dependencies=[Depends(_need_ai)])
def segment_alike(req: AlikeReq):
    """The thing under one click and all the things like it (glitter what I point at)."""
    from ai import alike

    try:
        if len(req.point) != 2:
            raise ValueError("point must be [x, y]")
        if segment.wait_refined(req.image_id, 60.0) is None or (e := segment.cache.get(req.image_id)) is None:
            raise HTTPException(404, "unknown image_id (evicted from cache?) - POST /api/segment/prepare again")
        with vram.interactive():
            res = alike.find(e, req.point, req.only)
        for t in res["things"]:
            t["mask"] = imageutil.png_b64(t["mask"])
        return res
    except Exception as ex:  # noqa: BLE001
        _fail(ex)


class PartsReq(BaseModel):
    image_id: str


@app.post("/api/segment/parts", dependencies=[Depends(_need_ai)])
def segment_parts(req: PartsReq):
    """Everything in a photo that could be cut out ("Make a card from a photo"). What is worth cutting the app decides."""
    from ai import parts

    try:
        # (after a quick first look SAM 2.1's own features are waited for: the masks are made from those)
        if segment.wait_refined(req.image_id, 60.0) is None or (e := segment.cache.get(req.image_id)) is None:
            raise HTTPException(404, "unknown image_id (evicted from cache?) - POST /api/segment/prepare again")
        try:
            with vram.interactive():
                res = parts.find(e)
        except KeyError:
            raise HTTPException(404, "unknown image_id (evicted from cache?) - POST /api/segment/prepare again")
        for p in res["parts"]:
            p["mask"] = imageutil.png_b64(p["mask"])
        near = res.pop("depth", None)  # (absent: this computer has no model for it)
        if near is not None:
            res["depth"] = imageutil.png_b64(near)
        return res
    except Exception as ex:  # noqa: BLE001
        _fail(ex)


# ------------------------------------------------------------------------------------------------
# HEIC photos (the browser cannot read them): as JPEG, by Windows' own decoder (heic.py). Also without the AI part.
# ------------------------------------------------------------------------------------------------
@app.post("/api/image/heic")
def heic_to_jpeg(image: UploadFile = File(...)):
    data = image.file.read()
    if not heic.is_heic(data):
        raise HTTPException(400, "not a HEIC/HEIF photo")
    try:
        return Response(heic.to_jpeg(data), media_type="image/jpeg")
    except heic.CannotRead as e:
        raise HTTPException(415, str(e)) from e


# ------------------------------------------------------------------------------------------------
# matting
# ------------------------------------------------------------------------------------------------
@app.post("/api/matting", dependencies=[Depends(_need_ai)])
def matting_run(image: UploadFile = File(...), soft: bool = Form(False), clean: bool = Form(True),
                use_alpha: bool = Form(True)):
    from ai import matting

    t0 = time.time()
    try:
        data = image.file.read()
        if use_alpha:
            a = imageutil.alpha_of(data)
            if a is not None:  # already a cut-out (transparent PNG): its own alpha is the truth
                return {"mask": imageutil.png_b64(a), "width": a.shape[1], "height": a.shape[0],
                        "source": "alpha", "ms": round((time.time() - t0) * 1000)}
        im = imageutil.decode_image(data)
        with vram.interactive():
            mask, tm = matting.matte(im, crisp=not soft, clean=clean)
        return {"mask": imageutil.png_b64(mask), "width": im.width, "height": im.height, "source": "birefnet",
                "ms": round((time.time() - t0) * 1000), **tm}
    except Exception as ex:  # noqa: BLE001
        _fail(ex)


# ------------------------------------------------------------------------------------------------
# generation
# ------------------------------------------------------------------------------------------------
class GenerateReq(BaseModel):
    prompt: str = ""
    # optional prompt parts: the cut-out template goes between subject and style (see ai/generate.py)
    subject: str | None = None
    style: str | None = None
    extra: str | None = None
    negative: str | None = None
    width: int | None = 1024
    height: int | None = 1024
    steps: int | None = None
    seed: int | None = None
    quality: str | None = "fast"
    count: int | None = 1
    cutout: bool | None = False
    lab: dict | None = None  # testing knobs (backend/tests/prompt_lab.py), not for the app


@app.post("/api/generate", dependencies=[Depends(_need_ai)])
def generate_run(req: GenerateReq):
    from ai import generate as gen

    try:
        res = gen.generate(
            req.prompt, width=req.width or 1024, height=req.height or 1024, steps=req.steps, seed=req.seed,
            quality_mode=req.quality or "fast", count=req.count or 1, cutout=bool(req.cutout), negative=req.negative,
            subject=req.subject, style=req.style, extra=req.extra, lab=req.lab,
        )
        imgs = []
        for it in res.pop("images"):
            d = {"image": imageutil.pil_png_b64(it["pil"]), "seed": it["seed"]}
            if "mask" in it:
                d["mask"] = imageutil.png_b64(it["mask"])
                d["bbox"] = it.get("bbox")  # [x0, y0, x1, y1] of the subject (mask >= 128), or null
                d["coverage"] = it.get("coverage")
                d["touches_edge"] = it.get("touches_edge")
            imgs.append(d)
        res["images"] = imgs
        return res
    except Exception as ex:  # noqa: BLE001
        _fail(ex)


@app.post("/api/peel", dependencies=[Depends(_need_ai)])
def peel_run(image: UploadFile = File(...), masks: list[UploadFile] = File(...), seed: int | None = Form(None)):
    """A photo taken apart from the front to the back (ai/peel.py). masks: white where each piece is, the one on top first."""
    import base64
    import io

    import numpy as np

    from ai import peel

    def photo(pic) -> str:  # (as a photo: they lie in the card's file beside the first one)
        buf = io.BytesIO()
        pic.save(buf, "JPEG", quality=92, subsampling=0)
        return base64.b64encode(buf.getvalue()).decode("ascii")

    try:
        if len(masks) > peel.MAX_PIECES:
            raise ValueError(f"at most {peel.MAX_PIECES} masks are taken")
        pic = imageutil.decode_image(image.file.read())
        res = peel.peel(pic, [np.asarray(imageutil.decode_image(m.file.read()).convert("L")) for m in masks], seed)
        # (only the pictures something is cut from, and the last one, are sent)
        used = {p["picture"] for p in res["pieces"]} | {len(res["pictures"])}
        res["pictures"] = [photo(p) if n in used else None for n, p in enumerate(res["pictures"], 1)]
        for p in res["pieces"]:
            p["mask"] = None if p["mask"] is None else imageutil.png_b64(p["mask"])
        return res
    except Exception as ex:  # noqa: BLE001
        _fail(ex)


@app.post("/api/peel/ready", dependencies=[Depends(_need_ai)])
def peel_ready():
    """A photo is going to be taken apart soon: what that needs is loaded meanwhile."""
    from ai import peel

    return {"loading": peel.ready()}


@app.get("/api/peel/progress", dependencies=[Depends(_need_ai)])
def peel_progress():
    from ai import peel

    return peel.progress()


@app.post("/api/redraw", dependencies=[Depends(_need_ai)])
def redraw_run(image: UploadFile = File(...), how: str = Form("alone"), noise: float = Form(0.45),
               seed: int | None = Form(None), words: str = Form("")):
    """A finished photo, drawn once more (ai/redraw.py)."""
    from ai import redraw

    try:
        redraw.check(how, noise, words)  # (before the picture is decoded)
        res = redraw.redraw(imageutil.decode_image(image.file.read()), how, noise, seed, words)
        res["image"] = imageutil.pil_png_b64(res.pop("pil"))
        return res
    except Exception as ex:  # noqa: BLE001
        _fail(ex)


# ------------------------------------------------------------------------------------------------
# projects
# ------------------------------------------------------------------------------------------------
@app.get("/api/projects")
def projects_list():
    return projects.list_projects()


@app.get("/api/projects/{name}")
def projects_get(name: str):
    try:
        p = projects.path_for(name)
    except Exception as ex:  # noqa: BLE001
        _fail(ex)
    if not p.exists():
        raise HTTPException(404, "no such project")
    return FileResponse(p, media_type="application/zip", filename=p.name,
                        headers={"Cache-Control": "no-store"})


@app.put("/api/projects/{name}")
async def projects_put(name: str, request: Request):
    import anyio

    try:
        f, tmp = projects.begin_upload(name)  # validates the name before reading the body
    except Exception as ex:  # noqa: BLE001
        _fail(ex)
    total = 0
    try:
        with f:
            async for c in request.stream():
                total += len(c)
                if total > projects.MAX_BYTES:
                    raise projects.BadProject("project larger than 2 GB")
                f.write(c)
        return await anyio.to_thread.run_sync(projects.commit_upload, name, tmp, total)
    except Exception as ex:  # noqa: BLE001
        projects.abort_upload(tmp)
        _fail(ex)


@app.delete("/api/projects/{name}")
def projects_delete(name: str):
    try:
        ok = projects.delete(name)
    except Exception as ex:  # noqa: BLE001
        _fail(ex)
    if not ok:
        raise HTTPException(404, "no such project")
    return {"ok": True, "note": "moved to projects/.trash"}


@app.get("/api/projects/{name}/thumbnail")
def projects_thumb(name: str):
    try:
        t = projects.thumbnail(name)
    except FileNotFoundError:
        raise HTTPException(404, "no such project")
    except Exception as ex:  # noqa: BLE001
        _fail(ex)
    if t is None:
        raise HTTPException(404, "project has no thumbnail")
    return Response(t[0], media_type=t[1], headers={"Cache-Control": "no-cache"})


# ------------------------------------------------------------------------------------------------
# references
# ------------------------------------------------------------------------------------------------
@app.get("/api/references")
def references_list(request: Request):
    # ~1 MB of notes + captions: gzip it (6x smaller) when the client accepts that
    raw, gz = references.list_references_json()
    headers = {"Cache-Control": "no-cache", "Vary": "Accept-Encoding"}
    if "gzip" in request.headers.get("accept-encoding", "").lower():
        return Response(gz, media_type="application/json", headers={**headers, "Content-Encoding": "gzip"})
    return Response(raw, media_type="application/json", headers=headers)


def _ref_file(category: str, file: str, w: int | None = None):
    if w:
        try:
            t = references.thumbnail(category, file, w)
        except Exception as ex:  # noqa: BLE001  (unreadable image: fall back to the file itself)
            log.warning("thumbnail %s/%s failed: %s", category, file, ex)
            t = None
        if t is not None:
            return FileResponse(t, media_type="image/jpeg" if t.suffix.lower() in (".jpg", ".jpeg") else None,
                                headers={"Cache-Control": "public, max-age=86400"})
    p = references.file_path(category, file)
    if p is None:
        raise HTTPException(404, "no such reference file")
    return FileResponse(p, headers={"Cache-Control": "public, max-age=3600"})


@app.get("/api/references/files/{category}/{file}")
def references_file_api(category: str, file: str, w: int | None = None):
    """?w=<px>: a resized JPEG preview (cached under references/_thumbs), else the original file."""
    return _ref_file(category, file, w)


@app.get("/references/{category}/{file}")
def references_file(category: str, file: str, w: int | None = None):
    return _ref_file(category, file, w)


# ------------------------------------------------------------------------------------------------
# frontend (production build) with SPA fallback
# ------------------------------------------------------------------------------------------------
_NO_DIST = """<!doctype html><meta charset="utf-8"><title>Gluesday</title>
<body style="font-family:sans-serif;background:#f3ead8;padding:2em">
<h1>Backend is running</h1><p>The frontend is not built yet (<code>app/dist</code> missing).
Run <code>start.ps1</code> (builds it) or use the dev server at <a href="http://localhost:5173/">http://localhost:5173/</a>.</p>"""


_NOT_A_PAGE = re.compile(r"[\\:\x00-\x1f]|^/|(^|/)\.\.(/|$)")


@app.get("/{full_path:path}", include_in_schema=False)
def spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(404, "unknown API route")
    if not DIST_DIR.exists():
        return HTMLResponse(_NO_DIST)
    root = DIST_DIR.resolve()
    if full_path:
        # only plain names below app/dist: anything else is refused before the disk is asked
        if _NOT_A_PAGE.search(full_path):
            raise HTTPException(404)
        p = (root / full_path).resolve()
        try:
            p.relative_to(root)
        except ValueError:
            raise HTTPException(404)
        if p.is_file():
            cache = "public, max-age=31536000, immutable" if full_path.startswith("assets/") else "no-cache"
            return FileResponse(p, headers={"Cache-Control": cache})
        if "." in Path(full_path).name:  # missing static file -> real 404, not index.html
            raise HTTPException(404)
    _page_out.set()
    return FileResponse(root / "index.html", headers={"Cache-Control": "no-cache"})


# ------------------------------------------------------------------------------------------------
# startup
# ------------------------------------------------------------------------------------------------
WARMUP = {"segment": False, "matting": False, "done": False, "seconds": None}


# The AI part gets ready when the page has drawn its card (POST /api/drawn): before that the two would fight for the processor,
# and the card would be seen seconds later. It begins without that word this long after the page was handed out, or this long
# after the start if nobody asks for the page.
AI_AT_LAST_S = 45.0
AI_AFTER_START_S = 8.0
AI_LETS_PASS_S = 30.0  # the longest that a step of the warm-up waits for AI requests to be done
AI_STEPS_BACK_S = 15.0  # it lets other programs go first for this long: on a computer that is busy all day it would never be done
_page_out = threading.Event()
_serving = False


def _ai_begins() -> None:
    """What the AI part needs once per run of the server."""
    # Leave room for the desktop + the app's own WebGL canvas (Edge: ~0.4-1.5 GB depending on the card size).
    vram.cap_process_memory(float(os.environ.get("CCC_VRAM_RESERVE_GB", "1.5")))
    manager.start_housekeeping()
    cuda = torch.cuda.is_available()
    log.info("AI: device=%s gpu=%s", "cuda" if cuda else "cpu", torch.cuda.get_device_name(0) if cuda else None)
    log.info("models: %s", {k: hub.is_downloaded(k) for k in MODELS})


def _wait_for_the_card() -> None:
    until, page = time.monotonic() + AI_AFTER_START_S, False
    while not _begin_ai.wait(0.1) and time.monotonic() < until:
        if not page and _page_out.is_set():
            until, page = time.monotonic() + AI_AT_LAST_S, True


def _next_step() -> None:
    """Before each step of the warm-up: whoever asked for the AI goes first."""
    until = time.monotonic() + AI_LETS_PASS_S
    while _ai_requests and time.monotonic() < until:
        time.sleep(0.05)
    with _use_lock:
        if not _ai_requests and time.monotonic() < _steps_back_until:
            _step_back(True)


_steps_back_until = 0.0


def _own_place() -> None:
    with _use_lock:
        _step_back(False)


def _warmup() -> None:
    """Loads the AI part, then SAM 2.1, in the background so the first click on the cutting mat is instant."""
    global _steps_back_until
    if not AI_OFF:
        _wait_for_the_card()
    _steps_back_until = time.monotonic() + AI_STEPS_BACK_S
    enough = threading.Timer(AI_STEPS_BACK_S, _own_place)
    enough.daemon = True
    enough.start()
    try:
        _warm_all()
    finally:
        enough.cancel()
        _own_place()


def _warm_all() -> None:
    t0 = time.time()
    if not AI_OFF:
        _next_step()
    _load_ai()
    if AI_OFF:
        WARMUP.update(segment=True, matting=True, done=True, seconds=0)
        return
    try:
        _next_step()
        if hub.is_downloaded(hub.pick("sam2")):
            with vram.interactive():  # same stream as real requests -> its cuBLAS/cuDNN handles get created now
                manager.ensure_gpu(segment.sam2, 0.2)
                segment.warmup()
        WARMUP["segment"] = True
        _next_step()
        pre = os.environ.get("CCC_PRELOAD", "matting")
        if ("matting" in pre or "all" in pre) and hub.is_downloaded(hub.pick("birefnet")):
            from PIL import Image

            from ai import matting

            with vram.interactive():
                matting.matte(Image.new("RGB", (640, 480), (200, 40, 40)))
        WARMUP["matting"] = True
        _next_step()
        # optional: load generators into RAM ahead of time (first generation then skips the disk load)
        from ai import generate as gen

        for q in ("fast", "quality"):
            if (q in pre or "all" in pre) and gen.available(q):
                manager.ensure_loaded(gen.fast if q == "fast" else gen.quality)
        if gen.available("quality"):
            from diffusers import Flux2KleinPipeline  # noqa: F401  (up to 20 s the first time after Windows starts)
        if torch.cuda.is_available():
            torch.cuda.empty_cache()  # warm-up activations: ~2 GB of cache the browser can use instead
        log.info("warm-up done: %s", manager.stats())
    except Exception as e:  # noqa: BLE001
        segment.sam2.error = f"{type(e).__name__}: {e}"
        log.exception("warm-up failed")
    finally:
        WARMUP.update(segment=True, matting=True, done=True, seconds=round(time.time() - t0, 1))


def _startup() -> None:
    global _serving
    _serving = True
    projects.ensure_dirs()
    log.info("backend on http://%s:%d%s", HOST, PORT, "  without the AI part" if AI_OFF else "")
    if config.HOST_WARNING:
        log.warning(config.HOST_WARNING)
    if config.DIST_WARNING:
        log.warning(config.DIST_WARNING)
    log.info("references: %s  dist: %s", REFERENCES_DIR, DIST_DIR if DIST_DIR.exists() else "(not built)")
    threading.Thread(target=_warmup, name="warmup", daemon=True).start()


@contextlib.asynccontextmanager
async def _lifespan(_app: FastAPI):
    applog.startup()  # first: reports a previous backend that crashed, writes logs/backend.running
    _startup()
    yield
    applog.shutdown()  # clean shutdown only (not on a crash or a kill): removes logs/backend.running


app.router.lifespan_context = _lifespan


if __name__ == "__main__":
    import uvicorn

    if config.HOST_WARNING:
        print("\n*** " + config.HOST_WARNING + "\n", file=sys.stderr, flush=True)
    # (steady_loop: a caller that hangs up too early must not close the port)
    uvicorn.Server(uvicorn.Config(app, host=HOST, port=PORT, log_level="warning", access_log=False,
                                  loop="steady_loop:new_loop")).run(sockets=[_PORT_TAKEN])
