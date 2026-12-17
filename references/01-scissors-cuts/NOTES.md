# 01 - Scissor cuts: reference notes

Folder: `C:\Source\ChristmasCardCreator\references\01-scissors-cuts`

There are 46 images. `manifest.json` gives the source page, image URL, licence and author of every file. File names follow `<subtopic>__<short-desc>__<source>.jpg`, and the filename prefixes map to these subtopics:

| prefix | subtopic | images |
|---|---|---|
| `cut-edge__`, `collage__` | cut printed paper and pictures: the cut edge, white core and bevel | 5 |
| `kid-cut__` | kid cutting: uneven margins, facets, jagged steps, restart notches | 8 |
| `skilled-cut__` | skilled adult cutting: smooth curves, small margin, micro-steps | 6 |
| `folded-cut__` | folded symmetric cuts (snowflakes, paper-doll chains): fold creases, layer slip | 4 |
| `magazine-cut__`, `photo-cut__` | cut magazine pictures and photos in collages (glossy and photo-paper edges) | 5 |
| `pinking__` | pinking shears, deckle trimmers and decorative craft edgers | 7 |
| `silhouette__` | Scherenschnitte, silhouette portraits and folk papercuts | 8 |
| `dull-cut__` | dull scissors: crushed, ragged or chewed edges, fibre fuzz (stand-ins only) | 3 |

**Licence note.** 13 of the 46 images are CC BY-NC, BY-NC-SA or BY-NC-ND (Flickr). They are fine as internal visual references. Do **not** ship them inside the product or use them as textures. The CC0, public-domain, CC BY and CC BY-SA images are safer if a texture is ever needed, with attribution. Those include the Met, Rijksmuseum, Auckland Museum and USFWS images and most of the Commons ones.

---

## 1. Per-subtopic quantitative visual characteristics

All sizes are real-world millimetres on a card printed at 1:1. They are estimated from the reference images, using known objects such as paper sheets, hands, letters and scissors for scale. The child-skill tolerances come from published occupational therapy (OT) checklists, cited below. Items marked **(audit)** were added or corrected after every image was viewed one by one.

### 1a. Cut printed photos and pictures: edge, white core, bevel

- **Paper thickness sets everything.** Typical thicknesses:

  | paper | thickness (mm) |
  |---|---|
  | newsprint | 0.06-0.08 |
  | coated magazine | 0.06-0.10 |
  | copy paper | 0.10 |
  | construction paper | 0.15-0.25 |
  | cardstock | 0.20-0.30 |
  | RC photo paper | 0.25-0.30 |
- **White core.** Ink and print sit only on the surface. Scissors shear the sheet and roll the top surface slightly towards the lower blade. Seen from above, that exposes a white or off-white band:
  - Its width is about 0.5-1.5x the paper thickness: under 0.1 mm on magazine paper and 0.2-0.5 mm on photo paper.
  - Dyed-through papers show no white core. Their edge still reads 5-15 % lighter because exposed fibres scatter light. Examples are construction paper, black silhouette paper and Matisse gouache sheets (`cut-edge__making-a-paper-collage`, black strips).
- **(audit) Core and rim read as one light line.** In practice the exposed core and the rim highlight merge into one light line, and that line looks wider than the paper is thick:
  - At typical photo resolution (4-8 px/mm), printed scrapbook paper (~0.15 mm thick) shows a 1-2 px light line, i.e. 0.2-0.4 mm (`cut-edge__printed-paper-hearts-white-core`).
  - It is most visible where the piece sits on a dark background. Against white it disappears.
  - In the shader, let the "light edge" band be 1.5-3x the paper thickness and drive it by background contrast, not just by core width.
- **Edge highlight.** In macro shots (`cut-edge__paper-edge-macro-jesse1dog`) the cut edge appears as one continuous bright rim line, the thickness of the paper. At normal viewing distance that is a 1-2 px rim at screen scale, strongest on edges that face the light. Printed ink stops exactly at the cut.
- **Burr or roll.** The roll-over is about 0.02-0.05 mm high. It shows only as a slightly brighter, softer edge line, with very slight micro-waviness at about 1-3 mm wavelength.
  - `skilled-cut__cutting-out-printed-heart-mid-stroke` shows the cause: behind the blade the two sides of the slit are displaced vertically while cutting.
- **(audit) Contact shadow depends on how the piece is attached.**
  - Fully glued flat pieces (magazine collages, Andersen picture book) show almost no cast shadow. You only see a 0.1-0.3 mm dark hairline where one piece overlaps another.
  - Hinged or tacked pieces show a fairly uniform grey band 1-2 mm wide around the whole outline (`cut-edge__vintage-cut-out-doll-dress-hand-trimmed`).
  - Loose pieces lying on a surface cast soft shadows 1-3 mm wide that grow where the paper curls (`cut-edge__printed-paper-hearts-white-core`).
- **Lift and curl after gluing.** Where the glue does not reach the edge, the edge stands 0.2-2 mm proud of the base sheet. This casts a contact shadow 0.5-3 mm wide.
  - Thin glossy and magazine paper ripples (cockles) from wet glue, with a wavelength of 5-20 mm.
  - Photo paper curls as a whole piece instead.
- **(audit) Fast cutting facets large curves even for adults.** The foil disc in `collage__andersen-picture-book-cut-pictures` is about 17 cm across. It was cut as a polygon of roughly 20-30 straight chords, each 10-25 mm long. Even a practised adult facets large curves when cutting quickly with big scissors, so facet length should scale with curve radius as well as with skill.

### 1b. Kid cutting

Development stages, taken from Growing Hands-On Kids (citing the PDMS-2 motor scale), the NHS paediatric OT handouts and a school progression sheet:

| age | typical result | deviation from line |
|---|---|---|
| 2-2.5 y | single snips that do not travel forward; fringe notches 5-20 mm deep, perpendicular to the edge (`kid-cut__learned-to-use-scissors`) | n/a |
| 3 y | snips that move forward; zig-zag, jagged line | > 13 mm |
| 3-3.5 y | cuts a 15 cm (6") straight line | most cuts within 13 mm (1/2") |
| 4 y | straight and curved lines; circles at least 15 cm across | curves within 6 mm (1/4"); circles start at about 13 mm and improve to 6 mm |
| 4.5-5 y | square | within 6 mm, corners often overshot or chopped |
| 5-6 y | complex figures (animals, people) | 3-6 mm, still faceted |

Observed traits:
- **Facets.** Curves are cut as straight chords 5-20 mm long.
  - The 3-5 cm giraffe spots in `kid-cut__giraffe-door-craft` have 5-8 sides.
  - Circles in `kid-cut__bunny-paper-craft` are 8-14-gons.
  - The angle at each facet joint is 10-35 degrees.
- **(audit) Freehand zigzag.** The "grass" in `kid-cut__bunny-paper-craft` has spikes 15-40 mm tall at an irregular 10-20 mm pitch. Each spike is two straight cuts; heights vary by up to 2x and valleys sit at different depths. A good preset for a "kid zigzag" tool.
- **Margin around a printed subject** (`kid-cut__red-things-homework-collage`, `kid-cut__cutting-printed-chick-outline`):
  - It is 2-13 mm wide and very uneven.
  - It varies along the contour at low frequency (wavelength 20-60 mm).
  - It closes to 0, or goes negative into the subject, at difficult concave spots.
  - Concave notches, such as between legs or under the chin, are usually skipped and bridged by one straight cut.
- **Restart steps.** Children close the blades fully at every stroke. A stroke covers 10-25 mm with child scissors and is often a partial blade length.
  - Each restart leaves a step of 0.5-2 mm or a small V-notch.
  - Sometimes it leaves an attached sliver or hangnail 1-4 mm long. Many of these are visible on the offcuts in `kid-cut__students-paper-cutting-workshop-offcuts`.
- **Corners.** A corner is either overshot, leaving a slit 2-8 mm into the shape (OT sheets say children "cut past the line" at corners), or cut off by a diagonal chord of 3-10 mm.
  - Rectangles end up as trapezoids.
  - **(audit)** In `kid-cut__preschool-cutting-img4488` each 15-20 mm "square" is 3-10 degrees off, with slightly bowed sides and gaps varying 2-8 mm.
- **Accidental cuts into the subject.** Slits 3-10 mm long, roughly one per 20-40 cm of contour at age 3-4 and rarer at 5-6.
- **Handling marks.**
  - Bent or creased pieces, with 1-3 creases per piece at age 3-4.
  - Thumb smudges.
  - Glue blobs and smears at the edges.
  - Crooked placement (rotation error of plus or minus 5-15 degrees).
  - **(audit)** The base sheet itself is often wavy and curls at the corners (`kid-cut__bunny-paper-craft`).

### 1c. Skilled adult cutting

Examples: `skilled-cut__*`, the Edouart and Andersen silhouettes, `magazine-cut__crocodile-picnic-collage` and `magazine-cut__recycled-magazine-cutout-collage-2`.

- **Stroke length.** Adults use about half the blade per stroke: 20-40 mm with 15-20 cm craft scissors and 10-20 mm with small detail scissors. They rotate the paper, not the scissors, on curves (`skilled-cut__cutting-out-printed-heart-mid-stroke`: the sheet is held in the air and steered).
- **Curves.** Curves look smooth. The facet chords are 1-3 mm, which reads as smooth at normal viewing.
  - Residual waviness is about 0.2-1 mm amplitude over 30-100 mm wavelength (`skilled-cut__matisse-nudo-blu-iii`).
  - **(audit)** Matisse's pieces also show tiny white gaps 0.5-3 mm wide where separately cut pieces meet, pin holes, and visible brush streaks in the gouache-painted paper (`skilled-cut__matisse-composition-yellow-blue-black`).
- **Micro-steps.** Restart micro-steps are 0.05-0.3 mm and appear every 20-40 mm. They are visible only in raking light or macro shots.
- **Margin.** Margin around a printed subject is 0-1.5 mm and fairly constant (plus or minus 0.3 mm).
  - Some cutters deliberately keep a thin white outline (`magazine-cut__crocodile-picnic-collage`, `magazine-cut__magazine-cutouts-collage-journal`).
  - **(audit)** A 19th-century hand-trimmed cut-out doll keeps a 0-2 mm uneven margin, with slightly rounded corners (`cut-edge__vintage-cut-out-doll-dress-hand-trimmed`).
- **Corners.** Inside corners are sharp, with a slight overcut of 0.2-1 mm. Outside corners are crisp.
- **Woven hearts.** Slit widths vary by about 0.5 mm, and the strip ends are rounded arcs (`skilled-cut__woven-paper-hearts`).
- **(audit) Lifted strips (2.5D).** `skilled-cut__cobweb-valentine-lifted-spiral` is cut with parallel zigzag cuts 3-5 mm apart and lifts into a 3D lattice. Strip widths vary 0.5-1 mm, each strip edge shows a white fibrous line, and the stacked strips cast layered shadows. A good reference for the 2.5D style when cut strips are allowed to lift.

### 1d. Cut magazine pictures and photos in collages

- **Glossy magazine paper.**
  - It is thin, so the white core is under 0.1 mm, but the coating gives a bright specular sheen.
  - Edges are clean when cut, but the paper cockles once glued: ripple wavelength 5-20 mm, height 0.2-1 mm.
  - **(audit)** On scans the cockle shows as long parallel light streaks across the whole sheet, all in one direction (the paper grain), not as a random pattern (`magazine-cut__crocodile-picnic-collage`).
  - Printed halftone or text can show through from the reverse side if the glue is wet.
- **Torn and cut edges side by side.** `magazine-cut__recycled-magazine-cutout-collage` shows both.
  - A torn coated sheet shows an irregular fibrous white band 1-4 mm wide, because the coating layer tears off.
  - A scissor-cut edge on the same paper shows an essentially invisible core. Limbs such as the wrist and elbow end in sharp straight chords.
- **(audit) Tight cuts on thin parts.** In `magazine-cut__recycled-magazine-cutout-collage-2`, legs 2-3 mm wide are cut as single long straight strokes. Feather tips get small jaggies with 2-4 mm facets, because fine detail is simplified rather than followed.
- **Photo paper** (`photo-cut__die-cuts-surplus-photographs`, both pinked photos):
  - It is about 0.25 mm thick. The die-cut flowers show an off-white core band 0.5-1 mm wide: the edge seen at an angle, plus crushing.
  - **(audit)** That image is die-cut (punched), not cut with scissors, so its outlines are perfectly smooth. Use it for core colour, curl and gloss only, not for the cut path.
  - Photo paper curls: the whole piece bows 1-5 mm, and small pieces cup. It has strong specular reflection, and the corners stay sharp.
- **Collage layering.** Pieces overlap 2-15 mm. Older pieces are yellowed, and glue stains darken the paper in a 1-5 mm halo.
  - **(audit)** `collage__andersen-picture-book-cut-pictures` shows a lighter "ghost" disc with a darker yellowed rim 5-15 mm wide where paste spread and aged.

### 1e. Pinking shears, deckle trimmers and decorative edgers

- **Pinking shears (fabric tool, also used on paper).**
  - Common pitches are 3, 4, 5 and 7 mm.
  - On a typical 23 cm (9") shear the teeth are about 3 mm deep, with about 5 mm between tips. A small 3 mm shear has teeth about 2 mm deep.
  - The tooth depth to pitch ratio is 0.4-0.7.
  - **(audit)** The blade teeth are trapezoidal with small flat tips (`pinking__just-a-little-snip`). The paper profile is a zigzag with slightly flattened tips and valleys, not a perfect sawtooth. Use a triangle with a clipped top of about 10-15 % of the pitch.
  - Profile is triangular. A "pinking scallop" variant has arc teeth.
- **Paper edgers** (Fiskars-type craft scissors with sculpted plastic-handled blades):
  - Pattern repeat 4-15 mm, amplitude 1.5-5 mm, cutting blade length about 40-60 mm.
  - Named patterns: Pinking, Mini-Pinking, Scallop, Mini Scallop, Pinking Scallop, Wave/Ripple, Deckle (irregular, imitates torn deckle paper), Victorian (lacy), Stamp, Arabian, Lightning, Heartbeat, Colonial and Seagull.
- **(audit) Deckle-edge photo trimmers.** The zigzag borders on 1920s-50s snapshots (`pinking__deckle-edge-vintage-photo-woman-horse`, probably also `pinking__pinked-vintage-portrait-photo`) were usually made with a machine deckle trimmer, not hand shears.
  - The pattern is perfectly regular along each side (pitch about 5 mm, depth 2-3 mm), with **no** per-stroke phase steps.
  - The corners are irregular where the patterns of two sides meet: half teeth and mismatched phase.
  - This makes a good extra "vintage photo border" tool, distinct from hand pinking.
- **Per-stroke phase reset (hand shears and edgers).** This is the key look. Each squeeze cuts one blade length, so the pattern repeats exactly within a stroke. At the restart the user has to realign the teeth.
  - Skilled users land within 0.2-0.5 mm.
  - Average or careless users produce a visible step of 0.5-2 mm, a doubled or truncated tooth, or a small angle change of 2-10 degrees.
  - In `pinking__pinked` the restart seams are very clear.
- **Curves.** On large curved shapes the zigzag follows the curve. It shows small bumps at restarts and reads as a fine serrated outline at room distance (`pinking__students-pasting-pinked-leaves`).
- **Corners.** Corners break the pattern: a tooth is truncated or a diagonal tooth group appears.
- **Edge darkening.** Edges in scans look slightly darker or sharper from the crushed fibres at the tooth valleys (`pinking__pinked`).

### 1f. Scherenschnitte, silhouette portraits and folk papercuts

Sources include the Met (CC0), H.C. Andersen works on Commons, the Auckland Museum and profilesofthepast.org.uk.

- **Two classic methods.**
  - *Cut* (standard): the black paper figure is cut out and pasted on a light card.
  - *Hollow-cut*: the figure-shaped hole is cut from white paper and laid over black cloth or paper (`silhouette__hollow-cut-profile-harriet-case`).
  - Before about 1826 the paper was blackened with lamp black; pre-dyed black paper came later. Scissors were widely available from about 1761.
- **Tools.** Small sharp scissors: iris, surgical, cuticle or embroidery scissors.
  - The cutter does large areas first, then fine details, in many short strokes of 5-15 mm.
  - Professional cutters keep their scissors sharp by cutting fine sandpaper.
  - Polish Kurpie wycinanki were traditionally cut with large sheep-shearing scissors, which is why their motifs are bold and repetitive (`silhouette__kurpie-lowicz-folk-papercuts`).
- **Scale and detail.**
  - Busts are 5-10 cm tall; full-length figures are 15-25 cm (Edouart).
  - Finest details are 0.3-0.5 mm: eyelashes, lace, single-snip hair wisps.
  - Fur and hair are rows of fringe snips 1-3 mm long at 0.5-1 mm spacing (`silhouette__edouart-children-dog-bird`).
  - **(audit)** The mid-19th-century German work in `silhouette__examples-of-silhouette-cutting-thin-paper__auckland-commons` goes finer still: grass blades and fur strands of 0.2-0.5 mm and dense mane fringes. The very thin paper cockles on the mount in waves of about 10-30 mm.
  - **(audit)** Folk rooster tails use fringe snips at 1-2 mm pitch, and Lowicz pieces stack 2-5 glued colour layers.
- **Curves** are extremely smooth on professional work, with sub-0.1 mm residual waviness.
- **Freehand work (Andersen).** Visibly faceted, with widths varying 20-50 %, thin bridges of 0.5-1 mm and some ragged spots.
- **Edge cues on black paper.**
  - Tiny white flecks and 0.05-0.1 mm light lines where the edge lifts or the core is exposed.
  - A slight shadow where the edge is not glued.
  - Occasional chalk or gilt highlights painted on (Edouart).
  - **(audit)** Brown or black dyed paper reads lighter and fibrous right at the edge. Separately cut curls 1-2 mm wide spring up off the sheet and cast tiny shadows (`silhouette__cutting-girl`).

### 1g. Dull, loose or cheap scissors

- **Mechanism.** The blades no longer shear cleanly; they crush, drag, fold or tear the sheet.
  - A loose pivot lets the paper slip between the blades, so it folds into a wedge and tears instead of being cut.
  - Thin papers (tissue, newsprint, magazine) are worst; cardstock is the most tolerant.
- **Visual result.**
  - Fibre fuzz of 0.1-0.5 mm on copy paper and up to 1 mm on newsprint (`dull-cut__newspaper-torn-10x-micrograph`, `dull-cut__frayed-edge`).
  - Short torn segments of 1-5 mm, where the edge shows a white fibrous band instead of a clean line.
  - A chewed notch at the end of every stroke, where the paper bunches at the tips.
  - A folded-over lip of 0.5-2 mm along parts of the edge.
  - The cut line wanders 0.5-2 mm.
- **Fibre detail** (`dull-cut__torn-edge-of-paper-micrograph`): individual cellulose fibres are 10-40 um wide and 1-3 mm long. Loose ends point outwards, mostly at 30-90 degrees to the edge.
  - **(audit)** In the newsprint micrograph the fuzz is sparse: roughly 3-8 protruding hairs per mm of edge, each 0.1-0.5 mm long, much thinner than the printed letter strokes. Model it as sparse hairs, not as a solid band.
  - **(audit)** In `dull-cut__frayed-edge` the white fibrous interior is clearly visible under the pink ink layer, so a crushed edge exposes the core much more than a sheared one.
- **Contrast with a sharp edge.** In forensic paper examination, cut edges have uniform, smooth fibre ends. Torn edges have elongated, disturbed, non-uniform fibre ends.
- **Limitation.** All three images are torn or frayed stand-ins. No openly licensed photo of a real dull-scissor cut was found; see the gaps list in section 4.

### 1h. Folded symmetric cuts (new subtopic, audit)

Examples: snowflakes, paper-doll chains, Andersen's folded sheets, julehjerter and wycinanki stars. This look is very Christmas-relevant.

- **Fold count.**
  - Snowflakes are folded 6 or 8 ways (sometimes 4 or 12).
  - Paper-doll chains are concertina-folded, with 3 folds giving 6 figures.
  - Kurpie stars are folded 8-16 times.
- **Creases stay visible.** Radial or parallel creases show as light/dark line pairs 0.5-1 mm wide, because the facets on each side of the crease tilt towards and away from the light.
  - Creased paper never lies fully flat; facets tilt by about 2-10 degrees (`folded-cut__amateur-snowflakes-fold-creases`, `folded-cut__handmade-snowflakes-white-silver-gold`).
  - On foil papers (gold and silver) the creases crinkle and sparkle.
- **Layer slip.** Every layer is cut at once, but the stack shifts and the blade bends the stack:
  - At kindergarten level, inner layers come out 1-3 mm off and visibly rounder (`folded-cut__kindergarten-paper-doll-chains`).
  - At adult level the shift is 0.2-1 mm, so repeats are near-identical but not perfect.
- **Shapes.** Cuts are mostly straight snips: triangles, diamonds, notches and arcs. Bridges are 1-3 mm (adult crafter) or 3-8 mm (child).
  - Beginners cut bold blocky shapes (hearts, squares and notches of 5-20 mm), and some lobes come out lopsided.
- **Thickness.** The folded stack is 6-12 layers thick at the cut, so cut lines on thick stacks are slightly bevelled and less precise (`folded-cut__snowflake-cutting-progress-tip`).

---

## 2. Variation with skill level and material

The table maps one continuous skill slider (0 = toddler, 1 = professional silhouette artist) to parameters. These are suggested defaults based on sections 1b, 1c, 1f and 1h.

| parameter | 0.0 toddler (2-3 y) | 0.25 preschool (4 y) | 0.5 school kid (6-8 y) | 0.75 adult crafter | 1.0 expert |
|---|---|---|---|---|---|
| mean margin outside subject | 8-13 mm | 5-8 mm | 2-4 mm | 0.5-1.5 mm | 0-0.5 mm |
| margin noise amplitude / wavelength | 5 mm / 20 mm | 3 mm / 30 mm | 1.5 mm / 40 mm | 0.3 mm / 60 mm | 0.1 mm / 80 mm |
| facet (chord) length on curves | 15-25 mm | 8-15 mm | 5-8 mm | 2-3 mm | 1 mm or less (smooth) |
| stroke length (restart spacing) | 5-15 mm | 10-20 mm | 15-25 mm | 20-40 mm | 10-30 mm (small scissors) |
| restart step offset | 1-3 mm | 0.5-2 mm | 0.3-1 mm | 0.05-0.3 mm | under 0.05 mm |
| hangnail probability per restart | 0.3 | 0.2 | 0.1 | 0.02 | 0 |
| corner behaviour | chop or skip | overshoot slit 3-8 mm | overshoot 1-3 mm | overcut 0.2-1 mm | crisp |
| concave detail skipped below | 20 mm | 10 mm | 5 mm | 2 mm | 0.3 mm |
| accidental slits per metre of contour | 3-5 | 2-3 | 0.5-1 | 0 | 0 |
| creases per piece | 1-3 | 1-2 | 0-1 | 0 | 0 |
| glue placement rotation error | +/- 15 deg | +/- 10 deg | +/- 5 deg | +/- 2 deg | 0-1 deg |
| (audit) folded-cut layer slip | 2-4 mm | 1-3 mm | 0.5-2 mm | 0.2-1 mm | under 0.2 mm |
| (audit) minimum bridge / strip width | 8 mm | 5 mm | 3 mm | 1-2 mm | 0.2-0.5 mm |
| (audit) fringe snip pitch (hair, fur, grass) | 10-20 mm, uneven | 6-12 mm | 3-6 mm | 1.5-3 mm | 0.5-1 mm |

**(audit) Facet length also depends on curve size.** Scale it with radius: `facet = clamp(k_skill * radius, minFacet, maxFacet)`, with k_skill from about 0.5 (toddler) down to 0.02 (expert). A fast adult cutting a 17 cm disc still produces 10-25 mm chords (Andersen picture book).

Material modifiers (multiply or add):

| material | thickness | white core width | glossy specular | lift / curl | dull-fuzz factor | notes |
|---|---|---|---|---|---|---|
| newspaper | 0.07 mm | 0.05 mm, grey-ish | none | cockles strongly | x2.0 | show-through from the reverse side, yellowing |
| magazine (coated) | 0.08 mm | 0.05-0.1 mm | high | cockles in parallel streaks along the grain | x1.5 | tears give wide white bands |
| copy / printer paper | 0.10 mm | 0.1 mm | none | low | x1.0 | |
| construction paper | 0.2 mm | none (dyed through), lighter fibrous edge | none | low | x1.2 | visible fibres, matte |
| cardstock | 0.25 mm | 0.15-0.25 mm (if printed) | low | very low | x0.5 | thick rim highlight |
| photo paper (RC glossy) | 0.25-0.3 mm | 0.2-0.5 mm cut, up to 1 mm seen at an angle; bright off-white | very high | whole-piece curl 1-5 mm, small pieces cup | x0.3 | sharp corners, stiff |
| black silhouette paper | 0.1 mm | tiny flecks only | low (matte) | low | x0.8 | very thin antique papers cockle in 10-30 mm waves |
| (audit) metallic foil paper | 0.05-0.1 mm | white or grey paper backing visible at the edge | mirror-like, crinkles | creases stay sharp | x1.0 | cracks and flakes where creased (Andersen foil disc, gold/silver snowflakes) |

Scissor-type modifiers:
- **Sharp** scissors: clean edge, no fuzz.
- **Dull** scissors: fuzz of 0.1-0.5 mm, torn segments, chewed restarts and wander. Multiply by the material fuzz factor.
- **Pinking or edgers**: add a periodic profile plus a per-stroke phase reset. The phase error scales with (1 - skill).
- **(audit) Deckle photo trimmer**: a periodic profile with **no** stroke resets, plus corner pattern collisions.
- **Child safety scissors** (rounded tips, short 3-4 cm blades): shorter strokes and a bigger restart step. They also cannot get into concave details, so those get skipped.

---

## 3. WebGL / procedural implementation hints

1. **Generate the cut path on the CPU (JS/WASM), not in the shader.**
   - Start from the subject contour (the AI selection mask, then marching squares or potrace).
   - Offset it outward by the margin (Clipper2 polygon offset), with a 1D noise along the arclength for the varying margin.
   - Simulate scissor strokes. Walk along the offset curve in steps of `strokeLen` (jittered). Within each stroke, replace the curve by a chord or polyline of `facetLen`.
   - At each restart, add a lateral offset `restartStep`, a small kink angle and, with probability `pHangnail`, a sliver triangle.
   - Corners (curvature spikes) get the behaviour from the skill table: chop, overshoot slit or crisp.
   - Concave features narrower than the skip threshold are bridged by a convex-hull-like chord.
   - Accidental slits are inserted as zero-width thin wedges 3-10 mm deep.
2. **Rasterise the final polygon to a signed distance field (SDF) texture.**
   - Use a jump flood algorithm on the GPU, or build it on the CPU from the polygon.
   - Resolution: about 8 px/mm for print-quality export (300 dpi is about 12 px/mm). For interactive editing 3-4 px/mm is enough.
   - Also store the **arclength `s`** and **stroke index** of the nearest contour point in two more channels. Jump flood can carry a seed id that maps to (s, strokeId).
3. **Fragment shader edge stack** (d = signed distance in mm, negative inside):
   - Coverage: `alpha = smoothstep(+aa, -aa, d)`.
   - White core: `core = 1 - smoothstep(0.0, coreW, -d)`; mix the printed colour towards the paper-core colour (off-white plus fibre noise).
     - `coreW` follows the material table and is modulated along `s` with low-frequency noise of plus or minus 30 %.
     - Make it wider on the side facing the "lower blade". A random side per stroke is fine.
     - **(audit)** Add the rim highlight on top. Together they should read as a 1.5-3x-thickness light line where the piece sits on a dark background.
   - Bevel / rim light: take the normal from `normalize(vec3(-grad(d), k))` inside `-thickness < d < 0`, and light it with the scene light. This gives the thin bright rim seen in the macro references.
   - Shadow: sample the SDF at `uv - lightDir * lift(s)`, then blur with a radius proportional to the lift (0.5-3 mm). `lift(s)` comes from a 1D noise along `s`, which gives unglued edges and curl.
     - **(audit)** Drive the shadow mode from the glue state: fully glued gives a 0.1-0.3 mm dark hairline only; hinged gives a uniform 1-2 mm band; loose gives a 1-3 mm soft shadow growing with curl.
   - Dull or torn fuzz: for `0 < d < fuzzW`, add hair-like fibres.
     - Either use anisotropic noise oriented along the gradient (stretched along the normal), thresholded, or draw instanced thin quads seeded along the contour.
     - Keep it sparse (about 3-8 hairs per mm).
     - Colour the fibres as paper core: white or grey, not the printed colour.
     - Add the folded-over lip as a darker band of 0.5-2 mm on a few segments.
4. **Decorative edgers in the shader.** Displace `d` by a profile in arclength: `d' = d - depth * P(fract((s - phase[strokeId]) / pitch))`.
   - Triangle profile with clipped tips (audit): `P(x) = min(1 - abs(2x - 1), 0.88) / 0.88`.
   - Scallop: a circle arc, `P(x) = sqrt(1 - (2x - 1)^2)`.
   - Wave: `0.5 + 0.5 * sin(2 pi x)`.
   - Deckle: 1D value noise with 2-3 octaves.
   - `phase[strokeId]` is a per-stroke random offset scaled by (1 - skill). Every stroke boundary (every `bladeLen` of 40-60 mm) shows a step.
   - **(audit)** For the deckle photo trimmer, set the per-stroke phase to 0 but restart the phase at every corner, which produces the irregular corner teeth.
   - Use a 1D lookup texture so the Fiskars-style named patterns (Victorian, Stamp and others) can be authored as data.
5. **Determinism.** Seed every random choice from (layerId, cutVersion). Save the seed and parameters in the project file, not the baked SDF. The same project must then re-render identically, and "re-cut" becomes a button that changes the seed.
6. **Animate the cut.** Because the path is a list of strokes, an optional animation can reveal the cut stroke by stroke. This is handy for a "kindergarten" project style.
7. **Glue interaction (for the glue category).** Lift and curl and the cockle ripple should be driven by a glue-coverage mask. Edges outside the glue mask lift; wet glue makes thin papers ripple. Magazine cockle should run in parallel streaks along one grain direction per piece.
8. **Style presets.**
   - 2.5D: expert skill, cardstock, stronger lift and shadow. Optional "lifted strip" layers like the cobweb valentine.
   - South Park-like: construction paper, school-kid skill, dyed-through colours with no white core, flat lighting.
   - Kindergarten: toddler or preschool skill, child scissors, creases, glue blobs and placement error.
9. **Silhouette mode.** Black dyed paper, expert skill and a small-scissor stroke length of 5-15 mm.
   - Add a "fringe snip" brush that inserts rows of snips at the pitch from the skill table, for hair, fur and grass.
10. **(audit) Folded-cut tool** (snowflakes, paper-doll chains, wycinanki).
    - The user draws cuts on one wedge or panel; the path is mirrored or rotated N times.
    - Each copy gets a per-layer offset `slip_i ~ N(0, layerSlip(skill) * i / N)` and a slight extra rounding (an SDF erode then dilate of about 0.3-1 mm) for the inner layers.
    - Render crease lines as paired light/dark normal-map ridges 0.5-1 mm wide along the fold axes, and tilt each facet's normal 2-10 degrees so the folded piece never looks perfectly flat.

---

## 4. Image index

**Cut printed paper and pictures: edge, white core**
- `collage__andersen-picture-book-cut-pictures__commons.jpg`: an 1868-69 pasted picture book. The 17 cm foil disc is a polygon of 20-30 straight scissor chords; it has a glue-halo ghost disc and cracked foil.
- `cut-edge__making-a-paper-collage__commons.jpg`: scissor-cut strips of print and newsprint, non-parallel strip edges, a faint light rim on the black paper, and Fiskars scissors for scale.
- `cut-edge__paper-edge-macro-jesse1dog__flickr.jpg`: thin printed strips in macro; the rim highlight is about the paper thickness.
- `cut-edge__printed-paper-hearts-white-core__flickr.jpg`: printed scrapbook-paper hearts with a 1-2 px white core line on dark wood, a centre fold crease and soft shadows.
- `cut-edge__vintage-cut-out-doll-dress-hand-trimmed__rijksmuseum-commons.jpg`: a 19th-century hand-trimmed cut-out doll with a 0-2 mm margin, tape hinges and a 1-2 mm contact shadow band.

**Kid cutting**
- `kid-cut__bunny-paper-craft__commons.jpg`: freehand zigzag grass (15-40 mm spikes) and faceted circles.
- `kid-cut__cutting-printed-chick-outline__flickr.jpg`: a wide, uneven white margin around a printed outline.
- `kid-cut__giraffe-door-craft__commons.jpg`: spots made as 5-8-gon polygons. The best facet reference.
- `kid-cut__learned-to-use-scissors__flickr.jpg`: first snips and fringe notches on a notebook page.
- `kid-cut__preschool-cutting-img4488__flickr.jpg`: crooked 15-20 mm squares, 3-10 degrees off, and a wavy card edge.
- `kid-cut__preschool-cutting-img4515__flickr.jpg`: a kindergarten Christmas card with cut gift boxes. The target look for that style.
- `kid-cut__red-things-homework-collage__flickr.jpg`: kid-cut magazine pictures with uneven margins. Excellent.
- `kid-cut__students-paper-cutting-workshop-offcuts__commons.jpg`: a beginners' workshop. The offcuts show hangnail slivers, wavy lines and entry slits.

**Skilled adult cutting**
- `skilled-cut__cobweb-valentine-lifted-spiral__met-commons.jpg`: zigzag-cut strips lifted into a 3D lattice, with layered shadows. A 2.5D reference.
- `skilled-cut__cutting-out-printed-heart-mid-stroke__commons.jpg`: an adult mid-cut along a printed outline. Shows the blade opening, the paper steering and the displaced slit.
- `skilled-cut__matisse-composition-yellow-blue-black__commons.jpg`: cut gouache paper, layered and pinned, with brush streaks.
- `skilled-cut__matisse-nudo-blu-iii__commons.jpg`: expert freehand curves, joins and gaps.
- `skilled-cut__paper-cutout-diorama-girl-on-pig__flickr.jpg`: a 2.5D layered paper diorama with paper snow.
- `skilled-cut__woven-paper-hearts__flickr.jpg`: woven Christmas hearts (julehjerter): smooth curves, a slight core line and embossed silver paper.

**Folded symmetric cuts**
- `folded-cut__amateur-snowflakes-fold-creases__commons.jpg`: beginner snowflakes with strong creases and blocky, lopsided cuts.
- `folded-cut__handmade-snowflakes-white-silver-gold__commons.jpg`: about 30 adult-crafter snowflakes on black, in white, silver and gold foil, with crease lines and 1-3 mm bridges.
- `folded-cut__kindergarten-paper-doll-chains__commons.jpg`: concertina paper-doll chains. Layer slip makes the inner figures rounder and shifted.
- `folded-cut__snowflake-cutting-progress-tip__flickr.jpg`: a folded printed-paper wedge mid-cut, with angular snips and the stack thickness visible.

**Magazine and photo collages**
- `magazine-cut__crocodile-picnic-collage__flickr.jpg`: a glossy cut-out with a thin light outline and parallel cockle streaks.
- `magazine-cut__magazine-cutouts-collage-journal__flickr.jpg`: a model with a white halo, word strips and torn paper.
- `magazine-cut__recycled-magazine-cutout-collage__flickr.jpg`: torn and cut edges on the same stock.
- `magazine-cut__recycled-magazine-cutout-collage-2__flickr.jpg`: tightly cut flamingos and roses, legs as single straight strokes.
- `photo-cut__die-cuts-surplus-photographs__flickr.jpg`: photo-paper petals with an off-white core band, cupping and gloss. They are die-cut, so use them for core, curl and gloss only.

**Pinking and decorative edges**
- `pinking__deckle-edge-vintage-photo-woman-horse__flickr.jpg`: a deckle-trimmer photo border, regular along the sides with irregular corners.
- `pinking__just-a-little-snip__flickr.jpg`: a macro of the pinking blade teeth (trapezoidal, with flat tips).
- `pinking__pinked-bookmarks__flickr.jpg`: a pinked edge next to scallop edges on card.
- `pinking__pinked-vintage-portrait-photo__flickr.jpg`: a vintage photo with a zigzag edge and odd corner teeth.
- `pinking__pinked__flickr.jpg`: scanned pinked scraps with visible restart phase jumps. Excellent.
- `pinking__students-pasting-pinked-leaves__commons.jpg`: large leaves with zigzag edges following curves, and tape.
- `pinking__zackenschere-blades__commons.jpg`: the tooth profile of a whole pinking shear, for scale.

**Silhouettes, Scherenschnitte and folk papercuts**
- `silhouette__andersen-fully-cut-fairy-tale__met-commons.jpg`: an Andersen papercut folded into eight, with fold lines and facets.
- `silhouette__andersen-tightrope-dancers__commons.jpg`: an Andersen freehand cut with irregular widths.
- `silhouette__cutting-girl__commons.jpg`: scissors mid-cut in brown paper, with curls springing up off the sheet.
- `silhouette__edouart-children-dog-bird__met.jpg`: Edouart at high resolution: fur fringe snips and fine fingers.
- `silhouette__edouart-full-length-massett__met.jpg`: Edouart, 1841: white edge flecks and chalk highlights.
- `silhouette__examples-of-silhouette-cutting-thin-paper__auckland-commons.jpg`: mid-19th-century ultra-fine cuts (0.2-0.5 mm), cockled thin paper, and a silhouette cutter's self-portrait.
- `silhouette__hollow-cut-profile-harriet-case__met.jpg`: hollow-cut over black fabric.
- `silhouette__kurpie-lowicz-folk-papercuts__commons.jpg`: Polish wycinanki: folded stars, fringe-snipped rooster tails and layered colour inlays.

**Dull scissors, crushed and torn fibres (stand-ins)**
- `dull-cut__frayed-edge__flickr.jpg`: a macro of a printed paper edge with loose fibres and a white core.
- `dull-cut__newspaper-torn-10x-micrograph__commons.jpg`: a newsprint edge at 10x with sparse hair-like fibres (the original is only 640x480).
- `dull-cut__torn-edge-of-paper-micrograph__commons.jpg`: a micrograph of a torn edge showing the fibre network (the original is only 640x480).

Gaps:
- No openly licensed photo was found of a true **dull-scissor chewed cut**, alone or beside a sharp cut. The torn and frayed micrographs are the nearest stand-ins. Openverse (rate-limited) and Unsplash (refused) could not be searched during the audit.
- No openly licensed close-up was found of **craft edger patterns other than pinking and scallop** (Victorian, deckle, wave) on paper.
- There is no good **raking-light macro of a sharp scissor cut** on printed cardstock, which would be the ideal white-core reference.
- Making a few test cuts at home with sharp, dull and edger scissors and scanning them at 1200 dpi would give the best possible reference. See the open questions.

---

## 5. Link-only references and videos

These are copyrighted or not openly licensed, so they were not downloaded.

**Images and pages**
- Sgt. Pepper's Lonely Hearts Club Band cover (Peter Blake and Jann Haworth, 1967). The classic life-size cut-out photo collage: https://en.wikipedia.org/wiki/Sgt._Pepper%27s_Lonely_Hearts_Club_Band
- South Park. The original pilot was animated with real construction-paper cut-outs, which is the reference for the "South Park-like" style (copyrighted, TV): https://en.wikipedia.org/wiki/South_Park
- Hannah Hoech, "Cut with the Kitchen Knife" (1919-20). The canonical scissor-cut photomontage (copyrighted until about 2049): https://en.wikipedia.org/wiki/Cut_with_the_Kitchen_Knife
- Lotte Reiniger, scissor-cut silhouette animation. BFI article with her own description of the cutting process: https://www.bfi.org.uk/sight-and-sound/features/scissors-make-films-lotte-reiniger-creating-her-magical-animations
- Kara Walker, large cut-paper silhouettes (living artist): https://en.wikipedia.org/wiki/Kara_Walker
- Profiles of the Past, silhouette methods (cut vs hollow-cut, papers, tools): https://profilesofthepast.org.uk/node/1287 and production techniques: https://www.profilesofthepast.org.uk/node/669
- Growing Hands-On Kids, scissor skill development checklist for ages 2-6 (source of the age and tolerance table): https://www.growinghandsonkids.com/scissor-skill-development-checklist-for-ages-2-6.html
- NHS Greater Glasgow and Clyde OT sheet on scissor skills: https://www.nhsggc.org.uk/kids/resources/ot-activityinformation-sheets/scissor-skills
- Trafford children's therapy, "cutting with scissors" (corners, overshoot advice): https://mft.nhs.uk/app/uploads/2019/09/primary-school-cutting-with-scissors.pdf
- Fiskars deckle-edge scissors (product photos of the deckle profile): https://www.fiskars.com/en-us/crafting-and-sewing/products/scissors-and-shears/deckle-edge-scissors-192180-1001
- Fiskars paper edgers 2-pack (mini scallop and mini pinking): https://www.fiskars.com/en-us/crafting-and-sewing/products/scissors-and-shears/paper-edgers-2-pack-119870-1003
- American Sewing Guild on pinking shears (tooth types, why paper dulls them): https://www.asg.org/pinking-shears-a-cut-above/
- Wikimedia Commons category "Cut-outs by Henri Matisse" (more high-resolution photos of scissor-cut gouache): https://commons.wikimedia.org/wiki/Category:Cut-outs_by_Henri_Matisse
- Wikimedia Commons category "Microscopic images of paper" (fibre and edge micrographs, useful for fibre-noise textures): https://commons.wikimedia.org/wiki/Category:Microscopic_images_of_paper
- (audit) Wikimedia Commons category "Paper cutting" (157 files, many CC0 Met cobweb valentines and Polish wycinanki in high resolution): https://commons.wikimedia.org/wiki/Category:Paper_cutting
- (audit) Wikimedia Commons category "Paper cuts by Luise Duttenhofer" (52 public-domain Scherenschnitte by a 19th-century master; extremely fine scissor work): https://commons.wikimedia.org/wiki/Category:Paper_cuts_by_Luise_Duttenhofer
- (audit) Wikimedia Commons category "Paper snowflakes" (12 files of folded cuts): https://commons.wikimedia.org/wiki/Category:Paper_snowflakes
- (audit) Wikimedia Commons category "Paper dolls" (278 files; the Rijksmuseum "uitknippop" scans are CC0 hand-cut printed pieces): https://commons.wikimedia.org/wiki/Category:Paper_dolls
- (audit) Wikimedia Commons category "Collages by Kurt Schwitters" (86 files; Schwitters died in 1948, so the works are public domain in the EU; cut and torn printed ephemera glued in layers, good for the collage and glue categories): https://commons.wikimedia.org/wiki/Category:Collages_by_Kurt_Schwitters

**Videos (not downloaded)**

YouTube result pages could not be read, so timestamps are not verified.
- British Pathé, "Snipshots Of Celebrities" (1933): https://www.youtube.com/watch?v=AtB8A98feig
  - Title and channel were confirmed through YouTube's oEmbed endpoint.
  - It shows a professional silhouette cutter working freehand at speed. The short newsreel is worth watching in full.
  - Watch the rhythm of the short strokes, how the paper is rotated into the blades, and how hair is done with quick fringe snips.
- British Pathé / Eve and Everybody's Film Review, "The Silhouette Cutter" (1925). The catalogue record is at https://learningonscreen.ac.uk/newsonscreen/search/index.php/story/334642; search the British Pathé YouTube channel for the title. It shows a sitter having a profile cut with scissors.
- BFI Player, "The Sorcerer's Scissors" (1907, free): https://player.bfi.org.uk/free/film/watch-the-sorcerers-scissors-1907-online. An early trick film of scissors cutting paper shapes by themselves, which is good inspiration for a cut animation.
- Pathways.org, "Helping Your Child Use Scissors": https://pathways.org/videos/helping-child-use-scissors. It shows a child who could not stay on the line, then later cuts out a star. Watch for the faceted edges and corner errors.
- Manchester Metropolitan University "Watch Me Do It" cutting videos, aimed at children with dyspraxia (left- and right-handed versions): https://watchmedoit.mmu.ac.uk/?p=1101. Useful for the hand and paper rotation of an unsure cutter.
- Suggested YouTube searches for the user, since direct search was not possible from here:
  - "freehand silhouette cutting"
  - "Scherenschnitt Anleitung"
  - "paper edgers scallop scissors scrapbook"
  - "pediatric OT cutting curves"
  - "Baron Scotford silhouette"
  - "Cindi Rose how to cut a silhouette 101"
  - (audit) "wycinanki kurpiowskie nożyce" (Kurpie papercuts cut with sheep shears)
  - (audit) "how to fold and cut a 6 point paper snowflake"
  - (audit) "deckle edge photo trimmer"

---

## 6. Open questions for the user

1. Should the kindergarten style also show the **pencil guide line** a child often draws before cutting, which remains visible near the edge? Or should it show only the cut?
2. Are **accidental cuts into the subject** wanted by default at low skill, or should they be an opt-in "extra messy" toggle? They can damage faces in photos.
3. For cut-out photos, what should the default stock be: **glossy RC photo paper** (bright white core, curl) or **matte inkjet photo paper**?
4. How many **decorative edger patterns** should ship? The suggestion is pinking, mini-pinking, scallop, wave, deckle and stamp, plus Victorian as a "fancy" option and a **vintage deckle photo border** (regular pattern, irregular corners).
5. What is the target **export resolution**? At 300 dpi or more, the fibre-level fuzz of dull scissors becomes visible and needs its own detail layer. For screen-only use it can be a cheaper noise band.
6. Should the margin be added **outside the AI selection** (realistic; children keep a white border) by default, or should skilled mode cut exactly on the selection?
7. Can you make a few **physical test cuts** and scan them at 1200 dpi? Sharp, dull and edger scissors on copy paper, magazine and photo paper would do. Openly licensed close-ups of dull-scissor cuts and of the less common edger patterns could not be found.
8. Several kept references are **CC BY-NC or BY-NC-ND**. Confirm that they stay internal reference only and are never bundled as textures in the app.
9. (audit) Do you want a **folded-cut tool** (snowflakes, paper-doll chains, wycinanki stars) with visible creases and skill-dependent layer slip? It fits Christmas cards very well.
10. (audit) For the 2.5D style, may cut pieces be **partly lifted**, like curls springing up or cobweb-valentine strips? Or should every piece stay glued flat with only drop shadows?

---

## 7. Audit log (quality pass)

- Every image was checked for valid magic bytes and a size over 15 KB, and viewed one by one. All files have a manifest entry with source page, image URL, licence and author.
- **Removed** (9):
  - `cut-edge__papers-edge`: folded or embossed envelope edges, not a scissor cut.
  - `kid-cut__girl-cutting-paper-scissors`: no visible cut edge, sepia.
  - `kid-cut__toddler-cutting-strip`: portrait, cut edge not visible.
  - `kid-cut__cutouts`: dim, 800 px, little edge detail.
  - `kid-cut__girl-and-paper-parrot`: cut pieces too small in frame.
  - `pinking__whiteley-pinking-shears`: product shot, fabric not paper, duplicated the other tool shots.
  - `pinking__bunting-pinked`: teeth too small at that distance.
  - `silhouette__scherenschnitte-jim`: distant framed works, a living demonstrator, no edge detail.
  - `silhouette__scherenschnitte-childrens-profiles`: silhouettes too small in frame.
- **Renamed** (2):
  - `kid-cut__students-pasting-leaves` became `pinking__students-pasting-pinked-leaves`. The subjects are teenagers, and the visible feature is the zigzag edge.
  - `skilled-cut__snowflake-cutting-progress-tip` became `folded-cut__snowflake-cutting-progress-tip`.
- **Added** (9, all Wikimedia Commons, CC0, public domain, CC BY or CC BY-SA):
  - Auckland Museum fine silhouettes
  - Met cobweb valentine
  - kindergarten paper-doll chains
  - Kurpie and Lowicz wycinanki
  - beginners' workshop offcuts
  - two snowflake sets
  - Rijksmuseum hand-trimmed cut-out doll
  - an adult mid-cut along a printed heart
- **Corrected descriptions:**
  - The photo-paper flowers are die-cut, not scissor-cut.
  - The zigzag vintage photo borders are most likely machine deckle-trimmer edges, not hand pinking.
- **Search limits:** Openverse returned HTTP 429 throughout and Unsplash returned 401. Commons full-text search was mostly "too busy", so new material came from Commons category listings. The two 500 px micrographs could not be upgraded: the originals are only 640x480 and the upload server rate-limited original-file downloads.
