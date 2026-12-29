# Gluesday requirements

This file lists everything Gluesday is meant to do, and how far along each item is. It is the place to check that no request has been lost.

It holds two kinds of requirement:

- **user**: something the user asked for. Every message is kept word for word in [Appendix A](owner-words.md#appendix-a-original-requests), numbered U001 to U071, and each requirement names the messages it comes from.
- **deduced**: something we worked out ourselves because a user request, a constraint or an obvious quality bar needs it, for example a number taken from research or a design decision. Each one says where it was deduced from and why. Deduced requirements are things we actually decided, not a wish list.

How this file is kept current:

- Every new request is added on the day it arrives, with its U-number, and linked to the requirements that carry it.
- When a request changes an earlier one, the old requirement stays, marked *Superseded* with a pointer to the one that replaces it.
- Each change to the app is checked against the requirement IDs it touches before it is committed, and the status here is updated in the same change.

Sources that are not repo paths are design notes kept outside the repo, named by a short name: for example "contact design", "mark design", "build order" (the plan of build waves W1 to W6), "work log 4" (a dated record of decisions and progress), or a running work item's brief. Repo paths are given as `path:line`.

Snapshot: 23 Dec 2026 (after the ledger audit; see docs/REQUIREMENTS_AUDIT_21DEC.md). Totals: 1339 requirements, 318 user and 1021 deduced. Second pass 21 Dec: repeated no-gating sentence, stale peel and History notes and the Partly met list regenerated from the rows; no Status word changed, so the counts are unchanged. Third pass 21 Dec: 19 Status words moved from Designed to Partly met (section 7 of that file), the table, area sentences and Partly met list were recomputed from the rows, and two damaged area headings (GLU, UI) and 15 bare line feeds were repaired. Pass of 22 Dec: statuses brought up to date with the code merged on main (read in code and tests; nothing was run), 13 owner requests added as In progress, and all counts and the Partly met list recomputed. Pass of 23 Dec: rows checked against the code (docs/research/LEDGER_CHECK.md), and all counts and the Partly met list recomputed by script. Pass of 25 Dec: the In progress rows and a few Planned rows checked against the code and git (no tests run); 31 status words changed and the table moved by the same. The Partly met and Planned rows as a whole were not checked, and the Partly met list below was not regenerated.

### Status words

| Status | Meaning |
|---|---|
| *Met* | Working in the code. Always backed by a file and line, a test name or a commit. |
| *Partly met* | Some of it works; the entry says what is missing. |
| *In progress* | A running work item covers it; the owner is named. |
| *Designed* | A finished design exists but it is not built yet; the design is named. |
| *Planned* | In the build order, but not designed in detail. |
| *Not started* | No code, no design and no owner. This is a gap. |
| *Unverified* | Said to be done, but nothing in the repo shows it (no file, test or commit); the entry says what is missing. |
| *Standing rule* | A process or behaviour rule that is followed all the time; the entry says how it is checked. |
| *Superseded* | Replaced by a later requirement; the entry names it. |

Owners are running work items (named like "realistic-cutting job") or a step in the build order (waves W1 to W6, roles such as "H2" or "M1", and the later waves L1 to L8: L1-L3 the UI design, L4 print-adjust and laser, L5 glitter and stickers, L6 workspace, L7 explainer, L8 deferred items). "owner: none" means nobody covers it yet, which makes it a gap. The UI design and the print-adjust design (with the laser) were finished on 18 Dec, so their items are *Designed* and owned by their later waves.

### Contents

1. [At a glance](how-it-changed.md#at-a-glance)
2. [Recent changes to fast-moving requirements](how-it-changed.md#recent-changes-to-fast-moving-requirements)
3. Requirements by area: [CUT](CUT-cutting.md#cutting-cut) · [SKL](SKL-skill.md#skill-skl) · [PAP](PAP-paper.md#paper-pap) · [GLU](GLU-glue-tape-glitter.md#glue-layer-contact-glitter-and-stickers-glu) · [CLR](CLR-colour.md#colour-adjustments-clr) · [RND](RND-rendering.md#rendering-rnd) · [TXT](TXT-letters.md#lettering-txt) · [AI](AI-ai.md#ai-ai) · [DOC](DOC-card-and-editing.md#document-and-editing-doc) · [UI](UI-screen.md#user-interface-ui) · [REF](REF-references.md#references-research-and-explainer-ref) · [NFR](NFR-speed-and-process.md#process-and-non-functional-nfr)
4. [Compatibility to add later](#compatibility-to-add-later)
5. [Appendix A: Original requests](owner-words.md#appendix-a-original-requests)

## Requirements by area

Each entry gives the ID and title, the status (with owner), whether the user asked for it or we deduced it, the requirement itself, where it came from, how to check it, and the evidence or what is missing.

## Compatibility to add later

Gluesday has no users yet, so no backward-compatibility work is done now (NFR-055). Every stored format keeps a version field and there is one place where loading can convert old data: `normalizeProject` in `app/src/project/zip.ts`, with smaller seams such as `normalizePeel` behind it (NFR-056, NFR-057, NFR-058). This is the list of what will be needed once there are users (NFR-059). Items come from the design notes of each area.

**Project files in general**

- Defaults for fields that older files lack, such as the light rig, handling and paper texture settings.
- Mapping the old per-style "finish" settings to the newer capture settings, and the old look calibrations (the legacy-parity items NFR-066 to NFR-069 were dropped, not done).
- The `.xmascard` reader (DOC-008) is existing code that may stay until it gets in the way; it gets no special handling for new fields.

**Layer contact and the skill mixer (contact design)**

- Map files written before the card maker settings existed to an explicit maker, if their look must be frozen (NFR-061).
- Convert `cut.skill` values saved before the five-level ladder, keyed by the file version.
- Optional parity mode for old looks (old pivots, old style elevation under draped pieces, no grain from the cut, edge features sized by build scale).
- Cards that used the old see-through alpha now render with the new rule; a per-card glue drying default would need a new field.
- Pin the cut scale and grain angle of old layers to reproduce old edges exactly.

**Undo history and autosave (history design)**

- Saved history snapshots go through `normalizeProject` one at a time (DOC-061); snapshots from older builds need the same conversions as files.

**Peel marks (mark design)**

- A version bump policy for the peel data, written next to `normalizePeel` (NFR-063).
- Chained migrations from version n to n+1, with a stored fixture file per release and a test that each loads, renders and round-trips.
- Keep peel data from a newer version read-only and preserved on save, instead of dropping it with a warning, with a "made by a newer version" notice.

**Die cut and laser split (laser design)**

- Layers, backgrounds and history snapshots saved with the old machine-perfect `laser` tool map to `die` when the file predates the split; bump the project version when the split lands.
- Older builds that meet `die` fall back to another tool; a reader that falls back to the knife could be shipped if older builds ever matter.

**Print-aware colour adjustments (print-adjust design)**

- Pin the print model and media table version in saved projects, because the always-on medium simulation changes how existing print modes look.
- Any change to a control's mapping bumps the adjustment version and adds a converter; new controls default to 0 and removed ones fold into the others.
- Older builds ignore the adjustments and show the photo unadjusted; consider a "made with a newer version" notice.

**Glitter and stickers (glitter and sticker designs)**

- Later glitter deposit formats go behind a version check; old deposits stay as saved, and "Redo the glitter" uses the new simulation.
- Sticker looks get version steps in their own seam; the sticker lay-out algorithm and its constants act as part of the file format, so they need a version before the first release.
- If the tool split lands, sticker looks that used `laser` map to `die`.

**Workspace scraps (workspace design)**

- The desk data has its own version and seam; later, unknown event kinds should be kept rather than dropped so newer files survive older apps.
- The outline codec has no version tag yet; retuning the scrap compaction after release may need a migration.

**UI look preferences (UI design)**

- Stored locally with a version field and one normalising entry point, never in card files (UI-22).

## Rows from team/next-fixes, 25 Dec (numbers to be given)

## Rows from team/next-thread, 25 Dec (numbers to be given)

## Rows from team/next-cpu-time, 27 Dec (numbers to be given)

## Rows from team/next-ray-speed, 27 Dec (numbers to be given)

## Rows from team/next-feels-instant, 27 Dec (numbers to be given)

## Rows from team/next-tape-2, 27 Dec (numbers to be given)
