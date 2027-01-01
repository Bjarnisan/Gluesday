# The setup program, and making a release

`Gluesday-Setup-x64.exe` and `Gluesday-Setup-arm64.exe` install Gluesday for one user, without an administrator. Each carries
the built app, the helper, a Python and the packages that save and open cards. They are made with the C# compiler that
Windows has itself; nothing is downloaded while building.

| File | What it is |
|---|---|
| `build.ps1` | makes both setup files and `latest.json` |
| `parts.json` | which Python zips, and their SHA-256 |
| `Setup.cs`, `Launcher.cs`, `Common.cs`, `Installed.cs` | the setup program, and `Gluesday.exe` (starts and removes) |
| `make-standin.ps1`, `e2e.ps1` | trying it all without downloading anything, from install to removal |

## The parts (once for each Python version)

A folder outside the repository:

- `python-3.14.N-embed-amd64.zip` and `python-3.14.N-embed-arm64.zip` from https://www.python.org/downloads/windows/
  ("Windows embeddable package"). Compare each file's SHA-256 with the one python.org publishes, then write it into
  `parts.json`.
- `wheels\`: the packages of `backend\requirements-light.lock.txt`, fetched with any pip:

  ```powershell
  python -m pip download -r backend\requirements-light.lock.txt --require-hashes --only-binary=:all: --no-deps --platform win_amd64 --python-version 3.14 -d <parts>\wheels
  python -m pip download -r backend\requirements-light.lock.txt --require-hashes --only-binary=:all: --no-deps --platform win_arm64 --python-version 3.14 -d <parts>\wheels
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

Installed copies and copies from Git then say "Version 1.1 is ready" within a day.

## What is trusted

The helper takes a setup file only from this repository's releases over https, and starts it only when its SHA-256 is the
one in that release's `latest.json`. Both come from the same place: this guards against a broken or swapped download, not
against someone who can publish releases in the GitHub account. The setup files are not signed, so Windows SmartScreen may
ask before a first install.
