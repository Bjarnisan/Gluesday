# 27 - Craft workspace mess (scraps that build up around the card while you work)

25 images: 22 ground-truth and 3 mood-only (after the verification pass in the audit log, which removed two photos and downgraded one). **All 25 are real photos.** As far as could be checked, none is a scan, render, illustration, AI image, composite or video frame. Three are labelled mood-only: a staged scene, a party scene, and a composed tidy-desk shot whose sheet is probably PVC. Videos are listed as links only (section 7); none was downloaded.

Purpose: reference for a workspace that fills up with scraps around the card in progress. The amount and spread depend on skill level, and a "clean up" action clears it. This folder covers what real scrap looks like, how large it is, where it lands, how it overlaps, and how a tidy worker's table differs from a child's. It complements folders 01, 02, 06, 07, 11, 13, 16, 24, 25 and 26. Section 2 lists the useful photos already in those folders; they are not duplicated here.

- **Ground-truth** means a real photo of an actual working table, mat or floor, with paper or card scrap made by real cutting, tearing or spilling. Calibrate sizes, shapes, spread and overlap on these. Colour is usable except where the capture note says otherwise (one black-and-white photo and one phone-filtered photo).
- **Mood-only** means a real photo that is staged or is not a craft session. Use it for the general look and the extreme end of the range only, never for calibration.

Sources and licences (only CC0, CC BY, CC BY-SA and public domain were accepted; no NC, ND, Unsplash or Pexels):

| Licence | n |
|---|---|
| CC BY 2.0 | 15 |
| CC BY-SA 2.0 | 9 |
| CC0 1.0 | 1 |

All 25 come from Flickr. Files are the 1024 px ("_b") size, except four where the original is smaller: 597x597, 612x612, 640x480 and 1000x594. Each manifest entry gives the exact image URL, author, licence, source page, `capture`, `realism_use` and, where needed, a `capture_note`. The images themselves are gitignored. The notes and manifest are tracked.

**Scale and measurement convention.** Sizes in mm are estimates from objects of known size in the frame: cutting-mat grids (1 inch = 25.4 mm), scissors (about 130-200 mm), A4 sheets (210x297 mm), adult hands (palm about 80 mm wide), and an inch ruler in one laser photo. Every size in these notes is an estimate ("est.") unless a grid lies directly under the piece. Each manifest description ends with the folder-17 measurement block: light-tone mean, dark-tone mean, luma mean and SD at 400 px, and native fine-grain SD.

## Audit log

- **Searched:** Flickr public search pages with a licence filter for CC BY, CC BY-SA, CC0, PDM, US government works and "no known restrictions". There were 153 distinct text and tag queries, including: paper scraps, craft table mess, craft mess, offcuts, paper offcuts, cutting snowflakes, paper snowflakes in progress, papercut in progress, scissors and scraps, cutting mat, craft knife, stencil cutting, collage workshop, scrapbooking table, card making, kids crafts table, glitter mess, sequins, confetti, sticker sheet, laser cut skeleton, laser cut paper, model-making studio mess, torn paper, crumpled paper, paper ball, wastebasket and others. Wikimedia Commons was searched by category: *Children doing arts and crafts*, *Offcuts*, *Laser-cut products*, *Paper snowflakes*, *Glitter*, *Confetti* and *Paper art*. In total 2,304 candidates were gathered (2,053 Flickr, 251 Commons). About 1,500 new Flickr candidates were viewed on 19 contact sheets, and about 110 were opened at preview size. 37 Flickr photo pages were read to confirm the licence. Candidates were deduplicated by photo ID against the 1,241 entries in folders 01-24. The final files were also compared by SHA-256 against every image in folders 01-26.
- **Blocked:** Openverse returned 429. Commons full-text search returned "cirrussearch-too-busy-error", and Commons thumbnails returned 429 after a few requests. Only category listings worked, so few Commons candidates could be viewed. A zero result from Commons in this session is therefore not a real zero.
- **Checks:** each file starts with the JPEG signature FF D8 FF, is 15 KB-8 MB and decodes in System.Drawing. Each file was viewed whole, and the scrap areas were viewed as crops. On 2026-12-18 each `image_url` was downloaded again, and its SHA-256 matched the file on disk (27 of 27, before the verification pass removed two; see below).
- **Removed after download** (kept out of the folder):
  - two duplicates of folder 26: the child cutting a snowflake over spilled gold glitter (now `26-glitter-and-stickers/glitter/strays__gold-glitter-on-table-around-paper-snowflake__flickr`) and three poured glitter piles (`26 .../pour__three-colour-glitter-piles-spilled__flickr`);
  - a collage night with a prominent magazine masthead;
  - book-page strips beside a prominent art-pencil brand box;
  - cut word slips on a mat, cut from label tape whose backing repeats a label-maker brand name;
  - a papercut with dropouts swept into a mat corner, where a spray-adhesive can label and a template publisher's name are large in frame (this was the best "swept tidy" example; see section 6);
  - an office desk with crumpled paper, where drink cans and a tissue box show large logos.
- **Rejected at preview:** vinyl stickers cut in the shape of a company logo; a stencil in the shape of a social-network bird logo; a card with a licensed cartoon character; a third-party game-character papercraft set; a glue stick with a large brand label; a near-duplicate of the stencil photo (that photo was later removed in verification); a near-duplicate of the snowflake snip pile kept here; foam, felt, fabric, acrylic, plywood and timber offcuts (not paper); shredder strips (not cutting scrap); two Commons photos of warehouse paper offcut bundles with a company advertising watermark; and a single crumpled ball (folder 24 already covers single balls).
- **Not found** (gaps; nothing openly licensed and real turned up):
  - tape ends and torn tape bits stuck to a table edge or to scraps;
  - glue smears, glue-stick crumbs or dried glue blobs on a craft table (folder 06 shows glue on paper only);
  - crumpled rejected attempts scattered around a craft table, a bin or the floor, in an unstaged session;
  - a tidy professional paper artist's desk with an offcut box or sorted offcut stacks;
  - the act of cleaning up: scraps swept into a hand, a bin or a box;
  - a paper (not vinyl or foil) sticker liner with the stickers removed;
  - a close view of curled knife slivers on paper (the one candidate kept carried a signature watermark and was removed in verification).

  The nearest stand-ins are listed in sections 2 and 5.
- **Verification pass (2026-12-18, separate agent).**
  - **Checked:** every image viewed whole, with crops of logos, text and scrap areas; every Flickr source page fetched with a generic User-Agent; the licence read from the page's licence ID and its Creative Commons link; photo ID in `image_url` matched to `source_page`; title and author matched to the page; every `image_url` downloaded again; dimensions and JPEG signatures checked; Flickr photo IDs searched in folders 01-26.
  - **Licences:** all 27 matched the source pages (16 CC BY 2.0, 10 CC BY-SA 2.0, 1 CC0 1.0).
  - **Hashes:** 24 of 27 matched on the first fresh download. The other three (597, 612 and 1000 px files, which Flickr serves as resized variants) came back with different bytes but the same dimensions, and matched exactly on a second download. The CDN serves those variants inconsistently; the files on disk are correct.
  - **Removed (files kept outside the repo, not in this folder):**
    - `slivers__curled-papercut-slivers-on-tarp__flickr`: a "© ... fotographix" signature watermark is overlaid at the bottom centre (folders 04, 05 and 11 reject signature watermarks). The frame is also heavily processed (vignette, high contrast), and nothing in it gives scale.
    - `offcut__stencil-sheet-with-dropped-out-pieces-on-mat__flickr`: the photographer says the stencil was photocopied onto transparencies, so the cut material is plastic film, not paper. The skull design is third-party artwork from an online skull-a-day project, not the photographer's own as the old note said, and it fills much of the frame.
  - **Downgraded to mood-only:** `tidy__knife-ruler-and-board-offcuts-with-holes__flickr`. The photographer tags it plastic and PVC, and the layout looks composed. The tools do not lie parallel, as the old description said.
  - **Corrected descriptions or notes:**
    - The snowflake-workshop cap wordmark is fairly large in the upper left, not small at the edge.
    - Girl-cutting: two cutters (the photographer cut three of the four snowflakes), and the snip cluster is ahead of the cutter, not under the hands.
    - Snip pile: the pile lies beside the hand, not under it.
    - Toddler circles: probably adult-cut around pencil lines; the toddler is gluing.
    - Overhead table: a high-angle view, mostly magazines and sheets.
    - Printed strips: the face-down strip shows mirrored print-through, not a plain back.
    - Rows of pieces: printed strips that look chopped in place for a cut-letter project (judging by the photographer's tags).
    - Ship cut: a few chips lie beyond the mat. The printout is third-party clipart with a colouring-site logo.
    - Laser (Tarbell): tagged paper by the photographer, but folder 25 rejected the same photo as possibly plywood, so treat it as thick board.
    - Other fixes: model desk (mostly finished models), sticker sheet (peeled shapes not confirmable), sequins (orange card on a yellow sheet), crumpled heap (80-200 mm) and confetti filter border.
  - **Kept, with honest notes:** small brand trade dress on crayons and vitamins (dining table), a mat maker's web address (ship cut), a tape-runner maker's mark (stickers), a school name card (laser heap), and an amplifier maker's name and magazine titles (shared table).
  - **Filenames kept:** `snips__snowflake-cuts-done-snip-pile-under-hand` and `chaotic__toddler-cut-circles-and-scissors-on-table` were not renamed, to keep links stable. Read them by the corrected descriptions: the pile is beside the hand, and the circles belong to the toddler's project but are probably adult-cut.

## 1. What each image teaches

| File (stem) | Use | What it teaches |
|---|---|---|
| **Chaotic tables (beginners, children, workshops)** | | |
| `chaotic__snowflake-workshop-table-strewn-with-snips__flickr` | GT | The "many beginners" level: sheets and folded snips cover the whole working edge in a band about 30-40 cm deep, 2-4 layers at random angles, with tools buried in the scrap layer. |
| `chaotic__toddler-cut-circles-and-scissors-on-table__flickr` | GT | A toddler's gluing project: large circles (40-150 mm), probably cut by an adult around pencil lines, overlapping in heaps with work and scrap mixed. Use it for the heap, not for a toddler's cutting quality. |
| `chaotic__child-cutting-paper-at-dining-table__flickr` | GT | Beginner offcut edges: jagged, hacked and notched from restarts. Early in a session, so only a few scraps yet. |
| `chaotic__collage-workshop-magazine-scraps-scissors__flickr` | GT | Collage mess: source pages, half-used pages and clippings of 20-150 mm on one surface, overlapping at angles, with two scissors and tape in the clutter. |
| `chaotic__overhead-shared-craft-table__flickr` | GT | High-angle view (about 50-60 degrees down, not straight down) of a shared table: each maker's patch sits in front of them, and supply bins become islands. The clutter is mostly whole magazines and sheets, with few small scraps. |
| `chaotic__floor-craft-session-offcuts-everywhere__flickr` | GT | Long session on the floor: offcut sheets with rectangular notches fanned about 1 m around the maker, with tape rolls and a mat. Offcuts are sheets with holes, not only small bits. |
| **Scissor snips** | | |
| `snips__girl-cutting-snowflakes-snips-scattered-on-wood__flickr` | GT | Two careful cutters (the photographer and a young cutter), medium mess: small cut-outs (8-20 mm) between finished pieces, a small snip cluster on the table ahead of the cutter, and almost nothing beyond 30-40 cm. |
| `snips__snowflake-cuts-done-snip-pile-under-hand__flickr` | GT | Snips gather in one pile beside the cutting position. The photo shows the pile, not the fall, and the pile is beside the hand rather than under it, despite the filename. Some folded-paper wedges lie in stacks of matching layers. Printed scraps carry the sheet's print. |
| `snips__scissors-and-triangular-snips-beside-snowflakes__flickr` | GT (B&W) | Snip shapes: triangles of 5-25 mm and curled slivers about 2-3 mm by 20-40 mm, densest at the scissor tips. Shapes and spread only; no colour. |
| `snips__finished-snowflakes-and-snips-on-dark-table__flickr` | GT | The tidy pattern: the same scrap as a child's, but confined to a patch within about 10-15 cm of the scissors. Also shows white specks on a dark table. |
| `snips__rows-of-small-cut-pieces-on-mat__flickr` | GT | Size, edges, slight lift and card-like thickness of many 5-15 mm printed pieces on a mat. They look like printed strips chopped in place for a cut-letter project (judging by the photographer's tags), so this is not a scatter reference. |
| **Knife chips, offcuts and strips** | | |
| `tidy__cutting-mat-knife-and-paper-ship-cut__flickr` | GT | A careful knife worker still makes many tiny chips (about 1-3 x 3-10 mm), scattered within about 2.5-12 cm of the piece. Almost all stay on the mat, with a few beyond its edge. Inch grid gives scale. |
| `offcut__printed-strips-beside-their-source-sheet__flickr` | GT | Scraps carry the texture of the sheet they were cut from. A face-down strip of thin printed paper shows faint mirror-reversed print-through, not a clean back. |
| `studio__model-making-desk-card-offcuts-and-mats__flickr` | GT | Knife-and-ruler clutter in a model studio: straight strips and small offcuts among finished card models, drawings, mats and rulers. |
| `studio__model-studio-floor-covered-in-card-offcuts__flickr` | GT | The extreme end: offcuts (20-300 mm) slide off the table and land flat on the floor, up to about 2 m away. |
| **Laser-cut waste** | | |
| `laser__skeleton-sheet-dropouts-and-cut-pieces__flickr` | GT | Machine-cut waste (the photographer tags it paper, but it may be thick board; folder 25 rejected this photo as possibly plywood): an intact skeleton sheet with circle dropouts (3-60 mm) still in or beside their holes, moved less than their own diameter. Inch ruler for scale. |
| `laser__skeleton-sheet-circle-dropouts-close__flickr` | GT | Low-angle view: dropouts tilted half out of their holes, with scorched brown edges and white faces. |
| `laser__laser-cut-paper-pieces-heaped-on-table__flickr` | GT | Intricate cutting makes a large volume of lacy skeletons and small dropouts, even for a careful worker. |
| **Torn scraps, confetti, embellishments, stickers** | | |
| `torn__pile-of-torn-patterned-paper-scraps__flickr` | GT | Torn fragments (30-120 mm) with soft fibrous edges, heaped at a table corner as if pushed aside: a model for the result of "clean up". |
| `confetti__pile-of-hand-cut-paper-squares__flickr` | GT (filtered) | Hand-cut squares of 10-20 mm in a heap that thins to single pieces at its edge. Shapes and overlap only; a phone filter has shifted the colours. |
| `glitter__sequins-scattered-around-handmade-card__flickr` | GT | Radial falloff from a source: sequins (4-8 mm), stars (8-15 mm) and punched shapes (15-30 mm) are densest in a patch of about 15 cm between the tin and the card, with single pieces 20 cm or more away and some on the card itself. |
| `stickers__card-making-sticker-sheets-picked-over__flickr` | GT | A partly used peel-off sheet of silver outline stickers beside the card, among pens, scissors and a tape runner. Which shapes were peeled cannot be confirmed at this resolution. |
| **Mood-only** | | |
| `crumpled__staged-heap-of-crumpled-pages-on-desk__flickr` | mood | Staged "writer's block": loosely crumpled sheets of about 80-200 mm (est.) piled against each other. Only the extreme end of a "too much mess" look. |
| `tidy__knife-ruler-and-board-offcuts-with-holes__flickr` | mood | A composed tidy desk: a few large straight-edged offcuts, one with a square window, and tools laid out at assorted angles. The photographer tags it plastic and PVC, so it is not a paper reference. |
| `confetti__party-confetti-on-tablecloth__flickr` | mood | Party confetti (5-10 mm) spread unevenly across a cloth, in clumps and gaps. Not craft scrap. |

## 2. Useful images already in other folders (not duplicated here)

| File | What it adds |
|---|---|
| `01-scissors-cuts/kid-cut__students-paper-cutting-workshop-offcuts__commons` | Beginner offcuts: wavy edges, hangnail slivers, uneven strips, and negative waste with entry-cut slits. |
| `02-knife-cuts/cutting-mat__offcuts-and-ruler-on-green-mat__unsplash` | Spiky triangular slivers from cutting acute corners, beside a ruler on a mat. |
| `11-cutout-lettering/hole-punch__punched-confetti-dots-macro__flickr` | Hole-punch dots (about 6 mm): slightly cupped, with white cores on printed paper. |
| `24-paper-motion-and-ui/crumple__graph-paper-ball-on-wood-table__flickr`, `crumple__loose-ball-on-5mm-grid-pad__flickr` and the other `crumple__*` files | Crumpled-ball stages, sizes and shading. The grid pad gives scale. |
| `25-laser-cut-paper/laser-slugs-dropouts__waste-skeleton-white-board__flickr`, `laser-slugs-dropouts__card-squares-some-fallen-out__flickr`, `laser-bed-honeycomb__white-card-parts-left-on-bed__flickr` | More laser skeletons and dropouts, some fallen out and some still in place. |
| `26-glitter-and-stickers/glitter/strays__gold-glitter-on-table-around-paper-snowflake__flickr` | Child cutting a snowflake over spilled gold glitter: a feathered patch about 20 x 15 cm (est.) with white snips lying in it. Found for this folder too, but kept in 26. |
| `26 .../glitter/strays__classroom-card-blue-glitter-patch-and-strays__flickr`, `strays__shaped-chunky-glitter-scattered-on-floor__flickr`, `pour__three-colour-glitter-piles-spilled__flickr` | Glitter patches, the halo of stray flakes 1-3 cm beyond a pile edge, and glitter on the floor. |
| `26 .../stickers/construction__dot-sticker-sheets-partly-used-gaps-in-matrix__commons` | Partly used sticker sheets: gaps in the matrix where stickers were peeled. |
| `06-glue-adhesives/pva__wet-white-blob-brush-magazine-letters__commons`, `glue-stick__damp-translucent-glue-band-folded-paper__commons` | Wet glue blobs and glue-stick film: the nearest stand-in for glue mess (on paper, not on the table). |
| `07-tapes-fasteners/masking-tape__strips-on-newspaper__commons`, `washi-tape__torn-ragged-end-print-through__commons` | Torn tape strips and ragged ends: the nearest stand-in for stray tape bits. |
| `13-ui-paper-craft/craft-desk__cutting-mat-closeup__commons` | Mat surface under the scrap layer. |
| `16-paper-on-tables-lighting/flat-lay__art-desk-overcast-window__flickr`, `flat-lay__christmas-card-desk-blotter-night__flickr` | Real crumpled tissue next to rigid objects, and the table light that scraps sit in. |

## 3. Cue table: scrap types, sizes and behaviour

All sizes are estimates (est.) from the objects named in the scale convention.

| Scrap type | Made by | Typical size (mm) | Shape and behaviour | Where it lands | Evidence |
|---|---|---|---|---|---|
| Scissor snips, single sheet | trimming an outline | triangles and wedges 5-30; curls 2-4 wide x 20-60 long | spiky triangles, crescents, long curls that lift off the surface | under the blade; densest within 10-15 cm of the cut | `snips__scissors-and-triangular...`, `snips__finished-snowflakes...` |
| Scissor snips, folded paper | cutting through 4-8 layers (snowflakes, symmetric cards) | 5-70 | stacks of matching pieces that stay together or fan out slightly; mirror pairs | in one pile near where the cutting happens (est.: straight down under the hands; the photo shows the pile, not the fall) | `snips__snowflake-cuts-done-snip-pile-under-hand` |
| Small cut-outs | punched or cut details (hearts, stars) | 8-20 | flat, clean shapes | loose between finished pieces, within 30-40 cm | `snips__girl-cutting-snowflakes...` |
| Knife chips | craft knife on details | 1-3 x 3-10 | tiny, numerous, flat or slightly curled | on the mat, within 2.5-10 cm of the piece | `tidy__cutting-mat-knife...` |
| Knife slivers | knife along long lines | 1-2 wide x 10-80 long (est.) | thin; often curl into arcs and cast small shadows (est.; no verified close-up of curled knife slivers on paper in this folder) | beside the cut line | `tidy__cutting-mat-knife...` (short slivers); folder 02 `knife-macro__hands-cutting-red-papercut-on-mat__unsplash`, `cutting-mat__offcuts-and-ruler-on-green-mat__unsplash` |
| Dropouts (negative pieces) | knife, punch, laser | the size of the hole: 3-60 | exact hole shape, flat, may tilt half out | in or beside the hole, moved less than their own size until swept | `laser__*`, folder 25; knife-cut islands in folder 02 |
| Offcut sheets (positive remainders) | trimming a sheet to size or cutting windows | 20-300 | L-shapes, wide strips, sheets with windows and notches; jagged for beginners, straight for knife and ruler | pushed aside to the edge of the work area; can slide off the table | `chaotic__floor...`, `studio__*` (`tidy__knife...` is mood-only and probably PVC) |
| Straight strips | ruler and knife | 3-20 wide x 50-300 long | straight, sometimes slightly bowed | beside the ruler and source sheet | `offcut__printed-strips...`, `studio__model-making-desk...` |
| Hand-cut confetti and small pieces | repeated small cuts | 10-20 | squares and rhombi | a heap with a thinning edge | `confetti__pile...`, `snips__rows...` |
| Torn scraps | hands | 30-120 | soft fibrous edges, some creased | wherever torn; heaped when pushed aside | `torn__pile...` |
| Punch dots | hole punch | about 6 | slightly cupped discs | heaped under the punch | folder 11 |
| Crumpled balls | rejected attempts | 50-100 (an A4 sheet makes roughly 60-80) | faceted balls that barely roll | set aside at the edge of the work (no unstaged photo found) | folder 24, `crumpled__staged-heap...` (mood) |
| Sequins and small embellishments | spilled from a container | sequins 4-8; stars 8-15; punched shapes 15-30 | flat and shiny | radial falloff from the container; some land on the card | `glitter__sequins...` |
| Glitter | shaker or spill | specks under 1 | feathered patch with strays | patch around the point of use; strays several cm beyond; sticks to scraps and hands | folder 26 |
| Sticker liner and waste lattice | peeling stickers | about the sheet size | shiny liner with empty outlines | beside the card | `stickers__card-making...`, folder 26 |
| Tape bits | tearing tape | 10-40 (est., no photo) | curled, sticky, catches on other scraps | on the table edge and stuck to scraps | gap; folder 07 for tape look |

## 4. Distribution around the work

1. **Source points.** Scrap starts at three kinds of place: where the blade meets the paper (snips, chips, slivers, dropouts), at containers (sequins, glitter), and wherever the maker sets things aside (offcut sheets, rejects, used liners).
2. **Radial falloff from the cutting point.** In every snip photo, density is highest within about 10-15 cm of where the cutting happened and drops off fast:
   - tidy adult: almost nothing beyond about 15 cm (`snips__finished-snowflakes...`);
   - careful cutters over a longer session: thinning to single pieces at 30-40 cm (`snips__girl-cutting...`);
   - children, workshops and long sessions: a band 30-40 cm deep across the whole reachable width (about 60-80 cm per person), with some scraps on the floor (`chaotic__snowflake-workshop...`, `chaotic__floor...`).

   Suggested model (a starting value, not a measurement): density proportional to exp(-r / r0), with r0 about 4 cm for tidy, 10 cm for average and 20 cm for messy work.
3. **Hands and handedness.** Snips gather where the blade works. The photos show one pile next to the cutting position and the densest scrap at the scissor tips (`snips__snowflake-cuts-done...`, `snips__scissors-and-triangular...`). That snips fall straight down, so the pile forms under and slightly in front of the work between the two hands, is an inference (est.); these photos do not show it. Tools that are put down lie on the cutter's working side. No photo shows handedness clearly enough to measure. Suggestion (est.): offset the snip pile 3-8 cm toward the dominant hand, and put laid-down tools 10-20 cm out on that side.
4. **Containers.** Sequins and glitter fan out from the open container toward the card. The densest patch is about 15-20 cm across, with single strays 20 cm or more away, and a few land on the card itself (`glitter__sequins...`, folder 26).
5. **Crumpled balls.** No unstaged photo of crumpled rejects around a craft table was found. The staged heap shows balls piling against each other rather than spreading. Folder 24 shows that a ball on a flat table sits on its facets and hardly rolls. Suggestion (est.): place balls beyond the snip zone, at 25-50 cm from the work or at the table edge, with less than 3 cm of roll. Messy levels can push a few off the edge (the studio-floor photo shows large flat offcuts landing up to about 2 m away).
6. **Overlap.**
   - Messy tables: pieces lie at random angles (rotation roughly uniform), 2-4 layers deep near the hands, newest on top. Large offcut sheets tend to be underneath, because small snips fall onto them later.
   - Folded snips often stay together in stacks of matching layers.
   - Tidy work: offcut sheets are stacked roughly aligned and square to the table edge, and small scrap stays in one patch on the mat.
7. **Faces.** Single-sheet scraps land face up or face down in mixed proportions. The face-down printed strip shows faint mirror-reversed print-through rather than a clean back. Folded snips show alternating mirror faces. Suggestion (est.): 40-60 % face down. Use the sheet's own texture and back colour for each scrap, with faint mirrored print-through on thin printed paper (`offcut__printed-strips...`, `snips__snowflake-cuts-done...`).
8. **Dropouts stay put.** Knife and laser dropouts move less than their own size from the hole until the maker lifts the sheet or sweeps. Scissor snips are the only scrap that falls away from the work by itself.
9. **Edges of the table.** Big flat offcuts slide off table edges and land flat. Small snips stay on the table unless swept (`studio__model-studio-floor...`, `chaotic__floor...`).

### Tidy versus messy

| Cue | Beginner or child | Average adult | Careful or professional |
|---|---|---|---|
| Spread | whole reach, 60-80 cm wide, some on the floor | mostly within 30-40 cm | within 10-15 cm, on the mat |
| Typical scrap | large, jagged offcuts with restarts; wobbly pieces; abandoned attempts | mixed snips and offcut sheets | many small, precise chips and slivers; few large straight offcuts |
| Count | fewer cuts but more and bigger waste pieces, plus rejects | medium | can be many tiny bits on intricate work, but all kept together |
| Overlap | deep, random angles; work and scrap mixed | some overlap near the hands | single layer; offcuts stacked and aligned |
| Tools | open and lying in the scrap | put down beside the work | laid parallel to the mat edge, capped |
| Glitter and sequins | broad spill; on the card, hands and scraps | a patch near the container | contained or none |
| Evidence | `chaotic__*`, `glitter__sequins...` | `snips__girl-cutting...`, `studio__model-making-desk...` | `snips__finished-snowflakes...`, `tidy__cutting-mat-knife...` (`tidy__knife...` for the look only: mood-only, probably PVC) |

Note: skill changes the *spread and tidiness* more than the raw number of pieces. Intricate work by a skilled cutter makes many tiny bits (`tidy__cutting-mat-knife...`, `laser__laser-cut-paper-pieces...`). A child makes fewer but larger pieces and spreads them much further.

## 5. Clean-up cues

- **No photo shows the act of cleaning.** The gap is in the audit log, and the best "swept to a corner" example was removed for prominent brand labels.
- **What a cleaned table looks like:**
  - scraps pushed into one heap at a corner or edge (`torn__pile...`);
  - offcut sheets stacked and aligned (`tidy__knife...`, which is mood-only and probably PVC; no paper example was found);
  - tools laid parallel to the edges.
- **What does not clean away:**
  - mat scratches and smudges (folder 13);
  - glitter strays, which cling to everything (folder 26 notes);
  - glue marks (folder 06).

  Suggestion (est.): a "clean" action removes paper scrap but leaves a few glitter specks and any marks on the mat.

## 6. Suggested starting values for skill levels

These are suggested starting values that fit the photos above, not measurements. All are est.

| Parameter | Beginner or child | Average | Careful or professional |
|---|---|---|---|
| Falloff radius r0 around the cutting point | 20 cm | 10 cm | 4 cm |
| Maximum scrap distance from the card edge | 40 cm (plus floor spill) | 25 cm | 12 cm |
| Snips per scissor cut | 1-2, large (15-40 mm) | 1-2, medium (8-25 mm) | 1-3, small (3-15 mm) |
| Knife chips per cut | 1-2 | 2-3 | 2-4, tiny (1-3 x 3-10 mm) |
| Offcut-sheet handling | left where dropped, random angle | pushed aside | stacked and aligned |
| Rotation spread of scraps | 0-360 degrees | 0-360 degrees | 0-360 degrees, but offcuts stacked within ±10 degrees |
| Crumpled rejects per card | 1-4 | 0-1 | 0 |
| Glitter strays after use | many, plus specks on the card | some | few |
| Layer depth near the hands | 3-4 | 2 | 1 |

## 7. Video links (links only; nothing downloaded)

I could not play these, so the notes come from each item's title and description only.

| Link | Licence | Why it may help |
|---|---|---|
| [Caravansarai 30.6.07 paper-cutting demonstration (Internet Archive)](https://archive.org/details/CaravansaraiProjectSpaceCaravansarai30.6.07PapperCuttingDemonstration) | CC BY-SA 2.5, Caravansarai Project Space | A group paper-cutting workshop: likely shows snips building up on a shared table. |
| [Scherenschnitte with Marilyn Diener (Internet Archive)](https://archive.org/details/Scherenschnitte_with_Marilyn_Diener_2-15-17) | No licence stated (do not reuse footage) | 52-minute community-TV programme with a scissor-cutting artist: an expert's working table. |
| [Paper Snowflakes (Internet Archive)](https://archive.org/details/cogvmn-Paper_Snowflakes) | No licence stated (do not reuse footage) | Short how-to (about 5 minutes) on cutting folded snowflakes: folded snips. |
