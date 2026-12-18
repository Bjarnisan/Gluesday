"""Keeps other websites out of the local backend (requirement NFR-042).

The backend listens on 127.0.0.1, but any web page the user opens can still send requests to it. CORS only
stops such a page from READING the answer; it does not stop the request itself (a form post or a no-cors fetch
can still save, delete or start a GPU job). Two checks on every request close that:

- Host: must name this computer (localhost / 127.0.0.1 / ::1). A DNS-rebinding page reaches us under its own
  host name and is refused, so it can neither read nor write.
- Origin: browsers send it on every cross-site POST/PUT/DELETE (and on CORS reads). When present it must be
  the app itself (the backend's own address, the Vite dev server or the preview server). Requests without an
  Origin (same-origin GETs, scripts, tests) pass.

The log endpoints (applog.py) apply the same rules plus a JSON-only rule of their own.
"""
from __future__ import annotations

from typing import Iterable

from starlette.requests import Request
from starlette.responses import JSONResponse

LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})


def hostname(host: str) -> str:
    """'localhost:5173' -> 'localhost', '[::1]:8765' -> '::1'."""
    host = host.strip().lower()
    if host.startswith("["):
        return host[1:host.find("]")] if "]" in host else host[1:]
    return host.rsplit(":", 1)[0] if host.count(":") == 1 else host


def norm_origin(origin: str) -> str:
    return origin.strip().rstrip("/").lower()


def install(app, allowed_origins: Iterable[str]) -> None:
    """Adds the check as the outermost HTTP middleware of a FastAPI/Starlette app."""
    origins = frozenset(norm_origin(o) for o in allowed_origins if o and o.strip())
    hosts = LOCAL_HOSTS | {hostname(o.split("://", 1)[-1]) for o in origins}

    @app.middleware("http")
    async def only_this_app(request: Request, call_next):
        host = request.headers.get("host")
        if host is not None and hostname(host) not in hosts:
            return JSONResponse({"detail": "requests must come from this computer"}, status_code=403)
        origin = request.headers.get("origin")
        if origin is not None and norm_origin(origin) not in origins:
            return JSONResponse({"detail": "origin not allowed"}, status_code=403)
        return await call_next(request)
