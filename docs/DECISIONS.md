# Owner decisions

The owner answered all 76 open questions on 19 Dec 2026 via the questions page. This file records each answer, the note where one was written (notes are binding and override the chosen option where they differ), and what it means for the build. The questions with their options are in docs/OPEN_QUESTIONS.md and the design documents named in each question; the requirements that carry these decisions are the rows citing U071 in docs/REQUIREMENTS.md (Appendix A, U071).

How to read the tables: "Consequence" says what the answer changes for the user; the work, files and conflicts per item are in "Work this creates" below. An answer that equals what is built or already designed needs no work (size none).

## Edges

Hairs, fuzz and torn edges of paper (docs/EDGE_FIBRES.md).

| Question id | Question | Owner answer | Note | Consequence |
|---|---|---|---|---|
| fibres-default-zoom | Edge hairs at the normal view: true to life or a little bolder? | A little bolder | - | Every hair is drawn at least a little visible (about 0.4 px wide, faint) at the normal view, so edges look fuzzy without zooming. More visible, less true. |
| fibres-torn-haze | Remove the old soft haze on torn edges for good? | Remove it | - | Torn edges show only the sharp hairs and the white torn band; no haze. |
| fibres-board-edges | Do cardboard and foam board edges show hairs? | Hairs on cardboard, layer fuzz only on tears | - | Cardboard gets paper-like hairs; ply fraying only where torn. |
| fibres-snip-tufts | Tufts where a scissor cut starts and stops: exact or approximate? | Rough zones now | - | Hashed tuft zones near snip joins; exact join placement is not planned. |
| fibres-stable-on-recut | Must the edge fuzz stay exactly the same when a piece is re-cut? | Accept a small change after a re-cut | - | After a resize above about 13 percent the fuzz may shift; zoom, export, rotation and mirror never shift it. |

## Tape and glue

Tape edges, wet glue, glue drying and hot glue.

| Question id | Question | Owner answer | Note | Consequence |
|---|---|---|---|---|
| fibres-tape-edges | Should tape edges be a little fuzzy by default? | Fuzzy long edges | The threads for duct tape are white and do not stick straight out but have a bend, since it is soft. | Masking and washi get a fine fibre fuzz along the long sides, duct tape a light one made of white, bent threads. Torn ends stay as they are. |
| fibres-wet-glue | Should wet glue flatten the edge hairs now or later? | Later | - | Hairs stay fluffy over wet glue for now. |
| glue-drying-default | Should Kindergarten glue still be drying when the card opens? | Set for every style | - | Glue looks dry and finished. |
| hot-glue-strings | Hot glue strings are short. Make them longer? | Longer strings | - | Strings of 20 to 150 mm that can leave the piece. |

## Look and rendering

Edge shadow, light, thin paper and camera looks (docs/EDGE_OCCLUSION.md).

| Question id | Question | Owner answer | Note | Consequence |
|---|---|---|---|---|
| edge-shadow-strength | How strong should the shadow be where one piece lies on another? | Faint (0.7, as built) | They all need a darker shadow with quicker fade. | The ring gets darker and fades out over a shorter distance, on every style and on the tape ring. |
| edge-shadow-colour | Should the edge shadow take the colour of the paper it falls on? | Tinted by nearby colour | - | Shadows pick up some colour from the pieces around; more real on saturated paper. |
| edge-shadow-per-piece | Can one piece have its own shadow strength? | Whole card only | - | One slider for the card. |
| photographer-reflection | Show the photographer as a dark shape in shiny things? | On in photo looks only | - | Photo looks show the reflection; Studio, Scanner lamp and the working view do not. |
| light-falloff | How strongly may a lamp darken the far side of the card? | Per lamp, capped | - | A candle darkens the far side a lot, a window barely. |
| thin-paper-see-through | Should thin paper let the card show through? | Let light through | - | A dark card shows faintly through thin paper; slower. |
| capture-vet | What did you mean by "vet" in your list of camera looks? | CRT screen | - | Scan lines, glowing dots, curved glass. |
| capture-kindergarten | Which camera look should Kindergarten cards start with? | Phone camera | - | Slightly casual, like a snapshot. |

## Glitter

Glitter behaviour and controls (docs/GLITTER.md).

| Question id | Question | Owner answer | Note | Consequence |
|---|---|---|---|---|
| glitter-startup-cost | When should the 0.1 second glitter preparation happen? | Prepare at first glitter use | - | Cards open as before; the first glitter draw waits a moment. |
| glitter-follow-pieces | Should glitter follow the glue or piece it was poured on? | Follow the glue | - | Glitter on glue moves with the piece or group it sits on. |
| glitter-pick-stray | Click stray glitter on the card to select it? | Layers panel only | - | Pick glitter in the list. |
| glitter-glue-dries | Should glue painted for glitter dry if you wait? | Stays wet | - | Glitter always sticks. |
| glitter-blow-scope | Does one Blow move all loose glitter on the card? | All loose glitter | - | One breath moves everything loose. |
| glitter-blow-direction | Which directions can you blow? | Eight directions | - | A small dial sets the direction; Daycare never blows towards you. |
| glitter-pour-again | When pieces under glitter change, offer to pour again? | Show a quiet chip | - | A small offer in the panel; you choose. |
| glitter-under-pieces | Should glitter under a later piece show through as bumps? | Show ridges | - | Heaps and seams show faintly through paper above. |
| glitter-stars | Should glints have star-shaped sparkle rays? | Later as a camera option | - | An optional camera setting later. |

## Zoom and view

Zoom, pan, the mat and table, and camera look on the desk (docs/ZOOM_TEXTURES.md).

| Question id | Question | Owner answer | Note | Consequence |
|---|---|---|---|---|
| zoom-fit-view | Should the default view show the desk around the card? | Keep fit as it is | - | Card fills the window; "Show the whole desk" is offered. |
| zoom-mat-size | How big should the mat on the table be? | A3 for every card | - | Same A3 mat for every card, growing for big cards. |
| zoom-pan-limit | How far may you pan away from the card? | At least 64 px of mat stays in view | - | Pan far, but not off the mat. |
| zoom-max | How far should you be able to zoom in? | 8x now, 16x later, 32x ceiling | - | The plan. |
| zoom-pan-draft | While panning zoomed in, show a rougher picture until you stop? | Rougher while panning | - | Smooth panning; slightly soft while moving. |
| zoom-big-monitor | Sharper zoom on very large screens, or less memory? | Keep the cap | - | Light on memory; a little soft on very large screens. |
| zoom-photo-softness | Accept that photos look soft when zoomed in? | Accept soft photos | - | Honest: paper texture sharp, photo soft. |
| zoom-noise | At high zoom, should camera noise be fine or big? | Fine noise | - | Matches an 8x export; film grain keeps its physical size. |
| zoom-desk-capture | Should the desk get the camera look too? | Desk gets the camera look | - | Noise, tone and white balance apply to the desk too. |
| zoom-desk-per-project | Choose the mat and table colours per card? | Follow the app look | - | No new setting. |
| zoom-desk-lines | Finer mat grid lines and a lighter edge darkening? | Finer and lighter | - | Matches real mats. |
| wheel-zoom-feel | How does the mouse wheel zoom feel now? | It feels right now | - | Nothing to change. |

## Interface

Simple and All settings, menus, names and card picture.

| Question id | Question | Owner answer | Note | Consequence |
|---|---|---|---|---|
| edge-names | What should the two new edge settings be called? | Edge shadow and Edge fibres | - | Names as built. |
| edge-simple-level | Should the edge settings be in the Simple view? | Only in All settings | - | Simple stays short. |
| glitter-simple-controls | May the glitter panel have four controls in the Simple view? | Four controls | - | Steps, Colour, Amount and the action button all show. |
| interface-simple-default | Is Simple the right first view, and are the names right? | Simple first, names as they are | - | First run shows Simple, one switch shows everything. |
| interface-position-first | Should Position be the first section of a piece panel? | Keep the order | - | Paper first; Position third. |
| interface-height-simple | Show Height in the Simple view on depth styles such as 2.5D? | Show it in Simple on depth styles | - | The 2.5D styles show a Height row in Simple; flat styles do not. |
| interface-menus | Should the menus change in the Simple view? | Leave the menus as they are | - | Complete menus at both levels. |
| interface-compact-cards | Make the preset and style cards smaller in Simple? | Keep the big cards | - | Easy to recognise; more scrolling. |
| interface-ideas | Should the Generate ideas list follow the card style or season? | Ideas follow style or season | - | The suggestions change with the card. |
| interface-kindergarten-name | The style and the skill level are both called Kindergarten | Keep the style name | - | The style stays "Kindergarten Art Time". |
| interface-colour-range | Rename the wand slider "Colour match" to "Colour range"? | Colour range | - | Right means a wider range of similar colours. |
| interface-render-off | What should the Render switch show when off, and is it remembered? | As built | - | Working view when off; every start begins with Render on. |
| interface-daycare-stepping | Is the choppy Daycare motion too much for daily use? | Keep the choppy steps | - | Daycare looks hand-animated. |
| piece-defaults-kinds | Default skill and glue per kind of piece? | One default for all | - | Simple, as built. |
| card-picture-move | Should the card picture be movable and zoomable now? | Now | - | You can zoom and move the picture on the card. |

## Layers and groups

Groups, locked pieces, picking and turning (docs/LAYER_GROUPS.md).

| Question id | Question | Owner answer | Note | Consequence |
|---|---|---|---|---|
| layers-delete-locked | Deleting a group that holds a locked piece | Refuse the whole delete | - | Nothing is deleted until you unlock the piece. |
| layers-pick-inside | How should you pick one piece inside a group on the card? | As built | Second click on the same item should select only that one. | Click picks the group; a second click picks only the clicked piece; Alt+click picks one piece at once; rectangles pick whole groups. |
| layers-depth | How deep may groups go, and what comes first? | One level first | - | As built. |
| layers-list-height | Make the Layers list taller when the card has groups? | No change | - | Closed groups, auto-reveal and the splitter handle it. |
| layers-group-words | Are the new group messages worded right? | They read fine | - | Nothing changes. |
| layers-glue-turn | Should glue strokes turn with a group? | Glue turns too | - | Turning a group also turns its glue strokes. |

## Skill and cutting

Skill levels, roughness and editing modes.

| Question id | Question | Owner answer | Note | Consequence |
|---|---|---|---|---|
| skill-master-level | How good exactly is Master paper artist? | Keep almost perfect | - | Master edges are very clean (0.058 mm average error). |
| skill-roughness-slider | The Roughness slider barely changes shapes | Widen the slider | - | Roughness visibly changes edges. |
| forkeeps-barrier | After leaving For keeps, can undo still go back over those steps? | Undo goes back | - | As designed. |
| new-card-mode | Which mode should new cards start in? | Dry fit | - | Gentlest start; stick down when ready. |

## Files and assets

Saved history, AI models and licensing.

| Question id | Question | Owner answer | Note | Consequence |
|---|---|---|---|---|
| history-steps | How many undo steps should a saved card keep? | 150 steps | - | Longer history, bigger files. |
| ai-models | Should I add bigger AI models? | Add the 33 GB image model | - | Best picture quality; a large download. |
| personal-or-public | Is Gluesday only for you, or public? | Treat it as public | - | Only permissive licences; no private data in the repository. |

## Other

Stickers, desk scraps and the photos the owner will take.

| Question id | Question | Owner answer | Note | Consequence |
|---|---|---|---|---|
| sticker-look | What should "Make it a sticker" look like? | Glossy vinyl, 1.5 mm white border | - | Looks like a shop sticker. |
| sticker-letters | Lettering turned into stickers: one sticker per letter? | One sticker per letter | - | Like an alphabet sticker sheet; letters move on their own. |
| sticker-laying-slip | Should a sticker slip a little when you lay it down? | Small slip when laid | So it depends on skill level. | A bounded slip every time a sticker is laid, larger at low skill, none at God-like. |
| desk-scraps-pictures | Should scraps and blown-off glitter show in exported pictures? | Off by default | - | Pictures show only the card; a per-card switch turns scraps on. |
| desk-scraps-default | Should scraps appear on the desk at all by default? | On | - | Scraps appear as you cut. |
| desk-tools | Should the desk show tools such as scissors, a glue stick and a ruler? | No tools | - | The card stays the focus. |
| photos-edges-tape | Can you take photos to measure edges, tape and hot glue? | I will take them | - | Numbers get calibrated to the owner photos. |
| photos-glue-glitter | Can you take photos of glue, glitter and stickers? | I will take some | - | These looks get tuned to the owner photos. |
| photos-lighting | Can you take photos of lights, foil and a phone flash? | I will take some | - | Light and glint numbers get tuned. |
| photos-tears | Can you take photos of tears, curls and cut sizes? | I will take some | - | Tear and mistake numbers get tuned. |

## Work this creates

Every item that is not "none", by size (S: a constant, a default or a small rule under 30 lines; M: a feature or a calibration pass inside one area; L: a cross-cutting change with new data, formats or backends). "matches build" is false when the answer differs from what the code does today. Nothing in M or L has been started; shaders were not touched.

### Size L (5)

| Id | Work | Files | Conflicts or needs |
|---|---|---|---|
| edge-shadow-colour | The edge shadow pass reads the height buffer and coverage, not the receiver colour. Tinting needs the receiver albedo under the ring (the piece or card colour beneath) in the shadow pass or a second tap, a saturation-limited mix (for example ring colour = receiver colour darkened, blended at about 35 percent, never more saturated than the receiver), the same for the tape ring, a UI-less default (no new slider), and gates for no hue shift on neutral papers. Compile budget of render-shadow (49 to 52 ms estimated of 70 ms) must be re-measured. | app/src/render/edgeOcclusion.ts; app/src/render/shaders/shadow.ts (not touched); app/src/glue/shaders.ts (tape ring, not touched); app/src/render/Renderer.ts | EDGE_OCCLUSION.md 3.5 and open question 7 (version 1 is neutral, colour bounce later with R-07) and RND-065 (the ring acts only on the ambient share: the tint must also be an ambient-share tint). Needs the receiver colour, which the shadow pass does not read today. Raises compile cost against the 70 ms ledger and the identity baselines. |
| glitter-follow-pieces | GLITTER.md 1.3: a glitter layer has no position; the deposit is a card-sized lattice in card coordinates (GLS1 format). Following needs each flake (or each deposit lattice) tied to the glue stroke or piece that holds it, transform updates on move, scale, rotate and group turn, undo of those moves, render per owner, interplay with blow and pour, and a deposit format version bump through the migration seam (no old reader needed). Do together with layers-glue-turn because glue strokes must turn with a group first. | app/src/glitter/model.ts; app/src/glitter/deposit/format.ts; app/src/glitter/sim/*; app/src/glitter/render/glitterPass.ts; app/src/state/groupTurn.ts | GLITTER.md 1.3 "known limitation" and 1.8 render (card-space deposit); the default was "accept for now". Needs the layers-glue-turn change (glue strokes must carry a transform first). |
| ai-models | The 33 GB generator is Z-Image-Turbo (REQUIREMENTS AI row: "only with the user OK", now given). Add a ModelSpec in backend/ai/config.py (pinned revision, licence checked at that revision, size_gb), a download entry in download_models.py (start.ps1 fetches models up front), a generate backend and a third quality tier next to fast (SDXL-Lightning) and quality (FLUX.2 klein), VRAM manager rules for a 10 GB card (the full model will not fit in 10 GB: use offload, a quantised variant or staged loading), a disk-space check and an honest progress message before a 33 GB download, status in the AI status dialog, and tests. | backend/ai/config.py; backend/download_models.py; backend/ai/generate.py; backend/ai/vram.py; app/src/ai/client.ts; app/src/ui/dialogs/AiStatusDialog.tsx | 10 GB VRAM reference limit (vram.py), 33 GB of disk, an offline runtime (models fetched up front, CCC_ALLOW_DOWNLOAD off), first-run time, and the public rule below (permissive licences only: confirm the licence of the exact revision). OPEN_QUESTIONS AI-Q2 default was "No". |
| thin-paper-see-through | The paper table already has translucency and showThrough values, but only transmitting papers (tissue, vellum, newspaper, parchment) take the costly path (frosted blur reach 3.5 mm, an RGBA16F colour read). Give thin office, magazine and wrapping paper a faint cheap see-through (no frost) from the table values, with a gate that white paper on white card does not change and a dark card shows at most a few percent through, and measure the time and the S_eff cost (ZOOM_TEXTURES.md Z19 FROST columns). | app/src/model/papers.ts; app/src/render/Renderer.ts; app/src/render/shaders/ (not touched); app/src/render/viewRegion.ts | OPEN_QUESTIONS Paper-Q4 default (stay opaque); RND-146 memory and frame budgets; the frost reach of transmitting sheets raises the view apron; identity baselines for the thin papers change. |
| hot-glue-strings | hotStrings() in hotGlue.ts stamps 3 to 6 mm strands (0.045 to 0.09 mm wide) inside each piece glue field. Real strings run 20 to 150 mm, so they need a card-level overlay owned by a piece: its own layer or attachment, drawn above neighbours, own undo and file format, a view and export plan that handles a reach of up to 150 mm (the tile apron is 3.5 mm today), and low visibility on white paper at low mess as in the real photos. Calibrate to the photos the owner will take (photos-edges-tape). | app/src/glue/hotGlue.ts; app/src/glue/hotGlueShader.ts (not touched); app/src/glue/hotGlueCodec.ts; app/src/render/capture/plan.ts | GLU-121 and REF-49: strings live inside the piece glue field and the render model is one quad plus a 3.5 mm apron per piece; a 150 mm string breaks that model. OPEN_QUESTIONS default was "keep short strings". |

### Size M (10)

| Id | Work | Files | Conflicts or needs |
|---|---|---|---|
| fibres-default-zoom | Today EF_PIXW = 0.8 px is a width floor with area-preserving fading, so sub-pixel hairs only give a faint rim. Add the visibility floor of EDGE_FIBRES.md 13.1 (min width about 0.4 px, opacity floor about 0.15) in the TS reference and the GLSL text (EDGE_FIBRE_GLSL_CONSTANTS), fade the floor out above about 2x zoom so zoomed views stay honest, recalibrate the G1 bands at S 1, re-record the identity baseline. The shader file itself is not touched in this pass. | app/src/render/edgeFibres.ts; app/src/render/shaders/paper.ts (not touched); app/src/render/__tests__/edgeFibres.test.ts; tests/fibres/ | EDGE_FIBRES.md 13.1 default was honest and the real-photo calibration rule (RND-160 bands were measured at honest widths). A floor in pixels also conflicts with RND-159 (hairs identical at every zoom, hair-mask correlation 0.95 across S 1 to 16): the floor must fade out with zoom. "No blur, no halo" default rule: keep the floor faint and check the hair integral. |
| fibres-tape-edges | The per-kind table TAPE_EDGE_FIBRES exists (masking 3 per mm, washi 2 per mm plus long hairs, duct 1.5 per mm 0.2 to 0.6 mm) but no tape shader draws it (only edgeFibres.ts and its test use it; RND-163 says so). Build the draw in the tape fragment shader with the shared hair law; add a colour and a bend field to the tape rows: duct threads white (scrim yarn, not the grey film) with a strong curl and little lean (soft threads lie bent), masking and washi keep the paper colour. Torn ends keep their profile fibres. | app/src/render/edgeFibres.ts; app/src/glue/shaders.ts (not touched); app/src/glue/tapeLook.ts; app/src/render/__tests__/edgeFibres.test.ts | EDGE_FIBRES.md sections 8 and 9 draw tape hairs in the core colour as straight-leaning capsules: the note overrides that for duct (white, bent). Tape program compile cost is already above the design (+24 to +30 ms against +15 per kind, RND-155); duct thickness 0.20 mm is still an estimate (photos-edges-tape). |
| edge-shadow-strength | The note overrides "keep 0.7" (0.7 is only the Cut & Glue preset in STYLE_FINISH_EXTRA). New numbers derived from the EDGE_OCCLUSION.md 3.2 and 3.3 laws: strength: Cut & Glue 0.7 to 1.0 ("like real paper") and every other style preset times about 1.4 (diorama 1.75, cartoon 0.85, kindergarten 1.55, zine 1.25, scrapbook 1.4, victorian 1.25, rustic 1.4, matisse, silhouette and tissue 1.1), all under the slider maximum 2 and the AO_CAP 0.9; reach: width law R(h) = clamp(0.35 + 0.80 sqrt(h + 0.08), 0.35, 1.40) mm instead of 0.50 + 1.10 sqrt(h + 0.08) capped 2.00 (EO_RMIN 0.5 to 0.35, EO_RK 1.1 to 0.8, EO_RCAP 2.0 to 1.4: printer 1.01 to 0.72 mm, cardstock 1.21 to 0.87, cardboard 2.0 to 1.4); falloff shape exponent EO_GAMMA 1.3 to 1.8 (steeper foot, shorter tail, d90/d50 about 1.6 instead of 2.0 to 2.1). Worst shadow-side reach falls from 3.2 mm to about 2.2 mm, so EDGE_AO_REACH_MM 3.3 can drop to about 2.3 (smaller view apron, better S_eff, see ZOOM_TEXTURES.md Z19). The tape ring shares these constants, so it follows. Re-pin the profile tables and tests, re-run the edgeao gates G5 to G10 and re-record the identity baseline; check the word thresholds of the slider (none, faint, natural, deep) and look at zoom 4 and 8 for a halo or dark outline. | app/src/render/edgeOcclusion.ts; app/src/model/sceneData.ts (STYLE_FINISH_EXTRA); app/src/render/__tests__/edgeOcclusion*.test.ts; app/src/model/__tests__/styleDefaults.test.ts; tests/edgeao/; app/src/render/shaders/shadow.ts (generated text only, not touched) | EDGE_OCCLUSION.md 10b and RND-153: real glued-flat photos show only a 3 to 6 percent hairline and E1 calibrated Cut & Glue down to 0.7; the owner now asks for darker, which overrides that calibration for the default (real loose-stacked paper is darker, so the look moves towards it). GLU-065 (lit side at most 0.5 L*) and RND-068 (hairline width) are refined again. The constants feed GLSL text, so the generated shader text changes even though no shader file is edited. Identity baselines change once more. |
| glitter-blow-direction | blow.ts drives every flake towards the top. Add a direction (8 steps of 45 degrees) to the hop and seam handling, a small dial in the Blow flyout, the last direction kept as a preference, and at Daycare the three downward directions are refused or clamped. Pure-sim tests per direction. | app/src/glitter/sim/blow.ts; app/src/glitter/sim/seams.ts; app/src/glitter/actions.ts; app/src/glitter/ui/GlitterFlyout.tsx; app/src/glitter/text.ts; app/src/glitter/skill.ts | GLITTER.md 1.7 (top only, dial left for later). A dial adds a fifth control to the Simple flyout, which has four (steps, Colour, Amount, button; glitter-simple-controls): put the dial under All settings or in a small pop-up. "Daycare never blows towards you" is behaviour, not a gate (skill ladder rule: no gating). |
| zoom-desk-capture | ZOOM_TEXTURES.md Z13 Q8 keeps the desk clean (light direction from the rig, colour tinted 50 percent). Give render-desk the capture finishing (noise, tone, white balance) in the view: run the desk through the same finish pass as the card composite, or draw the desk before the capture pass. Exports still never contain the desk. Ask later whether lens parts (vignette, depth of field) should also reach the desk. The shader files are not touched in this pass. | app/src/render/deskPass.ts; app/src/render/Renderer.ts; app/src/render/shaders/desk.ts (not touched); app/src/engine/workingView.ts | ZOOM_TEXTURES.md Z13 Q8 and RND-134 (mat and table follow only the light and zoom rules). Interface-render-off as built: Render off shows the working view with no camera, so the desk must stay clean there. RND-142 (noise per output pixel) must then cover the desk too. |
| interface-height-simple | Today Height is level "all" for every style. Give styles a depth flag (diorama and any style with board layers) and make the Height section level follow it ("simple" on depth styles, "all" elsewhere) in the piece panel sections; update budgets.ts (props:image says Not shown: Height), the "Not shown here" wording in wording.ts, and run a headless usability test (Simple on a 2.5D card shows Height; Simple on Cut & Glue does not). | app/src/model/styles.ts; app/src/ui/panels/EveryPiece.tsx; app/src/ui/panels/LookSections.tsx; app/src/ui/level/budgets.ts; app/src/ui/level/wording.ts | OPEN_QUESTIONS UI-A7 default was "All settings only"; SIMPLE_INTERFACE.md budgets are fixed per surface, so the budget for depth styles grows by one. Still not a skill gate (UI-90): the level depends on the style, not on skill. |
| interface-ideas | QUICK_PICKS in prompts.ts holds 33 ideas, all Christmas. Give every idea a theme tag, add roughly 30 to 60 new ideas (winter, birthday, spring, summer, autumn, general), choose the list from the card style (for example Victorian Scraps leans to its own set) and from the date season, and show about a dozen; December keeps the Christmas set. No setting is added. | app/src/ui/ai/prompts.ts; app/src/ui/ai/GenerateDialog.tsx; app/src/ui/ai/__tests__/uiTextAi.test.ts | OPEN_QUESTIONS UI-A10 default was "keep Christmas ideas for now". Supports the decision that Gluesday is not Christmas only. Any test that pins the 33 ideas must change. |
| card-picture-move | RND-150 is Planned. Add zoom and two offsets to the card picture (model fields with defaults zoom 1 and offsets 0 so today centred crop stays the default and the identity does not change), the crop maths in the card picture draw, a small control in the card panel (two sliders and a reset, or a drag mode) as one undo step, zip round trip with the version seam, and a headless usability test. | app/src/model/types.ts; app/src/model/ (normalise); app/src/ui/panels/ (card panel); app/src/render/Renderer.ts | PIECE_DEFAULTS.md PD-4 default was "later"; the default view (zoom 1, offsets 0) must stay the centred crop of UI-101. |
| layers-glue-turn | state/groupTurn.ts rotates every layer except glue ("glue smears only change position"), and ui/viewport/geometry.ts treats glue rotation as 0. Rotate the glue stroke points (or give the stroke a transform) about the group centre, re-rasterise the glue map, keep one undo step, and cover mirror, flip and nested picks; glue under a group turn must not drift from its piece. | app/src/state/groupTurn.ts; app/src/ui/viewport/geometry.ts; app/src/model/groupsOps.ts; app/src/glue/ | OPEN_QUESTIONS UI-G15 default (accept for now). Needed before glitter-follow-pieces. |
| skill-roughness-slider | At 100 percent the slider moves a shape by about 0.01 of 255. Widen the mapping so the end of the slider gives a clearly visible rough edge (several times the amplitude), as part of the next cutting calibration pass; the default stays 0 and the skill ladder order must not change. | app/src/cut/scale.ts; app/src/cut/region.ts; the Roughness slider mapping in app/src/ui/ | CUT-043 and CUT-047 bands: roughness adds on top of skill and must not break the ladder order (God-like stays clean). |

### Size S (6)

| Id | Work | Files | Conflicts or needs |
|---|---|---|---|
| glitter-startup-cost | glueProgramList() in gluePass.ts adds GLITTER_PROGRAM (comment: compiled with the glue ones), so warmUp compiles it for every card. Remove that entry; the glitter pass compiles its program on the first draw (glitterPass.ts: "compiled on first use"), and optionally prime it when the glitter tool is first chosen so the first pour does not hitch. Update the warm-list tests and the NFR-148 note. Not applied in this pass (needs the warm-list tests and a first-draw check). | app/src/glue/gluePass.ts; app/src/glitter/render/glitterPass.ts; app/src/glue/__tests__/ | GLITTER.md 1.14 Q8 default was "keep at start-up"; NFR-148 compile ledger; a first-use stall must not reach the first pour (prime on tool select). |
| sticker-laying-slip | STICKERS_DESIGN.md S-Q4 and S-Q18 fix the bound at 8 degrees and 4 mm for everybody. Amend it to scale with the skill ladder (full 8 degrees and 4 mm at Daycare, shrinking through Kindergarten, Weekend crafter and Master, 0 at God-like: no mistakes), reusing the existing sticker skill channels (GLU-108 to GLU-110). Doc and ledger change now; code when stickers are built. | docs/STICKERS_DESIGN.md; docs/REQUIREMENTS.md (GLU-108) | S-Q4 default was one fixed bound; the skill ladder rule (God-like has no mistakes) now applies to the slip. Consistent with GLU-108. |
| zoom-mat-size | Built: A3 floor, but A4 for cards whose long side is at most A4_MAX_CARD_LONG_MM = 135 mm. Every preset (smallest A6 148 mm) already gets A3; only a tiny custom card (no custom sizes exist yet) would get A4. To follow the answer exactly set A4_MAX_CARD_LONG_MM to 0 and rewrite the A4 cases in workSurface.test.ts. Not applied: no reachable card is affected today and four tests assert the A4 rule. | app/src/render/workSurface.ts; app/src/render/__tests__/workSurface.test.ts | ZOOM_TEXTURES.md Z13 Q2 and Z16 (b) (A4 for tiny cards only). |
| layers-delete-locked | Today state/groupOps.ts deletes the unlocked pieces and keeps the locked ones with the line "N locked pieces stayed". Change it so any locked piece in the pick (alone or through a locked group) stops the whole delete, with the one line "Locked pieces cannot be deleted (unlock them first)" and no undo step; update groupOps and groupsOps tests and the message tests. Not applied (not a constant). | app/src/state/groupOps.ts; app/src/model/groupsOps.ts; their tests | OPEN_QUESTIONS UI-G1 default (locked stay, rest deleted); LAYER_GROUPS.md delete rules and the "stayed" message of UI-G14. |
| layers-pick-inside | Built behaviour (Viewport.tsx: a click picks the outermost group, a second click without a drag goes one level down; Alt picks just the piece) already matches the note for one level of groups. Verify with a headless click test that a second click on an already picked item leaves only that item picked, also for a piece that is not in a group, and add the test if missing. | app/src/ui/viewport/Viewport.tsx; app/src/ui/viewport/groupCanvas.ts | None; one level of groups only (layers-depth). |
| history-steps | DONE in this pass: DEFAULT_FILE_HISTORY_STEPS 50 to 150 (format.ts) and the unit tests in prefs.test.ts. The footer choices stay Off, 20, 50, 150. The 1 MB history.json write cap still trims a heavy card before 150 steps (the file says how many were left out). | app/src/project/history/format.ts; app/src/project/history/prefs.ts; app/src/project/history/__tests__/prefs.test.ts | OPEN_QUESTIONS Hist-1 and DOC-054 said default 50 (both updated). Saved files grow; gate G1 (deflated size at 150 steps) and the 1,000,000 byte write cap still apply. |

### Done in this pass

- history-steps: DEFAULT_FILE_HISTORY_STEPS is now 150 (app/src/project/history/format.ts) with its unit tests in app/src/project/history/__tests__/prefs.test.ts.
- interface-colour-range: already built before the answer (label "Colour range"); no change.
- new-card-mode and desk-scraps-default: no code exists yet (editing modes and scraps are designed, not built), so there was no default to change.
- zoom-mat-size and glitter-startup-cost were not applied in that pass (each needs test rewrites beyond a constant); both were applied later on 19 Dec (lane C): the mat is A3 for every card (`A4_MAX_CARD_LONG_MM = 0`), and the glitter program leaves the warm-up list and is compiled and primed when the glitter tool is chosen (GLU-126).
- Also applied on 19 Dec (lane C): glitter-blow-direction (eight directions, a pad in the Blow step; Daycare turns S and SE to E and SW to W; GLU-125), skill-roughness-slider (`roughFactor()` in cut/scale.ts, 0.6 to 3.0, presets unchanged; SKL-70), sticker-laying-slip (the pure function `sticker/laySlip.ts`, amended in STICKERS_DESIGN.md S-Q4 and S-Q18; GLU-127), and history-steps (the history.json write cap raised from 1 MB to 4 MB; DOC-244).
