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

1. Set the version in `app\package.json` (the one place; `app\package-lock.json` follows), three numbers: `1.2.0`.
   Write what is new in `docs\releases\1.2.0.md`. Commit, test, push.
2. Tag that commit and push the tag: `git tag v1.2.0`, `git push origin v1.2.0`.

GitHub does the rest (`.github\workflows\release.yml`): it builds both setup files from that commit, tries each from install to
removal on a computer of its own kind, x64 and ARM, and makes the release with `Gluesday-Setup-x64.exe`,
`Gluesday-Setup-arm64.exe` and `latest.json`. If a check fails there is no release: the reason
stands on the page of the run. Such a tag stays; the cure gets the next number. A change of these files on `main` is built and tried the same
way without a release, so look there before the tag.

The files are built from the commit of the tag: the licence (AGPL) asks that whoever gets the program can get its source.

To build them here instead (to try something), one command:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\installer\build.ps1 -Parts <parts> -Out <folder>
```

It builds the app, then stops if the payload holds the Windows user name or this source folder. What comes unchanged out of Python's zip or a
wheel is not searched for them: it is pinned by its SHA-256, and a wheel made at GitHub holds the name of GitHub's own user.

Installed copies and copies from Git then say "Version 1.1 is ready" within a day.

## What is trusted

The helper takes a setup file only from this repository's releases over https, and starts it only when its SHA-256 is the
one in that release's `latest.json`. Both come from the same place: this guards against a broken or swapped download, not
against someone who can publish releases in the GitHub account. The setup files are not signed, so Windows SmartScreen may
ask before a first install.
