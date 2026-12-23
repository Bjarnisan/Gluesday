"""Keeps other websites out of the local backend (requirement NFR-042).

The backend listens on 127.0.0.1, but any web page the user opens can still send requests to it. CORS only
stops such a page from READING the answer; it does not stop the request itself (a form post or a no-cors fetch
can still save, delete or start a GPU job). Three checks on every request close that:

- Host: must be there, once, and name this computer (localhost / 127.0.0.1 / ::1). A DNS-rebinding page reaches us under its own
  host name and is refused, so it can neither read nor write.
- Origin: browsers send it on every cross-site POST/PUT/DELETE (and on CORS reads). When present it must be
  the app itself. Requests without an Origin (same-origin GETs, scripts, tests) pass. The Vite dev server is not
  on the list: its proxy speaks for its own page and for no other (app/vite.config.ts).
- Sec-Fetch-Site: browsers say on every request whether it was started by our own page or by the user ("none":
  a bookmark, a typed address). A request started by another page is refused, except a plain link that opens the
  start page in a tab of its own.

It also limits how much a request may send (LIMIT_DEFAULT, or per path) and puts the security headers on every
answer: the Content-Security-Policy below says what the app's pages may load, which is only what the backend serves
itself plus pictures, films and workers the app makes in memory. A page that needs more has to be added there.

The log endpoints (applog.py) apply the same rules plus a JSON-only rule of their own.
"""
from __future__ import annotations

import re
from typing import Iterable, Mapping

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse

LOCAL_HOSTS = frozenset({"localhost", "127.0.0.1", "::1"})
LIMIT_DEFAULT = 1024 ** 2

CSP = "; ".join((
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob: data:",
    "font-src 'self' data:",
    "connect-src 'self' blob: data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
))
SECURITY_HEADERS = {
    "Content-Security-Policy": CSP,
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "same-origin",  # (not "no-referrer": some of our own requests would then carry Origin: null)
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
}


# a name and, at most, a port: nothing before, between or after them
_HOST = re.compile(r"(?:\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9.-]+)(?::\d{1,5})?", re.ASCII)


class _TooLarge(Exception):
    pass


def hostname(host: str) -> str:
    """'localhost:5173' -> 'localhost', '[::1]:8765' -> '::1'."""
    host = host.strip().lower()
    if host.startswith("["):
        return host[1:host.find("]")] if "]" in host else host[1:]
    return host.rsplit(":", 1)[0] if host.count(":") == 1 else host


def norm_origin(origin: str) -> str:
    return origin.strip().rstrip("/").lower()


def _opens_start_page(scope, headers: Headers) -> bool:
    """A link in any page that opens the app in a tab (not in a frame, not a form post)."""
    return (scope["method"] == "GET" and scope["path"] == "/"
            and headers.get("sec-fetch-mode") == "navigate" and headers.get("sec-fetch-dest") == "document")


class Guard:
    """The outermost ASGI layer: checks, body limit, headers."""

    def __init__(self, app, origins: frozenset[str], hosts: frozenset[str], limits: Mapping[str, int]):
        self.app, self.origins, self.hosts = app, origins, hosts
        self.limits = sorted(limits.items(), key=lambda kv: -len(kv[0]))  # the longest path first

    def refusal(self, scope, headers: Headers) -> str | None:
        host = headers.getlist("host")
        if len(host) != 1 or not _HOST.fullmatch(host[0]) or hostname(host[0]) not in self.hosts:
            return "requests must come from this computer"
        origin = headers.get("origin")
        if origin is not None and norm_origin(origin) not in self.origins:
            return "origin not allowed"
        site = headers.get("sec-fetch-site")
        if site is not None and site not in ("same-origin", "none") and not _opens_start_page(scope, headers):
            return "requests must come from the app"
        return None

    def limit_for(self, path: str) -> int:
        return next((n for p, n in self.limits if path == p or (p.endswith("/") and path.startswith(p))), LIMIT_DEFAULT)

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                h = MutableHeaders(scope=message)
                for k, v in SECURITY_HEADERS.items():
                    h[k] = v
            await send(message)

        headers = Headers(scope=scope)
        why = self.refusal(scope, headers)
        if why:
            return await JSONResponse({"detail": why}, status_code=403)(scope, receive, send_with_headers)

        limit = self.limit_for(scope["path"])
        too_large = JSONResponse({"detail": f"too large (at most {limit // 1024 ** 2} MB)"}, status_code=413)
        length = headers.get("content-length", "")
        if length.isdigit() and int(length) > limit:
            return await too_large(scope, receive, send_with_headers)

        got, over, started = 0, False, False

        async def counted_receive():  # (a chunked body has no length to check above)
            nonlocal got, over
            message = await receive()
            if message["type"] == "http.request":
                got += len(message.get("body", b""))
                if got > limit:
                    over = True
                    raise _TooLarge
            return message

        async def guarded_send(message):
            nonlocal started
            if over and not started:
                return  # whatever the route made of the cut-off body; the 413 below is the answer
            started = True
            await send_with_headers(message)

        try:
            await self.app(scope, counted_receive, guarded_send)
        except _TooLarge:
            pass
        if over and not started:
            await too_large(scope, receive, send_with_headers)


def install(app, allowed_origins: Iterable[str], limits: Mapping[str, int] | None = None) -> None:
    """Adds the guard as the outermost layer of a FastAPI/Starlette app. `limits`: path -> most bytes a request may
    send there (a path that ends in "/" stands for everything below it)."""
    origins = frozenset(norm_origin(o) for o in allowed_origins if o and o.strip())
    hosts = LOCAL_HOSTS | {hostname(o.split("://", 1)[-1]) for o in origins}
    app.add_middleware(Guard, origins=origins, hosts=hosts, limits=limits or {})
