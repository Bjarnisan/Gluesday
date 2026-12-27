"""fill.py where FLUX cannot run: Big-LaMa paints the holes where it is downloaded, the soft closing where it is not or fails,
outside the holes nothing changes, it is let go of after use, and on a computer with the generator it is never asked.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\fill_test.py

With CCC_TEST_LAMA=<path to lama_fp32.onnx> (or the model downloaded) the real model is checked too: it continues stripes.
Exit code 1 if any check failed.
"""
from __future__ import annotations

import contextlib
import hashlib
import os
import sys
import tempfile
from pathlib import Path

os.environ.update(CCC_PRELOAD="none", CUDA_VISIBLE_DEVICES="-1")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

from ai import fill, hub  # noqa: E402

results: list[bool] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append(bool(ok))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)
    return bool(ok)


def stripes(w=900, h=600) -> Image.Image:
    a = np.zeros((h, w, 3), np.uint8)
    a[:] = np.where(((np.arange(w) // 30) % 2)[None, :, None] == 1, [200, 40, 40], [240, 235, 220]).astype(np.uint8)
    return Image.fromarray(a)


photo = stripes()
mask = np.zeros((600, 900), np.uint8)
mask[200:400, 350:550] = 255
hole = fill.grown(mask)


class FakeLama:
    """Paints the whole 512 square one green, and counts the calls."""

    def __init__(self, fail=False):
        self.calls, self.fail = 0, fail

    def run(self, _, feed):
        self.calls += 1
        if self.fail:
            raise RuntimeError("broken")
        check("the model is given 512 x 512, the hole blacked out", feed["image"].shape == (1, 3, 512, 512)
              and feed["mask"].shape == (1, 1, 512, 512) and float(feed["image"][0][:, feed["mask"][0, 0] > 0].max()) == 0.0)
        return [np.broadcast_to(np.array([0, 255, 0], np.float32)[None, :, None, None], (1, 3, 512, 512))]


real_can, real_ready = fill.can, fill.lama_ready
fill.can = lambda: False

# 1. not downloaded: the soft closing, as before
fill.lama_ready = lambda: False
soft = np.asarray(fill.fill(photo, mask, seed=1)["pil"])
check("not downloaded: the holes are closed softly", soft.shape == (600, 900, 3) and abs(int(soft[300, 450, 1]) - 0) > 20)

# 2. downloaded: Big-LaMa paints, only the holes change
fill.lama_ready = lambda: True
fake = FakeLama()
fill._lama = fake
out = np.asarray(fill.fill(photo, mask, seed=1)["pil"])
inside = out[hole]
check("downloaded: the holes are painted by the model", fake.calls == 1 and inside[:, 1].mean() > 200 and inside[:, 0].mean() < 60,
      str(inside.mean(0)))
check("outside the holes the photo, dot for dot", np.array_equal(out[~hole], np.asarray(photo)[~hole]))
check("without keep_lama it is let go of after the fill", fill._lama is None)

# 3. inside keep_lama it stays for all the layers, and goes after the last
fake = FakeLama()
with fill.keep_lama():
    fill._lama = fake
    fill.fill(photo, mask, seed=1)
    fill.fill(photo, mask, seed=2)
    check("inside keep_lama one model for all the layers", fill._lama is fake and fake.calls == 2)
check("... and let go of after them", fill._lama is None)

# 4. it fails: the soft closing, and nothing kept
fill._lama = FakeLama(fail=True)
out = np.asarray(fill.fill(photo, mask, seed=1)["pil"])
check("a failing model: closed softly as before", np.array_equal(out, soft) and fill._lama is None)

# 5. a file that cannot be loaded: the same
fill._lama = None
real_path = hub.model_path
hub.model_path = lambda key, allow_download=None: Path(tempfile.mkdtemp())
out = np.asarray(fill.fill(photo, mask, seed=1)["pil"])
check("a missing or broken file: closed softly as before", np.array_equal(out, soft) and fill._lama is None)
hub.model_path = real_path

# 6. with the generator Big-LaMa is never asked (on_gpu False here: the soft closing, as before)
fill.can = lambda: True
fake = FakeLama()
fill._lama = fake
real_turn, real_use = fill.gen.turn, fill.gen.manager.use
fill.gen.turn = contextlib.nullcontext
fill.gen.manager.use = lambda *a, **k: contextlib.nullcontext(False)
fill.fill(photo, mask, seed=1)
check("where FLUX runs, Big-LaMa is not asked", fake.calls == 0)
fill.gen.turn, fill.gen.manager.use = real_turn, real_use
fill.can, fill._lama = lambda: False, None

# 7. a downloaded file is checked against its SHA-256
tmp = Path(tempfile.mkdtemp()) / "m.onnx"
tmp.write_bytes(b"not the model")
try:
    hub._check(tmp, hashlib.sha256(b"not the model").hexdigest())
    good = True
except RuntimeError:
    good = False
try:
    hub._check(tmp, "0" * 64)
    bad = False
except RuntimeError:
    bad = True
check("a downloaded file is checked against its SHA-256", good and bad)
check("Big-LaMa is pinned by revision and SHA-256, ONNX only", len(hub.MODELS["lama"].revision) == 40
      and len(hub.MODELS["lama"].sha256) == 64 and hub.MODELS["lama"].allow == ("lama_fp32.onnx",))

# 8. the real model, where it is here: the stripes go on through the hole
real = os.environ.get("CCC_TEST_LAMA")
fill.lama_ready = real_ready
if real or hub.is_downloaded("lama"):
    if real:
        hub.model_path = lambda key, allow_download=None: Path(real).parent
        fill.lama_ready = lambda: True
    out = np.asarray(fill.fill(photo, mask, seed=1)["pil"]).astype(np.float32)
    want = np.asarray(photo).astype(np.float32)
    row = out[300, 380:520, 0] - out[300, 380:520, 0].mean()
    ref = want[300, 380:520, 0] - want[300, 380:520, 0].mean()
    corr = float((row * ref).sum() / (np.sqrt((row ** 2).sum() * (ref ** 2).sum()) + 1e-6))
    check("the real Big-LaMa continues the stripes through the hole", corr > 0.6, f"correlation {corr:.2f}")
    check("... and is let go of after", fill._lama is None)
    hub.model_path = real_path
else:
    print("  skip the real model (not downloaded; CCC_TEST_LAMA=<file> to check it)")
fill.can, fill.lama_ready = real_can, real_ready

print(f"{sum(results)}/{len(results)} checks passed")
sys.exit(0 if all(results) else 1)
