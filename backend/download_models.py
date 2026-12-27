"""Downloads the local AI models into backend/models (Hugging Face cache, pinned revisions, official repos only).

Usage (from the repo root):
    backend\\.venv\\Scripts\\python.exe backend\\download_models.py            # everything needed (~25 GB)
    backend\\.venv\\Scripts\\python.exe backend\\download_models.py --check    # exit 1 if something is missing
    backend\\.venv\\Scripts\\python.exe backend\\download_models.py sam2 birefnet  # selected models
    backend\\.venv\\Scripts\\python.exe backend\\download_models.py --with-sam3   # also try gated SAM 3

SAM 3 (facebook/sam3) is gated: it is only downloaded with --with-sam3 and only if your own Hugging Face
account has been granted access (log in once with `hf auth login`). Nothing here bypasses gating.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ai import config  # noqa: E402  (sets HF_HOME)
from ai import hub  # noqa: E402

DEFAULT = ["sam2", "gdino", "birefnet", "depth", "sdxl_base", "sdxl_lightning", "flux2_klein"]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("models", nargs="*", help=f"subset of {list(config.MODELS)}")
    ap.add_argument("--check", action="store_true", help="only report; exit code 1 if any is missing")
    ap.add_argument("--with-sam3", action="store_true", help="also download gated SAM 3 if your token has access")
    args = ap.parse_args()

    # only what this computer will use: "sam2" and "birefnet" mean the small ones without a CUDA graphics card
    # (hub.wanted; CCC_AI_SIZE=large|small overrides)
    keys = list(dict.fromkeys(k2 for k in (args.models or DEFAULT) for k2 in hub.wanted_all(k)))
    if args.with_sam3 and "sam3" not in keys:
        keys.append("sam3")

    missing = [k for k in keys if not hub.is_downloaded(k)]
    for k in keys:
        s = config.MODELS[k]
        state = "ok" if k not in missing else "MISSING"
        print(f"  {k:15s} {s.repo:45s} {s.size_gb:5.1f} GB  {s.licence:28s} {state}")
    if args.check:
        if missing:
            # start.ps1 reads the size from this line for its question
            print(f"Missing {len(missing)} model(s), about {sum(config.MODELS[k].size_gb for k in missing):.2g} GB")
        return 1 if missing else 0
    if not missing:
        print("All models present in", config.MODELS_DIR)
        return 0

    total = sum(config.MODELS[k].size_gb for k in missing)
    print(f"Downloading {len(missing)} model(s), about {total:.1f} GB, into {config.MODELS_DIR}")
    failed = []
    for k in missing:
        s = config.MODELS[k]
        if s.gated:
            ok, why = hub.gated_access(k)
            if not ok:
                print(f"- skipping {s.repo}: gated ({why}). Request access on huggingface.co and `hf auth login`.")
                continue
        t0 = time.time()
        print(f"- {s.repo} @ {s.revision[:10]} ...", flush=True)
        try:
            p = hub.download(k)
            print(f"  done in {time.time() - t0:.0f}s -> {p}", flush=True)
        except Exception as e:
            print(f"  FAILED: {type(e).__name__}: {e}", flush=True)
            failed.append(k)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
