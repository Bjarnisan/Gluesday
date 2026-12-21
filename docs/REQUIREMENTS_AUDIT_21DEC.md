# Requirements ledger audit, 21 Dec 2026

Scope: `docs/REQUIREMENTS.md` only (source code and git untouched). Method: PowerShell scripts parsed every row header (1237 rows found before this audit, 1239 after), read the Evidence lines of each row, and compared Status with the latest Evidence.

## 1. Status word versus latest Evidence

Scanned: 421 Designed, 71 Planned, 2 Not started, 3 In progress (looking for built or seen evidence) and 353 Met (looking for "not built" or "Missing" evidence).

Status words changed (30 rows). All were unambiguous: the Evidence itself says "Partly built", "Partly wired", "Built", "First slice built", "Started", or names the code that exists.

| Row | Was | Now | Evidence that decided it |
|---|---|---|---|
| CUT-110 | Designed | Partly met | "Update 20 Dec (partly wired)": exact-copy labels and status lines set |
| SKL-60 | Designed | Partly met | "Partly built": handCursor module wired into the viewport |
| SKL-63 | Designed | Partly met | "Partly built": stroke/size by skill, cursor live |
| SKL-64 | Designed | Partly met | "Partly built": handCursorSpec hot-spot |
| PAP-37 | Designed | Partly met | `PAPER_GRAIN[id].strength` in `model/grain.ts` holds the values |
| PAP-38 | Planned | Partly met | partial `PAPER_GRAIN` table plus `roughnessExp` and helper, tested; no consumer yet |
| GLU-032 | Designed | Partly met | CPU helpers `glue/contact.ts` exist and are tested (not wired) |
| GLU-033 | Designed | Partly met | "Partly wired": `look.glue.pressing`, Pressing slider, spread and cockle scaling |
| GLU-108 | Designed | Partly met | Note: lay-slip pure function `sticker/laySlip.ts` built with test (also fixed the stale "Missing: No code.") |
| CLR-01 | Designed | Partly met | "First slice built 20 Dec": `color/adjust.ts`, `photoAdjust`, Photo colour section |
| CLR-05 | Designed | Partly met | "Partly built 20 Dec", plus Oklab maths built 21 Dec |
| CLR-08 | Designed | Met | "Built 20 Dec (seen: yes (21 Dec ...))": seven sliders, typed value tested live |
| CLR-10 | Designed | Partly met | "Partly built 20 Dec": stored per picture, normalised on load, tests |
| CLR-14 | Designed | Partly met | "Partly (seen: no)": adjustment applied before piece build |
| CLR-22 | Designed | Partly met | "Partly built 21 Dec": typed values built; Shift+arrow and reset not |
| DOC-088 | Designed | Met | "Built:" glueCure model, fixInPlace, status line, tests |
| DOC-089 | Designed | Partly met | "Built:" persistence and checkbox; "Not built:" Peel-marks checkbox, hover preview |
| DOC-092 | Designed | Partly met | "Started (seen: yes ...)": editMode, ModeSwitch, Edit menu, peel behaviour seen in the app (also marked the stale "No peel/ code" line as obsolete in this row only) |
| DOC-098 | Designed | Partly met | "Built:" tugRisk and a "may tear" badge |
| DOC-112 | Designed | Partly met | "Started": fibre-tear marks drawn in `render/peelBake.ts` |
| UI-23 | Designed | Partly met | "Partly built": pane slide-in |
| UI-24 | Designed | Partly met | "Partly built": flags drop and rise |
| UI-25 | Designed | Partly met | "Partly built": timings done, skill feel not |
| UI-26 | Designed | Met | "Built (seen: no)", equal flag slots, source-check test (gate H4 not run) |
| UI-28 | Designed | Partly met | "Built as save/restore"; inner state not kept |
| UI-29 | Designed | Met | "Built (seen: no)", test; I1 not run |
| UI-30 | Designed | Partly met | "Partly built": snap rule done, reverse not |
| UI-31 | Designed | Partly met | Enter animations built; exit built for some overlays |
| UI-32 | Designed | Partly met | "Partly built": token set holds; sections not done |
| UI-33 | Designed | Partly met | "Partly built": inert on most overlays |

Also fixed: DOC-246 and DOC-247 had a malformed header (ASCII " - " instead of " — " and " · "); now in the standard row format.

Status questionable but left alone (flagged, not unambiguous):

- DOC-075 (Designed): evidence said "No History panel ... in the app yet". DOC-246/247 prove a History panel and hover preview exist. Marked the sentence obsolete in this row. Status left Designed because the row's own behaviour (preview waits for built pieces) has no evidence.
- UI-27 (Designed, "Not built, deliberately skipped"), UI-36, RND-136 (modules exist but are not wired, explicit "stays Designed"), RND-068, RND-142, NFR-090, NFR-116: evidence is consistent with Designed or Planned.
- UI-110, UI-112, UI-113, CUT-043, GLU-076, NFR-052, NFR-017 are Met but their Evidence still carries a "Missing:" clause (residual checks, or an obsolete "no code" note). Not a contradiction; no change.
- TXT-10, AI-06, DOC-042 are Partly met but their Evidence lists no gap. Cannot tell what is missing; owners should add the gap or promote to Met.
- 7 rows appear in the top "Partly met" list but are Met in their row (DOC-021, DOC-022, DOC-024, DOC-048, RND-043, CUT-043, UI-107). Left for the owners (the BACKLOG says DOC-024 and RND-043 became Met on 20 Dec).

Counts: 30 Status words fixed (26 moved to Partly met, 4 moved to Met: CLR-08, DOC-088, UI-26, UI-29), plus 2 malformed row headers (DOC-246, DOC-247).

## 2. Duplicate or redundant evidence

- The sentence "Built 20 Dec as a static pin: `app/src/ui/level/__tests__/noGating.test.ts`. Missing: it does not enable every tool in 3 editing modes x 5 ladder stops (the M4 E-gate)." is copied onto about 110 rows (CUT, SKL, RND, UI, NFR, REF, ...). It is the same no-gating pin on each, so it says nothing about each row's own build state, and is misleading when read as "Built". Not consolidated, because removing it from each row needs a per-row judgement and the sentence is not wrong; recommended: replace with one pointer to the pin (a single "Pinned by" entry in NFR) and delete the copies.
- "Missing: No peel/ code in the app yet." (41 rows, DOC-079 to DOC-139) and "Missing: No History panel, hover preview or split Undo button ..." (13 rows) are stale: peel code and the History panel now exist. I did not edit them on rows whose own behaviour is still unbuilt (only DOC-092 and DOC-075 changed). Recommended: each owner restates what is missing on their row.
- "Not built; no fx/ code in the app." appears on DOC-140 to DOC-184 (45 rows) and is correct and consistent.
- No other clearly redundant duplicates found. Multiple "Update 20/21 Dec" lines on one row (for example PAP-38, three updates) are additive, not duplicates; left as is.

## 3. Summary counts

The At a glance table, the per-area count sentences and the snapshot line were stale (table total 1233 against 1237 real rows; snapshot line said 1228/237/991; table user total 243 against 247). Recomputed from the rows by script (Superseded entries counted from the "Superseded in ..." bullet lists; a status like "Partly met (built, not seen in a browser)" counted as Partly met).

After this audit (including the 2 added rows and the 30 status moves):

| | Met | Partly met | In progress | Designed | Planned | Not started | Standing rule | Superseded | Total | User | Deduced |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Total | 358 | 333 | 3 | 392 | 70 | 2 | 50 | 31 | 1239 | 249 | 990 |

Updated: the table (all 12 areas and the Total row), the 12 area-intro count sentences (for example the CLR line now reads 1 met, 5 partly met, 25 designed), and the snapshot line (now 21 Dec 2026, 1239 requirements, 249 user and 990 deduced). The contents links (12 area anchors, At a glance, Recent changes, Compatibility, Appendix A) all match existing headings. Appendix A holds U001 to U071, matching the intro text.

Index lists: the "Gaps (Not started)" list matches the 2 Not started rows. The "Partly met" list (161 bullets) is a curated subset: 178 Partly met rows are not in it, and 7 listed rows are now Met. I added a sentence saying so (authority is the row Status and the table) rather than regenerate a hand-written list.

## 4. Owner-quoted requests in BACKLOG.md

BACKLOG.md has 18 lines with a quoted owner request "(owner, ... Dec)". Row match by distinctive phrase:

| Backlog line | Quote (short) | Row |
|---|---|---|
| 34 | "go though all the things ... these types of effects" | GLU-141 area (ATTACH_EFFECTS), found |
| 35 | "the method of sticking something down ..." | GLU-141 |
| 36 | "select what the paper should be printed on" | UI-112 |
| 37 | "This file could not be read as a picture" | UI-113 |
| 39 | "0.058" | CUT-043 |
| 61 | "yes" (rewrite history) and "OK to push" | NFR-021 (deduced; the user quote is not in the row) |
| 62 | "add a button ... fixed in place" | UI-114 |
| 63 | "ALWAYS WORK ON OUTSTANDING TASKS ..." | MISSING, added as NFR-150 |
| 64, 65, 66, 67 | hot glue reflects light, more examples, "very 2D", "merge and melt" | GLU-142 |
| 68 | "and work on the entire backlog" | MISSING, folded into NFR-150 |
| 71 | "hot glue isnt merged together when layerd ... environment light and sky box" | MISSING, added as GLU-149 |
| 94 | "Unwired modules ... No code to attach to ... Sticker pieces: gloss look, see-through clear backing, peel-off liner, one sticker per letter, Add > Sticker" | Partly covered: hand cursors SKL-60/63/64, pressing GLU-033, thickness and print rows, stickers GLU-103 and the desk rows (liner/backing, line ~6870), "Add -> Sticker" (AI section). The bundled instruction itself ("connect the unwired modules") has no row; suggest NFR-151 if the owner wants it tracked. Not added: no distinct measurable requirement beyond the rows above. |
| 96 | "copy photos from somewhere else, then paste" | UI-115 |
| 97 | "history ... preview when hovering" | DOC-246 |
| 98 | "history section ... themed ... icon" | DOC-247 |

Missing rows: 3 owner requests had no row (lines 63, 68 and 71); line 94 only partly covered. Rows added (user-sourced, seen: no, no fabricated evidence):

- **GLU-149** Hot glue melts together across layers and reflects the room. Status Partly met (the environment-reflection code exists at `app/src/glue/hotGlueShader.ts:24-27, 99`; the cross-layer merge has no evidence). Inserted at the end of the GLU section.
- **NFR-150** Always work down the backlog without waiting for the owner. Status Standing rule; evidence is the BACKLOG.md header (lines 3-7). Inserted at the end of the NFR section before the Superseded list.

Suggested, not added: NFR-151 "Connect already-built but unwired modules (contact helpers, hand cursors)" from line 94, Status Designed.

## 5. Encoding

REQUIREMENTS.md had 6577 mojibake runs, up to three layers deep (for example "Ã‚Â·" for "·", "Ã¢â‚¬â€" for "—", "Ã¢â€°Â¤" for "≤", "Ã‚Â§" for "§", "Ãƒâ€”" for "×", "â€™" for "’"). Fixed with a generic script: each non-ASCII run is re-encoded as Windows-1252 and decoded as strict UTF-8, repeated until stable (6549 runs changed, none left unresolved). Result: 0 mojibake characters remain; remaining non-ASCII is legitimate (· § — ≤ × ≥ ± ° − … Δ → ↔ “ ” ≈ µ ² etc.).

Also removed 3 stray BEL (0x07) control characters in UI-23 and UI-31 (PowerShell "`a" escape had eaten "`app/src/..." and "`ai.css"); the paths are restored.

File checks after writing: valid UTF-8, no BOM, 10085 CRLF endings and 10085 LF (no bare CR or LF), ends with CRLF as before. Line count was unchanged (10071) after the mojibake pass; it is 10085 now only because of the 14 lines of the two added rows.

Nothing was committed, staged or checked out. Only `docs/REQUIREMENTS.md` was edited and this file was written. Working copies of the original (`req_orig.md`) and the mojibake-fixed file are in the session scratchpad.
