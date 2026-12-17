# 09 - Printing artifacts (halftone, newsprint, inkjet, laser/photocopy, risograph, show-through)

Folder: `C:\Source\ChristmasCardCreator\references\09-print-halftone`
Images kept: 47, every one viewed and checked by hand during the quality audit. Metadata for each image (source page, license, author) is in `manifest.json`.
Licenses are Creative Commons, public domain, or "copyrighted free use". Many are NC/ND, so treat them as visual reference only and don't ship them as app assets.

Why this matters for the app: every "printed paper" material (newspaper, magazine, photo paper, office printout, photocopy, zine/riso) needs the right print structure. When the user drops a photo or text onto a paper piece, the app should "print" it onto that paper with the matching artifacts before the piece is cut out and glued.

### Audit log (what changed in this pass)
- **Removed 5 images:**
  - `bw-halftone__1910-book-page...`: the halftone was not resolved, and it was an archival photocopy with a black film border.
  - `cmyk-rosette__overprint-color-mixing-diagram...`: a digital diagram whose idealized RGB colors don't match real ink overprints.
  - `laser-print__color-toner-particles-microscope...`: out of focus, so no usable structure.
  - `laser-print__yellow-tracking-dots...`: the dots are invisible in normal light, a brand logo dominates the frame, and it was trivia rather than a visual trait.
  - `misregistration__newspaper-red-logo-under-magnifier...`: no misregistration is visible.
- **Added 13 images** for subtopics that were thin: moire, inkjet, laser, ink-smudge, show-through, newspaper-halftone, black-only halftone, rosette and newspaper text. One image (the rain-soaked flyer) was cropped to remove a private phone number.
- **Corrected facts:**
  - The "SATURDAY" water-drop photo is a printed *plastic newspaper wrapper* (flexo on film), not newsprint.
  - The inkjet banding period measured against the ruler is about 5 mm, not 1-2 mm.
  - The coarse black-dot photo uses a 0/90 deg round-dot screen, not a 45 deg Euclidean one.
- Descriptions in `manifest.json` were rewritten with the measurements below.

---

## 1. Visual characteristics per subtopic (with numbers)

### 1.1 CMYK offset halftone / rosette (magazine, packaging, coated paper)
- **Screen ruling (dot pitch).** Magazine and commercial coated stock uses 133-150 lpi. Art books use 175-200 lpi. At 150 lpi one cell is 0.169 mm.
  - *Measured* in `cmyk-rosette__postscript-druckraster-macro__commons.jpg`, where 150 px = 1 mm: about 6.5 cyan dots per mm (about 165 lpi).
  - Midtone dot diameter is 0.10-0.13 mm. The smallest black dots are about 30 um.
- **Screen angles.**
  - The standard set is C 15 deg, M 75 deg, Y 0 (or 90) deg, K 45 deg.
  - C, M and K are 30 deg apart, so the three dot grids interlock into the "rosette": a small flower or ring pattern visible under a loupe.
  - Yellow sits only 15 deg from C and M, but it is light, so its moire stays nearly invisible.
- **Rosette types.**
  - *Open (clear-centred) rosette:* rings of dots around a small white centre. This is very clear in the coarse screenprint `cmyk-rosette__screenprint-4color-halftone-lips-open-rosette__flickr-simonson.jpg` (about 25-45 lpi). Use it for the stylized "big dot" look.
  - *Closed (dot-centred) rosette:* a dot sits in the middle of each ring. It looks denser and more even.
- **Dot shape across tones.** Two spot functions occur in real prints:
  - *Euclidean / square-ish dot:* round in the highlights, then corners touch at 50% and form a checkerboard of chain dots, then the shadows become inverted round white holes (`bw-halftone__1950s-print-scan...`).
  - *Round dot:* circles grow until they touch at about 78.5% coverage (pi/4). After that the remaining white holes are **concave 4-point stars**, not round holes. This is shown on a 0/90 deg grid in `bw-halftone__coarse-black-dots-shadow-inversion__flickr-scuddr.jpg`.
  - Offer both functions in the shader.
- **Dot gain (TVI).** Ink spreads, so midtones print darker than the file. On coated paper TVI is about 12-18% at the 50% patch.
  - Dots are never perfect circles. Outlines are feathered, "cauliflower-like" edges over 10-20 um (`cmyk-rosette__postscript-druckraster...`, `cmyk-rosette__cmyk-macro__flickr-hilfiker.jpg`).
- **Overprint colors are subtractive.** They are *observed* in the macro photos:

  | Overlap | Result |
  |---|---|
  | C + M | dark violet-blue (not a bright RGB blue) |
  | C + Y | mid green |
  | M + Y | orange-red |
  | C + M + Y | muddy brown-black (which is why K is added) |

  Skin tones are almost all M + Y dots with paper showing through (simonson lips).
- **Printed outlines and traps.** Process-color type often has a 2-4-cell-wide colored outline or trap: a yellow/red rim around the dark letter in `cmyk-rosette__halftone-and__flickr-roventine.jpg`.
- **Knock-out text.** White text inside a halftone tint gets slightly stair-stepped, eroded edges and occasional cyan hairline fringes (`cmyk-rosette__knockout-text-on-blue-tint__flickr-cooper.jpg`).
- **Densities.** Coated solid black is about D 1.6-1.8 (L* about 15-18). Total ink coverage limit is about 300-340%.
- **FM / stochastic screening** is the alternative: equal-size micro dots of 20-30 um at random positions. It has no rosette and no moire and looks like fine grain (top half of `cmyk-rosette__am-vs-fm-raster-comparison__commons.jpg`).

### 1.2 Newspaper halftone (coldset newsprint, color and black-only)
- **Ruling.** Coarse, 85-100 lpi (IFRA 40 lines/cm is about 100 lpi). Older or cheaper papers used 65-85 lpi. At 85 lpi one cell is 0.30 mm, so dots are visible to the naked eye at reading distance.
  - `newspaper-halftone__balloons-coarse-cmyk-dots-on-newsprint__flickr-jigpu.jpg` shows how even "flat" blue balloons are visibly made of C + M dots with gray paper between them.
- **Dot gain is huge.** About 26-30% at the 40% patch (ISO 12647-3 newsprint characterisations). Shadows fill in early and midtones look muddy and dark (`newspaper-halftone__coarse-cmyk-face-on-newsprint__flickr-joshi.jpg`).
- **Ink limit.** The total ink limit is only about 220-240%, so newspaper color is desaturated (about 60-75% of the chroma of a magazine print) and never reaches a deep black.
- **Paper.**
  - Gray-beige, roughly L* 82-85, a* about 0, b* +3 to +5 (sRGB about #D2CEC4).
  - Under warm light it reads cream/yellow, and the page edges of a stack look distinctly yellower than the printed face (`newspaper-halftone__folded-newsprint-bw-photo-screen-raking-light__flickr-lennymontana.jpg`).
  - Visible fibers are pale, translucent strands 0.5-5 mm long, mostly random with a slight machine-direction bias.
  - Small colored recycled specks (blue, brown, black) of 0.05-0.3 mm appear at roughly 1-5 per cm^2 (`newspaper-text__newsprint-5x-city-fibers-specks__flickr-lodder.jpg`). The joshi face macro also shows pinkish fiber flecks.
- **Solid black** is about D 1.0-1.1. Newspaper "black" is a dark charcoal (sRGB about #3A3A3A to #454545), not #000. Under the microscope it is often a **warm brown-black** (about #3A352A).
- **Text** (measured in `newspaper-text__nyt-body-text-letter-a-1-5mm-microscope__flickr-tolkarover.jpg`):
  - The 1.5 mm tall letter "a" has a stroke width of about 0.3 mm.
  - Stroke edges are ragged and fuzzy over **30-60 um**.
  - The ink fill is mottled, with lighter paper fibers crossing through the strokes (density varies about +/-15% inside a stroke).
  - Also see `newspaper-text__ink-edge-fuzz-extreme-macro__flickr-mdv.jpg` and `newspaper-text__column-text-on-newsprint-fibers__flickr-joshi.jpg`.
- **Other details.**
  - The web-press cutter leaves a serrated zig-zag edge with a period of about 3-5 mm (`newspaper-text__serrated-press-cut-edge-and-type__flickr-imai.jpg`).
  - Black-only photos show the screen plainly (`bw-halftone__1950s-print-scan-visible-45deg-screen__flickr-ross.jpg`).
  - A coarse black halftone layer over flat spot colors is the classic poster/pop-art variant (`bw-halftone__screenprint-coarse-black-halftone-over-spot-colors__flickr-phineasx.jpg`, dot pitch about 0.3-0.5 mm).

### 1.3 Misregistration of color plates
- **What it looks like.** One plate (usually Y, M or C) shifts relative to the others. That gives colored fringes or halos on one side of shapes and text, and thin white gaps on the opposite side.
- **Observed sizes in this folder:**

  | Image | Offset |
  |---|---|
  | `misregistration__flag-macro-magenta-fringe-halftone__flickr-walschus.jpg` | about 1 dot pitch (0.15-0.2 mm): one row of magenta dots and a white gap on one edge, cyan/green fringe on the other |
  | `misregistration__saturday-headline-yellow-offset-waterdrop__flickr-harris.jpg` (flexo on plastic) | yellow outline about 0.3-0.5 mm along the top edge of every letter |
  | `misregistration__packaging-yellow-green-plate-offset__flickr-sheeshoo.jpg` | yellow halo about 0.3-0.5 mm |
  | `risograph__fluoro-pink-yellow-halo-grain__flickr-crawford.jpg` (riso) | yellow halo 0.5-1.5 mm |

- **Typical size by process:**

  | Process | Misregistration |
  |---|---|
  | Good commercial offset | under 0.05-0.1 mm (invisible) |
  | Newspaper | 0.1-0.5 mm (visible fringe) |
  | Cheap packaging / old comics / flexo | 0.3-1 mm |
  | Risograph (drum to drum) | 0.5-2 mm or more |

- **Direction.** The shift is mostly a translation along the paper path. There is a small rotation (under 0.2 deg) and sometimes a stretch across the sheet ("fan-out" on web presses). Within one piece the fringe is almost always on the **same side of every shape**: it is a global offset, not random per shape.

### 1.4 Moire
- **Cause.** Two periodic patterns overlap. This happens when a printed halftone or fine engraving is rescanned or rescreened, when screen angles are wrong, or when the screen's dots meet the display pixel grid.
- **What it looks like.**
  - Low-frequency wavy bands, checker beats or "tartan" patterns: the digital rescreen demo in `moire__rescanned-halftone-moire__commons.png`.
  - A real scan of a fine engraving produces **colored, rainbow moire** of a few pixels' period that appears only where the line pattern is fine (face) and not in flat areas (`moire__scanned-engraving-color-moire-rainbow__commons.png`).
- **Beat period.** For two gratings with frequency f and an angle difference d: period = 1/(2 f sin(d/2)). Example: 85 lpi (3.35 lines/mm) with a 5 deg error gives about 3.4 mm bands, which is very visible.
- **For the app.** Moire is mostly something to **avoid** in rendering (see section 3.8). It is only an optional intentional effect ("re-printed/re-scanned photo").

### 1.5 Inkjet: plain paper vs photo paper
- **Droplets.** Under the microscope, inkjet output is a stochastic scatter of separate C, M, Y (and K) droplets about 50-80 um across on office paper (smaller, 20-50 um, on modern photo printers).
  - There is no rosette, but there are stray satellite droplets outside the glyph and small per-color offsets of 20-50 um.
  - A "gray" letter is often composite CMY, not black ink (`inkjet__gray-letter-s-cmy-droplet-scatter-1mm-scale__commons.jpg`, 1 mm scale bar).
- **Plain paper:**
  - Ink soaks in and wicks along fibers. Dots become amorphous pink/cyan blotches that follow fiber direction, with no crisp outline (`inkjet__magenta-ink-soaked-into-plain-paper-fibers-microscope__flickr-speciousreasons.jpg`). Edge spread is about 1.3-2x dot size.
  - Colors are dull, and black lifts to about D 1.3-1.5 (L* about 25-30). It often has a warm brown cast.
  - Large solids show mottle at a 1-3 mm scale and paper cockle (waviness) where ink load is high (`inkjet__test-page-solid-bands-mottle-plain-paper__flickr-waldopepper.jpg`).
- **Photo paper (glossy/luster):**
  - Black reaches Dmax about 2.4-2.55 (L* about 3-5) and saturation is high.
  - There is no visible dot structure at normal distance, and the surface gloss is uniform (clear-coat look).
  - Matte fine-art paper sits in between at about Dmax 1.5-1.7.
- **Banding** (measured in `inkjet__horizontal-banding-color-patches-ruler__flickr-schreiber.jpg`):
  - Light bands repeat about **every 5 mm** (one head pass). Each light band is about 1.5-2 mm tall.
  - Banding is obvious in C/M/blue/green patches and almost invisible in yellow.
  - Clogged single nozzles make thin hairlines of about 0.05-0.1 mm.
- **Wet behavior.** Dye inks run when wet: `inkjet__rain-soaked-flyer-dye-ink-runs-cmy-separation__flickr-hugovk.jpg`.
  - Ink streams **downward (with gravity / the water flow)** in vertical streaks.
  - The dyes **separate chromatographically**: magenta and yellow tails travel farthest and cyan stays closer to the source.
  - Text goes soft and doubled, and the paper wrinkles.
  - Pigment inks resist water much better.

### 1.6 Laser print / photocopy / xerox look
- **Toner.** Dry toner particles are about 5-12 um.
  - Under the microscope, edges are rough and grainy, with satellite particles scattered up to about 50-100 um outside strokes (`laser-print__toner-letter-a-microscope-scatter__flickr-popeye.jpg`, 0.1 mm reticle).
  - At ordinary macro range, laser text still looks crisp and solid (`laser-print__crisp-toner-text-on-manila-macro__flickr-kramme.jpg`). So the satellites matter only at extreme zoom.
- **Halftone.** Color laser uses AM or line screens of about 100-200 lpi, so a rosette is visible under 10x.
- **Relief.** Toner sits slightly raised on the paper surface. That gives a faint satin sheen on solids, unlike ink, which soaks in.
- **Photocopy tone curve is steep.** Highlights clip to paper white, shadows fill to black, and midtones are lost (an effective gamma of about 2-3). Typical extras:
  - gray toner haze in the background
  - black specks of 0.1-1 mm and streaks along the paper-feed direction
  - darkened page edges or book gutter (`photocopy__gray-toner-background-specks-dark-corners__flickr-paree.jpg`, with its darker top-left corner)
  - large solid blacks that come out lighter or blotchy in the centre, because the electric field piles toner at edges ("edge effect")
  - See `photocopy__high-contrast-xerox-zine-covers__flickr-ilhu.jpg`.
- **Generation loss.** Copying a copy thickens or thins strokes, multiplies specks and breaks thin lines into dotted dropouts (`photocopy__line-art-dropout-toner-speckle__flickr-stephen.jpg`).
- **Colored paper.** Zines on colored paper keep the paper hue in the "white" (`photocopy__zine-cover-black-toner-on-yellow-paper__flickr-kollagekid.jpg`).
- **Early color copiers** give oversaturated, posterized colors (`photocopy__early-color-copier-art-saturated__flickr-szczelkun.jpg`).
- **Tracking dots.** Color lasers add a faint yellow tracking-dot grid of about 0.1 mm dots spaced 1-2 mm apart, visible only under blue light. The image was removed. The link is kept in section 5, since the dots are invisible in normal light.

### 1.7 Risograph
- **Process.** A stencil duplicator with one drum per spot color, printed one pass per color. Registration error is 0.5-2 mm and can differ across the sheet.
- **Ink.** Translucent soy/rice-bran-oil ink that never fully dries, so it smudges like newsprint. Overprints mix subtractively: blue + yellow gives green in `risograph__3color-overprint-grain-offregister__flickr-sturgill.jpg`.
- **Grain.** Tints are halftone or error-diffusion "grain" dither, coarse at about 0.1-0.2 mm (`risograph__two-color-pink-black-grainy-tint__commons.jpg`, `risograph__coarse-halftone-yellow-burgundy-black__flickr-sturgill.jpg`).
- **Solids.** Large solids (over 90%) look uneven and blotchy, with occasional white pinholes, roller/feed-tire marks (thin parallel lines) and light/dark banding (`risograph__fluoro-pink-yellow-halo-grain__flickr-crawford.jpg`).
- **Limited spot palette.** Approximate screen hex values (from the riso color lists):

  | Ink | Hex |
  |---|---|
  | Black | #000000 (prints as a dense charcoal) |
  | Fluorescent Pink | #FF48B0 |
  | Yellow | #FFE800 |
  | Blue | #0078BF |
  | Medium Blue | #3255A4 |
  | Teal | #00838A |
  | Light Teal | #009DA5 |
  | Green | #00A95C |
  | Bright Red | #F15060 |
  | Red | #FF665E |
  | Orange | #FF6C2F |
  | Fluorescent Orange | #FF7477 |
  | Burgundy | #914E72 |
  | Purple | #765BA7 |
  | Federal Blue | #3D5588 |
  | Hunter Green | #407060 |
  | Flat Gold | #BB8B41 |
  | Metallic Gold | #AC936E |
  | Brown | #925F52 |
  | Light Gray | #88898A |
  | Sunflower | #FFB511 |
  | Fluorescent Green | #44D62C |

  Fluorescent inks look brighter than sRGB can show (`risograph__fluoro-travel-poster-reprint__flickr-daedal.jpg`).
- **Paper.** Uncoated 80-120 gsm, slightly toothy. Ink sits matte.

### 1.8 Show-through / bleed-through on thin paper
- **Definitions.**
  - Show-through: you see the reverse-side print through the paper (optical).
  - Strike-through: the ink oil actually penetrates the paper.
  - Print-through: both together. On 45-48 g/m^2 newsprint, the non-drying ink oil causes up to about 70% of print-through.
- **Opacity numbers.**

  | Paper | Opacity | Reverse-side contrast |
  |---|---|---|
  | Newsprint (45 g/m^2) | 89-92% | about 5-12% |
  | Bible/dictionary paper (28-40 g/m^2) | 75-85% | about 8-15% (observed) |
  | Office paper (80 g/m^2) | 94-96% | |
  | Magazine coated | 90-95% | |

- **Appearance.**
  - The back-side image is mirrored, blurred by light scattering in the paper (blur radius about 0.2-1 mm), low contrast and slightly warm/gray.
  - In printed books the ghost lines fall **between** the front lines, because the two sides' line grids are offset (`show-through__law-dictionary-thin-paper-reverse-text-ghost__flickr-thought107.jpg`, `show-through__thin-dictionary-paper-ghost-text__flickr-mackenzie.jpg`).
  - Colored inks stay recognizably colored when seen through the sheet (pink and blue in `show-through__mirrored-reverse-writing-thin-paper__flickr-mpclemens.jpg`).
- **Wet paper.** Wet or glue-soaked paper goes translucent and darker, and show-through jumps to 20-50% (`show-through__wet-printed-paper-goes-translucent__flickr-cheeseborough.jpg`). This links directly to the glue effects.

### 1.9 Ink rub-off / smudges / fingerprints
- **Rub-off.** Coldset newsprint ink is absorbed but never cured, so rubbing transfers a mirrored, blurred, partial copy at about 10-40% density onto skin or the neighboring paper. The transferred text stays readable (`ink-smudge__newsprint-ink-transferred-mirrored-onto-palm__flickr-glenn.jpg`).
- **Smears.** These are directional and **much wider and fainter than the source stroke**. A wet-finger smear leaves a gray halo 5-10 mm wide at about 5-15% density, fading along the drag direction (`ink-smudge__wet-finger-smear-test-gray-halo__flickr-redspotted.jpg`).
- **Fingerprints** (`ink-smudge__inky-fingerprint-smudge-ridges-on-lined-paper__flickr-domiriel.jpg`):
  - partial ridge patterns with ridge spacing about 0.4-0.5 mm
  - a dense blob where the finger pressed hardest
  - speckle where only ridge tops touched
  - dragged streaks at the edges
- **Risograph** ink behaves the same way (set-off onto the next sheet in a stack).

---

## 2. Variation with skill, material, age and machine quality

| Factor | Low end (cheap / bad / old) | High end (good / new) |
|---|---|---|
| Halftone ruling | 25-85 lpi (screenprint, newspaper), dots visible at arm's length | 150-200 lpi, invisible without loupe |
| Dot gain | 25-35% (newsprint, worn blanket) | 10-15% (coated, calibrated) |
| Registration | 0.3-2 mm fringes (riso, cheap packaging, old comics) | < 0.1 mm |
| Black density | D 1.0 (newsprint), 1.3 (plain inkjet) | D 1.8 (coated offset), 2.5 (photo inkjet) |
| Paper | gray/yellowed, fibrous, specks, 45 g/m^2, show-through | bright white, smooth, coated, opaque |
| Inkjet | 5 mm banding, clogged nozzles, cockle, feathering, runs when wet | smooth, glossy, deep blacks |
| Laser/copier | streaks, specks, gray haze, dark borders, n-th generation loss | clean edges, white background |
| Riso | big misregistration, blotchy solids, roller marks | tight registration, even grain |
| Age | yellowing (b* +5 to +15), ink rub-off, fading of dye inks (cyan/magenta fade first) | fresh |

How this ties to the app's sliders:
- **"Printer quality / age"** maps directly to the rows above.
- **Kindergarten style** suits a home inkjet on plain paper (banding, dull colors) or photocopies.
- **South Park / flat style** suits clean flat solids, with an optional coarse black halftone over spot colors (phineasx look).
- **2.5D realistic** suits correct per-paper print simulation.
- **Zine / punk** suits photocopy and riso.
- **The "cutter skill" slider should stay separate.** Print quality belongs to the source material, not the person cutting.

---

## 3. WebGL / procedural implementation hints

### 3.1 Where to do it
- Bake the "printed" texture into an RGBA texture in the **paper's UV space**. Do it when content is placed on a paper piece, or when parameters change. That way the dots rotate and move with the cut piece.
- Don't re-halftone in screen space every frame.
- Bake at an effective 300-600 dpi equivalent for the piece's physical size, and store the physical size in mm on every paper object.
- For close zoom on newsprint text, the edge detail sits at 30-60 um, so 600 dpi (42 um per pixel) is the minimum. Use 1200 dpi tiles only when zoomed in.

### 3.2 AM halftone shader (per ink channel)
```glsl
// uv in mm, lpi -> lines per mm = lpi / 25.4
vec2 rot(vec2 p, float a){ float c=cos(a), s=sin(a); return mat2(c,-s,s,c)*p; }
float amDot(vec2 uvMM, float coverage, float lpi, float angleDeg, float gain, float edgeNoise, int spotFn){
  float f = lpi / 25.4;
  vec2 p = rot(uvMM, radians(angleDeg)) * f;
  // dot gain (Murray-Davies style bump, strongest in midtones)
  float c = clamp(coverage + gain * 4.0 * coverage * (1.0 - coverage), 0.0, 1.0);
  float spot;
  if (spotFn == 0) {          // Euclidean: round -> checker at 50% -> inverted round holes
    spot = 0.5 - 0.5 * (cos(6.2831853 * p.x) * 0.5 + cos(6.2831853 * p.y) * 0.5);
  } else {                    // Round dot: circles grow until they touch (~78.5%), then concave star holes
    vec2 q = fract(p) - 0.5;
    spot = 1.0 - clamp(length(q) / 0.7071, 0.0, 1.0); // 1 at centre, 0 at cell corner
  }
  spot += edgeNoise;  // fbm(uvMM*60.0)*0.05 -> 10-20 um feathered "cauliflower" edges
  float w = fwidth(spot) * 1.5;
  return smoothstep(1.0 - c - w, 1.0 - c + w, spot); // 1 = ink
}
```
- Angles are C 15, M 75, Y 0, K 45. Use lpi 85 for newspaper, 150-165 for magazine, and 25-50 for a deliberate screenprint/pop-art look (simonson, phineasx).
- Separate RGB to CMYK with simple GCR: `K = 1 - max(r,g,b); C = (1-r-K)/(1-K)` and so on. Then apply a total ink limit (240% newsprint, 320% coated) by scaling CMY.
- Composite inks with a multiplicative (Neugebauer-ish) model: `out = paper * mix(1, inkC, aC) * mix(1, inkM, aM) * mix(1, inkY, aY) * mix(1, inkK, aK)`.
  - Measured-looking ink colors on paper: C about #00A0E0, M about #E0007A, Y about #FFE600.
  - K is paper-dependent: newsprint about #3C3C3C, with a slight warm shift toward #3A352A.
  - Check that C x M comes out dark violet-blue and not a bright blue (compare with the postscript macro).
- FM screening: compare coverage against a tiling blue-noise texture (64x64 or 128x128) scaled to 20-30 um per texel.

### 3.3 Misregistration
- Add a per-plate offset `vec2 regOffsetMM[4]` plus a tiny rotation, and sample coverage at `uv + offset`.
- Pick the offset randomly **per sheet** (not per shape), so every shape on a piece fringes on the same side. Scale it with the quality slider: 0.02 mm good, 0.15-0.3 mm newspaper, 0.3-0.5 mm cheap packaging/flexo, 0.5-1.5 mm riso.
- It shows as colored fringes automatically, because each plate is sampled separately.

### 3.4 Newsprint paper material
- Base color about #D2CEC4 (aged: shift toward #D8CBB0; edges of a stack read yellower).
- Fiber detail:
  - anisotropic fbm (stretched 4-8x along the machine direction) at 0.05-0.5 mm, +/-3% luminance
  - plus sparse pale fiber strands 0.5-5 mm long that **also show inside ink strokes** as lighter streaks (NYT "a")
  - sparse specks (Poisson, 1-5 per cm^2, 0.05-0.3 mm, blue/brown/black)
- Ink bleed: blur the coverage map by about 0.3 cell (or 30-60 um) before thresholding, then perturb with fiber noise. This gives fuzzy text edges and heavy dot gain. Then modulate stroke density by +/-15% with fiber noise.

### 3.5 Inkjet
- **Plain-paper mode:**
  - Reduce saturation about 20-30% and lift blacks to L* about 25-30 with a slight warm cast.
  - Feather with a blur oriented along fiber noise. Dots become blotches with no outline (speciousreasons).
  - Add mottle at 1-3 mm.
  - Add cockle: a low-frequency height/normal perturbation proportional to local ink load (wavelength 5-20 mm).
  - Banding: `1 - a * step(fract(y / 5.0), 0.35)` (period about 5 mm, light band about 1.5-2 mm, a = 0.05-0.3), weighted by channel. Banding is near-invisible on yellow.
  - Add a few random thin white lines (missing nozzles, 0.05-0.1 mm) that repeat every swath.
- **Zoomed-in look:** a stochastic scatter of 50-80 um droplets with satellites and 20-50 um per-color offsets (Inkjet s).
- **Photo-paper mode:**
  - Full saturation, blacks at L* about 3-5, no visible dots (optionally a 20 um stochastic speckle when zoomed in close).
  - High-gloss clear-coat in the lighting model (roughness 0.05-0.15) vs plain paper (roughness 0.7-0.9).
- **Wet glue or water on dye inkjet:**
  - Advect the ink along the flow direction (gravity or the glue-spread direction) with per-channel mobility, e.g. Y 1.0, M 0.8, C 0.5, so the tails separate into yellow/pink (hugovk).
  - Blur by 0.2-1 mm and lighten slightly.

### 3.6 Laser / photocopy
- Tone curve: `smoothstep(lo, hi, lum)` with lo/hi about 0.3/0.7 for a single copy. Tighten it each generation.
- Toner grain: threshold coverage against high-frequency noise at 5-12 um. Then add satellites: noise dots inside a 50-100 um band outside edges, using a distance field or the difference between blurred and sharp masks. Only render satellites at zoom levels where 1 px < 20 um.
- Background:
  - a sparse speck field (0.1-1 mm)
  - vertical streaks (1D noise along the feed direction, 0.1-1 mm wide, very low alpha)
  - edge/corner darkening (vignette along page borders 3-10 mm, blotchy rather than smooth)
- Hollow solids: `solid = mask * (1 - k * (blur(mask, 2mm) - edgeEmphasis))`, so large blacks come out lighter in the middle.
- Generation-loss slider: run N iterations of [slight blur, threshold curve, add specks, 0.1-0.3% scale jitter] between two framebuffers (N = 1-6).

### 3.7 Risograph
- Each layer is a spot ink with a hex color from 1.7, composited by multiply at 85-95% max density (translucent).
- Tints use grain dither (blue noise at 0.1-0.2 mm) or a coarse 50-100 lpi screen.
- Per-layer misregistration of 0.5-2 mm, plus a small rotation.
- Uneven solids: modulate density by low-frequency noise (0.85-1.0) and add a few pinholes.
- Optional roller marks: 1-3 faint bands about 5-15 mm tall, or a patch of thin parallel lines.
- Fluorescent inks: allow values outside sRGB in an HDR target, or add a slight bloom/saturation boost.

### 3.8 Avoid unwanted screen-space moire (important)
- When the halftone cell is smaller than about 2-3 screen pixels at the current zoom, fade the dot pattern to its average coverage. Use mip-mapped baked textures, or in the analytic shader `mix(dotResult, coverage, smoothstep(0.35, 0.6, cellsPerPixel))`.
- Analytic antialiasing via `fwidth` is required. Otherwise zooming out produces exactly the moire seen in `moire__rescanned-halftone-moire__commons.png`, and with colored channels the rainbow moire in `moire__scanned-engraving-color-moire-rainbow__commons.png`.
- Intentional moire (re-photographed newspaper photo) is easiest to get by halftoning an image that was already halftoned at a different angle or ruling.

### 3.9 Show-through, rub-off and fingerprints
- **Show-through:**
  - Sample the back-side content texture, mirror it horizontally (`uv.x = 1 - uv.x`), blur it 0.2-1 mm, desaturate and warm it.
  - Multiply it over the front at `alpha = (1 - opacity)`: newsprint 0.08-0.11, bible paper 0.15-0.25, office paper 0.04-0.06.
  - Offset the back text grid by half a line so the ghost lines fall between the front lines.
- **Wet glue:** multiply alpha by 3-5x inside wet glue regions, and darken the paper there.
- **Newspaper cut-outs with no real back side:** auto-generate a back side from a random column of lorem/text plus a gray halftone photo block.
- **Rub-off / smudge:**
  - A directional motion blur of the ink layer along a drag vector with exponential decay, at 10-40% density for newsprint rub-off.
  - For wet smears, use a much wider (5-10 mm), fainter (5-15%) halo.
- **Fingerprints:** stamp a ridge texture (0.4-0.5 mm ridge spacing, elliptical about 12 x 16 mm) in gray/black ink near edges. Use a dense centre blob, speckled ridge tops and one dragged edge.

---

## 4. Image index (47 files)

### CMYK rosette / offset halftone (6)
- `cmyk-rosette__am-vs-fm-raster-comparison__commons.jpg`: FM vs AM screening macro with 1 mm scale (FM dots 20-30 um).
- `cmyk-rosette__postscript-druckraster-macro__commons.jpg`: CMYK AM gradient, 150 px = 1 mm, about 6.5 dots/mm, feathered dot edges.
- `cmyk-rosette__cmyk-macro__flickr-hilfiker.jpg`: CMYK rosette macro, ragged dot edges, C+M violet overlaps.
- `cmyk-rosette__halftone-and__flickr-roventine.jpg`: process-color ampersand with yellow/red trap outline, rosette in tints.
- `cmyk-rosette__knockout-text-on-blue-tint__flickr-cooper.jpg`: knock-out white serif text inside a C+M tint.
- `cmyk-rosette__screenprint-4color-halftone-lips-open-rosette__flickr-simonson.jpg`: very coarse open rosette, skin from M+Y dots.

### Black-only halftone (3)
- `bw-halftone__coarse-black-dots-shadow-inversion__flickr-scuddr.jpg`: round-dot screen at 0/90 deg, concave star holes in shadows.
- `bw-halftone__1950s-print-scan-visible-45deg-screen__flickr-ross.jpg`: 1950s print with visible screen, checker midtones.
- `bw-halftone__screenprint-coarse-black-halftone-over-spot-colors__flickr-phineasx.jpg`: coarse black halftone over flat teal/pink spot colors.

### Newspaper halftone (3)
- `newspaper-halftone__coarse-cmyk-face-on-newsprint__flickr-joshi.jpg`: coarse CMYK on newsprint, dot gain, cyan fringe, pink fiber flecks.
- `newspaper-halftone__balloons-coarse-cmyk-dots-on-newsprint__flickr-jigpu.jpg`: desaturated CMYK newspaper photo, dots over the whole frame.
- `newspaper-halftone__folded-newsprint-bw-photo-screen-raking-light__flickr-lennymontana.jpg`: folded broadsheet, B/W halftone, yellowish page edges.

### Newspaper text and paper (6)
- `newspaper-text__nyt-body-text-letter-a-1-5mm-microscope__flickr-tolkarover.jpg`: 1.5 mm letter under the microscope, 30-60 um edge fuzz, warm black.
- `newspaper-text__column-text-on-newsprint-fibers__flickr-joshi.jpg`: body text with ink wicking into fibers.
- `newspaper-text__ink-edge-fuzz-extreme-macro__flickr-mdv.jpg`: extreme macro of fuzzy ink edges.
- `newspaper-text__newsprint-5x-city-fibers-specks__flickr-lodder.jpg`: newsprint fibers and blue/brown recycled specks at 5x.
- `newspaper-text__crumpled-japanese-newsprint__flickr-pepperberryfarm.jpg`: crumpled newsprint, vertical text, crease shading.
- `newspaper-text__serrated-press-cut-edge-and-type__flickr-imai.jpg`: serrated web-press cut edge.

### Misregistration (3)
- `misregistration__flag-macro-magenta-fringe-halftone__flickr-walschus.jpg`: magenta plate one dot pitch off, white gap and fringe.
- `misregistration__packaging-yellow-green-plate-offset__flickr-sheeshoo.jpg`: carton with yellow plate offset about 0.3-0.5 mm.
- `misregistration__saturday-headline-yellow-offset-waterdrop__flickr-harris.jpg`: flexo-printed newspaper wrapper, yellow outline offset, water-drop lens.
- (See also `risograph__fluoro-pink-yellow-halo-grain__flickr-crawford.jpg` for 0.5-1.5 mm riso misregistration.)

### Moire (2)
- `moire__rescanned-halftone-moire__commons.png`: digital rescreened portraits showing moire beats.
- `moire__scanned-engraving-color-moire-rainbow__commons.png`: real scan of an engraving with colored rainbow moire.

### Inkjet (5)
- `inkjet__horizontal-banding-color-patches-ruler__flickr-schreiber.jpg`: banding about every 5 mm with ruler for scale.
- `inkjet__test-page-solid-bands-mottle-plain-paper__flickr-waldopepper.jpg`: mottle and streaks on plain paper.
- `inkjet__gray-letter-s-cmy-droplet-scatter-1mm-scale__commons.jpg`: CMY droplet scatter, 1 mm scale bar.
- `inkjet__magenta-ink-soaked-into-plain-paper-fibers-microscope__flickr-speciousreasons.jpg`: amorphous ink blotches in fibers (next to graphite).
- `inkjet__rain-soaked-flyer-dye-ink-runs-cmy-separation__flickr-hugovk.jpg`: water-run dye ink separating into C/M/Y tails.

### Laser print (2)
- `laser-print__toner-letter-a-microscope-scatter__flickr-popeye.jpg`: toner letter edge and satellites, 0.1 mm reticle.
- `laser-print__crisp-toner-text-on-manila-macro__flickr-kramme.jpg`: laser text at normal macro range (crisp).

### Photocopy / xerox (5)
- `photocopy__gray-toner-background-specks-dark-corners__flickr-paree.jpg`: haze, specks, dark corners (texture).
- `photocopy__high-contrast-xerox-zine-covers__flickr-ilhu.jpg`: high-contrast xerox zine covers.
- `photocopy__line-art-dropout-toner-speckle__flickr-stephen.jpg`: line dropout and toner speckle texture.
- `photocopy__zine-cover-black-toner-on-yellow-paper__flickr-kollagekid.jpg`: black toner on yellow paper.
- `photocopy__early-color-copier-art-saturated__flickr-szczelkun.jpg`: early color copier art.

### Risograph (5)
- `risograph__coarse-halftone-yellow-burgundy-black__flickr-sturgill.jpg`: coarse riso halftone, three inks.
- `risograph__3color-overprint-grain-offregister__flickr-sturgill.jpg`: overprint green, grain, off-register.
- `risograph__fluoro-pink-yellow-halo-grain__flickr-crawford.jpg`: fluoro pink/yellow halo 0.5-1.5 mm, roller lines.
- `risograph__fluoro-travel-poster-reprint__flickr-daedal.jpg`: limited spot palette, uneven solids, fluorescent inks.
- `risograph__two-color-pink-black-grainy-tint__commons.jpg`: grainy pink tint and black, whole-sheet view.

### Show-through / wet paper (4)
- `show-through__law-dictionary-thin-paper-reverse-text-ghost__flickr-thought107.jpg`: mirrored printed text between lines, 8-15% contrast.
- `show-through__thin-dictionary-paper-ghost-text__flickr-mackenzie.jpg`: ghost text on thin dictionary paper (subtle).
- `show-through__mirrored-reverse-writing-thin-paper__flickr-mpclemens.jpg`: mirrored reverse writing, colored inks show through.
- `show-through__wet-printed-paper-goes-translucent__flickr-cheeseborough.jpg`: wet paper turning translucent and dark.

### Ink smudge / rub-off / fingerprints (3)
- `ink-smudge__newsprint-ink-transferred-mirrored-onto-palm__flickr-glenn.jpg`: newsprint ink rubbed onto a palm, mirrored readable text.
- `ink-smudge__inky-fingerprint-smudge-ridges-on-lined-paper__flickr-domiriel.jpg`: fingerprint ridges, blob, drag streaks.
- `ink-smudge__wet-finger-smear-test-gray-halo__flickr-redspotted.jpg`: wide, faint, directional smear halo.

### Remaining gaps (open-licensed photos genuinely hard to find; Openverse and Unsplash were unavailable/rate-limited during this audit)
- a real photo of moire from re-photographing a printed halftone page (only a digital demo and an engraving scan)
- a side-by-side of inkjet on plain vs photo paper
- smeared *newsprint* ink on paper itself (we have palm transfer, fingerprints and a pen-ink smear)
- newspaper (not book) show-through on a real page
- color laser halftone under a loupe (the only candidate was out of focus)

The link-only references below cover these.

---

## 5. Link-only references and videos (not downloaded)

### Technical references
- RIT DP3 illustrated glossary, "satellites" (toner/ink satellite drops under magnification): https://www.rit.edu/ipi/dp3/illustrated-glossary-satellites
- RIT DP3 illustrated glossary, "dot shape": inkjet dots look amorphous on plain/matte paper and round on glossy RC paper. https://www.rit.edu/ipi/dp3/illustrated-glossary-dot-shape
- RIT ID tips, offset vs liquid-toner electrophotography under magnification: https://www.rit.edu/ipi/dp3/newsletter-archive/v19/id-tips-offset-vs-liquid-toner-electrophotography
- Graphics Atlas, electrophotography magnification series (toner, laser, copier): https://new.graphicsatlas.org/electrophotography/magnification
- Getty Conservation Institute, Atlas of Analytical Signatures: halftone (PDF with many magnified halftone examples): https://www.getty.edu/conservation/publications_resources/pdf_publications/pdf/atlas_halftone.pdf
- Printplanet thread, why screen angles are 15/45/75/90: https://printplanet.com/threads/screen-angles-why-are-they-15-45-75-and-90.10650/post-114308
- Lines per inch overview (typical lpi per paper type): https://en.wikipedia.org/wiki/Lines_per_inch
- RISE, measurement of print-through (definitions: show-through, strike-through): https://www.ri.se/en/packaging/pulp-and-paper/service/measurement-of-print-through
- TAGA 2011, print-through of newsprint (ink oil causes most of it): https://library-files.taga.org/2011-proceedings/T20110082.pdf
- Epson FAQ, Dmax of photo vs matte papers: https://epson.com/faq/SPT_SP11880K3~faq-101236
- Nikon Small World 2026 inkjet droplet image, article (copyrighted, view only): https://www.digitalcameraworld.com/photography/awards-and-competitions/this-award-winning-image-reveals-a-never-before-seen-view-of-an-inkjet-printer-at-work-heres-how-the-experimental-macro-photographer-captured-it
- Scanning 101: No More Moire (CreativePro): what scan moire of magazine pages looks like and how descreening removes it. https://creativepro.com/scanning-101-no-more-moir/
- Wikipedia, Ben Day process (comic dots vs halftone; useful for a comic-book print mode): https://en.wikipedia.org/wiki/Ben_Day_process
- Legion of Andy, "Ben Day Dots part 6.2: Fun with (mis-)registration" (many magnified comic-book misregistration examples, copyrighted, view only): https://legionofandy.com/2016/06/20/the-history-of-ben-day-dots-part-6-2-fun-with-registration/
- Removed from the folder but still worth a look:
  - Color laser printout under blue light showing yellow tracking dots (CC BY-SA, Flickr): https://www.flickr.com/photos/75994593@N00/2964872261/
  - Color laser printer magnified (out of focus, CC BY-SA, Commons): https://commons.wikimedia.org/wiki/File:Color_Laser_Printer_Magnified.jpg

### Risograph guides and color lists
- University of Illinois riso print guide (PDF): https://web.faa.illinois.edu/app/uploads/sites/6/2021/05/riso_print_guide.pdf
- SAIC "Everything Riso" 2024 (PDF): https://sites.saic.edu/servicebureau/wp-content/uploads/sites/20/2025/03/EverythingRiso_2024.pdf
- Dribbble intro to risograph: https://dribbble.com/stories/2020/03/02/intro-to-risograph
- MICA riso ink colors: https://shingraduate.mica.edu/lab/node/153
- Riso ink hex list (R package source): https://rdrr.io/github/anfederico/risoinks/src/R/color.R

### Photocopy / xerox art (copyrighted, view only)
- Hypebeast, "Hard Copy" photocopier art exhibition: https://hypebeast.com/2026/2/hard-copy-aaron-stern-international-center-photography-new-york
- Aperture, how a Xerox became a time machine: https://aperture.org/editorial/how-a-xerox-became-a-time-machine/
- Generation loss demo article: https://dailydot.com/youtube-video-1000-copies-generation-loss

### Videos

| Video | What to watch for |
|---|---|
| Inside the Riso (Vimeo): https://vimeo.com/141237371 | drum/stencil process, one pass per color, why registration drifts |
| Risograph Printing: The Basics: https://www.youtube.com/watch?v=O25AWJ6VOzo | layer separation, ink translucency, finished-print close-ups |
| RISO Kagaku, Printing technology of RISOGRAPH: https://www.youtube.com/watch?v=ofIh4EtGVno | thermal master making and the ink path (official explainer) |
| RISO two-color art printing (Japanese): https://www.youtube.com/watch?v=XlBskLFJ83A | two-drum overprinting results |
| Risograph Printing: Paper Basics: https://www.youtube.com/watch?v=gbB47IeC5Jg | how paper stock changes grain and ink absorption |
| How to RISOGRAPH PRINT Photos: https://www.youtube.com/watch?v=4P7N8mA1WLU | halftone vs grain dither on photos |
| Printed paper under the microscope!: https://www.youtube.com/watch?v=YC4cZl9j6us | offset rosettes, inkjet scatter, laser toner side by side |
| Why do newspapers print these four colour dots?: https://www.youtube.com/watch?v=6l1zCVina3w | CMYK halftone explained with newspaper macro shots |
| Early Photography in Newspapers and Books: https://www.youtube.com/watch?v=CkKiJDeML5c | history and look of early halftones |
| How a Color Laser Printer Works, Inside an HP 2600: https://www.youtube.com/watch?v=WB0HnXcW8qQ | toner transfer and fuser (why toner sits on top and has a sheen) |
| My Prints have Banding! Wait a minute, that's not banding!: https://www.youtube.com/watch?v=qUDxWItyrbE | real inkjet banding vs other stripes |
| XP600 Drawing Lines? Find the bad nozzle: https://www.youtube.com/watch?v=AesFmlSCWPg | nozzle-clog line artifacts |
| Epson nozzle check: https://www.youtube.com/watch?v=EbwR7RogmYo | what a clogged nozzle pattern looks like |
| Offset registration problem (Hindi): https://www.youtube.com/watch?v=-C_Sd_lsiJY | live misregistration on press sheets |

---

## 6. Open questions for the user

1. **Default print process per paper type.** Should each paper type have a fixed default, or should the user pick it per piece? Proposed defaults:
   - newspaper: coarse 85 lpi CMYK plus newsprint gray
   - magazine: 150 lpi on coated white
   - photo paper: continuous-tone glossy inkjet
   - office paper: home inkjet or laser
2. **How visible should halftone dots be?** Physically correct (150 lpi is invisible at normal zoom, 85 lpi newspaper is just visible), or an exaggerated, stylized coarse dot (screenprint/pop-art 25-45 lpi, like the simonson and phineasx images) as a style option?
3. **Comic-book print mode?** Should there be a "comic book / Ben-Day" mode (newsprint, flat Ben-Day tints, heavy misregistration)? It fits the South Park / flat cut-out style well.
4. **Riso and photocopy: paper types or styles?** For example, a "zine/photocopy" style that forces high-contrast toner on all printed photos.
5. **Show-through on newspaper cut-outs.** Should the app auto-generate fake back-side content (random text and photo blocks) so show-through looks real?
6. **Print imperfections slider.** Should misregistration, banding, specks and smudges be controlled by their own "print quality/age" slider, separate from "cutter skill"? (Recommended: yes.)
7. **Wet glue.** Should wet glue make thin paper translucent and make inkjet ink bleed and separate into colored tails? This is realistic, but might surprise users.
8. **Fingerprint and smudge stamps.** Should these be automatic (random, scaled by a "messiness" slider) or a manual brush/tool?
9. **Fun easter eggs.** Keep or skip yellow laser tracking dots (invisible unless a "blue light" view is added)?
