## Document and editing (DOC)

Layers, saving, undo history in the file, the history panel, editing modes and marks, autosave and crash restore, the log viewer, delete animations and workspace scraps. 284 requirements (140 met, 77 partly met, 2 in progress, 62 designed, 2 planned, 1 superseded).

**DOC-001 · Layers** — *Met* · user

- The editor has layers.
- Source: U001, 17 Dec.
- Check: Pieces live on separate layers that can be reordered, shown or hidden, and selected.
- Evidence: `app/src/model/types.ts:144` (LayerKind); `app/src/ui/panels/RightPanel.tsx:120` (Layers tab).

**DOC-002 · Layer kinds** — *Met* · deduced

- Layers come in five kinds: image, text, shape, tape and glue.
- Source: Deduced from work log 1 §3 (`types.ts`); work log 7 §3: Design of the layer model that answers 'I need layers' (U001).
- Check: `model/types.ts` LayerKind; the UI can add each kind.
- Evidence: `app/src/model/types.ts:144` (five LayerKind values); `app/src/project/zip.ts:197` (LAYER_KINDS).
- Note: Glitter adds another layer kind (GLU-088).

**DOC-003 · Shape motifs** — *Met* · deduced

- Shape layers offer card motifs: rectangle, circle, star, heart, tree, snowflake, ornament, stocking, bell, candy cane, gift, moon and polygon.
- Source: Deduced from work log 1 §3 (ShapeKind): Quick Christmas cut-out shapes without needing a photo.
- Check: Shape picker lists each motif and each renders as a cut piece.
- Evidence: `app/src/model/types.ts:212-225` (ShapeKind: 13 motifs).

**DOC-004 · Card size presets** — *Met* · deduced

- Card size presets: 5×7 in portrait and landscape, A6, A5, 6 in square and 4×6 in landscape.
- Source: Deduced from work log 1 §3 (`units.ts` CANVAS_PRESETS): Standard card sizes for a card-making program.
- Check: New project dialog offers each preset.
- Evidence: `app/src/model/units.ts:22-31` (CANVAS_PRESETS).
- Note: Export DPI/card size was also an open question. The code has 8 presets; the six named ones are among them.

**DOC-005 · Default card name** — *Met* · deduced

- New cards are named 'My card' by default.
- Source: Deduced from work log 4 §3 (`factory.ts` DEFAULT_PROJECT_NAME): The name must not be Christmas-specific (U007).
- Check: Create a new card: its name is 'My card'.
- Evidence: `app/src/model/factory.ts:42` (DEFAULT_PROJECT_NAME 'My card').

**DOC-006 · Save and reopen projects** — *Met* · user

- The user can save a project and open it again later.
- Source: U001, 17 Dec.
- Check: Save, close and reopen give the same card.
- Evidence: `app/src/project/zip.ts:107` (packProject), :134 (unpackProject); test 'round-trips `project.json` and every asset byte-for-byte' (`app/src/project/__tests__/zip.test.ts`); `backend/projects.py`.

**DOC-007 · Projects keep their reference photos** — *Met* · user

- A saved project keeps its reference photos (the source images used in the card) inside it.
- Source: U001, 17 Dec. 'I want to keep the reference photos as well': read as storing the original images with the project so it is self-contained.
- Check: A saved project opened on another machine still has every source photo.
- Evidence: `app/src/project/zip.ts:305` (referenceAssetIds); test 'round-trips `project.json` and every asset byte-for-byte' includes a reference asset.

**DOC-008 · .gluesday zip project format** — *Met* · deduced

- A project is saved as one zip file (`project.json`, assets/&lt;id>.&lt;ext>, thumbnail) with the .gluesday extension, and .xmascard files still open.
- Source: Deduced from U001 (17 Dec); work log 1 §3; work log 4 §3 (rename); standing-rules note program-name-gluesday; `docs/ARCHITECTURE.md` (project file); `README.md` (where things are): Save format chosen for 'I need to be able to save my project' (U001) and the rename (U009).
- Check: Save a card: a .gluesday zip with these entries; an old .xmascard opens (`backend/tests/projects_test.py`, `roundtrip.mjs`).
- Evidence: `app/src/project/zip.ts:5-13` (layout), :23-31 (.gluesday and .xmascard); test 'uses the documented layout'; test "writes format 'gluesday' and still reads 'xmascard'".
- Note: The .xmascard reader belongs on the compatibility list. Also recorded as: "A .gluesday project is a zip of `project.json` plus its assets (original photos, masks, generated images, reference photos and a thumbnail), so a project keeps its reference photos." No backward compatibility yet (NFR-055): the .xmascard reader is on the compatibility list and may stay until it gets in the way. Replaces: The original 'xmascard' format name.

**DOC-009 · Photos saved with source metadata** — *Met* · deduced

- Saved projects keep their reference photos with source metadata (source URL, page, author, licence, description).
- Source: Deduced from work log 2 §3 (AssetMeta.source); work log 2 §7 (moodboard): U001: 'I want to keep the reference photos as well'; licences must travel with them.
- Check: Add a reference to a card, save, reopen: photo and its source fields are present.
- Evidence: `app/src/model/types.ts:694-706` (AssetSource: url, pageUrl, author, license, description); test 'round-trips `project.json` and every asset byte-for-byte' (source.license kept).

**DOC-010 · Backups, trash and upload checks** — *Met* · deduced

- Saving a project keeps the previous version in projects/.backups/, deleting moves it to projects/.trash/ (newest 40 entries kept for 30 days), uploads are checked to be a zip containing `project.json` with no unsafe paths, and names are 1-120 characters with Windows-reserved names rejected.
- Source: Deduced from `backend/README.md` (projects); `backend/tests/projects_test.py`; work log 4 §3 (`backend/projects.py`); work log 4 §3: Protects user work from accidental overwrite or deletion and the server from unsafe archives.
- Check: `backend/tests/projects_test.py` passes.
- Evidence: `backend/projects.py:48-49` (TRASH_KEEP_DAYS 30, MAX 40), :159-167 (validate_zip), :188-220 (backups, trash); `backend/tests/projects_test.py`.

**DOC-011 · Autosave while working** — *Met* · user

- The app autosaves the project while the user works.
- Source: U013, 18 Dec.
- Check: After edits, an autosave record exists without the user pressing Save.
- Evidence: `app/src/project/autosave.ts:24-32`.

**DOC-012 · Autosave timing** — *Met* · deduced

- Autosave writes 2.5 s after the last change, at most 12 s after the first unsaved change and on a 20 s safety interval, and raises its debounce when a write takes over 150 ms.
- Source: Deduced from crash-log brief §B autosave; work log 6 §3 (`autosave.ts`): Serves U013 ('autosave').
- Check: Autosave timing tests.
- Evidence: `app/src/project/autosave.ts:44` (20 s), :46 (2.5 s debounce), :48 (12 s max wait), :52 (150 ms slow write).

**DOC-013 · Autosave copies, checkpoints, window slots** — *Met* · deduced

- Autosave takes a checkpoint before risky work (such as AI runs, big imports and exports), keeps a previous copy rotated when it is at least 5 minutes old, and uses a separate slot per window.
- Source: Deduced from crash-log brief §B; crash-log fixer hand-over F2; work log 6 §3; work log 6 §3 (per-window slots); work log 6 §3 (`io.ts` checkpointBeforeOpening): Serves U013: an earlier copy exists if the latest one is bad.
- Check: `roundtrip.mjs`; per-window slot test.
- Evidence: `app/src/project/autosave.ts:54` (rotate after 5 min), :602 (checkpoint); `app/src/project/lifecycle.ts:27,32` (CHECKPOINT_DIALOGS); `app/src/project/io.ts:154-156, :480`.
- Note: Also recorded as: "A checkpoint is taken (waiting up to 2 s) before opening a file, opening a saved card or importing photos."

**DOC-014 · Autosave failure toast** — *Met* · deduced

- Autosave shows one toast after two failed writes in a row, not on every failure.
- Source: Deduced from crash-log brief §B: Serves U013 without nagging.
- Check: Simulated quota failures: one toast after the second.
- Evidence: `app/src/project/autosave.ts:56` (FAILURES_BEFORE_TOAST 2).

**DOC-015 · Restore after a crash** — *Met* · user

- After a crash the app can restore the work from the autosave.
- Source: U013, 18 Dec.
- Check: Killing the app mid-edit and starting it again offers to restore the last autosave, and restoring gives back the work.
- Evidence: `app/src/project/autosave.ts:821` (restoreRecoveryNow); `app/src/ui/diag/CrashNote.tsx:141-189` ('Restore my card').

**DOC-016 · Crash detection by heartbeat** — *Met* · deduced

- Each app session writes a marker to localStorage with a heartbeat every 5 s; a later start treats a session marked crashed, or one still running with no heartbeat for more than 20 s, as a crash, but never a session that is still live in another tab.
- Source: Deduced from crash-log brief §A detection: Serves U013 ('notification after a crash').
- Check: `crash.mjs` scenarios: killed tab detected; a second live tab not reported.
- Evidence: `app/src/diag/session.ts:21-32` (heartbeat 5 s, stale 20 s); test file `app/src/diag/__tests__/session.test.ts`.
- Note: Old markers are pruned to the last 10. The code also uses Web Locks to tell a live tab from a dead one.

**DOC-017 · Crash-loop guard** — *Met* · deduced

- A crash within 90 s of a restore counts as a crash loop and the note changes to suggest an earlier copy or starting fresh.
- Source: Deduced from crash-log brief §A crash-loop guard: Serves U013 without trapping the user in a restore loop.
- Check: `crash.mjs` crash-loop scenario.
- Evidence: `app/src/diag/session.ts:21-32` (CRASH_LOOP 90 s); test 'crash loop wording' (`diagUi.test.ts`).

**DOC-018 · Normal close offers unsaved work** — *Met* · deduced

- After a normal close, unsaved work is offered with the existing 'Unsaved work found!' corner note, not the crash note.
- Source: Deduced from crash-log brief §C: Serves U013: crash wording only for real crashes.
- Check: `crash.mjs` normal-close scenario.
- Evidence: `app/src/ui/project/overlays.tsx:289` ('Unsaved work found!'); `app/src/diag/startup.ts:5`.

**DOC-019 · Crash note choices** — *Met* · deduced

- After a crash the app shows a crash note with [Restore my card] and [Start fresh] (which keeps the autosave), a confirmed link to throw the autosave away and a link to an earlier copy; it is an accessible alert dialog usable by keyboard.
- Source: Deduced from crash-log brief §C crash note: Serves U013 ('notification ... and an option to restore').
- Check: `crash.mjs`: restore and start-fresh paths; keyboard focus test.
- Evidence: `app/src/ui/diag/CrashNote.tsx:123` (confirmed throw-away), :141-189; `app/src/ui/diag/text.ts:54-80`; test 'the earlier copy link names its time' (`diagUi.test.ts`).
- Note: The 'without the last change' option is added by the history design (U015).

**DOC-020 · Crash note leads with the card** — *Partly met* (owner: build order: H3b, W2) · deduced

- After a crash the note leads with the card the user was on (autosave, a saved card fetched with a 4 s timeout, or a disk file via 'Choose the file…') and offers '… without the last change', meaning the state before the last action, plus 'Go back further…' to pick an earlier step.
- Source: Deduced from history design §4 crash note: Serves U015 ('crash restore without the last change, since that might be the cause').
- Check: Crash test pages show the options; restoring 'without' gives the state before the last action.
- Evidence: plan.ts:27 (planCrashRestore), :91 (crashSubject); diag/startup.ts crashFlow (saved card fetched with the 4 s timeout, 'Choose the file…' via the open guard, alsoRecord filled when an unsaved autosave of another session sits next to the saved card/file -> 'Restore the unsaved 
- Note: The note's steps come from the autosave record or the saved card's peeked history; a card opened from a file has no readable steps, so 'Go back further…' is not offered for it (the open guard handles it).

**DOC-021 · When 'without the last change' leads** — *Met* (owner: build order: H3b, W2) · deduced

- The crash note leads with 'without the last change' after a crash loop, a crash < 90 s after load, or a render error < 60 s after an action; otherwise that option is a secondary link when the last action was more than 60 s before the crash.
- Source: Deduced from history design §4 rule: Serves U015: suspect the last change only when the timing suggests it.
- Check: Unit tests for each timing case.
- Evidence: plan.ts:5-8; test 'E11 a render error right after a change: lead with \
- Note: Verified by unit tests and static rendering only.

**DOC-022 · Crashing saved card reopens one step back** — *Met* (owner: build order: H3b, W2) · deduced

- A saved card that crashes when opened is offered again as 'Open it without the last change?' once per session, opening at one step back before the render engine sees the crashing state, with the crashing step left in Redo.
- Source: Deduced from history design §4 open guard: Serves U015 for crashes caused by a saved card.
- Check: Crash-on-open test: the card opens one step back; redo holds the crashing step.
- Evidence: openGuard.ts:16-46; project/io.ts openProjectBytes -> guardedOffset (asks before anything is installed; once per session via sessionStorage key card|step|time, openGuardWarned); diag/startup.ts armOpenGuard; project/__tests__/openGuard.io.test.ts (opens one step back, step in Redo, asked once, not asked again for the same card+step, asked again for a new crash).
- Note: Not run in a real browser; sessionStorage falls back to memory when unavailable.

**DOC-023 · 'Go back further' previews earlier steps** — *Met* (owner: build order: H3b, W2) · deduced

- The crash note's 'Go back further…' picker previews only steps before the suspected crashing step.
- Source: Deduced from history design brief H2 amendment: Joins U015 and U018 safely: previewing the crashing step could crash again.
- Check: Picker test: the suspect step and later have no preview.
- Evidence: diag/crashSteps.ts pickerRows (only offsets below the crashing step; it and redo have no row); ui/diag/CrashNote.tsx StepPickerCard; DiagHost.tsx pickRecoveryStep; diag/startup.ts choices 'choose-step' / 'open-choose-step' (Back returns to the note); tests crashSteps.test.ts ('Go back further lists only steps before…'), crashNoteSteps.test.tsx (link and picker). Note: 'previews' is a list of step names and times, no thumbnails.

**DOC-024 · Recovery runs the project normaliser** — *Met* (owner: build order: H3b, W2) · deduced

- Crash recovery runs normalizeProject on the recovered card, like a normal open.
- Source: Deduced from work log 6 §5 (history design hazards): restoreRecoveryNow skipped normalizeProject, so recovered cards could be malformed.
- Check: Code review and a test: recovery output equals normalizeProject(recovered).
- Evidence: `app/src/project/history/record.ts:174` and `file.ts:229` (restored snapshots go through normalizeProject); `app/src/project/autosave.ts:821` (restoreRecoveryNow now runs normalizeProject on the recovered project before setProject, 20 Dec; if it throws, the stored project is used and a warning is logged). Test: autosave.test.ts 'DOC-024'.

**DOC-025 · Crash restore is snapshot-based** — *Designed* (owner: build order: H3b W2, M-waves) · deduced

- Crash restore ('without the last change') stays snapshot-based in every editing mode, including For keeps, because it is recovery from a fault, not an undo.
- Source: Deduced from mark design §1.6; mark design open questions Q12; mark design context ADDED REQUIREMENT 2: Reconciles U015 (crash restore) with U019 (hardcore undo).
- Check: Crash a For-keeps card; the crash note restores the earlier snapshot.
- Evidence: history design (design notes, not in repo); mark design (design notes, not in repo); `app/src/project/autosave.ts:75` (AutosaveRecord holds a full project snapshot). Missing: For keeps mode does not exist yet.
- Note: Today's restore is already snapshot-based.

**DOC-026 · The user's crash case is a test** — *Planned* (owner: build order: H3b, W2) · deduced

- The user's crash case is an automated test: after a crash, reopening restores the card without the last change and the earlier history is still undoable (crash_history scenario 6).
- Source: Deduced from U013 (18 Dec); U015 (18 Dec); build order: build_plan W2 H3b, §6 row 6: Turns the user's stated scenario into a gate.
- Check: `tests/diag/crash_history.mjs` scenario 6 passes after H3a and H3b merge.
- Evidence: build plan (design notes, not in repo) §7 step 6: `app/tests/diag/crash_history.mjs` scenario 6 from W2. Missing: The test script does not exist yet.

**DOC-027 · Top-level crash screen** — *Met* · deduced

- A top-level error boundary shows a crash screen that works without the app's store or UI kit ('Oops, something came unglued.') and forces an autosave within 3 s.
- Source: Deduced from crash-log brief §D boundaries; work log 6 §3 (`main.tsx` onUncaughtError, showBareCrashPage): Serves U013: a render crash must not lose work.
- Check: DEV crash hook test: crash screen shows; autosave written within 3 s.
- Evidence: `app/src/ui/diag/CrashScreen.tsx:152,245` ('Oops, something came unglued.'); `app/src/ui/diag/ErrorBoundary.tsx:107`; `app/src/diag/fatal.ts:17` (FATAL_AUTOSAVE_TIMEOUT 3 s).

**DOC-028 · Per-region error boundaries** — *Met* · deduced

- Each panel region has its own error boundary showing 'This panel came unglued.' with [Try again] and [View log], so one broken panel does not take down the app.
- Source: Deduced from crash-log brief §D; work log 6 §3 (`App.tsx` RegionBoundary): Serves U013.
- Check: DEV crash hook per region.
- Evidence: `app/src/ui/diag/RegionBoundary.tsx:3,85-121` ('This panel came unglued.', Try again, View log); `app/src/ui/App.tsx` (regions).

**DOC-029 · WebGL context loss note and checkpoint** — *Partly met* (owner: tests-gates) · deduced

- On WebGL context loss the app shows a toast and writes a checkpoint if the context has not recovered within 5 s.
- Source: Deduced from crash-log brief §D WebGL: Serves U013.
- Check: Forced context loss test.
- Evidence: `app/src/diag/install.ts:171-190` (CONTEXT_RESTORE_WAIT 5 s, toast, checkpoint). Missing (audit 20 Dec): no test or recorded browser check forces a context loss (`install.test.ts` and `tests/diag/crash.mjs` do not cover it).
- Note: The card is brought back in place, on a new canvas if need be (NFR-100); this note and checkpoint remain for when neither works. A forced loss is now tested by `tests/diag/context-lost.mjs` (which brings it back, so the note itself does not show).

**DOC-030 · Backend crash note** — *Partly met* (owner: tests-gates) · deduced

- When the local backend crashed, the app shows a separate backend-crash note.
- Source: Deduced from crash-log brief §E backend: Serves U013 for the local server process.
- Check: previous_crash in /api/health triggers the note.
- Evidence: `app/src/ui/diag/CrashNote.tsx:234` (backendCrash); `app/src/diag/startup.ts:122` (previous_crash); the server side is pinned by `backend/tests/applog_test.py`. Missing (audit 20 Dec): no app test or browser check shows the note appearing from a previous_crash health answer.

**DOC-031 · Log file for crashes** — *Met* · user

- The app writes a log file that helps diagnose crashes.
- Source: U013, 18 Dec. 'so we can fix any crashes'.
- Check: After a crash the log holds the error, stack and recent actions.
- Evidence: `app/src/diag/log.ts`; `backend/applog.py`.

**DOC-032 · Ask to view the log after a crash** — *Met* · user

- After a crash the app asks the user whether they want to view the log file.
- Source: U013, 18 Dec.
- Check: The restart after a crash shows a prompt that opens the log viewer if accepted.
- Evidence: `app/src/ui/diag/CrashNote.tsx:277,286` ('View log', 'Not now').

**DOC-033 · View-log step after the crash note** — *Met* · deduced

- After the crash note, a second step asks 'Do you want to view the log file?' with [View log] and [Not now], and the log stays reachable from Help ▸ Crash log.
- Source: Deduced from crash-log brief §C step 2: Serves U013 ('possibly opening the log file').
- Check: `crash.mjs` step 2 and Help menu test.
- Evidence: `app/src/ui/diag/CrashNote.tsx:277,286`; `app/src/ui/menus/MenuBar.tsx:128` ('Crash log…').

**DOC-034 · Help menu crash log entries** — *Met* · deduced

- The Help menu has 'Crash log…' (in-app log viewer) and 'Open log folder'.
- Source: Deduced from work log 6 §3 (`MenuBar.tsx`): U013 asks for log viewing so crashes can be fixed; also useful when no crash prompt appears.
- Check: Help menu shows both items and they work.
- Evidence: `app/src/ui/menus/MenuBar.tsx:128-129` ('Crash log…', 'Open log folder').

**DOC-035 · Log viewer features** — *Met* · deduced

- A log viewer offers a session picker and level filter, merges the backend file with the browser mirror, shows the log file's location, and handles 5000 lines by showing 2000 at a time with 'show more'.
- Source: Deduced from crash-log brief §F viewer: Serves U013 ('opening the log file').
- Check: Viewer test with 5000 lines.
- Evidence: `app/src/ui/diag/LogViewer.tsx:5-14` (session picker, level filter, merge, path), :38 (RENDER_CAP 2000).

**DOC-036 · Log viewer fits small windows** — *Met* (owner: none) · deduced

- The log viewer fits within a 1024×700 window (finding L4: it is too tall).
- Source: Deduced from work log 6 §5 (L4); work logs 7-8 §7 leftovers: Left open by the crash-logging work item.
- Check: Screenshot at 1024×700: the whole log viewer and its buttons are visible.
- Evidence: `app/src/ui/diag/diag.css:111` (height min(52vh,560px)). Headless Edge check on 18 Dec: the Crash log viewer fits 1024x700 (top 28, bottom 673 of 700), 800x600 and 1440x900, and all its buttons (Close, the filters, Read the log again, Open log file, Show in folder, Copy all, Save as .txt) are on screen.
- Note: Checked 18 Dec: Verified in the running app; no code change was needed.

**DOC-037 · Error toasts show the full text** — *Met* (owner: none) · deduced

- Error toasts show the full error text visibly, not only in their tooltip (finding L7).
- Source: Deduced from work log 6 §5 (L7): Left open by the crash-logging work item.
- Check: Trigger an error toast: the full message is readable without hovering.
- Evidence: `app/src/ui/project/overlays.tsx` (`toast(..., { detail })` draws `.pp-toast-detail`), `app/src/ui/diag/DiagHost.tsx:101` (passes the error text as the detail), `app/src/ui/project/project.css` (`.pp-toast-detail`, scrolls when long). Headless Edge check at 1024x700, 800x600 and 1440x900: the toast shows the error text under the plain sentence and stays on screen.
- Note: Checked 18 Dec: The plain sentence stays first; the error text is the smaller line under it and still in the tooltip.

**DOC-038 · Error toasts at most once a minute** — *Met* · deduced

- Error toasts appear at most once per 60 s.
- Source: Deduced from crash-log brief §D: Serves U013 without nagging.
- Check: Repeated errors produce one toast per minute.
- Evidence: `app/src/diag/install.ts:28` (NONFATAL_TOAST_GAP 60 s).

**DOC-039 · Logger never logs project content** — *Met* · deduced

- The app logger records entries from all sources with data truncated at 4 KB and never logs project JSON or images.
- Source: Deduced from crash-log brief §B logger: Serves U013 ('logging so we can figure out the reason') with privacy.
- Check: applog tests: truncation and no project payloads.
- Evidence: `app/src/diag/log.ts:41-66` (string cap 4096).

**DOC-040 · Log ring and local mirror** — *Met* · deduced

- The logger keeps a ring of 1000 entries and a localStorage mirror of about 300 entries / 150 KB covering the last 3 sessions, flushed within 2 s and at once on warnings and errors; the session header and first 30 warnings and errors are pinned.
- Source: Deduced from crash-log brief §B logger: Serves U013: the log survives the crash that it explains.
- Check: applog tests.
- Evidence: `app/src/diag/log.ts:41-66` (ring 1000; mirror 300 entries, 150 KB, 3 sessions).

**DOC-041 · Log shipping to the backend** — *Met* · deduced

- Log entries are posted to the local backend's /api/log every 2 s with a keepalive send on page hide, a queue of 500 entries (2000 while the backend answers) with a 'dropped' note, backoff from 2 to 60 s, and re-sending of unacknowledged entries.
- Source: Deduced from crash-log brief §B shipping: Serves U013.
- Check: applog tests with the backend down and up.
- Evidence: `app/src/diag/log.ts:41-66` (shipMs 2000, queue 500, burst 2000, backoff 2000-60000); `backend/applog.py:49-54`.

**DOC-042 · Session header and captured events** — *Partly met* (owner: tests-gates) · deduced

- Each session's log starts with a header (build id, browser, screen, cores, memory, WebGL2 support) and captures window errors, unhandled rejections, console warnings and errors, WebGL context loss, long tasks over 1 s, memory every 60 s (warning above 80 %) and coarse breadcrumbs.
- Source: Deduced from crash-log brief §B capture: Serves U013.
- Check: applog tests; header present in app.log.
- Evidence: `app/src/diag/install.ts:213-219` (long tasks), :228-233 (memory), :301-303 (listeners); `app/src/diag/log.ts`.
- Note: Not installed in the test harness. Audit 20 Dec: `install.test.ts` pins only the header formatting and toast gap; Missing: no test covers the window error, rejection, long-task (1 s) and memory (60 s, 80 %) listeners.

**DOC-043 · Backend log files and crash marker** — *Met* · deduced

- Backend logs rotate (app.log 2 MB × 5, server.log 2 MB × 2), native crashes are captured in crash.log, and an unclean-shutdown marker lets the next start report the crash once through /api/health.
- Source: Deduced from U013 (18 Dec); `backend/README.md` (logs and crash reports); work log 6 §3; crash-log brief §E backend: U013: crash restore and logging so crashes can be fixed.
- Check: `backend/tests/applog_test.py` passes (rotation, crash marker, real native crash).
- Evidence: `backend/applog.py:8-11, :57-62` (crash.log, backend.running, APP_LOG_BACKUPS 5), :94 (RotatingFileHandler).
- Note: Also recorded as: "The backend writes app.log rotated at 2 MB with 5 files, can filter by session, records hard crashes of its own process (fault handler and exception hooks) and reports a previous unclean shutdown in /api/health, hidden from foreign hosts."

**DOC-044 · Clean stop clears the crash marker** — *Met* · deduced

- `backend/dev.ps1` removes the backend.running marker on a clean stop, so no false 'previous crash' is reported.
- Source: Deduced from work log 6 §5, §7; work log 7 §7; work log 8 §7 item 6: Left open by the crash-logging work item.
- Check: Stop the dev backend cleanly and restart: previous_crash is null.
- Evidence: `backend/dev.ps1:102` (the backend runs with Start-Process, so the script knows its process), :105-139 (exit handling in try/finally: exit code 0, Ctrl+C 0xC000013A, or a stop on purpose clears the marker; any other exit keeps it), :32-47 (only its own marker is removed, never an older crashed backend's), :57-82 (new -Stop; -Restart clears the marker too); `start.ps1:41-53` (new -Stop removes the marker before it ends the backend), :146 (the closing hint says `start.ps1 -Stop`); test `scripts/__tests__/backend-dev-marker.test.ps1` (fake backend in a temp folder, real Ctrl+C): 35/35 ok, covering a normal exit, Ctrl+C, a backend that ignores Ctrl+C, dev.ps1 -Stop and -Restart, start.ps1 -Stop, and real crashes (exit 1, 0xC0000005) keeping the marker. Not committed yet.
- Note: A kill from outside (Task Manager) still counts as a crash, by design; use -Stop. The manual check on the real backend ran on 18 Dec: `start.ps1 -Restart -NoBrowser` stopped the old backend (up 8.5 hours) and started the new one, and `/api/health` then reported `previous_crash` null with the clean-stop marker handled. `backend/README.md`, the `applog.py` docstrings and `docs/ARCHITECTURE.md` §1 were updated with it.

**DOC-045 · Symbolicate script and crash hooks** — *Met* · deduced

- Stack traces in logs can be mapped back to source with a symbolicate script, and DEV-only hooks can trigger each crash kind for testing.
- Source: Deduced from crash-log brief §F tools; work log 6 §3: Serves U013 ('figure out the reason').
- Check: `symbolicate.mjs` on a logged trace; DEV hooks absent in production builds.
- Evidence: `app/scripts/symbolicate.mjs`; `app/src/diag/devCrash.ts:94` (DEV only); `app/src/diag/install.ts:319-320` (dynamic import behind DEV).

**DOC-046 · Undo history saved in the file** — *Met* (owner: build order: H3a, W2) · user

- Part of the undo history is saved in the project file.
- Source: U015, 18 Dec.
- Check: A saved file contains recent history steps.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/project/io.ts` writes and reads `history.json` (buildProjectZip, open path), `project/history/{file,record,plan}.ts`, `project/autosave.ts`; tests `state/__tests__/historyInFile.test.ts` and `project/history/__tests__/`.
- Note: The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-047 · Undo after reopening** — *Met* (owner: build order: H3a, W2) · user

- After reopening a project the user can still undo earlier changes.
- Source: U015, 18 Dec. The user wrote 'opening out again': opening it again.
- Check: Save, close, reopen, Undo: the last change before saving is undone.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/project/io.ts` writes and reads `history.json` (buildProjectZip, open path), `project/history/{file,record,plan}.ts`, `project/autosave.ts`; tests `state/__tests__/historyInFile.test.ts` and `project/history/__tests__/`.
- Note: The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-048 · Reopen without the latest change** — *Met* (owner: build order: H3b, W2) · user

- When reopening after a crash, the user can open the project without the latest change, in case that change caused the crash.
- Source: U015, 18 Dec (also: work log 6 §8). U015: 'not apply the latest change if that's what caused the crash'; the crash note offers this choice.
- Check: Crash recovery offers restoring to the state before the last change, and that works.
- Evidence: plan.ts:27; openGuard.ts:16; CrashNote.tsx ('Restore without the last change' / 'Open without the last change'); startup.ts crashFlow; io.ts guardedOffset; crashSteps.test.ts, crashNoteSteps.test.tsx, openGuard.io.test.ts.
- Note: Unit-tested only; not yet walked through with a real crash in a browser.

**DOC-049 · Undo depth and coalescing** — *Met* · deduced

- Undo keeps up to 150 steps in memory, and rapid edits within 1.2 s coalesce into one step.
- Source: Deduced from work log 1 §3 (`store.ts`); work log 6 §2; build order: build_plan §1 anchors; build order: wave-1 H2 brief §1: Usable undo for a photoshop-type program.
- Check: store tests: 151 edits keep 150 steps; slider drags make one step.
- Evidence: `app/src/state/store.ts:92` (MAX_HISTORY 150), :171 (coalesce 1200 ms).

**DOC-050 · Undo entry contents** — *Met* (owner: build order: H2, W1) · deduced

- Each undo/redo entry holds the full card state, a final human-readable label, a timestamp and a stable id, so the History panel, crash note and saved history read the same entry.
- Source: Deduced from history design §1 entries (brief H1): Shared foundation for U015 (history in file, crash without last change) and U018 (history panel).
- Check: Store unit tests: every pushed entry has project, label, at and id; labels are set when pushed.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/project/io.ts` writes and reads `history.json` (buildProjectZip, open path), `project/history/{file,record,plan}.ts`, `project/autosave.ts`; tests `state/__tests__/historyInFile.test.ts` and `project/history/__tests__/`.

**DOC-051 · History stored as diffs** — *Met* (owner: build order: H3a, W2) · deduced

- Undo history is stored as structural diffs between steps, not full snapshots (150 steps of the heavy test card are about 13 KB deflated instead of 19.7 MB).
- Source: Deduced from work log 6 §5 (history design): U015 wants history in the save file; snapshots would make files huge.
- Check: history codec tests (project/history/\__tests\__).
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/project/io.ts` writes and reads `history.json` (buildProjectZip, open path), `project/history/{file,record,plan}.ts`, `project/autosave.ts`; tests `state/__tests__/historyInFile.test.ts` and `project/history/__tests__/`. Saved entries are encoded to the file; the in-memory history still holds project references.
- Note: The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-052 · `history.json` inside the project zip** — *Met* (owner: build order: H3a, W2) · deduced

- A saved .gluesday file carries its undo and redo history in a `history.json` entry inside the zip (format 'gluesday-history' version 1, deflate level 6) stored as backward and forward diffs from the current card.
- Source: Deduced from history design brief §H2; history design §2: Serves U015 ('the history should also be stored with the file').
- Check: Round-trip test: save, reopen, undo restores the earlier state and redo the later one.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/project/io.ts` writes and reads `history.json` (buildProjectZip, open path), `project/history/{file,record,plan}.ts`, `project/autosave.ts`; tests `state/__tests__/historyInFile.test.ts` and `project/history/__tests__/`.
- Note: Other apps or tools that ignore `history.json` still open the card. The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-053 · History applied only on a matching base** — *Met* (owner: build order: H3a, W2) · deduced

- A file's history is applied only if a hash of the saved card (length plus two short hashes) matches the card it was diffed against; otherwise the history is ignored and the card still opens.
- Source: Deduced from history design §2 base check: Serves U015 robustly: a hand-edited card must not replay wrong history.
- Check: Unit test: changed `project.json` with old `history.json` opens with no history and a log warning.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/project/io.ts` writes and reads `history.json` (buildProjectZip, open path), `project/history/{file,record,plan}.ts`, `project/autosave.ts`; tests `state/__tests__/historyInFile.test.ts` and `project/history/__tests__/`.
- Note: The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-054 · Saved history length preference** — *Met* (owner: build order: H2 W1, H3a W2) · deduced

- By default a file keeps 150 undo steps and 150 redo steps (changed from 50 on 19 Dec, U071), with an app preference of Off, 20, 50 or 150 steps, and the raw history written stays ≤ 4 MB (raised from 1 MB; FILE_HISTORY_MAX_JSON_BYTES).
- Source: Deduced from history design brief §H2 limits; history design open questions; work log 6 §5 (history defaults): Serves U015 while keeping files small.
- Check: Saved file history length matches the preference; size check ≤ 4 MB raw: tests 'maxSteps 0 (Off) or nothing to write gives null; 20 keeps 20 each way', 'the 4 MB cap: 150 heavy steps (52 KB lettering each) keep the newest ~76, oldest left out, reason bytes' and '40 heavy steps (2 MB) were over the old 1 MB cap and are now all kept; ordinary 150 steps are never trimmed' (`project/history/__tests__/file.test.ts`).
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/panels/HistoryPanel.tsx` "Saved cards keep" select; `project/history/format.ts` (150 steps by default, read and autosave size caps).
- Note: Preference stored in localStorage gluesday.historyInFile. The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).
- Note: 19 Dec (U071): the default is now 150 undo steps (DOC-244); the preference still offers Off, 20, 50 and 150.

**DOC-055 · Redo saved without missing pictures** — *Met* (owner: build order: H3a, W2) · deduced

- Redo steps are saved with the file, but a redo never brings back a picture that is not in the file.
- Source: Deduced from history design brief §H2 redo; work log 6 §5: Serves U015 without bloating files with removed images.
- Check: Reopen, redo across an image removal: the step applies with a placeholder for the missing picture.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `project/history/file.ts` (projectNeeds, encodeFileHistory, readFileHistory). Note: the redo side ends at the first step that would bring a removed picture in, rather than applying it with a placeholder.
- Note: The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-056 · Removed photos kept only by opt-in** — *Met* (owner: build order: H2 W1, H3a W2) · deduced

- Pictures removed from the card are not kept in the file's history by default; an opt-in 'Also keep photos you removed' keeps them for the undo side, capped at 8 MiB.
- Source: Deduced from history design brief §H2 images; history design open questions; work log 6 §5: Serves U015 with privacy (removed photos do not silently travel with shared files).
- Check: Default save contains no removed pictures; with the option on, undo restores them up to 8 MiB.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). "Also keep photos you removed" checkbox, `ui/panels/HistoryPanel.tsx`; `project/history/file.ts`.
- Note: The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-057 · Autosave keeps history too** — *Met* (owner: build order: H3b, W2) · deduced

- Autosave also keeps history (150 steps, ≤ 4 MB of step data and ≤ 64 MiB of history-only pictures), while clean saved-file records carry no history, and picture garbage collection keeps pictures history still needs.
- Source: Deduced from history design brief §H2 autosave; work log 6 §5: Serves U013/U015: crash recovery can go back steps.
- Check: Autosave round-trip test; GC test keeps history pictures.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/project/io.ts` writes and reads `history.json` (buildProjectZip, open path), `project/history/{file,record,plan}.ts`, `project/autosave.ts`; tests `state/__tests__/historyInFile.test.ts` and `project/history/__tests__/`.
- Note: The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-058 · Download a copy without history** — *Met* (owner: build order: H3a, W2) · deduced

- File ▸ 'A copy to give to somebody…' saves a copy with no `history.json` (the card as it is now and the pictures it uses).
- Source: Deduced from history design brief §H2 sharing; work log 6 §5: Serves U015 with privacy when sharing a card.
- Check: The downloaded copy's zip has no `history.json` and opens normally.
- Evidence: `ui/menus/MenuBar.tsx` (File ▸ 'A copy to give to somebody…'), `project/giveCopy.ts`; tests 'holds the card, its pictures and the preview, and nothing else' and 'opens again as the same card' (`project/__tests__/giveCopy.test.ts`).
- Note: Peel marks counted in the look stay (mark design §3.7).

**DOC-059 · Before-save steps strip private data** — *Partly met* (owner: build order: H3a, W2) · deduced

- Saving a project can run registered before-save steps and share transforms, so 'download without history' strips history and private marks data from a shared file.
- Source: Deduced from U015 (18 Dec); build order: build_plan D9 H-1: Saving history in the file needs a way to share a clean copy.
- Check: `saveHooks.test.ts`; downloadProjectFile({withHistory:false}) output has no history.
- Evidence: The clean copy is made another way: `project/giveCopy.ts` writes only what its lists name (no history, no unused pictures, no mood board), tested in `project/__tests__/giveCopy.test.ts`. Peel marks travel with the copy (`peels: 'carry'`, as DOC-058's note says). Missing: `project/saveHooks.ts` (registered before-save steps) was never built.
- Note: Not superseded by DOC-058: DOC-058 covers the copy without history, but not the registered before-save steps, and the private marks data (peel marks) is carried on purpose, not stripped.

**DOC-060 · History never blocks opening** — *Met* (owner: build order: H3a, W2) · deduced

- Opening a file never fails because of its history: history decoding never throws, is capped at 150 steps per side and a 16 MB read (there is no time cap: a machine that is busy for hours loses no step), and the diff applier refuses \__proto\__ keys and nesting deeper than 64.
- Source: Deduced from history design §2 decode caps, hardened diff; work log 6 §8; work log 6 §5: Serves U015 safely; files from others are untrusted input.
- Check: Fuzz tests with oversized, deep and prototype-polluting history all open the card.
- Evidence: `project/history/format.ts` (MAX_HISTORY, FILE_HISTORY_READ_MAX_BYTES); tests 'more than 150 steps per side decode only 150', 'more than 16 MB is refused before inflating (and by size if a reader inflated it anyway)', 'a computer that is busy for hours loses no step' (`project/history/__tests__/file.test.ts`); `__proto__` keys: 'B1 a __proto__ child node is rejected', 'B2 a __proto__ key inside a set value is rejected' (`project/history/__tests__/diff.test.ts`); deep nesting: 'absurd nesting (a 20,000-deep field that changed) ends the side in all three encoders' (`encoder.test.ts`). The file.test.ts case 'a 20,000-deep unknown field: readFileHistory returns without throwing' failed in the ledger check container (stack overflow while building its fixture).
- Note: `history.json` is capped at 4 MB when written (was 1 MB) and 16 MB when read. The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-061 · History snapshots pass the migration seam** — *Met* (owner: build order: H3a, W2) · deduced

- Every restored history snapshot goes through the project migration seam (normalizeProject) one at a time, and the first snapshot that fails ends that side of the history without blocking the open.
- Source: Deduced from history design §2 decode; history design open questions 'Compatibility to add later': Serves U015 and U022 (one migration seam, no legacy readers yet).
- Check: Fuzz test: a corrupt snapshot in the middle truncates that side; the card opens.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/project/io.ts` writes and reads `history.json` (buildProjectZip, open path), `project/history/{file,record,plan}.ts`, `project/autosave.ts`; tests `state/__tests__/historyInFile.test.ts` and `project/history/__tests__/`.
- Note: The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-062 · Clean only when state and redo match** — *Met* (owner: build order: H2, W1) · deduced

- A card counts as unchanged only when both its state and its redo list match what was saved.
- Source: Deduced from history design §2 clean/dirty: Serves U015: redo steps are part of the saved file.
- Check: Undo then redo back to the saved state is clean; undo alone is dirty.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/project/io.ts` writes and reads `history.json` (buildProjectZip, open path), `project/history/{file,record,plan}.ts`, `project/autosave.ts`; tests `state/__tests__/historyInFile.test.ts` and `project/history/__tests__/`. Redo steps are saved; the owner approved this on the review site 22 Dec.
- Note: The history codec is in use: `project/io.ts` imports it, buildProjectZip writes `history.json` through encodeFileHistory and openProjectBytes reads it through readFileHistory (tests `state/__tests__/historyInFile.test.ts`, `project/history/__tests__/file.test.ts`).

**DOC-063 · Session marker of the current step** — *Designed* (owner: build order: H2 W1, H3b W2) · deduced

- The session keeps a marker of the current history step in localStorage, costing ≤ 100 µs per write, so the crash note knows the last action.
- Source: Deduced from history design §3 marker; history design gate G10: Serves U015 ('crash restore without the last change').
- Check: G10 timing; marker updated on every push/undo/redo.
- Evidence: history design (design notes, not in repo); `app/src/project/history/format.ts:73-95` (marker write gate 100 µs); MarkerStep type used by `plan.ts`. Missing: No marker writer in the session code yet.

**DOC-064 · Random edits round-trip exactly** — *Met* · deduced

- Thousands of random edits round-trip exactly through saving and reopening the history.
- Source: Deduced from work log 6 §8; work log 8 §3 (`adversarial_store.test.ts`): Undo after reopening (U015) must restore exact states.
- Check: `adversarial_store.test.ts` passes.
- Evidence: test 'random edit chains … (20 seeds x 150 steps)' (adversarial_codec); test 'h1-verify: real store sessions, file round trip' (`adversarial_store.test.ts`).
- Note: Met at codec level (encode and decode of the history file); the app save path is wired in H3a (W2).

**DOC-065 · Loaded history is not 'just loaded'** — *Designed* (owner: build order: H2, W1) · deduced

- Style-follow logic does not treat an empty undo history as 'just loaded', since files now carry history.
- Source: Deduced from work log 6 §5 (`styleFollow.ts:133-135` hazard): Once history is saved in files, the old heuristic misfires.
- Check: Test: open a file with and without history; style-follow behaves the same.
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-066 · History jumps count as navigation** — *Designed* (owner: build order: H2, W1) · deduced

- Clicking a History entry jumps to it as normal undo/redo steps with a status text, and style-follow logic treats jumps and loads as navigation, not edits.
- Source: Deduced from history design brief H2 amendment: Serves U018.
- Check: Jump test: redo list holds the skipped steps; style follow does not fire.
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: In For keeps a jump adds one physical step instead (mark design). Style-follow navigation rule lands with H2.

**DOC-067 · History panel footer settings** — *Designed* (owner: build order: H2, W1) · deduced

- The History panel footer offers the history-length preference (Off / 20 / 50 / 150), the option to also keep photos you removed, and 'Forget the history' with a confirmation.
- Source: Deduced from U015 (18 Dec); build order: wave-1 H2 brief §3, Words: History saved in the file needs a size control and a way to clear it.
- Check: Panel footer screenshot; Forget asks for confirmation.
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: Exact texts in the history design §7.3-§8. H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-068 · Undo opens a history side panel** — *Designed* (owner: build order: H2, W1) · user

- The Undo button can open a history side panel.
- Source: U018, 18 Dec.
- Check: A control on or next to Undo opens a side panel listing history entries.
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-069 · Undo split button opens History** — *Designed* (owner: build order: H2, W1) · deduced

- The Undo button is a split button: its main part undoes, its ▾ part (or a right-click on Undo) opens the History panel, and Edit ▸ 'History…' after Redo toggles it with a check mark; × , Esc or ▾ again closes it.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief §3; work log 6 §3 (H2 AMENDMENT in the history brief); history design brief H2 amendment (U018): The user asked that the Undo button open the history panel.
- Check: `historyPanel.mjs` opens from ▾ and by right-click; Edit menu check mark; Esc closes.
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: Part of H2 (pending). H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-070 · History panel docking and look** — *Designed* (owner: build order: H2, W1) · deduced

- The History panel docks at the right edge of the viewport next to the right panel without covering it (about 280 px wide, full viewport height), slides out like a cut-paper notepad strip, and stays open while editing, newest step at the top, current step marked, with a divider where the file was loaded.
- Source: Deduced from U018 (18 Dec); U019 (18 Dec); build order: wave-1 H2 brief §3; work log 6 §3 (H2 AMENDMENT); history design brief H2 amendment; UI design §3.6, motion table: Side panel per the user; paper look per U019.
- Check: Screenshots in all 6 themes: panel docked, with undone rows; narrow window (< 1100 px) variant.
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: Also recorded as: "The History panel docks on the right, about 280 px wide and full height, overlays the viewport below 1100 px window width, lists steps newest first with the current step marked, updates live, and works in all six UI themes." Also recorded as: "The History side panel slides out as a notepad strip pulled from under the right panel (200 ms in, 160 ms out)." H2 also adds history-length and keep-photos controls (DOC-067). Replaces: history design's earlier panel placement (replaced by the H2 amendment).

**DOC-071 · Hover previews a history step** — *Met* (owner: none) · user

- Hovering over a history entry previews what the card looked like at that step.
- Source: U018, 18 Dec.
- Check: Hovering an entry shows a preview of that state without changing the card.
- Evidence: built as DOC-246: resting on a step button shows a small picture of the card at that step and changes nothing (`ui/panels/historyPreview.ts`, `HistoryPanel.tsx`; test `ui/panels/__tests__/historyPreview.test.ts`; seen 21 Dec, see DOC-246).
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-072 · Hover 120 ms to preview** — *Designed* (owner: build order: H2, W1) · deduced

- Hovering a history row for at least 120 ms previews the card as it was at that step; moving off the list or pressing Esc returns at once.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief §4; work log 6 §3 (H2 AMENDMENT); history design brief H2 amendment: Avoids flicker when the mouse passes over rows.
- Check: `historyPanel.mjs`: hover 3 rows (pixels change, banner shows); move off (pixels equal current state).
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: Off in For keeps mode (mark design §1.6). H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-073 · Preview banner; input blocked** — *Designed* (owner: build order: H2, W1) · deduced

- During a history preview a banner reads 'Preview: before “&lt;label>” · &lt;time>. Click the step to go back to it'; piece handles are hidden and viewport input is blocked while the status bar and the rest of the UI stay live.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief §4; work log 6 §3 (H2 AMENDMENT): The user must know they are looking at the past and must not edit it by accident.
- Check: Screenshot of preview with banner; clicks on the viewport do nothing during preview.
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-074 · The preview is read-only** — *Designed* (owner: build order: H2, W1) · deduced

- The history hover preview is read-only and transient: it never changes the project, the undo/redo stacks, the dirty flag, the autosave, the session step marker or the saved history, and any edit, undo, redo, jump or install clears it first.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief §2; work log 6 §3 (H2 AMENDMENT); history design brief H2 amendment: A preview must not create edits or trigger saves.
- Check: Unit test: set/clear preview never marks dirty, never changes past/future, never fires the autosave subscription.
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: Also recorded as: "A history preview never changes the card, its undo/redo lists, the unsaved flag, autosave or the session marker; the newest hover wins, and a 'preparing…' tag shows while it builds." H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-075 · Preview waits for built pieces** — *Designed* (owner: build order: H2, W1) · deduced

- The history hover preview shows the card only once every visible piece at that step is built; until then the current frame stays and a small 'preparing…' tag shows.
- Source: Deduced from U018 (18 Dec); build order: build_plan D9; build order: wave-1 H2 brief §4: A half-built preview would flash wrong pieces.
- Check: `historyPanel.mjs`: hovering a step with changed layers shows the tag, then the preview.
- Evidence: history design (design notes, not in repo). Earlier note 'No History panel, hover preview or split Undo button in the app yet' is obsolete: a History panel and hover preview exist (DOC-246, DOC-247); the 'preview waits for built pieces' behaviour itself is not evidenced.
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-076 · Preview latency** — *Designed* (owner: build order: H2, W1) · deduced

- Previewing a neighbouring history step takes at most 150 ms, and leaving the preview takes at most one frame.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief gates; build order: build_plan D9; work log 6 §3 (H2 AMENDMENT gates); history design gate G8; history design brief H2 amendment: Hover preview must feel instant.
- Check: Measured on the demo card and a heavy card; ≤ 1 frame is provisional until the GPU texture keep request lands.
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-077 · Missing-picture placeholder in history** — *Designed* (owner: build order: H2, W1) · deduced

- A history step whose picture is missing shows 'picture missing' in its row and previews a plain paper placeholder; it never throws.
- Source: Deduced from U015 (18 Dec); U018 (18 Dec); build order: wave-1 H2 brief §4; work log 6 §3 (H2 AMENDMENT): Saved history may reference removed photos.
- Check: Preview a step referencing a removed image: placeholder drawn, no error logged.
- Evidence: history design (design notes, not in repo); `app/src/project/history/file.ts:53` (codec knows which pictures a step needs). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-078 · Keyboard in the History panel** — *Designed* (owner: build order: H2, W1) · deduced

- In the History panel, Up/Down move the highlight and the preview, and Enter or a click jumps the card to that step.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief §4: Keyboard access to history.
- Check: `historyPanel.mjs` Up/Down/Enter and click tests.
- Evidence: history design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. A History panel now exists (`app/src/ui/panels/HistoryPanel.tsx`; see DOC-246, DOC-247), but this row is not claimed as built by it.
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-079 · Two editing modes** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- There are two editing modes: a standard mode and a persistent mode.
- Source: U016, 18 Dec.
- Check: A mode switch offers both modes.
- Evidence: 25 Dec: a card has three answers to "Moving a stuck piece" (leaves no mark, leaves a mark, not allowed): `app/src/state/mode.ts`, `ui/menus/ModeSwitch.tsx`. Tests: `state/__tests__/mode.test.ts`. Not looked at in the running program.
- Note: The finished design uses three on-theme modes: Dry fit, Stuck down and For keeps. The design gives three modes: Dry fit (standard), Stuck down (persistent) and For keeps (the hardcore history mode of U019); see DOC-081.

**DOC-080 · On-theme editing mode names** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- The editing modes get better, on-theme names than 'standard' and 'persistent'.
- Source: U016, 18 Dec. 'try to think of better, on theme, names'.
- Check: The UI uses paper-craft names for the modes.
- Evidence: 25 Dec: the names Dry fit, Stuck down and For keeps are in the code only; on screen the three are now answers to "Moving a stuck piece" (`app/src/state/mode.ts`).

**DOC-081 · Dry fit, Stuck down and For keeps** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The three editing modes are named Dry fit, Stuck down and For keeps; their marks are called 'peel marks'; glue is described as wet, tacky or set (never 'Dry').
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); build order: build_plan D4; build-order decision 4; work log 7 §5 (markdesign); mark design §0, §1.1; mark design open questions Q5: The user asked for on-theme names; one vocabulary across designs avoids clashes (contact used 'Dry', marks used 'setting').
- Check: Grep UI text: modes and glue states use only these words.
- Evidence: 25 Dec: the three modes exist (`app/src/state/mode.ts`), worded on screen as answers to a question, not by these names. The glue words were not audited.
- Note: Pending implementation (markdesign M1-M5). Replaces: U016 working names 'Standard' and 'persistent'; Working names 'Dry fit' / 'Glued down' (work log 6 §1).; Working names 'Dry fit' / 'Glued down' in the mark design brief.
- Note: 19 Dec (U071): new cards start in Dry fit (DOC-245).

**DOC-082 · Persistent mode leaves marks** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- In persistent mode, changes leave marks: taking off or moving a piece leaves residue, like paint residue.
- Source: U016, 18 Dec.
- Check: In persistent mode, moving a glued piece leaves glue residue and torn fibres where it was; in standard mode it leaves nothing.
- Evidence: 25 Dec: moving or deleting a glued piece adds peel marks in the same undo step (`app/src/state/peel.ts`, `model/peelMarks.ts`) and they are drawn (`render/peelBake.ts`, `render/peelDraw.ts`); "leaves no mark" adds none. Tests: `model/__tests__/peelMarks.test.ts`, `state/__tests__/peel.test.ts`.

**DOC-083 · Marks can be switched on and off** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- The user can switch the marks feature on and off.
- Source: U017, 18 Dec. 'this feature' = the marks of persistent mode.
- Check: A toggle shows or hides marks.
- Evidence: 25 Dec: "leaves no mark" stops new marks (`app/src/state/peel.ts`). Marks already on the card stay visible.

**DOC-084 · The mode is the marks switch** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The editing mode is the on/off switch for marks: Dry fit hides every peel mark and all wear on moved pieces, Stuck down and For keeps show them, switching never deletes mark data, and switching back shows identical marks.
- Source: Deduced from mark design §1.2; mark design §6.2 E2; work log 6 §1 item 5 (markdesign ADDED REQUIREMENT): Serves U017 ('enable and disable this feature').
- Check: E2: a Dry fit card is pixel-identical to the same card with its peel data removed; switching back reproduces identical marks.
- Evidence: 25 Dec: in "leaves no mark" no new mark is made (`app/src/state/peel.ts` peelsOfEdit). Missing: existing marks are not hidden.
- Note: A separate 'show marks' switch was rejected as a confusing extra state.

**DOC-085 · Marks can be turned on afterwards** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- Marks can be switched on after the fact, so earlier changes then show their marks too.
- Source: U017, 18 Dec. 'also after the fact'. Needs the mark events to be recorded in both modes.
- Check: Edit with marks off, then switch them on: marks for the earlier moves appear (with a choice of 'from now on' or 'everything since the card was started').
- Evidence: 25 Dec: the answer "Yes, as if glued all along" replays the recorded loose moves (`app/src/state/moveRecorder.ts`, `ui/menus/ModeSwitch.tsx`; `state/__tests__/moveRecorder.test.ts`).

**DOC-086 · Moves recorded in every mode** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Moves, lifts and removals are recorded in every mode, tagged with the mode they happened in, so marks can be turned on after the fact.
- Source: Deduced from mark design §0, §1.2; mark design context ADDED REQUIREMENT; work log 6 §1 item 5: Serves U017 ('also after the fact').
- Check: U14 recorder tests: a Dry fit move creates an event tagged 'd'.
- Evidence: 25 Dec: moves of loose pieces are recorded, at most 200 (`app/src/state/moveRecorder.ts`). Moves in the other modes make marks at once.

**DOC-087 · Switching from Dry fit asks first** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Switching from Dry fit to a marks mode when dry-fit moves exist asks 'No, start from here' (default), 'Yes, as if glued all along · N marks' or 'Keep dry fitting', and hovering 'Yes' previews the marks.
- Source: Deduced from mark design §1.5: Serves U017 ('after the fact').
- Check: E3: dry-fit moves then 'Yes' shows the marks; 'No' shows none.
- Evidence: state/moveRecorder.ts (records the loose pieces' moves per card in memory, capped at 200, fed from withPeels in state/peel.ts; replayAsGlued / withAsGluedMarks replay them with each piece's glue now); the third answer 'Yes, as if glued all along' in ui/menus/ModeSwitch.tsx (confirmBox got an optional extra button, ui/project/overlays.tsx), one undo step 'Peel marks from dry-fit moves'; tests state/__tests__/moveRecorder.test.ts (seen: no, not run in the app). Missing: hover preview and 'N marks' on the button; the recorder is memory-only (not saved, not undone), so it is empty after reopening a card; the 'Count the dry-fit moves too' toggle later (DOC-089).
- Note: '(the most recent 200)' appears only when the uncounted cap was reached.

**DOC-088 · 'Start from here' glues pieces down** — *Met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Choosing 'No, start from here' glues every placed piece down at that moment, so its glue starts setting and the status line says how long (for example 'Glue is setting on 7 pieces: about 3 min').
- Source: Deduced from mark design §1.5; mark design open questions Q3: Truthful reading of U016's persistent mode; tug protection keeps stray clicks from smearing.
- Check: E3 status line; U15 'No, start from here starts clocks'.
- Evidence: 'No, start from here' glues the loose pieces down (ModeSwitch.tsx requestEditMode, fixInPlace; seen: no). Built: model/glueCure.ts (cureFraction, peelStrength, settingSummary), optional LayerBase.gluedAt set by fixInPlace, young joins leave weaker/smaller marks (state/peel.ts ageOf), status line 'Glue is setting on N pieces: about X min' after 'start from here'; tests glueCure.test.ts (seen: no).
- Note: Replaces: Revision 1's 'glue cured long ago' for this choice.

**DOC-089 · Count the dry-fit moves option** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A 'Count the dry-fit moves too' checkbox in the Peel marks section changes the after-the-fact choice later, in both directions.
- Source: Deduced from mark design §1.5; mark design §5.5: Serves U017.
- Check: E3: the checkbox hides and restores the dry-fit marks.
- Evidence: the move recorder (DOC-087, state/moveRecorder.ts) is the data side. Built: Project.dryFitMoves (docForWrite writes the recorder's moves, normalizeDryFitMoves validates/caps 200, unpackProject seeds the recorder), 'Count the dry-fit moves too' checkbox in the confirm dialog (default off), button shows '(N moves)'; tests dryFitPersist.test.ts (seen: no). Not built: the checkbox in a Peel marks section that flips the choice later; hover preview.

**DOC-090 · Mode stored per card** — *Met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The editing mode is stored per card, and an app preference 'New cards start in' (Dry fit, Stuck down or For keeps) defaults to Dry fit.
- Source: Deduced from mark design §1.3; mark design open questions Q10: Serves U016; an app-wide mode would silently change old cards.
- Check: Reopening a card restores its mode; a new card follows the preference.
- Evidence: 25 Dec: `Project.editMode` is saved with the card and "New cards start in" is an app setting, "leaves no mark" by default (`app/src/state/mode.ts`, `ui/dialogs/NewProjectDialog.tsx`; `state/__tests__/mode.test.ts`). Code and tests; not looked at in the running program.

**DOC-091 · Mode changes are undoable** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Switching mode, counting dry-fit moves, tidying and hiding marks are undoable labelled steps, and a strength-slider drag coalesces into one step.
- Source: Deduced from mark design §0 Undo steps; mark design §5.4: Serves U017 ('exports, undo and saved history follow the switch').
- Check: History panel shows 'Stuck down', 'Tidy peel marks', 'Peel marks strength' as single steps.
- Evidence: 25 Dec: changing the answer is a labelled undo step (`app/src/ui/menus/ModeSwitch.tsx`). There is no tidying, hiding or strength slider to undo.

**DOC-092 · Editing-mode switch controls** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The editing mode can be switched from a three-part chip in the status bar and an Edit menu radio group 'Editing — switch any time', both working in all UI themes.
- Source: Deduced from mark design §1.4: Serves U016/U017 discoverability.
- Check: Screenshots in all UI themes.
- Evidence: mark design (design notes, not in repo). Earlier note 'No peel/ code in the app yet' is obsolete: peel code exists (see the Note).
- Note: Started (seen: yes (21 Dec, running app on :8765: Edit menu lists Dry fit / Stuck down / For keeps under 'Editing - switch any time' with the current mode dotted; the status-bar switch lights the mode; Dry fit move of a PVA piece left 0 peel marks, Stuck down left 2 (tear patches at the old spot, faint grey mottle, plausible but pale), For keeps refused the move and the status line said 'that piece is stuck down for good'; the loose-pieces question did not appear because the demo pieces were already glued)): optional `Project.editMode` ('dry-fit' | 'stuck' | 'keeps'; absent = derived from the glue as before) in state/mode.ts; three-part switch in the status bar (ui/menus/ModeSwitch.tsx, a Setting at level simple); each switch is one labelled undo step (DOC-091); the status chip (cardMode) shows the chosen mode. Dry fit: state/peel.ts leaves no marks (DOC-079, DOC-084 partly: marks are not made rather than hidden). Stuck down: marks as before. For keeps: a move of a stuck-down piece is put back and the status line shows the tug warning (state/mode.ts onTug). Tests: state/__tests__/mode.test.ts. Also built (seen: no): Edit menu radio group 'Editing — switch any time' (ui/menus/MenuBar.tsx, same `requestEditMode` as the chip); leaving Dry fit with loose pieces asks 'No, start from here' / 'Keep dry fitting' (confirmBox) and glues the pieces down (fixInPlace; DOC-087/088 partly); 'New cards start in' preference (state/mode.ts getNewCardMode, localStorage `gluesday.newCardsStartIn`, default Dry fit) as a Select at All level in the New card dialog, and startNewCard stores it on the card (DOC-090); zip.ts loads editMode; a refused For keeps move is no longer an undo step (store.ts skips when a tug changed nothing). Missing: the 'Yes, as if glued all along · N marks' answer with hover preview (the recorder and the answer are now built, see DOC-087; a lifted glued piece also marks the piece beneath where they overlap: model/peelMarks.ts beneathMarks, state/peel.ts, state/__tests__/peelBeneath.test.ts; peels and mode round trip through pack/unpack: project/__tests__/peelsFile.test.ts; seen: no), the glue-setting clock line (DOC-088), 'Count the dry-fit moves too' checkbox (DOC-089), tug badge on the piece, nothing drawn for marks, no look in the running app.

**DOC-093 · A piece in your hand is free** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A newly added or just-peeled piece is 'in your hand' until it is put down (click away, Enter or 'Stick down'); while in the hand every edit is free and leaves no marks.
- Source: Deduced from mark design §1.7: Serves U016: placing a new piece must not count as peeling it.
- Check: U14: move → peel → hand → Stick down; edits in hand create no events.
- Evidence: 27 Dec: new pieces start Loose, so placing and nudging them is free until "Fix in place" (UI-114). Missing: the "in your hand" state itself: a piece that was lifted stays glued and peels again at the next move; no "Stick down".

**DOC-094 · Which edits peel, replace or are free** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Moving, nudging, rotating, restacking over an overlap, changing the glue and removing a stuck piece peel it; scaling, flipping, re-cutting and changing paper, shape or lettering replace it (peel the old piece, stick a new one); name, lock, visibility, opacity, height, glue pressure, style and maker changes are free.
- Source: Deduced from mark design §2.1 classification: Serves U016 ('taking off and moving something leaves marks') and the contact design's note that resizing a glued piece is a new print and cut.
- Check: U3 classification tests (flip → replace, pressure free, evenness → reglue, maker free).
- Evidence: 27 Dec: moving, turning, flipping and removing a glued piece leave marks (`app/src/state/peel.ts`). Missing: the split between peeling and replacing; a change of glue, paper, cut or shape leaves nothing (only leaving "Stitched on" leaves holes). A resize dragged past the free band (corner handle, side handle or Size slider) now leaves its mark like a move: one for the whole drag, where the piece lay when it was taken up, in the same undo step; dragged back inside the band it leaves none (`state/peel.ts`; `state/__tests__/peelResize.test.ts`). Before, the marks were only looked for on the first tick of a drag, so such a resize left nothing. Cards saved earlier keep their look: only new edits make marks.
- Note: Resizing inside the 13 % band is free, not a replace (CUT-082).

**DOC-095 · Stuck pieces need a firmer drag** — *Met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A stuck piece starts moving only after the drag passes a glue-dependent threshold (rubber cement 4 px; glue stick, spray, tape 6; foam, glitter glue 8; PVA, hot glue 10; 3 px while wet; 0 in hand, for loose pieces and in Dry fit), and an arrow nudge needs a second press within 1.5 s.
- Source: Deduced from mark design §2.10 (U1); mark design open questions Q7: Serves U016: a stray click must not leave marks.
- Check: E10: one arrow press or a drag just under the threshold leaves the peel data unchanged.
- Evidence: 27 Dec: in "leaves a mark" a drag on a stuck piece moves nothing until the pointer has gone the glue's distance (rubber cement 4 px; glue stick, spray, tape 6; foam, glitter glue 8; PVA, hot glue, stitched 10; 3 while the glue is under half set), and the first arrow press only shows the sign, a second within 1.5 s moves (a held key does not count) (`app/src/state/moveCost.ts`, `ui/viewport/moveWords.ts`; tests `moveCost.test.ts`, `moveWords.test.ts`; headless with a mouse at 1280).

**DOC-096 · Glued moves never refused; they tear** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Moving, rotating or flipping a glued piece is never refused in Stuck down or For keeps; when the predicted tear-through is above 60 % the piece tears (holes in the piece plus deposits on the target), recorded like any other peel outcome.
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); U021 (18 Dec); U034 (18 Dec); build order: build_plan D1; build-order decision 1; work log 7 §3 (integration build-order decisions, markdesign Q8); build order D1 (design notes, not in repo); build-order decision 1 (design notes, not in repo): The user wants every tool always available and frustration to make things rip; refusing an action contradicts that. Replaces the mark design's refusal rule (Q8).
- Check: In Stuck down, drag a long-glued piece whose prediction is > 60 %: the move completes and at least one hole is recorded (M5 test U14 per D1).
- Evidence: 27 Dec: in "leaves a mark" a move is never refused and tears the card where the piece lay. Not as written: the piece itself gets no holes (DOC-123), and For keeps refuses the move, which is what its words on screen say ("not allowed").
- Note: Owners M1, M2, M4, M5 in the build order. Also recorded as: "Moving, rotating or flipping a glued piece is never refused: when tear-through is likely (over 60 % predicted) a 'Peels off / may tear' badge shows beforehand, then the action happens and the piece tears." Replaces: DOC-097 (Refuse moves likely to tear); mark design Q8: refuse move/rotate/flip when predicted tear-through > 60 %; markdesign Q8 default of refusing the peel.; insights_marks M3 / markdesign Q8 'refuse move/rotate/flip above 60 % predicted tear-through'.

**DOC-098 · Tug badge before risky moves** — *Met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Before a risky move of a glued piece, a tug badge reads 'Peels off · may tear' from 30 % predicted tear-through.
- Source: Deduced from build order: build_plan D1; build order: wave-1 M1 brief amendment 1: Since the action is never refused, the user needs a warning before it tears.
- Check: Hover/drag a glued piece with predicted tear-through 30-60 %: badge text shown; below 30 %: no badge.
- Evidence: 27 Dec: a small sign by the piece on hover (a picked piece), at the press, while dragging or turning, and at the first arrow press: "Lifts off clean", "Leaves a mark" or "Will tear the paper" (these words instead of "Peels off · may tear"). It is read from the very code that makes the marks, so it cannot disagree with what then happens (`app/src/state/moveCost.ts`, `ui/viewport/MoveSign.tsx`; `moveCost.test.ts` checks seven glues by four hands). Over a resize handle and the Size slider it first says what a big resize would do ("A big resize leaves a mark"), and past the free band the plain words (`ui/panels/CostZone.tsx`). Not in Dry fit, not for loose or taped pieces. The Layers list's older "may tear" badge is unchanged.
- Note: LIMITS.badgeTearThrough is UI-only.

**DOC-099 · One-time first-tear note** — *Met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The first tear-through of a session shows a one-time, dismissable note ('Glued too long ago to come off clean'), remembered in preferences so it does not show again.
- Source: Deduced from build order: build_plan D1: Explains an unexpected tear once without nagging.
- Check: Cause two tear-throughs: the note shows only for the first; after dismissal and reload it does not show again.
- Evidence: 27 Dec: the first time a move tears, one note after the drag with an Undo button, naming where to switch marks off; remembered in this browser (`gluesday.tearNoteSeen`), gone at the next change of the card (`ui/viewport/moveWords.ts`; `moveWords.test.ts`). Its words are not "Glued too long ago", which is not true of fresh glue.

**DOC-100 · 'Peels off' badges on panel sections** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- While a stuck piece is selected, panel sections whose edits would peel it (glue, cut, paper, size) show a 'Peels off' badge with an explanatory tooltip.
- Source: Deduced from mark design §2.10; mark design §5.2: Serves U016 transparency.
- Check: Screenshot in each UI theme.
- Evidence: 27 Dec: the Position section of a stuck piece says "Moving, turning or a big resize peels it off" (`ui/panels/PropertiesPanel.tsx`; headless at 1280 and 390, Simple and All). No sign on glue, cut or paper: in the program those changes do not peel (see DOC-094).

**DOC-101 · Peel marks panel section** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The Peel marks section (next to Handling marks) offers the mode, a strength slider 0.2-1.5 with Faint, Real (1.0) and Bold ticks, a mark count, four mark groups, 'Count the dry-fit moves too', Tidy all / Bring back all and 'New cards start in'; in Dry fit it dims with an explanation.
- Source: Deduced from mark design §5.5; mark design open questions Q9: Serves U017 ('finer control ... keep the default UI simple').
- Check: Screenshots in all UI themes.
- Evidence: 27 Dec: not built: there is no Peel marks section (mode switch in the status bar and Edit menu only).

**DOC-102 · Marks context menu** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The context menu offers tidying or bringing back marks on a piece or on the card, hiding or showing the marks a piece left, and 'Lift cleanly (no marks)' in Stuck down, shown disabled in For keeps.
- Source: Deduced from mark design §5.6: Serves U017 (per-piece control) and U019.
- Check: U15 tests; UI check.
- Evidence: 27 Dec: not built: the right-click menu has nothing about marks.

**DOC-103 · Truthful peel status and first notes** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The status line after a peel is truthful and outcome-aware (what happened, the glue state, and what undo does in this mode), and a first-time note, an 'In your hand' chip with 'Stick down', a wet-glue droplet badge and a 'Peeled from here' callout for the first 3 peels explain the mode.
- Source: Deduced from mark design §5.1-§5.3: Serves U016 for non-technical users.
- Check: UI screenshots; status text matches predictOutcomes.
- Evidence: 27 Dec: after a move the status line says what happened ("The card tore where it lay. Undo puts it back.", "It left a mark ...", "It lifted off clean."), after a resize past the free band too. In a window under 820 px the status message has a line of its own (before, at 390 px, no status text showed). Missing: the glue state in that line, the "In your hand" chip, the wet-glue badge, the "Peeled from here" callout.

**DOC-104 · Hardcore history mode** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- History has a hardcore mode where Undo adds a new change instead of removing the old one, so glue stains and other marks stay.
- Source: U019, 18 Dec.
- Check: In hardcore mode, undoing a move puts the piece back but the marks from the move remain, and a new history entry is added.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.
- Note: 19 Dec (U071): after leaving For keeps, undo can still go back over those steps (DOC-245).

**DOC-105 · For keeps undo adds a forward step** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- In For keeps, Undo, Redo and history jumps never restore a snapshot: each adds a new forward step that puts pieces back by hand ('Put back: Star', 'Taken off again: Bell'), keeps every old mark and may add new ones.
- Source: Deduced from mark design §1.6; mark design context ADDED REQUIREMENT 2: Serves U019 ('a hardcore mode where undo just adds a change so it doesn't remove glue stains').
- Check: E11: undo of a move leaves marks at both spots and adds 'Put back: …'.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.
- Note: invertPhysically / replayPhysically; later edits to other fields survive.

**DOC-106 · Undoing a delete in For keeps** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- In For keeps, undoing a delete brings the piece back showing the wear of its removal, and it arrives in the user's hand.
- Source: Deduced from mark design §1.6; mark design §2.9: Serves U019 (hardcore undo) with U019/U021 delete damage.
- Check: E11: undo of a delete brings the piece back damaged with the marks kept.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.
- Note: Crumple as a delete manner is phase 2 (Q19).

**DOC-107 · Undo barrier at the For keeps start** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- In For keeps, undo never goes past the step that switched into For keeps, and says so: 'For keeps started here, so undo can't go further back. Switch to Stuck down to undo freely.'
- Source: Deduced from mark design §1.6 barrier: Makes U019's hardcore mode consistent with U017.
- Check: E11 barrier message.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-108 · Back to Stuck down undoes freely** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Switching from For keeps back to Stuck down is a labelled history step after which ordinary undo can walk back over the For-keeps steps, marks included.
- Source: Deduced from mark design §1.2; mark design open questions Q2: Serves U017 ('enable and disable ... also after the fact') for the hardcore level.
- Check: E11: after switching to Stuck down, ordinary undo walks back over the For-keeps steps.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.
- Note: Open question for the user: whether 'For keeps' should stay fixed even after leaving it.

**DOC-109 · No hover preview in For keeps** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- In For keeps the History panel's hover preview is off with the tooltip 'For keeps: going back puts pieces back by hand, so there is no preview.', and clicking an older entry puts back every later change as one step ('Put back 5 changes').
- Source: Deduced from mark design §1.6; mark design open questions Q13: Reconciles U018 (hover preview) with U019 (hardcore mode).
- Check: U17 jump picks; UI check of the tooltip.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-110 · For keeps undo pace** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- In For keeps, holding Ctrl+Z makes one step (key auto-repeat ignored) and separate presses run at most 4 steps per second.
- Source: Deduced from mark design §1.6 pace; mark design open questions Q14: Serves U019 without shredding a card in a second.
- Check: E11: holding Ctrl+Z makes one step; rapid presses ≤ 4 steps/s.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-111 · Weakest-link peel per cell** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Lifting a stuck piece decides per 0.25 mm cell the weakest link among clean release, residue, film split, coating pick, fibre tear, remnant and tear-through, reproducing the physics table rows (for example cured PVA printer on cardstock 71/4/26 % fibre tear/remnant/tear-through; glossy base 96 % clean; tissue piece 100 % tear-through).
- Source: Deduced from mark design §2.4; mark design §6.1 U1: Serves U016 ('leaves marks like paint residue').
- Check: U1: 11 exact table rows, 2 pinned tape rows, C6/C6b statements.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-112 · Peel marks spatial structure** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel marks have a natural spatial structure: no torn islands under 1 mm², mean torn island ≥ 4 mm² when ripped, the first 3 mm from the starting corner tearing ≥ 1.3x as much as the rest, and the rendered outcome mix within ±max(6 points, 0.5x) of the per-cell distribution.
- Source: Deduced from mark design §2.4.1 (R2); mark design §6.3 C13: Quality bar for U016 marks against real photos.
- Check: C13 / U13b spatial statistics against the 23 label-tear and album-remnant photos.
- Evidence: mark design (design notes, not in repo). Started (not seen): the card draws fibre-tear marks as ragged islands from smooth noise (render/peelBake.ts); none of the numeric structure bars (island area, start-corner bias) is built or measured.

**DOC-113 · Peel marks follow the grain** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel marks follow paper grain: on papers with anisotropy ≥ 0.5 torn islands have aspect ≥ 1.5 along the base grain, the lifted piece tears along its own grain, and fibre tear is up to 20 % easier along the fibres.
- Source: Deduced from mark design §2.4.2; mark design context ADDED NOTE 3: Serves U020 (orientation-dependent paper) within U016's marks.
- Check: C13 grain aspect; grainTearFactor unit test.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-114 · Torn paper colours are physical** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Torn-paper colours are physical: dyed-through paper tears lighter in the same hue (5-15 % toward white, matte, with whiskers); white and printed paper show the core colour below 20 µm and lose the print deeper than 30 µm.
- Source: Deduced from mark design §2.4.3; mark design §6.3 C5a, C5b: Quality bar for U016.
- Check: C5a/C5b against the 23 label-tear, stamp-ghost, postcard and sticker-tear photos.
- Evidence: mark design (design notes, not in repo). Started (not seen): torn pulp bakes as a slightly warm pale factor over the lit card (a pale tear over white card changes nothing); no per-paper tint, no print-depth rule, no whiskers.

**DOC-115 · Glue residue tints** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Glue residue has per-glue tints: fresh glue stick darkens 2-5 % and PVA 3-8 % with the blue drop ≥ the red drop, aged ghosts match the measured stamp-ghost colours, residue on dark bases reads as a light haze (up to 5 %), and on glossy bases it halves the gloss.
- Source: Deduced from mark design §2.4.3 residue; mark design §6.3 C1, C2: Quality bar for U016 ('residue').
- Check: C1 aged ghost colour (R 0.83-0.95, G 0.72-0.89, B 0.61-0.81); C2 fresh residue ranges.
- Evidence: mark design (design notes, not in repo). Started (not seen): residue bakes 2-5 % darker with blue dropping most; no per-glue tints, aged ghosts, dark-base haze or gloss halving.
- Note: C2 is an inference until a home photo shoot (Q6).

**DOC-116 · Peel mark outline matches the piece** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A peel-mark outline matches where the piece was: IoU ≥ 0.95, edge error ≤ 0.2 mm and rotation error ≤ 0.3°.
- Source: Deduced from mark design §6.3 C3: Quality bar for U016 ('leaves marks where it was').
- Check: C3 against the 23 tilted yellow stamp ghost.
- Evidence: mark design (design notes, not in repo). Started (not seen): marks are drawn from the mark box + rotation with ragged edges (up to about 1 mm for fibre-tear); IoU / edge-error / angle never measured.

**DOC-117 · Glue residue tide line** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Glue residue shows a tide line: a rim 1-2 mm wide, 1.4-2.4x the interior darkening.
- Source: Deduced from mark design §6.3 C4: Quality bar for U016.
- Check: C4 against the dark tide-line stamp ghost.
- Evidence: mark design (design notes, not in repo). Started (not seen): residue bakes a darker tide line along its edge (about 1.5 mm, up to 2.9x the interior); not measured against the 1.4-2.4x bar.

**DOC-118 · Peeling from coated bases** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- On coated bases a glue stick lifts ≥ 90 % clean (gloss ghost only), while cured PVA picks the coating off over ≥ 50 % of the area as crisp white flakes.
- Source: Deduced from mark design §2.4 rows; mark design §6.3 C6, C6b: Serves U016 (marks depend on the papers involved).
- Check: C6/C6b against the price-sticker-on-coated-cover photo.
- Evidence: 25 Dec: coated or stiff paper loses least fibre (`app/src/model/peelMarks.ts`). Missing: picking of the coating.

**DOC-119 · Torn remnants are fibrous** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Remnants and torn bits left behind are fibrous (coverage 0.4-0.85) with hard ragged edges 0.1-0.5 mm, a white core rim and whiskers, in the piece's own face colours.
- Source: Deduced from mark design §2.4.3 deposits; mark design §6.3 C7: Quality bar for U016.
- Check: C7 against the album-remnant and poster-tear photos.
- Evidence: 25 Dec: torn places have fibrous fringes and whiskers (`app/src/render/peelBake.ts`). Missing: remnants in the piece's own colours.

**DOC-120 · Lifting tape corners** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Lifting tape corners leaves ≥ 85 % clean when done carefully, tears base fibres when ripped, and leaves yellowish adhesive when aged.
- Source: Deduced from mark design §2.4 tape (R7); mark design §2.5; mark design §6.3 C9: Serves U016 for tape.
- Check: C9: corner stains about 0.89/0.85/0.75 aged; careful ≥ 85 % clean.
- Evidence: mark design (design notes, not in repo). Started (not seen): tape scars draw as pale scuffed squares at the corners; no careful-vs-ripped split, no aged yellow adhesive.

**DOC-121 · Lifting foam pads** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Lifting a cured foam pad splits the foam, leaving crumbs over 30-70 % of the bonded area as islands streaked along the peel.
- Source: Deduced from mark design §2.5; mark design §6.3 C10: Serves U016 (foam-pad leftovers).
- Check: C10 (shape only; the reference is mood-only).
- Evidence: mark design (design notes, not in repo). Started (not seen): a foam scar draws as one faint pale scuffed rectangle; no crumb islands.

**DOC-122 · Dents from lifted pieces are subtle** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The dent a lifted piece leaves changes luminance by at most 2 %.
- Source: Deduced from mark design §6.3 C11: Quality bar for U016 (edge marks), kept subtle without a real reference.
- Check: C11 measurement.
- Evidence: mark design (design notes, not in repo). Missing: lifted pieces leave no dent (the peel texture changes colour only, the card height is untouched).
- Note: No real reference yet (gap); a home photo shoot is proposed (Q6).

**DOC-123 · Peeled pieces carry damage** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A peeled piece carries damage: curl lift, pinched corners, a little extra lift from spent glue, and holes where it tore through, with total lift capped at 0.6; the hole area on the piece equals the deposit area on the base within ±10 %.
- Source: Deduced from mark design §2.9; mark design §6.2 E9: Serves U016 ('the piece itself may carry damage').
- Check: U16 damage tests; E9 hole area.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-124 · Peel front curl radius** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A peel animates as a cone or cylinder warp whose front radius is R_front = max(sqrt(B/(2G)), R_support(care)) within ±20 % (printer paper 2.35 mm at G 20 J/m², 1.05 mm at 100, 0.66 mm at 250); care can only make it larger.
- Source: Deduced from U016 (18 Dec); U023 (18 Dec); `PAPER_MECHANICS.md` §9, §12 change 12; insights_marks M1 (research notes, not in repo); insights_motion U1 (research notes, not in repo); build order D15: M1 W1 (design notes, not in repo); work log 7 §5 (mechresearch top 10, item 9); build order: build_plan D15 M1; build order: wave-1 M1 brief insight M1: Peel-front radius follows from stiffness and glue (Kendall-type balance); replaces a care-only formula.
- Check: M1 gate: radius within ±20 % at G 20/100/250; no radius below sqrt(B/2G) at any care level.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.
- Note: Replaces: markdesign R_front = 3·10^c·(1 + 3·stiffness) mm.

**DOC-125 · Stop-start peels leave creases** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A peel that stops and restarts leaves one crease line across the removed piece per stop; a steady peel leaves an even curl only.
- Source: Deduced from U016 (18 Dec); insights_marks M2 (research notes, not in repo); build order: wave-1 M1 brief insight M2: Surface strain at the front (2-5 %) exceeds the kink threshold.
- Check: M2 gate.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.
- Note: Curl radius of a removed piece still needs a real photo.

**DOC-126 · Narrow parts tear through** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- When a glued piece is peeled, moved or ripped, parts narrower than W\* = 2γ_t/Z (about 5-20 mm for nominal glue) tear through while wider parts peel, split or delaminate: parts under 3 mm tear through in ≥90 % of seeded trials and parts over 30 mm tear across their whole width in ≤10 %.
- Source: Deduced from U016 (18 Dec); U021 (18 Dec); U023 (18 Dec); `PAPER_MECHANICS.md` §0 item 9, §9, §12 change 12; insights_marks M3 (research notes, not in repo); insights_motion U2 (research notes, not in repo); build-order decision 10; build order: wave-1 M1 brief insight M3; work log 7 §5 (mechresearch top 10, item 9): Letters, thin arms and strips snap off; wide areas lift (Kruglova 2011 derived).
- Check: M3/U2 gates over seeded trials using the local width map.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.
- Note: build-order decision 10 quotes W\* 2.5-10 mm; the review-checked research gives 5-20 mm nominal (3-30 mm range). Also recorded as: "Strips narrower than about 5-20 mm tear through instead of peeling, and torn flaps taper at 8-25°."

**DOC-127 · Peel tears form tongues** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A flap torn while peeled narrows into a triangular tongue: half-angle 8-25° on printer paper at a 90° peel (wider with stronger glue, narrower with weak or wet glue) and length within ±30 % of W/(2·tan θ) (31-52 mm for a 20 mm piece); the piece gets a V-notch and the base keeps the complementary island with torn fringes.
- Source: Deduced from U016 (18 Dec); U023 (18 Dec); `PAPER_MECHANICS.md` §9, §12 change 12; insights_marks M4 (research notes, not in repo); insights_motion U2 (research notes, not in repo); build order: wave-1 M1 brief insight M4: Kruglova 2011 tapering tear; replaces blob-shaped torn regions.
- Check: M4 gate on seeded trials.
- Evidence: 25 Dec: torn islands are longer along the pull than across it (`app/src/render/peelBake.ts`).

**DOC-128 · Peel mixed-failure zone** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel failure moves from mixed to full paper failure over D_t = 3-35 mm from the start corner (shorter for faster peels), with fibre-tear islands of 2-20 mm inside it; a per-piece direction flag can flip the outcome near the critical rate.
- Source: Deduced from U016 (18 Dec); U023 (18 Dec); insights_marks M5 (research notes, not in repo); `PAPER_MECHANICS.md` §9; build order: wave-1 M1 brief insight M5: Zhao 2005 peel measurements; replaces a ±20 % grain-sign bias.
- Check: M5 gate: D_t in range, shorter at faster peel; flipping the flag near the critical rate changes the outcome class in ≥50 % of trials.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.
- Note: Zhao's 2.57 peak/steady ratio is unconfirmed. Replaces: markdesign ±20 % grain-sign bias.

**DOC-129 · Tears start at flaws** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Tears start at flaws: a peel crossing a cut, slit, knife score, fold or crumple crease switches to paper failure at that line in ≥80 % of seeded trials.
- Source: Deduced from U023 (18 Dec); insights_marks M6 (research notes, not in repo); `PAPER_MECHANICS.md` §5.1 (cut edges start peeling); build order D15: BuiltPiece.flaws (design notes, not in repo); build order: build_plan D15 M6, W5 M3b gates: Bikerman 1961 via Zhao: a surface cut switched a clean peel into paper failure.
- Check: M6 gate.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-130 · Remnant thickness and fringe** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel remnants and torn deposits have torn edges with the paper's own fringe length from the paper table, and a remnant is about one fibre layer thick (about t/10: 0.01 mm printer paper, 0.03 mm card).
- Source: Deduced from insights_marks M8 (research notes, not in repo); `references/23-peel-residue-marks/NOTES.md`: Peel marks (Stuck down / For keeps) must look like real fibre-tear residue.
- Check: M8 gate: remnant edges use tearFiberMm of the paper; longer/denser fringe across the grain on newsprint and wrapping.
- Evidence: mark design (design notes, not in repo). Missing: no remnant thickness or fringe.

**DOC-131 · Peel marks are deterministic** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel marks are deterministic: each event stores its seed, noise is seeded by event seed and target millimetres, baking is byte-identical across runs and between worker and main thread, and undo, redo and reload give a hash-identical canvas.
- Source: Deduced from mark design §2.8; mark design §6.1 U13; mark design §6.2 E1: Serves U017 (marks come back identical) and the determinism rule.
- Check: U13; E1.
- Evidence: mark design (design notes, not in repo). Started (not seen): marks are plain data seeded by hashSeed(layer seed, layer id, glue, event, i); same inputs give equal marks (peelMarks.test.ts). Missing: no baking, so no pixel-identity test.

**DOC-132 · Peel event caps** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A card keeps at most 1000 peel events or 400 KB and at most 200 uncounted dry-fit moves; visible marks are never dropped by compaction, and when the cap is reached the status says so once.
- Source: Deduced from mark design §3.6; mark design §3.4 step 7: Serves U017 ('mind data growth').
- Check: U12 compaction tests.
- Evidence: mark design (design notes, not in repo). Started (not seen): capPeels keeps the strongest 1000 marks (PEEL_MAX), applied on write and on load (normalizePeels). Missing: the 400 KB cap, the dry-fit move cap and the one-time status.

**DOC-133 · Sharing drops private peel data** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- 'Download a copy without history' drops uncounted and pending peel events and the hand, put-down and wet records, but keeps counted marks because they are part of the look.
- Source: Deduced from mark design §3.7 sharing: Serves U015 sharing and privacy with U016.
- Check: U18 stripForShare test.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-134 · Exports wait for peel bakes** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Exports, thumbnails and the harness wait for peel bakes, so the exported image equals the viewport in all three modes and a Stuck down card with marks differs from its Dry fit render.
- Source: Deduced from mark design §4.4; mark design §6.2 E4, E4b: Serves U017 ('exports follow the switch').
- Check: E4, E4b.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-135 · Final history labels for peels** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- History labels for peel actions are final when pushed ('Move, peeled off', 'Move, in wet glue', 'Delete, peeled off', 'Put back: Star') and read the same in the undo tooltip, History panel, crash note and saved history.
- Source: Deduced from mark design §3.4 step 5; mark design §5.4: Serves U018 and U015 with U016.
- Check: E6 labels in History and in the crash note.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-136 · New marks take the current aging** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- New peel marks take the card's current aging at once and do not age with wall-clock time.
- Source: Deduced from mark design §2.4.3 residue: Determinism of U016 marks.
- Check: A mark made on an aged card renders aged immediately; re-rendering later gives the same pixels.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.

**DOC-137 · Export shows wet glue as seen** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Export renders wet glue as seen by default; the export dialog may offer an unchecked 'Let the glue set first' option.
- Source: Deduced from mark design §5.7; mark design open questions Q4: Serves U016 export behaviour.
- Check: Export of a freshly glued card shows wet glue unless the option is ticked.
- Evidence: mark design (design notes, not in repo). Missing: this row's own behaviour has no evidence yet. Peel code now exists in the app (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`), but this row is not claimed as built by it.
- Note: Optional; needs the export dialog owner's agreement.

**DOC-138 · Dry fit gets nothing from peel code** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- On a Dry fit card the peel code adds nothing: a contact preset render is pixel-identical with and without the peel feature.
- Source: Deduced from mark design §6.2 E12: Keeps U017's off state truly off.
- Check: E12 contact parity.
- Evidence: mark design (design notes, not in repo). Started (not seen): a Loose piece (glue none) leaves no peel mark and the project has no peels key (peel.test.ts). Missing: the pixel-identical render check, nothing renders peels yet.

**DOC-139 · Peel marks baked in a worker** — *Partly met* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel marks are baked in a worker and drawn by their own render-peel shader program.
- Source: Deduced from work log 7 §5 (markdesign): render-piece is at its compile cap; baking off-thread keeps editing smooth.
- Check: A render-peel program exists; peel bake runs in the worker pool.
- Evidence: mark design (design notes, not in repo). Started (seen in a headless look): render/peelBake.ts bakes all project.peels into a small card-sized RGBA texture on the CPU (4 texels/mm, long side at most 1024), keyed by a hash of the marks + card size and drawn as a multiply over the card by its own tiny program (render/shaders/peel.ts, no sample added to the piece shader); no peels draws nothing (frame unchanged). Tests: render/__tests__/peelBake.test.ts. Missing: it bakes on the main thread, not in a worker; no pixel-identical render check; Dry fit parity not rendered.

**DOC-295 · A move is true to its sign even when it snaps** — *Met* (owner: this session) · deduced

- A drag that snapping holds at the piece's own place does not count as its first step, so the marks are made when the piece really leaves.
- Source: 27 Dec, building DOC-098: marks are made on the first step of a drag only, and a first step snapped back to nothing used it up.
- Check: Drag a stuck piece that sits on a guide line.
- Evidence: `applyMove` in `ui/viewport/Viewport.tsx` leaves the card alone until the pieces have left. No test of its own.

**DOC-140 · Rips can leave a glued scrap** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- **Changed by the owner, 22 Dec** (pieces "sometimes rip a bit and sometimes rip in half where a second peel is done"): a small rip is a bite at the far corner (5 to 7 % of the piece) that stays stuck while the piece leaves with a torn edge, and is taken by a second short pull; a rip in half takes a second peel and lands as two scraps. The desk keeps what came off: the bitten outline or the two halves with their torn edge (fx/torn.ts, shared with the animation), the halves beside each other and turned opposite ways (desk/torn.test.ts). Pen writing and drawing is ink: it goes with the paper it lies on and leaves no scrap of its own. About 1 in 4 small and 1 in 8 in half for a glued ordinary piece; never for loose pieces, removable or fresh glue, or God-like (fx/tear.ts, tear.test.ts). No scrap is left glued on the card. A removal that tears also leaves one fibre-tear peel mark where it tore (model/peelMarks.ts tornMark, state/peel.ts). Of several pieces deleted together the 4 largest move and the rest fade.
- 22 Dec, landing: the desk scrap starts as the last frame of the delete (side, size, mirroring, place, turn, outline, pen lines drawn on the piece), swapped in one frame with no cross-fade (desk/torn.test.ts; headless stills). Not yet on the scrap: the layered torn edge of cut/tornLine.ts and the piece's embossed detail.

- In glued modes a rip can leave a scrap glued on the card (5-45 % of the piece's area); the scrap then is a mark: it stays in every glued mode, and the scrap that flies off, the hole in the piece and the marks on the card always agree (one shared 'stayed on the card' test).
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); UI motion design §1.4.1, §1.9: Delete animation and peel marks must tell the same story.
- Check: G-D6 scrap share within 7 points of sf; visual check that scrap and hole match.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`.  Missing: the scrap is not kept as a mark.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-141 · Peel curl starts where marks start** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- The curl of a peeled piece starts at the same corner where its peel marks start.
- Source: Deduced from U016 (18 Dec); UI motion design §1.9: Animation and marks must agree.
- Check: Visual check: curl origin equals mark origin.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`.  Missing: marks store no start corner; it is derived from the peel mark seed.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-142 · Delete animations rip, bend, crumple** — *Met* (owner: build order: L1-L3, UI design) · user

- Deleting a piece plays an animation showing it ripped, bent or sometimes crumpled as it is removed.
- Source: U019, 18 Dec. The user wrote 'bendt' (bent) and 'crumbled' (crumpled).
- Check: Deleting pieces shows rip, bend and (less often) crumple animations.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.
- Note (partial, seen: no): only the Layers panel row exit is built: a deleted row leaves the store at once and the list keeps an inert, faded, collapsing copy for the out token (useExitList in LayersPanel.tsx; layerRowExit.test.ts). The card piece rip/bend/crumple overlay and desk scraps (DOC-185 to DOC-206) are not built.

**DOC-143 · Two-stage delete animation** — *Met* (owner: build order: L1-L3, UI design) · deduced

- A delete has two animated stages: removal from the card (lift, peel from a corner, bend and spring off, or rip into 2-4 parts) and disposal (laid aside on the desk, crumpled into a ball and tossed, torn up, or flicked away).
- Source: Deduced from U019 (18 Dec); UI motion design §1.2 (design notes, not in repo): Concrete form of 'ripped or bent and sometimes crumpled when removed'.
- Check: Each removal/disposal kind seen in delete recordings.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Owner: UI design, roles FX-CORE, FX-OVERLAY, FX-WATCH (build order L1-L2). Undo and For keeps parts must agree with the mark design.

**DOC-144 · Delete behaviour per mode and paper** — *Met* (owner: build order: L1-L3, UI design) · deduced

- In Dry fit a deleted piece simply lifts off flat (no deformation) and is never ripped at the card; in glued modes flexible pieces peel, stiff or small pieces (cardstock, photo, under 15 mm, God-like care) bend, and pieces whose glue holds better than the paper rip.
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); UI motion design §1.2-§1.3: Removal must agree with the editing mode, glue and paper.
- Check: Gate G-D4: Dry fit calm lift+aside ≥ 97 %, never rips; G-D3 tissue/cardstock behaviour.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-145 · Delete outcome probabilities** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Changed 22 Dec (DOC-140): a calm Weekend crafter, printer paper and glue stick is now about 60 % neat, not 86 %. When the desk has recorded the delete, the animation takes the manner and the place from it.

- Delete outcome probabilities combine paper and glue, glue state, skill/care, tidiness, editing mode, pace, frustration and a seed, using the formulas in the motion contract.
- Source: Deduced from U019 (18 Dec); U021 (18 Dec); UI motion design §1.3: The user asked for randomness plus pace and frustration effects on top of physical behaviour.
- Check: Sampled table matches the contract (e.g. calm Weekend crafter, printer paper, glue stick: 86 % neat).
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-146 · Tissue rips; card rarely crumples** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Changed 22 Dec (DOC-140): tissue still rips at least 90 % of the time, except God-like (never); "leaves a scrap at least 70 %" no longer applies.

- Glued tissue rips at least 90 % of the time and leaves a scrap at least 70 %; cardstock crumples at most 30 % even when wild and bends rather than peels.
- Source: Deduced from U019 (18 Dec); UI motion design §1.6, gate G-D3: Paper character drives the delete.
- Check: G-D3.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-147 · Delete animations are random** — *Met* (owner: build order: L1-L3, UI design) · user

- Delete animations have randomness.
- Source: U021, 18 Dec.
- Check: Deleting the same piece twice gives different animations.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-148 · Every delete animation varies** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Every delete animation varies: peel corner and pull direction, curl radius, lift angle, rip path and part count, scrap size and shape, crumple tightness and creases, toss direction, spin, distance and bounce, and ±8 % timing per stage.
- Source: Deduced from U021 (18 Dec); UI motion design §1.4: 'Delete animations should also have randomness to them.'
- Check: Two deletes of identical pieces in different actions look different.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-149 · Delete randomness seeded and stored** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Delete randomness is seeded per action (never by the clock): replaying the same action (redo, saved history, For keeps damage) gives exactly the same outcome, and the chosen outcome (about 40 bytes) is stored with the step.
- Source: Deduced from U015 (18 Dec); U021 (18 Dec); UI motion design §1.3, §1.2; UI design context ADDED REQUIREMENT randomness: Undo/redo and saved history must reproduce what was seen.
- Check: G-D1: same input gives same outcome, timeline, tear field, toss; no Math.random or Date.now in fx/.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`.  Missing: outcomes are kept in memory by step id, not saved in the file.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-150 · Estimate the user's frustration** — *Met* (owner: build order: L1-L3, UI design) · user

- The app estimates the user's frustration level.
- Source: U021, 18 Dec. From interaction signals (e.g. rapid undos, repeated deletes).
- Check: A frustration estimate exists and rises under frantic simulated input.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Design decision: in memory only, never saved, can be turned off, no meter, never punishes. Undo and For keeps parts must agree with the mark design.

**DOC-151 · Estimate the user's pace** — *Met* (owner: build order: L1-L3, UI design) · user

- The app estimates how quickly the user is working.
- Source: U021, 18 Dec.
- Check: A pace estimate exists and rises with faster input.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-152 · How pace is estimated** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Pace is estimated locally as a smoothed 0..1 value from time between edits (0.5 s reads as 1, 6 s as 0), delete bursts, fast flicks over 2 500 px/s and quick select-then-act.
- Source: Deduced from U021 (18 Dec); UI motion design §1.5: 'Estimate ... how quick they are doing things.'
- Check: Mood traces M1-M2 (brisk work gives pace ≥ 0.55).
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-153 · How frustration is estimated** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Frustration is estimated locally as a saturating 0..1 value from cheap heuristics with documented weights: deleting soon after placing, repeated deletes or re-cuts of the same kind, undo bursts, undo/redo flip-flops, rage clicks, erratic pointer movement (hover only), moving a piece back and forth, quickly closing error notes, and error/warning toasts.
- Source: Deduced from U021 (18 Dec); UI motion design §1.5: 'Try to estimate frustration level of the user.'
- Check: Mood trace M3: quick deletes, an undo burst and rage clicks give frustration > 0.6; recorded DOM-event replays.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-154 · Frustration decays** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Frustration decays: half-life 40 s with the window focused (15 s hidden), and each calm edit multiplies it by 0.96, so a minute of calm work leaves under 0.4 of a peak and two minutes under 0.15.
- Source: Deduced from U021 (18 Dec); UI motion design §1.5: Mood should fade with a minute or two of calm work.
- Check: Mood trace G-M4.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-155 · Frustration raises the rip chance** — *Met* (owner: build order: L1-L3, UI design) · user

- Higher frustration raises the chance of ripping, crumpling and similar delete animations.
- Source: U021, 18 Dec.
- Check: With frustration high, rip or crumple happens measurably more often than at calm.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-156 · Pace raises the rip chance** — *Met* (owner: build order: L1-L3, UI design) · user

- A faster pace raises the chance of ripping, crumpling and similar delete animations.
- Source: U021, 18 Dec.
- Check: With pace high, rip or crumple happens measurably more often than at slow pace.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-157 · Calm deletes neat; frantic ones messy** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Changed 22 Dec (DOC-140): rips count against "neat", so the 80 % now applies to loose pieces and to the disposal of pieces that do not rip.

- A calm Weekend crafter's deletes are neat (lift/peel/bend then aside) at least 80 % of the time, the chance of a neat delete never rises with pace or frustration, and a fast, frustrated user gets messy deletes at least 50 % of the time.
- Source: Deduced from U021 (18 Dec); UI motion design §5 gate G-D2: Testable form of 'both should increase chance of ripping, crumbling'.
- Check: G-D2 on a 5 × 5 pace × frustration grid.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-158 · Rips advance in jumps** — *Met* (owner: build order: L1-L3, UI design) · deduced

- A rip's crack tip advances in jumps (size distribution about s^−1.5·exp(−s/ξ), ξ growing from about 0.5 to 10 mm as the rip commits) with waits, then a final fast run: the largest 10 % of per-frame advances carry ≥40 % of the torn length and at least one wait of ≥2 frames occurs; pace and frustration scale ξ and shorten the waits.
- Source: Deduced from U021 (18 Dec); insights_motion U3 (research notes, not in repo); `PAPER_MECHANICS.md` §12 change 13: Real cracks move in avalanches (Santucci 2004/2006); U021 ties rips to pace and frustration.
- Check: U3 gate on recorded frames.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: [style]: the data are creep tests on dry paper; thresholds [E]. Undo and For keeps parts must agree with the mark design.

**DOC-159 · Mood never punishes** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Mood never punishes: it never deletes more than asked, never slows anything (energetic deletes are faster), never blocks input, shows no meter or message, and changes only how removing looks (and, via stored care, glued-mode marks and For keeps damage, capped at a care drop of 0.28).
- Source: Deduced from U021 (18 Dec); UI motion design §1.5, O17; UI design context Never punish; work log 7 §3 (uidesign context): Effect is purely visual and friendly.
- Check: G-U1: clicks, drags and undo during a 6-piece delete land in the same frame as without fx.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`.  Missing: "same frame" is not measured.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-160 · Mood kept in memory only** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Pace and frustration live in memory only: they are never saved in card files, history, autosave or crash dumps and never sent anywhere; at most one coarse debug log line per delete (values rounded to 0.1, no ids, names or positions), none when the setting is off.
- Source: Deduced from U021 (18 Dec); UI motion design §1.5, gate G-U3; UI design context Privacy and control; work log 7 §3 (uidesign context): Mood estimation is sensitive; keep it local and transient.
- Check: G-U3: grep of saved files, autosave, history, crash dumps and network after a mood trace finds no mood value.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-161 · Lively paper setting** — *Met* (owner: build order: L1-L3, UI design) · deduced

- A 'Lively paper' setting (on by default) lets the user turn off the mood influence, with friendly, non-judgemental wording that never uses the word 'frustration'; with it off the outcome is exactly independent of mood.
- Source: Deduced from U021 (18 Dec); UI motion design §1.5, §1.14, gate G-D5; work log 7 §3 (uidesign context): User control over a behaviour-tracking feature.
- Check: G-D5; View ▸ Paper motion menu text review.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-162 · The UI ignores mood** — *Met* (owner: build order: L1-L3, UI design) · deduced

- The UI never reacts to the pace/frustration estimate; only delete animations do.
- Source: Deduced from U021 (18 Dec); UI design §12 Q11, §13: Never punish the user.
- Check: craftStore has no mood input.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-163 · Animate removing pieces setting** — *Met* (owner: build order: L1-L3, UI design) · deduced

- An 'Animate removing pieces' setting (on by default) replaces delete animations with a 90 ms fade; outcomes are still chosen and stored so marks and For keeps damage do not depend on the viewing preference. Both Paper motion settings are app preferences, never stored in a card.
- Source: Deduced from U019 (18 Dec); UI motion design §1.14: Choice for users who dislike motion, without changing the card.
- Check: Setting off: fade only; marks unchanged.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-164 · Delete animations in physical sizes** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Delete animations use physical sizes in mm (curl radius, tear fringe, crumple crease spacing and ball size, scrap size), so large and small pieces curl and crumple differently.
- Source: Deduced from U026 (18 Dec); UI design context ADDED NOTE scale; UI motion design §1.4; work log 7 §3 (uidesign context: scale); insights_motion intro (research notes, not in repo); uidesign brief scale note (design notes, not in repo): Effects depend on physical scale.
- Check: Ball diameter about 36 mm × (L/212)^0.8: a 60 mm piece ≈ 13 mm ball, A4 ≈ 36 mm; under 25 mm a soft wad.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-165 · Rips and crumples follow the grain** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Rips tear straighter along the paper's grain and more raggedly across it (newsprint and wrapping paper torn across the grain show a 2.5 mm sawtooth); crumple creases are biased toward the grain; torn rims show the paper's white core and fibres from the same paper data as cut edges.
- Source: Deduced from U020 (18 Dec); UI motion design §1.4.1; UI design context ADDED NOTE anisotropy: Paper anisotropy applies to delete animations.
- Check: Test 'newsprint cracks run closer to the grain than foil'.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-166 · Closed-form paper animations** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Delete, peel, rip, crumple and fold animations are closed-form (pose warps, rigid hinge rotations) running at 60 fps in WebGL2; no physical cloth or paper simulation is used.
- Source: Deduced from U019 (18 Dec); insights_motion intro (research notes, not in repo); `PAPER_MECHANICS.md` §11: Physical paper simulators cost 0.1-170 s per frame (Narain 2013, Pfaff 2014, Schreck 2015).
- Check: Recorded animations hold 60 fps on the RTX 3080.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`.  Missing: drawn on a 2D canvas, not WebGL2; 60 fps is not measured.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-167 · Crumpled ball size law** — *Met* (owner: build order: L1-L3, UI design) · deduced

- A crumpled piece's ball diameter follows d = 36 mm × (L/212 mm)^0.8 for L ≥ 66 mm and d = 14 mm × (L/66 mm) below, times a tightness of 0.75-1.25 (up to 2.0 for casual, low-pace crumples), within ±25 % at L = 30, 100 and 300 mm, with d(30)/d(100) 0.30-0.35; after the squeeze the ball does not spring back (≤5 % change, none after 0.3 s).
- Source: Deduced from U019 (18 Dec); `PAPER_MECHANICS.md` §1.2, §8, §12 change 13; insights_motion U5 (research notes, not in repo); insights_marks M10 (research notes, not in repo); build order D2 (FX-CORE owns the crumple law); work log 7 §5 (mechresearch top 10, item 10); build order: build_plan D2; build-order decision 10 (research insight M10): Leal & Gomes 2022 (crossover at 66 mm); U019 crumple delete animation and workspace balls.
- Check: U5 gate on recorded frames.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Check against the crumple ground-truth photo with a 5 mm grid before choosing the tightness. Undo and For keeps parts must agree with the mark design. Replaces: single power-law ball size d ∝ L^0.8 (before the reviewer's correction).

**DOC-168 · Flattened crumple facets** — *Met* (owner: build order: L1-L3, UI design) · deduced

- A flattened crumpled piece shows facets like real paper: ≥30 % triangles, 4.0-4.8 corners per facet and σ(ln area) ≥0.9.
- Source: Deduced from `PAPER_MECHANICS.md` §0 item 7, §8, §12 change 10; insights_marks M10 gates (research notes, not in repo): Andresen 2007; today's Voronoi bake gives about 6 corners, 0 % triangles and σ 0.22.
- Check: M10 gate on the crumple bake.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Found 23 Dec: the damage saved with a piece is `fromDesk.creased` (a seed), and `build/keptPiece.ts` drew it with an 8 mm Voronoi stand-in (the facets the gate was written against); `fx/damage.ts` is not used by the app.
- Evidence (23 Dec): the stand-in is replaced, not added to: `keptPiece.ts` draws the crumple's own crease network (`fx/crumple.ts` `creaseNetwork` at the first crumple's density times `FLATTENED` = 1.6, the density the gate holds at): flat facets, each leaning its own way, sharp creases of different strength between them (some peter out), fine and many on tissue, few and strong on card with the print cracked pale in broken stretches. The network runs across all the pieces of one cut. Test 'DOC-168: facets like flattened paper…' (`fx/__tests__/motion.test.ts`, now at `FLATTENED`) and `build/__tests__/keptCreases.test.ts` (grooves along the creases and flat facets between them; tissue against card; same seed, same bytes; three of its four checks failed on the stand-in). The Ray traced paper bends along the same creases: `BuiltPiece.creases` (each crease whole, a petering one up to where half of it is left, clipped to the piece; 158 on a 90 x 70 mm piece of printer paper, 258 on tissue, 61 on card). Harness scene `kept-creases`; pictures before and after: `docs/research/kept-creases/`. Not done: the gate is checked at printer paper's density only; in 3D the facets do not tilt (the desk seed stays a seed).
- 25 Dec: a piece fetched back from then on (`fromDesk.folds` 2) is drawn anew (`build/crumpledPiece.ts`): uneven triangles of two sizes with their own light, short ridges up and down that fade, wandering instead of ruled, pale cracks on stiff paper. The long straight lines of the earlier drawing made it read as strips. Pieces from before keep that drawing. Looked at in Standard, 3D paper and a photo beside real reflattened paper; tests `build/__tests__/crumpledPiece.test.ts`, `keptCreases.test.ts`. The facet numbers above are not measured on the new drawing, and its facets do not tilt in 3D.
- Note: No cheap generator matching all three is known yet (PAPER_MECHANICS §13 Q8). Undo and For keeps parts must agree with the mark design.

**DOC-169 · Crumple damage defined once** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Crumple damage is defined once, in one owner (crumpleDamage(seed, paper)); a put-back crumpled or bent piece reuses the same crease network and seed as the crumple shown, crease length per area grows with each re-crumple (×1.83 second, ×2.53 third, ×3.69 fifth), and the flattened piece is 95-98 % of its original size.
- Source: Deduced from U019 (18 Dec); U023 (18 Dec); U033 (18 Dec); build order D2 (design notes, not in repo); build-order decision 2 (design notes, not in repo); insights_motion U6 (research notes, not in repo); insights_marks M10 (research notes, not in repo); build order: build_plan D2; build-order decision 2; UI motion design §1.10: Hardcore/For keeps undo returns pieces damaged; scars must match the crumple shown and the desk balls (workspace) must use the same seed.
- Check: U6 gate: same crease lines after put-back (same seed); crease length per area ratios per re-crumple.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`.  Missing: put-back damage figures exist (fx/damage.ts) but nothing shows them.
- Note: Gottesman 2018 values are for Mylar; paper scars more permanently. Owner uidesign FX-CORE (later wave L1). Until it lands a crumpled-then-restored piece shows no crumple (documented gap). Also recorded as: "Every repeated crumple of the same piece in For keeps leaves it more creased (crease scale grows × 1, 1.83, 2.53, 3.1, 3.69 per repeat), and each new delete picks a new outcome." Undo and For keeps parts must agree with the mark design.

**DOC-170 · Folds spring back to 36-45 degrees** — *Met* (owner: build order: L1-L3, UI design) · deduced

- A released fold snaps open to 36-45° within a frame or two and holds (never below 36° on printing paper); better crafters press harder and longer but never reach flat.
- Source: Deduced from `PAPER_MECHANICS.md` §0 item 8, §7; insights_motion U7 (research notes, not in repo): Farain 2020, Lechenault 2014.
- Check: U7 gate on recorded frames.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Fold flaps and fold cracks on the card itself (C10, M11) are deferred (build order L8). Undo and For keeps parts must agree with the mark design.

**DOC-171 · Long lifted pieces droop** — *Met* (owner: build order: L1-L3, UI design) · deduced

- A lifted piece longer than its gravity length l_g = (B/(ρ_s·g))^(1/3) (copy paper 4.7-8.6 cm, tissue 2.4-6.5 cm, card 11-19 cm) droops: a 30 mm copy-paper piece droops under 5 % of its length, a 120 mm one over 15 %.
- Source: Deduced from `PAPER_MECHANICS.md` §1.2 (gravity sag); insights_contact C12 (research notes, not in repo); insights_motion U1 gate (research notes, not in repo): Cerda, Mahadevan & Pasini 2004; small pieces are stiff plates, big ones drape.
- Check: U1 gate on recorded frames; same rule for lifted pieces in the render (contact S1).
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Thresholds [E]. Undo and For keeps parts must agree with the mark design.

**DOC-172 · Delete animation timing** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Changed by the owner, 22 Dec: a delete is over within 1 s, also for several pieces; 1.5 s if it rips. One piece moves at most 850 ms (1250 ms in half), a later delete hurries earlier ones to 150 ms.

- A deleted piece is off the card within about 250-400 ms; whole delete animations last 160-950 ms, undo of a delete plays backwards in ≤ 400 ms, and reduced motion gives one fade of ≤ 100 ms.
- Source: Deduced from U019 (18 Dec); UI motion design §1.7, gate G-D8: Quick and never blocking.
- Check: G-D8 timeline totals.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-173 · The model updates at once on delete** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Deleting updates the model at once; the animation only shows the old piece leaving, and selection, undo, saving, export and every tool work immediately while it plays.
- Source: Deduced from U019 (18 Dec); UI motion design §1.1, §1.14: Animations must never delay editing.
- Check: G-U1.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-174 · Stop-motion deletes at low skill** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Delete deformation steps like stop-motion at low maker skill (on twos/ones) and is smooth higher up, while travel, tosses and fades are always smooth.
- Source: Deduced from U019 (18 Dec); UI motion design §1.7, O12: Hand-made feel follows skill without stutter across the screen.
- Check: Recording at Daycare and God-like.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: The final UI design states the thresholds on the five-level ladder and its midpoints (pose length 125 ms below 0.125, 83 ms below 0.375, 42 ms below 0.625, smooth above). Undo and For keeps parts must agree with the mark design.

**DOC-175 · Delete animation starts seamlessly** — *Met* (owner: build order: L1-L3, UI design) · deduced

- The first frame of a delete animation is pixel-identical to the last engine frame, and the deleted piece's sprite shows exactly what the user saw of it (minus pieces above it).
- Source: Deduced from UI motion design §1.7, §1.8: No visible pop at the start of the animation.
- Check: Frame comparison at t = 0.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-176 · Undo plays the delete backwards** — *Met* (owner: build order: L1-L3, UI design) · deduced

- In Dry fit and Stuck down, undoing a delete plays the stored delete backwards (the ball un-crumples, halves rejoin, the curl rolls down) and the desk item disappears; redo replays the same outcome exactly.
- Source: Deduced from U019 (18 Dec); UI motion design §1.10: 'Undoing a delete: a quick reverse or put-back animation.'
- Check: Undo/redo recordings; same seed on redo.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-177 · For keeps put-back shows damage** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- In For keeps, undoing a delete is a new step ('Put back: &lt;name>') that picks the piece up from the desk, un-crumples it in a few jerky snaps, pastes it down and shows its damage: a hinge crease after a kinked bend, missing scrap regions after a rip (the scrap stays on the card under it), a re-flattened crease network after a crumple, a butted seam after a tear-up.
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); UI motion design §1.10: Hardcore mode: the piece comes back damaged and the animation agrees with the damage.
- Check: For keeps put-back recording; damage table per outcome.
- Evidence: 26 Dec (`team/next-put-back`): "Put back on the card" on a For keeps card (`app/src/desk/mend.ts`): after a rip, strips and spots are missing and the card keeps the paper under them; halves are laid together with a seam; a careful pull leaves one soft crease (none from Master up); a crumpled piece has its folds; it goes down as straight as the hand can, God-like exactly. Tests `desk/__tests__/putBackKeeps.test.ts`; harness scene `put-back`. Missing: the card shows bare fibres, not bits of the piece's colour; undoing a delete is still an exact undo (DOC-106).
- Note: On a For keeps card a piece dragged from the desk and let go away from its old place keeps the turn it lay with ("as it lies there", DOC-285); let go within 25 mm of the old place, or a half beside its other half, it is mended: laid back to fit, the right way up. "Put back on the card" in the menu puts it where it was, as on other cards, and so mends it.

**DOC-178 · Deleted pieces land on the desk** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Pieces deleted with a rip or crumple land on the desk around the card; in For keeps, undoing a delete pulls the piece back from the desk with its damage.
- Source: Deduced from U019 (18 Dec); U033 (18 Dec); build order: build_plan D3; build-order decision 3; work log 7 §3 (uidesign context: workspace): Joins the delete animations, the workspace scraps and hardcore undo into one story.
- Check: Delete a piece: a scrap appears on the desk. In For keeps press Undo: the piece returns to the card damaged and the desk scrap disappears.
- Evidence: 26 Dec: deleted pieces land on the desk (`app/src/desk/record.ts`, its own record; the fx event is still not listened to) and come back from it, under For keeps with their damage (DOC-177). Missing: Undo of a delete is not a new put-back step (DOC-106).
- Note: Put back from the desk (drag or menu), not by Undo. Where it lands and which way up: DOC-177 and DOC-285.

**DOC-179 · Deleting several pieces** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Deleting several pieces animates the top piece first, staggered 25-45 ms with the last start ≤ 300 ms after the first; the 4 largest get full animations and the rest a shared lift-and-fade (`fx/overlay/stage.ts` MOST_FULL = 4, kept small on purpose so small rips stay small).
- Source: Deduced from UI motion design §1.11: You lift what is on top; keeps many-piece deletes cheap.
- Check: Multi-delete recording and timing.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Missing: no test runs the delete stage, so the 4 is not tested; the test 'DOC-179: top piece first, 25-45 ms apart, last start within 300 ms; stagger() marks the 10 largest full' (`fx/__tests__/timing.test.ts`) covers the order and the timing, and `stagger()` only, which marks 10 before the stage keeps 4.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-180 · Deleting letters, tape and glue** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Changed 22 Dec (DOC-140): tape and stickers (DOC-184) may rarely (4 %) leave a torn bit that follows.
- Changed 22 Dec (DOC-140): craft box things leave with their own motion, about 1 s: a button or googly eyes are tugged off and leave their glue blob for a moment, yarn is pulled off along its line, cotton comes off in one tuft with a few fibres left. Glue holds them by the paper rule (loose, removable or fresh glue lets go at once, no blob). Undo plays it back. No desk scrap (`fx/pickMotion.ts`, `fx/overlay/pickOff.ts`).
- Changed 22 Dec (DOC-140): a small rip leaves no new part thinner than about 1 mm; it moves to another corner or side, or bites less (`fx/torn.ts`).
- Changed 22 Dec (DOC-140): a deleted paper piece's scrap shows the last picture from its delete (embossing, ink, colour). Kept in memory only: after reopening, the desk paints it from outline and paper (`desk/pictures.ts`).
- Changed 22 Dec (DOC-140): a finger pressing a sticker down no longer darkens it.

- Deleted lettering animates per letter (up to 10 letters across one delete, counted over all its layers: `fx/timing.ts` LETTERS_MAX, `fx/overlay/stage.ts`), small letters bend, and crumples become flicks; tape peels and wads into a sticky lump and never rips at the card; glue strokes wipe away; hidden and locked layers do not animate.
- Source: Deduced from U019 (18 Dec); UI motion design §1.11: Special kinds need sensible behaviour.
- Check: Recordings per kind.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-181 · Cut lifts the piece into the hand** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Cut (Ctrl+X) lifts the piece and fades it 'into the hand'; it is never thrown away or crumpled.
- Source: Deduced from UI motion design §1.1, §1.2: Cut is not a delete; the piece will be pasted.
- Check: Ctrl+X recording.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-182 · No physics on jumps and loads** — *Met* (owner: build order: L1-L3, UI design) · deduced

- History jumps fade disappearing pieces in 120 ms with no physics, and opening, new card, restore, demo and the history hover preview are never animated.
- Source: Deduced from U018 (18 Dec); UI motion design §1.1, §1.13, O15: Physics would misrepresent non-physical navigation.
- Check: No fx sprites during these actions.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`. 
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-183 · A deleted piece rests off the card** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Every delete except Cut ends with the piece resting on the desk clear of the card, at a position derived purely from the outcome and the piece so the desk can be rebuilt from history without storing positions.
- Source: Deduced from U019 (18 Dec); U033 (18 Dec); UI motion design §1.12: Deleted pieces land on the desk (workspace design).
- Check: G-D7: every desk rest clear of the card over 300 random placements.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`.  Missing: events only: nothing listens to them.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-184 · Deleting a sticker** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- A deleted sticker peels from its most-lifted corner with a tight curl, folds onto itself sticky side in (paper crisply, vinyl wads, clear film flips) and is tossed to the desk in about 1 s; peel marks appear exactly as the front passes; reduced motion gives a 90 ms fade.
- Source: Deduced from U019 (18 Dec); U031 (18 Dec); sticker brief (peeled, not ripped); sticker design §8, T10: A sticker is peeled, not ripped.
- Check: T10; G10 peel start pose vs real photos.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/fx/` and `fx/overlay/`, DeleteFx mounted in `Viewport.tsx`, View > Paper motion; tests `fx/__tests__/`.  Missing: sticker peel and fold are built; marks do not appear as the front passes.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-185 · Workspace fills with scraps** — *Met* (owner: build order: workspace roles, workspace design) · user

- The workspace around the card fills up with scraps as the user works.
- Source: U033, 18 Dec.
- Check: Cutting pieces leaves offcuts and other scraps on the desk around the card.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 
- Note: 19 Dec (U071): scraps are on by default and off in exported pictures; a per-card switch turns them on (DOC-245).

**DOC-186 · Scrap amount depends on skill** — *Met* (owner: build order: workspace roles, workspace design) · user

- How many scraps build up depends on skill level.
- Source: U033, 18 Dec.
- Check: The same work at low skill leaves visibly more mess than at high skill.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-187 · Option to clean the workspace** — *Met* (owner: build order: workspace roles, workspace design) · user

- There is an option to clean the workspace.
- Source: U033, 18 Dec.
- Check: A clean-up action removes the scraps.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-188 · Every action leaves real leftovers** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- Every physical action leaves its real leftovers on the desk: cuts leave the offcut sheet (same paper and print, with the exact inverse of the piece's edge), snips, wedges, chips, slivers, dropped-out holes, torn strips, char and ash, laser skeletons, folded snowflake wedges and letter counters; deletes leave the piece set aside, ripped halves, a crumpled ball or scattered letters; tape leaves ends and wads; glue that runs off the card leaves films; glitter crossing the edge leaves specks; stickers leave liners.
- Source: Deduced from U033 (18 Dec); workspace brief (candidates); workspace design §0, §2 (design notes, not in repo): 'The workspace around the card fills up with scraps.'
- Check: Scrap catalogue self-test; snip area equals the cut band within 2 %.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 
- Note: Owner: workspace design (later wave L6).

**DOC-189 · Offcuts carry the complementary edge** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- Offcuts and desk scraps carry the complementary edge of the piece they came from (scissors roll-over mirrored, tear lip on the opposite face), the same paper and grain angle, and edge sizes in mm independent of zoom; with a negative margin an offcut carries subject content.
- Source: Deduced from U033 (18 Dec); insights_motion U10 (research notes, not in repo); build-order decision 11 (design notes, not in repo); work log 7 §3 (workspace context): U033 workspace scraps must look like the real leftovers of the cuts made.
- Check: Harness: an offcut beside its piece shows the matching inverse edge and grain.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-190 · Scraps are physical** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- Scraps are physical: offcuts carry the rest of the photo print, a face-down thin print shows mirrored print-through, torn edges show the paper's core colour, and edges follow the tool's style.
- Source: Deduced from U033 (18 Dec); workspace design §1: Key realism detail: the offcut matches the piece.
- Check: Visual review of offcuts next to their pieces.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-191 · No tool objects on the desk** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- No tool objects (scissors, knife, glue pot, ruler) appear on the desk in the first release; if added later they are generic, optional, off by default and never resemble a recognisable product.
- Source: Deduced from U033 (18 Dec); workspace brief (tools, no brands); workspace design §2, Q1: Tools would compete with the card and need models; no-brand rule.
- Check: No tool sprites in v1.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 
- Note: 19 Dec (U071): the owner confirmed no tools on the desk (DOC-245).

**DOC-192 · Scraps never cover the card** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- Scraps never cover the card: a clear zone of max(8, 0.09 × short side + 1) mm (12.4 mm on a 5×7) stays empty; only glue films and glitter specks may reach the card edge, never onto it; nothing tucks under the card edge; scraps are never selectable and never hide controls.
- Source: Deduced from U033 (18 Dec); workspace brief (never in the way); workspace design §0, Q2, gate G5: Never in the way of editing.
- Check: G5 raster test: no scrap coverage on the card; only films and specks in the clear zone.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-193 · Desk mess by skill** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- How messy the desk gets depends on skill: the Tidiness fader sets spread, stacking, face-down rate, drips, tape bits and crumpling, and the Cutting channel sets how many bits each cut leaves and how big; low skill leaves fewer, bigger bits spread wide with crumpled balls and glue on the desk; high skill leaves many small trimmings close to the work and a neat stack.
- Source: Deduced from U033 (18 Dec); workspace brief (amount by skill); workspace design §4.1-§4.2: Real workspace photos show skill changes spread and tidiness more than count.
- Check: G12 calibration: messy/tidy scatter ≈ 5 ± 1, average/tidy ≈ 2.4 ± 0.5 vs real photos.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 
- Note: The workspace design's per-stop table used the old 10-level ladder; its latest brief states the skill effects on the five-level ladder (Daycare … God-like).

**DOC-194 · Desk mess follows faders live** — *Partly met* (owner: build order: workspace roles, workspace design) · deduced

- Desk mess follows the skill faders live: moving Tidiness or Cutting rearranges the existing desk with an animation (≤ 600 ms); how a piece was discarded (crumpled, ripped, set aside) is history and does not change.
- Source: Deduced from U017 (18 Dec); U033 (18 Dec); workspace design §4.1, Q5: Consistent with cut edges that follow the maker live.
- Check: Fader drag rearranges scraps; discard manners unchanged.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`.  Missing: uses the single skill value, not the Tidiness and Cutting faders.

**DOC-195 · Mood adds crumpled balls** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- Pace and frustration add crumpled balls and throw them further: the delete manner is decided once per delete from skill, glue state, paper thickness and mood, and only the outcome is stored (about +20 points of crumpling for a frustrated Weekend crafter; a frustrated Daycare maker crumples over 60 % of the time).
- Source: Deduced from U021 (18 Dec); U033 (18 Dec); workspace design §4.3: 'The pace and frustration estimate may add more crumpled balls.'
- Check: Self-test crumple shares.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 
- Note: Seam conflict to resolve: the workspace design says the desk owns the discard manner (decideDiscard); the delete-animation design stores its own outcome in the peel event.

**DOC-196 · Scraps on the dominant hand's side** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- Scraps land on the dominant hand's side (right by default; 'I cut with my left hand' mirrors everything, stored per card), around a cut point beside the card; sheets are stacked at the non-dominant top corner by tidy makers or left or pushed aside; balls are tossed to the sides or past the far edge.
- Source: Deduced from U033 (18 Dec); workspace design §3: Physical placement where the hands work; the fit view shows mostly the sides.
- Check: Left-hand mirror test.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-197 · Laser and die waste on the desk** — *Partly met* (owner: build order: workspace roles, workspace design) · deduced

- The laser's skeleton sheet and a die-cut sheet's waste become desk scraps whose holes, heat band (on the waste side) and smoke (downwind on the waste side) match the cut pieces.
- Source: Deduced from U033 (18 Dec); print-adjust brief ADDED NOTE workspace; laser design §6.6: The desk fills with real leftovers.
- Check: Skeleton holes = piece outlines + one kerf.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`.  Missing: only the laser (and knife) leave a waste sheet; no separate die-cut sheet waste.

**DOC-198 · Sticker backings on the desk** — *Partly met* (owner: build order: workspace roles, workspace design) · deduced

- Putting a sticker down adds its backing to the desk (a sheet piece with the sticker-shaped gap for kiss-cut, or the die-cut liner for a single sticker, translucent for clear and glitter stickers); a deleted sticker adds its wad.
- Source: Deduced from U033 (18 Dec); sticker brief ADDED NOTE workspace; sticker design §9.3, T11: A used sticker's backing sheet becomes a desk scrap.
- Check: T11: one backing scrap per put-down; delete adds the wad; G11 liner look.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`.  Missing: the kiss-cut backing with a sticker-shaped gap exists in desk/shapes.ts but nothing in the app sets it.

**DOC-199 · Trying cuts in hand is free** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- Trying out cuts while a piece is still 'in your hand' (just added, still selected) costs nothing: the open cut updates in place; a later recut freezes the old outline and discards the old piece's leftovers; resizing never counts as a recut; Ctrl+X keeps the piece in hand without a discard; style-level bulk changes record nothing.
- Source: Deduced from U033 (18 Dec); workspace design §5.2: Avoid flooding the desk while experimenting.
- Check: G10: a held replace leaves no discard.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-200 · The desk is part of undo** — *Partly met* (owner: build order: workspace roles, workspace design) · deduced

- The desk is part of the card's undo snapshot: in Dry fit and Stuck down undo/redo restore the exact desk (a cut's offcuts vanish, an undone delete takes the ball back); in For keeps a put-back pulls the discarded scrap off the desk; Tidy and Clean are always undoable by snapshot.
- Source: Deduced from U016 (18 Dec); U033 (18 Dec); workspace brief (undo); workspace design §5.4: Undo must reproduce the desk.
- Check: G10 scripted undo scenarios.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`.  Missing: put-back under For keeps has not been tried.

**DOC-201 · Desk stored as a seeded event log** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- The desk is stored as an event log with compact outlines (never pixels); scraps are derived, seeded per action (including the action's content so a different action after an undo gets new scraps), and a new event never moves older scraps.
- Source: Deduced from U015 (18 Dec); U033 (18 Dec); workspace brief (determinism and storage); workspace design §3, §5.1, gate G3; work log 7 §3 (workspace context): Scraps must follow live skill, card size and hand; a stored list would freeze them and cost 10-50× more.
- Check: G2 determinism; G3 append property over 200 random sessions.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-202 · Tidy up and Clean the desk** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- 'Tidy up the desk' stacks sheets and heaps bits and balls (glue films stay, some glitter stays) in ≤ 600 ms; 'Clean the desk' sweeps everything into the bin in ≤ 650 ms; both are one undo step, never block input (any new action snaps them to the end) and use a 150 ms cross-fade with reduced motion.
- Source: Deduced from U033 (18 Dec); workspace brief (cleaning); workspace design §8: 'There should be an option to clean it', with a quick satisfying animation.
- Check: G11 animation limits and reduced motion.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-203 · Auto-tidy and pile-up switches** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- 'Keep it tidy as I go' (per card, default off) tidies everything older than the newest 8 scrap events; 'Let scraps pile up' (app preference, default on) is the off switch for the whole feature, keeping any card's existing desk in its file.
- Source: Deduced from U033 (18 Dec); workspace brief (auto tidy, off switch); workspace design §8, Q7: Automatic tidy option and a global off switch.
- Check: Switching off records nothing and draws no scraps; G13 empty desk is pixel-identical to today.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-204 · Fit zoom ignores scraps** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- The fit zoom does not change because of scraps; 'Show the whole desk' (View menu, broom menu, desk context menu) fits the card and all scraps.
- Source: Deduced from U033 (18 Dec); workspace design §7, Q3: The card stays big.
- Check: Fit view unchanged with scraps present.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-205 · Desk controls in the paper UI** — *Met* (owner: build order: workspace roles, workspace design) · deduced

- The desk controls use the paper UI: a broom chip (a cut-paper hand brush on a torn tag) at the bottom left, shown only when there are scraps, click = Tidy up, with a keyboard-reachable menu; Edit and View menus and a desk right-click menu also offer the commands; a first-time paper note appears once per app for 6 s; the desk itself is decorative for assistive tech.
- Source: Deduced from U019 (18 Dec); U033 (18 Dec); workspace design §10: Physical paper UI; discoverable cleaning.
- Check: G11 UI tests.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `app/src/desk/`, DeskLayer and DeskBroom mounted in `Viewport.tsx`; tests `desk/__tests__/{controls,motion,place,session,shapes}`. 

**DOC-285 · Fetch a thrown-away piece back** — *Partly met* (owner: team/desk-scraps) · user

- "Should you be able to pick up pieces from the desk and use them again?" "Yes, as it lies there" ("Like a real desk. Torn stays torn").
- A deleted piece is dragged from the desk back onto the card and glued down as it lay: turned as it lay, only the torn half or letter that was taken, a crumpled ball flattened with its creases. On a For keeps card the same holds, with its damage and the hand's wobble; only when it is let go on its old place (within 25 mm), or a half beside its other half, is it laid back to fit, the right way up (DOC-177). One undo step. Also from the broom and the desk's right-click menu ("Put back on the card: …"). Escape or letting go off the card leaves it.
- The torn edge is the same on the desk, in the delete animation and on the card, and as wide as the program's own tear cut by the same rule (`cut/tornLine.ts` `tornBandRule`, `tornRun`): a pale core on a printed piece, a faint rim on one that shows only its own colour. A fetched half shows it in Standard, 3D paper, Ray traced and the photo (seen 23 Dec at Daycare).
- Check: `desk/__tests__/putBack.test.ts`; headless browser at 1440 (Daycare) and 1024 (Master), desk and card side by side.
- Missing: not by dragging in 3D paper and Ray traced; offcuts, tape wads and backings cannot be taken; a half or a letter comes back without the pen lines drawn on the piece; creases are drawn on the piece, not simulated like the card's; pieces thrown away before this cannot be taken; the dents of pieces that lay on top are not kept. The ripped run of a fetched half has the hairs of a torn edge, by the same rule, and is thinned like one (23 Dec: seen on the card at Daycare with Edge fibres on and off, and in a photo; hairs in the tilted views are the photo's, as for any piece). Photo, every torn edge (23 Dec): the pale core is flat and lies below the print, a wide band runs out thin, the skin ends in a ragged lifted lip, few lying hairs; compared with references/03 by eye at Daycare and Master (printed, dyed, fetched half; not seen by the owner). 3D paper: the print cracking on creases is as faint as in Standard; it drew white lines across prints. The lip in the photo comes and goes, so that over a white margin it is a faint shadow, not a line. A fetched half of washi has the long fringe in 3D paper along its ripped run (23 Dec, seen at Daycare).

**DOC-206 · 'Scraps in the picture' toggle** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Scraps are not in exports or captured photos by default; a per-card 'Scraps in the picture' toggle (Render tab, Camera > Table) turns the table on and widens the card framing margin so nearby scraps are in shot; surrounds without a table never show scraps.
- Source: Deduced from U004 (17 Dec); U033 (18 Dec); workspace brief (export and capture); workspace design §9; work log 7 §3 (workspace context: export choice): A clean finished photo by default; work-in-progress photos by choice.
- Check: G6 export with and without scraps; deterministic pixels.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Only a field in `desk/types.ts`; nothing draws scraps into the export. Not built.
- Note: Glitter design also defers desk glitter in exports to this setting. The summary says only 'export choice'; exact wording is in the workspace design.

**DOC-248 · Desk scraps group by where they came from** — *Met* (owner: team/desk-groups) · user

- Scraps on the desk gather a little by what they were cut from, still overlapping.
- Source: 22 Dec. "this is really cool. Can they group a bit depending on source? Still overlapping though" (owner; docs/BACKLOG.md).
- Check: Cut several sheets and look at where their scraps lie.
- Evidence: Running on team/desk-groups. See DOC-185 to DOC-206.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): `app/src/desk/piles.ts`, `desk/__tests__/piles.test.ts`.

**DOC-270 · The pet in the picture sings, with real recorded barks** — *Partly met* · user

- "Your pet sings" in Save or send makes a film from the card without changing it: scissors cut the mouth, a split pin holds the jaw, the pet barks a tune, a letter jumps for every note and the jaw falls off (not at God-like). The dog and cat voices are six public domain (CC0) recordings the owner approved, cut into single barks and meows (about 180 KB, fetched only when a pet sings), a small pet singing with the high ones and a big one with the low ones; other animals, or a file that cannot be read, get the computer-made voice; the person's own pet can be used from a sound file or the microphone. Not met: nobody has listened to it yet.
- Source: U078.
- Check: Make the film from a photo of a dog; listen to it.
- Evidence: `app/src/puppet/`, `app/public/sounds/SOURCES.md` and `app/src/puppet/__tests__/` (pitch, loudness, full scale and joins measured); films checked by eye in a headless browser. Nobody has listened to the sound, and no real microphone has been tried.

**DOC-262 · A film of how the card was made** — *Met* · deduced

- A stop-motion film (12 pictures a second) replays the undo history: pieces are cut, glued, carried and pressed by a hand's shadow. Deleted and hidden pieces are not in it unless mistakes are turned on.
- Source: the making-of film experiment (docs/BACKLOG.md), from the owner's "Wild experiments" direction.
- Check: Make a film of a card; the last picture is the finished card.
- Evidence: `app/src/film/{film,plan}.ts`; `app/src/film/__tests__/film.test.ts`.

**DOC-263 · Letters are placed quickly one by one** — *Met* · user

- Cut-out lettering is put down letter by letter, faster and faster (a word of nine in about 1.5 s, never over 2.5 s), each with its own shadow and turn, glue only once it lies. Holes left in the sheet show the table.
- Source: U077.
- Check: Watch the lettering part of a film.
- Evidence: `rowPlan` and its tests in `app/src/film/__tests__/film.test.ts` ("rows of letters").

**DOC-264 · Every kind of thing arrives in its own way, and none is missing** — *Met* · deduced

- Handwriting and drawing appear stroke by stroke in the order made, with the hand at the tip; yarn is laid along its line; buttons, eyes and cotton are set down by hand; stickers come off a sheet and are pressed on; glitter is sprinkled; anything without a motion of its own is carried in whole. When a card needs more than the longest film, the less important steps are quicker. With mistakes on, removed writing, yarn and glitter are brushed away along their line, and changed handwritten words are rubbed out and written again.
- Source: deduced from U077 and the kinds of thing on the card. A film that drops a piece, or lets it pop in, does not show how the card was made.
- Check: `node tests/film/everyKind.mjs <url> <folder>` in a browser: every layer can be seen in the last picture of its page.
- Evidence: `motionOf` in `app/src/film/plan.ts`; `film.test.ts` ("every kind of layer"); `app/tests/film/everyKind.mjs`.

**DOC-265 · A card with several pages shows each page and ends on the front** — *Met* · deduced

- Each page that has something on it is made in turn, in the order they were begun, and the front comes last. Between pages the card opens or closes over its fold, and the offcuts already on the table stay there.
- Source: deduced from DOC-249 (all four pages can be designed).
- Check: Make a film of a folded card with things inside and on the back.
- Evidence: `filmScript` in `app/src/film/plan.ts`; `film.test.ts` ("films every page of a card"); `app/tests/film/everyKind.mjs`.

**DOC-266 · The film is offered where a card is sent** — *Met* · deduced

- The Export dialog offers the film with a list of steps to leave out, progress, cancel and a preview.
- Source: deduced from DOC-262: a film nobody can make from the app is not a feature.
- Check: `node tests/ui/export-film.mjs --out <folder> --base <url>`: the film is made and plays in the dialog.
- Evidence: `app/src/film/ui/SendFilm.tsx`; `app/tests/ui/export-film.mjs`.

**DOC-267 · The film is as long as the card needs and small enough to send** — *Met* · deduced

- A small card's film is short; a busy card's grows up to 40 s so that writing, stickers and craft things get their full motion. The dialog says how long it will be. A long film gets fewer bits per second, to stay under about 16 MB.
- Source: deduced from DOC-264 and from message apps refusing larger files.
- Check: Make a film of a busy card with every kind of thing and look at its length and size.
- Evidence: `filmScript` and `filmSeconds` in `app/src/film/plan.ts`; `videoSink` in `app/src/film/sink.ts`; `film.test.ts` ("gets longer with the card").

**DOC-275 · Secret messages behind the card** — *Met* (owner: team/lantern) · user

- A piece can be glued behind the card. By day nothing of it shows; by candlelight it is a shadow in the paper or in a window. "Look behind the card" shows and edits them. They are saved and go through undo.
- Source: U080.
- Check: Right-click a piece, glue it behind the card, light the candle.
- Evidence: `app/src/ui/candle/ops.ts`, `app/src/candle/pass.ts`; `candle.test.ts`.

**DOC-286 · Cards that are not rectangles** — *Partly met* (owner: team/card-shapes) · user

- A card can be cut or torn to a heart, a tree, a circle or any other shape, on screen, in photos, in print and in what is sent. A card with a shape can fold and open.
- Source: U092.
- Check: the same card in all three views, in a photo, in print and in the sent page; its edge follows the skill level.
- Evidence so far: flat cards with a shape are in the main version (`app/src/raytrace/shape/`, torn hearts in photos, 23 Dec). Folding and opening are being built.
- 25 Dec (status In progress to Partly met, checked in code and git, tests not run): shapes are cut, folded, shown and printed (`app/src/model/__tests__/cardShapes.test.ts`). Missing: the advent calendar and show stay rectangles; films and the envelope cut off pieces that stick out.

### Superseded in DOC

- **DOC-097 · Refuse moves likely to tear** (deduced) — superseded by DOC-096. Was: Moving, rotating or flipping a stuck piece is refused with a message when more than 60 % of its bonded area would tear through; delete, replace, reglue and restack stay allowed. Source: mark design §2.9 refusal; mark design open questions Q8.

**DOC-207 · Side handles change width or height** — *Met* · user

- Small squares sit at the middle of each side of the selection frame, next to the corner squares. Dragging one changes only that dimension: width for the left and right ones, height for the top and bottom ones, and the opposite side stays where it is.
- Source: U057, 18 Dec. 'I want to be able to adjust width and height of selected options. you need to add sques along the sides of the selection rectangle' (U057, first paragraph; "options" read as objects, "sques" as squares).
- Check: Drag a side handle of a piece in the running app: only that dimension changes and the opposite side does not move, also for a rotated piece.
- Evidence: `app/src/ui/viewport/stretch.ts` (edge-drag maths, chip placement, cursors), `Overlay.tsx` (four side chips), `Viewport.tsx` (the gesture); tests `ui/viewport/__tests__/stretch.test.ts` (29) and `frame.test.ts` (stretched frame, box and hit test through the real builder). Checked 18 Dec in a headless Edge run with real mouse drags at 1440x900 and 1024x700 (screenshots looked at: handles unclipped, readout "45 x 21 mm", stretched star); tsc clean; vitest of ui/engine/build/project/render passes (664 tests, 43 files); project round trip, crash and screens scripts pass.

**DOC-208 · Side handle drag: modifiers, cancel, undo** — *Met* · deduced

- While dragging a side handle: Shift keeps the proportions, Alt stretches from the centre, Escape puts everything back, the whole drag is one undo step, and a small readout shows the size in mm. The handles are hidden for locked pieces and on a side shorter than about 44 screen pixels, so they never sit on a corner handle.
- Source: Deduced from U057; the corner handles and the move drag already behave this way.
- Check: Headless drag checks for Shift, Alt, Escape and Ctrl+Z; screenshots at 1440x900 and 1024x700.
- Evidence: Shift keeps proportions, Alt stretches about the centre, Escape cancels, the drag is one undo step labelled "Stretch", a mm readout follows the drag; chips hide for locked pieces and on a side under 44 screen px. `stretch.test.ts`, `Viewport.tsx`. Checked 18 Dec in a headless Edge run with real mouse drags at 1440x900 and 1024x700 (screenshots looked at: handles unclipped, readout "45 x 21 mm", stretched star); tsc clean; vitest of ui/engine/build/project/render passes (664 tests, 43 files); project round trip, crash and screens scripts pass.

**DOC-209 · Stretched pieces stay sharp; old cards unchanged** — *Partly met* (owner: stretch polish (later)) · deduced

- A piece can have a different width and height (an optional "aspect" next to its scale). It is drawn sharp when stretched (the build resolution follows the larger side), cut features are distorted as little as possible, it saves and loads with the card, and a card without aspect looks and loads exactly as before.
- Source: Deduced from U057: a handle that stretches needs a model that can hold the stretch.
- Check: Unit tests for the matrix, the build buckets and the save/load round trip; the existing render goldens do not change.
- Evidence: Optional `Transform.aspect` (`app/src/model/types.ts`), `engine/layerGeometry.ts` (limits 0.05..20, `layerScaleXY`), `Engine.ts` layer matrix, `build/builder.ts` (builds at scale x aspect), `Renderer.ts` (stretched-only path; the unstretched path is the old code), `project/zip.ts` (kept on load only when finite and not 1). Tests in `layerGeometry.test.ts`, `builder.test.ts`, `zip.test.ts`. A 3x stretched star at 1:1 is as crisp as an unstretched one. Missing: no byte-for-byte pixel diff of an unstretched card against the build before the change (the indirect evidence is the pinned goldens, bit-exact matrix tests and the render gates passing); cut features (margin, rim, wobble) across the squeezed axis shrink at large stretches (a 2 mm margin becomes about 0.67 mm at 3x), so the outline is not what a hand cut of that size would be; glue dots and strokes stretch with the layer; shadow reach on a stretched piece uses an approximation; above about 10x on a large photo it is untested.
- Note: The file format keeps its version number and migration seam (the no-backward-compatibility rule). Mild stretches up to about 1.5x are hardly noticeable.

**DOC-210 · Width and Height fields in millimetres** — *Met* · deduced

- A selected picture, letter or shape shows Width and Height in mm next to Scale, with a "keep proportions" switch (on by default). Typing a size gives exactly what the handles would.
- Source: Deduced from U057: the handles need a number to check them against, and people type exact sizes.
- Check: Type a width with keep proportions on and off: the piece and the handles agree.
- Evidence: `app/src/ui/panels/PropertiesPanel.tsx` (SizeFields: Width, Height in mm, Keep proportions), `KindProps.tsx` (shape W/H and image width and dpi include aspect), `LayerThumb.tsx` and `LayersPanel.tsx` (rows follow the stretch); typing both sizes within 1.2 s is one "Resize" undo step. The Keep proportions state is a session preference, not saved in the card. Checked 18 Dec in a headless Edge run with real mouse drags at 1440x900 and 1024x700 (screenshots looked at: handles unclipped, readout "45 x 21 mm", stretched star); tsc clean; vitest of ui/engine/build/project/render passes (664 tests, 43 files); project round trip, crash and screens scripts pass.
- Note: High impact, so it sits near the top of the section (UI-73).

**DOC-211 · Side handles for several pieces and for tape** — *Partly met* (owner: stretch polish (later)) · deduced

- With several pieces selected the side handles stretch the whole group: every piece moves to its place and is stretched by the same factors (a rotated piece is approximated without shear). Tape strips change length with the left and right handles and width with the top and bottom ones. Glue smears have no side handles.
- Source: Deduced from U057 ("selected options" is plural).
- Check: Headless check with two pieces and with a tape strip.
- Evidence: Several pieces: the whole selection stretches from the anchored edge (`stretch.ts`, `Viewport.tsx`); tape strips change length and width with the side chips; glue smears get no side chips. Missing: a rotated piece in a stretched group is approximated without shear (the union's anchored edge can drift about 3 px); on a thin tape strip the end chips hide below 44 screen px at small zoom (the corner chips still work); the glue lane decides whether glue dots counter-scale. Checked 18 Dec in a headless Edge run with real mouse drags at 1440x900 and 1024x700 (screenshots looked at: handles unclipped, readout "45 x 21 mm", stretched star); tsc clean; vitest of ui/engine/build/project/render passes (664 tests, 43 files); project round trip, crash and screens scripts pass.
- Note: The approximation for rotated pieces inside a group is documented by the job.

**DOC-212 · Group layers** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · user

- A person can group pieces on the card, see the groups in the Layers list, and work with a group as one thing: pick it, move, turn and scale it, name it, hide it, lock it, duplicate it, delete it, collapse it, and ungroup it again. Every step is undoable.
- Source: U056, 18 Dec. "I also want to be able to group layers" (U056).
- Check: Headless walk-through (first-use scenario S13): pick two pieces, Ctrl+G, move, rename, collapse, hide, ungroup, undo each step.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec: `app/src/state/groupOps.ts` (every operation is one `updateProject` call, a refusal or no-op makes none, 53 tests incl. a random walk of 120 seeds x 24 steps over 14 operation kinds with the group invariants checked after every step), `groupUi.ts`, `groupTurn.ts`; Headless Edge `app/tests/ui/groups.mjs` (320 checks, real clicks, keys and a real mouse drag, Simple and All, six looks at 1440x900 and 1024x700). The canvas side (click narrowing, marquee, group transforms on the card) is part 4 (G3).

**DOC-213 · A group is an organising device, never a new kind of paper** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A group is not cut, printed, shaded, glued, built or given Height, and has no transform or opacity. The same pieces render the same pixels grouped or ungrouped, with the same visibility. Groups are not a layer kind (LAYER_KINDS and CARD_LAYER_KINDS stay equal).
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-03, GRP-22: pixel and export identity; source scan finds no groups in build, render, cut, glue, fonts.
- Evidence: Built and tested on 18 Dec: `app/src/model/groups.ts`, `groupsHeal.ts`, `groupsOps.ts` with 153 group tests including an invariant fuzz of 3000 runs of 40 steps at depth 1 and 3; the engine reads group visibility and locks only through the memoised `groupIndex` (build, draw, hit test, idle builds; `app/src/engine/__tests__/groupsEngine.test.ts`, 7 of its 10 tests fail with the reads reverted), so a hidden or locked group is honoured by export and the working view too. Missing: the source scan that finds no group in build, render, cut, glue or fonts (GRP-22), and a pixel comparison of a grouped and an ungrouped card.

**DOC-214 · Groups are stored beside the flat layer list** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Project.groups is optional: { v: 1, list of { id, name, visible, locked }, parent map child to group }. Project.layers stays the only z-order, and the members of a group are always next to each other in it. The field is absent when there are no groups.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-01, GRP-02, GRP-06: types, byte-identical round trip of a card without groups, invariant fuzz.
- Evidence: Built and tested on 18 Dec: `app/src/model/groups.ts`, `groupsHeal.ts`, `groupsOps.ts` with 153 group tests including an invariant fuzz of 3000 runs of 40 steps at depth 1 and 3. `Project.groups` is optional in `types.ts`, written to the file only when it has groups (never an empty set), and a card without groups loads without the key (`zip.test.ts`). Missing: the byte-identical round trip of every fixture and demo card (GRP-02).

**DOC-215 · Grouping and ungrouping change no render** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Grouping pieces that are next to each other, and ungrouping them, leaves the card pixel-identical and rebuilds no piece; only hiding a group changes pixels. Grouping pieces that are not next to each other gathers them at the topmost one, may change what covers what, and the status line says so.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-03, GRP-04, GRP-05: layer objects identical, buildKey identical, zero builds, sceneKey unchanged.
- Evidence: Audit 20 Dec: grouping and ungrouping are built (`app/src/model/groupsOps.ts`, `state/groupOps.ts`); `groupsOps.test.ts:88,:131` and `groupsHeal.test.ts:19` pin the gathering at the topmost piece, and the engine reads group visibility only through `groupIndex` (`groupsEngine.test.ts`). Missing: no test compares buildKey, build count or pixels of a card before and after grouping (GRP-03 to GRP-05), and the status line saying pieces were gathered is unverified.

**DOC-216 · Group and Ungroup commands** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Group = Ctrl+G, Ungroup = Ctrl+Shift+G (Cmd on Mac), also in the Edit menu, both right-click menus and as Group them / Ungroup buttons on the Properties card. One piece may be grouped; a group that is already the whole pick cannot be grouped again. The new group takes the place of the topmost picked piece and the pieces stay picked.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: Scenario S1: each path makes exactly one undo step labelled Group 3 pieces; the keys swallow the browser find-next.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec: `app/src/state/groupOps.ts` (every operation is one `updateProject` call, a refusal or no-op makes none, 53 tests incl. a random walk of 120 seeds x 24 steps over 14 operation kinds with the group invariants checked after every step), `groupUi.ts`, `groupTurn.ts`: Group (Ctrl+G), Ungroup (Ctrl+Shift+G), the group card buttons and the right-click menu; Headless Edge `app/tests/ui/groups.mjs` (320 checks, real clicks, keys and a real mouse drag, Simple and All, six looks at 1440x900 and 1024x700). Missing: a Put in a group submenu and group icons in the menu (open question UI-G12 and UI-G13).

**DOC-217 · Nesting, groups of one and empty groups** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- First release: a group holds pieces, one level deep (one constant; nested groups up to 3 levels come in a second step). A group left with one piece stays, but a single piece cannot be grouped ("Pick two or more pieces to group them"). A group with no pieces never exists: the last piece leaving or being deleted removes it in the same step. A file with deeper nesting than the limit is flattened to it on opening.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-19: refusal at the limit, loader hoist, last-piece removal, one-piece refusal.
- Evidence: Built and tested on 18 Dec: `app/src/model/groups.ts`, `groupsHeal.ts`, `groupsOps.ts` with 153 group tests including an invariant fuzz of 3000 runs of 40 steps at depth 1 and 3. The heal repairs empty groups, cycles, over-depth and non-contiguous members and is idempotent (same object when valid). Missing: nesting beyond one level is not exposed in the interface yet (first release is one level).

**DOC-218 · Hide and lock on a group are inherited** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A group has its own eye and lock. A piece is hidden when it or any group above it is hidden, and locked when it or any group above it is locked. Showing a group again never reveals a piece the person hid by hand. Ungroup and taking a piece out bake the group's state into the pieces so nothing changes look or becomes movable by surprise.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-03, GRP-09: depth-3 engine reads, hide then show restores flags, ungroup of a hidden or locked group.
- Evidence: Built and tested on 18 Dec: `app/src/model/groups.ts`, `groupsHeal.ts`, `groupsOps.ts` with 153 group tests including an invariant fuzz of 3000 runs of 40 steps at depth 1 and 3. Effective hidden and locked flags come from `groupIndex` and are honoured by the engine (`groupsEngine.test.ts`: hidden and locked groups, `includeLocked`). Missing: the eye and lock controls on group rows, the baking on ungroup in the interface (the model operation is tested).

**DOC-219 · Moving, turning, scaling and flipping a group** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- These write each member's own transform exactly as a multi-selection does today, around the centre of the group's box; one drag is one undo step; a scale past +-13 % of the cut size re-cuts each piece once on release inside the same step. Flip group mirrors positions and flips pieces; tape and glue mirror exactly. Glue smears follow by position only, as in any multi-selection.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-14, GRP-15: baked results equal the multi-selection, flip twice is identity, D5 gate.
- Evidence: Built on 19 Dec (lane G3): dragging, the brass pin (turn), the corner chips (scale) and the side chips write each moved piece's own transform with the multi-pick recipes in `app/src/ui/viewport/groupCanvas.ts` (`moveTo`, `scaleTo`, `rotateTo`, `scaleBoundsFor`, `clampScale`: one scale factor, clamped once against the most restrictive piece); the gestures keep the labels Move, Rotate, Scale and Stretch and are one undo step each. Turn left 15, Turn right 15 and Flip are `state/groupTurn.ts` and `flipPicked`, pivoting on the same box the canvas draws (`pickedBoxCentre` uses `frameMemberIds`). `groupCanvas.test.ts` (43 tests, incl. 60-seed property tests: locked pieces byte-identical after move, scale and turn; turn then back and scale then 1/f return to the start within 1e-6; the clamped factor reaches every piece equally). Headless on 19 Dec (lane H, `app/tests/ui/groupsCanvas.mjs` C3, C4, C5, C6): real drags of the card, the brass pin, a corner chip and a side chip move, turn, scale and stretch both pieces of the demo group by the same amount in one undo step labelled Move, Rotate, Scale, Stretch (undo and redo restore exactly), arrow nudges move the group (Nudge), Flip group twice returns tree, tape and glue within half a pixel, glue and tape move as one cluster, a click on the pin or a chip without a drag makes no step. Since 22 Dec: flipping again, or turning on or back, goes about the same line or point while the pieces are as the last one left them, and Flip and Turn wait for a cut that is under way before measuring the box (`atPickedCentre`). Tests: `state/__tests__/groupOps.test.ts` "twice returns the originals even when the line measured the second time is another one" and "a group that was changed after a flip mirrors about the line measured now"; `state/__tests__/groupTurn.test.ts` "left then right comes back although the box centre measured in between is another one"; `ui/panels/__tests__/groupBox.test.ts`; `project/__tests__/redoInFile.io.test.ts` "a card with a group, saved and opened again". Missing: the re-cut on release inside the same step (GRP-15, D5: the store has no commit hook for it yet).

**DOC-220 · Picking groups on the card** — *Met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A click picks a grouped piece's group; a click without drag on a piece of the picked group picks that piece; double-click picks the piece itself and runs its usual action; Alt+click (Option on a Mac) picks just the piece; Shift+click adds or removes a whole group; a marquee picks whole groups (Alt held: pieces); Alt-drag copies a group. Pieces hidden by a group are not drawn or hit, and pieces locked by a group are not hit. A click on empty card inside a group's box deselects.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-29: canvas input matrix.
- Evidence: Built on 19 Dec (lane G3) in `Viewport.tsx` on the model rule `unitFor` (`down` applied at pointer-down, `up` at pointer-up when the pointer never moved): click picks the group, a second click without a drag narrows to the piece, Alt+click picks just the piece, Shift adds or removes a whole group, Ctrl toggles, double-click picks the piece and keeps its usual action, a click on empty card (also inside a group's box) deselects, right-click picks the unit under the pointer; the marquee uses `marqueePick` (whole groups, Alt: pieces); Alt-drag copies at the first 3 px of drag (an Alt+click without a drag is a plain pick); hit tests and Select all go through `groupIndex` (`geometry.ts`, `actions.ts`). The status line says `Group “X” — click a piece again to pick it, Alt+click picks just the piece`. The select-tool hint, the About key list, the Edit menu (Group, Ungroup, Put in a group, Take out of, Select group members) and the status bar (`Snowman (group of 4) picked`) carry the words. Tests: `groupCanvas.test.ts` (marquee, hover, narrowing, property tests), `groupMenu.test.tsx` (22), `groupReads.test.ts` (the direct-read scan with an empty pending list). Headless on 19 Dec (lane H, `groupsCanvas.mjs` C1, C1B, C2, C9; real mouse): click picks the group, a second click narrows, a third keeps the piece, Alt+click (also on a piece of the picked group, no copy), Shift add and remove at pointer-up, Shift+drag moves, Ctrl and Ctrl+Shift toggles, a click on empty card inside the box deselects, a drag from there is a marquee, double-click picks the piece, marquee over part of a group (Alt: the piece; Shift keeps the pick), a hidden member is not touched by a marquee or a click, a locked group is not answered by the card, status bar words, Ctrl+D, Alt-drag copy (one step Copy by dragging), copy and paste.

**DOC-221 · A picked group looks like one thing** — *Met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A picked group shows one box with the usual corner chips and brass pin, faint dashed outlines on its pieces and a 13 px paper tag with its name and piece count; a locked group shows no chips and a note. Hovering a grouped piece outlines the whole group.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-30: Overlay markup and headless screenshot.
- Evidence: Built on 19 Dec (lane G3): `Overlay.tsx` draws ONE box over the unlocked visible members (`frameMemberIds`), the usual corner chips and brass pin, faint dashed member outlines (`.vp-sel.is-member`, `viewport.css`), a 13 px paper tag `Snowman · 4 pieces` (` · locked`, ` · some pieces are locked`) only for a pick of exactly one group, and the whole group outlined on hover (`hoverIdsFor`); a locked group shows no chips and the usual note; hit boxes adapt to small pieces (11 to 22 px corners). `groupCanvas.test.ts` covers the tag words, outlines and the frame rule. Headless on 19 Dec (lane H, `groupsCanvas.mjs` C7 and C11): one box, two member outlines, one tag with the exact words, no tag while dragging, a mixed pick draws one box and no tag, a locked group draws no chips and the tag says locked, hover outlines the whole group; in six looks x 1440x900 and 1024x700 x Simple and All the box, tag and chips lie inside the view, the tag covers no chip or pin and reads at contrast 4.5 or more; screenshots in kraft, midnight and newsprint were looked at. Fixed there: the tag lay over the corner chip and, in a narrow box, over the pin (now 14 px in, under the box when the pin is in the way) and its slip is cut to the measured words.

**DOC-222 · A locked piece stays behind when its group moves** — *Met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Moving, nudging, turning, scaling or flipping a picked group moves its unlocked pieces and leaves locked ones where they are, with a status line ("2 locked pieces stayed"), as a plain multi-pick does today; a locked group is not moved at all. Deleting a picked group removes its unlocked pieces and leaves the locked ones in the group, and says so.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-16, GRP-31 (as amended by G3).
- Evidence: Built on 19 Dec (lane G3): `transformPlan` in `groupCanvas.ts` decides what a drag, turn, scale or stretch acts on: every effectively unlocked picked piece (hidden ones ride along), locked ones stay and the status line says `2 locked pieces stayed`; a locked group is refused with `“Sleigh” is locked — unlock it to move it`. Delete, Turn, Flip and nudge use the same rule in `state/groupOps.ts` and `groupTurn.ts` (G2). Tested in `groupCanvas.test.ts` (plan cases and a 60-seed property test: locked pieces are identical after move, scale and turn). Headless on 19 Dec (lane H, `groupsCanvas.mjs` C5): a locked member stays behind a drag, a turn and a nudge with the line `1 locked piece stayed` and one step with the plain label; a locked group does not move (arrow key presses leave it where it is; the exact status text was cut off in this row and should be re-read from `groupsCanvas.mjs` C5).

**DOC-223 · The Layers list is a tree** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Groups appear as rows with a caret, indented children, the same eye and lock and an accent rail while open. The title count stays the number of pieces. A card without groups looks as today apart from larger hit boxes. Thumbnail piles for closed groups come in the second step.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-02, GRP-24, GRP-25: markup, geometry in six themes at 1440x900 and 1024x700.
- Evidence: Built on 18 Dec: `app/src/ui/panels/LayersPanel.tsx`, `GroupRow.tsx`, `treeCells.tsx`, `layersTree.css`, pure `treeKeys.ts`, `dropPlan.ts`, `treeWords.ts`. Static markup (`controlsA11y.test.tsx`, flat and grouped card) and headless Edge (the lane's check scripts, kept in the design notes, not in the repo; the repo test is `app/tests/ui/groups.mjs`): rows 50 px, name column 109 px flat, 82 px at level 0 and 72 px at level 1 of a card with groups, no horizontal overflow, 17 of 17 caret, eye and lock hit boxes 44 x 48 by real hit test, smallest text 13 px, in six looks at 1440x900 and 1024x700 at Simple and at All; a card without groups keeps today's list (54 of 54 checks of `look_layers.mjs`). Missing: thumbnail piles and the App look tilt (both deferred by G1), a numbered side-by-side of the flat card against the committed one.

**DOC-224 · Drag and drop of groups has a keyboard equal** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Rows can be dragged above, below or into a group, with a drop line showing where it lands; dropping a group into itself or past the depth limit is refused with a plain line. Alt+Shift+Right puts a piece in the group above and Alt+Shift+Left takes it out. Spring-open and auto-scroll while dragging come in the second step.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-28 dropPlan tests; GRP-27 keyboard path; scenario S3.
- Evidence: Built on 18 Dec: `dropPlan.ts` (pure; rehearses the model's own `applyMoveRelative`, so the list never promises a move the model refuses) with `dropPlan.test.ts` (every zone, the Card row, put in, take out, refusals with the model's words, no write to the project); the panel draws the 3 px line with its 9 px bead, the dashed outline and the chips `Put in “Snowman”`, `Take out of “Snowman”`, `Behind everything`; a refusal draws nothing, shows not-allowed and says why on the status line. Headless real-mouse drags (`check3.mjs`): in, out, to the Card row, a plain reorder, a group onto a group refused with `Groups cannot go inside groups yet. Ungroup first.`, Ctrl+Z puts a drop back (`Undid: Put “Glue smear” in “Group 1”`). Alt+Shift+Right and Left put in and take out with focus staying on the moved row. Missing: spring-open and auto-scroll while dragging (second step), the level pick while dragging (cut).

**DOC-225 · The Layers tree is keyboard- and screen-reader-complete** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- The list is a tree with levels (aria-level, posinset, setsize, expanded, selected), one tab stop, Up/Down/Left/Right/Home/End, Enter and Space to pick, F2 rename, H and L hide and lock, Delete, Ctrl+G and Ctrl+Shift+G, Shift+F10 menu. Eye and lock have the names Hide Snowman / Show Snowman.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-24, GRP-27: static markup, accessibility tree, keyboard-only scenario S4.
- Evidence: Built on 18 Dec: the list is always `role="tree"` named `Pieces and groups on the card`, flat `treeitem` rows with `aria-level`, `aria-posinset`, `aria-setsize`, `aria-expanded` (groups only) and `aria-selected`, one Tab stop (picked row, else the top row), the Card row outside the tree; eye and lock are named by the action (`Hide Snowman`) without `aria-pressed` (`controlsA11y.test.tsx`, rewritten from the listbox test). The key table `treeKeyAction` (`treeKeys.test.ts`, 56 cases with `dropPlan`): Up, Down, Home, End, Left and Right fold, Enter and Space pick (Ctrl adds, Shift ranges), F2, H, L, + and -, Delete, Ctrl+G, Ctrl+Shift+G, Alt+Shift+Right and Left; a row the mouse focused leaves the arrows to the card. Headless keyboard run (`check2.mjs`): all keys, rename by F2 and double-click (empty name restores `Group 1`), group, ungroup, put in, take out and delete leave focus on a visible row, one Tab stop (`check6.mjs`). Missing: the Shift+F10 menu (the list right-click menu is deferred), a screen-reader pass.

**DOC-226 · Group controls are at least 44 px with 13 px text and fit every theme** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Caret, eye, lock, Group them, Ungroup and the canvas chips have hit boxes of at least 44 x 44; all new text is at least 13 px; every colour is a theme token, so all six themes work; the name column never overflows.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-25: measured headless in six themes at two sizes.
- Evidence: The Layers tree part is built and measured on 18 Dec: caret (24 px glyph, hit box 44 x 48 leaning left), eye and lock (26 px glyph, 44 x 48) pass a real `elementFromPoint` hit test at all corners in six looks at 1440x900 and 1024x700, Simple and All; the tree's CSS (`layersTree.css`) has no blur, shadows with a blur of 0 only, colours only as theme tokens, text at 13 px or more, all checked by `layersTreeCss.test.ts`; every new control id is in `groupLevels.ts` (`groupLevels.test.ts`). Group them and Ungroup are 44 px or more high (`groups.mjs` S1). The group rows of the Edit and right-click menus (Group, Ungroup, Put in a group and its list, Take out of, Select group members, Pick just this piece, Pick the whole group, Flip group) are 44 px high (`MenuItem.tall`; `groupsCanvas.mjs` C8, C11: measured in six looks at both sizes, Simple and All, no label clipped, both menus inside the window); the other menu rows stay about 31 px, because 44 px for every row would make the right-click menu of a piece about 700 px high and the sheet cannot scroll. The canvas chips keep 44 px hit boxes where the box has room and 22 px on a small piece (a small piece must stay grabbable).

**DOC-227 · Properties of a group** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A picked group shows a note card (name, piece count, composition, Ungroup), then the Paper, Cut and Glue sections acting on every piece in it (hidden and locked included) and a Position section with Turn left 15, Turn right 15 and Flip. Two or more units show "Group them". Width, Height, X, Y, Turn by and a relative Height (All settings) come in the second step.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-32: card, one undo step per edit with its label.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec: `app/src/state/groupOps.ts` (every operation is one `updateProject` call, a refusal or no-op makes none, 53 tests incl. a random walk of 120 seeds x 24 steps over 14 operation kinds with the group invariants checked after every step), `groupUi.ts`, `groupTurn.ts`; the group card in `app/src/ui/panels/GroupCard.tsx` (name, hide, lock, composition line, Position with Turn, Ungroup), 97 tests in five files; Headless Edge `app/tests/ui/groups.mjs` (320 checks, real clicks, keys and a real mouse drag, Simple and All, six looks at 1440x900 and 1024x700). Missing: group-wide paper, cut and glue changes (the card says plainly that changes apply to the pieces picked).

**DOC-228 · Delete, duplicate, copy and paste of groups** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Deleting a group removes it and its unlocked pieces in one undoable step (each piece counts as deleted, the group leaves no scrap; locked pieces stay and the line says so). Duplicating copies the whole group as a new group named "X copy" above the original; a loose piece duplicated from inside a group joins that group. Copy and paste carry whole groups with new ids.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-16, GRP-18.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec: `app/src/state/groupOps.ts` (every operation is one `updateProject` call, a refusal or no-op makes none, 53 tests incl. a random walk of 120 seeds x 24 steps over 14 operation kinds with the group invariants checked after every step), `groupUi.ts`, `groupTurn.ts`: delete, duplicate, copy, cut and paste of whole and partial groups, locked pieces stay, plain counts in the status line; Headless Edge `app/tests/ui/groups.mjs` (320 checks, real clicks, keys and a real mouse drag, Simple and All, six looks at 1440x900 and 1024x700). Missing: the paste of real OS clipboard files in the headless test, and the desk scrap report (no desk exists yet).

**DOC-229 · Open or closed is remembered per card in the browser** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A group is open when created. Closing one is remembered for that card in this browser, never saved in the file, never an undo step and never marks the card as changed.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-26: dirty, past and project unchanged; survives reload.
- Evidence: Built on 18 Dec: the store half is lane S (`state/groupUi.ts`, key `lp-closed:<card id>`); the panel half is lane L: the caret and Left and Right fold a group, a piece picked anywhere opens its closed groups (a picked whole group stays as it is) and scrolls its row into view, closing a group around the focused row moves focus to the group row. Headless (`check6.mjs`): closing changes neither `dirty` nor the undo count, the fold survives a reload. Missing: stale-id pruning is lane S's and only unit-tested.

**DOC-230 · Cards with groups save, reopen and repair** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- project.json gains the optional groups field with its own version v 1; project version stays 1. Opening normalises it: stale ids, empty groups, cycles, over-deep nesting, non-contiguous members, duplicate or odd ids are repaired without failing; a newer groups version opens ungrouped with a warning; old files open unchanged.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-08, GRP-21: fuzz and fixture round trips.
- Evidence: Saving and opening are built and tested on 18 Dec: `zip.ts` runs `normalizeGroups` on every load, so damaged or hostile groups (wrong types, duplicate ids, cycles, stale keys, a piece id used as a group id, an own `__proto__` key, a newer version) load repaired with one warning and never throw; undo and redo carry groups (`groupsStore.test.ts`); `setProject` repairs a recovered autosave. Missing: the headless file round trip with the real interface (scenario S9) and the saved history check (GRP-11).

**DOC-231 · Group steps are in saved history, autosave and crash restore** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Group, ungroup, rename, hide, lock and move-in steps are ordinary steps in the undo history saved in the file and in the autosave; restored snapshots equal the normalised snapshot; a crash restore keeps the groups.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-11: diff, validateStepNode, restoreHistory, autosave round trip.
- Evidence: Audit 20 Dec: at codec level it is built and tested: `app/src/model/__tests__/groupsHistory.test.ts` (group, rename, hide, lock, ungroup steps diff, survive JSON and apply back deep-equal; 300 x 16 random steps at depth 3; hostile groups), and `setProject` repairs a recovered autosave's groups. Missing: the history codec is not wired into saving, opening or autosave (DOC-046, DOC-057), so no group step is yet stored in a file or crash record.

**DOC-232 · One user action is one undo step with a plain label** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Group, ungroup, put in, take out, rename, hide, lock, delete, duplicate, flip, resize, turn and raise each make exactly one step with the label of the design (for example Group 3 pieces, Ungroup “Sleigh”, Hide group “Sleigh”); a group drag is one coalesced step; undo then redo restores groups and selection exactly.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-12.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec: `app/src/state/groupOps.ts` (every operation is one `updateProject` call, a refusal or no-op makes none, 53 tests incl. a random walk of 120 seeds x 24 steps over 14 operation kinds with the group invariants checked after every step), `groupUi.ts`, `groupTurn.ts`: exact undo labels per operation and one undo step per action, tested with undo and redo returning the same project objects; Headless Edge `app/tests/ui/groups.mjs` (320 checks, real clicks, keys and a real mouse drag, Simple and All, six looks at 1440x900 and 1024x700). Missing: the saved-history check (GRP-11).

**DOC-233 · Export honours group visibility only** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A hidden group's pieces are not exported; grouping changes nothing else in an export. Export, thumbnails and the harness read the same effective visibility inside Engine.renderInput.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-09: exportPng compared with the same pieces hidden individually.
- Evidence: The engine's reads of effective visibility are built and tested on 18 Dec (`groupsEngine.test.ts`). Lane G3 (19 Dec) closes the other side: `app/src/model/__tests__/groupReads.test.ts` scans every source file for a raw `.visible` / `.locked` read or write and passes with an EMPTY pending list, so no canvas, menu, hit-test, select-all or overlay path can disagree with the export about what is hidden or locked (the files that own the flags are listed there with a reason). Missing: the `exportPng` pixel comparison against the same pieces hidden one by one (GRP-09).

**DOC-234 · Group controls declare Simple or All** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Group name, Group, Ungroup, caret, eye, lock, drag and the canvas cues are simple; Width, Height, X, Y, Turn by, relative Height, Show every piece, Unlock every piece, Open all and Close all are more or all. Declared through the Simple interface mechanism (UI-92) from the first commit, not a separate table.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-35 and the coverage test of the Simple interface.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec: the group controls are declared through `app/src/ui/panels/groupLevels.ts` (the six control levels, table and test) and the tree is a level scope; `tests/ui/level.mjs` 87 passed, 14 skipped. Missing: the piece-row eye, lock and height stepper, and two Properties scopes without a level (Simple S2).

**DOC-235 · Group rows follow the maker skill look** — *Planned* (owner: build order: layer groups, second step) · deduced

- Row slips, the group tab, the sheet and rail, nested jitter and pile thumbs tilt by the App look level through --ui-wonk within the kit's caps (hit boxes never shrink) and are exactly none at God-like. No ladder name appears in group strings and nothing is blurred.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-33, GRP-34.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**DOC-236 · Group wording is plain** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- The exact strings of the design are used (Group, Ungroup, Group them, Put in a group, Take out of, Pick just this piece, status lines, tooltips); only the words group, piece and pieces inside appear: never node, child, parent, flatten, unit, wrapper or pile.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-34: strings test.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec: every status line and tree word in `app/src/ui/panels/treeWords.ts` and `state/groupOps.ts` is plain; strings the design did not list are collected as open question UI-G14 for the owner to confirm or reword.

**DOC-237 · Group ids never disturb seeded ids** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A new group gets the next free "g_<n>" id from a counter, outside any recipe, so layer ids and seeds never shift: a ?ids=fixed run is identical with or without a group elsewhere, and the operations stay replay-safe.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: Test that an ungrouped project is bit-identical under ?ids=fixed after a group was added and removed.
- Evidence: The deterministic counter is built and tested on 18 Dec (`newGroupId` in `model/groups.ts`: the smallest unused "g_N" that is not a layer id, minted outside the recipe). Missing: the `?ids=fixed` pixel comparison of a card with and without a group elsewhere.

**DOC-238 · Glued pieces move as one inside a group** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- When a group is moved, turned, scaled or flipped, the pieces that change together are one rigid cluster: the mark recorder does not read it as members sliding off each other or peeling from their neighbours. Group flip is a flip of the cluster, not a replacement.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: Gate: group a glued pair, drag it, no peel event between them (named request to the mark job).
- Evidence: Built on 19 Dec (lane G3): a picked group moves, turns, scales and flips in ONE `updateProject` call per pointer move, writing every moved piece from the same snapshot with the same recipe (`groupCanvas.ts` `moveTo`, `scaleTo`, `rotateTo`), so glue smears and the pieces they join change together and keep their relative placement (property test: the distances inside a scaled group are the one factor times the start, a turned group keeps its shape). Missing: the mark recorder's own gate (no peel event while a glued pair moves in a group), which is the named request to the mark job.

**DOC-239 · Side handles and groups** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- The side handles work on a picked group only when every piece in it is turned by a multiple of 90 degrees (the stretch is exact there); otherwise only the corner handles show. A group scale clamps its factor once against the most restrictive piece so the shape holds, and re-cuts nothing until the mouse is released.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: Headless: rotated member hides the side handles; 20-member drag re-cuts nothing until release.
- Evidence: Built on 19 Dec (lane G3): `sideHandlesAllowed` (`groupCanvas.ts`) hides the side chips in `Overlay.tsx` and refuses an edge drag in `Viewport.tsx` unless every moved, non-glue piece is turned by a multiple of 90 degrees; the corner chips always show; a group scale clamps its one factor against the most restrictive piece (`scaleBoundsFor`, `clampScale`) and no gesture re-cuts anything while the pointer moves. Tested in `groupCanvas.test.ts` (quarter-turn rule, locked turned piece ignored, clamp property test). Headless on 19 Dec (lane H, `groupsCanvas.mjs` C3): with the demo tree and bauble turned off the quarter turns only the four corner chips and the pin show; set to 0 degrees the four side chips show and a side-chip drag stretches both pieces in one step labelled Stretch (undo restores). Missing: the 20-member drag re-cuts nothing until release (with GRP-15).

**DOC-240 · Project piece defaults are saved, undoable and checked on load** — *Met* (owner: piece defaults build job) · deduced

- Project.pieceDefaults (skill, attachment type) is optional and never written empty; on load skill is clamped to 0..1 and an unknown attachment id is dropped; every change is one undo step, a slider drag coalesces into one.
- Source: Deduced from U065 (18 Dec): the project file must keep the owner's choice; no reader for older shapes is needed (no users yet).
- Check: zip round trip; garbage values repaired; a second pass of the normaliser returns the same object; an old project without the field is byte-identical after a save.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`; tests `project/__tests__/pieceDefaultsFile.test.ts`, `state/__tests__/pieceDefaults.test.ts`. Model side built 18 Dec; interface side built 19 Dec; headless real-click runs `app/tests/ui/defaults.mjs` (700 checks) and `app/tests/ui/cardpicture.mjs` (22 checks) pass in six looks at two window sizes.

**DOC-241 · A piece's look resolves: own value, then project default, then font, then style per kind, then style** — *Met* (owner: piece defaults build job) · deduced

- The project default beats the style's per-kind values (a default of foam pads also reaches shapes in a style that uses another glue for shapes) and the font's suggestion; the panel and the builder use one shared rule, so the panel never shows what the builder does not use. With no defaults every look is unchanged.
- Source: Deduced from U065 (18 Dec): "default" must mean the same for every piece.
- Check: Parity fixture for every style x kind x overrides deep-equals the old look with no defaults; a precedence table test; a source scan finds no caller that passes only a style id without the project (or lists it on a commented allow-list).
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`; tests `model/__tests__/pieceDefaultsParity.test.ts`, `resolveLookCallers.test.ts`. Model side built 18 Dec; interface side built 19 Dec; headless real-click runs `app/tests/ui/defaults.mjs` (700 checks) and `app/tests/ui/cardpicture.mjs` (22 checks) pass in six looks at two window sizes.

**DOC-242 · Follow or custom is the piece's own stored value and nothing else** — *Met* (owner: piece defaults build job) · deduced

- Custom means the piece stores the value; follow means it stores nothing. No new layer field, so every saved project keeps its meaning. A style switch and a change of default keep custom pieces; new pieces store no look and follow.
- Source: Deduced from U065 (18 Dec).
- Check: A unit test over the follow state of one, several and mixed selections; a new piece's look is empty.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`; tests `model/__tests__/pieceDefaults.test.ts`, `ui/panels/__tests__/pieceDefaultsUi.test.tsx`. Model side built 18 Dec; interface side built 19 Dec; headless real-click runs `app/tests/ui/defaults.mjs` (700 checks) and `app/tests/ui/cardpicture.mjs` (22 checks) pass in six looks at two window sizes.

**DOC-243 · Changing a default rebuilds only the pieces that follow it** — *Met* (owner: piece defaults build job) · deduced

- A piece's build key comes from its resolved look, so a changed default rebuilds the following pieces and leaves custom pieces and tape alone.
- Source: Deduced from U065 (18 Dec): dragging the default skill slider must stay responsive.
- Check: Headless on the demo card: build keys before and after; a render crop of a following piece differs, of a custom piece does not.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`; test `build/__tests__/pieceDefaultsBuildKey.test.ts`. Model side built 18 Dec; interface side built 19 Dec; headless real-click runs `app/tests/ui/defaults.mjs` (700 checks) and `app/tests/ui/cardpicture.mjs` (22 checks) pass in six looks at two window sizes.

**DOC-244 · Saved cards keep 150 undo steps by default** — *Partly met* (owner: build order: H3a, W2) · user

- A saved card keeps the last 150 undo steps and up to 150 redo steps by default; the History panel footer still offers Off, 20, 50 and 150.
- Source: U071 (19 Dec, answered on the questions page), question history-steps, answer "150 steps".
- Check: Unit tests of the preference parsing and storage.
- Evidence: Built 19 Dec: DEFAULT_FILE_HISTORY_STEPS = 150 in app/src/project/history/format.ts, tests in app/src/project/history/__tests__/prefs.test.ts (all history tests pass). Measured 19 Dec (lane C, `GLUESDAY_HISTORY_GATES=1`): 150 ordinary steps on the heavy demo card are 47.6 KB raw, 10.1 KB deflated (gate 48 KB), save encode 3.7 ms (gate 20), open restore about 102 ms (gate 300), autosave 0.26 ms (gate 5); so 150 steps never reach the cap. The write cap `FILE_HISTORY_MAX_JSON_BYTES` is raised from 1 MB to 4 MB (as the autosave cap; the read cap is 16 MiB): 150 bulky steps (a 52 KB lettering rewritten each time) keep the newest about 76 instead of 19, oldest left out first, undo in the open session untouched; `trimNotice()` in `history/nav.ts` is the plain status sentence. Tests: `file.test.ts` (heavy 150, 40 heavy steps all kept, ordinary 150 never trimmed), `nav.test.ts`. Not met: the history is still not wired into save and open (`zip.ts`, `io.ts`; DOC-054 and others), so no status line is shown yet and the saved file does not carry it.

**DOC-245 · Document and desk answers confirmed** — *Designed* (owner: owner decisions build, docs/DECISIONS.md) · user

- The owner confirmed: new cards start in Dry fit (with an app preference "New cards start in"); undo can still go back over For keeps steps after leaving that mode; scraps appear on the desk by default and are off in exported pictures (a per-card switch turns them on); no tools on the desk.
- Source: U071 (19 Dec, answered on the questions page), questions new-card-mode, forkeeps-barrier, desk-scraps-default, desk-scraps-pictures, desk-tools.
- Check: See DOC-081, DOC-104, DOC-185, DOC-191 and DOC-192.
- Evidence: All as designed; none of the modes or scraps are built, so no code default changed.

**DOC-246 · History steps preview when hovering** — *Partly met* (owner: hover preview) · user

- Resting the pointer on a step button in the History tab (or focusing it with the keyboard) shows a small preview of the card as it was at that step, with the step's label, time and one line of how it differs from now. It changes nothing: no undo step, the card is not marked changed, the live scene is untouched. It appears after about 250 ms (at once on keyboard focus), never blocks the button, is skipped for the current step, and goes away on leaving, scrolling, Escape or a click.
- Source: owner, 21 Dec: "the history in the history tab should preview when hovering over the button".
- Check: Unit tests of the layout, difference line, hover timing and cache (`ui/panels/__tests__/historyPreview.test.ts`); look at it by hand in the History tab.
- Evidence: Built 21 Dec, seen: no. `ui/panels/historyPreview.ts`, `HistoryPanel.tsx` (HistoryPreviewPopover), `history.css`. Rendered preview seen: yes (21 Dec round 3, served app + dev server: layout thumbnail appears ~0.35 s after the pointer rests, the rendered bitmap swaps in at ~0.6-1.0 s, no console or GL errors, live view shows a few 60-117 ms frames while the offscreen engine renders; FIXED: the popover was position: fixed inside a transformed ancestor and landed off screen, it is now portalled to document.body; step icons seen only as the generic "Edit" icon because the test edits were unlabelled store edits; round 5 found a "Go back to here" chip over the "Start of the card" row while another row was hovered: CAUSE (22 Dec round 6, seen: yes, mouse hover on each of the 4 rows in headless Edge, note position read from the DOM) was not a stale hover but the app-wide sticky-note tooltip (`TooltipLayer`, from the row `title`) opening BELOW the hovered row, so for the row above Start (top 297-333, note at 341) it sat over the Start row, which has the same wording; FIXED: History rows no longer carry a `title` but `aria-description` (same text for screen readers), so no note opens (0 notes on all 4 rows; looked at, the Start row stays clear); the hover preview is the sighted hint. The hover preview itself was not re-checked in this round; was: built 21 Dec, not tried in a browser (only unit tests with a fake engine, tsc, the full vitest run, compilebench and identity 175/175 ok): the hover shows the flat layout drawing at once, then swaps in a real render (paper, cut, glue look, 240 px wide) from a second offscreen Engine (`new Engine({ viewport: false })`, own hidden canvas and GL context, `ui/panels/historyEngine.ts`), created once on the first hover in idle time, reused, disposed with the panel; bitmaps cached per step (24, `ui/panels/historyRender.ts`); any failure keeps the layout. Costs: one extra shader warm-up in the background after the first hover (a second GL context cannot share programs), step pieces are built by the shared piece workers (cached per layer in the preview engine). Left Partly met until seen.

**DOC-247 · History tab is themed and shows an icon for each step's kind of change** — *Met* (owner: history theme and icons) · user

- The History tab uses the same paper look as the other tabs (a paper Panel, rows like the Layers rows with hover, the current step as the yellow note with the red tab, undone steps faded, a handwritten empty-state line), from theme tokens only so it works in every look, light and dark. Each step has a small icon for the kind of change (moved, resized, turned, added, removed, copied, pasted, recoloured, wording, glue, cut, look, grouping, order, shown or hidden, locked, mode, peel marks, picture brought in, start). The icon is not a control: it is aria-hidden with a hidden word ("Moved") for screen readers, and also shows in the hover preview. Same at every level.
- Source: owner, 21 Dec: "the history section should also be themed and have a little icon next to each change to show the type of change".
- Check: `ui/panels/__tests__/historyKind.test.ts` (every real undo label and its kind), `historyPanel.test.tsx` (one icon with data-kind per row, not a control); look at it by hand in each look.
- Evidence: Built 21 Dec, seen: yes (21 Dec round 4: icons for move, rotate, colour, glue, text, add, hide, delete, start in Kraft and Midnight; the icon on the yellow current row was pale on yellow in Midnight, fixed in `history.css`). `ui/panels/historyKind.ts` (classifier from the label, because history entries carry only a label), `HistoryKindIcon.tsx` (stroke glyphs in currentColor), `HistoryPanel.tsx`, `history.css`. The kit's `Icon` set was not extended: it is multi-coloured paper cut-outs and a test pins its last icon.

**DOC-249 · A card that opens has four pages** — *Met* · user

- Front, inside left, inside right and back can all be designed. A single card stays as simple as before and renders pixel for pixel the same.
- Source: U072. Design: `docs/OPEN_CARD.md`.
- Check: `app/src/model/__tests__/pages.test.ts`; identity captures of the demo, edges, tape and bare probes equal to main (22 Dec).
- Evidence: `app/src/model/pages.ts`, `app/src/project/zip.ts` (readOpening).

**DOC-250 · Working across pages** — *Met* · deduced

- A page strip appears only on a folded card, with small real renders made when idle. Fit leaves room for it. Turning a page is no undo step; undo and redo work across pages and show the page of the change. Pieces move or copy to another page in the same place. A piece does not cross the fold.
- Evidence: `app/src/ui/pages/`. Not seen by the owner.

**DOC-251 · Style and paper belong to the whole card** — *Met* · deduced

- Changing the style recolours and restyles all pages in one undo step. Colour and printed picture are per page; paper, size, light, camera and skill are per card. (Default decided by the lead; the owner can change it.)
- Evidence: `app/src/project/styleSwitch.ts`, `styleFollow.ts`; test "a style is the card's".

**DOC-252 · Folding is offered for a new card** — *Partly met* · deduced

- A new card starts as a single card and is folded afterwards: Edit menu or the card's own menu, "Fold the card" (menus are the same in Simple and All settings).
- Missing: a choice in the New card dialog. A tenth control there breaks the dialog's Simple budget (at most half of All once All has 10 controls, and Simple has 8), so it needs the owner's say.
- Evidence: `app/src/ui/pages/pageMenu.ts`.

**DOC-253 · The fold of the open spread looks like one scored sheet** — *Partly met* · deduced

- A soft valley a few mm to each side, the side facing the lamp lighter and the other darker, with a thin broken line of worn fibres; never one even line. The fold is a straight line at every level (wander under 0.3 mm: a wavy one reads as a tear). Daycare folds off centre and askew, presses it unevenly and often leaves a failed second crease with a small buckle; Kindergarten slightly askew with one soft stretch; Master square.
- Source: `docs/research/PAPER_BENDING.md` 3.2 and 5; the owner's complaint about creases drawn as one even line.
- Evidence: `app/src/ui/pages/foldLine.ts`. Missing: not seen by the owner; no crack on dark printed card.

**DOC-254 · Print a folded card** — *Partly met* · user

- Folded once, on A4 or Letter or as a print-shop file with 3 mm bleed and marks. The back and inside are the card’s own pages; without pages the inside takes a typed message or is blank.
- Source: the owner: "Yes, with a blank inside or a typed message".
- Evidence: `app/src/export/fold.ts`, `paperPlan.ts`, `app/src/export/__tests__/fold.test.ts`, `app/tests/ui/export-paper.mjs`, `export-pages.mjs`. Missing: not tried on a real printer (duplex side, true size).

**DOC-255 · The saved file has the card’s true size** — *Met* · deduced

- PNG and JPEG carry their DPI; a PDF page is the card in millimetres.
- Evidence: `app/src/export/imageMeta.ts`, `pdf.ts`, `__tests__/export.test.ts`, `app/tests/ui/export.mjs`.

**DOC-256 · Save or send asks what the file is for** — *Met* · deduced

- Send, post, print at home, photo shop, print shop, just the picture: each starts with good settings; the settings are one step away; sizes in mm (inch). Copy and Share where the browser can. The card itself is never changed.
- Source: `docs/research/PRINT_AND_SEND.md` T1, T2. Evidence: `app/src/export/choices.ts`, `ui/dialogs/ExportDialog.tsx`, `app/tests/ui/export.mjs`.

**DOC-257 · A cut-out kit to make the card again** — *Met* · user

- Every visible piece once, in colour, at true size, with a thin cutting line, and a numbered guide in glueing order.
- Source: the owner: "Yes, pieces printed in colour".
- Evidence: `app/src/export/kit.ts`, `kitDraw.ts`, `__tests__/kit.test.ts`. Glue and tape are listed, not shown.

**DOC-258 · Printing leaves a white card’s paper bare** — *Partly met* · deduced

- For Print at home and Print shop (and the kit’s guide) the picture is divided by the blank card under the same light: blank card is 255, shadows, glue and tape keep their strength. A coloured card keeps its colour to the edge. Send, Post and Photo shop are as on screen.
- Evidence: `app/src/export/bare.ts`, `shot.ts`, `__tests__/bare.test.ts`, `app/tests/ui/export-white.mjs`. Missing: not tried on a real printer.

**DOC-259 · A coloured folded card is coloured all over** — *Met* · deduced

- Unused back and inside are printed in the card’s colour; "Save ink" under more settings leaves them white (a default the owner can change).
- Evidence: `app/src/export/choices.ts` (planFolded), `__tests__/bare.test.ts`.

**DOC-260 · The typed message reads well** — *Met* · deduced

- Capitals 5 mm for a few words down to 4 mm for a long text, over two thirds of the page width; smaller only when it would not fit; light letters on a dark card.
- Evidence: `app/src/export/paperDraw.ts` (messagePicture), `__tests__/bare.test.ts`.

**DOC-261 · One way to print** — *Met* · deduced

- File > Print, Ctrl+P and the minimal version go through the same code; the menu opens Save or send on Print at home.
- Evidence: `app/src/ui/menus/printCard.ts`, `app/src/quick/output.ts`, `app/tests/ui/export-pages.mjs`.

**DOC-268 · The folded card opens, closes and stands in 3D paper** — *Partly met* · user

- In the 3D paper mode a folded card can be seen Closed, Open and Standing and its outer edge dragged; a page in the strip turns to that page and editing goes on flat; Escape goes back. No other new control.
- A card that changes while it is folded up is folded again with what is on it now. If it cannot be folded, the flat page comes back and the status line says so. Evidence: `cardView.test.ts`.
- Source: the owner's yes to the card with four pages and the 3D paper.
- Evidence: `app/src/ui/pages/card3d` and its tests (every kind of layer on every turned page, both folds); drawing and handwriting seen on all four pages of both folds in the app. Missing: light through paper, 30 pictures a second while moving (median 45 ms, about 22 a second, at 99–100 % processor load; not measured on a quiet machine).

**DOC-271 · Paper snowflakes you fold, snip and unfold, and they can fall apart** — *Met* · user

- A sheet (colour and paper of one's choice) is folded, snipped with the mouse or a finger, and opened out into an ordinary piece on the card. Every snip can be taken back by itself, before and after. The skill decides how the scissors follow the hand and how the layers lie; what the cuts set free lands on the card as separate pieces, never by chance. "Surprise me" gives a different, real-looking flake each press. The folds show faintly on the card.
- Source: U079.
- Check: Shapes flyout, "Snip one"; `app/src/snowflake/__tests__`.
- Evidence: `app/src/snowflake/geometry.ts` (cut and unfold), `surprise.ts`, `SnowflakeDialog.tsx`; `geometry.test.ts` ("two notches that meet make it fall apart").

**DOC-272 · A drawing becomes a card of real paper pieces** — *Partly met* · user

- A photo or scan of a drawing (a child's, say) becomes pieces of paper on the user's own card: coloured areas cut from paper, lines as strips, each piece movable and changeable like any other; they arrive as one group named Drawing, in one undo step.
- Source: the owner's words were "Yes, build it".
- Evidence: `app/src/drawing`, `ui/dialogs/DrawingDialog.tsx`, `drawing/__tests__/vectorize.test.ts`. Missing: only tried on pictures made by a program, never on a real photo of a real drawing.

**DOC-273 · The card can be crumpled into a ball, thrown and smoothed out again** — *Partly met* · user

- The user's own card is squeezed into a ball, thrown, picked up and smoothed; the film is the real calculation, not a prepared one. The creases are saved with the card and show on screen, in export and in print. What comes loose follows the real glue. One undo brings the card back, and it can be stopped at any time.
- The outline stays wavy and the corners bent on the desk, in all three renderers, in saved pictures, films and the envelope. In print and in the cut-out kit it is straight, so that it fits the paper.
- Source: 22 Dec. The owner's answers: to the crumple experiment "Yes, with the ball and the throw"; about the edges "Yes on the screen, straight in print". About the film: "The physics look very off. It doesn't need to be fully realistic, but it needs to be a bit better than this".
- Check: Edit > Crumple the card…; `app/src/crumple/__tests__`.
- Evidence: `app/src/crumple/`, `render/creaseDraw.ts`, `render/edgeWarp.ts`, `crumple/__tests__/edge.test.ts`, `crumple/__tests__/film.test.ts` (gravity, bounces, no jumps, pieces), `crumple/__tests__/clock.test.ts` (the throw is always shown whole, nothing waits standing still), `ui/pages/card3d/__tests__/crumpled.test.ts`. Since 23 Dec thin paper takes many fine folds and thick card few and wide ones, and a card crumpled with nobody watching is the very ball of the film: hurried through, its middle stayed smooth (`crumple/story.ts` `stepFor`, tests in `film.test.ts`).
- Missing: a film can only keep up with 4000 points, so tissue crumpled while it is watched has coarser folds than tissue crumpled unseen. The edge is still straight in a JPEG or a post without a table, in the two inside pages as one picture, in VHS and CRT looks without a table, in the advent calendar, while a match is held or parts move, and on cards crumpled before 22 Dec. The handles round a picked piece, and where a click finds it, are at the flat place (a few mm off at the corners). White cracks are missing in 3D paper and Ray traced, and in Standard they show white over burnt paper and cocoa that came later. Shadows under raised edges are stronger in Standard than in the 3D modes. The hands in the film are only shadows. The ball prefers to lie with the picture up, but a roll can still leave little of it to see. Skip takes longer than 3 s on a busy machine. On a machine that is full the film can still hang for a moment (it goes on where it was). Not tried: a real printer, a real touch screen (only an emulated one).

**DOC-274 · Cards with parts that move, from ready-made mechanisms** — *Partly met* · user

- A door, a pull-up, a jumping jack and a wheel with a window, added ready-made or from the user's own piece. They move on the desk, in a file the receiver can move, and can be built from printed sheets with steps. At low skill they can jam.
- Source: 22 Dec. The owner's answer to the moving-parts experiment: "Yes, with ready-made mechanisms".
- Check: right-click a piece > Make it move; `app/src/mech/__tests__`; `docs/MECHANISMS.md`.
- Evidence: `app/src/mech/`. Missing: nothing has been built in real paper, so the measures are not checked.

**DOC-288 · Cards saved with 1.0.0 or later open in every later version** — *Met for 1.0.0* (owner: lead) · user

- A card saved with any release opens whole in every later one: every value and picture that was in the file is there, and nothing is complained about.
- Deduced: each release leaves sample cards; they are never changed to fit a new reader, the reader learns the old way of saving.
- Source: U099 (the owner starts to use the program); replaces NFR-055.
- Check: `src/project/__tests__/samples.test.ts` opens every card in `samples/`. New ones per release: `app/scripts/sample-cards.mjs <version>`.
- Evidence: three cards of 1.0.0: photos with a group and undo steps; burnt, crumpled, stained and folded with words inside; one of every kind of thing.

**DOC-287 · Moving parts keep out of the strip along the card's edge** — *Partly met* (owner: cloud/mech-strip) · deduced

- No part of a new mechanism reaches into the 1.5 mm strip kept free along the card's edge, cut as the builder cuts it, at rest, on its way and while it is played, at every level.
- Source: Deduced from DOC-274: a child's cut grows past the drawn outline and loose parts swing further than the room they were given, so pieces reached the strip (the backlog counted 115 of 240 at Daycare, 25 at Kindergarten).
- Check: the pieces of every kind at nine places on a card and in the middle of six cards (240 pieces) at the five levels: none in the strip; with room they are full size.
- Evidence: `app/src/mech/room.ts` (EDGE_MM 1.5 plus how far the cut reaches at the skill), `mech/make.ts`; test `app/src/mech/__tests__/strip.test.ts`: 0 pieces in the strip at every level. From `cloud/mech-strip`, accepted 23 Dec.
- Missing: a door over a picture (one wider than half the card opens past the edge and says so, docs/MECHANISMS.md) and jumping jacks glued for keeps can still reach the strip (by up to about 1 mm).

**DOC-281 · Sewing on the card: lines, words, buttons, and stitches instead of glue** — *Partly met* · user

- Craft box > Needle and thread: drag to sew a line or round a shape, click a piece to sew it on, or type a word and click. Stitch (running, back, cross) and thread colour. A button can be sewn on through its holes.
- A sewn piece is held at the stitches (also chosen under "Stuck down with"); moving it cuts the thread and leaves holes, under the same three rules as a glued piece.
- The needle goes in and out on screen (a click skips it) and in films. Skill: Daycare tangled with torn holes but readable, God-like even. A card that opens shows the back inside. The cut-out kit prints the line dotted with holes to prick.
- Source: 22 Dec. The owner's answer to the sewing experiment: "Yes, sew lines, words and buttons, and pieces instead of glue".
- Check: `app/src/craftbox/__tests__/stitches.test.ts`; sew a heart, a word and a button.
- Evidence: `app/src/craftbox/` (stitches, thread, sewn). Missing: nothing sewn in real paper to compare; a sewn piece's edges barely lift.

**DOC-290 · Poke holes through the card and what is glued on it** — *Partly met* · user

- Holes, the third choice of the Cut tool (key O): Pin, Awl, Pencil, Hole punch, one size. A click makes a hole, a drag a row. It goes through the pieces that lie there and through the card; what lies behind shows (table, cutting mat, inside page). Design: docs/HOLES.md.
- A hole belongs to the sheet it is in: it moves, turns, is copied and deleted with it. "Take away" removes single holes; undo works on every step.
- Shown in Standard, saved pictures, PDF, 3D paper and photos.
- Source: owner, 25 Dec 2026: "And I want to be able to puncture holes. How clean the hole is depends on skill".
- Check: `app/src/holes/__tests__/{make,through,mesh}.test.ts`; `node tests/holes/holeTool.mjs` (a first-time user's way through the tool); pictures with `node tests/holes/holePics.mjs`.
- Evidence: `app/src/holes/`, `app/src/build/{pokePiece,tapeHoles}.ts`, `app/src/render/holeCard.ts`, `app/src/ui/viewport/holeTool.ts`. Missing: the punched dot does not fall on the desk; in 3D paper and photos of one page of a card that opens the table shows in the hole, not the inside page (the tool says so).

**CUT-217 · Poked and punched holes look like holes in paper** — *Partly met* · user

- New holes are bent and torn paper: a dent to one side, a few tears that follow the grain, tongues that hang away from the tool, a torn band with fibres, the thickness of the card, graphite on the rim of a pencil's hole. A punched hole has a sharp line, its wall and now and then fibres or a hanging dot. No two alike. God-like has no fault and is still paper.
- Cards with holes saved before keep them exactly as they were.
- Source: owner, 25 Dec 2026: "The holes look artificial. They are too smooth and have a CGI look".
- Check: `app/src/holes/__tests__/{form,patch}.test.ts`, `app/src/project/__tests__/samples.test.ts` (holes-v1 and holes-v2); pictures with `node tests/holes/holePics.mjs` (`--old` for holes of version 1).
- Evidence: `app/src/holes/{form,lightForm,shadeSheet,sheetOf}.ts`, `app/src/raytrace/shape/poked.ts`, docs/HOLES.md "Version 2". Missing: 3D paper and Ray traced while one works show the rim as a lit picture on a flat sheet, only the photo bends it. Tape follows the dent in every view: paper tape tears short and crisp, plastic tape has a smooth lip that catches light (`app/src/holes/{tapeForm,tapeLight}.ts`, `app/src/raytrace/shape/pokedTape.ts`, tests `holes/__tests__/tape.test.ts`). The thinnest pin holes at Daycare and Kindergarten are a dent with a small dark crescent.

**SKL-075 · Skill decides how clean a hole is** — *Met* · user

- Roundness, size, tears, flaps, a second try beside the first, and the spacing and line of a row. God-like is exact. No level locks a tool. The skill is kept with the hole.
- Source: owner, 25 Dec 2026 (as above).
- Check: `app/src/holes/__tests__/shape.test.ts` (cleaner with every level, exact at God-like) and `make.test.ts` (the row).
- Evidence: `app/src/holes/{shape,make}.ts`.

**NFR-158 · Holes are kept for later versions, and cost nothing when there are none** — *Met* · deduced

- `pokes` is versioned; the outline of version 1 is pinned by a test and a saved card with holes is in the samples test. A card without holes draws the same bytes as before.
- Source: Deduced from "cards they save must open in every later version".
- Check: `app/src/project/__tests__/samples.test.ts` (holes-v1.gluesday), `app/src/holes/__tests__/shape.test.ts`; `tests/zoom/identity.mjs --capture` before and after: 25 Dec, the same file byte for byte.

**DOC-284 · Pictures made of pin holes that shine by candlelight** — *Partly met* · user

- Craft box > Pin holes: drag to prick a line, click for one hole, click a piece to prick round it (a little outside its edge, or through it), or type a word and click. Size of the needle (Pin, Needle, Awl), then how close together. No ready-made patterns.
- By day each hole is a small dark point in a raised rim (pricked from the back), so the picture is faint. With the candle each hole is a point of light with its own size and a soft glow, brighter near the flame, and it flickers. The first holes offer "Light the candle to see it". "The candle burning" film of such a card starts by day and then lights up. A pin picture may be dragged to a better spot (decided, the owner may overrule).
- With a card that was burnt, stained, crumpled, folded or put in the envelope the holes go with their paper; a moving part takes its own.
- The pin goes through everything glued there: a moved piece takes its holes, the card keeps its own; a hole later glued over goes dark. Skill: Daycare uneven with torn holes and strays, God-like perfectly even. The holes are saved (version 1) and undone like any change. The cut-out kit prints dots to prick; the making-of film shows the needle.
- Source: 22 Dec. The owner's answer: "Yes, with a needle tool". "You draw freely, or prick around one of your pieces."
- Check: `app/src/craftbox/__tests__/pins.test.ts`; prick a tree and a word, light the candle.
- Evidence: `app/src/craftbox/` (pins, pinSprite), `candle/flat.ts`, `ui/viewport/pinTool.ts`; tried in headless Edge, also burnt, with cocoa, crumpled, on the back of a folded card, on a door that moves and in the envelope picture. Missing: nothing pricked in real paper to compare; the folded card in 3D paper was not looked at.

**DOC-276 · The user burns their own card with a match** — *Met* · user

- Edit > Hold a match, or right-click on the card. Press to strike, move, let go; Space or the button blows it out; arrows and Enter do the same from the keyboard. One press is one undo step; Escape takes a burning press back. The next press works at once.
- Each material burns its own way (tissue at once, card stock after about 1 s held still, foil never, cotton wool fast, buttons and eyes blacken, hot glue browns and bubbles, glitter stays and blackens). A hole shows what is around the card: the cutting mat, or the table when it is shown. The fire goes out by itself at 42 % gone. "Burn the edges" is one click.
- Skill is the hand: God-like burns exactly where it points. Never a flash; reduced motion keeps the flame still.
- Source: the owner: "Yes, as a match I hold myself".
- Evidence: `app/src/burn/`, `model/burn.ts`, `build/burnPiece.ts`, tests `burn/__tests__/burn.test.ts`; tried in a headless browser in all three renderers. Not tried: a real printer, a touch screen.
- A card that folds (23 Dec): a burn goes through the board, onto the page on its other face, mirrored across the fold. For a card that lifts open that page is now the inside top, as on the printed sheet and the 3D card (it was the inside bottom), and a hole in its front shows the inside bottom (`burn/grid.ts`, `burn/underPage.ts`). In 3D paper, lying open, standing and shut, both pages of a panel have the hole (`ui/pages/card3d/folded.ts`, `book.ts`, from `three/scene3d/build.ts` burntRings), and each page's marks are a film of its own painted from that page (`three/render/flat.ts`): before, the panels had no holes, the marks of all pages shared one film painted from the open page, the inside showed a black and white band round unburnt paper and the front no burn. Tests: `ui/pages/card3d/__tests__/burntFolded.test.ts` (hole through both pages and the other panel whole, front and back agree, a film of each page's own; all failed first) and two in `burn.test.ts` (failed first). Pictures before and after: `docs/research/burnt-folded/`. A photo of a standing burnt card has the holes too; it still paints the marks of every page from the open one (raytrace/films.ts gives no pages).

**DOC-280 · Spill cocoa on the card, as a real part of it** — *Partly met* · user

- The owner saw the experiment and answered "Yes, as a real part of the card": the stain is saved and is there in pictures, films and what you send; the wet cocoa and the towel are made better.
- Deduced: stored per card, per piece and per page with a version and a check on load; one undo step; every renderer shows it; a slid piece takes its part and leaves a clean patch; waves as relief; "Spill cocoa" beside "Hold a match", by keyboard too; skill follows the card; a card without a stain is unchanged.
- Evidence: `app/src/spill`, `app/src/model/spill.ts`, `app/src/spill/__tests__`, `docs/experiments/SPILL.md`; used headless in Edge. Round 2: the stain runs right up to every piece (spill/wick.ts), a printed white card keeps it, felt tip blooms. Looked at headless: home print, envelope opened, making-of film frame, fifty years picture, folded card, glitter and tape, then crumple, then burn. In fifty years the cocoa stays brown on a coloured piece while its ink fades; a piece the wet glue slid leaves no torn mark. Partly: candle film, music box and a folded card in 3D paper were not looked at.

**DOC-282 · An advent calendar made from the card, with the user's own things behind the doors** — *Met* · user

- Save or send > Send to someone > An advent calendar: one press saves one web page file. "Choose what is behind the doors…" shows the card with its doors and all doors as a small sheet; each door takes a photo, a few words, a piece of the card, or stays a surprise of the program's that can be shuffled. A door can be dragged elsewhere. Kept in the project (`advent`, version 1), with undo.
- It counts down to Christmas Eve or any day, with 7, 12 or 24 doors. When several doors would be open at once the dialog says so and offers next year or fewer doors from today.
- A door not yet due rattles, somebody looks out, and it can be peeked behind by holding it down, which leaves the PEEKED tape. The dialog says that a curious person can find a way to see everything, and that photos and words are inside the file.
- Doors keep off lettering, windows and faces (the singing pet's marked face, else a guess); they may lie on a flat paper cut-out. They are spread over the card and never overlap: a dragged door stays, and those in its way move. 24 doors is the default, offered all year (coordinator's decision, the owner can change it).
- On a phone, a tap on a door smaller than a finger first brings the card closer (doors at least 44 px), a drag slides it, "Whole card" goes back.
- A photo is redrawn before it goes into the file: no camera data or position (tried with a made JPEG that had both).
- The page works by touch and keyboard, keeps still with reduced motion, draws nothing when nothing moves, remembers opened doors where the browser lets it, and asks nothing of the internet.
- Source: the owner: "Yes, and I choose what is behind the doors".
- Evidence: `app/src/advent/`, `model/advent.ts`, tests `advent/__tests__/layout.test.ts`; tried in headless Edge, the receiver's page also at phone size with touch. Not tried: a real phone, Safari, Firefox, a screen reader.

**DOC-296 · Holes in the two print files** — *Met* · deduced

- The home print and the print-shop file leave a hole in the card unprinted and draw a thin line round it to cut along, as for a cut card. A burnt hole keeps its brown, charred rim printed around it. Holes too small to cut (pin pricks) stay dark dots. Printing cannot burn paper.
- Source: docs/BACKLOG.md, "a burnt hole is missing in the home and print-shop files".
- Check: `app/src/export/__tests__/bare.test.ts`; burn and punch a card, save both print files, white card and coloured.
- Evidence: 27 Dec, `app/src/export/shot.ts` and `bare.ts`; the files were rendered in a headless browser and looked at. Also fixed there: a punched hole on a card with something burnable over it got a charred ring (`engine/Engine.ts`). Missing: not printed on a real printer; on a card with holes the page behind a folded card prints white in the holes.

**DOC-297 · The punched dot lies on the desk** — *Met* · deduced

- A hole made with the hole punch leaves a round dot beside the card: in its paper, with its print, slightly curved, some on their backs. A dot that still hangs in its hole does not fall. Pin, awl and pencil leave none. One undo step with the hole; tidied with the other scraps; cards saved earlier get none.
- Source: docs/BACKLOG.md, "the punched dot does not fall on the desk".
- Check: `app/src/desk/__tests__/dots.test.ts`; punch thirty holes, tidy, undo.
- Evidence: 27 Dec, `app/src/desk/dots.ts`; seen in a headless browser at 28, 120 and 300 %; five punches undone and redone, tidied and undone, saved and opened again; the dots lie there in 3D paper and Ray traced. Missing: not compared with a photo of real punched dots; a dot cannot be picked up and glued on.

**DOC-283 · The things on the card put on a show in a toy theatre, to watch and to send as a film** — *Met* · user

- File > Put on a show: a cast list with a picture of each piece (the hero, also acts, scenery, stays out), suggested by the program; one press starts. Save or send > Send to someone > A show: the film, MP4 (WebM where the browser cannot), with the craft sounds and one switch for them. The show is silent in the program.
- You choose who the hero is. The choice is kept in the card (`show`, version 1) and undone like any change. What is stuck onto a figure (eyes, buttons, stickers, hand lettering, tape) travels with it; a group plays as one.
- Skill is the stagehand: two or three mishaps at Daycare, different from card to card, none at Master and God-like. Fourteen troubles and fifteen mishaps. After the bow the curtain shuts and the greeting is the last thing seen in front of it; a card with no words ends on "THE END", one with no figure has a short show.
- Hands stay out of the picture except where a mishap needs one, and then it is a paper glove on a paper sleeve.
- Nothing of it is loaded before a show is asked for. The card is only read, in every renderer.
- Source: the owner: "Yes, to watch and to send as a film"; "you choose who the hero is, and save the show as a film; the hands are made better or kept out of the picture."
- Evidence: `app/src/theatre/`, `model/show.ts`, tests `theatre/__tests__`; tried in a headless browser in all three renderers; also a card that opens (the show is made from its front), 41 pieces, cancelling a film halfway, sound off, a changed cast saved and reopened, Simple and All settings. A figure that turns round shows the back of its own paper with the stick taped on. Not tried: a phone, a touch screen.

**DOC-291 · A torn card mended with gold** — *Met* · user

- Any card can be torn and mended with gold, as in kintsugi: the tear stays in the card, the gold is a raised, uneven seam of lacquer and gold powder that catches the light; the skill level decides how neat it is, God-like perfect. Shown in Standard, saved pictures, 3D paper and photos; one undo step; kept in the saved card; a card without it is drawn as before.
- Source: the owner: "Yes, on any card, and the skill level decides how neat the gold is". Design: docs/GOLD_AND_POST.md.
- Evidence: `craftbox/gold.ts`, `goldTear.ts`; `post/__tests__/goldPost.test.ts` (the tear is the same every time and goes edge to edge; at God-like the gold lies on it, at Daycare it wanders: the control; kept in the file). Headless browser: clicked, dragged and undone with the craft box; drawn at the five levels in Standard, and in 3D paper and photos (saved pictures of both). A card without it: the identity capture is the same, hash for hash, as with the sources before this work (compared before team/round-2 was merged in). The film of the card lays the gold along its tear; a moved piece leaves the tear where it was; deleting the mend (unlock first) gives back the same pixels as a card never mended, and undo returns it. Tests after the merge: src/post, film, project (samples too), craftbox, ui/level, 854 passed, 6 skipped; engine, state, three, crumple 550 passed, 7 skipped.

**DOC-293 · Gold mending looks like Japanese kintsugi** — *Met* · user

- A new gold mend breaks the card in a few parts from the point that was clicked (or along the drawn line): thin satin gold lines of changing width, a small round swell with sides level with the card and no shadow, dark brown-gold with bright grains instead of yellow; they fork, meet in small webs and run to the edge, with a chip or two filled with gold; the skill level decides how well it is done, and small children use paint and glue. "Pieces" says in how many parts. Cards mended before keep the gold they had.
- Source: the owner: "It's not looking quite right. Look up more examples of kintzugi. The Japanese style". Design and measurements: docs/GOLD_AND_POST.md 1.1.
- Evidence: `craftbox/goldBreak.ts`, `goldMend.ts`; `craftbox/__tests__/goldMend.test.ts` (every crack ends at the edge or in another crack; more pieces keeps the cracks that were there; God-like covers every crack, Daycare leaves some bare: the control; never brown, never high; a damaged file keeps the main crack); `samples/gold-v1.gluesday` opens with nothing lost. A card of the first form drawn with the code before and after, in Standard at three levels, 3D paper, ray tracing and a photo: the same but for rounding (at most 1 of 255 on a few px, as between two runs of the same code). Headless browser: clicked, dragged, Pieces moved, undone twice; Pieces is not in the Simple interface. Looked at beside photographs of 20 museum pieces. Tests: 2005 passed, 6 skipped (craftbox, post, film, project, model, build, scene3d, level, viewport). Not tried: the film of a mended card, a folded card, a touch screen.

**DOC-292 · A card that has been through the post** — *Met* · user

- A card can be sent through the post: bent and rubbed corners, soft creases, rub marks, sorting scuffs, a smudged invented postmark and a little dirt, all from one trip; a slider says how rough the trip was (right end rougher). Kept in the saved card, one undo step, can be taken back.
- Source: the owner: "Yes, with a slider for how rough the trip was". Design: docs/GOLD_AND_POST.md.
- Evidence: `post/`, `craftbox/postSprite.ts`; `post/__tests__/goldPost.test.ts` (a rougher trip is the same trip only rougher; the sheet of creases reads back; sending again replaces it; a card never posted has nothing of it: the control; kept in the file). Headless browser: sent from Style, The card; slider moved; undone; taken out; drawn at three strengths in Standard, and in 3D paper and photos. Ink and dirt lie over pieces, tape and letters in all three views (tests: drawn last, also after later pieces; a hot glue bead stays clean, PVA is the control; last in the film, without a hand; not copied; not on the inside of a folded card). A folded card posted on the front shows creases but no ink on its other pages (all pages rendered and looked at). Cold build on the desk computer, demo card at screen size: about 0.5 s plain, 0.9 s posted; the 300 dpi picture after that about 0.22 s for both.

### Rows added later

**DOC-289 · The crash note says what was lost** — *Met* · deduced

- A change made after the last save or automatic copy is not called saved.
- Source: backlog, next version after 1.0.0.
- Check: the note's words for a crash with and without a later change.
- Evidence: `ui/diag/__tests__/diagUi.test.ts`, `diag/__tests__/stepMarker.test.ts`. Not walked through with a real crash.

**DOC-294 · The making-of film keeps the card and the work in the picture** - *Partly met* (not yet judged) · deduced

- The whole card is in every picture with room round it, and the sheet or spot being worked on, with the fingers and the tool of the hand (the palm and arm may leave the picture). The camera steps back or aside only when the work would leave, and ends on the whole card a little closer. The table now runs on beyond the first view.
- Checked on four cards (upright with many pieces, lying, square with few, folded): no picture with the card or the work cut; largest step of the camera in one pose 5 to 10 % of the picture's width.
- Weak: the card is a little smaller in the picture than before (72 % of its height, was 84 %); at the start the card slides in from the edge; the hand that turns a page is as it was.
- Test: `film/__tests__/camera.test.ts`; in the browser `tests/film/camera.mjs`.

**DOC-298 - At the start Gluesday asks whether to open the last card** - *Met* (owner, 27 Dec: "No, ask if I want to open my last card at start up") - stated

- In the place of "Empty card!" or of the quick card's first page: the card's picture, its name and when it last changed, with "Open it" (Enter) and "Start something new" (Escape). On "How do you want to start?" it is the first choice.
- The last card is the one opened or saved last, whichever was later. If that was a file, the main button is "Choose the file": the browser does not let the program open it by itself. An older saved card is never offered in its place. A file that was changed and not saved comes back through "Unsaved work found!", as before.
- Not asked: together with or after the crash note or "Unsaved work found!"; for a card that is open in another window or is deleted; when a link opens something else; once anything was begun (a tool, a drop, a paste, Ctrl+O).
- It is there at once from what the browser remembers (name and date, nothing else; nothing leaves the computer). The picture is the saved card's own and comes from the helper a moment later into a place kept free for it. "Open it" pressed before that is remembered, and Escape still takes it back.
- The AI helper's "stopped unexpectedly last time" is one line in the question instead of a note beside it.
- Test: `src/project/__tests__/lastCard.test.ts`. By hand (a script, 27 Dec, headless, software graphics): each case above in both views, by mouse and by keyboard, 1440, 900 and 480 wide.

**DOC-299 · My cards: all saved cards with their pictures, easy to find** - *Met* (not yet judged) · owner
- "Can you also add a "view cards" or something like that for picking between all cards made" (owner, 27 Dec 2026, on the question about the last card).
- File > My cards (Ctrl+O; was "Open"), a button in "Open your last card?", a link on the page where one chooses how to start, and one in the quick card. Newest first, with picture, name and when it changed; more than six can be searched. Closed without a choice, the question is still there.
- Only cards saved in the program are in it; a card kept as a file is opened with Open file.
- Evidence: `project/__tests__/lastCard.test.ts`, `ui/project/OpenProjectDialog.tsx`.

**DOC-300 · Saving never waits long for the small picture of the card** - *Met* · deduced
- Every saved card gets its picture in My cards. Before 28 Dec a save waited up to 25 s for it, and then left it out for good (seen with a card with a glitter paper star, first time in a new browser).
- A save waits 4 s at most. A picture that comes later (within 2 minutes) is put into the saved card, only if the card on screen is still exactly the saved one and the file has not changed since. A new save waits until that is done.
- Evidence: `project/__tests__/latePicture.io.test.ts`, `project/io.ts` (`addPicture`).

**DOC-301 - The card view says which Gluesday this is** - *Met* (not yet judged) - user

- "I should be able to see cuttent version in the viewer". A small slip in the top corner of the card view: the program's version and the day and time it was built (updates come several times a day); the full id when pointed at; a click copies it. Not in saved or printed pictures.
- Test: `project/__tests__/updateCard.test.ts`.

**DOC-302 - A card with an older look can be brought up to date, seen before and after, in one undo step** - *Met* (not yet judged) - user

- "I want to be able to update save files to new version and accept that there will be differences". The slip says "This card has an older look" with "Update…" (also in the File menu): what will change in plain words with counts, the card before and after in the same place, "Update the card" or "Keep the old look". Places, sizes, words, colours, skill, glue, order, seeds, photos and history stay. A gold mend and the scraps on the desk stay as they were. Opening a card changes nothing by itself. A new mark of how things are drawn must be listed in the table of `project/newestLook.ts`.
- Test: `project/__tests__/newestLook.test.ts`, `project/__tests__/updateCard.test.ts`.

**DOC-303 - Saving an updated card does not lose the old one** - *Met* (not yet judged) - deduced

- The first time an updated card is saved over its own file, that file is first copied beside it as "<name> (older look)"; if it cannot be copied, nothing is written over. Autosave writes only the browser's own store, never a saved card.
- Test: `project/__tests__/updateCard.test.ts`.
