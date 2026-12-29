## Cutting (CUT)

Which cutting tools exist and how their edges look, and how skill, scale, rotation, paper grain, holes, margins and copying change a cut. 192 requirements (47 met, 87 partly met, 1 in progress, 30 designed, 21 planned, 6 superseded).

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
- Note: 22 Dec: Hole-Punch Dots no longer use the laser. With the knife (now the font's default) or scissors a dot comes out of a paper punch (CUT-177); laser, fire, tearing and the patterned blades still cut the dots their own way when someone picks them.

**CUT-010 · Cut tool chosen per piece** — *Met* · user

- The user chooses which cut effect (tool) to use for each cut-out.
- Source: U001, 17 Dec.
- Check: Each piece has a tool choice that can be changed, and the edge updates to match.
- Evidence: `app/src/ui/panels/LookSections.tsx:113-120` per-piece tool chips; `app/src/ui/ai/CuttingMat.tsx:978` tool choice on the cutting mat.

**CUT-011 · Adjustable cut skill per piece** — *Met* · user

- The user can adjust the skill level of a cut-out.
- Source: U001, 17 Dec.
- Check: A skill control changes how clumsy or neat the cut edge is.
- Evidence: `app/src/ui/panels/LookSections.tsx:123-135` per-piece Skill slider (ladder names, stops); `app/src/ui/ai/CuttingMat.tsx:982` skill on the cutting mat.
- Note: Later shaped by the skill mixer (U014) and the named ladder (U034, U050). Audit 20 Dec: the old raw-read mismatch is fixed: `app/src/cut/index.ts:84` converts the ladder value once through skillScales (see CUT-045; `model/__tests__/cutSkillReads.test.ts`).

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
- Evidence: margin CV is above 0 at every level below God-like on the ornament (gates.test.ts:494, G10: 0.62 Daycare, 0.57 Kindergarten, 0.28 at 0.375, 0.13 Weekend crafter, 0.039 Master, 0.123 at 0.875); the plan stage has no margin noise and the margin widens where the cut is awkward (plan.ts:1213 awkwardness, snips.ts:722,954 cautious offset toward the waste), so the old shape-blind noise table is no longer the scissors margin. Missing: margins at Master paper artist and God-like are still too even (known gap, calibration pass) and G10 misses at 0.875 and at God-like (CV 0.122 and 0.125 against bands 0.008-0.035 and 0-0.01). That row pools the outside edge (2.5 mm border) with the cut-out hole of the hanger loop (1.0 mm by design); the outside edge alone is 0.017 and 0.002, inside both bands (information row "margin CV, outside edge only"). What the limit should measure waits for the owner; no recorded visual review.
- Note: Checked 18 Dec: The G10 CV at 0.875 and God-like is higher than the band while the owner's gap statement says 'too even'; the value depends on the fixture (a plain ornament gave 0.03 and 0.01 in the owner's margin run), so the two should be reconciled in the calibration pass.

**CUT-015 · Scissors cut the way people do** — *Partly met* (owner: build order: W2 csg, then scissors calibration pass after W6) · deduced

- Scissor cuts follow how real people cut: the piece is roughed out with long straight cuts and then refined, concavities are bridged with chords, V-notches are cut from two directions, and curves are built from snips.
- Source: Deduced from U041 (18 Dec); realistic-cutting brief 'What the developer found' (design notes, not in repo): The cut looked computer-generated because the line was an almost uniform offset of the subject.
- Check: cutdebug harness (tree, ornament, star) at mid skill shows chords across concavities, two-direction notches and snip facets; blind judge does not pick it as generated.
- Evidence: pockets are bridged by bowed chords or entered (plan.ts:1018-1076, PK_CHORD), V notches close the blade and restart at the V bottom (snips.ts:807-813; plan.test.ts:170,223), curves are built from snip facets and regrips (snips.ts:5-18), G8 chords on tight curves 0.554 at 0.875; app/src/harness/cutDebug.ts and app/scripts/cut-contact-sheet.mjs draw every tool at nine levels. Missing: the blind judge still identifies it as generated (75 of 76 tiles right overall, new scissors 34 of 35, cut-only 7 of 8), there is no explicit long-straight roughing-out pass, disc facets are about 5 (want 8-13), notchFollow is 0.37 from Weekend crafter up (want 0.85-1.0) and the God-like chord share is 0 (want 0.5-1.0).
- Note: Checked 18 Dec: Two-direction V cutting is realised as a blade closure and restart at the V bottom, not a separate second approach.
- 26 Dec (pieces made from now on, drawV 4; `cut/handSnips.ts`, tests `handSnips.test.ts`): a scissors edge and its holes are chains of straight snips with a small turn from each to the next, and here and there a stretch of the rough first cut is left standing with a step (Daycare about one snip in nine). From Weekend crafter up that leftover is a thin wedge running out to nothing, at most 0.5 mm high at its one step, about one snip in forty (Master one in a hundred, half as high; God-like none) and not in the middle of a side under 60 mm; a round hole at Weekend crafter is at least 12 short snips (12 to 16 for a hole up to about 25 mm), an uneven circle. A photo cut close keeps close from Weekend crafter up. Not done: no blind judge has seen it, and no roughing pass is drawn as waste.

**CUT-016 · Scissor curves built from straight chords** — *Partly met* (owner: build order: W2 csg (kid-level disc facet count first, lead decision 9.1 item 1), then scissors calibration pass after W6) · deduced

- Scissors cut curves as chains of straight chords with visible restart steps; chord length grows with lower skill and with curve radius (even a fast adult facets a 170 mm disc into 10-25 mm chords).
- Source: Deduced from U041 (18 Dec); `references/01-scissors-cuts/NOTES.md` §1a (audit), §1b, §2 (facet rule): U041: scissors cuts looked computer generated; real scissors facet curves by stroke.
- Check: Kindergarten circles of 30-50 mm show about 5-14 facets with 10-35° joint angles; Master paper artist curves read smooth at card distance.
- Evidence: Scissors facets now come from a turn budget in the executor: snips.ts:817-859 ends a facet when accumulated turning reaches thetaTurn, which runs 38 to 8 degrees by level (snips.ts:188), so chord length is tied to curve radius, and kid snips and restarts exist (snips.ts:12-14). The old scissors.ts:27-28 reference is gone; scissors.ts is now a wrapper. A re-run on HEAD today (CUT_GATES=1, G8 and G10) gives joint turn p90 of 26.4 degrees at Daycare and 26.9 at Kindergarten (bands 25-50 and 20-42, pass), 9.7 at Weekend crafter, and 1.54 at Master (want 2-10, smoother than wanted). Missing: the 40 mm disc (gates.test.ts G10, discR20) gets 5 facets at Daycare (want 8-13), 5.17 at Kindergarten (want 9-17) and 2.67 at ladder .375 (want 13-30), with facet/R 1.51 to 1.77 against 0.36-0.87, so the kid-level chunky-chord count is wrong. Nothing measures chord length against curve radius (only the R20 disc is tested, no 170 mm disc), which is a known calibration item.
- Note: 20 Dec (audit punch list, scissors realism): the facet turn budget summed the traced plan's pixel-jaggy |turn| (785 deg on a 360 deg disc), so kid facets were 2.2x too many and read as a smooth wobbly circle. snips.ts now spends the budget on the turn averaged over +-1 mm (TURN_S; God-like keeps the raw turn), kid bow is smaller, kid facet ends on convex runs are pushed out by .7 of the plan sagitta (so chords straddle the line, not cut into the subject), and the regrip kink has a floor of 1.4 sigma. Re-run (CUT_GATES=1, G10): disc R20 facets 11.7 / 10.3 / 10.0 at Daycare / .125 / Kindergarten (bands pass), facet/R and sagitta/len pass, disc margin passes; still open: facets at .375 (2.2, want 13-30), kinks per 100 mm at all levels (Master 0), tags 0, God-like margin CV. Contact sheets (ornament, star, scissors) looked at: kid levels read as hand-snipped, Master and God-like still look vector-clean.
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
- Note: 19 Dec (U070): the edge's character now includes its fibres and fuzz (rim grain, hairs beyond the cut line, ash flakes for burned); the God-like contact sheet must still tell tools apart by edge. See RND-158 to RND-164 and `docs/EDGE_FIBRES.md`.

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

**CUT-021 · Gross and fine edge bands** — *Partly met* (owner: build order) · deduced

- Edge deviation is split into a gross band set by the hand and tool (wobble, drift, overshoot, missed line) and a fine band set by the paper (fringe, teeth, process-zone jumps, burr, char); the crossover is about one tool stroke, 10-30 mm.
- Source: Deduced from `PAPER_MECHANICS.md` §1.1, §1.5; insights_contact C3, C4 (research notes, not in repo); build order D15: C3, C4 to cut-scale-grain W2 (design notes, not in repo): Needed so U026-U028 (resize rules) can treat hand mistakes and paper texture differently; literature: steering law for the hand, fibre/process-zone sizes for the paper.
- Check: Edge spectrum of a resized piece: band below 3 mm unchanged; band above 10-30 mm follows the size law.
- Evidence: contact design §5.3 gross vs fine bands (alpha 0.6, beta 0.4, crossover 15 mm) (design notes, not in repo); build order D15 C3, C4 -> cut-scale-grain W2 (design notes, not in repo). Audit 20 Dec: `app/src/cut/scale.ts:73-85` CUT_SCALE carries alpha 0.6, beta 0.4 and crossoverMm 15; the gross pool is built from rings of at least pi x 15 mm perimeter (scissors.ts:48, toolRegion.ts:283). Missing: no edge-spectrum test of the two bands under a resize; fine features are not all fixed in mm (CUT-019).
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
- Note: 19 Dec (U070): the new edge hairs (RND-159) are keyed to piece millimetres (every cell size, root and length is fixed in mm; only the stroke width follows the true pixel footprint, so a hair resolves at high zoom and no pattern re-arranges), so they are zoom independent; they replace today's zoom-tied torn haze (`tornFibres`). See `docs/EDGE_FIBRES.md` section 3.1.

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

**CUT-030 · Scissor slits render without aliasing** — *Partly met* · deduced

- Scissor overcut slits at inside corners render cleanly, without dashed white lines from sub-pixel aliasing.
- Source: Deduced from work log 5 §5 (flaw found); work log 5 §7 (leftovers): Visible artefact found by the developer.
- Check: Crop of a scissor-cut star at scale 1: slits are continuous.
- Evidence: `app/src/render/shaders/piece.ts:526-527` slit hairline. Audit 20 Dec: shader-only, no test or recorded browser crop; built, not seen.
- Note: Assigned to capture phase A leftovers. A residual short-slit dot is planned (build order D14 A-11, glue-build W4 stampSlit).

**CUT-031 · Negative margin around the subject** — *Met* · user

- The margin around the subject accepts negative values (cutting inside the subject outline).
- Source: U038, 18 Dec.
- Check: The margin control goes below 0 mm, and the cut then lies inside the subject's outline.
- Evidence: `app/src/model/cutTools.ts:19` MARGIN_MIN_MM = -5; test 'a negative margin cuts inside the outline by that much (laser, pro knife and scissors)' (`cut.test.ts`).

**CUT-032 · Margin range -5 to +12 mm** — *Met* · deduced

- The cut margin ranges from −5 mm to +12 mm, and non-numeric values count as 0.
- Source: Deduced from U038 (18 Dec); work log 8 §3; build-order decision 11: Concrete limits for U038 (negative margins).
- Check: `cut.test.ts` 'a margin deeper than the subject is wide leaves nothing to cut, without errors' (clamp at -5 mm and NaN) and 'a margin above the maximum is clamped to +12 mm (CUT-032)'; slider min −5, max 12.
- Evidence: `app/src/model/cutTools.ts` MARGIN_MIN_MM -5, MARGIN_MAX_MM 12; `app/src/cut/index.ts` cutPiece clamps to both and NaN -> 0 (the +12 clamp added 23 Dec); `app/src/ui/panels/LookSections.tsx` margin slider -5..12.
- Note: Until 23 Dec cutPiece clamped only the minimum; only the sliders stopped at 12.

**CUT-033 · Negative margin works for every tool** — *Met* · deduced

- A negative margin cuts into the subject by that amount for every tool, and a margin deeper than the subject leaves nothing.
- Source: Deduced from work log 8 §3 (the negative-margin tests in `cut.test.ts`): Makes U038 exact (the old code cut only about 0.6 mm in at −2 mm).
- Check: `cut.test.ts` negative-margin tests (area error ≤ 0.015).
- Evidence: test 'every tool cuts smaller as the margin goes below zero, with valid outlines' (`cut.test.ts`); test 'a margin deeper than the subject is wide leaves nothing to cut, without errors' (`cut.test.ts`).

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
- Evidence: test 'a negative margin cuts inside the outline by that much (laser, pro knife and scissors)' (`cut.test.ts`). Missing: Sticker cutting (glitter-and-stickers job) and workspace offcuts carrying subject content (workspace job) per build order D11; the reworked laser (print-adjust) must keep it. Sticker side: `stickerOutline`/`stickerBacking` in `app/src/model/sticker.ts` grow whatever contour they are given, so a negative-margin cut contour can be passed in; the build now calls stickerOutline via applySticker (image, shape and, per letter, text layers; seen: no) but sticker cutting forces marginMm 0 (machine die), and no test covers a negative-margin sticker.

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

**CUT-043 · Hand error fades gradually from Master to none at God-like** — *Met* (owner: lead decision 23 Dec; replaces the 20 Dec "0.058" floor) · user

- God-like is beyond what is physically possible, and the way there is gradual: up to Master paper artist (0.75) hand error is the measured human one; between Master and God-like it fades smoothly to none at God-like (1), and the tool's physical limits shrink to 0.75 of what is possible. There is no fixed floor between Master and God-like (the 20 Dec "never below 0.058 mm RMS" floor is dropped).
- Source: Deduced from U048 (18 Dec); `PAPER_MECHANICS.md` §4.3 item 3, §5.3 item 2, §12 change 5; `app/src/model/skill.ts` beyondHumanScale; work log 7 §5 (hand-precision: hand floor): The best measured human floor is 0.17 mm RMS (Peral-Gutierrez 2004); God-like must be beyond human (U048) while Master paper artist is the best real human.
- Check: beyondHumanScale is 1 at Master and below, strictly between 0 and 1 between Master and God-like, and 0 at God-like; beyondPhysicsScale is 1 at Master and GOD_LIKE_PHYSICS (0.75) at God-like.
- Evidence: `app/src/model/skill.ts` beyondHumanScale (1 - smoothstep(0.75, 1, s)) and beyondPhysicsScale; test 'God-like: no mistakes, and slightly better than the tool physically allows; Master paper artist unchanged' (`model/__tests__/skill.test.ts`); test 'row kinds: God-like follows from Master (mistakes 0, quality perfect, physics x .75, habits kept)' (`cut/__tests__/scale.test.ts`). The Skill slider is continuous (`ui/ai/CuttingMat.tsx`, step 0.01).
- Note: Changed 23 Dec by the lead after the ledger check (docs/research/LEDGER_CHECK.md item 2); no code was changed. CUT-047 keeps the Master scissors figures.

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
- Note: Checked 18 Dec: Near misses: mitred share 0.967 against 0.97, G10 joint turn p90 1.54 deg against 2-10, notchFollow 0.37 against 0.95-1.0 (belongs to CUT-015).
- Note: 19 Dec (U071): the owner confirmed that Master paper artist stays almost perfect (UI-108).

**CUT-048 · Top-skill tools perfect in their own way** — *Partly met* (owner: build order: W2 csg) · deduced

- At the top skills every non-scissor tool is almost perfect in its own way: knife = clean exact corners with at most a hairline overcut; torn = a careful tear hugging the line that keeps its fibrous edge and white core; burned = an even controlled char rim; folded = straight crisp creases with neat regular corners; pinking and deckle = a continuous regular pattern with aligned restarts and an even margin.
- Source: Deduced from U044 (18 Dec); realistic-cutting brief ADDED REQUIREMENT top skill: Concrete per-tool meaning of 'almost perfect for all options'.
- Check: Contact sheet of every tool at Master and God-like on tree, ornament, star, heart with a hole and lettering.
- Evidence: per-tool top-skill behaviour is built: knife exact mitres at God-like (tools.test.ts:99, knife.ts:12), torn keeps its fibrous edge (torn.ts:13-14), burned loses bites and burn-through by God-like (burned.ts:11, tools.test.ts:155), folded gets straight creases and regular dog-ears (folded.ts:21-22, tools.test.ts:169), pinking and deckle get aligned restarts with a phase floor and no chewed teeth (decorative.ts:11,40,154); app/scripts/cut-contact-sheet.mjs draws every tool at nine levels on tree, ornament, star, letters and snowflake. Missing: no recorded Master and God-like contact-sheet review (the sheet's default subjects lack a heart with a hole), and the G14 God-like over Master evenness ratios miss for pinking 0.87, deckle 1.13, folded 0.82 and torn 1.24 (want at most 0.5-0.8).
- Note: Checked 18 Dec: The contact sheet itself is rendered through the cut debug page and needs the dev server.

**CUT-049 · No gross mistakes at top skills** — *Met* (owner: none) · deduced

- At the top skills no tool makes gross mistakes: no bites, accidental slits, hangnails, overcuts, chopped or blunted tips or tails, and corners are crisp.
- Source: Deduced from U044 (18 Dec); U048 (18 Dec); realistic-cutting brief ADDED REQUIREMENT top skill; work log 8 §9: Lists what counts as a gross mistake for the zero-mistakes gate.
- Check: Mistakes per 100 mm = 0 at God-like per tool.
- Evidence: God-like has zero mistakes per tool: tools.test.ts:145 (seven tools on tree and star), snips.test.ts:165 (scissors), G7 tags+bites+accidental 0 and G10 gross excursions 0.000 and overcuts 0 per 100 mm at ladder 1 (re-run at HEAD); Master is nearly mistake-free: G14 gross counts over 6 seeds scissors 1, knife 0, torn 0, burned 1, folded 1, pinking 0, deckle 0 (bands up to 2), tools.test.ts:155 (burned Master bites under 0.2 per 100 mm); corners are crisp mitres (plan.test.ts:223, tools.test.ts:99). Update 22 Dec: a God-like scissors point ends by its width, not by its length: corners down to about 29 degrees run out to the very tip, sharper ones end where the paper is 0.34 mm wide (before, a 40 degree tree tip was cut flat at 0.7 mm); Daycare to Master unchanged (`cut/plan.ts` MITRE_K_FULL, fineTips; plan.test.ts 'God-like points end by their width').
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
- Evidence: app/scripts/cut-contact-sheet.mjs renders one row of the nine ladder levels (0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1) per tool, subject and view through app/src/harness/cutDebug.ts (skills parameter :499-500); the steps follow SHARED_CURVE (scale.ts:269-296: dev RMS 1.45, 1.15, 0.9, 0.45, 0.21, 0.13, 0.076, 0.038, 0.02 mm) and the sheet shows a clumsy Daycare for all eight tools, knife included. Missing: the rule that later roles must not narrow the span is open (csg W2 and edges W4 keep it through their D19 contact-sheet gates), and Weekend crafter, Master and God-like differ only at fine zoom on the sheet.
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
- Evidence: At God-like the burned line is far steadier than at Master paper artist: edge deviation mean 0.04 mm and p95 0.097 mm against 0.104 and 0.329 (G7), edge roughness 0.40x and blotchiness 0.57x of Master (G14, both re-run on HEAD), and no bites, flare-ups or burn-through (burned.ts:8-11; tools.test.ts 'God-like: no mistakes at all' and 'torn and burned: Master within the design gates, God-like near the line'). Missing: the char rim itself is no sharper or more constant than at Master: charMm is a fixed-habit row (burned.ts:51), the shader char width stays noise-driven (paper.ts:460) and u_skill is 1 at both Master and God-like (Renderer.ts:972), so nothing visible changes between them and no rim-width coefficient of variation is measured; the W4 edges shader has to resolve God-like from Master.
- Note: Checked 21 Dec (seen: no): CPU data slice built: `BURN.charWidthCv` / `charIntensityCv` (J rows, x beyondHumanScale, so exactly 0 at God-like) ride on `meta.charWidthCv` / `meta.charIntensityCv`, and `charProfile()` (burned.ts) yields per-mm width and intensity multipliers (variance 0 at God-like, Daycare above Master; `cut/__tests__/charEvenness.test.ts`). Not built: no shader reads these yet (paper.ts is the edges role's), so nothing is visible; the laser has no equivalent; `charWidthMm` is still fixed-habit.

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
- Note: Checked 21 Dec (seen: no): rim-width CV now exists as CPU data, `meta.charWidthCv` per level (0.5 Daycare, 0.45, 0.4, 0.3, 0.2, 0.12 Master, 0 at God-like) with an intensity twin, tested in `charEvenness.test.ts`; the gates (G14) still do not use it and no laser CV is measured.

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
- Evidence: Audit 20 Dec: the old `scissors.ts:53` slit table is gone (scissors.ts is now a wrapper); accidental slits now come from the gross pool (`scissors.ts:52-72`, grossCount 5 / 2.75 / 0.5 / 0.2 / 0.02 per 100 mm, 0 at God-like, `scale.ts:91-95`) and the snip executor (snips.test.ts:253 caps slit length on strokes). Missing: no per-metre slit-rate gate within ±30 % (G14 scissors gross counts are 31 vs 67-103 at Daycare, so the rate is about a third of target), and slits are not counted separately from other gross events.

**CUT-070 · Overcuts only at concave corners** — *Partly met* (owner: build order) · deduced

- Scissor overcuts (slits) are 0.3-2 mm long, appear only at concave corners and are seeded by arc length.
- Source: Deduced from contact design §6.5 Cutting row; contact design §11.3 G18; contact design brief cut-scale-grain; `PAPER_MECHANICS.md` §5.3 item 3; insights_contact C8 (research notes, not in repo): Serves U001/U041 (realistic scissor cuts).
- Check: Gate G18 against 01 preschool cutting photo.
- Evidence: Audit 20 Dec: overcuts come from overcutSpec (`scale.ts:53-57`: probability 0.6 to 0.05, mean 1.6 to 0.35 mm, max 2 mm) applied at concave corners by snips.ts:216; G10 overcut mean 0.366 mm at Master and 0 at God-like (gates.test.ts). The old 6 mm length gap is closed. Missing: no unit test of the 0.3-2 mm range or concave-only placement outside the opt-in gates, and seeding is not arc-length (gate G18 not built).

**CUT-071 · Skill sets the cut detail level** — *Met* · user

- Skill sets a detail level: the finest detail that can be cut out depends on skill (and tool).
- Source: U028, 18 Dec.
- Check: Below a skill-dependent minimum feature size, details are bridged over; higher skill keeps smaller details.
- Evidence: `app/src/cut/region.ts:48-126` per-tool, per-skill closing and hole radii; test 'follows the concave notches of a tree at high skill, bridges them at low skill' (`local.test.ts`); test 'a skilled knife keeps a 0.5 mm counter, a beginner fills it' (`local.test.ts`); test 'keeps the notches of an 8 mm E for every tool at skill >= 0.5' (`local.test.ts`).
- Note: The explicit mm table (CUT-072) is built for scissors, knife and laser; restore-on-enlarge (CUT-073) follows from re-cutting at a new scale bucket.

**CUT-072 · Detail limits per tool and level** — *Partly met* (owner: build order) · deduced

- Each cut tool has a skill-dependent detail limit in mm (tightest radius / narrowest spike / narrowest gap / smallest hole): scissors 12-15 / 10-12 / 8-10 / no holes at Daycare, 5-6 / 3-4 / 3 / ≥12 mm at ladder 0.375, 1.5-3 / 0.8-1 / 1-1.5 / ≥3-5 mm at Master paper artist; knife 3-4 / 4-5 / 1 / ≥4, then 1-1.5 / 1.5-2 / 0.6 / ≥1.5, then 0.3-0.5 / 0.5 / 0.3 / ≥0.6-1 mm; tear 25-30 / 15-20, then 10-15 / 8-10, then 5-8 / 4-6 mm (no holes); every tool reads one table.
- Source: Deduced from U028 (18 Dec); U041 (18 Dec); `PAPER_MECHANICS.md` §1.3, §1.5 item 3; insights_contact C5 (research notes, not in repo); build order D15: C5 to cut-scale-grain W2 (design notes, not in repo); contact design §5.3 detail level; contact design §11.3 G27; work log 7 §5 (hand-precision): U028 asks for 'a detail level for how detailed things can be cut out depending on skill level'; U041 asks scissors to cut holes with enough skill. Values anchored on hand-precision studies (Higashi 2020, Ratcliffe 2011, Faber 2025, Indreica 2023).
- Check: Harness: a test star with spikes, gaps and holes of graded sizes cut at each ladder level; features above the limit are kept, features below are bridged or skipped.
- Evidence: contact design §5.3 minFeatureMm detail table, gate G27 (design notes, not in repo); build order D15 C5 -> cut-scale-grain W2 (design notes, not in repo). Audit 20 Dec: the table is built: `app/src/cut/scale.ts:129-148` minFeatureMm (scissors, knife, torn/burned, pinking/deckle, laser; 0.3 mm hand floor) is read by plan.ts:90, snips.ts:192, holePlan.ts:355 and toolRegion.ts:141,167; test 'scissors minimum features (research midpoints)' (`scale.test.ts:90`). Missing: torn and burned never read their rows, no graded-star harness per level (gate G27), and only the scissors rows are pinned by a test.
- Note: All values [E]. Research index 0.5 (age 7-8) now sits at ladder 0.375. God-like goes beyond via beyondPhysicsScale (×0.75 on physical limits). Do not derive scissors radius from facet length (circular). Real-human limits never go below the 0.3 mm hand floor (laser excepted); at God-like the limits are multiplied by beyondPhysicsScale 0.75 (see the God-like requirement). God-like beats these physical limits slightly (beyondPhysicsScale). The realistic-cutting shared precision curve also covers min detail and hole size; both must read one table. Replaces: `PAPER_MECHANICS.md` §1.3 column mapping to the 10-level ladder (index 0.5 = Elementary school 0.36, 1 = Master paper artist 0.90).

**CUT-073 · Too-small features bridged, restored on enlarge** — *Partly met* (owner: build order) · deduced

- Features smaller than the tool's detail limit are bridged or skipped when a piece is shrunk, and reappear when it is enlarged again.
- Source: Deduced from U028 (18 Dec); `PAPER_MECHANICS.md` §1.2 (tool minimum features); insights_contact C5 (research notes, not in repo): Follows from a fixed detail limit in mm combined with resizing.
- Check: Shrink a piece with a 4 mm gap below the scissors limit at its level: gap bridged; enlarge back: gap restored.
- Evidence: contact design §5.3 detail level and seeded ranks (design notes, not in repo); build order cut-scale-grain W2 (design notes, not in repo). Audit 20 Dec: the detail limits are physical mm (CUT-072) and a piece re-cuts at a new 1/8-octave scale bucket (`build/builder.ts:37-41`), so a shrunk piece bridges and an enlarged one regains the detail by construction; plan.test.ts:124 pins the small-work params. Missing: no shrink-then-enlarge test and no ±13 % hysteresis (CUT-081).

**CUT-074 · Detail rule applies to letters and shapes** — *Designed* (owner: build order) · deduced

- The detail-level rule applies to letters and small shapes as well as photo cut-outs.
- Source: Deduced from U028 (18 Dec); contact design open questions O22; build order: build_plan D13 (contact O22): Serves U028 with one consistent physical model.
- Check: A small cut-out letter at low skill loses notches; enlarging restores them.
- Evidence: contact design open question O22 (design notes, not in repo); build order D13: O22 physical (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- Note: An optional legibility guard (never bridge a letter's counter) can be added if wanted. Legibility guard deferred.

**CUT-075 · Skilled scissors cut interior holes** — *Met* (owner: none) · user

- With enough skill, scissors also cut out interior holes.
- Source: U041, 18 Dec.
- Check: At high skill, a subject with holes (e.g. a ring) gets its holes cut out; the smallest hole cut shrinks as skill rises.
- Evidence: Scissors cut interior holes when the hand would bother: canCutHoles is true (model/cutTools.ts:4), and decideHoles cuts a hole whose inscribed diameter reaches D_auto, which is none below Kindergarten and 20 / 12 / 8 / 6 / 4 / 3.5 / 3 mm at ladder 0.25 / 0.375 / 0.5 / 0.625 / 0.75 / 0.875 / 1 (holePlan.ts:353-356, :436-470; scale.ts:135), traced holes needing 1.3x. Tests: holePlan.test.ts "'auto' cuts the holes the hand would bother with" at every level, cut.test.ts:141-157 'applies the hole rules' (24 mm hole cut at skill 0.8, none at Daycare), holes.test.ts 'pierce: a hole ring inside the outer'; gate G11 on HEAD: 'auto' designed and traced 36/36, 'Cut out' 47/48.
- Note: Checked 18 Dec: Old evidence (canCutHoles false, cut.test.ts scissors auto -> 0 holes) is stale. Replaces CUT-077.

**CUT-076 · Smallest scissor hole follows skill** — *Partly met* (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)) · deduced

- Skilled scissor users cut interior holes; the smallest hole and the quality of the hole edge depend on skill (minimum feature radius about 12-15 mm at research skill 0 down to 1.5-3 mm at research skill 1, smaller still at God-like).
- Source: Deduced from U041 (18 Dec); realistic-cutting brief Holes; hand-precision research report (design notes, not in repo); work log 8 §2, §5: Scissors filled every hole under 12 mm at every skill; research gives the size limits.
- Check: Heart-with-hole and ornament subjects: holes cut at high skill, filled at low skill; sizes per level documented by ladder name.
- Evidence: Hole size follows skill and is tested: the auto-hole diameter is 20 / 12 / 8 / 6 / 4 / 3.5 / 3 mm from Kindergarten to God-like and none at Daycare (holePlan.ts:353-356; SHARED_CURVE scissorsDAutoMm scale.ts:287-295), the minimum radius runs 13.5 mm at research 0 to 2.25 mm at 1 and 1.69 mm at God-like (scale.ts:143), holes keep at least 60 % of their area at Daycare and 85 % from Weekend crafter (holes.test.ts), and G11 area checks pass. Missing: small hole edges are too regular: G11 facet-length variation on holes under 2 Rmin is 0.07-0.2 against at least 0.2 (after widening the hole facet-length spread in snips.ts, 21 of 1696 G11 checks fail, down from 56 on 2.5-4.6 mm holes), the accepted 'perfectly round holes' gap.
- Note: Checked 18 Dec: Sizes are documented per ladder value in scale.ts and the design notes; the ledger note's Auto sizes match the code.

**CUT-078 · Real scissor hole techniques** — *Met* (owner: none) · deduced

- Scissor holes show a real technique: a pierce with the tip inside the hole and a small entry nick or start mark, a child's access slit from the outer edge into the hole at low skill, or fold-and-snip for symmetric holes.
- Source: Deduced from U041 (18 Dec); realistic-cutting brief Holes: Real scissors cannot start inside paper without one of these.
- Check: Hole edges in the cutdebug harness show the entry mark or access slit appropriate to the level.
- Evidence: holes.ts builds the three techniques: pierce (loop from a hole corner with an entry tick and a closure mark, holes.ts:5-8, :367-389), slit (an access slit from the outer edge or an earlier hole) and fold (a mirrored half with a crease, across the whole piece for small children), chosen by level (holePlan.ts:346-349, :473-495: slit 0.9 at Daycare, pierce 0.97 at Master, God-like always a poke). Tests: holes.test.ts 'pierce', 'slit: the access slit runs from the outer ring to the hole', 'fold: a mirrored hole with a crease across the piece'; holePlan.test.ts 'technique shares by level' and 'techniques over 48 holes'; G11 on HEAD: pierce, slit and fold shares 8/8 each and creases for fold holes 72/72; marks show as entryTick, accessSlit and foldCrease events in the cutdebug harness (scissors.ts:422).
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

**CUT-081 · Re-cut threshold of 13 per cent** — *Partly met* (owner: build order) · deduced

- Resizing a piece within ±13 % of the scale its edges were cut at only magnifies the existing cut; crossing the threshold re-cuts it exactly once, never during a drag, and the new scale becomes the reference.
- Source: Deduced from U026 (18 Dec); U027 (18 Dec); contact design §5.3 re-cut threshold (D23); contact design open questions O28; contact design §11.3 G28; work log 7 §3 (build-order decisions resize rule); work log 7 §5 (contact design O28); contact design O28 (design notes, not in repo); `PAPER_MECHANICS.md` §1.5 item 1 (±12-15 %); build order D5 (design notes, not in repo): Serves U027 ('only for changes above a threshold').
- Check: Gate G28: 0 rebuilds within ±13 %, exactly 1 per crossing; a 60-step scale drag gives one re-cut per crossing (`scale.test.ts`).
- Evidence: contact design §5.3 re-cut threshold (D23), O28, gate G28 (design notes, not in repo); build order D5 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
 Update 20 Dec (wired, not seen): rule logic in `app/src/state/recutRules.ts`; WIRED into the UI headlessly: `cloneLayer` (`ui/panels/layerOps.ts`) uses imperfectCopy by default (Duplicate, Paste, Alt-drag copy) and exactCopy for Ctrl+Shift+D / Ctrl+Shift+V (`ui/viewport/shortcuts.ts`); scale edits go through setScaleEdit (Properties Size slider, Width/Height, Straighten) and the scale/stretch drag holds cutScale and re-cuts once at release in the drag undo step (`ui/viewport/recutEdit.ts`, Viewport.tsx); Flip uses mirrorLayer. Tests: `app/src/state/__tests__/recutWiring.test.ts`. NOT seen: nobody has looked at it in the running app. Gaps: no grain field on the layer, so the grain quarter-turn flag of imperfectCopy (CUT-107) is computed but dropped; Shift-click on the Layers panel Duplicate button and a context-menu Exact copy item are not added (LayersPanel.tsx and the pinned flat-card menu tests were off limits); undo label for Paste exact copy / Exact copy is set by renaming the step.
- Note: The 1/8-octave bucketScale stays a rasterisation-resolution matter only. Layer.cutScale stored with the layer. For glued pieces in Dry fit / Stuck down / For keeps: a resize inside the threshold is free (no replace, no peel marks); beyond it, it counts as a replacement (build order D5, build-order decisions 5 and 9).

**CUT-082 · Resizing inside the band is free** — *Partly met* (owner: build order) · deduced

- Resizing a piece within ±13 % of the scale its edges were cut at is free: no re-cut, no replace event and no peel marks; the existing cut is simply magnified.
- Source: Deduced from U026 (18 Dec); U027 (18 Dec); build order: build_plan D5; build-order decision 5, 9; contact design O28: The user asked for re-calculation only above a threshold; the contact design set the band at ±13 %.
- Check: Scale ×1.10 in Stuck down: edges byte-identical, no history replace, no marks (M1 test: scale ×1.10 with cutScale unchanged → free).
- Evidence: build order D5 (design notes, not in repo); build-order decisions 5, 9 (design notes, not in repo). Missing: Not built; replace/peel classification depends on the mark roles.
 Update 20 Dec (wired, not seen): rule logic in `app/src/state/recutRules.ts`; WIRED into the UI headlessly: `cloneLayer` (`ui/panels/layerOps.ts`) uses imperfectCopy by default (Duplicate, Paste, Alt-drag copy) and exactCopy for Ctrl+Shift+D / Ctrl+Shift+V (`ui/viewport/shortcuts.ts`); scale edits go through setScaleEdit (Properties Size slider, Width/Height, Straighten) and the scale/stretch drag holds cutScale and re-cuts once at release in the drag undo step (`ui/viewport/recutEdit.ts`, Viewport.tsx); Flip uses mirrorLayer. Tests: `app/src/state/__tests__/recutWiring.test.ts`. NOT seen: nobody has looked at it in the running app. Gaps: no grain field on the layer, so the grain quarter-turn flag of imperfectCopy (CUT-107) is computed but dropped; Shift-click on the Layers panel Duplicate button and a context-menu Exact copy item are not added (LayersPanel.tsx and the pinned flat-card menu tests were off limits); undo label for Paste exact copy / Exact copy is set by renaming the step.
- Note: Replaces: mark design: any scale change 'replaces'.

**CUT-083 · Crossing the band re-cuts once** — *Planned* (owner: build order) · deduced

- Crossing the ±13 % band re-cuts the edges once; in Stuck down and For keeps that re-cut counts as a replace and leaves peel marks.
- Source: Deduced from U016 (18 Dec); U026 (18 Dec); U027 (18 Dec); build order: build_plan D5: A new cut means a new print and cut, so in glued modes the old piece was peeled off.
- Check: One-shot 1.5× scale in Stuck down: one history entry, one re-cut, one replace event.
- Evidence: build order D5 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

**CUT-084 · Scale-drag re-cut at release** — *Planned* (owner: build order) · deduced

- A scale drag that ends outside the ±13 % band re-cuts once at release, inside the same undo entry as the drag (no extra undo step); a drag that leaves the band and comes back before release re-cuts nothing.
- Source: Deduced from U027 (18 Dec); build order: build_plan D5 path 2; build order: review_changes C4: Avoids re-cutting on every drag step and keeps undo clean.
- Check: 60-step drag crossing +13 % (steps < 1.2 s apart): 1 history entry, 1 builder job after release, 1 replace; drag inside band: none.
- Evidence: build order D5 path 2, gesture-end hook (design notes, not in repo); build order review C4 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

**CUT-085 · Missing cut scale set on first resize** — *Partly met* (owner: build order) · deduced

- A piece with no recorded cut scale gets it set from its pre-edit scale on the first scaling edit, which never causes a re-cut.
- Source: Deduced from build order: build_plan D5: Older/new pieces need a reference scale for the threshold without a spurious re-cut.
- Check: Materialising an absent cutScale at the same value is classified free (M1 test).
- Evidence: build order D5 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
 Update 20 Dec (wired, not seen): rule logic in `app/src/state/recutRules.ts`; WIRED into the UI headlessly: `cloneLayer` (`ui/panels/layerOps.ts`) uses imperfectCopy by default (Duplicate, Paste, Alt-drag copy) and exactCopy for Ctrl+Shift+D / Ctrl+Shift+V (`ui/viewport/shortcuts.ts`); scale edits go through setScaleEdit (Properties Size slider, Width/Height, Straighten) and the scale/stretch drag holds cutScale and re-cuts once at release in the drag undo step (`ui/viewport/recutEdit.ts`, Viewport.tsx); Flip uses mirrorLayer. Tests: `app/src/state/__tests__/recutWiring.test.ts`. NOT seen: nobody has looked at it in the running app. Gaps: no grain field on the layer, so the grain quarter-turn flag of imperfectCopy (CUT-107) is computed but dropped; Shift-click on the Layers panel Duplicate button and a context-menu Exact copy item are not added (LayersPanel.tsx and the pinned flat-card menu tests were off limits); undo label for Paste exact copy / Exact copy is set by renaming the step.

**CUT-086 · Cut scale stored on the layer** — *Partly met* (owner: build order) · deduced

- The scale a piece's edges were cut at is stored on the layer, so undo, redo, saved history, reopening and export reproduce exactly the same edges.
- Source: Deduced from contact design §5.3; contact design §9 D-4: Serves U027 and U015 (history must reproduce the card).
- Check: Determinism check D-4: same layer and cutScale give identical rings after undo/redo/reopen.
- Evidence: contact design §5.3, §9 D-4 (design notes, not in repo); grep: no cutScale field in `app/src`. No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
 Update 20 Dec (wired, not seen): rule logic in `app/src/state/recutRules.ts`; WIRED into the UI headlessly: `cloneLayer` (`ui/panels/layerOps.ts`) uses imperfectCopy by default (Duplicate, Paste, Alt-drag copy) and exactCopy for Ctrl+Shift+D / Ctrl+Shift+V (`ui/viewport/shortcuts.ts`); scale edits go through setScaleEdit (Properties Size slider, Width/Height, Straighten) and the scale/stretch drag holds cutScale and re-cuts once at release in the drag undo step (`ui/viewport/recutEdit.ts`, Viewport.tsx); Flip uses mirrorLayer. Tests: `app/src/state/__tests__/recutWiring.test.ts`. NOT seen: nobody has looked at it in the running app. Gaps: no grain field on the layer, so the grain quarter-turn flag of imperfectCopy (CUT-107) is computed but dropped; Shift-click on the Layers panel Duplicate button and a context-menu Exact copy item are not added (LayersPanel.tsx and the pinned flat-card menu tests were off limits); undo label for Paste exact copy / Exact copy is set by renaming the step.

**CUT-087 · Lowest-skill shape stays consistent on rescale** — *Partly met* (owner: build order) · user

- At the lowest skill, rescaling keeps the piece's overall shape consistent, with no massive changes.
- Source: U027, 18 Dec.
- Check: At the lowest skill, a re-cut after doubling keeps most of the outline (designed gate: at least 70% identity per doubling).
- Evidence: contact design §5.3 arcSeed, seeded ranks, gross band size^alpha (design notes, not in repo). Audit 20 Dec: gross mistakes are rank-nested across a re-cut (`scale.ts:108-113`; test `scale.test.ts:73`, at least 70 % kept) and plan.ts:1054 seeds bows by arcSeed. Missing: no whole-outline identity gate at Daycare after a doubling; snip-level events are still RNG-ordered.
- Note: Today a re-cut at a new scale bucket re-runs the RNG-order generators, so low-skill shapes can change a lot.

**CUT-088 · Most edge features survive a doubling** — *Partly met* (owner: build order) · deduced

- At least 70 % of edge features keep their identity (position along the outline) per doubling or halving of piece size, so even a Daycare-level piece keeps its overall shape when resized.
- Source: Deduced from U027 (18 Dec); `PAPER_MECHANICS.md` §1.5 gates; insights_contact C4 (research notes, not in repo): U027 asks for consistency so the overall shape does not change massively when a lowest-skill cut-out is resized.
- Check: Feature-matching test across a doubling: ≥70 % matched features at every skill level.
- Evidence: contact design §5.3 seeded ranks (design notes, not in repo); insights_contact C4 gate >= 70 % feature identity per doubling (research notes, not in repo). Audit 20 Dec: only the gross-mistake part is gated: `scale.test.ts:73` asserts a halved piece keeps at least 70 % of its mistakes, in the same places. Missing: the feature-matching test across a doubling for fine and snip-level features at every skill.

**CUT-089 · Big mistakes scale less than the piece** — *Partly met* (owner: build order) · user

- Big clumsy mistakes grow or shrink somewhat with scaling, but less than the piece.
- Source: U028, 18 Dec.
- Check: A gross mistake's size follows the piece size to a power below 1 (designed: size^0.6, within 15%).
- Evidence: contact design §5.3 gross band (alpha 0.6) (design notes, not in repo). Audit 20 Dec: built as CUT-090 (grossAmplitudeScale, `scale.ts:86`). Missing: no test pins the exponent.

**CUT-090 · Gross amplitude scales as size^0.6** — *Partly met* (owner: build order) · deduced

- When a piece is resized, the gross-deviation amplitude scales as (size / 100 mm)^0.6, i.e. ×1.52 per doubling, within ±15 %.
- Source: Deduced from U028 (18 Dec); `PAPER_MECHANICS.md` §1.1, §1.5 item 1, §12 change 2; insights_contact C4 (research notes, not in repo); hand-precision verify report (research notes, not in repo); build order: build_plan D15 C4; build order: integration context req 4; work log 7 §5 (hand-precision research, contact design): U028: 'the big clumsy mistakes should shrink a bit or grow with scaling'. Steering-law research supports growth slower than the piece (alpha 0.6).
- Check: Harness: same seed and skill cut at 50, 100 and 200 mm; gross amplitude ratio per doubling 1.52 ±15 %.
- Evidence: contact design §5.3 gross band (alpha 0.6) (design notes, not in repo); build order D15 C4 -> cut-scale-grain `cut/scale.ts` W2 (design notes, not in repo). Audit 20 Dec: built: `app/src/cut/scale.ts:73-86` CUT_SCALE alpha 0.6, refSize 100 mm and grossAmplitudeScale, used by scissors.ts:67, knife.ts:143-145, torn.ts:82, decorative.ts:93 (clamped 0.25-1 for the hand tools) and by the G14 gate (gates.test.ts:209). Missing: no test asserts the 1.52 per doubling ratio within 15 %, folded and burned do not read it, and the clamps flatten it at small and large sizes.
- Note: alpha = 0.6 is [E] (plausible 0.35-0.8); PAPER_MECHANICS §13 Q7 proposes a real test.

**CUT-091 · Rescaling adds or removes mistakes** — *Partly met* (owner: build order) · user

- Scaling up or down can add or remove some mistakes.
- Source: U028, 18 Dec.
- Check: Enlarging adds a few mistakes and shrinking drops some, roughly in proportion to edge length.
- Evidence: contact design §5.3 event count (beta 0.4) with seeded ranks (design notes, not in repo). Audit 20 Dec: built as CUT-092 (grossCount beta 0.4 plus nested seeded ranks, `scale.test.ts:73`); a re-cut at a new scale bucket adds or drops mistakes. Missing: only exercised through the opt-in gates and the nesting test, no end-to-end enlarge/shrink check on a cut piece.

**CUT-092 · Gross mistake count scales as size^0.4** — *Partly met* (owner: build order) · deduced

- The number of visible gross events per piece (slits, overcuts, bites, restarts) scales as size^0.4 (×1.32 per doubling); each event keeps a seeded rank, so enlarging adds new events and shrinking removes the lowest-ranked ones while the others stay where they were.
- Source: Deduced from U028 (18 Dec); `PAPER_MECHANICS.md` §1.5 item 2; insights_contact C4 (research notes, not in repo); contact design §5.3 gross vs fine bands; contact design §11.3 G26; work log 7 §3 (contact REFINEMENT 2); work log 7 §5 (hand-precision): U028: 'scaling up or down can add or remove some as well'. Keeping ranks keeps the overall shape stable (U027).
- Check: Harness: count events at 50/100/200 mm over 10 seeds (×1.32 ±15 % per doubling); events present at the smaller size are still present, in place, at the larger size.
- Evidence: contact design §5.3 gross vs fine bands, gate G26 (design notes, not in repo). Audit 20 Dec: built: `app/src/cut/scale.ts:91-113` grossCount (perimeter^0.4) with seeded ranks grossCandidates / keepCandidate, used by scissors.ts:68 and toolRegion.ts:304; test 'gross candidates: a smaller re-cut keeps >= 70 % of its mistakes (same places, fewer)' (`scale.test.ts:73`, nested sets). Missing: no test of the 1.32 per doubling count over 10 seeds, and the pool is ranked per piece, not per arc-length cell.
- Note: Crossover between gross and fine bands about one tool stroke (15 mm). Exponents from the hand-precision research (α 0.6, β 0.4). Replaces: The developer's first reading that gross mistakes scale fully WITH the piece (contact design context REFINEMENT, replaced by REFINEMENT 2).

**CUT-093 · Fine band keeps its size in mm** — *Partly met* (owner: build order) · deduced

- The fine edge band (below about 3 mm) keeps its size in mm when a piece is resized: its spectrum changes by no more than ±10 %.
- Source: Deduced from U026 (18 Dec); `PAPER_MECHANICS.md` §1.2, §1.5 gates; insights_contact C4 (research notes, not in repo): Fibres, teeth and char are properties of the paper; an enlarged cut-out is a different piece cut from the same paper.
- Check: Spectrum of the 0.05-3 mm band at 50 mm vs 200 mm piece size within ±10 %.
- Evidence: `app/src/build/builder.ts:531` image pieces cut at canvas px per mm (fine band stays in mm). Missing: Shapes and lettering scale edge features with buildScale (`app/src/build/shapes.ts:621`, `app/src/fonts/lettering.ts:30`); no spectrum gate (cut-scale-grain W2).

**CUT-094 · Fine features seeded per arc length** — *Partly met* (owner: build order) · deduced

- Fine edge features (fibre fringe, chatter, notches, tear roughness, char, pinking teeth) are seeded per arc-length cell in mm, so a re-cut keeps them in place and a scale drag shows no boiling.
- Source: Deduced from contact design §5.3 fine features; contact design brief cut-scale-grain: Serves U026/U027 (stable edges when resizing).
- Check: A 5 % resize changes at most a small fraction of fine features; visual check: no boiling during a scale drag.
- Evidence: contact design §5.3 fine features seeded per arc-length cell (arcSeed) (design notes, not in repo). Audit 20 Dec: `scale.ts:115` arcSeed exists but only the scissors chord bows use it (plan.ts:1054). Missing: the other fine features (chatter, tear roughness, char, pinking teeth) are still RNG-order seeded, and no 5 % resize test.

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

**CUT-098 · Edge noise anchored in piece millimetres** — *Partly met* · deduced

- All edge noise and fibre placement are anchored in piece-local paper mm and hashed by the piece seed, so rotating or mirroring a piece rotates its edge and grain with it and never re-rolls them.
- Source: Deduced from U029 (18 Dec); insights_contact C6 (research notes, not in repo); contact design ADDED REQUIREMENT 4 (design notes, not in repo); build order D15 gate V20 (design notes, not in repo): U029: rotating a cut-out must not change its edges; this is the implementation rule that guarantees it.
- Check: Rotation sweep (V20): edges identical after any rotation; transform not in the build key.
- Evidence: `app/src/render/shaders/piece.ts:181` noise in piece-local mm (v_tex \* mmPerTex + u_seedOff); `app/src/render/Renderer.ts:1609` u_seedOff hashed from piece seed and key; `app/src/build/builder.ts:59-63` no rebuild on rotation or mirror. Audit 20 Dec: the shader noise anchoring has no test or recorded rotation check (only the cut side is pinned: plan.test.ts:363 rotation); the V20 rotation sweep is not run.
- Note: The render grain is hashed from the layer id (`Renderer.ts:1615-1618`) while the cut grain comes from the paper seed (`cut/index.ts:80-81`); one grain per piece is build order D15 C6 (cut-scale-grain W2).

**CUT-099 · Mirroring mirrors the existing cut** — *Partly met* (owner: build order) · deduced

- Mirroring a piece mirrors its existing cut without re-cutting; the grain angle maps to −θ in the piece frame, and the white tear lip, print side and glued face stay on the front.
- Source: Deduced from contact design §5.4 (D25); contact design open questions O27; contact design §11.3 G30; work log 7 §3 (contact ADDED REQUIREMENT 4): Serves U029 (transforms must not change the edges).
- Check: Gate G30: identical mirrored rings; lip and print on the front face.
- Evidence: `app/src/build/builder.ts:59-63` mirror (flipX) does not re-cut. Missing: Grain angle mapped to -theta, tear lip / print side / glued face kept on the front, gate G30 (contact design §5.4, O27; build order D13).
 Update 20 Dec (wired, not seen): rule logic in `app/src/state/recutRules.ts`; WIRED into the UI headlessly: `cloneLayer` (`ui/panels/layerOps.ts`) uses imperfectCopy by default (Duplicate, Paste, Alt-drag copy) and exactCopy for Ctrl+Shift+D / Ctrl+Shift+V (`ui/viewport/shortcuts.ts`); scale edits go through setScaleEdit (Properties Size slider, Width/Height, Straighten) and the scale/stretch drag holds cutScale and re-cuts once at release in the drag undo step (`ui/viewport/recutEdit.ts`, Viewport.tsx); Flip uses mirrorLayer. Tests: `app/src/state/__tests__/recutWiring.test.ts`. NOT seen: nobody has looked at it in the running app. Gaps: no grain field on the layer, so the grain quarter-turn flag of imperfectCopy (CUT-107) is computed but dropped; Shift-click on the Layers panel Duplicate button and a context-menu Exact copy item are not added (LayersPanel.tsx and the pinned flat-card menu tests were off limits); undo label for Paste exact copy / Exact copy is set by renaming the step.

**CUT-100 · No edge shimmer when rotating** — *Designed* (owner: build order) · deduced

- Rotating a torn piece slowly does not make its fine edge features shimmer: rotated 0-90° in 1° steps at fit zoom and 100 % and de-rotated, the per-pixel edge difference averages ≤ 4/255 with no frame-to-frame flicker > 8/255 in the edge band.
- Source: Deduced from contact design §5.4 Shimmer; contact design §11.3 G23; work log 7 §3 (contact ADDED REQUIREMENT 4): Serves U029 ('rotating a cutout shouldn't change the edges').
- Check: Gate G23 on V20.
- Evidence: contact design §5.4 shimmer, gate G23 (design notes, not in repo); build order edges S3 W4, gate V20 (design notes, not in repo). Missing: Not built or measured.

**CUT-101 · Copies are not exact** — *Partly met* · user

- Copying a piece does not produce an exact copy.
- Source: U019, 18 Dec.
- Check: A duplicated piece's cut outline differs from the original.
- Evidence: `app/src/ui/panels/layerOps.ts:32-43` cloneLayer draws a new cut seed; `app/src/ui/viewport/shortcuts.ts:266-281` paste uses cloneLayer. Audit 20 Dec: code only, no test asserts a copy's cut seed differs (groups.test.ts and groupOps.test.ts call cloneLayer but check ids and transforms); the reseed also runs only when look.cut.seed is set.

**CUT-102 · Copies share defect kinds, not places** — *Partly met* · user

- A copy has the same kinds of skill-dependent defects as the original, but placed differently.
- Source: U019, 18 Dec. The user wrote 'Three cutout': the cut-out.
- Check: Original and copy show the same defect types and rates at the same skill, at different positions along the outline.
- Evidence: `app/src/ui/panels/layerOps.ts:36-47` new cut seed, same tool and skill. Audit 20 Dec: no test pins it (same gap as CUT-101); the statistics gate is CUT-105.
- Note: cloneLayer also re-rolls layer.seed, so a copied snowflake or ransom word changes its design; CUT-104 fixes that.

**CUT-103 · Cuts deterministic per seed** — *Met* · deduced

- Cuts are deterministic: the same seed gives the same cut, while different pieces and copies get the same kinds of defects in different places.
- Source: Deduced from U019 (18 Dec); realistic-cutting brief rules: Reproducible files and the user's imperfect-copies rule.
- Check: Same seed twice: identical rings; two copies: different defect positions, same defect statistics.
- Evidence: test 'is deterministic per seed and changes with the seed' (`cut.test.ts`); `app/src/cut/index.ts:39-41` cutSeed = hashSeed(src.seed, cut.seed, tool, key).

**CUT-104 · Duplicate and Paste make imperfect copies** — *Partly met* (owner: build order: L1-L3, UI design) · deduced
- Evidence: Update 21 Dec (seen: no): no separate defectSeed field was added: the split already exists as layer.seed (design) vs look.cut.seed (cut flaws, set new by imperfectCopy) plus the id-keyed sheet; test in `recutWiring.test.ts`. Not covered: glue and tape layers draw their pattern from layer.seed (glue/* off limits), so a copied glue stroke keeps its pattern.

- Duplicate and Paste make an imperfect copy: the same design (shape, snowflake, ransom faces, letter colours), from the same sheet (dye lot, grain axis with a small wobble), but with new defect and placement seeds (cut wobble, overcuts, torn and deckle edges, letter jitter, freehand warp, glue pattern, lift and curl, tape ends, paper texture spot, handling marks, print misregistration, crooked placement).
- Source: Deduced from U019 (18 Dec); UI motion design §2.1-§2.2; `references/24-paper-motion-and-ui/NOTES.md` §7 (imperfect copies); insights_motion U9 (research notes, not in repo): 'Copying an item shouldn't produce an exact copy.' The old copy re-rolled the design too.
- Check: G-C1: copy keeps all design derivations, changes all defect derivations, keeps the sheet.
- Evidence: UI motion design §2.1-§2.2 (design notes, not in repo); today: `app/src/ui/panels/layerOps.ts:32-43` cloneLayer re-rolls layer.seed (changes the design). Missing: Same design, same sheet, new defect and placement seeds.
 Update 20 Dec (wired, not seen): rule logic in `app/src/state/recutRules.ts`; WIRED into the UI headlessly: `cloneLayer` (`ui/panels/layerOps.ts`) uses imperfectCopy by default (Duplicate, Paste, Alt-drag copy) and exactCopy for Ctrl+Shift+D / Ctrl+Shift+V (`ui/viewport/shortcuts.ts`); scale edits go through setScaleEdit (Properties Size slider, Width/Height, Straighten) and the scale/stretch drag holds cutScale and re-cuts once at release in the drag undo step (`ui/viewport/recutEdit.ts`, Viewport.tsx); Flip uses mirrorLayer. Tests: `app/src/state/__tests__/recutWiring.test.ts`. NOT seen: nobody has looked at it in the running app. Gaps: no grain field on the layer, so the grain quarter-turn flag of imperfectCopy (CUT-107) is computed but dropped; Shift-click on the Layers panel Duplicate button and a context-menu Exact copy item are not added (LayersPanel.tsx and the pinned flat-card menu tests were off limits); undo label for Paste exact copy / Exact copy is set by renaming the step.
- Note: Replaces: old cloneLayer re-rolled layer.seed (changed the design).

**CUT-105 · Copy defect statistics match the original** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Copies made at the same skill have the same type and size of defects in different places: outline deviation statistics within ±15 % of the original's and positions uncorrelated (r < 0.3), at Daycare, Weekend crafter and God-like.
- Source: Deduced from U019 (18 Dec); UI motion design §2.3, gate G-C2: Testable form of 'same type of defects skill-level dependent but differently placed'.
- Check: G-C2.
- Evidence: UI motion design §2.3, gate G-C2 (design notes, not in repo). Missing: Copy statistics gate.

**CUT-106 · Copies placed slightly crooked, no drift** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- A copy is placed slightly crooked by the Placing skill (about ±6.4° at Daycare, ±1.3° at Weekend crafter, ±0.2° at God-like), and chained copies never drift: 200 chained pastes at Daycare stay within one wobble of the original angle.
- Source: Deduced from U019 (18 Dec); UI motion design §2.3, gate G-C5: Hand-placed copies, without accumulating error.
- Check: G-C5.
- Evidence: UI motion design §2.3, gate G-C5 (design notes, not in repo); today: `app/src/ui/panels/layerOps.ts:32-43` fixed 4 mm offset, no crooked placement. Missing: Crooked placement by Placing skill without drift.
 Update 20 Dec (wired, not seen): rule logic in `app/src/state/recutRules.ts`; WIRED into the UI headlessly: `cloneLayer` (`ui/panels/layerOps.ts`) uses imperfectCopy by default (Duplicate, Paste, Alt-drag copy) and exactCopy for Ctrl+Shift+D / Ctrl+Shift+V (`ui/viewport/shortcuts.ts`); scale edits go through setScaleEdit (Properties Size slider, Width/Height, Straighten) and the scale/stretch drag holds cutScale and re-cuts once at release in the drag undo step (`ui/viewport/recutEdit.ts`, Viewport.tsx); Flip uses mirrorLayer. Tests: `app/src/state/__tests__/recutWiring.test.ts`. NOT seen: nobody has looked at it in the running app. Gaps: no grain field on the layer, so the grain quarter-turn flag of imperfectCopy (CUT-107) is computed but dropped; Shift-click on the Layers panel Duplicate button and a context-menu Exact copy item are not added (LayersPanel.tsx and the pinned flat-card menu tests were off limits); undo label for Paste exact copy / Exact copy is set by renaming the step.

- Evidence: Update 21 Dec (seen: yes (21 Dec, headless Edge: section present, toggle reveals 'Grain angle' slider -90..+90)): Properties has a 'Grain' section (All level): 'Set the grain by hand' toggle and a typed 'Grain angle' slider -90..90 degrees writing layer.grainAngle, one undo step (`ui/panels/GrainSection.tsx`, `grainSection.test.tsx`). A quarter-turned low-skill copy shows 90 degrees there.

**CUT-107 · Low-skill copies sometimes grain-turned** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- At low Cutting skill a copy is sometimes cut with the template turned 90° on the sheet (grain quarter-turn): 35 % at Daycare, never from Master paper artist.
- Source: Deduced from U019 (18 Dec); U020 (18 Dec); UI motion design §2.3, O6: Realistic careless copying changes grain direction.
- Check: Copy statistics at Daycare.
- Evidence: Update 21 Dec (seen: no): `imperfectCopy` (`app/src/state/recutRules.ts`) now stores the quarter turn on the copy's `layer.grainAngle` (source grain + pi/2 via `grainAngleFor`), which `build/builder.ts` feeds to the cut; test in recutRules.test.ts. Missing: callers of imperfectCopy are unchanged (UI wiring not re-checked); no visual check of the cut difference.
- Evidence: UI motion design §2.3, O6 (design notes, not in repo). Missing: Grain quarter-turn on low-skill copies.
- Evidence: Update 21 Dec (seen: no): a copied image layer keeps sourceAssetId, maskAssetId, crop and layer.seed; its cut seed is new (imageSources feeds look.cut.seed to the cut) and its sheet seed is keyed by the new id, so the mask-following cut is redrawn with the same statistics. Test in `recutWiring.test.ts`. No separate re-run of the cut-out (AI) path is needed. Not seen in the running app.
 Update 20 Dec (wired, not seen): rule logic in `app/src/state/recutRules.ts`; WIRED into the UI headlessly: `cloneLayer` (`ui/panels/layerOps.ts`) uses imperfectCopy by default (Duplicate, Paste, Alt-drag copy) and exactCopy for Ctrl+Shift+D / Ctrl+Shift+V (`ui/viewport/shortcuts.ts`); scale edits go through setScaleEdit (Properties Size slider, Width/Height, Straighten) and the scale/stretch drag holds cutScale and re-cuts once at release in the drag undo step (`ui/viewport/recutEdit.ts`, Viewport.tsx); Flip uses mirrorLayer. Tests: `app/src/state/__tests__/recutWiring.test.ts`. NOT seen: nobody has looked at it in the running app. Gaps: no grain field on the layer, so the grain quarter-turn flag of imperfectCopy (CUT-107) is computed but dropped; Shift-click on the Layers panel Duplicate button and a context-menu Exact copy item are not added (LayersPanel.tsx and the pinned flat-card menu tests were off limits); undo label for Paste exact copy / Exact copy is set by renaming the step.

**CUT-108 · Copied AI cut-outs re-cut by hand** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- A copied AI-cut photo keeps its picture, mask and print, but its mask-following cut is redrawn with the same skill-dependent deviation in different places, and its paper spot, handling marks and misregistration change.
- Source: Deduced from U001 (17 Dec); U019 (18 Dec); UI motion design §2.5: Imperfect copies apply to AI cut-outs too.
- Check: Copy of an AI cut-out: same subject, different edge wander.
- Evidence: 25 Dec: an ordinary copy has its own cut seed, also for a picture with an AI mask, so the edge wanders elsewhere (`app/src/state/recutRules.ts` imperfectCopy; `state/__tests__/recutRules.test.ts`). Missing: the paper spot, handling marks and misregistration follow the piece's own seed, which the copy keeps.

**CUT-109 · Explicit exact-copy commands** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- An explicit 'Exact copy' (Ctrl+Shift+D) and 'Paste exact copy' (Ctrl+Shift+V), plus Shift-click on the Layers panel Duplicate button, make a pixel-identical twin; it is available at every skill.
- Source: Deduced from U019 (18 Dec); UI motion design §2.7, gate G-C3: Sometimes a perfect clone is needed (symmetric border, test print).
- Check: G-C3: exact copy pixel-identical in a harness render.
- Evidence: Update 21 Dec (seen: no): status lines now say why copies differ: 'Copied by hand: N pieces, slightly different' (Duplicate, Paste) and 'Copied exactly: N pieces, identical to the original' (Exact copy, Paste exact copy) (`layerOps.ts` copyStatus, `shortcuts.ts`; tests in `recutWiring.test.ts`, `groupOps.test.ts`, `shortcutsGroups.test.tsx`). Right-click menu has 'Duplicate exactly' (Ctrl+Shift+D) beside 'Duplicate' (`ContextMenu.tsx`; `contextMenuGroups.test.tsx`). Still missing: a Duplicate hint text.
- Evidence: UI motion design §2.7, gate G-C3 (design notes, not in repo); grep: no exact-copy command in `app/src`. Missing: Exact copy / Paste exact copy commands.
 Update 20 Dec (wired, not seen): rule logic in `app/src/state/recutRules.ts`; WIRED into the UI headlessly: `cloneLayer` (`ui/panels/layerOps.ts`) uses imperfectCopy by default (Duplicate, Paste, Alt-drag copy) and exactCopy for Ctrl+Shift+D / Ctrl+Shift+V (`ui/viewport/shortcuts.ts`); scale edits go through setScaleEdit (Properties Size slider, Width/Height, Straighten) and the scale/stretch drag holds cutScale and re-cuts once at release in the drag undo step (`ui/viewport/recutEdit.ts`, Viewport.tsx); Flip uses mirrorLayer. Tests: `app/src/state/__tests__/recutWiring.test.ts`. NOT seen: nobody has looked at it in the running app. Gaps: no grain field on the layer, so the grain quarter-turn flag of imperfectCopy (CUT-107) is computed but dropped; Shift-click on the Layers panel Duplicate button and a context-menu Exact copy item are not added (LayersPanel.tsx and the pinned flat-card menu tests were off limits); undo label for Paste exact copy / Exact copy is set by renaming the step.

**CUT-110 · Copy commands explain themselves** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Copy commands explain themselves: Duplicate's hint says it is a hand-made copy with its own small differences; undo labels read 'Duplicate', 'Exact copy', 'Paste', 'Paste exact copy'; the status says e.g. 'Duplicated 3 pieces, each cut again by hand'.
- Source: Deduced from U019 (18 Dec); UI motion design §2.7: The user should understand why copies differ.
- Check: Menu hints, undo labels and status text.
- Evidence: `ui/panels/layerOps.ts` (`DUPLICATE_HINT`, `copyStatus`), `LayersPanel.tsx`, `MenuBar.tsx`, `ContextMenu.tsx`; tests `groupOps`, `recutWiring`, `shortcutsGroups`, `controlsA11y`. Seen 25 Dec in headless Edge at 1280x720: tooltip on the Layers button and on the menu row, status 'Copied by hand: 1 piece, cut again, so not an exact twin'. 'Duplicate exactly' is in the right-click menu.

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

**CUT-113 · Edges reflect paper thickness** — *Partly met* · user

- Cut edges take the paper's thickness into account.
- Source: U020, 18 Dec.
- Check: Thick card shows a visible edge wall and different cut behaviour from thin paper.
- Evidence: `app/src/render/shaders/paper.ts:418` bevel width from u_thick; `app/src/render/shaders/paper.ts:507-513` fold width from u_thick; `app/src/render/shaders/paper.ts:419-447` torn height step from u_thick; `app/src/render/Renderer.ts:930` u_thick per paper (`app/src/model/papers.ts` thicknessMm). Audit 20 Dec: shader-only; no test or recorded browser check of the thick-card wall was found, so it is built but not seen.
- Note: The lit core wall t x tan(phi) (CUT-115) is the designed refinement.

**CUT-114 · Edges reflect paper properties** — *Partly met* (owner: build order) · user

- Cut edges take the paper type's other properties into account.
- Source: U020, 18 Dec.
- Check: The same cut on different paper types gives different edges (fibres, coating, tearing).
- Evidence: `app/src/cut/torn.ts:45, :232-233` tear fibre and core width from the paper table; `app/src/model/papers.ts` dyedThrough / coreColor per paper; `app/src/render/Renderer.ts:912, :928` u_coreC; `app/src/render/shaders/paper.ts:487` burned curl uses u_stiff. Missing: Per-paper grain ratio (C1, model-mixer W1 PAPER_CONTACT), fibre-dependent edges for the non-torn tools, per-paper burned look (CUT-148).
- Note: 19 Dec (U070): the paper table gains a per-paper edge-fuzz density factor next to `tearFiberMm` (RND-160); this row stays about the edge band and tooth. See `docs/EDGE_FIBRES.md` section 5.1.

**CUT-115 · Lit core wall width at cuts** — *Designed* (owner: build order) · deduced

- A cut edge shows a lit core wall whose visible width is thickness × tan(cut angle) (scissors about 28° falling to 10°, knife 12° to 4°, laser 2°), clamped to 0.02-0.15 mm: ≤ 0.10 mm on 80-120 gsm paper and ≤ 0.15 mm on card, covering 30-70 % of the perimeter by Cutting skill.
- Source: Deduced from contact design §5.1 #2 white core; contact design §11.3 G13: Serves U014 ('the edges still don't look quite right') and U020 (thickness and properties differ).
- Check: Gate G13 on V1/V7 under GATE_RIGS, against 02 stacked coloured paper corners and 01 printed hearts white core.
- Evidence: contact design §5.1 #2 white core, gate G13 (design notes, not in repo); build order edges S3 W4 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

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
- Evidence: `app/src/model/papers.ts` coreColor per paper (dyed papers use their own hue). Missing: Lighter (x1.15) and less saturated (x0.7) edge not applied: on a torn dark green card in the Standard view the band can hardly be told from the face.
- Note: Conflicts with CUT-118 (x1.05-1.1); see wrongly stated.

**CUT-120 · Skill-dependent cut bevel** — *Designed* (owner: build order) · deduced

- Cut edges have a skill-dependent bevel 0.015-0.15 mm wide (knife ×0.4): the away side is ≤ 3 L\* darker and the lip ≤ +8 L\* and ≤ 0.15 mm wide.
- Source: Deduced from contact design §5.1 #6 bevel; contact design §11.3 G14: Serves U014 edges.
- Check: Gate G14 on red cardstock under the rake light.
- Evidence: contact design §5.1 #6 bevel, gate G14 (design notes, not in repo); build order edges S3 W4 (design notes, not in repo); today: `app/src/render/shaders/paper.ts:418` bevel width from thickness only, not skill. No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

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
- Note: 22 Dec: still open for scissors on thick stock. The craft knife and the paper punch have a lip of a dull blade now (CUT-176); it follows the level, not the thickness of the sheet.

**CUT-123 · Dull scissors add whiskers** — *Partly met* (owner: build order: W2 csg (Materials blade sharpness, D25) and W4 edges (edge fuzz, D26)) · deduced

- Dull or loose scissors (low material/kit quality) add sparse single-fibre whiskers of 0.2-0.4 mm and a wider crush band.
- Source: Deduced from U049 (18 Dec); `PAPER_MECHANICS.md` §4.3 item 4; insights_contact C8 (research notes, not in repo); standing-rules note skill-ladder-no-gating (blade sharpness follows skill): U049: skill sets the quality of the kit, including blade sharpness; research gives the dull-blade signature.
- Check: Harness: low Materials channel shows whiskers 0.2-0.4 mm; high shows none.
- Evidence: Blade sharpness follows skill: bladeSharpnessFor gives 0.15 at Daycare, 0.95 at Master and 1 at God-like (scale.ts:260-261, passed as ctx.bladeSharpness at cut/index.ts:150; scale.test.ts 'blade sharpness follows the level'), and a dull blade adds chewed notches, torn-ahead stretches and folded-over lips on soft papers and a wider lateral error (snips.ts:183, :209, :225-226). Missing: no single-fibre whiskers of 0.2-0.4 mm exist in the cut geometry or the shader, and the crush band is set by skill, not blade sharpness (paper.ts:515-526), so a low Materials value shows neither whiskers nor a wider crush band.
- Note: Checked 18 Dec: The Materials override of ctx.bladeSharpness is csg W2 (D25); whiskers up to about 1 mm are [E].
- Note: 19 Dec (U070): the dull-blade fuzz now also has a shader-side part (many short hairs along the whole edge, scaled by blade sharpness and the paper's dull-fuzz factor, RND-161); the 0.2 to 0.4 mm geometry whiskers of this row stay as discrete mistakes. See `docs/EDGE_FIBRES.md` sections 4.1 and 6.

**CUT-124 · Grain: easier to cut along it** — *Partly met* (owner: build order) · user

- Paper with a grain, such as wrapping paper, cuts much more easily along the grain than across it.
- Source: U020, 18 Dec.
- Check: On wrapping paper, cuts and tears along the grain are smoother than across it.
- Evidence: `app/src/cut/torn.ts:165` grainFactor on tear wander; `app/src/cut/folded.ts:281, :501` grainFactor; `app/src/cut/context.ts:35-39` grainFactor (across x1.15). Audit 20 Dec: this has moved on: scissors read the grain (snips.ts:715-723 grainFactor per direction, plan.ts:1212 awkwardness across the grain), knife pull-out tags (knife.ts:152,182) and laser torn-free stretches (laser.ts:195) do too, with a per-paper anisotropy table (`scale.ts:227-246` PAPER_ANISOTROPY). Missing: burned, pinking and deckle ignore the grain, and no test compares along vs across (no grain.test.ts).
- Note: Replaces: CUT-128 (Research: only tearing depends on grain).

**CUT-125 · Cross-grain wander at least 1.5x** — *Partly met* (owner: build order) · deduced

- Edge wander across the grain is ≥ 1.5x the wander along the grain for wrapping paper and newsprint at equal skill, 1.1-1.5x for printer paper and 1.0 for foil, for both tearing and scissors.
- Source: Deduced from contact design §11.3 G24; contact design brief cut-scale-grain; work log 7 §3 (contact design ADDED REQUIREMENT 2): Measurable gate for U020.
- Check: Gate G24 on V22 against 03, 08 and 14 grain reference photos.
- Evidence: `app/src/cut/torn.ts:50` along = 0.4 for newspaper, 0.55 for every other paper. Audit 20 Dec: per-paper anisotropy now exists (`scale.ts:227-246`, along factor 1 - 0.6 x anisotropy; torn.ts:77 keeps 0.4 for newspaper) and scissors respond to it (snips.ts:715). Missing: the ratios are not checked against the 1.5 / 1.1-1.5 / 1.0 targets and gate G24 is not built.
- Note: Replaces: CUT-128 (Research: only tearing depends on grain).

**CUT-126 · Every cut tool responds to grain** — *Partly met* (owner: build order) · deduced

- Every cut tool responds to the angle between the edge and the grain: scissors drift and chatter, knife fibre pull-out, tear wander and lip width, burn char spreading along the grain, fold cracking across the grain, pinking and deckle tooth irregularity; the laser shows only a heat fringe at 0.2x the anisotropy.
- Source: Deduced from contact design §5.2 GRAIN_EFFECTS; contact design context ADDED REQUIREMENT 2: Serves U020.
- Check: `grain.test.ts` per tool; gate G24.
- Evidence: `app/src/cut/torn.ts:165` and `app/src/cut/folded.ts:281, :501` respond to the grain. Audit 20 Dec: scissors (snips.ts:715), knife (knife.ts:152), torn, folded and laser tab tears (laser.ts:195) now respond to the grain via GRAIN_EFFECTS (`scale.ts:62`). Missing: burned char spread and pinking/deckle irregularity have no grain response, and there is no grain.test.ts or gate G24.
- Note: The laser part (heat fringe at 0.2x anisotropy) is replaced by CUT-168 (laser kerf and heat band isotropic).

**CUT-127 · Skill never removes the grain effect** — *Partly met* (owner: build order) · deduced

- Skill scales a tool's own error but never removes the grain effect: a top-level maker still tears straighter along the grain than across it.
- Source: Deduced from contact design §5.2; contact design open questions O6: Serves U020 together with U044/U048 (near-perfect top levels stay recognisably paper).
- Check: At ladder 0.75 and 1, the across/along wander ratio on wrapping paper stays > 1.
- Evidence: `app/src/cut/torn.ts:165-170` grainFactor multiplies wander independent of skill. Audit 20 Dec: scissors and knife grain factors (snips.ts:715, knife.ts:152) also act at every level. Missing: No test; tools without a grain effect (CUT-126) cannot show it.
- Note: At God-like the tear's grain deflection is multiplied by beyondPhysicsScale (0.75) but not removed.

**CUT-129 · Torn edges show a white fibre core** — *Met* · deduced

- Torn edges show a white fibre core band.
- Source: Deduced from work log 2 §5; work log 3 §3 (EDGES shader): Signature of torn paper in the reference photos.
- Check: Edges scene: torn pieces show a light fibrous rim.
- Evidence: `app/src/render/shaders/paper.ts:419-447` torn core band; `app/src/cut/torn.ts:232` coreWidthMm; test 'adds tool specific details' (`cut.test.ts`, torn coreWidthMm > 0).

**CUT-130 · Torn white band on one face per pull** — *Partly met* (owner: team/edge-sim) · deduced

- On surface-coloured, printed or coated paper the torn white fibrous band shows on one face only, chosen per pull and switching only at pull boundaries (≥80 % of each pull's length on one face); the matching piece or offcut shows a thin dark edge instead.
- Source: Deduced from `references/03-torn-edges/NOTES.md` §1.1, §1.9; `PAPER_MECHANICS.md` §12 change 7; insights_contact C7 (research notes, not in repo); `RENDER_REALISM.md` §6 RG13b: Tears are bevelled through the sheet; real photos show the band on one piece, flipping along the tear. Today the lip is noise-driven on every edge.
- Check: RG13b: band on one face only, 0-4 mm, on the named ground-truth photos; harness per-pull side test.
- Evidence: build order D15 C7 -> cut-scale-grain W2, edges shading W4 (design notes, not in repo). Update 22 Dec: a tear is two lines, the end of the front skin and the end of the back skin, and the band is the gap between them (`app/src/cut/tornLine.ts` coreGap); each pull is tilted towards or away from the viewer, so the band is open on some pulls and a thin broken line on others; where the back skin is the missing one there is no band at all (CUT-173). Test: `app/src/cut/__tests__/tornLine.test.ts` "band statistics like the real tears". Missing: the ≥80 % per pull is not measured; no dark edge on the matching piece.
- Note: Which face gets the lip has no source: photograph tears toward and away from the camera first (PAPER_MECHANICS §13 Q1).

**CUT-131 · White band width follows convexity** — *Planned* (owner: build order) · deduced

- The torn white band's width follows the outline: widest on convex tongues, near zero in notches (correlation with convex curvature r ≥ 0.3).
- Source: Deduced from `references/03-torn-edges/NOTES.md` §1.1, §1.9 (0-4 mm on black card); `PAPER_MECHANICS.md` §12 change 7: Observed on ground-truth photos; added by the research reviewer.
- Check: Correlation of band width with convex curvature on harness tears ≥0.3.
- Evidence: build order D15 C7 -> cut-scale-grain W2, edges W4 (design notes, not in repo). Missing: Band width following convexity.
- Note: r ≥ 0.3 is [E]. The convexity rule comes from PAPER_MECHANICS change 7 and is not named in the D15 row; make sure the role picks it up.
- Note: 22 Dec: the research on real tears (`references/research/EDGE_SIMULATION.md`) supports this only weakly: one of four measured stretches was clearly wider on bulges than two unrelated lines would give. The band in `app/src/cut/tornLine.ts` therefore follows the side the hand pulls to, not the convexity. Treat r ≥ 0.3 as likely, not proven. Since CUT-179 the band is also up to half as wide again where the tear turns, most on a bulge; the correlation is not measured.

**CUT-132 · White band width per paper** — *Partly met* (owner: build order) · deduced

- Torn white-band width per paper: copy paper 0.3-1.5 mm, coated magazine 0.5-2 mm and brilliant white, cardstock 1-3 mm with visible ply steps, uncoated newsprint 0.5-2 mm grey-white and translucent (back print faintly visible), RC photo paper 0.2-1 mm and clean.
- Source: Deduced from `references/03-torn-edges/NOTES.md` §1.1, §1.5, §1.6, §1.9: Calibration facts from real photos; the generator must honour them for each paper type.
- Check: Measure band width on harness tears per paper against the 03 ground-truth photos.
- Evidence: `app/src/cut/torn.ts` coreMm = paper.tearCoreMm x TORN.core by level, at most a quarter of the narrowest feature, half on dyed-through paper, varied along the tear by `app/src/cut/tornLine.ts` coreGap, open stretches about twice as wide since CUT-179; `app/src/model/papers.ts` tearCoreMm per paper. Missing: Cardstock ply steps and the translucent grey-white newsprint band; no role names them (closest: C7, edges W4).
- Note: Estimates from photos; tune on ground truth.

**CUT-133 · Torn core is always matte** — *Planned* (owner: build order: W4 edges) · deduced

- The torn core band is always matte, even on glossy stock: it never carries the surface's specular highlight.
- Source: Deduced from `references/03-torn-edges/NOTES.md` §1.9 (light behaviour); `RENDERING.md` §4.2 (gloss \*= 1 − band): Observed across the torn-edge reference set.
- Check: Under a glinting light, the torn band of glossy-photo paper shows no specular.
- Evidence: `references/research/RENDERING.md:407` research sketch: gloss \*= 1 - band; `app/src/render/shaders/piece.ts` gloss has no core-band term (checked again 22 Dec, after the two-line tear). Missing: The torn core band keeps the surface gloss on glossy stock.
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
- Evidence: `app/src/cut/torn.ts` fiberMm = paper.tearFiberMm (from the paper table). Missing: The 0.5-0.9 x fibre-length rule and a longer, denser fringe across the grain on newsprint and wrapping paper (C7 cut-scale-grain W2; M8 in M3a W2).
- Note: Do not shorten printer tearFiberMm 0.9 without photos.
- Note: 19 Dec (U070): the fringe length of every edge (torn, deckle and now cuts) is drawn by the shader hair field (RND-159, RND-160), still from the paper's fibre length; the grain factor of this row moves into the hair table (`docs/EDGE_FIBRES.md` section 5.3).

**CUT-136 · Tears bend toward the grain** — *Planned* (owner: build order) · deduced

- A tear's direction bends toward the paper grain by the Wulff rule with the paper's grain ratio r: a 45° aim on newspaper (r 2.2-3) yields facets 25-35° closer to the grain than the aim.
- Source: Deduced from U020 (18 Dec); U023 (18 Dec); `PAPER_MECHANICS.md` §2.1, §2.4, §12 change 1; insights_contact C2 (research notes, not in repo); build order D15: C2 to `cut/torn.ts` W2 (design notes, not in repo); work log 7 §5 (mechresearch top 10, item 2); build-order decision 10; build order: build_plan D15 C2: U020: some papers behave differently by orientation. Takei 2013: grain changes the path of a tear, not only its roughness.
- Check: Harness: 45° tears on newspaper; measured facet deflection 25-35° toward the grain (check value r 1.5, aim 60° gives about 38°).
- Evidence: build order D15 C2 -> `cut/torn.ts`, cut-scale-grain W2 (design notes, not in repo); insights_contact C2 Wulff rule (research notes, not in repo). Missing: Grain-bent tear direction.
- Note: r values are [E]; refit on real photos of 45° tears. Owner csg `cut/torn.ts`. Also recorded as: "Torn edges follow paper grain: tears are deflected toward the grain (Wulff rule) and show sawteeth when the grain ratio r ≥ 2.2."
- Note: 22 Dec: leaving the line in small steps towards the grain was built behind a switch, compared and removed: the difference was too small to see. The roughness by direction stayed (CUT-138).

**CUT-137 · Sawtooth tears across strong grain** — *Planned* (owner: build order) · deduced

- Above a grain ratio of about 2 (newspaper, wrapping paper), tears aimed across the grain become a sawtooth of alternating allowed facets whose tooth length equals the pull length (7-30 mm).
- Source: Deduced from U020 (18 Dec); `PAPER_MECHANICS.md` §2.1, §1.2; insights_contact C2 (research notes, not in repo); `references/03-torn-edges/NOTES.md` §1.2 (saw-teeth 5-30 mm on posters): Directions near straight across the grain cannot be held (forbidden sector); seen on torn posters.
- Check: Harness: cross-grain tear on wrapping paper shows saw-teeth of 7-30 mm.
- Evidence: build order D15 C2 -> cut-scale-grain W2 (design notes, not in repo); insights_contact C2 forbidden sector, sawteeth (research notes, not in repo). Missing: Sawtooth tears across strong grain.

**CUT-138 · Torn roughness differs by direction** — *Partly met* (owner: team/edge-sim) · deduced

- Torn-edge roughness differs by direction: SD across / SD along the grain (1-30 mm band) is ≥1.5 (target about 2) on wrapping paper and newspaper, 1.15-1.4 on printer paper and 1.0-1.1 on coated, photo and foil; along and across edges are no longer the same shape rescaled.
- Source: Deduced from U020 (18 Dec); `PAPER_MECHANICS.md` §2.4, §12 change 1; insights_contact C2 gates (research notes, not in repo); contact design ADDED REQUIREMENT 2 (design notes, not in repo): U020: 'wrapping paper is much easier to cut in one direction than the other'. Measured today: 1.09-1.32 and r = 0.97-0.99 shape correlation.
- Check: Gate on harness tears, ≥10 seeds per paper.
- Evidence: build order D15 C2 -> cut-scale-grain W2 (design notes, not in repo); insights_contact C2 gates (research notes, not in repo). Update 22 Dec: the fine detail of a tear is rougher across the fibres than along them by the square root of the paper's tear ratio, about 1.6 on newspaper and 1.1 on office paper (`app/src/cut/tornLine.ts` raggedness; test "grain: across the fibres the edge is more ragged"). Missing: the ratio over the 1-30 mm band is not measured on whole tears, and there is no gate.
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

**CUT-216 · Burnt edges made from now on: charred sides, brown on colour, ash and cracks, a lifting edge** — *Partly met* · user

- A burnt edge or hole has no pale cut side; coloured paper goes from black through brown into its own colour; ash, cracks and flakes show here and there; the edge is thinner and lifts unevenly, with a shadow. Only on things made since `Project.burnedAs`.
- Source: the owner on burnt paper, 25 Dec: the edge "should also curl", is "really thin at the edge of the burn", and "There's a white edge inside along the burn path. It should be burned as well".
- Check: A burnt card edge, pieces glued on a dark card and holes, in Standard, 3D paper and photos, beside the same card before.
- Evidence: `app/src/burn/crust.ts`, `app/src/three/scene3d/burntSheet.ts` edgeLift, `app/src/render/shaders/paper.ts`; `app/src/burn` tests. Short of it: 3D paper shows little of the lift and hardly any shadow from it; Standard shows little of the ash and cracks.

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
- Evidence: Part of the interface exists in cut/laser.ts: laserSetup(sCut, seed, paper) (:100, the local mirror laserSetupLite :79) returns kerf, registration, incomplete and second-pass shares, and a LaserCutMeta record built from the existing result parts is attached to the result (:102-109, :258-266); laser.test.ts reads it at Daycare (:80-95). Missing: the record rides on result.laser, not the typed CutResult.meta.laser (CutResult.meta is Record<string, number>, build/types.ts:85); planLaserCut and registration(seed, setup, printToCut) are not exported; the tests call laserSetupLite rather than laserSetup.

**CUT-172 · Torn edges wander about twice as much** — *Met* (owner: team/edge-sim) · user

- Torn edges wander about twice as far from the line as before, informed by research on tearing and cutting simulation.
- Source: 22 Dec. "I want a new agent to look at reasearch papers on cloth simulation and tearing and cutting simuliation. I think that should be good inspiration for how to more accuratly simulate all the edges"; on wander: "Yes, about twice as much" (owner; docs/BACKLOG.md).
- Check: Torn-edge deviation from the line against the current build.
- Evidence: Built on team/edge-sim: the drift, wander and gross rows of `app/src/cut/torn.ts` TORN; research in `references/research/EDGE_SIMULATION.md`. Accepted for Master in CUT-174. Open: the merge into the main version.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): team/edge-sim is in the main version; the wider drift and wander are the TORN rows of `app/src/cut/torn.ts`.

**CUT-173 · A tear sometimes loses the back skin** — *Met* (owner: team/edge-sim) · user

- About a third of the length of a tear loses the back of the sheet instead of the front: the print runs to the very edge, there is no white band, and the strip is thinner and lets more light and colour through. Long stretches of one kind swap where the hand takes a new grip; a small letter is of one kind all the way round.
- Source: 22 Dec. "While the torn paper looks super realistic, it shouldn't always be front side ripping off. Sometimes it's the back side. Then we don't get a white edge, but the paper is more see though because it's thinner" (owner; docs/BACKLOG.md). Accepted by the owner in round 3 on the site.
- Check: Share of back-side length between 0.27 and 0.4 over many tears; a render over a pattern shows it through the strip.
- Evidence: `app/src/cut/tornLine.ts` tornKinds, BACK_SHARE; `CutResult.thin` in `app/src/build/types.ts`, stamped by `app/src/build/rasterize.ts` stampThin. Tests in `app/src/cut/__tests__/tornLine.test.ts`: "which skin is missing", "back-side stretches reach the rasterizer as discs along the edge".
- Note: The scraps on the desk do not know back-side tears yet (rips work item).

**CUT-174 · A Master tears close to the line, not on it** — *Met* (owner: team/edge-sim) · user

- At Master paper artist a torn edge strays on average less than 0.4 mm from the line, and 95 % of it less than 0.95 mm.
- Source: Owner decision, 22 Dec, on the wider wander of CUT-172 ("a little less for Master"; docs/BACKLOG.md).
- Check: Mean and 95th percentile of the distance to the line at Master.
- Evidence: `app/src/cut/__tests__/tools.test.ts` "torn and burned: Master within the design gates" (measured 0.34 and 0.82 mm).

**CUT-175 · Uneven paper border round a scissor cut** — *Met* (owner: team/edge-sim) · deduced

- The strip of paper left round a picture is uneven the way a hand leaves it, and skill decides how much: very uneven at Daycare and Kindergarten (from 0.2 to 2.2 times the margin, wide here and hardly any there, slowly changing), close to even at Weekend crafter, even above, smooth in between. It follows the Roughness slider. Letters and God-like keep their even border.
- Source: Deduced from CUT-014 (the even white band is the clearest sign of a computer). The owner on the review site (q-border): "I like the idea, but at weekend crafter level it should be close to even. Very uneven for kindergarten though".
- Check: The border stays between 0.2 and 2.2 times the margin; the widest part is more than 3 times the narrowest at Kindergarten and less than 2.2 times at Weekend crafter; the margin limits of the gates at Weekend crafter, 0.625 and Master are the old ones and hold; letters and God-like unchanged.
- Evidence: `app/src/cut/plan.ts` slowBorder, BORDER_SLOW, BORDER_MIN, BORDER_MAX, BORDER_ROUGH; `app/src/cut/__tests__/plan.test.ts` "the paper border". Widest against narrowest round the 80 mm tree, 8 seeds: 7.2 Daycare, 6.5 Kindergarten, 2.8 at 0.375, 1.9 Weekend crafter (5.4 before the answer), 1.6 Master. God-like is even to 0.02 mm on straight sides wherever they fall on the work grid (evenOut; the trunk of the tree had 1.57 mm at the sides and 1.42 mm at the foot, now 1.50 mm): `plan.test.ts` "the border is as wide on every side".

**CUT-176 · Lip of a dull craft knife or punch** — *Met* (owner: team/edge-sim) · deduced

- A dull craft knife or paper punch pushes the top of the sheet down before it cuts through, so the face bends over in the last 0.1 to 0.3 mm. Strongest at Daycare, a trace at Weekend crafter, none from Master up.
- Source: Deduced from CUT-122 and the rule that skill also sets the quality of the tools.
- Check: The lip by level; a render with a lamp from the side.
- Evidence: `app/src/cut/scale.ts` bladeLip, LIP_TOOL; `app/src/render/shaders/paper.ts` cutEdge, u_lip; `app/src/cut/__tests__/scale.test.ts` (bladeLip by level). The scissors have a roll-over of their own (`app/src/cut/snips.ts`).

**CUT-177 · Hole-Punch Dots are punched** — *Met* (owner: team/edge-sim) · deduced

- The dots of Hole-Punch Dots are round and clean at every level, because the punch makes the shape. The level shows in where the dots sit (far off the grid at Daycare, exact at God-like), in a dot punched over the edge of the sheet now and then below Weekend crafter, which leaves it a straight side, and in the lip (CUT-176).
- Source: Deduced from the punch task of the skill model ("the tool makes the shape; the hand only places it", `app/src/model/skillTasks.ts`).
- Check: Every dot round from Weekend crafter up; the mean distance from the grid falls from level to level.
- Evidence: `app/src/fonts/punch.ts` DOT_OFF, BITTEN, isPunch; `CutParams.punched`, set at build time only; `app/src/fonts/punch.test.ts` "a paper punch makes the shape".

**CUT-178 · A window in the card** — *Met* (owner: team/lantern) · user

- Freehand cut can cut a window instead of paper. Behind it goes tissue paper in a colour of choice, or nothing. The scrap of tissue is cut with the skill of the card: it follows the shape, 5 to 10 mm larger, uneven from a beginner and even at God-like, and always covers the hole.
- Source: U080.
- Check: Freehand cut, "Window", draw a loop.
- Evidence: `app/src/candle/tissue.ts`; `candle.test.ts` ("the scrap of tissue behind a window").

**CUT-179 · A wider white strip along a torn edge** — *Met* (owner: team/wide-tear) · user

- The pale strip along a torn edge is wide in places (up to about 3 mm on large pieces of printer paper) and nearly gone a few centimetres further, in every way of showing the card. It is broader where the tear runs across the fibres and where it changes direction. A small piece gets a strip that fits its size, so letters stay easy to read. Skill makes it neater, but it is how paper tears and no mistake, so it is there at every level.
- Source: 22 Dec. Asked on the review site "Should the white strip along a torn edge be wider?", after pictures in Standard, 3D paper and Ray traced: "Yes, wider everywhere" (owner).
- Check: On a torn sheet of 80 mm the widest places are over 1.6 and under 3.3 mm and a tenth of the edge has under 0.2 mm; the mean falls from Kindergarten over Weekend crafter to Master; a letter stroke of 4.5 mm gains less than 0.12 mm; Standard, 3D paper, Ray traced and its photo draw the same strip.
- Evidence: `app/src/cut/tornLine.ts` coreGap (`wide`, `across`, `turn`, WIDE_MAX_MM), `app/src/cut/torn.ts` TORN.wide and lostRuns, `app/src/build/rasterize.ts` stampTornLine, `app/src/build/burnPiece.ts` STRIP_BURNS, `app/src/raytrace/materials.ts` faceTexture. Tests: `tornLine.test.ts` "wide in places and nearly gone in others", "a wide band is broader across the fibres", "a barb the hand made keeps its print", "a wide band runs out where the back skin takes over", "fire takes the strip where it burns", "is carried in the G field below 0"; `materials.test.ts` "draws the torn band where the second line says". Mean width round the 80 mm tree, 4 seeds, before and after: Daycare 0.62 and 0.87 mm, Kindergarten 0.57 and 0.86, Weekend crafter 0.46 and 0.75, Master 0.41 and 0.64, God-like 0.45 and 0.68; one place in a hundred is wider than 2.3 mm at Weekend crafter (1.2 before).
- Evidence: The line where the print ends is as rough as on three real torn sheets, at every length from a quarter of a millimetre to 4 mm (their scale is a guess, so the range is wide). Test: `tornLine.test.ts` "as rough as on real sheets". A smoother line was tried on 23 Dec and dropped: at God-like it was smoother than any real sheet.
- Note: These are the pieces. For the card's own torn edge see CUT-180. At Daycare a curl of the paper of about 1 mm can still be bare all through.

**CUT-180 · The card's own torn edge is a real tear** — *Partly met* (owner: team/card-tear) · user

- A card with a torn edge has one torn outline and one pale strip, made the way the pieces' are: they follow the paper and the skill of the card and are the same each time for the same card. Every way of showing the card uses them. A card with any other edge looks as it did, and pieces near the edge keep lying as they do.
- Source: 22 Dec, "Yes, wider everywhere" (owner, see CUT-179); worked out from it: the card's strip was a guess in Standard only.
- Check: Turn the table on, choose a torn card edge and change paper and skill. The outline reaches the card's rectangle and never goes beyond it; pieces, glue and shadow end at it; a crumpled or burnt card keeps it.
- Evidence: `app/src/cut/cardTear.ts`, `app/src/build/cardEdgeField.ts`, `app/src/render/cardTearTex.ts`, `app/src/render/shaders/cardTear.ts`. Tests: `cardTear.test.ts`, `cardEdgeField.test.ts`, `cornerKeep.test.ts`. Exported pictures of cards with the other edges, before and after: the same, except single pixels that differ by 1 of 255.
- Note: The photo: CUT-197. Missing: the pale strip in 3D paper and Ray traced (the outline is there), print and the cut-out sheet. A card that opens is torn while it is shut: both leaves have the same edge, the fold stays whole, and a page seen from behind has its pale strip where the back's skin came away (`cardOutline.test.ts`, `cardEdgeField.test.ts`); posed in 3D and in the photo its panels have the torn outline, and in the photo the pale strip and the thin rim on all four pages (`tornPanel.test.ts`); in 3D paper not the strip yet. A card with no picture on it counts as dyed through, so its strip is narrow and only a little paler.

**CUT-181 · A white border stops the torn strip before the picture** — *Met* (owner: team/card-tear) · deduced

- Where a white border is asked for, a torn piece's pale strip stays in the border and does not eat into the picture. A Daycare hand may just touch it.
- Source: 22 Dec, deduced from CUT-179: a person tears round the picture and stops before it.
- Check: A torn bauble with a white border keeps its whole outline at Weekend crafter and above.
- Evidence: `app/src/cut/torn.ts` (keepMm, outsidePicture). Test: `tornLine.test.ts` "with a white border the strip stays outside the picture": at most 0.28 mm into the picture at Daycare, 0.05 at Kindergarten and Weekend crafter, 0 above.

**CUT-190 · Cards that are not rectangles** — *Partly met* (owner: team/card-shapes) · user

- The card can be a rectangle (the default), have rounded corners, or be a circle, heart, star, tree, bauble, house, gift tag, stamp edge, oval, or a shape of one's own. A shape keeps its proportions where a stretched one would look wrong. A plain rectangle looks exactly as it did.
- Source: 23 Dec, "start building the cards that aren't rectangles" (owner). Four of six real cards could not be made without it.
- Check: New card, or Style > The card: click a shape. The picture, shadow, glue, glitter, creases and burnt edges end at it. One undo brings the rectangle back; saving and opening keeps it.
- Evidence: `app/src/model/cardShapes.ts`, `app/src/cut/cardOutline.ts`, `app/src/ui/cardShape`. Tests: `cardOutline.test.ts`, `cardShapes.test.ts`, `shapedCard.test.ts`, `ops.test.ts`; `app/tests/shapes/rectangle.mjs` compares exported rectangles before and after.
- Evidence in 3D paper, Ray traced and the photo: `app/src/three/scene3d/rim.ts`, `rim.test.ts`; `app/tests/shapes/meshes.mjs` compares every mesh of a rectangle before and after.
- A crumpled, burnt or cocoa-stained card keeps its shape. Without a table, a hole burnt in it is see-through in every view, and glue goes with the paper that burnt away.
- Check: `node app/tests/shapes/pictures.mjs --only crease-heart,singe-heart,match-heart,cocoa-heart --mode standard,three`. Evidence: `rim.test.ts` "glue goes with the paper that burnt away".
- Glue that shows beside a piece ends at a hole that fire made, also over a table and on a rectangle; what lies on a piece above the hole stays. Evidence: `CornerKeep` in `app/src/render/cornerKeep.ts`, `rim.test.ts` "glue beside a piece ends at a hole". Note: over a table a whole layer of glue or glitter still crosses a hole in 3D paper.
- An edge that burnt away leaves nothing of itself on the table: no fibres, no shadow, no charred line. The same for a rectangle. Evidence: `app/src/render/burntShape.ts`, `burntShape.test.ts`.
- A card with a shape has the same face as a rectangle of the same paper, at every size. Check: `node app/tests/shapes/face.mjs`. Evidence: `cardEdgeField.test.ts` "a card larger than its picture".
- A card that opens can have a shape too: it is joined along a straight stretch at the fold (a heart by its side, a star by its top), all four pages have the one outline, and each panel follows it on the page, in 3D paper, lying or standing, in the photo and in print. Nothing sticks out of such a card.
- Check: Heart, then "Fold the card: opens at the side" and "opens upwards"; `node app/tests/shapes/folds.mjs` makes the pictures of every view.
- Evidence: `app/src/cut/hinge.ts`, `app/src/ui/pages/card3d/leafMesh.ts`; `hinge.test.ts`, `leafShape.test.ts`; `app/tests/shapes/opens.mjs` compares rectangular cards that open before and after (pictures, PDFs, meshes).
- Note: See CUT-195 for what is still a rectangle. The edge of a crumpled card with a shape goes in and out with the creases in 3D paper and the photo (23 Dec: `crumple/edge.ts` moves the paper near the shape's own outline, `three/scene3d/build.ts` shapedEdge; test `three/scene3d/__tests__/crumpledShape.test.ts`, which failed first: a heart's outline moves 0.4 to 4 mm, the middle not at all, a flat heart and one with pieces over its edge not at all). The Standard view does the same on the table (same measure, `render/edgeWarp.ts` shapeCut; test `crumple/__tests__/edge.test.ts` "a card with a shape"). It stays where it was cut in Standard with nothing around it (see-through there), with pieces over its edge, on a card that opens, and in print.

**CUT-191 · The card's outline is cut like any piece** — *Partly met* (owner: team/card-shapes) · user

- The tool of the card's edge works along the whole outline and follows the skill level: a child's heart is crooked, a God-like one exact. A stamp edge is punched: at low skill the holes are uneven in distance and depth.
- Source: 23 Dec, task for CUT-190.
- Check: A heart at each of the five levels; a stamp edge at Daycare and at God-like; a torn heart.
- Evidence: `app/src/cut/cardOutline.ts`; `cardOutline.test.ts` measures the distance from the drawn line and the spread of the holes.
- Note: One outline for all who ask. A stamp edge ignores the chosen edge tool: it is always punched. In 3D paper and Ray traced a torn card has its torn outline, but not yet the pale band and the thin rim of a tear: that shows on coloured or printed card. The photo has them (CUT-197).

**CUT-192 · Pieces over the card's edge** — *Partly met* (owner: team/card-shapes) · user

- Pieces are cut off at the card's edge (the default) or stick out, for the whole card. What sticks out casts a shadow on the table and shows its cut edge. Glue, glitter and glue smears always end at the edge.
- Source: 23 Dec, task for CUT-190: pieces glued on so that they stick out.
- Check: Put a star across the edge and let it stick out, with and without the table; the exported picture has room for it.
- Evidence: `app/src/model/cardShapes.ts` (sticksOut, beyondCard), `app/src/render/Renderer.ts`; `cardShapes.test.ts`.
- Evidence in 3D paper, Ray traced and the photo: `app/src/three/scene3d/build.ts` (layDown), `app/src/raytrace/photo/camera.ts`; `rim.test.ts`. There a piece goes straight on over the table and sags with its free length (by eye, from the bending of printer paper); one that lies quite beside the card lies on the table.
- Note: "Burn the edges" browns what sticks out but does not eat into it. "Only the card" photographs the box around the card and what sticks out, with the table in its corners.

**CUT-193 · Over the edge, piece by piece** — *Partly met* (owner: team/card-shapes) · user

- A single piece can differ from the card. The choice shows in Position and in the right-click menu when the piece reaches the edge, and the line at the bottom says so when a piece is put down there.
- Source: 23 Dec, task for CUT-190.
- Check: `node app/tests/shapes/usability.mjs`: drag a star over the edge, let it stick out, undo.
- Evidence: `app/src/ui/cardShape/ops.ts`; `ops.test.ts`.
- A shape can cut pieces off, as scissors would. A line under the shapes counts them, with a button "Move them inside": the shortest way in, clear of the others, tape and groups as one, smaller only without room and never too small to read; what has no room is named and stays. The same line says when less than a quarter of a piece that sticks out is glued on. Nothing moves by itself, and one undo brings it back. (Asked by the coordinator, 23 Dec.)
- Check: Demo card, Heart, "Move them inside"; `node app/tests/shapes/inside.mjs` does it for every shape.
- Evidence: `app/src/model/inside.ts`, `app/src/ui/cardShape/inside.ts`; `inside.test.ts`.
- Note: On a card with a shape, Arrange also brings its pieces inside, but leaves what is taped to the card where it is.

**CUT-194 · A shape of one's own** — *Partly met* (owner: team/card-shapes) · user

- The card's outline can be drawn on the card in one loop, or taken from a picture or paper shape that is on it.
- Source: 23 Dec, task for CUT-190.
- Check: Style > The card > My own shape: Draw it. Right-click a piece: "Cut the card in this shape".
- Evidence: `app/src/ui/cardShape/ops.ts`, `app/src/model/cardShapes.ts` (ownShape); `ops.test.ts`, `cardShapes.test.ts`.
- Note: Letters cannot give their outline.

**CUT-195 · Where a shape does not show yet, it says so** — *Partly met* (owner: team/card-shapes) · deduced

- A view that does not know shapes yet draws the plain rectangle, never something broken, and the interface says so in plain words.
- Source: 23 Dec, task for CUT-190.
- Check: Choose a heart, open Export and choose printing; make a card that opens and give it a shape.
- Evidence: `app/src/ui/cardShape/words.ts`, `asRectangle` in `app/src/model/cardShapes.ts`; `ops.test.ts`.
- A flat print has the shape: at home with a thin line to cut along and colours that run on 3 mm past it; for a print shop with that line as a path of its own named CutContour, not printed; in the cut-out kit the card's own sheet has its outline, and pieces quite beside the card are left out. Holes and what sticks out are cut out too.
- Check: Heart, File > Print; `node app/tests/shapes/print.mjs` writes the files for every shape. A plain or torn rectangle gives the same PDFs, byte for byte, as before.
- Evidence: `app/src/export/outline.ts`, `outlineDraw.ts`, `choices.ts` (cutSizeMm), `pdf.ts` (cuts), `kitDraw.ts`; `outline.test.ts`.
- A folded print has the shape too: at home the line is on the front only and one cuts through both halves, but not along the fold; a print shop gets the outline of the unfolded card. A typed message stays inside the shape.
- The films, the song box, the candle film, singing, the time view and the envelope have the shape too, with the pieces cut off at its edge. The Simple view keeps the shape in every choice and lays its layouts where the shape has room.
- Check: `node app/tests/shapes/sends.mjs` makes a sheet of moments of each. In Simple view, "Another one" on a heart stays a heart.
- Words that would run over the edge of the shape there move towards the middle, then get smaller (`quick.test.ts` "no word of the youngest runs over the edge").
- Evidence: `asCut` in `app/src/film/film.ts`, `app/src/envelope/make.ts` and the others; `app/src/quick/onShape.ts`; `quick.test.ts`, `ops.test.ts`.
- Note: Still rectangles: a show and an advent calendar (Export says so). The program writes no SVG files. The Simple view offers no choice of shape of its own. In a photo of a torn card that opens, its panels lack the pale band of the tear.

**CUT-196 · A scissor cut is a row of clean strokes** — *Met* (owner: team/scissor-strokes) · deduced

- One closing of the blades is one stroke: smooth inside, with a small turn to the next. Tight curves become short straight strokes, straight edges long ones; sometimes there is a small nick or an overshoot. How long the strokes are and how shaky the hand is are two separate things: Roughness changes only the second. Kindergarten circles have clear corners and an uneven shape, Weekend crafter shows faint corners, Master paper artist a few, God-like none.
- Source: 23 Dec, deduced from the owner's wish for more realism in the final picture: viewers told our photos from real ones by the cut edges, whose wobble had the same size everywhere.
- Check: Cut a circle of about 66 mm and a square at every level. A circle bends against its own curve only at a tag or a slip, and a square cut by a weekend crafter has straight sides.
- Evidence: `app/src/cut/snips.ts` (stroke ends, one list of errors, one way round a curve), `app/src/cut/scissors.ts` (share of big bumps kept). Test: `strokes.test.ts`. Corners of 5 degrees and more on a circle: 16-22 on five real child-cut ones; ours 16-22 at Kindergarten (before 27-40), 10-15 at Weekend crafter, 2-3 at Master paper artist, 0 at God-like, whose cuts did not change.
- Evidence: Whatever the shape, no point of a cut is lost or further from the wanted line than the worst slip of the tool at that level: `app/src/cut/giveWay.ts` (stroke ends that give way to each other cannot make the errors grow) and `app/src/cut/net.ts` (a counted safety net under all eight tools). Test: `everyCut.test.ts` (the shape kit, the cat, the hands, letters of every font; CUTS=... makes a long run).
- Note: The real samples are few: five circles and three leaves by one child, one quick and one careful adult cut, and no Daycare sample, so Daycare is set by the older notes. The rates of tags, slits and big bumps the owner approved on 22 Dec are kept.

**CUT-197 · In a photo the card's torn edge is torn paper** — *Partly met* (owner: team/scissor-strokes) · deduced

- Where the printed skin came away from a torn card the sheet is thinner, with a ragged edge where the skin ends and loose fibres at the rim, by the same numbers as a torn piece. A printed, glossy or foil card shows its white core there; paper dyed right through is only a little paler. A torn card with a shape has it too. A card with any other edge, and the sheet of the live view, stay as they were. A card that opens has it on all four pages (`tornPanel.test.ts`).
- Source: 23 Dec, deduced from the owner's wish for more realism in the final picture, and from CUT-180.
- Check: Photograph a torn card in white, red, with a dark picture and in foil, close to its edge (`app/tests/shapes/tornPhotos.mjs`).
- Evidence: `app/src/build/cardEdgeAt.ts` (the lines of the tear in numbers), `app/src/raytrace/shape/bare.ts` (bare paper), `app/src/three/scene3d/build.ts` (cardSheet). Tests: `rim.test.ts` "a torn card in a photo", `cardEdgeField.test.ts`.
- Evidence: Torn outlines have hardly any square steps left (less than a fifth of them): a fibre skip leans over some hundredths of a millimetre to a few tenths (`fibreSkips` in `app/src/cut/tornLine.ts`). Test: `tornLine.test.ts` "fibre skips lean". All torn pieces and cards changed a little by it.
- Note: A torn foil piece still shows its strip in the foil's own colour when nothing is printed on it; the card shows the white core.

**CUT-198 · In a photo a tear frays and the sheet beside it stands off here and there** — *Partly met* (owner: team/scissor-strokes) · deduced

- The print does not end at a line: it frays out over some tenths of a millimetre, by single fibres and by tufts. The bare core is not one white: it is matted in some places and thin in others, with low lumps where it is wide. More loose fibres cross the edge. Beside the tear the sheet lies flat for some millimetres and stands off by some tenths at others, so its shadow comes and goes; it slopes there and does not curl, so the face gets no shine beside the tear. Limp paper (magazine, tissue, newsprint) stands half as high. Less with skill, and nothing of the lift at God-like. Photos only: the live views keep their shape.
- Source: 23 Dec, deduced from the owner's wish for more realism in the final picture, and from a blind test in which torn edges were told from real ones by a flat white band with a crisp outline and a hard, even shadow.
- Check: Photograph a card of torn printed strips, close, in the first shot and in soft light.
- Evidence: `app/src/raytrace/shape/tear.ts` (frayed, coreTone, hazy), `app/src/raytrace/materials.ts` (tornBand), `app/src/raytrace/shape/life.ts` (strained, sloped). Tests: `tornLift.test.ts`, `shape.test.ts`. Measured on two real photos: the face is at most 0.6 L lighter or darker towards the tear, ours 0.6 to 1.9 (before up to 5).
- Note: The depth of the shadow comes from the light of the shot. In the real photos it is 23 to 24 L deep and 2.5 to 3.4 mm wide; ours is 42 to 47 L and 1 mm in the hard first shot, 13 L and 0.6 to 1 mm in soft light. Only two real photos, both in soft light. No blind test of the new edge yet.

**CUT-200 · Block letters are round from Weekend crafter up, in straight lines below** — *Met* (owner: team/scissor-strokes) · user

- The curves of the block letters (O, D, B, R, S) are drawn round at Weekend crafter, Master paper artist and God-like. At Daycare and Kindergarten they are cut in straight lines, so an O has about eight sides.
- Source: 23 Dec. Asked whether the best levels should get round letters too, the owner said "Yes, round at every level", and "Kindergarten should still have straight lines". The question came from a blind test in which whole cards were told from real ones by letters cut into odd polygons: the font laid every curve out in 45 degree steps before the scissors came.
- Check: Write MERRY ANNA BOB OSLO in block letters at each level. The O is round at Weekend crafter and above and has straight sides at Kindergarten and Daycare.
- Evidence: `app/src/fonts/paperFonts.ts` (drawnRound). Tests: `roundLetters.test.ts`, `drawnByHand.test.ts`. Share of the bends in curves that turn in one spot, block letters of 30 mm: Weekend crafter 54 to 25 %, Master 64 to 24 %, God-like 68 to 17 %; Daycare (35 %) and Kindergarten (38 %) as before. In photos of real letters it is 21 % (a child's), 16 % and 14 % (adults'), only three photos.
- Note: Small round holes (about 1 mm radius, in the B and R of 20 mm letters) can still end in a point, also at God-like: scissors cannot steer round so tightly (`minFeatureMm`). Letters for pinking shears keep their eight-sided outline under the teeth.

**CUT-201 · The white rim of a tear has a course of its own, and smooth runs alternate with ragged ones** — *Partly met* (owner: team/scissor-strokes) · deduced

- The end of the printed skin does not follow the bumps of the paper's outline: the rim is wide behind a bulge and thin behind a bay. From Weekend crafter up a tear has long even stretches with small teeth between ragged ones. A child's outline stays ragged all along. The tear keeps the look the owner called "amazingly realistic overall".
- Source: 23 Dec, second blind test of edges: three viewers said the white rim is one band of even width with teeth of one size.
- Check: Tear a printed sheet at Weekend crafter. The inner line of the white must not copy the outer one, and some centimetres are smoother than others.
- Evidence: `app/src/cut/tornLine.ts` (outOfCourse, coreGap `bump`; tornRun: letters torn with the card's edge, desk scraps and torn halves follow the same rule), `app/src/cut/torn.ts` (CALM, RAGGED, TUG_MM, TEETH_KEEP). Tests: `tornLine.test.ts`, `tornRun.test.ts`. In photos, before to after, real in brackets: likeness of the two lines over 2 to 6 mm r = .42 to .22 (.06); teeth of about 1 mm 48 to 43 µm (34); bumps of 2 to 6 mm 96 to 83 µm (74). Real: four edges in photos, scale estimated.
- Note: How much the width of the rim varies was right before (.49 of its mean, now .57, real .54), so that is not what the viewers saw. No blind test of the new rim yet. 25 Dec: still in the code; `tornLine.test.ts` and `tornRun.test.ts` pass.

**CUT-202 · In a photo a torn sheet stands up in few places and lies down between them** — *Partly met* (owner: team/scissor-strokes) · deduced

- The shadow beside a tear comes and goes: wide where a corner or a stretch stands up, a hairline where the sheet lies down. No two sheets do it alike, and not every sheet has a corner up. A child's sheet stands off in more places than a Master's. Inside a wide white band there is a faint second step here and there, where a layer of the paper came away too.
- Source: 23 Dec, second blind test of edges: three viewers said the shadow follows the edge at one distance and one strength, as if the sheet floated at one height, and that the white core is flat.
- Check: Take a photo of a card with large torn sheets at Weekend crafter. Follow one edge: the shadow must open and close.
- Evidence: `app/src/raytrace/shape/life.ts` (upAt, OFF, LEAST), `app/src/raytrace/shape/tear.ts` (layerGone). Test: `tornLift.test.ts`. Share of the edge less than 0.25 mm up, glued sheets at Weekend crafter: 34 to 46 % (27 to 63 % from sheet to sheet); highest place of a sheet 1.34 to 1.5 mm. In a film of loose sheets about 60 % (three sheets), highest about 1.5 mm.
- Note: On average a glued sheet now stands 16 % lower than before. The other causes of height (loose parts, swells, slack rims) still keep a third of the edge off the ground. In hard light the shadow is much darker than in real photos; that comes from the light of the shot. 25 Dec: still in the code; `raytrace/shape` tests pass.

**CUT-206 · A child's craft knife slips; it does not tear** — *Partly met* (owner: none) · user

- At Daycare and Kindergarten a knife leaves clean edges in long straight or gently curved runs, runs past corners as clean slits, misses by a millimetre or two where it starts again and has a few facets where the hand turned. No fine ragged wobble and no hairs. Pieces saved before keep their cut.
- Source: owner's skill ladder; 25 Dec, the knife at the two lowest levels read as torn paper.
- Check: Cut a new picture with the knife at Daycare. The edge is smooth between its corners.
- Evidence: `app/src/cut/knife.ts` (KNIFE_SLIP), the layer mark `drawV` (`model/look.ts`). Test: `cut/__tests__/cutV2.test.ts`.
- Note: Compared by eye with knife-cut paper in photos, which shows practised hands only; no photo of a child's knife work.

**CUT-207 · A small round hole cut with scissors is a few straight snips** — *Partly met* (owner: none) · user

- A hole that was meant round, up to 9 mm, is stabbed in the middle and snipped out: four cuts at Daycare, eight from Master paper artist, with corners; God-like exact. Hearts, petals, squares and every letter keep their shape, and no corner breaks through the paper round the hole.
- Source: U (puncture holes: how clean the hole is depends on skill).
- Check: Cut a snowflake with small round holes at Weekend crafter: each hole has six corners.
- Evidence: `app/src/cut/snipHoles.ts`. Test: `cut/__tests__/cutV2.test.ts`.

**CUT-203 · An edge cut with fire looks burnt in photos, and burnt paper is uneven and curls** — *Partly met* (owner: team/ray-shape-burnt-2) · user

- Card, folded pages, hearts and pieces set to burned have char and brown along the edge in photos. The outline of a burn is uneven as on real burnt paper, the black is not equally wide all round, and the rim curls with a shadow under it.
- Source: U098.
- Evidence: `app/src/raytrace/shape/charred.ts`, `__tests__/burntRim.test.ts` for char and brown. Open: outline, width of the black, curl.

**CUT-204 · In a photo a glued piece has at most one soft fold of its own, and a neater hand leaves fewer** — *Partly met* (owner: team/piece-curl) · deduced

- About half of the pieces lie evenly. Each of the others has one bend, decided by its id: a fold right across it, a part that goes up from a line, or one end that rolls up. The faces between are flat, so each has one light. No row of soft waves and no dark tips. A sheet over 85 mm has such bends along its edges instead.
- Low skill gives more bends, Master few, God-like none. Card stock and thick card bend less than school paper. Lifted edges, light pressing and Wrinkles bring bends from any hand.
- On some pieces the glue did not reach the ends: about 6 in 10 large pieces with long points (a tree) and 4 in 10 others at Weekend crafter, more in Kindergarten and Daycare, few at Master, none at God-like. On those some of the thin or long tips (a branch, a star's point, a horn) stand up in one even bend, the longest twice as often as another and highest, or one end of a letter does. The corners of a small triangle stay down.
- A piece touches what is under it. The shadow beside it is about 1 mm wide nearly everywhere, only now and then more. What lies below never shows through a piece that crosses its edge.
- Source: 23 Dec, two agents and the owner's rule that things look "too smooth and even"; a player told our card by its pieces without shadows.
- Check: Take a photo of a card with 20 glued pieces at Weekend crafter, first shot. Count the pieces with one clear border between a light and a dark side, and look at the shadows along the edges. Do the same at God-like: no bends.
- Evidence: `app/src/raytrace/shape/bend.ts`, `app/src/raytrace/shape/life.ts` (much, CALM, SOFT), `app/src/three/scene3d/build.ts` (layDown), `app/src/three/scene3d/heightfield.ts` (runOut, clearOf). Tests: `bend.test.ts`, `clearOf.test.ts`. Measured on one card at Weekend crafter, real | before | now: unevenness of a piece over 1.5 to 4 mm 1.65 | 2.79 | 1.79 %, over 4 to 12 mm 2.27 | 3.41 | 2.42 %; shadow at half of the edge 1.0 | 0.8 | 0.9 mm. Not met yet: shadow wider than 2.5 mm at 2 | 19 | 15 % of the edge, and the folds are fainter than the real ones.
- Note: Only in photos; 3D paper follows. The card itself has no bends of this kind: all views share one sheet. The angles are by eye, from five real collages.

**CUT-212 · An edge lit on purpose is eaten unevenly** — *Partly met* (owner: team/next-burnt) · user

- The Burned edge (the card's own, a heart, any piece) does not follow the straight cut line: fire eats in unevenly, as at a burnt hole, more for a child's hand than a master's, not at all for God-like. Cards saved before keep their edges.
- Check: `cut/__tests__/eaten.test.ts`.
- Evidence: Cards made since carry `burnedAs: 2` (`cut/eaten.ts`); seen 25 Dec in Standard, 3D paper and photos. 3D paper now has the brown too (`three/scene3d/singed.ts`). Third round (26 Dec): Standard and 3D paper now take the char and brown of the photo, at the same places (`burn/look.ts`, `render/shaders/paper.ts`, `three/scene3d/singed.ts`). Cards made since carry `burnedAs: 3`: a child's flame is held too long in places, big scoops at Daycare, shallow ones at Kindergarten, nothing new from Weekend crafter up. Missing: the black is about 0.5 to 2.5 mm, wider than on most real singed sheets (0.2 to 0.7); the owner approved this look, so it stays.

**CUT-219 · A crumpled or old card shows it in 3D paper too** — *Partly met* (owner: team/next-burnt) · deduced

- A card set to be crumpled or aged was flat and white in 3D paper while Standard and the photo showed it. Cards saved before keep their look.
- Check: by eye, 3D paper beside the photo.
- Evidence: `three/render/sheets.ts` paperLook; seen 26 Dec. Missing: the facets are flat, repeat, and look less like paper than the photo's.

**CUT-220 · Wrinkled paper looks crumpled and smoothed, not stained** — *Partly met* (owner: team/next-wrinkle) · user

- The Wrinkles setting draws real folds: one connected net of many sizes, a lit and a shadow side, nothing repeating, every piece its own, spread over all of the sheet with no broad dark area. More on the slider is the same sheet more crumpled: folds first, more of them and sharper, crushed again the other way near the top, cracked print only on the sharpest ridges. Past about a third of the slider the cut edge stays whole but goes in and out in a soft wavy line, by less than 1 mm (in Standard the card's only, not a piece's); in 3D paper and Ray traced a card's corners lift by up to 3 mm, which hardly shows. Standard, 3D paper and Ray traced show the same folds in the same places. Foil keeps its own.
- Cards saved before look as they did until their Wrinkles slider is moved.
- Check: `sheet/__tests__/folds.test.ts`; by eye beside real crumpled paper.
- Evidence: the large sheet the Crumple calculation made (`raytrace/smoothed.png`, no new data), `sheet/folds.ts`; new cards carry `foldedAs: 1`. Seen 26 Dec, photos included. Missing: ridges are less bright than on real paper, the folds in places run from one point like rays, a photo has smaller and more even facets than the old look with fewer long ridges; a piece's outline stays in Standard; the slope is shading only, so no fold throws a shadow of its own.

**CUT-232 · A fold throws a short shadow of its own** — *Partly met* (owner: team/next-fold-shadow) · user

- On a card made from now on with Wrinkles, and on a card crumpled from now on, a ridge darkens the facet behind it, seen from the main lamp: more under a low lamp, little or nothing under a high one.
- Cards saved before keep their look.
- Check: `sheet/__tests__/folds.test.ts`, `crumple/__tests__/card.test.ts` (the marks); by eye.
- Evidence: `foldedAs: 2` and `CardCrease.lit`; Wrinkles: the same sum in Standard, 3D paper and Ray traced (`sheet/folds.ts`, `raytrace/smoothed.ts`). Crumpled card: Standard (`render/shaders/crease.ts`) and photos (real shape). The Standard marks take five readings of the fold picture: a redraw of a full wrinkled card is 3 to 8 % slower (measured, scale 1). Seen 27 Dec under lamps of 75 and 50 degrees: under the high one no line or shadow to be seen, by day next to nothing; under 16 degrees no hatching at 300 %. Missing: a crumpled card in 3D paper (needs the crumple map in that material); pieces crumpled on the desk. In Ray traced and photos the difference on a Wrinkles sheet is slight, and so it is on a crumpled card in Standard.

**CUT-233 · A ridge has a thin broken line, with a dark one beside it** — *Partly met* (owner: team/next-fold-shadow) · user

- On the same new cards, the line of a sharp ridge is a little paler, uneven along its length, with a thin darker line on the side away from the lamp.
- Check: by eye beside real crumpled paper.
- Evidence: as CUT-232.

**CUT-234 · A wrinkled piece's cut edge runs in soft waves in Standard** — *Partly met* (owner: team/next-fold-shadow) · user

- On a card made from now on, a wrinkled piece's edge goes in and out by less than 1 mm in Standard too.
- Evidence: `render/shaders/piece.ts` (`ragMost`). Missing: its cast shadow still follows the straight outline.

**CUT-213 · A hole through paper glued on paper is one charred hole** — *Partly met* (owner: team/next-burnt) · user

- Burnt through a glued piece and the card, the two edges nearly coincide: 0 to 1.2 mm of the card shows between them, black to dark brown, here and there nothing, now and then a spot of 2 to 3 mm; God-like leaves both edges the same. The piece has a thin black line, then brown that fades into its own colour (on green: olive, never grey or purple), wide on one side and next to nothing on the other. The hole through is as large as the card's, and while the flame is on it already is: no part of a piece comes back afterwards.
- Source: owner, 25 Dec, on pictures of such holes.
- Check: `burn/__tests__/meet.test.ts`, `layered.test.ts`.
- Evidence: `burn/meet.ts`, for holes burnt from now on (the piece's map is marked `met`; holes burnt before keep their shape and their colours). The live view (`burn/view.ts`) follows the same rule, seen with the match in the program on the tree. Seen 25 Dec at Weekend crafter in Standard, 3D paper (tilted) and photos. Missing: no grey ash spots or fine cracks; Daycare and Weekend crafter burn alike; very dark print on a burnt piece (a black drawing) comes out blacker than on others; Ray traced not looked at.

**CUT-214 · In a photo char is no darker than real** — *Partly met* (owner: team/next-burnt) · deduced

- Beside a burnt hole or edge the black gives back about as much light as real char (1.7 to 5.5 % of what the paper does), brown black, not a flat black. Photos only, saved cards too.
- Check: `raytrace/__tests__/charFloor.test.ts`.
- Evidence: `raytrace/shape/charred.ts` (noDarkerThanChar). Measured 25 Dec, plain card: median 1.2 % before, 2.1 % now; the darkest twentieth there is still near 0.4 %. The test for char at the rim (burntRim.test.ts) does not let it be lighter than this.

**CUT-208 · In a photo a few hand-glued pieces are folded once like a roof** — *Met* (owner: team/next-edges) · deduced

- Here and there a cut piece has one straight sharp line across its middle and two flat faces with clearly different light. About 2 in 10 such pieces at Daycare, 1 in 10 at Weekend crafter, few at Master, none at God-like. Never a torn piece, foam pads, or a piece narrower than 14 mm. Such a piece has no loose tips besides.
- Source: owner's list after the guessing game (23 Dec): pieces with one fold like a roof; real photo, reference 08 kids-cutout-collage-flowers (2 of 5 triangles folded).
- Evidence: `app/src/raytrace/shape/bend.ts` (roof), `life.ts`. Test: `bend.test.ts`. Angles and shares by eye.

**CUT-209 · In a photo a torn edge has hairs standing out past it** — *Met* (owner: team/next-edges) · user

- Pulled fibres stand out past the edge of a tear, in furry and bare lengths, more on coarse papers, no two sheets alike. Cut edges do not have them; washi has its own.
- Source: owner's list after the guessing game: "The small hairs in 2 look more realistic".
- Evidence: `app/src/raytrace/shape/edges.ts` (fur), `look.ts` (furOf). Test: `tornHairs.test.ts`. Measured on three real tears (reference 03 tear-profile); amounts per paper by eye.

**CUT-210 · In a photo a handled card has a crushed corner now and then** — *Met* (owner: team/next-edges) · user

- About 3 in 10 corners of a card made at Weekend crafter are rounded much further and ragged; fewer at Master; none at God-like or on a card never handled.
- Source: owner's list after the guessing game: "Some of the corners are ruined while the paper in 1 is a bit too perfect".
- Evidence: `app/src/raytrace/shape/outline.ts`. Test: `shape.test.ts`. Only photos, only the card itself; sizes by eye.

**CUT-211 · A glued piece has a knocked corner now and then** — *Met* (owner: team/next-corners) · user

- In every view (Standard, 3D paper, Ray traced, export) a corner of a cut piece is now and then crushed (blunt, crinkled, a little turned up, a short crease behind it) or bent up along a line (two faces that catch the light differently, a shadow under the raised tip), at most two on a piece, the same corner and size in every view. More often from a rough hand and a wrinkled paper, never at God-like or on a card never handled. Pieces made from this change on (`layer.handV` 2); pieces marked 1 keep what they had (3D views only); torn pieces, stickers and foam pads are as they were.
- Source: owner after the guessing game: "Some of the corners are ruined while the paper in 1 is a bit too perfect".
- Evidence: `app/src/build/cornerPiece.ts`, `model/wornCorners.ts`, `three/scene3d/build.ts`. Tests: `cornerPiece.test.ts`, `corners.test.ts`, `samples.test.ts`. Before and after looked at in Standard, 3D paper and a photo at Daycare, Weekend crafter and Master on white, green and a photo print, and on a whole card.
- Sizes from real cut paper (few examples, not very sure): a child's cut-paper card with about two bent tips in some thirty corners, 9 and 15 mm from tip to fold, the turned face about a fifth darker; corners of old card photographs rounded 0.7 to 3 mm. Corners that are not square: CUT-222.

**CUT-222 · No hand cuts a square corner** — *Met* (owner: team/next-cut-real) · deduced

- On a piece made from now on (drawV 4), each straight side that meets another at about a right angle is turned a little: mean corner error about 4 to 7 degrees at Daycare, 1.4 to 1.8 at Weekend crafter, 0.3 to 0.4 at Master, none at God-like. Lettering, laser cuts, punched shapes, curves and sharp points are left alone; so is a photo cut close to its subject from Weekend crafter up. The card's own outline is not touched.
- Source: deduced from the blind tests (whole cards are found out by being too neat) and docs/LESSONS.md 3.3.
- Evidence: `app/src/cut/offSquare.ts`. Tests: `cut/__tests__/offSquare.test.ts`, `oldCuts.test.ts` (saved cuts unchanged). Before and after looked at in the program at five levels.

**CUT-223 · The stamp edge has holes like a stamp's, and their size can be chosen** — *Met* (owner: team/next-cut-real) · user

- A new stamp edge has round holes 0.72 of the distance from hole to hole, with teeth narrower than the holes, 16 distances on the short side (4.7 mm holes on a 105 mm card). A slider under Card shape (Hole size, Fine to Coarse) grows holes and distances together, about 2.6 to 6.9 mm. A card saved before keeps its small holes.
- Source: the owner's list: the perforation holes are too small and cannot be adjusted. Proportion from two real photos in the references (teeth about as wide as or narrower than the holes), by eye.
- Evidence: `cut/cardOutline.ts` stampHoles, `CardShape.hole`. Test: `cut/__tests__/stampHole.test.ts`, `oldCuts.test.ts`. Looked at in the program.

**CUT-218 · A torn, burnt or fancy card edge shows without a table too** — *Met* (owner: team/next-tear-seen) · user

- The edge chosen for the card (torn, burnt, deckle, pinking, a cut shape) is seen in Standard, 3D paper and Ray traced with and without a table, on screen and in a PNG saved without a table, which is see-through beyond it. 3D paper and Ray traced now draw deckle and pinking on a rectangular card too (before: straight, also on a table). The slight wander of a scissors or knife cut on a rectangular card is seen in Standard only, as before. It is the same line with and without the table, and pieces across a torn edge are torn there on their own line. On a card made before this the edge is as it was saved until the edge is picked anew (or "Show the edge without a table" in the Style tab is pressed). Still straight: paper (printed, cut-out kit), a JPEG or a post saved without a table, films and shows (the match and the spill while running too), and a camera whose picture has to be full (video tape, old screen, old computer, studio, old photograph, compact camera) without a table.
- Source: 26 Dec, the owner: "Why is the edge on the right straight?"
- Check: New card, torn edge, no table, three pieces over the right edge: the edge is torn in all three views and in the saved PNG.
- Evidence: `Project.edgeSeen` (`model/cardShapes.ts` beyondCard, `model/captureLayout.ts`). Test: `model/__tests__/edgeSeen.test.ts`, `three/scene3d/__tests__/cutRim.test.ts`, `build/__tests__/ownTear.test.ts`, `project/__tests__/samples.test.ts`. Looked at in the program's own pictures at three skill levels on white and dark green card.

**CUT-227 · One crease or one pucker, where you want it** — *Partly met* · deduced

- A person can put one crease (drag a line) or one pucker (click) on a piece or on the card, set its strength (right = stronger), take it back in one step and remove it. It shows in Standard, 3D paper, Ray traced and photos; the fibre line is paler of the paper's own hue on colour and print, never a white line; the hand's skill decides how straight it is (God-like exactly as drawn).
- Check: under Wrinkles (a piece: Paper; the card: Style tab, The card): "Add one crease", "Add one pucker". Saved in a new optional field; older cards open unchanged.
- Evidence: `app/src/sheet/pinch.ts`, `app/src/model/pinches.ts`, `app/src/ui/viewport/pinchTool.ts`, `app/src/ui/panels/PinchRow.tsx`; `app/src/sheet/__tests__/pinch.test.ts`.
- A crease runs from edge to edge, whatever length was drawn (owner, 26 Dec: "It looks weird with the crease that doesn't do all the way to the edge"): the drawn line is made longer when it is placed (`edgeToEdge`), and dashes show where it will run while it is drawn. Creases placed before that stay as they were.
- A folded card that stands or lies open (3D paper and photos) shows each page's creases and puckers (team/next-stand-crease): a ridge on one page is a valley on the page behind it, the print and the pieces glued over it go with it, and it has run out at the card's own fold (within 6 mm). `ui/pages/card3d/dents.ts`; `ui/pages/card3d/__tests__/dents.test.ts`.
- Open: a crumpled card shows none. How far apart the two faces of a crease are lit depends on how it lies to the light: across it about 3-8 % (up to 11 % on a green card in a photo), along it less.

### Superseded in CUT

- **CUT-007 · Eight cut tools, laser and die combined** (deduced) — superseded by CUT-008. Was: Eight cut tools: scissors, craft knife, torn, burned, folded, pinking shears, deckle edge and laser/die cut. Source: work log 1 §3 (CutToolId); work log 8 §2. Note: The die/laser split (CUT-008) makes nine tools. Today's code still matches CUT-007: eight tools with one combined die/laser tool (`app/src/model/cutTools.ts:4-11`).
- **CUT-044 · God-like keeps a tiny hand deviation** (deduced) — superseded by CUT-043. Was: God-like keeps a tiny fine hand deviation (fine jitter halved, beyondHumanJitter → 0.5). Source: build order: build_plan D19; build order: wave-1 model-mixer brief amendment 3. Note: Superseded by the user's 'God-like means no mistakes' (U048, build-order decisions 17): beyondHumanScale(1) = 0; the material character, not hand jitter, keeps it from looking vector. Committed `app/src/model/skill.ts` sets beyondHumanScale(1) = 0, so God-like has no hand jitter at all.
- **CUT-046 · Top skill almost perfect** (user) — superseded by CUT-045, CUT-040. Was: At the top skill setting, every cut tool is almost perfect. Source: U044, 18 Dec.
- **CUT-077 · Scissors never cut holes** (deduced) — superseded by CUT-075. Was: Scissors never cut holes (canCutHoles false), and holes under 12 mm are filled at every skill. Source: work log 8 §2, §5. Note: Superseded by U041 (with enough skill scissors cut holes). Today's code still behaves like this (`app/src/model/cutTools.ts:4`, `app/src/cut/region.ts:85-93`).
- **CUT-128 · Research: only tearing depends on grain** (deduced) — superseded by CUT-124, CUT-125. Was: Scissors, knife, pinking and burned edges have no grain dependence (across/along roughness ratio 1.00); only tearing (and wet curl and cockle) depends on the grain. Source: `PAPER_MECHANICS.md` §4.1 (grain), §2.4; insights_contact C2 last bullet (research notes, not in repo). Note: Default, not a proven fact for thin oriented paper. Contradiction: the hand-tool research says scissors, knife, pinking and burning are grain-independent, but the user (U020) says wrapping paper cuts much more easily along the grain and the contact design applies grain to every tool. The user's requirement wins; `PAPER_MECHANICS.md` still states the research view.
- **CUT-150 · Laser exact at every skill** (deduced) — superseded by CUT-149. Was: The laser cutter is exact at every skill level. Source: build order: build_plan §5 L4. Note: Superseded by U047 (the laser needs setup, so it is not exact).

### Rows added later

**CUT-205 · A drawn colour inside a black line stays its colour** — *Met* · deduced

- "Turn a drawing into paper": the soft edge of a thick black outline is not a second pen.
- Source: backlog (seen 24 Dec).
- Check: a yellow sun in a thick black outline gives one yellow piece.
- Evidence: `drawing/__tests__/vectorize.test.ts`.

**CUT-215 · Nothing hangs by a hair** — *Met* (deduced: paper that thin lets go)

- A tag or sliver joined to its piece by less than 0.2 mm of paper, small (at most 2.5 mm² and 3 % of the piece) and wider beyond the neck than at it, is not part of the piece. Sharp points, holding necks and parts of the picture stay.
- Check: `cut/__tests__/hanging.test.ts`.
- Evidence: `cut/snips.ts` `dropHanging`, scissors only, pieces with `drawV` 3 (older cards cut as before). 25 Dec: 1544 Daycare cuts of the shapes in `cut/__tests__/crowd.ts`, 4 with such a place before, 1 after. Seen as outlines only, not on a rendered card.

**CUT-221 · A felt pen line has a nearly smooth edge** - *Partly met* · stated

- Drawn and written from now on (mark `e: 2`): fine feathers instead of a saw edge, darker where it begins, ends and turns, a little transparent. Drawings saved before are unchanged.
- Weak: filling laid as perfectly parallel strokes still reads as even stripes. In the everyday view a drawing made straight on the card can show pale boxes that hide earlier strokes (seen with old drawings too).
- Test: `build/marks/__tests__/feltEdge.test.ts`.

**CUT-224 · A shaped card with burns looks right** - *Partly met* · stated

- Standard leaves no white specks along a burnt edge. 3D paper leaves no black specks on the outline of a shaped card with burnt holes: what the fire made is told from what the scissors made by the card's own line (`exactlyOn`, three/scene3d/burntRim.ts). Checked on a heart.
- A standing heart or star: see CUT-228.

**CUT-225 · The page behind shows through a hole in one open page** - *Partly met* · stated

- The Standard view, 3D paper and photos show the inside page that lies behind the front or the back.
- Files saved through Export show it too (PNG, JPEG, PDF, the pictures of every page), and so do the home and print-shop files, where the cutting mat was printed in a punched hole before (export/through.ts). Seen: the picture to send, a PNG, home and shop PDF, with burnt, punched and pencil holes.
- Weak: a burnt hole is not in the home and print-shop files at all (as before).
- Weak: in a photo little is seen of a punched dot that still hangs.
- Test: `three/scene3d/__tests__/pageBehind.test.ts`, `export/__tests__/through.test.ts`.

**CUT-228 · A folded card with a shape can stand** - *Partly met* · deduced

- A folded card stands on the foot of its two pages. A heart, circle, oval or bauble gives one low point on each page, level with the card's weight: no lean and no opening angle holds it up, so it falls. What a maker does is cut the foot flat.
- A shape chosen from now on for one of these four has that flat foot (`foot: 1`), with a switch beside the shape for a card that opens: "Flat at the bottom, so it can stand".
- Such a card, and a star on its own tips, settles until both pages touch the table, in 3D paper as in photos. Rectangular cards stand as before.
- Weak: a card saved before keeps its drawn outline, so its standing heart still balances on two tips until the switch is ticked. The share of the width cut flat (0.22) is a judgement, not measured on a real card.
- Test: `raytrace/shape/__tests__/standShaped.test.ts`.

**CUT-226 · The holes under stitches are torn holes** - *Met* · stated

- New thread and newly chosen stitches from a careless hand have the form of poked holes in Standard and 3D paper, as in photos. Saved sewing is drawn as before (holeV 2).
- Test: `craftbox/__tests__/threadV2.test.ts`.

**CUT-229 · Folded-over slivers lie on the edge the piece ends with** - *Met* · deduced

- A very clumsy hand's scissors still fold slivers over (Daycare only), but each lies along a straight stretch of the final edge, as two or three straight snips at most 1.2 mm in, nearly flat. None stands out past the paper as a loose curl or lies across a notch as half a ring. Pieces made from now on (drawV 5); older pieces keep theirs.
- Test: `cut/__tests__/clumsyMarks.test.ts`.

**CUT-230 · A snip that went too far is a slit, not a slit with a blister** - *Met* · deduced

- The glue's gap no longer runs round the end of a slit and stands it up as a round blister: the slit is put in after the lift (drawV 5).
- Test: `cut/__tests__/clumsyMarks.test.ts`.

**CUT-231 · The pencil line is where the template was** - *Met* · deduced

- The line a small child drew round the shape is along the outline the hand was following, a little uneven, drawn on the paper before cutting: where the scissors cut inside it, it went with the offcut. Standard, 3D paper and photos show the same line (photos showed none before). Pieces made from now on (drawV 5); older pieces keep the line that follows their cut edge.
- Weak: on new pieces the Handling slider no longer takes the line away; it is part of the paper.
- Test: `cut/__tests__/clumsyMarks.test.ts`.
