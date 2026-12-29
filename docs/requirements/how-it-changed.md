## At a glance

| Area | Met | Partly met | In progress | Designed | Planned | Not started | Unverified | Standing rule | Superseded | Built | Total | User | Deduced |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| CUT | 48 | 86 | 0 | 30 | 21 | 0 | 0 | 0 | 6 | 0 | 191 | 49 | 142 |
| SKL | 19 | 21 | 0 | 21 | 4 | 0 | 0 | 1 | 8 | 0 | 74 | 15 | 59 |
| PAP | 17 | 32 | 0 | 3 | 11 | 0 | 0 | 0 | 1 | 0 | 64 | 13 | 51 |
| GLU | 32 | 55 | -2 | 67 | 5 | 0 | 0 | 0 | 0 | 0 | 157 | 56 | 101 |
| CLR | 8 | 13 | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 0 | 34 | 5 | 29 |
| RND | 89 | 66 | 2 | 8 | 11 | 0 | 0 | 1 | 4 | 1 | 182 | 48 | 134 |
| TXT | 14 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 19 | 7 | 12 |
| AI | 13 | 2 | 0 | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 17 | 3 | 14 |
| DOC | 141 | 78 | 0 | 62 | 2 | 0 | 0 | 0 | 1 | 0 | 284 | 54 | 230 |
| UI | 58 | 36 | 0 | 11 | 0 | 0 | 0 | 8 | 7 | 1 | 121 | 38 | 83 |
| REF | 35 | 2 | 0 | 3 | 1 | 1 | 0 | 8 | 0 | 0 | 50 | 13 | 37 |
| NFR | 51 | 20 | 0 | 39 | 3 | 1 | 2 | 34 | 4 | 0 | 154 | 22 | 132 |
| **Total** | **525** | **415** | **0** | **258** | **58** | **2** | **2** | **53** | **32** | **2** | **1347** | **323** | **1024** |

The counts are from 23 Dec: every row of the area sections and every line of their Superseded lists, counted by its Status word and its area prefix by a script. *Built* (RND-180, UI-123) is not a status word yet; those rows are counted in a column of their own.

### Gaps (Not started)

Nobody owns these yet, unless an owner is named. Each needs an owner or a decision to drop it.

- **REF-24** · Open calibrations need new photos (owner: user photos (REF-23)): Blocked until the user's photos arrive; the request is in `docs/OPEN_QUESTIONS.md`.
- **NFR-034** · Final end-to-end flow test (owner: lead, last step before hand-over): No final end-to-end run with `start.ps1` -Rebuild yet.

### Partly met

Each line says what is still missing. The full entry is in its area section. This list holds every row whose Status is Partly met, grouped by area and regenerated from the rows on 23 Dec by script, so it matches the counts in the At a glance table; the Status word on each row is the authority (see docs/REQUIREMENTS_AUDIT_21DEC.md).

**Cutting (CUT)**: 86 rows

- **CUT-006** · Laser cutter cut option (owner: build order: L4, print-adjust design): A real laser-cutter option, separate from the die cut, with kerf, browned wall, smoke and set-up skill (CUT-008, CUT-149).
- **CUT-013** · Scissor cuts look hand-made (owner: build order: W2 csg, then scissors calibration pass after W6): the blind judge still flagged the new scissors tiles as computer-drawn in 34 of 35 (27 by subject shape, 7 of 8 judged on the cut alone: uniform chew and square steps at kid levels,...
- **CUT-014** · Scissor margin is not an even band (owner: build order: scissors calibration pass after W6 (lead's list)): margins at Master paper artist and God-like are still too even (known gap, calibration pass) and G10 misses at 0.875 and at...
- **CUT-015** · Scissors cut the way people do (owner: build order: W2 csg, then scissors calibration pass after W6): the blind judge still identifies it as generated (75 of 76 tiles right overall, new scissors 34 of 35, cut-only 7 of 8), there is no explicit long-straight roughing-out pass, disc facets are about 5...
- **CUT-016** · Scissor curves built from straight chords (owner: build order: W2 csg (kid-level disc facet count first, lead decision 9.1 item 1), then scissors calibration pass after W6): the 40 mm disc (gates.test.ts G10, discR20) gets 5 facets at Daycare (want 8-13), 5.17 at Kindergarten (want 9-17) and 2.67 at ladder .375 (want 13-30), with facet/R 1.51 to 1.77 against 0.36-0.87,...
- **CUT-017** · Top skills keep natural chords (owner: build order: scissors calibration pass after W6 (lead's list)): the God-like chord share is 0 (G8 want 0.5-1.0), the God-like mitred share is 0.867 (G10 want 1.0), the blind judge called all 11 Master and God-like tiles generated (subject shape and...
- **CUT-018** · Every edge keeps its material character (owner: build order: W4 edges): no recorded God-like contact-sheet review or blind recognisability test, and God-like scissors, knife and laser are near-exact polygons told apart only by margin and shader.
- **CUT-019** · Edge effects defined in millimetres (owner: build order): One mm rule for shapes, lettering, burned bites and dog-ears (contact design §5.3 cutPxPerMm; cut-scale-grain W2).
- **CUT-021** · Gross and fine edge bands (owner: build order): no edge-spectrum test of the two bands under a resize; fine features are not all fixed in mm (CUT-019).
- **CUT-030** · Scissor slits render without aliasing: See the row for what is still missing.
- **CUT-034** · Negative margin keeps tooth depth relative (owner: build order): Gross-mistake scaling and the detail level do not exist yet.
- **CUT-036** · Laser, stickers and offcuts respect negative margin (owner: build order: L5 and workspace roles): Sticker cutting (glitter-and-stickers job) and workspace offcuts carrying subject content (workspace job) per build order D11.
- **CUT-039** · God-like as perfect as possible (owner: build order: W2 csg, W4 edges): the burned char width stays at the Master value and the G14 God-like ratios for torn, folded, pinking and deckle (0.89-1.24 of Master) are not yet finer than Master as designed; CUT-041...
- **CUT-041** · God-like slightly beats physical limits (owner: build order: W2 csg, W4 edges): the burned char width hint stays at the Master value (burned.ts:396, a fixed-habit row) and the edge shader does not read the God-like scales, so char width is not x0.75 on screen.
- **CUT-042** · God-like gates per tool (owner: build order: W2 csg): G8 God-like chords on tight curves 0 (want 0.5-1.0), G10 God-like mitred share 0.867 (want 1.0), G14 God-like over Master roughness and blotchiness ratios miss for torn, folded, pinking...
- **CUT-045** · Master paper artist almost perfect (owner: build order: W2 csg): folded Master precision is only an info row (1.28 mm p95 against the region, no fold plan exposed), pinking and deckle have no Master expert-band gate (G14 curve ratio 1.53 pinking and...
- **CUT-048** · Top-skill tools perfect in their own way (owner: build order: W2 csg): no recorded Master and God-like contact-sheet review (the sheet's default subjects lack a heart with a hole), and the G14 God-like over Master evenness ratios miss for pinking 0.87, deckle 1.13,...
- **CUT-050** · Top-skill gates per tool (owner: build order: W2 csg): pinking and deckle have no mean/p95 row in G7 and folded's is info only, the joint-visibility row fails at Master (G10 joint turn p90 1.54 deg, want 2-10), the suite runs only with...
- **CUT-052** · A child with a craft knife cuts badly (owner: build order: scissors calibration pass after W6 (lead's list)): no blind-judge pass on knife tiles (the judge covered scissors only), knife blotchiness Daycare over Master is 1.69 (want 2.5), small work under 25 mm stays on a 0.75 mm leash...
- **CUT-054** · Low-end defects from research rates (owner: build order: scissors calibration pass after W6 (lead's list)): scissors fall short at the low end (G14 count 31 at Daycare against 67-103 and 29 at Kindergarten against 34-60; G10 gross excursions 1.49 per 100 mm at Daycare against 3-10), and the...
- **CUT-055** · Contact sheet shows clear skill steps (owner: build order: W2 csg): the rule that later roles must not narrow the span is open (csg W2 and edges W4 keep it through their D19 contact-sheet gates), and Weekend crafter, Master and God-like differ only at fine zoom on...
- **CUT-056** · Gates and blind judge cover low end (owner: build order: W2 csg): the blind judge covered scissors only, the low-end gates still fail (G10 Daycare 13 rows, for example disc facets 5 against 8-13; G14 low-end evenness ratios), and the gate suite is opt-in.
- **CUT-058** · Edge sharpness and evenness span ladder (owner: build order: W2 csg, W4 edges): evenness does not yet span the range: blotchiness Kindergarten over Master is 1.53 scissors, 1.49 torn, 0.92 burned, 1.43 folded and 1.51 deckle (want 2.0), God-like over Master is...
- **CUT-059** · God-like burned edge razor sharp (owner: build order: W2 csg (burned.ts evenness gate) and W4 edges (burn rim shader, D19)): the char rim itself is no sharper or more constant than at Master: charMm is a fixed-habit row (burned.ts:51), the shader char width stays noise-driven (paper.ts:460) and u_skill is 1 at both Master...
- **CUT-060** · Kindergarten burned edge very uneven (owner: build order: W2 csg (burned.ts evenness gate) and W4 edges (burn rim shader, D19)): blotchiness (CV of 5 mm window roughness) at Kindergarten is only 0.92x Master against the required 2x (G14 fails), there is no soot-smear look, and the char band is not blotchy beyond a...
- **CUT-061** · Burned-edge evenness numbers by level (owner: build order: W2 csg (burned.ts evenness gate) and W4 edges (burn rim shader, D19)): the gate measures edge roughness and blotchiness (metrics.ts:850 edgeEvenness), not rim-width CV: blotchiness fails at Daycare (0.69x vs 2.5x) and Kindergarten (0.92x vs 2x), Daycare...
- **CUT-062** · Tools comparable at the same skill (owner: build order: W2 csg (D19 per-tool contact sheet); G14 residue in the scissors calibration pass after W6): 7 cells miss by up to 15 % (knife 0.64 at Kindergarten, torn 0.57 and deckle 0.56 at the low end, folded 1.5 and pinking 1.53 at Master), scissors makes about 37 % of the expected gross...
- **CUT-063** · Shared precision curve with tool factors (owner: build order: W2 csg (D19 per-tool contact sheet); G14 residue in the scissors calibration pass after W6): 7 of 28 tool-level cells are outside the 0.65-1.5 band on HEAD (knife 0.64 at Kindergarten and 0.646 at Weekend crafter, torn 0.57 and deckle 0.645 at Daycare, deckle 0.556 at...
- **CUT-064** · What the shared precision curve covers (owner: build order: W2 csg (D19 per-tool contact sheet); G14 residue in the scissors calibration pass after W6): p95 and corner quality have no per-tool band check, and 33 of 98 G14 checks fail on HEAD (7 deviation cells, 2 scissors gross counts, 24 edge-evenness cells at the Daycare and God-like...
- **CUT-065** · Knife finer than scissors, scissors than tear (owner: realistic-cutting job): At skill 0 scissors bridge 7 mm vs torn 5 mm, so scissors are coarser than tearing at the bottom.
- **CUT-066** · Gross mistakes per 100 mm by level (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)): scissors makes only 31 gross mistakes at Daycare against 84 expected (band 67-103) and 29 at Kindergarten against 46 (band 34-60), G10 reads 1.49 per 100 mm at Daycare against 3-10, and...
- **CUT-067** · Scissors line-following band by level (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)): the maximum deviation is not measured directly, and the large excursions that fill the Daycare and Kindergarten bands come too rarely (1.49 per 100 mm at Daycare against 3-10 in G10; 31...
- **CUT-069** · Scissors accidental slit rate (owner: build order): Measured rate is about 5x the table.
- **CUT-070** · Overcuts only at concave corners (owner: build order): Lengths up to 6 mm at low skill (target 0.3-2 mm) and RNG-order seeding instead of arc-length seeding (contact design §6.5, gate G18; cut-scale-grain W2).
- **CUT-072** · Detail limits per tool and level (owner: build order): torn and burned never read their rows, no graded-star harness per level (gate G27), and only the scissors rows are pinned by a test.
- **CUT-073** · Too-small features bridged, restored on enlarge (owner: build order): no shrink-then-enlarge test and no ±13 % hysteresis (CUT-081).
- **CUT-076** · Smallest scissor hole follows skill (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)): small hole edges are too regular: G11 facet-length variation on holes under 2 Rmin is 0.07-0.2 against at least 0.2 (after widening the hole facet-length spread in snips.ts, 21 of 1696 G11 checks fail, down from 56 on 2.5-4.6 mm holes), the accepted...
- **CUT-080** · Re-cut only above a threshold (owner: build order): No hysteresis: a tiny change across a bucket boundary (about 9 %) re-cuts, and drags re-cut while moving.
- **CUT-081** · Re-cut threshold of 13 per cent (owner: build order): See the row for what is still missing.
- **CUT-082** · Resizing inside the band is free (owner: build order): Not built; replace/peel classification depends on the mark roles.
- **CUT-085** · Missing cut scale set on first resize (owner: build order): See the row for what is still missing.
- **CUT-086** · Cut scale stored on the layer (owner: build order): See the row for what is still missing.
- **CUT-087** · Lowest-skill shape stays consistent on rescale (owner: build order): no whole-outline identity gate at Daycare after a doubling; snip-level events are still RNG-ordered.
- **CUT-088** · Most edge features survive a doubling (owner: build order): the feature-matching test across a doubling for fine and snip-level features at every skill.
- **CUT-089** · Big mistakes scale less than the piece (owner: build order): no test pins the exponent.
- **CUT-090** · Gross amplitude scales as size^0.6 (owner: build order): no test asserts the 1.52 per doubling ratio within 15 %, folded and burned do not read it, and the clamps flatten it at small and large sizes.
- **CUT-091** · Rescaling adds or removes mistakes (owner: build order): only exercised through the opt-in gates and the nesting test, no end-to-end enlarge/shrink check on a cut piece.
- **CUT-092** · Gross mistake count scales as size^0.4 (owner: build order): no test of the 1.32 per doubling count over 10 seeds, and the pool is ranked per piece, not per arc-length cell.
- **CUT-093** · Fine band keeps its size in mm (owner: build order): Shapes and lettering scale edge features with buildScale (`app/src/build/shapes.ts:621`, `app/src/fonts/lettering.ts:30`).
- **CUT-094** · Fine features seeded per arc length (owner: build order): the other fine features (chatter, tear roughness, char, pinking teeth) are still RNG-order seeded, and no 5 % resize test.
- **CUT-098** · Edge noise anchored in piece millimetres: See the row for what is still missing.
- **CUT-099** · Mirroring mirrors the existing cut (owner: build order): Grain angle mapped to -theta, tear lip / print side / glued face kept on the front, gate G30 (contact design §5.4, O27; build order D13).
- **CUT-101** · Copies are not exact: See the row for what is still missing.
- **CUT-102** · Copies share defect kinds, not places: See the row for what is still missing.
- **CUT-104** · Duplicate and Paste make imperfect copies (owner: build order: L1-L3, UI design): Same design, same sheet, new defect and placement seeds.
- **CUT-106** · Copies placed slightly crooked, no drift (owner: build order: L1-L3, UI design): Crooked placement by Placing skill without drift.
- **CUT-107** · Low-skill copies sometimes grain-turned (owner: build order: L1-L3, UI design): callers of imperfectCopy are unchanged (UI wiring not re-checked); no visual check of the cut difference.
- **CUT-109** · Explicit exact-copy commands (owner: build order: L1-L3, UI design): a Duplicate hint text.
- **CUT-110** · Copy commands explain themselves (owner: build order: L1-L3, UI design): the Duplicate hint text, the 'each cut again by hand' status (existing tests pin 'Pasted 3 pieces'), and any menu entry for Exact copy.
- **CUT-113** · Edges reflect paper thickness: See the row for what is still missing.
- **CUT-114** · Edges reflect paper properties (owner: build order): Per-paper grain ratio (C1, model-mixer W1 PAPER_CONTACT), fibre-dependent edges for the non-torn tools, per-paper burned look (CUT-148).
- **CUT-118** · Dyed-through papers show own hue at walls (owner: build order): Lit x1.05-1.1 factor.
- **CUT-119** · Dyed-through edges lighter, same hue (owner: build order): Lighter (x1.15) and less saturated (x0.7) edge not applied.
- **CUT-123** · Dull scissors add whiskers (owner: build order: W2 csg (Materials blade sharpness, D25) and W4 edges (edge fuzz, D26)): no single-fibre whiskers of 0.2-0.4 mm exist in the cut geometry or the shader, and the crush band is set by skill, not blade sharpness (paper.ts:515-526), so a low Materials value shows...
- **CUT-124** · Grain: easier to cut along it (owner: build order): Scissors and knife ignore the grain, so wrapping paper is not easier to cut along it (contact design §5.2 GRAIN_EFFECTS; cut-scale-grain W2).
- **CUT-125** · Cross-grain wander at least 1.5x (owner: build order): Per-paper ratios (foil 1.0, printer 1.1-1.5), scissors response and gate G24 (cut-scale-grain W2).
- **CUT-126** · Every cut tool responds to grain (owner: build order): Scissors drift, knife pull-out, burned char spread, pinking/deckle irregularity and laser heat fringe have no grain response (contact design §5.2 GRAIN_EFFECTS; cut-scale-grain W2).
- **CUT-127** · Skill never removes the grain effect (owner: build order): No test.
- **CUT-130** · Torn white band on one face per pull (owner: team/edge-sim): the share per pull is not measured; no dark edge on the matching piece.
- **CUT-132** · White band width per paper (owner: build order): Cardstock ply steps and the translucent grey-white newsprint band.
- **CUT-135** · Fringe length from paper fibres (owner: build order): The 0.5-0.9 x fibre-length rule and a longer, denser fringe across the grain on newsprint and wrapping paper (C7 cut-scale-grain W2; M8 in M3a W2).
- **CUT-138** · Torn roughness differs by direction (owner: team/edge-sim): the ratio over the 1-30 mm band is not measured on whole tears, and there is no gate.
- **CUT-149** · Laser needs setup; exact only at God-like (owner: build order: L4 printadjust laser (L-render, L-gates)): the render side: the laser edge shader is one fixed thin brown line with a faint halo (paper.ts:496-501), so the fuzzy kerf from focus, the heavy char at low skill and a visible doubled...
- **CUT-153** · Badly set-up laser symptoms (owner: build order: L4 printadjust laser (L-render, L-gates)): the symptoms that need the renderer: a fuzzy kerf from focus, heavy char and scorch, melted coated paper and a visible doubled cut line; the laser shader is constant (paper.ts:496-501)...
- **CUT-154** · Laser set-up numbers by skill (owner: build order: L4 printadjust laser (L-render, L-gates)): the dark walls, 0.2-0.4 mm brown top-face bands, 2-5 mm soot blooms and dwell dots and the haze measurements are not built: the shader's laser band is a fixed 0.045 mm line with a faint...
- **CUT-171** · Laser set-up interface in the cut module (owner: build order: L4 printadjust laser (L-model)): the record rides on result.laser, not the typed CutResult.meta.laser (CutResult.meta is Record<string, number>, build/types.ts:85); planLaserCut and registration(seed, setup, printToCut) are not...
- **CUT-180** · The card's own torn edge is a real tear (owner: team/card-tear): the pale strip in 3D paper and Ray traced (the outline is there), print and the cut-out sheet. A card that opens is torn while it is shut: both leaves have the same edge, the fold stays whole, and a...
- **CUT-190** · Cards that are not rectangles (owner: team/card-shapes): See the row for what is still missing.
- **CUT-191** · The card's outline is cut like any piece (owner: team/card-shapes): See the row for what is still missing.
- **CUT-192** · Pieces over the card's edge (owner: team/card-shapes): See the row for what is still missing.
- **CUT-193** · Over the edge, piece by piece (owner: team/card-shapes): See the row for what is still missing.
- **CUT-194** · A shape of one's own (owner: team/card-shapes): See the row for what is still missing.
- **CUT-195** · Where a shape does not show yet, it says so (owner: team/card-shapes): See the row for what is still missing.
- **CUT-197** · In a photo the card's torn edge is torn paper (owner: team/scissor-strokes): See the row for what is still missing.
- **CUT-198** · In a photo a tear frays and the sheet beside it stands off here and there (owner: team/scissor-strokes): See the row for what is still missing.
- **CUT-199** · A piece across the card's torn edge tears on a line of its own (owner: this session): See the row for what is still missing.

**Skill (SKL)**: 21 rows

- **SKL-17** · Style masters placed by who makes them (owner: build order: W1 model-mixer S0a): there is no STYLE_MAKER and no Cutting channel yet, so the self-test 'Cutting channel = converted style cut.skill' cannot exist; model-mixer S0a adds STYLE_MAKER[id].master = STYLE_SKILL[id] by...
- **SKL-35** · Only the renamed level names (owner: build order: W1 model-mixer (types.ts:76), W2 csg (cut/ comments and test names), W3 ui-mixer (skillNames deny-list test)): the old word 'pro' survives in test names:  Test names still say 'pro scissors keep the requested average margin' (cut.test.ts:62), 'kids leave a wider, uneven margin; pros an even one'...
- **SKL-36** · Skill names live in one table (owner: build order): `app/src/ui/kit/KitGallery.tsx:67` and `app/src/ui/kit/galleryMain.tsx:91` hardcode ['Daycare','God-like'].
- **SKL-37** · One shared ladder, no second ladder (owner: build order): UI craft does not exist yet (27 Dec: the Skill slider and the task faders do).
- **SKL-42** · God-like scales in the skill model (owner: build order: W1 model-mixer (God-like and Materials rows), W3 M2 (peel care), W4 glue-build, W5 glue-wet): nothing outside cut/ calls either scale (only ladderToResearch is used in build/shapes.ts, fonts/paperFonts.ts, render/Renderer.ts and render/imperfections.ts), so glue, pressing, placing, paper...
- **SKL-44** · No skill gating of anything: still a static code pin, not a run of every tool at every level in every mode; cut/, render/ and glue/ are not scanned for gating (look thresholds inside generators are allowed).
- **SKL-45** · Standing no-gating test (owner: build order): See the row for what is still missing.
- **SKL-46** · Skill sets material quality: magazine and newspaper prints follow skill only in how well their inks meet (PAP-45).
- **SKL-47** · Material quality along the ladder: no print better than the clean one from Weekend crafter up.
- **SKL-48** · Skill sets glue grade and blade sharpness: a poorly set-up laser does not follow skill.
- **SKL-50** · UI looks more professional with skill (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **SKL-51** · UI craft follows the card's master skill (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **SKL-52** · UI craft can be pinned; no-card fallback (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **SKL-54** · UI craft from child-made to God-like (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **SKL-55** · UI craft knobs monotonic with skill (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **SKL-56** · Labels keep their font at every craft (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **SKL-57** · UI tape follows skill (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **SKL-58** · Some UI geometry fixed at every craft (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **SKL-59** · Low-craft UI edges follow the grain (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **SKL-73** · The kit a maker has shows in the work: cutting mat, tweezers, scissors blade length and glue nozzle have no reader.
- **SKL-70** · The Roughness slider changes edges visibly (owner: owner decisions build, docs/DECISIONS.md): See the row for what is still missing.

**Paper (PAP)**: 30 rows

- **PAP-04** · Silhouette print mode: See the row for what is still missing.
- **PAP-05** · Posterize in a perceptual colour space: See the row for what is still missing.
- **PAP-07** · Texture contrast matches real photos (owner: build order: paper-texture gates with render-realism-a): Parchment SD 3.9 is below its 5-7 band.
- **PAP-08** · Formation visible when zoomed out (owner: build order: paper-texture gates with render-realism-a): No measurement at view scale 0.35 or 0.5 on record (construction coarse SD >= 1.8).
- **PAP-09** · Texture keeps the average colour (owner: build order: paper-texture gates with render-realism-a): No measured mean-colour check.
- **PAP-10** · Formation via Kubelka-Munk mixing: See the row for what is still missing.
- **PAP-19** · Paper subsurface scattering: See the row for what is still missing.
- **PAP-22** · Transmitted light shows formation (owner: build order): Not calibrated (RG14: backlit CV within +-30 % of the photo and >= 3x reflected CV).
- **PAP-23** · Stacked sheets combine opacity (owner: build order): No RG13 check.
- **PAP-24** · Show-through is sharp at contact (owner: build order): Not sharp at contact: base radius 0.15 mm + 1.2 x thickness + diffusion length exceeds 2 x thickness + 1 px.
- **PAP-25** · Paper colour as seen on white card (owner: build order): No check that a sheet on white card renders at its picked colour +-1 level.
- **PAP-33** · Old projects get the new paper texture: See the row for what is still missing.
- **PAP-34** · Grain gives direction-dependent properties (owner: build order): No per-paper anisotropy table (only newspaper vs the rest for tears).
- **PAP-37** · Anisotropy strength per paper (owner: build order): `model/contact.ts` does not exist; the table is not inside `papers.ts` and `grainAlong` (1 - 0.6 x strength) is still read from the cut table.
- **PAP-38** · Grain data per paper type (owner: build order): measured roughnessExp values; consumers in cut/torn.ts and motion code.
- **PAP-39** · Texture follows the grain direction (owner: build order: paper-texture gates with render-realism-a): Formation elongation is 1.75:1, below the 2-3:1 target.
- **PAP-40** · No grain control in the UI yet (owner: build order): The per-layer grain field does not exist yet (LayerBase in `app/src/model/types.ts:146-163` has none; only PieceSource.grainAngle in `app/src/build/types.ts:71`).
- **PAP-42** · Real paper thickness drives effects (owner: build order): No bump through upper sheets (contact design §3, rc S1 W3).
- **PAP-43** · Thickness uniformity depends on skill: cloudy formation and thin spots inside one sheet are not drawn; unevenness shows as ink mottle and as sheets that differ.
- **PAP-44** · Paper quality within its type by skill: coating and gloss evenness, specks and squareness of stock edges.
- **PAP-45** · Print quality depends on skill: no visible dots or dither by skill, and Master paper artist prints no better than Weekend crafter.
- **PAP-51** · Plate misregistration values (owner: build order): Halftone/magazine have no misregistration at all.
- **PAP-56** · Thin paper lets the dark card show through faintly (owner: owner decisions build, docs/DECISIONS.md): a look check in the running app and on export; the calibration of the 4 % cap against a real photo of thin paper over a dark card (none seen). Reverses the opaque default of OPEN_QUESTIONS Paper-Q4 for these three papers only.
- **PAP-57** · The thin-paper see-through costs no extra pass and leaves opaque papers exact: a GPU timing and the identity baseline run for the thin papers (their output changes by at most 4 % over a dark card, by design).
- **PAP-58** · Pictures on watercolour paper are painted like a real watercolour (owner: 21 Dec): a Weekend face with small features (old portrait, child from the side) gets no eyes; without the AI helper the subject is an estimate that can fail; browser gates not run.
- **PAP-59** · Watercolour pictures are muted and let the paper white through (owner: 21 Dec): calibration of the numbers against measured pigment chroma of a real print on cotton paper (references are paintings, not prints).
- **PAP-60** · Pigment settles into the paper tooth (granulation) on watercolour paper: a stronger pigment-dependent granulation (only some pigments granulate) and a close-up comparison at 800 %.
- **PAP-61** · Watercolour edges read as wet paint, not as blur (owner: 21 Dec round 2): not seen at 800 %; the hard cauliflower blooms are subtle in the demo picture (little flat colour);
- **PAP-62** · Water slider, Dry to Wet (owner: 21 Dec round 2): the owner has not seen the slider against the painted pictures.

**Glue, layer contact, glitter and stickers (GLU)**: 48 rows

- **GLU-004** · Foam pads and hot glue lift pieces: See the row for what is still missing.
- **GLU-007** · Tape responds to Pressing and Placing (owner: build order): no separate Pressing ('Rubbed down') or Placing channel exists, and the skill effect is not seen in a browser since 20 Dec.
- **GLU-008** · More realistic contact between layers (owner: build order): The contact design is not built: glued pieces at glue-film height, the bump through the upper sheet, drape, calibrated contact shadow, wet show-through (GLU-009 to GLU-065).
- **GLU-010** · Rigid mounts keep the style elevation (owner: build order): Gate G2 (foam shadow at least 3x the glue-stick shadow) is not measured.
- **GLU-011** · Overlap decided from real outlines (owner: build order): No 0.25 mm tolerance and no raster fallback above 2000 vertices (outlines are decimated to 192 points per ring, `stacking.ts:29`). Overlap is decided per layer, not per piece rise. Gate G6c is not...
- **GLU-024** · Lower texture sometimes shows through (owner: build order): No relief telegraphing (S2c).
- **GLU-031** · When real see-through is used (owner: build order): No T >= 0.10 rule for pieces overlapping a lower piece, no wettest-area rule, no Clay dry rule.
- **GLU-032** · Contact effects depend on skill (owner: build order): Glue has no skill input today (grep 'skill' in `app/src/glue` finds only test fixtures).
- **GLU-033** · Contact effects depend on pressing (owner: build order): not yet drawn as contact area / lift / ridge sharpness in the shader (no render change); never looked at in the app.
- **GLU-035** · Unpressed glued edges lift (owner: build order): Today's 'Lifted edges' slider (`app/src/ui/panels/LookSections.tsx:286-297`) changes lift through a rebuild (`build/rasterize.ts` computeLift), not live from Pressing.
- **GLU-036** · Lifted edges shade smoothly (owner: team/scissor-strokes): See the row for what is still missing.
- **GLU-038** · Contact effects depend on glue use (owner: build order): No evenness control (Gluing/Spreading), no glue load map, no calibrated wet darkening.
- **GLU-040** · Glue-stick lumps at low Gluing (owner: build order): No Gluing channel (21 Dec: `glueEvenness(skill)` exists and now scales wet cockle only for an explicit pressing;
- **GLU-045** · Wet glue darkens paper (owner: build order): No albedo-dependent film ratio (GLU-046), no wet/tacky/set state or glue clock, no calibration (G9, G9c).
- **GLU-054** · Wet glue lets more texture through (owner: build order): No wet show-through for printer-weight papers.
- **GLU-056** · PVA squeeze-out beads (owner: build order): No wet milky bead state, coverage not tied to Gluing mess (20-60 % at 0.5-1), backdrop-relative limits not checked, gate G17.
- **GLU-058** · Flooded PVA stays visible when dry (owner: build order): Not calibrated to gate G22 (0.5-3 L\* darker, b\* +2..+6).
- **GLU-059** · Tissue layers darken and saturate (owner: build order): Gate G12 numbers not measured.
- **GLU-060** · Wet glue cockles paper (owner: build order): No wet vs dried amplitude (dried <= 0.5x), no smoothing by pressing, wavelength not set by thickness, gate G20.
- **GLU-061** · Cockle cells about 30 mm (owner: build order): Cells are about 15 x 6.5 mm, not about 30 mm (20-40).
- **GLU-065** · Contact shadow at a piece's foot (owner: build order): No G15 profile (monotonic, filled by the receiver's subsurface spread, per receiving paper).
- **GLU-082** · Ways to lay glue for glitter (owner: build order: L5, glitter and sticker design): filled-shape glue, typed glitter lettering, and 'Cover it' / 'Outline it' on a piece.
- **GLU-083** · Pouring glitter controls (owner: build order: L5, glitter and sticker design): the Mix flake size of the design (one size mixed with another), 'A pinch'/'Loads' wording, and the one-time warning for pouring with no fresh glue by drag.
- **GLU-084** · Blowing glitter controls (owner: build order: L5, glitter and sticker design): aimed blow by dragging, 'Tap off the extra', and conversion of the default direction through a rotated view.
- **GLU-085** · Where glitter ends up (owner: build order: L5, glitter and sticker design): lee and windward strengths are estimates (no seam photo), so it stays partly met.
- **GLU-088** · Glitter layer stores recipe and deposit (owner: build order: L5, glitter and sticker design): 'Redo the glitter' replay command, and a byte-identical worker-versus-main check (G-D1) was not seen.
- **GLU-092** · Glitter colours (owner: build order: L5, glitter and sticker design): Holographic gold, Iridescent, Any colour, Christmas mix and Snowfall presets; re-colour as one undo step not checked.
- **GLU-096** · Glitter cannot be dragged (owner: build order: L5, glitter and sticker design): the friendly 'Glitter stays where it landed...' message on a drag attempt.
- **GLU-097** · Glitter renders as glinting facets (owner: build order: L5, glitter and sticker design): holographic hue bins (G-R6), the 4-stop brightness spread (G-R5), the glue as a glossy area under thin glitter.
- **GLU-098** · Glitter glints never flicker (owner: build order: L5, glitter and sticker design): See the row for what is still missing.
- **GLU-099** · Glitter flake size and anti-aliasing (owner: build order: L5, glitter and sticker design): RG19-style flicker gate.
- **GLU-100** · Glitter controls keyboard reachable (owner: build order: L5, glitter and sticker design): a dedicated keyboard UI test of Blow on Enter and a 45 degree step per arrow is only covered through those component tests.
- **GLU-108** · Sticker laying defects by skill (owner: build order: L5, glitter and sticker design): the rest of the lay defects and the sticker itself (only the slip function exists, see the Note).
- **GLU-118** · Duct tape tears along its threads (owner: duct-tape job): a side by side with the real photos; stub contrast and low-zoom blur untuned; stubs are not clipped at the torn ends. Duct tape with an existing seed gets a new look. All numbers are estimated from photos with no ruler (about plus or minus 30 percent).
- **GLU-121** · Hot glue looks like real hot glue (owner: hot-glue job): strings are only 3 to 6 mm long because they live inside each piece's texture rect (real strings are 20 to 150 mm); on white printer paper clear glue is nearly invisible at low mess, as in real photos; the glue size follows the layer scale (the demo star is 0....
- **GLU-122** · Tape long edges are fuzzy; duct threads are white and bend (owner: owner decisions build, docs/DECISIONS.md): no recorded browser look at the hairs on a real strip, and the duct-white-bent colour rule is not confirmed against the shader; docs/OUTSTANDING.md still lists fibres-tape-edges as open.
- **GLU-123** · Hot glue strings can be long (owner: owner decisions build, docs/DECISIONS.md): See the row for what is still missing.
- **GLU-124** · Glitter follows the glue it sits on (owner: owner decisions build, docs/DECISIONS.md): See the row for what is still missing.
- **GLU-128** · Glitter and sticker answers confirmed (owner: owner decisions build, docs/DECISIONS.md): The pour-again chip, ridges under paper, star glints and stickers are not built.
- **GLU-134** · Glitter flakes vary in colour and a few flash white (owner: this session): See the row for what is still missing.
- **GLU-135** · How well tape is laid and torn depends on the skill level (owner: this session): See the row for what is still missing.
- **GLU-138** · Materials differ in glitter stickiness; tape is slippery (owner: this session): tissue is tested ('the surface changes what stays…', cling class 1); cardboard has no test; watercolour is tested only against itself (fine flakes stay more than chunky,...
- **GLU-139** · Glitter moves with the glue it was poured on (build of GLU-124) (owner: this session): See the row for what is still missing.
- **GLU-140** · Hot glue strings are long, and how many and how long depends on the skill level (build of GLU-123) (owner: this session): See the row for what is still missing.
- **GLU-141** · How a piece is stuck down changes the piece itself (wetting, foam show-through, lift) (owner: this session): not yet seen in the app; foam sag and corner dimples, hot-glue show-through, tide-marks, ink feather, big-sheet bow, ageing stains, press bubbles (docs/ATTACH_EFFECTS.md, M rows).
- **GLU-142** · Hot glue looks like clear 3D glue: glints, lens, melting beads (owner: this session): a faint darker patch still shows where two beads cross; no side-by-side with the photos at 200 percent; the colours are not measured against the photos.
- **GLU-148** · Holographic glitter shifts colour with the view angle (owner: this session, backlog "glitter controls"): See the row for what is still missing.
- **GLU-149** · Hot glue melts together across layers and reflects the room (owner: this session): the cross-layer merge of hot glue has no evidence yet (the room reflection exists in code, seen: no).

**Colour adjustments (CLR)**: 13 rows

- **CLR-02** · Adjustments respect medium and technique (owner: build order: L4, print-adjust design): papers and print modes without measured data (and posterised, silhouette, photocopy, riso) show changes in full.
- **CLR-03** · Adjust the file, then print it (owner: build order: L4, print-adjust design): the limit applies to the change; the unadjusted picture and the final file-black are not gamut-limited.
- **CLR-06** · Black-point compensation and gamut clip (owner: build order: L4, print-adjust design): black-point compensation (`color/blackpoint.ts`) is not wired into the pipeline.
- **CLR-10** · Adjustments stored per picture (owner: build order: L4, print-adjust design): the card's own photo has no adjustment.
- **CLR-12** · Paper change re-prints adjustments (owner: build order: L4, print-adjust design): no disabled state or note in silhouette mode.
- **CLR-14** · Glue and shadows see the adjusted print (owner: build order: L4, print-adjust design): See the row for what is still missing.
- **CLR-17** · Live preview of the finished result (owner: build order: L4, print-adjust design): what the user sees while dragging is not measured.
- **CLR-18** · Finished look shown while dragging (owner: build order: L4, print-adjust design): frame-by-frame behaviour during a drag is not measured.
- **CLR-23** · One undo step per adjustment (owner: build order: L4, print-adjust design): labels carry no value or picture count; no presets or test prints.
- **CLR-30** · Photo colour section placement (owner: build order: L4, print-adjust design): no "Card photo colour" under Style > Background.
- **CLR-31** · Colour controls accessible (owner: build order: L4, print-adjust design): no axe run or reading-order check.
- **CLR-32** · Default and suggested paper colours are colours of paper (owner: team/true-colours): the limits are not from measured sheets; the blind test has not been repeated.
- **CLR-33** · Sheets of one colour differ a little, by skill (owner: team/true-colours): the amounts are estimates; the card face and printed things keep their colour; older piece-to-piece differences remain beside it.

**Rendering (RND)**: 64 rows

- **RND-001** · Hand-crafted look through shaders (owner: build order): No side-by-side check against real paper photos; the realism items R-01..R-19 are still to build (W3 rc S1, W5 render-realism-a, W6 render-realism-b).
- **RND-012** · Per-style tables include Cut & Glue (owner: build order: W1 model-mixer S0a (STYLE_MAKER); L1-L6 later designs (build_plan D21)): the later designs' tables (STYLE_MAKER, UI, workspace, glitter and stickers, print adjust, contact) are not built, so none carries a cutglue row yet and the STYLE_MAKER compile-time guard does not...
- **RND-018** · Style defaults usable untouched (owner: lead, final end-to-end review (NFR-034)): 'looks good and is pleasant to work on' has no recorded per-style visual sign-off (the 11-style gallery sheet and new-card shots sit in the scratch folder, not the repo), and three scanner styles...
- **RND-019** · Every setting has a good default (owner: every wave: usability pass (UI-72)): no test or review covers 'every setting': the lights and table presets, the paper, glue and cut sliders outside the style tables, the Letter colours panel and every control added later have not been...
- **RND-025** · Demo cards keep their acutance (owner: build order: W4 capture C): at export scale 2 the deep chart reads 0.92 to 0.946 for the camera-captured styles (Cut & Glue 0.927 at skill 0, 0.936 at its own skill, 0.946 at 1; Diorama 0.920 to 0.936) and is only...
- **RND-028** · Lo-fi looks bounded and crisp (owner: build order: W1 capture-B (VHS, CRT); W4 capture C (retro)): the bound is not 1.60x: the compact digicam measures 1.86x Clean at export scale 1 and the gate allowance was raised to 1.9x on 18 Dec (LIMITS.edgeExempt, app/src/harness/scenes/blurGate.ts:99), so...
- **RND-034** · VHS and CRT default to the crisp end (owner: build order: W1 capture B): there is no VHS or CRT render stage in `app/src/render` yet (only the model and plan code), so the luma edge rise toward 1 px at 720, the chroma smear toward 16 px and the sharp CRT beam cannot be...
- **RND-040** · Defaults never overwrite user edits (owner: build order: W3 model-mixer S0c): the entry says an untouched camera counts as the style's at any skill; the code accepts only the current skill's capture (`styleDefaults.test.ts:251-260` asserts a camera made for...
- **RND-047** · Fit-to-view with render off (owner: build order: L8 deferred items): fit does not use the working view. `fitRect` and `fitKey` stay on the full project (`app/src/ui/viewport/viewActions.ts:26-40`; comment at `Viewport.tsx:171-173`), so with an...
- **RND-055** · White card exposure range (owner: lead decision 18 Dec: clip exemptions accepted): the median is 229, not about 210; and the scanner looks (+6.8 % clipped, white x0.92), high-speed film (+6.9 %) and the Zine, Silhouette and Tissue scans (+0.6 to +1.45 %) do clip. These...
- **RND-060** · Up to two coloured shadows (owner: build order: W5/W6 render-realism): No measurement that the key shadow under the Christmas preset lowers b\* by 3-8.
- **RND-063** · Photographer silhouette in rooms (owner: build order): Calibration of the room reflections (R-14, W5 render-realism-a, RG7).
- **RND-069** · Foam-raised pieces cast offset shadows (owner: build order): Penumbra from the light's source size (R-02, W3 rc S1 / W6 render-realism-b).
- **RND-074** · Sub-pixel detail averages, never aliases (owner: build order): No aliasing/moire gate.
- **RND-075** · Shading in linear light (owner: build order: W5/W6 render-realism): Compositing and accumulation happen on sRGB-encoded values, not linear light.
- **RND-078** · One reflection source; matte stays stable (owner: build order: W5/W6 render-realism): No test that matte paper stays within a colour difference across rooms.
- **RND-084** · Christmas evening lighting numbers (owner: build order: W5 render-realism-a (with RND-060); the lead restates the ambient and lamp numbers first): ambient is 0.32 against the stated 2-5 %, the lamp is 2800 K not 2700, and nobody measured paper R/B or background luma under the preset (no test or script does). The render-defaults job was asked to...
- **RND-091** · Camera settings grouped apart from room (owner: build order): Split of photographer and camera rows (capture-B A-3, W1).
- **RND-105** · Capture gallery and sub-types (owner: build order): toy camera, clay and early 3D are not shipped (`render/capture/caps.ts`).
- **RND-107** · Capture modes that are never cut (owner: build order): Studio and 90s computer art 256, 16 and 1-bit ship; Clay does not.
- **RND-109** · Gallery thumbnail for every mode (owner: build order): vhs and crt thumbnails (W1 capture-B A-7).
- **RND-113** · Capture framing options (owner: build order): Whole-frame (4:3) framing ships in W1 capture-B.
- **RND-115** · Editable date stamps (owner: build order): VHS stamp on screen (W1 capture-B).
- **RND-116** · VHS real video grid and OSD (owner: build order): VHS rendering (W1 capture-B).
- **RND-119** · Film grain strength without tiling (owner: render-defaults job): No measurement of grain strength at fit zoom.
- **RND-120** · Realistic camera noise model (owner: build order): the RG21 measurements (falling SD curve, blue noisiest under tungsten) are not checked.
- **RND-122** · Capture dust visible on dark paper (owner: build order): Luminance-relative dust tone (capture-B A-9, W1).
- **RND-124** · An unready capture shows the last frame: See the row for what is still missing.
- **RND-127** · No tile seams in threshold looks (owner: build order): No repo test for seams.
- **RND-128** · Capture export matches the viewport (owner: build order): Colour-difference gate in the repo (W1 capture-B).
- **RND-129** · No moire; CRT mask visible (owner: build order): no zoom sweep for moire or CRT mask visibility.
- **RND-131** · Textures stay sharp and detailed at every zoom (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-132** · Textures are infinite-zoom textures (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-133** · The cutting mat is a limited-size mat lying on a table (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-134** · The mat and the table follow the light and the zoom rules (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): the shared model for the photographed table (W7, RND-149 not built); no recorded browser or GPU look in this audit.
- **RND-135** · The visible region is rendered at device resolution above one device pixel per canvas pixel (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-138** · Default views and exports at 300 dpi or below are pixel-identical after the zoom work (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-139** · Supported zoom range and its limits (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-140** · Interaction keeps the picture sharp (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-143** · The work surface is a finite mat of a standard size on an infinite table (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-144** · The mat shows its thickness, grid, rulers and angle lines at every zoom (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-145** · The table has its own texture and light (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-146** · Zoomed-in views stay inside memory and frame budgets (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **RND-151** · A slight ambient-occlusion shadow where a piece lies on top of another piece (owner: edge occlusion job): See the row for what is still missing.
- **RND-152** · The occlusion depends on the step height: paper thickness, elevation and what is underneath (owner: edge occlusion job): See the row for what is still missing.
- **RND-153** · The occlusion looks right untouched and can be adjusted or turned off (owner: edge occlusion job): See the row for what is still missing.
- **RND-154** · The tape has the same soft edge shadow as a piece (owner: edge fibres job, tape lane T1): See the row for what is still missing.
- **RND-155** · The tape ring is drawn in the glue-pass tape shader with the paper ring's laws (owner: edge fibres job, tape lane T1): See the row for what is still missing.
- **RND-156** · Tape has a thickness per kind (owner: edge fibres job, tape lane T1): See the row for what is still missing.
- **RND-157** · The tape ring changes the look once, and is gated (owner: edge fibres job, tape lane T1): See the row for what is still missing.
- **RND-158** · Every edge has a little fibre texture: loose fibres and fuzz stick out (owner: edge fibres job): See the row for what is still missing.
- **RND-159** · The fibres are a shader-side hair field in paper millimetres, not geometry (owner: edge fibres job, lane F1): See the row for what is still missing.
- **RND-160** · Edge fibre length, density and angle come from the paper and the tool (owner: edge fibres job, lane F0 tables): See the row for what is still missing.
- **RND-163** · Printed, photo, card and tape edges get fibres by the same model (owner: edge fibres job, lanes F1 and F2): See the row for what is still missing.
- **RND-164** · The fibres are gated, change the look once, and stay inside the compile budget (owner: edge fibres job, lane F3): See the row for what is still missing.
- **RND-165** · Edge hairs are a little bolder at the normal view (owner: owner decisions build, docs/DECISIONS.md): See the row for what is still missing.
- **RND-166** · The edge shadow is darker and falls off quicker (owner: owner decisions build, docs/DECISIONS.md): See the row for what is still missing.
- **RND-167** · The edge shadow takes some colour from the nearby pieces (owner: owner decisions build, docs/DECISIONS.md): See the row for what is still missing.
- **RND-168** · The desk shows the camera look in the view (owner: owner decisions build, docs/DECISIONS.md): See the row for what is still missing.
- **RND-169** · Zoom, mat and table answers confirmed (owner: owner decisions build, docs/DECISIONS.md): 16x zoom (W4, W8), fine noise (W6) and the photographed table are not built; the A4 rung for tiny cards still exists.
- **RND-170** · Edge and look answers confirmed (owner: owner decisions build, docs/DECISIONS.md): Wet-glue flattening of hairs (later) and the photographer reflection are not built.
- **RND-171** · The desk gets noise, tone and white balance from the capture (Render view only) (owner: zoom-desk-capture build): See the row for what is still missing.
- **RND-172** · Every piece darkens a little toward its edge on all sides (omnidirectional edge shadow floor) (owner: edge-shadow-all-sides): See the row for what is still missing.
- **RND-173** · Edge shadow receiver tint (built; was a second RND-171, renumbered in the 20 Dec audit) (owner: edge-shadow-colour, docs/DECISIONS.md): See the row for what is still missing.

**Lettering (TXT)**: 4 rows

- **TXT-03** · Fonts legible at small sizes (owner: build order: tests-gates): No per-style legibility gate at the small size.
- **TXT-04** · Cut letters keep notches and counters (owner: build order: W2 csg (O22 lettering detail; legibility guard later)): notches are only tested at Weekend crafter and God-like (kid levels bridge them by design, notchFollow 0-0.35 at Daycare, gates.test.ts:252), W is in no lettering test, and 2 G12...
- **TXT-10** · Letter backings (owner: tests-gates): no test or recorded browser check renders each of none, font default, chip and outline.
- **TXT-15** · Copied words re-cut every letter (owner: build order: L1-L3, UI design): A fresh seed may also change ransom faces and random colours.

**AI (AI)**: 2 rows

- **AI-06** · Masks pick pixels; tools make the outline (owner: tests-gates): no test or recorded check with a furry subject shows the outline is a tool path, not the matte's hair.
- **AI-11** · Sticker outlines and sticker designs (owner: build order: L5, glitter and sticker design): No 0.5 alpha threshold, island drop or hole fill on the alpha.

**Document and editing (DOC)**: 77 rows

- **DOC-020** · Crash note leads with the card (owner: build order: H3b, W2): Wired; the real-crash walkthrough in a browser and a startup-flow test are still missing.
- **DOC-029** · WebGL context loss note and checkpoint (owner: tests-gates): See the row for what is still missing.
- **DOC-030** · Backend crash note (owner: tests-gates): See the row for what is still missing.
- **DOC-042** · Session header and captured events (owner: tests-gates): no test covers the window error, rejection, long-task (1 s) and memory (60 s, 80 %) listeners.
- **DOC-059** · Before-save steps strip private data (owner: build order: H3a, W2): `project/saveHooks.ts` (registered before-save steps) was never built.
- **DOC-082** · Persistent mode leaves marks (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): no Dry fit / Stuck down mode (a piece counts as stuck when its own glue is not none), nothing is drawn, no look in the running app.
- **DOC-089** · Count the dry-fit moves option (owner: build order: mark design waves M1 (W1): See the row for what is still missing.
- **DOC-092** · Editing-mode switch controls (owner: build order: mark design waves M1 (W1): the 'Yes, as if glued all along · N marks' answer with hover preview (the recorder and the answer are now built, see DOC-087; a lifted glued piece also marks the piece beneath where they overlap: model/peelMarks.ts beneathMarks, state/peel.ts, state/__tests__/...
- **DOC-112** · Peel marks spatial structure (owner: build order: mark design waves M1 (W1): See the row for what is still missing.
- **DOC-114** · Torn paper colours are physical (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): no per-paper tint, no print-depth rule, no whiskers.
- **DOC-115** · Glue residue tints (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): no per-glue tints, aged ghosts, dark-base haze or gloss halving.
- **DOC-116** · Peel mark outline matches the piece (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): IoU, edge error and angle were never measured.
- **DOC-117** · Glue residue tide line (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): not measured against the 1.4-2.4x bar.
- **DOC-120** · Lifting tape corners (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): no careful-versus-ripped split and no aged yellow adhesive.
- **DOC-121** · Lifting foam pads (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): no crumb islands.
- **DOC-131** · Peel marks are deterministic (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): no baking, so no pixel-identity test.
- **DOC-132** · Peel event caps (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): the 400 KB cap, the dry-fit move cap and the one-time status.
- **DOC-138** · Dry fit gets nothing from peel code (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): the pixel-identical render check, nothing renders peels yet.
- **DOC-139** · Peel marks baked in a worker (owner: build order: mark design waves M1 (W1), M3a (W2), M2 (W3), M4 (W4), M3b (W5), M5 (W6)): it bakes on the main thread, not in a worker;
- **DOC-140** · Rips can leave a glued scrap (owner: build order: L1-L3, UI design): the scrap is not kept as a mark.
- **DOC-141** · Peel curl starts where marks start (owner: build order: L1-L3, UI design): marks store no start corner; it is derived from the peel mark seed.
- **DOC-149** · Delete randomness seeded and stored (owner: build order: L1-L3, UI design): outcomes are kept in memory by step id, not saved in the file.
- **DOC-159** · Mood never punishes (owner: build order: L1-L3, UI design): "same frame" is not measured.
- **DOC-166** · Closed-form paper animations (owner: build order: L1-L3, UI design): drawn on a 2D canvas, not WebGL2; 60 fps is not measured.
- **DOC-169** · Crumple damage defined once (owner: build order: L1-L3, UI design): put-back damage figures exist (fx/damage.ts) but nothing shows them.
- **DOC-177** · For keeps put-back shows damage (owner: build order: L1-L3, UI design): the card shows bare fibres where paper stayed, not bits of the piece's colour; no hinge tied to the bend that was animated; no jerky un-crumpling animation; Undo of a delete is still an exact undo (DOC-106).
- **DOC-178** · Deleted pieces land on the desk (owner: build order: L1-L3, UI design): fx/events.ts raises the event but nothing listens: the desk decides and places its own record.
- **DOC-179** · Deleting several pieces (owner: build order: L1-L3, UI design): no test runs the delete stage, so the 4 is not tested; the test 'DOC-179: top piece first, 25-45 ms apart, last start within 300 ms; stagger() marks the 10 largest full'...
- **DOC-183** · A deleted piece rests off the card (owner: build order: L1-L3, UI design): events only: nothing listens to them.
- **DOC-184** · Deleting a sticker (owner: build order: L1-L3, UI design): sticker peel and fold are built; marks do not appear as the front passes.
- **DOC-194** · Desk mess follows faders live (owner: build order: workspace roles, workspace design): uses the single skill value, not the Tidiness and Cutting faders.
- **DOC-197** · Laser and die waste on the desk (owner: build order: workspace roles, workspace design): only the laser (and knife) leave a waste sheet; no separate die-cut sheet waste.
- **DOC-198** · Sticker backings on the desk (owner: build order: workspace roles, workspace design): the kiss-cut backing with a sticker-shaped gap exists in desk/shapes.ts but nothing in the app sets it.
- **DOC-200** · The desk is part of undo (owner: build order: workspace roles, workspace design): no scripted run of all the undo scenarios.
- **DOC-285** · Fetch a thrown-away piece back (owner: team/desk-scraps): not by dragging in 3D paper and Ray traced; offcuts, tape wads and backings cannot be taken; a half or a letter comes back without the pen lines drawn on the piece; creases are drawn on the piece,...
- **DOC-270** · The pet in the picture sings, with real recorded barks: See the row for what is still missing.
- **DOC-209** · Stretched pieces stay sharp; old cards unchanged (owner: stretch polish (later): no byte-for-byte pixel diff of an unstretched card against the build before the change (the indirect evidence is the pinned goldens, bit-exact matrix tests and the render gates passing); cut features (margin, rim, wobble) across the squeezed axis shrink at lar...
- **DOC-211** · Side handles for several pieces and for tape (owner: stretch polish (later): a rotated piece in a stretched group is approximated without shear (the union's anchored edge can drift about 3 px); on a thin tape strip the end chips hide below 44 screen px at small zoom (the corner chips still work); the glue lane decides whether glue dots...
- **DOC-212** · Group layers (owner: build order: layer groups G1 to G3 (before Wave 1)): See the row for what is still missing.
- **DOC-213** · A group is an organising device, never a new kind of paper (owner: build order: layer groups G1 to G3 (before Wave 1)): the source scan that finds no group in build, render, cut, glue or fonts (GRP-22), and a pixel comparison of a grouped and an ungrouped card.
- **DOC-214** · Groups are stored beside the flat layer list (owner: build order: layer groups G1 to G3 (before Wave 1)): the byte-identical round trip of every fixture and demo card (GRP-02).
- **DOC-215** · Grouping and ungrouping change no render (owner: build order: layer groups G1 to G3 (before Wave 1): no test compares buildKey, build count or pixels of a card before and after grouping (GRP-03 to GRP-05), and the status line saying pieces were gathered is unverified.
- **DOC-216** · Group and Ungroup commands (owner: build order: layer groups G1 to G3 (before Wave 1)): a Put in a group submenu and group icons in the menu (open question UI-G12 and UI-G13).
- **DOC-217** · Nesting, groups of one and empty groups (owner: build order: layer groups G1 to G3 (before Wave 1)): nesting beyond one level is not exposed in the interface yet (first release is one level).
- **DOC-218** · Hide and lock on a group are inherited (owner: build order: layer groups G1 to G3 (before Wave 1)): the eye and lock controls on group rows, the baking on ungroup in the interface (the model operation is tested).
- **DOC-219** · Moving, turning, scaling and flipping a group (owner: build order: layer groups G1 to G3 (before Wave 1): the re-cut on release inside the same step (GRP-15, D5: the store has no commit hook for it yet).
- **DOC-223** · The Layers list is a tree (owner: build order: layer groups G1 to G3 (before Wave 1)): thumbnail piles and the App look tilt (both deferred by G1), a numbered side-by-side of the flat card against the committed one.
- **DOC-224** · Drag and drop of groups has a keyboard equal (owner: build order: layer groups G1 to G3 (before Wave 1)): spring-open and auto-scroll while dragging (second step), the level pick while dragging (cut).
- **DOC-225** · The Layers tree is keyboard- and screen-reader-complete (owner: build order: layer groups G1 to G3 (before Wave 1)): the Shift+F10 menu (the list right-click menu is deferred), a screen-reader pass.
- **DOC-226** · Group controls are at least 44 px with 13 px text and fit every theme (owner: build order: layer groups G1 to G3 (before Wave 1)): See the row for what is still missing.
- **DOC-227** · Properties of a group (owner: build order: layer groups G1 to G3 (before Wave 1)): group-wide paper, cut and glue changes (the card says plainly that changes apply to the pieces picked).
- **DOC-228** · Delete, duplicate, copy and paste of groups (owner: build order: layer groups G1 to G3 (before Wave 1)): the paste of real OS clipboard files in the headless test, and the desk scrap report (no desk exists yet).
- **DOC-229** · Open or closed is remembered per card in the browser (owner: build order: layer groups G1 to G3 (before Wave 1): stale-id pruning is lane S's and only unit-tested.
- **DOC-230** · Cards with groups save, reopen and repair (owner: build order: layer groups G1 to G3 (before Wave 1)): the headless file round trip with the real interface (scenario S9) and the saved history check (GRP-11).
- **DOC-231** · Group steps are in saved history, autosave and crash restore (owner: build order: layer groups G1 to G3 (before Wave 1): the history codec is not wired into saving, opening or autosave (DOC-046, DOC-057), so no group step is yet stored in a file or crash record.
- **DOC-232** · One user action is one undo step with a plain label (owner: build order: layer groups G1 to G3 (before Wave 1)): the saved-history check (GRP-11).
- **DOC-233** · Export honours group visibility only (owner: build order: layer groups G1 to G3 (before Wave 1): the `exportPng` pixel comparison against the same pieces hidden one by one (GRP-09).
- **DOC-234** · Group controls declare Simple or All (owner: build order: layer groups G1 to G3 (before Wave 1): the piece-row eye, lock and height stepper, and two Properties scopes without a level (Simple S2).
- **DOC-236** · Group wording is plain (owner: build order: layer groups G1 to G3 (before Wave 1)): See the row for what is still missing.
- **DOC-237** · Group ids never disturb seeded ids (owner: build order: layer groups G1 to G3 (before Wave 1): the `?ids=fixed` pixel comparison of a card with and without a group elsewhere.
- **DOC-238** · Glued pieces move as one inside a group (owner: build order: layer groups G1 to G3 (before Wave 1): the mark recorder's own gate (no peel event while a glued pair moves in a group), which is the named request to the mark job.
- **DOC-239** · Side handles and groups (owner: build order: layer groups G1 to G3 (before Wave 1): the 20-member drag re-cuts nothing until release (with GRP-15).
- **DOC-244** · Saved cards keep 150 undo steps by default (owner: build order: H3a, W2): See the row for what is still missing.
- **DOC-246** · History steps preview when hovering (owner: hover preview): See the row for what is still missing.
- **DOC-252** · Folding is offered for a new card: a choice in the New card dialog. A tenth control there breaks the dialog's Simple budget (at most half of All once All has 10 controls, and Simple has 8), so it needs the owner's say.
- **DOC-253** · The fold of the open spread looks like one scored sheet: not seen by the owner; no crack on dark printed card.
- **DOC-254** · Print a folded card: not tried on a real printer.
- **DOC-258** · Printing leaves a white card’s paper bare: not tried on a real printer.
- **DOC-268** · The folded card opens, closes and stands in 3D paper: light through paper, 30 pictures a second while moving (median 45 ms, about 22 a second, at 99–100 % processor load; not measured on a quiet machine).
- **DOC-272** · A drawing becomes a card of real paper pieces: only tried on pictures made by a program, never on a real photo of a real drawing.
- **DOC-273** · The card can be crumpled into a ball, thrown and smoothed out again: the edge is still straight in a JPEG or a post without a table, in the two inside pages as one picture, in VHS and CRT looks without a table, in the advent calendar, while a match is held or parts...
- **DOC-274** · Cards with parts that move, from ready-made mechanisms: nothing has been built in real paper, so the measures are not checked.
- **DOC-287** · Moving parts keep out of the strip along the card's edge (owner: cloud/mech-strip): a door over a picture (one wider than half the card opens past the edge and says so, docs/MECHANISMS.md) and jumping jacks glued for keeps can still reach the strip (by up to about 1 mm).
- **DOC-281** · Sewing on the card: lines, words, buttons, and stitches instead of glue: nothing sewn in real paper to compare; a sewn piece's edges barely lift.
- **DOC-284** · Pictures made of pin holes that shine by candlelight: nothing pricked in real paper to compare; the folded card in 3D paper was not looked at.
- **DOC-280** · Spill cocoa on the card, as a real part of it: See the row for what is still missing.

**User interface (UI)**: 35 rows

- **UI-01** · Whole UI in cut-out paper style (owner: build order: L1-L3, UI design): the cutting mat, crash notes and lightbox draw their own buttons; History has one native checkbox.
- **UI-02** · UI looks physically made (owner: build order: L1-L3, UI design): the same surfaces as UI-01 keep their own controls.
- **UI-03** · Buttons look like paper pieces (owner: build order: L1-L3, UI design): the cutting mat, crash notes and lightbox draw their own buttons.
- **UI-04** · Every control drawn as cut paper (owner: build order: L1-L3, UI design): the cutting mat, crash notes and lightbox draw their own controls.
- **UI-06** · Control boxes never move (owner: build order: L1-L3, UI design): some card classes still move on hover (.cm-print, .pk-style-card, .pp-preset, .pp-card, .pp-mood-item, .pp-cat-row, .pp-lib-tab).
- **UI-07** · Labels barely move (owner: build order: L1-L3, UI design): the hover moves of UI-06 shift labels by more than 1 px.
- **UI-08** · Paper tilt and offset caps (owner: build order: L1-L3, UI design): large panels ignore --pk-rough.
- **UI-10** · Desk text sits on paper slips (owner: build order: L1-L3, UI design): status bar, footnote and library slips are paper; not every screen has been swept.
- **UI-11** · Paper listbox replaces the native select (owner: build order: L1-L3, UI design): row height per level.
- **UI-14** · Ticket-strip segmented control (owner: build order: L1-L3, UI design): TicketStrip is used only in the kit gallery; the status bar mode switch has the same look but no arrow keys (`ModeSwitch.tsx`).
- **UI-22** · UI look preferences stored locally (owner: build order: L1-L3, UI design): No version field and no single normalising entry point for UI prefs.
- **UI-23** · Quick tab-change animation (owner: build order: L1-L3, UI design): Not verified: the full trace for all 20 tab pairs, a mid-range or low-end machine and a real display with a scrollbar.
- **UI-24** · Tabs as index dividers (owner: build order: L1-L3, UI design): Not verified: the full trace for all 20 tab pairs, a mid-range or low-end machine and a real display with a scrollbar.
- **UI-25** · Tab animation feel by skill (owner: build order: L1-L3, UI design): Not verified: the full trace for all 20 tab pairs, a mid-range or low-end machine and a real display with a scrollbar.
- **UI-27** · Prewarmed tabs open fast (owner: build order: L1-L3, UI design): Not verified: the full trace for all 20 tab pairs, a mid-range or low-end machine and a real display with a scrollbar.
- **UI-28** · Panes keep their scroll position (owner: build order: L1-L3, UI design): Not verified: the full trace for all 20 tab pairs, a mid-range or low-end machine and a real display with a scrollbar.
- **UI-30** · Rapid tab switching behaves (owner: build order: L1-L3, UI design): Not verified: the full trace for all 20 tab pairs, a mid-range or low-end machine and a real display with a scrollbar.
- **UI-31** · Paper enter and exit for overlays (owner: build order: L1-L3, UI design): Not verified: the full trace for all 20 tab pairs, a mid-range or low-end machine and a real display with a scrollbar.
- **UI-32** · Animation durations same at every craft (owner: build order: L1-L3, UI design): Not verified: the full trace for all 20 tab pairs, a mid-range or low-end machine and a real display with a scrollbar.
- **UI-33** · Closing overlays are inert (owner: build order: L1-L3, UI design): Not verified: the full trace for all 20 tab pairs, a mid-range or low-end machine and a real display with a scrollbar.
- **UI-34** · Skill-change UI animation looks good (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **UI-35** · Skill change as a paper wave (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **UI-38** · Only looks follow during a drag (owner: build order: L1-L3, UI design): no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- **UI-41** · Less motion setting (owner: build order: L1-L3, UI design): No in-app 'Less motion' setting.
- **UI-42** · Visible keyboard focus (owner: build order: L1-L3, UI design): some surfaces draw their own outline only (glitter, desk, diagnostics and crash screens).
- **UI-47** · Warm-up overlay while compiling: audit 20 Dec: built, not seen in a recorded browser check of its own; unit test added 20 Dec (`app/src/ui/viewport/__tests__/engineStatus.test.tsx`: shown with title, text, spinner and `role=status` while warming; gone when ready; not shown for a build alone);...
- **UI-63** · Plain laser and die descriptions (owner: build order: L4, print-adjust design): No separate laser and die tools with their own plain descriptions yet.
- **UI-68** · Render tab works in all themes (owner: UI usability job): No recorded check in all six themes and no 340 px tab-bar fit check.
- **UI-71** · Headless usability pass (owner: every wave: usability pass (UI-72)): the repo has per-feature headless scripts (`app/tests/ui/*.mjs`, for example `defaults.mjs`, `level.mjs` and `groups.mjs` check console errors, aria labels, themes and sizes), but no script runs the...
- **UI-73** · Higher-impact settings placed higher (owner: every wave: usability pass (UI-72)): the open question UI-A2 (Position first?) and every control later waves add (the Width and Height fields, Simple interface levels) still has to be placed by this rule.
- **UI-74** · Settings ordered by measured impact (owner: every wave: usability pass (UI-72)): the impact table is in design notes, not in the repo; the only fold for low-impact controls is the Render tab "More" group; new controls are not measured yet.
- **UI-106** · Glue strokes turn with a group (owner: owner decisions build, docs/DECISIONS.md): See the row for what is still missing.
- **UI-108** · Interface answers confirmed (owner: owner decisions build, docs/DECISIONS.md): Built as stated; only the Colour range label was re-verified in this pass.
- **UI-111** · Always show whether I am in Dry fit or gluing stuff down (owner: this session): the real Dry fit / Stuck down / For keeps modes of DOC-079..139 are not built (no mode switch, no peel marks, no glue clock): every default style gives every piece a glue, so a fresh card reads Stuck down, and moving a piece is always free.
- **UI-114** · New pieces start Loose, with a "Fix in place" button (owner: this session): a look in the running app; peel marks and a glue clock (DOC-079..139) are still not built, so a fixed piece can still be moved without marks.

**References, research and explainer (REF)**: 2 rows

- **REF-13** · Glitter checked on real photos (owner: build order: L5, glitter and sticker design): no recorded G-R1 to G-R5 side-by-side sheet found in the repo; the full photo review (G4) is not done.
- **REF-49** · Real photos of hot glue and duct tape tears (owner: hot-glue and duct-tape jobs): 8 is short of the 10 to 20 asked for (Wikimedia Commons answered HTTP 429, Pexels refused the automated request, Unsplash and Pixabay had almost nothing usable); no photo shows a thin film or squeeze-out along a glued paper edge, strings lying on paper in clos...

**Process and non-functional (NFR)**: 20 rows

- **NFR-020** · Co-Authored-By trailer: 8 non-merge commits up to fb73d84e lack it: the initial commit, 2 backlog commits of 20 Dec, a paper commit and 2 drag fixes of 23 Dec, and the 2 ledger-fix commits of 23 Dec (made without trailers...
- **NFR-057** · Version field on every stored format (owner: build order: W1 M1): Peel state does not exist yet.
- **NFR-085** · Frame and build time budgets (owner: build order: tests-gates): No gate for the 400 ms piece build from a full-card photo.
- **NFR-087** · Glue map under 100 ms (owner: build order: tests-gates): The test asserts < 500 ms, not < 100 ms (its comment says 55-75 ms).
- **NFR-089** · First frame under 5 s (owner: build order: tests-gates): No recorded cold-start < 5 s measurement.
- **NFR-096** · No getExtension after compiles start: the 3D paper mode on the same context asks later, after the main kit has started compiling (`three/mode.ts:6`, `three/render/ThreeRenderer.ts:191`, `three/render/workDesk.ts:127`); no test or grep...
- **NFR-115** · History cost budgets (owner: build order: H2 W1, H3 W2): G5, G7, G8, G10, G11 need the wired app.
- **NFR-118** · Paper and lighting budget (owner: build order: tests-gates): No recorded numbers for compile +20 %, shadow 60 ms, 12 MB. Baselines recorded 20 Dec by `app/tests/budget/budget.mjs` (golden `tests/budget/golden/budget.json`, RTX 3080 via ANGLE/D3D11, headless):...
- **NFR-119** · Export matches the viewport (owner: build order: W1 capture-B (G8 viewport-against-export gate, with RND-127 and RND-128)): there is no viewport-versus-export comparison in delta L* at all (G8 compares edge widths, not tone or colour; no Lab code in tests). No repo test checks tile seams (RND-127). Exports are not...
- **NFR-120** · Capture cost budget (owner: build order: capture B W1, capture C W4): No recorded compile and frame-cost numbers; gate scripts come in W1/W4. Partial 20 Dec (`app/tests/budget/budget.mjs`, RTX 3080 via ANGLE/D3D11, headless): render-table cold compile 1.1 s,...
- **NFR-121** · Clean capture cost (owner: build order: capture B W1, capture C W4): No recorded compile and frame-cost numbers; gate scripts come in W1/W4. Partial 20 Dec: `app/tests/budget/budget.mjs` measures the whole static frame of the demo card (Clean is the default capture),...
- **NFR-122** · Capture programs prefetched: the VHS and CRT screen looks draw with 'render-present-look' and 'render-present-view-look', which are not in that list and compile on first use (`render/Renderer.ts`, look.kind > 0); test 'VHS and...
- **NFR-123** · VHS and CRT budget (owner: build order: capture C, W4): No recorded VHS/CRT costs or VRAM numbers.
- **NFR-124** · Render-off at least as fast (owner: none): G17 fails only on new shader programs (`blurgate.mjs` G17); it measures the frame times but never fails when render off is slower.
- **NFR-126** · Realistic cutting cost limit (owner: build order: scissors calibration pass after W6 (lead decision 9.1 item 1)): no before/after for the ornament, and lettering has only the absolute 120 ms budget; the plan stage takes 24.7-29.9 ms against a 4 ms target and the per-hole grids 0.39-0.59 ms against...
- **NFR-137** · Glitter performance budget (owner: build order: L5, glitter and sticker design): the idle-frame and per-frame glitter-pass timings.
- **NFR-144** · Groups cost nothing when unused and little when used (owner: build order: layer groups G1 to G3 (before Wave 1): no GRP-17 benchmark test exists, so the 0.2 ms, 20 microsecond and 0.3 ms budgets were never measured. Design: `docs/LAYER_GROUPS.md`.
- **NFR-147** · Compile ledger for the new render programs (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9): See the row for what is still missing.
- **NFR-148** · Glitter program compile time (owner: build order: L5, glitter and sticker design): reaching 100-120 ms (idea: split the statistical path into its own lazily compiled program for views below 1.25 px per slot, which is the common view of a whole card).
- **NFR-149** · Gluesday is treated as a public project (owner: owner decisions build, docs/DECISIONS.md): Licence audit open: SAM License (Meta) and OpenRAIL++-M models are in use.

## Recent changes to fast-moving requirements

Some requirements changed several times within hours. The latest state wins everywhere; the older wording is kept below and in the *Superseded* lists. Times are UTC on 18 Dec 2026 unless a date is given.

### Names of the three answers, and what tape does (22 Dec)

- "Dry fit", "Stuck down" and "For keeps" are now shown as "leaves no mark", "leaves a mark" and "not allowed", after the question "Moving a stuck piece:" (DOC-269). Older rows below use the old names.
- Tape was for looks, with a button that fixed the pieces it crossed; it now holds them until it is lifted (GLU-154).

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
- Then the sliders were flipped and renamed to describe neatness (UI-50).
- 13:23 (U043): the user prefers the name Wonkiness: keep control names and only flip the direction (UI-49). The names were restored, with end labels such as "Ransom note" to "Neat" (UI-51, UI-52). UI-50 is superseded.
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
