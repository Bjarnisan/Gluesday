# Christmas light interiors: lighting reference notes

This folder has 74 images (76 before independent verification; see the verifier section of the audit log), all listed in `manifest.json` with title, source page, image URL, license, author, `capture` and `realism_use`. Every file is a **real photograph** (`capture: "photo"` for all 74). There are no 3D renders, mock-ups, AI images or illustrations. 70 files are tagged `ground-truth` (usable for measuring light) and 4 are `mood-only` (heavily processed or extreme white balance).

- **Sources:** Flickr (64) and Wikimedia Commons (10).
- **Licences:**
  - CC BY 2.0: 20
  - CC BY-SA 2.0/3.0/4.0: 20
  - CC BY-NC-SA 2.0: 11
  - CC BY-NC 2.0: 8
  - CC BY-NC-ND 2.0: 8
  - CC BY-ND 2.0: 4
  - CC0: 2
  - Public Domain Mark: 1
- **ND images (12):** for internal reference only. Do not modify or redistribute them; the manifest licence string says so.

Purpose: to calibrate the **Render environment** presets. That means key and fill colour, light direction, contrast, how uneven the light is across a card, and how "white" paper ends up looking in a believable warm Christmas photo. The target look is "warm but believable, paper white still reads as white-ish".

**Scale convention:** an A6 card (148 x 105 mm) rendered 1500 px wide is about 0.1 mm/px. "Across the card" below means across about 150 mm.

**Measured vs estimated:**
- Values marked "(meas.)" were measured on the files in this folder with a small script:
  - Each image is downsampled to 320 px wide and decoded from sRGB to linear light.
  - It records linear-luma percentiles p5/p50/p95/p99, and contrast in stops as log2 of the percentile ratios.
  - It records left-half vs right-half and top-half vs bottom-half mean linear luminance, in stops.
  - It records the mean colour of hand-picked patches on white or neutral surfaces (tablecloth, plates, paper, white walls, snow).
- Values marked "(est.)" were judged by eye.
- **"Apparent CCT" is not the colour temperature of the lamp.** It is the McCamy CCT of the mean colour of a neutral surface as it appears in the final JPEG, after the camera's white balance and tone curve. That is exactly what our renderer has to output, so it is the useful number. Linear R/B is given too, because apparent CCT gets unreliable below ~2000 K and above ~10000 K. Physical lamp CCTs (tungsten ~2700 K, candle ~1850 K and so on) are textbook values (est.).

### Audit log
- **Search:**
  - 58 Flickr search queries (EN plus a few DE/NO/SV/NL) and 15 Commons searches.
  - About 1,018 candidate rows; 562 previewed at 320 px on contact sheets.
  - 121 downloaded at up to 1024 px (Flickr `_b`) or as a Commons thumbnail of at most 1920 px; 76 kept.
- **File checks:**
  - Every kept file has JPEG magic bytes, is over 15 KB and under 8 MB, has a long side of 1920 px or less, and opens in System.Drawing.
  - One Commons file (`fairy-light-bokeh__coloured-tree-defocused`) came back 1920x2880 and was re-fetched at 1280x1920.
- **Realism check:** every kept image was viewed at reduced size and as a 1:1 pixel crop (256-300 px). All show real capture artefacts: sensor and chroma noise in the shadows, JPEG block structure, lens blur, motion blur or diffraction.
- **Rejected as not real photographs:**
  - Second Life renders found by the "cosy christmas" searches: several by user cajsa.lilliehook ("'Tis the Season", "Untitled"); the "LOTD" series (fl39244740032, fl27516308719); "Cosy Cottage Corner" (fl49205150877); fl23941843695.
  - "Christmas Morning!-HSS" (fl53417200316) looks AI-generated or painted.
  - fl53955007179 is a painting.
  - fl2048721030 is a painted card illustration.
- **Rejected for quality or redundancy:**
  - HDR tone-mapping halos or flattening: fl3134034438 "My Christmas", fl24249918517, fl5294879462.
  - Watermark: fl6654907093, fl5283940051.
  - Near-duplicates: fl337201852 (pair of fl337201844); fl17967538784 and fl5356090667 (breakfast pair, both dropped); fl8132371786 / fl44084093015 (jar lights); julbord pair fl2214758789 / fl5291202897.
  - Star-filter gimmick: fl3129100592.
  - Bounce-flash gadget demo: fl2219228374.
  - Outdoor-only bokeh: Commons "ChristmasLights-bokeh", "Christmas lights rain"; fl343320811.
- **Flagged and kept as `mood-only` (researcher, 4; one later removed by the verifier):**
  - `living-room-evening__fireplace-tree-very-warm` (extreme orange compact-camera WB).
  - `living-room-evening__tree-fire-candles-dark` (photographer's white border, saturated).
  - `snowy-window__snowy-forest-window-dark-room` (vignetted and saturated).
  - `snowy-window__dining-room-spring-snow` (flash fill or exposure blend). Removed in verification, see below.
- **Sources not usable:**
  - Openverse: the anonymous search quota was used up (HTTP 429, retry-after about 19 h). No API account was created.
  - Unsplash: the API is behind a bot wall.
  - Pexels: returns 403 (Cloudflare).
  - Neither bot wall was bypassed. Two Unsplash CC0 images reached us through their Commons copies.
  - The Commons API and upload servers were heavily rate-limited (429, retry-after about 28 s). One original download kept failing and was replaced by its 960 px thumbnail (`snowy-window__tree-bokeh-snowy-window`).
- **De-duplication:** checked against the 603 source-page and image URLs in the manifests of folders 01-13. There was no overlap.
- **Count:** 76 at hand-over (74 after verification), inside the 50-80 target.
- **Subtopic sizes:**
  - Thin: snowy daylight (4 after verification); cards on display (only 1). See section 6.
  - Large: string-light reflections, desk lamps, christmas-morning (7), evening rooms (6).

### Independent verification (second pass)
An independent verifier re-checked all 76 files handed over by the researcher.

- **Method:**
  - Magic bytes, size and decoding: all 76 were JPEGs between 38 KB and 880 KB, at most 1920 px on the long side, and all decoded in System.Drawing. All manifest fields were present, file names matched subtopics, and there were no duplicate entries.
  - Every image was viewed on 560 px contact sheets and as a 300 px 1:1 crop of its most detailed area. About 20 images were also viewed in full at 1024 px, with extra 1:1 crops of suspicious areas.
  - Duplicates:
    - source_page and image_url were normalised to Flickr photo IDs and Commons file names, and compared with every other manifest in `references/` (681 keys). There was no overlap.
    - A 256-bit dHash was compared within the folder and against every image in folders 01-13 and 21. The closest pair differed by 46 of 256 bits, so there are no visual near-duplicates.
  - Licences: each Flickr source page was fetched serially with the project User-Agent, and its creativecommons.org licence link was compared with the manifest. The Commons API (extmetadata) was queried for the 10 Commons files, with backoff on 429.
    - All 76 licences matched the manifest: 66 Flickr and 10 Commons, including PDM 1.0 and CC0 1.0.
    - Commons authors matched as well.
  - Spot re-measurements of the researcher's patches reproduced their numbers within a few RGB units, for example:
    - white damask cloth #CEA772 / #E1B98F, against the researcher's #CBA46F / #E1B88D;
    - Biltmore cloth R/B 4.2-5.8;
    - the dining-room door #895F34.
- **Removed (2 files; both moved to the verifier's scratch folder, not into any other reference folder):**
  - `living-room-evening__tree-paper-lamp-blue-window__flickr.jpg` (fl4170571545, CC BY-NC-ND). It is an HDR tone-mapped merge, and the researcher's own rule rejected HDR images. Signs:
    - gritty local contrast on the leather armchair;
    - glow halos around the door frame and the sconce;
    - the night view through the door glass fully detailed, which a single exposure would not give.
    - Its "fairly even fill (+0.4/+0.4 stops, p95/p5 5.6)" and the window value #77768A came from the tone mapping, not from the light. It was a main reference for the Cosy evening preset; that row now uses `golden-lamps-window-tv` instead.
  - `snowy-window__dining-room-spring-snow__flickr.jpg` (fl8589723129, CC BY-NC).
    - It has a visible watermark, "Photos by Beau Considine", at the bottom left. The researcher rejected watermarked files elsewhere (fl6654907093, fl5283940051).
    - It was already `mood-only` as a probable flash or exposure blend, and its 3.6-stop room/window ratio was not a single exposure. It added nothing measurable.
- **Relabelled:**
  - `living-room-evening__dark-room-tree-lit` was renamed `christmas-morning__tree-lights-dim-daylight-room__flickr.jpg` and moved to subtopic christmas-morning. It is a daytime photo, not evening: daylight comes from a curtained window at the right edge (#C8E2E0, ~7400 K) and from a back-room window (~6000 K), and that daylight, not the tree, lights the sofa. The description was rewritten.
  - `christmas-morning__tree-gifts-bay-window` went from ground-truth to **mood-only**. It has a filter/preset look: faded blacks with a magenta split tone and heavy corner vignetting. Its +3-stop gradient, >16-stop range and "cool shadows" are partly processing.
- **Descriptions corrected (facts that were wrong):**
  - `snowy-window__kitchen-table-snowy-windows`: the "tungsten-lit wall #62411D" patch was the oak cupboard. The walls are mint-teal and stay cool (R/B 0.55-0.72). There is no tungsten-vs-snow contrast in this photo. Section 1.14 is fixed to match.
  - `cards-display__cards-mantel-fairy-lights`:
    - the fairy lights are neutral/cool-white LEDs (#EBEEE3, R/B 1.07-1.28), not warm-white;
    - the cards are square (~140-150 mm) and not all of birds (robin, hare, bird with flowers);
    - the card's white border was measured at #C8C0B2 (R/B 1.3).
  - `desk-lamp-night__tiffany-lamp-floor-pool`: the hard circular edge on the floor is the shadow of the round table top, not the lamp pool. The real shade cut-off is the bright line along the wainscot rail.
  - `desk-lamp-night__island-of-light-reading`: the key light is a small low desk lamp, not something of candle height. Object shadows are hard. The page reads near-neutral #AEACA6, not warm. The island is about the size of the table (~0.8-1 m), not 400 mm.
  - `living-room-evening__shaded-lamps-dusk-windows`: one pleated hanging lamp plus its reflection in the mirror, not two table lamps.
  - `string-lights-reflections__nativity-glossy-table`: the table colour is uncertain; it is probably a pale gloss surface tinted by the bulb, not red lacquer. A blue light source is also present.
  - `christmas-morning__miniature-room-hard-sun`: the figures are Playmobil, ~70-75 mm tall, not 30-60 mm.
- **Caveats added (kept as they were):**
  - `living-room-evening__blue-hour-lamps-window`: heavy noise reduction and glow, probably boosted saturation. Its R/B 0.16 is an upper bound.
  - `christmas-table-evening__colonial-candle-lanterns`: some local-contrast processing.
  - `desk-lamp-night__book-page-under-lamp`: part of the amber comes from the yellow plastic shade, and the photographer added an orange frame.
  - `kitchen-table-snowy-windows`: has a small credit line.
  - `fireplace__mantel-lamps-stockings`: an incidental commercial film poster is in frame.
- **Checked and kept without change:** the other 61 files. The restaurant photo, whose Flickr caption reads like marketing copy, was looked at specifically. The signage is legible and consistent, there is a ceiling CCTV dome, and the noise and bokeh are real, so it is a real camera capture.

---

## 1. Quantitative observations per subtopic

### 1.0 The key finding: how "white" reads under each kind of light (meas.)

| Situation | Surface | Mean sRGB | Apparent CCT | Linear R/B | File |
|---|---|---|---|---|---|
| Overcast daylight, neutral | white plates, top-down | #F8F8F5 / #C0C0C1 | ~6400 K | 1.0 | daylight-table__top-down-place-settings |
| Overcast daylight, neutral | placemat in window light | #E7E4E1 | ~6200 K | 1.07 | kitchen-morning__window-light-placemats |
| Snow light | snow outside window | #A6A6A4 | ~6400 K | 1.02 | snowy-window__snow-piled-dining-windows |
| Daylight, slightly cool | white tulip table | #EAF0F9 | ~7100 K | 0.88 | kitchen-morning__white-dining-nook-windows |
| Skylight from small window | white linen, window side | #767F83 | ~7700 K | 0.76 | daylight-table__museum-white-linen-window |
| Daylight, camera balanced for lamp | white wall | #97AAD0 | ~12000 K | 0.49 | desk-lamp-night__lamp-vs-daylight-wall |
| **Warm but white (target)** | wall lit by lamp | #C8B28A | ~4700 K | 1.9 | living-room-evening__blue-hour-lamps-window |
| **Warm but white (target)** | card-display wall | #B19F8B | ~4900 K | 1.7 | cards-display__cards-mantel-fairy-lights |
| **Warm but white (target)** | white mantel paint | #B1987D | ~4400 K | 2.1 | fireplace__mantel-lamps-stockings |
| **Warm but white (target)** | damask tablecloth | #E1B88D / #CBA46F | 3700-4000 K | 2.7-3.7 | christmas-table-evening__white-cloth-tungsten-candle |
| **Warm but white (target)** | wall between two lamps | #F5D08F | ~4000 K | 3.2 | fireplace__mantel-lamps-stockings |
| Warm limit (reads orange) | tablecloth near tree | #F0B679 / #E1A163 | 3000-3400 K | 4.3-5.9 | christmas-table-evening__white-cloth-tree-lights |
| Too amber | book page under lamp | #FDB543 | ~2800 K | 13-17 | desk-lamp-night__book-page-under-lamp |
| Way too amber | lampshade, daylight WB | #BB5708 | ~1800 K | >100 | living-room-evening__shaded-lamps-dusk-windows |

**Rule of thumb:**
- Key-lit paper should render at **linear R/B 1.7 to 3.5** (apparent ~3800-4900 K). In linear RGB relative to white, that is roughly (1, 0.82, 0.60) for mild warmth to (1, 0.64, 0.35) for strong warmth.
- Above R/B ~5 white paper starts to read as orange or yellow paper. Above ~10 it reads amber.
- Most photos with the "cosy but real" feel sit at R/B 2-4 on their whitest lit surface.
- This matches a camera that corrects roughly half to two-thirds of a 2700 K tungsten cast (est.).

### 1.1 Fill colour is not "cool shadow" indoors (meas.)
- **Tungsten rooms:** dim, bounce-lit areas are **more** saturated warm than the key-lit areas, not cooler. Examples:
  - `blue-hour-lamps-window`: lamp-lit wall R/B 1.9 vs far wall R/B 32.
  - `pendant-candles-dusk-window`: shade R/B ~1 vs walls R/B 65-100.
  - `mantel-lamps-stockings`: R/B 3.2 near the lamps vs 6.5 in the corner.
  - `candles-table-ambient`: R/B 3.8 vs 6.4.
  - Cause: each bounce off cream or wood walls multiplies the warm tint, and the camera's tone curve adds saturation at low levels.
  - Renderer: ambient/fill tint should be warmer and more saturated than the key (e.g. key (1, 0.74, 0.48), fill (1, 0.6, 0.3)), at -2 to -3 stops.
- **Daylight rooms:** shade lit by a wooden floor or table also goes warm.
  - `sun-patch-chair-wall`: sun R/B 1.0, shade R/B 6.1.
  - `sun-patch-vase-table`: sun R/B 2.6, shade R/B 4.6.
  - Shade near a window, lit by sky, goes cool: museum linen near the window ~7700 K.
- **Cool fill only comes from windows (or LEDs):**
  - Blue-hour window glass in a warm-balanced frame: R/B 0.16 (deep blue #363989; processed file, so treat it as an upper bound). The former second example (#77768A) was from an HDR file removed in verification.
  - Daylight-WB frame: #9DAAB6 (~9700 K).
  - Cool-white LED tree lights read blue-violet (#423462) beside tungsten.
  - Coloured LED tree plus a dusk window gives a purple cast to the whole room (xy 0.33/0.25).

### 1.2 Living room, evening (6 files)
- **Key:** 1-3 shaded lamps at 0.6-1.6 m height (est.), plus the tree; sometimes a fire. Physical CCT ~2700-3000 K (est.).
- **Scene contrast p95/p5 (meas.):** 6.2-12.9 stops, median ~7.8. Bright windows or lamps vs black corners.
- **Left/right unevenness (meas.):** 0.1-1.7 stops (median ~0.85): lamps are on one side.
- **Top/bottom (meas.):** usually +0.5 to +2.4 stops top-brighter (median ~1). The floor and lower furniture are 1-2 stops below wall height, because lamps sit high and shades throw light up and down.
- **Tree as a source:** large, soft, low output. Its light dies within ~1.5-2 m (est.). In the daytime tree room (`christmas-morning__tree-lights-dim-daylight-room`) the median linear luminance is only ~0.018 (meas.), even with dull window light helping.
- **Lamp cones on walls:** soft-edged up and down cones from drum or conical shades. Sconces make hard elliptical hotspots.
- **Across a card on a coffee table:** about 0.1-0.3 stops (est.). The room-scale unevenness hardly shows at card scale, except near a candle or lamp.

### 1.3 Christmas morning daylight (7 files)
- **Key:** a window behind or beside the tree, usually overcast (~5100-7400 K apparent on window glass or curtains).
- **Backlit compositions** are extreme (meas.):
  - Window to curtain: 3.3 stops.
  - Window to presents under the tree: ~6.5 stops.
  - Bay window to floor: +3 stops top/bottom, p95/p5 >16 stops. This one is from the now mood-only `tree-gifts-bay-window`, whose vignette and filter exaggerate it, so treat it as an upper bound.
- **Mixed daylight plus lamps:** whites read ~4500 K (meas., `aftermath-wrapping-floor`). Wood floors read strongly orange (R/B ~13).
- **Dull daylight plus tree lights** (`tree-lights-dim-daylight-room`): white cushions away from the tree stay neutral (R/B ~1.25), while wood near the tree reads orange (R/B ~13). Weak window light, not the tree, sets the colour of everything more than ~2 m from the tree.
- **Miniature set in hard sun** (`miniature-room-hard-sun`, toy figures 30-60 mm tall, est.):
  - Sun patch vs shade: 1.8 stops (meas.).
  - Crisp shadows with ~1 mm penumbra per 100 mm of occluder distance (sun ~0.5 deg, est.).
  - Warm floor bounce.
  - The closest real analogue to our tabletop paper scene in sun.

### 1.4 Fireplace (5 files)
- **Firelight:** physical ~1800-2000 K (est.). Stone or brick right next to the fire reads #A25A39, R/B ~5 (meas.).
- **Reach:** usable light about 1 m from the hearth (est.). Beyond that the room falls to near-black: stone 7+ stops below the overcast window in `historic-cabin-fire-window` (meas.).
- **Fire as the only source** (`fire-only-key-light`): median linear 0.003 and p99/p50 ~6 stops (meas.). Far too dark for a readable card.
- **Flame and ember colour:** near-white core, orange-yellow body, magenta-red embers (`grate-fire-brick-glow`).
- **Flicker:** not measurable from stills. Use about ±0.2-0.4 stop at 1-5 Hz with slow drift (est.).
- **Mantel with lamps** (`mantel-lamps-stockings`):
  - Wall between the lamps is 2.1 stops brighter than the wall corner.
  - Mantel top is 1.7 stops brighter than the mantel leg near the floor.
  - All meas.
- **Coloured mini lights on the mantel:** produce diffraction stars (aperture blades) and small coloured pools on brick.

### 1.5 Candlelight close up (5 files)
- **Flame source:** ~10 x 20 mm. Physical CCT ~1850 K. Rendered flame cores clip to white with a yellow-orange halo.
- **Falloff:** roughly inverse-square.
  - The pool on a table drops 3+ stops within ~150-250 mm of the candle (est., `jar-candles-glossy-table`).
  - Tealight cups light only ~50-80 mm of cloth around them (est.).
- **Glass holders:** make caustic rings and tinted light (pink glass gives a pink pool).
- **Wax is translucent:** red pillars glow from inside near the flame, with subsurface scatter ~10-20 mm deep (est.).
- **Mixed CCT:** candles with a window behind (`advent-candles-window-mixed`) give warm local glow plus cool window highlights on the same gold baubles.
- **Across a card** with a candle 200-300 mm away: 1-2 stops (est.). This is the only preset where in-card unevenness should be dramatic.

### 1.6 Christmas table, evening (7 files)
- **White tablecloth under tungsten:** #CBA46F-#E1B88D (R/B 2.7-3.7), the target. Near a big tree: #E1A163-#F0B679 (R/B 4.3-5.9), the warm limit. All meas.
- **Across ~0.5 m of tablecloth:** only 0.3 stops variation (meas.) when lit by a room lamp, tree or chandelier.
- **Overhead pendant:** gives a 1.5-2 stop hotspot on the table centre (est.). Walls are 3-5 stops below the shade (meas.).
- **Candle-only tables:** median linear 0.004-0.005, p99/p50 7.5 stops (meas.). Very dark: atmospheric but unreadable.
- **Glossy dark wood:** reflects flames as vertical streaks ~3-5x the flame length (est.), slightly blurred.

### 1.7 Daylight table (5 files)
- **Overcast window light on white:**
  - Neutral to slightly cool: 6200-8000 K apparent, R/B 0.72-1.07 (meas.).
  - On a camera whose auto-WB was pulled by warm wood, plates go slightly blue (#DBECF6).
- **Gradient away from a window (meas.):**
  - 0.8 stops over the length of a dining table (`white-cloth-crackers-window`).
  - 1.8 stops over ~1 m for a small farmhouse window (`museum-white-linen-window`), i.e. about 0.25 stop across a card.
  - The far side also warms (apparent 7700 K to ~5900 K, and down to 3600 K where room light takes over).
- **Shadows:** soft; penumbra ~10-20 mm for objects 20-50 mm tall (est.).
- **Sun on a table:** hard shadows and caustics from glasses (`luncheon-window-orange-cloth`). Coloured bounce from a red cloth onto a white napkin (#6F3B33, meas.).

### 1.8 Gifts and wrapping (5 files)
- **Kraft paper in direct low sun** goes almost white (#FEFCF6, clipped). In shade the same paper is #A38054, at least 2 stops down (meas.). Don't treat kraft as one fixed brown: its look depends heavily on light.
- **Crumpled kraft under soft window light:** facets vary ~1-1.5 stops (est.).
- **Printed wrapping paper in daylight:** stays saturated, with a slight sheen at grazing angles.
- **Metallic foil:** sharp specular wrinkles.
- **High-ISO noise reference:** `under-tree-high-iso` (tree-lit, compact camera). Grain ~1-2 px, chroma blotches ~4-8 px at 1024 px width (est.), strong orange cast (R/B ~12). Useful for a "phone/compact at night" camera option.

### 1.9 Cards on display (1 file)
- Three square printed cards (~140-150 mm, est.) standing on a mantel with a string of small LED fairy lights, under warm room light.
- Low contrast: p99/p50 1.3 stops. The wall top is 1.25 stops brighter than the shelf front (meas.).
- Wall #B19F8B to #B6A491 (~4900 K, R/B ~1.65, meas.): warm but white.
- The card's white border reads #C8C0B2 (R/B 1.3, ~5600 K, verifier meas.). Printed card white under warm room light stays close to neutral, even a little less warm than the painted wall.
- **Mixed CCT:** the LEDs are neutral/cool white. Their halos on the shelf read #EBEEE3 to #E9E8D1 (R/B 1.07-1.28, ~5700-6200 K, meas.) against the ~4900 K wall. Each one makes a small bright pool on the shelf, 20-40 mm across (est.).
- Several overlapping soft card shadows on the wall (more than one ceiling source): penumbra ~10-30 mm (est.).

### 1.10 Fairy-light bokeh (7 files)
- **Disc size:** 2-15 % of frame width depending on defocus.
  - Discs are mostly uniform with **slightly brighter rims** (onion rings or edge brightening in some).
  - They turn into **cat-eye** shapes toward the frame edges (optical vignetting).
  - Overlapping discs **add up** (additive blending).
- **In-focus bulbs:** clip to white cores with a glow or bloom halo ~2-3x the bulb size (est.). Warm-white minis read amber-white (frame R/B 10-23, meas.).
- **Lens-specific shapes:** mirror lens gives donut/ring bokeh (`mirror-lens-donut`). Small apertures give diffraction stars (`fireplace__stockings-coloured-lights`).
- **Against bright snow light:** warm bokeh reads saturated orange (`snowy-window__tree-bokeh-snowy-window`).

### 1.11 String lights and reflections (8 files)
- **Semi-gloss tabletops** (laminate, lacquer, varnished wood): each bulb becomes a vertical streak, 5-10x longer than wide (est.).
- **Mirror-like gloss** (lacquer, glass): a nearly undistorted reflection almost as bright as the source (`nativity-glossy-table`).
- **Window glass at night:** reflects interior lights roughly 3-4 stops dimmer than the bulbs (est.).
- **Mirror baubles:** compress a whole room, windows included, into a small highlight pattern.
- **Bulbs along a wall:** each makes a scalloped pool of ~50-100 mm radius (est.).
- **Sheer curtain plus fairy lights:** a glow transmitted through thin fabric, a useful analogue for light through thin paper.

### 1.12 Desk lamp at night (7 files)
- **Pool shape:** a shaded or clip lamp makes a defined pool with a sharp-ish cut-off edge.
  - Tiffany lamp: the shade rim makes a sharp bright line along the wainscot rail, and the stained glass throws saturated yellow light up the walls.
  - The big dark disc on that floor is the table top's shadow, ~6 stops below the lit floor around it (verifier meas.). It is not the lamp pool. A table under a lamp casts a large soft-edged shadow directly below it.
- **Falloff:**
  - Single lamp across ~1 m of desk: 2.5 stops left-to-right (meas., `study-desk-papers`).
  - Two lamps on a wall: 3 stops darker halfway between them (meas.).
  - Brightness roughly halves every ~150-200 mm along the wall (est.).
- **Surroundings:** 5-9 stops below the pool.
  - LED desk lamp in a dark room: median linear 0.0003, p99/p50 9 stops (meas.).
  - Reading island (`island-of-light-reading`): about the size of the table (~0.8-1 m, est.), with ~50-100 mm edge falloff into black.
    - A small low desk lamp gives hard object shadows, penumbra only a few mm (est.).
    - The page reads near-neutral #AEACA6 (R/B 1.1, verifier meas.), so that lamp is neutral-white.
- **Colour:** paper under an uncorrected clip lamp with a yellow plastic shade reads #FDB543 (R/B 11-17, too amber). Part of that comes from the shade tint, so a bare tungsten bulb would be somewhat less amber. LED desk lamps read cool (R/B 0.8).
- **Lamp balanced, daylight in the room** (`lamp-vs-daylight-wall`): the lamp-lit wall is neutral #BEBEB7 and the daylight wall is blue #97AAD0. This is the inverse of the blue-hour case.

### 1.13 Kitchen table, morning (7 files)
- **Low sun through a window:** hard window-bar shadow pattern on the table.
  - Sun/shade 2.3 stops on wood (meas.).
  - Up to more than 4.3 stops on a white wall (meas., clipped).
  - Penumbra ~5-10 mm at ~300 mm from the occluder (est.).
- **Overcast morning:** neutral whites (#E7E4E1 placemat, ~6200 K) and low contrast.
- **Backlit breakfast toward bright water:** top +2.4 stops, rim lights on glass, a white cup in shade reads mid-grey.
- **Fresnel sheen:** a laminate table reflects the window as a large soft sheen that brightens strongly at grazing angles (+3.2 stops top vs bottom).
- **Newsprint:** reads mid-grey (#484844 lit, #34322D in shade; meas.). It is never white.

### 1.14 Snowy window (4 files)
- **Snow light:** neutral white (#A6A6A4 to #F5F5F6, ~6400-6500 K, R/B ~1.0; meas.).
- **Interior:** ~4 stops below the snow-lit window in single exposures (meas.: 3.9 stops in `snow-piled-dining-windows`; ~4 in the mood-only `snowy-forest-window-dark-room`).
- **Directionality:** strongly one-sided, cool, very soft. There is almost no shadow edge.
- **Materials keep their own colour under snow light** (`kitchen-table-snowy-windows`, verifier meas.):
  - mint walls stay cool (R/B 0.55-0.72);
  - maple table #BA9874 (R/B 2.8);
  - oak cupboard deep orange-brown.
  - An earlier note here called the cupboard a "tungsten-lit wall". That was wrong: this photo shows no tungsten-vs-snow contrast.
- **Warm tree lights in front of snow:** read orange-amber.

---

## 2. Variation and what to model

- **Two white-balance extremes exist in real photos:**
  - Camera balanced for tungsten: window deep blue, lamp-lit whites near neutral.
  - Camera on daylight: whole room orange, window pale.
  - Our "warm but believable" target sits between them: whites at R/B 2-4.
- **Fill colour depends on what the room is made of** (warm walls and wood give warmer fill), not only on the light.
- **Unevenness:**
  - Room scale: 0.5-2.5 stops.
  - Card scale: 0.1-0.3 stops for room light and overcast daylight; 0.3-1 stop for a desk lamp; 1-2 stops for a candle.
  - Don't put more than ~0.5 stop of gradient across the card unless the preset is candle or desk lamp.
- **Scene contrast:**
  - Daylight table / overcast: p95/p5 4.8-8.8 stops.
  - Evening room: 6.2-13 stops.
  - Candle or desk-lamp-only scenes: 9-16 stops.
  - A rendered card scene needs the card itself in roughly the top 2 stops.
- **Camera rendering also varies:**
  - Noise at high ISO.
  - Bloom around bulbs.
  - Bokeh shape and cat-eye.
  - Diffraction stars.
  - Clipped highlights on windows (common: 2-15 % of pixels clip in daylight shots).

## 3. Preset suggestions for the Render environment tab

All tints are linear-RGB multipliers relative to neutral (1,1,1). "Paper white" is the target sRGB value of a white card at normal exposure. Levels are relative to the key. Values are derived from the measurements above (est.).

| Preset | Key light | Fill / ambient | Across-card gradient | Shadow softness | Paper white target | Main refs |
|---|---|---|---|---|---|---|
| Cosy evening (lamps) | shaded lamp, upper left at ~45 deg, (1, 0.74, 0.48) | warm (1, 0.60, 0.30) at -2 to -2.5 stops | 0.2-0.4 stop | medium soft (lamp shade ~300 mm wide at ~0.6-1 m) | ~#EDD2AC (R/B ~2.5) | blue-hour-lamps-window, golden-lamps-window-tv, white-cloth-tungsten-candle |
| Tree lights | many small warm points behind/side, (1, 0.70, 0.40) | (1, 0.55, 0.28) at -3 stops | 0.3 stop + local glints | soft overall; tiny specular glints | ~#E6C79A | tree-lights-dim-daylight-room, white-cloth-tree-lights, cards-mantel-fairy-lights (its LEDs are cool-white: use it for pool size and shadows, not for tint) |
| Candlelight | point ~200-300 mm away, low, (1, 0.62, 0.28), flicker ±0.3 stop | (1, 0.50, 0.22) at -4 stops | 1-2 stops (inverse-square) | fairly hard | ~#E8BC80 (keep R/B < 5) | jar-candles-glossy-table, candles-table-ambient, dinner-by-candlelight |
| Fireside | large low side source, (1, 0.55, 0.25), flicker ±0.3 stop at 1-5 Hz | (1, 0.55, 0.30) at -3 stops | 0.5-1 stop | soft | ~#E8B880 | mantel-lamps-stockings, historic-cabin-fire-window |
| Blue hour (mixed) | lamp as Cosy evening | window from opposite side, (0.55, 0.65, 1.0) at -1.5 to -2.5 stops | 0.3 stop + colour gradient warm to cool | medium | lit side ~#EBD3B0, shadow side bluish grey | blue-hour-lamps-window, tree-led-lights-blue-blinds, pendant-candles-dusk-window |
| Snowy daylight | large soft window light from one side, (0.95, 0.98, 1.0) | cool bounce (0.9, 0.95, 1.0) at -1.5 stops | ~0.25-0.3 stop (1.8 stops/m) | very soft | ~#EEF0F0 | museum-white-linen-window, snow-piled-dining-windows, tree-bokeh-snowy-window |
| Winter morning sun | hard sun through window, (1, 0.93, 0.82), window-bar shadow pattern | warm wood bounce (1, 0.75, 0.50) at -2.5 to -4 stops | step edges, not a gradient | hard (~1 mm penumbra per 100 mm) | sun ~#FBF8F2, shade ~#8A7860 | sun-patch-vase-table, sun-patch-chair-wall, kraft-gift-raking-sun, miniature-room-hard-sun |
| Kitchen morning (overcast) | soft window, (1, 1, 1) | neutral, -1.5 stops | 0.2 stop | soft | ~#E7E4E1 | window-light-placemats, white-dining-nook-windows |
| Desk lamp at night | spot with shade cut-off, pool radius ~200-400 mm, (1, 0.75, 0.50) or LED (0.92, 0.96, 1.0) | very low, -5 stops | 0.3-1 stop | medium-hard edge of pool | ~#EFD2A8 | study-desk-papers, tiffany-lamp-floor-pool, two-lamps-laptop |

## 4. Implementation hints (WebGL / procedural)

- **Two stages for colour.** Light the scene in linear space with physical-ish tints, then apply a **camera white-balance gain** that only partly corrects: e.g. `wb = mix(vec3(1), 1.0/keyTint, 0.5..0.7)`. That reproduces "warm but white" naturally, and blue-hour windows go blue for free.
- **Ambient/fill tint** should be a separate parameter, warmer and more saturated than the key in tungsten presets. Cool fill only comes from window presets.
- **Unevenness:**
  - Model it as a large-scale light falloff: linear gradient plus a radial pool for lamps and candles. Inverse-square for candles: `I ~ 1/(d^2 + r0^2)` with r0 ~ 20 mm.
  - Keep it separate from lens vignetting (which the camera presets in folder 21 may add).
- **Lamp pools:** a spotlight cone with a smooth edge (5-15 % of the radius), plus a weak spill outside the cone at -3 to -4 stops.
- **Hard sun:** project a window-bar cookie texture. Penumbra width = occluder distance x 0.0093 (0.53 deg).
- **Bokeh background layer:** disc sprites with additive blending.
  - Radius proportional to defocus; a 2-8 % rim brightening.
  - Cat-eye clipping toward the frame edges.
  - Optional donut kernel (mirror lens) and star kernel (aperture blades) as camera options.
- **Bulbs and flames:** clip to white cores; add bloom (Gaussian, radius 2-3x the core) tinted with the source colour.
- **Glossy surfaces:** reflections of point lights stretched vertically 3-10x. Card paper stays matte; foil and glossy cards get window- or lamp-shaped highlights.
- **Exposure:** aim the key-lit paper at sRGB ~0.85-0.93 (225-238). Let only lights, windows and flames clip.

## 5. Image index

### living-room-evening (6)
| File | What it shows |
|---|---|
| living-room-evening__blue-hour-lamps-window__flickr.jpg | lamps + gas fire, deep-blue dusk windows, tungsten-balanced camera; processed (NC-ND) |
| living-room-evening__shaded-lamps-dusk-windows__flickr.jpg | same idea with daylight WB: everything orange, sky pale; one hanging lamp + its mirror image (BY) |
| living-room-evening__tree-led-lights-blue-blinds__flickr.jpg | cool LED tree vs warm string, blue blinds (BY) |
| living-room-evening__fireplace-tree-very-warm__flickr.jpg | mood-only: extreme orange compact-camera look (NC) |
| living-room-evening__tree-fire-candles-dark__flickr.jpg | mood-only: tree, fire and candles, white border (NC-ND) |
| living-room-evening__golden-lamps-window-tv__flickr.jpg | two lamps, mini-lights, TV glow, gold drapes (BY) |

### christmas-morning (7)
| File | What it shows |
|---|---|
| christmas-morning__predawn-multicolour-tree-purple-cast__flickr.jpg | coloured LED tree + pre-dawn window: purple cast, lights mirrored in glass (NC-SA) |
| christmas-morning__aftermath-wrapping-floor__flickr.jpg | torn wrapping paper on the floor, daylight + paper star lamp (BY) |
| christmas-morning__tree-backlit-curtained-window__flickr.jpg | tree against a bright window, presents in silhouette (NC-SA) |
| christmas-morning__tree-gifts-bay-window__flickr.jpg | mood-only: bay window, tree and gifts; filter/vignette look (NC) |
| christmas-morning__tree-lights-dim-daylight-room__flickr.jpg | low-key tree room on a dull day: tree lights + weak window light (NC-SA) |
| christmas-morning__miniature-room-hard-sun__flickr.jpg | Playmobil figures in a dolls'-house room in hard sun: tabletop-scale ground truth (BY-SA) |
| christmas-morning__baubles-tealights-tree-bokeh__commons.jpg | painted baubles, red tealights, tree bokeh (BY) |

### fireplace (5)
| File | What it shows |
|---|---|
| fireplace__mantel-lamps-stockings__flickr.jpg | white mantel, two lamps, felt stockings, fire (NC-SA) |
| fireplace__stockings-coloured-lights__flickr.jpg | stockings, coloured mini-lights with diffraction stars, fire (BY-SA) |
| fireplace__historic-cabin-fire-window__flickr.jpg | 1850s hearth fire vs overcast window (PDM) |
| fireplace__fire-only-key-light__flickr.jpg | fire as the only light, two glasses (BY) |
| fireplace__grate-fire-brick-glow__commons.jpg | grate fire close-up, ember colour, noise (BY) |

### candlelight (5)
| File | What it shows |
|---|---|
| candlelight__candles-table-ambient__flickr.jpg | candelabra + tealight bowls + room light (NC) |
| candlelight__jar-candles-glossy-table__flickr.jpg | jar candles, glossy-table reflections, falloff (NC) |
| candlelight__tealight-glasses-on-cloth__flickr.jpg | tealight glasses, caustics on woven cloth (NC-SA) |
| candlelight__advent-candles-red__commons.jpg | red advent candles, wax translucency (BY-SA) |
| candlelight__advent-candles-window-mixed__flickr.jpg | candles + window light on gold baubles (BY-SA) |

### christmas-table-evening (7)
| File | What it shows |
|---|---|
| christmas-table-evening__dinner-by-candlelight__flickr.jpg | single-candle dinner table, extreme falloff (BY-SA) |
| christmas-table-evening__colonial-candle-lanterns__flickr.jpg | historic room lit by candles and lanterns only (BY-SA) |
| christmas-table-evening__pendant-candles-dusk-window__flickr.jpg | white pendant over a long table, orange walls (BY) |
| christmas-table-evening__white-cloth-tungsten-candle__flickr.jpg | white damask under tungsten: the "warm but white" reference (BY) |
| christmas-table-evening__white-cloth-tree-lights__flickr.jpg | white cloth beside a big tree: the warm limit (NC-SA) |
| christmas-table-evening__dining-room-chandelier-dark-doors__commons.jpg | formal table, chandelier light, dark French doors (BY-SA) |
| christmas-table-evening__glossy-table-candle-reflections__commons.jpg | flame streaks in a varnished table, a printed card (BY-SA) |

### daylight-table (5)
| File | What it shows |
|---|---|
| daylight-table__long-table-crackers-window__flickr.jpg | Christmas-day lunch table, conservatory light (BY-SA) |
| daylight-table__white-cloth-crackers-window__flickr.jpg | white cloth in front of a big window, falloff and warming (BY-ND) |
| daylight-table__top-down-place-settings__flickr.jpg | top-down, neutral white plates, leaf name cards (BY) |
| daylight-table__museum-white-linen-window__commons.jpg | linen under a single small window, 1.8 stops/m (BY-SA) |
| daylight-table__luncheon-window-orange-cloth__flickr.jpg | sun patches, caustics, coloured bounce (NC) |

### gifts-wrapping (5)
| File | What it shows |
|---|---|
| gifts-wrapping__printed-paper-gifts-daylight__flickr.jpg | printed-paper gifts, bright even daylight (BY) |
| gifts-wrapping__kraft-gift-raking-sun__flickr.jpg | kraft parcel in raking sun stripes, tag (NC-ND) |
| gifts-wrapping__kraft-crumpled-gifts__flickr.jpg | crumpled kraft parcels in soft window light (NC) |
| gifts-wrapping__under-tree-high-iso__flickr.jpg | tree-lit gifts, heavy high-ISO noise (BY) |
| gifts-wrapping__torn-paper-foil-heap__flickr.jpg | opened paper and foil wrapping (BY) |

### cards-display (1)
| File | What it shows |
|---|---|
| cards-display__cards-mantel-fairy-lights__flickr.jpg | square cards standing on a mantel, cool-white LED fairy lights vs warm room light (BY-SA) |

### fairy-light-bokeh (7)
| File | What it shows |
|---|---|
| fairy-light-bokeh__warm-discs-cat-eye__flickr.jpg | warm discs, cat-eye toward edges (BY-SA) |
| fairy-light-bokeh__overlapping-discs-warm-cool__flickr.jpg | large overlapping amber discs + one blue (BY) |
| fairy-light-bokeh__wire-lights-focus-falloff__flickr.jpg | wire micro-LEDs, focus to defocus (NC) |
| fairy-light-bokeh__wire-string-in-focus__flickr.jpg | in-focus mini-light string on a dark floor (NC) |
| fairy-light-bokeh__pine-lights-bokeh-bg__commons.jpg | lights in pine branches, bokeh behind (BY-SA) |
| fairy-light-bokeh__mirror-lens-donut__commons.jpg | donut bokeh from a mirror lens (BY-SA) |
| fairy-light-bokeh__coloured-tree-defocused__commons.jpg | fully defocused multicolour tree (CC0) |

### string-lights-reflections (8)
| File | What it shows |
|---|---|
| string-lights-reflections__icicle-lights-window-glass__flickr.jpg | icicle lights in a window, glass reflections (BY) |
| string-lights-reflections__diner-tabletop-coloured__flickr.jpg | coloured streaks on a laminate table, 600 px (NC-ND) |
| string-lights-reflections__candle-glossy-table-night__flickr.jpg | candle and globe lights in a glossy table (NC-SA) |
| string-lights-reflections__nativity-glossy-table__flickr.jpg | bulb mirrored in a high-gloss table top (BY-SA) |
| string-lights-reflections__red-bauble-room-reflection__flickr.jpg | mirror bauble reflecting a room (BY) |
| string-lights-reflections__restaurant-window-lights__flickr.jpg | light curtains outside a window, glass reflections (BY-SA) |
| string-lights-reflections__curtain-lights-sheer-fabric__flickr.jpg | fairy lights on sheer curtains (BY) |
| string-lights-reflections__brick-wall-light-pools__flickr.jpg | scalloped light pools on brick (BY-ND) |

### desk-lamp-night (7)
| File | What it shows |
|---|---|
| desk-lamp-night__two-lamps-laptop__flickr.jpg | two lamps, wall falloff, dusk wall (BY) |
| desk-lamp-night__tiffany-lamp-floor-pool__flickr.jpg | Tiffany lamp: shade cut-off line on the wall, table-top shadow disc on the floor (NC-SA) |
| desk-lamp-night__book-page-under-lamp__flickr.jpg | amber paper page under a yellow-shaded clip lamp (NC-ND) |
| desk-lamp-night__study-desk-papers__flickr.jpg | desk lamp over books and papers, 2.5 stops/m (NC-SA) |
| desk-lamp-night__lamp-vs-daylight-wall__flickr.jpg | lamp-balanced camera: daylight wall reads blue (BY-SA) |
| desk-lamp-night__dark-room-desk-pool__flickr.jpg | cool LED desk lamp in a dark room (BY-SA) |
| desk-lamp-night__island-of-light-reading__flickr.jpg | table-sized island of neutral lamp light in darkness, hard object shadows (NC-SA) |

### kitchen-morning (7)
| File | What it shows |
|---|---|
| kitchen-morning__window-light-placemats__flickr.jpg | February window light, white placemat (BY-ND) |
| kitchen-morning__sun-patch-vase-table__flickr.jpg | window-bar sun pattern on a table (BY-ND) |
| kitchen-morning__white-dining-nook-windows__flickr.jpg | bright overcast nook, white table reads cool (NC-ND) |
| kitchen-morning__window-sheen-wood-table__flickr.jpg | Fresnel window sheen on a laminate table (BY) |
| kitchen-morning__newspaper-window-light__flickr.jpg | newsprint in soft morning light (NC-SA) |
| kitchen-morning__backlit-breakfast-sea__flickr.jpg | backlit breakfast table (CC0) |
| kitchen-morning__sun-patch-chair-wall__flickr.jpg | hard sun patch on a white wall, >4.3 stops sun/shade (NC-ND) |

### snowy-window (4)
| File | What it shows |
|---|---|
| snowy-window__tree-bokeh-snowy-window__commons.jpg | tree bokeh against a snowy window (BY-SA) |
| snowy-window__snowy-forest-window-dark-room__flickr.jpg | mood-only: processed snowy view from a dark room (NC-ND) |
| snowy-window__snow-piled-dining-windows__flickr.jpg | snow piled against windows, one-sided cool light (BY) |
| snowy-window__kitchen-table-snowy-windows__flickr.jpg | snow-plastered bay, teal walls and wood keep their own colours (BY-SA) |

## 6. Gaps and open questions
- **Christmas cards on a table in situ:** only one good open-licence photo (cards on a mantel). Searches for "christmas cards on table", "writing christmas cards" and "christmas card on table" returned mostly product shots or illustrations. Worth a later search on Geograph or museum collections.
- **Snowy daylight onto a table:** only 4 images after verification, and one is mood-only. There is no clean photo of a white sheet of paper on a table next to a snowy window, and no clean photo of warm tungsten and snow light together.
- **No measured flicker data** for candles or fire (stills only). The ±0.3 stop at 1-5 Hz is an estimate.
- **Openverse, Unsplash and Pexels were not reachable** (quota or bot walls). A later run with an Openverse API key (created by the user) would widen the pool, especially for CC0 interiors.
- **Apparent CCTs come from JPEGs with unknown camera processing.** They describe how photos look, not what the lamps emitted. For physically based tinting, use the textbook lamp CCTs plus the partial white-balance model in section 4.
- **Could be added later:** a grey card or white sheet photographed under each preset light (lamp, candle, tree, window, snow) by the user. That would give clean ground truth with known paper.
