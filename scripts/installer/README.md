# The setup program, and making a release

`Gluesday-Setup-x64.exe` and `Gluesday-Setup-arm64.exe` install Gluesday for one user, without an administrator. Each carries
the built app, the helper, a Python and the packages that save and open cards. They are made with the C# compiler that
Windows has itself; nothing is downloaded while building.

| File | What it is |
|---|---|
| `build.ps1` | makes both setup files and `latest.json` |
| `parts.json` | which Python zips, and their SHA-256 |
| `Setup.cs`, `Launcher.cs`, `Common.cs`, `Installed.cs` | the setup program, and `Gluesday.exe` (starts and removes) |
| `e2e.ps1` | tries it all in a folder of its own, from install to removal |

## The parts (once for each Python version)

A folder outside the repository, with `x64` and `arm64` in it, each with:

- `python\`: the "Windows embeddable package" from https://www.python.org/downloads/windows/ (now
  `python-3.14.11-embed-amd64.zip` / `-arm64.zip`). `parts.json` names the file and its SHA-256; for another Python,
  compare the new file's sum with the one python.org publishes and write both there.
- `packages\`: the wheels of `backend\requirements-light.lock.txt`, fetched with any pip:

  ```powershell
  python -m pip download -r backend\requirements-light.lock.txt --require-hashes --only-binary=:all: --no-deps --platform win_amd64 --python-version 3.14 -d <parts>\x64\packages
  python -m pip download -r backend\requirements-light.lock.txt --require-hashes --only-binary=:all: --no-deps --platform win_arm64 --python-version 3.14 -d <parts>\arm64\packages
  ```

  `build.ps1` checks every wheel against the hashes of the lock file.

## A release

1. Set the version in `app\package.json` (the one place), three numbers: `1.1.0`. Commit.
2. One command:

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\installer\build.ps1 -Parts <parts> -Out <folder>
   ```

   It builds the app, then stops if the payload holds the Windows user name or this source folder.
3. On GitHub, make a release with the tag `v1.1.0` and attach the three files of `<folder>` under their own names:
   `Gluesday-Setup-x64.exe`, `Gluesday-Setup-arm64.exe`, `latest.json`. Not a draft and not a pre-release.

The tag must be the commit the files were built from: the licence (AGPL) asks that whoever gets the program can get its source.

Installed copies and copies from Git then say "Version 1.1 is ready" within a day.

## What is trusted

The helper takes a setup file only from this repository's releases over https, and starts it only when its SHA-256 is the
one in that release's `latest.json`. Both come from the same place: this guards against a broken or swapped download, not
against someone who can publish releases in the GitHub account. The setup files are not signed, so Windows SmartScreen may
ask before a first install.
