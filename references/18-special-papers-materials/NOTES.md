# Special and coloured papers as materials: reference notes

This folder has 72 images (80 before the independent verification pass; see the audit log), all listed in `manifest.json` with title, source page, image URL, license, author, capture type and realism use.

- **Sources:** all files come from Wikimedia Commons. That includes Flickr uploads, two Unsplash CC0 photos re-hosted on Commons, a Cooper Hewitt public-domain object photo and a Rijksmuseum CC0 object photo.
- **Licences:**
  - CC BY-SA 4.0: 23
  - CC BY 2.0: 17
  - Public domain: 10
  - CC BY-SA 3.0: 6
  - CC0: 5
  - CC BY-SA 2.0: 5
  - CC BY 3.0: 3
  - CC BY 4.0: 3
  - No ND licences were used.
- **Real vs rendered:** every file is a real photograph (71) or a flatbed scan (1). There are no renders, product mockups, AI images or synthetic "texture" products. A digitally sepia-toned foil photo was removed in verification (see the audit log for that and for the earlier rejections).
  - `realism_use` is `ground-truth` for 59 files: close or clear views of the material whose tone and sheen can be used to calibrate a shader.
  - It is `mood-only` for 13 files: shop displays, cluttered or filtered scenes and Christmas-evening interiors that show palette and lighting, not material physics.
- **Topic:** the images show papers *as materials* (stacks, sheets, rolls, wraps, tags), not finished paper-cut art. Folder `08-paper-types` already covers plain papers, construction paper, cardstock and corrugated flute macros. This folder adds the special finishes.

Scale convention (same as 08): a finished A6 card (148 x 105 mm) rendered at 1500 px wide is about **0.1 mm per px**.

How values were obtained:
- "(est.)" means judged by eye from a known object size.
- "(meas.)" means measured on the file in this folder with System.Drawing:
  - Mean colour is averaged over a fractional box.
  - Luma is Rec.709 (0.2126 R + 0.7152 G + 0.0722 B) on 0-255 sRGB values. p5/p50/p95/p99 are percentiles over the box.
  - "Clipped" is the share of pixels with luma >= 245.
- Colours depend on the photographer's white balance and exposure. Treat hex values as starting points. Treat the *ratios and distributions* (clipped share, p95 vs p50, luma SD) as the more transferable numbers.

### Audit log (quality pass)
- **Checks on every file:**
  - Valid JPEG magic bytes, 15 KB to 8 MB, decodes in System.Drawing.
  - Viewed at reduced size and as a 1:1 centre crop to confirm real sensor noise, fibres and optics (depth of field, bokeh, chromatic fringes).
  - Downloads are Commons thumbnails 960-1920 px wide (one portrait file is 960x2133).
- **Privacy edits (2 files cropped, noted in their descriptions):**
  - `vellum__inclusion-vellum-envelope-stack`: the left 22% was cropped off to remove a business card with a name, phone and e-mail lines.
  - `holographic__dove-hologram-card-rainbow`: the bottom 29% was cropped off to remove embossed payment-card digits.
- **Other privacy handling:**
  - `christmas-wrap__christmasgift-wrapped-box` has a handwritten tag, but it is out of focus and illegible. `gift-tag__gift-with-bow-and-tag` has a blank To/From tag.
  - One author field on Commons contained an e-mail address. It was reduced to the photographer's name in the manifest. That file (`Prezenty EXP 096`) was later removed in verification.
- **Rejected after download or viewing:**
  - `GOLD METALLIC TEXTURE`, `SILVER METALLIC TEXTURE` and `GOLD DIAGONAL TEXTURE` (Flickr user THOR): the gold crumple is a digital recolour of the silver one (luma correlation 0.997 at 48x72 px). That makes them synthetic texture products, and all three were dropped.
  - `Paper Party Time (31506360804)`: already used in another reference folder (duplicate key).
  - `Papier - various papers in day`: looks composited and is off-topic (kitchen towel, plain kraft).
  - `Cadeaux de Noël (1)` and `Christmas presents under Christmas tree in a private house in Brisbane, 2019`: cluttered and redundant with the other warm-light scenes.
- **Rejected at the candidate stage (not downloaded):**
  - Commons `Mockup-of-an-open-magazine-*` / `Mockup-featuring-an-open-magazine-*`: digital product mockups.
  - `GX-229 - Cozy living room ...`: belongs to a series that looks AI-generated.
  - Historic magazine page scans and Strand illustrations: not material photos.
  - Christmas-cracker illustrations and adverts.
  - Logos and car paint from the metallic-colour categories.
  - Other Newone stationery photos whose business cards are fully visible.
- **Duplicate control:**
  - Candidates were checked against every other folder's `manifest.json` (01-13, and again at the end against 16, 17, 20 and 21). No duplicates remain.
  - Several of 08's wrapping-paper, holographic, glitter and coloured-paper files were skipped for this reason (for example `Christmas wrapping paper display.jpg`, `Coloured gift paper.jpg`, `Holiday Paper.jpg`, `Coloured Paper 1 (3859559393)`).
- **Sources tried but unusable this session:**
  - Openverse: the anonymous daily quota was exhausted.
  - Unsplash API: returned 401.
  - Met, AIC and Cleveland open-access searches: returned objects, not photos of these materials.
  - So everything came from Commons.
- **Count (researcher):** 80, the top of the 50-80 target.

### Audit log (independent verification pass, 2026-12-18)
- **Checks on all 80 files:**
  - JPEG magic bytes, 15 KB to 8 MB, decodes, and pixel size matches `pixels`. All passed.
  - Every manifest field present, licence allowed (no ND), file name format, and subtopic prefix. All passed.
  - Each image viewed on a labelled contact sheet and as a 1:1 centre crop, plus targeted 1:1 crops where a claim needed checking.
  - Commons metadata (description, tags, categories) pulled for 14 doubtful files.
  - Duplicate keys (source page, image URL, Flickr id) compared against every other folder's manifest, including `14-` and `19-capture-looks`, which appeared during this pass.
- **Removed (8 files and their manifest entries):**
  - `christmas-wrap__wrapped-presents-pile-red-black` (`Advent calendar (3073584423)`): the same Commons file is `19-capture-looks\compact-flash__casio-advent-parcels-flash__commons.jpg`, the compact-flash reference there. Here it was only mood-only, so it stays in 19 alone.
  - `glossy-magazine__pink-magazine-glossy-spread`: a clip map shows the "5.4% clipped glare" sat on the sand and beach towel. The magazine page itself has no glare patch, so the stated lesson ("hard sun gives clipped glare on gloss") was false. The frame is also mostly a portrait and is heavily over-saturated.
  - `glitter__glitter-foam-ornament-sheet`: a finished craft ornament made of glitter EVA foam (not paper), and the uploader pixelated about half the frame. That breaks both the "materials, not crafts" rule and the clean-photo rule.
  - `metallic-foil__small-silver-red-gifts` (`Prezenty EXP 096`): the "silver" wrap is plain white paper (Commons category "Red and white"; no metallic sheen at 1:1). The stated lesson about high-key exposure flattening metallic paper was therefore unfounded.
  - `metallic-foil__crinkled-copper-foil-sheet` (`Foiled (55484284)`): the photographer tags it "tin foil". The colour is a digital sepia tone: chroma-weighted hue concentration is 1.00, with the same hue (about 29 deg) from shadow to highlight. Real gold foil (`gold-foil-crinkle-texture`) measures 0.96 and shifts from red-brown to yellow with brightness. The "copper foil" label and its colour lessons were false, and the crumple geometry duplicates `crinkled-foil-high-res`.
  - `christmas-wrap__red-snowflake-paper-white-ribbon-macro`: a near-duplicate of `red-snowflake-paper-ribbon-edge` (same box, photographer and session), with the paper mostly out of focus.
  - `coloured-paper__coloured-envelopes-rows` (`Buste a itWikiCon26`): every envelope carries an in-focus handwritten attendee name, several of them real full names, which conflicts with this folder's own privacy handling. Its description was also wrong: the envelopes are pinned to a board, not laid on a table.
  - `christmas-wrap__shop-display-rolls-bags` (`Christmas - Explore - 3-12-2023`): heavy post-processing (added white frame border, painterly smoothing at 1:1). It was mood-only and redundant with `christmas-wrap-rolls-mall-display`.
- **Renamed (manifest and files updated):**
  - `warm-light__red-glitter-bauble-tree` -> `glitter__red-glitter-bauble-tree` (subtopic `glitter`, which is how §1 and §4 already used it).
  - `christmas-wrap__blue-glossy-gift-gold-foil-box` -> `christmas-wrap__blue-embossed-gift-gold-foil-box`: at 1:1 the wrap is embossed brush-stroke paper with metallic fleck plus a pearlescent band, not glossy paper.
  - `christmas-wrap__star-print-roll-in-dispenser` -> `christmas-wrap__butcher-paper-roll-in-dispenser`: Commons says it is a wrapping-paper roll in a Cairo butcher's shop ("Five Stars Wrap" logo), not Christmas paper.
  - `kraft-string__gold-kraft-gift-curling-ribbon` -> `kraft-string__printed-kraft-gift-curling-ribbon`: the paper is kraft-tone with a white printed star lattice, not speckled kraft, and there are no bells.
  - `gift-tag__dark-box-kraft-ribbon-snowflake-tag` -> `gift-tag__dark-box-burlap-ribbon-kraft-tag`: the bow is woven burlap with jute twine, not kraft-paper ribbon.
- **Descriptions corrected:**
  - `colour-paper-fan-on-turf`: square colour paper (Commons: "Giấy màu hình vuông"), not A4 copier paper.
  - `hanging-sheets-backlit`: sheets are hung to dry (500px tags "feuille, séchage").
  - `cookie-roll-cello-wrap`: the ends are folded flat, not gathered.
  - `red-snowflake-paper-ribbon-edge`: a covered gift box.
  - `black-embossed-wrap-lime-ribbon`: a tone-on-tone logo, which may be print or emboss.
  - `white-gift-red-satin-bow`: the lit paper measures neutral #CDCED3. The "white goes cream under warm light" claim was wrong; the warmth comes from the red props.
  - `heaps-of-presents-interior` and `red-gold-presents-tree-lights`: the earlier "p50 about 56-58" was the mean luma. The true medians are 33 and 36 (re-measured).
  - `taped-magazine-covers-rack`: the clipped pixels are on the tape and bags, not the paper.
  - `scratch-pad-flute-edges-field`: the flutes are mostly shredded.
  - `crinkled-foil-high-res`: the cool cast is white balance.
  - Two missing authors filled from Commons: the brokaatpapier binding (Koninklijke Bibliotheek, 1781) and the shoeboxes (uploader Kobroinstc, PD-self).
- **Relabelled:** `christmas-wrap__pulled-cracker-crepe-foil-debris` changed from ground-truth to mood-only, because it is a phone photo with a vignette and warm colour filter.
- **Kept after checking:**
  - `textured-card-fan-warm`: Flickr text confirms coloured paper, not felt.
  - `red-gold-presents-tree-lights`: no HDR halos at 1:1, though strongly saturated (noted).
  - `gift-tag__dark-box-burlap-ribbon-kraft-tag`: no cut-out halo at the box and bow edges, so not treated as a composite.
- **Count after verification:** 72 files. Metallic foil (13) and Christmas wrap (12) are the largest groups.

---

## 1. Quantitative visual characteristics per subtopic

### The sheen ladder (most transferable numbers)
Luma distribution over a material-only box (meas.). The clipped share is the cleanest single number that separates the finishes:

| Material (file) | Light | p50 | p95 | p99 | Clipped |
|---|---|---|---|---|---|
| Velour, blue (`velour-flock__blue-velour-sheet-on-pack`) | daylight | 18 | 25 | 27 | 0% |
| Velour, red (`velour-flock__ddr-velour-strips-palette`) | daylight | 54 | 68 | 73 | 0% |
| Dyed craft paper fan (`coloured-paper__rainbow-fan-sheet-edges`) | soft | 106 | 205 | 207 | 0% |
| Fibrous textured card (`coloured-paper__textured-card-fan-warm`) | warm | 100 | 177 | 187 | 0% |
| Pearlescent/satin wrap (`pearlescent__purple-satin-wrap-gold-bow`) | indoor | 59 | 147 | 192 | 0% |
| Glitter on paper, flat museum capture (`glitter__marbled-paper-with-glitter-rijksmuseum`) | flat | 91 | 144 | 158 | 0% |
| Iridescent film (`cellophane__iridescent-film-crinkle`) | indoor | 134 | 214 | 243 | 0.9% |
| Glossy magazine, soft window (`glossy-magazine__man-reading-open-spread-coffee`) | soft | 156 | 228 | 246 | 1.2% |
| Red glitter bauble (`glitter__red-glitter-bauble-tree`) | warm | 74 | 223 | 248 | 1.6% |
| Gold foil (`metallic-foil__gold-foil-crinkle-texture`) | warm | 52 | 237 | 246 | 1.8% |
| Iridescent foil, flatbed (`holographic__iridescent-foil-scan`) | scanner | 117 | 238 | 248 | 2.3% |
| Clear cello bags (`cellophane__chocolates-in-cello-bags`) | indoor | 131 | 239 | 253 | 3.2% |
| Coloured cello rolls (`cellophane__coloured-cello-rolls-display`) | retail | 79 | 219 | 254 | 3.4% |
| Glitter film roll (`glitter__glitter-film-rolls-brokat`) | warm | 96 | 236 | 253 | 3.8% |
| Holographic book jacket (`holographic__holographic-book-cover`) | shop | 83 | 239 | 254 | 4.3% |
| Kitchen foil crumple (`metallic-foil__crinkled-foil-high-res`) | indoor | 90 | 244 | 254 | 4.8% |
| Loose hex glitter (`glitter__glitter-close-up-macro`) | daylight | 108 | 244 | 252 | 4.9% |
| Silver gift paper + satin ribbon (`metallic-foil__silver-wrap-gift-satin-ribbon`) | studio | 170 | 248 | 255 | 5.6% |
| Foil close crinkle (`metallic-foil__aluminium-foil-close-crinkle`) | tungsten | 116 | 247 | 255 | 5.6% |
| Folded foil strip (`metallic-foil__folded-foil-strip-warm-reflection`) | spot | 58 | 251 | 255 | 6.3% |
| Gold-foil egg on white (`metallic-foil__gold-foil-wrapped-egg`) | daylight, white surround | 120 | 249 | 252 | 8.7% |
| Taped glossy covers + bags (`glossy-magazine__taped-magazine-covers-rack`); the clipping is on the tape and plastic, not the paper | shop | 187 | 251 | 254 | 14% |

Typical magnitudes to aim for in a render at "normal" exposure:
- **Matte, dyed, velour and pearlescent papers:** 0% clipped, and p99 stays below about 210.
- **Gloss coated paper:**
  - About 1% clipped in soft light.
  - The highlight is a broad patch, not a point.
  - Glare appears only where the mirror direction of a light reaches the camera. A glossy page in sun seen away from that angle does not clip (the hard-sun beach example was removed in verification for exactly this reason). There is no verified hard-light gloss number here yet.
- **Foil, glitter and holographic:** 2-9% clipped, with p5 often below 20. Foil and glitter are *bimodal*: many near-black samples and a thin bright tail. Their median is lower than that of matte paper of the same colour.
- **White surroundings change foil a lot:** the same gold foil goes from p50 52 (dark warm room) to p50 120 (white sweep). That is why an environment map is needed for foil.

### Coloured and dyed paper, stacks and edges
- **Dyed-through colour:**
  - Cut edges of craft and construction stock have the same hue as the face.
  - They read 10-15% darker from self-shadow when seen from above in soft light (est., `coloured-paper__rainbow-fan-sheet-edges`).
  - Contrast this with 08's note that rims seen at a grazing angle can read *lighter* (fibres catching light). The sign depends on light direction.
- **Stack edges:**
  - Each sheet shows as a 1-3 px coloured sliver in a fan (about 0.1-0.2 mm caliper plus a 2-5 mm offset, est., `coloured-paper__fanned-stack-dyed-edges-black`).
  - A stack seen edge-on is fine horizontal banding at about 0.2-0.3 mm per card (est., `coloured-paper__store-shelves-coloured-card`).
- **Construction paper under indoor light (meas., `coloured-paper__construction-sheets-on-carpet`):**
  - Cream #A58F8D, blue #535B78, green #4E8677, brick #945550, purple #3F354B, yellow #C9B47A.
  - Within-sheet luma SD is 6.6-8.2. That includes JPEG and sensor noise; 08 measured 2-4 on a clean macro.
  - These are low in chroma. Compare thin square colour paper in daylight: sky blue #47A6E2 (`coloured-paper__colour-paper-fan-on-turf`).
- **Fibrous and felt-textured fine papers:**
  - Visible fibre flecks and hairs 0.5-3 mm long. No sheen.
  - Under warm light, oranges and reds converge (whole-frame mean #8C5E26).
  - The Itoya swatch wall (`coloured-paper__store-swatch-rack-diamonds`) compares felt-embossed (Mermaid), translucent coloured (Chromatico) and fibrous (Vivere) stocks side by side.
- **Tissue:**
  - Lime tissue is #CFDF69 with luma SD 6.0 (meas.): very flat tone.
  - Folds are soft rounded lines with no crisp highlight.
  - Overlapping layers look more saturated, because each layer transmits and the colours multiply.

### Glossy magazine pages
- Page curl toward the gutter has a radius of about 20-40 mm (est.). A broad soft sheen band follows the curl in soft light.
- Glare that wipes out the print happens only where the reflected light source lines up with the camera. Matte paper never does this. There is no verified example here (see §6).
- Under flat overhead light (`glossy-magazine__magazines-on-breakfast-table`), gloss pages look almost matte. The sheen is entirely a lighting phenomenon.
- Coated pages show no fibre texture at 1:1. Print edges stay crisp.

### Metallic foil and foil papers
- **Kitchen and wrapping foil:**
  - Facets are 3-15 mm on crumpled sheets and 0.5-2 mm on finely crinkled foil (est.).
  - Every flat facet is a mirror, so the colour comes from the environment. Panels of the folded strip facing a wooden table turn orange (`metallic-foil__folded-foil-strip-warm-reflection`).
- **Coloured foil:**
  - It is transparent lacquer over aluminium (chocolate bunnies, sweet wrappers).
  - It is saturated in highlights and almost black in shadow. The tint survives in both, unlike a white specular on paint.
  - Gold foil in warm light has mean #8D4D0E: deep orange-brown, with yellow-white only at the ridge peaks.
- **Ink on foil:** opaque printed ink stays matte and keeps its colour across the foil highlight (`metallic-foil__printed-chocolate-foil-wrapper`, `holographic__holographic-book-cover`).
- **Metallised gift paper and laminated card:**
  - Semi-matte, with a *broad* soft sheen band rather than mirror reflections (`metallic-foil__silver-wrap-gift-satin-ribbon`, `metallic-foil__gold-box-brown-ribbon`).
  - Folded box edges give a bright line about 1 mm wide.
- **Film vs foil:**
  - Metallised PET (rescue blanket, gift film) forms long pillowed folds of 20-80 mm instead of sharp facets.
  - Scale: a 1-euro coin (23.25 mm) is in frame, about 2 px/mm (est.).
- **Antique brocade paper:**
  - Embossed metal leaf, relief about 0.2-0.5 mm (est.), over stencilled colour.
  - Tarnished gilt goes brown-olive. Wear exposes the coloured ground at the raised points first.

### Glitter
- **Loose holographic hex glitter:**
  - Flakes are about 1 mm (about 15-20 px/mm in the macro, est.).
  - Only about 5-10% of flakes are "on" (bright) at one angle. Neighbours range from black to rainbow to clipped white.
  - Sparse flakes cast tiny soft shadows.
  - The white paper under them measures #ECEBE8 with p5-p95 of 230-241.
- **Laminated glitter film:** square flakes of about 0.3-0.5 mm under a clear top layer. The broad roll highlight concentrates the sparkle, and outside it the film reads dark orange (mean #B55E29).
- **Glitter on a sphere (bauble):** sparkles cluster inside the broad highlight zone. Elsewhere they are sparse.
- **Capture dependence:** under flat diffuse museum or scanner light, glitter on paper almost disappears (p99 only 158 on the Rijksmuseum marbled glitter paper).

### Holographic and iridescent
- **Embossed hologram (dove):**
  - Spectral bands sweep across the motif. Green, yellow and violet sit side by side.
  - Non-diffracting areas are dark grey (p50 19 against a dark surround).
  - Fine grating ripples are visible at 1:1.
- **Holographic film on a book jacket:** narrow saturated spectral streaks perpendicular to the light direction over a mirror-grey base.
- **Flatbed scan of iridescent foil:** the scanner's fixed linear light gives broad smooth horizontal colour bands (yellow, pink, blue, black) that follow the pouch's buckling. This is the scanner capture-mode target.
- **Thin-film iridescence (cellophane-like film):** soft pastel pink, green and violet. Mean #968092 with only 0.9% clipped. It is much softer than a diffraction grating.

### Cellophane
- **Clear cello:**
  - Visible only through specular creases and edge highlights.
  - Lifts and desaturates what is behind it by about 5-15% (est.).
  - Gathered ends form crisp 2-10 mm folds. Stretched film over a cylinder gives long smooth highlight bands.
- **Coloured cello:** colour deepens with each stacked layer, as in Beer-Lambert absorption. A single layer is pale.
- **Backgrounds through film:** a red seamless background (#881B23, luma SD 2.6) shows through clear film almost unchanged.

### Pearlescent / satin-finish paper
- Only one clean example was found. It has a broad soft sheen with a mild hue shift toward pink-violet in the highlight.
- p99 is 192 and 0% is clipped: a pearl lobe is wide and never spikes to white in normal light, unlike foil.

### Velour (flock) paper
- Darker and more saturated than any dyed paper of the same hue, because the pile absorbs light. Blue velour is #06123B with luma p5-p95 of 13-25 (meas.).
- **Palette (meas.; DDR strips, plus olive from `velour-flock__green-red-velour-sheets`):**
  - navy #152142, red #A51720, orange #D34728, yellow #FCB825, olive #404920
  - cream backing #E6CEAC
- Luma SD is 8-12, from low-frequency brushing mottle at 5-20 mm. There is no specular at all. A faint lighter rim appears where the pile is seen side-on at folds.
- The cut edge shows a thin paper core lighter than the pile.

### Vellum and tracing paper
- Transmission is about 30-60% (est.). Each extra layer is visibly darker and more saturated (`vellum__coloured-vellum-sample-fan`, about 20 colours).
- **Inclusion vellum:**
  - Dark hair-like fibres 2-10 mm long, or white opaque flakes 1-8 mm.
  - The flakes read brighter than the frosted film around them (region mean #C3BAAD, SD 15.7).
- Adhesive strips and flap folds show through as darker bands.

### Kraft wrapping and string
- **Unbleached kraft in daylight** is low-chroma warm grey-beige, #B6A896 with SD 8.7 (meas., `kraft-string__packing-paper-sheets-on-grass`). It is greyer than 08's flatbed bag scan (#C48E59).
- **Aged kraft (Red Cross parcel)** is darker orange-brown, about #966E50, with rubbed edges and dents.
- **Ribbed kraft** has machine-direction ribs about 1 mm apart.
- **Print on kraft** is muted because the ink soaks into the fibre (`kraft-string__kraft-crackers-red-print-box`).
- **String:**
  - Cotton string about 1.5-2 mm in diameter with a twist pitch of about 3-4 mm (est.). Each ply has a small highlight, and a fuzzy fibre halo shows on the silhouette.
  - String bites into the wrap and makes small creases on both sides. Knots are about 10 mm.

### Gift tags
- Die-cut kraft or card tags are about 0.3-0.4 mm thick (est.), with a punched hole about 4 mm wide. Lifted edges cast a 1-2 mm shadow.
- Printed tag borders are matte, next to glossy bows.
- Cheap coated tags curl slightly and show a white cut edge.

### Christmas wrapping paper (extends 08)
- **Finish range:** a plain printed paper roll shows only a weak, broad sheen and no sharp specular (`christmas-wrap__butcher-paper-roll-in-dispenser`, a butcher's-shop roll, not Christmas paper; yellow ground #BC9502). Embossed wrap shows its texture as faint 1-3 mm light and dark strokes with no strong reflection (`christmas-wrap__blue-embossed-gift-gold-foil-box`). Glossy coated wrap reflects the light as a long soft band. Hot-foil printed lines on matte white show bright and dark olive-gold depending on angle (`christmas-wrap__schlenk-gift-paper-sheets`).
- **Black embossed wrap:** the pattern is visible only through micro-sheen.
- **Box edges:**
  - A bright fold line about 0.5-1 mm wide.
  - The lit face is about 1 stop brighter than the side face.
  - Tight end folds make crisp diagonal creases.
- **Torn wrap:** a white fibrous tear zone of 0.5-2 mm. Crumpled wrap makes large soft creases of 20-60 mm, much larger than foil facets.
- **Crackers:** matte printed barrel with crinkled foil ends (radial pleats of about 2-5 mm). Crepe fringe has a 0.3-0.5 mm micro-pleat.
- **Ribbons:**
  - Curling ribbon is near-mirror gloss with a dark core.
  - Satin ribbon has a strong anisotropic sheen along its length.
  - Grosgrain has ribs of about 0.5 mm.

### Red, green and gold under warm light
- **Whole-frame statistics of Christmas-evening interiors (meas., re-measured in verification):**
  - #5E3022: luma p5/p50/p95/p99 = 8/33/184/214, 0% clipped (`heaps-of-presents-interior`).
  - #7C2713: luma p5/p50/p95/p99 = 5/36/181/237, 0.6% clipped (`red-gold-presents-tree-lights`).
  - Both have a mean luma of about 56-57. The earlier "p50 56-58" was the mean, not the median.
  - #61401E with lamps and a tree, p50 53.
  - Exposure is low key (half the frame is below luma 33-36), and red wrap remains the most saturated element.
- Tungsten at about 2700-3000 K (est.) turns white wrap cream-orange, pushes red wrap crimson-magenta in its sheen and gold paper orange-yellow, and nearly blackens blue.
- **Counter-example:** red props alone do not tint white paper. In `warm-light__white-gift-red-satin-bow` the lit white paper measures #CDCED3, essentially neutral. A "Christmas warm" preset should warm the light, not just add red surroundings.
- Point lights from tree strings make many small specular highlights on glossy wrap, baubles and foil.

### Corrugated
- Only one new image: the cat scratch pad, with flute cross-sections end-on, pitch about 4-5 mm and shredded fibrous tops. Folder 08 has the flute macros.

---

## 2. How they vary with lighting and capture (for the render environment tab)

- **Warm light (2700-3000 K):**
  - Collapses red, orange and yellow toward each other on matte paper. Velour and dyed card keep their dark values.
  - Gold foil goes from yellow to orange-brown. Silver foil takes on the colour of whatever it reflects.
- **Flash or on-camera light:**
  - Each glossy face pointing at the camera gets a hot spot. The flash reference for wrapped parcels now lives only in `19-capture-looks\compact-flash__casio-advent-parcels-flash__commons.jpg` (moved out of this folder as a duplicate).
  - Matte paper stays even. Foil facets facing the lens clip.
- **Hard sun:** objects cast hard-edged shadows. Gloss paper clips only where the sun's mirror reflection reaches the camera, so a page tilted away reads like bright matte paper. No verified hard-sun gloss example is kept here (see §6).
- **White studio sweep:** foil and metallic paper read much lighter because their mirrors see white (the gold egg reaches 8.7% clipped).
- **Scanner capture mode:**
  - A single linear light at a fixed angle, flat and diffuse along the scan line.
  - Glitter loses most of its sparkle, and holographic foil turns into broad horizontal bands (`holographic__iridescent-foil-scan`).
  - Velour and matte paper scan close to their true albedo.
- **Phone and compact cameras:** sharpening halos and noise reduction smear fibre texture (`coloured-paper__construction-sheets-on-carpet` luma SD 6.6-8.2 vs about 2-4 on a clean macro in 08).
- **Film grain, VHS, CRT, phone and compact looks:** no dedicated references here; see folders 19 (capture looks) and 21 (digital and retro looks).
- **Filtered phone shots:** `christmas-wrap__pulled-cracker-crepe-foil-debris` carries an app vignette and warm grade. It shows what a "phone filter" capture mode does to paper colour, but it is not a colour target.

---

## 3. WebGL/procedural implementation hints

- **Per-paper "finish" enum:** matte, satin/pearl, gloss coated, metallised paper, foil, film/cello, glitter, holographic, velour, vellum. Each finish picks a specular lobe and a transmission value.
- **Matte, dyed and construction paper:**
  - Lambert or Oren-Nayar shading, specular weight about 0, so no clipping is possible.
  - Albedo mottle: luma SD of 2-4 over 2-10 mm.
- **Velour:**
  - Lower albedo (about 0.6-0.7x the dyed-paper value of the same hue) with a higher chroma.
  - Add a cloth-style sheen rim term at grazing angles, with no GGX lobe.
  - Mottle at 5-20 mm with luma SD of about 8-12.
- **Pearlescent:**
  - Wide GGX lobe (roughness about 0.45-0.6, est.) with a hue shift toward pink or violet at the highlight.
  - Cap the specular so p99 stays below about 200 in neutral light.
- **Gloss coated paper (magazines, glossy wrap):**
  - Dielectric clear-coat (F0 about 0.04, roughness about 0.2-0.35, est.) over the printed albedo.
  - A page-curl bend toward the gutter (20-40 mm radius) is what makes the sheen visible.
- **Metallised paper and laminated card:** metallic tint F0, roughness about 0.35-0.5, and an optional brushed anisotropy.
- **Foil:**
  - Metallic F0 (silver about 0.95, gold tint for gold foil), roughness about 0.05-0.15.
  - Crumple normal map from Voronoi facets 3-15 mm (30-150 px at 0.1 mm/px), with sharp ridge lines.
  - **Needs an environment map.** The colour comes from the environment, so with a dark environment foil must go nearly black between highlights (p5 below 20).
- **Coloured foil:** multiply the reflected environment by the lacquer colour in both highlight and shadow.
- **Glitter:**
  - Per-flake random normal (cone half-angle about 20-30 deg) on a 0.3-1 mm cell grid (3-10 px).
  - Each flake is a tiny mirror, so only about 5-10% of flakes are "on" at a time.
  - Holographic glitter maps flake angle to a spectral colour.
  - In scanner mode, reduce flake contrast strongly.
- **Holographic:**
  - Diffraction hue = f(dot(half-vector, grating direction)) cycled across about 1-3 cm bands, over a mirror-grey base.
  - Opaque ink layers mask it completely.
- **Cellophane:**
  - Transmission about 85-95% per layer, with Fresnel edge brightening and crease highlights from a crumple normal map.
  - Coloured cello multiplies per layer.
- **Vellum:** transmission about 30-60%, slight blur of what is behind, and flat matte frost. Inclusions are albedo decals that are opaque white or dark fibre.
- **Christmas warm preset:** about 2800 K key plus scattered small warm point lights (tree strings), low global exposure, and red wrap as the saturation anchor.

---

## 4. Image index

### Coloured and dyed paper, stacks, tissue
| File | What it shows |
|---|---|
| coloured-paper__rainbow-fan-sheet-edges__commons.jpg | Dyed-through edges, felt mottle, 0% clipped matte |
| coloured-paper__fanned-stack-dyed-edges-black__commons.jpg | 1-3 px coloured edge slivers in a fan on black |
| coloured-paper__construction-sheets-on-carpet__commons.jpg | Six construction colours (meas.), about 1.9 px/mm |
| coloured-paper__colour-paper-fan-on-turf__commons.jpg | Bright thin square colour paper in daylight |
| coloured-paper__store-swatch-rack-diamonds__commons.jpg | Felt-embossed vs translucent vs fibrous fine papers |
| coloured-paper__store-shelves-coloured-card__commons.jpg | Stack-edge banding, retail palette (mood) |
| coloured-paper__textured-card-fan-warm__commons.jpg | Fibre flecks and hairs, warm light |
| coloured-paper__hanging-sheets-backlit__commons.jpg | Handmade sheets hung to dry: deckle edges, drape, translucency glow (mood) |
| coloured-paper__tissue-paper-and-scissors-table__commons.jpg | Tissue flat tone (SD 6), soft folds |
| coloured-paper__tissue-and-ribbon-retail-rack__commons.jpg | Folded tissue packs vs glossy ribbon (mood) |

### Glossy magazine pages
| File | What it shows |
|---|---|
| glossy-magazine__man-reading-open-spread-coffee__commons.jpg | Gutter curl and broad sheen in soft light |
| glossy-magazine__taped-magazine-covers-rack__commons.jpg | Covers under tape and bags: the plastic carries the specular field (mood) |
| glossy-magazine__magazines-on-breakfast-table__commons.jpg | Gloss looks matte under flat overhead light (mood) |

### Metallic foil and foil papers
| File | What it shows |
|---|---|
| metallic-foil__crinkled-foil-high-res__commons.jpg | Bimodal foil distribution, 3-15 mm facets |
| metallic-foil__aluminium-foil-close-crinkle__commons.jpg | Fine 0.5-2 mm crinkle (title says microscope; scale unverified) |
| metallic-foil__folded-foil-strip-warm-reflection__commons.jpg | Mirror panels reflecting the wooden table: environment term |
| metallic-foil__gold-foil-crinkle-texture__commons.jpg | Gold foil in warm light (#8D4D0E) |
| metallic-foil__gold-foil-wrapped-egg__commons.jpg | Foil on a convex form on white (8.7% clipped) |
| metallic-foil__coloured-foil-chocolate-bunnies__commons.jpg | Lacquer-coloured foil plus printed matte areas |
| metallic-foil__crumpled-candy-wrapper-silver-blue-gold__commons.jpg | Paper-backed foil, crisp creases |
| metallic-foil__printed-chocolate-foil-wrapper__commons.jpg | Matte ink on embossed foil |
| metallic-foil__rescue-blanket-film-coin-scale__commons.jpg | Metallised film pillow folds, coin for scale |
| metallic-foil__silver-wrap-gift-satin-ribbon__commons.jpg | Metallised gift paper: broad sheen, not a mirror |
| metallic-foil__gold-box-brown-ribbon__commons.jpg | Gold laminated card, broad sheen band |
| metallic-foil__brocade-paper-19c-embossed-gilt__commons.jpg | Embossed metal leaf over stencil colour (museum) |
| metallic-foil__brokaatpapier-book-cover__commons.jpg | Worn brocade paper, rubbed gilt |

### Glitter
| File | What it shows |
|---|---|
| glitter__glitter-close-up-macro__commons.jpg | Loose holographic hex glitter macro, flake on/off share |
| glitter__glitter-film-rolls-brokat__commons.jpg | Laminated glitter film, sparkle inside the roll highlight |
| glitter__marbled-paper-with-glitter-rijksmuseum__commons.jpg | Glitter almost invisible under flat museum capture |
| glitter__red-glitter-bauble-tree__commons.jpg | Glitter on a sphere in warm light (not paper) |

### Holographic and iridescent
| File | What it shows |
|---|---|
| holographic__dove-hologram-card-rainbow__commons.jpg | Embossed hologram spectral bands (cropped for privacy) |
| holographic__iridescent-foil-scan__commons.jpg | Flatbed scan: broad bands (scanner mode target) |
| holographic__holographic-book-cover__commons.jpg | Holographic film jacket with matte red ink |
| cellophane__iridescent-film-crinkle__commons.jpg | Thin-film pastel iridescence |

### Cellophane
| File | What it shows |
|---|---|
| cellophane__chocolates-in-cello-bags__commons.jpg | Clear cello visible by its creases only |
| cellophane__cookie-roll-cello-wrap__commons.jpg | Stretched cello bands, flat-folded ends |
| cellophane__coloured-cello-rolls-display__commons.jpg | Coloured cello layering, metallic film |
| cellophane__gold-cello-gift-bag-red__commons.jpg | Gathered bag pleats over a red background |

### Christmas wrapping paper and crackers
| File | What it shows |
|---|---|
| christmas-wrap__black-embossed-wrap-lime-ribbon__commons.jpg | Tone-on-tone pattern visible only through sheen on black |
| christmas-wrap__blue-embossed-gift-gold-foil-box__commons.jpg | Embossed flecked wrap, pearlescent band, end folds, foil box |
| christmas-wrap__christmasgift-wrapped-box__commons.jpg | Printed wrap, curling ribbon gloss |
| christmas-wrap__christmas-wrap-rolls-mall-display__commons.jpg | Range of finishes on retail rolls (mood) |
| christmas-wrap__red-snowflake-paper-ribbon-edge__commons.jpg | Coated print at a 90-degree box edge |
| christmas-wrap__rose-print-kraft-wrap-box__commons.jpg | Printed kraft-look wrap (#DCD3C3), ribbon pinch |
| christmas-wrap__schlenk-gift-paper-sheets__commons.jpg | Hot-foil print on matte white, gold sheet |
| christmas-wrap__butcher-paper-roll-in-dispenser__commons.jpg | Printed shop paper roll (not Christmas), weak broad sheen |
| christmas-wrap__torn-wrapping-pile-after-opening__commons.jpg | Torn white core, soft crumple creases |
| christmas-wrap__wall-of-wrapped-shoeboxes__commons.jpg | Catalogue of consumer wrap prints (mood) |
| christmas-wrap__foil-crackers-red-green__commons.jpg | Cracker: printed barrel plus foil ends |
| christmas-wrap__pulled-cracker-crepe-foil-debris__commons.jpg | Crepe fringe geometry; filtered phone shot (mood) |

### Gift tags
| File | What it shows |
|---|---|
| gift-tag__dark-box-burlap-ribbon-kraft-tag__commons.jpg | Round kraft tag with eyelet, burlap bow, jute twine |
| gift-tag__gift-with-bow-and-tag__commons.jpg | Blank To/From die-cut tag, kraft print wrap |
| gift-tag__patterned-gift-ribbon-tag__commons.jpg | Cheap printed tag, curl, white cut edge |

### Kraft wrapping and string
| File | What it shows |
|---|---|
| kraft-string__printed-kraft-gift-curling-ribbon__commons.jpg | White print on kraft-tone wrap, curling ribbon helices |
| kraft-string__cotton-string-ball__commons.jpg | String twist pitch, fibre halo |
| kraft-string__packed-book-present-paper__commons.jpg | Ribbed kraft vs printed vs glossy wrap |
| kraft-string__packing-paper-sheets-on-grass__commons.jpg | Kraft albedo in daylight (#B6A896) |
| kraft-string__red-cross-parcel-brown-paper-string__commons.jpg | Aged kraft parcel with string |
| kraft-string__white-paper-parcels-red-string__commons.jpg | White parcels, string shadow lines, warm studio |
| kraft-string__kraft-crackers-red-print-box__commons.jpg | Red print absorbed into kraft, die-cut tags |

### Warm light (red, green and gold)
| File | What it shows |
|---|---|
| warm-light__white-gift-red-satin-bow__commons.jpg | Red props, but white paper stays neutral (#CDCED3); satin bow (mood) |
| warm-light__christmas-wrapping-poinsettia-gold__commons.jpg | Red, gold and embossed wrap under warm light (mood) |
| warm-light__heaps-of-presents-interior__commons.jpg | Tungsten evening exposure (mood) |
| warm-light__presents-and-tree-living-room__commons.jpg | Lamps plus tree, amber cast (mood) |
| warm-light__red-gold-presents-tree-lights__commons.jpg | Point-light sparkle on wrap (mood) |

### Pearlescent, velour, vellum, corrugated
| File | What it shows |
|---|---|
| pearlescent__purple-satin-wrap-gold-bow__commons.jpg | Pearl/satin broad lobe, 0% clipped |
| velour-flock__blue-velour-sheet-on-pack__commons.jpg | Velour albedo (#06123B), no specular |
| velour-flock__ddr-velour-strips-palette__commons.jpg | Velour palette (meas.), brushing mottle |
| velour-flock__green-red-velour-sheets__commons.jpg | Velour edge core, dusty colour |
| vellum__coloured-vellum-sample-fan__commons.jpg | About 20 vellum colours, layer darkening, fibre inclusions |
| vellum__inclusion-vellum-envelope-stack__commons.jpg | Flake-inclusion vellum (cropped for privacy) |
| corrugated__scratch-pad-flute-edges-field__commons.jpg | Shredded corrugated, a few intact flute lines |

---

## 5. Candidates not kept
- THOR "GOLD/SILVER METALLIC TEXTURE" and "GOLD DIAGONAL TEXTURE": digitally recoloured texture products (see audit log).
- Commons "Mockup-*" open-magazine files: product mockups, not photos.
- "GX-229 ..." living room: appears AI-generated.
- "Paper Party Time (31506360804)": duplicate of another folder.
- "Papier - various papers in day": probably composited, off-topic.
- Christmas cracker historic adverts and illustrations (for example the Tom Smith catalogue cover): not material photos.
- The Newone stationery series beyond the two kept: business cards with full contact details in frame.
- 08 duplicates: see the audit log.
- Removed in the verification pass (details in the audit log):
  - `Advent calendar (3073584423)`: kept in 19-capture-looks instead.
  - `Pink Magazines reading concentration (158939595)`: the glare claim was false.
  - `Glitter foam Christmas ornament`: a foam craft, half pixelated.
  - `Prezenty EXP 096 (ubt)`: white, not silver, paper.
  - `Foiled (55484284)`: sepia-toned tin foil.
  - `Christmas gift -1 (11540036804)`: a near-duplicate.
  - `Buste a itWikiCon26`: legible real names.
  - `Christmas - Explore - 3-12-2023 (ohefin)`: framed and over-processed.

## 6. Gaps and open questions
- **Pearlescent paper:** only one example (satin-finish wrap). A true pearl cardstock macro under a point light is still missing.
- **Glitter cardstock at macro:** no clean glitter *paper* macro was found that is not already in 08. The loose-glitter macro and glitter-film roll stand in for it, and the bonded-glitter-sheet example was removed (it was foam).
- **Glossy magazine open on a table under a single directional light, and glossy paper in hard light with the glare angle actually hitting the camera:** both are missing. The kept images are a handheld spread in soft light, taped covers and a flat overhead shot. The beach shot was removed because its glare was on the sand.
- **Coloured (copper, red, green) metal foil in neutral light:** the only "copper foil" turned out to be toned aluminium foil and was removed. Coloured lacquer foil is covered only by the chocolate bunnies, crackers and sweet wrapper.
- **Vellum:** two images, both from one photographer and both envelope samples. There is no plain vellum sheet over a print.
- **Coloured corrugated card** (red, green, gold E-flute): none found; only the brown scratch pad.
- **Flocked Christmas wrap and velvet-touch gift paper:** only craft velour sheets were found.
- **Gift tags:** three; none with real handwriting in focus (avoided deliberately for privacy).
- **Capture modes (film, VHS, CRT, phone, compact flash):** out of scope here; the relevant notes are in folders 19 and 21.
