"""The event loop of the helper: Python's usual one, without its habit of going deaf on Windows.

There, a caller that hangs up before it was accepted (a browser that gives up does that) counts as a fault of the port itself:
the loop writes "Accept failed on a socket" (WinError 64), closes the port for good and runs on, answering nobody. Here it costs
that one call. The other loop Python has (SelectorEventLoop) is no way out: it stops for good above some 500 open connections.
"""
from __future__ import annotations

import asyncio
import sys

# what Windows says when it is the caller that has gone: name deleted, connection aborted (twice), reset, not connected
CALLER_GONE = {64, 1236, 10053, 10054, 10057}

if sys.platform == "win32":
    class _Proactor(asyncio.IocpProactor):
        def accept(self, listener):
            out = self._loop.create_future()
            now = None  # the one accept that Windows has at the moment

            def ask() -> None:
                nonlocal now
                now = super(_Proactor, self).accept(listener)
                now.add_done_callback(done)

            def done(f) -> None:
                if f.cancelled():
                    out.cancel()
                    return
                fault = f.exception()
                if out.done():  # (the server is stopping)
                    if fault is None:
                        f.result()[0].close()
                elif fault is None:
                    out.set_result(f.result())
                elif getattr(fault, "winerror", None) in CALLER_GONE and listener.fileno() != -1:
                    try:
                        ask()
                    except OSError as e:
                        out.set_exception(e)
                else:
                    out.set_exception(fault)

            ask()
            out.add_done_callback(lambda o: now.cancel() if o.cancelled() else None)
            return out

    def new_loop() -> asyncio.AbstractEventLoop:
        return asyncio.ProactorEventLoop(_Proactor())
else:
    def new_loop() -> asyncio.AbstractEventLoop:
        return asyncio.new_event_loop()
