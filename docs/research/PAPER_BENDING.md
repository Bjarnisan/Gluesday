# How paper bends, creases, curls and folds, and what Gluesday should do with it

Research, 22 December 2026. Formulas are in `app/src/model/paperBend.ts` (pure, tested, **not wired in**). Code facts are
from `main` (cc34187) and `team/three` (2f15903). Nothing here was tried in a browser.

Every number is marked:

- **[S#]** from a published source (list in section 8; most were read as search summaries, not in full).
- **[P]** read off a photo in `references/` that is labelled real.
- **[C]** computed from the other numbers.
- **[E]** estimate. No measurement found. Calibrate against a real photo before trusting it.

## 0. Short answer

| Rank | Effect | From above (Standard) | Needs 3D | Verdict |
|---|---|---|---|---|
| 1 | Crease after folding (two panels at slightly different brightness, a line, a bent print line) | Very visible | no | Build |
| 2 | Lifted corners and curled edges (shadow that grows, shading gradient) | Very visible | only to see under them | Improve what exists |
| 3 | Cockle and curl from wet glue, direction set by grain | Visible under a low lamp | no | Fix direction, then tune |
| 4 | White crack along a fold in dark print on coated card | Visible | no | Build with 1 |
| 5 | A card that opens (front, inside, back) | flat faces yes, the opening no | yes for the opening | Build, smallest version first |
| 6 | Bent wing or petal standing up | shading and offset shadow only | yes to read as standing | Build on the three.js renderer |
| 7 | V-fold pop-up inside a card | weak (looks like a flat piece) | yes | After 5 |
| 8 | Accordion strip, paper spring | pleats read as stripes | yes for height | Pleated strip yes, spring later |
| 9 | Relaxing over time | a slightly flatter crease, nobody notices | no | Only as one "age" input to 1 and 2 |
| 10 | Gravity sag of a raised piece | 0.07 mm on a 40 mm card wing [C] | n/a | Not worth it, except tissue |
| 11 | Elastic or finite-element sheet simulation, self-collision | n/a | n/a | Not worth it: cylinders, planes and hinges are enough [S9] |

Why from above is not hopeless: with a lamp at 45 degrees, tilting a matt surface by 1 degree changes its brightness by
about 1.75 % [C]. A tilt of 4 degrees or more reads clearly. What a straight-down view cannot show is anything past
vertical, the underside, and standing height when the lamp is high. A shadow from height `h` shifts by `h / tan(lamp
elevation)`: equal to `h` at 45 degrees [C].

## 1. What the app already has

- `PaperType.stiffness` (0..1, hand set), `cockle`, `thicknessMm`; `PAPER_GRAIN` with `mdCdStiffness` and `hygro`
  (both "data only"); `PAPER_IMPERFECTIONS.bow`.
- `build/rasterize.ts`: a `lift` field (unglued edges and corners; stiff paper as planes, thin as squared falloff; 3 mm
  at full lift), dog-ear flaps that rise to the tip, a crease channel 0.3 to 0.8 mm wide with no tilt of the panels.
- `render/imperfections.ts`: whole-piece bow. `glue/glueMap.ts`: cockle factor, big-sheet bow, glitter curl, torn curl.
  `render/shaders/paper.ts`: `cockleHD` waves.
- `cut/folded.ts`: folded-under edges and dog-ears as a cut tool.
- `team/three`: `scene3d/heightfield.ts` drapes each sheet over what is under it with a minimum bend radius
  `3 * 40^stiffness` mm (tissue 3, card about 100), adds the same lift field, and `cardBow` bends the card.
- Not there: a fold that opens a card, panel tilt at a crease, cracked print, curl that follows the grain, any second face.

**One contradiction found.** Requirement text in `docs/REQUIREMENTS.md` says wet-glue crests run **along** the grain.
`render/shaders/piece.ts` (about line 529) and `model/grain.ts` `cockleRidgeAngle` run them **across** it. The sources
agree with the requirement: paper swells more across the grain, so it buckles across, and the crests lie along the machine
direction [S7]. The ungrained branch of the shader already does this.

## 2. Numbers per paper

Young's modulus and grammage are estimates, except that cardstock is anchored on a real board data sheet: 260 g/m2,
0.33 mm, bending stiffness 20.8 mNm along the grain and 9.7 across [S1], which gives E = 6.9 and 3.2 GPa [C]. One
unnamed paper measured 3.98 and 1.27 GPa [S2]. Stiffness is `E t^3 / 12` [C]. MD = bending a strip that runs along the
grain (stiffer); CD = across. A **fold line along the grain bends the CD way and is the easy one** [S5, S6].

`l_g` is the length at which own weight starts to bend the sheet. "Set-free radius" is the tightest roll that springs
back flat, `t / (2 x 0.004)` [E]. Sharp-fold radius is the inside of a finished crease.

| Paper | t mm | g/m2 [E] | B MD / CD, mNm [C] | l_g mm [C] | Set-free radius mm [C] | Sharp-fold radius mm [E] | Rest tilt per panel after opening, deg [E] | White crack, unscored across grain, mm [E] |
|---|---|---|---|---|---|---|---|---|
| cardstock | 0.30 | 250 | 14 / 7.9 | 163 | 38 | 0.6 | 12 | 0.3 |
| construction | 0.22 | 160 | 1.8 / 0.99 | 95 | 28 | 0.4 | 10 | 0 (dyed through) |
| printer | 0.10 | 80 | 0.37 / 0.23 | 72 | 13 | 0.15 | 7 | 0.05 (toner only) |
| glossy-photo | 0.25 | 260 | 5.0 / 4.2 | 121 | 31 | 0.5 | 14 | 0.5 |
| matte-photo | 0.23 | 230 | 4.0 / 3.1 | 116 | 29 | 0.45 | 12 | 0.35 |
| magazine | 0.07 | 70 | 0.15 / 0.088 | 55 | 9 | 0.1 | 6 | 0.15 |
| newspaper | 0.07 | 45 | 0.11 / 0.045 | 54 | 9 | 0.12 | 5 | 0 (ink soaked in) |
| kraft | 0.15 | 100 | 1.7 / 0.76 | 105 | 19 | 0.25 | 9 | 0 (pale fibre line) |
| cardboard | 1.8 | 1100 | 1700 / 860 | 483 | 225 | 2.5 (kinks) | 20 | 0.8 |
| tissue | 0.03 | 18 | 0.0053 / 0.0038 | 29 | 4 | 0.05 | 1 | 0 (turns paler) |
| watercolor | 0.45 | 300 | 21 / 17 | 186 | 56 | 1.0 | 14 | 0 (fuzzy split) |
| foil | 0.12 | 100 | 0.58 / 0.58 | 84 | 15 | 0.15 | 3 | 0.2 |
| glitter | 0.35 | 300 | 16 / 13 | 169 | 44 | 0.8 | 18 | 0.8 (flakes break off) |
| vellum | 0.10 | 95 | 0.48 / 0.37 | 76 | 13 | 0.15 | 8 | 0.1 (whitens) |
| wrapping | 0.06 | 60 | 0.11 / 0.046 | 50 | 8 | 0.1 | 5 | 0.2 |
| parchment | 0.15 | 110 | 1.4 / 0.92 | 101 | 19 | 0.25 | 9 | 0 |

Notes on crease angle and time:

- Printing paper let go after folding keeps opening with the logarithm of time; one study reports a smallest opening of
  about 36 degrees and a paper rate of 5.7 plus or minus 1.5 [S3]. The unit and log base of that rate were not clear from
  what was read. Other work finds the same log creep [S4].
- The existing notes give 5 to 20 degrees of residual bend on opened copy paper and 15 to 40 on card [P, E].
- A **scored** fold on card: about half the rest tilt of the table, no crack, a straight line, a bead 1 to 1.5 mm
  wide [P]. In the scored-crease macro the dark side drops to about 45 % of the paper's brightness and the lit shoulder
  rises about 20 % under a low lamp; a printed line crossing it jogs sideways by 1 to 2 px and darkens [P].
- A standing V of pink card: the panels are not flat shades. The lit panel falls about 30 % in brightness from its outer
  edge to the spine, and the other panel steps about 20 % brighter right at the crease, over a few mm [P]. A flat colour
  per panel would look fake: keep the gradient (bow plus light bounced between the halves).

### Curl from one-sided water

Model: two equal halves, `curvature = 1.5 x strain difference / thickness` [E, textbook bimetal]. Strain = `beta x
moisture change`; beta across the grain = `0.05 x PAPER_GRAIN.hygro` per unit moisture [E]; sources put cross-direction
expansion at about 2 to 7 times the machine direction [S6]. Water per glue (stick about 5 g/m2, white glue about 15 g/m2
taken up) [E], moisture change capped at 15 %.

| Paper | Glue stick: moisture, free radius | White glue: moisture, free radius |
|---|---|---|
| tissue | 15 %, collapses | collapses |
| newspaper | 11 %, 3 mm | 15 %, 2 mm |
| wrapping | 8 %, 3 mm | 15 %, 2 mm |
| magazine | 7 %, 7 mm | 15 %, 3 mm |
| printer | 6 %, 11 mm | 15 %, 4 mm |
| kraft | 5 %, 14 mm | 15 %, 5 mm |
| construction | 3 %, 43 mm | 9 %, 14 mm |
| cardstock | 2 %, 100 mm | 6 %, 33 mm |
| watercolor | 1.7 %, 260 mm | 5 %, 86 mm |

All [C] from [E] inputs. These are **free, still wet** sheets: an upper bound. A glued piece is held down, so only unglued
margins show it. The curl axis lies **along the grain** (the sheet bends across it) [S5, S7]. A wet back first swells and
bows toward the dry side; as it dries the glued side shrinks and edges lift [E; existing notes]. Rubber cement, spray,
tape, foam and hot glue: next to none.

## 3. Models to build

Notation: `d` or `x` = distance in mm from the hinge line, measured in the card plane; `n` = unit vector in that plane
pointing away from the hinge; `h` = height; normal = `normalize(-h'(x) n.x, -h'(x) n.y, 1)`.

### 3.1 Bent wing, petal, curl (`bentProfile`, `arcPoint`)

Leaves the glued part at angle `psi`, then curves with constant curvature `k` (1/mm). Developable, so print never
stretches.

- Mesh, at arc length `s`: `x = (sin(psi + k s) - sin psi) / k`, `z = (cos psi - cos(psi + k s)) / k`, normal
  `(-sin, cos)` of `psi + k s`. `s` is also the texture coordinate.
- Height map, at plan distance `x`: `sin a = sin psi + k x`, `h = (cos psi - cos a) / k`, `h' = tan a`,
  `s = (a - psi) / k`. Clamped at 85 degrees. **Sample the print at `s`, not at `x`**, or the picture does not
  foreshorten.
- `k = 0` is a stiff plane: `h = x tan psi`.
- Which way: bend across the grain is easier, `k_CD = k x sqrt(mdCdStiffness)`, `k_MD = k / sqrt(mdCdStiffness)`.
- Sensible ranges [E]: wing `psi` 10..35 deg, `k` 0..1/40; petal `psi` 0, `k` 1/30..1/12; curl `k` from section 2.

### 3.2 Crease (`creaseProfile`)

`h(d) = tan(t) (sqrt(d^2 + r^2) - r) - g exp(-d^2 / (2 s^2))`, `h'(d) = tan(t) d / sqrt(d^2 + r^2) + g d exp(..) / s^2`.

- `t` = panel tilt (positive valley, negative mountain), `r` = fold radius, `g` = score depth (0 unscored; about
  `0.3 t_paper` scored [E]), `s` about 0.25 mm. For a height map over a whole card, replace the straight ramp far from the
  line with the bow already there; the tilt is what makes the two halves differ.
- Colour: white or light paper darkens 10 to 25 % in a 0.2 to 0.5 mm core; dyed thin paper turns **paler**; kraft goes
  slightly warmer and darker; fade the line out as the fold angle passes 60 degrees and let the two planes speak [P,
  existing notes].
- Over time: `t(days) = t(1) (1 - 0.08 log10 days)`, floor one half [E] (`creaseTiltAfter`).
- Crack (mountain side only): `alpha = ink darkness x crackMm/0.5 x (1 across grain, 0.4 along) x (0 scored)`; draw a
  broken white line of width `crackMm`, 1D noise along it with 2 to 10 mm cells, short side branches, and a dark lip on
  the shaded side [P: cracked-folds photos, existing notes]. Coated paper cracks more across the grain and at higher
  grammage [S8].

### 3.3 Lifted corner

Hinge line at 45 degrees (+-15) across the corner, `d` = distance past the line toward the tip, `n` toward the tip:
`h = bentProfile(d, psi, k).h`. Stiff: `k = 0`, tip 1..3 mm. Thin: `psi = 0`, `k` 1/5..1/30, tip 1..10 mm [P, existing
notes: region 10 to 40 mm from the corner]. This is a cylinder, so it stays developable. The existing `lift` field is a
blurred falloff: smooth, but it bends print in no direction and has no hinge. A hinge line per lifted corner is the
upgrade.

### 3.4 Pop-ups and accordion

- **V-fold** (`vFoldElevation`): card open to `theta` (180 = flat), glue lines at `alpha` to the gutter, piece angle
  `beta >= alpha` between its centre fold and glue line. `R = hypot(cos alpha, sin alpha cos(theta/2))`,
  `elevation = atan2(sin alpha cos(theta/2), cos alpha) + acos(cos beta / R)`. Closed: `alpha + beta`. Tested: the piece
  stays rigid at every opening. Folds flat and stays inside the card if the piece is short enough [S10].
- **Parallel fold** (`parallelFoldCorner`): tabs `a` and `b` from the gutter; corner = `a u1 + b u2`. A parallelogram,
  always closes flat.
- **Accordion**: panel `p` at slope `q`: plan pitch `p cos q`, height `p sin q`. From above it is stripes of two
  brightnesses; lit facets 1.5 to 3 times the shaded ones under side light [P].

### 3.5 Shadow and shine

- Shadow offset and softness come from the height; no new model. A bent piece needs height per pixel, which both
  renderers already have.
- Gloss shows bends that matt paper hides: a highlight on a curve of radius `R` is about `R x lobe angle` wide, so a
  5 degree lobe on a 100 mm bow gives a 9 mm band [C]. On photo, foil and magazine paper a very small bow is enough.
- A fold rim is a thin bright line, 1 to 2 px at card scale [P].

## 4. A card that opens

### Document

Keep the flat `layers` list and add a face tag, so every existing operation by id keeps working.

```ts
type FaceId = 'front' | 'inside-left' | 'inside-right' | 'back';
interface LayerBase { face?: FaceId }               // absent = front
interface Project {
  opening?: {                                        // absent = a flat card, exactly as today
    hinge: 'left' | 'top';
    scored: boolean;                                 // default from skill
    faces: Partial<Record<Exclude<FaceId, 'front'>, Background>>;
  };
}
```

`background` stays the front. Each face has the size of `canvas` (a 148 x 105 card opens to 296 x 105). Groups stay
inside one face. Which face is being edited is UI state, not saved in history.

A tempting shortcut, parking other faces aside and swapping the active one into `layers`, needs almost no changes but
breaks undo across a face switch. Not recommended.

### Edit, see, export

- **Edit**: four small card thumbnails under the viewport (Front, Inside left, Inside right, Back), each flat and straight
  from above, with all tools as today. The fold edge is marked. A spread view (both inside faces side by side) can wait.
- **See**: an "Open and close" slider in the three.js view. Build each face's scene flat as now, then turn the whole
  panel (card sheet plus its pieces) about the hinge. The height-field drape needs no change, because it works in the
  panel's own coordinates. Closed angle is not 0: it is at least `atan(stack height / card width)`.
- **Standard view, open**: two flat faces side by side with the crease of 3.2 between them and each half tilted 4 to 8
  degrees. That is the cheapest convincing "it is a folded card" picture.
- **Export**: first one PNG per face; then two print sheets, outside = back | front and inside = left | right
  (coordinate with the print research).
- **Pieces over the fold**: not allowed in version 1.

### Cost [E]

- `.layers` is read about 320 times in 68 files. With the tag, the engine gets a `faceProject(project, face)` view and
  most of those stay; lists, hit testing, stacking, hints and "select all" must use it. Expect 15 to 20 files.
- Memory and time: each face costs about as much as one card when built; only the shown face needs textures in Standard,
  all faces in the open 3D view.

### Smallest useful first version

Front plus **inside right** plus back; hinge on the left; per-face background and pieces; a face switcher; one PNG per
face; no animation. Then the crease and tilt in the flat open picture. Then the 3D opening slider. Then V-fold.

## 5. How skill changes it

Ladder: Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like. All [E], extending the existing notes.

| | Daycare | Kindergarten | Weekend crafter | Master | God-like |
|---|---|---|---|---|---|
| Card fold off centre, mm | 8 | 4 | 1.5 | 0.3 | 0 |
| Fold skew, deg | 5 | 2.5 | 1 | 0.2 | 0 |
| Fold line waver, mm over 100 | 2 | 1 | 0.5 | 0.1 | 0 |
| Scores first | never | never | thick card, half the time | always | always |
| Grain | ignored | ignored | by luck | fold along grain | along grain |
| Ghost creases (refolded) | 2 to 3 | 1 to 2 | none or one | none | none |
| Crack factor | 1 | 0.9 | 0.5 | 0 | 0 |
| Panels line up when closed, mm off | 6 to 10 | 3 to 5 | 1 | 0.3 | 0 |
| Glue curl and cockle | strong, corners 3 to 10 mm | strong | one lifted corner | flat (thin glue, pressed) | flat |
| Bent wing or petal | creased by mistake, unequal | unequal pair | slight mismatch | matched, clean curve | perfect |
| Pop-up `alpha`/`beta` error, deg | 8 | 5 | 2 | 0.5 | 0 |

God-like still leaves a fold a soft rest angle and a rim: no mistakes, not no physics.

## 6. Not worth it

Cloth or finite-element simulation, self-collision, plastic fatigue, humidity of the room, sag under own weight above
80 g/m2, curved creases, folds in corrugated board beyond a kink, and visible animation of relaxation.

## 7. Open checks

- The per-paper moduli, rest tilts and crack widths are estimates. Ten minutes with real sheets (fold, open, photograph
  under one lamp) would replace most of the [E] column.
- Which side the sheet ends up curling to after glue dries was not confirmed by a source read here.

## 8. Sources

- S1 Iggesund, Invercote G data: <https://www.iggesund.com/de/products/product-families/about-invercote/invercote-g/>
- S2 J. Mech. Mater. Struct. 2(2), 2007: <https://msp.org/jomms/2007/2-2/jomms-v2-n2-p01-s.pdf>
- S3 A relaxation constant in the folding of thin viscoelastic sheets: <https://arxiv.org/html/1905.09220>
- S4 Benusiglio et al., The anatomy of a crease, Soft Matter 8 (2012): <https://doi.org/10.1039/c2sm07151g>;
  Plasticity and aging of folded elastic sheets: <https://arxiv.org/html/2004.11825>
- S5 Indiana University Libraries book repair manual, glossary: <https://libpres.sitehost.iu.edu/manual/glossary.html>
- S6 Factors affecting the hygroexpansion of paper: <https://link.springer.com/article/10.1007/s10853-017-1358-1>;
  Iggesund, flatness and stability:
  <https://www.iggesund.com/insights/paperboard-know-how/paperboard-manual/paperboard-manual-publication/baseboard-physical-properties/flatness-and-stability/>
- S7 On fluting (crests along the machine direction): <https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/6058844>,
  <https://www.diva-portal.org/smash/get/diva2:1931328/FULLTEXT01.pdf>
- S8 Coating composition, folding direction and fold cracking: <https://www.researchgate.net/publication/305410289>
- S9 Cerda and Mahadevan, Confined developable elastic surfaces: <https://royalsocietypublishing.org/doi/10.1098/rspa.2004.1371>
- S10 Glassner, Interactive pop-up card design:
  <https://www.glassner.com/wp-content/uploads/2014/04/MSR-TR-98-03-Interactive-Pop-Up-Card-Design.pdf>
- Existing notes: `references/05-folds-creases/NOTES.md`. Photos used (all labelled real): the scored crease macro, the
  pink V-fold card, the standing fold, the rolled corner, the lifting printed corner, cracked photo creases, the
  butterfly pop-up card.
