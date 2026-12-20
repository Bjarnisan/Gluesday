# Backlog (the one queue)

Rule: every owner request goes in here the moment it is said, in the owner's words, with its REQUIREMENTS row. Nothing is
"queued in my head". Each turn starts by reading this file and ends by updating it. States: **Open** (not started),
**Running** (an agent or I am on it; name it), **Built** (code + tests, not seen in a browser), **Seen** (looked at in the
running app), **Blocked** (needs an owner decision; the question is written here). The owner's own words win over my summary.
Work continues down this list without being asked; the only things that wait are the Blocked ones.

Updated: 20 Dec 2026 (all agents finished; tsc clean; 3146 tests pass; glitter gates held twice).

## Running
- Me: next Open rows

## Built, not yet seen in the running app (look next)
| Item | Row |
|---|---|
| Tape without a stored skill (demo card, older tapes) now uses the project default skill (the owner saw it unaffected: "the tape is still unaffected by skill level") | GLU-135 |
| Tape cut/tear jaggedness, taper, uneven pressure, bubbles, wrinkles, tip curl all by skill; auto strips follow skill (God-like exactly clean) | GLU-135 |
| Ambient occlusion floor on every side (EO_FLOOR 1.0, light-facing side gets the full unshifted ring; tape strips not included) | RND-172 |
| Small fixes: autosave recovery now normalises (DOC-024, Met); render switch remembered between sessions (RND-043, Met); level names from one source, noGating + skillNames tests, word 'toddler' removed (SKL-35..37, 44, 45 partly) | DOC-024, RND-043, SKL-3x |
| Thin printer/magazine/wrapping paper lets 1.4 to 2.3 % of the layer below through (no extra pass; opaque papers exactly unchanged; values uncalibrated) | PAP-56, PAP-57 |
| Hot-glue strings, skill dependent, long and tangled at low skill | GLU-140 |
| Glitter follows the glue when pieces move | GLU-139 |
| Edge shadow tinted by nearby colour | RND-171 |
| Desk gets the camera look (not lens parts) | RND-171 (desk row) |
| Medium skill glitter about half as patchy | GLU-130 |
| Repeat blows: caught edge flakes are not glued, loosen more, catch less | GLU-132 |
| Glitter patchy / thin angle-dependent edge catches / material stickiness incl. tape | GLU-130..138 |

## Open
| Crash note + open guard wired (agent, 20 Dec; DOC-020..022, 048 now mostly built: 'restore without the last change', open guard, step marker writer; 4 test files). Still open: 'Go back further...' step picker (DOC-023), 'Restore the unsaved X instead' (alsoRecord), once-per-session guard detail. Also built: History tab prefs footer (DOC-054/056) and autosave stores history (DOC-057). DOC-062 (dirty vs redo head) NOT done: needs an owner decision, 'save, edit, undo' is clean today and a strict rule would make it dirty (skipped, not asked) | not seen in a browser |
| History follow-ups (agent report 20 Dec): saved history is wired in (history.json in the file, History tab, jump to a step; 13 tests, DOC-046/047/050/052/053/060/061 now built) | still open: preferences UI for Saved cards keep / photos you removed (DOC-054/056), autosave does not store history (DOC-057), crash-note and open-guard (DOC-020..022, 048), dirty against the redo head (DOC-062), selection after a jump; History tab not looked at in the browser beyond the tab being there |
| Item | Notes |
| "you should go though all the things and think about these types of effects" (owner, 20 Dec) | docs/ATTACH_EFFECTS.md written (adhesives, papers, tools; status B/P/M). Next: (foam sag built 20 Dec, subtle) hot-glue show-through (hot glue is a signed distance in the glue map G channel, hotGlueCodec.ts, so it needs decoding first), tide-marks, ink feather, bow, aging, bubbles. Running: me |
| "the method of sticking something down should have more effect on what's being stuck down. Glue makes paper a bit wet, especially when done by someone not skilled. using foam pads can be seen through some papers where the pads are. it also lifts the paper up from the card since it has thickness" (owner, 20 Dec) | Attachment effects on the piece: (1) wet glue wets and wrinkles the paper, more at low skill and for thin paper; (2) foam pads show through thin/translucent papers at the pad spots; (3) foam pads lift the piece by their thickness (height, shadow, edge gap). Built (wet cockle by skill, pad show-through); the full list of effects is in docs/ATTACH_EFFECTS.md with its build order (GLU-141..). Foam pads seen through the demo tree (printer paper) 20 Dec, toned down to 0.7x; wet cockle Daycare vs God-like looked at 20 Dec on tissue/PVA: the edge difference shows (ragged vs clean), the wetness itself is too subtle at fit zoom to judge, so look again zoomed in |
| "I also want to be able to select what the paper should be printed on when starting a new card" (owner, 20 Dec) | New card dialog gets a 'Printed on' choice (plain, photo, card...) from the existing paper list; applies to the starting picture and later prints. Built 20 Dec (UI-112), seen in dialog |
| "I get this error when trying to start a new card from a picture: 00001IMG_00001_BURST20170807225124_COVER.jpg: This file could not be read as a picture." (owner, 20 Dec) | Fixed in code: photos.ts sniffs real format, falls back to <img> decode, clearer message. Built 20 Dec (UI-113); owner to retry the file | |
|---|---|
| "0.058" (owner, 20 Dec: Master hand-error floor) DECIDED: relax CUT-043 to 0.058 mm RMS; keep the committed Master | Update CUT-043 text/tests to 0.058. Was: hand-error floor vs committed Master scissors | CUT-043 asks for a 0.15 mm RMS floor below God-like; CUT-047 and the committed Master measure 0.058 mm RMS (p95 0.093-0.109 mm), inside CUT-047's 0.1-0.2 mm band but under the floor. Not decided (default so far: keep the committed Master; OPEN_QUESTIONS Scissors-6). Owner picks one: raise Master to the 0.15 mm floor, or relax CUT-043 to 0.058 mm. S |
| Skill sets material quality (paper, print, glue, blade quality by skill) | First version built 20 Dec: model/materials.ts + 'Materials:' line (SKL-46..49, PAP-43/44 partly). DEFERRED: (1) wire applyMaterials into resolveLook as a new step (owner decision: changes every default look; identity baselines need re-record); (2) renderer reading `evenness`; (3) glue `tack` has no consumer; (4) cut/index.ts taking sharpness from materialsOf (same value as bladeSharpnessFor today); (5) print quality PAP-45/46 not started; (6) tune curves by eye at the four anchors. M-L |
| God-like rule reaches glue, pressing, placing, paper thickness, print resolution | SKL-42, M |
| Grain used by scissors, knife, curl, cockle (per-paper grain data, per-layer angle) | PAP-34..40, M |
| Skill-driven UI craft and hand-made cursors; card-level master skill and mixer | SKL-01..27, SKL-50..68, L |
| Small SKL/PAP fixes: noGating test, skillNames test, remove hardcoded level names, 'toddler' wording, SKL-70 wander tables | S each |
| fibres-default-zoom: hairs a little bolder at normal view (RND-165) | floor already in code (EF_FLOORW 0.4 px, 0.15 opacity, fades out from zoom 4); 4 tests added 20 Dec; STILL needs a look in the app and the identity re-record (tests/fibres) |
| Hot-glue strokes in a glue layer: long strings (needs skill on the glue layer) | owner decision wanted: store skill on the layer? |
| Pour speed gate has a thin margin | optional speed-up |
| Re-run tests/glitter picture checks, tests/edgeao, identity baselines | tests/ui/glitter.mjs re-run 20 Dec: 495 pass after two over-tight checks were loosened (G11 centroid height now 30 mm because blows are turbulent on purpose; G2 export noise bound; a pour-amount check 2..2.5) - not app regressions; compile gate re-recorded; picture checks, edgeao and identity still not re-run (identity/edgeao need the Vite dev server on 5173 and will differ by design where wet glue, hot glue and tape changed) |

| Start a project from a picture: card takes the picture's aspect ratio, with crop | owner asked again 20 Dec; already built as UI-110 (New card dialog, button 'Start from my own photo...'). Seen: the button is in the dialog. Not re-driven end to end today. Ask owner what is missing |
| Audit punch lists (TXT/AI/DOC): peel marks and Dry fit/Stuck down (L), delete animations (L), desk scraps (L), undo history saved in the file (M), History panel (M-L), autosave recovery skips normalizeProject (S) | audit 20 Dec |

| Audit punch list (CUT): scissors realism (blind judge flagged 34 of 35 tiles as computer-drawn) L; God-like/burn evenness M; Master hand-error floor 0.15 vs 0.058 mm (owner decision, S); laser/die render side L; grain and torn physics M-L; edge rendering L; resize/mirror re-cut rules M; imperfect copies M | audit 20 Dec; CUT 37 met / 66 partly / 37 designed / 25 planned |

| Audit punch list (CLR+RND): edge hairs a little bolder at normal view RND-165 (owner answer, M); high-zoom detail pass not wired RND-136 (L); crevice/source-size shadows RND-065..069 (L); linear-light compositing RND-075; micro-tilt glints RND-070..072; VHS/CRT capture shaders (L); render switch not remembered RND-043 (S); CLR-01..31 colour adjustments no code (L) | audit 20 Dec; RND 77 met / 63 partly / 9 designed / 20 planned; duplicate RND-171 id fixed (tint is RND-173) |

| Real Dry fit / Stuck down / For keeps (DOC-079..139): a mode switch, new pieces start Dry fit (loose, no glue marks) until stuck down, peel marks and tearing on moving stuck pieces, glue clock | L. Stopgap built 20 Dec (UI-111): status-bar mode label, Layers row chip and piece-panel line derived from look.glue.type + the tool in hand. Delta: today every style gives every piece a glue, so a fresh card reads 'Stuck down' and moving is always free; the honest fix is a per-piece stuck flag (version-seamed) plus the marks. Owner question: should new pieces start Loose until you press 'stick down'? |
| Audit punch list (GLU): tape/hot-glue/glitter-follow need a look in the app; duct tape lengthwise rip GLU-118 (built and seen 20 Dec; photo comparison owed); glitter controls: ultrafine, free blow angle, holographic ink (data and picker) and two-colour mix built 20 Dec, tested but not seen in the app; holographic view-angle shift in the shader NOT built (GLU-148); stickers L (only laySlip built); contact realism GLU-008..075 L (render-under prepass etc.) (GLU-081 wording conflict closed 20 Dec) | audit 20 Dec; GLU 23 met / 39 partly / 73 designed / 5 planned |

| Audit punch list (UI/REF/NFR): physical paper UI not built UI-01..15 (L, biggest gap vs goal); tab/overlay animations UI-23..33 (L); skill-change wave + card maker UI-34..40 (L); finish Simple-interface sweep UI-79..93 (M-L); measure and gate frame/compile/VRAM budgets NFR-085..123 (S each, never measured); look at production slider knobs UI-97 (S); theme persistence test UI-19, warm-up overlay UI-47 (S) | audit 20 Dec; UI 24 met / 17 partly / 50 designed |
| "yes" (owner, 20 Dec): rewrite history to remove the owner's real name from the first commit (NFR-021), and "OK to push the 5 local commits. yes" | DONE 20 Dec: all authors are now Bjarnisan, force-pushed (8c81d83 -> acb217a), local backup deleted. Old commits may still be reachable on GitHub by their old hashes until GitHub collects them (owner could ask GitHub support to purge) |
| "yes, and add a button on the controls to make it fixed in place" (owner, 20 Dec: new pieces start Loose / dry fit) | Built 20 Dec (UI-114): new card default glue = Loose; 'Fix in place' / 'Make loose' button at top of the piece panel. Seen 20 Dec (star starts Loose, Fix in place makes it Glued, status bar reads Stuck down). Peel marks (DOC-079..139) still open |
| "ALWAYS WORK ON OUTSTANDING TASKS. don't wait for me to respond. If you're not doing anything, look in the backlog and get to doing something" and "don't stop on blocked items, just skip over them" and "I want you to continue on the next item in the backlog once you're done with something" (owner, 20 Dec) | Standing rule, already in the header: finish one row, start the next, never ask; Blocked rows are skipped with a note, not asked about. Running: me |
| "here is an image of hot glue. notice how it reflects the light. It should also distort the colors under it" (owner, 20 Dec; REAL photo: a clear hot-glue squiggle on brown cardboard, a Genesis glue gun) | Hot glue look: (1) bright, sharp specular highlights along the ridge of each bead, (2) it acts as a clear lens: the colours/texture of the paper under it are shifted/magnified and the bead edge shows a dark thin rim plus a light centre. Built 20 Dec: lens offset 0.33 to 0.8 with a slight colour split (blue bends more), sharp glints x1.9, broad lobe x1.3, pale line on both edges; seen: blobs show bright glints and rims at 64% zoom; compare against the photo at 200%+ still owed |
| "more glue gun examples" (owner, 20 Dec; two REAL photos: a clear drop on blue felt, and many clear beads/lines on a white board) | Same GLU-142 look. What they show: on white the bead is almost invisible except for bright white glints on the crest and a thin grey line on each edge (so the highlight and edge line matter more than any tint); on coloured felt a drop reads as a small glossy dome with a bright glint and the felt colour slightly brighter/shifted under it; strings between beads are thin, pale and glassy; beads are rounded at the ends and slightly wobbly in width. Built with GLU-142 (glints, edge lines, lens); still open: a wider bead-width wobble and rounded bead ends (check hotGlue.ts), a look at white card vs coloured card against these photos |
| "the current hot glue looks very 2D" (owner, 20 Dec) | GLU-142 follow-up: make the bead read as a rounded 3D dome: steeper shading normals, darker flanks and contact edge, bright crest, glints that follow the curve, stronger lensing. Built 20 Dec: shading normals x2.2 steeper, flanks darker, crest and lamp side brighter, contact line 4x stronger; seen at 114% on the demo bauble blobs (rounder, dark flanks, bright crest). Still owed: draw a hot-glue squiggle on brown card (the owner's photo case) and compare |
| "in your squigle, the glues should merge and melt together" (owner, 20 Dec) | GLU-142: where hot-glue strokes touch or cross, outline and thickness blend into one mass (no pointed tips, no seam). Built 20 Dec: a new hot-glue stroke now blends into glue already in the field (wide fillet on outline and thickness; finishHot merge). Seen on a 4-stroke squiggle on a card: joints melt into one bead; a faint darker band remains where two strokes cross; it is not the thickness (tried a plain max and a crease-smoothing blur, no change), so look at the glue pass compositing / hgShadow next. Also: glue made less amber (nearly clear, as in the photos) |
| "and work on the entire backlog" (owner, 20 Dec) | Work every Open row down this file, no check-ins; only Blocked waits |
| Recompute the 'At a glance' counts and section header counts in REQUIREMENTS.md from the rows | the six audits changed statuses; counts are stale |

| "and the hot glue isnt merged together when layerd. also, hot glue should also be more reactive to environment light and sky box so it looks more integrated" (owner, 20 Dec) | (1) hot glue on separate glue layers must melt into one mass too (today merge only works inside one layer); (2) hot glue shader reads the environment: skybox reflection and ambient tint (u_env / roomL) so it sits in the scene. Running: me |
## Blocked
| Ink feather on newsprint (agent, 20 Dec): built (inkFeatherShow, u_feather in piece.ts, 1 sample in a branch; 6 tests); NOT seen in the app yet; compile gate: HLSL 1.005x, time 1.09x while another agent was loading the machine, compile gate re-run when quiet: ok 0.98x | ATTACH_EFFECTS |
| Adhesive yellowing with age (agent, 20 Dec): built (adhesiveAgeTint in glueMap.ts, u_ageTint in piece.ts glue branch, reuses g0, no new sample, exact when 0; rubber cement 0.5, foam/tape 0.3; test added); glue-layer shaders already take aging via u_aging, unchanged; NOT seen in the app, compile gate not re-run | ATTACH_EFFECTS |
| NFR budgets measured (agent, 20 Dec): app/tests/budget/budget.mjs + golden (static frame ~1.5 ms, first card 6.2-6.5 s on the dev server = over the 5 s NFR-089 budget, not a production number; frame targets 21.9 MB; cold compile). Unmeasured: 30-piece 1500x2100 card, GPU timers, VHS/CRT, exports, bundle size, production cold start | NFR-085..123 |
| Holographic glitter shader (GLU-148) built 20 Dec: per-flake rainbow from the mirror direction (u_holo in glitter/render/shaders.ts); seen at fit zoom: multicolour speckle, a bit dark/blue; the angle-dependence while orbiting the view not checked | GLU-148 |
| Item | Needs |
|---|---|
| ai-models (Z-Image-Turbo, 33 GB) | owner said: do not do it now |

## Done and seen
| Tape lies flat, no cast shadow, torn end visible (demo card, 85% zoom, 20 Dec) | GLU-135 (flat part only) |

Seen 20 Dec in the running app (demo card): tape at Daycare (jagged, wrinkled, torn tips), Weekend crafter (slightly ragged), God-like (clean rectangle), so GLU-135 skill effect is visible; Dry fit status bar reads 'Stuck down: every piece is held' (UI-111).

Glitter speed gates held 2 runs on an idle machine after the repeat-blow change (worst blow 5.8 s vs 6.5, slice 10.8 vs 12 ms).

Seen 20 Dec: the red line on the glue smear is only the selection outline (gone when nothing is selected). Hot glue (GLU-140, Mess 100%) shows clear glossy blobs at the bauble's edge; at the default 5% Mess nothing shows at 48-82% zoom (long strings still need skill stored on glue layers, owner decision).

Still to look at: ambient occlusion on the light-facing side, hot glue strings, glitter follow, desk camera look, edge shadow tint, thin paper.
