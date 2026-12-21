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

## 6. Follow-up pass (same day)

Scripted edits to `docs/REQUIREMENTS.md` only (a copy of the file before this pass is in the session scratchpad as `REQUIREMENTS.before2.md`).

Rows flagged in section 1 as questionable, decided from their own evidence (no Status word changed, because none is unambiguous):

- Met rows with a residual "Missing:" clause stay Met: UI-110 (hand run done, scripted headless run and photo-card export not), UI-112 (look at each paper's print not done), UI-113 (owner's own file not available), CUT-043 (owner decided "0.058" on 20 Dec, so Met by decision), GLU-076 (the early no-code note is already marked obsolete), NFR-052, NFR-017 (wave checks do not cite IDs yet). The clause lists a residual check, not a missing feature.
- Partly met rows TXT-10, AI-06 and DOC-042: section 1 said no gap was listed. That was wrong: each row's Note carries "Missing: no test ..." (a missing test or recorded check). Status Partly met is consistent. Left.
- Designed or Planned rows UI-27 (not built, deliberately skipped), UI-36 (not built), RND-136 (modules exist but are not wired, explicit "stays Designed"), RND-068 (not built), RND-142 (nothing built), NFR-090, NFR-116: evidence matches the Status. Left.
- DOC-075 stays Designed (its own behaviour has no evidence); its stale History sentence was already marked obsolete.
- The 7 Partly met list entries that were Met in their row (DOC-021, DOC-022, DOC-024, DOC-048, RND-043, CUT-043, UI-107) are gone from the list because it was regenerated (below). Their rows remain Met.

Repeated and stale sentences:

- The no-gating sentence ("Built 20 Dec as a static pin ... Missing: it does not enable every tool in 3 editing modes x 5 ladder stops") appeared on 98 rows (section 2 said about 110; 5 more rows mention `noGating.test.ts` in their own evidence and were left alone). Each of the 98 now reads "No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence." The rest of each row's Evidence is untouched.
- "Missing: No peel/ code in the app yet." on 40 rows (DOC-079 to DOC-139; DOC-092 was already fixed) now says the row's own behaviour has no evidence yet and names the peel code that exists (`app/src/model/peelMarks.ts`, `app/src/state/peel.ts`, `app/src/render/peelBake.ts`, all checked to exist) without claiming the row is built. Two other rows with "Missing: No code" (one mentions a peel/ module) were left, because they are specific to their rows.
- "Missing: No History panel, hover preview or split Undo button ..." on 13 rows now names `app/src/ui/panels/HistoryPanel.tsx` (exists) and DOC-246/DOC-247, again without claiming the row is built. DOC-075 was already fixed.

Index list: the "Partly met" list is a plain bullet list, so it was regenerated from the rows. It now holds all 333 Partly met rows, grouped by area with a heading line per area (CUT 74, SKL 13, PAP 24, GLU 45, CLR 5, RND 65, TXT 4, AI 2, DOC 49, UI 33, REF 2, NFR 17). 154 entries keep their existing hand-written "missing" text; 179 new entries take the first "Missing:" clause from the row (cut at a sentence end, 260 characters at most) or "See the row for what is still missing." where the row has none. The intro sentence about a "curated subset" was replaced.

Counts: no Status word changed in this pass, so the At a glance table (checked per area against the rows: all 12 areas and the Total row match, 1208 rows plus 31 Superseded bullets = 1239), the per-area sentences and the snapshot totals are unchanged; one sentence was added to the snapshot line.

Checks: the set of 1208 row headers is identical before and after; UTF-8, no BOM, 10292 CR and 10292 LF (all CRLF pairs), no mojibake, no BEL characters. BACKLOG.md untouched.
## 7. Third pass (same day): Status words, counts, list, headings

Scripted edits to `docs/REQUIREMENTS.md` only (copy of the file before this pass: session scratchpad `REQUIREMENTS.before3.md`). Rows with Status Designed whose latest Evidence says something is built or seen, with a stated gap, were moved to Partly met. No row was moved to Met (every one still names a gap). 19 Status words changed:

| Row | Was | Now | Reason |
|---|---|---|---|
| GLU-035 | Designed | Partly met | `contactLiftMm` built and tested, not fed into the shader; Lifted edges slider still not live from Pressing |
| GLU-040 | Designed | Partly met | `glueEvenness(skill)` exists and scales wet cockle for an explicit pressing; no stroke lumps |
| CLR-06 | Designed | Partly met | `oklabToLinearClipped` and `color/blackpoint.ts` built and tested; not wired, no per-medium values |
| CLR-24 | Designed | Partly met | Hold-to-compare "Show original" built and seen (21 Dec round 3); no `\` key or aria-pressed toggle |
| UI-02 | Designed | Partly met | Round 5 slice built and seen (panel title strips, tape tab, Layers panel only) |
| UI-11 | Designed | Partly met | PaperSelect built, seen and used at every call site; row height per level and some dropdowns still missing |
| UI-27 | Designed | Partly met | Prewarm built and seen on the built app (22 Dec round 6); full P1 trace, slow machines, scrollbar not verified |
| DOC-082 | Designed | Partly met | "Started": `peelMarksFor` and `withPeels` write `Project.peels` with tests |
| DOC-114 | Designed | Partly met | "Started": torn pulp bakes as a pale factor over the card |
| DOC-115 | Designed | Partly met | "Started": residue bakes 2-5 % darker |
| DOC-116 | Designed | Partly met | "Started": marks drawn from mark box and rotation with ragged edges |
| DOC-117 | Designed | Partly met | "Started": residue bakes a tide line along its edge |
| DOC-120 | Designed | Partly met | "Started": tape scars drawn at corners |
| DOC-121 | Designed | Partly met | "Started": foam scar drawn as a faint rectangle |
| DOC-131 | Designed | Partly met | "Started": marks seeded by `hashSeed`, equal for equal inputs (`peelMarks.test.ts`) |
| DOC-132 | Designed | Partly met | "Started": `capPeels` keeps the strongest 1000 marks |
| DOC-138 | Designed | Partly met | "Started": a Loose piece leaves no peel mark (`peel.test.ts`) |
| DOC-139 | Designed | Partly met | "Started (seen in a headless look)": `render/peelBake.ts` bakes and draws marks, on the main thread not a worker |
| DOC-142 | Designed | Partly met | Layers panel row exit built (`useExitList`, `layerRowExit.test.ts`); card rip, bend and crumple not built |

Left alone, evidence agrees with the Status: RND-136 (modules exist, not wired, stays Designed), CUT-023 and CUT-157 ("today:" describes old behaviour), UI-79 and UI-97 (In progress), UI-67, REF-12, REF-14, DOC-245, DOC-065 to DOC-078 and the other DOC-079 to DOC-129 rows that say their own behaviour has no evidence. No Met row says "not built" in its latest Evidence (NFR-052 only mentions a missing check). PAP-58 to PAP-62, GLU-149 and NFR-150 (added 21 Dec) have Status words that match their evidence.

Counts recomputed from the rows by script (1213 row headers plus 31 Superseded bullets = 1244):

| | Met | Partly met | In progress | Designed | Planned | Not started | Standing rule | Superseded | Total | User | Deduced |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Total | 358 | 357 | 3 | 373 | 70 | 2 | 50 | 31 | 1244 | 253 | 991 |

Rewritten: the At a glance table (areas PAP, GLU, CLR, DOC, UI and the Total row changed; PAP also gained 5 rows, PAP-58 to PAP-62, since the previous table), the 12 area-intro count sentences, and the snapshot line (1244 requirements, 253 user, 991 deduced, plus one sentence for this pass). The Partly met list was regenerated for all 357 rows: 333 existing entries kept verbatim, 24 added (PAP-58 to PAP-62, the 19 rows above) with their first "Missing:" clause, or a short hand-written gap where the row had none; the area counts in the list match the table.

Repairs found while doing this (all in `docs/REQUIREMENTS.md`, no row header changed):

- The "## Glue, layer contact, glitter and stickers (GLU)" heading had a sentence ("Update 21 Dec (lead): project/zip.ts sanitizeLayerOptionals ...") glued on to it, which broke the contents link. The heading is clean again and the sentence is now a "- Note:" line at the end of PAP-62, where it belongs (inkBleed clamp).
- The "## User interface (UI)" heading was missing (the UI intro sentence followed the DOC section directly, so the contents link had no target). Restored.
- 15 bare LF line endings (in PAP-61, PAP-62 and around the GLU heading, from rows written with LF only) were changed to CRLF. The file now has CRLF throughout.
- Not owner-quoted missing rows: every "(owner," quote in BACKLOG.md was checked against rows (see the results at the end of this section).

Checks: UTF-8, no BOM, no bare CR or LF, no mojibake, no BEL; the set of 1213 row headers is identical before and after (the new "## User interface (UI)" is a section heading, not a row).

Owner quotes in BACKLOG.md: 18 lines carry "(owner," (lines 11, 29, 36, 44, 89, 90, 103, 139 to 143, 161, 164, 179, 180, 196, 197, 215). A text search of REQUIREMENTS.md found each quoted phrase in a row (GLU-149, CUT-043, PAP-58 to PAP-61, GLU-141, NFR-150, GLU-142, UI-113, UI-115, DOC-246, DOC-247, UI-112, UI-114, NFR-021). The one exception is line 103 ("Unwired modules ... can you work on these?"): the individual items have rows (hand cursors SKL-60/63/64, pressing GLU-033, stickers GLU-103), but the bundled instruction has no row of its own. Not added in this pass, because it is not clearly a distinct requirement; the suggestion NFR-151 from section 4 still stands. No rows were added in this pass.
