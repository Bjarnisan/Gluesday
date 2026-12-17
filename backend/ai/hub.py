"""Hugging Face cache helpers: resolve a pinned model snapshot locally, optionally downloading it.

A model counts as downloaded when its snapshot exists AND the marker file written after a *complete*
snapshot_download exists (models/.complete/<key>@<revision>) - partial downloads are not mistaken for
complete ones.
"""
from __future__ import annotations

import logging
from pathlib import Path

from . import config  # noqa: F401  (sets HF_HOME before huggingface_hub is imported)
from .config import ALLOW_DOWNLOAD, MODELS, MODELS_DIR, ModelSpec

log = logging.getLogger("ccc.hub")

MARKERS = MODELS_DIR / ".complete"


class ModelMissing(RuntimeError):
    pass


class ModelGated(RuntimeError):
    pass


class Unavailable(RuntimeError):
    """A feature cannot run on this machine / install (no CUDA GPU, models missing...). HTTP 503."""


def _marker(spec: ModelSpec) -> Path:
    return MARKERS / f"{spec.key}@{spec.revision}"


def _snapshot(spec: ModelSpec, local_only: bool) -> Path:
    from huggingface_hub import snapshot_download

    p = snapshot_download(
        repo_id=spec.repo,
        revision=spec.revision,
        allow_patterns=list(spec.allow),
        local_files_only=local_only,
    )
    return Path(p)


_local: dict[str, Path] = {}


def local_path(key: str) -> Path | None:
    if key in _local:
        return _local[key]
    spec = MODELS[key]
    if not _marker(spec).exists():
        return None
    try:
        p = _snapshot(spec, local_only=True)
    except Exception:
        return None
    _local[key] = p
    return p


def is_downloaded(key: str) -> bool:
    return local_path(key) is not None


def download(key: str) -> Path:
    """Downloads (or completes) a model snapshot and writes the completion marker."""
    spec = MODELS[key]
    try:
        path = _snapshot(spec, local_only=False)
    except Exception as e:  # GatedRepoError etc.
        name = type(e).__name__
        if "Gated" in name or "401" in str(e) or "403" in str(e):
            raise ModelGated(f"{spec.repo} is gated on Hugging Face ({name}).") from e
        raise
    MARKERS.mkdir(parents=True, exist_ok=True)
    _marker(spec).write_text(spec.repo + "\n", encoding="utf-8")
    _local[key] = path
    return path


def model_path(key: str, allow_download: bool | None = None) -> Path:
    """Local snapshot dir of a registered model. Raises ModelMissing / ModelGated."""
    p = local_path(key)
    if p:
        return p
    spec = MODELS[key]
    if allow_download is None:
        allow_download = ALLOW_DOWNLOAD
    if not allow_download:
        raise ModelMissing(
            f"{spec.repo} is not downloaded yet. Run: backend\\.venv\\Scripts\\python.exe backend\\download_models.py"
        )
    log.info("downloading %s (%s GB)", spec.repo, spec.size_gb)
    return download(key)


def hf_token_present() -> bool:
    """True if a Hugging Face token is configured (never reads out / logs the value itself)."""
    try:
        from huggingface_hub import get_token

        return get_token() is not None
    except Exception:
        return False


def gated_access(key: str) -> tuple[bool, str]:
    """Whether a gated repo is usable: downloaded already, or the configured token has been granted access."""
    spec = MODELS[key]
    if is_downloaded(key):
        return True, "downloaded"
    if not hf_token_present():
        return False, "no Hugging Face token configured"
    try:
        from huggingface_hub import HfApi

        HfApi().auth_check(spec.repo)
        return True, "access granted (not downloaded yet)"
    except Exception as e:
        return False, f"access not granted ({type(e).__name__})"
