"""Glitter what I click (ai/alike.py): the same thing is taken however the click falls on it, and the start takes what one
would expect. No model and no graphics card needed: SAM's answers are stand-ins.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\alike_test.py

Exit code 1 if any check failed.
"""
from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

tmp = Path(tempfile.mkdtemp(prefix="gluesday-alike-test-"))
os.environ.update(CCC_PROJECTS_DIR=str(tmp / "projects"), CCC_LOG_DIR=str(tmp / "logs"), CCC_PRELOAD="none",
                  CUDA_VISIBLE_DEVICES="-1")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np  # noqa: E402
from ai import alike  # noqa: E402

bad = 0


def check(name: str, ok: bool, info: str = "") -> None:
    global bad
    bad += not ok
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info and not ok else ""), flush=True)


def thing(x0: int, y0: int, mask: np.ndarray, q: float = 0.93) -> dict:
    h, w = mask.shape
    return {"box": (x0, y0, x0 + w, y0 + h), "mask": mask, "area": int(mask.sum()), "q": q}


# a bauble of 15 px radius that hangs on a tree: SAM gives the bauble from well inside it, the whole tree from its rim
yy, xx = np.mgrid[-15:16, -15:16]
BAUBLE = thing(196, 256, xx * xx + yy * yy <= 15 * 15)
TREE = thing(80, 60, np.ones((440, 280), bool), 0.9)
asked: list = []


def stand_in(e, point, square, size):
    x, y = point[0] + square[0], point[1] + square[1]
    asked.append((x, y))
    return BAUBLE if (x - 211) ** 2 + (y - 271) ** 2 <= 13 * 13 else TREE


alike._outline_at = stand_in
whole = (0, 0, 640, 640)


def click(x, y):
    return alike._click(None, (x, y), whole, (640, 640))


rim = [(211 + dx, 256 + dy) for dx in range(-3, 4) for dy in range(-2, 3)]
check("a click on the rim takes the bauble, whichever pixel it lands on", all(click(*p) is BAUBLE for p in rim),
      str([p for p in rim if click(*p) is not BAUBLE]))
check("a click in the middle takes it too", click(211, 271) is BAUBLE)
check("a click on the tree beside it takes the tree", click(211, 240) is TREE and click(150, 300) is TREE)
check("ten times the same click, ten times the same answer", len({id(click(211, 256)) for _ in range(10)}) == 1)
asked.clear()
click(0, 0)
check("places beyond the photo's edge are not asked", all(0 <= x <= 639 and 0 <= y <= 639 for x, y in asked))


# the start: what the word finder named needs to look only roughly alike; without names, looks and shape have to be nearer
def like(area: int, word: float, q: float = 0.93, side: int = 31) -> dict:
    mask = BAUBLE["mask"] if side == 31 else np.ones((side, side), bool)
    return {**thing(0, 0, mask, q), "area": area, "word": word, "f": np.array([1.0, 0.0])}


ref = {**BAUBLE, "f": np.array([1.0, 0.0])}
check("a named one that looks roughly alike is taken", alike._expected(ref, like(BAUBLE["area"], 0.3), 0.3, False))
check("an unnamed one is taken only where next to nothing is named",
      alike._expected(ref, like(BAUBLE["area"], 0.0), 0.45, True) and not alike._expected(ref, like(BAUBLE["area"], 0.0), 0.45, False))
check("one many times the size is not", not alike._expected(ref, like(5000, 0.3), 0.6, True))

sys.exit(1 if bad else 0)
