"""What the server answers around the AI: pages, headers, limits, picture formats, settings. No GPU work, no models.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\server_test.py

Runs the real app of server.py on temporary folders (projects, logs, a tiny app/dist), without its start-up.
Exit code 1 if any check failed.
"""
from __future__ import annotations

import io
import os
import re
import sys
import tempfile
import zipfile
from pathlib import Path

tmp = Path(tempfile.mkdtemp(prefix="gluesday-server-test-"))
os.environ.update(CCC_PROJECTS_DIR=str(tmp / "projects"), CCC_LOG_DIR=str(tmp / "logs"), CCC_PRELOAD="none",
                  CUDA_VISIBLE_DEVICES="-1")
for k in ("CCC_HOST", "CCC_ALLOW_NETWORK", "CCC_ALLOW_DOWNLOAD", "CCC_PORT"):
    os.environ.pop(k, None)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import server  # noqa: E402

server.logging.getLogger("httpx2").setLevel(server.logging.WARNING)
from ai import config, hub, imageutil  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

import guard  # noqa: E402
import projects  # noqa: E402
import references  # noqa: E402

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append((name, bool(ok), info))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)
    return bool(ok)


dist = tmp / "dist"
(dist / "assets").mkdir(parents=True)
(dist / "index.html").write_text("<!doctype html><title>start page</title>", encoding="utf-8")
(dist / "assets" / "main-1.js").write_text("export {}", encoding="utf-8")
(tmp / "secret.txt").write_text("outside", encoding="utf-8")
server.DIST_DIR = dist
c = TestClient(server.app, base_url="http://127.0.0.1:8765", raise_server_exceptions=False)  # (no `with`: no start-up)

print("-- the app's pages")
r = c.get("/")
check("/ is the start page", r.status_code == 200 and "start page" in r.text, str(r.status_code))
check("/index.html too", c.get("/index.html").status_code == 200)
check("/some/page is the start page (the app has no such file)", "start page" in c.get("/some/page").text)
r = c.get("/assets/main-1.js")
check("a built file, with its type, kept for long", r.status_code == 200 and "javascript" in r.headers["content-type"]
      and "immutable" in r.headers["cache-control"])
check("a built file that is missing is a 404", c.get("/assets/gone.js").status_code == 404)
check("an unknown API route is a 404", c.get("/api/nope").status_code == 404)

print("-- paths that leave the app folder are refused, before the disk is asked")
asked: list[str] = []
resolve = Path.resolve


def watched(self, *a, **k):
    asked.append(str(self))
    return resolve(self, *a, **k)


Path.resolve = watched
try:
    for p in ("%2e%2e/secret.txt", "assets/%2e%2e/%2e%2e/secret.txt", "..%2fsecret.txt", "..%5csecret.txt",
              "a%5cb", "%5c%5chost%5cshare%5cf", "%2f%2fhost%2fshare%2ff", "/host/share/f", "C:/Windows/win.ini",
              "C%3a%5cWindows%5cwin.ini", "index.html%3astream", "assets/%5c%5chost%5cshare", "x%00y", "x%0ay"):
        asked.clear()
        r = c.get("http://127.0.0.1:8765/" + p)
        check(f"/{p}: 404, not looked up", r.status_code == 404 and asked in ([], [str(dist)]), f"{r.status_code} {asked}")
finally:
    Path.resolve = resolve

print("-- headers on every answer")
for path, want in (("/", 200), ("/assets/main-1.js", 200), ("/api/projects", 200), ("/api/nope", 404), ("/docs", 200)):
    r = c.get(path)
    check(f"{path}: {want} with all security headers", r.status_code == want
          and all(r.headers.get(k) == v for k, v in guard.SECURITY_HEADERS.items()), f"{r.status_code}")
r = c.get("/api/projects", headers={"Origin": "https://other.example"})
check("a refusal has them too", r.status_code == 403 and r.headers.get("content-security-policy") == guard.CSP)
check("no script from anywhere but the app, no inline script", "script-src 'self';" in guard.CSP)
for path in ("/docs", "/redoc", "/openapi.json", "/docs/oauth2-redirect"):
    r = c.get(path)
    check(f"{path}: no API browser", "swagger" not in r.text.lower() and "redoc" not in r.text.lower() and '"paths"' not in r.text)

print("-- who may ask")
check("the app itself", c.get("/api/projects", headers={"Origin": "http://127.0.0.1:8765", "Sec-Fetch-Site": "same-origin"}).status_code == 200)
for o in ("http://localhost:5173", "http://127.0.0.1:4173", "http://localhost:3000"):
    check(f"{o} is not the app", c.get("/api/projects", headers={"Origin": o}).status_code == 403)

print("-- how much a request may send")
MB = 1024 ** 2


def chunks(n: int):
    for _ in range(n):
        yield b"x" * MB


for path in ("/api/generate", "/api/segment", "/api/models/unload", "/api/log"):
    r = c.post(path, content=b"[" + b" " * (2 * MB) + b"]", headers={"Content-Type": "application/json"})
    check(f"{path}: 2 MB is too large", r.status_code == 413, f"{r.status_code} {r.text[:80]}")
for path in ("/api/generate", "/api/segment"):
    r = c.post(path, content=chunks(3), headers={"Content-Type": "application/json"})
    check(f"{path}: also when the length is not announced", r.status_code == 413, f"{r.status_code} {r.text[:80]}")
for path in ("/api/matting", "/api/segment/prepare"):
    r = c.post(path, content=b"x", headers={"Content-Type": "multipart/form-data; boundary=b", "Content-Length": str(server.MAX_IMAGE_BYTES + 1)})
    check(f"{path}: a picture over {server.MAX_IMAGE_BYTES // MB} MB is too large", r.status_code == 413, f"{r.status_code}")
g = next(m for m in server.app.user_middleware if m.cls is guard.Guard)
limits = guard.Guard(None, **g.kwargs)
check("a project may have its 2 GB", limits.limit_for("/api/projects/a") == projects.MAX_BYTES)
for route in server.app.routes:
    for m in (getattr(route, "methods", None) or set()) & {"POST", "PUT", "PATCH", "DELETE"}:
        n = limits.limit_for(route.path)
        check(f"{m} {route.path}: at most {n // MB} MB", n <= (projects.MAX_BYTES if route.path.startswith("/api/projects/") else server.MAX_IMAGE_BYTES))


print("-- picture formats: by content, only those the app uses")


def picture(fmt: str, **k) -> bytes:
    b = io.BytesIO()
    Image.new("RGB", (8, 6), (200, 30, 40)).save(b, fmt, **k)
    return b.getvalue()


for fmt in imageutil.FORMATS:
    try:
        data = picture(fmt)
    except (KeyError, OSError):
        print(f"  --   {fmt}: this Pillow cannot write it")
        continue
    check(f"{fmt} is read", imageutil.decode_image(data).size == (8, 6))
im = Image.new("RGB", (8, 6))
b = io.BytesIO()
im.save(b, "MPO", save_all=True, append_images=[im])
check("a phone's two-picture JPEG is read", imageutil.decode_image(b.getvalue()).size == (8, 6))
for fmt in ("EPS", "TIFF", "PCX", "PPM", "ICO", "TGA"):
    try:
        imageutil.decode_image(picture(fmt))
        check(f"{fmt} is refused", False)
    except imageutil.BadImage:
        check(f"{fmt} is refused", True)
    check(f"{fmt} has no cut-out either", imageutil.alpha_of(picture(fmt)) is None)
r = c.post("/api/matting", files={"image": ("photo.png", picture("EPS"), "image/png")})
check("another format under a .png name: a plain 400", r.status_code == 400 and "JPEG, PNG or WebP" in r.text, f"{r.status_code} {r.text[:120]}")
refs = tmp / "references" / "cat"
refs.mkdir(parents=True)
(refs / "a.jpg").write_bytes(picture("EPS"))
(refs / "b.jpg").write_bytes(picture("JPEG"))
references.REFERENCES_DIR, references.THUMB_DIR = refs.parent, tmp / "thumbs"
check("the reference library too", references._size_of(refs / "a.jpg") == (0, 0) and references._size_of(refs / "b.jpg") == (8, 6))

print("-- picture sizes: by the header, before the pixels are decoded")


def saying(w: int, h: int) -> bytes:
    """A tiny GIF whose header says it is w x h."""
    d = bytearray(picture("GIF"))
    d[6:10] = w.to_bytes(2, "little") + h.to_bytes(2, "little")
    return bytes(d)


load, loaded = Image.Image.load, []
from PIL import GifImagePlugin  # noqa: E402

gif_load = GifImagePlugin.GifImageFile.load
GifImagePlugin.GifImageFile.load = lambda self: loaded.append(self.size) or gif_load(self)
try:
    for w, h in ((8192, 8192), (8193, 1), (8192, 4883), (20_000, 20_000)):
        loaded.clear()
        try:
            imageutil.decode_image(saying(w, h))
            check(f"{w} x {h} is refused", False)
        except imageutil.BadImage as e:
            check(f"{w} x {h} is refused, and not decoded", not loaded and "too large" in str(e), f"{loaded} {e}")
        check(f"{w} x {h}: no cut-out either", imageutil.alpha_of(saying(w, h)) is None and not loaded)
finally:
    GifImagePlugin.GifImageFile.load = gif_load
limits_ts = (Path(__file__).resolve().parents[2] / "app" / "src" / "project" / "limits.ts").read_text(encoding="utf-8")
photos_ts = (Path(__file__).resolve().parents[2] / "app" / "src" / "project" / "photos.ts").read_text(encoding="utf-8")
num = lambda text, name: int(re.search(name + r"\s*=\s*([\d_]+)", text).group(1).replace("_", ""))  # noqa: E731
check("the same limits as a card in the app", num(limits_ts, "MAX_CANVAS_AREA") == imageutil.MAX_PIXELS and num(limits_ts, "MAX_CANVAS_SIDE") == imageutil.MAX_SIDE)
check("a photo in the app is always within them", num(photos_ts, "MAX_PHOTO_SIDE") ** 2 <= imageutil.MAX_PIXELS and num(photos_ts, "MAX_PHOTO_SIDE") <= imageutil.MAX_SIDE)
check("the largest photo is read", imageutil.decode_image(saying(4000, 4000)).size == (4000, 4000))

print("-- which built app is served")
fallback = tmp / "default"
check("the usual one", config._dist("", fallback) == (fallback, ""))
check("another build", config._dist(str(dist), fallback) == (dist.resolve(), ""))
for what in (tmp, tmp / "nowhere", Path(tmp.anchor)):
    got = config._dist(str(what), fallback)
    check(f"a folder that is no built app is not served: {what.name or what.anchor}", got[0] == fallback and "ignored" in got[1])

print("-- the pictures in the project list")


def project(name: str, thumb: bytes) -> None:
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("project.json", "{}")
        z.writestr("assets/thumbnail.png", thumb)
    r = c.put(f"/api/projects/{name}", content=b.getvalue())
    assert r.status_code == 200, r.text


png = picture("PNG")
project("small", png)
r = c.get("/api/projects/small/thumbnail")
check("a thumbnail is served", r.status_code == 200 and r.content == png)
check("and kept in memory", len(projects._thumb_cache) == 1)
project("small", png + b"2")
check("a new version replaces it", c.get("/api/projects/small/thumbnail").content == png + b"2")
check("a deleted project's is let go", c.delete("/api/projects/small").status_code == 200 and not projects._thumb_cache)
project("huge", b"\0" * (projects.THUMB_MAX_BYTES + 1))
r = c.get("/api/projects/huge/thumbnail")
check("an enormous one is not unpacked", r.status_code == 404 and not projects._thumb_cache, str(r.status_code))
for i in range(projects.THUMB_CACHE_ITEMS + 6):
    projects._remember_thumb(str(i), (0.0, b"x", "image/png"))
check("at most so many are kept, the newest ones", len(projects._thumb_cache) == projects.THUMB_CACHE_ITEMS
      and "0" not in projects._thumb_cache and str(projects.THUMB_CACHE_ITEMS + 5) in projects._thumb_cache)
for i in range(8):
    projects._remember_thumb(f"big{i}", (0.0, b"x" * (6 * MB), "image/png"))
check("and so many bytes", sum(len(v[1]) for v in projects._thumb_cache.values()) <= projects.THUMB_CACHE_BYTES)

print("-- answers name no folders of this computer")
home = str(Path.home())
for path in ("/api/projects", "/api/references", "/api/log", "/api/log?file=server"):
    t = c.get(path).text.replace("\\\\", "\\")
    check(f"{path}", home.lower() not in t.lower() and str(config.REPO_DIR).lower() not in t.lower(), t[:200])
try:
    server._fail(PermissionError(13, "Permission denied", str(tmp / "projects" / "a.gluesday")))
except server.HTTPException as e:
    check("a file error says why, not where", e.status_code == 500 and "Permission denied" in e.detail and str(tmp) not in e.detail, str(e.detail))

print("-- listening on other addresses needs a second setting")
for want in ("", "127.0.0.1", "localhost", "127.0.0.5"):
    h, w = config._host(want, False)
    check(f"CCC_HOST={want!r}: this computer, no warning", h == (want or "127.0.0.1") and not w)
for want in ("0.0.0.0", "192.168.1.20", "::", "127.0.0.1.example"):
    h, w = config._host(want, False)
    check(f"CCC_HOST={want} alone: stays on this computer and says so", h == "127.0.0.1" and "CCC_ALLOW_NETWORK" in w)
    h, w = config._host(want, True)
    check(f"CCC_HOST={want} with CCC_ALLOW_NETWORK=1: a clear warning", h == want and "no password" in w)

print("-- models")
from huggingface_hub import constants  # noqa: E402

check("the server works offline", constants.HF_HUB_OFFLINE is True or constants.is_offline_mode())
for key, spec in config.MODELS.items():
    hexes = lambda v, n: len(v) == n and all(x in "0123456789abcdef" for x in v)  # noqa: E731
    # a Hugging Face repo by its commit; a zip (not on Hugging Face) by the SHA-256 of the file that was checked
    check(f"{key}: pinned to a commit", hexes(spec.revision, 40) and not spec.url or spec.url.startswith("https://") and hexes(spec.sha256, 64),
          spec.revision)
    loose = [a for a in spec.allow if a.endswith("*") or a.endswith((".bin", ".pt", ".pth", ".ckpt", ".pkl", ".h5", ".msgpack"))]
    check(f"{key}: no weights but .safetensors", [a for a in loose if a not in ("scheduler/*", "tokenizer/*", "tokenizer_2/*")] == [], str(loose))
src = "".join((config.BACKEND_DIR / "ai" / f).read_text(encoding="utf-8") for f in ("generate.py", "matting.py", "segment.py"))
loads = [ln for ln in src.replace("(\n", "(").splitlines() if ".from_pretrained(" in ln and "Processor" not in ln]
check("every model is loaded from .safetensors", len(loads) == 6 and all("use_safetensors=True" in ln for ln in loads), str(loads))

print("-- Python packages")
lines = lambda f: [ln.split("#")[0].strip() for ln in (config.BACKEND_DIR / f).read_text(encoding="utf-8").splitlines() if ln.split("#")[0].strip() and not ln.startswith("--")]
plain = lambda ln: server.re.sub(r"\[.*?\]", "", ln.rstrip(" \\")).lower().replace("_", "-")
locked = {plain(ln) for ln in lines("requirements.lock.txt") if "==" in ln}
missing = [ln for ln in lines("requirements.txt") if plain(ln) not in locked]
check("the locked list has every version of requirements.txt", not missing and len(locked) > 40, str(missing))
text = (config.BACKEND_DIR / "requirements.lock.txt").read_text(encoding="utf-8")
check("and a hash for every package", len(server.re.findall(r"^[a-z0-9.-]+==\S+ \\\n    --hash=sha256:[0-9a-f]{64}", text, server.re.M)) == len(locked))

server.logging.shutdown()
import shutil  # noqa: E402

shutil.rmtree(tmp, ignore_errors=True)
failed = [n for n, ok, _ in results if not ok]
print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
for n in failed:
    print("  FAILED:", n)
sys.exit(1 if failed else 0)
