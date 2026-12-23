# A real crash with unsaved work: the walk-through (23 Dec)

DOC-020 to DOC-023 and DOC-048 were met in unit tests only ("no walk-through of a real crash"). This is that walk-through:
work that was not saved, the page killed in the middle of it, the backend killed in the middle of it, the app opened
again, and every button of the crash note pressed.

How: the app in Chromium (Vite dev server), one browser profile kept from page to page, as for a real user. The page
was killed with CDP `Page.crash` (no `pagehide`, as when the renderer crashes). The backend was killed with SIGKILL and
started again as `start.ps1` starts it (a backend started by hand and replaced within 2 minutes counts as restarted, not
crashed: `backend/applog.py`). The AI models were not loaded: none of this needs them.

Repeat it with `app/tests/diag/crash-walk.mjs` (its header says how; `--steps` runs some of them). It checks every step
below (53 checks), and says "was: …" where the step went wrong before the fix. Last run: all passed, in Chromium.

## What happened

| # | Step | What happened | Fix |
|---|---|---|---|
| A | A new card, 3 stars autosaved, a heart added, the page killed 1 s later | The note names the card, "autosaved just before that (3 pieces)", "The last thing you did was “Add Heart”". **Go back further…** lists only the steps before it; **Back** returns to the note; a step restores with the later steps in Redo. **Start fresh** and **Esc** keep the autosave, and the next start offers it with the corner note | – |
| B | **Restore my card**, then the page killed again within 90 s | The loop note. It said *"The last thing you did was go to “Add Star”"* (nothing had been done), and its leading button **Restore without the last change** restored an **empty card** with every step in Redo | 1 |
| C | Undo, then something else in the app (a selection, the view), then the page killed | The note said the last thing done was *“Add Heart”* (the undone step), and "without the last change" went a further step back instead of bringing the heart back | 3 |
| D | **Throw the autosave away** → **Keep it** → back to the note; **Restore the earlier copy (from …)**; later **Throw it away** | As designed: asked first, the earlier copy restored, the later card kept for a later start, then deleted | – |
| E | A new card started right after another, the page killed before its first autosave | The note said *"while you were working on “Old card”. Your card was autosaved…"*: the card before it, as if it was the one open | 2 |
| F | A saved card, killed while saved: **Open “…” again**; killed right after: **Open without the last change** (leads); killed again: **Go back further…** → **Open this step** | Opens as saved, one step back, at the step picked. After "Open without the last change" and a kill, the note said *"while you were working on “My card”"* (the card before the open) and that a step had just been made | 3, 4 |
| G | An unsaved card, then a saved card opened, the page killed within a second (the open-guard case of DOC-022) | The note led with the **unsaved card** as "the card you were working on", and did not offer the saved card that was open, nor opening it without its last change | 5 |
| H | A card opened from a file, killed right after: **Choose the file…** → "Open without the last change?" → yes; again: **Start fresh** | As designed: the file opens one step back, the step in Redo | – |
| I | Every piece deleted, then killed | The "earlier copy" note: **Restore the earlier copy** | – (see below) |
| N1 | The backend killed mid-work, then **Save** | The card goes to the downloads (as designed), but was then marked **saved**, with the older card of that name still in the projects folder | 6 |
| N2 | …then the page killed too, both started again | The note said *"It was saved, so nothing was lost"*, and **Open “…” again** opened the older saved card: the newest changes were only in the downloaded file, and nothing said so | 6 |
| N3 | The backend down while the page is killed and opened again; **Open “…” again** | The toast said the backend is not running, the note was gone, and an empty card was left | 7 |
| N4 | Only the backend killed, the page reloaded | The AI helper's note: **View its log** opens its log; it is not asked twice about the same crash; **Not now**. With the page crash too, step 2 adds **View its log** | – |

## The fixes

1. **Opening or restoring a card was recorded as a jump** (`diag/stepMarker.ts`). `installHistory` sets the store twice
   (the card, then its steps); the step marker took the second update for a jump from the empty history. Now any
   change of the store's `loaded` record is part of the load. Restoring after a loop now goes one step back, and the
   note says "It closed 2 seconds after the card was opened". Tests: `stepMarker.test.ts`.
2. **A new card killed before its first autosave** (`diag/crashCard.ts` `noteLead`, `ui/diag/text.ts`, `CrashNote.tsx`):
   the note says "while you were working on “New card”, before it was autosaved. The autosave has the card you had open
   before it: “Old card” (2 pieces)", and the button says **Restore “Old card”**. Tests: `crashCard.test.ts`,
   `diagUi.test.ts`, `crashNoteSteps.test.tsx`.
3. **Any update while Redo held steps was recorded as a new change** (`diag/stepMarker.ts`): the marker compared only the
   lengths of the redo list. Now the steps must change. Test: `stepMarker.test.ts`.
4. **The saved note named the card before the open** (`diag/crashCard.ts` `noteSessionCard`): `session.project` is
   written by the next autosave; the step marker at once. The note now takes the marker's name. Test: `crashCard.test.ts`.
5. **A saved card or file opened just before the crash** (`diag/crashCard.ts` `noteLead`, `diag/startup.ts`): the
   window's autosave is still the card before it. The note now leads with the card that was open (Open again, Open
   without the last change, Go back further…) and offers the autosave beside it as **Restore the unsaved “…”
   instead**, the way another window's unsaved card already was. The card's own unsaved autosave always leads.
   Test: `crashCard.test.ts`.
6. **Saving while the backend is down** (`project/io.ts`): the card still goes to the downloads, but stays **unsaved**
   in Gluesday. The autosave then keeps it, a crash offers **Restore my card** with every piece, and Ctrl+S saves it
   once the backend is back. The toast says so. Test: `offlineSave.io.test.ts`.
7. **The saved card could not be read from the note** (`diag/startup.ts`): the note comes back, so the user can try again
   once the backend runs, or start fresh. (Browser walk: `crash-walk.mjs` step N.)

`app/src/project/history` was not changed: none of the faults were there.

## Not fixed here

- **A card emptied by mistake, then a crash**: its autosave still holds the steps (Undo would bring every piece back),
  but a card without pieces counts as nothing to recover, so the note offers only the earlier copy, which can be up to 5
  minutes older. (`autosave.ts` `planRecovery`.)
- **File ▸ Download** marks the card saved too (by design). If the projects folder has an older card of that name, a
  crash then reopens that one as "saved, so nothing was lost". The same question as fix 6, for a download the user
  asked for.
- **The backend killed and started again by hand within 2 minutes** is taken for a restart, so its note is not shown
  (`backend/applog.py`, on purpose for development; `start.ps1` starts are reported).
- The walk ran in Chromium on Linux with software WebGL. The real app runs in Edge on Windows: `crash-walk.mjs` uses Edge
  by default (`--browser` for another).
