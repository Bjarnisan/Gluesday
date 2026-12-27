"""Unit test of which size of SAM 2.1 and BiRefNet a computer uses (ai/hub.py wanted / pick, download_models.py) and that a
photo studied by one size of SAM is never answered by the other (ai/segment.py). No models are loaded.

    backend\\.venv\\Scripts\\python.exe -I backend\\tests\\sizes_test.py

Covers: no CUDA -> the small ones, CUDA -> the large ones, CCC_AI_SIZE=small|large overrides both; while the small one is not
downloaded the large one stays in use (an old install keeps working, also after a failed download), and the other way round;
other models are untouched; download_models fetches only the wanted size, also for the names start.ps1 passes; a cache
entry made by the other size is not served. Exit code 1 if any check failed.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ai import hub  # noqa: E402

results: list[tuple[str, bool, str]] = []


def check(name: str, ok: bool, info: str = "") -> bool:
    results.append((name, ok, info))
    print(("  ok   " if ok else "  FAIL ") + name + (f"  ({info})" if info else ""), flush=True)
    return ok


def setting(size: str | None, cuda: bool, have: set[str]):
    """Pretend: CCC_AI_SIZE, whether torch sees CUDA, which models are downloaded."""
    if size is None:
        os.environ.pop("CCC_AI_SIZE", None)
    else:
        os.environ["CCC_AI_SIZE"] = size
    import torch

    torch.cuda.is_available = lambda: cuda  # type: ignore[assignment]
    hub.small_models.cache_clear()
    hub.is_downloaded = lambda k: k in have  # type: ignore[assignment]


ALL = {"sam2", "sam2_tiny", "birefnet", "birefnet_lite", "gdino"}

setting(None, cuda=False, have=ALL)
check("no CUDA: SAM 2.1 tiny and BiRefNet lite", hub.pick("sam2") == "sam2_tiny" and hub.pick("birefnet") == "birefnet_lite")
check("other models are untouched", hub.pick("gdino") == "gdino" and hub.wanted("gdino") == "gdino")
setting(None, cuda=True, have=ALL)
check("CUDA: the large ones, as before", hub.pick("sam2") == "sam2" and hub.pick("birefnet") == "birefnet")
setting("small", cuda=True, have=ALL)
check("CCC_AI_SIZE=small wins over CUDA", hub.pick("sam2") == "sam2_tiny")
setting("large", cuda=False, have=ALL)
check("CCC_AI_SIZE=large wins over no CUDA", hub.pick("sam2") == "sam2" and hub.wanted("birefnet") == "birefnet")
setting(None, cuda=False, have={"sam2", "birefnet", "gdino"})
check("no CUDA, small not downloaded (old install, failed download): the large ones keep working",
      hub.pick("sam2") == "sam2" and hub.pick("birefnet") == "birefnet")
check("... while the small ones are what download_models should fetch", hub.wanted("sam2") == "sam2_tiny")
setting(None, cuda=False, have=set())
check("nothing downloaded: the small ones are named (the missing message names those)", hub.pick("sam2") == "sam2_tiny")
setting(None, cuda=True, have={"sam2_tiny"})
check("CUDA with only the small one downloaded: the large one is asked for (no silent downgrade)", hub.pick("sam2") == "sam2")

# download_models: the keys it would fetch (and list with their sizes)
import download_models  # noqa: E402

seen: list[list[str]] = []


def fake_main(argv: list[str], cuda: bool) -> list[str]:
    setting(None, cuda=cuda, have=set())
    seen.clear()
    real = hub.is_downloaded
    hub.is_downloaded = lambda k: (seen.append([k]), True)[1]  # everything "present": only the listing runs
    sys.argv = ["download_models.py", *argv, "--check"]
    try:
        download_models.main()
    finally:
        hub.is_downloaded = real
    return [k[0] for k in seen]


keys = fake_main([], cuda=False)
check("no CUDA: download_models lists the small ones and never the large SAM / BiRefNet",
      "sam2_tiny" in keys and "birefnet_lite" in keys and "sam2" not in keys and "birefnet" not in keys, str(keys))
keys = fake_main(["sam2", "gdino", "birefnet"], cuda=False)
check("... also for the names start.ps1 passes, with the quick picture part beside SAM 2.1 tiny, Big-LaMa for filling in and the depth model",
      keys == ["sam2_tiny", "sam2_q8", "gdino", "birefnet_lite", "lama", "depth"], str(keys))
keys = fake_main(["sam2", "gdino", "birefnet"], cuda=True)
check("CUDA: no quick picture part (the large SAM on the graphics card is fast)", keys == ["sam2", "gdino", "birefnet"], str(keys))
keys = fake_main([], cuda=True)
check("CUDA: the large ones, as before", "sam2" in keys and "birefnet" in keys and "sam2_tiny" not in keys, str(keys))

# a photo studied by one size is not answered by the other
from ai import segment  # noqa: E402

segment.sam2.key = "sam2"
e = segment.Entry(image_id="x", width=4, height=4, embeddings=[], small=None, small_scale=1.0, model="sam2")  # type: ignore[arg-type]
segment.cache.put(e)
check("an entry made by the loaded size is served", segment.cache.get("x") is e)
segment.sam2.key = "sam2_tiny"
check("after loading the other size it is not (the app studies the photo again)", segment.cache.get("x") is None)

# a model that comes as a zip (Qualcomm's quick picture part): checked by SHA-256, only the listed files unpacked
import dataclasses  # noqa: E402
from ai import config  # noqa: E402
import hashlib  # noqa: E402
import io  # noqa: E402
import tempfile  # noqa: E402
import zipfile  # noqa: E402

with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("top/metadata.json", "{}")
        z.writestr("top/encoder_onnx/encoder.onnx", "graph")
        z.writestr("top/decoder_onnx/decoder.onnx", "not wanted")
        z.writestr("top/../../escape.txt", "never")
    (tmp / "m.zip").write_bytes(buf.getvalue())
    good = dataclasses.replace(config.MODELS["sam2_q8"], key="zip_test", url=(tmp / "m.zip").as_uri(),
                               sha256=hashlib.sha256(buf.getvalue()).hexdigest(), allow=("metadata.json", "encoder_onnx/encoder.onnx"))
    bad = dataclasses.replace(good, key="zip_bad", sha256="0" * 64)
    real_dir, real_markers = hub.MODELS_DIR, hub.MARKERS
    hub.MODELS_DIR, hub.MARKERS = tmp / "models", tmp / "models" / ".complete"
    config.MODELS["zip_test"], config.MODELS["zip_bad"] = good, bad
    try:
        check("a zip model is not there before it is fetched", hub.local_path("zip_test") is None)
        p = hub.download("zip_test")
        got = sorted(str(f.relative_to(p)).replace("\\", "/") for f in p.rglob("*") if f.is_file())
        check("only the listed files are unpacked (no other file, no path out of the folder)",
              got == ["encoder_onnx/encoder.onnx", "metadata.json"] and not list(tmp.rglob("escape.txt")), str(got))
        check("... and then it counts as downloaded", hub.local_path("zip_test") == p)
        try:
            hub.download("zip_bad")
            refused = False
        except RuntimeError:
            refused = True
        check("a zip with another SHA-256 is refused, and nothing of it is kept",
              refused and hub.local_path("zip_bad") is None and not list((tmp / "models" / "zip" / "zip_bad").rglob("*.*")))
    finally:
        hub.MODELS_DIR, hub.MARKERS = real_dir, real_markers
        del config.MODELS["zip_test"], config.MODELS["zip_bad"]
        hub._local.pop("zip_test", None)

failed = [r for r in results if not r[1]]
print(f"{len(results) - len(failed)}/{len(results)} checks passed")
sys.exit(1 if failed else 0)
