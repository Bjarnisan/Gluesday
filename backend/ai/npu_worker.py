"""Stable Diffusion 1.5 on a Snapdragon NPU, in a Python process of its own (ai/npu_words.py starts and ends it).

Its own process because its onnxruntime (the Windows ML build, which can take the NPU part Windows installs) would clash
with the program's own. It needs only numpy and that onnxruntime. One JSON line in, one out:
  first   {"models": folder, "part": the QNN provider library}      -> {"ready": true, "load_s": ...} or {"error": ...}
  then    {"tokens": [77 ids], "neg": [77 ids], "seed", "steps", "cfg"} -> {"image": base64 RGB 512x512, "s": ...} or {"error": ...}
The files are Qualcomm's precompiled w8a16 package (text encoder, UNet, VAE decoder), checked by ai/npu_words.py first.
"""
from __future__ import annotations

import base64
import json
import sys
import time

import numpy as np


def _say(**kw) -> None:
    sys.stdout.write(json.dumps(kw) + "\n")
    sys.stdout.flush()


class Sd15:
    def __init__(self, models: str, part: str) -> None:
        import onnxruntime as ort

        ort.register_execution_provider_library("QNN", part)
        npu = [d for d in ort.get_ep_devices() if d.ep_name == "QNN" and "NPU" in str(d.device.type)]
        if not npu:
            raise RuntimeError("the NPU part loaded, but it found no NPU")
        meta = json.load(open(f"{models}/metadata.json", encoding="utf-8"))
        self.qp = {f["filename"].split("/")[0]: f for f in meta["model_files"]}

        def session(name: str):
            so = ort.SessionOptions()
            so.log_severity_level = 3
            so.add_provider_for_devices(npu[:1], {"htp_performance_mode": "burst"})
            so.add_session_config_entry("session.disable_cpu_ep_fallback", "1")  # wholly on the NPU, or not at all
            return ort.InferenceSession(f"{models}/{name}_onnx/{name}.onnx", so)

        self.te, self.unet, self.vae = session("text_encoder"), session("unet"), session("vae")
        # DDIM over SD 1.5's noise schedule (scaled linear betas, 1000 steps)
        self.ac = np.cumprod(1 - np.linspace(0.00085 ** 0.5, 0.012 ** 0.5, 1000) ** 2)

    def _p(self, part: str, io: str, name: str) -> tuple[float, float]:
        p = next(x for x in self.qp[part][io] if x["name"] == name).get("quantization_parameters", {})
        return p.get("scale", 1.0), p.get("zero_point", 0)

    def _q(self, x: np.ndarray, part: str, name: str) -> np.ndarray:
        s, z = self._p(part, "inputs", name)
        return np.clip(np.round(x / s + z), 0, 65535).astype(np.uint16)

    def _dq(self, x: np.ndarray, part: str, name: str) -> np.ndarray:
        s, z = self._p(part, "outputs", name)
        return (x.astype(np.float32) - z) * s

    def embed(self, tokens: list[int]) -> np.ndarray:
        e = self.te.run(None, {"tokens": np.array([tokens], np.int32)})[0]
        return self._q(self._dq(e, "text_encoder_onnx", "text_embedding"), "unet_onnx", "text_emb")

    def eps(self, lat: np.ndarray, t: int, emb: np.ndarray) -> np.ndarray:
        r = self.unet.run(None, {"latent": self._q(lat.transpose(0, 2, 3, 1), "unet_onnx", "latent"),
                                 "timestep": self._q(np.array([[t]], np.float32), "unet_onnx", "timestep"), "text_emb": emb})[0]
        return self._dq(r, "unet_onnx", "output_latent").transpose(0, 3, 1, 2)

    def picture(self, tokens: list[int], neg: list[int], seed: int, steps: int = 20, cfg: float = 7.5) -> np.ndarray:
        emb, un = self.embed(tokens), self.embed(neg)
        lat = np.random.default_rng(seed).standard_normal((1, 4, 64, 64)).astype(np.float32)
        ts = list(range(951, 0, -1000 // steps))[:steps]  # DDIM "leading" spacing, +1: the top fits the timestep's range
        for i, t in enumerate(ts):
            e = self.eps(lat, t, emb)
            if cfg != 1:
                u = self.eps(lat, t, un)
                e = u + cfg * (e - u)
            a, ap = self.ac[t], (self.ac[ts[i + 1]] if i + 1 < len(ts) else 1.0)
            x0 = (lat - np.sqrt(1 - a) * e) / np.sqrt(a)
            lat = np.sqrt(ap) * x0 + np.sqrt(1 - ap) * e
        r = self.vae.run(None, {"latent": self._q(lat.transpose(0, 2, 3, 1), "vae_onnx", "latent")})[0]
        return np.clip(self._dq(r, "vae_onnx", "image")[0] * 255, 0, 255).round().astype(np.uint8)


def main() -> None:
    first = json.loads(sys.stdin.readline() or "{}")
    t0 = time.time()
    try:
        sd = Sd15(first["models"], first["part"])
    except Exception as e:  # noqa: BLE001
        _say(error=f"{type(e).__name__}: {e}"[:600])
        return
    _say(ready=True, load_s=round(time.time() - t0, 2))
    for line in sys.stdin:
        try:
            ask = json.loads(line)
            t1 = time.time()
            pic = sd.picture(ask["tokens"], ask["neg"], int(ask["seed"]), int(ask.get("steps", 20)), float(ask.get("cfg", 7.5)))
            _say(image=base64.b64encode(pic.tobytes()).decode("ascii"), shape=list(pic.shape), s=round(time.time() - t1, 3))
        except Exception as e:  # noqa: BLE001
            _say(error=f"{type(e).__name__}: {e}"[:600])


if __name__ == "__main__":
    main()
