## 8. Project files, history and compatibility

### The `.gluesday` file

```
<name>.gluesday             a plain zip
  project.json              the Project (format 'gluesday', version 1)
  assets/<assetId>.<ext>    one file per entry in project.assets: originals, masks, generated pictures, references
  assets/thumbnail.png      a small rendered preview (optional; not in project.assets)
```

`project.json` has a `groups` key only when the card has groups (never an empty one); see
[Layer groups](04-document-and-undo.md#layer-groups). A damaged `groups` block (and one from a newer version) is repaired or dropped on
open with one warning; the card always opens.

Pictures are stored, everything else is deflated (`app/src/project/zip.ts`). Reading accepts a zip that wraps
everything in one folder and a bare `project.json`; a missing asset is a warning, not a failure.
`app/src/project/io.ts` saves to the backend (`Ctrl+S`, save as, open, list, delete) and falls back to a browser
download when the backend is not running; dropping a project file opens it, dropping photos imports them
(`project/lifecycle.ts`). On disk the backend keeps projects in `projects\` (or `CCC_PROJECTS_DIR`): a save streams to
a temporary file, checks that it is a zip with a `project.json` and no unsafe paths, and keeps the previous version in
`projects\.backups\`; a delete moves the file to `projects\.trash\` (newest 40 entries, 30 days).

### Undo and redo history in the file

Saved files and the autosave carry the undo and redo steps (`project/io.ts`, `project/autosave.ts`, History panel). A
card counts as unchanged only when both its state and its redo list equal what was saved or opened (`isCleanState`;
DOC-062): save, edit, undo is "unsaved". With "Saved cards keep: Off" the file holds no redo steps, so they are not
compared. A redo step that would bring back a picture the card no longer has is not written. The code is in
`app/src/project/history/`:

| Module | What |
|---|---|
| `format.ts` | Formats, limits and shared types: `history.json` in the zip (format `gluesday-history`, `v` 1; a reader that finds a higher `v` ignores the history and still opens the card), 150 steps per side, size budgets, and the store API the codec expects (`installHistory`, `jumpBy`, `jumpTo`) |
| `diff.ts` | A structural diff chain: arrays of objects with unique `id`s are matched by id, `apply` is copy-on-write, untrusted steps are validated |
| `file.ts` | Writing and reading `history.json`. Private by default: a saved file never carries a picture the card no longer has, unless "Also keep photos you removed" is on (undo side only, 8 MiB) |
| `record.ts` | The autosave record's history: the full in-memory history (150 steps per side, 4 MB of step JSON, 64 MiB of pictures) |
| `trim.ts`, `restore.ts` | How much fits; restoring a chain newest first, every snapshot through `normalizeProject` (a piece that did not change is read once). A limit on the counted work, not on the time, stops only a damaged file, so a busy computer never costs a step |
| `nav.ts`, `prefs.ts` | Undo / redo by n steps, History list rows; the "Saved cards keep: Off / 20 / 50 / 150 steps" preference (default 150 since 19 Dec, owner decision history-steps) |
| `plan.ts`, `openGuard.ts` | Crash restore: offering the card "without the last change", and asking before opening a card that crashed |

Requirements: DOC-046 to DOC-063 in the ledger.

### Versions and compatibility

**Decision (U022, requirements NFR-055 to NFR-059): Gluesday has no users yet, so there is no backward compatibility
for now.** No migrations, no legacy-parity work and no new readers for old formats. Two things stay so that
compatibility can be added later:

- **Version fields** on everything stored: `project.json` `version` (1; `CURRENT_VERSION` in
  `app/src/project/zip.ts`: a file from a newer version is refused with a clear message), the autosave record `v`, the
  IndexedDB `DB_VERSION` (`app/src/project/idb.ts`), the log mirror `v` and `history.json` `v` (`HISTORY_VERSION`).
- **One seam**: `normalizeProject(json, warnings)` in `app/src/project/zip.ts`. Opening a file goes through it, and the
  history codec runs every snapshot through it; conversions of old data go there and nowhere else. An autosave restore
  currently installs the stored project as it is.

Compatibility code from before this decision is still there and may stay until it gets in the way: the `.xmascard`
reader (frontend `PROJECT_EXTS` / `PROJECT_FORMATS`; backend `LEGACY_EXTS` in `backend/projects.py`), the
`migrateFinish` and legacy-mirror logic of the capture, `legacyRig` for cards without a rig, the IndexedDB name
`cut-paste-christmas` and the localStorage keys. New work does not add to it. What will be needed once there are users
is listed in `docs/REQUIREMENTS.md`, section
[Compatibility to add later](../REQUIREMENTS.md#compatibility-to-add-later).

---

## 9. Autosave, crashes and the log

```mermaid
flowchart TD
  Boot["Page load: main.tsx imports diag/boot.ts first"] --> Install["installDiagnostics: session marker, log, error capture"]
  Install --> Prev{"How did the previous session end?"}
  Prev -- "closed normally" --> Corner["'Unsaved work found!' corner note, if a closed window left unsaved work"]
  Prev -- "crashed" --> Crash["Crash note: restore the card or its earlier copy, start fresh, throw it away, or reopen the saved card"]
  Crash --> ViewLog["'Do you want to view the log file?' then the log viewer"]
  ViewLog --> Corner
  Install --> Helper{"Did the backend crash last time? (/api/health previous_crash)"}
  Helper -- "yes, not shown yet" --> HelperNote["'The AI helper stopped unexpectedly last time.' with its log"]
```

**Session marker and crash detection** (`app/src/diag/session.ts`). Every page load is a session with a short id. A
map in localStorage (`gluesday.sessions`) records running / closed / crashed; localStorage writes are synchronous, so
the marker survives a renderer crash. Each session holds a Web Lock (`gluesday.session.<id>`) for its whole life: a
"running" session without its lock crashed, one with its lock is another open window. Without Web Locks a 5 s
heartbeat decides.

**Frontend log** (`app/src/diag/log.ts`): `log.debug / info / warn / error(source, message, data?)`. A ring of the last
1000 entries; a crash-surviving mirror of the last ~300 entries in localStorage (`gluesday.log.<session>`, last 3
sessions); shipped to the backend with `POST /api/log` every 2 s (right away after an error, a keepalive post on
page hide, a queue with back-off while the backend is down, and unacknowledged entries of earlier sessions re-sent at
the next start). The session header and the first 30 warnings and errors are never dropped. `installDiagnostics`
(`diag/install.ts`, run first from `main.tsx` through `diag/boot.ts`) captures uncaught errors, unhandled rejections,
console errors and warnings, WebGL context loss (a note asks to reload), long tasks and memory, and shows at most one
"Something went wrong (it's in the log)." note per minute. `diag/breadcrumbs.ts` logs dialogs, status messages, busy
work, card changes and style switches.

**Error boundaries.** The top-level boundary (`main.tsx`, `ui/diag/ErrorBoundary.tsx`) shows the crash screen
(`ui/diag/CrashScreen.tsx`: "Oops, something came unglued.", reload, view the log) after `diag/fatal.ts` marks the
session crashed, logs the error and tries a forced autosave for up to 3 s; a plain page without React is the last
resort. Each region (toolbar, viewport, right panel, dialogs) has its own boundary (`ui/diag/RegionBoundary.tsx`): "This
panel came unglued", logged at error level, the rest keeps working and the session is not marked crashed.

**Autosave** (`app/src/project/autosave.ts`, `idb.ts`) writes the card and its pictures to IndexedDB: one record pair
per browser window (`autosave:<session>` and its earlier copy `autosave-prev:<session>`, rotated at most every 5
minutes; pictures in a shared `blobs` store). It saves 2.5 s after the last change (at the latest 12 s into continuous
editing, in an idle moment), every 20 s as a safety net, when the tab is hidden, synchronously on page hide, and as a
checkpoint before risky work (export, generate, cutting mat, photo import, opening another card). At start-up the pairs
of windows that are gone are checked: unsaved work is offered (the crashed window's own card first), saved or empty
pairs are deleted, at most 10 recoverable pairs are kept.

**Startup flow** (`app/src/diag/startup.ts`, started by `project/lifecycle.ts`): see the diagram. The notes live in
their own React root (`ui/diag/DiagHost.tsx`) and wait for one another, so they never overlap.

**Log viewer** (Help, "Crash log...", `ui/diag/LogViewer.tsx`): session picker and level filter; the lines come from
the log file (`GET /api/log`) merged with the browser's own copy (`diag/logSource.ts`), so it works when the backend is
down; open the file or its folder, copy, save as text, and the backend's own log.

**Backend side** (`backend/applog.py`): `app.log` (the frontend's log as plain text, one line per entry, 2 MB x 5
rotated copies), `crash.log` (faulthandler: a traceback of every thread when the backend dies of a native crash, and
uncaught exceptions), `server.log` (2 MB x 2) and the console logs, all in `backend\logs\` (or `CCC_LOG_DIR`). The
marker `backend.running` is written at start, touched every 30 s and removed on a clean shutdown. Found at the next
start while its process is gone, it means the previous backend crashed (not when Windows shut down soon after the
marker's last touch, or the computer restarted since); `/api/health` then reports `previous_crash` once per run.

**Debugging aids.** The build id is in every session header. `app/scripts/symbolicate.mjs` maps minified frames back
to source lines with the build's source maps. DEV builds only: `window.__gluesdayDiag.crash('render' | 'region' |
'error' | 'rejection' | 'context' | 'hang')` (`app/src/diag/devCrash.ts`) and `window.__projectIO`
(`app/src/project/devHooks.ts`) for the end-to-end tests.

---
