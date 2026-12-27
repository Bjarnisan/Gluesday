"""The helper at full speed on Windows.

The helper has no window (start.ps1 starts it hidden), and Windows slows such processes to save power (power throttling, EcoQoS):
on a Snapdragon X2 Elite every AI step ran about 5 times slower in it than the same step in a window (filling in 8 s instead of 1.5 s,
finding the main subject 44 s instead of 11 s). This says to Windows that the process is not to be slowed. It is a property of the
process, so every thread and pool made in it is covered; a process it starts is not, and gets the same call (heic.py). It changes
only how fast the processor runs while there is work: an idle helper stays idle. Priority is another matter (server._step_back still
lets the page go first). CCC_FULL_SPEED=0 leaves Windows to decide as before.
"""
from __future__ import annotations

import os
import sys

_POWER_THROTTLING = 4  # ProcessPowerThrottling
_EXECUTION_SPEED = 0x1  # PROCESS_POWER_THROTTLING_EXECUTION_SPEED


def wanted() -> bool:
    return sys.platform == "win32" and os.environ.get("CCC_FULL_SPEED", "1") != "0"


def full_speed(handle: int | None = None) -> str:
    """This process (or the process of `handle`) is not to be slowed. -> what happened, for the log; never raises."""
    if not wanted():
        return "left to Windows (CCC_FULL_SPEED=0)" if sys.platform == "win32" else ""
    try:
        import ctypes
        from ctypes import wintypes

        class State(ctypes.Structure):
            _fields_ = [("Version", wintypes.ULONG), ("ControlMask", wintypes.ULONG), ("StateMask", wintypes.ULONG)]

        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.GetCurrentProcess.restype = wintypes.HANDLE
        k.SetProcessInformation.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
        k.SetProcessInformation.restype = wintypes.BOOL
        s = State(1, _EXECUTION_SPEED, 0)  # (we decide about execution speed, and it is: not slowed)
        if not k.SetProcessInformation(handle or k.GetCurrentProcess(), _POWER_THROTTLING, ctypes.byref(s), ctypes.sizeof(s)):
            return f"could not be set (Windows error {ctypes.get_last_error()})"
        return "full speed"
    except Exception as e:  # noqa: BLE001  (an older Windows: as before)
        return f"could not be set ({type(e).__name__}: {e})"


def throttled(handle: int | None = None) -> bool | None:
    """Whether Windows may slow this process (or `handle`'s): None where that cannot be asked."""
    if sys.platform != "win32":
        return None
    try:
        import ctypes
        from ctypes import wintypes

        class State(ctypes.Structure):
            _fields_ = [("Version", wintypes.ULONG), ("ControlMask", wintypes.ULONG), ("StateMask", wintypes.ULONG)]

        k = ctypes.WinDLL("kernel32", use_last_error=True)
        k.GetCurrentProcess.restype = wintypes.HANDLE
        k.GetProcessInformation.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
        k.GetProcessInformation.restype = wintypes.BOOL
        s = State(1, 0, 0)
        if not k.GetProcessInformation(handle or k.GetCurrentProcess(), _POWER_THROTTLING, ctypes.byref(s), ctypes.sizeof(s)):
            return None
        return not (s.ControlMask & _EXECUTION_SPEED) or bool(s.StateMask & _EXECUTION_SPEED)
    except Exception:  # noqa: BLE001
        return None
