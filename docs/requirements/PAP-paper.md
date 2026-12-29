## Paper (PAP)

Paper types and how they look: texture, imperfections, light passing through, grain, thickness, and the quality of paper and print. 64 requirements (17 met, 30 partly met, 3 designed, 13 planned, 1 superseded).

**PAP-01 · Paper types incl. the five named** — *Met* · user

- The user can set the paper type or effect of pieces, including at least thick paper, glossy paper, photo paper, magazine paper and newspaper.
- Source: U001, 17 Dec. The list ends in 'etc.', so more types are welcome.
- Check: The paper picker offers these five types (and more), and each renders visibly differently.
- Evidence: `app/src/model/papers.ts:9-123` (cardstock, glossy-photo, matte-photo, magazine, newspaper and 11 more); `app/src/ui/panels/LookSections.tsx:207-213` ('Printed on' chips); `app/src/ui/panels/StylePanel.tsx:122`; `app/src/render/Renderer.ts:1619-1622` (per-paper shading parameters).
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

**PAP-04 · Silhouette print mode** — *Partly met* · deduced

- The silhouette print mode prints nothing (the piece is plain paper cut to the subject's outline), and the silhouette style uses it for image-filled shapes too.
- Source: Deduced from work log 2 §3; work log 3 §5 item (j): Needed for the silhouette style; the photo showed through on shapes.
- Check: Silhouette style: no photo visible on any piece.
- Evidence: `app/src/render/shaders/piece.ts:229-231` (silhouette prints nothing); `app/src/model/styles.ts:323-335` (silhouette style; shapes use printMode silhouette); `app/src/render/Renderer.ts:1468-1473`. Audited 20 Dec: the style data and the shader branch exist, but no test pins that nothing is printed and no recorded browser or GPU look check is in the repo; built, not seen in a browser.
- Note: `styles.ts` has uncommitted edits by the render-defaults job; the silhouette entries are unchanged.

**PAP-05 · Posterize in a perceptual colour space** — *Partly met* · deduced

- Posterize reduces colours in a perceptual colour space (OKLab).
- Source: Deduced from work log 2 §7 (round 2 render); work log 3 §3 (PRINT OKLab posterizeC): Perceptual posterizing gives even-looking colour steps (cartoon style).
- Check: Code review; posterize harness scene.
- Evidence: `app/src/render/shaders/paper.ts:363-398` (linToOklab, posterizeC quantised in OKLab); `app/src/render/shaders/piece.ts:234-268`. Audited 20 Dec: shader code only; no unit test and no recorded browser or GPU check in the repo (built, not seen in a browser).

**PAP-06 · More paper surface texture** — *Met* · user

- The paper shader shows more surface texture.
- Source: U002, 17 Dec.
- Check: Close-ups of each paper type show fibre and surface texture comparable to real plain-paper photos.
- Evidence: `app/src/render/shaders/paper.ts:50-128` (paperSurf, paperForm); `app/src/model/papers.ts:144-223` (PAPER_SURFACES per paper); `app/src/render/shaders/finish.ts:354-369` (formation bake); `app/src/ui/panels/scene/ScenePanel.tsx:560` (Paper texture slider); work log 5: star patch SD gates met for printer 1.57 and kraft 5.89.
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

**PAP-10 · Formation via Kubelka-Munk mixing** — *Partly met* · deduced

- Paper formation (cloudiness) uses Kubelka-Munk mixing and a second baked texture.
- Source: Deduced from work log 4 §5 (paper design plan): Design choice to answer U002 (more texture, slight imperfections).
- Check: Code review of the paper shaders; papers scene.
- Evidence: `app/src/render/shaders/paper.ts:25-26` (u_paperTex2), 101-135 (paperForm, kmScale); `app/src/render/shaders/piece.ts:303-308`; `app/src/render/shaders/finish.ts:354-369`. Audited 20 Dec: code only; no test and no recorded browser or GPU check in the repo.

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
- Evidence: `app/src/render/imperfections.ts:67-71`; `app/src/render/shaders/piece.ts:461`; test `render/__tests__/imperfections.test.ts` 'rubbed patches: nothing to see on a handled card (0.35), clear on a well-loved one (review L11)'.
- Note: Assigned to capture phase A leftovers.

**PAP-17 · Kids' pencil traces at low skill** — *Met* · deduced

- Kids' pencil traces show 0-2 mm inside the cut on about half the perimeter when cut skill is below 0.5.
- Source: Deduced from paper design plan §1B; paper design open questions (kids' trace toggle): Serves U001 (hand-crafted look) for low skill.
- Check: Visual check at skill 0.25 vs 0.75.
- Evidence: `app/src/render/imperfections.ts:75-85`; `app/src/render/shaders/piece.ts:467-481` (line 0-2 mm inside the cut, wandering, on part of the perimeter); test `render/__tests__/imperfections.test.ts` 'trace line only for dyed shapes / text cut at skill < 0.5'.
- Note: Whether it needs its own toggle was left as a user question. Tension with PAP-18 (pencil traces only in the kindergarten style); see contradictions. Needs handling > 0. The old RISK (threshold compared look.cut.skill unconverted) is resolved: imperfections.ts:57-61 converts with ladderToResearch (see PAP-18; tests pass 20 Dec). Conflicts with PAP-18 only in wording.

**PAP-18 · Pencil traces only in kindergarten style** — *Met* (owner: none) · deduced

- Pencil trace lines appear only in the kindergarten style.
- Source: Deduced from work log 4 §7 (design decisions): Design decision.
- Check: Style gallery: pencil lines only on kindergarten.
- Evidence: Pencil traces follow skill, not style, as decided on 18 Dec (Req-OD2, docs/OPEN_QUESTIONS.md:109). render/imperfections.ts:57-61 converts the ladder skill with ladderToResearch and :83 draws a trace only for dyed shapes and text when the research value is below 0.5, which is ladder below .375. Tests: 'trace line only for dyed shapes / text cut below ladder .375 (research .5)' (imperfections.test.ts:103) and 'skill is a LADDER value: traces follow skill, not style (PAP-17/18)' (:113: Kindergarten .25 traces; every style at .375 or above, including Cut & Glue .5, zine .40, rustic .425, cartoon and tissue .475, shows none). Both test files (imperfections and cutSkillReads, 13 tests) pass on HEAD today. Of the 11 styles only Kindergarten Art Time (.25, styleIds.ts:38-50) is below the cut-off, so the style gallery still shows pencil lines only there by default.
- Note: Checked 18 Dec: The requirement text still says 'only in the kindergarten style'; reword it to 'follow skill, not style' (PAP-17 wins). The cut-off is ladder .375 (research .5), not Weekend crafter .5, so skills between .375 and .5 show none; if the owner meant every skill below .5, the threshold moves. The pencil band width of 0.3-0.4 mm (F3) was never checked: pencil traceW is 0.15-0.23 mm and marker 0.30-0.45 mm (imperfections.ts:86).

**PAP-19 · Paper subsurface scattering** — *Partly met* · user

- The paper shader simulates subsurface scattering (light entering and spreading inside the paper).
- Source: U002, 17 Dec. The user wrote 'maybe sub surface scattering'.
- Check: Thin paper glows softly where light passes through, and edges of light pieces look translucent rather than flat.
- Evidence: `app/src/model/papers.ts:132-142` (PaperSss), 203-222 (per-paper values); `app/src/render/Renderer.ts:176-189` sheetOptics; `app/src/render/shaders/paper.ts:19-22, 554-570` (Kubelka-Munk sheet optics); `app/src/render/shaders/piece.ts:564-583` (diffuse relief MTF, light through lifted parts, edge glow); `app/src/render/shaders/rig.ts:108`. Audited 20 Dec: the model and shader exist and the transmit/opaque split is pinned (thinPaperSeeThrough.test.ts), but the glow and softness have no test or recorded browser or GPU look check in the repo (built, not seen in a browser).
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
- Evidence: `app/src/model/papers.ts:206-209` (formMm 2: the 0.5-2 mm ripple; blotches removed); test `model/__tests__/paperSurfaces.test.ts` 'glossy photo paper: ... (review paper-K)'.
- Note: The summary only says 'glossy orange peel'; check the finding for the exact fix.

**PAP-30 · Construction edge rim brightness limit** — *Met* · deduced

- The construction-paper edge rim stays within ±3 % brightness on the far side (finding paper-E; measured +8/+12 %).
- Source: Deduced from work log 5 §5; work log 5 §7 (leftovers): Review gate not met in the paper work.
- Check: Edge rim measurement on construction paper.
- Evidence: `app/src/render/shaders/piece.ts:494-500, 520-523` (dyed cut core = sheet colour; bevel x0.3; measured lit side +4.6 %, far side -2.1 %); `app/src/render/shaders/rig.ts:89`.
- Note: Assigned to capture phase A leftovers.

**PAP-31 · Crinkled foil facets** — *Partly met* (owner: build order) · deduced

- Crinkled foil facets tilt ±30-40° so they catch both lamps and the dark room: its luminance histogram has 4-10 % below luma 40, 6-15 % above 250 and a median of 140-190.
- Source: Deduced from `RENDER_REALISM.md` §5 R-14, §6 RG7; insights_render R-14 (research notes, not in repo): Today foil has 0 % dark pixels and clips little.
- Check: RG7 on 08/metallic-foil ground truth.
- Evidence: build order D15 R-14 -> realism-a W5 (`environment.ts`, `environmentDefs.ts`), gate RG7 (design notes, not in repo). Missing: Foil crinkle facets exist (`app/src/render/shaders/piece.ts:342-371`) but the histogram targets are not met (research: 0 % dark pixels today).
- 25 Dec (status Planned to Partly met, checked in code and git, tests not run): foil has its facets (`app/src/render/Renderer.ts` foil facet texture). Missing: the brightness shares asked for above are not measured.

**PAP-32 · Optical brighteners respond to UV** — *Planned* (owner: build order) · deduced

- Optical brighteners respond to each light's UV share: per-paper OBA (printer 1.0, cardstock 0.7, photo and watercolour 0.4, magazine 0.3, unbleached papers 0) and per-light UV (window/daylight 1.0, softbox 0.3, lamp 0.1, candle/fire 0.02, LED and flash 0), so office paper looks bluer than kraft and newsprint only under window and daylight presets.
- Source: Deduced from U024 (18 Dec); U030 (18 Dec); `RENDER_REALISM.md` §3.4, §5 R-19, §6 RG20; insights_render R-19 (research notes, not in repo); build order: build_plan D15 R-19; print-adjust design §10 (P3): White paper under warm Christmas light (U004) should not glow blue.
- Check: RG20: office paper Δb\* −5 to −10 vs kraft only under window/daylight; none under candle/lamp.
- Evidence: build order D15 R-19 -> realism-a W5 (`papers.ts` oba), realism-b W6 (`light.ts` per-light UV), rc S2c W6; gate RG20 (design notes, not in repo); print-adjust design §10 P3 (design notes, not in repo). Missing: No OBA or per-light UV in code.
- Note: Δb\* target and per-paper values are unverified/est. Third release; same topic as research insight R-19. Also recorded as: "Papers with optical brighteners look bluer and brighter only under lights with UV (daylight and window most, LEDs, candles and fairy lights almost none), and fluorescent paper may reflect slightly more blue than falls on it."

**PAP-33 · Old projects get the new paper texture** — *Partly met* · deduced

- Old projects get the new paper texture (no look parity with older versions).
- Source: Deduced from work log 4 §7 (design decisions); work log 5 §5 (F7 by design): Design decision; later backed by U022 (no backward compatibility yet).
- Check: Open an old card: it renders with the new texture.
- Evidence: `app/src/render/Renderer.ts:1619-1622` (texture strength = finish.paperTexture ?? 1: files without the setting get the calibrated texture); `app/src/render/shaders/paper.ts:50-128` (no legacy texture path); design decision (work log 4 §7; work log 5 F7 by design). Audited 20 Dec: the fallback is `project.finish.paperTexture ?? 1` (Renderer.ts:1669, 2251; line numbers drifted from the 1619-1622 above); no test opens a project without the field.

**PAP-34 · Grain gives direction-dependent properties** — *Partly met* (owner: build order) · user

- Some paper types have properties that depend on direction (grain).
- Source: U020, 18 Dec. The user wrote 'pine direction': the grain direction.
- Check: Papers with grain store a grain direction, and that direction changes how they cut or tear.
- Evidence: `app/src/cut/context.ts:17-22, 31-39` (grainFactor); `app/src/cut/torn.ts:49-50, 163-165` (tears straighter along the grain; newsprint 0.4, others 0.55); `app/src/cut/folded.ts:278-281, 491-501`; `app/src/cut/index.ts:77-81` (grain per sheet); `app/src/render/shaders/paper.ts:63-65` (texture in grain space). Update 21 Dec (seen: no): per-paper grain table `PAPER_GRAIN` (strength + longFibre) in `app/src/model/grain.ts`; sideways pull toward the grain in scissors (`cut/snips.ts`), knife (`cut/strokes.ts` hand, set in `cut/knife.ts`) and torn (`cut/torn.ts`, long-fibre papers x1.5), scaled by strength x human (God-like 0); `glueCockleRidgeAngle` (`glue/glueMap.ts`) gives the cockle ridge direction. 25 Dec, as in the code: the pull is ON (`GRAIN_PULL_ENABLED = true`) and `cut/index.ts` applies it to TORN edges only, on purpose (a blade cuts straight through the fibres); tests `model/__tests__/grain.test.ts`, `cut/__tests__/grainPull.test.ts`. Missing: scissors and knife get no pull (turning it on would change saved cards); curl and motion do not use the grain data; the cockle shader has no ridge-angle uniform. Designed in contact design §5.2 (PAPER_CONTACT W1, csg W2-W3).
- Note: User requirement U020.

**PAP-35 · One grain angle per piece** — *Met* for pieces made from now on · deduced

- Each piece has one paper grain angle taken from the sheet it was printed on (along one sheet side ±0.06 rad), stored on the layer with an override field, and the shader grain equals the cut grain.
- Source: Deduced from U020 (18 Dec); U029 (18 Dec); contact design §5.2 (D24, F21); contact design §11.3 G29; contact design open questions O29; work log 4 §7 (design decisions); work log 5 §7; build order: build_plan D8 A3, D15 C6; `PAPER_MECHANICS.md` §12 change 17; insights_contact C6 (research notes, not in repo); insights_motion U9 (research notes, not in repo); build order D15: C6 (design notes, not in repo): Serves U020 ('properties dependent on orientation').
- Check: Gate G29 unit test: u_grain == BuiltPiece.grainAngle for every piece kind; the derived angle is stable per sheet seed.
- Evidence: `app/src/build/imageSources.ts:54-61` and `app/src/render/Renderer.ts:1615-1618` (image layers: cut and shader share one per-layer grain); `app/src/cut/index.ts:80-81`; test `build/__tests__/imageSources.test.ts:51` 'keeps paperSeed and grain when the cut seed changes'. Update 21 Dec (seen: no): when a layer sets grainAngle, cut and shader now share it (`BuiltPiece.grainAngle`). Missing: without grainAngle shapes and lettering still differ (seed vs layer id); Shapes and lettering take their cut grain from the cut seed (`cut/index.ts:80`) while the shader uses the layer id (`Renderer.ts:1618`), so they differ. 26 Dec 2026: new pieces (version mark drawV 6, cut as 5 is; pieces saved with 5 keep their shading) are shaded with the angle they are cut with: `build/oneGrain.ts` gives every piece source the angle of its sheet (`model/grain.ts` seedGrainAngle), `cut/index.ts` and all views read it from `BuiltPiece.grainAngle`; gate G29 is `build/__tests__/oneGrain.test.ts` (torn shape, tree, lettering, sticker: shaded = cut, stable per seed). Saved pieces keep their old look and cut. Not covered: tape strips; animation and desk tears read only the layer override; card-size look shows almost no difference (the grain of the body changes, the torn outline does not).
- Note: A per-layer override exists, with a control at level 'all' (CUT-107). Image layers already share the angle via `build/imageSources.ts` layerGrainAngle. Also recorded as: "Every piece stores one grain angle that the cut, the render and all animations use; copies cut from the same sheet keep the sheet's grain and dye lot." Replaces: Paper design review checklist: all pieces of a layer share a random 0 or 90° grain.

**PAP-072 · Thin paper waves under wet brush paint** — *Partly met* · deduced

- Thin paper with brush paint on it cockles in broad, low waves from the painted part: more on thin paper, hardly any on card, next to none at God-like; felt pen and crayon do not wave it. Never blur or dark smears.
- Source: Deduced from the realism goal (26 Dec 2026).
- Check: `spill/__tests__/paintWaves.test.ts`; look at a painted copy-paper card and piece in 3D paper tilted and in photos from above and aslant.
- Evidence: `spill/paintWet.ts` (brush strokes of the drawing that carry the mark `wave: 1`, so saved paint stays flat; amount by the paper's cockle and thickness and by the hand) and `spill/paintRelief.ts` (waves along the sheet's grain, added to each real sheet in `three/scene3d/build.ts`, so lifted corners stay and a thick card under a painted piece stays flat). In the 3D paper view they are worked out when the brush has rested 0.6 s; files take them at once. Seen 27 Dec 2026 in 3D paper and photos. Height (about half a millimetre) and spacing (about 40 mm) chosen by eye: no real photo of copy paper cockled by brush paint is at hand. Missing: none in the normal (flat) view, where the shading alone read as grey smudges; faint in a photo straight down and on a small piece; folded and standing cards in photos get none.

**PAP-36 · Grain stable across re-cuts** — *Met* · deduced

- A layer's paper grain angle stays stable across re-cuts (stable per-layer seed).
- Source: Deduced from work log 3 §5 item (f); work log 4 §7 (cutfix): The grain angle changed on every re-cut because it used the cut seed.
- Check: Change cut settings: grain direction unchanged.
- Evidence: `app/src/cut/index.ts:77-81` (grain from paperSeed, not the cut seed); `app/src/build/imageSources.ts:43-44, 49-52`; test `build/__tests__/imageSources.test.ts:51` 'keeps paperSeed and grain when the cut seed changes'.

**PAP-37 · Anisotropy strength per paper** — *Partly met* (owner: build order) · deduced

- Each paper type has an anisotropy strength: wrapping 1, newspaper 1, tissue 0.9, kraft 0.8, cardboard 0.7, magazine 0.6, printer and construction 0.5, cardstock and parchment 0.4, vellum 0.3, watercolour and matte 0.2, glossy 0.15, glitter 0.1, foil 0.
- Source: Deduced from U020 (18 Dec); contact design §5.2 per-paper anisotropy; contact design context ADDED REQUIREMENT 2; build order: build_plan D16; build order: wave-1 model-mixer brief amendment 5: Serves U020 ('wrapping paper is much easier to cut in one direction').
- Check: PAPER_CONTACT.anisotropy table unit test; grainFactor along = 1 − 0.6·anisotropy.
- Evidence: contact design §5.2 per-paper anisotropy (design notes, not in repo); build order D16 and D8 A3: model-mixer W1 adds PAPER_CONTACT.anisotropy in `model/contact.ts` (design notes, not in repo). Update 21 Dec (seen: no): `PAPER_GRAIN[id].strength` in `app/src/model/grain.ts` holds these values (test keeps it equal to `cut/scale.ts` PAPER_ANISOTROPY). Missing: `model/contact.ts` does not exist; the table is not inside `papers.ts` and `grainAlong` (1 - 0.6 x strength) is still read from the cut table.
- Note: Also recorded as: "Each paper type carries an anisotropy (grain ratio) and an aging (yellowing tendency 0..1) value."

**PAP-38 · Grain data per paper type** — *Partly met* (owner: build order) · deduced

- Each paper type carries grain data: tear grain ratio r, roughness-exponent difference by direction, fringe across/along factor, bending stiffness MD/CD and hygroexpansion CD/MD (e.g. newspaper and wrapping r 2.2-3, kraft 2.0, printer and magazine 1.3, cardstock 1.5, tissue 1.2, mould-made watercolour and glossy photo, foil, vellum 1.0-1.1).
- Source: Deduced from U020 (18 Dec); insights_contact C1 (research notes, not in repo); `PAPER_MECHANICS.md` §2.2; build order D16: PAPER_CONTACT anisotropy in `model/contact.ts` W1 (design notes, not in repo): U020 asks for thickness and orientation-dependent properties per paper type; one table feeds tears, curl, cockle and motion.
- Check: PAPER_CONTACT has these fields for every paper id; unit test reads them in cut, wet and motion code.
- Evidence: build order D15 C1 -> model-mixer W1 (PAPER_CONTACT) (design notes, not in repo); insight C1 table (research notes, not in repo). Update 21 Dec (seen: no): partial table `PAPER_GRAIN` (strength, longFibre) in `app/src/model/grain.ts`. Update 21 Dec (seen: no): `PAPER_GRAIN` now also holds tearRatio, fringeFactor, mdCdStiffness, hygro per paper ([E] values; unknown paper = neutral 1s, tested in `model/__tests__/grain.test.ts`); data only, no consumer yet. Update 21 Dec (seen: no): `roughnessExp` (torn-edge roughness exponent, across minus along; neutral 0 for every paper, no measured value yet) added to `PAPER_GRAIN`, with helper `roughnessExponentAt(paper, angleToGrain, base)` in `model/grain.ts` and a test; cut/torn.ts does not call it yet. Missing: measured roughnessExp values; consumers in cut/torn.ts and motion code.
- Note: All values [E] starting points.

**PAP-39 · Texture follows the grain direction** — *Partly met* (owner: build order: paper-texture gates with render-realism-a) · deduced

- Paper texture has a grain direction: formation clouds are elongated 2-3:1 along it, and a card's own grain runs along its long side.
- Source: Deduced from paper design plan §1A; paper design review checklist: Serves U002 and U020 (orientation).
- Check: Autocorrelation aspect 2-3:1 along the grain.
- Evidence: `app/src/render/shaders/finish.ts:356-363` (formation octaves 1.75x longer along the grain); `app/src/render/shaders/finish.ts:267, 291` (fibres 1.4-3.9:1, tooth 1.5:1); `app/src/render/Renderer.ts:1133-1136` (card grain along its long side). Missing: Formation elongation is 1.75:1, below the 2-3:1 target; no autocorrelation measurement.
- Note: The contact design later moved piece grain to the sheet a piece was cut from (see contact grain requirement).

**PAP-40 · No grain control in the UI yet** — *Met* (owner: none; overtaken by CUT-107) · deduced

- There is no grain-direction control in the UI for now; the per-layer grain field exists for later use.
- Source: Deduced from build order: build_plan D13 (contact O29): Keeps the UI simple; data is ready.
- Check: No grain control in panels; Layer.grainAngle exists.
- Evidence: no grain control in `app/src/ui/panels/LookSections.tsx` PaperSection (:194-248); build order D13 O29 (design notes, not in repo). Update 21 Dec (seen: no): `LayerBase.grainAngle?` (absent = 0) in `app/src/model/types.ts` and `grainAngleFor(layer, { quarterTurn })` in `app/src/model/grain.ts` (adds rotation, mirror, quarter turn). Update 21 Dec (seen: no): the builder now reads it: `layerCutGrain` (`app/src/build/imageSources.ts`) feeds `PieceSource.grainAngle` for every layer kind in `build/builder.ts` (piece frame, no rotation or flip; absent = seed-derived grain, byte-identical); `sanitizeLayerOptionals` in `app/src/project/zip.ts` keeps and validates it (finite, wrapped), with a round-trip test in zip.test.ts. Update 21 Dec (seen: no): `BuiltPiece.grainAngle?` (piece frame, set in `build/builder.ts` when the layer sets one) and `paperGrainAngle(piece, fallback)` in `app/src/render/paperGrainAngle.ts`; the Renderer paper-texture grain uses it when present (absent = seed-derived, byte-identical); unit test `render/__tests__/paperGrainAngle.test.ts`. 25 Dec: the field exists, which is what this row asked for; the "no control yet" part is overtaken: CUT-107 added the Grain section (`ui/panels/GrainSection.tsx`, level 'all', test `grainSection.test.tsx`).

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

**PAP-43 · Thickness uniformity depends on skill** — *Partly met* · user

- How uniform the paper's thickness is depends on skill.
- Source: U049, 18 Dec. Cheap paper shows cloudy formation, thin spots and show-through.
- Check: At Daycare the paper shows uneven formation and thickness; at Master paper artist and above it is uniform.
- Evidence: Wired 22 Dec: `evenness` (.4 at Daycare, .7 at Kindergarten, 1 from Weekend crafter) from `model/materials.ts` widens the caliper spread from piece to piece (`render/thickness.ts` thicknessFor), the colour difference between sheets and the ink mottle (`render/imperfections.ts`), with tests for each. Missing: cloudy formation and thin spots inside one sheet; the Three.js view uses the even caliper. 25 Dec: pieces made from now on are also cloudy inside one sheet: the formation and the thin spots are up to 2.5 times stronger on the least even paper (`render/Renderer.ts` setPaper, `patchy`). Seen only as part of other pictures.
- Note: User requirement U049.

**PAP-44 · Paper quality within its type by skill** — *Partly met* · deduced

- Skill sets paper quality inside the chosen paper type: thickness/density evenness (cloudy formation, thin spots, show-through at low skill), flatness (cockle, curl, waviness), coating and gloss evenness, squareness of stock edges, specks, colour evenness/brightness, and how much it yellows or fades.
- Source: Deduced from U049 (18 Dec); build order: integration context ADDED REQUIREMENT materials; build-order decision 18: Concrete list of what 'quality of the materials' means for paper.
- Check: Same paper type at Daycare vs Master: visible formation, flatness and colour differences.
- Evidence: Wired 22 Dec through `applyMaterials` (SKL-46): thickness, wrinkle and curl, ageing, show-through and evenness follow skill inside the chosen paper type. Missing: coating and gloss evenness, specks, squareness of stock edges.

**PAP-074 · A print on glossy photo paper reads as one in a photo** — *Partly met* (not yet judged) · user (task, 26 Dec)

- In a photo the clear coat shows one soft-edged patch of window or lamp on part of the print, which follows the sheet's curl and moves with the camera, gone from straight above (a drawn patch: it stands where the camera mirrors, not where the photo's window or lamp stand); outside it the print's blacks stay deep. The sheet takes no creases or dents of its own (unless Wrinkles is turned up). At Daycare and Kindergarten a finger mark now and then, seen in the shine only.
- Check: the card with the cat on glossy, matte and printer paper side by side, photographed From above, On the table and Close up, by day and by lamp.
- Evidence: `raytrace/matter/gleam.ts` printGleam, `raytrace/surface.ts` printBend, `raytrace/materials.ts` printCoat; test `build/__tests__/printBorder.test.ts`. Photos only: saved pictures, Ray traced, Standard and 3D paper show no new shine. At normal picture size on the table it reads on a dark picture and hardly on a light one. Checked 27 Dec: at the table angle the photo's window would need a print tilted 17 to 46 degrees to show in it, the night lamp 18 to 35, so by true geometry it falls beside the print; the tracer's brightness cap per sample does not touch it. The finger mark not seen in a picture yet. Real prints looked at: three photos, by eye.

**PAP-075 · White border on a print** — *Met* (not yet judged) · user (task, 26 Dec)

- A picture piece on photo paper has a White border slider (0 to 6 mm, off at first): smooth white of the same sheet and shine, cut clean from Weekend crafter up. The border belongs to the rectangle of the print, so a piece cut to another shape keeps only what the cut leaves of it.
- Evidence: `build/printBorder.ts`; tests `build/__tests__/printBorder.test.ts`, `project/__tests__/zip.test.ts`; slider, undo and redo clicked in the running program. A card saved before has no border.

**PAP-45 · Print quality depends on skill** — *Partly met* · user

- Print quality depends on skill.
- No ink runs out: apart from the bands and the coloured edges a picture keeps its hues at every level.
- Source: U049, 18 Dec. E.g. visible halftone or dither, banding, misregistration at low skill. Answer on the review site, 22 Dec: "Stripes and shifted colours, but no ink running out" (this takes back the colour casts first listed here).
- Check: At Daycare the print shows home-printer defects; at Master paper artist it looks like a pro print.
- Evidence: build-order decisions 18 and 20 (Materials channel) (design notes, not in repo); render-defaults final design §C.6: print-path gate G23 takes a skill parameter (design notes, not in repo). Built 22 Dec: `build/homePrint.ts` puts a home printer's faults on inkjet and photo prints (a light band every 5 mm and a clogged nozzle, inks up to 0.24 mm beside each other, pale ink) and worn stripes on photocopies. The amount is `printFaults` in `model/materials.ts`: 1 at Daycare, 0.5 at Kindergarten, 0 from Weekend crafter up, counted from the style's own level. Bands checked against a photo with a ruler (references/09-print-halftone). Tests `build/__tests__/homePrint.test.ts` (skin and green keep their hue between the bands), `materials.test.ts`. 22 Dec: the ink that ran out is gone; pale ink, the clogged line and the unevenness from pass to pass now take the same share of every ink. Missing: no visible dots or dither by skill, and Master paper artist prints no better than Weekend crafter.
- Note: The user's list ends in 'etc.': glue grade and blade sharpness are the developer's extension. User requirement U049.

**PAP-46 · Print quality defects by skill** — *Partly met* (owner: build order) · deduced

- Skill sets print quality: resolution and halftone fineness (visible dots/dither at low skill), banding and streaks, colour accuracy (casts, wrong profiles), CMYK misregistration and ghosting, ink density/bleed/feathering on uncoated paper, smudges and roller marks, inkjet vs laser artefacts, a slightly-off margin or crop, and print-to-cut alignment.
- Source: Deduced from U049 (18 Dec); build order: integration context ADDED REQUIREMENT materials: Concrete list for print quality.
- Check: Print at Daycare shows dots/banding/misregistration; at Master none visible.
- Evidence: build-order decisions 18 and 20 (Materials channel) (design notes, not in repo). Missing: No code; not designed in detail.
- 25 Dec (status Planned to Partly met, checked in code and git, tests not run): a home printer's faults follow skill (`app/src/build/homePrint.ts`, `__tests__/homePrint.test.ts`). Missing: misregistration, casts, margin and print-to-cut by skill as one set.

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
- Evidence: `app/src/render/shaders/piece.ts:283-288` (newsprint plates offset 0.09 mm; offsets are picture samples, so flat colour is unchanged and only edges fringe). Missing: Halftone/magazine have no misregistration at all; no unit test of per-plate offsets per mode. Build order D15 R-04 -> realism-b W6. Print registration by skill (`printRegistrationMm`, 0.75x at God-like) is NOT wired (21 Dec): the albedo is one RGB image and the shader (`piece.ts` mr = 0.09 mm newsprint / 0.28 mm riso, pm 3 none) makes the plates itself by sampling it at hard-coded offsets, so a CPU-side shift of plates in `build/imageSources.ts` is impossible without pre-splitting into plates the shader would then re-split; the wiring needs one uniform (offset scale, default 1) replacing those constants in piece.ts plus a Renderer call to printRegistrationMm. Update 21 Dec (agent): wired: u_regScale in the full piece program only multiplies the newsprint (0.09 mm) and riso (0.28 mm) plate offsets; scale by skill Daycare 1.6, Kindergarten 1.3, Weekend 1.0 (default style, identity unchanged), Master 0.8, God-like 0 (printRegistrationScale in render/thickness.ts). Seen: yes (21 Dec round 5) for newsprint (cyan/yellow fringes and dark offset shadow at Daycare, tight at God-like, override render with the cut held fixed); riso only confirmed by pixel difference (~5%), dots too fine to read. Not done: no per-mode offset unit test, halftone/magazine have no misregistration.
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

**PAP-073 · Watercolour paper in a photo is pressed felt, not plaster** — *Partly met* · deduced

- Cold-pressed and rough watercolour paper show small flat tops, many irregular little pits and short ridges that mostly run one way; rough has larger hollows; printed or painted colour lies a little more in the pits.
- Source: compared with real sheets, 27 Dec, team/next-watercolour.
- Check: photo of a plain card, whole and close, beside the frozen state before; tooth by band of mm beside real sheets.
- Evidence: `raytrace/matter/felt.ts` pebbleAt, `raytrace/matter/body.ts` PAINT_PITS; compared with real photos and scans (numbers only). Missing: the owner has not looked; no blind test.

### Superseded in PAP

- **PAP-21 · Thin papers opaque by default** (deduced) — superseded by GLU-027. Was: Thin papers stay opaque by default (no show-through of what lies beneath). Source: work log 4 §7 (design decisions); work log 5 §7. Note: Check against U014 texture bleed-through via glue wetting, which may supersede this in part. GLU-027 (faint dry show-through) is designed, not built.

**PAP-56 · Thin paper lets the dark card show through faintly** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- Thin office, magazine and wrapping paper show a dark card faintly through them, as tissue, vellum, newspaper and parchment already do; it costs some time.
- Source: U071 (19 Dec, answered on the questions page), question thin-paper-see-through, answer "Let light through".
- Check: White paper on white card is unchanged; a dark card shows at most a few percent through thin paper; frame time and the view apron are measured.
- Evidence: Built 20 Dec, unit-tested only, not seen in a browser or on a GPU: `thinPaperSeeThrough` (app/src/model/papers.ts) gives printer, magazine and wrapping T^2 capped at 4 % (1.96 %, 2.25 %, 1.44 %); Renderer.ts passes it as `u_seeThru`, piece.ts scales the output alpha by 1 - u_seeThru. Tests: app/src/model/__tests__/thinPaperSeeThrough.test.ts. Missing: a look check in the running app and on export; the calibration of the 4 % cap against a real photo of thin paper over a dark card (none seen). Reverses the opaque default of OPEN_QUESTIONS Paper-Q4 for these three papers only.

**PAP-57 · The thin-paper see-through costs no extra pass and leaves opaque papers exact** — *Partly met* (deduced) · deduced

- The cheap see-through uses the existing blend (no read copy of the colour target, no blur, no larger view apron), cardstock and other opaque papers and the transmitting frost papers (tissue, vellum, newspaper, parchment) render as before, and classic-light projects are untouched.
- Source: Deduced from PAP-56 and RND-146 (memory and frame budgets, identity baselines).
- Check: `u_seeThru` is exactly 0 for every other paper (`x * (1.0 - 0.0)` in the shader); the viewRegion apron and `sceneTransmits` are unchanged.
- Evidence: By construction and unit test (opaque papers return 0). Time cost: one uniform and one multiply per fragment, no extra draw, texture read or buffer, so S_eff and memory are unchanged by design; NOT measured (no GPU available in this session). Missing: a GPU timing and the identity baseline run for the thin papers (their output changes by at most 4 % over a dark card, by design).

**PAP-58 · Pictures on watercolour paper are painted like a real watercolour** — *Partly met* (owner: 21 Dec) · user

- Owner: "the water color needs work to be more realistic. The lines are too sharp and the colors should be more muted and blend into each other a bit. Look at some references". A picture on the Watercolour paper is painted from white paper with the photo as the model, not filtered: a few flat washes from light to dark, a loose background that ends before the edge of the sheet, dark accents and brush lines, white paper left for what is white. Weekend crafter and up first lay a very thin wash of the local colour over light parts such as skin; only the brightest spots stay paper. Gaps between washes under 0.3 mm close, wider ones stay. The skill level sets brush size, number of colours and lines, runs and backruns. A plain colour is one wash with a dried rim and at most one backrun. Crayon, felt-pen and paint marks lie on top of the painting.
- Source: U (owner request 21 Dec, round 6; repaint and follow-ups 22 Dec).
- Check: applies to paper type watercolor with a print mode other than none / silhouette, pictures and plain colours; every other paper is untouched. Same sheet seed = same painting; the eyes are found on a grid of the picture alone, so the size on the card does not move them. Harness scenes `paper-photo`, `crayon-painted`.
- Evidence: Built 22 Dec: build/watercolourPaint.ts (painter), watercolourEyes.ts (two eyes with a light in them), watercolourNoise.ts, watercolour.ts (plain wash), called from buildAlbedo in build/rasterize.ts before the marks. The subject comes from the AI helper's finder (ai/paintSubject.ts, `ImageLayer.paintSubject`), else from an estimate; an unclear one means the whole picture is painted alike. Unit tests build/__tests__/watercolour.test.ts and watercolourSubject.test.ts. Seen: yes (22 Dec), five sample photos and eight others from references/ at Weekend and God-like, with the finder and without the helper; crayon scenes on bare and painted watercolour paper. This replaces the print filter of 21 Dec, which the rows PAP-59 to PAP-61 still describe in places. Missing: eyes in small or side-on faces are not found (old portrait, child), and painted eggs can still pass for eyes at some sizes; the estimate without the helper loses a subject that is as warm or as light as its surroundings (child on a wooden floor, white figure on white); browser gates not run.

**PAP-59 · Watercolour pictures are muted and let the paper white through** — *Partly met* (owner: 21 Dec) · user

- Owner: "the colors should be more muted". Printed colours on watercolour paper lose 25 % of their chroma toward a warm grey and lift 8 % toward the paper white, as thin pigment on cotton does.
- Source: U (owner request 21 Dec, round 6).
- Check: as PAP-58; the saturation of the demo tree green and the blue / red / yellow baubles visibly drops.
- Evidence: Built 21 Dec round 6 (same code, values `mute` 0.25, `lift` 0.08). Seen: yes (21 Dec round 6), looks12 after2_A150 / A400 / B150 against before_*. Missing: calibration of the numbers against measured pigment chroma of a real print on cotton paper (references are paintings, not prints).

**PAP-60 · Pigment settles into the paper tooth (granulation) on watercolour paper** — *Partly met* (deduced) · deduced

- Printed pigment is modulated by a deterministic, sheet-seeded tooth noise (about 0.16 mm), strongest in dense colours; skill independent.
- Source: Deduced from PAP-58 (references: granulating pigments on cold-press paper).
- Check: same sheet = same grain; changes only watercolour prints.
- Evidence: Built 21 Dec round 6 (`granulation` 0.15 now), unit-tested for determinism; subtle at 150 %. The paper-white skips now follow the same tooth noise (22 Dec, PAP-61). Missing: a stronger pigment-dependent granulation (only some pigments granulate) and a close-up comparison at 800 %.

**PAP-61 · Watercolour edges read as wet paint, not as blur** — *Partly met* (owner: 21 Dec round 2) · user

- Owner: "the lines are too sharp and the colors should ... blend into each other a bit"; round 1 looked like a plain gaussian blur ("out of focus"). A picture on watercolour paper now has: a soft outer feather where dark pigment spreads into the lighter neighbour (the dark side keeps most of its edge), a thin pooled rim just inside dark edges (up to 30 % darker), transparent mixing of the diffused neighbour colour (geometric mean, overlaps darken), slow density blooms (+-8 %) with a few hard-edged back-run blooms, and sparse paper-white skips in saturated colour.
- Source: U (owner request 21 Dec, round 2); analysis in references/29-watercolour/NOTES.md from 10 new REAL references (README.md).
- Check: build/watercolour.ts `applyWatercolourPrint`; deterministic (sheet seed + piece frame); only the watercolor paper's printed pictures; identity 175/175; amount 0 returns before touching any pixel.
- Evidence: Built 21 Dec round 2; tsc, vitest (3794 pass), identity 175/175 and compilebench ok. Seen: yes at 150 % and 400 % (looks13 r8_*). The baubles show a defined darker rim with a feathered outside. Round 3 (22 Dec, "specks read as dust/snow at 400 %"): the paper-white skips are now the highest spots of the same tooth noise the granulation uses (aligned with the grain), about 0.4 % of a saturated area (measured in a unit test, was about 3 %), soft-edged by a 3x3 box pass, soft (22 % toward paper) everywhere and harder (up to 50 %) only in very saturated colour. Seen: yes, looks14 s1_A150 / s1_A400 (the dust is gone, one tiny soft dot remains in the tree) against looks13 r8_A400; also s1_B150 / s1_B400shape (Painted Paper Cut-outs: the picture layers are watercolour-printed, a flat star shape layer is untouched). Compared with references/29-watercolour wc16, wc20 (REAL). Missing: not seen at 800 %; the hard cauliflower blooms are subtle in the demo picture (little flat colour); the skip density was tuned by eye against wc16 / wc18, not measured.

**RND-215 · By lamp white paper is not evenly warm from end to end** — *Partly met* (owner: realism) · deduced

- In a photo by lamp, candle or fire of a card that lies, one end of white paper is a little yellower than the other: the end the lights already make warmer. The middle keeps its white, the brightness is as it was. By day, and for a card that stands, nothing changes.
- Source: docs/BACKLOG.md "Evening photos: lens tint and colour noise"; three real photos of white paper by lamp (references 16), red against blue 9 to 20 % from end to end; ours 2 to 9 %.
- Check: raytrace/photo/__tests__/lampWhite.test.ts; the same card and shot before and after, under the three evening lights.
- Evidence: casual.ts `warmLean`, wgsl.ts `lean`. 26 Dec, one card, six shots each of three lights: median 2.8 % before, about 6.5 % after. Missing: still below those three real photos; three is few; not seen on a card that stands.

**RND-216 · The very best photo has the same noise as a whole picture, part by part** — *Built* (owner: realism) · deduced

- The soft spots of colour and light, and the grain, go by the place in the whole picture; they do not begin again in each part.
- Source: found in raytrace/photo/wgsl.ts while comparing noise, 26 Dec.
- Check: raytrace/photo/__tests__/fine.test.ts; a very best photo of a dark card against the one before.
- Evidence: wgsl.ts `place`. 26 Dec: a picture by day in one piece is byte for byte as before; of one in parts only the first part is, all others have their own spots now. The old repeat was about 3 steps of 255 and hard to see.

**RND-217 · The cut side of thick card is pressed above and broken below** — *Partly met* (owner: team/next-thick-edge) · deduced

- In photos and Ray traced, sheets thicker than about a quarter millimetre that were cut with scissors or a knife have a rounded, pressed upper rim, a broken lower part with thin ledges, and short fibres. Dense card stays nearly even; grey board and cardboard are fuzzier. Scissors break more than a knife, a clumsy hand more than a good one, God-like not at all. Where fire made the side nothing changes. No piece changes its outline or colour.
- White watercolour paper has a more crooked and uneven tooth.
- Source: docs/BACKLOG.md, "Thick card edges" (26 Dec).
- Evidence: 4bcbc0ca, 1094c533; app/src/raytrace/shape/edges.ts, look.ts; white by lamp unchanged (red/green 1.02 to 1.04, blue/green 0.87 to 0.91).
- Missing: the sizes are by eye, no real photo shows the side of a cut card from close by; the upper rim is still a sharp straight line for a good hand; watercolour paper gained little; time per photo not measured again.

**RND-188 · In a photo watercolour paper has a small dense tooth, not the look of stone** — *Partly met* (owner: 25 Dec, realism) · deduced

- Cold press, hot press and rough watercolour paper show a tooth of small bumps (about 0.3 to 1.3 mm in cold press), with little that is broad. Rough is the strongest, hot press nearly smooth, all of them rougher than card. Handmade paper and parchment are not part of this.
- Source: docs/BACKLOG.md "watercolour paper looks like stone at arm's length"; references 08 cotton fine grain scan and 14 cold press soft side light (both real).
- Check: raytrace/matter/felt.test.ts; a card with the three papers, photographed from above, seen at normal size.
- Evidence: table.ts `pebble`, felt.ts `PEBBLE`. Seen 25 Dec: rough no longer reads as plaster; cold press faint but told from card. Missing: the mm scale of the real samples is an estimate, hot press and rough have no real photo at all, not seen under a low lamp.

**RND-189 · In a photo grey board shows its pale bits of other paper** — *Partly met* (owner: 25 Dec, realism) · deduced

- A grey board is not an even grain: small white bits, a few of them about half a millimetre broad, are seen on it from a chair. The Standard and 3D paper views are as before.
- Source: docs/BACKLOG.md "pale bits in grey board"; references 14 cardboard grey board recycled (real).
- Check: raytrace/__tests__/greyBits.test.ts; a photo of grey board pieces seen at normal size.
- Evidence: paper.ts `BIT_FROM`, surface.ts `bigBitsAt`. Seen 25 Dec beside the real sheet: bits show. Missing: the pale hairs of the real sheet hardly show.

**RND-190 · In a photo green construction paper is calmer and yellow livelier, as real sheets are** — *Partly met* (owner: 25 Dec, realism) · deduced

- From about 0.35 to 1.4 mm the green sheets of real photos vary less in light than ours did (about 1.8 times less) and the yellow ones more (about 1.4 times). Red, blue, brown and undyed paper are as before. The Standard and 3D paper views are as before.
- Source: docs/BACKLOG.md "dyed card roughness"; references 03 rainbow tears, 08 collage and stacked sheets, 18 sheets on carpet, 24 shapes on a board (all real; their scales are estimates).
- Check: raytrace/matter/__tests__/dyed.test.ts; photos of green and yellow pieces measured in octaves against the same sheets.
- Evidence: nature.ts `dyedUneven`. Measured 25 Dec on three of our sheets a colour: green 0.7 to 1.4 mm from 2.3 to about 1.45 % (real 1.0 to 1.6), yellow from 0.45 to 0.55 % (real 0.56 to 0.63). Missing: only four sheets a colour, red, blue and brown have too few real sheets to say.

**RND-218 · In a photo the fibres of dark paper are short threads of the sheet's own dye, not white hairs** — *Partly met* (owner: 26 Dec, realism) · deduced

- Black, navy, dark green and deep red card and paper show many short curled threads, a little paler or deeper than the sheet, that fade in and out along their length; only a few are undyed. The sheet is not flat: a fine grain lies under them. Light and mid coloured paper, white paper, printed pictures, burnt places and cut sides are as before. The Standard and 3D paper views are as before.
- Source: docs/BACKLOG.md "on dark card the pale paper fibres look like drawn white hairs"; references 03 black paper torn (scan) and black paper bands (scan), 18 textured card fan (photo), 17 lint on black card (photo); all real, their scales are estimates.
- Check: a black, a navy, a green and a red card at Very best (a part) and Good, by day and by lamp, beside the real black sheet at 8 dots a mm.
- Evidence: raytrace/matter/darkFibres.ts, spliced in body.ts. Measured 26 Dec on ours at 8 dots a mm: fine unevenness 7 to 15 % before, 13 to 19 % after (black scan 18 to 20 %); white and mid blue paper the same within 1 to 4 steps of 255. Missing: fewer bright threads than the black scan (17 to 80 in a square cm, scan about 100), no real photo of navy or dark green close enough, thresholds of "dark" are a choice, crumpled dark paper seen on one card only.

**RND-191 · In a photo sewn thread is twisted thread that goes down into its holes** — *Partly met* (owner: 25 Dec, "the tasks on hold can be worked on now") · deduced

- A sewn word and a seam are thread of two plies, stitch by stitch as in the other views, down into the needle holes at both ends. Burnt work and the back of the card stay the picture. Yarn is as before.
- Source: docs/BACKLOG.md, felt and stitches; references 11 cross-stitched bookmark, 24 stitched tags (both real).

**RND-197 · New stitches lie flat and are as good as the hand** — *Partly met* (owner: skill also sets how good the material is) · deduced

- Thread sewn from now on (`sewV: 2`; a sewn word or line, and a piece held with stitches): pulled flat from hole to hole, small dark needle holes with the outline of the Holes tool's pin (an awl's, torn, below Weekend crafter; a pale rim only there). The hand sets the thread: about 2 mm wool at Daycare, 1.45, 1, 0.6, 0.55 mm at God-like; an end stands out of a hole now and then below Weekend crafter. A thickness a card gives its thread stays. Sewing saved without the mark is drawn as before, in all three views.
- The millimetres are a guess: the real photos (references 11 and 24) give only thread against stitch length, about 0.1 to 0.25. A seam has no thickness of its own to set.
- Source: the coordinator's round after the owner's "sew" requests; Test: `craftbox/__tests__/threadV2.test.ts` (old sprites pinned by number; flatter, holes unmoved, thickness by hand). `project/__tests__/samples/sew-v2.gluesday`. Seen 25 Dec: five levels in Standard and in a photo; an unmarked card's Standard export differs from before in 0 of 12.6 million values.

**RND-198 · In a photo a silver foil by a window is not one white patch** - *Partly met* · deduced

- What a pale foil mirrors has darker things in it (frames, wall, furniture, by direction); its creases, colour and roughness are as before, and gold and red foil are untouched. Change in photos only.
- Seen 25 Dec by day: mean brightness of a silver circle from above 189 to 164 of 255, share at 225 and up 28 % to 21 %.
- Evidence: raytrace/matter/body.ts `BODY_BOUNCE`. No test of its own.
- Check: raytrace/__tests__/stitches.test.ts; a photo of a sewn word and a seam by day and by lamp.
- Evidence: shape/stitches.ts, shape/yarn.ts `THREAD`. Seen 25 Dec by day and by lamp: a sewn word, a running stitch and a cross stitch seam read as thread, no longer as lumps of clay; a card with yarn and no stitches came out pixel for pixel as before; a card with seven sewn stars and three words took 48 s instead of 39 s (one run each, +23 %). Missing: the thread is fatter and arches higher than on the real cards (both shared with the other views), the holes are less crisp, burnt work, the back of a card and a sewn button stay as they were.

**PAP-62 · Water slider, Dry to Wet** — *Partly met* (owner: 21 Dec round 2) · user

- Slider "Water" (Paper section, level more, only for a picture on watercolour paper), ends "Dry" and "Wet": how much water the picture is painted with. All the way left = the crisp print, untouched; the first stretch leads from the print to the painting; 50 % = the designed look (default, no stored value); right = more water, so larger washes that run and mix more. Stored as the optional look.paper.inkBleed. It was called "Ink bleed" until 22 Dec. The bleed along the grain is gone: a painted picture has no print to bleed.
- Source: U (owner request 21 Dec, round 2; renamed 22 Dec with the repaint).
- Check: `inkBleedScale` and `inkBleedSliderShown` in build/watercolour.ts; `paintOnWatercolour` in build/rasterize.ts scales `amount`; LookSections.tsx PaperSection. project/zip.ts sanitizeLayerOptionals clamps the value to 0..1 and drops non-finite ones.
- Evidence: Tests build/__tests__/watercolour.test.ts and inkBleedSaveLoad.test.ts: shown only for a picture on watercolour paper, 0 = pixels byte-identical to the input, undefined = 50 %, 100 % = twice the amount; 0, 0.3, 1 and absent survive save and load. The slider was operated headless on 21 Dec (looks17), under its old name. Missing: the owner has not seen it against the painted pictures.

**PAP-63 · New paper from the scraps on the desk, one button** — *Met* (owner: 22 Dec) · user

- Owner: "Yes, but just a button that makes the sheet". One button, "New paper", on the desk beside the brush. The offcuts and thrown-away pieces become one sheet of handmade paper in their mixed colour, with bits of them in it; they are used up, and undo brings them back. Skill sets how even the sheet is; nothing is locked. The sheet can be chosen for pieces and for the card, is saved in the card file (a recipe; the pixels are made again from it) and can be thrown away.
- Source: U (owner, answered on the questions page, 22 Dec).
- Check: with no scraps the button says what to do; a sheet in under 2 s; same picture after save and open; 3D paper and Ray traced draw it.
- Evidence: Built 22 Dec: app/src/papermill (sheets.ts, maps.ts, actions.ts, ui/DeskPaper.tsx), unit tests papermill/__tests__/sheets.test.ts. Headless: click to sheet 250 ms (longest task 229 ms), export after reopening identical pixel for pixel, three and raytrace seen tilted. Missing: a card with a photo background takes no sheet texture; a piece pasted into another card loses its sheet; not compared side by side with a photo of real handmade paper; the owner has not seen it.

**PAP-64 · A magazine page is white inside, with or without a picture on it** — *Met* · deduced

**PAP-65 · Old and wrinkled paper looks old and wrinkled in ray tracing too** — *Partly met* (owner: team/crumple-real) · deduced

- Paper set to old browns from its edges, with a few soft stains and small specks; paper set to wrinkled shows the folds of one real calculated crumpling. The live ray traced view and photos show the same as the other views do.
- Source: realism round, 23 Dec.
- Evidence: `app/src/raytrace/matter/age.ts`, `app/src/raytrace/smoothed.ts`, their tests. Dark against pale over 3 to 15 mm: 0.80 in ours, 0.87 on two real old sheets. Open: a white card set to very old looks more grey than yellow in a photo; the wrinkles are light and shade only, the edge stays flat.

- Coated paper is a white sheet with its colour printed on it. A magazine page of one plain colour therefore shows white (its own inside, a slightly warm one) at the cut edge, where it is torn, along its cracked creases and on its back, just as one with a picture does. In Standard, 3D paper, Ray traced and the photo.
- Source: Deduced from the comparison with a photo of crumpled printed paper (23 Dec), where white lines run along nearly every crease; ours, one plain colour, was taken for paper dyed all through and showed none.
- Check: `cardSides` and `sidesOf` give a one-coloured magazine sheet the inside and the back of its paper type; cracks take the colour of that inside.
- Evidence: `app/src/model/paperSides.ts` (`SKIN`), test `app/src/build/__tests__/paperSides.test.ts`; the cracks: `app/src/crumple/cracks.ts`, `brokenColour` in `app/src/raytrace/shape/creases.ts`, `u_core` in `app/src/render/shaders/crease.ts`.

**PAP-067 · White card seen close up in a photo is as uneven as a real one** — *Met* (measured, up to 6 dots a mm) · user

- A plain white card in a photo has the fine grain and the slow unevenness of real white card and white paper, neither smoother nor rougher.
- Source: "I think the paper is also unnaturally flat and uniform"; "Work on making a plain piece of paper as realistic as possible" (owner).
- Evidence: measured 26 Dec, nothing changed. At 4 dots a mm, share of the brightness, by size of detail (under 0.5, 0.5 to 1, 1 to 2, 2 to 4, 4 to 8 mm): ours by day 0.19, 0.26, 0.16, 0.14, 0.11 %; six plain places in three real photos, middle value 0.11, 0.22, 0.16, 0.12, 0.08 % (from 0.06 to 0.53). No real photo of white card closer than about 6 dots a mm is in the references, so nothing closer was compared.

**PAP-068 · A home print on plain paper or card has only the colours a printer can lay** — *Partly met* (inkjet and photo prints on uncoated paper) · deduced

- A picture printed at home on uncoated paper has no pure screen red, green or blue: what no ink can reach is drawn in to the ink's own colour of that hue, the same on the card and on the pieces and in every view. Greys, skin, fur, deep colours and anything a printer can lay stay as they are.
- Source: the owner's "realism is number one"; docs/LESSONS.md 3.2 (bright red, green and blue were stronger than they can be).
- Check: a chart of pure colours on Printer paper, before and after, in Standard and a photo.
- Evidence: `app/src/build/homeInk.ts`, `__tests__/homeInk.test.ts`; new cards only (mark `printedAs`). Measured on one real inkjet chart (share of the paper's light in the patch's own channel): red 0.56, green 0.21, blue 0.28; ours before about 1.0 for all three, after 0.66, 0.28, 0.37 (Standard). Missing: a second real print to check the solids, laser and copier colours, photo paper's colours; 3D paper not looked at.

**PAP-069 · The card's own picture in a photo is ink on its paper, like the pieces cut from it** — *Met* (photo view) · deduced

- In a photo the card's printed picture takes the paper's colour and has the same darkest black as a piece printed from the same photo; it was the bare picture file, with pure black and pure white.
- Source: docs/LESSONS.md 3.3 ("two prints of one photo must be the same print") and 3.1 (pure black and pure white are signs of a computer).
- Evidence: `app/src/raytrace/materials.ts` onSheet; new cards only (mark `printedAs`). Printer paper, the chart's large black: 1.65 % to 2.3 % of linear light in a photo, and card and piece look alike.

### Rows added later

**PAP-066 · Construction paper in a photo has its own grain** - *Partly met* (from the six copied real cards, 26 Dec) · deduced

- Dyed construction paper in a photo: short thin fibres and streaks, paler and darker, lying mostly one way on each sheet, where soft cloudy blotches were; the colour of a sheet stays. Saved cards get the finer grain too.
- A card made from now on (mark `easedAs`): a piece nobody has crumpled starts with a few soft bends: Daycare 0.14 (was 0.34), Kindergarten 0.07 (was 0.20), Weekend, the default, 0.02 (was 0.06). Cards saved before keep their wrinkles; a set Wrinkles slider is as it was.
- Measured beside one real child's card: green, grain under 1 mm 1.6 of 255 (real 1.9, before 1.1), lying one way 0.26 to 0.30 (real 0.30, before 0.04).
- Weak: the everyday view and 3D paper still have the soft mottle; pink a little more streaked than the real one; bright orange and yellow stop short where the card gets less light than white (not the paper).
- Test: `sheet/__tests__/folds.test.ts`, `raytrace/matter/__tests__/dyed.test.ts`.
