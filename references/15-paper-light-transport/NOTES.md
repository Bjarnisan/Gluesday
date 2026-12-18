# Paper light transport (translucency, backlight, show-through): reference notes

This folder has 44 images (50 collected, 6 removed by the independent verifier; see the audit log). All are listed in `manifest.json` with title, description, source page, image URL, license, author, `capture` and `realism_use`. All of them come from Wikimedia Commons and are openly licensed:

| License | Images |
|---|---|
| CC BY-SA 2.0 / 3.0 / 4.0 | 27 |
| Public domain | 6 |
| CC BY 2.0 / 2.5 / 4.0 | 8 |
| CC0 | 3 |

Openverse, Flickr and Unsplash could not be used this round (see the audit log).

**Every image is a real photograph or scan of real paper.** There are no renders, mockups, synthetic "paper textures", AI images or vector art.

- `capture`:
  - 40 are `photo`.
  - 3 are `scan` (flat collection digitisations): `show-through__thin-letter-paper-scan-reverse-writing` and the two `show-through__astronomy-transparency-*` files.
  - 1 is `photo-composite`: `lantern-lampshade__unryu-lampshade-fibres-lit-vs-unlit`. It is three real photos side by side.
- `realism_use`:
  - 43 are `ground-truth`.
  - 1 is `mood-only`: `lantern-lampshade__andon-lamp-tatami-room`.
- Calibrate the material model on the ground-truth images, preferably the lightbox and plain-sheet shots in sections 1.1 to 1.4. Use the night-time lantern photos for colour and look, not for absolute levels: the camera's auto-exposure and white balance move them a lot.

**Scale convention:** same as `08-paper-types`. A finished A6 card (148 x 105 mm) rendered 1500 px wide is about **0.1 mm per px**.

**Value markers:**
- **(meas.)** Measured on the files with a System.Drawing script (by the researcher, or by the verifier where marked):
  - mean sRGB hex over a patch
  - "linY" is the mean linear-light luminance (sRGB decoded, Rec.709 weights, 0..1)
  - "SD" is the 8-bit luma standard deviation over the patch
- **(est.)** Judged by eye.
- **(lit.)** Typical paper-physics values from general knowledge (paper optics, Kubelka-Munk, opacity standards), not taken from these images. Treat them as starting points.

Photo exposure and white balance are unknown for almost every image. Ratios measured *inside one photo* are far more reliable than absolute levels.

**Images that moved to folder 14.** Four of the strongest transmitted-light references (the backlit A4 bond sheet, two laid sheets on a lightbox, and the hexagon-watermark washi) were collected by both this folder and `14-paper-macro-textures` at the same time. Folder 14 keeps them, so they were removed here (see the audit log). The measurements taken on them are still quoted below and point to the folder-14 copies:
- `../14-paper-macro-textures/transmitted-light__a4-bond-watermarks-backlit__commons.jpg`
- `../14-paper-macro-textures/transmitted-light__laid-chain-lines-pale-watermark__commons.jpg` (the chain-line profile)
- `../14-paper-macro-textures/transmitted-light__laid-chain-lines-crowned-watermark__commons.jpg` (the yellowed crowned-lion sheet)
- `../14-paper-macro-textures/transmitted-light__washi-hexagon-watermark__commons.jpg`

### Audit log (researcher's quality pass)

**Checks**
- Every file was checked: JPEG magic bytes, 15 KB < size < 8 MB, and it opens in System.Drawing.
- Every kept image was viewed at reduced size and in at least one 1:1 crop at full resolution to confirm real fibres, sensor noise and JPEG behaviour.
- Downloads were Commons thumbnails, 960 to 1920 px on the long side.
- Requests used the agreed User-Agent and were made serially with pauses, with backoff on HTTP 429.

**Duplicate check**
- Every image_url and source_page was compared with the manifests of folders 01 to 13 (603 entries). Nothing kept duplicates an earlier folder.
- Near-duplicates inside this folder were removed (see below).

**Rejected after inspection**
- **Papel picado (Aguascalientes series, Commons 124997079/080/083/084/085, plus a university set):** the 1:1 crops show plastic film (glossy, uniform, no fibres), not tissue paper. Rejected. This matters: many "papel picado" photos online are polyethylene.
- **Thai "paper" umbrellas (71811939):** the weave looks like cotton fabric.
- **Not real photos or not usable:**
  - Shoji "Yukimi" photo (92937717): a digital Droste spiral.
  - Kamifusen balloon (84507800): heavy HDR and oversharpening.
  - Sky lantern (40604906): has a copyright watermark burned in.
  - "Translucent sheet" (4474610): a digital diagram or composite.
  - Paper angels (121445386): the black background looks masked.
  - 47055255: a composite, and unlit.
- **Not backlit or off-topic:**
  - hanji fans (204917967/964): front-lit
  - carbon paper (10074258)
  - ORGEL lamp (40832508)
  - coffee filters
  - xuan paper
  - glassine envelope items
  - printed tracing-paper sets carrying names or watermarks (same policy as folder 08)
- **Near-duplicates or too small:**
  - Baking-paper set: kept 84789792; dropped 84789793.
  - Daderot laid series: dropped 31742986 because it repeats 31742987.
  - Kerala star: kept 64743613; dropped 18789310, the same star.
  - Paper-art series: kept 40608138; dropped 40608181.
  - Star lantern 144665210 was too small in frame.
  - 185512809 was only 500 px.
- **Candidates looked at but not kept:**
  - Advent "Adventslicht" (1482346) is frosted glass, not paper.
  - Herrnhut star shop (37295054): mixed plastic and paper stars, not identifiable.
  - Blue star over a street (5617571): material unclear.
  - Newspaper diary scans (157913380): no visible show-through.
  - Wrinkled paper ball (92544159): the background is crushed to black (shadow side #030303, meas.), so it cannot be used for shading levels.

**Provenance notes**
- **`show-through__letter-backlit-reverse-script-watermark-text`:**
  - Commons names the letter writer as "Artist". The photo was made and uploaded by Bernd Schwabe in Hannover ("Scan vom Original"; EXIF: Nikon D5100). It is plainly a photo: gloved hands hold the sheet against a window.
  - It is tagged public domain on Commons, which covers faithful reproductions of a 2D public-domain document. The manifest records this.
  - It has high-contrast processing (blacks are clipped).
- **`watermark-laid__britannia-watermark-blue-laid-closeup`:** author is unknown, tagged PD; Commons credit: found in an old strawboard at the National Herbarium of Victoria (MEL).
- **`show-through__invoice-held-to-window-mirrored-letterhead`:** phone-sharpened, with halo edges.

**Sources that were unavailable**
- The Openverse anonymous search quota was used up: `x-ratelimit-available-anon_search = 0`, with retry-after of about 18 h.
- The Unsplash napi endpoint returned 401.
- Commons full-text search often answered `cirrussearch-too-busy-error`, so discovery leaned on category listings: Watermarks, Laid paper, Paper lanterns, Lampshades, Wagasa, Shoji, St. Martin lanterns, Christmas stars, Onionskin, Kirigami, Paper sculptures and others.
- With better access, Flickr CC and Unsplash would probably give more "plain sheet against a window" shots.

### Audit log (independent verification pass, 2026-12-18)

**What was checked, for all 50 delivered images**
- File validity: JPEG magic bytes and end-of-image marker, size between 15 KB and 8 MB, opens in System.Drawing, dimensions recorded. All 50 passed.
- Realness: every image was viewed on contact sheets at reduced size, and every image in a 448 px crop at 1:1 (more crops for doubtful ones). All 50 are real photographs or scans; none is a render, mockup, synthetic texture or AI image.
- Licence, author and description: every Commons file page was re-read through the Commons API (agreed User-Agent, serial requests with pauses, retry on HTTP 429). Every licence is allowed and matches the manifest. The Commons descriptions corrected several materials and one false "same sheet" claim (see below).
- Duplicates: image_url and source_page were compared with every other manifest (folders 01 to 21), and a 64-bit difference hash (dHash) was compared with every image in those folders. Flagged pairs at 7 to 8 bits (greaseproof sheet vs a dog-eared book page and vs a burnt book; Britannia watermark vs a notebook; two-up sheet vs dusty black card) were checked by eye and are unrelated. The astronomy pair (5 bits) is the intended front-lit vs backlit pair.

**Removed (6).** The files were moved out of the project to the verifier's scratch folder, not shipped.
- **Duplicates of `14-paper-macro-textures` (4).** Both folders were filled at the same time and took the same Commons files. Folder 14's verifier kept its copies and flagged the overlap, so this later-numbered folder gives way. The measurements are kept in section 1 with links to the folder-14 copies.
  - `backlit-sheet__a4-bond-formation-cloudiness-watermarks` = `Linen_Bank_A4_backlit_watermarks.jpg` (dHash distance 0 to the folder-14 file).
  - `watermark-laid__chain-line-shadows-laid-lines-lightbox` = Daderot `DSC00508`.
  - `watermark-laid__crown-lion-watermark-yellowed-sheet` = Daderot `DSC00505`.
  - `watermark-laid__washi-hex-thin-line-watermark` = `Shiroishi_Washi_Hex_Watermarked.JPG`.
- **`lantern-lampshade__perforated-advent-star-window` (`Adventsstjärna.jpg`): the material cannot be identified as paper, and the image contradicts its description.** The description said the paper glows a warm amber. Measured on the star faces between the holes: median luma about 28/255 (p10 9), against 250+ in the holes (verifier, meas.). So the faces are essentially opaque (dark card or, quite possibly, metal; Commons only says "Christmas stars, window lamps"). This is the same standard the researcher applied to the Herrnhut shop and the blue street star.
- **`crease-shading__red-origami-star-saturated-shadows` (`Baroque_Star_by_Me`): not a translucency reference.** The Commons description says it is folded from Stardream, a metallic/pearlescent coated paper. The lit vs shaded saturation difference that was measured on it mixes the metallic sheen on lit facets with interreflection between red facets. It is not light passing through thin paper. It is also origami art rather than plain paper. Its numbers were taken out of section 1.10 and hint 8.

**Descriptions and labels corrected (12)**
- `show-through__astronomy-transparency-backlit` and `-front-lit-pair`: they are **two different copies** of the same print (David Rumsey collection vs Wellcome Collection), not "the same sheet". The glowing Moon, Sun and Earth are **holes cut in the card and backed with tissue paper** (David Rumsey catalogue), not "thinned or varnished" paper. `capture` changed from `photo` to `scan` (flat collection digitisations). The front-lit file's author now credits the reproduction to the Wellcome Collection.
- `paper-screen__shoji-unryu-shadows-patches`: the "0.54 per added layer" figure could not be reproduced. Verifier medians (linY): unryu panes 0.25 to 0.29, a few plain panes 0.41 (the brightest about 0.8), small glued repair squares 0.04 to 0.06. The photo does not show whether the darker panes have an extra layer or only a different paper. The description and section 1.4 now give a range instead of a per-layer constant.
- `watermark-laid__two-up-sheet-fold-line-lightbox`: the fold is not "lighter on one side and darker on the other". The verifier's column-averaged profile shows a thin **dark** line about 4 px (about 1 mm) wide, luma 156 against 172, i.e. about 20% lower linear transmission. Description and section 1.2 fixed.
- `show-through__thin-letter-paper-scan-reverse-writing`: reflected show-through is stronger than the estimated 10 to 20%. Verifier, meas.: paper luma 228, ghost strokes 190 to 200, front strokes 40 to 130, so the ghosts keep about 20 to 35% of the front contrast. Description, section 1.3 and hint 4 fixed.
- `stacked-layers__glassine-sandwich-papers-against-sky`: the packet is propped on a rock and **front/side-lit by the sun**, not "held up against the sky". Commons files it as wax paper and gives the size (14 x 9.5 x 1 cm). The file name was kept.
- `show-through__magazine-cutouts-on-window-pumpkin`: the white pumpkin is **wax paper** (Commons description), not plain white paper.
- `lantern-lampshade__papier-mache-tissue-globes-cutouts`: the globes are made of **toilet paper** (Commons: "papel de baño"); the stars are glitter-foam stickers.
- `folded-glow__bascetta-star-lit-overlaps`: the star is pink **Transparentpapier** (vellum/tracing paper), 30 squares of 20 cm, about 30 cm across (Commons). The lighting is mixed: room light plus the lamp inside.
- `folded-glow__origami-tealight-inner-glow`: "red LED" was a guess; the description now says an LED tea light whose colour depends on the LED and the phone's white balance.
- `backlit-sheet__white-handmade-sheet-lightbox-cloudy-formation`: the watermark is a crown over a fleur-de-lis (Commons categories), and laid lines are clearly visible.
- `backlit-sheet__white-handmade-sheet-lightbox-cloudy-formation` and `watermark-laid__two-up-sheet-fold-line-lightbox`: licence recorded as CC0 1.0 for the photograph (Commons tags CC-Zero and PD-Mark), with the depicted sheet public domain. This matches how folder 14 records the same photographer's series.
- `lantern-lampshade__andon-sign-calligraphy-hotspot`: the "pink-red tint" is a red and violet ink wash painted on the paper; it is noted that the file is a 960 px thumbnail of a 1280 x 960 original.

**Spot checks that held up:** the trace-roll trend (verifier patches: outer #A65A08, middle #832101, core #2E0601 — darker and redder with every layer, as stated), the tissue-lantern overlaps, the chochin rib and falloff descriptions, the oiled-paper descriptions, and the licences and authors of all remaining files.

**Count:** 44, below the 50 to 80 target. The thinnest subtopics are now backlit plain sheets (1 here, plus 4 in folder 14), curled sheets (1) and crease shading (2). See section 5.

---

## 1. Quantitative observations per subtopic

### 1.1 Backlit sheets: glow and formation ("cloudiness")
Files:
- `backlit-sheet__white-handmade-sheet-lightbox-cloudy-formation`
- the margins of the laid and show-through files
- in folder 14: `transmitted-light__a4-bond-watermarks-backlit` (the A4 bond numbers below were measured on the same Commons file)

**Paper is a strong scatterer with very little absorption.**
- Office paper at 80 gsm is about 0.1 mm thick. The scattering mean free path in it is roughly 10 to 30 µm (lit.), so light scatters about 5 to 10 times on its way through.
- Diffuse transmittance of 80 gsm copy paper is about 15 to 30% (lit.), with ISO opacity about 88 to 94%.
- Tissue at 17 to 25 gsm transmits about 50 to 70%. Tracing paper or glassine transmits about 60 to 80% (lit./est.).
- Thick card (300 gsm) transmits only a few %.

**The light that comes through is fully diffuse.**
- A backlit sheet behaves like a Lambertian area light. It shows no image of the source, only a soft glow wherever the light hits it.
- A small source behind the sheet gives a broad radial hotspot. In `watermark-laid__bull-watermark-book-leaf-lamp-hotspot` it fades over 10 to 15 cm (est.).

**Formation (floc) mottle is always present in transmission and much stronger than in reflection.**
- A4 bond on a backlight (folder-14 copy): whole sheet #C2C0BC, luma 192, SD 11.4. A 3 cm patch has SD 8.9, i.e. about ±4.5% relative (meas.).
- Flocs are 2 to 8 mm (est.).
- Handmade sheets on a lightbox also carry low-frequency "clouds" 2 to 6 cm across, about 10 to 15% darker than the mean (est.).
- The same paper in reflection typically has luma SD of only about 2 to 4/255 (folder 08). **Transmission mottle is about 3x stronger than reflection mottle.**

**Colour**
- Bleached paper transmits nearly neutral, slightly warm light (#C2C0BC; "linen top" #BEBDB7, linY 0.51, meas.).
- Any tint gets *much* stronger in transmission (see 1.2, the crowned-lion sheet).

### 1.2 Watermarks, laid lines and chain lines
Files: the three `watermark-laid__*` files, `show-through__laid-book-leaf-1746-finger-shadow`, and in folder 14 the two Daderot laid sheets and the hexagon washi.

**Watermarks**
- A watermark is *thinner* paper, so it reads **lighter** in transmission. In reflection it is almost invisible or slightly darker.
- Line watermarks are bright lines 0.5 to 2 mm wide with soft edges of 0.3 to 0.5 mm (est.).
- In the Britannia close-up they are about 20 to 35% brighter than the local background (est.). Background #A4ABB7, linY 0.41 (meas.).
- Shaded (chiaroscuro) watermarks are continuous-tone thickness maps.
- Handmade thin-line watermarks (folder-14 hexagon washi) are irregular: line width and brightness vary by about ±30% along the line, and long kozo fibres are darker than the sheet in transmission (est.).

**Laid lines** are fine bright and dark stripes, about 8 to 12 per cm (pitch about 1 mm). Contrast is low: about ±3 to 5% (est.).

**Chain lines**
- Measured profile across a laid sheet on a lightbox (folder-14 `transmitted-light__laid-chain-lines-pale-watermark`, the same Commons file as the researcher measured):
  - period about 110 px, i.e. a chain spacing of about 25 mm
  - mid-band linY ≈ 0.43 vs flanking shadow ≈ 0.35, a ratio of about 1.2 (meas.)
  - a 1 to 2 px bright hairline at the wire itself
- So each chain line is a *triplet*: dark band (pulp piled up next to the wire), bright hairline, dark band.
- Spacing is 20 to 30 mm in European hand-made paper (lit.).

**Age tint gets stronger in transmission**
- The yellowed crowned-lion sheet (folder-14 `transmitted-light__laid-chain-lines-crowned-watermark`) transmits #AA933C (linY 0.30, meas.). That is far more saturated than the same paper looks in reflection.
- Transmitted light crosses the whole thickness, so its colour is roughly the reflected tint *squared* (per channel) or stronger.
- Foxing spots and fibre inclusions show **darker** in transmission.
- Antique laid margin: #B7B5B0, linY 0.467. The printed area is #B8A68A, linY 0.397 (meas.).

**Folds**
- On a backlit sheet a fold is a **thin dark line**, not a broad shading band. Two-up sheet on a lightbox: about 4 px (about 1 mm) wide, luma 156 against 172 for the sheet, i.e. about 20% lower linear transmission, with a faint darkening over 2 to 3 mm on both sides (verifier, meas., `watermark-laid__two-up-sheet-fold-line-lightbox`).
- A worn fold can be a bright crack line (`show-through__letter-backlit-reverse-script-watermark-text`).

### 1.3 Show-through of print
Files: the seven `show-through__*` files.

**Backlit (transmission).**
- Print on the far side shows **mirrored**, grey and only slightly softer:
  - blur about 0.2 to 0.5 mm (est.)
  - about 40 to 70% of the darkness of the near-side print for 60 to 90 gsm paper (est.; invoice, 1746 book leaf, 1907 letter)
- Ink is an absorber, so front and back print **multiply**.

**The astronomy transparency pair** (two copies of the same c.1850 print, one backlit on a lightbox, one front-lit):
- The glowing Moon, Sun and Earth are holes in the card backed with tissue or tracing paper.
- Backlit, these windows glow yellow and yellow-green while the printed black sky stays black, and the card passes a little light (the text area reads grey).
- Front-lit over a dark backing, the same kind of windows look dull grey; nothing glows.
- This is the closest thing in the folder to a paper-cut card with tissue-backed openings. Use relative levels: the two copies were hand-coloured separately.

**Reflected light (scan or room light on a dark backing).**
- Show-through is weaker than in backlight but clearly visible on thin paper. On the 1918 hotel letter (`show-through__thin-letter-paper-scan-reverse-writing`): paper luma 228, ghost strokes 190 to 200, front strokes 40 to 130, so the ghosts keep about 20 to 35% of the front contrast (verifier, meas.; scanner backing unknown).
- On a white backing it is weaker, a few % to about 10% (est.).

**Objects behind the sheet**
- They show as shadows whose blur grows with their distance from the paper.
- Fingertips pressed on the back are nearly sharp. Fingers a few mm away are blurred over 5 to 10 mm (est., 1746 book leaf).
- See also the shoji in 1.8.

**Double-sided magazine paper in a window** shows *both* printed sides mixed together, darker and more saturated than either side in reflection (`show-through__magazine-cutouts-on-window-pumpkin`; the pumpkin itself is wax paper).

### 1.4 Stacked and overlapping sheets
Files: the four `stacked-layers__*` files, plus the shoji, tissue lanterns, papier-mache globes and Bascetta star.

**Each extra layer multiplies transmission, per channel.**
- Yellow tracing roll seen down its core (`stacked-layers__yellow-trace-roll-layers-deepen-to-red`):
  - outer #AF6F23, linY 0.207
  - middle #934201, 0.101
  - centre #7A1B01, 0.050 (meas.)
  - The verifier's own patches give the same trend: #A65A08 → #832101 → #2E0601.
- In linear channels, outer to centre, R keeps about 0.45, G about 0.07, and B goes to about 0.
- **Colour deepens and shifts toward red as layers add.** It does not simply darken one hue. Use per-channel Beer-Lambert (`T_layer^n`), not a grey multiply.
- Shoji (verifier, meas., medians): unryu panes linY 0.25 to 0.29, plain panes 0.41 (up to about 0.8), small glued repair squares 0.04 to 0.06, i.e. 0.15 to 0.2 of the pane around them. The photo does not show layer counts, so it gives a range, not a per-layer constant. For one extra thin layer, start at T ≈ 0.5 to 0.7 (est./lit.).

**Contact vs gap**
- A thin sheet in contact keeps the underlying image recognisable: baking paper on a print, baking paper on a patterned mat. Contrast survives at about 40 to 60%, with about 0.2 mm of blur (est.).
- With a 2 or more mm gap, the image dissolves into a white veil (`oiled-paper__waxed-paper-over-tiles`, curl near the box).
- Two contact layers of baking paper wipe out most of the underlying image (est.).

**Sheet edges** in a stack show as faint lines. A torn edge of overlapping paper is a darker line, because it is two layers wide (papier-mache globes, made of toilet paper).

**Waxed / glassine-like sleeves**
- One smooth layer is a thin white veil with a crisp sheen.
- Over a stack of sheets the colour turns warm cream and opaque, because scattering adds up at the many surfaces (`stacked-layers__glassine-sandwich-papers-against-sky`; front/side-lit by sun, not backlit).

### 1.5 Coloured light through coloured and tissue paper
Files: `coloured-transmission__*`, plus the green and red higasa, the Bascetta star and the wagasa.

**Single tissue layers lit from inside glow near-saturated (meas., St Martin lanterns):**

| Colour | Hex |
|---|---|
| Yellow-green | #EDE76A |
| Orange | #FBA42B |
| Red | #FA3A2A |

**Complementary overlaps are almost black.** Where red overlaps green the patch is #421E04, linY 0.023, against 0.24 to 0.76 for the single layers. That is about 3 to 5% (meas.).

**Coloured paper in daylight transmission is darker and more saturated than the same paper in reflection.**
- Green parasol: #548B65, linY 0.22, against the sky beside it at #A4B6C4, linY 0.45 (meas.). So T ≈ 0.5 for its own hue.
- Red parasol underside: #A63B42 / #983749, linY about 0.12 (meas.).

**Inks behave as filters.** Red calligraphy on lanterns glows red; black sumi blocks light completely; stamped paint is blotchy in transmission because its thickness varies.

**Coloured light cast onto surroundings** is visible only indirectly (warm spill from lamps onto walls). No clean "coloured shadow on a white table" reference was found; see gaps.

### 1.6 Lanterns and lampshades
Files: the 14 `lantern-lampshade__*` files.

**Falloff from the source.**
- The wall of a paper lantern is lit roughly by inverse-square times the cosine of the incidence angle, so the brightness peaks at the bulb height.
- Chochin row, measured vertical profile (meas.):
  - peak linY ≈ 0.94
  - ends of the lantern ≈ 0.06 to 0.13, roughly an 8 to 10x falloff over about 20 cm
- **Rib lines:**
  - Every 10 to 15 mm they dip 25 to 40% below the paper between them (meas.).
  - In reflection, when unlit, they are just faint ridges (`lantern-lampshade__chochin-ink-washi-ribs-unlit`).

**Colour of the glow**
- Warm ivory: Gion lantern #E7DAB5, linY 0.77; washi lamp #DBC77F, linY 0.65 (meas.).
- Flame-lit paper (balloon, about 1800 to 2000 K) goes deep orange and red-brown with distance.
- **The glow always gets warmer as it gets dimmer.** Dim regions have crossed more paper or been lit at grazing angles, and the camera has white-balanced to the hotspot.

**Long-fibre (unryu) paper**
- The fibres are **dark** squiggles in transmission but light and silky in reflection (`lantern-lampshade__unryu-lampshade-fibres-lit-vs-unlit`; the same effect on the shoji).
- Overlapping seams are darker bands.

**Perforations and cut-outs**
- Pin holes of 3 to 4 mm in the pleated paper star clip to white, far brighter than the glowing paper.
- Opaque card silhouettes are pure black with crisp edges.
- Crinkled tissue behind a silhouette glows with a mottled crumple texture a few mm across (`lantern-lampshade__silhouette-cutout-lanterns-crinkled-tissue`). This is the look a "backlit card" mode should produce.

**Christmas stars**
- The pleated paper star lantern (`lantern-lampshade__pleated-paper-star-lantern-pinholes`) shows alternating bright and dark pleat facets, which depend on their angle to the bulb inside.
- Its tips, printed red, go deep orange-red.
- The folded Bascetta star (1.7) is the other lit paper star. (A perforated Advent star was removed: its faces are opaque, probably not paper.)

**Unlit state.** The Akari lanterns and the Amabie chochin show the "off" look: warm off-white, very soft shading, and the shadow side still light because the light scatters around inside the globe.

### 1.7 Folded paper lit from inside or behind
Files: `folded-glow__bascetta-star-lit-overlaps`, `folded-glow__origami-tealight-inner-glow`, plus the pleated star.

- With a light inside a folded object, facets that face *away* from the viewer still read as lit, because the light bleeds through the paper.
- Where 2 or 3 flaps overlap the paper is darker and more saturated: deep red on the pink Bascetta star (translucent Transparentpapier).
- Fold edges read as thin light lines.
- In a two-sided print lit from inside (zig-zag tealight), the inside glow bleeds faintly through the black-and-white print near the rim.

### 1.8 Paper screens (shoji) and silhouettes
Files: `paper-screen__shoji-unryu-shadows-patches`, `paper-screen__sunlit-shoji-corridor-warm-glow`, `lantern-lampshade__andon-lamp-tatami-room` (mood).

**Shadows on the far side of a diffuser (meas./est.)**
- A person's shadow on the shoji is linY about 0.025 (researcher, meas.) against 0.25 to 0.41 for the lit panes (verifier, meas.), so the paper passes only a few % where the body blocks the light.
- The shadow is sharp where the body is close to the paper and blurred where it is far.
- The blur width is about the gap times the angular size of the light source. For a diffuser lit by a nearby object, treat it as the gap times about 0.5 to 1 (est.).

**Sunlit shoji as a coloured area light**
- Near pane #E8DD75, linY 0.78. Farther pane #CFB251, linY 0.57 (meas.).
- Panes seen at a grazing angle are dimmer and more orange.

**Wood lattice** reads as hard black lines. Panes on one screen vary a lot (unryu 0.25 to 0.29, plain 0.41 to 0.8, glued repair squares 0.04 to 0.06; verifier, meas.).

### 1.9 Oiled, waxed and wet paper
Files: the six `oiled-paper__*` files.

**Why it turns translucent**
- Cellulose has a refractive index of about 1.53 and air 1.0.
- Oil (about 1.47) or wax (about 1.44 to 1.5) fills the pores and almost removes the index mismatch, so scattering drops by about an order of magnitude and the sheet becomes see-through (lit.).
- Water (1.33) does the same only partly (lit.).

**Oiled wagasa** glow strongly and evenly, with little hotspot. Ribs are sharp dark radial lines (40 to 50 ribs). Painted motifs act as coloured filters.

**Uneven oiling is blotchy.**
- The oil-paper roll varies between #81612F (linY 0.13) and #715122 (0.095) (meas.).
- Patches are 1 to 5 cm, about ±15% in luminance.
- The more saturated patches are darker on a light backing.

**Waxed paper**
- In contact it is nearly transparent: tile joints show through clearly.
- Lifted a few mm it turns milky.
- It has a broad specular sheen under flash.

**Wet with water.** See gaps: no clean reference. Expect a darker look in reflection, the backing showing through, and cockling.

### 1.10 Soft crease shading in translucent paper
Files: `crease-shading__crumpled-white-packing-paper-diffuse`, `crease-shading__crumpled-dyed-washi-sculpture`.

**Saturated shadows on coloured paper**
- Shadows inside folds of thin coloured paper gain colour from interreflection between facets of the same colour and from light leaking through the paper. Expect the shaded side to be *more* saturated than the lit side, not greyer (est./lit.).
- No clean measured pair is left in this folder: the red origami star that was used for it is metallic Stardream paper, whose lit facets are desaturated by sheen, so it was removed. The dyed washi sculpture shows the effect qualitatively.

**Crumpled white paper** in soft light keeps shaded facets light grey, never black. Thin paper scatters light into its own shadow side. Facets are 1 to 5 cm.

**Thin dyed washi** deepens in hue where crumpled layers overlap. Its folds read more as colour changes than as shading.

### 1.11 Curled sheets and glowing edges
Files: `curl-edge__curled-greaseproof-sheet-on-table`, plus the trace roll, the higasa rims and the Akari globes.

- A curled sheet has no hard terminator. The luminance gradient across a 3 to 4 cm curl is smooth, and the lit side of the curl glows through to the other side.
- Where a translucent sheet lies flat on a coloured table, the table colour multiplies in with T ≈ 0.3 to 0.5 (est.).
- **Glowing rim of thick paper or card lit from the side:**
  - no dedicated reference was found (gap)
  - expect a bright edge band 0.2 to 1 mm wide that is warmer than the face (est.; see `08-paper-types` for cardstock edges)

---

## 2. Implementation hints (render environment: backlight, window, lantern modes)

1. **Two-sided paper BSDF.** Give each layer:
   - reflectance `R(λ)`
   - diffuse transmittance `T(λ)`, which should be the reflected tint raised to a power of about 1.5 to 2, so tints get stronger in transmission
   - a lateral blur radius `r_sss`

   Starting values (lit./est.):

   | Paper | T | `r_sss` |
   |---|---|---|
   | Copy paper | 0.2 to 0.25 | about 0.1 to 0.2 mm |
   | Tissue | 0.55 to 0.7 | |
   | Tracing / glassine | 0.6 to 0.8 | |
   | Card | 0.02 to 0.05 | |
   | Oiled / waxed | 0.6 to 0.85, low scattering | |

2. **Transmission texture**, separate from the albedo texture:
   - Formation floc noise: 2 to 8 mm, ±5%.
   - Large clouds: 2 to 6 cm, ±10%.
   - Optional laid pattern: 1 mm stripes at ±3 to 5%, plus chain-line triplets every 25 mm at ±10%.
   - Watermark mask: +15 to 35%.
   - Inclusion fibres: dark in T, light in R.
   - Folds: a thin dark line about 1 mm wide at about −20% T.
3. **Layer stacking:** per-channel product of `T` over layers. Never use a grey multiply.
4. **Show-through:** for content on the back of a layer, mirror it, blur it by `r_sss` (about 0.3 mm), and multiply it in at a strength that depends on the lighting:
   - backlit: 40 to 70% of front-print darkness
   - reflected on a darkish backing: about 20 to 35% (thin letter paper, meas.)
   - on a white backing: a few % to about 10%
5. **Objects behind a diffuser:** blur their shadow by about the gap distance times the source's angular size. Contact means sharp.
6. **Backlight mode for paper-cut cards:**
   - opaque card is a hard black silhouette
   - tissue and thin paper is a glowing mottled field, coloured by `T`
   - pin-holes and cut-outs clip to the light colour
   - openings backed with tissue glow in the tissue's colour (astronomy transparency)
   - overlaps darken multiplicatively; complementary tissue overlaps go almost black
7. **Point light behind or inside paper:** radial falloff (inverse-square times cosine), and colour that gets warmer as it gets dimmer. Ribs and frames are opaque lines between paper and light.
8. **Shadow side of folds in thin coloured paper:**
   - add a transmitted term `T * L_back`
   - add an interreflection term, the paper colour squared
   - result: a shadow that is darker but *more* saturated than the lit side (est.; no clean measured pair in this folder)
   - crumpled white thin paper: keep shaded facets above about 40 to 50% of the lit level (est.)
9. **Oiled, waxed or wet regions:** a mask that lowers scattering, so T goes up, R goes down and the backing shows through. Give the mask a blotchy low-frequency boundary (1 to 5 cm).
10. **Christmas presets** that come straight from this folder:
    - a pleated paper star lantern in a window (pin-holes plus a warm glow that reddens toward the tips)
    - a card in a window by daylight (show-through, formation clouds)
    - a lantern or tealight at night (2000 to 2700 K, strong falloff)

---

## 3. Image index

### Backlit sheet: formation and glow
| File | What it shows |
|---|---|
| backlit-sheet__white-handmade-sheet-lightbox-cloudy-formation__commons.jpg | Whole laid sheet on a lightbox: cloud-scale formation, crown and fleur-de-lis watermark, countermark |

### Watermarks, laid and chain lines
| File | What it shows |
|---|---|
| watermark-laid__two-up-sheet-fold-line-lightbox__commons.jpg | Two-up writing sheet: text watermarks; the fold as a thin dark line (about −20% T, meas.) |
| watermark-laid__britannia-watermark-blue-laid-closeup__commons.jpg | Blue laid paper close-up: line watermark +20 to 35%, laid and chain lines |
| watermark-laid__bull-watermark-book-leaf-lamp-hotspot__commons.jpg | Book leaf with a lamp behind it: radial hotspot falloff, warmer edges, ghost text |

### Show-through and printed paper backlit
| File | What it shows |
|---|---|
| show-through__laid-book-leaf-1746-finger-shadow__commons.jpg | Mirrored reverse type, laid lines, finger silhouette blurred by distance |
| show-through__invoice-held-to-window-mirrored-letterhead__commons.jpg | Mirrored letterhead from the back, fold line, fingertip silhouettes |
| show-through__letter-backlit-reverse-script-watermark-text__commons.jpg | Both sides of the script visible, bright fold crack, text watermark (high-contrast processing) |
| show-through__astronomy-transparency-backlit__commons.jpg | SCAN: card with tissue-backed holes on a lightbox; the openings glow |
| show-through__astronomy-transparency-front-lit-pair__commons.jpg | SCAN: another copy of the same print, front-lit; the tissue windows look dull grey |
| show-through__thin-letter-paper-scan-reverse-writing__commons.jpg | SCAN: reflected show-through of the reverse writing, about 20 to 35% of front contrast (meas.) |
| show-through__magazine-cutouts-on-window-pumpkin__commons.jpg | Magazine pieces on a wax-paper pumpkin in a window: both printed sides mixed |

### Stacked and overlapping sheets
| File | What it shows |
|---|---|
| stacked-layers__yellow-trace-roll-layers-deepen-to-red__commons.jpg | Layers deepen the hue: 0.207 to 0.101 to 0.050 linY, yellow to red (meas.) |
| stacked-layers__baking-paper-sheets-over-print__commons.jpg | 1 vs 2 contact layers of baking paper over a photo: veil and blur |
| stacked-layers__baking-paper-white-vs-brown-on-pattern__commons.jpg | White vs brown baking paper on a patterned mat: contact show-through |
| stacked-layers__glassine-sandwich-papers-against-sky__commons.jpg | Waxed sandwich-paper packet in sun (front-lit): sleeve veil, stack turns warm and opaque |

### Curled sheets and edges
| File | What it shows |
|---|---|
| curl-edge__curled-greaseproof-sheet-on-table__commons.jpg | Curl with a soft terminator; table colour showing through a flat translucent sheet |

### Lanterns and lampshades
| File | What it shows |
|---|---|
| lantern-lampshade__papier-mache-tissue-globes-cutouts__commons.jpg | Papier-mache globes of toilet paper: 1-, 2- and 3-layer mosaic, opaque stickers, red cut-out |
| lantern-lampshade__ribbed-lantern-interior-bulb-falloff__commons.jpg | Inside a ribbed lantern: white near the bulb to amber far away |
| lantern-lampshade__unryu-lampshade-fibres-lit-vs-unlit__commons.jpg | PHOTO-COMPOSITE: unryu fibres dark when lit, light when unlit; seam bands |
| lantern-lampshade__silhouette-cutout-lanterns-crinkled-tissue__commons.jpg | Black card silhouettes on glowing crinkled tissue (backlit paper-cut look) |
| lantern-lampshade__akari-lanterns-unlit-daylight__commons.jpg | Akari globes, unlit in daylight: soft shading, light shadow side |
| lantern-lampshade__chochin-ink-washi-ribs-unlit__commons.jpg | Unlit chochin close-up: washi fibres, rib ridges, matte ink |
| lantern-lampshade__chochin-calligraphy-lit__commons.jpg | Lit chochin at night: warm ivory #E7DAB5, ribs, black ink |
| lantern-lampshade__chochin-row-ribs-ink-closeup__commons.jpg | Lit chochin close-up: ribs −25 to 40%, 8 to 10x vertical falloff, red ink glows |
| lantern-lampshade__washi-lamp-wire-frame-glow__commons.jpg | Washi lamp: wire frame shadows, doubled paper, warm light on a stone wall |
| lantern-lampshade__paper-balloon-flame-inside__commons.jpg | Flame-lit paper balloon: orange to red-brown falloff, hand silhouette |
| lantern-lampshade__andon-sign-calligraphy-hotspot__commons.jpg | Street andon sign: hotspot, red ink wash, light spilled on the pavement (960 px) |
| lantern-lampshade__globe-paper-lantern-ceiling-lit__commons.jpg | Simple lit paper globe: spiral wire lines, top brighter (960 px) |
| lantern-lampshade__andon-lamp-tatami-room__commons.jpg | MOOD ONLY: andon lighting a tatami room |
| lantern-lampshade__pleated-paper-star-lantern-pinholes__commons.jpg | Pleated Christmas star lantern: alternating facets, red tips, pin-holes |

### Coloured light through coloured and tissue paper
| File | What it shows |
|---|---|
| coloured-transmission__tissue-collage-lanterns-overlaps__commons.jpg | Tissue collage lanterns: saturated singles, complementary overlap near-black (meas.) |
| coloured-transmission__stamped-tissue-cube-lanterns__commons.jpg | Stamped paint on translucent paper: blotchy filter colours, side panels dimmer |

### Folded paper lit from inside or behind
| File | What it shows |
|---|---|
| folded-glow__bascetta-star-lit-overlaps__commons.jpg | Lit Bascetta star of pink Transparentpapier: overlapped flaps darker and redder |
| folded-glow__origami-tealight-inner-glow__commons.jpg | Origami tealight: inner glow bleeding through a two-sided print |

### Paper screens (shoji) and silhouettes
| File | What it shows |
|---|---|
| paper-screen__shoji-unryu-shadows-patches__commons.jpg | Shoji: pane-to-pane transmission range, dark repair squares, dark fibres, shadows blurred by distance |
| paper-screen__sunlit-shoji-corridor-warm-glow__commons.jpg | Sunlit shoji as coloured area lights: yellow to orange with distance and angle |

### Oiled, waxed and wet paper
| File | What it shows |
|---|---|
| oiled-paper__wagasa-umbrellas-lit-at-night__commons.jpg | Oiled-paper umbrellas lit from behind: even strong glow, painted filters, ribs |
| oiled-paper__wagasa-umbrellas-lit-on-lawn__commons.jpg | Umbrellas lit from below: saturated reds and purples, far edges darker |
| oiled-paper__green-higasa-against-sky__commons.jpg | Green parasol vs sky: T about 0.5 for its own hue (meas.), ribs, thread work |
| oiled-paper__red-higasa-underside-thread-work__commons.jpg | Red parasol underside in daylight: deep saturated red transmission |
| oiled-paper__oil-paper-roll-blotchy-saturation__commons.jpg | Unevenly oiled paper: blotchy amber patches 1 to 5 cm |
| oiled-paper__waxed-paper-over-tiles__commons.jpg | Waxed paper: transparent in contact, milky with a gap, broad sheen |

### Soft crease shading in translucent paper
| File | What it shows |
|---|---|
| crease-shading__crumpled-white-packing-paper-diffuse__commons.jpg | Crumpled white paper: light, soft shadow facets |
| crease-shading__crumpled-dyed-washi-sculpture__commons.jpg | Crumpled dyed washi: colour deepens where layers overlap, coloured folds |

---

## 4. Related folders
- `08-paper-types`: reflected-light looks of each paper type, the tissue and vellum `T`/`S` starting values, and cardstock edge rims.
- `14-paper-macro-textures`: its `transmitted-light__*` files hold the backlit A4 bond sheet, the two Daderot laid sheets (chain-line profile, yellowed crowned-lion sheet) and the hexagon washi watermark that sections 1.1 and 1.2 quote.
- This folder covers only what light does *through* and *around* the paper.

## 5. Gaps and open questions
- **Backlit plain sheets:** only one here (plus four in folder 14). More "plain white sheet against a window" shots would help.
- **Edge or rim glow of thick paper or card lit from the side:** no usable real photo found. Wanted: a macro of a 300 gsm card edge with a light grazing it from behind.
- **Curled sheet glowing through on its lit side:** only indirect references (greaseproof roll, trace roll). Wanted: a plain white sheet curling up in window light.
- **Paper wet with water becoming translucent:** none. Searches for wet newspaper or wet paper returned only off-topic hits. The oiled and waxed images stand in for it.
- **Coloured shadows or coloured light cast by tissue or cellophane onto a white surface:** none. Light spill is visible only on walls around lamps.
- **Measured saturated-shadow pair on thin coloured paper:** none after the metallic-paper origami star was removed. Wanted: a folded sheet of plain coloured paper (not metallic) in soft side light.
- **Newspaper or bible-paper show-through (very thin, 40 to 50 gsm, backlit):** none. Covered so far only by letters and invoices.
- **Calibrated shots:** no image has a grey card or known luminance in backlight, so absolute `T` values above are (lit./est.), not (meas.). A home test would settle `T` for the app's own presets: a phone photo of copy paper, tissue, tracing paper and card over a phone-screen lightbox, at fixed exposure.
- **Christmas-specific:** only two lit paper stars (the pleated star lantern and the Bascetta star). Herrnhut/Moravian paper stars (lit), paper window stars (Fensterstern) and white paper cut-outs in a window would all be valuable, but only where the material is clearly paper.
- **Sources:**
  - Openverse (quota used up) and Unsplash (API 401) were unreachable, so there is no Flickr CC, Unsplash or Pexels material.
  - Rerunning those searches would likely fill the "sheet against a window", "wet paper" and "edge glow" gaps.
