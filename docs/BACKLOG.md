# Backlog (the one queue)

Rule: every owner request goes in here the moment it is said, in the owner's words, with its REQUIREMENTS row. Nothing is "queued in my head". Each turn starts by reading this file and ends by updating it. States: **Open** (not started), **Running** (an agent is on it; the branch is named), **Built** (code and tests, not looked at), **Seen** (looked at in the running app), **Waiting on owner** (the exact question is written here and on the review site), **Blocked**. The owner's own words win over any summary.

Standing orders (owner, 20 Dec): "ALWAYS WORK ON OUTSTANDING TASKS. don't wait for me to respond. If you're not doing anything, look in the backlog and get to doing something", "don't stop on blocked items, just skip over them", "I want you to continue on the next item in the backlog once you're done with something", "and work on the entire backlog". Owner, 22 Dec: "Every now and then you should check if I have answered anything and add to the plan" (answers come in on the review site).

Updated 22 Dec 2026. Rewritten that day from three audits: stale, double and finished rows were dropped. Earlier text, look-check logs and agent notes are in the git history of this file, in PROGRESS_21DEC.md and in ATTACH_EFFECTS.md.

## Running

| Item | Notes / row IDs |
|---|---|
| "I want to try to up the realism. I want one group of agents to continue on the backlog. I also want you to investigate and impliment what more can be done to up the realism. Work as much in parallel as you can." (owner, 21 Dec) | Light and paper built and seen together (`team/realism-light`, `team/realism-paper`), in test on `team/integrate`. Left: edges and print, last part of `team/realism-paper` |
| "I want a second team to re-create the program using threejs for rendering. Hopefully actually creating in 3D will help." (owner, 21 Dec) and "Being able to swap between render modes is the best option" | `team/three` and `team/three-*`: one app with a render mode switch: Standard, 3D paper, Ray traced |
| "And I want you to investigate the posibility of rendering the card using ray tracing" (owner, 21 Dec) | `team/raytrace` and `team/raytrace-*`: works in the app as a render mode; films, surfaces and a reference comparison left. `docs/RAYTRACING.md` there |
| "you should tell the threejs and raytracing agents that they can spin up sub-agents to help them", "they have way too much to be able to do on their own" (owner, 22 Dec) | Done: both leads split their work |
| "I want you to use more agents for random experiments and then review if it's something we want to use" (owner, 22 Dec) | `exp/craftbox` (buttons, googly eyes, cotton wool, yarn), `exp/film` (stop-motion film of how the card was made), `exp/crayon` (crayon, felt-tip, pencil). Next: a card that folds open, paper sounds, photographing your own paper. Nothing merges without the owner's yes |
| "The White Line through the crease is the same color as the way. I think it looks unrealistic" (owner, 22 Dec, clear sticker over a paper edge) | `team/glitter`: the ridge gets its brightness from the light, is broken along its length and takes the colour under it |
| "Skill level should also determine how evenly the glue is diposited. Daycare should be really blobbily applied while someone really skilled can deposit it evenly as they apply" (owner, 22 Dec) | `team/glue`, after the step fix and the droplet light, which the owner approved |
| Printing and sending: right size in the file, PDF, "What is it for?" in the export dialog (docs/research/PRINT_AND_SEND.md T1, T2) | `team/print-send`. T3 fold, bleed and crop marks, T4 cut-out kit (question on the site), T5 short film: after that |
| Minimal version (docs/MINIMAL_VERSION.md), approved by the owner 22 Dec ("good"). Answers: "Ask the first time" what opens, Daycare letters "Yes, the same as today", "Capitals", "These ten, and 17 May next" | `team/minimal`: recipes and `composeCard`, then a grid of real cards, then the screen |
| Found by the spec: Master too close to Weekend crafter and Kindergarten to Daycare on whole cards | Open, small. The "!" and the folded ribbon are fixed (f008a8f) |
| Layout by skill: a child places things differently, not only with a shaky hand (docs/research/COMPOSITION.md on `research/composition`) | Running on that branch: arrange engine and sample cards for the owner to judge. After that: colour sets per theme and level, an "Arrange for me" button, both only if the owner wants them |
| "Day care looks a bit weird. I think it needs to have a harder time sucking to the path. Since it's wobbly in output it should also wobble in position, height as well" (owner, 22 Dec, hot glue) | `team/glue`: one hand model for position, height, speed and trigger |
| The interface's paper follows skill: `--craft-*` is published but no stylesheet reads it | `team/ui-craft-paper` |
| Paper bending (docs/research/PAPER_BENDING.md): wet-glue ridges run across the grain and should run along it (check first); fold with tilt and cracked print; lifted corners in 3D; a card that opens (question on the site) | Open. The first two after the light and paper merge, since they touch `piece.ts` |
| Occasions other than Christmas (docs/research/OCCASIONS.md): neutral defaults, birthday sample card, 22 new shapes | `team/occasions`. Later: recipes into the minimal version, two-colour layers and ground strips, the tile that fits the season first |
| Craft box: buttons, googly eyes, cotton wool, yarn. Owner: "Yes, build it" (22 Dec) | `team/craftbox`: layer kind, better cotton and yarn, tool, speed |
| A card that opens. Owner: "All four pages at once" (22 Dec) | `team/open-card`: design in docs/OPEN_CARD.md, then model, page switching, saving. Opening view in 3D later |
| Folded cards: "Yes, with a blank inside or a typed message". Cut-out kit: "Yes, pieces printed in colour" (owner, 22 Dec) | `team/print-send`, after size and "What is it for?" |
| Making-of film. Owner: "Yes, build it", "Those animations are really good!" (22 Dec) | `team/film`: marks only after glueing, hand, better tools, tape from a roll, MP4, preview with steps left out |
| "I want animations like this for placing and moving cards as well" (owner, 22 Dec) | `team/place-motion`, after the rips |
| Drawing and handwriting. Owner: "Yes, both drawing and handwriting" (22 Dec) | `team/crayon`: handwriting first with Norwegian letters, then look, then the drawing tool |
| "These experiments are really good. You should start more. Take risks. Og i don't reject any you're not trying wild enough ideas" (owner, 22 Dec) | Running: `exp/mechanical` (pull-tabs, split pins), `exp/breath` (blow on the card), `exp/timemachine` (50 years in the attic), `exp/cat` (paper cat on the desk), `exp/lantern` (lit from behind at night). Second batch, after "remember to also work on more of the wild concepts" (22 Dec): `exp/tiny` (walk around inside the card), `exp/sibling` (a little sibling helps), `exp/envelope` (post you tear open, one file to send), `exp/musicbox` (the card plays itself). Next: burn it with a match, pop-up from a flat card, origami, photographing your own paper |
| Torn edges, owner on the site 22 Dec: "While the torn paper looks super realistic, it shouldn't always be front side ripping off. Sometimes it's the back side. Then we don't get a white edge, but the paper is more see though because it's thinner" | `team/edge-sim`: about a third back-side stretches, print to the edge, thinner and more see-through |
| Master's tears: "A little less for Master" (owner, 22 Dec) | `team/edge-sim`: about 0.33 mm on average, gate moves to match |
| Arrange button: "Yes, add an Arrange button" (owner, 22 Dec). Moves, turns, resizes; keeps colours and words | `team/arrange`, on `compose.ts`, shared with the minimal version |
| Hot glue round 3 approved (22 Dec, verdict good) | `team/glue`: only pool outlines, hatching and reflections left, then dried and wet white glue |
| Realism gaps (`docs/research/REALISM_GAPS.md`, 10 briefs) | 1, 2, 3, 6 `team/realism-light`; 4, 9 `team/realism-paper2`; 5 `team/edge-sim`; 7 (lifted corners) and 8 (wood) free; 10 needs the owner |
| Approved on the site 22 Dec: tape round 2, one shadow per lamp (light round 2), clear sticker ridge (round 3) | Tape, peel marks, new light and paper, letters and crooked placing are in main (1e18fb5). `team/realism-light` b4c4ccf and `team/glitter` 185debc merge next |
| Wild experiments waiting for a yes or no on the site | `x-years` (exp/timemachine 2f48606), `x-mechanical` (exp/mechanical 1283d82), `x-cat` (exp/cat), `x-lantern` (exp/lantern 5464a7f) |
| Handwriting part 1 and the making-of film are built | `team/crayon` ef2911d, `team/film` 44414ce (goes into the export dialog with `team/print-send`) |
| Gate limits for kinks, spurs and bites at Weekend crafter and up (list from team/craft, pictures in scratchpad craft\bands) | Ask the owner with pictures; do not change limits before |
| More wild experiments waiting for a yes or no on the site | `x-envelope` (exp/envelope c1491e3), `x-breath` (exp/breath b4b94ee), `x-musicbox` (exp/musicbox c5c72cf). Running: exp/tiny, exp/sibling, exp/burn, exp/alive |
| "Sometimes it's the back side. Then we don't get a white edge, but the paper is more see though because it's thinner", and a little less for Master | Built on `team/edge-sim`, round 3 on the site; pink rim, fibres and the 23 failures of the wide test run are open |
| Arrange button | In main since 40e5ee6. Open: Master with many small things, long one-line greetings |
| "a minimum version where I want as little choice as possible. Just good defaults depending on theme and skill level picked" (owner) | Built with screens, `team/minimal` 121387d, on the site as `quick-card`. Next: warning for small photos, printed note for long text, 17 May, a shorter greeting for new baby at Daycare. Not tested: real paper, three people who have never seen the program |
| Craft box things follow skill | `team/craftbox` 93519d9, on the site; the tool is next |
| Interface paper follows skill | In main since 40e5ee6 |
| "remember to also work on more of the wild concepts" (owner, 22 Dec) | Waiting for yes or no on the review site: walk inside the card (`exp/tiny` ee38672), little sibling (`exp/sibling` 8a22c7f), the card comes alive (`exp/alive` f5683c4), burn with a match (`exp/burn` 635ffa0), the card folds itself (`exp/origami` 3d03521), and the seven from before. Running: the photo as a singing paper puppet (`exp/puppet`) |
| Light and white paper (from the realism work, 22 Dec) | Tone curve and window light done on `team/realism-light`. Two questions with the owner: limit for uneven light 15 or 25 % (the window goes to 500 mm with 25), white or slightly cream paper |
| Rips and hand motion (owner: "I want animations like this for placing and moving cards as well") | Built on `team/delete-rip` and `team/place-motion`. Before the merge: a small rip takes only a corner, a torn patch stays on the card, delete everything within 1 s, film for the owner |
| Next into the main version (22 Dec, 04:50) | Merged in `team/integrate` f3b6534, full test running, waiting for one answer (tool strip limit 9 or 10): handwriting, drawing, craft box, card with four pages, stickers, glitter in the jar. Round after that, all reviewed: polished four pages (`team/open-card` 2d0270c), glue (`team/glue` 29bb966), minimal version (`team/minimal` 121387d). Light (`team/realism-light`) and paper (`team/realism-paper2` dcef8ff) go together, after the answer about white paper. Later: print and send, torn edges, rips and hand motion, 3D paper, ray tracing |
| Drawing by hand (owner: "Yes, both drawing and handwriting") | Built as one tool with writing, "Write & draw". To do: ink follows the piece it was drawn on, wax pushes felt-tip ink away |
| Wet or dried white glue (owner: "Yes, as a choice") | Built, `team/glue` 29bb966, on the site as `wet-glue`. Open: stair steps on the bright streak, beads that touch melt together, peaks on dabs |
| Watercolour | Paper is right, the paint still looks like a photo filter. Being rebuilt as thin washes on white paper; drop the option if two more rounds do not pass (owner decides) |
| A card that opens and closes in 3D (from "All four pages at once") | Started, film first |
| Old faults: flipping a group twice does not give the same card back; a reopened card shows as changed | `team/bug-groups`, running |
| "Can you place the letters quickly one by one?" (owner on the making-of film, 22 Dec) | `team/film`: letters land one after the other, fast |
| "The ring animation should happen as it's lifted" (owner on placing, carrying and ripping, 22 Dec; read as "ripping") | `team/delete-rip`: the tear opens while the paper is lifted, not before; new film |
| Approved by the owner 22 Dec, 05:15 to 05:20 | Craft box round 2, drawing by hand, handwriting, card with four pages, 3D paper round 2, minimal version and its ready-made cards, wet or dried glue, torn edges round 3, Arrange, coloured paper |
| Print and send, second part | `team/print-send` c2f27d1: folded card, print shop file, cut-out kit, film. Before the merge: a white card must leave the paper bare, unused back and inside in the card's colour by default, bigger typed message. Needs a test print by the owner |
| Two more wild experiments waiting for yes or no | `x-puppet` (exp/puppet 137fc79, the pet sings), `x-scratch` (exp/scratch e233e33, scratch a hidden message free). |
| Minimal version, third part | `team/minimal` d538ff4, accepted, merge after the running test: 17 May, printed note for long texts, small photo warning. Next: no undo steps lost on a slow restore, up to three photos, small layout fixes. Needs one small photo printed by the owner to check the warning limits |
| Card that opens and closes in 3D | `exp/opening` 3793148, film on the review site. Being built into the 3D paper mode on `team/opening` |
| Less Christmas-only, group flip after scaling | `team/bug-groups` 82278cb, accepted, merge after the running test. Next: warm start light without a Christmas tree, and why showing a hidden group once gave another picture |
| Making-of film, letters one by one | `team/film` adbdf9d, accepted, round 2 on the review site, goes in with print and send. Next: handwriting, drawing, craft box, stickers and pages in the film |
| 3D paper mode, first version | `team/three` 8a86689, accepted, merge after the running test. Standard is unchanged, and every kind of layer shows in 3D. Known gaps: wet glue looks dried, colours a little pale, craft things are flat, no marks after lifted pieces |
| Paper snowflake and pop-up | `x-snowflake` (exp/snowflake f0b5492: fold, snip through twelve layers, unfold, falls apart at Daycare) waits for yes or no on the site. Running: `exp/popup` (an ordinary flat card becomes a pop-up card) |
| Added to the next version 22 Dec, 05:55 (`team/integrate` 5f3268f, being tested) | 3D paper mode, torn and cut edges (`team/edge-sim` 48213ef), print and send (`team/print-send` 94ea671, white paper stays white), making-of film |
| How even the white border should be | Owner's decision, `q-border` on the review site: uneven, in between or even. The limits in the scissors gates follow the answer |
| Watercolour painted from white paper | `team/watercolour-paint` c33d073, accepted, on the review site. Next: the cat, eyes, a clearer Master, visible runs at Daycare. Goes in with light and paper |
| "The ring animation should happen as it's lifted" (owner, 22 Dec) | Done on `team/place-motion` b1edbaa: the tear opens behind the lift. Film round 2 on the review site. Before the merge: torn halves keep their colour on the desk |
| Folded card in 3D paper mode | `team/opening` 75b03e4: Closed, Open, Standing, both folds. Before the merge: drawings on turned pages, one light pass while moving (20 pictures a second now, goal 30) |
| Making-of film with every kind of thing | `team/film` 43e5eef, on the review site. Before the merge: length follows the card (20 to 40 s), a better page turn, scraps stay on the table |
| Glitter heaps and glints | `team/glitter` 34ff90a, accepted, merge after the running test. Next: a clear sticker placed right after start must not freeze the window (up to 18 s today) |
| Skill, still open (found while updating the documents) | Lettering scatter does not follow skill in the full program, fingerprints fade with skill, stickers get no laying slip (`laySlip.ts` unused), nothing reads the kit. Do it together with paper and glue quality, after light and paper are merged |
| Architecture and skill documents | Updated in `team/bug-groups` 0c94db0. Next there: two missing tests, one helper for off-screen engines, dead code out |
| Dull knife and punch, accidental slits | `team/edge-sim` c90c484, accepted, merge after the running test. Next there: hole-punch dots become round, the Q in Kinder Wobble, checks that measure the wrong thing as a separate commit |
| Version ready for main | Merged into `main` 22 Dec from `team/ready` 9481428. Full test: 4917 passed, 1 failed: a time limit in `cut.test.ts` that fails when the computer is busy (that code is unchanged since the test before, where it passed) |
| Next version on top of it | `team/integrate`: skill round 3, then what the owner said yes to on 22 Dec (cat, drawing to paper, candle, pop-up round 2, fifty years, tape that holds, film sound, envelope), better ray tracing, low-light shadow, white border |
| Wild: pop-up card | `exp/popup` 26a75f5, on the review site as a question (`x-popup`). Nobody has built the printed sheet yet |
| Wild: shake the card | `exp/shake` eb93b37, on the review site as a question (`x-shake`): fun only, or real damage |
| Several photos on a quick card | Later: a third layout, so that Another one gives more than two |
| Folded card in 3D, round 2 | `team/opening` b8f54c0: drawings land right on turned pages. Merged. Round 3, e8d8404: the back page of a card that opens upwards was upside down in 3D only (the print was right) and is turned; a standing card can be dragged |
| Making-of film, round 2 | `team/film` 7bb2db0, accepted, merge after the running test: page turn over the fold, length follows the card (up to 40 s), every page filmed. Left: the film of a card that opens upwards, after the back page is turned; clear glue is hard to see on white |
| Watercolour, round 2 | `team/watercolour-paint` f1a1275, accepted, on the review site: subject from the cut-out finder, eyes, five clear levels, rims on plain shapes. Goes in with light and paper. Left: a thin wash on light skin, white dots between colours |
| Glue, round 3 | `team/glue` 251fe67 merged into the next version: hot glue is one mass round the paper, tips on wet dabs. Next: scalloped edge on a big dab, clear glue more visible on white paper |
| Freeze when a clear sticker is placed right after start | Fixed, `team/glitter` de71684: 19 s down to about 0.2 s. Left: look at the four other kinds that wait the same way |
| Light, paper and wood | `team/realism-light` 2520372, accepted. Goes into the next version after the running test, without waiting: 25 % uneven light and whiter paper are one number each (`WINDOW_CAP` in sceneData.ts, `CARD_WHITE` in styles.ts) and are set when the owner answers. Left: the wood shimmers a little when panning at 40 % |
| Ripping, round 3 | `team/place-motion` 211600b, accepted, merge after the running test: halves keep colour, side and ink. Next there: buttons, eyes, yarn and cotton get a delete motion of their own |
| Waiting for the full program, round 2 | `team/glitter` 450c8fa, accepted, merge after the running test. Next there: a status line while effects are on their way |
| Wild: the sound of paper | `exp/sound` b4e9b0b, on the review site as a question (`x-sound`). Nobody has listened to it yet |
| Wild: cut from anything | `exp/anything` d0ac4b1, on the review site as a question (`x-anything`). Works on its own test page. Before it may be merged or pushed: the leaf scan is CC BY-SA 4.0 (share-alike), so replace it with an own photo or drop it |
| Edges, last round for now | `team/edge-sim` 4620683 merged into the next version: round punched dots, the Q in Kinder Wobble, no accidental slits. Its commit fdca2bc (checks for holes and counters that measure something else) is left out by a revert, b0aec04, until the owner answers `q-cut-checks`; to take it in, revert the revert |
| Craft things come off in their own way | `team/place-motion` fc2e9a0 merged into the next version (`team/integrate` c36f063): a button and eyes leave a glue blob, yarn is pulled from one end, cotton leaves fibres; no blotch on stickers; scraps keep their last picture; leftovers thinner than about 1 mm are avoided. Open: on the example card's Ground 1 of 16 seeds still leaves a thin part |
| Watercolour, round 3 | `team/watercolour-paint` bac60c6 merged into the next version (`team/integrate` 6bf1c15): thin wash on light skin, no white dots, steadier eyes. Weak: no eyes in the old portrait, white on white is faint, a photo without a clear motif gets messy, the eye threshold has a thin margin (real faces from 0.137, most false ones up to 0.134) |
| Glue, round 2 | `team/glue` e16973e merged into the next version (`team/integrate` 0b04421): smooth outline on a wet dab, brush tracks at the end of a smear. Open: clear dry glue on white is still hard to see (the round dots look a little fainter than before; the owner is asked on `glue-mass` whether it should be stronger than real), and a small bright sliver on hot glue at turns |
| Wood table, shimmer when moving the view | `team/realism-light` 323fc87 merged into the next version (`team/integrate` 9ffea8a): from 1.72 to 1.06 at 40 % zoom (the old wood was 1.19) |
| Tissue style: the card was plain white | Fixed: 9b8efb3 merged into `team/integrate`; the sheet's tint is now just below the scan's white point. The hair check (fibres G6) counts bits of shadow as hairs, there are no extra hairs; the proposed correction (count only pixels brighter than the ground, `app/tests/fibres/measure.mjs`) is in `q-cut-checks`. Run the other fibre checks before it goes in. Tape T2, duct (0.015): cannot be seen by eye |
| Wild: crumple it. Owner: "Yes, with the ball and the throw" (22 Dec) | `team/crumple` (not merged yet): Edit, Crumple the card. The film is the calculation; glue decides what comes loose; creases are saved, lit, printed, undone in one step. Edges, owner: "Yes on the screen, straight in print": the wavy outline stays in all three renderers, pictures, films and the envelope; print and the kit are straight. Round 3 (22 Dec): creases on the opened and standing card in 3D paper, the outline of a picked piece follows the edge, cocoa on creases in 3D, a clean desk under the advent calendar. Left: see the gaps in DOC-273 |
| 3D paper, round 4 | `team/three` 6fcf2c0 merged into `team/integrate` (after 9ffea8a, not fully tested yet): craft things as solids, a tilted picture can be saved, peel marks, glitter glue and crayon closer, back to Standard when the graphics context is lost. Next: light through paper and edge shadow on a standing leaf, white and glitter glue too bright, the zoom bar covers the Closed / Open / Standing buttons in a 1300 px window |
| Wild: the drawing becomes paper | `exp/drawing-paper` 8df84fd, on the review site as a question (`x-drawing`). All four drawings are made by the program, so it needs real ones. Fix first: a dark outline that is coloured in (the car) melts together |
| Wild: the paper mill | `exp/papermill` bac412d, on the review site as a question (`x-papermill`): a tub to stir, or a button that makes the sheet. The sheet is good and works as paper; water, pulp and the wet frame look drawn |
| 3D paper, round 5 | `team/three` 71334c0 merged and tested: light through paper and edge shadow on a standing page, wet and glitter glue closer to Standard, the page buttons are no longer covered by the zoom bar. The shadow at the foot of a piece takes its colour (95a59c3, merged after 113bc6c, about half the gap to Standard is closed). Left: a page of thin paper throws a full shadow on the next page and the table |
| Ray traced mode, all layer kinds | `team/raytrace` bfd3af3 merged into `team/integrate` c2dd0f4. Full test: 4877 passed, 3 failed (the two tool strip ones, and a 3D outline test that is not seeded: about 1 star in 80 is 0.1 mm off somewhere along its edge; a real star tip was cut off by mistake, fixed in e884913, merged as 19de0cb). All 18 kinds show, exports wait for the finished picture (about 7 s at 1500 x 2100, 27 s at 3000 x 4200), the other modes start as fast as before. Needs WebGPU. Next: relief on handwriting and drawing, glitter glue too dark, highlights on flat glue and tape |
| Standard: odd shadow in low side light | Curls beside the star and shadows that float beside loose letters; the light agent looks at it |
| "Raise it to 25 %" (owner, 22 Dec, how uneven the light may be) | Done on `team/integrate` (ba524e1): `WINDOW_CAP` is 0.25. src/model, render and panels pass |
| "Write the question out" (owner, 22 Dec, the names Dry fit, Stuck down, For keeps) | To build: "Moving a stuck piece: leaves no mark / leaves a mark / not allowed". `team/gui-answers` |
| "Yes, tape holds and lets go when you lift it" (owner, 22 Dec) | To build: tape holds the pieces it crosses; the button that did this by hand goes away. `team/gui-answers` |
| "Yes, on for everyone" (owner, 22 Dec, the paper cat) | To build from `exp/cat` 3b02de0: visits by itself until told to stay away. Glitter paw prints stay off unless turned on. `team/cat` |
| "Yes, build it" (owner, 22 Dec, the drawing becomes paper) | To build from `exp/drawing-paper` 8df84fd. Fix first: dark outlines that are coloured in melt together. `team/drawing-paper` |
| "Yes, with a window tool and secret messages" (owner, 22 Dec, the candle behind the card) | To build from `exp/lantern` 5464a7f. `team/lantern` |
| "I really liked the effect of the candle giving of light" (owner, 22 Dec, on blowing on the card, which got a No) | The candle light from `exp/breath` b4b94ee goes into the lantern on `team/lantern` |
| "Yes, with sheets to print" (owner, 22 Dec, the pop-up card) | First round merged into `team/integrate` fe6e55c (2d2d928): works on the user's own card, sheets to print, one mechanism. Next: strips off the words, pieces closer to the wall, the card's own paper in the window, the front on the outside, a way in from printing. Then the owner builds one in paper |
| "Yes, build it for every card" (owner, 22 Dec, the card in fifty years) | To build from `exp/timemachine` 2f48606. `team/years` |
| "No" (owner, 22 Dec) | Dropped: blow on the card (`x-breath`), scratch a hidden message (`x-scratch`), shake the card (`x-shake`), walk inside the card (`x-tiny`). The branches stay until the final clean-up; nothing of them is merged |
| "Yes, connect it": skill decides paper, glue, lettering, sticker slip, ruler and fingerprints | `team/skill-connect` 3219bd8 merged into `team/integrate` 5a77f26 and tested. Next: letters without a flaw at God-like, no sudden steps in the slider, print quality by skill, quick cards follow skill in the full program. Question on the site: is Daycare glue too messy? |
| Good (owner, 22 Dec, review site) | Making-of film with letters one by one, 3D paper round 5, placing and ripping pieces round 4, the minimal version with three photos and 17 May, watercolour round 3. Nothing more to change; they wait for the main version |
| "Yes, raise the limit to ten" (owner, 22 Dec, buttons in the tool strip) | Everything finished can go into the main version. On `team/integrate`, full test first |
| "Whiter, like the photo" (owner, 22 Dec, the default card) | `CARD_WHITE` from cream to neutral white, on `team/integrate` |
| "I like the idea, but at weekend crafter level it should be close to even. Very uneven for kindergarten though" (owner, 22 Dec, the white border around cut-outs) | `team/edge-sim`: border width follows skill, from very uneven at Daycare and Kindergarten to close to even at Weekend crafter; the check follows |
| "Yes, correct all three" and "Yes, change the checks to match" (owner, 22 Dec, scissor and hole checks) | `team/edge-sim`: small holes counted together, open letter holes only asked for from just below Weekend crafter, only bright bits count as paper hairs, limits for small mistakes follow the scissors as they are |
| "Yes, call it Light" (owner, 22 Dec, the Render tab) | `team/gui-answers` |
| "Yes" (owner, 22 Dec, a word under each tool) | `team/gui-answers`: words under the pictures, key letters in the tip, only pictures in a low window |
| "Yes, but only in the films" (owner, 22 Dec, paper sounds) | To build from `exp/sound` b4e9b0b: off until switched on, the program stays quiet while you work. `team/film-sound` |
| "Yes, as a film with sound to send" (owner, 22 Dec, the music box) | To build from `exp/musicbox` c5c72cf. Same branch, `team/film-sound` |
| "Yes, and the envelope follows the skill level" (owner, 22 Dec) | To build from `exp/envelope` c1491e3. `team/envelope` |
| "Yes, but just a button that makes the sheet" (owner, 22 Dec, the paper mill) | To build from `exp/papermill` bac412d. `team/papermill`, next in line |
| "Yes, but only when I pause" (owner, 22 Dec, the little sibling) | To build from `exp/sibling` 8a22c7f. Fix first: its glitter must not mix with yours. `team/sibling`, next in line |
| Good (owner, 22 Dec, review site) | Folded card in 3D, the film with every kind, loose glitter, hot glue, occasions, easier program, printing and sending, ray tracing, punched dots, wood and light, skill deciding paper and glue |
| Next version | Main 79157c0 (full test r28 at e244e90: 5402 passed, 0 failed) holds everything merged up to 22 Dec 16:00: pin holes, paper as a body and fibres in ray traced photos, music box from the right, bodies for ray traced photos, crumple c96bd3e, new foil in Standard and 3D paper, softer shadows under falling calendar numbers, real scissor blades in the films, Take a photo. New in `team/integrate` 9986459: candlelight that moves with the flame, pin holes round 2 (4dace99), photo: sheets bend and letters lie flat 31eaa34, clear glue and tape c0062c0, a plain sheet that bends in Standard with a grain of fibres 6c4713e, crumple with hands and a real throw 68a1b2d; not yet in a full test |
| Small things seen | Fixed in `team/small-fixes` f008a8f: foam pads tucked in from Master up, hint slip over a button in the send dialog, creases of a moved piece by candlelight, cotton wool in 3D paper, "!" and the folded ribbon, `docs/RAYTRACING.md`. Foil, glitter card and moving glints in Ray traced: `team/ray-foil` 614a389. Open: glitter glue pinker than in Standard and a bright strip on clear tape in Ray traced; shadow maps cost 72 ms instead of 19 ms for the example card |
| Nine answers on the site, 22 Dec 09:15 to 09:20 (owner's words in quotes) | Bad print at Daycare: "Stripes and shifted colours, but no ink running out" -> `team/skill-connect`. Card comes alive: "Yes, and let it happen by itself in the app" -> queued `team/alive`. Cut from anything: "No" -> dropped. Match: "Yes, as a match I hold myself" -> queued `team/burn`. Crumple: "Yes, with the ball and the throw" -> queued `team/crumple`. Moving parts: "Yes, with ready-made mechanisms" -> `team/mechanical`. Folds itself: "No" -> dropped. Singing pet: "Yes, but with real recorded barks" -> `team/puppet`; recordings are only downloaded after the owner has said yes to each. Snowflake: "Yes, and it can fall apart" -> `team/snowflake` |
| Build queue | Running: `team/plain-paper` (RND-179; samples done, docs/research/PAPER_SAMPLES.md), `team/ray-photo` (stage 1 merged; stage 2: shorter wait, no freeze, lower light, oak at full size), `team/ray-matter`, `team/ray-shape` (RND-178), `team/crumple` lighter hand shadows and a smoother hand-over. `team/plain-paper` stage 1 (6c4713e) is merged into `team/integrate`; before it goes to main the new seams.mjs failure (2 levels where 1 is allowed) must be explained. Evenness at full also evens the bend (my decision). One sheet for all modes: app/src/sheet. Pin-hole pictures from `exp/embroidery`, owner 22 Dec: "Yes, with a needle tool" (draw freely, or prick around one of your pieces). Later: windows being cut in the making-of film, candle in the tilted view and on folded cards, a burnt scrap that is seen falling; photo shapes `team/ray-shape` 3b59149 reviewed (shared sheet, blunt corners, tape without the stain), waits to be merged together with `team/plain-paper`; light across a bare card in the photo is down from 22-32 % to 12-24 % (`team/ray-photo` fa1a621, limit 25 %, open question `q-photo-falloff`), the first picture takes 14 s instead of 33 s; before the merge: white card is too grey again and must be whiter, as the owner asked; after it: fine grain of card up close (0.7 % against 3.7 % in a real photo), camera noise, oak; next there: the pale rough band along a tear |
| In `main` | Tested version 3589fca (4971 passed, 1 ran out of time on a busy computer and passed alone): paper cat, low-light shadows, ray tracing round 4, pop-up round 2, God-like letters and points, print at Daycare |
| Paper cat, on for everyone | `team/cat` 0f368ea merged into `team/integrate` 60d4dec, shown on the site (`paper-cat`). Small things left with the agent: typeface of the tag, thumbnail of the paw prints, short stalls |
| Films with sound and the music box film | `team/film-sound` 52472bb merged into `team/integrate` 0b06429. On the site: `film-sound`, and the owner chooses the scissors in `q-scissors`. Not tested: Chrome, a real phone. The making-of film is about 9 MB for 16 s |
| The card comes alive, by itself in the app | `team/alive` running since 09:57 |
| Paper cat: "Can you make the legs nice when it walks" (owner on the site, 22 Dec 09:54) | With the cat agent (`team/cat`): legs that bend, a real cat's step, feet that do not slide, new film |
| Answers 22 Dec 14:00 | "good": advent calendar, cocoa, fifty years, little sibling, moving parts, shiny paper in Ray traced, sewing, singing pet (real barks), toy theatre, clearer controls. Scissor sound: "None of them", so two CC0 recordings were found and asked about in `q-scissors-real`: Freesound 11738 (cuts paper, 2.9 MB, needs an account, so the owner fetches it to `sounds-in`), BigSoundBank 0008 (blades only, 1.1 MB). NOTHING is fetched before an answer; never commit `sounds-in` |
| Crumple film (owner, 22 Dec): "The physics look very off. It doesn't need to be fully realistic, but it needs to be a bit better than this" | Merged into `team/integrate` 26d6f74, new films on the site: hands that press, a throw with gravity and low bounces, the same ball all the way, unfolding without a smooth sheet in between, letters that flutter off |
| Candlelight (owner, 22 Dec): "Candle light should move slightly in position as the flame flickers. Also maybe the color and intensity is a bit department on direction? I don't know of the last one is a thing. The candle stick would shade a bit at least do it's not fully omnidirectional, but a shadow from the candle stick might be distracting even if realistic. I'm not sure what I'm asking for" | Merged into `team/integrate` 9986459, films on the site. It is a thing: the light sways a few mm with the flame, brightest to the sides, broad soft darkening downwards without the shape of a candle stick, redder when it dips |
| Scissor sound (owner, 22 Dec): "Only the blades, you may download it" | BigSoundBank 0008 by Joseph Sardin, CC0, fetched to the scratchpad. Merged into `team/integrate`, film on the site; the owner has to listen |
| Paper pictures (owner, 22 Dec, about three pictures of real paper from Wikimedia Commons): "Yes, download whatever you think you need" | Freely licensed pictures of real paper, for comparing and measuring only. List in docs/research/PAPER_SAMPLES.md. In: white paper with a fingerprint (scale known), watercolour (itch.io), coloured stacks. Left: kraft bag, cellulose watercolour, laid, handmade on Wikimedia, which answers "too many requests"; try again later, slowly |
| Waiting for the owner on the site, 22 Dec 15:20 | `crumple` round 3, `q-crumple-hands` (paper hands, lighter shadows or none), `q-bend` (how much a card bends), `q-pins-day` (pin holes fainter by day), `q-photo-things` (other things on the table in a photo), `q-photo-falloff` (light may fall off more than 25 % in a photo), `q-photo-evening` (evening photos darker), `q-paper-kinds` (add washi, crepe, laid, linen card, grey board, flecked recycled, smooth and rough watercolour), `q-paper-photo` (two photos of plain paper with a ruler, to `paper-in`; never commit that folder), `film-sound` round 3 (music from the right). Also wanted: a photo of a real child's drawing, a photo of an old handmade card, one pop-up card and one moving part built in real paper |
| Approved by the owner on the site, 22 Dec 11:02 ("good", no comments) | A child's drawing becomes paper, the envelope, the card in fifty years, new paper from scraps, the paper cat with its new legs. All in `team/integrate`, wait for `q-godlike-checks` before they reach `main` |
| "Yes, but with real recorded barks" (owner, 22 Dec, the singing pet) | `team/puppet` 558b936 merged into `team/integrate`. Waits for the owner in `q-barks`; NOTHING is fetched before a yes. Suggested, all CC0: https://bigsoundbank.com/UPLOAD/bwf-en/0682.wav, 2955.wav, 2352.wav (dogs), 1895.wav, 1899.wav (cats), and https://upload.wikimedia.org/wikipedia/commons/8/81/Meow_of_a_Siamese_cat_-_freemaster2.wav. They go in `app/src/puppet/recordings.ts` with credits in About. Weak: the pin is large on a small head |
| "I liked the concept where the music player was integrated into card" (owner, 22 Dec 12:27, on the music box film) | In the experiment (`exp/musicbox` c5c72cf) the comb sat on the card and the strip ran out from it; in the built version (`team/film-sound`) the card hangs above a separate machine. Built back into the card: `team/film-sound` 26df1f5, merged, new film on the site as `film-sound` round 2. Glue marks on the inside page in one test picture came from the test script, not the program (checked by clicking, both films and Save every page). Not checked: a card that opens upwards |
| Nine more items accepted on the site, 22 Dec 12:03 to 12:28 | "good", no comments: card comes alive, candle, crumple, even border, the match (round 3), droplets, pop-up card (round 2), singing pet, snowflakes (round 2) |
| Twelve answers on the site, 22 Dec 12:34 to 12:44 (owner's words in quotes) | Checks at God-like: "Yes, correct both" -> done in `cut/__tests__` (25 degree point, even border on the outside edge only). Big slips: "It is right as it is, change the check" -> done (`grossPer100`). Barks: "Yes, download these six" -> fetched, `team/puppet`. Crumpled edges: "Yes on the screen, straight in print" -> `team/crumple`. Fifty years: "About half as much" -> `team/years`. Envelope as a link: "No, only the file" -> nothing to build. Daycare jam at the receiver: "Yes, that is part of the fun" -> stays. Low light and ray tracing: "good" |
| "Yes, and I choose what is behind the doors" (owner, 22 Dec, the advent calendar) | To build from `exp/advent` f8a5b1b: own photos and words behind the doors, the program fills the rest, choose the day it counts down to. `team/advent` |
| "Yes, sew lines, words and buttons, and pieces instead of glue" (owner, 22 Dec) | To build from `exp/embroidery` 1c571c4: stitches as a real way of holding a piece, beside glue and tape. `team/sewing` |
| "Yes, as a real part of the card" (owner, 22 Dec, the cocoa) | To build from `exp/spill` 2d315b0: saved, and in pictures, films and what you send; better wet cocoa and towel. `team/spill` |
| "Yes, to watch and to send as a film" (owner, 22 Dec 12:52, the toy theatre) | To build from `exp/theatre` 8036fcc: choose the hero, save the show as a film, better hands or hands out of the picture. `team/theatre` |
| "Can you work on making the ray tracing way more realistic? I'm fine with it taking 10+ minutes to render the card" (owner, 22 Dec) | Started, RND-178. Noise is already gone, so it needs real shapes, matter, light and a camera. `team/ray-photo` (light, room, table, camera, the long render and its button), `team/ray-matter` (paper, ink, tape, glue), `team/ray-shape` (thickness, fibres, curl, tape and glue as bodies). The view while you work stays fast |
| "I think the paper is also unnaturally flat and uniform" and "Work on making a plain piece of paper as realistic as possible. Find samples of different types of paper" (owner, 22 Dec) | Started. Samples of real paper by type, measured against our bare sheet, then one plain sheet made right in Standard, 3D paper and Ray traced. RND-179 |
| "I'm going to bed soon. You should spin up more research agents so you make sure you have something to work on" (owner, 22 Dec) | Five running, each ends in ready-made task briefs: `research/gaps` (what still looks fake), `research/composition` (how people of each level lay out a card), `research/bending` (folds, curl, a card that opens), `research/print` (printing and sending), `research/occasions` (other occasions than Christmas, new shapes). Their briefs become rows here |
| "I want you to create a Claude site where you show off stuff that is complete with detailed images so I can easily comment on it. Have a different tab for questions. And another tab if there is any other category you can think of that I need. As I answer stuff, I want you to move it to an answered section, so it doesn't clutter the site." (owner, 22 Dec) | Built; kept current |
| Hot glue. "Melting together is better, but the glue is still too even. the top ridge is in too straight of  a line. and where the glue is under the red felt pad, it should have gotten squished when the red felt was placed on top" (built, seen); start and tip approved ("I like it. Nice detail with the bubbles."); "can you do somehting about the transition from when going on top of the card. When glue goes to something taller, it should get a bit squished since teh glue moves closer to the glue gun and should be slightly streched when moving to a lower level as it's moving away from the  glue gun" (owner, 22 Dec) | `team/glue`. Then the new light model from `team/droplets`, pebbles around pieces, white rings under foil. GLU-140..142, GLU-149 |
| "can you start a different agent that looks into, water and oil droplets. Ideally glue. to try to figure out how to better render glues of different types. Use a fable agent for this" (owner, 22 Dec) | Research and prototype done: `docs/DROPLETS.md` on `team/droplets`. Clear glue shows no even outline on any card colour. Being wired in on `team/glue`; dried white glue gets a raised rim and darkens the card under it |
| "the 'masking daycare' tape doesn't look correct. It becomes wider and narrower in places as if streched, but the tape comes on a roll with equal width the entire way. It's more common for the tape to have folds and that the tape at the end is folded in on itself causing it to not stick and some of the back side (sticky side) of the tape to be visible, since it isn't wrapped straight. (this shouldn't be done for all the tapes though as we don't want to over do it)" then "this all looks good. I want to add to it though. The tape should mainly fold in on itself so the glue parts stick together. I also want it sometime to glue together a bit in the middle causing a mini ridge that also changes the direction of the tape. Day care would get a larger change while kindergarten would have smaller cchange in direction" (owner, 22 Dec) | `team/peel`: width and folds done, the pinch in the middle running. GLU-118, GLU-135 |
| Peel marks that show on every card colour (owner on the review site: "this is really really great work!") | `team/peel`. Left: marks follow a box instead of the piece's outline. DOC-112..130 |
| Stickers: "the see though sticker is a bit wrong. It's too evenly see though. it should be effected by the roughness of the paper under. where the paper sticks up, it contacts the sticker better making the see though part more see though" (built, seen), then "since stickers are thin, there should be more of a pronounced ridge in the transition when going over to the paper scraps. Transparancy should also change with skill level as a more skilled person will try to massage in the tape more getting it all to stick down while kindergarten will have areas that aren't even stickign to the paper below it" (owner, 22 Dec) | `team/glitter`. GLU-128. Same branch: glitter sparkle, plain silver not holographic. GLU-130..148 |
| Letters: "I think Daycare is too good. I really liked how letters became really hard to read. Kindergarten can get a slight downgrade. the rest is good" (owner, 22 Dec) | Built and seen on `team/craft` (c1722f8) |
| Mirrored letters: "Kindergarten now and then (like 10ish%) while daycare about 25 percent of the time" (owner, 22 Dec) | `team/craft` |
| New pieces and tape land slightly crooked by skill: "Yes, pieces and tape" (owner, 22 Dec) | `team/craft` (pieces, letters), `team/peel` (tape). SKL-42 placement |
| "I want a new agent to look at reasearch papers on cloth simulation and tearing and cutting simuliation. I think that should be good inspiration for how to more accuratly simulate all the edges" (owner, 22 Dec); torn edges wander more: "Yes, about twice as much" | Research done; tearing as two lines being built on `team/edge-sim` |
| "I want you to spin up a fable agent to really think about and define how skill level should effect how things are done. For example you don't need a high skill level before you're able to lay down tape straight. I'm sure other things should be equally adjusted. While at it it should also better define how exactly the faults occure" (owner, 22 Dec) | `docs/SKILL_MODEL.md` written on `team/skill-model`; wired task by task on the branches above |
| "I want you to set another agent to work on and research how to make the GUI more understandable" (owner, 22 Dec) | `team/gui-clarity` (contains `team/ui-fixes`: photo start in three places, Loose no longer stored as a choice, one honest stuck-down wording, long text breaks into lines, small-window fixes) |
| "and I want a different agent to work on a spec for how to make a minimum version where I want as little choice as possible. Just good defaults depending on theme and skill level picked" (owner, 22 Dec) | Spec only, `team/minimal-spec`; the owner comments before anything is built |
| Deleting pieces: "I want the pieces sometimes to rip a bit and sometimes to rip in half where a second peel is done as well. The animaiton needs to be quick to not be anoying. 1 second normally. 1.5 seconds if it rips" (owner, 22 Dec) | `team/delete-rip`. DOC-140..184 |
| Shadows: "the letters on the left image look wrong. I think you're doing something wrong with the outline. It shouldn't cause a double shadow since neither the letter, nor the white outline lets though a lot of light. The new shadow overall are really good though" (owner, 22 Dec) | `team/realism-light`: one lamp is blocked once, stacked pieces share one shadow. Includes the yellow ghost of the second lamp. RND-065 |
| Wet white glue next to dried: "Yes, as a choice" (owner, 22 Dec) | `team/glue`, after the new glue light |
| Desk scraps: "this is really cool. Can they group a bit depending on source? Still overlapping though" (owner, 22 Dec) | `team/desk-groups`. DOC-185..206 |
| "the water color needs work to be more realistic. The lines are too sharp and the colors should be more muted and blend into each other a bit. Look at some references" (owner, 21 Dec) | `team/watercolour` d2f0b19: clean washes, softer colours. Judge again on a card once the new paper is merged. PAP-58..62 |

## Open

### Skill and materials

| Item | Notes / row IDs |
|---|---|
| Connect paper and glue quality to skill ("Yes, connect it", owner, 22 Dec) | Done and approved ("good" on the site): paper and glue grade, lettering, sticker slip, ruler / dispenser / bone folder (fading in), fingerprints, home-printer faults, exact letters at God-like, quick cards that follow a change of skill. Left: cloudy sheets (PAP-43), the rest of the kit (SKL-73). SKL-46..49, SKL-71..74, GLU-127, PAP-43, PAP-44 |
| Print resolution and paper thickness by skill, God-like exact in every task | SKL-42 |
| Grain: turn on the cut pull for scissors and knife (built, off), grain in curl | PAP-34..40 |
| Widen the Roughness slider | SKL-70 |

### Cutting

| Item | Notes / row IDs |
|---|---|
| Scissors at Weekend crafter and Master still read a little like a drawn outline; holes too round; no long straight roughing cuts; knife at Daycare looks torn instead of slipped | CUT; opt-in gates G4, G8, G10, G11 |
| Copies: status texts, AI cut-out re-cut | CUT-108, CUT-110 |
| Burn: char evenness read by a shader; laser side rendering | CUT |

### Rendering and looks

| Item | Notes / row IDs |
|---|---|
| Linear light, high-zoom detail, third dimension of contact shadows for very thin paper | RND-065..067, RND-075, RND-136 |
| Newspaper prints photos too dark | Check after the realism merge |
| Export while "Show original" is held must export the edited photo | CLR-24, S |
| Photo colour takes about 110 ms per slider step | CLR, S-M |
| Edge shadow tint not visible on flat or raised pieces | RND-173 |
| VHS date stamp too large at the default | RND-095, S |

### Glue, glitter, tape, stickers

| Item | Notes / row IDs |
|---|---|
| "you should go though all the things and think about these types of effects" (owner, 20 Dec) | First pass built (`docs/ATTACH_EFFECTS.md`). Decide on the ones nobody can see (sheet bow, torn curl, glitter curl, smear, hot glue showing through): real geometry or delete. Rule: judge at normal size against a real photo, never by a difference image. GLU-141 |
| Use the skill-dependent contact of stickers for clear tape too | After `team/glitter` and `team/peel` merge |
| Sticker control in the text panel, visible backing sheet, accent pieces | GLU-103, GLU-128, AI-11, CUT-036 |
| Pressing has almost no visible result | GLU-033..040 |

### Peel marks and modes

| Item | Notes / row IDs |
|---|---|
| Tearing when a stuck piece is moved, hover preview with the number of marks, tug badge while dragging | DOC-079..139 |

### UI and levels

| Item | Notes / row IDs |
|---|---|
| Card maker (one master skill and a mixer), interface that follows it | SKL-01..27, UI-34..40, UI-64..67. The first part (interface, cursors) is merged |
| Paper controls, what is left: buttons of the cutting mat, crash notes and lightbox; one native checkbox in History; four card kinds that still move on hover; arrow keys on the mode switch | UI-01, 02, 06, 08, 10, 11, 14 |
| Desk scraps in the exported picture (switch and renderer) | DOC-206, only if the owner wants it |
| For keeps: a returned piece shows its damage, the torn scrap stays as a mark on the card | DOC-140, 169, 177 |

### NFR and ledger

| Item | Notes / row IDs |
|---|---|
| Bundle ceiling: a row and a gate (main chunk 311 KB gzip today; suggest 350 KB) | S |
| Remaining measurements: GPU time per pass, a real 12 MP photo (NFR-085), glue map test limit (NFR-087) | S each |
| Ledger truth pass: DOC-046..061, NFR-058, UI-42, UI-97, UI-115, CUT-043 and CUT-047 (old 0.15 mm text), rows proposed by the skill, edge and droplet research | S |
| Cold start (owner: "cold start isn't a priority") | Bottom of the queue. NFR-089, NFR-090 |

## Built, not yet seen

| Item | Notes / row IDs |
|---|---|
| Copies: imperfect with Duplicate, Paste and Alt-drag, exact with Ctrl+Shift+D or V; resizing past 13 % cuts again | CUT-081..112 |
| Glitter follows moved glue, repeat blows, clumping, ultrafine, two-colour mix, free blow angle | GLU-129, 132, 139 |
| Ink feather on newsprint | Needs one before/after at double size |
| Crash note and open guard, with "Go back further" and "Restore the unsaved X instead" | DOC-020..023, 048; no walk-through of a real crash |
| "I get this error when trying to start a new card from a picture: 00001IMG_00001_BURST20170807225124_COVER.jpg: This file could not be read as a picture." (owner, 20 Dec) | Fixed (UI-113); not tried with the owner's file |

## Seen (since 20 Dec)

| Item | Notes / row IDs |
|---|---|
| Delete animations, desk scraps, Simple interface with limits per panel, controls of cut paper (approved by the owner 22 Dec), interface that follows skill (cloud agents; "Start cloud agents", "Yes, merge what passes") | Merged and pushed 22 Dec. UI-01..40, UI-79..93, DOC-140..206. Tab limit 6 and tool limit 9 raised by the owner in the cloud session |
| Camera looks ("amazing. I love it"), photo colour, press bubbles, redo steps in the file ("I want to add the forward history to the save file.") | Approved on the review site 22 Dec. RND-095/096, CLR, GLU-141, DOC-062 |
| Scissor lettering stays readable from Weekend crafter up | `lettering.test.ts` |
| Failing edge-shadow, tape and fibre gates: look at the images first ("do that", owner) | Three tests were broken and are fixed; see Waiting for the rest |
| "0.058" (owner, 20 Dec: Master hand-error floor) | CUT-043 |
| "here is an image of hot glue. notice how it reflects the light. It should also distort the colors under it", "more glue gun examples", "the current hot glue looks very 2D", "in your squigle, the glues should merge and melt together", "and the hot glue isnt merged together when layerd. also, hot glue should also be more reactive to environment light and sky box so it looks more integrated" (owner, 20 Dec) | Built; the rest is in the Running hot glue row. GLU-142, GLU-149 |
| "the method of sticking something down should have more effect on what's being stuck down. Glue makes paper a bit wet, especially when done by someone not skilled. using foam pads can be seen through some papers where the pads are. it also lifts the paper up from the card since it has thickness" (owner, 20 Dec) | GLU-141 |
| Tape follows the project skill ("the tape is still unaffected by skill level") | GLU-135 |
| Dry fit, Stuck down, For keeps; "yes, and add a button on the controls to make it fixed in place" (owner, 20 Dec) | UI-111, UI-114 |
| "I also want to be able to select what the paper should be printed on when starting a new card"; "I also want to be able to copy photos from somewhere else, then paste in Gluesday" | UI-112, UI-115 |
| "the history in the history tab should preview when hovering over the button"; "the history section should also be themed and have a little icon next to each change to show the type of change" | DOC-246, DOC-247 |
| "* Unwired modules: contact helpers and hand cursors exist but aren't connected. * No code to attach to: paper thickness variation, print resolution, pressing and placing for God-like. * Sticker pieces: gloss look, see-through clear backing, peel-off liner, one sticker per letter, Add > Sticker entry. can you work on these?" (owner, 21 Dec) | Done except print resolution and the liner, which have rows above |
| Git history without the owner's name | Rewritten and pushed. NFR-021 |

## Waiting on owner

| Decision | Exact question | Source rows |
|---|---|---|
| Edge-shadow gates (ask once the realism merge is judged) | `edgeao/profile` G6 and G7 measure the old pale shadow foot; accept the new, darker shadow and set the limits to it? Retire the one-time proofs `fibres/identity-off` and `edgeao/identity-tape-off`? | gates, RND-065 |

## Blocked

| Item | Needs |
|---|---|
| ai-models (Z-Image-Turbo, 33 GB) | owner said: do not do it now |
