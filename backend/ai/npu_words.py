"""Pictures from words on a Snapdragon NPU, for a computer without a CUDA GPU (ai/generate.py uses it when neither FLUX
nor SDXL can run). For the owner's computer only, until the licence of Qualcomm's NPU libraries has been read: off unless
the git-ignored backend/models/npu-words.json holds {"on": true, "models": <model folder>, "python": <python.exe>}.
The python is an environment with onnxruntime-windowsml; the model runs there, in a process of its own (ai/npu_worker.py),
because that onnxruntime would clash with the program's. Nothing is fetched; the NPU part is the QNN execution provider
Windows installs, found by asking Windows. Files are checked against FILES before loading. The process starts at the first
wish and ends after IDLE_S without one. Stable Diffusion 1.5: CreativeML OpenRAIL-M.
"""
from __future__ import annotations

import base64
import hashlib
import json
import logging
import os
import subprocess
import sys
import threading
import time
from pathlib import Path

from . import hub
from .config import MODELS_DIR

log = logging.getLogger("ccc.npu_words")

SWITCH = Path(os.environ.get("CCC_NPU_WORDS", MODELS_DIR / "npu-words.json"))
IDLE_S = float(os.environ.get("CCC_NPU_IDLE_S", "300"))
# Longest wait for the process: to be ready after it is started, and for one picture. Then it is ended.
START_S = 60.0
PICTURE_S = 60.0
TITLE = "Stable Diffusion 1.5 on the NPU"
SMALL = ("Made by the small, quick picture model on this computer's NPU: it follows your words less well than the big "
         "one, and its pictures are 512 pixels. Try another seed for another picture.")
NEGATIVE = "blurry, low quality, deformed"
WORKER = Path(__file__).resolve().parent / "npu_worker.py"
# Qualcomm AI Hub, stable_diffusion_v1_5 precompiled_qnn_onnx w8a16 for the Snapdragon X2 Elite (QAIRT 2.51), and the
# CLIP ViT-L/14 tokenizer (vocab and merges) it reads.
FILES = {
    "metadata.json": "8559842f20f9d9d49891d0d8911c4dd154f55e164f6b2c6c0074be377fdedf58",
    "text_encoder_onnx/text_encoder.onnx": "a0862ccef7fe4e81c0d4d921d92d31bdbea597ed2f4c752b666573b63f4e1ffc",
    "text_encoder_onnx/text_encoder.bin": "2744d2f5f23922bee373444d359a7cb8831f0fb06e466927bca933ae563e0678",
    "unet_onnx/unet.onnx": "e613bc96e212354e5b3dec8e48eab832d1d4fe00796fb34e6fea998f01a495ac",
    "unet_onnx/unet.bin": "effe3d3387eb0e1221edaf790df584925e8a604cc79d27b34ad17dd04f5acd66",
    "vae_onnx/vae.onnx": "4649d2beb5bdafde20fe41a47080155bcdeb7399861d444cf9653c8ce83705a0",
    "vae_onnx/vae.bin": "c2093c6d096ca9c77940aa02594a46e31c7f99f7fe634febd5e322ddd08d0f46",
    "tokenizer/vocab.json": "3f0c4f7d2086b61b38487075278ea9ed04edb53a03cbb045b86c27190fa8fb69",
    "tokenizer/merges.txt": "9fd691f7c8039210e0fced15865466c65820d09b63988b0174bfe25de299051a",
}
# The Windows packages that hold the QNN execution provider (the newest family first)
PART_FAMILIES = ("MicrosoftCorporationII.WinML.Qualcomm.QNN.EP.2", "MicrosoftCorporationII.WinML.Qualcomm.QNN.EP.1.8")
PART_DLL = Path("ExecutionProvider") / "onnxruntime_providers_qnn.dll"


def settings() -> dict | None:
    """The switch, if it is on: {"models": Path, "python": Path}. None when the file is not there or says off."""
    try:
        s = json.loads(SWITCH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(s, dict) or s.get("on") is not True or not s.get("models") or not s.get("python"):
        return None
    return {"models": Path(s["models"]), "python": Path(s["python"])}


def available() -> bool:
    """On, on Windows, and its files are where the settings say (cheap: nothing is read or checked yet)."""
    s = settings()
    return (s is not None and sys.platform == "win32" and s["python"].is_file()
            and all((s["models"] / rel).is_file() for rel in FILES))


def _ask_windows() -> list[str]:
    """The install folders of the QNN part's packages Windows has, in PART_FAMILIES order."""
    names = ",".join(f"'{n}'" for n in PART_FAMILIES)
    ps = (f"foreach ($n in @({names})) {{ Get-AppxPackage -Name $n | Sort-Object {{ [version]$_.Version }} -Descending | "
          "Select-Object -First 1 -ExpandProperty InstallLocation }")
    r = subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", ps], capture_output=True, text=True,
                       timeout=30, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return [line.strip() for line in r.stdout.splitlines() if line.strip()]


def find_part() -> Path:
    try:
        folders = _ask_windows()
    except Exception as e:  # noqa: BLE001
        raise hub.Unavailable("Windows could not be asked for its NPU part.") from e
    for f in folders:
        p = Path(f) / PART_DLL
        if p.is_file():
            return p
    raise hub.Unavailable("The NPU part from Windows is not on this computer, so pictures cannot be made here.")


_checked: dict[tuple, bool] = {}


def check_files(models: Path) -> None:
    """Each file against its SHA-256; once per file as long as it does not change."""
    for rel, want in FILES.items():
        p = models / rel
        try:
            st = p.stat()
        except OSError as e:
            raise hub.Unavailable(f"A file of the NPU picture model is missing: {rel}.") from e
        key = (str(p), st.st_size, st.st_mtime_ns)
        if _checked.get(key):
            continue
        h = hashlib.sha256()
        with open(p, "rb") as fh:
            for block in iter(lambda: fh.read(1 << 22), b""):
                h.update(block)
        if h.hexdigest() != want:
            raise hub.Unavailable(f"A file of the NPU picture model is not the one expected ({rel}), so it is not used.")
        _checked[key] = True


class _Npu:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.proc: subprocess.Popen | None = None
        self.tok = None
        self.used = 0.0
        self.load_s: float | None = None
        self._watch: threading.Thread | None = None

    @property
    def loaded(self) -> bool:
        return self.proc is not None and self.proc.poll() is None

    def _tokens(self, models: Path, text: str) -> list[int]:
        if self.tok is None:
            from transformers import CLIPTokenizer

            self.tok = CLIPTokenizer(str(models / "tokenizer/vocab.json"), str(models / "tokenizer/merges.txt"))
        return list(self.tok(text, padding="max_length", max_length=77, truncation=True).input_ids)

    def _talk(self, ask: dict, limit: float) -> dict:
        """One question and its answer; a process that does not answer within `limit` seconds is ended."""
        p = self.proc
        assert p and p.stdin and p.stdout
        p.stdin.write(json.dumps(ask) + "\n")
        p.stdin.flush()
        got: list[str] = []
        reader = threading.Thread(target=lambda: got.append(p.stdout.readline()), name="npu-answer", daemon=True)
        reader.start()
        reader.join(limit)
        if reader.is_alive():
            p.kill()
            raise TimeoutError(f"the NPU process did not answer within {limit:.0f} s")
        if not got or not got[0]:
            raise RuntimeError("the NPU process ended")
        return json.loads(got[0])

    def _start(self, s: dict) -> None:
        check_files(s["models"])
        part = find_part()
        t0 = time.time()
        self.proc = subprocess.Popen([str(s["python"]), "-I", str(WORKER)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                     stderr=subprocess.DEVNULL, text=True, encoding="utf-8",
                                     creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        try:
            r = self._talk({"models": str(s["models"]), "part": str(part)}, START_S)
        except Exception as e:  # noqa: BLE001
            log.warning("NPU picture model: %s", e)
            self._stop()
            raise hub.Unavailable("The NPU picture model could not be started.") from e
        if not r.get("ready"):
            self._stop()
            log.warning("NPU picture model: %s", r.get("error"))
            raise hub.Unavailable("The NPU picture model did not load on this computer, so pictures cannot be made here.")
        self.load_s = round(time.time() - t0, 2)
        log.info("NPU picture model ready in %.1f s", self.load_s)
        if self._watch is None or not self._watch.is_alive():
            self._watch = threading.Thread(target=self._let_go_when_idle, name="npu-idle", daemon=True)
            self._watch.start()

    def _stop(self) -> None:
        p, self.proc = self.proc, None
        if p is None:
            return
        try:
            if p.stdin:
                p.stdin.close()
            p.wait(timeout=10)
        except Exception:  # noqa: BLE001
            p.kill()

    def _let_go_when_idle(self) -> None:
        while True:
            time.sleep(min(1.0, max(0.05, IDLE_S / 4)))
            with self.lock:
                if self.proc is None:
                    return
                if time.time() - self.used >= IDLE_S:
                    log.info("NPU picture model let go after %.0f s without a wish", IDLE_S)
                    self._stop()
                    return

    def picture(self, prompt: str, seed: int):
        s = settings()
        if s is None:
            raise hub.Unavailable("Pictures from words are not switched on for the NPU.")
        with self.lock:
            self.used = time.time()
            if not self.loaded:
                self.proc = None
                self._start(s)
            try:
                r = self._talk({"tokens": self._tokens(s["models"], prompt), "neg": self._tokens(s["models"], NEGATIVE),
                                "seed": int(seed), "steps": 20, "cfg": 7.5}, PICTURE_S)
            except (OSError, RuntimeError, ValueError) as e:  # (a TimeoutError is an OSError)
                log.warning("NPU picture model: %s", e)
                self._stop()
                raise hub.Unavailable("The NPU picture model stopped while making the picture.") from e
            self.used = time.time()
        if "image" not in r:
            log.warning("NPU picture model: %s", r.get("error"))
            raise hub.Unavailable("The NPU picture model could not make this picture.")
        import numpy as np
        from PIL import Image

        a = np.frombuffer(base64.b64decode(r["image"]), np.uint8).reshape(r.get("shape", [512, 512, 3]))
        return Image.fromarray(a, "RGB")

    def let_go(self) -> None:
        with self.lock:
            self._stop()


npu = _Npu()


def fit(pic, width: int, height: int):
    """The square picture cut to the asked shape, around its middle."""
    W, H = pic.size
    if width * H > height * W:  # wider than square
        h = max(1, round(W * height / width))
        return pic.crop((0, (H - h) // 2, W, (H - h) // 2 + h))
    w = max(1, round(H * width / height))
    return pic.crop(((W - w) // 2, 0, (W - w) // 2 + w, H))
