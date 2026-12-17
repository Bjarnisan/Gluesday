"""Concurrency stress test: interactive requests must stay responsive while the generators swap in and out.

Usage (server must be running on 127.0.0.1:8765):
    backend\\.venv\\Scripts\\python.exe backend\\tests\\stress.py [--rounds 4] [--no-quality] [--base URL]

Runs, at the same time:
  - generations alternating fast / quality (forces model swaps: FLUX <-> SDXL, SAM / BiRefNet parked & restored)
  - a click on the cutting mat every ~150 ms (SAM 2.1)
  - a matting request every ~1.5 s (BiRefNet)
  - /api/health every 0.5 s (the frontend polls it with a 4 s timeout)
  - an uncached prepare (new SAM embedding) every ~3 s
and reports error counts and latency percentiles. Exit code 1 if any request failed or health/clicks were slow.
"""
from __future__ import annotations

import argparse
import json
import statistics
import sys
import threading
import time
import uuid
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from smoke import SAMPLES, Api, b64img  # noqa: E402


def pct(v: list[float], p: float) -> float:
    if not v:
        return 0.0
    s = sorted(v)
    return s[min(len(s) - 1, int(round(p / 100 * (len(s) - 1))))]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://127.0.0.1:8765")
    ap.add_argument("--rounds", type=int, default=4, help="generation rounds (each: fast then quality)")
    ap.add_argument("--no-quality", action="store_true")
    args = ap.parse_args()
    api = Api(args.base)
    photos = sorted(SAMPLES.glob("*.jpg"))
    if not photos:
        print("no sample photos")
        return 1
    st, h, _ = api.json("GET", "/api/health")
    if st != 200:
        print("backend not running")
        return 1
    st, r, _ = api.upload("/api/segment/prepare", photos[0])
    iid = r["image_id"]
    W, H = r["width"], r["height"]

    stop = threading.Event()
    lat: dict[str, list[float]] = {"click": [], "matting": [], "health": [], "prepare": [], "generate": []}
    errors: list[str] = []
    lock = threading.Lock()

    def rec(kind: str, status: int, dt: float, info="") -> None:
        with lock:
            lat[kind].append(dt)
            if status != 200:
                errors.append(f"{kind} -> HTTP {status} {str(info)[:160]}")

    def clicker() -> None:
        k = 0
        while not stop.is_set():
            k += 1
            x, y = (W * (0.3 + 0.4 * ((k * 37) % 10) / 10), H * (0.3 + 0.4 * ((k * 53) % 10) / 10))
            st, r, dt = api.json("POST", "/api/segment", {"image_id": iid, "points": [[x, y]], "labels": [1]},
                                 timeout=120)
            rec("click", st, dt, r)
            time.sleep(0.15)

    def matter() -> None:
        k = 0
        while not stop.is_set():
            st, r, dt = api.upload("/api/matting", photos[k % len(photos)], timeout=120)
            rec("matting", st, dt, r)
            if st == 200:
                # results must stay correct under contention, not just fast (a stream bug once gave NaN mattes)
                cov = float((np.asarray(b64img(r["mask"])) > 127).mean())
                if not 0.03 < cov < 0.9:
                    with lock:
                        errors.append(f"matting {photos[k % len(photos)].name}: mask coverage {cov:.3f}")
            k += 1
            stop.wait(1.5)

    def healther() -> None:
        while not stop.is_set():
            st, r, dt = api.json("GET", "/api/health", timeout=30)
            rec("health", st, dt, r)
            stop.wait(0.5)

    def preparer() -> None:
        k = 1
        while not stop.is_set():
            f = photos[k % len(photos)]
            st, r, dt = api.upload("/api/segment/prepare", (f.name, f.read_bytes() + b"\xff\xd9" + uuid.uuid4().bytes),
                                   timeout=120)
            rec("prepare", st, dt, r)
            k += 1
            stop.wait(3.0)

    threads = [threading.Thread(target=t, daemon=True) for t in (clicker, matter, healther, preparer)]
    for t in threads:
        t.start()
    t0 = time.time()
    plan = []
    for i in range(args.rounds):
        plan.append(("fast", i))
        if not args.no_quality:
            plan.append(("quality", i))
    for q, i in plan:
        st, r, dt = api.json("POST", "/api/generate", {"prompt": f"a festive christmas ornament number {i}",
                                                       "quality": q, "cutout": True, "seed": 100 + i}, timeout=900)
        rec("generate", st, dt, r)
        gcov = None
        if st == 200:
            items = r.get("images") or []
            if items and "mask" in items[0]:
                gcov = float((np.asarray(b64img(items[0]["mask"])) > 127).mean())
            if gcov is None or not 0.03 < gcov < 0.9:
                with lock:
                    errors.append(f"generate {q} round {i}: cut-out mask coverage {gcov}")
        print(f"  generate {q:7s} round {i}: HTTP {st} {dt:6.2f} s  (per-image {r.get('per_image_seconds')}, "
              f"queue {r.get('queue_seconds')}, mask coverage {gcov if gcov is None else round(gcov, 2)})", flush=True)
    stop.set()
    for t in threads:
        t.join(timeout=200)
    total = time.time() - t0

    print(f"\n{total:.0f} s, errors: {len(errors)}")
    for e in errors[:20]:
        print("   ", e)
    print(f"\n{'request':10s} {'n':>5s} {'median':>8s} {'p95':>8s} {'max':>8s}   (ms)")
    for k, v in lat.items():
        if v:
            print(f"{k:10s} {len(v):5d} {statistics.median(v) * 1000:8.0f} {pct(v, 95) * 1000:8.0f} "
                  f"{max(v) * 1000:8.0f}")
    st, h, _ = api.json("GET", "/api/health")
    print("\nvram:", json.dumps(h.get("vram")))
    bad = bool(errors) or max(lat["health"] or [0]) > 2.0 or pct(lat["click"], 95) > 3.0
    print("RESULT:", "FAIL" if bad else "ok")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
