# 03 - Hand-torn paper edges: reference notes

Folder: `C:\Source\ChristmasCardCreator\references\03-torn-edges`
Metadata for every image (source page, license, author): `manifest.json` in this folder.
File naming: `<subtopic>__<short-desc>__<source>.<ext>`. Subtopic prefixes:
`white-core`, `colored-paper`, `cardstock-layers`, `newsprint`, `photo-tear`, `deckle`, `collage`, `tear-profile`.
`tear-profile` holds images that are mainly about outline shape and the fiber fringe, which apply to every paper type.
`colored-paper` (added in the audit) replaces the planned `construction-paper` prefix: it holds dyed-through vs surface-coloured paper tears.

All numbers below are estimates made from the reference images (assuming normal sheet sizes) and from paper-physics literature.
Treat them as starting values for tuning, not measurements.

Audit (2026-12-17): every image was opened and checked. 6 weak images were removed (too small, too far away, die-cut rather than torn, or a digital cutout), 11 new openly licensed images were added (mostly Unsplash), and the descriptions below were extended with traits observed directly in the images (section 1.9).

---

## 1. Visual characteristics per subtopic (quantitative)

### 1.1 General anatomy of a hand tear (applies to all papers)
- **Tears are bevelled.** A tear runs at a slant through the sheet's thickness, so one piece keeps an overhanging top surface and the other shows the inside of the sheet from above.
  - On surface-coloured, printed or coated paper, the exposed inside shows as a **white/light fibrous band** on one piece only. The matching piece shows a thin dark/shadow edge instead (see `white-core__graph-paper-tear-both-sides-asymmetry__pexels.jpg`).
  - Which piece gets the band depends on tear direction. If you pull the piece toward you with the printed side up, the kept piece shows white. If you pull it away, it shows little or no white.
  - Along a single tear the bevel can **flip sides**, so the band can disappear and reappear (see `white-core__black-paper-white-core-bands-direction-flip__pexels.jpg`).
  - Observed: the band is **widest on convex tongues and pinches to zero in the notches** (`white-core__black-paper-jagged-tear-white-fibres__unsplash.jpg`, 0-4 mm on black paper). So `bevelWidth(s)` should correlate with outline curvature, not be independent noise.
  - Observed: in a set of strips torn from one stack, neighbouring strips can carry the rim on opposite sides (`colored-paper__three-crumpled-strips-thin-white-rims__unsplash.jpg`), because each piece was pulled a different way.
- **White-band width** (at 1:1 print scale):
  - copy/printer paper (80-90 gsm, about 0.1 mm thick): 0.3-1.5 mm
  - coated magazine paper: 0.5-2 mm. It is very bright, because coated stock is 30-35 % clay/filler and the core is bleached fiber.
  - cardstock (250-300 gsm, 0.3-0.4 mm): 1-3 mm, often with a visible step where plies separate
  - The width varies continuously along the edge, from 0 up to the maximum, with a period of about 5-30 mm. It is wider where the tear turned sharply.
- **Outline statistics.** Paper rupture lines are self-affine (fractal). Published Hurst/roughness exponents are about 0.6-0.72; use **H ≈ 0.65**.
  - In practice the outline is a large wander (wavelength 20-100 mm, amplitude 2-10 mm for a careful tear) with medium jaggies (1-5 mm) and micro roughness (0.1-0.5 mm) on top.
  - See the `tear-profile__*` images on black.
- **Grain.** A tear along the machine (grain) direction is noticeably straighter, roughly half the wander amplitude. A tear across the grain wanders more and is raggier. Newsprint is strongly anisotropic.
- **Fiber fringe.** Single fibers stick out past the edge. They are about 20-40 µm thick, so at screen scale they read as a light fuzzy halo.
  - Visible fiber protrusion is about 0.2-1 mm for wood-pulp papers (see `newsprint__torn-newspaper-magnified-10x__commons.jpg`, fibers about 0.3-1 mm).
  - It is 1-3 mm for cotton/rag papers and 2-8 mm for kozo/mulberry or other long-fiber papers (see `deckle__water-torn-kozo-tissue-repair-strips__commons.jpg`).
  - Density is very high (more than 50 fibers per cm) on newsprint and copy paper, and lower with longer hairs on handmade papers.
- **Fracture process zone.** The damage zone in paper is about 3-5 mm wide (literature). This is why the area right next to a tear is slightly thinned, lighter, sometimes stretched or wavy, and often lifts or curls.
- **Lift and curl.** Torn edges are rarely perfectly flat. Thin paper curls 1-5 mm off the surface along the torn edge, and the curl casts a soft shadow (`tear-profile__torn-hole-curled-flaps__commons.jpg`, `collage__torn-billboard-posters-chalais__commons.jpg`).

### 1.2 White core on printed or coloured paper (`white-core__*`)
- The core band is lighter than the surface colour. It is near-white for coated, printed or surface-dyed stock, and a lighter tint of the same colour for dyed-through stock.
- The band's inner boundary (toward the printed area) is soft and ragged. Its outer boundary is the actual fringe of hairs.
- Ink on printed sheets runs right up to the band, with no gap. Halftone dots are visible on magazine and newspaper stock.
- Old printed papers (banknote, ticket) show a cream/brownish rim plus small torn notches and creases that break the ink film (`tear-profile__worn-printed-ticket-tears-and-holes__commons.jpg`). Hole rims on the ticket are brown-stained (dirt picked up by the exposed fibres), and fold creases crack the print into white lines.
- Offset-printed posters (`white-core__halftone-poster-tears-white-core-bands__unsplash.jpg`): halftone dots run right to a crisp white band 0.5-2 mm wide. Long diagonal tears form **sharp saw-teeth** (tooth length 5-30 mm). Where the sheet split into two plies, the band **doubles** (two parallel white lines with a thin coloured skin between).

### 1.3 Construction paper and coloured paper (`colored-paper__*`, plus `white-core__blue-paper-*`)
- Construction paper is groundwood (short, weak fibers) and usually dyed through. A torn edge therefore shows the **same colour, slightly lighter and desaturated**, not white. The light comes from scattering in the loose fibers.
  - Confirmed in `colored-paper__rainbow-dyed-through-construction-paper-tears__unsplash.jpg`: on red, orange, yellow, green, blue and purple strips the torn rim is a lighter tint of the sheet colour with a soft fringe about 0.5-1.5 mm wide, and no white at all. The tint is strongest on dark colours (purple and blue rims look clearly paler) and almost invisible on yellow.
  - The same dyed-through behaviour shows in handmade paper: the red flax deckle has a **pink** rim, not a white one (`deckle__flax-paper-deckle-edge__commons.jpg`).
- The edge is fuzzier and softer than on copy paper. The fringe is short but dense (0.2-0.6 mm), and the outline is more rounded and less sharp.
- Cheap construction paper fades in sunlight, so a slightly faded surface with a fresher-looking torn edge is plausible.
- Surface-coloured craft paper and printed coloured paper show a real white core band instead (`white-core__blue-paper-white-core-band-on-yellow__pexels.jpg`, `colored-paper__purple-turquoise-surface-dyed-white-core__unsplash.jpg`: band 0-3 mm, swinging over a few cm).
- Thin crumpled coloured paper (`colored-paper__three-crumpled-strips-thin-white-rims__unsplash.jpg`) shows a very thin rim (0.3-1 mm) with occasional wider white "bites", and a low wander amplitude (2-5 mm over the whole strip) typical of a slow, careful tear.
- Dyed-through craft cardstock (Bazzill-style) shows a same-colour edge.
- **Remaining gap:** no open-licence macro of a dyed-through construction-paper edge was found (the rainbow image is at normal viewing distance). See the open questions.

### 1.4 Cardstock and cardboard layers (`cardstock-layers__*`)
- Thick boards are multi-ply. A tear or peel separates the plies, which leaves **stepped edges** (two or three visible levels, each 0.1-0.5 mm) and **lighter fuzzy surface-ply tear-outs** where the top ply came off (`cardstock-layers__tape-pulled-surface-ply-fuzz__commons.jpg`).
- Grey chipboard and recycled board have a grey or brown speckled interior.
- Corrugated board shows the liner torn off in patches, exposing the flutes, with lifted flaps (`cardstock-layers__damaged-ripped-cardboard-texture__commons.jpg`).
  - Along a tear-strip the edge is a regular zig-zag that follows the flute pitch (`cardstock-layers__corrugated-tear-strip-exposed-flutes__commons.jpg`).
  - Flute pitch is about 3.5 mm (E), 6.5 mm (B) and 8 mm (C).
- Card tears are less wandering than thin paper. They take more force, so the path is shorter and straighter, with occasional abrupt kinks. The bevel band is wider, and the edge can be slightly crushed or rounded.
- **Partial-thickness peel zone** (`cardstock-layers__honeycomb-board-liner-delamination__unsplash.jpg`): between the intact kraft liner and the fully exposed core there is a band several cm wide that is **lighter, matte and fuzzy**, where only the top part of the liner came off. Its boundary toward the intact surface is irregular and soft, like a stain edge. This is the look to reproduce for a "peeled" layer.
- In hard raking light (`cardstock-layers__corrugated-liner-torn-flutes-raking-light__unsplash.jpg`) the torn liner edge reads as a thick blunt lip with a pale top highlight, and the exposed flutes (about 4-5 mm pitch) become strong bright/dark stripes. Card thickness is visible in a way it never is for thin paper.
- Torn kraft liner (`cardstock-layers__torn-kraft-liner-pieces-over-honeycomb__unsplash.jpg`) has only a slightly lighter, thin (~0.5 mm) rim. Kraft is brown all the way through, so it behaves like dyed-through paper (no white core). The recycled grey core paper underneath is crumpled and frayed.

### 1.5 Newspaper and magazine (`newsprint__*`, `collage__torn-magazine-pages-collage__pexels.jpg`)
- Newsprint is thin (45-50 gsm), greyish and uncoated, with mechanical pulp.
  - The torn edge has a very dense, long-looking fringe relative to the paper thickness (0.3-1 mm).
  - The core is barely lighter than the surface, because the paper itself is grey-white.
  - Tears are strongly direction-dependent, and newsprint tears very straight along its grain.
- Magazine (coated) paper has a glossy surface and a brilliant white core band (0.5-2 mm). The fringe is shorter and the outline more brittle, with small sharp notches.
- In collage use, strips are typically 10-40 mm wide with the white band visible on one or both long edges.
- Observed in flat scans (`newsprint__torn-newsprint-magazine-collage-on-black__unsplash.jpg`, `newsprint__torn-magazine-type-strips-grey-fibre-rims__unsplash.jpg`):
  - Uncoated newsprint rims are **grey-white and translucent** (0.5-2 mm). The print on the back shows faintly through them, and in places the rim takes a pink/red tint from ink on the other side.
  - Coated magazine pieces in the same collage have brighter, more opaque white bands with ragged teeth.
  - Glued-flat strips have almost no shadow. The edge alone (rim colour and fringe) separates the layers.
- `collage__torn-magazine-pages-collage__pexels.jpg`: coated strips carry 1-4 mm white bands that switch sides along a strip. Uncoated strips have softer, greyer rims about 0.5-1 mm wide.

### 1.6 Photographs (`photo-tear__*`)
- Resin-coated (RC) photo paper is a paper core between polyethylene layers.
  - A tear shows a white base line (0.2-1 mm) and sometimes **stretched plastic film or threads** instead of paper fibers. Tests of RC paper report these plastic threads.
  - The edge looks cleaner and more glassy than paper, with little fuzz.
- Fiber-based (baryta) prints tear fibrously, like thick paper. The emulsion cracks and chips separately, revealing a bright white base (`photo-tear__bw-print-creases-chipped-white-base__commons.jpg`, `photo-tear__1950s-color-print-torn-and-rejoined__commons.jpg`).
- Observed in `photo-tear__1950s-color-print-torn-and-rejoined__commons.jpg`: the white base line along the tear is a **zig-zag** with small teeth every 2-4 mm, because the emulsion broke on a slightly different path than the paper base.
- In `photo-tear__bw-torn-photo-of-person__pexels.jpg` the horizontal tear has a thin white burr rim, while the vertical tear is a straighter, clean split. Same sheet, different direction: the grain effect again.
- Creases in photos show as **white crack lines** across the image, about 0.2-0.5 mm wide.
- Photos curl toward the emulsion side. Torn photo pieces lift at corners.
- Printed photos (inkjet or press, `photo-tear__bw-torn-photo-of-person__pexels.jpg`) behave like printed paper: a thin white core rim with small burrs.

### 1.7 Deckle and water-torn edges (`deckle__*`)
- A true deckle forms where pulp meets the mould frame. The edge is **thinner** (a thickness falloff over about 2-8 mm), so it is **lighter and translucent when backlit**.
  - The outline is lobed: lobes 3-15 mm wide with an amplitude of 1-5 mm.
  - Loose fiber wisps reach 1-5 mm beyond the edge (`deckle__flax-paper-deckle-edge__commons.jpg`).
  - Observed in the flax sheet: besides the rounded lobes there are occasional **protruding tongues 2-6 mm long**. The thinning rim is a lighter pink of the sheet colour, because the pulp is dyed through.
- Machine-made watercolour paper has a "mould-made" deckle, which is more regular and lower in amplitude (`deckle__dried-flower-deckle-edge-paper__pexels.jpg`).
- A **water-torn** edge is made by wetting a line, then pulling. It is soft and feathered, with no white bevel band and very long fibers (2-8 mm for kozo).
  - It is the standard for chigiri-e (`deckle__water-torn-kozo-tissue-repair-strips__commons.jpg`, `collage__chigiri*`).
- A **ruler tear** is straight, with fine roughness (amplitude under 0.5 mm) and a short fringe. A **deckle ruler or tear guide** gives a repeating pattern with a period of about 5-15 mm.

### 1.8 Torn-paper collage (`collage__*`)
- Pieces overlap with every edge visible. The white bands and fringes form a light outline around shapes, a natural "halo" separation between colours.
- Each layer casts a soft contact shadow, roughly 0.3-1 mm offset at print scale, and more at lifted edges.
- **Chigiri-e**: very soft blended edges, with pieces used like brush strokes.
- **Kids' collage** (`newsprint__collage-from-torn-newspapers__commons.jpg`): big, chunky, triangular tears (mountains made of zig-zags), mixed with cut pieces. Glue is visible, pieces wrinkle and lift, and the white bands are uneven.
- **Décollage / torn posters**: many layers and generations, with patches of white backing paper, ply splits and glue residue (`collage__1950s-ripped-posters-*`, `collage__layered-street-posters-*`, `collage__torn-billboard-*`).
  - In the Paris metro posters the gaps show **white and kraft backing paper and ochre/yellowed glue**, not just the wall.
  - In `collage__layered-street-posters-torn-white-rims__unsplash.jpg` dozens of stacked layers torn along one valley read as **many parallel thin white contour lines** (0.5-3 mm each), like a topographic map. That is a strong visual motif for "layered paper".
  - Billboard flaps lift 1-5 cm and cast soft shadows that stretch with the lift height.

### 1.9 Traits observed during the audit (per image, for calibration)
| Image | Trait | Value seen |
|---|---|---|
| white-core__black-paper-jagged-tear-white-fibres__unsplash.jpg | core band on black card | 0-4 mm; widest on convex tongues, zero in notches; loose white hairs on dark ground |
| white-core__graph-paper-tear-both-sides-asymmetry__pexels.jpg | bevel vs undercut | white bevel ~2-4 mm on one piece; dark hairy gap on the other |
| white-core__halftone-poster-tears-white-core-bands__unsplash.jpg | printed poster tears | band 0.5-2 mm, doubled where plies split; saw-teeth 5-30 mm |
| colored-paper__rainbow-dyed-through-construction-paper-tears__unsplash.jpg | dyed-through edge | same hue, lighter; fringe 0.5-1.5 mm; soft 1-3 mm layer shadows |
| colored-paper__purple-turquoise-surface-dyed-white-core__unsplash.jpg | surface-dyed edge | white band 0-3 mm, period of a few cm |
| colored-paper__three-crumpled-strips-thin-white-rims__unsplash.jpg | careful tear on thin paper | rim 0.3-1 mm; wander only 2-5 mm per strip; rim side differs per strip |
| deckle__flax-paper-deckle-edge__commons.jpg | dyed-through deckle | pink (not white) rim; lobes 3-10 mm; tongues 2-6 mm |
| cardstock-layers__honeycomb-board-liner-delamination__unsplash.jpg | partial-thickness peel | lighter, matte, fuzzy zone several cm wide around the hole |
| cardstock-layers__corrugated-liner-torn-flutes-raking-light__unsplash.jpg | board edge in side light | blunt lip, flutes about 4-5 mm pitch |
| newsprint__torn-magazine-type-strips-grey-fibre-rims__unsplash.jpg | newsprint rim | translucent grey-white 0.5-2 mm; print from the back shows through |
| collage__torn-magazine-pages-collage__pexels.jpg | coated vs uncoated | coated 1-4 mm bright white; uncoated 0.5-1 mm grey and soft |
| photo-tear__1950s-color-print-torn-and-rejoined__commons.jpg | photo emulsion break | zig-zag white line 0.5-1.5 mm, teeth every 2-4 mm |
| collage__layered-street-posters-torn-white-rims__unsplash.jpg | many stacked layers | parallel white contour lines 0.5-3 mm |
| tear-profile__bw-torn-paper-collage-strips__pexels.jpg | fringe halo on black | soft grey halo ~1 mm; lighter delaminated patches inside the edge |

Light behaviour seen across the set:
- The core band is always **matte**, even on glossy stock: it never carries the specular highlight the printed surface does.
- On a dark background, thin rims and fringes look **brighter than the sheet**, because the fibres scatter light. On a light background the same fringe reads as a faint grey halo.
- Lifted edges cast shadows whose softness grows with lift height. Flat-glued scans show almost no shadow at all.

---

## 2. Variation with skill level and material

| Skill / method | Large wander (per 10 cm) | Jaggies | White band | Fringe | Other tells |
|---|---|---|---|---|---|
| Kindergarten (age 4-6) | 10-30 mm, chunky polygons, sudden direction changes | 2-6 mm, notches | very uneven, flips often, sometimes 3-4 mm | normal | over-tears and accidental slits; small bits still attached; pieces crumpled or creased from grip; thumb-pinch "bites"; tear stops partway and restarts |
| Casual adult | 5-15 mm | 1-3 mm | mostly one side (consistent pull), 0.5-2 mm | normal | some wobble at start and end of each pull, about every 2-5 cm |
| Careful adult (2 cm tear-and-pause strokes) | 2-6 mm | 0.5-2 mm | consistent, deliberate | fuller "feathered" edge | segment rhythm visible at about 2 cm |
| Fast single rip | 5-20 mm, smoother arcs | small | narrow | short | long smooth curves; feathering lost |
| Ruler/straightedge tear | under 1 mm | 0.1-0.5 mm | thin, uniform | short | near-straight lines |
| Water-torn (chigiri-e, skilled) | follows the drawn line exactly | none | none (wet fibers pull out) | 1-8 mm soft feathers | soft halo, slightly thinner edge |
| Deckle ruler / tear guide | periodic | periodic 5-15 mm | thin | normal | regular repeat (looks mechanical if overdone) |

Material modifiers (multiply the base tear parameters):
- **Newsprint**: wander ×1.0 across grain, ×0.4 along grain. Fringe long and dense. Core contrast low (grey on grey).
- **Copy paper**: baseline. Core contrast medium on colours, invisible on white.
- **Magazine/glossy**: wander ×0.8, fringe ×0.6, core contrast high (bright white against ink), notches sharper.
- **Construction paper**: wander ×1.1, fringe ×0.8 but softer, core = same hue ×1.15 lightness and ×0.7 saturation.
- **Cardstock**: wander ×0.6, jaggies ×1.3, white band ×2, stepped plies, occasional ply split (a thin skin peels back 2-10 mm).
- **Corrugated/chipboard**: wander ×0.5, flute zig-zag, grey interior, liner peel patches.
- **Photo paper (RC)**: wander ×0.7, fringe ×0.2, crisp white base line, optional plastic-thread strands, strong curl.
- **Handmade/kozo/watercolour**: wander ×1.0, fringe ×3-6, thinning translucency zone, near-zero core contrast.

---

## 3. WebGL / procedural implementation hints

1. **Tear path generation (CPU, when the user commits a tear or selection).**
   - Start from the user's selection outline or lasso and resample at about 0.25 mm of paper scale.
   - Displace each point along the normal with 1D fBm at H ≈ 0.65 (amplitude ratio per octave 2^-0.65 ≈ 0.64), 6-8 octaves, wavelengths from about 80 mm down to 0.3 mm.
   - Scale amplitude by **grain anisotropy**: `a = mix(a_along, a_across, abs(sin(theta_edge - theta_grain)))`.
   - Add rare "kinks": Poisson-distributed with a mean spacing of 20-60 mm, where the tangent rotates 20-60°. This is where the white band gets wider.
   - Skill presets change the amplitudes, add a segment rhythm (pause every 15-25 mm), and for kids add polygonal simplification with random notches.
2. **Store the result as a signed distance field (SDF) texture per piece**, plus two 1D textures along the arc length:
   - `bevelSide(s)`: smooth noise in [-1,1], period 10-40 mm. The sign says which piece shows the core. A global bias comes from the "tear toward / away" setting.
   - `bevelWidth(s)`: 0..wmax, modulated by kinks. Also couple it to the outline's signed curvature: wider on convex tongues, near zero in concave notches (observed on the black-paper and halftone-poster images).
   - `coreTint`: white for surface-coloured, printed or coated stock; `mix(paperColor, white, 0.15-0.3)` with saturation ×0.7 for dyed-through stock (construction paper, kraft, dyed handmade paper).
   - Optional `plySplit(s)`: a rare second band offset 0.3-1 mm inward to draw the doubled white line seen where a printed sheet split into two plies.
3. **Fragment shader for a torn piece.** Inputs: d = SDF distance in mm (negative inside), s = arc parameter.
   - Paper body is where `d < -coreWidth(s)`: show the printed or coloured surface.
   - The core band is where `-coreWidth(s) < d < 0`: show the core colour (white or tinted) times a fibrous noise texture (stretched along the edge normal), plus slight AO at its inner boundary.
   - The fringe is where `0 < d < fringeLen`: alpha = fiberMask(u along edge, d) × falloff.
     - Generate the fiber mask with stretched, anisotropic Worley/Gabor noise or a pre-baked "hair strip" atlas.
     - Fibers point roughly along the outward normal, ±40° spread, with log-normal lengths (median 0.4 mm for wood pulp, 3 mm for kozo).
   - Use a smooth alpha ramp over about 0.05-0.15 mm at print scale for anti-aliasing. Never use a hard binary edge.
4. **Thickness and lighting.**
   - Derive a height map: body = 1, core band = 0.4-0.7 ramp (bevel), fringe = 0.1.
   - Take normals from that and add tiny specular for glossy papers only on the body (the core band is matte, roughness about 1).
   - For deckle, add a thickness falloff that raises transmission/translucency (lighter when a light layer sits behind it) and lowers the shadow strength.
5. **Shadows and lift.**
   - Drop shadow with offset 0.3-1 mm, blur 0.5-2 mm, opacity 0.15-0.35, multiplied over the layers below.
   - Optional edge-lift field: lift(s) from noise times the curl tendency (high for thin or photo paper, low for card). It offsets and blurs the shadow more where the edge lifts, and darkens the underside slightly.
   - In 2.5D mode, render lifted edges with a small parallax.
6. **Cardstock plies.** Render 2-3 stacked SDF offsets, each with its own small noise, giving visible steps. Occasionally peel a "skin" region (a polygon 2-10 mm) of the top ply, exposing the lighter or greyer inner ply with a fuzzy border.
7. **Photo paper.** Thin white base line (0.2-0.6 mm), almost no fringe, optional sparse "plastic thread" strands (long, thin, semi-transparent, slightly specular). Crease tool: white crack lines along a polyline with small chips.
8. **Water-torn mode.** Set the core band to 0. Use a long fringe with a lower-frequency outline (fewer high octaves) and a thinning zone of 1-3 mm (alpha 0.7-0.9 plus a lighter tint).
9. **Deckle mode.** Lobe outline from 1D Worley/cellular noise (lobe width 3-15 mm), thickness falloff 2-8 mm, wisps.
10. **Performance.**
    - Bake SDF and edge textures once per piece on edit, at 2-4 px per 0.1 mm for export resolution, or lower for the interactive preview.
    - Keep the shader cheap: two noise lookups plus an atlas lookup.
    - Generate the fringe atlas once offline from procedural noise, or from these references with the background removed (for internal look-dev only, respecting licences).
11. **Look-dev targets.** Match:
    - `white-core__graph-paper-tear-both-sides-asymmetry__pexels.jpg` (both-side asymmetry)
    - `white-core__black-paper-jagged-tear-white-fibres__unsplash.jpg` (band width vs curvature, hairs on dark)
    - `colored-paper__rainbow-dyed-through-construction-paper-tears__unsplash.jpg` (dyed-through edge tint; stacked-strip shadows)
    - `newsprint__torn-newspaper-magnified-10x__commons.jpg` (fiber density) and `newsprint__torn-magazine-type-strips-grey-fibre-rims__unsplash.jpg` (translucent newsprint rim)
    - `cardstock-layers__honeycomb-board-liner-delamination__unsplash.jpg` (ply peel zone)
    - `deckle__flax-paper-deckle-edge__commons.jpg` (deckle) and `collage__chigiri-e-friends-7-summerfield__commons.jpg` (soft collage)
12. **Peel tool for card.** Paint the partial-thickness zone as a lighter (+10-20 % luminance), matte, high-frequency fuzzy region with a soft, stain-like irregular boundary, bounded by a full-thickness torn lip with a small curl shadow.

---

## 4. Image index

| File | Subtopic | What to look at |
|---|---|---|
| white-core__graph-paper-tear-both-sides-asymmetry__pexels.jpg | white core | Wide white feathered bevel on one piece vs dark shadow gap on the other: the key asymmetry |
| white-core__blue-paper-white-core-band-on-yellow__pexels.jpg | white core / coloured paper | Variable-width white band (0-3 mm) on blue paper |
| white-core__black-paper-white-core-bands-direction-flip__pexels.jpg | white core | White rims on black paper; the band vanishes where the bevel faces away |
| white-core__black-paper-jagged-tear-white-fibres__unsplash.jpg | white core | 0-4 mm band on black card, widest on tongues, zero in notches; white hairs (best calibration image) |
| white-core__halftone-poster-tears-white-core-bands__unsplash.jpg | white core / print | Halftone print to a crisp white band; saw-tooth tears; doubled band at ply splits |
| white-core__torn-printed-poster-scrap-white-rim__commons.jpg | white core | White rim all around a printed scrap |
| white-core__old-printed-banknote-torn-in-two__commons.jpg | white core / old print | Frayed pale rim on old printed paper |
| colored-paper__rainbow-dyed-through-construction-paper-tears__unsplash.jpg | coloured / construction paper | Dyed-through strips: rim is a lighter tint of the same hue, no white; stacked-strip shadows |
| colored-paper__purple-turquoise-surface-dyed-white-core__unsplash.jpg | coloured paper (surface-dyed) | White core 0-3 mm on surface-coloured crumpled paper |
| colored-paper__three-crumpled-strips-thin-white-rims__unsplash.jpg | coloured paper (thin) | Thin rims (0.3-1 mm) on opposite sides of neighbouring strips; low-wander careful tear |
| cardstock-layers__damaged-ripped-cardboard-texture__commons.jpg | cardstock / cardboard | Liner ripped off, flutes and plies exposed |
| cardstock-layers__tape-pulled-surface-ply-fuzz__commons.jpg | cardstock | Fuzzy white surface-ply tear-outs on grey card |
| cardstock-layers__corrugated-tear-strip-exposed-flutes__commons.jpg | cardboard | Zig-zag flute profile along a tear-strip (semi-mechanical) |
| cardstock-layers__corrugated-liner-torn-flutes-raking-light__unsplash.jpg | cardboard | Thick blunt liner lip and flutes in hard raking light |
| cardstock-layers__honeycomb-board-liner-delamination__unsplash.jpg | cardstock (ply peel) | Lighter matte fuzzy partial-thickness peel zone around the torn liner |
| cardstock-layers__torn-kraft-liner-pieces-over-honeycomb__unsplash.jpg | kraft | Dozens of kraft tear outlines; kraft has no white core |
| newsprint__torn-newspaper-magnified-10x__commons.jpg | newsprint | Fiber fringe density and length (10x; small, 500 px) |
| newsprint__collage-from-torn-newspapers__commons.jpg | newsprint / kids' collage | Torn brochure mountains vs cut clouds (kindergarten look) |
| newsprint__torn-newsprint-magazine-collage-on-black__unsplash.jpg | newsprint / magazine | Flat scan: grey soft newsprint rims vs bright white coated-paper bands; one cut shape for comparison |
| newsprint__torn-magazine-type-strips-grey-fibre-rims__unsplash.jpg | newsprint / magazine | Translucent grey rims with verso show-through; glued-flat strips with no shadow |
| photo-tear__1950s-color-print-torn-and-rejoined__commons.jpg | photo | Zig-zag white base line along a torn colour print |
| photo-tear__bw-print-creases-chipped-white-base__commons.jpg | photo | White crease cracks, chipped corners |
| photo-tear__bw-torn-photo-of-person__pexels.jpg | photo / printed photo | Two pieces offset; thin white rim and burrs on one tear, clean split on the other |
| deckle__flax-paper-deckle-edge__commons.jpg | deckle | True deckle lobes and tongues; pink (dyed-through) rim; wisps |
| deckle__dried-flower-deckle-edge-paper__pexels.jpg | deckle | Subtle mould-made deckle at normal scale; soft contact shadow |
| deckle__water-torn-kozo-tissue-repair-strips__commons.jpg | water-torn / layered edge | Water-torn kozo feathers; stepped torn edge of old paper |
| collage__chigiri-e-friends-7-summerfield__commons.jpg | collage (chigiri-e) | Soft-edged layered painted pieces; one straight edge for contrast |
| collage__torn-magazine-pages-collage__pexels.jpg | collage / magazine | Coated strips with 1-4 mm white bands vs soft grey uncoated rims |
| collage__1950s-ripped-posters-paris-metro__commons.jpg | collage (décollage) | Layered torn posters; white/kraft backing patches; ochre glue |
| collage__1950s-ripped-posters-paris-metro-2__commons.jpg | collage (décollage) | Layered torn posters, ply skins |
| collage__torn-billboard-posters-chalais__commons.jpg | collage / posters | Curled flaps with shadows |
| collage__layered-street-posters-torn-white-rims__unsplash.jpg | collage / posters | Dozens of layers torn along one valley: parallel white contour lines |
| tear-profile__matching-halves-on-black__flickr.jpg | outline | Interlocking halves; multi-scale outline |
| tear-profile__white-paper-on-black-2__flickr.jpg | outline | Silhouette wander and jaggies |
| tear-profile__white-paper-on-black-3-fibers__flickr.jpg | outline / fringe | Fibers past the edge |
| tear-profile__bw-torn-paper-collage-strips__pexels.jpg | outline / fringe | Fluffy grey halo, delamination |
| tear-profile__torn-hole-curled-flaps__commons.jpg | lift / curl | Torn hole with curling flaps |
| tear-profile__worn-printed-ticket-tears-and-holes__commons.jpg | damage | Notches, brown-stained holes, white crease cracks in printed card |
| tear-profile__torn-edge-of-paper-microscope__commons.jpg | fringe (micro) | Fiber network at a torn edge under a microscope |

39 images in total, all listed in `manifest.json` (file list and manifest were compared after the audit; they match).
Subtopic coverage: white-core 7, colored-paper 3, cardstock-layers 6, newsprint 4 (+1 magazine collage under collage), photo-tear 3, deckle/water-torn 3, collage 6, tear-profile 7.

Removed in the audit (links kept in section 5): the Barcelona torn-posters door (too far away to see edges), two small chigiri-e images (500 px and 370 px; edges unreadable), the Neustein installation (room scale), the 1939 die-cut scalloped card (cut, not torn), and the "Tattered Edges" PNG (a digitally masked texture, not a real tear).

---

## 5. Link-only references and videos (not downloaded)

### Link-only images (copyrighted, or downloads blocked)
These Flickr Commons torn photographs are public domain or no-known-copyright, but the Flickr CDN returned 503 throttling errors for every download attempt:
- https://www.flickr.com/photos/saltonline/13080139503/ - "A Torn Photo" (Flickr Commons institution account).
- https://www.flickr.com/photos/statelibraryofnsw/53542249893/ - State Library of NSW (Flickr Commons): torn or damaged photograph.
- https://www.flickr.com/photos/library_of_congress/5579667404/ - Library of Congress (Flickr Commons): damaged or torn photograph.
- https://www.flickr.com/photos/twm_news/6257200008/ and https://www.flickr.com/photos/twm_news/5342735696/ - Tyne & Wear Archives (Flickr Commons): damaged or torn photographs.

These were found by search but could not be opened. Check the pages yourself; the descriptions above are from the search results only.

Removed from the folder during the audit (openly licensed, but weak as references; links kept in case you want them):
- https://commons.wikimedia.org/wiki/File:Barcelona_-_Torn_Posters_by_the_Sea.jpg - dense torn-poster door, shot from too far away (CC0).
- https://commons.wikimedia.org/wiki/File:%27Entre_Nous%27_by_Paddy_Summerfield.jpg - chigiri-e with translucent tissue layering; only 500 px available (CC BY-SA 4.0).
- https://commons.wikimedia.org/wiki/File:Chigirie01.jpg - chigiri-e Mt Fuji, very soft blending; 370x470 px (public domain).
- https://commons.wikimedia.org/wiki/File:NeusteinTornPaperWorks.jpg - torn-paper installation at room scale (CC0).
- https://commons.wikimedia.org/wiki/File:StateLibQld_1_242037_Story_Bridge_Smoke_Social_invitation_card,_1939.jpg - die-cut scalloped "faux deckle" card; useful only as a mechanical-deckle comparison (public domain).
- https://commons.wikimedia.org/wiki/File:Tattered_Edges.png - digitally masked aged-paper cutout (CC BY 2.0).

Further openly licensed candidates seen during the audit but not downloaded (enough coverage already, or similar to kept images):
- https://unsplash.com/photos/a-collage-of-various-different-types-of-paper-9Om2tG7Uc6Y - torn literature posters on a wall in Marseille (Etienne Girardet, Unsplash License).
- https://unsplash.com/photos/torn-layered-street-posters-on-wall-CXjp1ycr5Vw and https://unsplash.com/photos/torn-paper-posters-on-a-black-background-JHmaQ4T9d8c - more torn-poster layering (Unsplash License).
- https://unsplash.com/photos/torn-piece-of-paper-with-a-womans-eye-on-it-yw8ocHxo4vQ - small torn magazine scrap on asphalt with a white rim (downloaded and rejected: the scrap fills only a small part of the frame).
- https://commons.wikimedia.org/wiki/File:Jo_(torn_in_half,_bridge_on_verso)_(NYPL_Hades-1095103-1605400).jpg - NYPL photograph torn in half (public domain, 5706x4554). Could fill photo-tear further; not fetched because Commons downloads were being rate-limited.
- Commons "Handmade paper" category (Cattail, Silk and Yucca handmade paper, CC BY-SA 4.0, by Ckazilek): handmade sheets that may show deckle edges. Downloads were rate-limited (HTTP 429) during the audit.
- Caution: the Unsplash account "Vive Content" has many "torn paper layers" images that look AI-generated or rendered (too-regular fibre, impossible lighting). They were avoided on purpose.

Source availability during the audit: the Openverse API was rate-limited for about 23 h, the Unsplash API returned 401 to scripts (photo pages were read by hand and the CDN image downloaded), Pexels returned 403, and Wikimedia Commons full-text search often failed with "cirrussearch-too-busy" (category listings and title lookups still worked).

Other link-only references:
- Art Institute of Chicago: Auguste Lepère prints with deckled edges (public domain, but the image server blocks scripts). https://www.artic.edu/artworks/80623, https://www.artic.edu/artworks/28610, https://www.artic.edu/artworks/46317, https://www.artic.edu/artworks/46326
- Paper Slurry: animated GIF of a real deckle forming on a handmade sheet. http://paperslurry.com/blog/2015/12/30/the-real-deckle-edge-in-handmade-paper-animated-gif
- Copyrighted artists, for style only (do not copy):
  - Eric Carle (painted tissue-paper collage; mostly cut, partly torn): https://www.carlemuseum.org/
  - Leo Lionni (torn-paper mice in "Frederick" and "Swimmy")
  - Mimmo Rotella and Jacques Villeglé (décollage, torn posters): https://en.wikipedia.org/wiki/D%C3%A9collage

### Videos
Timestamps were not verified; the notes say what to look for.
- https://www.youtube.com/watch?v=0hQCgKUJ4Ik - "Tearing Without White Edges - Tutorial Tidbit". Shows how pulling toward or away from you controls the white core; this is the clearest demo of the bevel side.
- https://www.youtube.com/watch?v=jx-ABIUAX1k - "How To Make A Torn Paper Collage - From Start To Finish". Typical adult collage workflow: piece sizes, layering, glue.
- https://www.youtube.com/watch?v=ZTf9SWnbBPw - "Torn Paper Collage - Art in Action". Classroom or kid-style tearing and gluing.
- https://www.youtube.com/watch?v=f39gVj-TRtg - "Tutorial: Torn Paper Collage". Tearing small pieces for shading.
- https://www.youtube.com/watch?v=bND4RLSNDVY - "Creating a torn paper ocean collage". Magazine-page tearing; white edges used as wave highlights.
- https://www.youtube.com/watch?v=dINDK4G4kbs - "Chigiri-e in 3 Simple Steps". Water-line tearing technique.
- https://www.youtube.com/watch?v=Gjot6G05J84 - "Chigiri-e Crane". Feathered washi edges in close-up.
- https://www.youtube.com/watch?v=PvLXztkWt1o - "How to make Fine Paper Collage" (Japanese). Very fine water-torn pieces.
- https://www.youtube.com/watch?v=4uo6I7ACBy4 - "Making Japanese Torn Paper Art / Chigirie".
- https://www.youtube.com/watch?v=zkRGqiTUVEM - "How to tear a nice deckled edge on watercolor paper". Fold, wet, then tear.
- https://www.youtube.com/watch?v=yAh-qkKN9sU - "EASY way to tear 300lb watercolor paper (Arches) and keep deckled edges". Thick-paper deckle.
- https://www.youtube.com/watch?v=z9xsjqPxGoY - "Joye Moon Workshop: Tearing watercolor paper for a deckle edge".
- https://www.youtube.com/watch?v=s7CwJn3auSU - "DIY DECKLED or torn EDGES for Watercolor Paper". Compares ruler tear and deckle ruler.
- https://www.youtube.com/watch?v=vyheqz_PDpY - "Tearing the white paper sheet into two pieces". Slow-motion tear; good for animating a tear.
- https://www.youtube.com/watch?v=ZOKUUl5GrUU - "Time Warp - Paper Cut". High-speed footage of paper failing.

### Text sources used
- Craft guides on tear direction and the white core: FaveCrafts, BellaOnline, Splitcoaststampers, Lisa's Stamp Studio, Vaessen Creative, The Graphics Fairy (ruler, wet and tear-guide methods), Lime Trees Studio (tear-and-pause strokes; why the torn-off strip is straight from the back).
- Paper Slurry, and Wikipedia "Deckle" (deckle formation and translucency).
- Fracture physics: roughness exponents of paper rupture lines, 0.6-0.72 (cond-mat papers), and paper fracture-process-zone size of 3-5 mm (Niskanen et al.).
- Tom's Hardware photo-paper tests (RC plastic threads).
- Grain tear test (CreativePro / Indiana Public Media).
- CAMEO materials database (construction paper: groundwood, fades).
- Wikipedia "Coated paper" (30-35 % clay content).

---

## 6. Open questions for the user
1. **White core control.** Should the white core band be random and automatic (it flips along the edge like a real tear), or a per-piece setting (none / one side / strong)? Should it default to "toward you" (white visible), the classic collage look?
2. **Construction paper.** Most children's construction paper is dyed through, so the torn edge is the same colour, only fuzzier and lighter. Do you want that realistic look, or the more graphic white edge on everything?
3. **Lifted edges.** Should torn pieces be allowed to curl or lift off the card (shadows, 2.5D), or stay flat-glued by default?
4. **Water tearing.** Should water-torn (chigiri-e, soft feathered) be its own tool next to "hand tear", or a "wet/soft" slider on the tear tool?
5. **Kindergarten mode.** Should it include deliberate "mistakes": accidental over-tears, small slits, attached hanging bits, crumpled or creased pieces?
6. **Print size.** What size and resolution will the cards be printed at (for example A5 at 300 dpi)? Fiber detail needs to be tuned to the real physical scale.
7. **Photo tears.** For photos you tear out, should the edge behave like real photo paper (crisp white base line, curl) or like a photo printed on plain paper (fibrous white core)?
8. **Reference gaps.** The audit added a normal-distance image of torn dyed-through construction paper (`colored-paper__rainbow-*`), but macro close-ups of that edge, of torn RC photo paper and of torn watercolour/deckle paper are still missing, because the open-licence sources were rate-limited or empty. If you can tear a few samples and photograph them against black (macro, raking light), that would be the best calibration data.
9. **Kraft and card.** Kraft and brown card tear with no white core (brown all the way through). Should kraft be a separate paper type with its own edge preset, and should card support the "peeled layer" look (lighter fuzzy zone where the top ply came off)?
