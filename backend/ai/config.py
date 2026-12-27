"""Paths, environment and the model registry shared by the server and download_models.py.

IMPORTANT: import this module before anything that imports huggingface_hub / transformers / diffusers,
because it pins HF_HOME to backend/models (the Hugging Face cache lives inside the repo, git-ignored).
"""
from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent
MODELS_DIR = BACKEND_DIR / "models"
PROJECTS_DIR = Path(os.environ.get("CCC_PROJECTS_DIR", REPO_DIR / "projects"))
REFERENCES_DIR = REPO_DIR / "references"


def _dist(want: str, default: Path) -> tuple[Path, str]:
    """The built app to serve. Another folder (the test build) only from the environment, and only one that is a built app:
    everything in it can be read by any page of the app."""
    if not want:
        return default, ""
    p = Path(want).resolve()
    if (p / "index.html").is_file() and (p / "assets").is_dir():
        return p, ""
    return default, "CCC_DIST_DIR is ignored: that folder is not a built app (it needs index.html and assets)."


DIST_DIR, DIST_WARNING = _dist(os.environ.get("CCC_DIST_DIR", ""), REPO_DIR / "app" / "dist")

os.environ["HF_HOME"] = str(MODELS_DIR)
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")

# Runtime is offline by default (the app must not touch the network at runtime). Models are fetched up front
# by `python backend/download_models.py` (start.ps1 does that automatically). Set CCC_ALLOW_DOWNLOAD=1 to let
# the server download a missing model lazily on first use instead.
ALLOW_DOWNLOAD = os.environ.get("CCC_ALLOW_DOWNLOAD", "0") == "1"


@dataclass(frozen=True)
class ModelSpec:
    key: str                 # internal id
    repo: str                # official Hugging Face repo
    revision: str            # pinned commit (reproducible; required for trust_remote_code repos)
    allow: tuple[str, ...]   # files needed (allow_patterns for snapshot_download)
    licence: str
    size_gb: float           # approximate download size
    gated: bool = False
    purpose: str = ""
    extra: dict = field(default_factory=dict)
    # Not on Hugging Face: a zip at this address, checked against sha256, of which only `allow` is unpacked
    url: str = ""
    sha256: str = ""


# All repos are the publishers' official repos. Revisions pinned to the commits verified on 2026-12-17 (sam3: 12-22).
# Weights are fetched and loaded as .safetensors only (plain numbers; other weight formats can carry code).
MODELS: dict[str, ModelSpec] = {
    "sam2": ModelSpec(
        key="sam2",
        repo="facebook/sam2.1-hiera-large",
        revision="665f8e2ad61cf5f53d65644ff27c8ee525124610",
        allow=("config.json", "model.safetensors", "preprocessor_config.json", "processor_config.json"),
        licence="Apache-2.0",
        size_gb=0.9,
        purpose="interactive segmentation (points / box)",
    ),
    # The small ones are used where there is no CUDA graphics card (hub.wanted): about 6x and 3x faster on a processor.
    "sam2_tiny": ModelSpec(
        key="sam2_tiny",
        repo="facebook/sam2.1-hiera-tiny",
        revision="de431c4043854a71d8101e17995dfe596bf101a5",
        allow=("config.json", "model.safetensors", "preprocessor_config.json", "processor_config.json"),
        licence="Apache-2.0",
        size_gb=0.16,
        purpose="interactive segmentation on the processor (SAM 2.1 tiny)",
    ),
    # Qualcomm's prepared 8-bit SAM 2.1 tiny (built from Meta's weights): its picture part opens a photo in ~0.4 s on a
    # processor (0.05 s on a Snapdragon NPU) instead of ~2.5 s; SAM 2.1 tiny's own picture part follows in the background
    # and its click part answers every click (segment.py). An ONNX graph runs no Python. Only with onnxruntime installed.
    "sam2_q8": ModelSpec(
        key="sam2_q8",
        repo="qualcomm/sam2-onnx-w8a8 (Qualcomm AI Hub)",
        revision="v0.70.0",
        allow=("metadata.json", "encoder_onnx/encoder.onnx", "encoder_onnx/encoder.data"),
        licence="Apache-2.0",
        size_gb=0.094,
        purpose="opening a photo quickly on the processor or NPU (SAM 2.1 tiny picture part, 8-bit)",
        url="https://qaihub-public-assets.s3.us-west-2.amazonaws.com/qai-hub-models/models/sam2/releases/v0.70.0/sam2-onnx-w8a8.zip",
        sha256="fdd7c30e93fdff84327a4d3ee121aa951569fe5ee9f8c08b0939cd47716e56a4",
    ),
    "sam3": ModelSpec(
        key="sam3",
        repo="facebook/sam3",
        revision="3c879f39826c281e95690f02c7821c4de09afae7",
        allow=("*.json", "merges.txt", "vocab.json", "model.safetensors"),
        licence="SAM License (Meta)",
        size_gb=3.5,
        gated=True,
        purpose="segmentation with text prompts (gated: needs an approved HF account + token)",
    ),
    "gdino": ModelSpec(
        key="gdino",
        repo="IDEA-Research/grounding-dino-base",
        revision="12bdfa3120f3e7ec7b434d90674b3396eccf88eb",
        allow=("*.json", "model.safetensors", "vocab.txt"),
        licence="Apache-2.0",
        size_gb=0.93,
        purpose="open-vocabulary detection: text prompt -> boxes -> SAM 2.1",
    ),
    "birefnet": ModelSpec(
        key="birefnet",
        repo="ZhengPeng7/BiRefNet",
        # trust_remote_code -> MUST stay pinned to a reviewed commit of the official repo.
        revision="e2bf8e4460fc8fa32bba5ea4d94b3233d367b0e4",
        allow=("*.py", "config.json", "model.safetensors"),
        licence="MIT",
        size_gb=0.45,
        purpose="automatic subject matting / background removal",
    ),
    "birefnet_lite": ModelSpec(
        key="birefnet_lite",
        repo="ZhengPeng7/BiRefNet_lite",
        # trust_remote_code -> MUST stay pinned to a reviewed commit of the official repo (the code is BiRefNet's with
        # the smaller swin_v1_t backbone; handler.py is not loaded).
        revision="2ae66b9b0d60c56f52edeb37328a1fa5e425bfcc",
        allow=("*.py", "config.json", "model.safetensors"),
        licence="MIT",
        size_gb=0.18,
        purpose="automatic subject matting on the processor (BiRefNet lite)",
    ),
    # Where FLUX cannot run (no CUDA graphics card): what was behind the pieces of a photo, painted on the processor (fill.py).
    # The ONNX export of the original big-lama weights (advimman/lama, Apache-2.0); fixed 512 x 512. Only with onnxruntime.
    "lama": ModelSpec(
        key="lama",
        repo="Carve/LaMa-ONNX",
        revision="c3c0c9e468934d62e79c329e35d82dd09ff8c444",
        allow=("lama_fp32.onnx",),
        licence="Apache-2.0",
        size_gb=0.21,
        purpose="filling in behind the pieces of a photo on the processor (Big-LaMa)",
        sha256="1faef5301d78db7dda502fe59966957ec4b79dd64e16f03ed96913c7a4eb68d6",
    ),
    # How near everything in a photo is: which piece of a card made from a photo is glued on top (depth.py). On every computer.
    "depth": ModelSpec(
        key="depth",
        repo="depth-anything/Depth-Anything-V2-Small-hf",
        revision="5426e4f0f36572d16453bbda7a8389317b1bef99",
        allow=("model.safetensors", "config.json", "preprocessor_config.json"),
        licence="Apache-2.0",
        size_gb=0.1,
        purpose="what is in front in a photo (Depth Anything V2 Small)",
        sha256="3152477ce0d8d6978d76b995120de97cb5b928701fd0f817769f59e249a16b70",
    ),
    "sdxl_base": ModelSpec(
        key="sdxl_base",
        repo="stabilityai/stable-diffusion-xl-base-1.0",
        revision="462165984030d82259a11f4367a4eed129e94a7b",
        allow=(
            "model_index.json", "scheduler/*", "tokenizer/*", "tokenizer_2/*",
            "text_encoder/config.json", "text_encoder/model.fp16.safetensors",
            "text_encoder_2/config.json", "text_encoder_2/model.fp16.safetensors",
            "unet/config.json",
            "vae/config.json", "vae/diffusion_pytorch_model.fp16.safetensors",
        ),
        licence="CreativeML Open RAIL++-M",
        size_gb=1.8,
        purpose="text encoders + VAE for the fast generator",
    ),
    "sdxl_lightning": ModelSpec(
        key="sdxl_lightning",
        repo="ByteDance/SDXL-Lightning",
        revision="c9a24f48e1c025556787b0c58dd67a091ece2e44",
        allow=("sdxl_lightning_4step_unet.safetensors",),
        licence="CreativeML Open RAIL++-M",
        size_gb=5.1,
        purpose="fast generator (4-step distilled SDXL UNet)",
    ),
    "flux2_klein": ModelSpec(
        key="flux2_klein",
        repo="black-forest-labs/FLUX.2-klein-4B",
        revision="e7b7dc27f91deacad38e78976d1f2b499d76a294",
        allow=("*.json", "text_encoder/*.safetensors", "tokenizer/*.txt", "tokenizer/*.jinja",
               "transformer/*.safetensors", "vae/*.safetensors"),
        licence="Apache-2.0",
        size_gb=16.0,
        purpose="quality generator (FLUX.2 [klein] 4B, 4-step distilled)",
    ),
}

# Which models each feature needs (for health + downloader).
FEATURES = {
    "segment": ("sam2", "gdino"),
    "matting": ("birefnet",),
    "generate": ("sdxl_base", "sdxl_lightning", "flux2_klein"),
}


def _host(want: str, allow: bool) -> tuple[str, str]:
    """(address to listen on, warning). The backend has no password, so it leaves this computer only when that was
    asked for twice: CCC_HOST and CCC_ALLOW_NETWORK=1."""
    want = want.strip() or "127.0.0.1"
    if want.lower() in ("localhost", "::1") or re.fullmatch(r"127(\.\d{1,3}){3}", want):
        return want, ""
    if not allow:
        return "127.0.0.1", (f"CCC_HOST={want} is ignored: other computers could then reach your projects and the AI "
                             "without a password. Listening on 127.0.0.1. If you really want it, also set "
                             "CCC_ALLOW_NETWORK=1.")
    return want, (f"Listening on {want}: OTHER COMPUTERS ON THE NETWORK CAN REACH THIS SERVER. There is no password: "
                  "they can read, change and delete your projects. Unset CCC_HOST to stop this.")


HOST, HOST_WARNING = _host(os.environ.get("CCC_HOST", ""), os.environ.get("CCC_ALLOW_NETWORK", "0") == "1")
PORT = int(os.environ.get("CCC_PORT", "8765"))

# What the app sends and the reference library holds. The first bytes decide, not the name: anything else is refused
# (Pillow knows many more formats, some of which hand the file to other programs).
FORMATS = ("JPEG", "PNG", "WEBP", "AVIF", "GIF", "BMP")
