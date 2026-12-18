# Digital and retro capture looks: reference notes

This folder has 65 example images (67 collected, 2 removed by the verifier) for extra render/capture modes: 90s computer graphics (CGA/EGA/VGA, ZX Spectrum, Game Boy, 1-bit, web-safe GIF, ANSI/ASCII, teletext, early ray-traced 3D), clean modern CG renders, office reproduction (thermal, fax, photocopy, mimeograph, risograph, dot-matrix, 1-bit scanner), historical photo processes (cyanotype, tintype/wet plate, daguerreotype) and consumer capture (instant film, disposable flash, toy camera, Super 8, webcam/CCTV, infrared, anaglyph). Each one is listed in `manifest.json` with source page, image URL, licence, author, `capture` and `realism_use`.

**Licences:** all openly licensed: CC0, public domain / PDM, CC BY, CC BY-SA, plus one BSD-licensed free-software screen (Freedoom ENDOOM). No NC or ND material. Sources: Wikimedia Commons, Flickr, OpenGameArt, the Cleveland Museum of Art open-access API and the Internet Archive. No frames or screenshots of commercial games, TV, films or proprietary software UIs were kept. The two game screens here (Freedoom) come from a free-software game. The verifier also removed a CRT photo whose screen was filled with commercial paint-program clip art (link only, section 4). Two kept files contain incidental third-party marks: a real origami book cover used as a texture in `octane-origami-photoreal-render` (lower left) and the RISO wordmark plus a college logo on `colour-test-page-inks-halftone`. Treat those areas as internal reference only.

**Capture labels.** `capture` says what the file itself is:
- `photo`: a camera photo of the object or screen.
- `scan`: a flat capture of a print, plate or film.
- `photo-composite`: real photos or scans combined into one image (the anaglyph's stereo pair; the uploader's newsletter layouts of page scans with an added caption).
- `screenshot`: a direct framebuffer or text-mode capture.
- `digital-illustration`: native pixel art, or software output that simulates a palette or display.
- `render`: 3D CG.

**Realism policy (verification pass).** 50 files are `ground-truth` and 15 are `mood-only`.
- `ground-truth`:
  - Real photos and scans of real objects.
  - Genuine device captures: the 1999 webcam file, the Trojan Room xcoffee frame (a screen capture by one of the camera's creators), and the DVR quad view (a camera photo of the DVR monitor).
  - Digital files that are the pixel-exact output of the genuine process and that the verifier's scripts found format-valid: the ZX Spectrum parrot (every 8x8 cell at most 2 colours), VGA 256 birds, Torak (Windows 16 half), the two web-safe cats (every colour on the 0x33 grid), the Atkinson and Bayer Davids, the JPEG wildcat (real encoder), and the two text-mode renders (`bbs-ansi-advert-cp437-blocks`, Freedoom ENDOOM: genuine CP437 glyphs and the 16-colour text palette).
  - For those text-mode screens, the "screenshot" is explicitly the look itself. The pixels come from the glyph renderer, not from the artist, although the ANSI advert is a 2013 pastiche. Caveat: these renders use 8-px cells, while real VGA text mode used 9-px cells at 720x400.
- `mood-only`:
  - All six 3D renders (snow globe, canopic jars, Glasses, cardboard box, books, origami). The project calibrates realism on real photos only, so a third-party render is a style target for a render preset, never measured truth.
  - The five OGA pixel-art mock-ups (EGA platformer, CGA sci-fi, Game Boy, 1-bit tiles, EGA-style portraits). They are modern pastiche where the artist placed every pixel, and some are not even format-valid. Take palettes from the (spec) lines below.
  - Two simulations that are not format-valid: the EGA 320x200 birds (a non-EGA grey #C1C1C1) and the EGA 640x350 birds (4 colours outside the 64-colour set).
  - Two resampled screens: the teletext collage and the Freedoom 3D screenshot.

**Values:**
- "(meas.)" values were measured on the files in this folder with scripts kept outside the repo (`measure.ps1`, `palette.ps1`). Mean colours are averages over the named region; luma is Rec.709 on sRGB values; "sat" is mean HSV saturation; p1/p5/p50/p95/p99 are luma percentiles.
- "(est.)" values are judged by eye.
- "(spec)" values are published hardware/format standards.
- Photo colours depend on the photographer's light and white balance, so treat hex values from `photo` files as starting points. Values from pixel-exact digital files are exact.

### Audit log (collection pass)
- Every kept file was checked for valid magic bytes (PNG 89504E47, JPEG FFD8FF, GIF 47494638), is at most 1920 px on the long side, and was viewed. Palette files were analysed for unique colours and run lengths.
- **Adapted (4):**
  - `fax__1990s-handwritten-fax-printout`: sender name and phone number in the header blanked for privacy.
  - `fax__received-junk-fax-clipart-text`: a 10-digit number in the header blanked for privacy.
  - `scanner-1bit__...`: cropped to 1920x1920 so the 1-bit dots are not resampled.
  - `teletext-mosaic__...`: cropped to the middle row of a 15-tile collage, leaving out tiles that pastiche third-party imagery (a famous street-art piece, an NFT ape).
- **Downscaled:** Cleveland "print" JPEGs (about 3400 px) and the POV-Ray "Glasses" render, to 1920 px. All pixel art and palette images are untouched (downloaded without resampling).
- **Dropped after viewing:**
  - A green Game Boy platformer screenshot: resampled, 22,127 colours.
  - A Game Boy Printer strip: Nintendo frame and logo art.
  - A Kodak single-use car photo: readable licence plate.
  - Teletext photos of broadcaster pages: TV content.
  - Xerox zine exhibition photos: other people's art.
  - Library tintypes with reuse restrictions.
  - A receipt-printer photo showing a password.
  - A scam fax.
  - Prestel `Viewdata3.png`: a proprietary service screen with its trademark.
  - `BBS Death Masters.png`: a door-game UI.
- **Rate limits:** Commons and Wikipedia API calls and `upload.wikimedia.org` answered HTTP 429 for most of the session. Commons files were finally fetched through `commons.wikimedia.org/w/thumb.php` at original width, which returns pixel-identical images (16-colour EGA file still 16 colours). Openverse's anonymous daily quota was exhausted, so Flickr search pages were used instead.

### Audit log (independent verification pass, 2026-12-18)
- **Scope:** all 67 collected files were opened and compared with their titles and descriptions.
  - **Files:** each opens, its magic bytes match its extension, and its size was checked against the source original. None is upscaled. Commons files are at native size except Glasses (downscaled from 2048x1536) and the scanner crop. Flickr files are the site's own downsizes.
  - **Licences:** every licence was re-read from its source page (Flickr licence id, Commons licence template, OGA licence field, Cleveland API, archive.org licence URL). All match the manifest and none is NC or ND.
  - **Duplicates:** source_page, image_url and Commons/Flickr/Cleveland/OGA/archive ids were checked against all manifests in folders 01-20, plus a perceptual-hash (dHash) comparison against about 1,050 images there. No duplicates found; the only near matches are intended pairs inside this folder (the two Davids, the three macaw simulations, the two web-safe cats).
  - **Measurements:** palettes, run lengths, cell validity and luma statistics were re-measured with the verifier's own scripts.
- **Removed (2; files moved out of the repo to the verifier's scratch folder, links kept in section 4):**
  - `photocopy-xerox__high-contrast-photocopy-swallowtail__flickr.jpg`: not a real photocopy. 82% of pixels are exactly 255 with zero noise in the white areas, and the wings are drawn as outlines, which is typical of a digital "stamp/photocopy" filter. The Flickr metadata names a Sony digital camera and the tags "stamp, photocopy". It would teach a filter look as ground truth.
  - `paint-program-pixel-art__amiga-paint-christmas-scene-on-crt__flickr.jpg`: the screen content is commercial Deluxe Paint clip art (the Flickr tags name Deluxe Paint, EA and 1985; it was signed by an unnamed artist and modified by a third party). That is third-party commercial software artwork filling the frame. CRT physics are covered in folder 19.
- **Renamed (2):**
  - `instant-film__expired-sx70-film-blue-cast__flickr.jpg` → `instant-film__sx70-film-black-frame-blue-cast__flickr.jpg`. The photographer's caption says the picture was about five years old and very well preserved; the film is never called expired.
  - `webcam-cctv__1991-trojan-room-coffee-pot-xcoffee-frame__wikimedia.png` → `webcam-cctv__trojan-room-coffee-pot-xcoffee-frame__wikimedia.png`. The camera dates from 1991, but Commons dates this capture to May 1995 or earlier.
- **Capture relabelled (6):**
  - `anaglyph-3d__red-cyan-church-vault`: photo → photo-composite (a stereo pair merged into one image).
  - `photocopy-xerox__1980-xeroxed-newsletter-front-page` and `mimeograph__1980-mimeographed-newsletter-pages`: scan → photo-composite (the uploader's layouts of page scans with an added blue caption).
  - `risograph__colour-test-page-inks-halftone`: scan → photo (a phone photo on carpet).
  - `risograph__pink-blue-overprint-misregistration`: scan → photo (page curvature and light falloff).
  - `thermal-print__toy-camera-thermal-print-shadow`: photo → scan (flat on pure black, luma 0 and SD 0; no table, no cast shadow).
- **realism_use relabelled ground-truth → mood-only (14):** the 6 renders, the 5 OGA mock-ups, the teletext collage (resampled) and the two Commons EGA simulations (not EGA-valid). The reasons are in the realism policy above and in each `capture_note`.
- **Descriptions and measurements corrected:**
  - **EGA 320x200:** 16 colours, but #C1C1C1 (13.2%) replaces light magenta #FF55FF. The description had listed #FF55FF.
  - **EGA 640x350:** 4 of its 16 colours are outside the EGA 64 (#E1BD19, #A2E2D9, #D63702, #2F00AF).
  - **EGA platformer:** native 640x384 (1-px runs dominate), not 320x192 at 2x.
  - **CGA mock-up:** 9 colours in every frame: both intensities of palette 1 plus #C000C0 and #FF00FF. Not CGA-valid.
  - **EGA-style portraits:** several values are off by one (#FB5454, #A70000, #FBFC54, #5454FB). The scale is about 3.9x, so cells alternate between 3 and 4 px; it was described as a clean nearest-neighbour scale.
  - **Torak:** 15 of the 16 Windows colours appear (no #0000FF).
  - **ANSI advert:** only full and half blocks, no shade glyphs.
  - **JPEG wildcat:** run 8 is the third most common run, not the second.
  - **Snow globe:** minimum luma is 0 (p1 = 3).
  - **Holga:** the vignette is about 0.1 to 0.35 at the frame edges on the snowy street, not "226 → 5". The dark corners are buildings, and the film border is only a few px.
  - **Riso swatches:** re-measured on clean strip areas. The old pink #D65E9A included label text.
  - **Small tintype:** p95 148 / p99 161, so highlights do not top out at 146.
  - **Thermal shadow print:** a self-portrait shadow, scanned flat on black.
  - **Thermal fountain:** a re-photographed older shot, about 89x57 mm.
  - **Origami render:** textured with ruled index-card paper on granite tiles (not "on lined notebook paper"), and contains a real book cover.
  - **Books render:** the page edges do have a line texture.
  - **Wet collodion:** a glass plate (ambrotype-style), and probably a clematis, not a lily.
  - **Infrared:** a Kolari-converted digital camera with false colour.
  - **Instant film:** the tree scan's contrast is exaggerated by the scanner (per the photographer); the Spectra print is a Canon scan, not photographed under cool light.
  - **DVR:** a camera photo of the monitor, not a DVR export.
  - **Fax paper:** #F6ECE1 to #FBF7EC depending on the patch.
  - **Super 8:** the frames sit in a black transfer border; p1 = 14 to 22 inside it.
- **Spot checks that held (meas.):**
  - ZX Spectrum: 15 colours, runs 4/12/32, every attribute cell has at most 2 colours.
  - Atkinson/Bayer: 2 colours; Bayer has odd runs.
  - Web-safe cats: 59 and 37 colours, all on the 0x33 grid.
  - Game Boy: 4 colours. 1-bit tiles: 74.9/25.1%.
  - Freedoom 3D: 12,798 colours. Glasses: 5.9% of pixels at 255.
  - 1999 webcam: p95 243, p99 244, p5 23, SD 85.
  - Whole-plate tintype: #4B4238, median 58, p95 137.
  - Polaroid frame #F6F5F3 (SD 1.6). Cardboard backdrop SD 2.4 to 2.8. DVR saturation 0.12. Fractal black #321621.
- **Kept with caveats:**
  - VGA 256 birds: palette entries are 8-bit values, not snapped to 6-bit DAC levels, an error of 2 levels at most.
  - Text-mode renders: 8-px cells instead of VGA's 9 px.
  - Dot-matrix portraits: identifiable children; use for the print look only.
  - Origami render and riso test page: incidental third-party marks.
  - Newsletters: political content, and the uploader levelled the paper white.

---

## 1. What defines each look

### PC palette graphics (CGA / EGA / VGA / Windows 16)
- **Resolutions and palettes (spec):**
  - CGA mode 4: 320x200, 4 colours (palette 1 = black/cyan/magenta/white, or palette 0 = black/green/red/brown).
  - EGA: 320x200 or 640x200 with the fixed 16 colours, or 640x350 with any 16 of 64.
  - VGA mode 13h: 320x200 with 256 colours chosen from 262,144 (6 bits per channel).
  - VGA 640x480: 16 colours.
- **Pixel aspect (spec):** all these modes filled a 4:3 screen. A 320x200 pixel is 1.2x taller than wide (5:6), a 640x200 pixel 2.4x, and a 640x350 pixel 1.37x. The Commons simulations are aspect-corrected to 1280x960: the 320x200 file has 4 px horizontal runs and 4.8x vertical stretching (meas.).
- **The 16 canonical colours (spec; all 16 appear exactly in `ega-16-colour-platformer-mockup`, meas.):** #000000 #0000AA #00AA00 #00AAAA #AA0000 #AA00AA #AA5500 #AAAAAA #555555 #5555FF #55FF55 #55FFFF #FF5555 #FF55FF #FFFF55 #FFFFFF.
  - Every one of the 64 EGA colours uses only 00/55/AA/FF per channel. The two Commons EGA simulations break this:
    - The 320x200 file replaces light magenta with a non-EGA grey #C1C1C1 covering 13% of the frame.
    - The 640x350 file has four colours outside the set (meas.).
    - Both are therefore mood-only for palette; take the palette from this spec line.
  - Captures made on VGA hardware use 6-bit DAC values times 4, so the same colours appear as 0x54/0xA8/0xFC. Examples: the Freedoom ENDOOM screen (#A80000, #54FEFE; its whites are stored as #FEFEFE) and, approximately, `ega-style-character-portraits` (#54FCFC, #A85400, but also off-by-one values such as #FB5454 and #A70000).
  - Brown (#AA5500) is the only warm mid-tone. That is why EGA skin, wood and sand all look orange-brown.
- **CGA:** the `cga-magenta-cyan-scifi-mockup` is CGA-inspired, not CGA-valid. It shows 9 colours: both intensities of palette 1 plus two non-CGA magentas (meas.). Use the spec line above.
- **Windows 3.x 16-colour palette (spec; 15 of the 16 appear in `Torak.gif`, which never uses #0000FF, meas.):** #000000 #800000 #008000 #808000 #000080 #800080 #008080 #C0C0C0 #808080 #FF0000 #00FF00 #FFFF00 #0000FF #FF00FF #00FFFF #FFFFFF.
- **Two different 90s looks:**
  - **Converted photos** (Commons parrots, Torak): error diffusion, with 1-px speckle everywhere and false-colour dots (magenta and green in grey fur).
  - **Hand-drawn art** (OGA mock-ups, mood-only modern pastiche): flat fills, checkerboard dithers placed by hand, 1-px outlines, 2 to 3 shading steps.
  - A "90s computer art" mode should offer both: quantise-with-diffusion for imported photos, and quantise-without-dither plus pattern dither for flat paper colours.
- **256 colours (meas., `vga-320x200-256-colour-photo`):** 256 unique colours. Banding is mild with a faint diffusion dither. Saturated colours survive; smooth skies pick up 2 to 4 visible steps. The palette entries are 8-bit values, not snapped to the 6-bit VGA DAC (only 37 of 256 are on that grid, meas.). The difference is 2 levels at most.

### 8-bit micro (ZX Spectrum)
- **Display (spec):** 256x192 pixels with one ink and one paper colour per 8x8 cell (32x24 cells). The palette has 8 hues x 2 brightness levels, giving 15 distinct colours. "Bright" applies to the whole cell.
- **Measured palette (`zx-spectrum-attribute-clash-parrot-colour-bars`):** normal #CE0000 #00C000 #0000C5 #00C0BE #CE00C3 #BDBD00 #BDBDBD; bright #FF0000 #00FF00 #0000FF #00FFFF #FF00FF #FFFF00 #FFFFFF; plus black.
- **Signature:** "attribute clash". Wherever two hues meet, the 8x8 grid shows as blocky colour boundaries, and detail inside a cell is only 2-colour dither. Runs of 4/12/32 px in the 4x file (meas.) show the 1-px grain and the 8-px cells.

### Game Boy 4-shade
- **Display (spec):** 160x144 pixels, 4 shades, 8x8 tiles. The original screen is a greenish reflective LCD with no backlight and visible ghosting.
- **Kept file (mood-only, modern pastiche):** a warm custom 4-colour palette (meas.: #FFE4C2 63.8%, #DCA456, #A9604C, #422936), so a "Game Boy" mode can expose palette presets. The lightest shade covers most of the frame.
- **Gap:** there is no genuine Game Boy Camera photo here; only photos of the camera's internals turned up.

### 1-bit dither (Mac / HyperCard style)
- **Spec:** the original Macintosh was 512x342 at 1 bit. MacPaint and HyperCard art uses fill patterns and Atkinson dithering.
- **Atkinson** (`atkinson-error-diffusion-david-180px`): spreads only 6/8 of the error (1/8 to each of 6 neighbours). Highlights burn to clean white, shadows fill solid black, and mid-tones form wormy clusters. This is the "Mac look".
- **Bayer / ordered** (`bayer-ordered-dither-david-180px`): a fixed threshold matrix. Odd run lengths 1/3/5/7 dominate (meas.), and 50% grey is a perfect checkerboard. It needs no neighbour information, so it is trivial in a fragment shader.
- **Hand-drawn 1-bit** (`1-bit-map-tiles-mockup`): 2 colours, about 25% black coverage (meas.). Hatching and stipple patterns stand in for tone.

### Web-safe GIF (1995 to 2000)
- **Spec:** 216 colours, every channel one of 00/33/66/99/CC/FF (6 levels). GIF holds at most 256 colours and only 1-bit transparency.
- **Dithered** (`216-colour-web-palette-dithered-cat`): 59 colours used, all on the 0x33 grid (meas.), and the busiest speckle in this folder. Greys become #333333/#666666/#999999/#CCCCCC mixed with off-hue dots.
- **Undithered** (`...-undithered-posterised-cat`): 37 colours, hard contour bands. A web-GIF mode should offer both.

### JPEG compression artefacts
- **Spec:** 8x8 DCT blocks, usually with 4:2:0 chroma subsampling, so colour smears over 16x16 macroblocks.
- **Ladder of artefacts** (`progressive-quality-loss-wildcat`):
  1. Ringing around high-contrast edges (whiskers).
  2. Visible block edges (run length 8 is the third most common run after 1 and 2, meas.).
  3. Each block flattened to one colour.
- **Use:** "early digital camera / phone / web" modes. Apply after any downscale, never before.

### ANSI / ASCII / text-mode art
- **Spec:** 80x25 text mode with an 8x16 font (shown 9x16 on real VGA), code page 437, and 16 foreground plus 8 background colours.
  - `bbs-ansi-advert-cp437-blocks`: 632x368 = 79x23 cells, built only from full and half blocks (no shade glyphs). Edges snap to the cell grid. Horizontal runs: 8 > 4 > 16 px; vertical runs: 16 px dominate (meas.).
  - Both text-mode files here render 8-px-wide cells; real VGA text mode showed 9-px cells at 720x400.
- **Shading** comes from the shade glyphs (light/medium/dark, about 25/50/75% coverage) and the half-blocks, which double vertical resolution to 80x50. The ENDOOM logo shows a 3-step shade gradient inside each letter (1-px runs dominate, meas.).
- **Line-printer "ASCII" art** (`1964-line-printer-picture-on-fanfold-paper`): characters overprinted on striped fanfold paper with tractor-feed holes. The picture only reads at a distance. Paper is pale grey (#C5C5C5 in this B&W photo, meas.).

### Teletext mosaic
- **Spec:** 40x24 character cells, 8 colours (black, red, green, yellow, blue, magenta, cyan, white), and 2x3 "sextant" mosaic blocks per cell, giving 80x72 mosaic pixels per page. Colour can only change at a cell boundary, and a control code takes up a cell (shown as a space).
- **Measured** (`teletext-art-collage-middle-row-crop`): the dominant colours are exactly the 8 primaries (#000000 47%, #FFFFFF, #00FF00, #FF00FF, #0000FF, #FF0000). The file was resampled by the uploader (1678 colours), so edges carry anti-aliased in-between colours that a real decoder would not produce. Mood-only for that reason.

### Early 3D render (90s ray tracing, software 3D)
- **POV-Ray** (free since 1991) look in `povray-christmas-snow-globe-raytrace` and `povray-canopic-jars-niche-scene`:
  - Hard point-light shadows, perfect mirror reflections and refraction, procedural marble/granite textures, saturated primaries (mean saturation 0.59, meas.), no global illumination, a signature in the corner.
  - Saved with a 256-colour palette (254 to 256 colours, meas.), so gradients break into 1-px stipple; run length 1 dominates.
  - Both were made recently by a hobbyist in the 90s style. They are renders, so mood-only (a style target for a "retro ray-trace" preset).
- **Software real-time 3D** (`freedoom-software-renderer-640x480`): unfiltered nearest-neighbour textures, light falling off in palette steps, and sprites. Mood only, because the file has been rescaled.

### Clean modern CG render
- **Spectrum:** from clip-art (`blender-stacked-books`: flat colours, almost no shadow, pure white background, a ruled-line texture on the page edges) through studio path-trace (`blender-cycles-cardboard-box`: visible sample noise in shadows, soft AO contact shadow, backdrop luma SD only 2.4 to 2.8, meas.) to photoreal (`octane-origami-photoreal-render`: ruled index-card texture on folded models on granite tiles, soft area light, shallow DOF; `povray-radiosity-glasses-still-life-2006`: more than 5% of pixels clipped at 255, meas.).
- All CG renders here are mood-only style targets: realism is calibrated on real photos only.
- **Tells that it is CG:** zero sensor noise or grain, perfectly straight and clean edges, ideal materials, no dust, and often a seamless backdrop.
- **For our renderer** this mode is mostly "turn off the capture simulation", plus an optional path-tracer-noise or AO look.

### Fractal / 90s CRT on slide film
- `fractint-kodachrome-slide-1990s`: banded 256-colour palette. The CRT black photographed onto slide film becomes a dark magenta-black (#321621, sat 0.55, meas.), not neutral.

### 90s computer printouts and dot matrix
- `1995-nexrad-radar-printout-scan`: a colour hardcopy with blocky pixels, a few flat colours and monospace labels printed over the image. Printed on a Tektronix solid-ink (wax) printer, per the photographer.
- `photo-booth-portrait-printouts-1970s`: computer-printed portraits from fairground photo booths (late 1970s or early 1980s, per the uploader), made of character rows. Horizontal line texture; low contrast with no true black (est.). It shows identifiable children: use for the print look only.
- **Spec (approx.):** dot-matrix print heads were typically 9 or 24 pins at about 60 to 240 dpi horizontally. Visible horizontal banding at the head pass height (about 3 mm for 9-pin, est.).

### Thermal prints (receipts, toy instant cameras)
- **Spec:** the print head is a single row of dots, commonly 8 dots/mm (203 dpi). Rolls are 58 mm (384 dots) or 80 mm (576 dots) wide. The image is 1-bit per dot (dithered), or a few levels by heat time.
- **Paper (meas.):** cool white, #EEF2FB and #E3EBF4 (sat 0.05 to 0.07).
- **"Black" (meas.):** not neutral and not deep. One print reaches luma 14 at best (brown-black); another bottoms out at luma 43 to 45 (green-black).
- **Other features:** horizontal banding along the feed direction, serrated tear-bar edges (`two-thermal-prints-torn-edges`), error-diffusion dither and a printed date stamp (`toy-camera-thermal-print-shadow`, scanned flat on black; the "shadow" is the photographer's own, as the subject). `thermal-print-fountain-scene` is a print about 89x57 mm made by re-photographing an older shot. Thermal paper fades and yellows with age and heat (not shown here).

### Fax
- **Spec (ITU-T T.4 Group 3):** 1728 pels across 215 mm (about 204 dpi). Vertically 3.85 lines/mm (standard, about 98 lpi) or 7.7 lines/mm (fine). In standard mode each pixel is about 2x taller than wide, so diagonals stair-step vertically.
- 1-bit only. Grey becomes coarse ordered dither (`received-junk-fax-clipart-text` clip-art), and there is a machine header line with date and page.
- **Paper (meas., `1990s-handwritten-fax-printout`):** warm white, #F6ECE1 to #FBF7EC depending on the patch. The junk fax's paper was levelled to pure white by the uploader's scan.

### Photocopy (xerox)
- **Look (`1980-xeroxed-newsletter-front-page`):** paper goes to pure white (median luma 254, meas., partly the uploader's levels). Toner solids are grey-black and slightly speckled. Fine lines clog or break, and grey tones collapse to black or white.
- Successive generations increase contrast and add toner specks in the white areas (est.).
- The swallowtail "photocopy" was removed by the verifier. It is a digital stamp/photocopy filter on a camera photo: 82% of pixels are exactly 255 with no noise, and the wings are drawn as outlines. It must not be used as a target for this mode (link in section 4).

### Mimeograph (stencil duplicator)
- Black oil-based ink pushed through a cut stencil. Typewriter text with uneven density and slight spread; show-through to the back; often on coloured stock (`1980-mimeographed-newsletter-pages`: the December 1979 cover and an insert on blue paper #B0CCD0, meas.; the February 1980 page on white).
- **Gap:** spirit duplicator ("ditto") purple is not covered.

### Risograph
- **Spec:**
  - The master stencil is burned by a thermal head, then each colour is printed in a separate pass with semi-transparent, slow-drying soy/rice-bran spot inks.
  - Resolution is about 300 to 600 dpi depending on the model.
- **Ink swatches** (meas. by the verifier on clean strip areas away from the label text, `colour-test-page-inks-halftone`): fluorescent pink #F46CB7, red #EE4C4A, yellow #F8E506, teal #1F7286, blue #0566C2, black #3C372B. Riso black is warm, not neutral. The file is a phone photo under room light, so these are starting points.
- **Tells:**
  - Misregistration between colour passes: coloured halos about 0.2 to 1 mm wide (est.) (`orange-black-comic-detail-grain`, `pink-blue-overprint-misregistration`).
  - Mottled, uneven solids (`gr3750-solid-green-test-print`).
  - Stochastic "grain" tints or coarse halftones (15 to 35 lpi on the test page).
  - Overprints mix subtractively (pink + blue = purple).
  - The test page's author reports about a 30% failure rate from misregistration and double feeds.

### 1-bit scanner (early 90s)
- `1994-scanner-1bit-raster-portrait-printout-crop`: a scanner that sensed grey but sent 1-bit raster data, printed and re-scanned. Pure 2 colours (meas.).
- The raster is rows of dots and dashes on a coarse grid; the most common runs are 9 to 15 px in the 2080 px original (meas.). Hair and clothing are solid black, highlights are dot-free white.

### Cyanotype
- **Chemistry:** iron salts reduce to Prussian blue where exposed. Highlights are the bare paper.
- **Fresh vs aged (meas.):**
  - Fresh prints: deep saturated blue, #0C3D60 (sat 0.87) to #2C507F (sat 0.66).
  - 1850s to 1900 museum prints: soft slate, #547397 to #728496 (sat 0.28 to 0.45), with a compressed range (luma 58 to 195, no true black or white). The Atkins fern reserve is near-neutral pale #C5CCC7, and the uncoated margin is cream #D3C09C.
- **Hand-made edges:** brush strokes of emulsion past the image (`wheat-print-brushed-edges`, `boathouse-print-brushed-border`), and paper texture through the blue. The wheat print is "hybrid": its negative was printed digitally on foil.

### Tintype / wet collodion
- **Physics:** a collodion negative on black-japanned iron reads as a positive. The emulsion is blue-sensitive, so blue skies blow out and reds go dark (spec).
- **Tonality (meas.):**
  - Low-key and warm. The whole-plate 1880s tintype has a median luma of 58 and p95 of only 137.
  - Highlights never reach white: p95 luma is about 137 to 148 (p99 161 on the small portrait), and the colour is cream/grey-brown (#7B7161 mid-tone).
- **Damage:** rust spots, varnish blisters, scratches, green oxidation at the edges, corrosion blooms. On modern plates: pour lines and uncoated edges (`modern-wet-collodion-flower-plate`, which is a glass plate with a black backing, ambrotype-style, rather than iron).

### Daguerreotype
- Image on mirror-polished silver, reproduced as cool neutral grey (#61646A, sat 0.12, meas.), with tarnish creeping in from the edges. Hand-coloured examples carry pigment on top of the image (red shirt). The plates are housed in brass mats and cases.

### Instant film (Polaroid)
- **Format (spec):** SX-70/600 integral prints have a 79x79 mm image on an 88x107 mm card with a wide bottom border. Spectra has a 92x73 mm image.
- **Frame:** a near-neutral white #F6F5F3 when scanned (luma SD 1.6, meas.). The Spectra frame reads cooler (#CEDBE2) in its Canon scan.
- **Image:** soft contrast, cyan-leaning skies, warm earth tones. The tree scan's image contrast is exaggerated by the scanner (per the photographer), so use its frame, not its tones.
- **Cool cast** (`sx70-film-black-frame-blue-cast`): a strong cyan-blue cast (#3E5C6E, sat 0.56, meas.) and chemistry streaks on a black-frame SX-70-type print. The film was not expired: the caption says the picture was about five years old and well preserved. There is no expired instant-film reference in this folder.

### Disposable flash camera
- **Spec (est.):** fixed-focus plastic lens around 30 mm at about f/10, roughly 1/100 to 1/125 s, ISO 400 to 800 film, flash range about 1 to 3 m.
- **Look (`direct-flash-bedroom-shelves`):** hard on-axis flash, saturated near surfaces (yellow wall #EDDF23, sat 0.85, meas.), fast falloff to near black (p1 = 4), visible grain.

### Toy camera (Holga)
- **Spec:** 120 film, 6x6 frame, plastic meniscus lens.
- **Vignette (meas. by the verifier, `holga-bw-snowy-street-vignette`):** across the snowy street at one height, luma falls from ~150 in the middle to ~50 at the right edge and ~15 at the left edge. That is a falloff to roughly 0.1 to 0.35 of the centre. The near-black top corners are dark buildings, not vignette, and the film-edge border is only a few px wide. Also soft corners. Expired film adds base fog and coarse grain (`holga-expired-film-pond`, TMAX 400 expired 1993).

### Super 8 frame
- **Spec:** frame 5.79x4.01 mm, 18 or 24 fps.
- **Look:** effective resolution far below the 720x576 transfer. Lifted blacks (p1 = 14 to 22 inside the black transfer border, meas.), saturation 0.27 to 0.31, slight magenta-blue cast in one frame, and a faded cyan-green sky (#7BAE9D) in the other.

### Webcam / CCTV
- **Trojan Room coffee pot** (camera from 1991; this xcoffee capture is dated May 1995 or earlier): about 130x130 px greyscale, soft and low contrast. It is a genuine screen capture by one of the camera's creators.
- **1999 consumer webcam, 640x480 (meas.):** highlights clip at luma 243 to 244, not 255 (limited-range video). Shadows are crushed (p5 = 23), the contrast is extreme (luma SD 85), whites are cyan-tinted, and JPEG smoothing is heavy.
- **DVR quad view:** low saturation (0.12, meas.), bitmap-font overlays (channel, timestamp, record icon), wide-angle distortion. It is a camera photo of the DVR monitor (bezel, slight keystone, moire), not a DVR export.

### Infrared
- Wood effect: foliage reflects near-IR, so it renders white (#ADADAE, sat 0.01, meas.), while the sky goes dark blue (#435B86, meas.). The kept file comes from an IR-converted digital camera (tagged Kolari) with false-colour processing, so the blue sky is a processing choice. The white foliage is the physical effect.

### Anaglyph 3D
- The left view goes in the red channel and the right view in green+blue. Horizontal red/cyan fringes scale with depth, and the overall colour is desaturated (#858076 mean, meas.). A card render could fake this cheaply from two camera positions.

---

## 2. WebGL2 implementation hints

1. **Pipeline order.** Render scene → capture-mode pass (tone, palette, artefacts) → output-medium pass (paper, frame, screen).
   - Keep palette quantisation at the very end, in sRGB space; the palettes above are defined in sRGB.
   - Downscale to the mode's native resolution first, then quantise, then upscale with nearest neighbour and the correct pixel aspect: 320x200 → 4:3 means each pixel is 1.2x taller.
2. **Palette quantisation.**
   - Upload the palette as a 1D texture (2 to 256 entries). Pick the nearest entry by distance in a perceptual space (OKLab is cheap enough) per pixel.
   - Use fixed palette presets for CGA, EGA, Windows 16, Game Boy, web-safe, teletext and ZX Spectrum. For VGA-256 and GIF, build an adaptive palette on the CPU with median cut or k-means on a 64x64 downsample.
3. **Dither.**
   - Ordered (Bayer 4x4 or 8x8) and blue-noise dither are single-pass in a fragment shader.
   - Floyd-Steinberg and Atkinson diffusion are serial, so run them on the CPU or in a Web Worker on the low-resolution image (320x200 is only 64k pixels), then upload as a texture.
   - Offer "hand pattern" fills (checkerboard, 25/75% stipple) for flat paper colours: they read as drawn pixel art, while diffusion reads as a converted photo.
4. **ZX Spectrum.** For each 8x8 cell, choose the best 2-colour pair (ink/paper, same brightness) and dither within the cell. This is CPU work on 32x24 cells and gives authentic attribute clash.
5. **Text modes.**
   - **ANSI:** render to an 80x25 (or 80x50 half-block) cell grid. For each 8x16 cell, choose the glyph from a small CP437 subset (space, the three shade glyphs, half-blocks, full block) plus foreground/background colours that minimise error. Use a glyph atlas texture.
   - **Teletext:** 40x24 cells with 2x3 mosaics, 8 colours, and one colour pair per cell run.
6. **JPEG look.** Do a real 8x8 DCT quantisation pass with a quality slider on the CPU, or approximate it: downsample chroma 2x, then per 8x8 block lerp towards the block mean by (1 - quality) and add ringing near edges.
7. **Thermal / fax / photocopy / scanner 1-bit.**
   - **Thermal:** 8 dots/mm on a 58 or 80 mm wide strip, error diffusion, ink colour brown-black to green-black at luma 15 to 45, paper #E3EBF4 to #EEF2FB, banding along the feed, serrated top/bottom edges.
   - **Fax:** threshold or ordered dither at 204x98 dpi (non-square), then a slight random row jitter, warm white paper and a header text line.
   - **Photocopy:** contrast curve (S-curve, gamma about 2), threshold with noise, toner speckle in the whites (0.1 to 0.5 mm, est.), line clogging (dilate then erode by 1 px), and slight edge darkening.
8. **Risograph.** Separate into 1 to 3 spot inks with the swatches above. Each ink layer gets its own stochastic grain or halftone screen and its own random offset of up to 1 mm. Multiply the layers over the paper, then add mottling noise (2 to 10 mm scale) to solids.
9. **Historical processes.**
   - **Cyanotype:** luma → LUT from paper white to Prussian blue (#0C3D60 fresh, #547397 aged), with an "age" slider and a brushed-edge mask.
   - **Tintype:** a blue-channel-weighted mono conversion (reds go dark), a warm brown tint, highlights capped at luma about 150, edge vignette and oxidation, scratch overlay.
   - **Daguerreotype:** cool grey, tarnish halo at the edges, optional angle-dependent negative flip.
10. **Consumer capture.**
    - **Disposable flash:** inverse-square falloff from an on-axis point light, saturation boost, grain.
    - **Holga:** radial vignette from 1.0 in the centre to about 0.1 to 0.35 at the frame edges (meas.), edge blur.
    - **Instant film:** frame geometry from the spec above, soft shoulder, cyan sky bias.
    - **Super 8:** downscale to about 360 px wide, grain, lifted blacks, gate weave (sub-pixel jitter per frame) and a dust overlay.
    - **Webcam 1999:** 320x240 or 640x480, clip at 243, crushed shadows, cyan white balance, heavy JPEG.
    - **CCTV:** desaturate to about 0.1 saturation, add barrel distortion and a bitmap-font timestamp.
11. **Clean CG render.** Bypass the capture simulation. Optionally add a path-tracer-noise slider (low-sample noise in shadows only) and an AO contact-shadow boost. No grain, dust or vignette.
12. **Christmas angle.** `povray-christmas-snow-globe-raytrace` shows that the retro modes suit seasonal cards. A "1992 ray-traced greeting" preset is the hard shadows + chrome + 256-colour dither combination.

---

## 3. Image index

### PC palette graphics
| File | What it shows |
|---|---|
| pc-palette-graphics__ega-320x200-16-colour-photo-dither__wikimedia.png | Photo in EGA-style 16 colours, 320x200, aspect-corrected (mood only: one non-EGA grey) |
| pc-palette-graphics__ega-640x350-custom-16-of-64-photo-dither__wikimedia.png | Same photo, 640x350 with a custom 16 (mood only: 4 non-EGA colours) |
| pc-palette-graphics__vga-320x200-256-colour-photo__wikimedia.png | Same photo, VGA 256 colours |
| pc-palette-graphics__vga-640x480-16-colour-windows-palette-dither__wikimedia.gif | Windows 16-colour dither vs 256-colour comparison |
| pc-palette-graphics__ega-16-colour-platformer-mockup__opengameart.png | Hand-drawn EGA art, exact 16 colours (mood only) |
| pc-palette-graphics__cga-magenta-cyan-scifi-mockup__opengameart.gif | CGA-inspired magenta/cyan, animated (mood only, not CGA-valid) |

### 8-bit micro, Game Boy, 1-bit, web-safe
| File | What it shows |
|---|---|
| 8bit-micro-graphics__zx-spectrum-attribute-clash-parrot-colour-bars__wikimedia.png | ZX Spectrum 15 colours, attribute clash, colour bars |
| gameboy-4-shade__warm-4-colour-farm-scene__opengameart.png | 4-colour Game Boy-style scene (mood only) |
| one-bit-dither__1-bit-map-tiles-mockup__opengameart.png | Hand-drawn 1-bit patterns (mood only) |
| one-bit-dither__atkinson-error-diffusion-david-180px__wikimedia.png | Atkinson dither (Mac look) |
| one-bit-dither__bayer-ordered-dither-david-180px__wikimedia.png | Bayer ordered dither |
| web-safe-gif__216-colour-web-palette-dithered-cat__wikimedia.png | 216-colour web palette, dithered |
| web-safe-gif__216-colour-web-palette-undithered-posterised-cat__wikimedia.png | 216-colour web palette, banded |
| jpeg-compression__progressive-quality-loss-wildcat__wikimedia.png | JPEG artefact ladder, 8x8 blocks |

### Paint programs, text modes, teletext
| File | What it shows |
|---|---|
| paint-program-pixel-art__ega-style-character-portraits__opengameart.png | EGA portraits with approximate VGA-DAC colour values (mood only) |
| ansi-ascii-text-art__bbs-ansi-advert-cp437-blocks__wikimedia.png | BBS-style ANSI art, CP437 full/half blocks, 8x16 grid |
| ansi-ascii-text-art__freedoom-endoom-80x25-text-mode-logo__wikimedia.png | 80x25 text-mode logo with shade glyphs |
| ansi-ascii-text-art__1964-line-printer-picture-on-fanfold-paper__wikimedia.jpg | Line-printer character picture on fanfold paper |
| teletext-mosaic__teletext-art-collage-middle-row-crop__wikimedia.png | Teletext mosaic art, 8 colours (mood only, resampled) |

### 3D and CG
| File | What it shows |
|---|---|
| early-3d-render__povray-christmas-snow-globe-raytrace__archiveorg.png | POV-Ray Christmas snow globe, 256-colour dither (mood only) |
| early-3d-render__povray-canopic-jars-niche-scene__archiveorg.png | POV-Ray hard shadows, procedural textures (mood only) |
| early-3d-render__freedoom-software-renderer-640x480__wikimedia.png | Software-rendered 3D (mood only) |
| cg-render__povray-radiosity-glasses-still-life-2006__wikimedia.png | Photoreal radiosity still life (mood only) |
| cg-render__blender-cycles-cardboard-box__flickr.jpg | Path-traced cardboard, sample noise (mood only) |
| cg-render__blender-stacked-books__flickr.jpg | Clip-art 3D render (mood only) |
| cg-render__octane-origami-photoreal-render__flickr.jpg | Photoreal paper origami render (mood only; real book cover lower left) |
| fractal-90s__fractint-kodachrome-slide-1990s__flickr.jpg | 90s fractal shot from CRT on slide film |

### Office reproduction
| File | What it shows |
|---|---|
| computer-printout-90s__1995-nexrad-radar-printout-scan__flickr.jpg | 1995 colour hardcopy, blocky pixels |
| dot-matrix-print__photo-booth-portrait-printouts-1970s__flickr.jpg | Character-printed portraits |
| thermal-print__toy-camera-thermal-print-shadow__flickr.jpg | Thermal dither, date stamp, scanned flat on black |
| thermal-print__two-thermal-prints-torn-edges__flickr.jpg | Serrated edges, banding, weak black |
| thermal-print__thermal-print-fountain-scene__flickr.jpg | High-contrast thermal photo print |
| fax__1990s-handwritten-fax-printout__flickr.jpg | 1995 fax, handwriting stair-steps (header blanked) |
| fax__received-junk-fax-clipart-text__flickr.jpg | Fax clip-art dither (number blanked) |
| photocopy-xerox__1980-xeroxed-newsletter-front-page__flickr.jpg | Photocopied newsletter (uploader's layout of scans) |
| mimeograph__1980-mimeographed-newsletter-pages__flickr.jpg | Mimeograph on blue and white paper (uploader's layout of scans) |
| risograph__colour-test-page-inks-halftone__flickr.jpg | Riso ink swatches, halftones, overlaps |
| risograph__gr3750-solid-green-test-print__flickr.jpg | One-colour riso solids |
| risograph__orange-black-comic-detail-grain__flickr.jpg | Riso grain and misregistration close-up |
| risograph__pink-blue-overprint-misregistration__flickr.jpg | Two-colour overprint, misregistration |
| scanner-1bit__1994-scanner-1bit-raster-portrait-printout-crop__wikimedia.png | 1994 1-bit scanner raster |

### Historical photo processes
| File | What it shows |
|---|---|
| cyanotype__anna-atkins-fern-photogram-1850s__cleveland.jpg | Aged cyanotype photogram |
| cyanotype__dow-city-island-landscape-c1900__cleveland.jpg | Aged camera cyanotype, compressed range |
| cyanotype__wheat-print-brushed-edges-watercolour-paper__flickr.jpg | Fresh cyanotype, brushed edges |
| cyanotype__boathouse-print-brushed-border__flickr.jpg | Deep fresh blue, brushed border |
| tintype-wetplate__small-tintype-portrait-rust-varnish-blisters__cleveland.jpg | Tintype damage: rust, blisters |
| tintype-wetplate__whole-plate-tintype-1880s-staged-scene__cleveland.jpg | Low-key whole-plate tintype |
| tintype-wetplate__damaged-tintype-woman-scratches-corrosion__flickr.jpg | Heavy scratches and corrosion |
| tintype-wetplate__modern-wet-collodion-flower-plate__flickr.jpg | Modern wet plate, pour lines |
| daguerreotype__half-plate-landscape-falls-tarnish__cleveland.jpg | Daguerreotype, tarnish |
| daguerreotype__hand-coloured-portrait-in-case__cleveland.jpg | Hand-coloured daguerreotype in case |

### Consumer capture
| File | What it shows |
|---|---|
| instant-film__polaroid-scan-tree-white-frame__flickr.jpg | Polaroid frame geometry and colour |
| instant-film__1990s-polaroid-spectra-coast-print__flickr.jpg | Spectra format print |
| instant-film__sx70-film-black-frame-blue-cast__flickr.jpg | Black-frame SX-70-type print, cool blue cast (not expired) |
| disposable-flash__direct-flash-bedroom-shelves__flickr.jpg | On-axis flash, falloff |
| disposable-flash__single-use-800-film-garden-path__flickr.jpg | Single-use camera outdoors |
| toy-camera__holga-bw-snowy-street-vignette__flickr.jpg | Holga vignette |
| toy-camera__holga-expired-film-pond__flickr.jpg | Expired film grain and fog |
| super8-frame__1972-frame-roadside-store__flickr.jpg | Super 8 frame, lifted blacks |
| super8-frame__1972-frame-street-through-windscreen__flickr.jpg | Super 8 frame, faded cyan sky |
| webcam-cctv__trojan-room-coffee-pot-xcoffee-frame__wikimedia.png | First webcam frame in its X client |
| webcam-cctv__1999-webcam-selfie-640x480__flickr.jpg | 1999 webcam clipping and cast |
| webcam-cctv__dvr-four-camera-quad-view__flickr.jpg | CCTV quad view with overlays, photographed off the monitor |
| infrared__ir-film-look-tree-wood-effect__flickr.jpg | Infrared Wood effect (converted digital camera, false colour) |
| anaglyph-3d__red-cyan-church-vault__flickr.jpg | Red/cyan anaglyph |

---

## 4. Candidates not kept (link only)
- https://commons.wikimedia.org/wiki/File:Viewdata3.png: Prestel page photo; proprietary service screen with a trademark.
- https://commons.wikimedia.org/wiki/File:BBS_Death_Masters.png: CC BY-SA 4.0 BBS door game with ANSI art. Left out as a game UI; a possible extra ANSI reference if the user is fine with it.
- https://commons.wikimedia.org/wiki/File:Michelangelo%27s_David_-_Floyd-Steinberg.png: the third dither of the David set (public domain); not downloaded, to save a slot.
- https://commons.wikimedia.org/wiki/File:Color_dithering_on_a_towel.jpg and https://commons.wikimedia.org/wiki/File:Composite_image_demonstrating_dithering_effect.png: CC BY-SA 4.0 dithering demonstrations, not downloaded.
- https://commons.wikimedia.org/wiki/File:AAlib-gradient.png and https://commons.wikimedia.org/wiki/File:Arachne_EGA_Mode.png: GPL licence (software screenshots), skipped.
- archive.org "The CRT Photo Archive" (CC BY-NC) and the Cherryhomes Amiga Deluxe Paint pictures (CC BY-ND): excellent CRT and paint-program references, but NC/ND, so not downloaded.
- https://www.flickr.com/photos/9198432@N02/3215852971/: "swallowtail photocopy" (CC BY 2.0). Removed by the verifier: a digital stamp/photocopy filter on a camera photo, not a real photocopy.
- https://www.flickr.com/photos/35448539@N00/5275518421/: "DPaint Noel", an Amiga CRT photo (CC BY 2.0). Removed by the verifier: the screen is filled with commercial Deluxe Paint clip art. It is still a good link for CRT scanlines and bloom.

## 5. Gaps and open questions
- **Missing looks:**
  - No genuine Game Boy Camera photo.
  - No ditto (spirit duplicator) purple print.
  - No early-2000s 0.3 MP digicam or flip-phone photo.
  - No VHS or CRT screen captures, and no CRT photo since the Amiga photo was removed. See folder 19 for CRT/VHS.
  - No demoscene artwork: licences found were unclear or ND.
  - No expired instant film. The SX-70 print turned out not to be expired.
  - Only one real photocopy reference (the 1980 newsletter, whose paper white the uploader partly levelled). A plain scan of a multi-generation photocopy would help.
  - No format-valid genuine EGA or CGA framebuffer capture. The Commons EGA simulations contain stray colours and the CGA mock-up is not CGA-valid, so the (spec) palettes are the reference.
  - Thermal: no photo of a print lying on a table (the shadow print is scanned on black).
- **Teletext** comes from a single resampled collage. Real decoder output (pixel-exact sextants, with SAA5050 character rounding) would be a better reference.
- **Commons rate limiting** cut search breadth. Most Commons files were picked from known titles rather than broad category browsing.
- **Open questions for the user:**
  - Should the "90s computer art" mode apply to the whole frame (screen capture of a 1992 paint program) or only to the printed/displayed image inside a physical capture (for example, the art shown on a CRT and photographed)?
  - Should risograph, thermal and fax modes reproduce the card as a reproduction print (whole card reprinted), or simulate a photo of such a print lying on a table?
