"""POST /api/peel: a photo taken apart from the front to the back: what it takes, what it refuses, that only the holes change, and
that what lay under another piece comes out whole. No GPU work, no models.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\peel_test.py

Exit code 1 if any check failed.
"""
from __future__ import annotations

import base64
import io
import os
import sys
import tempfile
from pathlib import Path

tmp = Path(tempfile.mkdtemp(prefix="gluesday-peel-test-"))
os.environ.update(CCC_PROJECTS_DIR=str(tmp / "projects"), CCC_LOG_DIR=str(tmp / "logs"), CCC_PRELOAD="none",
                  CUDA_VISIBLE_DEVICES="-1")
for k in ("CCC_HOST", "CCC_ALLOW_NETWORK", "CCC_ALLOW_DOWNLOAD", "CCC_PORT"):
    os.environ.pop(k, None)
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import server  # noqa: E402

server.logging.getLogger("httpx2").setLevel(server.logging.WARNING)
import numpy as np  # noqa: E402
from ai import fill, generate, peel  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from PIL import Image  # noqa: E402

results: list[bool] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append(bool(ok))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)
    return bool(ok)


c = TestClient(server.app, base_url="http://127.0.0.1:8765", raise_server_exceptions=False)  # (no `with`: no start-up)
W, H = 1200, 900
yy, xx = np.mgrid[0:H, 0:W]
photo = np.stack([90 + xx * 0.1, 120 + yy * 0.08, 150 - xx * 0.05], -1).astype(np.uint8)  # a wall with even light on it
who = np.zeros((H, W), np.uint8)
who[250:700, 400:700] = 255
with_her = photo.copy()
with_her[who > 0] = (220, 40, 40)


def png(a: np.ndarray) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(a).save(buf, "PNG")
    return buf.getvalue()


def post(image: bytes | None = None, masks: list[bytes] | None = None, headers=None, **form):
    return c.post("/api/peel", files=[("image", ("p.png", png(with_her) if image is None else image, "image/png"))] + [
        ("masks", (f"m{i}.png", m, "image/png")) for i, m in enumerate([png(who)] if masks is None else masks)],
                  data={k: str(v) for k, v in form.items()}, headers=headers)


print("-- the hole and the join")
hole = fill.grown(who)
check("a little larger than the piece", hole[245, 500] and hole[500, 395] and not hole[200, 500])
two = who.copy()
two[300:600, 500:530] = 0
check("a sliver left inside a piece goes too", fill.grown(two)[450, 515])
painted = np.clip(photo.astype(int) + (25, -10, 20), 0, 255).astype(np.uint8)  # what the model draws: the wall, a little pink
joined = fill.join(with_her, painted, hole)
check("outside the hole not one dot changes", np.array_equal(joined[~hole], with_her[~hole]))
off = np.abs(joined.astype(int) - photo)[hole]
check("the wall goes on, in its own colour", off.mean() < 1.5 and off.max() < 12, f"{off.mean():.2f} {off.max()}")
check("nothing of her is left", np.abs(joined[450, 550].astype(int) - (220, 40, 40)).max() > 60)

print("-- which piece lies on which")
def box(x0, y0, x1, y1):
    m = np.zeros((300, 400), np.uint8)
    m[y0:y1, x0:x1] = 255
    return m


person, tree_seen, wall, far = box(150, 100, 210, 280), box(100, 20, 260, 220), box(90, 10, 270, 230), box(330, 30, 390, 90)
tree_seen[person > 0] = 0
wall[(tree_seen > 0) | (person > 0)] = 0
check("a person, the tree behind, what is behind that, and one by itself", peel.levels([person, tree_seen, wall, far]) == [0, 1, 2, 0], str(peel.levels([person, tree_seen, wall, far])))
tree, gap = box(100, 20, 260, 220) > 0, fill.grown(person)
got = peel.whole(tree_seen > 0, gap & ~(tree_seen > 0), [np.zeros((300, 400), bool), tree, np.ones((300, 400), bool)])
check("the tree is whole again, and no more than the tree", (got ^ tree).mean() < 0.004, f"{(got ^ tree).mean():.4f}")
got = peel.whole(tree_seen > 0, gap & ~(tree_seen > 0), [np.ones((300, 400), bool)])
check("no good answer: closed like a rubber band round it", got[150, 180] and not got[260, 180] and not got[5, 5])
check("what was seen of it is never lost", (got | ~(tree_seen > 0)).all())
pts = peel._inside(tree_seen > 0)
check("it is asked for at points on it", len(pts) >= 2 and all(tree_seen[y, x] for x, y in pts), str(pts))

print("-- refused before the model is asked")
called: list[tuple] = []
real_paint, real_available, real_use, real_ask = fill._paint, generate.available, generate.manager.use, peel._ask
real_load, loads, far_on = peel._load, [], []
asked: list[tuple] = []


def paint(marked, seed, steps):
    called.append((np.asarray(marked), seed, steps))
    far_on.append(peel.progress())
    return Image.fromarray(painted).resize(marked.size)


class Held:
    def __enter__(self):
        return True

    def __exit__(self, *a):
        return False


def ask(picture, seen, holes):
    asked.append((picture.size, len(seen)))
    return [[box(100, 20, 260, 220) > 0] for _ in seen]


fill._paint = paint
peel._load = lambda: loads.append(peel.progress())
peel._ask = ask
generate.manager.use = lambda *a, **k: Held()
generate.available = lambda q: True
try:
    check("no picture: 400", post(b"not a picture").status_code == 400)
    check("no mask: 400", post(masks=[b"not a picture"]).status_code == 400)
    check("a mask of another shape: 400", post(masks=[png(who[:, :600])]).status_code == 400)
    check("masks of two sizes: 400", post(masks=[png(who), png(who[::4, ::4])]).status_code == 400)
    check("too many: 400", post(masks=[png(who[::20, ::20])] * (peel.MAX_PIECES + 1)).status_code == 400)
    check("another site's page: 403", post(headers={"origin": "https://example.org"}).status_code == 403)
    check("none of these reached the model", not called)

    print("-- a good request")
    r = post(seed=7)
    body = r.json()
    got = np.asarray(Image.open(io.BytesIO(base64.b64decode(body["pictures"][-1]))))
    check("200, the photo at its own size", r.status_code == 200 and got.shape == (H, W, 3), r.text[:120])
    marked, seed, steps = called[-1]
    check("what must go is painted over before the model sees it", tuple(marked[marked.shape[0] // 2, marked.shape[1] * 550 // W]) == fill.MARK)
    check("and never what she looks like", not (np.abs(marked.astype(int) - (220, 40, 40)).max(-1) < 30).any())
    check("the quick size and steps, the seed is told", marked.shape[0] * marked.shape[1] <= 1.1 * fill.PIXELS and steps == fill.STEPS and seed == body["seed"] == 7)
    check("the wall is there", np.abs(got[450, 550].astype(int) - photo[450, 550]).max() < 12, str(got[450, 550]))
    check("a smaller mask of the same shape will do", post(masks=[png(who[::4, ::4])]).status_code == 200)
    n = len(called)
    check("nothing taken out: the photo as it is, no model", post(masks=[png(who * 0)]).status_code == 200 and len(called) == n)
    n = len(called)
    b = post(masks=[png(person), png(tree_seen), png(far)], seed=3).json()
    check("two layers: painted twice, asked once", len(called) == n + 2 and asked[-1] == ((400, 300), 1), f"{len(called) - n} {asked[-1:]}")
    check("the one on top and the one by itself come from the photo, as given", [b["pieces"][i] for i in (0, 2)] == [{"picture": 0, "mask": None}] * 2)
    m = np.asarray(Image.open(io.BytesIO(base64.b64decode(b["pieces"][1]["mask"]))))
    check("the tree from the picture without the person, whole", b["pieces"][1]["picture"] == 1 and m[150, 180] > 200 and m[260, 180] < 60)
    left = called[-1][0]
    at = lambda x, y: tuple(left[y * left.shape[0] // 300, x * left.shape[1] // 400])  # noqa: E731
    check("the card's own picture: all of them taken out of the photo at once", at(180, 200) == at(120, 40) == at(360, 60) == fill.MARK)
    check("both pictures are sent", [p is not None for p in b["pictures"]] == [True, True])
    scarf, cat = box(150, 100, 200, 130), box(100, 20, 260, 220)
    b = post(masks=[png(scarf), png(cat)]).json()
    check("what lies within another's outline is not printed on it", b["pieces"][1]["picture"] == 1)
    check("nobody is left waiting", generate.queued() == 0)

    print("-- how far it is")
    idle = c.get("/api/peel/progress").json()
    check("nothing is being taken apart", idle == {"share": 0, "what": "", "layer": 0, "of": 0}, str(idle))
    far_on.clear(), loads.clear()
    post(masks=[png(person), png(tree_seen), png(far)])
    check("the generator is loaded first, and it says so", len(loads) == 1 and (loads[0]["what"], loads[0]["layer"], loads[0]["of"]) == ("loading", 0, 2) and loads[0]["share"] < 0.05, str(loads))
    check("then layer 1 of 2 and 2 of 2", [(p["what"], p["layer"], p["of"]) for p in far_on] == [("layer", 1, 2), ("layer", 2, 2)], str(far_on))
    check("always further, never done too soon", 0 < loads[0]["share"] + 0.01 < far_on[0]["share"] + 0.01 < far_on[1]["share"] < 1, str(far_on))
    check("and nothing again when it is over", c.get("/api/peel/progress").json() == idle)
    post(masks=[png(who), png(who[::2])])
    check("nor when it went wrong", c.get("/api/peel/progress").json() == idle)
    import time
    loads.clear()
    r = c.post("/api/peel/ready").json()
    time.sleep(0.2)
    check("it can be loaded ahead of time", r == {"loading": True} and len(loads) == 1, f"{r} {loads}")

    print("-- a prompt that is always the same")
    import torch
    was_dir, generate.MODELS_DIR = generate.MODELS_DIR, tmp / "models"
    q = generate.quality
    pe = torch.arange(24, dtype=torch.bfloat16).reshape(1, 3, 8)
    check("not known at first", not q.knows("a") and q._read_kept("a") is None)
    q._keep("a", pe)
    back = q._read_kept("a")
    check("kept on disk, the very same numbers", q.knows("a") and back is not None and back.dtype == pe.dtype and torch.equal(back, pe))
    check("another prompt is another file", not q.knows("b") and q._read_kept("b") is None)
    q._kept("a").write_bytes(b"broken")
    check("a damaged file is no answer, and no crash", q._read_kept("a") is None)
    check("no half-written files are left", [f.suffix for f in (tmp / "models" / ".prompts").iterdir()] == [".safetensors"])
    generate.MODELS_DIR = was_dir

    print("-- two models at once")
    import threading
    from ai import vram
    building, most = [], []

    def fake(by_itself: bool):
        class Fake(vram.Managed):
            builds_itself = by_itself

            def _load(self):
                with (vram.build_lock if by_itself else vram.contextlib.nullcontext()):
                    building.append(1)
                    most.append(len(building))
                    time.sleep(0.05)
                    building.pop()

        return Fake()

    four = [fake(False), fake(True), fake(False), fake(True)]
    threads = [threading.Thread(target=generate.manager.ensure_loaded, args=(m,)) for m in four]
    [t.start() for t in threads], [t.join(20) for t in threads]
    check("they are built one after the other", all(m.loaded for m in four) and max(most) == 1 and len(most) == 4, str(most))
    check("and the big one keeps nobody waiting while it is read", generate.quality.builds_itself)

    print("-- without the model")
    generate.available = lambda q: False
    n = len(called)
    n_asked = len(asked)
    n_loads = len(loads)
    check("nothing to load ahead of time", c.post("/api/peel/ready").json() == {"loading": False} and len(loads) == n_loads)
    r = post(masks=[png(person), png(tree_seen)])
    body = r.json()
    check("200 all the same: closed softly", r.status_code == 200 and len(called) == n and len(asked) == n_asked, r.text[:120])
    m = np.asarray(Image.open(io.BytesIO(base64.b64decode(body["pieces"][1]["mask"]))))
    check("the tree still goes on under the person", body["pieces"][1]["picture"] == 1 and m[150, 180] > 200 and m[260, 180] < 60)
    r = post()
    got = np.asarray(Image.open(io.BytesIO(base64.b64decode(r.json()["pictures"][-1]))))
    check("and the wall is there, softly", np.abs(got[450, 550].astype(int) - photo[450, 550]).max() < 30, str(got[450, 550]))
finally:
    fill._paint, generate.available, generate.manager.use, peel._ask = real_paint, real_available, real_use, real_ask
    peel._load = real_load

source = Path(fill.__file__).read_text(encoding="utf-8") + Path(peel.__file__).read_text(encoding="utf-8")
check("they load nothing themselves (the installed generator is used, no download)", "from_pretrained" not in source and "snapshot_download" not in source)

print(f"\n{sum(results)}/{len(results)} passed")
sys.exit(0 if all(results) else 1)
