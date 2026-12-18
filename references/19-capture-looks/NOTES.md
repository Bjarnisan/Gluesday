# Capture looks (film, VHS, CRT, digital camera, phone, scanner): reference notes

This folder covers how the finished image is captured, as opposed to what is being captured. It backs the capture modes in the render environment tab: grainy film, VHS, CRT, digital camera (DSLR and compact with flash), phone camera and flatbed scanner.

It holds 52 images (53 collected, 1 removed by the independent verifier), all listed in `manifest.json` with source page, image URL, license and author:

| Subtopic | Count |
|---|---|
| film | 9 |
| crt | 12 |
| vhs | 9 |
| compact-flash | 6 |
| phone | 6 |
| dslr | 5 |
| scanner | 5 |

**Real vs rendered:** every file is a real photograph, a real scan, or a frame from a real videotape. There are no 3D renders, mockups, synthetic textures, AI images or glitch-effect overlays. The `capture` field says `scan` (film scans and flatbed scans, 14 files) or `photo` (camera photos and video frames, 38 files). `realism_use` is `ground-truth` for 49 files and `mood-only` for 3.

**Licenses:**
- Wikimedia Commons: CC0, public domain, CC BY 2.0-4.0, CC BY-SA 2.0-4.0, and Flickr Commons "no known copyright restrictions".
- Internet Archive: Public Domain Mark, CC0 and CC BY-SA 3.0.
- One frame is **CC BY-ND 4.0** (`vhs__home-christmas-tree-wrapping-1988`). Use it as internal reference only and never ship a modified copy.

Videos and pages showing copyrighted TV content are links only (section 5).

**Scale conventions:**
- **Film:** 1920 px across a 36 mm frame is about **0.019 mm of film per px**. The exception is the two HP5 files, which span about 70 mm of film (135 film in a 6x7 camera), so about 0.036 mm per px. Grain figures are for the 1920 px thumbnails, which are downsampled 1.5-4.7x from the uploaders' scans, so the original grain is stronger than measured here.
- **Video:** frames are 640x480 or 720x540/486. One px is one sample of a 4:3 SD frame, with about 480 visible lines (NTSC) or 576 (PAL).
- **App output:** an A6 card at 1500 px is 0.1 mm/px, as in folder 08. A VHS-mode output should be rendered at SD resolution and then upscaled, never filtered at 1500 px.

**Value labels:**
- **(meas.)** values were measured on the files in this folder:
  - Mean colours are patch averages.
  - "high-pass SD" (HP) is the standard deviation of pixel minus its 5x5 box mean. It is computed for luma (Rec.709) and for the chroma differences R-G and B-G, in 0-255 units, and works as the grain or noise amplitude.
  - Edge widths are the 10-90 % rise of Y, Cb and Cr (BT.601), averaged along a band crossing one edge.
- **(est.)** values were judged by eye.
- **(spec)** values are commonly published format figures, quoted approximately.

### Audit log (quality pass)

#### Independent verifier pass (2026-12-18)
- **Scope:** I re-checked all 53 files that were delivered:
  - Magic bytes, size (15 KB-8 MB), decode, and manifest coverage.
  - Viewed at reduced size and as 1:1 or 2x crops.
  - Licence, author and camera EXIF re-read from the Commons API and the Internet Archive metadata API for every file.
  - Duplicates checked by source page and image URL against every other folder, plus a perceptual hash (dHash) across all folders.
  - Spot re-measurements of the quoted colours and high-pass values. These matched within patch-to-patch variation: fog grain, Sony black bar #39322A, green bar HP 37, A6400 chroma, Dresden sky, Cussons paper and folded-letter mottle.
- **All 52 kept files are real photographs, scans, or frames from real tapes.** No renders, synthetic textures, AI images or added effects were found.
- **Removed (1):**
  - `vhs__betacam-colour-bars-mistracking__archive.jpg`. The still was decoded from the Archive's low-bitrate MP4 derivative. At 2x it is dominated by 8-16 px codec macroblocks, and the "diagonal bands" its description claimed are not visible. A renderer would learn compression blocking as a tape artefact. Its layout also nearly duplicates the kept clean-bars frame (dHash distance 1).
  - The file is kept outside the project in the verifier scratch folder. For bad tracking, watch the source clip (archive.org/details/SMPTEColorBarsBadTracking, about t = 8-12 s).
- **Renamed (3), because the old names described the image wrongly:**
  - `compact-flash__coolpix2000-paper-tree-flash` is now `compact-flash__coolpix2000-painted-board-tree-flash`. The tree is glossy-painted hardboard or plywood (screwdriver and wooden trunk strips in frame), not paper.
  - `compact-flash__a40-gingerbread-doily-flash` is now `compact-flash__a40-gingerbread-paisley-mat-flash`. The "doily" is a gold-on-red paisley mat (brocade or foil), not a paper doily.
  - `crt__trinitron-text-scan-band` is now `crt__trinitron-text-grille-misconvergence`. The bright strip is a highlighted on-screen menu row, not a scan band. The uploader says the exposure was longer than 1/25 s precisely so that the scanlines merge.
- **Descriptions corrected:**
  - **HP5 rink and locker room:** these are *sprocket-hole photography*, 35 mm film exposed across its full width in a Pentax 6x7 (Commons category "Taken with Asahi Pentax 6x7"). The earlier note said the Pentax 6x7 claim conflicted with 135 film; in fact both are true. The holes overlap the picture, which a normal 35 mm camera never does (see the film border notes below). The scale of these two files is about 0.036 mm/px.
  - **Slot mask geometry, re-measured against the 1 mm bar:** column pitch 0.63 mm (was "about 0.7"), vertical slot pitch 0.59 mm, openings about 0.3 x 0.5 mm (was 0.2 x 0.6), tie bars about 0.1 mm.
  - **Mangled-VHS tracking band:** the band sits 22-29 % from the top, rows 107-139 of 480, with a second streak at 34 %. It is not in "the top fifth".
  - **U-matic dropout bar:** about 17 px of 540, roughly 15-16 frame lines (was "about 6 lines"), at 76-79 % of the height.
  - **Defocused-tree bokeh discs:** 55-65 px at 1280 px (was 30-40).
  - **Paper-star bokeh:** the camera is not recorded, so the "dslr" label is an inference. The discs are polygonal with lens-dust specks, which proves optical blur rather than phone portrait mode. They are about 95-100 px across. "Cat's-eye towards the edge" is only slight.
  - **HP cream verse card:** high-pass SD re-measured at 2.1-2.7 in clean patches. The paper is near-clipped, not textureless.
  - **Deseronto cards:** dated about the 1920s by the archive, not the 1930s.
  - **Cussons card:** the blue line at the card edge is a printed border, not shadow. The lid is a real off-white (#F4F4F3-#F7F7F7), not padding.
  - **MOHAI:** the film stock (Superia X-TRA 800) and camera (Leica CL) are confirmed by Commons categories.
  - **Fog grain file:** shot in 1980 and scanned in 2014. Its clipped black tree line has no grain.
  - **Sony KV-1370R:** a Trinitron, so its face is cylindrical, not spherical.
  - **"Fatty" TV:** a Trinitron, confirmed by its Commons category.
- **Authors made specific:**
  - Defective CRT dot: the Commons user is literally named "\ldblquote".
  - Coolpix 2000 tree: Commons user Avatar.
  - Casa mia: Massimilianogalardi.
  - Cussons scan: uploaded by Historian 1875.
- **Cross-folder duplicates (outside 01-13, kept on purpose):**
  - `dslr__d4s-vintage-cards-flatlay` is the same Commons file as `16-paper-on-tables-lighting/greeting-card__vintage-christmas-cards-pile-daylight` (dHash distance 0).
  - `compact-flash__casio-advent-parcels-flash` is the same Commons file as `18-special-papers-materials/christmas-wrap__wrapped-presents-pile-red-black`.
  - Both serve a different role here and are noted in their capture_note. No duplicates of folders 01-13 were found. The other dHash hits (distance 2-10) pair low-structure images here (mangled VHS, slot mask) with paper textures elsewhere. They have different source pages and different subjects, so they are hash false positives.
- **Kept with caveats:**
  - `phone__camcorder-still-paper-snowman` is still a camcorder used as a small-sensor proxy.
  - `phone__iphone6-charity-cards-shop` is dominated by charity logo banners. It is CC BY-SA, for the capture look only.
  - The choir and dancers VHS frames and the HP5 locker room show identifiable people at public or club events. They are kept as internal reference only.

#### Researcher pass
- **File checks:** all 53 files passed every check:
  - JPEG or PNG magic bytes.
  - Size between 15 KB and 8 MB.
  - Decodes.
  - Exactly one manifest entry each.
- **Viewing:** every file was viewed at reduced size and as a 1:1 crop to confirm real structure (grain, phosphor, sensor noise, paper fibres). The crops also confirmed that none of the artefacts are added effects.
- **Rejected:**
  - "Halamber" flatbed scan: the description says it is a 3D anaglyph, so its red/cyan fringes are constructed, not a scanner artefact.
  - Synthetic CC0 CRT texture PNGs.
  - Three CRT diagram composites: "CRT pixel array", "Shadow mask vs aperture grille" and "Pixel geometry 01".
  - "Tricolour television close up" (a broadcast frame).
  - AV Artifact Atlas clips whose picture is a TV interview: head switching, dropout, chroma noise, sync loss and skew.
  - A 1983 commercial VHS cartoon.
  - A "tracking" clip whose picture appears to be computer-generated.
  - Two advent calendars and a cracker box dominated by copyrighted commercial artwork.
  - Postcards with Norman Rockwell art.
  - A compact-flash photo with added digital text.
  - A selective-colour edited film-box photo.
  - Watermarked scanography and a face scanography.
  - A VHS-static clip too dark to be useful.
  - Home-video frames showing close family faces.
  - One California Revealed tape marked as copyrighted (calauem_006525).
- **Corrections and caveats:**
  - Two analog-video sources are **not VHS**:
    - The boat-parade tapes are U-matic SP.
    - The SMPTE bars are Betacam SP.
    - Both are kept under `vhs` as analog-video references, and their capture notes say so.
  - `phone__camcorder-still-paper-snowman` is a Sony camcorder in stills mode, used as a small-sensor proxy.
  - The HP5 rink and locker-room files say "Pentax 6x7" in the Commons description, while the sprocket holes and 18A/19 frame numbers show 135 film. The verifier resolved this: it is 135 film shot in the 6x7 camera.
  - The film stock of `film__colour-neg-interior-minilab-scan` is not stated in its EXIF (only the Pakon scanner is). The verifier found it in the Commons categories.
- **Duplicates:**
  - No file duplicates anything in folders 01-13 (checked by source page and image URL).
  - Near-duplicates were thinned out: one frame per scene. The SMPTE bars were kept as a clean/mistracking pair, but the verifier later removed the mistracking frame.
- **Sourcing limits:**
  - Openverse returned a daily quota block (Retry-After about 19 h) and the Unsplash API needs a key, so no Flickr-wide CC search was possible.
  - Commons originals are rate-limited, so 1920 px or smaller thumbnails were used.
  - Video frames were decoded locally from openly licensed MP4s, or taken from the Archive's own frame thumbnails.

---

## 1. Quantitative visual characteristics per subtopic

### Film (grainy 35 mm, B&W and colour negative)
- **Grain amplitude peaks in the midtones and collapses in the deepest shadows and brightest highlights (meas.):**

  | File | Luma 18-52 | Luma 130-200 | Luma 238 |
  |---|---|---|---|
  | `film__bw-heavy-grain-fog-mountains` | | 30 (at 176) | 8.3 |
  | `film__hp5-locker-room-interior-grain` | 3.0 (at 23) | 24.7 (at 132) | |
  | `film__hp5-rink-rebate-sprocket-holes` | 9.2 (at 52) | 17.8 (at 202) | |
  | `film__bw-night-street-halation-1989` (B&W night sky) | 6.3 (at 18) | | |

  Values are HP luma SD. The verifier re-measured the fog file: 31.7 at luma 171, 33.0 at luma 127, 6.7 at luma 241, and 0.13 in the clipped black tree line at luma 15. The shape is roughly a hump: `sd(L) ~ k * L(1-L)`, with L in 0-1 and sd in 0-255 units. The fitted k is 99 (HP5 wall), 108 (HP5 ice) and 140 (fog). Use k of about 100-140 for "a lot of grain" at 1920 px (meas. fit).
- **Colour negative grain (meas.):**
  - Luma HP is 15-19 in the midtones.
  - Chroma HP is 2-5, so about 20-30 % of the luma amplitude. B-G is usually the larger term: Superia-type wall 3.7/4.5, redscale 2.2/4.2.
  - Night shadows still carry chroma grain: the 2002 Dresden sky has luma 16 with HP 9.1 and chroma 1.5/1.3.
- **Shadow colour:**
  - Underexposed colour-negative scans lift and tint blacks green-cyan. The Dresden sky is #091210 (meas.), not neutral.
  - The tungsten market lights stay deep orange because film has no auto white balance. Expect about 2700-3200 K sources to render at roughly #FFB060-#FFD090 in highlights (est.).
- **Halation and bloom:**
  - Point lights grow a soft skirt about 1-3 % of the frame width (est., NY 1989 and Neopan street).
  - Colour film halation is usually reddish-orange on the skirt (est.). There is no openly licensed CineStill 800T scene reference here, so treat red-halo strength as a design choice.
- **Grain structure:**
  - Clumpy and isotropic, about 1.5-3 px clumps at 1920 px, which is roughly 0.03-0.06 mm on film (est.).
  - Monochrome for B&W (chroma HP 0, meas.).
  - In colour, mostly luma-correlated with independent dye-layer speckle.
- **Border option:** the HP5 files show the rebate.
  - "SAFETY FILM ILFORD" edge print and frame numbers such as 18A, 19, 19A.
  - Rounded rectangular sprocket holes, about 2.8 x 2.0 mm at 4.75 mm pitch (spec, 135 perforation).
  - Both files are *sprocket-hole photography*: 135 film in a Pentax 6x7, so the scene runs through the perforation strip.
  - In a normal 35 mm camera, the 24 x 36 mm frame stops about 2-3 mm short of the holes (spec). A realistic default border is therefore:
    - the picture;
    - a black unexposed rebate band (black in a positive scan);
    - the holes and edge print inside that band.
  - Use the HP5 files for hole shape, spacing and lettering, and offer "sprocket-hole" (picture through the holes) only as an optional style.
- **Small formats:** the 110 redscale file (13 x 17 mm negative) shows the extreme end, with grain amplitude 15-19 over the whole frame and a strong colour cast.

### VHS and other analog videotape
- **Chroma vs luma resolution is the defining look.** On the real 1999 VHS frames:
  - Luma edges rise over 1-5 px at 720 px wide.
  - Chroma edges spread over **16-30 px** (meas.), which is **5-10x wider than luma**.
  - Both chroma channels smear, but not equally: the purple dress measures Cb 30 / Cr 16 px, and the red sweater Cb 21-25 / Cr 25-27 px.
  - Betacam SP bars spread chroma over only 10-12 px at 640 px (meas.).
  - Published figures (spec, approx.): VHS luma about 3 MHz (about 240 TVL), VHS chroma about 0.4-0.5 MHz (about 30-40 TVL), Betacam SP chroma about 1.5 MHz.
- **Softness:**
  - Flat areas have almost no high-frequency content: white hull HP 0.56, gym floor 3.4 (meas.). Fine textures, paper fibres included, are wiped out.
  - Wrapping paper in the 1988 home video reads as smeared bright patches.
- **Low-light camcorder noise:**
  - Luma HP about 6 in the shadows and chroma about 1.1 (meas., 1988 brick wall).
  - Noise is stretched horizontally (est.) and colours desaturate.
- **Tape snow (no signal):**
  - A black field with 1-line-tall horizontal streaks about 5-60 px long.
  - Mean luma 17, HP 9.5, chroma 0 (meas.); the colour killer is on.
- **Tracking noise:**
  - A band of white and rainbow streak noise. In the Mangled VHS frame it is about 35 lines tall (7 % of the height) and sits 22-29 % from the top: a solid white streak on rows 107-116 of 480 and broken streaks to row 139. A second thin streak sits at 34 % (meas., row profile).
  - Bands drift vertically as tracking changes, so animate the position rather than pinning it to the top or bottom.
  - Line-by-line horizontal displacement of a few px next to the band.
  - When tracking is badly off, noise bands sweep the whole picture and colours smear and shift hue. The SMPTE bad-tracking clip shows this, but its decoded stills are dominated by codec blocks; watch the clip (source page of `vhs__betacam-colour-bars-reference`) instead.
- **Head switching (est.):**
  - VHS switches heads a few lines before vertical sync, so the bottom about 4-8 lines of the visible frame are torn sideways.
  - The U-matic tape-start frame shows a related full-width clipped white bar, 17 px of 540 (about 15-16 frame lines, 8 per field), at 76-79 % of the height (meas.).
  - No openly licensed non-TV VHS frame with a clean head-switch tear was found (see gaps).
- **Light sources:**
  - Christmas bulbs and blow-moulds bloom into soft blobs and clip early.
  - Bright objects can leave lumatrails, horizontal smear to the right (AVAA Lumatrails).
- **Frame borders:** black side borders a few px wide and a softened left edge are common in capture cards (est., mangled frame).
- **Caveat:**
  - IA thumbnails and decoded MP4 frames went through H.264 (4:2:0) before JPEG. That adds about 2 px of chroma blur at 720 px.
  - This is small next to the 16-30 px tape smear, but it means the measured chroma widths are an upper bound.

### CRT
- **Mask types (three looks):**

  | Type | References | Pattern | Typical pitch |
  |---|---|---|---|
  | Delta shadow mask | `crt__shadow-mask-delta-triads-macro` | round RGB dots in triangular triads | about 0.25-0.28 mm on monitors (spec) |
  | Slot mask | `crt__tv-slot-mask-white-12`, `crt__slot-mask-metal-1mm-scale` | vertical slots, staggered half a slot per column | 0.63 mm column pitch, 0.59 mm vertical slot pitch (meas. against the 1 mm scale bar) |
  | Aperture grille (Trinitron) | `crt__aperture-grille-*`, `crt__trinitron-text-grille-misconvergence`, `crt__sony-tv-colour-bars-viewing-distance` | continuous vertical stripes | |

  - Slot-mask openings are about 0.3 x 0.5 mm with rounded, bevelled ends. Tie bars between slots are about 0.1 mm (meas.).
  - Aperture grilles show 1-2 thin horizontal damper-wire lines across the screen (spec). `crt__aperture-grille-damper-wire` probably shows one (est.).
- **Phosphor colours:** red-orange, green and blue stripes or dots on a black matrix. The black gaps are about 1/3 of the stripe width (est.). Phosphor inside a stripe is granular.
- **Scanlines:**
  - Visible as dark horizontal gaps between beam traces, most clearly on bright flat fields and teletext.
  - On the Sony TV at viewing distance, the green bar carries HP luma 37 at 1920 px (meas.) purely from scanline and phosphor texture.
- **Black level in a room:**
  - The screen is never black. The black bar of the Sony TV is **#38312B** (luma 50, meas.) from warm room light.
  - An unlit Teco screen in daylight is **#586768** (meas.), grey-teal glass.
  - White clips at about #F7F9FC, slightly cool.
- **Curvature and reflections:**
  - Faceplates are convex with rounded rectangular corners. Shadow-mask and slot-mask tubes are curved both ways. Trinitron (aperture-grille) faces are cylindrical: curved left to right and nearly flat top to bottom (the Sony KV-1370R file).
  - Reflections of windows, ceiling lights and the photographer are bent by the curvature and can dominate the image in daylight (Teco, airport monitors).
  - Burn-in leaves faint ghosts of static layouts.
- **Photographing a CRT:**
  - Moire beats between the phosphor pattern and the camera sensor give rainbow bands over flat fields (dot-mask cursor file).
  - Exposures longer than one frame merge the scanlines, leaving only the vertical grille stripes (Trinitron text file, exposed longer than 1/25 s on purpose).
  - Exposures shorter than one field (faster than about 1/50-1/60 s) catch only part of the beam sweep, which gives a brighter or darker horizontal band (spec; no file here shows it).
  - Convergence errors put red and blue fringes on text edges (Trinitron text file).
- **Monochrome terminal:** P104 white phosphor reads slightly bluish. Scanlines cross the whole bright field and focus falls off at the corners.

### Compact camera with on-camera flash (early-2000s look)
- **Light:**
  - On-axis, frontal and nearly shadowless.
  - Hard specular hotspots on every glossy fold: wrapping paper, foil, candy, varnished wood.
  - A big round hotspot appears in any glossy surface behind the subject (`compact-flash__sd200-paper-town-flash-hotspot`).
- **Falloff is inverse-square:**
  - The A40 gingerbread shot has subject luma 105 against a background corner at luma 29 (meas.). In linear light that is about 0.141 vs 0.012, or **about 3.5 stops**, which fits a background about 3x further away than the subject.
  - The SD200 frame corners go to #040404.
- **Exposure:**
  - 1/60 s and f/2.8-5.9 in all EXIF.
  - Ambient tungsten in the background adds a warm cast beside the cool-white flash.
  - White icing and foil sit near clipping (#DBC0AE).
- **Shadows:** a small, hard shadow is offset to one side, opposite the flash. The flash sits a few cm from the lens. On the A40 the cookie tree's shadow falls to the right (est.).
- **Glossy paint:** the Coolpix 2000 painted-board tree shows a field of tiny specular glints in glossy paint under on-axis flash.
- **Flash off:**
  - The Coolpix S230 at ISO 2000 shows blotchy chroma noise dominated by blue: HP B-G 8.3 vs R-G 2.3 on beige #A6936D (meas.).
  - Noise reduction leaves worm-like smears.
  - A compact-flash mode with flash disabled should switch to this.
- **JPEG:** visible 8x8 blocking and ringing at 100 % on the 2-5 MP files (E2000, A40).

### Phone camera
- **Good light (Huawei P30, 2025):**
  - Clean output with thin bright sharpening halos and punchy colour.
  - The white card reads cool grey, #BCB8BE (meas.).
  - Green paper HP 4.6.
- **Indoor retail light (iPhone 6):**
  - Fine print smears to a watercolour look from noise reduction.
  - Sharpening rings on high-contrast edges.
  - Wide 29 mm-equivalent perspective.
- **Low-end phone (HTC Vision, 2010):**
  - Paper fibres vanish completely: orange paper #B1593E has HP luma 2.1 and chroma 1.1/1.8 (meas.).
  - Soft corners and mild vignetting.
- **Night (OPPO A53s):**
  - Lifted shadows and clipped saturated LED colour.
  - Detail in dark stone is smeared.
- **Phone flash (Galaxy S4):** hard hotspot on glossy objects with rapid falloff.
- **Small-sensor low light (camcorder still):**
  - Heavy, painterly noise-reduction mottle on cut paper.
  - White sharpening rims on cut edges.
  - Muddy shadows.
- **Typical numbers (spec):** main lens about 24-28 mm equivalent; ultrawide about 13-16 mm with software-corrected barrel distortion. Ultrawide stretching shows at the frame edges.

### DSLR / mirrorless
- **Depth of field:** three planes in the cracker table (near blur, sharp middle, soft background). Blur grows smoothly with distance.
- **Bokeh:**
  - Point lights become uniform, sharp-edged discs. On the 50 mm f/1.4 tree they are about 55-65 px across at 1280 px, 4.5-5 % of the frame width (meas. on a 2x crop).
  - On the paper star they are about 95-100 px across at 1280 px. They are rounded polygons from the aperture blades, with bright rims and tiny lens-dust specks inside. These details are the signature of optical blur that a phone portrait mode does not produce.
  - Discs may flatten into cat's-eyes towards the frame edges. This is only slight in these files (est.).
  - Defocused backgrounds are perfectly smooth: HP 0.6-1.0 at #E0DAD7-#FEE7D5 (meas.).
- **High ISO on a large sensor:** at ISO 5000 the A6400 leaves fine luma grain (HP 7.6) but almost no chroma noise (0.4-0.6, meas.). This is the opposite of the compact at ISO 2000.
- **Baseline:** the D4S flat-lay (soft daylight, no visible noise, true whites) is the "clean" end of the capture-mode range.

### Flatbed scanner
- **Illumination:**
  - Perfectly even across the bed, with no vignetting.
  - The light is a narrow lamp bar under the glass that sweeps along the scan direction (shown in `phone__galaxy-s4-flash-scanner-glass`). Raised relief is lit from a low angle on one side, as on the wax seal.
- **Depth of field is shallow:**
  - Anything a few mm off the glass softens and darkens (est. 5-10 mm to fade out on the CCD HP ScanJet 5300).
  - With the lid open the background is pure black: #010006, luma 0.8 (meas.).
  - CIS scanners such as LiDE models have even less depth of field, about 1-2 mm (est.).
- **Edge shadows:**
  - Lifted edges and folds cast thin dark lines of 1-3 px at 300 dpi, about 0.1-0.3 mm (folded letter).
  - A card on the white lid gets a faint grey edge shadow (Cussons card). The blue line at that card's edge is a printed border, not shadow.
  - The lid reads as a real, slightly uneven off-white, #F4F4F3-#F7F7F7 with HP 0.4 (meas.), never as flat #FFFFFF.
- **Paper rendering varies with auto-levels:**
  - Near-clipped to #FEFDE1-#FFFFE6 with HP 0.6-2.7, so only a faint trace of texture is left (HP verse card).
  - Kept as cream #EFDBBA, HP 1.6 (Cussons card).
  - Kept as mottled aged paper #F6E0C1, HP 9.7 (folded letter).
  - All meas. The scanner mode should expose a "white point clip" control.
- **Background:** the lid shows as flat white or light grey, sometimes with a grey border where the lid does not meet the bed.
- **Typical resolution (spec):** 300-600 dpi for cards, which is 0.085-0.042 mm/px.

---

## 2. How the modes differ (cheat sheet)

| Mode | Noise/grain (HP luma at mid-grey) | Chroma noise | Sharpness | Light | Signature artefacts |
|---|---|---|---|---|---|
| Grainy film | 15-30, clumpy | B&W 0; colour 20-30 % of luma | moderate, soft highlights | as-is, no WB | halation, lifted green-cyan blacks, rebate/sprocket border |
| VHS | 1-6 (soft) | low-frequency mottle; chroma edges 16-30 px at 720 | very low | camcorder AWB, clip-happy | chroma bleed, tracking band, snow, lumatrails, head-switch tear |
| CRT | scan and phosphor texture (HP about 37 at 1920 px) | n/a | mask-limited | emissive plus room reflections | mask pattern, scanlines, curvature, lifted blacks, moire |
| Compact + flash | 2-5 | small | JPEG blocky | on-axis flash, inverse-square | hotspots, black background, warm/cool mix |
| Compact, no flash | about 40 at ISO 2000 | strong, blue-dominant | smeared | ambient | worm-like NR, blotches |
| Phone | 2-7 | suppressed | over-sharpened | multi-frame HDR | halos, NR watercolour, lifted shadows |
| DSLR | 1-8 | near 0 | high, smooth DOF | natural | bokeh discs, cat's-eye, smooth falloff |
| Scanner | 0.6-10 (paper texture) | low | very high at the glass | lamp bar, one-sided raking | edge shadows, DOF falloff, clipped white, lid border |

---

## 3. WebGL implementation hints

Suggested pipeline order for every mode: scene render, then camera optics (DOF, bloom), then sensor or medium, then display or scan, then encoding.

- **Film:**
  - Work in linear light.
  - Add halation: blur the highlights above a threshold, tint them red-orange, and add them back at 5-20 %.
  - Apply an H&D-like tone curve with toe and shoulder.
  - Add grain as multi-octave, spatially correlated noise with `sigma = k * L(1-L)` (k about 0.4-0.55 in 0-1 units for "a lot", meas. fit; that is 100-140 in 0-255 units). For colour film add a per-channel term at about 25 %.
  - Lift and tint the blacks (target about #0A1210 for night).
  - Optional rebate border: holes and lettering in a black band outside the picture by default, with a "sprocket-hole" variant as in the HP5 references.
  - Animate the grain per frame only if exporting video.
- **VHS:**
  - Downsample to 720x480 or 576.
  - Convert to YIQ or YUV.
  - Low-pass Y horizontally to about 240 TVL (a 3-4 px kernel at 720).
  - Low-pass and delay chroma: a 16-30 px kernel at 720, plus a 1-3 px rightward shift.
  - Add horizontally stretched luma noise.
  - Add a tracking band: about 7 % of the frame height, drifting vertically, with per-line x-offset jitter of 2-8 px and white or rainbow streak noise.
  - Add a bottom 4-8 line head-switch skew.
  - Optional dropout: one clipped white full-width bar of about 8 lines per field.
  - Add lumatrails: an IIR smear to the right, applied only above a luma threshold.
  - Optional date stamp (no reference; see gaps).
  - Upscale with a soft filter.
- **CRT:**
  - Render the image at 240-480 lines and draw a scanline mask (gap about 30-50 % on bright lines).
  - Multiply by a mask texture:
    - delta triads;
    - staggered slots: 0.63 mm column pitch, 0.59 mm slot pitch, columns offset by half a slot, openings about 0.3 x 0.5 mm;
    - or stripes plus 1-2 damper-wire lines.
  - Add bloom from the bright phosphors.
  - Apply barrel curvature with rounded corners. For a Trinitron, curve horizontally only.
  - Composite the screen glass reflection of the room environment with a black-level floor of about #38312B in a lit room (meas.).
  - For "photographed CRT", add sensor moire (beat the mask frequency against the output pixel grid).
  - Add an optional partial-scan band for fast shutters (no reference here). For a long exposure, drop the scanlines and keep the mask.
- **Compact flash:**
  - Use a point light at the camera with inverse-square falloff and no ambient fill (or a dim warm ambient).
  - Add a specular hotspot on glossy materials.
  - Add a 2-5 MP resample, JPEG-style 8x8 quantisation, and mild chroma noise.
  - Flash-off variant: ISO-driven blue-weighted chroma noise plus NR smear.
- **Phone:**
  - Apply a local tone-map/HDR (lift shadows, compress highlights).
  - Unsharp mask with radius about 1-2 px and halo amount 0.5-1.0.
  - Use edge-preserving NR (bilateral) that flattens paper texture.
  - Optional ultrawide barrel distortion with edge stretch.
  - Night mode: stronger NR plus saturation clip on lights.
- **DSLR:**
  - Thin-lens DOF with circle of confusion `c = (f^2 / N) * |d - s| / (d * (s - f))`, converted to px via sensor width.
  - Use a disc bokeh kernel with cat's-eye vignetting towards the frame edges.
  - Apply very mild luma-only grain at high ISO.
- **Scanner:**
  - Orthographic top-down camera with a moving line light. Approximate it with a directional light at about 30-45 deg from the glass plane on one axis, plus strong ambient.
  - DOF falloff with height above the glass (darken and blur by about 50 % at 3-5 mm, est.).
  - Edge shadow lines on lifted edges.
  - Lid colour as background (white, light grey, or black if the lid is open).
  - Auto-levels white-point clip.
  - Optional dust specks and hairs (not represented in the references; see gaps).

---

## 4. Image index

### Film (9)
| File | What it shows | Use |
|---|---|---|
| film__dresden-market-entrance-night-2002__commons.jpg | Colour neg, 2002 market at night, string lights | shadow cast, colour grain, bloom |
| film__dresden-market-stalls-crowd-night__commons.jpg | Same roll, stalls and crowd, wet cobbles | tungsten without WB, motion blur |
| film__bw-heavy-grain-fog-mountains__commons.jpg | B&W fog gradient, very heavy grain | grain-vs-luma curve |
| film__bw-night-street-halation-1989__commons.jpg | B&W NY night, 1989 | halation and bloom around lights |
| film__110-redscale-grain-shadows__commons.jpg | 110 redscale, tree shadows | extreme grain upper bound (colour mood-only) |
| film__hp5-rink-rebate-sprocket-holes__commons.jpg | HP5 with rebate and sprocket holes | film-border overlay |
| film__hp5-locker-room-interior-grain__commons.jpg | HP5 interior, frame numbers | interior grain, rebate numbers |
| film__neopan1600-christmas-street-lights__commons.jpg | Neopan 1600, Christmas lights, night | high-ISO B&W night |
| film__colour-neg-interior-minilab-scan__commons.jpg | Colour neg interior, Pakon scan | mixed light, colour grain |

### CRT (12)
| File | What it shows | Use |
|---|---|---|
| crt__shadow-mask-delta-triads-macro__commons.jpg | Delta triads macro | dot-mask texture |
| crt__tv-slot-mask-white-12__commons.jpg | TV slot mask, white digits | slot-mask texture, beam spot |
| crt__slot-mask-metal-1mm-scale__commons.jpg | Bare slot mask with 1 mm scale | mask geometry in mm |
| crt__aperture-grille-teletext-e__commons.jpg | Grille stripes, teletext glyph | stripe texture, scanlines |
| crt__aperture-grille-damper-wire__commons.jpg | Grille macro with damper wire | stripe colours, damper wire |
| crt__trinitron-text-grille-misconvergence__commons.jpg | Trinitron text, exposure longer than 1/25 s | grille stripes without scanlines, misconvergence |
| crt__dot-mask-cursor-moire__commons.jpg | Monitor, cursor, defect dot | camera moire on a CRT |
| crt__mono-terminal-text-scanlines__commons.png | P104 white terminal | mono CRT variant |
| crt__sony-tv-colour-bars-viewing-distance__commons.jpg | Sony Trinitron KV-1370R with bars, whole set | best "CRT at viewing distance" |
| crt__tv-osd-room-reflections__commons.jpg | Teco TV in daylight | glass reflections, black level |
| crt__tv-picture-daylight-room__commons.jpg | TV picture with cat, 2004 | image on a TV in a room |
| crt__monitors-burn-in-glass-reflections__commons.jpg | Airport monitors with burn-in | curvature reflections (mood) |

### VHS / analog video (9)
| File | What it shows | Use |
|---|---|---|
| vhs__tape-snow-luma-only__archive.jpg | Tape-start snow (VHS 1999) | no-signal transition |
| vhs__choir-night-chroma-bleed-1999__archive.jpg | Choir at night (VHS) | chroma vs luma widths |
| vhs__dancers-garlands-floodlit-1999__archive.jpg | Dancers with garland lights (VHS) | clip and smear of saturated colour |
| vhs__home-christmas-tree-wrapping-1988__archive.jpg | 1988 home Christmas, tree and paper | target home-video look (CC BY-ND) |
| vhs__umatic-boat-santas-night-1991__archive.jpg | U-matic, lit Santas on a boat | bloom, softness, chroma edges |
| vhs__umatic-head-noise-tape-start__archive.jpg | U-matic tape-start streaks and bar | dropout or switching bar shape |
| vhs__betacam-colour-bars-reference__archive.jpg | Betacam SP bars, stable (clip mistracks later) | calibration of chroma bandwidth |
| vhs__mangled-tape-tracking-band__archive.jpg | Mangled VHS, tracking band 22-29 % from the top | tracking-band shape |
| vhs__lumatrails-gym-performance__archive.jpg | Lumatrails, gym | luminance smear |

### Compact with flash (6)
| File | What it shows | Use |
|---|---|---|
| compact-flash__casio-advent-parcels-flash__commons.jpg | Wrapped parcels, flash, 2008 | glossy paper hotspots |
| compact-flash__coolpix2000-painted-board-tree-flash__commons.jpg | Home-made painted-board tree, 2 MP, flash | early-2000s craft photo, glossy glints |
| compact-flash__sd300-gingerbread-desk-flash__commons.jpg | Gingerbread on desk, flash | flat flash, clutter falloff |
| compact-flash__a40-gingerbread-paisley-mat-flash__commons.jpg | Gingerbread on a paisley mat, flash | measured falloff (3.5 stops), offset flash shadow |
| compact-flash__sd200-paper-town-flash-hotspot__commons.jpg | Paper town, glossy panel | flash hotspot behind subject |
| compact-flash__coolpix-iso2000-no-flash-noise__commons.jpg | ISO 2000, no flash | blue chroma noise, NR smear |

### Phone (6)
| File | What it shows | Use |
|---|---|---|
| phone__huawei-p30-popup-card__commons.jpg | Pop-up paper card, 2025 phone | modern phone in good light |
| phone__iphone6-charity-cards-shop__commons.jpg | Card rack in shop, iPhone 6 | NR watercolour, halos |
| phone__htc-orange-paper-poster__commons.jpg | Orange paper poster, 2010 phone | low-end phone on paper |
| phone__camcorder-still-paper-snowman__commons.jpg | Paper snowman, small sensor, dim | low-light NR on cut paper |
| phone__galaxy-s4-flash-scanner-glass__commons.jpg | Phone flash, scanner lamp bar | phone flash, scanner light geometry |
| phone__oppo-night-facade-advent__commons.jpg | Night facade, budget phone | night-mode look (mood) |

### DSLR (5)
| File | What it shows | Use |
|---|---|---|
| dslr__paper-star-tree-bokeh__commons.jpg | Folded paper star, tree bokeh (camera not recorded) | paper with a large-sensor camera, polygonal bokeh |
| dslr__defocused-tree-bokeh-discs__commons.jpg | Fully defocused tree, f/1.4 | bokeh disc kernel |
| dslr__pentax-cracker-table-dof__commons.jpg | Cracker table, f/4.5 | three-plane DOF |
| dslr__d4s-vintage-cards-flatlay__commons.jpg | Vintage cards flat-lay | clean baseline |
| dslr__a6400-iso5000-linen-calendar__commons.jpg | ISO 5000 APS-C | luma-only high-ISO grain |

### Scanner (5)
| File | What it shows | Use |
|---|---|---|
| scanner__mfp-folded-letter-wax-seal__commons.jpg | Folded letter, wax seal, MFP scan | edge shadows, relief, lid border |
| scanner__card-ribbon-edge-shadow-1928__commons.png | Card with ribbon on white lid | card edge shadow, 3D ribbon |
| scanner__open-lid-leaves-depth-falloff__commons.jpg | Open-lid scan of leaves | DOF falloff, black background |
| scanner__hp-greeting-card-with-photo__commons.jpg | Open card with tipped-in photo | fold shadow, even light |
| scanner__hp-cream-card-clipped-white__commons.jpg | Cream card clipped to white | auto-levels white clip |

---

## 5. Link-only references (not downloaded)
- AV Artifact Atlas (artefact definitions; use the wording for naming controls, do not copy text): https://bavc.github.io/avaa/
- AVAA source clips whose picture is broadcast or TV-interview content. Watch them for artefact behaviour only:
  - https://archive.org/details/AVAAHeadSwitchNYU
  - https://archive.org/details/AVAADropout
  - https://archive.org/details/AVAAChromaNoiseV2
- CC0 VHS end-of-tape static clip (frames too dark to keep): https://commons.wikimedia.org/wiki/File:Old_VHS_tape_ending_black_screen_static.webm
- CC0 Betacam SP bad-tracking clip. Watch it for mistracking behaviour (about t = 8-12 s); its decoded stills are dominated by codec macroblocks: https://archive.org/details/SMPTEColorBarsBadTracking
- Commons categories for further browsing:
  - Taken on Ilford HP5 plus 400
  - Taken on Fuji Superia X-TRA 400
  - Scanography
  - Bokeh
  - Trinitron
  - CRT television sets
  - Scanned with Canon CanoScan LiDE 110
  - Image noise

## 6. Gaps and open questions
- **Film:**
  - No openly licensed CineStill 800T, Portra 800 or Tri-X *scene* photos were found; Commons has only cartridge shots. Red halation strength is therefore not calibrated.
  - No macro scan of grain structure at the film level.
  - No scan of a normal 35 mm frame with its black rebate and edge print outside the picture. The HP5 files are the sprocket-hole variant.
- **VHS:**
  - No free, non-TV camcorder footage with an on-screen **date stamp**.
  - No clean VHS **head-switching** tear from home footage; the U-matic bar and the published behaviour are proxies.
  - Only one real home-video Christmas frame (CC BY-ND), and its tape format is not stated.
  - No clean still of full-picture mistracking: the only one found was codec-blocked and was removed.
- **Phone:**
  - No recent iPhone or Pixel night-mode shot of a paper card on a table.
  - No ultrawide-distortion example on flat paper.
  - Openverse and Flickr search were blocked during collection.
- **Scanner:**
  - No dust and hair examples.
  - No halftone moire or descreen example.
  - No CIS-vs-CCD depth-of-field comparison.
  - No open-lid scan of a folded paper card.
- **CRT:**
  - No CRT showing a photo or card-like image that is free of copyrighted content, at close-to-mid distance; the colour-bars TV is the stand-in.
  - No photo showing the fast-shutter partial-scan band.
- **DSLR:**
  - Only 5 images. One of them (the paper star) has no camera EXIF, and another (the D4S flat-lay) also appears in folder 16.
  - No f/2 window-lit tabletop shot of a flat card with measured falloff.
- **Measurement caveat:**
  - All grain and noise figures were measured on resampled thumbnails (film) or re-encoded frames (video). Treat them as relative magnitudes for presets, not sensor-level truth.
