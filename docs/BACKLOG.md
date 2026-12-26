# Backlog (the one queue)

Rule: every owner request goes in here the moment it is said, in the owner's words, with its REQUIREMENTS row. Nothing is "queued in my head". Each turn starts by reading this file and ends by updating it. States: **Open** (not started), **Running** (an agent is on it; the branch is named), **Built** (code and tests, not looked at), **Seen** (looked at in the running app), **Waiting on owner** (the exact question is written here and on the review site), **Blocked**. The owner's own words win over any summary.

Standing orders (owner, 20 Dec): "ALWAYS WORK ON OUTSTANDING TASKS. don't wait for me to respond. If you're not doing anything, look in the backlog and get to doing something", "don't stop on blocked items, just skip over them", "I want you to continue on the next item in the backlog once you're done with something", "and work on the entire backlog". Owner, 22 Dec: "Every now and then you should check if I have answered anything and add to the plan" (answers come in on the review site).

Standing order (owner, 25 Dec about 20:10): "Remember to add stuff to review desk for review and feedback". Every finished thing the owner can see or use gets its own item with pictures on the review page as soon as it is built and looked at. Done that evening for holes, several pieces from one photo, gold mending, the posted card, hot glue over edges, evening light in photos and hairs on torn edges.

Standing order (owner, 25 Dec about 21:25): "Can you make an overview of the type of feedback I'm giving and the solutions as a guide for avoiding the same issues in the future?", "As well as things you've found out with all the comparisons to sources", "And keep it up to date", "You've figured out a lot from my often vague notes, so you should add your own stuff as well". That is [LESSONS.md](LESSONS.md). Read it before making anything one can see; add new feedback the same day and new measurements when they come (its last section says how).

Now (owner, 25 Dec): "Also start dinner agents to work on realism and finish the backlog" (read as "start some agents"), and "And the tasks on hold can be worked on now".

Rules that stay, in the owner's words:

- "Yes, widen the limit. Realism is number 1 priority" (23 Dec). Other test limits still need a yes.
- "ray tracing being slow is acceptable" (23 Dec). Nothing is given up in the picture for speed.
- "You can make the glue simulation really good even if it's slow, then use that as a basis for making a quicker version" (23 Dec). The same for other realism work.
- "I want you to try to recreate some of the cards as accurately as you can. Use the learnings from that to spin up new improvements, then try again so it's a loop" (22 Dec).
- "When running comparisons you should crop away/black or the background so only the card it's visible as that's what we care about and the background quality can give it away" (22 Dec).
- "I'm general you should unload as much as possible to cloud agents to speed up overall progress" (22 Dec).
- "These experiments are really good. You should start more. Take risks. Og i don't reject any you're not trying wild enough ideas" (22 Dec). Nothing is merged without the owner's yes.
- The owner uses the program now: every later version must open the cards they save. A change to how a saved card looks needs a version mark and a test with an old card.
- Every download needs the owner's yes first.

Rewritten 25 Dec from a check against the code and git (tests not run). The list as it was, with everything the owner said, is in [BACKLOG_ARCHIVE.md](BACKLOG_ARCHIVE.md). Look there before changing how something looks: the reason may be in it.

## Running now

| Branch | Part |
|---|---|
| `team/next-daylight` | The six real cards made again (26 Dec). Worst first: light over the card is too even (same saved card, right against left: 2.3 in round 1, 1.1 now, the real one 2.0) and shadows under lifted paper are too weak (darkest 1 of 255 on the real one, 82 on ours). First measure many real photos. The owner allows one side 30 % darker in photos; more than that is their decision |
| `team/next-colourpaper` | Done 26 Dec, merged, in main (c8adcfcd) (PAP-066): construction paper in photos has short fibres lying one way instead of blotches; on new cards untouched pieces are wrinkled less at every level below Master. No change for white card (the number came from a spot with a punched hole in it; clean real patches are as even as ours) or orange and yellow (the paper reaches 250 under the default light). Left: the everyday view and 3D paper keep the soft mottle |
| `team/next-foldline` | From the same six cards: the fold of a standing card is a thin bright line where the real one is a soft shaded valley; pen lines drawn now look beaded; pipe cleaners over each other throw loose dashes of shadow; white paper bluish by lamp light. Built 26 Dec, merged, in main (c8adcfcd) (RND-206, RND-207, CUT-221). Left: a faint dotted pale edge beside the valley; one small dash by the cane's hook; the pale seam along a pipe cleaner; felt filling laid perfectly evenly still reads as stripes; the straight line across the pink card's right page is the second light's shadow edge (light); white is bluish with a warm "window" key only (light); white boxes round drawings made straight on the card in the everyday view In `team/round-6`. The pale boxes behind drawings in the everyday view were in the released program as well, with every pen; mended there too (TXT-19). |
| `team/next-pipe` | Pipe cleaners, third round: in the program since 26 Dec, on the review page for the owner. Left: rim still a little more bristly than real fur, a close-up photo of tight loops is slow, no tinsel kind, dried glue hardly seen in photos |
| `team/next-wrinkle` | Crumpled paper is real folds in every view, never the same twice: in the program since 26 Dec, on the review page for the owner. Left: ridges paler than real, facets in photos a little small, no fold throws a shadow of its own, a glued piece keeps a straight outline in Standard Good on the review page, 26 Dec 10:41 (new folds in photos). |
| `team/next-tear-seen` | Done 26 Dec, waits to be merged: a torn, burnt or fancy card edge shows without a table too (CUT-218) |
| `team/next-burnt` | Realism, third round done (26 Dec), in the program since 26 Dec: the views agree on the char (CUT-212), 3D paper shades and casts a shadow, crumpled and old cards in 3D paper (CUT-219), a child's burn differs from a crafter's. The two things left (flat repeating facets in 3D paper, stains in Standard) are done on `team/next-wrinkle` for new cards and pieces (CUT-220) Good on the review page in every view, 26 Dec 10:33; holes through tape and gold good, 10:42. |

Thread realism (owner, 25 Dec about 21:15): "Can you also work on thread realism? You can look at knitting videos". On `team/next-thread`, before the pipe cleaners: every kind of thread (stitches, seams, yarn, cord, string), measured against frames from knitting and sewing videos (references stay out of the repo). Photos: made and merged into round 5 (RND-199), said good on the review page 26 Dec 00:11, so the photo look stays. Open: in the other three views the wool still has straight bristles and too little twist; the lacing holes are flat close up until the new holes are in. Everyday view, 3D paper and Ray traced now follow the approved photo, and pipe cleaners are a third kind of yarn: merged into round 5, 26 Dec.

On hot glue over pieces (owner, 25 Dec 20:44, review page): "The glue isn't crossing from one piece to another. I want one glue line that crosses from one to another". The first pictures showed separate lines on each piece; one line does cross, but in photos it is too clear and dull and looks like bulging paper that starts again at each edge. On `team/next-glue-meet`. First try (e3e0fbe9, not merged): milky, and it became frosted plastic, grey on green; that was a wrong order of ours. Second try, by a stronger model: clear and warm, one unbroken outline and one crisp line of shine, the paper's edge seen through it soft and shifted, as on the real blobs across the edge of a circuit board (reference 06b). The item stays open on the review page until the owner says good. Second try merged into round 5 that night (GLU-169): clear, one outline, one even shade that runs on across the edges. Left: by lamplight the shine shows only at the ends and steps, and our dark side is broader than on real blobs. Said good 26 Dec 00:11: this look of clear glue stays. GLU-164 and GLU-168 can follow.

Said good by the owner on the review page, 25 Dec 20:43: several things from one photo, the posted card; 21:00: evening photos, hairs at torn edges, the speed work; 22:59: stitches by skill level; 23:01 to 23:03: crumpled pieces, silver by a window; 26 Dec 00:10 to 00:23: gold mending (second try), one glue line over several pieces (second try), wool and yarn in photos, burnt paper (third round). What was shown there stays as it is.

On holes (owner, 25 Dec 21:02, review page): "The holes look artificial. They are too smooth and have a CGI look". On `team/next-holes-real`: compared with real pin, awl, pencil and punch holes; fibres, the card's thickness, paper pushed in, every hole different. Made and merged into round 5, 26 Dec: every new hole is a small piece of bent and torn paper, shaped once and used by every view; old holes stay. On the review page. The owner on round two, 26 Dec: "That's a lot better" (good). Holes in paper stay so; tape and the smallest pins go on.

On a new way to simulate (owner, 26 Dec, with a video about NeDO, arXiv 2612.31513): "There's a new physics simulation paper I saw a video about. I want you to implement this as an experiment and see if this is worth pressing further"; "I think there might be some implementations we can build on"; "Let me know your initial thoughts before starting the experiment". Read so far: a tiny network (113,574 numbers) that proposes each step of a cloth solver; code and a browser version are Apache-2.0, the Blender one is GPL (not to be used). First thoughts given; the owner: "Yes". Then: "It also has tearing that I thought could be useful for simulating hole puncture". Under way on `exp/nedo`: ball of paper, trained on paper, a pin that tears, time in the browser. Tried 26 Dec (`exp/nedo`, not for merging): crumpling better in the first half, worse as a ball, needs paper about 100 times too stretchy, no faster than ours up to 12,000 points; tearing cracks like glass, and our approved holes look better. Advice: do not use it; copy "big folds first, crinkles after" into crumple/sim.ts. Owner, 26 Dec: "Yes, build the big folds into our crumpling". Built on `team/next-big-folds`: more room for the hands at the start and a push that reaches through the whole sheet. Waits for one test limit (how high the creases of one test card lift it).

Photo with the desk: framing, angle, and whoever takes it (owner, 26 Dec): "I have a new feature request. For rendering with background desk I want to be able to control framing and angle. I also want an option to add simulation of shadow from camera and hand holding the camera. Maybe also a head to more convincingly sell that it's a photo taken by a person. You'll probably have to make a rough 3d model for simulating the light". On `team/next-photographer`. Built (RND-202, RND-203) and in the program since 26 Dec: framing and angle are good. Second round of the shadow in too (26 Dec): a phone in two hands, coming in from where the photographer stands; the card keeps its light outside the shadow; a standing card gets only soft shade. The blur seen once was an arm across the lens; the person now steps back until nothing is in the way. Left: the whole person is a head on shoulders only when the camera is further back; close by it is a round dark shape. From straight above the hands are harder to make out. On the desk for the owner. On the review page, 26 Dec 10:39, about the shadow: "can you make the shadow softer? I know it not as realistic, but it's also not realistic for someone to spend a lot of time on the card, only to ruin the photo of it with such a harsh shadow. Also, the only shadow I want as an option is 1 hand holding a phone since someone using any other device for taking the photo would be more careful. I still want to be able to use the phone shadow for all camera types. That will sell the idea that someone is using a filter." And about the framing (good), 10:41: "yes, can I also zoom?" In the program since 26 Dec (c8adcfcd): one hand with a phone is the only choice, soft, with a Softness slider, with every camera; zoom on the picture. With three photos of real phone shadows (26 Dec): "Here are some samples of what a real camera shadow looks like. I want it a bit weaker than this so it's visible, but not distracting". Made weaker: "I like the weaker shadows". Then: "Just add a slider for shadow strength", and "Yeah, expandable settings for adjusting". Built on `team/round-6`: the switch stays in view, "Adjust the shadow" folds out three sliders; the middle of Shadow strength is what the owner liked, all the way right is about a real one.
- **A card made by itself from one photo** (owner, 26 Dec): "I have another new feature request. I want an option of auto-making a card. I give you a photo, then you use segmentation to select differnent parts of the card that are cut out and placed back on the photo. I want you to really think about how to solve this. Which parts should be cut out and which not to cut out. Maybe use a scoring system and then we can add a slider to make more or less of the card cutouts." And right after: "it would be one slider for number of cutouts and another for quality/skill" (quality = the skill levels the program has). And: "For the auto cutout, make sure that pieses are added in the correct order. Maybe add a small depth estimation model for figuring out the order". Built on `team/round-6` (docs/AUTO_CARD.md), tried with real clicks and the real AI. The order works from the outlines so far; a small depth model (Depth Anything V2 Small, 99 MB) waits for the owner's yes to download it.

On gold mending (owner, 25 Dec 21:00, review page): "It's not looking quite right. Look up more examples of kintzugi. The Japanese style". On `team/next-kintsugi`: thin, flat, satin gold, lines that branch from one point, chips filled with gold. Second comment (25 Dec about 23:10): "In kintsagu, the gold is flush with the bowl is repairing, not hovering over it like in the examples down here". Then, after seeing the photos: "I was wrong to say it's flush. But the bump should be small an round so the sides are flush". So: a small round swell, nothing at the sides, no wall, no gap, no shadow, no dark line beside it. And on the colour: "The gold color looks to be a bit off though. The gold looks artificial". Measured on eleven real mends, ours was as bright as the card itself and one even yellow; real powder is two to three times darker and browner, with bright grains. Made and merged into round 5 (DOC-293); said good on the review page 26 Dec 00:10. Left: a small dark spot where the gold steps down from a glued piece, hardly seen any more.

On corners and edges (owner, 25 Dec 23:02, review page, on the picture of the straight edge): "You'll have to explain this more. Why is it like this now". Explained on the page: a torn card edge is drawn only with a table or in a photo; without a table the pieces over the edge now follow the straight card. Asked back there: should the tear show always? The silver window and the crumpled pieces: good (23:01 to 23:03). Asked again in the chat, 26 Dec, with the picture: "Why is the edge on the right straight?" So the explanation was not the answer: a card with a torn edge has to look torn. The straight edge without a table was a shortcut of ours. On `team/next-tear-seen`: the edge that was chosen is drawn with and without a table; saved cards keep what they had. Made and merged into round 5, 26 Dec: a torn, burnt, deckle, pinking or cut edge is seen with and without a table, in every view and in a PNG, on cards made from now on; older cards keep their look until the edge is picked again or "Show the edge without a table" is pressed. Still straight without a table: paper prints, a JPEG or post, films. Said good on the review page 26 Dec 00:43.

On the burnt holes (owner, 25 Dec): "It depends look quite accurate. Can you try to find more references? You can try YouTube" and "There's something wrong with this as well".

From the ARM computer, 26 Dec, version e593299b against 650e4020: moving a piece 8.2 to 1.9 ms processor and 9.1 to 4.5 ms graphics per picture; typing 28 to 9 ms per letter; opening the letters panel 268 to 51 ms; zooming with the wheel 317 to 41 ms processor, longest gap 70 to 80 ms (not better). Undo and redo looked slower (about 19 to 28 ms, few samples): being looked at there.

**On the ARM computer** (the owner's; it owns app/src/ui/ai, app/src/ai and backend meanwhile). Owner: "Start performance optimizing", "It was slow on my arm pc", "let the other machine keep working on improving performance". In this order:

- NPU for photo selection. "it has an NPU that would be preferable is it can be used": NPU first, then the graphics chip, then the processor. "if there isn't an NPU compatible model available it would be great if it can make adjustments to it to support the NPU": a ready one first, then our own conversion; no training without asking. The processor version (`cloud/fast-select`) is in main. The next step (`cloud/fast-select-b`) is in main (c8adcfcd): a quick first look at a photo, then the better one; the NPU is used only where its package happens to be installed, and Gluesday does not install it.
- Then zooming and start. "zooming in and out is also slow on the ARM machine. I gave it an example file that is slow" (that card stays on that computer). Branch `cloud/faster-start`. Measured there 26 Dec on an ordinary card, a0f6ce73 against 33d56535: no zoom step over the time limit any more (0 of 16 runs, was 4 of 16). The slow card is next.
- Also there: does it get slower over time; the "Very best" photo that looked stuck (slow or a fault, is the time true, does Cancel answer); what a card with very many pieces costs.

## Open

In order: what makes the finished card look more real, then faults, then ease of use, then the rest. Sizes: small = under an hour of an agent; middle; large. Paths are under app/src.

### More real

| What is missing | Where | Size | What the owner gets |
|---|---|---|---|
| A new blind test (white paper, torn edges, whole cards). Round 2 of the guessing game needs better pictures. Needs this computer and the real photos. | scripts, review page | middle | The list of what still gives our cards away |
| Hot glue where it meets paper (GLU-165). "The transition from glue to green paper and glue to cutout looks wrong". "Try to find more samples of hot glue on paper as well since materials matter". The paper kind is not handed to the glue, and the result was not compared with real photos. | glue/hotSim/free.ts, press.ts, raytrace/shape/onGlue.ts | middle | Glue that looks stuck to that paper |
| The quick hot glue and the slow one differ, most at Daycare (GLU-164, target 0.9 at every level). | glue/hotSim/stroke.ts, quickMatch.test.ts | middle | The photo shows what was seen while working |
| Glue with a piece on it, near or across an edge, keeps the older bead (GLU-168); the press knows level paper only. | glue/hotSim/press.ts, over.ts | large | Pieces glued across pieces look right |
| Corners of pieces are never off square; knocked corners and bends are not in Standard, and the bends are faint in 3D paper (CUT-211). Off-square corners need a version mark. | cut, three/scene3d | middle | Less "too perfect" (a guessing-game reason) |
| The better ray traced picture is not yet clearly better (RND-186). "Can you up the ray tracing quality. I'd rather spend 5-10 minutes to get something a lot better". | raytrace/photo | large | A final picture worth the wait |
| Evening photos: a few light specks on the back page of a standing card; lens tint and colour noise never compared with real photos. | raytrace/photo/camera.ts, wgsl.ts | small | Cleaner dark places |
| Scissors: holes too round, no long roughing cuts (CUT-015); the Roughness slider does not widen burnt and some other outlines (SKL-70). Needs a version mark on saved cuts. | cut/snips.ts, cut/toolRegion.ts | middle | Cuts that look cut |
| Blue tissue paper turns purple in 3D paper (seen 25 Dec). Knocked corners were not yet compared with real worn corners (CUT-211). | three | small | The colour one chose |
| Shapes and lettering are shaded with another grain angle than they are cut with (PAP-35). Changes how saved cards are shaded. | cut/index.ts, render/Renderer.ts | small | Paper and edge agree |
| Videos still to look for: a fold opening, paper lifting at a corner, crumpling and smoothing out, glitter on wet glue, burning edges, light on foil. "Is there anything else where we can find YouTube videos as reference?" (frames stay on this computer). | research | middle | Better targets for the work above |

### Faults

| What is missing | Where | Size | What the owner gets |
|---|---|---|---|
| **Done** (`team/next-small`): after a graphics restart the photo window begins again by itself, once, and the second time says so in the words films use (NFR-160). A real driver restart was never tried. | raytrace/photo/job.ts, gpu/loss.ts | small | A photo that does not just stop |
| **Done** (`team/next-small`): the VHS and CRT screen looks are compiled ahead with the Light tab, and picked before that the card is shown without the look until it is there; picking VHS no longer stops the page for 3 s (NFR-122). | render/capture/CaptureStage.ts | small | No freeze when the look is picked |
| **Partly** (`team/next-small`): our own late ask is now made at the start (it cost nothing). Left: opening 3D paper right after start stops the page about 2 s, when three.js asks for an extension of its own; asking for that one early made it 6 to 7 s (NFR-096). | three/mode.ts, three/render | middle | Fewer stalls at start |
| **Not happening** (`team/next-small`, checked 25 Dec): a pen line drawn across a silhouette piece stays in Standard, 3D paper and Ray traced. Only the crayon experiment's `look.paper.marks`, which no button makes, is not drawn on such a piece. | build | small | Pen lines stay |
| **Done** (`team/next-small`): a tag or sliver that hangs by less than 0.2 mm of paper comes off scissors cuts of pieces made from now on (`drawV` 3). Of 1544 Daycare cuts 4 had one before, 1 after (a slot in a letter that nearly closes, not a hanging piece). | cut/snips.ts | small | No impossible slivers |
| On a card with a shape (seen 23 Dec, not re-checked): glue and glitter cross burnt holes, white specks at a burnt rim, standing hearts balance on their tips, no slit shadow. Start after `team/next-burnt`. | burn, three/scene3d | middle | Burnt shaped cards look right |
| Holes: the punched dot does not fall on the desk, the rim is bent paper only in the photo (3D paper and Ray traced while one works show it lit but flat), 3D paper and photos show the table through one page of an open card, its PDF was never looked at (docs/HOLES.md). | holes | middle | Holes that look the same everywhere |
| Poked holes, what is left of the second look: the holes that thread is laced through should get the new form too. (Tape round a hole and the smallest pin holes are done, 26 Dec.) | craftbox/holes.ts | middle | Holes that look real under stitches |
| Pipe cleaners against real ones (owner, 26 Dec): "look up photos of real pipe cleaners and compare". Compared: real fur is trimmed even like velvet, sits in tufts wound round the wire, opens like a fan in a bend, has small dark slits in the middle, a lighter rim and hardly any bare wire. Ours was grass, too dark. On the review page, 26 Dec 00:44: "All the pipe cleaners look too dense. Look up more references photos". Ten more found: a real one has no solid middle, each hair starts at the thin wire, airy outside, light comes through. Done 26 Dec: no core, very fine hairs, colours true in photos, a glint of wire only now and then, white glue dries clear under the line. Laced thread has torn holes in photos only; the other views keep the ones the owner said good to. Not begun: a tinsel kind; burning treats them as yarn. | craftbox/pipe.ts, raytrace/shape/pipe.ts, glue | medium | Pipe cleaners that look real and glued on Good on the review page, 26 Dec 10:40: "The everyday view still looks fake, but the photo looks super good and that's the important bit". The everyday view is left as a later wish, below photos. |
| The wood pores of the oak table are too large and too black from close up (seen through holes, 26 Dec). | raytrace/photo | small | A table that looks like wood from near too |
| The picture gate of the normal view and its tape part are old and may no longer catch a fault. Look at old against new before saving anew. **Looked at, 25 Dec; not saved anew, the owner decides.** 76 of 175 fail (demo, edges, print, tape; the bare card is the same). All changes came on 23 Dec, before 1.0.0, and nothing has moved these pictures since. Each piece cut from its own spot of paper (`e980284e`, meant); quick hot glue like the slow one (`17b59252`, meant; tape); block letters round from Weekend crafter up (`7388c9c9`, meant); the torn rim's own course (`49e9d7c2`, meant; edges); Standard settles into the photo's pressed glue (`13c422d1`; tape). Look at the last one: a bare blob of hot glue lost its neck and tip and is now a smooth oval, which its commit does not say. Tape also differed from 21 to 23 Dec, kept on purpose (`1894c834`). | app/tests/zoom | middle | Changes to the look are caught |
| Security notice: setuptools 78.1.0 to 78.1.1 in both lock files, then one AI run. Needs a download. | backend | small | A known hole closed |

### Easier to use

| What is missing | Where | Size | What the owner gets |
|---|---|---|---|
| **Done** (`team/next-small`): the Duplicate button, the Edit menu and the right-click menu say in their tooltip that the copy is cut again by hand, so it is not an exact twin, and the status line after a copy says the same (CUT-110). | ui/panels/layerOps.ts | small | Duplicate explains itself |
| Several pieces from one photo: no dragging them into another order, a word search is not split into pieces. ARM computer's files. | ui/ai | middle | "multiple selections from the same photo as separate items", finished |
| Cutting mat buttons (close crosses, swatches, links) are not paper controls. ARM computer's files. | ui/ai | small | One look everywhere |
| For keeps: a piece put back does not show its damage (DOC-177); the damage is worked out but nothing shows it. | desk/putBack.ts, fx | middle | A torn piece stays torn |
| Moving a stuck piece: no hover preview, no count of marks, no marks panel, no hardcore undo (DOC-079 to 139). | state, ui | large | Knowing what a move will cost |
| The card maker: one master skill and a mixer with a Materials channel (SKL-01 to 27, UI-34 to 40). First part merged. | model, ui | large | Skill set per task |

### The rest

| What is missing | Where | Size | What the owner gets |
|---|---|---|---|
| The whole install on a new ARM computer is not tried. ARM computer. | start.ps1 | small | A first start that works |
| "What about writing a native app in rust or something like that": answered, no full rewrite for now. Still to do: measure how much time cutting, tearing and glue flow take, then decide on Rust for those and an app window with its own icon. | cut, glue/hotSim | middle | An answer with numbers |
| Six sticker faces, sticker outlines from a picture, accent pieces (GLU-103, AI-11, CUT-036); pressing makes no bubbles (GLU-034, 037). | sticker, render | middle | More stickers |
| Glue stick and white glue studies are not in the program (GLU-155). The owner chooses side by side first. | glue, exp/glue-stick, exp/glue-wet | large | Every glue flows |
| The main program chunk is about 1.2 MB against a ceiling of 350 KB; `cloud/size-gate` is not merged. "cold start isn't a priority". | app/vite.config.ts | middle | A faster start |

## Waits for the owner

- The edge-shadow checks: `edgeao/profile` G6 and G7 measure the old pale shadow foot. Accept the darker shadow and set the limits to it, and retire the two one-time proofs?
- Evening photos: the four evening lights now look much alike on a lying card. Is that right? (on the review page)
- The NPU package has a licence of its own (not open source). Should other ARM users get it? Until then it stays out of start.ps1 and the repo.
- At Daycare nearly every piece is loose. Is that wanted?
- Should scraps on the desk be able to appear in saved pictures?
- May the newer setuptools be downloaded?
- The code research said: no big clean-up, a few small jobs. Start them? (docs/research/REFACTOR.md on `research/refactor`)
- Things only the owner can bring: a photo of a real child's drawing, of an old handmade card, of a printed newspaper picture (newspaper prints photos too dark); one pop-up card and one moving part built in paper; a test print of the folded card and of a small photo.

## Set aside (never moves to Open by itself)

- The 33 GB image model (Z-Image-Turbo): off. Owner said: do not do it now; never start that download.
- Photos of the owner's own paper (plain paper with a ruler): "Not now". Do not ask again.
- Never merged: `exp/anything` (answer "No"; its leaf scan is share-alike), `exp/wide-tear`, `team/recreate` (traced from real photos, never push either), `team/ray-photo-black` (a trial).
- Pieces that lie over each other in a ring (a new tool). Asked on the review page, owner, 25 Dec 20:33: "Not now, make the cards look more real first". Do not ask again.
- The creases in foil stay. The owner could choose "Yes, but smoother" and chose "Yes, use the new foil".
- "No" from the owner: blow on the card, scratch a hidden message, shake the card, walk inside the card, the card folds itself, a card you can plant.
- "As it is now" (bending) and "As they are today" (pins by day). Envelope as a link: "No, only the file".

## Finished lately (25 Dec)

- For the next version, on `team/round-5`: stitches by skill level, silver foil by a window, crumpled pieces fetched back from the desk, knocked corners. A piece over a torn edge is straight where the normal view draws the card straight (no table); this one also changes saved cards.
- Evening light in photos: white paper white by lamp, softer and wider shadows, cleaner darks, foil keeps its folds, plain words in the photo window (`team/next-light`, 577ffb58).
- Holes with a pin, awl, pencil or punch (key O).
- Several pieces from one photo; a click takes away an unwanted part of a selection.
- Gold mending, and a card that has been through the post.
- Hot glue over pieces of different height, and long threads in photos.
- Sewn thread, rough watercolour, green and yellow paper in photos.
- Torn hairs, one-fold "roof" pieces and crushed card corners in photos.
- A child's knife slips instead of tearing; small holes are snipped; clear tape never rubbed down has a faint veil.
- Selection on a computer without NVIDIA is much faster (small models on the processor).
- Moving a piece and typing are about twice as fast; the numbers are on the review page, as the owner asked.
- Phone photos in HEIC open; drawings keep their colour; the crash note says what was not saved.

Holes, several pieces, gold, post, glue on pieces and sewn thread are in main and on GitHub (71f93eeb). The long threads and the evening light too (33d56535).
