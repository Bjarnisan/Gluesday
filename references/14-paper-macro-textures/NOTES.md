# Paper macro textures (plain paper surfaces): reference notes

This folder has 65 images (66 collected, 1 removed by the verifier), all listed in `manifest.json` with title, description, source page, image URL, license, author, capture type and realism use. They are close-up, macro, scanned and microscope views of **plain paper itself**, not paper-cut art. This answers the request for "photos of paper" to calibrate the paper materials.

Every image is openly licensed: CC0, public domain, CC BY, CC BY-SA, or Flickr CC BY-NC / BY-NC-SA / BY-NC-ND. NC and ND images are for internal reference only: do not redistribute or ship them, or derivatives of the ND file. Sources are Wikimedia Commons (25 files) and Flickr (40 files). Every file is a resized copy: Commons thumbnails at 500, 960, 1280 or 1920 px, Flickr `_b` (1024 px) or `_c` (800 px). The largest is 2.24 MB. Capture: 55 photos, 8 scans, 2 photo-composites. Realism use: 63 ground-truth, 2 mood-only.

Scale convention (same as `08-paper-types`): an A6 card (148 x 105 mm) rendered 1500 px wide is about **0.1 mm per px**. Most macros here are 3 to 10 times finer than that. The micrographs are 100 to 1000 times finer, so they describe what a single render pixel averages over, not what it shows.

Values marked "(est.)" were judged by eye. Values marked "(meas.)" were measured on the files in this folder:
- Mean colours are sRGB averages over the patch named in the manifest description (usually the centre 40%), sampling every 2nd pixel.
- "luma" is Rec.709 luma (0 to 255), and "SD" is the standard deviation of luma over that patch.
- Scales were measured from a known object: a 25.5 mm coin, an A4 sheet, or a stated microscope field of view or µm/px.

Photo colours include the photographer's light and white balance, so hex values are starting points, not truth. SD values depend heavily on magnification and light angle; see section 2.

Manifest fields specific to this folder:
- `capture`: `photo`, `scan` (flatbed or reproduction scanner) or `photo-composite` (stitched or stacked microscopy).
- `realism_use`:
  - `ground-truth`: a real photograph or scan whose structure, and usually colour, can be matched.
  - `mood-only`: real data with synthetic colour (fluorescence, confocal pseudo-colour). Use it for structure and look, never for albedo.

### Audit log (collection pass)
- **Rules applied:**
  - Only real photographs, scans and micrographs were kept. Every kept file was viewed as a thumbnail and as a 1:1 pixel crop to confirm real fibres and sensor or JPEG noise. There are no renders, mockups, synthetic "texture packs" or AI images.
  - Every file was checked for valid JPEG/PNG magic bytes, size over 15 KB, and that it opens.
  - Duplicates were checked against the `image_url` and `source_page` of every manifest in folders 01 to 13 (603 entries). This URL check missed one cross-host duplicate (a Commons copy of a Flickr photo already in 08); see the verification pass below.
- **Network notes:**
  - Openverse returned 429 on every request, so it was abandoned.
  - The Commons API (`api.php` search/imageinfo) and Special:MediaSearch ("too busy") were throttled throughout. Commons was searched through category pages and classic Special:Search HTML instead, and licence/author were read from each File: page.
  - `upload.wikimedia.org` originals returned 429. Thumbnails came from `thumb.wikimedia.org`, which accepts only standard widths.
  - Unsplash (napi and HTML) returned 401.
  - The Europeana demo key returned 429. The Met API returned 410. Cleveland and AIC searches returned nothing usable for plain paper.
- **Upscaling caught and fixed:** `thumb.wikimedia.org` upscales when the requested width is larger than the original. Five small originals were first fetched upscaled. They were re-fetched at a standard width below the original: Kraftpaper at 960 px; construction stack, photo dot pattern and both USB-microscope prints at 500 px. Two files too small to be useful were dropped (Büttenpapier, 459 px; elephant-dung paper fan, 440 px).
- **Rejected as not real photos or not paper:**
  - Filter Forge "Cold Pressed Watercolor Paper" and "Fiber Board": synthetic textures.
  - "Grey-paper.png": a perfectly regular diagonal crosshatch, likely synthetic or embossed vinyl.
  - "Paper surface with indent from pen, confocal 3D view": a 3D render of confocal data.
  - The "Cattail/Silk/Yucca-handmade-paper-3d" anaglyph versions on Commons: renders.
  - Several "Chipboard" search hits: wood OSB/particle board, not paper chipboard.
  - Heavily contrast-processed textures: Lenabem, Brenda-Starr, ShellyS and texturepalace packs, and the "black flax" scan.
- **Rejected for quality or redundancy:**
  - Eyepiece-blur, timestamped or laser-pointer micrographs: the on_the_wings tissue set, "Papel" micrographs, purple cardboard micrographs, and "Tissue paper under a microscope".
  - "Paper Micrograph Cross-Polarised" and "Phase": same field as the kept bright and dark views.
  - Cattail confocal, Yucca and barrel-cactus confocal: redundant with the silk confocal.
  - "Zellstoff 200 fach Polfilter": pulp, not paper; heavy JPEG artefacts.
  - Löschpapier 200x: soft.
  - "Paper Coated paper.JPG": the subject is unclear.
  - Hanji white sheet, Yagyuu/Yanagiu postcards: near-duplicates or too small.
  - A second laid watermark sheet (DSC00512): near-duplicate of DSC00505.
  - Orange crêpe second view (4626238872): near-duplicate.
  - Toilet-roll emboss (31506203694) and corrugated stack (847625686): redundant.
  - ArtByChrysti 2250251139: near-duplicate.
  - SixRevisions orange paper: near-duplicate.
  - Lokta sheets (171593300): soft.
  - "Brown Paper Bag Texture (6816220224)": strong vignette, and too close to existing bag scans in 08 and 13.
  - "Old paper1": aged-paper vignette.
  - Crêpe "Texture 13": barely visible crepe.
  - oldTor cigarette-paper UVIVF: HDR-processed, ND.
- **Privacy:** "Newone - paper board.jpg" (board thickness against a steel ruler) was not kept, because a named person's business card with phone and email fills the foreground. 08 rejected it for the same reason.
- **Count:** 66 at the end of the collection pass, inside the 50 to 80 target. Washi/handmade (19) and microscope (10) are the largest groups because those sources were rich. The thin groups are listed in section 6.

### Audit log (independent verification pass, 2026-12-18)
- **Scope:** all 66 files were re-opened and checked: magic bytes (JPEG/PNG match the extension), size over 15 KB, opens in System.Drawing, dimensions. Each was viewed as a thumbnail and as a 1:1 centre crop (contact sheets), plus extra zoomed crops for the coin emboss, Arches, ream edge, halftone and flute images. All are real photographs, scans or micrographs (SEM, bright/dark field, confocal, UV fluorescence). No renders, mockups, synthetic textures or AI images were found.
- **Licences re-verified at the source:** every source page (26 Commons File: pages, 40 Flickr photo pages) was fetched with the project user agent, serially and with pauses. All 66 licences and authors match the manifest (Flickr licence ids; Commons licence templates and Author fields). Commons dimensions and descriptions confirm the stated scales: lens tissue 1.559 µm/px at 1344 px; office-paper SEM FoV 100 µm on a 4096 px original; UV panorama of 9 stitched images; `Kraftpaper.jpg` 1189 x 348; dot-pattern and USB-microscope originals 640 x 480.
- **Removed (1):**
  - `construction-paper__stacked-colour-sheet-edges__commons.jpg`: a **duplicate of folder 08**. It is the Commons copy (`Construction_Paper_-pcne_(8716718762).jpg`) of Flickr photo 8716718762 by Todd Van Hoosear, which 08 already holds as `construction-paper__stacked-sheet-edges-fibrous__flickr.jpg`. The URL check missed it because the hosts differ; it was caught by searching every manifest for the Flickr photo ids. The file was moved out of the project to the verifier's scratch folder, not shipped.
- **Renamed (1):** `cardboard__liner-washboarding-over-flutes__flickr.jpg` became `cardboard__flute-ridges-liner-stripped__flickr.jpg`. At 3x zoom the ridges have crushed crests with torn liner residue and sharp, deep grooves. That is an exposed fluted medium (liner peeled away), not the gentle washboarding of an intact liner. The ridge pitch is ~21 px (meas., autocorrelation).
- **Measurements corrected (re-measured on the files; mean sRGB, Rec.709 luma, SD, plus a "high-pass SD" = SD of luma minus a box blur, which isolates fine texture from lighting gradients):**
  - `raking-light__arches-watercolour-pencil-lines`: the published "SD 73 = tooth amplitude" was wrong. The centre SD (61) is dominated by **stripes of sun and shade** across the sheet. Fine-texture high-pass SD is ~20-24 in the sharp, lit band and 2-7 in lit but defocused areas.
  - `raking-light__coin-emboss-white-paper`: the published flat-paper "SD 51, #A19FAC" could not be reproduced. Flat paper outside the coin measures SD 19-26 (right side #B5B3C1-#BAB9C7, luma 180-186) with high-pass SD 17-21. The 25.5 mm / ~720 px = 0.036 mm/px scale was confirmed.
  - `copy-paper__ream-stack-edge-macro`: the "6.4 px per sheet (meas.)" pitch is not robust. Dark-gap minima repeat every ~3.7 px, and the autocorrelation peaks at ~7.5 and ~15.5 px. With no scale object, the sheet pitch and mm/px are estimates only.
  - `copy-paper__printed-digits-microscope`: the digits span ~290 px, so at an assumed 2.5 mm digit height the scale is ~8.6 µm/px and the field ~4.3 mm (was "6-8 µm/px, 3-4 mm").
  - `coated-paper__halftone-print-microscope`: the unprinted area is SD 0.3 at luma 223 (not clipped, as stated before). Screen repeat ~21 px.
  - `cardboard__corrugated-flute-cross-section`: the "liner face" values were for blurred board faces (high-pass SD ~1). Zig-zag period ~191 px against board thickness ~115 px (meas.).
  - `crepe__yellow-blue-crepe-sheets`: centre yellow is #D88F0E, SD 16 (was #D1880E, SD 19).
  - All other centre-40% means and SDs in the manifest reproduced within rounding.
- **Descriptions corrected:**
  - `washi__pink-unryu-long-fibres-scan`: the fibres are dyed and read **darker** than the ground (the old text said "white fibres, lighter than the ground").
  - `washi__lace-washi-holes`: the holes are irregular, not a regular pattern.
  - `cardboard__kraft-liner-surface`: no flute shadows are measurable; it has a faint broad banding only.
  - `newsprint__newspaper-stack-edges`: the file is heavily contrast-boosted (~24% of pixels at luma 250 or more), so it is structure only; "deckle" wording fixed.
  - `watercolour-paper__directional-tooth-scan`: the directional, felt-like tooth is closer to machine-made cold press than to mould-made.
  - `kraft__kraft-sheet-texture`: it is a flattened bag; the cross-reference now uses the file name.
  - `handmade__violet-recycled-confetti-flecks`: some flecks carry printed text.
  - `microscope__paper-towel-surface`: "phone through eyepiece" is marked as probable.
- **Kept after review:**
  - The lens-tissue bright-field and dark-field pair (same field, different information).
  - Both laid sheets (different sheets).
  - The five ArtByChrysti and six sayo-ts images (all different papers).
  - The SEM images stay `capture: photo` (real instrument captures).
  - The `mood-only` labels on UV fluorescence and confocal pseudo-colour are correct.
- **Overlap with a sibling folder (outside 01-13, so not removed here):** while this pass ran, `15-paper-light-transport` added four of this folder's Commons images: `Linen_Bank_A4_backlit_watermarks.jpg`, the laid sheets `DSC00505` and `DSC00508`, and `Shiroishi_Washi_Hex_Watermarked.jpg`. They are kept here because transmitted-light formation is part of this folder's brief. Whoever curates the gallery should decide which folder keeps them.

---

## 1. Quantitative visual characteristics per subtopic

### Copy / printer paper (uncoated office paper)
- **Thickness:**
  - 80 gsm copy paper is about 0.10 mm thick (spec).
  - The ream-edge macro has no scale object, and its line pitch is ambiguous: dark gaps every ~3.7 px, autocorrelation peaks at ~7.5 and ~15.5 px (verifier, meas.). Use it for the look of stacked edges, not to measure thickness.
  - At render scale an edge is about 1 px, so a stack of 3 to 5 sheets in a card is only 3 to 5 px thick.
- **Albedo:**
  - Unprinted paper under the USB microscope is #CBC8C9 to #CECBCC, luma 201 to 203 (meas., camera exposure).
  - The fibre relief SD is only 3 to 4 at about 9 µm/px (meas., 500 px copy; scale est. from the digit height). Plain office paper is very uniform. Any visible noise in the render must be subtle.
- **Microstructure (SEM, FoV 100 µm):**
  - Flattened fibres 10 to 30 µm wide.
  - Pitted hardwood vessel elements.
  - Mineral filler clusters 1 to 5 µm (est.) in the gaps.
  - The surface is a dense felt: no fibres stand proud at render scale.
- **Print behaviour:** toner/ink edges are ragged at the fibre scale, with satellite specks 10 to 50 µm (est.). At 0.1 mm/px this becomes a slightly soft, about 1 px antialiased edge, not visible raggedness.
- **Colour cast:** a white sheet in window light picked up #C8D6EC (cool blue) in one photo. White paper reflects its environment, so the scene light colour matters more than the paper's own tint.

### Construction paper (sugar paper)
- **Macro albedo (meas.):** magenta #CF7495 with SD 14 (this folder). Green #275D26 with SD 16 and purple #763D6F with SD 15 were measured on a copy of the stacked-sheet photo that is already in 08 (`construction-paper__stacked-sheet-edges-fibrous__flickr.jpg`); the copy was removed here as a duplicate.
- **Mottle depends on scale:** 08 measured SD 2 to 4 on construction paper at about 0.1 mm/px. Here it is about 15 at about 0.02 mm/px. The fibre and dye mottle is real, but it mostly averages out at card scale. Use a fine noise layer that fades with view scale.
- **Surface:** matte, slightly velvety. Lighter fibres catch light at grazing angles, so the colour lifts toward a desaturated tint.
- **Edges:** cut edges look lighter and fuzzy, about 0.2 to 0.3 mm (est.), because cut fibres scatter more light (see the stacked-sheet photo in 08).

### Cardstock (smooth, linen)
- **Linen-finish white:** #E8E8E8 with SD 5.3 under frontal light (meas.). The crosshatch emboss repeats every 0.5 to 1 mm (est.), and is nearly invisible unless lit from the side.
- **Smooth coloured card:**
  - Green card is #B6E48B with SD 14 (meas.).
  - White board is #E7F0EC with SD 7.3 (meas.).
  - The card casts a narrow, soft contact shadow, a few tenths of a mm (est.), in soft window light.
- **Felt finish:** no felt-finish cardstock image was found (gap).

### Kraft paper
- **Measured range:**
  - Light brown with creases: #B29D89, luma 160, SD 13.
  - Dark unbleached: #8C7150, luma 116, SD 10.
  - Flat light strip: #E5CEA4, luma 208, SD 7.9.
  - Brown bag in 08: #C48E59.
- **Range:** kraft luma spans about 115 to 210 (meas.). Hue is stable at about 30 to 40° (orange-tan); saturation varies.
- **Texture:** fine, low-amplitude fibre streaks with a weak machine-direction bias, plus scattered dark shives (wood specks) 0.2 to 1 mm (est.). Creases are broad, soft ridges.

### Newsprint
- **Albedo:** #A6A6A8, luma 166 (meas.), much greyer than copy paper (about 200+).
- **Texture:** fibre contrast is high, SD 26 at macro scale (meas.). Short mechanical-pulp fibres, some longer fibres and dark specks, and slight translucency, so show-through is likely.
- **Thickness:** a sheet is about 0.06 to 0.08 mm (typical spec). Folded stacks show irregular, buckled edges and dark gaps.

### Watercolour paper
- **Cold-press tooth (flatbed scan):**
  - Directional, elongated pebbles, cells about 1 mm (est.).
  - Bright warm white #FAF9ED, SD 7.6 (meas.).
  - The scanner lamp lights from one side only, so a scan is already a raking-light image at a low angle.
- **Recycled art paper with cold-press-like tooth:** #E9E7DC with SD 7.3 (meas.). The tooth is finer and more random.
- **Under low sun (Arches):** the whole-frame SD of about 61 comes from stripes of sun and shade, not from the tooth. In the sharp, lit band the fine-texture (high-pass) SD is about 20 to 24, against 7.5 for the flatbed scan and 6.7 for the recycled sheet under soft light (verifier, meas.). That is roughly 3 times more visible tooth, measured on different papers at different scales. Tooth visibility in the renderer is still mainly a lighting (normal-map) effect, not an albedo effect.
- **Hot-press and rough:** no clean hot-press or rough macro was found (gap). Hot press should be near-flat (SD under 3 at card scale). Rough should have about 2 to 3 times the cold-press cell size (typical).

### Handmade paper (mulberry, lokta, hemp, recycled)
- **Measured centre means:**
  - Range: luma 99 (violet recycled) to 201 (hemp).
  - SD range: 11 (hemp, diffuse light) to 34 (mulberry, raking).
- **Inclusions:**
  - Dark plant fibres are 1 to 30 mm long and 0.1 to 0.5 mm wide (est.).
  - Confetti flecks are 0.5 to 3 mm (est.).
  - Pressed flowers and leaves are partly translucent.
  - Inclusions lie flat but sit slightly proud of the surface.
- **Mould-mesh imprint:** about 1 mm period (est.), visible only under side light ("Grassy Paper").
- **Crinkle (lokta, mulberry):** facets 2 to 8 mm (est.). Under side light, crinkle dominates the look.
- **White balance:** the ArtByChrysti set is under warm tungsten light (a strong orange cast). The grey recycled sheet is shot far too cool (#8D9BB2). Use these for structure; take hue from hemp (#D0C8C0) or the scans.

### Washi, hanji and unryu
- **Scans (even, frontal light):** SD is usually 5 to 19 (meas.). The texture is subtle. Undyed long fibres in a dyed or cream sheet show as slightly lighter, more opaque strands (hanji, brown unryu, cream unryu). Dyed fibres read darker and more saturated than the thin ground (pink unryu scan, dark-fibre unryu).
- **Dark-fibre unryu:** fibres 0.1 to 0.3 mm wide (est.). Local SD is 59 where loops are dense.
- **Colours (meas.):**
  - Pink unryu #FA858C.
  - Red with gold leaf #EF3D31.
  - Yellow #F8E86D.
  - White #F5FAEF.
  - Pink dyed #FBCDEA.
  - Cream heavy unryu #F7E9CB (SD 4.8, colour-managed repro scan, the most reliable).
  - Brown #7B5936.
  - Hanji pale pink #DFD0CE (SD 5.0).
- **Thin areas and holes:** lace washi and the Shiroishi hexagon watermark show fibre bridges and loose fibres around holes. Hole edges are never clean.
- **Fibre fuzz:** at the macro scale of the ukiyo-e close-up (about 0.01 to 0.02 mm/px, est.), kozo fibres stand up from the surface, and ink sits both in and on the fuzz.

### Tissue paper
- **Macro (toilet tissue):** plies 0.05 to 0.1 mm thick (est.). A very open, fluffy edge, with dark gaps between plies (SD 52).
- **Micrographs:**
  - Lens tissue is a sparse network: fibres 10 to 30 µm wide, with about 50% open area (est.) in bright field.
  - Craft tissue is a denser multi-layer web.
  - Paper towel shows deep emboss pits.
- **Transmission:** see 08 (white tissue passes about 10 to 15% of the colour behind it). The micrographs explain why: a few layers of randomly crossing fibres scatter most of the light.

### Crepe paper
- **Two relief scales:**
  - Micro-crepe ridges about 0.3 to 0.6 mm pitch (est.), irregular, wavy and branching (not a clean sine).
  - Macro stretch folds 5 to 30 mm (est.) that bend softly, like fabric.
- **Albedo (meas.):** orange flat #C36711 with SD 18.5; yellow #D1880E with SD 19; gold, sunlit #AA803C with SD 44 (strong directional light).
- **Highlights:** strongly anisotropic. Crests catch light across the ridge direction.

### Coated (glossy/magazine) paper
- **Only one image:** a micrograph of halftone print on smooth stock. The halftone dots are crisp. The unprinted area is featureless at 500 px: SD 0.3 at luma 223 (meas., not clipped). Some of that flatness may be the USB camera's noise reduction.
- **Contrast with uncoated paper:** the uncoated print from the same microscope set (`copy-paper__printed-digits-microscope`) shows fibre relief (SD 3 to 4) and ragged edges. The coated sample shows neither.
- **Gap:** there is no surface macro of a glossy magazine page with its specular highlight. 08 has a page-curl sheen photo.

### Photo paper
- **Only one image:** a 1950s silver-gelatin print with an embossed regular dot pattern, pitch about 0.1 to 0.2 mm (est.). This is the "silk" or "stipple" surface used to control sheen.
- **Gap:** RC and baryta surface macros under raking or specular light were not found under open licences.

### Cardboard, chipboard and greyboard
- **Measured centre means:**
  - Kraft liner: #C5996F, SD 7.3.
  - Chipboard with flecks: #9A8E70, SD 11.
  - Greyboard: #888A8C, SD 19.
  - Yellow-green recycled board: #A8B46C, SD 9.4.
  - Laminated building board: #A68769, SD 11.6.
- **Exposed flutes (liner stripped):** periodic ridges at the flute pitch (~21 px, meas.; ~7.5 mm if C-flute, est.) with crushed crests, torn liner residue and sharp dark grooves. SD 33, high-pass SD 29 (meas.). This is the extreme case. Washboarding of an intact liner is the same period at a much lower amplitude (not in this folder).
- **Corrugated cut edge:** the medium's zig-zag is fuzzy with protruding fibres. The zig-zag period is ~191 px against a board thickness of ~115 px (meas.), a ratio of ~1.7. The liner is about 0.2 to 0.3 mm thick (est.).

### Microscope views (fibre networks)
- **Scales:**
  - Lens tissue bright/dark field: 1.559 µm/px at 1344 px (stated), about 1.64 µm/px in these 1280 px copies (meas.).
  - Office-paper SEM: 100 µm field over 1920 px, about 0.052 µm/px (meas.).
  - SEM 100x handmade (cactus, denim): about 0.7 to 1 µm/px (est.).
- **Fibre widths:**
  - Typical values: cotton 15 to 20 µm, hardwood 15 to 25 µm, softwood 30 to 45 µm.
  - The images agree: denim/cotton fibres are ribbon-like and twisted; office paper fibres are flattened.
- **Modalities:**
  - Bright field (dark fibres on light).
  - Dark field (fibres glow, edges brightest).
  - UV autofluorescence (blue, stitched; mood-only).
  - Confocal pseudo-colour (mood-only).
  - SEM (greyscale topography).
  - Stereo microscope through the eyepiece (blotting paper, paper towel: real colour, circular vignette).

### Raking light
- **Halfpenny emboss in white paper:**
  - A 25.5 mm coin spans about 720 px, so 0.036 mm/px (meas.).
  - With light from the left, flat paper outside the coin has SD 19 to 26 and high-pass SD 17 to 21 (verifier, meas.). That is against high-pass SD of about 4 to 8 for white papers under diffuse light or in scans (linen 4.6, recycled 6.7, watercolour scan 7.5). The papers differ, so treat the ratio of about 3 as indicative.
  - Fine fibre relief is visible everywhere, at about 0.05 to 0.2 mm (est.).
- **Arches watercolour under low sun:** high-pass SD 20 to 24 in the sharp, lit band. The whole-frame SD of about 61 is sun-and-shade stripes, not tooth (verifier, meas.).
- **1650 rag paper leaf in low sunlight:**
  - The leaf is 210 x 164 mm (title), and the photo is about 0.17 to 0.2 mm/px (est.).
  - Mean #C2A68A, SD 18.
  - Fibre knots cast pinpoint shadows. Torn top edge and a fold.

### Transmitted light (formation, laid lines, watermarks)
- **A4 bond on a light box:**
  - The sheet spans about 880 px for 210 mm, so 0.24 mm/px (meas.).
  - Formation SD is 9.9 at that scale (meas.): soft clouds 2 to 10 mm (est.).
  - Watermark letters read lighter (thinner paper).
- **Laid paper:**
  - Laid lines run about 8 to 12 per cm, and chain lines are about 20 to 30 mm apart (typical, est. here).
  - Darker bands run beside each chain line, where pulp pooled along the mould ribs. The pale sheet (`transmitted-light__laid-chain-lines-pale-watermark`, DSC00508) shows this clearly.
  - Mean colours: #B0953C (warm, aged) and #A8AAA9 (neutral).
- **Handmade against light:** cloudy formation with dark fibre bundles and inclusions in silhouette. Hemp + Zizania paper in sun is #A96C39 with SD 27.
- **Shade watermarks:** continuous-tone motifs from graded sheet thickness.

---

## 2. How appearance varies with light, scale and capture

- **Light angle beats material.** White papers measure a fine-texture (high-pass) SD of about 4 to 8 under diffuse light or in scans, and about 17 to 24 under raking light (coin emboss, Arches in focus; verifier, meas.). That is roughly 3 times more. An earlier "SD 50 to 73, 10 times" figure was wrong: it mixed in lighting gradients and sun stripes. Paper texture in a render is mostly a normal/height map plus light direction; the albedo noise should stay small. Large-scale light pools (window or blind stripes) can dominate a photo's overall SD far more than the paper does.
- **Magnification:** luma SD falls as more paper area falls inside one pixel. Construction paper is SD about 15 at macro scale and SD 2 to 4 at card scale (08). Author texture detail for the card scale (0.1 mm/px). Use the macros here to choose the *character* of the noise, not its amplitude.
- **White balance:** these images were shot under tungsten (orange; ArtByChrysti), daylight with a blue environment (copy-paper edges), cool mis-set WB (grey recycled), sunlight (crepe, rag leaf, hemp) and colour-managed scans (Bellevue repro). The paper hue barely changes, but the captured hue changes a lot.
- **Capture signatures** (useful for the requested render-environment "capture" options):
  - **Flatbed scanner:**
    - Perfectly even exposure, no perspective and no depth-of-field falloff.
    - A linear lamp lights from one side, giving faint one-sided relief.
    - Slightly warm or flat colour, very low noise.
    - See the sayo-ts washi scans and the schmod watercolour scan.
  - **Phone or compact camera:**
    - Visible JPEG blocking and sharpening halos, noise in shadows, and auto-WB drift.
    - The phone-through-eyepiece shots add a circular black vignette and a shallow, tilted focal plane.
    - See the paper towel and blotting paper.
  - **DSLR macro:**
    - Very shallow depth of field: only a band is sharp, with smooth bokeh around it.
    - Clean files.
    - See the construction paper, copy-paper edges and crepe.
  - **Light box / backlight:** formation and watermarks dominate, and surface relief vanishes (laid and A4 sheets).
- **Material behaviour at cut edges:**
  - Soft, open papers (blotting, tissue, construction, washi) show protruding fibre fuzz 0.05 to 0.5 mm (est.).
  - Coated and hard-sized papers cut cleanly.
  - Corrugated medium edges are fuzzy, while the liners stay crisp.

---

## 3. WebGL/procedural implementation hints

1. **Three noise layers per paper:**
   - Fibre (0.02 to 0.1 mm, anisotropic along the machine direction, stretch 1:3 to 1:8).
   - Formation (2 to 10 mm, soft clouds).
   - Sheet-scale variation (crinkle, cockle, crepe).
   - Map them to height first and to albedo only weakly. Default albedo SD at 0.1 mm/px: office/coated 1 to 3, construction/kraft 3 to 6, newsprint/handmade 6 to 15.
2. **Raking-light realism:**
   - Drive the visible texture with the normal map.
   - A key light 10 to 25° above the surface should bring out tooth and fibres, as in the Arches and halfpenny images.
   - The environment tab should let the light elevation go that low.
3. **Transmission map per paper:**
   - Use the formation noise as thickness and darken transmitted light where thick.
   - Laid paper: add laid lines (about 1 mm pitch) plus chain lines (about 25 mm) with soft dark bands beside them.
   - Watermarks: a thinness mask that brightens in transmission and barely shows in reflection.
4. **Washi and unryu fibres:** an overlay of curved, tapered strands (0.1 to 0.3 mm wide, 10 to 40 mm long) with 30 to 70% alpha. Make undyed fibres slightly lighter and more opaque than a dyed ground, and dyed fibres darker and more saturated than a thin ground. Add translucency so they glow in backlight.
5. **Handmade inclusions:** scatter dark fibres, confetti and leaf fragments, with sizes from the handmade section. Give them a slight height bump and partial translucency.
6. **Crepe:**
   - Normal map from strongly anisotropic noise: ridges about 0.4 mm, wavy, with branch points.
   - Add large soft folds from a low-frequency displacement.
   - Use an anisotropic highlight across the ridges.
7. **Corrugated and chipboard:** liner washboarding is a 1D sine at the flute pitch (4 to 8 mm) with irregular amplitude. Chipboard needs dark and light fleck sprites (0.1 to 1 mm) over the grey/brown base.
8. **Edges:** add a fibre-fuzz alpha fringe (0.05 to 0.5 mm) for soft papers only, and keep coated and photo papers crisp.
9. **Photo paper:** optional micro-pattern (stipple about 0.15 mm) that affects only the specular term, not albedo.
10. **Capture simulation (environment tab):**
    - Scanner: even light, slight one-sided relief, no DOF, low noise.
    - Phone: sharpening plus chroma noise plus WB drift.
    - Film: grain at 10 to 25 µm equivalent.
    - These sit on top of the paper material and should not be baked into paper albedo.

---

## 4. Image index

### Copy / printer paper
| File | What it shows |
|---|---|
| copy-paper__ream-stack-edge-macro__commons.jpg | Ream edge, stacked sheet lines (pitch ambiguous, no scale) |
| copy-paper__three-sheet-edges-shallow-dof__flickr.jpg | Fanned white sheet edges, cool cast from the environment |
| copy-paper__printed-digits-microscope__commons.jpg | Print on uncoated paper at microscope scale, fibre relief, ragged toner edges |

### Construction paper
| File | What it shows |
|---|---|
| construction-paper__magenta-surface-raking-dof__flickr.jpg | Fibrous, velvety surface in a shallow focus band |

(The seven-colour stacked-sheet photo is in 08 as `construction-paper__stacked-sheet-edges-fibrous__flickr.jpg`.)

### Cardstock
| File | What it shows |
|---|---|
| cardstock__white-linen-emboss__flickr.jpg | Linen-finish emboss, neutral white |
| cardstock__green-card-on-white-board-edge__flickr.jpg | Card edge thickness and contact shadow on white board |

### Kraft
| File | What it shows |
|---|---|
| kraft__creased-brown-paper-shives__flickr.jpg | Light kraft with shives and soft creases |
| kraft__kraft-sheet-texture__flickr.jpg | Darker unbleached kraft, fibre streaks |
| kraft__kraft-strip-flat__commons.jpg | Flat light kraft swatch (960 px) |

### Newsprint
| File | What it shows |
|---|---|
| newsprint__grey-newsprint-fibre-macro__flickr.jpg | Grey mechanical-pulp fibre felt, specks |
| newsprint__newspaper-stack-edges__flickr.jpg | Folded newspaper stack edges |

### Watercolour paper
| File | What it shows |
|---|---|
| watercolour-paper__directional-tooth-scan__flickr.jpg | Cold-press tooth, scanner light |
| watercolour-paper__white-recycled-cold-press-like-tooth__flickr.jpg | Finer, random pebbled tooth |

### Handmade paper
| File | What it shows |
|---|---|
| handmade__dark-fibre-inclusions__flickr.jpg | Dark fibre and bark inclusions (tungsten light) |
| handmade__violet-recycled-confetti-flecks__flickr.jpg | Confetti flecks in violet recycled paper |
| handmade__long-dark-fibres__flickr.jpg | Long curling dark fibres |
| handmade__grass-inclusions-mould-mesh__flickr.jpg | Mould-mesh imprint, grass, creases (side light) |
| handmade__mulberry-floral-inclusions__flickr.jpg | Mulberry crinkle, translucent leaf/flower inclusions |
| handmade__lokta-crinkled__flickr.jpg | Lokta crinkle facets |
| handmade__grey-recycled-fibre-raking__flickr.jpg | Lumpy recycled pulp under raking light (cool WB) |
| handmade__hemp-paper-surface__commons.jpg | Neutral off-white Japanese hemp paper |

### Washi, hanji, unryu
| File | What it shows |
|---|---|
| washi__pink-unryu-long-fibres-scan__flickr.jpg | Dyed pink long fibres, white-to-pink gradient (CC0 scan) |
| washi__white-unryu-dark-fibres-scan__flickr.jpg | Dark fibres and loops on white (CC0 scan) |
| washi__red-gold-leaf-flecks-scan__flickr.jpg | Gold-leaf flecks on red (CC0 scan) |
| washi__yellow-crinkled-translucent-lines-scan__flickr.jpg | Crinkle and thin lines (CC0 scan) |
| washi__white-green-fibres-crinkle-scan__flickr.jpg | Very subtle white washi (CC0 scan) |
| washi__pink-momigami-dyed-scan__flickr.jpg | Blotchy dyed washi (CC0 scan) |
| washi__unryu-heavy-scan__flickr.jpg | Colour-managed cream unryu scan |
| washi__lace-washi-holes__flickr.jpg | Lace washi holes with fibre rims |
| washi__brown-unryu-fibres__flickr.jpg | Dark brown unryu with long fibres |
| washi__hanji-pink-fibres__commons.jpg | Korean hanji, pale pink with fibres |
| washi__kozo-fuzz-woodblock-keyline-macro__commons.jpg | Kozo fuzz and ink at macro scale |

### Tissue
| File | What it shows |
|---|---|
| tissue__toilet-tissue-layers-macro__flickr.jpg | Ply separation and fluffy fibre edges (ND) |

### Crepe
| File | What it shows |
|---|---|
| crepe__gold-crepe-stretched-sunlit__flickr.jpg | Micro-crepe and stretch folds in low sun |
| crepe__orange-crepe-flat__flickr.jpg | Flat crepe ridge pattern, even light |
| crepe__yellow-blue-crepe-sheets__commons.jpg | Soft fabric-like folds of crepe sheets |

### Coated paper
| File | What it shows |
|---|---|
| coated-paper__halftone-print-microscope__commons.jpg | Crisp halftone on smooth stock, featureless paper |

### Photo paper
| File | What it shows |
|---|---|
| photo-paper__textured-surface-dot-pattern__commons.jpg | 1950s print surface dot emboss |

### Cardboard, chipboard, greyboard
| File | What it shows |
|---|---|
| cardboard__kraft-liner-surface__flickr.jpg | Box liner albedo |
| cardboard__chipboard-flecks__flickr.jpg | Flecked recycled chipboard (vignette) |
| cardboard__grey-board-recycled__flickr.jpg | Neutral greyboard |
| cardboard__recycled-pulp-board__flickr.jpg | Yellow-green recycled board |
| cardboard__corrugated-flute-cross-section__commons.jpg | Fuzzy fluted medium at the cut edge |
| cardboard__laminated-building-board-surface__commons.jpg | Faint internal structure showing through a liner |
| cardboard__flute-ridges-liner-stripped__flickr.jpg | Exposed flute ridges with torn liner residue (CC0) |

### Microscope
| File | What it shows |
|---|---|
| microscope__office-paper-sem-fov100um__commons.png | Office paper SEM, 100 µm field |
| microscope__lens-tissue-brightfield-10x__commons.png | Fibre network, 1.64 µm/px |
| microscope__lens-tissue-darkfield-10x__commons.png | Same field, dark field |
| microscope__tissue-uv-autofluorescence__commons.jpg | Fluorescent fibre network (stitched; mood-only) |
| microscope__tissue-fibre-network__commons.jpg | Denser multi-layer tissue web |
| microscope__paper-towel-surface__commons.jpg | Paper towel relief and emboss pits |
| microscope__silk-paper-confocal-false-colour__commons.jpg | Silk filaments, pseudo-colour (mood-only) |
| microscope__cactus-fibre-paper-sem-100x__commons.jpg | Plant tissue in handmade paper, SEM |
| microscope__denim-rag-paper-sem-100x__commons.jpg | Cotton rag fibres, SEM |
| microscope__blotting-paper-cut-edges__flickr.jpg | Cut-edge fibre fuzz of thick soft paper |

### Raking light
| File | What it shows |
|---|---|
| raking-light__arches-watercolour-pencil-lines__flickr.jpg | Watercolour tooth in low sun stripes, shallow focus |
| raking-light__coin-emboss-white-paper__flickr.jpg | Embossed halfpenny, scale 0.036 mm/px |
| raking-light__antique-rag-paper-sunlit__flickr.jpg | 1650 rag leaf in low sun, fibre knots |

### Transmitted light
| File | What it shows |
|---|---|
| transmitted-light__backlit-handmade-formation__flickr.jpg | Handmade formation clouds and fibre bundles |
| transmitted-light__shade-watermark-backlit__flickr.jpg | Shade watermark motifs |
| transmitted-light__a4-bond-watermarks-backlit__commons.jpg | A4 bond formation and watermark text, 0.24 mm/px |
| transmitted-light__laid-chain-lines-crowned-watermark__commons.jpg | Laid and chain lines, crowned watermark |
| transmitted-light__laid-chain-lines-pale-watermark__commons.jpg | Chain-line shadow bands |
| transmitted-light__washi-hexagon-watermark__commons.jpg | Openwork hexagon watermark in washi |
| transmitted-light__hemp-zizania-paper-sunlit__commons.jpg | Inclusion-rich paper in sun |

---

## 5. Link-only references and candidates not kept

### Commons candidates not kept (for a later pass)
- **Too small:**
  - https://commons.wikimedia.org/wiki/File:B%C3%BCttenpapier.jpg (459 px, laid handmade sheet)
  - https://commons.wikimedia.org/wiki/File:Paper_made_from_processed_elephant_dung.jpg (440 px)
- **Redundant but good:**
  - https://commons.wikimedia.org/wiki/File:Laid_watermark_-_Robert_C._Williams_Paper_Museum_-_DSC00512.JPG
  - https://commons.wikimedia.org/wiki/File:Paper_Micrograph_Cross-Polarised.png
  - https://commons.wikimedia.org/wiki/File:Paper_Micrograph_Phase.png
  - https://commons.wikimedia.org/wiki/File:Cattail-handmade-paper-1280.jpg
- **Possibly useful:**
  - https://commons.wikimedia.org/wiki/File:Scanning_electron_image_of_handmade_paper_from_old_denim_jeans_-_1,000x.jpg
  - https://commons.wikimedia.org/wiki/File:Scanning_electron_image_of_handmade_paper_from_barrel_cactus_fibers_-_500x.jpg
  - https://commons.wikimedia.org/wiki/File:Microscope_printed_paper_02.jpg (Microscope printed paper 02, 04, 05 and 06 are more fields from the same set)
- **Excluded for privacy:** https://commons.wikimedia.org/wiki/File:Newone_-_paper_board.jpg (business card with personal details)
- **Removed in verification (duplicate of 08):** https://commons.wikimedia.org/wiki/File:Construction_Paper_-pcne_(8716718762).jpg (the same photo as 08's Flickr copy)
- **Category pages that were useful:** Category:Paper_by_type, Laid_paper, Kraft_paper, Crêpe_paper, Handmade_paper, Washi, Hanji, Watermarks_in_the_Robert_C._Williams_Paper_Museum, Sugar_paper, Photographic_papers, Glassine, Onionskin.

### Flickr candidates not kept (for a later pass)
- **Hahnemühle Baryta print samples:** https://www.flickr.com/photos/angushaywood/26865474329/ (Angus Haywood, CC BY-ND 2.0). The prints are framed and too distant for surface detail.
- **Embossed white paper:** https://www.flickr.com/photos/19779889@N00/32198182492/ (arbyreed, CC BY-NC-SA 2.0). It is probably wallpaper, not card.
- **Blotting paper product shots:**
  - https://www.flickr.com/photos/craiglea/7030154661/ (Herbin)
  - https://www.flickr.com/photos/imagaday/4642197598/ (pink)

---

## 6. Gaps and open questions

**Gaps (no openly licensed real photo found in this pass):**
1. RC and baryta photo-paper surface macros under raking and specular light.
2. Glossy magazine/coated surface macro with a specular highlight (only a micrograph).
3. Felt-finish cardstock, and hot-press and rough watercolour macros.
4. Plain unprinted newsprint under a microscope, and a coated-paper SEM.
5. Few images with a scale object: only the coin, the A4 sheet and the micrographs. The ream-edge sheet pitch turned out to be ambiguous, so it is not a scale reference. A macro of the user's own papers with a mm ruler under 15 to 20° raking light would be the best calibration set.
6. Tissue paper macro (only one, ND) and construction paper (only one here after the duplicate was removed; 08 has more).
7. A clean raking-light macro of plain paper with even (not striped) light and full focus. The Arches image has sun stripes and shallow focus, so its tooth amplitude is only usable in a narrow band.
8. Washboarding of an intact corrugated liner (the cardboard image turned out to be exposed flutes).

**Questions:**
1. Should the render-environment "capture" options (scanner, phone, DSLR, film grain, VHS) apply as a post-process over the whole card, or also change the virtual light (for example, scanner = one-sided low light)? The scans here suggest the latter for realism.
2. Should the paper presets include a "backlit" mode (card held to a window), so formation and watermarks can show? The transmitted-light refs support it.
3. Is it OK to use NC and ND images as internal visual references only? They are recorded in the manifest. No pixels from them should ship in the app.
