# Gluesday

**Gluesday** (glue + Tuesday) makes cards, invitations, posters and collages that look hand-made from real paper:
printed, cut out with scissors or a craft knife (or torn, burned, pinked...), glued down and photographed on the
table. Imperfect on purpose: wobbly cuts, white paper cores, glue smears, lifted corners and shadows. Christmas is a
featured theme (styles, ideas, the demo card), but any occasion works.

It runs entirely on this computer, the AI helpers too (cut out a photo by clicking it, remove backgrounds, generate
pictures to print and cut).

## Install it

For Windows 10 or 11 with Microsoft Edge.

**With the setup file** (from the [releases page](https://github.com/Bjarnisan/Gluesday/releases)): run
`Gluesday-Setup-x64.exe` (`-arm64.exe` on a Windows ARM computer) and press Install. No administrator, nothing else to
install. Start Gluesday from the Start menu. Your cards are saved in `Documents\Gluesday`; remove the program under
Settings > Apps > Installed apps, your cards stay. The setup does not carry the AI part: for that, take the Git way below.
It is not signed yet, so Windows may ask whether you want to run it.

**Updates.** Once a day Gluesday asks GitHub whether there is a newer version, sending nothing about you or the computer.
"Version 1.1 is ready" then stands in the corner: Update saves your card, fetches the new version and starts it. Help >
Look for new versions switches it off.

**With Git** (the AI part, or to follow the newest code):

1. Install Git from https://git-scm.com if the computer does not have it.
2. In PowerShell, in the folder where Gluesday should live:

   ```powershell
   git clone https://github.com/Bjarnisan/Gluesday.git
   ```
3. Double-click **`start.bat`** in the new `Gluesday` folder. The first start sets everything up and takes some minutes. It asks
   before it installs Node.js or Python.

The AI part (cut a photo out by clicking it, make pictures) needs an NVIDIA graphics card; a Windows ARM computer can have the cut-out alone, on the processor. Without either, everything else works. It is asked once; `.\start.ps1 -Ai` asks again.

**To update** a copy from Git, double-click **`update.bat`** (Gluesday says when there is a new version). Cards saved with version 1.0.0 or later open in every later version.

**Saving.** Gluesday keeps the card you are working on by itself, a few seconds after each change, and offers it again after a
crash or if you closed it without saving. That copy is in the browser on this computer. **Save (Ctrl+S)** puts the card in the
`projects` folder; copy that folder to keep your cards safe.

## Start it

- Double-click **`start.bat`**, or run in PowerShell:

  ```powershell
  .\start.ps1 [-Rebuild] [-Restart] [-NoBrowser] [-Ai]
  ```

  | Option | What it does |
  |---|---|
  | (none) | Sets up what is missing, builds the app (`app\dist`) if it is missing or older than the code, starts the local backend on http://127.0.0.1:8765/ and opens the app window (Edge in app mode) |
  | `-Rebuild` | Rebuilds the app even if `app\dist` exists |
  | `-Restart` | Restarts a backend that is already running |
  | `-NoBrowser` | Only starts the backend (open http://127.0.0.1:8765/ yourself) |
  | `-Ai` | Asks again about the AI part, if it is not installed |

- What the first start sets up, and the AI models, are described in [`backend/README.md`](backend/README.md).
  Without the AI part the app still works; the AI buttons stay disabled.

### Who can get at your cards

- Other websites cannot: the local backend answers only the app's own page.
- **Other people who use this computer can**, also with their own Windows account, while Gluesday is running. It has no
  password, and does not ask who is there. Close it (or log off) before you leave a shared computer.
- Other devices on your network cannot, unless you set `CCC_ALLOW_NETWORK=1`. Then **anyone on the network** can see, change
  and delete your saved cards. Use it only on a network where you trust everybody.

## Where things are

| What | Where |
|---|---|
| Saved projects | `projects\<name>.gluesday` (a zip: `project.json` + photos, masks, references, thumbnail). Older `.xmascard` files from before the rename still open, list and import as before; saving one again writes a `.gluesday` |
| Reference photos (cut, torn, burned edges, glue, tape, paper, print, styles...) | `references\<category>\` with `NOTES.md` and `manifest.json` per category. Browse them all in **`references\index.html`** (rebuild it with `node scripts/build-reference-gallery.mjs` after adding photos), or in the app's Reference library |
| Research notes | `references\research\` |
| Frontend (Vite + React + TypeScript + WebGL2) | `app\` |
| Local backend (FastAPI: AI models, project storage, reference library) | `backend\` |
| Architecture and team brief | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |

### Not in the repository

- The reference **images** themselves (third-party photos and scans). Each category's `manifest.json` lists the
  source page, author and licence of every image, and whether it is a real photo/scan or a render.
- `tools\` (portable Node and Git), `backend\.venv\` and the AI model weights. On a fresh clone, `start.bat` finds
  Node.js and Python on the computer, or asks to install them.

## Development

- Node is portable in `tools\node` (not on PATH): `$env:PATH = "C:\Source\ChristmasCardCreator\tools\node;" + $env:PATH`
- Dev server: `powershell -NoProfile -File scripts\dev.ps1` (http://localhost:5173/, `?demo=1` loads the demo card);
  backend only: `powershell -File backend\dev.ps1`.
- Checks: `cd app; npx tsc --noEmit -p .; npx vitest run`. Backend project storage: `backend\.venv\Scripts\python.exe backend\tests\projects_test.py`.

## Licence

Gluesday is free software under the [GNU Affero General Public License, version 3](LICENSE): you may use, change and share it, and
whoever passes on a changed version, or lets others use one over a network, must share its source code under the same licence. The
name "Gluesday" and its logo are not part of that. The additional terms, and the work of others in it, are in
[`NOTICE.md`](NOTICE.md).

Want to help? Who sends a pull request accepts a short agreement first: see [`CONTRIBUTING.md`](CONTRIBUTING.md).
