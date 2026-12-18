# Paper on tables: lighting, white balance and shadows (reference notes)

This folder has 71 images, all listed in `manifest.json` with title, source page, image URL, license, author, `capture` and `realism_use`.

**What the images are:**
- Every image is a real photograph of ordinary paper lying on a table, desk or floor: sheets, stacks, letters, envelopes, greeting cards, notebooks, postcards and photo prints.
- There are no crafts, renders, mockups, AI images or digital art.
- 70 are straight photos (`capture: "photo"`). One is a two-panel photo diptych (`capture: "photo-composite"`): `night-lamp__tungsten-vs-led-lamps-diptych`.

**Realism use:**
- 64 images are `realism_use: "ground-truth"`.
- 7 are `"mood-only"` because they are colour-graded, high-key edited, vignetted, or staged with gelled light and edited.
- The one composite (`night-lamp__tungsten-vs-led-lamps-diptych`) is ground truth for its top (visible-light) panel only; the bottom panel is near-infrared.
- Calibrate paper realism only on the ground-truth set. This follows the project rule: real plain-paper photos only.
- The verifier pass (see the audit log) re-checked every file and corrected several descriptions; where this file and an older summary disagree, this file wins.

**Sources and licences:**
- 40 images come from Wikimedia Commons and 31 from Flickr.
- Licences: CC0 (8), public domain (6), Public Domain Mark (2), CC BY 2.0 (10), CC BY-SA 2.0/3.0/4.0 (25), CC BY-NC 2.0 (2), CC BY-NC-SA 2.0 (10), CC BY-NC-ND 2.0 (7) and CC BY-ND 2.0 (1).
- NC and ND images are for internal reference only: do not ship them or derive textures from them.

**Measurement conventions:**
- Scale convention, same as `08-paper-types`: an A6 card (148 x 105 mm) rendered 1500 px wide is about **0.1 mm per px**.
- "(meas.)" values were measured on the files in this folder by sampling a rectangle that covers only paper, table or shadow. The rectangles were checked with overlay sheets.
  - **Mean** is the sRGB hex of the camera JPEG (gamma-encoded and camera-processed; it is not radiometric).
  - **Luma** is 0.2126R + 0.7152G + 0.0722B on those values.
  - **R/B** is mean red divided by mean blue. 1.0 is neutral, above 1 is warm, below 1 is cool.
  - **Gradients** come from a 3x3 or 20x20 grid of luma means.
- "(est.)" values were judged by eye.
- Sizes in mm come from standard formats (A4 210x297, US letter 216x279, A6 105x148, DL 110x220, instant prints), so they are (est.).

### Audit log (quality pass)

**Searches**
- Commons: category members of Paper sheets, Open notebooks, Blank notebooks, Spiral notebooks, Moleskine notebooks, Paperwork, Christmas cards, Desk lamps and related categories. Commons keyword search was also used; it often returned `cirrussearch-too-busy-error` and was retried with backoff.
- Flickr: search pages with the CC/PD licence filter, sorted by relevance and by interestingness. About 43 queries, such as "letter on table", "polaroids on table", "desk lamp paper night", "sketchbook on desk", "envelope on table" and "flat lay stationery".
- WordPress Photo Directory (CC0): very few relevant results.

**Sources not used**
- Openverse: the anonymous quota was exhausted (HTTP 429, retry-after about 19 h). Registering needs an email, so it was not used.
- Unsplash: the API needs a key and the site sits behind a bot challenge. It was skipped; no bypass was attempted. Unsplash and Pixabay photos are included only through their Wikimedia Commons copies (CC0 at upload).
- Pexels: needs an API key and registration, so it was not used.

**Network etiquette**
- All requests were serial with 250 ms or more between them, used the fixed project User-Agent, and retried with backoff on 429 and 5xx.
- Downloads were resized: Commons `1920px` thumbs, or the original if the long side is 1920 px or less; Flickr `_b` (1024 px).

**Funnel**
- 2153 unique candidates were collected from 92 queries and category listings (36 Commons, 43 Flickr, 13 WordPress), then screened on contact sheets.
- 143 went to stage 2 (310 px review sheets).
- 79 were downloaded (45 Commons, 34 Flickr).
- **71 kept.**

**Verification**
- Every kept file passed the JPEG magic-bytes check, is more than 15 KB and less than 8 MB, and opened in System.Drawing.
- Every kept file was viewed twice: whole image at reduced size, and as a 100% crop of a paper area (review composites `rv_01` to `rv_26` in the staging folder).
- Each Flickr licence was re-read on the photo page and matched the search licence in all 34 cases.
- Commons EXIF was read through the API: camera, exposure, and the flash bit.

**Duplicates**
- Source pages and image URLs were compared with the 603 manifest entries of folders 01 to 13: 0 matches.
- A 9x8 dHash was compared with all 603 image files of folders 01 to 13. Nothing came within distance 3. The hits at distance 4 to 8 were all low-detail false positives with different subjects.
- Within this folder, no two images show the same scene except the two Wikimania postcard shots, which are kept on purpose: midday pile vs evening table.

**Removed after download (8)**
- `commons:106878932` "A notebook with paint brushes": no EXIF and an unnaturally smooth blank page. Possibly a mockup, so dropped as doubtful.
- `commons:110070943` and `commons:110070920` "Letter of Resignation": the script heading looks digitally composited onto the paper (perfect vector-like strokes, and the pen does not meet the text). Doubtful.
- `commons:102706914` "Becoming a Foster Carer": the form text and lines look composited onto a blank sheet. Doubtful.
- `commons:46373881`: a laptop and phone flat-lay where the paper is a minor element; redundant.
- `flickr:4285575039` "Copies & Enlargements": redundant with the other sunlit prints.
- `flickr:899932788`: a printer at night; the paper is not the subject.
- `flickr:480599977`: a second view of the same folded-letter pyramids. The side view was kept.

**Flash EXIF** (Flash tag: odd values mean the flash fired)
- **Fired:**
  - `flash__vihko-exercise-book-on-wood` (89)
  - `flash__vintage-christmas-cards-wood-floor` (89)
  - `flash__old-notebooks-tower-desk` (9)
  - `flash__ruled-paper-pen-resolutions` (9)
  - `flash__letter-writing-red-tablecloth` (15)
  - `stack__file-piles-on-carpet-flash` (25)
  - `mixed-light__desk-paperwork-flash-and-window` (25)
- **Not fired (16, 24 or 32):** all the other images with EXIF, including the daylight twin `notebook__atoma-disc-notebook-daylight`.

**Measurement corrections**
- Seven measurement rectangles first landed on the wrong area: sunbeam, curl shadow, plane shadow, pyramid facets, candle-lit border, standing card and oblique sheet.
- They were re-placed using 20x20 luma grids and overlay sheets. The values below are the corrected ones.

### Audit log (independent verifier pass, 2026-12-18)

**What was checked, for all 71 files**
- Validity: JPEG magic bytes, 60 KB to 2.5 MB (all > 15 KB, < 8 MB), all open in System.Drawing, dimensions recorded. Manifest parses, has 71 entries for 71 files, every required field is present, `capture`/`realism_use` values are legal, and every file name starts with its `subtopic`.
- Realness: every image viewed whole (2x2 contact sheets) and as a 100% centre crop (3x2 crop sheets); suspicious ones (in-box pile, envelope stack, scattered cards, Swaalfke flat-lays, crumpled ball) also zoomed at 100-300%. All show real optics: sensor noise or JPEG grain, real depth of field, physically consistent shadows. No renders, mockups, synthetic textures or AI images found.
- Provenance: every Commons `image_url` answered HTTP 200 with a byte size identical to the local file (40/40); every Flickr `_b` URL was re-downloaded in memory and compared: 28/31 SHA-256 identical, 3 differ only in metadata bytes and are pixel-identical (mean abs. difference 0.000).
- Licences: re-read on all 40 Commons pages (API extmetadata) and all 31 Flickr photo pages. All 71 match the manifest licence and author; all are on the allowed list (CC0, PD, PDM, CC BY, CC BY-SA, CC BY-NC/NC-SA/NC-ND/ND for internal reference).
- Camera claims: original-file EXIF read via the Commons API for all Commons files; camera, exposure, time and flash bits in the manifest match (7 flash-fired files confirmed).
- Duplicates: source pages, image URLs, Commons file names and Flickr photo ids compared with every manifest in folders 01-13 and also 17, 18, 20, 21: no matches. No near-duplicates within the folder (the two Wikimania postcard shots are different scenes; the two Swaalfke flat-lays are different arrangements).
- Measurements: about 90 patches re-measured (with overlay checks where placement mattered) on 25 files. Most values reproduce within a few luma steps or within normal patch-to-patch variation; the ones that did not are corrected below.

**Removed: none.** No file failed validity, realness, licence or duplicate checks, and none was off-topic enough to delete. Borderline topic fits were kept with corrected context in the description: the crumpled A4 ball (it is Martin Creed's artwork 'Work No. 88' photographed in Manchester Art Gallery, but the object is literally one crumpled sheet), the graph notebook (shot on a lap on a bus, not on a desk), the folded-letter pyramids (letters folded into shapes, plain writing paper) and the SX-70 stack (outdoor table).

**Renamed / relabelled (5 renames, 1 label change)**
- `night-lamp__ring-heart-shadow-book-gutter` -> `flash__ring-heart-shadow-cto-gelled-flash` (subtopic night-lamp -> flash): the photographer's notes say it is an off-camera flash with a CTO gel, desaturated afterwards, not a lamp.
- `postcard-photo-print__photo-cards-on-wood-table` -> `greeting-card__matte-cotton-inkjet-cards-on-wood` (subtopic -> greeting-card): they are greeting cards inkjet-printed on matte cotton art paper, not glossy photo prints.
- `postcard-photo-print__polaroids-hard-sun-window-shadow` -> `postcard-photo-print__sx70-stack-hard-sun-concrete`: the table is speckled concrete, probably outdoors, and there is no window-frame shadow.
- `flat-lay__christmas-cards-stamps-legal-pad-night` -> `flat-lay__christmas-card-desk-blotter-night`: the big pale sheet is a green blotter, not a legal pad.
- `notebook__spiral-graph-pad-vignette` -> `notebook__spiral-graph-pad-page-falloff`: the darkening is not a lens vignette (see below).
- `night-lamp__tungsten-vs-led-lamps-diptych`: `realism_use` mood-only -> ground-truth for the top (visible) panel; `capture` stays photo-composite.

**Descriptions corrected (facts that were wrong or over-interpreted)**
- Paper plane: shadow/lit is 0.38-0.43 (re-measured 60 vs 162), and the shadow is yellower (R/B up to 1.47 vs 1.16), not "slightly greener".
- Thin sheets with sunbeam: the band is only +9-11% and soft-edged, so it is diffused sun, not proof that thin paper suppresses direct sun; the old physical explanation was removed.
- Scattered white cards: light comes from the right/upper right of the stored frame and the dark contact lines are on the left/lower edges (the old text had the direction mirrored); file was finished in Photoshop.
- Standing greeting cards: the blue cast on the shaded white card (R/B 0.76-0.80) may be auto white balance against the yellow-green wall as much as skylight; no longer presented as a measured skylight colour. There are three cards, not two.
- Spiral graph pad: both left corners stay at luma 224-231, so the "33% lens vignette" was really two pages at different tilts plus directional falloff. There is now no clean lens-vignetting measurement in the folder.
- Glossy postcard: the teardrop specular is a candle flame reflection (photographer: "lighting a candle and writing"), not a window.
- SX-70 stack in sun: shadow/lit is 0.21 (42 vs 198), not 145 vs 193; the blurred foreground shadow is blue (R/B 0.76).
- Christmas card desk at night: the green-yellow sheet colour is the blotting paper itself; white envelopes and letters in the same frame are warm-neutral (R/B 1.11-1.17), so there is no green light cast.
- Folded-letter pyramids: the 3.8:1 figure compared pink and green paper; same-paper facets give 3.7:1 and 2.9:1.
- Tungsten vs LED: the two lamp pools are separated by an opaque screen, not overlapping; left 40 W tungsten 2548 K, right 4 W LED 3063 K (photographer's data).
- Smaller context fixes: Red Cross card-signing event (a card, not a letter), wedding table-number envelopes, NASA #NASAMoonSnap instant prints, Pixabay stock origin of the in-box pile, Photoshop/Lightroom finishing noted where EXIF shows it, capture evidence for the two Swaalfke flat-lays (backdrop falloff and thin shadows point to an overhead photo, not a scan).

---

## 1. Quantitative visual characteristics per subtopic

### Single sheets (6)

**How bright white paper looks**
- White paper on a table is never #FFFFFF in a normally exposed photo.
- Plain sheets measure luma 206 to 236 (meas.):
  - `single-sheet__blank-sheet-on-wood-laminate`: #DBCEAE
  - `single-sheet__marker-sheet-oblique-dark-table`: #E4DBC7
  - `letter-envelope__handwritten-letter-on-wicker`: #E9EDEE

**Gradient across one sheet**
- Small when the light is broad: 6% across an A4 sheet in room light (211 to 198, meas., `blank-sheet-on-wood-laminate`).
- Large with one window: about 25% top to bottom (177-185 to 133-137, meas., `old-thin-sheets-sunbeam-pen`).

**Hard single light (`single-sheet__paper-plane-hard-shadow`)**
- The background falls 35 to 39% across the frame (229-239 to 145-149, meas.).
- Cast shadow core: luma 60 to 69 vs about 160 right next to it, so shadow/lit = **0.38 to 0.43** (meas., verifier re-measured 60 vs 162).
- The shadow core loses blue (R/B up to 1.47 vs 1.16 on the lit card): its only fill is bounce from the cream card, so a shadow takes the colour of the surface around it.
- The shadow edge is sharp at the contact point and the penumbra widens with distance (est. 1 mm at contact, 8 to 10 mm at 150 mm).

**Sunbeam shadow (`single-sheet__curled-sheet-cast-shadow-macro`)**
- The curled sheet edge's shadow is 94 vs 144 lit, so shadow/lit = **0.65** (meas.). Room and sky bounce fill about two-thirds.
- The shadow is slightly warmer than the lit paper: R/B 1.11 vs 1.05.
- Grazing light shows about 1 mm of cockling relief.

**Crumpled ball (`single-sheet__crumpled-a4-ball-on-wood`)**
- Context: Martin Creed's artwork "Work No. 88" on display in Manchester Art Gallery, i.e. one ordinary crumpled A4 sheet under gallery light on a wooden surface.
- Lit top 231, underside 146 (meas.).
- The underside turns orange from the wood: R/B 1.38 vs 1.06.
- Dense contact shadow about 5 mm (est.).

**Thin sheets with a soft band of sun (`single-sheet__old-thin-sheets-sunbeam-pen`)**
- The warm band is only **+9 to 11%** brighter than the paper beside it (188 vs 173, and 133 vs 120 lower down, meas.) and has soft edges.
- Read this as sun already diffused (curtain or frosted glass) on top of strong room fill. Direct sun on paper is far brighter than its surroundings (see `postcard-photo-print__sx70-stack-hard-sun-concrete`: shadow/lit 0.21).
- The sheet underneath shows through the thin paper.

### Stacks (4)

- **Thin cards in one-sided window light (`stack__scattered-white-cards-top-down`):**
  - Light comes from the right/upper right of the stored frame.
  - Each card's shadow-side (left and lower) edge drops a dark contact line 1 to 3 mm wide (10 to 30 px at 0.1 mm/px) onto the card below.
  - The edges facing the light have no dark line, only a faint bright rim of 1 to 2 px.
  - The card face is #CACCC8, luma 204, R/B 1.01 (meas.). The file was toned in Photoshop, so trust the geometry more than the colour.
- **Stack edges (`stack__survey-card-stack-edge`, `stack__window-envelope-stack-dark-table`):**
  - The edge reads as fine alternating light and dark lines about 0.2 to 0.3 mm apart (est.).
  - The edge is darker and warmer than the face: #9D8B7F, R/B 1.24 (meas.), against a face of about 215.
- **Big piles (`stack__file-piles-on-carpet-flash`):**
  - Paper whites range from blue-white to buff in one pile (pile mean #79736A, meas.).
  - The flash lights the front piles and falls off toward the back wall (wall #A9A4A1, luma 165).

### Office paper (3)

- **Typed sheets (`office__typed-sheets-notebook-dark-desk`):**
  - Letter-size sheets on a dark desk curl up 5 to 15 mm at the corners (est.).
  - The sheet is #DED8D0, luma 217, R/B 1.07 (meas.).
  - The shadow under a lifted corner is soft and 5 to 10 mm wide.
- **Fluorescent office, phone shot (`office__form-on-clipboard-fluorescent`):**
  - Whites are underexposed to about luma 165 (meas.).
  - Neutral to slightly warm: R/B 1.09.
- **Pile in an in-box (`office__inbox-paper-pile`):**
  - Copy paper about luma 190 (meas.) under flat ceiling light.
  - The partition behind is R/B 1.10.

### Letters and envelopes (5)

- **Letter in cool daylight (`letter-envelope__handwritten-letter-on-wicker`):**
  - #E9EDEE, luma 236, R/B 0.98, with a patch SD of only 4.4 (meas.). This is what "evenly lit white letter" looks like.
- **Soft shadow from a large occluder (`letter-envelope__handwritten-letter-phone-shadow`):**
  - The photographer's shadow is 160 vs 190 lit, so shadow/lit = **0.85** (meas.).
  - The edge is very soft: penumbra 30 to 50 mm (est.).
  - The shadow is warmer (R/B 1.30 vs 1.16), because it is filled by warm room bounce.
- **Manila envelopes outdoors (`letter-envelope__manila-envelopes-stamps-outdoor-cloth`):**
  - Envelope #BE8D3F, R/B 3.02. White cloth #CBD0D2, R/B 0.97 (meas.).
  - Envelopes lying flat show contact shadows 2 to 3 mm wide (est.).
- **Envelope on a glossy table (`letter-envelope__envelope-dark-table-low-angle`, mood-only grade):**
  - Shows a crisp 1 to 2 mm dark line under the envelope edge, plus a faint reflection in the table.

### Greeting cards (7)

- **Cream cotton letterpress card (`greeting-card__letterpress-tent-card-envelope-dark-table`):**
  - #DBD8C0, luma 215, R/B 1.14. The envelope is #BDBFB1 (meas.).
  - The standing tent card throws a soft-edged shadow, and the fold line is visible.
- **Standing white card in shade (`greeting-card__standing-cards-white-table`):**
  - The shaded white margin facing the camera reads **lilac-blue**: #828DAA to #8A93AC, R/B 0.76 to 0.80 (meas.); the table in front is blue too (R/B 0.80), while the wall is yellow-green (R/B 1.60).
  - The cause is ambiguous: cool window fill on the shaded face and/or auto white balance pulling blue against the dominant yellow wall. Use it as "a processed photo can push shaded white paper strongly cool", not as a measured skylight colour.
- **Matte cotton-rag cards (`greeting-card__matte-cotton-inkjet-cards-on-wood`):**
  - Greeting cards inkjet-printed on soft white cotton art paper: no specular lobe at all, soft thick edges, gentle bow, soft overlap shadows. The printed pictures are digital imagery; only the paper is ground truth.
- **Kraft card (`greeting-card__kraft-christmas-cd-sleeve-linen`):**
  - #A08D72, luma 143, R/B 1.40 (meas.).
  - Fibre flecks are visible at 100%. Screen ink sits matte on the fibres.
- **Raised die-cut letters (`greeting-card__die-cut-card-yellow-envelope`):**
  - The letters cast 0.5 to 1 mm micro-shadows. The card shadow on the envelope is 3 to 5 mm (est.).
  - The table is cool: R/B 0.88.
- **Vintage cards in daylight (`greeting-card__vintage-christmas-cards-pile-daylight`):**
  - Card faces are about luma 210, cool-neutral (meas.).
  - Cream and bright white stocks sit side by side. Embossing and foil are visible.

### Notebooks (14)

**Exposure**
- Auto exposure turns a frame full of paper grey. With Coolpix matrix metering the page is luma 148 (#99938C, meas., `notebook__journalist-notes-top-down-wood`).
- The same kind of page in a frame with dark surroundings sits at 200 to 235.

**Page gradients from one window (meas.)**
- `notebook__yellow-legal-pad-pencil`: −37% diagonally (200 to 127).
- `notebook__blank-planner-pen-top-down`: −39% top to bottom (192 to 117).
- `notebook__atoma-disc-notebook-daylight`: the two pages of one open notebook differ by 16% (207 vs 174) because of a slight tilt.

**Curved pages (`notebook__graph-notebook-page-curvature`)**
- Shot on a lap on a bus, not on a desk, but the page physics is the same.
- Shading runs 122 to 167 across the curl (meas.).
- The 5 mm grid foreshortens toward the gutter. The gutter is the darkest line.

**Page-to-page steps and vignetting**
- `notebook__spiral-graph-pad-page-falloff`: the page on one side of the spiral is luma 212 to 231, the page on the other side 148 to 169, falling to about 93 to 150 in the lower-right corner (meas.). Both left corners stay bright (224 to 231), so this is two pages at different tilts plus directional falloff, **not** a lens vignette.
- There is no clean lens-vignetting measurement in this folder. The modern DSLR and phone shots show less than 10% corner darkening (est.); the flash shots' falloff is light falloff, not lens vignetting.

**Aged paper vs white balance**
- `notebook__1973-notebook-exam-pages-white-tile`: 1973 paper on white tile is R/B 1.05 vs the tile at 0.96. It is about 5% darker and warmer than the tile beside it.
- `notebook__1970s-spiral-notebooks-wood-floor-evening`: yellowed pages are R/B 1.31 even after auto white balance (meas.).

**Reflections on glass (`notebook__spiral-jotter-pens-glass-table`)**
- The window reflects in a dark glass table and as long speculars on the pen barrels.

**Early phone camera (`notebook__squared-paper-notes-2011-phone-camera`)**
- Magenta cast: R/B 1.09 with R > G.
- Noise-reduction smear and soft corners.

### Postcards and photo prints (9)

- **Gloss vs matte on one card (`postcard-photo-print__glossy-postcard-specular-pen`):**
  - The specular on the glossy photo side is the reflection of a **candle flame** (photographer's caption), a warm-white teardrop with an orange fringe that clips to 255.
  - The matte back of the same card is #B5BAC0 to #C2C1B9, luma 185 to 193 (meas.).
  - The specular is a small elongated teardrop, about 10 x 30 mm (est.); a window would give a larger rectangle (see the instant prints below).
- **Instant prints on a white table (`postcard-photo-print__glossy-instax-prints-white-table`):**
  - Table #CDD2D6, R/B 0.96 (meas.).
  - Each glossy print face carries its own window reflection at a slightly different position, because the prints are not perfectly flat.
- **Hard sun (`postcard-photo-print__sx70-stack-hard-sun-concrete`):**
  - SX-70 prints on a speckled concrete table, probably outdoors. Sunlit table #CDC6B5, luma 198, R/B 1.13 (meas.).
  - The stack's cast shadow is luma 42, so shadow/lit = **0.21**; a blurred shadow from an unseen object is luma 38 and **blue** (R/B 0.76) because only skylight fills it (meas.).
  - Penumbra only a few mm near the contact edge.
- **Peel-apart print border (`postcard-photo-print__bw-peel-apart-print-on-stone`):**
  - #B4B6CA, R/B 0.89, SD 1.4 (meas.). The flattest, coolest white in the folder (daylight shade).
- **Postcard stock (`postcard-photo-print__postcard-pile-daylight`):**
  - About 0.3 mm thick, with white cores showing at the edges (est.).
  - Overlaps cast 1 to 4 mm contact shadows.

### Flat-lays, top-down (7)

**Ground truth**
- `flat-lay__kraft-envelopes-stationery-knit`: kraft about luma 120, R/B 1.47 (meas.). Soft window light from the top left, with 2 to 3 mm flap shadows.
- `flat-lay__aged-paper-ephemera-collage`: a palette of real aged-paper colours under even light (mean #A89D91, R/B 1.16, meas.).
- `postcard-photo-print__vintage-lily-postcards-flat-grey`: almost shadowless top-down light on grey paper (#ACACAD, R/B 0.99), with about 6% left-to-right falloff (meas.).
- `flat-lay__christmas-card-desk-blotter-night`: evening desk light; white envelopes and letters are warm-neutral (R/B 1.11 to 1.17, meas.). The big pale-green sheet is blotting paper (#DEE5AF), so its colour is the paper, not a green light cast.

**Mood-only high-key edits**
- `flat-lay__white-desk-notebook-high-key`: the paper (224) almost merges with the white desk (220).
- `flat-lay__stationery-spiral-notebook-sticky-notes` is similar.
- Use these for composition only; real unedited paper is 10 to 25% darker than these edits.

### Night and lamp light (8)

**Single warm lamp (`night-lamp__yellow-pad-under-desk-lamp`)**
- The desk falls from luma 82 near the lamp to 39 at the far edge (meas.).
- The room is black. The lamp base reflects as a hot spot in the varnish.

**Falloff on one sheet (`night-lamp__sheet-pen-figure-warm-lamp`)**
- Luma 229 to 180 across about 150 mm, i.e. −21% (meas.).
- **The darker end is warmer: R/B 1.19 to 1.42.** Under tungsten, less direct light leaves more warm bounce.

**White balance under tungsten**
- Uncorrected: `night-lamp__sketchbook-uncorrected-tungsten` renders white paper tan, #98754F, R/B 1.92 (meas.).
- Corrected:
  - `night-lamp__fountain-pen-spiral-notebook-evening`: the paper is neutral (R/B 1.03), but the wood table stays R/B 6.9.
  - `night-lamp__tungsten-vs-led-lamps-diptych` (top panel): papers under a 2548 K tungsten lamp and a 3063 K LED, separated by an opaque screen, both come out near neutral (R/B 1.00 to 1.05) while the desk is R/B 4.7 to 5.1 (meas.).
  - So white-balancing to the paper leaves surroundings very saturated.
- Extreme: `night-lamp__instant-prints-candle-orange` has a lit border of #FEC001, with the blue channel at 0 (mood-only).

**Desk lamp in a dark office (`night-lamp__office-desk-lamp-at-night`)**
- Lit desk #D1B788, R/B 1.53. The wall 1 m behind is luma 47 (meas.).
- Settings: ISO 800, 1/15 s.

**Facet contrast (`night-lamp__folded-letter-pyramids-desk-lamp`)**
- Folded paper facets of the SAME paper under one lamp: 143 lit vs 39 turned away (**3.7:1**) on one pyramid, 218 vs 76 (**2.9:1**) on another (meas., verifier; the older 219 vs 58 figure compared pink and green paper).

### Flash (6, plus 2 elsewhere)

**Gelled off-camera flash (`flash__ring-heart-shadow-cto-gelled-flash`, mood-only)**
- A CTO-gelled flash 2 m away imitates low sunset light: crisp shadow edges from a small distant source, a shadow that bends over the curved page, and a darker gutter. Desaturated in post, so colour is not ground truth.

**Whites**
- On-camera flash takes paper to near clipping: 237 to 244 (meas.) in `flash__ruled-paper-pen-resolutions` (#F2F4F5) and `flash__letter-writing-red-tablecloth`.
- Colour is neutral (R/B 0.99 to 1.02).

**Falloff**
- Hot spot at the centre or nearest point. In `flash__vihko-exercise-book-on-wood` the page falls 216 to 170 across its width and the table falls 140 to 99 front to back (meas.).
- Daylight twin: `notebook__atoma-disc-notebook-daylight`.

**Aged paper under flash**
- It stays yellow: R/B 1.30 to 1.38 in `flash__old-notebooks-tower-desk`. Flash is about 5500 K, so the yellow is the paper, not the light.

**Shadows and bounce**
- Hard, thin shadows of 1 to 2 px offset just behind paper edges (est.).
- Coloured bounce: the red tablecloth tints the sheet edges pink (R/B 1.47 at the boundary, meas.).

### Mixed light (2)

- **Dawn plus lamp (`mixed-light__hotel-desk-lamp-dawn-window`):**
  - Lamp-lit sheet #EBB98A, R/B 1.70. Blue window #3682B4, R/B 0.30 (meas.).
  - That is a warm/cool ratio of about 5.7x in one frame.
  - The wall shifts from warm near the lamp to cool near the window.
  - Phone HDR and noise reduction are visible.
- **Flash plus window daylight (`mixed-light__desk-paperwork-flash-and-window`):**
  - The forms on the desk are flash-lit to 235 to 242. The room behind is lit by the window only.

---

## 2. Cross-cutting rules (what a photographed sheet looks like)

**1. Exposure: white is a mid-to-high grey.**
- Correctly exposed ground-truth paper sits at luma **about 180 to 236**, median about 210 (meas., 20 patches).
- Only flash shots (237 to 244) and glossy speculars (255) reach the top.
- Paper filling the frame under auto exposure drops to about 140 to 150.

**2. White balance (R/B of paper, meas.)**
- Daylight or window, corrected: 0.89 to 1.02. Shaded faces in processed photos can drop to 0.76 to 0.80 (skylight and/or auto-WB compensation; `standing-cards-white-table`).
- Indoor auto WB under warm light: 1.07 to 1.26.
- Tungsten, uncorrected or partly corrected: 1.4 to 2.0.
- Candle: blue channel near 0.
- Aged paper adds about +0.05 to +0.3 to R/B under any light.

**3. Illumination gradient across one sheet**
- 5 to 10% for broad or diffuse light.
- 25 to 40% across A4 for one window.
- About 20% per 150 mm for a desk lamp at about 40 cm (est.).
- Flash: centre-weighted, about −20% across one page.

**4. Cast shadow / lit ratio**
- About 0.2: direct sun, probably outdoors (`sx70-stack-hard-sun-concrete`, 42 vs 198).
- 0.38 to 0.5: hard lamp light in a dark room (`paper-plane-hard-shadow`).
- About 0.6 to 0.65: low sun through office windows in a lit room (`curled-sheet-cast-shadow-macro`).
- About 0.85: big soft occluder.

**5. Shadow colour comes from the fill**
- Warm room bounce gives **warmer** shadows (+0.06 to +0.23 R/B).
- Skylight-only fill gives **blue** shadows (R/B 0.76 next to a sunlit R/B 1.13).
- A shadow filled only by bounce from a cream card goes olive/yellow (R/B up to 1.47 vs 1.16 lit).
- Strongly coloured cloths tint nearby paper (red cloth to pink).

**6. Contact shadows**
- Flat sheet: a 1 px (0.1 mm) dark rim.
- Card on card: 1 to 3 mm.
- Curled corner or lifted sheet: 3 to 15 mm, soft.
- Crumpled or standing paper: 5 mm dense core.

**7. Vignetting**
- 0 to 10% for modern cameras and phones (est.).
- No clean measurement of a strong lens vignette exists in this folder (the old 33% spiral-pad figure was page tilt and light falloff). Treat strong vignettes as an edit or a capture-mode choice (mood-only files, folder 21).

**8. Glossy paper**
- Narrow specular lobe that mirrors the light source's shape and clips to 255: a window rectangle on the instant prints, a candle-flame teardrop on the glossy postcard.
- Matte paper (cotton-rag cards, card backs) shows no visible lobe; at most a broad sheen at grazing angles.

**9. Evening vs daylight**
- At night the background goes black within about 1 m of the lamp.
- Surroundings saturate when WB is set on the paper.
- ISO 800 to 3200 and 1/15 to 1/80 s bring visible noise.

---

## 3. Hints for the Render environment tab (lights, table, capture modes)

**Preset "Window daylight"**
- Key: area light 5500 to 6500 K from one side, at 30 to 60 degrees elevation.
- Sky fill: 7000 to 9000 K at 25 to 40% of the key.
- Target: 25 to 40% gradient across an A4 sheet and 5 to 15% across an A6 card.
- Shadow/lit 0.6 to 0.7. Shadows slightly blue.

**Preset "Direct sun"**
- Small, hard 5500 K source; sky fill 8000 to 10000 K at about 20% of the key.
- Target: shadow/lit about 0.2, shadows clearly blue (R/B about 0.75 next to sunlit paper at about 1.1), penumbra a few mm near contact (`sx70-stack-hard-sun-concrete`).

**Preset "Overcast / soft"**
- Large dome at 6500 K. Gradient under 10%.
- Shadow/lit about 0.85, with soft contact shadows only.

**Preset "Evening lamp" (Christmas warm)**
- One 2700 K point or spot light 30 to 50 cm above the desk. Inverse-square falloff so the far edge of an A4 sheet is about 20% darker.
- Ambient 2 to 5% at 2700 K. The background should read near black, luma under 50.
- Camera WB around 3200 to 3500 K, so residual paper R/B is 1.15 to 1.5 and wood tables saturate to R/B 5 to 7.

**Preset "Uncorrected tungsten snapshot"**
- Camera WB fixed at daylight under a 2700 K lamp, so white paper comes out at R/B about 1.9 (`sketchbook-uncorrected-tungsten`).

**Preset "Candle"**
- 1800 to 1900 K. Use as a mood target only (`instant-prints-candle-orange`).
- A candle near glossy cards should show a small warm teardrop specular that clips to white, as in `postcard-photo-print__glossy-postcard-specular-pen`; matte paper next to it shows none.

**Preset "On-camera flash"**
- 5500 K point light at the camera.
- Centre +15 to 25%, paper whites at about 240.
- Hard 1 to 2 px shadow offset away from the lens.
- Optional dim ambient at 3000 K behind the subject for the mixed flash-plus-tungsten look.

**Preset "Dawn + lamp" (mixed)**
- 2700 K lamp plus a 10000 to 12000 K window. The lit paper reaches R/B about 1.7 while the window reads R/B about 0.3.

**Table material**
- Wood in daylight R/B 1.8 to 3.5; under tungsten 5 to 7.
- White tables luma 205 to 210.
- Dark wood luma 40 to 60, with a varnish specular that shows lamp hot spots.
- Bounce from the table should tint the undersides of curled or crumpled paper (crumpled ball underside R/B 1.38 on orange wood).

**Capture modes**
- "Compact AE": matrix metering, so paper is underexposed to about luma 150; mild vignette.
- "Old phone (2011)": magenta cast, noise-reduction smear, soft corners (`squared-paper-notes-2011-phone-camera`).
- "Modern phone at night": HDR-flattened highlights, noise reduction, optional timestamp burn-in (`hotel-desk-lamp-dawn-window`).
- "Shallow DOF DSLR": f/1.4 to f/2.8 blur on paper texture (`pencil-shavings-ruled-notebook`, `survey-card-stack-edge`).

**Validation targets**
- Under any non-flash preset, the rendered white card should land at luma 180 to 236.
- The cast-shadow ratio and the per-sheet gradient should fall in the ranges in section 2.

---

## 4. Image index

### Single sheets
| File | What it shows |
|---|---|
| single-sheet__blank-sheet-on-wood-laminate__commons.jpg | Blank A4 on laminate, warm indoor (#DBCEAE), 6% gradient |
| single-sheet__marker-sheet-oblique-dark-table__commons.jpg | Oblique sheet on dark table, table glare, foreshortening |
| single-sheet__crumpled-a4-ball-on-wood__commons.jpg | Crumpled A4 (Creed's 'Work No. 88' in a gallery): lit vs orange-bounced underside, crease highlights |
| single-sheet__paper-plane-hard-shadow__commons.jpg | Hard light: 35-39% falloff, shadow/lit 0.38-0.43, yellowish shadow, penumbra grows with distance |
| single-sheet__old-thin-sheets-sunbeam-pen__commons.jpg | Thin translucent sheets, soft diffused sun band only +9-11%, show-through |
| single-sheet__curled-sheet-cast-shadow-macro__flickr.jpg | Curled-edge shadow in sun, shadow/lit 0.65, cockling relief |

### Stacks
| File | What it shows |
|---|---|
| stack__scattered-white-cards-top-down__commons.jpg | 1-3 mm contact shadows on the shadow-side edges of thin cards, light from the right |
| stack__survey-card-stack-edge__flickr.jpg | Stack edge lines, darker and warmer edge, shallow DOF |
| stack__window-envelope-stack-dark-table__commons.jpg | Envelope stack edge layers, glassine window |
| stack__file-piles-on-carpet-flash__commons.jpg | Paper piles, mixed whites, compact flash falloff |

### Office
| File | What it shows |
|---|---|
| office__inbox-paper-pile__commons.jpg | Ragged office pile, flat ceiling light |
| office__typed-sheets-notebook-dark-desk__commons.jpg | Curled typed sheets with soft lift shadows, tablet camera |
| office__form-on-clipboard-fluorescent__commons.jpg | Phone document shot under fluorescent light, underexposed whites |

### Letters and envelopes
| File | What it shows |
|---|---|
| letter-envelope__handwritten-letter-on-wicker__flickr.jpg | Evenly lit cool-white letter (luma 236, SD 4.4) |
| letter-envelope__handwritten-letter-phone-shadow__commons.jpg | Soft large-occluder shadow, ratio 0.85, warmer shadow |
| letter-envelope__manila-envelopes-stamps-outdoor-cloth__flickr.jpg | Manila envelopes on white cloth, cool open shade |
| letter-envelope__handwritten-letter-quill-window-desk__flickr.jpg | Letter on dark desk by a window, raking light, desk reflections |
| letter-envelope__envelope-dark-table-low-angle__flickr.jpg | (mood) Envelope edge line and reflection on glossy table |

### Greeting cards
| File | What it shows |
|---|---|
| greeting-card__letterpress-tent-card-envelope-dark-table__flickr.jpg | Cream cotton A6 tent card and envelope, soft key light, dark table |
| greeting-card__standing-cards-white-table__flickr.jpg | Standing cards; shaded white face reads lilac-blue (R/B 0.76-0.80) beside a yellow wall |
| greeting-card__matte-cotton-inkjet-cards-on-wood__flickr.jpg | Matte cotton-rag inkjet cards on wood: no specular, soft thick edges |
| greeting-card__die-cut-card-yellow-envelope__flickr.jpg | Raised die-cut letters with micro-shadows, card-on-envelope shadow |
| greeting-card__kraft-christmas-cd-sleeve-linen__flickr.jpg | Kraft Christmas sleeve on linen, fibre flecks, matte ink |
| greeting-card__vintage-card-sample-book-red-cloth__flickr.jpg | Old Christmas-card sample book on red cloth, toned page edges |
| greeting-card__vintage-christmas-cards-pile-daylight__commons.jpg | Pile of vintage Christmas cards, cream vs white stocks, embossing |

### Notebooks
| File | What it shows |
|---|---|
| notebook__journalist-notes-top-down-wood__commons.jpg | Compact AE renders page grey (148), show-through |
| notebook__1970s-spiral-notebooks-wood-floor-evening__commons.jpg | Yellowed 1970s pages (R/B 1.31) on wood floor at night |
| notebook__laptop-and-notebook-wood-table__commons.jpg | Laptop shadow on page, window light |
| notebook__graph-notebook-page-curvature__commons.jpg | Strong page curl shading, grid foreshortening (on a lap on a bus) |
| notebook__1973-notebook-exam-pages-white-tile__commons.jpg | Aged paper vs white tile in diffuse daylight |
| notebook__blank-open-notebook-dog-ear__commons.jpg | (mood) Dog-ear curl and shadow; added vignette |
| notebook__atoma-disc-notebook-daylight__commons.jpg | Daylight, no flash; 16% page-to-page difference |
| notebook__spiral-graph-pad-page-falloff__commons.jpg | Page-to-page brightness step across a spiral (not a lens vignette), spiral speculars |
| notebook__yellow-legal-pad-pencil__commons.jpg | −37% diagonal window gradient, soft pencil shadow |
| notebook__pencil-shavings-ruled-notebook__commons.jpg | f/1.4 shallow DOF, shavings' tiny shadows |
| notebook__spiral-jotter-pens-glass-table__commons.jpg | Window reflections in glass table and pens |
| notebook__graph-pad-red-table-top-down__commons.jpg | Top-down graph pad and loose sheets on red table |
| notebook__squared-paper-notes-2011-phone-camera__commons.jpg | Early phone capture: magenta cast, smear |
| notebook__blank-planner-pen-top-down__flickr.jpg | −39% top-to-bottom window gradient, domed pages |

### Flash
| File | What it shows |
|---|---|
| flash__vihko-exercise-book-on-wood__commons.jpg | Flash hot spot and falloff on page and table (daylight twin: atoma) |
| flash__old-notebooks-tower-desk__commons.jpg | Aged paper stays yellow under flash |
| flash__vintage-christmas-cards-wood-floor__commons.jpg | Consumer flash on Christmas cards on floor, glitter speculars |
| flash__letter-writing-red-tablecloth__commons.jpg | Near-clipped sheet, pink bounce from red cloth |
| flash__ruled-paper-pen-resolutions__commons.jpg | Loose-leaf ruled paper at 244 luma, punched-hole depth |
| flash__ring-heart-shadow-cto-gelled-flash__flickr.jpg | (mood) CTO-gelled off-camera flash: hard shadow bending over a curved page |

### Postcards and photo prints
| File | What it shows |
|---|---|
| postcard-photo-print__postcard-pile-daylight__commons.jpg | Postcard thickness, satin vs gloss finishes, overlaps |
| postcard-photo-print__postcards-sorted-on-table-evening__commons.jpg | Rows of postcards on a table in the evening, sleeves with sheen |
| postcard-photo-print__bw-peel-apart-print-on-stone__commons.jpg | Coolest flat white border (R/B 0.89), lifted corners |
| postcard-photo-print__instant-print-stack-dark-wood__flickr.jpg | Instant-print stack, glossy faces, borders |
| postcard-photo-print__sx70-stack-hard-sun-concrete__flickr.jpg | Direct sun: shadow/lit 0.21, blue skylight-filled shadow, crisp penumbra |
| postcard-photo-print__instant-prints-fanned-on-pine__flickr.jpg | Fanned prints, slight bow, small contact shadows |
| postcard-photo-print__glossy-instax-prints-white-table__flickr.jpg | Window speculars on glossy instant prints |
| postcard-photo-print__glossy-postcard-specular-pen__flickr.jpg | Gloss (clipped candle-flame specular) vs matte on one card |
| postcard-photo-print__vintage-lily-postcards-flat-grey__flickr.jpg | Vintage card whites side by side, shadowless flat-lay |

### Flat-lays
| File | What it shows |
|---|---|
| flat-lay__kraft-envelopes-stationery-knit__commons.jpg | Kraft and patterned papers on rustic wood, window from top left |
| flat-lay__white-desk-notebook-high-key__commons.jpg | (mood) High-key edit, paper merges with desk |
| flat-lay__breakfast-book-glasses-headphones__flickr.jpg | (mood) Cross-processed desk flat-lay, glasses shadow on page |
| flat-lay__stationery-spiral-notebook-sticky-notes__flickr.jpg | (mood) High-key stationery flat-lay |
| flat-lay__christmas-card-desk-blotter-night__flickr.jpg | Card-writing table in the evening, warm artificial light, green blotter, noise |
| flat-lay__art-desk-overcast-window__flickr.jpg | Artist desk in overcast window light |
| flat-lay__aged-paper-ephemera-collage__flickr.jpg | Palette of real aged-paper colours |

### Night and lamp light
| File | What it shows |
|---|---|
| night-lamp__yellow-pad-under-desk-lamp__flickr.jpg | Single tungsten lamp at night, desk falloff 82 to 39, varnish hot spot |
| night-lamp__folded-letter-pyramids-desk-lamp__flickr.jpg | Same-paper facet shading 2.9-3.7:1 under one lamp |
| night-lamp__sheet-pen-figure-warm-lamp__flickr.jpg | −21% over 150 mm; darker paper is warmer |
| night-lamp__fountain-pen-spiral-notebook-evening__commons.jpg | WB set on the paper, table stays R/B 6.9 |
| night-lamp__office-desk-lamp-at-night__commons.jpg | Pool of lamp light in a dark office, cool laptop second source |
| night-lamp__sketchbook-uncorrected-tungsten__flickr.jpg | Uncorrected tungsten: white page reads tan (R/B 1.92) |
| night-lamp__instant-prints-candle-orange__flickr.jpg | (mood) Candle-orange extreme, blue channel gone |
| night-lamp__tungsten-vs-led-lamps-diptych__flickr.jpg | (composite; top panel is ground truth) Tungsten vs LED lamp pools split by a screen; bottom panel is NIR |

### Mixed light
| File | What it shows |
|---|---|
| mixed-light__hotel-desk-lamp-dawn-window__commons.jpg | Warm lamp + blue dawn window, phone night processing |
| mixed-light__desk-paperwork-flash-and-window__commons.jpg | Flash-lit forms with window-lit room behind |

---

## 5. Gaps and candidates not kept

**Gaps**
- **True window + lamp with two shadow directions on one sheet**: not found as a clean real photo. The closest are `mixed-light__hotel-desk-lamp-dawn-window` and the composite diptych. Coloured double shadows (a blue one and an orange one) are still missing.
- **Christmas-tree or fairy lights on paper, and real candlelight**: only one mood-only candle-lit image, plus one candle-flame reflection on a glossy postcard (`glossy-postcard-specular-pen`). Folder 20 (Christmas light interiors) may cover the room side.
- **Lens vignetting**: no clean measured example (the spiral-pad file turned out to be page tilt and light falloff).
- **Glossy magazine page on a table, and foil cards under lamp light**: none. The gloss refs here are photo paper only.
- **Film-grain and scanner captures of paper on a table**: none. All images here are digital; capture-mode looks are expected from folder 21.
- **Colour reference**: no grey card or colour checker in any frame, so all colour numbers are camera-processed sRGB.
- **Resolution**: Flickr images are 1024 px (`_b`), so fibre-level detail is limited. Use `08-paper-types` for fibres.
- **Blocked sources**: Unsplash (bot challenge), Pexels (API key) and Openverse (quota) were not reachable without registration or bypass. That limited modern high-res flat-lays.

**Not kept** (see the audit log for reasons)
- commons:106878932
- commons:110070943
- commons:110070920
- commons:102706914
- commons:46373881
- flickr:4285575039
- flickr:899932788
- flickr:480599977

---

## 6. Open questions for the user
- Should the "Evening lamp" Christmas preset aim at the corrected look (paper neutral, room orange) or the snapshot look (paper tan, R/B about 1.9)? The real photos show both.
- Is it acceptable to keep NC/ND-licensed images as internal look references (20 files here)?
