"""HEIC/HEIF photos (what phones take) as JPEG. The browser cannot read them; Windows can, with its own HEIF decoder
(the "HEIF Image Extensions" of the Microsoft Store, there on most Windows 11 computers), so no package is needed.

The picture is decoded by PowerShell through WPF (WIC), turned upright by its orientation tag, and written again as a
JPEG without the camera's notes (place, time, device). Runs in a child process with a time limit, on temporary files.
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from pathlib import Path

import fullspeed

MAX_SECONDS = 60

# The ISO base media "ftyp" brands of HEIC/HEIF stills (AVIF is read by the browser itself).
BRANDS = {b"heic", b"heix", b"heim", b"heis", b"hevc", b"hevx", b"mif1", b"msf1"}

# Constant text: the file paths come in through the environment, never into the script.
_SCRIPT = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore
$s = [IO.File]::OpenRead($env:CCC_HEIC_IN)
try {
    $f = [Windows.Media.Imaging.BitmapDecoder]::Create($s, [Windows.Media.Imaging.BitmapCreateOptions]::None,
        [Windows.Media.Imaging.BitmapCacheOption]::OnLoad).Frames[0]
} finally { $s.Close() }
$o = 1
try { $q = $f.Metadata.GetQuery('System.Photo.Orientation'); if ($q) { $o = [int]$q } } catch { }
# the turn, then the mirror, that make it upright (EXIF orientation 1-8)
$turn = @{ 3 = 180; 5 = 90; 6 = 90; 7 = 270; 8 = 270 }[$o]
$t = New-Object Windows.Media.TransformGroup
if ($turn) { $t.Children.Add((New-Object Windows.Media.RotateTransform $turn)) }
if ($o -in 2, 5, 7) { $t.Children.Add((New-Object Windows.Media.ScaleTransform -1, 1)) }
if ($o -eq 4) { $t.Children.Add((New-Object Windows.Media.ScaleTransform 1, -1)) }
$up = New-Object Windows.Media.Imaging.TransformedBitmap $f, $t
# (a new frame of pixels only: the camera's notes stay behind)
$px = New-Object Windows.Media.Imaging.FormatConvertedBitmap $up, ([Windows.Media.PixelFormats]::Bgr24), $null, 0
$e = New-Object Windows.Media.Imaging.JpegBitmapEncoder
$e.QualityLevel = 95
$e.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($px))
$out = [IO.File]::Create($env:CCC_HEIC_OUT)
try { $e.Save($out) } finally { $out.Close() }
"""


class NotHeic(ValueError):
    pass


class CannotRead(RuntimeError):
    pass


def is_heic(data: bytes) -> bool:
    return len(data) >= 12 and data[4:8] == b"ftyp" and data[8:12] in BRANDS


def to_jpeg(data: bytes) -> bytes:
    """`data` (a picture Windows can read) as an upright JPEG. CannotRead with a plain reason when Windows cannot."""
    if sys.platform != "win32":
        raise CannotRead("HEIC photos are read with Windows' own decoder, and this is not Windows. Save the photo as JPEG first.")
    with tempfile.TemporaryDirectory(prefix="gluesday-heic-") as tmp:
        src, dst = Path(tmp, "in.heic"), Path(tmp, "out.jpg")
        src.write_bytes(data)
        env = {**os.environ, "CCC_HEIC_IN": str(src), "CCC_HEIC_OUT": str(dst)}
        with subprocess.Popen(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", _SCRIPT], env=env, stdout=subprocess.PIPE,
                              stderr=subprocess.PIPE, creationflags=subprocess.CREATE_NO_WINDOW) as p:
            fullspeed.full_speed(int(p._handle))  # (it has no window either: not slowed, as the helper)
            try:
                p.communicate(timeout=MAX_SECONDS)
            except subprocess.TimeoutExpired as e:
                p.kill()
                p.communicate()
                raise CannotRead("Reading the HEIC photo took too long.") from e
        if p.returncode or not dst.is_file() or dst.stat().st_size == 0:
            raise CannotRead("Windows could not read this HEIC photo. Install \"HEIF Image Extensions\" (and, if asked, "
                             "\"HEVC Video Extensions\") from the Microsoft Store, or save the photo as JPEG first.")
        return dst.read_bytes()
