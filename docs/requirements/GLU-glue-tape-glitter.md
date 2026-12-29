## Glue, layer contact, glitter and stickers (GLU)

Glue and what happens where layers touch (smears, wetting and darkening, bumps through paper, show-through, pressing), plus glitter and stickers. 157 requirements (26 met, 48 partly met, 11 in progress, 67 designed, 5 planned).

**GLU-001 · Glue effects such as smears** — *Met* · user

- Glue effects such as smeared glue are simulated.
- Source: U001, 17 Dec.
- Check: Glue can show smears, squeeze-out or shine around pieces, controllable per piece or style.
- Evidence: `app/src/glue/painters.ts:1-10, 137-180` (per-glue generators: smears, squeeze-out beads, crumbs); `app/src/glue/shaders.ts:407-504` (per-type glue shading); `app/src/model/types.ts:107-115` (GlueParams amount, mess, lift); `app/src/ui/panels/LookSections.tsx:251-299` (Glue section per piece); StylePanel for the style; test `glue/__tests__/glueMap.test.ts:75` 'deterministic, sensible coverage, mess scales visible glue'.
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

**GLU-004 · Foam pads and hot glue lift pieces** — *Partly met* · deduced

- Foam pads lift a piece by 2 × max(0.5, depthScale / 2) mm and hot glue by 0.8 mm, on top of its elevation.
- Source: Deduced from work log 1 §3 (Engine effectiveElevationMm): Physical thickness of these fasteners drives shadows.
- Check: Engine tests or code review of effectiveElevationMm.
- Evidence: `app/src/engine/Engine.ts:46-55` effectiveElevationMm: foam +2\*max(0.5, depthScale/2) mm, hot glue +0.8 mm. Missing (audit 20 Dec): code exists but no unit test calls effectiveElevationMm or pins the 0.8 / foam values (only UI tests mock it), so it is Partly met until one is added.
- Note: `Engine.ts` has uncommitted edits by the render-defaults job; the function is unchanged. The contact design's stage S0 (GLU-009/010) changes which glues keep the style elevation.
- Update 23 Dec: pads are cut smaller than the piece they carry, down to a narrow strip under a thin stroke. From Weekend crafter up none shows from straight above; at Daycare some peep out by up to about 1.5 mm, at Kindergarten by half of that. A cut edge of foam is clean. A puffy letter whose strokes are too thin for a pad is stuck flat with glue instead (`glue/painters.ts` fitPad, `build/rasterize.ts` tuckPads, `fonts/printFonts.ts` PAD_MM). Tests: `glue/__tests__/foamPads.test.ts`, `fonts.test.ts` 'puffy letters on foam'.

**GLU-005 · Glue-stick crumbs small and attached** — *Met* · deduced

- Glue-stick crumbs are small, rare and attached to pieces, never floating loose.
- Source: Deduced from work log 2 §5, §7 (round 2 glue): Stray crumb specks floated detached near pieces.
- Check: Glue harness: no crumbs away from piece edges.
- Evidence: `app/src/glue/painters.ts:84-110` edgeCrumbs (only where the nearest inside cell has adhesive), :305-309; test `glue/__tests__/glueMess.test.ts:50` 'glue-stick crumbs are small and attached to the edge'.

**GLU-006 · Torn tape ends without aliasing** — *Met* · deduced

- Torn tape ends render without aliasing (finding paper-J).
- Source: Deduced from work log 5 §5; work log 5 §7 (leftovers): Review finding.
- Check: Zoomed tape end screenshot: smooth fibres, no stair steps.
- Evidence: `app/src/glue/tapeLook.ts:170-175` (pre-filtered tape profile mips); `app/src/glue/shaders.ts:633-634, 732` (torn end filtered over about 2 px); test `glue/__tests__/tapeLook.test.ts:44` 'smooths the hand-torn end: the sample-to-sample jitter shrinks level by level'.
- Note: Assigned to capture phase A leftovers.

**GLU-007 · Tape responds to Pressing and Placing** — *Partly met* (owner: build order) · deduced

- Tape responds to Pressing as 'Rubbed down' (bubble and crease chance) and to Placing as the strip angle.
- Source: Deduced from contact design §4.7; contact design §6.6 per-piece Glue section: Serves U014 (skill per category) for tape.
- Check: tapeLook/tapePlan unit tests: bubble chance falls with Pressing; strip angle jitter falls with Placing.
- Evidence: contact design §4.7 and §6.6 (design notes, not in repo); build order W4 glue-build owns `glue/tapePlan.ts` and `glue/tapeLook.ts`; Pressing/Placing channels from model-mixer W1 and ui-mixer W3 (design notes, not in repo). Audit 20 Dec: tape bubbles, wrinkles, end angle and taper now follow the maker's skill (`app/src/glue/tapeSkill.ts` tapeHand, tests `glue/__tests__/tapeSkill.test.ts`, see GLU-135), so the effect exists, driven by the one skill value. Missing: no separate Pressing ('Rubbed down') or Placing channel exists, and the skill effect is not seen in a browser since 20 Dec. 25 Dec: clear tape laid by a child has a faint silvery veil along the strip where it was never rubbed down, none near the pressed ends (`glue/tapeSkill.ts` tapeLoose, `glue/shaders.ts` u_loose), only on strips laid from now on (`laid.v` 3). Test: `glue/__tests__/tapeSkill.test.ts`.

**GLU-008 · More realistic contact between layers** — *Partly met* (owner: build order) · user

- Where layers touch, the contact looks more realistic, especially at the edges.
- Source: U014, 18 Dec. The user wrote 'the contract between the layers' (contact) and 'the edges still don't like quite right' (look).
- Check: Close-ups of a glued piece on a card match real photos of glued paper edges (lift, shadow, edge thickness).
- Evidence: `app/src/engine/stacking.ts:1-107` (pieces rest only on pieces whose outlines overlap); `app/src/render/shaders/shadow.ts:89-135` (contact shadows and AO); `app/src/render/shaders/paper.ts:402-526` (cut-edge bevel and core bands); `app/src/model/types.ts:113-114` (glue lift) with `build/rasterize.ts` computeLift. Missing: The contact design is not built: glued pieces at glue-film height, the bump through the upper sheet, drape, calibrated contact shadow, wet show-through (GLU-009 to GLU-065).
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
- Evidence: `app/src/engine/stacking.ts:85-107` footprintsOverlap (real outlines, not boxes); test `engine/__tests__/stacking.test.ts`. Missing: No 0.25 mm tolerance and no raster fallback above 2000 vertices (outlines are decimated to 192 points per ring, `stacking.ts:29`). Overlap is decided per layer, not per piece rise. Gate G6c is not built. Build W2 rc S0b and W3 rc S1.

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

**GLU-032 · Contact effects depend on skill** — *Partly met* (owner: build order) · user

- The layer-contact effects depend on the card maker's skill.
- Source: U014, 18 Dec.
- Check: Changing skill changes bump, lift and show-through on the same layout.
- Evidence: contact design §6 (skill mixer), §6.5 category-to-parameter map, §11.4 (design notes, not in repo); build order W1 model-mixer, W3 ui-mixer, W4 glue-build. Missing: Glue has no skill input today (grep 'skill' in `app/src/glue` finds only test fixtures). CPU helpers now exist (not wired, seen: no): `app/src/glue/contact.ts` contactAreaFraction/airGapFraction/glueSpreadMm/glueEvenness by skill, tests `app/src/glue/__tests__/contact.test.ts`; still to do: feed them into the glue map and the bump/lift render.
- Note: User requirement U014.

**GLU-033 · Contact effects depend on pressing** — *Partly met* (owner: build order) · user

- The layer-contact effects depend on how hard the maker pressed down when gluing.
- Source: U014, 18 Dec.
- Check: Harder pressing gives tighter contact and sharper bumps; light pressing gives lifted areas.
- Evidence: contact design §6.5 Pressing, §3.1, §4.1 (design notes, not in repo); build order W1 model-mixer, W3 ui-mixer, W3 rc S1, W4 glue-build. Partly wired (21 Dec, seen: yes (21 Dec round 4): the slider drags and Home/End set 0 and 1 and the render changes a little, PVA edge band differs; the squeeze-out direction is only plausible): optional `look.glue.pressing` (0..1, absent = `defaultPressing(skill)`) in `app/src/model/types.ts`; loader clamps/drops junk in `sanitizeLayerOptionals` (`project/zip.ts`); an explicit value scales the squeeze-out bead width of PVA and glitter glue (`pressingSpreadScale` via `glueSpreadMm`, `PaintArgs.spread`) and wet cockle (`pressingWetScale` via `glueEvenness`, in `glueCockleFactor`), both exactly 1 when absent or equal to the default (test `glue/__tests__/pressing.test.ts`: identical maps); 'Pressing' slider in the Glue section at level 'more' (`LookSections.tsx`). 25 Dec: a pressing set from now on (`look.glue.pressingV` 2, set by the slider) also moves the edges (`pressedLift`, GLU-035); seen at Kindergarten, Standard view: at Pressing 0 the letters and corners throw clear soft shadows, at 1 they lie flat. A card saved before keeps its look. Missing: contact area and ridge sharpness do not follow pressing.
- Note: User requirement U014.

**GLU-034 · Pressing alone visibly changes a piece** — *Partly met* (owner: team/next-craft) · deduced

- Pressing alone visibly changes a glued piece: lifted-edge area is ≥ 3x larger at Pressing 0 than at Pressing 1, and draping glues show ≥ 2 bubbles per dm² at Pressing 0.
- Source: Deduced from contact design §11.4 M2b; contact design §4.1: Serves U014 ('how hard they press down when gluing').
- Check: Gate M2b: Pressing 0 vs 1 with other channels fixed.
- Evidence: contact design §11.4 M2b, §4.1 (design notes, not in repo). 25 Dec: the lifted edges follow Pressing (GLU-035), visible at normal size. Missing: no bubbles from pressing on draping glues; the 3x area is not measured.

**GLU-035 · Unpressed glued edges lift** — *Partly met* (owner: build order) · deduced

- Unpressed glued edges lift 0.2-1 mm at Pressing 0 (stiffer sheets more) and ≤ 0.02 mm at Pressing 1, and the lift height updates every frame while the Pressing fader is dragged.
- Source: Deduced from contact design §3.3 Lift (F2, CR-06); contact design §11.3 G16b: Serves U014 (pressing) and the live-mixer feel of U014's 'volume control'.
- Check: Gate G16b on printer and cardstock; drag shows lifting edges with no rebuild.
- Evidence: contact design §3.3 Lift (F2, CR-06), §11.3 G16b (design notes, not in repo); 25 Dec: `pressedLift(look)` (`glue/contact.ts`) turns a set pressing into the 'Lifted edges' value: less than the maker's own lifts towards 0.85 of the way to fully curling, pressed all the way is 0, the maker's own changes nothing. Read by the piece's lift and corner lift (`build/rasterize.ts`, `build/cornerLift.ts`) and the photo's shape (`raytrace/shape/life.ts`). Only with `glue.pressingV` 2, so saved cards keep their look. Test `glue/__tests__/pressing.test.ts` 'pressing moves the edges'. Seen 25 Dec, Standard view. Missing: the lift in mm is not measured (and not by stiffness beyond what 'Lifted edges' already does); a drag rebuilds the pieces instead of updating every frame.

**GLU-036 · Lifted edges shade smoothly** — *Partly met* (owner: team/scissor-strokes) · deduced

- Lifted edges shade smoothly, with no step greater than 0.5 L\* between neighbouring pixels.
- Source: Deduced from contact design §11.3 G16; contact design §4.1 Lift: Quality bar for U014; the critique found blocky lift fields.
- Check: Gate G16 on V11.
- Evidence: `app/src/build/rasterize.ts`: the lift is worked out on 0.4 mm cells and enlarged with a slope that has no jumps (before, in straight lines, every cell showed as a square of its own tone). Test: `app/src/cut/__tests__/rasterize.test.ts` "a lifted part has no jumps in its slope". Missing: the 0.5 L\* is not measured in a picture.

**GLU-037 · Harder pressing: sharper ridge, less lift** — *Designed* (owner: build order) · deduced

- Pressing harder raises texture bleed and ridge sharpness but lowers lifted edges and bubbles.
- Source: Deduced from U014 (18 Dec); `references/22-layer-contact-glue-soak/NOTES.md` §4 interactions: U014: how hard they press down matters; direction of each effect from real photos.
- Check: Harness: Pressing channel low vs high; ridge sharpness and bleed up, lift and bubbles down.
- Evidence: contact design §3.1, §4.1 (design notes, not in repo); `references/22-layer-contact-glue-soak/NOTES.md` §4; build order W3-W5. Missing: Pressing is a per-piece value now (21 Dec, see GLU-033; squeeze-out width and wet cockle only; seen: no); ridge sharpness, bleed and bubbles do not follow it yet.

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

**GLU-040 · Glue-stick lumps at low Gluing** — *Partly met* (owner: build order) · deduced

- At Gluing 0, glue-stick lumps are smears along the stroke with aspect 2-4, 2-8 mm long and 0.05-0.3 mm high, and a wet lump never darkens more than 10 L\* below the sheet's single-layer colour.
- Source: Deduced from contact design §4.1 Strokes; contact design §11.2 G12b: Quality bar for U014 glue unevenness.
- Check: Gate G12b against the 06 cockling torn-collage scan.
- Evidence: contact design §4.1 Strokes, §11.2 G12b (design notes, not in repo); build order W4 glue-build. Missing: No Gluing channel (21 Dec: `glueEvenness(skill)` exists and now scales wet cockle only for an explicit pressing; no stroke lumps; seen: no).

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
- Evidence: `app/src/render/shaders/paper.ts:184-213` cockleHD (buckles 5-50 mm, elongated along the grain); `app/src/render/shaders/piece.ts:393-412`; `app/src/glue/glueMap.ts:126-129` glueCockleFactor (wet glues x paper cockle x amount). Update 21 Dec (seen: no; probe hashes moved, no framed look of the ridges): on grained papers the cockle field was turned a quarter, so ridges ran across the grain. Corrected 22 Dec: ridges run ALONG the grain as required (`render/shaders/piece.ts` cockle block, `model/grain.ts` cockleRidgeAngle, `grain.test.ts`); seen by the lead's team in a newsprint picture pair, not by the owner. Missing: No wet vs dried amplitude (dried <= 0.5x), no smoothing by pressing, wavelength not set by thickness, gate G20. Designed in contact design §3.2 U3 (CR-02); build W3 rc U3 and W5 glue-wet.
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
- Evidence: `app/src/render/shaders/shadow.ts:89-135` (contact shadows, AO, coloured shadows of translucent casters). Missing: No G15 profile (monotonic, filled by the receiver's subsurface spread, per receiving paper); the penumbra floor is still 0.12 mm (`shadow.ts:116`, R-02 wants 0.04 mm). Refinement (lane E1, 19 Dec): the one-sided AO (R-07) is now built as the edge shadow (RND-151 to RND-153; `shadow.ts`, one disc-filtered coverage tap shifted toward the key, ring-only profile d90/d50 2.0 to 2.4, lit side at least 0.99 from 0.8 mm for sheets with the key perpendicular); it is the height-aware part of this profile, the receiver's subsurface fill and the G15 per-paper numbers are still open. Designed in contact design §5.1 (F5b, CR-11); build W3 rc S1.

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

**GLU-076 · Glitter: glue first, then pour** — *Met* (owner: build order: L5, glitter and sticker design) · user

- Glitter can be added by putting glue down first and then pouring glitter over it.
- Source: U031, 18 Dec.
- Check: A glitter tool requires a glue area, then a pour step.
- Evidence: glitter design §1 (design notes, not in repo); build order §5 later wave L5 (design notes, not in repo); Audit 20 Dec: the early 'no code' note is obsolete; the glitter layer kind, pour and blow exist (`app/src/glitter/`), pinned by the 31-file glitter/glue vitest run (420 tests pass). G4 (19 Dec): built and tested end to end in the real app (headless, real mouse and keys): app/tests/ui/glitter.mjs G1-G2 (glue smear, then Pour along it, one step each; Cover all glue). G5 (19 Dec): the glitter is drawn now (Renderer glitter pass in; tests/ui/glitter.mjs G2 exports the card: the picture is the same after save and reopen, and hiding the layer changes it).
- Note: User requirement U031.

**GLU-077 · Glitter blown toward the top of the screen** — *Met* (owner: build order: L5, glitter and sticker design) · user

- After pouring, loose glitter is blown off, towards the top of the screen.
- Source: U031, 18 Dec. The user wrote 'blow it gets blown off'.
- Check: The blow step animates loose glitter moving toward the top of the screen and off the card.
- Evidence: glitter design §1.3 (design notes, not in repo); build order §5 L5. G4 (19 Dec): app/tests/ui/glitter.mjs G2: Blow (button and B) sends loose glitter off the top edge (offCard counted), the loose flakes that remain sit higher, none lower; sim gates in app/tests/glitter/gates.mjs, app/src/glitter/__tests__/sim.test.ts. G5 (19 Dec): drawn now; the blow itself is not animated (GLU-093). Worst-case blow (whole A6, Amount 6, Daycare) 3.3 s before, 2.5-2.6 s now (limit 4 s) by an exact speed-up of the flake loop (output byte-identical, calibration unchanged); typical blow 0.36-0.39 s.
- Note: User requirement U031.

**GLU-078 · Glitter stays mostly on the glue** — *Met* (owner: build order: L5, glitter and sticker design) · user

- After blowing, glitter stays mostly where the glue was.
- Source: U031, 18 Dec. The user wrote 'the party with glue': the part.
- Check: Most remaining glitter lies inside the glue area.
- Evidence: glitter design §0 D5, §3.2 (design notes, not in repo); build order §5 L5. G4 (19 Dec): stored deposit measured in app/tests/ui/glitter.mjs G2: 99.9 % of the held flakes lie on glue, held never falls in a blow, 98 %+ held on glue and 90 %+ of glue slots covered in sim.test.ts.
- Note: User requirement U031.

**GLU-079 · Some stray glitter remains** — *Met* (owner: build order: L5, glitter and sticker design) · user

- Some stray glitter remains elsewhere on the card.
- Source: U031, 18 Dec.
- Check: A few glitter particles remain outside the glue area.
- Evidence: glitter design §3.2, §8 G-R9 (design notes, not in repo); build order §5 L5. G4 (19 Dec): app/tests/ui/glitter.mjs G2: strays stay after the blow (about 0.4-0.7 % of the loose flakes at the default level on the demo card, more at lower skill, G5); retention bands in GLU-086. G5 (19 Dec): the Daycare/Kindergarten order is noise at three pours (a different seed per run), so the UI gate holds the order of the groups, not of neighbours; the calibrated bands are held by calibrate.mjs on the 8-seed means.
- Note: User requirement U031.

**GLU-080 · Glitter caught in layer seams** — *Met* (owner: build order: L5, glitter and sticker design) · user

- Glitter gets caught in the seams between layers.
- Source: U031, 18 Dec.
- Check: After blowing, glitter collects along piece edges and overlaps.
- Evidence: glitter design §3.2 seams (design notes, not in repo); build order §5 L5. G4 (19 Dec): app/tests/ui/glitter.mjs G2: flakes are caught at the edges of the pieces they are blown against (hundreds to thousands of caught flakes after a blow under the lettering); Properties says how many are caught at the edges. Seam gates in sim.test.ts: windward 22x to 620x the stray density below it at the five levels, lee line 0.11-0.14 of windward (limit 0.5), fine 5x chunky. G5 (19 Dec): drawn now.
- Note: User requirement U031.

**GLU-081 · Glitter tool with three steps** — *Met* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter is one tool (key J) with three steps shown as tabs, Glue · Pour · Blow; a done step gets a tick and the person picks the next one (no auto-advance, decided 19 Dec); each step also works on its own (pour without glue, blow any glitter layer).
- Source: Deduced from U031 (18 Dec); glitter design §1 (design notes, not in repo): The user's sequence: glue first, pour, blow.
- Check: Flyout tabs and auto-advance in a UI test.
- Evidence: glitter design §1 (design notes, not in repo); build order §5 L5. G3 (19 Dec): the tool, flyout and steps are built (`app/src/glitter/ui/GlitterFlyout.tsx`, `app/src/glitter/steps.ts`, `app/src/ui/panels/Toolbar.tsx`, key J, B to blow); the steps do NOT advance by themselves (first-slice scope: each step has a tick, the person picks the next). The simulation behind it is a stub until G1 lands. Tests: `app/src/glitter/__tests__/flyout.test.tsx`, `keys.test.ts`. G5 (19 Dec): this row CONFLICTS with the slice and the slice wins: no auto-advance (decision kept, the person picks the next step; the tick marks a done step); the requirement text now matches (wording conflict closed 20 Dec). The simulation is no longer a stub (G1/G4). Glitter rows in the Layers list have the card's right-click menu (Rename, Pour more, Blow, Remove glitter, Duplicate, Group greyed when fewer than two are picked, Lock in place, Hide, Delete; one shared builder, `pieceItems` in `app/src/ui/viewport/ContextMenu.tsx`): tests/ui/glitter.mjs G3, `app/src/glitter/__tests__/menu.test.ts`. The All-level Properties put Blow again, Pour more and Remove glitter on top, 44 px each, in view without scrolling at 1440x900 and 1024x700 on the six looks: tests/ui/glitter.mjs G10.
- Note: Owner: glitter/sticker design (later wave L5; L6 is the workspace).

**GLU-082 · Ways to lay glue for glitter** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Glue for glitter can be put down with the brush, as a filled shape, as typed words written in glue strokes (glitter lettering), or on a piece ('Cover it' or 'Outline it'); glue on a piece moves, rotates, scales, restacks and is deleted with it.
- Source: Deduced from U031 (18 Dec); glitter brief Part 2 (glitter lettering); glitter design §1.1: Classic glitter-lettering technique; glue must follow its host.
- Check: Move a piece: its glue and held glitter follow in the same undo step.
- Evidence: glitter design §1.1; glitter brief Part 2 (design notes, not in repo). Audit 20 Dec: glue brush strokes for glitter are built (Glue step of the flyout, `app/src/glitter/ui/GlitterFlyout.tsx`) and the glitter follows its glue when the glue layer or group moves (GLU-139, `follow.test.ts`). Missing: filled-shape glue, typed glitter lettering, and 'Cover it' / 'Outline it' on a piece.

**GLU-083 · Pouring glitter controls** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Pouring is a drag over the card (holding still pours more) or a one-click 'Shake over the glue' over all fresh glue; controls are colour, flake size (Ultrafine to Chunky, Mix), Amount ('A pinch' to 'Loads') and stream width; spill comes from skill, not a slider; pouring with no fresh glue shows a one-time friendly warning but is allowed.
- Source: Deduced from U031 (18 Dec); glitter design §1.2: Physical pour with sensible defaults.
- Check: One pour gesture = one undo step 'Pour gold glitter'.
- Evidence: glitter design §1.2 (design notes, not in repo). Audit 20 Dec: built and tested (`glitter/ui/GlitterFlyout.tsx`, `glitter/actions.ts`, `flyout.test.tsx`, `actions.test.ts`): drag pour with hold-still, 'Cover all glue', colour, flake size (three: fine, medium, chunky), Amount 0.6-6, stream width 4-30 mm, one undo step, 'There is no glue to cover' warning. Built 20 Dec (not seen in the app): Ultrafine (0.1 mm, 100 flakes per mm2 at Amount 1, `SIZE_PITCH_MM`, a fourth chip; `addLattice` now refuses a deposit over 12 million slots) and a Mix of two colours in one pour (Mix slider 0 to 50 percent at All, default Off, second colour picker; `PourParams.mix`, `normalizeMix`; 28 tests in `controls.test.tsx`). Missing: the Mix flake size of the design (one size mixed with another), 'A pinch'/'Loads' wording, and the one-time warning for pouring with no fresh glue by drag.

**GLU-084 · Blowing glitter controls** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Blowing sends loose glitter towards the top of the screen by default (8-way dial plus free angle, converted through the view), with Gentle/Normal/Hard strength inside the measured range of human breath, an aimed blow by dragging, 'Blow again' on what is left and 'Tap off the extra'.
- Source: Deduced from U031 (18 Dec); glitter design §1.3: 'Blow it gets blown off towards the top of the screen.'
- Check: Default blow direction is up the screen at any view rotation.
- Evidence: glitter design §1.3 (design notes, not in repo). Audit 20 Dec: built and tested: eight-way direction pad (GLU-125, `DirPad.tsx`, `blowDirection.test.ts`), Gentle/Normal/Hard (`GLITTER_STRENGTHS`), 'Blow again', turbulence (GLU-129). Built 20 Dec (not seen in the app): a free blow angle, any whole degree 0 to 359 (Angle slider at All in the Blow step, `normBlowAngle`, `windOf` with an arithmetic-only series so the no-trig gate holds; the pad and its eight directions give the same bytes as before; Daycare turns a free angle with a downward part sideways; `controls.test.tsx`). Missing: aimed blow by dragging, 'Tap off the extra', and conversion of the default direction through a rotated view.

**GLU-085 · Where glitter ends up** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter mostly stays on wet glue (wet glue holds the first layer and is never moved by a blow); some strays remain elsewhere, more downwind with streaks, and glitter is caught at seams: windward up-steps fill with a wedge, lee bands behind down-steps catch some, lifted edges trap flakes; fine glitter catches much more than chunky.
- Source: Deduced from U031 (18 Dec); glitter design §0 D5, §3.2: Aeolian-transport research applied to the user's description.
- Check: G-S1 wet holds under hard blows; G-S2 windward line ≥ 5× strays below, lee line present and thinner; G-S3 fine ≥ 5× chunky per mm of edge.
- Evidence: glitter design §0 D5, §3.2 (design notes, not in repo). Missing: lee and windward strengths are estimates (no seam photo), so it stays partly met. G4 (19 Dec): seam numbers by level, 8 seeds, 0.3 mm piece, fine, Weekend crafter pour: windward line per mm2 6.6-8.0, stray density below 0.29 (Daycare) to 0.01 (God-like), ratio 22-620 (gate 5), lee/windward 0.11-0.14 (gate 0.5).
- Note: Lee/windward strengths are estimates (no seam photo yet).

**GLU-086 · Off-glue glitter by skill** — *Met* (owner: build order: L5, glitter and sticker design) · deduced

- Off-glue glitter retention after the default blow follows skill, monotone across the ladder, within ×0.5-×2 of the bands the computed blow (sim2) is tuned to, averaged over 4 seeds (22-40 % at Daycare, 7-13 % at Kindergarten, 2-4 % at Weekend crafter, 1-2.2 % at Master paper artist and 0.6-1.8 % at God-like, where it is the floor of what a breath leaves, not a mistake); each level leaves less than the one below it, with 10 % slack for Master and God-like.
- Source: Deduced from U031 (18 Dec); glitter design §8 gate G-R9 (revision 2): Testable form of 'some glitter remains other places'.
- Check: G-R9 on the A6 card, 8 seeds; merging blocked until calibrated.
- Evidence: test 'every level is within x0.5-x2 of its band and the means fall level by level' (`glitter/__tests__/sim.test.ts`, describe 'retention: loose flakes left on a card of plain paper after one default Normal blow'). The bands of 19 Dec (8-15 % at Daycare down to 0.05-0.3 % at God-like, G-R9 in the glitter design) were calibrated on the rule-based blow, which was removed 23 Dec (GLU-157).
- Note: The latest glitter design states the bands on the five levels plus midpoints. God-like keeps a small stray share because cling is physics (× 0.75 at God-like), while every mistake term is 0 (U048); GLU-094 sets spill, a mistake, to 0 at God-like.

**GLU-087 · Blown glitter lands on the desk** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Blown-off glitter leaves over the card edge and lands on the desk 2-40 mm downwind (capped at 4000 flakes per layer); tidy makers catch most of it on a sheet (desk share 100 % at the bottom to 10 % at the top).
- Source: Deduced from U031 (18 Dec); U033 (18 Dec); glitter brief ADDED NOTE workspace; glitter design §1.3, §8: Stray glitter also lands on the desk.
- Check: G-S4 desk landings downwind within 40 mm.
- Evidence: glitter design §1.3, §8 (design notes, not in repo); workspace design (desk scraps) for the desk landings. Missing: No code.

**GLU-088 · Glitter layer stores recipe and deposit** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter is a new z-ordered layer kind that stores both the recipe (pours and blows with seeds) and the resulting flakes as a compact binary deposit asset with the card, so undo, redo, reopening and export reproduce it exactly; the app never re-simulates on its own, and 'Redo the glitter' replays the recipe on the card as it is now as one undo step.
- Source: Deduced from U015 (18 Dec); U031 (18 Dec); glitter brief simulation; glitter design §0 D1-D2, §2: Results stored as data; one pour lands on many things at once.
- Check: G-D1: worker and main thread produce byte-identical deposits; reopen gives identical render.
- Evidence: glitter design §0 D1-D2, §2 (design notes, not in repo); build order §5 L5 (new layer kind via LAYER_KINDS and a normalize guard). Audit 20 Dec: built: layer kind, recipe (actions with seeds), GLS1 binary deposit asset with save and reopen (`glitter/model.ts`, `glitter/deposit/format.ts`, `deposit.test.ts`, `model.test.ts`; headless `tests/ui/glitter.mjs` G2 round trip). Missing: 'Redo the glitter' replay command, and a byte-identical worker-versus-main check (G-D1) was not seen.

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

**GLU-092 · Glitter colours** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter colours are Gold, Silver, Red, Green, Blue, Copper, Pink, Purple, Holographic, Holographic gold, Iridescent, Snow white and Any colour, plus Christmas mix and Snowfall mixes; re-colouring is render-only and one undo step; no brand names.
- Source: Deduced from U031 (18 Dec); glitter design §6.6: Colour choices the brief listed, with plain names.
- Check: String grep gate for brands.
- Evidence: glitter design §6.6 (design notes, not in repo). Audit 20 Dec: nine plain-named solid colours are built (`GLITTER_INKS` in `app/src/glitter/model.ts`: Gold, Silver, Red, Green, Blue, Copper, Pink, Purple, Snow white; `InkPicker.tsx`; `model.test.ts`). Built 20 Dec (not seen in the app): Holographic as a tenth ink (`holo`, rainbow chip, `isHoloInk`, sheen entry; pours, blows, saves and mixes like any ink). NOT built: the colour shift with the view angle in the glitter shader (it draws as pale silver for now; `glitter/render/shaders.ts` unchanged, GLU-148). Missing: Holographic gold, Iridescent, Any colour, Christmas mix and Snowfall presets; re-colour as one undo step not checked.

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

**GLU-096 · Glitter cannot be dragged** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter layers cannot be dragged or transformed directly ('Glitter stays where it landed. Blow it, tap it off or brush it off.').
- Source: Deduced from glitter design §2.1: Physical behaviour; glitter is not a movable piece.
- Check: Drag attempt shows the message.
- Evidence: glitter design §2.1 (design notes, not in repo). Audit 20 Dec: glitter has no handles or outline and is picked only from the Layers panel (`ui/viewport/geometry.ts:85`, `groupCanvas.ts` isTransformable false; group move, turn, flip and stretch skip it, pinned by `glitter/__tests__/groups.test.ts`). Missing: the friendly 'Glitter stays where it landed...' message on a drag attempt.

**GLU-097 · Glitter renders as glinting facets** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter renders as metallic or holographic facets with tilted normals that glint per rig light (only a few percent sparkle; the rest read as coloured grit), with holographic flakes showing at least 3 hues under one light, fine glitter drawn procedurally at zoom-independent density, glints kept HDR into capture modes, and the glue visible as a glossy area underneath.
- Source: Deduced from U004 (17 Dec); U031 (18 Dec); glitter design §6: Real-time glint research applied cheaply.
- Check: G-R6 hue bins; G-R1 lettering vs real scans; G-R2 scanner grit; G-R5 brightness spread ≥ 4 stops.
- Evidence: glitter design §6 (design notes, not in repo); precursor: glitter card flakes glint per light in `app/src/render/shaders/piece.ts:584-611`. G5 (19 Dec): poured glitter is drawn by one program (`glitter-slots`, `app/src/glitter/render/shaders.ts`): each flake has its own brightness (a 3.1x spread between the 95th and 5th percentile of a fine gold bed, gate G-B1 in `app/tests/glitter/glitter-render.mjs`), a gradient and two-tone facets with a bright rim, a hard-edged shadow (no soft smudge) and coloured glints (mean saturation 0.64, was 0.51; gate G-K1: gold glints gold, silver white, red pink-orange); labelled RENDERED vs REAL contact sheet looked at and iterated (`node tests/glitter/glitter-render.mjs sheet`); still flatter than the real macro (no thin foil streaks, flat facets) and gold reads slightly olive. Missing: holographic hue bins (G-R6), the 4-stop brightness spread (G-R5), the glue as a glossy area under thin glitter.

**GLU-098 · Glitter glints never flicker** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter glints are deterministic and never flicker: no time input, byte-identical renders with fixed ids, a 1 px pan never changes which flakes glint, zoom changes glint energy by ≤ 15 %, and export tiles have no seams.
- Source: Deduced from U031 (18 Dec); glitter brief (no flicker); glitter design §6.7, G-D3-G-D6: Glints that do not flicker when nothing moves.
- Check: G-D3, G-D4 (viewport vs export ≤ 2/255, seams ≤ 1/255), G-D5, G-D6.
- Evidence: glitter design §6.7, G-D3 to G-D6 (design notes, not in repo). Missing (audit 20 Dec): the viewport-versus-export tile gate G-D4 and the 1 px pan and zoom-energy gates G-D5/G-D6 are not measured; determinism by construction (no time input) and the export-after-undo fix are built. Lane DET (19 Dec): ONE export taken right after Undo, Redo or reopening a card with a glitter layer is final. The cause of the old stale frame was that the draw only ASKS for a decode of a deposit that is not in memory and skips the layer, and `Engine.whenIdle` did not start or wait for it (the first fix of that was written with literal `\n` characters and so was one long comment, i.e. dead code). `whenIdle` now starts the decode of every visible glitter layer's deposit that is not cached and waits for all decodes in flight (`src/engine/Engine.ts`); `src/engine/__tests__/whenIdleGlitter.test.ts` (4 tests; the evicted-deposit test fails without the fix); `tests/ui/glitter.mjs` compares single exports again (no `settledExport`), and a new check compares the export right after the last Redo with the one before the Undos. A picture asset after undo was checked the same way (`tests/diag/undo-export.mjs --kind image --mode remove`): its exports at once and 1.5 s later are equal. The GPU driver's own 1 LSB flips (NFR-072) are the only remaining differences between exports of one state, so the glitter test settles the GPU first and compares its single exports (before the Undos vs after the last Redo, before saving vs after reopening) at 2 LSB in under 0.2 % of the pixels, while hiding the layer must change the picture by more than that (a stale or missing glitter layer moves thousands of pixels).

**GLU-099 · Glitter flake size and anti-aliasing** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter flakes are 0.2-0.6 mm; below about 2 px their glints are anti-aliased instead of flickering.
- Source: Deduced from U031 (18 Dec); `RENDER_REALISM.md` §4 scale table; `RENDERING.md` glitter cell: U031 adds glitter; the scale rule keeps it from shimmering at fit zoom.
- Check: Moving the view over glitter shows ≤2 % luma flicker (as RG19).
- Evidence: `references/research/RENDER_REALISM.md` §4 scale table; precursor: glitter card flakes 0.32 mm with a pixel-size floor, `app/src/render/shaders/piece.ts:587`. G5 (19 Dec): flakes are drawn explicitly from 1.25 target px per slot and statistically below it (no flicker by construction: no time input; G-I1 two loads identical and `npm run zoom:identity` 0 LSB). Missing: RG19-style flicker gate.

**GLU-100 · Glitter controls keyboard reachable** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter controls are keyboard reachable (Blow takes Enter, the direction dial steps by 45° with arrows), status goes to the live region, and the properties panel shows a plain stats line (flakes on glue, loose, caught at edges, on the desk).
- Source: Deduced from glitter design §9: Accessibility and clarity.
- Check: Keyboard UI test.
- Evidence: glitter design §9 (design notes, not in repo). G3-G5 (19 Dec): the stats line (stuck, loose, caught at the edges, blown off) and the live-region status are built; every Properties and flyout button is 44 px or more (tests/ui/glitter.mjs G3, G10). Audit 20 Dec: the direction dial now exists (`glitter/ui/DirPad.tsx`, a radiogroup whose arrow keys go round, 44 px cells; tests `flyout.test.tsx`, `keys.test.ts`, `ui.test.tsx`), so the earlier 'dial missing' note is obsolete. Missing: a dedicated keyboard UI test of Blow on Enter and a 45 degree step per arrow is only covered through those component tests.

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

**GLU-108 · Sticker laying defects by skill** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Laying a sticker by hand produces seeded application defects driven by skill: misalignment (angle and offset, written into the transform), trapped air bubbles aligned with the smoothing direction (venting at edges), lifted corners (sharper corners and across-grain edges lift more), dust and fibre bumps near edges, adhesive fingerprints, and pleats on big, poorly laid stickers.
- Source: Deduced from U031 (18 Dec); sticker brief Part 1 (defects, skill); sticker design §4: Research on pressure-sensitive adhesive application.
- Check: Contract self-test numbers; G2 neatness vs real dot-sticker scan.
- Evidence: sticker design §4 (design notes, not in repo). Missing: the rest of the lay defects and the sticker itself (only the slip function exists, see the Note).
- Note: 19 Dec (U071): the slip when a sticker is laid depends on the skill level (GLU-127); none at God-like. The slip itself (angle and offset per level: Daycare up to 8 degrees and 4 mm, then 5.66/2.12, 2/0.8, 0.7/0.4 SD, God-like exactly 0) is built as the pure function in `app/src/sticker/laySlip.ts` with its unit test; the rest of the lay defects and the sticker itself are not.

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
- Note: 19 Dec (lane C): the tilt and offset columns of this table are implemented in `app/src/sticker/laySlip.ts` (Daycare 8 degrees and 4 mm at most, shrinking to 0 at God-like; GLU-127).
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
- Evidence: Built on 18 Dec. Duct tape tears now use a new end style, "scrim tear" (`app/src/glue/tapeLook.ts`, `scrimEnd`). A torn end is nearly straight (about 1 degree) and steps in whole weft pitches (1.7 mm); 60 seeds in `tapeLook.test.ts` check that ends are piecewise constant on at most +-2 levels with at most 8 risers, every step is 1 or 2 pitches and the mean tilt is under 0.03 rad; 15 percent of duct ends stay the old clean scissors cut. Before and after close-ups at zoom 1 and 3 on white and red cards, six seeds, were looked at next to 11 real photos (`references/28-duct-tape-tears/`). Masking, clear, washi and electrical tape are unchanged: 24 golden profile and spec hashes recorded before the edit still match, and 12 tapes in 5 views (including the auto tape corners) differ by 0 pixels. Lengthwise rip built 20 Dec (CPU: 	apeLongEdges in tapeLook.ts, 10 tests; render: longEdgeTex, u_long in gluePass.ts / shaders.ts, 12 percent of duct strips, 4 wiring tests): seen in the running app, a strip shows a ragged long edge with loose threads sticking out. Missing: a side by side with the real photos; stub contrast and low-zoom blur untuned; stubs are not clipped at the torn ends. Duct tape with an existing seed gets a new look. All numbers are estimated from photos with no ruler (about plus or minus 30 percent).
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
- Note: 19 Dec (U071): the owner wants longer hot glue strings (20 to 150 mm) that can leave the piece (GLU-123); this row stays about the strings inside the piece.

**GLU-122 · Tape long edges are fuzzy; duct threads are white and bend** — *Partly met (built, not seen in a browser)* (owner: owner decisions build, docs/DECISIONS.md) · user

- The long edges of masking and washi tape show a fine fibre fuzz and duct tape a light one; the duct threads are white and soft, so they bend instead of sticking straight out; torn ends stay as they are; clear film and electrical vinyl stay clean.
- Source: U071 (19 Dec, answered on the questions page), question fibres-tape-edges, answer "Fuzzy long edges" with the note: "The threads for duct tape are white and don't stick straight out but have bend since it's a soft these" (the owner's words, typos included).
- Check: Headless tape strip of each kind: fuzz density per mm in the TAPE_EDGE_FIBRES bands, duct hairs white and curved, none on clear and electrical.
- Evidence: Related: RND-163. Audit 20 Dec: the tape shader now draws the long-edge hairs (`app/src/glue/shaders.ts:833-` 'fuzzy long edges', TEF_* defines from the TAPE_EDGE_FIBRES table in `render/edgeFibres.ts`; table and defines pinned by `render/__tests__/edgeFibres.test.ts`). Missing: no recorded browser look at the hairs on a real strip, and the duct-white-bent colour rule is not confirmed against the shader; docs/OUTSTANDING.md still lists fibres-tape-edges as open.

**GLU-123 · Hot glue strings can be long** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- Hot glue strings can run 20 to 150 mm and leave the piece; on white paper clear glue stays nearly invisible at low mess, as in real photos.
- Source: U071 (19 Dec, answered on the questions page), question hot-glue-strings, answer "Longer strings".
- Check: A piece with hot glue shows strings beyond its edge; export matches the view; undo and file round trip work.
- Evidence: Decision only (docs/DECISIONS.md, size L). Today strings are 3 to 6 mm inside the piece glue field (GLU-121). Needs a card-level string overlay and a longer view and export reach. Audit 20 Dec: now built as GLU-140 (`glue/hotStringMap.ts`, 9 unit tests, drawn by `gluePass.drawPieceOverlay`), unit-tested but not seen in a browser; this row follows GLU-140.

**GLU-124 · Glitter follows the glue it sits on** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- When a glued piece or group moves, turns or scales, the glitter on its glue moves with it.
- Source: U071 (19 Dec, answered on the questions page), question glitter-follow-pieces, answer "Follow the glue".
- Check: Pour glitter on a piece, move and turn it and its group: the glitter stays on the glue; undo restores both.
- Evidence: Decision only (docs/DECISIONS.md, size L). Contradicts the card-space deposit of docs/GLITTER.md 1.3. Needs UI-106 (glue turns with a group) first. Audit 20 Dec: built as GLU-139 (`glitter/follow.ts`, 18 tests in `follow.test.ts`), unit-tested but not seen in a browser; this row follows GLU-139.

**GLU-125 · Glitter can be blown in eight directions** — *Met* (owner: owner decisions build, docs/DECISIONS.md) · user

- A small dial sets the blow direction in 45 degree steps; at Daycare level a blow never goes towards the person.
- Source: U071 (19 Dec, answered on the questions page), question glitter-blow-direction, answer "Eight directions".
- Check: Pure simulation tests per direction; the dial is operable by keyboard; Daycare never offers the downward directions.
- Evidence: Built 19 Dec (lane C). Sim: `blow.ts` takes `dirDeg` (0, 45, ... 315, clockwise from the top; `BLOW_DIRS`, `normBlowDir` in `glitter/model.ts`; the blow action field is `dirDeg`); direction 0 is byte-identical to before (27 golden FNV hashes before and after; 9 pinned in `blowDirection.test.ts`). UI: `glitter/ui/DirPad.tsx`, a 3 by 3 pad of eight arrows (radiogroup, 44 px cells, arrow keys go round, Home picks Up) in the Blow step of the flyout, Simple level (it is an extra control in the Blow step, not a fifth control of the Pour step); the last direction is a session preference (`glitterDir`). Daycare behaviour: S and SE become E, SW becomes W (`blowDirForSkill`, status line says so); the pad shows a hint and does not hide the arrows. Tests: `src/glitter/__tests__/blowDirection.test.ts` (23: flights along the wind, deterministic, conservation, exit edges, slices, centroid, opposite directions differ), `actions.test.ts`, `rngSkill.test.ts`, `flyout.test.tsx`, `model.test.ts`; gate `tests/glitter/gates.mjs` (slowest of eight directions 905 to 1007 ms for the limit 1500 ms, mean flight along the wind, deterministic second run, 0 of 8 failures); headless `tests/ui/glitter.mjs` G11 (real mouse and keys on the pad, Daycare, undo, save and reopen) passes. Not met: the pad is not hidden for Daycare (the owner note says never blows towards you, done by turning the direction, not by removing it).

**GLU-126 · Glitter drawing is prepared at the first glitter use** — *Met* (owner: owner decisions build, docs/DECISIONS.md) · user

- Cards without glitter do not pay the 0.1 to 0.15 s glitter preparation when they open; the first glitter draw waits a moment.
- Source: U071 (19 Dec, answered on the questions page), question glitter-startup-cost, answer "Prepare at first glitter use".
- Check: Warm-up program list no longer holds the glitter program; the first glitter draw compiles it; no hitch beyond the stated moment.
- Evidence: Built 19 Dec (lane C): `glueProgramList()` no longer holds the glitter program; `glitterProgramEntry()` and `GluePass.primeGlitter()` (app/src/glue/gluePass.ts) compile it in parallel and prime it, called by `Engine.primeGlitter()` when the glitter flyout opens (tool chosen) and when a card that already has glitter is opened or attached. Tests: `src/glitter/__tests__/render.test.ts` (not in the warm list; primeGlitter is idempotent, one compile), `src/glue` warm-list tests. Headless `tests/ui/glitter.mjs` G12: a fresh card has no glitter program; choosing the tool compiles it (about 380 to 440 ms later, off the main thread); the first pour draws with it; the longest task during the first pour and draw is 77 to 80 ms (limit 250 ms); a saved card with glitter compiles it on open, before it is drawn. Related: NFR-148.

**GLU-127 · A laid sticker slips a little, more at low skill** — *Met* · user

- When a sticker is laid down it slips by a bounded amount (at most 8 degrees and 4 mm at Daycare), smaller at higher skill levels and none at God-like; moves while trying it in place stay exact.
- Source: U071 (19 Dec, answered on the questions page), question sticker-laying-slip, answer "Small slip when laid" with the note: "So it depends on skill level".
- Check: Sticker contract tests: the slip bound shrinks monotonically down the ladder and is 0 at God-like.
- Evidence: Table and caps: `app/src/sticker/laySlip.ts` (tests `sticker/__tests__/laySlip.test.ts`). Switched on 22 Dec: Add sticker (`ui/menus/actions.ts` addSticker) lays the sticker with `laidTransform`; on a dry-fit card it is exact until Fix in place, which slips it in the same undo step (`state/pieceDefaults.ts` fixInPlace). Moving a sticker and turning a placed piece into one stay exact. Tests in `ui/panels/__tests__/stickerSection.test.tsx`.

**GLU-128 · Glitter and sticker answers confirmed** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- The owner confirmed: four controls in the Simple glitter panel (steps, Colour, Amount and the action button); glitter is only picked from the Layers panel; glue painted for glitter stays wet; one Blow moves all loose glitter; a quiet "Pour and blow again?" chip when the pieces under glitter change; paper laid over glitter shows ridges; star-shaped glints later as a camera option; stickers are glossy vinyl with a 1.5 mm white border, one sticker per letter; glue shows set in every style until the wet look passes its check; wet glue flattening of edge hairs later.
- Source: U071 (19 Dec, answered on the questions page), questions glitter-simple-controls, glitter-pick-stray, glitter-glue-dries, glitter-blow-scope, glitter-pour-again, glitter-under-pieces, glitter-stars, sticker-look, sticker-letters, glue-drying-default.
- Check: See GLU-100 and GLU-101 to GLU-117.
- Clear-film sticker (21 Dec, agent): 'Clear backing' toggle in StickerSection (level 'more'; backing 'white' stays the default and byte-identical, identity 175/175). Clear sets look.paper.clearFilm at build (`build/stickerSource.ts`); `drawFillBase` then draws the picture on a transparent canvas so the albedo alpha is the ink coverage (`rasterize.ts` keeps it instead of the mask alpha), and the piece shader's `u_clear` (> 0 guard, no new texture sample) multiplies the output alpha by mix(0.12, 1, ink). Seen: yes (21 Dec, headless: demo Christmas tree sticker, 3 mm border, over a red card at 120 %: white backing = opaque white border; clear = the red card shows through the border, picture opaque; the border reads darker than the bare card because the film still casts its full drop shadow). Seen again 21 Dec round 5 (headless Edge, Add sticker from the File menu on the demo, 200 %): white backing = opaque light border; Clear backing toggle = the tree and bauble show through the border with a faint film tint and the picture stays solid, no artefact. Not built: the peel-off liner as a faint polygon behind, shadow that follows the ink (shadow shader unchanged), specular dimmed with the 12 % alpha, hot-spot of gloss not kept on clear areas. Piece HLSL 0.844x of reference (limit 1.05).
- Evidence: Built: four Simple controls, Layers-panel picking, wet glue, blow of all loose flakes. Not built: the chip, ridges, stars, stickers. Partly met. Sticker section SEEN 21 Dec in the running app at All settings: Properties > Sticker with 'Die-cut sticker' toggle, Border width slider (None..Wide, 1.5 mm default), White/Clear backing chips; on the Bauble image and the Gold star shape the die-cut border draws as an even rounded white margin (white on the near-white card, so it reads best on the star; inner star edge slightly stair-stepped at 1x). Sticker data foundation only: `app/src/model/sticker.ts` (StickerAttr outlineMm/backing/gloss, `stickerOutline`, `stickerBacking`, `normalizeSticker`), loader check in `project/zip.ts` sanitizeLayerOptionals; tests `model/__tests__/sticker.test.ts` and `zip.test.ts` (sticker attribute). Then added (seen: no): `ImageLayer`/`ShapeLayer.sticker` types; build integration `build/stickerSource.ts` (main piece cut at stickerOutline, laser tool at top skill = machine-clean at any skill, border printed in the backing colour via a printed fill, no shader change; builder.ts one call); Properties "Sticker" section `ui/panels/StickerSection.tsx` (Die-cut sticker checkbox, Border width 0..5 mm, Backing white/clear; Section level all, Settings more; one line in PropertiesPanel.tsx); tests `build/__tests__/stickerSource.test.ts`, `ui/panels/__tests__/stickerSection.test.tsx`. Not done: clear backing only a pale tint (no see-through: a piece has one paper, so vellum would make the picture see-through too), liner/backing polygon not drawn or exposed on built data, accent pieces of shapes are not stickered. Later 21 Dec (seen: no, tests only, tsc and full vitest run): gloss slider "Glossy" (Matte..Glossy, 0..1) in StickerSection, mapped at build time to the piece's existing `look.paper.gloss` override (no shader edit; test in stickerSource.test.ts and stickerSection.test.tsx); `TextLayer.sticker` type, `canBeSticker('text')` (the loader accepts it through canBeSticker, zip.ts unchanged) and builder.ts applies applySticker to every letter source (keys g<N>, g<N>.<part>; letter backings b<N> untouched): one sticker per letter (no UI to switch it on for lettering yet, and no build test); sticker inner picture-versus-border edge (21 Dec, seen: no, a fake-canvas test only): `build/stickerSource.ts` now draws the clipped picture on a 2x canvas and scales it down onto the sheet (skipped past about 16 MP; mask and output size unchanged; layers without a sticker never reach it); the antialiased alpha itself was not measured (no real canvas in vitest); "Add sticker" entry in File menu (there is no Add menu) and "Add a sticker here" in the card right-click menu (`addSticker` in ui/menus/actions.ts: star shape with DEFAULT_STICKER, same at both levels; test in stickerSection.test.tsx). Update 21 Dec (agent): a clear sticker's cast shadow follows the ink (u_clear in render/shaders/shadow.ts: light through the caster >= 0.88 x (1 - ink alpha)); highlights stay at full strength on clear film (only the base colour fades; rim/glitter/fibre terms still fade). Optional peel-off backing sheet: StickerAttr.liner, 1.5 mm rounded margin, paper #f1eee6, thin cut line, 'Show backing sheet' toggle at level more; part of the sticker piece (shares its gloss). Seen: yes (21 Dec round 7) white/clear/clear+liner/white+liner on the demo tree at 90% and 200% over a red card (looks18). Unmeasured: shadow program compile cost (not in compilebench); other shapes not checked.

**GLU-129 · The blow has turbulence: glitter swirls and scatters, it is not blown in one straight line** — *Met* (owner: this session) · user

- The wind of a Blow swirls: neighbouring flakes are pushed together by eddies and every flake also gusts on its own, so the glitter that is blown ends up scattered over much of the card (and leaves by other edges too in a rough breath) instead of in one narrow streak towards the top. The blow still clears most of the glitter, and every flake still gets some push the wind's way.
- Source: U073, 19 Dec. "for blowing glitter, I want the wind to have more turbulence so the glitter isn't just blown in a straight line. glitter gets everywhere".
- Check: Sideways spread at least twice as wide as with no turbulence (2.5 times over 4 seeds, test 'a small heap blown up the card spreads sideways over twice as wide with the default turbulence as with none', `glitter/sim2/__tests__/blowShape.test.ts`); most (not all) glitter still leaves; deterministic and independent of slice size; no flake ever lost or invented in any of the eight directions at any roughness; the worst-case blow stays under 4 s.
- Evidence: Built 19 Dec. `glitter/sim/turbulence.ts`, `BlowParams.turbulence` (default 0.7), `blow.ts`; 12 tests in `glitter/__tests__/turbulence.test.ts`; the earlier sim and direction tests (calibrated on the straight blow, including the golden byte hashes) pass unchanged with `turbulence: 0`; `tests/glitter/gates.mjs` holds three runs in a row (worst blow 3.5 to 3.9 s of 4.0, typical 0.5 s) and now also checks that `turbulence.ts` uses no trig. Looked at in the browser: a loose strip poured on the card was blown into a wide dusting around the star instead of one streak. Found and fixed on the way: a hop landing back in its own slot erased a flake (flake conservation broke; the slot's count is now read again). Not done: no control for the roughness (it is the one default, 0.7); the calibration bands of docs/GLITTER.md 1.6 were not re-measured for the turbulent blow; the headless `tests/ui/glitter.mjs` was not re-run. **21 Dec (agent):** headless `tests/ui/glitter.mjs` re-run, 495 pass; new test in `turbulence.test.ts` that the scatter grows with the breath strength (Normal wider than Gentle, over twice the straight blow). Seen in the app: no. On `exp/glitter-blow` (23 Dec) the rule-based blow and these files are removed; the computed blow of `glitter/sim2` carries this now (GLU-157), tested in `sim.test.ts`, `patchy.test.ts` and `blowDirection.test.ts`. Sideways spread (23 Dec): test 'a small heap blown up the card spreads sideways over twice as wide with the default turbulence as with none' (`glitter/sim2/__tests__/blowShape.test.ts`); on a gentle blow the default turbulence (0.7) spreads 1.9-3.1 times as wide as none (2.5 over 4 seeds).

**GLU-CLUMP · Flakes clump: they cling to and touch neighbours, more at low skill, sparse and even at God-like** — *Partly met* · user (owner: glitter turbulence and clumping request, 21 Dec)
- Evidence: Built 21 Dec (agent): `cohesion` in `GlitterSkillEffects` (`COHESION` knots 0.6/0.45/0.25/0.12/0.12 x beyondHumanScale, so 0 at God-like), `PourJob.clump` in `sim/pour.ts`: a flake that did not stick may cling to a free glue slot touching a held flake (grab squared, patch density respected, deterministic, slice-independent). Acts only on a patchy pour (patchiness above 0), so even pours and God-like are byte for byte as before. `__tests__/cohesion.test.ts` (3). Tests, gates (pour 50 x 50 cold run 78.6 of 80 ms: tight) and 495 UI checks pass. Not done: cohesion in the blow's re-landing; flakes cannot overlap (one per lattice slot, so touching only); strength not calibrated against photos. Seen in the app: no.

**GLU-130 · Poured glitter is patchy, like real glitter** — *Met* (owner: this session) · user

- A pour does not lie evenly on the glue: it is dense in clumps, thins out to a speckled fringe, and leaves bare gaps, as in the owner's reference photos (a butterfly painted with glitter, glitter on glue on kraft, glitter cards on pink paper, brushed glitter glue). The lower the skill level, the patchier; God-like is even.
- Source: U074, 19 Dec. "for the glitter, I want you to replicate the patchiness of glitter" (two photos), then more examples, all real photos.
- Check: held share of glue slots well below 100 % with a wide spread between blocks (dense blocks and bare blocks both present); patchiness 0 reproduces the even pour byte for byte; deterministic; monotone with skill; the 50 x 50 mm pour stays under its 80 ms gate.
- Evidence: Built 19 Dec. `glitter/sim/patch.ts` (three-scale noise baked to a 0.5 mm map), `PourJob.takes` (a fixed draw per slot against the patch density, so surplus flakes cannot fill a bare patch), `GlitterSkillEffects.patchiness` (1, 0.9, 0.75, 0.55, 0.55, times beyondHumanScale, so 0 at God-like); `glitter/__tests__/patchy.test.ts` (patchy pour, skill ladder, determinism and God-like equals even, patch map). Pour gate 68 to 72 ms cold of 80 (thin margin). Not done: no look at it in the running app yet beyond the tests; the edge of the glue is not feathered by distance to the glue boundary (the noise does the work); the glitter-glue gel (a separate tool) is not patchy or streaky; the owner's streaky brushed-glue photo is not modelled.

**GLU-131 · Fewer, more random flakes caught at the edges of other layers** — *Met* (owner: this session) · user

- "The way the glitter catches in the edges of other layers is too artificial. It needs to be less glitter that gets caught and it needs to be more uneven and random. When everything is perfect it looks computer generated."
- Source: U074, 19 Dec.
- Check: far fewer catches than before; along an edge they come in clumps with bare stretches (many empty 2 mm bins, a high spread between bins), at random depths and sideways offsets, never an even line; still only near a step.
- Evidence: Built 19 Dec on the rule-based blow; that blow and its constants (SEAM_SCALE, LEE_SCALE, edgeLuck, `sim/seams.ts`, `blow.ts`, the re-pinned hashes) were removed 23 Dec, and the computed blow (`glitter/sim2`, GLU-157) carries this now: test 'are few, in clumps with bare stretches, not an even line' (`glitter/__tests__/patchy.test.ts`). Not done: the amount of reduction was chosen by eye of the numbers, not calibrated against photos; GLITTER.md 1.6 seam bands not re-measured.

**GLU-132 · Blowing again from another angle loosens caught glitter** — *Met* (owner: this session) · user

- "Blowing again from a different angle should help loosen some of those."
- Source: U074, 19 Dec.
- Check: a caught flake remembers the direction that caught it (3 spare bits of the slot byte, file format still readable); a later blow lets go of caught flakes with a chance that grows with the angle between the two blows (barely the same way, most from the opposite side) and with the strength; they then blow away like any loose flake; no flake is lost or created.
- Evidence: Built 19 Dec. `CATCH_DIR_*`, `slotByteOk` in `deposit/format.ts`; `BlowJob.shake`, `LOOSEN_BY_DIFF`, `LOOSEN_STRENGTH`, `stats.loosened`; `patchy.test.ts` (direction stored and round-tripped; side and back loosen more than same; gentle less, hard more; conservation over four directions; a second blow clears most). Not done: the status line does not say that some caught glitter came loose. On `exp/glitter-blow` (23 Dec) the rule-based blow and these files are removed; the computed blow of `glitter/sim2` carries this now (GLU-157), tested in `sim.test.ts`, `patchy.test.ts` and `blowDirection.test.ts`.

**GLU-133 · A hard blow makes the glitter on the glue patchier** — *Met* (owner: this session) · user

- "Blowing hard would also make the glitter on the glue more patchy."
- Source: U074, 19 Dec.
- Check: gentle and normal blows leave stuck glitter alone (so the old calibrated blow is unchanged); a hard blow tears flakes off the glue in blotches (follows the patch noise, 20 % to 100 % of the strip chance), and a fast flake rarely sticks again; afterwards the glue is much more uneven.
- Evidence: Built 19 Dec on the rule-based blow (STRIP_STRENGTH, STICK_MUL, removed 23 Dec with it); the computed blow (`glitter/sim2`) carries it now: tests 'leaves what is stuck alone when gentle or normal, and strips the glue when hard' and 'strips in blotches: the glue is much more uneven afterwards' (`glitter/__tests__/patchy.test.ts`), 'glitter on glue stays at Gentle and Normal; Hard tears off patches of it' (`glitter/sim2/__tests__/sim2.test.ts`). Not done: skill does not change it; the status line does not mention it.

**GLU-134 · Glitter flakes vary in colour and a few flash white** — *Partly met* (owner: this session) · user

- Close-up reference photos (blue, purple-teal, gold, sequins, purple fine, teal fine): every flake differs in hue and brightness, some nearly black, and a few random flakes show a white-hot reflection.
- Source: U075, 19 Dec. "notice how random and non-uniform it is. There are some random white spots where light is reflected in just the right way and there are colour variations".
- Check: neighbouring flakes of one colour differ visibly in hue and value; about one flake in 28 is white-hot; the Render-off view is calmer; the glitter pass compiles.
- Evidence: Built 19 Dec. At 87% zoom the flakes vary in hue and brightness with a few white-hot ones, no shader errors; not compared side by side with the photos. Details: per-flake tint and hot flakes in `glitter/render/shaders.ts flakeLit`. Not done: the picture checks of the glitter pass (tests/glitter, render.test.ts) were not re-run against the new look; the star-shaped glare and soft bokeh blur of the photos are not drawn; flake size variation is the old one.

**GLU-135 · How well tape is laid and torn depends on the skill level** — *Partly met (built, not seen in a browser)* (owner: this session) · user

- "How well the tape is placed on the paper should be determined by skill level with more wrinkles and more uneven cutting/ripping of the paper as you get worse." Reference photos of masking tape (strips with torn ends, creases, wrinkles, crossed strips, twisted bits) and duct tape (woven grid, gloss, frayed torn ends).
- Source: U076, 19 Dec, with the masking-tape and duct-tape reference photos.
- Check: at Daycare a strip has many wrinkles and creases and ragged, uneven torn ends and a crooked line; at God-like it is flat, straight and cleanly cut; every level in between lies between them; same strip, same look every time (deterministic).
- Evidence: Built 19 Dec, extended 20 Dec (BUILT, NOT SEEN IN A BROWSER after the 20 Dec extension). glue/tapeSkill.ts is the skill table (tapeHand(skill), values at Daycare / Kindergarten / Weekend / Master, every one x beyondHumanScale so exactly 0 at God-like): torn-end raggedness x2.4/1.7/1/0.45; scissors wobble 1.4/0.9/0.35/0.08 mm; cut/tear jaggedness (polyline of snips along the end) 1.3/0.85/0.35/0.07 mm; end angle x3/2/1/0.3; long-edge waviness 1.1/0.7/0.3/0.07 mm; taper of the width from one end to the other 1.6/1.0/0.4/0.08 mm (signed by seed: strip pulled at an angle); uneven-pressure slope 0.34/0.24/0.13/0.04 (broad stretched/bunched patches in the shading normal); tip curl x1.9/1.5/1/0.7 (the tips only, the glued underside stays flat, the flat cast shadow hc=0.012 is untouched); air bubbles 2.4/1.6/0.8/0.2 per strip on every tape kind; wrinkles per 40 mm 6/4/2/0.5, strength 1.6/1.3/0.9/0.5, up to 8 (shader array widened 2 to 6 to 8, crease width grows with strength), and each wrinkle may come with a parallel neighbour (bunched film, chance 0.7/0.5/0.25/0.05). Paper tape (masking, washi) tears fibrous and gets fibre length x tear; clear and vinyl cut straighter; duct tape tears along a weft thread, its steps and threads scale with the skill and its ends gain a small jag. At God-like both ends are straight square scissors cuts, nothing is lifted, bubbled, wrinkled, tapered or pressed unevenly. The skill is read once when a Tape-tool strip is laid and stored as TapeLayer.laid = {v:1, skill} (version seam kept). The automatic tape-corners strips now follow the skill too: gluePass.drawPieceOverlay builds their spec with tapeHand(piece ladder skill) (look.cut.skill), so a Daycare piece is taped with ragged, crooked, wrinkled strips and a God-like piece with clean ones. Every random choice is a hash of the layer seed. Tests: glue/__tests__/tapeSkill.test.ts (every table value monotone and 0 at God-like; ends more uneven at Daycare than Master for masking/washi/clear/duct; monotone for one strip; God-like profile exactly 0; wrinkle and bubble counts monotone and deterministic; taper/pressure/curl monotone; auto strips are specced with the piece hand and are rougher at Daycare, clean at God-like - the wiring check reads the source of gluePass because the pass needs WebGL); src/glue, src/render (except a mojibake failure in the other agent's edgeOcclusion text test) and tsc pass. Looked at in the running app on 19 Dec only, before the extension (masking strips at 0/.5/.75/1: Daycare ragged ends and thin creases). Not done / not seen: the 20 Dec shader changes (taper, pressure patches, wider creases, 8-slot array, bubbles on opaque tapes) were not looked at in a browser or compared with the photos, so the numbers are first guesses; no crossed or twisted strips; no lay rotation of the whole strip (the crooked lay is shown as taper and end angle, not a rotated layer); the skill is not shown on the layer in the panel; bubbles on opaque tape only tilt the shading (no rim).

**GLU-136 · The edge of the glue is not a clean line** — *Met* (owner: this session) · user

- "The edges of the glue is too precise." Glitter along the border of a glue stroke thins and breaks up unevenly (specks, notches) instead of stopping on the outline.
- Check: after a pour and a blow, the rim of a glued band has bare notches and sparse specks, not a crisp edge; God-like (patchiness 0) keeps the clean edge.
- Evidence: Built 19 Dec. `patch.ts featherGlueEdges` thins the baked density map near the glue rim (24 probes in 3 rings 0.5 / 1.1 / 1.8 mm, reach set by a mid-scale noise); used by the pour. 23 Dec: the rule is one function, `featherAt`, which the computed blow (`glitter/sim2/blow2.ts` `stick`, `rimAt`) now applies too, per card cell, only where the glue is patchy, so God-like keeps its clean edge. Test `glitter/sim2/__tests__/glueRim.test.ts`: glitter blown over a 12 mm glue band (3 seeds); the share of the 0.6 mm along the rim that holds a flake, against the share inside, is 0.57 at Daycare and 0.65 at Weekend crafter (limit 0.75; 0.86 before, when the test failed) and 0.86 at God-like (at least 0.8). Pours and God-like blows keep their bytes. Close-ups before and after at three levels: `docs/research/glitter-rim/`.

**GLU-137 · Edge build-up between layers is thin and depends on the blow angle** — *Met* (owner: this session) · user

- "Don't have as much glitter build up on the edge for edges between layers. It shouldn't be as thick and it should also depend a bit on angle to blowing angle."
- Check: catches at an edge are few and shallow; a wall facing the wind catches more than one the wind slides along.
- Evidence: Built 19 Dec on the rule-based blow (SEAM_SCALE, LEE_SCALE, WEDGE_THIN, BlowJob.faceOn, removed 23 Dec with it); the computed blow (`glitter/sim2`, shelter in `sim2/shelter.ts`) carries it now. Test 'per mm, the wall facing the wind catches at least 4 times what each wall the wind slides along catches' (`glitter/sim2/__tests__/blowShape.test.ts`; 163 against 9.5 flakes over 4 seeds), and 'are few, in clumps with bare stretches, not an even line' (`glitter/__tests__/patchy.test.ts`).

**GLU-138 · Materials differ in glitter stickiness; tape is slippery** — *Partly met* (owner: this session) · user

- "The tape is more slippery and glitter would have a harder time sticking to it. The edge where the tape covers the tree also isn't as pronounced since more sloped by the tape. Different materials should have different glitter stickiness."
- Check: tape edges and edges under tape catch very little; what stays after a blow follows the surface of the computed blow (`glitter/sim2/surfaces.ts`): tissue, cardboard and watercolour keep more than plain paper, and the smooth films (foil, and vellum and glossy, which blow as glossy photo paper) keep the most, held by contact and static.
- Evidence: Tape layers are part of the glitter scene (`sceneInput.ts`, a 0.06 mm strip, `SimPiece.tape`) and add their height to what is under them (`field.ts onTop`); tests 'the edge of tape (0.06 mm) catches far fewer flakes than the edge of paper (0.3 mm)' and 'a piece that lies on top adds its height to what is under it' (`glitter/__tests__/materialStick.test.ts`). The surfaces of the computed blow (`glitter/sim2/surfaces.ts`): test 'the surface changes what stays: fibrous paper keeps more than plain paper, and smooth foil (flat flakes cling to it) the most' (`glitter/__tests__/sim.test.ts`). The CATCH_MULT table of 19 Dec went with the rule-based blow (23 Dec). Missing, per material: tissue is tested ('the surface changes what stays…', cling class 1); cardboard has no test; watercolour is tested only against itself (fine flakes stay more than chunky, `sim2/__tests__/sim2.test.ts`), not against plain paper after a blow; foil is tested for static (dry air keeps more than copy paper, `sim2.test.ts`) but the 'foil' of `sim.test.ts` is cling class 4, which blows as the glossy surface, so the foil surface itself is not tested against tissue; vellum has no test of its own (it blows as glossy); glossy is tested in both. In dry air the tape surface also holds loose flakes by static (the same `sim2.test.ts` test), not less than paper as the request says. `skill.ts CLING_MULT` (foil, vellum, glossy 0.8) is no longer read by the program; only `rngSkill.test.ts` checks it. Also: glitter held on glue under tape is simply covered; automatic `tape-corners` strips are not in the scene.

**GLU-139 · Glitter moves with the glue it was poured on (build of GLU-124)** — *Partly met* (owner: this session) · user

- Owner answer glitter-follow-pieces, "Follow the glue": when the glue layer, or the group holding it, is moved, scaled, turned or mirrored, the glitter poured on it moves with it.
- Check: pour on glue, move / turn / scale / mirror the glue or its group: the glitter stays on the paint; one undo step restores both; a later pour or blow works on the glitter where it is drawn; the card saves and reopens the same.
- Evidence: Built 19 Dec, unit-tested, NOT seen in a running browser. `glitter/follow.ts`: a glitter layer (now `v` 2) carries `follow = { glue ids, m }`, an affine in canvas px; `state/store.ts updateProject` runs `followGlitter(prev, next)` after every edit, which reads how each anchored glue layer moved (layer matrix before and after, mirror recognised from the negated stroke points; painting or erasing a stroke moves nothing) and composes it into `m`. The deposit (GLS1, card mm) is unchanged by a move; `render/glitterPass.ts` draws it through `m` (view matrix times `m`, flake pixel size times sqrt of the determinant). A pour or blow first bakes the deposit through `m` (`bakeDeposit`, nearest-slot resample; flakes landing off the card add to `offCard`) and resets `m`, a running job is dropped if `m` changed under it. A pour records which glue it touched (`glueTouched`). `normalizeGlitterLayer` is the v1 to v2 seam (a v1 layer simply follows nothing; a damaged `follow` is dropped). Tests: `glitter/__tests__/follow.test.ts` (18). Not verified: the GL draw through `m` in a browser (glint and flake tilt stay in lattice space, so they do not rotate with the paint); the Layers panel, group drag and Viewport paths were not driven by hand. Open owner decisions: (a) glitter poured over several glue layers follows only when all of them move by the same map in one edit, otherwise it stays; (b) loose, blown and caught flakes follow with the glue like held ones; (c) pour paths stored in the recipe stay in card space and are not replayed. GLU-124 above still reads "Designed": this row supersedes its evidence.

**GLU-140 · Hot glue strings are long, and how many and how long depends on the skill level (build of GLU-123)** — *Partly met* (owner: this session) · user

- Owner answer hot-glue-strings, "Longer strings", and the owner's addition of 20 Dec: "hot glue is also skill level dependent and it's very easy to end up with very long strings that are annoying to deal with if not very good". Daycare and Kindergarten leave many very long, tangled strings, Weekend crafter some, Master few and short, God-like none.
- Check: A hot-glue piece at Daycare shows several 30 to 150 mm strings that leave the piece and loop; Master one short one at most; God-like none, and none at mess 0; the same after undo, save and reopen; export shows the same.
- Evidence: Built 20 Dec, unit-tested, NOT seen in a running browser. `glue/hotStringMap.ts`: the strings are a pure function of the piece seed, the glue mess and the piece's own ladder skill (`look.cut.skill`, which already follows the card default skill), so nothing new is stored and undo, redo, the zip round trip and export need no format change; `HOT_STRING_VERSION` is the seam. Table (Daycare, Kindergarten, Weekend, Master, God-like): strings per 35 mm piece at full mess 7, 5, 2.5, 0.7, 0 (the count carries `beyondHumanScale`, exactly 0 at God-like); length range 30-150, 22-120, 15-80, 10-32 mm; curl 0.16 to 0.035 rad per mm; crossing chance 0.5 to 0.05. They start on the piece edge heading outward and are drawn as their own small string map (A channel, existing GT 6 shader) right after the piece by `gluePass.drawPieceOverlay`, placed past the piece rect, cut only by the card scissor. The old 3 to 6 mm strands are no longer stamped into the piece field (`paintHotGlue`); glue-layer strokes (`strokes.ts`) keep their 0 to 2 short hairs. Tests: `glue/__tests__/hotStringMap.test.ts` (9: deterministic, monotone in skill, none at God-like and mess 0, 150 mm cap, edge start, map reach, round trip), `hotGlue.test.ts` updated. No existing golden hash changed. Table values are design values, NOT calibrated: no photo of real strings was seen. Not verified: the draw in a browser (look, faintness, the 0.25 mm texel making hairs about 0.35 mm wide), export tiles. Open: strings on glue-layer strokes have no skill (the layer has none); strings are drawn over later layers' paper only if they come later (they sit under pieces drawn after); a piece held up in 2.5D does not drape its strings down to the card.

**GLU-141 · How a piece is stuck down changes the piece itself (wetting, foam show-through, lift)** — *Partly met* (owner: this session) · user

- Wet glue wets and buckles the paper, more when the hand is unskilled (Daycare 1.5x, Weekend crafter 1x, God-like 0.5x) and most on thin absorbent paper; dry adhesives (hot glue, foam, tape) never wet it. Foam pads lift the piece by their thickness and show as pale squares through see-through paper (tissue, vellum, newspaper, parchment), never through opaque paper. The complete list of effects (adhesives, papers, tools) with what is built and missing is docs/ATTACH_EFFECTS.md.
- Source: 20 Dec. "the method of sticking something down should have more effect on what's being stuck down. Glue makes paper a bit wet, especially when done by someone not skilled. using foam pads can be seen through some papers where the pads are. it also lifts the paper up from the card since it has thickness" and "you should go though all the things and think about these types of effects".
- Check: wetSkillMult(0.5) = 1, Daycare above God-like; dry glues give 0; thin paper wetter than card; foamPadShow 0 for card and other glues, rising with translucency, capped 0.4.
- Evidence: `glue/glueMap.ts` (`wetSkillMult`, `foamPadShow`, `glueCockleFactor`), `render/shaders/piece.ts` (`u_padShow`), `render/Renderer.ts`; 4 tests in `glue/__tests__/attachEffects.test.ts`. seen: yes (21 Dec round 5, headless A/B at Daycare vs Master, 1.2x and 3x, effect off vs on in the same session): hot-glue foil warp faint but visible in the foil crinkle (unchanged); adhesive yellowing clearly visible (unchanged); hot-glue strings visible, 4-18 mm at Daycare (unchanged); glossy slide smear just noticeable as a lighter band on one edge (unchanged); glitter curl and big-sheet bow were invisible by eye and were raised (curl slope 0.8->4.0, bow slope 0.7->2.8; still faint, bow stays the weakest). Missing: foam sag and corner dimples, tide-marks, ink feather (docs/ATTACH_EFFECTS.md, M rows).
- Update 22 Dec: foam pads no longer show on opaque paper (they did on office, magazine, wrapping and kraft paper: pale squares on every Puffy Layered letter and on photos). One rule decides what is opaque, the renderer's own (`model/papers.ts` isOpaqueSheet: transmittance under 0.18 at the sheet's thickness), for the pad, its yellowing with age, and the light Ray traced lets through a raised piece; tests in `attachEffects.test.ts` and `raytrace/__tests__/fromScene3d.test.ts`.
- Update 22 Dec: press bubbles are now a few low lit creases, wet glue only, none from Master paper artist up (`glue/glueMap.ts` pressBubbleShow; `attachEffects.test.ts`); approved by the owner 22 Dec.
- 25 Dec: the glitter-glue curl and the slide on glossy paper are mended for pieces made from now on (`render/shaders/piece.ts` u_gCurl and u_slide below 0; layer mark `drawV`): edges rise toward the glue with a soft shade, no creases; a thin matt film, no pale band. The curl is subtle. On newspaper the big-sheet bow, torn-edge curl and hot-glue show-through cannot be seen. See docs/ATTACH_EFFECTS.md. None compared with a real photo.

**GLU-142 · Hot glue looks like clear 3D glue: glints, lens, melting beads** — *Partly met* (owner: this session) · user

- Hot glue is almost colourless, a rounded dome: bright sharp glints along the crest and a pale line at both edges, dark flanks and a darker contact line, the card colours and grain under it bent and magnified like a lens (a touch more for blue), and where beads touch or cross they melt into one mass with no seam.
- Source: 20 Dec. "notice how it reflects the light. It should also distort the colors under it", "more glue gun examples", "the current hot glue looks very 2D", "in your squigle, the glues should merge and melt together" (three REAL photos of hot glue on cardboard, felt and a white board).
- Check: a hot-glue squiggle on card next to the photos: clear body, strong glints, bent colours, joined beads.
- Evidence: glue/hotGlueShader.ts (lens offset 0.8 with colour split, glints x1.9 / x1.3, steeper dome normals x2.2, flank darkening, contact line, amber cut to a faint warmth), glue/hotGlue.ts (finishHot merge: strokes blend into older glue). Seen 20 Dec on the demo bauble blobs and a 4-stroke squiggle: rounder, clear, joints melt. Missing: a faint darker patch still shows where two beads cross; no side-by-side with the photos at 200 percent; the colours are not measured against the photos.

**GLU-148 · Holographic glitter shifts colour with the view angle** — *Partly met* (owner: this session, backlog "glitter controls") · user

- The Holographic ink is a real ink (pours, blows, saves, mixes); its flakes should show at least three hues under one light, shifting as the camera or lamp moves (docs/GLITTER.md 6.3, gate G-R6).
- Check: pour Holographic, orbit the camera or move the lamp: the flake colours change; three or more hue bins among glinting flakes under one light.
- Evidence: data, picker chip and sheen entry built 20 Dec (`glitter/model.ts` `holo`, `isHoloInk`, `controls.test.tsx`). The shader part is NOT built: `glitter/render/shaders.ts` is unchanged and the ink draws as pale silver. Could not be compiled or looked at in this pass, so no GLSL was risked.

**GLU-149 · Hot glue melts together across layers and reflects the room** — *Partly met* (owner: this session) · user

- Hot glue on separate glue layers melts into one mass too (not only inside one layer), and the hot glue reacts to the environment light and skybox so it looks integrated into the scene.
- Source: 20 Dec. "and the hot glue isnt merged together when layerd. also, hot glue should also be more reactive to environment light and sky box so it looks more integrated" (owner; docs/BACKLOG.md, Open row, Running: me).
- Check: Two hot-glue strokes on separate glue layers, crossing: one bead with no seam; change the skybox or room and the glue's glints and tint follow it.
- Evidence: Environment reflection exists in code: `app/src/glue/hotGlueShader.ts:24-27, 99` (u_envOn, envSample, roomL), seen: no. Cross-layer merge: not checked here, no evidence yet (the backlog says the merge works only inside one layer). Row added in the 21 Dec ledger audit (docs/REQUIREMENTS_AUDIT_21DEC.md).

**GLU-155 · Glue flows like real glue** — *Partly met* (owner: exp/glue-bead, exp/glue-film, exp/glue-thread, exp/glue-stick, exp/glue-wet) · user

- The flow of hot glue is simulated, with help from research on 3D printers. The gun is held by a hand, so it is unsteady, and the trigger controls the flow. Glue stick and other glues are simulated too.
- Deduced: several approaches on one test bench (`app/src/glue/sim/bench.ts`), first alone, then again after comparing notes; the flow follows the trigger with a delay; skill works through the hand and the trigger; same card, same result; quick enough to use while drawing.
- Source: 22 Dec, U085.
- Check: each approach beside real photos of glue and beside today's glue, at the same size.
- Evidence so far: none.
- 25 Dec (status In progress to Partly met, checked in code and git, tests not run): the hot glue gun and flow are in the program (`app/src/glue/hotSim/`, `hotSim/__tests__/hotSim.test.ts`). Missing: the glue stick and white glue studies (`exp/glue-stick`, `exp/glue-wet`) are not merged.
- 26 Dec: how dried white glue and a stick's swipe look is mended without the studies' code (GLU-176 to 3). The studies' flow itself is still not in the program: the wet study is too slow to run while one draws.

**GLU-156 · Blown glitter moves like glitter in a real breath** — *Partly met* (owner: exp/glitter-blow) · user

- Glitter sticks differently to different surfaces, a breath is turbulent, and the wind moves across the card.
- Deduced: flakes hold by glue, paper roughness, static and flake size; the wind slows near the sheet, goes round and over what stands up, and comes in gusts; held glitter on glue stays (GLU-077 and the rows after it still hold).
- Source: 22 Dec, U086.
- Check: films beside today's blow; what is left on each surface against published measurements.
- Evidence so far: none.
- 25 Dec (status In progress to Partly met, checked in code and git, tests not run): the breath, wind and sticking run is in the program (`app/src/glitter/sim2/`, `glitter/__tests__/blowLive.test.ts`). Missing: the material differences listed under GLU-138.

**GLU-150 · Hot glue is pressed and stretched over steps** — *Met* (owner: team/glue) · user

- Where hot glue goes up onto something taller it is squished (nearer the gun); going down it is slightly stretched; a piece laid on glue squishes it.
- Source: 22 Dec. "can you do somehting about the transition from when going on top of the card. When glue goes to something taller, it should get a bit squished since teh glue moves closer to the glue gun and should be slightly streched when moving to a lower level as it's moving away from the  glue gun"; "Melting together is better, but the glue is still too even. the top ridge is in too straight of  a line. and where the glue is under the red felt pad, it should have gotten squished when the red felt was placed on top" (owner; docs/BACKLOG.md).
- Check: A bead drawn across a step and under a piece: wider and flatter on the high side, thinner going down, squished under the piece.
- Evidence: Running on team/glue; see GLU-142 and GLU-149.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): `app/src/glue/hotPress.ts`; `glue/__tests__/hotPress.test.ts` "going up a step squishes the bead lower and wider, going down stretches it thinner and narrower".

**GLU-151 · Glue has light without an outline** — *Partly met* (owner: team/glue) · user

- Different glues are rendered from how droplets really bend light; clear glue shows no even outline on any card colour.
- Source: 22 Dec. "can you start a different agent that looks into, water and oil droplets. Ideally glue. to try to figure out how to better render glues of different types. Use a fable agent for this" (owner; docs/BACKLOG.md).
- Check: Clear glue on light, dark and coloured card shows no even outline; dried white glue has a raised rim and darkens the card.
- Evidence: Research on team/droplets (docs/DROPLETS.md); being wired on team/glue.
- 25 Dec (status In progress to Partly met, checked in code and git, tests not run): the new glue light is merged. Missing: nothing in the repo shows that clear glue has no even outline on every card colour.

**GLU-152 · Tape keeps one width, folds on itself and pinches in the middle** — *Met* (owner: team/peel) · user

- Tape has the same width along its length; now and then the end folds onto itself, sticky to sticky, showing some of the back; sometimes it sticks to itself in the middle, making a small ridge that changes its direction (more at Daycare than Kindergarten). Not on every piece.
- Source: 22 Dec. "the 'masking daycare' tape doesn't look correct. It becomes wider and narrower in places as if streched, but the tape comes on a roll with equal width the entire way. It's more common for the tape to have folds and that the tape at the end is folded in on itself causing it to not stick and some of the back side (sticky side) of the tape to be visible, since it isn't wrapped straight. (this shouldn't be done for all the tapes though as we don't want to over do it)"; "this all looks good. I want to add to it though. The tape should mainly fold in on itself so the glue parts stick together. I also want it sometime to glue together a bit in the middle causing a mini ridge that also changes the direction of the tape. Day care would get a larger change while kindergarten would have smaller cchange in direction" (owner; docs/BACKLOG.md).
- Check: Daycare and Kindergarten tape strips side by side.
- Evidence: Width and folds done on team/peel; the pinch is running. See GLU-118 and GLU-135.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): `app/src/glue/tapeLook.ts` (folded end); the pinch: `glue/__tests__/tapePose.test.ts`.

**GLU-153 · Sticker contact follows paper roughness and skill** — *Partly met* (owner: team/glitter) · user

- A see-through sticker is clearer where the paper under it stands up and touches it, shows a clear ridge going over scraps, and is pressed down better the higher the skill.
- Source: 22 Dec. "the see though sticker is a bit wrong. It's too evenly see though. it should be effected by the roughness of the paper under. where the paper sticks up, it contacts the sticker better making the see though part more see though"; "since stickers are thin, there should be more of a pronounced ridge in the transition when going over to the paper scraps. Transparancy should also change with skill level as a more skilled person will try to massage in the tape more getting it all to stick down while kindergarten will have areas that aren't even stickign to the paper below it" (owner; docs/BACKLOG.md).
- Check: A clear sticker over rough paper and a scrap at Kindergarten and Master.
- Evidence: First part built on team/glitter and seen by the owner; ridge and skill running. See GLU-128.
- 25 Dec (status In progress to Partly met, checked in code and git, tests not run): roughness, grain and skill are read by `app/src/sticker/filmContact.ts`. Missing: no test of the ridge or of the skill steps was found, and no look is recorded.

**GLU-154 · Tape holds what it covers, and lets go when you lift it** — *Met* (owner: team/gui-answers) · user

- A strip holds every cut piece it really covers (cut outlines, topmost paper; a tiny graze does not count) from when it is laid until it is lifted, moved or deleted. A piece held to the card does not slide, in all three answers to "Moving a stuck piece", also on a new card: a small tug, a plain note and one click on "Lift the tape". Pieces taped only to each other move together, and a group does not come apart. Lifting leaves the mark of peeled tape on the bare card (by skill and paper; none when moving leaves no mark, none at God-like). Tape on cards made earlier holds too.
- Source: 22 Dec. "Yes, tape holds and lets go when you lift it" (owner). This replaces the button that fixed the pieces a strip crossed.
- Check: Tape a photo, drag it, lift the tape, drag it again; the same with arrow keys, Arrange, a group and an inside page.
- Evidence: `app/src/model/tapeHold.ts`, `app/src/state/tapeRule.ts`; tests `state/__tests__/tapeHold.test.ts`, `ui/menus/__tests__/tugNote.test.ts`, `project/__tests__/tapeLaidFile.test.ts`; seen in a browser in Standard, 3D paper and Ray traced. Lift marks are painted on the card only: a strip that lay on a photo leaves nothing on the photo.

**GLU-157 · The blow is seen: glitter lifts, slides, tumbles and leaves the card** — *Met* (owner: exp/glitter-blow) · user

- When you blow, the loose glitter is seen to go: a breath that swells, gusts and dies, heaps leaving first and in tongues, flakes that slide and hop before they lift, glint as they turn and throw a shadow that parts from them as they rise; some land further on, some pile against edges, the last drift down. It answers the press at once (a few flakes near the mouth stir within 0.02 s, the run's own flakes follow within about 0.1 s when the blow was got ready, which it is whenever the Blow step is open), never freezes the page, can be cut short by any other change, is not played when less motion is asked for, and never changes the result: the card gets the blow in one undo step, and what is shown is the very run that makes that result. A child blows in puffs with spit and a wandering aim and leaves about 40 % for a second blow; a weekend crafter's Normal leaves 5 to 8 % on a real card; a God-like crafter blows in one calm, even stream and leaves next to nothing on paper. Seen at an angle the card changes in one go.
- Source: 22 Dec. "A nice bonus to simulating the blowing would be for it to animate blowing as well" (owner). Before that: "I want another agent to try to simulate blowing glitter blowing. It should try to simulate glitters differences in stickiness to different surfaces and how turbulent blowing is and how the wind moves across the card".
- Check: Pour glitter over a card with letters, foil and a line of wet glue; blow at Normal and at Hard; watch it, undo once, blow again and change something while it flies. `node tests/glitter/blow-film.mjs` films it and measures it.
- Evidence: On `exp/glitter-blow` with `team/integrate` 46c75bd5 merged in, made ready to merge 23 Dec; the owner has not seen the films yet. The first, rule-based blow (`sim/blow.ts`, `turbulence.ts`, `seams.ts`) is removed: GLU rows that name those files or `turbulence.test.ts` as evidence are now carried by `sim2` and by `sim.test.ts`, `patchy.test.ts`, `blowDirection.test.ts`, `materialStick.test.ts`. Measured 23 Dec (`docs/research/GLITTER_BLOW.md` section 10): Normal leaves 6.4 % on the test card and 7 to 10 % on the demo card in the browser, Daycare 37 to 42 % (29 and 51 % in the browser), God-like 3 % (on foil and tape; 1 % on plain paper); stir 2 to 14 ms after the press, first flake of the run 55 to 150 ms when ready, 370 ms when not; two glitter layers and the tilted view tried in the browser. `app/src/glitter/sim2/` (the run: `liveRun.ts`, `blow2.ts`, `breath.ts`), `app/src/glitter/blow.worker.ts`, `blowLive.ts`, `fx/blowShow.ts`, `deposit/live.ts`, `ui/BlowFx.tsx`; tests `glitter/__tests__/blowLive.test.ts`, `glitter/sim2/__tests__/sim2.test.ts`; notes `docs/research/GLITTER_BLOW.md` section 9. Round 4, 23 Dec (section 11 of the notes; `team/integrate` 713c9770 merged in): bare wet glue now catches what is blown low over it (a 4 mm strip takes more than 5000 flakes and is more than half covered after one Normal blow; letters written in bare glue read after one blow; dried glue catches nothing; tests in `sim.test.ts`), Hard tears 8 to 20 % of the glued glitter by card in small spots (11 to 14 % was asked), Normal leaves 9 to 10 % on the demo card in the browser, and one glue smear is one undo step however slow the hand (`ui/viewport/Viewport.tsx`). Open: on a busy computer the run falls behind the clock and the show slows down with it; tilted views are not animated; a blow straight from the other side clears only half of what an edge caught; the share Hard tears off differs by card.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): merged; `app/src/glitter/blowLive.ts`, `ui/BlowFx.tsx`, `glitter/__tests__/blowLive.test.ts`. The limits named above (tilted views not animated, slow computer) stand. No verdict of the owner on the films is recorded here.

**GLU-158 · Hot glue is laid by a hand with a gun: one shape in every live view** — *Met* (owner: team/hot-glue) · user

A drawn hot-glue stroke is laid as the glue gun study lays it (`app/src/glue/hotSim/`, solver in `app/src/glue/sim/joint/`): a start lump, a bead, a tail, the warm glue settled. The Standard, 3D and Ray traced views read the same map (`glue/strokes.ts buildHotLayerMap`), so they show the same shape. The stroke is worked out in a worker when the pointer lifts; until it has come, today's simple glue is shown, and a project with many strokes opens with what is ready and fills in the rest. A file that is written waits for the shapes.
- Source: 23 Dec. "Can you set a few fable agents to work on simulating the hot glue flow? ... Remember the glue gun is held by hand so is unstable and the holder uses the trigger to control out flow." "You can make the glue simulation really good even if it's slow, then use that as a basis for making a quicker version" (owner).
- Check: `npx vitest run src/glue/hotSim`; harness `harness.html?scene=hot-glue-new` against `&hot=today`.
- Round C, 23 Dec: the outline is read between the 0.25 mm cells and smoothed (no scallops); two beads that cross melt into one, higher at the crossing and without a crease; the glue is laid along the path today's hand walks.
- Not there: glue with a piece pressed into it or lying under it keeps today's shape, and that is the most common use on a card: what it needs is written down in `docs/research/GLUE_SIM_JOINT.md` ("Pressed pieces and glue over cut-outs"); glue squeezed out from under a piece keeps today's; the map holds 2.4 mm at most, so a lump of 3 mm is bent over at the top in the live views; the pointer's speed is not stored with a stroke and is not used.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): merged; `app/src/glue/hotSim/`, `__tests__/hotSim.test.ts`, `settle.test.ts`. The gaps under "Not there" stand where GLU-162, GLU-166 to GLU-168 have not closed them; how well the two shapes agree is GLU-164.

**GLU-159 · Skill decides how evenly the hot glue is laid** — *Met* (owner: team/hot-glue) · user

The skill level moves the hand (it strays, slows, squeezes again) and so the bead's width and height along the stroke; God-like lays an even bead, Daycare lumps and thin stretches. Same path, width and skill as today, nothing new to set. The hand wanders in position as far as today's does at each level (the glue is laid along today's walked path). God-like is without a mistake: a line has the same width from start to end and round ends of the same size (written down, not solved: `hotSim/stroke.ts idealBead`).
- Source: the owner's words as passed on: "skill should decide how evenly glue is deposited".
- Check: `hotSim.test.ts` "lays the glue more evenly the better the hand": the spread of the width along a line is smallest at God-like and largest at Daycare.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): `app/src/glue/hotSim/__tests__/hotSim.test.ts` "lays the glue more evenly the better the hand".

**GLU-160 · A photo lays the hot glue with the slow solver, shows how far it is, can be stopped, and keeps it** — *Met* (owner: team/hot-glue) · user

Before a photo is traced, every hot-glue stroke of the card is laid by the slow solver at 0.25 mm cells, one stroke per worker, on at most cores minus two and never more than four workers; the progress line says "Laying the glue, 12 of 30"; leaving the photo or changing the card stops it within a second and what is not laid keeps its quick shape; a laid stroke is kept by its path, width, skill, seed and a version number, so the next photo of the same card starts at once (kept for the session, not in the file).
- Source: owner, as passed on: more than ten minutes for a photo is fine, realism comes first.
- Check: `hotSim.test.ts` "lays a card slowly for the photo ..." (without workers) and `photoHeights.test.ts`; harness `harness.html?scene=hot-glue-photo&skill=0.5` (a traced photo, with the lines told while laying) and `scene=hot-glue-lay` (30 strokes in the browser's workers: 46 to 70 s of clock time on a busy 12-core machine, the page never held up for more than 10 ms; not yet timed with the machine to itself).
- Not there: a folded card's photo and the small pictures of the angles use the quick shapes; the photo has the study's true heights and, from Round C, the thin skirt in its mesh (glue from 0.01 mm on); bubbles and all threads are carried on the glue mesh (`GlueMesh.strands`, `bubbles`) for the photo's glue material to draw; laid strokes are kept for the session only; the key of a laid stroke is ready for what lies under it (`StrokeJob.ground`), but nothing sets it yet.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): `app/src/glue/hotSim/cache.ts` `laySlow` (progress line, stop signal), `__tests__/photoHeights.test.ts`. The gaps under "Not there" stand.

**GLU-161 · Threads and droplets of hot glue stay** — *Partly met* (owner: team/hot-glue) · user

The threads and droplets the owner approved are today's and are kept in every view: the new shape replaces the bead only, and what today's glue has beside the bead (droplets, the blobs of threads) stays and joins it. A thread hangs on the glue: it starts at the outline of the new bead (moved there as it is when the new bead ends elsewhere), and in a photo it leaves at the height of the glue and lies down on the card. A dot or the end of a line may keep a pulled tip that has fallen over: more often the less skill, never at God-like.
- Source: owner on threads and droplets: "this looks amazing"; long strings GLU-123, GLU-140.
- Check: `hotSim/__tests__/threads.test.ts`: every thread begins within 0.3 mm of the outline of the glue, all five levels, 20 seeds each, as many threads and as long as today's; tips counted over 40 dots per level.
- Round D, 23 Dec: the tip is the glue itself drawn out to a point over its rim (a teardrop, as today's glue has it), not a ridge on top; a thread starts on glue that is at least 0.2 mm thick.
- Not there: in a photo with the clear glue the long threads are nearly invisible (seen in the Standard view, hardly in the photo): open with the photo's glue material; the study's thin threads between dots are in the photo's list only, not in the live views; a tip that stands up (a spike) is not possible in a height map.
- 25 Dec (status In progress to Partly met, checked in code and git, tests not run): `app/src/glue/hotSim/__tests__/threads.test.ts`; long threads in photos 25 Dec (GLU-168). Missing: the thin threads between dots in the live views.

**GLU-163 · Loose glitter sticks to the glue as it is drawn, at every skill level** — *Met* (owner: this session) · deduced

- The glitter simulation is told the glue as the glue pass draws it (the hand's walk, dabs, blobs and lobes move and widen it), not the bare stroke, so what sticks lies on the drawn glue and covers it across its whole width.
- Source: 23 Dec, found in the GLU-136 close-ups: the drawn white glue was about twice as wide as the glue the simulation saw, and lay elsewhere.
- Check: at five skill levels, for a line, a ring and a dab, at least 95 % of the stuck glitter lies on drawn glue; across a drawn line the outer fifth on each side holds at least half of what the middle holds.
- Evidence: Built 23 Dec. `glitter/sceneInput.ts` builds each stroke's `buildStrokeMap` with the glue pass's seed, mess, skill and wetness and hands the simulation its surface at the 0.25 mm field cells; `glitter/sim/field.ts` takes it in place of the stroke discs. Test `glitter/__tests__/onGlue.test.ts` (failed first: 0.51 on drawn glue for a line at Daycare). Close-ups before and after at three levels: `docs/research/glitter-on-glue/`. Known limit: a cell holds glue when the drawing covers half of it or more, so threads and mist thinner than half a 0.25 mm cell hold no glitter. The first pour after the glue changes spends about 130 ms building the maps (about 11 ms after that, cached per stroke).

**GLU-162 · A piece pressed onto hot glue squeezes it out at the rim and lies on it** — *Partly met* (owner: team/hot-glue) · user

A piece of card laid on hot glue presses it thin and wide; glue comes out at the rim where the bead was close to the edge and not where it was far; the piece lies a little higher and tilted where the glue is thick; with too much glue it comes up over the edge. The volume of the glue is kept.
- Source: owner, 22 Dec ("where the glue is under the red felt pad, it should have gotten squished when the red felt was placed on top"); coordinator's order of 23 Dec.
- Check: `hotSim/__tests__/press.test.ts` (dot, line under the edge, line far from it, too much glue; volume kept to 0.1 %; same input, same bytes); harness `harness.html?scene=hot-glue-press&hot=new` against `&hot=today`.
- Not there: photo only (the views show today's pressed glue); glue on top of the piece is counted, not drawn; (since 23 Dec evening the piece rests at the plate's own height and tilt); no quick version; not yet joined with glue across cut-outs.
- 25 Dec (status In progress to Partly met, checked in code and git, tests not run): `app/src/glue/hotSim/press.ts`, `__tests__/press.test.ts`; in every view since GLU-167. Missing: near an edge or across pieces at different heights the press keeps the older bead (GLU-168).

**GLU-168 · Hot glue drawn over cut-outs of different height is one bead** — *Met*, for the owner to judge (owner: team/next-glue-edge) · user

A bead that runs over the edge of a cut-out, up onto it, across pieces of different height and down again is one body with one smooth surface: thinner on the edge, thicker in the corner under it, on the paper all along. At a step about as high as the bead (a piece on foam pads) it leaves the edge, hangs with air under it, and lands further out, thicker there. The less skill, the bigger the lump before an edge and at the landing; God-like has neither. Standard, saved picture, 3D paper and photos show the same glue. Moving or removing a piece gives the new shape. Glue that stays on one level, wholly on one piece (flat or on foam) or beside it, is the bead of a bare card, and a piece laid on it presses it as on a bare card.
- Source: owner, 23 Dec: "Can you add to the hot glue simulations crossing over cut outs at different heights?"; 25 Dec: "And the tasks on hold can be worked on now". (The backlog calls this GLU-162, a number the row above also has.)
- How: `glue/hotSim/over.ts` lays the strokes' own shapes (GLU-157 to 160, their look is approved) over the steps under them; the quick ones at once in the live worker, the slow ones as one more job after the strokes' own (GLU-166). While a piece is dragged the last shape stays until the new one comes. The Standard view draws such glue with a program of its own (`HG_OVER`), all other glue with the one it had.
- Old cards: only glue laid from now on (`GlueLayer.laid.over`); a saved card's glue keeps the drawing it had, also when a stroke is added to that smear.
- Check: `hotSim/__tests__/settle.test.ts` (quick, then slow; a dragged piece keeps the settled bead), `hotSim/__tests__/over.test.ts` (volume kept to 0.01 %; surface bend at a 0.3 mm edge under 0.05 mm per cell where the step itself is 0.3; air under it at a raised edge and none 6 mm out; lump by skill; wholly on one piece: the same bytes as on a bare card; no mark: the older drawing), `raytrace/__tests__/glueThreads.test.ts` (the long threads in a photo: marked and unmarked, on a piece and on the bare card, over an edge), `project/__tests__/glueLaidFile.test.ts`; harness `harness.html?scene=hot-glue-cross` (also `&flat=1`, `&on=1`) against `&over=0`.
- Not there: while the mouse still draws, the older bead is shown (as on bare card); the new one comes within a second of letting go.
- Long threads in photos (new glue only, on bare card too): each grows out of the glue thick and clear, is drawn out to a fine, paler end, has the light line of a glass rod, and hangs down from the edge of a piece (`three/scene3d/glueMesh.ts hairLines`, `raytrace/matter/clear.ts`). By eye, beside frames of real threads on cardboard (`references/06b-hot-glue`). Glue saved without the mark keeps its threads.
- 25 Dec (status In progress to Partly met, checked in code and git, tests not run): merged; `app/src/glue/hotSim/over.ts`, `__tests__/over.test.ts`. Missing: glue with a piece on top of it that crosses an edge or lies near one (`hotSim/press.ts` knows level paper only).
- 26 Dec, a piece laid ON such glue (only new glue, `laid.bridge`; glue saved before keeps the older bead there): `glue/hotSim/pressOver.ts`. The piece lies on the highest places under it and comes down over lower ones as far as a piece does in this program anyway (`over.ts groundOf`); how close it comes is the squeeze film of `press.ts` on the glue that stands higher than that (a fixed gap while the quick shape is shown); what is higher than the piece goes the shortest way out and lies as a roll with a skin of its own on the bead, which beside the piece stays as it was (nothing changes more than 4 mm from the piece). A better hand lays less there: God-like shows next to nothing. Glue under no piece is kept to 0.01 % (counted: under the pieces, beside them, in the rolls, not laid). Moving or removing the piece gives the old bead back byte for byte. Standard, 3D paper, Ray traced and photos show the same.
- Check: `hotSim/__tests__/pressOver.test.ts`, `project/__tests__/glueLaidFile.test.ts`; harness `scene=hot-glue-cross&lay=edge,two,foam,bridge,heart,pads,twice,brim` against `&bridge=0`.
- Not there: the plate does not tip about the edge it rests on beyond what the level press gives; the air under a bridging piece is not drawn as anything but its shadow; a roll comes out at the sides of a wide piece as a rounded lobe with a fairly even outline; how far a foam-pad piece laid on glue is squeezed counts its pads as holding it up, while a foam-pad piece on glue on a level card still presses as if glued flat (as before); a piece held up only by a thick piece far from the glue is pressed as on level card; not compared with real photos of this case.

**GLU-167 · Glue squeezed out from under a piece shows in every view** — *Met* (owner: team/hot-glue) · deduced

- The quick glue is there at once; when the slow shapes of the strokes are done, the pieces are pressed onto them in the background and the squeezed-out glue takes its place. Moving a piece presses again, without laying the strokes again. An exported picture waits for it.
- Source: the owner, 23 Dec, on quick glue first and the slow one after; GLU-164.
- Evidence: `app/src/glue/hotSim/cache.ts`, `__tests__/settle.test.ts`. Known: a thin groove between the squeezed glue and the bead beside it.

**GLU-165 · Where hot glue meets the card and the cut side of a piece, it looks like glue** — *Partly met* (owner: team/next-glue-paper) · user

Squeezed-out glue is a rounded roll with a steep front that meets the card at 30 to 60 degrees, uneven along the edge; it touches the cut side of the piece and climbs it a little; a roll higher than the paper leans on the side and stands over its upper edge; with too much glue it bulges over that edge as one body. How the glue meets paper depends on the paper (thickness, roughness, how much it soaks up, how fast it cools the glue).
- Source: owner, 23 Dec: "The transition from glue to green paper and glue to cutout looks wrong"; "Try to find more samples of hot glue on paper as well since materials matter".
- Check: `hotSim/__tests__/press.test.ts` "what comes out is a round roll ...": front 38.7 to 50.0 degrees, sharpest bend in the profile 0.044 mm per cell squared for a roll 1.01 mm high, volume kept; harness `scene=hot-glue-press`.
- How: `hotSim/free.ts`: `contactTan(x, y, seed, paper)` is the one rule for the angle (takes a `GluedPaper`), `settleFree` gives free glue the shape of a liquid at constant volume and wets the cut side.
- 23 Dec, later: the paper's upper edge is a lower bound, no cap (a capped roll was a flat lobe); the photo's heights across the roll are the solver's (`photoCut.test.ts`); a hand lays less under a piece by skill (`rollSection`: Weekend crafter a roll of 0.6 mm2, Daycare no limit), what is not laid is told as `spared`; the roll right beside a piece does not lift that piece but carries what is laid across it further out.
- 23 Dec, evening: (1) the pale bands beside a piece on hot glue were the piece's own glue (its glue-stick smears, `look.glue.mess`), found by switching off with one paper seed; a piece that lies on hot glue now has none of its own glue (`build.ts liesOnHot`). (2) The wall: the piece stood 0.15 mm above its glue because the mesh rounds the roll off into the place under its edge and the paper rested on that; it now rests where the press left its underside (`PressedGroup.under.gap`, `GlueMesh.rest`), the glue climbs at least half the side of paper that soaks (`free.ts`), and the photo keeps down only glue that is quite under the paper (`onGlue.ts pressed(..., true_)`), so the roll stands against the side. Measured in the final meshes at ten places along a wall (harness `&wall=x,y0,y1`). (3) Within 8 mm of hot glue a piece has no loose-edge lift and none of its own waves, further out (to 40 mm) a third (`build.ts hotNear`, `SheetSpec.free`; `scene3d/__tests__/hotNear.test.ts`). (4) A later piece that lies partly on a pressed piece is not pressed into the glue: the roll stays and carries it (`press.test.ts` "a third piece ..."; harness `&third=1`).
- Not there: glue that stands over the paper's upper edge is drawn only as far as 0.25 mm in from the edge; a piece glued with its own hot glue (glue type of the piece) does not hold the pieces above it flat; the test for "a cell of hot glue inside the outline" is in 2 mm cells.
- Not there: glue over the upper edge of the piece is not made (nothing is drawn on the piece); 2 of 55 places at the ends of a roll where the glue is lower than the paper's underside; the glue ends at the cells of the piece's mask (0.25 mm), not at its drawn outline; the piece is laid by the scene on the glue's top like on any glue, not at the press's own height and tilt, and stiff card hangs over the card beside the glue (today's glue does the same); the paper values are plain card for every paper so far (nothing hands in the real paper yet); not compared with real photos by me yet.
- 25 Dec: in the code as described (`glue/hotSim/`; `press.test.ts` and `photoCut.test.ts` pass). No new look at pictures; the gaps above stand.
- 25 Dec (still Partly met): the glue is now told the paper it lies on (`hotSim/meet.ts`, from the paper's roughness and gloss; new glue only, `laid.meet`). On rough paper the outline wanders a few tenths of a millimetre, on glossy paper it runs smooth (every view), and in the photo the foot lies flatter on rough paper and steeper on glossy (`hotSim/__tests__/meet.test.ts`); in the Standard view the thin rim on paper that soaks is darker and warmer and a narrow broken dark line marks the foot. Measured on real photos of set glue on board (numbers only). Not there: the dark rim is not in the photo (ray tracer) or the 3D view; where glue climbs or leaves a cut side nothing changed; pieces pressed on and squeeze-out still use plain card (`free.ts` CARD).
- 26 Dec (still Partly met, for the owner to judge): new glue only, `laid.foot`. (1) The paper's kind reaches every solver: glue squeezed out from under a piece (`press.ts` on, piece), glue over a cut edge (`over.ts` footOf) and free glue stand 24 to 62 degrees by the paper, flatter and more ragged on rough soft paper; along the corner under a cut edge the glue is drawn out by about a quarter of a millimetre where the paper drinks, not on a glossy sheet. (2) The rim, the same in Standard (`hotGlueShader.ts`), 3D paper (`solidLook.ts` rim) and photos (`raytrace/matter/clear.ts` footTone, skinCaught; `glue-hot-foot`): thin and clear, so the paper shows as it is, a broken line of about 0.2 mm, 0.5 to 0.7 as bright as the paper, warm where the fibres soaked, hardly any on glossy paper, and away from the lamp an uneven bright line just inside. Before, Standard had a nearly black outline half a millimetre wide and a photo a flat dark band; glue squeezed out from under a piece had dark patches with a ragged edge in photos. Measured on real photos and video frames of set glue on kraft, chipboard and cardboard (numbers only). Check: `hotSim/__tests__/foot.test.ts`, `project/__tests__/glueLaidFile.test.ts`; harness `scene=hot-glue-cross` against `&foot=0`, `&bg=kraft`, `&pp=glossy-photo`, `&flat=1&on=1`. Shapes of glue without the mark are the same bytes as before. Not there: how thick a paper is and how fast it cools the glue is the same for every paper; real glue throws a soft shadow of 2 to 3 mm, ours only by a low lamp; the colour changes at a cut edge as sharply as before.

**GLU-172 · A thick bead of hot glue throws a soft shadow on the side away from the lamp** — *Partly met* (owner: team/next-glue-shadow) · user

A bead of dried hot glue stands 1 to 4 mm high: on the paper beside it, away from the lamp, lies a soft shadow 2 to 3 mm wide, partly lit again by light that went through the clear glue. It follows the height of the bead (thin glue has almost none) and is no even dark ring.
- Source: owner, 23 Dec: "The transition from glue to green paper and glue to cutout looks wrong" (GLU-165).
- 26 Dec, new glue only (`laid.shade`, with `laid.foot`): in the Standard view the height of the bead is marched toward the lamp (`hotGlueShader.ts` hgCast, never lower than a lamp about 29 degrees up), with a lighter line just beside the glue; glue over pieces falls across piece and card. In photos the thick part of a bead takes more of the lamp's light (`raytrace/matter/clear.ts` HOT_SHADE, `glue-hot-shade`). Measured on green, white card and kraft below a dab, brightness against the same paper without it: Standard 0.74 at the darkest tenth, photos by day and lamp 0.77 to 0.83. Real clear glue on a cardboard tube (one video, numbers only): 0.6 to 0.65, 1.5 to 2 mm wide with a tail to 3 to 5 mm. Saved glue without the mark keeps its look.
- Check: `project/__tests__/glueLaidFile.test.ts`, `glue/hotSim/__tests__/foot.test.ts`; harness `scene=hot-glue-cross` against `&shade=0`, `&bg=cardstock`, `&bg=kraft`, `&as=photo`, `&rig=warm-evening`.
- 3D paper has it too (team/next-stand-crease): only the flank that faces away from the lamp casts it, from a copy raised to 2.6 times the thickness, no further out than a lamp 45 degrees up would throw it (a bead's true shadow ends under its own rim; `three/render/solidLook.ts` GLUE_SHADE; `three/render/__tests__/glueShade.test.ts`). The cause it was missing: the shadow pass drew only what faces away from the light, which for a bead is its underside, and one low share of the light (at most about 0.4) served the paper under the clear bead and beside it alike.
- Not there: in 3D paper a page of a folded card that stands or swings has no such shadow yet (only a card that lies), and it is fainter than in Standard on green;
- Not there: ours is fainter and narrower than the real one, most in photos, where the beads as solved are about 1 mm high.

**GLU-169 · One line of hot glue over several pieces reads as one line, also in a photo from low** — *Partly met* — user
- Source: owner, 25 Dec: "The glue isn't crossing from one piece to another. I want one glue line that crosses from one to another".
- How (new glue only, `laid.meet`; glue with a piece pressed onto it, and saved glue, keep their look): the bead is clear and a little warm, with a light veil only where it is over 1 mm thick, and only the colour seen through it changes from paper to paper. (1) The light that reaches the paper under it goes through the glue's real skin (`raytrace/matter/clear.ts` skinLight); before, the bend of one small triangle was carried on for all of the bead, which made a flat dark band with a ragged edge that began anew at every piece. (2) A cut side in glue is lit as steeply as light comes down in it (skinWall), so it is no hard white line. (3) The skin mirrors sharply, with fine ripples only where the bead runs straight. (4) The foot climbs a cut side as a skin, not from node to node (`glueMesh.ts` FOOT_MM). Standard and 3D paper are clear again; the first try had made all three milky, which looked like frosted plastic.
- Check: harness `scene=hot-glue-cross&one=1&as=low` or `as=table` with `light=own&style=cutglue` (`&meet=0` for how it was, `&cols`, `&bgc`, `&rig=warm-evening`); `three/scene3d/__tests__/glueFoot.test.ts`. Saved glue (`meet=0`) in a photo from low: every pixel looked at the same as before.
- Not there: by a small lamp from the side a straight bead has no line of shine along it, only spots at its ends and at the steps; on dark green the shine is paler than on red and yellow; the dark side is a band, wider than the thin dark line of real blobs; in the Standard view the shine fades on the piece on foam pads.

**GLU-166 · Quick hot glue at once, the slow shape replaces it when it is ready** — *Met* (owner: none) · user

While glue is added the quick shape is shown at once; after half a second of quiet the slow shapes are worked out in the background and replace the quick ones, in every view and not only in photos.
- Source: owner, 23 Dec: "we can use the qick glue simulation for instant feedback while adding glue and the slow one can run in the background and replace the quick one when done".
- Check: Lay a stroke and wait: the views change to the slow shape over about 0.4 s. A new stroke or undo stops the work. Nothing new is saved in the card.
- Evidence: `app/src/glue/hotSim/cache.ts` (settleLayer, QUIET_MS, SETTLE_MS); `glue/hotSim/__tests__/settle.test.ts` 'the slow shape in the background (GLU-166)' (passes 25 Dec). Pieces pressed on the glue: GLU-167. That the two shapes agree is GLU-164, not met at Daycare.

**GLU-164 · What one sees while working is what the photo shows (hot glue)** — *Partly met* (owner: team/next-glue-paper) · deduced

The quick shape of the views and the slow shape of the photo must agree. Known fault: at Daycare the two outlines share 0.77 of their joint area (Weekend crafter 0.84), the quick one wider; the upright arm of a Daycare cross is a full bead in the views and a thin line in the photo. Target 0.9 at every level.
- Source: coordinator, 23 Dec.
- Check: none kept yet (measured once by hand, see GLUE_SIM_JOINT.md "Known fault").
- 26 Dec (Not met to Partly met): the quick glue now comes down as the slow solver's own thread does, beside and behind a nozzle that is held high and leans (`glue/sim/joint/falls.ts`); before, it was laid straight under the nozzle. Shared area over 95 strokes, before and after: Daycare 0.78 to 0.86 (the worst stroke 0.21 to 0.69), Kindergarten 0.91 to 0.92, Weekend crafter 0.91 to 0.92, Master as good as before (0.910 to 0.915), God-like 1.00; lines at Daycare 0.79 to 0.92. 13 to 31 ms a stroke instead of 8 to 25. Check: `hotSim/__tests__/quickMatch.test.ts` (floors raised at the two low levels), `tests/hotglue/match.mjs`. Not there: Daycare's dots (0.86) and dabs (0.74), where the low nozzle ploughs through the lump; the slow solver on cells twice as wide gets no nearer (0.85) and takes over a second.
- 26 Dec, later (still Partly met): tried again on Daycare's dots and dabs (`tests/hotglue/match.mjs`, held-back strokes apart): no other setting of the quick solver (angle, skin, settling, neighbourhood, shape, bead, cap, taper, thread) is better on both the tuning and the held-back strokes, so the quick shape is as it was. Amounts of glue agree; heights and outlines of single lumps do not.

**DOC-269 · The card’s setting is asked as a question** — *Met* (owner: team/gui-answers) · user

- The status line reads "Moving a stuck piece: leaves no mark, leaves a mark, or not allowed" (these replace the names Dry fit, Stuck down and For keeps wherever they show). Below 1200 px only the chosen answer shows and a click opens the three.
- Source: 22 Dec. "Write the question out" (owner).
- Check: Narrow the window; no word is cut.
- Evidence: `app/src/state/mode.ts`, `app/src/ui/menus/ModeSwitch.tsx`; test `state/__tests__/mode.test.ts`.

### Rows added later

**GLU-170 · Glue and glitter end at burnt holes in every view** - *Met* · stated

- On a card lying on a table, 3D paper and photos cut glue and glitter where the card burnt away and no piece lies under it, as Standard does.
- Test: `three/scene3d/__tests__/rim.test.ts`.

**GLU-171 · A see-through paper keeps its colour in 3D paper** - *Met* · stated

- Tissue paper is the colour one chose, not purple or olive.
- Test: `three/scene3d/__tests__/sheerColour.test.ts`.

**GLU-173 · Glitter glue is a clear gel with flakes in it, wet or dry** - *Partly met* (not yet judged) · deduced

- A squeezed line of glitter glue shows what it lies on between its flakes: on black card about a third of the line is dark. Wet glue is not milky.
- **Flakes suspended in the glue, fewer of them** (owner, 27 Dec 2026: "You made the glitter in the glitter glue patchy. I just wanted the glitter to glue ratio reduced. It's supposed to be glitter suspended in the glue and that should also be reflected in how is rendered"): new glue (`laid.gel: 2`) is one bead of clear glue with a smooth lit top, and in it flakes at three depths, strewn evenly at random: the deeper ones dimmer, tinted and softer, shifting against the upper ones as the view turns, shading each other and the paper. About a third of the line has a flake in sight (one number, `GLITTER_GLUE.few`). One law for all four views (three/render/glitterStrew.ts). Old glue (`gel: 1`, no mark) is drawn as before gel 2, also in Standard, where gel 2 had altered it.
- Evenness: in windows 2.6 mm square along 130 mm the covered share has the spread of pure chance, and no window is below 0.7 or above 1.3 of the mean.
- Measured (before fewer flakes) inside a line on black (brightness 0 to 255): videos of two real lines, tenth / half / nine tenths 44-66 / 106-135 / 214-227, share darker than half its nine tenths 0.38-0.50. Our photo before: dry 128 / 159 / 200, 0.04; wet 150 / 170 / 207, 0.04. After: dry 53 / 104 / 176, 0.36; wet 55 / 108 / 177, 0.34.
- In photos; wet glue also in Standard and 3D paper. Only smears squeezed from now on (`laid.gel`); saved cards keep their look, and so does glitter glue round a piece.
- Weak: on white card a silver line is pale at whole-card size; 3D paper shows the flakes denser and brighter than photos do, and small hatched marks at a few places of the lower outline in a tilted view; Standard has a slightly grainy outline; no light gathered on the far side of the bead. Measured against video frames, not against sharp photos.
- Test: `three/render/__tests__/glitterStrew.test.ts`, `project/__tests__/glueLaidFile.test.ts`, `raytrace/__tests__/fromScene3d.test.ts`.

**GLU-176 · White glue dries to a thin clear film** - *Partly met* (not yet judged) · deduced

- Dried white glue is glassy and flat: no milk in it, the card under it a little deeper in tone, a slightly raised rim that catches the light in a broken thread, a shine that goes with the waves of the card. It is not a pale sticker with a double outline, and not a cloudy white body. God-like leaves an even film with no bubble; lower skill leaves uneven edges and a few bubbles.
- In Standard, 3D paper and photos. Only smears brushed or squeezed from now on (`laid.film`); saved cards are drawn as before (compared pixel for pixel on the same card: Standard, 3D paper and photo).
- Weak: in a photo from above on white the brushed film is still found by its outline, which is harder than a real one's, and in the Very best photo the tooth of the card vanishes under the film; on coloured card in 3D paper it is paler than a real film would be. Measured against no photo of dried glue on card: judged by eye from a few real pictures, none of them on flat card under a known lamp. The glue squeezed out round a glued piece is as before.
- Test: `project/__tests__/glueLaidFile.test.ts`.

**GLU-177 · Brushed white glue lies flat while wet** - *Partly met* (not yet judged) · deduced

- A wide brushed stroke that is still wet is a low flat layer with brush marks, not a fat roll, and leaves no thread like a comet's tail where the brush lifted. A squeezed line stays domed. A few small open bubbles in place of the pimples, many only at Daycare, none at God-like. Where wet glue crosses the edge of a piece it flows over it in a soft rise, a little thinner on top, with no bright bar.
- Only smears from now on (`laid.film`).
- Weak: the few bubbles left are so small that they are hardly seen; in a photo a faint soft band still shows where a stroke bends.

**GLU-178 · A dried swipe of the glue stick is hardly seen** - *Partly met* (not yet judged) · deduced

- A thin matt smear: streaks along the way the stick was drawn, ragged sides with skips, a few small crumbs, almost invisible on white card and a faint greyish veil on coloured card. God-like leaves an even band and no crumb.
- Only swipes from now on (`laid.film`).
- Weak: there is no "still wet" for the stick; at skilled levels the streaks are still more even than a real stick's.

**GLU-179 · Strewn glitter looks like metal from a normal distance, not like a brown stain** - *Partly met* (not yet judged) · deduced

- Small on the screen a full bed hides its paper as it does close up and keeps its bright glints (all cards, saved ones too). Before, glitter on white paper at half size was up to 28 of 255 paler in a colour than the close view (paper showing between the dots).
- Glitter poured on a new layer is made of a lighter metal, gold yellower (`GlitterLayer.metal` 2); saved layers keep their colours, also when more is poured on them. Where the flakes lie and how many there are is unchanged.
- Gold on yellow paper, mean colour at 400 % and at half size (sRGB, 0 to 255): before 152 112 46 and 162 116 46; after 182 139 59 and 183 135 57. One flake in two hundred is above 240 in brightness at 400 %.
- Weak: fewer glints at half size and smaller than in the area average of the close view (210 against 224 at the 99.5th percentile); 3D paper is flatter and tanner than Standard and Ray traced; no real photo of loose gold on yellow or on dark paper to compare with; photos (Take a photo) not checked; flakes in the air during a blow keep the old colours.
- Test: `glitter/__tests__/model.test.ts`, `glitter/__tests__/actions.test.ts`.

**GLU-174 · A picture becomes a sticker** - *Met* · deduced

- Right-click a picture, "Make it a sticker", in both interfaces, or tick "Die-cut sticker" in the full one (the Simple panel of a photo is full: 12 settings). The white rim is one smooth kiss-cut line (2.5 mm by default, was 1.5): thin parts such as whiskers share one rim and near islands are joined. Thin glossy body; the rim lifts a hair. Wet glues do not apply to it.
- Stickers from before (no `sticker.v`) keep their outline, border and look.
- Weak: the 3D paper view draws the gloss as pale patches.
- Test: `build/__tests__/stickerPiece.test.ts`, `project/__tests__/zip.test.ts`.

**GLU-175 · Air under a badly pressed sticker** - *Met* · deduced

- By skill and pressing: none at God-like, rarely one at Master paper artist, one or two low ones of about 1 to 6 mm at the default level, several and sometimes a short crease at Daycare. Seeded, the same in every view. No real photo of such bubbles exists among the references: the look is from general knowledge.
- Weak: up close in Standard a bubble can read as a drop on top.
- Test: `build/__tests__/stickerPiece.test.ts`.

**TAP-001 · In a photo, clear tape is found by its edge, not by a veil** - *Partly* · deduced

- Photos only, so saved cards get it too (same shape, place and colour). The tape takes less blue and darkens the paper less, its milk is under half of what it was, its painted wrinkles lean less, it is less even (so it shines in patches) and it has a thin uneven edge line, also over a picture.
- Weak: the painted wrinkles still read as straight raised rods and the bubbles as round bumps (they are painted in `glue/shaders.ts`); no sharp hard-edged patch of shine as on real tape.
- Test: `raytrace/shape/__tests__/tapeReal.test.ts`; photos of one card before and after, day and lamp.

**TAP-002 · In a photo, masking tape is paler, lets the print under it show and has soft buckles** - *Partly* · deduced

- Weaker crepe, about a fifth of the light goes on to what is under it, its hue is pulled a little towards grey, slow soft buckles. Real tape on newsprint: about as light as the paper, barely warmer, about 30 % of the print's contrast shows (one photo, fairly unsure).
- Weak: the crepe is still the same all over; no raised tent beside the step is added.
- Test: photos of one card before and after.

**TAP-003 · In a photo, duct tape is satin, not flat grey with ruled lines** - *Partly* · deduced

- Its threads wander about 0.3 mm and its shine and tone come and go in broad soft patches; the outline does not move.
- Weak: under the lamp it is still dull and regular compared with a real roll; only one or two real photos to go by.
- Test: `raytrace/shape/__tests__/tapeReal.test.ts`.
**GLU-180 - A wrinkle in clear tape is a thin crease, not a rod** - *Partly met* (owner asks tape that looks real) - deduced

- On tape laid from now on (mark 4): one thin line with a bright and a dark side that dies out at both ends; fewer and narrower folds. How many there are still follows skill.
- Test: `glue/__tests__/tapeSkill.test.ts`. A photo's own tape shape (raytrace/shape/life.ts) is low, crooked and one-sided too, about half as strong to the eye as the old rods.

**GLU-181 - Air under tape is a flat pale patch with a crooked outline** - *Partly met* - deduced

- No dome in Standard, 3D paper or the photo's tape shape; a photo's smallest bubbles lean only at their rim.

**GLU-182 - Tape hangs free beside the edge of a piece under it, a narrow pale strip** - *Not done* - deduced

- Built and taken out again (28 Dec): beside the step the older look shows as much, and on white nothing is seen either way.

**GLU-183 - Some strips of clear tape have one sharp patch of shine that moves with the lamp** - *Not done* - deduced

- Built and taken out again (28 Dec): at normal size in Standard it read as a pale smear.

**GLU-184 - Loose threads at torn duct tape are thin, nearly straight, a few mm, 0 to 3** - *Met* - stated

- Test: `glue/__tests__/tapeSkill.test.ts`.

**GLU-185 - The print of washi tape stays straight; only the light on it varies** - *Met* - stated

- A wavering, blotched print was built and taken out again (28 Dec): a printed stripe is straight.

**GLU-186 - A saved card with older tape looks as it did** - *Met* - stated

- The new look is behind the mark on newly laid tape. Old code against new with mark 3: no pixel of the card differs by more than 1 of 255 (Standard view).
- Test: `glue/__tests__/tapeSkill.test.ts`, `project/__tests__/tapeLaidFile.test.ts`.

**GLU-187 - In a photo a strip of clear tape is whole: milky where it lies loose, no piece of film missing** - *Met* - deduced

- The photo dropped plain film beside milky patches (Daycare, Kindergarten); strips laid before are whole now too.
- Test: `raytrace/shape/__tests__/clearRim.test.ts`.

**GLU-188 - One press puts glitter on the bright spots of a photo** - *Met* - user

- "Glitter on bright spots" on a photo piece and on the picture printed on the card: glitter in the nearest colour on each spot, one glue and one glitter layer above the photo, one undo; pressed again it takes their place. With the made glitter selected: "How many spots", "How much glitter", Remove.
- Spots are small bright things that stand out (lamps, flames, fairy lights, stars, glints, a gold star); a wall, a shirt, a page or a snow field is none; small glints on skin are left alone; holographic glitter is never picked. No ring of glue shows.
- A light that is burnt out to near white keeps its own middle; the glitter takes the colour of the glow round it (at Daycare and Kindergarten snow and that colour in one dab).
- A save and reopen gives the same picture; one undo; the line when there is no spot (checked in the real program).
- The glitter moves, turns, scales, flips, hides, goes behind other pieces and is deleted with the photo (undo brings both back; a photo brought back from the desk comes without it). A photo cut anew or cropped keeps no glitter off itself. A duplicated photo brings glue and glitter of its own (a paste does not yet). Opening a card lays nothing again.
- The flakes are laid in the finding's worker; while it works the button says "Putting glitter on…".
- A record in a file is cleaned on opening: what is unknown is dropped, at most 60 spots, no spot larger than 20 mm.
- Tests: `glitter/__tests__/spots.test.ts`, `backend/tests/alike_test.py`.

**GLU-189 - Lights of one kind are done together, in one colour** - *Partial* - user

- Lights of about one size close together get one glitter colour, and the number slider takes or leaves a kind as a whole. In an evening picture a fainter light like three or more sure ones is taken too. Very dim lights are still missed. Finding things with the AI models added nothing and is not used.
- Test: `glitter/__tests__/spots.test.ts`.

**GLU-190 - How fine the glitter is laid follows the skill** - *Partial* - user

- Daycare: coarse and spilled, lights run together; Kindergarten: a rough dab per light; Weekend crafter: small dabs, a clumsy copy of a star; Master: follows the shape, fine; God-like: ultrafine, denser where the light is brighter. A large soft glow is only dusted at every level. Moving the skill lays it again, in the same undo step. At card size Master and God-like differ little.
- Test: `glitter/__tests__/spots.test.ts`.

**GLU-191 - One click on a thing gives it, and all like it, glitter** - *Partial* - user

- "Glitter what I click" on a photo piece and on the picture printed on the card. A tint shows what a click would take; a click gives that thing and all like it glitter in the clicked one's colour; a click on a glittered one takes it off; "Only this one" takes one; Escape or Done leaves; one undo step per click.
- The glitter covers the thing's own shape, not what lies in front of it: a rough blob with spills at Daycare, to every edge and tip at God-like. The thing's shade shows only faintly through.
- "How many" (after a click that found likes; right = more): every candidate is gathered once, each in its order of likeness; it starts at the sure ones, the far left is the clicked one alone, the far right takes blurred, darker and same-shape-other-colour ones. The tint follows the drag, the glitter is laid on release (nothing is searched again); a thing taken off by hand stays off. The list lives with the photo's work, not in the saved card.
- A click on a missed thing adds it and its likes, in the same colour if nearly the clicked kind's, else its own.
- People, faces, hands, dogs and cats get none, unless the clicked thing is on one.
- A click on the very rim of a small thing means that thing, whichever pixel it lands on (before, one pixel to the side could take the whole tree and leave 1 or 2 baubles). The same click on the same photo gives the same answer; a click a few pixels elsewhere on the same bauble can take a few more or fewer (10 or 11 on the tree, 20 to 26 in the family room).
- At the start, in nine clicks on seven pictures: 81 right, 4 wrong, counted by eye (full tree 9 right 1 wrong, family room 20 right 0 wrong).
- Short still: many are still missed at the start (full tree about 31 of 40, family room about 30 of 50; the slider takes them); three extra clicks (flower pot, star, snowflake) are worse, about 1 wrong in 8; a window takes the house; white and half-hidden balloons are not found; the stop of about 0.4 s at a first click did not show in nine clicks after round 42 (nothing over 50 ms), but that is too few to call it gone. Without a CUDA graphics card only the clicked thing is taken, and the bar says so.
- Kept in the glue's record (`spots.things`, record version 2) beside the bright spots; survives save and reopen; follows the photo; comes with a duplicate.
- Backend: `backend/ai/alike.py`, `POST /api/segment/alike`. Test: `glitter/__tests__/spots.test.ts`, `backend/tests/alike_test.py`.
