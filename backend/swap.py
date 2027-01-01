"""A finished file takes the place of another, also when something holds that one for a moment.

Windows refuses the move ("Access is denied") while a virus scanner or the search index reads the file, which is over in a
fraction of a second. So it is tried again, for about 1.5 s in all; then the refusal goes on to the caller as before.
"""
from __future__ import annotations

import os
import time

WAITS_S = (0.05, 0.1, 0.2, 0.4, 0.8)


def swap_in(tmp: str | os.PathLike, dest: str | os.PathLike) -> None:
    for wait in WAITS_S:
        try:
            os.replace(tmp, dest)
            return
        except PermissionError:
            time.sleep(wait)
    os.replace(tmp, dest)
