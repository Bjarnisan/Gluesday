# Stickers: design for a later wave

Status, 19 Dec: this is the design for a LATER wave. Nothing of it is built, and the first glitter slice
(docs/GLITTER.md, section 1) comes first. Do not start sticker work from this file before the glitter slice has landed
and the owner asks for it. The glitter face of a sticker needs the glitter layer and its renderer.

What this file is: the repo copy of the sticker build brief (revision 2, 18 Dec) and its open questions with
defaults, unchanged in substance. The sticker design body (about 80 KB) and the sticker contract (about 100 KB, types,
pure reference functions and a self-test) stay in the design notes and are not in the repo. The open questions
S-Q1 to S-Q21 below are non-blocking: each has a default and work proceeds on the default.

Amendments, 19 Dec (these change the text below):
1. Sliders read like their title: right is more of what the title says. Where the brief says "messy-to-neat controls
   keep neat on the right", the control names stay and the direction follows the title.
2. The default style is the flat cut-and-glue style; stickers must look right in it without raised pieces.
3. No backward-compatibility work yet; the version fields and seams stay (`look.sticker` v1, `normalizeSticker`).
4. The interface level kit (`ui/level/*`) exists: every new sticker control declares its tier, and `ui/level/budgets.ts`
   gets sticker rows when the wave starts.
5. The skill ladder is `model/skill.ts` (five levels, no gating, God-like makes no mistakes).
6. Every reference is labelled REAL or RENDERED; calibrate only on REAL photos.
7. A new small program compiles in at most 60 ms cold (NFR-093); gates in the brief that name a larger budget are
   replaced by that rule.
8. Shared files named in the brief's HIGH table may already have changed (the glitter slice edits `model/types.ts`,
   `project/zip.ts`, `render/contracts.ts`, `render/Renderer.ts`); re-read them before the wave and do not assume
   the line numbers.

---
## Build brief: stickers

The user asked for stickers as an option.

Read first:
- the sticker design (design notes, not in the repo) (revision 2);
- the sticker contract (design notes, not in the repo) (tsc --strict clean; `contractSelfTest()` 117 passed, 0 failed, about 0.25 s);
- the open questions (end of this file);
- the review log (design notes, not in the repo).

The contract is the source of truth for every number. Its mirrors are deleted on merge and imported from their
owners:
- the skill ladder from `model/skill.ts`;
- `LinerType` and `DeskLayerView.liner` from workspace;
- `PrintSurface` and `PaperPrint` from printadjust's `model/printMedia.ts`;
- `DeleteOutcome` from uidesign fx-core;
- `MARK_FRONT` and the peel rows from markdesign.

Paths are under `app/`.

## What a sticker is

- **Not a new layer kind.** Any image, text or shape piece becomes a sticker when its glue is the new
  self-adhesive `'sticker'` glue.
- **Faces.** It usually sits on one of six faces: paper, vinyl, clear, foil, puffy or glitter.
- **Border and cut.** The white border is the existing cut margin, and the cut is `'die'` ("Die cut"), printadjust's
  clean machine cut.
- **`look.sticker` v1** holds the sticker-only choices.
- **Entry points:**
  - the cutting-mat toggle;
  - the Glue chip;
  - the Sticker look section;
  - Make it a sticker / Turn back into paper;
  - Add → Sticker… (the AI prompt names only the subject).
- **Lay plan.** The defects are seeded data (`planLay`), never stored: bubbles, corner curls, edge lifts, fold-overs,
  handling creases, dust and fingerprints. Only the bounded misalignment is written into the transform.
- **Desk and delete.** A laid sticker leaves its liner on the desk (a workspace `LinerEvent`). Deleting peels it,
  crumples it and tosses it (a uidesign `DeleteOutcome {peel, crumple}`, ≤ 950 ms).

## Rules for every role

- **Skill ladder.** Five levels from `src/model/skill.ts`, with midpoints for gates.
  - God-like makes no mistakes: every lay defect × `beyondHumanScale`, which is 0 at God-like.
  - Physics (tent and wrinkle size) × `beyondPhysicsScale`, which is 0.75 at God-like.
  - Skill never gates a face, glue, cut tool or option (T7).
- **Neat on the right.** The only messy-to-neat control is **Rubbed down**: "Patted on" on the left, "Pressed flat"
  on the right.
- **Order by impact** in the Sticker section: Sticker made of, Border, Lay it again, Permanent / Removable, coating,
  From a sheet / Single, Each letter its own sticker.
- **No brand names** in UI text. The prompt strips "sticker", "die-cut" and "transparent".
- **No backward-compatibility work.** Keep `look.sticker.v` (`STICKER_FORMAT_VERSION` 1) and the `normalizeSticker`
  seam called from `normalizeProject`. `StickerWear` goes behind markdesign's `normalizePeel`.
- **Usability pass before UI hand-off.** Run playwright on the dev server at :5173 and never stop it.
- **Shared files** are edited only in one `// glitter wave: sticker` block, by the role named below, after the
  owner's handoff. Where glitter also has a block in the same file, the sticker block lands first.
- **References.** Calibrate only against real photos (each labelled real or render). If no real photo exists, hold
  the number to the contract's physics and a critic pass, never to a render.

## Roles and owned files (disjoint)

| Role | Owns (new files) | Shared blocks |
|---|---|---|
| **sticker-model** | `src/sticker/{faces,glue,params,presets,print,contactRows,desk,skill,register}.ts`: faces and `STICKER_FOIL_LOOK` / `PUFFY_LOOK`, the glue def and its rows, `StickerParams` + `normalizeSticker`, `STICKER_STYLE_PRESETS`, `STICKER_PAPER_PRINT` + `stickerPrintSurface`, `STICKER_PAPER_CONTACT` (puffy `floatsBelowStepMm` 0.8) + `STICKER_GLUE_CONTACT`, `deskLiner` / `backingScrap` + `FACE_LINER`, `stickerSkill`, and `register.ts` (the one place that calls every registry); `src/sticker/__tests__/model.test.ts` | `src/model/types.ts`, `src/project/zip.ts`, `src/model/papers.ts`, `src/model/glues.ts`, `src/model/styles.ts` |
| **sticker-build** | `src/sticker/{lay,heights,paint,visibility}.ts`: `planLay` with `LAY_LIMITS` soft caps, `CORNER_CURL`, `FOLD_FACTOR`, `HANDLING_CREASE`; `cornerLiftHeightMm`, `liftUndersideMm`, crowned `puffyHeightMm` through a 256-entry lookup; the `LiftModelHook` implementation; `paintSticker` for `GLUE_PAINTERS`; `visibleDefects`; `wrinkleFan`. Plus `src/sticker/__tests__/{lay,heights,paint}.test.ts` | none |
| **sticker-peel** | `src/sticker/{peel,wear,delete}.ts`: `STICKER_CLOCK` / `STICKER_GLUE_LINKS` / `STICKER_PEEL` rows, `stickerFront` (`FRONT_CARE` 0.9/0.95/0.95), `REMNANT_LOOK`, `FIBRE_TEAR_LOOK`, `StickerWear`, `deletePeelPlan` (lift 110, sweep clamp(180 + 2.5·diag, 220, 420), fold 150/130, toss 200; max 880 ms) and `STICKER_DELETE_OUTCOME`. Plus `src/sticker/__tests__/{peel,delete}.test.ts` | none |
| **sticker-render** | `src/render/stickerWrinkle.ts`: the tiny instanced `sticker-wrinkle` program writing into the under map after U3, compiled on demand. Plus `src/render/__tests__/stickerWrinkle.test.ts` | none (Renderer.ts lines are requests) |
| **sticker-ui** | `src/ui/panels/StickerSection.tsx`, `src/sticker/{commands,prompt,strings}.ts` (`makeItASticker`, turn back, lay again, `stickerPrompt`, `UI_TEXT`), `src/sticker/__tests__/ui.test.ts` | `src/ui/viewport/ContextMenu.tsx`, `src/ui/menus/MenuBar.tsx` + `actions.ts`, `src/ui/panels/LayerThumb.tsx`, `src/ui/ai/CuttingMat.tsx`, `src/ui/ai/GenerateDialog.tsx` |
| **sticker-tests** | `app/tests/stickers/*`: the playwright usability pass, the T12 prompt script, the T13 drag perf and the T14 cross-design id test (`ids.test.ts`, which also checks `LayerKind 'glitter'` in every kind list); `src/sticker/__tests__/contract.test.ts` (T1); `harness/scenes/sticker*.ts` and the G1-G16 gate scripts | none |

### HIGH table: shared files, one sticker owner each

| File | Role | Block content | Wait for |
|---|---|---|---|
| `src/model/types.ts` | sticker-model | six `PaperTypeId`s, `GlueTypeId 'sticker'`, `PieceLook.sticker?` | capture phase A merged; contact model-mixer S0a |
| `src/project/zip.ts` | sticker-model | `normalizeSticker` for every look | historydesign Gate 0 and H3a |
| `src/model/papers.ts`, `src/model/glues.ts` | sticker-model | `getPaperType` / `getGlueType` fall back to the side tables (the lists are not edited) | none (no design claims them; not in phase A) |
| `src/model/styles.ts` | sticker-model | one line appending `STICKER_STYLE_PRESETS` | capture phase A; contact model-mixer (skill numbers) |
| `src/ui/viewport/ContextMenu.tsx` | sticker-ui | Make it a sticker / Turn back into paper / Lay it again | uidesign ui-motion-shell; historydesign H2 |
| `src/ui/menus/MenuBar.tsx`, `actions.ts` | sticker-ui | Edit menu: Make it a sticker; Add → Sticker… | historydesign H2 → H3a → markdesign M4 → uidesign ui-craft → workspace |
| `src/ui/panels/LayerThumb.tsx` | sticker-ui | `GLUE_INK` row: a peeled-corner mark for `'sticker'` | uidesign ui-flat-sweep |
| `src/ui/ai/CuttingMat.tsx` | sticker-ui | the Sticker toggle (die cut, border = margin with white fill), live border preview at half scale | contact ui-mixer (which also adds printadjust's die chip) |
| `src/ui/ai/GenerateDialog.tsx` | sticker-ui | the Sticker toggle feeding `stickerPrompt(subject)`; the alpha subject is selected automatically | uidesign ui-flat-sweep |

Never touched by sticker roles:
- `src/model/factory.ts` and `src/engine/Engine.ts`;
- `src/render/Renderer.ts`;
- `src/glue/glueMap.ts`, `src/build/rasterize.ts` and `src/ui/panels/LookSections.tsx`.

### Requests to other designs (never edits)

| To | Request |
|---|---|
| contact model-mixer | `jitter: false` on the factory call for Add → Sticker… (one additive option on the Placing row); the `STICKER_PAPER_CONTACT` / `STICKER_GLUE_CONTACT` rows in `PAPER_CONTACT` / `GLUE_CONTACT` / `paperMech`, including the puffy `floatsBelowStepMm` 0.8; `bubbleSpec('sticker')` = 0 (the sticker brings its own bubbles through the lay plan) |
| contact glue-build (S2) | the `GLUE_PAINTERS` registry (`GLUE_PAINTERS.sticker = paintSticker`); a `LiftModelHook` call in `computeLift` for sticker pieces (heights in A at `STICKER_A_MM` 0.5 mm, bubbles to the bubble painter, undersides as albedo overrides); the `GLUE_WETNESS 0`, `GLUE_HEIGHT_MM 0` and `glueOutsetMm 0` rows |
| contact render-contact | `u_liftMm = STICKER_A_MM` for sticker pieces (scaled live during a Rubbed down drag by `liftAmplitudeMm(r_live)/liftAmplitudeMm(r_built)`); register and draw `sticker-wrinkle`; the "debris under" input that glitter also asks for (M7) |
| contact ui-mixer | `STICKER_SHORT_LABELS` rows for `PAPER_SHORT` / `GLUE_SHORT`; mount `<StickerSection/>` in `LookSections.tsx`; the "Sticker faces" chip group |
| markdesign M1-core / M3a | `STICKER_CLOCK`, `STICKER_GLUE_LINKS` and `STICKER_PEEL` rows; `stickerFront(k, care)` with `FRONT_CARE`; `REMNANT_LOOK` and `FIBRE_TEAR_LOOK` in the removal bake (budget ≤ 25 ms per 10k cells); `StickerWear` behind `normalizePeel`; the outcome-table test rows (T9) |
| uidesign fx-core / fx-overlay | `STICKER_DELETE_OUTCOME {r:'peel', d:'crumple', traits {linerBacked, stiff:false, sticksToItself}}` in `chooseDeleteOutcome`; `deletePeelPlan` supplies the peel start corner and poses; the reduced-motion 90 ms fade |
| workspace | reads `deskLiner` / `backingScrap(from, face, seed)` into `DeskLayerView.liner {lt, cut, pad, tl?, slit?}`; one `LinerEvent` at put-down (never while in the hand); `lk 'sticker'` derived from `isSticker(look)` |
| printadjust adjust | `STICKER_PAPER_PRINT` rows in `model/printMedia.ts` (`PaperPrint` + `substrate 'opaque' / 'transparent' / 'metallic'`): paper uncoated, vinyl and puffy glossy, clear glossy + transparent, foil thinCoated + metallic, glitter thinCoated; a laminate overrides the surface (gloss → glossy, matte → matteCoated), never the substrate |
| printadjust laser | none: `'die'` (shader id 9, "Die cut") is the default; `'laser'` stays a free choice with the real-laser look |
| render-environment tab | the shared default room (`ROOM_ENV_DEFAULT`: ceiling 1.5, structure 1.4, camera darkness 0.93 at σ 0.24 rad, ambient 0.22/0.22/0.235) through PassContext `u_envM`, the same room glitter uses. A prerequisite for G4, G14 and G15. |
| glitter (this design) | `GLITTER_GRAB.sticker 0.5` (done in the glitter contract) |

## Sequencing

0. **sticker-model, sticker-build and sticker-peel start now**, against the contract. They are pure modules with
   their own tests.
1. After capture phase A merges, sticker-model adds its shared blocks as soon as each owner hands off.
2. **sticker-build's registration goes live** after contact S0a (model-mixer: skill.ts, types, the factory option),
   S1 (render-contact: contact info, render-under) and S2 (glue-build: computeLift with the hook, the painter
   registry).
3. **sticker-peel's rows go live** after markdesign M1-core (rows and keeps registry).
4. The **desk liner** goes live after workspace (LinerEvent).
5. **Delete** goes live after uidesign fx-core and fx-overlay.
6. **Print rows** go live after printadjust adjust (`model/printMedia.ts`).
7. **sticker-render** starts after render-contact accepts the program; G4, G14 and G15 wait for the
   render-environment room and are reported as expected failures until then.
8. **sticker-ui** comes last, after the UI handoffs above; the usability pass comes before UI hand-off.
9. **sticker-tests** runs throughout. T14 runs once both designs' ids exist.

## Gates

**Unit and build**
- **T1:** `contractSelfTest`, 117 checks.
- **T2:** determinism with `?ids=fixed`.
- **T3:** rotation invariance (±0.05 mm).
- **T4:** rubbing down only removes defects.
- **T5:** rescale: no re-cut at 1.05×; at 1.2× there is a re-cut and the border measures 1.5 ± 0.1 mm.
- **T6:** no PIECE_FS change through S5.
- **T7:** no gating across all faces, cut tools, glues, levels and midpoints.
- **T8:** UI: one undo step; Turn back restores; the subject is auto-selected.
- **T9:** peel rows ±2 % at N 4000.
- **T10:** delete ≤ 950 ms, monotone poses, a 90 ms reduced-motion fade.
- **T11:** exactly one LinerEvent per put-down.
- **T12:** 20 prompts with no checkerboard and no double border.
- **T13:** a Border or Rubbed down drag on a 60 mm sticker stays ≤ 16 ms per frame (p95), with the full build
  ≤ 600 ms after release.
- **T14:** cross-design id completeness.
- **T15:** one misalignment: no factory jitter, and Lay it again never accumulates.
- The playwright usability pass.

**Render, against named real photos (GT = ground truth; MO = mood only)**

| Gate | What it checks |
|---|---|
| G1 | Border 1.0-1.6 % of height |
| G2 | Neatness vs the dot-sheet scan: the 0.375 midpoint and below are ≥ 1.7× factory scatter; Master is under ½; God-like is factory scatter only |
| G3 | Fringe |
| G4 | Foil at the app default, gold and silver: dark/light means differ by ≥ 150 levels, p5-p95 ≥ 4 stops, gold B/R 0.15-0.3 |
| G5 | Glitter face |
| G6 | Puffy shadow 0.5-2 mm |
| G7 | Clear-film edge (MO) |
| G8 | Removal shares |
| G8b | Removal shape (MO) |
| G9 | Stacked ridge |
| G10 | Peel start |
| G11 | Liner |
| G12 | Wrinkles (MO) |
| G13 | At Daycare, ≥ 80 % of 50 mm paper and vinyl stickers have a defect ≥ 10 ΔL* over ≥ 4 mm² |
| G14 | Gloss-face bubbles ≥ 6 ΔL* at Daycare |
| G15 | Puffy: highlight p95/p50 ≥ 3, crown visible, tent under the pillow ≤ 2 L* |
| G16 | Remnant and fibre-tear look |

## Measured numbers to start from

**Daycare visible-defect share** (contract `visibleDefects`, 50 mm, 300 seeds; Daycare / Kindergarten):

| Face | Daycare | Kindergarten |
|---|---|---|
| paper | 0.93 | 0.81 |
| vinyl | 0.86 | 0.67 |
| clear | 0.93 | 0.80 |
| foil | 0.96 | 0.89 |
| puffy | 0.74 | 0.51 |
| glitter | 0.98 | 0.88 |

**Lay skill at the five levels** (contract `stickerSkill`):

| Level | Angle SD | Position SD | q | Lift p | Bubbles (vinyl) | Fold p | Crease p | phys |
|---|---|---|---|---|---|---|---|---|
| Daycare | 8° | 3 mm | 0.10 | 0.30 | 2.31 | 0.30 | 0.40 | 1 |
| Kindergarten | 5.66° | 2.12 mm | 0.25 | 0.212 | 1.48 | 0.169 | 0.225 | 1 |
| Weekend crafter | 2° | 0.8 mm | 0.70 | 0.05 | 0.18 | 0.019 | 0.025 | 1 |
| Master paper artist | 0.7° | 0.4 mm | 0.90 | 0.01 | 0.02 | 0 | 0 | 1 |
| God-like | 0 | 0 | 1 | 0 | 0 | 0 | 0 | 0.75 |

**Caps:** tilt ±8°, offset ±4 mm (soft-capped at min(cap, 2.5 SD)).

**Corner curls:** 1-3 mm with a 30-140° roll. At Daycare the median is 1.5-2.6 mm, and the underside shows past 90°.

**Prototype** (`tuned.json` folded into the contract):
- Gates:
  - G3 passes.
  - G4 needs the camera darkness: span 17 without it, 154 with it, against a photo of about 170.
  - G6 passes (median 0.7 mm).
  - G8 passes after tuning:

    | Case | Shares |
    |---|---|
    | Ripped paper | 84/11/5 |
    | Careful, cured | 47/27/23 |
    | Tacky | 90 |
    | Vinyl | 82/12/6 |
    | Ripped vinyl, fibre tear | 100 |

- Daycare render:
  - bubbles were 3-4 L* (foil 9.4), so G14 needs the shared room;
  - corner lifts were 13-59 L* over 1.1-1.6 mm² at revision 1 heights;
  - the tent under puffy at Master was 18.6 L*, which `floatsBelowStepMm` now removes.
- Costs:

  | Step | Measured | Budget |
  |---|---|---|
  | `planLay` | 2.8-9.3 µs | — |
  | Paint fields, 2000 px, paper | 8.1 ms | — |
  | Paint fields, 2000 px, puffy | 62.2 ms | ≤ 20 ms via the lookup |
  | Build with SDF border | 135-574 ms | ≤ 600 ms on release; half scale while dragging |
  | Removal bake | 27-65 ms per 10k cells | ≤ 25 ms |
  | Raster marks at 720² | 670-930 ms | — |
  | Wrinkle compile | 8.4 ms | — |


## Open questions shared with glitter

| # | Question | Default |
|---|---|---|
| S1 | One camera/photographer darkness value for glitter, foil, gloss vinyl, clear film and puffy gel? | **Yes.** It is 0.93 strength at σ 0.24 rad, in the one shared default room (`ROOM_ENV_DEFAULT`: ceiling 1.5, structure 1.4, ambient 0.22/0.22/0.235). The render-environment tab owns it, and it reaches shaders through PassContext `u_envM`. |
| S2 | What happens to gates while the shared room has not landed? | Glitter G-R5 and sticker G4, G14 and G15 are reported as expected failures. They are never tuned against a stand-in rig. |
| S3 | Does glitter or debris under a later piece or sticker telegraph through? | **Yes**, through contact's requested "debris under" input: a 1 mm height map of heaps and seam lines, added to `hread` (M7). |
| S4 | Who owns blown-off glitter and sticker liners on the desk? | **The workspace.** Glitter calls `deposit()` per ink at commit (n ≤ 400). The sticker exposes `deskLiner` / `backingScrap`, and the workspace records one `LinerEvent` at put-down. Tidy up (keeps 30 %) and "Scraps in the picture" (default off) are the workspace's. |
| S5 | Order inside a shared file where both parts add a block | The sticker block lands first (one-liners), then the glitter block. Each block has exactly one owning role. |


## Open questions: stickers

| # | Question | Default |
|---|---|---|
| S-Q1 | Face for "Make it a sticker" | **Vinyl**: the white-bordered glossy sticker people picture. |
| S-Q2 | Border default | **1.5 mm white**; 2.5 % of the smaller side for small stickers; ≥ 0.6 mm. |
| S-Q3 | Lettering | **Each letter its own sticker** (alphabet stickers). One outline around the whole word is P2. |
| S-Q4 | Misalignment in Dry fit | **None.** Dry-fit moves are exact. The error is applied at each lay and bounded by the skill level (owner answer sticker-laying-slip, 19 Dec: "so it depends on skill level"): at most 8° and 4 mm at Daycare, shrinking down the ladder (the bound is min(8°, 2.5 SD) and min(4 mm, 2.5 SD) of the lay table below) to exactly 0 at God-like. Soft-capped, deterministic from the sticker id and the skill (`app/src/sticker/laySlip.ts`). It replaces the factory jitter. |
| S-Q5 | Removable by default at low levels? | **No.** Skill never changes options; **Permanent** everywhere. |
| S-Q6 | Die vs laser | **Settled:** `'die'` ("Die cut") by default. "Laser cut" is printadjust's real-laser look. |
| S-Q7 | A full sticker sheet on the desk | **No** in v1: a sheet piece with one gap (kiss-cut liner, pad 3-6 mm). |
| S-Q8 | What a bare liner gap looks like | Plain liner with a faint siliconised sheen [E]. No reference shows one. |
| S-Q9 | White underprint on clear stickers | **Off** (a pure filter) in v1. P2 toggle: "White under the print". |
| S-Q10 | Puffy look | **Glossy gel pillow**, crowned (`PUFFY_LOOK.crown` 0.2). A matte foam variant is P2. |
| S-Q11 | Peeling a sticker that has another sticker on it | Only the moved sticker peels; pieces above stay (markdesign rule). |
| S-Q12 | Fingerprints on gloss faces | Yes: the existing `finger` imperfection, scaled by (1 − tidiness). |
| S-Q13 | Removable adhesive and edge lift | No effect on the lay in v1 (removal only). Revisit with a photo. |
| S-Q14 | Vinyl stretch render | Build-time warp of albedo and fields around the start corner. There is no photo (gap 7). |
| S-Q15 | Laser on vinyl | A note only, plus a melted-bead edge. Never a gate. |
| S-Q16 | Should markdesign's cardstock Z rise for sticker peels? Ripped vinyl gives 100 % fibre tear, but Zhao's data are on filter paper. | **Keep** markdesign's row. The patchy fibre-tear look (`FIBRE_TEAR_LOOK`, cover 0.35-0.7) removes the stencil effect. Revisit with a real photo of ripped vinyl on card. |
| S-Q17 | Default foil colour | **Gold** `#d9a640` (the real seals); silver via the tint `#cfd3d6`. |
| S-Q18 | Factory jitter for Add → Sticker… | **Skipped** (`jitter: false`). The lay's skill-sized bounded delta (8° and 4 mm at Daycare, 0 at God-like) is the only misalignment. |
| S-Q19 | Puffy float threshold | **0.8 mm**: steps below it do not tent the pillow (contact row `floatsBelowStepMm`). |
| S-Q20 | AI prompt for Add → Sticker… | The subject plus ", flat illustration, bold outline". "sticker", "die-cut" and "transparent" are stripped. The white border is added in the app. |
| S-Q21 | Undersides on curls past 90° at low levels | On: the back colour and adhesive band show where a curl rolls past vertical (Daycare only in practice). |


## Compatibility to add later (no work now): stickers

There are no users yet, so no migrations, legacy parity gates or old-file readers. The sticker keeps a version field and the single seam (`normalizeProject` calling `normalizeSticker`). When there are users, these need care:

**Stickers**
- **`look.sticker` v1 → v2.** Add the step to `normalizeSticker` and keep reading v1.
- **`StickerWear` v1.** Goes through markdesign's `normalizePeel`.
- **Lay-plan algorithm.** `hashSeed`, `mulberry32`, the substream tags and every constant in `planLay` are
  effectively file format: changing them re-rolls every saved sticker's bubbles and lifts. Before the first release,
  add `layAlgo: 1` to `StickerParams` and keep old algorithms for old cards.
- **Face rows.** Changing a face's look numbers changes saved cards. Note it in release notes, or version the rows.
- **Side tables.** If sticker faces later move into `model/papers.ts`, the ids stay the same, so files are
  unaffected.
- **Glue id.** If `'sticker'` is ever renamed, map it in `normalizeProject`.
- **File types.** `.gluesday` files with stickers or glitter must open in later versions. `.xmascard` files never
  contain either.
- **Desk liners.** Workspace data, behind its seam.
