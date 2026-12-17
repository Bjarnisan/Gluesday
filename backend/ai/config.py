"""Paths, environment and the model registry shared by the server and download_models.py.

IMPORTANT: import this module before anything that imports huggingface_hub / transformers / diffusers,
because it pins HF_HOME to backend/models (the Hugging Face cache lives inside the repo, git-ignored).
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent
MODELS_DIR = BACKEND_DIR / "models"
PROJECTS_DIR = Path(os.environ.get("CCC_PROJECTS_DIR", REPO_DIR / "projects"))
REFERENCES_DIR = REPO_DIR / "references"
DIST_DIR = REPO_DIR / "app" / "dist"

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


# All repos are the publishers' official repos. Revisions pinned to the commits verified on 2026-12-17.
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
    "sam3": ModelSpec(
        key="sam3",
        repo="facebook/sam3",
        revision="main",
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
        allow=("model_index.json", "scheduler/*", "text_encoder/*", "tokenizer/*", "transformer/*", "vae/*"),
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

HOST = os.environ.get("CCC_HOST", "127.0.0.1")
PORT = int(os.environ.get("CCC_PORT", "8765"))
