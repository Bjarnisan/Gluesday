## Appendix A: Original requests

Every message the user typed, oldest first, word for word (typos included). Times are UTC. "Sent while work was running" means the message arrived while earlier work was still going. Each message lists the requirements that carry it; superseded ones are marked.

### U001 · 17 Dec 2026, 18:35 UTC · typed

> I want you to create a program for creating Christmas Cards  
> Every year I used to do elaborate photoshopped photos that I would go pretty crazy with, but gen AI has made it too easy.  
>
> So this year I want to make it look like I've printed out on paper, cut out the different elements and glued them on.  
>
> So I want you to create a photoshop type program but for simulating the style of cutting stuff out of paper and gluing it on.  
>
> Features:  
>
> * i need layers  
> * I want AI selection for stuff I want to cut out  
> * I want the style of cutting out to be as if using scissors, exacto-knif,  burning the edges, just folding or other tools. I want to be able to chose what effect to use. Do a ton of resreash  and find plenty of refenrence photoes. I also want to be able to adjust skill level of cut-out.  
> * I want glue effects like smearing of glue. Again look for a ton of reference fottage.  
> * You also need to develop a bunch of different fonts, 6 to 12 different ones that follow the style of cut out. And I want to be able to use different colors for each letter.  
> * I also want a local gen AI model for quickly creating extra assets to use.  
> * I want to be able to set different paper effects/types of paper. Thick paper, glossy paper, photo paper, magazene, news paper etc. Again download lots of references.  
> * I need to be able to save my project. I want to keep the reference photos as well.  
> * When starting a new project, I want to be able to switch between different styles. Like 2.5 D where things are very layered. More like South Park. Kinder garten art time etc. But I also want to be able to swap style after already starting.  
>
>
> I want you to work on this individually. Start up the program, do tests yourself. Do a bunch of research to try to figure out any feedback you need from me. Don't stop and wait for my feedback though because we can always change things later.  
>
> I want the UI to have the same kind of cut-out styling. The entire menu and everything. UI can have different styles to choose between as well.  
>
> The important thing is that what's made should have a hand, crafted look so you need to work a lot with shaders and such to make it look realistic. Also imperfections on the edges of the paper where it's suppoed to be cut is good.  
>
> Let me know where you place the reference photos so I can review them

Carried by: CUT-001, CUT-002, CUT-003, CUT-004, CUT-005, CUT-010, CUT-011, CUT-012, CUT-018, GLU-001, PAP-01, RND-001, RND-002, RND-004, TXT-01, TXT-05, AI-01, AI-08, DOC-001, DOC-006, DOC-007, UI-01, UI-16, REF-01, REF-02, REF-03, REF-05, NFR-001, NFR-002, NFR-009, NFR-010, NFR-011, NFR-012.

### U002 · 17 Dec 2026, 23:06 UTC · typed

> Can you work a bit more on the shaders to make the paper look more realistic? I think it needs more texture, slight imperfections and maybe sub surface scattering

Carried by: PAP-06, PAP-13, PAP-19.

### U003 · 17 Dec 2026, 23:08 UTC · sent while work was running

> I think maybe some improvements to lighting as well for it not to be completely uniform. That effect should be subtle though

Carried by: RND-051.

### U004 · 17 Dec 2026, 23:12 UTC · typed

> We want multiple light sources with some variation in color temperature.  
>
> Let's add some choices. For Christmas we want a bit warmer colors and maybe a skybox or whatever it's called? We'll need a tab for setting render environment I guess

Carried by: RND-056, RND-057, RND-076, RND-079, RND-086, RND-087.

### U005 · 17 Dec 2026, 23:14 UTC · sent while work was running

> I haven't reviewed the reference photos yet, but make sure to differentiate between rendered and real photos

Carried by: REF-07.

Note: The aside "I haven't reviewed the reference photos yet" is information, not a requirement.

### U006 · 17 Dec 2026, 23:23 UTC · typed

> To be clear, the render environment tab should be for adjusting all the related environment stuff.  
>
> I also want options for simulating different ways of carpeting the image. Film with a lot of grain, vhs, vet, digital camera, phone camera, scanner.  
>
> For simulating paper material you can find reference photos that aren't paper cut out art, but just photos of paper. You'll find a lot more examples of that too use

Carried by: RND-087, RND-094, RND-095, RND-096, RND-097, RND-098, RND-099, REF-04.

Note: 'carpeting' is read as 'capturing' and 'vet' as 'CRT'.

### U007 · 17 Dec 2026, 23:25 UTC · sent while work was running

> Can you also suggest a bunch of names for this program? I don't want to limit it to Christmas only, so please come with suggestions and check if they are already in use

Carried by: NFR-003, NFR-004, NFR-005, NFR-006.

### U008 · 17 Dec 2026, 23:27 UTC · typed

> The different render modes should also include 90s computer art, digital render and whatever else you can think of

Carried by: RND-100, RND-101, RND-102.

### U009 · 18 Dec 2026, 00:19 UTC · typed

> I'll go with Gluesday

Carried by: NFR-006.

Note: Choice of name from the suggestions made for U007.

### U010 · 18 Dec 2026, 00:21 UTC · typed

> I created a git  
> https://github.com/Bjarnisan/Gluesday

Carried by: NFR-008.

Note: The repository link; push rules come from later messages and memory.

### U011 · 18 Dec 2026, 00:34 UTC · typed

> yes, go ahead and push

Carried by: none. Push approval, a one-off ("yes, go ahead and push"). The standing rule it informs (every push needs the user's explicit OK) is NFR-018.

### U012 · 18 Dec 2026, 01:05 UTC · typed

> I'm signed into github now

Carried by: none. Status information (the user signed in to GitHub so the approved push could run).

### U013 · 18 Dec 2026, 07:35 UTC · typed

> I want you to implement a auto save that can restore in the event of a crash as well as logging where it asks you if you want to view the log file so we can fix any crashes

Carried by: DOC-011, DOC-015, DOC-031, DOC-032.

### U014 · 18 Dec 2026, 07:50 UTC · typed

> I think the contract between the layers can get improved realism. The edges still don't like quite right and also when one thing is partially overlapping another thing, there should be a bump visible through the paper. That varies by the thickness and type of paper below it and the type of paper you put on top of it. In some cases some of the textures from the paper below also bleeds through. This is dependent on the skill of the person making the card, do how hard they press down when gluing and evenness and amount of glue used since glue makes the paper wet darkening the paper and allowing more texture though.  
>
> I want to be able to set overall skill level of card maker as well as skill per category, a bit like a volume control where you call set a slider for overall skill level as well as individual category

Carried by: SKL-01, SKL-02, GLU-008, GLU-012, GLU-014, GLU-015, GLU-024, GLU-032, GLU-033, GLU-038, GLU-045, GLU-054.

Note: 'contract between the layers' is read as 'contact between the layers'.

### U015 · 18 Dec 2026, 07:54 UTC · typed

> I want some of the history saved in the save file so it's possible to undo after opening out again and not apply the latest change if that's what caused the crash

Carried by: DOC-046, DOC-047, DOC-048.

### U016 · 18 Dec 2026, 08:03 UTC · typed

> I also want 2 editing modes. Standard and persistent (try to think of better, on theme, names) where in persistent mode changes leaves marks like paint residue, so taking off and moving something leaves marks

Carried by: DOC-079, DOC-080, DOC-082.

### U017 · 18 Dec 2026, 08:11 UTC · typed

> I want to be able to enable and disable this feature, also after the fact

Carried by: DOC-083, DOC-085.

### U018 · 18 Dec 2026, 09:48 UTC · typed

> The undo button should also be able to open a history side panel where hovering over an entry previews what it looks like

Carried by: DOC-068, DOC-071.

### U019 · 18 Dec 2026, 10:17 UTC · typed

> I want the user interface to seem like it's physically made. Changing tabs should have a quick animation and all UI buttons should look like real physical pises of paper.  
>
> Changing the skill level should also update the UI to be more professional. Work on the animation for changing between those to look good.  
>
> For history mode I want a hardcore mode where undo just adds a change so it doesn't remove glue stains and such.  
>
> I also want animations for deleting stuff. Showing that they get ripped or bendt and sometimes crumbled when removed.  
>
> Copying an item shouldn't produce an exact copy. Three cutout should have the same type of defects skill-level dependent but differently placed.

Carried by: CUT-101, CUT-102, SKL-50, DOC-104, DOC-142, UI-02, UI-03, UI-23, UI-34.

### U020 · 18 Dec 2026, 10:20 UTC · typed

> For the edges remember that thickness and properties can be different and that some paper types can have varying properties dependent on orientation. Wrapping paper is much easier to cut in pine direction than the other

Carried by: CUT-113, CUT-114, CUT-124, PAP-34.

### U021 · 18 Dec 2026, 10:23 UTC · typed

> Delete animations should also have randomness to them and I want you to try to estimate frustration level of the user and how quick they are doing things. Both should also increase chance of ripping, crumbling etc.

Carried by: DOC-147, DOC-150, DOC-151, DOC-155, DOC-156.

### U022 · 18 Dec 2026, 10:30 UTC · typed

> Push the commits.  
> This isn't in use yet, so no need to maintain backwards compatibility, but keep in mind that it will need to be added at some point in the future

Carried by: NFR-055, NFR-056.

Note: The opening "Push the commits." is a one-off push approval (no requirement); the backward-compatibility policy is carried by the listed IDs.

### U023 · 18 Dec 2026, 10:53 UTC · typed

> Look for research papers on ripping and cutting to see if you can gain any more insights for realism

Carried by: REF-26.

### U024 · 18 Dec 2026, 10:54 UTC · sent while work was running

> Same for looking into what can be done to improve the render realism

Carried by: REF-27.

### U025 · 18 Dec 2026, 10:56 UTC · typed

> I want to learn more about these things as well so I also want you to make a Claude site that explains the things you've found and how they work. No rush on that site. Finish your research first. The web page should have lots of illustrations to help explain

Carried by: REF-34, REF-35, REF-36.

### U026 · 18 Dec 2026, 10:59 UTC · typed

> Since effects are dependent on scale enlarging and shrinking a cutout should update the edges

Carried by: CUT-079.

### U027 · 18 Dec 2026, 11:01 UTC · typed

> But only for changes above a threshold. So small changes can be done without a recalculation.  
>
> Also try to keep some consistency so it's not massive changes in overall shape when shrinking or enlarging a cutout that's on the lowest skill level

Carried by: CUT-080, CUT-087.

### U028 · 18 Dec 2026, 11:04 UTC · typed

> The big clumsy mistakes should shrink a bit or grow with scaling. Scaling up or down can add our remove some as well and there is also a detail level for how detailed things can be cut out depending on skill level

Carried by: CUT-071, CUT-089, CUT-091.

### U029 · 18 Dec 2026, 11:09 UTC · typed

> Rotating a cutout shouldn't change the edges either

Carried by: CUT-096.

### U030 · 18 Dec 2026, 11:22 UTC · typed

> I want to be able to do some adjustments to color and brightness as well, but it's important to still respect the medium a photo is printed on and printing technique. I want you to research that as well.  
> Also I want Lazer cutter to be a cut out option

Carried by: CUT-006, CLR-01, CLR-02, REF-29.

### U031 · 18 Dec 2026, 11:27 UTC · typed

> I also want sticker to be an option.  
>
> There should also be option for adding glitter where you place glue first, then pour glitter and blow it gets blown off towards the top of the screen. Mostly the party with glue will be the only part with glitter, but some glitter remains other places and glitter also gets caught on seams between layers.

Carried by: GLU-076, GLU-077, GLU-078, GLU-079, GLU-080, GLU-101.

### U032 · 18 Dec 2026, 11:32 UTC · typed

> I want the color adjustments to show what the finished result will look like as I'm editing. I don't want to play guessing games and redo all the time to find the value I want.

Carried by: CLR-17.

### U033 · 18 Dec 2026, 11:34 UTC · typed

> I want the workspace around the card in making to fill up with scraps and such as I'm working. How much should depend on skill level. And there should be on option to clean it

Carried by: DOC-185, DOC-186, DOC-187.

### U034 · 18 Dec 2026, 11:41 UTC · typed

> The skill levels should have names like pre-school, elementary, design student all the way to God like.  
>
> Lowest skill would be day care or something like that?  
>
> While it doesn't make sense logically, all tools should be available for all skill levels. Anything else just becomes messy

Carried by: SKL-28 (superseded by SKL-34), SKL-29, SKL-30, SKL-35, SKL-44.

### U035 · 18 Dec 2026, 11:44 UTC · typed

> I think we should drop design student and professional designer and name them something else.

Carried by: SKL-31, SKL-35.

### U036 · 18 Dec 2026, 11:45 UTC · typed

> Use paper engineer instead of art teacher

Carried by: SKL-31, SKL-32 (superseded by SKL-34).

Note: Paper engineer was later dropped in the five-level ladder (U050), so its main item is superseded; the ban on "Art teacher" stays in force.

### U037 · 18 Dec 2026, 11:47 UTC · typed

> Remember also that the look of the mouse pointer should depend on the skill level

Carried by: SKL-60.

### U038 · 18 Dec 2026, 12:59 UTC · typed

> Margin around the subject should support negative values as well

Carried by: CUT-031.

### U039 · 18 Dec 2026, 13:10 UTC · typed

> The default render style is very blury  
> I want the default styles to be usable without needing to do adjustments.  
>
> Everything should have good default values that are a bit skill dependent although anything but a very subtle blur is a poor default as it's just not nice to look at or work with  
>
> For render I also want a toggle switch for turning on/off render mode.

Carried by: RND-017, RND-018, RND-019, RND-020, RND-021, RND-041.

### U040 · 18 Dec 2026, 13:13 UTC · sent while work was running

> default style should also not be the 2.5D since the basic is to cut out stuff and glue on

Carried by: RND-008.

### U041 · 18 Dec 2026, 13:18 UTC · typed

> the cut out with scissors is also cut in an unrealistic way. It looks too computer generated. Also with sufficient skill it should also cut out the holes

Carried by: CUT-013, CUT-018, CUT-075.

### U042 · 18 Dec 2026, 13:19 UTC · sent while work was running

> the wonkiness scale for the text should also be flipped so neat is on the right. same applies to everything else

Carried by: TXT-14, UI-48. Direction half withdrawn by U064 (superseded by UI-96).

### U043 · 18 Dec 2026, 13:23 UTC · sent while work was running

> I prefered the name wonkeyness

Carried by: UI-49.

### U044 · 18 Dec 2026, 13:25 UTC · typed

> for the cutout options they should be almost perfect when on the pro mode for all options

Carried by: CUT-040, CUT-045, CUT-046 (superseded by CUT-045, CUT-040).

Note: "Pro mode" meant the top of the old slider; after U048 "almost perfect" applies to Master paper artist and the top (God-like) makes no mistakes.

### U045 · 18 Dec 2026, 13:26 UTC · sent while work was running

> and also the toddler is way too god with the knife for example

Carried by: CUT-051.

Note: 'too god' is read as 'too good'.

### U046 · 18 Dec 2026, 13:47 UTC · typed

> Remember that we re-named the skill levels and god-like should be as perfect as possible  
>
> Also make sure that the different tools are somewhat comparable to each other for the same skill level

Carried by: CUT-039, CUT-040, CUT-062, SKL-35.

### U047 · 18 Dec 2026, 13:47 UTC · sent while work was running

> Leser cutter still needs setup, so it shouldn't be exact

Carried by: CUT-149.

### U048 · 18 Dec 2026, 13:49 UTC · sent while work was running

> God like means no mistakes. It should be slightly better than what is physically possible for a given tool. It's meant to be G O D god-like

Carried by: CUT-018, CUT-040, CUT-041, CUT-045, CUT-059.

### U049 · 18 Dec 2026, 13:52 UTC · typed

> Skill level should also effect the quality of the materials used. How uniform the thickness of the paper is, quality of the print etc  
>
> I think you should be documenting all the requirements to make sure all of them are being met

Carried by: SKL-46, PAP-43, PAP-45, NFR-015.

### U050 · 18 Dec 2026, 13:53 UTC · sent while work was running

> There are too many names for skill levels. Drop half of them

Carried by: CUT-045, SKL-34, SKL-35.

### U051 · 18 Dec 2026, 13:54 UTC · sent while work was running

> Stuff like sharpness and evenness of the burn should be crazy good at good like though and very uneven for kindergarten

Carried by: CUT-058, CUT-059, CUT-060.

Note: 'good like' is read as 'God-like'.

### U052 · 18 Dec 2026, 13:55 UTC · sent while work was running

> When writing down requirements you should also add the ones you've deduced

Carried by: NFR-016.

### U053 · 18 Dec 2026, 15:05 UTC · typed

> You should also be testing the UI for mistakes and usability. Settings that have a higher impact should be placed higher

Carried by: UI-70, UI-73.

### U054 · 18 Dec 2026, afternoon (time not recorded) · typed

> Let's use sonnet more to save on tokens

Carried by: NFR-142.

### U055 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> You should also make a simplified UI option so it's not so overwhelming with all the configuration options to start with

Carried by: UI-76 to UI-93 (the Simple interface, docs/SIMPLE_INTERFACE.md).

### U056 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> I also want to be able to group layers

Carried by: DOC-212 to DOC-239 and NFR-143 to NFR-146 (layer groups, docs/LAYER_GROUPS.md).

### U057 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> I want to be able to adjust width and height of selected options. you need to add sques along the sides of the selection rectangle
>
> The zooming with mouse wheel is also behaving a bit weird.
>
> Also the tape needs better ripping. dukt tape for example rips mostly cleanly along x and y axis because of the internal threads, but a few of them can often end up poking out. those internal threads also add more texture to that tape

Carried by: DOC-207 to DOC-211 (side handles), UI-75 (wheel zoom), GLU-118 to GLU-120 (duct tape), REF-49.

### U058 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> the hot glue doesn't look quite right

Carried by: GLU-121, REF-49.

### U059 · 18 Dec 2026, evening (time not recorded)

> can you make sure textures can handle all zoom levels? They look off when zoomed in a lot

Carried by: RND-131.

### U060 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> and can you check the background of the side bars. It has to be a different texture from the work surfice

Carried by: UI-94.

### U061 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> the textures should be one of those infinate zoom algorithams

Carried by: RND-132, RND-134.

### U062 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> the cutting board background should be a limited size and be on a table so it's more realistic

Carried by: RND-133, RND-134.

### U063 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> the side bars also need to be clearly on a different level from the rest of the background so they are visually seperated

Carried by: UI-95 (and UI-94).

### U064 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> also, I was wrong about the direction for the sliders. They need to match what the title says. It would also be great if the effect the slider controls is applied to the slider button itself as it's moved

Carried by: UI-96, UI-97, UI-98.

### U065 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> in the style section I want to be able to set default attachment type and skill level and for each of the layer I can choose between following the default setting or a custom one

Carried by: UI-99, UI-100, UI-102, DOC-240 to DOC-243, SKL-69.

### U066 · 18 Dec 2026, evening (time not recorded) · sent while work was running

> for the card, I want to be able to choose a custom picture as an option

Carried by: UI-101, RND-150.

### U067 · 19 Dec 2026 (time not recorded)

> I think you should add Ambient Occlusion for the transitions. it would basically be a slight shadow around all cutouts that are on top of another cutout and depends a bit on thickness and stuff. I think that will help with realism since the edge around the pieces isn't quite realistic

Carried by: RND-151, RND-152, RND-153.

Evidence (lane E1, 19 Dec): built. The edge shadow is in the shadow shader (one-sided, height-aware, on the ambient share only), Cut & Glue defaults to Edge shadow 0.7 (calibrated against the REAL photos: soft, one-sided, not an outline, no blur), and a card without overlapping pieces is unchanged. Gates run on the real GPU: profile 0 FAIL, parity G5 36 PASS, UI gate 120 PASS, 7 of 10 shader mutations killed. See RND-151 to RND-153 for the numbers.

### U068 · 19 Dec 2026 (time not recorded)

> also, what happened to the glitter? I don't see a way of actually adding glitter

Carried by: GLU-076 to GLU-100, GLU-113. The owner wanted it now: scoped on 19 Dec as a first slice on the current code in `docs/GLITTER.md`. Built since: the tool (key J) with Glue, Pour and Blow, the glitter layer in the Layers list (icon, thumbnail, right-click menu), Properties with the three actions on top, the simulation calibrated on the five skill levels, and the drawing (`glitter-slots`). Evidence: `app/tests/ui/glitter.mjs` (G1-G10, 463 checks, real mouse and keys), `app/tests/glitter/` (render gates G-W1..G-K1, sim gates, calibration), `app/src/glitter/__tests__`. Not in the slice: stickers (GLU-113), Dry-fit and For-keeps behaviours, glitter following moved pieces (GLU-089).

### U069 · 19 Dec 2026 (time not recorded)

> the tape also needs edge shadow

Carried by: RND-154, RND-155, RND-156, RND-157. Decided: tape strips get the same soft one-sided edge shadow on what they lie on, strength by tape thickness; this reverses `docs/EDGE_OCCLUSION.md` open question 5 (a one-line amendment of that file is for its owner). Designed in `docs/EDGE_FIBRES.md` section 9. Built by lane T1 on 19 Dec (shader term, pass uniforms, harness `harness/edgeaoTape.ts`, gates `tests/edgeao/tape.mjs`, mutations, contact sheet); the tape probe change is intentional and not re-recorded (the joint calibration lane records it). The owner has not seen it yet.

### U070 · 19 Dec 2026 (time not recorded)

> and all the edges need a little bit of texture. right now they are smooth, but in reality there would be some fibers and stuff sticking out

Carried by: RND-158 to RND-164. Designed in `docs/EDGE_FIBRES.md`; measured on 18 REAL photographs (one by script). Nothing is built yet.

### U071 · 19 Dec 2026 (time not recorded) · answered on the questions page

> They all need a darker shadow with quicker fade
>
> The threads for duct tape are white and don't stick straight out but have bend since it's a soft these
>
> So it depends on skill level
>
> Second click on the same item should select only that one

Carried by: RND-165, RND-166, RND-167, RND-168, RND-169, RND-170, PAP-56, GLU-122, GLU-123, GLU-124, GLU-125, GLU-126, GLU-127, GLU-128, UI-103, UI-104, UI-105, UI-106, UI-107, UI-108, SKL-70, DOC-244, DOC-245, AI-17, NFR-149, REF-50, and notes on RND-133, RND-134, RND-139, RND-140, RND-142, RND-150, RND-153, RND-154, RND-158, RND-163, GLU-108, GLU-121, DOC-054, DOC-081, DOC-104, DOC-185, DOC-191, UI-90, CUT-047. The owner answered all 76 open questions on the questions page; the four notes above (typos included) are binding and override the chosen option where they differ. Every answer and its consequence is in `docs/DECISIONS.md`. Only the history default (DOC-244) was built; the rest is decision only.

### U072 · 22 Dec 2026 (time not recorded) · answered on the questions page

> All four pages at once

Carried by: DOC-249 to DOC-254. The question was what a card that opens should let one design (front, inside left, inside right, back).

### U077 · 22 Dec 2026 (time not recorded) · typed

> Can you place the letters quickly one by one?

Carried by: DOC-263 (and DOC-264). Said about the making-of film.

### U078 · 22 Dec 2026 (time not recorded) · chosen

> Yes, but with real recorded barks

Carried by: DOC-270. The owner's answer to the singing-pet experiment.

### U079 · 22 Dec 2026 (time not recorded) · answered on the questions page

> Yes, and it can fall apart

Carried by: DOC-271. The question was about paper snowflakes as a part of the app.

### U080 · 22 Dec 2026 (time not recorded)

> Yes, with a window tool and secret messages

Carried by: RND-175, RND-177, CUT-178, DOC-275. The question was whether the candle behind the card should be built.

### U081 · 22 Dec 2026 (time not recorded)

> I really liked the effect of the candle giving of light

Carried by: RND-175, RND-176. Said about the experiment where one blows on the card. Blowing itself got a No.

### U082 · 22 Dec 2026 (time not recorded)

> Yes, to watch and to send as a film

Carried by: DOC-283. The owner's answer to the toy theatre experiment.

### U083 · 22 Dec 2026 (time not recorded)

> Can you work on making the ray tracing way more realistic? I'm fine with it taking 10+ minutes to render the card

Carried by: RND-178.

### U084 · 22 Dec 2026 (time not recorded)

> I think the paper is also unnaturally flat and uniform

> Work on making a plain piece of paper as realistic as possible. Find samples of different types of paper

Carried by: RND-179.

### U085 · 22 Dec 2026 (time not recorded)

> Can you set a few fable agents to work on simulating the hot glue flow? It should be some useful stuff with fdm printer research since they are both pushing out plastic. I want to try a few different approaches and see if we're able to improve. Remember the glue gun is held by hand so is unstable and the holder uses the trigger to control out flow.

> Set some agents to try to simulate glue stick and such as well. After they've finished their first try they can compare notes and try to improve and learn from each other

Carried by: GLU-155.

### U086 · 22 Dec 2026 (time not recorded)

> I want another agent to try to simulate blowing glitter blowing. It should try to simulate glitters differences in stickiness to different surfaces and how turbulent blowing is and how the wind moves across the card

Carried by: GLU-156.

### U087 · 22 Dec 2026 (time not recorded)

> Can you get another agent to look into it we should refactor the code base so it's easier to work with?

Carried by: docs/BACKLOG.md (an investigation first; rows follow if the owner says yes).

### U088 · 22 Dec 2026 (time not recorded)

> Set one fable and one opus agent to do a security audit. Then check each other's work. Then give me a summary of which one did best etc

> Fix så the findings

Carried by: NFR-152.

### U089 · 22 and 23 Dec 2026

> I really want to work more on realism. Especially in terms of final result. What more can we do our try?

> I want you to try to recreate some of the cards as accurately as you can. Use the learnings from that to spin up new improvements, then try again so it's a loop

> I want parallel runs using different agent models to get different perspectives

> When running comparisons you should crop away/black or the background so only the card it's visible as that's what we care about and the background quality can give it away

> You can do some comparisons with background as well since it's nice of the cards blend properly with the environment. You can also try to composite a fake card on top of a photo of a real card. Get creative with different ways of measuring

Carried by: NFR-153, RND-178.

### U090 · 23 Dec 2026 (time not recorded)

> The scissors in our background look fake btw. Can you set an agent to work on that?

> No feel feel to update the colors to make them more accurate

Carried by: RND-178 (things on the table), CLR-32, CLR-33.

### U091 · 23 Dec 2026 (time not recorded)

> Can you utilize cloud agents more?

> I'm general you should unload as much as possible to cloud agents to speed up overall progress

Carried by: NFR-154.

### U092 · 23 Dec 2026 (time not recorded)

> start building the cards that aren't rectangles

Carried by: DOC-286.

### U093 · 23 Dec 2026 (time not recorded)

> You can make the glue simulation really good even if it's slow, then use that as a basis for making a quicker version

Carried by: GLU-155.

### U094 · 23 Dec 2026 (time not recorded)

> Do what you can to fix the white

> Yes, widen the limit. Realism is number 1 priority

The second line answers the question whether the limit for how warm or bluish white paper can look in photos may be widened. It covers that limit only.

Carried by: RND-185, NFR-153.

### U095 · 23 Dec 2026 (time not recorded)

> Since we are already using an image generator, kids there a way to get that to make a realistic version of the card?

> Can't you take our best render, then add some noise to is for the image gen model to fix

> What about 98% noise and an image as example?

> You should also evaluate if any of the results can be used to help up the realism of our renders? Even if image gen route is good, I want the staying point as realistic as possible

Carried by: RND-181, RND-178.

### U096 · 23 Dec 2026, on the review site

> The bumps don't look real. They look too smooth and even. It gives them a very computer generated look

> Remember folding and such does permanently deform paper. I assume that's because there are internal micro tears or something.

Carried by: RND-184.

### U097 · 23 Dec 2026, about 19:16

> Can you up the ray tracing quality. I'd rather spend 5-10 minutes to get something a lot better. Maybe add a quality option

Carried by: RND-186.

### U098 · 23 Dec 2026, 20:34, on the review site

> The edge of the burn is to predictable and should be more uneven like real burnt paper, but a lot better. It should also curl as well

Carried by: CUT-203. (The hole in the picture it was said about came from a test drawing, not from the match.)

### U099 · 23 Dec 2026, 22:05

> I'm going to start to use the program soon. Is there anything to finish before that? Realism improvements can keep getting developed as I'm using it. There is auto save right

> I'll be using the program on a different machine so there won't be any conflicts

Carried by: NFR-156, DOC-288.

### U100 · 23 Dec 2026, 22:14

> Get a git version ready and Mark it as first release

> Please prioritize this work so I can get started

Carried by: version 1.0.0 (tag v1.0.0), NFR-156, DOC-288.

### U101 · 23 Dec 2026, 22:18

> Can you add a "send error report" button as well

Carried by: UI-124.

### U102 · 29 Dec 2026, about 06:05

> With all these code changes and fixes I think it's good to take another look at code architecture to make sure that it's easy to work with. Can you also look up solutions for making it easier for AI to work on code bases? Helping find the code etc

Carried by: docs/BACKLOG.md and docs/research/CODE_FOR_AI.md (looked at first; rows follow if the owner says yes).
