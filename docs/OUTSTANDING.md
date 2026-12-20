# Outstanding work

Written 19 Dec 2026 when work was paused on request. Nothing new is started. Origin/main holds everything that was verified (6640dae). This file lists what is not done, in order of how soon it should be picked up. The owner decisions behind it are in `docs/DECISIONS.md`; requirement rows are in `docs/REQUIREMENTS.md`.

## 1. Unfinished, unverified wave 1 (in the working tree, NOT committed)

Three build lanes were stopped part-way. About 83 tracked files are modified and these are new and untracked: `src/cut/__tests__/roughness.test.ts`, `src/glitter/__tests__/blowDirection.test.ts`, `src/glitter/ui/DirPad.tsx`, `src/model/cardFraming.ts` (+ test), `src/sticker/`, `src/ui/ai/ideas.ts`, `ideaList.ts` (+ tests), `src/ui/panels/CardPictureFraming.tsx`, `heightLevel.ts`, `tests/fibres/tape-edges.mjs`, `tests/ui/ideas.mjs`. **Known state: `tsc` fails** (null errors in `src/render/edgeFibres.ts` around line 802, the tape-edge table), no gate was run, no independent check was done, and the baselines in `tests/zoom/golden` and `tests/edgeao/golden` may have been re-recorded part-way. A diff backup of the tracked changes was kept outside the repo. Do not commit this as it stands: either finish each lane below and verify it, or discard it (restore the files from HEAD and delete the untracked files above) and start the lane again from the specification here.

Lanes that were running:
- **A, look:** edge shadow darker and shorter; fibres bolder at zoom 1; fuzzy tape edges. Then re-record both identity baselines twice in fresh browsers and run the identity check six times.
- **B, layers and interface:** delete refuses when a locked piece is inside; second click picks one item; glue turns with the group; Height in Simple view on depth styles; ideas follow style or season; card picture movable and zoomable.
- **C, glitter, zoom, skill, sticker, history:** glitter prepared at first use; eight blow directions; sticker slip by skill level; A3 mat on every card; wider Roughness slider; history cap at 150 steps.

## 2. Work created by the owner answers (19 Dec)

Sizes: S = small, M = medium, L = large. 55 of the 76 answers already match the build and need only the recorded decision. History default 150 is done and committed (the 1 MB `history.json` write cap can still trim a heavy card: measure and fix).

### edge-shadow-colour (L, Look and rendering)
Owner answer: Tinted by nearby colour

Status 20 Dec: BUILT, NOT SEEN IN A BROWSER (RND-171). Saturation-limited receiver tint (edgeOcclusionTint, multiplier 0.76 to 1.24, exactly 1 on neutral paper) on the ambient term of the piece ring (shadow.ts, reads a colour copy under the quad) and the tape ring (reads the backdrop). Tests pass. Still to do: GPU run, render-shadow compile re-measure, cost of the per-piece colour copy, a screenshot of a red piece on white card.

Work: Shadow pass reads height and coverage, not receiver colour. Needs receiver albedo under the ring, a saturation-limited mix, same for the tape ring, gates for neutral papers, compile re-measure.

Files: app/src/render/edgeOcclusion.ts; app/src/render/shaders/shadow.ts and app/src/glue/shaders.ts (not touched); app/src/render/Renderer.ts

Conflicts or needs: EDGE_OCCLUSION 3.5 and Q7 (neutral v1, colour bounce later with R-07); RND-065 ambient-share rule; render-shadow compile budget (49-52 of 70 ms); identity.

### ai-models (L, Files and assets)
Owner answer: Add the 33 GB image model

Status 19 Dec: NOT BUILT. No Z-Image reference anywhere in backend or app; 33 GB download must not be started without the owner.

Work: Z-Image-Turbo (33 GB, 'only with the user OK', now given). Add ModelSpec with pinned revision and licence check, download entry, generate backend and a third quality tier, VRAM offload or quantisation for 10 GB, disk check and honest download notice, AI status dialog entry, tests.

Files: backend/ai/config.py; backend/download_models.py; backend/ai/generate.py; backend/ai/vram.py; app/src/ai/client.ts; AiStatusDialog.tsx

Conflicts or needs: 10 GB VRAM limit (vram.py), 33 GB disk, offline runtime with up-front downloads, first-run time, public rule (permissive licence of that revision); AI-Q2 default was No.

### glitter-follow-pieces (L, Glitter)
Owner answer: Follow the glue

Status 19 Dec: BUILT in the model and tests, not seen in a browser (REQUIREMENTS GLU-139). The glitter layer (v2) carries `follow = { glue ids, affine m }`; state/store.ts updateProject runs followGlitter (glitter/follow.ts) so a glue move, scale, turn, group turn or mirror updates m; undo restores it; glitterPass draws the unchanged GLS1 deposit through m; a pour or blow bakes it into card space first. Tests: glitter/__tests__/follow.test.ts. Not verified: the draw through m in a real browser. Open decisions: glitter over several glue layers follows only if all move by the same map (else it stays); loose and caught flakes follow too.

Work: Deposit is a card-sized lattice in card space (GLS1). Tie flakes or deposits to the glue stroke or piece, update on move/scale/rotate/group turn, undo, render per owner, blow/pour interplay, deposit format version bump via the seam. Do with layers-glue-turn first.

Files: app/src/glitter/model.ts; glitter/deposit/format.ts; glitter/sim/*; glitter/render/glitterPass.ts; app/src/state/groupTurn.ts

Conflicts or needs: GLITTER 1.3 known limitation and 1.8 card-space render; default was accept for now; needs glue strokes to carry a transform (layers-glue-turn).

### hot-glue-strings (L, Tape and glue)
Owner answer: Longer strings

Status 20 Dec: BUILT (unit-tested, not seen in a browser). Strings are 10 to 150 mm and skill dependent (Daycare many, long, tangled; God-like none), derived from piece seed + glue mess + look.cut.skill, drawn as their own map past the piece rect (glue/hotStringMap.ts, gluePass.drawPieceOverlay). No new stored data, so undo, zip and export need no format change. See GLU-140.

Left: look check in the running app and on export; table values are design values, not calibrated from photos (none seen); glue-layer strokes keep 0 to 2 short hairs (no skill there); no 2.5D drape.

Files: app/src/glue/hotStringMap.ts (new); gluePass.ts; painters.ts (old strands removed); overlay.ts (pointInRings exported); tests glue/__tests__/hotStringMap.test.ts, hotGlue.test.ts

Conflicts or needs: GLU-121 and REF-49: strings live inside the piece glue field; the quad-plus-3.5-mm-apron model breaks at 150 mm.

### thin-paper-see-through (L, Look and rendering)
Owner answer: Let light through

Status 20 Dec: BUILT (unit-tested, not seen in a browser, no GPU timing). Printer, magazine and wrapping paper keep T^2 (capped at 4 %: 1.96, 2.25, 1.44 %) of what lies below, through the existing blend: papers.ts thinPaperSeeThrough, Renderer.ts u_seeThru, piece.ts alpha scale. No read copy, blur or apron change, so S_eff and memory are unchanged by design (not measured); opaque papers, the frost papers and classic-light projects are exactly as before. Left: look check, GPU timing, identity run for the thin papers, calibration of the cap from a real photo. Tests: model/__tests__/thinPaperSeeThrough.test.ts. See PAP-56, PAP-57.

Work: Only transmitting papers take the costly frost path. Give thin office, magazine and wrapping paper a faint cheap see-through from the table values; gate white-on-white unchanged and dark card at most a few percent; measure time and S_eff cost.

Files: app/src/model/papers.ts; render/Renderer.ts; render/viewRegion.ts; render/shaders (not touched)

Conflicts or needs: Paper-Q4 default opaque; RND-146 memory/frame budgets (frost reach raises the view apron); identity baselines for thin papers.

### card-picture-move (M, Interface)
Owner answer: Now

Status 19 Dec: BUILT. model/cardFraming.ts, Renderer pictureRect, ui/panels/CardPictureFraming.tsx, project/zip.ts normalise; tests cardFraming.test.ts, cardFramingActions.test.ts, zip.test.ts (round trip added today); headless tests/ui/cardpicture.mjs not re-run today.

Work: RND-150 is Planned. Add zoom and two offsets to the card picture (defaults zoom 1, offsets 0 so identity holds), crop maths, a small control with reset as one undo step, zip round trip via the version seam, headless test.

Files: app/src/model/types.ts; model normalise; ui card panel; render/Renderer.ts

Conflicts or needs: PIECE_DEFAULTS PD-4 default later; default must stay the centred crop of UI-101.

### interface-ideas (M, Interface)
Owner answer: Ideas follow style or season

Status 19 Dec: BUILT. ui/ai/ideas.ts ideasFor(style, date) shows 12, GenerateDialog.tsx uses it; tests ui/ai/__tests__/ideas.test.ts pass.

Work: QUICK_PICKS has 33 Christmas ideas. Tag ideas by theme, add roughly 30 to 60 new ones, choose the list by style and date season, show about a dozen; December keeps Christmas.

Files: app/src/ui/ai/prompts.ts; GenerateDialog.tsx; uiTextAi.test.ts

Conflicts or needs: UI-A10 default keep Christmas; supports not-Christmas-only; tests pinning 33 ideas change.

### layers-glue-turn (M, Layers and groups)
Owner answer: Glue turns too

Status 19 Dec: BUILT in the model. state/groupTurn.ts rotates glue strokes with the group (mirror included); tests state/__tests__/groupTurn.test.ts pass. Not verified: ui/viewport/geometry.ts still reports glue rotation 0 for a single glue layer's own handles (by design: glue has no own rotate).

Work: groupTurn.ts rotates only non-glue layers; viewport geometry treats glue rotation as 0. Rotate glue stroke points (or give strokes a transform) about the group centre, re-rasterise, one undo step, cover mirror and nesting.

Files: app/src/state/groupTurn.ts; ui/viewport/geometry.ts; model/groupsOps.ts; app/src/glue/

Conflicts or needs: UI-G15 default accept for now; needed before glitter-follow-pieces.

### fibres-default-zoom (M, Edges)
Owner answer: A little bolder

Status 19 Dec: PARTLY/BUILT in the TS reference. render/edgeFibres.ts has EF_FLOORW 0.4, EF_FLOOR_OP 0.15 and a zoom fade (edgeFibres.test.ts). 20 Dec: floor, tape path and unit tests (presence, strength 0, monotone fade, TS = GLSL text) done and passing. Not verified: any browser or GPU view, G1 recalibration, identity re-record.

Work: EF_PIXW 0.8 px area-preserving floor gives only a faint rim. Add a visibility floor (about 0.4 px wide, about 0.15 opacity) in the TS reference and GLSL text, fade it out above about 2x zoom, recalibrate G1 at S 1, re-record identity.

Files: app/src/render/edgeFibres.ts; app/src/render/shaders/paper.ts (not touched); tests/fibres/

Conflicts or needs: EDGE_FIBRES 13.1 default honest and the real-photo calibration; a pixel floor conflicts with RND-159 zoom independence (correlation 0.95 across S 1 to 16), so the floor must fade with zoom; no-halo rule.

### skill-roughness-slider (M, Skill and cutting)
Owner answer: Widen the slider

Status 19 Dec: BUILT. cut/scale.ts roughFactor() widens above 0.5 and is used by all cut tools; tests cut/__tests__/roughness.test.ts pass.

Work: At 100 percent it moves a shape about 0.01 of 255. Widen the mapping to a clearly visible range in the next cutting calibration pass; default 0 stays; ladder order unchanged.

Files: app/src/cut/scale.ts; cut/region.ts; Roughness slider mapping in app/src/ui/

Conflicts or needs: CUT-043/047 bands: roughness adds on top of skill and must not break the ladder.

### interface-height-simple (M, Interface)
Owner answer: Show it in Simple on depth styles

Status 19 Dec: BUILT. ui/panels/heightLevel.ts used by PropertiesPanel.tsx; budgets.ts raised; new test ui/panels/__tests__/heightLevel.test.ts (today) and levelCoverage tests pass.

Work: Height is level all for every style. Add a style depth flag so Height is level simple on 2.5D styles; update budgets.ts, wording.ts; headless usability test.

Files: app/src/model/styles.ts; ui/panels/EveryPiece.tsx; LookSections.tsx; ui/level/budgets.ts; wording.ts

Conflicts or needs: UI-A7 default all only; Simple budgets are fixed per surface and grow by one for depth styles; level by style, not skill (UI-90).

### fibres-tape-edges (M, Tape and glue)
Owner answer: Fuzzy long edges (note: duct threads are white, soft and bend, not straight)

Work: TAPE_EDGE_FIBRES table exists but no tape shader draws it. Draw long-edge hairs in the tape shader; add colour and bend per tape kind: duct threads white with strong curl and little lean; masking and washi paper colour; torn ends unchanged.

Files: app/src/render/edgeFibres.ts; app/src/glue/shaders.ts (not touched); app/src/glue/tapeLook.ts

Conflicts or needs: EDGE_FIBRES 8/9 draw tape hairs in core colour as straight-leaning capsules; the note overrides for duct. Tape compile cost already above design (RND-155); duct thickness is an estimate.

### glitter-blow-direction (M, Glitter)
Owner answer: Eight directions

Work: blow.ts drives all flakes to the top. Add 8-step direction to hop and seam handling, a dial in the Blow flyout, remembered direction, Daycare refuses downward directions, sim tests.

Files: app/src/glitter/sim/blow.ts; sim/seams.ts; glitter/actions.ts; glitter/ui/GlitterFlyout.tsx; glitter/text.ts; glitter/skill.ts

Conflicts or needs: GLITTER 1.7 top only; a dial would be a fifth Simple flyout control against the four-control budget, so put it under All settings or a pop-up; Daycare rule is behaviour, not a gate.

### edge-shadow-strength (M, Look and rendering)
Owner answer: Faint (0.7, as built) (note: they all need a darker shadow with quicker fade)

Status 19 Dec: BUILT in code. EO_RMIN 0.35, EO_RK 0.8, EO_RCAP 1.4, EO_GAMMA 1.8, EDGE_AO_REACH_MM 2.34 in render/edgeOcclusion.ts; STYLE_FINISH_EXTRA cutglue 1.0, others about x1.4; unit tests edgeOcclusion*.test.ts pass. Not verified: browser gates tests/edgeao G5-G10 and identity re-record.

Work: Derived from EDGE_OCCLUSION 3.2/3.3: Cut & Glue strength 0.7 to 1.0, other presets x about 1.4 (max 2, cap 0.9); R(h)=clamp(0.35+0.80*sqrt(h+0.08),0.35,1.40) (EO_RMIN 0.35, EO_RK 0.8, EO_RCAP 1.4); EO_GAMMA 1.3 to 1.8; worst reach 3.2 to about 2.2 mm so EDGE_AO_REACH_MM 3.3 to about 2.3. Tape ring follows. Re-pin tests, gates G5-G10, identity; check slider word thresholds and zoom 4/8 for halo.

Files: app/src/render/edgeOcclusion.ts; app/src/model/sceneData.ts (STYLE_FINISH_EXTRA); render and model edgeOcclusion tests; tests/edgeao/

Conflicts or needs: Overrides the E1 calibration (REAL glued-flat photos show a 3 to 6 percent hairline, EDGE_OCCLUSION 10b, RND-153); refines GLU-065 and RND-068; generated GLSL text and identity baselines change though no shader file is edited.

### zoom-desk-capture (M, Zoom and view)
Owner answer: Desk gets the camera look

Status 20 Dec: BUILT, NOT SEEN IN A BROWSER. render/deskPass.ts deskCaptureFor + render/shaders/desk.ts (deskCapture, 7 u_cap* uniforms) give render-desk the capture noise, tone and white balance in the Render view; Render off, exports and identity captures stay plain (isWorkingView in engine/workingView.ts). Lens parts stay off the desk (chosen default, revisit later). Headless tests only (render/__tests__/deskCapture.test.ts): GLSL not compiled on a GPU, no screenshot, compile gate G11 unmeasured. REQUIREMENTS RND-171, RND-168.

Work: Z13 Q8 keeps the desk clean. Give render-desk the capture finishing (noise, tone, white balance) in the view; exports never contain the desk; Render off stays plain. Decide later whether lens parts also reach the desk.

Files: app/src/render/deskPass.ts; Renderer.ts; render/shaders/desk.ts (not touched); engine/workingView.ts

Conflicts or needs: ZOOM_TEXTURES Z13 Q8, RND-134; Render off working view must stay clean (interface-render-off); RND-142 must cover the desk.

### glitter-startup-cost (S, Glitter)
Owner answer: Prepare at first glitter use

Status 20 Dec: BUILT. glueProgramList() no longer holds the glitter program (render.test.ts pins this); glitterProgramEntry compiles it on first use.

Work (original): glueProgramList() in gluePass.ts adds GLITTER_PROGRAM so every card compiles it. Remove that entry; glitter pass compiles on first draw; optionally prime on tool select; update warm-list tests and NFR-148 note. Not applied (needs test changes).

Files: app/src/glue/gluePass.ts; app/src/glitter/render/glitterPass.ts

Conflicts or needs: GLITTER 1.14 Q8 default was keep at start-up; first pour must not hitch.

### sticker-laying-slip (S, Other)
Owner answer: Small slip when laid (note: so it depends on skill level)

Work: STICKERS_DESIGN S-Q4/S-Q18 fix 8 degrees and 4 mm for all. Amend so the bound scales with the skill ladder (full at Daycare, shrinking, 0 at God-like), reusing GLU-108 to GLU-110 channels. Doc and ledger now (GLU-127); code when stickers are built.

Files: docs/STICKERS_DESIGN.md; docs/REQUIREMENTS.md

Conflicts or needs: S-Q4 default was one fixed bound; God-like no-mistakes rule now applies; consistent with GLU-108.

### layers-pick-inside (S, Layers and groups)
Owner answer: As built (note: second click on the same item should select only that one)

Status 19 Dec: BUILT. model/groups.ts unitFor() narrows straight to the piece at any depth, and for a loose piece in a multi-pick; tests model/__tests__/groups.test.ts (lines 259-303) and ui/viewport/__tests__/groupCanvas.test.ts pass. A real-click headless run was not done.

Work: Built (second click goes one level down, Alt picks the piece) matches for one level. Verify with a headless click test that a second click leaves only that item picked, also for an ungrouped piece.

Files: app/src/ui/viewport/Viewport.tsx; groupCanvas.ts

### layers-delete-locked (S, Layers and groups)
Owner answer: Refuse the whole delete

Work: state/groupOps.ts deletes unlocked pieces and keeps locked ones. Make any locked piece in the pick stop the whole delete with the unlock message and no undo step; update tests. Not applied (not a constant).

Files: app/src/state/groupOps.ts; app/src/model/groupsOps.ts; tests

Conflicts or needs: UI-G1 default; UI-G14 'stayed' message goes away.

### zoom-mat-size (S, Zoom and view)
Owner answer: A3 for every card

Work: Built: A3 floor but A4 for cards with long side up to A4_MAX_CARD_LONG_MM = 135 mm. Every preset (smallest 148 mm) already gets A3; set the constant to 0 and rewrite the A4 tests to follow exactly. Not applied (four tests assert A4; no reachable card affected).

Files: app/src/render/workSurface.ts; app/src/render/__tests__/workSurface.test.ts

Conflicts or needs: ZOOM_TEXTURES Z13 Q2 and Z16(b): A4 for tiny cards.

## 3. Other open items

- **Public release (owner: treat it as public):** needs a licence plan. The cutout model (SAM 3) and the image model (SDXL) licences conflict with a public release; also privacy review, no private paths, first-run flow, packaging, accessibility. Needs its own design before any code.
- **33 GB image model on a 10 GB card:** needs offload or quantisation, a disk check and an honest download notice. See ai-models above.
- **Edge shadow numbers are derived, not calibrated.** Calibrate by eye on the contact sheets once lane A is rebuilt; the owner has not seen the shadow, fibres or the tape ring yet.
- **Tape compile cost:** washi +30 ms, first tape kind +28 ms against a +25 ms target; glitter program compile 142-154 ms against a 100 ms exception (moves with the start-up item above).
- **Three tape identity probes** differ at setting 0 by one level in one byte (tape/render/scale-0.707 frame and padded, tape/export/phone@1).
- **Zoom:** W3 detail integration (removes the old hairs in `detail.ts`), W4 piece tiles, W5-W9; raise the 8x ceiling only after W2-W4 are green (owner: 8x now, 16x later, 32x ceiling); remaining red gates: detail energy G3, G12 detail source check, G6 desk luma, two float-floor pixels (D5, lane N1). `zoom:all` had 14 red rows at the last full run.
- **Heights program:** `HEIGHT_FS` still reads interpolated varyings; give it the same fragment-coordinate map as the piece program.
- **Isolated hash-root flips at zoom 16** (up to 59 levels, a few per frame) inside the float-floor rule.
- **GPU driver noise:** 1-level changes in a few pixels between renders of one state; gates settle the GPU first. The glitter picture checks use a bounded pixel difference.
- **Edge-shadow follow-ups:** compile cap headroom (render-shadow 67-72 of 70 ms), strip probe for mutation M9, ledger full recount.
- **Glitter follow-ups:** richer look (foil streaks, bokeh, holographic), blow variants, desk deposit, sticker wave, click-pick on the card is declined (Layers panel only).
- **Groups leftovers:** GRP-15 re-cut on release, DOC-238 peel gate, GRP-09 full export comparison, narrowing status line, right-edge tag clamp, flip drift; group-row right-click may show the browser menu.
- **Simple view:** declare levels on the remaining surfaces then make `level` required; convert 14 skipped `level.mjs` gates.
- **Wave 1 items from earlier:** H2, model-mixer S0a, M1, capture-B, rc-P0, tests-gates T1.
- **Smaller leftovers:** piece-defaults links and status line, Reset-all wording, WebGL context restore (NFR-100), final end-to-end run (NFR-034), scissors calibration, blur gate viewport rerun, DOC-209, lengthwise duct-tape rip, About keyboard list, dead `LightDial.tsx`, `packProject` dropping empty `pieceDefaults`.
- **Rotated and mirrored slanted-edge fibre row** is skipped until the F3 sampler exists; `identity-baseline.pre-fibres.json` is now a snapshot of the new numerics, not of the original pre-feature render.
- **Reference photos** to be taken by the owner (answers say yes): edges and tape, glue and glitter and stickers, lights and foil and phone flash, tears and curls and cut sizes. Locations: `references/`, `references/index.html`, `references/research/`, `references/26-glitter-and-stickers/`.
- **GLU-135 tape skill (20 Dec):** cut jaggedness, taper, uneven pressure, bunched wrinkles, bubbles on all tapes, tip curl by skill and automatic tape-corners strips following the piece skill are built and unit-tested but NOT SEEN IN A BROWSER. Look at masking, clear, duct and washi at skill 0, .25, .5, .75, 1 (Tape tool and a tape-corners piece), tune the table in glue/tapeSkill.ts, check the 8-slot crease loop's compile time, and re-run the tape identity baselines (God-like strips should be unchanged apart from the auto strips now using the hand).
