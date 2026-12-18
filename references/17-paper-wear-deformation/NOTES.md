# Paper wear and deformation: reference notes

This folder has 69 images, all listed in `manifest.json` with title, description, source page, image URL, license, author, capture type and realism use. The topic is everyday paper only (sheets, notes, receipts, envelopes, books, prints, postcards), not craft or cut-paper art. (It held 76 until the independent verification pass removed 7; see "Verification pass" in the audit log.)

**Real vs rendered:** every file is a real camera photograph (53) or a flatbed or copy-stand scan (13). Three files are `photo-composite`, each built from real captures only:
- `yellowed__same-print-2018-vs-2023-comparison__commons.jpg`: two real scans of the same document placed side by side by the uploader.
- `yellowed__1929-postcard-wear__flickr.jpg`: the picture side and the address side, two real scans stacked into one image.
- `embossed__blind-deboss-pattern-raking-light__flickr.jpg`: a real photo of the card, cut out by the uploader onto white with a digital drop shadow. Use the card face only.

There are no 3D renders, product mock-ups, synthetic "paper texture" generators, AI images or digital paintings. Each file was viewed downscaled and as a 1:1 crop at native resolution to check for real fibres and sensor or scanner noise.

A few files come from "free texture" sets uploaded by photographers: Six Revisions coffee stains (Jacob Gube), myPhotoshopBrushes, billionstrang, THOR, Ellen van Deelen, bansidhe and Craig Leontowicz. They are real photos or scans, but a light grade or vignette is possible; their descriptions say so. `realism_use` is `ground-truth` for 66 files and `mood-only` for 3. The mood-only files are the curled flyers (blown highlights), the outdoor weathered sheet and the shop-window fading.

**Sources and licences:**
- 46 files are from Flickr and 23 from Wikimedia Commons.
- Licence counts:
  - CC BY 2.0: 29
  - CC BY-SA 4.0: 10
  - CC BY-SA 2.0: 7
  - CC BY-SA 3.0: 2
  - Public Domain Mark / public domain: 7 (3 PDM 1.0, 4 public domain)
  - CC0: 2
  - Commons "Attribution" (free, attribution only): 1
  - **NonCommercial: 11** (7 CC BY-NC-SA 2.0, 4 CC BY-NC 2.0)
- There are no ND licences.
- The NC files are fine as internal reference. Do not ship them inside a commercial product; this is noted per file in `license`.

**Scale convention.** As in `08-paper-types`, a finished A6 card (148 x 105 mm) rendered 1500 px wide is about **0.1 mm per px**. Pixel figures below assume that scale: 1 mm is about 10 px.

**Value labels:**
- "(est.)": judged by eye from the photos, using known object sizes (A4 or letter sheets, ruled lines at 7.1 mm, 76-80 mm till or order-slip rolls, mug bases about 60-80 mm, library stamps about 45 mm, 64 x 100 mm carte-de-visite).
- "(meas.)": measured on the files here with `System.Drawing`.

**How the per-file numbers in `manifest.json` were measured:**
- Each image was downscaled to 400 px on the long side, then the central 60% of the frame was used.
- *Light-tone mean* is the mean sRGB of the brightest 40% of those pixels, which is usually the bare paper.
- *Dark-tone mean* is the darkest 10%: stains, ink, shadow or background.
- *Luma SD* is the standard deviation of Rec.709 luma over the same area.
- *Fine-grain SD* is the luma SD after a 5 x 5 box high-pass on the central 256 x 256 px at native resolution. It separates real paper texture or noise (typically 2-30) from suspiciously smooth, retouched areas (below 1).

Named patch measurements in this file were taken on hand-placed rectangles. Photo colours include each photographer's white balance, so treat hex values as starting points.

### Audit log
- **Searched:**
  - Flickr search pages (CC licences 1, 2, 4, 5, 9, 10, 11, 12; free text and tag queries).
  - Wikimedia Commons API: full-text search plus the categories Acid damage to paper artifacts, Color fades of posters, Damaged books, Damaged posters, Torn paper, Paper textures, Scotch Tape, Masking tape, Office tapes and Fingerprints on stamps.
- **Blocked:**
  - Openverse: the anonymous daily search quota was exhausted (HTTP 429 with a retry-after of about 19 h).
  - Unsplash: HTTP 401 on both its API and its HTML.
  - Commons was heavily rate-limited (429s and "search too busy"), so queries ran serially with long pauses.
  - Original files on upload.wikimedia.org returned 429, so all Commons files are the standard 960/1280/1920 px thumbnails.
- **Checks on every kept file:**
  - JPEG magic bytes FF D8 FF, between 15 KB and 8 MB, and the file opens in System.Drawing.
  - Viewed at reduced size and as a native-resolution centre crop.
  - Duplicate check against the 603 `image_url`/`source_page` entries in the other folders' manifests, by Flickr photo id and Commons file name. The researcher reported no overlap, but the verification pass found one (see below).
- **Removed after measurement:** one Playingwithbrushes "Old Paper Texture" scan (Flickr 2546732241). Its centre had a luma SD of 1.0 and a fine-grain SD of 0.89, a smoothed, healed look next to a textured edge, so realness was doubtful.
- **Rejected candidates** (not downloaded or not kept):
  - Five crumpled-paper shots that are near-duplicates of `05-folds-creases`: OTF crumpled paper 03, Paper Texture Crumpled 8, Crumpled Lined Paper Texture, Crumpled Paper 6599331429, Wrinkled Paper Texture 8178175933.
  - Two coffee-ring images processed onto blown-out white backgrounds.
  - A coffee ring with a white vignette.
  - The "Free Texture" grunge series (vignetted, probably composites).
  - Orange-graded notebook and newsprint textures.
  - A blue-graded "water or tears" sheet.
  - A torn-corner series that near-duplicates `03`.
  - A Commons foxing detail available only at 500 px.
  - A washed guidebook available only at 500 px.
  - A tintype set, which is metal, not paper.
  - Forensic-powder fingerprints (not natural).
  - Several dog-ear search hits that were actually dogs.
- **Corrections after measurement** (researcher): the coffee-drop macro surround measured #EBA64D (tinted or very warm frame), and the yellowed booklet cover was not darker at the edges. Both files were later removed in the verification pass.
- **Series balance:** the Minnesota Historical Society (MNHS) Heritage Preservation documentation set gives 6 files. Each shows a different damage mode (set-in corrugation, tide line on an 1850s ledger, mould, acid burn, acid migration, foxing with colour chart). Two more from the set (mat burn, swollen book block) were dropped to limit the series. Meg Stewart's set gives 4 files, each a different everyday note.

### Verification pass (independent verifier, 2026-12-18)
Every one of the 76 files was re-checked:
- **Validity:** JPEG magic bytes, size between 15 KB and 8 MB, opens in System.Drawing, lowercase ascii names, one manifest entry per file with all ten fields. All passed.
- **Realness:** viewed on 2 x 2 contact sheets, as native-resolution centre crops, and with extra crops of edges and suspicious areas.
- **Topic fit and labels:** checked each description against the image. Commons metadata was re-read for the uncertain files (serial requests, the project User-Agent, no personal data).
- **Licences:** fields present; every licence is CC BY / BY-SA / BY-NC / BY-NC-SA, CC0, PDM or public domain. No ND.
- **Duplicates:** checked `image_url`/`source_page`, Flickr ids (including ids embedded in Commons file names) and a perceptual hash (dHash) of all 813 images in the other reference folders.
- **Per-file statistics:** the `Measured (...)` numbers were reproduced exactly for a sample of 5 files.

**Removed (7 files, moved out of the folder with their manifest entries):**
1. `crumpled__lined-notebook-crumpled-flattened__commons.jpg`: **duplicate.** It is the same Commons file (Flickr 8077064004) as `05-folds-creases/crumpled__lined-notebook-reflattened__commons.jpg` (dHash distance 0).
2. `fingerprint__greasy-fingerprint-on-glass-macro__flickr.jpg`: **not paper.** A fingerprint on glass, kept only as a mood-only proxy. It fails the plain-paper topic rule.
3. `yellowed__yellowed-booklet-cover__flickr.jpg`: **not paper.** The Queensland State Archives source title says "Silk", and a native crop shows woven fabric with loose threads along the edge. Its tone (#DAC797) was dropped from the yellowing ramp.
4. `foxing__foxed-brown-cover-rubbed-corners__flickr.jpg`: **material doubtful.** A native crop shows a pebbled leather grain (leather or leathercloth binding with blind-tooled fillets), and the source gives no material. Its dark specks are mould specks rather than rust-brown foxing.
5. `worn-edge__sheet-music-cover-edge-losses__flickr.jpg`: **digital composite.** The sheet-music artwork is blended over an unrelated expense-ledger grid, which reads the right way round, so it is not show-through. The sheet is cut out onto black with a white stroke halo along the whole outline.
6. `tape-residue__aged-sheet-with-two-old-tapes__flickr.jpg`: **realness doubtful.** It is from the same texture contributor as no. 5 and is cut out onto pure white. Its centre fine-grain SD of 0.82 is smoother than the 0.89 that got the contributor's other scan (2546732241) rejected, so the same rule applies.
7. `stain__coffee-drop-ring-macro__commons.jpg`: **substrate unknown.** Commons only says "Macro of a coffee ring", and no paper fibre is visible even at native resolution. Bright specular beads along the rim suggest a non-absorbent surface. The frame is also soft and strongly orange. Its "0.58x interior luma" figure was withdrawn from these notes.

**Relabelled or corrected (kept):**
- `crumpled__thermal-receipt-crumple-macro` was **renamed** `crumpled__dot-matrix-order-slip-crumple-macro__flickr.jpg`. A 1:1 crop shows dot-matrix ribbon printing with a red second colour, so this is plain bond roll paper, not thermal paper. The "thermal satin highlight" claim was removed.
- `faded__faded-albumen-print-rounded-corners` was **renamed** `faded__faded-albumen-stereoview-print__flickr.jpg`. The arched top is the original stereoview trim, not handling wear.
- **capture** changed: the business-card emboss and the 1929 postcard are now `photo-composite`. The 1991 letterhead tape is now `photo`: it was shot hand-held at an angle on a grey background, not scanned.
- **Descriptions fixed:**
  - Letter-fold panel size: measured 60-70 mm panels on a sheet of about 190 x 260 mm (0.164 mm/px from the scale bar), not 80 x 95 mm.
  - Dog-ear flap: it is blank and bright, with no mirrored show-through.
  - Regular "cockle waves": the waves were probably set in by a ribbed support (the source does not say) and are not typical cockle.
  - Ledger tide line: it bounds a darker, translucent wetted area and is not seen from the fore-edge.
  - Debossed dots: they show no directional shading.
  - Tea/coffee drawing: the stains were brushed on deliberately.
  - Coffee rings: about 45-60 mm on the book page; a 4-6 mm wicked band on the napkin, with measured ratios.
  - Sun-faded poster: photographed through a window, with street reflections.
  - Dime novel: dated 1924.
  - Lined list: lit by neutral light, not warm.
  - 2018 vs 2023 yellowing: caveat that the two scans may come from different scanners or settings.
  - Grease spots: grey-brown, not orange.
  - Penguin cover: its hairline scratches are now noted.
  - Spiral-notebook dye bleed: saturation caveat added.

---

## 1. Quantitative visual characteristics per subtopic

### Crumpled, then flattened
- **Facet scale depends on paper thickness and how hard it was crumpled:**
  - Loose crumple of 80 gsm copy paper: facets 10-40 mm, ridges 1-3 mm high after flattening (est., `crumpled__white-sheet-soft-crumple-folded-corner`).
  - Notebook paper: facets 15-50 mm. The 7.1 mm ruled lines kink at every facet edge, a cheap scale cue (see `05-folds-creases/crumpled__lined-notebook-reflattened__commons.jpg`; the copy that was here was a duplicate and has been removed).
  - Thin tissue or wrapping weight: facets 2-8 mm (`crumpled__thin-paper-dense-crumple-flatbed`).
  - Rendered at 0.1 mm/px, that is 20-400 px for copy paper and 20-80 px for tissue.
- **Contrast is all about light direction:**
  - Diffuse front light on white copy paper gives luma SD 8.5 (meas.); the crumple is almost invisible (facet shading about +-4% luma).
  - A flatbed scan (lamp from one side) gives luma SD 32 (meas.), with every crease a bright/dark line pair 0.3-1 mm wide.
  - Do not render crumple with a strong normal map under flat light. Keep it subtle unless the scene has a key light.
- **Ridge lines vs facets:** facets are near-planar with soft curvature. Energy concentrates in ridge lines that end in small "vertex" points where 3-5 ridges meet, typically 5-15 per 100 mm along a line (est.).
- **Small slips and printed paper:**
  - A tightly crumpled order slip (plain bond roll paper with dot-matrix print, not thermal) has sharp creases every 3-15 mm, with soft, broad matte highlights and no satin sheen (`crumpled__dot-matrix-order-slip-crumple-macro`). There is no real thermal-paper reference here, so any satin layer for thermal receipts is unverified.
  - Printed ink cracks on sharp creases to show the white base as 0.2-0.5 mm lines (`crumpled__printed-dots-ink-cracked-on-creases`). That card is dark blue (#041E53 meas.) with white cracks. Model it as a crease mask that lerps ink back to paper colour.

### Creased and folded
- **Reopened folds:**
  - A thin valley or ridge 0.5-1 mm wide (5-10 px), as a bright/dark pair whose orientation depends on the light.
  - On old letters a grey soiling band of 3-6 mm follows each fold; dirt collects on the exposed ridge. Measured on `creased__blue-letter-verso-fold-grid-scalebar` (1849, with 10 cm scale bar): panel paper #C0C4BC; the fold band is only about 5% darker (luma SD 6.2 over the sheet).
  - That sheet is about 190 x 260 mm, with fold panels about 60-70 mm wide (meas. against the 10 cm bar, 0.164 mm/px at the stored size).
- **Everyday notes:**
  - A legal pad folded in eighths gives a fold grid on canary paper, light-tone #E6DD95 (meas., `creased__yellow-legal-pad-fold-grid`).
  - A soft-creased list shows broad shading bands 5-20 mm wide with no hard line (`creased__lined-list-soft-creases-drips`). Model this with a low-frequency normal, not a line.
- **Photo prints crease differently:** the gelatin emulsion cracks into white hairlines 0.1-0.5 mm wide (exposed base) rather than shading softly (`creased__old-photo-cracked-emulsion-creases`).

### Dog-ears, curl and warp
- **Dog-ear:** on a paperback page the folded triangle has legs of about 10-12 mm. Dog-ears in use run 8-25 mm (est.). In `dog-ear__book-page-dog-ear-macro` the flap is blank margin, so no show-through is visible. Because it is tilted toward the light, it reads clearly brighter than the page; the fold edge is a crisp highlight, and the flap casts a soft shadow a few mm wide. On a printed area the flap would show the reverse side, mirrored, at show-through strength (not measured here).
- **Curl:**
  - Thin coated flyers rolled into tight curls of radius 15-30 mm (est., `curl__rolled-curling-flyers-stack`, mood-only).
  - A finished card stood up in the scene would only curl slightly: 1-5 mm corner lift over 100 mm (est.), with the curl axis parallel to the grain.
- **Warp and wave:**
  - The old dust jacket ripples along its edges with a wavelength of about 30-60 mm and amplitude of about 1-3 mm (est., `warp__old-dust-jacket-wavy-warped-edges`).
  - The ripple is visible mainly as a variation in specular sheen, light-tone #E8E6E4 with luma SD 16.8 (meas.).
  - Card warp from humidity (bowing) is usually a single low-frequency bend: 1-3 mm sag over 150 mm (est.).

### Cockle and wet paper
- **Drying cockle:**
  - Ordinary cockle is irregular. Handmade or watercolour sheets cockle into bumps of 2-10 mm (`cockle__raking-light-cockled-sheet`), which under raking light gives luma SD 32 (meas.).
  - `cockle__book-pages-regular-cockle-waves` (MNHS) shows an extreme, atypical case. A wet sheet dried into very regular parallel corrugations, about 10-15 mm apart if the sheet is letter size (est.), with a row of small dots on every crest. This points to a ribbed or corrugated support that set the shape; the source does not say. Do not use it as the default cockle wavelength. Fine-grain SD there is only 2.3 (meas.), so the relief is pure shading with no texture change.
- **Wet paper:**
  - Darker, more saturated and translucent. Wet newsprint lying on dark asphalt shows the ground and the reverse-side print through it (`wet__newspaper-disintegrating-on-ground`, `wet__wet-newspaper-on-tarmac`).
  - Estimated darkening is 25-40% luma on newsprint (est.).
  - Torn wet edges are soft and pulpy, with fibres 1-3 mm long and no crisp tear line.
- **Dye bleed:** water carries dyes into long gradients with sharper outer boundaries (`wet__spiral-notebook-water-damage-dye-bleed`). Marker ink blooms 5-20 mm into pale washes with darker edges (`wet__marker-ink-bleed-water-smear`).

### Tide lines and stains (water, coffee, grease, acid)
- **Tide lines:**
  - Irregular, lobed, roughly fractal boundaries. The line itself is 0.5-3 mm wide and darkest at the outer edge, with a quick fade inward over 1-3 mm.
  - On white paper the contrast is tiny away from the line. `stain__tide-line-stain-edge-white-paper` measures the paper in two regions as #B8AFA9 and #B8B1AB (meas.), the same within noise; the line itself is a warm brown about 15-25% darker (est.).
  - Overlapping wettings give a map-like network (`stain__tide-line-network-behind-glass`, `wet__sketchbook-water-damage-tide-lines`).
- **Coffee:**
  - Drops and splashes show the coffee-ring effect: a darker rim 0.5-1 mm wide and a mottled interior (`stain__coffee-stains-on-paper-sheet`, colour boosted, so use it for shape).
  - Cup rings on sized paper: roughly 45-60 mm across with sharp rims about 1.5-2.5 mm wide (est., `stain__coffee-rings-on-book-endpaper`). Rings are often partial arcs where the cup was tilted.
  - On a soft napkin the coffee wicks into a 4-6 mm band (est., `stain__coffee-ring-on-napkin`). Measured there: the ring band is 0.78-0.83x the napkin luma (#969184 to #8F897E on #ADB0B5), and inside the ring is 0.96x (#A8A8A7).
  - The earlier "0.58x drop interior" figure came from a coffee-drop macro on an unknown, probably non-paper surface. That file was removed and the figure withdrawn.
- **Tea/coffee patches:** 10-60 mm, paler centres and darker rims (`stain__tea-coffee-stains-on-drawing`, where the tea was brushed on deliberately but dried naturally).
- **Grease:**
  - Paper goes translucent rather than coloured: darker in reflected light, brighter if backlit, with soft edges and no rim (`stain__grease-translucency-paper-towel`).
  - Model grease as a mask that raises transmission and lowers diffuse albedo by about 20-30% (est.), with a slight warm tint.
- **Acid migration and acid burn:**
  - Large brown stains with structure from the backing: straight stripes from board slats (`stain__acid-migration-stripes-and-water-stain`), or wood grain and a knot (`yellowed__acid-burn-from-wood-backboard`).
  - These are low-contrast, broad colour shifts: luma SD 9.6 and 21.4 (meas.).

### Embossing, debossing and indentation
- **Depth:**
  - Letterpress bite is about 0.1-0.3 mm (est., `embossed__letterpress-bite-close`). Each letter has a darker rim and a micro-shadow about 0.1 mm on the light-facing side.
  - Blind deboss (no ink) is visible only through shading: luma SD 11-17 (meas.) on the three blind examples.
- **Dot pattern and foil:** `embossed__debossed-dots-with-foil` has dots of about 3 mm on a 5 mm pitch, titled "debossed" by the uploader. They read only as lighter, speckled sheen discs with no directional shading, so treat them as a sheen pattern, not a measured deboss. The foil next to them shows a sharp specular lobe, and the foil-stamped lettering is pressed in.
- **Pressed fingerprint:** a blind-debossed fingerprint on cotton card (`embossed__blind-debossed-fingerprint-cotton-card`). Ridges are about 0.45 mm apart and visible only under raking light.
  - This is the best proxy in the folder for **writing indentations**: pen pressure leaves grooves about 0.3-0.5 mm wide and 20-50 microns deep (est.). They are invisible in diffuse light and become a faint shaded trace in raking light.
- **Show-through:** a deep impression shows through on the back of thick card as a soft emboss (`embossed__blind-deboss-pattern-raking-light`). That file is a photo-composite: the card was cut out onto white with a digital drop shadow, so use the card face only.

### Scuffs, rubbing and abrasion
- **Edge and corner rub:** removes ink or coating, so dark printed stock goes lighter and fuzzy, in bands 1-4 mm wide along edges and larger at corners (`scuffed__black-paperback-cover-scuffs`). That cover's light-tone mean is #41484A (meas.), and the worn bands are 2-3x lighter.
- **Handling dirt:** low-contrast grey blotches 5-50 mm across (`scuffed__dirty-envelope-grime`, luma SD 13.9 meas.). Model it as a large-scale multiply of 0.9-0.97.
- **Insect grazing:** silverfish graze through the top coating in irregular patches, exposing lighter fibrous paper (`scuffed__silverfish-grazed-book-cover`). This looks like severe scuffing.
- **Kraft envelope wear:** fine crinkle plus flap fraying; light-tone #AA8D65 with luma SD 13.5 (meas., `scuffed__kraft-envelope-worn-crinkled`).

### Fingerprints, scratches, dust, lint and hair
- **Fingerprints:**
  - Ridge pitch about 0.4-0.5 mm, so at 0.1 mm/px the ridges are 4-5 px apart.
  - On matte paper, clean fingerprints are nearly invisible. Greasy or dirty ones show as a faint grey or translucent oval of 12-18 x 15-25 mm.
  - On glossy prints they should live in the **specular** channel only, as raised oily ridges catching reflections (est.). There is no reference for this in the folder: the glass-fingerprint proxy was removed because it is not paper.
- **Scratches on prints and coated card:** hairlines 0.1-0.3 mm wide and up to about 30 mm long, randomly oriented and mostly straight or slightly curved. They are visible mainly on dark areas and appear lighter than the image (`scratch__1930s-print-scratches-silvering`). The same print shows yellow foxing in the highlights. The black coated Penguin cover (`scuffed__black-paperback-cover-scuffs`) shows the same light hairlines on dark card.
- **Dust and lint:**
  - Specks of 0.2-2 mm and curly fibres of 1-5 mm (`dust__lint-and-dust-on-black-textured-card`; dark-card light-tone #574739, meas.).
  - Fibres read brighter than specks on dark stock and darker on white.
  - Density on a dusty dark surface is roughly 5-20 visible particles per cm² (est.).

### Fading (light damage)
- **Selective ink loss:** yellow and magenta fade first; cyan and black survive.
  - On the sun-faded poster only blue remains, light-tone #78A8C9 (meas., `faded__sun-faded-poster-cyan-survives`).
  - Magazines in a shop window go largely blue-cyan; the least-exposed covers keep some reds (`faded__sun-faded-magazines-shop-window`, mood-only).
- **Old chromogenic prints** do the opposite: the cyan dye goes, leaving orange-red, light-tone #C06B26 (meas., `faded__dye-faded-colour-print`).
- **Albumen and silver prints:** highlights turn warm yellow, contrast compresses and edges chip (`faded__faded-albumen-stereoview-print`). Its arched top is the original stereoview trim, not wear.
- **Border-only fading** (window-mat burn or sun on an exposed area) gives a hard boundary where something covered the paper. See the MNHS images and the shop-window example.

### Yellowing (age and acid)
Measured paper tones (light-tone mean, meas.) give an age ramp. Old paper is not uniformly yellow: folds, edges and areas exposed to light and air go first.

| File | Paper | Light-tone |
|---|---|---|
| `creased__blue-letter-verso-fold-grid-scalebar` | 1849 blue-grey writing paper | #C0C4BC |
| `yellowed__letter-verso-yellowed-fold-lines-scalebar` | 1882 squared writing paper | #E8D8AD |
| `yellowed__1929-postcard-wear` | postcard, about 1919 | #EED5B2 |
| `foxing__1940s-typed-letter-foxing` | 1940s office paper | #EEDFC3 |
| `yellowed__1933-newspaper-clipping-with-tear` | 1933 newsprint | #D0CABF |
| `worn-edge__old-letter-edge-staining-losses` | 1924 Nepali letter paper, stained | #CBA788 |
| `yellowed__slow-fire-brittle-book-pages` | acid-paper book (early 1900s) | #BCA268 |

(The researcher's rows for the silk "booklet cover" (#DAC797) and the doubtful taped sheet (#DCB983) were removed with those files.)

- **Short-term rate** (`yellowed__same-print-2018-vs-2023-comparison`): the same 1990 print scanned in 2018 and 2023. Blank-area chroma moves from #CBCCD2 to #FEF5D0 (meas.); blue minus red goes from +7 to -46. The exposure differs between scans, so use chroma, not luma. The scanner or its settings may also differ between the two dates, so treat this as a qualitative upper bound, not a calibrated rate.
- **Acid yellowing concentrates along folds and edges** (`yellowed__acid-yellowing-along-folds`): yellow bands 5-20 mm wide follow each fold line while the panel centres stay near white.

### Foxing and mould
- **Foxing:**
  - Rust-brown spots of 0.2-5 mm, often with a paler halo 1-2x the spot radius.
  - Density is highest near edges and the gutter (`foxing__foxing-on-book-edge`) and in clusters (`foxing__foxing-detail-page`, light-tone #E6CCBB and darkest-10% #D8BAA4 (meas.), a low-contrast warm shift).
  - On cartes-de-visite (64 x 100 mm) the specks are 0.2-1 mm (`foxing__carte-de-visite-foxing-specks`).
- **Mildew on coloured stock:** softer blotches of 2-15 mm (`foxing__mildew-foxing-blotches-blue-grey-sheet`; blue-grey paper #6E7588, luma SD only 6.8, meas.).
- **Mould:** black, clustered dots of 0.5-5 mm forming patches of several cm (`foxing__mould-spots-and-taped-edges`).
- **Colour calibration:** `foxing__foxing-spots-with-colour-chart` includes a Kodak colour-control strip for checking white balance. The acidic board in it measures #8A7355 (meas.).

### Worn edges and torn corners
- **Brittle or acid paper:** chips into small 1-5 mm losses along the edge (`worn-edge__dime-novel-chipped-brittle-edges`, which has the highest fine-grain SD in the set, 40, from halftone plus fibre).
- **Book corners:** wear through the cover to the board with soft, rounded fraying (`worn-edge__worn-book-corner`).
- **Rodent damage:** shows the layered, stepped edge of a stack of pages, each sheet's ragged edge throwing its own shadow under raking light (`worn-edge__rodent-nibbled-page-corner`).
- **Tears in everyday paper:**
  - Perforation tears leave tabs 2-4 mm deep (`torn-corner__notepad-page-perforation-tear`).
  - Spiral pages leave torn holes of about 4 mm on the binding edge (`torn-corner__spiral-page-ripped-holes`).
  - Soft paper tears show protruding fibres 0.5-2 mm long (`torn-corner__paper-towel-tear-fibres`).
- **White-core rule (as in 08):** torn coloured or printed stock shows a lighter, fuzzy band 0.3-1 mm wide at the tear. Tissue and towel tears are wider and fuzzier.

### Tape and sticker residue
- **Aged pressure-sensitive tape:**
  - Turns amber or olive-yellow. On the 1991 letterhead the tape reads #7C794E against paper #9A96A1 (meas.): per-channel ratio R 0.80, G 0.81, B 0.52. That file is a hand-held photo, not a scan.
  - In practice that is a multiply tint of about (0.8, 0.8, 0.5) plus a slight gloss loss.
  - The tape edge is a crisp straight line with a 0.2-0.5 mm darker adhesive bleed.
- **Old cellulose tape:** goes deeper amber and often detaches, leaving a yellow rectangle of adhesive stain (general knowledge, est.). The reference for this was removed as doubtful, so it is now a gap.
- **Masking tape:** ages to yellow-brown, and water staining wicks along its edge (`tape-residue__water-stained-sign-yellowed-masking-tape`).
- **Sticker residue:** removing a sticker tears off the paper face layer, leaving lighter fuzzy patches plus darker adhesive islands (`tape-residue__sticker-remains-torn-fibres`).

## 2. How the effects combine (ageing recipes)

| Preset | Deformation | Surface | Colour | Marks |
|---|---|---|---|---|
| **Handled, weeks** | 1-2 soft creases, slight corner curl (1-3 mm lift) | faint fingerprint ovals in the roughness/spec channel only | none | 0-1 small smudges |
| **Kept in a drawer, 1-5 years** | crisp fold lines if folded, minor edge waviness | light edge rub, a few dust specks | barely warmer: blue minus red shifts about -5 to -15 | maybe one tape piece, slightly yellow |
| **Shoebox, 20-40 years** | folds with 3-6 mm soiling bands, rounded corners | rubbed corners, fine scratches on photos | cream to straw: #EED5B2 to #E8D8AD range | foxing specks near edges, amber tape, faded magenta/yellow on prints |
| **Archive or attic, 80-150 years** | cockle, brittle chipped edges, edge losses | grazed patches, mould dots | straw to brown: #E8D8AD / #CBA788 to #BCA268 | tide lines, acid stripes, dense foxing |
| **Accident** | crumple (10-40 mm facets) or wet cockle (irregular 2-10 mm bumps) | darkened wet areas | dye bleed | coffee ring 45-80 mm, tide line |

Combination rules seen in the references:
- Damage concentrates at **edges, corners and folds**: yellowing, soiling, foxing and wear all have higher density within about 5-15 mm of an edge.
- Stains are **darker at their boundary** (coffee rim, tide line).
- Light damage has **hard boundaries** where something covered the sheet.

## 3. Implementation hints (WebGL / procedural)
- **Crumple:**
  - Use a height field from a Voronoi or Worley base with jittered ridge lines (F2 minus F1), plus slight per-cell planar tilt.
  - Cell size 10-40 mm for copy paper and 2-8 mm for tissue.
  - Bake the normal map at 0.1 mm/px. Scale normal strength by light grazing angle so diffuse scenes stay subtle (luma SD target about 8 under soft light, about 30 under a raking key).
- **Folds:** a 1D profile (valley or ridge) of width 0.5-1 mm, with a soiling band of 3-6 mm multiplied in for old paper. A crease mask also drives "ink crack" (lerp to paper white) on printed or dark stock.
- **Dog-ear and curl:** a mesh deformation. A dog-ear is a reflected triangle showing the back-face texture (mirrored reverse-side print where there is any). Because the flap faces the light differently, it gets its own shading: in the reference it is markedly brighter than the page. Curl is a cylindrical bend of radius 15-200 mm around an axis parallel to the grain.
- **Cockle and warp:** low-frequency displacement. Default to irregular fBm bumps (2-10 mm features, amplitude 0.5-2 mm, est.). An anisotropic sine (wavelength 10-15 mm) is only for the rare set-in corrugation case. Warp of 30-60 mm wavelength at edges is attenuated toward the centre.
- **Tide lines:**
  - Threshold a low-frequency noise field. Darken a narrow band just inside the threshold (smoothstep difference, 0.5-3 mm), with a slight lightening of the interior.
  - Union 2-4 thresholds for networks. Use warm brown (#B07850-ish over white, est.).
- **Coffee:** a cup ring of 45-80 mm with a 1.5-2.5 mm rim on sized paper, widening to a 4-6 mm band on soft tissue. Ring band luma is about 0.8x paper on a napkin (meas.), inside the ring about 0.95x. Drops are 5-15 mm with 0.5-1 mm rims (est.).
- **Foxing:**
  - Poisson-disc spots of 0.2-5 mm, density weighted by distance to edge or fold. Each spot is a dark core plus a halo of 1-2x radius at about 30% strength.
  - Colour rust-brown, around #A0704A at the core (est.).
- **Yellowing:** a multiply LUT ramp (white, then #EEDFC3, then #E8D8AD, then #CBA788, then #BCA268) driven by an age parameter, plus an edge/fold weight map (more yellowing within 5-20 mm of edges and folds) and light-exposure masks with hard boundaries.
- **Fading:** per-ink attenuation in CMY space. Yellow and magenta drop first for printed inks; for dye prints, cyan drops first.
- **Surface overlays for a glossy-print mode:** fingerprints and scratches go into the roughness/clearcoat channel, not albedo. Ridge pitch is 0.4-0.5 mm and scratches are 0.1-0.3 mm wide.
- **Dust and lint:** an instanced sprite layer (specks 0.2-2 mm, curly fibres 1-5 mm), brighter on dark stock and darker on light stock. This also feeds the "scanner" and "film" capture simulations (dust on the platen or negative).
- **Capture notes:** scanners light from one side, so relief shows as directional line pairs (`crumpled__thin-paper-dense-crumple-flatbed`). A "scanner" capture mode should not flatten relief to zero.

## 4. Image index

Capture: P = photo, S = scan, C = photo-composite. Use: GT = ground-truth, M = mood-only.

| # | File | Shows | Licence | Capture | Use |
|---|---|---|---|---|---|
| 1 | `crumpled__white-sheet-soft-crumple-folded-corner__flickr.jpg` | white sheet soft crumple folded corner | CC BY 2.0 | P | GT |
| 2 | `crumpled__dot-matrix-order-slip-crumple-macro__flickr.jpg` | dot matrix order slip crumple macro | CC BY-SA 2.0 | P | GT |
| 3 | `crumpled__thin-paper-dense-crumple-flatbed__flickr.jpg` | thin paper dense crumple flatbed | CC BY 2.0 | S | GT |
| 4 | `crumpled__printed-dots-ink-cracked-on-creases__commons.jpg` | printed dots ink cracked on creases | CC BY 2.0 | P | GT |
| 5 | `creased__yellow-legal-pad-fold-grid__flickr.jpg` | yellow legal pad fold grid | CC BY 2.0 | P | GT |
| 6 | `creased__lined-list-soft-creases-drips__flickr.jpg` | lined list soft creases drips | CC BY 2.0 | P | GT |
| 7 | `creased__blue-letter-verso-fold-grid-scalebar__commons.jpg` | blue letter verso fold grid scalebar | Public domain | S | GT |
| 8 | `creased__old-photo-cracked-emulsion-creases__flickr.jpg` | old photo cracked emulsion creases | CC BY 2.0 | S | GT |
| 9 | `dog-ear__book-page-dog-ear-macro__flickr.jpg` | book page dog ear macro | CC BY-SA 2.0 | P | GT |
| 10 | `curl__rolled-curling-flyers-stack__flickr.jpg` | rolled curling flyers stack | CC BY-NC 2.0 | P | M |
| 11 | `warp__old-dust-jacket-wavy-warped-edges__commons.jpg` | old dust jacket wavy warped edges | CC BY 2.0 | P | GT |
| 12 | `cockle__raking-light-cockled-sheet__flickr.jpg` | raking light cockled sheet | CC BY 2.0 | P | GT |
| 13 | `cockle__book-pages-regular-cockle-waves__commons.jpg` | book pages regular cockle waves | CC BY-SA 4.0 | P | GT |
| 14 | `cockle__weathered-sheet-severe-cockle__flickr.jpg` | weathered sheet severe cockle | CC BY-NC-SA 2.0 | P | M |
| 15 | `wet__spiral-notebook-water-damage-dye-bleed__flickr.jpg` | spiral notebook water damage dye bleed | CC BY 2.0 | P | GT |
| 16 | `wet__newspaper-disintegrating-on-ground__flickr.jpg` | newspaper disintegrating on ground | CC BY 2.0 | P | GT |
| 17 | `wet__wet-newspaper-on-tarmac__flickr.jpg` | wet newspaper on tarmac | CC BY 2.0 | P | GT |
| 18 | `wet__sketchbook-water-damage-tide-lines__flickr.jpg` | sketchbook water damage tide lines | CC BY-SA 2.0 | S | GT |
| 19 | `wet__marker-ink-bleed-water-smear__flickr.jpg` | marker ink bleed water smear | CC BY-SA 2.0 | P | GT |
| 20 | `wet__book-tide-line-band__commons.jpg` | book tide line band | CC BY-SA 4.0 | P | GT |
| 21 | `embossed__debossed-dots-with-foil__flickr.jpg` | debossed dots with foil | CC BY 2.0 | P | GT |
| 22 | `embossed__letterpress-bite-close__flickr.jpg` | letterpress bite close | CC BY 2.0 | P | GT |
| 23 | `embossed__blind-debossed-fingerprint-cotton-card__flickr.jpg` | blind debossed fingerprint cotton card | CC BY-NC-SA 2.0 | P | GT |
| 24 | `embossed__blind-deboss-pattern-raking-light__flickr.jpg` | blind deboss pattern raking light | CC BY-NC-SA 2.0 | C | GT |
| 25 | `scuffed__black-paperback-cover-scuffs__flickr.jpg` | black paperback cover scuffs | CC BY 2.0 | P | GT |
| 26 | `scuffed__dirty-envelope-grime__flickr.jpg` | dirty envelope grime | CC BY 2.0 | P | GT |
| 27 | `scuffed__silverfish-grazed-book-cover__commons.jpg` | silverfish grazed book cover | CC0 1.0 | P | GT |
| 28 | `scuffed__kraft-envelope-worn-crinkled__flickr.jpg` | kraft envelope worn crinkled | CC BY 2.0 | S | GT |
| 29 | `scratch__1930s-print-scratches-silvering__flickr.jpg` | 1930s print scratches silvering | CC BY-NC-SA 2.0 | S | GT |
| 30 | `dust__lint-and-dust-on-black-textured-card__flickr.jpg` | lint and dust on black textured card | CC BY 2.0 | P | GT |
| 31 | `stain__tea-coffee-stains-on-drawing__flickr.jpg` | tea coffee stains on drawing | CC BY-SA 2.0 | P | GT |
| 32 | `stain__coffee-rings-on-book-endpaper__flickr.jpg` | coffee rings on book endpaper | CC BY 2.0 | P | GT |
| 33 | `stain__tide-line-stain-edge-white-paper__flickr.jpg` | tide line stain edge white paper | CC BY 2.0 | P | GT |
| 34 | `stain__tide-line-network-behind-glass__flickr.jpg` | tide line network behind glass | CC BY-NC 2.0 | P | GT |
| 35 | `stain__grease-translucency-paper-towel__flickr.jpg` | grease translucency paper towel | CC BY 2.0 | P | GT |
| 36 | `stain__coffee-ring-on-napkin__commons.jpg` | coffee ring on napkin | CC BY-SA 3.0 | P | GT |
| 37 | `stain__coffee-stains-on-paper-sheet__commons.jpg` | coffee stains on paper sheet | CC BY-SA 2.0 | P | GT |
| 38 | `stain__stained-pink-book-cover__flickr.jpg` | stained pink book cover | CC BY 2.0 | P | GT |
| 39 | `stain__acid-migration-stripes-and-water-stain__commons.jpg` | acid migration stripes and water stain | CC BY-SA 4.0 | P | GT |
| 40 | `faded__sun-faded-poster-cyan-survives__flickr.jpg` | sun faded poster cyan survives | CC BY-SA 2.0 | P | GT |
| 41 | `faded__dye-faded-colour-print__flickr.jpg` | dye faded colour print | CC BY-NC 2.0 | S | GT |
| 42 | `faded__sun-faded-magazines-shop-window__flickr.jpg` | sun faded magazines shop window | CC BY-NC 2.0 | P | M |
| 43 | `faded__faded-albumen-stereoview-print__flickr.jpg` | faded albumen stereoview print | Public Domain Mark 1.0 | S | GT |
| 44 | `yellowed__old-envelopes-yellowed__flickr.jpg` | old envelopes yellowed | CC BY 2.0 | P | GT |
| 45 | `yellowed__1933-newspaper-clipping-with-tear__flickr.jpg` | 1933 newspaper clipping with tear | CC BY-NC-SA 2.0 | S | GT |
| 46 | `yellowed__same-print-2018-vs-2023-comparison__commons.jpg` | same print 2018 vs 2023 comparison | CC BY-SA 4.0 | C | GT |
| 47 | `yellowed__acid-yellowing-along-folds__commons.jpg` | acid yellowing along folds | CC BY 2.0 | P | GT |
| 48 | `yellowed__slow-fire-brittle-book-pages__commons.jpg` | slow fire brittle book pages | CC BY-SA 4.0 | P | GT |
| 49 | `yellowed__acid-burn-from-wood-backboard__commons.jpg` | acid burn from wood backboard | CC BY-SA 4.0 | P | GT |
| 50 | `yellowed__letter-verso-yellowed-fold-lines-scalebar__commons.jpg` | letter verso yellowed fold lines scalebar | Public domain | S | GT |
| 51 | `yellowed__1929-postcard-wear__flickr.jpg` | 1929 postcard wear | Public Domain Mark 1.0 | C | GT |
| 52 | `foxing__mildew-foxing-blotches-blue-grey-sheet__flickr.jpg` | mildew foxing blotches blue grey sheet | CC BY 2.0 | P | GT |
| 53 | `foxing__carte-de-visite-foxing-specks__flickr.jpg` | carte de visite foxing specks | Public Domain Mark 1.0 | S | GT |
| 54 | `foxing__foxing-on-book-edge__commons.jpg` | foxing on book edge | CC BY-SA 4.0 | P | GT |
| 55 | `foxing__foxing-detail-page__commons.jpg` | foxing detail page | Public domain | P | GT |
| 56 | `foxing__1940s-typed-letter-foxing__commons.jpg` | 1940s typed letter foxing | Public domain | S | GT |
| 57 | `foxing__foxing-spots-with-colour-chart__commons.jpg` | foxing spots with colour chart | CC BY-SA 4.0 | P | GT |
| 58 | `foxing__mould-spots-and-taped-edges__commons.jpg` | mould spots and taped edges | CC BY-SA 4.0 | P | GT |
| 59 | `worn-edge__dime-novel-chipped-brittle-edges__flickr.jpg` | dime novel chipped brittle edges | CC BY 2.0 | P | GT |
| 60 | `worn-edge__worn-book-corner__flickr.jpg` | worn book corner | CC BY-NC-SA 2.0 | P | GT |
| 61 | `worn-edge__rodent-nibbled-page-corner__commons.jpg` | rodent nibbled page corner | CC BY-SA 3.0 | P | GT |
| 62 | `worn-edge__silverfish-holes-in-pages__commons.jpg` | silverfish holes in pages | Attribution (free licence, attribution only) | P | GT |
| 63 | `worn-edge__old-letter-edge-staining-losses__commons.jpg` | old letter edge staining losses | CC0 1.0 | S | GT |
| 64 | `torn-corner__notepad-page-perforation-tear__flickr.jpg` | notepad page perforation tear | CC BY 2.0 | P | GT |
| 65 | `torn-corner__spiral-page-ripped-holes__flickr.jpg` | spiral page ripped holes | CC BY 2.0 | P | GT |
| 66 | `torn-corner__paper-towel-tear-fibres__commons.jpg` | paper towel tear fibres | CC BY-SA 4.0 | P | GT |
| 67 | `tape-residue__yellowed-tape-on-1991-letterhead__flickr.jpg` | yellowed tape on 1991 letterhead | CC BY-NC-SA 2.0 | P | GT |
| 68 | `tape-residue__sticker-remains-torn-fibres__flickr.jpg` | sticker remains torn fibres | CC BY 2.0 | P | GT |
| 69 | `tape-residue__water-stained-sign-yellowed-masking-tape__flickr.jpg` | water stained sign yellowed masking tape | CC BY 2.0 | P | GT |

## 5. Link-only references and rejected candidates
- **Openverse** (api.openverse.org) would broaden Flickr CC coverage, especially fingerprints on glossy photos and writing indentations. It was unusable this session because the anonymous quota was exhausted. Worth a retry with fresh quota.
- Commons categories browsed and judged useful for later top-ups: Category:Acid damage to paper artifacts (more MNHS documentation), Category:Damaged books, Category:Color fades of posters (mostly street scenes; too distant), Category:Paper textures (many free-texture uploads; check each for grading).
- The rejected candidates and the reasons are in the audit log at the top.

## 6. Gaps and open questions
- **Fingerprints on paper and glossy prints:** no good open-licence photo of a natural fingerprint or smudge on paper, or on a glossy photo print, was found. The only stand-in is the blind-debossed fingerprint on cotton card. The glass-fingerprint proxy was removed in verification because it is not paper.
- **Scratches on glossy prints:** only one old silver print (matte-ish) and the black coated Penguin cover are included. There is no modern glossy RC/inkjet print with scratches under a specular highlight.
- **Old cellulose tape:** no verified reference for amber, detached cellulose tape and its adhesive ghost; the only candidate was removed as doubtful. Pressure-sensitive and masking tape are covered.
- **Thermal paper:** no real crumpled thermal receipt; the former "thermal receipt" is a dot-matrix slip on bond paper.
- **Coffee drop on plain white paper:** no clean, neutral-light macro of a single dried drop on white office paper, so the drop rim-to-interior ratio is unmeasured. Use the napkin ring ratios or measure afresh.
- **Ordinary cockle at known scale:** the only regular-wave example is an atypical set-in corrugation. Irregular cockle is covered, but only under raking light, with no scale.
- **Dust:** only one dust/lint reference, on dark card. Hair on paper and dust on white or glossy paper are missing.
- **Curl and warp:** no clean, measurable photo of a single sheet or card with a curled corner, or a bowed card on a table. The curl reference is mood-only.
- **Glue cockle:** no example of wrinkling from wet glue (glue-stick ripples, wallpaper bubbles). Only water cockle is covered.
- **Writing indentations:** no raking-light photo of pen grooves on a notepad (the "indented writing" forensic look). The blind-deboss fingerprint is a proxy.
- **Eraser marks** (scuffed, lighter areas with graphite smear) are missing.
- **Measurement caveats:**
  - Several Flickr files are downscaled to 1024 px (Flickr `_b`), which limits fine-grain measurement.
  - Hex values carry each photographer's white balance. Only the MNHS colour-chart image allows a true white-balance check.
