## Rendering (RND)

Rendering realism: lights, the Render environment tab, rooms and skyboxes, capture modes, styles, defaults and blur, and the render on/off switch. 182 requirements (86 met, 64 partly met, 5 in progress, 8 designed, 13 planned, 1 standing rule, 4 superseded, 1 built).

**RND-001 · Hand-crafted look through shaders** — *Partly met* (owner: build order) · user

- Finished cards have a convincing hand-crafted look, reached largely through shader work so the paper looks real.
- Source: U001, 17 Dec. 'The important thing is that what's made should have a hand-crafted look so you need to work a lot with shaders'.
- Check: Side-by-side with real photos of paper crafts (ground-truth references only), the rendered card reads as photographed paper, not as a digital collage.
- Evidence: `app/src/render/shaders/paper.ts:291-301` (halftone fade), :330 (mottle), :544 (fibres); `app/src/render/resources.ts:33-82` (mipmapped paper bakes). Missing: No side-by-side check against real paper photos; the realism items R-01..R-19 are still to build (W3 rc S1, W5 render-realism-a, W6 render-realism-b).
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
- Evidence: model/styles.ts @HEAD holds 11 styles in STYLES (:62): Cut & Glue first (:68), then diorama :100, cartoon :127, kindergarten :156, zine :185, scrapbook :214, victorian :240, rustic :262, matisse :290, silhouette :318 and tissue :355. Cut & Glue is DEFAULT_STYLE_ID (styleIds.ts:29). The New card dialog preselects STYLES[0] (NewProjectDialog.tsx:34) and lists every style with a thumbnail (:96-112; StyleThumb.tsx:50 draws Cut & Glue). Harness scene 'style-gallery' iterates STYLES (harness/scenes/projectStyles.ts:112-117). Tests: defaultsSkill.test.ts:40 (STYLE_IDS[0] is 'cutglue') and capture.test.ts:472 (STYLES ids equal the 11 ids); the blur gate runs all 11 styles at 5 ladder levels.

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
- Evidence: DEFAULT_STYLE_ID = 'cutglue' (app/src/model/styleIds.ts:29) is what createProject (model/factory.ts:48), the demo card (ui/panels/demo.ts:19,21) and the New card dialog (ui/dialogs/NewProjectDialog.tsx:34, preselects STYLES[0]) use. Cut & Glue is STYLES[0] (model/styles.ts:68) and Diorama stays selectable at styles.ts:100. Test 'first in the list, and every place that picks a style for the user resolves to it' (model/__tests__/styleDefaults.test.ts:82) passes.
- Note: Replaces the developer's earlier default (2.5D Paper Diorama), not an earlier user request. Replaces: RND-009 (New cards default to diorama).

**RND-010 · Cut & Glue first, default and fallback** — *Met* (owner: none) · deduced

- A new basic 'Cut & Glue' style (printed pictures, scissors, glue stick, glued flat) is first in the style list, is the default for new cards and is the fallback for unknown style ids; Diorama stays as an option.
- Source: Deduced from U039 (18 Dec); U040 (18 Dec); build-order decision 12; build order: build_plan D21; build order: review_changes R4; work log 8 §3 (renderdefaults ADDED REQUIREMENT): The user said the default should be basic cut and glue, not 2.5D.
- Check: STYLES[0] is Cut & Glue; new project and unknown styleId both resolve to it (getStyle, styleMaker and the zip fallback agree).
- Evidence: STYLES[0] is cutglue (app/src/model/styles.ts:68) and getStyle falls back to it (styles.ts:382); legacyStyleFinish and styleCapture fall back to it (model/captureStyles.ts:98,105); project/zip.ts:214 gives a file without a style id the default, and an unknown id is kept and renders as Cut & Glue. All asserted by model/__tests__/styleDefaults.test.ts:82-102 (passes). Diorama stays an option (styles.ts:100).
- Note: Checked 18 Dec: The Check also names styleMaker(); it does not exist until model-mixer S0a (W1), which must fall back to DEFAULT_STYLE_ID (build_plan D21). That leg is not yet verifiable.

**RND-011 · One default style constant** — *Met* (owner: none) · deduced

- One DEFAULT_STYLE_ID constant (cutglue) is used everywhere the app falls back to a default style: new project, demo card, New card dialog, unknown style id in a file, finish/capture fallbacks and the skill seam.
- Source: Deduced from U040 (18 Dec); render defaults design §B.1: Several separate fallbacks pointed at diorama.
- Check: `styleDefaults.test.ts`: createProject, getStyle, legacyStyleFinish, styleCapture and the zip fallback all resolve to cutglue.
- Evidence: one constant DEFAULT_STYLE_ID (app/src/model/styleIds.ts:29) feeds createProject (model/factory.ts:48), the demo card (ui/panels/demo.ts:19,21), the New card dialog (ui/dialogs/NewProjectDialog.tsx:34), getStyle (model/styles.ts:382), legacyStyleFinish and styleCapture (model/captureStyles.ts:98,105), project/zip.ts:214 and the skill seam (model/defaultsSkill.ts:35-37). Tests 'first in the list, and every place that picks a style for the user resolves to it' and 'nothing in the app source falls back to the diorama any more' (model/__tests__/styleDefaults.test.ts:82,104) pass, and a grep of app/src outside tests finds 'diorama' literals only in harness scenes.
- Note: Checked 18 Dec: The test scans five files only; the wider grep was done by hand.

**RND-012 · Per-style tables include Cut & Glue** — *Partly met* (owner: build order: W1 model-mixer S0a (STYLE_MAKER); L1-L6 later designs (build_plan D21)) · deduced
- Note: Checked 18 Dec: build_plan D21 says each later design adds the cutglue id to its own table; the plan lists no single owner per table beyond model-mixer for STYLE_MAKER.

- Every per-style table in later designs (UI, workspace, glitter and stickers, print adjust, contact) includes the new Cut & Glue style id.
- Source: Deduced from U040 (18 Dec); build-order decision 12; build order: build_plan D21, §5: A missing row would make the default style fall through to wrong values.
- Check: STYLE_MAKER typed so a missing row is a compile error; per-style tables list cut-and-glue.
- Evidence: every per-style table that exists has a cutglue row. LEGACY_STYLE_FINISH, STYLE_CAPTURE_SPEC and STYLE_SKILL are typed Record<StyleId,...> (app/src/model/captureStyles.ts:16,41; styleIds.ts:38), and STYLE_SCENES, STYLE_FINISH_EXTRA and LEGACY_STYLE_LIGHTING (model/sceneData.ts:210,227,242) are checked by the test 'every style is complete in every per-style table' (model/__tests__/styleDefaults.test.ts:140). Missing: the later designs' tables (STYLE_MAKER, UI, workspace, glitter and stickers, print adjust, contact) are not built, so none carries a cutglue row yet and the STYLE_MAKER compile-time guard does not exist; the three sceneData tables are typed Record<string,...>, so a missing row there is caught only at test time (retype them as Record<StyleId,...> to close).

**RND-013 · Cut & Glue style recipe** — *Met* (owner: none) · deduced

- The Cut & Glue style uses scissors at Weekend crafter skill with a 1 mm margin, plain printer paper with an inkjet print, a tidy glue stick (amount 0.5, mess 0.05, lift 0.06), letters cut from coloured paper and shapes from card, all glued nearly flat (depth scale 0.25, elevation 0.15 mm, thin tight contact shadows, about 1.7° placement jitter).
- Source: Deduced from U040 (18 Dec); render defaults design §B.1; render defaults context ADDED REQUIREMENT: Defines the 'basic cut out and glue on' style concretely.
- Check: STYLES entry 'cutglue' values; style gallery screenshot.
- Evidence: the 'cutglue' entry in app/src/model/styles.ts:68-97 holds scissors at skill STYLE_SKILL.cutglue = 0.5 (Weekend crafter, research 0.75), margin 1 mm, printer paper with an inkjet print, glue stick amount 0.5 / mess 0.05 / lift 0.06, text on printer paper and shapes on cardstock, depthScale 0.25, elevation 0.15 mm, shadowStrength 0.5 / softness 0.45 and placementJitter 0.03 rad (1.7 degrees). Test 'Cut & Glue: flat, scissors-cut plain-paper prints on a cardstock card' (model/__tests__/styleDefaults.test.ts:112) asserts every value and passes.
- Note: Checked 18 Dec: The Check also names a style gallery screenshot; the 11-style gallery sheet exists only in the scratch folder, not in the repo.

**RND-014 · Cut & Glue card setup** — *Met* (owner: none) · deduced

- The Cut & Glue card is plain neutral-white (#f5f5f5) cardstock on a wood table, with the 'snip-block' font, a palette whose first three colours contrast clearly with the card, and the kraft UI theme so the first run does not jump themes.
- Source: Deduced from U040 (18 Dec); render defaults design §B.1: A pleasant neutral starting point.
- Check: New card screenshot; theme unchanged on first new card.
- Evidence: the cutglue style has a #f5f5f5 cardstock background (owner, 22 Dec: "Whiter, like the photo"; was #f6f3ec) on a wood surface, fontId 'snip-block' (font registered at app/src/fonts/registry.ts:50) and uiTheme 'kraft' (model/styles.ts:68-97), and every palette colour contrasts with the card by at least 2.7; test 'Cut & Glue: flat, scissors-cut plain-paper prints on a cardstock card (design B.1)' (model/__tests__/styleDefaults.test.ts) asserts it. The app's first theme is already 'kraft' (state/store.ts:111) and the New card dialog offers a theme switch only when the style's theme differs from the current one (ui/dialogs/NewProjectDialog.tsx:131), so a first new card does not change theme.

**RND-015 · Cut & Glue scene and camera** — *Met* (owner: none) · deduced

- The Cut & Glue scene is natural, even daylight from a window (no Christmas grade) photographed with a sharp, clean modern camera: noise 0.15, vignette 0.12, no depth of field, focus on the card, glow 0.12, lens 0.08.
- Source: Deduced from U039 (18 Dec); U040 (18 Dec); render defaults design §B.1: 'Natural, even room light; a sharp camera with only very subtle effects.'
- Check: STYLE_CAPTURE.cutglue and STYLE_SCENES.cutglue values; blur gates pass.
- Evidence: STYLE_SCENES.cutglue is the daylight-window preset with grade 0 (app/src/model/sceneData.ts:212) and STYLE_CAPTURE_SPEC.cutglue is a dslr camera with noise 0.15, vignette 0.12, depthOfField 0, focus 'card', glow 0.12 and lens 0.08 (model/captureStyles.ts:43); both asserted in model/__tests__/styleDefaults.test.ts:129-136. In the recorded blur-gate run (tests/render/blurgate.mjs) Cut & Glue's worst edge is 1.04x Clean at its own skill and 1.09x at skill 0 at export scale 1, and 1.036x Clean at 100 % zoom in the viewport.
- Note: Restated 18 Dec: the committed Cut & Glue camera uses lens 0.08, not 0.15 (`app/src/model/captureStyles.ts:43`).

**RND-016 · Cut & Glue thumbnail and tables** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: The 'maker' table is STYLE_SKILL today; the STYLE_MAKER row waits for model-mixer W1 (tracked under RND-012). No automated test renders the thumbnail.

- The Cut & Glue style has its own hand-drawn style thumbnail and a complete entry in every per-style table (scenes, finish, lighting, capture, maker).
- Source: Deduced from U040 (18 Dec); render defaults design §B.1, §F: A new style must be complete everywhere the app looks up styles.
- Check: `styleDefaults.test.ts`: cutglue complete in STYLE_SCENES, STYLE_FINISH_EXTRA, LEGACY_STYLE_LIGHTING, LEGACY_STYLE_FINISH, STYLE_CAPTURE.
- Evidence: Cut & Glue has its own thumbnail (app/src/ui/dialogs/StyleThumb.tsx:50 CutGlue, registered at :533: white card, cut-out tree and bauble, HELLO block letters) and a row in every per-style table. Test 'every style is complete in every per-style table' (model/__tests__/styleDefaults.test.ts:140) covers STYLE_SCENES, STYLE_FINISH_EXTRA, LEGACY_STYLE_LIGHTING, LEGACY_STYLE_FINISH, STYLE_CAPTURE, STYLE_CAPTURE_SPEC and STYLE_SKILL and passes.

**RND-017 · Default render is not blurry** — *Met* (owner: none) · user
- Note: Checked 18 Dec: The 'before' numbers were confirmed from the recorded pre-change run (16.68, 8.83, 14.31 px); the 'after' figures are taken from the committed-run facts and build_plan status table. Blur-gate output is in the scratch folder, not the repo.

- The default render is not blurry.
- Source: U039, 18 Dec. The user found the old default (2.5D diorama with depth of field on the front piece) very blurry.
- Check: The default new card and demo card look sharp at 100% zoom.
- Evidence: the committed defaults have no depth of field and calm glow, lens and noise (app/src/model/capture.ts:62-97; model/captureStyles.ts:41-58). tests/render/blurgate.mjs measured the 10-90 % card-level edge width at export: Diorama 16.6 -> 2.59 px, default camera 8.8 -> 2.59, scanner 14.3 -> 2.07 (a perfectly sharp render measures 2.61). In the recorded 11-style run, Cut & Glue measures 1.036x Clean at 100 % zoom in the viewport at dpr 1 and 1.004x at dpr 2, and its demo-card acutance is 0.985 (Diorama 1.001).

**RND-018 · Style defaults usable untouched** — *Partly met* (owner: lead, final end-to-end review (NFR-034)) · user
- Note: Checked 18 Dec: The build plan has no role that owns a style-by-style visual review; the lead should assign one or take the user's review.

- Every style's defaults are usable without any adjustments.
- Source: U039, 18 Dec.
- Check: A new card in each style looks good and is pleasant to work on with zero changes.
- Evidence: the measurable parts of 'usable untouched' are built and gated for all 11 styles at the five ladder levels: blur-free defaults (app/src/model/captureStyles.ts:41-58, tests at model/__tests__/styleDefaults.test.ts:195-239), palette contrast of at least 2.7 on the card (styleDefaults.test.ts:127,351), and tone and texture limits in tests/render/blurgate.mjs (texture 0.91x Clean or better in every recorded row). Missing: 'looks good and is pleasant to work on' has no recorded per-style visual sign-off (the 11-style gallery sheet and new-card shots sit in the scratch folder, not the repo), and three scanner styles carry an accepted clip exemption (zine +1.4 %, tissue +0.97 %, silhouette +0.63 % clipped pixels against a +0.5 % limit); closing it needs the user's review of the 11-style gallery.

**RND-019 · Every setting has a good default** — *Partly met* (owner: every wave: usability pass (UI-72)) · user

- Every setting in the app has a good default value.
- Source: U039, 18 Dec. 'Everything should have good default values'. Covers capture, lights, table, paper, glue and cut.
- Check: A review of every preset and control default finds no poor-looking starting value.
- Evidence: the render-defaults job set and tested the capture defaults (app/src/model/capture.ts:62-97,104-124), the per-style scene, capture, cut, paper and glue defaults (model/styles.ts:62-380) and the skill-nudged values (model/defaultsSkill.ts:63-77), pinned by model/__tests__/styleDefaults.test.ts and defaultsSkill.test.ts. Missing: no test or review covers 'every setting': the lights and table presets, the paper, glue and cut sliders outside the style tables, the Letter colours panel and every control added later have not been audited one by one. To close: a setting-by-setting audit, plus a rule that each new control (for example the maker mixer's seven channels) ships with a default and a test.
- Note: Checked 18 Dec: Broad user principle; the plan has no owner, though each wave that adds a control could carry the rule in its gates.

**RND-020 · Defaults vary a little with skill** — *Met* (owner: none) · user
- Note: Checked 18 Dec: Depth of field, focus, white balance, framing and sharpening never move with skill, by design (defaultsSkill.ts header), so the Check's 'framing, white balance accuracy' examples do not apply; noise, vignette, glow, lens, processing, grain and dust do shift.

- Defaults vary a little with skill level.
- Source: U039, 18 Dec. 'a bit skill dependent'.
- Check: At least some defaults (e.g. noise, framing, white balance accuracy) shift with skill.
- Evidence: SKILL_NUDGES (app/src/model/defaultsSkill.ts:63-77) moves 13 defaults with ladder skill (for example camera noise -0.2 per unit of skill, phone processing, film grain, scanner dust, vignette), applied by captureDefaults (:107) and styleCaptureFor (model/captureStyles.ts:69). Tests in model/__tests__/defaultsSkill.test.ts ('nudge table C.2', 'every generic value at the five levels', 'style anchors along the ladder') pass.

**RND-021 · At most a very subtle default blur** — *Met* (owner: none) · user

- No default has more than a very subtle blur.
- Source: U039, 18 Dec (also: work log 8 §2, §5). 'anything but a very subtle blur is a poor default as it's just not nice to look at or work with'. Soft looks the user picks explicitly (VHS, CRT, 90s computer art) keep their character, at the crisper end.
- Check: For each style default and each capture-mode default, measured blur (depth of field, scanner depth blur, glow, corner softness) stays at a barely visible level.
- Evidence: at export scale 1 every style default and every shipped capture default measures at most 1.17x Clean's edge width (styles worst zine 1.174, generic blocks worst film tungsten 1.128, limit 1.30) at every depth slot and all five ladder levels, in the recorded run of tests/render/blurgate.mjs (limits in app/src/harness/scenes/blurGate.ts:95-107). Defaults hold depth of field 0 and scanner depth blur 0.02 (model/__tests__/styleDefaults.test.ts:196-220). The only softer results are looks the user picks (compact digicam, photocopy) and the accepted scanner-s2-edge exemption (zine 1.44x, silhouette 1.42x at export scale 2).
- Note: Checked 18 Dec: VHS, CRT, retro, render and antique defaults exist as data only (model/capture.ts:76-95); capture B (W1) and capture C (W4) must keep blurgate green for them (build_plan D21). Gate output is in the scratch folder, not the repo.

**RND-022 · Strong looks are opt-in** — *Met* (owner: none) · deduced

- Strong looks (heavy depth of field, lo-fi video, deep layering) are opt-in and never a default; any default blur is barely noticeable.
- Source: Deduced from U039 (18 Dec); U040 (18 Dec); standing-rules note defaults-usable-no-blur: The user found the 2.5D diorama default with depth of field 'very blurry'.
- Check: Every style and preset untouched: no visible blur beyond a very subtle one; Cut & Glue first and default.
- Evidence: no default uses depth of field (DEFAULT_CAPTURE.camera.depthOfField 0 with focus 'card', app/src/model/capture.ts:68; every style's camera is 0 at all five skills, model/__tests__/styleDefaults.test.ts:196-208), the default mode is a plain camera (capture.ts:63), the lo-fi video looks are opt-in features not yet shipped (VHS, CRT are phase B, capture.ts:619), and the default style is the flat Cut & Glue (model/styles.ts:68) rather than the layered Diorama, which stays available. Blur numbers as RND-021.

**RND-023 · Blur gate for default captures** — *Met* (owner: none) · deduced

- A default capture counts as 'very subtle blur' only if, at export scale 1, the high-contrast 10-90 % edge width is at most 1.30× the Clean capture's at every depth slot of the blur chart (card level and +1, +3, +6, +9, +12 mm).
- Source: Deduced from U039 (18 Dec); render defaults design §A (design notes, not in repo): Turns 'anything but a very subtle blur is a poor default' into a measurable gate (about 0.85 px added sigma, ≈ 0.07 mm on a 300 dpi card).
- Check: qa-gates blur chart harness scene (blurGate) and `tests/render/blurgate.mjs` report ≤ 1.30× per slot.
- Evidence: the gate is committed: LIMITS.edge 1.3 (app/src/harness/scenes/blurGate.ts:97) and the runner tests/render/blurgate.mjs measure the 10-90 % edge width of the hi-contrast markers at card level and +1, +3, +6, +9, +12 mm plus four corners, at export scale 1 and 2, for 11 styles x 5 ladder levels and every generic block (about 190 chart renders a run). Recorded pass at export scale 1: worst style 1.174x Clean (zine), worst generic 1.128x (film tungsten), Cut & Glue 1.04x at its own skill; the old Diorama measured 7.16x.
- Note: Checked 18 Dec: Exempt lo-fi chips use LIMITS.edgeExempt 1.9 (blurGate.ts:99), see RND-028. Run output is in the scratch folder; a re-run takes about 9.5 min on the dev server and was not repeated here.

**RND-024 · Viewport edge-width gate** — *Met* (owner: none) · deduced

- In the viewport at fit, edge width with a default capture is at most Clean + 0.5 screen px; at 100 % zoom at most 1.30× Clean's.
- Source: Deduced from U039 (18 Dec); render defaults design §A: The user works in the viewport; the 100 % view showed the blur.
- Check: `blurgate.mjs` viewport measurements at fit and 100 %.
- Evidence: the viewport section of tests/render/blurgate.mjs (header :22-23) gates fit at Clean + 0.5 screen px (LIMITS.viewFitPx, app/src/harness/scenes/blurGate.ts:101) and 100 % zoom at 1.30x (LIMITS.view100, :103), at dpr 1 and 2. Recorded run: style defaults worst +0.16 px at fit (victorian, dpr 2) and 1.21x at 100 % (zine, dpr 1); Cut & Glue +0.019 px and 1.036x; generic camera +0.052 px and 1.044x. The accepted deviations are chips the user picks: film disposable at dpr 2 +0.69 px and compact digicam 1.86x.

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
- Evidence: the gate is committed (LIMITS.texture 0.8, app/src/harness/scenes/blurGate.ts:107; tests/render/blurgate.mjs:303-308 gates every style at skills 0, own and 1 and the phone at 0, 0.25, 0.5). Every row of the recorded run passes: the lowest bare-card standard deviation is 0.917x Clean (Cut & Glue at skill 1, 0.911 at export scale 2) and every generic block is 1.07x Clean or more (camera 1.07, phone 1.6, scanner 2.1 and up). Phone processing 0.25 keeps the texture (model/capture.ts:71; styleDefaults.test.ts:235).

**RND-027 · Scope of the blur gates** — *Met* (owner: none) · deduced

- The blur gates apply to every style's default capture at its default skill and at skills 0 and 1, and to the generic capture blocks (camera dslr, phone, film colour/tungsten/bw/highspeed/disposable/instant, scanner colour) at skills 0, middle and 1.
- Source: Deduced from U039 (18 Dec); render defaults design §A: Defaults are skill-dependent, so the gate must hold across the skill range.
- Check: Gate table per style × skill and per block × skill.
- Evidence: the runner covers the scope (tests/render/blurgate.mjs:13-15,232-245): every style at the five ladder levels plus its own skill at export scale 1 (0, own, 1 at scale 2), and the generic blocks (camera dslr, phone, film colour/tungsten/bw/highspeed/disposable/instant, scanner colour) at the five levels (0, 0.5, 1 at scale 2); compact digicam and photocopy run as exempt looks. The recorded run (about 190 chart renders) passes the 1.30x edge gate at all of them apart from the listed exemptions.
- Note: Restated 18 Dec: the five-level ladder replaces "skills 0, middle and 1": the runner uses 0, .25, .5, .75 and 1.

**RND-028 · Lo-fi looks bounded and crisp** — *Partly met* (owner: build order: W1 capture-B (VHS, CRT); W4 capture C (retro)) · deduced

- Lo-fi looks the user picks on purpose (2000s digicam, photocopy, VHS, CRT, 90s computer art) may be softer but stay at most 1.60× Clean's edge width and default to the crisp end of their range (digicam lens 0.30, jpeg 0.35, vignette 0.25; VHS wear 0.15, colour bleed 0.3; CRT glow 0.25; 90s computer art resolution 'medium').
- Source: Deduced from U008 (17 Dec); U039 (18 Dec); render defaults design §A: Softness is part of those looks, but the user wants crisp defaults.
- Check: Exempt-look gate ≤ 1.60× for shipped looks; data values in DEFAULT_CAPTURE and presets.
- Evidence: the crisp-end values are in the data and asserted: compact digicam lens 0.30, jpeg 0.35, vignette 0.25 (app/src/model/capture.ts:123), VHS wear 0.15 and colourBleed 0.30 (:77), CRT glow 0.25 (:81), retro resolution 'medium' (:93,:142-146); test 'calmer chips and lo-fi looks at their crisp end' (model/__tests__/styleDefaults.test.ts:232) passes. Missing: the bound is not 1.60x: the compact digicam measures 1.86x Clean at export scale 1 and the gate allowance was raised to 1.9x on 18 Dec (LIMITS.edgeExempt, app/src/harness/scenes/blurGate.ts:99), so either lower its lens and jpeg or change the requirement to 1.9x; VHS, CRT and 90s computer art have no shader yet (CAPTURE_PHASE B and C, capture.ts:617-620), so their bound is unmeasured.
- Note: Conflict to settle: the compact digicam measures 1.86x Clean at export scale 1, and the allowance was raised from 1.6x to 1.9x on 18 Dec (`LIMITS.edgeExempt`); lower its lens or keep the new bound.
- Update 22 Dec: VHS, CRT and 90s computer art are now rendered; their edge widths are not gated.

**RND-029 · Depth of field near zero by default** — *Met* (owner: none) · deduced

- Depth of field is never skill-dependent; every default focuses on the card plane, with depthOfField at most 0.03 (0 for flat styles, at most 0.025 for the deep diorama); if a gate fails it is lowered in 0.005 steps, never raised.
- Source: Deduced from U039 (18 Dec); render defaults design §A DOF policy: The diorama's DOF 0.3 focused on the front piece caused 6.4× edge blur and was the main cause of the 'very blurry' default.
- Check: `styleDefaults.test.ts`: every style's default camera has depthOfField ≤ 0.03 and focus 'card'.
- Evidence: depth of field is exactly 0 (stricter than 0.03) with focus 'card' in DEFAULT_CAPTURE, in both camera body presets and in every style at skills 0, 0.25, 0.5, 0.75 and 1 (test 'no depth of field anywhere, the card in focus', app/src/model/__tests__/styleDefaults.test.ts:196-208), and depthOfField is not in SKILL_NUDGES (model/defaultsSkill.ts:63-77), so it never depends on skill.
- Note: Restated 18 Dec: depth of field is exactly 0 in every default, stricter than "at most 0.03".

**RND-030 · Scanner depth blur fixed** — *Met* (owner: none) · deduced

- A scanner capture with depth blur 0 is perfectly sharp (no blur floor), the default scanner depth blur is 0.02, and every style's scanner default is at most 0.02.
- Source: Deduced from U039 (18 Dec); render defaults design §A scanner fix, §B.2: The old formula k = 0.02 + 0.13 d could never reach sharp; default 0.5 gave 5.5× blur.
- Check: scannerBlur(0).kMmPerMm === 0; scannerBlur(0.385) gives k ≈ 0.07 and cap 0.550 mm; styleDefaults test depthBlur ≤ 0.06; `plan.ts` reach uses scannerBlur.
- Evidence: scannerBlur(0) is exactly {0, 0} (app/src/model/capture.ts:180-184), scannerBlur(0.385) gives k = 0.07 and cap 0.550 mm (LEGACY_SCAN_DEPTH_BLUR, :171), and captureReachMm in render/capture/plan.ts reads scannerBlur (tests 'scanner depth blur: 0 is sharp...' and 'render/capture/plan.ts reads the scanner reach through scannerBlur', model/__tests__/styleDefaults.test.ts:210-230; capture.test.ts:111-119). The default is 0.02 (cap 0.029 mm) and every style's scanner is at most 0.02, tighter than the 0.06 the requirement allows.
- Note: Restated 18 Dec: the committed scanner depth-blur default is 0.02, not 0.06.

**RND-031 · Calmer default capture values** — *Met* (owner: none) · deduced

- Default capture settings are calmer: camera glow 0.15, lens 0.10, noise 0.20, vignette 0.20; phone processing 0.25 and low-light 0.10; film grain 0.45 (stocks lowered, tungsten halation 0.35, disposable vignette 0.45); scanner sharpening 0.2, dust 0.10, noise 0.15.
- Source: Deduced from U039 (18 Dec); render defaults design §B.2: Audit found glow and lens widen edges, noise reduction erases texture and film grain was too high.
- Check: Values in `model/capture.ts`; captureDefaults(middle skill) deep-equals DEFAULT_CAPTURE.
- Evidence: DEFAULT_CAPTURE (app/src/model/capture.ts:62-97) holds camera noise 0.20, vignette 0.20, glow 0.15, lens 0.10; phone processing 0.25, lowLight 0.10; film grain 0.45; scanner sharpening 0.2, dust 0.10, noise 0.15; the stocks are lowered (tungsten halation 0.35 at :106, disposable vignette 0.45 at :110). Tests 'captureDefaults(Weekend crafter) deep-equals DEFAULT_CAPTURE' (model/__tests__/defaultsSkill.test.ts:114) and 'calmer chips and lo-fi looks' (styleDefaults.test.ts:232) pass.
- Note: Restated 18 Dec: the committed lens is 0.10 and phone processing 0.25 (not 0.20 and 0.30).

**RND-032 · Diorama keeps a hint of depth** — *Met* (owner: none) · deduced

- Diorama's default capture keeps only a hint of depth: no depth of field (0, focus on the card), noise 0.20, vignette 0.25, glow 0.15, lens 0.10; the depth reads from the shadows only.
- Source: Deduced from U039 (18 Dec); render defaults design §B.3: It measured 6.4× Clean's edge width.
- Check: Blur gates pass for diorama at skills 0, default and 1.
- Evidence: the diorama row (app/src/model/captureStyles.ts:45) is a dslr camera with noise 0.20, vignette 0.25, glow 0.15, lens 0.10, depthOfField 0 and focus 'card'. The old depth of field 0.3 on the front piece (7.16x Clean) now measures 1.06x Clean at its own skill and 1.08x at skill 0 at export scale 1, and 1.10x at scale 2, all inside the 1.30x gate in tests/render/blurgate.mjs; asserted by model/__tests__/styleDefaults.test.ts:207.
- Note: Restated 18 Dec: Diorama uses depth of field 0 and lens 0.10 (not 0.025 and 0.20); the hint of depth now comes from the shadows only.

**RND-033 · Per-style default fixes** — *Met* (owner: none) · deduced

- Per-style default fixes: kindergarten phone processing 0.25 (texture kept); zine uses a colour scan instead of a photocopy (content was lost) and its shapes print as halftone so they no longer vanish; scrapbook, victorian and rustic film grain lowered; silhouette and tissue scanner depth blur 0.02; rustic light unevenness 0.55; matisse and tissue paper texture 0.75.
- Source: Deduced from U039 (18 Dec); render defaults design §B.3, §B.4: Audit found each of these styles unpleasant or blurry untouched.
- Check: Style gallery at scale 1 for all 11 styles reviewed; blur and texture gates pass.
- Evidence: `app/src/model/captureStyles.ts:41-58` (STYLE_CAPTURE_SPEC) holds the fixes: zine is a colour scan with depthBlur 0.02 (was a photocopy), scrapbook film grain 0.4 (was 0.55), victorian 0.35, rustic 0.45, silhouette and tissue scanner depthBlur 0.02, kindergarten phone processing 0.25 (was 0.6, texture kept). `app/src/model/__tests__/styleDefaults.test.ts:153-159` pins rustic unevenness 0.55, matisse and tissue paper texture 0.75 and zine shapes printing as halftone (`styles.ts:197`); `capture.test.ts` pins zine as a colour scan. The blur gate (`app/tests/render/blurgate.mjs`) passes 11 styles x 5 ladder levels apart from the three recorded exemptions, texture ratio stays at or above 0.80.
- Note: Restated 18 Dec: silhouette and tissue scans use depthBlur 0.02 (not 0.06) and kindergarten phone processing is 0.25 (not 0.30). Replaces RND-111 (zine colour scan).

**RND-034 · VHS and CRT default to the crisp end** — *Partly met* (owner: build order: W1 capture B) · deduced
- Note: Checked 18 Dec: CAPTURE_PHASE marks vhs and crt as phase B (capture.ts:617). Build plan D21 names the numbers capture B must keep.

- VHS and CRT capture looks default to the crisp end of their plausible range: Standard (SP) tape speed, luma edge rise toward 1 px at 720, chroma smear toward 16 px, sharpening on, low glow and a sharp CRT beam.
- Source: Deduced from U006 (17 Dec); U039 (18 Dec); build order: build_plan D21 blur policy; build order: wave-1 capture-B brief amendment 1: User: anything but a very subtle blur is a poor default.
- Check: Default VHS/CRT renders reviewed; chosen defaults listed in the capture-B hand-over.
- Evidence: `app/src/model/capture.ts:76-83` (DEFAULT_CAPTURE) sets VHS tape 'SP', sharpening 0.4, wear 0.15 (was 0.30), colourBleed 0.30 (was 0.50) and CRT glow 0.25 (was 0.40); `styleDefaults.test.ts:232-238` pins these numbers. Missing: there is no VHS or CRT render stage in `app/src/render` yet (only the model and plan code), so the luma edge rise toward 1 px at 720, the chroma smear toward 16 px and the sharp CRT beam cannot be reviewed or measured. Closes when W1 capture B builds the stages and lists the chosen defaults in its hand-over, with the lo-fi looks inside the 1.60 x Clean exempt bound of `blurgate.mjs`.
- Update 22 Dec: the VHS and CRT render stages now exist (`render/shaders/screenLook.ts`); what is missing is a review of the default renders.

**RND-035 · Capture chip presets are absolute** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: No test picks one chip at skill 0 and at skill 1 side by side; absoluteness is guaranteed by construction plus the read-site test.

- Capture chip presets (film stocks, camera bodies) are absolute: picking a chip always gives the same values whatever the skill.
- Source: Deduced from render defaults design §B.2: A preset that changed with skill would be confusing.
- Check: Picking a chip at skill 0 and 1 gives identical values.
- Evidence: `app/src/model/capture.ts:104-125` (FILM_STOCK_PRESETS and CAMERA_BODY_PRESETS) are static records marked ABSOLUTE; the chip picker applies them directly (`app/src/ui/panels/scene/captureUi.ts:234`) and reads no skill. `styleDefaults.test.ts:320-329` shows only model/captureStyles.ts, defaultsSkill.ts and factory.ts read the defaults skill, and `styleDefaults.test.ts:232-238` pins the calmer chip values.

**RND-036 · Skill-nudged defaults through one seam** — *Met* (owner: none) · deduced

- New-card defaults read skill through one seam function (defaultsSkill): today it returns the style's default skill, later the mixer's overall skill, and the per-style default skills equal the mixer's style masters so untouched cards do not change when the mixer lands.
- Source: Deduced from U039 (18 Dec); render defaults design §C; build-order decision 12; build order: build_plan D21: 'A bit skill dependent' needs one read point that the mixer can take over.
- Check: `defaultsSkill.test.ts`: values, fallback, clamp and rounding.
- Evidence: `app/src/model/defaultsSkill.ts:35-38` is the one seam (`defaultsSkill`), returning the style's own ladder skill from `STYLE_SKILL` (`app/src/model/styleIds.ts:38`), clamped and rounded, with the default style for unknown ids and a reserved `maker` argument that is ignored today. `app/src/model/__tests__/defaultsSkill.test.ts:45-56` checks values, fallback, clamp and rounding; `styleDefaults.test.ts:320-329` checks it is read only in factory.ts and captureStyles.ts. Vitest run on these files: 86 passed.
- Note: Checked 18 Dec: The mixer takeover (body becomes readMakerSkill) is build order W3 model-mixer S0c; it is not built, so 'untouched cards do not change when the mixer lands' is only a constraint on that role today.

**RND-037 · Skill nudges only camera values** — *Met* (owner: none) · deduced

- Skill nudges only Camera-section capture values, within clamps: lower skill gives a cheaper, more careless camera (more noise, vignette, glow, lens softness, phone processing, film grain, scanner dust), higher skill a cleaner one, and every value stays inside the blur gates at every skill.
- Source: Deduced from U039 (18 Dec); render defaults design §C: 'A bit skill dependent' without adding blur.
- Check: `defaultsSkill.test.ts`: every NUDGES value within its clamp on the 0.01 grid; e.g. generic camera noise 0.30 / 0.25 / 0.20 / 0.15 / 0.10 at Daycare / Kindergarten / Weekend crafter / Master paper artist / God-like (test 'every generic value at the five levels').
- Evidence: `app/src/model/defaultsSkill.ts:63-77` (SKILL_NUDGES, slope and clamp per field) and `defaultsSkill.test.ts:94-135` check every value at the five ladder levels, every value on the 0.01 grid inside its clamp, and monotone (lower skill is never cleaner): generic camera noise is 0.30 / 0.25 / 0.20 / 0.15 / 0.10 at Daycare / Kindergarten / Weekend crafter / Master paper artist / God-like. The per-style rows are in `defaultsSkill.test.ts:155-262`. The blur gate run covered 11 styles x 5 ladder levels with no blur failures outside the recorded exemptions.
- Note: Restated 18 Dec: the nudge table is 0.30 / 0.20 / 0.10 (not 0.32 / 0.20 / 0.12).

**RND-038 · Defaults that never follow skill** — *Met* (owner: none) · deduced

- Depth of field, focus, scanner depth blur, flash, lights, room, mood, table and paper look are not skill-dependent defaults (style-only); cut, glue and placing are the mixer's job.
- Source: Deduced from render defaults design §C: Keeps presets and section comparisons stable and avoids overlap with the mixer.
- Check: defaultsSkill nudges list contains only camera-section fields.
- Evidence: `app/src/model/defaultsSkill.ts:43-77`: the 13 nudged fields are all capture-block fields (camera, phone, film, scanner, clean noise/vignette/glow/lens/processing/grain/dust); depth of field, focus, scanner depth blur, flash, halation, fade, format, stock, sharpening and white balance are not in the list. `defaultsSkill.test.ts:264-277` asserts those fixed fields are identical at every skill on the 0.01 grid for every style and for the generic blocks. Lights, room, mood, table and paper are style data (`sceneData.ts`) and never take skill.

**RND-039 · When skill defaults are applied** — *Met* (owner: none) · deduced

- Skill-dependent defaults are applied only when a card is created, when the style is switched and the camera is still the style's, and on 'Camera to style'/'Scene to style'; nothing reads skill at render time.
- Source: Deduced from U039 (18 Dec); render defaults design §C: Defaults must never overwrite the user's choices.
- Check: Code review: only createProject, applyStyle and resetScene call styleScene with defaultsSkill.
- Evidence: Skill is read only in `app/src/model/factory.ts:71` (createProject), `:123` (styleScene, which the 'Camera to style' and 'Scene to style' reset calls) and `:148-149` (applyStyle), plus the compare in `captureStyles.ts:106,130`. `styleDefaults.test.ts:320-329` fails if any other source file calls `defaultsSkill(`; `:296-318` checks a style switch follows an untouched camera and 'Camera to style' restores the style capture. Nothing reads skill at render time.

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
- Evidence: A kit Switch is the first control in the viewport strip (`app/src/ui/viewport/ViewControls.tsx:28`, `renderSwitchProps` :15) and flips `ui.renderOn` through `setRenderView` (`app/src/ui/menus/actions.ts:212-219`); `Engine.setRenderOn` (`app/src/engine/Engine.ts:321`) draws `workingView(project)` when off (`Engine.ts:406`). Tests: `app/src/ui/panels/__tests__/renderView.test.ts:80-105,179-217` (toggle, controls wiring) and `app/src/engine/__tests__/workingView.test.ts:207-290` (off draws the working view, on draws the project). Screenshots of the switch on and off were taken (gate G20).

**RND-042 · Render switch is a UI preference** — *Met* (owner: none) · deduced

- The render on/off switch lives in the viewport controls and is a UI preference that is not saved in the card.
- Source: Deduced from U039 (18 Dec); build-order decision 12; build order: build_plan D21: Turning render off is a working-view choice, not part of the card.
- Check: Toggle in ViewControls; saving and reopening a card does not change the switch.
- Evidence: The switch lives in `ViewControls.tsx:28`; `ui.renderOn` is session UI state in `app/src/state/store.ts:55,143` and is not in the project. `renderView.test.ts:72-77` checks the saved project JSON has no renderOn; `setProject` (store.ts) never touches `ui`, so opening or reopening a card leaves the switch alone.
- Note: Checked 18 Dec: The physical-UI design restyles the switch later (L1-L3), not a gap.

**RND-043 · Render switch default and memory** — *Met* (owner: owner decision (OPEN_QUESTIONS Render-D2)) · deduced

- The render switch defaults to on, is remembered between sessions like the UI theme, can be overridden with ?render=0|1 for tests (not remembered), is not saved in the card and adds no undo history entry.
- Source: Deduced from U039 (18 Dec); render defaults design §D: It is a working-view preference, not part of the card.
- Check: `renderView.test.ts`: default true, localStorage persistence, URL override, no history entry, project untouched.
- Evidence: Working: it defaults to on, `?render=0|1` overrides it and is read once at store creation (`store.ts:117-120`), it is never written into the card, and a toggle adds no undo entry; `renderView.test.ts:47-78` (default true, URL override) and `:80-105` (no history entry, project untouched) pass. Fixed 20 Dec: it is remembered in one localStorage key (`gluesday.renderView` '1'/'0', written by `setUi` in `store.ts`, read once by `initialRenderOn`; ?render=0|1 still wins, a fresh browser starts on); test `renderView.test.ts` 'RND-043'. Risk (final design F11): a stored 'off' opens the next session flat.
- Note: Implemented as the requirement says (remembered like the UI theme); the owner may still revisit the F11 concern (Render-D2).

**RND-044 · What render-off shows and drops** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: Render off still shows the app's own desk and the card's drop shadow (editor chrome, final design D.3 note).

- With render off, the viewport shows the card as made under plain work light: pieces, cuts, margins, paper types and print simulation, glue, tape, lifted edges, elevation, contact shadows, card texture and handling marks stay; the camera/film/phone/scanner effects, depth of field, glow, grain, noise, vignette, lens, flash, lighting rig, room environment, reflections, mood grade, white balance and table are dropped.
- Source: Deduced from U039 (18 Dec); render defaults design §D: Defines what 'render mode off' means.
- Check: `workingView.test.ts`; screenshots render off for cutglue and diorama.
- Evidence: `app/src/engine/workingView.ts:17-79` builds the working view: layers, background and every card field stay by identity (pieces, cuts, margins, paper types, glue, tape, lifted edges, elevation, contact shadows), the card's `paperTexture` and `handling` are kept, and the capture becomes Clean with no vignette or grain, the lighting a fixed plain-room lamp, no table. `workingView.test.ts:97-157` checks Clean/no table/no print border/no scanner lamp/no flash/no photographer and that paper texture and handling survive; `:73-81` checks every other project field is identical. Render-off screenshots of Cut & Glue and Diorama were taken (G20).

**RND-045 · Render-off work light** — *Met* (owner: none) · deduced

- The render-off work light is a fixed neutral studio light (azimuth 120°, elevation 55°, 5500 K, neutral white balance, no fills, plain environment, no photographer).
- Source: Deduced from render defaults design §D: Stable, neutral working view.
- Check: WORK_LIGHTING frozen constant; no flash or scanner lamp.
- Evidence: `workingView.ts:30-53`: WORK_LIGHT_KELVIN 5500 and WORK_LIGHTING, one deep-frozen constant (azimuth 120, elevation 55, intensity 1, softness 0.75, ambient 0.5, grade 0, no fills, environment 'plain', no photographer, auto white balance). `workingView.test.ts:159-193` asserts exactly these values and that it stays frozen and unchanged by building views; `:135-144` asserts no scanner lamp and no flash.

**RND-046 · Exports always use the full render** — *Met* (owner: none) · deduced
- Note: Checked 18 Dec: In the dev server the first export after page load can differ by 1 level on at most 0.5 % of pixels (same class of variance as before the change); the gate accepts that jitter.

- Exports, the Export dialog preview and saved-file thumbnails always use the full render; turning render off never changes exported pixels.
- Source: Deduced from U039 (18 Dec); render defaults design §D: Render off is only a working view.
- Check: exportPng pixels identical with render on and off.
- Evidence: `Engine.exportPng` (`Engine.ts:527`) always renders `this.project`; the Export dialog preview and export (`app/src/ui/dialogs/ExportDialog.tsx:61,84`) and the saved-file thumbnail (`app/src/project/io.ts:173`) all go through it. `workingView.test.ts:292-317` checks exportPng uses the full project with the view on, off and on again. Gate G16 (`app/tests/render/blurgate.mjs:725-755`): export sha256 identical on, off and on again for the default and Diorama demo cards in 2 of 2 build runs (default 7dcc987e..., Diorama 17584ab3...).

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
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx:575-585` (RenderOffNote, shown at :634 while off) is a slim note with a 'Turn render view on' button that calls `setRenderView(true)`; every control stays visible. `app/src/ui/panels/scene/sceneOps.ts` `editScene` turns the view back on after any scene edit with the status 'Render view turned on to show your change', except Paper edits. `renderView.test.ts:115-175` covers light, camera and reset edits turning it on, Paper edits not, no-op edits not, and Ctrl+Z undoing only the edit; opening the tab does nothing. The note was screenshotted (G20).
- Note: Restated 18 Dec: the button and the note use the words "Render view" (for example "Turn render view on").

**RND-049 · Render switch placement and R key** — *Met* (owner: none) · deduced

- The render switch is a 'Render' switch first in the viewport controls (with a tooltip explaining on/off and that exports always use the render), a checked 'Show render' item in the View menu and the viewport context menu, and the plain R key (ignored while typing, with a dialog open or with modifier keys).
- Source: Deduced from U039 (18 Dec); render defaults design §D Controls: Makes the toggle easy to find and fast to use.
- Check: `renderView.test.ts` R-key tests; screenshots of the switch on and off.
- Evidence: A 'Render' switch is first in the strip with the tooltip RENDER_SWITCH_HINT (`ViewControls.tsx:11-17,28`); a checked 'Render view' item with accelerator R sits in the View menu (`app/src/ui/menus/MenuBar.tsx:114`) and the viewport context menu (`app/src/ui/viewport/ContextMenu.tsx:150`) via `renderViewMenuItem` (`actions.ts:225`); the plain R key is handled in `app/src/ui/viewport/shortcuts.ts:177-179`. `renderView.test.ts:179-217` (wiring, switch first) and `:259-330` (R toggles; ignored with Ctrl, Meta, Alt or Shift, while typing, with a dialog open, or on key repeat).
- Note: Checked 18 Dec: Final name is 'Render view', not 'Show render'.

**RND-050 · Render toggle status message** — *Met* (owner: none) · deduced

- Toggling render shows a status message: 'Render off: plain work light (R turns it back on)' or 'Render on'.
- Source: Deduced from render defaults design §D: Feedback for an easy-to-hit shortcut.
- Check: Status bar text after toggling.
- Evidence: `app/src/ui/menus/actions.ts:205-219` sets the status text on every toggle: 'Render view off: plain work light (R turns it back on)' and 'Render view on'. `renderView.test.ts:81-105` and `:275-284` assert both texts for the menu, the switch and the R key; setting the same state again writes no status (`:107-112`).
- Note: Restated 18 Dec: the status texts read "Render view off: plain work light (R turns it back on)" and "Render view on".

**RND-051 · Subtly non-uniform lighting** — *Met* · user

- Lighting across the card is not completely uniform, and the variation is subtle.
- Source: U003, 17 Dec.
- Check: A plain card shows a gentle falloff or gradient in light, without obvious hot spots.
- Evidence: `app/src/model/scene.ts` falloffCap (unevenness cap); `app/src/render/__tests__/light.test.ts:160` '&lt;id>: flat-white range within the unevenness cap'; `app/src/model/__tests__/sceneContract.test.ts:128` 'cardUnevenness of every preset on a 5x7 card is subtle and inside the cap'.

**RND-052 · Light unevenness capped by the kind of light** — *Met* · deduced

- Light unevenness is smooth and its range across the card is at most the main light's cap × the Unevenness setting: candle 50 %, lamp, fire and fairy lights 25 %, window 25 %, softbox and sun 15 % (owner U071; window raised from 15 to 25 % by the owner on 22 Dec), with a photographer-style falloff of 2-3.5 % near the edges.
- Source: Deduced from paper design plan §2; paper design review checklist; work log 4 §5 (design findings): Serves U003 ('very subtle non uniform light').
- Check: Flat-white luminance map per preset.
- Evidence: `app/src/model/sceneData.ts` FALLOFF_CAP and WINDOW_CAP, `model/scene.ts` falloffCap; test '<preset>: flat-white range within the unevenness cap, == 2 x cardUnevenness' for every preset (`render/__tests__/light.test.ts`), and the preset caps in `model/__tests__/scene.test.ts` and `sceneContract.test.ts`.
- Note: Research later found real falloff larger (see next item); reconcile with 'subtle'. Replaces: RND-053 (physical light falloff per light kind).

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
- Evidence: `app/src/model/sceneData.ts:26` MAX_FILLS = 3; `app/src/model/__tests__/scene.test.ts:103` 'addFill caps at 3 extra lights'; `app/src/ui/panels/scene/ScenePanel.tsx` (Lights section, max lights).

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
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx` Direction, Height, Distance (light pad).

**RND-060 · Up to two coloured shadows** — *Partly met* (owner: build order: W5/W6 render-realism) · deduced

- Up to 2 coloured shadows are allowed, for example a bluish key shadow under a warm lamp lowering b\* by 3-8.
- Source: Deduced from paper design plan §2: Serves U004 (colour temperatures).
- Check: Shadow colour measurement under the Christmas preset.
- Evidence: `app/src/model/types.ts:339` (one fill may take the second shadow slot); `app/src/render/Renderer.ts:880-885` (shadow slots); `app/src/render/__tests__/light.test.ts:193` 'shadow slots: key + the first fill that casts; tints are per-channel fractions'. Missing: No measurement that the key shadow under the Christmas preset lowers b\* by 3-8 (assigned 18 Dec to the W5/W6 render-realism roles).

**RND-061 · One source size sets shadow and highlight** — *Planned* (owner: build order) · deduced

- Each light has one physical source size that sets both its shadow penumbra and its highlight (candle about 6 mm radius, fairy bulb about 3 mm, flash its own size; lamp, window, softbox and fire from distance and softness); shadows are not made sharper than about 2.3° full angle unless the source really is tiny, and the penumbra floor is 0.04 mm.
- Source: Deduced from U004 (17 Dec); U024 (18 Dec); `RENDER_REALISM.md` §1 item 2, §2 (light-size table), §5 R-02; insights_render R-02 (research notes, not in repo); build order: build_plan D15 R-02; work log 7 §5 (mechresearch top 10, item 4): Today shadows are 0.6-0.8× as soft as the highlights imply; shadows sharper than about 1.5° read as fake (Rademacher 2001).
- Check: `light.test.ts`: for every light kind tan(u_lShp.x) equals sPar within 1e-6; RG3 and RG6.
- Evidence: build order W3 rc S1 R-02 (`shadow.ts:116` floor 0.12 -> 0.04 mm); W6 render-realism-b (source size in `light.ts`); gates RG3, RG6. No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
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
- Evidence: build order W3 rc S1 R-07 (one-sided AO, colour bounce); W6 render-realism-b R-01 (RG2). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- Note: Needs one coarse u_albedo tap in SHADOW_FS within the 70 ms ledger. Replaces: `RENDERING.md` §6.3 ambient lobe 'strength 0.1-0.3, all-round'.

**RND-067 · Shadow recovery beside steps** — *Planned* (owner: build order) · deduced

- Outside an edge on the shadow side, shadow recovers to 50 % at about 1.5 mm and 90 % at about 3 mm (±30 %) for a matched step height, with no hard outer edge.
- Source: Deduced from `RENDER_REALISM.md` §6 RG3; insights_render R-01, R-02, R-07 (research notes, not in repo): Today the shadow is a plateau with a 0.17-0.25 mm hard edge.
- Check: RG3 on 16 ground-truth photos (estimate the photo's step height first).
- Evidence: build order W3 rc S1 R-02 floor and R-07; W6 render-realism-b R-02 source size (RG3). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

**RND-068 · Glued flat pieces cast almost no shadow** — *Designed* (owner: build order) · deduced

- Fully glued flat pieces cast almost no shadow (a 0.1-0.3 mm dark hairline where one overlaps another); hinged or tacked pieces show a 1-2 mm grey band; loose or lifted pieces cast soft shadows of 1-3 mm (curled corners 3-15 mm) that grow with lift.
- Source: Deduced from `references/01-scissors-cuts/NOTES.md` §1a (contact shadow by attachment); `references/16-paper-on-tables-lighting/NOTES.md` §2 item 6; `references/03-torn-edges/NOTES.md` §1.9: The default Cut & Glue style glues pieces flat (U040); heavy drop shadows would read as 2.5D.
- Check: Harness: flat-glued, hinged and lifted pieces under a 42° key; shadow widths in these ranges.
- Evidence: render-contact design (design notes, not in repo), gates G2/G15; build order rc S1 (W3) / rc S2c (W6). Missing: Not built; no harness for glued/hinged/lifted shadow widths yet. Refinement (lane E1, 19 Dec): the Cut & Glue default now has a faint one-sided edge shadow (Edge shadow 0.7, ring-only foot 0.1 mm thick printer 5.4%, cardstock 12.7% darker at 0.05 mm, gone by about 1 mm on the lit side), set against the REAL glued-flat references where only a faint rim shows; the design K of 0.85 read as 2 to 3 times the real hairline, so the default was lowered. The cast shadow itself (this requirement's width ranges by attachment) is unchanged.

**RND-069 · Foam-raised pieces cast offset shadows** — *Partly met* (owner: build order) · deduced

- Foam-raised pieces (1-3 mm pads) cast an offset shadow of about gap × tan(light angle from vertical) (1-3 mm at 45°, 3-10 mm at grazing) with a penumbra of 0.05-1.1 mm set by the light's source size, and show no ridge.
- Source: Deduced from `references/22-layer-contact-glue-soak/NOTES.md` §1 (foam row); `RENDER_REALISM.md` §4 scale table (penumbra foam 3 mm): Foam pads are one of the glues listed in the architecture; numbers from real photos and geometry.
- Check: Harness: 3 mm foam under candle vs lamp; offset and penumbra in range.
- Evidence: `app/src/engine/Engine.ts` effectiveElevationMm (foam pads raise elevation). Missing: Penumbra from the light's source size (R-02, W3 rc S1 / W6 render-realism-b).

**RND-070 · Seeded micro-tilt per piece** — *Planned* (owner: build order) · deduced

- Each glued flat piece gets a seeded micro-tilt on its shading normal (δ = min(|N(0, 1°)|, 3°), uniform azimuth, seeded by piece id), giving 1-6 % tone spread between adjacent same-paper pieces under a 42° key; shadows are unchanged.
- Source: Deduced from `RENDER_REALISM.md` §1 item 3, §5 R-11, §6 RG17; insights_render R-11 (research notes, not in repo); build order D15: R-11 W3 (design notes, not in repo): Real glued pieces are never perfectly coplanar; glossy glints need tilt.
- Check: RG17: 1-6 % coplanar tone spread on 16/stack ground truth (26 % is an upper bound).
- Evidence: build order W3 rc S1 R-11 micro-tilt (`piece.ts` u_tilt + CPU, RG17); no u_tilt in `app/src` today. No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- Note: How much of the photo's spread is tilt vs curl is open (RENDER_REALISM Q8).

**RND-071 · Glints from micro-tilted facets** — *Planned* (owner: build order) · deduced

- Specular glints on paper come from micro-tilt of the sheet, not a flat mirror.
- Source: Deduced from U024 (18 Dec); build-order decision 10; build order: build_plan D15 R-11; work log 7 §5 (mechresearch top 10, item 8): Research insight: glints need micro-tilt.
- Check: Gates RG17, RG6.
- Evidence: build order W3 rc S1 R-11 (RG17, RG6). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

**RND-072 · Glossy pieces can catch lamp glints** — *Planned* (owner: build order) · deduced

- Glossy pieces can show lamp glints: in the Kitchen preset with the lamp azimuth along a card diagonal, a glossy-photo piece at the corner toward the lamp shows ≥0.1 % clipped pixels, and in other presets zenith reflections modulate glossy pieces by ≥10 % luminance.
- Source: Deduced from `RENDER_REALISM.md` §1 item 3, §6 RG6; insights_render R-11, R-14 (research notes, not in repo): Missing glints are mostly geometry: the camera sits 305 mm above a 5×7 card so lamps mirror off the card.
- Check: RG6 against 16/postcard-photo-print glossy ground truth.
- Evidence: build order W3 rc S1 R-11; W5 render-realism-a R-14 room zenith (RG6, RG7). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- Note: An oblique camera (R-23) is deferred.

**RND-073 · Highlights do not shimmer** — *Planned* (owner: build order) · deduced

- Highlights do not shimmer: frame-to-frame highlight flicker on a moving glossy bevel stays ≤2 % luma (geometric specular anti-aliasing).
- Source: Deduced from `RENDER_REALISM.md` §3.10, §5 R-12, §6 RG19; insights_render R-12 (research notes, not in repo): Needed once pieces move (curls, animations, micro-tilt).
- Check: RG19 on an animation capture.
- Evidence: build order W5 render-realism-a R-12 specular AA in `rig.ts` (RG19); no specular AA in the rig today. No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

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

- The environment offers 9 procedural rooms plus plain, baked to a 256² hemi-octahedral map with SH9 lighting; no HDRI files are downloaded (an optional later phase needs the user's permission).
- Source: Deduced from paper design plan §3; paper design hdri recommendation; work log 4 §5; work log 5 §3; work log 3 standing constraints; work log 4 §7: Serves U004 (skybox environment) within the offline/local and download-permission rules.
- Check: Environment bake test; no network fetch for environments.
- Evidence: `app/src/model/sceneData.ts` ENVIRONMENTS (9 procedural rooms + plain); test 'cover every non-plain environment of the model, each with sane data' (`render/__tests__/environment.test.ts`); `app/src/render/environment.ts` ENV_RES = 256, no fetch of image files.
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
- Evidence: `app/src/model/sceneData.ts:80` ('Christmas warm' chip), :152-193 (presets, Christmas evening :153); `app/src/render/__tests__/light.test.ts:139` 'has the 9 presets'.

**RND-080 · Nine scene presets** — *Met* · deduced

- Nine scene presets: Warm evening (nothing of Christmas; the start of Diorama and Victorian, lead decision: the program is for all occasions), Christmas evening, Cosy fireside, Candlelight, Daylight window, Snowy day, Kitchen table, Studio and Scanner lamp.
- Source: Deduced from work log 5 §3: U004: 'Let's add some choices'.
- Check: Render tab Presets shows the nine, with thumbnails.
- Evidence: `app/src/render/__tests__/light.test.ts:139` 'has the 9 presets'; `app/src/model/sceneData.ts:152-193`.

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
- Evidence: The Christmas evening preset is at model/sceneData.ts:153-157: main lamp 2800 K, ambient 0.32, unevenness 0.6, grade 0.5 (the Christmas warm chip, calibrated to b* 9.6 on white paper at 0.5, environment.test.ts:165-188), and auto white balance is on (sceneData.ts:196-203). Diorama and Victorian use it with ambient 0.35 and 0.4 (STYLE_SCENES :213, :218). Missing: ambient is 0.32 against the stated 2-5 %, the lamp is 2800 K not 2700, and nobody measured paper R/B or background luma under the preset (no test or script does). The render-defaults job was asked to decide and record the ambient value and recorded nothing.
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
- Evidence: `app/src/ui/panels/RightPanel.tsx` (the tab with id 'scene', labelled 'Light'; see RND-088).
- Note: Scope widened by U006.

**RND-087 · All environment settings in that tab** — *Met* · user

- The Render environment tab holds all environment-related settings: lights, environment or skybox, table, mood presets and capture modes.
- Source: U004, 17 Dec; U006, 17 Dec (also: standing-rules note render-environment-scope). 'the render environment tab should be for adjusting all the related environment stuff'.
- Check: Every lighting, environment, table and capture control is in that tab, not in the Style panel.
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx` (sections); `app/src/ui/panels/StylePanel.tsx:153-158` (pointer to the Render tab).
- Note: Refines U004's tab.

**RND-088 · Tab labelled Light** — *Met* · deduced

- The render settings tab is labelled 'Light' (title 'Light, camera and table: …'); there is no 'Render environment' heading.
- Source: Deduced from work log 4 §7 (design decisions); work log 5 §3: A short tab label that fits; the heading matches the user's wording (U004, U006).
- Check: Screenshot of the right panel tabs.
- Evidence: `app/src/ui/panels/RightPanel.tsx` (tab id 'scene', label 'Light'); test "is labelled 'Light'" (`ui/panels/__tests__/lightTab.test.ts`). Owner, 22 Dec: "Yes, call it Light" (docs/BACKLOG.md).
- Note: Replaces: RND-089 (Render tab named Scene).

**RND-090 · Render tab sections** — *Met* · deduced

- The render settings tab ('Light', RND-088) has sections Presets (9), Mood (grade chips, white balance, exposure), Camera and table, Lights (light pad, Kelvin slider, evenness), Paper (Paper texture 0-2, Handling marks 0-1) and Room, in that order.
- Source: Deduced from paper design brief_ui; paper design plan §4; work log 5 §3: Serves U004 and U006 ('a tab for the environment').
- Check: UI screenshot lists every section.
- Evidence: test 'Presets, Mood, Camera, Lights, Paper, Room' (`ui/panels/__tests__/sceneOrder.test.tsx`); test 'has the 9 presets' (`render/__tests__/light.test.ts`); tab label test in `ui/panels/__tests__/lightTab.test.ts`; `app/src/ui/panels/scene/ScenePanel.tsx`.
- Note: The design called it 'Scene'; it is now the Render tab. The capture design places capture modes in Camera.

**RND-091 · Camera settings grouped apart from room** — *Partly met* (owner: build order) · deduced

- In the scene panel, camera (photographer) settings are grouped separately from room settings.
- Source: Deduced from U006 (17 Dec); build order: build_plan D14 A-3: The render environment tab holds both; grouping makes it readable.
- Check: ScenePanel screenshot shows separate camera and room groups.
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx` (Photographer toggle sits in Room). Missing: Split of photographer and camera rows (capture-B A-3, W1).

**RND-092 · Render tab undo steps** — *Met* · deduced

- In the render tab a preset is one undo step, a light-pad drag is one step, and slider changes coalesce within 1.2 s.
- Source: Deduced from paper design brief_ui: Serves U004 with U015 (clean history).
- Check: History panel after each action.
- Evidence: `app/src/ui/panels/__tests__/sceneOps.test.ts:43-67` (preset one step, light pad drag one step, slider coalesce); `app/src/state/store.ts` (1200 ms coalesce).

**RND-093 · Render settings follow style per section** — *Met* · deduced

- Render settings follow the card style section by section unless the user changed that section, and scanner mode disables Lights and Room with a banner.
- Source: Deduced from paper design brief_ui: Serves U001 (style swap) and U006.
- Check: Style switch keeps edited sections; scan mode banner.
- Evidence: `app/src/ui/panels/__tests__/sceneOps.test.ts:136-166, :343`.

**RND-094 · Film capture with heavy grain** — *Met* · user

- A capture mode simulates film with heavy grain.
- Source: U006, 17 Dec. The user wrote 'carpeting the image': capturing the image.
- Check: Picking the film capture mode shows visible film grain and film colour.
- Evidence: `app/src/render/capture/caps.ts:16-20` (film colour, tungsten, bw, highspeed, disposable, instant); `app/src/render/__tests__/captureChain.test.ts:227` 'Lots of grain: k = ... = 138 at 1920'.

**RND-095 · VHS capture** — *Met* (owner: build order) · user

- A capture mode simulates VHS video.
- Source: U006, 17 Dec.
- Check: Picking VHS shows tape artefacts (chroma bleed, noise, tracking).
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Shipped in `render/capture/caps.ts`, drawn by `render/shaders/screenLook.ts` (viewport and export); tests `render/__tests__/{screenLook,osd}.test.ts`. Approved by the owner 22 Dec; open in the backlog: the date stamp is too large at the default.
- Note: Soft looks must use the crisper end of their range (U039).
- Built 21 Dec (seen: yes, 21 Dec round 3: all four corners at 100 % and 50 %/200 % looked at in the dev server; FOUND and FIXED: a top-right stamp ran into the PLAY marker on a portrait card, and a 200 % stamp was cut off at the frame edge; now the stamp is limited to the frame width inside its margins and a top-right stamp drops below PLAY when it would touch it; was: unseen; tsc, full vitest, compilebench gate ok): the date/time stamp no longer has to cover lettering. `vhs.stampCorner` ('bottom-right' default | 'bottom-left' | 'top-right' | 'top-left') and `vhs.stampScale` (0.5..2, default 1) in `app/src/model/capture.ts` normalizeCapture; placement maths `osdRect` in `app/src/render/capture/osd.ts` mirrored in `app/src/render/shaders/screenLook.ts` (corner code in `u_osdPlay.w`, scale in `u_osdStamp.w`, no new uniform; PLAY stays top-left, a top-left stamp sits below it); UI rows 'Stamp corner' and 'Stamp size' in the VHS More list (`captureUi.ts`). Defaults leave the output unchanged. Tests: `app/src/render/__tests__/osd.test.ts` (stamp corner and size), `app/src/ui/panels/__tests__/captureUi.test.ts` (VHS stamp rows). Also applies to the CRT look fed by a VHS tape (same vhs block).
- Built 20 Dec (viewport only): VHS composite look in the card present pass, a separate lazily compiled program (`app/src/render/shaders/screenLook.ts` PRESENT_LOOK_FS / PRESENT_LOOK_VIEW_FS; uniforms `app/src/render/capture/screenLook.ts`; wired in `Renderer.present`): horizontal chroma smear (4 taps), per-scan-line luma wobble and jitter, tape noise, a tracking bar scaled by the tracking value (smoothstep 0..0.6: at the default 0.05 only a faint trace, strong at 0.5), slight desaturation; 5 taps. Tests `app/src/render/__tests__/screenLook.test.ts`. Seen: headless screenshot of the demo card in VHS mode shows softened colour and line wobble; the first version's bright snow band near y=0.8 is now only a faint trace at the default tracking (20 Dec, after). Export (20 Dec): `Renderer.renderToPixels` runs the same look over the finished whole frame (`lookPixels`, `LOOK_EXPORT_FS`); other modes return the tiles untouched; a frame over the GPU texture limit keeps plain pixels; seen in a headless 0.2x export (desaturated, soft). Missing: the capture chain (vhs is NOT added to SHIPPED_FEATURES: captureRaster would then route vhs/crt to the native 'video' raster in nativeToPixels, which has no video program, and layout framing / tiling would change), no budget numbers (NFR-123). Built 21 Dec (OSD + animation, viewport and export; seen: no, not looked at in a screenshot yet): the camcorder on-screen display is part of the look program, not of PRESENT_FS / piece.ts. `app/src/render/capture/osd.ts` (pure CPU) turns the VHS stamp (`vhs.stamp`: DEC 24 1994 NTSC / 24.12.1994 PAL, optional time line, from `stampLines`) and the PLAY marker (`vhs.playOsd`, "> PLAY") into a 128 x 32 RG8 bitmap (R = dots of a built-in 5 x 7 font, G = dark outline), uploaded once per text change (`Renderer.osdTexture`) and read by `lookTap` in all three look programs, so the text smears, jitters and curves with the picture (also on a CRT fed by a tape, signal 'vhs'). Dot = 3/480 of the frame height, 8 dots from the corner; PLAY top-left, stamp bottom-right right-aligned. The date stamp control already existed in the Capture section (Date stamp, VHS primary); its default stays 1994-12-24 (the [L6] nostalgic default), not today's date. New 'Animate' toggle (`vhs.animate`, More, default off): the look program has a clock `u_lookTime` (tracking bar drifts 0.025 frames/s, jitter and tape noise re-seeded 12 times a second); the clock is 0 unless the look animates, always 0 in `lookPixels` (exports deterministic) and at 0 the shader draws the old still picture. Engine re-presents the last frame every 50 ms only while Animate is on, nothing is being dragged and no render is pending (`Engine.scheduleLookTick`; scene, capture passes and exports do not run for a tick). Tests `app/src/render/__tests__/osd.test.ts` (layout, date formatting, defaults, clock, deterministic export). Not built: a REC dot (no setting asks for it), CRT animation.

**RND-096 · CRT capture** — *Met* (owner: build order) · user

- A capture mode simulates a CRT screen.
- Source: U006, 17 Dec (also: work log 3 §1; work log 4 §7). The user wrote 'vet': read as CRT (keys one off).
- Check: Picking CRT shows scanlines or phosphor mask and screen curvature or glow.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Shipped in `render/capture/caps.ts`, drawn by `render/shaders/screenLook.ts` (viewport and export); tests `render/__tests__/{screenLook,osd}.test.ts`. Approved by the owner 22 Dec.
- Note: Phase B pending.
- Built 20 Dec (viewport only): CRT composite look in the card present pass (same program pair as VHS, u_look = 2): barrel curvature (corners fixed, middle magnified), glow from 4 taps, scan lines (beam fades with brightness, faded out below 1.5 device px per line), RGB aperture-mask triads (faded when sub-pixel), vignette, a faint glass sheen from the reflections value; 5 taps. Tests `app/src/render/__tests__/screenLook.test.ts`. Seen: headless screenshot shows scan lines, curved-corner vignette and dimmed edges. Export (20 Dec): same post pass as VHS in `renderToPixels` (`lookPixels`); seen in a headless 0.2x export (curvature, vignette, glow; scan lines/mask fade out at that size by design). Missing: capture chain (not in SHIPPED_FEATURES, see RND-095), signal 'composite'/'vhs' softening, refreshBand, real room reflections, bezel/rounded glass corners, budget numbers (NFR-123).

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
- Evidence: `app/src/render/capture/caps.ts:16-20` (scanner colour, photocopy); `app/src/model/capture.ts` (scannerBlur).

**RND-100 · 90s computer art look** — *Met* (owner: build order) · user

- Render modes include a 90s computer art look.
- Source: U008, 17 Dec.
- Check: Picking it gives a low-colour, dithered or pixelated early-computer look.
- Evidence: build order W4 capture C (retro); capture pipeline design (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 25 Dec (status Planned to Met, checked in code and git, tests not run): `app/src/render/capture/screenLook.ts` (kind 3), `render/__tests__/screenLookOther.test.ts`.

**RND-101 · Digital render look** — *Met* (owner: build order) · user

- Render modes include a digital (CG) render look.
- Source: U008, 17 Dec.
- Check: Picking it gives a clean computer-rendered look of the paper scene.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Shipped in `render/capture/caps.ts`, drawn by `render/shaders/screenLook.ts` (viewport and export); tests `render/__tests__/{screenLook,osd}.test.ts`. Studio render with backdrop, colour and cleanliness controls; clay and early 3D are not shipped (RND-107, RND-126).

**RND-102 · More capture looks of our choosing** — *Met* · user

- Render modes include further looks of the developer's choosing.
- Source: U008, 17 Dec. 'and whatever else you can think of' (e.g. print/copier, vintage photo processes, pixel art).
- Check: The capture list has more modes than those the user named.
- Evidence: `app/src/render/capture/caps.ts:16-20` (extra looks beyond the user's list: photocopy, compact, tungsten, bw, highspeed, disposable, instant).

**RND-103 · Capture stage replaces the finish pass** — *Met* · deduced

- The capture stage replaces the old finish pass (FINISH_FS retired).
- Source: Deduced from work log 5 §2, §7; work log 8 §2: Capture modes (U006, U008) need their own optical chain.
- Check: FINISH_FS no longer used; capture programs in render/capture.
- Evidence: `app/src/render/Renderer.ts:211` (FINISH_FS retired); `app/src/render/capture/toneLut.ts:9`; `app/src/render/__tests__/captureChain.test.ts:28` 'reproduces the FINISH_FS curves ...'.
- Note: Phase A committed.

**RND-104 · Three capture groups** — *Met* (owner: build order) · deduced

- Capture modes come in three groups: Cameras (camera, phone, film, old photo), Screens and tape (VHS, CRT, 90s computer art) and Copies and renders (scanner, render, clean).
- Source: Deduced from work log 5 §3 (capturefinal): Organises U006 and U008 plus extras.
- Check: Camera section shows the three groups.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Three groups in `ui/panels/scene/captureUi.ts`; all three now have shipped modes (`render/capture/caps.ts`).

**RND-105 · Capture gallery and sub-types** — *Partly met* (owner: build order) · deduced

- Capture modes live in the Render tab's Camera section as a gallery under headings Digital camera (Modern, 2000s digicam), Phone, Film (Colour, Tungsten, Black and white, Lots of grain, Flash snapshot, Instant, Toy), Old photo (Sepia, Cyanotype, Tintype), VHS, CRT (TV, Flat tube, Monitor), 90s computer art (256 colours, 16 colours, Paint program, 1-bit, Pixel art), Clean, Scanner (Colour scan, Photocopy black-and-white and colour) and Digital render (Studio, Clay, Early 3D).
- Source: Deduced from capture design §1-§2; work log 4 §7; work log 5 §3: Serves U006 (film, VHS, CRT, digital, phone, scanner) and U008 (90s computer art, digital render).
- Check: Gallery lists every mode; each renders.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Gallery in `captureUi.ts` / `CaptureGallery.tsx`. Missing: toy camera, clay and early 3D are not shipped (`render/capture/caps.ts`).
- Note: 'vet' in U006 is read as CRT. Phase C pending. Replaces: The earlier capture draft (capturedesign, verdict REVISE).

**RND-106 · Photocopy is a scanner type** — *Met* · deduced

- Scanner offers Colour scan and Photocopy; photocopy is a scanner type and adds copier marks.
- Source: Deduced from work log 4 §7; work log 5 §3, §7: Design decision for U006 'scanner'.
- Check: Scanner tile shows both; photocopy shows marks.
- Evidence: `app/src/render/capture/caps.ts:16-20` (scanner photocopy); `app/src/model/captureStyles.ts` (STYLE_CAPTURE_SPEC).

**RND-107 · Capture modes that are never cut** — *Partly met* (owner: build order) · deduced

- Digital render Studio and Clay, and 90s computer art 256 colours, 16 colours and 1-bit, are never cut from the capture work.
- Source: Deduced from capture design musts: Serves U008 directly.
- Check: These modes ship in phase A.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Shipped in `render/capture/caps.ts`, drawn by `render/shaders/screenLook.ts` (viewport and export); tests `render/__tests__/{screenLook,osd}.test.ts`.  Missing: Studio and 90s computer art 256, 16 and 1-bit ship; Clay does not.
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

- Each style starts new cards with a fitting capture: Kindergarten phone, Zine colour scan, Scrapbook colour film, Rustic tungsten film, Victorian fine film, Diorama and Matisse modern camera, Silhouette and Tissue colour scan, Cartoon clean.
- Source: Deduced from capture design §8 per-style defaults; work log 5 §3, §7: Serves U001 (styles) and U039 (usable defaults).
- Check: New card per style opens with its capture mode.
- Evidence: `app/src/model/captureStyles.ts` (STYLE_CAPTURE_SPEC, STYLE_CAPTURE); test "legacy numbers, zine's colour scan, normalisation fallbacks" (`model/__tests__/capture.test.ts`); `app/src/model/__tests__/capture.test.ts:444` 'a new card of every style carries its STYLE_CAPTURE'.
- Note: Defaults must still pass U039 (at most a very subtle blur). Check against the no-blur defaults rule (U039). The Zine default changed to a colour scan in RND-033.

**RND-112 · 90s art defaults to flat light** — *Met* (owner: build order) · deduced

- 90s computer art defaults to flat light.
- Source: Deduced from work log 5 §3, §7: Design default for the retro look.
- Check: Select the mode: lighting is flat.
- Evidence: `app/src/model/capture.ts` (retro light 'flat' already in the model); build order W4 capture C. Missing: The 90s art mode itself is not built.
- Note: Phase C pending.
- 25 Dec (status Planned to Met, checked in code and git, tests not run): the 90s look uses flat light (`app/src/render/__tests__/lightFlat.test.ts`).

**RND-113 · Capture framing options** — *Partly met* (owner: build order) · deduced

- Framing defaults to the card shape; VHS, CRT and 90s computer art offer a whole 4:3 frame, Instant offers its formats with an off-white border (#F6F5F3), and the export dialog shows the actual output size (for example 2056×3276 for a 5×7 instant).
- Source: Deduced from capture design §6 framing; work log 4 §7 (capture design decisions): Serves U006.
- Check: Export size matches the dialog.
- Evidence: `app/src/ui/panels/scene/captureLayout.ts:62` (instant border #F6F5F3); `app/src/render/__tests__/captureChain.test.ts:293`; `app/src/model/__tests__/capture.test.ts:117` 'layout [L2][L4]: framing, instant border, native grids, OSD'. Missing: Whole-frame (4:3) framing ships in W1 capture-B.
- Note: Phase B pending.
- Update 22 Dec: VHS and CRT now ship, the whole 4:3 frame does not (`render/capture/caps.ts`).

**RND-114 · VHS tile label** — *Met* (owner: build order) · deduced

- The VHS tile is labelled 'VHS tape'.
- Source: Deduced from work log 5 §3, §7: Design open-question default.
- Check: Capture gallery label.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Shipped in `render/capture/caps.ts`, drawn by `render/shaders/screenLook.ts` (viewport and export); tests `render/__tests__/{screenLook,osd}.test.ts`. The tile reads "VHS tape" and is shown.

**RND-115 · Editable date stamps** — *Partly met* (owner: build order) · deduced

- VHS and flash-snapshot modes show date stamps ('DEC 24 1994', ''98 12 24') that can be edited and turned off, are never cropped, and accept only valid dates from 1900 to 2099.
- Source: Deduced from capture design §5 stamps; work log 4 §7; work log 5 §7: Serves U006 (VHS, film).
- Check: Stamp tests including stampTextHeight and invalid dates.
- Evidence: `app/src/model/capture.ts` (stamps, 1900-2099 check); `app/src/ui/panels/scene/CaptureControls.tsx:104-160` (StampRow); `app/src/model/__tests__/capture.test.ts:76` 'stamps [L6]'; `app/src/render/__tests__/captureChain.test.ts:265` 'Flash snapshot: date stamp'. Missing: VHS stamp on screen (W1 capture-B).

**RND-116 · VHS real video grid and OSD** — *Partly met* (owner: build order) · deduced

- VHS capture renders at a real video grid (NTSC 343×480, PAL 411×576; Whole frame 640×480 / 768×576) with a date/time OSD in 12-hour form (12:00 → '12:00 PM', 00:05 → '12:05 AM'); the VHS card-shape view with the date OSD is never cut.
- Source: Deduced from U006 (17 Dec); build order: wave-1 capture-B brief gates, cut order: Concrete VHS look decided in the capture design.
- Check: `capturePlan.test.ts` and `capture.test.ts`.
- Evidence: `app/src/model/__tests__/capture.test.ts:117` (VHS native grid [343, 480], OSD in the model); `app/src/render/__tests__/capturePlan.test.ts:52` (native grids). Missing: VHS rendering (W1 capture-B).
- Update 22 Dec: VHS is now drawn in the card composite with a line count, not on the native 343x480 / 411x576 raster.

**RND-117 · One white-balance control** — *Met* · deduced

- White balance has one control in Mood: Keep my mood (default), Like the real device, or Set by hand; the Camera section only shows a hint when it is not on mood, 'Like the real device' disables Warmth with 'The device decides the colour', and Clean disables the device option.
- Source: Deduced from capture design §4 white balance; work log 4 §7; work log 5 §7: Serves U004/U006: capture modes must not fight the chosen mood.
- Check: UI tests for each WB choice.
- Evidence: `app/src/ui/panels/scene/ScenePanel.tsx` (WB_OPTIONS); `app/src/model/__tests__/capture.test.ts:137` 'white balance [L3]: one control, device opt-in'; `app/src/ui/panels/__tests__/sceneOps.test.ts:329`.

**RND-118 · Phone white-balance reference** — *Planned* (owner: build order) · deduced

- The phone camera's white-balance reference is about 4600 K.
- Source: Deduced from U006 (17 Dec); build order: build_plan D14 A-10: Calibrates the phone capture look.
- Check: DEVICE_WB phone refK ≈ 4600 in `model/capture.ts`.
- Evidence: `app/src/model/capture.ts` (phone refK null today); build order W1 capture-B A-10 (phone refK about 4600). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

**RND-119 · Film grain strength without tiling** — *Partly met* (owner: build order: W1 capture-B (grain.ts); the lead restates the 7/255 bar first (RND-031 tension)) · deduced

- Film grain is in film coordinates without visible tile repeats: 'Lots of grain' uses k 100-140 at 1920 px, and the fit-zoom viewport shows grain SD ≥ 7/255 by default and ≥ 12/255 at grain 1.
- Source: Deduced from capture design §5 grain: Serves U006 (film looks) visibly but without blur.
- Check: Grain SD measurement at fit zoom.
- Evidence: The grain texture tiles and the strength constant is in range: grain.test.ts:42 'tiles seamlessly: texel GRAIN_N wraps to texel 0' (and :24 zero mean, unit sd within 4 %); captureChain.test.ts:227 'Lots of grain: k = 55 x grainScale(0.7) x 1.3 (push 1) = 111 at 1920', asserted between 100 and 140, with grain kept in frame coordinates (:239-241). Missing: nothing measures grain SD at fit zoom (7/255 by default, 12/255 at grain 1). The blur gate records texture only as a ratio to Clean (lowest gated value 0.917, Cut & Glue at skill 1), not as grain SD. The render-defaults job lowered default grain (DEFAULT_CAPTURE film grain 0.45; Cut & Glue defaults to a camera look with noise 0.15, so it has no film grain) without recording a new floor.
- Note: Checked 18 Dec: No build-order owner (build plan 3.2: closed by the finished render-defaults job, which did not add the measurement). The natural home is W1 capture-B (grain.ts, uniforms.ts). The 'by default 7/255' bar probably conflicts with the decision that defaults stay crisp with at most very subtle grain; the owner should restate it before a gate is written. Tension with RND-031 noted.

**RND-120 · Realistic camera noise model** — *Partly met* (owner: build order) · deduced

- Capture noise follows a raw Poisson-Gaussian model through the white-balance gains: its SD falls from shadows to highlights (mid-grey 7.6-8.0/255 at Noise 1), blue is noisiest under tungsten, and chroma grain partly correlates with luma.
- Source: Deduced from U006 (17 Dec); `RENDER_REALISM.md` §2 (noise), §3.12, §5 R-20, §6 RG21; insights_render R-20 (research notes, not in repo); build order D15: R-20 to capture-B W1 (design notes, not in repo); build order: build_plan D15 R-20; build order: wave-1 capture-B brief amendment 3: U006 digital and phone camera capture modes; Foi 2008, Brooks 2019.
- Check: RG21: SD curve monotonically falling; B−G SD > R−G SD under tungsten.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Poisson-Gaussian noise for the camera (`render/capture/native.ts`, `render/shaders/native.ts`, `render/capture/uniforms.ts`). Missing: the RG21 measurements (falling SD curve, blue noisiest under tungsten) are not checked.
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

**RND-124 · An unready capture shows the last frame** — *Partly met* · deduced

- Choosing a capture mode that is not ready shows the last frame with 'Preparing…', never a blank view; grain is baked by the first frame, idle programs compile only when needed, and the app falls back to 8-bit buffers when float targets are missing.
- Source: Deduced from capture design §7 readiness: Serves U006 and U032 (live preview).
- Check: Mode switch test on a cold start.
- Evidence: `app/src/render/Renderer.ts:239, :568` (lastResult), :250-251 (settlePending draft); `app/src/ui/panels/scene/CaptureGallery.tsx:322` ('Preparing...'). Missing (audit 20 Dec): no unit test names lastResult, settlePending or the cold-start mode switch; only the zoom gates `tests/zoom/glide.mjs` and `perf.mjs` touch the last-frame path indirectly, so the 'Mode switch test on a cold start' check does not exist.
- Note: The gallery tile shows 'Preparing'; the viewport draws a draft frame.

**RND-125 · Scanner lamp setup** — *Planned* (owner: build order) · deduced

- The scanner preset uses a one-sided lamp at about 45° perpendicular to the scan axis (softness about 0.25) with ambient about 0.25 and a dark lid, so watercolour paper relief contrast (hp5) is ≥3.5.
- Source: Deduced from U006 (17 Dec); `RENDER_REALISM.md` §1 item 10, §5 R-06, §6 RG10; insights_render R-06 (research notes, not in repo): U006 scanner capture mode; today scanner relief is 20× too low (hp5 0.27-0.31 vs scan 6.7).
- Check: RG10 on the 14/watercolour directional-tooth scan.
- Evidence: build order W5 render-realism-a R-06 scanner preset (`sceneData.ts`, RG10); `app/src/ui/panels/scene/ScenePanel.tsx` (scanner lamp note today). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- Note: Scanner geometry has no verified source (RENDER_REALISM Q5): calibrate on the scan only.

**RND-126 · Clay capture shows shape only** — *Planned* (owner: build order) · deduced

- The Clay capture shows shape only: no wet glue optics and the dry see-through rule, while drape and cockle geometry stay.
- Source: Deduced from contact design §4.4 Clay (F16); contact design open questions O26; build order: build_plan D13 (contact O26): Keeps U008's Digital render Clay readable while U014's geometry still shows.
- Check: Clay render of a wet PVA card: no wet darkening; ridges and cockle visible.
- Evidence: `app/src/model/capture.ts` (clay is a scene override); `app/src/model/__tests__/capture.test.ts:169` '[RV5][RV9] ... clay is a scene override'; build order W4 capture C (O26 clay) / W5 glue-wet. Missing: Clay rendering not built.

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

**RND-129 · No moire; CRT mask visible** — *Partly met* (owner: build order) · deduced

- Capture looks show no moiré from our own sampling at zoom 0.25, 0.5, 1, 2 and 4, and the CRT phosphor mask is visible at 100 % zoom and above on a 1× display.
- Source: Deduced from build order: wave-1 capture-B brief gates: Scanline/mask looks alias easily.
- Check: Zoom sweep screenshots.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Scan lines and nearest upscale fade or stay area-exact below device pixel size (`render/shaders/screenLook*.ts`). Missing: no zoom sweep for moire or CRT mask visibility.

**RND-130 · Capture changes are undoable** — *Met* · deduced

- Capture changes are undoable: one step per drag, per mode chip and per white-balance choice.
- Source: Deduced from capture design §3 undo: Serves U015/U018 for capture.
- Check: History panel after each action.
- Evidence: `app/src/ui/panels/__tests__/sceneOps.test.ts:189` (setCapture one step), :290 (pickCaptureMode), :329 (setWhiteBalance one step).

**RND-174 · Switch between Standard, 3D paper and Ray traced rendering** — *Met* (owner: team/three, team/raytrace) · user

- One app with a render mode switch: Standard, 3D paper (three.js) and Ray traced.
- Source: 21 Dec. "I want a second team to re-create the program using threejs for rendering. Hopefully actually creating in 3D will help."; "Being able to swap between render modes is the best option"; "And I want you to investigate the posibility of rendering the card using ray tracing" (owner; docs/BACKLOG.md).
- Check: Switch modes on the same card.
- Evidence: Running on the three and raytrace branches.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): `app/src/three/`, `app/src/raytrace/`, `engine/__tests__/renderModes.test.ts`.

**RND-175 · A candle behind the card** — *Met* (owner: team/lantern) · user

- A candle can be lit behind the card. The room goes dark, the light comes through the paper as much as that paper really lets through, and it flickers calmly. The default card and light are unchanged while it is out.
- The flame moves a few mm as it flickers, so the light on the card sways with it and each pin hole brightens and dims a little out of step with its neighbours. The flame is a tall narrow body: brightest to the sides, a little less upwards, and the wax shades a broad soft part towards the bottom, with no shape of a candle stick. Whiter near the flame, more orange further out and through more paper, redder when it dips. All small; with reduced motion it stands still in the middle. (Owner, 22 Dec: "Candle light should move slightly in position as the flame flickers"; what "dependent on direction" means was decided for them.)
- Source: U080, U081.
- Check: Light tab, "Candle behind the card". Compare the default card with the candle out against the version before. By candlelight: a crumpled card, a door over a window, a jumping jack, a snowflake.
- Evidence: `app/src/candle/`, `app/src/model/candle.ts`; `app/src/candle/__tests__/candle.test.ts`.

**RND-176 · The first look at the candle is a good one, on thick card too** — *Met* (owner: team/lantern) · deduced

- A card of 200 to 250 g glows warmly around the flame: the paper keeps its own transmittance (0.04), the camera exposes longer (at most 2.5 times). While the card is thick, two buttons stand under the switch: "Cut a window" first, because it looks best, then "Use thinner paper" (one undo step, changes only the sheet of the card). On a dark card, where thin paper would not help, only the window is offered.
- Source: deduced from U081. A dark card and nothing else is no candle light.
- Check: Light the candle on the default card.
- Evidence: `nightExposure` in `app/src/candle/pass.ts`, `makeCardThin` and `startWindow` in `app/src/ui/candle/ops.ts`; `candle.test.ts` ("a thick card").

**RND-177 · One number for what a sheet lets through** — *Met* (owner: team/lantern) · deduced

- The renderers, the foam pads and the candle ask one function (`sheetTransmittance` in `app/src/model/papers.ts`). Foam pads never show through opaque paper and add no light.
- Source: deduced from U080 and the foam pad fix.
- Check: One definition in the code.
- Evidence: `candle.test.ts` ("has one number for what a sheet lets through"); `app/src/glue/__tests__`.

**RND-179 · A plain sheet of paper looks like a real sheet** — *In progress* (owner: team/next-materials) · user

- A bare sheet is not flat and not one even tone: it bows a little, lifts at an edge or corner and has faint slow waves, so light slides over it. Close up, white card and copy paper stay nearly smooth. Each paper type follows real samples.
- Deduced: one shared description of the sheet at rest for Standard, 3D paper and Ray traced; every cut piece is a piece of its own sheet; print and the cut-out kit stay flat; no blur, no added grey noise; the default card still reads as clean and white.
- Source: 22 Dec, U084. Measured first: over areas of 4 mm and up our card varies by 0.3-0.6 % (0.13 % in a ray traced photo), real sheets in photos by roughly 1-3 %, bowing and camera included (docs/research/PAPER_SAMPLES.md).
- Check: a bare card beside a real blank sheet, same crop.
- Deduced: Evenness all the way to the right also evens out the light on the bend (lead decision, 22 Dec; built in bbbca24, 0.3 % left).
- Evidence so far: `app/src/sheet/` and its tests (white card and copy paper in Standard); photos bend in `app/src/raytrace/shape/`. One corner lifts and the outline and shadows follow it; a thumb fold and low ridges give 0.56-1.00 % over 4-20 mm in Standard; light across a default card is at most 20 % (limit 25 %). tests/zoom seams.mjs passes: the one pixel lay outside the visible picture and was already 1 level off. Coloured letters, printed ink and kraft have visible paper structure since 3679df58 (blue letter 0.62 / 0.82 L* at 0.6-2 and 0.2-0.6 mm, was 0.17 / 0.18). Open: specks lean one way close up in Standard; letters calmer in 3D paper; pop-up sheets flat in 3D paper; the eight new papers. 3D paper lies on the same sheet, folding cards bend very gently; glue, ink and glitter end at the lifted corner (`cornerKeep.test.ts`); copy paper lifts under 5 mm. Cut pieces have soft clouds in the colour and a bend that fits their size, and the dark line on their lit edge is gone (`app/src/build/pieceColour.ts`, `imperfections.test.ts`); kraft, coloured, construction and watercolour paper are tuned beside real samples (`app/src/model/papers.ts`, `paperSurfaces.test.ts`). Open: cut letters still look completely even close up; kraft in Standard looks a little like leather; pop-up cards are flat in 3D; full Evenness does not take the light off the bend in 3D paper; the photo shows only 0.30-0.52 % over 4-20 mm.
- 25 Dec: white card, copy paper and watercolour beside real sheets are being worked on there.

**RND-180 · Things on the desk lie on the desk when the view is tilted** — *Built* (owner: team/three-desk) · deduced

- Scraps, balls, wads and handmade sheets keep their place on the table in the tilted view, in 3D paper and live Ray traced, with a contact shadow; the card hides what is behind it. Straight down is unchanged.
- Source: found in review, 22 Dec.
- Evidence: 40239a4; `app/src/desk/top.ts`, `app/src/desk/ui/useTiltedDesk.ts`, `app/src/three/render/desk.ts`, `app/src/desk/__tests__/top.test.ts`. Since 0251f539 both tilted views show the A3 cutting mat of the straight-down view (`app/src/render/workSurface.ts`) or the chosen table, scraps have the same light as straight down, delete animations run in the perspective of the table, and a standing card's shadow falls as far as it reaches (at most 250 mm). Open: a crumpled ball is larger and whiter in flight than when it lies; a slow turn at a steep angle has not been filmed; the pop-up dialog takes 16-17 s before the card stands.

**RND-178 · A ray traced final picture that passes for a photo** — *In progress* (owner: team/next-materials) · user

- The final picture in Ray traced may take ten minutes or more. Paper has thickness, fibres and bends; tape and glue are real bodies; light comes from a believable room and falls on a card lying on a real table, seen through a camera. The view while you work stays fast.
- Source: U083.
- Check: Side by side with real photos of handmade cards at the same size, a fresh viewer cannot quickly say which is the computer picture.
- Evidence so far (light, camera, table): View > Take a photo…; `app/src/raytrace/photo/__tests__/photo.test.ts`, `app/scripts/photo-ui.mjs`, docs/RAYTRACING.md "Taking a photo". A blank white card shows its bow and surface under the low window. Still short of the real macro photo: details of 0.1 mm have about a fifth of its light and dark. Light over a bare white card, lamps and bend together: 24, 21, 10 and 24 % on the four measured cards (limit 25 %); its brightest part 240 to 246 of 255 ("Whiter, like the photo"). Materials: dried glue shows by its shine, glitter glue is red from the side, torn bands are felted, tape has straight sides, white card keeps a fine tooth because the noise filter follows the slope of the paper (`app/src/raytrace/matter/` and its `matter.test.ts`, `app/src/raytrace/shape/`, the filter in `shaders.ts`; error against 1500 samples 0.91 % on white card). First picture in about 12 s (median), 9-18 s. The table is measured oak (b33981e). Crumpled cards have sharp folds, poured glitter lies on the glue, burnt edges are charred and clear tape is clean (a7eca0b; `app/src/raytrace/shape/creases.ts`, `onGlue.ts`, `shapeOn.test.ts`). A tour of every kind of card found these faults: folding cards, pop-ups, open doors and advent calendars come out as one flat sheet without a word; hot glue and dried white glue look like beige paint; foil and glitter paper too dark; no gloss on photo paper and stickers; newspaper loses its lines; cotton looks sandy; the snowflake is too thick. Not yet judged by a fresh viewer. Torn edges: the photo shows the wider strip of CUT-179, and the view while you work now draws the same strip (before, it guessed an even one all round).
- Owner's answers, 22 Dec: the table looks used, evening photos are a little darker, one side of a card may be up to 30 % darker in photos (25 % elsewhere), glitter paper lies between a deep colour and bright white sparks, saved pictures show the A3 mat. Built: used tables, evenings, felt, linen and kraft (f9f0ed7e). Being built: glitter paper, the mat in saved pictures.
- Folding cards (4f059a8c): the photo window asks "How is the card?" and photographs the card standing, open or closed; `app/src/raytrace/shape/standing.ts`, docs/RAYTRACING.md "A card that folds". Open: doors, pop-ups and advent calendars still come out flat and the window says so; the fold of a crumpled card is too straight.
- Things on the table (team/photo-things): a switch, off unless asked for, lays a pencil, offcuts, scissors, glue and the like round the card; `app/src/raytrace/photo/__tests__/things.test.ts`, docs/RAYTRACING.md "Taking a photo". Scissors remade after "they look fake": black adult pair only, judged blind beside real photographs; child and orange pairs built or tried but not good enough; blades no longer flat white (checked under six lights, 23 Dec), still smoother than real steel.
- 25 Dec: photos are being worked on on these two branches.

**RND-181 · A finished photo can be made more real by the installed picture generator** — *Built* (owner: team/redraw) · user

- After a photo, "Make it more real" in two strengths, in plain words; the exact photo is kept beside the new one, "Try again" draws it with another seed, either can be saved. The window says that a picture generator redraws the photo and may change small things. Without the model or the helper program the choice is left out, with the reason. The words to the model follow the chosen light and table. Nothing is downloaded.
- Source: the owner, 23 Dec: "is there a way to get that to make a realistic version of the card?", "add some noise to it for the image gen model to fix", "98% noise and an image as example?".
- Evidence: `backend/ai/redraw.py`, `backend/tests/redraw_test.py`, `app/src/raytrace/photo/redraw/`, docs/RAYTRACING.md "Making a photo more real".

**RND-182 · Photos on the card are never redrawn** — *Built* (owner: team/redraw) · deduced

- Where a photo piece is seen (a face above all), the pixels of the exact photo are put back, only made as light or dark as their surroundings.
- Source: RND-181; a redrawn face is another person.
- Evidence: `redraw/keepMask.ts`, `redraw/compose.ts`, `redraw/__tests__/redraw.test.ts` "photos put back".

**RND-183 · A redrawn photo that is not the same card says so** — *Built* (owner: team/redraw) · deduced

- A piece that is gone, new or of another colour is found; it is drawn again up to twice by itself, and then the window says where to look.
- Source: RND-181.
- Evidence: `redraw/check.ts`, its tests. Misses: a change of shape or of a letter smaller than about a fifth of a centimetre on the card, anything on the table, and a small mark of the generator's own (one passed: a fleck after a full stop, "More" on a card of handwriting).

**RND-184 · Paper keeps the marks of being bent and folded** — *In progress* (owner: team/next-burnt) · user

- Dents in paper are flat faces and small sharp ridges of very different sizes, never smooth round hills of one size. A fold breaks and loosens fibres: the crease stays as a rough, slightly paler line, and the sheet never lies quite flat again after it is opened, flattened or moved.
- Source: U096, a comment on the review site.
- Check: the orange circle of the recreated flower card before and after, a white sheet in side light and a folded card opened again; then the owner looks.
- Evidence so far: none in the main version.
- 25 Dec: worn folds are in the main version (`raytrace/shape/__tests__/foldMark.test.ts`); crumpled and old paper is being worked on.

**RND-185 · White paper in photos is as white and as smooth as in photographs** — *Partly met* (owner: team/next-materials) · user

- The colour of white paper follows the light it lies in, inside the wider limit the owner allowed (blue/green 0.70 to 1.15 by day and 0.70 to 1.05 by lamp, red/green 0.94 to 1.08). Plain card has little relief and slow, uneven clouds.
- Source: U094.
- Check: the limits in `app/src/raytrace/photo/__tests__/photo.test.ts`; a blind test with squares of 14 mm and pieces of 40 mm from real and made pictures.
- Evidence so far: second blind test, 23 Dec. Squares of 14 mm: 29 and 38 of 72 right (guessing gives 33 and 30). Pieces of 40 mm: the better viewer had 26 of 28 right, but 14 of our 16 pieces came from one sheet whose relief was about three times too strong; the other cards were near real ones.
- 25 Dec: white paper by lamp is being worked on there.
- 25 Dec (team/next-light is merged, 577ffb58): white paper by lamp is done (RND-192). Missing: no new blind test of white paper since.

**RND-192 · White paper in evening photos is white, only a little warm** — *Met* (owner: team/next-light) · user

- By lamp, candle and fire the camera leaves white paper red/green 1.03 to 1.05 and blue/green 0.80 to 0.88, at every place of the card and in every shot inside the limits of RND-185. A flame leaves it warmer than a lamp shade.
- Source: "white paper is still too beige by lamp" (work order of 25 Dec); the limits are the owner's.
- Check: `app/src/raytrace/photo/__tests__/lampWhite.test.ts` (nine places, 16 shots, four evening lights; with the old balance as control, which breaks the limit); a bare card in the finished picture at nine places.
- 25 Dec (team/next-light is merged, 577ffb58): the check above is in the code; tests not run in this pass.

**RND-193 · Shadows in evening photos are as wide and as soft as beside a real lamp** — *Met* (owner: team/next-light) · user

- In a shot a lamp shade is as large as it looks from the card and shines from 24 to 34 degrees; a flame stays small, so its shadows keep their edge.
- Source: "narrow evening shadows ... find out by measuring why" (work order of 25 Dec). What was measured is in docs/RAYTRACING.md, "Shadows by lamp".
- Check: `app/src/raytrace/photo/__tests__/lampSize.test.ts`; close pictures of letters by lamp, candle and window beside each other.
- 25 Dec (team/next-light is merged, 577ffb58): the check above is in the code; tests not run in this pass. Open question to the owner: the four evening lights now look much alike on a lying card.

**RND-194 · Dark places in photos are clean: no specks, no more grain than a phone leaves** — *Partly met* (owner: team/next-light) · user

- The back of a card that stands is smooth paper, not speckled; where the picture is nearly black the sensor's noise is about half as strong as in the middle tones.
- Source: "grain in dark corners and the speckled back page" (work order of 25 Dec).
- Check: `lampSize.test.ts` (noise); what is left of light in blocks of 14 dots at 1200 long, beside 60 real photos.
- 25 Dec (team/next-light is merged, 577ffb58): missing: a few light specks on the back page of a standing card. Lens tint and colour noise were never compared with real photos.
- 26 Dec, looked at again, nothing changed: the light specks are chance noise, not light leaking through. They are on the pages in shade and along the fold at 200 samples (Quick) and all but gone at 600 (Good, the usual quality) and 800. The outer back page had none at 200. Lone dots above 10 of 255 on one page in shade: 18 at 200 samples, none at 600.

**RND-195 · Bright light on foil keeps its folds in a photo** — *Partly met* (owner: team/next-light) · deduced

- Of a crumpled foil that shines, only a few percent is flat white, as in real close-ups (1 to 2 % flat, 6 to 20 % nearly white). White paper stays exactly as it was.
- Source: 8 % of a silver circle was flat white (measured by team/next-materials, 25 Dec).
- Check: `shine.test.ts`; the share of dots at 254 and up on the foils of the shiny test card, and its white card at three places before and after.
- 25 Dec (team/next-light is merged, 577ffb58): missing: a silver foil by a window is still too white (team/next-materials).

**RND-196 · The photo window says what each button does, to somebody who sees it for the first time** — *Met* (owner: team/next-light) · user

- "Hold the camera differently" and "Back to how it was" (were "Another shot", "The one before"); "How good a picture?", and each choice says what it is good for and how large it can be printed; close up, the far end of the card is "blurred", not "the back".
- Source: a run of the window as somebody who has never seen it (work order of 25 Dec).
- Check: `scripts/photo-ui.mjs` finds its way by these words only.
- 25 Dec (team/next-light is merged, 577ffb58): the words are in the photo window.

**RND-186 · A slow, much better ray traced picture is one click from the quick view** — *Partly met* (owner: lead, team/photo-detail) · user

- The Ray traced view stays quick, for working in. While it is on, the View menu and a note on the desk have "Better quality…", which opens the photo window at Very best: only the card when it is seen from straight above, on the table when it is tilted. Very best is to take five to ten minutes and to look clearly more real than Good.
- Source: U097.
- Check: `app/src/ui/menus/__tests__/menuBarItems.test.tsx`; used by mouse and keyboard at 1440 and 1024 px, flat, tilted and folding card: nothing covered. Very best took 414 s on an RTX 3080 (3000 dots, 1200 samples), a card with hot glue. Open: it does not look clearly better than Good yet; trials of more samples, bounces, finer shapes and finer textures changed 0.1 to 4 % of the dots, so the gain is sought in how ink, paper and the camera are described.
- 25 Dec (status In progress to Partly met, checked in code and git, tests not run): "Better quality" is in the View menu (`ui/menus/__tests__/menuBarItems.test.tsx`) and Very best takes about 7 minutes. Missing: that it looks clearly more real than Good is not shown.
- 26 Dec (team/next-best-photo): Very best has four times as many dots each way as Quick, through a lens as sharp as they are, taken part by part: single fibres, hairs at the edges, printed drops and the cut side of the paper show. On an RTX 3080, with getting ready: the demo card on its table about 7 minutes, a card with torn pieces 7, only the card (6000 dots) 5 and a half. Quick is the same to the last bit. Stopped early it gives the quick picture with the finished parts in it. Check: `raytrace/photo/__tests__/fine.test.ts`. Open: the owner has not looked yet.

**RND-214 · A close look at the finished photo** — *Met* (owner: team/next-best-photo) · deduced

- The photo window shows the finished photo small. A click on it shows it dot for dot, right where one clicked; drag or arrow keys look elsewhere, another click, Enter or Escape goes back. Without it one cannot see in the program what Very best gives.
- Source: RND-186.
- Check: used by mouse and keyboard at 1440 px (click, drag, arrow keys, Escape does not close the window, the frame keeps its size).

**RND-219 · Paper keeps its tooth under dried white glue in a photo** — *Partly met* · deduced

- Under a dried film of white glue the paper's relief still shows, softened.
- Source: 27 Dec, team/next-watercolour (left over from the white-glue and best-photo work).
- Check: close photo of dried glue on white and coloured paper beside the state before.
- Evidence: `raytrace/matter/body.ts` DRIED_RELIEF. Missing: the owner has not looked.

### Superseded in RND

- **RND-009 · New cards default to diorama** (deduced) — superseded by RND-008. Was: New cards default to the diorama (2.5D) style. Source: work log 8 §3, §5. Note: Superseded by U040: the default is the basic Cut & Glue style. HEAD still behaves this way until the render-defaults job lands.
- **RND-053 · Physical light falloff per light kind** (deduced) — superseded by RND-052. Was: Card-wide light falloff follows inverse-square physics, capped per light kind (candle 0.50, lamp and fire 0.25, window and softbox 0.15, scanner 0), with each preset's range across the card near the physical one. Source: U003, U004, U024 (17-18 Dec); `RENDER_REALISM.md` §1 item 8, §5 R-03. Note: RND-052 holds the caps per kind of light that the owner set (U071, window raised on 22 Dec).
- **RND-089 · Render tab named Scene** (deduced) — superseded by RND-088. Was: The render settings tab was named 'Scene'. Source: paper design brief_ui. Note: Superseded: the tab is now the Render tab (render environment scope rule).
- **RND-111 · Zine defaults to colour photocopy** (deduced) — superseded by RND-033. Was: New Punk Zine cards default to colour photocopy capture. Source: work log 4 §7; work log 5 §7.

**RND-131 · Textures stay sharp and detailed at every zoom** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · user

- At every zoom, from the smallest to the largest, the card shows real surface detail: zooming in shows finer fibres, grain and print dots instead of magnified pixels, cut edges stay crisp, and zooming out does not shimmer, alias or go flat.
- Source: U059, 18 Dec. "can you make sure textures can handle all zoom levels? They look off when zoomed in a lot".
- Check: Headless sweep at zoom 0.03 to 8 (dpr 1 and 2): texture energy per screen pixel stays inside a band, a cut edge is at most about 1.5 screen pixels wide at zoom 8, no seams or popping while zooming, frame time and memory inside budget; the default view stays pixel-identical.
- Evidence: Reproduced on 18 Dec: above zoom 0.8 the frame is a bilinear magnification of a render capped at one render pixel per canvas pixel (`Engine.frame` scale = min(1, zoom x dpr x 1.25)); at zoom 8 the paper, the felt, the tape edge and the lettering are soft and blocky. Designed on 18 Dec in `docs/ZOOM_TEXTURES.md`. Audit 20 Dec: the view-region render at scale = zoom x dpr is BUILT (lane W2, see RND-135/139/140: `render/viewRegion.ts`, 32 tests in `render/__tests__/viewRegion.test.ts`, gates in `tests/zoom/`), so magnified pixels are gone for what the paper bakes already hold. NOT built or not wired: the footprint-gated detail pass (`render/detailParams.ts`, `render/shaders/detail.ts` exist with tests but nothing in `Renderer.ts` calls them) and the piece detail tiles (W4), so no new fibre or grain detail appears beyond the existing bakes.

**RND-132 · Textures are infinite-zoom textures** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · user

- Every texture (paper grain and fibres, felt and card tooth, print dots, tape cloth and film, glue, the mat and the table, cut-edge fringes) is a procedural, band-limited function of physical position in mm and of the pixel footprint, so zooming in never runs out of detail, nothing repeats visibly at any scale, and zooming out fades detail out smoothly while keeping the average colour. No texture is limited by a baked bitmap resolution.
- Source: U061, 18 Dec. "the textures should be one of those infinate zoom algorithams".
- Check: A per-texture table of the algorithm, its physical sizes in mm and its footprint fade; headless zoom sweep (RND-131); float precision checked at the largest zoom; identical output in the viewport, in tiles and in exports.
- Evidence: Audit 20 Dec: the integer-hash noise core (N1) is built (`render/shaders/noiseH.ts`, `noiseHRef.ts`, 25 tests in `render/__tests__/noiseH.test.ts`, GPU check `tests/zoom/noiseh-gpu.mjs`) and the mat and table are analytic, footprint-faded functions of millimetres (`render/shaders/desk.ts`, 23 tests in `desk.test.ts`, drawn by `Renderer.present()`). NOT built: the card's paper, felt, tape and print textures are still baked bitmaps (`render/resources.ts`); the freeze rule for pixel-anchored lattices (W3) and the wired detail pass are missing (see RND-131, RND-136, RND-137).

**RND-133 · The cutting mat is a limited-size mat lying on a table** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · user

- The work surface is a cutting mat of limited physical size (large enough for the card with a margin; A4, A3 or A2 as the smallest) with rounded corners, a visible thickness and edge, printed grid lines, ruler numbers and angle lines, lying on a table with its own texture (for example wood or laminate) and a soft contact shadow, so that zooming out or panning shows the table. Offcuts can land on the mat and on the table.
- Source: U062, 18 Dec. "the cutting board background should be a limited size and be on a table so it's more realistic".
- Check: Headless: zoomed out far enough the whole mat and the table are visible in the six app looks; the mat edge, thickness and shadow read as real at zoom 4 and 8; the mat grows for large cards; Render view on and off both look right.
- Evidence: Audit 20 Dec: BUILT as `render/workSurface.ts` (finite mat, size rungs, scrap lane, 43 tests in `render/__tests__/workSurface.test.ts`; A3 for every card, RND-169) and `render/shaders/desk.ts` (mat on an infinite table; 23 tests in `desk.test.ts`; `deskPass.ts` 17 tests; drawn by `Renderer.present()`). Not seen by the audit in a browser or on a GPU (the desk GLSL is exercised only by `tests/zoom/desk-harness.mjs` and `desk-live.mjs`, which this audit did not run). Photographed table (RND-149) not built.
- Note: 19 Dec (U071): the owner chose an A3 mat for every card (RND-169); the A4 rung for tiny cards (A4_MAX_CARD_LONG_MM 135 mm) is then never used.

**RND-134 · The mat and the table follow the light and the zoom rules** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The mat and the table use the same infinite-zoom textures (RND-132) and the same light rig as the card, so the shadows and highlights are consistent; their grid lines and ruler numbers keep their physical size in mm at every zoom.
- Source: Deduced from U061 and U062 (the infinite-zoom textures and the mat on a table).
- Check: Mat grid spacing measures 10 mm at zoom 1, 4 and 8; the card shadow falls on the mat with the project light.
- Evidence: Audit 20 Dec: the desk takes the project's light (`render/deskPass.ts` `deskLightFor`: rig direction, 50 percent colour tint, Render-off work light; 17 tests in `deskPass.test.ts`), uses one millimetre shadow model (`DESK_SHADOW` in `shaders/desk.ts`) and the footprint rule (`desk.test.ts`), and since RND-171 the capture finishing. Missing: the shared model for the photographed table (W7, RND-149 not built); no recorded browser or GPU look in this audit. Seen: yes (21 Dec round 7, looks17 desk_clean / desk_film / desk_phone, Render view): the mat takes the capture look, film shows clear grain on the mat, phone a faint tone shift; plausible.
- Note: 19 Dec (U071): the owner wants the desk to get the camera look in the view (RND-168), which goes beyond "follow the light and zoom rules" here; Render off keeps the plain work light. 20 Dec: built as RND-171 (noise, tone, white balance; lens parts stay off the desk); headless only.

**RND-135 · The visible region is rendered at device resolution above one device pixel per canvas pixel** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- Above zoom x dpr = 1 the card is rendered for the visible region (plus a pan margin) at scale = zoom x dpr exactly, with the export tile machinery, and shown 1:1; at or below 1 the whole-frame path is unchanged. The viewport at zoom Z and dpr d equals an export at scale Z x d, cropped.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Headless: view region vs renderToPixels crop at S = 2, 4, 8, 16, aligned and offset origins, dpr 1 and 2: max 2 LSB, 0 px over 2 LSB; edge width at zoom 8 <= 2 device px; no tile seams.
- Evidence: Built 19 Dec by lane W2 (`render/viewRegion.ts`, `Renderer.renderView` / `renderRegion` / the `render-present-view` composite, `Engine.frame`; ARCHITECTURE.md 7.4). `tests/zoom/equiv.mjs`: the view region against the export crop at S = 2, 4, 8 at dpr 1, 1.25, 1.5 and 2, aligned and +32 px origins, 120 of 120 rows within max 2 LSB and 0 px over 2 LSB; `--s16`: S = 16 green at dpr 1, at dpr 2 one tree-edge px at 3 LSB (4 rows red). `seams.mjs`: a recentre changes the overlapping pixels by at most 1 LSB. G1 identity 140 of 140 at 0 LSB below S = 1 (re-recorded on 19 Dec by lane E1 after the edge shadow changed the default look on purpose: 175 entries now, with the new `bare` probe; see RND-138). The view reach of the edge-shadow ring is now derived from the scene (`edgeOcclusionSceneReach`, ZOOM_TEXTURES Z19): the owner's 2164 x 1329 canvas pays 1.15 at S 8 in the demo card (was 1.22), 1.06 on a flat card; `equiv.mjs` 137 PASS with the new reach. Open: the 3 LSB px at S = 16, and the letter edge at zoom 8 dpr 2 (2.03 device px, lane W4). **Follow-up (19 Dec, Edge fibres view == export):** tests/zoom/equiv.mjs --full-only was 15 of 17 with Edge fibres on (dpr 1, S 4, top left, 	ent only and default scene: 12 to 13 px at 3 to 4 LSB along the tree's cut edge, 4 of them in one 16 x 16 block). Root cause (bisected: fibre terms off in the shader did not help, a whole-piece quad did): the piece shader took its texel position from the quad's interpolated varyings, whose rounding depends on the clip transform, so a view frame and an export tile read the fields texture a few 1e-4 texel apart and the bilinear filter's 8-bit weights flipped (an edge 0.01 to 0.03 px off); the larger quad of the hair reach made it show. Fix: render/fragMap.ts + u_fragToTex / u_tileOrg / u_fragScale in shaders/piece.ts: texel and canvas position computed from gl_FragCoord with one affine map composed in doubles, a function of the global pixel only. equiv.mjs --full-only 17 of 17, the cases' mean halved; unit test render/__tests__/fragMap.test.ts (3: the shader has no varyings, the map inverts the piece matrix, two tiles of one grid give bit-equal float32 texels). The hashed-root flips at S = 16 (max 56 to 59, isolated) are unchanged and inside the float-floor rule.

**RND-136 · A footprint-gated fine-detail pass adds fibres, tooth, pores and edge fringe at high zoom** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- A new small program render-detail, drawn after each piece only when the pixel footprint is below 0.08 mm, adds analytic, band-limited paper detail (tooth octaves down to about 6 um, capsule fibres 12-40 um wide, pores and flecks, loose fibres at cut and torn edges) in physical mm, faded by footprint, mean preserving. It is skipped entirely at default views and at 300 dpi exports.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Draw count 0 at zoom <= 1.06; E_fine per CSS px between 0.6 and 1.7 of its zoom-1 value at zoom 2, 4, 8; side-by-side with the two real macro photos; compile <= 150 ms idle.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md`. Audit 20 Dec: lane N4 modules exist and are unit-tested (`render/detailParams.ts`, 20 tests in `detailParams.test.ts`; `render/shaders/detail.ts`, 10 tests in `detail.test.ts`; harness `tests/zoom/detail-harness.mjs`), but nothing in `Renderer.ts` or `Engine.ts` imports or draws them, so the user sees no change. Stays Designed until the pass is wired (wave Z2 / W3).
- Note: 19 Dec (U070): the loose-fibre part (`detailHairs`, `hairParamsFor`, the `u_dHair` uniforms) moves out of the detail pass into the base piece shader (RND-159), because the owner wants fibres at the default view, not only at high zoom; the pass keeps tooth, fibres in the face, pores. See `docs/EDGE_FIBRES.md` section 4.2.

**RND-137 · Pixel-anchored noise lattices are frozen at one canvas pixel** — *Designed* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The torn fibre fringe, ragged halftone edge, photocopy grit and burned-edge noise no longer scale with the render footprint below one canvas pixel: they use max(pixMm, 0.995 / pxPerMm), so zooming in does not re-arrange them and the viewport matches the export. Scale <= 1 renders are bit-identical.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Identity baseline hashes equal before and after; pattern cross-correlation >= 0.95 between zoom 2, 4, 8 and exports at 2x, 4x, 8x.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-138 · Default views and exports at 300 dpi or below are pixel-identical after the zoom work** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- For zoom x dpr <= 1 the frame texture and the card interior of the presented image, and every export at scale <= 1, do not change when the infinite-zoom lanes land. Only the desk and exports above scale 1 change, by design.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Identity script (demo plus three probe projects, ?ids=fixed, scales 0.25-1.0): 0 LSB; frame-edge AA of the present composite at most 1 LSB.
- Evidence: Audit 20 Dec: the gate exists and was recorded green (`tests/zoom/identity.mjs`, `npm run zoom:identity` 175 of 175 at 0 LSB against `tests/zoom/golden/identity-baseline.json`; a browser gate, not run in this audit and not a vitest), but the later zoom lanes (detail pass, W3 freeze, piece tiles) have not landed, so 'after the zoom work' is not yet tested. Identity note (lane E1, 19 Dec): the identity baseline `tests/zoom/golden/identity-baseline.json` was re-recorded twice in fresh browsers on purpose, because the DEFAULT LOOK changed (the edge shadow, RND-151 to RND-153): 76 of 175 entries (every probe with a piece on the card: demo, edges, print, tape) have new hashes, with a note in the file. A new `bare` probe (no layers, the card alone) is in the baseline and is byte-identical before and after the shader (35 entries; `tests/edgeao/bare-card.mjs --check` too), which is the proof that a card without overlapping pieces is unchanged. `identity.mjs --check` passes 175 of 175 after the re-record. The pixel-identity rule of this requirement holds against the NEW baseline from now on. Determinism note (lane DET, 19 Dec): the gate failed 15 of 175 (all `bare`) about every second run because the driver's code variant of the capture programs changes in a page's first seconds (NFR-072); the E1 baseline had recorded the bare probe in two variants at once (scale 0.25 and 0.354 in the first-use variant A, scale 0.5 and up, the exports and the present zooms in the transient variant B), and `bare-card.json` held B. Now `identity.mjs` and `bare-card.mjs` settle the GPU before measuring (`settleGpu`, `tests/zoom/lib.mjs`) and both files were re-recorded twice in fresh browsers holding variant A (bit-identical to the first-use variant) for every entry; 160 of 175 identity entries are unchanged, the 15 `bare` entries changed, the other four probes did not. Result after the change: `npm run zoom:identity` 175 of 175 on each of 10 runs in fresh processes, `bare-card.mjs --check` 4 of 4 on each of 10 runs. The gate is not loosened: the tolerance is still 0 LSB. **19 Dec (Edge fibres view == export fix):** the piece position now comes from gl_FragCoord (render/fragMap.ts), which moves every piece pixel by float noise; identity-baseline.json re-recorded (two fresh browsers identical, 95 of 175 entries new, note in the file) and npm run zoom:identity green 6 of 6; tests/edgeao/golden/bare-card.json re-recorded twice too (4 hashes, bare-card --check green 3 of 3).

**RND-139 · Supported zoom range and its limits** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The viewport supports zoom 0.03 (about 3 m view) to 8 at first release, 16 after the piece detail tiles, with 32 as the design ceiling (physical content ends near 3 um; float32 with mat-local and piece-local coordinates is exact enough to 32). Beyond 32 needs a per-octave origin split and is not planned.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Gate set re-run at each new MAX_ZOOM; lattice phase error <= 0.1 px at zoom 32 dpr 2.
- Evidence: Zoom 0.03 to 8 (MAX_ZOOM 8, unchanged) is served by the view frame of lane W2 above zoom x dpr = 1 (19 Dec): the view equals the export crop (up to the float floor of isolated pixels, gate G2 incl. the full-viewport edge band, and tape over a raised piece within 60 px of the viewport edge at S = 16 dpr 2 and S = 4 dpr 1, W2c) wherever the view reach and the viewport fit the 4.5 Mpx view budget; beyond it (or when the reach margin does not fit) the settled picture is rendered at a lower S_eff and magnified. The sizes are CANVAS sizes, not display sizes: the app's canvas is the window minus its panels (396 x 111 css px), so the owner's 2560 x 1440 display with a maximised window has a 2164 x 1329 canvas (a 2560 x 1440 canvas needs a 2956 x 1551 window). With the reach of W2c D3 (capture + the largest of frost 3.5 mm, tape tent 1.2 mm and edge-shadow ring 3.3 mm) the magnification at S 2 / 4 / 8 / 16 in the default scene is: owner window 2164 x 1329 1.00 / 1.02 / 1.22 / 1.56 (above 1.2 at S 8 by 0.02; with the Edge shadow off 1.00 / 1.00 / 1.00 / 1.22; the edge-shadow ring is counted in the reach although no shader draws it yet); 2560 x 1440 canvas 1.04 / 1.15 / 1.33 / 1.69; 2408 x 1778 (1204 x 889 css at dpr 2) 1.13 / 1.20 / 1.38 / 1.73; 3840 x 2160 1.27 / 1.62 / 1.80 / 2.20 (table with the frost and tent-only scenes and the least harmful remedy in docs/ZOOM_TEXTURES.md Z19); while the view pans on such a canvas it is drawn at 0.5 S (a pan draft) and settles to S_eff after about 150 ms. Zoom 16 and 32 wait for the piece detail tiles (W4) and the float gate G17.
- Note: 19 Dec (U071): confirmed by the owner: 8x now, 16x after the piece detail tiles, 32x the ceiling (RND-169).

**RND-140 · Interaction keeps the picture sharp** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- Dragging a handle, a piece or a slider at zoom above 1 no longer drops the picture to half a canvas pixel resolution. The interacting scale is max(1, 0.5 x zoom x dpr) and is only used when the last frame took more than 12 ms; wheel zoom shows a stale region of at most 1.09x and settles to the exact render within 150 ms.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Headless: tree-edge crop interacting vs settled RMS <= 1.0 level at zoom 1-8; p95 frame <= 16 ms during zoom and pan.
- Evidence: Built 19 Dec by lane W2: a drag renders at full S; a GPU fence per frame halves it (max(1, S / 2), or 0.5 below S = 1) only while the GPU falls behind. `seams.mjs` release after drag at zoom 1, 2, 4, 8: RMS 0 (was 2.8 to 3.25); `tests/zoom/glide.mjs` (G14, dpr 1 and 2): a glide never shows a region more than 1.08x from S, the exact render lands 158 to 174 ms after the last zoom step, then the canvas is the region 1:1 at 0 LSB, a drag at zoom 4 and 8 stays at full S. Open: the 125-frame zoom ladder p95 is above 16 ms at dpr 2 (perf.mjs).
- Note: 19 Dec (U071): confirmed by the owner: a rougher picture while panning, sharp when it stops (RND-169).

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
- Note: 19 Dec (U071): confirmed by the owner: fine camera noise at high zoom (equal to an 8x export), film grain at its physical size (RND-169). 20 Dec: the same per-output-pixel law now covers the desk in the Render view (RND-171); film and phone grain on the desk are fine per-pixel noise, not the physical grain.

**RND-143 · The work surface is a finite mat of a standard size on an infinite table** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The mat size is chosen from A4 (small cards only), A3 450x300 mm (default for 5x7), A2 600x450, A1, A0 as the smallest that holds the card, its clear zone, 25 mm margins and a scrap lane on the dominant-hand side; the viewport pan keeps the view rectangle overlapping the mat by at least 64 CSS px on each axis (amended 19 Dec by lane F: the first rule, the view centre inside the mat inflated by max(100 mm, half the short side), let a diagonal drag at Fit show only table); the table is infinite.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: workSurface unit tests; headless: whole mat and table visible at zoom <= 0.15 in the six app looks; 12x16 in card gets A2.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md`; built since (audit 20 Dec: `render/workSurface.ts` 43 tests in `workSurface.test.ts`, panLimit and clamp as below).
- Evidence (lane W1, 19 Dec, desk in the live app): the Viewport hands the engine `workSurfaceFor(canvas, hand, look)` through one hook (`ui/viewport/workSurfaceView.ts`); `Renderer.present()` draws the work surface (`render-desk`) full frame, then the card composite. Pan is clamped to the surface's `panLimit` on wheel zoom, drag and sideways wheel (`ui/viewport/panClamp.ts`, `viewActions.clampPan`); Fit and the minimum zoom are unchanged. `tests/zoom/desk-live.mjs` (G7, live app, headless Edge, six looks x zoom 0.15 / 0.334 / 1 / 4 / 8 x dpr 1 and 2): 218 PASS, 0 FAIL (whole mat plus at least 10 px of table at 0.15, mat edge within 3 px of the spec, mat and bare-table states at every zoom, the real middle-button drag stops at the limit, wheel zoom at a far corner stays inside). Still open: the 12x16 in card (A2) check in the live app, the mat sizes other than A3 and the left-handed scrap lane in the live app.

**RND-144 · The mat shows its thickness, grid, rulers and angle lines at every zoom** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- Rounded corners (8 mm), a 3 mm thick edge read through a bevel band, rim line, side face and a cast shadow, a printed 10 mm / 50 mm grid with ruler numbers every 10 mm in centimetres, 30/45/60 degree rays and a protractor arc, rubber micro-grain and healed scars: all analytic, physical mm, one device pixel of anti-aliasing, fading to the mean colour when zoomed out (no moire).
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Grid 10 mm +-1 % and edge <= 1.5 px at zoom 1, 4, 8; alias index <= 0.12 at zoom 0.03-0.25; digits legible at >= 3 px.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md`; built since (audit 20 Dec: `render/shaders/desk.ts`, 23 tests in `desk.test.ts`).
- Evidence (lane W1, 19 Dec): the mat (rounded corners, rim, thick edge, printed grid, ruler numerals, angle rays, grain, scars) is drawn by `render-desk` in the live viewport at every zoom; RENDERED headless screenshots of the demo card in all six looks at Fit, zoom 0.15 (whole A3 mat on the table) and zoom 4 / 8 (mat origin, a mat corner, the grid and the card corner) show the printed lines crisp and the rubber grain at zoom 8, no moire at 0.15, compared by eye with the REAL mat photo `references/13-ui-paper-craft/craft-desk__rotary-mat-ruler-cutters__commons.jpg`. Pixel gates of this requirement (grid 10 mm +-1 %, alias index) remain open (`tests/zoom/edges.mjs`, `shimmer.mjs`).

**RND-145 · The table has its own texture and light** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The table is wood planks, laminate or a painted bench with its own pores, rings, sheen and seam grooves; plank seams never lie on the card or mat edge; the mat casts a soft contact shadow (0.6 mm and 9 mm scales) and an AO band onto it; the desk uses the light direction of the rig (Render view off: the work light) and one shared millimetre card-shadow model replaces the fixed 2.2 mm offset.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: Headless crops at zoom 4 and 8 show pores, rings and a mat rim shadow; the card shadow direction follows the light pad.
- Evidence: Designed on 18 Dec in `docs/ZOOM_TEXTURES.md`; built since (audit 20 Dec: `render/shaders/desk.ts`, `render/deskPass.ts`, tests `desk.test.ts` and `deskPass.test.ts`).
- Evidence (lane W1, 19 Dec): the live viewport's desk is now the table of the look (laminate, wood or bench, per `workSurface.ts`) drawn by `render-desk`, lit by the rig's light direction (`deskLightFor` from `computeLight`; Render view off gives the work light) with the card's cast shadow from the frame rectangle (or the card rectangle when the render has its own table). The old fixed light, `deskDim` and the 25 % vignette are gone from the present shader and the Viewport (`VIEWPORT_DESK` removed). The card composite is byte-identical: `npm run zoom:identity` 140 / 140 at 0 LSB (frame-edge ring checked against the composite law over the desk-only pass). RENDERED headless screenshots: the table around the mat at zoom 0.15 in all six looks (warm-grey laminate, two woods, dark wood, navy bench) with the mat's cast shadow on it; at Fit a soft dark shadow right and below the card. Compared by eye with the REAL photo `references/16-paper-on-tables-lighting/single-sheet__blank-sheet-on-wood-laminate__commons.jpg` (real: oblique phone photo, strong plank grain and a visible blurred contact shadow; rendered: top-down; bare table at zoom 1 and 4 shows a soft speckled laminate, long streaky wood grain with a seam groove and no plank-edge colour jumps like the real laminate floor, and speckle dust on the navy bench; the wood grain reads as blurry streaks rather than crisp pores, and only one seam is visible, so the wood is not yet photographic). Compile: `render-desk` 0.47 x `render-table` (gate 0.50), present + desk 0.57 x the old present (gate 1.05). Present GPU time (timer query, `presentcost.mjs`): Fit 0.22 ms at dpr 1, 0.91 ms at dpr 2; zoom 8 under 0.08 ms. The remaining checks (pore and ring crops at zoom 4 / 8, shadow direction follows the light pad in the live app) are open.

**RND-146 · Zoomed-in views stay inside memory and frame budgets** — *Partly met* (owner: zoom, mat and table build job (lanes N1 to N7, W1 to W9)) · deduced

- The visible-region frame is at most 4.5 Mpx (126 MB), allocated once and bucketed, never per frame; the whole-frame frames are released 3 s after entering the zoomed-in mode; over budget the scale is reduced by sqrt(budget / pixels) and magnified, instead of allocating more. A pan inside the margin is a present-only frame.
- Source: Deduced from U059 to U062 (the zoom, texture, mat and table requests, 18 Dec); the design in `docs/ZOOM_TEXTURES.md`.
- Check: memory.mjs: no allocation > 140 MB, at most one makeFrame in a 125-frame pan, steady state <= 150 MB; perf.mjs: p95 <= 16 ms.
- Evidence: Built 19 Dec by lane W2 (`VIEW_FRAME_MAX_PX` 4.5 x 2^20 px, 256 px buckets, the whole-frame frames disposed on entering view mode, the view frame 3 s after leaving it; `renderer.gpuAccounting()`). `memory.mjs`: dpr 1 steady 81.5 MB, largest 86.6 MB, peak 201 MB, 0 makeFrame in a 125-frame pan at zoom 1, 4, 8; dpr 2 steady 136.5 MB, largest 126 MB. Pans at dpr 1 are present-only (perf.mjs G9 p95 0.7 to 1.4 ms). W2b (19 Dec): the transient peak is gated at 200 MB (Z5) and holds under rapid S = 1 toggling (dpr 1 107 MB, dpr 2 159 MB; the view frame is freed before a whole frame is allocated); pans on a canvas that fills the budget draw a pan draft (0.5 S) and are present-only: dpr 2 on 1204 x 889 css p95 2.1 ms through the store (gate 8 ms). W2b's "owner display" rows used a 2560 x 1440 CANVAS (a 2956 x 1551 window), which is bigger than the real one and passed vacuously: the owner's maximised 2560 x 1440 window has a 2164 x 1329 canvas, and at zoom 8 it re-rendered 9 to 11 times per pan at p95 35 ms. W2c D1 (19 Dec) raised `VIEW_PAN_MIN_SLACK` 48 to 192; `perf.mjs` now pans 130 frames on the real windows (2560 x 1440 at dpr 1 and 1707 x 960 at dpr 1.5, zoom 2, 4, 8) with at most 2 scene renders and p95 <= 4 ms, and a negative control (pan draft off) that is red (34 to 44 scene renders, p95 29 to 31 ms). Compile: render-present-view 17 ms median (render-present 13 ms). Open: the zoom-ladder G9 row at dpr 2 (p95 about 23 ms, glide, W2c); the tile cache of lane W9 stays the designed answer above 4.5 Mpx.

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
- Evidence: The mat part is built (22 Dec, owner: "Yes, the A3 mat"): every picture of a card on the cutting mat shows the mat of the screen (`render/deskSheet.ts` paintMatUnder, `render/__tests__/matUnder.test.ts`, `docs/ZOOM_TEXTURES.md` 3.7b); the other tables are byte-identical. The rest is open. Designed on 18 Dec in `docs/ZOOM_TEXTURES.md` (seven studies, a synthesis and a review against the code; the amendments Z1 to Z15 resolve the review's eight blockers). Nothing is built yet.

**RND-150 · The card picture can be moved and zoomed on the card** — *Met* (owner: piece defaults build job) · deduced

- Today the card picture fills the card as a centred crop. A picture of another shape needs a zoom and two offsets (Fit row) so the owner can choose which part shows.
- Source: Deduced from U066 (18 Dec): a custom photo rarely has the card's proportions.
- Check: Headless: a 3:2 picture on a 5x7 card, zoom and move change the crop; the export matches the view; undo restores. Needs a few lines in the renderer (the zoom job owns that file).
- Evidence: Built 19 Dec (lane B) after the owner answered "Now" (question card-picture-move). `model/cardFraming.ts` (zoom 1 to 4, offsets -1 to 1 of the slack, one `pictureRect` for the view, the preview and the export, so the card is always covered); optional `imageZoom` and `imageOffset` on the background (nothing stored for the default, so old files are unchanged; `normalizeProject` cleans the numbers: the version seam); the renderer uses `pictureRect`; `ui/panels/CardPictureFraming.tsx` under "Choose a picture…" (drag the preview to move, wheel or Zoom slider to zoom, arrow keys, "Fit and centre"; undo steps "Move card picture", "Zoom card picture", "Reset card picture"; a new picture starts plain). 12 unit tests in `cardFraming.test.ts` (cover property over 40 random runs) and 6 in `cardFramingActions.test.ts` (undo, save and reopen, wild numbers); headless real mouse, wheel and keys in `tests/ui/cardpicture.mjs` (46 checks pass, including export pixels changing with the view and returning after Fit and centre, and a save and reopen). Limit: the export check compares sampled pixels with the view, not a pixel-exact match of the preview. 19 Dec audit: a zip round-trip unit test was added in `project/__tests__/zip.test.ts` (kept, absent when default, junk clamped).

**RND-151 · A slight ambient-occlusion shadow where a piece lies on top of another piece** — *Partly met* (owner: edge occlusion job) · user

- Around every cut-out that lies on top of another cut-out (or the card) there is a slight, soft darkening on the lower sheet, hugging the upper piece's edge, as in real stacked paper; it makes the transition between layers read as a physical step. It applies to every piece-on-piece transition, not only the first.
- Source: U067 (19 Dec): "I think you should add Ambient Occlusion for the transitions. it would basically be a slight shadow around all cutouts that are on top of another cutout and depends a bit on thickness and stuff. I think that will help with realism since the edge around the pieces isn't quite realistic".
- Check: Headless render of a piece on a piece on the card in all looks: a measured darkening band on the lower sheet along the upper edge, none on the lit-away side beyond the design's one-sided rule, none where nothing is underneath; looked at against REAL photos of stacked paper.
- Evidence: Designed in `docs/EDGE_OCCLUSION.md` (sections 3, 8, 9; review notes 10b binding). Lane E0 built the pure model `app/src/render/edgeOcclusion.ts` (width law, step-height law, shifted disc coverage, GLSL text; 40 tests in `render/__tests__/edgeOcclusion.test.ts`, mutations in `edgeOcclusionMutations.test.ts`), the strip scene (`app/src/harness/edgeaoStrip.ts`, harness scene `edgeao`) and the gate scripts `app/tests/edgeao/` (`profile.mjs` G6-G11/G16, `sheet.mjs` G13 with RENDERED beside REAL, `mutations.mjs`); the GPU rows SKIP until lane E1 lands the shader (`u_edgeK` in `shadow.ts`). **Built by lane E1 (19 Dec):** `render/shaders/shadow.ts` now draws the one-sided, height-aware edge shadow (`edgeOcclusionGlsl`: one 13-tap disc coverage call, `ao` on the ambient share only: `f = 1 - rem*(1-Tq) - (1-sTint)*ao`, clip-zeroed, slot 0 only, cancelled in a translucent sheet's own footprint), `Renderer.drawPiece` feeds `u_edgeK` (`edgeOcclusionStrength` x opacity) and gates the pass on `strength > 0.001 || edgeK > 0.001`. Headless numbers on the real GPU (strip scene, export S 4, 47 px/mm; Cut & Glue K 0.7): `tests/edgeao/profile.mjs` 78 PASS 0 FAIL (G6 ring d90/d50 2.0 to 2.4 against the real band 1.5 to 2.8; G7 lit side 0.993 to 0.999 at 0.8 mm for sheets, 0.979 and 0.985 at 1 mm for cardboard and foam, key perpendicular; G8 monotone, no line under 0.1 mm; G9 far field bit-identical, 0 of 3440 px; G10 GPU equals the model within 0.005 to 0.024; G11; G16 a to g), `parity.mjs` G5 36 PASS (viewport equals export at S 2, 4, 8, max 1 LSB), `mutations.mjs` 7 of 10 mutations killed on the GPU (M3, M4, M9 survive the GPU gates and are killed by the pure tests or have no probe yet, listed in the script), `ui-gate.mjs --looks` 120 PASS. Calibration: the contact sheet (RENDERED beside REAL, `tests/edgeao/sheet.mjs`) was looked at; the design K 0.85 read as 2 to 3 times the REAL hairline of a glued flat piece, so Cut & Glue ships at 0.7 (`STYLE_FINISH_EXTRA.cutglue[2]`). Partly met, not Met: the owner has not seen it yet, and the G16 lifted-corner and clipped-edge probes are rough (M9 has no probe).

**RND-152 · The occlusion depends on the step height: paper thickness, elevation and what is underneath** — *Partly met* (owner: edge occlusion job) · user

- The width and darkness of the occlusion follow the physical step between the upper piece's top and the surface beneath it: the paper's thickness, foam or lift, glue film, and the height of the receiving piece; a thin sheet on card gives a thin faint line, a thick board or a foam-raised piece a wider, darker one; stacked pieces add up per step.
- Source: U067 (19 Dec): "depends a bit on thickness and stuff".
- Check: Pure-function tests of width and strength against step height; a render of thin paper, card and foam on the same background shows monotonic growth.
- Evidence: Designed in `docs/EDGE_OCCLUSION.md` sections 3.2-3.5. The laws R(h), O0(h), shift and cap are pure functions with seeded property tests (monotone in step height, doc tables, GLSL text interpreted as JS equals TS) in `app/src/render/__tests__/edgeOcclusion.test.ts`; the strip card holds tissue, printer, kraft, cardstock, watercolor, cardboard, foam and a stack for the render check (`tests/edgeao/profile.mjs`). **Built by lane E1 (19 Dec):** the shader's step is `dh2 = dh + lift`, so foam, elevation, the base layer and a lifted corner all count; measured on the strip (ring only, shadow side, share of the open paper at 0.05 mm: tissue 0.9%, printer 5.4%, kraft 7.6%, cardstock 12.7%, watercolor 14.8%, foam 15.8%, cardboard 19.3%: monotone in step height); a lifted cardstock corner has a ring share at 1 mm of 0.049 against 0.012 flat (`G16 (e)`, killed by mutation M8); tissue has no ring inside its own footprint (G16 d). Same status note as RND-151.

**RND-153 · The occlusion looks right untouched and can be adjusted or turned off** — *Partly met* (owner: edge occlusion job) · deduced

- The default strength looks good on every paper and look without a setting (no blur, no halo, no dark outline); a plain setting in the render controls scales it or turns it off; the skill of the maker does not change it; export and viewport agree.
- Source: Deduced from U067 (19 Dec) and the standing rule that defaults look good untouched.
- Check: Headless: default off versus on at several zooms; viewport equals export crop; no change to cards without overlapping pieces.
- Evidence: Setting built by lane E0: "Edge shadow" is the first row of the Render tab's Paper section (`ScenePanel.tsx`, `data-level="all"`, fx key `edgeShadow`, 0 to 2, plain words, one undo step), stored as `Finish.edgeOcclusion` with per-style defaults (`STYLE_FINISH_EXTRA`, Cut & Glue 0.85), in the scene key, the Paper compare/copy and the working view; the dead `render.occlusion` capture slider is removed. Tests: `model/__tests__/edgeOcclusionModel.test.ts`, `ui/panels/__tests__/edgeShadow.test.tsx`, `render/__tests__/edgeOcclusionText.test.ts` (no "occlusion"/"AO" in user text); headless `tests/edgeao/ui-gate.mjs` G14 (24 PASS on the real app at 1440x900 and 1024x700). Viewport-equals-export `tests/edgeao/parity.mjs` G5 and the bare-card identity probe `tests/edgeao/bare-card.mjs` are ready; they and the shader are lane E1's to run. **Run by lane E1 (19 Dec):** Cut & Glue default Edge shadow 0.7 after calibration against the REAL references (the design 0.85 was too strong for glued flat pieces; `STYLE_FINISH_EXTRA.cutglue`, tests `edgeOcclusionModel.test.ts`, `styleDefaults.test.ts`, `edgeShadow.test.tsx`, UI gate G14 now "natural 0.70×"); G5 parity 36 PASS (viewport region equals the export crop, max 1 LSB, S 2, 4, 8, ring on and Edge shadow 0); cards without overlapping pieces unchanged: `bare-card.mjs --check` equals its recorded baseline byte for byte (render scale 0.25, 0.5, 1 and the default export; the bare probe also in `identity.mjs`), Edge shadow 0 removes the ring (G9) and Render view off keeps it (G11, the capture trim applies in the render view only). Open: the owner's own look at the default, and a flake in the bare-card/identity bare probe (two states of 151 isolated 1-LSB pixels when scales 0.25 and 0.354 render before 0.5; present before the shader landed, root cause not found, `--record` retries until two runs agree). Status Partly met until the owner has seen it.
- Note: 19 Dec (U071): the owner wants the edge shadow darker with a quicker fade on every style (RND-166), so the 0.7 Cut & Glue calibration above is no longer the target. Status stays Partly met.

**RND-154 · The tape has the same soft edge shadow as a piece** — *Partly met* (owner: edge fibres job, tape lane T1) · user

- Tape strips throw the same slight, one-sided, soft darkening on whatever they lie on (card, piece, other tape), hugging the strip's edge, as paper pieces do; its strength follows the tape's thickness; it uses the existing "Edge shadow" setting (no second slider). This reverses the "tape gets no ring" line of `docs/EDGE_OCCLUSION.md` (3.6 and open question 5).
- Source: U069 (19 Dec): "the tape also needs edge shadow".
- Check: Headless strip scene with one tape of each kind on a card: a measured, one-sided ring outside each strip that grows with thickness (clear < washi < masking < electrical < duct), none under or inside the strip, none beyond 3.3 mm, setting 0 removes it; viewport equals export.
- Evidence: Designed on 19 Dec in `docs/EDGE_FIBRES.md` section 9; built by lane T1 (19 Dec) as a second term in the tape fragment shader (`glue/shaders.ts` `tapeDiscCov`, `ringAo`), driven by `gluePass.tapeRing`. Headless `tests/edgeao/tape.mjs` (84 rows, kinds clear, washi, masking, electrical, duct): T1 GPU profile equals the pure law within 0.01 (feet at 0.05 mm on the shadow side 0.975, 0.955, 0.926, 0.917, 0.895); T2 one-sided (shadow/lit ratio 2.3 to 3.1, overhead key symmetric); T3 no change inside the strip; T4 far field bit-identical and Edge shadow 0 equals the ring code off; T5 torn ends; T6 a strip on a sheet sees the sheet (ring equal to the bare card within 0.012); T7 no ring on the table past the card edge; T8 viewport equals export (S 2, 4, 8, max 1 LSB). Mutations `tests/edgeao/tape-mutations.mjs` (8 killed, 2 documented survivors). Contact sheet `tests/edgeao/tape-sheet.mjs` against the real tape photos: the ring reads as a faint soft hairline, one-sided; the owner's own look is still open. Status Partly met until the owner has seen it. **Lane F1b (19 Dec):** tape ring: `tests/edgeao/tape.mjs` 84 PASS (T3/T4 re-capture the on/off pair once if only 1 LSB differs), scene reach wired (`ringSceneStepMm` in `capture/plan.ts`, unit test). Owner look still open.
- Note: 19 Dec (U071): the tape ring shares the edge constants, so it becomes darker with a shorter reach together with the paper ring (RND-166); the ring may also take a little of the receiver colour (RND-167).

**RND-155 · The tape ring is drawn in the glue-pass tape shader with the paper ring's laws** — *Partly met* (owner: edge fibres job, tape lane T1) · deduced

- One implementation of the width and strength laws (`edgeOcclusion.ts` constants and GLSL text) serves paper and tape: `tapeFS` gets `u_edgeK` and the ambient share, the strip quad margin grows by the ring reach (3.3 mm), the ring is zero where the tape is, and tape-on-tape and tape-over-piece use the receiver's height.
- Source: Deduced from U069.
- Check: Pure test: the GLSL text equals the TS model (as for the paper ring); headless: the ring profile of a tape strip equals the paper ring profile of a sheet of the same thickness within 0.01; no NaN with an overhead light; five tape program variants compile within +15 ms each.
- Evidence: Built (19 Dec) with the paper ring's constants and GLSL text (`edgeOcclusionGlsl`, `edgeOcclusionRampGlsl`, `tapeRingAo` in `render/edgeOcclusion.ts`; `PassContext.edgeK`/`edgeClip`); unit test `render/__tests__/edgeOcclusionTape.test.ts` (7). Deviations from the design: the quad margin is `max(3.2 + tent, 3.3)` (the usual margin already covered the reach); the ring is branch-free for the clip (a nested `if` cost +75 ms compile); tape does not write the height buffer, so a PIECE lying over tape does not see the tape step yet (open, needs a tape height pass); the cast-shadow constants of the tape are unchanged. Compile cost (cold, ANGLE/D3D11, median of 5, this shared machine): +52, +28, +101, +47, +30 ms for clear, masking, washi, duct, electrical (design said +15 ms each: NOT met; about 40 percent of it is the ring's `acos` ramp and the disc coverage, the rest the shared edge law). Status Partly met. **Lane F1b (19 Dec):** compile cost after trimming the disc coverage to one end ramp that reuses the strip noise: +28, +24, +30, +24, +25 ms (kinds 0 to 4, quiet machine, median), design said +15 each: NOT met, +25 met for three of five.

**RND-156 · Tape has a thickness per kind** — *Partly met* (owner: edge fibres job, tape lane T1) · deduced

- Today every tape is 0.05 mm. The glue pass uses one table: clear 0.06, washi 0.09, masking 0.13, electrical 0.15, duct 0.20 mm (clear, washi and masking from the REAL references' notes; electrical and duct are estimates until measured); it sets the tape's ring strength, its cast-shadow fade and the height that pieces lying on it see.
- Source: Deduced from U069 (strength follows thickness) and `references/07-tapes-fasteners/NOTES.md`.
- Check: Pure test of the table and of ring monotonicity in thickness; a piece over masking tape reads a taller step than over clear tape.
- Evidence: The table (`tapeThicknessMm`, `edgeFibres.ts`) now sets the ring strength (`tapeRingStepMm`) and the view reach (`edgeOcclusionTapeStepMm` in the Renderer `edgeRingReachMm` hunk; `capture/plan.ts` NOT edited, the lead must make its reach use it). Not yet: the tape cast-shadow fade still uses 0.05 mm (kept so the cast shadow is unchanged), and a piece over tape still sees no tape step (no tape height pass). Pure test: feet 0.97, 0.95, 0.93, 0.92, 0.90 (+/-0.03) and monotonic in thickness. Status Partly met. **Lane F1b (19 Dec):** the scene reach now uses `edgeOcclusionTapeStepMm` through `ringSceneStepMm` (`capture/plan.ts`), a duct lift of 0.89 over a 2 mm board raises the reach (test in `edgeOcclusionTape.test.ts`). Still open: no tape height pass (a piece over tape sees no step).

**RND-157 · The tape ring changes the look once, and is gated** — *Partly met* (owner: edge fibres job, tape lane T1) · deduced

- Cards without tape are unchanged by the tape ring; the tape identity probe is re-recorded once (together with the edge-fibre change), after the determinism lane; the ring has gates for one-sidedness, thickness monotonicity, far-field identity with the setting at 0, and viewport equals export.
- Source: Deduced from U069 and the identity rules in `docs/ZOOM_TEXTURES.md`.
- Check: `identity.mjs --check` before the change equals the baseline; after the change only the demo, edges, print, tape and bare-card probes differ; gates G13 of `docs/EDGE_FIBRES.md` pass.
- Evidence: Designed in `docs/EDGE_FIBRES.md` sections 9.3 and 11.4. Audit 20 Dec: downgraded from Met: the evidence is only browser gates (no vitest pins identity), recorded on 19 Dec, and the 20 Dec edge-shadow changes (RND-166 constants, RND-172 floor, RND-173 tint, all of which touch the default look) have no recorded identity re-run in the requirement text, so the baseline may be stale. **Lane F1b (19 Dec):** identity re-recorded twice in fresh browsers (`identity-baseline.json`, `bare-card.json`, notes name the changes); `npm run zoom:identity` and `bare-card --check` green 6 of 6; the old baseline kept as `identity-baseline.pre-fibres.json` for `tests/fibres/identity-off.mjs`: 172 of 175 equal with the legacy torn haze, fibres 0 and the tape ring off (3 tape probes, 1 LSB, not re-measured). **19 Dec (position from gl_FragCoord):** identity-baseline.pre-fibres.json re-recorded with the patched identity script (two fresh browsers identical, 95 of 175 entries new, because the piece position noise changed everywhere); tests/fibres/identity-off.mjs 175 of 175 against it.

**RND-158 · Every edge has a little fibre texture: loose fibres and fuzz stick out** — *Partly met* (owner: edge fibres job) · user

- Cut and torn edges are not smooth vector lines: real paper edges have a fine fuzz, loose fibres sticking out beyond the cut line and a slightly lighter, grainy rim, more on soft papers and torn edges, less on coated card and photo paper, none on laser or burned edges (which have ash flakes instead). This applies to every edge: pieces, the card's own edge and the long edges and torn ends of tape.
- Source: U070 (19 Dec): "and all the edges need a little bit of texture. right now they are smooth, but in reality there would be some fibers and stuff sticking out".
- Check: Headless strip scene (every tool on every paper) RENDERED beside REAL crops: hairs per mm, length and brightness inside the bands measured on the REAL references (`docs/EDGE_FIBRES.md` sections 1.3 and 11.2 G1, G2); the owner's own look at the default.
- Evidence: Designed on 19 Dec in `docs/EDGE_FIBRES.md` (measurements of 18 REAL photographs, one by script; why edges are smooth today; the model; the table per paper and tool; gates). Related rows: CUT-012, CUT-018, CUT-023, CUT-114, CUT-123, CUT-135, RND-136, RND-137. Lane F0 built on 19 Dec (the pure law, the setting, the gate scripts); no edge draws a fibre yet, the shader is lane F1, so this stays Designed. F0 pieces: `render/edgeFibres.ts` (tables, `fibreK`, the TypeScript reference of the hair field, the GLSL text, the tape thickness table; 53 tests in `render/__tests__/edgeFibres.test.ts`, 26 more in the model, UI and plain-words tests), the strip card `harness/fibresStrip.ts` with the scene `fibres` (and the harness parameter `efib=<n>`), and `tests/fibres/` (profile G1/G7/G8, determinism G2/G3, parity G4 to G6, mutations G14, resize G15, sheet G11, UI gate G12, selftest); the GPU scripts print SKIP with the reason until F1 lands. Measured on the reference at setting 1: torn printer about 9 hairs per mm (about 0.85 long, long median about 0.52 mm), scissors Master on printer about 4.5, knife about 3.4, scissors on cardstock about 2.1; known gaps for F3: torn newsprint long hairs about 0.9 per mm (band 1.0 to 3.0) and torn watercolour long about 0.5 (band 0.5 to 2), because the probability cap of 1 per cell leaves the zones no room on soft papers. **Lane F1b (19 Dec):** built and calibrated against the REAL bands (see RND-159); the owner look is open.
- Note: 19 Dec (U071): at the normal view the hairs are to be a little bolder than true to life (RND-165); the torn haze stays removed (RND-170).

**RND-159 · The fibres are a shader-side hair field in paper millimetres, not geometry** — *Partly met* (owner: edge fibres job, lane F1) · deduced

- Hairs are hashed, tapered capsules rooted on the edge, drawn in the piece shader outside the silhouette (the reach and the piece quad grow to at most 2.7 mm) with a short dense fuzz class and a long hair class, tuft zones along the edge, rim micro-roughness and an inside lightening band. They depend only on piece-local position, the piece seed and the paper: the same at every zoom, dpi, export tile, frame origin, rotation and mirror. The old torn haze (`tornFibres`, tied to the pixel footprint) is replaced; the zoom detail pass gives up its hairs. Fibres are not in the shadow mask or the height, so they cast no ring.
- Source: Deduced from U070 and from CUT-023, CUT-094, CUT-098, RND-135, RND-137 (no pattern may re-arrange with zoom or tile).
- Check: Gates G3 to G6, G9, G10, G15 of `docs/EDGE_FIBRES.md`: determinism, hair-mask correlation >= 0.95 across S 1 to 16 and 300 to 600 dpi, tile and frame equality, rotation and mirror, no hair beyond the reach, straight mean cut line (RND-148 as amended).
- Evidence: Designed in `docs/EDGE_FIBRES.md` sections 3, 4 and 10 (shader against geometry with the cost at 300 and 600 dpi). Lane F0 (19 Dec) built the TypeScript reference of the hair field in `render/edgeFibres.ts` (hash mirrored from the NOISE chunk; the GLSL text `edgeFibresGlsl()` has one nested constant loop and one call site of the capsule, and its float helpers are evaluated as JavaScript and equal the reference within 1e-5 on 10 000 points); property tests: determinism, nested sets, orientation within 10 % at 0, 22.5 and 45 degrees, zoom and dpi independent footprint rule, rotation and mirror invariance, no coverage beyond the reach. Mutation checks (no orientation divisor, no footprint rule) fail 3 and 2 tests. Lane F1 (19 Dec): the shader (`paper.ts`, `piece.ts`), the quad margin and the Renderer wiring are in; D1 fixed with the band rule (3 x 3 cells, root within C/2 of the edge; sweep test 3 tools x 5 angles x 12 offsets within 10 %; 55 unit tests); the old `tornFibres` is only in a `?legacytorn=1` program. Identity with Edge fibres 0: 172 of 175 probe hashes equal the baseline (tape probes scale-0.707 frame and padded and phone export differ; the tape lane's shader is the open suspect, not proven). Compile bench render-piece median 2715 ms (ceiling 2946), HLSL 154740 chars (+7 %). GPU gates: G1 profile, G3 determinism and the ui-gate mostly pass; parity G4/G6, resize G15 and the mutations script still fail (measurement or tuning open). Look: see EDGE_FIBRES.md 5.2b. **Lane F1b (19 Dec):** the earlier G1/G6/G7 failures were a measuring fault (left edge unmirrored in `edgeCrop`), fixed; G1 18 PASS, G2/G3 10 PASS, G4/G5/G6 10 PASS 1 SKIP (rotated + mirrored slanted-edge row needs lane F3), G8, resize 9 PASS, selftest 13, ui-gate 73, mutations 10 PASS (M5 survives the GPU gates, killed by the unit test); no halo (hair integral S1/S8 1.11). Torn at Edge fibres 0 is clean by owner rule; the old haze only behind `?legacytorn=1`. Details `docs/EDGE_FIBRES.md` 5.2c.

**RND-160 · Edge fibre length, density and angle come from the paper and the tool** — *Partly met* (owner: edge fibres job, lane F0 tables) · deduced

- One table per paper (fibre length `tearFiberMm`, a new density factor, foil and glitter none) and per tool (torn, deckle, scissors, pinking, knife, clean, burned ash flakes, laser and folded none) gives hairs per mm, median and maximum length, width, lean, opacity, tuft rate and rim roughness; across the grain newsprint and wrapping fringe longer. Starting values are fitted to the REAL references (torn printer 6 to 12 hairs per mm with 0.3 to 1 long hairs per mm; scissors fuzz 2.5 to 6 per mm; coated card and photo nearly clean) and calibrated in lane F3.
- Source: Deduced from U070 and CUT-114, CUT-135.
- Check: Pure table tests (every paper and tool has a row, reach cap, nested density) and the profile gate G1 against REAL bands.
- Evidence: Designed in `docs/EDGE_FIBRES.md` sections 1.3, 5.1 to 5.3. Lane F0 (19 Dec) built the tables: `TOOL_ROWS` for 9 tools in `render/edgeFibres.ts` (a short dense class and a long class per tool, paper length scales for construction, parchment and the torn-cardboard bonus, a sticker density) and the per-paper field `edgeFuzz` in `model/papers.ts` (printer 1, newsprint and construction 1.4, glossy photo 0.25, foil and glitter 0, a table test that all 16 papers have one). Deviations from the design table, each commented in the code: deckle short class C 0.26 and p 0.78 (the 0.2 mm cell cannot hold a 0.3 mm hair), burned short p 0.22, length exponent 1.0 instead of 1.5 (the long median would sit at 0.62, above the band), lean uniform not gaussian. Starting values, not yet calibrated against the GPU render (lane F3). **Lane F1b (19 Dec):** tables retuned (torn S p 0.85, L densities per mm, scissors/knife widths and opacity, curl, regional lean, clumps), see 5.2c.

**RND-161 · Edge fibres follow the maker's blade sharpness; God-like keeps the paper's floor** — *Met* (owner: edge fibres job, lane F1 with the cut agent) · deduced

- Scissors, pinking, knife and deckle edges are fuzzier with a dull blade (the skill ladder's blade sharpness, later the Materials channel, times the paper's dull-fuzz factor): about 3x the hairs of Master at Daycare, with tufts; God-like is clean but never a vector line (a little under Master, a non-zero rim roughness); torn edges barely change with skill because the fibres are the paper's. No gating.
- Source: Deduced from U070 and the skill ladder rule (skill also sets material quality), CUT-123.
- Check: Gate G7 of `docs/EDGE_FIBRES.md`: counts per mm descend Daycare to God-like, Daycare to Master ratio 2 to 4.5, God-like 0.7 to 1.0 times Master, torn within 0.85 to 1.15.
- Evidence: Designed in `docs/EDGE_FIBRES.md` section 6. Lane F0 (19 Dec) built `fibreK(sharpness, paper, tool)` (cut tools clamp(0.5 + 2 (1 - sharpness) x dull factor x paper fuzz, 0.5, 3); torn through the anchors 1.15 / 1.0 / 0.85; burned, laser and folded 1) with tests F3 (non-increasing in sharpness, Daycare : Master in 2 to 4.5, God-like 0.7 to 1.0 of Master, torn inside 0.85 to 1.15). The gate G7 script is written and SKIPs until the shader (F1). **Lane F1b (19 Dec):** G7 ladder (scissors, printer): 8.6, 8.3, 5.2, 3.7, 3.2 per mm; Daycare to Master 2.3, God-like to Master 0.87.

**RND-162 · An "Edge fibres" setting in the Render tab** — *Met* (owner: edge fibres job, lane F0 UI) · deduced

- A plain setting under "Edge shadow" in the Paper section, 0 to 2, 1 = like real paper, ends None and Fuzzy (right = more), interface level all, a knob with a ragged-edge effect, per-style defaults (Cut & Glue 1.0, Cartoon 0.3, Kindergarten 1.4), stored as a finish value in the scene key; 0 skips the whole term. Skill never scales it.
- Source: Deduced from U070 and the rules: defaults look good untouched, right = more of what the title says, highest-impact settings first, no blur.
- Check: Headless UI gate (row second in the Paper section, `all`, one undo step, reset to the style value, knob key exists); setting 0 is identical to today for non-torn tools; hair set at 0.5 is a subset of the set at 1.
- Evidence: Designed in `docs/EDGE_FIBRES.md` section 7. Lane F0 built the control (19 Dec): `Finish.edgeFibres` 0 to 2 step 0.05 (missing = 1, clamped on file load, in `finishSceneKey`, kept by the working view, the file default seam is the style value as for the Edge shadow), style defaults as the fourth element of `STYLE_FINISH_EXTRA` (Cut & Glue 1.0, Cartoon 0.3, Kindergarten 1.4, Diorama 0.8, Scrapbook 1.1, Rustic 1.2, Zine 1.0, Victorian 0.9, Matisse 0.8, Silhouette 0.6, Tissue 0.8), the second row of the Paper section under Edge shadow (label "Edge fibres", ends None and Fuzzy, plain hint, `<Setting level="all">`, knob key `edgeFibres` as kind ragged, one undo step labelled "Edge fibres", changed mark and reset), `edgeFibresStrength` with the capture trim (studio 1, clay 0.3, early 3D 0). Tests: `model/__tests__/edgeFibresModel.test.ts`, `ui/panels/__tests__/edgeFibres.test.tsx`, a source scan for jargon `render/__tests__/edgeFibresText.test.ts`, and the headless real-mouse gate `tests/fibres/ui-gate.mjs` (73 PASS, 0 FAIL: 1440x900 and 1024x700 in kraft, midnight and newsprint; with `--looks` all six themes). The setting changes nothing on screen until the shader lands (F1). **Lane F1b (19 Dec):** ui-gate 73 PASS; the setting changes the screen.

**RND-163 · Printed, photo, card and tape edges get fibres by the same model** — *Partly met* (owner: edge fibres job, lanes F1 and F2) · deduced

- Printed and photo pieces use the sheet's core colour (never the picture) and their paper row (coated and RC papers nearly clean); the card's own edge shows a faint guillotine fuzz and rim grain when the table is on; masking and washi tape get fuzz on their long edges, duct a light yarn fuzz, clear film and electrical vinyl none; tape torn ends keep their profile fibres (GLU-006, GLU-119) scaled by the setting.
- Source: Deduced from U070 ("all the edges").
- Check: Gate G13 of `docs/EDGE_FIBRES.md`; torn-end gates of GLU-006 and GLU-119 stay green.
- Evidence: Designed in `docs/EDGE_FIBRES.md` section 8. Lane F0 (19 Dec) built the tape thickness table in `render/edgeFibres.ts` (`TAPE_THICKNESS_MM`: clear 0.06, washi 0.09, masking 0.13, electrical 0.15, duct 0.20 mm, `tapeThicknessMm(kind)`) and the per-kind long-edge fuzz table `TAPE_EDGE_FIBRES`, with tests; the sticker density `EDGE_FIBRE_STICKER_RHO` and the paper rows for printed and photo sheets are in the same module. Nothing draws tape fibres yet (lanes T1 and F2). **Lane F1b (19 Dec):** printed, photo, card edges draw hairs (cardstock 2.0, glossy photo 1.05 per mm); tape long-edge fuzz not drawn yet.
- Note: 19 Dec (U071): masking and washi long edges fuzzy, duct threads white and bent (GLU-122); the tape fuzz is still not drawn, status stays Partly met.

**RND-164 · The fibres are gated, change the look once, and stay inside the compile budget** — *Partly met* (owner: edge fibres job, lane F3) · deduced

- Gates G1 to G15 (profile bands, brightness, determinism, zoom, dpi, tile and view independence, rotation, skill, setting, reach and no-ring, straight edge, contact sheet, UI, mutations, resize and stretch), one identity re-record (demo, edges, print, tape and bare-card probes) proved against `edgeFibres = 0` first and re-recorded in two fresh browsers after the determinism lane, and a compile budget of at most +120 ms on `render-piece` (NFR-147 ceiling 2946 ms, measured 2578 ms).
- Source: Deduced from U070 and the performance and identity rules.
- Check: `tests/fibres/` scripts, `identity.mjs`, `compilebench.mjs --program render-piece,render-detail,render-tape-0..4`.
- Evidence: Designed in `docs/EDGE_FIBRES.md` sections 11 and 12 (build lanes F0 to F4, T1, with file ownership and order). Lane F0 (19 Dec) wrote the gate scripts in `tests/fibres/` (profile G1/G7/G8, determinism G2/G3, parity G4/G5/G6, mutations G14 with ten faults and the gate each must fail, resize G15, sheet G11 RENDERED beside REAL, UI gate G12, and `selftest.mjs`, the measuring proved on synthetic images, 13 PASS today); every GPU row prints SKIP with "lane F1 has not landed" until the shader is served, and `--force` runs the machinery against today's shader (checked: the strip card builds, exports and measures; the numbers are the old haze, not the design). The identity re-record, the compile budget and the calibration are lane F3. **Lane F1b (19 Dec):** gates G1 to G15 run; compile: render-piece 2603 ms (1.06 x the old reference, ceiling 2946 ms), reference re-recorded with a note; known red/skip rows named in the lane report.

**RND-165 · Edge hairs are a little bolder at the normal view** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- At the normal view every edge hair is drawn at least a little visible (a floor of about 0.4 px wide at about 0.15 opacity) so edges look fuzzy without zooming; above about 2x the floor fades out so hairs stay the same at every zoom (RND-159); no halo.
- Source: U071 (19 Dec, answered on the questions page), question fibres-default-zoom, answer "A little bolder".
- Check: Headless strip scene at S 1: hairs visible at the normal view; hair-mask correlation 0.95 across S 1 to 16 still holds above 2x; hair integral shows no halo.
- Evidence: Decision only (docs/DECISIONS.md, size M). Today EF_PIXW 0.8 px with area-preserving fading gives only a faint rim. Related: RND-158, RND-159, RND-160. Built 20 Dec: render/edgeFibres.ts has EF_FLOORW 0.4 px, EF_FLOOR_OP 0.15 and the efFloor weight (1 from the 0.0423 mm pixel up, 0 from 0.0212 mm down) in the TS twin and the GLSL text; the tape shader (glue/shaders.ts) includes the same efCapsule text. No baseline moved (the floor already existed). Unit tests (edgeFibres.test.ts): floor present at the normal view and never fainter than without it, absent at Edge fibres 0 (no classes, no reach), efFloor monotone, TS twin = GLSL within 1e-6. Not seen in a browser or on a GPU; G1 recalibration and the identity re-record are not done.

**RND-166 · The edge shadow is darker and falls off quicker** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- Every style gets a darker edge shadow that fades over a shorter distance: Cut & Glue strength 0.7 to 1.0 and the other style presets times about 1.4 (slider maximum 2, cap 0.9); width law R(h) = clamp(0.35 + 0.80 sqrt(h + 0.08), 0.35, 1.40) mm; falloff exponent 1.3 to 1.8; worst shadow-side reach about 2.2 mm instead of 3.2 mm. The tape ring follows the same constants.
- Source: U071 (19 Dec, answered on the questions page), question edge-shadow-strength, answer "Faint (0.7, as built)" with the note: "They all need a darker shadow with quicker fade". The note overrides the chosen option.
- Check: Edge occlusion gates G5 to G10 re-pinned; the profile at zoom 4 and 8 shows no halo and no dark outline; viewport equals export.
- Evidence: Decision only (docs/DECISIONS.md, size M; numbers derived from the EDGE_OCCLUSION.md 3.2 and 3.3 laws). Supersedes the 0.7 calibration of RND-153 as the target. Related: RND-153, RND-154, RND-155. Audit 20 Dec: BUILT in code: `render/edgeOcclusion.ts` has EO_RMIN 0.35, EO_RK 0.8, EO_E0 0.08, EO_RCAP 1.4 and EO_GAMMA 1.8 (was 1.3), and `model/sceneData.ts:231` sets Cut & Glue Edge shadow 1.0 (was 0.7); `edgeOcclusion.test.ts` (48 tests) pass. Not shown: the other styles at about 1.4 x their old strength, the re-pinned browser gates G5 to G10 (`tests/edgeao/`, not run in this audit) and a look at the result; RND-153 and RND-068 evidence still quote the old 0.85 and 0.7.

**RND-167 · The edge shadow takes some colour from the nearby pieces** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- The edge shadow is tinted a little by the colour of the paper it falls on (a saturation-limited mix, never more saturated than the receiver), on pieces and tape, with no new setting.
- Source: U071 (19 Dec, answered on the questions page), question edge-shadow-colour, answer "Tinted by nearby colour".
- Check: A red piece on white card gives a faintly warm ring; neutral papers give no hue shift; compile budget of render-shadow re-measured.
- Evidence: Decision (docs/DECISIONS.md, size L). Contradicts the neutral version 1 of docs/EDGE_OCCLUSION.md 3.5 and open question 7. Built in RND-173 (20 Dec, was misnumbered a second RND-171): receiver tint in the shadow pass and the tape ring; unit-tested (`edgeOcclusionTint.test.ts`, 7 tests pass in the 20 Dec audit), not seen on a GPU or in a browser, so Partly met.

**RND-168 · The desk shows the camera look in the view** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- In the Render view the mat and table also get the camera look (noise, tone, white balance); exports still never contain the desk; the Render-off working view keeps the plain work light.
- Source: U071 (19 Dec, answered on the questions page), question zoom-desk-capture, answer "Desk gets the camera look".
- Check: Headless: desk grain and white balance follow the capture; export contains no desk; Render off shows a clean desk.
- Evidence: Decision (docs/DECISIONS.md, size M) reverses ZOOM_TEXTURES.md Z13 Q8 (desk stays clean) and narrows RND-134. Built 20 Dec in RND-171 (headless tests only, not yet seen in a browser). Related: RND-134, RND-142, RND-171.

**RND-171 · The desk gets noise, tone and white balance from the capture (Render view only)** — *Partly met* (owner: zoom-desk-capture build) · user

- In the Render view `render-desk` applies the project capture's finishing to the mat and table: white balance and saturation, the tone curve (camera S-curve and lifted blacks, scanner levels, film print curve with push and fade, phone shadow lift, instant range), the mood grade, and sensor noise per device pixel (fine at every zoom, constant sd from zoom x dpr = 1 upward, like an 8x export, RND-142). Film grain and phone noise reach the desk as fine per-pixel noise of the same sd at mid-grey, not at the card's physical grain size. The lens parts (vignette, blur, glow, chromatic aberration, light leaks, stamps, borders) stay off the desk: the chosen default for now, to be revisited.
- Exports never contain the desk (the export path does not call it). The Render-off working view keeps the plain desk: `isWorkingView()` in `engine/workingView.ts` forces the finishing off, and a capture that is the identity (Clean, no grain, neutral light) also leaves the desk bit for bit as before (`u_capMisc.x = 0`, the shader takes the old `toSrgb` path).
- Source: U071 (19 Dec), question zoom-desk-capture, answer "Desk gets the camera look"; docs/OUTSTANDING.md zoom-desk-capture. Amends ZOOM_TEXTURES.md Z13 Q8 and RND-134; extends RND-142 to the desk.
- Check: Headless: Render off gives the same desk uniforms as no capture; a camera capture gives noise amplitudes equal to the card's `captureUniforms`; noise is deterministic and constant per output pixel above scale 1; the export path has no desk code. By eye in a browser: with Render on and a noisy camera look the mat and table show fine grain and the look's tone and colour cast; with Render off the desk is clean.
- Evidence: Built 20 Dec: `render/deskPass.ts` (`deskCaptureFor`, `deskCaptureFromUniforms`, `deskToneFit`), `render/shaders/desk.ts` (`deskCapture`, `deskTone`, 7 `u_cap*` uniforms, `DESK_CAPTURE_OFF`), `engine/workingView.ts` (`isWorkingView`), a localised call in `Renderer.present()`; tests in `render/__tests__/deskCapture.test.ts`. NOT seen in a browser or on a real GPU: the new GLSL was only checked as text and by the existing uniform-list tests (not compiled); no screenshot, no compile-time or frame-time measurement (the render-desk compile gate G11 is unmeasured with the extra code), no identity or noise-sd measurement on pixels. Not carried to the desk: per-channel parts of film curves (cross-process, push blacks, instant tints), the instant print's shoulder from 0.75, the colour scan's hard clip (a clamp), photocopy thresholding, film grain's physical size and clumps. Partly met until it has been looked at.

**RND-169 · Zoom, mat and table answers confirmed** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- The owner confirmed: Zoom to fit unchanged (card only, with a Show the whole desk action); an A3 mat for every card, growing for big cards; at least 64 px of mat stays in view when panning; zoom 8x now, 16x after the piece detail tiles, 32x ceiling; a rougher picture while panning, sharp as soon as it stops; keep the 4.5 Mpx cap on very large screens; accept soft photos when zoomed in; fine camera noise at high zoom; mat and table colours follow the app look (no per-card colours); finer mat lines (0.30 and 0.55 mm) and a 12 percent desk vignette; the mouse wheel feel stays as is.
- Source: U071 (19 Dec, answered on the questions page), questions zoom-fit-view, zoom-mat-size, zoom-pan-limit, zoom-max, zoom-pan-draft, zoom-big-monitor, zoom-photo-softness, zoom-noise, zoom-desk-per-project, zoom-desk-lines, wheel-zoom-feel.
- Check: See RND-133, RND-139, RND-140, RND-142, RND-143, RND-144, RND-147 for the checks.
- Evidence: Built: fit, pan rule (64 px), 8x limit, pan draft, 4.5 Mpx cap, finer lines, vignette. Not built: 16x (needs W4, W8), fine noise (W6), photographed table. The mat is now A3 for every card (19 Dec, lane C: `A4_MAX_CARD_LONG_MM = 0` in `render/workSurface.ts`; the tests in `workSurface.test.ts` were rewritten: tiny and small cards get A3 for both hands, big cards still grow the mat). Partly met until those land.

**RND-170 · Edge and look answers confirmed** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- The owner confirmed: the old torn haze stays removed; cardboard gets paper-like hairs and ply fuzz only on tears; snip-join tufts in rough zones; the fuzz may shift a little after a re-cut; wet glue flattening later; one Edge shadow for the whole card; the names Edge shadow and Edge fibres, both under All settings only; a lamp darkens the far side by its own physics, capped; the photographer shows as a dark reflection in photo looks only; "vet" means a CRT screen; new Kindergarten cards start with the Phone camera look.
- Source: U071 (19 Dec, answered on the questions page), questions fibres-torn-haze, fibres-board-edges, fibres-snip-tufts, fibres-stable-on-recut, fibres-wet-glue, edge-shadow-per-piece, edge-names, edge-simple-level, light-falloff, photographer-reflection, capture-vet, capture-kindergarten.
- Check: See RND-158 to RND-164, RND-153 and the capture rows for the checks.
- Evidence: Built: haze removed from the shipped program, cardboard rows, hashed tuft zones, one setting, names, level all, capture crt, Kindergarten phone. Not built: wet-glue coupling (later), photographer reflection. Partly met.

**RND-173 · Edge shadow receiver tint (built; was a second RND-171, renumbered in the 20 Dec audit)** — *Partly met* (owner: edge-shadow-colour, docs/DECISIONS.md) · user

- The edge shadow ring (pieces and tape) takes some colour from the paper it falls on: each channel of the AMBIENT occlusion only (RND-065 holds; the cast shadow is untouched) is scaled by 1 - 0.4 x clamp((channel - mean) / mean, +-0.6) of the receiver colour, faded in between a max-min of 0.03 and 0.15. A red receiver loses less red, so its ring is a deeper red; the multiplier stays within 0.76 to 1.24; no blur, no new setting, deterministic.
- Source: U071, question edge-shadow-colour. Same as RND-167.
- Check: tests `render/__tests__/edgeOcclusionTint.test.ts`: neutral and near-neutral receivers give exactly 1 (so neutral looks are unchanged), bounded, a saturated red keeps its red, shaders carry the same law behind `u_tintOn`; tsc clean, full vitest passes.
- Evidence: `edgeOcclusion.ts` (EO_TINT_*, edgeOcclusionTint, edgeOcclusionTintGlsl), `render/shaders/shadow.ts` (u_below, u_tintOn), `glue/shaders.ts` (tape ring), `Renderer.ts` (a read copy of the colour target under the shadow quad when the edge shadow is on; no copy and no tint when it is 0); 7 tests in `edgeOcclusionTint.test.ts` pass (audit 20 Dec). Not seen in a browser: no GPU run, no compile re-measure of render-shadow (one extra texture tap, no loop), no timing of the extra colour copy per piece, no screenshot of a red piece on white card, no identity-baseline image run (neutral papers are exact 1 by construction).

**RND-172 · Every piece darkens a little toward its edge on all sides (omnidirectional edge shadow floor)** — *Partly met* (owner: edge-shadow-all-sides) · user

- Besides the key-shifted Edge shadow ring, every piece gets a symmetric ring (the unshifted ring times EO_FLOOR = 0.5, taken as the larger of the two, never summed) on every side, the light-facing one included, so corners darken toward the edge whichever way the light points. Scales with the Edge shadow setting (0 = none), capped by AO_CAP, in mm at every zoom, deterministic. Tape strips are not changed.
- Source: Owner request of 20 Dec: the layers all need a slight drop shadow, or ambient occlusion in all directions, not just light dependent; corners get a bit darker toward the edge even though the light points at the corner.
- Check: Unit: the light-facing side has a ring at default settings and a longer tail than before; with an overhead light lit and shadow side agree; K 0 gives 0; AO_CAP holds; the GLSL twin matches. Headless render of a default card, not yet looked at.
- Evidence: 20 Dec: `render/edgeOcclusion.ts` (EO_FLOOR, edgeOcclusionAoWithFloor, eoAoFloor in GLSL), `render/shaders/shadow.ts` (a second disc-filtered coverage tap centred on the pixel), `render/__tests__/edgeOcclusionFloor.test.ts`, `docs/EDGE_OCCLUSION.md` section 13. Not seen in a browser: the shader was not compiled on a GPU here and the look was not judged; the 0.5 fraction is a pure-function estimate. The lit side already had a ring AT the edge (about 4 to 26 percent of the ambient at default strength 1.0), so the floor mainly lengthens its tail.

**RND-202 · A photo on the desk is framed by hand** — *Partly met* (owner: team/next-photographer) · user

- From a ready view the person goes round the card, higher or lower, tips the camera, zooms (0.5 to 5 times), comes nearer or further and moves the card in the frame: on the picture itself (drag, Shift and drag, wheel or pinch to zoom, + and - on the picture), by keys and by sliders, with "Back to the ready-made view" and a choice of the picture's shape. The camera never goes under the table or into the card, and never sees past the table or the wall. "Only the card" is not framed. The choice is remembered.
- Source: owner, 26 Dec (the backlog row "Photo with the desk: framing, angle, and whoever takes it").
- Check: `raytrace/photo/__tests__/framing.test.ts` (limits on lying, wide, open, standing and pop-up cards; preview against photo corners).
- Evidence: In the program since 26 Dec; good on the review page (26 Dec 10:41: "yes, can I also zoom?"). Zoom: round 6, tried by mouse and keys in the window (buttons, slider, wheel at the pointer, keys). Partly met until the zoom is out and looked at.
- Second round (26 Dec): no Zoom slider in the window; zooming and moving the camera are done in the picture, from the moment the card lies on the table, with a quick drawing that follows the hand until the photo is there. Owner: "zoom shouldn't be a slider, but instead part of fine-tuning the view. I really just want to be able to move the camera and zoom in the view window".

**RND-203 · The shadow of one hand with a phone** — *Partly met* (owner: team/next-photographer) · user

- One switch, off at first: "Shadow of a hand with a phone", with a fold-out "Adjust the shadow": "Shadow size" (right = larger; life size at the end), "Shadow strength" (right = darker) and "Softness" (right = softer). One hand holding a phone is the only choice, with every camera look, so that an old-camera picture reads as a filter on a phone photo. The shadow is soft and never deep, yet can be told for a phone and fingers. It is a body in the traced scene, never in the picture; the lamps are moved, nothing is painted. Where no shape can be had (a card that stands) there is only a little soft shade.
- Source: owner, 26 Dec, the same words; and on the review page 26 Dec 10:39: "can you make the shadow softer? [...] the only shadow I want as an option is 1 hand holding a phone [...] I still want to be able to use the phone shadow for all camera types." 26 Dec, with three photos of real ones: "I want it a bit weaker than this so it's visible, but not distracting"; "I like the weaker shadows"; "Just add a slider for shadow strength"; "Yeah, expandable settings for adjusting". On the review page: "the shadow is too large".
- Check: `raytrace/photo/__tests__/person.test.ts` (nothing in the picture or before the lens, the arms reach, the shadow lies on the card as asked, the card keeps its light).
- Evidence: Third round, in main since 26 Dec (c8adcfcd): looked at on a lying card from three views, by window, evening and candle light, with the 2000s digicam, close up and zoomed. The two hands, the pocket camera and the whole person are gone; a choice of them that was remembered becomes the one hand. Fourth round (26 Dec): in the middle of the slider the shadow keeps 56 to 64 % of the light and is a little cooler, against 20 to 57 % in the owner's real ones; liked by the owner. Looked at at three strengths in four lights and three views. Partly met until it is in main.

### Rows added later

**RND-187 · The tape date stamp fits a tall card** — *Met* · deduced

- On a card taller than 4:3 the VHS date stamp is no larger than a 4:3 picture of that width makes it. Tapes saved before keep their size.
- Source: backlog ("VHS date stamp too large at the default", RND-095).
- Check: stamp width against card width on a tall card, and a stored tape without the mark.
- Evidence: `render/__tests__/osd.test.ts`; seen in a headless VHS render of a tall card, 25 Dec (stamp about 0.31 of the width).

**RND-199 · Different kinds of thread look like different things, and as good as the hand** - *Partly met* (owner: "Can you also work on thread realism?"; the sewing as it was at Weekend crafter and up was marked good and stays) · stated

- In a photo and Ray traced: lacing wool in a small child's sewing (thread over 1.3 mm) is furred, uneven and splits; sewing thread of a good hand is as approved. Knitting yarn made from now on (`sewV: 2`) is softer and furrier, also a little in Standard; string is unchanged. Yarn saved before is drawn as before.
- Below Weekend crafter a torn needle hole is dark under the edge near the lamp and shows the card's cut side and fibres on the far side. At Daycare the thread ends in a loose overhand knot, not a scribble.
- Weak: floss (flat, silky) was tried and left out, being no clear gain at normal size; the lamp side of a hole is taken to be upper left; Standard's sewing thread of a good hand is unchanged.
- Test: `raytrace/shape/__tests__/yarnKinds.test.ts`; `craftbox/__tests__/threadV2.test.ts`.

**RND-200 · Pipe cleaners in the craft box** - *Partly met* (owner; skill decides how true and how neat) · stated

- A third kind of yarn (Craft box, Yarn, Kind of yarn): a furry wire 6 mm across (4 to 8), bent in curves, in the yarn's colours. Drawn in Standard, 3D paper, Ray traced and photos. A poor hand kinks it, presses the fur flat in places and leaves more wire sticking out (and glue shows, as with yarn); a God-like hand bends it true.
- Airy, with no core (owner, 26 Dec: "All the pipe cleaners look too dense"): hairs run from the twisted wire outwards in bundles wound like a screw, trimmed to one length, paper showing through the outer part; short glints of wire in the parting along the middle. A poor hand leaves a short stub of wire (under 2 mm).
- Very fine, slightly wavy hairs in small tufts, deep in the chosen colour; a glint of wire only now and then. Measured (photo, 26 Dec): light rim/middle 1.19 green, 1.42 red (real green 1.26); red fur is the chosen colour, green darker (lightness 0.20 for 0.30).
- Weak: outline more bristly than a real one (roughness 0.06 to 0.07, real 0.03); a close-up of tight loops takes some 15 minutes as a photo; the tinsel kind is RND-213; it burns like yarn and the wire does not stay behind.
- Test: `craftbox/__tests__/pipeCleaner.test.ts`.

**RND-204 · White glue under a line dries clear** - *Partly met* (deduced: white glue dries clear and thin, and a line of wool is glued with a thin line under it) · deduced

- New yarn and pipe cleaners: the glue lies under the line, a little coming out at the sides here and there, more at Daycare, none at God-like; dried clear, the paper under it a little darker, with a soft shine. Yarn saved before keeps its white puddle.
- Weak: in a photo it is barely visible on white paper.
- Test: `raytrace/shape/__tests__/seepLaced.test.ts`.

**RND-205 · Careless laced holes have the form of real punched holes** - *Partly met* · deduced

- Thread and wool laced by a poor hand, in photos: the holes are those of the hole form of version 2 (dented, torn paper, open through the sheet). Standard, 3D paper and Ray traced keep the needle holes as the owner approved them.
- Weak: a photo shows them differently from the other views.
- Test: `raytrace/shape/__tests__/seepLaced.test.ts`.

**RND-201 · New wool looks like wool in every view** - *Partly met* · stated

- Knitting yarn and laced wool made from now on, in Standard, 3D paper and Ray traced: round plies with soft folds, the whole yarn round with the lamp at upper left, fine bowed fur, ends that part. Yarn saved before, cord and sewing thread are drawn as before; photos are as the owner marked them good.
- Weak: redder and finer in its plies than the photo; the lamp side is fixed at upper left in the colour.

**RND-206 · The fold of an opened card is a soft valley in photos** - *Partly met* · stated

- Cards made from now on (`softFold`): the two pages meet in a slightly rounded bend with shading on both sides and only a faint worn trace. Cards saved before keep their fold as it was.
- Weak: a faint dotted pale edge still shows close up; the real one is smoother.
- Test: `raytrace/shape/__tests__/foldMark.test.ts`.

**RND-207 · Pipe cleaners laid over each other throw no loose shadows** - *Partly met* · stated

- In photos the upper one lies down among the lower one's hairs, which are pressed flat under it. This also changes photos of cards saved before, only where two pipe cleaners cross.
- Weak: one small dash remains beside the hook of the candy cane.
- Test: `raytrace/shape/__tests__/pipeOnPipe.test.ts`.

**RND-208 · Light and shadow in a photo are as in real photos of paper cards** - *Partly met* (owner: realism first; one side of a card may be darker than 30 % in photos: "Yes, as uneven as real photos are", 26 Dec) · stated

- Measured in 37 real photos of one sheet or card: the darker side against the lighter one 11 % by day and 20 % by lamp in the middle (one in ten 28 and 43 %). Ours on a bare card, 72 photos: by day 9 to 12 % before and 12 to 16 % now, by lamp 7 to 9 % before and 15 to 19 % now.
- Each photo has its own limit for how much darker a side or corner of the card may be (ninths of the card, finished picture), drawn from what 33 real photos show: by day 30 to 55 %, by lamp 18 to 64 %, half of them above 38 %. One card by lamp, five shots: 23 to 31 % before, 13 to 45 % now. It is worked out for each photo from the lamps, the bend, the colour of the card and the exposure, and the main lamp goes further away, or a little higher, where it would be more.
- Large cards too: a card of 26 by 35 cm had its window 5.6 m away and was lit evenly.
- Shadows beside pieces, where one is seen: 1.6 mm wide in the middle by day (1.3 before; 2.1 in 11 real photos), and about as dark as real ones. Unglued rims stand higher, and the points of a strip of grass mostly stand up, each by its own amount; less from a Master, not at all at God-like.
- Looking into a standing card one page lies in more shade than the other, darkest beside the fold, in the first photo and most others.
- Cards saved before get the new light as well when a photo is taken anew; the camera stands where it did.
- Weak: on a small card our lamps seldom come past 45 % by themselves (real: one in ten past 64 %, larger sheets). By lamp shadows beside pieces are still narrow (a tenth to a fifth wider than the 0.9 mm before 26 Dec; real 2.1): a lower lamp would help, but a test holds it above 22 degrees.
- Test: `raytrace/photo/__tests__/limit.test.ts`, `raytrace/photo/__tests__/photo.test.ts`, `raytrace/__tests__/looseTips.test.ts`.

**RND-209 · White paper by a warm light is warm in a photo, whatever the lamp is called** - *Met* · deduced

- A main light of the colour of a lamp (a window set to 3500 K or warmer) is balanced as a lamp is: white paper is a little warm and inside the owner's limits by lamp. Before, it went by the kind of lamp and came out bluish (found by copying a real card).
- Owner, 26 Dec, on the first version: "The card looks too yellow now. Somewhere midway between the before and after". A window with warm light is now set halfway: white paper has about 0.86 of blue against green (0.98 before, 0.74 in the first version), and shots differ less. Lamps are as they were.
- Daylight windows (4000 K and up) are as they were.
- Test: `raytrace/photo/__tests__/lampWhite.test.ts`.

**RND-210 · Yellow and orange paper are as bright in a photo as on real photos** - *Partly met* · stated

- The photo's camera gives strong yellow, marigold and orange a little more light (`WARM` in `raytrace/photo/wgsl.ts`). Yellow gains about 4 levels of value out of 100, orange about 1. White, grey, red, green and blue are the same to the level.
- Weak: orange was already near the top of what a picture holds (its red is 249 of 255), so it hardly changes.
- Test: none of its own; measured by hand on plain sheets before and after.

**RND-211 · A shape coloured in with a felt pen is no row of even stripes** - *Partly met* · stated

- In drawings made from now on (stroke mark `e: 3`) every pass of the hand is its own: more or less ink, a little broader or narrower, a dark pool where it turns round and here and there a dry streak. The line stays where it was drawn.
- Saved drawings (no mark, or `e: 2`) look as they did; written words are as before.
- Weak: it shows most in fillings; a filling of very even passes still looks rather tidy.
- Test: `build/marks/__tests__/feltEdge.test.ts`.

**RND-212 · The oak table looks like wood from close up too** - *Met* · stated

- The pores are about 40 % narrower and much lighter than before 26 Dec, so they no longer read as black holes.
- Test: `raytrace/photo/__tests__/table.test.ts` (nothing breaks); the look was judged on pictures.

**RND-213 · Tinsel pipe cleaners, the shiny kind** - *Partly met* (owner; not yet judged) · stated

- A fourth kind of yarn (Craft box, Yarn, Kind of yarn: "Tinsel"): flat strips of metal film about 0.3 to 0.7 mm wide (at 6 mm), in uneven bunches round two twisted wires, of uneven length, some bent, curled at the tip or cut at a slant, the wire showing between. Silver, gold, red, green and blue in the colour setting. Thickness, bending by skill, glue and crossing are those of the pipe cleaner; glued down it rests lower, on its lower strips.
- Each strip lights up or goes dark by itself: about one in four flashes nearly white with a breath of the dye (less white in Standard, so that red stays red). In Standard, 3D paper, Ray traced, photos and the exported picture. In a photo the strips and wires are shapes of their own.
- Measured on a green stem in a photo against a close real photo: 13.8 % of its pixels nearly white (real 12.5 %), 48 % deep dark (real 34 %).
- Fuzzy pipe cleaners, yarn and cards saved before are drawn as before.
- Weak: not yet judged by the owner; a burnt stem is drawn in a photo from its flat picture, as the fuzzy one is, and looks stiffer; a punched hole cuts it in the flat views but not in a photo; no photo of one tinsel stem lying alone on paper was found to compare with.
- Test: `craftbox/__tests__/tinsel.test.ts`.
