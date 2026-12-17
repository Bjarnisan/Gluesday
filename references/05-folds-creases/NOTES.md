# 05 - Folds, creases and folded edges

This folder covers paper that is folded rather than cut, or that has been folded, creased, crumpled, curled or lifted after it was cut. There are 49 reference images (see `manifest.json`). All of them are openly licensed (CC / PD / CC0) photos from Wikimedia Commons and Flickr. Copyrighted or watermarked material is listed as links only in section 5. Section 7 records the quality audit (what was checked, removed and added).

Units: card-scale sizes are in mm, followed by pixels at 300 dpi in brackets (1 mm is about 11.8 px). Values marked "obs." are my estimates from the reference photos. Values marked "lit." come from the sources in section 5.

---

## 1. Quantitative visual characteristics per subtopic

### 1.1 Single folds and crease lines (`single-fold__*`)
- **Shape of a crease across its width.** A fold that has been opened again is not a single line. It has two parts:
  - a narrow dark valley, about 0.2-0.5 mm wide (2-6 px);
  - a lighter ridge or shoulder on the lit side, about 0.3-1 mm (4-12 px).

  The dark core is 10-25 % below the paper value. The highlight is 5-15 % above it. (obs., `reopened-crease-lines-radiating`, `scored-crease-line-macro`)
- **Machine-scored crease on board.** This is a rounded bead about 1-1.5 mm wide, with one soft dark side and one bright side. Printed lines that cross the score kink slightly and darken at the bead. (obs., `scored-crease-line-macro`)
- **Residual angle.** A folded sheet that is opened again almost never lies flat.
  - Copy paper keeps about 5-20 deg of dihedral angle at the crease.
  - Card keeps 15-40 deg.

  Under diffuse light, the panels on either side therefore differ by about 3-10 % in brightness. (obs., `trifold-note-soft-folds`, `unfolded-snowflake-radial-creases`)
- **Standing fold (two planes).** Under a single key light, the lit face and the shaded face differ by a factor of 1.3-2.5 in brightness. A soft contact shadow sits at the spine. (obs., `pink-card-v-fold-two-planes`, `standing-fold-two-plane-shading`)
- **The fold seen as an edge.** It appears as a thin, bright, rounded rim, about 1-2 px on a 1024 px photo of a sheet. The bend radius grows with thickness:
  - copy paper: about 0.1-0.3 mm;
  - 300 gsm card: about 0.5-1 mm.

  Fold strain is roughly t/(2r), so thick stock has to be scored or it cracks. (lit. Rao/Tawfick/Shlian/Hart, ASME 2013)
- **Shading band width.** The brightness bands on either side of a crease are about 1 % of the page width. Augraphy's proposed fold model uses gradient_width about 0.01, fold noise about 0.5, and about 10 deg of orientation jitter. (lit. augraphy #21)
- **Straightness.**
  - Hand folds wander about 0.5-2 mm over 100 mm and are often 0.5-2 deg off square.
  - Scored or machine folds are straight to well under 0.2 mm.
- **Crease colour depends on the paper (audit obs.).** Do not always draw a crease as a dark line:
  - White or light paper: dark valley line plus a light shoulder (above).
  - Dark grey paper: the crease is still a 1-3 px dark line, with only a faint light edge on one side (`reopened-crease-lines-radiating`).
  - Thin dyed or translucent coloured paper: the crease turns *lighter* than the paper, a 2-4 px pale line from stress-whitened fibres (`origami__translucent-red-paper-crease-whitening`: pink-white lines on red).
  - Kraft or tinted paper with many creases: thin 1-2 px slightly darker, warmer (brownish) lines (`origami__precreased-grid-intersection-pinches`).
- **A fold can have no line at all.** On a standing 90 deg fold of card under soft light, the hinge reads only through the value step between the two planes (about 20-30 % darker on the shaded plane) plus a soft cast shadow (`standing-fold-two-plane-shading`). So the line term should fade out as the fold angle grows and the two-plane shading takes over.
- **Score macro in pixels (audit obs.).** In the 1920 px wide macro photo (the field of view is not known; the bead is about 0.5 % of the image width), the scored bead is a dark valley of 8-12 px with a 6-10 px bright shoulder. A printed line crossing it darkens into a small blob and jogs sideways 1-2 px (`scored-crease-line-macro`).
- **Folded snowflake centre.** Where 8 creases meet, the paper does not lie flat: there is a crumpled knot about 10-15 mm across, and the cut edges have small overcut notches where the scissors ran past the fold (`unfolded-snowflake-radial-creases`).

### 1.2 Folded-over corners / dog-ears (`dog-ear__*`)
- **Geometry.**
  - The flap is a near right-angled triangle with legs of 10-40 mm on a page.
  - The fold line lies at 45 deg +/- 15 deg to the edges.
  - The fold line is a single thin, dark, straight line about 0.2-0.4 mm wide.
- **Flap content.** The flap shows the back of the sheet:
  - blank, or
  - on thin printed paper (60-90 gsm), the front print mirrored at about 10-30 % opacity;
  - on a double-sided printed page (book page), the reverse-side print at full strength, rotated or offset relative to the front, with the front print showing through faintly at about 10-20 % (audit obs., `printed-page-corner-showthrough`).

  The fold line on an aged page is 2-3 px, slightly tan or dark, with a thin bright edge on the flap side. (obs., `printed-page-corner-showthrough`, `book-page-corner-folded-over`)
- **Lift.** The tip of the flap rarely lies flat. It lifts about 1-5 mm, which gives:
  - a soft shadow under the flap, offset 0.5-2 mm, at 15-35 % opacity;
  - a flap that is slightly brighter or darker than the page, depending on light direction.
- **Uncreased (rolled) corner.**
  - The curl radius is about 3-15 mm.
  - The value changes as a smooth gradient over the roll.
  - There is no line, and the shadow under the roll is about 2-6 mm wide. (obs., `white-sheet-soft-rolled-corner`)

### 1.3 Edges folded under instead of cut, and fold-then-tear (`folded-edge__*`)
- **Turn-in width.**
  - Gift wrap: about 10-25 mm.
  - Envelope or margin flaps: about 5-20 mm.
  - Neat card borders: about 3-8 mm.

  (obs., `gift-wrap-edge-folded-under`, `printed-paper-margins-folded-up`)
- **What you see from the front.**
  - The edge is a clean, straight, slightly rounded rim with a 1-3 px highlight.
  - Where the doubled paper sits on the backing there is a small step, so the drop shadow is about 1.2-1.5 times stronger than at a cut edge.
  - On hand folds, the folded edge wavers by about 0.3-1 mm per 50 mm.
- **What you see of the reverse.**
  - Single-sided print: the turned strip is white or unprinted (gift-wrap photo).
  - Glossy coated stock (calendar pages): white specks or cracks appear along the fold where the coating breaks.
  - Solid-dyed craft paper (origami or construction paper): the fold shows no white core at all. It is a rounded rim of the same colour with a 2-5 px highlight on top and a darker underside; stacked layers show as parallel rims 3-8 px apart in a macro shot (audit obs., `colored-paper-layered-fold-rims`). So the white-core line belongs to cut and torn edges of printed or surface-coloured paper, not to folds of dyed paper.
- **Fold-then-tear edge.** No good openly licensed photo was found, so these traits come from lit. (craft and conservation guides):
  - The edge is much straighter than a free tear, deviating only about 0.2-1 mm.
  - It carries a fibre fringe about 0.3-1.5 mm wide. A wet tear gives a wider, softer deckle of about 1-3 mm.
  - The tear splits the sheet at an angle, so one face shows a lighter bevel where the white core is exposed. This is very visible on printed paper.
  - Slow, short, paused pulls give a more feathered edge. Thick paper tears poorly.

### 1.4 Cracked ink along folds; worn folded maps and letters (`cracked-folds__*`, `worn-folds__*`)
- **Where cracks appear.** Cracks form only on the outside (mountain side) of a fold, where the ink, toner or coating is stretched. They are worst with:
  - heavy dark solids;
  - UV or aqueous coating;
  - folds across the grain;
  - heavy stock without scoring.

  (lit. 4over4, catdi)
- **Crack width.**
  - Fine: 0.1-0.5 mm (1-6 px).
  - On heavy coated solids the crack becomes a continuous white line about 0.3-1 mm wide with ragged edges and small flakes (0.2-1 mm).
  - Against the grain the crack is "ragged and bumpy". With the grain it is straighter.
- **Photo emulsion cracks** (`wallet-worn-photo-cracks`, `photo-prints-crease-lines`). These form a dense network of 1-2 px white cracks along the bend zones. Crack segments are about 2-10 mm long, and the cracks branch near the ends of creases. In the wallet-worn print the network is random rather than tied to straight folds: segments of 5-40 px, densest near the edges and corners, with rounded and chipped corners on the white border (audit obs.).
- **Cracked coating on a repeatedly flexed fold** (`paperback-spine-cracked-coating-macro`, audit addition). The halftone dots in this macro sit at about a 5-6 px pitch, which for normal 150 lpi printing means roughly 30-35 px per mm. From that:
  - many roughly parallel crack lines, about 0.3-1.2 mm apart (10-40 px);
  - each crack is a bright line about 0.03-0.1 mm wide (1-3 px) where the white board shows, with a darker shadowed lip of similar width on one side;
  - cracks are wavy, branch and merge, and pass straight through the printed design without moving it.

  A single hard fold on coated card gives one dominant crack line of this kind. Repeated flexing (spines, wallet photos, much-opened cards) gives a band of many parallel cracks, which suits a "worn / much-handled" slider.
- **Folded letters and maps** (`1778-letter-fold-grid`, `17c-letter-fold-lines-tears`, `1829-pocket-map-fold-panels`, `notebook-paper-eighth-folds-aged`):
  - Wear concentrates at cross-fold intersections, where mountain and valley folds conflict. There you see holes or losses of 1-5 mm, splits 5-50 mm long along the folds, and pinched micro-wrinkles 2-5 mm long.
  - Along each fold there is a band of toning or dirt about 1-3 mm wide, roughly 5-15 % darker.
  - Panels are slightly cockled and never perfectly flat. (lit. AIC BPG v40; obs.)
  - On the scanned notebook sheet (about 3.4 px per mm), each crease carries small pinched knots about 1-2.5 mm across, spaced about 6-12 mm along the fold, where the paper buckled while being folded. The toning there is blotchy and stronger toward one side of the sheet rather than only along the folds, and the printed rules stay continuous across the creases (audit obs., `notebook-paper-eighth-folds-aged`).
  - Even a carefully pre-creased grid shows small pinched dimples, about 5-10 px with one light and one dark side, at every crease intersection (`origami__precreased-grid-intersection-pinches`). Intersections are therefore always the place for extra detail or damage.

### 1.5 Crumpled and re-flattened paper; crinkled paper (`crumpled__*`)
- **Facet size depends on stock** (obs., on sheets crumpled once by hand and flattened):

  | Stock | Typical facet size across |
  |---|---|
  | Tissue | 2-6 mm |
  | 80 gsm copy paper | 8-25 mm |
  | Kraft or bag paper | 20-50 mm |

- **Statistics** (lit.):
  - Facet areas follow roughly a gamma distribution, and facets average about 4-5 sides. (Andrejevic 2021)
  - Short ridge lengths are log-normal with a power-law tail. Vertex degree falls off exponentially. (Andresen 2007)
  - Many ridges end without branching, at d-cones.
  - Repeated crumpling adds crease length roughly logarithmically, so each re-crumple makes facets smaller.
- **Shading.**
  - Facets are nearly planar, each with its own value.
  - Ridges are sharp lines with highlight and dark sides about +/-15-30 % under raking light.
  - After flattening, the remaining relief is only about 0.2-2 mm, but that is enough to read under side light.
  - Printed lines keep their position in plan view but change brightness at every ridge. (obs., `lined-notebook-reflattened`) Looking closely during the audit, the blue rules do kink sideways by about 1-3 px (about 0.1-0.3 mm) at strong ridges, so a very small displacement of 0.1-0.3 mm is realistic. Larger warping is not.

### 1.6 Origami facets, accordion folds, pop-up card folds (`origami__*`, `accordion__*`, `pop-up__*`)
- **Accordion pleats.**
  - Crafts use 5-20 mm pleats. Fans and rosettes use 3-8 mm.
  - Across the pleats the value follows a triangle wave: lit facets are 1.5-3 times brighter than shaded ones under side light, with a 1-2 px highlight on each ridge.
  - Metallic or foil paper adds a strong specular streak along each ridge. (`gold-paper-pleated-fan`)
- **Miura-ori and tessellations.** Facets are parallelograms with acute angles around 60-80 deg. There are only 2-4 distinct facet values (one per facet orientation), which gives a crisp, graphic look.
  - Hand-folded versions in printer paper show slightly uneven facets, soft creases, and folds that do not meet exactly. (`handmade-miura-ori-printer-paper`)
- **Pop-ups.**
  - V-fold creases meet at a point on the gutter. Tabs are about 6 mm and are glued.
  - Parallel-fold boxes give a horizontal face that is lit and a vertical face that is 30-60 % darker under top light, plus deep slot shadows.
  - In real cards, layers stand 5-30 mm in front of the backing. (lit. BMCC / Superplexus; obs. `ziggurat-raking-light`)
  - Kid-made pop-ups have unequal cut lengths (+/-2-4 mm), so boxes lean and the steps do not line up. (`kid-made-birthday-card`)

### 1.7 Paper curling, warping, corners lifting (`curl__*`)
- **Corner or edge lift.**
  - Lift height is about 1-10 mm, with a curl radius of about 5-30 mm.
  - The lift affects the region within about 10-40 mm of the corner.
  - Under the lifted part there is a soft shadow at 20-40 % opacity, and its penumbra grows with lift height.
  - Printed content foreshortens over the curve. (obs., `printed-page-corner-lifting`, `notebook-pages-curling`)
- **Glue cockle.** Moisture on one side swells the fibres. Lit.:
  - The sheet curls toward the dry side, and edges lift once the glue dries.
  - Thin, uncoated and low-basis-weight papers curl the most.
  - Hygroexpansion across the grain is about 2-3 times larger than along it, so cockles run parallel to the grain.

  Cockle waves measure about 10-40 mm in wavelength and 0.3-2 mm in amplitude. (obs., `cockled-wrinkled-old-book-cover`)
- **Thin strips** (newsprint, copy paper) curl into spirals with radii of about 2-10 mm. Cut edges show protruding fibres about 0.1-0.5 mm long when backlit. (`paper-strip-spiral-fibers`, `newsprint-strip-curl`)

---

## 2. Variation with skill level and material

| Aspect | Low skill (kindergarten) | Medium (casual adult) | High (crafter, bone folder) |
|---|---|---|---|
| Fold position error | 2-5 mm; fold often does not reach the edge | ~1 mm | <0.3 mm |
| Fold angle error | 3-8 deg | 1-2 deg | <0.5 deg |
| Crease sharpness | soft, rounded, not burnished; large residual angle | finger-burnished | scored and burnished: crisp, flat when open |
| Double or ghost creases | common (refolded 2-3 times, parallel lines 1-4 mm apart) | occasional | none |
| Cracking on card / glossy | frequent white crack line | some at dark solids | none (scored, folded with the grain) |
| Corners / dog-ears | accidental bent corners, smudges | rare | none |
| Glue cockle / lifted corners | strong cockle, corners lifting 3-10 mm | slight waviness, 1 corner lifting | flat (thin glue, pressed) |
| Pop-up symmetry | boxes lean, uneven cuts (+/-2-4 mm) | small misalignment | exact |

| Material | Fold look | Crack / wear | Crumple / curl |
|---|---|---|---|
| Copy paper 80 gsm | crisp, small radius, white edge | rarely cracks; toner can crack | medium facets 8-25 mm; curls moderately with glue |
| Card stock 200-300 gsm | must be scored; bead on inside; bumpy outside if not scored | outer face splits or cracks along the fold, especially across the grain | big facets, resists crumpling; curls little |
| Glossy / coated / photo paper | crisp, sharp specular rim along the fold | white cracks along the fold through dark ink; emulsion crack networks | crumples into sharp glossy facets with specular glints |
| Magazine (thin coated) | crisp, show-through on the flap | slight cracking at heavy solids | fine facets; curls strongly with water-based glue |
| Newsprint | soft, slightly fuzzy fold, yellowing over time | ink does not crack (it is absorbed), fibres fray at the fold, folds tear easily | soft facets; curls and cockles easily |
| Tissue | barely holds a crease | n/a | very fine crinkle 2-6 mm, translucent |
| Kraft / bag paper | strong; the fold lightens slightly (fibres) | fibrous splits at worn folds | large facets 20-50 mm |
| Foil / metallic | very crisp, mirror-like ridge highlight | foil cracks show the base paper | highly specular facets |

Grain: folding with the grain gives a straight, smooth fold. Folding against it gives a ragged, bumpy fold and more cracking. The app could give each paper layer a hidden grain angle and raise crack strength and fold roughness for folds that run across it.

---

## 3. WebGL / procedural implementation hints

1. **Fold primitives.** Store folds per layer as data: `{p0, p1, kind: mountain|valley, residualAngle, radius, burnish, wear, crack, seed}`. A fold is a line or polyline in layer UV space.
   - Hand-made folds: add 1D noise along the line (amplitude 0.3-1 mm, wavelength 20-60 mm) and a small angle jitter.
2. **Bake a per-layer "fold field" texture** (RGBA16F: height, dHx, dHy, mask) only when the fold parameters change, not every frame. Evaluate up to about 16 folds in one pass from a uniform array, or add them in multiple passes. The lighting shader then samples this texture.
3. **Crease profile.** Let d be the signed distance to the fold line.
   - Panel tilt: `+/- residualAngle/2 * smoothstep(-r, r, d)`. This gives piecewise-planar panels and a rounded spine of radius r.
   - Add a narrow valley line `-a * exp(-(d/s)^2)` with s about 0.15-0.3 mm, and a ridge offset of about 1.5*s toward the light.
   - Combine several folds by summing tilts. Each panel's ID is a bitmask of the signs of d; hash it for a small random per-panel tilt (+/-2 deg) so re-opened sheets look uneven.
   - Crease albedo term (separate from the lighting): `albedo *= 1 + creaseTint * exp(-(d/s)^2)`. creaseTint comes from the paper preset: about -0.10 to -0.25 for white, light or kraft stock (darker line), about 0 for dark stock (lighting only), and about +0.15 to +0.35 toward white for thin dyed or translucent paper (stress whitening).
   - Fade the line terms out as `residualAngle` grows past about 60 deg. A standing fold reads only through two-plane shading and contact shadow.
   - At crease intersections (where two |d| values are both small), add a small pinch: a 1-2.5 mm dimple with a random tilt. Raise its strength with the wear/age slider.
4. **Dog-ear and folded-under edges as mask operations.**
   - Dog-ear: mirror the corner across the fold line in the fragment shader. Where `side(p) < 0`, the layer is cut away. Where `reflect(p)` lands inside the original mask, draw the flap.
   - Flap colour is the back-paper colour, plus the front print mirrored at `showThrough * paperTranslucency`.
   - Flap shadow: sample the flap mask offset toward the light by the lift height, then blur.
   - Folded-under edge: erode the cut mask by the turn-in width, then draw a 1-3 px rim highlight. Add extra shadow (doubled thickness), and add crack specks if the paper is coated.
5. **Fold-then-tear edge.** Take the fold line, add fBm with amplitude 0.2-0.6 mm and wavelength 0.5-3 mm, and add a fringe band 0.3-1.5 mm wide. In the fringe, draw high-frequency fibre noise in the paper-core colour (lighter than the print) and alpha-fade it outward. A "wet tear" option widens the fringe and softens the noise. This builds directly on the tear-edge work in the cutting categories.
6. **Ink cracking.** Do this only on mountain folds and only on the visible face.
   - `crackMask = band(|d| < w) * cellNoise1D(s along fold, scale ~2-10 mm) * inkCoverage * coatingFactor * acrossGrainFactor`.
   - inkCoverage is 1 minus the luminance of the printed layer, so cracks show on dark ink.
   - Where the mask is set, reveal the paper base colour. Add short branch cracks with a second octave of 2D Worley noise restricted to the band.
   - Draw each crack as a 0.03-0.1 mm bright core plus a dark lip of the same width on the side away from the light. That is a 1-px-scale feature at 300 dpi, so anti-alias it with a coverage term rather than a hard threshold.
   - "Much-handled" mode: replace the single crack with a band of N parallel wavy cracks spaced 0.3-1.2 mm (from the paperback-spine macro), with random merges. Cracks never displace the print. They only reveal the base.
7. **Crumple.** Use Voronoi / Worley noise with flat facets: per-cell random plane normals (not smooth noise) plus ridge lines at cell borders (F2-F1). Use 2-3 octaves with amplitude halving and frequency doubling.
   - Map facet size to paper type (tissue 2-6 mm, copy 8-25 mm, kraft 20-50 mm).
   - A "crumple count" parameter shrinks facets about logarithmically.
   - Compute normals by finite differences in a separate pass at full resolution. Interpolated vertex normals smear creases (NYU TR2005-872).
   - Do not move printed content in plan view for re-flattened paper. Shade only, or at most move it 1-2 px.
8. **Accordion and origami.**
   - Pleats: height is an analytic triangle wave, `h = tri(x/p) * p * tan(theta)/2`, with per-pleat width jitter of 5-15 % for hand-made looks.
   - Tessellations: compute per-facet normals from a crease pattern. Origami Simulator (three.js) is a good reference for folding FOLD/SVG crease patterns into 3D.
9. **Pop-ups and 2.5D.** Use real geometry. Render each pop-up piece as textured quads hinged at fold lines:
   - V-fold: two quads at the gutter;
   - parallel fold: a three-quad box.

   Use the same camera tilt as the 2.5D project style, and use a shadow map or a screen-space blurred drop shadow per layer.
10. **Curl and lift.** Use a page-curl deformation: past a lift line, map points onto a cylinder of radius r, and render the back face on the rolled part. Shadow under the lift is blurred, with blur proportional to height.
    - Glue cockle: anisotropic low-frequency noise stretched along the grain (aspect about 3:1). Amplitude comes from a "glue wetness" parameter, which should be shared with the glue system.
11. **Lighting.**
    - Use one global key light for all layers (default top-left, elevation about 30-45 deg) so that all folds and crumples agree.
    - Diffuse: Lambert plus about 0.3 ambient.
    - Glossy and photo papers: add Blinn-Phong with exponent 20-80, so fold rims and crumple ridges glint.
    - Cheap ambient occlusion in valleys: `ao = 1 - k * max(0, blur(h) - h)`.
12. **Determinism.** Seed every noise source from a layer seed saved in the project, so folds and crumples do not change when the project is reloaded or the style is switched.

---

## 4. Image index

| File | Shows | License / author |
|---|---|---|
| single-fold__scored-crease-line-macro__commons.jpg | macro of a scored bead on grey board, printed red line kinked at the crease | CC BY-SA 3.0, TextPartner |
| single-fold__pink-card-v-fold-two-planes__commons.jpg | single-fold card standing, lit vs shaded planes | CC BY-SA 4.0, Frank C. Mueller |
| single-fold__printed-page-folded-crisp-edge__flickr.jpg | crisp fold on printed magazine page, bright edge rim | CC BY-NC-SA 2.0, jesse1dog |
| single-fold__white-paper-fold-edge-highlight__flickr.jpg | textured white paper edge on black: 2-4 px rim highlight and a brightening band (fold vs thick cut edge not certain; use for rim profile only) | CC BY-NC-SA 2.0, Charos Pix |
| single-fold__standing-fold-two-plane-shading__flickr.jpg | cut-and-fold card, 90 deg standing panel: value step with no crease line, soft cast shadow, micro-perforated card edges | CC BY-NC 2.0, Alvin Trusty |
| single-fold__reopened-crease-lines-radiating__flickr.jpg | re-opened creases on dark grey paper: 1-3 px dark lines, facets differ 5-15 % | CC BY-NC-SA 2.0, Lutz Marl |
| single-fold__trifold-note-soft-folds__flickr.jpg | letter folded in thirds, soft folds, panels not flat | CC BY-ND 2.0, Craige Moore |
| single-fold__unfolded-snowflake-radial-creases__flickr.jpg | cut paper snowflake opened: soft radial creases, crumpled centre knot, overcut notches | CC BY-NC 2.0, dollyhaul |
| dog-ear__book-page-corner-folded-over__commons.jpg | classic book-page dog-ear | CC BY 2.5, Derbeth |
| dog-ear__printed-page-corner-showthrough__flickr.jpg | dog-ear on a printed page: reverse print on the flap, faint front show-through, tan fold line | CC BY-NC-SA 2.0, Lesley~B |
| dog-ear__white-sheet-soft-rolled-corner__flickr.jpg | rolled (uncreased) corner, gradient shading | CC BY 2.0, J. Ott |
| dog-ear__white-sheet-creased-corner__flickr.jpg | creased folded corner, hard line, contact shadow | CC BY 2.0, J. Ott |
| folded-edge__gift-wrap-edge-folded-under__flickr.jpg | wrapping paper edge turned under, white reverse strip | CC BY-NC-SA 2.0, Aaron Cole |
| folded-edge__printed-paper-margins-folded-up__flickr.jpg | magazine image with margins folded up (envelope making) | CC BY-NC-SA 2.0, jessamyn west |
| folded-edge__calendar-page-envelope-flaps__flickr.jpg | glossy calendar-page envelopes, folded flaps, coating cracks | CC BY-NC-SA 2.0, Mark Stosberg |
| folded-edge__colored-paper-layered-fold-rims__flickr.jpg | macro of folded solid-colour craft paper: same-colour rounded rims, no white core, stacked layers | CC BY-SA 2.0, Tanja-Milfoil |
| cracked-folds__photo-prints-crease-lines__flickr.jpg | creased photo prints, white crease lines | CC BY 2.0, Kate Ter Haar |
| cracked-folds__wallet-worn-photo-cracks__flickr.jpg | wallet-worn photo: random 1-2 px white crack network, chipped corners | CC BY-NC 2.0, anyjazz65 |
| cracked-folds__paperback-spine-cracked-coating-macro__flickr.jpg | macro of a flexed paperback spine: parallel wavy white cracks through printed coating, halftone visible for scale | CC BY-NC-ND 2.0, Robert Burdock |
| worn-folds__notebook-paper-eighth-folds-aged__flickr.jpg | eighth-folded notebook sheet: pinched knots along creases, blotchy toning | CC BY 2.0, Matt Gruber |
| worn-folds__1778-letter-fold-grid__flickr.jpg | 1778 letter, fold grid with holes and toning | CC BY-SA 2.0, Jude Bird |
| worn-folds__17c-letter-fold-lines-tears__commons.jpg | 17th c. letter, fold lines and splits | CC0, Unoquha |
| worn-folds__1829-pocket-map-fold-panels__commons.jpg | 1829 pocket map unfolded, panels and wear | CC0, Apple Butter Girl |
| crumpled__olive-kraft-reflattened-facets__commons.jpg | olive kraft crumpled and flattened | Public domain, Photos Public Domain |
| crumpled__white-paper-reflattened-facets__commons.jpg | white paper crumple, dense facets | CC BY 2.0, Pink Sherbet Photography |
| crumpled__brown-bag-large-facets__commons.jpg | brown bag paper, large facets | CC BY 2.0, Pink Sherbet Photography |
| crumpled__lined-notebook-reflattened__commons.jpg | lined paper crumple, print shading at ridges | CC BY 2.0, Pink Sherbet Photography |
| crumpled__orange-paper-reflattened-with-fold__flickr.jpg | light crumple + cross fold, scan | CC BY-SA 2.0, Share Texture |
| crumpled__orange-tissue-fine-crinkle__flickr.jpg | tissue paper fine crinkle | CC BY 2.0, bittbox |
| crumpled__packing-paper-sharp-ridges__flickr.jpg | packing paper, sharp ridges, raking light | CC BY 2.0, Tim Reckmann |
| origami__miura-ori-tessellations__commons.jpg | Miura-ori tessellations | CC BY-SA 4.0, Origamicke |
| origami__chevron-corrugation-facets__flickr.jpg | chevron corrugation in fibrous paper | CC BY-NC 2.0, Michal Kosmulski |
| origami__handmade-miura-ori-printer-paper__flickr.jpg | amateur Miura-ori in printer paper | CC BY-NC-SA 2.0, saxarocks |
| origami__translucent-red-paper-crease-whitening__flickr.jpg | thin red paper, twist fold partly reopened: creases turn lighter (stress whitening) | CC BY 2.0, Jorge Jaramillo |
| origami__precreased-grid-intersection-pinches__flickr.jpg | pre-creased triangle grid opened flat: thin straight lines, pinched dimples at intersections | CC BY-NC 2.0, Michal Kosmulski |
| accordion__zigzag-fold-card__commons.jpg | zigzag folded card | CC BY-SA 4.0, Frank C. Mueller |
| accordion__pleated-white-paper-edge-light__flickr.jpg | white pleats, ridge/valley light | CC BY-NC-SA 2.0, arbyreed |
| accordion__strip-christmas-trees__flickr.jpg | accordion strips as Christmas trees | CC BY 2.0, Sheila Sund |
| accordion__gold-paper-pleated-fan__flickr.jpg | gold metallic pleated fan and rosette | CC BY-NC 2.0, Michal Kosmulski |
| accordion__1885-souvenir-leporello__flickr.jpg | 1885 accordion-fold souvenir booklet | CC BY-SA 2.0, Wystan |
| pop-up__white-house-xmas-card-lit__commons.jpg | Christmas pop-up card, lit layers | CC BY-SA 4.0, PLBechly |
| pop-up__homemade-butterfly-card__flickr.jpg | homemade card with cut-out butterflies on tabs | CC BY 2.0, Dominic Alves |
| pop-up__kid-made-birthday-card__flickr.jpg | child-made parallel-fold pop-up card | Public Domain Mark, Kevin Tan |
| pop-up__ziggurat-raking-light__flickr.jpg | white cut-and-fold ziggurat, raking light | CC BY 2.0, fdecomite |
| curl__cockled-wrinkled-old-book-cover__commons.jpg | cockled, wrinkled old book cover paper | CC BY 2.0, Pink Sherbet Photography |
| curl__notebook-pages-curling__flickr.jpg | legal-pad pages curling up | CC BY-ND 2.0, Sue Thompson |
| curl__printed-page-corner-lifting__flickr.jpg | printed sheet corner lifting off surface | CC BY-NC-ND 2.0, Alison Curtis |
| curl__paper-strip-spiral-fibers__flickr.jpg | curled strip with edge fibres, backlit | CC BY-SA 2.0, theilr |
| curl__newsprint-strip-curl__flickr.jpg | newsprint strip spiral | CC BY-NC-SA 2.0, jesse1dog |

Many images are CC BY-NC / NC-SA / ND. That is fine for private reference use. Do not ship them inside the app as textures. Textures in the app should be procedural or come from CC0 / CC BY sources.

---

## 5. Link-only references and videos

**Images not downloaded (copyright, watermark or artwork):**
- Zig-Zag (magazine page with a white cracked fold edge): https://www.flickr.com/photo.gne?id=50390578933. It carries a signature watermark, so it is not downloaded. It is a good example of a cracked fold on coated stock.
- Wheat-pasted poster lifting and wrinkling off a brick wall: https://www.flickr.com/photos/80044857@N00/6540965897. The photo is CC BY-NC, but the artwork belongs to a street artist, so it is a link only. It is great for large-scale lifting and peeling.
- Open-licensed candidates I did not download (folder budget), useful for more pop-up and letter-fold references:
  - Mariatoren pop-up: https://commons.wikimedia.org/wiki/File:Mariatoren_alsm_popup.jpg
  - Flying Cathedral pop-up: https://commons.wikimedia.org/wiki/File:The_Flying_Cathedral_-_inside.jpg
  - Malton pop-up: https://commons.wikimedia.org/wiki/File:Close-up_of_pop-up_from_Thomas_Malton_the_Elder%27s_book_Treatise_on_Perspective.jpg
  - Latzina map of Argentina, 1882: https://commons.wikimedia.org/wiki/File:Latzina_Map_of_Argentina_1882_foldings.jpg
  - Faltbrief mit Briefschloss, 1603: https://commons.wikimedia.org/wiki/File:Faltbrief_mit_Briefschloss_1603.jpg
  - Torn and wrinkled paper texture (CC BY): https://commons.wikimedia.org/wiki/File:Torn_Ripped_Wrinkled_Damaged_Paper_Free_High_Resolution_Texture_Creative_Commons_(8077074905).jpg
- Removed or rejected during the audit, kept here as links:
  - 1877 Vuillemin sectioned folding map of Paris (public domain), https://commons.wikimedia.org/wiki/File:1877_Vuillemin_Folding_Pocket_Map_of_Paris,_France_-_Geographicus_-_Paris-vuillemin-1877.jpg. It was removed from the folder because the panels are cut and linen-mounted, so no creases are visible. Use it only if a "sectioned map" collage asset is wanted.
  - The Latzina map of Argentina from 1882 (listed above) was checked. The Commons file has red ellipses painted over the folds, so it is not usable as a clean reference.
  - Leather book spine with gilt print cracking along the flex lines (CC BY-NC, Smithsonian Institution Archives): https://www.flickr.com/photos/69929685@N07/21246999435. It shows cracked coating on leather rather than paper, but the crack shapes (jagged, lighter substrate showing) are comparable.
  - "Two-fold Abstracts" (CC BY-NC, origami_madness): https://www.flickr.com/photos/32591142@N00/2407721211. White squares with one or two creases each, standing in 3D. Look at how a cut-out with a single crease bends and casts shadows.

**Related images in other folders** (not duplicated here):
- `../03-torn-edges/deckle__*`: deckle and water-torn edges. Until a clean openly licensed photo of a fold-then-tear edge turns up, use these as the closest match for the fringe of a "fold and tear" edge tool.
- `../04-burned-edges/burned-documents__handwritten-letter-burnt-along-folds__flickr.jpg`: a letter that burned faster along its folds. Fold lines also guide burn and tear damage.
- `../06-glue-adhesives/glue-stick__damp-translucent-glue-band-folded-paper__commons.jpg`: glue moisture showing near a fold.
- `../08-paper-types/holographic__silver-rainbow-foil-paper-folded-units__flickr.jpg`: specular folds on foil paper.
- `../11-cutout-lettering/folded__*` and `popup-3d__*`: folded and pop-up letters, useful for a "folded letter" font style.
- `../12-christmas-paper-crafts/snowflake__8fold-creases-overcuts__flickr.jpg`: a second view of the snowflake crease and overcut look.

**Research and technical sources:**
- Augraphy fold augmentation design: https://github.com/sparkfish/augraphy/issues/21. Fold = local affine warp plus brightness bands. Parameters: gradient_width about 0.01, noise, angle jitter.
- Andrejevic et al. 2021, "A model for the fragmentation kinetics of crumpled thin sheets": https://pmc.ncbi.nlm.nih.gov/articles/PMC7935925/. Covers gamma facet areas, about 4-5 sides per facet, and logarithmic crease growth.
- Andresen, Hansen, Schmittbuhl 2007, "Ridge network in crumpled paper": https://arxiv.org/abs/cond-mat/0703020. Covers ridge-length distributions and vertex degree.
- Why scored or folded print jobs crack: https://www.catdi.com/printing-knowledge/why-does-my-scored-or-folded-print-job-crack and https://www.4over4.com/help/brochures/why-is-there-cracking-on-my-scoring-job
- Paper grain and cracking: https://creativepro.com/paper-tips-going-against-the-grain/
- AIC Book and Paper Group Annual v40 (wear of folded maps at cross folds): https://cool.culturalheritage.org/coolaic/sg/bpg/annual/v40/bpga40-05.pdf
- UK National Archives, handling folded documents: https://www.nationalarchives.gov.uk/about/visit-us/researching-here/handling-documents/handling-paper-documents/handling-large-flat-and-folded-documents/
- Rao, Tawfick, Shlian, Hart 2013, fold mechanics of paper (minimum fold radius): https://dspace.mit.edu/handle/1721.1/119371
- NYU TR2005-872, rendering creased surfaces (normals at creases): https://cs.nyu.edu/media/publications/TR2005-872.pdf
- Valmet, paper curl causes: https://www.valmet.com/insights/articles/up-and-running/reliability/FRPaperCurl/
- Pop-up mechanics:
  - https://openlab.bmcc.cuny.edu/makerspace/popups/
  - https://paper.gatech.edu/index.php/kinetic-joy/physics-paper-engineering
  - https://new.superplexus.com/3d-design/possible-projects/pop-up-book/mechanisms-1/v-folds
- Origami Simulator (three.js, folds crease patterns, strain visualisation): https://github.com/eyalperry88/OrigamiSimulator
- Mitani, rendering method for flat origami (Eurographics 2008 short paper): https://doi.org/10.2312/egs.20081033
- Bone folder use (scoring, crisp folds, neat tearing): https://kk.org/cooltools/bone-folder/
- Tearing a straight line by fold, crease and tear: https://www.instructables.com/Rip-paper-in-a-striaght-line

**Videos (not downloaded; watch for the listed details):**
- "How to Fold Cardstock Without Cracking": https://www.youtube.com/watch?v=kis_O0GJMjQ. Watch how a crack line looks on unscored card compared with a scored fold.
- "How To Fold Heavy Card Stock without Cracking Toner or Tearing Paper": https://www.youtube.com/watch?v=Quv4ulCTZYo. Watch toner cracking along folds and what a clean fold looks like.
- "Use These Two Bone Folders to Score and Crease": https://www.youtube.com/watch?v=IkSeCjoAQ78. Watch the bead and rim shape of a burnished crease.
- "Hand Tearing Deckles in Printmaking Paper": https://www.youtube.com/watch?v=gzZSSxsQbo0. Watch the fold-then-tear fringe width and fibre look.
- "Getting a Deckled Edge on Watercolor Paper": https://www.youtube.com/watch?v=h3yuKQGcxUM. Watch the ruler-tear and wet-tear edges side by side.
- "How to Tear Down Paper Cleanly & Evenly": https://www.youtube.com/watch?v=XzT2TYiwdSE. Watch the straightness of a ruler tear and its bevel.
- "Pop-up Cards Tutorial - The V-Fold Stand": https://www.youtube.com/watch?v=hLnva54l_f0. Watch V-fold tab placement and the angles as the card opens.
- "Pop-Up Tutorial 5 - Parallel-folds Part 1": https://www.youtube.com/watch?v=BvF15GfYwVc. Watch parallel-fold boxes and their shadows.
- "The Latest Wrinkle in Crumple Theory": https://www.youtube.com/watch?v=4NVu2reMPfQ. Watch the physics of crease networks under repeated crumpling.
- "DIY HACK: Gluing Paper (Wrinkle-FREE!)": https://www.youtube.com/watch?v=Wq7lSq9fRLo, and "Smooth & Wrinkle-Free: How to Glue Large Pieces of Collage Paper": https://www.youtube.com/watch?v=03gySsoPUas. Watch which glue causes cockle and curl and what it looks like before it is fixed.
- "How to Uncurl Art on Paper": https://www.youtube.com/watch?v=LLfnMCeb0lc. Watch the curl shapes on dried, glued or painted paper.

---

## 6. Open questions for the user

1. Should folding be a separate "edge tool" (fold-under edge, fold-and-tear edge) next to scissors, knife and burn, or a layer effect that can be stacked on any cut (dog-ear, crease lines, crumple, curl)? My recommendation is both: two fold-based edge tools plus stackable layer "damage" effects.
2. How much 3D do you want in the 2.5D style? Should pop-up folds be rendered as real tilted planes with perspective, or kept flat with fake shading and drop shadows?
3. Should folds be placed by hand (drag a fold line, click to dog-ear a corner) or generated randomly by the "skill level" and "age / wear" sliders? Or both: auto by default, editable afterwards?
4. Should crumple and re-flatten distort the printed image (slightly warped content) or only add shading? Real re-flattened paper only shades, but warping reads as more "hand-made".
5. Should glue-induced curl and lifted corners be applied automatically from the glue settings (wet glue gives cockle and lifted corners), or controlled separately?
6. For the Christmas theme, do you want ready-made folded decorations (accordion trees, paper fans or rosettes, folded snowflakes, simple pop-up layers) as asset presets?
7. Is ink cracking along folds wanted by default on glossy and magazine paper, or only at higher "wear" settings?
8. On coloured craft paper, real creases turn lighter instead of darker. Should the crease colour follow the paper preset automatically (my recommendation), or do you want a manual "crease line: dark / light / none" switch as well?

---

## 7. Audit log (quality pass)

- Byte check: all 46 original files were valid JPEGs over 15 KB, with the long side 1023-2880 px. Every image was viewed.
- Removed (1): `worn-folds__1877-paris-sectioned-folding-map__commons.jpg`. It is a cut, linen-mounted sectioned map with no visible creases, so it is off-topic for crease rendering. It is now listed under link-only references.
- Added (4, licences checked on the Flickr photo pages):
  - `cracked-folds__paperback-spine-cracked-coating-macro__flickr.jpg`
  - `origami__translucent-red-paper-crease-whitening__flickr.jpg`
  - `origami__precreased-grid-intersection-pinches__flickr.jpg`
  - `folded-edge__colored-paper-layered-fold-rims__flickr.jpg`
- Descriptions corrected after viewing:
  - `white-paper-fold-edge-highlight`: it is not certain the edge is a fold.
  - `printed-page-corner-showthrough`: the flap shows the reverse print, not mirrored front text.
  - `standing-fold-two-plane-shading`: there is no crease line, and the card edges are micro-perforated.
  - `lined-notebook-reflattened`: the rules do shift 1-3 px.
  - `wallet-worn-photo-cracks`: the crack network is random rather than tied to folds.
- Count per subtopic now:

  | Subtopic | Images |
  |---|---|
  | single-fold | 8 |
  | dog-ear | 4 |
  | folded-edge | 4 |
  | cracked-folds | 3 |
  | worn-folds | 4 |
  | crumpled | 7 |
  | origami | 5 |
  | accordion | 5 |
  | pop-up | 4 |
  | curl | 5 |
  | **Total** | **49** |
- Still thin:
  - cracked-folds (3). There is still no clean macro of a single cracked fold on printed greeting-card stock. Most such photos are commercial printer marketing and not openly licensed. See the videos in section 5.
  - fold-then-tear edge (0 own images). No openly licensed photo was found, so use the deckle images in 03-torn-edges.
  - Openverse was rate-limited (HTTP 429) and the Unsplash JSON endpoint refused requests (HTTP 401) during the audit, so the new searches used Flickr CC search and Wikimedia Commons only.
