# Paper types and textures: reference notes

This folder has 53 images, all listed in `manifest.json` with source page, image URL, license and author. Every image is openly licensed: CC0, public domain, CC BY or CC BY-SA. Sources are Wikimedia Commons, Flickr and the Cleveland Museum of Art open-access collection. Videos and copyrighted pages are links only (see section 5).

Scale convention used below: a finished A6 card (148 x 105 mm) rendered at 1500 px wide works out to about **0.1 mm per px**. Pixel figures assume that scale.

Values marked "(est.)" were judged by eye from the reference photos. Values marked "(meas.)" were measured on the files in this folder: mean colours are averages over a paper-only patch, and lengths were scaled from a known object size (print format, ruler). Photo colours depend on the photographer's lighting and white balance, so treat measured hex values as starting points, not truth. All other values come from manufacturer specs or the sources linked in section 5.

### Audit log (quality pass)
- Every file was checked (valid JPEG/PNG magic bytes, more than 15 KB) and viewed.
- **Removed (5):**
  - `crepe-tissue__glued-collage-crinkled-wet-glue`: near-duplicate of the closer shot of the same collage, and heavily colour-graded.
  - `vellum-tracing__roll-translucent-glow`: almost entirely out of focus.
  - `metallic-foil__flatbed-scan-crumpled-sheet`: near-duplicate of the foil close-up (kitchen foil, 5.4 MB).
  - `photo-paper__hand-colored-silver-print-on-mount`: shows a card mount more than photo paper; replaced by better photo-paper refs.
  - `glitter__stacked-glitter-cardstock-rainbow-macro`: mostly bokeh, with only a thin in-focus band.
- **Added (12):** textured cardstock, ink-soaked plotter paper (cockle with ruler), modern RC photo backprint, photo-paper surface finishes, instant print, corrugated flute macro, cotton watercolour scan, torn crumpled copy paper, torn glossy-flyer collage, torn newsprint strip, and two tracing-paper overlays.
- **Corrected descriptions:**
  - Tissue transmittance was overstated; see the tissue section.
  - The "crackle" in `aged-paper__yellowed-stained-crackle` is a leatherette emboss, not age cracking.
  - Deckle wave periods were re-measured.
  - Construction-paper fade boundaries are mostly soft, not sharp.
- **Count:** 53 is above the ~45 target. That is deliberate: the user's priority papers (printer paper, photo paper, magazine, newspaper, thick paper) were thin, and the extra images are not redundant.

---

## 1. Quantitative visual characteristics per subtopic

### Construction paper
- **Weight:**
  - School construction paper is about 50 to 76 lb text weight (Prang SunWorks 58 lb, Tru-Ray 76 lb).
  - Tru-Ray Premium Heavyweight is 70 lb = 114 gsm.
  - Caliper is about 0.15 to 0.2 mm (est.), so edges are 1.5 to 2 px.
- **Pulp:**
  - Groundwood (high-lignin) pulp with short fibers and water-soluble dyes.
  - Colors are low-chroma and slightly chalky. Saturation is roughly 60 to 70% of the same hue in cardstock (est.).
  - The yellow macro sheet measures about #DACE90 (meas.), a pale, greyed yellow, not a pure #FFE000.
- **Surface:**
  - Matte. There is no visible specular lobe.
  - Low-frequency mottling at 2 to 10 mm scale, but very low contrast: luma SD is only about 2 to 4/255 over a flat patch (meas.).
  - Dark fiber flecks of 0.2 to 1 mm, about 1 to 5 per cm² (est.).
- **Edges:**
  - Cut edges sprout loose fibers 0.5 to 2 mm long. Sheets can split in thickness (delaminate) at a tear.
  - Seen from above, each sheet edge reads as a lighter, fuzzy rim 0.3 to 1 mm wide (exposed fibers catching light), about 10 to 20% brighter than the face (est., `construction-paper__stacked-sheet-edges-fibrous`).
- **Fading:**
  - Light fades the dye quickly; the blue component goes first and yellowed lignin remains.
  - Measured on `construction-paper__sun-faded-sheet-scan`: the protected corner is #759662 and the exposed centre is #A4A966 (meas.). That is about +17% luma, with the hue pushed from green to olive-yellow.
  - A clip silhouette leaves a crisp boundary. Loosely overlapping sheets leave soft gradients 1 to 5 cm wide.

### Cardstock
- **Weight and caliper:**
  - 65 to 110 lb cover, which is about 176 to 300 gsm.
  - 160 gsm is about 180 to 200 µm; 300 gsm is about 290 to 410 µm (16 pt = 0.41 mm).
  - Rendered edge band is 2 to 4 px.
- **Smooth vs textured:**
  - Smooth stock has a satin sheen (est. GGX roughness 0.55 to 0.7).
  - Embossed stock (linen, canvas, felt) carries a relief pattern with about 0.5 to 1 mm pitch.
  - Mottled "parchment-look" craft card (`cardstock__textured-coloured-craft-card`) has dyed-through colour with soft cloudy mottle at 5 to 20 mm. It is subtle: the orange sheet is #F3AC02 with luma SD of about 3.5/255 (meas.). The surface is fully matte, with crisp guillotined edges.
- **Core:**
  - Solid-core (dyed-through) stock has edges the same color as the face.
  - White-core stock shows a white line at cuts, tears and folds.
- **Layering:**
  - Each raised layer casts a soft drop shadow about 0.3 to 1 mm wide (3 to 10 px); see `cardstock__closeup-cut-edges-scallop-zigzag`.
  - In that photo the shadow is darkest right at the edge and fades out over about 2x its core width. Die-cut scallops keep a 1 to 2 px lighter top edge where the cut edge catches light.

### Kraft and brown paper bags
- **Color:**
  - The bag scan measures #C48E59 (meas., scanner light; luma SD about 29 because of crumple shading).
  - Ribbed kraft wrap photographed in daylight is a greyer #A48566 (meas.).
  - Range runs from pinkish tan to yellowish orange-tan; envelopes are lighter and yellower.
- **Specks and ribbing:**
  - Dark shives are 0.2 to 1 mm across and sparse (fewer than 1 per cm²).
  - Lighter fiber flecks are also visible.
  - Ribbed (machine-glazed) kraft has parallel ribs at about 1 mm pitch.
- **Weight:** Bags are typically 50 to 90 gsm.
- **Creases:**
  - Crumple facets are 2 to 10 cm across, with soft rounded ridges (kraft is tougher than copy paper, so there are fewer micro-creases).
  - Machine folds are sharp, straight lines.
- **Torn edge:** The bag's torn top edge shows a lighter frayed band 1 to 3 mm wide.
- **Ink:** Printed ink combines multiplicatively with the brown, so there is no white and colors look darker and muted.

### Newsprint
- **Paper:**
  - About 45 gsm (range 40 to 52) and about 70 to 80 µm thick.
  - Brightness about 55 to 62 (Hi-Brite 65 to 75), so it reads as grey-cream, never white.
  - The unprinted area of the macro measures #CFD2D4 (meas., cool-lit), with visible single fibers of 0.5 to 2 mm lying on the surface.
- **Halftone:**
  - Coarse, about 85 to 100 lpi (typical for the industry), with visible dot gain and fibers showing through solid ink. See `newsprint__macro-halftone-red-ink-fibers`.
  - A "solid" red there is really a dense dot grid averaging #854A49 (meas.). The paper shows between the dots, so solids look textured and slightly lighter than the ink.
- **Show-through:** The reverse page shows through as faint mirrored ghost text (`newsprint__torn-strip-curl-show-through`).
- **Torn edges:** Ragged white fibrous bands 1 to 2 mm wide with a 1 to 4 mm wiggle (meas./est. on the same image). Torn flaps curl.
- **Yellowing:**
  - Unbleached, high-lignin paper yellows fast in light.
  - Lignin papers darken quickly at first and level off after about 100 days (USDA FPL).
  - Exposed edges of a stack go orange-brown while the interior stays grey-cream.

### Glossy magazine paper
- **Paper:**
  - Lightweight coated (LWC) stock, about 50 to 70 gsm and 50 to 70 µm.
  - Covers are about 100 to 170 gsm.
- **Halftone:** About 133 to 175 lpi (typical), small enough to read as a continuous image.
- **Show-through:**
  - Thin coated stock shows the reverse side faintly.
  - Gloss coating lowers bulk and opacity.
  - Strong show-through stops at about 130 to 150 gsm.
- **Gloss and curl:**
  - Broad specular sheen (est. roughness 0.25 to 0.4).
  - Pages curl near the gutter. In `glossy-magazine__open-spread-sheen-curl` (re-checked in this audit) the right page lifts in a smooth arch from the gutter. A dark gutter shadow 1 to 2 cm wide runs down the spine. The sheen is mild and broad (a soft brightening on the right-hand text page), not a mirror reflection. The photo-heavy left page stays flat and dense.
- **Torn edges (key collage look):**
  - Every torn edge of printed coated paper shows a white paper core band, typically 1 to 3 mm wide and wider on one side of the tear. Cut edges show no band. See `glossy-magazine__torn-flyer-collage-white-tear-edges`.
- **Glue:**
  - Wet glue makes thin magazine paper wrinkle and bubble; too little Mod Podge also causes wrinkles. The torn-flyer collage shows these wrinkles at a 5 to 20 mm scale.
  - Coated pages do not bleed.

### Photo paper
- **Construction:**
  - Resin-coated (RC) paper is a paper core with polyethylene on both sides; the face side is pigmented white.
  - Caliper is about 0.25 to 0.30 mm (10 to 12 mil) and weight 240 to 300 gsm, so the rendered edge is 2 to 3 px with a white core.
- **Finishes:**

  | Finish | Specular | Est. GGX roughness | Normal map |
  |---|---|---|---|
  | Glossy | Mirror-like, crisp reflections | 0.05 to 0.1 | None |
  | Luster | Soft highlight; Epson Ultra Premium Luster is about 16% at 60°, described as "slightly pebbled" | 0.2 to 0.3 | 0.1 to 0.3 mm pebble |
  | Matte | No highlight | 0.8 or more | None |

  - `photo-paper__surface-finishes-comparison` shows three surfaces under one window highlight:
    - Near-smooth: a broad soft highlight with sparse pits.
    - Fine pebble: the highlight breaks into grain.
    - Coarse regular emboss of rounded cells ("silk/structured"): each cell carries its own tiny highlight.
- **Back side:**
  - White, matte, with a repeating backprint at very low contrast: only a few luma levels on a paper of about #EEEDEB (meas.).
  - Velox (1950s): an arched three-line badge "KODAK / VELOX / PAPER", tilted about 30°, repeated about every half print width.
  - Older Velox backs use oval logos.
  - Konica (modern RC): a bold sans brand word on a staggered grid, rotated about 20°, alternating with a line of small text.
  - Aged backs yellow strongly: the Konica back measures #BBB176 (meas.), with stain blotches.
  - Fuji Crystal Archive Supreme has a "golden back print".
  - The Yale Lens Media Lab holds 278 backprint examples (link in section 5).
- **Vintage snapshots** (`photo-paper__vintage-deckle-edge-snapshot-front`, about 89 mm square, meas.):
  - White border of 7 to 8 mm, warm off-white at about #F3EADF.
  - The deckle is a cusped scallop: rounded lobes meeting in sharp inward cusps, period about 4.5 to 5 mm (about 19 lobes per side), depth about 0.8 to 1 mm, with brownish soiling on the lobe tips.
  - Other prints use a gentle sine deckle: the Velox back has a period of about 5 mm and a depth of about 0.4 mm.
  - Warm-toned silver image.
  - A bent corner leaves thin curved crack lines in the emulsion.
  - Album-corner and glue remnants on the back.
- **Instant prints** (`photo-paper__instant-print-polaroid`, 600-type):
  - The print is 88 x 107 mm with a 79 x 79 mm image.
  - Borders are about 5 mm at the sides, 6 mm at the top and 21 mm at the bottom.
  - The frame is a slightly cool white, about #E1EAE5 (meas.).
  - Chemistry-spread smears run along the bottom of the image area.

### Plain printer paper and inkjet prints
- **Paper:**
  - 75 to 80 gsm, about 100 µm (1 px edge).
  - High brightness (92 to 96) with optical brighteners, which give a slightly bluish white.
- **Fibers:** About 20 to 40 µm wide and roughly 1 to 3 mm long. They read as an anisotropic felt with cloudy filler; see `printer-paper__plain-paper-fibers-microscope`.
- **Inkjet on plain paper:**
  - Ink spreads, so colors look lighter and duller and details softer.
  - Edges feather into fine irregular extensions, with dither dots and satellite droplets. See `printer-paper__inkjet-text-macro-dither`.
  - Even "black" glyph edges are made of a scatter zone 2 to 4 dots wide (est.). Thin rules print as dotted lines.
  - A duller white base narrows the color range.
- **Cockle:**
  - Heavy coverage makes the paper cockle into parallel ridges along the grain.
  - With a ruler in frame, `printer-paper__ink-soaked-cockle-mesh-pattern` shows ridges about 8 to 15 mm apart (meas.), with a finer streaky mesh texture between them. Shading contrast is only a few % in diffuse light.
- **Crumpling and tearing** (`printer-paper__torn-hole-crumpled-sheet`):
  - Copy paper crumples into a dense facet network, mostly 5 to 30 mm facets with many tiny secondary creases.
  - Torn flaps curl toward the viewer. The tear line is jagged at a 1 to 5 mm scale with short feathered fibers.
  - Valleys shade to neutral grey with no hue shift.

### Watercolor, cotton and handmade (deckled) paper
- **Weight:** 300 gsm = 140 lb, the standard; 640 gsm = 300 lb, the heavy sheet. Caliper is about 0.4 to 0.9 mm (est.).
- **Surfaces:**
  - Hot press is smooth with almost no tooth.
  - Cold press (NOT) has medium tooth.
    - Raking-light scan of 100% cotton fine grain (`watercolor-paper__cotton-fine-grain-scan`): irregular rounded bumps of 0.5 to 1.5 mm with occasional 3 to 5 mm swells and no directionality. Luma SD is about 18/255 from relief shading alone (meas.).
    - The dry-brush macro (`watercolor-paper__drybrush-tooth-macro`) shows paint skipping the valleys, leaving white flecks of 0.5 to 3 mm elongated along the brush direction.
  - Rough is pressed between textured felts and has larger cells.
  - Texture varies by brand.
- **Deckle edge:**
  - Pulp seeps under the deckle frame, leaving an irregular, feathered, thinner edge.
  - The outline wanders 1 to 5 mm, with tongues and small bays.
  - The thinned zone is 1 to 2 mm wide, lighter and more translucent.
  - The shape depends on the deckle's bevel angle.
- **Fibers:** Handmade lokta and flax papers show long visible fibers and inclusions.

### Tissue paper and crepe paper
- **Tissue:**
  - 17 to 22 gsm (22 to 27 gsm for collage) and about 30 to 40 µm.
  - **Correction:** white tissue is a white veil, not a clear filter. On `tissue-paper__translucent-sheets-overlap` (meas.):
    - The bare yellow cloth is #938149.
    - Under one sheet it is #B9B2B2.
    - Only about 10 to 15% of the cloth's chroma survives, while luma rises from 128 to 179.
    - The cloth's weave still shows faintly, so patterns and edges survive better than colour.
  - Coloured tissue transmits its own hue strongly; this is what gives coloured tissue collages their stained-glass look.
  - Overlaps add up, getting whiter (white tissue) or deeper (coloured tissue) and more opaque.
  - Crinkles are sharp, forming a facet network of 2 to 20 mm.
  - Wet glue makes it darker, more transparent and glossy. See the wet-PVA sheen on `crepe-tissue__crepe-ridges-tissue-translucency`.
  - "Bleeding" tissue releases its dye when wet.
- **Crepe:**
  - Fine crepe is about 32 to 60 gsm; Italian crepe is 180 gsm.
  - Ridges run across the strip at about 0.5 to 1 mm pitch in fine crepe. Pitch grows with weight; Papermart lists 60 gsm and 180 gsm crepe in its collection.
  - Stretch is up to about 250 to 260% for Italian 180 gsm and about 130% for fine crepe.
  - When stretched, ridges flatten and the color lightens and becomes more translucent.
  - Torn crepe ends fray into a fringe of 1 to 3 mm fibers.
  - Duo crepe has a different color on each face.

### Corrugated cardboard (flute edge) and chipboard/greyboard
- **Flutes:**

  | Flute | Flutes per foot | Height |
  |---|---|---|
  | A | 33 | 4.8 mm |
  | B | 47 | 3.2 mm |
  | C | 39 | 4.0 mm |
  | E | 90 | 1.6 mm |
  | F | 125 | 0.8 mm |

  - At 0.1 mm/px, a B-flute edge is 32 px tall with a wave period of about 65 px.
  - `corrugated__single-wall-flute-cut-edge-macro` shows a near-sinusoid with a period of about 2x the board height. The medium is darker and fuzzier than the liners.
- **Liners:** About 0.2 to 0.3 mm. The cut edge is grey-brown recycled fiber even under white or black liners.
- **Torn liner:** Exposes ribbed flute tops with fuzzy residue.
- **Chipboard/greyboard:**
  - Recycled, uniform grey-brown with dark and light flecks.
  - Book-binding board comes in 1.0 / 1.5 / 2.0 / 2.5 mm; cereal-box chipboard is about 0.4 to 0.6 mm (est.).
  - The cut edge is dense and only slightly fuzzy.
  - **Gap:** there are still no greyboard images. The Commons candidates were rejected: "Cardboard boards.jpg" is actually a medieval book board, and the "Newone - paper board" photo has a business card with personal contact details in frame. See section 6.

### Vellum and tracing paper
- **Weight and caliper:**
  - Craft vellum is 90 to 112 gsm.
  - Caliper is about 3.0 to 3.5 pt (75 to 90 µm): Cardstock Warehouse 90 gsm is 3.0 pt; JAM 67 gsm is 3.5 pt.
- **Look:**
  - "Cloudy transparency": objects touching the back are visible, objects about 1 cm behind are blurred away.
  - Frosted satin surface with a broad soft sheen.
- **Measured on `vellum-tracing__tracing-overlay-on-drawing`:**
  - Black lines in contact under one sheet keep only about 35 to 45% of their contrast and blur by about 0.2 to 0.3 mm.
  - Ink drawn on top stays crisp.
  - The covered area is about 8% darker than bare white paper.
  - The sheet edge shows as a thin light line with a hairline shadow.
- **Mottle:** Tracing has cloudy formation blotches 5 to 20 mm across (`vellum-tracing__tracing-sheet-mottle-ink-on-top`).
- **Stacking:** Each additional layer cuts transmission and shifts it warmer.
- **Practical:** Glue and adhesive behind vellum show through as darker or clearer patches, so crafters use vellum tape, brads or eyelets (eyelets are visible on `vellum-tracing__stamped-vellum-christmas-card-closeup`).

### Metallic foil, glitter cardstock, holographic paper
- **Foil and foil paper:**
  - A mirror-like metallic surface.
  - Crumples into facets 1 to 10 mm across with sharp crease lines.
  - Gold tissue foil has finer micro-sparkle and softer highlights. Its folds stay sharp and the crease lines whiten slightly where the foil cracks.
- **Glitter:**
  - Printed glitter flakes are about 0.2 to 0.5 mm; coarse glitter cardstock flakes are about 0.3 to 1 mm (est.).
  - Only about 2 to 10% of flakes glint at one view angle (est.). Glints are tinted with the flake color.
  - On `glitter__glitter-ink-printed-floral-paper` the glitter overprint is not in register with the colour print; it is offset about 1 to 2 mm in places (est.).
  - Cheap glitter cardstock sheds and cuts poorly. Die-cut glitter edges look rough and granular.
  - "No-shed" glitter paper uses a paper base or film overlay, which gives a flatter, more uniform sparkle.
- **Holographic paper:**
  - Diffraction rainbow bands sweep with view and normal angle. On a flat sheet the bands are 1 to 3 cm wide (est.).
  - On the flatbed scan the colour order repeats: green, blue/violet, magenta, yellow, then green, cyan, violet. That means more than one diffraction order is visible.
  - Embossed iridescent paper adds about 1 mm worm-like relief, each feature with its own highlight.
  - The base color shows through; the hue shift lives mostly in the specular.
  - Black ink printed on holographic paper is fully opaque and non-reflective.

### Christmas wrapping paper
- **Paper:** About 40 to 80 gsm (est.; budget rolls are on the light side). Printed on one side; the back is white or grey and shows at folds and cut edges.
- **Back:** Many budget rolls print a cutting grid on the back ("gridlines on back" on the store labels in `wrapping-paper__store-rolls-christmas-patterns`).
- **Pattern:** Motif repeats are 5 to 20 cm.
- **Palette:** Red, green and gold, with metallic inks and glitter on premium rolls.
- **Folds:** Sharp, with small crinkles and a satin sheen band across folded faces.

### Aged and yellowed paper, and parchment
- **Yellowing:**
  - Patchy at low frequency (2 to 10 cm), not uniform.
  - Strongest at exposed edges, falling off over 5 to 20 mm.
  - The yellowed cover stock measures #CDA868 (meas.).
  - The parchment margin measures #C4B7A3 (meas.): a lower-chroma grey-cream with luma SD of about 17.
- **Foxing:** Small irregular reddish-brown spots of about 0.5 to 3 mm (mold or iron), often clustered. On `aged-paper__foxing-tideline-wrinkles` they form a vertical streak.
- **Tide lines:** Water stains with a darker, wavy rim about 1 to 2 mm wide.
- **Crackle:** Fine crease networks on handled paper. Note: the network on `aged-paper__yellowed-stained-crackle` is a leatherette emboss, not age crackle.
- **Parchment:**
  - Blotchy grey-cream to warm cream, with low saturation.
  - Cockling with a wavelength of 2 to 8 cm.
  - Irregular edges and ink show-through.

---

## 2. How they vary with skill and material

### Cutting skill
- **Kindergarten** (see `construction-paper__kids-cutout-collage-flowers`):
  - Circles become lumpy polygons with 6 to 12 flat spots.
  - Small scissor "steps" of about 0.5 to 2 mm appear where the cut restarted.
  - Concentric rings (a circle glued on a bigger circle) vary in width around the ring, about 3 to 10 mm on a 9 x 12 in sheet (est.).
  - Zig-zag strips have teeth with a period of about 20 to 25 mm and uneven heights.
  - Layers are offset by several mm, with glue smears and corners lifting.
- **Adult craft:**
  - Smooth curves.
  - Die-cuts are very clean, with slightly rounded micro-edges (`cardstock__closeup-cut-edges-scallop-zigzag`).

### How each material behaves at an edge
- **Construction paper:** Fuzzy even when cut; tears are very fuzzy, with long fibers and delamination.
- **Cardstock:**
  - Clean cuts.
  - Tears show the core: white-core stock leaves a white ragged band.
  - Torn edges are thicker on one side, depending on tear direction.
- **Kraft and wrapping paper:** Tear along the grain fairly straight, but raggedly across it.
- **Copy and printer paper:** Thin tear line with short feathered fibers; torn flaps curl.
- **Newsprint:** White fibrous tear band 1 to 2 mm wide, even though the paper itself is grey.
- **Glossy magazine and photo paper:**
  - Tears show a white paper core band of 1 to 3 mm, wider on one side.
  - Folding RC photo paper cracks the emulsion into a thin white line.
- **Tissue and crepe:** Tear with long feathery fibers. Crepe tears more easily across the ridges than along them.
- **Corrugated board:** Tearing the liner exposes the flutes.
- **Chipboard:** Tears only with effort and leaves a dense layered edge.
- **Deckle:** Feathered and translucent, not cut. Machine "deckle" scissors give either a cusped scallop or a soft sine wave with a 4 to 5 mm period.

### Glue and wetness
- **Thin papers:** Tissue, magazine, newsprint and wrapping paper wrinkle and bubble under wet glue.
- **Tissue:** Becomes translucent and glossy under PVA.
- **Construction paper and newsprint:** Darken where wet, and cockle after drying.
- **Copy paper:** Cockles into grain-aligned ridges about 1 cm apart.
- **Cardstock and photo paper:** Barely affected.
- **Vellum:** Shows the adhesive through.

### Age and light
- **Construction paper:** Fades fastest; the blue component goes first.
- **Newsprint:** Yellows fastest.
- **Cardstock and printer paper:** Stable.
- **Photo prints:** Warm up and fade. Their borders and backs yellow.

### Quality and grade
- **Cheap glitter:** Sheds and leaves stray glitter around the piece. Premium no-shed glitter paper is more uniform.
- **Cheap wrap:** Thinner, with show-through and dull ink. Premium wrap is heavier, with metallic or glitter inks.
- **Watercolor paper:** Student cellulose paper has a more regular, mechanical tooth than cotton.

---

## 3. WebGL/procedural implementation hints

### 1. Per-paper material struct (uniforms)
Each paper type is one parameter set:
- base color and chroma
- fleck density, size and color
- fiber-noise strength and anisotropy (grain direction)
- tooth type (none / cellular / embossed / ribs)
- tooth scale
- GGX roughness
- metallic flag
- transmission and scatter (see the transmission model below)
- thickness in mm
- core color (white-core vs solid-core)
- tear-band width
- edge fuzz amplitude and length
- curl/cockle amplitude and wavelength

Presets are just JSON. The tables and "(meas.)" colours in section 1 give starting values.

### 2. Albedo
- Two to three octaves of value noise stretched about 3:1 along the grain, for fibers.
- Low-frequency mottle at 5 to 20 mm. Keep it subtle: luma SD of about 2 to 5/255 for construction paper and craft card. Only parchment and aged paper go above 10.
- Poisson-disk flecks (darker shives for kraft and construction paper, lighter flecks for recycled board).
- Generate once per sheet into a tileable 512 to 1024 texture. Use at least a 2-octave non-repeating blend: a visibly repeating tile, like the Commons "Kraft tileable" texture that was rejected, kills the hand-made look.

### 3. Height and normal
- **Cold-press and luster tooth:** Worley/cellular noise (F1, rounded tops) plus one low fBm octave. Calibrate against `watercolor-paper__cotton-fine-grain-scan` and `photo-paper__surface-finishes-comparison`.
- **Crepe and ribbed kraft:** Sine ribs plus noise, with ribs flattened by a "stretch" parameter.
- **Crumples:** Voronoi facets with crease lines (foil, crumpled kraft, tissue, copy paper). Copy paper needs a second, finer facet octave; kraft does not.
- **Cockle:** Anisotropic ridges aligned with the grain, wavelength about 10 mm for copy paper and 2 to 8 cm for parchment. Drive the amplitude by "glue wetness" or ink coverage.
- **Textured cardstock:** Linen weave.

### 4. Edges
- Drive the cut-out from a signed distance field (SDF).
- Alpha = smoothstep on SDF plus edge noise:
  - Cut: small, high-frequency noise.
  - Torn: larger amplitude plus long fiber hairs.
  - Deckle: 1 to 5 mm amplitude plus a translucent thinning ramp.
  - Deckle scissors: either a cusped scallop, |sin| with sharp cusps (period 4 to 5 mm, depth 0.8 to 1 mm), or a soft sine (period about 5 mm, depth about 0.4 mm).
- Show an edge band of core color where 0 < SDF < thickness_px. Offset it toward the light-facing side in 2.5D mode.
- Tear band: white core band, width per material, jittered by noise and wider on one side of the tear (pick the side from the tear direction):
  - White-core cardstock: 0.3 to 1.5 mm.
  - Coated magazine paper: 1 to 3 mm.
  - Newsprint: 1 to 2 mm.

### 5. Layer stacking and the transmission model
- Drop shadow offset and blur scale with cumulative thickness (cardstock 0.3 mm; foam pads 1 to 3 mm). Shadow core 0.3 to 1 mm, fading out over about 2x that.
- Translucent papers need two terms:
  - `T`: how much of the underlying colour passes through.
  - `S`: how much of the paper's own scattered colour is added.
- Starting values from the measurements:
  - White tissue: T ≈ 0.10 to 0.15 for colour and S high. Underlying contrast survives better than chroma, so apply T to chroma and about 0.3 to 0.5 to luminance edges.
  - Tracing/vellum in contact: T ≈ 0.35 to 0.45 with a 0.2 to 0.3 mm blur, growing quickly with gap distance.
  - Coloured tissue: T high for its own hue, so multiply by the tissue colour.
- Accumulate the terms when sheets overlap.
- Add low-frequency transmission noise (5 to 20 mm) for vellum mottle.

### 6. Specular
- Use a simple GGX with roughness per material.
- **Glitter:**
  - Hashed per-cell normals in a 0.2 to 1 mm grid.
  - A flake glints when dot(reflect, light) is above a threshold.
  - Glints are tinted with the flake color.
  - For printed glitter, offset the glitter mask 1 to 2 mm from the ink mask (misregistration).
  - Animate by moving the light or view (mouse or device tilt).
- **Holographic:**
  - Map (view · normal) or the half-vector angle through a *repeating* rainbow 1D LUT, with band frequency 1 to 3 cycles per card.
  - Multiply by an emboss pattern for iridescent embossed paper.
  - Ink printed on top masks the effect completely.
- **Foil:** Metallic with a very low roughness plus a facet normal map, reflecting a blurred environment.
- **Photo paper finishes:** Glossy uses a smooth normal; luster uses a 0.1 to 0.3 mm pebble normal; silk/structured uses a regular embossed cell pattern.

### 7. Prints on paper
- **Halftone shader:**
  - CMYK screens at 15 / 75 / 0 / 45 degrees.
  - lpi parameter: newsprint about 85, magazine about 150.
  - Dot gain parameter.
  - Multiply over the paper albedo, so prints on kraft or newsprint are never whiter than the paper.
  - On newsprint, let paper fibers show through solid ink.
- **Show-through:** Add the mirrored reverse-side print at 3 to 8% for newsprint and thin magazine paper.
- **Inkjet on plain paper:** Error-diffusion dither plus 1 to 2 px feather along fiber noise, a lighter and duller gamut, and a cockle normal driven by ink coverage.
- **Photo paper:** Continuous tone, no screen.

### 8. Aging (one "age" slider per layer)
- Yellow tint driven by low-frequency noise plus an edge term (SDF distance falloff 5 to 20 mm).
- Poisson foxing spots.
- Optional tide-line ring.
- Construction paper fade: per-channel decay with blue fastest, masked by an "exposure" texture (overlapping layers protect the paper below). Blur the mask 1 to 5 cm, except under hard-edged objects.

### 9. Back sides
Flipped pieces need a back material:
- **Photo paper:** White, with the backprint tiled. Use an invented generic logo, an arched badge or a bold word on a staggered grid, rotated 20 to 30°, with spacing about a quarter to half the print width and contrast only 2 to 5 luma levels. Optionally age it toward #BBB176.
- **Wrapping paper:** Plain white or grey, optionally with a printed cutting grid.
- **Magazine and newsprint:** Mirrored, faint show-through of the other side's print.
- **Duo crepe:** A second color.

### 10. Instant-photo frame preset
- Print 88 x 107 mm with a 79 x 79 mm window.
- Borders: 5 mm at the sides, 6 mm at the top, 21 mm at the bottom.
- The frame is a cool white of about #E1EAE5.
- Optional chemistry smear along the bottom of the image.

### 11. Performance (RTX 3080 target, WebGL2)
- Pre-bake albedo and normal per sheet into texture arrays.
- Compute SDF edges once per cut, not per frame.
- Only glitter and holographic need per-frame view-dependent work.

---

## 4. Image index

### Construction paper
| File | What it shows |
|---|---|
| construction-paper__macro-cut-edge-loose-fibers__commons.jpg | Macro of edge fibers (0.5 to 2 mm), delaminated flap, flecks |
| construction-paper__stacked-sheet-edges-fibrous__flickr.jpg | Classic palette with fuzzy, lighter sheet rims |
| construction-paper__sun-faded-sheet-scan__flickr.jpg | Light fading (green to yellow); crisp clip silhouette vs soft overlap gradients |
| construction-paper__kids-cutout-collage-flowers__flickr.jpg | Kindergarten cutting style: lumpy circles, uneven rings, zig-zag grass |

### Cardstock
| File | What it shows |
|---|---|
| cardstock__colored-stack-edges__commons.jpg | Dyed-through stock, edge colors and saturation |
| cardstock__closeup-cut-edges-scallop-zigzag__flickr.jpg | Edge thickness, die-cuts, layer shadows |
| cardstock__textured-coloured-craft-card__commons.jpg | Mottled "parchment-look" craft card, saturated palette, matte |

### Kraft and brown paper bags
| File | What it shows |
|---|---|
| kraft__brown-bag-crumpled-scan__commons.jpg | Albedo (#C48E59), shives, crumples, machine fold, torn edge |
| kraft__ribbed-kraft-wrap-and-envelope__commons.jpg | Ribbed kraft, color range |
| kraft__printed-bag-ink-on-kraft__commons.jpg | Ink on kraft (multiplied, muted). Soft focus with flash glare at the bottom: use for colour behaviour only |

### Newsprint
| File | What it shows |
|---|---|
| newsprint__stacked-old-newspapers-yellowed-edges__commons.jpg | Edge yellowing in a stack |
| newsprint__macro-halftone-red-ink-fibers__commons.jpg | Halftone dot grid in "solid" red, fibers, grey paper |
| newsprint__torn-strip-curl-show-through__commons.jpg | White fibrous tear band, curled flap, mirrored show-through. Staged, with a vignette |

### Glossy magazine paper
| File | What it shows |
|---|---|
| glossy-magazine__open-spread-sheen-curl__flickr.jpg | Page curl from the gutter, gutter shadow, mild broad sheen |
| glossy-magazine__magazine-strip-trees-christmas-card__flickr.jpg | Magazine strips in a Christmas card |
| glossy-magazine__torn-flyer-collage-white-tear-edges__commons.jpg | Torn coated paper with white core bands, glue wrinkles, cut vs torn |

### Photo paper
| File | What it shows |
|---|---|
| photo-paper__surface-finishes-comparison__commons.jpg | Smooth vs pebbled luster vs embossed silk under one highlight (500 px) |
| photo-paper__konica-backprint-modern-rc__commons.jpg | Modern RC backprint grid, yellowed back |
| photo-paper__back-kodak-velox-backprint-deckle__flickr.jpg | 1950s arched backprint badge, soft sine deckle (CC0) |
| photo-paper__back-velox-logo-album-corners__flickr.jpg | Oval Velox logos, album corners, stains (CC0) |
| photo-paper__vintage-deckle-edge-snapshot-front__flickr.jpg | White border 7 to 8 mm, cusped scallop deckle, emulsion cracks at a bent corner |
| photo-paper__instant-print-polaroid__commons.jpg | Instant-print frame proportions, chemistry smears |

### Plain printer paper and inkjet prints
| File | What it shows |
|---|---|
| printer-paper__inkjet-text-macro-dither__flickr.jpg | Inkjet dither and feathering on plain paper |
| printer-paper__plain-paper-fibers-microscope__flickr.jpg | Fiber felt under a microscope |
| printer-paper__ink-soaked-cockle-mesh-pattern__commons.jpg | Cockle ridges about 1 cm apart, with a ruler |
| printer-paper__torn-hole-crumpled-sheet__commons.jpg | Crumple facets of copy paper, torn and curled flaps |

### Watercolor, cotton and handmade paper
| File | What it shows |
|---|---|
| watercolor-paper__drybrush-tooth-macro__flickr.jpg | Cold-press tooth revealed by dry-brush |
| watercolor-paper__cotton-fine-grain-scan__commons.png | Raking-light tooth height reference (CC0) |
| handmade-paper__deckle-edge-flax-red__commons.jpg | True deckle edge, thinning, fibers |
| handmade-paper__deckle-page-edges-book__commons.jpg | Deckle vs trimmed edges |

### Tissue and crepe paper
| File | What it shows |
|---|---|
| tissue-paper__translucent-sheets-overlap__commons.jpg | White tissue as a veil: about 10 to 15% chroma transmission, layer stacking |
| crepe-tissue__crepe-ridges-tissue-translucency__commons.jpg | Crepe ridges vs tissue crinkles under wet PVA |
| crepe-tissue__crepe-streamers-crinkled-pile__flickr.jpg | Crepe ridges, stretch, translucency |
| crepe-tissue__duo-crepe-paper-roses__flickr.jpg | Stretched crepe petals, two-sided crepe |

### Corrugated cardboard and chipboard
| File | What it shows |
|---|---|
| corrugated__all-flute-sizes-stack__commons.jpg | All flute sizes, liners |
| corrugated__torn-liner-exposed-flutes__commons.jpg | Torn liner and exposed flutes |
| corrugated__single-wall-flute-cut-edge-macro__commons.jpg | Macro of a cut flute edge, liners, print on kraft |

### Vellum and tracing paper
| File | What it shows |
|---|---|
| vellum-tracing__stamped-vellum-christmas-card-closeup__flickr.jpg | Frosted vellum on a Christmas card, eyelets |
| vellum-tracing__tracing-overlay-on-drawing__commons.jpg | Contrast and blur of lines under one sheet vs ink on top |
| vellum-tracing__tracing-sheet-mottle-ink-on-top__commons.jpg | Milky mottle, colour under vs over, lifted-edge shadow |

### Metallic foil, glitter, holographic
| File | What it shows |
|---|---|
| metallic-foil__crinkled-flattened-foil__commons.jpg | Foil facets |
| metallic-foil__gold-tissue-foil-tessellation__flickr.jpg | Gold metallic craft paper |
| glitter__glitter-ink-printed-floral-paper__commons.jpg | Printed glitter ink, misregistration |
| glitter__glitter-cardstock-diecuts-on-cards__flickr.jpg | Coarse vs fine glitter cardstock |
| holographic__embossed-iridescent-origami-orange__flickr.jpg | Embossed iridescent paper |
| holographic__silver-rainbow-foil-paper-folded-units__flickr.jpg | Silver holographic next to matte paper |
| holographic__rainbow-band-sheet-scan-with-print__flickr.jpg | Repeating rainbow bands, ink printed on holographic paper |

### Christmas wrapping paper
| File | What it shows |
|---|---|
| wrapping-paper__holly-print-gift-gold-bow__commons.jpg | Wrapped gift, folds, sheen |
| wrapping-paper__assorted-printed-decorative-papers__commons.jpg | Printed vs handmade decorative papers |
| wrapping-paper__store-rolls-christmas-patterns__commons.jpg | Christmas pattern and palette library; "gridlines on back" |

### Aged and yellowed paper, and parchment
| File | What it shows |
|---|---|
| aged-paper__yellowed-stained-crackle__commons.jpg | Blotchy yellowing and stains. The network is a leatherette emboss, not crackle |
| aged-paper__foxing-tideline-wrinkles__commons.jpg | Foxing, tide line, cockle (colour-graded) |
| parchment__medieval-leaf-cockled-blotchy__cleveland.jpg | Real parchment (CC0) |

---

## 5. Link-only references and videos

### Text references (copyrighted, link only)
- **Deckle edge, animated:** https://paperslurry.com/blog/2015/12/30/the-real-deckle-edge-in-handmade-paper-animated-gif
- **Photo paper backprints:** Yale Lens Media Lab paper collection (278 backprint examples; login required): https://lml.yale.edu/paper-collection
- **White-core vs solid-core cardstock:** https://www.12x12cardstock.shop/blogs/news/what-is-the-difference-between-white-core-cardstock-and-solid-core-cardstock
- **Construction paper (CAMEO materials database):** https://cameo.mfa.org/wiki/Construction_paper
- **Inkjet on plain paper (RIT):** https://www.rit.edu/ipi/dp3/digital-printing-technologies/inkjet
- **Italian crepe weights and stretch:** https://blog.papermart.com/news-press/product-launch-the-italian-crepe-paper-collection/
- **Show-through vs paper weight:** https://www.printcraft.com.au/amp/how-do-i-reduce-show-through
- **Wrinkles when gluing thin paper:** https://modpodgerocksblog.com/how-to-glue-paper-without-wrinkles
- **Glitter paper shedding and quality:** https://www.cardstock-warehouse.com/blogs/news/in-search-of-a-better-glitter-paper
- **Watercolor paper surfaces:** https://www.dickblick.com/learning-resources/buying-guides/paint/choosing-watercolor-paper/
- **Foxing:** https://en.wikipedia.org/wiki/Foxing
- **Vellum caliper:**
  - https://www.cardstock-warehouse.com/products/vellum-translucent-natural-24-lb-90-gsm
  - https://www.quill.com/jam-paper-85-x-11-translucent-clear-vellum-paper-17-lbs-70-brightness-100-sheets-pack-1379/cbs/424617.html
- **Construction paper weights:**
  - https://www.staples.com/tru-ray-premium-heavyweight-9-x-12-construction-paper-ivory-50-sheets-pack-p103043/product_24778286
  - https://www.ontimesupplies.com/pac103059-tru-ray-construction-paper-76-lb-text-weight-12-x-18-gray-50-pack.html

### Commons candidates not kept
**Fetch tip:** upload.wikimedia.org originals return HTTP 429 to scripts. Request thumbnails through thumb.wikimedia.org at a standard width (500, 960, 1280 or 1920 px). That works reliably.

**Too small:**
- Photo-paper logos:
  - https://commons.wikimedia.org/wiki/File:Logo_AZO_photo_paper.jpg (594 px)
  - https://commons.wikimedia.org/wiki/File:Velox_postcard_photo_paper_logo.jpg (513 px)
- Corrugated flute sizes: https://commons.wikimedia.org/wiki/File:Corrugated_board_B_C_E_and_F_flute.JPG (951 x 310)
- Holographic security foil: https://commons.wikimedia.org/wiki/File:Duhov%C3%BD_hologram.jpg (240 px)

**Still rate-limited:** Glitter close-up: https://commons.wikimedia.org/wiki/File:Glitter_close_up.jpg (loose glitter rather than glitter paper)

**Fetched but rejected:**
- "Cardboard boards.jpg" is a medieval book binding, not greyboard.
- "Kraft tileable 1024x1024.png" tiles visibly.
- "Papier aquarelle en cellulose.png" and "Stack of Copy Paper.jpg" were redundant with kept images.
- "Newone" tracing-paper and paper-board photos show a camera watermark or a business card with personal contact details.
- "Tear paper to two parts.JPG" is kitchen towel, not paper.
- The torn-poster photos (Advertising column, Barcelona) are too distant to show the edges.

**Good optional extra:** "Damaged Ripped Wrinkled Cardboard Paper Texture (8077166499)" by Pink Sherbet Photography, CC BY 2.0, is a crushed corrugated liner with a crease network: https://commons.wikimedia.org/wiki/File:Damaged_Ripped_Wrinkled_Cardboard_Paper_Texture_Free_High_Resolution_Creative_Commons_(8077166499).jpg

### Videos (not downloaded)
- **Paper under the microscope:**
  - Paper Textures Under The Microscope: https://www.youtube.com/watch?v=SypnPm5N1KM
  - Different Types of Paper under microscope 4K: https://www.youtube.com/watch?v=SNWgI7mVsSM
- **Photo paper finishes:** Exploring Matte Papers: https://www.youtube.com/watch?v=YsBn_5rXCHw
- **Holographic and metallic cardstock:**
  - Holographic Cardstock: https://www.youtube.com/watch?v=IsUc4TCKCiI
  - Mirri Lava Matte Holographic: https://www.youtube.com/watch?v=hde7Gb8eHvg
  - Mirrored metallic cardstock: https://www.youtube.com/watch?v=EYxATom9FPs
- **Deckle edges:**
  - Mould & deckle: https://www.youtube.com/watch?v=sU71fWKR0wg
  - Create a Deckle Edge (Stoneburner Books): https://www.youtube.com/watch?v=moAsivyPQj0
  - DIY deckled edges for watercolor paper: https://www.youtube.com/watch?v=s7CwJn3auSU
- **Crepe paper:**
  - Crepe paper ruffling: https://www.youtube.com/watch?v=LleIhncAplU
  - Crepe types: https://www.youtube.com/shorts/mWnB3zyEGKk
- **Tissue and translucent collage:**
  - Translucent collage papers: https://www.youtube.com/watch?v=6YT7l6mlP7A
  - Translucent paper with tissue and gloss medium: https://www.youtube.com/watch?v=MEQI2jsCVhc
  - Tissue landscape with glue: https://www.youtube.com/watch?v=SvG2bI3mSUg
- **Aging paper:**
  - Tea stain paper: https://www.youtube.com/watch?v=AwdS_RzWMd4
  - Aged parchment DIY: https://www.youtube.com/watch?v=xnerPBdoyNI
  - Coffee aging: https://www.youtube.com/watch?v=fWnLp8oeY5g
- **Paper grain direction (affects tearing):** https://www.youtube.com/watch?v=CVTmPoc9JlE
- **Hot press watercolor paper:** Rachel's Studio hot press: https://www.youtube.com/watch?v=1At1F2pBXKg

---

## 6. Open questions for the user

1. **Photo paper backs:** Should the back side use realistic brand backprints (Kodak, Fuji, Velox, Konica), or generic invented logos? I recommend generic logos to avoid trademark issues.
2. **Physical size and resolution:** What card size and render resolution should be the default? All mm-to-px numbers here assume 0.1 mm/px (A6 at 1500 px).
3. **Glitter and holographic:** Should they animate with mouse or device tilt (view-dependent sparkle), or stay static?
4. **Aging and fading:** Should these be per-layer sliders, a global "vintage" style, or both?
5. **Printed paper content:** Where should the printed content on magazine, newspaper and wrapping paper come from (user photos, AI-generated, or a bundled pattern library)? This decides whether the halftone/inkjet shaders run on arbitrary user images.
6. **Tissue look:** Real white tissue is mostly a white veil (only about 10 to 15% of the colour underneath shows through). Do you want that realism, or the more see-through "stained glass" look of coloured tissue as the default?
7. **"Printed out" default:** You said the card should look printed out. Should the default material for your photos be plain inkjet copy paper (duller, dithered, can cockle), glossy photo paper, or a choice per element?
8. **Missing images:** There is still no greyboard/chipboard image, and no macro of a modern glossy print's surface. Will you photograph your own paper samples? Raking-light macro shots of your actual printer paper, photo paper and cardstock, with a ruler in frame, would be the best calibration data.
9. **Material priority:** Which paper types matter most for the first version? Suggested core set: printer paper, photo paper, construction paper, cardstock, kraft, newsprint, magazine, glitter, tissue, wrapping paper.
