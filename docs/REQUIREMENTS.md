# Gluesday requirements

This file lists everything Gluesday is meant to do, and how far along each item is. It is the place to check that no request has been lost.

It holds two kinds of requirement:

- **user**: something the user asked for. Every message is kept word for word in [Appendix A](#appendix-a-original-requests), numbered U001 to U053, and each requirement names the messages it comes from.
- **deduced**: something we worked out ourselves because a user request, a constraint or an obvious quality bar needs it, for example a number taken from research or a design decision. Each one says where it was deduced from and why. Deduced requirements are things we actually decided, not a wish list.

How this file is kept current:

- Every new request is added on the day it arrives, with its U-number, and linked to the requirements that carry it.
- When a request changes an earlier one, the old requirement stays, marked *Superseded* with a pointer to the one that replaces it.
- Each change to the app is checked against the requirement IDs it touches before it is committed, and the status here is updated in the same change.

Sources that are not repo paths are design notes kept outside the repo, named by a short name: for example "contact design", "mark design", "build order" (the plan of build waves W1 to W6), "work log 4" (a dated record of decisions and progress), or a running work item's brief. Repo paths are given as `path:line`.

Snapshot: 18 Dec 2026. Totals: 1169 requirements, 190 user and 979 deduced.

### Status words

| Status | Meaning |
|---|---|
| *Met* | Working in the code. Always backed by a file and line, a test name or a commit. |
| *Partly met* | Some of it works; the entry says what is missing. |
| *In progress* | A running work item covers it; the owner is named. |
| *Designed* | A finished design exists but it is not built yet; the design is named. |
| *Planned* | In the build order, but not designed in detail. |
| *Not started* | No code, no design and no owner. This is a gap. |
| *Standing rule* | A process or behaviour rule that is followed all the time; the entry says how it is checked. |
| *Superseded* | Replaced by a later requirement; the entry names it. |

Owners are running work items (named like "realistic-cutting job") or a step in the build order (waves W1 to W6, roles such as "H2" or "M1", and the later waves L1 to L8: L1-L3 the UI design, L4 print-adjust and laser, L5 glitter and stickers, L6 workspace, L7 explainer, L8 deferred items). "owner: none" means nobody covers it yet, which makes it a gap. The UI design and the print-adjust design (with the laser) were finished on 18 Dec, so their items are *Designed* and owned by their later waves.

### Contents

1. [At a glance](#at-a-glance)
2. [Recent changes to fast-moving requirements](#recent-changes-to-fast-moving-requirements)
3. Requirements by area: [CUT](#cutting-cut) · [SKL](#skill-skl) · [PAP](#paper-pap) · [GLU](#glue-layer-contact-glitter-and-stickers-glu) · [CLR](#colour-adjustments-clr) · [RND](#rendering-rnd) · [TXT](#lettering-txt) · [AI](#ai-ai) · [DOC](#document-and-editing-doc) · [UI](#user-interface-ui) · [REF](#references-research-and-explainer-ref) · [NFR](#process-and-non-functional-nfr)
4. [Compatibility to add later](#compatibility-to-add-later)
5. [Appendix A: Original requests](#appendix-a-original-requests)

## At a glance

| Area | Met | Partly met | In progress | Designed | Planned | Not started | Standing rule | Superseded | Total | User | Deduced |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| CUT | 42 | 51 | 0 | 47 | 25 | 0 | 0 | 6 | 171 | 36 | 135 |
| SKL | 7 | 5 | 0 | 39 | 9 | 0 | 1 | 8 | 69 | 13 | 56 |
| PAP | 20 | 13 | 0 | 4 | 17 | 0 | 0 | 1 | 55 | 7 | 48 |
| GLU | 8 | 16 | 0 | 92 | 5 | 0 | 0 | 0 | 121 | 21 | 100 |
| CLR | 0 | 0 | 0 | 31 | 0 | 0 | 0 | 0 | 31 | 3 | 28 |
| RND | 75 | 30 | 0 | 20 | 21 | 0 | 1 | 3 | 150 | 29 | 121 |
| TXT | 11 | 3 | 0 | 0 | 0 | 0 | 0 | 1 | 15 | 3 | 12 |
| AI | 14 | 1 | 0 | 0 | 0 | 0 | 1 | 0 | 16 | 2 | 14 |
| DOC | 43 | 38 | 0 | 159 | 2 | 0 | 0 | 1 | 243 | 29 | 214 |
| UI | 17 | 10 | 3 | 57 | 0 | 0 | 8 | 7 | 102 | 19 | 83 |
| REF | 35 | 1 | 0 | 4 | 0 | 1 | 8 | 0 | 49 | 12 | 37 |
| NFR | 53 | 12 | 0 | 44 | 3 | 1 | 30 | 4 | 147 | 16 | 131 |
| **Total** | **325** | **180** | **3** | **497** | **82** | **2** | **49** | **31** | **1169** | **190** | **979** |

### Gaps (Not started)

Nobody owns these yet, unless an owner is named. Each needs an owner or a decision to drop it.

- **REF-24** · Open calibrations need new photos (owner: user photos (REF-23)): Blocked until the user's photos arrive; the request is in `docs/OPEN_QUESTIONS.md`.
- **NFR-034** · Final end-to-end flow test (owner: lead, last step before hand-over): No final end-to-end run with `start.ps1` -Rebuild yet.

### Partly met

Each line says what is still missing. The full entry is in its area section.

- **CUT-006** · Laser cutter cut option (owner: build order: L4, print-adjust design): A real laser-cutter option, separate from the die cut, with kerf, browned wall, smoke and set-up skill (CUT-008, CUT-149).
- **CUT-016** · Scissor curves built from straight chords (owner: realistic-cutting job): Chord length does not grow with curve radius.
- **CUT-019** · Edge effects defined in millimetres (owner: build order): One mm rule for shapes, lettering, burned bites and dog-ears (contact design §5.3 cutPxPerMm; cut-scale-grain W2).
- **CUT-034** · Negative margin keeps tooth depth relative (owner: build order): Gross-mistake scaling and the detail level do not exist yet.
- **CUT-036** · Laser, stickers and offcuts respect negative margin (owner: build order: L5 and workspace roles): Sticker cutting (glitter-and-stickers job) and workspace offcuts carrying subject content (workspace job) per build order D11.
- **CUT-065** · Knife finer than scissors, scissors than tear (owner: realistic-cutting job): At skill 0 scissors bridge 7 mm vs torn 5 mm, so scissors are coarser than tearing at the bottom.
- **CUT-069** · Scissors accidental slit rate (owner: build order): Measured rate is about 5x the table.
- **CUT-070** · Overcuts only at concave corners (owner: build order): Lengths up to 6 mm at low skill (target 0.3-2 mm) and RNG-order seeding instead of arc-length seeding (contact design §6.5, gate G18; cut-scale-grain W2).
- **CUT-080** · Re-cut only above a threshold (owner: build order): No hysteresis: a tiny change across a bucket boundary (about 9 %) re-cuts, and drags re-cut while moving.
- **CUT-093** · Fine band keeps its size in mm (owner: build order): Shapes and lettering scale edge features with buildScale (`app/src/build/shapes.ts:621`, `app/src/fonts/lettering.ts:30`).
- **CUT-099** · Mirroring mirrors the existing cut (owner: build order): Grain angle mapped to -theta, tear lip / print side / glued face kept on the front, gate G30 (contact design §5.4, O27; build order D13).
- **CUT-114** · Edges reflect paper properties (owner: build order): Per-paper grain ratio (C1, model-mixer W1 PAPER_CONTACT), fibre-dependent edges for the non-torn tools, per-paper burned look (CUT-148).
- **CUT-118** · Dyed-through papers show own hue at walls (owner: build order): Lit x1.05-1.1 factor.
- **CUT-119** · Dyed-through edges lighter, same hue (owner: build order): Lighter (x1.15) and less saturated (x0.7) edge not applied.
- **CUT-124** · Grain: easier to cut along it (owner: build order): Scissors and knife ignore the grain, so wrapping paper is not easier to cut along it (contact design §5.2 GRAIN_EFFECTS; cut-scale-grain W2).
- **CUT-125** · Cross-grain wander at least 1.5x (owner: build order): Per-paper ratios (foil 1.0, printer 1.1-1.5), scissors response and gate G24 (cut-scale-grain W2).
- **CUT-126** · Every cut tool responds to grain (owner: build order): Scissors drift, knife pull-out, burned char spread, pinking/deckle irregularity and laser heat fringe have no grain response (contact design §5.2 GRAIN_EFFECTS; cut-scale-grain W2).
- **CUT-127** · Skill never removes the grain effect (owner: build order): No test.
- **CUT-132** · White band width per paper (owner: build order): Cardstock ply steps and the translucent grey-white newsprint band.
- **CUT-135** · Fringe length from paper fibres (owner: build order): The 0.5-0.9 x fibre-length rule and a longer, denser fringe across the grain on newsprint and wrapping paper (C7 cut-scale-grain W2; M8 in M3a W2).
- **SKL-35** · Only the renamed level names (owner: realistic-cutting job): `app/src/model/types.ts:76` comment '0 = toddler ... 1 = professional'.
- **SKL-36** · Skill names live in one table (owner: build order): `app/src/ui/kit/KitGallery.tsx:67` and `app/src/ui/kit/galleryMain.tsx:91` hardcode ['Daycare','God-like'].
- **SKL-37** · One shared ladder, no second ladder (owner: build order): Master slider, mixer channels and UI craft do not exist yet.
- **SKL-42** · God-like scales in the skill model (owner: realistic-cutting job): Nothing outside `skill.ts` uses the scales, so God-like cuts still make mistakes.
- **GLU-008** · More realistic contact between layers (owner: build order): The contact design is not built: glued pieces at glue-film height, the bump through the upper sheet, drape, calibrated contact shadow, wet show-through (GLU-009 to GLU-065).
- **GLU-010** · Rigid mounts keep the style elevation (owner: build order): Gate G2 (foam shadow at least 3x the glue-stick shadow) is not measured.
- **GLU-011** · Overlap decided from real outlines (owner: build order): No 0.25 mm tolerance and no raster fallback above 2000 vertices (outlines are decimated to 192 points per ring, `stacking.ts:29`).
- **GLU-024** · Lower texture sometimes shows through (owner: build order): No relief telegraphing (S2c).
- **GLU-031** · When real see-through is used (owner: build order): No T >= 0.10 rule for pieces overlapping a lower piece, no wettest-area rule, no Clay dry rule.
- **GLU-038** · Contact effects depend on glue use (owner: build order): No evenness control (Gluing/Spreading), no glue load map, no calibrated wet darkening.
- **GLU-045** · Wet glue darkens paper (owner: build order): No albedo-dependent film ratio (GLU-046), no wet/tacky/set state or glue clock, no calibration (G9, G9c).
- **GLU-054** · Wet glue lets more texture through (owner: build order): No wet show-through for printer-weight papers.
- **GLU-056** · PVA squeeze-out beads (owner: build order): No wet milky bead state, coverage not tied to Gluing mess (20-60 % at 0.5-1), backdrop-relative limits not checked, gate G17.
- **GLU-058** · Flooded PVA stays visible when dry (owner: build order): Not calibrated to gate G22 (0.5-3 L\* darker, b\* +2..+6).
- **GLU-059** · Tissue layers darken and saturate (owner: build order): Gate G12 numbers not measured.
- **GLU-060** · Wet glue cockles paper (owner: build order): No wet vs dried amplitude (dried <= 0.5x), no smoothing by pressing, wavelength not set by thickness, gate G20.
- **GLU-061** · Cockle cells about 30 mm (owner: build order): Cells are about 15 x 6.5 mm, not about 30 mm (20-40).
- **GLU-065** · Contact shadow at a piece's foot (owner: build order): No G15 profile (monotonic, filled by the receiver's subsurface spread, per receiving paper).
- **PAP-07** · Texture contrast matches real photos (owner: build order: paper-texture gates with render-realism-a): Parchment SD 3.9 is below its 5-7 band.
- **PAP-08** · Formation visible when zoomed out (owner: build order: paper-texture gates with render-realism-a): No measurement at view scale 0.35 or 0.5 on record (construction coarse SD >= 1.8).
- **PAP-09** · Texture keeps the average colour (owner: build order: paper-texture gates with render-realism-a): No measured mean-colour check.
- **PAP-22** · Transmitted light shows formation (owner: build order): Not calibrated (RG14: backlit CV within +-30 % of the photo and >= 3x reflected CV).
- **PAP-23** · Stacked sheets combine opacity (owner: build order): No RG13 check.
- **PAP-24** · Show-through is sharp at contact (owner: build order): Not sharp at contact: base radius 0.15 mm + 1.2 x thickness + diffusion length exceeds 2 x thickness + 1 px.
- **PAP-25** · Paper colour as seen on white card (owner: build order): No check that a sheet on white card renders at its picked colour +-1 level.
- **PAP-34** · Grain gives direction-dependent properties (owner: build order): No per-paper anisotropy table (only newspaper vs the rest for tears).
- **PAP-35** · One grain angle per piece (owner: build order): Shapes and lettering take their cut grain from the cut seed (`cut/index.ts:80`) while the shader uses the layer id (`Renderer.ts:1618`), so they differ.
- **PAP-39** · Texture follows the grain direction (owner: build order: paper-texture gates with render-realism-a): Formation elongation is 1.75:1, below the 2-3:1 target.
- **PAP-40** · No grain control in the UI yet (owner: build order): The per-layer grain field does not exist yet (LayerBase in `app/src/model/types.ts:146-163` has none; only PieceSource.grainAngle in `app/src/build/types.ts:71`).
- **PAP-42** · Real paper thickness drives effects (owner: build order): No bump through upper sheets (contact design §3, rc S1 W3).
- **PAP-51** · Plate misregistration values (owner: build order): Halftone/magazine have no misregistration at all.
- **RND-001** · Hand-crafted look through shaders (owner: build order): No side-by-side check against real paper photos.
- **RND-060** · Up to two coloured shadows (owner: build order: W5/W6 render-realism): No measurement that the key shadow under the Christmas preset lowers b\* by 3-8.
- **RND-063** · Photographer silhouette in rooms (owner: build order): Calibration of the room reflections (R-14, W5 render-realism-a, RG7).
- **RND-069** · Foam-raised pieces cast offset shadows (owner: build order): Penumbra from the light's source size (R-02, W3 rc S1 / W6 render-realism-b).
- **RND-074** · Sub-pixel detail averages, never aliases (owner: build order): No aliasing/moire gate.
- **RND-075** · Shading in linear light (owner: build order: W5/W6 render-realism): Compositing and accumulation happen on sRGB-encoded values, not linear light.
- **RND-078** · One reflection source; matte stays stable (owner: build order: W5/W6 render-realism): No test that matte paper stays within a colour difference across rooms.
- **RND-084** · Christmas evening lighting numbers (owner: render-defaults job): Ambient is 0.32, not the stated 2-5 %.
- **RND-091** · Camera settings grouped apart from room (owner: build order): Split of photographer and camera rows (capture-B A-3, W1).
- **RND-104** · Three capture groups (owner: build order): The 'Screens and tape' group stays hidden until W1 capture-B.
- **RND-105** · Capture gallery and sub-types (owner: build order): Sub-types of VHS, CRT and the capture C modes (W1, W4).
- **RND-109** · Gallery thumbnail for every mode (owner: build order): vhs and crt thumbnails (W1 capture-B A-7).
- **RND-113** · Capture framing options (owner: build order): Whole-frame (4:3) framing ships in W1 capture-B.
- **RND-114** · VHS tile label (owner: build order): The tile is hidden until VHS ships (W1 capture-B).
- **RND-115** · Editable date stamps (owner: build order): VHS stamp on screen (W1 capture-B).
- **RND-116** · VHS real video grid and OSD (owner: build order): VHS rendering (W1 capture-B).
- **RND-119** · Film grain strength without tiling (owner: render-defaults job): No measurement of grain strength at fit zoom.
- **RND-122** · Capture dust visible on dark paper (owner: build order): Luminance-relative dust tone (capture-B A-9, W1).
- **RND-127** · No tile seams in threshold looks (owner: build order): No repo test for seams.
- **RND-128** · Capture export matches the viewport (owner: build order): Colour-difference gate in the repo (W1 capture-B).
- **TXT-03** · Fonts legible at small sizes (owner: build order: tests-gates): No per-style legibility gate at the small size.
- **TXT-15** · Copied words re-cut every letter (owner: build order: L1-L3, UI design): A fresh seed may also change ransom faces and random colours.
- **AI-11** · Sticker outlines and sticker designs (owner: build order: L5, glitter and sticker design): No 0.5 alpha threshold, island drop or hole fill on the alpha.
- **DOC-020** · Crash note leads with the card (owner: build order: H3b, W2): The decision code is not wired into the crash note.
- **DOC-021** · When 'without the last change' leads (owner: build order: H3b, W2): Not wired into `CrashNote.tsx`.
- **DOC-022** · Crashing saved card reopens one step back (owner: build order: H3b, W2): The open guard is not called from the open path.
- **DOC-024** · Recovery runs the project normaliser (owner: build order: H3b, W2): Autosave recovery skips normalizeProject today.
- **DOC-046** · Undo history saved in the file (owner: build order: H3a, W2): Not wired into `zip.ts` / `io.ts` save and open.
- **DOC-047** · Undo after reopening (owner: build order: H3a, W2): Reopened files do not restore undo yet.
- **DOC-048** · Reopen without the latest change (owner: build order: H3b, W2): No "without the latest change" option in the app yet.
- **DOC-050** · Undo entry contents (owner: build order: H2, W1): Store entries have no timestamp or stable id.
- **DOC-051** · History stored as diffs (owner: build order: H3a, W2): In-memory undo and saved files do not use it yet.
- **DOC-052** · `history.json` inside the project zip (owner: build order: H3a, W2): `zip.ts` does not write `history.json` yet.
- **DOC-053** · History applied only on a matching base (owner: build order: H3a, W2): Not wired.
- **DOC-054** · Saved history length preference (owner: build order: H2 W1, H3a W2): No UI for the preference.
- **DOC-055** · Redo saved without missing pictures (owner: build order: H3a, W2): Not wired.
- **DOC-056** · Removed photos kept only by opt-in (owner: build order: H2 W1, H3a W2): No opt-in in the UI.
- **DOC-057** · Autosave keeps history too (owner: build order: H3b, W2): `autosave.ts` does not store history yet.
- **DOC-060** · History never blocks opening (owner: build order: H3a, W2): The open path does not read history yet.
- **DOC-061** · History snapshots pass the migration seam (owner: build order: H3a, W2): Not wired.
- **DOC-062** · Clean only when state and redo match (owner: build order: H2, W1): The store dirty flag does not use it yet.
- **UI-01** · Whole UI in cut-out paper style (owner: build order: L1-L3, UI design): Native select popup (`ui/kit/index.tsx:359`) and other native-looking controls remain.
- **UI-22** · UI look preferences stored locally (owner: build order: L1-L3, UI design): No version field and no single normalising entry point for UI prefs.
- **UI-41** · Less motion setting (owner: build order: L1-L3, UI design): No in-app 'Less motion' setting.
- **UI-63** · Plain laser and die descriptions (owner: build order: L4, print-adjust design): No separate laser and die tools with their own plain descriptions yet.
- **UI-68** · Render tab works in all themes (owner: UI usability job): No recorded check in all six themes and no 340 px tab-bar fit check.
- **NFR-057** · Version field on every stored format (owner: build order: W1 M1): Peel state does not exist yet.
- **NFR-058** · One migration seam on load (owner: build order (H3b W2; M1 W1 for normalizePeel)): Autosave restore bypasses normalizeProject (`autosave.ts:821`).
- **NFR-085** · Frame and build time budgets (owner: build order: tests-gates): No gate for the 400 ms piece build from a full-card photo.
- **NFR-087** · Glue map under 100 ms (owner: build order: tests-gates): The test asserts < 500 ms, not < 100 ms (its comment says 55-75 ms).
- **NFR-089** · First frame under 5 s (owner: build order: tests-gates): No recorded cold-start < 5 s measurement.
- **NFR-115** · History cost budgets (owner: build order: H2 W1, H3 W2): G5, G7, G8, G10, G11 need the wired app.
- **NFR-118** · Paper and lighting budget (owner: build order: tests-gates): No recorded numbers for compile +20 %, shadow 60 ms, 12 MB.
- **NFR-119** · Export matches the viewport (owner: render-defaults job): No ΔL\* 2 viewport-vs-export check.
- **NFR-120** · Capture cost budget (owner: build order: capture B W1, capture C W4): No recorded compile and frame-cost numbers.
- **NFR-121** · Clean capture cost (owner: build order: capture B W1, capture C W4): No recorded compile and frame-cost numbers.
- **NFR-123** · VHS and CRT budget (owner: build order: capture C, W4): No recorded VHS/CRT costs or VRAM numbers.
- **SKL-17** · Style masters placed by who makes them (owner: build order: W1 model-mixer S0a): there is no STYLE_MAKER and no Cutting channel yet, so the self-test 'Cutting channel = converted style cut.skill' cannot exist; model-mixer S0a adds STYLE_MAKER[id].master =...
- **RND-012** · Per-style tables include Cut & Glue (owner: build order: W1 model-mixer S0a (STYLE_MAKER); L1-L6 later designs (build_plan D21)): the later designs' tables (STYLE_MAKER, UI, workspace, glitter and stickers, print adjust, contact) are not built, so none carries a cutglue row yet and the STYLE_MAKER compile-time...
- **RND-018** · Style defaults usable untouched (owner: lead, final end-to-end review (NFR-034)): 'looks good and is pleasant to work on' has no recorded per-style visual sign-off (the 11-style gallery sheet and new-card shots sit in the scratch folder, not the repo), and three...
- **RND-019** · Every setting has a good default (owner: every wave: usability pass (UI-72)): no test or review covers 'every setting': the lights and table presets, the paper, glue and cut sliders outside the style tables, the Letter colours panel and every control added later...
- **RND-025** · Demo cards keep their acutance (owner: build order: W4 capture C): at export scale 2 the deep chart reads 0.92 to 0.946 for the camera-captured styles (Cut & Glue 0.927 at skill 0, 0.936 at its own skill, 0.946 at 1; Diorama 0.920 to 0.936) and is only...
- **RND-028** · Lo-fi looks bounded and crisp (owner: build order: W1 capture-B (VHS, CRT); W4 capture C (retro)): the bound is not 1.60x: the compact digicam measures 1.86x Clean at export scale 1 and the gate allowance was raised to 1.9x on 18 Dec (LIMITS.edgeExempt,...
- **RND-034** · VHS and CRT default to the crisp end (owner: build order: W1 capture B): there is no VHS or CRT render stage in `app/src/render` yet (only the model and plan code), so the luma edge rise toward 1 px at 720, the chroma smear toward 16 px and the sharp CRT beam...
- **RND-040** · Defaults never overwrite user edits (owner: build order: W3 model-mixer S0c): the entry says an untouched camera counts as the style's at any skill; the code accepts only the current skill's capture (`styleDefaults.test.ts:251-260` asserts a camera made for...
- **RND-043** · Render switch default and memory (owner: owner decision (OPEN_QUESTIONS Render-D2)): it is not remembered between sessions; the code and test `renderView.test.ts:63-70` make it session-only (final design F11: a stored 'off' would open the next session flat). If the user...
- **RND-047** · Fit-to-view with render off (owner: build order: L8 deferred items): fit does not use the working view. `fitRect` and `fitKey` stay on the full project (`app/src/ui/viewport/viewActions.ts:26-40`; comment at `Viewport.tsx:171-173`), so with an...
- **RND-055** · White card exposure range (owner: lead decision 18 Dec: clip exemptions accepted): the median is 229, not about 210; and the scanner looks (+6.8 % clipped, white x0.92), high-speed film (+6.9 %) and the Zine, Silhouette and Tissue scans (+0.6 to +1.45 %) do clip. These...
- **CUT-013** · Scissor cuts look hand-made (owner: build order: W2 csg, then scissors calibration pass after W6): the blind judge still flagged the new scissors tiles as computer-drawn in 34 of 35 (27 by subject shape, 7 of 8 judged on the cut alone: uniform chew and square steps at kid levels,...
- **CUT-014** · Scissor margin is not an even band (owner: build order: scissors calibration pass after W6 (lead's list)): margins at Master paper artist and God-like are still too even (known gap, calibration pass) and G10 misses at Weekend crafter (tight-third ratio 1.24, want 1.30-3.60), at 0.875 and at...
- **CUT-015** · Scissors cut the way people do (owner: build order: W2 csg, then scissors calibration pass after W6): the blind judge still identifies it as generated (75 of 76 tiles right overall, new scissors 34 of 35, cut-only 7 of 8), there is no explicit long-straight roughing-out pass, disc facets...
- **CUT-017** · Top skills keep natural chords (owner: build order: scissors calibration pass after W6 (lead's list)): the God-like chord share is 0 (G8 want 0.5-1.0), the God-like mitred share is 0.867 (G10 want 1.0), the blind judge called all 11 Master and God-like tiles generated (subject shape and...
- **CUT-018** · Every edge keeps its material character (owner: build order: W4 edges): no recorded God-like contact-sheet review or blind recognisability test, and God-like scissors, knife and laser are near-exact polygons told apart only by margin and shader.
- **CUT-039** · God-like as perfect as possible (owner: build order: W2 csg, W4 edges): the burned char width stays at the Master value and the G14 God-like ratios for torn, folded, pinking and deckle (0.89-1.24 of Master) are not yet finer than Master as designed; CUT-041...
- **CUT-041** · God-like slightly beats physical limits (owner: build order: W2 csg, W4 edges): the burned char width hint stays at the Master value (burned.ts:396, a fixed-habit row) and the edge shader does not read the God-like scales, so char width is not x0.75 on screen.
- **CUT-042** · God-like gates per tool (owner: build order: W2 csg): G8 God-like chords on tight curves 0 (want 0.5-1.0), G10 God-like mitred share 0.867 (want 1.0), G14 God-like over Master roughness and blotchiness ratios miss for torn, folded, pinking...
- **CUT-043** · Hand-error floor below God-like (owner: owner decision (OPEN_QUESTIONS Scissors-6)): below God-like the hand error does fall under 0.15 mm RMS: Master scissors RMS is 0.058 mm and p95 0.093-0.109 mm (G10, G7), snips.test.ts:193 asserts a mean under 0.1 mm, the committed...
- **CUT-045** · Master paper artist almost perfect (owner: build order: W2 csg): folded Master precision is only an info row (1.28 mm p95 against the region, no fold plan exposed), pinking and deckle have no Master expert-band gate (G14 curve ratio 1.53 pinking and...
- **CUT-048** · Top-skill tools perfect in their own way (owner: build order: W2 csg): no recorded Master and God-like contact-sheet review (the sheet's default subjects lack a heart with a hole), and the G14 God-like over Master evenness ratios miss for pinking 0.87,...
- **CUT-050** · Top-skill gates per tool (owner: build order: W2 csg): pinking and deckle have no mean/p95 row in G7 and folded's is info only, the joint-visibility row fails at Master (G10 joint turn p90 1.54 deg, want 2-10), the suite runs only with...
- **CUT-052** · A child with a craft knife cuts badly (owner: build order: scissors calibration pass after W6 (lead's list)): no blind-judge pass on knife tiles (the judge covered scissors only), knife blotchiness Daycare over Master is 1.69 (want 2.5), small work under 25 mm stays on a 0.75 mm leash...
- **CUT-054** · Low-end defects from research rates (owner: build order: scissors calibration pass after W6 (lead's list)): scissors fall short at the low end (G14 count 31 at Daycare against 67-103 and 29 at Kindergarten against 34-60; G10 gross excursions 1.49 per 100 mm at Daycare against 3-10), and the...
- **CUT-055** · Contact sheet shows clear skill steps (owner: build order: W2 csg): the rule that later roles must not narrow the span is open (csg W2 and edges W4 keep it through their D19 contact-sheet gates), and Weekend crafter, Master and God-like differ only at...
- **CUT-056** · Gates and blind judge cover low end (owner: build order: W2 csg): the blind judge covered scissors only, the low-end gates still fail (G10 Daycare 13 rows, for example disc facets 5 against 8-13; G14 low-end evenness ratios), and the gate suite is opt-in.
- **CUT-058** · Edge sharpness and evenness span ladder (owner: build order: W2 csg, W4 edges): evenness does not yet span the range: blotchiness Kindergarten over Master is 1.53 scissors, 1.49 torn, 0.92 burned, 1.43 folded and 1.51 deckle (want 2.0), God-like over Master is...
- **CUT-059** · God-like burned edge razor sharp (owner: build order: W2 csg (burned.ts evenness gate) and W4 edges (burn rim shader, D19)): the char rim itself is no sharper or more constant than at Master: charMm is a fixed-habit row (burned.ts:51), the shader char width stays noise-driven (paper.ts:460) and u_skill is 1 at...
- **CUT-060** · Kindergarten burned edge very uneven (owner: build order: W2 csg (burned.ts evenness gate) and W4 edges (burn rim shader, D19)): blotchiness (CV of 5 mm window roughness) at Kindergarten is only 0.92x Master against the required 2x (G14 fails), there is no soot-smear look, and the char band is not blotchy beyond a...
- **CUT-061** · Burned-edge evenness numbers by level (owner: build order: W2 csg (burned.ts evenness gate) and W4 edges (burn rim shader, D19)): the gate measures edge roughness and blotchiness (metrics.ts:850 edgeEvenness), not rim-width CV: blotchiness fails at Daycare (0.69x vs 2.5x) and Kindergarten (0.92x vs 2x), Daycare...
- **CUT-062** · Tools comparable at the same skill (owner: build order: W2 csg (D19 per-tool contact sheet); G14 residue in the scissors calibration pass after W6): 7 cells miss by up to 15 % (knife 0.64 at Kindergarten, torn 0.57 and deckle 0.56 at the low end, folded 1.5 and pinking 1.53 at Master), scissors makes about 37 % of the expected gross...
- **CUT-063** · Shared precision curve with tool factors (owner: build order: W2 csg (D19 per-tool contact sheet); G14 residue in the scissors calibration pass after W6): 7 of 28 tool-level cells are outside the 0.65-1.5 band on HEAD (knife 0.64 at Kindergarten and 0.646 at Weekend crafter, torn 0.57 and deckle 0.645 at Daycare, deckle 0.556 at...
- **CUT-064** · What the shared precision curve covers (owner: build order: W2 csg (D19 per-tool contact sheet); G14 residue in the scissors calibration pass after W6): p95 and corner quality have no per-tool band check, and 33 of 98 G14 checks fail on HEAD (7 deviation cells, 2 scissors gross counts, 24 edge-evenness cells at the Daycare and God-like...
- **CUT-066** · Gross mistakes per 100 mm by level (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)): scissors makes only 31 gross mistakes at Daycare against 84 expected (band 67-103) and 29 at Kindergarten against 46 (band 34-60), G10 reads 1.49 per 100 mm at Daycare against 3-10, and...
- **CUT-067** · Scissors line-following band by level (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)): the maximum deviation is not measured directly, and the large excursions that fill the Daycare and Kindergarten bands come too rarely (1.49 per 100 mm at Daycare against 3-10 in G10; 31...
- **CUT-076** · Smallest scissor hole follows skill (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)): small hole edges are too regular: G11 facet-length variation on holes under 2 Rmin is 0.07-0.2 against at least 0.2 (51 of 359 such checks fail on HEAD, 52 of 1696 in G11), the accepted...
- **CUT-123** · Dull scissors add whiskers (owner: build order: W2 csg (Materials blade sharpness, D25) and W4 edges (edge fuzz, D26)): no single-fibre whiskers of 0.2-0.4 mm exist in the cut geometry or the shader, and the crush band is set by skill, not blade sharpness (paper.ts:515-526), so a low Materials value shows...
- **CUT-149** · Laser needs setup; exact only at God-like (owner: build order: L4 printadjust laser (L-render, L-gates)): the render side: the laser edge shader is one fixed thin brown line with a faint halo (paper.ts:496-501), so the fuzzy kerf from focus, the heavy char at low skill and a visible doubled...
- **CUT-153** · Badly set-up laser symptoms (owner: build order: L4 printadjust laser (L-render, L-gates)): the symptoms that need the renderer: a fuzzy kerf from focus, heavy char and scorch, melted coated paper and a visible doubled cut line; the laser shader is constant (paper.ts:496-501)...
- **CUT-154** · Laser set-up numbers by skill (owner: build order: L4 printadjust laser (L-render, L-gates)): the dark walls, 0.2-0.4 mm brown top-face bands, 2-5 mm soot blooms and dwell dots and the haze measurements are not built: the shader's laser band is a fixed 0.045 mm line with a faint...
- **CUT-171** · Laser set-up interface in the cut module (owner: build order: L4 printadjust laser (L-model)): the record rides on result.laser, not the typed CutResult.meta.laser (CutResult.meta is Record<string, number>, build/types.ts:85); planLaserCut and registration(seed, setup, printToCut)...
- **TXT-04** · Cut letters keep notches and counters (owner: build order: W2 csg (O22 lettering detail; legibility guard later)): notches are only tested at Weekend crafter and God-like (kid levels bridge them by design, notchFollow 0-0.35 at Daycare, gates.test.ts:252), W is in no lettering test, and 2 G12...
- **NFR-126** · Realistic cutting cost limit (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)): no before/after for the ornament, and lettering has only the absolute 120 ms budget; the plan stage takes 24.7-29.9 ms against a 4 ms target and the per-hole grids 0.39-0.59 ms against...
- **UI-71** · Headless usability pass (owner: every wave: usability pass (UI-72)): the check scripts live in design notes, not in the repo, and the full regression run was not repeated after the deferred fixes.
- **UI-73** · Higher-impact settings placed higher (owner: every wave: usability pass (UI-72)): the open question UI-A2 (Position first?) and every control later waves add (the Width and Height fields, Simple interface levels) still has to be placed by this rule.
- **UI-74** · Settings ordered by measured impact (owner: every wave: usability pass (UI-72)): the impact table is in design notes, not in the repo; the only fold for low-impact controls is the Render tab "More" group; new controls are not measured yet.

### Open decisions

These conflicts between requirements are not settled yet. Each needs a decision.

- **Light falloff vs "subtle":** U003 asks for subtle unevenness and RND-052 caps it at 12 %, but RND-053 allows physical falloff of up to 49-78 % for a candle. Decide whether falloff counts as unevenness, or cap it. The default built meanwhile is Req-OD1 in `docs/OPEN_QUESTIONS.md`.
- **Pencil traces:** PAP-18 shows them only in the kindergarten style; PAP-17 shows them whenever cut skill is below 0.5, in any style. Decided 18 Dec by the lead: traces follow skill below Weekend crafter in any style, not the style (Req-OD2 in `docs/OPEN_QUESTIONS.md`); the render-defaults job owns it (PAP-18).

## Recent changes to fast-moving requirements

Some requirements changed several times within hours. The latest state wins everywhere; the older wording is kept below and in the *Superseded* lists. Times are UTC on 18 Dec 2026 unless a date is given.

### Skill level names

- 17 Dec (U001): the user asks to adjust the skill level of a cut-out (CUT-011). The first build used a plain slider with end labels "Toddler" and "Pro".
- 11:41 (U034): named levels from pre-school and elementary up to God-like, with Daycare at the bottom, and every tool available at every level (SKL-28, SKL-29, SKL-30, SKL-44).
- 11:44 (U035): drop "Design student" and "Professional designer" (SKL-31).
- 11:45 (U036): "Paper engineer" instead of "Art teacher" (SKL-32).
- After U036: a ten-level ladder, Daycare 0 to God-like 1 (SKL-33), with a research mapping (SKL-39).
- 13:47 (U046): old Toddler/Pro labels were still showing; only the renamed levels may appear, from one name table (SKL-35, SKL-36).
- 13:53 (U050): "drop half": five evenly spaced levels, Daycare 0, Kindergarten 0.25, Weekend crafter 0.5, Master paper artist 0.75, God-like 1 (SKL-34, SKL-38), in `app/src/model/skill.ts`. The ten-level ladder and Paper engineer are superseded.
- **Now:** five levels, no gating.

### God-like

- Contact design (before U044): God-like was the top research skill with gross mistakes and hand jitter halved (SKL-43).
- 13:25 (U044): every cut option almost perfect at the top (CUT-046).
- 13:47 (U046): God-like as perfect as possible, and tools comparable at the same level (CUT-039, CUT-062).
- Build plan: God-like keeps a tiny hand deviation (CUT-044), later superseded.
- 13:49 (U048): God-like means no mistakes, and slightly better than physically possible for each tool (CUT-040, CUT-041): `beyondHumanScale(1) = 0` and `beyondPhysicsScale(1) = 0.75` in `app/src/model/skill.ts` (SKL-42). The tool's material character stays; never a vector look (CUT-018).
- 13:54 (U051): burn sharpness and evenness are crazy good at God-like and very uneven at Kindergarten; this applies to every tool (CUT-058, CUT-059, CUT-060).
- **Now:** no mistakes, a little beyond physical limits, each tool still looks like itself.

### Top-of-range wording ("Pro", "almost perfect")

- Before U044: the cutting-mat skill slider ran from "Toddler" to "Pro".
- 13:25 (U044): "almost perfect when on the pro mode for all options" (CUT-046).
- 13:26 (U045): the bottom was far too good with the knife; it must be genuinely clumsy with every tool (CUT-051).
- 13:47 (U046): use the renamed levels, never Toddler/Pro (SKL-35).
- 13:49 (U048): the top is God-like with no mistakes, so "almost perfect, the best real human" moves to Master paper artist at 0.75 (CUT-045). CUT-046 is superseded.
- **Now:** Daycare clumsy, Master paper artist almost perfect, God-like flawless.

### Laser cutter

- 11:22 (U030): laser cutter as a cut option (CUT-006). The code had one machine-perfect "Die / laser cut" tool.
- Build plan: the laser was assumed exact at every skill (CUT-150).
- 13:47 (U047): a laser cutter still needs setting up, so it is not exact: the result depends on set-up skill, exact only at God-like (CUT-149). CUT-150 is superseded.
- Laser design: die cut and laser cutter become separate tools (CUT-008); laser skill means operator set-up (CUT-151), with kerf, char, smoke, registration and uncut stretches that improve along the ladder (CUT-153); a little beyond physics at God-like (CUT-166).
- Final laser brief: the print-to-cut offset reaches up to 2.5 mm at Daycare (CUT-165), which settles the earlier 0.6 mm vs "a few mm" conflict.
- **Now:** a separate laser tool whose set-up skill spans Daycare to God-like; exact only at God-like; the die cut is its own tool.

### Slider direction and names

- Before U042: messy-to-neat controls such as the lettering Wonkiness put "more mess" on the right.
- 13:19 (U042): flip them so neat is on the right, for Wonkiness and everything else (TXT-14, UI-48).
- Commit 18d768e: the sliders were flipped and renamed to describe neatness (UI-50).
- 13:23 (U043): the user prefers the name Wonkiness: keep control names and only flip the direction (UI-49). Commit 91908a1 restored the names, with end labels such as "Ransom note" to "Neat" (UI-51, UI-52). UI-50 is superseded.
- Build order: every new messy-to-neat control is messy on the left and neat on the right, with a natural name (UI-54); plain amounts with no neat end are not flipped (UI-53).
- 18 Dec, evening (U064): "I was wrong about the direction for the sliders. They need to match what the title says." The neat-on-the-right rule is withdrawn (UI-48, UI-51 to UI-54 and TXT-14 are superseded by UI-96): the right end of every slider means more of what its title says, so Wonkiness, Roughness, Wrinkles, Mess, Lifted edges and Handling marks read low to high again, and the thumb is no longer at 1 minus the amount. Names are kept (UI-49). The same message asks that the slider button show the effect it controls (UI-97, UI-98).
- **Now:** right = more of what the title says; the button shows the effect.

### Default style

- Before U039: new cards opened in the 2.5D Paper Diorama style with depth of field focused on the front (RND-009).
- 13:10 (U039): the default render was very blurry. Defaults must be usable untouched, a bit skill-dependent, with at most a very subtle blur; add an on/off switch for render mode (RND-017, RND-018, RND-021, RND-041).
- 13:13 (U040): the default style should not be 2.5D; the basic is cutting out and gluing on (RND-008).
- Render-defaults job: a new basic "Cut & Glue" style, first in the list, the default for new cards and the fallback (RND-010), with blur gates and calmer capture defaults (RND-023, RND-031). RND-009 is superseded.

### Other requirements that changed

**Editing modes and refusals**

- 08:03 (U016): two editing modes, "standard" and "persistent", with better on-theme names; persistent leaves marks (DOC-079, DOC-080, DOC-082).
- 08:11 (U017) and 10:17 (U019): marks can be switched on and off afterwards (DOC-083, DOC-085), and a hardcore history mode where undo adds a change (DOC-104).
- Mark design: three modes, Dry fit, Stuck down and For keeps (DOC-081); moves likely to tear were refused (DOC-097).
- Build order: nothing is refused; a risky glued move tears the piece, with a warning badge beforehand (DOC-096). DOC-097 is superseded.

**Program scope and name**

- 17 Dec (U001): a program for creating Christmas cards (NFR-002).
- 17 Dec (U007): not Christmas-only; suggest names and check whether they are taken (NFR-003, NFR-004, NFR-005).
- 00:19 (U009): the name is Gluesday (NFR-006). The working name "Cut & Paste Christmas" and the .xmascard extension were replaced, while some internal storage names stay (NFR-007).

**Backward compatibility**

- `docs/ARCHITECTURE.md` and the paper and capture designs: backward compatibility was mandatory, with old cards keeping their exact look (NFR-066 to NFR-069).
- 10:30 (U022): not in use yet, so no backward compatibility now, but it will be needed later (NFR-055, NFR-056): keep a version field, one migration seam and a "Compatibility to add later" list (NFR-057, NFR-058, NFR-059). The legacy-parity items are superseded.

**Scissors and holes**

- Before U041: scissors never cut holes; holes under 12 mm were filled at every skill (CUT-077).
- 13:18 (U041): scissor cuts looked computer-generated; with enough skill scissors cut holes too (CUT-013, CUT-075), and the smallest hole follows skill (CUT-076). CUT-077 is superseded.

**Skill mixer channels**

- 07:50 (U014): an overall skill plus per-category faders, like a volume mixer (SKL-01, SKL-02).
- Contact design: master plus five or six channels (SKL-04), and a Peeling channel assumed by the mark design (SKL-08).
- 13:52 (U049): skill also sets the quality of materials, so a Materials channel is added (SKL-46, SKL-06).
- Build order: seven channels with natural names (Cutting, Gluing, Spreading, Pressing, Placing, Tidiness, Materials) and no Peeling fader; Tidiness sets peel care (SKL-05, SKL-07). SKL-04 and SKL-08 are superseded.

**Glue drying wording**

- Contact design: the glue drying slider ran "Just glued" to "Dry", defaulting to Dry (GLU-069).
- Build order: glue is wet, tacky or set, never "Dry" (Dry fit already uses the word); the slider reads "Just glued" to "Set" and defaults to Set (GLU-070, GLU-068).

**Thin-paper show-through**

- Paper design: thin papers stay opaque by default (PAP-21).
- 07:50 (U014): texture and print of the paper below sometimes show through, more when wet (GLU-024, GLU-054). The contact design adds a faint dry show-through (GLU-027) and a see-through rule (GLU-031). PAP-21 is superseded.

### Other conflicts we resolved

- God-like hand jitter: the build plan kept a tiny hand deviation (CUT-044); the committed skill model has none, matching U048. CUT-044 is superseded.
- Grain and cutting: hand-tool research said only tearing depends on grain (CUT-128), but the user's U020 example and the contact design apply grain to scissors too (CUT-124, CUT-125, CUT-126). The user wins; CUT-128 is superseded, although `references/research/PAPER_MECHANICS.md` still gives the research view.
- Laser and grain: CUT-126 gave the laser a small grain-dependent heat fringe; the laser design makes kerf and heat band the same in every direction (CUT-168), which wins.
- Shadow sharpness floor: shadows are never sharper than about a 2.3 degree light source (RND-061), from the later render-realism research, not the older 1.5 degrees.
- Translucency threshold: PAP-20 let light through only for T ≥ 0.18; the contact design adds T ≥ 0.10 where a piece overlaps a lower one, and wet areas (GLU-031).
- Zine default capture: colour scan (RND-033) instead of colour photocopy (RND-110, RND-111), because the photocopy lost content. RND-111 is superseded.
- Scaling a stuck piece: inside the ±13 % band resizing is free (CUT-082), rather than every scale change peeling and re-placing the piece (DOC-094).
- Two or three editing modes: U016 asked for two (DOC-079); the third, For keeps, is the hardcore history mode of U019 (DOC-104), so there is no real conflict.
- Laser registration at the bottom of the ladder: a laser design draft capped the print-to-cut offset at about 0.6 mm, while CUT-149 and CUT-153 allow "up to a few mm"; the final laser brief uses up to 2.5 mm at Daycare (CUT-165).
- Explainer chapter count: 12 chapters, as in the site plan (REF-37).

## Requirements by area

Each entry gives the ID and title, the status (with owner), whether the user asked for it or we deduced it, the requirement itself, where it came from, how to check it, and the evidence or what is missing.

## Cutting (CUT)

Which cutting tools exist and how their edges look, and how skill, scale, rotation, paper grain, holes, margins and copying change a cut. 171 requirements (42 met, 51 partly met, 47 designed, 25 planned, 6 superseded).

**CUT-001 · Scissors cut tool** — *Met* · user

- A scissors cut style is available.
- Source: U001, 17 Dec.
- Check: The cut tool list includes scissors, and its edges read as scissor-cut.
- Evidence: `app/src/model/cutTools.ts:4` scissors; `app/src/cut/scissors.ts`; `app/src/ui/panels/LookSections.tsx:113-120` tool chips.
- Note: Realism tightened by U041.

**CUT-002 · Craft-knife cut tool** — *Met* · user

- A craft-knife cut style is available.
- Source: U001, 17 Dec. The user wrote 'exacto-knif': a craft or hobby knife.
- Check: The cut tool list includes a craft knife, and its edges read as knife-cut.
- Evidence: `app/src/model/cutTools.ts:5` knife; `app/src/cut/knife.ts`.

**CUT-003 · Burned-edge cut tool** — *Met* · user

- A burned-edge cut style is available.
- Source: U001, 17 Dec.
- Check: The cut tool list includes burned edges, showing a char rim and browning.
- Evidence: `app/src/model/cutTools.ts:7` burned; `app/src/cut/burned.ts`; `app/src/render/shaders/paper.ts:449-493` burned edge shading.

**CUT-004 · Fold-only edge tool** — *Met* · user

- A fold-only edge style is available (the paper edge is folded rather than cut).
- Source: U001, 17 Dec. The user wrote 'just folding'.
- Check: The cut tool list includes a folded option whose edges show creases and folded-back paper.
- Evidence: `app/src/model/cutTools.ts:8` folded; `app/src/cut/folded.ts:226` foldedCut; test 'adds tool specific details' (`cut.test.ts`, folded creases >= 4).

**CUT-005 · Further hand cutting tools** — *Met* · user

- Further cutting tools beyond scissors, knife, burning and folding are offered (for example tearing, pinking shears, deckle edge).
- Source: U001, 17 Dec. The user wrote 'or other tools'; the examples are the developer's choice.
- Check: At least a few more hand tools are in the tool list, each with its own recognisable edge.
- Evidence: `app/src/model/cutTools.ts:6` torn, :9 pinking, :10 deckle; `app/src/cut/torn.ts`; `app/src/cut/decorative.ts:69` pinkingCut, :99 deckleCut; test 'pinking teeth have a \~4-5 mm period' (`cut.test.ts`).

**CUT-006 · Laser cutter cut option** — *Partly met* (owner: build order: L4, print-adjust design) · user

- A laser cutter is one of the cut-out options.
- Source: U030, 18 Dec. The user wrote 'Lazer'.
- Check: The cut tool list includes a laser cutter, with a thin kerf and light char edge.
- Evidence: `app/src/model/cutTools.ts:11` 'Die / laser cut', described as machine-perfect; `app/src/cut/laser.ts` exact offset, no skill; `app/src/render/shaders/paper.ts:496-501` thin 0.045 mm brown line + 0.25 mm halo. Missing: A real laser-cutter option, separate from the die cut, with kerf, browned wall, smoke and set-up skill (CUT-008, CUT-149).
- Note: Skill dependence: U047. An option exists but it is one combined die/laser machine-perfect cut.

**CUT-008 · Die cut and laser cutter are separate** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The old machine-perfect cut is split into two tools: 'Die cut' (pressed out with a steel-rule die: clean, slightly crushed bevel, rounded inner corners 0.2-0.5 mm, tiny nicks, no scorch) and 'Laser cutter' (a real CO2 laser: kerf, browned wall, directional smoke, dwell spots and related artefacts).
- Source: Deduced from U030 (18 Dec); print-adjust brief Part 2 (split question); laser design §0, §1 (design notes, not in repo); `references/25-laser-cut-paper/NOTES.md` §6 recommendation; build order L4: `cut/die.ts` (design notes, not in repo): Research shows opposite signatures; today's look is a good die cut and a wrong laser cut.
- Check: Both chips exist; gate L11 die: ΔE00 ≤ 1 vs knife at the edge, inner radius 0.2-0.5 mm, nicks 0.3-0.5 mm.
- Evidence: build order L4: `cut/die.ts`, `cut/laserMarks.ts` (design notes, not in repo); laser design §0-§1 (design notes, not in repo); today: `app/src/model/cutTools.ts:11` single 'Die / laser cut' tool. Missing: `cut/die.ts`, the split of the tool list and UI chips.
- Note: Owner: laser design (later wave L4, with the print-adjust work). Replaces: CUT-007 (Eight cut tools, laser and die combined); `model/cutTools.ts` 'Die / laser cut: machine-perfect'; `model/cutTools.ts` 'Die / laser cut' single tool.

**CUT-009 · Victorian style and Punch Dots use die cut** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The Victorian style and the punch-dots lettering kind move to the die cut; no built-in style uses the laser; fonts that need a precise tool accept knife, die or laser.
- Source: Deduced from laser design §1.3: Chromolithograph scraps were die-cut; a hole punch is a die.
- Check: Style and registry entries use 'die'.
- Evidence: laser design §1.3 (design notes, not in repo); today: `app/src/model/styles.ts:244` Victorian style uses the laser tool. Missing: Style and punch-dots move to the die cut; font tool acceptance list.

**CUT-010 · Cut tool chosen per piece** — *Met* · user

- The user chooses which cut effect (tool) to use for each cut-out.
- Source: U001, 17 Dec.
- Check: Each piece has a tool choice that can be changed, and the edge updates to match.
- Evidence: `app/src/ui/panels/LookSections.tsx:113-120` per-piece tool chips; `app/src/ui/ai/CuttingMat.tsx:978` tool choice on the cutting mat.

**CUT-011 · Adjustable cut skill per piece** — *Met* · user

- The user can adjust the skill level of a cut-out.
- Source: U001, 17 Dec.
- Check: A skill control changes how clumsy or neat the cut edge is.
- Evidence: `app/src/ui/panels/LookSections.tsx:123-135` per-piece Skill slider (ladder names, stops); `app/src/ui/ai/CuttingMat.tsx:982` skill on the cutting mat; commit 8ec6e3d.
- Note: Later shaped by the skill mixer (U014) and the named ladder (U034, U050). Works as a control, but the value is labelled on the five-level ladder while `app/src/cut/index.ts:51` reads it raw as a research index, so a piece labelled Master paper artist (0.75) cuts like an ordinary adult (see SKL-40, SKL-41).

**CUT-012 · Imperfect cut edges** — *Met* · user

- Cut edges show imperfections where the paper was cut.
- Source: U001, 17 Dec. 'imperfections on the edges of the paper where it's supposed to be cut is good'.
- Check: Zooming into any cut edge below God-like shows irregularities typical of the tool (wobble, snip joins, fibres, char); no edge is a clean vector offset.
- Evidence: test 'kids leave a wider, uneven margin; pros an even one' (`cut.test.ts`); `app/src/cut/scissors.ts:53-66` slits, overshoot, concave overcuts; `app/src/cut/torn.ts:155-228` teeth, rips, thumb bites, over-tears.
- Note: At God-like the edge has no mistakes but still shows the tool's material character (U048).

**CUT-013 · Scissor cuts look hand-made** — *Partly met* (owner: build order: W2 csg, then scissors calibration pass after W6) · user

- Scissor cuts look realistic and hand-made, not computer-generated.
- Source: U041, 18 Dec. The old cut was an almost even offset of the subject, like a vector outline.
- Check: At middle and high skill, scissor outlines show planned cuts (straight roughing cuts, snips around curves, chords over concavities, uneven margin), not an even outline band.
- Evidence: Scissors v2 plans the line (app/src/cut/plan.ts: aim margin, mitres, V points, bowed chords over pockets) and executes it snip by snip (snips.ts, holes.ts), wired at app/src/cut/index.ts:117-132,195; tests plan.test.ts:170 (kids bridge tier notches, skilled hands enter and leave V points) and snips.test.ts:165-199 pass at HEAD (cut tests: 9 files, 107 passed), the G8 share of convex corners cut as smooth round arcs is 0 at all nine levels and the ornament margin CV runs 0.40 (Daycare) to 0.024 (Master) (gates.test.ts G8, G10, re-run at HEAD). Missing: the blind judge still flagged the new scissors tiles as computer-drawn in 34 of 35 (27 by subject shape, 7 of 8 judged on the cut alone: uniform chew and square steps at kid levels, perfectly round holes), disc facets are about 5 against 8-13, notchFollow on tree 80 is 0.37 from Weekend crafter up (want 0.85-1.0), and there is no separate long-straight roughing-out pass (the look comes from aim margin, facets and chords).
- Note: Checked 18 Dec: Judge numbers are the scissors job's blind test (before the final fixes, not in the repo). Gate numbers re-run at HEAD with CUT_GATES=1 for G7, G8, G10, G13, G14; other groups come from the owner's final run.

**CUT-014 · Scissor margin is not an even band** — *Partly met* (owner: build order: scissors calibration pass after W6 (lead's list)) · deduced

- Below God-like the scissor margin is not an even band: it is wider where the shape is awkward and tighter on easy convex runs, and never looks like a sticker outline or vector stroke.
- Source: Deduced from U001 (17 Dec); U041 (18 Dec); realistic-cutting brief; work log 8 §5 (diagnosis of U041): An even white band at skill 1 / margin 3 mm was the clearest 'computer-generated' tell.
- Check: Margin coefficient of variation > 0 at every level below God-like on the ornament harness; visual review.
- Evidence: margin CV is above 0 at every level below God-like on the ornament (gates.test.ts:494, G10: 0.40 Daycare, 0.15 at 0.375, 0.087 Weekend crafter, 0.024 Master, 0.122 at 0.875); the plan stage has no margin noise and the margin widens where the cut is awkward (plan.ts:1213 awkwardness, snips.ts:722,954 cautious offset toward the waste), so the old shape-blind noise table is no longer the scissors margin. Missing: margins at Master paper artist and God-like are still too even (known gap, calibration pass) and G10 misses at Weekend crafter (tight-third ratio 1.24, want 1.30-3.60), at 0.875 and at God-like (CV 0.122 and 0.125 against bands 0.008-0.035 and 0-0.01); no recorded visual review.
- Note: Checked 18 Dec: The G10 CV at 0.875 and God-like is higher than the band while the owner's gap statement says 'too even'; the value depends on the fixture (a plain ornament gave 0.03 and 0.01 in the owner's margin run), so the two should be reconciled in the calibration pass.

**CUT-015 · Scissors cut the way people do** — *Partly met* (owner: build order: W2 csg, then scissors calibration pass after W6) · deduced

- Scissor cuts follow how real people cut: the piece is roughed out with long straight cuts and then refined, concavities are bridged with chords, V-notches are cut from two directions, and curves are built from snips.
- Source: Deduced from U041 (18 Dec); realistic-cutting brief 'What the developer found' (design notes, not in repo): The cut looked computer-generated because the line was an almost uniform offset of the subject.
- Check: cutdebug harness (tree, ornament, star) at mid skill shows chords across concavities, two-direction notches and snip facets; blind judge does not pick it as generated.
- Evidence: pockets are bridged by bowed chords or entered (plan.ts:1018-1076, PK_CHORD), V notches close the blade and restart at the V bottom (snips.ts:807-813; plan.test.ts:170,223), curves are built from snip facets and regrips (snips.ts:5-18), G8 chords on tight curves 0.554 at 0.875; app/src/harness/cutDebug.ts and app/scripts/cut-contact-sheet.mjs (0f93b40) draw every tool at nine levels. Missing: the blind judge still identifies it as generated (75 of 76 tiles right overall, new scissors 34 of 35, cut-only 7 of 8), there is no explicit long-straight roughing-out pass, disc facets are about 5 (want 8-13), notchFollow is 0.37 from Weekend crafter up (want 0.85-1.0) and the God-like chord share is 0 (want 0.5-1.0).
- Note: Checked 18 Dec: Two-direction V cutting is realised as a blade closure and restart at the V bottom, not a separate second approach.

**CUT-016 · Scissor curves built from straight chords** — *Partly met* (owner: build order: W2 csg (kid-level disc facet count first, lead decision 9.1 item 1), then scissors calibration pass after W6) · deduced

- Scissors cut curves as chains of straight chords with visible restart steps; chord length grows with lower skill and with curve radius (even a fast adult facets a 170 mm disc into 10-25 mm chords).
- Source: Deduced from U041 (18 Dec); `references/01-scissors-cuts/NOTES.md` §1a (audit), §1b, §2 (facet rule): U041: scissors cuts looked computer generated; real scissors facet curves by stroke.
- Check: Kindergarten circles of 30-50 mm show about 5-14 facets with 10-35° joint angles; Master paper artist curves read smooth at card distance.
- Evidence: Scissors facets now come from a turn budget in the executor: snips.ts:817-859 ends a facet when accumulated turning reaches thetaTurn, which runs 38 to 8 degrees by level (snips.ts:188), so chord length is tied to curve radius, and kid snips and restarts exist (snips.ts:12-14). The old scissors.ts:27-28 reference is gone; scissors.ts is now a wrapper. A re-run on HEAD today (CUT_GATES=1, G8 and G10, commit 0f93b40) gives joint turn p90 of 26.4 degrees at Daycare and 26.9 at Kindergarten (bands 25-50 and 20-42, pass), 9.7 at Weekend crafter, and 1.54 at Master (want 2-10, smoother than wanted). Missing: the 40 mm disc (gates.test.ts G10, discR20) gets 5 facets at Daycare (want 8-13), 5.17 at Kindergarten (want 9-17) and 2.67 at ladder .375 (want 13-30), with facet/R 1.51 to 1.77 against 0.36-0.87, so the kid-level chunky-chord count is wrong. Nothing measures chord length against curve radius (only the R20 disc is tested, no 170 mm disc), which is a known calibration item.
- Note: Checked 18 Dec: Stale wording in the entry: 'facets fade out above skill 0.7' and 'no visible restart steps' no longer describe the code. The entry's check range of 5-14 facets is wider than the G10 target the owner works to (8-13 / 9-17).

**CUT-017 · Top skills keep natural chords** — *Partly met* (owner: build order: scissors calibration pass after W6 (lead's list)) · deduced

- Even at the top skills a cut keeps natural chords where a blade cannot reach and is never a vector offset with perfect round arcs around every convex corner.
- Source: Deduced from U041 (18 Dec); U044 (18 Dec); U048 (18 Dec); realistic-cutting brief ADDED REQUIREMENT top skill: 'Almost perfect' is not 'computer-generated'.
- Check: Contact sheet at Master and God-like reviewed: no uniform arcs.
- Evidence: convex corners are mitred or flat, never round-arced (plan.ts PK_MITRE/PK_FLAT; plan.test.ts:223) and the G8 round-arc share at convex corners is 0 at Master (0.75) and God-like (gates.test.ts:462-465); even God-like keeps chords where the blade cannot steer (snips.ts:7), 0.554 of tight-curve spans at 0.875. Missing: the God-like chord share is 0 (G8 want 0.5-1.0), the God-like mitred share is 0.867 (G10 want 1.0), the blind judge called all 11 Master and God-like tiles generated (subject shape and perfectly round holes, never uniform arcs), and holes still come out perfectly round.
- Note: Checked 18 Dec: No contact-sheet review of Master and God-like is recorded; the judge result is the only visual evidence.

**CUT-018 · Every edge keeps its material character** — *Partly met* (owner: build order: W4 edges) · user

- At every skill, God-like included, each tool's edge keeps its material character (fibres, char, sheared edge) and never looks like a vector outline.
- Source: U001, 17 Dec; U041, 18 Dec; U048, 18 Dec (also: work log 8 §7 item 1; build order: integration context OVERRIDE God-like). U041 rejects a computer-generated look; U048 sets 'slightly better than physically possible for a given tool', so the tool stays recognisable.
- Check: In a God-like contact sheet every tool is still recognisable by its edge.
- Evidence: the edge shader keeps one material look per tool at every skill (app/src/render/shaders/paper.ts cutEdge :411-525, u_tool and u_skill) and the geometry keeps the physical edge at God-like (torn fibre roughness x physics, torn.ts:13; burned crumbly roughness, burned.ts:366; knife blade-chatter floor, knife.ts:33; laser kerf x0.75, laser.ts:15); G14 God-like over Master local roughness is 0.29 knife, 0.40 burned, 0.90 torn, 0.91 folded, 0.89 pinking, 0.90 deckle, so the edges are not smoothed away. Missing: no recorded God-like contact-sheet review or blind recognisability test, and God-like scissors, knife and laser are near-exact polygons told apart only by margin and shader.
- Note: Checked 18 Dec: I looked at the owner's nine-level sheet (design notes, pre-final fixes): torn, burned, pinking, deckle and folded stay recognisable at God-like; scissors, knife and laser look alike.

**CUT-019 · Edge effects defined in millimetres** — *Partly met* (owner: build order) · deduced

- Every edge effect (hand wobble, fibre fringe, teeth, char, kerf, burr, overcuts) is defined in physical millimetres on the card, never as a fraction of the piece size and never in screen or mask pixels.
- Source: Deduced from U026 (18 Dec); `RENDERING.md` §0 item 1; `PAPER_MECHANICS.md` §0 item 1, §1.5 item 4; mechresearch brief, ADDED NOTE on scale (research notes, not in repo): U026 says effects depend on scale, so resizing must update edges correctly; this only works if every feature has a size in mm. It also makes a 300 dpi and a 600 dpi export the same picture.
- Check: Cut the same piece at 300 and 600 dpi: fine-band spectrum (0.05-3 mm) matches within ±10 % in mm. Code review: no edge parameter expressed relative to piece size or pixels.
- Evidence: `app/src/build/builder.ts:531` image pieces cut at canvas px per mm; `app/src/build/shapes.ts:621` and `app/src/fonts/lettering.ts:30` use pxPerMm \* buildScale (edge features grow with the piece); `app/src/cut/burned.ts:5-6` bites scaled with the piece; `app/src/cut/folded.ts:285` dog-ear size = piece size / 230 mm. Missing: One mm rule for shapes, lettering, burned bites and dog-ears (contact design §5.3 cutPxPerMm; cut-scale-grain W2).
- Note: test 'dog-ears scale with the piece' (`local.test.ts`) asserts piece-relative scaling today; gross features should follow size^0.6 (CUT-090), fine features fixed mm.

**CUT-020 · One physical-units rule for all pieces** — *Designed* (owner: build order) · deduced

- Every cut and edge generator uses one physical-units rule (mask px per card mm = canvas px per mm × buildScale / cutScale), so fine edge features keep their size in mm when a piece is scaled.
- Source: Deduced from contact design §5.3 one physical-units rule; contact design §11.3 G25; work log 7 §2 (`shapes.ts:621`, `lettering.ts:30` vs image pieces): Serves U026 ('effects are dependent on scale').
- Check: Gate G25: the fine-feature spectrum peak in mm stays within ±10 % at scale 0.5, 1 and 3 (V21).
- Evidence: contact design §5.3 one physical-units rule, gate G25 (design notes, not in repo); build order cut-scale-grain W2 (design notes, not in repo). Missing: cutPxPerMm / cutScale are not in the code (grep: no cutScale in `app/src`).
- Note: Shapes and lettering previously grew their edge features with the piece. Possible GAP.

**CUT-021 · Gross and fine edge bands** — *Designed* (owner: build order) · deduced

- Edge deviation is split into a gross band set by the hand and tool (wobble, drift, overshoot, missed line) and a fine band set by the paper (fringe, teeth, process-zone jumps, burr, char); the crossover is about one tool stroke, 10-30 mm.
- Source: Deduced from `PAPER_MECHANICS.md` §1.1, §1.5; insights_contact C3, C4 (research notes, not in repo); build order D15: C3, C4 to cut-scale-grain W2 (design notes, not in repo): Needed so U026-U028 (resize rules) can treat hand mistakes and paper texture differently; literature: steering law for the hand, fibre/process-zone sizes for the paper.
- Check: Edge spectrum of a resized piece: band below 3 mm unchanged; band above 10-30 mm follows the size law.
- Evidence: contact design §5.3 gross vs fine bands (alpha 0.6, beta 0.4, crossover 15 mm) (design notes, not in repo); build order D15 C3, C4 -> cut-scale-grain W2 (design notes, not in repo). Missing: Not built.
- Note: Crossover value is [E].

**CUT-022 · No visible repetition in edges or noise** — *Planned* (owner: build order) · deduced

- No visible repetition in edges or paper noise: no autocorrelation peak above 0.15 at lags of 5-500 mm.
- Source: Deduced from `PAPER_MECHANICS.md` §0 item 4, §12 change 4; insights_contact C6 (research notes, not in repo): Today the shader noise tile repeats every 28.9 mm at export and the pinking table every 294 mm [M]; repetition reads as computer generated (U041).
- Check: Autocorrelation of long torn and pinked edges and of fibre placement at export resolution.
- Evidence: build order D15 C6 -> cut-scale-grain W2 (design notes, not in repo); insights_contact C6: torn shader tile repeats every 28.9 mm at export, pinking table every 294 mm (research notes, not in repo). Missing: No autocorrelation gate; known repeats remain.
- Note: Pinking lives in `cut/decorative.ts`.

**CUT-023 · Edge detail independent of zoom** — *Planned* (owner: build order) · deduced

- Edge detail does not depend on zoom or export resolution: the same fibres (within 1 px at the finer resolution) appear at 300 and 600 dpi, and fibre placement does not rearrange when the viewport zooms.
- Source: Deduced from `PAPER_MECHANICS.md` §1.4, §12 change 4; insights_contact C6 (research notes, not in repo); `RENDERING.md` §0 item 1: Today the torn fibre lattice is tied to pixMm and re-arranges with zoom [M].
- Check: Compare 300 and 600 dpi exports and two viewport zooms of the same torn piece.
- Evidence: build order D15 C6 -> cut-scale-grain W2 (design notes, not in repo); today: `app/src/render/shaders/paper.ts:455` fibre noise scaled by pixMm (rearranges with zoom). Missing: Zoom/dpi-independent fibre placement; 300 vs 600 dpi gate.

**CUT-024 · Cut outlines are always valid** — *Met* · deduced

- Cut outlines are always valid: positive outer rings, no self-intersections, slits pointing into the paper.
- Source: Deduced from realistic-cutting brief rules: Invalid geometry breaks rasterising and the glue/peel code.
- Check: `cut.test.ts` validity checks across subjects, tools and skills.
- Evidence: test 'produces valid, positively oriented, non self-intersecting outlines' (`cut.test.ts`); test 'slits run from the edge into the paper' (`cut.test.ts`).

**CUT-025 · Cut outlines never spike outward** — *Met* · deduced

- Cut outlines never spike out from the subject; for example the knife on a narrow margin-0 strip must not grow the outline (the repro grew it by 72 mm).
- Source: Deduced from work log 3 §5 item (g); work log 4 §7 (cutfix): HIGH round-2 bug.
- Check: `cutfixes.test.ts` with the recorded repro ring.
- Evidence: test 'the reported 1.5 mm strip stays within 1 mm of its outline at any skill' (`cutfixes.test.ts`); test 'random narrow slanted strips stay within 1 mm (any skill, roughness)' (`cutfixes.test.ts`).

**CUT-026 · Knife stroke ends stay blunt** — *Met* · deduced

- Knife cuts keep narrow stroke ends blunt instead of mitring them into pencil points.
- Source: Deduced from work log 3 §5 item (h): Round-2 finding; real knife cuts don't make needle tips.
- Check: cutfixes tests; cutdebug screenshot of thin strokes.
- Evidence: test 'slanted ends of 0.6-1.6 mm strips cut with a margin are bevelled, not pencil points' (`cutfixes.test.ts`).

**CUT-027 · No spikes on low-skill lettering** — *Met* · deduced

- Low-skill cuts on lettering have no 1.5-2.5 mm spikes.
- Source: Deduced from work log 3 §5 item (i): Round-2 finding on the kindergarten style.
- Check: Font harness at low skill: no spikes.
- Evidence: test 'corner spikes and hangnails stay under \~0.45 of the stroke width' in describe 'kindergarten scissors on letter strokes' (`cutfixes.test.ts`).
- Note: The bound is relative to the stroke width, not an absolute mm limit.

**CUT-028 · Torn and char bands limited on thin parts** — *Met* · deduced

- Torn core and burned char bands are limited to 0.25 × the local inside distance, so thin parts of a piece are not swallowed.
- Source: Deduced from work log 3 §5 item (m); work log 4 §7 (surface extra): Round-2 finding: thin strokes turned all core or all char.
- Check: Render torn and burned lettering: strokes keep their paper colour in the middle.
- Evidence: `app/src/render/shaders/piece.ts:507-519` bandMax = 0.25 x local inside distance; `app/src/cut/torn.ts:232` coreWidthMm capped at 0.25 x featureMm; test 'a 2.5 mm strip survives torn and burned edges (skill >= 0.15)' (`local.test.ts`).

**CUT-029 · Pinking and deckle teeth scale on lettering** — *Met* · deduced

- Pinking and deckle teeth scale down on lettering.
- Source: Deduced from work log 3 §5 item (o): Round-2 finding: teeth were too large for letters.
- Check: Font harness with pinking: teeth fit the letter strokes.
- Evidence: `app/src/cut/decorative.ts:56` bladeScale(featureMm); test 'pinking / deckle teeth on a 4 mm letter stroke stay small next to the stroke' (`cutfixes.test.ts`); test 'blade scale follows the stroke width with a floor' (`cutfixes.test.ts`).

**CUT-030 · Scissor slits render without aliasing** — *Met* · deduced

- Scissor overcut slits at inside corners render cleanly, without dashed white lines from sub-pixel aliasing.
- Source: Deduced from work log 5 §5 (flaw found); work log 5 §7 (leftovers): Visible artefact found by the developer.
- Check: Crop of a scissor-cut star at scale 1: slits are continuous.
- Evidence: `app/src/render/shaders/piece.ts:526-527` slit hairline; commit bbc5286.
- Note: Assigned to capture phase A leftovers. A residual short-slit dot is planned (build order D14 A-11, glue-build W4 stampSlit).

**CUT-031 · Negative margin around the subject** — *Met* · user

- The margin around the subject accepts negative values (cutting inside the subject outline).
- Source: U038, 18 Dec.
- Check: The margin control goes below 0 mm, and the cut then lies inside the subject's outline.
- Evidence: `app/src/model/cutTools.ts:19` MARGIN_MIN_MM = -5; commit 347829b; test 'a negative margin cuts inside the outline by that much (laser, pro knife and scissors)' (`cut.test.ts`).
- Note: Reported done in commit 347829b; verify.

**CUT-032 · Margin range -5 to +12 mm** — *Met* · deduced

- The cut margin ranges from −5 mm to +12 mm, and non-numeric values count as 0.
- Source: Deduced from U038 (18 Dec); work log 8 §3 (commit 347829b); build-order decision 11: Concrete limits for U038 (negative margins).
- Check: `cut.test.ts` clamp and NaN tests; slider min −5, max 12.
- Evidence: `app/src/model/cutTools.ts:19-20` MARGIN_MIN_MM -5, MARGIN_MAX_MM 12; `app/src/cut/index.ts:54-55` clamp and NaN -> 0; `app/src/ui/panels/LookSections.tsx:136-148` margin slider -5..12.
- Note: Done in commit 347829b.

**CUT-033 · Negative margin works for every tool** — *Met* · deduced

- A negative margin cuts into the subject by that amount for every tool, and a margin deeper than the subject leaves nothing.
- Source: Deduced from work log 8 §3 (commit 347829b tests): Makes U038 exact (the old code cut only about 0.6 mm in at −2 mm).
- Check: `cut.test.ts` negative-margin tests (area error ≤ 0.015).
- Evidence: test 'every tool cuts smaller as the margin goes below zero, with valid outlines' (`cut.test.ts`); test 'a margin deeper than the subject is wide leaves nothing to cut, without errors' (`cut.test.ts`); commit 347829b.

**CUT-034 · Negative margin keeps tooth depth relative** — *Partly met* (owner: build order) · deduced

- With a negative margin, pinking and deckle keep their depth relative to the requested (inner) line, and gross-mistake scaling and the detail level act on the absolute margin.
- Source: Deduced from U038 (18 Dec); build-order decision 11; build order: build_plan D11: Edge effects must not break or vanish when the line moves inward.
- Check: Negative-margin cases in `cut/__tests__/cut.test.ts` stay green in every wave.
- Evidence: `app/src/cut/index.ts:61-70` tooth depth kept relative to the requested (inner) line; `app/src/cut/region.ts:54` margin-noise scale uses |margin|. Missing: Gross-mistake scaling and the detail level do not exist yet; when built they must act on |margin| (build order D11, cut-scale-grain W2).

**CUT-035 · Tooth depth added to the margin** — *Met* · deduced

- For pinking and deckle, the tooth depth is added to the margin so teeth never bite into the subject unintentionally.
- Source: Deduced from work log 8 §3 (`cut/index.ts`): Decorative teeth would otherwise eat the subject.
- Check: `cut.test.ts`; cutdebug screenshots at margin 0.
- Evidence: `app/src/cut/index.ts:61-70` pinking/deckle tooth depth added to the margin.

**CUT-036 · Laser, stickers and offcuts respect negative margin** — *Partly met* (owner: build order: L5 and workspace roles) · deduced

- The laser cutter, sticker cutting and workspace offcuts respect negative margins; an offcut from a negative cut carries subject content (the inverse edge of the picture), not plain margin paper.
- Source: Deduced from U030 (18 Dec); U031 (18 Dec); U033 (18 Dec); U038 (18 Dec); build-order decision 11; build order: build_plan D11: Later designs must inherit the margin rule.
- Check: Cut with −3 mm margin: the offcut scrap on the desk shows the picture's edge.
- Evidence: test 'a negative margin cuts inside the outline by that much (laser, pro knife and scissors)' (`cut.test.ts`). Missing: Sticker cutting (glitter-and-stickers job) and workspace offcuts carrying subject content (workspace job) per build order D11; the reworked laser (print-adjust) must keep it.

**CUT-037 · Margin fill choices** — *Met* · deduced

- A cut can fill its margin with the source picture, white or plain paper.
- Source: Deduced from work log 1 §3 (CutParams.marginFill): Real cut-outs show either the photo around the subject or a paper border.
- Check: Each marginFill option renders as named.
- Evidence: `app/src/ui/panels/LookSections.tsx:149-159` margin fill: source / white / paper; `app/src/build/rasterize.ts:582` marginFill.

**CUT-038 · Margin kept apart from line error** — *Planned* (owner: build order) · deduced

- The scissors margin (a deliberate choice: outward, or inward when negative) is kept separate from line-following error: with no margin set, the mean signed error on the line is within 0.2 × half-band of zero, and on circles the lowest levels err inward.
- Source: Deduced from `PAPER_MECHANICS.md` §4.3 item 2; insights_contact C8 (research notes, not in repo): Children cut inside drawn circles (Ratcliffe 2011); the measured +2.8 mm outward bias at skill 0 mixed choice with error.
- Check: Harness: margin 0, mean signed error within 0.2 × half-band; Daycare/Kindergarten circles show inward mean error.
- Evidence: build order D15 C8 -> cut-scale-grain W2 (design notes, not in repo); insights_contact C8 (research notes, not in repo); today: `app/src/cut/region.ts:85-93` unevenBias lerp(0.9, 0) pushes clumsy cuts outward (+2.8 mm at skill 0). Missing: Separate margin from line error; inward error on circles at the lowest levels.
- Note: Inward bias threshold is [E]. Today's code does the opposite; the realistic-cutting job also reworks the scissors margin, so the two must agree.

**CUT-039 · God-like as perfect as possible** — *Partly met* (owner: build order: W2 csg, W4 edges) · user

- God-like is as perfect as possible.
- Source: U046, 18 Dec.
- Check: See the God-like requirements from U048.
- Evidence: the God-like scales are now used by the cut pipeline (model/skill.ts:89,97 at HEAD; app/src/cut/index.ts:84-86 passes human and physics to every tool; cut/scale.ts:178-191 row kinds): no mistakes (CUT-040, Met) and limits x0.75 for scissors, knife, torn, burned, folded, pinking, deckle and laser geometry (scale.test.ts:50; G7 God-like scissors RMS 0.005-0.009 mm, knife mean 0.005 mm, laser 0.012 mm). Missing: the burned char width stays at the Master value and the G14 God-like ratios for torn, folded, pinking and deckle (0.89-1.24 of Master) are not yet finer than Master as designed; CUT-041 and CUT-042 hold the detail.
- Note: Checked 18 Dec: Umbrella entry: follows CUT-040 (Met), CUT-041 and CUT-042 (Partly met).

**CUT-040 · God-like makes no mistakes** — *Met* (owner: none) · user

- God-like makes no mistakes.
- Source: U044, 18 Dec; U046, 18 Dec; U048, 18 Dec (also: build order: build_plan D19; build-order decision 14, 17). 'God like means no mistakes'.
- Check: At ladder 1, gross mistakes per 100 mm = 0 for every tool, and there is no hand jitter.
- Evidence: beyondHumanScale(1) = 0 (app/src/model/skill.ts:89 at HEAD; skill.test.ts:25) and every tool takes it from app/src/cut/index.ts:84-86 (cut/scale.ts:94,183). Tests: tools.test.ts:145 (knife, torn, burned, folded, pinking, deckle and laser on tree and star at ladder 1: no events except the regular dog-ears and reliefs, no slits), snips.test.ts:74 (no lateral error) and :165 (scissors: no mistakes, no jitter, no slits, median line error under 0.02 mm), toolRegion.test.ts:160 (no gross pool at God-like); gates G7 God-like tags+bites+accidental 0 on five shapes and G10 gross excursions 0.000 per 100 mm, overcuts 0 (re-run at HEAD).
- Note: Checked 18 Dec: The knife keeps a 0.006 mm RMS blade-chatter floor (knife.ts:33), a physical limit, not hand error. Regular dog-ears and reliefs on folded paper are design, not mistakes.

**CUT-041 · God-like slightly beats physical limits** — *Partly met* (owner: build order: W2 csg, W4 edges) · user

- God-like is slightly better than physically possible for each tool.
- Source: U048, 18 Dec (also: build order: integration context OVERRIDE God-like; build-order decision 17). 'It's meant to be G O D god-like'. The developer scales each tool's physical limits (smallest curve or detail, smallest hole, kerf, char width, tear wander, fold bulk, pinking restart error, laser registration) by 0.75 at God-like.
- Check: At ladder 1, deviation from the line, smallest detail and smallest hole fall below the tool's physical floor (0.75 x the limit).
- Evidence: beyondPhysicsScale(1) = 0.75 (model/skill.ts:97 at HEAD) multiplies the physical limits in cut/: scissors minimum radius 2.25 -> 1.69 mm, spike, gap and auto-hole size (plan.ts:89-112, scale.ts:293-295, scale.test.ts:90,106), knife chatter floor and auto hole (knife.ts:172, toolRegion.ts:133), torn fibre roughness, teeth and grain deflection (torn.ts:13,205), burned roughness and convex floor (burned.ts:81,366), fold tear and relief floors (folded.ts:320,481), pinking and deckle restart floor (decorative.ts:154,221), laser kerf x0.75 and registration x0.03 (laser.ts:90-91). Missing: the burned char width hint stays at the Master value (burned.ts:396, a fixed-habit row) and the edge shader does not read the God-like scales, so char width is not x0.75 on screen.
- Note: Checked 18 Dec: No test checks the x0.75 per tool beyond scale.test.ts:50 and the laser gate G13 (36 of 36).

**CUT-042 · God-like gates per tool** — *Partly met* (owner: build order: W2 csg) · deduced

- At God-like every tool makes zero mistakes (0 per 100 mm), stays within the tool's physical floor for deviation, and multiplies every physical limit (smallest radius and hole, knife and laser kerf, char width, tear wander and grain deflection, fold-corner bulk, pinking restart error, laser registration) by 0.75, while still looking like that tool's material edge, never a vector outline.
- Source: Deduced from U046 (18 Dec); U048 (18 Dec); contact design context OVERRIDE (God-like = G O D); build order: integration context OVERRIDE God-like: The developer's quantification of U048 ('no mistakes ... slightly better than what is physically possible for a given tool').
- Check: At ladder 1: mistakes per 100 mm = 0; deviation below the tool's physical floor; details and holes cut below the physical minimum; contact sheet still reads as scissors/knife/tear/burn.
- Evidence: the opt-in gate suite (app/src/cut/__tests__/gates.test.ts, CUT_GATES=1) checks God-like per tool: G7 passes 45 of 45 (scissors RMS 0.005-0.009 mm, knife mean 0.005, torn 0.052 with p95 0.152, burned 0.040 with p95 0.097, laser 0.012, re-run at HEAD), G13 laser 36 of 36, zero mistakes in tools.test.ts:145 and G10; limits x0.75 as in CUT-041. Missing: G8 God-like chords on tight curves 0 (want 0.5-1.0), G10 God-like mitred share 0.867 (want 1.0), G14 God-like over Master roughness and blotchiness ratios miss for torn, folded, pinking and deckle (0.82-1.24, want at most 0.5-0.8), char width x0.75, and no reviewed God-like contact sheet.
- Note: Checked 18 Dec: Overlaps CUT-041 and CUT-049; D19 puts the per-tool God-like gate (zero mistakes per 100 mm) in csg's W2 gate list.

**CUT-043 · Hand-error floor below God-like** — *Partly met* (owner: owner decision (OPEN_QUESTIONS Scissors-6)) · deduced

- Below God-like (Master paper artist and below) hand error along a cut never falls below about 0.15 mm RMS; only God-like has no hand error.
- Source: Deduced from U048 (18 Dec); `PAPER_MECHANICS.md` §4.3 item 3, §5.3 item 2, §12 change 5; `app/src/model/skill.ts` beyondHumanScale; work log 7 §5 (hand-precision: hand floor): The best measured human floor is 0.17 mm RMS (Peral-Gutierrez 2004); God-like must be beyond human (U048) while Master paper artist is the best real human.
- Check: Harness: line-error RMS at Master paper artist ≥0.15 mm; at God-like hand error 0.
- Evidence: God-like has no hand error (snips.test.ts:74 sets sigma to 0; G7 God-like scissors RMS 0.005-0.009 mm). Missing: below God-like the hand error does fall under 0.15 mm RMS: Master scissors RMS is 0.058 mm and p95 0.093-0.109 mm (G10, G7), snips.test.ts:193 asserts a mean under 0.1 mm, the committed SHARED_CURVE puts Master at 0.076 mm (scale.ts:293) and knife Master mean is 0.033 mm; either the Master table is raised or the requirement is lowered.
- Note: Conflicts with CUT-047: the committed Master measures 0.058 mm RMS (p95 0.093-0.109 mm), inside CUT-047's band and under this entry's 0.15 mm floor. Default decision 18 Dec: keep the committed Master, because the owner asked for "almost perfect"; OPEN_QUESTIONS Scissors-6 asks.

**CUT-045 · Master paper artist almost perfect** — *Partly met* (owner: build order: W2 csg) · user

- At Master paper artist (ladder 0.75), every cut tool is almost perfect: the best a real human can do.
- Source: U044, 18 Dec; U048, 18 Dec; U050, 18 Dec (also: contact design context OVERRIDE (FIVE skill levels)). The developer's reading after U048: 'almost perfect' moved from the top of the slider to Master paper artist.
- Check: At 0.75, each tool follows the line closely, with almost no gross mistakes and crisp corners, matching the expert values in the hand-precision research.
- Evidence: Master paper artist (0.75) now maps to research 1 once, at app/src/cut/index.ts:84-86 (model/skill.ts:79; cutSkillReads.test.ts), and the measured Master values sit in the expert bands: scissors p95 0.093-0.109 mm, knife mean 0.033 and p95 0.078 mm, torn 0.248 and 0.573 mm, burned 0.104 and 0.329 mm (G7, re-run at HEAD), gross counts over 6 seeds 0-1 per tool (G14), tools.test.ts:89,132,155. Missing: folded Master precision is only an info row (1.28 mm p95 against the region, no fold plan exposed), pinking and deckle have no Master expert-band gate (G14 curve ratio 1.53 pinking and 1.5 folded against a 1.5 ceiling), the laser is not measured at Master, and the G10 Master mitred share is 0.967 (want 0.97).
- Note: Checked 18 Dec: The old 'Master must map to research 1' gap is closed. Scissors, knife, torn and burned are verified; the rest is unverified, not known bad.

**CUT-047 · Master scissors within 0.1-0.2 mm** — *Met* (owner: none) · deduced

- At Master paper artist scissors follow the line within about 0.1-0.2 mm, with barely visible snip joins, mitred corners, a margin as even as set and holes cut down to small sizes.
- Source: Deduced from U044 (18 Dec); U048 (18 Dec); realistic-cutting brief ADDED REQUIREMENT top skill; realistic-cutting brief OVERRIDE God-like: 'Almost perfect' now means Master paper artist; God-like is finer still.
- Check: Mean and p95 deviation in mm at Master in the metrics table.
- Evidence: Master scissors G7 dev p95 is 0.093-0.109 mm on five shapes (band under 0.2), G10 Master dev RMS 0.058 mm (band 0.05-0.12), margin CV 0.024 (0.015-0.06), mitred share 0.967 of convex corners, gross excursions 0.058 per 100 mm, overcut mean 0.366 mm (gates.test.ts:398,487, re-run at HEAD); snips.test.ts:180 (mean 0.015-0.1 mm, p95 under 0.25, at most 0.2 mistakes per 100 mm); small holes: auto-hole size 4 mm at Master (scale.ts:293, scale.test.ts:106).
- Note: Checked 18 Dec: Near misses: mitred share 0.967 against 0.97, G10 joint turn p90 1.54 deg against 2-10, notchFollow 0.37 against 0.95-1.0 (belongs to CUT-015). Conflicts with CUT-043 (0.15 mm RMS floor).

**CUT-048 · Top-skill tools perfect in their own way** — *Partly met* (owner: build order: W2 csg) · deduced

- At the top skills every non-scissor tool is almost perfect in its own way: knife = clean exact corners with at most a hairline overcut; torn = a careful tear hugging the line that keeps its fibrous edge and white core; burned = an even controlled char rim; folded = straight crisp creases with neat regular corners; pinking and deckle = a continuous regular pattern with aligned restarts and an even margin.
- Source: Deduced from U044 (18 Dec); realistic-cutting brief ADDED REQUIREMENT top skill: Concrete per-tool meaning of 'almost perfect for all options'.
- Check: Contact sheet of every tool at Master and God-like on tree, ornament, star, heart with a hole and lettering.
- Evidence: per-tool top-skill behaviour is built: knife exact mitres at God-like (tools.test.ts:99, knife.ts:12), torn keeps its fibrous edge (torn.ts:13-14), burned loses bites and burn-through by God-like (burned.ts:11, tools.test.ts:155), folded gets straight creases and regular dog-ears (folded.ts:21-22, tools.test.ts:169), pinking and deckle get aligned restarts with a phase floor and no chewed teeth (decorative.ts:11,40,154); app/scripts/cut-contact-sheet.mjs (0f93b40) draws every tool at nine levels on tree, ornament, star, letters and snowflake. Missing: no recorded Master and God-like contact-sheet review (the sheet's default subjects lack a heart with a hole), and the G14 God-like over Master evenness ratios miss for pinking 0.87, deckle 1.13, folded 0.82 and torn 1.24 (want at most 0.5-0.8).
- Note: Checked 18 Dec: The contact sheet itself is rendered through the cut debug page and needs the dev server.

**CUT-049 · No gross mistakes at top skills** — *Met* (owner: none) · deduced

- At the top skills no tool makes gross mistakes: no bites, accidental slits, hangnails, overcuts, chopped or blunted tips or tails, and corners are crisp.
- Source: Deduced from U044 (18 Dec); U048 (18 Dec); realistic-cutting brief ADDED REQUIREMENT top skill; work log 8 §9: Lists what counts as a gross mistake for the zero-mistakes gate.
- Check: Mistakes per 100 mm = 0 at God-like per tool.
- Evidence: God-like has zero mistakes per tool: tools.test.ts:145 (seven tools on tree and star), snips.test.ts:165 (scissors), G7 tags+bites+accidental 0 and G10 gross excursions 0.000 and overcuts 0 per 100 mm at ladder 1 (re-run at HEAD); Master is nearly mistake-free: G14 gross counts over 6 seeds scissors 1, knife 0, torn 0, burned 1, folded 1, pinking 0, deckle 0 (bands up to 2), tools.test.ts:155 (burned Master bites under 0.2 per 100 mm); corners are crisp mitres (plan.test.ts:223, tools.test.ts:99).
- Note: Checked 18 Dec: The Check is God-like per tool; Master still shows rare mistakes by design (research rate 0.2 per 100 mm).

**CUT-050 · Top-skill gates per tool** — *Partly met* (owner: build order: W2 csg) · deduced

- Per tool, the top-skill gates report mean and p95 deviation from the intended line (mm), mistakes per 100 mm and a joint/facet visibility limit, with a slightly looser set at Master paper artist than at God-like.
- Source: Deduced from U044 (18 Dec); realistic-cutting brief ADDED REQUIREMENT top skill: Measurable check for 'almost perfect'.
- Check: Metrics table per tool and level in the hand-over.
- Evidence: the opt-in gates (app/src/cut/__tests__/gates.test.ts, CUT_GATES=1) report mean and p95 deviation, mistakes per 100 mm and joint visibility per level (measurements in cut/metrics.ts); G7 uses looser Master bands than God-like (scissors p95 under 0.2 vs RMS under 0.02 mm; knife 0.08/0.2 vs 0.02/0.05; torn 0.3/0.8 vs 0.1/0.25; burned 0.25/0.6 vs 0.08/0.2) and passes 45 of 45 at HEAD. Missing: pinking and deckle have no mean/p95 row in G7 and folded's is info only, the joint-visibility row fails at Master (G10 joint turn p90 1.54 deg, want 2-10), the suite runs only with CUT_GATES=1, and no per-tool metrics table is stored in the repo (CUT_GATES_OUT writes JSON on demand).
- Note: Checked 18 Dec: The Check asks for a hand-over table; none is committed.

**CUT-051 · Daycare is clumsy with every tool** — *Met* (owner: none) · user

- At the lowest skill (Daycare), every cut tool is genuinely clumsy; for example the craft knife must not be neat.
- Source: U045, 18 Dec. 'the toddler is way too god with the knife': 'toddler' was the old bottom label (now Daycare), 'god' = good.
- Check: A contact sheet at Daycare shows child-like work for every tool (wobble, overcuts, chopped corners, uneven margin, skipped details); the knife is clearly messy.
- Evidence: every tool has a wide-of-the-line Daycare row: Daycare deviation is over 5x Master for knife, torn, burned, pinking and deckle (tools.test.ts:80-87) and scissors Daycare RMS is 1.10 mm (G10); the knife table (knife.ts:36-71) carries 0.65 mm wobble RMS, stabs 3 per 100 mm, drag tags, double passes, ruler slips, hanging tabs, overcut probability 0.75, chopped and rounded corners and hacked holes, tested in tools.test.ts:115 (stabs, tags, a tab on 4 of 4 pieces, overcuts at 60 % or more of concave corners at 0 and 0.25); the nine-level contact sheet (app/scripts/cut-contact-sheet.mjs) shows a ragged Daycare edge for knife and scissors. The 0.75 mm knife cap now bounds only small work under about 25 mm (knife.ts:164-179).
- Note: Checked 18 Dec: Scissors Daycare gross count is 31 against 67-103 in G14 (under the research rate, a calibration gap). I judged the knife visually on the owner's pre-final sheet.

**CUT-052 · A child with a craft knife cuts badly** — *Partly met* (owner: build order: scissors calibration pass after W6 (lead's list)) · deduced

- A child with a craft knife (Daycare-Kindergarten) cuts badly: wandering stop-start strokes, stabs and gouges, snagging blade drag, repeated passes that do not line up (double lines, slivers, hanging tabs), overcuts past corners into the subject, chopped or rounded corners, cuts that do not meet so the piece is torn free with ragged bridges, an uneven margin, and small details and holes skipped or hacked out.
- Source: Deduced from U045 (18 Dec); realistic-cutting brief ADDED REQUIREMENT bottom of range: The user said the toddler was far too good with the knife.
- Check: Knife contact sheet at 0 and 0.25 shows these defects; blind judge reads it as a small child's work.
- Evidence: the child's knife is built: stop-start strokes of 3-8 mm with steps, stabs, blade-drag tags, double passes as slivers, ruler slips, hanging tabs, overcuts into the subject, chopped and rounded corners, holes skipped below Kindergarten and hacked above (knife.ts:36-71,238-295; toolRegion.test.ts:114); tools.test.ts:115 checks more than 4 stabs, more than 2 tags, a tab on 4 of 4 pieces and overcuts at 60 % or more of concave corners at 0 and 0.25; G14 knife gross counts 90 at Daycare and 51 at Kindergarten, inside their bands. Missing: no blind-judge pass on knife tiles (the judge covered scissors only), knife blotchiness Daycare over Master is 1.69 (want 2.5), small work under 25 mm stays on a 0.75 mm leash (knife.ts:179), and gouges are not a separate event.
- Note: Checked 18 Dec: The Check asks for a blind judge reading a small child's work; not run for the knife.

**CUT-053 · Other tools clumsy at the bottom too** — *Met* (owner: none) · deduced

- Other tools are clumsy at the bottom too: torn = big lurches, tear-outs into the subject, missing chunks and hard steering against the grain; burned = uneven over-burned bites and burn-through holes; folded = crooked uneven folds with messy dog-ears; pinking and deckle = misaligned restarts, chewed or skipped teeth and wandering.
- Source: Deduced from U045 (18 Dec); realistic-cutting brief ADDED REQUIREMENT bottom of range: Full skill span for every tool.
- Check: Per-tool contact sheet at Daycare and Kindergarten.
- Evidence: each tool's low end is built and counted: torn tear-outs, chunks missing and lurches (torn.ts:59-61,209-248), burned bites, flare-ups and burn-through holes (burned.ts:48-49; tools.test.ts:155), folded crooked folds with dog-ear leg CV above 0.4 (tools.test.ts:169), pinking and deckle restart error 0.4 of a period and 12 % chewed or skipped teeth (decorative.ts:39-40); deviation falls at least 5x from Daycare to Master for knife, torn, burned, pinking and deckle (tools.test.ts:80-87) and G14 Daycare gross counts sit inside the research Poisson band (torn 132, burned 142, folded 70, pinking 86, deckle 75). The nine-level contact sheet (app/scripts/cut-contact-sheet.mjs) shows each tool visibly clumsy at Daycare and Kindergarten.
- Note: Checked 18 Dec: Edge unevenness (blotchiness) at Daycare is not above Master for torn, burned, folded and deckle; that sits under CUT-058.

**CUT-054 · Low-end defects from research rates** — *Partly met* (owner: build order: scissors calibration pass after W6 (lead's list)) · deduced

- Low-end cut defects use the hand-precision research's gross-mistake rates per 100 mm and minimum feature sizes; where there is no data (e.g. knives in small hands) the estimate is marked as an estimate.
- Source: Deduced from U023 (18 Dec); realistic-cutting brief ADDED REQUIREMENT bottom of range; hand-precision research report: Grounds the clumsiness in research rather than guesses.
- Check: Tables cite the report; estimates marked [E].
- Evidence: gross-mistake rates per 100 mm come from the research table (app/src/cut/scale.ts:91-95: 5, 2.75, 0.5, 0.2, 0.02 at research 0, 0.25, 0.5, 0.75, 1; size exponents 0.6 and 0.4 at :73-85) and minimum feature sizes from the hand-precision midpoints (:128-148); tool factors without data carry [E] (:324-335: knife, pinking, deckle, folded, burned, torn); G14 gross counts sit inside the Poisson 95 % bands at Daycare, Kindergarten, Weekend crafter and Master for knife, torn, burned, folded, pinking and deckle. Missing: scissors fall short at the low end (G14 count 31 at Daycare against 67-103 and 29 at Kindergarten against 34-60; G10 gross excursions 1.49 per 100 mm at Daycare against 3-10), and the hand-precision report is a design note outside the repo.
- Note: Checked 18 Dec: The ledger Check 'tables cite the report' is met in comments only (scale.ts:128 names the report).

**CUT-055 · Contact sheet shows clear skill steps** — *Partly met* (owner: build order: W2 csg) · deduced

- Each cut tool's skill contact sheet shows visibly different steps at every ladder level, with the bottom genuinely clumsy for every tool (knife included); later roles must not narrow the span the scissors work sets.
- Source: Deduced from U044 (18 Dec); U045 (18 Dec); build order: build_plan D19; build-order decision 15: User: the toddler was far too good with the knife; top almost perfect for all tools.
- Check: Per-tool contact sheet at the five levels plus midpoints (0.125, 0.375, 0.625, 0.875).
- Evidence: app/scripts/cut-contact-sheet.mjs (0f93b40) renders one row of the nine ladder levels (0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1) per tool, subject and view through app/src/harness/cutDebug.ts (skills parameter :499-500); the steps follow SHARED_CURVE (scale.ts:269-296: dev RMS 1.45, 1.15, 0.9, 0.45, 0.21, 0.13, 0.076, 0.038, 0.02 mm) and the sheet shows a clumsy Daycare for all eight tools, knife included. Missing: the rule that later roles must not narrow the span is open (csg W2 and edges W4 keep it through their D19 contact-sheet gates), and Weekend crafter, Master and God-like differ only at fine zoom on the sheet.
- Note: Checked 18 Dec: The sheet has tools as rows and levels as columns, the reverse of the Check wording (cosmetic). The sheet I viewed was generated before the final fixes.

**CUT-056 · Gates and blind judge cover low end** — *Partly met* (owner: build order: W2 csg) · deduced

- Skill gates and the blind judge cover the low end as well as the top, with a contact sheet of every tool at every listed skill level.
- Source: Deduced from U045 (18 Dec); realistic-cutting brief Verification: Earlier tuning only checked the top.
- Check: Contact sheet rows = levels, columns = tools.
- Evidence: the gate suite runs at the nine ladder points including the low end (gates.test.ts LADDER9; G10 dev RMS 1.10 mm at Daycare and 0.613 at Kindergarten, G14 at 0, 0.25, 0.5, 0.75, 1), the blind judge scored 76 tiles across levels 0 to 1 (75 right: real 27 of 27, old 14 of 14, new 34 of 35), and app/scripts/cut-contact-sheet.mjs draws every tool at every level. Missing: the blind judge covered scissors only, the low-end gates still fail (G10 Daycare 13 rows, for example disc facets 5 against 8-13; G14 low-end evenness ratios), and the gate suite is opt-in.
- Note: Checked 18 Dec: Gate results re-run at HEAD for G7, G8, G10, G13, G14; judge result from the scissors job's blind test, not in the repo.

**CUT-057 · Cut look changes follow the ladder** — *Met* (owner: none) · deduced

- The change in cut look along the skill range follows the ladder: big changes at the low end, fine changes at the top, with each level clearly different from its neighbours.
- Source: Deduced from U045 (18 Dec); U050 (18 Dec); realistic-cutting brief ADDED REQUIREMENT bottom of range: Makes every named level meaningful.
- Check: Contact sheet at the five levels plus midpoints shows visibly different steps.
- Evidence: pacing follows the ladder: SHARED_CURVE dev RMS falls from 1.45 mm at Daycare through 0.9 (Kindergarten), 0.21 (Weekend crafter) and 0.076 (Master) to 0.02 mm at God-like (app/src/cut/scale.ts:286-296), measured scissors RMS on the ornament is 1.10, 0.613, 0.164, 0.058 and 0.007 mm at the five named levels (gates.test.ts G10, re-run at HEAD), and knife, torn, burned, pinking and deckle deviation falls strictly over 0, 0.25, 0.5, 0.75 and 1 with Daycare over 5x Master (tools.test.ts:80-87); tables are given at 0, 0.125, 0.25, 0.375, 0.5, 0.625 and 0.75 (scale.ts:160).
- Note: Checked 18 Dec: Master versus God-like differs only at fine zoom (by design: fine changes at the top), and 0.125 versus 0.25 is close (RMS 0.697 against 0.613).

**CUT-058 · Edge sharpness and evenness span ladder** — *Partly met* (owner: build order: W2 csg, W4 edges) · user

- The sharpness and evenness of every tool's edge span the same range: very uneven at Kindergarten, extremely good at God-like.
- Source: U051, 18 Dec (also: build order: integration context ADDED REQUIREMENT burn; contact design context ADDED REQUIREMENT (burn sharpness and evenness); print-adjust brief ADDED REQUIREMENT burn span). 'Stuff like sharpness and evenness of the burn' read as generalising beyond burning: knife crispness, even creases, uniform pinking teeth, even deckle, laser char.
- Check: Per tool, rim or edge variation and sharpness are measured at each level, and Kindergarten is far from God-like.
- Evidence: edge roughness and blotchiness are measured per tool and level in G14 (gates.test.ts:732, re-run at HEAD), and the Kindergarten edge is far rougher than Master by local roughness p95 for scissors 6.1x, knife 8.3x, deckle 8.3x, torn 3.2x, burned 2.2x and pinking 2.1x; God-like over Master roughness is 0.29 for knife and 0.40 for burned. Missing: evenness does not yet span the range: blotchiness Kindergarten over Master is 1.53 scissors, 1.49 torn, 0.92 burned, 1.43 folded and 1.51 deckle (want 2.0), God-like over Master is 0.82-1.24 for knife, torn, folded, pinking and deckle (want at most 0.5-0.8), and folded Kindergarten roughness is 1.85 (want 2.0).
- Note: Checked 18 Dec: The plan's D19 asks for rim-width CV gates for burn; G14's blotchiness is the nearest measure, and the burned rim shader is the edges role's.

**CUT-059 · God-like burned edge razor sharp** — *Partly met* (owner: build order: W2 csg (burned.ts evenness gate) and W4 edges (burn rim shader, D19)) · user

- At God-like, the burned edge is extremely sharp and even.
- Source: U048, 18 Dec; U051, 18 Dec (also: build order: integration context ADDED REQUIREMENT burn). The user wrote 'good like': God-like. Read as a razor-sharp, even, thin char line with a constant rim width and smooth browning.
- Check: At ladder 1 the burned edge has very low rim-width variation and high edge sharpness, visibly better than Master paper artist.
- Evidence: At God-like the burned line is far steadier than at Master paper artist: edge deviation mean 0.04 mm and p95 0.097 mm against 0.104 and 0.329 (G7), edge roughness 0.40x and blotchiness 0.57x of Master (G14, both re-run on HEAD), and no bites, flare-ups or burn-through (burned.ts:8-11; tools.test.ts 'God-like: no mistakes at all' and 'torn and burned: Master within the design gates, God-like near the line', 0f93b40). Missing: the char rim itself is no sharper or more constant than at Master: charMm is a fixed-habit row (burned.ts:51), the shader char width stays noise-driven (paper.ts:460) and u_skill is 1 at both Master and God-like (Renderer.ts:972), so nothing visible changes between them and no rim-width coefficient of variation is measured; the W4 edges shader has to resolve God-like from Master.

**CUT-060 · Kindergarten burned edge very uneven** — *Partly met* (owner: build order: W2 csg (burned.ts evenness gate) and W4 edges (burn rim shader, D19)) · user

- At Kindergarten, the burned edge is very uneven.
- Source: U051, 18 Dec (also: build order: integration context ADDED REQUIREMENT burn). A blotchy char band, burn-through holes, wavy lines, uneven soot and flare-ups into the subject.
- Check: At ladder 0.25 the burned edge has high rim-width variation and visible burn defects.
- Evidence: At Kindergarten (ladder 0.25) the burned edge is rough and defective: bites up to 4.4 mm at 2.0 per 100 mm, flare-ups 0.45 per 100 mm, one burn-through hole per piece and deep dwell bites (BURN table burned.ts:33-53, events :236-343; tools.test.ts 'burned: Master bites rare and shallow; Daycare bites, flare-ups and burn-through'), the shader widens the char band as skill drops (paper.ts:460, 0.45 + 0.9 x (1 - u_skill)), and edge roughness p95 is 2.18x Master (G14, needs 2x). Missing: blotchiness (CV of 5 mm window roughness) at Kindergarten is only 0.92x Master against the required 2x (G14 fails), there is no soot-smear look, and the char band is not blotchy beyond a noise-scaled width; a stronger Kindergarten blotch term in burned.ts plus the W4 rim shader would close it.
- Note: Checked 18 Dec: The tools.test.ts burned-defects test runs at Daycare (ladder 0), not at Kindergarten.

**CUT-061 · Burned-edge evenness numbers by level** — *Partly met* (owner: build order: W2 csg (burned.ts evenness gate) and W4 edges (burn rim shader, D19)) · deduced

- Burned-edge evenness spans the ladder: at Kindergarten and below, deep bites of 20-60 mm beside barely touched stretches, 2-6 mm char, soot smears, burn-through holes and flare-ups; a skilled crafter keeps an even 0.5-1.5 mm char rim with a 3-8 mm brown gradient; God-like is razor sharp and perfectly even, better than any real burn.
- Source: Deduced from U051 (18 Dec); `references/04-burned-edges/NOTES.md` §2.1; explainer brief ADDED REQUIREMENT on burn evenness (design notes, not in repo): U051 sets the span; the reference notes give the real-world numbers per skill.
- Check: Rim-width coefficient of variation per level: Kindergarten far above Master paper artist; God-like visibly below Master paper artist. Burn and laser gates use the same metric so the numbers compare (the laser design measures about 0.51 at Daycare down to 0 at God-like).
- Evidence: The span is built in geometry: dwell bites 6-70 mm across (20-60 mm on a page-size piece) beside untouched stretches, 2-6 mm bites, flare-ups and burn-through holes at Daycare and Kindergarten (burned.ts:236-343, :265-268), a 0.55-0.75 mm char hint and 2.5-3.2 mm scorch hint at Master and Weekend crafter (charMm, scorchMm :51-52), and God-like edge roughness 0.40x Master (G14 on HEAD). Missing: the gate measures edge roughness and blotchiness (metrics.ts:850 edgeEvenness), not rim-width CV: blotchiness fails at Daycare (0.69x vs 2.5x) and Kindergarten (0.92x vs 2x), Daycare roughness is 2.34x against 2.5x, the char width hint is 1.3 mm at Daycare (entry says 2-6 mm), there are no soot smears, and no laser rim CV (about 0.51 at Daycare) is measured to compare with.
- Note: Checked 18 Dec: Rim width is a render quantity; today only edge position evenness is measured.

**CUT-062 · Tools comparable at the same skill** — *Partly met* (owner: build order: W2 csg (D19 per-tool contact sheet); G14 residue in the scissors calibration pass after W6) · user

- The cut tools are roughly comparable to each other at the same skill level.
- Source: U046, 18 Dec. The developer's reading: one shared precision curve per level with small, documented per-tool difficulty factors.
- Check: Each tool's normalised error at a level stays within a stated band of the shared curve; a contact sheet with one row per level and one column per tool reads as equally careful.
- Evidence: One shared precision curve with documented per-tool factors is committed (scale.ts SHARED_CURVE :286-296, sharedCurve :298, TOOL_FACTOR :328-337), every hand tool reads the same ladder tables through toolRegion.ts, and scripts/cut-contact-sheet.mjs draws every tool at the nine levels. Gate G14 (gates.test.ts:732, re-run on HEAD) passes 65 of 98 checks, with deviation RMS inside the 0.65-1.5 band of the curve in 21 of 28 tool-level cells. Missing: 7 cells miss by up to 15 % (knife 0.64 at Kindergarten, torn 0.57 and deckle 0.56 at the low end, folded 1.5 and pinking 1.53 at Master), scissors makes about 37 % of the expected gross mistakes at Daycare (31 vs 67-103 over 6 seeds), and no one has judged the contact sheet as equally careful.
- Note: Checked 18 Dec: Lead decision 9.1 item 1 accepts G14 as a known gap for the scissors calibration pass after W6.

**CUT-063 · Shared precision curve with tool factors** — *Partly met* (owner: build order: W2 csg (D19 per-tool contact sheet); G14 residue in the scissors calibration pass after W6) · deduced

- All cut tools share one precision curve per skill level with small per-tool difficulty factors, so tools are comparable at the same level.
- Source: Deduced from U046 (18 Dec); build-order decision 16: Concrete form of 'tools somewhat comparable for the same skill level'.
- Check: Per-tool metrics at each level within the difficulty-factor spread.
- Evidence: SHARED_CURVE (scale.ts:286-296: deviation RMS 1.45 mm at Daycare to 0.02 mm at God-like) and TOOL_FACTOR with kDev, kGross and a source note per tool (scale.ts:328-337: scissors 1, knife 0.8, pinking and deckle 1.3, folded 2, burned 3, torn 4, laser setup-driven) are committed, and gate G14 divides each tool's deviation RMS by its factor and the curve (gates.test.ts:739). Missing: 7 of 28 tool-level cells are outside the 0.65-1.5 band on HEAD (knife 0.64 at Kindergarten and 0.646 at Weekend crafter, torn 0.57 and deckle 0.645 at Daycare, deckle 0.556 at Kindergarten, folded 1.5 and pinking 1.53 at Master), so the factors need a recalibration.
- Note: Checked 18 Dec: The [E] factors for burned and torn have no data behind them (scale.ts notes).

**CUT-064 · What the shared precision curve covers** — *Partly met* (owner: build order: W2 csg (D19 per-tool contact sheet); G14 residue in the scissors calibration pass after W6) · deduced

- The shared precision curve per level covers deviation from the line (mean and p95, mm), gross mistakes per 100 mm, minimum detail and hole size, and corner quality; each tool's difficulty factor is modest and documented, and each tool's normalised error at a level stays within a stated band of the shared curve.
- Source: Deduced from U046 (18 Dec); realistic-cutting brief Comparable tools: Testable form of 'tools somewhat comparable at the same level'.
- Check: Numeric check per tool × level; contact sheet one row per level, one column per tool.
- Evidence: The curve row carries deviation RMS and p95, gross mistakes per 100 mm, scissors minimum radius and auto-hole size and the share of mitred corners (scale.ts:269-296); per-tool minimum detail and hole sizes sit in minFeatureMm (scale.ts:129-148); TOOL_FACTOR documents each factor with a source tag; gate G14 (gates.test.ts:732-767) tests deviation, gross count and edge evenness per tool and level, and scripts/cut-contact-sheet.mjs makes the sheet. Missing: p95 and corner quality have no per-tool band check, and 33 of 98 G14 checks fail on HEAD (7 deviation cells, 2 scissors gross counts, 24 edge-evenness cells at the Daycare and God-like ends), so the per-tool bands do not hold yet.
- Note: Checked 18 Dec: Sizes per tool live in minFeatureMm, not in SHARED_CURVE.

**CUT-065 · Knife finer than scissors, scissors than tear** — *Partly met* (owner: build order: W2 csg (insight C5 detail-level table, creates the detail test)) · deduced
- Note: Checked 18 Dec: The old evidence (region.ts:58-93, scissors closing 7 mm above torn 5 mm) is the pre-v2 table; the scissors plan no longer uses it (region.ts:49-50), so that inversion is gone.

- At every skill level the knife can follow finer detail than scissors, and scissors finer than tearing.
- Source: Deduced from contact design §5.3; contact design brief cut-scale-grain `detail.test.ts`: Serves U028 and U046 (tools comparable at the same level).
- Check: `detail.test.ts`: knife < scissors < tearing at r 0, 0.5 and 1.
- Evidence: By the numbers the order knife < scissors < torn holds at research skill 0, 0.5 and 1. Closing radius: knife 1.2 / 0.68 / 0.15 mm (toolRegion.ts:71); torn 5 / 3.6 / 2.2 mm (toolRegion.ts:77, pinned by the regionGolden.json test 'toolRegionParams (golden)'); scissors v2 closes 0.5 x gapMin below Weekend crafter, so 4.5 / 1.5 / 0 mm with gap 9 / 3 / 1.25 mm, spike 11 / 3.5 / 0.9 and radius 13.5 / 5.5 / 2.25 (plan.ts:124, scale.ts:129-148; plan.test.ts:124 'params follow the plan table and small work' pins 4.5 mm at Daycare, :130). Missing: there is no detail.test.ts and no test compares the three tools, so the order is unguarded. At Daycare the gap is thin (scissors closing 4.5 mm against torn 5 mm). Torn and burned never read their minFeatureMm rows (27.5 / 12.5 / 6.5 mm radius), so the contract table and the running code differ.

**CUT-066 · Gross mistakes per 100 mm by level** — *Partly met* (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)) · deduced

- Visible gross deviations per 100 mm of cut (at a 100 mm reference size): 4-6 at Daycare, 1.5-4 at Kindergarten, 0.15-0.25 at Weekend crafter, about 0.02 at Master paper artist, and none at God-like.
- Source: Deduced from U048 (18 Dec); `PAPER_MECHANICS.md` §1.3 gross deviation rate; insights_contact C5 (research notes, not in repo); `app/src/model/skill.ts` beyondHumanScale; work log 7 §5 (hand-precision work): Calibrates 'genuinely clumsy' Daycare (U045) to 'no mistakes' God-like (U048) on children's and adults' cutting data (Faber 2025, Indreica 2023).
- Check: Count visible deviations over ≥10 seeds per level on a 100 mm test shape.
- Evidence: The rates are built to the spec: grossCount takes 5 / 2.75 / 0.2 / 0.02 per 100 mm at research 0 / 0.25 / 0.75 / 1 (Daycare / Kindergarten / Weekend crafter / Master paper artist) times beyondHumanScale, which is 0 at God-like (scale.ts:91-95; SHARED_CURVE grossPer100 :287-295), and God-like has no mistakes (tools.test.ts 'God-like: no mistakes at all' for the other tools, G7 tags + bites + accidental = 0 for scissors). Over 6 seeds (G14, re-run on HEAD) knife, torn, burned, folded, pinking and deckle land inside the Poisson band at all four hand levels. Missing: scissors makes only 31 gross mistakes at Daycare against 84 expected (band 67-103) and 29 at Kindergarten against 46 (band 34-60), G10 reads 1.49 per 100 mm at Daycare against 3-10, and the gate uses 6 seeds where the check asks for at least 10.
- Note: Checked 18 Dec: [E] the Master value has no data (assumption).

**CUT-067 · Scissors line-following band by level** — *Partly met* (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)) · deduced

- Scissors line-following half-band: about ±3-6 mm at Daycare, ±2-3 mm at Kindergarten, ±0.5-1 mm at Weekend crafter and ±0.25 mm at Master paper artist.
- Source: Deduced from `PAPER_MECHANICS.md` §1.3; insights_contact C5 (research notes, not in repo); `references/01-scissors-cuts/NOTES.md` §1b (OT development stages): Calibrates scissors precision per level on occupational-therapy and adult data.
- Check: Harness: SD and max deviation from the target line per level within these bands.
- Evidence: Scissors deviation RMS sits in the design bands at 8 of 9 ladder points (G10, re-run on HEAD): 1.10 mm at Daycare, 0.613 at Kindergarten, 0.164 at Weekend crafter, 0.058 at Master paper artist and 0.007 at God-like (only ladder 0.125 misses, 0.697 vs 0.75), and the gross half-band table is 4.5 / 2.5 / 0.75 / 0.25 mm at those four levels (scale.ts:97-102, scissors row). Missing: the maximum deviation is not measured directly, and the large excursions that fill the Daycare and Kindergarten bands come too rarely (1.49 per 100 mm at Daycare against 3-10 in G10; 31 vs 67-103 gross events in G14).
- Note: Checked 18 Dec: The old pre-ladder SD of 1.71 mm at skill 0 is now 1.10 mm RMS at Daycare.

**CUT-068 · Freehand knife line-following by level** — *Met* (owner: none) · deduced

- Freehand knife cuts follow the line within about ±3 mm at Daycare, ±1 mm at ladder 0.375 and ±0.25-0.5 mm at Master paper artist on curves; only ruler-guided straight runs may be tighter.
- Source: Deduced from U045 (18 Dec); `PAPER_MECHANICS.md` §1.3, §5.2-5.3; insights_contact C5, C8 (research notes, not in repo): U045: the toddler was far too good with the knife; measured knife SD was 5-6× tighter than the freehand bands.
- Check: Harness: knife deviation on a curved test outline per level within the bands.
- Evidence: The knife uses the research half-band the entry asks for: gross half-band 3 / 2 / 1 / 0.6 / 0.35 mm at research 0 / 0.25 / 0.5 / 0.75 / 1, so +-3 mm at Daycare, +-1 mm at ladder 0.375 and 0.35 mm at Master (scale.ts:97-102 grossHalfBandMm knife); the old 0.75 mm cap now only binds small work (knife.ts:119-120, :165, :179) and the knife tables span Daycare to God-like (knife.ts:36-71). Measured on HEAD (G14): knife deviation RMS about 0.76 mm at Daycare, 0.46 at Kindergarten, 0.11 at Weekend crafter and 0.044 at Master with gross counts inside the Poisson band at all four levels (90 vs 72-109, 51 vs 34-61); G7: Master mean 0.033 and p95 0.078 mm, God-like 0.005 and 0.011; tools.test.ts 'knife: deviation falls from Daycare to God-like' (Daycare over 5x Master) and 'knife: Master almost perfect with a hand trace' pass.
- Note: Checked 18 Dec: Knife RMS is 0.64 and 0.646 of the curve at Kindergarten and Weekend crafter, a hair under the gate's 0.65 floor (slightly too careful). Max deviation per level is inferred from RMS and gross counts, not measured directly.

**CUT-069 · Scissors accidental slit rate** — *Partly met* (owner: build order) · deduced

- Scissors accidental slits occur at a rate within ±30 % of the design table (about 4 per metre of contour at Daycare).
- Source: Deduced from `PAPER_MECHANICS.md` §4.3 item 1, §12 change 5; insights_contact C8 (research notes, not in repo); `references/01-scissors-cuts/NOTES.md` §2: Measured rate was 19.4 per metre at skill 0, about 5× the design table.
- Check: Count slits over 1 m of contour, ≥10 seeds per level.
- Evidence: `app/src/cut/scissors.ts:53` slit table 4 / 2.5 / 0.8 / 0 / 0 per metre x roughness; insights_contact C8: measured 19.4 per metre at skill 0 (research notes, not in repo). Missing: Measured rate is about 5x the table; fix to within ±30 % (build order D15 C8, cut-scale-grain W2).

**CUT-070 · Overcuts only at concave corners** — *Partly met* (owner: build order) · deduced

- Scissor overcuts (slits) are 0.3-2 mm long, appear only at concave corners and are seeded by arc length.
- Source: Deduced from contact design §6.5 Cutting row; contact design §11.3 G18; contact design brief cut-scale-grain; `PAPER_MECHANICS.md` §5.3 item 3; insights_contact C8 (research notes, not in repo): Serves U001/U041 (realistic scissor cuts).
- Check: Gate G18 against 01 preschool cutting photo.
- Evidence: `app/src/cut/scissors.ts:62-66` concave-corner overcuts. Missing: Lengths up to 6 mm at low skill (target 0.3-2 mm) and RNG-order seeding instead of arc-length seeding (contact design §6.5, gate G18; cut-scale-grain W2).

**CUT-071 · Skill sets the cut detail level** — *Met* · user

- Skill sets a detail level: the finest detail that can be cut out depends on skill (and tool).
- Source: U028, 18 Dec.
- Check: Below a skill-dependent minimum feature size, details are bridged over; higher skill keeps smaller details.
- Evidence: `app/src/cut/region.ts:48-126` per-tool, per-skill closing and hole radii; test 'follows the concave notches of a tree at high skill, bridges them at low skill' (`local.test.ts`); test 'a skilled knife keeps a 0.5 mm counter, a beginner fills it' (`local.test.ts`); test 'keeps the notches of an 8 mm E for every tool at skill >= 0.5' (`local.test.ts`).
- Note: Implicit through region closing; the explicit mm table (CUT-072) and restore-on-enlarge (CUT-073) are not built.

**CUT-072 · Detail limits per tool and level** — *Designed* (owner: build order) · deduced

- Each cut tool has a skill-dependent detail limit in mm (tightest radius / narrowest spike / narrowest gap / smallest hole): scissors 12-15 / 10-12 / 8-10 / no holes at Daycare, 5-6 / 3-4 / 3 / ≥12 mm at ladder 0.375, 1.5-3 / 0.8-1 / 1-1.5 / ≥3-5 mm at Master paper artist; knife 3-4 / 4-5 / 1 / ≥4, then 1-1.5 / 1.5-2 / 0.6 / ≥1.5, then 0.3-0.5 / 0.5 / 0.3 / ≥0.6-1 mm; tear 25-30 / 15-20, then 10-15 / 8-10, then 5-8 / 4-6 mm (no holes); every tool reads one table.
- Source: Deduced from U028 (18 Dec); U041 (18 Dec); `PAPER_MECHANICS.md` §1.3, §1.5 item 3; insights_contact C5 (research notes, not in repo); build order D15: C5 to cut-scale-grain W2 (design notes, not in repo); contact design §5.3 detail level; contact design §11.3 G27; work log 7 §5 (hand-precision): U028 asks for 'a detail level for how detailed things can be cut out depending on skill level'; U041 asks scissors to cut holes with enough skill. Values anchored on hand-precision studies (Higashi 2020, Ratcliffe 2011, Faber 2025, Indreica 2023).
- Check: Harness: a test star with spikes, gaps and holes of graded sizes cut at each ladder level; features above the limit are kept, features below are bridged or skipped.
- Evidence: contact design §5.3 minFeatureMm detail table, gate G27 (design notes, not in repo); build order D15 C5 -> cut-scale-grain W2 (design notes, not in repo). Missing: Not built.
- Note: All values [E]. Research index 0.5 (age 7-8) now sits at ladder 0.375. God-like goes beyond via beyondPhysicsScale (×0.75 on physical limits). Do not derive scissors radius from facet length (circular). Real-human limits never go below the 0.3 mm hand floor (laser excepted); at God-like the limits are multiplied by beyondPhysicsScale 0.75 (see the God-like requirement). God-like beats these physical limits slightly (beyondPhysicsScale). The realistic-cutting shared precision curve also covers min detail and hole size; both must read one table. Replaces: `PAPER_MECHANICS.md` §1.3 column mapping to the 10-level ladder (index 0.5 = Elementary school 0.36, 1 = Master paper artist 0.90).

**CUT-073 · Too-small features bridged, restored on enlarge** — *Designed* (owner: build order) · deduced

- Features smaller than the tool's detail limit are bridged or skipped when a piece is shrunk, and reappear when it is enlarged again.
- Source: Deduced from U028 (18 Dec); `PAPER_MECHANICS.md` §1.2 (tool minimum features); insights_contact C5 (research notes, not in repo): Follows from a fixed detail limit in mm combined with resizing.
- Check: Shrink a piece with a 4 mm gap below the scissors limit at its level: gap bridged; enlarge back: gap restored.
- Evidence: contact design §5.3 detail level and seeded ranks (design notes, not in repo); build order cut-scale-grain W2 (design notes, not in repo). Missing: Not built.

**CUT-074 · Detail rule applies to letters and shapes** — *Designed* (owner: build order) · deduced

- The detail-level rule applies to letters and small shapes as well as photo cut-outs.
- Source: Deduced from U028 (18 Dec); contact design open questions O22; build order: build_plan D13 (contact O22): Serves U028 with one consistent physical model.
- Check: A small cut-out letter at low skill loses notches; enlarging restores them.
- Evidence: contact design open question O22 (design notes, not in repo); build order D13: O22 physical (design notes, not in repo). Missing: Not built.
- Note: An optional legibility guard (never bridge a letter's counter) can be added if wanted. Legibility guard deferred.

**CUT-075 · Skilled scissors cut interior holes** — *Met* (owner: none) · user

- With enough skill, scissors also cut out interior holes.
- Source: U041, 18 Dec.
- Check: At high skill, a subject with holes (e.g. a ring) gets its holes cut out; the smallest hole cut shrinks as skill rises.
- Evidence: Scissors cut interior holes when the hand would bother: canCutHoles is true (model/cutTools.ts:4), and decideHoles cuts a hole whose inscribed diameter reaches D_auto, which is none below Kindergarten and 20 / 12 / 8 / 6 / 4 / 3.5 / 3 mm at ladder 0.25 / 0.375 / 0.5 / 0.625 / 0.75 / 0.875 / 1 (holePlan.ts:353-356, :436-470; scale.ts:135), traced holes needing 1.3x. Tests: holePlan.test.ts "'auto' cuts the holes the hand would bother with" at every level, cut.test.ts:141-157 'applies the hole rules' (24 mm hole cut at skill 0.8, none at Daycare), holes.test.ts 'pierce: a hole ring inside the outer'; gate G11 on HEAD: 'auto' designed and traced 36/36, 'Cut out' 47/48 (0f93b40).
- Note: Checked 18 Dec: Old evidence (canCutHoles false, cut.test.ts scissors auto -> 0 holes) is stale. Replaces CUT-077.

**CUT-076 · Smallest scissor hole follows skill** — *Partly met* (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)) · deduced

- Skilled scissor users cut interior holes; the smallest hole and the quality of the hole edge depend on skill (minimum feature radius about 12-15 mm at research skill 0 down to 1.5-3 mm at research skill 1, smaller still at God-like).
- Source: Deduced from U041 (18 Dec); realistic-cutting brief Holes; hand-precision research report (design notes, not in repo); work log 8 §2, §5: Scissors filled every hole under 12 mm at every skill; research gives the size limits.
- Check: Heart-with-hole and ornament subjects: holes cut at high skill, filled at low skill; sizes per level documented by ladder name.
- Evidence: Hole size follows skill and is tested: the auto-hole diameter is 20 / 12 / 8 / 6 / 4 / 3.5 / 3 mm from Kindergarten to God-like and none at Daycare (holePlan.ts:353-356; SHARED_CURVE scissorsDAutoMm scale.ts:287-295), the minimum radius runs 13.5 mm at research 0 to 2.25 mm at 1 and 1.69 mm at God-like (scale.ts:143), holes keep at least 60 % of their area at Daycare and 85 % from Weekend crafter (holes.test.ts), and G11 area checks pass. Missing: small hole edges are too regular: G11 facet-length variation on holes under 2 Rmin is 0.07-0.2 against at least 0.2 (51 of 359 such checks fail on HEAD, 52 of 1696 in G11), the accepted 'perfectly round holes' gap.
- Note: Checked 18 Dec: Sizes are documented per ladder value in scale.ts and the design notes; the ledger note's Auto sizes match the code.

**CUT-078 · Real scissor hole techniques** — *Met* (owner: none) · deduced

- Scissor holes show a real technique: a pierce with the tip inside the hole and a small entry nick or start mark, a child's access slit from the outer edge into the hole at low skill, or fold-and-snip for symmetric holes.
- Source: Deduced from U041 (18 Dec); realistic-cutting brief Holes: Real scissors cannot start inside paper without one of these.
- Check: Hole edges in the cutdebug harness show the entry mark or access slit appropriate to the level.
- Evidence: holes.ts builds the three techniques: pierce (loop from a hole corner with an entry tick and a closure mark, holes.ts:5-8, :367-389), slit (an access slit from the outer edge or an earlier hole) and fold (a mirrored half with a crease, across the whole piece for small children), chosen by level (holePlan.ts:346-349, :473-495: slit 0.9 at Daycare, pierce 0.97 at Master, God-like always a poke). Tests: holes.test.ts 'pierce', 'slit: the access slit runs from the outer ring to the hole', 'fold: a mirrored hole with a crease across the piece'; holePlan.test.ts 'technique shares by level' and 'techniques over 48 holes'; G11 on HEAD: pierce, slit and fold shares 8/8 each and creases for fold holes 72/72; marks show as entryTick, accessSlit and foldCrease events in the cutdebug harness (scissors.ts:422) (0f93b40).
- Note: Checked 18 Dec: Small-hole shape realism (too round) is tracked under CUT-076.

**CUT-079 · Resizing updates the edges** — *Met* · user

- Enlarging or shrinking a cut-out updates its edges, because edge effects depend on scale.
- Source: U026, 18 Dec.
- Check: Scaling a piece a lot re-computes its cut so defect sizes fit the new size.
- Evidence: `app/src/build/builder.ts:37-41` bucketScale (1/8 octave); `app/src/build/builder.ts:59-63` buildKey includes the scale bucket; test 'ignores placement but not scale buckets' (`builder.test.ts`).
- Note: Qualified by U027 (threshold).

**CUT-080 · Re-cut only above a threshold** — *Partly met* (owner: build order) · user

- Edges are only recalculated for scale changes above a threshold; small changes keep the edge as it is.
- Source: U027, 18 Dec.
- Check: Small resizes keep the outline identical; large ones re-cut. Designed values: 1.10x and 0.90x keep, 1.20x and 0.85x re-cut.
- Evidence: `app/src/build/builder.ts:37-41` 1/8-octave scale buckets. Missing: No hysteresis: a tiny change across a bucket boundary (about 9 %) re-cuts, and drags re-cut while moving. The ±13 % band with a stored cutScale is build order D5 (cut-scale-grain W2).
- Note: Qualifies U026; U026 still holds above the threshold.

**CUT-081 · Re-cut threshold of 13 per cent** — *Designed* (owner: build order) · deduced

- Resizing a piece within ±13 % of the scale its edges were cut at only magnifies the existing cut; crossing the threshold re-cuts it exactly once, never during a drag, and the new scale becomes the reference.
- Source: Deduced from U026 (18 Dec); U027 (18 Dec); contact design §5.3 re-cut threshold (D23); contact design open questions O28; contact design §11.3 G28; work log 7 §3 (build-order decisions resize rule); work log 7 §5 (contact design O28); contact design O28 (design notes, not in repo); `PAPER_MECHANICS.md` §1.5 item 1 (±12-15 %); build order D5 (design notes, not in repo): Serves U027 ('only for changes above a threshold').
- Check: Gate G28: 0 rebuilds within ±13 %, exactly 1 per crossing; a 60-step scale drag gives one re-cut per crossing (`scale.test.ts`).
- Evidence: contact design §5.3 re-cut threshold (D23), O28, gate G28 (design notes, not in repo); build order D5 (design notes, not in repo). Missing: Not built.
- Note: The 1/8-octave bucketScale stays a rasterisation-resolution matter only. Layer.cutScale stored with the layer. For glued pieces in Dry fit / Stuck down / For keeps: a resize inside the threshold is free (no replace, no peel marks); beyond it, it counts as a replacement (build order D5, build-order decisions 5 and 9).

**CUT-082 · Resizing inside the band is free** — *Planned* (owner: build order) · deduced

- Resizing a piece within ±13 % of the scale its edges were cut at is free: no re-cut, no replace event and no peel marks; the existing cut is simply magnified.
- Source: Deduced from U026 (18 Dec); U027 (18 Dec); build order: build_plan D5; build-order decision 5, 9; contact design O28: The user asked for re-calculation only above a threshold; the contact design set the band at ±13 %.
- Check: Scale ×1.10 in Stuck down: edges byte-identical, no history replace, no marks (M1 test: scale ×1.10 with cutScale unchanged → free).
- Evidence: build order D5 (design notes, not in repo); build-order decisions 5, 9 (design notes, not in repo). Missing: Not built; replace/peel classification depends on the mark roles.
- Note: Replaces: mark design: any scale change 'replaces'.

**CUT-083 · Crossing the band re-cuts once** — *Planned* (owner: build order) · deduced

- Crossing the ±13 % band re-cuts the edges once; in Stuck down and For keeps that re-cut counts as a replace and leaves peel marks.
- Source: Deduced from U016 (18 Dec); U026 (18 Dec); U027 (18 Dec); build order: build_plan D5: A new cut means a new print and cut, so in glued modes the old piece was peeled off.
- Check: One-shot 1.5× scale in Stuck down: one history entry, one re-cut, one replace event.
- Evidence: build order D5 (design notes, not in repo). Missing: Not built.

**CUT-084 · Scale-drag re-cut at release** — *Planned* (owner: build order) · deduced

- A scale drag that ends outside the ±13 % band re-cuts once at release, inside the same undo entry as the drag (no extra undo step); a drag that leaves the band and comes back before release re-cuts nothing.
- Source: Deduced from U027 (18 Dec); build order: build_plan D5 path 2; build order: review_changes C4: Avoids re-cutting on every drag step and keeps undo clean.
- Check: 60-step drag crossing +13 % (steps < 1.2 s apart): 1 history entry, 1 builder job after release, 1 replace; drag inside band: none.
- Evidence: build order D5 path 2, gesture-end hook (design notes, not in repo); build order review C4 (design notes, not in repo). Missing: Not built.

**CUT-085 · Missing cut scale set on first resize** — *Planned* (owner: build order) · deduced

- A piece with no recorded cut scale gets it set from its pre-edit scale on the first scaling edit, which never causes a re-cut.
- Source: Deduced from build order: build_plan D5: Older/new pieces need a reference scale for the threshold without a spurious re-cut.
- Check: Materialising an absent cutScale at the same value is classified free (M1 test).
- Evidence: build order D5 (design notes, not in repo). Missing: Not built.

**CUT-086 · Cut scale stored on the layer** — *Designed* (owner: build order) · deduced

- The scale a piece's edges were cut at is stored on the layer, so undo, redo, saved history, reopening and export reproduce exactly the same edges.
- Source: Deduced from contact design §5.3; contact design §9 D-4: Serves U027 and U015 (history must reproduce the card).
- Check: Determinism check D-4: same layer and cutScale give identical rings after undo/redo/reopen.
- Evidence: contact design §5.3, §9 D-4 (design notes, not in repo); grep: no cutScale field in `app/src`. Missing: Not built.

**CUT-087 · Lowest-skill shape stays consistent on rescale** — *Designed* (owner: build order) · user

- At the lowest skill, rescaling keeps the piece's overall shape consistent, with no massive changes.
- Source: U027, 18 Dec.
- Check: At the lowest skill, a re-cut after doubling keeps most of the outline (designed gate: at least 70% identity per doubling).
- Evidence: contact design §5.3 arcSeed, seeded ranks, gross band size^alpha (design notes, not in repo). Missing: Not built.
- Note: Today a re-cut at a new scale bucket re-runs the RNG-order generators, so low-skill shapes can change a lot.

**CUT-088 · Most edge features survive a doubling** — *Designed* (owner: build order) · deduced

- At least 70 % of edge features keep their identity (position along the outline) per doubling or halving of piece size, so even a Daycare-level piece keeps its overall shape when resized.
- Source: Deduced from U027 (18 Dec); `PAPER_MECHANICS.md` §1.5 gates; insights_contact C4 (research notes, not in repo): U027 asks for consistency so the overall shape does not change massively when a lowest-skill cut-out is resized.
- Check: Feature-matching test across a doubling: ≥70 % matched features at every skill level.
- Evidence: contact design §5.3 seeded ranks (design notes, not in repo); insights_contact C4 gate >= 70 % feature identity per doubling (research notes, not in repo). Missing: Not built or gated.

**CUT-089 · Big mistakes scale less than the piece** — *Designed* (owner: build order) · user

- Big clumsy mistakes grow or shrink somewhat with scaling, but less than the piece.
- Source: U028, 18 Dec.
- Check: A gross mistake's size follows the piece size to a power below 1 (designed: size^0.6, within 15%).
- Evidence: contact design §5.3 gross band (alpha 0.6) (design notes, not in repo). Missing: Not built.

**CUT-090 · Gross amplitude scales as size^0.6** — *Designed* (owner: build order) · deduced

- When a piece is resized, the gross-deviation amplitude scales as (size / 100 mm)^0.6, i.e. ×1.52 per doubling, within ±15 %.
- Source: Deduced from U028 (18 Dec); `PAPER_MECHANICS.md` §1.1, §1.5 item 1, §12 change 2; insights_contact C4 (research notes, not in repo); hand-precision verify report (research notes, not in repo); build order: build_plan D15 C4; build order: integration context req 4; work log 7 §5 (hand-precision research, contact design): U028: 'the big clumsy mistakes should shrink a bit or grow with scaling'. Steering-law research supports growth slower than the piece (alpha 0.6).
- Check: Harness: same seed and skill cut at 50, 100 and 200 mm; gross amplitude ratio per doubling 1.52 ±15 %.
- Evidence: contact design §5.3 gross band (alpha 0.6) (design notes, not in repo); build order D15 C4 -> cut-scale-grain `cut/scale.ts` W2 (design notes, not in repo). Missing: Not built.
- Note: alpha = 0.6 is [E] (plausible 0.35-0.8); PAPER_MECHANICS §13 Q7 proposes a real test.

**CUT-091 · Rescaling adds or removes mistakes** — *Designed* (owner: build order) · user

- Scaling up or down can add or remove some mistakes.
- Source: U028, 18 Dec.
- Check: Enlarging adds a few mistakes and shrinking drops some, roughly in proportion to edge length.
- Evidence: contact design §5.3 event count (beta 0.4) with seeded ranks (design notes, not in repo). Missing: Not built.

**CUT-092 · Gross mistake count scales as size^0.4** — *Designed* (owner: build order) · deduced

- The number of visible gross events per piece (slits, overcuts, bites, restarts) scales as size^0.4 (×1.32 per doubling); each event keeps a seeded rank, so enlarging adds new events and shrinking removes the lowest-ranked ones while the others stay where they were.
- Source: Deduced from U028 (18 Dec); `PAPER_MECHANICS.md` §1.5 item 2; insights_contact C4 (research notes, not in repo); contact design §5.3 gross vs fine bands; contact design §11.3 G26; work log 7 §3 (contact REFINEMENT 2); work log 7 §5 (hand-precision): U028: 'scaling up or down can add or remove some as well'. Keeping ranks keeps the overall shape stable (U027).
- Check: Harness: count events at 50/100/200 mm over 10 seeds (×1.32 ±15 % per doubling); events present at the smaller size are still present, in place, at the larger size.
- Evidence: contact design §5.3 gross vs fine bands, gate G26 (design notes, not in repo). Missing: Not built.
- Note: Crossover between gross and fine bands about one tool stroke (15 mm). Exponents from the hand-precision research (α 0.6, β 0.4). Replaces: The developer's first reading that gross mistakes scale fully WITH the piece (contact design context REFINEMENT, replaced by REFINEMENT 2).

**CUT-093 · Fine band keeps its size in mm** — *Partly met* (owner: build order) · deduced

- The fine edge band (below about 3 mm) keeps its size in mm when a piece is resized: its spectrum changes by no more than ±10 %.
- Source: Deduced from U026 (18 Dec); `PAPER_MECHANICS.md` §1.2, §1.5 gates; insights_contact C4 (research notes, not in repo): Fibres, teeth and char are properties of the paper; an enlarged cut-out is a different piece cut from the same paper.
- Check: Spectrum of the 0.05-3 mm band at 50 mm vs 200 mm piece size within ±10 %.
- Evidence: `app/src/build/builder.ts:531` image pieces cut at canvas px per mm (fine band stays in mm). Missing: Shapes and lettering scale edge features with buildScale (`app/src/build/shapes.ts:621`, `app/src/fonts/lettering.ts:30`); no spectrum gate (cut-scale-grain W2).

**CUT-094 · Fine features seeded per arc length** — *Designed* (owner: build order) · deduced

- Fine edge features (fibre fringe, chatter, notches, tear roughness, char, pinking teeth) are seeded per arc-length cell in mm, so a re-cut keeps them in place and a scale drag shows no boiling.
- Source: Deduced from contact design §5.3 fine features; contact design brief cut-scale-grain: Serves U026/U027 (stable edges when resizing).
- Check: A 5 % resize changes at most a small fraction of fine features; visual check: no boiling during a scale drag.
- Evidence: contact design §5.3 fine features seeded per arc-length cell (arcSeed) (design notes, not in repo). Missing: Not built; today fine features are RNG-order seeded.

**CUT-095 · Enlarging past build cap only magnifies** — *Met* · deduced

- Photo pieces enlarged beyond the image build cap keep magnifying their edge raster (edge features then exceed physical size); generating edges separately from the photo raster is deferred.
- Source: Deduced from contact design §5.3 capped enlargements; contact design open questions O21; build order: build_plan D13 (contact O21): Known limit of U026 accepted for now.
- Check: Documented limitation; revisit when the edge raster is split from the photo raster.
- Evidence: `app/src/build/builder.ts:43-47` buildScaleFor capped by imageBuildScaleCap; `app/src/build/imageSources.ts:12-15` imageBuildScaleCap.
- Note: Gap against U026 for very large enlargements (above 3200 px builds). Deferred. Separate edge generation is deferred (contact O21; build order D13, L8).

**CUT-096 · Rotation does not change edges** — *Met* · user

- Rotating a cut-out does not change its edges.
- Source: U029, 18 Dec.
- Check: Rotating by any angle leaves the outline identical in piece space, with no re-cut.
- Evidence: `app/src/build/builder.ts:59-63` buildKey excludes the transform (rotation); test 'ignores placement but not scale buckets' (`builder.test.ts`: rotation keeps the key).

**CUT-097 · Rotation or mirror never re-cuts** — *Met* · deduced

- Rotating or mirroring a piece never counts as a resize and never re-cuts it; only room-dependent shading (which wall side catches the light, cast shadows, gloss) changes with rotation.
- Source: Deduced from U020 (18 Dec); U029 (18 Dec); contact design §5.4 (D25); contact design §11.3 G28; work log 7 §2, §5; build order: build_plan D5, D13 (contact O27); realistic-cutting brief rules: Serves U029.
- Check: Gate G28: 0 rebuilds for rotation and mirror drags.
- Evidence: `app/src/build/builder.ts:59-63` buildKey excludes the transform (rotation, flipX); test 'ignores placement but not scale buckets' (`builder.test.ts`); `app/src/render/Renderer.ts:1615-1618` render grain turns with the layer.
- Note: Also recorded as: "Cuts are computed in piece space so rotating a piece never changes them; only the sheet's grain direction may orient anything." Wall-side lighting rules from contact design §5.4 are part of the edges role (W4).

**CUT-098 · Edge noise anchored in piece millimetres** — *Met* · deduced

- All edge noise and fibre placement are anchored in piece-local paper mm and hashed by the piece seed, so rotating or mirroring a piece rotates its edge and grain with it and never re-rolls them.
- Source: Deduced from U029 (18 Dec); insights_contact C6 (research notes, not in repo); contact design ADDED REQUIREMENT 4 (design notes, not in repo); build order D15 gate V20 (design notes, not in repo): U029: rotating a cut-out must not change its edges; this is the implementation rule that guarantees it.
- Check: Rotation sweep (V20): edges identical after any rotation; transform not in the build key.
- Evidence: `app/src/render/shaders/piece.ts:181` noise in piece-local mm (v_tex \* mmPerTex + u_seedOff); `app/src/render/Renderer.ts:1609` u_seedOff hashed from piece seed and key; `app/src/build/builder.ts:59-63` no rebuild on rotation or mirror.
- Note: The render grain is hashed from the layer id (`Renderer.ts:1615-1618`) while the cut grain comes from the paper seed (`cut/index.ts:80-81`); one grain per piece is build order D15 C6 (cut-scale-grain W2).

**CUT-099 · Mirroring mirrors the existing cut** — *Partly met* (owner: build order) · deduced

- Mirroring a piece mirrors its existing cut without re-cutting; the grain angle maps to −θ in the piece frame, and the white tear lip, print side and glued face stay on the front.
- Source: Deduced from contact design §5.4 (D25); contact design open questions O27; contact design §11.3 G30; work log 7 §3 (contact ADDED REQUIREMENT 4): Serves U029 (transforms must not change the edges).
- Check: Gate G30: identical mirrored rings; lip and print on the front face.
- Evidence: `app/src/build/builder.ts:59-63` mirror (flipX) does not re-cut. Missing: Grain angle mapped to -theta, tear lip / print side / glued face kept on the front, gate G30 (contact design §5.4, O27; build order D13).

**CUT-100 · No edge shimmer when rotating** — *Designed* (owner: build order) · deduced

- Rotating a torn piece slowly does not make its fine edge features shimmer: rotated 0-90° in 1° steps at fit zoom and 100 % and de-rotated, the per-pixel edge difference averages ≤ 4/255 with no frame-to-frame flicker > 8/255 in the edge band.
- Source: Deduced from contact design §5.4 Shimmer; contact design §11.3 G23; work log 7 §3 (contact ADDED REQUIREMENT 4): Serves U029 ('rotating a cutout shouldn't change the edges').
- Check: Gate G23 on V20.
- Evidence: contact design §5.4 shimmer, gate G23 (design notes, not in repo); build order edges S3 W4, gate V20 (design notes, not in repo). Missing: Not built or measured.

**CUT-101 · Copies are not exact** — *Met* · user

- Copying a piece does not produce an exact copy.
- Source: U019, 18 Dec.
- Check: A duplicated piece's cut outline differs from the original.
- Evidence: `app/src/ui/panels/layerOps.ts:32-43` cloneLayer draws a new cut seed; `app/src/ui/viewport/shortcuts.ts:266-281` paste uses cloneLayer.

**CUT-102 · Copies share defect kinds, not places** — *Met* · user

- A copy has the same kinds of skill-dependent defects as the original, but placed differently.
- Source: U019, 18 Dec. The user wrote 'Three cutout': the cut-out.
- Check: Original and copy show the same defect types and rates at the same skill, at different positions along the outline.
- Evidence: `app/src/ui/panels/layerOps.ts:32-43` new cut seed, same tool and skill.
- Note: cloneLayer also re-rolls layer.seed, so a copied snowflake or ransom word changes its design; CUT-104 fixes that.

**CUT-103 · Cuts deterministic per seed** — *Met* · deduced

- Cuts are deterministic: the same seed gives the same cut, while different pieces and copies get the same kinds of defects in different places.
- Source: Deduced from U019 (18 Dec); realistic-cutting brief rules: Reproducible files and the user's imperfect-copies rule.
- Check: Same seed twice: identical rings; two copies: different defect positions, same defect statistics.
- Evidence: test 'is deterministic per seed and changes with the seed' (`cut.test.ts`); `app/src/cut/index.ts:39-41` cutSeed = hashSeed(src.seed, cut.seed, tool, key).

**CUT-104 · Duplicate and Paste make imperfect copies** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Duplicate and Paste make an imperfect copy: the same design (shape, snowflake, ransom faces, letter colours), from the same sheet (dye lot, grain axis with a small wobble), but with new defect and placement seeds (cut wobble, overcuts, torn and deckle edges, letter jitter, freehand warp, glue pattern, lift and curl, tape ends, paper texture spot, handling marks, print misregistration, crooked placement).
- Source: Deduced from U019 (18 Dec); UI motion design §2.1-§2.2; `references/24-paper-motion-and-ui/NOTES.md` §7 (imperfect copies); insights_motion U9 (research notes, not in repo): 'Copying an item shouldn't produce an exact copy.' The old copy re-rolled the design too.
- Check: G-C1: copy keeps all design derivations, changes all defect derivations, keeps the sheet.
- Evidence: UI motion design §2.1-§2.2 (design notes, not in repo); today: `app/src/ui/panels/layerOps.ts:32-43` cloneLayer re-rolls layer.seed (changes the design). Missing: Same design, same sheet, new defect and placement seeds.
- Note: Replaces: old cloneLayer re-rolled layer.seed (changed the design).

**CUT-105 · Copy defect statistics match the original** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Copies made at the same skill have the same type and size of defects in different places: outline deviation statistics within ±15 % of the original's and positions uncorrelated (r < 0.3), at Daycare, Weekend crafter and God-like.
- Source: Deduced from U019 (18 Dec); UI motion design §2.3, gate G-C2: Testable form of 'same type of defects skill-level dependent but differently placed'.
- Check: G-C2.
- Evidence: UI motion design §2.3, gate G-C2 (design notes, not in repo). Missing: Copy statistics gate.

**CUT-106 · Copies placed slightly crooked, no drift** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A copy is placed slightly crooked by the Placing skill (about ±6.4° at Daycare, ±1.3° at Weekend crafter, ±0.2° at God-like), and chained copies never drift: 200 chained pastes at Daycare stay within one wobble of the original angle.
- Source: Deduced from U019 (18 Dec); UI motion design §2.3, gate G-C5: Hand-placed copies, without accumulating error.
- Check: G-C5.
- Evidence: UI motion design §2.3, gate G-C5 (design notes, not in repo); today: `app/src/ui/panels/layerOps.ts:32-43` fixed 4 mm offset, no crooked placement. Missing: Crooked placement by Placing skill without drift.

**CUT-107 · Low-skill copies sometimes grain-turned** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- At low Cutting skill a copy is sometimes cut with the template turned 90° on the sheet (grain quarter-turn): 35 % at Daycare, never from Master paper artist.
- Source: Deduced from U019 (18 Dec); U020 (18 Dec); UI motion design §2.3, O6: Realistic careless copying changes grain direction.
- Check: Copy statistics at Daycare.
- Evidence: UI motion design §2.3, O6 (design notes, not in repo). Missing: Grain quarter-turn on low-skill copies.

**CUT-108 · Copied AI cut-outs re-cut by hand** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A copied AI-cut photo keeps its picture, mask and print, but its mask-following cut is redrawn with the same skill-dependent deviation in different places, and its paper spot, handling marks and misregistration change.
- Source: Deduced from U001 (17 Dec); U019 (18 Dec); UI motion design §2.5: Imperfect copies apply to AI cut-outs too.
- Check: Copy of an AI cut-out: same subject, different edge wander.
- Evidence: UI motion design §2.5 (design notes, not in repo). Missing: Hand re-cut of copied AI cut-outs.

**CUT-109 · Explicit exact-copy commands** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- An explicit 'Exact copy' (Ctrl+Shift+D) and 'Paste exact copy' (Ctrl+Shift+V), plus Shift-click on the Layers panel Duplicate button, make a pixel-identical twin; it is available at every skill.
- Source: Deduced from U019 (18 Dec); UI motion design §2.7, gate G-C3: Sometimes a perfect clone is needed (symmetric border, test print).
- Check: G-C3: exact copy pixel-identical in a harness render.
- Evidence: UI motion design §2.7, gate G-C3 (design notes, not in repo); grep: no exact-copy command in `app/src`. Missing: Exact copy / Paste exact copy commands.

**CUT-110 · Copy commands explain themselves** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Copy commands explain themselves: Duplicate's hint says it is a hand-made copy with its own small differences; undo labels read 'Duplicate', 'Exact copy', 'Paste', 'Paste exact copy'; the status says e.g. 'Duplicated 3 pieces, each cut again by hand'.
- Source: Deduced from U019 (18 Dec); UI motion design §2.7: The user should understand why copies differ.
- Check: Menu hints, undo labels and status text.
- Evidence: UI motion design §2.7 (design notes, not in repo); today: `app/src/ui/panels/layerOps.ts:46-65` undo label 'Duplicate' only. Missing: Hints, undo labels and status text.

**CUT-111 · Cut then first paste is a move** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Cut then the first Paste is a move: the piece keeps its id, exact seeds, marks and wear; later pastes are imperfect copies.
- Source: Deduced from UI motion design §2.1, O4, §2.9: Cut-and-paste moves the same physical piece.
- Check: Cut/paste keeps id and marks.
- Evidence: UI motion design §2.1, O4, §2.9 (design notes, not in repo); today: `app/src/ui/viewport/shortcuts.ts:237-243` cut deletes; :265-280 paste clones. Missing: Cut + first paste as a move.

**CUT-112 · Copies start without wear** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A copy (even an exact copy) does not inherit wear or damage: it starts clean as a fresh cut-out; in For keeps, undoing a duplicate is a take-off, never an erase.
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); UI motion design §2.9: Marks belong to the physical piece's history, keyed by id.
- Check: Copy a damaged piece: copy shows no marks.
- Evidence: UI motion design §2.9 (design notes, not in repo). Missing: Copies start without wear; take-off on undo in For keeps.

**CUT-113 · Edges reflect paper thickness** — *Met* · user

- Cut edges take the paper's thickness into account.
- Source: U020, 18 Dec.
- Check: Thick card shows a visible edge wall and different cut behaviour from thin paper.
- Evidence: `app/src/render/shaders/paper.ts:418` bevel width from u_thick; `app/src/render/shaders/paper.ts:507-513` fold width from u_thick; `app/src/render/shaders/paper.ts:419-447` torn height step from u_thick; `app/src/render/Renderer.ts:930` u_thick per paper (`app/src/model/papers.ts` thicknessMm).
- Note: The lit core wall t x tan(phi) (CUT-115) is the designed refinement.

**CUT-114 · Edges reflect paper properties** — *Partly met* (owner: build order) · user

- Cut edges take the paper type's other properties into account.
- Source: U020, 18 Dec.
- Check: The same cut on different paper types gives different edges (fibres, coating, tearing).
- Evidence: `app/src/cut/torn.ts:45, :232-233` tear fibre and core width from the paper table; `app/src/model/papers.ts` dyedThrough / coreColor per paper; `app/src/render/Renderer.ts:912, :928` u_coreC; `app/src/render/shaders/paper.ts:487` burned curl uses u_stiff. Missing: Per-paper grain ratio (C1, model-mixer W1 PAPER_CONTACT), fibre-dependent edges for the non-torn tools, per-paper burned look (CUT-148).

**CUT-115 · Lit core wall width at cuts** — *Designed* (owner: build order) · deduced

- A cut edge shows a lit core wall whose visible width is thickness × tan(cut angle) (scissors about 28° falling to 10°, knife 12° to 4°, laser 2°), clamped to 0.02-0.15 mm: ≤ 0.10 mm on 80-120 gsm paper and ≤ 0.15 mm on card, covering 30-70 % of the perimeter by Cutting skill.
- Source: Deduced from contact design §5.1 #2 white core; contact design §11.3 G13: Serves U014 ('the edges still don't look quite right') and U020 (thickness and properties differ).
- Check: Gate G13 on V1/V7 under GATE_RIGS, against 02 stacked coloured paper corners and 01 printed hearts white core.
- Evidence: contact design §5.1 #2 white core, gate G13 (design notes, not in repo); build order edges S3 W4 (design notes, not in repo). Missing: Not built.

**CUT-116 · Exposed core drawn as sub-pixel wall** — *Planned* (owner: build order) · deduced

- The exposed core at scissors and knife cuts is rendered as a lit sub-pixel wall of width thickness × tan(view angle) + bevel (knife 0.01-0.03 mm, scissors 0.03 + 0.12 × crush, laser 0.02 mm), shown by pixel coverage, never as a white band painted into the albedo and never as an ink or coating skin band.
- Source: Deduced from `RENDER_REALISM.md` §1 item 4, §3.6, §5 R-08; insights_render R-08 (research notes, not in repo); build order D15: R-08 to edges S3 W4 (design notes, not in repo): From above a cut wall projects to at most 0.36 × thickness (36 µm on printer paper); today the core is lit like albedo and glows on the shadow side (+31 L\*).
- Check: RG4: lit-side 1-px lip 1.1-1.3× open paper; shadow side never brighter than the face.
- Evidence: build order D15 R-08 -> edges S3 W4 (design notes, not in repo); insights_render R-08 (research notes, not in repo); today: `app/src/render/shaders/paper.ts:515-525` core band mixed into albedo. Missing: Sub-pixel lit wall by coverage instead of an albedo band.
- Note: Dyed sheets get a dim, desaturated lit-side lip; cardboard/greyboard get a ply-coloured core (corePly); edge glow 1.2× along the grain. Dyed-wall look still needs a ground-truth check (RENDER_REALISM Q3). Replaces: `RENDERING.md` §4.1 core-rim band mixed into albedo.

**CUT-117 · Brightness limits on cut walls** — *Designed* (owner: build order) · deduced

- The lit side of a cut wall is at most +8 L\* (45° key and softbox) or +13 L\* (rake) brighter than the face with no colour channel ≥ 0.98 before tone mapping, and the far side is never brighter than the adjacent shadow.
- Source: Deduced from contact design §11.3 G13; contact design §13 (prototype C/D): Quality bar for U014 edges: the white-core rim must not glow.
- Check: Gate G13 rig measurements.
- Evidence: contact design §11.3 G13, §13 prototypes C/D (design notes, not in repo); build order edges S3 W4 (design notes, not in repo). Missing: Not built or measured.

**CUT-118 · Dyed-through papers show own hue at walls** — *Partly met* (owner: build order) · deduced

- Dyed-through papers (construction, kraft, tissue, tinted cardstock, parchment, watercolour, cardboard) show their own hue at the cut wall (×1.05-1.1), while printed image pieces and stock papers show the stock's base colour.
- Source: Deduced from contact design §5.1 core colour (CR-10); contact design §11.3 G13; work log 1 §3 (dyedThrough); work log 5 §5 (printed cardstock white edge): Serves U014 and U020 (edge appearance depends on paper properties).
- Check: Gate G13 dyed-core hue on construction vs 03 dyed-through construction tears photo.
- Evidence: `app/src/model/papers.ts` coreColor per paper (construction core = base colour); `app/src/render/Renderer.ts:912, :928` u_coreC. Missing: Lit x1.05-1.1 factor; printed image pieces showing the stock base colour per piece kind (contact design §5.1 CR-10; edges S3 W4).

**CUT-119 · Dyed-through edges lighter, same hue** — *Partly met* (owner: build order) · deduced

- Dyed-through papers (construction paper, kraft, dyed card) show no white core at torn or cut edges: the edge is the same hue, lighter and less saturated (about ×1.15 lightness, ×0.7 saturation), most visible on dark colours.
- Source: Deduced from `references/03-torn-edges/NOTES.md` §1.3, §2; `references/01-scissors-cuts/NOTES.md` §1a; `RENDERING.md` §4.1 (core visibility by paper): Observed on ground-truth photos of construction paper and flax deckle (pink, not white, rim).
- Check: Render dyed-through paper tears and cuts: no white band; rim lighter tint of the sheet colour.
- Evidence: `app/src/model/papers.ts` coreColor per paper (dyed papers use their own hue). Missing: Lighter (x1.15) and less saturated (x0.7) edge not applied.
- Note: Conflicts with CUT-118 (x1.05-1.1); see wrongly stated.

**CUT-120 · Skill-dependent cut bevel** — *Designed* (owner: build order) · deduced

- Cut edges have a skill-dependent bevel 0.015-0.15 mm wide (knife ×0.4): the away side is ≤ 3 L\* darker and the lip ≤ +8 L\* and ≤ 0.15 mm wide.
- Source: Deduced from contact design §5.1 #6 bevel; contact design §11.3 G14: Serves U014 edges.
- Check: Gate G14 on red cardstock under the rake light.
- Evidence: contact design §5.1 #6 bevel, gate G14 (design notes, not in repo); build order edges S3 W4 (design notes, not in repo); today: `app/src/render/shaders/paper.ts:418` bevel width from thickness only, not skill. Missing: Not built.

**CUT-121 · Edge glow chroma limits** — *Designed* (owner: build order) · deduced

- Edge glow chroma never exceeds the face chroma, and no isolated edge pixel is more than 10 L\* off its neighbours.
- Source: Deduced from contact design §5.1 #10; contact design §11.3 G18: Quality bar for U014; the critique found saturated fringes and aliasing.
- Check: Gate G18 on all variants at scale 1.
- Evidence: contact design §5.1 #10, gate G18 (design notes, not in repo); build order edges S3 W4 (design notes, not in repo). Missing: Not built or measured.

**CUT-122 · Scissors roll-over on thick stock** — *Planned* (owner: build order) · deduced

- On stock 0.25 mm and thicker, a scissors edge shows a roll-over of about 0.4 × thickness on one face and a slightly raised fracture rim on the other, constant along a stroke and flipping with stroke direction; the offcut carries the mirror image. On 0.1 mm paper (about 40 µm) it is omitted.
- Source: Deduced from `PAPER_MECHANICS.md` §4.1, §4.3 item 4, §12 change 15; insights_contact C8 (research notes, not in repo); build order D15: C8 (design notes, not in repo): Measured shearing of board (Mitsomwang & Nagasawa 2014); part of a realistic, non-CG scissors edge (U041).
- Check: Render cardstock cut with reversing strokes: roll-over on one face per stroke, flipping at reversals; offcut mirrored.
- Evidence: build order D15 C8 -> cut-scale-grain W2 (design notes, not in repo); insights_contact C8 (research notes, not in repo). Missing: Roll-over and fracture rim on thick stock.

**CUT-123 · Dull scissors add whiskers** — *Partly met* (owner: build order: W2 csg (Materials blade sharpness, D25) and W4 edges (edge fuzz, D26)) · deduced

- Dull or loose scissors (low material/kit quality) add sparse single-fibre whiskers of 0.2-0.4 mm and a wider crush band.
- Source: Deduced from U049 (18 Dec); `PAPER_MECHANICS.md` §4.3 item 4; insights_contact C8 (research notes, not in repo); standing-rules note skill-ladder-no-gating (blade sharpness follows skill): U049: skill sets the quality of the kit, including blade sharpness; research gives the dull-blade signature.
- Check: Harness: low Materials channel shows whiskers 0.2-0.4 mm; high shows none.
- Evidence: Blade sharpness follows skill: bladeSharpnessFor gives 0.15 at Daycare, 0.95 at Master and 1 at God-like (scale.ts:260-261, passed as ctx.bladeSharpness at cut/index.ts:150; scale.test.ts 'blade sharpness follows the level'), and a dull blade adds chewed notches, torn-ahead stretches and folded-over lips on soft papers and a wider lateral error (snips.ts:183, :209, :225-226). Missing: no single-fibre whiskers of 0.2-0.4 mm exist in the cut geometry or the shader, and the crush band is set by skill, not blade sharpness (paper.ts:515-526), so a low Materials value shows neither whiskers nor a wider crush band.
- Note: Checked 18 Dec: The Materials override of ctx.bladeSharpness is csg W2 (D25); whiskers up to about 1 mm are [E].

**CUT-124 · Grain: easier to cut along it** — *Partly met* (owner: build order) · user

- Paper with a grain, such as wrapping paper, cuts much more easily along the grain than across it.
- Source: U020, 18 Dec.
- Check: On wrapping paper, cuts and tears along the grain are smoother than across it.
- Evidence: `app/src/cut/torn.ts:165` grainFactor on tear wander; `app/src/cut/folded.ts:281, :501` grainFactor; `app/src/cut/context.ts:35-39` grainFactor (across x1.15). Missing: Scissors and knife ignore the grain, so wrapping paper is not easier to cut along it (contact design §5.2 GRAIN_EFFECTS; cut-scale-grain W2).
- Note: Replaces: CUT-128 (Research: only tearing depends on grain).

**CUT-125 · Cross-grain wander at least 1.5x** — *Partly met* (owner: build order) · deduced

- Edge wander across the grain is ≥ 1.5x the wander along the grain for wrapping paper and newsprint at equal skill, 1.1-1.5x for printer paper and 1.0 for foil, for both tearing and scissors.
- Source: Deduced from contact design §11.3 G24; contact design brief cut-scale-grain; work log 7 §3 (contact design ADDED REQUIREMENT 2): Measurable gate for U020.
- Check: Gate G24 on V22 against 03, 08 and 14 grain reference photos.
- Evidence: `app/src/cut/torn.ts:50` along = 0.4 for newspaper, 0.55 for every other paper. Missing: Per-paper ratios (foil 1.0, printer 1.1-1.5), scissors response and gate G24 (cut-scale-grain W2).
- Note: Replaces: CUT-128 (Research: only tearing depends on grain).

**CUT-126 · Every cut tool responds to grain** — *Partly met* (owner: build order) · deduced

- Every cut tool responds to the angle between the edge and the grain: scissors drift and chatter, knife fibre pull-out, tear wander and lip width, burn char spreading along the grain, fold cracking across the grain, pinking and deckle tooth irregularity; the laser shows only a heat fringe at 0.2x the anisotropy.
- Source: Deduced from contact design §5.2 GRAIN_EFFECTS; contact design context ADDED REQUIREMENT 2: Serves U020.
- Check: `grain.test.ts` per tool; gate G24.
- Evidence: `app/src/cut/torn.ts:165` and `app/src/cut/folded.ts:281, :501` respond to the grain. Missing: Scissors drift, knife pull-out, burned char spread, pinking/deckle irregularity and laser heat fringe have no grain response (contact design §5.2 GRAIN_EFFECTS; cut-scale-grain W2).
- Note: The laser part (heat fringe at 0.2x anisotropy) is replaced by CUT-168 (laser kerf and heat band isotropic).

**CUT-127 · Skill never removes the grain effect** — *Partly met* (owner: build order) · deduced

- Skill scales a tool's own error but never removes the grain effect: a top-level maker still tears straighter along the grain than across it.
- Source: Deduced from contact design §5.2; contact design open questions O6: Serves U020 together with U044/U048 (near-perfect top levels stay recognisably paper).
- Check: At ladder 0.75 and 1, the across/along wander ratio on wrapping paper stays > 1.
- Evidence: `app/src/cut/torn.ts:165-170` grainFactor multiplies wander independent of skill. Missing: No test; tools without a grain effect (CUT-126) cannot show it.
- Note: At God-like the tear's grain deflection is multiplied by beyondPhysicsScale (0.75) but not removed.

**CUT-129 · Torn edges show a white fibre core** — *Met* · deduced

- Torn edges show a white fibre core band.
- Source: Deduced from work log 2 §5; work log 3 §3 (EDGES shader): Signature of torn paper in the reference photos.
- Check: Edges scene: torn pieces show a light fibrous rim.
- Evidence: `app/src/render/shaders/paper.ts:419-447` torn core band; `app/src/cut/torn.ts:232` coreWidthMm; test 'adds tool specific details' (`cut.test.ts`, torn coreWidthMm > 0).

**CUT-130 · Torn white band on one face per pull** — *Planned* (owner: build order) · deduced

- On surface-coloured, printed or coated paper the torn white fibrous band shows on one face only, chosen per pull and switching only at pull boundaries (≥80 % of each pull's length on one face); the matching piece or offcut shows a thin dark edge instead.
- Source: Deduced from `references/03-torn-edges/NOTES.md` §1.1, §1.9; `PAPER_MECHANICS.md` §12 change 7; insights_contact C7 (research notes, not in repo); `RENDER_REALISM.md` §6 RG13b: Tears are bevelled through the sheet; real photos show the band on one piece, flipping along the tear. Today the lip is noise-driven on every edge.
- Check: RG13b: band on one face only, 0-4 mm, on the named ground-truth photos; harness per-pull side test.
- Evidence: build order D15 C7 -> cut-scale-grain W2, edges shading W4 (design notes, not in repo); insights_contact C7: lip today noise-driven on every edge (research notes, not in repo). Missing: One-sided lip per pull; dark edge on the matching piece.
- Note: Which face gets the lip has no source: photograph tears toward and away from the camera first (PAPER_MECHANICS §13 Q1).

**CUT-131 · White band width follows convexity** — *Planned* (owner: build order) · deduced

- The torn white band's width follows the outline: widest on convex tongues, near zero in notches (correlation with convex curvature r ≥ 0.3).
- Source: Deduced from `references/03-torn-edges/NOTES.md` §1.1, §1.9 (0-4 mm on black card); `PAPER_MECHANICS.md` §12 change 7: Observed on ground-truth photos; added by the research reviewer.
- Check: Correlation of band width with convex curvature on harness tears ≥0.3.
- Evidence: build order D15 C7 -> cut-scale-grain W2, edges W4 (design notes, not in repo). Missing: Band width following convexity.
- Note: r ≥ 0.3 is [E]. The convexity rule comes from PAPER_MECHANICS change 7 and is not named in the D15 row; make sure the role picks it up.

**CUT-132 · White band width per paper** — *Partly met* (owner: build order) · deduced

- Torn white-band width per paper: copy paper 0.3-1.5 mm, coated magazine 0.5-2 mm and brilliant white, cardstock 1-3 mm with visible ply steps, uncoated newsprint 0.5-2 mm grey-white and translucent (back print faintly visible), RC photo paper 0.2-1 mm and clean.
- Source: Deduced from `references/03-torn-edges/NOTES.md` §1.1, §1.5, §1.6, §1.9: Calibration facts from real photos; the generator must honour them for each paper type.
- Check: Measure band width on harness tears per paper against the 03 ground-truth photos.
- Evidence: `app/src/cut/torn.ts:232` coreWidthMm = paper.tearCoreMm x lerp(1.35, 0.8, skill); `app/src/model/papers.ts` tearCoreMm per paper. Missing: Cardstock ply steps and the translucent grey-white newsprint band; no role names them (closest: C7, edges W4).
- Note: Estimates from photos; tune on ground truth.

**CUT-133 · Torn core is always matte** — *Planned* (owner: build order: W4 edges) · deduced

- The torn core band is always matte, even on glossy stock: it never carries the surface's specular highlight.
- Source: Deduced from `references/03-torn-edges/NOTES.md` §1.9 (light behaviour); `RENDERING.md` §4.2 (gloss \*= 1 − band): Observed across the torn-edge reference set.
- Check: Under a glinting light, the torn band of glossy-photo paper shows no specular.
- Evidence: `references/research/RENDERING.md:407` research sketch: gloss \*= 1 - band; `app/src/render/shaders/piece.ts:543-545` gloss has no core-band term. Missing: The torn core band keeps the surface gloss on glossy stock.
- Note: Assigned 18 Dec to the W4 edges role of the build order (lead).

**CUT-134 · Damage band inside torn edges** — *Planned* (owner: build order) · deduced

- Inside torn edges a faint lightening and desaturation (damage) band appears, about 0.6 × the paper's length-weighted fibre length wide (copy about 0.5 mm, kraft 1.2-1.8 mm), 1.7-2.5× wider along the grain, narrow on coated papers and wide on tissue.
- Source: Deduced from `PAPER_MECHANICS.md` §12 change 14; insights_contact C7 (research notes, not in repo); `references/03-torn-edges/NOTES.md` §1.1 (fracture process zone): Fracture process zone in paper (Niskanen 2001, Coffin 2013); torn areas look thinned and lighter.
- Check: Photo calibration only (strength uncalibrated in the literature).
- Evidence: build order D15 C7 -> cut-scale-grain W2, edges W4 (design notes, not in repo); insights_contact C7 damage band (research notes, not in repo). Missing: Damage band.
- Note: Strength is uncalibrated; keep it faint.

**CUT-135 · Fringe length from paper fibres** — *Partly met* (owner: build order) · deduced

- Torn fibre-fringe length is 0.5-0.9 × the paper's fibre length, read from the paper table (not a fixed constant), and longer and denser across the grain on newsprint and wrapping paper.
- Source: Deduced from insights_contact C7 (research notes, not in repo); insights_marks M8 (research notes, not in repo); `references/03-torn-edges/NOTES.md` §1.1 (0.2-1 mm wood pulp, 1-3 mm rag, 2-8 mm kozo): Fringe is a paper property (Tanaka 2001, Menezes-Sobrinho 2005).
- Check: Fringe length per paper matches table; across/along fringe ratio >1 on newsprint and wrapping.
- Evidence: `app/src/cut/torn.ts:45, :233` fiberMm = paper.tearFiberMm (from the paper table). Missing: The 0.5-0.9 x fibre-length rule and a longer, denser fringe across the grain on newsprint and wrapping paper (C7 cut-scale-grain W2; M8 in M3a W2).
- Note: Do not shorten printer tearFiberMm 0.9 without photos.

**CUT-136 · Tears bend toward the grain** — *Planned* (owner: build order) · deduced

- A tear's direction bends toward the paper grain by the Wulff rule with the paper's grain ratio r: a 45° aim on newspaper (r 2.2-3) yields facets 25-35° closer to the grain than the aim.
- Source: Deduced from U020 (18 Dec); U023 (18 Dec); `PAPER_MECHANICS.md` §2.1, §2.4, §12 change 1; insights_contact C2 (research notes, not in repo); build order D15: C2 to `cut/torn.ts` W2 (design notes, not in repo); work log 7 §5 (mechresearch top 10, item 2); build-order decision 10; build order: build_plan D15 C2: U020: some papers behave differently by orientation. Takei 2013: grain changes the path of a tear, not only its roughness.
- Check: Harness: 45° tears on newspaper; measured facet deflection 25-35° toward the grain (check value r 1.5, aim 60° gives about 38°).
- Evidence: build order D15 C2 -> `cut/torn.ts`, cut-scale-grain W2 (design notes, not in repo); insights_contact C2 Wulff rule (research notes, not in repo). Missing: Grain-bent tear direction.
- Note: r values are [E]; refit on real photos of 45° tears. Owner csg `cut/torn.ts`. Also recorded as: "Torn edges follow paper grain: tears are deflected toward the grain (Wulff rule) and show sawteeth when the grain ratio r ≥ 2.2."

**CUT-137 · Sawtooth tears across strong grain** — *Planned* (owner: build order) · deduced

- Above a grain ratio of about 2 (newspaper, wrapping paper), tears aimed across the grain become a sawtooth of alternating allowed facets whose tooth length equals the pull length (7-30 mm).
- Source: Deduced from U020 (18 Dec); `PAPER_MECHANICS.md` §2.1, §1.2; insights_contact C2 (research notes, not in repo); `references/03-torn-edges/NOTES.md` §1.2 (saw-teeth 5-30 mm on posters): Directions near straight across the grain cannot be held (forbidden sector); seen on torn posters.
- Check: Harness: cross-grain tear on wrapping paper shows saw-teeth of 7-30 mm.
- Evidence: build order D15 C2 -> cut-scale-grain W2 (design notes, not in repo); insights_contact C2 forbidden sector, sawteeth (research notes, not in repo). Missing: Sawtooth tears across strong grain.

**CUT-138 · Torn roughness differs by direction** — *Planned* (owner: build order) · deduced

- Torn-edge roughness differs by direction: SD across / SD along the grain (1-30 mm band) is ≥1.5 (target about 2) on wrapping paper and newspaper, 1.15-1.4 on printer paper and 1.0-1.1 on coated, photo and foil; along and across edges are no longer the same shape rescaled.
- Source: Deduced from U020 (18 Dec); `PAPER_MECHANICS.md` §2.4, §12 change 1; insights_contact C2 gates (research notes, not in repo); contact design ADDED REQUIREMENT 2 (design notes, not in repo): U020: 'wrapping paper is much easier to cut in one direction than the other'. Measured today: 1.09-1.32 and r = 0.97-0.99 shape correlation.
- Check: Gate on harness tears, ≥10 seeds per paper.
- Evidence: build order D15 C2 -> cut-scale-grain W2 (design notes, not in repo); insights_contact C2 gates (research notes, not in repo). Missing: Direction-dependent roughness.
- Note: Ratio targets are [E]; re-set after photographing real 45° tears.

**CUT-139 · Torn edge has three millimetre bands** — *Planned* (owner: build order) · deduced

- A torn edge has three bands fixed in mm: a fibre fringe below about 0.5 mm, a 0.5-3 mm process zone with occasional fat-tailed jumps, and a self-affine line above 2-3 mm with roughness exponent about 0.6-0.7 (1-10 mm exponent 0.55-0.7).
- Source: Deduced from U023 (18 Dec); `PAPER_MECHANICS.md` §0 item 3, §3; insights_contact C3 (research notes, not in repo); `references/03-torn-edges/NOTES.md` §1.1 (H about 0.65); work log 7 §5 (mechresearch top 10, item 3); build-order decision 10; build order: build_plan D15 C3: Measured fracture statistics of paper (Salminen 2003, Alava 2006, Bouchbinder 2006, Mallick 2007) define what a real torn edge looks like at every zoom.
- Check: Harness spectrum per band; zeta(1-10 mm) 0.55-0.7 (today 0.57-0.64).
- Evidence: build order D15 C3 -> cut-scale-grain W2, edges W4 (design notes, not in repo); today: `app/src/cut/torn.ts` wander, rough, 0.22 mm teeth lattice (:155), rips (:158). Missing: Bands exist but exponents are off spec (insights C3).

**CUT-140 · Fine torn band set by the paper** — *Planned* (owner: build order) · deduced

- The torn-edge fine band is set by the paper, not by skill: its 0.1-1 mm roughness exponent (fitted on 0.16-0.8 mm) is 0.6-0.75 at every level up to Master paper artist; skill acts only on the gross band, and at God-like the paper's physical wander may be scaled by 0.75.
- Source: Deduced from `PAPER_MECHANICS.md` §12 change 3; insights_contact C3 (research notes, not in repo); `app/src/model/skill.ts` beyondPhysicsScale: The fine band comes from fibre length and bonding; today it changes with skill (0.77 / 0.68 / 0.44) [M].
- Check: Harness: zeta(0.1-1 mm) within 0.6-0.75 at Daycare, Kindergarten, Weekend crafter and Master paper artist.
- Evidence: build order D15 C3 (design notes, not in repo); insights_contact C3: today 0.77 / 0.68 / 0.44 by skill (research notes, not in repo). Missing: Fine band independent of skill.

**CUT-141 · Torn roughness continuous to 0.05 mm** — *Planned* (owner: build order) · deduced

- Torn-edge roughness continues smoothly down to about 0.05 mm, with no spectral line or cliff between 0.05 and 1 mm (teeth on jittered, not lattice, spacing).
- Source: Deduced from `PAPER_MECHANICS.md` §12 change 3; insights_contact C3 (research notes, not in repo): Today the spectrum drops 430× between 0.285 and 0.113 mm and shows a line at 0.220 mm from a teeth lattice [M].
- Check: Edge power spectrum 0.05-1 mm has no peak or step larger than seed-to-seed scatter.
- Evidence: build order D15 C3 (design notes, not in repo); today: `app/src/cut/torn.ts:155` teeth on a 0.22 mm lattice (spectral line). Missing: Continuous spectrum to 0.05 mm with jittered teeth.

**CUT-142 · Fat-tailed jumps below 3 mm** — *Planned* (owner: build order) · deduced

- Below 2-3 mm torn edges have fat-tailed jumps and small overhangs (zeta4/(2·zeta2) 0.88-0.94), above 3 mm one power law (0.97-1.03) with no bump at the rough/wander join.
- Source: Deduced from `PAPER_MECHANICS.md` §12 change 8; insights_contact C3 (research notes, not in repo): Bouchbinder 2006 multiscaling; today overhangs are 0 at skill ≥0.5 and a bump sits at 7-8 mm [M].
- Check: Mean of ≥10 seeds within the stated ratios.
- Evidence: build order D15 C3 (design notes, not in repo); insights_contact C3 fat tails (research notes, not in repo). Missing: Fat-tailed jumps, one power law above 3 mm.

**CUT-143 · Wet paper tears feathered and weak** — *Planned* (owner: build order) · deduced

- A tear in wet paper (wet glue) has long feathered fibres, no lip, no teeth and a rounded shape, and wet paper keeps only 2-10 % of its dry strength, so wet pieces tear through far more easily.
- Source: Deduced from `PAPER_MECHANICS.md` §0 item 10, §12 change 16; insights_contact C7 (research notes, not in repo); insights_marks M9 (research notes, not in repo); `references/03-torn-edges/NOTES.md` §1.7 (water-torn edges): Wet paper fails by fibre pull-out (Lin 2022, Francolini 2023); needed for peeling/moving wet glued pieces in Dry fit / Stuck down / For keeps.
- Check: Visual check against water-torn ground-truth photos; peel trials on wet glue tear through at larger widths.
- Evidence: build order D15 C7 wet tear mode -> cut-scale-grain W2; M9 wet -> M2 W3, glue-wet W5 (design notes, not in repo); insights_contact C7 (research notes, not in repo); insights_marks M9 (research notes, not in repo). Missing: Wet tear mode and wet strength.

**CUT-144 · Burned edges show char, ash and curl** — *Met* · deduced

- Burned edges show char, ash, scorch and curl.
- Source: Deduced from work log 2 §5; work log 3 §3 (EDGES shader): Signature of burned paper in the reference photos (U001 'burning the edges').
- Check: Edges scene: burned pieces show these bands.
- Evidence: `app/src/render/shaders/paper.ts:449-493` ash rim, char, scorch gradient and curl; test 'adds tool specific details' (`cut.test.ts`, burned charWidthMm > 0).

**CUT-145 · Burning has two regimes** — *Planned* (owner: build order) · deduced

- Burned edges follow two regimes (as in the research): slow char and fast burn.
- Source: Deduced from U023 (18 Dec); build order: build_plan D15 C9: Research insight C9 folded into the burned tool.
- Check: `cut/burned.ts` implements both regimes; contact sheet shows them.
- Evidence: build order D15 C9 -> `cut/burned.ts`, cut-scale-grain W2 (design notes, not in repo); insights_contact C9 (research notes, not in repo). Missing: Two-regime burned edge.

**CUT-146 · Burned-edge roughness crossover** — *Planned* (owner: build order) · deduced

- Burned edges are smooth below a crossover r_c (about 5-8 mm for copy paper, 11 mm for tissue) and rough above it: roughness exponent 0.8-0.9 from 0.2 mm to r_c and 0.45-0.6 from r_c to 50 mm.
- Source: Deduced from `PAPER_MECHANICS.md` §6, §12 change 6; insights_contact C9 (research notes, not in repo); build order D15: C9 to `cut/burned.ts` W2 (design notes, not in repo): Myllys 2001 smoulder fronts; today's burned edge is too jagged at 1-10 mm (0.62 / 0.45 / 0.28 by skill) [M].
- Check: Harness spectrum of burned edges per band.
- Evidence: build order D15 C9 -> cut-scale-grain W2 (design notes, not in repo); insights_contact C9: today zeta 0.62 / 0.45 / 0.28 by skill (research notes, not in repo). Missing: Crossover r_c and exponents.
- Note: Skill sets burn depth and how evenly it is held; the front statistics come from the paper.

**CUT-147 · Char step height and translucency** — *Planned* (owner: build order) · deduced

- Burned char forms a height step of 0.4-0.5 × the paper thickness and lets more light through than paper.
- Source: Deduced from `PAPER_MECHANICS.md` §12 change 6; insights_contact C9 (research notes, not in repo): Char 0.10 vs 0.18 mm in Zik 1998.
- Check: Height buffer step at the char front 0.4-0.5 t.
- Evidence: build order D15 C9 -> cut-scale-grain W2 (design notes, not in repo); insights_contact C9 char step (research notes, not in repo). Missing: Char height step; extra translucency of char.
- Note: Translucency is render work not named in the D15 row.

**CUT-148 · Burned look depends on the paper** — *Planned* (owner: build order: W4 edges) · deduced

- Burned-edge look depends on the paper: newsprint browns wide (10-30 mm) with thin crinkly char, cardstock forms a thicker char crust with a visible dark wall, construction paper shows a thin black rim with the halo shifting its colour toward brown/olive, kraft shows little scorch so the black rim dominates, and RC photo paper blisters with glossy black melted char.
- Source: Deduced from `references/04-burned-edges/NOTES.md` §2.2: Calibration facts per paper type that the burned generator and shader must honour.
- Check: Visual comparison per paper against the 04 ground-truth photos.
- Evidence: `app/src/render/shaders/paper.ts:449-493` burned look has no paper term except curl stiffness (:487); `references/04-burned-edges/NOTES.md` §2.2. Missing: Per-paper char, scorch and halo (newsprint wide browning, cardstock crust, construction colour shift, kraft rim, RC blisters); build order D15 C9 covers roughness only.
- Note: Starting values from reference notes. Assigned 18 Dec to the W4 edges role of the build order (lead).

**CUT-149 · Laser needs setup; exact only at God-like** — *Partly met* (owner: build order: L4 printadjust laser (L-render, L-gates)) · user

- The laser cutter needs setup, so its result depends on skill and is not exact (except at God-like).
- Source: U047, 18 Dec (also: build-order decision 16). The user wrote 'Leser'. Skill is the operator's setup: focus, power and speed, cut-through, registration.
- Check: At low skill the laser shows a wider fuzzy kerf, heavy char, uncut bridges torn free, a print-to-cut offset of up to a few mm and doubled lines; these improve along the ladder and vanish at God-like.
- Evidence: The laser is a set-up machine, not exact: laserSetupLite gives kerf 0.42 / 0.352 / 0.217 / 0.15 / 0.112 mm and registration 2.5 / 1.23 / 0.107 / 0.03 / 0.022 mm from Daycare to God-like on cardstock (laser.ts:79-100; laser.test.ts 'matches the design table'), with stretches not cut through and torn free, second-pass steps and over-burned corners (laser.ts:143-268; laser.test.ts 'Daycare set-up'), and God-like deviation mean 0.011 mm and max 0.046 mm (G13 36/36 on HEAD). Missing: the render side: the laser edge shader is one fixed thin brown line with a faint halo (paper.ts:496-501), so the fuzzy kerf from focus, the heavy char at low skill and a visible doubled line do not show.
- Note: Overrides the developer's earlier assumption that the laser is exact at every skill. The build order L4 note 'Laser: exact at every skill' is outdated. Replaces: CUT-150 (Laser exact at every skill); build_plan §5 L4 'Laser: exact at every skill (scissors requirement)'.

**CUT-151 · Laser skill means operator set-up** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser skill means operator set-up competence (power vs speed, focus, air assist, masking, corner power, lead-ins): Cutting drives geometry and edge colour, Tidiness drives smoke deposit and auto masking; a separate 'Scorch' slider (Pale ↔ Toasted) is the user's intent for more power and is not skill; die gets 'Die wear' (Sharp ↔ Worn).
- Source: Deduced from U047 (18 Dec); print-adjust brief Part 2 Skill; laser design §3, §4: Skill for a machine is set-up quality; intent sliders stay separate.
- Check: Mixer channel mapping review.
- Evidence: laser design §3-§4 (design notes, not in repo); print-adjust brief Part 2 Skill (design notes, not in repo). Missing: Laser set-up skill, Scorch slider, Die wear.
- Note: Slider direction: check that the Scorch/Die wear sliders have more wear on the right (U064, UI-96).

**CUT-152 · Laser artefacts never grow with skill** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Every laser artefact (kerf, band, wall dose, smoke, incomplete cuts, slugs, flares, facets, registration) never increases with skill.
- Source: Deduced from U047 (18 Dec); laser design gate L16: Monotone skill response.
- Check: Gate L16 at every stop for all papers.
- Evidence: laser design gate L16 (design notes, not in repo). Missing: Monotonic artefacts gate.

**CUT-153 · Badly set-up laser symptoms** — *Partly met* (owner: build order: L4 printadjust laser (L-render, L-gates)) · deduced

- A badly set-up laser cutter shows: focus off (wider, fuzzier kerf); wrong power or speed (heavy char and browning, scorched or soot-stained edges, melted coated paper); pieces not cut through (tabs and bridges torn free leaving ragged nubs); print-to-cut registration off by up to a few mm; over-burned corners where the head slows; a doubled cut line from a second pass. These improve along the ladder and God-like is exact.
- Source: Deduced from U047 (18 Dec); realistic-cutting brief laser setup: Concrete meaning of 'the laser cutter still needs setup'.
- Check: Laser contact sheet per level shows these defects shrinking; God-like exact.
- Evidence: Four of the six symptoms exist as geometry in cut/laser.ts and shrink along the ladder to nothing at God-like: a wider kerf (0.42 mm at Daycare), pieces not cut through (stretches torn free and standing proud by half the kerf with fibrous jitter, laser.ts:181-201; 1.5 per 100 mm at Daycare), registration off by up to 2.5 mm (:161-164) and over-burned corners where the head dwells (:216-249); the doubled line exists only as a 0.05-0.2 mm second-pass step (:202-215). Missing: the symptoms that need the renderer: a fuzzy kerf from focus, heavy char and scorch, melted coated paper and a visible doubled cut line; the laser shader is constant (paper.ts:496-501) and LaserCutMeta.secondPass.through is read by nothing.
- Note: Checked 18 Dec: Contact sheet script scripts/cut-contact-sheet.mjs supports the laser; no judged sheet is recorded.

**CUT-154 · Laser set-up numbers by skill** — *Partly met* (owner: build order: L4 printadjust laser (L-render, L-gates)) · deduced

- Laser results depend on the operator's setup skill: a poor setup gives a 0.3-0.5 mm kerf, dark walls, 0.2-0.4 mm brown top-face bands, 2-5 mm directional soot blooms at vertices and dwell dots, an expert setup a 0.1-0.2 mm kerf, a hairline band and no visible haze; it is exact only at God-like.
- Source: Deduced from U047 (18 Dec); `references/25-laser-cut-paper/NOTES.md` §5; build-order decision 16 (design notes, not in repo): U047: the laser cutter needs setup, so it must not be exact.
- Check: Harness: kerf, band width and haze measured per ladder level fall in the stated ranges; God-like exact.
- Evidence: Kerf and registration follow the stated spans: 0.42 mm at Daycare and 0.352 at Kindergarten (poor set-up 0.3-0.5), 0.15 mm at Master and 0.112 at God-like on cardstock (expert 0.1-0.2), all inside +-10 % bands in gate G13 (36/36 on HEAD) and laser.test.ts:28 'matches the design table', with God-like exact to 0.011 mm mean. Missing: the dark walls, 0.2-0.4 mm brown top-face bands, 2-5 mm soot blooms and dwell dots and the haze measurements are not built: the shader's laser band is a fixed 0.045 mm line with a faint halo (paper.ts:496-501) and no gate measures band width or haze.
- Note: Checked 18 Dec: Kerf at God-like is 0.75x the paper's kerf (not zero), the design's meaning of 'exact'.

**CUT-155 · Laser kerf width and material loss** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser kerf (cut width) is about 0.1-0.2 mm when well set up and grows to 0.3-0.5 mm when slow or defocused, varies per paper, and is not compensated: the piece loses half a kerf per side and every hole gains a kerf.
- Source: Deduced from U030 (18 Dec); U047 (18 Dec); laser design §2.1: Research on kerf vs energy per length.
- Check: Unit test: a disc of radius R comes out at R + margin − k/2 within 1 %.
- Evidence: laser design §2.1 (design notes, not in repo). Missing: Kerf width and material loss.

**CUT-156 · Laser browned wall and heat band** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- A laser-cut edge has a browned wall and a heat band on the face whose width and darkness grow with poor set-up and with lignin-rich papers (newsprint, kraft, cardboard brown most); coloured papers darken toward brown, printed white-core papers show a tan wall, and black stock shows no visible char.
- Source: Deduced from U020 (18 Dec); U030 (18 Dec); laser design §2.2; `references/25-laser-cut-paper/NOTES.md` §1, §4: Research and photos of laser-cut paper.
- Check: Gates L1 (hue 55-80°, band ≤ 0.05 mm at Master), L2 kraft outline, L10 cardboard wall L\* ≤ 30 at low skill, L12 black stock.
- Evidence: laser design §2.2 (design notes, not in repo); today: `app/src/render/shaders/paper.ts:496-501` even 0.045 mm brown line. Missing: Browned wall and heat band by set-up and paper.
- Note: Replaces: today's even 0.045 mm brown line.

**CUT-157 · Laser smoke directional and lumpy** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser smoke is directional and lumpy, not an even halo: grey blooms lean one way (one air direction per sheet and cut seed, shared by all pieces from that sheet, never depending on rotation), 15-30 % darker at the poorest set-up and nearly invisible when tidy, brown-grey on kraft/newsprint/cardboard.
- Source: Deduced from U029 (18 Dec); U030 (18 Dec); laser design §2.3; `references/25-laser-cut-paper/NOTES.md` §1 item 4, §6 (isotropy): Photos of smoke haze on white card and kraft.
- Check: Gate L3: Daycare unmasked 15-30 % darker, 2-5 mm, ≥ 80 % downwind; Master auto ≤ 2 %; masked ≤ 10 % of unmasked; L4 kraft smoke one-sided.
- Evidence: laser design §2.3 (design notes, not in repo); today: `app/src/render/shaders/paper.ts:496-501` even 0.25 mm warm halo. Missing: Directional lumpy smoke.
- Note: Also recorded as: "Laser soot haze has one direction per piece, fixed in the piece's own frame at cut time, and clusters at slow points (vertices, pierces, run ends); rotating the piece afterwards rotates the haze with it." Replaces: today's 0.25 mm warm halo.

**CUT-158 · Smoke marks masking setting** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- A 'Smoke marks' setting (Smoky / Auto / Masked) controls masking tape on the sheet; Auto follows Tidiness; masking removes most smoke but never the wall char; switching it never re-cuts.
- Source: Deduced from U030 (18 Dec); print-adjust brief (masking tape); laser design §4: Masking is a real, visible crafter's choice.
- Check: Masked smoke ≤ 10 % of unmasked; build key unchanged by the setting.
- Evidence: laser design §4 (design notes, not in repo). Missing: Smoke marks setting.
- Note: The final laser brief puts Auto on the five-level ladder: masking ramps in between 0.53 and 0.63 with no pop.

**CUT-159 · Laser dwell spots and pierce bites** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser cuts show darker dwell spots at sharp turns (≥ 60°) and slit ends, pierce bites where a path starts without a lead-in (careful operators use lead-ins), and extra darkness where paths cross.
- Source: Deduced from U030 (18 Dec); laser design §2.4: Head slows at corners; every closed path starts with a pierce.
- Check: Gate L8: spots only at turns ≥ 60° and slit ends, radius 0.12-0.27 mm, darker than the band.
- Evidence: laser design §2.4 (design notes, not in repo). Missing: Dwell spots, pierce bites.

**CUT-160 · Holding tabs and die nicks** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Optional 'Holding tabs' for the laser (default off) and 'Nicks' for the die (default on) leave small torn stubs where the piece was popped out, with no heat band on the torn part.
- Source: Deduced from U030 (18 Dec); laser design §2.5, §4: Common look of laser-cut kits and die-cut sheets.
- Check: Die test: ≥ 2 nicks, 0.3-0.5 mm wide.
- Evidence: laser design §2.5, §4 (design notes, not in repo). Missing: Holding tabs and die nicks.

**CUT-161 · Laser flare-ups and uncut stretches** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Poorly set-up laser cuts get rare flare-up scorch blots (1-4 mm) and stretches that were not cut through and were torn free (standing proud by half a kerf, with grain-dependent tearing), both effectively absent from Weekend crafter up and zero at the top.
- Source: Deduced from U030 (18 Dec); U047 (18 Dec); laser design §2.6-§2.7: Operator-competence defects.
- Check: Incomplete cuts visible at Daycare on cardboard (L10); counts per 100 mm monotone in skill (L16).
- Evidence: laser design §2.6-§2.7 (design notes, not in repo). Missing: Flare-ups and uncut stretches.

**CUT-162 · Laser curves faceted by skill** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Curves sent to the laser are faceted into short straight segments whose length shrinks with skill (about 1.3 mm at the bottom to 0.1 mm at the top), with sharp corners keeping their vertex.
- Source: Deduced from U030 (18 Dec); laser design §2.8: A careless export shows visible facets.
- Check: Facet length unit test.
- Evidence: laser design §2.8 (design notes, not in repo). Missing: Faceted curves by skill.

**CUT-163 · Coated papers melt to a glossy bead** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Film-coated papers (glossy photo, foil, glitter) melt into a subtle glossy bead at a laser cut; it is kept subtle and flagged as an estimate until a photo confirms it.
- Source: Deduced from U030 (18 Dec); laser design §2.9, open question 5: Coated or photo paper melting, as the brief asked.
- Check: Visual review on glossy photo paper.
- Evidence: laser design §2.9, open question 5 (design notes, not in repo). Missing: Glossy melt bead on coated papers.
- Note: Estimate; no reference photo.

**CUT-164 · Tiny laser holes behave realistically** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Very small laser holes behave realistically: holes no wider than the kerf are burned fully open with a charred rim; small holes may keep their cut-out disc (slug), more often at low skill; holes ≥ 2 mm always open; fine filigree and half-millimetre holes are possible.
- Source: Deduced from U030 (18 Dec); U041 (18 Dec); laser design §2.10; `references/25-laser-cut-paper/NOTES.md` §1 item 7, §4 (tiny shapes): Very fine detail is possible with a laser, within kerf limits.
- Check: Gates L5 (7 × 7 half-mm grid survives from mid skill), L6, L7 slug share.
- Evidence: laser design §2.10 (design notes, not in repo). Missing: Tiny holes and slugs.
- Note: Narrower-web failure limit is an estimate.

**CUT-165 · Laser registration offset shrinks with skill** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser print-to-cut registration is off by a rigid offset that shrinks with skill (up to 2.5 mm at Daycare, down to 0.03 mm at Master paper artist, × 0.75 at God-like) in absolute mm, not scaled with the piece.
- Source: Deduced from U047 (18 Dec); laser design §2.11; final laser brief (skill span: 'registration of up to 2.5 mm at Daycare'): 'Print-to-cut registration off by mm' at low skill.
- Check: Registration unit test.
- Evidence: laser design §2.11 and final laser brief (design notes, not in repo). Missing: Registration offset by skill.
- Note: The final laser brief settles the earlier conflict (a draft capped the offset at about 0.6 mm, while CUT-149 and CUT-153 allow 'up to a few mm'): up to 2.5 mm at Daycare.

**CUT-166 · Laser clean at the top of the ladder** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- At the top of the ladder the laser is clean: at the expert level the cut matches a die cut (ΔE00 ≤ 1) outside a 0.1 mm edge band; at God-like it goes slightly beyond physics (kerf, char width and registration × 0.75) with no mistakes.
- Source: Deduced from U047 (18 Dec); U048 (18 Dec); laser design gate L9; print-adjust brief OVERRIDE God-like: Expert laser cuts look clean; God-like = no mistakes and beyond physical.
- Check: L9 at Master; God-like gates (0 mistakes, kerf/char below physical floor).
- Evidence: laser design gate L9 (design notes, not in repo); print-adjust brief OVERRIDE God-like (design notes, not in repo). Missing: Clean top end and God-like x0.75.
- Note: The final laser brief follows the override (God-like: no mistakes, physical limits × 0.75, still reads as a laser cut) and uses the five levels. Replaces: laser design §3 draft 'no beyond-human regime: God-like equals Master'.

**CUT-167 · Laser follows the shared edge rules** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The laser follows the shared edge rules: all constants in mm; within the ±13 % resize band nothing re-cuts and the marks scale with the piece; gross vs fine features keep their places when enlarged; the detail limit is the kerf and minimum web; rotation never changes the cut and smoke turns with the piece; mirroring keeps marks on the front.
- Source: Deduced from U026 (18 Dec); U027 (18 Dec); U028 (18 Dec); U029 (18 Dec); laser design §7: Laser must obey the same scale, mistake and rotation rules as other tools.
- Check: Gates L13 rotation (≤ 4/255 mean), L14 resize, L15 determinism.
- Evidence: laser design §7 (design notes, not in repo). Missing: Shared edge rules for the laser.

**CUT-168 · Laser kerf and heat band isotropic** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser kerf and heat band are isotropic (no grain dependence); only torn-free stretches and tab tears follow the paper grain.
- Source: Deduced from U020 (18 Dec); print-adjust brief Part 2 (isotropy); laser design §7, open question 6: No research evidence of grain dependence for laser cuts.
- Check: Edge metrics equal along and across grain.
- Evidence: laser design §7, open question 6 (design notes, not in repo). Missing: Isotropic kerf and heat band.
- Note: Conflicts with CUT-126 (laser heat fringe at 0.2x anisotropy); see wrongly stated. Replaces: contact design 'laser × grainFactor at anisotropy × 0.2'.

**CUT-169 · Laser scope: hobby CO2 only** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The laser models a hobby CO2 laser only; a diode laser variant, back-side honeycomb bed marks, masking-tape peel damage and a built-in laser style are deferred.
- Source: Deduced from laser design open questions 1, 7, 10, 14: Scope decisions.
- Check: Not present in the first release.
- Evidence: laser design open questions 1, 7, 10, 14 (design notes, not in repo). Missing: Scope decision recorded in the final laser design.

**CUT-170 · Hole handling choice per piece** — *Met* · deduced

- Each piece has a 'Holes inside the shape' choice: Auto (the tool, skill and hole size decide), Cut out (cut every interior hole) or Leave (keep the paper inside holes).
- Source: Deduced from U001 (17 Dec); U041 (18 Dec); work log 1 §3 (CutParams.fillHoles); realistic-cutting final design §0 item 4 (design notes, not in repo): Subjects such as rings, letters and ornaments have holes; the user needs a way to keep or drop them, and U041 makes the Auto rule depend on skill.
- Check: Picking each option on a piece with a hole re-cuts it with the hole cut, filled, or decided by the rule.
- Evidence: `app/src/ui/panels/LookSections.tsx:174-184` (Auto / Cut out / Leave chips); `app/src/model/types.ts:82-83` (fillHoles: boolean | 'auto'); `app/src/cut/region.ts:122-124` (the three cases).
- Note: The Auto rule for scissors changes with the realistic-cutting work (CUT-075, CUT-076); its hint text is UI-62.

**CUT-171 · Laser set-up interface in the cut module** — *Partly met* (owner: build order: L4 printadjust laser (L-model)) · deduced
- Note: Checked 18 Dec: The plan (L4 row) gives the typed meta slot, planLaserCut and registration() to the finished scissors job and csg W2 lists only laser grain reads, so those three pieces have no live owner: unassigned. The L-model role replaces the laserSetupLite mirror.

- `cut/laser.ts` exposes the laser's set-up skill to the later laser feature: `laserSetup(sCut, seed)`, `planLaserCut`, `registration(seed, setup, printToCut)` and a `LaserCutMeta` record on `CutResult.meta.laser`, built only from the cut-result parts the renderer already draws, so the laser feature (CUT-151 to CUT-168) plugs in without editing that file again.
- Source: Deduced from U047 (18 Dec); realistic-cutting brief interface note on the laser; final laser brief ownership split (design notes, not in repo): Two work items touch the laser; one interface keeps them from colliding.
- Check: Unit tests call `laserSetup` per ladder level and read `meta.laser`; no shader change in the cut work.
- Evidence: Part of the interface exists in cut/laser.ts: laserSetup(sCut, seed, paper) (:100, the local mirror laserSetupLite :79) returns kerf, registration, incomplete and second-pass shares, and a LaserCutMeta record built from the existing result parts is attached to the result (:102-109, :258-266); laser.test.ts reads it at Daycare (:80-95) and 0f93b40 changes no shader. Missing: the record rides on result.laser, not the typed CutResult.meta.laser (CutResult.meta is Record<string, number>, build/types.ts:85); planLaserCut and registration(seed, setup, printToCut) are not exported; the tests call laserSetupLite rather than laserSetup.

### Superseded in CUT

- **CUT-007 · Eight cut tools, laser and die combined** (deduced) — superseded by CUT-008. Was: Eight cut tools: scissors, craft knife, torn, burned, folded, pinking shears, deckle edge and laser/die cut. Source: work log 1 §3 (CutToolId); work log 8 §2. Note: The die/laser split (CUT-008) makes nine tools. Today's code still matches CUT-007: eight tools with one combined die/laser tool (`app/src/model/cutTools.ts:4-11`).
- **CUT-044 · God-like keeps a tiny hand deviation** (deduced) — superseded by CUT-043. Was: God-like keeps a tiny fine hand deviation (fine jitter halved, beyondHumanJitter → 0.5). Source: build order: build_plan D19; build order: wave-1 model-mixer brief amendment 3. Note: Superseded by the user's 'God-like means no mistakes' (U048, build-order decisions 17): beyondHumanScale(1) = 0; the material character, not hand jitter, keeps it from looking vector. Committed `app/src/model/skill.ts` sets beyondHumanScale(1) = 0, so God-like has no hand jitter at all.
- **CUT-046 · Top skill almost perfect** (user) — superseded by CUT-045, CUT-040. Was: At the top skill setting, every cut tool is almost perfect. Source: U044, 18 Dec.
- **CUT-077 · Scissors never cut holes** (deduced) — superseded by CUT-075. Was: Scissors never cut holes (canCutHoles false), and holes under 12 mm are filled at every skill. Source: work log 8 §2, §5. Note: Superseded by U041 (with enough skill scissors cut holes). Today's code still behaves like this (`app/src/model/cutTools.ts:4`, `app/src/cut/region.ts:85-93`).
- **CUT-128 · Research: only tearing depends on grain** (deduced) — superseded by CUT-124, CUT-125. Was: Scissors, knife, pinking and burned edges have no grain dependence (across/along roughness ratio 1.00); only tearing (and wet curl and cockle) depends on the grain. Source: `PAPER_MECHANICS.md` §4.1 (grain), §2.4; insights_contact C2 last bullet (research notes, not in repo). Note: Default, not a proven fact for thin oriented paper. Contradiction: the hand-tool research says scissors, knife, pinking and burning are grain-independent, but the user (U020) says wrapping paper cuts much more easily along the grain and the contact design applies grain to every tool. The user's requirement wins; `PAPER_MECHANICS.md` still states the research view.
- **CUT-150 · Laser exact at every skill** (deduced) — superseded by CUT-149. Was: The laser cutter is exact at every skill level. Source: build order: build_plan §5 L4. Note: Superseded by U047 (the laser needs setup, so it is not exact).

## Skill (SKL)

The skill ladder (five named levels, no gating), the master and per-category skill mixer, material quality, and how skill shows in the cursor and the UI. 69 requirements (7 met, 5 partly met, 39 designed, 9 planned, 1 standing rule, 8 superseded).

**SKL-01 · Overall card-maker skill** — *Designed* (owner: build order) · user

- The user can set an overall skill level for the card maker.
- Source: U014, 18 Dec.
- Check: One master skill control changes the craft quality of the whole card.
- Evidence: contact design §6.1-§6.2 master fader (design notes, not in repo); build order model-mixer W1, ui-mixer W3 (design notes, not in repo); today: per-piece skill only (`app/src/ui/panels/PropertiesPanel.tsx:206` CutSection). Missing: No card-level skill in the model or UI.

**SKL-02 · Per-category skill faders like a mixer** — *Designed* (owner: build order) · user

- The user can also set skill per category with individual faders, like a volume mixer, alongside the overall skill.
- Source: U014, 18 Dec. 'a bit like a volume control where you can set a slider for overall skill level as well as individual category'.
- Check: A skill mixer shows a master fader plus per-category faders (e.g. cutting, gluing); moving one category changes only that aspect.
- Evidence: contact design §6.2 channel faders (design notes, not in repo); build order ui-mixer W3 (design notes, not in repo). Missing: Not built.

**SKL-03 · Master plus additive channel trims** — *Designed* (owner: build order) · deduced

- The card-maker skill is one master fader plus per-category channel faders combined additively: each channel = clamp(master + its trim), trims are stored in [−1, 1], and moving the master away and back restores every channel exactly.
- Source: Deduced from contact design §6.2 (D13); contact design open questions O4: Direct design of U014 ('overall skill ... as well as individual category, a bit like a volume control').
- Check: `maker.test.ts`: additive combine, reversible master moves, channels reach 0 and 1.
- Evidence: contact design §6.2 (D13), O4 additive trims (design notes, not in repo). Missing: Not built.

**SKL-05 · Seven natural channels incl. Materials** — *Planned* (owner: build order) · deduced

- The skill mixer channels have natural names (Cutting, Gluing, Spreading, Pressing, Placing, Tidiness, and Materials) and every channel drives at least one model parameter.
- Source: Deduced from U014 (18 Dec); U049 (18 Dec); build order: wave-1 model-mixer brief amendments 4, 6; build-order decision 18: Per-category skill must actually change something; names follow the craft steps.
- Check: CHANNEL_PARAMS has at least one row per channel; UI shows these names.
- Evidence: contact design §6.2 six channels (Cutting, Gluing, Spreading, Pressing, Placing, Tidiness) (design notes, not in repo); build-order decisions 18, 20: add a Materials channel (design notes, not in repo). Missing: Materials is not in the wave-1 model-mixer brief yet (the build-order decision 20 patch is not applied).
- Note: Materials channel added by U049. Replaces: SKL-04 (Five or six mixer channels).

**SKL-06 · Materials channel follows the master** — *Planned* (owner: build order) · deduced

- The mixer has a Materials channel that follows the master and sets the grade of the chosen paper, print, glue and tool (thickness uniformity, flatness, coating, print quality, glue grade, blade sharpness) without ever swapping the chosen type.
- Source: Deduced from U034 (18 Dec); U049 (18 Dec); contact design context ADDED REQUIREMENT (quality of the materials); build order: integration context ADDED REQUIREMENT materials; build-order decision 18: The developer's placement of U049 ('skill level should also affect the quality of the materials used') in the mixer, so a pro cutter can use cheap paper.
- Check: Materials trim moves only material-quality parameters (isolation test as M3); the paper/glue/tool selection is unchanged at every value.
- Evidence: build-order decisions 18, 20 (design notes, not in repo); render-defaults design C.6 leaves material quality to the mixer Materials channel (design notes, not in repo). Missing: No design; the wave-1 model-mixer brief is not patched.
- Note: Material-quality values should feed existing paper, print and glue models through parameters, not new shaders (render-piece is at its compile cap). Replaces: The six-channel mixer of the contact design (§6.2).

**SKL-07 · No Peeling fader; Tidiness sets care** — *Planned* (owner: build order) · deduced

- The skill mixer has no separate Peeling fader; how carefully a piece is peeled comes from the Tidiness channel.
- Source: Deduced from U014 (18 Dec); build order: build_plan D8 A1; build-order decision 9 A1: The user wants a volume-control mixer; fewer faders are easier to use.
- Check: Mixer shows Cutting, Gluing, Spreading, Pressing, Placing, Tidiness (+ Materials); peel care follows Tidiness.
- Evidence: build order D8 A1; model-mixer amendment 4 (design notes, not in repo). Missing: Not built.
- Note: Replaces: SKL-08 (Peeling care from a Peeling channel); mark design assumption A1 (a Peeling channel).

**SKL-09 · Fader re-follows master when dropped near** — *Designed* (owner: build order) · deduced

- Dragging a channel fader and dropping it within 0.04 of the master returns it to following the master, with a click and a follow pip.
- Source: Deduced from contact design §6.2; contact design brief ui-mixer: Serves U014's mixer usability.
- Check: CardMakerSection test: follow snap at 0.04.
- Evidence: contact design §6.2 0.04 follow snap; ui-mixer brief (design notes, not in repo). Missing: Not built.

**SKL-10 · Ghost tick for pinned channels** — *Designed* (owner: build order) · deduced

- A channel pinned at 0 or 1 by the master shows a ghost tick at its wanted value and returns there when the master comes back.
- Source: Deduced from contact design §6.2 (CR-18): Serves U014's mixer behaviour.
- Check: `maker.test.ts` 'pinned ghost value'; UI shows the ghost tick with no 'held' text.
- Evidence: contact design §6.2 ghost tick (CR-18) (design notes, not in repo). Missing: Not built.

**SKL-11 · Made-by presets move only the master** — *Designed* (owner: build order) · deduced

- 'Made by' preset chips move only the master (keeping trims); 'Reset channels' and 'Reset to style' are separate explicit actions.
- Source: Deduced from contact design §6.2 (CR-15); contact design §6.6: Serves U014; presets must not silently wipe per-category choices.
- Check: CardMakerSection test: chips move the master only; Reset channels clears trims.
- Evidence: contact design §6.2 (CR-15), §6.6 (design notes, not in repo). Missing: Not built.

**SKL-12 · Mixed marker on the master** — *Designed* (owner: build order) · deduced

- When the mean of the channels differs from the master by more than 0.2, the master shows a mixed marker and offers 'Move overall to match'.
- Source: Deduced from contact design §6.2 (CR-19): Serves U014: the overall level stays truthful when channels are trimmed.
- Check: `maker.test.ts` mixed marker; UI test.
- Evidence: contact design §6.2 mixed marker (CR-19) (design notes, not in repo). Missing: Not built.

**SKL-13 · Continuous master, soft-snap on release** — *Designed* (owner: build order) · deduced

- The master skill slider is continuous with the named levels as ticks, its label shows the nearest name with '+' or '−' between stops, it soft-snaps to a stop within 0.02 only on release, and PgUp/PgDn, arrows and typed values work.
- Source: Deduced from contact design §6.1 Slider; contact design open questions O20; build order: wave-1 model-mixer brief gate M11: Serves U034 (named skill levels) and U014.
- Check: Fader tests: soft snap on release only; PgUp/PgDn jump stops; skillLabel '+'/'−'.
- Evidence: contact design §6.1 slider, O20 soft snap (design notes, not in repo); helpers exist: `app/src/model/skill.ts` skillLabel / nearestStop / formatSkill. Missing: Master slider, soft snap on release, PgUp/PgDn.
- Note: The design had ten stops; there are now five (U050).

**SKL-14 · Per-piece fields override channels** — *Designed* (owner: build order) · deduced

- A per-piece skill field (cut skill, glue pressure, glue evenness) replaces that channel for the piece, and a per-piece physical field (amount, mess, lift, wrinkle) replaces the parameter with the note 'Set here: Card maker ignored for this piece'.
- Source: Deduced from contact design §6.4 per-layer rule (D16): Serves U014 alongside existing per-piece controls.
- Check: `maker.test.ts` per-layer fields; LookSections shows the override note.
- Evidence: contact design §6.4 per-layer rule (D16) (design notes, not in repo). Missing: Not built.

**SKL-15 · Style looks like itself at its profile** — *Designed* (owner: build order) · deduced

- Each style looks exactly like itself at its own maker profile: a card with no maker settings builds identically to one whose maker equals the style profile.
- Source: Deduced from contact design §6.4 pivot (F19, D14); contact design §11.4 M1: Serves U001 (styles) and U039 (defaults usable untouched).
- Check: Gate M1: all 10 styles × 3 kinds give the same build keys; applyMaker at the profile is Object.is-identical.
- Evidence: contact design §6.4 pivot, gate M1 (design notes, not in repo). Missing: Not built.

**SKL-16 · No maker settings means no change** — *Planned* (owner: build order) · deduced

- With no maker settings on a card, the resolved look of every style, layer kind and layer override is exactly what it was before the skill mixer existed.
- Source: Deduced from build order: build_plan D10, D18; build order: wave-1 model-mixer brief gates (lookParity): The mixer must not change existing cards until the user moves a fader.
- Check: `lookParity.test.ts` deep-equals a fixture; pivots return Object.is-identical values at the profile.
- Evidence: build order D10 lookParity gate (model-mixer W1), D18 (design notes, not in repo). Missing: Not built.

**SKL-17 · Style masters placed by who makes them** — *Partly met* (owner: build order: W1 model-mixer S0a) · deduced

- Each style's master skill is placed on the ladder by who would make that card (kindergarten style at Kindergarten, silhouette and victorian near the top), and each style's Cutting channel equals its converted cut skill so the cut look survives the remap.
- Source: Deduced from contact design §6.3 STYLE_MAKER (D15); contact design open questions O17: Serves U001 (styles) and U034 (named ladder).
- Check: Self-test 'Cutting channel = converted style cut.skill' for every style.
- Evidence: STYLE_SKILL puts every style on the ladder (app/src/model/styleIds.ts:38-50: kindergarten 0.25, cutglue 0.5, silhouette 0.72, victorian 0.75). It is read by app/src/model/styles.ts (11 `skill: STYLE_SKILL.<id>` reads) and app/src/model/defaultsSkill.ts:35. Tests 'look.cut.skill is STYLE_SKILL (one table)' and "keeps each style's cut look (ladderToResearch(new) = old), except kindergarten" (app/src/model/__tests__/styleDefaults.test.ts:168,175) pass, and the ladder-to-research readers (cut/index.ts:84 skillScales, build/shapes.ts:626, render/Renderer.ts:972, render/imperfections.ts:60, fonts/paperFonts.ts:711) are pinned by model/__tests__/cutSkillReads.test.ts:54-86 (commit 0f93b40). Missing: there is no STYLE_MAKER and no Cutting channel yet, so the self-test 'Cutting channel = converted style cut.skill' cannot exist; model-mixer S0a adds STYLE_MAKER[id].master = STYLE_SKILL[id] by direct equality (W1) and S0c adds the contractSelfTest check (W3).
- Note: The ladder-to-research conversion landed in 0f93b40 (`app/src/cut/index.ts:84`): every style cuts as before the remap except Kindergarten (0.12 to 0.25).

**SKL-18 · Render-time effects live during a drag** — *Designed* (owner: build order) · deduced

- While a mixer fader is dragged, render-time effects update every frame and build-time effects wait for release: a master drag on the biggest demo causes 0 rebuilds while moving, and build-time rows settle within 300 ms of release.
- Source: Deduced from contact design §6.5 drag rule (F1, F2, D26); contact design §11.4 M4: Serves U014 (a live 'volume control').
- Check: Gate M4 per row type.
- Evidence: contact design §6.5 drag rule, gate M4 (design notes, not in repo). Missing: Not built.

**SKL-19 · One mixer drag is one undo step** — *Designed* (owner: build order) · deduced

- A mixer fader drag previews live and commits once on release as one undo step; Escape cancels the drag.
- Source: Deduced from U014 (18 Dec); build order: wave-1 model-mixer brief task 3-4; contact design §11.4 M7: Volume-control style faders need live feedback without flooding history.
- Check: `tests/ui/mixer.mjs`: drag commits once, keys work, soft snap on release only.
- Evidence: contact design §11.4 M7 (design notes, not in repo); build order wave-1 model-mixer brief tasks 3-4 (design notes, not in repo). Missing: Not built.
- Note: makerSignal drag events at most 1 per 50 ms.

**SKL-20 · Master moves every channel** — *Designed* (owner: build order) · deduced

- Moving only the master from 0 to 1 moves every channel; none is stuck.
- Source: Deduced from contact design §11.4 M9: Serves U014 (overall skill).
- Check: Gate M9 on every style.
- Evidence: contact design §11.4 M9 (design notes, not in repo). Missing: Not built.

**SKL-21 · Raising the master never adds mess** — *Designed* (owner: build order) · deduced

- Raising the master never increases raggedness, squeeze-out, blotch or lift area, and ridge contrast never decreases with more Pressing.
- Source: Deduced from contact design §11.4 M2: Serves U014: higher skill must look more skilled.
- Check: Gate M2 master sweep on the kindergarten and cartoon demos.
- Evidence: contact design §11.4 M2 (design notes, not in repo). Missing: Not built.

**SKL-22 · Each channel changes only its own rows** — *Designed* (owner: build order) · deduced

- Each channel, moved alone, changes only its own parameter rows.
- Source: Deduced from contact design §11.4 M3; contact design §6.5 CHANNEL_PARAMS: Serves U014 (independent categories).
- Check: Gate M3 unit test.
- Evidence: contact design §11.4 M3, §6.5 CHANNEL_PARAMS (design notes, not in repo). Missing: Not built.

**SKL-23 · Skill effect clearly visible** — *Designed* (owner: build order) · deduced

- Skill is clearly visible: on the kindergarten demo, Daycare vs Master paper artist gives ≥ 3x raggedness, ≥ 5x squeeze-out area and a mean ΔE00 ≥ 3 over glued areas, and Pressing alone and Gluing alone each give ≥ 1 ΔE00.
- Source: Deduced from contact design §11.4 M5: Serves U014 and U045 (low skill genuinely clumsy).
- Check: Gate M5 with the rig light; kid end vs 06 child-squeezing and 01 preschool cutting photos; expert end vs 02 die-cut santa hat.
- Evidence: contact design §11.4 M5 (design notes, not in repo). Missing: Not built or measured.

**SKL-24 · New card 'Made by' slider** — *Designed* (owner: build order) · deduced

- The New card dialog has a 'Made by' skill slider that writes the maker only when it is changed; new projects store maker settings only once the mixer or that slider is touched.
- Source: Deduced from contact design §6.6; contact design §8 new projects: Serves U014 and U022 (new fields absent by default).
- Check: New card created without touching the slider has no maker field.
- Evidence: contact design §6.6, §8 new projects (design notes, not in repo). Missing: Not built.

**SKL-25 · Character maker presets** — *Designed* (owner: build order) · deduced

- 'More makers' offers 'Like &lt;style>' presets and three character presets: 'Neat cutter, messy gluer', 'Rushed grown-up' and 'Patient model maker'.
- Source: Deduced from contact design §6.6 presets; contact design open questions O13; build order: build_plan D13 (contact O13): Serves U014 (per-category skill made approachable).
- Check: Presets set master + trims; UI test.
- Evidence: contact design §6.6 presets, O13 (design notes, not in repo). Missing: Not built.
- Note: Build order D13 defers O13, so these presets have no wave yet.

**SKL-26 · Placing affects only new layers** — *Designed* (owner: build order) · deduced

- The Placing channel affects only newly added layers; existing pieces never move when it changes.
- Source: Deduced from contact design open questions O5: Serves U014 without moving the user's layout.
- Check: Changing Placing leaves existing layer transforms unchanged.
- Evidence: contact design open question O5 (design notes, not in repo). Missing: Not built.

**SKL-27 · Untouched maker follows a style switch** — *Designed* (owner: build order) · deduced

- On a style switch, maker parts the user left untouched (skill, drying) follow the new style, and touched parts stay.
- Source: Deduced from contact design §8 style switch: Serves U001 (swap style after starting) with U014.
- Check: styleSwitchMaker unit tests.
- Evidence: contact design §8 style switch (design notes, not in repo). Missing: Not built.

**SKL-29 · Lowest level is Daycare** — *Met* · user

- The lowest skill level is named Daycare.
- Source: U034, 18 Dec. 'Lowest skill would be day care or something like that?'
- Check: The ladder's bottom level (0) is Daycare.
- Evidence: `app/src/model/skill.ts:42` Daycare = 0; test 'has five named levels, Daycare to God-like, evenly spaced' (`skill.test.ts`); commit e5443d1.

**SKL-30 · Highest level is God-like** — *Met* · user

- The highest skill level is named God-like.
- Source: U034, 18 Dec.
- Check: The ladder's top level (1) is God-like.
- Evidence: `app/src/model/skill.ts:46` God-like = 1; test 'has five named levels, Daycare to God-like, evenly spaced' (`skill.test.ts`); commit e5443d1.

**SKL-31 · Banned level names** — *Standing rule* · user

- Never use 'Design student', 'Professional designer' or 'Art teacher' as skill level names.
- Source: U035, 18 Dec; U036, 18 Dec (also: work log 7 standing constraints and §4). Follows U035 and U036.
- Check: Neither name appears in the UI or code.
- Evidence: `app/src/model/__tests__/skill.test.ts:12` asserts the banned names are absent; grep of `app/src`: no 'Design student', 'Professional designer' or 'Art teacher'.
- Note: Still valid with the five-level ladder. Checked by the skill test; the planned skillNames test (ui-mixer W3, build order D6) extends the check to every UI string. Replaces: U034: 'design student' as a level name.

**SKL-34 · Five evenly spaced skill levels** — *Met* · user

- There are five named skill levels, evenly spaced: Daycare (0), Kindergarten (0.25), Weekend crafter (0.5), Master paper artist (0.75) and God-like (1).
- Source: U050, 18 Dec. 'There are too many names for skill levels. Drop half of them' (10 down to 5). Kindergarten was kept because the user wrote it right after (U051).
- Check: `app/src/model/skill.ts` holds exactly these five levels, and the UI shows only these names.
- Evidence: `app/src/model/skill.ts:42-46` five levels at 0, 0.25, 0.5, 0.75, 1; test 'has five named levels, Daycare to God-like, evenly spaced' (`skill.test.ts`); commit e5443d1.
- Note: Replaces: SKL-33 (Ten-level skill ladder); SKL-32 (Paper engineer instead of Art teacher); SKL-28 (Named levels from pre-school to God-like); U034, U036: the ten-level ladder (Daycare, Preschool, Kindergarten, Elementary school, Middle school, Weekend crafter, Scrapbook club regular, Paper engineer, Master paper artist, God-like).

**SKL-35 · Only the renamed level names** — *Partly met* (owner: build order: W1 model-mixer (types.ts:76), W2 csg (cut/ comments and test names), W3 ui-mixer (skillNames deny-list test)) · user

- Use the renamed skill levels everywhere; never the old slider labels such as 'Toddler' or 'Pro'.
- Source: U034, 18 Dec; U035, 18 Dec; U046, 18 Dec; U050, 18 Dec (also: realistic-cutting brief ADDED REQUIREMENTS ladder names; standing-rules note skill-ladder-no-gating; build order skill-name copies table (design notes, not in repo)). 'Remember that we re-named the skill levels'.
- Check: No 'Toddler', 'Kid', 'Grown-up', 'Crafter' or 'Pro' skill label in UI, code comments or tests.
- Evidence: The UI shows only the five ladder names: the stops and the Skill slider ends read model/skill.ts (LookSections.tsx:12,20,180-185; CuttingMat.tsx:1017). Tests: 'the skill stops are the five ladder names in order, nothing else' (uiTextPanels.test.ts:86-92, which bans Novice, Beginner, Expert, Pro and Crafter in panel text), 'has five named levels, Daycare to God-like, evenly spaced' (skill.test.ts:8-13, which bans Toddler, Pro and the dropped names inside SKILL_LADDER), and app/scripts/cut-usability.mjs:39 flags old names in UI text; commit 8ec6e3d. Missing: the old words survive in code comments and test names: model/types.ts:76 ('0 = toddler with safety scissors ... 1 = professional'), cut/context.ts:9, cut/snips.ts:6, cut/burned.ts:13, cut/region.ts:62, render/imperfections.ts:57, model/skill.ts:9 and :71, and the Daycare tooltip text in skill.ts:42 begins 'A toddler:'. Test names still say 'pro scissors keep the requested average margin' (cut.test.ts:62), 'kids leave a wider, uneven margin; pros an even one' (cut.test.ts:119), 'pro scissors / knife follow letter bowls at margin 0' (local.test.ts:150) and describe 'pro scissors' (local.test.ts:188). No repo-wide deny-list test exists yet.
- Note: Checked 18 Dec: Several of the 'toddler' comments describe the research index (0 = toddler .. 1 = expert), not the ladder, but the check bans the word in code comments too. The UI follow-up already rewords the skill.ts tooltip in the working tree; that is not committed.

**SKL-36 · Skill names live in one table** — *Partly met* (owner: build order) · deduced

- Skill level names exist in exactly one table (`model/skill.ts`) and every UI string reads them from there; the old 'Toddler'/'Pro' labels and duplicated name lists are removed.
- Source: Deduced from U034 (18 Dec); U050 (18 Dec); build order: build_plan D6; build-order decision 6, 16; work log 7 §3 (`CuttingMat.tsx:1079`); work log 8 §2 (SKILL_STOPS); contact design §6.1 one table; contact design §11.4 M11; contact design brief ui-mixer `skillNames.test.ts`: Names changed twice; copies drift.
- Check: `skillNames.test.ts`: no skill-name literal outside `model/skill.ts`; grep finds no 'Toddler'/'Pro' labels.
- Evidence: `app/src/model/skill.ts` single name table (SKILL_CHIPS, skillName). Missing: `app/src/ui/kit/KitGallery.tsx:67` and `app/src/ui/kit/galleryMain.tsx:91` hardcode ['Daycare','God-like']; the hint at `app/src/ui/panels/LookSections.tsx:132` hardcodes names; the skillNames test is ui-mixer W3 (build order D6).
- Note: Dropped names now include Preschool, Elementary school, Middle school, Scrapbook club regular and Paper engineer (U050). Replaces: CuttingMat 'Toddler'/'Pro' end labels.

**SKL-37 · One shared ladder, no second ladder** — *Partly met* (owner: build order) · deduced

- One shared skill ladder in `app/src/model/skill.ts` feeds the master skill slider, every per-category mixer channel, the cutting mat and the UI craft level; no second ladder is created.
- Source: Deduced from U050 (18 Dec); standing-rules note skill-ladder-no-gating; build-order decisions items 16, 20 (design notes, not in repo); build-order decision 20: Several ad-hoc ladders (SKILL_STOPS, skillName copies) drifted out of date.
- Check: Code search: all skill names and stops import from `model/skill.ts`.
- Evidence: `app/src/model/skill.ts` imported by `app/src/ui/ai/CuttingMat.tsx:13` and `app/src/ui/panels/LookSections.tsx:12`. Missing: Master slider, mixer channels and UI craft do not exist yet; the wave-1 model-mixer brief still ports a 10-stop ladder (build-order decision 20 patch not applied), a risk of a second ladder.
- Note: Replaces: build_plan/model-mixer brief: port a ladder from the contact contract with 10 stops.

**SKL-38 · Ladder to research-index mapping** — *Met* · deduced

- The research skill index maps to the ladder by population: research 0 (toddler) = Daycare 0, 0.25 (age 5) = Kindergarten 0.25, 0.75 (ordinary adult) = Weekend crafter 0.5, 1 (expert) = Master paper artist 0.75; God-like 1 = research 1 plus the beyond-human and beyond-physics ramps.
- Source: Deduced from U050 (18 Dec); `app/src/model/skill.ts` RESEARCH_KNOTS, ladderToResearch; standing-rules note skill-ladder-no-gating; `PAPER_MECHANICS.md` §1.3 'Re-key to the ladder'; build order: integration context OVERRIDE five levels; build-order decision 19: Hand-precision data are indexed by who is cutting; the five-level ladder (U050) must reuse them consistently in every tool.
- Check: `skill.ts` unit test: ladderToResearch(0.25) = 0.25, (0.5) = 0.75, (0.75) = 1; every generator converts through this one function.
- Evidence: `app/src/model/skill.ts` RESEARCH_KNOTS [[0,0],[.25,.25],[.5,.75],[.75,1],[1,1]], ladderToResearch, researchToLadder; test 'places the research anchors by who is cutting and round-trips below God-like' (`skill.test.ts`).
- Note: `PAPER_MECHANICS.md` still prints the 10-level names; the code is the source of truth. The mapping exists but no pipeline uses it yet (SKL-40, SKL-41). Replaces: SKL-39 (Ten-level research mapping); `PAPER_MECHANICS.md` and insights_contact mapping to the 10-level ladder (Kindergarten 0.24, Elementary school 0.36, Weekend crafter 0.60, Master paper artist 0.90); 10-level ladder (Daycare, Preschool, Kindergarten, Elementary school, Middle school, Weekend crafter, Scrapbook club regular, Paper engineer, Master paper artist, God-like) and every '.9 = Master', '.6 = Weekend crafter', '.24 = Kindergarten'.

**SKL-40 · Ladder converted at a single point** — *Met* (owner: none) · deduced

- Skill is stored on the ladder (0..1, five named levels) inside the model and converted to the research index at a single point where it leaves the model; every non-UI read of the cut skill goes through that conversion.
- Source: Deduced from U046 (18 Dec); U050 (18 Dec); build order: build_plan D18; build-order decision 16; contact design §6.1 two scales (D21); contact design context OVERRIDE (FIVE skill levels): UI shows ladder names while physics is tuned on the research index; mixing units would put wrong values in shaders.
- Check: A code search after W3: every non-UI cut.skill read goes through ladderToResearch, makerRenderValues or cardEdgeSkill.
- Evidence: Style skills are stored on the ladder (model/styleIds.ts STYLE_SKILL, model/styles.ts) and every non-UI reader converts with ladderToResearch where the value leaves the model: cut/index.ts:84 (skillScales, scale.ts:204-207), Renderer.ts:972 (u_skill), build/shapes.ts:626 and fonts/paperFonts.ts:711, while imperfections() takes the ladder value and converts inside (imperfections.ts:60); MASTER_LEVEL is 0.75 (model/skill.ts). model/__tests__/cutSkillReads.test.ts pins it ('no raw cut.skill read outside cut/', 'the research-calibrated readers convert', 'every style keeps its pre-ladder cut look once converted') and passes on HEAD (0f93b40).
- Note: Checked 18 Dec: The conversion is one function at five reader sites (D18), not one call site. makerRenderValues and cardEdgeSkill from the model-mixer do not exist yet; the card uses CARD_EDGE_SKILL 0.475 (Renderer.ts:51). The old 'Missing' text is stale.

**SKL-41 · Cut skill converted once in the pipeline** — *Met* (owner: none) · deduced

- The cut skill stored on a piece is a ladder value and is converted to the research index exactly once in the cut pipeline; research-calibrated tables take the research value and the beyond-human scale removes gross mistakes and hand jitter toward God-like.
- Source: Deduced from U046 (18 Dec); U048 (18 Dec); realistic-cutting brief ADDED REQUIREMENTS: One conversion point avoids double conversion.
- Check: `cut/index.ts` converts with ladderToResearch; no other cut file converts.
- Evidence: cutPiece converts once: skillScales(cut.skill) at cut/index.ts:84 gives the research index, beyondHumanScale and beyondPhysicsScale (scale.ts:204-207) and puts them in the ToolContext (index.ts:141-146) and the scissors plan (:118-125); every tool then reads ladder, r, human and physics through toolSkill and row (toolRegion.ts:194-214), mistake and jitter rows times beyondHumanScale and physical rows times beyondPhysicsScale (scale.ts:170-191). scale.test.ts 'skill scales of a cut' and 'row kinds: God-like follows from Master' pin it, and tools.test.ts 'God-like: no mistakes at all' passes on HEAD (0f93b40).
- Note: Checked 18 Dec: Literal check 'no other cut file converts' is not strictly true: scissors.ts:552 (planFromRings, test-only entry) and laser.ts:81 (laserSetupLite) call ladderToResearch, but on a ladder argument, never on an already converted value, so there is no double conversion.

**SKL-42 · God-like scales in the skill model** — *Partly met* (owner: build order: W1 model-mixer (God-like and Materials rows), W3 M2 (peel care), W4 glue-build, W5 glue-wet) · deduced

- God-like has no gross mistakes and no hand jitter (beyondHumanScale(1) = 0) and multiplies each tool's and material's physical limits (minimum radius, kerf, char width, tear fibre wander, grain deflection, laser registration, thickness variation, print resolution) by 0.75 (beyondPhysicsScale(1)), while the tool's material character stays recognisable.
- Source: Deduced from U046 (18 Dec); U048 (18 Dec); `app/src/model/skill.ts` beyondHumanScale, beyondPhysicsScale, GOD_LIKE_PHYSICS; standing-rules note skill-ladder-no-gating; build-order decisions items 14, 17 (design notes, not in repo): U048: 'no mistakes... slightly better than physically possible'. This is the committed numeric form.
- Check: `skill.ts` tests: beyondHumanScale(1) = 0, beyondPhysicsScale(1) = 0.75, both 1 at ≤0.75; every generator applies them.
- Evidence: The scales exist and are pinned: model/skill.ts:89 beyondHumanScale, :91 GOD_LIKE_PHYSICS = 0.75, :97 beyondPhysicsScale. Tests: 'God-like: no mistakes, and slightly better than the tool physically allows; Master paper artist unchanged' (skill.test.ts:25) and 'row kinds: God-like follows from Master' (cut/scale.test.ts:50-54: beyondHumanScale(1) = 0, beyondPhysicsScale(1) = 0.75, both 1 at Master); the scale.test.ts and tools.test.ts God-like tests pass today. Every cut tool applies them: skillScales (scale.ts:204-207) feeds the ToolContext, skillRow kinds (scale.ts:170-191), toolRegion.ts:149-158, plan.ts:89-124, snips.ts:188-192, and torn, burned, knife, folded, decorative and laser all read physics. tools.test.ts:145 'God-like: no mistakes at all' holds for knife, torn, burned, folded, pinking, deckle and laser, and scissors gate G7 (45 of 45 pass) shows 0 tags, bites and accidental slits; commit 0f93b40. Missing: nothing outside cut/ calls either scale (only ladderToResearch is used in build/shapes.ts, fonts/paperFonts.ts, render/Renderer.ts and render/imperfections.ts), so glue, pressing, placing, paper thickness variation and print resolution have no God-like rule. The burned char width also stays at its Master value (burned.ts:396, a fixed-habit row), so not every physical limit is x0.75.
- Note: Checked 18 Dec: Stale wording: 'nothing outside skill.ts uses the scales, so God-like cuts still make mistakes' is no longer true for cuts. The glue, pressing and placing part is build-order decision 17 and belongs to the mixer and glue waves.

**SKL-44 · No skill gating of anything** — *Met* · user

- All tools are available at every skill level; skill never gates a tool or feature.
- Source: U034, 18 Dec (also: contact design §6.1; contact design §11.4 M11; contact design brief ui-mixer `noGating.test.ts`; standing-rules note skill-ladder-no-gating; UI design §5.1, gate A5). 'While it doesn't make sense logically, all tools should be available for all skill levels. Anything else just becomes messy'.
- Check: At Daycare and at God-like, every tool, material and feature can be picked; nothing is hidden or disabled by skill.
- Evidence: `app/src/ui/panels/LookSections.tsx:113-120` every CUT_TOOLS chip, none disabled; `app/src/ui/ai/CuttingMat.tsx:978` every tool offered; commit 8ec6e3d.
- Note: Also recorded as: "No tool, paper, glue or option is disabled, hidden or swapped by skill anywhere in the UI or styles; look thresholds inside generators are allowed." No test guards it yet (SKL-45).

**SKL-45 · Standing no-gating test** — *Planned* (owner: build order) · deduced

- Every tool is enabled in all three editing modes at every skill level (modes are not skill levels), checked by a standing noGating test in every later wave.
- Source: Deduced from U034 (18 Dec); build order: build_plan D6: No gating applies to modes and skill alike.
- Check: `noGating.test.ts` and M4's E-gate: every tool enabled in 3 modes × every ladder stop.
- Evidence: build order D6 noGating test from ui-mixer W3 as a standing gate (design notes, not in repo). Missing: Not built.
- Note: The D6 wording '3 modes x 10 ladder stops' must become 5 stops. Replaces: build_plan D6 wording '3 modes × 10 ladder stops' (ladder is now 5 levels).

**SKL-46 · Skill sets material quality** — *Planned* (owner: build order) · user

- Skill level also sets the quality of the materials used.
- Source: U049, 18 Dec. It sets the grade of the chosen material (paper, print, glue, blades), never swaps the chosen type.
- Check: Moving skill changes material quality while the chosen paper type, glue and tool stay the same.
- Evidence: build-order decisions 18, 20 (design notes, not in repo); render-defaults design C.6 (design notes, not in repo); print-adjust context routes material quality to a Materials channel (design notes, not in repo). Missing: No design; the wave-1 model-mixer brief is not patched.
- Note: The developer added a 'Materials' channel to the skill mixer.

**SKL-47 · Material quality along the ladder** — *Planned* (owner: build order) · deduced

- Material quality along the ladder: Daycare = cheap, thin, uneven paper and a streaky home print; Weekend crafter = decent office or craft supplies; Master paper artist = archival, perfectly uniform stock and a pro print; God-like = flawless, slightly better than a real material allows.
- Source: Deduced from U048 (18 Dec); U049 (18 Dec); build order: integration context ADDED REQUIREMENT materials: Anchors for tuning the Materials channel.
- Check: Renders at the four anchors reviewed against this description.
- Evidence: build-order decision 18 (design notes, not in repo). Missing: No design.

**SKL-48 · Skill sets glue grade and blade sharpness** — *Planned* (owner: build order) · deduced

- Skill sets glue grade (cheap sticks that dry lumpy, lose tack or wrinkle thin paper at low skill; even, acid-free adhesive at high skill) and tool sharpness (blunt safety scissors or a dull blade with chewed or snagged edges at low skill; fresh sharp blades at high skill; a poorly set-up laser).
- Source: Deduced from U049 (18 Dec); build order: integration context ADDED REQUIREMENT materials: Concrete list for glue and tool quality.
- Check: Low-skill glue shows lumps/wrinkling; low-skill scissors show chewed edges.
- Evidence: build-order decision 18 (design notes, not in repo); realistic-cutting brief: materials quality: blunt scissors, dull blade (design notes, not in repo). Missing: Glue grade not designed. The tool-sharpness part is designed in the realistic-cutting final design (blunt safety scissors at Daycare to a fresh blade at Master paper artist, with one override point for the future Materials channel) but not built.

**SKL-49 · Material-quality effects subtle, never blurry** — *Planned* (owner: build order) · deduced

- Material-quality effects are subtle at middle skill, never blurry, and feed the existing paper, print and glue models through parameters (existing uniforms) rather than new shaders where possible.
- Source: Deduced from U039 (18 Dec); U049 (18 Dec); build order: integration context ADDED REQUIREMENT materials; build-order decision 18: Defaults must stay usable and render-piece is at its compile cap.
- Check: Default renders at Weekend crafter reviewed; no new PIECE_FS program added for materials.
- Evidence: build-order decision 18 (design notes, not in repo). Missing: No design.

**SKL-50 · UI looks more professional with skill** — *Designed* (owner: build order: L1-L3, UI design) · user

- Changing the skill level makes the UI itself look more or less professionally made.
- Source: U019, 18 Dec. Higher skill gives a neater, more professional UI craft.
- Check: Moving skill from Daycare to God-like visibly changes the UI's craft (wonky to neat).
- Evidence: UI design §5 (design notes, not in repo). Missing: UI craft by skill.

**SKL-51 · UI craft follows the card's master skill** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- The UI's craft level is the open card's effective master skill on the ladder, unless the user fixes it in View ▸ App look ('Made by the card's maker' by default, or 'Always made by' a chosen level); per-piece skill fields never change it.
- Source: Deduced from U019 (18 Dec); U037 (18 Dec); UI design §5.1; work log 7 §3 (uidesign context, contact O12); build order: build_plan D13 (contact O12); contact design §7 (D18); contact design context ADDED REQUIREMENT (UI signal): 'Changing the skill level should also update the UI to be more professional.'
- Check: Change master skill: UI look follows; with a fixed level it does not.
- Evidence: UI design §5.1 (design notes, not in repo); contact design §7 (D18) (design notes, not in repo). Missing: App look setting and master-skill signal.
- Note: The design's list of ten ladder names is superseded by the five-level ladder (U050). makerSignal source 'card'/'fixed'.

**SKL-52 · UI craft can be pinned; no-card fallback** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- The UI look follows the open card's maker skill by default and can be pinned to a fixed level as an app preference; with no card open it uses the last card's value, else a default level.
- Source: Deduced from contact design §7; contact design open questions O12: Serves U019.
- Check: UiSkillPrefs source 'card' | 'fixed'; switching cards changes the UI look; pinning stops it.
- Evidence: UI design §5.1 (design notes, not in repo); contact design §7, O12 (design notes, not in repo). Missing: Pinned level and no-card fallback.
- Note: The final UI design sets the no-card default to Master paper artist 0.75 (DEFAULT_UI_SKILL) and makes Weekend crafter 0.5 match today's look (TODAY_LOOK_SKILL), on the five-level ladder (U050). Contact O12 is deferred in build order D13; the UI design covers it. Replaces: SKL-53 (No card open uses Paper engineer).

**SKL-54 · UI craft from child-made to God-like** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- At Daycare the UI looks made by a small child (chunky scissor cuts with snip notches, crooked pieces, lots of tape, marker labels, fingerprints and glue smudges on big sheets, jerky stop-motion); at God-like it is knife-cut, square, pressed flat, held by hidden adhesive or neat photo corners, with smooth motion, but still visibly paper.
- Source: Deduced from U019 (18 Dec); UI design §0, §5.2-§5.3: Defines the two ends of the skill-driven UI.
- Check: Kit gallery snapshots at each level.
- Evidence: UI design §0, §5.2-§5.3 (design notes, not in repo). Missing: Daycare to God-like UI craft.

**SKL-55 · UI craft knobs monotonic with skill** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Every UI craft knob changes monotonically with skill, and today's UI look is the Weekend crafter level (all multipliers 1 there).
- Source: Deduced from U019 (18 Dec); UI design §5.2-§5.3, D4: Smooth, predictable change with skill.
- Check: `craft.test.ts`: knobs monotonic, multiplier 1 at Weekend crafter.
- Evidence: UI design §5.2-§5.3, D4 (design notes, not in repo). Missing: Monotonic craft knobs.
- Note: Design anchors use the old values 0.60 (Weekend crafter) and 0.80 (Paper engineer, no-card default); re-anchor on the five-level ladder.

**SKL-56 · Labels keep their font at every craft** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Label lettering never changes font, size or letter spacing with craft; low craft adds only marker mottle, a slight tilt and baseline offset and a heavier stroke.
- Source: Deduced from U019 (18 Dec); UI design §5.6 D11: No layout shift when skill changes.
- Check: Gate H2; snapshots.
- Evidence: UI design §5.6 D11 (design notes, not in repo). Missing: Label lettering rule.

**SKL-57 · UI tape follows skill** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Tape on UI panels and dialogs follows skill: lots of crooked tape at Daycare, fewer neat square strips at higher levels, hidden adhesive and paper photo corners on dialogs at the top.
- Source: Deduced from U019 (18 Dec); UI design §5.3.1: 'Lots of tape' at low skill, professional at high.
- Check: Tape plan ids stable; snapshots per level.
- Evidence: UI design §5.3.1 (design notes, not in repo). Missing: UI tape by skill.

**SKL-58 · Some UI geometry fixed at every craft** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Some UI geometry is fixed at every craft level: the card maker's desk, the viewport selection frame and handles, slider knob positions, text in inputs, and the crash screen.
- Source: Deduced from UI design §5.5, §2.5: Precision-critical parts must not wobble with skill.
- Check: data-craft-geometry='fixed' elements unchanged across craft levels.
- Evidence: UI design §5.5, §2.5 (design notes, not in repo). Missing: Fixed geometry list.

**SKL-59 · Low-craft UI edges follow the grain** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- At low craft, UI paper edges along the paper's grain run straighter and edges across it are rougher.
- Source: Deduced from U020 (18 Dec); UI design §2.3; UI design context ADDED NOTE anisotropy: Paper is anisotropic, also in the UI.
- Check: Snapshot at Daycare shows grain-dependent edges.
- Evidence: UI design §2.3 (design notes, not in repo). Missing: Grain-dependent UI edges.

**SKL-60 · Pointer look depends on skill** — *Designed* (owner: build order: L1-L3, UI design) · user

- The mouse pointer's look depends on the skill level.
- Source: U037, 18 Dec.
- Check: Changing skill changes the cursor (e.g. a chunky crayon-like pointer at Daycare, a fine precise one at God-like).
- Evidence: UI design §7 (design notes, not in repo). Missing: Skill-dependent pointer.

**SKL-61 · One cursor module owns pointers** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- One cursor module owns every mouse pointer in the app; no other code sets a literal cursor (except 'none', 'inherit' and the crash screen).
- Source: Deduced from U037 (18 Dec); UI design §7.1: 81 cursor declarations in 13 files had to follow skill.
- Check: Source scan T7.
- Evidence: UI design §7.1 (design notes, not in repo); today: `app/src/ui/viewport/viewport.css:3-7` set literal cursors. Missing: One cursor module.

**SKL-62 · Every pointer kind at every level** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Every pointer kind the app uses (27: arrow, hand, grab, grabbing, move, text, crosshair, resize directions, rotate, help, zoom-in, not-allowed, progress, cell, scissors, knife, tape, shape, glue, glitter, eraser, eyedropper) exists for every skill level, theme and size.
- Source: Deduced from U037 (18 Dec); UI design §7.2: 'The look of the mouse pointer should depend on the skill level.'
- Check: `cursors.test.ts` existence check.
- Evidence: UI design §7.2 (design notes, not in repo). Missing: Pointer set for every kind, level, theme and size.
- Note: Design used 10 steps; the five-level ladder supersedes the step count.

**SKL-63 · Pointers range from crayon to precise** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Pointers range from a chunky, wobbly crayon drawing with blunt safety scissors at Daycare to a crisp, precise pointer with precision scissors at God-like, drawn in the active theme's colours.
- Source: Deduced from U037 (18 Dec); UI design §7.2; UI design context ADDED REQUIREMENT cursor: Defines the cursor ladder's ends.
- Check: Cursor sheet ?cursors=1 per theme.
- Evidence: UI design §7.2 (design notes, not in repo). Missing: Crayon-to-precise pointers.

**SKL-64 · Pointer hotspot exact at every skill** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- The pointer hotspot is exact and identical at every skill, size and theme: wobble is zero at the tip, the ink edge touches the hotspot within 0.25 px, a click lands within 0.5 px of the drawn tip at device scale 1 and 2, and hit-testing never uses the drawing.
- Source: Deduced from U037 (18 Dec); UI design §7.3; UI design context (precision is never compromised): A wobbly pointer must never make clicking imprecise.
- Check: `cursors.test.ts` hotspot checks; interaction test I8.
- Evidence: UI design §7.3 (design notes, not in repo). Missing: Exact hotspot gate.

**SKL-65 · Real CSS cursors with a halo** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Pointers are real CSS cursors (no DOM-drawn cursor, so no added latency), with a halo so they are visible on light and dark card areas and every desk.
- Source: Deduced from U037 (18 Dec); UI design §7.4; UI design context; work log 7 §3 (uidesign context: cursor by skill): DOM cursors lag behind the hardware pointer.
- Check: Visual check on light/dark cards in all themes.
- Evidence: UI design §7.4 (design notes, not in repo). Missing: CSS cursors with halo.

**SKL-66 · Pointer sizes and build budget** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Pointer sizes are Normal 32, Large 48 and Extra large 64 CSS px with high-DPI images (max 128 px), each data URL ≤ 4 KB, and a cursor set builds in ≤ 8 ms in idle time.
- Source: Deduced from U037 (18 Dec); UI design §7.5, §8 gate T8: Browser cursor size limits and performance.
- Check: `cursors.test.ts` size and URL checks.
- Evidence: UI design §7.5, gate T8 (design notes, not in repo). Missing: Sizes and build budget.

**SKL-67 · Pointer swaps once per skill change** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- The pointer swaps once per skill change, at the midpoint of the UI wave; there are no animated cursors.
- Source: Deduced from U037 (18 Dec); UI design §7.6, D12: CSS cursors cannot tween; several swaps would flicker.
- Check: Wave trace shows one cursor change.
- Evidence: UI design §7.6, D12 (design notes, not in repo). Missing: One swap per skill change.

**SKL-68 · Hand-made pointer setting and size** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- App look settings offer 'Hand-made pointer' (on by default; off uses the system pointer) and a manual pointer size, since the OS large-cursor setting cannot be detected.
- Source: Deduced from U037 (18 Dec); UI design §7.7, §5.1; work log 7 §3 (uidesign context): Accessibility and choice.
- Check: View ▸ App look menu items; turning off shows system cursors.
- Evidence: UI design §7.7, §5.1 (design notes, not in repo). Missing: Hand-made pointer setting and size.

### Superseded in SKL

- **SKL-04 · Five or six mixer channels** (deduced) — superseded by SKL-05. Was: The skill mixer has a master fader plus category faders: Cutting (with a detail level), Gluing, Pressing, Placing and Tidiness. Source: work log 7 §5 (contact design); contact design §6.2 (D12); contact design open questions O3, O14. Note: A Materials channel was added later (U049); not in the work logs. Extended by the user's material-quality request (U049): a seventh Materials channel. The peel design also recommends a Peeling channel (mark design A1).
- **SKL-08 · Peeling care from a Peeling channel** (deduced) — superseded by SKL-07. Was: Peeling care comes from the skill mixer's resolved channels: a Peeling channel if one exists, otherwise the Cutting channel, otherwise the piece's cut skill, plus ±0.15 seeded jitter; drag speed is never used. Source: mark design §2.7; mark design §8 A1; mark design open questions Q15. Note: The peel design recommends a seventh 'Peeling' channel; until then Cutting is used.
- **SKL-28 · Named levels from pre-school to God-like** (user) — superseded by SKL-34. Was: Skill levels have names that run from pre-school through elementary and design student up to God-like. Source: U034, 18 Dec. Note: The example names were superseded by U035, U036 and U050 (five levels).
- **SKL-32 · Paper engineer instead of Art teacher** (user) — superseded by SKL-34. Was: Use 'Paper engineer' as a level name instead of 'Art teacher'. Source: U036, 18 Dec.
- **SKL-33 · Ten-level skill ladder** (deduced) — superseded by SKL-34. Was: Skill ladder of 10 named levels: Daycare 0, Preschool .12, Kindergarten .24, Elementary school .36, Middle school .48, Weekend crafter .60, Scrapbook club regular .70, Paper engineer .80, Master paper artist .90, God-like 1.00. Source: work log 7 standing constraints; work log 8 §2; standing-rules note skill-ladder-no-gating (earlier version); contact design §6.1; contact design open questions O18. Note: Superseded by U050 (drop half the names): five levels Daycare 0, Kindergarten .25, Weekend crafter .5, Master paper artist .75, God-like 1 (`app/src/model/skill.ts`). Superseded by U050 ('Drop half of them'): five levels Daycare 0, Kindergarten 0.25, Weekend crafter 0.5, Master paper artist 0.75, God-like 1.
- **SKL-39 · Ten-level research mapping** (deduced) — superseded by SKL-38. Was: Ladder values map to research skill as .24 to .25, .36 to .5, .6 to .75 and .9 to 1. Source: work log 8 §2 (contact design ladderToResearch). Note: Superseded by the five-level ladder (U050): `skill.ts` maps research 0 to Daycare, .25 to Kindergarten, .75 to Weekend crafter, 1 to Master paper artist.
- **SKL-43 · God-like halves a master's mistakes** (deduced) — superseded by SKL-42. Was: God-like equals research skill 1 with gross mistakes halved (×0.5). Source: work log 7 §5 (contact design); contact design §6.1 (D22); contact design open questions O15. Note: Superseded by U048 (no mistakes, slightly better than physically possible): `skill.ts` beyondHumanScale to 0 and beyondPhysicsScale 0.75 at God-like. Superseded by U048: God-like has no mistakes and is slightly better than physically possible.
- **SKL-53 · No card open uses Paper engineer** (deduced) — superseded by SKL-52. Was: With no card open, the UI uses the Paper engineer level (0.80). Source: work log 7 §3 (contact O12). Note: Superseded: Paper engineer is no longer a level after U050; a new no-card default from the five-level ladder is needed. Contact design §7 still names the removed 'Paper engineer 0.80' level as the fallback.

**SKL-69 · The default skill in the Style tab is the card-maker mixer's overall skill when the mixer lands** — *Designed* (owner: piece defaults build job) · deduced

- The project default skill and the mixer's master fader are the same quantity: when the mixer is built, the master reads and writes it (the attachment type stays a default of its own, because skill never swaps the chosen type), and a piece's Custom skill is what replaces its Cutting channel.
- Source: Deduced from U065 and U014 (18 Dec): one overall skill, not two.
- Check: The model-mixer brief carries the note; after that job, one overall skill control exists and the Follow or Custom rows still work.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

## Paper (PAP)

Paper types and how they look: texture, imperfections, light passing through, grain, thickness, and the quality of paper and print. 55 requirements (20 met, 13 partly met, 4 designed, 17 planned, 1 superseded).

**PAP-01 · Paper types incl. the five named** — *Met* · user

- The user can set the paper type or effect of pieces, including at least thick paper, glossy paper, photo paper, magazine paper and newspaper.
- Source: U001, 17 Dec. The list ends in 'etc.', so more types are welcome.
- Check: The paper picker offers these five types (and more), and each renders visibly differently.
- Evidence: `app/src/model/papers.ts:9-123` (cardstock, glossy-photo, matte-photo, magazine, newspaper and 11 more); `app/src/ui/panels/LookSections.tsx:207-213` ('Printed on' chips); `app/src/ui/panels/StylePanel.tsx:122`; `app/src/render/Renderer.ts:1619-1622` (per-paper shading parameters); commit 2ff6a37.
- Note: User requirement U001.

**PAP-02 · Sixteen paper types** — *Met* · deduced

- Sixteen paper types: cardstock, construction, printer, glossy photo, matte photo, magazine, newspaper, kraft, cardboard, tissue, watercolour, foil, glitter, vellum, wrapping and parchment.
- Source: Deduced from work log 1 §3 (PaperTypeId): Extends U001's list (thick, glossy, photo, magazine, newspaper) from research.
- Check: Paper picker lists the sixteen; papers harness scene renders each.
- Evidence: `app/src/model/types.ts:32-48` (16 PaperTypeId values); `app/src/model/papers.ts:9-123`; `app/src/harness/scenes/render.ts:379-392` (papers scene renders each type).

**PAP-03 · Print modes** — *Met* · deduced

- Print modes: auto, inkjet, photo, halftone, newsprint, photocopy, riso, posterize, silhouette and none.
- Source: Deduced from work log 1 §3; work log 2 §3; work log 7 §3: How the picture is printed on the paper, from print research.
- Check: Print chooser lists each mode; each renders differently.
- Evidence: `app/src/model/types.ts:62-72`; `app/src/ui/panels/LookSections.tsx:59-70, 222-232`; `app/src/render/shaders/piece.ts:219-300` (a branch per print mode); `app/src/render/shaders/paper.ts:270-398` (print models).

**PAP-04 · Silhouette print mode** — *Met* · deduced

- The silhouette print mode prints nothing (the piece is plain paper cut to the subject's outline), and the silhouette style uses it for image-filled shapes too.
- Source: Deduced from work log 2 §3; work log 3 §5 item (j): Needed for the silhouette style; the photo showed through on shapes.
- Check: Silhouette style: no photo visible on any piece.
- Evidence: `app/src/render/shaders/piece.ts:229-231` (silhouette prints nothing); `app/src/model/styles.ts:323-335` (silhouette style; shapes use printMode silhouette); `app/src/render/Renderer.ts:1468-1473`; commit 6d15ec5.
- Note: `styles.ts` has uncommitted edits by the render-defaults job; the silhouette entries are unchanged.

**PAP-05 · Posterize in a perceptual colour space** — *Met* · deduced

- Posterize reduces colours in a perceptual colour space (OKLab).
- Source: Deduced from work log 2 §7 (round 2 render); work log 3 §3 (PRINT OKLab posterizeC): Perceptual posterizing gives even-looking colour steps (cartoon style).
- Check: Code review; posterize harness scene.
- Evidence: `app/src/render/shaders/paper.ts:363-398` (linToOklab, posterizeC quantised in OKLab); `app/src/render/shaders/piece.ts:234-268`.

**PAP-06 · More paper surface texture** — *Met* · user

- The paper shader shows more surface texture.
- Source: U002, 17 Dec.
- Check: Close-ups of each paper type show fibre and surface texture comparable to real plain-paper photos.
- Evidence: `app/src/render/shaders/paper.ts:50-128` (paperSurf, paperForm); `app/src/model/papers.ts:144-223` (PAPER_SURFACES per paper); `app/src/render/shaders/finish.ts:354-369` (formation bake); `app/src/ui/panels/scene/ScenePanel.tsx:560` (Paper texture slider); commit c535f82; work log 5: star patch SD gates met for printer 1.57 and kraft 5.89.
- Note: User requirement U002.

**PAP-07 · Texture contrast matches real photos** — *Partly met* (owner: build order: paper-texture gates with render-realism-a) · deduced

- At scale 1 the flat-patch luminance standard deviation of each paper's texture falls in its measured band: construction 3.3-4.3, kraft 5.5-7.5, newsprint 3.2-4.2, printer 1.5-2.4, parchment 5-7 and glossy below 1 (8-bit levels).
- Source: Deduced from paper design review checklist (texture); paper design plan §1A; work log 4 §5 (design findings); work log 5 §5 (star patch SD gates): Serves U002 ('paper doesn't look realistic enough ... texture').
- Check: Texture gate per paper type on flat swatches.
- Evidence: `app/src/model/papers.ts:144-149` (calibrated on real photos: construction \~3.7, kraft \~6.5, newsprint \~3.7, printer \~2); work log 5: printer 1.57 and kraft 5.89 in band; parchment 3.9. Missing: Parchment SD 3.9 is below its 5-7 band; construction, newsprint and glossy have no recorded measurement; there is no texture gate in the repo.
- Note: Realism-a W5 gate RG8 covers construction formation only.

**PAP-08 · Formation visible when zoomed out** — *Partly met* (owner: build order: paper-texture gates with render-realism-a) · deduced

- Paper formation (fibre clouds) stays visible down to view scale 0.35, with construction paper's coarse standard deviation ≥ 1.8 at scale 0.5.
- Source: Deduced from paper design review checklist: Serves U002 at normal zoom levels.
- Check: Texture gate at scales 0.35 and 0.5.
- Evidence: `app/src/render/shaders/paper.ts:101-128` (mipmapped formation taps, tile 8 x formMm); `app/src/render/shaders/piece.ts:307-308`. Missing: No measurement at view scale 0.35 or 0.5 on record (construction coarse SD >= 1.8).

**PAP-09 · Texture keeps the average colour** — *Partly met* (owner: build order: paper-texture gates with render-realism-a) · deduced

- Paper texture is mean-preserving: it changes a sheet's average colour by at most 1 level (2.5 for kraft, cardboard and parchment).
- Source: Deduced from paper design review checklist: Serves U002 without changing the user's chosen colours.
- Check: Mean colour of a textured swatch vs untextured.
- Evidence: `app/src/model/papers.ts:177-182` (texture mean-preserving; 'tone' factor); `app/src/render/shaders/piece.ts:309-324` (inclusions normalised to keep the base colour). Missing: No measured mean-colour check. The 'tone' factors shift the average on purpose (construction x1.006, kraft x0.989, newspaper x0.997; `papers.ts:204, 212, 213`); construction's +0.6 % may exceed the 1-level limit.

**PAP-10 · Formation via Kubelka-Munk mixing** — *Met* · deduced

- Paper formation (cloudiness) uses Kubelka-Munk mixing and a second baked texture.
- Source: Deduced from work log 4 §5 (paper design plan): Design choice to answer U002 (more texture, slight imperfections).
- Check: Code review of the paper shaders; papers scene.
- Evidence: `app/src/render/shaders/paper.ts:25-26` (u_paperTex2), 101-135 (paperForm, kmScale); `app/src/render/shaders/piece.ts:303-308`; `app/src/render/shaders/finish.ts:354-369`; commit c535f82.

**PAP-11 · Formation contrast scales with grammage** — *Planned* (owner: build order) · deduced

- Paper formation and mottle contrast scale as (80/gsm)^0.5 relative to printer paper (tissue 2.2×, newsprint 1.33×, 300 g/m² card 0.52×), and dyed construction paper's luminance CV at 1-4 mm is ≤0.8 % (target 0.5-0.8 %).
- Source: Deduced from U002 (17 Dec); `RENDER_REALISM.md` §2 (formation), §6 RG8; insights_render R-05 (research notes, not in repo): U002 asks for realistic paper texture and imperfections; Norman & Wahren 1973 formation law; today dyed CV is 1.3-2.2 %.
- Check: RG8 on 08/construction-paper ground truth; formation contrast ratios per paper.
- Evidence: build order D15 R-05 -> realism-a W5 (`papers.ts`), gate RG8 (design notes, not in repo). Missing: No grammage law in `papers.ts`; dyed CV is 1.3-2.2 % per the research.
- Note: Check whether the relief sum needs renormalising by 1/1.28. Replaces: `RENDERING.md` §5.2 formation ±2-5 % [est.].

**PAP-12 · Relief visible under soft light** — *Planned* (owner: build order) · deduced

- Paper relief stays visible under soft and scanner light through a cavity (occlusion) term, and the raking-light tooth spectrum has a band ratio (0.125 mm : 1 mm) of 5 ± 2 with magnitudes within 2× of 3.7 % / 0.72 %.
- Source: Deduced from U002 (17 Dec); `RENDER_REALISM.md` §1 item 10, §5 R-16, §6 RG9; insights_render R-16 (research notes, not in repo): Viewers read dark as deep under diffuse light (Langer & Bülthoff 2000); rough surfaces read as real more often (Rademacher 2001). Today printer tooth is 0.10-0.19 %.
- Check: RG9 on 14/raking-light coin-emboss ground truth (estimate the photo's light elevation first).
- Evidence: build order D15 R-16 -> realism-b W6 (`paper.ts` paperSurf), rc S2c W6 (u_surfHd), gates RG9/RG10 (design notes, not in repo). Missing: No cavity term; only the diffuse relief MTF exists (`app/src/render/shaders/paper.ts:22, 56-93`).
- Note: Needs one extra textureGrad tap; spend headroom freed by render-under first.

**PAP-13 · Slight paper imperfections** — *Met* · user

- The paper shows slight imperfections.
- Source: U002, 17 Dec.
- Check: Paper shows subtle unevenness (specks, small creases or waviness) that stays subtle on defaults.
- Evidence: `app/src/render/imperfections.ts:14` (DEFAULT_HANDLING 0.35), 52-133; `app/src/render/shaders/piece.ts:197-215, 453-491, 530-534`; `app/src/ui/panels/scene/ScenePanel.tsx:562` (Handling marks); test `render/__tests__/imperfections.test.ts`.
- Note: User requirement U002.

**PAP-14 · Handling marks wear control** — *Met* · deduced

- A 'Handling marks' amount (0-1) adds wear: sheet bow ±1.5-3 %, dye-lot shifts ±2 % (±0.5 % within a layer), dust, rubbed spots +1-3 %, ink chips, ink drift ±1-4 %, scratches and fingerprints on glossy and foil, and dents, varying ±3-6 % between pieces.
- Source: Deduced from paper design plan §1B; paper design synth (design/ synth_d_imperfections); work log 4 §5; work log 8 §3: Serves U002 ('imperfections of the paper') and U001 (hand-crafted look).
- Check: Per-effect unit tests; visual check at 0, 0.5, 1.
- Evidence: `app/src/render/imperfections.ts:52-133` (dust, scratches, fingerprints, dents, rubbed spots, ink chips, ink drift, bow, bend, dye lot); `app/src/model/papers.ts:229-261` (PAPER_IMPERFECTIONS per paper); `app/src/ui/panels/scene/ScenePanel.tsx:562` (Pristine <-> Well-loved after U064; was neat on the right); `sceneOps.ts:328-333`; tests `render/__tests__/imperfections.test.ts` 'dye lot: luma within +-6 %, mean 1 +- 0.3 % over 1000 sheets' and 'pieces of one sheet share the dye lot (within +-0.5 %)'.
- Note: In the Render tab it was labelled with neat on the right (U042); U064 turned it so that more handling is on the right (UI-96). Also recorded as: "Handling marks are a card-wide control ('Handling marks', Well-loved to Pristine)." Per-effect amounts are not re-measured against every band; the 'bow +-1.5-3 %' wording is unclear (code clamps the edge slope at 0.035).

**PAP-15 · Handling marks at 0 exactly off** — *Met* · deduced

- Handling marks at 0 are exactly off (bit-identical to no handling code).
- Source: Deduced from paper design review checklist: Serves U039 (clean defaults possible) and U042.
- Check: Pixel-identical render at handling 0.
- Evidence: `app/src/render/imperfections.ts:53-54`; `app/src/render/shaders/piece.ts:200, 531-534, 551-552` (terms exactly 0 at handling 0); test `render/__tests__/imperfections.test.ts` 'handling 0 is exactly IMPERF_OFF (bit-exact old render)'.

**PAP-16 · No stray brown spots by default** — *Met* · deduced

- Handling marks at the default amount show no stray faint brown spots (finding L11).
- Source: Deduced from work log 5 §5 (left open); work log 5 §7 (leftovers): Review finding; spots looked like dirt.
- Check: Papers scene at default handling: no brown spots.
- Evidence: `app/src/render/imperfections.ts:67-71`; `app/src/render/shaders/piece.ts:461`; test `render/__tests__/imperfections.test.ts` 'rubbed patches: nothing to see on a handled card (0.35), clear on a well-loved one (review L11)'; commit bbc5286.
- Note: Assigned to capture phase A leftovers.

**PAP-17 · Kids' pencil traces at low skill** — *Met* · deduced

- Kids' pencil traces show 0-2 mm inside the cut on about half the perimeter when cut skill is below 0.5.
- Source: Deduced from paper design plan §1B; paper design open questions (kids' trace toggle): Serves U001 (hand-crafted look) for low skill.
- Check: Visual check at skill 0.25 vs 0.75.
- Evidence: `app/src/render/imperfections.ts:75-85`; `app/src/render/shaders/piece.ts:467-481` (line 0-2 mm inside the cut, wandering, on part of the perimeter); test `render/__tests__/imperfections.test.ts` 'trace line only for dyed shapes / text cut at skill < 0.5'.
- Note: Whether it needs its own toggle was left as a user question. Tension with PAP-18 (pencil traces only in the kindergarten style); see contradictions. Needs handling > 0. RISK: the threshold compares look.cut.skill unconverted (`Renderer.ts:1406`). The render-defaults job's uncommitted ladder values (`app/src/model/styleIds.ts:38-50`: zine .4, rustic .425, cartoon .475, tissue .475) fall below 0.5, so those styles would start showing pencil traces unless the renderer converts the ladder to research (build order D18, rc S1 W3). Conflicts with PAP-18.

**PAP-18 · Pencil traces only in kindergarten style** — *Met* (owner: none) · deduced

- Pencil trace lines appear only in the kindergarten style.
- Source: Deduced from work log 4 §7 (design decisions): Design decision.
- Check: Style gallery: pencil lines only on kindergarten.
- Evidence: Pencil traces follow skill, not style, as decided on 18 Dec (Req-OD2, docs/OPEN_QUESTIONS.md:109). render/imperfections.ts:57-61 converts the ladder skill with ladderToResearch and :83 draws a trace only for dyed shapes and text when the research value is below 0.5, which is ladder below .375. Tests: 'trace line only for dyed shapes / text cut below ladder .375 (research .5)' (imperfections.test.ts:103) and 'skill is a LADDER value: traces follow skill, not style (PAP-17/18)' (:113: Kindergarten .25 traces; every style at .375 or above, including Cut & Glue .5, zine .40, rustic .425, cartoon and tissue .475, shows none). Both test files (imperfections and cutSkillReads, 13 tests) pass on HEAD today. Of the 11 styles only Kindergarten Art Time (.25, styleIds.ts:38-50) is below the cut-off, so the style gallery still shows pencil lines only there by default; commit 0f93b40.
- Note: Checked 18 Dec: The requirement text still says 'only in the kindergarten style'; reword it to 'follow skill, not style' (PAP-17 wins). The cut-off is ladder .375 (research .5), not Weekend crafter .5, so skills between .375 and .5 show none; if the owner meant every skill below .5, the threshold moves. The pencil band width of 0.3-0.4 mm (F3) was never checked: pencil traceW is 0.15-0.23 mm and marker 0.30-0.45 mm (imperfections.ts:86).

**PAP-19 · Paper subsurface scattering** — *Met* · user

- The paper shader simulates subsurface scattering (light entering and spreading inside the paper).
- Source: U002, 17 Dec. The user wrote 'maybe sub surface scattering'.
- Check: Thin paper glows softly where light passes through, and edges of light pieces look translucent rather than flat.
- Evidence: `app/src/model/papers.ts:132-142` (PaperSss), 203-222 (per-paper values); `app/src/render/Renderer.ts:176-189` sheetOptics; `app/src/render/shaders/paper.ts:19-22, 554-570` (Kubelka-Munk sheet optics); `app/src/render/shaders/piece.ts:564-583` (diffuse relief MTF, light through lifted parts, edge glow); `app/src/render/shaders/rig.ts:108`; commit c535f82.
- Note: User requirement U002. Refined later by the contact design's transmit rule.

**PAP-20 · Translucent papers let light through** — *Met* · deduced

- Only translucent papers (transmittance ≥ 0.18: tissue, vellum, newsprint, parchment) let light through, with an edge glow of about +8.5 % within 0.2-0.4 mm, coloured translucent shadows and back-light through curls; thicker papers stay opaque.
- Source: Deduced from paper design plan §1C; paper design review checklist; work log 4 §5 (paper design plan): Serves U002 ('subsurface scattering').
- Check: SSS gates on tissue and printer swatches.
- Evidence: `app/src/render/light.ts:225-226` (TRANSMIT_MIN_T 0.18); `app/src/model/papers.ts:212-222` (T: tissue .6, vellum .55, newspaper .2, parchment .2; printer .14, magazine .15 stay opaque); `app/src/render/Renderer.ts:1560-1583`; `app/src/render/shaders/piece.ts:567` (back light through curls), 576-583 (edge glow); `app/src/render/shaders/shadow.ts:96-135` (coloured translucent shadows).
- Note: Partly superseded: the contact design adds faint dry show-through for printer paper over overlaps and wet show-through (see the transmit rule). The see-through threshold is refined by GLU-031 (T >= 0.10 when overlapping a lower piece, and wet areas). The +8.5 % edge-glow figure was not re-measured. The T >= 0.18 rule is refined by GLU-031.

**PAP-22 · Transmitted light shows formation** — *Partly met* (owner: build order) · deduced

- Transmitted light shows formation mottle (local grammage from the formation field): backlit transmitted CV at 2-20 mm within ±30 % of the ground-truth photo and at least 3× the same sheet's reflected CV.
- Source: Deduced from U002 (17 Dec); `RENDER_REALISM.md` §2 (formation), §5 R-17, §6 RG14; insights_render R-17 (research notes, not in repo): Subsurface/translucency realism (U002); CV_T = F·b·s·w (Norman & Wahren).
- Check: RG14 on 15/backlit handmade sheet ground truth.
- Evidence: `app/src/render/shaders/piece.ts:427-431` (formation modulates the transmittance of transmitting sheets). Missing: Not calibrated (RG14: backlit CV within +-30 % of the photo and >= 3x reflected CV). Build order D15 R-17 -> glue-wet W5.
- Note: Replaces: `RENDERING.md` §5.2 transmission ±10-30 % [est.].

**PAP-23 · Stacked sheets combine opacity** — *Partly met* (owner: build order) · deduced

- Stacked nearly white sheets combine opacity as Tstack = 1/(1 + Σ(1/T_i − 1)) (two printer sheets about 0.075), and dyed sheets layer per channel with Kubelka's R12/T12 so colour deepens (blue first).
- Source: Deduced from `RENDER_REALISM.md` §1 item 9, §5 R-17, §6 RG13; insights_render R-17 (research notes, not in repo): Kubelka 1954 layering; needed for overlapping translucent pieces.
- Check: RG13 on 15/stacked-layers ground-truth photos.
- Evidence: `app/src/render/shaders/piece.ts:626-645` (sheet over what lies below, with inter-reflection); `app/src/render/shaders/piece.ts:435-445` (two-layer KM composite for folded flaps). Missing: No RG13 check. Sheets with T < 0.18 never transmit, so two printer sheets never combine. Build order D15 R-17 -> glue-wet W5.

**PAP-24 · Show-through is sharp at contact** — *Partly met* (owner: build order) · deduced

- Show-through of print under a sheet at contact is sharp: the ghost-text 10-90 % edge width is ≤2 × thickness + 1 px (printer paper ≤0.2 mm + 1 px); blur grows about 0.3 mm per mm of gap, and on uncoated paper the spread is 1.2× longer along the grain.
- Source: Deduced from U014 (18 Dec); `RENDER_REALISM.md` §1 item 9, §2 (show-through blur), §5 R-09, §6 RG12; insights_render R-09 (research notes, not in repo): U014 bleed-through realism; transmission resolution ≈ thickness (Norman & Wahren 1973); today about 0.7 mm diameter.
- Check: RG12 on 15/invoice-held-to-window and 09/thin-dictionary ground truth.
- Evidence: `app/src/render/shaders/piece.ts:634` (blur radius grows 0.3 mm per mm of gap). Missing: Not sharp at contact: base radius 0.15 mm + 1.2 x thickness + diffusion length exceeds 2 x thickness + 1 px. No 1.2x spread along the grain. No RG12. Build order D15 R-09 -> glue-wet W5 or rc S2c W6.
- Note: Replaces: `RENDERING.md` §5.4 show-through blur σ ≈ 1-3× thickness.

**PAP-25 · Paper colour as seen on white card** — *Partly met* (owner: build order) · deduced

- A paper's picked colour means the sheet as seen lying on white card.
- Source: Deduced from paper design plan §1C SSS: Serves U002 (subsurface scattering) without changing the colours users pick.
- Check: A sheet on white renders at its picked colour ±1 level under neutral light.
- Evidence: `app/src/render/shaders/paper.ts:554-570` (kmR0: picked colour = reflectance over a white-ish backing, KM_W 0.88); `app/src/render/shaders/piece.ts:426-433`. Missing: No check that a sheet on white card renders at its picked colour +-1 level. The contact design keeps the rule for tissue (CR-13, glue-wet W5).
- Note: The contact design keeps this rule for tissue (one sheet on white).

**PAP-26 · Paper is not Lambertian** — *Planned* (owner: build order) · deduced

- Paper is not Lambertian: dyed and thin sheets lighten and desaturate toward grazing view (dark construction red loses 25-40 % chroma at ≥75° from normal; white paper L\* rises 0-5), visible on walls, curls, folds and animations.
- Source: Deduced from `RENDER_REALISM.md` §1 item 5, §2 (diffuse), §5 R-18; insights_render R-18 (research notes, not in repo): Neuman & Edström 2010, Neuman et al. 2011.
- Check: Curled construction-red piece: chroma on pixels with dot(N, V) ≤ 0.26 is 25-40 % below face-on.
- Evidence: build order D15 R-12/R-18 -> realism-a W5 (`rig.ts`), gate RG4 (design notes, not in repo). Missing: No grazing-angle desaturation in the rig.
- Note: Replaces: `RENDERING.md` §5.3 'paper is close to Lambertian' / Oren-Nayar.

**PAP-27 · Coated gloss has two scales** — *Planned* (owner: build order) · deduced

- Coated gloss has two scales: a per-paper surface roughness (glossy photo 0.03 µm, magazine 0.18, wrapping 0.2, matte photo 0.5, others 1.5) sets a coherent mirror fraction that grows toward grazing, on top of a wide lobe that carries the broad near-normal sheen; gloss mottle varies roughness (low-gloss patches 2.8-3.6× rougher) and satin papers (gloss ≥0.1) get the environment reflection.
- Source: Deduced from `RENDER_REALISM.md` §1 item 5, §2 (specular), §5 R-13; insights_render R-13 (research notes, not in repo): Oittinen 1981, Baba 2014, Béland & Bennett 2000.
- Check: RG18: magazine shows a broad sheen with no mirror image (sheen profile 10-90 % width ≥10 mm); luster highlight CV at 0.2-1 mm ≥2× gloss-coated.
- Evidence: build order D15 R-13 -> realism-a W5 (`rig.ts`, sigmaUm in `papers.ts`), rc S2c W6 (u_envTap), gate RG18 (design notes, not in repo). Missing: Today one gloss lobe with gloss mottle and peel (`app/src/render/shaders/piece.ts:543-550`).
- Note: glossy-photo sigma is unverified. Replaces: `RENDERING.md` §5.3 GGX clear-coat lobe.

**PAP-28 · Glossy orange-peel without shimmer** — *Met* · deduced

- Glossy papers show an orange-peel highlight that does not shimmer at scale 0.35.
- Source: Deduced from paper design review checklist: Serves U002.
- Check: Visual check and frame-diff at 0.35 scale.
- Evidence: `app/src/render/shaders/paper.ts:125-126` (peelVis fades the finest peel below about 2 px); `app/src/render/shaders/piece.ts:546-550` (sub-pixel peel widens the lobe instead); test `model/__tests__/paperSurfaces.test.ts` 'glossy photo paper: a 0.5-2 mm orange-peel ripple, resolved at export scale 1 (review paper-K)' (peelVis < 0.9 at 0.35).
- Note: No frame-diff at scale 0.35 on record; the anti-shimmer mechanism and its unit test exist.

**PAP-29 · No artefactual orange-peel pattern** — *Met* · deduced

- Glossy paper shows no artefactual orange-peel pattern (finding paper-K).
- Source: Deduced from work log 5 §5; work log 5 §7 (leftovers): Review finding left open by the paper work.
- Check: Papers scene: glossy photo paper surface check.
- Evidence: `app/src/model/papers.ts:206-209` (formMm 2: the 0.5-2 mm ripple; blotches removed); test `model/__tests__/paperSurfaces.test.ts` 'glossy photo paper: ... (review paper-K)'; commit bbc5286 (round-2 leftovers).
- Note: The summary only says 'glossy orange peel'; check the finding for the exact fix.

**PAP-30 · Construction edge rim brightness limit** — *Met* · deduced

- The construction-paper edge rim stays within ±3 % brightness on the far side (finding paper-E; measured +8/+12 %).
- Source: Deduced from work log 5 §5; work log 5 §7 (leftovers): Review gate not met in the paper work.
- Check: Edge rim measurement on construction paper.
- Evidence: `app/src/render/shaders/piece.ts:494-500, 520-523` (dyed cut core = sheet colour; bevel x0.3; measured lit side +4.6 %, far side -2.1 %); `app/src/render/shaders/rig.ts:89`; commit bbc5286 ('paper far side').
- Note: Assigned to capture phase A leftovers.

**PAP-31 · Crinkled foil facets** — *Planned* (owner: build order) · deduced

- Crinkled foil facets tilt ±30-40° so they catch both lamps and the dark room: its luminance histogram has 4-10 % below luma 40, 6-15 % above 250 and a median of 140-190.
- Source: Deduced from `RENDER_REALISM.md` §5 R-14, §6 RG7; insights_render R-14 (research notes, not in repo): Today foil has 0 % dark pixels and clips little.
- Check: RG7 on 08/metallic-foil ground truth.
- Evidence: build order D15 R-14 -> realism-a W5 (`environment.ts`, `environmentDefs.ts`), gate RG7 (design notes, not in repo). Missing: Foil crinkle facets exist (`app/src/render/shaders/piece.ts:342-371`) but the histogram targets are not met (research: 0 % dark pixels today).

**PAP-32 · Optical brighteners respond to UV** — *Planned* (owner: build order) · deduced

- Optical brighteners respond to each light's UV share: per-paper OBA (printer 1.0, cardstock 0.7, photo and watercolour 0.4, magazine 0.3, unbleached papers 0) and per-light UV (window/daylight 1.0, softbox 0.3, lamp 0.1, candle/fire 0.02, LED and flash 0), so office paper looks bluer than kraft and newsprint only under window and daylight presets.
- Source: Deduced from U024 (18 Dec); U030 (18 Dec); `RENDER_REALISM.md` §3.4, §5 R-19, §6 RG20; insights_render R-19 (research notes, not in repo); build order: build_plan D15 R-19; print-adjust design §10 (P3): White paper under warm Christmas light (U004) should not glow blue.
- Check: RG20: office paper Δb\* −5 to −10 vs kraft only under window/daylight; none under candle/lamp.
- Evidence: build order D15 R-19 -> realism-a W5 (`papers.ts` oba), realism-b W6 (`light.ts` per-light UV), rc S2c W6; gate RG20 (design notes, not in repo); print-adjust design §10 P3 (design notes, not in repo). Missing: No OBA or per-light UV in code.
- Note: Δb\* target and per-paper values are unverified/est. Third release; same topic as research insight R-19. Also recorded as: "Papers with optical brighteners look bluer and brighter only under lights with UV (daylight and window most, LEDs, candles and fairy lights almost none), and fluorescent paper may reflect slightly more blue than falls on it."

**PAP-33 · Old projects get the new paper texture** — *Met* · deduced

- Old projects get the new paper texture (no look parity with older versions).
- Source: Deduced from work log 4 §7 (design decisions); work log 5 §5 (F7 by design): Design decision; later backed by U022 (no backward compatibility yet).
- Check: Open an old card: it renders with the new texture.
- Evidence: `app/src/render/Renderer.ts:1619-1622` (texture strength = finish.paperTexture ?? 1: files without the setting get the calibrated texture); `app/src/render/shaders/paper.ts:50-128` (no legacy texture path); design decision (work log 4 §7; work log 5 F7 by design); commit c535f82.

**PAP-34 · Grain gives direction-dependent properties** — *Partly met* (owner: build order) · user

- Some paper types have properties that depend on direction (grain).
- Source: U020, 18 Dec. The user wrote 'pine direction': the grain direction.
- Check: Papers with grain store a grain direction, and that direction changes how they cut or tear.
- Evidence: `app/src/cut/context.ts:17-22, 31-39` (grainFactor); `app/src/cut/torn.ts:49-50, 163-165` (tears straighter along the grain; newsprint 0.4, others 0.55); `app/src/cut/folded.ts:278-281, 491-501`; `app/src/cut/index.ts:77-81` (grain per sheet); `app/src/render/shaders/paper.ts:63-65` (texture in grain space). Missing: No per-paper anisotropy table (only newspaper vs the rest for tears); scissors and knife cuts ignore the grain ('wrapping paper is easier to cut one way'); curl, cockle and motion do not use per-paper grain data. Designed in contact design §5.2 (PAPER_CONTACT W1, csg W2-W3).
- Note: User requirement U020.

**PAP-35 · One grain angle per piece** — *Partly met* (owner: build order) · deduced

- Each piece has one paper grain angle taken from the sheet it was printed on (along one sheet side ±0.06 rad), stored on the layer with an override field, and the shader grain equals the cut grain.
- Source: Deduced from U020 (18 Dec); U029 (18 Dec); contact design §5.2 (D24, F21); contact design §11.3 G29; contact design open questions O29; work log 4 §7 (design decisions); work log 5 §7; build order: build_plan D8 A3, D15 C6; `PAPER_MECHANICS.md` §12 change 17; insights_contact C6 (research notes, not in repo); insights_motion U9 (research notes, not in repo); build order D15: C6 (design notes, not in repo): Serves U020 ('properties dependent on orientation').
- Check: Gate G29 unit test: u_grain == BuiltPiece.grainAngle for every piece kind; the derived angle is stable per sheet seed.
- Evidence: `app/src/build/imageSources.ts:54-61` and `app/src/render/Renderer.ts:1615-1618` (image layers: cut and shader share one per-layer grain); `app/src/cut/index.ts:80-81`; test `build/__tests__/imageSources.test.ts:51` 'keeps paperSeed and grain when the cut seed changes'. Missing: Shapes and lettering take their cut grain from the cut seed (`cut/index.ts:80`) while the shader uses the layer id (`Renderer.ts:1618`), so they differ. No Layer.grainAngle override field, no BuiltPiece.grainAngle, no gate G29. Designed in contact design §5.2 (D24, F21); build csg W2, rc S1 W3 (u_grain).
- Note: A per-layer override exists for the cutting mat; there is no UI for it yet (O29). Image layers already share the angle via `build/imageSources.ts` layerGrainAngle. Also recorded as: "Every piece stores one grain angle that the cut, the render and all animations use; copies cut from the same sheet keep the sheet's grain and dye lot." Replaces: Paper design review checklist: all pieces of a layer share a random 0 or 90° grain.

**PAP-36 · Grain stable across re-cuts** — *Met* · deduced

- A layer's paper grain angle stays stable across re-cuts (stable per-layer seed).
- Source: Deduced from work log 3 §5 item (f); work log 4 §7 (cutfix): The grain angle changed on every re-cut because it used the cut seed.
- Check: Change cut settings: grain direction unchanged.
- Evidence: `app/src/cut/index.ts:77-81` (grain from paperSeed, not the cut seed); `app/src/build/imageSources.ts:43-44, 49-52`; test `build/__tests__/imageSources.test.ts:51` 'keeps paperSeed and grain when the cut seed changes'.

**PAP-37 · Anisotropy strength per paper** — *Designed* (owner: build order) · deduced

- Each paper type has an anisotropy strength: wrapping 1, newspaper 1, tissue 0.9, kraft 0.8, cardboard 0.7, magazine 0.6, printer and construction 0.5, cardstock and parchment 0.4, vellum 0.3, watercolour and matte 0.2, glossy 0.15, glitter 0.1, foil 0.
- Source: Deduced from U020 (18 Dec); contact design §5.2 per-paper anisotropy; contact design context ADDED REQUIREMENT 2; build order: build_plan D16; build order: wave-1 model-mixer brief amendment 5: Serves U020 ('wrapping paper is much easier to cut in one direction').
- Check: PAPER_CONTACT.anisotropy table unit test; grainFactor along = 1 − 0.6·anisotropy.
- Evidence: contact design §5.2 per-paper anisotropy (design notes, not in repo); build order D16 and D8 A3: model-mixer W1 adds PAPER_CONTACT.anisotropy in `model/contact.ts` (design notes, not in repo). Missing: `app/src/model/papers.ts` has no anisotropy field; `model/contact.ts` does not exist.
- Note: Also recorded as: "Each paper type carries an anisotropy (grain ratio) and an aging (yellowing tendency 0..1) value."

**PAP-38 · Grain data per paper type** — *Planned* (owner: build order) · deduced

- Each paper type carries grain data: tear grain ratio r, roughness-exponent difference by direction, fringe across/along factor, bending stiffness MD/CD and hygroexpansion CD/MD (e.g. newspaper and wrapping r 2.2-3, kraft 2.0, printer and magazine 1.3, cardstock 1.5, tissue 1.2, mould-made watercolour and glossy photo, foil, vellum 1.0-1.1).
- Source: Deduced from U020 (18 Dec); insights_contact C1 (research notes, not in repo); `PAPER_MECHANICS.md` §2.2; build order D16: PAPER_CONTACT anisotropy in `model/contact.ts` W1 (design notes, not in repo): U020 asks for thickness and orientation-dependent properties per paper type; one table feeds tears, curl, cockle and motion.
- Check: PAPER_CONTACT has these fields for every paper id; unit test reads them in cut, wet and motion code.
- Evidence: build order D15 C1 -> model-mixer W1 (PAPER_CONTACT) (design notes, not in repo); insight C1 table (research notes, not in repo). Missing: No grain data table in code.
- Note: All values [E] starting points.

**PAP-39 · Texture follows the grain direction** — *Partly met* (owner: build order: paper-texture gates with render-realism-a) · deduced

- Paper texture has a grain direction: formation clouds are elongated 2-3:1 along it, and a card's own grain runs along its long side.
- Source: Deduced from paper design plan §1A; paper design review checklist: Serves U002 and U020 (orientation).
- Check: Autocorrelation aspect 2-3:1 along the grain.
- Evidence: `app/src/render/shaders/finish.ts:356-363` (formation octaves 1.75x longer along the grain); `app/src/render/shaders/finish.ts:267, 291` (fibres 1.4-3.9:1, tooth 1.5:1); `app/src/render/Renderer.ts:1133-1136` (card grain along its long side). Missing: Formation elongation is 1.75:1, below the 2-3:1 target; no autocorrelation measurement.
- Note: The contact design later moved piece grain to the sheet a piece was cut from (see contact grain requirement).

**PAP-40 · No grain control in the UI yet** — *Partly met* (owner: build order) · deduced

- There is no grain-direction control in the UI for now; the per-layer grain field exists for later use.
- Source: Deduced from build order: build_plan D13 (contact O29): Keeps the UI simple; data is ready.
- Check: No grain control in panels; Layer.grainAngle exists.
- Evidence: no grain control in `app/src/ui/panels/LookSections.tsx` PaperSection (:194-248); build order D13 O29 (design notes, not in repo). Missing: The per-layer grain field does not exist yet (LayerBase in `app/src/model/types.ts:146-163` has none; only PieceSource.grainAngle in `app/src/build/types.ts:71`). Build csg W2.

**PAP-41 · Paper bends more easily along the grain** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Paper bends to a 1.26-1.52× larger roll radius along the grain than across it.
- Source: Deduced from U020 (18 Dec); insights_contact C12 (research notes, not in repo); insights_motion U1, U9 (research notes, not in repo): Stiffness anisotropy MD/CD 2-2.3 (Wahlström 2009).
- Check: Peel/curl animation: radius ratio along/across 1.26-1.52.
- Evidence: UI motion design: curl radius x (1 + 0.4 x anisotropy x cos^2(pull - grain)), citing 1.26-1.52x (design notes, not in repo); insight U1 / C12 (research notes, not in repo). Missing: No code (no peel or animation module).

**PAP-42 · Real paper thickness drives effects** — *Partly met* (owner: build order) · deduced

- Paper types carry their physical thickness in mm matching real stock (newsprint 0.06-0.08, coated magazine 0.06-0.10, copy 0.10, construction 0.15-0.25, cardstock 0.20-0.30 up to 0.4, RC photo 0.25-0.30), and it drives cut walls, bumps through upper sheets, char steps and show-through.
- Source: Deduced from U020 (18 Dec); `references/01-scissors-cuts/NOTES.md` §1a; `RENDERING.md` §1: U020 asks to remember that thickness differs; many effects scale with it.
- Check: `papers.ts` thickness per paper within these ranges; harness shows wall/bump changes with thickness.
- Evidence: `app/src/model/papers.ts` thicknessMm (newspaper .07, magazine .07, printer .1, construction .22, cardstock .3, glossy photo .25: all in range); `app/src/render/shaders/paper.ts:418, 445, 509` (cut-wall bevel, torn core step, fold width from thickness); `app/src/render/Renderer.ts:170-174, 184-185` (stack height; transmittance scales with thickness); `app/src/engine/Engine.ts:364`. Missing: No bump through upper sheets (contact design §3, rc S1 W3); the burned-edge char step does not use thickness.

**PAP-43 · Thickness uniformity depends on skill** — *Planned* (owner: build order) · user

- How uniform the paper's thickness is depends on skill.
- Source: U049, 18 Dec. Cheap paper shows cloudy formation, thin spots and show-through.
- Check: At Daycare the paper shows uneven formation and thickness; at Master paper artist and above it is uniform.
- Evidence: build-order decisions 18 and 20: a 'Materials' channel in the maker mixer (W1 model-mixer amendment; not yet in the W1 brief) (design notes, not in repo); render-defaults final design §C.6: seam and print-path gate reserved, not built by that job (design notes, not in repo). Missing: No code: paper evenness does not depend on skill (`papers.ts` surfaces are fixed; `imperfections.ts` uses skill only for fingerprints, scuffs, traces and bends). Not designed in detail.
- Note: User requirement U049.

**PAP-44 · Paper quality within its type by skill** — *Planned* (owner: build order) · deduced

- Skill sets paper quality inside the chosen paper type: thickness/density evenness (cloudy formation, thin spots, show-through at low skill), flatness (cockle, curl, waviness), coating and gloss evenness, squareness of stock edges, specks, colour evenness/brightness, and how much it yellows or fades.
- Source: Deduced from U049 (18 Dec); build order: integration context ADDED REQUIREMENT materials; build-order decision 18: Concrete list of what 'quality of the materials' means for paper.
- Check: Same paper type at Daycare vs Master: visible formation, flatness and colour differences.
- Evidence: build-order decisions 18 and 20 (Materials channel) (design notes, not in repo); render-defaults final design §C.6 (design notes, not in repo). Missing: No code; not designed in detail.

**PAP-45 · Print quality depends on skill** — *Planned* (owner: build order) · user

- Print quality depends on skill.
- Source: U049, 18 Dec. E.g. visible halftone or dither, banding, colour casts, misregistration at low skill.
- Check: At Daycare the print shows home-printer defects; at Master paper artist it looks like a pro print.
- Evidence: build-order decisions 18 and 20 (Materials channel) (design notes, not in repo); render-defaults final design §C.6: print-path gate G23 takes a skill parameter (design notes, not in repo). Missing: The print models have no skill input (`app/src/render/shaders/paper.ts:270-362`; `piece.ts:269-300`). Not designed in detail.
- Note: The user's list ends in 'etc.': glue grade and blade sharpness are the developer's extension. User requirement U049.

**PAP-46 · Print quality defects by skill** — *Planned* (owner: build order) · deduced

- Skill sets print quality: resolution and halftone fineness (visible dots/dither at low skill), banding and streaks, colour accuracy (casts, wrong profiles), CMYK misregistration and ghosting, ink density/bleed/feathering on uncoated paper, smudges and roller marks, inkjet vs laser artefacts, a slightly-off margin or crop, and print-to-cut alignment.
- Source: Deduced from U049 (18 Dec); build order: integration context ADDED REQUIREMENT materials: Concrete list for print quality.
- Check: Print at Daycare shows dots/banding/misregistration; at Master none visible.
- Evidence: build-order decisions 18 and 20 (Materials channel) (design notes, not in repo). Missing: No code; not designed in detail.

**PAP-47 · Print constants from research** — *Planned* (owner: build order) · deduced

- Print constants follow the research: newsprint black reflectance about 0.14-0.15, halftone around 150 lpi, light spread in paper 41-83 µm.
- Source: Deduced from U024 (18 Dec); U030 (18 Dec); work log 7 §5 (mechresearch top 10, item 7); build-order decision 10; build order: build_plan D15 R-04, R-15: Research insight folded into the build order.
- Check: Measure rendered newsprint black and halftone frequency.
- Evidence: build order D15 R-04 (realism-a W5 data, realism-b W6 PRINT) and R-15 (realism-b W6); gates RG15, RG16 (design notes, not in repo). Missing: Today INK_K 0.022 (`app/src/render/shaders/paper.ts:274`), newsprint 'dull' 0.22 (`piece.ts:291`), style screens 85 lpi.

**PAP-48 · Measured ink tables per condition** — *Planned* (owner: build order) · deduced

- Print inks use measured transmittance tables per printing condition (coated FOGRA39 for halftone, magazine and wrapping; newsprint IFRA26 for newspaper; uncoated FOGRA29 for offset on uncoated) instead of guessed sRGB colours.
- Source: Deduced from `RENDER_REALISM.md` §2 (ink colours), §3.9, §5 R-04; insights_render R-04 (research notes, not in repo); build order D15: R-04 W5/W6 (design notes, not in repo): Realistic print on each medium (U001 paper types; U030 respect the print medium).
- Check: RG15 and RG16 on the named ground-truth photos.
- Evidence: build order D15 R-04 -> realism-a W5 / realism-b W6 (design notes, not in repo). Missing: Inks are guessed sRGB constants (`app/src/render/shaders/paper.ts:271-274`).
- Note: Replaces: `RENDERING.md` §5.5 ink colours [est.] and the newsprint 'dull 0.22' construction.

**PAP-49 · Newsprint paper and ink values** — *Planned* (owner: build order) · deduced

- Newsprint paper is about #dad4cb (±5) under a neutral preset and its darkest ink is at least 0.12 of the paper in linear light (not 0.035).
- Source: Deduced from `RENDER_REALISM.md` §1 item 7, §6 RG15; insights_render R-04 (research notes, not in repo): IFRA26 data: real newsprint black is 0.14-0.15 of paper; today it is 4× too dark.
- Check: RG15 on 09/newspaper ground-truth photos.
- Evidence: build order D15 R-04 -> realism-a W5, gate RG15 (design notes, not in repo). Missing: Newspaper is still #e2dccd (`app/src/model/papers.ts:54`).
- Note: Tension with PAP-55 (research paper whites never auto-change app papers). Replaces: newspaper baseColor #e2dccd.

**PAP-50 · Magazine screen about 150 lpi** — *Planned* (owner: build order) · deduced

- Magazine print defaults to a screen of about 150 lpi (133-175 lpi, cell 0.15-0.19 mm), not 86 lpi.
- Source: Deduced from `RENDER_REALISM.md` §1 item 7, §6 RG16; insights_render R-04 (research notes, not in repo): FOGRA39 is 60 l/cm; today's screen is too coarse.
- Check: RG16 on 14/coated-paper halftone microscope photo.
- Evidence: build order D15 R-04, gate RG16 (design notes, not in repo). Missing: Style defaults use 85 lpi (`app/src/model/styles.ts` halftoneLpi: 85).
- Note: Replaces: magazine default screen 86 lpi.

**PAP-51 · Plate misregistration values** — *Partly met* (owner: build order) · deduced

- Plate misregistration: magazine and halftone typically ≤0.05 mm and at most 0.10 mm; newsprint about 0.09 mm and at most 0.15 mm; flat colour is unchanged and only edges fringe.
- Source: Deduced from `RENDER_REALISM.md` §2 (misregistration), §5 R-04; insights_render R-04 (research notes, not in repo): Oztan, Sharma & Loce 2005 expected maxima.
- Check: Unit test of per-plate offsets per print mode within the maxima.
- Evidence: `app/src/render/shaders/piece.ts:283-288` (newsprint plates offset 0.09 mm; offsets are picture samples, so flat colour is unchanged and only edges fringe). Missing: Halftone/magazine have no misregistration at all; no unit test of per-plate offsets per mode. Build order D15 R-04 -> realism-b W6.
- Note: Low print quality at low skill (U049) may use the upper end, not beyond the maxima unless decided. Replaces: `RENDERING.md` §5.5 misregistration [est.] newsprint 0.1-0.3 mm.

**PAP-52 · Tone value increase values** — *Planned* (owner: build order) · deduced

- Tone value increase at a 50 % tint is coated 14-17 %, uncoated 19-22 % and newsprint about 26 %; the optical share comes from the paper's light spread via M = 1/sqrt(1 + (2πd/cell)²) with d = 0.083 mm (printer) and 0.04 mm (magazine), the rest is physical dot gain.
- Source: Deduced from `RENDER_REALISM.md` §2 (Yule-Nielsen, TVI), §5 R-15; insights_render R-15 (research notes, not in repo); build order D15: R-15 W6 (design notes, not in repo): FOGRA/IFRA data and Ukishima 2009 light-spread measurements.
- Check: RG16 (50 % TVI) and RG15 on ground-truth photos.
- Evidence: build order D15 R-15 -> realism-b W6 and rc S2c W6 (design notes, not in repo). Missing: Today dot gain is gain x d x (1 - d) with gain 0.12 + 0.2 x inkAbs (coated about +3.5 % at 50 %) and 0.3 for newsprint (`app/src/render/shaders/paper.ts:322`; `piece.ts:291`), far below 14-26 %.
- Note: Prepress compensation default is open (RENDER_REALISM Q1); glossy-photo d stays 0.03 until the Ukishima unit is confirmed (Q2). R-15 is the riskiest PIECE compile item. Replaces: `RENDERING.md` §5.5 Yule-Nielsen n and TVI g 0.20-0.23.

**PAP-53 · Overprints and press variation** — *Planned* (owner: build order) · deduced

- CMY overprints use 8 Neugebauer primaries per printing condition with Demichel weights (black stays multiplicative), and press variation is drawn once per newspaper source (solid density SD 0.055, 50 % TVI SD 7 points), not per copy.
- Source: Deduced from insights_render R-15 (research notes, not in repo); `RENDER_REALISM.md` §5 R-15: A product of solids misrepresents overprint colours; per-source draws keep copies of one print consistent.
- Check: Overprint patches match the registry-derived primaries; two pieces cut from one source share the press draw.
- Evidence: build order D15 R-15 -> realism-b W6 (design notes, not in repo). Missing: Overprints are a product of solid inks (`app/src/render/shaders/paper.ts:281-284`); no per-source press draw.

**PAP-54 · Each print gets its own misregistration** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Each print gets its own misregistration (the same plate pattern scaled 0.55-1.45× and turned ±35°, with the mean equal to the old constant), so copies do not share an identical misprint; if the render owner declines the uniform, the old constants stay.
- Source: Deduced from U019 (18 Dec); UI motion design §2.6, gate G-C7: Riso/newsprint plate offsets were constants, identical on every copy.
- Check: G-C7.
- Evidence: UI motion design §2.6 and gate G-C7 (design notes, not in repo); build order §5 L3 RENDER (`piece.ts` u_misreg). Missing: Plate offsets are constants today (`app/src/render/shaders/piece.ts:283-288`).

**PAP-55 · App paper colours stay paper white** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The app's own paper colours stay the paper white for print simulation; research paper whites are reference values only and never auto-change the app's papers.
- Source: Deduced from print-adjust design §3, O15: Avoid silently changing paper looks.
- Check: `papers.ts` colours unchanged by the adjust work.
- Evidence: print-adjust design §3, O15 (design notes, not in repo); `app/src/model/papers.ts` colours unchanged so far. Missing: A constraint on the adjust build (later wave L4); nothing to build yet.
- Note: Tension with PAP-49.

### Superseded in PAP

- **PAP-21 · Thin papers opaque by default** (deduced) — superseded by GLU-027. Was: Thin papers stay opaque by default (no show-through of what lies beneath). Source: work log 4 §7 (design decisions); work log 5 §7. Note: Check against U014 texture bleed-through via glue wetting, which may supersede this in part. GLU-027 (faint dry show-through) is designed, not built.

## Glue, layer contact, glitter and stickers (GLU)

Glue and what happens where layers touch (smears, wetting and darkening, bumps through paper, show-through, pressing), plus glitter and stickers. 121 requirements (8 met, 16 partly met, 92 designed, 5 planned).

**GLU-001 · Glue effects such as smears** — *Met* · user

- Glue effects such as smeared glue are simulated.
- Source: U001, 17 Dec.
- Check: Glue can show smears, squeeze-out or shine around pieces, controllable per piece or style.
- Evidence: `app/src/glue/painters.ts:1-10, 137-180` (per-glue generators: smears, squeeze-out beads, crumbs); `app/src/glue/shaders.ts:407-504` (per-type glue shading); `app/src/model/types.ts:107-115` (GlueParams amount, mess, lift); `app/src/ui/panels/LookSections.tsx:251-299` (Glue section per piece); StylePanel for the style; test `glue/__tests__/glueMap.test.ts:75` 'deterministic, sensible coverage, mess scales visible glue'; commits 2ff6a37, b6174fa.
- Note: Wet/dried glue behaviour is refined by the contact design (GLU-039 onward).

**GLU-002 · Glue types offered** — *Met* · deduced

- Glue types: none, glue stick, PVA, rubber cement, spray, glitter glue, hot glue, foam pads and tape corners.
- Source: Deduced from work log 1 §3 (GlueTypeId): Extends U001's glue effects from research.
- Check: Glue picker lists each type; each renders differently.
- Evidence: `app/src/model/glues.ts:3-13` (9 glue types); `app/src/model/types.ts:50-59`; `app/src/ui/panels/LookSections.tsx:262-267` (glue chips); `app/src/glue/shaders.ts:12-13, 407-504` (one program per glue type, different shading).

**GLU-003 · Tape kinds offered** — *Met* · deduced

- Tape kinds: clear, masking, washi, duct and electrical.
- Source: Deduced from work log 1 §3 (TapeLayer): Common fasteners in the reference set (07-tapes-fasteners).
- Check: Tape tool offers the five kinds.
- Evidence: `app/src/model/types.ts:238-249` (TapeKind clear|masking|washi|duct|electrical); `app/src/ui/panels/toolPrefs.ts:39-46` (TAPE_KINDS); `app/src/ui/panels/Toolbar.tsx:87`; `app/src/ui/panels/KindProps.tsx:334`.

**GLU-004 · Foam pads and hot glue lift pieces** — *Met* · deduced

- Foam pads lift a piece by 2 × max(0.5, depthScale / 2) mm and hot glue by 0.8 mm, on top of its elevation.
- Source: Deduced from work log 1 §3 (Engine effectiveElevationMm): Physical thickness of these fasteners drives shadows.
- Check: Engine tests or code review of effectiveElevationMm.
- Evidence: `app/src/engine/Engine.ts:38-47` effectiveElevationMm (HEAD :36-45): foam +2\*max(0.5, depthScale/2) mm, hot glue +0.8 mm.
- Note: `Engine.ts` has uncommitted edits by the render-defaults job; the function is unchanged. The contact design's stage S0 (GLU-009/010) changes which glues keep the style elevation.

**GLU-005 · Glue-stick crumbs small and attached** — *Met* · deduced

- Glue-stick crumbs are small, rare and attached to pieces, never floating loose.
- Source: Deduced from work log 2 §5, §7 (round 2 glue): Stray crumb specks floated detached near pieces.
- Check: Glue harness: no crumbs away from piece edges.
- Evidence: `app/src/glue/painters.ts:84-110` edgeCrumbs (only where the nearest inside cell has adhesive), :305-309; test `glue/__tests__/glueMess.test.ts:50` 'glue-stick crumbs are small and attached to the edge'.

**GLU-006 · Torn tape ends without aliasing** — *Met* · deduced

- Torn tape ends render without aliasing (finding paper-J).
- Source: Deduced from work log 5 §5; work log 5 §7 (leftovers): Review finding.
- Check: Zoomed tape end screenshot: smooth fibres, no stair steps.
- Evidence: `app/src/glue/tapeLook.ts:170-175` (pre-filtered tape profile mips); `app/src/glue/shaders.ts:633-634, 732` (torn end filtered over about 2 px); test `glue/__tests__/tapeLook.test.ts:31` 'smooths the hand-torn end: the sample-to-sample jitter shrinks level by level'; commit bbc5286 (round-2 leftovers: tape tear).
- Note: Assigned to capture phase A leftovers.

**GLU-007 · Tape responds to Pressing and Placing** — *Designed* (owner: build order) · deduced

- Tape responds to Pressing as 'Rubbed down' (bubble and crease chance) and to Placing as the strip angle.
- Source: Deduced from contact design §4.7; contact design §6.6 per-piece Glue section: Serves U014 (skill per category) for tape.
- Check: tapeLook/tapePlan unit tests: bubble chance falls with Pressing; strip angle jitter falls with Placing.
- Evidence: contact design §4.7 and §6.6 (design notes, not in repo); build order W4 glue-build owns `glue/tapePlan.ts` and `glue/tapeLook.ts`; Pressing/Placing channels from model-mixer W1 and ui-mixer W3 (design notes, not in repo). Missing: No Pressing or Placing channel exists; tape bubbles and angles are seeded only (`app/src/glue/tapeLook.ts`).

**GLU-008 · More realistic contact between layers** — *Partly met* (owner: build order) · user

- Where layers touch, the contact looks more realistic, especially at the edges.
- Source: U014, 18 Dec. The user wrote 'the contract between the layers' (contact) and 'the edges still don't like quite right' (look).
- Check: Close-ups of a glued piece on a card match real photos of glued paper edges (lift, shadow, edge thickness).
- Evidence: `app/src/engine/stacking.ts:1-107` (pieces rest only on pieces whose outlines overlap; commit bbc5286); `app/src/render/shaders/shadow.ts:89-135` (contact shadows and AO); `app/src/render/shaders/paper.ts:402-526` (cut-edge bevel and core bands); `app/src/model/types.ts:113-114` (glue lift) with `build/rasterize.ts` computeLift. Missing: The contact design is not built: glued pieces at glue-film height, the bump through the upper sheet, drape, calibrated contact shadow, wet show-through (GLU-009 to GLU-065).
- Note: Designed in the contact design; build waves W2-W6.

**GLU-009 · Glued pieces lie on what is below** — *Designed* (owner: build order) · deduced

- Pieces stuck with a draping glue (glue stick, PVA, rubber cement, spray, glitter glue) rest on the card or lower paper at their dry glue-film thickness (0.003-0.01 mm), never at a floating style elevation.
- Source: Deduced from contact design §2 (S0, F3, D27); contact design §11.1 G1: Serves U014 (more realistic contact between layers). The contact critique found glued letters stacked up to 18.9 mm without touching each other; a glued sheet must lie on what is under it.
- Check: Gate G1: the kindergarten demo letters' undersides sit at card + film within ±0.01 mm (JSON dump); an isolated glued square's shadow is within ±10 % of the reference case.
- Evidence: contact design §2 (stage S0) and §11.1 gate G1 (design notes, not in repo); build order W2 rc S0b: `engine/contact.ts` (design notes, not in repo). Missing: `app/src/engine/Engine.ts:38-47` still gives every piece its style elevation (layer.elevationMm x depthScale) whatever the glue.
- Note: Styles that want raised pieces must use a rigid mount (foam pads, hot glue, tape corners). Replaces: The older render rule that put the style's layer elevation (0.05-0.48 mm) under every glued piece.

**GLU-010 · Rigid mounts keep the style elevation** — *Partly met* (owner: build order) · deduced

- Pieces on rigid mounts (foam pads, hot glue, tape corners, loose) keep the style's layer elevation, and a foam-padded piece casts a shadow at least 3x longer than the same piece stuck flat with a glue stick.
- Source: Deduced from contact design §2 step 5; contact design §11.1 G2: Serves U014 and U001 (2.5D layered style). Raised pieces must read as raised, glued pieces as flat.
- Check: Gate G2 on scene=contact: overhanging glued sheet vs lone glued piece within ±10 %; foam shadow ≥ 3x the glue-stick shadow.
- Evidence: `app/src/engine/Engine.ts:38-47` (rigid mounts keep the style elevation; foam +2 mm, hot glue +0.8 mm); contact design §2 step 5, §11.1 G2 (design notes, not in repo). Missing: Gate G2 (foam shadow at least 3x the glue-stick shadow) is not measured. The contrast only becomes real once glued pieces rest at film height (GLU-009). Build W2 rc S0b.
- Note: Reference: 22 foam-raised card photo.

**GLU-011 · Overlap decided from real outlines** — *Partly met* (owner: build order) · deduced

- Whether one piece overlaps another is decided from the real cut outlines (0.25 mm tolerance, raster fallback above 2000 vertices), not from padded bounding boxes, so a piece lying beside another piece raises nothing.
- Source: Deduced from contact design §2 steps 1-3; contact design §3.2 U1 (F7); contact design §11.1 G6c: Serves U014 (bump only where pieces really overlap). Padded boxes made neighbours float over each other.
- Check: Gate G6c (V17 butted pair): rise ≤ 0.01 mm beside the lower piece and no ridge > 0.3 L\*.
- Evidence: `app/src/engine/stacking.ts:85-107` footprintsOverlap (real outlines, not boxes); test `engine/__tests__/stacking.test.ts`; commit bbc5286. Missing: No 0.25 mm tolerance and no raster fallback above 2000 vertices (outlines are decimated to 192 points per ring, `stacking.ts:29`). Overlap is decided per layer, not per piece rise. Gate G6c is not built. Build W2 rc S0b and W3 rc S1.

**GLU-012 · Bump shows through the top paper** — *Designed* (owner: build order) · user

- When one piece partly overlaps another, the edge of the piece underneath shows as a bump through the top paper.
- Source: U014, 18 Dec.
- Check: A piece glued over another's edge shows a raised ridge along that hidden edge.
- Evidence: contact design §3 (stage S1: render-under drape), §11.1 G3-G6 (design notes, not in repo); build order W3 rc S1 (`render/shaders/under.ts`, not present yet) (design notes, not in repo). Missing: No code: the renderer has no render-under prepass.
- Note: User requirement U014.

**GLU-013 · Ridge height from lower sheet thickness** — *Designed* (owner: build order) · deduced

- Where a glued piece partly overlaps a lower piece, the lower piece's edge shows through the upper sheet as a raised ridge whose step height is the lower sheet's thickness plus the dry glue film.
- Source: Deduced from contact design §2 step 4; contact design §3; work log 7 §5 (contact design): Direct design of U014 ('a bump visible through the paper').
- Check: scene=contact V1 under the rake light shows the ridge; the height buffer step equals lower thickness + film.
- Evidence: contact design §2 step 4, §3 (design notes, not in repo); build order W3 rc S1. Missing: No code.
- Note: Also recorded as: "Bumps of pieces underneath show through the paper via a separate render-under prepass."

**GLU-014 · Bump depends on the paper below** — *Designed* (owner: build order) · user

- The bump's strength depends on the thickness and type of the paper underneath.
- Source: U014, 18 Dec.
- Check: Swapping thin paper for card stock underneath makes the bump clearly stronger.
- Evidence: contact design §3.1 (ridge step = lower thickness + film), §11.1 G4b (design notes, not in repo); build order W3 rc S1. Missing: No code.
- Note: User requirement U014.

**GLU-015 · Bump depends on the paper on top** — *Designed* (owner: build order) · user

- The bump's look depends on the type of paper placed on top.
- Source: U014, 18 Dec.
- Check: Thin top paper shows the bump more sharply than thick top paper over the same edge.
- Evidence: contact design §3.1 (drape by upper stiffness), §11.1 G5 (design notes, not in repo); build order W3 rc S1. Missing: No code.
- Note: User requirement U014.

**GLU-016 · Ridge width and light dependence** — *Designed* (owner: build order) · deduced

- A lower layer's edge shows through an upper sheet as a ridge whose height is set by the lower step and whose width is about 5-15× the upper sheet's thickness plus the step (tissue sharp and narrow; cardstock a soft 2-4 mm bump visible only in grazing light); raking light reveals it and diffuse light hides it.
- Source: Deduced from U014 (18 Dec); `references/22-layer-contact-glue-soak/NOTES.md` §1 visual-cue table, rule of thumb: U014: bump visible through the paper depending on both papers.
- Check: Harness under a raking key: ridge widths per upper paper within the table; near-invisible under diffuse light.
- Evidence: contact design §3 (design notes, not in repo); `references/22-layer-contact-glue-soak/NOTES.md` §1 visual-cue table; build order W3 rc S1. Missing: No code.
- Note: Estimates from photos; the contact design owns the implementation. The width numbers are photo estimates from NOTES; the contact design implements the mechanism.

**GLU-017 · Ridge width by stiffness and pressing** — *Designed* (owner: build order) · deduced

- The ridge's width follows the upper sheet's bending stiffness and the pressing pressure: flank width orders tissue < newspaper < printer ≤ construction ≤ cardstock, and a firm press < medium < light press.
- Source: Deduced from contact design §3.1; contact design §11.1 G5: Serves U014 ('varies by the thickness and type of paper below and the paper on top' and 'how hard they press down').
- Check: Gate G5 sweeps on scene=contact: the measured flank widths follow both orderings.
- Evidence: contact design §3.1, §11.1 G5 (design notes, not in repo); build order W3 rc S1. Missing: No code.
- Note: Pressing maps to 1.5-80 kPa, drape length from plate physics.

**GLU-018 · Ridge flank width numbers** — *Designed* (owner: build order) · deduced

- Ridge flank width (FWHM of the averaged |dL\*/dx| under raking light) for printer paper over a 0.1 mm step is 1.24-2.57 mm at research skill 0.5, 0.83-1.73 mm at research skill 0.9, and ≤ 0.5 mm for tissue.
- Source: Deduced from contact design §11.1 G3: Quality bar for U014, measured on real photos in reference folder 22.
- Check: Gate G3 on V1/V5/V6 with averaged profiles; card over printer 1.2-2.0 mm or 'not measurable'.
- Evidence: contact design §11.1 G3 (design notes, not in repo); build order W3 rc S1 gates. Missing: No code.
- Note: Values are on the research index, not the ladder; on the 5-level ladder research 0.5 lies between Kindergarten (0.25) and Weekend crafter (0.5). Values are on the research index; convert to the five-level ladder when the gate is written.

**GLU-019 · Ridge contrast numbers** — *Designed* (owner: build order) · deduced

- Ridge contrast for printer paper over a 0.1 mm step at medium pressing is +2.5..+5 L\* lit and −2.5..−5.5 L\* dark under the rake light, ±1..±2.5 L\* under the 45° key, and ≤ 1.0 L\* under the softbox, never reading as a drawn line.
- Source: Deduced from contact design §11.1 G4: Quality bar for U014: the bump must be subtle and light-dependent like the real photos.
- Check: Gate G4 with GATE_RIGS rake/key45/softbox.
- Evidence: contact design §11.1 G4 (design notes, not in repo); build order W3 rc S1 gates. Missing: No code.

**GLU-020 · Ridge over card numbers** — *Designed* (owner: build order) · deduced

- Printer paper glued over 0.3 mm card shows a ridge of +5..+10 L\* lit and −6..−13 L\* dark under the rake light, and never more than +13 L\*.
- Source: Deduced from contact design §11.1 G4b: Quality bar for U014 for thick lower sheets.
- Check: Gate G4b, compared with the 14 raking-light coin-emboss photo.
- Evidence: contact design §11.1 G4b (design notes, not in repo); build order W3 rc S1 gates. Missing: No code.

**GLU-021 · Drape width capped at 2.8 mm** — *Designed* (owner: build order) · deduced

- The rendered drape width is capped at 2.8 mm (inside the 3.5 mm export apron) while keeping the physical slope, so stiff sheets at a light press show a narrower but correctly sloped ridge.
- Source: Deduced from contact design §3.2; contact design open questions O7: Keeps U014's ridge without slowing exports.
- Check: drape() unit test: L_eff ≤ 2.8 mm with slope gain = L_eff/L; export apron unchanged.
- Evidence: contact design §3.2 and open question O7 (design notes, not in repo); build order W3 rc S1. Missing: No code.
- Note: Known compromise: physical drape for cardstock at a light press is 3-8 mm.

**GLU-022 · Ridges show through three-deep stacks** — *Designed* (owner: build order) · deduced

- In a three-deep stack the middle sheet's ridge still shows through the top sheet at ≥ 50 % of a single-layer ridge's contrast.
- Source: Deduced from contact design §11.1 G6: Quality bar for U014 with several layers.
- Check: Gate G6 on V14.
- Evidence: contact design §11.1 G6 (design notes, not in repo); build order W3 rc S1 gates. Missing: No code.

**GLU-023 · Sheets bridge down from raised pieces** — *Designed* (owner: build order) · deduced

- A draping sheet that partly overlaps a piece raised more than 1 mm on a rigid standoff bridges down to the card with a ramp 2.8-3.5 mm long and a shaded void underneath; only sheets at least as stiff as cardstock float flat.
- Source: Deduced from contact design §2 step 6 (CR-17); contact design §11.1 G6d: Serves U014 for mixed flat and foam-raised layers.
- Check: Gate G6d on V18 under the rake light.
- Evidence: contact design §2 step 6 (CR-17), §11.1 G6d (design notes, not in repo); build order W2 rc S0b, W3 rc S1. Missing: No code for paper sheets; only tape drapes from raised supports today (`app/src/glue/gluePass.ts` tent fields).
- Note: Placing also drives foam tilt 0-3°, height ±0.5 mm and the chance a pad shows at the edge.

**GLU-024 · Lower texture sometimes shows through** — *Partly met* (owner: build order) · user

- In some cases the texture of the paper underneath shows through the top paper.
- Source: U014, 18 Dec.
- Check: Thin or wet top paper over textured paper shows that texture faintly.
- Evidence: `app/src/render/shaders/piece.ts:626-645` and `app/src/render/Renderer.ts:1560-1583` (sheets with T >= 0.18 show a blurred copy of what lies below, its texture included); `app/src/render/shaders/piece.ts:387-392` (wet glue raises transmittance, capped at +8 %). Missing: No relief telegraphing (S2c). No wet show-through for printer-weight papers (T < 0.18). Designed in contact design §4.4 and §4.8; build W5 glue-wet and W6 rc S2c.
- Note: User requirement U014.

**GLU-025 · Coarse relief telegraphs through** — *Designed* (owner: build order) · deduced

- Coarse relief (features ≥ 1 mm: cardboard flutes, watercolour, kraft and parchment texture, crumpled lower sheets) telegraphs through a glued upper sheet by its stiffness and pressing: tissue over cardboard shows the flutes at ≥ 50 % of the bare board's contrast under raking light, printer paper at ≤ 25 %.
- Source: Deduced from contact design §4.8 (S2c, CR-08); contact design §11.2 G21: Serves U014 ('some of the textures from the paper below also bleeds through').
- Check: Gate G21 against the 14 cardboard and 06 wheatpaste-on-stucco photos.
- Evidence: contact design §4.8 (S2c, CR-08), §11.2 G21 (design notes, not in repo); build order W6 rc S2c (G21 also listed among the rc S1 W3 gates). Missing: No code.
- Note: Fine tooth (< 1 mm) telegraphing is deferred until a home photo test (O8). First item on the cut order if the compile budget fails. First on the cut order if the compile budget fails.

**GLU-026 · Two causes of texture bleed-through** — *Designed* (owner: build order) · deduced

- Texture bleed-through has two causes: an optical one that exists only while the sheet is wet and fades as it dries, and a physical one where thin paper pressed wet into a lower texture keeps that relief permanently.
- Source: Deduced from U014 (18 Dec); `references/22-layer-contact-glue-soak/NOTES.md` §3 texture bleed: U014: textures from the paper below bleed through; the two causes behave differently over drying time.
- Check: Harness: wet state shows optical bleed; set state keeps only the pressed relief.
- Evidence: contact design §0 table, §4.4 (optical, wetter = sharper) and §4.8 (relief) (design notes, not in repo); `references/22-layer-contact-glue-soak/NOTES.md` §3; build order W5 glue-wet, W6 rc S2c. Missing: No code.

**GLU-027 · Faint dry show-through of thin paper** — *Designed* (owner: build order) · deduced

- Thin paper shows faint dry show-through of what lies under it: printer paper over black type darkens it by ΔL\* −2..−4 with ghost-letter edges ≤ 0.3 mm (10-90 %), red vs green under it differ by ΔE00 0.8-2.0, and 0.3 mm card shows < 0.5.
- Source: Deduced from contact design §4.4 two-part PSF (CR-09); contact design §11.2 G7; contact design open questions O16: Serves U014 (bleed-through) and U002 (subsurface scattering).
- Check: Gate G7 on V1 with a careful maker.
- Evidence: contact design §4.4 two-part PSF (CR-09), §11.2 G7, O16 (design notes, not in repo); build order W5 glue-wet. Missing: Printer paper (T 0.14) never transmits today: `app/src/render/Renderer.ts:182-188` with TRANSMIT_MIN_T 0.18 (`app/src/render/light.ts:226`).
- Note: Supersedes PAP-21. Replaces: PAP-21 (Thin papers opaque by default).

**GLU-028 · Show-through fractions per paper** — *Designed* (owner: build order) · deduced

- Show-through of dark print under one upper sheet (dry / glue-soaked, as a fraction of direct contrast): tissue 40-70 % / 70-90 %, newsprint 10-20 % / 30-50 %, book paper 5-12 % / up to about 100 % directly under a soaked sheet, copier 3-8 % / 15-25 %, card 0-2 % / 0-8 %.
- Source: Deduced from U014 (18 Dec); `references/22-layer-contact-glue-soak/NOTES.md` §3 table: Calibration for bleed-through per paper and wetness.
- Check: Harness show-through measurements per paper within ranges.
- Evidence: contact design §4.4 calibration, §11.2 G7/G8 (design notes, not in repo); `references/22-layer-contact-glue-soak/NOTES.md` §3 table; build order W5 glue-wet. Missing: No code.
- Note: Tissue values are upper bounds (partly backlit photos).

**GLU-029 · Hidden edges draw no line through paper** — *Designed* (owner: build order) · deduced

- Seen through an upper sheet, a lower piece's own lit cut wall and contact shadow add ≤ 1 L\* over the drape ridge alone, so no line is drawn through the paper.
- Source: Deduced from contact design §4.4 hidden-edge rule (F5a); contact design §11.2 G19b: Quality bar for U014; the prototype showed a false line through the upper sheet.
- Check: Gate G19b on V1 dry, rake light.
- Evidence: contact design §4.4 hidden-edge rule (F5a), §11.2 G19b (design notes, not in repo); build order W5 glue-wet. Missing: No code.
- Note: Fallback: drop dry transmit over lowers (cut-order step 4).

**GLU-030 · See-through alone changes little** — *Designed* (owner: build order) · deduced

- Forcing see-through on vs off for an isolated printer piece changes its colour by ≤ 0.5 L\*.
- Source: Deduced from contact design §11.2 G19: Self-consistency of the transmit path serving U014.
- Check: Gate G19 with force-transmit=.
- Evidence: contact design §11.2 G19 (design notes, not in repo); build order W5 glue-wet. Missing: No code.

**GLU-031 · When real see-through is used** — *Partly met* (owner: build order) · deduced

- A piece uses real see-through (a copy of what lies below) when its transmittance T ≥ 0.18, or when T ≥ 0.10 and it overlaps a lower piece, or when its wettest glued area reaches T ≥ 0.18; the Clay capture uses the dry rule only.
- Source: Deduced from contact design §4.5 (D9, CR-20): Serves U014 (wet glue lets more through) within the compile and memory budgets.
- Check: transmitDecision unit tests; the classic u_legacyTr path is gone from the shader.
- Evidence: `app/src/render/light.ts:225-226` TRANSMIT_MIN_T = 0.18; `app/src/render/Renderer.ts:182-188` sheetOptics (transmit when T >= 0.18); contact design §4.5 (D9, CR-20) (design notes, not in repo). Missing: No T >= 0.10 rule for pieces overlapping a lower piece, no wettest-area rule, no Clay dry rule. The classic u_legacyTr path is still in the shader (`app/src/render/shaders/piece.ts:101, 625`; `Renderer.ts:1582-1583`). Build W5 glue-wet (`render/wet.ts`).
- Note: Replaces: Paper design plan §1C/§7: real transmission only for T ≥ 0.18, with the classic alpha see-through (u_legacyTr) kept for old cards.

**GLU-032 · Contact effects depend on skill** — *Designed* (owner: build order) · user

- The layer-contact effects depend on the card maker's skill.
- Source: U014, 18 Dec.
- Check: Changing skill changes bump, lift and show-through on the same layout.
- Evidence: contact design §6 (skill mixer), §6.5 category-to-parameter map, §11.4 (design notes, not in repo); build order W1 model-mixer, W3 ui-mixer, W4 glue-build. Missing: Glue has no skill input today (grep 'skill' in `app/src/glue` finds only test fixtures).
- Note: User requirement U014.

**GLU-033 · Contact effects depend on pressing** — *Designed* (owner: build order) · user

- The layer-contact effects depend on how hard the maker pressed down when gluing.
- Source: U014, 18 Dec.
- Check: Harder pressing gives tighter contact and sharper bumps; light pressing gives lifted areas.
- Evidence: contact design §6.5 Pressing, §3.1, §4.1 (design notes, not in repo); build order W1 model-mixer, W3 ui-mixer, W3 rc S1, W4 glue-build. Missing: No Pressing control or parameter exists.
- Note: User requirement U014.

**GLU-034 · Pressing alone visibly changes a piece** — *Designed* (owner: build order) · deduced

- Pressing alone visibly changes a glued piece: lifted-edge area is ≥ 3x larger at Pressing 0 than at Pressing 1, and draping glues show ≥ 2 bubbles per dm² at Pressing 0.
- Source: Deduced from contact design §11.4 M2b; contact design §4.1: Serves U014 ('how hard they press down when gluing').
- Check: Gate M2b: Pressing 0 vs 1 with other channels fixed.
- Evidence: contact design §11.4 M2b, §4.1 (design notes, not in repo); build order W1 model-mixer (M gates), W4 glue-build. Missing: No code.

**GLU-035 · Unpressed glued edges lift** — *Designed* (owner: build order) · deduced

- Unpressed glued edges lift 0.2-1 mm at Pressing 0 (stiffer sheets more) and ≤ 0.02 mm at Pressing 1, and the lift height updates every frame while the Pressing fader is dragged.
- Source: Deduced from contact design §3.3 Lift (F2, CR-06); contact design §11.3 G16b: Serves U014 (pressing) and the live-mixer feel of U014's 'volume control'.
- Check: Gate G16b on printer and cardstock; drag shows lifting edges with no rebuild.
- Evidence: contact design §3.3 Lift (F2, CR-06), §11.3 G16b (design notes, not in repo); build order W3 rc S1. Missing: Today's 'Lifted edges' slider (`app/src/ui/panels/LookSections.tsx:286-297`) changes lift through a rebuild (`build/rasterize.ts` computeLift), not live from Pressing.

**GLU-036 · Lifted edges shade smoothly** — *Designed* (owner: build order) · deduced

- Lifted edges shade smoothly, with no step greater than 0.5 L\* between neighbouring pixels.
- Source: Deduced from contact design §11.3 G16; contact design §4.1 Lift: Quality bar for U014; the critique found blocky lift fields.
- Check: Gate G16 on V11.
- Evidence: contact design §11.3 G16, §4.1 Lift (design notes, not in repo); build order W3 rc S1 gates. Missing: No code or measurement.

**GLU-037 · Harder pressing: sharper ridge, less lift** — *Designed* (owner: build order) · deduced

- Pressing harder raises texture bleed and ridge sharpness but lowers lifted edges and bubbles.
- Source: Deduced from U014 (18 Dec); `references/22-layer-contact-glue-soak/NOTES.md` §4 interactions: U014: how hard they press down matters; direction of each effect from real photos.
- Check: Harness: Pressing channel low vs high; ridge sharpness and bleed up, lift and bubbles down.
- Evidence: contact design §3.1, §4.1 (design notes, not in repo); `references/22-layer-contact-glue-soak/NOTES.md` §4; build order W3-W5. Missing: No Pressing channel.

**GLU-038 · Contact effects depend on glue use** — *Partly met* (owner: build order) · user

- The layer-contact effects depend on how evenly and how much glue was used.
- Source: U014, 18 Dec.
- Check: Uneven or sparse glue gives lifted patches; heavy glue gives wet, darker areas.
- Evidence: `app/src/ui/panels/LookSections.tsx:269-271` (glue Amount); `app/src/glue/glueMap.ts:7-23` (bond channel R includes skips; lift where R is 0); `app/src/render/shaders/piece.ts:387-412` (damp patches darken thin paper). Missing: No evenness control (Gluing/Spreading), no glue load map, no calibrated wet darkening. Designed in contact design §4.1; build W4 glue-build.
- Note: User requirement U014.

**GLU-039 · Glue load map drives wetness** — *Designed* (owner: build order) · deduced

- Glue amount, evenness and pressing produce a per-piece glue load map (strokes, lumps, dry skips, squeeze-out beads, bubbles) that is the only source of where paper is wet.
- Source: Deduced from contact design §4.1 (CR-01, D8): Serves U014 ('evenness and amount of glue used since glue makes the paper wet') and U001 (glue effects like smearing).
- Check: Gate G9b: the wet patch follows the load map with correlation ≥ 0.8.
- Evidence: contact design §4.1 (CR-01, D8), G9b (design notes, not in repo); build order W4 glue-build (load channel, GLUE_PAINTER_VERSION bump). Missing: Wetness today comes from the blurred bond channel R (`app/src/render/shaders/piece.ts:387-392`), not a load map.

**GLU-040 · Glue-stick lumps at low Gluing** — *Designed* (owner: build order) · deduced

- At Gluing 0, glue-stick lumps are smears along the stroke with aspect 2-4, 2-8 mm long and 0.05-0.3 mm high, and a wet lump never darkens more than 10 L\* below the sheet's single-layer colour.
- Source: Deduced from contact design §4.1 Strokes; contact design §11.2 G12b: Quality bar for U014 glue unevenness.
- Check: Gate G12b against the 06 cockling torn-collage scan.
- Evidence: contact design §4.1 Strokes, §11.2 G12b (design notes, not in repo); build order W4 glue-build. Missing: No Gluing channel.

**GLU-041 · Spreading controls glue blotches** — *Designed* (owner: build order) · deduced

- Spreading controls glue blotches: blotch area at Spreading 0 is ≥ 3x that at Spreading 1, blotches appear only inside the glue footprint, and their shapes follow the glue strokes.
- Source: Deduced from contact design §4.1 Blotches; contact design §11.2 G11: Serves U014 ('evenness ... of glue').
- Check: Gate G11 on V8.
- Evidence: contact design §4.1 Blotches, §11.2 G11 (design notes, not in repo); build order W4 glue-build. Missing: No Spreading channel.

**GLU-042 · Some low-skill makers starve the glue** — *Designed* (owner: build order) · deduced

- About 35 % of low-skill makers (a seeded trait per card) use too little glue rather than too much; a starving maker at Gluing 0 leaves ≥ 25 % of the footprint as dry skips and visibly lifted edges.
- Source: Deduced from contact design §4.1 Starve or flood (F18); contact design open questions O23; contact design §11.2 G11b: Serves U014 ('amount of glue'): low skill is both too much and too little glue.
- Check: Gate G11b on V19; glueBias(projectSeed) unit test gives a 35 % share.
- Evidence: contact design §4.1 Starve or flood (F18), O23, §11.2 G11b (design notes, not in repo); build order W4 glue-build. Missing: No code.

**GLU-043 · Trapped glue bubbles** — *Designed* (owner: build order) · deduced

- Draping glues can trap bubbles depending on Pressing and Spreading: up to 3 per dm², 3-15 mm across and 0.1-0.4 mm high, with no glue inside a bubble.
- Source: Deduced from contact design §4.1 Bubbles (CR-06): Serves U014 (pressing).
- Check: bubbleSpec unit test; visible on V19 and in M2b.
- Evidence: contact design §4.1 Bubbles (CR-06) (design notes, not in repo); build order W4 glue-build. Missing: No bubbles under glued paper today (only tape bubbles, `app/src/glue/tapeLook.ts`).

**GLU-044 · Glue darkening is uneven** — *Designed* (owner: build order) · deduced

- Glue darkening is uneven: it follows the application strokes, pools in blotches, thins toward the piece edges, and squeeze-out leaves a 1-5 mm darker band outside the upper piece's edge.
- Source: Deduced from U014 (18 Dec); `references/22-layer-contact-glue-soak/NOTES.md` §2, §4 (glue amount, evenness): U014: evenness and amount of glue matter; real photos show stroke-aligned streaks and halos.
- Check: Visual check against 22 ground-truth photos; low Gluing skill shows halos and streaks, God-like none.
- Evidence: contact design §4.1, §4.6 (design notes, not in repo); `references/22-layer-contact-glue-soak/NOTES.md` §2, §4; build order W4 glue-build, W5 glue-wet. Missing: Today's darkening is blotch noise on the visible film (`app/src/glue/shaders.ts:408-411`) and a blurred damp patch under the piece (`piece.ts:387-412`); not stroke-aligned and no squeeze-out band.

**GLU-045 · Wet glue darkens paper** — *Partly met* (owner: build order) · user

- Glue makes the paper wet, and wet paper looks darker.
- Source: U014, 18 Dec.
- Check: Areas with more glue on absorbent paper render visibly darker.
- Evidence: `app/src/render/shaders/piece.ts:409-411` (wet glue darkens thin absorbent paper, up to 7 %); `app/src/glue/shaders.ts:408-411, 426-429` (glue film darkens what is below, up to 20 %); `app/src/glue/glueMap.ts:126-129` glueCockleFactor (wet glues only). Missing: No albedo-dependent film ratio (GLU-046), no wet/tacky/set state or glue clock, no calibration (G9, G9c). Designed in contact design §4.4; build order D15 R-10; build W5 glue-wet.
- Note: User requirement U014.

**GLU-046 · Wet darkening depends on paper albedo** — *Designed* (owner: build order) · deduced

- Where a liquid or freshly dried glue film sits on the viewed face, paper darkens by an albedo-dependent film ratio (Lekner-Dorf): about 0.89 on white, 0.61 on mid tones and 0.40 on dark paper, replacing a flat ×0.8.
- Source: Deduced from U014 (18 Dec); `RENDER_REALISM.md` §1 item 6, §5 R-10, §6 RG11; insights_render R-10 (research notes, not in repo); build order D15: R-10 to glue-wet W5 (design notes, not in repo); work log 7 §5 (mechresearch top 10, item 6); build-order decision 10; build order: build_plan D15 R-10: U014: glue makes paper wet and darker. The flat ×0.8 is too dark on white and far too light on dark paper.
- Check: RG11: wet/dry ratio 0.70-0.80 on white over a darker layer; dark kraft ≤0.55 under film.
- Evidence: contact design §4.4 frontFilmRatio (design notes, not in repo); build order D15 R-10 -> glue-wet W5 (`glue/shaders.ts` + S2 frontFilmRatio), gate RG11 (design notes, not in repo). Missing: Code still uses the flat (1 - 0.2 x wet) darkening: `app/src/glue/shaders.ts:411, 429`.
- Note: The contact contract's frontFilmRatio gives 0.85 / 0.64 / 0.54; align it or let RG11 decide (R-10b). Contract values 0.85/0.64/0.54 vs research 0.89/0.61/0.40 are not reconciled (R-10b). Replaces: glue-stick pass satur(C)·(1 − 0.2·wet) flat darkening.

**GLU-047 · Wet darkening not double-counted** — *Planned* (owner: build order) · deduced

- Wet-film darkening is never stacked at full strength on the pore-level (Kubelka-Munk) darkening of strike-through pixels: it applies only where a free film sits on the face, or the product is capped so white paper stays within 0.70-0.80.
- Source: Deduced from `RENDER_REALISM.md` §5 R-10, §7 items 1-2; insights_render R-10 double-count guard (research notes, not in repo): Review found a double count between liquid-on-face and liquid-in-pores models.
- Check: RG11 on white paper under soaked glue: ratio inside 0.70-0.80.
- Evidence: build order D15 R-10 -> glue-wet W5; RG11 (design notes, not in repo); `references/research/RENDER_REALISM.md` §5 R-10. Missing: No code; the double-count guard is only in research notes, not in a finished design.
- Note: Keep the contract's calibrated wet transmission gain (rhoWet 0.111) only as part of T; do not reuse it for reflectance darkening.

**GLU-048 · Back-lit wet glue is brighter** — *Planned* (owner: build order) · deduced

- A back-lit wet glue patch is brighter than dry paper (soaked paper transmits about 3× more light).
- Source: Deduced from `RENDER_REALISM.md` §2 (wet), §6 RG11 sign test; insights_render R-10 (research notes, not in repo): Hernádi 1977 measured transmission gain; wet paper turns translucent.
- Check: RG11 sign test: backW > 0 wet patch luminance > dry.
- Evidence: build order D15 R-10 -> glue-wet W5; RG11 sign test (design notes, not in repo); `references/research/RENDER_REALISM.md` §2, §6 RG11. Missing: Today wet glue raises transmittance by at most 8 % and only on sheets with T >= 0.18 (`app/src/render/shaders/piece.ts:390-392`).
- Note: Replaces: `RENDERING.md` §5.4 'S drops ×0.2-0.5 [est.]'.

**GLU-049 · Wet glue scatter-loss calibration** — *Designed* (owner: build order) · deduced

- Wet glue darkens paper by scatter loss: a generous glue-stick seam on a printer-paper double layer reads at 0.70-0.80 of its dry reflectance while wet and ≥ 0.94 once dried.
- Source: Deduced from contact design §4.4 calibration; contact design §11.2 G9: Serves U014 ('glue makes the paper wet darkening the paper'). Calibrated on the real 06 damp glue band photo (0.751).
- Check: Gate G9 in the contract self-test and in-app.
- Evidence: contact design §4.4 calibration, §11.2 G9 (design notes, not in repo); build order W5 glue-wet. Missing: No code.
- Note: WET_FILM_STRENGTH and INTERFACE_STRENGTH may only be retuned with a photo measurement.

**GLU-050 · Glue-stick seam darkening numbers** — *Designed* (owner: build order) · deduced

- A normal glue-stick application on printer paper over white is 3-10 % darker while wet and within 1 L\* of dry once dried.
- Source: Deduced from contact design §11.2 G9c: Quality bar for U014 so ordinary gluing is not over-darkened.
- Check: Gate G9c against the 22 library-pocket scan.
- Evidence: contact design §11.2 G9c (design notes, not in repo); build order W5 glue-wet. Missing: No code.

**GLU-051 · Wet patches read as wet** — *Designed* (owner: build order) · deduced

- Wet glue patches read as wet: a wet front 0.2-0.5 mm wide, formation mottle SD 1.5-4 % at 1-3 mm, and a sheen lobe ≥ 2 L\* above dry paper under the softbox.
- Source: Deduced from contact design §4.4 Wet look; contact design §11.2 G9b: Serves U014; a darker patch alone does not read as wet glue.
- Check: Gate G9b on wet glue-stick and PVA patches.
- Evidence: contact design §4.4 Wet look, §11.2 G9b (design notes, not in repo); build order W5 glue-wet. Missing: No code.
- Note: Glue drying stays Dry by default until G9b passes (O2).

**GLU-052 · Dry glue barely darkens** — *Designed* (owner: build order) · deduced

- Dry glue on ordinary paper adds almost no darkening (glue stick 0-3 %, thin PVA 3-8 % with a slight sheen); strong darkening and translucency are wet-state effects (on thin paper glue stick 3-10 %, PVA 10-25 %, flooded medium 20-35 %), and flooded PVA or decoupage medium dries 5-15 % darker, yellower and glossy.
- Source: Deduced from U014 (18 Dec); `references/22-layer-contact-glue-soak/NOTES.md` measured anchors and §2 cue table: Measured on ground-truth photos: a dry glued label shows no tone change. A low-skill card looks darker mainly while wet or when flooded.
- Check: Harness: same glue wet vs set; darkening per glue type and state within these ranges on thin paper.
- Evidence: contact design §4.4 and default glue state Set (build order D4, D13 O2) (design notes, not in repo); `references/22-layer-contact-glue-soak/NOTES.md` measured anchors; build order W5 glue-wet. Missing: Today's dry glue-stick film darkens by up to 20 % (`app/src/glue/shaders.ts:411`), above the 0-3 % dry band.
- Note: Consistent with the contact design defaulting glue state to set until its G9b gate passes.

**GLU-053 · Thin paper darkens more than card** — *Designed* (owner: build order) · deduced

- The same glue amount darkens thin paper (tissue, newsprint, book paper) far more than card: on 200+ gsm card glue stick gives 0-3 % wet and 0 % dry, PVA 3-8 % wet and 0-2 % dry.
- Source: Deduced from `references/22-layer-contact-glue-soak/NOTES.md` §2, interactions: Absorbency and thickness of the upper sheet control darkening.
- Check: Harness: same glue on tissue vs cardstock; darkening ratio within ranges.
- Evidence: contact design §4.4 (absorbency and thickness) (design notes, not in repo); `references/22-layer-contact-glue-soak/NOTES.md` §2; build order W5 glue-wet. Missing: Only a precursor today: darkening x (1 - stiffness) at `app/src/render/shaders/piece.ts:411`.

**GLU-054 · Wet glue lets more texture through** — *Partly met* (owner: build order) · user

- Wet glue lets more of the underlying texture show through the paper.
- Source: U014, 18 Dec.
- Check: Show-through is stronger where the glue is heavier.
- Evidence: `app/src/render/shaders/piece.ts:387-392` (wet glue raises the sheet's transmittance, at most +8 %, on sheets with T >= 0.18). Missing: No wet show-through for printer-weight papers; no calibration (G8). Designed in contact design §4.4; build W5 glue-wet.
- Note: User requirement U014.

**GLU-055 · Wet show-through numbers** — *Designed* (owner: build order) · deduced

- Wet or soaked glue lets lower print show through: decoupage (newsprint, PVA plus medium coat) ≥ 70 % once dried, tissue with PVA and medium ≥ 60 % while wet, and low-skill printer paper with PVA ≥ 2x more while wet than dry.
- Source: Deduced from contact design §4.4 calibration; contact design §11.2 G8; contact design open questions O19: Serves U014 ('allowing more texture through').
- Check: Gate G8 on V16.
- Evidence: contact design §4.4 calibration, §11.2 G8, O19 (design notes, not in repo); build order W5 glue-wet. Missing: No code.
- Note: The low-skill printer target is relative until a home photo gives an absolute one (O19).

**GLU-056 · PVA squeeze-out beads** — *Partly met* (owner: build order) · deduced

- PVA squeeze-out beads cover 20-60 % of the perimeter at Gluing mess 0.5-1; a wet bead is an opaque milky raised body 0.1-0.6 mm high and +3..+6 L\* over the backdrop, and a dried bead is clear with a sheen edge, −5..0 L\* backdrop-relative and chroma ≤ backdrop + 2.
- Source: Deduced from contact design §4.6 (CR-03); contact design §11.2 G17: Serves U001 (glue effects) and U014 (amount of glue).
- Check: Gate G17 against the 06 wet white PVA blob and child-squeezing photos.
- Evidence: `app/src/glue/painters.ts:137-180, 637-640` (PVA squeeze-out beads on 30-70 % of the edge); `app/src/glue/shaders.ts:421-466` (dried clear bead, refraction rim, sheen; milky only when thick). Missing: No wet milky bead state, coverage not tied to Gluing mess (20-60 % at 0.5-1), backdrop-relative limits not checked, gate G17. Designed in contact design §4.6 (CR-03); build W4-W5.
- Note: Bead width comes only from GLUE_CONTACT.beadWidthMm; the bead is backdrop-relative, never the piece albedo.

**GLU-057 · Squeeze-out soak halo** — *Designed* (owner: build order) · deduced

- On porous landing papers PVA squeeze-out leaves a soak halo 0.3-1.5 mm wide, 10-24 % darker while wet and ≤ 3 % darker once dried; coated and glossy papers get no halo.
- Source: Deduced from contact design §4.6 Halo; contact design §11.2 G10: Serves U001 and U014 (wet glue darkens paper).
- Check: Gate G10 on kraft and printer, wet vs dried.
- Evidence: contact design §4.6 Halo, §11.2 G10 (design notes, not in repo); build order W5 glue-wet. Missing: Today film darkening scales with porosity (`app/src/glue/shaders.ts:428-429`) but there is no halo band and no wet/dried state.

**GLU-058 · Flooded PVA stays visible when dry** — *Partly met* (owner: build order) · deduced

- A flooded PVA puddle stays visible after drying on printer and kraft paper: 0.5-3 L\* darker, b\* +2..+6 (yellowing) and a visible sheen edge.
- Source: Deduced from contact design §4.2 dried fill (CR-04); contact design §11.2 G22: Serves U001 (glue effects); dried PVA is not invisible in real photos.
- Check: Gate G22 against the 06 dried clear-glue film photo.
- Evidence: `app/src/glue/shaders.ts:426-430` (dried PVA film darkens what is below and yellows with thickness and age); `app/src/glue/shaders.ts:451-465` (sheen). Missing: Not calibrated to gate G22 (0.5-3 L\* darker, b\* +2..+6); today's darkening of up to 20 % may exceed it. Designed in contact design §4.2 (CR-04); build W5 glue-wet.

**GLU-059 · Tissue layers darken and saturate** — *Partly met* (owner: build order) · deduced

- Overlapping tissue sheets at the default swatches darken and saturate with each extra layer (ΔL\* ≤ −3 and ΔC\* ≥ +2 per layer), and the lower sheet's edge stays sharp (10-90 % within 2 px).
- Source: Deduced from contact design §4.4 Tissue colour (CR-13); contact design §11.2 G12; contact design open questions O25: Serves U014 and U002 (translucent paper).
- Check: Gate G12 with 2 and 3 layers over card.
- Evidence: `app/src/render/shaders/piece.ts:626-645` (tissue, T 0.6, transmits; stacked sheets multiply transmittance, so overlaps get darker and more saturated). Missing: Gate G12 numbers not measured; the lower edge is blurred for T >= 0.25 (`Renderer.ts:188`, `piece.ts:634-642`), so the 2 px edge rule may fail; the swatch-means-one-sheet-on-white rule (CR-13) is not built. Build W5 glue-wet.
- Note: A tissue swatch colour means one sheet on white.

**GLU-060 · Wet glue cockles paper** — *Partly met* (owner: build order) · deduced

- Wet glue cockles paper with a wavelength of 3-30 mm by thickness and crests running along the grain; once dried the cockle amplitude is ≤ 0.5x the wet amplitude, and firmer pressing smooths it.
- Source: Deduced from contact design §3.2 U3 cockle (CR-02); contact design §11.2 G20: Serves U014 (wet glue) and U020 (paper is anisotropic: wet paper expands across the grain).
- Check: Gate G20 on printer + PVA, glueWet 1 vs 0 and Pressing 0 vs 1.
- Evidence: `app/src/render/shaders/paper.ts:184-213` cockleHD (buckles 5-50 mm, elongated along the grain); `app/src/render/shaders/piece.ts:393-412`; `app/src/glue/glueMap.ts:126-129` glueCockleFactor (wet glues x paper cockle x amount). Missing: No wet vs dried amplitude (dried <= 0.5x), no smoothing by pressing, wavelength not set by thickness, gate G20. Designed in contact design §3.2 U3 (CR-02); build W3 rc U3 and W5 glue-wet.
- Note: Tissue (< 0.05 mm) uses locked creases.

**GLU-061 · Cockle cells about 30 mm** — *Partly met* (owner: build order) · deduced

- Wet-glue cockle forms cells about 30 mm across (20-40 mm), fixed in mm and independent of piece size; pieces under about 30 mm show at most one bump or plain curl; thinner paper cockles more, in smaller cells.
- Source: Deduced from U002 (17 Dec); `PAPER_MECHANICS.md` §10, §12 change 11; insights_contact C11 (research notes, not in repo); build order D15: C11 (design notes, not in repo); build order: build_plan D15 C11: Kajanto 1993; cockle must not scale with the piece (U026).
- Check: Dominant cockle wavelength 20-40 mm, same within ±15 % on 40 mm and 150 mm pieces.
- Evidence: `app/src/render/shaders/paper.ts:190-198` (cockle defined in paper mm, so it does not scale with the piece); build order D15 C11 -> rc U3 W3, glue-wet W5 (design notes, not in repo). Missing: Cells are about 15 x 6.5 mm, not about 30 mm (20-40); no thinner-paper-smaller-cells rule; no one-bump rule for pieces under 30 mm.
- Note: The 0.1-0.15 mm height index is a lower bound; real peaks reach about 1 mm; fit height on photos.

**GLU-062 · Wet expansion larger across the grain** — *Planned* (owner: build order) · deduced

- Wet expansion is 2.5-4× larger across the grain, so narrow pieces lying across the grain lift, curl and twist more (multiplier 1 + a·|sin(axis − grain)|, a about 0.5-1).
- Source: Deduced from U020 (18 Dec); insights_contact C11 (research notes, not in repo); insights_motion U8 (research notes, not in repo): Lindner 2018 hygroexpansion; orientation-dependent behaviour (U020).
- Check: Harness: narrow strip across vs along the grain; curl amplitude ratio ≥1.5.
- Evidence: build order D15 C11 -> rc U3 W3, glue-wet W5 (design notes, not in repo); insight C11 (research notes, not in repo). Missing: No code; no per-paper hygroexpansion data yet (PAP-38).
- Note: a is [E].

**GLU-063 · Wet swelling and drying timeline** — *Planned* (owner: build order) · deduced

- A thin piece glued with water-based glue swells within 0.05-0.55 s, lifts at the edges with the glued face convex within about 1 s, flattens over seconds as moisture evens out, and curls the other way after drying; the wet look and the cockle dry with separate time constants.
- Source: Deduced from `PAPER_MECHANICS.md` §10; insights_motion U8 (research notes, not in repo); insights_contact C11 (research notes, not in repo); insights_render R-10 (research notes, not in repo): Larsson 2009, Alava & Niskanen 2006; feeds the glue clock (wet, tacky, set).
- Check: Recorded frames: curl within 1 s glued face convex, flattens over seconds; card hardly reacts.
- Evidence: build order D15 C11 -> rc U3 W3, glue-wet W5 (design notes, not in repo); insight C11 timeline (research notes, not in repo); glue clock times in mark design §2.2 (design notes, not in repo). Missing: No code. No finished design describes the swell, edge-curl, flatten and reverse-curl timeline: the UI motion design does not include insight U8.
- Note: At risk of falling through: needs an explicit owner for the time-based curl.

**GLU-064 · Dried decoupage medium coat** — *Designed* (owner: build order) · deduced

- Tissue and decoupage styles show a dried-medium coat: under a grazing key the highlight breaks by ≥ 3 L\* along wrinkles while the diffuse colour changes by ≤ 1 L\*.
- Source: Deduced from contact design §4.4 Dried-medium coat (CR-14); contact design §11.2 G14b: Serves U001 (styles) and U014.
- Check: Gate G14b.
- Evidence: contact design §4.4 Dried-medium coat (CR-14), §11.2 G14b (design notes, not in repo); build order W5 glue-wet. Missing: No code.

**GLU-065 · Contact shadow at a piece's foot** — *Partly met* (owner: build order) · deduced

- The contact shadow at a piece's foot is monotonic and filled by the receiving sheet's subsurface spread: under the rake light it peaks at −8..−16 L\* on white and −12..−22 L\* on coloured paper within 0.15 mm, under the softbox −3..−6 L\*, and the lit side never darkens more than 0.5 L\*.
- Source: Deduced from contact design §5.1 contact shadow and AO (F5b, CR-11); contact design §11.3 G15: Serves U014 (layer contact realism).
- Check: Gate G15 per receiving paper class against 16 scattered white cards (CC0) and 02 stacked corners.
- Evidence: `app/src/render/shaders/shadow.ts:89-135` (contact shadows, AO, coloured shadows of translucent casters). Missing: No G15 profile (monotonic, filled by the receiver's subsurface spread, per receiving paper); the penumbra floor is still 0.12 mm (`shadow.ts:116`, R-02 wants 0.04 mm); no one-sided AO (R-07). Designed in contact design §5.1 (F5b, CR-11); build W3 rc S1.

**GLU-066 · How contact gates are measured** — *Designed* (owner: build order) · deduced

- Contact-realism gates are measured in L\* and ΔE00 (D65) on averaged profiles (≥ 40 profiles along ≥ 10 mm) under normalised light with no exposure fudge; a value below the measured noise floor is reported as 'not measurable', never pass or fail.
- Source: Deduced from U014 (18 Dec); build order: wave-1 tests-gates T1 brief; contact design §11 Measurement; contact design §13 prototype G: Bumps and bleed-through are subtle; measurements must be robust.
- Check: `contactgates.test.mjs` (L\*/ΔE00, FWHM, averaging, noise floor).
- Evidence: contact design §11 Measurement, §13 (design notes, not in repo); build order W1 tests-gates T1: `scripts/contactgates.mjs` and `scripts/__tests__/contactgates.test.mjs` (design notes, not in repo). Missing: The gate scripts do not exist in the repo yet.

**GLU-067 · God-like gluing is perfect** — *Planned* (owner: build order) · deduced

- God-like gluing, pressing and placing are also perfect: glue perfectly even, no squeeze-out, no bubbles.
- Source: Deduced from U048 (18 Dec); build-order decision 17: 'No mistakes' applies to every skill-driven system, not just cutting.
- Check: Render at ladder 1: no squeeze-out, no bubbles, uniform glue.
- Evidence: build-order decisions 17 and 20 (God-like glue perfectly even, no squeeze-out, no bubbles; D19 superseded; W1 model-mixer amendment) (design notes, not in repo). Missing: Glue has no skill input today; the contact design still says God-like halves the remaining errors and must be amended.

**GLU-068 · Glue states wet, tacky and set** — *Designed* (owner: build order) · deduced

- Glue has three states: wet, tacky and set.
- Source: Deduced from work log 7 §5 (markdesign): Peel marks and wet darkening depend on how far glue has dried.
- Check: Glue state visible in tests and in the peel behaviour.
- Evidence: mark design GLUE_CLOCK, wet/tacky/set (design notes, not in repo); build order D4 (glue states wet/tacky/set), W1 M1, W3 M2. Missing: No code (no peel/ module).

**GLU-069 · Glue drying is render-only** — *Designed* (owner: build order) · deduced

- The card-level Glue drying setting (Just glued to Dry) changes only render-time effects (wet fills, front film, cockle amplitude, lift fade) and never changes geometry or triggers a piece rebuild.
- Source: Deduced from contact design §10 D10; contact design §6.2: Serves U014; drying is a state, not a skill, and must be cheap to scrub.
- Check: Dragging Glue drying causes 0 rebuilds (build counter) and changes only wet appearance.
- Evidence: contact design §10 D10, §6.2 (design notes, not in repo); build order W5 glue-wet. Missing: No Glue drying setting exists.
- Note: The slider's right end now reads 'Set', not 'Dry' (GLU-070).

**GLU-070 · Glue drying slider and default** — *Designed* (owner: build order) · deduced

- The glue drying slider runs from 'Just glued' (left) to 'Set' (right) and defaults to Set for every style until the wet-glue gate G9b passes; after that the Kindergarten style opens at 0.40.
- Source: Deduced from U014 (18 Dec); build order: build_plan D4, D13 (contact O2); contact design §6.3; contact design open questions O2; work log 7 §5 (contact design): Wet glue look is unproven until its gate passes; a dry default keeps defaults usable.
- Check: New cards in every style show glue Set; the slider ends read Just glued ↔ Set.
- Evidence: build order D4 and D13 O2 (design notes, not in repo); contact design §6.3, O2 (design notes, not in repo); build order W1 model-mixer, W5 glue-wet. Missing: No slider yet.
- Note: Replaces: contact design R3 default 'Dry' wording.

**GLU-071 · One glue clock for peel and look** — *Designed* (owner: build order) · deduced

- One glue clock (how wet the glue is over time per layer) drives both peel behaviour and the wet-glue look.
- Source: Deduced from U014 (18 Dec); U016 (18 Dec); build order: build_plan D8 A2: Two separate wetness models would disagree (piece looks dry but peels wet).
- Check: `render/wet.ts` reads GlueClockApi.wetness; layers without a clock fall back to the mixer's glueWet.
- Evidence: build order D8 A2: `peel/clockApi.ts` (M2, W3) is the only glue clock; `render/wet.ts` (glue-wet, W5) reads it (design notes, not in repo). Missing: No code.
- Note: Re-render tick at most 1 Hz while glue dries.

**GLU-072 · Glue clock per glue type** — *Designed* (owner: build order) · deduced

- Glue sets on a compressed real-time clock per glue (glue stick tacky at 20 s, set at 60 s, cured at 5 min; PVA 60 s, 3 min, 10 min; hot glue 2 s, 5 s, 60 s; foam pads and tape tacky at once), and the glue state at each lift is stored so marks never change later.
- Source: Deduced from mark design §2.2 GLUE_CLOCK: Serves U016 (marks depend on whether glue is wet or set) and determinism.
- Check: U2 clock tests; E5 with an injected clock: a short move at 10 s smears, a move at 10 min tears.
- Evidence: mark design §2.2 GLUE_CLOCK (design notes, not in repo); build order W1 M1, W3 M2. Missing: No code.
- Note: A put-down time in the future reads as 'just now'; the clock is injectable for tests and ?ids=fixed.

**GLU-073 · Wetness from setting and clock** — *Designed* (owner: build order) · deduced

- The wetness the contact renderer uses is the maximum of the card's Glue drying setting and the glue clock in the marks modes (the card setting only in Dry fit), quantised to 8 levels, re-rendering at most once per second.
- Source: Deduced from mark design §2.2 wetness (F9); mark design §8 A2: Joins U014's wet darkening with U016's glue clock without continuous re-rendering.
- Check: GlueClockApi.wetness unit tests; engine re-renders ≤ 1 Hz.
- Evidence: mark design §2.2 wetness (F9), §8 A2 (design notes, not in repo); build order W3 M2, W5 M3b (<= 1 Hz tick). Missing: No code.
- Note: Open ask: rename the Glue drying end 'Dry' to 'Set' to avoid clashing with 'Dry fit' (Q16). The 'open ask' in the ledger notes (rename 'Dry' to 'Set') is already decided by build order D4 (see GLU-070).

**GLU-074 · Moving in wet glue smears** — *Designed* (owner: build order) · deduced

- Moving a piece in wet glue smears when the travel is ≤ max(8 mm, half the smear length) (smear, leading bead 0.5-2 mm, tramlines) and is a wet lift when longer.
- Source: Deduced from mark design §2.3 (R8): Serves U001 (smearing of glue) and U016.
- Check: E5 fake clock; U4 wet slide vs lift.
- Evidence: mark design §2.3 (R8) (design notes, not in repo); build order W1 M1, W3 M2, W5 M3b. Missing: No code.

**GLU-075 · Wet smear streak shape** — *Designed* (owner: build order) · deduced

- A wet-glue smear streaks within 10° of the move direction, its tail is bounded by the glue's smear length, and it ends in a bead.
- Source: Deduced from mark design §2.3; mark design §6.3 C8: Serves U001 (smearing of glue) and U016.
- Check: C8 against the glue-bleed photo.
- Evidence: mark design §2.3, §6.3 C8 (design notes, not in repo); build order W6 M5 calibration. Missing: No code.

**GLU-076 · Glitter: glue first, then pour** — *Designed* (owner: build order: L5, glitter and sticker design) · user

- Glitter can be added by putting glue down first and then pouring glitter over it.
- Source: U031, 18 Dec.
- Check: A glitter tool requires a glue area, then a pour step.
- Evidence: glitter design §1 (design notes, not in repo); build order §5 later wave L5 (design notes, not in repo); no pour/blow glitter in code: LayerKind is image|text|shape|tape|glue (`app/src/model/types.ts:144`). Missing: No code. Today there is only a glitter-glue glue type (`app/src/model/glues.ts:9`) and glitter card paper.
- Note: User requirement U031.

**GLU-077 · Glitter blown toward the top of the screen** — *Designed* (owner: build order: L5, glitter and sticker design) · user

- After pouring, loose glitter is blown off, towards the top of the screen.
- Source: U031, 18 Dec. The user wrote 'blow it gets blown off'.
- Check: The blow step animates loose glitter moving toward the top of the screen and off the card.
- Evidence: glitter design §1.3 (design notes, not in repo); build order §5 L5. Missing: No code.
- Note: User requirement U031.

**GLU-078 · Glitter stays mostly on the glue** — *Designed* (owner: build order: L5, glitter and sticker design) · user

- After blowing, glitter stays mostly where the glue was.
- Source: U031, 18 Dec. The user wrote 'the party with glue': the part.
- Check: Most remaining glitter lies inside the glue area.
- Evidence: glitter design §0 D5, §3.2 (design notes, not in repo); build order §5 L5. Missing: No code.
- Note: User requirement U031.

**GLU-079 · Some stray glitter remains** — *Designed* (owner: build order: L5, glitter and sticker design) · user

- Some stray glitter remains elsewhere on the card.
- Source: U031, 18 Dec.
- Check: A few glitter particles remain outside the glue area.
- Evidence: glitter design §3.2, §8 G-R9 (design notes, not in repo); build order §5 L5. Missing: No code.
- Note: User requirement U031.

**GLU-080 · Glitter caught in layer seams** — *Designed* (owner: build order: L5, glitter and sticker design) · user

- Glitter gets caught in the seams between layers.
- Source: U031, 18 Dec.
- Check: After blowing, glitter collects along piece edges and overlaps.
- Evidence: glitter design §3.2 seams (design notes, not in repo); build order §5 L5. Missing: No code.
- Note: User requirement U031.

**GLU-081 · Glitter tool with three steps** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter is one tool (key J) with three steps shown as tabs, Glue · Pour · Blow, that advance by themselves after each step; each step also works on its own (pour without glue, blow any glitter layer).
- Source: Deduced from U031 (18 Dec); glitter design §1 (design notes, not in repo): The user's sequence: glue first, pour, blow.
- Check: Flyout tabs and auto-advance in a UI test.
- Evidence: glitter design §1 (design notes, not in repo); build order §5 L5. Missing: No code.
- Note: Owner: glitter/sticker design (later wave L5; L6 is the workspace).

**GLU-082 · Ways to lay glue for glitter** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glue for glitter can be put down with the brush, as a filled shape, as typed words written in glue strokes (glitter lettering), or on a piece ('Cover it' or 'Outline it'); glue on a piece moves, rotates, scales, restacks and is deleted with it.
- Source: Deduced from U031 (18 Dec); glitter brief Part 2 (glitter lettering); glitter design §1.1: Classic glitter-lettering technique; glue must follow its host.
- Check: Move a piece: its glue and held glitter follow in the same undo step.
- Evidence: glitter design §1.1; glitter brief Part 2 (design notes, not in repo). Missing: No code.

**GLU-083 · Pouring glitter controls** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Pouring is a drag over the card (holding still pours more) or a one-click 'Shake over the glue' over all fresh glue; controls are colour, flake size (Ultrafine to Chunky, Mix), Amount ('A pinch' to 'Loads') and stream width; spill comes from skill, not a slider; pouring with no fresh glue shows a one-time friendly warning but is allowed.
- Source: Deduced from U031 (18 Dec); glitter design §1.2: Physical pour with sensible defaults.
- Check: One pour gesture = one undo step 'Pour gold glitter'.
- Evidence: glitter design §1.2 (design notes, not in repo). Missing: No code.

**GLU-084 · Blowing glitter controls** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Blowing sends loose glitter towards the top of the screen by default (8-way dial plus free angle, converted through the view), with Gentle/Normal/Hard strength inside the measured range of human breath, an aimed blow by dragging, 'Blow again' on what is left and 'Tap off the extra'.
- Source: Deduced from U031 (18 Dec); glitter design §1.3: 'Blow it gets blown off towards the top of the screen.'
- Check: Default blow direction is up the screen at any view rotation.
- Evidence: glitter design §1.3 (design notes, not in repo). Missing: No code.

**GLU-085 · Where glitter ends up** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter mostly stays on wet glue (wet glue holds the first layer and is never moved by a blow); some strays remain elsewhere, more downwind with streaks, and glitter is caught at seams: windward up-steps fill with a wedge, lee bands behind down-steps catch some, lifted edges trap flakes; fine glitter catches much more than chunky.
- Source: Deduced from U031 (18 Dec); glitter design §0 D5, §3.2: Aeolian-transport research applied to the user's description.
- Check: G-S1 wet holds under hard blows; G-S2 windward line ≥ 5× strays below, lee line present and thinner; G-S3 fine ≥ 5× chunky per mm of edge.
- Evidence: glitter design §0 D5, §3.2 (design notes, not in repo). Missing: No code.
- Note: Lee/windward strengths are estimates (no seam photo yet).

**GLU-086 · Off-glue glitter by skill** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Off-glue glitter retention after the default blow follows skill, monotone across the ladder, within ×0.5-×2 of research bands averaged over 8 seeds (about 8-15 % at Daycare, 4-8 % at Kindergarten, 1-3 % at Weekend crafter, 0.3-1 % at Master paper artist and 0.05-0.3 % at God-like, where it is the physics floor of static cling, not a mistake).
- Source: Deduced from U031 (18 Dec); glitter design §8 gate G-R9 (revision 2): Testable form of 'some glitter remains other places'.
- Check: G-R9 on the A6 card, 8 seeds; merging blocked until calibrated.
- Evidence: glitter design §8 gate G-R9 (design notes, not in repo). Missing: No code; the measured prototype is still 2-3.5× too high at the low levels (calibration G-cal pending).
- Note: The latest glitter design states the bands on the five levels plus midpoints. God-like keeps a small stray share because cling is physics (× 0.75 at God-like), while every mistake term is 0 (U048); GLU-094 sets spill, a mistake, to 0 at God-like.

**GLU-087 · Blown glitter lands on the desk** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Blown-off glitter leaves over the card edge and lands on the desk 2-40 mm downwind (capped at 4000 flakes per layer); tidy makers catch most of it on a sheet (desk share 100 % at the bottom to 10 % at the top).
- Source: Deduced from U031 (18 Dec); U033 (18 Dec); glitter brief ADDED NOTE workspace; glitter design §1.3, §8: Stray glitter also lands on the desk.
- Check: G-S4 desk landings downwind within 40 mm.
- Evidence: glitter design §1.3, §8 (design notes, not in repo); workspace design (desk scraps) for the desk landings. Missing: No code.

**GLU-088 · Glitter layer stores recipe and deposit** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter is a new z-ordered layer kind that stores both the recipe (pours and blows with seeds) and the resulting flakes as a compact binary deposit asset with the card, so undo, redo, reopening and export reproduce it exactly; the app never re-simulates on its own, and 'Redo the glitter' replays the recipe on the card as it is now as one undo step.
- Source: Deduced from U015 (18 Dec); U031 (18 Dec); glitter brief simulation; glitter design §0 D1-D2, §2: Results stored as data; one pour lands on many things at once.
- Check: G-D1: worker and main thread produce byte-identical deposits; reopen gives identical render.
- Evidence: glitter design §0 D1-D2, §2 (design notes, not in repo); build order §5 L5 (new layer kind via LAYER_KINDS and a normalize guard). Missing: No code.

**GLU-089 · Glitter follows changes beneath it** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter keeps its place when things beneath it change: held glitter follows its glue and host; in Dry fit, glitter on or caught by a moved piece follows it or disappears as if never trapped; in the glued modes a moved or removed piece sheds most loose glitter at its old place and leaves a glitter outline of where its edge was ('glitter gets everywhere'); a quiet chip offers 'Redo the glitter', never automatically.
- Source: Deduced from U016 (18 Dec); U031 (18 Dec); glitter brief (moved or deleted pieces); glitter design §5: Aligns glitter with editing modes and marks.
- Check: Harness scene glitter-later in each mode; resolveFlake table test.
- Evidence: glitter design §5 (design notes, not in repo). Missing: No code; also depends on editing modes (mark design, W1-W6).

**GLU-090 · Pieces on top cover glitter** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Pieces placed later on top of glitter hide it and drape over it (glitter writes height), and a glitter layer moves just above a host that is restacked above it unless the user moved the glitter layer down.
- Source: Deduced from U014 (18 Dec); U031 (18 Dec); glitter design §5.3, §6.1: Flakes under a piece telegraph a tiny bump.
- Check: Place a sticker over glitter: bumps visible.
- Evidence: glitter design §5.3, §6.1 (design notes, not in repo). Missing: No code; drape over glitter also needs the contact render-under (W3).

**GLU-091 · Glitter in For keeps** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- In For keeps, undoing a pour tips the loose glitter off onto the desk (held glitter stays), blows, tap-offs and colour changes cannot be undone ('blown glitter can't be put back'), and deleting a glitter layer first brushes it off (a residue stays) and a second delete picks out the last bits.
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); glitter design §1.4, §5.2: Hardcore mode: physical acts can only be undone physically.
- Check: Harness scene glitter-keeps.
- Evidence: glitter design §1.4, §5.2 (design notes, not in repo). Missing: No code.

**GLU-092 · Glitter colours** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter colours are Gold, Silver, Red, Green, Blue, Copper, Pink, Purple, Holographic, Holographic gold, Iridescent, Snow white and Any colour, plus Christmas mix and Snowfall mixes; re-colouring is render-only and one undo step; no brand names.
- Source: Deduced from U031 (18 Dec); glitter design §6.6: Colour choices the brief listed, with plain names.
- Check: String grep gate for brands.
- Evidence: glitter design §6.6 (design notes, not in repo). Missing: No code.

**GLU-093 · Pour and blow animations** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- The pour animation shows grains falling from the pointer and the blow shows a breath cone and flakes flying off along simulated paths (about 250 ms per puff, ≤ 1.2 s); animations never block input (any new action fast-forwards them), durations do not depend on skill, the result is committed before the animation, and Less motion gives one ≤ 90 ms fade.
- Source: Deduced from U019 (18 Dec); U031 (18 Dec); glitter brief Animation; glitter design §7: Quick and satisfying, never blocking, with a reduced-motion alternative.
- Check: Less-motion end states equal; input during animation lands immediately.
- Evidence: glitter design §7 (design notes, not in repo). Missing: No code.

**GLU-094 · Skill shapes glitter through channels** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Skill changes glitter results without a new mixer channel: glue patchiness and flooding (Spread, Gluing), a second layer when pressed (Press), pour aim, spill and clumps (Place), tapping off, puff aim, steep puffs, finger smudges and desk share (Tidy); every option works at every level.
- Source: Deduced from U031 (18 Dec); U034 (18 Dec); glitter design §8: 'Patchy glue gives patchy glitter; missed spots; blow strength.'
- Check: Effects table monotone across the ladder.
- Evidence: glitter design §8 (design notes, not in repo). Missing: No code; needs the maker mixer channels (W1/W3).
- Note: God-like must have no mistakes (U048): skinned/starved glue, spill and smudges are 0 at God-like. Replaces: glitter design 'God-like halves the remaining errors' (contact D22).

**GLU-095 · Glitter copies differ** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Copies of a glitter layer get a new render variant so copies are imperfect, like other copies.
- Source: Deduced from U019 (18 Dec); glitter design §2.1: Imperfect-copy rule.
- Check: Duplicate glitter: different glint set.
- Evidence: glitter design §2.1 (design notes, not in repo). Missing: No code.

**GLU-096 · Glitter cannot be dragged** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter layers cannot be dragged or transformed directly ('Glitter stays where it landed. Blow it, tap it off or brush it off.').
- Source: Deduced from glitter design §2.1: Physical behaviour; glitter is not a movable piece.
- Check: Drag attempt shows the message.
- Evidence: glitter design §2.1 (design notes, not in repo). Missing: No code.

**GLU-097 · Glitter renders as glinting facets** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter renders as metallic or holographic facets with tilted normals that glint per rig light (only a few percent sparkle; the rest read as coloured grit), with holographic flakes showing at least 3 hues under one light, fine glitter drawn procedurally at zoom-independent density, glints kept HDR into capture modes, and the glue visible as a glossy area underneath.
- Source: Deduced from U004 (17 Dec); U031 (18 Dec); glitter design §6: Real-time glint research applied cheaply.
- Check: G-R6 hue bins; G-R1 lettering vs real scans; G-R2 scanner grit; G-R5 brightness spread ≥ 4 stops.
- Evidence: glitter design §6 (design notes, not in repo); precursor: glitter card flakes glint per light in `app/src/render/shaders/piece.ts:584-611`. Missing: No poured-glitter rendering.

**GLU-098 · Glitter glints never flicker** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter glints are deterministic and never flicker: no time input, byte-identical renders with fixed ids, a 1 px pan never changes which flakes glint, zoom changes glint energy by ≤ 15 %, and export tiles have no seams.
- Source: Deduced from U031 (18 Dec); glitter brief (no flicker); glitter design §6.7, G-D3-G-D6: Glints that do not flicker when nothing moves.
- Check: G-D3, G-D4 (viewport vs export ≤ 2/255, seams ≤ 1/255), G-D5, G-D6.
- Evidence: glitter design §6.7, G-D3 to G-D6 (design notes, not in repo). Missing: No code.

**GLU-099 · Glitter flake size and anti-aliasing** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter flakes are 0.2-0.6 mm; below about 2 px their glints are anti-aliased instead of flickering.
- Source: Deduced from U031 (18 Dec); `RENDER_REALISM.md` §4 scale table; `RENDERING.md` glitter cell: U031 adds glitter; the scale rule keeps it from shimmering at fit zoom.
- Check: Moving the view over glitter shows ≤2 % luma flicker (as RG19).
- Evidence: `references/research/RENDER_REALISM.md` §4 scale table; precursor: glitter card flakes 0.32 mm with a pixel-size floor, `app/src/render/shaders/piece.ts:587`. Missing: No poured-glitter flakes; RG19-style flicker gate not built.

**GLU-100 · Glitter controls keyboard reachable** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter controls are keyboard reachable (Blow takes Enter, the direction dial steps by 45° with arrows), status goes to the live region, and the properties panel shows a plain stats line (flakes on glue, loose, caught at edges, on the desk).
- Source: Deduced from glitter design §9: Accessibility and clarity.
- Check: Keyboard UI test.
- Evidence: glitter design §9 (design notes, not in repo). Missing: No code.

**GLU-101 · Sticker as a cut-out option** — *Designed* (owner: build order: L5, glitter and sticker design) · user

- Sticker is one of the options for a cut-out.
- Source: U031, 18 Dec. Read as a sticker material and die-cut style stuck on instead of glued.
- Check: A piece can be made a sticker and renders as one (glossy or label material, sticker border).
- Evidence: sticker design §0, §1 (design notes, not in repo); build order §5 L5; no sticker in code: GlueTypeId has no sticker glue (`app/src/model/types.ts:50-59`). Missing: No code.
- Note: User requirement U031.

**GLU-102 · Sticker is a glue, not a layer** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- A sticker is not a new layer kind: any image, text or shape piece becomes a sticker when its glue is the self-adhesive 'Sticker' glue; it is usually on a sticker face, with the cut margin as a white border, cut by die, plus a small optional sticker block (adhesive, coating, sheet or single, per-letter).
- Source: Deduced from U031 (18 Dec); sticker design §0, §1 (design notes, not in repo): Reuses everything a printed piece already does (AI mat, masks, print modes, letters, contact, marks).
- Check: Make it a sticker on image, text and shape layers works; one 'isSticker' test drives sticker behaviour.
- Evidence: sticker design §0, §1 (design notes, not in repo). Missing: No code.
- Note: Owner: glitter/sticker design (later wave L5).

**GLU-103 · Six sticker faces** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Six sticker faces exist as paper types: Paper (matte label with a thin white core fringe), Vinyl (glossy, conforms, no fringe), Clear (nearly invisible film; ink reads as coloured glass; air under it looks silvery), Foil (mirrors the room, never flat grey), Puffy (a raised soft dome with a short shadow) and Glitter (dense sparkle, crisp edge, no strays).
- Source: Deduced from U031 (18 Dec); sticker brief Part 1 (materials); sticker design §3: Sticker materials the brief listed, with physics from research.
- Check: Gates G3 fringe, G4 foil (dark/light means differ ≥ 150 levels), G5 glitter (no sparkle outside outline), G6 puffy shadow 0.5-2 mm, G7 clear edge line.
- Evidence: sticker design §3 (design notes, not in repo). Missing: No code.

**GLU-104 · Every sticker combination works** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Every combination works (no gating): a sticker face with another glue renders as that material glued that way, any paper with sticker glue is a self-adhesive label of that paper, and hand-cut stickers use any cut tool with the hand-cut wobble.
- Source: Deduced from U034 (18 Dec); U036 (18 Dec); sticker design §1.3, T7: No skill or option gating.
- Check: T7: every face × tool × glue × ladder stop builds and renders.
- Evidence: sticker design §1.3, T7 (design notes, not in repo). Missing: No code.

**GLU-105 · Sticker border in millimetres** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- The sticker border is in physical mm (0-6 mm; default 1.5 mm, shrinking to 2.5 % of the smaller side but not under 0.6 mm), with White, Same as sticker or No border; inner corners are rounded and narrow gaps bridged; the border is computed in the piece's own frame so rotation never changes it.
- Source: Deduced from U026 (18 Dec); U029 (18 Dec); U031 (18 Dec); sticker design §6.1, §6.3: Real die-cut stickers have an even, round-cornered white border.
- Check: G1 border 1.0-1.6 % of a 120 mm sticker's height; T3 rotation by 37° leaves border within ±0.05 mm.
- Evidence: sticker design §6.1, §6.3 (design notes, not in repo). Missing: No code.

**GLU-106 · Rescaled sticker re-cut rule** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- A rescaled sticker keeps its cut until the border would drift more than 0.15 mm (or the shared resize threshold is passed), then re-cuts back to its mm border.
- Source: Deduced from U026 (18 Dec); sticker design §6.2, T5: Shared resize rule applied to borders.
- Check: T5: 1.05× no re-cut; 1.2× re-cut with border 1.5 ± 0.1 mm.
- Evidence: sticker design §6.2, T5 (design notes, not in repo). Missing: No code; also needs the shared resize threshold (csg W2-W3).

**GLU-107 · Stickers default to die cut** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Stickers default to the die cut; kiss-cut (from a sheet) and die-cut (single) stickers look the same on the card and differ only in the desk scrap; laser-cutting a vinyl sticker shows a short friendly note (real makers never laser PVC) but is not blocked.
- Source: Deduced from U031 (18 Dec); sticker design §6.4, Q6: Realistic defaults, no gating.
- Check: Default sticker tool is die after the die/laser split.
- Evidence: sticker design §6.4, Q6 (design notes, not in repo). Missing: No code; the die/laser split is in the laser design (print-adjust job).
- Note: Replaces: sticker design default tool 'laser' labelled 'Die / laser cut' (before the split).

**GLU-108 · Sticker laying defects by skill** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Laying a sticker by hand produces seeded application defects driven by skill: misalignment (angle and offset, written into the transform), trapped air bubbles aligned with the smoothing direction (venting at edges), lifted corners (sharper corners and across-grain edges lift more), dust and fibre bumps near edges, adhesive fingerprints, and pleats on big, poorly laid stickers.
- Source: Deduced from U031 (18 Dec); sticker brief Part 1 (defects, skill); sticker design §4: Research on pressure-sensitive adhesive application.
- Check: Contract self-test numbers; G2 neatness vs real dot-sticker scan.
- Evidence: sticker design §4 (design notes, not in repo). Missing: No code.

**GLU-109 · Sticker skill uses existing channels** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Sticker skill uses existing channels: Placing sets angle and offset error, Pressing (shown as 'Rubbed down') sets lay quality, bubbles, lifts and pleats, Tidiness sets dust, fibres and fingerprints, Cutting applies only to hand-cut stickers; Gluing and Spreading do not apply.
- Source: Deduced from U014 (18 Dec); U031 (18 Dec); sticker design §4.1: Skill = how neatly it is stuck down.
- Check: Mixer mapping review.
- Evidence: sticker design §4.1 (design notes, not in repo). Missing: No code; needs the maker mixer channels.

**GLU-110 · Sticker neatness spans the ladder** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Sticker neatness spans the ladder: Daycare visibly crooked (about 8°, a few mm off, bubbles, lifted corners, dust, fingerprints, pleats); Weekend crafter about 2° off with rare bubbles; Master paper artist under a degree with rare small defects; God-like has no lay mistakes while keeping material physics (white fringe, tents over lower edges, wrinkle fans).
- Source: Deduced from U031 (18 Dec); U044 (18 Dec); U048 (18 Dec); sticker design §4.1, §4.6: Ladder anchors applied to stickers; God-like = no mistakes.
- Check: G2: dot-sticker scatter ≥ 1.7× factory at low levels, under ½ at Master and God-like; God-like mistakes = 0.
- Evidence: sticker design §4.1, §4.6 (design notes, not in repo). Missing: No code.
- Note: The latest sticker design gives its table at the five levels plus midpoints, with God-like at zero tilt, offset, bubbles, lifts, dust, prints and folds. Replaces: sticker design 'God-like halves a Master paper artist's mistakes' (0.35°, q 0.95).

**GLU-111 · Rubbing down only removes defects** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Rubbing a sticker down harder (or raising its skill) only removes or shrinks defects, never moves them; 'Lay it again' reshuffles everything.
- Source: Deduced from U021 (18 Dec); U032 (18 Dec); sticker design §4.7, T4: Temporal coherence: live sliders must not make defects jump.
- Check: T4 self-test and build-level check.
- Evidence: sticker design §4.7, T4 (design notes, not in repo). Missing: No code.

**GLU-112 · Stickers drape over lower layers** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- A sticker drapes over lower layers like other thin pieces (vinyl hugs a step closer than paper; pressing harder hugs closer), shows a lower sticker's outline as a ridge, and stiff faces (paper, clear, foil) wrinkle in a short fan over raised corners of cardstock or thicker, which pressing cannot remove; vinyl stretches and puffy squashes instead.
- Source: Deduced from U014 (18 Dec); U031 (18 Dec); sticker brief (bump over underlying layers); sticker design §5: Thin vinyl conforms more than paper.
- Check: G9 stacked stickers ridge; wrinkle fan counts table.
- Evidence: sticker design §5 (design notes, not in repo). Missing: No code; drape needs the contact render-under (W3).
- Note: Wrinkle fans in a later phase, one tiny program.

**GLU-113 · Sticker edges act as glitter seams** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Sticker edges are glitter seams (fine flakes stop there), lifted sticker corners are glitter traps, sticker glue has no squeeze-out, and glitter laid before a sticker is covered by it.
- Source: Deduced from U031 (18 Dec); sticker design §5.4: Stickers and glitter must meet consistently.
- Check: Glitter seam scene with a sticker.
- Evidence: sticker design §5.4 (design notes, not in repo). Missing: No code.

**GLU-114 · Moving a stuck sticker** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Moving a stuck sticker in Stuck down or For keeps peels and re-lays it (marks on the card, wear on the sticker, new misalignment and bubbles); in Dry fit moves are exact and free; sticker glue is tacky at once, set from 2 min and cured from 10 min, and never slides.
- Source: Deduced from U016 (18 Dec); U031 (18 Dec); sticker design §7.1: Editing-mode rules applied to stickers.
- Check: Mode table tests.
- Evidence: sticker design §7.1 (design notes, not in repo). Missing: No code; needs editing modes (mark design).

**GLU-115 · Peeling a sticker** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Peeling a sticker follows the shared weakest-link peel engine: vinyl and other films never tear through (fast peels tear card fibres, slow peels leave adhesive islands), a ripped paper sticker leaves its white face layer and adhesive residue, stickers on coated or photo paper can pick the coating, removable adhesive peels clean, and vinyl peels cleanly off vinyl.
- Source: Deduced from U031 (18 Dec); sticker brief (peeling off); sticker design §7.2: Real sticker removal physics.
- Check: T9 outcome table ±2 % at N 4000; G8 removal vs real photos.
- Evidence: sticker design §7.2 (design notes, not in repo). Missing: No code; needs the peel engine (mark design M1).

**GLU-116 · Peeled stickers wear** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Peeled stickers wear: hold drops with each peel (a careful peel re-sticks at 0.8; one rip off cardstock and it no longer stays down), fluff collects on the adhesive, paper creases and curls at the start corner, vinyl stretches; a re-laid worn sticker lifts more, and a 'tired' sticker lifts at every corner with a status message.
- Source: Deduced from U019 (18 Dec); U031 (18 Dec); sticker brief (re-stuck stickers); sticker design §7.3-§7.4: 'Re-stuck stickers have lifted edges and fluff; vinyl stretches.'
- Check: Wear table tests; For keeps put-back shows wear.
- Evidence: sticker design §7.3-§7.4 (design notes, not in repo). Missing: No code.

**GLU-117 · Sticker controls in the UI** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Sticker UI appears in five places: a Sticker toggle on the cutting mat (Border slider and face chips), a 'Sticker' glue chip (showing only 'Rubbed down'), a Sticker look section (face, border, Permanent/Removable, coating, sheet or single, each letter its own sticker, 'Lay it again'), 'Make it a sticker' / 'Turn back into paper' commands (one undo step each) and 'Add → Sticker…'; plus three style presets (Sticker book, Paper labels, Sparkly stickers).
- Source: Deduced from U031 (18 Dec); sticker design §10: Discoverable everywhere a sticker is chosen.
- Check: T8 UI tests.
- Evidence: sticker design §10 (design notes, not in repo). Missing: No code.

**GLU-118 · Duct tape tears along its threads** — *Partly met* (owner: duct-tape job) · user

- A torn end of duct tape is nearly straight along the tape width, with a few small steps of about one thread pitch, so it reads as a clean staircase on the x and y axes, not a wavy paper tear.
- Source: U057, 18 Dec. 'the tape needs better ripping. dukt tape for example rips mostly cleanly along x and y axis because of the internal threads' (U057, third paragraph).
- Check: Close-up of duct tape ends at zoom 3 and at export scale next to real photos; unit tests that the end offsets are piecewise constant with almost no slope.
- Evidence: Built on 18 Dec. Duct tape tears now use a new end style, "scrim tear" (`app/src/glue/tapeLook.ts`, `scrimEnd`). A torn end is nearly straight (about 1 degree) and steps in whole weft pitches (1.7 mm); 60 seeds in `tapeLook.test.ts` check that ends are piecewise constant on at most +-2 levels with at most 8 risers, every step is 1 or 2 pitches and the mean tilt is under 0.03 rad; 15 percent of duct ends stay the old clean scissors cut. Before and after close-ups at zoom 1 and 3 on white and red cards, six seeds, were looked at next to 11 real photos (`references/28-duct-tape-tears/`). Masking, clear, washi and electrical tape are unchanged: 24 golden profile and spec hashes recorded before the edit still match, and 12 tapes in 5 views (including the auto tape corners) differ by 0 pixels. Missing: the lengthwise rip along the cloth (a ragged edge with a dense fringe of threads) is not built; it needs a second profile axis. Duct tape with an existing seed gets a new look. All numbers are estimated from photos with no ruler (about plus or minus 30 percent).
- Note: Masking, clear, washi and electrical tape must look exactly as before.

**GLU-119 · Only a few threads poke out of a duct tape tear** — *Met* (owner: duct-tape job) · user

- Only a few broken threads stick out of a torn duct tape end (a handful, often two or three neighbours together, 1 to 6 mm long, straight along the tape), not a fuzz on every row.
- Source: U057, 18 Dec. '...but a few of them can often end up poking out' (U057, third paragraph).
- Check: Count the poking threads per end in the unit test (under 12% of the rows, at least one on most seeds); look at the close-ups.
- Evidence: Built on 18 Dec (`scrimEnd` in `app/src/glue/tapeLook.ts`): threads sit on the warp row grid in small clusters on a few percent of the rows, 0.5 to 6 mm long and skewed short (median under 3 mm); `tapeLook.test.ts` over 60 seeds checks the poking-thread share is under 12 percent of the rows on every end, at least 85 percent of ends have one, lengths are within 0.5 to 6 mm and the result is deterministic by seed. Looked at in the close-ups. Thread counts per cm come from only a handful of photographed ends (the weakest number).

**GLU-120 · Duct tape shows its cloth threads** — *Met* (owner: duct-tape job) · user

- The woven cloth under the film of duct tape is visible as texture: warp and weft threads with relief and small brightness differences under the gloss, fading smoothly when zoomed out (no moire).
- Source: U057, 18 Dec. 'those internal threads also add more texture to that tape' (U057, third paragraph).
- Check: Close-up screenshots at zoom 3, export scale and 33%, next to real photos.
- Evidence: Built on 18 Dec (`app/src/glue/shaders.ts`, tape shader only): a scrim texture with warp grooves, weft dashes, relief and per-yarn brightness under the gloss, mean-preserving and faded when its pitch is under about 2 pixels, so it does not moire when minified; looked at at zoom 3, export scale and zoom 0.4, 0.7 and 1.0 (zoom 0.22 was shot but not viewed). The scrim reads slightly regular (a bit like ruled paper) at zoom 3; an A/B against a photo at equal magnification was not done.

**GLU-121 · Hot glue looks like real hot glue** — *Partly met* (owner: hot-glue job) · user

- Hot glue reads as real: a smooth rounded contour with no stair steps, a milky to clear body that lets the paper show through, soft highlights and a thin bright rim (no dark outline), a soft contact shadow, domed blobs with a pointed tail, thin spread film at squeeze-out edges, a few wispy strings, a realistic size in mm.
- Source: U058, 18 Dec. "the hot glue doesn't look quite right".
- Check: Before and after close-ups on three seeds and three papers next to real photos; tests of contour smoothness, strings and sizes.
- Evidence: Built on 18 Dec (`app/src/glue/hotGlue.ts`, `hotGlueCodec.ts`, `hotGlueShader.ts`, `hotGlue.test.ts` with 12 tests): the map stores a signed distance (G) and the thickness in mm (B) instead of a coverage mask, so the outline is smooth at any zoom (a test guards that the distance never jumps more than 0.2 mm between neighbouring pixels over 24 seeds); the shader is a lens: refracted backdrop, a faint amber tint where thick, a milky veil, soft highlights, a thin rim bright on the lit side, a soft contact shadow, small bubbles in thick glue, thin strings; no blur. Looked at on four papers at zoom 3.2 and export scale 2, a 6-cell amount and mess matrix, extra seeds, zoom 9 close-ups and the brush stroke; the demo card logged no console errors. Missing: strings are only 3 to 6 mm long because they live inside each piece's texture rect (real strings are 20 to 150 mm); on white printer paper clear glue is nearly invisible at low mess, as in real photos; the glue size follows the layer scale (the demo star is 0.55); there is no pixel comparison of the other glue types against the old build; the owner should review the look.
- Note: Before: grey puddles with a dark, stair-stepped outline and bubble-like blobs over piece edges (headless render on 18 Dec).

## Colour adjustments (CLR)

Colour and brightness adjustments that respect the print medium and printing technique, with a live preview of the finished result. 31 requirements (31 designed).

**CLR-01 · Adjust colour and brightness** — *Designed* (owner: build order: L4, print-adjust design) · user

- The user can adjust colour and brightness.
- Source: U030, 18 Dec.
- Check: Colour and brightness controls exist and change the printed image of a piece.
- Evidence: print-adjust brief Part 1 and print-adjust design (design notes, not in repo); build order §5 later wave L4; no photo colour controls in `app/src` (`LookSections.tsx` PaperSection :194-248 has none). Missing: No code.
- Note: User requirement U030.

**CLR-02 · Adjustments respect medium and technique** — *Designed* (owner: build order: L4, print-adjust design) · user

- Colour adjustments respect the medium the photo is printed on and the printing technique.
- Source: U030, 18 Dec. E.g. newspaper or inkjet on uncoated paper cannot reach the gamut or contrast of photo paper.
- Check: The same adjustment gives a result limited by the paper and print technique (gamut, black point, dot gain).
- Evidence: print-adjust design §0, §1 (design notes, not in repo); build order §5 L4. Missing: No code.
- Note: User requirement U030.

**CLR-03 · Adjust the file, then print it** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Photo colour adjustments edit the file sent to the printer; the chosen paper and print technique then print it, so a print is never whiter than its paper, never darker than that medium's black and never more colourful than that ink on that paper.
- Source: Deduced from U030 (18 Dec); print-adjust design (photo colour) §0, D1 (design notes, not in repo): Concrete physical model for 'respect the medium a photo is printed on and printing technique'.
- Check: PA-G1 paper white cap (white source on newsprint never exceeds bare newsprint); PA-G2 black floor = medium black ±3 %.
- Evidence: print-adjust design §0, D1; gates PA-G1, PA-G2 (design notes, not in repo). Missing: No code.
- Note: Owner: print-adjust design (build order L4).

**CLR-04 · The medium limits what adjustments show** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Brightening a newsprint picture makes it greyer and washed out, not glowing, and boosting colour on newsprint or kraft barely helps, while a glossy photo print has the most range (newsprint keeps about 0.75 of a +0.5 EV brightness change and 0.30 of a ×1.5 colour boost; glossy keeps 0.98 and 0.51).
- Source: Deduced from U030 (18 Dec); print-adjust brief Part 1; print-adjust design §1.2: Research-calibrated behaviour per medium.
- Check: PA-G4: ordering newsprint < uncoated < coated < photo; chroma kept within −0.15..+0.05 of research; ΔL\* ±0.06.
- Evidence: print-adjust design §1.2; gate PA-G4 (design notes, not in repo). Missing: No code.

**CLR-05 · How each adjustment behaves** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Lightening rolls highlights into file white with a soft shoulder (white stays white, nothing clips), Contrast grows evenly along the track, Shadows/Highlights leave black and white fixed, positive Colour boosts dull colours most (vibrance) and −100 Colour gives black and white, and Warmth/Colour cast act like a printer's filter that never brightens white.
- Source: Deduced from U030 (18 Dec); print-adjust design §1: Decided adjustment model (Oklab and linear light), backed by research on how prints keep edits.
- Check: PA-G6: controls monotonic, ends fixed; PA-G5 identity at all-zero.
- Evidence: print-adjust design §1; gates PA-G5, PA-G6 (design notes, not in repo). Missing: No code.

**CLR-06 · Black-point compensation and gamut clip** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- File black prints as the medium's black with shadow detail kept (black-point compensation), and out-of-gamut colours are softly clipped to the measured gamut of that print condition (ISO 15339 reference conditions per technique and paper surface).
- Source: Deduced from U030 (18 Dec); print-adjust design §1 step 6, §1.1, §3: Soft-proofing as professional software does.
- Check: PA-G3 primaries vs research; PA-G7 LUT vs analytic ΔE00 mean ≤ 0.15, p95 ≤ 0.5.
- Evidence: print-adjust design §1 step 6, §1.1, §3; gates PA-G3, PA-G7 (design notes, not in repo). Missing: No code.
- Note: Constants only from verified research; vendor Dmax claims not used.

**CLR-07 · Print branches tone-neutral; margin bare** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- In printed modes a flat margin prints as bare paper, and print branches in the piece shader become tone-neutral (they keep only technique texture: screen dots, misregistration, banding, tooth, toner grit, riso mottle, ink spread) so black, white and gamut are applied once.
- Source: Deduced from U030 (18 Dec); print-adjust design §1.1, §4.3, D9-D10: Avoids double tone/gamut and fixes a paper² margin on kraft.
- Check: PA-G11 margins; PA-G12 tone-neutral screens (mean ≤ 0.6, max ≤ 1.2 ΔE00 unit).
- Evidence: print-adjust design §1.1, §4.3, D9-D10; gates PA-G11, PA-G12 (design notes, not in repo). Missing: No code; print branches still apply tone (`app/src/render/shaders/piece.ts:269-300`).
- Note: Changes how existing print modes look (acceptable, no users yet).

**CLR-08 · Seven photo-lab sliders** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The adjustment controls are seven sliders from −100 to +100 (0 = unchanged) with plain photo-lab words at both ends: Brightness (Darker ↔ Lighter), Contrast (Softer ↔ Punchier), Colour (Muted ↔ Vivid), Warmth (Cooler ↔ Warmer), and under 'More': Shadows, Highlights, Colour cast (Greener ↔ Pinker); no levels or curves.
- Source: Deduced from U030 (18 Dec); print-adjust design §2: Plain, physically made UI language; levels/curves add a big UI for little gain.
- Check: Panel screenshot; control names and ends.
- Evidence: print-adjust design §2 (design notes, not in repo). Missing: No code.
- Note: 'Colour cast' not 'Tint' because Tint already names the paper tint.

**CLR-09 · Adjustments are not skill-dependent** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Colour adjustments are printer settings, not hand skills: the skill ladder does not change their maths and the whole section is the same at every level.
- Source: Deduced from U034 (18 Dec); print-adjust design §2 Skill: No gating; skill-driven print quality is a separate Materials effect.
- Check: Adjust output identical at skill 0 and 1 for the same values.
- Evidence: print-adjust design §2 Skill (design notes, not in repo). Missing: No code.
- Note: Print quality by skill (U049) is applied by the Materials channel, not by these controls.

**CLR-10 · Adjustments stored per picture** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Adjustment values are stored per picture layer and for the card's own photo (absent = neutral), not in looks or styles, so a style switch never wipes them; copies keep them; the built picture is never changed (non-destructive).
- Source: Deduced from U030 (18 Dec); print-adjust design §9, D8: Non-destructive per-layer edits.
- Check: Switch style: values kept; copy: values kept.
- Evidence: print-adjust design §9, D8 (design notes, not in repo). Missing: No code.
- Note: normalisePrintAdjust in normalizeProject; version field v: 1.

**CLR-11 · Multi-picture adjustment behaviour** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- With several pictures selected, colour sliders set absolute values; differing values show 'Mixed' with a hollow thumb and the first movement sets all; Quick picks and 'Back to natural' apply to all; Test prints need one picture.
- Source: Deduced from print-adjust design §9 Multi-select, O1: Predictable multi-selection behaviour.
- Check: Multi-select test.
- Evidence: print-adjust design §9 Multi-select, O1 (design notes, not in repo). Missing: No code.

**CLR-12 · Paper change re-prints adjustments** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Changing the paper, tint or print mode keeps the adjustment values and re-prints them on the new medium (cooling the photo cools the ink, never the paper; a cream paper keeps cream highlights); in silhouette mode the section is disabled with a note and the values are kept.
- Source: Deduced from U030 (18 Dec); print-adjust design §10: Values belong to the file, the medium belongs to the paper.
- Check: Change paper: values unchanged, look re-printed; silhouette note shown.
- Evidence: print-adjust design §10 (design notes, not in repo). Missing: No code.

**CLR-13 · Colour edits never peel pieces** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Photo colour edits are free in the glued editing modes (a re-print, like a style look): they never peel the piece or leave marks.
- Source: Deduced from U016 (18 Dec); print-adjust design §10, O2: Re-printing the file is not a physical move.
- Check: Adjust a glued piece in Stuck down: no peel event.
- Evidence: print-adjust design §10, O2 (design notes, not in repo). Missing: No code; also depends on the editing modes (mark design).

**CLR-14 · Glue and shadows see the adjusted print** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The wet glue, shadow colour and translucent papers all see the same adjusted picture as the visible print.
- Source: Deduced from print-adjust design §10: One adjusted albedo at all binding sites keeps effects consistent.
- Check: Adjusted picture under wet glue matches the adjusted print.
- Evidence: print-adjust design §10 (design notes, not in repo). Missing: No code.

**CLR-15 · Laser marks unaffected by adjustments** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser marks are deposits on top of the print, so photo colour adjustments never change them, and the colour-adjust test prints include them.
- Source: Deduced from U030 (18 Dec); laser design §6.5: Smoke and char are on the paper, not in the file.
- Check: Shared harness scene with a laser layer.
- Evidence: laser design §6.5 (design notes, not in repo). Missing: No code.

**CLR-16 · Sticker faces map to print conditions** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Sticker faces map to print conditions for colour adjustment: vinyl/puffy/glitter or gloss coat = coated gloss, matte coat = coated matte, paper sticker = uncoated, clear = ink as a filter, foil = ink tinting the metal; glitter adds a haze; a hint says which faces a home inkjet can print.
- Source: Deduced from U030 (18 Dec); U031 (18 Dec); sticker design §9.1-§9.2: Printed vinyl's gamut in the print-aware adjustments.
- Check: Print condition per face in the adjust pipeline.
- Evidence: sticker design §9.1-§9.2 (design notes, not in repo). Missing: No code.

**CLR-17 · Live preview of the finished result** — *Designed* (owner: build order: L4, print-adjust design) · user

- Colour adjustments show what the finished result will look like, live, while the user edits.
- Source: U032, 18 Dec. 'I don't want to play guessing games and redo all the time'.
- Check: Dragging an adjustment slider updates the rendered, print-aware result interactively.
- Evidence: print-adjust brief ADDED REQUIREMENT; print-adjust design §5 (design notes, not in repo). Missing: No code.
- Note: User requirement U032.

**CLR-18 · Finished look shown while dragging** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- While a colour slider is dragged, the viewport shows the finished look of the piece at every moment (print simulation, paper white, medium black, gamut clip, dot gain and screen, room light, capture mode), with no raw preview.
- Source: Deduced from U032 (18 Dec); print-adjust brief ADDED REQUIREMENT; print-adjust design §5: 'Show what the finished result will look like as I'm editing.'
- Check: PA-G8 harness scene printadjust.
- Evidence: print-adjust design §5; gate PA-G8 (design notes, not in repo). Missing: No code.

**CLR-19 · Settled result matches the drag preview** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The settled render after releasing a colour slider matches the last mid-drag frame: ΔE00 mean ≤ 0.1 and p99 ≤ 0.5 (design target), well inside the brief's ceiling of mean ≤ 1.5 and p99 ≤ 3, with no frame showing the old value after release.
- Source: Deduced from U032 (18 Dec); print-adjust brief ADDED REQUIREMENT; print-adjust design PA-G8; work log 7 §3 (printadjust ADDED REQUIREMENT): No 'raw preview then different result'.
- Check: PA-G8: 4 controls × 5 values.
- Evidence: print-adjust design PA-G8 (design notes, not in repo). Missing: No code.
- Note: Brief ceiling 1.5/3; design tightens it.

**CLR-20 · Adjustment latency about 50 ms** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Slider-to-updated-pixels latency is at most about 50 ms (p95) on the demo card at 60 fps, with no stall at the end of the drag (release long task ≤ 16 ms).
- Source: Deduced from U032 (18 Dec); print-adjust brief ADDED REQUIREMENT; print-adjust design PA-G9; work log 7 §3 (printadjust ADDED REQUIREMENT): Live editing must feel immediate.
- Check: PA-G9 CDP drag latency test.
- Evidence: print-adjust design PA-G9 (design notes, not in repo). Missing: No code.

**CLR-21 · Many pictures: work budget per frame** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- With many pictures selected, each frame spends at most 8 ms on adjustment passes (pieces in view first) and the rest finish within 3 frames, always showing the finished look, never a raw one.
- Source: Deduced from U032 (18 Dec); print-adjust design §5 step 4: Multi-select must stay live.
- Check: Multi-picture drag trace.
- Evidence: print-adjust design §5 step 4 (design notes, not in repo). Missing: No code.

**CLR-22 · Typed values and keyboard steps** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Each colour slider's value can be typed ('+20', '−20', '20', clamped; Enter commits, Esc reverts) and stepped by keyboard (arrows ±1, Shift+arrow/PgUp/PgDn ±10, Home −100, End +100, 0 or double-click resets).
- Source: Deduced from U032 (18 Dec); print-adjust brief tools; print-adjust design §6: Exact values remove guessing.
- Check: Keyboard-only script PA-G18.
- Evidence: print-adjust design §6; gate PA-G18 (design notes, not in repo). Missing: No code.

**CLR-23 · One undo step per adjustment** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Each drag, preset, reset or test print is one undo step with a clear label (e.g. 'Photo colour: Brightness +20 (3 pictures)', 'Photo colour: Punchy'); arrow and typing bursts coalesce within the 1.2 s window.
- Source: Deduced from U032 (18 Dec); print-adjust design §9 Undo labels, PA-G17: Clean history for repeated tweaking.
- Check: PA-G17 exact labels, one step each.
- Evidence: print-adjust design §9 Undo labels; gate PA-G17 (design notes, not in repo). Missing: No code.

**CLR-24 · Before/after compare** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Holding '\\' or the Compare button (or clicking it as a toggle) shows the print without your colour changes on the same paper, light and capture.
- Source: Deduced from U032 (18 Dec); print-adjust brief before/after; print-adjust design §6; work log 7 §3 (printadjust ADDED REQUIREMENT): Before/after removes guessing; toggle for users who cannot hold a key.
- Check: Compare shows unadjusted print; aria-pressed on toggle.
- Evidence: print-adjust design §6 (design notes, not in repo). Missing: No code.

**CLR-25 · Dead-zone hints on sliders** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Each colour slider shows, as a diagonal hatch with a friendly tooltip, the stretches where it has little or no effect on this picture and paper (e.g. 'Newspaper can show only about a third of this extra colour', 'Newspaper can't print a deeper black than this'), computed from the picture's own pixels and naming whether the picture or the paper is the cause.
- Source: Deduced from U032 (18 Dec); print-adjust brief 'slider stopped doing anything'; print-adjust design §8 Zones; work log 7 §3 (printadjust ADDED REQUIREMENT): So the user does not drag into a dead zone and wonder why nothing changes.
- Check: PA-G13: newsprint Colour+ weak, glossy full; dead stretches labelled picture vs paper.
- Evidence: print-adjust design §8 Zones; gate PA-G13 (design notes, not in repo). Missing: No code.
- Note: Zones computed in a worker (≤ 150 ms), never during a drag.

**CLR-26 · Soft-proof feedback never nags** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Soft-proof feedback never nags: no gamut-warning overlay, no dialogs, red or warning icons; at most one pencil-style note when a drag ends in a weak or dead stretch, once per control and paper per session, fading after 6 s and announced once politely.
- Source: Deduced from U032 (18 Dec); print-adjust brief 'friendly and never nag'; print-adjust design §8: 51-75 % of the sRGB cube is out of every printed gamut, so an overlay would always be on.
- Check: Review: only the one-time note appears.
- Evidence: print-adjust design §8 (design notes, not in repo). Missing: No code.

**CLR-27 · Quick picks preview on hover** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Nine 'Quick picks' (Natural, Brighter, Punchy, Soft, Warm, Cool, Faded, Black & white, Sepia) set all seven values, preview on the card on hover or keyboard focus (after 120 ms) before you click, and store their values (not their id).
- Source: Deduced from U032 (18 Dec); print-adjust brief presets and hover preview; print-adjust design §7; work log 7 §3 (printadjust ADDED REQUIREMENT): Hovering a preset previews it, like the history panel.
- Check: Hover preview through the same pipeline; chip shows chosen while values match.
- Evidence: print-adjust design §7 (design notes, not in repo). Missing: No code.
- Note: Quick picks are not part of card styles.

**CLR-28 · Test-print ring-around** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- A 'Test prints' ring-around shows 5 small prints of the last-touched control (−2, −1, now, +1, +2 steps) plus a 3×3 warmer/cooler × greener/pinker ring, each a crop of a full finished render; clicking one takes it.
- Source: Deduced from U032 (18 Dec); print-adjust brief ring-around; print-adjust design §6 (P2); work log 7 §3 (printadjust ADDED REQUIREMENT): The classic photo-lab tool against guessing.
- Check: PA-G14: each thumbnail vs the viewport crop at the same value ΔE00 mean ≤ 1, p99 ≤ 3.
- Evidence: print-adjust design §6 (P2); gate PA-G14 (design notes, not in repo). Missing: No code.
- Note: Second release (P2); needs an offscreen render hook. Second release.

**CLR-29 · Ship order of later colour features** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- A 'What &lt;paper> can print' swatch strip and adjusted layer thumbnails come in the second release; split compare, optical brighteners under room light and a 'home printer without colour management' option in the third.
- Source: Deduced from print-adjust design §6 ship order, D11: Decided ship order.
- Check: Release notes per phase.
- Evidence: print-adjust design §6 ship order, D11 (design notes, not in repo). Missing: No code.

**CLR-30 · Photo colour section placement** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The Photo colour section sits after the paper section in the Properties panel for image layers (and as 'Card photo colour' under Style › Background), with a plain subtitle and a one-line description of the medium in words (e.g. 'Printed with newsprint on newspaper: a mid grey for black and muted colours').
- Source: Deduced from U030 (18 Dec); print-adjust design §8 Layout: Explains the medium's limits without numbers.
- Check: Panel screenshot.
- Evidence: print-adjust design §8 Layout (design notes, not in repo). Missing: No code.

**CLR-31 · Colour controls accessible** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Colour adjustments are accessible: native sliders with value text that includes the direction word and any zone hint, keyboard reachable in reading order, Compare as a toggle, Quick picks previewing on focus, reduced motion respected, axe clean.
- Source: Deduced from print-adjust design §8 Accessibility, PA-G18: Accessibility standing rule.
- Check: PA-G18 axe clean and keyboard-only script.
- Evidence: print-adjust design §8 Accessibility; gate PA-G18 (design notes, not in repo). Missing: No code.

## Rendering (RND)

Rendering realism: lights, the Render environment tab, rooms and skyboxes, capture modes, styles, defaults and blur, and the render on/off switch. 150 requirements (75 met, 30 partly met, 20 designed, 21 planned, 1 standing rule, 3 superseded).

**RND-001 · Hand-crafted look through shaders** — *Partly met* (owner: build order) · user

- Finished cards have a convincing hand-crafted look, reached largely through shader work so the paper looks real.
- Source: U001, 17 Dec. 'The important thing is that what's made should have a hand-crafted look so you need to work a lot with shaders'.
- Check: Side-by-side with real photos of paper crafts (ground-truth references only), the rendered card reads as photographed paper, not as a digital collage.
- Evidence: commit c535f82 'Paper realism, multi-light rig, rooms and the Render environment tab'; `app/src/render/shaders/paper.ts:291-301` (halftone fade), :330 (mottle), :544 (fibres); `app/src/render/resources.ts:33-82` (mipmapped paper bakes). Missing: No side-by-side check against real paper photos; the realism items R-01..R-19 are still to build (W3 rc S1, W5 render-realism-a, W6 render-realism-b).
- Note: Acceptance is a visual review, not an automatic gate.

**RND-002 · Choose a style for a new project** — *Met* · user

- When starting a new project the user chooses a style, with choices including a deeply layered 2.5D style, a flat cartoon cut-out style and a kindergarten art-time style.
- Source: U001, 17 Dec. The user named a well-known cut-out cartoon show as the example of the flat style; the list ends in 'etc.', so more styles are welcome.
- Check: The New card dialog lists these styles (and more), and each gives a clearly different card.
- Evidence: `app/src/ui/dialogs/NewProjectDialog.tsx:34-47, :96-112` (style picker over STYLES with StyleThumb).
- Note: No brand names or show recreation in UI or assets. `NewProjectDialog.tsx` is being edited in the working tree by the render-defaults job (Cut & Glue first).

**RND-003 · Styles offered** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: The entry's Missing line ('Cut & Glue is not committed yet') is stale. The UI follow-up is editing NewProjectDialog.tsx in the working tree; HEAD is judged here.

- Styles: diorama (2.5D), cartoon, kindergarten, zine, scrapbook, victorian, rustic, matisse, silhouette and tissue, plus the basic 'Cut & Glue' style.
- Source: Deduced from work log 1 §3 (7 styles); work log 2 §3 (10 styles); work log 8 §3: Extends U001's examples (2.5D, South Park-like, kindergarten) with research-based styles.
- Check: Style picker lists them; style-gallery scene renders each.
- Evidence: model/styles.ts @HEAD holds 11 styles in STYLES (:62): Cut & Glue first (:68), then diorama :100, cartoon :127, kindergarten :156, zine :185, scrapbook :214, victorian :240, rustic :262, matisse :290, silhouette :318 and tissue :355. Cut & Glue is DEFAULT_STYLE_ID (styleIds.ts:29). The New card dialog preselects STYLES[0] (NewProjectDialog.tsx:34) and lists every style with a thumbnail (:96-112; StyleThumb.tsx:50 draws Cut & Glue). Harness scene 'style-gallery' iterates STYLES (harness/scenes/projectStyles.ts:112-117). Tests: defaultsSkill.test.ts:40 (STYLE_IDS[0] is 'cutglue') and capture.test.ts:472 (STYLES ids equal the 11 ids); the blur gate runs all 11 styles at 5 ladder levels; commit 0f93b40.

**RND-004 · Swap style after starting** — *Met* · user

- The user can swap the style after the project has been started.
- Source: U001, 17 Dec.
- Check: Changing the style of a card that already has pieces restyles the whole card without losing pieces.
- Evidence: `app/src/project/styleSwitch.ts`; `app/src/project/__tests__/styleSwitch.test.ts:9` 'is one undo step and undo names it in the status bar'; `app/src/ui/panels/__tests__/sceneOps.test.ts:136`.

**RND-005 · Style switch keeps hand-picked settings** — *Met* · deduced

- Switching style re-skins every look property the user has not overridden, and hand-picked settings survive the switch.
- Source: Deduced from work log 1 §2 (look resolution); work log 4 §7 (design decisions): U001 wants style swaps after starting without losing deliberate choices.
- Check: Override a layer's paper, switch style: other properties change, the paper stays.
- Evidence: `app/src/project/__tests__/styleSwitch.test.ts:31, :59`; `app/src/project/__tests__/styles.test.ts:29` 'swaps the old style default font and palette, keeps hand-picked ones'; `app/src/ui/panels/__tests__/sceneOps.test.ts:136` 'an untouched scene follows the new style; a hand-picked preset and table stay (one undo step)'; `app/src/ui/panels/__tests__/sceneOps.test.ts:373` (style switch moves an untouched camera, keeps a touched one).

**RND-006 · Reset to style** — *Met* · deduced

- Every overridden look property can be reset to the style's value ('Reset to style').
- Source: Deduced from work log 2 §7 (round 2 ui: FontPicker overrides plus Reset to style): Users need a way back to the style after overriding.
- Check: Override a font, click Reset to style: it follows the style again.
- Evidence: `app/src/ui/panels/controls.tsx:93-141` (section 'Reset to style' action); `app/src/ui/panels/layerOps.ts:261` (resetLook); `app/src/ui/panels/KindProps.tsx:128-162` (lettering 'Reset to style'); `app/src/ui/panels/StylePanel.tsx:61-65` ('Reset all pieces to style'); `app/src/ui/panels/scene/sceneOps.ts:113` (Render tab section reset); `app/src/ui/panels/__tests__/sceneOps.test.ts:343` 'a Mood reset restores the white balance, a Camera reset does not'; `app/src/project/history/__tests__/adversarial_store.test.ts:115` (resetLook in the store fuzz test).
- Note: No test runs the exact acceptance (override a font, reset, follows the style again).

**RND-007 · Every style reads as itself** — *Standing rule* · deduced

- Every card style still reads as itself after paper and lighting changes (style gallery check).
- Source: Deduced from paper design review checklist: Serves U001 (styles) through U002-U004 changes.
- Check: Style gallery screenshots reviewed.
- Evidence: harness scene 'style-gallery' `app/src/harness/scenes/projectStyles.ts:112`.
- Note: Enforced only by reviewing the style-gallery screenshots after paper or lighting changes; there is no automatic gate.

**RND-008 · Default style is basic cut and glue** — *Met* (owner: none) · user

- The default style is a basic flat cut-and-glue style, not the 2.5D style.
- Source: U040, 18 Dec. 'the basic is to cut out stuff and glue on'. The developer reads this as a new style, 'Cut & Glue': printed paper, scissors at about Weekend crafter skill, glued flat on card.
- Check: New card and demo default to Cut & Glue, which is first in the style list; 2.5D stays available.
- Evidence: DEFAULT_STYLE_ID = 'cutglue' (app/src/model/styleIds.ts:29) is what createProject (model/factory.ts:48), the demo card (ui/panels/demo.ts:19,21) and the New card dialog (ui/dialogs/NewProjectDialog.tsx:34, preselects STYLES[0]) use. Cut & Glue is STYLES[0] (model/styles.ts:68) and Diorama stays selectable at styles.ts:100. Test 'first in the list, and every place that picks a style for the user resolves to it' (model/__tests__/styleDefaults.test.ts:82) passes; commit 0f93b40.
- Note: Replaces the developer's earlier default (2.5D Paper Diorama), not an earlier user request. Replaces: RND-009 (New cards default to diorama).

**RND-010 · Cut & Glue first, default and fallback** — *Met* (owner: none) · deduced

- A new basic 'Cut & Glue' style (printed pictures, scissors, glue stick, glued flat) is first in the style list, is the default for new cards and is the fallback for unknown style ids; Diorama stays as an option.
- Source: Deduced from U039 (18 Dec); U040 (18 Dec); build-order decision 12; build order: build_plan D21; build order: review_changes R4; work log 8 §3 (renderdefaults ADDED REQUIREMENT): The user said the default should be basic cut and glue, not 2.5D.
- Check: STYLES[0] is Cut & Glue; new project and unknown styleId both resolve to it (getStyle, styleMaker and the zip fallback agree).
- Evidence: STYLES[0] is cutglue (app/src/model/styles.ts:68) and getStyle falls back to it (styles.ts:382); legacyStyleFinish and styleCapture fall back to it (model/captureStyles.ts:98,105); project/zip.ts:214 gives a file without a style id the default, and an unknown id is kept and renders as Cut & Glue. All asserted by model/__tests__/styleDefaults.test.ts:82-102 (passes); commit 0f93b40. Diorama stays an option (styles.ts:100).
- Note: Checked 18 Dec: The Check also names styleMaker(); it does not exist until model-mixer S0a (W1), which must fall back to DEFAULT_STYLE_ID (build_plan D21). That leg is not yet verifiable.

**RND-011 · One default style constant** — *Met* (owner: none) · deduced

- One DEFAULT_STYLE_ID constant (cutglue) is used everywhere the app falls back to a default style: new project, demo card, New card dialog, unknown style id in a file, finish/capture fallbacks and the skill seam.
- Source: Deduced from U040 (18 Dec); render defaults design §B.1: Several separate fallbacks pointed at diorama.
- Check: `styleDefaults.test.ts`: createProject, getStyle, legacyStyleFinish, styleCapture and the zip fallback all resolve to cutglue.
- Evidence: one constant DEFAULT_STYLE_ID (app/src/model/styleIds.ts:29) feeds createProject (model/factory.ts:48), the demo card (ui/panels/demo.ts:19,21), the New card dialog (ui/dialogs/NewProjectDialog.tsx:34), getStyle (model/styles.ts:382), legacyStyleFinish and styleCapture (model/captureStyles.ts:98,105), project/zip.ts:214 and the skill seam (model/defaultsSkill.ts:35-37). Tests 'first in the list, and every place that picks a style for the user resolves to it' and 'nothing in the app source falls back to the diorama any more' (model/__tests__/styleDefaults.test.ts:82,104) pass, and a grep of app/src outside tests finds 'diorama' literals only in harness scenes; commit 0f93b40.
- Note: Checked 18 Dec: The test scans five files only; the wider grep was done by hand.

**RND-012 · Per-style tables include Cut & Glue** — *Partly met* (owner: build order: W1 model-mixer S0a (STYLE_MAKER); L1-L6 later designs (build_plan D21)) · deduced
- Note: Checked 18 Dec: build_plan D21 says each later design adds the cutglue id to its own table; the plan lists no single owner per table beyond model-mixer for STYLE_MAKER.

- Every per-style table in later designs (UI, workspace, glitter and stickers, print adjust, contact) includes the new Cut & Glue style id.
- Source: Deduced from U040 (18 Dec); build-order decision 12; build order: build_plan D21, §5: A missing row would make the default style fall through to wrong values.
- Check: STYLE_MAKER typed so a missing row is a compile error; per-style tables list cut-and-glue.
- Evidence: every per-style table that exists has a cutglue row. LEGACY_STYLE_FINISH, STYLE_CAPTURE_SPEC and STYLE_SKILL are typed Record<StyleId,...> (app/src/model/captureStyles.ts:16,41; styleIds.ts:38), and STYLE_SCENES, STYLE_FINISH_EXTRA and LEGACY_STYLE_LIGHTING (model/sceneData.ts:210,227,242) are checked by the test 'every style is complete in every per-style table' (model/__tests__/styleDefaults.test.ts:140); commit 0f93b40. Missing: the later designs' tables (STYLE_MAKER, UI, workspace, glitter and stickers, print adjust, contact) are not built, so none carries a cutglue row yet and the STYLE_MAKER compile-time guard does not exist; the three sceneData tables are typed Record<string,...>, so a missing row there is caught only at test time (retype them as Record<StyleId,...> to close).

**RND-013 · Cut & Glue style recipe** — *Met* (owner: none) · deduced

- The Cut & Glue style uses scissors at Weekend crafter skill with a 1 mm margin, plain printer paper with an inkjet print, a tidy glue stick (amount 0.5, mess 0.05, lift 0.06), letters cut from coloured paper and shapes from card, all glued nearly flat (depth scale 0.25, elevation 0.15 mm, thin tight contact shadows, about 1.7° placement jitter).
- Source: Deduced from U040 (18 Dec); render defaults design §B.1; render defaults context ADDED REQUIREMENT: Defines the 'basic cut out and glue on' style concretely.
- Check: STYLES entry 'cutglue' values; style gallery screenshot.
- Evidence: the 'cutglue' entry in app/src/model/styles.ts:68-97 holds scissors at skill STYLE_SKILL.cutglue = 0.5 (Weekend crafter, research 0.75), margin 1 mm, printer paper with an inkjet print, glue stick amount 0.5 / mess 0.05 / lift 0.06, text on printer paper and shapes on cardstock, depthScale 0.25, elevation 0.15 mm, shadowStrength 0.5 / softness 0.45 and placementJitter 0.03 rad (1.7 degrees). Test 'Cut & Glue: flat, scissors-cut plain-paper prints on a cardstock card' (model/__tests__/styleDefaults.test.ts:112) asserts every value and passes; commit 0f93b40.
- Note: Checked 18 Dec: The Check also names a style gallery screenshot; the 11-style gallery sheet exists only in the scratch folder, not in the repo.

**RND-014 · Cut & Glue card setup** — *Met* (owner: none) · deduced

- The Cut & Glue card is plain warm-white cardstock on a wood table, with the 'snip-block' font, a palette whose first three colours contrast clearly with the card, and the kraft UI theme so the first run does not jump themes.
- Source: Deduced from U040 (18 Dec); render defaults design §B.1: A pleasant neutral starting point.
- Check: New card screenshot; theme unchanged on first new card.
- Evidence: the cutglue style has a #f6f3ec cardstock background on a wood surface, fontId 'snip-block' (font registered at app/src/fonts/registry.ts:50) and uiTheme 'kraft' (model/styles.ts:68-97), and every palette colour contrasts with the card by at least 2.7; test at model/__tests__/styleDefaults.test.ts:112-138 passes. The app's first theme is already 'kraft' (state/store.ts:111) and the New card dialog offers a theme switch only when the style's theme differs from the current one (ui/dialogs/NewProjectDialog.tsx:131), so a first new card does not change theme; commit 0f93b40.

**RND-015 · Cut & Glue scene and camera** — *Met* (owner: none) · deduced

- The Cut & Glue scene is natural, even daylight from a window (no Christmas grade) photographed with a sharp, clean modern camera: noise 0.15, vignette 0.12, no depth of field, focus on the card, glow 0.12, lens 0.15.
- Source: Deduced from U039 (18 Dec); U040 (18 Dec); render defaults design §B.1: 'Natural, even room light; a sharp camera with only very subtle effects.'
- Check: STYLE_CAPTURE.cutglue and STYLE_SCENES.cutglue values; blur gates pass.
- Evidence: STYLE_SCENES.cutglue is the daylight-window preset with grade 0 (app/src/model/sceneData.ts:212) and STYLE_CAPTURE_SPEC.cutglue is a dslr camera with noise 0.15, vignette 0.12, depthOfField 0, focus 'card', glow 0.12 and lens 0.08 (model/captureStyles.ts:43); both asserted in model/__tests__/styleDefaults.test.ts:129-136. In the recorded blur-gate run (tests/render/blurgate.mjs) Cut & Glue's worst edge is 1.04x Clean at its own skill and 1.09x at skill 0 at export scale 1, and 1.036x Clean at 100 % zoom in the viewport; commit 0f93b40.
- Note: Restated 18 Dec: the committed Cut & Glue camera uses lens 0.08, not 0.15 (`app/src/model/captureStyles.ts:43`).

**RND-016 · Cut & Glue thumbnail and tables** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: The 'maker' table is STYLE_SKILL today; the STYLE_MAKER row waits for model-mixer W1 (tracked under RND-012). No automated test renders the thumbnail.

- The Cut & Glue style has its own hand-drawn style thumbnail and a complete entry in every per-style table (scenes, finish, lighting, capture, maker).
- Source: Deduced from U040 (18 Dec); render defaults design §B.1, §F: A new style must be complete everywhere the app looks up styles.
- Check: `styleDefaults.test.ts`: cutglue complete in STYLE_SCENES, STYLE_FINISH_EXTRA, LEGACY_STYLE_LIGHTING, LEGACY_STYLE_FINISH, STYLE_CAPTURE.
- Evidence: Cut & Glue has its own thumbnail (app/src/ui/dialogs/StyleThumb.tsx:50 CutGlue, registered at :533: white card, cut-out tree and bauble, HELLO block letters) and a row in every per-style table. Test 'every style is complete in every per-style table' (model/__tests__/styleDefaults.test.ts:140) covers STYLE_SCENES, STYLE_FINISH_EXTRA, LEGACY_STYLE_LIGHTING, LEGACY_STYLE_FINISH, STYLE_CAPTURE, STYLE_CAPTURE_SPEC and STYLE_SKILL and passes; commit 0f93b40.

**RND-017 · Default render is not blurry** — *Met* (owner: none) · user
- Note: Checked 18 Dec: The 'before' numbers were confirmed from the recorded pre-change run (16.68, 8.83, 14.31 px); the 'after' figures are taken from the committed-run facts and build_plan status table. Blur-gate output is in the scratch folder, not the repo.

- The default render is not blurry.
- Source: U039, 18 Dec. The user found the old default (2.5D diorama with depth of field on the front piece) very blurry.
- Check: The default new card and demo card look sharp at 100% zoom.
- Evidence: the committed defaults have no depth of field and calm glow, lens and noise (app/src/model/capture.ts:62-97; model/captureStyles.ts:41-58). tests/render/blurgate.mjs measured the 10-90 % card-level edge width at export: Diorama 16.6 -> 2.59 px, default camera 8.8 -> 2.59, scanner 14.3 -> 2.07 (a perfectly sharp render measures 2.61). In the recorded 11-style run, Cut & Glue measures 1.036x Clean at 100 % zoom in the viewport at dpr 1 and 1.004x at dpr 2, and its demo-card acutance is 0.985 (Diorama 1.001); commit 0f93b40.

**RND-018 · Style defaults usable untouched** — *Partly met* (owner: lead, final end-to-end review (NFR-034)) · user
- Note: Checked 18 Dec: The build plan has no role that owns a style-by-style visual review; the lead should assign one or take the user's review.

- Every style's defaults are usable without any adjustments.
- Source: U039, 18 Dec.
- Check: A new card in each style looks good and is pleasant to work on with zero changes.
- Evidence: the measurable parts of 'usable untouched' are built and gated for all 11 styles at the five ladder levels: blur-free defaults (app/src/model/captureStyles.ts:41-58, tests at model/__tests__/styleDefaults.test.ts:195-239), palette contrast of at least 2.7 on the card (styleDefaults.test.ts:127,351), and tone and texture limits in tests/render/blurgate.mjs (texture 0.91x Clean or better in every recorded row); commit 0f93b40. Missing: 'looks good and is pleasant to work on' has no recorded per-style visual sign-off (the 11-style gallery sheet and new-card shots sit in the scratch folder, not the repo), and three scanner styles carry an accepted clip exemption (zine +1.4 %, tissue +0.97 %, silhouette +0.63 % clipped pixels against a +0.5 % limit); closing it needs the user's review of the 11-style gallery.

**RND-019 · Every setting has a good default** — *Partly met* (owner: every wave: usability pass (UI-72)) · user

- Every setting in the app has a good default value.
- Source: U039, 18 Dec. 'Everything should have good default values'. Covers capture, lights, table, paper, glue and cut.
- Check: A review of every preset and control default finds no poor-looking starting value.
- Evidence: the render-defaults job set and tested the capture defaults (app/src/model/capture.ts:62-97,104-124), the per-style scene, capture, cut, paper and glue defaults (model/styles.ts:62-380) and the skill-nudged values (model/defaultsSkill.ts:63-77), pinned by model/__tests__/styleDefaults.test.ts and defaultsSkill.test.ts; commit 0f93b40. Missing: no test or review covers 'every setting': the lights and table presets, the paper, glue and cut sliders outside the style tables, the Letter colours panel and every control added later have not been audited one by one. To close: a setting-by-setting audit, plus a rule that each new control (for example the maker mixer's seven channels) ships with a default and a test.
- Note: Checked 18 Dec: Broad user principle; the plan has no owner, though each wave that adds a control could carry the rule in its gates.

**RND-020 · Defaults vary a little with skill** — *Met* (owner: none) · user
- Note: Checked 18 Dec: Depth of field, focus, white balance, framing and sharpening never move with skill, by design (defaultsSkill.ts header), so the Check's 'framing, white balance accuracy' examples do not apply; noise, vignette, glow, lens, processing, grain and dust do shift.

- Defaults vary a little with skill level.
- Source: U039, 18 Dec. 'a bit skill dependent'.
- Check: At least some defaults (e.g. noise, framing, white balance accuracy) shift with skill.
- Evidence: SKILL_NUDGES (app/src/model/defaultsSkill.ts:63-77) moves 13 defaults with ladder skill (for example camera noise -0.2 per unit of skill, phone processing, film grain, scanner dust, vignette), applied by captureDefaults (:107) and styleCaptureFor (model/captureStyles.ts:69). Tests in model/__tests__/defaultsSkill.test.ts ('nudge table C.2', 'every generic value at the five levels', 'style anchors along the ladder') pass; commit 0f93b40.

**RND-021 · At most a very subtle default blur** — *Met* (owner: none) · user

- No default has more than a very subtle blur.
- Source: U039, 18 Dec (also: work log 8 §2, §5). 'anything but a very subtle blur is a poor default as it's just not nice to look at or work with'. Soft looks the user picks explicitly (VHS, CRT, 90s computer art) keep their character, at the crisper end.
- Check: For each style default and each capture-mode default, measured blur (depth of field, scanner depth blur, glow, corner softness) stays at a barely visible level.
- Evidence: at export scale 1 every style default and every shipped capture default measures at most 1.17x Clean's edge width (styles worst zine 1.174, generic blocks worst film tungsten 1.128, limit 1.30) at every depth slot and all five ladder levels, in the recorded run of tests/render/blurgate.mjs (limits in app/src/harness/scenes/blurGate.ts:95-107). Defaults hold depth of field 0 and scanner depth blur 0.02 (model/__tests__/styleDefaults.test.ts:196-220). The only softer results are looks the user picks (compact digicam, photocopy) and the accepted scanner-s2-edge exemption (zine 1.44x, silhouette 1.42x at export scale 2); commit 0f93b40.
- Note: Checked 18 Dec: VHS, CRT, retro, render and antique defaults exist as data only (model/capture.ts:76-95); capture B (W1) and capture C (W4) must keep blurgate green for them (build_plan D21). Gate output is in the scratch folder, not the repo.

**RND-022 · Strong looks are opt-in** — *Met* (owner: none) · deduced

- Strong looks (heavy depth of field, lo-fi video, deep layering) are opt-in and never a default; any default blur is barely noticeable.
- Source: Deduced from U039 (18 Dec); U040 (18 Dec); standing-rules note defaults-usable-no-blur: The user found the 2.5D diorama default with depth of field 'very blurry'.
- Check: Every style and preset untouched: no visible blur beyond a very subtle one; Cut & Glue first and default.
- Evidence: no default uses depth of field (DEFAULT_CAPTURE.camera.depthOfField 0 with focus 'card', app/src/model/capture.ts:68; every style's camera is 0 at all five skills, model/__tests__/styleDefaults.test.ts:196-208), the default mode is a plain camera (capture.ts:63), the lo-fi video looks are opt-in features not yet shipped (VHS, CRT are phase B, capture.ts:619), and the default style is the flat Cut & Glue (model/styles.ts:68) rather than the layered Diorama, which stays available. Blur numbers as RND-021; commit 0f93b40.

**RND-023 · Blur gate for default captures** — *Met* (owner: none) · deduced

- A default capture counts as 'very subtle blur' only if, at export scale 1, the high-contrast 10-90 % edge width is at most 1.30× the Clean capture's at every depth slot of the blur chart (card level and +1, +3, +6, +9, +12 mm).
- Source: Deduced from U039 (18 Dec); render defaults design §A (design notes, not in repo): Turns 'anything but a very subtle blur is a poor default' into a measurable gate (about 0.85 px added sigma, ≈ 0.07 mm on a 300 dpi card).
- Check: qa-gates blur chart harness scene (blurGate) and `tests/render/blurgate.mjs` report ≤ 1.30× per slot.
- Evidence: the gate is committed: LIMITS.edge 1.3 (app/src/harness/scenes/blurGate.ts:97) and the runner tests/render/blurgate.mjs measure the 10-90 % edge width of the hi-contrast markers at card level and +1, +3, +6, +9, +12 mm plus four corners, at export scale 1 and 2, for 11 styles x 5 ladder levels and every generic block (about 190 chart renders a run). Recorded pass at export scale 1: worst style 1.174x Clean (zine), worst generic 1.128x (film tungsten), Cut & Glue 1.04x at its own skill; the old Diorama measured 7.16x. Commit 0f93b40.
- Note: Checked 18 Dec: Exempt lo-fi chips use LIMITS.edgeExempt 1.9 (blurGate.ts:99), see RND-028. Run output is in the scratch folder; a re-run takes about 9.5 min on the dev server and was not repeated here.

**RND-024 · Viewport edge-width gate** — *Met* (owner: none) · deduced

- In the viewport at fit, edge width with a default capture is at most Clean + 0.5 screen px; at 100 % zoom at most 1.30× Clean's.
- Source: Deduced from U039 (18 Dec); render defaults design §A: The user works in the viewport; the 100 % view showed the blur.
- Check: `blurgate.mjs` viewport measurements at fit and 100 %.
- Evidence: the viewport section of tests/render/blurgate.mjs (header :22-23) gates fit at Clean + 0.5 screen px (LIMITS.viewFitPx, app/src/harness/scenes/blurGate.ts:101) and 100 % zoom at 1.30x (LIMITS.view100, :103), at dpr 1 and 2. Recorded run: style defaults worst +0.16 px at fit (victorian, dpr 2) and 1.21x at 100 % (zine, dpr 1); Cut & Glue +0.019 px and 1.036x; generic camera +0.052 px and 1.044x. The accepted deviations are chips the user picks: film disposable at dpr 2 +0.69 px and compact digicam 1.86x; commit 0f93b40.

**RND-025 · Demo cards keep their acutance** — *Partly met* (owner: build order: W4 capture C) · deduced
- Note: Checked 18 Dec: If the lead accepts scale 1 as the gate (as RND-023 states), reword the requirement and mark Met. No plan role owns it.

- Each style's own demo card (fixed ids) and the deep blur chart keep an acutance ratio of at least 0.95 versus the Clean capture.
- Source: Deduced from U039 (18 Dec); render defaults design §A: A sharpness check on real content, not just the chart.
- Check: Acutance measurement in the qa-gates report.
- Evidence: demo-card acutance is gated at 0.95x Clean or better for all 11 styles (tests/render/blurgate.mjs:361-376; LIMITS.acutance, app/src/harness/scenes/blurGate.ts:105), recorded 0.969 (victorian) to 1.186 (zine), Cut & Glue 0.985, Diorama 1.001; the deep chart is gated at export scale 1 (blurgate.mjs:309-316) and reads 0.95 or better. Missing: at export scale 2 the deep chart reads 0.92 to 0.946 for the camera-captured styles (Cut & Glue 0.927 at skill 0, 0.936 at its own skill, 0.946 at 1; Diorama 0.920 to 0.936) and is only recorded, not gated (a lead decision, blurgate.mjs:309-310); closing it means lowering camera glow, the driver, or amending the requirement to 'at export scale 1'.

**RND-026 · Defaults keep paper texture** — *Met* (owner: none) · deduced

- Default captures keep paper texture: on a bare-card patch the pixel standard deviation is at least 0.80× Clean's (noise reduction or depth of field must not erase texture; grain may raise it).
- Source: Deduced from U002 (17 Dec); U039 (18 Dec); render defaults design §A: Phone noise reduction at 0.6 wiped out paper texture in the audit.
- Check: Texture-retention measurement per style and generic block.
- Evidence: the gate is committed (LIMITS.texture 0.8, app/src/harness/scenes/blurGate.ts:107; tests/render/blurgate.mjs:303-308 gates every style at skills 0, own and 1 and the phone at 0, 0.25, 0.5). Every row of the recorded run passes: the lowest bare-card standard deviation is 0.917x Clean (Cut & Glue at skill 1, 0.911 at export scale 2) and every generic block is 1.07x Clean or more (camera 1.07, phone 1.6, scanner 2.1 and up). Phone processing 0.25 keeps the texture (model/capture.ts:71; styleDefaults.test.ts:235); commit 0f93b40.

**RND-027 · Scope of the blur gates** — *Met* (owner: none) · deduced

- The blur gates apply to every style's default capture at its default skill and at skills 0 and 1, and to the generic capture blocks (camera dslr, phone, film colour/tungsten/bw/highspeed/disposable/instant, scanner colour) at skills 0, middle and 1.
- Source: Deduced from U039 (18 Dec); render defaults design §A: Defaults are skill-dependent, so the gate must hold across the skill range.
- Check: Gate table per style × skill and per block × skill.
- Evidence: the runner covers the scope (tests/render/blurgate.mjs:13-15,232-245): every style at the five ladder levels plus its own skill at export scale 1 (0, own, 1 at scale 2), and the generic blocks (camera dslr, phone, film colour/tungsten/bw/highspeed/disposable/instant, scanner colour) at the five levels (0, 0.5, 1 at scale 2); compact digicam and photocopy run as exempt looks. The recorded run (about 190 chart renders) passes the 1.30x edge gate at all of them apart from the listed exemptions; commit 0f93b40.
- Note: Restated 18 Dec: the five-level ladder replaces "skills 0, middle and 1": the runner uses 0, .25, .5, .75 and 1.

**RND-028 · Lo-fi looks bounded and crisp** — *Partly met* (owner: build order: W1 capture-B (VHS, CRT); W4 capture C (retro)) · deduced

- Lo-fi looks the user picks on purpose (2000s digicam, photocopy, VHS, CRT, 90s computer art) may be softer but stay at most 1.60× Clean's edge width and default to the crisp end of their range (digicam lens 0.30, jpeg 0.35, vignette 0.25; VHS wear 0.15, colour bleed 0.3; CRT glow 0.25; 90s computer art resolution 'medium').
- Source: Deduced from U008 (17 Dec); U039 (18 Dec); render defaults design §A: Softness is part of those looks, but the user wants crisp defaults.
- Check: Exempt-look gate ≤ 1.60× for shipped looks; data values in DEFAULT_CAPTURE and presets.
- Evidence: the crisp-end values are in the data and asserted: compact digicam lens 0.30, jpeg 0.35, vignette 0.25 (app/src/model/capture.ts:123), VHS wear 0.15 and colourBleed 0.30 (:77), CRT glow 0.25 (:81), retro resolution 'medium' (:93,:142-146); test 'calmer chips and lo-fi looks at their crisp end' (model/__tests__/styleDefaults.test.ts:232) passes; commit 0f93b40. Missing: the bound is not 1.60x: the compact digicam measures 1.86x Clean at export scale 1 and the gate allowance was raised to 1.9x on 18 Dec (LIMITS.edgeExempt, app/src/harness/scenes/blurGate.ts:99), so either lower its lens and jpeg or change the requirement to 1.9x; VHS, CRT and 90s computer art have no shader yet (CAPTURE_PHASE B and C, capture.ts:617-620), so their bound is unmeasured.
- Note: Conflict to settle: the compact digicam measures 1.86x Clean at export scale 1, and the allowance was raised from 1.6x to 1.9x on 18 Dec (`LIMITS.edgeExempt`); lower its lens or keep the new bound.

**RND-029 · Depth of field near zero by default** — *Met* (owner: none) · deduced

- Depth of field is never skill-dependent; every default focuses on the card plane, with depthOfField at most 0.03 (0 for flat styles, at most 0.025 for the deep diorama); if a gate fails it is lowered in 0.005 steps, never raised.
- Source: Deduced from U039 (18 Dec); render defaults design §A DOF policy: The diorama's DOF 0.3 focused on the front piece caused 6.4× edge blur and was the main cause of the 'very blurry' default.
- Check: `styleDefaults.test.ts`: every style's default camera has depthOfField ≤ 0.03 and focus 'card'.
- Evidence: depth of field is exactly 0 (stricter than 0.03) with focus 'card' in DEFAULT_CAPTURE, in both camera body presets and in every style at skills 0, 0.25, 0.5, 0.75 and 1 (test 'no depth of field anywhere, the card in focus', app/src/model/__tests__/styleDefaults.test.ts:196-208), and depthOfField is not in SKILL_NUDGES (model/defaultsSkill.ts:63-77), so it never depends on skill; commit 0f93b40.
- Note: Restated 18 Dec: depth of field is exactly 0 in every default, stricter than "at most 0.03".

**RND-030 · Scanner depth blur fixed** — *Met* (owner: none) · deduced

- A scanner capture with depth blur 0 is perfectly sharp (no blur floor), the default scanner depth blur is 0.06, and every style's scanner default is at most 0.06.
- Source: Deduced from U039 (18 Dec); render defaults design §A scanner fix, §B.2: The old formula k = 0.02 + 0.13 d could never reach sharp; default 0.5 gave 5.5× blur.
- Check: scannerBlur(0).kMmPerMm === 0; scannerBlur(0.385) gives k ≈ 0.07 and cap 0.550 mm; styleDefaults test depthBlur ≤ 0.06; `plan.ts` reach uses scannerBlur.
- Evidence: scannerBlur(0) is exactly {0, 0} (app/src/model/capture.ts:180-184), scannerBlur(0.385) gives k = 0.07 and cap 0.550 mm (LEGACY_SCAN_DEPTH_BLUR, :171), and captureReachMm in render/capture/plan.ts reads scannerBlur (tests 'scanner depth blur: 0 is sharp...' and 'render/capture/plan.ts reads the scanner reach through scannerBlur', model/__tests__/styleDefaults.test.ts:210-230; capture.test.ts:111-119). The default is 0.02 (cap 0.029 mm) and every style's scanner is at most 0.02, tighter than the 0.06 the requirement allows; commit 0f93b40.
- Note: Restated 18 Dec: the committed scanner depth-blur default is 0.02, not 0.06.

**RND-031 · Calmer default capture values** — *Met* (owner: none) · deduced

- Default capture settings are calmer: camera glow 0.15, lens 0.20, noise 0.20, vignette 0.20; phone processing 0.30 and low-light 0.10; film grain 0.45 (stocks lowered, tungsten halation 0.35, disposable vignette 0.45); scanner sharpening 0.2, dust 0.10, noise 0.15.
- Source: Deduced from U039 (18 Dec); render defaults design §B.2: Audit found glow and lens widen edges, noise reduction erases texture and film grain was too high.
- Check: Values in `model/capture.ts`; captureDefaults(middle skill) deep-equals DEFAULT_CAPTURE.
- Evidence: DEFAULT_CAPTURE (app/src/model/capture.ts:62-97) holds camera noise 0.20, vignette 0.20, glow 0.15, lens 0.10; phone processing 0.25, lowLight 0.10; film grain 0.45; scanner sharpening 0.2, dust 0.10, noise 0.15; the stocks are lowered (tungsten halation 0.35 at :106, disposable vignette 0.45 at :110). Tests 'captureDefaults(Weekend crafter) deep-equals DEFAULT_CAPTURE' (model/__tests__/defaultsSkill.test.ts:114) and 'calmer chips and lo-fi looks' (styleDefaults.test.ts:232) pass; commit 0f93b40.
- Note: Restated 18 Dec: the committed lens is 0.10 and phone processing 0.25 (not 0.20 and 0.30).

**RND-032 · Diorama keeps a hint of depth** — *Met* (owner: none) · deduced

- Diorama's default capture keeps only a hint of depth: depth of field 0.025 focused on the card, noise 0.20, vignette 0.25, glow 0.15, lens 0.20.
- Source: Deduced from U039 (18 Dec); render defaults design §B.3: It measured 6.4× Clean's edge width.
- Check: Blur gates pass for diorama at skills 0, default and 1.
- Evidence: the diorama row (app/src/model/captureStyles.ts:45) is a dslr camera with noise 0.20, vignette 0.25, glow 0.15, lens 0.10, depthOfField 0 and focus 'card'. The old depth of field 0.3 on the front piece (7.16x Clean) now measures 1.06x Clean at its own skill and 1.08x at skill 0 at export scale 1, and 1.10x at scale 2, all inside the 1.30x gate in tests/render/blurgate.mjs; asserted by model/__tests__/styleDefaults.test.ts:207; commit 0f93b40.
- Note: Restated 18 Dec: Diorama uses depth of field 0 and lens 0.10 (not 0.025 and 0.20); the hint of depth now comes from the shadows only.

**RND-033 · Per-style default fixes** — *Met* (owner: none) · deduced

- Per-style default fixes: kindergarten phone processing 0.30 (texture kept); zine uses a colour scan instead of a photocopy (content was lost) and its shapes print as halftone so they no longer vanish; scrapbook, victorian and rustic film grain lowered; silhouette and tissue scanner depth blur 0.06; rustic light unevenness 0.55; matisse and tissue paper texture 0.75.
- Source: Deduced from U039 (18 Dec); render defaults design §B.3, §B.4: Audit found each of these styles unpleasant or blurry untouched.
- Check: Style gallery at scale 1 for all 11 styles reviewed; blur and texture gates pass.
- Evidence: `app/src/model/captureStyles.ts:41-58` (STYLE_CAPTURE_SPEC) holds the fixes: zine is a colour scan with depthBlur 0.02 (was a photocopy), scrapbook film grain 0.4 (was 0.55), victorian 0.35, rustic 0.45, silhouette and tissue scanner depthBlur 0.02, kindergarten phone processing 0.25 (was 0.6, texture kept). `app/src/model/__tests__/styleDefaults.test.ts:153-159` pins rustic unevenness 0.55, matisse and tissue paper texture 0.75 and zine shapes printing as halftone (`styles.ts:197`); `capture.test.ts` pins zine as a colour scan. Committed in 0f93b40; the blur gate (`app/tests/render/blurgate.mjs`) passes 11 styles x 5 ladder levels apart from the three recorded exemptions, texture ratio stays at or above 0.80.
- Note: Restated 18 Dec: silhouette and tissue scans use depthBlur 0.02 (not 0.06) and kindergarten phone processing is 0.25 (not 0.30). Replaces RND-111 (zine colour scan).

**RND-034 · VHS and CRT default to the crisp end** — *Partly met* (owner: build order: W1 capture B) · deduced
- Note: Checked 18 Dec: CAPTURE_PHASE marks vhs and crt as phase B (capture.ts:617). Build plan D21 names the numbers capture B must keep.

- VHS and CRT capture looks default to the crisp end of their plausible range: Standard (SP) tape speed, luma edge rise toward 1 px at 720, chroma smear toward 16 px, sharpening on, low glow and a sharp CRT beam.
- Source: Deduced from U006 (17 Dec); U039 (18 Dec); build order: build_plan D21 blur policy; build order: wave-1 capture-B brief amendment 1: User: anything but a very subtle blur is a poor default.
- Check: Default VHS/CRT renders reviewed; chosen defaults listed in the capture-B hand-over.
- Evidence: `app/src/model/capture.ts:76-83` (DEFAULT_CAPTURE, committed 0f93b40) sets VHS tape 'SP', sharpening 0.4, wear 0.15 (was 0.30), colourBleed 0.30 (was 0.50) and CRT glow 0.25 (was 0.40); `styleDefaults.test.ts:232-238` pins these numbers. Missing: there is no VHS or CRT render stage in `app/src/render` yet (only the model and plan code), so the luma edge rise toward 1 px at 720, the chroma smear toward 16 px and the sharp CRT beam cannot be reviewed or measured. Closes when W1 capture B builds the stages and lists the chosen defaults in its hand-over, with the lo-fi looks inside the 1.60 x Clean exempt bound of `blurgate.mjs`.

**RND-035 · Capture chip presets are absolute** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: No test picks one chip at skill 0 and at skill 1 side by side; absoluteness is guaranteed by construction plus the read-site test.

- Capture chip presets (film stocks, camera bodies) are absolute: picking a chip always gives the same values whatever the skill.
- Source: Deduced from render defaults design §B.2: A preset that changed with skill would be confusing.
- Check: Picking a chip at skill 0 and 1 gives identical values.
- Evidence: `app/src/model/capture.ts:104-125` (FILM_STOCK_PRESETS and CAMERA_BODY_PRESETS) are static records marked ABSOLUTE; the chip picker applies them directly (`app/src/ui/panels/scene/captureUi.ts:234`) and reads no skill. `styleDefaults.test.ts:320-329` shows only model/captureStyles.ts, defaultsSkill.ts and factory.ts read the defaults skill, and `styleDefaults.test.ts:232-238` pins the calmer chip values. Committed in 0f93b40.

**RND-036 · Skill-nudged defaults through one seam** — *Met* (owner: none) · deduced

- New-card defaults read skill through one seam function (defaultsSkill): today it returns the style's default skill, later the mixer's overall skill, and the per-style default skills equal the mixer's style masters so untouched cards do not change when the mixer lands.
- Source: Deduced from U039 (18 Dec); render defaults design §C; build-order decision 12; build order: build_plan D21: 'A bit skill dependent' needs one read point that the mixer can take over.
- Check: `defaultsSkill.test.ts`: values, fallback, clamp and rounding.
- Evidence: `app/src/model/defaultsSkill.ts:35-38` is the one seam (`defaultsSkill`), returning the style's own ladder skill from `STYLE_SKILL` (`app/src/model/styleIds.ts:38`), clamped and rounded, with the default style for unknown ids and a reserved `maker` argument that is ignored today. `app/src/model/__tests__/defaultsSkill.test.ts:45-56` checks values, fallback, clamp and rounding; `styleDefaults.test.ts:320-329` checks it is read only in factory.ts and captureStyles.ts. Committed in 0f93b40; vitest run on these files: 86 passed.
- Note: Checked 18 Dec: The mixer takeover (body becomes readMakerSkill) is build order W3 model-mixer S0c; it is not built, so 'untouched cards do not change when the mixer lands' is only a constraint on that role today.

**RND-037 · Skill nudges only camera values** — *Met* (owner: none) · deduced

- Skill nudges only Camera-section capture values, within clamps: lower skill gives a cheaper, more careless camera (more noise, vignette, glow, lens softness, phone processing, film grain, scanner dust), higher skill a cleaner one, and every value stays inside the blur gates at every skill.
- Source: Deduced from U039 (18 Dec); render defaults design §C: 'A bit skill dependent' without adding blur.
- Check: `defaultsSkill.test.ts`: every NUDGES value within its clamp on the 0.01 grid; e.g. generic camera noise 0.32 / 0.20 / 0.12 at Daycare / middle / God-like.
- Evidence: `app/src/model/defaultsSkill.ts:63-77` (SKILL_NUDGES, slope and clamp per field) and `defaultsSkill.test.ts:94-135` check every value at the five ladder levels, every value on the 0.01 grid inside its clamp, and monotone (lower skill is never cleaner): generic camera noise is 0.30 / 0.25 / 0.20 / 0.15 / 0.10 at Daycare / Kindergarten / Weekend crafter / Master paper artist / God-like. The per-style rows are in `defaultsSkill.test.ts:155-262`. The blur gate run covered 11 styles x 5 ladder levels with no blur failures outside the recorded exemptions. Committed in 0f93b40.
- Note: Restated 18 Dec: the nudge table is 0.30 / 0.20 / 0.10 (not 0.32 / 0.20 / 0.12).

**RND-038 · Defaults that never follow skill** — *Met* (owner: none) · deduced

- Depth of field, focus, scanner depth blur, flash, lights, room, mood, table and paper look are not skill-dependent defaults (style-only); cut, glue and placing are the mixer's job.
- Source: Deduced from render defaults design §C: Keeps presets and section comparisons stable and avoids overlap with the mixer.
- Check: defaultsSkill nudges list contains only camera-section fields.
- Evidence: `app/src/model/defaultsSkill.ts:43-77`: the 13 nudged fields are all capture-block fields (camera, phone, film, scanner, clean noise/vignette/glow/lens/processing/grain/dust); depth of field, focus, scanner depth blur, flash, halation, fade, format, stock, sharpening and white balance are not in the list. `defaultsSkill.test.ts:264-277` asserts those fixed fields are identical at every skill on the 0.01 grid for every style and for the generic blocks. Lights, room, mood, table and paper are style data (`sceneData.ts`) and never take skill. Committed in 0f93b40.

**RND-039 · When skill defaults are applied** — *Met* (owner: none) · deduced

- Skill-dependent defaults are applied only when a card is created, when the style is switched and the camera is still the style's, and on 'Camera to style'/'Scene to style'; nothing reads skill at render time.
- Source: Deduced from U039 (18 Dec); render defaults design §C: Defaults must never overwrite the user's choices.
- Check: Code review: only createProject, applyStyle and resetScene call styleScene with defaultsSkill.
- Evidence: Skill is read only in `app/src/model/factory.ts:71` (createProject), `:123` (styleScene, which the 'Camera to style' and 'Scene to style' reset calls) and `:148-149` (applyStyle), plus the compare in `captureStyles.ts:106,130`. `styleDefaults.test.ts:320-329` fails if any other source file calls `defaultsSkill(`; `:296-318` checks a style switch follows an untouched camera and 'Camera to style' restores the style capture. Nothing reads skill at render time. Committed in 0f93b40.

**RND-040 · Defaults never overwrite user edits** — *Partly met* (owner: build order: W3 model-mixer S0c) · deduced

- Default changes never overwrite a user's edits: an edited camera is never replaced by a style switch, an untouched camera counts as the style's at any skill (no 'changed' mark), and moving the skill mixer never re-applies camera defaults.
- Source: Deduced from render defaults design §C: Skill-dependent defaults could otherwise silently rewrite settings.
- Check: `styleDefaults.test.ts`: isCameraFromStyle true for s in {0, .24, .6, 1}, false after any edit; applyStyle keeps an edited camera.
- Evidence: Edit protection works: `styleDefaults.test.ts:262-307` shows every single-field edit of a nudged field, and an edited fixed anchor, counts as an edit, and a style switch keeps an edited camera (`captureStyles.ts:130-136` isCameraFromStyle; `capture.test.ts` pins the legacy compare keys). Missing: the entry says an untouched camera counts as the style's at any skill; the code accepts only the current skill's capture (`styleDefaults.test.ts:251-260` asserts a camera made for another skill is an edit, final design F5). That is harmless today because nothing moves the skill, but when the mixer lands S0c must stamp `finish.captureSkill` (build plan D21) so a mixer move never reads as an edit or re-applies defaults.
- Note: Restated 18 Dec: the Check is "true at the skill the camera was made for"; a camera made for another skill counts as an edit (`app/src/model/__tests__/styleDefaults.test.ts:251-260`). The mixer never touches the Render tab.

**RND-041 · Render mode on/off switch** — *Met* (owner: none) · user

- A toggle switch turns render mode on and off.
- Source: U039, 18 Dec.
- Check: A switch in the UI turns rendering off (plain editing view) and back on.
- Evidence: A kit Switch is the first control in the viewport strip (`app/src/ui/viewport/ViewControls.tsx:28`, `renderSwitchProps` :15) and flips `ui.renderOn` through `setRenderView` (`app/src/ui/menus/actions.ts:212-219`); `Engine.setRenderOn` (`app/src/engine/Engine.ts:321`) draws `workingView(project)` when off (`Engine.ts:406`). Tests: `app/src/ui/panels/__tests__/renderView.test.ts:80-105,179-217` (toggle, controls wiring) and `app/src/engine/__tests__/workingView.test.ts:207-290` (off draws the working view, on draws the project). Committed in 0f93b40; screenshots of the switch on and off were taken (gate G20).

**RND-042 · Render switch is a UI preference** — *Met* (owner: none) · deduced

- The render on/off switch lives in the viewport controls and is a UI preference that is not saved in the card.
- Source: Deduced from U039 (18 Dec); build-order decision 12; build order: build_plan D21: Turning render off is a working-view choice, not part of the card.
- Check: Toggle in ViewControls; saving and reopening a card does not change the switch.
- Evidence: The switch lives in `ViewControls.tsx:28`; `ui.renderOn` is session UI state in `app/src/state/store.ts:55,143` and is not in the project. `renderView.test.ts:72-77` checks the saved project JSON has no renderOn; `setProject` (store.ts) never touches `ui`, so opening or reopening a card leaves the switch alone. Committed in 0f93b40.
- Note: Checked 18 Dec: The physical-UI design restyles the switch later (L1-L3), not a gap.

**RND-043 · Render switch default and memory** — *Partly met* (owner: owner decision (OPEN_QUESTIONS Render-D2)) · deduced

- The render switch defaults to on, is remembered between sessions like the UI theme, can be overridden with ?render=0|1 for tests (not remembered), is not saved in the card and adds no undo history entry.
- Source: Deduced from U039 (18 Dec); render defaults design §D: It is a working-view preference, not part of the card.
- Check: `renderView.test.ts`: default true, localStorage persistence, URL override, no history entry, project untouched.
- Evidence: Working: it defaults to on, `?render=0|1` overrides it and is read once at store creation (`store.ts:117-120`), it is never written into the card, and a toggle adds no undo entry; `renderView.test.ts:47-78` (default true, URL override) and `:80-105` (no history entry, project untouched) pass. Missing: it is not remembered between sessions; the code and test `renderView.test.ts:63-70` make it session-only (final design F11: a stored 'off' would open the next session flat). If the user wants it remembered, one localStorage key in `store.ts` closes it.
- Note: Waiting for the owner: the requirement says remembered like the UI theme; the design and code keep it session only, because a stored "off" would open the next session flat.

**RND-044 · What render-off shows and drops** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: Render off still shows the app's own desk and the card's drop shadow (editor chrome, final design D.3 note).

- With render off, the viewport shows the card as made under plain work light: pieces, cuts, margins, paper types and print simulation, glue, tape, lifted edges, elevation, contact shadows, card texture and handling marks stay; the camera/film/phone/scanner effects, depth of field, glow, grain, noise, vignette, lens, flash, lighting rig, room environment, reflections, mood grade, white balance and table are dropped.
- Source: Deduced from U039 (18 Dec); render defaults design §D: Defines what 'render mode off' means.
- Check: `workingView.test.ts`; screenshots render off for cutglue and diorama.
- Evidence: `app/src/engine/workingView.ts:17-79` builds the working view: layers, background and every card field stay by identity (pieces, cuts, margins, paper types, glue, tape, lifted edges, elevation, contact shadows), the card's `paperTexture` and `handling` are kept, and the capture becomes Clean with no vignette or grain, the lighting a fixed plain-room lamp, no table. `workingView.test.ts:97-157` checks Clean/no table/no print border/no scanner lamp/no flash/no photographer and that paper texture and handling survive; `:73-81` checks every other project field is identical. Committed in 0f93b40; render-off screenshots of Cut & Glue and Diorama were taken (G20).

**RND-045 · Render-off work light** — *Met* (owner: none) · deduced

- The render-off work light is a fixed neutral studio light (azimuth 120°, elevation 55°, 5500 K, neutral white balance, no fills, plain environment, no photographer).
- Source: Deduced from render defaults design §D: Stable, neutral working view.
- Check: WORK_LIGHTING frozen constant; no flash or scanner lamp.
- Evidence: `workingView.ts:30-53`: WORK_LIGHT_KELVIN 5500 and WORK_LIGHTING, one deep-frozen constant (azimuth 120, elevation 55, intensity 1, softness 0.75, ambient 0.5, grade 0, no fills, environment 'plain', no photographer, auto white balance). `workingView.test.ts:159-193` asserts exactly these values and that it stays frozen and unchanged by building views; `:135-144` asserts no scanner lamp and no flash. Committed in 0f93b40.

**RND-046 · Exports always use the full render** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: In the dev server the first export after page load can differ by 1 level on at most 0.5 % of pixels (same class of variance as before the change); the gate accepts that jitter.

- Exports, the Export dialog preview and saved-file thumbnails always use the full render; turning render off never changes exported pixels.
- Source: Deduced from U039 (18 Dec); render defaults design §D: Render off is only a working view.
- Check: exportPng pixels identical with render on and off.
- Evidence: `Engine.exportPng` (`Engine.ts:527`) always renders `this.project`; the Export dialog preview and export (`app/src/ui/dialogs/ExportDialog.tsx:61,84`) and the saved-file thumbnail (`app/src/project/io.ts:173`) all go through it. `workingView.test.ts:292-317` checks exportPng uses the full project with the view on, off and on again. Gate G16 (`app/tests/render/blurgate.mjs:725-755`): export sha256 identical on, off and on again for the default and Diorama demo cards in 2 of 2 build runs (default 7dcc987e..., Diorama 17584ab3...). Committed in 0f93b40.

**RND-047 · Fit-to-view with render off** — *Partly met* (owner: build order: L8 deferred items) · deduced
- Note: Conflict with the final design: the fit uses the full project (`app/src/ui/viewport/viewActions.ts:26-40`). Left for L8: either the fit follows the working view or this requirement is dropped.

- Fit-to-view uses the working view when render is off, so a print frame (e.g. instant film border) is not fitted while off.
- Source: Deduced from render defaults design §D Fit: The frame is part of the photo, not the card.
- Check: Fit with an instant-film capture and render off frames the card only.
- Evidence: Working: the working view lays out as the plain card with no print border (`workingView.test.ts:110-124`, G26), and a toggle never moves zoom, pan or hit tests (blur gate G26). Missing: fit does not use the working view. `fitRect` and `fitKey` stay on the full project (`app/src/ui/viewport/viewActions.ts:26-40`; comment at `Viewport.tsx:171-173`), so with an instant-film capture and render off the view still fits the print frame and shows its margin as empty space. The final design chose this on purpose (F15, no refit on toggle). Closing the requirement as written needs fit to read `workingView(project)` while off, which refits on toggle.

**RND-048 · Render tab note while render is off** — *Met* (owner: none) · deduced

- While render is off, the Render tab shows a slim note with a 'Turn render on' button, all its controls stay usable, and editing any Render-tab setting turns render back on automatically with the status 'Render turned on to show your change' (opening the tab alone does not).
- Source: Deduced from U006 (17 Dec); U039 (18 Dec); render defaults design §D: Editing a light or camera must never be invisible.
- Check: `renderView.test.ts`: editScene turns render on; screenshot of the note.
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx:575-585` (RenderOffNote, shown at :634 while off) is a slim note with a 'Turn render view on' button that calls `setRenderView(true)`; every control stays visible. `app/src/ui/panels/scene/sceneOps.ts` `editScene` turns the view back on after any scene edit with the status 'Render view turned on to show your change', except Paper edits. `renderView.test.ts:115-175` covers light, camera and reset edits turning it on, Paper edits not, no-op edits not, and Ctrl+Z undoing only the edit; opening the tab does nothing. Committed in 0f93b40; the note was screenshotted (G20).
- Note: Restated 18 Dec: the button and the note use the words "Render view" (for example "Turn render view on").

**RND-049 · Render switch placement and R key** — *Met* (owner: none) · deduced

- The render switch is a 'Render' switch first in the viewport controls (with a tooltip explaining on/off and that exports always use the render), a checked 'Show render' item in the View menu and the viewport context menu, and the plain R key (ignored while typing, with a dialog open or with modifier keys).
- Source: Deduced from U039 (18 Dec); render defaults design §D Controls: Makes the toggle easy to find and fast to use.
- Check: `renderView.test.ts` R-key tests; screenshots of the switch on and off.
- Evidence: A 'Render' switch is first in the strip with the tooltip RENDER_SWITCH_HINT (`ViewControls.tsx:11-17,28`); a checked 'Render view' item with accelerator R sits in the View menu (`app/src/ui/menus/MenuBar.tsx:114`) and the viewport context menu (`app/src/ui/viewport/ContextMenu.tsx:150`) via `renderViewMenuItem` (`actions.ts:225`); the plain R key is handled in `app/src/ui/viewport/shortcuts.ts:177-179`. `renderView.test.ts:179-217` (wiring, switch first) and `:259-330` (R toggles; ignored with Ctrl, Meta, Alt or Shift, while typing, with a dialog open, or on key repeat). Committed in 0f93b40.
- Note: Checked 18 Dec: Final name is 'Render view', not 'Show render'.

**RND-050 · Render toggle status message** — *Met* (owner: none) · deduced

- Toggling render shows a status message: 'Render off: plain work light (R turns it back on)' or 'Render on'.
- Source: Deduced from render defaults design §D: Feedback for an easy-to-hit shortcut.
- Check: Status bar text after toggling.
- Evidence: `app/src/ui/menus/actions.ts:205-219` sets the status text on every toggle: 'Render view off: plain work light (R turns it back on)' and 'Render view on'. `renderView.test.ts:81-105` and `:275-284` assert both texts for the menu, the switch and the R key; setting the same state again writes no status (`:107-112`). Committed in 0f93b40.
- Note: Restated 18 Dec: the status texts read "Render view off: plain work light (R turns it back on)" and "Render view on".

**RND-051 · Subtly non-uniform lighting** — *Met* · user

- Lighting across the card is not completely uniform, and the variation is subtle.
- Source: U003, 17 Dec.
- Check: A plain card shows a gentle falloff or gradient in light, without obvious hot spots.
- Evidence: `app/src/model/scene.ts:186` @HEAD e5443d1 (unevenness cap); `app/src/render/__tests__/light.test.ts:160` '&lt;id>: flat-white range within the unevenness cap'; `app/src/model/__tests__/sceneContract.test.ts:128` 'cardUnevenness of every preset on a 5x7 card is subtle and inside the cap'.

**RND-052 · Light unevenness at most 12 per cent** — *Met* · deduced

- Light unevenness is smooth and at most 12 % × the Unevenness setting (Christmas evening ≤ 7.2 %, studio ≤ 4.2 %), with a photographer-style falloff of 2-3.5 % near the edges.
- Source: Deduced from paper design plan §2; paper design review checklist; work log 4 §5 (design findings): Serves U003 ('very subtle non uniform light').
- Check: Flat-white luminance map per preset.
- Evidence: `app/src/model/scene.ts:186` @HEAD e5443d1 Math.min(raw, 0.12 \* unevenness); `app/src/render/light.ts:8-10`; `app/src/render/__tests__/light.test.ts:160`.
- Note: Research later found real falloff larger (see next item); reconcile with 'subtle'. Tension with RND-053 (physical falloff per light kind): R-03 in W5 relaxes these caps.

**RND-053 · Physical light falloff per light kind** — *Planned* (owner: build order) · deduced

- Card-wide light falloff follows inverse-square physics, capped per light kind (candle 0.50, lamp and fire 0.25, window and softbox 0.15, scanner 0): on a 127×178 mm card the range is within ±25 % of the physical range for the preset's own lamp azimuth (lamp 10-17 %, fire 16-27 %, candle 49-78 %, window and softbox 10-18 %), at least 35 % for candle, with warm R/B rising toward the dark end.
- Source: Deduced from U003 (17 Dec); U004 (17 Dec); U024 (18 Dec); `RENDER_REALISM.md` §1 item 8, §5 R-03, §6 RG5; insights_render R-03 (research notes, not in repo); build order D15: R-03 W5 (design notes, not in repo); work log 7 §5 (mechresearch top 10, item 5); build-order decision 10; build order: build_plan D15 R-03: Today the cap at `model/scene.ts:186` holds falloff to 0.8-2.9 %; the ground-truth night-lamp photo shows 43 %.
- Check: RG5 per preset; scene tests bound ≤0.5·capFor·unevenness.
- Evidence: build order W5 render-realism-a R-03 (`model/scene.ts:186` falloff caps, RG5); W6 render-realism-b (`light.ts` tau tempering). Missing: Not built.
- Note: TENSION with U003 ('lighting not completely uniform... that effect should be subtle') and U039 (usable defaults): strong falloff should stay in mood presets (Candlelight 1.0, Fireside 0.9, Christmas evening 0.8 unevenness) while the default preset stays subtle; needs a design decision. Worst-case candle (78 %) and fire (27 %) exceed the proposed caps: measure each preset's actual range first. Tension with U003 and the 12 % cap; a decision is needed. Tension with U003 ('subtle') and RND-052: a candle falloff of 49-78 % across the card is not subtle; see contradictions. Conflicts with RND-052's 12 % cap and the 'subtle' wording of RND-051; one of them must give.

**RND-054 · A flat sheet renders at its albedo** — *Met* · deduced

- Lighting is normalised so a flat white sheet at the centre renders at its albedo within ±1 sRGB level and neutral under auto white balance.
- Source: Deduced from paper design plan §2 lightNorm; contact design §9 hard rules; work log 3 §2; work log 4 §2: Serves U039 (usable defaults) and colour fidelity for U004.
- Check: lightNorm test on every preset.
- Evidence: `app/src/render/__tests__/light.test.ts:142` '&lt;id>: collapsed key keeps the lightNorm promise; the card centre shows its albedo'; `app/src/render/light.ts:272`.

**RND-055 · White card exposure range** — *Partly met* (owner: lead decision 18 Dec: clip exemptions accepted) · deduced

- Under any non-flash preset a rendered white card lands at luma 180-236 (median about 210) and never clips except at glossy speculars.
- Source: Deduced from `references/16-paper-on-tables-lighting/NOTES.md` §2 item 1, §3 validation targets: Correctly exposed ground-truth paper sits at luma 180-236; usable defaults (U039).
- Check: Measure white-card luma under each non-flash preset.
- Evidence: Measured by the white-card chart in `app/tests/render/blurgate.mjs` (tone section: white plateau within +-8 % of Clean, clipping at most Clean + 0.5 %) over 78 non-flash, non-exempt renders at export scale 1: the white card lands at luma 211-234, median 229 (Clean 229), all inside 180-236, and clipping is 0 for Cut & Glue, Diorama, camera and phone at every ladder level. Missing: the median is 229, not about 210; and the scanner looks (+6.8 % clipped, white x0.92), high-speed film (+6.9 %) and the Zine, Silhouette and Tissue scans (+0.6 to +1.45 %) do clip. These are the recorded exemptions scanner-clip and highspeed-clip. No vitest checks it: the number comes from the opt-in browser gate.
- Note: Restated 18 Dec: the white-card median is 229 (not about 210). The scanner looks (+6.8 % clipped), high-speed film (+6.9 %) and the zine, silhouette and tissue scans (+0.6 to +1.45 %) clip: accepted exemptions (scanner-clip, highspeed-clip, scanner-s2-edge).

**RND-056 · Multiple light sources** — *Met* · user

- The scene can have multiple light sources.
- Source: U004, 17 Dec.
- Check: Two or more lights can be added, and each affects shading and shadows.
- Evidence: `app/src/model/sceneData.ts:26` MAX_FILLS = 3; `app/src/model/__tests__/scene.test.ts:103` 'addFill caps at 3 extra lights'; `app/src/ui/panels/scene/ScenePanel.tsx` @HEAD e5443d1 :292, :351 (Lights section, max lights).

**RND-057 · Kelvin colour temperature per light** — *Met* · user

- Lights vary in colour temperature; each light has its own colour temperature.
- Source: U004, 17 Dec. Set in Kelvin.
- Check: Each light has a colour-temperature control in Kelvin, and different values tint the scene visibly.
- Evidence: `app/src/render/light.ts:176-207` (kelvinXYZ / kelvinRgb, Krystek + Bradford); `app/src/render/__tests__/light.test.ts:52` 'kelvin colours (Krystek + Bradford...)'; `app/src/model/scene.ts:334` (1800..10000 K clamp).

**RND-058 · Main light plus three fills** — *Met* · deduced

- The light rig has a main light plus up to 3 fill lights, each of kind lamp, softbox, window, sun, candle, fairy lights or fire, with a colour temperature of 1800-10000 K following the blackbody curve.
- Source: Deduced from paper design plan §2 lights; paper design brief_surface; work log 4 §5 (design findings): Serves U004 ('multiple light sources and colour temperatures').
- Check: Rig unit tests; Kelvin slider range.
- Evidence: `app/src/render/light.ts:8-10` (main + up to 3 fills); `app/src/model/__tests__/scene.test.ts:103`.

**RND-059 · Light dial placement** — *Met* · deduced

- Lights are placed with a light dial giving Direction, Height and Distance.
- Source: Deduced from work log 5 §5: Design of the light controls.
- Check: Screenshot of the Lights section.
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx` @HEAD e5443d1 :317 Direction, :318 Height, :322 Distance (light pad).

**RND-060 · Up to two coloured shadows** — *Partly met* (owner: build order: W5/W6 render-realism) · deduced

- Up to 2 coloured shadows are allowed, for example a bluish key shadow under a warm lamp lowering b\* by 3-8.
- Source: Deduced from paper design plan §2: Serves U004 (colour temperatures).
- Check: Shadow colour measurement under the Christmas preset.
- Evidence: `app/src/model/types.ts:339` (one fill may take the second shadow slot); `app/src/render/Renderer.ts:880-885` (shadow slots); `app/src/render/__tests__/light.test.ts:193` 'shadow slots: key + the first fill that casts; tints are per-channel fractions'. Missing: No measurement that the key shadow under the Christmas preset lowers b\* by 3-8 (assigned 18 Dec to the W5/W6 render-realism roles).

**RND-061 · One source size sets shadow and highlight** — *Planned* (owner: build order) · deduced

- Each light has one physical source size that sets both its shadow penumbra and its highlight (candle about 6 mm radius, fairy bulb about 3 mm, flash its own size; lamp, window, softbox and fire from distance and softness); shadows are not made sharper than about 2.3° full angle unless the source really is tiny, and the penumbra floor is 0.04 mm.
- Source: Deduced from U004 (17 Dec); U024 (18 Dec); `RENDER_REALISM.md` §1 item 2, §2 (light-size table), §5 R-02; insights_render R-02 (research notes, not in repo); build order: build_plan D15 R-02; work log 7 §5 (mechresearch top 10, item 4): Today shadows are 0.6-0.8× as soft as the highlights imply; shadows sharper than about 1.5° read as fake (Rademacher 2001).
- Check: `light.test.ts`: for every light kind tan(u_lShp.x) equals sPar within 1e-6; RG3 and RG6.
- Evidence: build order W3 rc S1 R-02 (`shadow.ts:116` floor 0.12 -> 0.04 mm); W6 render-realism-b (source size in `light.ts`); gates RG3, RG6. Missing: Not built.
- Note: Also recorded as: "One light-source size drives both the shadow penumbra and the highlight size, and no shadow is sharper than a 1.5° source." Replaces: `RENDERING.md` §6.2 penumbra-only light-size table; separate 0.1 + 0.3·soft highlight formula.

**RND-062 · Subtle photographer's shade** — *Met* · deduced

- A subtle photographer's shade (occluder) can fall across the near, low end of the card.
- Source: Deduced from work log 4 §7 (design decisions); work log 5 §7: Design decision for realistic, non-uniform light.
- Check: Check the paper design's photographer setting.
- Evidence: `app/src/render/light.ts:511-522` (photographer occluder inside the cap); `app/src/render/__tests__/light.test.ts:174`; `app/src/model/__tests__/sceneContract.test.ts:60`.
- Note: The summary says only 'photographer occluder at the low end'; exact meaning is in the paper design.

**RND-063 · Photographer silhouette in rooms** — *Partly met* (owner: build order) · deduced

- Photo-room environments include a dark photographer and camera silhouette (L about 0.02, 15-25° wide) within 20° of the zenith on the camera side, plus a ceiling fixture where the room has one; night presets keep ceilings at L ≤0.05-0.1.
- Source: Deduced from U004 (17 Dec); `RENDER_REALISM.md` §5 R-14; insights_render R-14 (research notes, not in repo): Gives top-down glossy paper something real to reflect; keeps night scenes dark (16 NOTES: background goes black within 1 m of the lamp).
- Check: RG6 zenith modulation; RG7 foil histogram.
- Evidence: `app/src/render/shaders/environment.ts:163-172, :195` (photographer silhouette in the room map). Missing: Calibration of the room reflections (R-14, W5 render-realism-a, RG7).

**RND-064 · Fairy lights in Christmas evening** — *Met* · deduced

- The Christmas evening preset includes multicolour fairy lights.
- Source: Deduced from work log 4 §7 (design decisions): Design decision for the Christmas mood.
- Check: Preset render shows multicolour light glints.
- Evidence: `app/src/model/sceneData.ts:156` (fairyPalette 'multi' only in Christmas evening); `app/src/model/__tests__/sceneContract.test.ts:60`.

**RND-065 · Contact crevices near black** — *Planned* (owner: build order) · deduced

- Contact crevices on the shadow side of a step are near black: their minimum is ≤ ambient share + 0.05 of open paper and ≤0.30 under the Christmas evening and Studio presets (photos 0.02-0.12; today 0.71-0.81); the umbra strength comes from physics (about 1 × opacity, the style only a ±20 % trim) and ambient occlusion acts only on the ambient share.
- Source: Deduced from U014 (18 Dec); U024 (18 Dec); `RENDER_REALISM.md` §1 item 1, §5 R-01, §6 RG1; insights_render R-01 (research notes, not in repo); build order D15: R-01 W6 (design notes, not in repo); build-order decision 10; build order: build_plan D15 R-01, R-07; work log 7 §5 (mechresearch top 10, item 1): Top research finding: contact shadows were wrong in the opposite direction to what was assumed.
- Check: RG1 on 16/stack scattered-white-cards and 02/layered-figures ground truth; light-rig unit test: flat unshadowed sheet gets exactly its albedo, an opaque caster's umbra equals 1 − sTint per channel.
- Evidence: build order W3 rc S1 R-07 (one-sided AO, RG1-RG4); W6 render-realism-b R-01 (umbra/AO from the rig, RG1). Missing: Not built (today crevices measure 0.71-0.81 of open paper).

**RND-066 · Lit side of steps not darkened** — *Planned* (owner: build order) · deduced

- The lit side next to a step is not darkened (≥0.99 of open paper at 0.5-2 mm from the edge), and ambient occlusion beside a step is one-sided under a key light and takes colour bounce from the caster (kb about 0.6).
- Source: Deduced from `RENDER_REALISM.md` §2 (ambient lobe), §5 R-07, §6 RG2; insights_render R-07 (research notes, not in repo): Today the lit side drops to 0.96 and AO is grey and omnidirectional.
- Check: RG2 ≥0.99; colour-bounce visible beside a red caster.
- Evidence: build order W3 rc S1 R-07 (one-sided AO, colour bounce); W6 render-realism-b R-01 (RG2). Missing: Not built.
- Note: Needs one coarse u_albedo tap in SHADOW_FS within the 70 ms ledger. Replaces: `RENDERING.md` §6.3 ambient lobe 'strength 0.1-0.3, all-round'.

**RND-067 · Shadow recovery beside steps** — *Planned* (owner: build order) · deduced

- Outside an edge on the shadow side, shadow recovers to 50 % at about 1.5 mm and 90 % at about 3 mm (±30 %) for a matched step height, with no hard outer edge.
- Source: Deduced from `RENDER_REALISM.md` §6 RG3; insights_render R-01, R-02, R-07 (research notes, not in repo): Today the shadow is a plateau with a 0.17-0.25 mm hard edge.
- Check: RG3 on 16 ground-truth photos (estimate the photo's step height first).
- Evidence: build order W3 rc S1 R-02 floor and R-07; W6 render-realism-b R-02 source size (RG3). Missing: Not built.

**RND-068 · Glued flat pieces cast almost no shadow** — *Designed* (owner: build order) · deduced

- Fully glued flat pieces cast almost no shadow (a 0.1-0.3 mm dark hairline where one overlaps another); hinged or tacked pieces show a 1-2 mm grey band; loose or lifted pieces cast soft shadows of 1-3 mm (curled corners 3-15 mm) that grow with lift.
- Source: Deduced from `references/01-scissors-cuts/NOTES.md` §1a (contact shadow by attachment); `references/16-paper-on-tables-lighting/NOTES.md` §2 item 6; `references/03-torn-edges/NOTES.md` §1.9: The default Cut & Glue style glues pieces flat (U040); heavy drop shadows would read as 2.5D.
- Check: Harness: flat-glued, hinged and lifted pieces under a 42° key; shadow widths in these ranges.
- Evidence: render-contact design (design notes, not in repo), gates G2/G15; build order rc S1 (W3) / rc S2c (W6). Missing: Not built; no harness for glued/hinged/lifted shadow widths yet.

**RND-069 · Foam-raised pieces cast offset shadows** — *Partly met* (owner: build order) · deduced

- Foam-raised pieces (1-3 mm pads) cast an offset shadow of about gap × tan(light angle from vertical) (1-3 mm at 45°, 3-10 mm at grazing) with a penumbra of 0.05-1.1 mm set by the light's source size, and show no ridge.
- Source: Deduced from `references/22-layer-contact-glue-soak/NOTES.md` §1 (foam row); `RENDER_REALISM.md` §4 scale table (penumbra foam 3 mm): Foam pads are one of the glues listed in the architecture; numbers from real photos and geometry.
- Check: Harness: 3 mm foam under candle vs lamp; offset and penumbra in range.
- Evidence: `app/src/engine/Engine.ts:43` @HEAD e5443d1 (foam pads raise elevation). Missing: Penumbra from the light's source size (R-02, W3 rc S1 / W6 render-realism-b).

**RND-070 · Seeded micro-tilt per piece** — *Planned* (owner: build order) · deduced

- Each glued flat piece gets a seeded micro-tilt on its shading normal (δ = min(|N(0, 1°)|, 3°), uniform azimuth, seeded by piece id), giving 1-6 % tone spread between adjacent same-paper pieces under a 42° key; shadows are unchanged.
- Source: Deduced from `RENDER_REALISM.md` §1 item 3, §5 R-11, §6 RG17; insights_render R-11 (research notes, not in repo); build order D15: R-11 W3 (design notes, not in repo): Real glued pieces are never perfectly coplanar; glossy glints need tilt.
- Check: RG17: 1-6 % coplanar tone spread on 16/stack ground truth (26 % is an upper bound).
- Evidence: build order W3 rc S1 R-11 micro-tilt (`piece.ts` u_tilt + CPU, RG17); no u_tilt in `app/src` today. Missing: Not built.
- Note: How much of the photo's spread is tilt vs curl is open (RENDER_REALISM Q8).

**RND-071 · Glints from micro-tilted facets** — *Planned* (owner: build order) · deduced

- Specular glints on paper come from micro-tilt of the sheet, not a flat mirror.
- Source: Deduced from U024 (18 Dec); build-order decision 10; build order: build_plan D15 R-11; work log 7 §5 (mechresearch top 10, item 8): Research insight: glints need micro-tilt.
- Check: Gates RG17, RG6.
- Evidence: build order W3 rc S1 R-11 (RG17, RG6). Missing: Not built.

**RND-072 · Glossy pieces can catch lamp glints** — *Planned* (owner: build order) · deduced

- Glossy pieces can show lamp glints: in the Kitchen preset with the lamp azimuth along a card diagonal, a glossy-photo piece at the corner toward the lamp shows ≥0.1 % clipped pixels, and in other presets zenith reflections modulate glossy pieces by ≥10 % luminance.
- Source: Deduced from `RENDER_REALISM.md` §1 item 3, §6 RG6; insights_render R-11, R-14 (research notes, not in repo): Missing glints are mostly geometry: the camera sits 305 mm above a 5×7 card so lamps mirror off the card.
- Check: RG6 against 16/postcard-photo-print glossy ground truth.
- Evidence: build order W3 rc S1 R-11; W5 render-realism-a R-14 room zenith (RG6, RG7). Missing: Not built.
- Note: An oblique camera (R-23) is deferred.

**RND-073 · Highlights do not shimmer** — *Planned* (owner: build order) · deduced

- Highlights do not shimmer: frame-to-frame highlight flicker on a moving glossy bevel stays ≤2 % luma (geometric specular anti-aliasing).
- Source: Deduced from `RENDER_REALISM.md` §3.10, §5 R-12, §6 RG19; insights_render R-12 (research notes, not in repo): Needed once pieces move (curls, animations, micro-tilt).
- Check: RG19 on an animation capture.
- Evidence: build order W5 render-realism-a R-12 specular AA in `rig.ts` (RG19); no specular AA in the rig today. Missing: Not built.

**RND-074 · Sub-pixel detail averages, never aliases** — *Partly met* (owner: build order) · deduced

- Anything under about 2 px survives as integrated brightness (coverage) or lobe width (roughness), never as aliasing: textures and noise with a period under about 2 px fade to their mean, while anything above 2 px is geometrically right, including in the viewport at 0.3×.
- Source: Deduced from `RENDER_REALISM.md` §4 rule of thumb; `RENDERING.md` §1 (AA rule), §4.5; `docs/ARCHITECTURE.md` (Units): Halftone cells, fibres and cut walls are near or below a pixel at fit zoom (53-127 µm/px).
- Check: Moiré/alias check of halftone and fibres at viewport 0.3× and fit zoom; no beat patterns.
- Evidence: `app/src/render/shaders/paper.ts:291-301, :330, :431` (sub-pixel fades); `app/src/render/resources.ts:33-82` (mipmapped bakes); `app/src/render/shaders/piece.ts:263` (fwidth AA). Missing: No aliasing/moire gate; the moire sweep is W1 capture-B.

**RND-075 · Shading in linear light** — *Partly met* (owner: build order: W5/W6 render-realism) · deduced

- Shading runs in linear light (sRGB textures decoded by hardware, RGBA16F accumulation) and encodes to sRGB only in the finish pass.
- Source: Deduced from `RENDERING.md` §1 (linear-light pipeline), §8.3: Physically based light mixing (multiple lights, Kelvin) requires linear light.
- Check: Code review of the render pipeline; gates measured in linear light.
- Evidence: `app/src/render/shaders/piece.ts:225-258` (toLin before shading), :648 (toSrgb); `app/src/render/Renderer.ts:13` (accumulation is sRGB-encoded premultiplied RGBA16F). Missing: Compositing and accumulation happen on sRGB-encoded values, not linear light.
- Note: Possibly wrongly stated: shading is linear but blending is not; decide whether the rule covers compositing.

**RND-076 · Environment map or skybox** — *Met* · user

- The render environment includes an environment map or skybox.
- Source: U004, 17 Dec. The user wrote 'a skybox or whatever it's called': an environment for reflections and ambient light.
- Check: Choosing a different environment changes ambient light and reflections on glossy paper.
- Evidence: `app/src/render/environment.ts:1-16` (256 px hemi-octahedral map, 9 mips, SH9); `app/src/render/__tests__/environment.test.ts:76, :105`; harness scene 'env-rooms' `app/src/harness/scenes/environment.ts:240`.

**RND-077 · Procedural rooms, no HDRI downloads** — *Met* · deduced

- The environment offers 8 procedural rooms plus plain, baked to a 256² hemi-octahedral map with SH9 lighting; no HDRI files are downloaded (an optional later phase needs the user's permission).
- Source: Deduced from paper design plan §3; paper design hdri recommendation; work log 4 §5; work log 5 §3; work log 3 standing constraints; work log 4 §7: Serves U004 (skybox environment) within the offline/local and download-permission rules.
- Check: Environment bake test; no network fetch for environments.
- Evidence: `app/src/model/sceneData.ts:96-104` (8 procedural rooms + plain); `app/src/render/environment.ts:25` ENV_RES = 256, no fetch of image files.
- Note: Standing rule.

**RND-078 · One reflection source; matte stays stable** — *Partly met* (owner: build order: W5/W6 render-realism) · deduced

- Reflections come from one environment source, and matte papers change by ≤ ΔE 1.5 when the room changes.
- Source: Deduced from paper design review checklist: Serves U004 without washing out matte cards.
- Check: ΔE between rooms on matte swatches.
- Evidence: `app/src/render/environment.ts:8-9` (one reflection source), :13 (lum(E(up)) = 1); `app/src/render/__tests__/environment.test.ts:141` 'the floor adds nothing to E(up); ambient is normalised and capped'. Missing: No test that matte paper stays within a colour difference across rooms.

**RND-079 · Presets incl. a warm Christmas look** — *Met* · user

- The render environment offers preset choices, including a warmer Christmas look.
- Source: U004, 17 Dec. 'For Christmas we want a bit warmer colors'.
- Check: A preset list exists and includes a warm Christmas preset.
- Evidence: `app/src/model/sceneData.ts:80` ('Christmas warm' chip), :152-193 (presets, Christmas evening :153); `app/src/render/__tests__/light.test.ts:139` 'has the 8 presets'.

**RND-080 · Eight scene presets** — *Met* · deduced

- Eight scene presets: Christmas evening, Cosy fireside, Candlelight, Daylight window, Snowy day, Kitchen table, Studio and Scanner lamp.
- Source: Deduced from work log 5 §3: U004: 'Let's add some choices'.
- Check: Render tab Presets shows the eight, with thumbnails.
- Evidence: `app/src/render/__tests__/light.test.ts:139` 'has the 8 presets'; `app/src/model/sceneData.ts:152-193`.

**RND-081 · Presets change lights, room, mood only** — *Met* · deduced

- Scene presets change lights, room and mood only (not paper, camera or card content).
- Source: Deduced from work log 4 §7 (design decisions); work log 5 §7: Design decision: presets must not undo the user's other choices.
- Check: Apply a preset: paper and capture settings unchanged.
- Evidence: `app/src/ui/panels/__tests__/sceneOps.test.ts:105` 'presets change lights, room and mood only: never the camera, the table or the paper look'.

**RND-082 · Christmas styles default to warm mood** — *Met* · deduced

- Christmas styles default to the 'Christmas warm' mood at +0.5, which makes white paper about b\* +10 (measured 9.6).
- Source: Deduced from work log 4 §5, §7; work log 5 §3: U004: warmer colours for Christmas.
- Check: Measure b\* of white paper in a Christmas style render.
- Evidence: `app/src/model/__tests__/sceneContract.test.ts:67` 'Christmas styles start at the "Christmas warm" chip'; `app/src/model/sceneData.ts:210-220` (STYLE_SCENES).

**RND-083 · Christmas warm grade limits** — *Met* · deduced

- The Christmas warm grade gives b\* ≈ +9 at 0.5, never above +19, and never turns orange.
- Source: Deduced from paper design plan §2 grade; paper design open questions (default warmth): Serves U004 ('Christmas warm').
- Check: Grade gate on a white swatch.
- Evidence: `app/src/render/__tests__/environment.test.ts:165-188` (grade gives calibrated b\* of white paper: 9.6 at 0.5, 19 at 1, hue > 78 degrees, never orange).
- Note: Default warmth was left as a user question.

**RND-084 · Christmas evening lighting numbers** — *Partly met* (owner: build order: W5 render-realism-a (with RND-060); the lead restates the ambient and lamp numbers first) · deduced

- The Christmas warm evening look has a 2700 K lamp with 2-5 % ambient, a near-black background (luma under 50) and residual paper R/B of 1.15-1.5 with camera white balance at about 3200-3500 K.
- Source: Deduced from U004 (17 Dec); `references/16-paper-on-tables-lighting/NOTES.md` §2 item 2, §3 'Evening lamp (Christmas warm)': U004: warmer colours for Christmas; calibrated on real evening-lamp photos.
- Check: Measure paper R/B and background luma under the Christmas evening preset.
- Evidence: The Christmas evening preset is at model/sceneData.ts:153-157: main lamp 2800 K, ambient 0.32, unevenness 0.6, grade 0.5 (the Christmas warm chip, calibrated to b* 9.6 on white paper at 0.5, environment.test.ts:165-188), and auto white balance is on (sceneData.ts:196-203). Diorama and Victorian use it with ambient 0.35 and 0.4 (STYLE_SCENES :213, :218). Commit 0f93b40 did not change this preset: it only added the Cut & Glue scene rows and finish tweaks to sceneData.ts. Missing: ambient is 0.32 against the stated 2-5 %, the lamp is 2800 K not 2700, and nobody measured paper R/B or background luma under the preset (no test or script does). The render-defaults job was asked to decide and record the ambient value and recorded nothing.
- Note: Checked 18 Dec: No build-order owner exists (build plan 3.2 lists it as closed by the finished render-defaults job). The nearest fit is W5 render-realism-a, which edits this preset for RND-060. The requirement numbers need an owner decision first: 2-5 % ambient conflicts with the 'subtle, not uniform' lighting rule, and auto white balance makes a fixed 3200-3500 K camera setting moot.

**RND-085 · Table surfaces** — *Met* · deduced

- Table surfaces: none, wood, cutting mat, linen, kraft desk and felt.
- Source: Deduced from work log 1 §3; work log 3 §3: Lets the card lie on a realistic surface.
- Check: Surface chooser lists the six.
- Evidence: `app/src/model/types.ts:270` SurfaceKind (none, wood, cutting-mat, linen, kraft-desk, felt).

**RND-086 · Render environment tab** — *Met* · user

- There is a tab for setting the render environment.
- Source: U004, 17 Dec.
- Check: The UI has a Render environment tab.
- Evidence: `app/src/ui/panels/RightPanel.tsx:122` (Render tab); `app/src/ui/panels/scene/ScenePanel.tsx` @HEAD e5443d1 :605 ('Render environment' heading); commit c535f82.
- Note: Scope widened by U006.

**RND-087 · All environment settings in that tab** — *Met* · user

- The Render environment tab holds all environment-related settings: lights, environment or skybox, table, mood presets and capture modes.
- Source: U004, 17 Dec; U006, 17 Dec (also: standing-rules note render-environment-scope). 'the render environment tab should be for adjusting all the related environment stuff'.
- Check: Every lighting, environment, table and capture control is in that tab, not in the Style panel.
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx` @HEAD e5443d1 :616-621 (sections); `app/src/ui/panels/StylePanel.tsx:153-158` (pointer to the Render tab).
- Note: Refines U004's tab.

**RND-088 · Tab labelled Render** — *Met* · deduced

- The Render tab is labelled 'Render' with the heading 'Render environment'.
- Source: Deduced from work log 4 §7 (design decisions); work log 5 §3: A short tab label that fits; the heading matches the user's wording (U004, U006).
- Check: Screenshot of the right panel tabs.
- Evidence: `app/src/ui/panels/RightPanel.tsx:122` label 'Render'.
- Note: Replaces: RND-089 (Render tab named Scene).

**RND-090 · Render tab sections** — *Met* · deduced

- The render settings tab has sections Presets (8), Lights (light pad, Kelvin slider, evenness), Room, Mood (grade chips, white balance, exposure), Camera and Paper (Paper texture 0-2, Handling marks 0-1).
- Source: Deduced from paper design brief_ui; paper design plan §4; work log 5 §3: Serves U004 and U006 ('a tab for the environment').
- Check: UI screenshot lists every section.
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx` @HEAD e5443d1 :2-5, :616-621.
- Note: The design called it 'Scene'; it is now the Render tab. The capture design places capture modes in Camera.

**RND-091 · Camera settings grouped apart from room** — *Partly met* (owner: build order) · deduced

- In the scene panel, camera (photographer) settings are grouped separately from room settings.
- Source: Deduced from U006 (17 Dec); build order: build_plan D14 A-3: The render environment tab holds both; grouping makes it readable.
- Check: ScenePanel screenshot shows separate camera and room groups.
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx` @HEAD e5443d1 :439 (Photographer toggle sits in Room). Missing: Split of photographer and camera rows (capture-B A-3, W1).

**RND-092 · Render tab undo steps** — *Met* · deduced

- In the render tab a preset is one undo step, a light-pad drag is one step, and slider changes coalesce within 1.2 s.
- Source: Deduced from paper design brief_ui: Serves U004 with U015 (clean history).
- Check: History panel after each action.
- Evidence: `app/src/ui/panels/__tests__/sceneOps.test.ts:43-67` (preset one step, light pad drag one step, slider coalesce); `app/src/state/store.ts:155` @HEAD e5443d1 (1200 ms coalesce).

**RND-093 · Render settings follow style per section** — *Met* · deduced

- Render settings follow the card style section by section unless the user changed that section, and scanner mode disables Lights and Room with a banner.
- Source: Deduced from paper design brief_ui: Serves U001 (style swap) and U006.
- Check: Style switch keeps edited sections; scan mode banner.
- Evidence: `app/src/ui/panels/__tests__/sceneOps.test.ts:136-166, :343`.

**RND-094 · Film capture with heavy grain** — *Met* · user

- A capture mode simulates film with heavy grain.
- Source: U006, 17 Dec. The user wrote 'carpeting the image': capturing the image.
- Check: Picking the film capture mode shows visible film grain and film colour.
- Evidence: `app/src/render/capture/caps.ts:16-20` (film colour, tungsten, bw, highspeed, disposable, instant); `app/src/render/__tests__/captureChain.test.ts:227` 'Lots of grain: k = ... = 138 at 1920'; commit bbc5286.

**RND-095 · VHS capture** — *Planned* (owner: build order) · user

- A capture mode simulates VHS video.
- Source: U006, 17 Dec.
- Check: Picking VHS shows tape artefacts (chroma bleed, noise, tracking).
- Evidence: build order W1 capture-B (VHS); capture pipeline design (design notes, not in repo); `app/src/ui/panels/scene/captureUi.ts:48` (label already in data). Missing: Not built.
- Note: Soft looks must use the crisper end of their range (U039).

**RND-096 · CRT capture** — *Planned* (owner: build order) · user

- A capture mode simulates a CRT screen.
- Source: U006, 17 Dec (also: work log 3 §1; work log 4 §7). The user wrote 'vet': read as CRT (keys one off).
- Check: Picking CRT shows scanlines or phosphor mask and screen curvature or glow.
- Evidence: build order W1 capture-B (CRT); capture pipeline design (design notes, not in repo). Missing: Not built.
- Note: Phase B pending.

**RND-097 · Digital camera capture** — *Met* · user

- A capture mode simulates a digital camera photo.
- Source: U006, 17 Dec.
- Check: Picking digital camera gives a clean photo with sensor noise and lens character.
- Evidence: `app/src/render/capture/caps.ts:16-20` (camera dslr, compact); `app/src/render/__tests__/captureIdle.test.ts:43-44` (digicam noise).

**RND-098 · Phone camera capture** — *Met* · user

- A capture mode simulates a phone camera photo.
- Source: U006, 17 Dec.
- Check: Picking phone camera shows phone processing (sharpening, HDR tone, small-sensor noise).
- Evidence: `app/src/render/capture/caps.ts:16-20` (phone).

**RND-099 · Flatbed scanner capture** — *Met* · user

- A capture mode simulates a flatbed scanner.
- Source: U006, 17 Dec.
- Check: Picking scanner gives flat even light from one side, with the scanner's shadow and depth falloff.
- Evidence: `app/src/render/capture/caps.ts:16-20` (scanner colour, photocopy); `app/src/model/capture.ts` @HEAD e5443d1 :155-156 (scannerBlur).

**RND-100 · 90s computer art look** — *Planned* (owner: build order) · user

- Render modes include a 90s computer art look.
- Source: U008, 17 Dec.
- Check: Picking it gives a low-colour, dithered or pixelated early-computer look.
- Evidence: build order W4 capture C (retro); capture pipeline design (design notes, not in repo). Missing: Not built.

**RND-101 · Digital render look** — *Planned* (owner: build order) · user

- Render modes include a digital (CG) render look.
- Source: U008, 17 Dec.
- Check: Picking it gives a clean computer-rendered look of the paper scene.
- Evidence: build order W4 capture C (render). Missing: Not built.

**RND-102 · More capture looks of our choosing** — *Met* · user

- Render modes include further looks of the developer's choosing.
- Source: U008, 17 Dec. 'and whatever else you can think of' (e.g. print/copier, vintage photo processes, pixel art).
- Check: The capture list has more modes than those the user named.
- Evidence: `app/src/render/capture/caps.ts:16-20` (extra looks beyond the user's list: photocopy, compact, tungsten, bw, highspeed, disposable, instant).

**RND-103 · Capture stage replaces the finish pass** — *Met* · deduced

- The capture stage replaces the old finish pass (FINISH_FS retired).
- Source: Deduced from work log 5 §2, §7; work log 8 §2: Capture modes (U006, U008) need their own optical chain.
- Check: FINISH_FS no longer used; capture programs in render/capture.
- Evidence: `app/src/render/Renderer.ts:211` (FINISH_FS retired); `app/src/render/capture/toneLut.ts:9`; `app/src/render/__tests__/captureChain.test.ts:28` 'reproduces the FINISH_FS curves ...'; commit bbc5286.
- Note: Phase A committed (bbc5286).

**RND-104 · Three capture groups** — *Partly met* (owner: build order) · deduced

- Capture modes come in three groups: Cameras (camera, phone, film, old photo), Screens and tape (VHS, CRT, 90s computer art) and Copies and renders (scanner, render, clean).
- Source: Deduced from work log 5 §3 (capturefinal): Organises U006 and U008 plus extras.
- Check: Camera section shows the three groups.
- Evidence: `app/src/ui/panels/scene/captureUi.ts:56-60` (Cameras / Screens and tape / Copies and renders), :86-88 (empty groups hidden). Missing: The 'Screens and tape' group stays hidden until W1 capture-B; renders until W4 capture C.

**RND-105 · Capture gallery and sub-types** — *Partly met* (owner: build order) · deduced

- Capture modes live in the Render tab's Camera section as a gallery under headings Digital camera (Modern, 2000s digicam), Phone, Film (Colour, Tungsten, Black and white, Lots of grain, Flash snapshot, Instant, Toy), Old photo (Sepia, Cyanotype, Tintype), VHS, CRT (TV, Flat tube, Monitor), 90s computer art (256 colours, 16 colours, Paint program, 1-bit, Pixel art), Clean, Scanner (Colour scan, Photocopy black-and-white and colour) and Digital render (Studio, Clay, Early 3D).
- Source: Deduced from capture design §1-§2; work log 4 §7; work log 5 §3: Serves U006 (film, VHS, CRT, digital, phone, scanner) and U008 (90s computer art, digital render).
- Check: Gallery lists every mode; each renders.
- Evidence: `app/src/ui/panels/scene/captureUi.ts:43-54` (MODE_META); `app/src/ui/panels/scene/CaptureGallery.tsx`. Missing: Sub-types of VHS, CRT and the capture C modes (W1, W4).
- Note: 'vet' in U006 is read as CRT. Phase C pending. Replaces: The earlier capture draft (capturedesign, verdict REVISE).

**RND-106 · Photocopy is a scanner type** — *Met* · deduced

- Scanner offers Colour scan and Photocopy; photocopy is a scanner type and adds copier marks.
- Source: Deduced from work log 4 §7; work log 5 §3, §7: Design decision for U006 'scanner'.
- Check: Scanner tile shows both; photocopy shows marks.
- Evidence: `app/src/render/capture/caps.ts:16-20` (scanner photocopy); `app/src/model/captureStyles.ts` @HEAD e5443d1 :35.

**RND-107 · Capture modes that are never cut** — *Planned* (owner: build order) · deduced

- Digital render Studio and Clay, and 90s computer art 256 colours, 16 colours and 1-bit, are never cut from the capture work.
- Source: Deduced from capture design musts: Serves U008 directly.
- Check: These modes ship in phase A.
- Evidence: build order W4 capture C (C1-C9); `app/src/ui/panels/__tests__/captureUi.test.ts:177` 'phase A: no screen modes, no toy camera, no framing chips'. Missing: Not built.
- Note: Acceptance wrongly says these ship in phase A; they are phase C (W4).

**RND-108 · Capture UI kept small** — *Met* · deduced

- Each capture mode shows at most 4 primary controls plus one type row and one framing row (at most 8 rows visible), the gallery collapses to 96×64 thumbnails, and unfinished modes are hidden.
- Source: Deduced from capture design §3 UI: Serves U006 with a simple default UI.
- Check: UI screenshots per mode.
- Evidence: `app/src/ui/panels/__tests__/captureUi.test.ts:77` control budget, :84 '<= 8 visible rows'.

**RND-109 · Gallery thumbnail for every mode** — *Partly met* (owner: build order) · deduced

- Every capture mode has a gallery thumbnail (VHS, CRT, retro, digital render, antique included).
- Source: Deduced from U006 (17 Dec); U008 (17 Dec); build order: build_plan D14 A-7: The capture gallery picks modes by thumbnail.
- Check: `scripts/capture-thumbs.mjs` sheet shows a thumbnail per mode.
- Evidence: `app/public/capture-thumbs/` (clean, phone, film, camera, scanner only); `app/src/ui/panels/scene/captureUi.ts:72-83` (THUMB_FILES); `app/scripts/capture-thumbs.mjs`. Missing: vhs and crt thumbnails (W1 capture-B A-7); retro, render, antique (W4 capture C).

**RND-110 · Per-style default captures** — *Met* · deduced

- Each style starts new cards with a fitting capture: Kindergarten phone, Zine colour photocopy, Scrapbook colour film, Rustic tungsten film, Victorian fine film, Diorama and Matisse modern camera, Silhouette and Tissue colour scan, Cartoon clean.
- Source: Deduced from capture design §8 per-style defaults; work log 5 §3, §7: Serves U001 (styles) and U039 (usable defaults).
- Check: New card per style opens with its capture mode.
- Evidence: `app/src/model/captureStyles.ts` @HEAD e5443d1 :31-42 (STYLE_CAPTURE); `app/src/model/__tests__/capture.test.ts:444` 'a new card of every style carries its STYLE_CAPTURE'.
- Note: Defaults must still pass U039 (at most a very subtle blur). Check against the no-blur defaults rule (U039). The Zine default changed to a colour scan in RND-033. Wrongly stated now: it still lists zine as colour photocopy, which RND-033 changes; the table is being edited by the render-defaults job.

**RND-112 · 90s art defaults to flat light** — *Planned* (owner: build order) · deduced

- 90s computer art defaults to flat light.
- Source: Deduced from work log 5 §3, §7: Design default for the retro look.
- Check: Select the mode: lighting is flat.
- Evidence: `app/src/model/capture.ts` @HEAD e5443d1 :86 (retro light 'flat' already in the model); build order W4 capture C. Missing: The 90s art mode itself is not built.
- Note: Phase C pending.

**RND-113 · Capture framing options** — *Partly met* (owner: build order) · deduced

- Framing defaults to the card shape; VHS, CRT and 90s computer art offer a whole 4:3 frame, Instant offers its formats with an off-white border (#F6F5F3), and the export dialog shows the actual output size (for example 2056×3276 for a 5×7 instant).
- Source: Deduced from capture design §6 framing; work log 4 §7 (capture design decisions): Serves U006.
- Check: Export size matches the dialog.
- Evidence: `app/src/ui/panels/scene/captureLayout.ts:62` (instant border #F6F5F3); `app/src/render/__tests__/captureChain.test.ts:293`; `app/src/model/__tests__/capture.test.ts:117` 'layout [L2][L4]: framing, instant border, native grids, OSD'. Missing: Whole-frame (4:3) framing ships in W1 capture-B.
- Note: Phase B pending.

**RND-114 · VHS tile label** — *Partly met* (owner: build order) · deduced

- The VHS tile is labelled 'VHS tape'.
- Source: Deduced from work log 5 §3, §7: Design open-question default.
- Check: Capture gallery label.
- Evidence: `app/src/ui/panels/scene/captureUi.ts:48` ('VHS tape' label). Missing: The tile is hidden until VHS ships (W1 capture-B).

**RND-115 · Editable date stamps** — *Partly met* (owner: build order) · deduced

- VHS and flash-snapshot modes show date stamps ('DEC 24 1994', ''98 12 24') that can be edited and turned off, are never cropped, and accept only valid dates from 1900 to 2099.
- Source: Deduced from capture design §5 stamps; work log 4 §7; work log 5 §7: Serves U006 (VHS, film).
- Check: Stamp tests including stampTextHeight and invalid dates.
- Evidence: `app/src/model/capture.ts` @HEAD e5443d1 :51-52, :362-369 (stamps, 1900-2099 check); `app/src/ui/panels/scene/CaptureControls.tsx:104-160` (StampRow); `app/src/model/__tests__/capture.test.ts:76` 'stamps [L6]'; `app/src/render/__tests__/captureChain.test.ts:265` 'Flash snapshot: date stamp'. Missing: VHS stamp on screen (W1 capture-B).

**RND-116 · VHS real video grid and OSD** — *Partly met* (owner: build order) · deduced

- VHS capture renders at a real video grid (NTSC 343×480, PAL 411×576; Whole frame 640×480 / 768×576) with a date/time OSD in 12-hour form (12:00 → '12:00 PM', 00:05 → '12:05 AM'); the VHS card-shape view with the date OSD is never cut.
- Source: Deduced from U006 (17 Dec); build order: wave-1 capture-B brief gates, cut order: Concrete VHS look decided in the capture design.
- Check: `capturePlan.test.ts` and `capture.test.ts`.
- Evidence: `app/src/model/__tests__/capture.test.ts:117` (VHS native grid [343, 480], OSD in the model); `app/src/render/__tests__/capturePlan.test.ts:52` (native grids). Missing: VHS rendering (W1 capture-B).

**RND-117 · One white-balance control** — *Met* · deduced

- White balance has one control in Mood: Keep my mood (default), Like the real device, or Set by hand; the Camera section only shows a hint when it is not on mood, 'Like the real device' disables Warmth with 'The device decides the colour', and Clean disables the device option.
- Source: Deduced from capture design §4 white balance; work log 4 §7; work log 5 §7: Serves U004/U006: capture modes must not fight the chosen mood.
- Check: UI tests for each WB choice.
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx` @HEAD e5443d1 :453-456 (WB_OPTIONS), :500; `app/src/model/__tests__/capture.test.ts:137` 'white balance [L3]: one control, device opt-in'; `app/src/ui/panels/__tests__/sceneOps.test.ts:329`.

**RND-118 · Phone white-balance reference** — *Planned* (owner: build order) · deduced

- The phone camera's white-balance reference is about 4600 K.
- Source: Deduced from U006 (17 Dec); build order: build_plan D14 A-10: Calibrates the phone capture look.
- Check: DEVICE_WB phone refK ≈ 4600 in `model/capture.ts`.
- Evidence: `app/src/model/capture.ts` @HEAD e5443d1 :787 (phone refK null today); build order W1 capture-B A-10 (phone refK about 4600). Missing: Not built.

**RND-119 · Film grain strength without tiling** — *Partly met* (owner: build order: W1 capture-B (grain.ts); the lead restates the 7/255 bar first (RND-031 tension)) · deduced

- Film grain is in film coordinates without visible tile repeats: 'Lots of grain' uses k 100-140 at 1920 px, and the fit-zoom viewport shows grain SD ≥ 7/255 by default and ≥ 12/255 at grain 1.
- Source: Deduced from capture design §5 grain: Serves U006 (film looks) visibly but without blur.
- Check: Grain SD measurement at fit zoom.
- Evidence: The grain texture tiles and the strength constant is in range: grain.test.ts:42 'tiles seamlessly: texel GRAIN_N wraps to texel 0' (and :24 zero mean, unit sd within 4 %); captureChain.test.ts:227 'Lots of grain: k = 55 x grainScale(0.7) x 1.3 (push 1) = 111 at 1920', asserted between 100 and 140, with grain kept in frame coordinates (:239-241). Missing: nothing measures grain SD at fit zoom (7/255 by default, 12/255 at grain 1). The blur gate records texture only as a ratio to Clean (lowest gated value 0.917, Cut & Glue at skill 1), not as grain SD. The render-defaults job lowered default grain (DEFAULT_CAPTURE film grain 0.45; Cut & Glue defaults to a camera look with noise 0.15, so it has no film grain) without recording a new floor.
- Note: Checked 18 Dec: No build-order owner (build plan 3.2: closed by the finished render-defaults job, which did not add the measurement). The natural home is W1 capture-B (grain.ts, uniforms.ts). The 'by default 7/255' bar probably conflicts with the decision that defaults stay crisp with at most very subtle grain; the owner should restate it before a gate is written. Tension with RND-031 noted.

**RND-120 · Realistic camera noise model** — *Planned* (owner: build order) · deduced

- Capture noise follows a raw Poisson-Gaussian model through the white-balance gains: its SD falls from shadows to highlights (mid-grey 7.6-8.0/255 at Noise 1), blue is noisiest under tungsten, and chroma grain partly correlates with luma.
- Source: Deduced from U006 (17 Dec); `RENDER_REALISM.md` §2 (noise), §3.12, §5 R-20, §6 RG21; insights_render R-20 (research notes, not in repo); build order D15: R-20 to capture-B W1 (design notes, not in repo); build order: build_plan D15 R-20; build order: wave-1 capture-B brief amendment 3: U006 digital and phone camera capture modes; Foi 2008, Brooks 2019.
- Check: RG21: SD curve monotonically falling; B−G SD > R−G SD under tungsten.
- Evidence: build order W1 capture-B R-20 (camera noise shape, RG21). Missing: Not built.
- Note: Replaces: `RENDERING.md` §8.2 'grain peaking in the midtones'.

**RND-121 · Early digicam JPEG artefacts** — *Met* · deduced

- The early digital camera look shows native-raster and JPEG (DCT) block artefacts.
- Source: Deduced from work log 5 §7 (phase A render-A7-A10): Signature of 2000s digicams.
- Check: Zoomed render shows 8×8 block artefacts.
- Evidence: `app/src/render/__tests__/captureIdle.test.ts:130` (JPEG / IJG tables), :139 (MCU bands).

**RND-122 · Capture dust visible on dark paper** — *Partly met* (owner: build order) · deduced

- Capture dust is luminance-relative so it stays visible on dark paper.
- Source: Deduced from build order: build_plan D14 A-9: Phase-A defect: dust vanished on dark cards.
- Check: Render a dark card with dust: specks visible.
- Evidence: `app/src/render/__tests__/captureIdle.test.ts:65` 'dust on a colour scan is pale (... shows on dark paper, UI-M3)'. Missing: Luminance-relative dust tone (capture-B A-9, W1).

**RND-123 · No geometric distortion** — *Met* · deduced

- Optical capture modes add no geometric distortion to the card.
- Source: Deduced from capture design §7: Serves U006 while keeping the card intact.
- Check: Edge positions unchanged between Clean and optical modes.
- Evidence: `app/src/render/capture/` has no geometric distortion stage (no 'distort' in render/capture).
- Note: Met by absence; no test guards it.

**RND-124 · An unready capture shows the last frame** — *Met* · deduced

- Choosing a capture mode that is not ready shows the last frame with 'Preparing…', never a blank view; grain is baked by the first frame, idle programs compile only when needed, and the app falls back to 8-bit buffers when float targets are missing.
- Source: Deduced from capture design §7 readiness: Serves U006 and U032 (live preview).
- Check: Mode switch test on a cold start.
- Evidence: `app/src/render/Renderer.ts:239, :568` (lastResult), :250-251 (settlePending draft); `app/src/ui/panels/scene/CaptureGallery.tsx:322` ('Preparing...').
- Note: The gallery tile shows 'Preparing'; the viewport draws a draft frame.

**RND-125 · Scanner lamp setup** — *Planned* (owner: build order) · deduced

- The scanner preset uses a one-sided lamp at about 45° perpendicular to the scan axis (softness about 0.25) with ambient about 0.25 and a dark lid, so watercolour paper relief contrast (hp5) is ≥3.5.
- Source: Deduced from U006 (17 Dec); `RENDER_REALISM.md` §1 item 10, §5 R-06, §6 RG10; insights_render R-06 (research notes, not in repo): U006 scanner capture mode; today scanner relief is 20× too low (hp5 0.27-0.31 vs scan 6.7).
- Check: RG10 on the 14/watercolour directional-tooth scan.
- Evidence: build order W5 render-realism-a R-06 scanner preset (`sceneData.ts`, RG10); `app/src/ui/panels/scene/ScenePanel.tsx` @HEAD e5443d1 :93-108 (scanner lamp note today). Missing: Not built.
- Note: Scanner geometry has no verified source (RENDER_REALISM Q5): calibrate on the scan only.

**RND-126 · Clay capture shows shape only** — *Planned* (owner: build order) · deduced

- The Clay capture shows shape only: no wet glue optics and the dry see-through rule, while drape and cockle geometry stay.
- Source: Deduced from contact design §4.4 Clay (F16); contact design open questions O26; build order: build_plan D13 (contact O26): Keeps U008's Digital render Clay readable while U014's geometry still shows.
- Check: Clay render of a wet PVA card: no wet darkening; ridges and cockle visible.
- Evidence: `app/src/model/capture.ts` @HEAD e5443d1 \~:906 (clay is a scene override); `app/src/model/__tests__/capture.test.ts:169` '[RV5][RV9] ... clay is a scene override'; build order W4 capture C (O26 clay) / W5 glue-wet. Missing: Clay rendering not built.

**RND-127 · No tile seams in threshold looks** — *Partly met* (owner: build order) · deduced

- Threshold capture looks have no visible tile seams in tiled export: differences at seams are ≤ 1/255, or ≤ 0.1 % of seam pixels off by 1-5 levels with no row/column correlation; native modes are byte-identical tiled vs untiled.
- Source: Deduced from build order: build_plan D14 A-1; build order: wave-1 capture-B brief: Large exports are tiled; seams would ruin prints.
- Check: export=2&tile=1000 compared with untiled.
- Evidence: capture phase A hand-over (design notes, not in repo): native seams byte-identical; photocopy threshold seams within 2-5 LSB on <= 0.10 % of pixels; `app/src/render/__tests__/grain.test.ts:42` 'tiles seamlessly'; `app/src/render/__tests__/capturePlan.test.ts:19` (tile grid). Missing: No repo test for seams; threshold looks of capture C (W4) not checked.

**RND-128 · Capture export matches the viewport** — *Partly met* (owner: build order) · deduced

- Capture exports match the viewport: native rasters are byte-identical between viewport and export, and the final pass differs by mean ΔE ≤ 0.5 at a different scale.
- Source: Deduced from build order: wave-1 capture-B brief gate G8; capture design §7 viewport = export: What you see is what you export.
- Check: G8 test run twice.
- Evidence: capture phase A hand-over (design notes, not in repo): gate G8 native viewport = export, 0 px; `app/src/render/__tests__/capturePlan.test.ts:52`. Missing: Colour-difference gate in the repo (W1 capture-B).

**RND-129 · No moire; CRT mask visible** — *Planned* (owner: build order) · deduced

- Capture looks show no moiré from our own sampling at zoom 0.25, 0.5, 1, 2 and 4, and the CRT phosphor mask is visible at 100 % zoom and above on a 1× display.
- Source: Deduced from build order: wave-1 capture-B brief gates: Scanline/mask looks alias easily.
- Check: Zoom sweep screenshots.
- Evidence: build order W1 capture-B moire sweep. Missing: Not built (CRT itself is W1).

**RND-130 · Capture changes are undoable** — *Met* · deduced

- Capture changes are undoable: one step per drag, per mode chip and per white-balance choice.
- Source: Deduced from capture design §3 undo: Serves U015/U018 for capture.
- Check: History panel after each action.
- Evidence: `app/src/ui/panels/__tests__/sceneOps.test.ts:189` (setCapture one step), :290 (pickCaptureMode), :329 (setWhiteBalance one step).

### Superseded in RND

- **RND-009 · New cards default to diorama** (deduced) — superseded by RND-008. Was: New cards default to the diorama (2.5D) style. Source: work log 8 §3, §5. Note: Superseded by U040: the default is the basic Cut & Glue style. HEAD still behaves this way until the render-defaults job lands.
- **RND-089 · Render tab named Scene** (deduced) — superseded by RND-088. Was: The render settings tab was named 'Scene'. Source: paper design brief_ui. Note: Superseded: the tab is now the Render tab (render environment scope rule).
- **RND-111 · Zine defaults to colour photocopy** (deduced) — superseded by RND-033. Was: New Punk Zine cards default to colour photocopy capture. Source: work log 4 §7; work log 5 §7.

**RND-131 · Textures stay sharp and detailed at every zoom** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · user

- At every zoom, from the smallest to the largest, the card shows real surface detail: zooming in shows finer fibres, grain and print dots instead of magnified pixels, cut edges stay crisp, and zooming out does not shimmer, alias or go flat.
- Source: U059, 18 Dec. "can you make sure textures can handle all zoom levels? They look off when zoomed in a lot".
- Check: Headless sweep at zoom 0.03 to 8 (dpr 1 and 2): texture energy per screen pixel stays inside a band, a cut edge is at most about 1.5 screen pixels wide at zoom 8, no seams or popping while zooming, frame time and memory inside budget; the default view stays pixel-identical.
- Evidence: Reproduced on 18 Dec: above zoom 0.8 the frame is a bilinear magnification of a render capped at one render pixel per canvas pixel (`Engine.frame` scale = min(1, zoom x dpr x 1.25)); at zoom 8 the paper, the felt, the tape edge and the lettering are soft and blocky. Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet. The fix is the view-region render at scale = zoom x dpr (lane W2), the footprint-gated detail pass (N4, W3) and the piece detail tiles (W4).

**RND-132 · Textures are infinite-zoom textures** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · user

- Every texture (paper grain and fibres, felt and card tooth, print dots, tape cloth and film, glue, the mat and the table, cut-edge fringes) is a procedural, band-limited function of physical position in mm and of the pixel footprint, so zooming in never runs out of detail, nothing repeats visibly at any scale, and zooming out fades detail out smoothly while keeping the average colour. No texture is limited by a baked bitmap resolution.
- Source: U061, 18 Dec. "the textures should be one of those infinate zoom algorithams".
- Check: A per-texture table of the algorithm, its physical sizes in mm and its footprint fade; headless zoom sweep (RND-131); float precision checked at the largest zoom; identical output in the viewport, in tiles and in exports.
- Evidence: No evidence yet (the design job is running). Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet. The fix is the integer-hash noise core (N1), the freeze rule for the pixel-anchored lattices (W3), the analytic mat and table (N3, W1) and the detail pass.

**RND-133 · The cutting mat is a limited-size mat lying on a table** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · user

- The work surface is a cutting mat of limited physical size (large enough for the card with a margin; A4, A3 or A2 as the smallest) with rounded corners, a visible thickness and edge, printed grid lines, ruler numbers and angle lines, lying on a table with its own texture (for example wood or laminate) and a soft contact shadow, so that zooming out or panning shows the table. Offcuts can land on the mat and on the table.
- Source: U062, 18 Dec. "the cutting board background should be a limited size and be on a table so it's more realistic".
- Check: Headless: zoomed out far enough the whole mat and the table are visible in the six app looks; the mat edge, thickness and shadow read as real at zoom 4 and 8; the mat grows for large cards; Render view on and off both look right.
- Evidence: No evidence yet (the design job is running). Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet. The fix is a finite mat of a standard size (A3 450x300 mm for a 5x7 card, rungs A2, A1, A0) on an infinite table (N2, N3, W1).

**RND-134 · The mat and the table follow the light and the zoom rules** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The mat and the table use the same infinite-zoom textures (RND-132) and the same light rig as the card, so the shadows and highlights are consistent; their grid lines and ruler numbers keep their physical size in mm at every zoom.
- Source: Deduced from U061 and U062 (the infinite-zoom textures and the mat on a table).
- Check: Mat grid spacing measures 10 mm at zoom 1, 4 and 8; the card shadow falls on the mat with the project light.
- Evidence: No evidence yet (the design job is running). Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet. The fix is one light rig and one millimetre shadow model for the desk and the photographed table (N3, W1, W7).

**RND-135 · The visible region is rendered at device resolution above one device pixel per canvas pixel** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- Above zoom x dpr = 1 the card is rendered for the visible region (plus a pan margin) at scale = zoom x dpr exactly, with the export tile machinery, and shown 1:1; at or below 1 the whole-frame path is unchanged. The viewport at zoom Z and dpr d equals an export at scale Z x d, cropped.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Headless: view region vs renderToPixels crop at S = 2, 4, 8, 16, aligned and offset origins, dpr 1 and 2: max 2 LSB, 0 px over 2 LSB; edge width at zoom 8 <= 2 device px; no tile seams.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-136 · A footprint-gated fine-detail pass adds fibres, tooth, pores and edge fringe at high zoom** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- A new small program render-detail, drawn after each piece only when the pixel footprint is below 0.08 mm, adds analytic, band-limited paper detail (tooth octaves down to about 6 um, capsule fibres 12-40 um wide, pores and flecks, loose fibres at cut and torn edges) in physical mm, faded by footprint, mean preserving. It is skipped entirely at default views and at 300 dpi exports.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Draw count 0 at zoom <= 1.06; E_fine per CSS px between 0.6 and 1.7 of its zoom-1 value at zoom 2, 4, 8; side-by-side with the two real macro photos; compile <= 150 ms idle.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-137 · Pixel-anchored noise lattices are frozen at one canvas pixel** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The torn fibre fringe, ragged halftone edge, photocopy grit and burned-edge noise no longer scale with the render footprint below one canvas pixel: they use max(pixMm, 0.995 / pxPerMm), so zooming in does not re-arrange them and the viewport matches the export. Scale <= 1 renders are bit-identical.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Identity baseline hashes equal before and after; pattern cross-correlation >= 0.95 between zoom 2, 4, 8 and exports at 2x, 4x, 8x.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-138 · Default views and exports at 300 dpi or below are pixel-identical after the zoom work** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- For zoom x dpr <= 1 the frame texture and the card interior of the presented image, and every export at scale <= 1, do not change when the infinite-zoom lanes land. Only the desk and exports above scale 1 change, by design.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Identity script (demo plus three probe projects, ?ids=fixed, scales 0.25-1.0): 0 LSB; frame-edge AA of the present composite at most 1 LSB.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-139 · Supported zoom range and its limits** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The viewport supports zoom 0.03 (about 3 m view) to 8 at first release, 16 after the piece detail tiles, with 32 as the design ceiling (physical content ends near 3 um; float32 with mat-local and piece-local coordinates is exact enough to 32). Beyond 32 needs a per-octave origin split and is not planned.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Gate set re-run at each new MAX_ZOOM; lattice phase error <= 0.1 px at zoom 32 dpr 2.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-140 · Interaction keeps the picture sharp** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- Dragging a handle, a piece or a slider at zoom above 1 no longer drops the picture to half a canvas pixel resolution. The interacting scale is max(1, 0.5 x zoom x dpr) and is only used when the last frame took more than 12 ms; wheel zoom shows a stale region of at most 1.09x and settles to the exact render within 150 ms.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Headless: tree-edge crop interacting vs settled RMS <= 1.0 level at zoom 1-8; p95 frame <= 16 ms during zoom and pan.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-141 · The texture class table is published and tested** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- For every texture class (paper tooth, fibres, pores and flecks, coating, wear, crumple, print screens, cut-edge fringe, tape, glue, lettering, mat, table, capture grain) docs/ARCHITECTURE.md lists the algorithm, the physical sizes in mm, the footprint fade and the float strategy; new functions are integer-hash, non-periodic, band-limited with absolute octave wavelengths, area-preserving for thin features, and fade to their mean.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: The table exists; a structure test greps the new shader sources for u_noise, fract(sin and non-constant loops; the zoom sweep shows no energy peak at pitch = footprint.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-142 · Viewport sensor noise and grain follow the export** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- Camera, scanner and phone noise stays per output pixel with a constant sd law, so the viewport at zoom Z (dpr d) matches an export at k = Z x d; film and phone grain and photocopy toner are evaluated analytically when the baked grain would be magnified; the date stamp is analytic. Native raster looks stay magnified photos by design.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Noise sd within 10 % and lag-1 autocorrelation within 0.1 between viewport and export crops; native looks pixel-identical.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-143 · The work surface is a finite mat of a standard size on an infinite table** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The mat size is chosen from A4 (small cards only), A3 450x300 mm (default for 5x7), A2 600x450, A1, A0 as the smallest that holds the card, its clear zone, 25 mm margins and a scrap lane on the dominant-hand side; the viewport pan stays within the mat inflated by max(100 mm, half the short side); the table is infinite.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: workSurface unit tests; headless: whole mat and table visible at zoom <= 0.15 in the six app looks; 12x16 in card gets A2.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-144 · The mat shows its thickness, grid, rulers and angle lines at every zoom** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- Rounded corners (8 mm), a 3 mm thick edge read through a bevel band, rim line, side face and a cast shadow, a printed 10 mm / 50 mm grid with ruler numbers every 10 mm in centimetres, 30/45/60 degree rays and a protractor arc, rubber micro-grain and healed scars: all analytic, physical mm, one device pixel of anti-aliasing, fading to the mean colour when zoomed out (no moire).
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Grid 10 mm +-1 % and edge <= 1.5 px at zoom 1, 4, 8; alias index <= 0.12 at zoom 0.03-0.25; digits legible at >= 3 px.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-145 · The table has its own texture and light** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The table is wood planks, laminate or a painted bench with its own pores, rings, sheen and seam grooves; plank seams never lie on the card or mat edge; the mat casts a soft contact shadow (0.6 mm and 9 mm scales) and an AO band onto it; the desk uses the light direction of the rig (Render view off: the work light) and one shared millimetre card-shadow model replaces the fixed 2.2 mm offset.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Headless crops at zoom 4 and 8 show pores, rings and a mat rim shadow; the card shadow direction follows the light pad.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-146 · Zoomed-in views stay inside memory and frame budgets** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The visible-region frame is at most 4.5 Mpx (126 MB), allocated once and bucketed, never per frame; the whole-frame frames are released 3 s after entering the zoomed-in mode; over budget the scale is reduced by sqrt(budget / pixels) and magnified, instead of allocating more. A pan inside the margin is a present-only frame.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: memory.mjs: no allocation > 140 MB, at most one makeFrame in a 125-frame pan, steady state <= 150 MB; perf.mjs: p95 <= 16 ms.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-147 · Photographs are shown at their source resolution; the macro look comes from the paper** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- A bitmap photo cannot gain detail beyond its source pixels. When zoomed, the photo is shown softly and the paper fibres, tooth, pores and edge fringe provide the macro look; picture sources are never resampled with invented detail.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: At zoom 8 the tree photo shows paper fibres over soft colour; no regular lattice from magnified felt noise beyond the source resolution.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-148 · Cut edges are crisp straight and exact at every zoom, corners follow the piece detail tiles** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- Cut edges are at most about 2 device pixels wide at every zoom; corner and tip rounding drops from 0.04 mm to under 1 device pixel once windowed signed-distance tiles from the retained outline rings exist; zoom never triggers a re-cut and never enters the build key.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: edges.mjs at zoom 8 and 16; cutPiece call counter 0 while zooming; star tip rounding <= 1 device px after W4.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-149 · The photographed table matches the editing desk** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- With Table on, the table inside the picture uses the same surface chunk, light rig and millimetre shadow model as the desk, without the 8 mm blended halo and without a plank seam on the card edge; the old infinite cutting-mat choice is replaced by Cutting mat on a table.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: No brightness step > 2 % along the frame margin at zoom 0.25 and 1; exports with Table off unchanged.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-150 · The card picture can be moved and zoomed on the card** — *Planned* (owner: piece defaults build job) · deduced

- Today the card picture fills the card as a centred crop. A picture of another shape needs a zoom and two offsets (Fit row) so the owner can choose which part shows.
- Source: Deduced from U066 (18 Dec): a custom photo rarely has the card's proportions.
- Check: Headless: a 3:2 picture on a 5x7 card, zoom and move change the crop; the export matches the view; undo restores. Needs a few lines in the renderer (the zoom job owns that file).
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

## Lettering (TXT)

Cut-out lettering: 6 to 12 cut-out font styles, a colour per letter, and Wonkiness. 15 requirements (11 met, 3 partly met, 1 superseded).

**TXT-01 · Six to twelve cut-out fonts** — *Met* · user

- The program ships between 6 and 12 purpose-made fonts in a cut-out style.
- Source: U001, 17 Dec. 'develop a bunch of different fonts, 6 to 12 different ones that follow the style of cut out'.
- Check: The font picker lists 6 to 12 cut-out fonts made for the program.
- Evidence: `app/src/fonts/registry.ts:39-166` (12 cut-out fonts).

**TXT-02 · Twelve cut-out fonts** — *Met* · deduced

- Twelve cut-out fonts: Ransom, Snip Block, Torn Strip, Kinder Wobble, Stencil Cut, Folded Ribbon, Headline, Pinked Block, Puffy Layered, Punch Dots, Origami Facet and Burnt Serif.
- Source: Deduced from work log 1 §3 (`fonts/registry.ts`); work log 2 §3: Concrete set for U001's 6-12 cut-out fonts.
- Check: Font picker lists twelve; fontdebug renders each.
- Evidence: `app/src/fonts/registry.ts:39-166`; `app/src/fonts/fonts.test.ts:431` 'builds valid pieces for every font'.

**TXT-03 · Fonts legible at small sizes** — *Partly met* (owner: build order: tests-gates) · deduced

- Every font is legible at letter heights of 6.5-12 mm in every style.
- Source: Deduced from work log 2 §7 (round 2 fonts): Card text is small; cut effects can destroy legibility.
- Check: Font grid screenshots per style at 6.5 and 12 mm.
- Evidence: `app/src/fonts/fonts.test.ts:357` 'no font throws on tiny letters', :377 'small pinked letters keep their counters open'. Missing: No per-style legibility gate at the small size.

**TXT-04 · Cut letters keep notches and counters** — *Partly met* (owner: build order: W2 csg (O22 lettering detail; legibility guard later)) · deduced
- Note: Checked 18 Dec: G12 is opt-in (CUT_GATES=1); the cutfixes and local tests are in the default suite.

- Cut lettering keeps notches and counters legible (E, M, W, R, A, O) at every skill.
- Source: Deduced from U001 (17 Dec); realistic-cutting brief Tests: Lettering is cut with 0 mm margin through the same cut code.
- Check: `cutfixes.test.ts` lettering cases green.
- Evidence: Counters stay open at all nine ladder levels: gate G12 on HEAD gives 'Cut out' every counter open 36/36 and counter area and facets 36/36 for 'MERRY XMAS' and for 'ABDOPQR' in both hand models (718 of 720 checks), and cutfixes.test.ts:117-135 (kindergarten scissors on letter strokes), :170-186 (decorative blades on lettering) and local.test.ts:69-84 (the notches of an 8 mm E stay open for every tool at skill 0.5 and 1) pass (18 tests). Missing: notches are only tested at Weekend crafter and God-like (kid levels bridge them by design, notchFollow 0-0.35 at Daycare, gates.test.ts:252), W is in no lettering test, and 2 G12 validity checks fail at 12 mm 'ABDOPQR' (ladder 0.5 and 0.625, hole wall under 0.25 mm).

**TXT-05 · Colour per letter** — *Met* · user

- Each letter of a text can have its own colour.
- Source: U001, 17 Dec.
- Check: In a text piece the user can set a different colour on any single letter, and it survives save and reload.
- Evidence: `app/src/model/types.ts:203` (letterColors); `app/src/ui/panels/LetterColors.tsx:71`; `app/src/project/__tests__/zip.test.ts:54-65` (round trip).

**TXT-06 · Letter colour modes** — *Met* · deduced

- Letter colour modes: single, alternate, random from palette and custom per letter.
- Source: Deduced from work log 1 §3 (TextLayer colorMode): U001: different colours for each letter.
- Check: Each mode selectable and rendered.
- Evidence: `app/src/model/types.ts:185` (TextColorMode); `app/src/fonts/fonts.test.ts:246` 'every font honours single, alternate, random and per-letter colours'.

**TXT-07 · Colours skip empty characters** — *Met* · deduced

- Per-letter colours skip characters that draw nothing (e.g. spaces), so colours land on visible letters.
- Source: Deduced from work log 2 §7 (round 2 fonts): Otherwise alternate colours look out of step.
- Check: 'MERRY XMAS' alternate: colours alternate across letters ignoring the space.
- Evidence: `app/src/fonts/layout.ts:126-134`; `app/src/fonts/fonts.test.ts:220` 'skips characters the font cannot draw (emoji)...'; `app/src/ui/panels/__tests__/letterColors.test.ts:40` 'shuffle ... skips spaces'.

**TXT-08 · Ransom honours per-letter colours** — *Met* · deduced

- The Ransom font honours per-letter colours.
- Source: Deduced from work log 2 §7 (round 2 fonts): Bug found in round 1.
- Check: Ransom text with custom letter colours renders them.
- Evidence: `app/src/fonts/fonts.test.ts:183` 'uses per-letter custom colours'; `app/src/fonts/registry.ts:39` (Ransom Note).

**TXT-09 · One letter-colour resolution** — *Met* · deduced

- The text panel and the renderer use the same letter-colour resolution (resolveLayerLetterColors).
- Source: Deduced from work log 3 §5 item (p): Swatches in the panel must match what renders.
- Check: Code review; panel swatches match the render.
- Evidence: `app/src/fonts/lettering.ts:74` (resolveLayerLetterColors), used by `app/src/ui/panels/LetterColors.tsx:71` and `letterColorOps.ts:31`; `app/src/fonts/fonts.test.ts:197` 'resolveLetterColors matches the rendered colours in every mode'.

**TXT-10 · Letter backings** — *Met* · deduced

- Letters can have a backing: none, font default, chip or outline.
- Source: Deduced from work log 1 §3 (TextLayer backing): Cut-out lettering is often glued on a backing chip.
- Check: Each backing option renders.
- Evidence: `app/src/fonts/backings.ts:2-42` (chip, outline); `app/src/ui/panels/KindProps.tsx:234-250` (Backing section).
- Note: No dedicated test renders each backing option.

**TXT-11 · Punch Dots keeps its dots** — *Met* · deduced

- Punch Dots keeps its small dot islands instead of filtering them out as specks.
- Source: Deduced from work log 3 §5 item (n); work log 5 §5 (F10): The region filter dropped small islands the font needs.
- Check: `fonts/punch.test.ts`; fontdebug shows dots.
- Evidence: `app/src/fonts/punch.test.ts:96-112`; `app/src/fonts/fonts.test.ts:334` 'punch dots: one piece per dot when tiny...'.

**TXT-12 · Text contrast in dark styles** — *Met* · deduced

- Text in the silhouette and diorama styles has enough contrast against the card.
- Source: Deduced from work log 3 §5 item (q): Dark font palettes had low contrast.
- Check: Style gallery text legibility check.
- Evidence: `app/src/model/__tests__/scene.test.ts:384-394` 'dark-paper palettes read on their card (luminance contrast >= 3)' for silhouette and diorama.

**TXT-13 · Palette contrast against the card** — *Met* (owner: none) · deduced

- For every style, the first three lettering palette colours have a luminance contrast of at least 2.0 against the style's card.
- Source: Deduced from U039 (18 Dec); render defaults design §B.4: New text takes the first three colours; some were nearly invisible on their card.
- Check: `styleDefaults.test.ts` palette contrast check.
- Evidence: `app/src/model/styles.ts:413-420` (`letteringPalette`: colours with contrast at least 3 first, then at least 2) feeds new lettering (`app/src/model/factory.ts:274-275`). `app/src/model/__tests__/styleDefaults.test.ts:351-373` asserts the exact three colours of all 11 styles and that every one has contrast of at least 2 against that style's card (and that every 3+ colour comes first); `:375-399` checks new lettering takes them and follows a style switch in every pair. Committed in 0f93b40; vitest run: styleDefaults.test.ts passes.
- Note: Checked 18 Dec: Lettering made before this change keeps its old colours on a style switch (accepted, no backward compatibility).

**TXT-15 · Copied words re-cut every letter** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Copying a word re-cuts every letter with its own new wobble, jitter (rotation, baseline, size) and edge while keeping each letter's face, colour and case.
- Source: Deduced from U019 (18 Dec); UI motion design §2.4, gate G-C6: Lettering copies are re-cut per letter.
- Check: G-C6: every letter differs, every face the same.
- Evidence: `app/src/ui/panels/layerOps.ts:31-36` (a copy gets a fresh seed and cut seed, so it is re-cut); UI motion design (design notes, not in repo): gate G-C6, separate design and defect seeds. Missing: A fresh seed may also change ransom faces and random colours; keeping face, colour and case needs the design/defect seed split.

### Superseded in TXT

- **TXT-14 · Text Wonkiness neat on the right** (user) — superseded by UI-96. Was: The text Wonkiness slider is flipped so that neat is on the right. Source: U042, 18 Dec. Note: Withdrawn by U064 (18 Dec): the owner was wrong about the direction; a slider must match what its title says (right = more of it). See UI-96.

## AI (AI)

AI selection for cut-out masks, and a local generative AI for quickly making extra assets. 16 requirements (14 met, 1 partly met, 1 standing rule).

**AI-01 · AI selection for cut-outs** — *Met* · user

- The user can use AI-assisted selection to pick the subject to cut out of a photo (an automatic cut-out mask).
- Source: U001, 17 Dec.
- Check: Selecting a photo and running the AI selection produces a mask of the chosen subject that the cut tools then follow.
- Evidence: `app/src/ui/ai/CuttingMat.tsx` (AI selection on the cutting mat); `backend/server.py:231, :260` (/api/segment/prepare, /api/segment); `app/src/cut/region.ts:4-6` (cut tools follow the mask).

**AI-02 · Local AI models used** — *Met* · deduced

- Local AI uses these models: SAM 2.1 hiera-large for click and box selection, Grounding DINO base plus SAM 2.1 for text selection, BiRefNet for automatic cut-out, SDXL-Lightning 4-step for fast generation and FLUX.2 klein 4B for quality generation; SAM 3 is used only if the user has passed its gate.
- Source: Deduced from U001 (17 Dec); `backend/README.md` (models); `LOCAL_AI.md` §0; work log 2 §2: U001 asks for AI selection and a local generative model; these fit a 10 GB RTX 3080 with open licences.
- Check: `download_models.py` --check lists them; /api/health reports each.
- Evidence: `backend/ai/config.py:47-114` (sam2.1-hiera-large, grounding-dino-base, BiRefNet, SDXL base + SDXL-Lightning, FLUX.2 klein 4B, sam3 gated); `backend/download_models.py:5, :24, :30` (defaults and --check); `backend/server.py:129-201` (/api/health reports each model).
- Note: Z-Image-Turbo (33 GB) only with the user's OK (LOCAL_AI §7 Q2). Also recorded as: "Asset generation offers 'fast' (SDXL-Lightning, about 2 s per image warm) and 'quality' (FLUX.2 klein 4B, about 5 s per image)." Replaces: `LOCAL_AI.md` §6.1 three generator tiers draft/default/best with Z-Image-Turbo as 'best'.

**AI-03 · Text selection picks single instances** — *Met* · deduced

- Selecting by text can pick individual instances (e.g. one of several dogs).
- Source: Deduced from work log 2 §7 (round 2 ai: text-seg instances): Photos often contain several matching subjects.
- Check: Select by text on a photo with two dogs: each can be chosen.
- Evidence: `backend/ai/segment.py:432-447` (union plus each instance); `app/src/ui/ai/CuttingMat.tsx:99-100, :870-888`; `app/src/ui/ai/mat/MatDoc.test.ts:46` 'picks text-prompt instances one, several or all'.

**AI-04 · Magic wand runs in a worker** — *Met* · deduced

- The magic wand selection runs in a worker.
- Source: Deduced from work log 2 §7 (round 2 ai): Keeps the UI responsive on large photos.
- Check: Code review; no main-thread long task on wand click.
- Evidence: `app/src/ai/wand.ts:41` (new Worker of `wand.worker.ts`); `app/src/ai/wand.worker.ts`.

**AI-05 · Image embeddings cached** — *Met* · deduced

- Image embeddings are cached per image content hash, so preparing the same photo again is near instant and cutting several pieces from one photo never re-encodes it.
- Source: Deduced from `LOCAL_AI.md` §2.3; `backend/README.md` (segment/prepare): Interactive selection on large photos.
- Check: Second prepare of the same image returns cached in a few ms.
- Evidence: `backend/ai/segment.py:6, :28, :148-178` (LRU embedding cache of 12, image_id = content hash); `backend/server.py:236-245` (prepare returns cached).
- Note: The hash is a truncated SHA-1 of the uploaded bytes.

**AI-06 · Masks pick pixels; tools make the outline** — *Met* · deduced

- AI masks only decide which pixels are the subject; the final outline comes from the tool and skill simulation (margin offset, hole closing, bridging concavities, tool jitter), never from following single hairs.
- Source: Deduced from `LOCAL_AI.md` §2.3, §3 recommendation 4; `RENDERING.md` §3: A person with scissors cuts a simplified outline; hair-perfect alpha is irrelevant to the paper look.
- Check: Cut a furry subject at any level: outline is a tool path, not the matte's hair.
- Evidence: `app/src/cut/region.ts:4-6, :27, :303` (mask -> coverage -> distance field -> closing -> tool path).
- Note: No test with a furry subject.

**AI-07 · Selection stays interactive while generating** — *Met* · deduced

- AI selection stays interactive while images are generating: /api/health answers in under 50 ms, clicks and matting run on a high-priority CUDA stream, and the stress test fails on any error, a wrong mask, health over 2 s or click p95 over 3 s.
- Source: Deduced from `backend/README.md` (health, stress test, measured): Cutting out with the AI must not freeze while extra assets generate.
- Check: `backend/tests/stress.py` passes.
- Evidence: `backend/ai/vram.py:45-59` (high-priority CUDA stream); `backend/tests/stress.py:146` (fails on any error, wrong mask, health > 2 s, click p95 > 3 s); `backend/README.md:18, :95, :267` (recorded run).
- Note: Needs the GPU backend to run.

**AI-08 · Local generative AI for assets** — *Met* · user

- A local generative AI model can quickly create extra assets to use on the card.
- Source: U001, 17 Dec. Local means running on the user's own machine.
- Check: From a prompt, the app generates an image asset on the local machine (no cloud service) and puts it on the card as a printable piece.
- Evidence: `backend/server.py:326` (/api/generate); `app/src/ui/ai/GenerateDialog.tsx`; `backend/ai/config.py:98-114` (local models).

**AI-09 · One generation at a time** — *Met* · deduced

- Generations run one at a time.
- Source: Deduced from work log 2 §2: 10 GB of VRAM cannot hold parallel generations.
- Check: Queue two requests: the second waits.
- Evidence: `backend/ai/generate.py:465-475` (_gen_lock, queued); `backend/README.md:161`.

**AI-10 · Generated assets ready to cut** — *Met* · deduced

- Generated cut-out assets show one isolated, uncropped subject on a plain white background with a BiRefNet mask and subject bbox; the app trims to bbox plus margin before the cutting mat; prompts describe the printed content, not paper, and phrase constraints positively.
- Source: Deduced from U001 (17 Dec); `backend/README.md` (generate, prompt lab); `LOCAL_AI.md` §4.3, §4.4; work log 2 §7 (round 2 ai): Shaders add the paper look; distilled models ignore negative prompts; cropped subjects make jagged cut-outs.
- Check: `tests/prompt_lab.py`: clean white border 100 % over the 84-picture set.
- Evidence: `backend/ai/generate.py:44` ('isolated on a plain white background'), :484-493 (bbox, coverage); `app/src/ui/ai/genCrop.ts:21` (subjectCrop); `app/src/ui/ai/aiHelpers.test.ts:6`; `backend/tests/prompt_lab.py`; `backend/README.md:232-237` (100 % clean border over 84 pictures).
- Note: The generator's default style ('vintage') is an open product decision. The generator's default style is still an open product decision.

**AI-11 · Sticker outlines and sticker designs** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Pictures with a transparent background make a sticker outline automatically (alpha ≥ 0.5, tiny islands dropped, small holes filled), and 'Add → Sticker…' asks the image generator for a die-cut sticker design on a transparent background.
- Source: Deduced from U001 (17 Dec); U031 (18 Dec); sticker design §6.5, §10.3: Easy path from a picture to a sticker.
- Check: T8: Add → Sticker… with an alpha image selects the subject without user action.
- Evidence: `app/src/ui/ai/mat/MatDoc.ts:162-167, :189-201` (a transparent picture selects itself); `backend/ai/imageutil.py:51-65` (alpha used as is). Missing: No 0.5 alpha threshold, island drop or hole fill on the alpha; no 'Add -> Sticker...' entry or die-cut sticker generation.

**AI-12 · VRAM cap and idle unload** — *Met* · deduced

- PyTorch is capped at total VRAM minus a 1.5 GB reserve (8.5 of 10 GB) so running out raises an error (HTTP 503) instead of silently spilling to shared memory, and idle generators are parked in RAM after 120 s so the browser's WebGL renderer keeps room.
- Source: Deduced from `backend/README.md` (VRAM / RAM strategy); `LOCAL_AI.md` §6.2; work log 2 §2; work log 3 §2; work log 2 §7: On Windows spilling to shared memory is 10-50× slower; the card is shared with the app's renderer.
- Check: `stress.py` passes; idle VRAM after warm-up about 0.9 GB.
- Evidence: `backend/server.py:530` (CCC_VRAM_RESERVE_GB default 1.5); `backend/ai/vram.py:487` (set_per_process_memory_fraction); `backend/ai/generate.py:75` (CCC_GEN_IDLE_S 120); `backend/server.py:221` (/api/models/unload); `backend/README.md:191, :212-214, :275` (idle 0.9 GB).
- Note: Also recorded as: "The generator unloads after CCC_GEN_IDLE_S seconds idle (default 120), and POST /api/models/unload frees models on demand." '8.5 of 10 GB' is specific to the dev machine's GPU.

**AI-13 · Status bar shows the AI state** — *Met* · deduced

- The status bar shows the AI state from one shared source, including 'AI warming up'.
- Source: Deduced from work log 3 §5 item (k); work log 4 §7: Users must know when AI isn't ready yet.
- Check: Cold backend: status bar shows 'AI warming up', then 'AI ready'.
- Evidence: `app/src/ui/menus/StatusBar.tsx:3-5, :25-29` ('AI warming up...'); `app/src/ai/status.ts:61`; `app/src/ui/menus/menuStore.ts:75-84` ('AI ready').

**AI-14 · App works without AI models** — *Met* · deduced

- Without the AI models the app still works: AI buttons stay disabled and /api/health explains why.
- Source: Deduced from `README.md` (start it); `backend/README.md` (health): The models are about 25 GB and not in the repo; the craft tools must not depend on them.
- Check: Start with no models: app loads, AI controls disabled with an explanation.
- Evidence: `backend/server.py:129-201` (availability and notes in /api/health); `app/src/ui/ai/CuttingMat.tsx:165-167, :228, :345` (AI tools off, with the reason); `app/src/ui/ai/GenerateDialog.tsx:351, :365`.
- Note: Wording: 'Auto subject' (`CuttingMat.tsx:836`) stays on and falls back to a non-AI background selection instead of being disabled.

**AI-15 · Gated models never bypassed** — *Standing rule* · deduced

- Gated models (SAM 3) are never downloaded or worked around unless the user requests access and logs in themselves.
- Source: Deduced from `backend/README.md` (SAM 3 gating); `LOCAL_AI.md` §7 Q1; work logs 1-8 standing constraints: Respects the model licence gate; text selection works without it.
- Check: `download_models.py` fetches SAM 3 only with --with-sam3 and the user's own login.
- Evidence: `backend/download_models.py:7-9, :31-36` (SAM 3 only with --with-sam3 and the user's own login); `backend/server.py:136-143` (health note).
- Note: Standing rule. Enforced by the downloader flag and the project rules.

**AI-16 · Default models openly licensed** — *Met* · deduced

- Default AI models are openly licensed for this use (Apache-2.0, MIT, CreativeML OpenRAIL++-M); non-commercial models (DMD2, FLUX.2 klein 9B, RMBG) are not used by default.
- Source: Deduced from `LOCAL_AI.md` §3, §4.1, §7 Q3; `backend/README.md` (models table): The repo is public and the user has not decided whether non-commercial models are acceptable.
- Check: Model table licences; no non-commercial weights in the downloader defaults.
- Evidence: `backend/ai/config.py:50, :69, :79, :94, :103, :112` (Apache-2.0, MIT, CreativeML OpenRAIL++-M); `backend/download_models.py:24` (defaults leave out sam3; no non-commercial weights).

## Document and editing (DOC)

Layers, saving, undo history in the file, the history panel, editing modes and marks, autosave and crash restore, the log viewer, delete animations and workspace scraps. 243 requirements (43 met, 38 partly met, 159 designed, 2 planned, 1 superseded).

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
- Evidence: `app/src/project/history/plan.ts:27` (planCrashRestore), :91 (crashSubject); `app/src/project/history/format.ts:66-70` (SAVED_CARD_PEEK_TIMEOUT 4 s); `plan.test.ts` E1-E13. Missing: The decision code is not wired into the crash note; no saved-card fetch or "Choose the file" path in the UI yet.
- Note: H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-021 · When 'without the last change' leads** — *Partly met* (owner: build order: H3b, W2) · deduced

- The crash note leads with 'without the last change' after a crash loop, a crash < 90 s after load, or a render error < 60 s after an action; otherwise that option is a secondary link when the last action was more than 60 s before the crash.
- Source: Deduced from history design §4 rule: Serves U015: suspect the last change only when the timing suggests it.
- Check: Unit tests for each timing case.
- Evidence: `app/src/project/history/plan.ts:5-8`; test 'E11 a render error right after a change: lead with "without"' (`plan.test.ts`). Missing: Not wired into `CrashNote.tsx`.
- Note: H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-022 · Crashing saved card reopens one step back** — *Partly met* (owner: build order: H3b, W2) · deduced

- A saved card that crashes when opened is offered again as 'Open it without the last change?' once per session, opening at one step back before the render engine sees the crashing state, with the crashing step left in Redo.
- Source: Deduced from history design §4 open guard: Serves U015 for crashes caused by a saved card.
- Check: Crash-on-open test: the card opens one step back; redo holds the crashing step.
- Evidence: `app/src/project/history/openGuard.ts:16-46` (arm/take guard). Missing: The open guard is not called from the open path.
- Note: H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-023 · 'Go back further' previews earlier steps** — *Designed* (owner: build order: H3b, W2) · deduced

- The crash note's 'Go back further…' picker previews only steps before the suspected crashing step.
- Source: Deduced from history design brief H2 amendment: Joins U015 and U018 safely: previewing the crashing step could crash again.
- Check: Picker test: the suspect step and later have no preview.
- Evidence: history design (design notes, not in repo). Missing: No "Go back further" picker yet.

**DOC-024 · Recovery runs the project normaliser** — *Partly met* (owner: build order: H3b, W2) · deduced

- Crash recovery runs normalizeProject on the recovered card, like a normal open.
- Source: Deduced from work log 6 §5 (history design hazards): restoreRecoveryNow skipped normalizeProject, so recovered cards could be malformed.
- Check: Code review and a test: recovery output equals normalizeProject(recovered).
- Evidence: `app/src/project/history/record.ts:174` and `file.ts:229` (restored snapshots go through normalizeProject); `app/src/project/autosave.ts:821` (restoreRecoveryNow calls setProject(rec.project) without normalizeProject). Missing: Autosave recovery skips normalizeProject today.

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

**DOC-029 · WebGL context loss note and checkpoint** — *Met* · deduced

- On WebGL context loss the app shows a toast and writes a checkpoint if the context has not recovered within 5 s.
- Source: Deduced from crash-log brief §D WebGL: Serves U013.
- Check: Forced context loss test.
- Evidence: `app/src/diag/install.ts:171-190` (CONTEXT_RESTORE_WAIT 5 s, toast, checkpoint).
- Note: Restoring the context itself is left to the renderer (open). The context is not restored in place; see NFR-100.

**DOC-030 · Backend crash note** — *Met* · deduced

- When the local backend crashed, the app shows a separate backend-crash note.
- Source: Deduced from crash-log brief §E backend: Serves U013 for the local server process.
- Check: previous_crash in /api/health triggers the note.
- Evidence: `app/src/ui/diag/CrashNote.tsx:234` (backendCrash); `app/src/diag/startup.ts:122` (previous_crash).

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
- Evidence: `app/src/ui/project/overlays.tsx` (`toast(..., { detail })` draws `.pp-toast-detail`), `app/src/ui/diag/DiagHost.tsx:101` (passes the error text as the detail), `app/src/ui/project/project.css` (`.pp-toast-detail`, scrolls when long). Headless Edge check at 1024x700, 800x600 and 1440x900: the toast shows the error text under the plain sentence and stays on screen. Commit 163f34d.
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

**DOC-042 · Session header and captured events** — *Met* · deduced

- Each session's log starts with a header (build id, browser, screen, cores, memory, WebGL2 support) and captures window errors, unhandled rejections, console warnings and errors, WebGL context loss, long tasks over 1 s, memory every 60 s (warning above 80 %) and coarse breadcrumbs.
- Source: Deduced from crash-log brief §B capture: Serves U013.
- Check: applog tests; header present in app.log.
- Evidence: `app/src/diag/install.ts:213-219` (long tasks), :228-233 (memory), :301-303 (listeners); `app/src/diag/log.ts`.
- Note: Not installed in the test harness.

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

**DOC-046 · Undo history saved in the file** — *Partly met* (owner: build order: H3a, W2) · user

- Part of the undo history is saved in the project file.
- Source: U015, 18 Dec.
- Check: A saved file contains recent history steps.
- Evidence: `app/src/project/history/file.ts:99` (encodeFileHistory), :203 (readFileHistory); `project/history/__tests__/file.test.ts`. Missing: Not wired into `zip.ts` / `io.ts` save and open.
- Note: H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-047 · Undo after reopening** — *Partly met* (owner: build order: H3a, W2) · user

- After reopening a project the user can still undo earlier changes.
- Source: U015, 18 Dec. The user wrote 'opening out again': opening it again.
- Check: Save, close, reopen, Undo: the last change before saving is undone.
- Evidence: test 'h1-verify: real store sessions, file round trip' (`adversarial_store.test.ts`). Missing: Reopened files do not restore undo yet.
- Note: H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-048 · Reopen without the latest change** — *Partly met* (owner: build order: H3b, W2) · user

- When reopening after a crash, the user can open the project without the latest change, in case that change caused the crash.
- Source: U015, 18 Dec (also: work log 6 §8). U015: 'not apply the latest change if that's what caused the crash'; the crash note offers this choice.
- Check: Crash recovery offers restoring to the state before the last change, and that works.
- Evidence: `app/src/project/history/plan.ts:27`; `app/src/project/history/openGuard.ts:16`. Missing: No "without the latest change" option in the app yet.
- Note: Part of H3b (pending). H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-049 · Undo depth and coalescing** — *Met* · deduced

- Undo keeps up to 150 steps in memory, and rapid edits within 1.2 s coalesce into one step.
- Source: Deduced from work log 1 §3 (`store.ts`); work log 6 §2; build order: build_plan §1 anchors; build order: wave-1 H2 brief §1: Usable undo for a photoshop-type program.
- Check: store tests: 151 edits keep 150 steps; slider drags make one step.
- Evidence: `app/src/state/store.ts:92` (MAX_HISTORY 150), :171 (coalesce 1200 ms).

**DOC-050 · Undo entry contents** — *Partly met* (owner: build order: H2, W1) · deduced

- Each undo/redo entry holds the full card state, a final human-readable label, a timestamp and a stable id, so the History panel, crash note and saved history read the same entry.
- Source: Deduced from history design §1 entries (brief H1): Shared foundation for U015 (history in file, crash without last change) and U018 (history panel).
- Check: Store unit tests: every pushed entry has project, label, at and id; labels are set when pushed.
- Evidence: `app/src/state/store.ts:58-61` (HistoryEntry = {project, label}); HistoryEntryV2 in project/history has id and time. Missing: Store entries have no timestamp or stable id.

**DOC-051 · History stored as diffs** — *Partly met* (owner: build order: H3a, W2) · deduced

- Undo history is stored as structural diffs between steps, not full snapshots (150 steps of the heavy test card are about 13 KB deflated instead of 19.7 MB).
- Source: Deduced from work log 6 §5 (history design): U015 wants history in the save file; snapshots would make files huge.
- Check: history codec tests (project/history/\__tests\__).
- Evidence: `app/src/project/history/diff.ts:168` (diff), :200 (apply); test 'random edit chains … (20 seeds x 150 steps)' (adversarial_codec). Missing: In-memory undo and saved files do not use it yet.
- Note: H1 codec committed (19ef103). H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-052 · `history.json` inside the project zip** — *Partly met* (owner: build order: H3a, W2) · deduced

- A saved .gluesday file carries its undo and redo history in a `history.json` entry inside the zip (format 'gluesday-history' version 1, deflate level 6) stored as backward and forward diffs from the current card.
- Source: Deduced from history design brief §H2; history design §2: Serves U015 ('the history should also be stored with the file').
- Check: Round-trip test: save, reopen, undo restores the earlier state and redo the later one.
- Evidence: `app/src/project/history/format.ts:24-26` ('`history.json`', 'gluesday-history'); `app/src/project/history/file.ts:99`. Missing: `zip.ts` does not write `history.json` yet.
- Note: Other apps or tools that ignore `history.json` still open the card. H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-053 · History applied only on a matching base** — *Partly met* (owner: build order: H3a, W2) · deduced

- A file's history is applied only if a hash of the saved card (length plus two short hashes) matches the card it was diffed against; otherwise the history is ignored and the card still opens.
- Source: Deduced from history design §2 base check: Serves U015 robustly: a hand-edited card must not replay wrong history.
- Check: Unit test: changed `project.json` with old `history.json` opens with no history and a log warning.
- Evidence: `app/src/project/history/format.ts:160-169, :622-626` (historyBaseOf / historyBaseMatches); test 'the base check' (adversarial_hostile). Missing: Not wired.
- Note: H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-054 · Saved history length preference** — *Partly met* (owner: build order: H2 W1, H3a W2) · deduced

- By default a file keeps 50 undo steps and 50 redo steps, with an app preference of Off, 20, 50 or 150 steps, and the raw history stays ≤ 1 MB.
- Source: Deduced from history design brief §H2 limits; history design open questions; work log 6 §5 (history defaults): Serves U015 while keeping files small.
- Check: Saved file history length matches the preference; size check ≤ 1 MB raw.
- Evidence: `app/src/project/history/format.ts:29-33` (choices 0/20/50/150, default 50); `app/src/project/history/prefs.ts:22,96`; `prefs.test.ts`. Missing: No UI for the preference; not wired into saving.
- Note: Preference stored in localStorage gluesday.historyInFile. H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-055 · Redo saved without missing pictures** — *Partly met* (owner: build order: H3a, W2) · deduced

- Redo steps are saved with the file, but a redo never brings back a picture that is not in the file.
- Source: Deduced from history design brief §H2 redo; work log 6 §5: Serves U015 without bloating files with removed images.
- Check: Reopen, redo across an image removal: the step applies with a placeholder for the missing picture.
- Evidence: `app/src/project/history/file.ts:53` (projectNeeds). Missing: Not wired.
- Note: H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-056 · Removed photos kept only by opt-in** — *Partly met* (owner: build order: H2 W1, H3a W2) · deduced

- Pictures removed from the card are not kept in the file's history by default; an opt-in 'Also keep photos you removed' keeps them for the undo side, capped at 8 MiB.
- Source: Deduced from history design brief §H2 images; history design open questions; work log 6 §5: Serves U015 with privacy (removed photos do not silently travel with shared files).
- Check: Default save contains no removed pictures; with the option on, undo restores them up to 8 MiB.
- Evidence: `app/src/project/history/format.ts:40` (keep removed off), :47 (8 MiB); `app/src/project/history/prefs.ts:28`. Missing: No opt-in in the UI; not wired.
- Note: H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-057 · Autosave keeps history too** — *Partly met* (owner: build order: H3b, W2) · deduced

- Autosave also keeps history (150 steps, ≤ 4 MB of step data and ≤ 64 MiB of history-only pictures), while clean saved-file records carry no history, and picture garbage collection keeps pictures history still needs.
- Source: Deduced from history design brief §H2 autosave; work log 6 §5: Serves U013/U015: crash recovery can go back steps.
- Check: Autosave round-trip test; GC test keeps history pictures.
- Evidence: `app/src/project/history/format.ts:49` (64 MiB); `app/src/project/history/record.ts:6`; test 'C11 150 long-lettering steps stay under the autosave cap' (`trim.test.ts`). Missing: `autosave.ts` does not store history yet.
- Note: Part of H3b (pending). H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-058 · Download a copy without history** — *Designed* (owner: build order: H3a, W2) · deduced

- File ▸ 'Download a copy without history' saves a copy with no `history.json`.
- Source: Deduced from history design brief §H2 sharing; work log 6 §5: Serves U015 with privacy when sharing a card.
- Check: The downloaded copy's zip has no `history.json` and opens normally.
- Evidence: history design (design notes, not in repo). Missing: No 'Download a copy without history' menu item yet.
- Note: Peel marks counted in the look stay (mark design §3.7).

**DOC-059 · Before-save steps strip private data** — *Designed* (owner: build order: H3a, W2) · deduced

- Saving a project can run registered before-save steps and share transforms, so 'download without history' strips history and private marks data from a shared file.
- Source: Deduced from U015 (18 Dec); build order: build_plan D9 H-1: Saving history in the file needs a way to share a clean copy.
- Check: `saveHooks.test.ts`; downloadProjectFile({withHistory:false}) output has no history.
- Evidence: history design (design notes, not in repo). Missing: `project/saveHooks.ts` does not exist yet.

**DOC-060 · History never blocks opening** — *Partly met* (owner: build order: H3a, W2) · deduced

- Opening a file never fails because of its history: history decoding never throws, is capped at 150 steps per side, 1.5 s and a 16 MB read, and the diff applier refuses \__proto\__ keys and nesting deeper than 64.
- Source: Deduced from history design §2 decode caps, hardened diff; work log 6 §8; work log 6 §5: Serves U015 safely; files from others are untrusted input.
- Check: Fuzz tests with oversized, deep and prototype-polluting history all open the card.
- Evidence: `app/src/project/history/format.ts:45` (16 MB), :55 (depth 64), :61 (1500 ms), :63 (\__proto\__); `app/src/project/history/diff.ts:72`; test 'hostile `history.json` never throws and the card still opens'; test 'a `history.json` over 16 MB … refused'. Missing: The open path does not read history yet.
- Note: Also recorded as: "`history.json` is capped at 1 MB when written and 16 MB when read." H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-061 · History snapshots pass the migration seam** — *Partly met* (owner: build order: H3a, W2) · deduced

- Every restored history snapshot goes through the project migration seam (normalizeProject) one at a time, and the first snapshot that fails ends that side of the history without blocking the open.
- Source: Deduced from history design §2 decode; history design open questions 'Compatibility to add later': Serves U015 and U022 (one migration seam, no legacy readers yet).
- Check: Fuzz test: a corrupt snapshot in the middle truncates that side; the card opens.
- Evidence: `app/src/project/history/record.ts:174`; test 'every restored snapshot equals normalizeProject of the raw snapshot' (`migrate.test.ts`). Missing: Not wired.
- Note: H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

**DOC-062 · Clean only when state and redo match** — *Partly met* (owner: build order: H2, W1) · deduced

- A card counts as unchanged only when both its state and its redo list match what was saved.
- Source: Deduced from history design §2 clean/dirty: Serves U015: redo steps are part of the saved file.
- Check: Undo then redo back to the saved state is clean; undo alone is dirty.
- Evidence: `app/src/project/history/nav.ts:12` (isCleanState); test 'isCleanState (contract D9)' (`nav.test.ts`). Missing: The store dirty flag does not use it yet.
- Note: H1 history codec (commit 19ef103) is built and tested but not imported by any app module yet.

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
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-066 · History jumps count as navigation** — *Designed* (owner: build order: H2, W1) · deduced

- Clicking a History entry jumps to it as normal undo/redo steps with a status text, and style-follow logic treats jumps and loads as navigation, not edits.
- Source: Deduced from history design brief H2 amendment: Serves U018.
- Check: Jump test: redo list holds the skipped steps; style follow does not fire.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: In For keeps a jump adds one physical step instead (mark design). Style-follow navigation rule lands with H2.

**DOC-067 · History panel footer settings** — *Designed* (owner: build order: H2, W1) · deduced

- The History panel footer offers the history-length preference (Off / 20 / 50 / 150), the option to also keep photos you removed, and 'Forget the history' with a confirmation.
- Source: Deduced from U015 (18 Dec); build order: wave-1 H2 brief §3, Words: History saved in the file needs a size control and a way to clear it.
- Check: Panel footer screenshot; Forget asks for confirmation.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: Exact texts in the history design §7.3-§8. H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-068 · Undo opens a history side panel** — *Designed* (owner: build order: H2, W1) · user

- The Undo button can open a history side panel.
- Source: U018, 18 Dec.
- Check: A control on or next to Undo opens a side panel listing history entries.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-069 · Undo split button opens History** — *Designed* (owner: build order: H2, W1) · deduced

- The Undo button is a split button: its main part undoes, its ▾ part (or a right-click on Undo) opens the History panel, and Edit ▸ 'History…' after Redo toggles it with a check mark; × , Esc or ▾ again closes it.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief §3; work log 6 §3 (H2 AMENDMENT in the history brief); history design brief H2 amendment (U018): The user asked that the Undo button open the history panel.
- Check: `historyPanel.mjs` opens from ▾ and by right-click; Edit menu check mark; Esc closes.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: Part of H2 (pending). H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-070 · History panel docking and look** — *Designed* (owner: build order: H2, W1) · deduced

- The History panel docks at the right edge of the viewport next to the right panel without covering it (about 280 px wide, full viewport height), slides out like a cut-paper notepad strip, and stays open while editing, newest step at the top, current step marked, with a divider where the file was loaded.
- Source: Deduced from U018 (18 Dec); U019 (18 Dec); build order: wave-1 H2 brief §3; work log 6 §3 (H2 AMENDMENT); history design brief H2 amendment; UI design §3.6, motion table: Side panel per the user; paper look per U019.
- Check: Screenshots in all 6 themes: panel docked, with undone rows; narrow window (< 1100 px) variant.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: Also recorded as: "The History panel docks on the right, about 280 px wide and full height, overlays the viewport below 1100 px window width, lists steps newest first with the current step marked, updates live, and works in all six UI themes." Also recorded as: "The History side panel slides out as a notepad strip pulled from under the right panel (200 ms in, 160 ms out)." H2 also adds history-length and keep-photos controls (DOC-067). Replaces: history design's earlier panel placement (replaced by the H2 amendment).

**DOC-071 · Hover previews a history step** — *Designed* (owner: build order: H2, W1) · user

- Hovering over a history entry previews what the card looked like at that step.
- Source: U018, 18 Dec.
- Check: Hovering an entry shows a preview of that state without changing the card.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-072 · Hover 120 ms to preview** — *Designed* (owner: build order: H2, W1) · deduced

- Hovering a history row for at least 120 ms previews the card as it was at that step; moving off the list or pressing Esc returns at once.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief §4; work log 6 §3 (H2 AMENDMENT); history design brief H2 amendment: Avoids flicker when the mouse passes over rows.
- Check: `historyPanel.mjs`: hover 3 rows (pixels change, banner shows); move off (pixels equal current state).
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: Off in For keeps mode (mark design §1.6). H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-073 · Preview banner; input blocked** — *Designed* (owner: build order: H2, W1) · deduced

- During a history preview a banner reads 'Preview: before “&lt;label>” · &lt;time>. Click the step to go back to it'; piece handles are hidden and viewport input is blocked while the status bar and the rest of the UI stay live.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief §4; work log 6 §3 (H2 AMENDMENT): The user must know they are looking at the past and must not edit it by accident.
- Check: Screenshot of preview with banner; clicks on the viewport do nothing during preview.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-074 · The preview is read-only** — *Designed* (owner: build order: H2, W1) · deduced

- The history hover preview is read-only and transient: it never changes the project, the undo/redo stacks, the dirty flag, the autosave, the session step marker or the saved history, and any edit, undo, redo, jump or install clears it first.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief §2; work log 6 §3 (H2 AMENDMENT); history design brief H2 amendment: A preview must not create edits or trigger saves.
- Check: Unit test: set/clear preview never marks dirty, never changes past/future, never fires the autosave subscription.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: Also recorded as: "A history preview never changes the card, its undo/redo lists, the unsaved flag, autosave or the session marker; the newest hover wins, and a 'preparing…' tag shows while it builds." H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-075 · Preview waits for built pieces** — *Designed* (owner: build order: H2, W1) · deduced

- The history hover preview shows the card only once every visible piece at that step is built; until then the current frame stays and a small 'preparing…' tag shows.
- Source: Deduced from U018 (18 Dec); build order: build_plan D9; build order: wave-1 H2 brief §4: A half-built preview would flash wrong pieces.
- Check: `historyPanel.mjs`: hovering a step with changed layers shows the tag, then the preview.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-076 · Preview latency** — *Designed* (owner: build order: H2, W1) · deduced

- Previewing a neighbouring history step takes at most 150 ms, and leaving the preview takes at most one frame.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief gates; build order: build_plan D9; work log 6 §3 (H2 AMENDMENT gates); history design gate G8; history design brief H2 amendment: Hover preview must feel instant.
- Check: Measured on the demo card and a heavy card; ≤ 1 frame is provisional until the GPU texture keep request lands.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-077 · Missing-picture placeholder in history** — *Designed* (owner: build order: H2, W1) · deduced

- A history step whose picture is missing shows 'picture missing' in its row and previews a plain paper placeholder; it never throws.
- Source: Deduced from U015 (18 Dec); U018 (18 Dec); build order: wave-1 H2 brief §4; work log 6 §3 (H2 AMENDMENT): Saved history may reference removed photos.
- Check: Preview a step referencing a removed image: placeholder drawn, no error logged.
- Evidence: history design (design notes, not in repo); `app/src/project/history/file.ts:53` (codec knows which pictures a step needs). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-078 · Keyboard in the History panel** — *Designed* (owner: build order: H2, W1) · deduced

- In the History panel, Up/Down move the highlight and the preview, and Enter or a click jumps the card to that step.
- Source: Deduced from U018 (18 Dec); build order: wave-1 H2 brief §4: Keyboard access to history.
- Check: `historyPanel.mjs` Up/Down/Enter and click tests.
- Evidence: history design (design notes, not in repo). Missing: No History panel, hover preview or split Undo button in the app yet (no ui/history/ folder).
- Note: H2 also adds history-length and keep-photos controls (DOC-067).

**DOC-079 · Two editing modes** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- There are two editing modes: a standard mode and a persistent mode.
- Source: U016, 18 Dec.
- Check: A mode switch offers both modes.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: The finished design uses three on-theme modes: Dry fit, Stuck down and For keeps. The design gives three modes: Dry fit (standard), Stuck down (persistent) and For keeps (the hardcore history mode of U019); see DOC-081.

**DOC-080 · On-theme editing mode names** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- The editing modes get better, on-theme names than 'standard' and 'persistent'.
- Source: U016, 18 Dec. 'try to think of better, on theme, names'.
- Check: The UI uses paper-craft names for the modes.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-081 · Dry fit, Stuck down and For keeps** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The three editing modes are named Dry fit, Stuck down and For keeps; their marks are called 'peel marks'; glue is described as wet, tacky or set (never 'Dry').
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); build order: build_plan D4; build-order decision 4; work log 7 §5 (markdesign); mark design §0, §1.1; mark design open questions Q5: The user asked for on-theme names; one vocabulary across designs avoids clashes (contact used 'Dry', marks used 'setting').
- Check: Grep UI text: modes and glue states use only these words.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: Pending implementation (markdesign M1-M5). Replaces: U016 working names 'Standard' and 'persistent'; Working names 'Dry fit' / 'Glued down' (work log 6 §1).; Working names 'Dry fit' / 'Glued down' in the mark design brief.

**DOC-082 · Persistent mode leaves marks** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- In persistent mode, changes leave marks: taking off or moving a piece leaves residue, like paint residue.
- Source: U016, 18 Dec.
- Check: In persistent mode, moving a glued piece leaves glue residue and torn fibres where it was; in standard mode it leaves nothing.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-083 · Marks can be switched on and off** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- The user can switch the marks feature on and off.
- Source: U017, 18 Dec. 'this feature' = the marks of persistent mode.
- Check: A toggle shows or hides marks.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-084 · The mode is the marks switch** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The editing mode is the on/off switch for marks: Dry fit hides every peel mark and all wear on moved pieces, Stuck down and For keeps show them, switching never deletes mark data, and switching back shows identical marks.
- Source: Deduced from mark design §1.2; mark design §6.2 E2; work log 6 §1 item 5 (markdesign ADDED REQUIREMENT): Serves U017 ('enable and disable this feature').
- Check: E2: a Dry fit card is pixel-identical to the same card with its peel data removed; switching back reproduces identical marks.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: A separate 'show marks' switch was rejected as a confusing extra state.

**DOC-085 · Marks can be turned on afterwards** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- Marks can be switched on after the fact, so earlier changes then show their marks too.
- Source: U017, 18 Dec. 'also after the fact'. Needs the mark events to be recorded in both modes.
- Check: Edit with marks off, then switch them on: marks for the earlier moves appear (with a choice of 'from now on' or 'everything since the card was started').
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-086 · Moves recorded in every mode** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Moves, lifts and removals are recorded in every mode, tagged with the mode they happened in, so marks can be turned on after the fact.
- Source: Deduced from mark design §0, §1.2; mark design context ADDED REQUIREMENT; work log 6 §1 item 5: Serves U017 ('also after the fact').
- Check: U14 recorder tests: a Dry fit move creates an event tagged 'd'.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-087 · Switching from Dry fit asks first** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Switching from Dry fit to a marks mode when dry-fit moves exist asks 'No, start from here' (default), 'Yes, as if glued all along · N marks' or 'Keep dry fitting', and hovering 'Yes' previews the marks.
- Source: Deduced from mark design §1.5: Serves U017 ('after the fact').
- Check: E3: dry-fit moves then 'Yes' shows the marks; 'No' shows none.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: '(the most recent 200)' appears only when the uncounted cap was reached.

**DOC-088 · 'Start from here' glues pieces down** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Choosing 'No, start from here' glues every placed piece down at that moment, so its glue starts setting and the status line says how long (for example 'Glue is setting on 7 pieces: about 3 min').
- Source: Deduced from mark design §1.5; mark design open questions Q3: Truthful reading of U016's persistent mode; tug protection keeps stray clicks from smearing.
- Check: E3 status line; U15 'No, start from here starts clocks'.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: Replaces: Revision 1's 'glue cured long ago' for this choice.

**DOC-089 · Count the dry-fit moves option** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A 'Count the dry-fit moves too' checkbox in the Peel marks section changes the after-the-fact choice later, in both directions.
- Source: Deduced from mark design §1.5; mark design §5.5: Serves U017.
- Check: E3: the checkbox hides and restores the dry-fit marks.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-090 · Mode stored per card** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The editing mode is stored per card, and an app preference 'New cards start in' (Dry fit, Stuck down or For keeps) defaults to Dry fit.
- Source: Deduced from mark design §1.3; mark design open questions Q10: Serves U016; an app-wide mode would silently change old cards.
- Check: Reopening a card restores its mode; a new card follows the preference.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-091 · Mode changes are undoable** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Switching mode, counting dry-fit moves, tidying and hiding marks are undoable labelled steps, and a strength-slider drag coalesces into one step.
- Source: Deduced from mark design §0 Undo steps; mark design §5.4: Serves U017 ('exports, undo and saved history follow the switch').
- Check: History panel shows 'Stuck down', 'Tidy peel marks', 'Peel marks strength' as single steps.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-092 · Editing-mode switch controls** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The editing mode can be switched from a three-part chip in the status bar and an Edit menu radio group 'Editing — switch any time', both working in all UI themes.
- Source: Deduced from mark design §1.4: Serves U016/U017 discoverability.
- Check: Screenshots in all UI themes.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-093 · A piece in your hand is free** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A newly added or just-peeled piece is 'in your hand' until it is put down (click away, Enter or 'Stick down'); while in the hand every edit is free and leaves no marks.
- Source: Deduced from mark design §1.7: Serves U016: placing a new piece must not count as peeling it.
- Check: U14: move → peel → hand → Stick down; edits in hand create no events.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-094 · Which edits peel, replace or are free** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Moving, nudging, rotating, restacking over an overlap, changing the glue and removing a stuck piece peel it; scaling, flipping, re-cutting and changing paper, shape or lettering replace it (peel the old piece, stick a new one); name, lock, visibility, opacity, height, glue pressure, style and maker changes are free.
- Source: Deduced from mark design §2.1 classification: Serves U016 ('taking off and moving something leaves marks') and the contact design's note that resizing a glued piece is a new print and cut.
- Check: U3 classification tests (flip → replace, pressure free, evenness → reglue, maker free).
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: Resizing inside the 13 % band is free, not a replace (CUT-082).

**DOC-095 · Stuck pieces need a firmer drag** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A stuck piece starts moving only after the drag passes a glue-dependent threshold (rubber cement 4 px; glue stick, spray, tape 6; foam, glitter glue 8; PVA, hot glue 10; 3 px while wet; 0 in hand, for loose pieces and in Dry fit), and an arrow nudge needs a second press within 1.5 s.
- Source: Deduced from mark design §2.10 (U1); mark design open questions Q7: Serves U016: a stray click must not leave marks.
- Check: E10: one arrow press or a drag just under the threshold leaves the peel data unchanged.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-096 · Glued moves never refused; they tear** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Moving, rotating or flipping a glued piece is never refused in Stuck down or For keeps; when the predicted tear-through is above 60 % the piece tears (holes in the piece plus deposits on the target), recorded like any other peel outcome.
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); U021 (18 Dec); U034 (18 Dec); build order: build_plan D1; build-order decision 1; work log 7 §3 (integration build-order decisions, markdesign Q8); build order D1 (design notes, not in repo); build-order decision 1 (design notes, not in repo): The user wants every tool always available and frustration to make things rip; refusing an action contradicts that. Replaces the mark design's refusal rule (Q8).
- Check: In Stuck down, drag a long-glued piece whose prediction is > 60 %: the move completes and at least one hole is recorded (M5 test U14 per D1).
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: Owners M1, M2, M4, M5 in the build order. Also recorded as: "Moving, rotating or flipping a glued piece is never refused: when tear-through is likely (over 60 % predicted) a 'Peels off / may tear' badge shows beforehand, then the action happens and the piece tears." Replaces: DOC-097 (Refuse moves likely to tear); mark design Q8: refuse move/rotate/flip when predicted tear-through > 60 %; markdesign Q8 default of refusing the peel.; insights_marks M3 / markdesign Q8 'refuse move/rotate/flip above 60 % predicted tear-through'.

**DOC-098 · Tug badge before risky moves** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Before a risky move of a glued piece, a tug badge reads 'Peels off · may tear' from 30 % predicted tear-through.
- Source: Deduced from build order: build_plan D1; build order: wave-1 M1 brief amendment 1: Since the action is never refused, the user needs a warning before it tears.
- Check: Hover/drag a glued piece with predicted tear-through 30-60 %: badge text shown; below 30 %: no badge.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: LIMITS.badgeTearThrough is UI-only.

**DOC-099 · One-time first-tear note** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The first tear-through of a session shows a one-time, dismissable note ('Glued too long ago to come off clean'), remembered in preferences so it does not show again.
- Source: Deduced from build order: build_plan D1: Explains an unexpected tear once without nagging.
- Check: Cause two tear-throughs: the note shows only for the first; after dismissal and reload it does not show again.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-100 · 'Peels off' badges on panel sections** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- While a stuck piece is selected, panel sections whose edits would peel it (glue, cut, paper, size) show a 'Peels off' badge with an explanatory tooltip.
- Source: Deduced from mark design §2.10; mark design §5.2: Serves U016 transparency.
- Check: Screenshot in each UI theme.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-101 · Peel marks panel section** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The Peel marks section (next to Handling marks) offers the mode, a strength slider 0.2-1.5 with Faint, Real (1.0) and Bold ticks, a mark count, four mark groups, 'Count the dry-fit moves too', Tidy all / Bring back all and 'New cards start in'; in Dry fit it dims with an explanation.
- Source: Deduced from mark design §5.5; mark design open questions Q9: Serves U017 ('finer control ... keep the default UI simple').
- Check: Screenshots in all UI themes.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-102 · Marks context menu** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The context menu offers tidying or bringing back marks on a piece or on the card, hiding or showing the marks a piece left, and 'Lift cleanly (no marks)' in Stuck down, shown disabled in For keeps.
- Source: Deduced from mark design §5.6: Serves U017 (per-piece control) and U019.
- Check: U15 tests; UI check.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-103 · Truthful peel status and first notes** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The status line after a peel is truthful and outcome-aware (what happened, the glue state, and what undo does in this mode), and a first-time note, an 'In your hand' chip with 'Stick down', a wet-glue droplet badge and a 'Peeled from here' callout for the first 3 peels explain the mode.
- Source: Deduced from mark design §5.1-§5.3: Serves U016 for non-technical users.
- Check: UI screenshots; status text matches predictOutcomes.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-104 · Hardcore history mode** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · user

- History has a hardcore mode where Undo adds a new change instead of removing the old one, so glue stains and other marks stay.
- Source: U019, 18 Dec.
- Check: In hardcore mode, undoing a move puts the piece back but the marks from the move remain, and a new history entry is added.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-105 · For keeps undo adds a forward step** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- In For keeps, Undo, Redo and history jumps never restore a snapshot: each adds a new forward step that puts pieces back by hand ('Put back: Star', 'Taken off again: Bell'), keeps every old mark and may add new ones.
- Source: Deduced from mark design §1.6; mark design context ADDED REQUIREMENT 2: Serves U019 ('a hardcore mode where undo just adds a change so it doesn't remove glue stains').
- Check: E11: undo of a move leaves marks at both spots and adds 'Put back: …'.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: invertPhysically / replayPhysically; later edits to other fields survive.

**DOC-106 · Undoing a delete in For keeps** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- In For keeps, undoing a delete brings the piece back showing the wear of its removal, and it arrives in the user's hand.
- Source: Deduced from mark design §1.6; mark design §2.9: Serves U019 (hardcore undo) with U019/U021 delete damage.
- Check: E11: undo of a delete brings the piece back damaged with the marks kept.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: Crumple as a delete manner is phase 2 (Q19).

**DOC-107 · Undo barrier at the For keeps start** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- In For keeps, undo never goes past the step that switched into For keeps, and says so: 'For keeps started here, so undo can't go further back. Switch to Stuck down to undo freely.'
- Source: Deduced from mark design §1.6 barrier: Makes U019's hardcore mode consistent with U017.
- Check: E11 barrier message.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-108 · Back to Stuck down undoes freely** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Switching from For keeps back to Stuck down is a labelled history step after which ordinary undo can walk back over the For-keeps steps, marks included.
- Source: Deduced from mark design §1.2; mark design open questions Q2: Serves U017 ('enable and disable ... also after the fact') for the hardcore level.
- Check: E11: after switching to Stuck down, ordinary undo walks back over the For-keeps steps.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: Open question for the user: whether 'For keeps' should stay fixed even after leaving it.

**DOC-109 · No hover preview in For keeps** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- In For keeps the History panel's hover preview is off with the tooltip 'For keeps: going back puts pieces back by hand, so there is no preview.', and clicking an older entry puts back every later change as one step ('Put back 5 changes').
- Source: Deduced from mark design §1.6; mark design open questions Q13: Reconciles U018 (hover preview) with U019 (hardcore mode).
- Check: U17 jump picks; UI check of the tooltip.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-110 · For keeps undo pace** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- In For keeps, holding Ctrl+Z makes one step (key auto-repeat ignored) and separate presses run at most 4 steps per second.
- Source: Deduced from mark design §1.6 pace; mark design open questions Q14: Serves U019 without shredding a card in a second.
- Check: E11: holding Ctrl+Z makes one step; rapid presses ≤ 4 steps/s.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-111 · Weakest-link peel per cell** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Lifting a stuck piece decides per 0.25 mm cell the weakest link among clean release, residue, film split, coating pick, fibre tear, remnant and tear-through, reproducing the physics table rows (for example cured PVA printer on cardstock 71/4/26 % fibre tear/remnant/tear-through; glossy base 96 % clean; tissue piece 100 % tear-through).
- Source: Deduced from mark design §2.4; mark design §6.1 U1: Serves U016 ('leaves marks like paint residue').
- Check: U1: 11 exact table rows, 2 pinned tape rows, C6/C6b statements.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-112 · Peel marks spatial structure** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel marks have a natural spatial structure: no torn islands under 1 mm², mean torn island ≥ 4 mm² when ripped, the first 3 mm from the starting corner tearing ≥ 1.3x as much as the rest, and the rendered outcome mix within ±max(6 points, 0.5x) of the per-cell distribution.
- Source: Deduced from mark design §2.4.1 (R2); mark design §6.3 C13: Quality bar for U016 marks against real photos.
- Check: C13 / U13b spatial statistics against the 23 label-tear and album-remnant photos.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-113 · Peel marks follow the grain** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel marks follow paper grain: on papers with anisotropy ≥ 0.5 torn islands have aspect ≥ 1.5 along the base grain, the lifted piece tears along its own grain, and fibre tear is up to 20 % easier along the fibres.
- Source: Deduced from mark design §2.4.2; mark design context ADDED NOTE 3: Serves U020 (orientation-dependent paper) within U016's marks.
- Check: C13 grain aspect; grainTearFactor unit test.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-114 · Torn paper colours are physical** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Torn-paper colours are physical: dyed-through paper tears lighter in the same hue (5-15 % toward white, matte, with whiskers); white and printed paper show the core colour below 20 µm and lose the print deeper than 30 µm.
- Source: Deduced from mark design §2.4.3; mark design §6.3 C5a, C5b: Quality bar for U016.
- Check: C5a/C5b against the 23 label-tear, stamp-ghost, postcard and sticker-tear photos.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-115 · Glue residue tints** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Glue residue has per-glue tints: fresh glue stick darkens 2-5 % and PVA 3-8 % with the blue drop ≥ the red drop, aged ghosts match the measured stamp-ghost colours, residue on dark bases reads as a light haze (up to 5 %), and on glossy bases it halves the gloss.
- Source: Deduced from mark design §2.4.3 residue; mark design §6.3 C1, C2: Quality bar for U016 ('residue').
- Check: C1 aged ghost colour (R 0.83-0.95, G 0.72-0.89, B 0.61-0.81); C2 fresh residue ranges.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: C2 is an inference until a home photo shoot (Q6).

**DOC-116 · Peel mark outline matches the piece** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A peel-mark outline matches where the piece was: IoU ≥ 0.95, edge error ≤ 0.2 mm and rotation error ≤ 0.3°.
- Source: Deduced from mark design §6.3 C3: Quality bar for U016 ('leaves marks where it was').
- Check: C3 against the 23 tilted yellow stamp ghost.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-117 · Glue residue tide line** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Glue residue shows a tide line: a rim 1-2 mm wide, 1.4-2.4x the interior darkening.
- Source: Deduced from mark design §6.3 C4: Quality bar for U016.
- Check: C4 against the dark tide-line stamp ghost.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-118 · Peeling from coated bases** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- On coated bases a glue stick lifts ≥ 90 % clean (gloss ghost only), while cured PVA picks the coating off over ≥ 50 % of the area as crisp white flakes.
- Source: Deduced from mark design §2.4 rows; mark design §6.3 C6, C6b: Serves U016 (marks depend on the papers involved).
- Check: C6/C6b against the price-sticker-on-coated-cover photo.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-119 · Torn remnants are fibrous** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Remnants and torn bits left behind are fibrous (coverage 0.4-0.85) with hard ragged edges 0.1-0.5 mm, a white core rim and whiskers, in the piece's own face colours.
- Source: Deduced from mark design §2.4.3 deposits; mark design §6.3 C7: Quality bar for U016.
- Check: C7 against the album-remnant and poster-tear photos.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-120 · Lifting tape corners** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Lifting tape corners leaves ≥ 85 % clean when done carefully, tears base fibres when ripped, and leaves yellowish adhesive when aged.
- Source: Deduced from mark design §2.4 tape (R7); mark design §2.5; mark design §6.3 C9: Serves U016 for tape.
- Check: C9: corner stains about 0.89/0.85/0.75 aged; careful ≥ 85 % clean.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-121 · Lifting foam pads** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Lifting a cured foam pad splits the foam, leaving crumbs over 30-70 % of the bonded area as islands streaked along the peel.
- Source: Deduced from mark design §2.5; mark design §6.3 C10: Serves U016 (foam-pad leftovers).
- Check: C10 (shape only; the reference is mood-only).
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-122 · Dents from lifted pieces are subtle** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- The dent a lifted piece leaves changes luminance by at most 2 %.
- Source: Deduced from mark design §6.3 C11: Quality bar for U016 (edge marks), kept subtle without a real reference.
- Check: C11 measurement.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: No real reference yet (gap); a home photo shoot is proposed (Q6).

**DOC-123 · Peeled pieces carry damage** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A peeled piece carries damage: curl lift, pinched corners, a little extra lift from spent glue, and holes where it tore through, with total lift capped at 0.6; the hole area on the piece equals the deposit area on the base within ±10 %.
- Source: Deduced from mark design §2.9; mark design §6.2 E9: Serves U016 ('the piece itself may carry damage').
- Check: U16 damage tests; E9 hole area.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-124 · Peel front curl radius** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A peel animates as a cone or cylinder warp whose front radius is R_front = max(sqrt(B/(2G)), R_support(care)) within ±20 % (printer paper 2.35 mm at G 20 J/m², 1.05 mm at 100, 0.66 mm at 250); care can only make it larger.
- Source: Deduced from U016 (18 Dec); U023 (18 Dec); `PAPER_MECHANICS.md` §9, §12 change 12; insights_marks M1 (research notes, not in repo); insights_motion U1 (research notes, not in repo); build order D15: M1 W1 (design notes, not in repo); work log 7 §5 (mechresearch top 10, item 9); build order: build_plan D15 M1; build order: wave-1 M1 brief insight M1: Peel-front radius follows from stiffness and glue (Kendall-type balance); replaces a care-only formula.
- Check: M1 gate: radius within ±20 % at G 20/100/250; no radius below sqrt(B/2G) at any care level.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: Replaces: markdesign R_front = 3·10^c·(1 + 3·stiffness) mm.

**DOC-125 · Stop-start peels leave creases** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A peel that stops and restarts leaves one crease line across the removed piece per stop; a steady peel leaves an even curl only.
- Source: Deduced from U016 (18 Dec); insights_marks M2 (research notes, not in repo); build order: wave-1 M1 brief insight M2: Surface strain at the front (2-5 %) exceeds the kink threshold.
- Check: M2 gate.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: Curl radius of a removed piece still needs a real photo.

**DOC-126 · Narrow parts tear through** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- When a glued piece is peeled, moved or ripped, parts narrower than W\* = 2γ_t/Z (about 5-20 mm for nominal glue) tear through while wider parts peel, split or delaminate: parts under 3 mm tear through in ≥90 % of seeded trials and parts over 30 mm tear across their whole width in ≤10 %.
- Source: Deduced from U016 (18 Dec); U021 (18 Dec); U023 (18 Dec); `PAPER_MECHANICS.md` §0 item 9, §9, §12 change 12; insights_marks M3 (research notes, not in repo); insights_motion U2 (research notes, not in repo); build-order decision 10; build order: wave-1 M1 brief insight M3; work log 7 §5 (mechresearch top 10, item 9): Letters, thin arms and strips snap off; wide areas lift (Kruglova 2011 derived).
- Check: M3/U2 gates over seeded trials using the local width map.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: build-order decision 10 quotes W\* 2.5-10 mm; the review-checked research gives 5-20 mm nominal (3-30 mm range). Also recorded as: "Strips narrower than about 5-20 mm tear through instead of peeling, and torn flaps taper at 8-25°."

**DOC-127 · Peel tears form tongues** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A flap torn while peeled narrows into a triangular tongue: half-angle 8-25° on printer paper at a 90° peel (wider with stronger glue, narrower with weak or wet glue) and length within ±30 % of W/(2·tan θ) (31-52 mm for a 20 mm piece); the piece gets a V-notch and the base keeps the complementary island with torn fringes.
- Source: Deduced from U016 (18 Dec); U023 (18 Dec); `PAPER_MECHANICS.md` §9, §12 change 12; insights_marks M4 (research notes, not in repo); insights_motion U2 (research notes, not in repo); build order: wave-1 M1 brief insight M4: Kruglova 2011 tapering tear; replaces blob-shaped torn regions.
- Check: M4 gate on seeded trials.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-128 · Peel mixed-failure zone** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel failure moves from mixed to full paper failure over D_t = 3-35 mm from the start corner (shorter for faster peels), with fibre-tear islands of 2-20 mm inside it; a per-piece direction flag can flip the outcome near the critical rate.
- Source: Deduced from U016 (18 Dec); U023 (18 Dec); insights_marks M5 (research notes, not in repo); `PAPER_MECHANICS.md` §9; build order: wave-1 M1 brief insight M5: Zhao 2005 peel measurements; replaces a ±20 % grain-sign bias.
- Check: M5 gate: D_t in range, shorter at faster peel; flipping the flag near the critical rate changes the outcome class in ≥50 % of trials.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: Zhao's 2.57 peak/steady ratio is unconfirmed. Replaces: markdesign ±20 % grain-sign bias.

**DOC-129 · Tears start at flaws** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Tears start at flaws: a peel crossing a cut, slit, knife score, fold or crumple crease switches to paper failure at that line in ≥80 % of seeded trials.
- Source: Deduced from U023 (18 Dec); insights_marks M6 (research notes, not in repo); `PAPER_MECHANICS.md` §5.1 (cut edges start peeling); build order D15: BuiltPiece.flaws (design notes, not in repo); build order: build_plan D15 M6, W5 M3b gates: Bikerman 1961 via Zhao: a surface cut switched a clean peel into paper failure.
- Check: M6 gate.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-130 · Remnant thickness and fringe** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel remnants and torn deposits have torn edges with the paper's own fringe length from the paper table, and a remnant is about one fibre layer thick (about t/10: 0.01 mm printer paper, 0.03 mm card).
- Source: Deduced from insights_marks M8 (research notes, not in repo); `references/23-peel-residue-marks/NOTES.md`: Peel marks (Stuck down / For keeps) must look like real fibre-tear residue.
- Check: M8 gate: remnant edges use tearFiberMm of the paper; longer/denser fringe across the grain on newsprint and wrapping.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-131 · Peel marks are deterministic** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel marks are deterministic: each event stores its seed, noise is seeded by event seed and target millimetres, baking is byte-identical across runs and between worker and main thread, and undo, redo and reload give a hash-identical canvas.
- Source: Deduced from mark design §2.8; mark design §6.1 U13; mark design §6.2 E1: Serves U017 (marks come back identical) and the determinism rule.
- Check: U13; E1.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-132 · Peel event caps** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- A card keeps at most 1000 peel events or 400 KB and at most 200 uncounted dry-fit moves; visible marks are never dropped by compaction, and when the cap is reached the status says so once.
- Source: Deduced from mark design §3.6; mark design §3.4 step 7: Serves U017 ('mind data growth').
- Check: U12 compaction tests.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-133 · Sharing drops private peel data** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- 'Download a copy without history' drops uncounted and pending peel events and the hand, put-down and wet records, but keeps counted marks because they are part of the look.
- Source: Deduced from mark design §3.7 sharing: Serves U015 sharing and privacy with U016.
- Check: U18 stripForShare test.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-134 · Exports wait for peel bakes** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Exports, thumbnails and the harness wait for peel bakes, so the exported image equals the viewport in all three modes and a Stuck down card with marks differs from its Dry fit render.
- Source: Deduced from mark design §4.4; mark design §6.2 E4, E4b: Serves U017 ('exports follow the switch').
- Check: E4, E4b.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-135 · Final history labels for peels** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- History labels for peel actions are final when pushed ('Move, peeled off', 'Move, in wet glue', 'Delete, peeled off', 'Put back: Star') and read the same in the undo tooltip, History panel, crash note and saved history.
- Source: Deduced from mark design §3.4 step 5; mark design §5.4: Serves U018 and U015 with U016.
- Check: E6 labels in History and in the crash note.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-136 · New marks take the current aging** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- New peel marks take the card's current aging at once and do not age with wall-clock time.
- Source: Deduced from mark design §2.4.3 residue: Determinism of U016 marks.
- Check: A mark made on an aged card renders aged immediately; re-rendering later gives the same pixels.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-137 · Export shows wet glue as seen** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Export renders wet glue as seen by default; the export dialog may offer an unchecked 'Let the glue set first' option.
- Source: Deduced from mark design §5.7; mark design open questions Q4: Serves U016 export behaviour.
- Check: Export of a freshly glued card shows wet glue unless the option is ticked.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.
- Note: Optional; needs the export dialog owner's agreement.

**DOC-138 · Dry fit gets nothing from peel code** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- On a Dry fit card the peel code adds nothing: a contact preset render is pixel-identical with and without the peel feature.
- Source: Deduced from mark design §6.2 E12: Keeps U017's off state truly off.
- Check: E12 contact parity.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-139 · Peel marks baked in a worker** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel marks are baked in a worker and drawn by their own render-peel shader program.
- Source: Deduced from work log 7 §5 (markdesign): render-piece is at its compile cap; baking off-thread keeps editing smooth.
- Check: A render-peel program exists; peel bake runs in the worker pool.
- Evidence: mark design (design notes, not in repo). Missing: No peel/ code in the app yet.

**DOC-140 · Rips can leave a glued scrap** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- In glued modes a rip can leave a scrap glued on the card (5-45 % of the piece's area); the scrap then is a mark: it stays in every glued mode, and the scrap that flies off, the hole in the piece and the marks on the card always agree (one shared 'stayed on the card' test).
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); UI motion design §1.4.1, §1.9: Delete animation and peel marks must tell the same story.
- Check: G-D6 scrap share within 7 points of sf; visual check that scrap and hole match.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-141 · Peel curl starts where marks start** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- The curl of a peeled piece starts at the same corner where its peel marks start.
- Source: Deduced from U016 (18 Dec); UI motion design §1.9: Animation and marks must agree.
- Check: Visual check: curl origin equals mark origin.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-142 · Delete animations rip, bend, crumple** — *Designed* (owner: build order: L1-L3, UI design) · user

- Deleting a piece plays an animation showing it ripped, bent or sometimes crumpled as it is removed.
- Source: U019, 18 Dec. The user wrote 'bendt' (bent) and 'crumbled' (crumpled).
- Check: Deleting pieces shows rip, bend and (less often) crumple animations.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-143 · Two-stage delete animation** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A delete has two animated stages: removal from the card (lift, peel from a corner, bend and spring off, or rip into 2-4 parts) and disposal (laid aside on the desk, crumpled into a ball and tossed, torn up, or flicked away).
- Source: Deduced from U019 (18 Dec); UI motion design §1.2 (design notes, not in repo): Concrete form of 'ripped or bent and sometimes crumpled when removed'.
- Check: Each removal/disposal kind seen in delete recordings.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Owner: UI design, roles FX-CORE, FX-OVERLAY, FX-WATCH (build order L1-L2). Undo and For keeps parts must agree with the mark design.

**DOC-144 · Delete behaviour per mode and paper** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- In Dry fit a deleted piece simply lifts off flat (no deformation) and is never ripped at the card; in glued modes flexible pieces peel, stiff or small pieces (cardstock, photo, under 15 mm, God-like care) bend, and pieces whose glue holds better than the paper rip.
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); UI motion design §1.2-§1.3: Removal must agree with the editing mode, glue and paper.
- Check: Gate G-D4: Dry fit calm lift+aside ≥ 97 %, never rips; G-D3 tissue/cardstock behaviour.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-145 · Delete outcome probabilities** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Delete outcome probabilities combine paper and glue, glue state, skill/care, tidiness, editing mode, pace, frustration and a seed, using the formulas in the motion contract.
- Source: Deduced from U019 (18 Dec); U021 (18 Dec); UI motion design §1.3: The user asked for randomness plus pace and frustration effects on top of physical behaviour.
- Check: Sampled table matches the contract (e.g. calm Weekend crafter, printer paper, glue stick: 86 % neat).
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-146 · Tissue rips; card rarely crumples** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Glued tissue rips at least 90 % of the time and leaves a scrap at least 70 %; cardstock crumples at most 30 % even when wild and bends rather than peels.
- Source: Deduced from U019 (18 Dec); UI motion design §1.6, gate G-D3: Paper character drives the delete.
- Check: G-D3.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-147 · Delete animations are random** — *Designed* (owner: build order: L1-L3, UI design) · user

- Delete animations have randomness.
- Source: U021, 18 Dec.
- Check: Deleting the same piece twice gives different animations.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-148 · Every delete animation varies** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Every delete animation varies: peel corner and pull direction, curl radius, lift angle, rip path and part count, scrap size and shape, crumple tightness and creases, toss direction, spin, distance and bounce, and ±8 % timing per stage.
- Source: Deduced from U021 (18 Dec); UI motion design §1.4: 'Delete animations should also have randomness to them.'
- Check: Two deletes of identical pieces in different actions look different.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-149 · Delete randomness seeded and stored** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Delete randomness is seeded per action (never by the clock): replaying the same action (redo, saved history, For keeps damage) gives exactly the same outcome, and the chosen outcome (about 40 bytes) is stored with the step.
- Source: Deduced from U015 (18 Dec); U021 (18 Dec); UI motion design §1.3, §1.2; UI design context ADDED REQUIREMENT randomness: Undo/redo and saved history must reproduce what was seen.
- Check: G-D1: same input gives same outcome, timeline, tear field, toss; no Math.random or Date.now in fx/.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-150 · Estimate the user's frustration** — *Designed* (owner: build order: L1-L3, UI design) · user

- The app estimates the user's frustration level.
- Source: U021, 18 Dec. From interaction signals (e.g. rapid undos, repeated deletes).
- Check: A frustration estimate exists and rises under frantic simulated input.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Design decision: in memory only, never saved, can be turned off, no meter, never punishes. Undo and For keeps parts must agree with the mark design.

**DOC-151 · Estimate the user's pace** — *Designed* (owner: build order: L1-L3, UI design) · user

- The app estimates how quickly the user is working.
- Source: U021, 18 Dec.
- Check: A pace estimate exists and rises with faster input.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-152 · How pace is estimated** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Pace is estimated locally as a smoothed 0..1 value from time between edits (0.5 s reads as 1, 6 s as 0), delete bursts, fast flicks over 2 500 px/s and quick select-then-act.
- Source: Deduced from U021 (18 Dec); UI motion design §1.5: 'Estimate ... how quick they are doing things.'
- Check: Mood traces M1-M2 (brisk work gives pace ≥ 0.55).
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-153 · How frustration is estimated** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Frustration is estimated locally as a saturating 0..1 value from cheap heuristics with documented weights: deleting soon after placing, repeated deletes or re-cuts of the same kind, undo bursts, undo/redo flip-flops, rage clicks, erratic pointer movement (hover only), moving a piece back and forth, quickly closing error notes, and error/warning toasts.
- Source: Deduced from U021 (18 Dec); UI motion design §1.5: 'Try to estimate frustration level of the user.'
- Check: Mood trace M3: quick deletes, an undo burst and rage clicks give frustration > 0.6; recorded DOM-event replays.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-154 · Frustration decays** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Frustration decays: half-life 40 s with the window focused (15 s hidden), and each calm edit multiplies it by 0.96, so a minute of calm work leaves under 0.4 of a peak and two minutes under 0.15.
- Source: Deduced from U021 (18 Dec); UI motion design §1.5: Mood should fade with a minute or two of calm work.
- Check: Mood trace G-M4.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-155 · Frustration raises the rip chance** — *Designed* (owner: build order: L1-L3, UI design) · user

- Higher frustration raises the chance of ripping, crumpling and similar delete animations.
- Source: U021, 18 Dec.
- Check: With frustration high, rip or crumple happens measurably more often than at calm.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-156 · Pace raises the rip chance** — *Designed* (owner: build order: L1-L3, UI design) · user

- A faster pace raises the chance of ripping, crumpling and similar delete animations.
- Source: U021, 18 Dec.
- Check: With pace high, rip or crumple happens measurably more often than at slow pace.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-157 · Calm deletes neat; frantic ones messy** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A calm Weekend crafter's deletes are neat (lift/peel/bend then aside) at least 80 % of the time, the chance of a neat delete never rises with pace or frustration, and a fast, frustrated user gets messy deletes at least 50 % of the time.
- Source: Deduced from U021 (18 Dec); UI motion design §5 gate G-D2: Testable form of 'both should increase chance of ripping, crumbling'.
- Check: G-D2 on a 5 × 5 pace × frustration grid.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-158 · Rips advance in jumps** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A rip's crack tip advances in jumps (size distribution about s^−1.5·exp(−s/ξ), ξ growing from about 0.5 to 10 mm as the rip commits) with waits, then a final fast run: the largest 10 % of per-frame advances carry ≥40 % of the torn length and at least one wait of ≥2 frames occurs; pace and frustration scale ξ and shorten the waits.
- Source: Deduced from U021 (18 Dec); insights_motion U3 (research notes, not in repo); `PAPER_MECHANICS.md` §12 change 13: Real cracks move in avalanches (Santucci 2004/2006); U021 ties rips to pace and frustration.
- Check: U3 gate on recorded frames.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: [style]: the data are creep tests on dry paper; thresholds [E]. Undo and For keeps parts must agree with the mark design.

**DOC-159 · Mood never punishes** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Mood never punishes: it never deletes more than asked, never slows anything (energetic deletes are faster), never blocks input, shows no meter or message, and changes only how removing looks (and, via stored care, glued-mode marks and For keeps damage, capped at a care drop of 0.28).
- Source: Deduced from U021 (18 Dec); UI motion design §1.5, O17; UI design context Never punish; work log 7 §3 (uidesign context): Effect is purely visual and friendly.
- Check: G-U1: clicks, drags and undo during a 6-piece delete land in the same frame as without fx.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-160 · Mood kept in memory only** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Pace and frustration live in memory only: they are never saved in card files, history, autosave or crash dumps and never sent anywhere; at most one coarse debug log line per delete (values rounded to 0.1, no ids, names or positions), none when the setting is off.
- Source: Deduced from U021 (18 Dec); UI motion design §1.5, gate G-U3; UI design context Privacy and control; work log 7 §3 (uidesign context): Mood estimation is sensitive; keep it local and transient.
- Check: G-U3: grep of saved files, autosave, history, crash dumps and network after a mood trace finds no mood value.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-161 · Lively paper setting** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A 'Lively paper' setting (on by default) lets the user turn off the mood influence, with friendly, non-judgemental wording that never uses the word 'frustration'; with it off the outcome is exactly independent of mood.
- Source: Deduced from U021 (18 Dec); UI motion design §1.5, §1.14, gate G-D5; work log 7 §3 (uidesign context): User control over a behaviour-tracking feature.
- Check: G-D5; View ▸ Paper motion menu text review.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-162 · The UI ignores mood** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- The UI never reacts to the pace/frustration estimate; only delete animations do.
- Source: Deduced from U021 (18 Dec); UI design §12 Q11, §13: Never punish the user.
- Check: craftStore has no mood input.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-163 · Animate removing pieces setting** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- An 'Animate removing pieces' setting (on by default) replaces delete animations with a 90 ms fade; outcomes are still chosen and stored so marks and For keeps damage do not depend on the viewing preference. Both Paper motion settings are app preferences, never stored in a card.
- Source: Deduced from U019 (18 Dec); UI motion design §1.14: Choice for users who dislike motion, without changing the card.
- Check: Setting off: fade only; marks unchanged.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-164 · Delete animations in physical sizes** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Delete animations use physical sizes in mm (curl radius, tear fringe, crumple crease spacing and ball size, scrap size), so large and small pieces curl and crumple differently.
- Source: Deduced from U026 (18 Dec); UI design context ADDED NOTE scale; UI motion design §1.4; work log 7 §3 (uidesign context: scale); insights_motion intro (research notes, not in repo); uidesign brief scale note (design notes, not in repo): Effects depend on physical scale.
- Check: Ball diameter about 36 mm × (L/212)^0.8: a 60 mm piece ≈ 13 mm ball, A4 ≈ 36 mm; under 25 mm a soft wad.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-165 · Rips and crumples follow the grain** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Rips tear straighter along the paper's grain and more raggedly across it (newsprint and wrapping paper torn across the grain show a 2.5 mm sawtooth); crumple creases are biased toward the grain; torn rims show the paper's white core and fibres from the same paper data as cut edges.
- Source: Deduced from U020 (18 Dec); UI motion design §1.4.1; UI design context ADDED NOTE anisotropy: Paper anisotropy applies to delete animations.
- Check: Test 'newsprint cracks run closer to the grain than foil'.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-166 · Closed-form paper animations** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Delete, peel, rip, crumple and fold animations are closed-form (pose warps, rigid hinge rotations) running at 60 fps in WebGL2; no physical cloth or paper simulation is used.
- Source: Deduced from U019 (18 Dec); insights_motion intro (research notes, not in repo); `PAPER_MECHANICS.md` §11: Physical paper simulators cost 0.1-170 s per frame (Narain 2013, Pfaff 2014, Schreck 2015).
- Check: Recorded animations hold 60 fps on the RTX 3080.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-167 · Crumpled ball size law** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A crumpled piece's ball diameter follows d = 36 mm × (L/212 mm)^0.8 for L ≥ 66 mm and d = 14 mm × (L/66 mm) below, times a tightness of 0.75-1.25 (up to 2.0 for casual, low-pace crumples), within ±25 % at L = 30, 100 and 300 mm, with d(30)/d(100) 0.30-0.35; after the squeeze the ball does not spring back (≤5 % change, none after 0.3 s).
- Source: Deduced from U019 (18 Dec); `PAPER_MECHANICS.md` §1.2, §8, §12 change 13; insights_motion U5 (research notes, not in repo); insights_marks M10 (research notes, not in repo); build order D2 (FX-CORE owns the crumple law); work log 7 §5 (mechresearch top 10, item 10); build order: build_plan D2; build-order decision 10 (research insight M10): Leal & Gomes 2022 (crossover at 66 mm); U019 crumple delete animation and workspace balls.
- Check: U5 gate on recorded frames.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Check against the crumple ground-truth photo with a 5 mm grid before choosing the tightness. Undo and For keeps parts must agree with the mark design. Replaces: single power-law ball size d ∝ L^0.8 (before the reviewer's correction).

**DOC-168 · Flattened crumple facets** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A flattened crumpled piece shows facets like real paper: ≥30 % triangles, 4.0-4.8 corners per facet and σ(ln area) ≥0.9.
- Source: Deduced from `PAPER_MECHANICS.md` §0 item 7, §8, §12 change 10; insights_marks M10 gates (research notes, not in repo): Andresen 2007; today's Voronoi bake gives about 6 corners, 0 % triangles and σ 0.22.
- Check: M10 gate on the crumple bake.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: No cheap generator matching all three is known yet (PAPER_MECHANICS §13 Q8). Undo and For keeps parts must agree with the mark design.

**DOC-169 · Crumple damage defined once** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Crumple damage is defined once, in one owner (crumpleDamage(seed, paper)); a put-back crumpled or bent piece reuses the same crease network and seed as the crumple shown, crease length per area grows with each re-crumple (×1.83 second, ×2.53 third, ×3.69 fifth), and the flattened piece is 95-98 % of its original size.
- Source: Deduced from U019 (18 Dec); U023 (18 Dec); U033 (18 Dec); build order D2 (design notes, not in repo); build-order decision 2 (design notes, not in repo); insights_motion U6 (research notes, not in repo); insights_marks M10 (research notes, not in repo); build order: build_plan D2; build-order decision 2; UI motion design §1.10: Hardcore/For keeps undo returns pieces damaged; scars must match the crumple shown and the desk balls (workspace) must use the same seed.
- Check: U6 gate: same crease lines after put-back (same seed); crease length per area ratios per re-crumple.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Gottesman 2018 values are for Mylar; paper scars more permanently. Owner uidesign FX-CORE (later wave L1). Until it lands a crumpled-then-restored piece shows no crumple (documented gap). Also recorded as: "Every repeated crumple of the same piece in For keeps leaves it more creased (crease scale grows × 1, 1.83, 2.53, 3.1, 3.69 per repeat), and each new delete picks a new outcome." Undo and For keeps parts must agree with the mark design.

**DOC-170 · Folds spring back to 36-45 degrees** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A released fold snaps open to 36-45° within a frame or two and holds (never below 36° on printing paper); better crafters press harder and longer but never reach flat.
- Source: Deduced from `PAPER_MECHANICS.md` §0 item 8, §7; insights_motion U7 (research notes, not in repo): Farain 2020, Lechenault 2014.
- Check: U7 gate on recorded frames.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Fold flaps and fold cracks on the card itself (C10, M11) are deferred (build order L8). Undo and For keeps parts must agree with the mark design.

**DOC-171 · Long lifted pieces droop** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A lifted piece longer than its gravity length l_g = (B/(ρ_s·g))^(1/3) (copy paper 4.7-8.6 cm, tissue 2.4-6.5 cm, card 11-19 cm) droops: a 30 mm copy-paper piece droops under 5 % of its length, a 120 mm one over 15 %.
- Source: Deduced from `PAPER_MECHANICS.md` §1.2 (gravity sag); insights_contact C12 (research notes, not in repo); insights_motion U1 gate (research notes, not in repo): Cerda, Mahadevan & Pasini 2004; small pieces are stiff plates, big ones drape.
- Check: U1 gate on recorded frames; same rule for lifted pieces in the render (contact S1).
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Thresholds [E]. Undo and For keeps parts must agree with the mark design.

**DOC-172 · Delete animation timing** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A deleted piece is off the card within about 250-400 ms; whole delete animations last 160-950 ms, undo of a delete plays backwards in ≤ 400 ms, and reduced motion gives one fade of ≤ 100 ms.
- Source: Deduced from U019 (18 Dec); UI motion design §1.7, gate G-D8: Quick and never blocking.
- Check: G-D8 timeline totals.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-173 · The model updates at once on delete** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Deleting updates the model at once; the animation only shows the old piece leaving, and selection, undo, saving, export and every tool work immediately while it plays.
- Source: Deduced from U019 (18 Dec); UI motion design §1.1, §1.14: Animations must never delay editing.
- Check: G-U1.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-174 · Stop-motion deletes at low skill** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Delete deformation steps like stop-motion at low maker skill (on twos/ones) and is smooth higher up, while travel, tosses and fades are always smooth.
- Source: Deduced from U019 (18 Dec); UI motion design §1.7, O12: Hand-made feel follows skill without stutter across the screen.
- Check: Recording at Daycare and God-like.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: The final UI design states the thresholds on the five-level ladder and its midpoints (pose length 125 ms below 0.125, 83 ms below 0.375, 42 ms below 0.625, smooth above). Undo and For keeps parts must agree with the mark design.

**DOC-175 · Delete animation starts seamlessly** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- The first frame of a delete animation is pixel-identical to the last engine frame, and the deleted piece's sprite shows exactly what the user saw of it (minus pieces above it).
- Source: Deduced from UI motion design §1.7, §1.8: No visible pop at the start of the animation.
- Check: Frame comparison at t = 0.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-176 · Undo plays the delete backwards** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- In Dry fit and Stuck down, undoing a delete plays the stored delete backwards (the ball un-crumples, halves rejoin, the curl rolls down) and the desk item disappears; redo replays the same outcome exactly.
- Source: Deduced from U019 (18 Dec); UI motion design §1.10: 'Undoing a delete: a quick reverse or put-back animation.'
- Check: Undo/redo recordings; same seed on redo.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-177 · For keeps put-back shows damage** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- In For keeps, undoing a delete is a new step ('Put back: &lt;name>') that picks the piece up from the desk, un-crumples it in a few jerky snaps, pastes it down and shows its damage: a hinge crease after a kinked bend, missing scrap regions after a rip (the scrap stays on the card under it), a re-flattened crease network after a crumple, a butted seam after a tear-up.
- Source: Deduced from U016 (18 Dec); U019 (18 Dec); UI motion design §1.10: Hardcore mode: the piece comes back damaged and the animation agrees with the damage.
- Check: For keeps put-back recording; damage table per outcome.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-178 · Deleted pieces land on the desk** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Pieces deleted with a rip or crumple land on the desk around the card; in For keeps, undoing a delete pulls the piece back from the desk with its damage.
- Source: Deduced from U019 (18 Dec); U033 (18 Dec); build order: build_plan D3; build-order decision 3; work log 7 §3 (uidesign context: workspace): Joins the delete animations, the workspace scraps and hardcore undo into one story.
- Check: Delete a piece: a scrap appears on the desk. In For keeps press Undo: the piece returns to the card damaged and the desk scrap disappears.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Until the workspace wave lands, put-back restores in place with its damage and nothing is drawn on the desk. Landing on the desk also involves the workspace design job (L6).

**DOC-179 · Deleting several pieces** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Deleting several pieces animates the top piece first, staggered 25-45 ms with the last start ≤ 300 ms after the first; the 10 largest get full animations and the rest a shared lift-and-fade.
- Source: Deduced from UI motion design §1.11: You lift what is on top; keeps many-piece deletes cheap.
- Check: Multi-delete recording and timing.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-180 · Deleting letters, tape and glue** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Deleted lettering animates per letter (up to 10 per layer), small letters bend, and crumples become flicks; tape peels and wads into a sticky lump and never rips at the card; glue strokes wipe away; hidden and locked layers do not animate.
- Source: Deduced from U019 (18 Dec); UI motion design §1.11: Special kinds need sensible behaviour.
- Check: Recordings per kind.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-181 · Cut lifts the piece into the hand** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Cut (Ctrl+X) lifts the piece and fades it 'into the hand'; it is never thrown away or crumpled.
- Source: Deduced from UI motion design §1.1, §1.2: Cut is not a delete; the piece will be pasted.
- Check: Ctrl+X recording.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-182 · No physics on jumps and loads** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- History jumps fade disappearing pieces in 120 ms with no physics, and opening, new card, restore, demo and the history hover preview are never animated.
- Source: Deduced from U018 (18 Dec); UI motion design §1.1, §1.13, O15: Physics would misrepresent non-physical navigation.
- Check: No fx sprites during these actions.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-183 · A deleted piece rests off the card** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Every delete except Cut ends with the piece resting on the desk clear of the card, at a position derived purely from the outcome and the piece so the desk can be rebuilt from history without storing positions.
- Source: Deduced from U019 (18 Dec); U033 (18 Dec); UI motion design §1.12: Deleted pieces land on the desk (workspace design).
- Check: G-D7: every desk rest clear of the card over 300 random placements.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-184 · Deleting a sticker** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A deleted sticker peels from its most-lifted corner with a tight curl, folds onto itself sticky side in (paper crisply, vinyl wads, clear film flips) and is tossed to the desk in about 1 s; peel marks appear exactly as the front passes; reduced motion gives a 90 ms fade.
- Source: Deduced from U019 (18 Dec); U031 (18 Dec); sticker brief (peeled, not ripped); sticker design §8, T10: A sticker is peeled, not ripped.
- Check: T10; G10 peel start pose vs real photos.
- Evidence: build plan (design notes, not in repo) L1-L3 (uidesign FX-CORE, FX-OVERLAY, FX-WATCH). Missing: Not built; no fx/ code in the app.
- Note: Undo and For keeps parts must agree with the mark design.

**DOC-185 · Workspace fills with scraps** — *Designed* (owner: build order: workspace roles, workspace design) · user

- The workspace around the card fills up with scraps as the user works.
- Source: U033, 18 Dec.
- Check: Cutting pieces leaves offcuts and other scraps on the desk around the card.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-186 · Scrap amount depends on skill** — *Designed* (owner: build order: workspace roles, workspace design) · user

- How many scraps build up depends on skill level.
- Source: U033, 18 Dec.
- Check: The same work at low skill leaves visibly more mess than at high skill.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-187 · Option to clean the workspace** — *Designed* (owner: build order: workspace roles, workspace design) · user

- There is an option to clean the workspace.
- Source: U033, 18 Dec.
- Check: A clean-up action removes the scraps.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-188 · Every action leaves real leftovers** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Every physical action leaves its real leftovers on the desk: cuts leave the offcut sheet (same paper and print, with the exact inverse of the piece's edge), snips, wedges, chips, slivers, dropped-out holes, torn strips, char and ash, laser skeletons, folded snowflake wedges and letter counters; deletes leave the piece set aside, ripped halves, a crumpled ball or scattered letters; tape leaves ends and wads; glue that runs off the card leaves films; glitter crossing the edge leaves specks; stickers leave liners.
- Source: Deduced from U033 (18 Dec); workspace brief (candidates); workspace design §0, §2 (design notes, not in repo): 'The workspace around the card fills up with scraps.'
- Check: Scrap catalogue self-test; snip area equals the cut band within 2 %.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.
- Note: Owner: workspace design (later wave L6).

**DOC-189 · Offcuts carry the complementary edge** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Offcuts and desk scraps carry the complementary edge of the piece they came from (scissors roll-over mirrored, tear lip on the opposite face), the same paper and grain angle, and edge sizes in mm independent of zoom; with a negative margin an offcut carries subject content.
- Source: Deduced from U033 (18 Dec); insights_motion U10 (research notes, not in repo); build-order decision 11 (design notes, not in repo); work log 7 §3 (workspace context): U033 workspace scraps must look like the real leftovers of the cuts made.
- Check: Harness: an offcut beside its piece shows the matching inverse edge and grain.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-190 · Scraps are physical** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Scraps are physical: offcuts carry the rest of the photo print, a face-down thin print shows mirrored print-through, torn edges show the paper's core colour, and edges follow the tool's style.
- Source: Deduced from U033 (18 Dec); workspace design §1: Key realism detail: the offcut matches the piece.
- Check: Visual review of offcuts next to their pieces.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-191 · No tool objects on the desk** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- No tool objects (scissors, knife, glue pot, ruler) appear on the desk in the first release; if added later they are generic, optional, off by default and never resemble a recognisable product.
- Source: Deduced from U033 (18 Dec); workspace brief (tools, no brands); workspace design §2, Q1: Tools would compete with the card and need models; no-brand rule.
- Check: No tool sprites in v1.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-192 · Scraps never cover the card** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Scraps never cover the card: a clear zone of max(8, 0.09 × short side + 1) mm (12.4 mm on a 5×7) stays empty; only glue films and glitter specks may reach the card edge, never onto it; nothing tucks under the card edge; scraps are never selectable and never hide controls.
- Source: Deduced from U033 (18 Dec); workspace brief (never in the way); workspace design §0, Q2, gate G5: Never in the way of editing.
- Check: G5 raster test: no scrap coverage on the card; only films and specks in the clear zone.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-193 · Desk mess by skill** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- How messy the desk gets depends on skill: the Tidiness fader sets spread, stacking, face-down rate, drips, tape bits and crumpling, and the Cutting channel sets how many bits each cut leaves and how big; low skill leaves fewer, bigger bits spread wide with crumpled balls and glue on the desk; high skill leaves many small trimmings close to the work and a neat stack.
- Source: Deduced from U033 (18 Dec); workspace brief (amount by skill); workspace design §4.1-§4.2: Real workspace photos show skill changes spread and tidiness more than count.
- Check: G12 calibration: messy/tidy scatter ≈ 5 ± 1, average/tidy ≈ 2.4 ± 0.5 vs real photos.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.
- Note: The workspace design's per-stop table used the old 10-level ladder; its latest brief states the skill effects on the five-level ladder (Daycare … God-like).

**DOC-194 · Desk mess follows faders live** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Desk mess follows the skill faders live: moving Tidiness or Cutting rearranges the existing desk with an animation (≤ 600 ms); how a piece was discarded (crumpled, ripped, set aside) is history and does not change.
- Source: Deduced from U017 (18 Dec); U033 (18 Dec); workspace design §4.1, Q5: Consistent with cut edges that follow the maker live.
- Check: Fader drag rearranges scraps; discard manners unchanged.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-195 · Mood adds crumpled balls** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Pace and frustration add crumpled balls and throw them further: the delete manner is decided once per delete from skill, glue state, paper thickness and mood, and only the outcome is stored (about +20 points of crumpling for a frustrated Weekend crafter; a frustrated Daycare maker crumples over 60 % of the time).
- Source: Deduced from U021 (18 Dec); U033 (18 Dec); workspace design §4.3: 'The pace and frustration estimate may add more crumpled balls.'
- Check: Self-test crumple shares.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.
- Note: Seam conflict to resolve: the workspace design says the desk owns the discard manner (decideDiscard); the delete-animation design stores its own outcome in the peel event.

**DOC-196 · Scraps on the dominant hand's side** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Scraps land on the dominant hand's side (right by default; 'I cut with my left hand' mirrors everything, stored per card), around a cut point beside the card; sheets are stacked at the non-dominant top corner by tidy makers or left or pushed aside; balls are tossed to the sides or past the far edge.
- Source: Deduced from U033 (18 Dec); workspace design §3: Physical placement where the hands work; the fit view shows mostly the sides.
- Check: Left-hand mirror test.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-197 · Laser and die waste on the desk** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- The laser's skeleton sheet and a die-cut sheet's waste become desk scraps whose holes, heat band (on the waste side) and smoke (downwind on the waste side) match the cut pieces.
- Source: Deduced from U033 (18 Dec); print-adjust brief ADDED NOTE workspace; laser design §6.6: The desk fills with real leftovers.
- Check: Skeleton holes = piece outlines + one kerf.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-198 · Sticker backings on the desk** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Putting a sticker down adds its backing to the desk (a sheet piece with the sticker-shaped gap for kiss-cut, or the die-cut liner for a single sticker, translucent for clear and glitter stickers); a deleted sticker adds its wad.
- Source: Deduced from U033 (18 Dec); sticker brief ADDED NOTE workspace; sticker design §9.3, T11: A used sticker's backing sheet becomes a desk scrap.
- Check: T11: one backing scrap per put-down; delete adds the wad; G11 liner look.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-199 · Trying cuts in hand is free** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Trying out cuts while a piece is still 'in your hand' (just added, still selected) costs nothing: the open cut updates in place; a later recut freezes the old outline and discards the old piece's leftovers; resizing never counts as a recut; Ctrl+X keeps the piece in hand without a discard; style-level bulk changes record nothing.
- Source: Deduced from U033 (18 Dec); workspace design §5.2: Avoid flooding the desk while experimenting.
- Check: G10: a held replace leaves no discard.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-200 · The desk is part of undo** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- The desk is part of the card's undo snapshot: in Dry fit and Stuck down undo/redo restore the exact desk (a cut's offcuts vanish, an undone delete takes the ball back); in For keeps a put-back pulls the discarded scrap off the desk; Tidy and Clean are always undoable by snapshot.
- Source: Deduced from U016 (18 Dec); U033 (18 Dec); workspace brief (undo); workspace design §5.4: Undo must reproduce the desk.
- Check: G10 scripted undo scenarios.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-201 · Desk stored as a seeded event log** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- The desk is stored as an event log with compact outlines (never pixels); scraps are derived, seeded per action (including the action's content so a different action after an undo gets new scraps), and a new event never moves older scraps.
- Source: Deduced from U015 (18 Dec); U033 (18 Dec); workspace brief (determinism and storage); workspace design §3, §5.1, gate G3; work log 7 §3 (workspace context): Scraps must follow live skill, card size and hand; a stored list would freeze them and cost 10-50× more.
- Check: G2 determinism; G3 append property over 200 random sessions.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-202 · Tidy up and Clean the desk** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- 'Tidy up the desk' stacks sheets and heaps bits and balls (glue films stay, some glitter stays) in ≤ 600 ms; 'Clean the desk' sweeps everything into the bin in ≤ 650 ms; both are one undo step, never block input (any new action snaps them to the end) and use a 150 ms cross-fade with reduced motion.
- Source: Deduced from U033 (18 Dec); workspace brief (cleaning); workspace design §8: 'There should be an option to clean it', with a quick satisfying animation.
- Check: G11 animation limits and reduced motion.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-203 · Auto-tidy and pile-up switches** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- 'Keep it tidy as I go' (per card, default off) tidies everything older than the newest 8 scrap events; 'Let scraps pile up' (app preference, default on) is the off switch for the whole feature, keeping any card's existing desk in its file.
- Source: Deduced from U033 (18 Dec); workspace brief (auto tidy, off switch); workspace design §8, Q7: Automatic tidy option and a global off switch.
- Check: Switching off records nothing and draws no scraps; G13 empty desk is pixel-identical to today.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-204 · Fit zoom ignores scraps** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- The fit zoom does not change because of scraps; 'Show the whole desk' (View menu, broom menu, desk context menu) fits the card and all scraps.
- Source: Deduced from U033 (18 Dec); workspace design §7, Q3: The card stays big.
- Check: Fit view unchanged with scraps present.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-205 · Desk controls in the paper UI** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- The desk controls use the paper UI: a broom chip (a cut-paper hand brush on a torn tag) at the bottom left, shown only when there are scraps, click = Tidy up, with a keyboard-reachable menu; Edit and View menus and a desk right-click menu also offer the commands; a first-time paper note appears once per app for 6 s; the desk itself is decorative for assistive tech.
- Source: Deduced from U019 (18 Dec); U033 (18 Dec); workspace design §10: Physical paper UI; discoverable cleaning.
- Check: G11 UI tests.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.

**DOC-206 · 'Scraps in the picture' toggle** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Scraps are not in exports or captured photos by default; a per-card 'Scraps in the picture' toggle (Render tab, Camera > Table) turns the table on and widens the card framing margin so nearby scraps are in shot; surrounds without a table never show scraps.
- Source: Deduced from U004 (17 Dec); U033 (18 Dec); workspace brief (export and capture); workspace design §9; work log 7 §3 (workspace context: export choice): A clean finished photo by default; work-in-progress photos by choice.
- Check: G6 export with and without scraps; deterministic pixels.
- Evidence: build plan (design notes, not in repo) L6 (workspace: scraps, tidy-up). Missing: Design not final; no desk-scrap code in the app.
- Note: Glitter design also defers desk glitter in exports to this setting. The summary says only 'export choice'; exact wording is in the workspace design.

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
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec (commit 7c15595): `app/src/state/groupOps.ts` (every operation is one `updateProject` call, a refusal or no-op makes none, 53 tests incl. a random walk of 120 seeds x 24 steps over 14 operation kinds with the group invariants checked after every step), `groupUi.ts`, `groupTurn.ts`; Headless Edge `app/tests/ui/groups.mjs` (320 checks, real clicks, keys and a real mouse drag, Simple and All, six looks at 1440x900 and 1024x700). The canvas side (click narrowing, marquee, group transforms on the card) is part 4 (G3).

**DOC-213 · A group is an organising device, never a new kind of paper** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A group is not cut, printed, shaded, glued, built or given Height, and has no transform or opacity. The same pieces render the same pixels grouped or ungrouped, with the same visibility. Groups are not a layer kind (LAYER_KINDS and CARD_LAYER_KINDS stay equal).
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-03, GRP-22: pixel and export identity; source scan finds no groups in build, render, cut, glue, fonts.
- Evidence: Built and tested on 18 Dec (commits 37aa548 and d594393): `app/src/model/groups.ts`, `groupsHeal.ts`, `groupsOps.ts` with 153 group tests including an invariant fuzz of 3000 runs of 40 steps at depth 1 and 3; the engine reads group visibility and locks only through the memoised `groupIndex` (build, draw, hit test, idle builds; `app/src/engine/__tests__/groupsEngine.test.ts`, 7 of its 10 tests fail with the reads reverted), so a hidden or locked group is honoured by export and the working view too. Missing: the source scan that finds no group in build, render, cut, glue or fonts (GRP-22), and a pixel comparison of a grouped and an ungrouped card.

**DOC-214 · Groups are stored beside the flat layer list** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Project.groups is optional: { v: 1, list of { id, name, visible, locked }, parent map child to group }. Project.layers stays the only z-order, and the members of a group are always next to each other in it. The field is absent when there are no groups.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-01, GRP-02, GRP-06: types, byte-identical round trip of a card without groups, invariant fuzz.
- Evidence: Built and tested on 18 Dec (commits 37aa548 and d594393): `app/src/model/groups.ts`, `groupsHeal.ts`, `groupsOps.ts` with 153 group tests including an invariant fuzz of 3000 runs of 40 steps at depth 1 and 3. `Project.groups` is optional in `types.ts`, written to the file only when it has groups (never an empty set), and a card without groups loads without the key (`zip.test.ts`). Missing: the byte-identical round trip of every fixture and demo card (GRP-02).

**DOC-215 · Grouping and ungrouping change no render** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Grouping pieces that are next to each other, and ungrouping them, leaves the card pixel-identical and rebuilds no piece; only hiding a group changes pixels. Grouping pieces that are not next to each other gathers them at the topmost one, may change what covers what, and the status line says so.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-03, GRP-04, GRP-05: layer objects identical, buildKey identical, zero builds, sceneKey unchanged.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**DOC-216 · Group and Ungroup commands** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Group = Ctrl+G, Ungroup = Ctrl+Shift+G (Cmd on Mac), also in the Edit menu, both right-click menus and as Group them / Ungroup buttons on the Properties card. One piece may be grouped; a group that is already the whole pick cannot be grouped again. The new group takes the place of the topmost picked piece and the pieces stay picked.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: Scenario S1: each path makes exactly one undo step labelled Group 3 pieces; the keys swallow the browser find-next.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec (commit 7c15595): `app/src/state/groupOps.ts` (every operation is one `updateProject` call, a refusal or no-op makes none, 53 tests incl. a random walk of 120 seeds x 24 steps over 14 operation kinds with the group invariants checked after every step), `groupUi.ts`, `groupTurn.ts`: Group (Ctrl+G), Ungroup (Ctrl+Shift+G), the group card buttons and the right-click menu; Headless Edge `app/tests/ui/groups.mjs` (320 checks, real clicks, keys and a real mouse drag, Simple and All, six looks at 1440x900 and 1024x700). Missing: a Put in a group submenu and group icons in the menu (open question UI-G12 and UI-G13).

**DOC-217 · Nesting, groups of one and empty groups** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- First release: a group holds pieces, one level deep (one constant; nested groups up to 3 levels come in a second step). A group left with one piece stays, but a single piece cannot be grouped ("Pick two or more pieces to group them"). A group with no pieces never exists: the last piece leaving or being deleted removes it in the same step. A file with deeper nesting than the limit is flattened to it on opening.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-19: refusal at the limit, loader hoist, last-piece removal, one-piece refusal.
- Evidence: Built and tested on 18 Dec (commits 37aa548 and d594393): `app/src/model/groups.ts`, `groupsHeal.ts`, `groupsOps.ts` with 153 group tests including an invariant fuzz of 3000 runs of 40 steps at depth 1 and 3. The heal repairs empty groups, cycles, over-depth and non-contiguous members and is idempotent (same object when valid). Missing: nesting beyond one level is not exposed in the interface yet (first release is one level).

**DOC-218 · Hide and lock on a group are inherited** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A group has its own eye and lock. A piece is hidden when it or any group above it is hidden, and locked when it or any group above it is locked. Showing a group again never reveals a piece the person hid by hand. Ungroup and taking a piece out bake the group's state into the pieces so nothing changes look or becomes movable by surprise.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-03, GRP-09: depth-3 engine reads, hide then show restores flags, ungroup of a hidden or locked group.
- Evidence: Built and tested on 18 Dec (commits 37aa548 and d594393): `app/src/model/groups.ts`, `groupsHeal.ts`, `groupsOps.ts` with 153 group tests including an invariant fuzz of 3000 runs of 40 steps at depth 1 and 3. Effective hidden and locked flags come from `groupIndex` and are honoured by the engine (`groupsEngine.test.ts`: hidden and locked groups, `includeLocked`). Missing: the eye and lock controls on group rows, the baking on ungroup in the interface (the model operation is tested).

**DOC-219 · Moving, turning, scaling and flipping a group** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- These write each member's own transform exactly as a multi-selection does today, around the centre of the group's box; one drag is one undo step; a scale past +-13 % of the cut size re-cuts each piece once on release inside the same step. Flip group mirrors positions and flips pieces; tape and glue mirror exactly. Glue smears follow by position only, as in any multi-selection.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-14, GRP-15: baked results equal the multi-selection, flip twice is identity, D5 gate.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**DOC-220 · Picking groups on the card** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A click picks a grouped piece's group; a click without drag on a piece of the picked group picks that piece; double-click picks the piece itself and runs its usual action; Alt+click (Option on a Mac) picks just the piece; Shift+click adds or removes a whole group; a marquee picks whole groups (Alt held: pieces); Alt-drag copies a group. Pieces hidden by a group are not drawn or hit, and pieces locked by a group are not hit. A click on empty card inside a group's box deselects.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-29: canvas input matrix.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**DOC-221 · A picked group looks like one thing** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A picked group shows one box with the usual corner chips and brass pin, faint dashed outlines on its pieces and a 13 px paper tag with its name and piece count; a locked group shows no chips and a note. Hovering a grouped piece outlines the whole group.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-30: Overlay markup and headless screenshot.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**DOC-222 · A locked piece stays behind when its group moves** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Moving, nudging, turning, scaling or flipping a picked group moves its unlocked pieces and leaves locked ones where they are, with a status line ("2 locked pieces stayed"), as a plain multi-pick does today; a locked group is not moved at all. Deleting a picked group removes its unlocked pieces and leaves the locked ones in the group, and says so.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-16, GRP-31 (as amended by G3).
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**DOC-223 · The Layers list is a tree** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Groups appear as rows with a caret, indented children, the same eye and lock and an accent rail while open. The title count stays the number of pieces. A card without groups looks as today apart from larger hit boxes. Thumbnail piles for closed groups come in the second step.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-02, GRP-24, GRP-25: markup, geometry in six themes at 1440x900 and 1024x700.
- Evidence: Built on 18 Dec (commit 7c15595): `app/src/ui/panels/LayersPanel.tsx`, `GroupRow.tsx`, `treeCells.tsx`, `layersTree.css`, pure `treeKeys.ts`, `dropPlan.ts`, `treeWords.ts`. Static markup (`controlsA11y.test.tsx`, flat and grouped card) and headless Edge (the lane's check scripts, kept in the design notes, not in the repo; the repo test is `app/tests/ui/groups.mjs`): rows 50 px, name column 109 px flat, 82 px at level 0 and 72 px at level 1 of a card with groups, no horizontal overflow, 17 of 17 caret, eye and lock hit boxes 44 x 48 by real hit test, smallest text 13 px, in six looks at 1440x900 and 1024x700 at Simple and at All; a card without groups keeps today's list (54 of 54 checks of `look_layers.mjs`). Missing: thumbnail piles and the App look tilt (both deferred by G1), a numbered side-by-side of the flat card against the committed one.

**DOC-224 · Drag and drop of groups has a keyboard equal** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Rows can be dragged above, below or into a group, with a drop line showing where it lands; dropping a group into itself or past the depth limit is refused with a plain line. Alt+Shift+Right puts a piece in the group above and Alt+Shift+Left takes it out. Spring-open and auto-scroll while dragging come in the second step.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-28 dropPlan tests; GRP-27 keyboard path; scenario S3.
- Evidence: Built on 18 Dec (commit 7c15595): `dropPlan.ts` (pure; rehearses the model's own `applyMoveRelative`, so the list never promises a move the model refuses) with `dropPlan.test.ts` (every zone, the Card row, put in, take out, refusals with the model's words, no write to the project); the panel draws the 3 px line with its 9 px bead, the dashed outline and the chips `Put in “Snowman”`, `Take out of “Snowman”`, `Behind everything`; a refusal draws nothing, shows not-allowed and says why on the status line. Headless real-mouse drags (`check3.mjs`): in, out, to the Card row, a plain reorder, a group onto a group refused with `Groups cannot go inside groups yet. Ungroup first.`, Ctrl+Z puts a drop back (`Undid: Put “Glue smear” in “Group 1”`). Alt+Shift+Right and Left put in and take out with focus staying on the moved row. Missing: spring-open and auto-scroll while dragging (second step), the level pick while dragging (cut).

**DOC-225 · The Layers tree is keyboard- and screen-reader-complete** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- The list is a tree with levels (aria-level, posinset, setsize, expanded, selected), one tab stop, Up/Down/Left/Right/Home/End, Enter and Space to pick, F2 rename, H and L hide and lock, Delete, Ctrl+G and Ctrl+Shift+G, Shift+F10 menu. Eye and lock have the names Hide Snowman / Show Snowman.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-24, GRP-27: static markup, accessibility tree, keyboard-only scenario S4.
- Evidence: Built on 18 Dec (commit 7c15595): the list is always `role="tree"` named `Pieces and groups on the card`, flat `treeitem` rows with `aria-level`, `aria-posinset`, `aria-setsize`, `aria-expanded` (groups only) and `aria-selected`, one Tab stop (picked row, else the top row), the Card row outside the tree; eye and lock are named by the action (`Hide Snowman`) without `aria-pressed` (`controlsA11y.test.tsx`, rewritten from the listbox test). The key table `treeKeyAction` (`treeKeys.test.ts`, 56 cases with `dropPlan`): Up, Down, Home, End, Left and Right fold, Enter and Space pick (Ctrl adds, Shift ranges), F2, H, L, + and -, Delete, Ctrl+G, Ctrl+Shift+G, Alt+Shift+Right and Left; a row the mouse focused leaves the arrows to the card. Headless keyboard run (`check2.mjs`): all keys, rename by F2 and double-click (empty name restores `Group 1`), group, ungroup, put in, take out and delete leave focus on a visible row, one Tab stop (`check6.mjs`). Missing: the Shift+F10 menu (the list right-click menu is deferred), a screen-reader pass.

**DOC-226 · Group controls are at least 44 px with 13 px text and fit every theme** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Caret, eye, lock, Group them, Ungroup and the canvas chips have hit boxes of at least 44 x 44; all new text is at least 13 px; every colour is a theme token, so all six themes work; the name column never overflows.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-25: measured headless in six themes at two sizes.
- Evidence: The Layers tree part is built and measured on 18 Dec (commit 7c15595): caret (24 px glyph, hit box 44 x 48 leaning left), eye and lock (26 px glyph, 44 x 48) pass a real `elementFromPoint` hit test at all corners in six looks at 1440x900 and 1024x700, Simple and All; the tree's CSS (`layersTree.css`) has no blur, shadows with a blur of 0 only, colours only as theme tokens, text at 13 px or more, all checked by `layersTreeCss.test.ts`; every new control id is in `groupLevels.ts` (`groupLevels.test.ts`). Missing: Group them, Ungroup and the canvas chips (lanes C and G3).

**DOC-227 · Properties of a group** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A picked group shows a note card (name, piece count, composition, Ungroup), then the Paper, Cut and Glue sections acting on every piece in it (hidden and locked included) and a Position section with Turn left 15, Turn right 15 and Flip. Two or more units show "Group them". Width, Height, X, Y, Turn by and a relative Height (All settings) come in the second step.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-32: card, one undo step per edit with its label.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec (commit 7c15595): `app/src/state/groupOps.ts` (every operation is one `updateProject` call, a refusal or no-op makes none, 53 tests incl. a random walk of 120 seeds x 24 steps over 14 operation kinds with the group invariants checked after every step), `groupUi.ts`, `groupTurn.ts`; the group card in `app/src/ui/panels/GroupCard.tsx` (name, hide, lock, composition line, Position with Turn, Ungroup), 97 tests in five files; Headless Edge `app/tests/ui/groups.mjs` (320 checks, real clicks, keys and a real mouse drag, Simple and All, six looks at 1440x900 and 1024x700). Missing: group-wide paper, cut and glue changes (the card says plainly that changes apply to the pieces picked).

**DOC-228 · Delete, duplicate, copy and paste of groups** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Deleting a group removes it and its unlocked pieces in one undoable step (each piece counts as deleted, the group leaves no scrap; locked pieces stay and the line says so). Duplicating copies the whole group as a new group named "X copy" above the original; a loose piece duplicated from inside a group joins that group. Copy and paste carry whole groups with new ids.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-16, GRP-18.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec (commit 7c15595): `app/src/state/groupOps.ts` (every operation is one `updateProject` call, a refusal or no-op makes none, 53 tests incl. a random walk of 120 seeds x 24 steps over 14 operation kinds with the group invariants checked after every step), `groupUi.ts`, `groupTurn.ts`: delete, duplicate, copy, cut and paste of whole and partial groups, locked pieces stay, plain counts in the status line; Headless Edge `app/tests/ui/groups.mjs` (320 checks, real clicks, keys and a real mouse drag, Simple and All, six looks at 1440x900 and 1024x700). Missing: the paste of real OS clipboard files in the headless test, and the desk scrap report (no desk exists yet).

**DOC-229 · Open or closed is remembered per card in the browser** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A group is open when created. Closing one is remembered for that card in this browser, never saved in the file, never an undo step and never marks the card as changed.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-26: dirty, past and project unchanged; survives reload.
- Evidence: Built on 18 Dec: the store half is lane S (`state/groupUi.ts`, key `lp-closed:<card id>`); the panel half is lane L: the caret and Left and Right fold a group, a piece picked anywhere opens its closed groups (a picked whole group stays as it is) and scrolls its row into view, closing a group around the focused row moves focus to the group row. Headless (`check6.mjs`): closing changes neither `dirty` nor the undo count, the fold survives a reload. Missing: stale-id pruning is lane S's and only unit-tested.

**DOC-230 · Cards with groups save, reopen and repair** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- project.json gains the optional groups field with its own version v 1; project version stays 1. Opening normalises it: stale ids, empty groups, cycles, over-deep nesting, non-contiguous members, duplicate or odd ids are repaired without failing; a newer groups version opens ungrouped with a warning; old files open unchanged.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-08, GRP-21: fuzz and fixture round trips.
- Evidence: Saving and opening are built and tested on 18 Dec (commit d594393): `zip.ts` runs `normalizeGroups` on every load, so damaged or hostile groups (wrong types, duplicate ids, cycles, stale keys, a piece id used as a group id, an own `__proto__` key, a newer version) load repaired with one warning and never throw; undo and redo carry groups (`groupsStore.test.ts`); `setProject` repairs a recovered autosave. Missing: the headless file round trip with the real interface (scenario S9) and the saved history check (GRP-11).

**DOC-231 · Group steps are in saved history, autosave and crash restore** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Group, ungroup, rename, hide, lock and move-in steps are ordinary steps in the undo history saved in the file and in the autosave; restored snapshots equal the normalised snapshot; a crash restore keeps the groups.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-11: diff, validateStepNode, restoreHistory, autosave round trip.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**DOC-232 · One user action is one undo step with a plain label** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Group, ungroup, put in, take out, rename, hide, lock, delete, duplicate, flip, resize, turn and raise each make exactly one step with the label of the design (for example Group 3 pieces, Ungroup “Sleigh”, Hide group “Sleigh”); a group drag is one coalesced step; undo then redo restores groups and selection exactly.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-12.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec (commit 7c15595): `app/src/state/groupOps.ts` (every operation is one `updateProject` call, a refusal or no-op makes none, 53 tests incl. a random walk of 120 seeds x 24 steps over 14 operation kinds with the group invariants checked after every step), `groupUi.ts`, `groupTurn.ts`: exact undo labels per operation and one undo step per action, tested with undo and redo returning the same project objects; Headless Edge `app/tests/ui/groups.mjs` (320 checks, real clicks, keys and a real mouse drag, Simple and All, six looks at 1440x900 and 1024x700). Missing: the saved-history check (GRP-11).

**DOC-233 · Export honours group visibility only** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A hidden group's pieces are not exported; grouping changes nothing else in an export. Export, thumbnails and the harness read the same effective visibility inside Engine.renderInput.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-09: exportPng compared with the same pieces hidden individually.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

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
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Built on 18 Dec (commit 7c15595): every status line and tree word in `app/src/ui/panels/treeWords.ts` and `state/groupOps.ts` is plain; strings the design did not list are collected as open question UI-G14 for the owner to confirm or reword.

**DOC-237 · Group ids never disturb seeded ids** — *Partly met* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- A new group gets the next free "g_<n>" id from a counter, outside any recipe, so layer ids and seeds never shift: a ?ids=fixed run is identical with or without a group elsewhere, and the operations stay replay-safe.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: Test that an ungrouped project is bit-identical under ?ids=fixed after a group was added and removed.
- Evidence: The deterministic counter is built and tested on 18 Dec (`newGroupId` in `model/groups.ts`: the smallest unused "g_N" that is not a layer id, minted outside the recipe). Missing: the `?ids=fixed` pixel comparison of a card with and without a group elsewhere.

**DOC-238 · Glued pieces move as one inside a group** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- When a group is moved, turned, scaled or flipped, the pieces that change together are one rigid cluster: the mark recorder does not read it as members sliding off each other or peeling from their neighbours. Group flip is a flip of the cluster, not a replacement.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: Gate: group a glued pair, drag it, no peel event between them (named request to the mark job).
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**DOC-239 · Side handles and groups** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- The side handles work on a picked group only when every piece in it is turned by a multiple of 90 degrees (the stretch is exact there); otherwise only the corner handles show. A group scale clamps its factor once against the most restrictive piece so the shape holds, and re-cuts nothing until the mouse is released.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: Headless: rotated member hides the side handles; 20-member drag re-cuts nothing until release.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**DOC-240 · Project piece defaults are saved, undoable and checked on load** — *Designed* (owner: piece defaults build job) · deduced

- Project.pieceDefaults (skill, attachment type) is optional and never written empty; on load skill is clamped to 0..1 and an unknown attachment id is dropped; every change is one undo step, a slider drag coalesces into one.
- Source: Deduced from U065 (18 Dec): the project file must keep the owner's choice; no reader for older shapes is needed (no users yet).
- Check: zip round trip; garbage values repaired; a second pass of the normaliser returns the same object; an old project without the field is byte-identical after a save.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

**DOC-241 · A piece's look resolves: own value, then project default, then font, then style per kind, then style** — *Designed* (owner: piece defaults build job) · deduced

- The project default beats the style's per-kind values (a default of foam pads also reaches shapes in a style that uses another glue for shapes) and the font's suggestion; the panel and the builder use one shared rule, so the panel never shows what the builder does not use. With no defaults every look is unchanged.
- Source: Deduced from U065 (18 Dec): "default" must mean the same for every piece.
- Check: Parity fixture for every style x kind x overrides deep-equals the old look with no defaults; a precedence table test; a source scan finds no caller that passes only a style id without the project (or lists it on a commented allow-list).
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

**DOC-242 · Follow or custom is the piece's own stored value and nothing else** — *Designed* (owner: piece defaults build job) · deduced

- Custom means the piece stores the value; follow means it stores nothing. No new layer field, so every saved project keeps its meaning. A style switch and a change of default keep custom pieces; new pieces store no look and follow.
- Source: Deduced from U065 (18 Dec).
- Check: A unit test over the follow state of one, several and mixed selections; a new piece's look is empty.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

**DOC-243 · Changing a default rebuilds only the pieces that follow it** — *Designed* (owner: piece defaults build job) · deduced

- A piece's build key comes from its resolved look, so a changed default rebuilds the following pieces and leaves custom pieces and tape alone.
- Source: Deduced from U065 (18 Dec): dragging the default skill slider must stay responsive.
- Check: Headless on the demo card: build keys before and after; a render crop of a following piece differs, of a custom piece does not.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

## User interface (UI)

The app's own look and feel: a physical paper UI, animations, themes, slider direction and naming, and usability. 102 requirements (17 met, 10 partly met, 3 in progress, 57 designed, 8 standing rules, 7 superseded).

**UI-01 · Whole UI in cut-out paper style** — *Partly met* (owner: build order: L1-L3, UI design) · user

- The whole user interface, menus included, has the same cut-out paper styling as the cards.
- Source: U001, 17 Dec.
- Check: Menus, panels and controls look like cut paper, not like a stock app theme.
- Evidence: `app/src/ui/kit/index.tsx:1-10` (paper-craft conventions: PaperSheet, chip edges); `app/src/ui/theme/themes.ts:118-374` (edges, tape, textures per theme). Missing: Native select popup (`ui/kit/index.tsx:359`) and other native-looking controls remain; the full paper UI is in the UI design (build order L1-L3).
- Note: Extended by U019 (physically made UI).

**UI-02 · UI looks physically made** — *Designed* (owner: build order: L1-L3, UI design) · user

- The user interface looks physically made.
- Source: U019, 18 Dec.
- Check: Panels and controls look like real paper and card, with real shadows and edges.
- Evidence: `app/src/ui/kit/index.tsx:1-10` (current partial paper kit). Missing: Not built (the physical paper UI design is final).

**UI-03 · Buttons look like paper pieces** — *Designed* (owner: build order: L1-L3, UI design) · user

- All UI buttons look like real physical pieces of paper.
- Source: U019, 18 Dec. The user wrote 'pises': pieces.
- Check: Every button is drawn as a paper piece with an edge, thickness and shadow.
- Evidence: `app/src/ui/kit/index.tsx:1-10` (current partial paper kit). Missing: Not built (the physical paper UI design is final).

**UI-04 · Every control drawn as cut paper** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Every UI control (buttons, chips, tabs, fields, badges, toggles, sliders, tooltips, menus, dialogs, toasts, panels) is drawn as a cut piece of paper with a visible cut edge, a little thickness on its lower-right side, a paper texture and a shadow.
- Source: Deduced from U001 (17 Dec); U019 (18 Dec); UI design (physical paper UI) §0, §2 (design notes, not in repo): Concrete form of 'all UI buttons should look like real physical pieces of paper'.
- Check: Kit gallery snapshots (6 themes × craft levels) show paper edges, thickness and shadow on every control.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.
- Note: Owner: UI design (build order L1-L3).

**UI-05 · Hover lifts, press flattens the paper** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Hovering a control lifts its paper toward the viewer (shadow grows, 100 ms in, 140 ms out, never stepped) and pressing presses it flat (60 ms down, 140 ms up); selected controls are a different paper glued on with a tick.
- Source: Deduced from U019 (18 Dec); UI design §2.4: Physical feedback for paper buttons.
- Check: Interaction snapshots of hover, press and selected states.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-06 · Control boxes never move** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A control's box (its hit target and label) never moves, transforms or is filtered in any state or at any craft level; only the paper layer behind it moves.
- Source: Deduced from U019 (18 Dec); UI design §2.1 D1, §8 gate H1: Hover used to move the button box 1.5-5 px, making the pointer flicker at the edge.
- Check: Gate H1: control boxes identical within ±0.5 px at every craft level and state; source scan T5: no transform/filter on control boxes.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-07 · Labels barely move** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Label text never moves more than ±1 px across craft levels and states, and the paper under a label never moves more than 4.5 px.
- Source: Deduced from U019 (18 Dec); UI design §2.1, §8 gate H2: The UI must stay readable and stable at every skill.
- Check: Gate H2 rect measurements; contract checks every control size at every craft level.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-08 · Paper tilt and offset caps** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Paper tilt is capped per control size (≤ 4° for tiny controls down to 0.66° for wide ones), label tilt at 0.6° (hard cap 1°), paper offset at 1.5 px, chip edge amplitude at 5 px, scissor snip depth at 1.6 px and panel offset at 2.5 px.
- Source: Deduced from U019 (18 Dec); UI design §2.1, §5.5 CRAFT_LIMITS: Keeps the low-skill UI usable.
- Check: `craft.test.ts`: knobs capped.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-09 · Paper thickness constant in pixels** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Paper thickness, shadow and edge features of UI controls stay a constant size in CSS px whatever the control's size.
- Source: Deduced from U026 (18 Dec); UI design §2.2; UI design context ADDED NOTE scale: Physical features keep their physical size, as with card pieces.
- Check: Paper classes define thickness in px; large and small buttons show the same edge size.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-10 · Desk text sits on paper slips** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Text that sits directly on the desk (e.g. status texts) is always placed on a paper slip.
- Source: Deduced from U019 (18 Dec); UI design §2.6: Paper everywhere, and cork desk text failed contrast.
- Check: Flat-sweep review: no text directly on desk texture.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-11 · Paper listbox replaces the native select** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- The native select popup is replaced by a paper listbox with full keyboard parity (open with Alt+Down/Enter/Space, arrows, Home/End, type-ahead, Esc, Tab commits); the OS colour picker, scrollbars and file dialogs stay native.
- Source: Deduced from U019 (18 Dec); UI design §2.5, §2.8: Paper everywhere the app can draw it.
- Check: Interaction test I5.
- Evidence: `app/src/ui/kit/index.tsx:359` (Select still uses the native &lt;select>). Missing: Not built.

**UI-12 · Layer rows as paper slips** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Layer rows become keyboard-reachable paper slips in a multi-select listbox (arrows, Shift, Ctrl, Space).
- Source: Deduced from U001 (17 Dec); U019 (18 Dec); UI design §2.6: Layer rows were translucent rectangles not reachable by keyboard.
- Check: Interaction test I5 layer list listbox.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-13 · Accessible cut-paper switch** — *Met* (owner: none) · deduced

- The kit gains a cut-paper Switch control (a slot cut in card with a sliding paper tab, accent tint when on) that is accessible: role=switch, aria-checked, visible label, focus ring, Space/Enter toggle, and no motion under prefers-reduced-motion.
- Source: Deduced from U019 (18 Dec); U039 (18 Dec); render defaults design §D Kit Switch: The render toggle needs a switch in the physical-paper kit style.
- Check: `Switch.test.tsx` markup checks; KitGallery entry.
- Evidence: `app/src/ui/kit/Switch.tsx:34-56` is a native `<button type=button role=switch aria-checked>` with a visible label, optional aria-label and aria-keyshortcuts (Space and Enter toggle by native activation); `app/src/ui/kit/switch.css:60-61` tints the track with the accent when on, `:104` is the focus-visible ring, `:112-115` removes the transitions under prefers-reduced-motion; the slot and sliding paper tab are drawn in the same file. `app/src/ui/kit/Switch.test.tsx` (7 tests: role, aria-checked, label in name, shortcut, disabled, click toggles, kit index export) passes; the KitGallery entry is `app/src/ui/kit/KitGallery.tsx` (Render, Small, Disabled). Committed in 0f93b40.
- Note: Checked 18 Dec: Motion and focus-ring styling are CSS only; there is no DOM test (no jsdom). On is to the right as on any switch, not a messy-to-neat control.

**UI-14 · Ticket-strip segmented control** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Small tab-like choices (e.g. the Dry fit / Stuck down / For keeps mode chip) use a 'ticket strip' segmented control whose segments fold only at the perforation and whose active ticket is pressed flat.
- Source: Deduced from U016 (18 Dec); UI design §2.5, §13: Physical metaphor for segmented choices.
- Check: Segmented component in the kit gallery.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-15 · Toasts peel off, never crumple** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Toasts are dismissed by peeling, never crumpling; crumpling is reserved for deleting pieces.
- Source: Deduced from U019 (18 Dec); UI design §12 Q9, §13: Keeps the delete language distinct.
- Check: Toast exit animation review.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-16 · Choice of UI themes** — *Met* · user

- The user can choose between several UI styles (themes).
- Source: U001, 17 Dec.
- Check: A setting switches the UI between at least two paper-craft styles.
- Evidence: `app/src/ui/theme/themes.ts` (six themes); `app/src/state/store.ts:111`.

**UI-17 · Six UI themes, kraft by default** — *Met* · deduced

- Six UI themes ship: kraft, construction, newsprint, holiday, midnight and corkboard, with kraft as the default.
- Source: Deduced from work log 1 §3; work log 2 §3: U001: 'UI can have different styles to choose between'.
- Check: Theme menu lists six themes; a fresh profile starts in kraft.
- Evidence: `app/src/ui/theme/themes.ts` (kraft, construction, newsprint, holiday, midnight, corkboard); `app/src/state/store.ts:111` (default 'kraft').

**UI-18 · Each theme has its own craft** — *Met* · deduced

- Each of the six UI themes has its own paper craft: kraft (cut, masking tape), construction (cut, clear tape), newsprint (cut/torn, clear tape, toner speckle), holiday (deckle edges, washi), midnight (torn, silver tape), corkboard (push pins instead of tape).
- Source: Deduced from U001 (17 Dec); UI design §2.7: 'UI can have different styles to choose between as well.'
- Check: Snapshots in all six themes.
- Evidence: `app/src/ui/theme/themes.ts:118-120` kraft, :170-172 construction, :221-223 newsprint, :271-273 holiday, :321-323 midnight, :372-374 corkboard.

**UI-19 · The UI theme persists** — *Met* · deduced

- The chosen UI theme persists between sessions.
- Source: Deduced from work log 1 §3 (localStorage ui-theme): Basic usability.
- Check: Switch theme, reload: the theme is kept.
- Evidence: `app/src/state/store.ts:111` (initialTheme reads localStorage 'ui-theme'), :223 (setItem).

**UI-20 · Logo legible in every theme** — *Met* · deduced

- The Gluesday logo reads correctly in every UI theme (no letter misreads, e.g. 'l' as '1').
- Source: Deduced from work log 4 §3-4 (logo seed 186): The first logo seed read as 'G1uesday' in newsprint.
- Check: Screenshot grid of the logo in all six themes.
- Evidence: `app/src/ui/kit/index.tsx:685-693` (APP_NAME, APP_LOGO_SEED 186 chosen for legibility).

**UI-21 · Desk follows the theme without a table** — *Met* · deduced

- When the card's own table is hidden, the desk under the card follows the UI theme: kraft and construction show a cutting mat, newsprint none, holiday linen, midnight felt, corkboard a kraft desk.
- Source: Deduced from work log 3 §5 item (b); work log 4 §3: Round-2 reviewer finding; keeps the workspace consistent with the theme.
- Check: Switch themes with the table off: the desk surface changes accordingly.
- Evidence: `app/src/ui/viewport/Viewport.tsx:844-853` (VIEWPORT_DESK per theme); `app/src/render/Renderer.ts:625`.
- Note: Done in commit 03cfbc7.

**UI-22 · UI look preferences stored locally** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- UI look preferences are stored locally with a version field and one normalising entry point, and nothing about the UI look is saved in card files or autosave records.
- Source: Deduced from U022 (18 Dec); UI design §5.1, Compatibility to add later: Migration seam for later; the UI look is derived, not card data.
- Check: normalizeUiLookPrefs tests (defaults, clamps, unknown version).
- Evidence: `app/src/state/store.ts:111,223` (theme kept in localStorage 'ui-theme', not in card files). Missing: No version field and no single normalising entry point for UI prefs.

**UI-23 · Quick tab-change animation** — *Designed* (owner: build order: L1-L3, UI design) · user

- Changing tabs plays a quick animation.
- Source: U019, 18 Dec.
- Check: Switching tabs plays a short paper-like transition (well under half a second) that does not slow down work.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-24 · Tabs as index dividers** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- The right panel is a box of index dividers: each tab is a divider card with a flag at a fixed position; clicking a flag pulls that divider forward over the others in about 200 ms (≤ 250 ms), animating only transform and opacity.
- Source: Deduced from U019 (18 Dec); UI design §3.1, §3.3: Concrete form of 'changing tabs should have a quick animation'.
- Check: Gate M1 tab swap ≤ 250 ms; V3 frozen-frame snapshots.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-25 · Tab animation feel by skill** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Tab changes animate quickly as paper (about 180-260 ms: the old tab drops 2-4 px and its shadow shrinks, the new tab rises 4-6 px), stepped and wobbly at low skill and smoothly eased at high skill; a paper button presses down in under 100 ms.
- Source: Deduced from U019 (18 Dec); `references/24-paper-motion-and-ui/NOTES.md` §5 motion cue table: U019 asks for a quick tab animation and a UI that looks more professional at higher skill.
- Check: Measure tab and button timings in a recording at each skill level.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.
- Note: Starting values; the UI design sets the final timings.

**UI-26 · Tab flags never move** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Tab flags sit in five fixed slots and never change width or position when the active tab changes.
- Source: Deduced from U019 (18 Dec); UI design §3.1 D9, §8 gate H4: The tab row reflowed 25 px on every switch.
- Check: Gate H4: flag rects identical across tab changes.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-27 · Prewarmed tabs open fast** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Switching to a prewarmed tab shows its first frame within 50 ms, keeps later frames ≤ 25 ms and stays at ≥ 55 fps; right-panel panes stay mounted and are prewarmed in idle time.
- Source: Deduced from U019 (18 Dec); UI design §3.2, §8 gate P1: Render tab took 170 ms to mount on first visit.
- Check: Gate P1 trace for all 20 tab pairs.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-28 · Panes keep their scroll position** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Each right-panel pane keeps its scroll position when you switch away and back.
- Source: Deduced from UI design §3.2: Persistent panes should feel like real pages.
- Check: Interaction test I2.
- Evidence: `app/src/ui/panels/RightPanel.tsx:136-149` (only the active pane is mounted, so scroll position is lost today). Missing: Not built; tabs have only hover/active transitions today.

**UI-29 · Tab selection immediate for keyboard** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Tab selection updates immediately for keyboard and screen-reader users; the outgoing pane is inert from the start of the swap, and focus inside it moves to the new tab flag.
- Source: Deduced from UI design §3.2, §3.4: Animation must not delay or confuse focus.
- Check: I1 checks no inert left on the front pane and focus on the active flag.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-30 · Rapid tab switching behaves** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Rapid tab switching behaves sensibly: a new switch during a swap finishes the running one first, clicking back before 60 % of a swap reverses it, switches less than 90 ms apart snap without animation, and at most two pages are ever visible.
- Source: Deduced from UI design §3.5: Quick animations must never queue or lag behind input.
- Check: Interaction test I1 (five flags in 300 ms).
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-31 · Paper enter and exit for overlays** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Every overlay has a paper-physical enter and exit animation: menus are torn off a notepad and slapped down, submenus slide from under the sheet, dialogs drop onto the desk and get taped, tooltips are sticky notes, toasts are slips stuck on and peeled off, sections fold away.
- Source: Deduced from U019 (18 Dec); UI design §4.2 motion table: One motion language for the physical UI; there were no exit animations before.
- Check: Motion table in code; snapshots of overlays in and out.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-32 · Animation durations same at every craft** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- UI animation durations are the same at every craft level (only easing, stepping, overshoot and wobble change), with every 'in' animation ≤ 260 ms and every 'out' ≤ 180 ms.
- Source: Deduced from U019 (18 Dec); UI design §4.2, §8 gates M2-M3: Quick, never sluggish, at every skill.
- Check: `craft.test.ts` motion table limits.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-33 · Closing overlays are inert** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- An overlay that is closing is inert and returns focus at once; re-opening it during its exit reverses the exit.
- Source: Deduced from UI design §4.1: Exit animations must not trap focus or input.
- Check: Interaction test I7.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-34 · Skill-change UI animation looks good** — *Designed* (owner: build order: L1-L3, UI design) · user

- The animation between UI skill looks looks good.
- Source: U019, 18 Dec.
- Check: Changing skill animates the UI change smoothly, with no flicker or jumps.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-35 · Skill change as a paper wave** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Changing skill animates the UI as a wave: each piece lifts, is re-cut in a few snips (scissors going down, knife going up), straightens and settles; tape is peeled off or pressed on; big sheets get a snip-sweep to their new outline; the pointer changes once at the midpoint.
- Source: Deduced from U019 (18 Dec); UI design §6.1: 'Work on the animation for changing between those to look good.'
- Check: Craft wave screen recording and V-snapshots.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-36 · Skill wave duration** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A skill-change wave lasts clamp(220 + 520 × |change|, 220, 700) ms and spreads out from where the change was made (the released fader or clicked chip).
- Source: Deduced from U019 (18 Dec); UI design §6.2; contact design §7 hint: Bigger skill changes take a little longer; origin ties cause and effect.
- Check: `craft.test.ts` planner duration checks.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.
- Note: Reduced-motion handling belongs to the UI design.

**UI-37 · Skill change events throttled** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Skill change events are throttled and timed for animation: drag events at most one per 50 ms with no geometry change, one release event whose transition starts 150 ms after pointer-up and never moves the focused control, animated changes for stops, presets, resets, style, new card, undo and redo, and a snap on load.
- Source: Deduced from contact design §7 events; contact design §11.4 M6: Serves U019 ('work on the animation for changing between those to look good').
- Check: Gate M6 `makerSignal.test.ts`.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-38 · Only looks follow during a drag** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- While the skill fader is being dragged, only non-geometric looks follow live (ink mottle, handling marks, shadow unevenness, rest lift; at most 20 updates per second); edges, tape, outlines and the pointer change once on release.
- Source: Deduced from UI design §6.4: Live feedback without constant re-cutting.
- Check: Drag the master fader: no geometry change until release.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-39 · Waves never stack** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A new skill change during a running wave never stacks animations: pieces jump to the running wave's end and one new wave starts from there.
- Source: Deduced from UI design §6.5: Nothing accumulates; at most one wave.
- Check: Interrupted-wave traces.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-40 · Opening a card applies craft instantly** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Opening a card applies its UI craft instantly (no wave).
- Source: Deduced from UI design §6.6: Loading is not a change the user made.
- Check: Open a card at a different skill: UI snaps.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built; tabs have only hover/active transitions today.

**UI-41 · Less motion setting** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- One 'Less motion' app setting, also on when the system prefers reduced motion, turns every UI animation into an instant change or a fade of at most 90-100 ms (tabs, menus, context menu, dialogs, toasts, notes, pulses, craft changes); end states never depend on motion.
- Source: Deduced from UI design §4.3, §3.7, §6.6; UI design context Rules (accessibility); render defaults design §D Motion; `references/24-paper-motion-and-ui/NOTES.md` §5 (reduced motion); uidesign brief, accessibility (design notes, not in repo): Menus, toasts and pulses ignored reduced motion before.
- Check: Interaction test I4: no animation longer than 100 ms with reduced motion.
- Evidence: `app/src/ui/kit/kit.css:1149` (prefers-reduced-motion respected). Missing: No in-app 'Less motion' setting.
- Note: Also stated in the UI design.

**UI-42 · Visible keyboard focus** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Keyboard focus shows as a contrasting double paper mat behind the control, with at least 3:1 contrast against every surface in all six themes.
- Source: Deduced from UI design §2.4 D10, §8 gate A2: Theme focus colours alone reached only 1.06-3.0:1 on their worst surface.
- Check: `contrast.test.ts` focus ring per surface; V6 snapshots.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-43 · Disabled controls stay readable** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Disabled controls look like faded, unglued paper with labels still at ≥ 3:1 contrast (no opacity on the label).
- Source: Deduced from UI design §2.4, §8 gate A3: Accessible disabled state in the paper language.
- Check: Source scan T6; contrast test.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-44 · Forced-colours mode** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Under forced-colours (high contrast) mode the paper layers are hidden and system outlines and system cursors are used.
- Source: Deduced from UI design §2.4, §7.7: Respect OS high-contrast settings.
- Check: Playwright forced-colors emulation I6.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: No forced-colors CSS today.

**UI-45 · Label contrast of 4.5:1** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Every label pair has at least 4.5:1 contrast in all six themes, even at the worst-case marker ink mottle of low craft; labels on accent and danger papers are never mottled.
- Source: Deduced from UI design §8 gate A1, contrast fixes: Skill-driven messy lettering must not break readability.
- Check: `contrast.test.ts` across themes and craft.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.
- Note: Includes fixes: darker kraft soft ink, midnight key tags, corkboard desk text moved onto slips.

**UI-46 · Hit targets at least 24 px** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Every migrated control has a hit target of at least 24 × 24 CSS px.
- Source: Deduced from UI design §5.5: WCAG 2.5.8 target size.
- Check: Playwright rect measurement.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**UI-47 · Warm-up overlay while compiling** — *Met* · deduced

- While shaders compile, the app shows a warm-up overlay or status instead of a frozen or blank canvas.
- Source: Deduced from work log 2 §7 (round 2 ui: warm-up overlay): First launch compile takes seconds.
- Check: Cold launch screenshot shows the warm-up indicator.
- Evidence: `app/src/ui/viewport/EngineStatus.tsx:3,85-104` (warm-up overlay).

**UI-49 · Keep control names when flipping** — *Met* · user

- Keep each control's own name (e.g. Wonkiness) and only flip its direction; do not rename controls to 'Neatness' and similar.
- Source: U043, 18 Dec (also: standing-rules note neat-on-the-right). 'I preferred the name wonkeyness'. The shown number is still the amount the name describes; end labels show the direction.
- Check: Controls are labelled Wonkiness, Roughness, Wrinkles, Mess, Lifted edges, Handling marks, with neat on the right.
- Evidence: commit 91908a1 (keep slider names, flip direction); `app/src/ui/panels/KindProps.tsx:229` (Wonkiness keeps its name).
- Note: Reverses the developer's renaming, not an earlier user request. Replaces: UI-50 (Flipped sliders renamed to neatness). U064 (18 Dec) withdrew only the direction half of this rule: names are still kept; the direction now follows the title (UI-96).

**UI-55 · Skill faders low-left to high-right** — *Standing rule* · deduced

- Skill-type faders (the mixer channels, Tidiness, Pressed, Spread) store skill directly, so more is neater with no flip, and every mixer fader runs low skill (left/bottom) to high skill (right/top).
- Source: Deduced from U014 (18 Dec); U042 (18 Dec); build order: build_plan D4: Consistent direction with the master Skill slider.
- Check: `labels.test.ts` checks every mixer fader's ends run low → high skill.
- Evidence: build plan (design notes, not in repo) D4 (skill-type faders store skill, no flip).
- Note: Enforced in the ui-mixer role (W3) and its labels test. U064: titles of skill faders name the skill (for example "Cutting skill") so that right = more still matches the title (UI-96).

**UI-56 · Skill faders read 'up = more skilled'** — *Standing rule* · deduced

- Every skill fader reads 'up = more skilled', no fader is labelled with a bare quantity noun, and no two visible sliders share a noun with opposite directions.
- Source: Deduced from contact design §6.2 labels (CR-07, CR-18); contact design §11.4 M10: Serves U014 (U042's neat-on-the-right direction was withdrawn by U064).
- Check: Gate M10 label scan (`labels.test.ts`) over StylePanel and LookSections.
- Evidence: build plan (design notes, not in repo) D4; `ui/__tests__/labels.test.ts` planned in W3.
- Note: Test not written yet. U064: the "up = more skilled" reading stays; it is the skill case of UI-96.

**UI-58 · Gluing fader end labels** — *Designed* (owner: build order: ui-mixer, W3) · deduced

- The Gluing fader's ends read 'Gloopy or skimpy' (left) and 'Just right' (right).
- Source: Deduced from build order: build_plan D4: Too little glue is as unskilled as too much; 'dry' clashes with glue states.
- Check: Mixer UI shows these end labels.
- Evidence: contact design (design notes, not in repo) (ui-mixer brief). Missing: Not built.
- Note: Replaces: UI-57 (Gluing fader 'Gloopy or dry'); contact design O24 'Gloopy or dry ↔ Just right'.

**UI-59 · Per-piece glue section labels** — *Designed* (owner: build order: ui-mixer, W3) · deduced

- The per-piece Glue section shows 'Glue used: A dab ↔ Lots', 'Pressed: Lightly ↔ Firmly' and 'Spread: Blotchy ↔ Even' (tape: 'Rubbed down'); Pressed and Spread are hidden for loose pieces, foam pads and hot glue.
- Source: Deduced from contact design §6.4; contact design §6.6: Serves U014 per piece (U042's neat-on-the-right direction was withdrawn by U064).
- Check: LookSections screenshot and label test.
- Evidence: contact design (design notes, not in repo) (ui-mixer brief). Missing: Not built.

**UI-60 · Slider labels never use mode names** — *Standing rule* · deduced

- No slider label equals an editing-mode name ('Dry fit', 'Stuck down', 'For keeps').
- Source: Deduced from build order: build_plan D4; build order: review_changes C10: A slider called 'Stuck down' would be confused with the mode.
- Check: `ui/__tests__/labels.test.ts` fails on any slider label equal to a mode name.
- Evidence: build plan (design notes, not in repo) D4: `labels.test.ts` (ui-mixer, W3) checks no slider label equals a mode name.
- Note: Test not written yet; no mode names exist in the UI today.

**UI-61 · Margin slider labels** — *Met* · deduced

- The margin slider shows a tick at 0, end labels 'Into the subject' and 'Wide border', and reads 'on the outline', 'x mm into the subject' or 'x mm around the subject' with a true minus sign.
- Source: Deduced from work log 8 §3 (commit 347829b): Makes negative margins understandable (U038).
- Check: Screenshot and aria text of the margin slider.
- Evidence: `app/src/ui/panels/LookSections.tsx:136-148` (tick at 0, 'Into the subject'/'Wide border'); `app/src/model/cutTools.ts:22-31` (formatMarginMm: true minus sign, 'on the outline'); commit 347829b.

**UI-62 · Scissors hole hint updated** — *Met* (owner: none) · deduced

- The UI hint about scissors and holes reflects that skilled scissor users cut holes (not 'Scissors rarely cut holes').
- Source: Deduced from U041 (18 Dec); realistic-cutting brief Holes; work log 8 §7 item 2 (scissors hand-over): The hint would contradict the new behaviour.
- Check: LookSections hole hint text updated (developer edit).
- Evidence: `app/src/ui/panels/LookSections.tsx:94-105` holeChipHints: for scissors "Cuts out every hole the way this hand would: a slit in from the edge, a fold, or a poke with the tip"; "Auto" says holes stay filled only for a tool that cannot cut them. The old "Scissors rarely cut holes" text is gone. Commit 7437b8b.
- Note: Checked 18 Dec: Done in the UI follow-up commit.

**UI-63 · Plain laser and die descriptions** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- Laser and die tool descriptions use plain words and no brand names (e.g. laser: 'Cut by a laser beam: razor-sharp detail, browned edges and a little smoke. Skill is how well the machine was set up.').
- Source: Deduced from U030 (18 Dec); print-adjust brief Decisions in force (no brand names); laser design §1.2: Standing no-brand rule; tool must explain itself.
- Check: Self-test checks strings against a brand list.
- Evidence: `app/src/model/cutTools.ts:11` ('Die / laser cut', plain words, no brand). Missing: No separate laser and die tools with their own plain descriptions yet.

**UI-64 · Laser and die controls at every skill** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The laser and die controls appear in the cutting mat and look panel for every skill (9 tool chips: one row in the cutting mat, 3 × 3 in the look panel), with the laser's margin hint mentioning the kerf and the Re-cut button giving a new smoke direction and artefact placement.
- Source: Deduced from U034 (18 Dec); laser design §8: No gating; UI fits the new tool.
- Check: Gate L17 no gating; UI screenshot.
- Evidence: `app/src/model/cutTools.ts:11` (one combined die/laser tool today); build plan (design notes, not in repo) L4 (printadjust laser). Missing: Nine tool chips, kerf hint and Re-cut wording not built.

**UI-65 · Card maker section layout** — *Designed* (owner: build order: ui-mixer, W3) · deduced

- The Card maker section lives in the Style tab: six 38 px channel strips plus a 52 px master (280 px, 140 px travel), falling back to horizontal sliders below 280 px, rendering in all six UI themes.
- Source: Deduced from contact design §6.6 (D17); contact design brief ui-mixer: Serves U014 (mixing desk) and U001 (cut-paper UI themes).
- Check: Screenshots of the desk in all six themes at 280 px and the fallback below.
- Evidence: contact design (design notes, not in repo) (ui-mixer brief). Missing: Card maker section not built.
- Note: Widths need revisiting once the Materials channel is added.

**UI-66 · Skill faders are accessible** — *Designed* (owner: build order: ui-mixer, W3) · deduced

- The skill faders are accessible: vertical range inputs with aria-orientation and aria-valuetext (for example 'Pressing: Weekend crafter, 0.50, 0.20 above overall'), ↑↓ ±0.01, PgUp/PgDn to the next stop, and Home/End.
- Source: Deduced from contact design §6.6 kit Fader: Serves U014 with keyboard and screen-reader use.
- Check: `Fader.test.tsx`: aria attributes and keys.
- Evidence: contact design (design notes, not in repo) (ui-mixer brief). Missing: Card maker section not built.

**UI-67 · Maker desk geometry fixed** — *Designed* (owner: build order: ui-mixer, W3) · deduced

- The Card maker desk's tracks, caps and hit targets never move or resize with the skill-driven UI look; only its surface finish may follow the skill, and a dragged fader cap stays within 1 px of the pointer at every skill level.
- Source: Deduced from contact design §6.6 (CR-16); contact design open questions O30; contact design §11.4 M6; build order: build_plan D13 (contact O30): Serves U019 (UI changes with skill) without breaking U014's mixer.
- Check: Gate M6 UI part.
- Evidence: contact design (design notes, not in repo) (ui-mixer brief). Missing: Card maker section not built.
- Note: UI_SKILL_GEOMETRY_EXCLUDED. The UI design also keeps the desk geometry fixed (build plan O30).

**UI-68 · Render tab works in all themes** — *Partly met* (owner: UI usability job) · deduced

- The render tab works in all six UI themes and its tab bar fits in 340 px.
- Source: Deduced from paper design brief_ui: UI standing rules applied to the U004/U006 render tab.
- Check: Screenshots per theme at 340 px.
- Evidence: `app/src/ui/panels/RightPanel.tsx:122` (Render tab exists). Missing: No recorded check in all six themes and no 340 px tab-bar fit check.

**UI-69 · Every theme clicked through** — *Standing rule* · deduced

- Every UI theme gets a full click-through test with screenshots.
- Source: Deduced from work log 2 §7 (round 2 ui); work log 6 §5 (shots in kraft and midnight): Themes change every control's look; each must stay usable.
- Check: Screenshot set covering menus, panels and dialogs in all six themes.
- Evidence: build plan (design notes, not in repo) §7 step 9 (screenshots in all 6 themes); `app/tests/project/screens.mjs:24`. Missing: `screens.mjs` leaves corkboard out of its default theme list.
- Note: Enforcement gap: the default run covers only five themes.

**UI-70 · Test the UI for mistakes and usability** — *Standing rule* (owner: every UI change, UI-72) · user

- The UI is tested for mistakes and usability as a standing practice: every UI change is exercised in the running app, not only reviewed in code.
- Source: U053, 18 Dec. 'You should also be testing the UI for mistakes and usability' (U053).
- Check: Every UI change has a recorded usability pass in the running app, with its findings fixed or listed.
- Evidence: build-order decision 21 (design notes, not in repo); the UI usability audit and its deferred fixes, commits 077b66a and 7437b8b, every lane driven in headless Edge; later UI changes checked the same way (commit 163f34d).
- Note: Standing rule. Owner: the UI usability job. How: UI-71, run in every wave (UI-72). Every UI change is driven in headless Edge before hand-over.

**UI-71 · Headless usability pass** — *Partly met* (owner: every wave: usability pass (UI-72)) · deduced

- Before any UI change is handed off, a headless usability pass drives the real app (playwright, in a separate browser profile, never the user's own browser pane) and checks console errors, controls that do nothing or the wrong thing, clipped or overlapping text at 1024×700, 1440×900 and 1920×1080 in every UI theme, skill names (five levels only) and original control names, neat-on-the-right, units and hint text, undo for every edit, and keyboard and aria labels.
- Source: Deduced from U053 (18 Dec); build-order decision 21; print-adjust brief ADDED REQUIREMENT usability (design notes, not in repo): Concrete checklist for 'test the UI for mistakes and usability'.
- Check: Each wave hand-over includes the usability pass report with these checks.
- Evidence: Every UI lane of the usability audit and its deferred fixes drove the running app in headless Edge (menus and dialogs 16 of 16 checks, viewport and history 40 of 40, five more lane scripts, and lead checks of the Layers keys, the New card question, error toasts, the log viewer and the wheel zoom 13 of 13); commits 077b66a, 7437b8b, 163f34d. Missing: the check scripts live in design notes, not in the repo, and the full regression run was not repeated after the deferred fixes.
- Note: Same ADDED REQUIREMENT appears in every running design brief.

**UI-72 · Every wave runs the usability pass** — *Standing rule* · deduced

- Every implementation wave's gates include the headless usability pass.
- Source: Deduced from U053 (18 Dec); build-order decision 21: Usability must be checked continuously, not once.
- Check: Wave verification routine lists the usability pass.
- Evidence: build-order decision 21 (design notes, not in repo). Missing: Build plan §7 does not list the usability pass as a step yet.
- Note: Enforced by the developer at each wave.

**UI-73 · Higher-impact settings placed higher** — *Partly met* (owner: every wave: usability pass (UI-72)) · user

- Within each panel and section, settings with a higher impact on the result are placed higher than lower-impact, fine-tuning settings.
- Source: U053, 18 Dec. 'Settings that have a higher impact should be placed higher' (U053).
- Check: An audit of every panel finds no low-impact control placed above a higher-impact one.
- Evidence: Panels reordered by measured impact: Render tab (Presets, Mood, Camera, Lights, Paper, Room; `sceneOrder.test.tsx`, 16 tests), piece Properties (`propsOrder.test.tsx`), Letter colours (`letterColorsOrder.test.tsx`), Style tab (`styleOrder.test.tsx`), cutting mat (Margin above Skill); commits 077b66a, 7437b8b. Missing: the open question UI-A2 (Position first?) and every control later waves add (the Width and Height fields, Simple interface levels) still has to be placed by this rule.
- Note: Owner: the UI usability job. Ordering rule: UI-74.

**UI-74 · Settings ordered by measured impact** — *Partly met* (owner: every wave: usability pass (UI-72)) · deduced

- In every panel and section, settings are ordered by measured impact: the visual change from default to min and max, weighed by how often it is needed; low-impact fine-tuning goes lower or into a collapsed 'Fine-tuning' group.
- Source: Deduced from U053 (18 Dec); build-order decision 21; print-adjust brief ADDED REQUIREMENT usability: Concrete form of 'settings that have a higher impact should be placed higher'.
- Check: Impact measurements per control; panel order matches; ui-usability audit list applied.
- Evidence: The audit measured the change from default to minimum and maximum per control for the audited panels and the orders are pinned by `sceneOrder`, `propsOrder`, `letterColorsOrder` and `styleOrder` tests. Missing: the impact table is in design notes, not in the repo; the only fold for low-impact controls is the Render tab "More" group; new controls are not measured yet.
- Note: A UI-wide 'ui-usability' audit job reorders existing panels; design jobs keep new controls consistent with the rule.

### Superseded in UI

- **UI-50 · Flipped sliders renamed to neatness** (deduced) — superseded by UI-49. Was: Flipped messy-to-neat sliders get new names describing neatness. Source: work log 8 §3 (commit 18d768e). Note: Superseded by U043 ('I prefered the name wonkeyness'): names kept, only direction flipped (commit 91908a1).
- **UI-57 · Gluing fader 'Gloopy or dry'** (deduced) — superseded by UI-58. Was: The Gluing fader runs 'Gloopy or dry' (left/bottom) to 'Just right' (right/top) and Pressing 'Patted on' to 'Pressed flat'. Source: contact design §6.2 labels; contact design open questions O24.
- **UI-48 · Neat end on the right** (user) — superseded by UI-96. Was: Every control that runs from messy to neat puts the neat end on the right (or at the top of a vertical fader). Source: U042, 18 Dec. 'same applies to everything else'. It matches the skill slider (low left, high right). Plain amounts with no neat end keep 'more = right'. Note: Withdrawn by U064 (18 Dec): the owner was wrong about the direction; a slider must match what its title says (right = more of it). See UI-96.
- **UI-51 · Messy-to-neat end labels** (deduced) — superseded by UI-96. Was: Messy-to-neat sliders keep their names and show end labels with neat on the right: Wonkiness 'Ransom note'/'Neat', Roughness 'Ragged'/'Clean', Wrinkles 'Crumpled'/'Flat', Mess 'Messy'/'Neat', Lifted edges 'Curling up'/'Flat', Handling marks 'Well-loved'/'Pristine'. Source: Deduced from work log 8 §3 (commit 91908a1): Implements U042 and U043 with concrete end labels. Note: Withdrawn by U064: the end labels now read low to high of the title (Roughness Clean/Ragged, Wonkiness Neat/Ransom note, Wrinkles Flat/Crumpled, Mess Neat/Messy, Lifted edges Flat/Curling up, Handling marks Pristine/Well-loved).
- **UI-52 · Flipped thumb shows the named amount** (deduced) — superseded by UI-96. Was: For every messy-to-neat control whose model stores the messy amount, the thumb sits at 1 − amount, the end labels show the direction (e.g. Ransom note → Neat), and the number and spoken value are still the amount the control's name describes. Source: Deduced from U042 (18 Dec); U043 (18 Dec); build order: build_plan D4; build order: integration context CORRECTION; work log 8 §3; standing-rules note neat-on-the-right; standing-rules note neat-on-the-right: Implements 'neat on the right' while keeping the user's preferred names (Wonkiness etc.). Note: Withdrawn by U064: the thumb sits at the stored amount again (no 1 minus amount), so the thumb, the number and the spoken value agree.
- **UI-53 · Plain amounts are not flipped** (deduced) — superseded by UI-96. Was: Plain amounts with no neat end (Age, Paper texture, Amount, Wear, Glow, Reflections, Colour bleed, Tracking, Scan lines, Phosphor mask, Room light) are not flipped. Source: Deduced from U042 (18 Dec); build order: build_plan D4; build order: wave-1 capture-B brief amendment 4: The rule applies only to careless↔careful scales. Note: No longer needed: every slider now has more on the right, flipped or not.
- **UI-54 · New controls follow neat-on-the-right** (deduced) — superseded by UI-96. Was: Every new control in every later design (skill mixer faders, Tidiness, glitter spread, scrap amount, delete roughness, adjustment sliders, capture sliders) follows messy-left/neat-right and keeps a natural, playful name. Source: Deduced from U042 (18 Dec); U043 (18 Dec); build order: integration context ADDED RULE; build order: build_plan D4: The user said 'same applies to everything else'. Note: Replaced by the new standing rule in UI-96: every new control has the right end mean more of what its title says.

**UI-75 · Mouse-wheel zoom glides and is not abrupt** — *Met* (owner: none) · user

- One wheel notch zooms about 10% (it was 16%), the zoom glides to its target in about 70 ms instead of jumping, a fast spin adds up, the point under the pointer stays still, Fit and dragging the view take over from a glide, and a sideways wheel or Shift + wheel pans. The cut-out mat uses the same step.
- Source: U057, 18 Dec. 'The zooming with mouse wheel is also behaving a bit weird.' (U057, second paragraph). The user did not say what felt wrong; the facts that were measured and the changes are in the evidence.
- Check: Headless wheel check: step, glide, anchor, burst, limits, Fit, pan; unit tests of the steps.
- Evidence: `app/src/ui/viewport/wheelZoom.ts`, `viewActions.ts` (`zoomSmoothBy`), the wheel handler in `Viewport.tsx`, `MatCanvas.tsx`; tests `wheelZoom.test.ts` (8) and a 13-check headless run (glide only moves one way, 10.5% per notch, no drift of the point under the pointer, five notches add up, limits 0.03 and 8, Fit during a glide, sideways and Shift pan, drag pan, no console errors); commit 163f34d.
- Note: Before the change: 16% per notch, no easing, no drift, no frame cost and no visible pop, and no sideways handling. OPEN_QUESTIONS UI-A4 asks what felt odd if it still does.

**UI-76 · A Simple / All settings switch** — *Met* · user

- A switch labelled "All settings" sits in the menu bar, next to undo, redo, save and export. Off shows Simple (the main settings only); on shows every setting. The same choice is in the View menu.
- Source: U055, 18 Dec. "You should also make a simplified UI option so it's not so overwhelming with all the configuration options to start with" (U055).
- Check: Headless: the switch is in the bar at 900, 1024, 1179 and 1440 px in all six themes, role=switch, name "All settings", at least 44 px high, keyboard usable.
- Evidence: `app/src/ui/level/LevelSwitch.tsx` mounted first in `.pk-quick` of `ui/menus/MenuBar.tsx`, the View menu item `levelMenuItem` in `ui/menus/actions.ts`; kit Switch has a 44 px `lg` size. The bar stays one row at 900, 1024, 1179 and 1440 px in all six looks, with a short and a 69-character card name. The off switch was faint (tab against slot 1.05 to 1.37:1), so the slot is now deeper when off (`ui/kit/switch.css`): 3.6 to 4.4:1 in all six looks (measured, screenshots looked at). Checked 18 Dec: `app/tests/ui/level.mjs` in headless Edge (87 passed, 0 failed, 14 skipped for gates that wait for the surfaces); tsc clean; vitest of `src/ui` passes (527 tests); crash and round-trip scripts pass.
- Note: Words users see: "Simple" and "All settings"; the word "level" is never shown. The panels do not hide anything yet (UI-79, UI-80); until the surfaces declare levels the switch only changes its own state.

**UI-77 · Simple is the first-run default and belongs to the user, not the card** — *Met* · deduced

- A new user starts in Simple. The choice is remembered on this computer like the app look, is never saved in a card, autosave or undo, never marks the card as changed, has a version field, and survives blocked storage.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md).
- Check: Headless: fresh profile is Simple; reload keeps the choice; undo, History, dirty and the saved file are unchanged by toggling; storage that throws still loads.
- Evidence: `ui/level/levelPrefs.ts` (`gluesday.ui.level`, versioned, `?level=simple|all` per session, never read from `?ids=fixed`), `levelStore.ts`. A fresh profile starts in Simple and writes nothing; reload keeps All; garbage or blocked storage falls back to Simple without console errors; seven toggles left past, future, dirty, selection, theme and the project object unchanged. Checked 18 Dec: `app/tests/ui/level.mjs` in headless Edge (87 passed, 0 failed, 14 skipped for gates that wait for the surfaces); tsc clean; vitest of `src/ui` passes (527 tests); crash and round-trip scripts pass.
- Note: If every localStorage call throws, the whole app stops at module load in `state/store.ts` (before this work); only the level key being blocked is handled.

**UI-78 · Hidden settings keep their values; the picture never changes** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- Switching between Simple and All settings never changes a pixel of the card. A hidden setting keeps its value and still shapes the card, the export and the cut. Nothing is removed or locked.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), rule 1.
- Check: Capture the card before and after toggling with a hidden setting changed: pixel-identical; a value set in All still reaches Generate, Export and the cut after switching to Simple.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-79 · Every control declares what Simple does with it** — *In progress* (owner: Simple interface job, phase S2 (surface sweep)) · deduced

- Every setting and section declares one of three values: simple (always shown), more (hidden until its section chip is opened) or all (only in All settings). Once every surface is done the declaration is required: a missing one fails the type check and a coverage test names the control.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 3 and 4.
- Check: Unit tests of the tier table and the components; the coverage test renders every surface at both levels.
- Evidence: The kit is built and tested (`ui/level/`: tier table `levels.ts`, `Setting`, `LevelScope`, `LevelRoot`, `MoreSettings` chip, footnote, `PeekLink`, budgets; 11 baseline cases prove an undeclared Section renders byte-identical markup). No surface declares levels yet, so the coverage test warns "no fixture yet" for all 31 surfaces and runs in warn mode. Missing: the declarations (phase S2) and the switch from warn to fail.

**UI-80 · A "more settings" chip in every section that hides settings** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- A section that hides at least two settings ends in a 44 px paper chip: "3 more settings" (one setting is shown instead of a chip). Opening it shows the section's extra rows in their normal order; it says "Fewer settings" when open. Opening is for this session only. Sections with nothing basic (Lights, Paper, Room) show a header and the chip.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 3.
- Check: Unit tests of wording, singular and plural, accessible names and the at-least-two rule; headless open and close.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-81 · A footnote says what Simple hides** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- At the end of each panel one quiet line names the hidden sections ("Not shown here: Glue and Height.") and says when a few more settings are only in All settings, with a button "Show all settings". Nothing is shown when nothing is hidden.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 3.
- Check: Exact strings in unit tests (section 3 of the design); absent when nothing is hidden.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-82 · Hidden but changed settings are never invisible** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- On a piece, a hidden setting that differs from the style is counted by the chip ("3 more settings, 1 changed") and can be opened. On the Render tab and the card section the chip says the section differs from the style (the code has no per-setting baseline there). "Reset to style" on a section also resets its hidden values and its hint says so. No toast, banner or dialog.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 5 and amendment A2.
- Check: Headless: change a hidden piece setting, see the count, open it, reset.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.
- Note: Per-setting baselines for the scene and the card are a later item.

**UI-83 · State and explanations are never hidden** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- A hidden control whose state is not the default stays visible: the lock on a locked layer, the options of the active tool, the button of a hidden tool while it is active. A note that explains a visible control (Warmth disabled by the white balance, the Lights note when a camera replaces the lights) is shown with its owner and links to the hidden setting.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 3 and amendment A4.
- Check: Headless: lock a layer, activate a hidden tool, choose a camera that sets the white balance; each stays explained.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-84 · Menus, right-click menus, tabs and bars stay complete** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- All menus, context menus, tabs, the tool strip, the status bar and the view bar show everything at both levels. They are the safety net for settings hidden in the panels (Flip, Straighten, New wobble, Lock, Hide, Copy and Cut stay in the right-click menu), and menu accelerators work at both levels. Menu items have no level.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 10.
- Check: Every menu command and context-menu row present at both levels; MenuItem has no level field.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-85 · What Simple shows for each kind of piece** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- Simple Properties at most: photo 11, lettering 13, paper shape 7, tape 6, glue smear 4, several pieces 9 settings, in the same order as All settings. Skill with its five stops is shown for every piece. "Printed on" (the paper material) is shown for every kind. Height and Position details (X, Y, Flip, Straighten) are behind the chip or All.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 7 and amendments A3, A9, A10.
- Check: Coverage test per kind with budget ceilings; order tests at both levels.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-86 · What Simple shows on Render, Style, Assets and References** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- Render at most 12 (presets, mood, warmth, exposure, camera look with its first rows), Style 7, Assets 7, References 4; Lights, Paper and Room are a header plus chip. The Camera and Room "More..." folds stay as they are in All settings; the chip exists only in Simple.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 7 and amendments A5, A9.
- Check: Coverage test and budgets; headless at 1440x900 and 1024x700.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-87 · What Simple shows in dialogs** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- Every dialog keeps its required inputs in Simple and folds its extras behind one chip: New card 7, Export 7 (size behind the chip, with a recap line), Make a picture with AI 9, Cutting mat 18 (of 50), References 6, About 3 (it stays identical at both levels), Save as 4. Values set in All still reach the request or file.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 7 and amendment A14.
- Check: Coverage test; unit tests that hidden values reach the Generate request and the export.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-88 · M switches between Simple and All settings** — *Met* · deduced

- The key M flips the choice (not while typing, with Ctrl, Alt or Meta, or while any dialog, the AI status dialog, the log viewer or the lightbox is open). It is listed in the keyboard help and announced to screen readers ("Simple: showing the main settings.").
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 2 and amendment A8.
- Check: Unit tests of both modal paths; headless live-region text.
- Evidence: `ui/viewport/shortcuts.ts` (M ignored while typing, with Ctrl, Alt, Meta or Shift, on a held key, when `ui.dialog` or `useMenuUi.local` is open), `ui/level/wording.ts` (one source for the key, the menu label and the hint); M and the View item write "Simple: showing the main settings." or "All settings: showing every setting." to the status line; focus never falls to the body. Also fixed a latent bug: with a piece selected, Esc in the AI status dialog deselected the piece and Delete, R and tool keys reached the card behind the dialog. Checked 18 Dec: `app/tests/ui/level.mjs` in headless Edge (87 passed, 0 failed, 14 skipped for gates that wait for the surfaces); tsc clean; vitest of `src/ui` passes (527 tests); crash and round-trip scripts pass.
- Note: The About keyboard list does not have the M row yet (another lane can import `LEVEL_KEY` and `LEVEL_KEY_HELP`).

**UI-89 · The first card can be made in Simple without the switch** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- A first-time user can make, style, save and export a card in Simple: new card, add a photo (cut out on the mat), add lettering, move and resize, card colour and picture, change the style, save, export and group, without ever turning on All settings.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 8.
- Check: A headless first-card script at 1440x900 and 1024x700 that fails if it ever needs the switch.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-90 · Simple is not a skill gate** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- The Simple set is the same for all five skill levels and is not tied to a skill name, and the skill ladder is never gated by it. Skill is always shown.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), rule 1; U023, U038 (no gating).
- Check: A test that the Simple set is identical for the five names and that the level store never imports the skill model.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-91 · The switch and chip are cut paper in every theme and accessible** — *Partly met* (owner: Simple interface job, phase S2 (surface sweep)) · deduced

- The switch and the chip use only the theme colours and hand-cut outlines, work in all six themes and with less motion, are at least 44 px high with text of at least 13 px, have names that start with their visible words, a visible focus ring, text contrast of at least 4.5:1, and focus never falls to the page when the thing under it disappears.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 11 and amendments A7, A15.
- Check: Headless: one screenshot per theme (looked at), contrast computed from styles, focus checks.
- Evidence: The switch: 14 px label, ink against panel 7.4 to 14.7:1, a 2 px dashed focus ring, Space and Enter, tab reaches it in 8 presses, tab against slot at least 3.6:1 off and 3.4:1 on, screenshots of on and off in all six looks looked at. The chip, footnote and peek link: 48 of 48 checks in a headless harness page (44 px chip, text at least 13 px, contrast above 4.5:1 in six looks, focus repair, scroll kept within 2 px). Missing: the chip has not been seen in the live panels yet (no surface declares levels), and the harness is not in the repo.

**UI-92 · Every new control declares its Simple level** — *Standing rule* (owner: every wave) · deduced

- From the first commit, every new setting, section or dialog row says whether it is simple, more or all: required inputs and an active tool's options are simple; polish controls are more; maintenance and pro controls are all; never simple by accident. A simple control is never disabled by a hidden control.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 13.
- Check: Type check and the coverage test; every later wave brief carries the sentence.
- Evidence: Section 13 of docs/SIMPLE_INTERFACE.md has the wording for the briefs.

**UI-93 · The audit and e2e scripts keep testing every setting** — *Partly met* (owner: Simple interface job, phase S2 (surface sweep)) · deduced

- The existing headless scripts and audits still see the full interface (they pass the documented ?level=all parameter or an init script), new scripts run in Simple and All settings, and product code never reads ?ids=fixed to decide the level.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), amendment A6.
- Check: level.mjs plus crash.mjs and roundtrip.mjs pass.
- Evidence: `app/tests/ui/level.mjs` (new, permanent): gates G1, G7, G10, G11, G12 and G15 run for real, 87 checks pass; the other gates are named functions that print SKIP with a reason (G2, G3, G4, G6, G8, G9, G13, G14, G17, G18, G19 and the panel parts of G10 to G12). The existing scripts open at All settings: `crash.mjs`, `roundtrip.mjs`, `screens.mjs`, `blurgate.mjs` and `scripts/cut-usability.mjs` pass `level=all`; the audit kit's launch takes a level option (default All). A real regression was fixed in `blurgate.mjs`: the menu bar switch is now the first role=switch, so its Render-view selectors use `.vp-render-switch`. Missing: the skipped gates become real as each surface lands; the level.mjs probe counts every `[data-level]` element and so counts the unrelated `data-level` attribute of the light-evenness note in the Render tab; the audit kit's own smoke test has 2 stale expectations (the old Wrinkles direction, the Room fold).

**UI-94 · Side bars and the work surface use different textures** — *Met* (owner: the zoom, mat and table job must keep every work surface out of the paper texture family) · user

- The backgrounds of the side panels and bars (right panel and tabs, tool strip, menu bar, status bar) never use the same texture as the work surface the card lies on, in every app look.
- Source: U060, 18 Dec. "can you check the background of the side bars. It has to be a different texture from the work surfice".
- Check: Headless screenshots of all six app looks with the demo card: the bar and panel textures differ clearly from the mat and the table; a test that lists each theme's panel texture and the work surface texture and fails when they are the same.
- Evidence: Built on 18 Dec (`docs/SIDEBAR_LEVEL.md`): each bar is a kit `PaperSheet` board cut from the paper texture family (kraft fibre, construction, newsprint, cardstock, dark, aged), while the work surface is always the desk or surface family (wood, cutting mat, toner, linen, felt, cork, kraft desk, none), so the two sets never intersect. `app/src/ui/theme/__tests__/boards.test.ts` fails when a look's board texture is a surface kind or its board colour equals its desk colour. Seen in headless screenshots of all six looks at 1440x900 and 1024x700 and all 36 look and surface pairs at 25 % size. Before this, Construction Paper, Holiday, Midnight and Corkboard shared a material with the surface.
- Note: The zoom design's lane N5 (a new construction chrome texture, device-density chrome tiles, a viewport inner-edge shadow) is dropped because the boards cover the bars (`docs/SIDEBAR_LEVEL.md`); the family test must be extended when the new mat and table surfaces land.

**UI-95 · The side bars sit clearly on a different level from the work surface** — *Met* (owner: the zoom, mat and table job keeps the boards over any new table) · user

- The left tool strip and the right panel read as separate paper layers lying above the work surface, in every app look: a visible edge and a cast shadow onto the surface (the same light direction as the rest of the app), so the bars and the work surface are visually separated at a glance. Nothing about the layout, the 44 px targets or the work surface width changes.
- Source: U063, 18 Dec. "the side bars also need to be clearly on a different level from the rest of the background so they are visually seperated".
- Check: Headless screenshots in all six app looks at 1440x900 and 1024x700 (looked at); a measured luminance or shadow step along the bar edge; reduced-motion and contrast checks; every existing UI test still passes.
- Evidence: Built on 18 Dec (`docs/SIDEBAR_LEVEL.md`): a coloured board per look with a cut, torn or deckled inner edge, a lighter paper rim, a hard 1 px underside line and the kit's soft cast shadow onto the surface, reaching 4 px (8 px on the torn looks) over the work surface and 12 px under the menu and status bars. Measured in the real app: 96 layout rectangles identical before and after in all six looks at both sizes, tools still 44x44, no console errors; the luminance step to the surface rose in kraft (1.31 to 1.64), construction (1.56 to 1.76), midnight (1.10 to 1.22) and corkboard (1.32 to 1.79) and the surface darkens next to the left bar edge by 0.43 to 0.63 instead of 0.07 to 0.13. Weakest pairs: Kraft over the kraft-desk surface (1.19) and Midnight over felt (1.22), legible through the rim and shadow; listed as a limit, and the owner can review them.

**UI-96 · A slider's right end means more of what its title says** — *In progress* · user

- Every slider runs from less to more of what its title names: the thumb sits at the stored amount (no 1 minus amount), the number and the spoken value are that same amount, and the end labels read low to high of the title. Wonkiness: Neat to Ransom note; Roughness: Clean to Ragged; Wrinkles: Flat to Crumpled; Mess: Neat to Messy; Lifted edges: Flat to Curling up; Handling marks: Pristine to Well-loved; Age: New to Old. Skill-type sliders already agree (more skill to the right) and their titles name the skill. Names stay (Wonkiness and so on). Every new control follows the rule.
- Source: U064, 18 Dec. "I was wrong about the direction for the sliders. They need to match what the title says." This withdraws the neat-on-the-right rule of U042 (UI-48, UI-51 to UI-54, TXT-14, now superseded); U043 (keep the names) still stands.
- Check: A source scan of every slider (in the slider knob tests) finds no `1 -` value except the four sliders whose title names the inverse of the stored field (Evenness, JPEG quality, Depth of field, Colour sensitivity), and every slider's end labels read low to high of its title; the headless direction script drives Wonkiness, Roughness, Wrinkles, Mess, Lifted edges and Handling marks to both ends and checks the stored amount rises to the right; screenshots of the sliders in all six looks.
- Evidence: Done on 18 Dec for the six obvious sliders: Wonkiness (`ui/panels/KindProps.tsx`), Roughness, Wrinkles, Mess and Lifted edges (`ui/panels/LookSections.tsx`), card Wrinkles (`ui/panels/StylePanel.tsx`) and Handling marks (`ui/panels/scene/ScenePanel.tsx`); `pctFlip` and `pctFlipText` removed from `ui/panels/format.ts`; tests updated (`styleOrder`, `uiTextPanels`). Evenness and JPEG quality already read like their titles (right = more even, right = better quality) and are kept. A headless Edge check (18 Dec, 16 checks, all pass) confirms end labels low to high, the thumb equals the stored amount, and dragging right raises it. Missing: the full audit of every other slider (for example Dot size, whose right end is finer dots, and the scene, capture and mat sliders) is part of the slider design job. The `1 -` source scan is written (18 Dec, `ui/kit/thumbFx.test.tsx`: the four mirrored sliders are one array, MIRRORED_SLIDERS; it also reads the capture sliders in `captureUi.ts`).

**UI-97 · The slider button shows the effect it controls** — *In progress* (owner: slider knob build job) · user

- The slider's button (the thumb or knob) is itself changed by the setting as it moves, live: a Wonkiness button tilts and jitters more, a Roughness button gets a more ragged edge, a Wrinkles button crumples, a Mess button smears glue, a Lifted edges button curls, a Blur button blurs, a Warmth or colour button takes the colour, an Age button yellows, a Shadow button casts a longer shadow, and so on. It never changes the button's hit box (44 px target), the layout, or the keyboard focus ring.
- Source: U064, 18 Dec. "It would also be great if the effect the slider controls is applied to the slider button itself as it's moved."
- Check: Screenshots of the button at minimum, middle and maximum for every slider (the three differ measurably); the effect follows the pointer on every frame without layout work; Less motion setting respected; works in all six app looks and at every App look (wobble) level.
- Evidence: Designed and prototyped on 18 Dec (`docs/SLIDERS.md`): a custom `.pk-knob` paper chip with a gold brad over a transparent native thumb, 18 effect kinds for about 40 slider meanings, contact sheets in all six looks looked at, a real drag, keyboard and focus check, layout identical (0 differences over 15 sliders), about +1.3 ms per frame for the dragged knob at 60 fps. Kit built on 18 Dec (lane K): `ui/kit/thumbFx.ts` (18 kinds, 42 meanings in `THUMB_FX`), `ui/kit/thumbFx.css`, the Slider's required `fx` prop and its `.pk-knob` after the input, the old native thumb paint deleted from `kit.css` (the thumb is transparent and still 22 by 22), the Warmth track declared once as `--k-track` in `scene.css`, a "Slider knobs" block in the kit gallery (every key at 0, 0.5 and 1). Checked in headless Edge: a real drag, a click on the track, Home, End, arrows and page keys, an upright round focus ring on a torn knob, hover and press, disabled, Less motion (transition off), forced colours, no console errors; every effect looked at at minimum, middle and maximum in kraft and midnight (and the other four looks); slider and input rectangles and the panel scroll heights identical before and after (0 differences over 41 sliders, Style, Render and Properties); drag cost 0.24 ms per frame on average and 0.6 ms at worst over the 42 meanings, 60 fps. Missing: the production sliders do not name their `fx` yet (45 call sites fail the compiler and the source scan until the call-site lane lands), so in the app they draw the plain chip.

**UI-98 · Every slider has a button effect or a stated reason for none** — *Standing rule* (owner: every wave) · deduced

- Each slider is registered with the effect its button shows, or with a one-line reason that none fits (for example a slider whose value has no visible meaning). A test fails when a slider has neither, so new sliders cannot skip it.
- Source: Deduced from U064 (18 Dec): "the effect the slider controls is applied to the slider button itself".
- Check: A registry test lists every Slider id and its effect or reason; a new slider without one fails the test.
- Evidence: Designed on 18 Dec (`docs/SLIDERS.md`): a required `fx` prop on Slider (a key of the `THUMB_FX` registry), a registry-versus-CSS test, a markup test, and a source scan of every `<Slider` that fails one without a valid `fx` (run against the repo today it reported 48 of 48 sliders). Built on 18 Dec (lane K) in `ui/kit/thumbFx.test.tsx`: the registry-versus-CSS test (every kind and mode has CSS, every kind is used), the polygon test, the markup test (the knob after one input, `aria-hidden`), the native-thumb test, and the source scan, which fails today on the 45 production call sites that have no `fx` yet (the call-site lane fixes them). Missing: the call sites.

**UI-99 · The Style tab sets the default skill level and attachment type for every piece** — *Designed* (owner: piece defaults build job) · user

- The Style tab has a section for the defaults of every piece: the skill level (the five-level ladder) and the attachment type (what the piece is stuck down with: glue stick, white glue, hot glue, foam pads, tape...). Every piece follows them unless it has its own value. A style switch keeps them.
- Source: U065, 18 Dec. "in the style section I want to be able to set default attachment type and skill level and for each of the layer I can choose between following the default setting or a custom one".
- Check: Headless: set the default skill and the default attachment in the Style tab; pieces that follow change, pieces with their own value and tape do not; undo restores; the section exists in all six app looks at 1440x900 and 1024x700.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

**UI-100 · Each piece chooses between following the default and a custom value** — *Designed* (owner: piece defaults build job) · user

- For skill and for attachment type, every piece has an explicit choice: Follow default or Custom. A custom value stays when the default changes (also when it equals the default today); Follow puts the default back. Several selected pieces show the common state, or none when they differ.
- Source: U065, 18 Dec. "in the style section I want to be able to set default attachment type and skill level and for each of the layer I can choose between following the default setting or a custom one".
- Check: Chips named and in the Tab order; touching the control while following switches to Custom in one undo step; Follow clears the stored value; mixed selection shows no chip; the line under the chip names the default and its value.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

**UI-101 · The card can use a custom picture chosen from the computer** — *Designed* (owner: piece defaults build job) · user

- In the Style tab, "The card" has a Choose a picture button that opens the file picker; the chosen file is added to the project and printed on the card (undoable), with a thumbnail and name, Choose again and Remove.
- Source: U066, 18 Dec. "for the card, I want to be able to choose a custom picture as an option".
- Check: Headless with a real generated PNG: the picture appears on the card and in the library, undo removes the print, a non-picture file shows a message, cancelling changes nothing, the saved project contains the file and reloads with it.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

**UI-102 · The Style tab shows how many pieces have their own value and can make them follow** — *Designed* (owner: piece defaults build job) · deduced

- Under each default the Style tab says how many pieces have their own value ("3 pieces have their own skill") and offers "make them follow", which clears that one field on every piece in one undo step; the line is absent when no piece has its own value.
- Source: Deduced from U065 (18 Dec): without it a changed default seems to do nothing for pieces with their own values, and there is no bulk way back.
- Check: Headless: counts equal the demo card's own values; the button changes only that field; undo restores.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

## References, research and explainer (REF)

Reference photos (real vs rendered, where they live, kept in projects), research, and the explainer site. 49 requirements (35 met, 1 partly met, 4 designed, 1 not started, 8 standing rules).

**REF-01 · Research cutting and collect references** — *Met* · user

- Do extensive research on cutting styles and collect plenty of reference photos for them.
- Source: U001, 17 Dec. 'Do a ton of research and find plenty of reference photos'.
- Check: The references folder holds many cutting-style photos with a manifest and notes, and a research summary exists.
- Evidence: `references/01-scissors-cuts` .. 05-folds-creases (`manifest.json` + `NOTES.md`; about 235 entries); `references/research/PAPER_MECHANICS.md` §3-5; commits c5f5aa5, bc5554f.

**REF-02 · Glue reference photos** — *Met* · user

- Collect a large set of reference photos or footage of glue effects.
- Source: U001, 17 Dec. 'Again look for a ton of reference footage'.
- Check: The references folder has a glue set with a manifest and notes.
- Evidence: `references/06-glue-adhesives` (36 entries), 22-layer-contact-glue-soak (52), 23-peel-residue-marks (34).

**REF-03 · Paper-type reference photos** — *Met* · user

- Download plenty of reference photos of the paper types.
- Source: U001, 17 Dec.
- Check: The references folder has a paper-types set with a manifest and notes.
- Evidence: `references/08-paper-types` (53 entries), 18-special-papers-materials (72).
- Note: Refined by U006 (photos of plain paper, not only paper art).

**REF-04 · Plain-paper reference photos** — *Met* · user

- Material references include photos of plain paper (macro textures, backlit sheets, paper on tables, worn and crumpled paper, special papers), not only paper-cut art.
- Source: U006, 17 Dec. Folders 14-18 hold these.
- Check: Folders 14-18 exist with ground-truth plain-paper photos.
- Evidence: `references/14-paper-macro-textures`, 15-paper-light-transport, 16-paper-on-tables-lighting, 17-paper-wear-deformation, 18-special-papers-materials.

**REF-05 · Tell the user where references are** — *Met* · user

- Tell the user where the reference photos are stored so they can review them.
- Source: U001, 17 Dec (also: work log 1 §7; work log 6 §7; work log 7 §7; work log 8 §7). Answers U001's 'Let me know where you place the reference photos'.
- Check: The user has been told the references folder and its gallery page, and the README points there.
- Evidence: the user was told on 17 Dec (the `references\` folders, the `references\index.html` gallery and `references\research\`), and again on 18 Dec; `README.md:34-35` points there too. The final report will repeat the locations (NFR-034).
- Note: Pending. Also recorded as: "The final report tells the user where the references are: `references/01-27` folders, `references/index.html`, `references/research/` and the in-app Refs tab." Leftover.

**REF-06 · Reference folder layout** — *Met* · deduced

- Reference photos live in references/&lt;NN-topic>/ folders, each with a `manifest.json` and `NOTES.md`.
- Source: Deduced from work log 1 §7; work log 2 §3: Organises U001's 'ton of reference photos' for review.
- Check: Every `references/NN-*` folder has both files.
- Evidence: `references/01..27` each have `manifest.json` and `NOTES.md` (26 uses glitter/ and stickers/ subfolders).
- Note: Folders 01-21 committed; 22-23 committed (6ec7084); 24-27 from design jobs pending.

**REF-07 · Real vs rendered labels** — *Met* · user

- Reference images are labelled as real photos or scans versus rendered or illustrated images.
- Source: U005, 17 Dec.
- Check: Every reference manifest entry has a capture label (photo, scan, render, illustration...), and the gallery shows it.
- Evidence: manifest field capture on every entry; `references/index.html:53-151` (real/render badges); commit 03cfbc7.

**REF-08 · Manifest fields and capture labels** — *Met* · deduced

- Every reference image's manifest entry records title, description, source page, image URL, licence, author, capture type (photo, scan, photo-composite, render, digital-illustration, ai-generated, screenshot) and realism use (ground-truth or mood-only), and the gallery shows the label.
- Source: Deduced from U005 (17 Dec); work log 3 §2 (manifest schema); work log 3 §2, §5 (reference audit): Standing-rules note references-real-vs-rendered defines the fields.
- Check: Every `manifest.json` entry has capture and realism_use; gallery 'Unlabelled' count is 0.
- Evidence: every manifest entry in `references/01-27` has file, subtopic, title, description, source_page, image_url, license, author, capture, realism_use, capture_note.

**REF-09 · Disputed labels default to mood-only** — *Met* · deduced

- Disputed capture labels default to mood-only.
- Source: Deduced from work log 3 §5 (reference audit): When unsure whether an image is real, don't calibrate realism on it.
- Check: Entries with capture_disputed have realism_use mood-only.
- Evidence: the 3 disputed entries have realism_use mood-only; `references/index.html:53-151` (disputed handling).

**REF-10 · Calibrate on real photos only** — *Standing rule* · deduced

- Realism is calibrated only on real photos or scans marked ground-truth; never on renders, digital illustrations, composites, screenshots or mood-only images.
- Source: Deduced from U005 (17 Dec); U006 (17 Dec); standing-rules note references-real-vs-rendered; `PAPER_MECHANICS.md` (calibration rule); `RENDER_REALISM.md` (labels); work log 3 §7; standing-rules note references-real-vs-rendered; build order: build_plan W5 realism-a gates, §3.1; build order: wave-1 tests-gates T1 brief; mark design §6.3; mark design open questions Q6; paper design plan §0; paper design review checklist; contact design header; contact design §11 'Targets move only with a photo measurement': U005 asks to differentiate rendered from real photos; the reason is to calibrate only on reality.
- Check: All gate photos are tagged ground-truth (review check: 32 of 32).
- Evidence: manifest field realism_use; `references/index.html` calibration filter; `references/research/RENDER_REALISM.md` §6 (gates against named ground truth).
- Note: Standing rule. Standing-rules note: real vs rendered references. A home photo shoot is proposed for fresh residue, a wet slide and a dent (C2, C8, C11). Also recorded as: "Contact, glue and edge realism are calibrated only on real photos and scans (capture photo or scan, realism_use ground-truth); targets move only with a photo measurement, and NC/ND-licensed photos are measured on local crops that are never reproduced." Each design brief names its calibration photos; the developer checks at each wave.

**REF-11 · Visual checks against real photos** — *Standing rule* · deduced

- Every realism effect is checked visually against real reference photos at 100 % and at viewport zoom, and numeric realism gates are measured only against ground-truth photos at equal px/mm in linear light.
- Source: Deduced from U001 (17 Dec); U005 (17 Dec); `docs/ARCHITECTURE.md` (quality bar); `RENDER_REALISM.md` §6; standing-rules note references-real-vs-rendered: Realism of the paper simulation is the priority (U001); calibrating on renders would copy someone else's mistakes.
- Check: Each gate names its ground-truth photos (all 32 gate photos are tagged ground-truth).
- Evidence: `docs/ARCHITECTURE.md:124-130` (checked against photos at 100 % and viewport zoom); `references/research/RENDER_REALISM.md` §6.
- Note: Checked in each wave's visual review.

**REF-12 · Laser calibrated on named photos** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser realism is calibrated by measuring named real photos (band widths, colours, smoke profiles) first; gates compare to those numbers, and photos with unknown operator skill are bracket gates (the photo must fall inside the skill sweep); every rendered output is labelled rendered.
- Source: Deduced from U005 (17 Dec); U006 (17 Dec); laser design §9.2: Calibrate realism on real photos only.
- Check: Photo-measurement section in the laser references notes; gates L1-L12 reference it.
- Evidence: `references/25-laser-cut-paper` (32 entries, untracked). Missing: Laser not built.

**REF-13 · Glitter checked on real photos** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter realism is checked against real photos and scans (glitter lettering postcards, classroom card, pour halo, brightness spread), with missing evidence (seam and blow-off photos) listed as a reference gap.
- Source: Deduced from U005 (17 Dec); U031 (18 Dec); glitter design §11, §15: Calibrate on real photos only.
- Check: G-R1-G-R5 side-by-side reviews.
- Evidence: `references/26-glitter-and-stickers` (41 entries, untracked). Missing: Not built.

**REF-14 · Sticker gates use real photos** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Sticker realism gates use named real photos only (ground-truth for numbers, mood-only for shape); defects with no open-licence photo (bubbles, wrinkles over a layer, lifted paper corners, fingerprints, vinyl stretch and others) are held to physics numbers and a review pass, never to a render.
- Source: Deduced from U005 (17 Dec); U031 (18 Dec); sticker design §12.2: Calibrate realism on real photos only.
- Check: G1-G12; reference gaps listed in notes.
- Evidence: `references/26-glitter-and-stickers` (41 entries, untracked). Missing: Not built.

**REF-15 · Desk realism from real photos** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Desk realism is calibrated on real workspace photos only (ratios of spread messy/tidy and average/tidy), not absolute distances.
- Source: Deduced from U005 (17 Dec); U033 (18 Dec); workspace design §1, gate G12: Calibrate on real photos only.
- Check: G12 side-by-side with ground-truth photos.
- Evidence: `references/27-craft-workspace-mess` (25 entries, untracked). Missing: Not built.

**REF-16 · Licensing of reference images** — *Standing rule* · deduced

- Reference images are openly licensed (CC0, CC BY, CC BY-SA, public domain or similar free licences); NC and ND images are kept for internal reference only and never shipped, redistributed or used as textures; copyrighted images and videos are kept as links only.
- Source: Deduced from U001 (17 Dec); U005 (17 Dec); `references/01-scissors-cuts/NOTES.md` (licence note); `references/14-paper-macro-textures/NOTES.md` (licences); `references/index.html` (licence list); work logs 1-8 standing constraints; realistic-cutting brief Research and references; build order: wave-1 tests-gates T1 brief: Public repo and copyright; the gallery lists 53 licences including NC and ND.
- Check: Licence field per manifest entry; no NC/ND image used in app assets.
- Evidence: license field on every manifest entry; .gitignore keeps reference images out of the repo; `app/public/samples/SOURCES.md`.
- Note: Standing rule. Standing rule shared with every design job. Also recorded as: "Reports never reproduce non-commercially licensed reference images; measurements come from local crops with their location recorded." About 260 entries are NC/ND (internal only). 47 entries say Unsplash License and 7 Pexels License, which are not in the listed licences: flag them as internal-only or name these licences in the rule.

**REF-17 · Reference files not committed** — *Met* · deduced

- Reference image files are not committed to the public repository (gitignored); manifests and NOTES are tracked, so a clone lists every image's source, author and licence.
- Source: Deduced from `README.md` (not in the repository); .gitignore (`references/**/*.jpg` etc.); work log 1 §3 (.gitignore); work log 5 §2: Third-party photos must not be redistributed; binaries are large.
- Check: git ls-files references shows no image files.
- Evidence: .gitignore (references jpg/jpeg/png/webp/gif); git ls-files lists no reference image (only `app/public/capture-thumbs/*.webp` and `app/public/samples/*.jpg` are tracked).

**REF-18 · Every reference image verified** — *Standing rule* · deduced

- Every reference image folder is verified before use: each image viewed whole, its licence checked against the source page, its file hash re-checked against a fresh download, its description matched to what it shows, duplicates removed, and the gallery rebuilt with zero unlabelled or disputed images.
- Source: Deduced from U001 (17 Dec); U005 (17 Dec); UI design references verification report (design notes, not in repo); work log 2 §3 (0-byte file); work log 2 §7 (broken-file scan); `references/14-paper-macro-textures/NOTES.md` (audit logs); `references/22-layer-contact-glue-soak/NOTES.md` (audit log): Honest labelling and licensing of a large public reference set.
- Check: Verification report per folder; gallery script reports 0 unlabelled and 0 disputed.
- Evidence: commit 03cfbc7 (labels and fixes after the reference audit).
- Note: Seen for folder 24 (41 of 43 images kept); glitter/sticker and workspace folders have the same verify step. Also recorded as: "Every kept reference file is verified as a real image (magic bytes, over 15 KB, opens), checked for duplicates across all folders, and viewed at 1:1 to confirm it is a real capture before being labelled ground-truth." Each new folder goes through a verification job before use.

**REF-19 · Design reference folders privacy-scanned** — *Standing rule* · deduced

- Reference folders made by design jobs (22-27) are committed only after a privacy scan.
- Source: Deduced from work log 8 §7 item 5: Work items' notes may contain local paths.
- Check: Privacy grep over the folders before commit.
- Evidence: 22-23 committed in 6ec7084; 24-27 and 01-scissors-cuts/2026-12-holes-and-outlines are untracked; build plan (design notes, not in repo) §7 steps 1 and 10 (whitelist, privacy grep).
- Note: 24-27 wait for the privacy scan before commit.

**REF-20 · Reference gallery page** — *Met* · deduced

- `references/index.html` is a static gallery of every reference picture with a real-vs-render badge, filters for real photos and scans only and for the calibration set (real, ground truth), and the author, licence and source link per picture; it is rebuilt with `scripts/build-reference-gallery.mjs`.
- Source: Deduced from U001 (17 Dec); U005 (17 Dec); `references/index.html`; `README.md` (where things are); work log 1 §7; work log 3 §7; work log 5 §3: U001: the user wants to review the reference photos; U005: real vs rendered visible.
- Check: Open the gallery: badges present, filters work, counts match manifests.
- Evidence: `references/index.html:53-151`; `scripts/build-reference-gallery.mjs`.

**REF-21 · In-app reference library** — *Met* · deduced

- The app's Reference library (GET /api/references) shows every category with its notes and images, has a 'real only' filter and serves cached resized thumbnails.
- Source: Deduced from U001 (17 Dec); `backend/README.md` (references); `backend/tests/references_test.py`; work log 4 §7; work log 5 §3; work log 2 §7 (round 2 ai): Reference photos reviewable in-app and usable in projects.
- Check: `references_test.py` passes; Refs tab filter shows only real captures.
- Evidence: `backend/references.py`; `backend/tests/references_test.py`; `app/src/ui/references/ReferenceLibrary.tsx`; `app/src/ui/references/RealOnlyToggle.tsx`.
- Note: Also recorded as: "The backend reference API skips '_' folders and serves resized thumbnails via ?w=."

**REF-22 · Refs tab label** — *Met* · deduced

- The in-app references tab is labelled 'Refs'.
- Source: Deduced from work log 5 §7 (design decisions): Short tab label decision.
- Check: Screenshot of the right panel tabs.
- Evidence: `app/src/ui/panels/RightPanel.tsx:124` (label 'Refs').

**REF-23 · Ask the user for calibration photos** — *Met* · deduced

- Ask the user, without blocking, for a few real phone photos for calibration: a tissue collage under a desk lamp, a warm lamp plus a window giving two shadows, foil or glossy paper under tree lights.
- Source: Deduced from work log 4 §7; work log 5 §7: No open-licence references exist for these lighting cases.
- Check: The final report or `OPEN_QUESTIONS.md` contains the request.
- Evidence: `docs/OPEN_QUESTIONS.md` "Photos that would help" (not committed yet): how to shoot (normal phone camera, filters and HDR off, a ruler and a white or grey card in frame), Photo-1 (tissue collage under a desk lamp), Photo-2 (warm lamp plus window, two shadows), Photo-3 (foil or glossy paper under tree lights), Photo-4 to Photo-7 for REF-24, and an "Also useful" list that includes glossy photo and magazine close-ups and a paused tape frame on a TV. Nothing waits for the photos.
- Note: The user is also asked in the lead's report in chat.

**REF-24 · Open calibrations need new photos** — *Not started* (owner: user photos (REF-23)) · deduced

- Open calibrations are settled on new real photos before final tuning: which face gets the torn lip and how wide it is, real grain ratios from 45° tears on newsprint, wrapping and copy paper, the curl radius of a removed (peeled) piece, and a phone-flash photo of plain paper.
- Source: Deduced from `PAPER_MECHANICS.md` §13 Q1, Q2, Q11; `RENDER_REALISM.md` §8 Q4, Q9; insights_marks M2 (research notes, not in repo): Several gates rest on [E] values that no source or photo in the set settles.
- Check: Ground-truth photos for each item added to references with labels, and the [E] values refit.
- Evidence: the request is made: `docs/OPEN_QUESTIONS.md` Photo-4 (45° tears for grain ratios), Photo-5 (torn-lip face and width), Photo-6 (peel curl), Photo-7 (phone flash on plain paper). Missing: The photos themselves; nothing can be refit until they arrive.
- Note: Blocked on the user's photos (REF-23). GAP until they arrive.

**REF-25 · Research notes location** — *Met* · deduced

- Research notes live in `references/research/` (RENDERING, LOCAL_AI, PAPER_MECHANICS and RENDER_REALISM).
- Source: Deduced from work log 2 §3; work log 8 §3 (commit 6ec7084): U023, U024 research must be kept and reviewable.
- Check: Files exist in the repo.
- Evidence: `references/research/` (`RENDERING.md`, `LOCAL_AI.md`, `PAPER_MECHANICS.md`, `RENDER_REALISM.md`).

**REF-26 · Research ripping and cutting papers** — *Met* · user

- Look for research papers on ripping and cutting paper for more realism insights.
- Source: U023, 18 Dec.
- Check: A research summary on paper tearing and cutting mechanics exists, with sources, and its findings feed the cut tools.
- Evidence: `references/research/PAPER_MECHANICS.md` (sections 3-9, 14 References); commit 6ec7084.

**REF-27 · Research render realism** — *Met* · user

- Research what can be done to improve the realism of the render.
- Source: U024, 18 Dec.
- Check: A render-realism research summary exists, with sources and proposals.
- Evidence: `references/research/RENDER_REALISM.md`; commit 6ec7084.

**REF-28 · Research turned into numeric changes** — *Met* · deduced

- Research papers on ripping, cutting and render realism are reviewed and turned into concrete numeric changes for Gluesday.
- Source: Deduced from U023 (18 Dec); U024 (18 Dec): Delivered as `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`.
- Check: Both documents exist with prioritised change lists and gates.
- Evidence: `references/research/PAPER_MECHANICS.md` §12 (prioritised change list); `references/research/RENDER_REALISM.md` §5 (prioritised change list), §6 (gates).

**REF-29 · Research print media and colour** — *Met* · user

- Research how print media and printing techniques affect colour and brightness.
- Source: U030, 18 Dec.
- Check: A research note on print media, techniques and colour exists and feeds the adjustment design.
- Evidence: `references/research/PRINT_COLOUR.md` (new, not committed yet), written in plain words from the verified print-adjust colour research and design (design notes, not in repo): §0 the short version; §2 what soft-proofing simulates (paper white, black and black-point compensation, gamut, dot gain, viewing light); §3 numbers per medium (registered print conditions, Gluesday paper × print → condition, screen ruling, misregistration); §4 why newsprint cannot print bright, saturated colours; §5 how edits survive printing; §6 the model; §7 the seven controls; §8 the Materials channel; §9 brighteners; §10 today's code (checked: `app/src/render/shaders/piece.ts:272` 6 % saturation boost, `paper.ts:338` inkjet black floor, `piece.ts:292` newsprint grey mix); §11-§14 disagreements, open questions, illustration ideas and a Sources list. No quotations from sources; the only quote is the user's own request. `references/09-print-halftone` (47 entries) for texture.

**REF-30 · Colour constants from verified research** — *Standing rule* (owner: build order: L4, print-adjust design) · deduced

- Colour constants per medium come only from verified, independently re-checked research data with real citations; estimates are marked as estimates and vendor claims are not used.
- Source: Deduced from U030 (18 Dec); print-adjust design §3; print-adjust brief Rules (Citations): The user asked for research; it must be checkable.
- Check: Each constant traced to the print-conditions data or marked [est].
- Evidence: print-adjust brief (design notes, not in repo).
- Note: Enforced by the independent verifier step in the print-adjust job.

**REF-31 · Independent check of research claims** — *Standing rule* · deduced

- Research claims are checked by an independent verifier before use: corrections made, unsupported claims struck, extrapolations flagged.
- Source: Deduced from work log 7 §5 (hand-precision verifier, mechresearch reviewer): Requirements and gates are built on these numbers.
- Check: Verifier and review reports exist for each research set.
- Evidence: `references/research/RENDER_REALISM.md:7-9` (review record).
- Note: Every research job has a verifier/review role.

**REF-32 · Research citation and wording rules** — *Standing rule* · deduced

- Research documents give every claim a checkable citation (authors, year, title, venue, DOI/arXiv/publisher URL), never invent a paper, author or number, mark each number's evidence level ([S], [fig], [D], [E], [M]), state recommendations in physical units, and summarise in our own words with at most one short quote per source and no copied figures.
- Source: Deduced from mechresearch brief rules (research notes, not in repo); `PAPER_MECHANICS.md` (tags); `RENDER_REALISM.md` (labels); work log 7 standing constraints; work log 8 standing constraints: The research drives implementation constants and the explainer site; copyright.
- Check: Review spot-check of sources (21 re-opened, all derived numbers re-computed).
- Evidence: `references/research/RENDER_REALISM.md:7-9`; `references/research/PAPER_MECHANICS.md` §14 References.
- Note: Standing rule. Checked by the review role of each research job.

**REF-33 · RENDER_REALISM overrides RENDERING** — *Met* · deduced

- Where `RENDER_REALISM.md` disagrees with the older `RENDERING.md`, `RENDER_REALISM.md` wins (its section 2 lists the corrections).
- Source: Deduced from `RENDER_REALISM.md` header and §2: Avoids implementing superseded estimates.
- Check: Implementers cite RENDER_REALISM values for the corrected topics.
- Evidence: `references/research/RENDER_REALISM.md:3-5` (this file wins), §2 at line 95 (corrections to `RENDERING.md`).
- Note: Replaces: `RENDERING.md` §5.3 diffuse/specular, §5.4 wet and show-through, §5.2 formation, §5.5 print constants, §6.2 light sizes, §6.3 ambient lobe, §8.2 noise.

**REF-34 · Explainer site of the research** — *Met* (owner: none) · user

- Make a site that explains the research findings and how the techniques work, so the user can learn about them.
- Source: U025, 18 Dec. 'a Claude site': a web page or artifact made with Claude.
- Check: An explainer site exists covering the cutting, tearing, paper and render research.
- Evidence: `docs/explainer/` (index.html, site.css, site.js and 14 ch-\*.js, committed); created as a private Claude artifact on 18 Dec ("Why paper looks real", 12 chapters, 54 figures, 50 interactive). Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).
- Note: Known leftovers, none blocking: sliders redraw at full quality while dragged, so a phone may stutter (QA-04); the controls come after each figure in page order and there is no skip link past a chapter (QA-15); a few comparisons still sit behind toggles; the paper-thickness numbers in the mixer readout are the page's own estimates until the Materials design gives real ones. Republish the artifact when the site changes.

**REF-35 · Explainer has many illustrations** — *Met* (owner: none) · user

- The explainer site has lots of illustrations.
- Source: U025, 18 Dec.
- Check: Most sections have a diagram or illustration.
- Evidence: `docs/explainer/index.html`, `site.js`, `site.css` and 13 ch-\*.js (untracked). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-36 · Explainer after research, no rush** — *Met* · user

- Finish the research before building the explainer site; there is no rush.
- Source: U025, 18 Dec.
- Check: The site was started after the research reports were done.
- Evidence: research committed in 6ec7084 before the explainer work began (`docs/explainer` is newer and untracked).

**REF-37 · Explainer chapters** — *Met* (owner: none) · deduced

- The explainer site ('Why paper looks real') teaches how real paper tears, cuts, burns, peels, folds and catches light, and what makes a render read as a photo, in 12 chapters (Torn edges, Grain, Cutting by hand, Scissors and knives, Burning, Peeling, Folds and crumples, Light in paper, Ink, Shadows and lights, Looking real, In Gluesday) plus a ten-findings summary at the top and a sources band at the end.
- Source: Deduced from U025 (18 Dec); explainer brief (design notes, not in repo); explainer site plan (design notes, not in repo); work log 7 §8: Concrete structure for the illustrated explainer the user asked for.
- Check: Page has the 12 chapter anchors, the findings strip with links and the sources band.
- Evidence: `docs/explainer/index.html:5` (title 'Why paper looks real'); `docs/explainer/ch-*.js`. Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).
- Note: Owner: explainer job; it waits until the research is finished (no rush). An earlier plan had about 11 chapters; the site plan has 12.

**REF-38 · Explainer claims from research only** — *Met* (owner: none) · deduced

- Every claim on the explainer site comes only from the project's verified research documents and research reports, with their numbers, citations and hedges: estimates are shown as estimates, Gluesday measurements are labelled 'Gluesday today' (never 'paper'), derived numbers say 'derived', and drawing-style values are never stated as numbers; no number, paper or result is invented.
- Source: Deduced from U025 (18 Dec); explainer brief Sources and rules for claims; explainer site plan (tags); work log 7 §8; work log 8 §5; explainer brief (design notes, not in repo); mechresearch brief (research notes, not in repo): The user wants to learn what was actually found.
- Check: Review: every number traced to a source section; estimate tags present.
- Evidence: `docs/explainer/` (untracked). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).
- Note: Also recorded as: "Explainer claims come only from the research documents and verified research notes, keep their hedges ([E], estimate, unconfirmed), cite sources per section as plain links, never copy or trace a paper's figure, and use the five ladder names." Replaces: explainer brief's 10-level ladder list.

**REF-39 · Explainer sources and own figures** — *Met* (owner: none) · deduced

- The explainer cites sources as plain DOI or arXiv links in a short 'Sources' line per chapter and a de-duplicated list at the end, summarises in its own words with no long quotes, and draws all figures itself, never copying or tracing a paper's figure.
- Source: Deduced from U025 (18 Dec); explainer brief rules for claims; explainer site plan Sources band: Copyright and checkability.
- Check: Footer states drawings are original; no copied figures.
- Evidence: `docs/explainer/` (145 doi.org and 7 arXiv links). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-40 · Explainer chapter structure** — *Met* (owner: none) · deduced

- Each explainer chapter opens with a heading that states its point, has 3-6 illustrations of which at least half are interactive (sliders, drag, toggles) showing a mechanism with its real numbers, and ends with a short concrete 'What changes in Gluesday' and a 'Sources' line.
- Source: Deduced from U025 (18 Dec); explainer brief Design direction; explainer brief, design direction (design notes, not in repo): 'Lots of illustrations to help explain.'
- Check: Per-chapter figure count and interactive share.
- Evidence: `docs/explainer/` (untracked). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-41 · Interactive tear hero** — *Met* (owner: none) · deduced

- The explainer opens with an interactive hero that fills 35-55 % of the first screen: a sheet you tear by dragging, whose tear swings toward the grain by the research rule (e.g. a 45° pull runs 28-34° off course for r 2-3), with grain angle, paper and pull-length controls, forbidden directions shown, a white fibre lip on one half, a keyboard alternative and a pre-drawn tear at load.
- Source: Deduced from U020 (18 Dec); U025 (18 Dec); explainer brief (hero); explainer site plan Hero: The hero is the mechanism working.
- Check: Hero works by pointer and keyboard; readout reports the deflection.
- Evidence: `docs/explainer/` (untracked). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-42 · Explainer looks like paper** — *Met* (owner: none) · deduced

- The explainer looks like a well-made paper object: flat real-paper colour fields (white card, kraft, deep red, dark green), cut and torn edges drawn from the research's own rules, soft correct contact shadows and one light direction across all drawings; it avoids cream with a serif and rust and other listed clichés.
- Source: Deduced from U025 (18 Dec); explainer brief Design direction and Leave out: The subject has its own world: paper on a desk.
- Check: Design review against the rules list.
- Evidence: `docs/explainer/` (untracked). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-43 · Explainer page rules** — *Met* (owner: none) · deduced

- The explainer page meets the artifact page rules: a 2-4 word sentence-case title with a search description (no personal names, under 600 characters), works at 400 px and about 700 px without sideways scroll, reads well in light, dark and system themes, shows all text at load, has 44 px controls with visible focus, stops every animation under reduced motion with a still alternative, uses figures with captions stating their claim and aria labels, and isolates each chapter's script so one error cannot blank the page.
- Source: Deduced from U025 (18 Dec); explainer brief Page rules; work log 7 §2 (artifact rules); explainer brief, page rules (design notes, not in repo): Hard rules of the artifact server and accessibility.
- Check: Checks at 400/700 px in three themes; reduced-motion check; console free of errors.
- Evidence: `docs/explainer/` (untracked). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).
- Note: Also recorded as: "The explainer works at 400 px and about 700 px wide without sideways scrolling, reads well in light, dark and unset themes, turns every animation off under prefers-reduced-motion with a still alternative, and runs from file:// with classic scripts."

**REF-44 · Explainer without console errors** — *Met* (owner: none) · deduced

- The explainer site shows no console errors at 400, 720 and 1280 px in light, dark and unset themes.
- Source: Deduced from work log 7 §8 (QA reviewer): Quality bar for the site.
- Check: Playwright QA run log.
- Evidence: `docs/explainer/` (untracked). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-45 · Explainer source and publishing** — *Met* (owner: none) · deduced

- The explainer site source lives in the repo under `docs/explainer` (`index.html`, `site.css`, `site.js` and one script per chapter, classic scripts only so it works from a local file), loads nothing external except allowed fonts, and is published by the developer as a private Claude artifact; build work items never publish.
- Source: Deduced from U025 (18 Dec); explainer brief Output; work log 7 §3 (explainer brief); work log 7 §7, §9; work log 8 §7 item 3: Reproducible site in the repo; publishing controlled by the developer.
- Check: Files present in `docs/explainer`; page opens from file://.
- Evidence: `docs/explainer/` holds index.html, site.css, site.js and one classic script per chapter (opens from file://). Its only external load is Google Fonts (`index.html:8-10`; verified: 22 requests per page, 17 to its own files, the rest to the font hosts). Created as a private Claude artifact on 18 Dec ("Why paper looks real"); source committed.
- Note: The URL went to the user with one sentence on what it is. Build work items never publish; the developer republishes after changes.

**REF-46 · Explainer uses the five levels** — *Met* (owner: none) · deduced

- The explainer uses the current five-level skill ladder (Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like) wherever skill is named, including the skill-mixer figure (five named stops, the channel trims of SKL-05 including Materials, 'up = more skilled', no gating).
- Source: Deduced from U025 (18 Dec); U050 (18 Dec); explainer brief OVERRIDE five levels; explainer site plan chapter 3 and 12: One ladder everywhere.
- Check: Grep the site for old level names: none.
- Evidence: `docs/explainer/`: every skill setting is named on the five-name ladder (research index 0.5 shows as "Kindergarten +", the app's own label), ages appear only as study-group labels, the skill mixer has seven channels including Materials, God-like reads "no mistakes at all, slightly better than the tool physically allows", no gating. Verified by an independent grep of the folder, the rendered text and all SVG text at 8 widths (0 off-ladder setting names).
- Note: Replaces: explainer site plan: ten named stops, 'Elementary school' anchor tables and 'Gluing: Preschool' example.

**REF-47 · Explainer shows today's shortfalls** — *Met* (owner: none) · deduced

- The explainer's 'In Gluesday' chapter shows, in numbers, where today's edges and renders fall short (edge wobble concentrated at 10-100 mm, a texture tile repeating every 28.9 mm and pinking every 294 mm) and the order of the planned fixes.
- Source: Deduced from U025 (18 Dec); explainer site plan chapter 12: 'Say what Gluesday will change because of each finding.'
- Check: Chapter 12 figures and ordered list present.
- Evidence: `docs/explainer/ch-gluesday.js` ('In Gluesday' chapter; 28.9 mm tile figure present). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).
- Note: Measured values are 'Gluesday today' and may change as waves land.

**REF-48 · Explainer shows the burn span** — *Met* (owner: none) · deduced

- The explainer also reflects the burn-evenness span: very uneven burned edges at Kindergarten and below and a perfectly even, razor-sharp char line at God-like.
- Source: Deduced from U051 (18 Dec); explainer brief ADDED REQUIREMENT burn span: The brief carries the requirement into the explainer.
- Check: Burning chapter shows the skill span.
- Evidence: `docs/explainer/ch-burn.js:190` (skill span data). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-49 · Real photos of hot glue and duct tape tears** — *Partly met* (owner: hot-glue and duct-tape jobs) · deduced

- The reference library has real, openly licensed photos of hot glue (blobs, strings, squeeze-out) and of torn duct tape (ends, threads, the cloth under the film), each marked as a real photo, with notes of what was measured.
- Source: Deduced from U057 and U058: the references so far had no real photo of hot glue on paper (the glue notes say so) and none of a torn duct tape end.
- Check: The new reference folders have a manifest and notes; every entry says REAL.
- Evidence: Duct tape: 11 REAL photos (Wikimedia Commons, CC0 and CC BY or CC BY-SA, with source, author and licence) in `references/28-duct-tape-tears/` with a manifest and measured notes. Hot glue: 8 REAL photos (Flickr, CC BY and CC BY-SA) in `references/06b-hot-glue/` with a manifest and notes. Missing: 8 is short of the 10 to 20 asked for (Wikimedia Commons answered HTTP 429, Pexels refused the automated request, Unsplash and Pixabay had almost nothing usable); no photo shows a thin film or squeeze-out along a glued paper edge, strings lying on paper in close-up or glue on coloured card, and the notes say those looks are reasoned. The images are git-ignored, like the other references.

## Process and non-functional (NFR)

Process and non-functional rules: the name, the repo and pushing, privacy and licensing, how work is done and tested, the compatibility policy, performance, determinism and platform. 147 requirements (53 met, 12 partly met, 44 designed, 3 planned, 1 not started, 30 standing rules, 4 superseded).

**NFR-001 · Paper-craft image editor** — *Met* · user

- The program is an image editor in the spirit of a photo-editing suite, but everything made with it looks like pictures printed on paper, cut out and glued onto a card.
- Source: U001, 17 Dec. Core product idea. The user used to make heavily edited photo cards and finds generative AI has made that too easy, so this year the card should look physically hand-made.
- Check: A user can bring in photos, cut pieces out, arrange and glue them on a card and export an image that reads as printed paper cut out and glued on.
- Evidence: `README.md` (what Gluesday is); `app/src/model/cutTools.ts`, `app/src/build/` (cut, print and glue pipeline).
- Note: The user's wording compares it to a well-known photo editor; no brand names in UI.

**NFR-002 · Makes Christmas cards** — *Met* · user

- The program can be used to create Christmas cards.
- Source: U001, 17 Dec. The original request was a Christmas card maker.
- Check: A new Christmas card can be made from start to export; the demo card is Christmassy.
- Evidence: `app/src/model/types.ts:212-225` (tree, snowflake, ornament, stocking, bell, candy cane, gift); `app/src/model/units.ts:22-31` (card presets).
- Note: Scope widened by U007 (not Christmas-only); Christmas stays a featured theme.

**NFR-003 · Not limited to Christmas** — *Met* · user

- The program is not limited to Christmas; it also suits other cards and paper-craft images. Christmas stays a featured theme.
- Source: U007, 17 Dec. 'I don't want to limit it to Christmas only'.
- Check: The name, UI text and file type are not Christmas-specific; non-Christmas cards can be made.
- Evidence: commit cde5ee2 (rename to Gluesday); `app/src/model/types.ts:212-225` (generic motifs too: heart, moon, star).
- Note: Replaces: U001: a program for creating Christmas cards (Christmas-only scope).

**NFR-004 · Suggest program names** — *Met* · user

- Suggest a set of names for the program.
- Source: U007, 17 Dec.
- Check: A list of name suggestions was given to the user.
- Evidence: commit cde5ee2 (the chosen name).
- Note: One-off; answered by U009 (Gluesday). One-off done in an earlier session.

**NFR-005 · Check names already in use** — *Met* · user

- Check whether each suggested name is already in use.
- Source: U007, 17 Dec.
- Check: Each suggestion came with an availability check (trademarks, apps, domains).
- Evidence: commit cde5ee2 (the chosen name).
- Note: One-off. One-off done in an earlier session.

**NFR-006 · Program name Gluesday** — *Met* · user

- The program is named Gluesday, and that name is used in all user-facing text.
- Source: U007, 17 Dec; U009, 18 Dec. Standing-rules note program-name-gluesday records the theme and demo-card decisions.
- Check: The title bar, UI, README and new project files use 'Gluesday'.
- Evidence: `app/src/ui/kit/index.tsx:685` (APP_NAME 'Gluesday'); `app/index.html:6`; `app/package.json` (name gluesday); commit cde5ee2.
- Note: Replaces the developer's working name, Cut & Paste Christmas. Domain names are not bought on the user's behalf.

**NFR-007 · Internal identifiers keep the old name** — *Met* · deduced

- Internal identifiers whose renaming would lose saved user data stay as they are (IndexedDB 'cut-paste-christmas', localStorage keys, the repo folder name).
- Source: Deduced from standing-rules note program-name-gluesday; `docs/ARCHITECTURE.md` (project file); crash-log brief (storage note): Renaming would orphan autosaves and settings.
- Check: `src/project/idb.ts` still uses the old database name.
- Evidence: `app/src/project/idb.ts:5` (legacy IndexedDB id kept on purpose).
- Note: A deliberate exception to the rename; can be migrated later.

**NFR-008 · GitHub repository Bjarnisan/Gluesday** — *Met* · user

- The code is hosted in the GitHub repository Bjarnisan/Gluesday.
- Source: U010, 18 Dec. The user created the repo.
- Check: The local repo's remote points at github.com/Bjarnisan/Gluesday.
- Evidence: git remote origin = github.com/Bjarnisan/Gluesday.
- Note: The repo is public.

**NFR-009 · Work autonomously** — *Standing rule* · user

- Work on the project on your own (autonomously).
- Source: U001, 17 Dec. 'I want you to work on this individually'.
- Check: Work continues between user messages without waiting for approval of ordinary design choices.
- Evidence: none recorded.
- Note: Pushing to the public repo still needs the user's OK. Set in every job brief; jobs run without waiting for the user and test in the running app.

**NFR-010 · Do not wait for feedback** — *Standing rule* · user

- Do not stop and wait for the user's feedback; things can be changed later.
- Source: U001, 17 Dec.
- Check: Questions to the user are asked alongside continuing work, with a default chosen.
- Evidence: none recorded.
- Note: Set in every job brief; jobs run without waiting for the user and test in the running app.

**NFR-011 · Research instead of asking** — *Standing rule* · user

- Do research to work out the answers to questions you would otherwise need the user's feedback on.
- Source: U001, 17 Dec.
- Check: Open design questions are answered by research or a reasoned default, recorded with the design.
- Evidence: none recorded.
- Note: Set in every job brief; jobs run without waiting for the user and test in the running app.

**NFR-012 · Run and test it yourself** — *Standing rule* · user

- Start up the program and test it yourself.
- Source: U001, 17 Dec.
- Check: Each change is checked by running the app (screenshots, harness scenes, automated tests), not only by reading code.
- Evidence: `app/scripts/shot.mjs`; `app/tests/project/screens.mjs`; `app/tests/diag/crash.mjs`.
- Note: Set in every job brief; jobs run without waiting for the user and test in the running app.

**NFR-013 · Open questions list with defaults** — *Met* · deduced

- `docs/OPEN_QUESTIONS.md` lists the open questions from research and design, each with the default chosen, and records the developer's decisions.
- Source: Deduced from work log 2 §7; work log 5 §7; work log 6 §7; work log 8 §7 item 6: U001: research should find the feedback the developer needs without stopping to wait; the defaults chosen must be reviewable.
- Check: `docs/OPEN_QUESTIONS.md` exists and covers research, paper, capture, history, contact and mark questions.
- Evidence: `docs/OPEN_QUESTIONS.md` (new, not committed yet): 214 questions in 11 areas (cutting, skill, paper and print, glue and contact, colour, rendering and capture, lettering, document and history, UI, workspace, process), each with the default we build and a one-line reason, plus "Photos that would help". Sources: the contact, mark, history, UI, print-adjust, laser, workspace, capture, render-defaults, glitter and sticker designs and the build order (design notes, not in repo), and `PAPER_MECHANICS.md` §13, `RENDER_REALISM.md` §8, `RENDERING.md` and `LOCAL_AI.md` §7. Spot check of 26 defaults against the design notes (contact, workspace, mark, history, print-adjust, laser, UI, glitter): all match, with later build-order decisions winning (D4 for the glue words, D1 for tearing, render defaults B.2 for the style ladder).
- Note: The glitter and sticker rows are marked draft; the glitter and sticker design has since written its final open questions (revision 2): the defaults match, but five IDs moved (Glitter-Q13 is now shared S1, Glitter-Q14 and Q15 are G-Q13 and G-Q14, Sticker-Q19 and Q20 are S-Q18 and S-Q19) and a few new questions are not listed yet. The paper design's own early questions (default warmth, thin-paper show-through, presets changing the camera, the photographer, fairy-light colours, one grain per layer) are not listed; they are built as defaults today.

**NFR-014 · Large work split into parallel work items** — *Standing rule* · deduced

- Substantial work is split into parallel work items with review and fix steps (the user's chosen way of working), and the compute cost of running them is not a constraint.
- Source: Deduced from work logs 1-8 standing constraints: The way of working was chosen by the user; it shapes how work is planned and verified.
- Check: Major features were built through parallel work items with review and fix steps.
- Evidence: none recorded.
- Note: Process rule. Substantial work runs this way (this requirements list was built like that).

**NFR-015 · Document all requirements** — *Met* (owner: this requirements file) · user

- Document all requirements so it is possible to check that each one is met.
- Source: U049, 18 Dec.
- Check: `docs/REQUIREMENTS.md` lists every requirement with status and evidence, and is kept current.
- Evidence: `docs/REQUIREMENTS.md` (this file); requirements ledger (design notes, not in repo). Missing: This file is written but not committed yet; it must be kept current with every new request.

**NFR-016 · Include deduced requirements** — *Met* (owner: this requirements file) · user

- The requirements document also includes the requirements the developer deduced, not only the ones the user stated.
- Source: U052, 18 Dec.
- Check: `docs/REQUIREMENTS.md` has deduced entries, each with its source and reason, clearly marked apart from user-stated ones.
- Evidence: `docs/REQUIREMENTS.md` (this file): every entry is tagged user or deduced, and deduced entries give their source and reason. Missing: This file is written but not committed yet.

**NFR-017 · Requirements ledger contents and use** — *Met* (owner: this requirements file) · deduced

- `docs/REQUIREMENTS.md` lists every user-stated and deduced requirement with ID, source, status, evidence and acceptance check, keeps a superseded log and a gaps list, is updated on the same day a new request arrives, and wave verifications check against its IDs.
- Source: Deduced from U049 (18 Dec); U052 (18 Dec); standing-rules note requirements-ledger; build-order decision 20 (design notes, not in repo); build-order decision 20: Requests arrive fast and override each other; things were lost or applied with stale wording.
- Check: Ledger exists; each wave's gate list cites ledger IDs.
- Evidence: `docs/REQUIREMENTS.md` (this file): IDs, sources, status, evidence, checks, superseded lists, gaps list. Missing: Not committed yet; wave checks do not cite these IDs yet.
- Note: The repo doc must not contain the user's email, Windows user name or local temporary paths.

**NFR-018 · Push only with an explicit OK** — *Standing rule* · deduced

- Nothing is pushed to the public GitHub repo (Bjarnisan/Gluesday, SHA-256 object format) without the user's explicit OK for that push; pushes run in a visible terminal tab through the user's own sign-in.
- Source: Deduced from U010 (18 Dec); U011 (18 Dec); standing-rules note github-repo; work log 4 §1, §8; work logs 5-8 standing constraints; standing-rules note github-repo: Public repo; one OK covered one push only.
- Check: Each push in the session has a matching user OK.
- Evidence: local main is 7 commits ahead of origin/main (19ef103); nothing pushed since; build plan (design notes, not in repo) §7 step 11.
- Note: Standing rule. Pushes so far: after U011 and U022. Push only after the user OKs it.

**NFR-019 · Bjarnisan noreply commit identity** — *Met* · deduced

- Commits use the Bjarnisan GitHub noreply identity as author and committer.
- Source: Deduced from U010 (18 Dec); standing-rules note github-repo; work log 4 §1; work logs 6-8 (git): The GitHub repo is public.
- Check: git log author/committer check; grep of tracked files for the profile path.
- Evidence: git log: commits e5443d1 .. 6f68c46 use the Bjarnisan noreply identity as author and committer.
- Note: Standing rule. Exception: the initial commit cb1321f was made on GitHub when the repo was created.

**NFR-020 · Co-Authored-By trailer** — *Met* · deduced

- Commit messages end with the Co-Authored-By Claude trailer.
- Source: Deduced from work logs 2-8 standing constraints: Attribution rule for AI-written commits.
- Check: git log shows the trailer on every commit.
- Evidence: git log: every commit after cb1321f ends with the Co-Authored-By trailer.
- Note: Standing rule.

**NFR-021 · No personal data in git history** — *Met* · deduced

- The user's real email and Windows user name never appear in commits, tracked files or git history.
- Source: Deduced from work log 4 §1, §4; U011 (the user's yes to rewriting history and crediting them as author): A user name leaked into `references/13` NOTES and an old commit; history was rewritten with the user's approval.
- Check: git log -p --all grep for the user name, email and user-profile paths: no hits.
- Evidence: git grep over all revisions: no Windows user name and no user-profile path.
- Note: Standing rule.

**NFR-022 · SHA-256 repository** — *Met* · deduced

- The local repository uses SHA-256 object format to match the GitHub repo.
- Source: Deduced from work log 4 §2, §4: The first push failed because GitHub's repo is SHA-256.
- Check: git rev-parse --show-object-format prints sha256.
- Evidence: git rev-parse --show-object-format = sha256.
- Note: Keep the inherited core.autocrlf=true; setting it locally made files show as modified.

**NFR-023 · Pre-commit privacy and brand scan** — *Standing rule* · deduced

- Before each commit the staged diff is grepped for personal paths (the user's profile folder, temporary folders), account names, emails, tokens and brand names, with zero hits allowed; files are staged by explicit path list, never 'add all'.
- Source: Deduced from build order: build_plan §7 steps 1, 10; work logs 4-8; standing-rules note github-repo; `references/22-layer-contact-glue-soak/NOTES.md` (generic names); commit 347829b (knife description without a brand): The repo is public; parallel work items leave unrelated files in the tree.
- Check: Grep output in the wave log is empty.
- Evidence: build plan (design notes, not in repo) §3-4 (one owner per file per wave), §7 (single-committer rule, tsc, vitest, backend tests, e2e, grep of the staged diff).
- Note: Standing rule. Also recorded as: "Before anything goes public, tracked files are scanned for personal data (such as user profile paths) and brand names, and UI text and reference descriptions use generic names (e.g. 'craft knife', 'glue stick', 'PVA')." Run by the developer at each wave.

**NFR-024 · Only one place commits** — *Standing rule* · deduced

- Only the coordinating developer commits; parallel work items never commit, push or change git state.
- Source: Deduced from work logs 2-8 (work pattern, standing constraints): Several work items share one working tree; only a verified, coherent set of files may be committed.
- Check: git log shows only commits made by the coordinating developer; work item briefs forbid git state changes.
- Evidence: build plan (design notes, not in repo) §3-4 (one owner per file per wave), §7 (single committer; tsc, vitest, backend tests, e2e, grep of the staged diff).
- Note: Standing rule. Done by the coordinating developer at each wave.

**NFR-025 · One owner per file per wave** — *Standing rule* · deduced

- Implementation runs in waves with exactly one owner per file per wave; a role that needs another owner's file writes a named request instead of editing it.
- Source: Deduced from build order: build_plan D7, §4; build order: integration context Goal; work log 6 §2, §7; work log 7 §7: Several work items edit the same working tree in parallel.
- Check: Merge check: changed files equal the union of the wave's owned files.
- Evidence: build plan (design notes, not in repo) §3-4 (one owner per file per wave), §7 (single-committer rule, tsc, vitest, backend tests, e2e, grep of the staged diff).
- Note: Standing rule. Run by the developer at each wave.

**NFR-026 · Verification before each commit** — *Standing rule* · deduced

- Each wave is verified before its local commit: zero TypeScript errors, full unit tests with counts compared to the previous wave (no new skips without a note), backend tests, the e2e scripts (crash, roundtrip, screens, plus history/mixer/peel ones as they land), determinism baselines and screenshots of every changed UI area in all 6 themes.
- Source: Deduced from U001 (17 Dec); build order: build_plan §7; work logs 5-8 (§5 checks); `README.md` (development); build order §7 (design notes, not in repo): User asked the work be tested by us; many parallel roles need a fixed gate.
- Check: Wave hand-over lists each check's result.
- Evidence: build plan (design notes, not in repo) §3-4 (one owner per file per wave), §7 (single-committer rule, tsc, vitest, backend tests, e2e, grep of the staged diff).
- Note: Standing rule. Run by the developer at each wave.

**NFR-027 · Commits checked in isolation** — *Standing rule* · deduced

- Each commit is checked in isolation: tsc and vitest run in a clean worktree holding exactly the files being committed.
- Source: Deduced from work log 6 §2, §5; work log 7 §2: Uncommitted work in the shared tree can hide missing dependencies (e.g. `adversarial_store.test.ts` depended on uncommitted phase A).
- Check: git worktree check passes before git add.
- Evidence: build plan (design notes, not in repo) §3-4 (one owner per file per wave), §7 (single-committer rule, tsc, vitest, backend tests, e2e, grep of the staged diff).
- Note: Standing rule. Done for H1 (19ef103), where a test file was held back to keep the commit self-contained; not written as a §7 step.

**NFR-028 · No large binaries or generated files committed** — *Met* (owner: none) · deduced

- No large binaries or generated files are committed; small app assets (fonts, icons) are tracked on purpose. Reference images, tools/, `backend/.venv`, model weights, the build output, logs and saved projects are gitignored.
- Source: Deduced from work log 1 §3 (.gitignore); work log 4 §3 (README); work log 7 §3 (pre-push scan): Keeps the public repo small and free of third-party images and weights.
- Check: git ls-files has no reference images, model files, build output or archives; the only tracked binaries are small app assets.
- Evidence: `.gitignore:2` (app/dist/), :3 (tools/), :4 (backend/.venv/), :5 (backend/models/), :9 (\*.log), :10-14 (saved projects, trash, backups), :15 (backend/logs/), :16 (references/_thumbs/), :18-22 (reference images: jpg, jpeg, png, webp, gif). `git ls-files` (18 Dec) tracks 10 binary files, 2.1 MB together: 5 sample photos in `app/public/samples/` (0.2-0.6 MB each, with `SOURCES.md`) and 5 capture thumbnails in `app/public/capture-thumbs/` (3-10 KB each); no model, archive or build output. Fonts come from npm (@fontsource) and are not tracked. Named exception: `references/index.html` (about 4 MB, generated by `scripts/build-reference-gallery.mjs`) stays tracked on purpose, because it is the page the user opens to review the references.
- Note: Restated 18 Dec: the old wording "no binary files" was wrong, because small app assets are tracked on purpose. Decision 18 Dec: the reference gallery page is the one generated file kept in git.

**NFR-029 · Stop only processes you started** — *Standing rule* · deduced

- Automation stops only processes it started (by task or process id), and never stops the shared Vite dev server on :5173.
- Source: Deduced from work logs 1-8 standing constraints: The user uses the same dev server and in-app browser.
- Check: Session log: no stop of the :5173 server or foreign processes.
- Evidence: none recorded.
- Note: Standing rule. In every job brief ("never stop :5173", restart only via `start.ps1` -Restart -NoBrowser, never touch the user's Unsaved work prompt).

**NFR-030 · Backend restarted only by script** — *Standing rule* · deduced

- The backend is restarted only through `start.ps1` -Restart -NoBrowser.
- Source: Deduced from work log 6 standing constraints; work logs 7-8: Keeps restarts consistent (marker files, logs) and avoids killing the wrong process.
- Check: Session log shows restarts only via `start.ps1`.
- Evidence: none recorded.
- Note: Standing rule. In every job brief ("never stop :5173", restart only via `start.ps1` -Restart -NoBrowser, never touch the user's Unsaved work prompt).

**NFR-031 · Tests never touch the user's session** — *Standing rule* · deduced

- Automated testing never touches the user's own session: it does not click Restore or Discard on the user's 'Unsaved work found' prompt and does not edit the user's open card; tests use fresh browser profiles or the harness.
- Source: Deduced from work log 5 §4; work log 8 §4 and standing constraints: The user works in the same in-app browser pane; touching it could destroy their autosave.
- Check: Tests run via `shot.mjs`/Playwright with fresh profiles; the user's autosave is unchanged.
- Evidence: none recorded.
- Note: Standing rule. In every job brief ("never stop :5173", restart only via `start.ps1` -Restart -NoBrowser, never touch the user's Unsaved work prompt).

**NFR-032 · No downloaded dependencies without OK** — *Standing rule* · deduced

- No new dependency that needs a download (e.g. a DOM test environment) is added without the user's OK; UI structure is tested with static markup and interaction with playwright e2e scripts against the dev server.
- Source: Deduced from build order: build_plan D24; build order: review_changes C12: Downloads need explicit permission.
- Check: `package.json` has no jsdom/happy-dom; e2e scripts exist for history panel and mixer.
- Evidence: `app/package.json` (no DOM test environment: only fflate, immer, react, react-dom, zustand; dev: types, vite, vitest, playwright-core, typescript, fontsource).
- Note: Briefs require the user's OK for new downloaded dependencies.

**NFR-033 · Wave 1 waits for the running jobs** — *Standing rule* · deduced

- Implementation wave 1 starts only after the render-defaults and realistic-cutting jobs are verified and committed, with all wave-1 briefs re-based on that commit.
- Source: Deduced from build-order decision 20: Those jobs edit files wave-1 roles also own (capture, styles, factory, zip, view controls).
- Check: Wave-1 base commit is after both jobs' commits.
- Evidence: build-order decision 20 (design notes, not in repo).
- Note: W1 has not started; render-defaults work is still uncommitted. Replaces: build_plan W1 'start now (base 91908a1)'.

**NFR-034 · Final end-to-end flow test** — *Not started* (owner: lead, last step before hand-over) · deduced

- A final end-to-end test runs the rebuilt app (`start.ps1` -Rebuild) through the main user flows: a new card per style, text with per-letter colours and fonts, photo import to AI select to cut with tool/skill/paper/glue changes, generate an asset and cut it out, save and load with reference photos, style swap after starting, UI themes, PNG export.
- Source: Deduced from work log 2 §7; work log 5 §7; work log 8 §7 item 6: U001 asks the developer to test itself; this flow list was planned and is still pending.
- Check: E2E run report covering each flow, with screenshots.
- Missing: No final end-to-end run with `start.ps1` -Rebuild yet.
- Note: Pending. GAP. Leftover.

**NFR-035 · Headless tests in Edge with GPU** — *Met* · deduced

- Headless visual tests run in the installed Microsoft Edge with GPU WebGL2 (playwright-core via `app/scripts/shot.mjs`).
- Source: Deduced from work log 1 §2; work log 3 §2: The user asked the developer to test itself (U001); Edge is present on Windows and gives real GPU WebGL2.
- Check: node `scripts/shot.mjs` renders a harness scene without errors.
- Evidence: `app/scripts/shot.mjs:11` (playwright-core), :38 (channel 'msedge'), :40 (--use-angle=d3d11).

**NFR-036 · No brand names in UI or assets** — *Met* (owner: none) · deduced

- No brand or product names appear in UI text or assets (e.g. Polaroid, Instax, Lomo, Holga, Kodak, Fuji, Game Boy, Windows, Mac, Amiga, MS Paint, Xerox, VGA, X-Acto); looks and tools get generic names.
- Source: Deduced from work log 3 standing constraints; work logs 4-8; work log 8 §3 (knife description): Avoids trademark issues in a public project; the knife description was changed to 'Craft knife'.
- Check: The brand-blocklist test passes; grep of `app/src` UI strings finds no listed brands.
- Evidence: The print option that carried a trade name is now "Stencil print (two inks)" (`app/src/ui/panels/LookSections.tsx:71`); the 18 Dec sweep of UI text found no brand names except the format name "VHS tape", which stays as a generic format. The brand test covers capture strings (`captureUi.test.ts`).
- Note: Checked 18 Dec: Source comments may still name tools for explanation; only visible text and assets are covered.

**NFR-037 · Generic glue names** — *Met* · deduced

- Glue type names in the UI are generic ('glue stick', 'white glue (PVA)', 'decoupage medium'), never brand names.
- Source: Deduced from contact design §6.6; contact design context Rules (Brands): Serves U014's glue controls under the no-brand-names standing rule.
- Check: UI text scan for brand names.
- Evidence: `app/src/model/glues.ts:4-12` (generic glue names).

**NFR-038 · Generic capture names** — *Met* · deduced

- Capture mode names use generic words, never brand or product names ('VHS' allowed).
- Source: Deduced from capture design A6 list; build order: build_plan §6 10c; build order: wave-1 capture-B brief amendment 5: No-brand-names standing rule applied to U006/U008 capture modes.
- Check: Text scan of mode names.
- Evidence: test 'no brand or product names anywhere a user can read them (checklist A6)' (`captureUi.test.ts:147`).

**NFR-039 · No recreation of existing games** — *Standing rule* · deduced

- No specific existing game is recreated.
- Source: Deduced from work log 3 standing constraints: Copyright/trademark caution for the retro capture looks.
- Check: Review of capture looks: generic styles only.
- Evidence: none recorded.
- Note: Standing rule. In every design brief; checked in design reviews.

**NFR-040 · UI look copies no game or app** — *Standing rule* · deduced

- The UI look is generic cut-paper and stop-motion craft and does not recreate any specific existing game's or app's look.
- Source: Deduced from UI design context Rules (No copying): Standing no-recreation rule.
- Check: Design review.
- Evidence: none recorded.
- Note: In every design brief; checked in design reviews.

**NFR-041 · No GPL or AGPL dependencies** — *Met* · deduced

- No AGPL or GPL dependencies are used (for example marchingsquares, potrace); in-house geometry code is kept.
- Source: Deduced from `RENDERING.md` §0 item 8: Licence compatibility of a public repo.
- Check: Dependency licence check of `package.json` and requirements.txt.
- Evidence: app dependencies: MIT, Apache-2.0 and OFL-1.1 only (node_modules `package.json`); `backend/.venv`: 71 installed packages, none GPL or LGPL in their metadata; `app/src/cut/` (in-house geometry).

**NFR-042 · Backend local-only with origin checks** — *Met* · deduced

- The backend listens only on 127.0.0.1 (port 8765 by default) and rejects every request whose Host is not this computer or whose Origin is not the app or the dev/preview server, so other websites can neither save, delete, start GPU jobs, read projects nor write the log.
- Source: Deduced from `backend/README.md` (app log, env vars); `LOCAL_AI.md` §6; work log 1 §2; work log 2 §2: Local-only app; protects against DNS rebinding and cross-site requests (CORS alone only stops reading the answer, not the request).
- Check: `backend/tests/guard_test.py` (57 checks: foreign Origin refused on reads, writes, deletes, form posts and preflights; rebinding Hosts refused without an Origin; the app's own origins pass) and applog_test origin and host checks (403).
- Evidence: `backend/guard.py` (installed for the whole app in `backend/server.py`, before any route); `backend/ai/config.py:125-126` (HOST 127.0.0.1, PORT 8765); `backend/applog.py:572-585` (the log's own JSON-only rule). Takes effect in a running backend at its next restart.
- Note: The Vite dev server on :5173 proxies /api to it with Origin http://localhost:5173, which is allowed.

**NFR-043 · Log endpoint limits** — *Met* · deduced

- The backend log endpoint accepts only same-origin JSON posts, at most 200 entries, 8 KB per entry and 512 KB per request, and the open-log endpoint takes no paths.
- Source: Deduced from crash-log brief §E backend; work log 6 §3 (crash commit 330094d): Security for U013's logging.
- Check: Backend tests for origin, content type and limits.
- Evidence: `backend/applog.py:49-54` (512 KB, 200 entries, 8 KB), :572-585; `backend/tests/applog_test.py`.

**NFR-044 · Logs hide the home folder** — *Met* · deduced

- Logs and crash reports returned by the backend show the user's home folder as %USERPROFILE%, never the real path.
- Source: Deduced from `backend/README.md` (previous_crash, GET /api/log): Privacy: the log viewer and any shared report must not expose the Windows user name.
- Check: applog test: crash_log_tail and server log lines contain %USERPROFILE% instead of the profile path.
- Evidence: `backend/applog.py:519-542`; `backend/tests/applog_test.py:681-700`.

**NFR-045 · No network use at runtime** — *Met* · deduced

- At runtime nothing uses the network except the local backend: Hugging Face runs offline with models pre-fetched by the downloader at pinned revisions, fonts are bundled (no external fonts or CDNs), and the server downloads models only if CCC_ALLOW_DOWNLOAD=1.
- Source: Deduced from `docs/ARCHITECTURE.md` (quality bar); `backend/README.md`; `LOCAL_AI.md` §6.2; `app/package.json` (@fontsource fonts): U001 asks for a local gen-AI model; a local-only app also protects privacy.
- Check: Run the app with the network disabled: all features with installed models work; no outgoing requests in the browser network log.
- Evidence: `backend/ai/config.py:25-27` (CCC_ALLOW_DOWNLOAD default 0), :48, :86 (pinned revisions); `backend/ai/hub.py:36-44` (local_files_only); `app/package.json` (@fontsource fonts bundled).
- Note: The explainer site is separate and may load web fonts. Offline is enforced by local_files_only, not by HF_HUB_OFFLINE.

**NFR-046 · Generic client name, no personal data** — *Standing rule* · deduced

- External requests (reference and research fetching) identify themselves with a generic client name and carry no personal data.
- Source: Deduced from mechresearch brief rules (research notes, not in repo); `references/14-paper-macro-textures/NOTES.md` (project client name); work logs 1-8 standing constraints; realistic-cutting brief Research and references: Privacy.
- Check: Fetch scripts send the generic client name; no personal fields in requests.
- Evidence: none recorded.
- Note: Standing rule. In every research and reference brief.

**NFR-047 · Downloads untrusted, never executed** — *Standing rule* · deduced

- Downloaded files are treated as untrusted: never executed, PDFs read only as text in temporary folders and never copied into the repo, and figures from papers never reproduced.
- Source: Deduced from mechresearch brief rules (research notes, not in repo); work logs 1-8 standing constraints; realistic-cutting brief Research and references: Security and copyright.
- Check: No PDFs or downloaded executables in the repo.
- Evidence: none recorded.
- Note: Standing rule. In every research and reference brief.

**NFR-048 · Peel breadcrumbs carry no content** — *Designed* (owner: build order: M2, W3) · deduced

- Peel log breadcrumbs record only the action, phase and glue state, never names, positions or ids.
- Source: Deduced from mark design §3.4 status line: Privacy standing rule for the crash log (U013).
- Check: Log entries from peel contain only act/ph/st.
- Evidence: mark design (design notes, not in repo). Missing: Not built.

**NFR-049 · Windows PC without admin rights** — *Met* · deduced

- Gluesday runs on the user's Windows 11 PC without admin rights: RTX 3080 with 10 GB VRAM shared with the desktop and the app's WebGL renderer, 32 GB RAM, portable Node and Git in tools/, and a Python 3.12 venv.
- Source: Deduced from `docs/ARCHITECTURE.md` (toolchain); `LOCAL_AI.md` §1; `backend/README.md` (VRAM / RAM strategy); work log 1 §1; work log 2 §5; work log 1 §3-4: All local AI and rendering budgets are sized for this machine.
- Check: `start.ps1` runs without elevation; models fit the VRAM cap.
- Evidence: `README.md:40-45` (portable tools, not in repo); `start.ps1`.
- Note: Hardware specs are generic, not personal data. tools/ is gitignored; README tells users to install Node 24+ and Python 3.12.

**NFR-050 · One-click start** — *Met* · deduced

- One-click start on Windows: start.bat / `start.ps1` build the app, start the backend detached and open Edge in app mode at http://127.0.0.1:8765/, with flags -Rebuild, -Restart and -NoBrowser.
- Source: Deduced from work log 2 §2; work log 3 §2: The user must be able to start the program without a dev setup (U001: start the program, test it).
- Check: Run start.bat on a clean checkout; the app opens in an Edge app window; each flag behaves as named.
- Evidence: `start.ps1:4-14` (-Rebuild, -Restart, -NoBrowser), :13 (Edge app mode), :19-20 (127.0.0.1:8765); start.bat.

**NFR-051 · README contents** — *Met* · deduced

- `README.md` explains what Gluesday is, how to start it (start.bat / `start.ps1`) and what is not in the repository (reference images, tools, venv, model weights; install Node 24+ and Python 3.12).
- Source: Deduced from work log 2 §7; work log 4 §3: Users of the public repo need setup instructions.
- Check: `README.md` has these sections.
- Evidence: `README.md:13-16` (start), :40-45 (not in the repository; Node 24, Python 3.12).
- Note: Written in commit cde5ee2.

**NFR-052 · `ARCHITECTURE.md` kept current** — *Met* (owner: none) · deduced

- `docs/ARCHITECTURE.md` is kept current: `start.ps1` flags, CCC_\* environment variables, POST /api/models/unload, worker pool, render rules, Render tab and scene rig/environment, capture pipeline, /api/log and diagnostics, undo history.
- Source: Deduced from work log 2 §7; work log 3 §7; work log 6 §7 item 4; work log 8 §7 item 6: Pending leftover in every later summary.
- Check: `ARCHITECTURE.md` has a section on each listed topic.
- Evidence: `docs/ARCHITECTURE.md` rewritten from the code: §1 `start.ps1` steps and flags (incl. -Stop), `backend/dev.ps1` -Restart / -Stop and its clean-stop marker handling, the CCC_\* environment variables, checks and tests; §3 code map; §4 undo; §5 the skill ladder; §6 worker pool and caches; §7.2 light rig and room, §7.3 capture pipeline, §7.4 render rules and compile budget, §7.5 Render tab; §8 history codec and "Versions and compatibility" (the "Backward compatibility (mandatory)" paragraph is gone); §9 autosave, crashes, the log and diagnostics; §10 request guard and the API table incl. POST /api/models/unload and /api/log; §13 being built now; §14 designed, not built yet. Spot check of 12 claims against the code: all match after the three DOC-044 lines were updated.
- Note: Keep it current with each wave; `backend/README.md` and the `applog.py` docstrings were updated for DOC-044 at the same time.

**NFR-053 · No crash probes in production** — *Met* · deduced

- Dev-only crash-probe code is absent from the production bundle.
- Source: Deduced from work log 6 §5 (left open): Test hooks for forcing crashes must not ship.
- Check: Build `app/dist` and grep it for the crash-probe string: no hits.
- Evidence: `app/src/ui/App.tsx:30` (the probe is loaded with React.lazy from `diag/devCrash` only when `import.meta.env.DEV`), :73-77 and :90-94 (the 'render' and 'region' mounts); `app/src/project/lifecycle.ts` no longer imports the probe; `app/src/diag/devCrash.ts:106` (default export, the only importer of `crashProbe.ts`); tests 'only devCrash.ts imports crashProbe.ts, and nothing imports either one statically' and 'every dynamic import of devCrash.ts is behind import.meta.env.DEV' (`app/src/diag/__tests__/devOnly.test.ts:45, :62`, untracked); `npx vitest run src/diag` 61/61. A production build (`npx vite build` to a temporary folder, 217 files) has 0 hits for CrashProbe, crashProbe, useCrashProbe, armCrashProbe, 'Test crash', devCrash, installDevCrashHooks and __gluesdayDiag in its code, and none of the 126 sources of main.js.map is a probe module. `node tests/diag/crash.mjs` (DEV) still passes all 36 checks, including the render and region probes. Not committed yet.
- Note: The source maps keep the DEV-gated source lines as text (sourcesContent), not as code.

**NFR-054 · Build info embedded** — *Met* · deduced

- The production build embeds build info (git hash), and the build never fails when git is unavailable.
- Source: Deduced from work log 6 §3 (`vite.config.ts` buildInfo): Crash logs must say which build crashed.
- Check: Build with git missing from PATH succeeds; the log shows build info.
- Evidence: `app/vite.config.ts:22-53` (build info; "Never fails the build").

**NFR-055 · No backward compatibility yet** — *Standing rule* · user

- No backward-compatibility work is done for now: no migrations of old project fields, no legacy look-parity gates and no old-reader tricks; existing compatibility code may stay until it gets in the way.
- Source: U022, 18 Dec. Standing-rules note no-backcompat-yet spells out how to apply it.
- Check: New designs contain no migration code or legacy parity gates.
- Evidence: build plan (design notes, not in repo) D17 and L8.
- Note: Briefs say no migrations or parity gates. Replaces: NFR-069 (Capture phase A legacy parity); NFR-068 (Capture legacy parity for old cards); NFR-067 (Old cards keep their exact look); NFR-066 (Backward compatibility mandatory); `docs/ARCHITECTURE.md` 'Backward compatibility (mandatory)'.

**NFR-056 · Keep a version field and migration seam** — *Met* · user

- Keep in mind that backward compatibility will be needed later: keep a version field and a migration seam.
- Source: U022, 18 Dec (also: standing-rules note no-backcompat-yet; build order D17 (design notes, not in repo)). 'keep in mind that it will need to be added at some point in the future'; the version field and seam are the developer's way of keeping that open.
- Check: Project files and autosaves carry a format version, a single normalise/migrate entry point exists, and a 'Compatibility to add later' list is kept.
- Evidence: `app/src/project/zip.ts:57` (CURRENT_VERSION 1), :204-308 (normalizeProject).

**NFR-057 · Version field on every stored format** — *Partly met* (owner: build order: W1 M1) · deduced

- Project files, autosave records, saved undo history and peel state each carry a format version field (e.g. Project.version, PeelState v:1).
- Source: Deduced from standing-rules note no-backward-compat-yet; work log 7 §3, §5 (markdesign PeelState v:1); work log 8 standing constraints: No backward compatibility now (U022), but it must be addable later.
- Check: Inspect saved files and autosave records: every top-level record has a version.
- Evidence: `app/src/project/zip.ts:218` (version 1); `app/src/project/autosave.ts:75` (v:1); `app/src/project/history/format.ts:24-26`. Missing: Peel state does not exist yet; UI prefs have no version.

**NFR-058 · One migration seam on load** — *Partly met* (owner: build order (H3b W2; M1 W1 for normalizePeel)) · deduced

- All loading passes through one migration seam (normalizeProject, normalizePeel) where compatibility can be added later.
- Source: Deduced from standing-rules note no-backward-compat-yet; work log 7 §5 (normalizePeel seam); work log 8 standing constraints: U022: compatibility 'will need to be added at some point in the future'.
- Check: Code review: open, autosave restore and crash recovery all call normalizeProject.
- Evidence: `app/src/project/zip.ts:204` (normalizeProject on open); `app/src/project/history/record.ts:174`. Missing: Autosave restore bypasses normalizeProject (`autosave.ts:821`); normalizePeel not built.

**NFR-059 · Compatibility-to-add-later list** — *Met* (owner: build order: L8) · deduced

- A 'Compatibility to add later' list records each compatibility item skipped (e.g. defaults for old fields such as rig, handling and paperTexture, legacy finish to capture, legacy look calibrations, the .xmascard reader), and each design's open questions name the compatibility work needed later.
- Source: Deduced from standing-rules note no-backward-compat-yet; work log 7 standing constraints; work log 8 standing constraints: Without a list, the deferred compatibility work will be forgotten.
- Check: A repo doc holds the list.
- Evidence: the section 'Compatibility to add later' in this file (committed 852155e) gathers the skipped items from the history, mark, contact, capture, UI, workspace, print-adjust and glitter/sticker designs; `docs/ARCHITECTURE.md` §8 points to it.
- Note: Each wave adds the compatibility work it skips; L8 owns keeping the list complete.

**NFR-060 · No file migrations in the core build** — *Standing rule* · deduced

- No file migrations during the core build: the project version stays at its current value and new fields get only guards in normalizeProject (the one migration seam), plus a version field per sub-structure (e.g. peel v; v > 1 is rejected with a warning).
- Source: Deduced from U022 (18 Dec); build order: build_plan D17; build order: wave-1 M1 brief: User: no backward compatibility now, but keep it possible later.
- Check: CURRENT_VERSION unchanged across waves; no legacy readers in the diff.
- Evidence: build plan (design notes, not in repo) D17.
- Note: Deferred compatibility lists (contact 1-9, markdesign K1-K9, capture) go to later wave L8. Briefs allow only guards in normalizeProject.

**NFR-061 · New fields optional and guarded** — *Designed* (owner: build order: model-mixer, W1) · deduced

- New contact and mixer fields are optional with clear defaults, and the single project migration entry point (normalizeProject) only guards them (clamp, two decimals, drop non-finite, keep unknown numeric channel keys); old cards are not converted.
- Source: Deduced from contact design §8 (D19); contact design open questions 'Compatibility to add later': Serves U022 (no backward compatibility yet, but keep it possible).
- Check: normalizeMaker / normalizeLayerContact unit tests; version field present.
- Evidence: contact design (design notes, not in repo) (model-mixer brief). Missing: Not built.
- Note: Later work: maker migration, cut.skill meaning of saved cards, old look parity, cutScale/grain pinning, history snapshot conversion, gate M8.

**NFR-062 · Normalisers never throw** — *Designed* (owner: build order: model-mixer, W1) · deduced

- Project normalisers for new fields never throw: 10 000 random JSON values give valid output, unknown fields are dropped, and a second pass returns the same object by reference.
- Source: Deduced from U022 (18 Dec); build order: wave-1 model-mixer brief gates; build order: wave-1 M1 brief (U11): With no migrations, normalizeProject guards are the only protection against bad files and the seam for later compatibility.
- Check: Fuzz tests for normalizeMaker, normalizeLayerContact, normalizePeel.
- Evidence: contact design (design notes, not in repo) (model-mixer brief). Missing: Not built.

**NFR-063 · Peel data migration seam** — *Designed* (owner: build order: M1, W1) · deduced

- Peel data loads only through one migration seam (normalizePeel) that never throws, returns valid data by reference, repairs or drops bad records, and refuses to load peel data from a newer format version with a warning.
- Source: Deduced from mark design §3.8; mark design §6.1 U11; mark design open questions 'Compatibility to add later': Serves U022 (no backward compatibility yet, keep a seam) and robustness.
- Check: U11 fuzz: 10 000 random JSON trees never throw, output valid, idempotent by reference.
- Evidence: mark design (design notes, not in repo) (M1 brief). Missing: Not built.
- Note: Later: version bump policy, chained migrations, fixtures per release, read-only newer data, rules version per event.

**NFR-064 · Default changes affect new cards only** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: Tell the user once that old saved cards keep their own camera settings (lead decision 29).

- Default value changes affect new cards only (creation, style switch with an untouched camera, Camera to style); old files keep their stored capture values and no migration is written.
- Source: Deduced from U022 (18 Dec); render defaults design §B; render defaults context: No-backward-compatibility rule; files store their own capture.
- Check: Open an old file: capture unchanged.
- Evidence: New defaults are written only at createProject, applyStyle with an untouched camera, and the resets (`styleDefaults.test.ts:296-329`); no migration code was added. Old files keep their stored values: `app/src/project/__tests__/zip.test.ts` 'an old zine file stays its legacy scan, not the new card's scanner' (depthBlur stays LEGACY_SCAN_DEPTH_BLUR, dust 0) and 'a new file of every style round-trips its capture exactly'; `capture.test.ts` pins the legacy camera keys to the pre-change values. Committed in 0f93b40.

**NFR-065 · Non-copies keep their old looks** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Pieces that are not copies derive all their looks exactly as before the copy seeds were introduced (new optional fields absent = old behaviour), so no migration is needed.
- Source: Deduced from U022 (18 Dec); UI motion design §2.2: Keeps existing cards stable while adding the seed split.
- Check: Self-test 'non-copies derive exactly as today'.
- Evidence: build plan (design notes, not in repo) L3 (imperfect copies). Missing: Not built.

**NFR-070 · All randomness seeded** — *Met* · deduced

- All randomness is seeded so a project re-renders identically, and 're-cut' means choosing a new seed.
- Source: Deduced from `docs/ARCHITECTURE.md` (quality bar); `RENDERING.md` §1; work log 1 §2: Determinism and reproducible undo/history previews.
- Check: No Math.random in build, cut, render or animation code paths.
- Evidence: `app/src/util/random.ts:22-48` (mulberry32, hashSeed).
- Note: Math.random only for session ids (`diag/session.ts:184`, `autosave.ts:316`).

**NFR-071 · Harness renders deterministic** — *Met* · deduced

- Harness renders are deterministic: with fixed ids the same scene renders byte-identically across two runs, and every diff against the previous wave's baseline must be explained by an intended change.
- Source: Deduced from build order: build_plan §7 step 8; build order: wave-1 capture-B brief; work log 5 §5 (F6); work log 6 §2; work log 8 §2: Determinism makes regressions visible.
- Check: `compare.mjs` against baselines/w&lt;N>/.
- Evidence: `app/src/harness/determinism.ts:1-15` (ids=fixed); build plan (design notes, not in repo) §7 step 8 (baseline compare).
- Note: F6 (random ids outside `render.ts`) was assigned to capture phase A, model-A0.

**NFR-072 · Renders deterministic** — *Standing rule* · deduced

- Renders are deterministic: no temporal accumulation and no per-frame random seeds, noise seeded by piece id and position in mm, bakes keyed by content (lights, room, paper) and never by view, and the viewport and export match at equal zoom.
- Source: Deduced from `RENDER_REALISM.md` §0; insights_render C3 (research notes, not in repo); `RENDERING.md` §1: A project must re-render identically; exports must look like the viewport.
- Check: Render the same scene twice and export at viewport zoom: pixel-identical.
- Evidence: `references/research/RENDER_REALISM.md` §0 (constraints); build plan (design notes, not in repo) §7 step 8.
- Note: Per-wave baseline compare.

**NFR-073 · Tests deterministic** — *Met* · deduced

- Tests are deterministic: unit tests (vitest, node environment) cover pure logic, harness scenes render with fixed ids and seeds (ids=fixed) so screenshots compare across runs, and backend unit tests run without a server or GPU where stated.
- Source: Deduced from `docs/ARCHITECTURE.md` (toolchain); `app/src/harness/determinism.ts`; `backend/README.md` (tests): Autonomous work needs self-testing (U001 'do tests yourself') with repeatable results.
- Check: Two harness runs of the same scene produce identical screenshots; vitest has no flaky tests.
- Evidence: `app/src/harness/determinism.ts:1-15`; vitest in node environment (no DOM package).

**NFR-074 · Contact effects hashed on millimetres** — *Designed* (owner: build order: T1-T6, W1-W6) · deduced

- Every random term in contact, glue and edge effects is hashed on paper millimetres, arc length or a stored seed, so scene=contact with ?ids=fixed renders byte-identically across two runs.
- Source: Deduced from contact design §9 determinism D-1: Determinism standing rule applied to U014; also needed so U015 history and U017 marks reproduce exactly.
- Check: D-1 byte-identical runs.
- Evidence: contact design (design notes, not in repo) (tests-gates brief). Missing: scene=contact not built.

**NFR-075 · Peel code deterministic** — *Designed* (owner: build order: M1, W1) · deduced

- Peel-mark and editing-mode code is deterministic: no Math.random or Date.now; seeds come from hashSeed and times are passed in as arguments.
- Source: Deduced from build order: wave-1 M1 brief gates: Saved history and undo must replay identically.
- Check: Source scan of peel/\*; identical outputs across runs.
- Evidence: mark design (design notes, not in repo) (M1 brief). Missing: Not built.

**NFR-076 · Defaults a pure function of style and skill** — *Met* (owner: none) · deduced

- Default values are a pure, deterministic function of style and skill (rounded and clamped, no randomness), identical in workers and the harness.
- Source: Deduced from render defaults design §C Determinism: Reproducible cards and tests.
- Check: Purity test: equal JSON on two calls.
- Evidence: `app/src/model/defaultsSkill.ts` (`round3`, `nudge`, `captureDefaults`, `defaultsSkill`) and `captureStyles.ts:69-87` (`styleCaptureFor`) are pure: rounded to 3 decimals with a fixed tie rule, clamped, no Math.random, and they import only model files (no DOM, so the same in workers and the harness). `defaultsSkill.test.ts:58-63` (ties) and `:144-152` assert equal JSON, and the same memoised object, on two calls for all five levels, the midpoints and every style. Committed in 0f93b40.

**NFR-077 · Copies reproducible** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Copies are reproducible: their seeds are a pure function of the source, the new id, the mode and the skill, so undo, redo, history jumps and reopening rebuild them bit-identically; nothing uses Math.random after the id is created.
- Source: Deduced from U019 (18 Dec); UI motion design §2.8, gate G-C4: Determinism for history and files.
- Check: G-C4.
- Evidence: build plan (design notes, not in repo) L3. Missing: Not built.

**NFR-078 · Sticker lay plan deterministic** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Sticker rendering is deterministic: the lay plan is a pure function of seed, lay counter, skill, face, grain and outline and is not stored; only misalignment (in the transform) and wear (in the peel store) are stored.
- Source: Deduced from U021 (18 Dec); sticker design §2, T2: Reopen and replay identically.
- Check: T2: same fields and glue-map hash twice and across a worker restart.
- Evidence: build plan (design notes, not in repo) L5. Missing: Not built.

**NFR-079 · Glitter simulation deterministic and local** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- The glitter simulation is deterministic and local (counter-based randomness per particle; no Math.exp/sin/pow/log/atan2 in decisions) and runs in its own worker with a main-thread fallback in ≤ 8 ms slices; it never competes with piece rebuilds.
- Source: Deduced from U031 (18 Dec); glitter design §3.2-§3.3, G-D2: Same bytes on every machine and thread.
- Check: G-D1, G-D2 locality test.
- Evidence: build plan (design notes, not in repo) L5. Missing: Not built.

**NFR-080 · Physical millimetres at 300 dpi** — *Met* · deduced

- Physical parameters are in millimetres and the canvas is 300 dpi (11.81 px/mm), so effects keep their real-world size at any zoom or export size.
- Source: Deduced from work log 1 §2; work log 3 §2: Paper effects (fibres, tooth, edge wobble) only look real at their physical scale.
- Check: Export the same card at two sizes; edge features measure the same in mm.
- Evidence: `app/src/model/units.ts:33` (canvasFromPreset dpi 300).

**NFR-081 · Builds in a worker pool** — *Met* · deduced

- Cutting, rasterizing and glue-map building run in a module Web Worker pool, off the main thread.
- Source: Deduced from work log 3 §2; work log 2 §7 (round 2 engine): Main-thread builds took about 40 s for the style gallery and froze the UI.
- Check: Harness with workers=N builds off the main thread; style gallery renders in under 10 s (measured 7.9 s).
- Evidence: `app/src/build/worker/pool.ts:447` (module workers).

**NFR-082 · Worker builds bit-identical** — *Met* · deduced

- Worker-pool builds produce output bit-identical to the main-thread build path.
- Source: Deduced from work log 3 §2: Determinism must not depend on where a piece was built.
- Check: Harness render with workers=0 and workers=4 gives identical hashes; builder tests pass.
- Evidence: test 'worker path is bit-identical to the main thread' (`build/__tests__/pieceJobs.test.ts:95`).

**NFR-083 · Rapid edits coalesce rebuilds** — *Met* · deduced

- Rapid successive edits are coalesced into a single rebuild.
- Source: Deduced from work log 3 §2: Dragging a slider must not queue dozens of expensive cut rebuilds.
- Check: Fire 20 edits in 100 ms; the builder performs one build of the final state.
- Evidence: test 'coalesces rapid changes…' (`build/__tests__/builder.test.ts:82`).

**NFR-084 · Half resolution during gestures** — *Met* · deduced

- While the user is dragging or actively editing, previews build and render at reduced (half) resolution, and full resolution follows when the gesture ends.
- Source: Deduced from work log 3 §2; work log 8 §2 (Engine.frame): Keeps interaction responsive on large cards.
- Check: engine.getStatus() during a drag reports interactive/half resolution; after release a full-resolution frame is drawn.
- Evidence: `app/src/engine/Engine.ts:408-409` (0.5 scale while interacting); `app/src/ui/viewport/Viewport.tsx:262,395,500,637` (setInteracting).
- Note: The view renders at scale min(1, zoom × devicePixelRatio × 1.25), 0.5 while interacting.

**NFR-085 · Frame and build time budgets** — *Partly met* (owner: build order: tests-gates) · deduced

- A 5×7 card (1500×2100 px) with about 30 pieces re-renders in under 50 ms on the RTX 3080, and building a piece from a full-card photo takes under 400 ms.
- Source: Deduced from `docs/ARCHITECTURE.md` (quality bar); work log 1 §3 (ARCHITECTURE quality bar): Interactive editing.
- Check: Perf harness timings on the RTX 3080.
- Evidence: `app/src/harness/scenes/render.ts:12,659` (perf scene; median 10.7 ms recorded). Missing: No gate for the 400 ms piece build from a full-card photo.

**NFR-086 · 60 fps while editing** — *Standing rule* · deduced

- The demo card holds 60 fps while editing; the 32-piece perf scene is re-run after every render change (median 10.7 ms today on the RTX 3080).
- Source: Deduced from mechresearch brief constraints (research notes, not in repo); insights_render C2 (research notes, not in repo); `RENDER_REALISM.md` §0: Realism additions must not cost interactivity.
- Check: Perf scene median frame time recorded per wave; demo card ≤16.7 ms.
- Evidence: `app/src/harness/scenes/render.ts:659` (perf scene); build plan (design notes, not in repo) §7 step 7. Missing: 60 fps on the demo card is not measured.
- Note: Perf scene re-run after render changes.

**NFR-087 · Glue map under 100 ms** — *Partly met* (owner: build order: tests-gates) · deduced

- Building a glue map takes under 100 ms (computed at half resolution).
- Source: Deduced from work log 2 §7 (round 2 glue): Round-2 performance target for the glue pipeline.
- Check: Glue map timing in the gluedebug page or tests is under 100 ms.
- Evidence: test 'big rect (2200 x 2100 px) builds within budget' (`glue/__tests__/glueMess.test.ts:186-199`). Missing: The test asserts < 500 ms, not < 100 ms (its comment says 55-75 ms).

**NFR-088 · Image layers capped at 3200 px** — *Met* · deduced

- Image layers build at no more than 3200 px on their longest side.
- Source: Deduced from work log 1 §2; work log 7 §2: Caps memory and build time for large photos (MAX_IMAGE_BUILD_DIM).
- Check: Import a 6000 px photo; the built piece is at most 3200 px on its longest side.
- Evidence: `app/src/build/imageSources.ts:10` (MAX_IMAGE_BUILD_DIM 3200).

**NFR-089 · First frame under 5 s** — *Partly met* (owner: build order: tests-gates) · deduced

- The first frame after a cold start appears in under 5 s, using KHR_parallel_shader_compile warm-up.
- Source: Deduced from work log 2 §5, §7; work log 3 §2; work log 5 §5: First-launch shader compiles took 26-40 s on ANGLE/D3D11.
- Check: Cold launch timing: warm-up under 5 s (measured 3.12 s).
- Evidence: `app/src/render/glkit.ts:25,35-39` (KHR_parallel_shader_compile); `app/src/engine/Engine.ts:68`. Missing: No recorded cold-start < 5 s measurement.

**NFR-090 · Reduce the piece shader warm compile** — *Planned* (owner: build order: perf role) · deduced

- Reduce the warm-launch compile of the render-piece program (measured about 2.2 s).
- Source: Deduced from work log 3 §5 item (s); work log 4 §7 item 6; work log 5 §7: Round-2 leftover listed as unassigned; slow relaunch hurts the editing loop.
- Check: compilebench on a warm launch shows render-piece compile well below 2.2 s.
- Missing: Not started; render-piece still compiles in about 2.2 s on a warm launch.
- Note: Assigned 18 Dec to the perf role of the build order (lead). The W1 compile spike (rc-P0) measures the ledger but does not reduce render-piece.

**NFR-091 · No main-thread long tasks in rebuilds** — *Planned* (owner: build order: perf role) · deduced

- Avoid main-thread long tasks during rebuilds: the PieceCache coverage loop and texture upload (150-180 ms) and lettering source generation (35-50 ms; 350-750 ms long task on cold start) are moved off the main thread or reduced.
- Source: Deduced from work log 3 §5 item (r); work log 5 §7 (unassigned): Long tasks cause visible stutter while editing.
- Check: Performance trace while editing shows no main-thread task over 50 ms from these sources.
- Missing: Not started; the long tasks are still there.
- Note: Assigned 18 Dec to the perf role of the build order (lead).

**NFR-092 · Redraw after a late shader warm-up** — *Met* · deduced

- After a late shader warm-up settles (past the 90 s timeout), the view redraws by itself.
- Source: Deduced from work log 3 §5 item (e); work log 4 §7 (cutfix): Otherwise the canvas stayed stale until the next edit.
- Check: engine `warmup.test.ts`.
- Evidence: `app/src/engine/Engine.ts:68` (WARM_TIMEOUT 90 s), :272-276 (redraw after late warm-up).

**NFR-093 · Shader compile budget ledger** — *Standing rule* · deduced

- Shader compile cost on ANGLE/D3D11 stays within the ledger: render-piece ≤1.20× the earlier HEAD (shared by all PIECE_FS additions, which must be ALU-only, outside loops and add no samplers), render-shadow ≤70 ms (ratio ≤1.29), render-under ≤60 ms, render-height ≤20 ms and any new small program ≤60 ms; cold compile is measured before and after every shader change.
- Source: Deduced from `RENDER_REALISM.md` §0; insights_render C1 (research notes, not in repo); contact design compile ledger (design notes, not in repo); work log 5 §5; work log 7 §2; work log 8 §2; contact design §9 P0, P1; build order: build_plan D23; build order: wave-1 rc-P0 brief; work log 7 §5 (contact design); work log 5 §5 (shadow 53 vs 41.5 ms): PIECE cold compile (about 2.1 s) is the bottleneck and render-piece is already near 1.19 of its cap.
- Check: Compile ledger measurement per wave.
- Evidence: build plan (design notes, not in repo) D23 and §7 step 7 (compilebench seq against the ledger).
- Note: Cut order on overrun is set per wave (build order). If the spike fails, the cut order applies before any stage lands. Also recorded as: "The main piece shader stays within its compile budget (render-piece ≤ 1.20× the reference), with per-role compile allowances measured before contact shaders land and a fixed cut order if over budget (R-18, R-13, R-12, R-15 Neugebauer, R-16 fine octave, then the contact design's order)." Run by the developer each wave.

**NFR-094 · New features in small programs** — *Standing rule* · deduced

- New render features go into new small shader programs (e.g. render-under, render-peel, capture), not into render-piece; roles told not to touch render-piece make no shader changes there.
- Source: Deduced from work log 7 §2; work log 8 §2; work log 7 §5 (contact and mark designs): render-piece is at its compile cap.
- Check: git diff of `render/shaders/piece.ts` per feature is empty or compile-neutral; new programs exist for the feature.
- Evidence: build plan (design notes, not in repo) D23 and §7 step 7 (compilebench seq against the ledger).
- Note: Run by the developer each wave.

**NFR-095 · One output per GPU program** — *Standing rule* · deduced

- Every GPU program writes a single output (no multiple render targets); anything needing a second target is a new small program.
- Source: Deduced from `RENDER_REALISM.md` §0; insights_render C4 (research notes, not in repo); work log 3 §2; work log 4 §2; contact design §9 hard rules; contact design context Render rules: Renderer architecture constraint (why HEIGHT_FS exists).
- Check: Code review of new programs.
- Evidence: `app/src/render/Renderer.ts:401,461,1376` and `glue/gluePass.ts:204` (single drawBuffers output); build plan (design notes, not in repo) D23.
- Note: Run by the developer each wave.

**NFR-096 · No getExtension after compiles start** — *Met* · deduced

- No WebGL getExtension call happens after shader compiles have started.
- Source: Deduced from work log 3 §2: Calling getExtension mid-compile caused problems with parallel compile on ANGLE.
- Check: Grep: all getExtension calls happen in renderer init before warmUp.
- Evidence: `app/src/render/glkit.ts:25,35-39` (all getExtension calls in the constructor).

**NFR-097 · Capture shaders use explicit LOD** — *Met* · deduced

- Capture-stage shaders sample textures only with textureLod or texelFetch.
- Source: Deduced from work log 5 §2: Render rule from the capture design (avoids derivative-based sampling issues and extra cost).
- Check: Grep render/shaders/capture\*.ts and `native.ts`: no plain texture() calls.
- Evidence: `app/src/render/shaders/capture.ts` and `native.ts` (only textureLod / texelFetch).

**NFR-098 · Accumulation draws colour only** — *Met* · deduced

- Draws into the accumulation target enable only its colour attachment.
- Source: Deduced from work log 5 §2: Render rule from the capture design to avoid writing the height buffer by accident.
- Check: Code review of Renderer draw calls into acc.
- Evidence: `app/src/render/Renderer.ts:401,461,1376`; `app/src/glue/gluePass.ts:204`.

**NFR-099 · No big shader loops or variants** — *Standing rule* · deduced

- Shader code avoids big loops and extra program variants.
- Source: Deduced from work log 3 §2: ANGLE/D3D11 compile cost grows with loops and variants and is the bottleneck on Windows.
- Check: Compile benchmarks stay within their caps.
- Evidence: build plan (design notes, not in repo) D23.
- Note: Checked by compile ledger each wave.

**NFR-100 · WebGL context restored in place** — *Planned* (owner: build order: L8) · deduced

- When the WebGL context is lost, the renderer restores it and redraws without a page reload.
- Source: Deduced from work log 6 §5, §7 item 4; work log 7 §7 item 5; work log 8 §7 item 6: Left open by the crash-logging work item; today a toast asks the user to reload.
- Check: Force WEBGL_lose_context lose/restore; the card redraws with no reload and no data loss.
- Evidence: `app/src/diag/install.ts:171-190` (toast asks for a reload). Missing: No in-place context restore.
- Note: Leftover, assigned 18 Dec to the build order's L8 (deferred items) by the lead.

**NFR-101 · Render realism GPU budget** — *Designed* (owner: build order: realism-a W5, realism-b W6) · deduced

- Render realism additions to the piece shader are ALU-only (no new texture samplers), add at most 0.5 ms GPU in total, stay deterministic and keep one output per program; the shadow render stays ≤ 70 ms.
- Source: Deduced from build order: build_plan D15 constraints, §3.1; `RENDER_REALISM.md` §0; insights_render C2 (research notes, not in repo): Research insights must fit the GPU and compile budget.
- Check: Per-role compilebench delta and GPU timing in hand-over.
- Evidence: render realism spec R-01..R-25 (design notes, not in repo); `references/research/RENDER_REALISM.md` §5. Missing: Not built.

**NFR-102 · Zero uniforms reproduce the old output** — *Standing rule* · deduced

- Every new shader uniform's zero (default) value reproduces the previous output exactly, so features can land in stages without changing renders.
- Source: Deduced from build order: build_plan D15, D22: Staged waves must not change existing renders unexpectedly.
- Check: Harness scenes equal the previous wave's commit except intended changes.
- Evidence: build plan (design notes, not in repo) D15/D22, §7 step 8.
- Note: Baseline compare each wave.

**NFR-103 · Contact render-under budget** — *Designed* (owner: build order: rc S0b-S2c, T1-T6, W1-W6) · deduced

- The contact 'render-under' program compiles in the parallel pool in ≤ 0.25x the piece program's time and is ready before it; the height pass grows by ≤ 20 ms and the shadow pass stays ≤ 70 ms; the warm-up critical path grows by ≤ 2 %.
- Source: Deduced from contact design §9 P2-P5: Shader compile cap while adding U014's under-map.
- Check: warmTimes measurements.
- Evidence: contact design (design notes, not in repo). Missing: Not built.

**NFR-104 · Contact frame cost** — *Designed* (owner: build order: rc S0b-S2c, T1-T6, W1-W6) · deduced

- Contact realism costs ≤ +1.5 ms per frame at scale 0.5 and ≤ +2.5 ms at scale 1 on scene=perf, ≤ +4 ms on the 30-piece contact stress scene, and a mixer drag ≤ +2 ms per frame at scale 0.5.
- Source: Deduced from contact design §9 P6-P8: Performance bar for U014.
- Check: Frame-time gates P6-P8.
- Evidence: contact design (design notes, not in repo). Missing: Not built.

**NFR-105 · Contact VRAM budget** — *Designed* (owner: build order: rc S0b-S2c, T1-T6, W1-W6) · deduced

- Contact realism adds ≤ 16 MB of VRAM per viewport and per export tile, and ≤ 96 MB at the peak of a 6000 px export of the stress scene.
- Source: Deduced from contact design §9 P9, P10: Memory bar for U014's contact effects.
- Check: Gates P9, P10.
- Evidence: contact design (design notes, not in repo). Missing: Not built.

**NFR-106 · Contact effects tile-safe** — *Designed* (owner: build order: rc S0b-S2c, T1-T6, W1-W6) · deduced

- Contact effects are tile-safe: forced 1000 px tiles differ by ≤ 1/255 at seams and the viewport differs from the export by ≤ 2/255.
- Source: Deduced from contact design §9 P11, D-2, D-3: Viewport must match export for U014's contact effects.
- Check: Gates P11, D-2, D-3 including the three-deep stack and foam rake case.
- Evidence: contact design (design notes, not in repo). Missing: Not built.

**NFR-107 · Contact cut order if over budget** — *Designed* (owner: build order: rc S0b-S2c, T1-T6, W1-W6) · deduced

- If a budget gate fails, effects are cut in a fixed order (coarse relief, cockle rim derivative, wet mottle, dry transmit over lowers, ring dilation, under-map cache), but the floating fix, the drape, wet see-through, the mixer and the grain/scale rules are never cut.
- Source: Deduced from contact design §9 cut order and never-cut list: Protects U014's core under the compile cap.
- Check: Handoffs state which cuts were applied, if any.
- Evidence: contact design (design notes, not in repo). Missing: Not built.

**NFR-108 · Contact harness scene** — *Designed* (owner: build order: rc S0b-S2c, T1-T6, W1-W6) · deduced

- A harness scene 'contact' provides the variants V1-V22 (including the butted pair, foam standoff, starved maker, rotation, scale and grain sweeps) with URL parameters for press, spread, amount, wet, maker, light, rotation, scale and stress.
- Source: Deduced from contact design §11 Harness: Needed to verify U014, U020, U026-U029.
- Check: `harness.html`?scene=contact renders every variant.
- Evidence: contact design (design notes, not in repo). Missing: Not built.

**NFR-109 · Peel event size budget** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- 100 peel events take ≤ 72 KB raw (≤ 15 KB deflated) and one history step at 1000 events adds ≤ 1.5 KB.
- Source: Deduced from mark design §3.2; mark design §6.4 P9, P10: Serves U015/U017: marks travel in files and history.
- Check: P9, P10 measured with real clips and lettering.
- Evidence: mark design (design notes, not in repo). Missing: Not built.

**NFR-110 · No wall-clock time in peel events** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel events store no wall-clock time; only a wet deposit's time is kept until its glue would have set, and it is stripped for sharing.
- Source: Deduced from mark design §3.2; mark design open questions Q11: Privacy standing rule applied to U016's recorded moves.
- Check: Event JSON has no 'at' field; stripForShare removes peel.wet.
- Evidence: mark design (design notes, not in repo). Missing: Not built.

**NFR-111 · Peel recording cost** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Recording peel events costs ≤ 2 ms per update synchronously, the deferred footprint split ≤ 30 ms at idle, a flush ≤ 8 ms and a put-down ≤ 0.2 ms.
- Source: Deduced from mark design §3.4; mark design §6.4 P1-P3: Performance bar so U016's recording never slows editing.
- Check: E7 performance gates.
- Evidence: mark design (design notes, not in repo). Missing: Not built.

**NFR-112 · Peel marks render budget** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Peel marks appear on screen ≤ 150 ms after a peel and cost ≤ 0.5 ms per frame at 20 marked targets and ≤ 0.05 ms with none; their program compiles in ≤ 150 ms (≤ 0.3x the table program, idle-warmed) and uses ≤ 32 MB of tiles, with the piece shader's compile ratio unchanged.
- Source: Deduced from mark design §4.2; mark design §6.4 P5-P8, P11: Shader compile cap and frame budget for U016's marks.
- Check: E7 gates.
- Evidence: mark design (design notes, not in repo). Missing: Not built.
- Note: Dry fit cards and cards without marks never compile the peel program.

**NFR-113 · Peel restore budget** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Restoring 1000 peel events across 150 history steps takes ≤ 1.5 s, a For keeps step takes ≤ 30 ms, 'As if glued all along' with 300 events shows first marks in ≤ 0.5 s and all in ≤ 5 s, and a 300-move Dry fit session grows the deflated autosave by ≤ 40 KB.
- Source: Deduced from mark design §6.4 P4b, P12, P14, P15: Performance bars for U015-U019.
- Check: E7, E13.
- Evidence: mark design (design notes, not in repo). Missing: Not built.

**NFR-114 · Peel event recording budget** — *Designed* (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)) · deduced

- Recording a peel event and labelling it takes ≤ 0.2 ms; classifying the footprint of 50 letters over 3 surfaces takes ≤ 30 ms.
- Source: Deduced from build order: wave-1 M1 brief gates P1, P1b: Mark tracking must not slow edits.
- Check: Medians and p95 in the M1 hand-over.
- Evidence: mark design (design notes, not in repo). Missing: Not built.

**NFR-115 · History cost budgets** — *Partly met* (owner: build order: H2 W1, H3 W2) · deduced

- History costs stay small: a saved history ≤ 16 KB typical and ≤ 48 KB for a large card, file growth ≤ 2 %, saving ≤ 20 ms extra, opening ≤ 120 ms typical and ≤ 300 ms worst, autosave ≤ 5 ms extra, memory ≤ 1.2x objects, a step push ≤ 20 µs, autosave history ≤ 4 MB and peeking at a file's history ≤ 500 ms.
- Source: Deduced from history design gates G1-G7, G9, G11; work log 6 §5 (H1 gates); work log 6 §5; build order: build_plan W2 H3a/H3b gates; build order: wave-1 H2 brief gate G7: Performance and size bar for U015.
- Check: History gates G1-G11.
- Evidence: `app/src/project/history/format.ts:73-95` (GATES); test 'G3 save encode…' and 'G4 open restore…' (`gates.test.ts`); test 'the autosave cap on a real card (gate G9)' (`trim.test.ts`). Missing: G5, G7, G8, G10, G11 need the wired app.
- Note: Gate meanings are defined in the history design (not in this source).

**NFR-116 · Recent builds cached per layer** — *Designed* (owner: build order: H2, W1) · deduced

- The builder keeps the last 3 finished builds per layer (memory-capped, oldest evicted first) so returning to a recent history step needs no rebuild, and scrubbing 20 rows quickly starts at most 2 builds per layer.
- Source: Deduced from build order: build_plan D9; build order: wave-1 H2 brief §4: Needed for fast hover preview; also reused by the mark bake and UI design.
- Check: `builderRetention.test.ts`: retained key → 0 builds; 20 prewarm tokens → ≤ 2 builds per layer; cap eviction.
- Evidence: history design (design notes, not in repo). Missing: Builder retention not built.

**NFR-117 · Presets never rebuild pieces** — *Met* · deduced

- Changing a preset or grade never rebuilds pieces, and a light-pad drag renders at ≤ 0.5 scale until release.
- Source: Deduced from paper design brief_ui; paper design review checklist: Serves U032 (live preview) for render settings.
- Check: Build counter 0 during preset/grade changes.
- Evidence: test 'the render environment (extra lights, room, mood, paper look) never rebuilds pieces…' (`builder.test.ts:34`); `app/src/ui/panels/scene/LightPad.tsx:7,167` (setInteracting); `app/src/engine/Engine.ts:408-409`.

**NFR-118 · Paper and lighting budget** — *Partly met* (owner: build order: tests-gates) · deduced

- Paper and lighting work keeps the piece compile ≤ +20 %, the shadow render ≤ 60 ms, frames ≤ +3 ms, 30 pieces under 50 ms, environment baking only on change, and ≤ 12 MB extra VRAM.
- Source: Deduced from paper design review checklist (performance): Performance bar for U002-U004.
- Check: Performance gates.
- Evidence: commit c535f82 (paper and lights); `app/src/harness/scenes/render.ts:659`. Missing: No recorded numbers for compile +20 %, shadow 60 ms, 12 MB.

**NFR-119 · Export matches the viewport** — *Partly met* (owner: build order: W1 capture-B (G8 viewport-against-export gate, with RND-127 and RND-128)) · deduced
- Note: Checked 18 Dec: No build-order owner (build plan 3.2: closed by the finished render-defaults job, which did not build the delta L* check). The natural home is W1 capture-B, whose G8 gate (viewport against export, delta E mean 0.5) and seam script cover the same ground as RND-127 and RND-128. The old evidence calls workingView.test.ts untracked; it is committed.

- Exports match the viewport within ΔL\* 2, show no tile seams and are deterministic.
- Source: Deduced from paper design review checklist: Viewport must equal export for U002-U004 paper and lighting.
- Check: Export vs viewport diff.
- Evidence: Viewport fit edges stay within Clean + 0.5 px (blurgate.mjs viewport section, :526-658, gate G8): worst +0.34 px at dpr 1; at dpr 2 one marker of film:disposable reads +0.69 px, an accepted exception (render-defaults gate run). Export is unchanged by the Render switch: G16 (blurgate.mjs:725-755) gives identical sha256 with the switch on, off and on again in 2 of 2 build runs (default 7dcc987e, diorama 17584ab3). Tests: 'exportPng always renders the full project, with render view on or off (G16)' (workingView.test.ts:292, committed in 0f93b40) and 'tileGrid covers every pixel exactly once...' (capturePlan.test.ts:19). Missing: there is no viewport-versus-export comparison in delta L* at all (G8 compares edge widths, not tone or colour; no Lab code in tests). No repo test checks tile seams (RND-127). Exports are not bit-stable on the dev server: the runner tolerates a 1-level step on up to 0.5 % of pixels (blurgate.mjs:738-741), so 'deterministic' holds only on production builds.

**NFR-120 · Capture cost budget** — *Partly met* (owner: build order: capture B W1, capture C W4) · deduced

- Capture costs stay within limits: the capture program compiles in ≤ 1.0x the table program and ≤ 2.5 s, the first frame grows ≤ 5 %, Clean costs ≤ 0.5 ms, optical modes ≤ 3 ms and native modes ≤ 2-3 ms per frame, exports take ≤ 1.25x today's time, VRAM grows by ≤ 48-96 MB depending on mode, and the bundle by ≤ 300 KB.
- Source: Deduced from capture design gates G1-G7: Shader compile cap and performance for U006/U008.
- Check: Capture gates G1-G7.
- Evidence: commit bbc5286 (capture phase A); capture design (design notes, not in repo). Missing: No recorded compile and frame-cost numbers; gate scripts come in W1/W4.

**NFR-121 · Clean capture cost** — *Partly met* (owner: build order: capture B W1, capture C W4) · deduced

- The Clean capture mode costs at most 0.5 ms per frame on the GPU (median of 30 frames, timer queries where available).
- Source: Deduced from build order: build_plan D14 A-2: The default capture must not slow the viewport.
- Check: GPU timer measurement in the capture-B hand-over; if over, a decision is made.
- Evidence: commit bbc5286 (capture phase A); capture design (design notes, not in repo). Missing: No recorded compile and frame-cost numbers; gate scripts come in W1/W4.

**NFR-122 · Capture programs prefetched** — *Met* · deduced

- Capture-mode shader programs (including VHS and CRT) are compiled ahead (prefetched) so switching to them does not stall.
- Source: Deduced from build order: build_plan D14 A-6: Shader compile stalls on mode switch.
- Check: Switching to VHS/CRT shows no compile hitch; prefetch list includes their programs.
- Evidence: `app/src/engine/Engine.ts:135,287`; `app/src/render/Renderer.ts:254,329,339` (prefetchCapturePrograms); `app/src/ui/panels/scene/ScenePanel.tsx:591`.

**NFR-123 · VHS and CRT budget** — *Partly met* (owner: build order: capture C, W4) · deduced

- VHS and CRT capture stay fast: VHS stage ≤ 2.5 ms, CRT final ≤ 1.5 ms, pan/zoom re-runs only the final pass; native targets use ≤ +80 MB and are freed on leaving the mode; capture programs compile within 0.8× (video) and 1.0× (native) of the table program.
- Source: Deduced from build order: wave-1 capture-B brief gates G1, G2, G6: Capture modes must not make the editor sluggish.
- Check: Gate numbers in the capture-B hand-over.
- Evidence: `app/src/model/__tests__/capture.test.ts` (VHS and CRT modes exist); capture design (design notes, not in repo). Missing: No recorded VHS/CRT costs or VRAM numbers.

**NFR-124 · Render-off at least as fast** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: The default card gains only about 1-11 % (below the 15 % bar), so the UI deliberately makes no 'faster' claim. The timing numbers live in the render-defaults work notes, not in the repo.

- With render off the scene renders at least as fast as with it on (median frame time over 30 frames on the demo card), toggling compiles no new shader program, and no new programs are added.
- Source: Deduced from U039 (18 Dec); render defaults design §D, §F: 'Faster' is a reason to turn render off; shader budget is at its cap.
- Check: Frame-time measurement; kit.programs list unchanged.
- Evidence: Gate G17 in `app/tests/render/blurgate.mjs:756-802` times 30 full re-renders per state (GPU-synced) and lists the shader programs before and after toggles and an export while off. Final run, median ms off vs on: default card 4.90 vs 4.95, Diorama 6.35 vs 9.15 (30.6 % faster); earlier runs 5.8 vs 6.5 and 8.15 vs 8.6 (default), 6.3 vs 7.1 and 7.75 vs 9.25 (Diorama). Programs 31 before and after, none new; the shader diff is empty (the working view reuses the Clean capture programs). Gate code committed in 0f93b40.

**NFR-125 · Cuts use existing result parts** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: The literal Check 'no diff under render/**' is not true for the combined commit (those three files changed, from the ladder switch and render defaults, not from a cut feature). laser.ts also hangs a laser object on the result outside the five parts; the renderer ignores it.

- New cut features come out only as the cut result parts the renderer already draws (rings, slits, creases, flaps, meta); no renderer or shader change.
- Source: Deduced from realistic-cutting brief Ownership and rules: The piece shader is at its compile cap.
- Check: No diff under render/\*\* from the cutting job.
- Evidence: The combined commit 0f93b40 touches no render/shaders/** file (git show --stat), and every cut feature leaves the cut module as rings, slits, creases, flaps and meta (CutResult, build/types.ts:75-86; holes.ts creases and slits, laser.ts meta kerfMm and registrationMm, burned.ts meta charWidthMm). The only render/ edits in that commit are ladder-read and default conversions (Renderer.ts:972 u_skill, imperfections.ts:60, capture/plan.ts), not new cut features.
- Missing: Not committed.

**NFR-126 · Realistic cutting cost limit** — *Partly met* (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)) · deduced
- Note: Checked 18 Dec: The gate uses the best of 7 runs, not the median. The 8 and 12 mm lettering timings (17-34 ms) are only in the scissors job's timing.txt (not in repo).

- Realistic cutting costs at most +30 % median cut time compared with before (tree, ornament, a photo subject and the lettering 'MERRY XMAS' at 8-20 mm cap height), and lettering stays interactive.
- Source: Deduced from realistic-cutting brief rules Performance: Cutting runs on every edit of a piece or letter.
- Check: lastCutTimings before/after table in the hand-over.
- Evidence: Gate G16 re-run on HEAD (gates.test.ts:806): scissors on a 170 mm tree takes 37.3 / 34.9 / 36.7 ms at ladder 0.05 / 0.75 / 1 against the 1.3x limits of 65 / 118 / 118 ms (old 50 / 91 / 91), photo snowflake 'Cut out' 31.0 and 39.1 ms against 32.6 and 49.3, hole card 39.3 and 43.7 ms against 40.2 and 54.5, and 'MERRY XMAS' at 20 mm 31.7 / 30.3 / 55.7 ms for all letters against a 120 ms budget. Missing: no before/after for the ornament, and lettering has only the absolute 120 ms budget; the plan stage takes 24.7-29.9 ms against a 4 ms target and the per-hole grids 0.39-0.59 ms against 0.2 ms (G16 passes 11 of 16); the gate is opt-in (CUT_GATES=1), not in the default suite.
- Missing: Not committed.

**NFR-127 · Skill-wave performance** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Skill-change waves stay smooth: frames ≤ 33 ms (p95 ≤ 20 ms), at most 48 pose changes and 3 sheet swaps per frame, ≤ 250 ms main-thread work in total, no long task over 50 ms, and no sheet-outline computation over 1 ms on the main thread.
- Source: Deduced from UI design §6.3, §8 gates P2-P4: The UI has 150-300 controls; an unbudgeted wave would stall.
- Check: CDP traces for waves 0.24 → 0.8 and 0.8 → 0 with interruptions.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**NFR-128 · The physical UI stays light** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- The physical UI stays light: at most 1.5× today's DOM node count, hover style and paint ≤ 4 ms per control, paper textures generated off the main thread in ≤ 30 ms per variant, and no long task over 50 ms during tab switches, skill waves or theme switches.
- Source: Deduced from UI design §8 gates P2, P5-P7: Paper layers add nodes and paint cost.
- Check: Performance traces on the demo card at 1600 × 1000.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**NFR-129 · Delete animation overlay program** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Delete animations run on a separate overlay canvas with its own small GPU program, created lazily in idle time, so the main piece shader is untouched; compile ≤ 150 ms off the critical path and engine warm-up regresses ≤ 2 %; a 2D fallback animates if the GPU path is not ready.
- Source: Deduced from UI motion design §1.8, gate G-P4: The piece shader is at its compile cap; nothing may wait for the GPU.
- Check: G-P4; PIECE_FS unchanged.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**NFR-130 · Delete animations keep frame rate** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Delete animations do not drop frames: synchronous work ≤ 4 ms per piece p95 and ≤ 10 ms for a 12-piece delete; overlay ≤ 1 ms JS and ≤ 2 ms GPU per frame with 10 sprites; frame intervals p95 ≤ 17.5 ms with at most one frame over 25 ms; fx GPU memory ≤ 64 MB.
- Source: Deduced from UI motion design §5 gates G-P1, G-P2, G-P3, G-P5: Animations must feel smooth on the demo card.
- Check: Performance gates on Windows/ANGLE.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**NFR-131 · Exports exclude delete animations** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Exports never include delete animations (an export during an animation is byte-identical to one after it), and the deterministic harness turns these effects off.
- Source: Deduced from UI motion design §1.13, gates G-E1, G-E2: Animations are a view effect only.
- Check: G-E1, G-E2.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**NFR-132 · Copies appear instantly** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- A copy appears instantly by showing the source's build until its own build is ready, then swaps with a 100 ms crossfade (skipped while it is being dragged).
- Source: Deduced from UI motion design §2.7, gate G-C8: Imperfect copies need a new build (20-200 ms).
- Check: G-C8.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: Not built.

**NFR-133 · Adjustments never rebuild pieces** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Adjustments never rebuild a piece: they run in a small separate GPU pre-pass per printed piece using a per-condition colour lookup table, and the piece shader gains no new uniforms (compile ratio +0.005 at most; pass ≤ 3 ms per 3.3 MP piece and compiled in ≤ 15 ms).
- Source: Deduced from U032 (18 Dec); print-adjust design §4, PA-G16, budgets: Rebuilds take hundreds of ms, too slow for a slider; the piece shader is at its compile cap.
- Check: PA-G9: 0 rebuilds; PA-G16 compile.
- Evidence: build plan (design notes, not in repo) L4. Missing: Not built.

**NFR-134 · Colour adjustments deterministic, seamless** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Colour adjustment renders are deterministic and tile-seam free in export (byte-identical with fixed ids; seams ≤ 1/255).
- Source: Deduced from print-adjust design PA-G15: Standing determinism and export rules.
- Check: PA-G15.
- Evidence: build plan (design notes, not in repo) L4. Missing: Not built.

**NFR-135 · Laser marks budget** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser marks render in a small separate program (compile ≤ 0.25× the piece program, idle-warmed); the piece shader's size and ALU do not grow (ratio ≤ +0.005); marks bake ≤ 25 ms per A6 piece; ≤ 0.3 ms GPU per frame for 30 letters; ≤ 6 MB per A6 piece.
- Source: Deduced from laser design §6.4, gate L18: Compile cost is the bottleneck.
- Check: Gate L18.
- Evidence: build plan (design notes, not in repo) L4. Missing: Not built.

**NFR-136 · Laser updates live while dragging** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Dragging Cutting or Tidiness updates the laser band and smoke every frame without a rebuild; release rebuilds once.
- Source: Deduced from U032 (18 Dec); laser design gate L19: Live preview rule applied to the laser.
- Check: Gate L19.
- Evidence: build plan (design notes, not in repo) L4. Missing: Not built.

**NFR-137 · Glitter performance budget** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter performance budgets: pour ≤ 80 ms, typical blow ≤ 350 ms (≤ 1.2 s at the caps), ≤ 6 ms main thread per action with no long task over 16 ms; ≤ 40k explicit flakes per layer and 60k per card; glitter pass ≤ +1.5 ms per scene re-render and 0 on idle frames; each glitter program ≤ 0.25× the piece program compile, nothing added to warm-up of a glitter-free card; undo/redo ≤ 20 ms on a cache hit; deposit ≤ 150 KB typical, ≤ 600 KB at the caps.
- Source: Deduced from glitter design §10: Glitter must stay responsive and cheap.
- Check: Performance gates in §10.
- Evidence: build plan (design notes, not in repo) L5. Missing: Not built.

**NFR-138 · Stickers add no programs** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Sticker rendering adds no new programs and no piece-shader growth in the first stages (defects are written into existing build-time height, crease and bond data); only a tiny lazily compiled program is added later for wrinkle fans.
- Source: Deduced from sticker design §11, T6: Compile cost is the bottleneck.
- Check: T6: linkProgram count and PIECE_FS hash unchanged through stage S5.
- Evidence: build plan (design notes, not in repo) L5. Missing: Not built.

**NFR-139 · Desk storage stays small** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Desk storage stays small: a typical 50-action session ≤ 25 KB (≤ 1 KB per history step), caps hold at 1000 actions with idempotent compaction into a 'settled' heap (with a one-time note), and loading a bad desk never throws.
- Source: Deduced from U033 (18 Dec); workspace design §5.5, §5.7, gate G8: Never slow saving; fits file history and autosave caps.
- Check: G8 file gates; 200 fuzzed desks.
- Evidence: build plan (design notes, not in repo) L6. Missing: Not built.

**NFR-140 · Removed photos purged from the desk** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Removing a photo from the library purges every desk scrap printed with it, so a saved file never carries a removed photo; compacted 'settled' scraps carry no photo references.
- Source: Deduced from U033 (18 Dec); workspace design §5.6, gate G9: Privacy of removed images.
- Check: G9: save, reload, inspect the zip.
- Evidence: build plan (design notes, not in repo) L6. Missing: Not built.

**NFR-141 · Desk rendering cached** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- The desk renders from a cached worker-baked layer that is re-baked only when the scrap plan changes (incremental bakes byte-identical to a full bake), with no new GPU program, idle frame cost 0, plan ≤ 3 ms warm / 15 ms cold, full bake ≤ 300 ms, incremental ≤ 40 ms, present ≤ +0.1 ms, compile ≤ +5 %, VRAM ≤ 24 MB.
- Source: Deduced from U033 (18 Dec); workspace brief (never cost frame rate); workspace design §6, gates G4, G7: Scraps must never cost frame rate.
- Check: G4 incremental = full; G7 budgets including 0 frames over 5 s idle.
- Evidence: build plan (design notes, not in repo) L6. Missing: Not built.

**NFR-142 · Use Sonnet by default for agent work** — *Standing rule* · user

- Work run by the session and by workflow agents uses Sonnet by default, to save tokens. A costlier model is named only for a stage that already failed on Sonnet or for the hardest judgement call, with a one-line reason in the launch text; redundant critic stages are skipped when the lead verifies the result anyway.
- Source: U054, 18 Dec.
- Check: Each workflow launch names no model unless it gives the reason; commit trailers name the model that did the work.
- Evidence: Followed since 18 Dec: the session and the workflows launched after it inherit Sonnet 5.5; the build order's "How to run a wave" repeats the rule.
- Note: Jobs already running on a costlier model when the rule was given were left to finish.

**NFR-143 · Effective group visibility and lock are read in one place** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Every read of a piece's visible or locked state goes through groupIndex(project); a source-scan test fails on a direct read, so a later module cannot show a hidden group's pieces or let a locked group be dragged.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-10: scan with an empty allowlist after the canvas wave.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**NFR-144 · Groups cost nothing when unused and little when used** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- With no groups every site is one property read and the commit hook returns its input; with 200 pieces in 40 nested groups the index builds in under 0.2 ms, the commit fast path takes under 20 microseconds, a validity pass under 0.3 ms, and a drag frame rebuilds neither the index nor the row list.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-17 benchmark tests.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**NFR-145 · Group membership repairs itself** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- Code that deletes or adds layers without knowing about groups cannot leave stale membership, empty groups or a split group: after every edit a repair step in the store (and when a card opens or is recovered) moves as little as possible: members outside the best window of consecutive members leave the group and stay where they are, other pieces inside it move just above it, empty groups are dropped, in the same undo step.
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-06, GRP-07, GRP-13: fuzz with deliberate corruption; picture removal inside a group; each writer that edits the layer list directly.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

**NFR-146 · Group work stays out of the hot files** — *Designed* (owner: build order: layer groups G1 to G3 (before Wave 1)) · deduced

- The group work leaves builder.ts, render/*, build/types.ts, render/contracts.ts and the history codec untouched, and makes at most 2 lines in types.ts, 4 in zip.ts, 8 in Engine.ts and 6 in store.ts (the repair hook until the history job's hook seam exists).
- Source: Deduced from U056 (the layer-group design, docs/LAYER_GROUPS.md).
- Check: GRP-23: git diff line counts per wave.
- Evidence: Design only: `docs/LAYER_GROUPS.md` (reviewed against the real code on 18 Dec, amendments G1 to G17). Nothing built yet.

### Superseded in NFR

- **NFR-066 · Backward compatibility mandatory** (deduced) — superseded by NFR-055. Was: Backward compatibility is mandatory: .xmascard files and files from before capture modes open, list and render as before, and an older build can still read files written by a newer one. Source: `docs/ARCHITECTURE.md` (project file: 'Backward compatibility (mandatory)'); standing-rules note program-name-gluesday. Note: Superseded by U022 (no backward compatibility yet). Existing compatibility code may stay until it gets in the way; `ARCHITECTURE.md` still says 'mandatory' and should be updated. `docs/ARCHITECTURE.md` still says this and needs updating.
- **NFR-067 · Old cards keep their exact look** (deduced) — superseded by NFR-055. Was: Old cards keep their exact previous look through a legacy light rig, the classic alpha see-through (u_legacyTr) and old-project opacity handling. Source: paper design conflicts resolved; paper design plan §7. Note: Superseded by U022 (no backward compatibility yet): legacy parity is dropped; keep a version field and the normalizeProject seam.
- **NFR-068 · Capture legacy parity for old cards** (deduced) — superseded by NFR-055. Was: Old cards keep exactly the look they had: a legacy parity gate, a finish migration and the earlier camera behaviour are kept for saved cards. Source: capture design gate P, migrateFinish, A1. Note: Superseded by U022 (no backward compatibility yet); keep the version field and the normalizeProject seam.
- **NFR-069 · Capture phase A legacy parity** (deduced) — superseded by NFR-055. Was: Capture phase A keeps old cards visually unchanged (parity gate, frozen legacy photo calibration), and the Punk Zine change migrates old cards losslessly. Source: work log 4 §7; work log 5 §7 (model-A0 gate). Note: Superseded by U022 (no backward compatibility yet); items go on the 'Compatibility to add later' list.

**NFR-147 · Compile ledger for the new render programs** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- render-desk (first-frame) must stay under 0.35 x render-table and render-present plus render-desk under 1.05 x today's render-present; render-detail is an idle program with a ledger exception of 150 ms cold; render-piece stays at or below 1.20 x its reference and does not grow in the zoom work (constant replacement only).
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: compilebench cold numbers before and after each shader lane recorded in docs/REQUIREMENTS.md (NFR-093).
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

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

## Appendix A: Original requests

Every message the user typed, oldest first, word for word (typos included). Times are UTC. "Sent while work was running" means the message arrived while earlier work was still going. Each message lists the requirements that carry it; superseded ones are marked.

### U001 · 17 Dec 2026, 18:35 UTC · typed

> I want you to create a program for creating Christmas Cards  
> Every year I used to do elaborate photoshopped photos that I would go pretty crazy with, but gen AI has made it too easy.  
>
> So this year I want to make it look like I've printed out on paper, cut out the different elements and glued them on.  
>
> So I want you to create a photoshop type program but for simulating the style of cutting stuff out of paper and gluing it on.  
>
> Features:  
>
> * i need layers  
> * I want AI selection for stuff I want to cut out  
> * I want the style of cutting out to be as if using scissors, exacto-knif,  burning the edges, just folding or other tools. I want to be able to chose what effect to use. Do a ton of resreash  and find plenty of refenrence photoes. I also want to be able to adjust skill level of cut-out.  
> * I want glue effects like smearing of glue. Again look for a ton of reference fottage.  
> * You also need to develop a bunch of different fonts, 6 to 12 different ones that follow the style of cut out. And I want to be able to use different colors for each letter.  
> * I also want a local gen AI model for quickly creating extra assets to use.  
> * I want to be able to set different paper effects/types of paper. Thick paper, glossy paper, photo paper, magazene, news paper etc. Again download lots of references.  
> * I need to be able to save my project. I want to keep the reference photos as well.  
> * When starting a new project, I want to be able to switch between different styles. Like 2.5 D where things are very layered. More like South Park. Kinder garten art time etc. But I also want to be able to swap style after already starting.  
>
>
> I want you to work on this individually. Start up the program, do tests yourself. Do a bunch of research to try to figure out any feedback you need from me. Don't stop and wait for my feedback though because we can always change things later.  
>
> I want the UI to have the same kind of cut-out styling. The entire menu and everything. UI can have different styles to choose between as well.  
>
> The important thing is that what's made should have a hand, crafted look so you need to work a lot with shaders and such to make it look realistic. Also imperfections on the edges of the paper where it's suppoed to be cut is good.  
>
> Let me know where you place the reference photos so I can review them

Carried by: CUT-001, CUT-002, CUT-003, CUT-004, CUT-005, CUT-010, CUT-011, CUT-012, CUT-018, GLU-001, PAP-01, RND-001, RND-002, RND-004, TXT-01, TXT-05, AI-01, AI-08, DOC-001, DOC-006, DOC-007, UI-01, UI-16, REF-01, REF-02, REF-03, REF-05, NFR-001, NFR-002, NFR-009, NFR-010, NFR-011, NFR-012.

### U002 · 17 Dec 2026, 23:06 UTC · typed

> Can you work a bit more on the shaders to make the paper look more realistic? I think it needs more texture, slight imperfections and maybe sub surface scattering

Carried by: PAP-06, PAP-13, PAP-19.

### U003 · 17 Dec 2026, 23:08 UTC · sent while work was running

> I think maybe some improvements to lighting as well for it not to be completely uniform. That effect should be subtle though

Carried by: RND-051.

### U004 · 17 Dec 2026, 23:12 UTC · typed

> We want multiple light sources with some variation in color temperature.  
>
> Let's add some choices. For Christmas we want a bit warmer colors and maybe a skybox or whatever it's called? We'll need a tab for setting render environment I guess

Carried by: RND-056, RND-057, RND-076, RND-079, RND-086, RND-087.

### U005 · 17 Dec 2026, 23:14 UTC · sent while work was running

> I haven't reviewed the reference photos yet, but make sure to differentiate between rendered and real photos

Carried by: REF-07.

Note: The aside "I haven't reviewed the reference photos yet" is information, not a requirement.

### U006 · 17 Dec 2026, 23:23 UTC · typed

> To be clear, the render environment tab should be for adjusting all the related environment stuff.  
>
> I also want options for simulating different ways of carpeting the image. Film with a lot of grain, vhs, vet, digital camera, phone camera, scanner.  
>
> For simulating paper material you can find reference photos that aren't paper cut out art, but just photos of paper. You'll find a lot more examples of that too use

Carried by: RND-087, RND-094, RND-095, RND-096, RND-097, RND-098, RND-099, REF-04.

Note: 'carpeting' is read as 'capturing' and 'vet' as 'CRT'.

### U007 · 17 Dec 2026, 23:25 UTC · sent while work was running

> Can you also suggest a bunch of names for this program? I don't want to limit it to Christmas only, so please come with suggestions and check if they are already in use

Carried by: NFR-003, NFR-004, NFR-005, NFR-006.

### U008 · 17 Dec 2026, 23:27 UTC · typed

> The different render modes should also include 90s computer art, digital render and whatever else you can think of

Carried by: RND-100, RND-101, RND-102.

### U009 · 18 Dec 2026, 00:19 UTC · typed

> I'll go with Gluesday

Carried by: NFR-006.

Note: Choice of name from the suggestions made for U007.

### U010 · 18 Dec 2026, 00:21 UTC · typed

> I created a git  
> https://github.com/Bjarnisan/Gluesday

Carried by: NFR-008.

Note: The repository link; push rules come from later messages and memory.

### U011 · 18 Dec 2026, 00:34 UTC · typed

> yes, go ahead and push

Carried by: none. Push approval, a one-off ("yes, go ahead and push"). The standing rule it informs (every push needs the user's explicit OK) is NFR-018.

### U012 · 18 Dec 2026, 01:05 UTC · typed

> I'm signed into github now

Carried by: none. Status information (the user signed in to GitHub so the approved push could run).

### U013 · 18 Dec 2026, 07:35 UTC · typed

> I want you to implement a auto save that can restore in the event of a crash as well as logging where it asks you if you want to view the log file so we can fix any crashes

Carried by: DOC-011, DOC-015, DOC-031, DOC-032.

### U014 · 18 Dec 2026, 07:50 UTC · typed

> I think the contract between the layers can get improved realism. The edges still don't like quite right and also when one thing is partially overlapping another thing, there should be a bump visible through the paper. That varies by the thickness and type of paper below it and the type of paper you put on top of it. In some cases some of the textures from the paper below also bleeds through. This is dependent on the skill of the person making the card, do how hard they press down when gluing and evenness and amount of glue used since glue makes the paper wet darkening the paper and allowing more texture though.  
>
> I want to be able to set overall skill level of card maker as well as skill per category, a bit like a volume control where you call set a slider for overall skill level as well as individual category

Carried by: SKL-01, SKL-02, GLU-008, GLU-012, GLU-014, GLU-015, GLU-024, GLU-032, GLU-033, GLU-038, GLU-045, GLU-054.

Note: 'contract between the layers' is read as 'contact between the layers'.

### U015 · 18 Dec 2026, 07:54 UTC · typed

> I want some of the history saved in the save file so it's possible to undo after opening out again and not apply the latest change if that's what caused the crash

Carried by: DOC-046, DOC-047, DOC-048.

### U016 · 18 Dec 2026, 08:03 UTC · typed

> I also want 2 editing modes. Standard and persistent (try to think of better, on theme, names) where in persistent mode changes leaves marks like paint residue, so taking off and moving something leaves marks

Carried by: DOC-079, DOC-080, DOC-082.

### U017 · 18 Dec 2026, 08:11 UTC · typed

> I want to be able to enable and disable this feature, also after the fact

Carried by: DOC-083, DOC-085.

### U018 · 18 Dec 2026, 09:48 UTC · typed

> The undo button should also be able to open a history side panel where hovering over an entry previews what it looks like

Carried by: DOC-068, DOC-071.

### U019 · 18 Dec 2026, 10:17 UTC · typed

> I want the user interface to seem like it's physically made. Changing tabs should have a quick animation and all UI buttons should look like real physical pises of paper.  
>
> Changing the skill level should also update the UI to be more professional. Work on the animation for changing between those to look good.  
>
> For history mode I want a hardcore mode where undo just adds a change so it doesn't remove glue stains and such.  
>
> I also want animations for deleting stuff. Showing that they get ripped or bendt and sometimes crumbled when removed.  
>
> Copying an item shouldn't produce an exact copy. Three cutout should have the same type of defects skill-level dependent but differently placed.

Carried by: CUT-101, CUT-102, SKL-50, DOC-104, DOC-142, UI-02, UI-03, UI-23, UI-34.

### U020 · 18 Dec 2026, 10:20 UTC · typed

> For the edges remember that thickness and properties can be different and that some paper types can have varying properties dependent on orientation. Wrapping paper is much easier to cut in pine direction than the other

Carried by: CUT-113, CUT-114, CUT-124, PAP-34.

### U021 · 18 Dec 2026, 10:23 UTC · typed

> Delete animations should also have randomness to them and I want you to try to estimate frustration level of the user and how quick they are doing things. Both should also increase chance of ripping, crumbling etc.

Carried by: DOC-147, DOC-150, DOC-151, DOC-155, DOC-156.

### U022 · 18 Dec 2026, 10:30 UTC · typed

> Push the commits.  
> This isn't in use yet, so no need to maintain backwards compatibility, but keep in mind that it will need to be added at some point in the future

Carried by: NFR-055, NFR-056.

Note: The opening "Push the commits." is a one-off push approval (no requirement); the backward-compatibility policy is carried by the listed IDs.

### U023 · 18 Dec 2026, 10:53 UTC · typed

> Look for research papers on ripping and cutting to see if you can gain any more insights for realism

Carried by: REF-26.

### U024 · 18 Dec 2026, 10:54 UTC · sent while work was running

> Same for looking into what can be done to improve the render realism

Carried by: REF-27.

### U025 · 18 Dec 2026, 10:56 UTC · typed

> I want to learn more about these things as well so I also want you to make a Claude site that explains the things you've found and how they work. No rush on that site. Finish your research first. The web page should have lots of illustrations to help explain

Carried by: REF-34, REF-35, REF-36.

### U026 · 18 Dec 2026, 10:59 UTC · typed

> Since effects are dependent on scale enlarging and shrinking a cutout should update the edges

Carried by: CUT-079.

### U027 · 18 Dec 2026, 11:01 UTC · typed

> But only for changes above a threshold. So small changes can be done without a recalculation.  
>
> Also try to keep some consistency so it's not massive changes in overall shape when shrinking or enlarging a cutout that's on the lowest skill level

Carried by: CUT-080, CUT-087.

### U028 · 18 Dec 2026, 11:04 UTC · typed

> The big clumsy mistakes should shrink a bit or grow with scaling. Scaling up or down can add our remove some as well and there is also a detail level for how detailed things can be cut out depending on skill level

Carried by: CUT-071, CUT-089, CUT-091.

### U029 · 18 Dec 2026, 11:09 UTC · typed

> Rotating a cutout shouldn't change the edges either

Carried by: CUT-096.

### U030 · 18 Dec 2026, 11:22 UTC · typed

> I want to be able to do some adjustments to color and brightness as well, but it's important to still respect the medium a photo is printed on and printing technique. I want you to research that as well.  
> Also I want Lazer cutter to be a cut out option

Carried by: CUT-006, CLR-01, CLR-02, REF-29.

### U031 · 18 Dec 2026, 11:27 UTC · typed

> I also want sticker to be an option.  
>
> There should also be option for adding glitter where you place glue first, then pour glitter and blow it gets blown off towards the top of the screen. Mostly the party with glue will be the only part with glitter, but some glitter remains other places and glitter also gets caught on seams between layers.

Carried by: GLU-076, GLU-077, GLU-078, GLU-079, GLU-080, GLU-101.

### U032 · 18 Dec 2026, 11:32 UTC · typed

> I want the color adjustments to show what the finished result will look like as I'm editing. I don't want to play guessing games and redo all the time to find the value I want.

Carried by: CLR-17.

### U033 · 18 Dec 2026, 11:34 UTC · typed

> I want the workspace around the card in making to fill up with scraps and such as I'm working. How much should depend on skill level. And there should be on option to clean it

Carried by: DOC-185, DOC-186, DOC-187.

### U034 · 18 Dec 2026, 11:41 UTC · typed

> The skill levels should have names like pre-school, elementary, design student all the way to God like.  
>
> Lowest skill would be day care or something like that?  
>
> While it doesn't make sense logically, all tools should be available for all skill levels. Anything else just becomes messy

Carried by: SKL-28 (superseded by SKL-34), SKL-29, SKL-30, SKL-35, SKL-44.

### U035 · 18 Dec 2026, 11:44 UTC · typed

> I think we should drop design student and professional designer and name them something else.

Carried by: SKL-31, SKL-35.

### U036 · 18 Dec 2026, 11:45 UTC · typed

> Use paper engineer instead of art teacher

Carried by: SKL-31, SKL-32 (superseded by SKL-34).

Note: Paper engineer was later dropped in the five-level ladder (U050), so its main item is superseded; the ban on "Art teacher" stays in force.

### U037 · 18 Dec 2026, 11:47 UTC · typed

> Remember also that the look of the mouse pointer should depend on the skill level

Carried by: SKL-60.

### U038 · 18 Dec 2026, 12:59 UTC · typed

> Margin around the subject should support negative values as well

Carried by: CUT-031.

### U039 · 18 Dec 2026, 13:10 UTC · typed

> The default render style is very blury  
> I want the default styles to be usable without needing to do adjustments.  
>
> Everything should have good default values that are a bit skill dependent although anything but a very subtle blur is a poor default as it's just not nice to look at or work with  
>
> For render I also want a toggle switch for turning on/off render mode.

Carried by: RND-017, RND-018, RND-019, RND-020, RND-021, RND-041.

### U040 · 18 Dec 2026, 13:13 UTC · sent while work was running

> default style should also not be the 2.5D since the basic is to cut out stuff and glue on

Carried by: RND-008.

### U041 · 18 Dec 2026, 13:18 UTC · typed

> the cut out with scissors is also cut in an unrealistic way. It looks too computer generated. Also with sufficient skill it should also cut out the holes

Carried by: CUT-013, CUT-018, CUT-075.

### U042 · 18 Dec 2026, 13:19 UTC · sent while work was running

> the wonkiness scale for the text should also be flipped so neat is on the right. same applies to everything else

Carried by: TXT-14, UI-48. Direction half withdrawn by U064 (superseded by UI-96).

### U043 · 18 Dec 2026, 13:23 UTC · sent while work was running

> I prefered the name wonkeyness

Carried by: UI-49.

### U044 · 18 Dec 2026, 13:25 UTC · typed

> for the cutout options they should be almost perfect when on the pro mode for all options

Carried by: CUT-040, CUT-045, CUT-046 (superseded by CUT-045, CUT-040).

Note: "Pro mode" meant the top of the old slider; after U048 "almost perfect" applies to Master paper artist and the top (God-like) makes no mistakes.

### U045 · 18 Dec 2026, 13:26 UTC · sent while work was running

> and also the toddler is way too god with the knife for example

Carried by: CUT-051.

Note: 'too god' is read as 'too good'.

### U046 · 18 Dec 2026, 13:47 UTC · typed

> Remember that we re-named the skill levels and god-like should be as perfect as possible  
>
> Also make sure that the different tools are somewhat comparable to each other for the same skill level

Carried by: CUT-039, CUT-040, CUT-062, SKL-35.

### U047 · 18 Dec 2026, 13:47 UTC · sent while work was running

> Leser cutter still needs setup, so it shouldn't be exact

Carried by: CUT-149.

### U048 · 18 Dec 2026, 13:49 UTC · sent while work was running

> God like means no mistakes. It should be slightly better than what is physically possible for a given tool. It's meant to be G O D god-like

Carried by: CUT-018, CUT-040, CUT-041, CUT-045, CUT-059.

### U049 · 18 Dec 2026, 13:52 UTC · typed

> Skill level should also effect the quality of the materials used. How uniform the thickness of the paper is, quality of the print etc  
>
> I think you should be documenting all the requirements to make sure all of them are being met

Carried by: SKL-46, PAP-43, PAP-45, NFR-015.

### U050 · 18 Dec 2026, 13:53 UTC · sent while work was running

> There are too many names for skill levels. Drop half of them

Carried by: CUT-045, SKL-34, SKL-35.

### U051 · 18 Dec 2026, 13:54 UTC · sent while work was running

> Stuff like sharpness and evenness of the burn should be crazy good at good like though and very uneven for kindergarten

Carried by: CUT-058, CUT-059, CUT-060.

Note: 'good like' is read as 'God-like'.

### U052 · 18 Dec 2026, 13:55 UTC · sent while work was running

> When writing down requirements you should also add the ones you've deduced

Carried by: NFR-016.

### U053 · 18 Dec 2026, 15:05 UTC · typed

> You should also be testing the UI for mistakes and usability. Settings that have a higher impact should be placed higher

Carried by: UI-70, UI-73.

### U054 · 18 Dec 2026, afternoon (time not recorded) · typed

> Let's use sonnet more to save on tokens

Carried by: NFR-142.

### U055 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> You should also make a simplified UI option so it's not so overwhelming with all the configuration options to start with

Carried by: UI-76 to UI-93 (the Simple interface, docs/SIMPLE_INTERFACE.md).

### U056 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> I also want to be able to group layers

Carried by: DOC-212 to DOC-239 and NFR-143 to NFR-146 (layer groups, docs/LAYER_GROUPS.md).

### U057 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> I want to be able to adjust width and height of selected options. you need to add sques along the sides of the selection rectangle
>
> The zooming with mouse wheel is also behaving a bit weird.
>
> Also the tape needs better ripping. dukt tape for example rips mostly cleanly along x and y axis because of the internal threads, but a few of them can often end up poking out. those internal threads also add more texture to that tape

Carried by: DOC-207 to DOC-211 (side handles), UI-75 (wheel zoom), GLU-118 to GLU-120 (duct tape), REF-49.

### U058 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> the hot glue doesn't look quite right

Carried by: GLU-121, REF-49.

### U059 · 18 Dec 2026, evening (time not recorded)

> can you make sure textures can handle all zoom levels? They look off when zoomed in a lot

Carried by: RND-131.

### U060 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> and can you check the background of the side bars. It has to be a different texture from the work surfice

Carried by: UI-94.

### U061 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> the textures should be one of those infinate zoom algorithams

Carried by: RND-132, RND-134.

### U062 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> the cutting board background should be a limited size and be on a table so it's more realistic

Carried by: RND-133, RND-134.

### U063 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> the side bars also need to be clearly on a different level from the rest of the background so they are visually seperated

Carried by: UI-95 (and UI-94).

### U064 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> also, I was wrong about the direction for the sliders. They need to match what the title says. It would also be great if the effect the slider controls is applied to the slider button itself as it's moved

Carried by: UI-96, UI-97, UI-98.

### U065 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> in the style section I want to be able to set default attachment type and skill level and for each of the layer I can choose between following the default setting or a custom one

Carried by: UI-99, UI-100, UI-102, DOC-240 to DOC-243, SKL-69.

### U066 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> for the card, I want to be able to choose a custom picture as an option

Carried by: UI-101, RND-150.
