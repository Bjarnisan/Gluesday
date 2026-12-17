# 02 - X-Acto / craft knife cuts: reference notes

Folder: `C:\Source\ChristmasCardCreator\references\02-knife-cuts`
**52 images**, all viewed during the quality audit (2026-12-17). Licences and sources for each image are in `manifest.json`.

| Source | Images | Licences |
|---|---|---|
| Flickr | 35 | CC BY / BY-SA / BY-NC / BY-NC-SA / BY-ND / BY-NC-ND / PDM |
| Unsplash | 13 | Unsplash License |
| Wikimedia Commons | 4 | Public domain / CC BY / CC BY-SA |

| Subtopic | Images |
|---|---|
| X-Acto / hobby knife cuts, macro | 7 |
| Overcuts, slips, cutting mats | 4 (plus slips and overcuts visible in 4 knife-macro images) |
| Cut cardboard and thick card | 5 |
| Intricate papercutting: papercut 6, jianzhi 3, kirigami 3, wycinanki 5 | 17 |
| Mat-board bevel cuts | 4 |
| Die-cut and plotter (comparison) | 4 |
| Laser-cut (comparison) | 5 |
| Layered cut-out figures with shadows | 6 |

Many Flickr images are **NC/ND**. That is fine for private visual research. Do not ship them inside the app or use them as textures (see open questions).

All measurements are in **mm at print scale**. At 300 dpi, 1 mm is about 11.8 px; at 150 dpi it is about 5.9 px. Values come from the photos plus the craft and lab sources in section 5; those marked *(obs)* were measured or estimated while viewing the images in this folder, using known object sizes for scale (grid squares of 10 mm, X-Acto #11 blade of about 38 mm, 4-ply mat of about 1.5 mm). Treat all of them as starting values to tune.

---

## 1. Visual characteristics by subtopic (quantitative)

### 1a. Knife cuts on paper and cardstock, macro view
Files: `knife-macro__*`, `cutting-mat__cut-numbers-on-mat__flickr.jpg`, `papercut__black-papercut-edge-tilted__flickr.jpg`, `papercut__paper-branch-cutouts-on-table__unsplash.jpg`

| Trait | Typical value | Notes |
|---|---|---|
| Paper thickness | 80-120 gsm copy paper ~0.10 mm; 200-300 gsm cardstock 0.25-0.35 mm | Edge wall height |
| Wall angle | 85-95 deg with a vertical blade; 60-80 deg when the blade leans | A leaning blade makes a slight bevel, so the core shows on one side. `scalpel-grip-cutting-brain-stencil`: the blade is held at **30-45 deg to the paper surface**, but the cutting edge is still close to vertical in cross-section *(obs)*. |
| Edge straightness, sharp blade and ruler | deviation < 0.05 mm | Essentially a perfect line with a 1 px highlight on the lit side |
| Edge wander, freehand | 0.05-0.3 mm amplitude, 10-40 mm wavelength | Low-frequency wobble |
| **Curve faceting** | novice 3-10 mm straight segments with 5-20 deg kinks; intermediate 1-4 mm; expert < 1 mm (invisible) | *(obs)* The `paper-branch-cutouts` and `craft-knife-cutting-red-paper` thorn branch is made **entirely of straight facets 5-20 mm long**, so a "stylised faceted" look is a legitimate artistic style, not only low skill. The `owl-papercut` has 1-4 mm facets on organic shapes. |
| **Spikes where cuts meet** | needle points with a 0.5-1.5 mm base, 5-40 mm long | *(obs)* Thorns in `craft-knife-cutting-red-paper` and `red-cut-paper-thorns-closeup`. Acute tips stay sharp and do not round over. |
| Start/stop steps | 0.05-0.3 mm sideways step every 20-80 mm of path | Where the cutter lifts or rotates the sheet |
| White core band (coloured or printed stock) | 0.1-0.3 mm | *(obs)* Visible as a crisp light line on navy card in `popup-card-rickshaw`, on patterned paper in `cricut-layered-paper-flower` and on red overlaps in `santa-hat`. Seen top-down it only shows where the wall leans toward the camera. |
| White margin left around printed motifs | 0-3 mm, uneven | *(obs)* `handcut-letters-christmas-card` uses **an oval cut around each letter**, which simplifies the contour (novice). `handcut-dogs-on-card` follows the ink outline with 0-0.5 mm of white showing (intermediate). |
| Fibre fuzz on the edge | sharp blade ~0; dull blade 0.05-0.3 mm whiskers | *(obs)* `cut-numbers-on-mat` shows one 2-3 mm fibre whisker on the "3" and fuzzy segments of 0.1-0.3 mm on copy paper; bright white fibres read against the dark mat. |
| Shavings at the blade tip | curls 0.2-1 mm | `xacto-tip-on-paper`; the paper surface is also pushed down into a 0.1-0.2 mm kerf trough next to the blade |
| Handmade / fibrous paper | edge looks deckled, with 0.2-0.5 mm fibre fringes | `black-papercut-edge-tilted`: thick black handmade paper, so fibres show grey on black |

### 1b. Overcuts, double cuts, slips, cutting mats
Files: `cutting-mat__*`, `knife-macro__snap-knife-heart-on-mat__flickr.jpg`, `knife-macro__craft-knife-cutting-red-paper__unsplash.jpg`, `knife-macro__cutting-letter-stencil__flickr.jpg`, `matboard__double-bevel-cut-foam-core__flickr.jpg`

| Defect | Geometry | Where it shows |
|---|---|---|
| **Overcut** (cut runs past the corner) | Straight slit 0.5-3 mm long (novice up to 5 mm), 0.03-0.1 mm wide, continuing the edge direction | Only visible where the **kept material** has a reflex (concave) corner. For a window or stencil that means every hole corner (`cutting-letter-stencil`). For a cut-out figure it means the inside corners of the piece. |
| **Undercut** (cuts do not meet) | A torn bridge at the corner: fibrous nub or flap 0.2-1 mm, sometimes a small lifted tear | When the piece is pulled out; on either piece |
| **Double cut** (second pass misses the groove) | Parallel offset 0.1-0.5 mm, creating a hair-thin sliver that is partly attached and often curled up | Long straight cuts and curves |
| **Ruler slip** | Straight score 5-40 mm running into the piece at a shallow angle, not through the paper | *(obs)* `snap-knife-heart-on-mat` shows two parallel scores about 30-40 mm long, 3-4 mm apart, starting at the ruler edge |
| **Blade entry/exit marks** | Small dark slits 3-10 mm around a shape | *(obs)* About a dozen scattered slits in the red sheet around the motif in `craft-knife-cutting-red-paper` |
| Spiky offcut slivers | Thin triangles 0.3-1 mm wide and 5-30 mm long, left from acute corners | `offcuts-and-ruler-on-green-mat`, `craft-knife-cutting-red-paper` (patterned triangles on the mat) |
| Cutting mat | Green/grey/black PVC with a grid (10 mm minor, 50 mm major lines, 45/60 deg guides). Knife grooves are 5-50 mm long, mostly along 0/90/45 deg, and dust and fibres sit in them. | *(obs)* Colours: green mat about `#2f6b52` with white lines about 1 mm wide (`green-grid-mat-texture`); dark slate `#3a4446` with orange lines (`worn-mat-score-grooves`). Worn mats show 10-30 grooves per 10x10 cm cell near the grid lines, plus 20-50 lint specks per cell. Textured mats (`cut-numbers-on-mat`) have a pebbled surface with 1-2 mm bumps. Ink and glue stains are 5-20 mm blobs. |

Overcut rates by skill: visible at a reflex corner in roughly 60% of cases (novice), 25% (intermediate) and under 5% (expert, who burnishes slits closed). These are estimates.

### 1c. Cut cardboard and thick card
Files: `cardboard__*`, `matboard__double-bevel-cut-foam-core__flickr.jpg`

| Board | Thickness | Edge look |
|---|---|---|
| E-flute corrugated | ~1.6 mm, flute pitch ~3.4 mm | Fine sine ribbon between two kraft liners |
| B-flute | ~3.2 mm, pitch ~6.5 mm | |
| C-flute | ~4.0 mm, pitch ~7.8 mm | Most common box board. *(obs)* In `corrugated-contour-model-closeup` the cut flute ribbon reads as **bright rounded crests and dark gaps**, with a luminance contrast of about 0.5 under side light. The medium is lighter (`#d9b98c`) than the liner faces (`#a8703a`), and crests carry 0.2-0.5 mm fibre fuzz. |
| Double wall (BC) | ~7 mm | Two ribbons |
| Corrugated cut artefacts | | *(obs)* In `corrugated-stack-edges` the flutes lean into asymmetric "shark-fin" arches where the blade dragged, liners split and lift 0.2-0.5 mm, and lint lines the liner edges. In `single-wall-cross-section` liners are ~0.3 mm, the medium ~0.2 mm, and stray fibres 1-3 mm long stick out of the cut. |
| Greyboard / chipboard | 1-3 mm, solid | Wall shows lamination stripes and vertical drag striations. The top edge is rounded or compressed by 0.1-0.3 mm. A multi-pass cut leaves 1-3 visible steps on the wall. *(obs)* `grey-board-tubes-and-strips`: grey coat `#707274` (dark variant `#4b545a`) over a kraft core `#c9a77a`; the core band shows on every cut edge and is ragged on curved cuts. |
| Foam board | 3-5 mm | Two 0.2 mm paper liners plus a grainy foam core. A dull blade tears the foam into a lumpy wall. `double-bevel-cut-foam-core`: a V-groove about 3 mm wide with a grainy grey foam wall and a crisp black liner lip. |
| White card models | 1-3 mm | *(obs)* `white-card-model-arches`: under side light the wall is brighter than the face, a laminated seam line shows on the top edge, and cast shadows are hard with almost no penumbra in direct sun. |

Cutting thick board takes 3-4 light passes (greyboard forum and craft sources), so step lines on the wall are the norm, not the exception.

### 1d. Intricate papercutting (papercut, kirigami, jianzhi, wycinanki)
Files: `papercut__*`, `jianzhi__*`, `kirigami__*`, `wycinanki__*`

| Trait | Value |
|---|---|
| Minimum line or bridge width | Expert 0.3-0.5 mm (`jianzhi__black-crane-scan`, `papercut__amsterdam-marriage-papercut-1750`). Intermediate 0.5-2 mm (`knife-macro__owl-papercut-with-xacto-on-mat`) *(obs)*. Hobbyist 0.8-1.5 mm (`papercut__flowers-held-up`, stems ~1 mm). **Beginner 2-6 mm** (`wycinanki__workshop-beginner-cuts-on-colour`) *(obs)*. |
| Ties holding islands | One every 10-40 mm of contour; every island must connect (single-sheet constraint) |
| Jianzhi vocabulary | Sawtooth "teeth" 1-2 mm deep; crescent (moon) cuts 2-5 mm; punched dots; scrolls. Usually red (`#d8231d` *(obs)*), 30-60 gsm, 20-40% translucent against light. *(obs)* `red-chinese-papercut` is glued flat with fine wrinkles and a faint sheen on the thin paper. `fu-papercut-in-window` has a scalloped rim with a ~3-4 mm radius. |
| Kurpie wycinanki | Single colour, symmetric (folded 2/4/8x), cut with sheep shears; fringed "fir" edges |
| Lowicz wycinanki | Multicolour, 2-10 glued layers, each layer smaller; glossy paper ~80 gsm. *(obs)* `lowicz-layered-flowers-rooster` and `lowicz-kurpie-plate-1924`: layers are offset by 1-4 mm with **no visible shadow** when glued flat, so depth comes only from colour stacking. Edges of the fringed "feather" cuts are 0.5-1 mm comb teeth. |
| Scissor vs knife (wycinanki) | `scissor-cut-in-progress`: scissor cuts give long smooth curves and rounded inside corners, while knife cuts give straight facets and sharp inside corners. Useful as a sanity check for the cut-tool switch. |
| Dutch/European papercut | Knife-cut silhouettes plus **scored (not through) detail lines** inside shapes (1750 marriage piece). *(obs)* The 1750 piece also has sawtooth borders with ~1 mm teeth and brown foxing spots 5-20 mm across. |
| Kirigami / pop-up | Cuts plus 90 deg folds; card thickness 0.25-0.35 mm visible at folds. *(obs)* `labyrinth-popup`: the card edge reads as a 1-2 px bright line on top of each wall, and AO darkens cavity floors to about 40-55% of face brightness. `red-white-popup-building`: the red backing shows through every slot. |
| Paper behaviour | Thin stems bend and lift 0.5-3 mm off the backing, and cut points curl up slightly. *(obs)* `black-papercut-held-up` shows a thin sheet that sags in a gentle arc when held. `lattice-sculpture` shows strips twisting out of plane. |

### 1e. Mat-board bevel cuts, plus die-cut, plotter and laser-cut for comparison
Files: `matboard__*`, `die-cut__*`, `laser-cut__*`

| Cutter | Edge signature |
|---|---|
| Mat-board bevel (45 deg) | 4-ply is ~1.4-1.5 mm thick, so the bevel shows ~1.5 mm wide on the face; 8-ply is ~3 mm. The bevel exposes the **core colour** (white or cream; black and colour cores exist). *(obs)* `double-mat-white-core-bevel-corner`: the off-white core band (`#ece7d8`) is **1.2-1.6 mm**, uniform in width and parallel to the opening. It is slightly brighter on the side facing the light, and the mitred corners are clean. The face paper has a felt-like tooth with sparse white fibre specks. `museum-sink-mat-windows`: a straight-cut (non-bevel) window wall reads as a darker ~1.5 mm band on the shadow side. Overcut: a 1-3 mm slit past the window corner on the face. Undercut: the corner is not freed and leaves torn fibres. |
| Die-cut | Perfectly repeatable and smooth with no facets. The top edge is slightly rounded or burnished by the steel rule (0.05-0.1 mm), and inner corners have a radius of ~0.2-0.5 mm. Small **nicks/ties** 0.3-0.5 mm on the perimeter where the piece was held in the matrix. The white core line is crisp. *(obs)* `vintage-standup-cat-advert`: the die follows the printed contour with a 0-1 mm margin, with rounded concave corners at the ears and paws. `book-page-leaves-big-shot`: thin text paper shows small feathered nicks at sharp inner points and curls slightly after cutting. `santa-hat`: scalloped die edge with a 3-5 mm wavelength. |
| Plotter (Cricut/Silhouette) | Drag knife. *(obs)* `cricut-layered-paper-flower`: clean edges at normal viewing scale and a crisp white core on printed paper; no corner hooks are visible at this scale. Swivel "hook" artefacts at sharp corners and tearing on fine details (< 1 mm) are reported on forums and are a close-up-only effect. |
| Laser-cut | Kerf 0.1-0.2 mm. **Brown scorched wall** about 0.05-0.3 mm wide seen from an angle (tan to dark brown; kraft goes darker). **Soot halo** on the laser-facing side: a 0.5-3 mm brown-grey haze fading with distance, strongest at dense details. The back side is clean, corners are perfectly sharp at beam radius (~0.05 mm), and edges are dust-free and not swollen. *(obs)* `single-paper-cube`: wall `#b08a5a` to `#7a5a3a`, and finger joints read as a dotted brown line. `kraft-circle-pattern`: every cut on kraft reads as a dark `#3a2a1a` outline 0.2-0.3 mm wide. `layered-white-card`: deep stacks show warm beige-brown walls. `christmas-tree-card`: no visible scorch on white card at normal viewing distance. |

### 1f. Cut-out figures standing in layers, with shadows
Files: `layered-figures__*`, `kirigami__*`, `laser-cut__popup-card-rickshaw__unsplash.jpg`

| Trait | Value |
|---|---|
| Layer separation | Glued flat 0-0.2 mm; foam pads 1-3 mm; shadow box or lantern 5-15 mm per layer |
| Cast shadow offset | separation x tan(light angle from normal); typically 0.5-6 mm |
| Penumbra (soft shadow width) | about separation x 0.2-0.5 for room light, softer with distance; almost zero in direct sun (`white-card-model-arches`, `popup-card-rickshaw`) |
| Shadow opacity | 0.2-0.5 for white paper under diffuse light; contact shadow 0.2-1 mm with opacity 0.4-0.7. *(obs)* `stacked-colored-paper-corners`: a flat stack shows only a 1-2 px dark contact line under each upper sheet edge. |
| Edge highlight | Paper edges facing the light get a 1-2 px bright rim (especially white card on a dark background) |
| Lift of thin parts | *(obs)* `handcut-dogs-on-card`: thin legs and tails lift 0.5-1 mm off the card and cast soft shadows, while bodies stay flat. `red-cut-paper-thorns-closeup`: foil spikes catch long specular streaks next to matte mottled red paper. |
| Back-lit cut-outs | Openings glow and thin paper turns warm and translucent (`deer-papercut-lantern-box`, `jianzhi__fu-papercut-in-window`) |

---

## 2. How the look varies with skill and material

| | Novice / child | Intermediate | Expert | Machine (die/laser/plotter) |
|---|---|---|---|---|
| Curve facets | 3-10 mm, visible kinks | 1-4 mm | invisible | none |
| Edge wander | 0.2-0.5 mm | 0.1-0.2 mm | < 0.05 mm | 0 |
| Overcut probability at reflex corners | 50-80% | 20-30% | < 5% | 0 (plotter may show swivel hooks) |
| Overcut length | 1-5 mm | 0.5-2 mm | < 0.5 mm, burnished | - |
| Undercut tears | frequent, 0.5-1 mm | occasional, 0.2-0.5 mm | rare | ties/nicks instead (die) |
| Double-cut slivers | frequent | occasional | none | none |
| Ruler slips | 1 per 10-20 straight cuts | rare | none | none |
| Margin around printed motifs | 1-3 mm, often a simplified oval or box around the motif | 0-1 mm, follows the outline | flush | flush |
| Minimum detail / bridge width | 2-6 mm | 0.5-2 mm | 0.3 mm | 0.1-0.2 mm |
| Small holes (letter counters) | skipped or squarish | lumpy | clean | perfect |
| Symmetry (folded cuts) | visible 0.5-2 mm mismatches between folds | small mismatches | exact | exact |
| Reference images | `cut-numbers-on-mat`, `handcut-letters-christmas-card`, `workshop-beginner-cuts-on-colour` | `owl-papercut-with-xacto-on-mat`, `handcut-dogs-on-card`, `cutting-letter-stencil` | `black-crane-scan`, `amsterdam-marriage-papercut-1750`, `flowers-held-up` | `christmas-tree-card`, `santa-hat`, `cricut-layered-paper-flower` |

**Material modifiers**
- **Thin paper (copy or origami)** tears easily. Undercuts produce longer tears, fuzz is low, and points curl.
- **Coloured cardstock with a white core** shows a white edge line. Surface-dyed or printed stock shows it more than through-dyed stock.
- **Vanilla/bright-white cardstock** "fuzzes" even with a new blade (a known complaint on splitcoaststampers). Use a higher fuzz parameter.
- **Handmade or kozo paper** has long fibres, so cut edges look fibrous and almost feathered (`papercut__black-papercut-edge-tilted`).
- **Glossy or coated paper** gives clean edges, can crack at folds, and shows a strong white core.
- **Book or newspaper paper** is thin and slightly yellow; die and knife cuts nick at sharp inner points (`book-page-leaves-big-shot`).
- **Corrugated and greyboard** need multi-pass cutting, show crushed edges, and display their internal structure on the wall.
- **Mat board** shows a wide (1.2-3 mm) core band on 45 deg bevels; the face has a felt-like tooth.
- **Blade dullness** (0 = new, 1 = dull) is a separate slider from skill. It drives fuzz, tearing and crushed edges.

---

## 3. WebGL / procedural implementation hints

1. **Use vector paths as the source of truth.** Every cut piece is a polygon set, either from AI selection via marching squares or from a font outline. The *intended* path is idealised. The *executed* path is generated per piece from a seed and saved with the project so it stays deterministic.
2. **Generate the executed path:**
   - Simplify (Douglas-Peucker) with a tolerance tied to skill, then resample curves into straight facets of length `L_facet`.
   - Add low-frequency wander: 1D simplex noise along arc length with amplitude `A_wander` and wavelength 10-40 mm.
   - Add high-frequency jitter of 0.01-0.05 mm.
   - Insert start/stop steps every 20-80 mm. A step is a small lateral offset with a short overlapping tail.
   - **Novice contour simplification:** at the lowest skill, replace the outline with its offset hull (convex hull, or an oval or box around the motif) plus 1-3 mm margin, as in `handcut-letters-christmas-card`.
   - **Keep acute tips sharp:** do not smooth corners below ~30 deg; knife cuts make needle spikes (`red-cut-paper-thorns-closeup`).
3. **Overcut and undercut decals.** Detect corners with a turn angle above ~30 deg.
   - For corners that are reflex on the kept material, add an overcut slit (a line decal 0.5-5 mm long along the incoming or outgoing edge direction) with probability `p_overcut`. Render it as a dark hairline with a 1 px light lip on the lit side.
   - For the other corners, add an undercut tear with probability `p_undercut`. Model it as a fibrous flap: a small noisy polygon plus fibre alpha.
   - Window/stencil and passe-partout cuts use the same rule, so the slits land on the frame.
   - Optional **entry marks**: scatter 3-10 mm dark slits on the *waste* sheet near the motif. These only matter if the parent sheet (stencil or window) stays visible.
4. **Use an SDF of each piece mask** (jump-flood in WebGL2, or CPU on export). It gives:
   - an edge-normal estimate for rim lighting: `dot(grad(sdf), lightDir2D)`;
   - the white core band: `mix(core, face, smoothstep(0, w_core, d))`, applied only on the edges whose wall faces the camera, using the tilt and parallax offset. For a flat top-down card, make the core visible on **random runs of 5-30 mm of contour** (blade-tilt noise) rather than all around;
   - fuzz: perturb the alpha threshold within 0.05-0.3 mm using anisotropic fibre noise (stretched along the edge tangent), scaled by `blade_dullness`. Add rare long whiskers (1-3 mm, about 1 per 50-100 mm of contour on soft paper, as in `cut-numbers-on-mat`);
   - compressed-edge darkening and normal rounding within 0.1-0.3 mm for greyboard and corrugated.
5. **Thickness and walls.** Fake extrusion by sampling the mask offset by `thickness x view_tilt` and shading the exposed wall strip with a material **edge-profile texture** indexed by arc length u and depth v. Profiles:
   - paper/card: core colour;
   - corrugated: a sine flute pattern with the pitch from the table, crest luminance contrast ~0.5, and the medium lighter than the liners;
   - greyboard: lamination stripes plus vertical striations, with a kraft core `#c9a77a` under a grey coat;
   - foam board: liner plus grainy foam;
   - laser: brown gradient.
6. **Laser preset.** Wall colour brown (~`#7a5a3a` to `#b08a5a`; kraft ~`#3a2a1a`). Top-face soot = `exp(-d / r_halo)`, with `r_halo` 0.5-3 mm and alpha 0.1-0.3, multiplied by local cut density (blur the mask edges and accumulate). No fuzz. Corners exact. Keep scorch faint on white card (`christmas-tree-card` shows none at normal distance).
7. **Die preset.** Rounded inner corners: offset the path by -r then +r. Add 1-4 nicks per piece: small 0.3-0.5 mm notches with torn fibre. Add a slight bright bevel highlight from the burnished top edge. A scallop/wave edge option (wavelength 3-5 mm) covers "decorative die" shapes like the Santa-hat fur.
8. **Mat-board preset.** Inset the window polygon by `bevel_w = thickness` (1.5 mm for 4-ply) to make the bevel face. Shade it with the core colour (`#ece7d8` default) and a 45 deg normal (Lambert, so the side facing the light is brighter), and add a fibrous noise texture. Mitre the corners cleanly and apply the overcut rule at the window corners.
9. **Layer shadows.** Each layer has a height. Shadow = the mask blurred with a separable Gaussian or dual-Kawase, with radius proportional to height x light size, offset proportional to height x light direction, and opacity 0.2-0.5. Add a tight contact shadow (blur 0.3 mm) for glued layers. Add a small lift and curl for thin pointy parts (width < 3 mm) using a normal-map warp near tips; they lift 0.5-1 mm (`handcut-dogs-on-card`).
10. **Cutting mat** (optional UI or background). Procedural grid (10 mm minor, 50 mm major, white or orange lines about 1 mm wide) plus Poisson-scattered scratch segments. Align scratches to 0/90/45 deg with random length 5-50 mm, a darker groove centre and a lighter lip, and densest near grid lines. Add 20-50 dust and fibre specks per 10x10 cm cell and occasional 5-20 mm ink and glue blobs.
11. **Cut-out letters (fonts).** Apply an outline offset `margin(skill)` around each glyph, with faceting and wobble. Novice: drop small counters (fill holes under ~2 mm), square off tight curves, or cut a simple oval around the whole letter. Each letter gets its own seed so letters differ.
12. **Scored (not cut) lines.** Some papercuts and the 1750 Dutch piece have incised details. Render them as a thin dark groove with a light lip and no alpha cut. This doubles as the "ruler slip" decal.
13. **Scissor vs knife switch.** Knife: straight facets, sharp inside corners, overcuts. Scissors: long smooth arcs, inside corners rounded or slightly notched where the blades restarted, no overcuts (`wycinanki__scissor-cut-in-progress`). Share the same path pipeline and change only the facet and corner models.
14. Keep all parameters in **mm** and convert with the document DPI, so the look stays consistent between preview and export.

---

## 4. Image index (52 files)

| File | What to look at |
|---|---|
| `cardboard__corrugated-contour-model-closeup__flickr.jpg` | Knife-cut C-flute strips; flute ribbon on every edge; strong side light |
| `cardboard__corrugated-stack-edges__flickr.jpg` | Edge-on macro of a corrugated stack; leaning "shark-fin" flutes, split liners, lint |
| `cardboard__single-wall-cross-section__flickr.jpg` | Back-lit flute profile for an edge texture; stray fibres |
| `cardboard__grey-board-tubes-and-strips__unsplash.jpg` | Greyboard: kraft core band, lamination, rounded tops |
| `cardboard__white-card-model-arches__unsplash.jpg` | Thick white card cuts, seam line on top, hard shadows |
| `cutting-mat__worn-mat-score-grooves__flickr.jpg` | Best mat-groove texture reference (density, lint) |
| `cutting-mat__green-grid-mat-texture__unsplash.jpg` | Green grid mat with scratches, ink and glue stains |
| `cutting-mat__offcuts-and-ruler-on-green-mat__unsplash.jpg` | Offcut slivers, steel ruler, diagonal knife scores |
| `cutting-mat__cut-numbers-on-mat__flickr.jpg` | Tiny hand-cut numbers: novice facets, fibre whisker, pebbled mat |
| `die-cut__santa-hat-cardstock-pieces__unsplash.jpg` | Die-cut red/white cardstock, core line, scalloped die edge |
| `die-cut__vintage-standup-cat-advert__flickr.jpg` | Antique die-cut printed stand-up; die follows print with ~0-1 mm margin |
| `die-cut__book-page-leaves-big-shot__flickr.jpg` | Die-cut book-page leaves on a Big Shot plate; nicks, curl |
| `die-cut__cricut-layered-paper-flower__flickr.jpg` | Plotter-cut patterned papers: white core lines, inked edges, layer offsets |
| `jianzhi__red-chinese-papercut__flickr.jpg` | Jianzhi motifs: sawtooth, crescents, glued-flat wrinkles |
| `jianzhi__black-crane-scan__flickr.jpg` | Expert minimum line width (~0.3-0.5 mm) |
| `jianzhi__fu-papercut-in-window__unsplash.jpg` | Back-lit red papercut on glass, scalloped rim |
| `kirigami__labyrinth-popup__flickr.jpg` | Cut-and-fold surface, thin bright edge lines, AO in cavities |
| `kirigami__red-white-popup-building__flickr.jpg` | Pop-up architecture, red backing through slots |
| `kirigami__lattice-sculpture__flickr.jpg` | Cut lattice flexing and twisting in 3D |
| `knife-macro__xacto-tip-on-paper__flickr.jpg` | Blade tip, fibre shavings and kerf trough, macro |
| `knife-macro__craft-knife-cutting-red-paper__unsplash.jpg` | Entry/overcut slits in a red sheet; faceted thorn branch |
| `knife-macro__hands-cutting-red-papercut-on-mat__unsplash.jpg` | Work in progress: knife in hand, slivers, spikes |
| `knife-macro__snap-knife-heart-on-mat__flickr.jpg` | Two ruler-slip score lines into a red heart |
| `knife-macro__cutting-letter-stencil__flickr.jpg` | Hand-cut stencil letters: wobbly straights, overcut corners |
| `knife-macro__owl-papercut-with-xacto-on-mat__flickr.jpg` | Intermediate hand papercut: 1-4 mm facets, 0.5-2 mm bridges, spikes |
| `knife-macro__scalpel-grip-cutting-brain-stencil__flickr.jpg` | Knife grip and blade angle; islands removed mid-cut |
| `laser-cut__christmas-tree-card__flickr.jpg` | Commercial laser-cut Christmas card lace; no visible scorch on white |
| `laser-cut__kraft-circle-pattern__flickr.jpg` | Laser kraft: dark scorched outline on every cut |
| `laser-cut__layered-white-card__flickr.jpg` | Laser layers with warm brownish walls |
| `laser-cut__single-paper-cube__commons.jpg` | Clearest laser scorch on paper finger joints |
| `laser-cut__popup-card-rickshaw__unsplash.jpg` | Machine-cut pop-up; white core on navy card; hard shadows |
| `layered-figures__deer-papercut-lantern-box__unsplash.jpg` | Christmas shadow box with layered figures, back-light |
| `layered-figures__handcut-letters-christmas-card__flickr.jpg` | Novice: oval cut around each printed letter, glued on a card |
| `layered-figures__handcut-dogs-on-card__flickr.jpg` | Hand-cut drawn figures glued on card; legs lift and cast shadows |
| `layered-figures__red-cut-paper-thorns-closeup__unsplash.jpg` | Overlapping faceted layers, foil specular, thin shadows |
| `layered-figures__stacked-colored-paper-corners__unsplash.jpg` | Stacked edges, 1-2 px contact lines, paper tooth |
| `layered-figures__tunnel-book__flickr.jpg` | Tunnel book with printed cut-out figures |
| `matboard__double-mat-white-core-bevel-corner__flickr.jpg` | **Best bevel reference:** 1.2-1.6 mm core band, mitred corner |
| `matboard__double-bevel-cut-foam-core__flickr.jpg` | 45 deg V-groove in foam board, slip score nearby |
| `matboard__logan-mat-cutter-window-cut__flickr.jpg` | Mat cutter set-up and window cut on a cutting mat |
| `matboard__museum-sink-mat-windows__flickr.jpg` | Knife-cut windows in cream museum board; wall shading |
| `papercut__black-papercut-edge-tilted__flickr.jpg` | Fibrous handmade-paper cut edge, macro |
| `papercut__black-papercut-held-up__commons.jpg` | Jagged knife-cut portrait held up to light; sheet sag |
| `papercut__amsterdam-marriage-papercut-1750__commons.jpg` | 1750 papercut: scored inner details, sawtooth border, foxing |
| `papercut__flowers-held-up__flickr.jpg` | Thin connected stems (~1 mm); shadow on the wall |
| `papercut__sparrow-on-cutting-mat__flickr.jpg` | Feather slits, mat grid through the cuts |
| `papercut__paper-branch-cutouts-on-table__unsplash.jpg` | Stylised all-facet curves, contact shadow, card thickness |
| `wycinanki__traditional-polish__flickr.jpg` | Lowicz multicolour rosette |
| `wycinanki__lowicz-kurpie-plate-1924__commons.jpg` | 1924 public-domain plate, layered feathery cuts |
| `wycinanki__lowicz-layered-flowers-rooster__flickr.jpg` | Lowicz layer stacking (each layer smaller), mottled paper |
| `wycinanki__workshop-beginner-cuts-on-colour__flickr.jpg` | Beginner symmetric cuts: 2-6 mm lines, fold mismatches |
| `wycinanki__scissor-cut-in-progress__flickr.jpg` | Scissor-cut (not knife) folded wycinanki, for comparison |

---

## 5. Link-only references and videos

### Removed in the audit (look online, not in the folder)
- Czeslawa Konopka, Kurpie cut-outs museum panel (1988 works; the photo is CC BY-SA, but the artwork is by a 20th-century folk artist and its rights are unclear): https://commons.wikimedia.org/wiki/File:Wycinkanka_kurpiowska_Czes%C5%82awa_Konopka.jpg. Look at the single-colour glossy "leluja" and the star, and the layered horse-and-cart figures.
- Printed map, rough-cut/torn white fringe. It is a **torn** edge, so it belongs in the tear category: https://commons.wikimedia.org/wiki/File:Hand_holding_a_bw_cut-out_of_a_map_of_India.jpg

### Technique and physics sources (text, not downloaded)
- The Postman's Knock, X-Acto basics: https://thepostmansknock.com/back-to-basics-the-x-acto-knife/ (multiple light passes, blade changes, mat)
- A Little Hut, cutting corners: https://alittlehut.blogspot.com/2010/10/the-basics-cutting-corners.html (overcut "V" at tips, burnishing slits closed). Knife basics: https://alittlehut.blogspot.com/2010/09/the-basics-cutting-with-xacto-or-craft.html
- Excel Blades, paper-cutting mistakes FAQ: https://excelblades.com/blogs/diy/paper-cutting-mistakes-answered-frequently-asked-questions (a dull blade tears and chews, giving feathered edges)
- Tuts+ papercutting fundamentals: https://design.tutsplus.com/tutorials/papercutting-fundamentals-essential-tools-techniques--craft-10519 (10A scalpel, cut from the back with a mirrored design, metal ruler)
- Logan Graphic, overcuts and undercuts: https://logangraphic.com/blog/dealing-overcuts-undercuts/
- Blick, mat-cutter blade depth: https://www.dickblick.com/learning-resources/how-to/mat-cutting/blade-depth/
- Common mat-cutting mistakes (hooked corners, overcuts): https://www.custompictureframes.com/resources/common-mat-cutting-mistakes ; Photrio thread on hooked corners: https://www.photrio.com/forum/threads/hooked-corners.42036/post-601820
- Trotec, laser processing paper: https://www.troteclaser.com/en/learn-support/helpcenter/laser-processing-paper
- Glowforge forum, cardstock without smoke stains: https://community.glowforge.com/t/finally-how-to-cut-cardstock-without-smoke-stains-and-without-engraving/96235 (soot halo on the top side, masking tape, low-power multi-pass)
- xTool support, paper laser settings: https://support.xtool.com/article/3495
- UC Preservation Lab, scalpel versus feathered repair edges: https://libapps.libraries.uc.edu/thepreservationlab/?p=265
- Wikipedia, Jianzhi: https://en.wikipedia.org/wiki/Jianzhi ; Wycinanki: https://en.wikipedia.org/wiki/Wycinanki
- Kurpie wycinanki notes: https://www.sheldonbrown.com/org/joyce/wyc-kurpie.html

### Copyrighted art (look but do not copy)
- Nahoko Kojima, "Cloud Leopard" (single-sheet hand cut, 5 months): https://vimeo.com/42548794
- Pippa Dyrlaga (scalpel papercuts, cut from the reverse): https://mymodernmet.com/pippa-dyrlaga-paper-cutouts
- Parth Kothekar, intricate papercuts: https://allthingspaper.net/2017/02/intricate-paper-cuttings-by-parth.html

### Videos (not downloaded)
I did not open these videos. They were found by search, so **timestamps are not verified**. Skim them for the listed content.

| Video | What to watch |
|---|---|
| How to hold and use a craft knife for paper cutting art: https://www.youtube.com/watch?v=8eJvab3ZFw4 | Grip, blade angle, rotating the paper; the first minutes are close-ups |
| Intro to Paper Cutting: https://www.youtube.com/watch?v=hl8MSL-ND_k | Beginner technique, corners, removing pieces (undercut tears) |
| Mandala paper cutting time-lapse #6: https://www.youtube.com/watch?v=1ajsPGu8za0 | Cutting order on 110 gsm paper; how islands drop out |
| Starry Night single-sheet papercut time-lapse: https://www.youtube.com/watch?v=Lxb4wU-kQrQ | Fine line widths and ties at scale |
| A Paper Cut Time Lapse: https://www.youtube.com/watch?v=7sggxixWvH4 | Short fine-art papercut process |
| Cutting a beveled window mat, Logan: https://www.youtube.com/watch?v=z7SmwuLngPk | Bevel face and the core showing; corner start/stop marks |
| Logan reverse bevel: https://www.youtube.com/watch?v=Rt1eeMCXOKk | Bevel direction appearance |
| Jian Zhi - Chinese paper cutting: https://www.youtube.com/watch?v=Rad36Vh5xRI | Master cutting technique (scissors or knife) |
| Paper Cutting (jianzhi) background: https://www.youtube.com/watch?v=gIVjWwrD3nQ | History and motif vocabulary |
| Laser cutting cardstock with no burn marks: https://www.youtube.com/watch?v=tx23Ai7M9yM | Burn versus no-burn settings; edge colour comparison |
| Cutting cardstock on a 40 W laser: https://www.youtube.com/watch?v=RLkL2yE0Ffw | Two-pass cutting and soot on the surface |
| Laser cardstock test: https://www.youtube.com/watch?v=-B8XJzR26U0 | Power and speed test grid showing scorch levels |
| Cut simple shapes in cardboard with an X-Acto: https://www.youtube.com/watch?v=Kyro2Y8uxmM | Multiple passes, crushed flutes |
| How to cut cardboard cleanly: https://m.youtube.com/watch?v=Tm7xTiLl4Hw | Straight versus curved cuts in corrugated |
| Shadow box paper art lightbox tutorial: https://www.youtube.com/watch?v=tSi34q0UwU4 | Layer spacing and back-light |
| Shadow box with lights, 4 layers: https://www.youtube.com/watch?v=MVB2toz18rE | Layered figures and the shadow look |

### Audit log (2026-12-17)
- I verified all 48 original files (valid JPEG, more than 15 KB) and viewed each one. I removed 8 images:
  - honeycomb core: not a knife cut;
  - mat-board colour samples: a promo image with text labels, and the edges were too small to read;
  - printed-map cut-out: a torn edge, which belongs in the tear category;
  - hanging snowflake: no usable edge detail;
  - Kurpie museum panel: artwork rights unclear, so it is now link-only;
  - stacked window mats: the bevel is not visible, and better mat images replaced it;
  - X-Acto map stencil: 640 px, and the owl papercut covers the same content better;
  - papel-picado banners: flocked non-woven material, not paper.
- I added 12 images covering mat-board bevels, die-cut, plotter-cut, wycinanki, intermediate knife papercut and cut-outs glued to a card. Sources were Flickr CC search, with licences confirmed through Flickr oEmbed.
- Blocked during the audit: the Openverse API (429), the Wikimedia Commons API (429) and the Unsplash JSON endpoint (401). The web-search budget was also used up. Still thin: close-up **plotter corner hooks**, and macro photos of **overcut slits at mat-board window corners**. A later pass could add 2-3 images for each.

---

## 6. Open questions for the user

1. **Skill levels:** do you want a continuous slider (0-100) or named presets (Child / Beginner / Hobbyist / Expert / Machine)? Should blade dullness be a separate slider?
2. **Physical scale:** what card sizes and export DPI (A6/A5/US 5x7 at 300 dpi?) The parameters are in mm and need a print scale.
3. **Overcuts on the background sheet:** should the app support window/stencil cuts (cutting holes in a card), where overcuts are most visible, or only cut-out pieces glued on top?
4. **Machine cutters:** should laser-cut, die-cut and plotter-cut be selectable "cutter" styles next to scissors and knife, or are they out of scope?
5. **Mat board / passe-partout:** should a bevelled mat frame (with the white core band) be available as a card element or frame preset?
6. **Licences:** many Flickr references are NC/ND. Is it acceptable to keep them in the repo for private research, or should they be excluded if the repository becomes public?
7. **Cutting-mat UI:** would you like the cutting mat (green grid with knife scratches) as the workspace background in the cut-paper UI?
8. **Faceted style:** the faceted thorn and branch pieces show that all-straight-facet cutting can be a deliberate *style*, not just low skill. Should "faceted" be its own style toggle, independent of skill?
9. **Novice margin:** at the lowest skill, should cut-outs of photos and letters fall back to a simple oval or box around the subject (like the "Mele Kalikimaka" card), or always follow the outline with a wobbly margin?
