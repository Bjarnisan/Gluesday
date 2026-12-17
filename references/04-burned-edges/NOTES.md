# 04 - Burned / scorched paper edges

Reference set for the **Burn** cut-tool. It covers the macro anatomy of a burnt paper edge, the deliberate
"burnt-edge parchment" craft (lighter or candle, often combined with tea/coffee staining), cigarette and ember
burn holes with glowing embers and ash, burned photographs, and burned books, letters and documents.

All measurements below are **my estimates from the reference photos** in this folder, plus the craft
tutorials and paper-science sources listed in section 5. Mm values assume the physical scale of a real card
(A5 / A6). The app needs a px-per-mm mapping so that "1 mm char rim" means the same at every zoom level.

---

## 1. Visual characteristics to simulate

### 1.1 Anatomy of a burnt edge (outside -> inside)

Every good reference shows the same ordered zones. Only their widths change with the paper, the burn speed
and the skill level.

| # | Zone | Colour (approx. sRGB) | Typical width: quick craft singe | Typical width: slow / heavy burn | Surface |
|---|------|-----------------------|----------------------------------|----------------------------------|---------|
| 0 | **Gone** (paper consumed) | transparent | - | - | Edge outline is irregular at 3 scales (see 1.2) |
| 1 | **Ash fringe** | light silver-grey `#a8a6a0` to `#cfcac2`, slightly bluish on newsprint | 0-0.5 mm, often missing (crumbles off) | 1-10 mm curled grey flakes still attached | Matte, very fine crack network, faint sheen; keeps the sheet shape but is broken |
| 2 | **Char** (black) | `#141110` to `#2b1e17`. Never pure black; warm near the brown zone | 0.3-1.5 mm | 3-25 mm crust (Weimar ash book) | **Satin** sheen on ridges. Cracks into plates 1-8 mm. Lifted and curled. Flakes break off and leave bites |
| 3 | **Dark umber scorch** | `#3a2417` to `#5a341e` | 0.5-2 mm | 3-10 mm | Paper texture still visible (fibre grain shows through) |
| 4 | **Sienna / rust halo** | `#7a4422` to `#a8642e` (distinctly orange-red in good macros) | 1-3 mm | 5-20 mm | Soft and smooth. Roughly exponential falloff |
| 5 | **Tan / straw** | `#c9a070` to `#e0c79c` | 1-4 mm | 10-40 mm (corners, newsprint) | Very soft. On some papers it ends in a **thin darker "tide line"** (0.2-0.5 mm) that follows the edge contour, where pyrolysis tar condensed. Visible in `macro-edge__thin-brown-char-rim-layered-sheets` |
| 6 | **Soot overlay** (separate layer!) | neutral grey-black `#3c3a38` at 5-35 % opacity | 0-30 mm | up to 150 mm | Wispy, turbulent filaments 1-5 mm wide, swirling (smoke tendrils). **Grey, not brown.** Mostly on the side the smoke rose to (`macro-edge__burnt-edge-with-smoke-soot-wisps`, `parchment-craft__candle-soot-smoke-aging`) |

Key colour insight: scorch is **warm** (brown, orange, tan) and ash and soot are **cool and neutral** (grey).
A convincing burn needs both families. A plain brown-to-black gradient looks fake, like a Photoshop
inner-glow. Paper science backs this order: cellulose yellows below ~200 C, dehydrates and browns from
~220 C, depolymerises and chars from ~280 C, and ignites at ~220-250 C. Filter-paper flame-spread studies
report the gradient as black char -> yellow -> white. What is left after the char oxidises is mineral
filler ash (CaCO3 / kaolin), so the ash is grey-white.

**Burn speed changes the ramp (observed during the audit, when viewing every image):**

- **Quick singe, blown out** (`macro-edge__thin-brown-char-rim-layered-sheets`, `parchment-craft__light-singe-thin-rim-soot`,
  `burn-holes__legal-pad-burn-hole-halo`):
  - Rim of 0.5-3 mm, umber rather than black.
  - Then a pale tan band of 2-6 mm.
  - The band ends in a crisp, darker **tide line** of 0.2-0.5 mm.
  - There is almost no orange.
- **Slow or smouldering heat** (`burned-documents__nara-edge-on-orange-gradient-char-layers`,
  `burned-documents__nara-record-stack-oval-burn-front-char-flakes`, `burned-books__weimar-ash-book-charred-crust-edges`):
  - There is **no tide line**. Instead you get a long, smooth ramp of 15-40 mm: cream -> warm yellow ->
    **saturated amber-orange** (approx. `#c27a2c`-`#d9963f`) -> umber -> brown-black.
  - The orange middle is the most saturated colour in the whole burn. It is what separates a real burn from
    a grey-brown "Photoshop inner glow".
- **Suggestion:** expose a **burn speed** parameter (fast <-> slow) that controls:
  - ramp length (2-6 mm vs 15-40 mm),
  - tide line on/off,
  - orange saturation (low vs high),
  - char width (thin umber vs thick black crust).

**Char is never flat black.**

- Lightness: L* ~10-20.
- Sheen: a satin highlight on every convex fold or lifted plate, and it reads **cool blue-grey** (`macro-edge__crumpled-char-satin-sheen-grey-ash`,
  `burned-documents__nara-record-stack-oval-burn-front-char-flakes`).
- **Cracks:**
  - Heavy char cracks into plates of 5-40 mm along fairly **straight fissures**.
  - Thin singed rims break into 1-8 mm flakes.
- **Debris:** two kinds.
  - Angular shards of 3-30 mm (NARA records).
  - Round crumbs of 0.5-5 mm (Weimar book).
  - Density falls off within ~20 mm of the burnt edge.
- **Ash:**
  - Lightness L* ~60-80, matte, light grey with a slight blue cast.
  - It keeps the original crumple/sheet geometry, with a fine crack network
    (`burn-holes__burning-paper-pile-ember-lines-grey-ash`, `burn-holes__smouldering-paper-ember-white-ash-macro`).

**Soot is one-sided.** `macro-edge__burnt-edge-with-smoke-soot-wisps` and
`macro-edge__scanned-sheet-burnt-corner-soot-halo` are the front and back of the **same sheet** (the second is
mirrored):

- The brown scorch shows through on both faces with the same shape.
- The grey soot tendrils exist only on the face the smoke rolled across.
- So the soot layer must be a separate overlay applied to one face, not part of the scorch ramp.

**Stacked sheets burn back in steps.** When several sheets burn together, each sheet's edge ends 1-8 mm from
its neighbour, and the charred parts delaminate into separate wavy leaves
(`burned-documents__nara-edge-on-orange-gradient-char-layers`, `burned-documents__nara-file-curled-char-flaps-crumbs`,
`burned-books__weimar-ash-book-stack-flaking-black-edges`). This is very useful for the 2.5D collage. Each glued
paper layer can be burnt back by a slightly different random amount (offset 1-8 mm, a different noise seed per
layer).

**The layer underneath barely scorches.** In `burn-holes__legal-pad-burn-hole-halo` the burn went through the
top sheet and exposed the sheet below.

- The lower sheet has only a few 2-4 mm brown pin-scorch dots and a faint glow.
- It does not get a copy of the top sheet's halo.
- On coloured (yellow) paper the hole lip has no black char: it is a 1-3 mm olive / yellow-green lip, then a
  5-15 mm dark-brown halo.

### 1.2 Shape of the burnt outline

- **Three scales of irregularity:**
  - Large lobes and bays of 10-80 mm, where the flame advanced unevenly. These are deepest at
    **corners**, which are heated from two sides (`burned-books__weimar-ash-book-charred-crust-edges`).
  - Medium scallops of 2-8 mm.
  - Micro-serration and fibre fuzz under 0.5 mm.
- **Different from a tear:** a tear shows a white fibrous core and feathering. A burnt edge has *no* white
  core. The rim is dark right to the outline, and the outline is smoother at the micro scale (fibres are
  burnt off) but more lobed at the macro scale.
- **Satellite holes:** small isolated through-holes (1-5 mm) 2-15 mm in from the edge, where the flame
  punched through ahead of the front. Each has its own tiny brown halo
  (`macro-edge__scanned-sheet-burnt-corner-soot-halo`).
- **Folds and creases guide the burn:** in `burned-documents__handwritten-letter-burnt-along-folds` the
  burn ran along both fold lines from where they cross, giving a 4-lobed hole. Simulate by lowering the
  burn "resistance" along crease lines.
- **Halo asymmetry:** the brown halo is wider on the side where the flame lingered and where the smoke went
  (`burn-holes__round-burn-hole-charred-flaps-soot-plume`). Where the burn ran fast, the halo is only
  1-2 mm.

### 1.3 3D deformation (important for the 2.5D look)

- Burnt rims **lift and curl** away from the substrate. The heated side shrinks, so the edge usually curls
  toward the flame side.
  - Copy paper (80 gsm): lift of 1-5 mm.
  - Cardstock: 0.5-2 mm.
  - Thin rice paper or tissue: strong cockling waves with a 5-15 mm wavelength
    (`macro-edge__rice-paper-wavy-cockled-rim`).
  - Fully charred book pages ruffle into tight waves of 5-10 mm and shrink
    (`burned-books__fully-charred-book-ruffled-black-pages`).
- The lifted edge casts a soft shadow onto the layer below and reveals the paper's thickness
  (`macro-edge__charred-edge-ash-fringe-lifted`, `macro-edge__side-profile-curl-and-lift`).
- Char is brittle. It cracks into plates (Voronoi-like, 1-8 mm cells), and some plates are missing at the
  very edge.
- **Debris:** black char crumbs and grey ash flakes (0.5-5 mm) lie scattered around a burnt object
  (`burned-books__weimar-ash-book-charred-crust-edges`, `burn-holes__curled-ash-remains-smoke`). In a
  collage, a few crumbs stuck in the glue next to a burnt piece look very authentic.

### 1.4 Burn holes (cigarette, ember, match)

- Roughly round to oval. A quick cigarette touch gives 3-15 mm. Left to burn, a hole grows to 20-60 mm and
  neighbouring holes merge into blobby lobes and teardrop shapes (`burn-holes__burn-holes-in-colored-craft-paper`).
- **Rim:** a black line of 0.5-1.5 mm, plus a brown halo of 2-8 mm on light paper. On dark or coloured
  paper the halo is nearly invisible and only the black rim reads.
- **Stages before a hole opens:** brown spot -> dark brown/black spot -> pinhole -> hole
  (`burn-holes__legal-pad-burn-hole-halo` shows a separate pinhole stage).
- Black char flaps often stay attached and hang into the hole
  (`burn-holes__round-burn-hole-charred-flaps-soot-plume`, `burned-documents__handwritten-letter-burnt-along-folds`).
- **Glowing ember edge** (only while smouldering): a thin line of 0.3-2 mm, mostly hidden in crevices
  under the ash.
  - Deep red `#8a1000` -> red-orange `#ff3a10` -> orange `#ff7a1a` at the hottest points.
  - The ash on top is white-grey (`burn-holes__smouldering-paper-ember-white-ash-macro`,
    `burn-holes__glowing-embers-in-paper-ash`).
  - On a live burning page the front is a bright orange-yellow line, with black char right behind it
    (`burned-books__burning-book-page-flame-front`).
  - **Ember lines are dashed, not continuous.** In `burn-holes__burning-paper-pile-ember-lines-grey-ash` the glow
    shows as dashes:
    - Each dash is 2-20 mm long and 0.5-2 mm wide.
    - Dashes sit only on the very rim and on crease ridges.
    - There are a few isolated spark dots on the ash.
    - Mask the emissive band with a 1D noise along the outline (about 50 % duty cycle), not a solid stroke.
- **Pre-hole scorch spot:** next to the holes in `burn-holes__burn-holes-in-colored-craft-paper` there is a
  ~10-15 mm soft brown spot with a darker core, where the paper was heated but did not open.

### 1.5 Burnt-edge parchment craft (deliberate technique)

This is what a crafter actually does, step by step. The tutorials agree on the steps.

1. **Optional stain:** soak in strong tea or coffee for ~5 min, then dry.
   - Result: an overall khaki/ivory tint with mottled darker blotches (10-60 mm) that have faint darker
     tide-line rims (`parchment-craft__tea-coffee-stain-mottling-scan`).
   - Many crafters crumple the sheet first, so creases pick up more stain.
2. **Optional tear** along the edges first. The burn then follows a torn outline.
3. **Singe** with a lighter (darker, more dramatic) or a candle (smokier, more soot), **then blow the flame
   out** right away.
   - Blowing gives a blacker "pirate map" edge.
   - Result: a thin dark rim of 0.5-2 mm and a tan falloff of 2-6 mm, scallops every 10-30 mm
     (`parchment-craft__tea-stained-sheet-singed-edges`, `parchment-craft__light-singe-thin-rim-soot`).
4. **Control tricks:**
   - Pre-wet a line ~25 mm in from the edge with a damp cotton swab. The burn stops there.
   - Wet a corner so you can hold the flame longer.
   - Fold the edge first for an even burn.
   - Repeat passes to build up the look.
   - Thick paper burns slower and is easier to control.
5. **Candle-smoke antiquing:** hold the sheet *above* a candle without igniting it. This leaves grey soot
   swirls and a central brown scorch spot (`parchment-craft__candle-soot-smoke-aging`). The fine-art
   version is called *fumage*.
6. **Faux burn** (no fire): tear, then sponge dark brown / walnut ink on the edges, mist, curl and heat-gun
   dry. It looks similar from afar, but up close there is **no char texture, no ash, and the torn white
   fibres show under the ink**. Worth offering as a separate "fake burn (ink)" style.

### 1.6 Burned photographs

Seen in `burned-photos__burning-photo-prints-emulsion-bubbles`,
`burned-photos__heat-damaged-snapshot-melt-front-colour-rings`,
`burned-photos__instant-print-heat-blisters-magenta-spots` and
`burned-photos__instant-film-heat-warp-bleached-blisters`. Openly licensed sources are scarce; see the open
questions.

- Resin-coated / glossy prints and inkjet photo paper have a polyethylene or plastic surface. Near the burn
  it **blisters into dense clusters of small bubbles** (0.5-4 mm) in a band roughly 5-20 mm ahead of the
  char. The bubbles read as pale or silvery highlights on a darkened image.
- **Colour shift near the burn:** the image goes hot orange-red-brown and loses blues. Heat applied to
  instant film during development turns it blue or turquoise (Adorama SX-70 experiment). Artists report
  that a heat gun gives colour shifts, and that the bubbling and cracking from a flame is unpredictable.
- **Melt front on colour prints:** the image layer recedes behind a sharp curved front. The front has a bright
  yellow-orange fringe of 1-3 mm and a dark line just inside it. Behind it the print turns a smooth,
  detail-free translucent olive-brown. Hot spots leave **concentric rainbow rings** (green, red, yellow),
  like thin-film interference.
- **Instant film** (Instax / Polaroid) does not char brown. Heat gives round blisters of 2-25 mm, each with a
  saturated **magenta/pink halo and a purple, dendritic (branching) centre**. The image layer also recedes in
  scalloped fronts and exposes a pale blue/cyan layer underneath.
- **The char is glossy black** (melted polymer), not matte like paper char.
- Edges **curl strongly toward the image side**, and the white paper base shows on curled edges.
- **Integral instant film (Polaroid-type) set on fire** (`burned-photos__instant-film-heat-warp-bleached-blisters`)
  shows **no char at all**:
  - The white plastic frame buckles into waves with a 10-30 mm wavelength, and its corners scorch brown.
  - Behind the window, the image layer separates into glossy pale-white / silvery blotches and ripple fronts
    that run parallel to the heated edge.
  - The rest of the image shifts to one flat tone (olive-ochre or dark red-brown).
  - Implementation: a "burned instant photo" mode should use colour shift, a bleached blister mask, high
    specular and frame buckling. Do not use the paper char ramp.

### 1.7 Burned books, letters, documents

- **Printed content survives remarkably long:**
  - Text is crisp right up to the tan/brown zone.
  - On dark brown char the text still shows as slightly glossier marks of different reflectance
    (`burned-documents__charred-printed-packaging-text-survives`).
  - On grey **ash, carbon-black ink stays darker than the ash** ("ghost text",
    `burned-documents__newspaper-ash-ghost-text`).
- **Book blocks** burn from the fore-edge and the corners. Leaves separate, curl and split into thin wavy
  black flakes. Inner leaves stay browner (`burned-books__weimar-ash-book-stack-flaking-black-edges`).
- Smoke and heat stains bloom far across pages (several cm) as irregular wavy "tide" shapes with darker
  outlines (`burned-books__museum-burnt-book-scorch-stains`).
- **Newsprint** browns fast and wide (acidic groundwood). The char is thin and crinkly, and the ash is wispy
  and dark grey (`burned-documents__newsprint-scorch-front-soot-curl` shows natural colours;
  `burned-documents__burnt-newspaper-gradient-hdr` is tone-mapped, so use it for structure only).
- **Archive / office file stock** (1973 NPRC fire records, `burned-documents__nara-*`):
  - Typed text stays legible through the amber zone.
  - Red ink survives too.
  - Burnt record stacks keep a smooth **oval** island of intact paper in the centre. The front is a closed,
    fairly smooth curve, not jagged.

---

## 2. How it varies with skill level and material

### 2.1 Skill level (one "skill" slider for the Burn tool)

| Skill | What it looks like |
|-------|--------------------|
| **Kid / clumsy** | Over-burnt and uneven. **Deep bites** of 20-60 mm right next to barely-touched stretches. Extra holes and satellite holes. Heavy black char (2-6 mm) with ash still on it. **Soot smears and sooty fingerprints** on the face of the paper. Occasional scorch spots in the middle where the flame touched the face. Strong curl. The outline may have burnt past the subject (a missing hand or ear). |
| **Hobby / intermediate** | Continuous burn all round, but the depth wanders between 2 and 15 mm. Occasional bites at corners. Some grey soot wisps. Char of 1-3 mm. |
| **Skilled crafter** | Consistent thin rim (char 0.5-1.5 mm, gradient 3-8 mm). Small regular scallops of 3-10 mm. Corners evenly rounded. Ash brushed off, little soot. The burn stops at a consistent line (wet-swab trick). Looks deliberate and "pretty". |
| **Pro prop maker** | Controlled heavy burn (chemical or heat-gun method, Make: "forbidden tome"): crumbly, flaked char exactly where wanted, tea-stained body, burnt fragments trimmed. |

### 2.2 Material (paper type presets)

| Paper | Burn behaviour |
|-------|----------------|
| **Copy / text paper 80 gsm** | The reference look: thin char, tan gradient 2-8 mm, moderate curl. |
| **Cardstock 200-300 gsm** | Burns slowly. **Thicker char crust** with a visible dark side wall (paper thickness). Wider brown gradient, little curl, cleaner outline. Easiest to control, so it reads as more "skilled". |
| **Newsprint 45 gsm** | Browns very wide and yellow (10-30 mm). Thin crinkly char. Burns fast, so lobes are bigger. Ash dark grey and wispy. Text ghosts on the ash. |
| **Glossy magazine (coated, 8-30 % mineral)** | Coating may bubble slightly. Printed colours shift brown. Ash is whiter and keeps its shape (high filler), with ghost print. |
| **Photo paper (RC / inkjet glossy)** | Bubbles and blisters. Glossy black melted char. Strong curl. Colour shift (see 1.6). |
| **Instant film (Polaroid / Instax)** | **No char.** Blisters and bleached silvery blotches, magenta/cyan or olive colour shift, a buckled white plastic frame and scorched corners. |
| **Aged office / file paper** | Long, soft ramp with a strongly **saturated amber-orange** middle on slow burns. Stacked sheets burn back in steps and delaminate. |
| **Kraft / brown paper** | Scorch barely visible on the already-brown base. The black rim dominates. Fibres are long, so the outline is a bit fuzzier. |
| **Coloured construction paper** | Thin black rim only. The halo shifts the colour toward brown/olive (yellow paper -> olive-brown, `burn-holes__legal-pad-burn-hole-halo`). |
| **Tissue / rice paper** | Burns almost instantly with very little brown zone. Strong cockle waves. Edge nearly translucent. |
| **Tea-stained "parchment"** | Tan base, so the burn gradient blends into the stain. Classic pirate-map look. |

---

## 3. Implementation hints (WebGL2 / procedural)

1. **Burn distance field.** Start from the cut-out alpha (or a user-painted "flame touched here" mask). Get
   a signed distance `d` (mm) inward from the outline, using JFA (jump flood) on the GPU.
2. **Effective burn depth:**
   `b = burnDepth * (0.35 + fbm(p*1/50mm) ) + 0.25*fbm(p*1/5mm) + 0.05*noise(p*1/0.3mm)`.
   - Add **corner boost**: increase `b` where the outline curvature is high, or where the distance to two
     edges is small.
   - Add **crease attraction**: lower the resistance along fold lines from the fold/crease module.
   - Add a **domain warp** to get rounded lobes rather than noisy fuzz.
   - The **skill** setting scales the amplitude of the low-frequency term (kid = 3x, pro = 0.6x) and adds
     random "bite" events.
3. **Zones from `t = d - b`** (mm):
   - `t < 0`: discard (alpha 0).
   - `0..wAsh`: ash.
   - `..wChar`: char.
   - Then a scorch ramp sampled from a 1D gradient texture (umber -> sienna -> tan -> paper) with
     exponential falloff length `Ls`.
   - Optional tide line: `exp(-((t - Ls)/0.3mm)^2)` darkening.
   - Keep all widths as parameters per paper type × skill.
4. **Compositing:**
   - Scorch **multiplies** the underlying albedo, so print and photo content stays visible under it.
   - Char **replaces** the albedo, but keeps ~10-15 % of the ink luminance as a roughness/specular
     difference (text survives).
   - Ash replaces the albedo with grey and keeps ink darker (ghost text).
5. **Height and normals:**
   - Lift the rim: `h = lift * smoothstep(wScorch, 0, t)`, with extra waviness (sin + noise) for thin papers.
   - **Voronoi crack network** in the char band (cell 1-6 mm). Randomly drop cells at the outermost
     0.5-2 mm to create flake bites.
   - Feed the height into the layer's drop shadow, so a burnt rim casts a larger, softer shadow.
6. **Material response:**
   - Paper roughness ~0.8.
   - Char ~0.5 (satin). Add a subtle anisotropic sheen along cracks.
   - Ash ~0.95, slightly blue-grey.
   - Photo-paper char ~0.15 (glossy).
   - Blister bubbles: small Poisson-disc circles with a spherical normal and a bright specular, in a band
     ahead of the char.
7. **Soot layer:**
   - A separate overlay. Curl-noise streaks advected along a "smoke direction" vector (default up, away
     from the flame).
   - Neutral grey, 5-35 % alpha, multiply blend.
   - Kid skill adds smudge and fingerprint stamps.
8. **Holes:** add seed points with radius r. The SDF is `min(outlineSDF, |p - seed| - r*(1+0.3*fbm))`, so
   holes merge naturally. A "flap" option keeps a char island inside the hole.
9. **Debris:** scatter 0.5-5 mm char/ash flake sprites (alpha-tested Voronoi chips) onto the layer
   *below*, concentrated within 10 mm of the burnt edge, glued at random angles.
10. **Ember animation** (UI flourish only, or a "still smouldering" style):
    - An emissive band at `t ≈ 0` with a black-body ramp 800-1100 K (`#8a1000` -> `#ff7a1a`).
    - Width 0.3-1.5 mm, masked by high-frequency noise so it only shows in crevices.
    - Flicker with time noise, plus bloom.
    - Godot "2D dissolve with burn edge" and the Unreal flowmapped burn shader (links below) are minimal
      examples of the double-threshold glow + char banding.
11. **Faux-burn style:** the same SDF, but use a torn-edge outline (from the torn-edge module), ink-sponge
    noise for a brown gradient, no char, no ash, no height crust.
12. **Animated burn for UI:** animate `burnDepth` over time with the ember band on. Nice for "delete layer"
    or for menu transitions in a burnt-paper UI theme.
13. **Burn speed parameter** (from the audit observations in 1.1):
    - `speed = 0` (slow / smoulder):
      - `Ls` 15-40 mm,
      - an orange stop at ~45 % of the ramp, around `#c8822f`,
      - no tide line,
      - char crust 2-10 mm.
    - `speed = 1` (quick singe):
      - `Ls` 2-6 mm,
      - orange desaturated,
      - tide line on,
      - char 0.3-1 mm in umber, not black.
14. **Stacked layers:** when burning a group of glued layers, offset each layer's `burnDepth` by a random 1-8 mm
    and use a different noise seed. Lower layers that are exposed through a burnt top layer get only sparse
    pin-scorch dots (Poisson, r = 1-2 mm, brown), not a full halo.
15. **Char shading:**
    - Albedo `#141110`-`#2b1e17`.
    - Specular tint slightly blue (`#9aa3b0` at low intensity).
    - Roughness 0.4-0.55.
    - Crack network from a straight-edged Voronoi (cells 5-40 mm for heavy burns, 1-8 mm for singed rims).
16. **Soot is one face only:** keep the soot overlay on the front face. If the app ever shows the back of a
    piece (flip / fold), show the scorch but no soot.
17. **Ember mask:** emissive band × `step(0.5, noise1D(arcLength / 8mm))`, so the glow comes as 2-20 mm dashes,
    plus sparse spark dots on the ash.

Suggested starting parameters (copy paper, hobby skill, card at 300 dpi = 11.8 px/mm):

| Parameter | Value |
|-----------|-------|
| burnDepth | 3 mm |
| lobe scale | 40 mm |
| wAsh | 0.2 mm |
| wChar | 0.8 mm |
| Ls (scorch length) | 4 mm |
| tide line | on, 0.3 mm |
| lift | 1.5 mm |
| crack cell | 3 mm |
| soot | 10 % |
| holes | 0-2 |
| char colour | `#1c1512` |
| scorch ramp (quick singe) | `#3a2417` -> `#8a4d25` -> `#c99a63` -> paper |
| scorch ramp (slow / smoulder) | `#2b1e17` -> `#5a341e` -> `#c8822f` (saturated amber) -> `#e0b878` -> paper |
| char specular tint | `#9aa3b0`, roughness 0.45 |

---

## 4. Image index (file -> what to look at)

40 images, audited: every file was opened and checked. Licences, authors and source pages are in `manifest.json`.

Licence rules:

- **CC BY-NC / BY-NC-SA / BY-NC-ND** images are fine for private reference and study only. They must not be shipped inside the app or used as textures.
- **CC0 / public domain / CC BY / CC BY-SA** images could be redistributed, with attribution where the licence requires it.

### burned-books (7)

- **burned-books__burned-book-pages-on-ash-pile__commons.jpg** (CC0, www.Pixel.la Free Stock Photos): Partly burned paperback lying on a pile of grey-white ash and black char (CC0). Pages fanned and warped; each page edge has a black char band 2-10 mm whose inner boundary is a soft brown/tan gradient 5-20 mm wide; the outermost edges of the page block are grey with ash. Loose sheets show irregular burnt bays with a crisp dark line + soft brown halo. Background shows what fully-burnt paper looks like: pale grey/blue-grey flaky ash. Excellent all-in-one reference for edge zone ordering: paper -> tan -> brown -> black -> grey ash.
- **burned-books__burning-book-page-flame-front__flickr.jpg** (CC BY-NC 2.0, Harry McGregor): Book page actively burning: glowing orange-yellow line along the burn front where the page is being consumed, black char directly behind it, text on the still-intact paper remains crisp right up to ~5 mm of the flame. Reference for an optional 'glowing ember edge' effect (thin emissive orange line, 0.5-2 mm, with flickering).
- **burned-books__burnt-book-page-edges-macro__flickr.jpg** (CC BY-ND 2.0, Paul Domenick): Macro of the fore-edge of a fire-damaged book: page edges are irregular, toasted from pale ochre to dark sienna/umber, with brittle cracks and flakes; colour darkens continuously towards the burnt edge over ~5-20 mm; individual pages separated into curved leaves. Text stays readable on the toasted (not charred) parts. Shows the warm orange-brown (not grey) cast of heat-toasted book paper.
- **burned-books__fully-charred-book-ruffled-black-pages__flickr.jpg** (CC BY-NC 2.0, Magnus Halsnes): A completely charred book lying in a street: all pages have turned black and shrunk into tightly ruffled, wavy sheets (waves every ~5-10 mm) that still keep the fanned book structure. Char has a faint satin sheen on ridges. Reference for the extreme end of the burn parameter: carbonised paper shrinks, wrinkles and goes matte/satin black.
- **burned-books__museum-burnt-book-scorch-stains__flickr.jpg** (CC BY-SA 2.0, Elliott Brown): Fire-damaged open book in a museum case (glass reflections). Large burnt-away area top-right with black char edge, and broad brown smoke/heat scorch stains that creep across the pages as irregular wavy 'tide' shapes with darker outlines; pages remain otherwise pale. Shows how scorch stains on printed pages bloom far from the actual burnt edge (up to several cm).
- **burned-books__weimar-ash-book-charred-crust-edges__commons.jpg** (CC BY-SA 4.0, Bodow): A 16th-century 'ash book' from the 2004 Anna Amalia Library fire (Weimar). Top page: crisp printed text on ivory paper, then a wide soft brown scorch gradient (10-40 mm, widest at the corners) and a thick black char crust along the edges that is cracked into small plates/flakes (2-8 mm) and partly lifted. Black char crumbs are scattered on the mount around the book. Corners burn deepest (heat comes from two sides). Gold-standard reference for heavy, slow (smouldering) burn damage.
- **burned-books__weimar-ash-book-stack-flaking-black-edges__commons.jpg** (CC BY-SA 3.0 de, Dr. Bernd Gross): Side view of a fire-damaged book block (Anna Amalia Library, Weimar). The fore-edge is a mass of separated black char leaves, each page tip curling and splitting into thin wavy black flakes; leaves are lighter (brown) deeper inside the block. Top page shows a broad brown gradient band with blackened rim. Reference for the layered 2.5D look of stacked burnt sheets and the satin sheen on char.

### burned-documents (9)

- **burned-documents__burnt-newspaper-gradient-hdr__flickr.jpg** (CC BY-NC-SA 2.0, Mr. Peebles): Partly burnt crumpled newspaper. WARNING: heavily HDR/tone-mapped with an artificial dark grunge frame, so colours and local contrast are exaggerated; use burned-documents__newsprint-scorch-front-soot-curl for true colours. Still useful for structure: yellowed/browned newsprint -> dark brown -> glossy black char that splits into layered curled flakes -> pale grey/white ash crumbs. Newsprint browns quickly and widely (several cm) because it is thin and acidic; colour photos/ink stay visible inside the toasted area.
- **burned-documents__charred-printed-packaging-text-survives__flickr.jpg** (CC BY 2.0, sagesolar): Charred printed paper packaging (sepia-toned photo). Paper turned dark brown and crinkly with cracks and missing chunks, but the printed text/logo remains legible as lighter, slightly glossy marks against the darker char - printed ink areas char differently from bare paper. Useful for burned letters/documents where content should remain partially readable.
- **burned-documents__fire-damaged-coloured-papers-and-sleeves__flickr.jpg** (CC BY-SA 2.0, Dennis van Zuijlekom): Fire-damaged coloured papers and plastic document sleeves laid out to dry (red, yellow, orange, green, blue). Shows how coloured and coated stock burns: black char rims 2-10 mm that curl up, soot-grimed surfaces with blotchy dark deposits, plastic coatings melted into glossy wrinkled skins, bright pigments surviving next to char, ash debris crumbs around. Reference for heavy fire damage on coloured/glossy paper (useful for 'punk zine' style).
- **burned-documents__handwritten-letter-burnt-along-folds__flickr.jpg** (CC BY 2.0, Erich Ferdinand): Handwritten letter on lined paper, burnt from the centre where the fold lines cross: the burn followed the fold creases, leaving a four-lobed hole with charred black flaps and broad brown scorch halos (10-25 mm) that fade softly into white; small extra singe spots along the folds. Ink remains legible right up to the brown zone. Fold creases + slightly lifted burnt flaps create shading.
- **burned-documents__nara-edge-on-orange-gradient-char-layers__commons.jpg** (Public domain (U.S. National Archives), U.S. National Archives (archivesnews)): Edge-on close-up of a burned personnel file (NPRC 1973 fire). Best reference for the colour ramp on aged office paper and for the cross-section of a burnt stack: cream -> warm yellow -> saturated amber/orange -> dark brown -> brown-black over ~15-30 mm on the top sheet, with a SOFT inner boundary (no tide line here, heat came slowly). The charred zone delaminates into dozens of separate, wavy sheets with ragged plate-like edges, stepped 1-5 mm apart; char is dark brown-black (never pure black), matte with grey highlights on the lifted edges. Typed text and a red ink circle stay legible through the orange zone. Detached char flakes lie on the folder.
- **burned-documents__nara-file-curled-char-flaps-crumbs__commons.jpg** (Public domain (U.S. National Archives), U.S. National Archives (archivesnews)): Burned (and afterwards water/mould-damaged) bundle of printed forms from the NPRC 1973 fire. One long side burned: a dark umber/black char band that is STEPPED (each sheet burnt back to a slightly different depth, 2-8 mm apart), curled char flaps lifting off the top of the stack, a broad tan-orange heat halo 20-40 mm wide on the outer sheet, grey-black soot mottling on the left part, and loose char crumbs and flakes (2-15 mm) scattered on the folder underneath. Printed form lines, typed text and red pencil stay sharp up to the brown zone. Useful for the 'stack of layered paper burnt together' look in 2.5D collages and for debris scatter density.
- **burned-documents__nara-record-stack-oval-burn-front-char-flakes__commons.jpg** (Public domain (U.S. National Archives), U.S. National Archives (archivesnews)): Stack of typed military records burned in the 1973 National Personnel Records Center fire (St. Louis), seen from above. The top sheet keeps an oval island of legible typed text whose colour ramps from pale tan in the centre through saturated amber-orange to dark umber over a 5-15 mm band, ending in a fairly crisp dark line where the black zone starts. Outside the island the sheets are fully carbonised: thin blue-black plates 5-40 mm with a satin, cool-grey specular sheen, split by straight-ish fissures, curling upward and shedding angular shards (3-30 mm) that pile up on the manila folder. Shows (1) a burn front on a stack is a smooth closed curve, not a jagged line, (2) char has a bluish satin highlight, (3) debris is angular shards rather than round crumbs.
- **burned-documents__newspaper-ash-ghost-text__flickr.jpg** (CC BY-NC-SA 2.0, fade*): Burnt newspaper reduced to grey ash sheets lying on pebbles, yet the printed text is still legible: the carbon-black ink stays darker than the surrounding ash ('ghost text'). Ash is a cool blue-grey (not brown), slightly lustrous, wrinkled into soft folds, edges ragged with tiny holes and flakes. Reference for the fully-burnt end state of printed paper and for keeping printed content visible in a burned-document effect.
- **burned-documents__newsprint-scorch-front-soot-curl__flickr.jpg** (CC BY-SA 2.0, antalaron): Burnt newspaper scrap lying in a fire pit (natural colours, shallow depth of field). Newsprint shows a soft tan-to-mid-brown scorch gradient 5-20 mm wide ending in an irregular dark-brown/black line where the burn front stopped; grey soot smudges and blotches (5-20 mm, soft) sit on the paper face away from the edge; the thin sheet cockles into broad waves (~20-40 mm) and the burnt edge curls. Print stays crisp right up to the brown zone. Use this rather than the HDR newspaper image for newsprint colours.

### burned-photos (4)

- **burned-photos__burning-photo-prints-emulsion-bubbles__flickr.jpg** (CC BY-NC-ND 2.0, Radoslav Minchev): Photo prints burning on a pile (graphic collage: look at the central band, ignore the overlaid lettering). Key behaviour: the plastic/RC photo surface blisters into dense clusters of small bubbles (0.5-4 mm) that look pale/silvery on dark brown; colours shift to saturated orange-red/brown around the burn; edges curl strongly and go black and glossy (melted coating, not matte char); white paper base visible on curled edges.
- **burned-photos__heat-damaged-snapshot-melt-front-colour-rings__flickr.jpg** (CC BY-NC-SA 2.0, Raymond Brigleb): Old colour snapshot partly destroyed by heat. The image layer on the left has melted/receded into a smooth translucent olive-brown 'plastic' area that has lost almost all image detail. The boundary is a sharp curved front with a bright yellow-orange fringe 1-3 mm wide and a dark line just inside it. Bottom-left: concentric rainbow rings (green/red/yellow) where a hot spot shifted the dyes, like a thin-film/heat ring. Reference for photo-paper burn: dye colour shift to orange/olive, glossy melt zone, and concentric colour rings around hot spots.
- **burned-photos__instant-film-heat-warp-bleached-blisters__flickr.jpg** (CC BY-NC-SA 2.0, Natasha Weissenborn): Two integral instant prints (Polaroid-type) that the photographer set on fire 'to see what happens'. Heat came from the top edge: the white plastic frame buckles into waves and its corners scorch brown; behind the clear window the image layer bubbles and separates into glossy pale-white/silvery blotches and ripple fronts running parallel to the heated edge, while the rest of the image shifts to a flat olive-ochre (left) or dark red-brown (right). No black char at all: instant film reacts to heat by melting, blistering, bleaching and buckling, not by charring. Reference for a 'burned instant photo' mode.
- **burned-photos__instant-print-heat-blisters-magenta-spots__flickr.jpg** (CC BY-NC 2.0, SUXSIEQ): Instant (Instax-type) print damaged by heat/burning (titled 'BURN'). Dozens of round blisters/spots 2-25 mm where the dye layers separated: each spot has a pink-magenta halo with a darker purple, dendritic (branching crack) centre. Along the top the image layer has receded in a scalloped wavy front, exposing a pale blue layer. Shows how heat on instant film gives saturated magenta/purple and cyan colour shifts and bubble-like circular defects rather than brown char.

### burn-holes (8)

- **burn-holes__burn-holes-in-colored-craft-paper__flickr.jpg** (CC BY-NC 2.0, Tessss): Several burnt-through holes (5-60 mm) in mauve/brown construction paper laid over pink fabric. Rims are thin black lines 0.5-1.5 mm, slightly fibrous; little or no brown halo because the paper is already dark; one hole has a curled black char flake sticking up. Shows burn-hole shapes: rounded blobs, merged lobes, teardrop shapes.
- **burn-holes__burning-paper-pile-ember-lines-grey-ash__commons.jpg** (CC BY-SA 3.0, Ainhoa91): High-resolution shot of a pile of crumpled paper burning outdoors. Left: yellow-orange flames. Right: sheets that have already burned keep their crumpled shape as silver-grey to off-white ash skins over black char, and thin glowing red-orange ember lines (0.5-2 mm, broken into dashes 2-20 mm long) run exactly along sheet edges and creases where the smoulder front is still active; isolated orange spark dots sit on the ash. Reference for an emissive ember rim (only on the very edge, dashed, red-orange core) and for ash albedo (light grey, slightly blue, far lighter than char).
- **burn-holes__curled-ash-remains-smoke__flickr.jpg** (CC BY-NC-SA 2.0, Lunna77): Remains of a burnt sheet on pavement: a curled, layered shell of black char and silvery-white ash flakes with a wisp of smoke; small white/grey ash crumbs scattered around (0.5-3 mm). Shows the 'curled charred bits' behaviour: char rolls into tight curls, ash surfaces are lighter and glossier than char, flakes break off.
- **burn-holes__glowing-embers-in-paper-ash__flickr.jpg** (CC BY-NC 2.0, Magalie L'Abbe): Crumpled paper burning in a fireplace: the burnt sheets turn into grey-black ash that keeps the crumpled shape, with thin glowing orange-red ember lines running along creases and edges (the smouldering front). Ash surface is silvery grey with a slight sheen; char underneath is black. Reference for ember glow colours (deep red -> orange) and grey ash appearance.
- **burn-holes__legal-pad-burn-hole-halo__flickr.jpg** (CC BY-NC-ND 2.0, Earl): Macro of a yellow ruled legal pad. A burn ate through the TOP sheet, exposing the unburnt sheet below (the lighter yellow area with continuous blue/red rules). The hole rim in the top sheet has no black char: just a 1-3 mm olive/yellow-green discoloured lip (the yellow dye shifting) and outside it a soft dark-brown scorch band 5-15 mm wide that fades into the paper; ruled lines stay visible through the light scorch and vanish in the dark part. A small separate pinhole (~5 mm) has burnt right through all layers (black). The sheet below only shows a few 2-4 mm brown pin-scorch dots and a faint brown glow where the burn touched it. Colored paper keeps its hue in the outer scorch zone (yellow -> olive/brown).
- **burn-holes__round-burn-hole-charred-flaps-soot-plume__flickr.jpg** (CC BY 2.0, Max Stanworth): Scanned sheet with a ~40 mm round burn-through hole. Charred black flaps/fragments remain hanging into the hole on one side; rim is a thin dark brown/black ring with brown halo that is wider on the side the flame came from; grey soot plume deposited in one direction (smoke direction). Good for burn-hole shape: near-round with a few bays, asymmetric halo.
- **burn-holes__smouldering-paper-ember-white-ash-macro__flickr.jpg** (CC BY 2.0, Andrew Magill): Macro of a smouldering cigarette tip (thin paper). Shows the full smoulder sequence on paper in one frame: intact white paper -> thin brown scorch ring (~1 mm) -> black char -> glowing red-orange ember visible in cracks -> pale grey/white ash flakes that curl outward and keep the paper's sheet form with fine crack networks. Reference for ember glow colour (saturated red, ~#ff2a10 core) only visible in crevices, and for ash = light, desaturated grey-white, curling flakes.
- **burn-holes__sunshine-recorder-card-scorch-trace__flickr.jpg** (CC BY-SA 2.0, Alan Sim): Campbell-Stokes sunshine-recorder card: focused sunlight scorched a dotted/dashed trace into dark green dyed card. Each burn is an elongated slot 2-15 mm with a pale tan core (the dye layer burnt away exposing light fibres) outlined by a thin darker brown rim; gaps where clouds interrupted. Reference for small controlled burn marks on coloured card: on dyed/coloured stock the burn shows LIGHTER than the surface (exposed core) with a brown outline, not a dark spot.

### macro-edge (8)

- **macro-edge__burn-slit-gradient-ash-rim__flickr.jpg** (CC BY-NC-ND 2.0, Earl): Macro of a burn opening in white paper: black void, a light grey, frosted ash rim 0.3-1 mm along the actual edge, then grey-black char, dark brown, mid brown with a distinctly orange/rust outer halo that fades to cream over ~3-8 mm. Crack/fissure lines in the char where brittle material split. Best single reference for the colour ramp: ash-grey -> black -> umber -> sienna/orange -> paper.
- **macro-edge__burnt-edge-with-smoke-soot-wisps__flickr.jpg** (CC BY 2.0, Max Stanworth): Scan of a sheet burnt along one side (front face). Grey wispy soot tendrils (1-5 mm wide filaments, 5-30 % darkening, curly/turbulent) are deposited over the surface where the smoke rolled across it; black char only where the flame dwelt (top-left lobe, ~10-25 mm), elsewhere the rim is a 0.5-2 mm dark-brown line with a 2-10 mm sepia halo; 3 small satellite through-holes (3-8 mm) sit 5-15 mm inside the edge, each with its own char ring. Same physical sheet as macro-edge__scanned-sheet-burnt-corner-soot-halo (that file is the mirrored reverse face): comparing the two shows that soot is deposited only on the face the smoke passed over, while brown scorch shows through on both faces. Suggests a separate one-sided 'soot' layer using curl-noise streaks.
- **macro-edge__charred-edge-ash-fringe-lifted__flickr.jpg** (CC BY-NC-ND 2.0, Earl): Excellent macro of a charred cardstock edge. Gradient from the edge inward: very thin silvery-grey ash fringe on the cut lip (sub-mm), dark chocolate/black-brown char band, warm brown, then a soft orange-tan halo fading into cream over several mm. The edge is irregular with lobes/bays 3-10 mm and lifts away from the sheet below, casting a shadow and revealing the pale paper underneath. Surface of char shows paper fibre grain.
- **macro-edge__crumpled-char-satin-sheen-grey-ash__commons.jpg** (CC BY 4.0, Vyacheslav Argenberg): Close-up of crumpled paper fully converted to char (replaces an earlier blurry ash photo). The char sheets are charcoal black with a pronounced satin/semi-gloss sheen on every convex fold (highlights read cool grey-blue), keep the original crumple geometry and crease lines, and are paper-thin with ragged torn-looking edges; in the centre, fully oxidised parts turn into a lighter grey-white matte ash with a fine crack network. Albedo/roughness reference: char L* ~10-20 with strong glossy highlights (roughness ~0.4-0.5), ash L* ~60-80 matte (roughness ~0.95).
- **macro-edge__rice-paper-wavy-cockled-rim__flickr.jpg** (CC BY 2.0, Debs (ò‿ó)♪): Very thin (rice) paper burnt at the edge, seen from low angle. The heat makes the thin sheet cockle and wave strongly (wavelength ~5-15 mm); the rim is a thin dark brown line (<1 mm) with a semi-translucent tan zone behind it. Shows that thin paper curls/waves much more than cardstock and the char band is narrower.
- **macro-edge__scanned-sheet-burnt-corner-soot-halo__flickr.jpg** (CC BY 2.0, Max Stanworth): Flat scan of a white sheet with a large burnt-away corner (this is the reverse face of the sheet in macro-edge__burnt-edge-with-smoke-soot-wisps, mirrored). Shows the macro shape of a burnt boundary: big lobes 20-80 mm, small scallops 2-5 mm, isolated small through-holes near the edge, and a wide sepia-brown scorch halo concentrated where the flame lingered (up to 40 mm, blotchy with darker umber clouds) but only 1-2 mm where the burn ran fast. Almost no grey soot on this face. Edge itself is a thin dark brown line, black only in the deepest lobe. Good for mask + scorch-distance-field design.
- **macro-edge__side-profile-curl-and-lift__flickr.jpg** (CC BY 2.0, Debs (ò‿ó)♪): Side/profile view of a burnt paper stack lying on a book: charred rims curl upward and separate into thin layers; brittle flakes stick up, dark brown inner surfaces visible. Use for edge-lift/curl displacement and the shadow a burnt edge casts (edges rise ~2-8 mm from the substrate).
- **macro-edge__thin-brown-char-rim-layered-sheets__flickr.jpg** (CC BY 2.0, Debs (ò‿ó)♪): Close-up of two stacked notebook sheets whose edges were singed with a flame. Outermost 1-3 mm is dark brown/umber char, irregular and slightly lumpy with small flakes standing up; just inside it a pale tan scorch band 2-6 mm wide; the scorch band ends in a crisp thin darker brown 'tide line' (the burn front) that follows the edge contour. Edge is lifted/curled a few mm off the surface. Shows how a light, quickly-extinguished burn looks: no black zone, mostly brown.

### parchment-craft (4)

- **parchment-craft__candle-soot-smoke-aging__flickr.jpg** (CC BY 2.0, Max Stanworth): Paper held over a candle flame without igniting: central brown scorch spot with grey soot smoke tendrils radiating outward in swirling filaments. This is the 'hold the paper above a candle to antique it' technique. Soot = neutral grey-black, filamentary; scorch = warm brown, soft-blobby.
- **parchment-craft__light-singe-thin-rim-soot__flickr.jpg** (CC BY 2.0, Max Stanworth): Sheet with one side singed lightly: edge is jagged/scalloped (bays 5-20 mm) with only a very thin dark brown rim (0.5-1.5 mm) and almost no inward scorch - typical of a quick burn that is immediately blown out. Grey soot wisps on the upper part of the sheet. Use as the 'controlled/skilled' low-intensity end of the burn parameter.
- **parchment-craft__tea-coffee-stain-mottling-scan__flickr.jpg** (CC BY 2.0, Kit Seaton): Flat scan of watercolour paper stained with tea/coffee (no burn). Shows the base layer that is usually combined with burnt edges: beige-khaki overall tint, blotchy darker clouds 10-60 mm with faint tide-line rims, a lighter zone where liquid pooled less, and the paper's tooth texture accentuated by pigment settling. Use for the procedural 'stain' layer under the burn mask.
- **parchment-craft__tea-stained-sheet-singed-edges__flickr.jpg** (CC BY 2.0, Liz M): Classic craft 'parchment': copy paper soaked in tea, crumpled/dried, edges torn then singed. Overall warm ivory-khaki tint with darker mottled tea blotches (5-40 mm, soft-edged, slightly darker rims); the torn-then-burnt edge has a thin continuous dark brown rim (0.5-1.5 mm) with a soft tan falloff, small bays every 10-30 mm. Sheet casts a soft shadow - slight lift. Target look for the 'pirate map / old parchment' preset.

---

## 5. Link-only references and videos

### Link-only references (copyrighted, or not openly licensed; not downloaded)

- **Alberto Burri, *Combustione* series (1950s-60s)**, burnt paper and plastic collages: the fine-art
  precedent for burnt-paper collage. Centre Pompidou:
  https://www.centrepompidou.fr/en/ressources/oeuvre/cByXao and Guggenheim teaching PDF:
  https://www.guggenheim.org/wp-content/uploads/2019/12/guggenheim-teaching-materials-alberto-burri.pdf.
  Look at how burnt holes are layered over backing sheets (2.5D).
- **Wolfgang Paalen, *Fumage*** (candle-smoke technique), MoMA: https://www.moma.org/collection/works/33314.
  Look at the soot-swirl patterns (our soot layer).
- **Steven Spazuk, soot/fire paintings** (living artist):
  https://mymodernmet.com/steven-spazuk-fire-painting. Look at controlled candle-soot deposits and their
  feathery edges.
- **Klassik Stiftung Weimar, restoration of the "ash books"** after the 2004 Anna Amalia fire:
  https://www.klassik-stiftung.de/en/herzogin-anna-amalia-bibliothek/projects/restoration-of-historic-prints/.
  Look at the double leaf with restored burnt edges (what heavy burns look like flattened).
- **Nick Tauro Jr., *Burn Diaries*** (photos manipulated with flame and heat gun, living artist):
  https://www.lomography.com/magazine/349234-burn-diaries-saguaro-photo-album-by-nicktaurojr. Look at
  bubbling, cracking and colour shifts on burnt prints. This is the best visual reference for burned
  photos.
- **PetaPixel, photos burned with gunpowder**:
  https://petapixel.com/2017/11/17/photographer-altered-photos-igniting-gunpowder/. Look at the pocked
  burn spots on photo paper, with halos and bubbling.
- **Chris McCaw, *Sunburn*** (paper negatives burned through by the focused sun):
  https://www.popphoto.com/news/2010/11/photographer-uses-sun-to-physically-burn-images/. Look at the clean
  burnt-through lines and solarised colour shifts.
- **Make:, "Pages of a Forbidden Tome"** (ammonium chloride + heat-gun controlled charring, coffee
  staining): https://makezine.com/projects/pages-of-a-forbidden-tome. Look at the step photos of
  crumbly, flaked char exactly where the solution was brushed.
- **Jan Vrsinsky, "burnt music"** on Flickr (CC BY-NC-SA, but it has a signature in the corner, so it was
  not downloaded). Search "burnt music Jan Vrsinsky" on flickr.com. Look at the heavy black char bands on
  printed sheet music, with black crumbs around them.
- **Wikimedia Commons, "Remains of a burnt letter of love"** (CC0; the download was rate-limited):
  https://commons.wikimedia.org/wiki/File:Remains_of_a_burnt_letter_of_love.jpg.
- **darkday, "Burnt Music"** (Flickr, CC BY 2.0, but it carries a "Burnt & Abandoned" watermark, so it was
  not kept): https://www.flickr.com/photos/99649389@N02/14968937029.
  - Look at a pile of fire-damaged sheet music and card covers.
  - Wide orange-brown heat ramps on cardboard.
  - Black stepped edges on stacked sheets.
  - Fire-retardant/sawdust debris.
- **More public-domain NARA burned-record photos** (1973 NPRC fire; same series as the three kept
  `burned-documents__nara-*` files, but near-duplicates or weaker, so not kept):
  - https://commons.wikimedia.org/wiki/File:Burned_records_with_blackened_portion_(2).jpg
  - https://commons.wikimedia.org/wiki/File:Burned_and_brittle_records_can_still_be_digitized_(1).jpg (same stack as the kept one, side view)
  - https://commons.wikimedia.org/wiki/File:Close_up_of_burned_document_with_mold_and_water_damage.jpg (orange scorch streak following a fold)
- **Wikimedia Commons, "Burning Paper.jpg"** and **"Burning of love"** (CC BY-SA). Not fetched, because
  upload.wikimedia.org returned HTTP 429 during the audit:
  - https://commons.wikimedia.org/wiki/File:Burning_Paper.jpg
  - https://commons.wikimedia.org/wiki/File:%22Burning_of_love_44c17d8f05e30034d4be2dbd7e85bdeb.jpg%22.jpg
- **Shader references:**
  - Godot 2D dissolve with burn edge: https://godotshaders.com/shader/2d-dissolve-with-burn-edge/
  - Flowmapped burn shader (glow band at 0.45, char band at 0.5):
    https://deepspacebanana.github.io/blog/shader/art/unreal%20engine/Flowmapped-Burn-Shader
  - Codrops three.js dissolve with particles:
    https://tympanus.net/codrops/2025/02/17/implementing-a-dissolve-effect-with-shaders-and-particles-in-three-js/

### Videos (not downloaded)

I could not play the videos, so there are no exact timestamps. Watch the whole of each one. They are short
craft clips.

| Video | What to watch |
|-------|---------------|
| "Tutorial: 2 ways to burn paper edges: very different end results": https://www.youtube.com/watch?v=MdF7UsHlCNk | Side-by-side comparison of two burn methods; compare rim width and soot. Directly informs the "skill/method" presets. |
| "Burning Paper Edges": https://www.youtube.com/watch?v=77vV3kz02cg | Quick burn for invitations, scrolls and tags. Watch how the flame is moved along the edge and blown out, and the resulting thin rim. |
| "Burning paper edges": https://www.youtube.com/watch?v=sIQRXeKPnjk | Burn-and-blow technique. Watch how far the front creeps after blowing, and the char vs. brown ratio. |
| "How to distress and create burnt looking edges in a junk journal": https://www.youtube.com/watch?v=IIHuIjv8mHM | Real burn vs. distressed look on junk-journal paper. |
| "Create easy burnt paper for mixed media art": https://www.youtube.com/watch?v=Jihj6_lCUGg | Burnt paper used as a collage element, very close to our use case. |
| "DIY - Magazine paper rose with burnt edges": https://www.youtube.com/watch?v=QZwyZ3ZsEAc | How **magazine paper** looks when burnt: colour shift of the print, coating behaviour. |
| "Creating Textured Paper with Burn Marks" (short): https://www.youtube.com/shorts/gz7b1m1yhwg | Burn marks and holes in the paper face, not only the edges. |
| "Create Your Own Burnt Paper Texture" (Photoshop texture shoot): https://m.youtube.com/watch?v=18tHEe-rzMI | A wet sponge controls how far the burn spreads; thicker paper burns slower. |
| "How Do I Distress Paper Edges": https://www.youtube.com/watch?v=EY9jxLSbQgc | The faux / ink-distress alternative. |
| Burning paper on green screen, 4K (free clips): https://www.youtube.com/watch?v=LUMjWpgy7p8 and https://www.youtube.com/watch?v=chgUYhlDrgc | **Burn-front animation** reference: the glowing line, the char appearing behind it, holes opening in the centre and merging. Use for the animated UI burn. |
| Epic Slow Mo, flash paper burning (free slow-motion footage): https://youtube.com/watch?v=sz3EKSYHWYE | Flame-front behaviour at high frame rate. |
| "The Burning Paper Effect in Unity VFX Graph": https://www.youtube.com/watch?v=fgJf-gNq-1k | Implementation walkthrough (dissolve + edge glow + particles). |

### Text sources used

- wikiHow, "Burn the Edges of a Piece of Paper" (mirror):
  https://kiwix.lema.org/wikihow_en_maxi_2023-03/Burn-the-Edges-of-a-Piece-of-Paper. Covers wetting the
  corner, the water line, and repeating passes.
- isma-scrapbooking, "How to antique edges": https://isma-scrapbooking.blogspot.com/2011/12/how-to-antique-edges-of-scrapbooking.html.
  A lighter pass gives a "slightly shaded look"; a full burn gives a heavily distressed look.
- embrace-serendipity, faux burnt-edges tutorial: https://embrace-serendipity.blogspot.com/2010/08/burnt-edges-tutorial.html.
  Uses ink, mist and a heat gun; the edges curl more the closer the heat gun is.
- Propnomicon, "Burn baby burn": https://propnomicon.blogspot.com/2016/02/burn-baby-burn.html. A prop
  maker's argument that burnt edges are a movie-pirate-map convention, and why real old documents darken at
  the edges.
- Paper and cellulose thermal degradation: dehydration from ~220 C, depolymerisation from ~280 C, paper
  auto-ignition 218-246 C, filter-paper flame spread gives a "black char - yellow - white" gradient (USDA
  FPL report https://research.fs.usda.gov/download/treesearch/50136.pdf). Magazine ash content runs from
  8-12 % (light coating) to 25-30 % (heavy coating), per patent literature.

---

## 6. Open questions for the user

1. **Burn realism vs. cleanliness:** real burns leave grey soot smears and ash crumbs. Should these be on
   by default (more authentic), or off by default so the card stays "clean" while the edge still looks
   burnt?
2. **Debris in the glue:** should burnt pieces automatically scatter a few char crumbs onto the layer
   below?
3. **Printed content in the char zone:** keep a faint "ghost" of the photo or text in the black/ash zone
   (realistic), or turn it fully black?
4. **Tool model:** should Burn always follow the cut outline automatically, or do you also want a
   **flame brush** to paint where the flame touched, including burn holes and scorch spots in the middle of
   a piece?
5. **Faux burn:** do you want a separate "fake burn" (ink-distressed, no char) option for a kindergarten
   or scrapbook feel?
6. **Embers and animation:** is a glowing smouldering edge welcome? For example as a UI hover effect, an
   animated burn when deleting a layer, or a "still smouldering" card style.
7. **Burned photos:** should photo layers get their own burn mode (bubbles, glossy melted char,
   orange/magenta colour shift), or use the same paper burn? There are only 4 openly licensed references
   for this, so the burned-photos subtopic is still the thinnest. One of the 4 has graphic lettering over
   it. If you can shoot one or two macro photos of a burnt glossy print, that would be the most valuable
   extra reference.
8. **Physical scale:** what print size and DPI will the cards use (A5 or A6 at 300 dpi)? All edge widths
   above are in mm and need a px/mm mapping.
9. **Burn speed vs. skill:** real burns differ mostly by *how fast* the flame moved:
   - a quick singe gives a thin umber rim and a tide line;
   - a slow burn gives a wide amber-orange ramp and a thick black crust.

   Should "burn speed / intensity" be its own slider next to "skill", or should skill drive both?
10. **Instant-photo burn:** Polaroid/Instax-style pieces do not char. They blister, bleach and buckle. Do you
    want a separate "instant photo" material, or is one "glossy photo" burn mode enough?

---

## 7. Audit log (quality pass)

- Every image file was checked: valid JPEG magic bytes, size > 15 KB, and opened visually.
- **Deleted (2):**
  - `burned-books__burnt-book-page-fragment-street__flickr.jpg`: only 600 px, with a heavy vignette and colour
    filter, so edge detail was poor.
  - `macro-edge__paper-ash-surface-texture__flickr.jpg`: blurry with shallow depth of field and ambiguous
    content. It was replaced by a sharp char/ash close-up.
- **Added (7):**
  - three public-domain NARA burned-record photos (orange ramp, stepped char layers, char shards);
  - a burning paper pile with dashed ember lines;
  - a crumpled char close-up with satin sheen;
  - burned instant film (no char, blisters, buckled frame);
  - a natural-colour burnt newspaper.
- **Kept with caveats:**
  - `burned-photos__burning-photo-prints-emulsion-bubbles` has decorative lettering over the top and bottom
    bands. Only the central band is useful.
  - `burned-documents__burnt-newspaper-gradient-hdr` is HDR tone-mapped.
  - `burned-books__museum-burnt-book-scorch-stains` has glass reflections.
  - `burned-books__burning-book-page-flame-front` is mostly flame.
- **Noted pair:** `macro-edge__burnt-edge-with-smoke-soot-wisps` and `macro-edge__scanned-sheet-burnt-corner-soot-halo`
  are the two faces of one sheet. They were kept on purpose, because together they show that soot is one-sided.
- **Source limits during the audit:**
  - The Openverse anonymous quota was exhausted (HTTP 429, Retry-After about 23 h).
  - The Unsplash endpoint returned 401.
  - Wikimedia originals returned 429.
  - New images therefore came from the Commons API thumbnails and from Flickr's CC-filtered search pages.
  - Burned photos and parchment craft remain the thinnest subtopics (4 each).
