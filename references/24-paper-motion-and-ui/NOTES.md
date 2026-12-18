# 24 - Paper motion and paper UI (peel, rip, crumple, bend; tabs, labels, tickets; neat vs rough craft)

41 images: 36 ground-truth and 5 mood-only. **All 41 are real photos.** As far as could be checked, none is a render, illustration, AI image or video frame. Two are photos whose background the uploader removed before arranging several pieces on one canvas; these are labelled as composite layouts. Three are staged shots and are labelled mood-only. Videos and animations are listed as links only (section 6).

An independent verification on 2026-12-18 removed 2 of the original 43 images, renamed 2 and corrected 25 descriptions or notes (section 1, "Verification").

Purpose: reference for three requests.

- **A physical paper UI.** Tabs, buttons, labels and menus should look like real pieces of paper, and changing tabs should have a short animation.
- **Skill-driven UI polish.** Raising the skill level should make the UI look more professional, and the change between levels should be animated.
- **Delete and copy behaviour.** Deleting should look like ripping, bending or crumpling, and copies should vary: the same kind of defects, placed differently.

It complements:

- 13 (UI paper craft), which already holds a Dymo label, an embossing labeler, hole reinforcements, Japanese paper tags, a masking-tape lift, paper prototypes and CSS recipes;
- 23 (peel and residue marks: what stays behind on the sheet);
- 06 (glue), whose six `lifted-edges__*` photos are the edge-lift references for glued cut-outs;
- 01 (scissor cuts) and 17 (wear).

Nothing here duplicates those folders. All picks were checked against the 1,201 entries in folders 01-23, and again at verification against the 1,263 entries and image files in folders 01-23 and 25-27.

- **Ground-truth** means a real photo in which the subject is paper or card. Calibrate shape, edge and shading cues on these.
- **Mood-only** means one of these:
  - a real photo of the same mechanism on another material (vinyl);
  - a staged stock-style or still-life shot;
  - a photo whose paper detail is too small to measure.

  Use these for pose, composition and motion ideas only.

**Nothing in this folder is a video frame.** No openly licensed real footage of paper being ripped, crumpled or peeled was found that could be downloaded. Videos are listed as links only (section 6) and were never downloaded. Every timing value in section 5 is a suggested starting value from animation conventions plus the stills here, not a measurement.

Sources and licences (only CC0, CC BY, CC BY-SA and public domain were accepted; no NC, ND, Unsplash or Pexels):

| Licence | n |
|---|---|
| CC BY 2.0 | 21 |
| CC BY-SA 2.0 | 11 |
| CC BY-SA 4.0 | 4 |
| CC0 1.0 | 4 |
| CC BY 4.0 | 1 |

33 images come from Flickr and 8 from Wikimedia Commons.

Flickr files are the 1024 px ("_b") size, except two smaller originals (536x800 and 800x600). Commons files are 1280 px standard thumbnails of larger originals. Each manifest entry gives the exact image URL, author, licence and source page, and ends with the folder-17 measurement block. The images are gitignored. The notes and manifest are tracked.

**Scale:** this folder is about shape and motion, so no mm/px scale is given. Size cues appear in the descriptions where a known object is in frame (fingers, a ticket, notepad squares).

## 1. Audit log

- **Searched:**
  - Flickr public search with a licence filter (CC BY, CC BY-SA, CC0, PDM, "no known restrictions"): about 130 full-text and tag queries.
    - Peel: peeling sticker, peel off label, peeling poster, peeled corner, curled corner paper, peeling the backing, peeling masking tape.
    - Crumple: crumpled paper (ball, in hand, trash), scrunched or screwed-up paper, paper ball, writer's block.
    - Tear: tearing or ripping paper (in half, hands, newspaper, a page, a letter or photo), torn in half.
    - UI objects: index tabs, tab dividers, file folder tab, dymo or embossed label, label maker tape, kraft, shipping or manila tags, cloakroom ticket, raffle tickets, roll of tickets, ticket stub.
    - Signs: handwritten sign, hand-lettered sign, cardboard sign, handwritten menu, paper menu handmade.
    - Rough craft: kids, preschool, kindergarten and first-grade craft, child cutting paper, homemade card kid, toddler collage, construction paper shapes, paper prototype.
    - Neat craft: papercut, scherenschnitte, paper sculpture, quilling, layered paper art, die-cut card, handmade card scrapbooking.
  - Wikimedia Commons through the API. Full-text queries were used when the search answered (tearing paper, index tabs, manila folder, luggage label, papercut art and others). Category members were also listed: *Peeling stickers*, *Damaged stickers*, *Crumpled paper*, *Paper wrinkles*, *Torn paper*, *Folded paper*, *File folders*, *Ring binders*, *Tickets*, *Punched tickets*, *Used tickets*, *Price tags*, *Product tags*, *Bag tags*, *Hotel baggage labels*, *Treasury tags*, *Labeling tape*, *Label printed signs*, *Paper signs*, *Cardboard signs* and *Paper toys*, plus *Cutout animation* for video links.
  - The Internet Archive advanced-search API, for video links only.
  - 2,664 candidates were gathered: 1,790 from Flickr and 874 from Commons. About 1,380 were viewed on contact sheets; many Commons thumbnails failed to load because of throttling. 67 were opened at preview size.
- **Blocked:**
  - Openverse returned 429 with a retry-after of about 8 hours, so it was not used.
  - Commons full-text search (CirrusSearch) often returned "too busy", including for every video search, so a zero result from it is not a real zero.
  - The Wikimedia image hosts (`thumb.wikimedia.org` and `upload.wikimedia.org`) allowed only 2-4 requests before 429s lasting 10 minutes or more, so Commons files were fetched one every 3-5 minutes. After nine files the hosts refused every request for over 30 minutes. Six chosen Commons files were therefore not fetched. They are worth adding later:
    - *Color-coded index tab dividers with colored Mylar tabs (Anselmo Die & Index)*, CC BY-SA 4.0: neat production tabs. Check it is a photo, not a render;
    - *Index tab on dictionaries.png*, CC BY-SA 3.0: thumb-index tabs, partly added by hand;
    - *Document File Folders (23665323559)*, CC BY-SA 2.0: a stack of folder tabs;
    - Lewis Hine's NARA photo of a girl placing index tabs with tweezers, public domain;
    - *-7 365- Good Times (5334644323)*, CC BY-SA 2.0: a ticket-stub close-up;
    - *PLEaSE DO NOT TOUCH (4366639799)*, CC BY 2.0: a cardboard sign.
- **Checks:**
  - Each file starts with the JPEG signature FF D8 FF, is 15 KB-8 MB and decodes in System.Drawing.
  - Each file was viewed whole on a contact sheet after download.
  - Flickr licence ids were read from each photo page and Commons licences from the API. For the two staged typewriter photos, the Commons file page records own work with a Nikon D610 camera metadata block.
  - No image is a render or AI image as far as can be judged. Two Flickr images (varèche's paper textures) had their background removed and several pieces arranged on one canvas by the uploader; they are labelled as composites in `capture_note`.
- **Rejected:**
  - A "peel" hit that shows a plastic disc, not paper.
  - Several street-art and poster hits whose main subject is a third party's character art.
  - Game-book cover art on file tabs.
  - A sign with profanity.
  - A fast-food chain's printed sign.
  - A colourful tab *illustration* on Commons (not a photo).
  - Children holding newspapers (not tearing).
  - Two papercut photos whose artwork the uploader did not make ("done by friend"; a named street artist's work). The photo licence cannot cover someone else's artwork.
  - "Paperball 2" on Commons: its "copyrighted free use" tag is permissive but is not one of the four accepted licences.
  - A raffle-ticket macro (weak; repeats another ticket image).
- **Not found** (gaps; nothing openly licensed and real turned up):
  - a sheet photographed *mid-tear* between two hands, with the tear line visible. The nearest stand-ins are the typewriter grip (wind-up pose), the torn poster edge and the torn kraft pieces;
  - a crumpled ball photographed in mid-air;
  - an openly licensed real *video* of ripping, crumpling or peeling paper. Commons categories *Peeling stickers* and *Crumpled paper* hold stills only, and Internet Archive hits were unlicensed TikTok or YouTube mirrors;
  - a GIF page with an open licence showing these actions;
  - (after verification) a glued cut-out lifting at its edges: use folder 06's `lifted-edges__*` photos;
  - (after verification) identical production copies hanging side by side, as the precise counterpart to the varied sunflowers.
- **Verification (2026-12-18, independent check of all 43 images):**
  - Every image was viewed whole, with native-resolution crops wherever a claim depended on detail.
  - Each `image_url` was downloaded again (generic User-Agent): all 43 SHA-256 hashes matched the files here.
  - Licences: all 34 Flickr licences match both the oEmbed answer and the photo page; all 9 Commons licences, authors and "own work" claims match the API. Video links: the three Commons videos and the CC BY 2.5 Internet Archive film match their stated licences; nothing was downloaded.
  - Duplicates: none against the 1,263 entries and image files in folders 01-23 and 25-27 (by Flickr id, Commons name and file hash).
  - **Removed (2)**, moved out of the repository with their manifest entries and reasons:
    - `cutout-lift__pasted-paper-silhouette-edges-lifting__flickr.jpg`: the bright rim read as a lifted edge is the paper's white margin, the same width all round, including where nothing lifts. The subject is a street paste-up of unknown authorship, and the photo is black and white. Folder 06 covers edge lift better.
    - `craft-neat__commercial-red-papercuts-identical-repeats__commons.jpg`: no two identical papercuts are visible (every design differs), and the whole frame is commercial papercut art that the photographer did not make, which this folder's own rule rejects.
  - **Renamed (2):** `tag__kraft-tags-stitched-inked-edges` became `tag__cream-tags-stitched-inked-edges` (the tags are cream, not kraft), and `craft-rough__child-cut-shapes-on-contact-paper` became `craft-rough__loose-shapes-on-contact-paper-collage` (no maker is stated and several shapes are punched or die-cut).
  - **Corrected:** the sticker macro shows its pale back on the outside of the rolls (not the printed face); printed label tape has square-cut ends (not rounded); the menu card's letters do not grow or run off the card; the taped sheet hangs nearly flat; the raffle strip has one fold (not an S); the typewriter shot shows no stress creases; the "fingernail" sticker photo shows a two-thumb pinch after the lift; the kraft-and-grey composite does not show heavy kraft crumpling; the cloakroom number is hand-written; only tabs A-O are visible on the roster; the graph-paper ball has no scale in frame. Corrected entries carry a dated `capture_note`.
  - **Kept with flags:** the two typewriter photos come from a stock photographer who names himself on his Commons user page (author now "Shixart1985 (Nenad Stojković)"); the photographer's own name is watermarked on the raffle roll; the hydrangea star is Shuzo Fujimoto's origami design; the stamped doll and bear on the cream tags are probably commercial stamp designs; the sticker sheet carries emoji art. Study shape and motion only.
  - `peel__fingernail-lifting-small-sticker-corner__commons.jpg` keeps its name because folder 26's NOTES cites it; its description now says what the photo shows.

## 2. What each image teaches

Full descriptions, licences and measurements are in `manifest.json`. In the tables below, GT means ground-truth and M means mood-only.

**Peel and lift**

| File | Use | Teaches |
|---|---|---|
| `peel__sticker-curling-back-from-corner-macro__flickr` | GT | Thin layer rolls into tight tubes (a few mm) along its edges about a nearly straight hinge, with the pale, dirty back on the outside and the printed face inward; soft shadow under the rolls. |
| `peel__poster-sheet-curling-off-pole-backlit__flickr` | GT | Broad single curve of a poster-weight sheet; translucency against light; white fibrous torn edges. |
| `peel__backing-folded-off-slit-sticker-hands__commons` | GT | A peel starts with a flex: the sticker is bent at the slit, the liner pops up there and the thumb folds it back. Shows the two-hand pose. |
| `peel__fingernail-lifting-small-sticker-corner__commons` | GT | Despite the name, a two-thumb pinch just after the lift; sticker size against fingers. No buckle of the sheet is visible. |
| `peel__printed-decal-delaminating-mid-peel-hand__commons` | GT | Mid-peel by hand; the face layer delaminates and white paper stays stuck in patches; whitened stress at the peel front. A model for a "botched" removal. |
| `peel__vinyl-film-rolled-back-with-tweezers__flickr` | M | Rolling peel with a constant-radius cylinder and a straight, travelling front (vinyl, not paper). |
| `peel__peeled-envelope-strips-rolled-tight__flickr` | M | Tightly rolled peel-off strips (rolled on purpose by the uploader): the spiral end view; every roll differs. |

**Tear**

| File | Use | Teaches |
|---|---|---|
| `tear__eggshell-label-breaking-into-fragments__commons` | GT | A forced removal leaves small chips concentrated at the edges, with the middle intact. Intact and failed copies side by side. |
| `tear__raffle-stubs-torn-and-crushed__flickr` | GT | Small items torn off a strip keep one straight perforated edge and fold into soft wads, not balls. |
| `tear__hands-gripping-sheet-to-rip-from-typewriter__commons` | M | Wind-up pose before a rip: the sheet bows smoothly between two fists (no creases visible). Staged, and caught before the tear. |

**Crumple**

| File | Use | Teaches |
|---|---|---|
| `crumple__printer-paper-flat-to-ball-stages__flickr` | GT (composite layout) | The whole crumple sequence in one image (four separate sheets), from flattened crease network to wad. The paper type is not stated; "printer paper" is a guess. |
| `crumple__kraft-and-grey-paper-half-crumpled__flickr` | GT (composite layout) | Thin grey and brown papers crease into a dense fine web; a smooth pink sheet folds into fewer, rounder panels. Ragged, fibrous torn edges. Does not show heavy kraft. |
| `crumple__hands-crushing-book-pages-on-typewriter__commons` | M | Stage 1: pages buckle into a few large folds under the palms. Staged. |
| `crumple__loose-ball-on-5mm-grid-pad__flickr` | GT | Stage 2 to 3: a loose ball with open folds and flat panels; the grid gives scale. |
| `crumple__graph-paper-ball-on-wood-table__flickr` | GT | Stage 3: a fairly tight ball (no scale in frame); ink lines fragmented across facets; a tiny contact shadow. |
| `crumple__handwritten-note-ball-closeup__flickr` | GT | Handwriting broken across facets; facet ridges lit by warm side light. |
| `crumple__white-ball-hard-side-light-shadow__flickr` | GT | Under hard light the facets read as many small planes, and the shadow is spiky, never round. |
| `crumple__three-balls-staged-falling-line__flickr` | M | Composition of a "tossed" arc; size and tightness vary between balls. |

**Paper UI objects**

| File | Use | Teaches |
|---|---|---|
| `tab__index-card-box-staggered-divider-tabs__flickr` | GT | A classic staggered tab row: fixed cut positions, rounded tops, about 1 cm above the stack, the front card hides the tab bases. |
| `tab__mail-organizer-staggered-letter-tabs__flickr` | GT | Alphabetical stagger; each tab leans a little differently. A raised folder is the physical "selected tab". |
| `tab__hanging-file-tabs-handwritten-inserts__flickr` | GT | Diagonal stagger and handwritten inserts with uneven size and baseline. |
| `tab__poll-book-hand-added-edge-tabs__flickr` | GT | Hand-applied side tabs (A-O visible) as a vertical navigation strip, mostly evenly spaced with a small jog. |
| `label__printed-label-tape-on-cases__flickr` | GT | Printed label tape: black capitals, square-cut ends, slightly crooked, wrapping curves. |
| `label__printed-label-tape-clean-dirty-pen-cups__commons` | GT | Similar tape on a curved mesh cup, with the mesh showing through: a plain functional label. |
| `label__red-embossed-tape-curved__flickr` | GT | Embossed tape: a glossy strip with stress-whitened raised letters. Plastic. |
| `tag__cloakroom-ticket-tag-in-hand__flickr` | GT | A premium card tag: clipped corners, an eyelet, printed dashed lines and a big hand-written number. |
| `tag__cream-tags-stitched-inked-edges__flickr` | GT | Craft-shop "distressed" finish: inked edges, stitched border, wrinkled cream paper. Stamp art probably commercial; ignore it. |
| `ticket__raffle-strip-perforations-bending__flickr` | GT | A ticket strip folds on the line between two tickets, so each ticket stays flat. A model for a segmented button bar. |
| `ticket__raffle-roll-perforated-curl__flickr` | GT | Double tickets with serials; the roll curl stays after unrolling. Photographer's watermark in the corner. |
| `sign__hand-lettered-menu-card__flickr` | GT | Hand-lettered menu: uneven marker strokes, slightly drifting baselines, a second colour for emphasis. |
| `sign__hand-lettered-sheet-taped-blue-tape__flickr` | GT | A sheet hung by two tape pieces lies nearly flat, a free corner lifting a little; print and marker mixed. |
| `sign__marker-on-cardboard-sign__flickr` | GT | Cardboard fluting, torn flap, marker bleed, hand-drawn icons. |
| `sign__multilingual-handwritten-additions-on-printed-sheet__commons` | GT | A printed notice overgrown with visitors' handwritten translations, including a printed word struck through and corrected by hand. Every change is added on top and nothing is removed, a physical analogue for hardcore-history undo. |

**Neat vs rough craft**

| File | Use | Teaches |
|---|---|---|
| `craft-rough__child-cut-letters-fathers-day__flickr` | GT | Probably child scissor-cutting (maker not stated): bumpy curves, rounded-off corners, rough letter holes. A drawn logo is in frame; ignore it. |
| `craft-rough__loose-shapes-on-contact-paper-collage__flickr` | GT | Loose placement with random rotation; punched or die-cut and hand-cut edges mixed. Maker not stated. |
| `craft-rough__preschool-repeated-sunflowers-display__flickr` | GT | Repeated hand-made copies are never identical: petal count, size, leaf angle and centre all vary. |
| `craft-rough__adult-scissor-cut-star-with-notes__flickr` | GT | Fast adult cutting: straight snips and polygonal "curves"; notes stuck on at angles. |
| `craft-rough__construction-paper-shapes-labelled-board__flickr` | GT | A literal paper interface: layered sheets, hand-cut shapes, sticky-note labels. |
| `craft-neat__layered-handmade-card-punched-borders__flickr` | GT | Hobbyist-neat assembly: even spacing, aligned edges, punched corners, consistent mat reveals. |
| `craft-neat__knife-cut-lace-paper-scroll__flickr` | GT | Knife precision: even 1 mm-or-less lines, clean ends, a deliberate curl. The maker is not stated. |
| `craft-neat__precision-folded-hexagon-star__flickr` | GT | Crisp, symmetric folds, the opposite of crumple creases. Shuzo Fujimoto's Hydrangea design, folded by the uploader. |

## 3. Peel: how the curl forms

1. **Start: a bend, not a lift.** The piece is flexed until an edge pops up (`peel__backing-folded-off-slit-sticker-hands`), or a fingernail gets under one corner (no photo here shows the nail itself; `peel__fingernail-lifting-small-sticker-corner` shows the pinch just after). For 1-2 frames the corner rises only a little: about 2-4 % of the piece's width.
2. **Hinge line.** A straight fold line forms across the piece, roughly perpendicular to the pull direction. When the pull is from a corner, the hinge runs diagonally.
3. **Curl radius depends on stiffness.**
   - A thin sticker rolls tight: a few mm, as a tube that shows its pale back on the outside, with the printed face turned inward (`peel__sticker-curling-back-from-corner-macro`).
   - A poster-weight sheet makes one broad curve whose radius is close to half the flap length (`peel__poster-sheet-curling-off-pole-backlit`).
   - Film keeps a constant-radius cylinder that travels with the peel front (`peel__vinyl-film-rolled-back-with-tweezers`).
   - Card does not roll; it bends once and stays nearly flat.
4. **The front advances in jerks.** Adhesive peeling is stick-slip: the front sticks, then jumps (see the physics links in section 6). Real stick-slip is far too fast to see, but it justifies a slightly uneven, stepped peel front (on twos or threes) rather than a perfectly smooth one, so the stepping is not purely a style choice.
5. **Light.**
   - The underside of the lifted part is paler and duller (adhesive and paper fibres).
   - Thin paper turns translucent when light comes from behind the flap.
   - The flap casts a soft shadow whose offset grows with lift height. It starts at 0 at the hinge and is widest at the free edge.
6. **Failure modes** (skill or age dependent):
   - clean release (neat);
   - edge-first lifting of a glued cut-out, corners and narrow parts first (no photo in this folder; see folder 06, `lifted-edges__ransom-letters-lifted-corners` and `lifted-edges__peeling-paper-flakes-curled-shadows`);
   - delamination, where the face layer comes away and a white paper layer stays stuck in patches (`peel__printed-decal-delaminating-mid-peel-hand`);
   - fragmenting into small chips along the edges (`tear__eggshell-label-breaking-into-fragments`).
7. **After removal** the strip keeps a curl memory (`ticket__raffle-roll-perforated-curl`; `peel__peeled-envelope-strips-rolled-tight` shows strips rolled tight on purpose, so it is an end-state look, not evidence of natural curl). A removed piece should not lie flat again.

## 4. Crumple and tear stages

**Crumple** (`crumple__printer-paper-flat-to-ball-stages` shows most stages in one image, as four separate sheets):

| Stage | Outline | Surface | Size (long side) | Shadow |
|---|---|---|---|---|
| 0 flat | rectangle | flat | 100 % | thin, even |
| 1 buckle | rectangle with bent edges | 2-4 large soft folds where the hands press (`crumple__hands-crushing-book-pages-on-typewriter`) | 85-95 % | uneven, lifted corners |
| 2 half-crumple | irregular, some original edges still straight | flat panels plus new facets, open folds (`crumple__loose-ball-on-5mm-grid-pad`, the kraft pieces) | 50-65 % | patchy |
| 3 ball | ragged blob, no straight edges | many small facets; ink lines break into short fragments, one on each facet (`crumple__graph-paper-ball-on-wood-table`, `crumple__handwritten-note-ball-closeup`) | 25-35 % (a letter or A4 sheet becomes a ball about fist-sized; a general estimate, since no photo here shows scale) | small contact shadow; under hard light a spiky outline, never round (`crumple__white-ball-hard-side-light-shadow`) |
| 4 re-flattened (for undo in hardcore mode) | rectangle, edges wavy | permanent crease network of fine lines; flat areas are split into polygons | 95-98 % | creases catch light |

Paper weight changes the look:

- **Kraft and card:** fewer, larger facets with sharper ridges. This is a general rule; no photo here shows heavy kraft or card crumpled.
- **Thin papers:** a dense web of fine creases (the grey and brown pieces in `crumple__kraft-and-grey-paper-half-crumpled`, and `crumple__printer-paper-flat-to-ball-stages`).
- **Smooth, soft paper:** fewer, larger, rounder folds (the pink sheet in `crumple__kraft-and-grey-paper-half-crumpled`).
- **Small items such as tickets:** they never become balls. They fold into soft wads (`tear__raffle-stubs-torn-and-crushed`).

**Tear:**

- **Wind-up.** The paper bows between the two grip points (`tear__hands-gripping-sheet-to-rip-from-typewriter`; diagonal stress creases are expected in a real pull but are not visible in that photo). Hold this for 1 pose.
- **Propagation.** It is fast. The tear path follows the hand direction overall, but wanders in detail along fibres. Paper tears straight only along a perforation or a fold (a ticket strip folds on the lines between tickets: `ticket__raffle-strip-perforations-bending`).
- **Torn edge.** A white, fibrous band 0.5-2 mm wide shows on coloured or printed paper, wider on the side that was torn upward (`peel__poster-sheet-curling-off-pole-backlit`, the grey recycled paper in `crumple__kraft-and-grey-paper-half-crumpled`).
- **After the tear.** The two halves separate with a small rotation (5-15°) about the last-torn point, and each half curls slightly away from the tear.

## 5. Motion cue table (suggested starting values)

Two timing conventions are used here:

- **"On twos":** a new pose every 2 frames at 24 fps, which is 12 poses/s or about 83 ms each.
- **"On threes":** a new pose every 3 frames, which is 8 poses/s or 125 ms each.

These are starting points for tuning; none was measured from real footage (see gaps). Stepped (held-pose) timing reads as hand-made and suits low skill levels. Smooth, eased timing reads as machine-made and suits professional levels.

| Action | Total | Poses (twos) | Stages | Notes and skill link |
|---|---|---|---|---|
| Tab change | 180-260 ms | 2-3 | The old tab drops 2-4 px and its shadow shrinks; the new tab rises 4-6 px and its shadow grows. The page sheet slides or swaps behind. | Novice: on threes, 1-2 px overshoot, ±1° wobble. Pro: smooth ease-out, no wobble. |
| Paper button press / release | 60-90 ms down, 120-180 ms up | 1 + 2 | Shadow to contact and 1-2 px down; on release a small lift. | Keep under 100 ms down so it feels responsive. |
| Skill-level change (rough to neat UI) | 400-700 ms total | 3-5 per element | Each UI piece is swapped. The rough piece lifts at a corner and peels away (3), then a neat piece drops in square (2). Stagger 30-60 ms per element, left to right. | Going down in skill: the reverse, with the new pieces landing slightly crooked (±2-4°). |
| Peel-off delete | 300-500 ms | 4-6 | Corner lift (1), curl front travels in steps (2-4), free piece drops away or fades (1). | Low skill: higher chance of delamination or chips left behind (section 3). |
| Rip delete | 220-400 ms | 3-5 | Wind-up hold (1), tear runs across (1-2), halves separate and rotate 5-15° (1-2). | Tear path jitter scales inversely with skill. |
| Crumple delete | 350-600 ms | 4-7 | Buckle (1), half-crumple (1-2), ball with size shrinking to 25-35 % (1-2), drop or toss (1-2). | The ball's final position varies; the shadow goes from even to spiky. |
| Bend on removal (light delete) | 150-250 ms | 2-3 | Piece lifts at one end and bends about the hinge, then slides out. | For small pieces such as tickets or labels. |
| Toss away (after crumple) | 250-400 ms | 3-5 | Arc down and out of frame; optional single bounce. | Staged arc reference: `crumple__three-balls-staged-falling-line`. |
| Paste-down (new or copied item) | 120-200 ms + 60 ms settle | 2 + 1 | Drop, slight squash of the shadow, settle. | Copies land with small per-copy differences (section 7). |

**Reduced motion** (`prefers-reduced-motion: reduce`):

- Replace every motion above with an instant state change or a fade of 100 ms or less.
- Keep the *end state*: a crumpled scrap icon, the residue left in hardcore mode, the new tab sheet. Information therefore does not depend on motion.
- Never loop or auto-play paper flutter.

## 6. Video, animation and reading links (links only; nothing downloaded)

| Link | Licence and availability | What it teaches |
|---|---|---|
| [Animacion CutOut clip (Commons)](https://commons.wikimedia.org/wiki/File:Animacion_CutOut_clip.webm) | CC BY-SA 4.0, 65 s, a student film (Tec de Monterrey, Mexico City) | Jointed paper cut-out characters, held poses and a low pose count; a mid-skill cut-out motion reference. |
| [Three Little Pigs, paper animation families workshop (Commons)](https://commons.wikimedia.org/wiki/File:Three_Little_Pigs_National_Media_Museum_UK_Paper_Animation_Families_2012.ogv) | CC BY-SA 2.0, 16 s, National Media Museum UK workshop, made by a family | Amateur cut-out motion: uneven spacing, pieces that slide rather than bend, hand-cut shapes. A good model for the lowest skill level. |
| [Youth Media Camps: character cut-out animation compilation (Internet Archive)](https://archive.org/details/macsdca-Youth_Media_Camps_-_Week_1_Day_2_Character_Cutout_Animation_Compilation) | Viewable; no licence stated (do not reuse footage) | Child-made cut-out animation: wobble, sizes that drift between frames, crooked placement. |
| [White and green paper rose (Internet Archive)](https://archive.org/details/jr_whitegreenpaperrosempg) | CC BY 2.5, James N. Reynolds, 2005 | Stop-motion of paper pieces assembling into a rose and falling apart: a build-up and break-down sequence of paper pieces. |
| [Namakura Gatana, 1917 (Commons)](https://commons.wikimedia.org/wiki/File:Kouichi_Jun%27ichi_-_Namakura_Gatana_(1917)_-_4-minute_restored_version.webm) | Public domain, 4 min 19 s | Very early hand-made animation with few distinct poses per second; shows that held, stepped poses still read clearly. The file page does not state the technique. |
| [NFB blog: Animation techniques, cut-out](https://blog.nfb.ca/blog/2018/06/14/animation-techniques-cutout/) | Embeds NFB films, including *Le merle* (McLaren and Lambart), *Mr. Frog Went A-Courting* (Lambart) and *My Financial Career* (Potterton). Free streaming depends on region; NFB film pages may show purchase options. | Professional cut-out timing: crisp held poses, white cut-outs that split apart and recombine (*Le merle*), economical motion. Study the timing only; do not copy any film's look. |
| [Stop Motion Studio manual: Shooting on twos](https://help.stopmotionstudio.com/en/manual/Shooting_on_Twos) | Text page | The timing arithmetic: 24 images per second on ones, 12 on twos and 8 on threes, with each image held for 2 or 3 frames. |
| [Wikimedia Commons: Category Cutout animation](https://commons.wikimedia.org/wiki/Category:Cutout_animation) | Mixed open licences | An index to check again when Commons search is back up (it includes a *Prinz Achmed* stills category; the film itself is not on Commons). |
| [Harvard SEAS: "Rock, paper, crumple"](https://seas.harvard.edu/news/rock-paper-crumple) | Article with an embedded **simulation** video (not real footage) of a crumpling sheet | Each repeat crumple splits flat facets into smaller ones, and total crease length grows roughly logarithmically: a model for the re-flattened (stage 4) crease network and repeated undo damage. |
| [Gottesman et al. 2018, "A state variable for crumpled thin sheets", *Communications Physics*](https://www.nature.com/articles/s42005-018-0072-x) | Open-access journal; the article references a supplementary movie of crease networks over repeated crumple-and-unfold cycles (Mylar, not paper). Not opened in this session: the publisher page blocked automated fetching. | Crease networks are random in layout but grow reproducibly, the same principle as "same defects, different placement" for copies. |
| [Physics World: high-speed camera probes the peeling of sticky tape](https://physicsworld.com/a/high-speed-camera-probes-the-peeling-behaviour-of-sticky-tape/) | Article (no video embedded) | Peeling is stick-slip: longer sticks give longer slips. This supports a stepped peel front. |
| [Dalbe et al., "Multiscale stick-slip dynamics of adhesive tape peeling" (arXiv)](https://arxiv.org/abs/1509.02799) | Open preprint (PRL 2015), with high-speed image sequences in the figures | Micro- and macro-scale stick-slip of a peel front: why a peel looks jerky up close. |

## 7. Neat vs rough craft (skill-level UI and imperfect copies)

| Cue | Rough / child (low skill) | Quick adult (mid) | Neat / professional (high) | Files |
|---|---|---|---|---|
| Cut edge | Wobbly, bumpy curves; chewed or overshot corners | Straight snips with visible changes of direction (curves become polygons) | Smooth, continuous, knife-sharp; fine lines of 1 mm or less hold their width | `child-cut-letters-fathers-day`; `adult-scissor-cut-star-with-notes`; `knife-cut-lace-paper-scroll` |
| Corners | Rounded off by accident or cut past the corner | Sharp but not square | Exact, or rounded on purpose with a punch (every radius the same) | `child-cut-letters`; `layered-handmade-card-punched-borders` |
| Placement and rotation | Random rotation of roughly ±5-15°; overlaps and pieces crowding the edge | Roughly aligned, ±2-5° | Aligned to a grid, under ±1° | `loose-shapes-on-contact-paper-collage`; `construction-paper-shapes-labelled-board`; `layered-handmade-card` |
| Spacing and margins | Uneven; gaps and pile-ups | Roughly even | Even, with consistent narrow reveals between layered mats | same three |
| Lettering | Marker, with uneven stroke weight and drifting baselines | Marker on sticky notes | Printed label tape, stamps, embossing | `sign__hand-lettered-menu-card`; `craft-rough__construction-paper-shapes-labelled-board`; `label__printed-label-tape-on-cases`; `label__red-embossed-tape-curved` |
| Fixing | Lots of visible tape and glue; layers overlap | Short tape pieces torn roughly square; sticky notes | Hidden adhesive, flat, nothing visible | `sign__hand-lettered-sheet-taped-blue-tape` |
| Materials | Construction paper, cardboard, felt-tip | Construction paper plus sticky notes | Patterned papers, punches, stitching, ribbon, crisp folds | `sign__marker-on-cardboard-sign`; `tag__cream-tags-stitched-inked-edges`; `craft-neat__precision-folded-hexagon-star` |
| Repeats | Each copy differs in part count, size and angle | Same shape, different detail | Near-identical copies (still with tiny differences); no photo here shows them | `craft-rough__preschool-repeated-sunflowers-display` |

**Imperfect copies.** The sunflower display is the key image. Copies of one design share the *kind* of imperfection (petal shape, centre texture, leaf style) but differ in *where* and *how much*:

- petal count varies by ±1-2;
- size varies by about ±10 %;
- leaf angles differ;
- centres sit off-centre by different amounts.

A rule that matches this: give each copy a new random seed for defect placement, but keep the skill level's defect amplitude and defect types. Suggested amplitudes (estimates from these photos, to tune):

| Skill | Edge jitter | Corner rounding or overshoot | Rotation | Scale |
|---|---|---|---|---|
| Low | 1.5-3 mm | 1-3 mm | ±6° | ±8 % |
| Mid | 0.5-1 mm | 0.5-1 mm | ±2° | ±3 % |
| High | 0.1-0.3 mm | — | ±0.5° | ±1 % |

## 8. Paper UI objects: cues

- **Divider tabs:**
  - Tabs sit at fixed cut positions (third, fifth or eighth cut) and stagger across the width, with rounded top corners and a label area.
  - They stand about 1 cm above the stack.
  - The front sheet hides the lower part of every tab behind it (`tab__index-card-box-staggered-divider-tabs`).
  - Hanging-file tabs lean at slightly different angles (`tab__mail-organizer-staggered-letter-tabs`, `tab__hanging-file-tabs-handwritten-inserts`).
  - The selected tab is the pulled-forward folder: taller, and casting a shadow onto its neighbours.
  - Hand-added side tabs make a vertical navigation strip, mostly evenly spaced with a small jog where one tab went on a little off (`tab__poll-book-hand-added-edge-tabs`).
- **Labels:**
  - Embossed tape has a glossy coloured strip and white stress-whitened letters (`label__red-embossed-tape-curved`).
  - Printed label tape has black capitals on white and square-cut ends, applied slightly crooked (`label__printed-label-tape-on-cases`, `label__printed-label-tape-clean-dirty-pen-cups`).
- **Tags and tickets:**
  - Thick card with clipped corners, a reinforced hole or eyelet and string or elastic, and printed dashed lines that suggest tear-off parts.
  - A big number is the main element; on the cloakroom tag it is written by hand in red marker (`tag__cloakroom-ticket-tag-in-hand`).
  - A ticket strip folds on the lines between tickets, so each ticket stays flat (`ticket__raffle-strip-perforations-bending`). This makes a good segmented-button or toolbar model.
- **Signs and menus:**
  - A sheet taped at top and bottom lies nearly flat, with a free corner lifting a little (`sign__hand-lettered-sheet-taped-blue-tape`).
  - On a hand-lettered menu the stroke weight is uneven and the baselines drift a little (`sign__hand-lettered-menu-card`).
  - Cardboard shows fluting and marker bleed (`sign__marker-on-cardboard-sign`).
  - A literal paper interface is shown in the two paper-prototype boards.

## 9. Ten most useful items

1. `crumple__printer-paper-flat-to-ball-stages__flickr`: the whole crumple sequence (flat creases, folds, half-crumple, wad) in one image, shown as four separate sheets. It is the key frame set for a crumple-delete.
2. `peel__sticker-curling-back-from-corner-macro__flickr`: tight peel curls along the edges, the hinge line, the pale back on the outside of the roll and the shadow under it.
3. `peel__printed-decal-delaminating-mid-peel-hand__commons`: a real mid-peel by hand, where the layers split and leave paper behind. This is the low-skill "botched removal" look.
4. `craft-rough__preschool-repeated-sunflowers-display__flickr`: hand-made copies of one design, all different. It is the model for imperfect copies (new defect placement, same defect kind).
5. `tab__index-card-box-staggered-divider-tabs__flickr`: the physical tab row (cut positions, rounded tops, the front sheet hiding the tab bases). This is the target look for the tab bar.
6. `peel__poster-sheet-curling-off-pole-backlit__flickr`: a broad curl on thin paper, translucency against light and white fibrous torn edges.
7. `tear__eggshell-label-breaking-into-fragments__commons`: intact and forcibly removed copies side by side. It shows the chips left behind by a rough removal.
8. `craft-rough__child-cut-letters-fathers-day__flickr` with `craft-neat__layered-handmade-card-punched-borders__flickr`: the rough and neat ends of the skill slider, as a pair.
9. `ticket__raffle-strip-perforations-bending__flickr`: segments that stay flat and fold only on the lines between them. It is a model for a paper button bar that flexes.
10. `sign__multilingual-handwritten-additions-on-printed-sheet__commons`: additions pile up on top and are never removed, a physical picture of hardcore-history undo.

Most useful link: the [Three Little Pigs family paper animation](https://commons.wikimedia.org/wiki/File:Three_Little_Pigs_National_Media_Museum_UK_Paper_Animation_Families_2012.ogv) (CC BY-SA 2.0). Its amateur cut-out timing is the low-skill motion target, to contrast with the professional NFB cut-out films linked in section 6.
