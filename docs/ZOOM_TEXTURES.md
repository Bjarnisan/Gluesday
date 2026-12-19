# Textures and surfaces at every zoom; a finite cutting mat on a table

Ledger: RND-131 (sharp at every zoom), RND-132 (infinite-zoom textures), RND-133 (a limited cutting mat on a table), RND-134 (mat and table follow the light and zoom rules), UI-94 and UI-95 (the side bars, now built: `docs/SIDEBAR_LEVEL.md`). Source: the owner's messages of 18 Dec: "can you make sure textures can handle all zoom levels? They look off when zoomed in a lot", "the textures should be one of those infinite zoom algorithms", "the cutting board background should be a limited size and be on a table so it's more realistic".

Status: designed by seven read-only studies and a synthesis, then reviewed against the code by an independent reviewer who found eight blockers and several smaller gaps. **The amendments in this block are decisions; where they disagree with the text further down, they win.** Built so far: lane W1 (desk integration: `render-desk` in `Renderer.present()` under the card composite, the work surface from the Viewport, the pan clamp), 19 Dec; see ARCHITECTURE.md 7.4 and RND-143 to RND-145. Lane W2 (the view frame: S = zoom x dpr above 1 renders the visible region at S exactly with the export's `renderRegion` into one persistent 4.5 Mpx frame, shown 1:1 at a snapped device origin; glide drafts on the 1/8-octave grid; the adaptive drag policy; `tests/zoom/glide.mjs` for G14), 19 Dec; see ARCHITECTURE.md 7.4 and 7.6 and RND-135, RND-139, RND-140, RND-146. The other lanes are not built unless their own notes say so.

## Amendments after review (18 Dec 2026)

**Z1. Where `render-detail` is registered (blocker 1).** `RENDER_PROGRAMS` is the first-frame warm list (its test requires `render-piece` first, unique names, constant loops) and idle programs are a separate hard-wired list that a test keeps out of `RENDER_PROGRAMS`. Decision: a THIRD list, `SCENE_IDLE_PROGRAMS`, with its own structure test (unique names, constant loop bounds, one colour output, no overlap with the other two lists). The detail program compiles when the renderer is idle; a `detailReady` flag is part of `sceneKey`, so a frame drawn before it finished is re-drawn when it does; `renderToPixels` awaits the program before an export whose scale makes the detail pass draw (S above the footprint gate). At S <= 1 the pass never draws, so a missing program changes nothing. The first-frame budget does not include it; its own ledger entry carries the cold-compile figure (Q1: 150 ms is accepted for this program).

**Z2. Detail coverage at the real card edge (blocker 2).** The card's cut edge is the analytic `cardSdfAt` plus the `cardDisp` noise displacement per edge tool (torn edges move up to about 3 mm) and glue passes use `cardScissor`; a rectangle cannot stand in for it. Decision: the CARD variant of `render-detail` evaluates the same card SDF and displacement as the card program (the shared GLSL chunk, including `u_noise`), so fibre, tooth and pore detail stop exactly at the cut edge. Pieces use their own geometry (`PIECE_VS` varyings and the piece's coverage). Gate (new, G21): at zoom 8 on a card with a torn edge and on one with a scissored edge, no detail pixel lies outside the cut edge and none is cut off inside the paper. The rule G12 "no `u_noise`" applies to `noiseH`, the desk program and the PIECE variant of the detail program, not to the card variant.

**Z3. One call site per heavy helper (blocker 3).** `render-detail` and `render-desk` are separate programs, so the 1.20x cap of `render-piece` does not apply to them, but the contract rules still do: constant loop bounds, one colour output, and each heavy helper (`voronoiB`, `fbm*`, `vnoise4`, `bandFbm4`) at ONE call site. Eight octaves and two fibre layers are therefore one loop-free call over a packed `vec4` of octaves per layer, or separate program variants chosen by a `#define`; if a case truly needs a second call, `contracts.ts` gets an explicit, commented exemption for that program, with a measured compile figure. The `NOISE` chunk in `common.ts` bundles `uniform sampler2D u_noise` with the hashes, so **N1 does not edit `common.ts`**: `noiseH.ts` carries its own integer hashes (duplicated, the way `CRUMPLE_BAKE_FS` does) and a test proves they equal `common.ts` by a JS reference. A glkit-style check asserts the one-call-site rule for the new programs.

**Z4. The freeze rule is exact (blocker 4).** The lattice of `tornFibres`, the `screenT` rag, `photocopyT` grit and the burned edge is frozen at `pixF = max(pixMm, 0.9995 / u_pxPerMm)`, not 0.995: a 0.5 % change of lattice scale would re-shuffle the fibre arrangement between S = 1.0 and S = 1.005 (the lattice coordinate moves about four cells at 100 mm). 0.9995 absorbs the table-margin rounding (the export's `sx` reaches about 1.0003) so export pixels and view pixels share one lattice. Gate (G15 tightened): the S = 1 export and the S = 1.01 view of one canvas window match in structure (normalised cross-correlation of the fibre arrangement at least 0.95), not identically. The zoom-8 review also checks that the base value-noise lumps are not visible without the detail pass.

**Z5. Memory (blocker 5).** Entering view mode DISPOSES the two whole-frame LRU frames at once (they are rebuilt on demand at S <= 1; about 148 to 155 MB for a 5x7), reuses one set of attachments for the view frame, and counts `cread` (RGBA16F, +8 B/px, only for translucent papers) and the global glow prepass frame (about 41 MB transient). The view-region pixel budget is `VIEW_FRAME_MAX_MPX` (default 4.5); above it the effective scale S_eff drops and the present magnifies with bilinear at most 1.2x. The renderer keeps an accounting counter (bytes allocated by `makeFrame`, `lin`, the glow pyramid and `cread`) because GPU memory cannot be read headlessly; gate G10 reads that counter: steady state at most 150 MB, transient peak at most 200 MB for at most 3 s, no single allocation above 140 MB.

**Z6. Phone and film grain keep their pixels at S <= 1 (medium).** The phone grain (`PHONE_NOISE.texelsPer1920` 0.35, lod about -1.15) and 110 film (lod below 0 above scale 0.96) are already below lod 0 at S <= 1, so the rule is "analytic grain only when S > 1 AND lod < 0"; the sampled path is untouched for S <= 1. Phone and 110 film join the S <= 1 pixel-identity list of G1. The unfinished sentence about the phone is deleted.

**Z7. The compile gate is deterministic enough to gate (medium).** NFR-093 is a developer-run ledger and one headless cold compile varies by 0.4 to 2 s on about 2.2 s. G11 therefore gates on (a) the median of at least 5 cold compiles with a stated tolerance of 5 %, and (b) a deterministic proxy, the translated HLSL length (or instruction count) read through `WEBGL_debug_shaders` where the browser offers it. Both are produced by `compilebench.mjs` (lane N1) and checked in a vitest or harness check, not a manual ledger step.

**Z8. Custom card sizes are not a case today (medium).** `CANVAS_PRESETS` tops out at A5 or 5x7 landscape (about 4.3 Mpx, 121 MB per frame at scale 1); there is no custom-size path. The "12x16 in card gets an A2 mat" test and gate wording are conditional on custom sizes arriving. A note in the plan: before custom sizes land, the whole-frame S <= 1 path needs a frame-size cap (17 Mpx would be about 484 MB).

**Z9. Order against the other jobs (medium).** The edge-handles job, the glue and tape job, the Simple-interface S1 and the group wiring are committed; the slider-knob job and group part G2 are running but touch only `app/src/ui` and `app/src/state`. The render lanes therefore go FIRST among the owners of `Renderer.ts`, `Engine.ts`, `finish.ts`, `contracts.ts`, `paper.ts` and `piece.ts`, before wave 1 of the build plan (H2, capture-B, render-contact), which rebases onto them. One owner per hot file per lane: W1 owns `Renderer.present()` and the `RENDER_PROGRAMS` list; W2 owns the frame and cache code; W3 owns `drawScene` hooks and the freeze constants. Changes to hot files are small insertions behind named seams (a view-frame function in a new file, a detail-pass module); lanes merge by function name. **N7 is not an agent lane**: the lead updates `REQUIREMENTS.md` and `ARCHITECTURE.md` as each lane lands (append only, last step).

**Z10. What pan and wheel zoom do to `interacting` (medium).** The code does not match the draft: `Viewport.tsx` `case 'pan'` only calls `setUi`; `setInteracting(true)` runs for move, scale, rotate, stretch and glue drags and for the light pad and slider drags, never for wheel zoom or pointer pan. So pan and zoom render at FULL S and the 6 to 10 ms view-render estimate has to hold there (gate G9, measured with pan and wheel zoom, not only with drags). The adaptive policy (scale `max(1, 0.5 S)` only when the last frame took over 12 ms) applies to the drags that already set `interacting`.

**Z11. Fractional device pixel ratios (medium).** Windows machines often run at 1.25 or 1.5. G2, G13 and the snap gate add dpr 1.25 and 1.5. Rule: the canvas bitmap size is `round(clientSize * dpr)`; the view origin is snapped to whole DEVICE pixels; the present reads `texelFetch` at an integer `u_devOrigin`; overlays use the true pan and differ from the snapped picture by at most 0.5 device px. Seams or a one-pixel shift between the view region and the DOM overlays at 1.25 or 1.5 fail the gate.

**Z12. Small corrections (low).** The export apron at S = 16 is computed, not "about 1400": `apronFor(SCENE_REACH_MM + plan.reachMm, ...)` aligned to 64 (about 1152 for the default reach; the figure in the text below is an overstatement). The view region is clamped at the outer card frame (no apron outside the frame, unlike the export tiling): pixels within the capture reach of the frame edge may differ by at most 2 LSB from the export; this is an accepted, documented difference. The detail pass is guarded on `floatTargets` (RGBA16F is needed so that `m > 1` does not clamp), with a gate for the RGBA8 fallback (the pass is off, nothing else changes). Full-card quads at S >= 16 are clipped to the region before the vertex stage (scissor plus a tight quad) so the varyings keep their precision; a seam check at S = 16 is part of G2 and of W8.

**Z13. Decisions on the open questions (defaults taken; the owner can change them later).** Q1 yes (150 ms for `render-detail`, idle). Q2 A3 450x300 mm floor, A4 only for tiny cards, rungs A2, A1, A0. Q3 Zoom to fit is unchanged (the default picture stays the same); the mat edge appears after zooming out; a "Show the whole desk" action is offered. Q4 an infinite procedural table, pan clamped to the mat inflated by `max(100 mm, half the short mat side)`. Q5 zoom limits 0.03 to 8 at the first release, 16 after the piece detail tiles (W4, W8), 32 the ceiling. Q6 sensor noise per OUTPUT pixel; film, phone and instant grain evaluated analytically at physical size. Q7 snap the pan to whole device pixels. Q8 the desk stays clean (no capture look); light direction from the rig, colour tinted 50 %; the Render view off uses the work light. **Q9 is moot**: the side bars are built (`docs/SIDEBAR_LEVEL.md`): paper boards over the work surface, so the CSS desk texture behind the bars is no longer visible and the construction chrome swap, the sugar tile and the dpr-density chrome tiles are dropped. Q10 the mat and table follow the UI look only. Q11 4.5 Mpx first, W9 only if measured. Q12 edge hairs use `tearFiberMm / 2.3`, surface fibres keep per-paper values. Q13 start without touching `render-piece`. Q14 photographs are source-limited (the paper detail does the macro look). Q15 yes: mat lines 0.30 and 0.55 mm, desk vignette 12 %.

**Z14. Lane N5 shrinks to a test.** With the boards built, N5 is only: a unit test that the mat and table families (the WebGL surfaces) never intersect the board's paper family (already in `ui/theme/__tests__/boards.test.ts`; extended when new surfaces are added), and the per-look mat and table pairing (design section 3.8) that W1 reads. The viewport inner-edge shadow is not needed (the boards cast it). No chrome texture work.

**Z15. Lane order (replaces the section 7 order where they differ).** Wave Z0 (new files and harnesses, no hot-file edits, parallel): N6 (harness, FIRST the identity baseline), N1 (noise core + compile bench), N2 (work-surface spec). Wave Z1 (new files, parallel, after Z0): N3 (desk shader), N4 (detail shader). Wave Z2 (hot-file owners, one at a time): W1 (desk integration), then W2 (view frame), then W3 (detail integration and the freeze rule). Wave Z3: W5 (tape and glue zoom), W6 (capture zoom; waits for capture-B, so it moves after wave 1), W7 (photographed table). Wave Z4: W4 (piece detail tiles), then W8 (zoom limit to 16), W9 only if measured. Each wave ends with the identity gate (G1) and the lead's verification before the next starts.

**Z16. Corrections found by wave Z0 (built and checked).** (a) A 12x16 in card needs 570 x 513 mm of room with the stated margins and lane, so it gets A1 900x600, not A2 (G7 reads "mat grows to A1 for a 12x16 in card"; still conditional on custom sizes, Z8). (b) Every current preset gets the A3 landscape mat: A4 is allowed only when the card's long side is at most 135 mm and the room really fits (`A4_MAX_CARD_LONG_MM`), and the smallest preset (A6, 148 mm) is above it; raise the constant to 150 to give A6 an A4 mat (1.1 mm slack in portrait). (c) For left-handed users the 5 mm snap applies to the card's top-right corner, so the mirror is exact. (d) `surfaceAt` returns `mat` or `table` only (the table is infinite); W1 adds "outside the pan limit" if it needs one. (e) The compile reference was recorded on a busy machine: re-record on a quiet one (`node tests/zoom/compilebench.mjs --record --force --runs 11`) before the first shader lane is gated on it; the HLSL-length half of the check is exact. (f) The scripts `compilebench.mjs` and `noiseh-gpu.mjs` are wired into package.json as `zoom:compile` and `zoom:noise`. (g) The "mat and table families never meet the board paper family" test belongs to the test of the boards (`ui/theme/__tests__/boards.test.ts`), extended in W1 using `WORK_FAMILIES` from `render/workSurface.ts`.

**Z17. Shaders built in wave Z1 and the compile gates they could not meet (decided by the lead; the owner can change it).** The desk program (`render-desk`, `app/src/render/shaders/desk.ts`) and the detail program (`render-detail` piece variant and `render-detail-card` card variant, `shaders/detail.ts`, `detailParams.ts`) are built as new files, tested on the real GPU path by private-context harnesses (`tests/zoom/desk-harness.mjs`, `detail-harness.mjs`) and not yet wired into the renderer (that is W1 to W3). Measured cold compiles: render-desk 516 ms against 1124 ms for render-table (ratio 0.459), render-detail 215 to 240 ms, render-detail-card 345 to 400 ms. The gates were 0.35, 150 ms and 150 ms. They are relaxed, not met: render-desk at most 0.50 x render-table, render-detail at most 250 ms and render-detail-card at most 420 ms, all idle or first-frame one-time costs that the user never sees as a stall (the desk compiles in parallel with the first frame; the detail programs are idle programs). The cheaper cuts (numerals, one-octave grain, no specks or tooth) each lose visible realism, which the owner values more than a one-time 100 to 200 ms. The second clause (render-present plus render-desk at most 1.05 x today's render-present) is checked by W1 once the desk code leaves the present program. Open items from the same wave: (a) foil papers lose their fine texture between zoom 1 and 16 in the BASE sparkle and crumple texture, not in the detail pass, so two foil G3 gates stay red until a base lane carries zoom continuity; (b) the piece variant trims overhanging pieces at the plain card rectangle, so a piece hanging over a torn or scissored card edge can leak detail by up to about 3 mm there: W1 and W3 draw such pieces through the card variant's clip; (c) the harness HLSL-length check is a proxy and informational only; (d) look defects from the verifier (a pale hotspot on the table at zoom 0.03, flat stripes on the mat side face, wood less saturated and streaky than the real photos) are fixed in the polish lane before W1.

**Z18. Wave W2 as built (19 Dec) and what it left open.** The view frame is built (`renderRegion` shared with the export, `viewRegion.ts`, program `render-present-view`, a persistent frame of at most 4.5 Mpx bucketed to 256, glide quantisation, settle in about 170 ms). Green: identity 140/140 at 0 LSB, equiv 120/120, memory, glide, fractional, desk-live 278. Red and left open: (a) at device-canvas sizes above 4.5 Mpx the view frame is rendered at a smaller S_eff and magnified (1.17x at 1920x1080 css with dpr 2, 1.30x at 3840x2160 css with dpr 1): the claim "view equals export up to S 8 at every dpr" holds only up to 4.5 Mpx of device pixels, which includes the owner\'s display (2560x1440, 3.7 Mpx); W9 (tile cache) stays conditional and is not needed for it; (b) when the budget leaves no pan margin the reach of tape film, frost and shadows is cut at the viewport edge: the plan must keep a reach margin and lower S_eff earlier (follow-up W2b); (c) pans at dpr 2 on a canvas that fills the budget re-render the region every frame (G9/G22 red at dpr 2 only); (d) the memory transient peak limit is 200 MB per Z5 and the script still gates at 250 MB; (e) G5 recentre has one value at 2 LSB, G2 at S 16 dpr 2 one pixel at 3 LSB (float precision at large frame coordinates, lane N1 ground); (f) the pan rule now keeps at least 64 css px of mat in view (Z13 Q4 old wording superseded); Ctrl+0 recovers the view. The rows owned by W3 (energy, detail G12) and W4 (letter edge) stay red until those lanes land.

Gates changed by the amendments: G1 adds phone and 110 film at S <= 1 and a glow = 1 check at the S = 1 switch; G2 adds dpr 1.25 and 1.5 and S = 16 seams; G10 uses the accounting counter; G11 as Z7; G15 as Z4; new G21 (Z2); new G22: pan and wheel zoom hold the frame time at full S (Z10).

---

## The design (as synthesised, before the review; the amendments above win)


Status: the one design. Sources: seven analyst studies, plus my own checks in the code (Engine.frame, Renderer.RENDER_PROGRAMS, finish.ts PRESENT_FS, surface.ts SURFACES, paper.ts pixMm-anchored lattices, contracts.ts, themes.ts, Viewport.tsx VIEWPORT_DESK, textureGen.ts, docs/ARCHITECTURE.md 7.4, docs/REQUIREMENTS.md RND-128 to RND-134 and UI-94/95). Cite function and constant names, not line numbers (other jobs are editing app/src).

Ledger already holds RND-131 (sharp at every zoom), RND-132 (infinite-zoom textures), RND-133 (limited mat on a table), RND-134 (mat and table follow light and zoom rules), UI-94 and UI-95 (side bars). This design is the plan that closes them. New entries are in the ledger output.

### 0. Decisions in twelve lines

1. Three layers, each infinite-zoom by a different mechanism. (a) WORLD pass: desk = finite mat on an infinite table, analytic per device pixel, own program `render-desk`. (b) CARD view frame: for S = zoom x dpr > 1 the card is re-rendered for the VISIBLE region only at scale = S exactly (the export machinery, Region with tileX/tileY/fullW/fullH), presented 1:1 with NEAREST at integer device offsets. For S <= 1 nothing changes. (c) DETAIL pass: a new small program `render-detail` (PIECE_VS + DETAIL_FS) drawn after each piece only when the footprint is below 0.08 mm; it adds paper fibres, tooth, pores, edge fringe hairs as footprint-faded analytic functions of mm.
2. Detail goes into a new post-pass program, NOT into render-piece (at 1.19 of 1.20) and NOT into a render-piece-hi variant (ARCHITECTURE 7.4 says avoid extra variants; a variant is a 2.2 s compile and a second copy to maintain). The detail pass modulates the already shaded colour: multiplicative albedo term plus a slope term driven by ONE effective slope-light vector computed from the light rig (exact to first order, section 3.3).
3. The 1024 px paper/formation/wear/crumple bakes are NOT rewritten. They stay as the coarse layer and as the whole look at S <= 1. The analytic layer adds what is finer than a texel and takes over the fibre look as the baked texel runs out (kMag handover). This keeps the default view byte-identical.
4. Every pixel-anchored lattice (tornFibres fw, screenT rag, photocopyT grit, burned nPx) is frozen at one canvas px: max(pixMm, 0.995/u_pxPerMm). Bit-identical for scale <= 1, and above 1 the pattern stops re-arranging with zoom, so viewport == export.
5. Zoom limits: out 0.03 (3 m view, table infinite). In: 8 at first release (dpr 1 and 2), 16 after piece detail tiles (lane W4), ceiling 32 (physical content ends near 3 um; float32 is exact enough to 32 with mat-local and piece-local coordinates). Nothing beyond 32 is planned (needs per-octave origin split).
6. Mat: A3 450x300 mm floor (A4 300x220 only for tiny cards, then A2 600x450, A1, A0), 8 mm corner radius, 3 mm thickness read through a bevel band plus rim plus cast shadow, printed grid anchored at the mat's own corner, analytic stroke-digit rulers, 30/45/60 degree rays and a protractor arc, rubber micro-grain and healed scars. Table: infinite, three kinds (wood planks, laminate, painted bench), own pores/rings/sheen, soft contact shadow of the mat, AO band. All hashed, non-periodic, footprint-faded.
7. Side bars: every theme's chrome texture family must not equal the family of its mat or its table (unit test + headless colour-distance audit). Construction (chrome is a cutting-mat tile today) gets a new chrome tile; Kraft keeps walnut chrome and therefore gets a laminate table; tiles are generated at device density.
8. Capture effects: sensor noise stays per OUTPUT pixel (viewport at zoom Z, dpr d == export at k = Z*d); film grain, phone grain and photocopy toner become analytic when the baked grain is magnified (lod < 0); date stamp glyphs become analytic; frame-fraction effects (vignette, leaks, glow) unchanged.
9. Defaults are pixel-identical for S <= 1 (frame texture and card interior of the present output), and for exports at scale <= 1. The desk pixels change by design.
10. Memory: one persistent view frame of at most 4.5 Mpx (126 MB), never reallocated per frame; the whole-frame frames are disposed 3 s after entering view mode. Frame: pan inside the margin is present-only (about 1 ms), recentre or zoom settle about 6-10 ms.
11. Piece bitmaps (SDF corners, photo albedo, glue map, tape end profile) are the remaining finite things. They get their own later lanes (W4, W5). Photos are source-limited: macro detail on photos comes from the paper under the print, not from the bitmap.
12. Order: new-file lanes start now (N1-N7); everything that edits Renderer.ts, Engine.ts, contracts.ts, finish.ts, piece/paper shaders waits for the handles job and is sequenced with H2, capture-B and render-contact (section 7).

### 1. What is wrong and why (verified)

### 1.1 The render cap (dominant cause)
- Engine.frame(): scale = min(1, zoom*dpr*1.25), min(scale, 0.5) while interacting, max(0.05, ...). Renderer.render() quantises to a 1/4 octave and never exceeds 1; the region is the WHOLE frame (frameRect). Renderer.present() magnifies the finished RGBA8 frame with textureGrad (bilinear).
- Measured (dpr 1, 1044x789 canvas): zoom 0.4 -> 768x1088, 0.6 -> 1280x1792, 0.8 and above -> 1536x2112 (3.24 Mpx, 91 MB, never grows). One render pixel = 84.7 um = 1 canvas px. At zoom 8 each frame pixel covers 8 CSS px (16 device px at dpr 2).
- Measured vs the app's own export at the same magnification (export is ground truth: viewport and export are pixel-identical at 1:1): fine-detail energy ratio at 8x: paper 0.37, felt 0.26, tape 0.36, star 0.25, glue 0.33, lettering 0.09; detail correlation 0.00-0.08. Edge widths (10-90 %): letter edge 10.7 device px at zoom 8 (export 8x: 1.8), tree cut line 6.5 (1.24); at dpr 2 zoom 4 the letter edge is 21 device px.
- Interacting (hand pan, handle or slider drags) caps scale at 0.5 at every zoom: at zoom 4 the frame is 768x1088, then pops sharp 150 ms after release (felt energy 1.5-2x, tree edge crop RMS 2.8-3.25). Wheel zoom and pointer pan do not set interacting.

### 1.2 The textures themselves run out (second cause)
Even rendered at true scale 8 or 16 the shaders output nearly flat paper (cardstock, printer, matte, vellum, magazine: flat; construction, kraft, tissue: soft flocs only).
- u_paperTex (1024^2, tile = u_fibScale*48 mm): texel 9.4 um (glossy), 14.1 (printer), 16.4 (cardstock/newsprint), 23.4 (construction), 37.5 (kraft), 46.9 (cardboard), 56 (watercolour). Texel = pixel at zoom 9, 5.2, 3.6, 2.3, 1.8, 1.5 (dpr 1). Fibres 12-45 um wide are 1-2 texels: ribbons from zoom 3. Repeat every 9.6-57.6 mm (two taps at 1.0 and 0.77x rotated 6 deg hide it: autocorrelation max 0.07 at 397 px, nothing above 0.08, so no visible repetition today).
- u_paperTex2 formation: texel formMm/128 (31 um at the 4 mm default); no octave below formMm/8 = 0.5 mm. u_wearTex: 78 um texel (80 mm tile), scratches 20-60 um are sub-texel (bilinear bands from zoom 1.1). u_crumple: primary/secondary/tertiary texel 86-156 / 36-66 / 14-25 um (rope-smooth creases from zoom 3). backPrintT 94 um texel.
- Sensible amplitudes: baked amplitudes were calibrated for 85 um pixels, so rendering sharper alone does not give a macro look (default bare paper std 0.7-1.0 luma levels in a 240x160 crop).
- The 256x256 u_noise lattice repeats every 256 cells (vnoise(pmm/0.25) every 64 mm, tornFibres every 29 mm, wood pores every 28 mm across grain).
- VERIFIED in code: pixel-anchored lattices that re-arrange with zoom and make preview != export: paper.ts screenT rag `vnoise(pmm / max(0.03, pixMm))`, photocopyT `gp = max(0.045, pixMm)`, burned `nPx = vnoise4(pmm / max(0.08, pixMm) + 9.0)`, tornFibres `fw = max(0.035, pixMm)` with `vnoise4(c / fw * 0.75 + 17.0)`.

### 1.3 Piece bitmaps (third cause)
BuiltPiece albedo, fields (R = signed distance in build px, G flap, B crease/slit, A lift), glue map and cov are built at 1 texel per canvas px (buildScaleFor, 1/8-octave buckets, MAX_IMAGE_BUILD_DIM 3200), never from the viewport zoom. Straight cut edges stay exact under bilinear (an SDF is linear), but corners and tips round off by about 0.5 texel = 0.04 mm (8 device px at zoom 8 dpr 2); photo albedo and baked white margin rims are soft; glue maps are 0.25-0.45 mm cells; tapeProfile has PROFILE_N = 512 samples (about 39 um each on 19 mm tape); torn fibre/thread ends are one fibre per sample. Rebuilding whole pieces at zoom density is infeasible (star at 8x: 15.4 Mtexels, 351 MB; full-card piece at D=8: 4.8 GB), and a re-cut at another resolution moves the outline 0.3-2 mm. So zoom must never enter buildKey and never trigger cutPiece; detail comes from windowed tiles (lane W4) that read the retained rings.

### 1.4 Desk (verified in surface.ts, finish.ts, Viewport.tsx)
- The cutting mat (SURFACES kind 2) is an infinite plane: base colour times fbmLod(pmm/18, 3 octaves), 10 mm lines 0.22 mm half-width, 50 mm lines 0.45, one 100 mm diagonal set, three scar sets. No edge, no thickness, no numbers, no table. The AA floor `aa = max(pixMm, 0.05)` is 50 um: line edges are about 4.7 device px soft at zoom 8 and 19 px at zoom 32. No micro texture at all (E_fine 0.00-0.17 off the lines). Below zoom 0.25 it crawls (half-pixel alias index 0.43 at 0.03, 0.31 at 0.06, 0.30 at 0.1, 0.155 at 0.25, 0.065 at 0.5-1) with a diagonal moire hatch at 0.03 (grid period 3.5 px).
- Wood (kind 1) uses plank = floor(pmm.y / pw): a plank seam sits at pmm.y = 0, exactly the card's top edge in every project. Pores use the 256 lattice; no pore/ring detail beyond 35 um.
- PRESENT_FS lights the desk with a fixed fake light vec3(-0.4,-0.5,1), u_deskDim 0.82, a screen vignette of 25 %, and a fixed card shadow (2.2 mm offset, 4 mm penumbra, 0.45 strength). It is evaluated per device pixel, so it is already resolution independent.
- VIEWPORT_DESK (Viewport.tsx): kraft cutting-mat, construction cutting-mat, newsprint none, holiday linen, midnight felt, corkboard kraft-desk. Chrome tiles (themes.ts textures.desk): kraft wood, construction cutting-mat (38 px cells = 10 mm at fit zoom, so the grid lines up with the WebGL grid), newsprint toner, holiday linen, midnight felt, corkboard cork. Same family on both sides in construction, holiday and midnight. The chrome tile is soft at dpr 2 (bitmap upscaled).
- With Table on (finish.showSurface) the 9 % TABLE_MARGIN (about 11.4 mm on 5x7) is lit by TABLE_FS with the rig and blended into the dimmer fixed-light present desk over 8 mm: a pale halo that stays visible at zoom 0.10.

### 1.5 What is fine today (do not touch)
Export tiles seam-free (step at tile boundaries within 3 % of neighbours); paper tile repetition not detectable; average colour stable (paper mean RGB within 0.5 levels across 21 zooms); no aliasing on the card when zooming out (alias index 0.005-0.06); present-only frames cost 0.5-0.9 ms median; at 1:1 viewport == export. The region render is proven seam-free (below).

### 1.6 Proven machinery
Prototype (render-path analyst, real GPU, no repo edits): a region of the card rendered with drawScene + runCapture at S=2 (aligned origin, 128 px apron) vs renderToPixels crop: mean 0.003, max 1 LSB, 0 px over 2 LSB; region vs region with other size and origin: max 1 LSB; origin offset 32 (not a multiple of 64): max 1 LSB with default capture. Apron need at S=8: default capture 0 px; DOF 0.5 front focus 64 px (max 2 LSB at 0); glow 1 and lens 1 fine at 0. The export apron (apronFor(SCENE_REACH_MM 3.5 + reach)) is 256 px at S=2, 704 at S=8, about 1400 at S=16: far too conservative for a viewport.

### 2. Target behaviour per zoom range and surface

Zoom ranges at dpr 1 (footprint pixMm = 0.0847/zoom mm; at dpr 2 divide by 2): zoomed out 0.03-0.15 (pixMm 2.8-0.56 mm), fit 0.2-0.5 (default 0.334: 0.25 mm), 1x 0.7-1.5 (0.085 mm), 2x-4x (42-21 um), 8x and above (10.6 um, 5.3 at dpr 2, 2.6 at zoom 32 dpr 2). Rule everywhere: detail is a function of mm and of the pixel footprint; below Nyquist it fades to its MEAN (never to zero or one); above it, it keeps its physical size.

| Surface | Zoomed out 0.03-0.15 | Fit 0.2-0.5 | 1x 0.7-1.5 | 2x-4x | 8x and above |
|---|---|---|---|---|---|
| Paper (uncoated: printer, cardstock, newsprint) | flat mean colour, mips, no shimmer | today's look, byte-identical | today's look (baked), detail pass off until zoom 1.06 | tooth and fibre detail fade in (w from 0 at zoom 1.06 to 1 at 2.1), baked fibres hand over to analytic; same fibres sharpen, nothing re-arranges | macro photo look: translucent ribbon fibres 12-40 um, pores 6-40 um, tooth speckle, down to about 6 um; amplitude constant per mm; E_fine per CSS px stays within 0.6-1.7 x its zoom-1 value |
| Fibrous (construction, kraft, cardboard, felt, tissue) | flat mean | as today | as today (kraft/cardboard start to soften near 1.5) | fibre layers A and B, flecks 0.1-1 mm (kraft/cardboard), fuzz layer (felt) | same, finer: individual fibres with curl, bundles, flecks |
| Coated (glossy, magazine, matte) | flat mean | as today | as today | orange-peel octaves 0.5-3 mm, pinholes r 3-10 um fade in; baked peel keeps feeding roughness (peelVis, lostSlope) | micro-cracks 5-15 um, pinholes, no fibres; sheen unchanged |
| Print: halftone, inkjet, riso, photocopy, photos | dots average to mean tone (htScreen fade), no moire | as today | as today | dot geometry analytic and crisp (frozen ragged-edge lattice); photo bitmap magnified honestly (source-limited, bilinear) | dots 0.15-0.4 mm are large crisp discs; paper fibres modulate the ink; photo shows its source pixels softly (not a texture defect) |
| Cut edges and fibre rims | edge 1 device px, no fringe | as today | as today | edge width stays about 1.5-2 device px (view frame at S, AA by pixMm); fringe hairs fade in | straight edges exact, fringe hairs 12-30 um wide and 20-300 um long (torn up to tearFiberMm), bright translucent rim, corners crisp after W4 (before W4 corners round at 0.04 mm) |
| Tape (film, crepe, cloth, ends) | flat mean | as today | as today | edges sharp (view frame); ends smooth after W5 | crepe ridges 0.42 mm, scrim yarn pitch 0.62/0.95 mm, fibre ends 15-30 um; no stair-steps |
| Glue | mean sheen | as today | as today | edges reconstructed from the bilinear field (W5), wobble below 0.25 mm | wet-film edge detail, bubbles, droplets hashed in mm |
| Lettering | as card | as today | as today | edge crisp (view frame), paper under the print shows | letter corners crisp after W4; felt-tip fibre network of the fill from the paper layer |
| Mat | whole mat visible at zoom <= 0.15 (A3 mat 159 px wide at 0.03); grid levels fade by pitch: lines when pitch > 6 px, numerals when digit > 3 px; mean colour constant, no moire | mat plus table where the viewport shows them (edge usually off screen for 5x7) | grid, numbers, rim visible | rim bevel and cast shadow readable; rubber grain appears | pebble grain 15-60 um, scars 20-60 um wide, printed line edges 10-20 um ragged, one device px wide AA |
| Table | planks, seams fade to mean, no hash shimmer | planks and grain | grain, pores appear | pores 50-300 um, rings, sheen | pore dashes, ring structure, lacquer sheen, plank V-groove |
| Capture effects (Render view on) | smooth effects only | as today | as today | sensor noise per output px (finer than content), film grain evaluated analytically when lod < 0 | grain clumps at physical size (soft blobs of several px are correct for 35 mm), toner crisp |
| Environment, shadows, AO | angular or mm based, no change | no change | no change | no change (mm-based; limited by piece coverage resolution) | contact line limited by 1 canvas px coverage texture (W4 lifts it) |

Limits: out to 0.03; in to 8 at first release, 16 after W4, ceiling 32. Raise MAX_ZOOM only when the lanes named in W8 are done. Native raster looks (digicam compact, VHS, CRT, retro, early 3D) stay magnified photos by design (RND-128): the region path only runs their `smooth` step.

### 3. Architecture

### 3.1 The three layers and who draws what
1. WORLD pass (new program `render-desk`, fullscreen, drawn first into the screen): table, mat, shadows, light from the rig. Analytic per device pixel, never baked. Early-out where the card covers the pixel by more than 2 device px.
2. CARD composite (the reduced PRESENT_FS): card coverage `a` (analytic rect AA at snapped pan) and the frame texture; premultiplied blend over the world pass. S <= 1: textureGrad (mips) exactly as today. S > 1: texelFetch NEAREST at integer device offset.
3. DETAIL pass (`render-detail`, inside drawScene): after each piece (and the background card) draws, only when pixMm < 0.080 mm.

### 3.2 View-region render ("ViewFrame"), rules
Switch: S = zoom*dpr. S <= 1: whole-frame path untouched (mips, 1/4-octave scale, 2-frame LRU, goldens). S > 1: view path. At S = 1 the two are the same render (tileX = tileY = 0 at scale 1), so there is no pop at the switch.

Pure function (unit-testable, new in render/viewRegion.ts):
```
regionFor(frameRect, pan, zoom, dpr, viewportDev, marginDev, align=64) -> Region
  S = zoom * dpr                                  // exact, not quantised
  devOrigin = round(panDev + S * frameRect.xy)    // integer device px of the frame origin: the SNAPPED pan
  vis0 = -devOrigin                               // visible rect in frame px (target px at scale S)
  tileX = floor((vis0.x - marginDev) / align) * align ; same for y   (can be negative: clamp to 0)
  w = ceil((viewportDev.w + 2*marginDev + (vis0.x - marginDev - tileX)) / align) * align ; same for h
  Region { cx0: frameRect.x0 + tileX / S, cy0: ..., cx1: cx0 + w / S, cy1: ..., w, h, scale: S,
           tileX, tileY, fullW: frameW * S, fullH: frameH * S }   // fullW/H are floats here
```
- The snapped pan (devOrigin integer) is used by the world pass, the card edge and the texture alike; content moves at most 0.5 device px from the true pan (0.25-0.5 CSS px; selection overlays use the true pan: invisible). ViewState.pan itself is not changed. Because the target grid is then aligned with the device grid, the picture is shown 1:1 with NEAREST and noise stays stuck to the canvas while panning.
- Frame position g = u_tileOrigin + gl_FragCoord is in target px of the full virtual frame; float32 is exact to 16.7 M, so S up to 32 on a 1770 px frame (56 k px) is fine.
- fullW/fullH as floats: used only as float uniforms (u_fullSize, u_imgRect, glow map, native smooth). Fallback if a code path assumes integers: use round() for the frame-fraction effects only (error <= 3e-4 of the frame width on smooth vignette/leaks: invisible) but keep Region.scale = S exactly for geometry. Unit test: a region at S=2/4/8/16 equals the export crop (export keeps integer fullW and scale = fullW/frameW; test S values where frameW*S is an integer).
- Margin (pan cache and capture reach): marginDev = clamp(reachPx, 128, 256), reachPx from a per-scene reach (0 when no transmitting piece and DOF 0, else FROST_MAX_MM*pxPerMm*S capped). Pan inside the margin is present-only. Recentre when the visible rect leaves the inner half of the margin (hysteresis).
- Keys: sceneKey gains [tileX, tileY, w, h, S.toFixed(6)]; capKey gains tileX, tileY, S and the glow prepass id; native capKey gains the same. A pan inside the cached region is then a cache hit.
- Frame lifecycle: one persistent viewFrame outside the 2-frame LRU, size bucketed to 256 px (grow at once, shrink after 5 s idle). Never allocate or free per frame (alloc 1.6-2.5 ms, dispose of a 4096^2 frame 30 ms). Dispose the whole-frame LRU entries 3 s after view mode starts (frees 91-148 MB).
- Pixel budget: VIEW_PX_BUDGET = 4.5 Mpx (126 MB at 28 B/px + about 12 MB lin). Over budget: S_eff = S*sqrt(budget/(w*h)) and magnify bilinearly (soft but bounded: 1.2x at 2880x1800 dpr 2; today it is 16x). If the owner's monitor needs more, build the tile cache (lane W9): 1024^2 cores through one transient 1.5 Mpx scene frame (about 42 MB, reuse tileGrid) into a persistent RGBA8 cache (96 MB budget).
- Glow: in view mode use the export-style global glow prepass (glowPrepass, GLOBAL_GLOW_LONG_PX 1024), computed once per scene+capture key, independent of S and pan (9-15 ms once, small). Never the 'own' pyramid of a region. Region origins stay multiples of alignFor(COARSEST_LEVEL) = 64.
- Interaction policy (replaces the fixed 0.5 cap above S = 1): interactingScale = max(1, 0.5*S), applied ONLY when the last frame took more than 12 ms (EMA of frame interval; GPU timer query where available). On a RTX 3080 a full-resolution region render is 5-8 ms, so most drags stay sharp and nothing pops on release. Whole-frame path (S <= 1) keeps its 0.5 cap.
- Zoom glide (wheel does not set interacting): while the zoom is changing render at S_q = 2^(ceil(log2(S)*8)/8) (1/8 octave, at least S) and present the stale region bilinearly, magnification at most 1.09x; on settle (SETTLE_MS = 150) re-render exact S. Budget: no frame above 16 ms p95.
- Apron: replace the constant SCENE_REACH_MM in view mode by a per-scene value; export keeps its conservative apron. Translucent papers: frost reach 3.5 mm = 330 px at S=8, 660 at S=16 exceeds the margin: accepted limitation (a strip of at most reach-margin px at the screen edge with clamped frost samples); fix later by blurring from a half-resolution u_below.
- Export: refactor the tile body of renderToPixels into renderRegion(input, reg, frame, glow) shared with the view path; the refactor must be byte-identical (gate G1). Exports above scale 1 intentionally gain detail (render-detail) and frozen lattices.
- Consumers of RenderResult.rect (Engine.lastResult is only passed to present): RenderResult gains mode ('whole' | 'view'), devOrigin, exact flag.
- TABLE_FS (photographed table inside the frame) is evaluated per render pixel with pixMm = 1/(u_scale*u_pxPerMm), so it becomes crisp for free once the frame is rendered at S; its seam/halo and plank-seam fixes are lane W7.

### 3.3 The detail pass (render-detail)
Program: PIECE_VS (precedent: render-height uses PIECE_VS) + DETAIL_FS. Registered in RENDER_PROGRAMS as an 'idle' program (compiled after the first present, like the capture idle programs; until it is ready the frame is drawn without detail and re-rendered when ready). Draw order per piece: glue underlay, shadow, paper (render-piece), DETAIL, glue overlay/tape. The background card is the same render-piece program with u_card = 1 (analytic outline): it gets a DETAIL draw too with coverage from the card rect.

Gating (CPU, uniform per draw): pixMm = 1/(u_scale*u_pxPerMm); wFoot = 1 - smoothstep(0.040, 0.080, pixMm). pixMm >= 0.080 -> the draw is SKIPPED (not multiplied by zero). Every scale <= 1 render has pixMm >= 0.0847 (and sx drift tolerance: 0.995 x), so default views and 300 dpi exports stay bit-identical and cost nothing. Detail starts at zoom 1.06, is full at 2.1 (dpr 1). Exports at 2x and above gain detail by design.

Blend: blendFuncSeparate(ONE, SRC_ALPHA, ZERO, ONE) on acc attachment 0 only (drawBuffers [COLOR_ATTACHMENT0, NONE], always the same layout: ANGLE recompiles a program when its draw-buffer layout changes; warm it with a dummy draw in the real layout). RGBA16F targets do not clamp blend factors, so one draw can write: inside the piece rgb = 0, a = m (multiplier, may exceed 1); outside the cut edge within 0.3 mm rgb = hairColour * h, a = 1 - h (premultiplied loose fibres over whatever is below). Output is a sRGB-encoded premultiplied buffer: apply the multiplier as m_enc = pow(m_lin, 1/2.2).

Modulation (inside): m_lin = 1 + A_alb * (fibLight - fibDark) * kFib + dot(grad h, u_slopeLight) * K_h, where grad h is the analytic gradient of the tooth octaves plus fibre crowns, converted from grain space back to piece mm (grainToPmm). The first-order lighting identity: Lambert n.L ~ L.z - g.L.xy, so for any set of lights the relative shading change is g . (-sum_i I_i L_i.xy) / (sum_i I_i L_i.z + ambient). Therefore u_slopeLight = -sum_i(I_i * L_i.xy) / (sum_i(I_i * L_i.z) + A), computed on the CPU from the rig (LightInfo for classic projects; the dominant lights for rig projects; WORK_LIGHTING for Render view off). Ambient and sky light flatten the relief by the denominator. Specular and translucency are ignored (documented limitation: paper is diffuse; roughness widening for sub-pixel slope is already done by peelVis and lostSlope in render-piece).

Weights: per octave vis_k = 1 - smoothstep(0.25, 0.5, pixMm/lambda_k) (the fbmLod rule). Fibres: kFib = wFoot * smoothstep(0.8, 2.0, texelMm/pixMm), texelMm = u_fibScale*48/1024 mm (so the analytic fibres take over exactly as the baked tile runs out: kraft from zoom 1.6, construction 2.2, cardstock 3.2, glossy 5.6; 0 for every default view). Optional calibration step (only if compile allows): attenuate the baked fibre channels in render-piece by (1 - 0.6*kMag) through a UNIFORM replacing an existing constant (ALU-neutral); otherwise accept soft-under-sharp.

Programs state: render-detail compile measured standalone: fibre loop 3x3x1 = 85-90 ms, 3x3x2 = 98-113, bandFbm6 = 44-47, both 120-162 (cold, ANGLE D3D11, headless; these are cold figures about 3x the warm app compile, use ratios). The ARCHITECTURE 7.4 rule for new small programs is 60 ms. The detail program is idle-warm and off the critical path, so the design requests a ledger exception: render-detail <= 150 ms cold, split into two programs only if it misses. Fallback cut order if it overruns: K=1 3x3 -> 2x2 cells with length cap 1.6 C; drop per-fibre curl; drop the fine fuzz layer; drop pores.

### 3.4 Infinite-zoom core library (new shaders/noiseH.ts, used by render-detail, render-desk and later lanes)
Rules for every NEW function: (1) a function of absolute mm and of pixMm only; lattices are never divided by pixMm. (2) Integer hash (uhash2 / hash12 / hash22 / hash42, period 2^32), never fract(sin()), never the u_noise 256 lattice. (3) Octave k has an absolute wavelength lam0 * 2^-k and amplitude lam^H; it fades by vis_k; faded octaves return their MEAN (value noise is centred: value - 0.5). (4) Thin features get an effective width max(W, 0.8*pixMm) and coverage x W/wE (area preserving). (5) Periodic features fade to mean when the period < 3 px. (6) Analytic gradients (no finite-difference taps). (7) Constant-bound loops only (glkit rule), each heavy helper has ONE call site, one colour output per program.

GLSL cores (the lanes copy these; names are final):
```glsl
float vis(float lam, float pix) { return 1.0 - smoothstep(0.25, 0.5, pix / lam); }

vec3 vnH(vec2 p) {                      // quintic value noise: x = value 0..1, yz = d/dp
  vec2 i = floor(p), f = p - i;
  vec2 u = f*f*f*(f*(f*6.0-15.0)+10.0), du = 30.0*f*f*(f*(f-2.0)+1.0);
  float a = hash12(i), b = hash12(i+vec2(1,0)), c = hash12(i+vec2(0,1)), d = hash12(i+vec2(1,1));
  float k1 = b-a, k2 = c-a, k4 = a-b-c+d;
  return vec3(a + k1*u.x + k2*u.y + k4*u.x*u.y, du * (vec2(k1,k2) + k4*u.yx));
}
// 4 absolute octaves lam0*0.5^k, amplitude ratio gain = 2^-Hurst (0.64 for H = 0.65). Call twice for 8.
vec3 bandFbm4(vec2 p, float lam0, float pixMm, float gain, float seed) {
  const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
  vec3 s = vec3(0.0); float amp = 1.0, lam = lam0; mat2 M = mat2(1.0);
  for (int k = 0; k < 4; k++) {
    float v = vis(lam, pixMm);
    if (v > 0.0) {                      // pixMm is uniform per draw: coherent branch
      vec3 n = vnH(M * p / lam + seed + float(k) * 17.3);
      s += amp * v * vec3(n.x - 0.5, (transpose(M) * n.yz) / lam);
    }
    M = R * M; lam *= 0.5; amp *= gain;
  }
  return s;                              // x = height, yz = gradient (mm/mm)
}
// capsule fibres, 3x3 cells, 1 slot per cell. q = grain space mm. x = coverage, yz = height gradient.
vec3 fibres(vec2 q, float C, float Lm, float W, float sig, float pixMm, float seed) {
  vec2 cid = floor(q / C);
  float wE = max(W, 0.8 * pixMm), amp = W / wE;
  float cov = 0.0; vec2 g = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = cid + vec2(float(i), float(j));
    vec4 h = hash42(c * 2.0 + vec2(0.0, seed)), h2 = hash42(c * 2.0 + vec2(0.5, seed + 31.0));
    float ang = (h.z + h2.x - 1.0) * 2.0 * sig;                       // triangular spread about the grain
    float len = min(Lm * exp(1.5 * (h2.y + h2.z + h.w - 1.5)), 1.9 * C);   // length cap < 2 C so 3x3 is exact
    vec2 u = vec2(cos(ang), sin(ang)), n = vec2(-u.y, u.x), d = q - (c + h.xy) * C;
    float t = clamp(dot(d, u), -0.5 * len, 0.5 * len), tn = 2.0 * t / len;
    vec2 r = d - u * t - n * (h2.w - 0.5) * 0.2 * len * (1.0 - tn * tn);   // curl
    float dist = length(r), s = clamp((dist - 0.4 * wE) / (0.9 * wE), 0.0, 1.0);
    float v = (1.0 - s*s*(3.0 - 2.0*s)) * amp * (1.0 - smoothstep(0.75, 1.0, abs(tn)));
    cov = max(cov, v);
    g += -(6.0*s*(1.0-s) / (0.9*wE)) * (r / max(dist, 1e-5)) * amp;
  }
  return vec3(cov, g);   // fade both to the layer mean (FIBL_MEAN 0.058, FIBD_MEAN 0.015) when C < 3 px
}
float specks(vec2 q, float C, float dens, float rMm, float pixMm, float seed);   // single own-cell hash, area-preserving, fade to mean density
float lineCov(float x, float period, float w, float pixMm) {         // printed line, box-filtered, fades to mean w/period
  float d = abs(fract(x/period + 0.5) - 0.5) * period, we = max(w, pixMm);
  float cov = clamp((0.5*we - d)/pixMm + 0.5, 0.0, 1.0) * (w/we);
  return mix(cov, w/period, smoothstep(0.2, 0.4, pixMm/period));
}
float sdRBox(vec2 p, vec2 hb, float r) { vec2 q = abs(p) - hb + r; return length(max(q,0.0)) + min(max(q.x,q.y),0.0) - r; }
// sdDigit(p, n, halfSize, strokeW): seven-segment capsules, coverage = clamp(0.5 - d/pixMm, 0, 1), one call site, only inside the ruler strip
```
Coverage rule for all cores: coverage = clamp(0.5 - d/pixMm); fade to the physical mean when the feature is under about 1.5 px.

Float32: pmm is piece-local (v_tex*mmPerTex) with u_seedOff (up to 400 mm) added only into hash seeds, not into the lattice coordinate; mat and table coordinates are mat-local. Visible octaves have lambda >= 2 px, so p/lambda <= 1.3e5 at lambda 5.5 um over 700 mm: ulp 0.0156 cell = 0.03 px. Exact enough to zoom 32 (error 0.007 px for a 300 mm point at 2.6 um/px). Beyond 64 a per-octave integer+fraction origin would be needed: NOT planned.

### 3.5 The freeze rule for pixel-anchored lattices (render-piece, constant replacement only)
Define in paper.ts and piece.ts: `float pixF = max(pixMm, 0.995 / u_pxPerMm);` (the 0.995 absorbs the sx rounding drift of whole-frame renders, so scale <= 1 stays bit-identical) and replace: tornFibres `fw = max(0.035, pixMm)` -> `fw = max(0.035, pixF)`; screenT rag `max(0.03, pixMm)` -> `max(0.03, pixF)`; riso skip likewise; photocopyT `gp = max(0.045, pixMm)` -> `max(0.045, pixF)`; burned `nPx` `max(0.08, pixMm)` -> `max(0.08, pixF)`. The expression count is unchanged, so render-piece stays within 1.20x (measure cold before and after, NFR-093). At scale <= 1 every one of these equals today's value; above 1 they stop shrinking, the pattern equals the 300 dpi export, and the finer physical detail comes from the detail pass instead. Known remaining periodicity: those vnoise4 lattices repeat every 256 cells (about 29 mm along a torn edge at fw 0.113): acceptable, documented; the new hair layer is hash-based and not periodic.

### 3.6 Per texture class: algorithm, physical parameters, fade, where
Calibration rule (project memory): calibrate on REAL photos only: references printer-paper__plain-paper-fibers-microscope__flickr.jpg (real: dense overlapping translucent ribbons 10-40 um wide, pores 5-50 um) and construction-paper__macro-cut-edge-loose-fibers__commons.jpg (real: felt-like surface, loose fibres 20-60 um at a cut edge). Numbers below are starting values; amplitude knobs are uniforms.

| Class | Algorithm | Physical parameters (mm) | Footprint fade | Where |
|---|---|---|---|---|
| Paper tooth and relief, all papers | baked tile (coarse) + bandFbm4 x2 in grain space (aspect 1:3 along the machine direction for machine-grain papers), 8 octaves lam0 0.7 mm down to 5.5 um, gain 2^-0.65 | height amplitude at 0.7 mm = 0.4 * PAPER_SURFACES bump[0] * f (cardstock about 11 um), tooth crown spacing 60-200 um | vis_k per octave | render-detail |
| Formation continued | two analytic octaves below formMm/8: 0.25 and 0.12 mm (part of the tooth call) | albedo +-1.5 % | vis_k | render-detail |
| Paper fibres, uncoated | two capsule layers: A coarse-sparse C 0.60 mm, Lm 0.40 mm, cap 1.1 mm, W 18-40 um; B fine-dense C 0.15 mm, Lm 0.08 mm, cap 0.28 mm, W 8-14 um (height only); 63 % light / 22 % dark / 85 % fill like the bake; angle spread sigma 0.51 rad machine-grain (printer, newsprint, kraft), 0.95 hand/cotton (watercolour, parchment), uniform for felt/construction | width = hash in [12, 40] um scaled with f; curl 0.2 | wE = max(W, 0.8 pixMm), x W/wE; fade to FIBL_MEAN/FIBD_MEAN below 3 px cell | render-detail |
| Felt, construction | same field: Lm 0.2-0.35 mm, W 20-40 um, curl 0.35, density x3, plus a fuzz layer (short fibres at half contrast); bandFbm4 mottle | C = f | as above | render-detail |
| Kraft, cardboard | long fibres Lm 0.8-1.2 mm (cap 1.1 C) + flecks specks r 20-150 um, 2-6 per mm^2 | flecks hashed per C = 0.5 mm | specks fade to mean density | render-detail |
| Coated (glossy, magazine, matte) | orange-peel bandFbm4 lam 0.5-3 mm amp 0.5 um + Voronoi-edge micro-cracks cell 0.4 mm width 5-15 um scaled by the existing peel + pinholes r 3-10 um; NO fibre layer | | vis_k | render-detail |
| Wear and scratches | analytic hashed segments, 2-16 mm long, 20-60 um wide (replace the 78 um bake at S above 1.1) | same density and amplitude as the bake | lineCov-style area preserving | render-detail (wave 2) |
| Crumple micro-layer | Voronoi ridge cell 1.8 mm line 15-40 um + micro crinkle bandFbm4 lam 0.05-0.3 mm amp 2-6 um | handover on cell size: baked cell > 40 px | below a pixel feeds lostSlope | render-detail (wave 2) |
| Halftone and print | htScreen dot geometry stays analytic (cell = 25.4/lpi; spot = 0.5 + 0.25*(cos+cos)); ragged-edge lattice frozen (3.5); fade to mean tone when cell < 2-3.5 px (existing); ink wicks into valleys via the detail pass modulating the ink | 65 lpi = 0.39 mm, 85 lpi = 0.30, 133-175 lpi = 0.19-0.145 | existing smoothstep(0.28, 0.5, pixMm/cell) | render-piece (unchanged) + render-detail |
| Cut edge, fringe | SDF edge from fields (exact for straight edges) + analytic jitter (frozen lattice) + hairs: per 0.2 mm of edge tangent, 60 % of cells shed one hair, width 12-25 um, length median 0.09 mm (scissors, knife), tearFiberMm/2.3 (torn, deckle), cap 0.3 mm, direction near the tangent normal, curved path; translucent bright rim 15 um | hairs hashed on tangent coordinate and seed | wE rule; sub-pixel hairs average to the existing `sub`/haze terms | render-detail |
| Tape | analytic SDF coverage (already); crepe ridge height sin(2 pi x/0.42 + 0.6 bandFbm) amp 8-15 um; duct scrim plain weave yarn pitch 0.62/0.95 mm, over/under parity, ply twist, flyaway fibres; washi kozo fibres Lm 1.5 mm W 15 um; end profile: coarse 512-sample wiggle kept, fine octaves (lam < 0.5 mm) in GLSL hash noise with the same seed; PROFILE_N 4096 with fibres per fixed 0.034 mm cell | | crepeVis, wv fades kept; weave fades to mean at 3 px pitch | glue shaders (W5) |
| Glue | bilinear field reconstruction with thresholded edge (the hot-glue technique) + bandFbm4 edge wobble below 0.25 mm; droplets, glitter, foam hashed in mm already | cells 0.16-0.26 mm | existing fades | glue shaders (W5) |
| Lettering | glyph piece outlines: SDF tiles from retained rings (W4), flatten tolerance 0.2/0.3 px -> 0.05 px; fill is paper + print | | | W4 |
| Mat | section 3.7 | | | render-desk |
| Table | section 3.7 | | | render-desk |
| Card edge and card shadow in present | analytic with pixCanvas AA; shadow replaced by the shared mm model (3.7) | | | present |
| Capture grain and noise | section 3.9 | | | capture shaders (W6) |

Honest limits: photo albedo (tree 900 px over 86 mm = 10.5 source px/mm: 18 device px per source px at zoom 8 dpr 2) cannot gain information; it is shown softly. The paper under and over the print carries the macro look.

### 3.7 Desk: a finite cutting mat on an infinite table (lane N2, N3, W1)
Pure spec (render/workSurface.ts, card-mm with origin at the card top-left, so the shader needs no new space):
```
workSurfaceFor(cardWmm, cardHmm, handed, themeSurface) -> { mat:{x,y,w,h,radius,thick,colour,family,seed}, table:{kind,colour,family}, clearZone, scrapLane, panLimit }
WORK_MAT_RUNGS = A4 300x220 (only if card long side <= 135 mm incl. lanes), A3 450x300 (floor and default), A2 600x450, A1 900x600, A0 1200x900, then +150 mm steps.
required inner room = card + clearZone max(8, 0.09*short + 1) mm (docs DOC-190..206) + 25 mm on the three non-scrap sides + scrapLane 0.6 * card width on the dominant-hand side (mirrored for left-handed)
smallest rung that fits wins; landscape first, portrait only when it fits one rung smaller; 5x7 (127x178 mm) -> A3 450x300 landscape.
card placement: vertically centred, horizontally offset toward the non-scrap side, top-left snapped to the 5 mm grid.
panLimit = mat rect inflated by max(100 mm, 0.5 * short mat side); clampPan keeps the viewport centre inside it.
surfaceAt(spec, pointMm) -> 'mat' | 'table' | 'off' ; matSdf(spec, p)   // used by scraps and offcuts later
```
Mat (analytic, render-desk): rounded box SDF radius 8 mm, thickness 3 mm. Reading the thickness top-down: a 0.6 mm lit bevel band on the rim (highlight from the key light), a 0.2 mm darker outer line, a two-tone side face (dark core under the green skin) of 1-3 mm depending on zoom (shows as a band at zoom 8), and a cast shadow on the table displaced by thickness/tan(elevation) (about 2 mm at the 55 degree work light). Print in mat-local mm anchored at the lower-left corner (numbers read 0 to 45 cm): 10 mm lines MAT_LINE_MM 0.30, 50 mm lines MAT_BOLD_MM 0.55 (today 0.44/0.90: slightly finer, tune by eye; gate uses the constant), 5 mm dashed half-lines, 1 mm ticks along the two ruler edges, all through lineCov (area-preserving, one device pixel of AA: aa = pixMm, never the 0.05 mm floor), levels fade in when their pitch exceeds 6 px. Ruler numerals in a 12 mm band along the top and left edges, a number every 10 mm in cm, digit height 4 mm, stroke 0.4 mm, analytic seven-segment capsules, evaluated only inside the strip and only when the digit is taller than 3 px. Angle lines: 30, 45 and 60 degree rays plus a quarter-circle protractor arc from the mat origin (the old 100 mm diagonals go). Surface: satin self-healing rubber colour per theme (classic green (0.17,0.33,0.28) for kraft and construction), pebble grain bandFbm4 lam 0.5 mm down to 30 um at +-3 % luminance and 1-3 um height, hairline healed scars 20-60 um wide, 3-40 mm long (about 1 per 30 cm^2, grid-parallel bias, constant seed), ink line edges ragged by 10-20 um with a footprint fade. Gloss: Blinn-Phong with the rig key direction, F0 0.04, rough 0.35-0.5, a finite-distance key (about 900 mm above the table) so the highlight moves with panning.

Table (render-desk, infinite): `kind` in {wood, laminate, bench}; coordinates relative to the mat origin plus a constant seeded offset (so no plank seam lies on the card or mat edge). Wood: planks 120 mm wide, 1.0-2.4 m long (hash per plank), ring spacing 1.5-4 mm warped by two bandFbm4 octaves, pores 50-300 um along the grain (aspect 1:12, hashed lattice, not u_noise), V-groove seams 0.2-0.5 mm, lacquer sheen, plank-level tone variation. Laminate: pale warm-grey melamine, micro speckle, one faint 1.2 m seam. Bench: painted workbench, matt, orange peel lam 0.5-3 mm, chips, a few pencil marks. All have a footprint fade: seams and pores fade to their mean when sub-pixel (kills the plank-seam aliasing at zoom 0.03).

Shadows and light: contact shadow of the mat on the table = exp(-max(d,0)/0.6)*0.5 + exp(-max(d,0)/9.0)*0.25 with d = sdRBox at p - lightDir.xy * thickness/tan(elev), plus an AO band 1 - smoothstep(0, 4 mm, sd) * 0.3 on the table beside the edge. The card shadow on the mat uses ONE shared mm model (new GLSL chunk shared with TABLE_FS in W7): tight contact 0.1-0.3 mm, soft 1-4 mm by lifted height and light size, AO 0.5-2 mm, direction from the rig; the old 2.2 mm / 6.5 mm constants go. Light: replace the fixed vec3(-0.4,-0.5,1) and u_deskDim by uniforms from computeLight(project) (dir, 50 % tint of colour, ambient); Render view off passes WORK_LIGHTING. The viewport screen vignette drops from 25 % to 12 %. The world pass gets a triangular +-0.5 LSB dither (deterministic, screen-space) against the concentric banding of the vignette; the card composite is NOT dithered (keeps the card pixels identical).

Pass structure and cost: render-desk draws fullscreen first; PRESENT_FS loses its SURFACES include and desk code and becomes the card composite with premultiplied blending (ONE, ONE_MINUS_SRC_ALPHA). Frame-edge AA coverage `a` is shared analytic code. Interior card pixels stay 0 LSB different; frame-edge AA pixels may differ by 1 LSB (two roundings). Estimated desk cost 1-3 ms at dpr 2 (present is 0.1-1.6 ms today). TABLE_FS keeps the old SURFACES until W7 moves it to the shared chunk.

Visibility note for the owner: at the fit zoom a 5x7 card shows only 69 mm of side margin and 11 mm top/bottom, while an A3 mat extends 61 mm above and below the card. The mat edge therefore first appears after one or two zoom-out notches (side edges near zoom 0.2-0.3, whole mat near 0.15). See open question Q3.

### 3.8 Side bars (lane N5)
Rule: tag every chrome texture and every work-surface material with a family (wood, mat, cloth, cork, toner, laminate, paint, sugar-paper, cardboard). A unit test over the six themes fails when family(theme.textures.desk) is in {mat.family, table.family} or equals the paper family used for panels. Pairing (default, open to the owner):

| Theme | Chrome tile | Mat | Table |
|---|---|---|---|
| kraft | walnut planks (keep) | classic green | laminate (NOT wood) |
| construction | NEW: flecked blue-grey sugar paper (replaces the cutting-mat tile; theme description edited) | green | oak planks |
| newsprint | toner speckle (keep) | dark grey | grey laminate |
| holiday | dark green linen (keep) | burgundy | oak planks |
| midnight | navy felt (keep) | black | dark painted bench |
| corkboard | cork (keep) | sage grey-green | walnut planks |

A new UiTheme.workSurface = { mat, table } replaces VIEWPORT_DESK / viewportDesk(); the old kinds (linen, felt, kraft-desk, none, cutting-mat) survive only as 'Lying on' choices for the photographed table. Also: generate chrome tiles at device density (tile pixels = CSS size x dpr; today the browser upscales a 256-512 px bitmap at dpr 2 and it is visibly softer than the WebGL surface), and add the UI-95 level cue: an inner edge shadow on .viewport so the work surface reads as a window onto a table. Bars are CSS at fixed 1x zoom: the infinite-zoom rule does not apply to them; the chrome textures do not need to be procedural-analytic.

### 3.9 Capture effects (lane W6, after capture-B)
Classes: S (subject, mm): marks (dust, hair, specks, streaks, foxing), table, paper; D (device, per output px): sensor noise, dither, scanner column streak, instant border speckle, unsharp; F (frame fraction, smooth): vignette, falloff, leaks, mottle, glow, halation, DOF CoC fraction, phone halo; N (native grid): digicam, VHS, CRT, retro.
- Invariant: the viewport at zoom Z and dpr d equals an export at k = Z*d (RND-128, NFR-119). Today only N satisfies it. With the view frame, D follows automatically IF the noise sd law stays sq = sqrt(min(1, max(0.05, scale))) (no change for any scale <= 1). Zoom 8 is then quiet by design (honest close-up of a higher-resolution photo); film/instant grain is exempt (physical).
- Film grain, phone grain and toner: while lod >= 0 keep the baked 1024^2 grain (identical default); when grainScaleFor gives lod < 0 (35 mm above scale 2.2, 120 above 1.4, 110 above 0.96, phone already at scale 1: hmm, phone only at S > 1 by this rule) evaluate the blob field analytically (hash cells, no mod, same zero mean and sd; unit test at the switch lod). Up to about 54 hashes per pixel, only above zoom 2.2.
- Photocopy: threshold evaluated at output px with the mm toner cell (COPY.cellMm 0.12); keep the wEff variance preservation.
- Stamp (date, VHS OSD): analytic seven-segment SDF instead of the 512x64 atlas at GLYPH_H 36.
- Glow/halation: global prepass whenever S > 1.3; gather lod cap 5 breaks for DOF radius > 128 target px (S >= 3): raise gatherLevel (only DOF > 0 matters).
- Native looks: view mode runs only NativeCapture.smooth per region; sharpness stays the native grid by design. The desk stays clean (not processed by the capture chain): an owner decision (Q8), because exports never contain the desk.
- Zoom-out path unchanged. Optional later: mip generation in linear light (+1 ms, changes the default look slightly: NOT in this program).

### 3.10 Piece bitmaps: detail tiles (lane W4, later wave)
Principle: base build unchanged (1 texel per canvas px, buildKey unchanged, zoom never enters it, never re-cut). Add view-driven detail tiles for the visible part of each piece at density D = 2^ceil(log2(S/2)) clamped [1, Dmax], 1/4-octave hysteresis, so one tile texel is at most 2 device px.
- Stage 1 (fields.R from the retained rings): worker message 'tile' (rings packed Float64, rect origin, D, window, clamp) calls signedDistance(scaled rings, w, h, ox, oy, clamp), returns half floats. Measured: window 720x450 9-17 ms, 1440x900 36-63, 2000x1250 70-144, nearly independent of D, clamp and vertex count. Tile = viewport + 25 % slack snapped to 64 texels, RGBA16F 8 B/texel, cap about 160 MB LRU in a DetailCache (gc by version). A small compose program writes R = tile distance/D in base-texel units, G/B/A from the base fields; render-piece changes only by `v_tex*u_fxs + u_fxo` in the fields lookup (identity for the base path), pmm and u_seedOff stay computed from the BASE v_tex (no paper swim, no pop). If the tile does not cover the visible piece, draw the base for the whole piece. The tile adds sceneKey detailGen.
- Stage 2: albedo window redraw from the source bitmap at D (Canvas2D high smoothing), mask alpha re-thresholded, margin rim rebuilt. Photos stay source-limited.
- Stage 3: flatten tolerance 0.2/0.3 px -> 0.05 px (flattenGlyph, traceMask, heartRing n 120 -> 240); retain slits/creases/flaps (cutPacked) for crisp crease lines.
- Before W4 the corner rounding (0.04 mm) is the known remaining softness; straight edges are already crisp with the view frame.
- Paper phase: anchor pmm to layer-local mm (rect origin) so rebuilds/bucket changes do not swim the fibres by up to 0.085 mm (per piece-builds; verify in piece.ts before changing, it moves the default look: do it only in W4 with a re-baselined identity set).

### 3.11 Determinism and parity
Every new function is a pure function of (absolute mm, seed, pixMm) with integer hashes: viewport region, export tiles and any dpr produce the same fibres (only the band-limiting differs with the footprint). ?ids=fixed stays deterministic (constant seeds for mat and table; no project-id seeding in the desk). Marks, IGN and grain are frame-keyed and tile-safe.

### 4. Budgets (RTX 3080, ANGLE D3D11, 1440x900 window, dpr 1 and 2)

| Item | Budget | Basis |
|---|---|---|
| Pan frame (present only, inside the margin) | median <= 1.5 ms, p95 <= 4 ms including the desk | measured 0.5-0.9 ms median today |
| Desk pass | <= 3 ms at dpr 2, <= 1 ms at dpr 1 | present is 0.2-1.6 ms today |
| View region render (recentre) | <= 10 ms at <= 4.5 Mpx | measured scene 3.7-5.5 + capture 1.0-1.8 ms |
| Zoom glide frames | p95 <= 16 ms; no frame > 50 ms after warm-up | 125-frame ladder today: median 12.4, p95 39.7, max 58 |
| Settled exact re-render after 150 ms | <= 14 ms | |
| render-detail | <= 1.0 ms at 1.3 Mpx, <= 2.5 ms at 4.5 Mpx | estimate 0.3-0.8 ms: MEASURE with timer queries |
| Global glow prepass | once per scene+capture edit, <= 15 ms | measured 9-15 ms |
| View frame memory | <= 4.5 Mpx x 28 B = 126 MB (+12 MB lin); no single allocation > 140 MB; steady state of all frame targets <= 150 MB; transient peak <= 250 MB for <= 3 s; at most 1 makeFrame during a 125-frame pan | whole frame today 91 MB, LRU 148 MB |
| Detail tile cache (W4) | <= 160 MB LRU, tile build <= 160 ms per 1.3 Mtexels in workers, main thread <= 3 ms per transfer | measured 36-63 ms |
| Piece builds | unchanged (full-card photo < 400 ms); no extra build at S <= 1 | |
| Compile (cold, ANGLE D3D11) | render-piece <= 1.20x reference and not above its value before the lane; render-desk <= 0.35 x render-table (first-frame), render-present + render-desk <= 1.05 x today's render-present; render-detail <= 150 ms (ledger exception, idle) | NFR-093; measure with tools script (the 1.20x cap is a developer-run ledger, not a vitest gate) |
| Zoom-out | no extra cost | |

### 5. What must stay pixel-identical

Zone: S = zoom*dpr <= 1 (every zoom <= 1 at dpr 1, <= 0.5 at dpr 2, including the default fit 0.334 and the 300 dpi export) and every export at scale <= 1.
Test (lane N6, baseline captured BEFORE any shader or Renderer edit lands): with ?ids=fixed on the demo card plus three probe projects (torn and burned edges, halftone/photocopy print, tape and glue), hash the RGBA8 `out` readback of Renderer.render at scales 0.25, 0.354, 0.5, 0.707, 1.0 and of renderToPixels at scale 1 and at the default capture, and the card-interior pixels of present() at zoom 0.334, 0.5, 1.0 (dpr 1). After every lane: equal bytes (0 LSB); frame-edge AA pixels of present may differ by 1 LSB after W1. Desk pixels are excluded (they change by design). Exports at scale > 1 change by design (detail, frozen lattices).

### 6. Risks (and the mitigation chosen)
- render-piece compile cap (about 1.19 of 1.20): the plan adds only constant replacements (3.5). Anything else goes into render-detail or render-desk.
- Non-integer fullW/fullH: floats with test and rounding fallback (3.2).
- Snapped pan: 0.5 device px mismatch with overlays; accepted.
- Memory at dpr 2 and 4K: pixel budget plus S_eff reduction; W9 tile cache if needed.
- Frost for translucent papers at high S: limited strip artefact; coarse u_below later.
- Detail looks too noisy or too flat: amplitude and kMag are uniforms; calibrate on REAL photos only; keep a per-paper table in detailParams.ts.
- Blend of RGBA16F with unclamped factors: verify on ANGLE and on a lower GPU (fallback: two draws, multiplicative then premultiplied).
- ANGLE recompiles on draw-buffer layout change: warm render-detail with its real layout.
- Fibre double counting at the kMag crossover: complement amplitudes and the optional baked-gain uniform; check E_fine continuity across the crossover (G3).
- Desk drawn outside the capture chain next to native looks: owner decision Q8.
- Pan clamp must never trap: zoomToFit, 'Show the whole desk' and scrap-aware fit stay inside panLimit.
- Table infinite at zoom 0.03 (3 m view): detail fades to mean; hash cost is constant.
- Several jobs edit the same files: sections 7 and lanes.

### 7. Ordering against the other jobs

Currently editing: handles job (Renderer.ts, Engine.ts, builder.ts), glue and tape job (app/src/glue), Simple-interface job and layer-group job (UI files). Next planned wave roles H2, capture-B, render-contact (Renderer.ts, Engine.ts, contracts.ts, capture code, shaders).

START NOW (new files only, no overlap): N1 noise core, N2 work-surface spec, N3 desk shader (standalone harness, no registration), N4 detail shader plus detailParams.ts (standalone harness), N5 side bars (UI theme files: themes.ts, textureGen.ts, theme.css, ThemeProvider.tsx, viewport.css; confirm with the Simple-interface and layer-group jobs that none has theme.css or themes.ts open; edits are small), N6 zoom harness and the identity baseline (first deliverable, day 1), N7 ledger/docs (append-only).

WAIT for the handles job to report done, then take the files in this order with ONE owner for Renderer.ts present(): W1 desk integration (present split, RENDER_PROGRAMS, contracts, setView, workingView, pan clamp), then W2 view frame, then W3 detail integration. Coordinate W2 with H2, capture-B and render-contact (they edit Engine.frame, Renderer.render/present, drawScene, contracts.ts): W2 needs a quiet Renderer.ts window of about a week; if render-contact must land first, W3's drawScene hook rebases onto it (a 10-line hook). W5 waits for the glue and tape job. W6 waits for capture-B. W4 waits for the handles job (builder.ts), D5 cutScale and W2. W7 waits for W1. W8 (MAX_ZOOM 16) waits for W2, W3, W4. W9 only if the owner's display needs it.

Opus only where hardest: W2 (cache keys, seam proof, memory) and the N4 look calibration review; everything else Sonnet.

### 8. Not included
Gabor / sparse-convolution noise per pixel; wavelet noise; hex tiling for paper (the two-tap bake plus non-periodic detail suffices; maybe for desk later); virtual textures / bigger bakes (2048^2 = 22 MB, 4096^2 = 89 MB are stop-gaps and still finite); rewriting the paper/formation/wear/crumple bakes; photo super-resolution; MSDF atlases; per-octave float64 origin split (needed only above zoom 64); finite table with a floor (infinite chosen); mat hang hole and chamfered corner; mat colour picker; Wide framing and scraps in the photographed table (phase 2 of W7); linear-light mips; changes to the 1/4-octave bucket pops of the whole-frame path (+25-45 % residual, left alone); scraps/offcut simulation (workSurface.surfaceAt is the hook).

## Lanes

### N1 noise-core (S)

Files: `app/src/render/shaders/noiseH.ts (new)`, `app/src/render/__tests__/noiseH.test.ts (new)`, `app/tests/zoom/compilebench.mjs (new)`

Export the shared GLSL chunks as strings: vis, vnH, bandFbm4, fibres, specks, lineCov, sdRBox, sdDigit, edgeFibres (cores in design 3.4), integer-hash only (reuse uhash2/hash12/hash22/hash42 from common.ts; no u_noise, no fract(sin)). Structure test: constant-bound loops, one call site per heavy helper in each consumer program, one colour output, no use of u_noise. JS reference of the hash to test determinism and to compute cell fractions in double for the precision gate G17. compilebench.mjs measures cold link time of a snippet in a private WebGL2 context (nonce-busted) and of render-piece vs the saved reference, to run before and after every shader lane (the 1.20x piece cap is a developer ledger, not a vitest gate). Sonnet.

### N2 work-surface-spec (S)

Files: `app/src/render/workSurface.ts (new)`, `app/src/render/__tests__/workSurface.test.ts (new)`

Pure function workSurfaceFor(cardWmm, cardHmm, handed, themeSurface) with WORK_MAT_RUNGS (A4 300x220 small-card-only, A3 450x300 floor/default, A2 600x450, A1, A0, +150 mm), clear zone max(8, 0.09*short+1) mm, 25 mm margins, scrap lane 0.6*card width on the dominant-hand side (mirrored), landscape-first, card placement snapped to 5 mm, MAT_LINE_MM 0.30 / MAT_BOLD_MM 0.55 / radius 8 / thickness 3 constants, per-theme mat/table pairing (design 3.8), panLimit, surfaceAt, matSdf. Tests: ladder monotonic, mat contains card + clear zone + margins, 5x7 gets A3, A6 gets A4 only if it fits, left-handed mirror, determinism, 12x16 in card gets A2. Sonnet.

### N3 desk-shader (L)

Files: `app/src/render/shaders/desk.ts (new: DESK_VS/DESK_FS = HEADER + COLOR + NOISE_H + table kinds + mat + shadows)`, `app/tests/zoom/desk-harness.mjs (new: private-context render at a zoom ladder, no Renderer edit)`

Implement the render-desk program from design 3.7: rounded-box mat with bevel, rim, side face, cast shadow and AO; lineCov grid (aa = pixMm), ruler numerals via sdDigit in the 12 mm strip, 30/45/60 rays + protractor arc, pebble grain, scars, ragged ink edges; table kinds wood (non-periodic, plank origin offset), laminate, bench; shared card/mat shadow functions; rig light uniforms (u_lightDir, u_lightCol, u_ambCol, u_lightDist); early-out under the card; triangular dither on the world pass; 12 % vignette. Standalone harness renders the six theme pairings at zoom 0.03, 0.1, 0.3, 1, 4, 8, 32 and dpr 1/2 and measures: grid 10 mm at 1/4/8, edge <= 1.5 px, alias index, mean luma sweep, compile time vs render-table. Cannot register in RENDER_PROGRAMS yet (W1). Sonnet; look review by eye against real mat photos (not renders).

Depends on: N1, N2

### N4 detail-shader (L)

Files: `app/src/render/shaders/detail.ts (new: DETAIL_FS using PIECE_VS)`, `app/src/render/detailParams.ts (new, pure TS: per-paper detail params from papers.ts, wFoot, kMag, effective slope-light vector from LightInfo / rig lights, hair params, tearFiberMm link)`, `app/src/render/__tests__/detailParams.test.ts (new)`, `app/tests/zoom/detail-harness.mjs (new: private-context region render with the real piece shader at scale 1-16, then the detail program over it)`

Implement render-detail per design 3.3: tooth bandFbm4 x2 in grain space, fibre layers A/B, specks per paper class, coated micro-cracks, edge hairs (edgeFibres on the tangent), blend ONE,SRC_ALPHA with sRGB-encoded multiplier, card variant via u_card rect coverage, gating wFoot and kMag, slope-light vector math (design 3.3) with a unit test against a finite-difference lit height field. Calibrate amplitudes and widths against the two REAL reference photos only (label real vs render in every contact sheet); contact sheets of 12 papers at zoom 1, 2, 4, 8, 16. Measure cold compile (target <= 150 ms), draw cost at 1.3 and 4.5 Mpx, E_fine continuity across the kMag crossover. Fallback cut order in design 3.3. Sonnet for code; Opus review of the calibration (hardest visual judgement).

Depends on: N1

### N5 sidebars (M)

Files: `app/src/ui/theme/themes.ts (UiTheme.workSurface, per-texture family tags, construction chrome swap and description)`, `app/src/ui/theme/textureGen.ts (new DeskTexKind 'sugar', device-density tiles)`, `app/src/ui/theme/ThemeProvider.tsx (tile size = CSS size x dpr)`, `app/src/ui/theme/theme.css and app/src/ui/viewport/viewport.css (inner edge shadow on .viewport, UI-95 cue)`, `app/src/ui/theme/__tests__/deskFamily.test.ts (new)`, `app/tests/zoom/themes-audit.mjs (new)`

Tag families and add the unit test (chrome family not in {mat, table, panel paper}); replace the construction chrome cutting-mat tile with flecked blue-grey sugar paper; pair mats and tables per design 3.8; generate tiles at dpr density; add the viewport inner edge shadow; headless audit of all six themes with the demo card at fit, 0.03 and 4: tool-strip crop vs mat crop vs table crop mean colour distance >= 15 (CIE76) and different dominant spatial frequency, tile sharpness at dpr 2; usability-test every UI change headless; record evidence in the ledger. Do not touch Viewport.tsx here (W1 owns the one-line hook). Sonnet.

### N6 zoom-harness (M)

Files: `app/tests/zoom/identity.mjs (new, FIRST deliverable: baseline hashes in app/tests/zoom/golden/identity-baseline.json)`, `app/tests/zoom/equiv.mjs, energy.mjs, edges.mjs, shimmer.mjs, perf.mjs, memory.mjs, seams.mjs, determinism.mjs (new)`, `app/package.json (npm scripts only)`

Promote the analysts' scripts (measured-sweep MS/*.mjs, render-path equiv/apron/fullcost, piece-builds probes) into repo scripts using the headless Edge helper pattern. Day 1: capture the identity baseline (design 5) on the demo and three probe projects BEFORE any shader/Renderer edit lands. Then the gates G1-G17: region vs export crop, E_fine ladder per spot, edge width, half-pixel alias index, mean colour sweep, seams, frame time and memory with GPU timer queries where available, determinism twice. Each script prints PASS/FAIL with the numbers of the gate and writes crops under a given output folder. Sonnet.

### N7 ledger-docs (S)

Files: `docs/REQUIREMENTS.md (append the new entries; update RND-131..134 and UI-94/95 evidence as lanes land)`, `docs/ARCHITECTURE.md (7.4 amendments: render-desk, render-detail idle exception; new section 'Zoom and texture classes' with the per-texture table of design 3.6)`

Add the ledger entries from this study, keep the status and evidence current every turn (project rule), publish the per-texture table (algorithm, mm sizes, footprint fade, precision) and the render program table changes, record cold compile numbers before/after each shader lane. Append-only edits to avoid conflicts with other jobs. Sonnet.

### W1 desk-integration (M)

Files: `app/src/render/Renderer.ts (RENDER_PROGRAMS add render-desk; present(): world pass then card composite; uniform setters; ViewState.workSurface)`, `app/src/render/shaders/finish.ts (PRESENT_FS reduced to the card composite, premultiplied blend)`, `app/src/render/contracts.ts (render-desk spec, maxCompileVsTable 0.35)`, `app/src/engine/Engine.ts and app/src/engine/workingView.ts (setView workSurface, WORK_LIGHTING light for Render view off)`, `app/src/ui/viewport/Viewport.tsx (replace VIEWPORT_DESK/viewportDesk by workSurfaceFor via one hook in a new file app/src/ui/viewport/workSurfaceView.ts)`, `app/src/ui/viewport/viewActions.ts (clampPan)`, `app/src/model/types.ts (SurfaceKind unchanged here)`

Register and wire the world pass; keep the card composite identical (G1 interior 0 LSB, edge AA <= 1 LSB); pass mat/table uniforms and rig light; remove the fixed light, deskDim and 25 % vignette; clampPan on wheel zoom, drag pan and applyZoom; zoomToFit unchanged; measure present at dpr 1/2, desk compile vs render-table, whole mat and table visible at zoom 0.15 in all six themes. One owner for Renderer.present() across W1-W3. Sonnet.

Depends on: N2, N3, N6; handles job landed

### W2 view-frame (XL)

Files: `app/src/render/viewRegion.ts (new, pure regionFor + tests)`, `app/src/render/Renderer.ts (renderRegion extraction from renderToPixels, renderView, presentView, viewFrame lifecycle, sceneKey/capKey/native capKey, glow cache, RenderResult mode)`, `app/src/render/shaders/finish.ts (view-mode composite: texelFetch at u_devOrigin, u_exact flag)`, `app/src/engine/Engine.ts (frame(): S>1 routing, snapped pan, glide quantisation, adaptive interacting policy, settle)`, `app/src/render/capture/plan.ts (per-scene reach, view apron, tileGrid degrade/throw message)`, `app/src/render/capture/CaptureStage.ts and capture/uniforms.ts (cached global glow handle in view mode, float fullW check)`, `app/src/render/frameLru.ts (viewFrame outside the LRU, dispose whole frames 3 s after view mode)`, `app/src/render/__tests__/viewRegion.test.ts, app/src/render/__tests__/frameLru.test.ts`

Implement design 3.2. Refactor renderToPixels tile body to renderRegion with a byte-identical export (G1). regionFor pure and unit-tested (multiples of 64, S exact, float fullW, snapped devOrigin). Persistent viewFrame bucketed to 256, 4.5 Mpx budget with S_eff fallback, global glow prepass cached, no per-frame alloc. NEAREST 1:1 present at S exact; bilinear <= 1.09x during glide; exact on settle. Adaptive interacting scale max(1, 0.5 S) only when frames exceed 12 ms. Gates G2, G5, G9, G10, G13, G14. Opus (cache keys, seam and memory proof) with Sonnet for tests.

Depends on: W1 (present split), N6; handles job, H2, capture-B and render-contact sequencing

### W3 detail-integration (L)

Files: `app/src/render/Renderer.ts (drawScene hook after each piece and the card: detail draw, program registration as idle, uniforms, drawBuffers layout warm-up)`, `app/src/render/shaders/paper.ts and app/src/render/shaders/piece.ts (freeze rule only: pixF = max(pixMm, 0.995/u_pxPerMm) for tornFibres, screenT rag, riso skip, photocopyT gp, burned nPx; optional baked-fibre-gain uniform)`, `app/src/render/capture/CaptureStage.ts (CAPTURE_CAPS-style readiness for idle program, if reused)`, `app/src/model/papers.ts (single constant tearFiberMm ratio if Q12 says so)`

Integrate render-detail per design 3.3 and apply the freeze rule per 3.5. Check: identity baseline unchanged (G1), cold render-piece compile not above before (NFR-093 script), render-detail <= 150 ms idle, detail draw count 0 at the default view, viewport == export at scale 2/4/8 (G2, G15), E_fine band (G3), edge width (G4). Work through paper-class contact sheets against REAL photos. Sonnet; Opus review of the first calibrated sheet.

Depends on: W2, N4; render-contact landed or rebased

### W4 piece-detail-tiles (XL)

Files: `app/src/build/worker/protocol.ts, handler.ts, pool.ts (tile job)`, `app/src/build/pieceJobs.ts, types.ts, rasterize.ts, imageSources.ts, maskResample.ts`, `app/src/fonts/lettering.ts, common.ts, geom.ts (flatten tolerances), app/src/build/shapes.ts (heartRing)`, `app/src/render/resources.ts (DetailCache, compose program)`, `app/src/render/shaders/piece.ts (fields affine uniforms u_fxs/u_fxo, stepT/lodF from pixTex/dens)`, `app/src/render/Renderer.ts (detailGen in sceneKey, drawPiece rebind)`, `app/src/cut/scale.ts (cutScale from D5, never zoom)`

Design 3.10: windowed SDF tiles from retained rings in workers (Stage 1), albedo window redraw (Stage 2), flatten tolerance and cutPacked (Stage 3), export requests tiles per export tile at D = S/2. Zoom never in buildKey, never re-cut. Cap 160 MB; tiles snapped to 64 texels; stale results discarded. Gates: corner and tip sharpness at zoom 8/16, edge width <= 2 device px, no compile growth beyond a MAD, 36-63 ms per 1.3 Mtexel. Later wave; decide GPU backend only if latency is visible. Opus for the shader/cache design.

Depends on: W2, handles job (builder.ts), D5 cutScale job

### W5 tape-glue-zoom (M)

Files: `app/src/glue/tapeLook.ts (PROFILE_N 512 -> 4096, fibres per fixed 0.034 mm cell)`, `app/src/glue/gluePass.ts (profile upload, tent field)`, `app/src/glue/shaders.ts (GLSL port of fine octaves of noise1/fbm1 with the same seed, crepe ridge height, duct scrim weave, washi fibres, glue edge reconstruction by thresholded bilinear field + wobble)`, `app/src/glue/glueMap.ts and strokes.ts (windowed GlueField or capsule SDF, only if needed)`

Make tape ends and glue edges infinite-zoom per design 3.6 without growing the glue program variants beyond their compile share; tape edge at zoom 8 has no stair-step (G4); fibre widths stay physical. Waits for the glue and tape job to finish; each change checked against the crepeVis and weave fades. Sonnet.

Depends on: W2; glue and tape job landed

### W6 capture-zoom (M)

Files: `app/src/render/shaders/capture.ts (analytic grain when lod < 0, photocopy threshold at output px, analytic stamp glyphs)`, `app/src/render/capture/uniforms.ts (sq cap, grainScaleFor switch, COPY)`, `app/src/render/capture/grain.ts, glyphs.ts, plan.ts (glow prepass for S > 1.3, gatherLevel)`, `app/src/render/capture/CaptureStage.ts`

Design 3.9: noise per output px (no change below scale 1), film/phone/toner analytic past the bake, stamp glyph SDF, global glow for S > 1.3, gather lod cap. Gate G16 (viewport == export at k = Z*d, sd within 10 %, r1 within 0.1 for camera/scanner/phone; native pixel-identical) and G1 unchanged. Waits for capture-B. Sonnet.

Depends on: W2; capture-B landed

### W7 photographed-table (M)

Files: `app/src/render/shaders/surface.ts (TABLE_FS: shared DESK_SURFACE chunk incl. mm card shadow, plank origin offset, 'mat-table' kind)`, `app/src/ui/panels/scene/CaptureControls.tsx ('Lying on' list: Cutting mat on a table replaces infinite cutting-mat; tooltip)`, `app/src/model/types.ts (SurfaceKind adds mat-table)`, `app/src/render/Renderer.ts (table pass uniforms)`

Make the photographed table (Table on) match the editing desk: same chunk, same rig light, no 8 mm feather halo, plank seam no longer on the card edge; no migration (map the old value, keep the version field). Exports with Table off stay identical; with Table on they change by design. Phase 2, after the editor world is done. Sonnet.

Depends on: W1

### W8 zoom-limit (S)

Files: `app/src/ui/viewport/viewActions.ts (MAX_ZOOM)`

Raise MAX_ZOOM from 8 to 16 only after W2, W3 and W4 are green on all gates at zoom 16 dpr 2; keep 32 as the design ceiling (do not exceed without the per-octave origin split). Re-run the whole gate set at the new limit. Sonnet.

Depends on: W2, W3, W4

### W9 view-tile-cache (conditional) (L)

Files: `app/src/render/Renderer.ts`, `app/src/render/frameLru.ts`

Only if the owner's display exceeds the 4.5 Mpx view frame at dpr 2: 1024^2 core tiles rendered through one transient 1.5 Mpx scene frame into a persistent RGBA8 tile cache (96 MB budget), one NEAREST quad per visible tile, 1-3 tiles re-rendered per pan, redraw on settle (about 50 ms for 4K). Decide from the measured S_eff reduction on the real monitor. Opus.

Depends on: W2

## Gates

- G1 default identity: with ?ids=fixed on the demo card and three probe projects (torn/burned edges, halftone/photocopy print, tape and glue), the RGBA8 frame readback of Renderer.render at scales 0.25, 0.354, 0.5, 0.707 and 1.0, and renderToPixels at scale 1 (default capture), are byte-identical (0 LSB) to the baseline captured before the first edit; present() card-interior pixels at zoom 0.334, 0.5, 1.0 (dpr 1) are 0 LSB, frame-edge AA pixels at most 1 LSB after the desk split; desk pixels excluded. Holds after every lane.
- G2 view == export: a view region at S in {2, 4, 8, 16} (S chosen so frameW*S is an integer), aligned and offset-by-32 origins, dpr 1 and 2, versus the renderToPixels crop of the same canvas rect: mean abs diff <= 0.01, max <= 2 LSB, 0 px over 2 LSB (measured 0.003 / 1 LSB / 0 today for S=2); region vs region with different size and origin max 1 LSB.
- G3 texture energy per CSS px stays in a band across zoom: E_fine (RMS of the difference-of-Gaussians band sigma 0.5-2 CSS px, 120x120 window, luma 0-255) at zoom 2, 4, 8 (dpr 1) and the same device magnification at dpr 2 for paper, felt, tape film, star, glue, lettering satisfies 0.6 <= E(z)/E(1) <= 1.7, and viewport/export E_fine ratio >= 0.9 at 2x, 4x, 8x (today 0.37 paper, 0.26 felt, 0.09 lettering at 8x); bare card paper E_fine at zoom 8 >= 0.35 (zoom-1 value 0.38, today 0.16); zoom-out ratio vs area average >= 0.8 (today 0.79-0.85).
- G4 edge width: 10-90 % width of the green E letter edge and of the tree cut line at zoom 8 dpr 1 <= 2.0 and <= 1.7 device px (today 10.7 and 6.5; export 8x 1.8 and 1.24); at dpr 2 zoom 4 and zoom 8 <= 2.0 device px as well; analytic card edge and mat lines <= 1.5 device px at every zoom; torn tape end shows isolated fibre teeth, not 8x8 px blobs.
- G5 no seams or pops: step at region and tile boundaries within 3 % of the neighbouring median; a pan recentre changes overlapping pixels by <= 1 LSB; no brightness step > 2 % along the Table-on frame margin (after W7); zoom glide frame-to-frame residual after rescale never above +45 % (today +25-45 % at 1/4-octave bucket crossings, which are left unchanged); release-after-drag pop at zoom 1-8: tree-edge crop RMS <= 1.0 level (today 2.8-3.25) because the interacting scale is adaptive.
- G6 zoom-out is calm: half-pixel alias index (residual of a half-pixel pan against the bilinear prediction, relative to std) <= 0.10 for the card at zoom 0.03-0.5 and <= 0.12 for the mat and table at zoom 0.03-0.25 (today desk 0.43, 0.31, 0.30, 0.155 at 0.03, 0.06, 0.1, 0.25; card 0.005-0.06); mean luma of mat and table constant within +-2 % across zoom 0.03-0.7 (today contrast std swings 10 to 20); bare paper mean RGB over a fixed 100x100 canvas px window within +-0.7 levels across 21 zooms 0.03-8.
- G7 desk geometry: 10 mm grid lines measure 10 mm +-1 % at zoom 1, 4, 8 and line width MAT_LINE_MM +-15 %; 50 mm bold lines MAT_BOLD_MM +-15 %; mat outer size equals the spec +-0.5 mm and corner radius 8 mm +-0.5; ruler digit height 4 mm +-10 % and legible at >= 3 px; rim bevel band 0.6 mm +-20 %; whole mat and surrounding table visible at zoom <= 0.15 in all six themes at 1440x900; pan clamp never prevents zoomToFit or Show the whole desk; mat grows to A2 for a 12x16 in card.
- G8 side bars: unit test over the six themes passes (chrome family not in {mat, table, panel paper}); headless audit: tool-strip crop vs mat crop vs table crop mean colour distance >= 15 (CIE76) and different dominant spatial frequency in every theme; chrome tile pixel size = CSS size x dpr (no browser upscaling at dpr 2); inner edge shadow present on .viewport.
- G9 frame time (RTX 3080, 1440x900, dpr 1 and 2): pan frames (present only) median <= 1.5 ms, p95 <= 4 ms including the desk; desk pass <= 3 ms at dpr 2; view re-render on recentre <= 10 ms at <= 4.5 Mpx; settled exact re-render <= 14 ms; zoom ladder 0.03 to 8 (125 frames): p95 <= 16 ms and no frame > 50 ms after warm-up; render-detail <= 1.0 ms at 1.3 Mpx and <= 2.5 ms at 4.5 Mpx.
- G10 GPU memory: view frame <= 4.5 Mpx x 28 B/px = 126 MB (+ about 12 MB lin); no single allocation > 140 MB; steady-state total of frame targets <= 150 MB (whole-frame frames disposed 3 s after entering view mode); transient peak <= 250 MB for <= 3 s; at most one makeFrame during a 125-frame pan; render-detail and render-desk allocate no textures.
- G11 compile (cold ANGLE D3D11, compilebench script, ratios not absolute): render-piece <= 1.20 x reference and <= its value before each lane (the freeze rule is constant replacement only); render-desk <= 0.35 x render-table; render-present + render-desk <= 1.05 x today's render-present; render-detail <= 150 ms cold (ledger exception) and never delays the first present (idle warm).
- G12 determinism: ?ids=fixed twice gives identical readback hashes for the view frame, the desk and the detail pass at fixed zoom, pan and dpr; new shader strings contain no fract(sin() hash and no u_noise/vnoise/vnoise4 (test greps noiseH/desk/detail sources); mat and table use constant seeds.
- G13 pan stability: during a pan inside the margin the texture moves exactly with the (snapped) pan: cross-correlation shift equals the pan within 0.01 device px; noise stays stuck to the canvas; the snapped pan differs from the true pan by <= 0.5 device px and the card edge and the picture agree to 0.
- G14 zoom glide and settle: stale region magnification never above 1.09x; the exact render lands within 150 ms + 14 ms of the last wheel event; after settle the picture is 1:1 NEAREST (no bilinear softening: E_fine equals the export at the same magnification within 10 %); frame interval during interacting at zoom 4 and 8 keeps full resolution whenever the last frame took <= 12 ms.
- G15 frozen lattices and no re-arrangement: the tornFibres, screenT rag, photocopy grit and burned-edge patterns at zoom 2, 4, 8 and in exports at scale 2, 4, 8 register to each other (normalised cross-correlation of the same canvas window after removing the footprint blur >= 0.95); for scale <= 1 they equal the baseline bit for bit (G1); no pattern period shorter than the physical size when zooming (feature size in mm constant).
- G16 capture parity: for camera dslr, scanner, phone and film, the viewport at zoom Z (dpr d) and an export at k = Z*d of the same crop have noise sd within 10 % and lag-1 autocorrelation within 0.1 (today export 2x gets finer, viewport magnified); native raster looks stay pixel-identical (RND-128); film grain at zoom 8 is not a bilinear 8-16 px magnification of the 1024 bake (autocorrelation r8 <= 0.3); photocopy toner edges <= 2 device px.
- G17 float precision: at zoom 32 dpr 2, a mat or table point 700 mm from the origin and a piece point 300 mm from its origin show lattice phase error <= 0.1 px against a double-precision CPU reference of the hashed cell fractions; no visible jitter or shimmer in a 60-frame sub-pixel pan sequence.
- G18 look on REAL references: contact sheets at zoom 8 of printer paper, construction paper, kraft and a cut edge are judged side by side with the two REAL macro photos (labelled real vs rendered): fibre widths 12-40 um, pores 5-50 um, loose edge fibres 20-60 um wide, translucent ribbons; no tiling or lattice visible at 8x; amplitude knobs documented per paper; defaults remain not blurry (at most a very subtle blur) at every zoom.
- G19 default view costs nothing: draw-call counter of render-detail is 0 at zoom <= 1.06 (dpr 1) and at fit; no world pass work under the card interior (early-out); no change of piece build time.
- G20 piece detail tiles (W4): corner/tip rounding <= 1 device px at zoom 8 and 16; tile build <= 160 ms per 1.3 Mtexels in workers; DetailCache <= 160 MB; zoom never enters buildKey and no cutPiece call is made by zooming (counter 0).

## Open questions and the defaults taken

- **Q1.** May render-detail (idle program) have a compile ledger exception of 150 ms cold (the NFR-093 rule for a new small program is 60 ms; the fibre loop alone is 85-113 ms)? Default: Yes: idle warm, never blocks the first frame; cut order K=1 3x3 -> 2x2 cells -> no curl -> no fuzz layer -> no pores if it overruns. Why: Without the exception the fibre and tooth detail, the heart of the macro look, would have to be crippled.
- **Q2.** Default mat size: A3 450x300 mm for every preset (the card sits at 59 % of the short side), growing to A2/A1/A0 for large cards; A4 only for tiny cards? Default: A3 floor, landscape first, card centred vertically and offset toward the non-scrap side; rungs A2 600x450, A1 900x600, A0 1200x900. Why: Matches the owner's 450x300 to 600x450 range and RND-133 (A4, A3 or A2 as the smallest).
- **Q3.** Should Zoom to fit keep showing only the card, so the mat edge appears after one or two zoom-out notches, or fit the card plus context so the finite mat is visible by default? Default: Keep Zoom to fit unchanged (the default picture stays the same); add the mat edge after zooming out; offer Show the whole desk. Why: At the fit zoom a 5x7 card shows only 69 mm side and 11 mm top/bottom margin, so the owner may think nothing changed; changing fit changes the first impression of every project.
- **Q4.** Table: infinite (fills the view at zoom 0.03, 3 m) or a finite tabletop with an edge and a floor? Default: Infinite procedural table, pan clamped to the mat inflated by max(100 mm, half the short mat side). Why: A finite table conflicts with the 0.03 zoom range and needs a floor; the owner asked to see the table when zooming out or panning, which infinite satisfies.
- **Q5.** Zoom limits: keep MIN 0.03; MAX 8 at first release, 16 after the piece detail tiles, 32 as the ceiling? Default: Yes as stated. Why: Physical content ends near 3 um; photos are source-limited; beyond 32 needs a float64 per-octave origin split.
- **Q6.** At 8x should the Render view show sensor noise at its output-pixel size (very fine, quiet, equals an 8x export) rather than the magnified 8 px mottle of today? Film and instant grain exempt (physical clumps). Default: Per output pixel; film, phone and instant grain evaluated analytically at physical size. Why: Viewport must equal export at k = Z*d (RND-128); the magnified mottle is what makes zoomed paper look smeared.
- **Q7.** Pan snapping: snap the effective pan to whole device pixels in the zoomed-in mode (max 0.5 device px off the true pan, exact 1:1 NEAREST) or keep sub-pixel pan with a bilinear present? Default: Snap (selection overlays use the true pan, difference invisible). Why: Keeps the image crisp and noise stuck to the canvas; bilinear sub-pixel pan would soften every frame.
- **Q8.** Should the desk (mat and table) be processed by the capture look (noise, tone, white balance) or stay clean? And should the desk take the colour of the project light? Default: Desk stays clean (exports never contain it); light direction from the rig, colour tinted 50 %, Render view off uses the work light; world-pass dither only. Why: A crisp desk beside a chunky digicam card is the only visible mismatch; processing it would change the editing surface colours with every look.
- **Q9.** Which chrome texture replaces the cutting-mat tile in the Construction look, and do the Kraft chrome (walnut wood) and a laminate table stay as proposed? Default: Flecked blue-grey sugar paper for the construction chrome; kraft keeps walnut chrome with a laminate table; construction mat green on oak. Why: UI-94 needs the bars to differ from the work surface in all six looks; this is a taste choice.
- **Q10.** Table and mat per look: follow the UI look only (as today) or also a per-project desk setting in the View menu or Render tab (mat colour picker)? Default: Follow the UI look only; no colour picker now. Why: Keeps the first release small; the spec already has a theme field to extend later.
- **Q11.** Pixel budget of the zoomed-in frame: 4.5 Mpx (126 MB) with a bilinear fallback, or build the 1024 px tile cache (W9) at once for large dpr 2 or 4K windows? Default: 4.5 Mpx first; build W9 only if the measured S_eff reduction on the owner's monitor exceeds about 1.1x. Why: The reduction is only 1.2x at 2880x1800 and avoids 150-260 MB allocations; the cache costs a large lane.
- **Q12.** Fibre lengths: tie the detail layer and the edge hairs to the single constant tearFiberMm (surface fibres are 1.5-2x longer than tearFiberMm/2.3 on cardstock, watercolour and glossy today), or keep per-paper independent values? Default: Edge hairs use tearFiberMm / 2.3; surface fibres keep per-paper values from the real-photo calibration. Why: Torn-out fibres are whole fibres, seen surface fibres are segments; one constant for edges keeps tear and fringe consistent.
- **Q13.** Is a soft-under-sharp look acceptable where the baked fibres still show under the analytic fibres at the handover (zoom 1.6-5 depending on paper), or must the baked fibre channels be attenuated by a uniform in render-piece? Default: Start without touching render-piece; add the attenuation uniform only if G3 shows double contrast at the crossover and the compile gate allows. Why: render-piece is at 1.19 of 1.20; a uniform multiply is ALU-neutral but must be measured.
- **Q14.** Photographs: accept that zoomed photos show their source pixels softly, with the macro look from the paper and print models (no resampling with invented detail)? Default: Yes. Why: The tree photo is 10.5 source px/mm, 18 device px per source px at zoom 8 dpr 2; only paper detail can look sharp.
- **Q15.** Changing the mat line widths from 0.44/0.90 mm to 0.30/0.55 mm and cutting the screen vignette from 25 % to 12 %: acceptable default look change of the desk? Default: Yes (the desk changes anyway); tune by eye against real mat photos. Why: Real printed grids are finer; a 25 % screen vignette over a table reads as dirty at zoom 0.1.

## Conflicts between the studies, and how they were resolved

- Compile gate location: the brief says the gate is in app/src/render/__tests__. VERIFIED: glkit.test.ts only checks structure (async compile logic, unique program names with render-piece first, draw-buffer layouts). The 1.20x render-piece cap, 70 ms render-shadow and 60 ms small-program limits are a developer-run ledger (docs/ARCHITECTURE.md 7.4, NFR-093); contracts.ts only carries maxCompileVsTable for capture programs. Resolution: lane N1 adds a compilebench script and every shader lane records cold numbers (ratios, not absolutes, because headless cold compiles are about 3x the warm app figure and noisy by +-0.4 to 2 s).
- Where detail code lives (three proposals): lazily compiled render-piece-hi variant (infinite-zoom analyst), post-pass render-detail (surface analyst option A), pre-pass u_detail texture plus a sampler in render-piece (option B). Resolution: post-pass render-detail. The hi variant breaks the documented rule against extra program variants and doubles a 2.2 s program; option B adds a sampler and an extra pass per piece to render-piece at 1.19/1.20. The slope-light vector (first-order Lambert identity) removes the main weakness of option A, the approximate lighting.
- Rewrite the baked paper textures from the shared analytic function (infinite-zoom analyst) versus leave them alone (surface analyst): resolution leave them. Rewriting changes the default look at scale <= 1 and breaks the pixel-identity rule. The analytic layer is a complement above the texel (kMag handover) and the bakes stay the coarse layer and the whole look at S <= 1.
- Pixel-anchored lattices: only the infinite-zoom analyst listed them in full. VERIFIED in paper.ts: screenT rag max(0.03,pixMm), photocopyT gp max(0.045,pixMm), burned nPx max(0.08,pixMm), tornFibres fw max(0.035,pixMm). All have a floor below the 0.0847 mm footprint of scale 1, so at scale <= 1 they equal pixMm. Resolution: freeze at max(pixMm, 0.995/u_pxPerMm) (the 0.995 tolerates sx rounding drift): bit-identical for scale <= 1, stops re-arranging above.
- Region scale: exact S with float fullW (render-path) versus the export's rounded fullW with scale = fullW/frameW. Rounding drifts up to 0.6 px over 2000 px and breaks the 1:1 NEAREST mapping. Resolution: exact S with float fullW (a unit test and a round() fallback for frame-fraction effects only); export keeps integer fullW and the equivalence gate uses S where frameW*S is an integer.
- Pan snapping (render-path) versus bilinear sub-pixel pan: snap the effective pan so the frame origin lands on an integer device pixel; use the same snapped value for desk, card edge and texture; keep ViewState.pan float for overlays.
- Single persistent view frame with a pixel budget (render-path) versus 1024 px tile cache (infinite-zoom analyst): single frame first (4.5 Mpx, 126 MB, S_eff fallback 1.2x at dpr 2), tile cache as conditional lane W9. 4.5 Mpx was chosen below the 6 Mpx / 170 MB proposal to stay near today's 91-137 MB and under the no multi-hundred-MB rule.
- Mat floor: surface analyst A4 300x220 smallest-that-holds-card-plus-40mm, desk analyst A3 450x300 floor, brief A3-A2, ledger RND-133 'A4, A3 or A2 as the smallest'. Resolution: A3 default floor; A4 only for tiny cards when card + clear zone + margins + scrap lane fit (a 5x7 needs A3: it would leave only 21 mm vertically on A4).
- Table infinite (desk analyst) versus finite 1.8x0.9 m with a floor (infinite-zoom analyst): infinite with a pan clamp, because zoom 0.03 spans 3-4 m and a finite table needs a floor and a min-zoom clamp. Seam-on-card-edge VERIFIED in surface.ts kind 1 (plank = floor(pmm.y/pw), seam at pmm.y = 0): the new table uses mat-local coordinates plus a constant offset.
- Fibre cell size and length: surface analyst C 0.25 mm, infinite-zoom analyst C = 2f with Lm = 1.2f. A 3x3 neighbourhood is exact only when the length cap is below 2C, which forces C >= 0.55 mm for 1 mm fibres and makes density too low. Resolution: two layers: A (C 0.60, Lm 0.40, cap 1.1, W 18-40 um) and B (C 0.15, Lm 0.08, cap 0.28, W 8-14 um, height only).
- Handover weights: surface analyst footprint gate smoothstep(0.040, 0.080, pixMm) and kMag = smoothstep(1.0, 2.5, texel/pix); infinite-zoom analyst handover smoothstep(0.7, 1.4, texel/pix). Resolution: both gates multiply: wFoot (when anything is drawn at all, exactly 0 for pixMm >= 0.080) times kMag = smoothstep(0.8, 2.0, texelMm/pixMm) for fibres only; tooth and pore octaves fade by their own vis_k; all are uniforms to calibrate on real photos.
- Sensor noise at 8x: keep it magnified (today) versus per output pixel (capture-environment). Resolution: per output pixel (the viewport must equal the export at k = Z*d, RND-128/NFR-119), film grain exempt and evaluated analytically; asked as Q6.
- Desk in the capture chain (capture-environment) versus clean: clean (exports never contain the desk), shared rig light direction; world-pass dither only so the card interior stays 0 LSB; asked as Q8.
- Where the desk code lives: separate program render-desk (surface and desk analysts) versus staying inside PRESENT_FS: separate program, drawn first; PRESENT_FS shrinks to the card composite with premultiplied blend (interior 0 LSB, edge AA <= 1 LSB), which also shrinks present's compile and is the seam for the view-mode composite.
- Side bar texture implementation: CSS tile at device density (desk analyst) versus SVG feTurbulence or canvas (infinite-zoom analyst): keep textureGen tiles at device density (smallest change; bars do not zoom, so infinite-zoom does not apply to them).
- Interacting policy: fixed 0.5 cap (today) versus adaptive: for S <= 1 the whole-frame path keeps 0.5; above 1 use max(1, 0.5 S) only if the last frame exceeded 12 ms. Measured full-resolution region renders are 5-8 ms on the RTX 3080 so drags stay sharp; the weak-GPU case still gets a bounded 2x soft.
- Switch point: region mode at S > 1 (render-path) versus S > 0.5: S > 1, because at S = 1 the region equals the whole frame, nothing pops, and S <= 1 stays bit-identical including the 1/4-octave bucket behaviour (whose +25-45 % bucket pops are left unchanged).
- Detail tiles needing sceneKey detailGen (piece-builds) versus analytic detail needing nothing: only W4 (SDF/albedo windows) adds detailGen; render-detail is stateless.
- The 4.7x scene frame for an A3 mat (capture-environment) is moot because the mat and table are analytic in the world pass, not part of the scene frame.
- Zoom ceiling: infinite-zoom analyst 32 (64 with origin split), others 16-32: 8 now, 16 after W4, ceiling 32; no origin split built.
