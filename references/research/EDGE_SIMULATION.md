# Edge simulation: what cloth, tearing and cutting research gives Gluesday

This file extends [PAPER_MECHANICS.md](PAPER_MECHANICS.md), which holds the physical numbers (roughness exponents, grain
ratios, burn and fold laws). Here the question is different: **which simulation idea makes each edge look right, and at
what cost?**

**How numbers are marked.** [C] cited from a source that was opened. [M] measured for this file, on a real photo or on
our code. [D] derived by arithmetic. [E] estimate, to be calibrated. [PM] taken from PAPER_MECHANICS.md, with its own
source there. **How sources are marked.** *Full text*, *abstract only*, or *secondary* (a description by someone else).

## 0. The short version

1. **A paper tear is two cracks, not one.** The front skin and the back skin part along different lines, and the sheet
   splits into layers between them. The pale band is the gap between the lines. In two real photos the lines agree on
   the large shape (correlation 0.90-0.99) and are nearly unrelated in fine detail (-0.04 to 0.25) [M]. We draw one line
   and add a noise-width band inside it, so our band looks painted on.
2. **Cloth solvers are not the way to get a contour.** Their strength is large stretch and drape. Paper hardly
   stretches. What carries over is bending, creasing, and "do the fine work only at the crack tip".
3. **Crack direction is a local choice with a memory.** At each step the crack takes the nearest cheap direction, not
   the cheapest one overall. That gives grain deflection and sawteeth from one rule.
4. **Our scissors model has the right structure.** A recent robot-cutting simulator uses the same ingredients: straight
   closes, turns and re-entries along the path of the blade crossing. What is missing is the lip, not the path.
5. **Build first:** a second line for tears (`cut/torn.ts`) and a shader that reads it. Everything else is smaller.

## 1. What carries over from cloth, and what does not

| Idea | For paper | Why |
|---|---|---|
| Mass-spring stretch, strain limiting | No | Paper strains only a few percent before it breaks; treat it as inextensible |
| Fast projection onto "no stretch" | Yes, 3D modes only | It is the paper case taken to its limit |
| Hinge bending with a rest angle | Yes | Flaps, folds, lifted corners; plastic folding is a changed rest angle |
| Bending plasticity plus weakening | Yes | A crease stays, and it is softer than the sheet beside it |
| Refine the mesh at the crack tip | Yes, as a principle | Spend samples along the edge only, none in the interior |
| Mesh split along the blade path | Yes | Scissors and knife set the path by geometry, not by stress |
| Yarn pull-out and fraying | No | Paper has short bonded fibres, not continuous yarns |
| Fibre pull-out at a crack | Yes, from paper research | Decides fringe length and density |
| Splitting into layers | Not in cloth; essential here | Makes the pale band |
| Wavy cracks from a blunt tool | Rarely | Needs a clamped sheet and a tool much wider than the sheet is thick; it matters for a dull knife only |

## A. The most useful papers

**1. Yan and Kortschot 1997, tear strength of kraft and TMP papers.** *Full text.* A fibre that crosses the crack
either breaks or pulls out, and the embedded length decides which. Pull-out plus breakage explained measured tear work
within about 10 % for one pulp and 22 % for the other [C]. The printed discussion matters even more: a hand-torn
sheet is described as separating much like delamination rather than along one in-plane line, and the author agrees that
the path tends to run through thin places. **Use:** the two-line model, a toughness map with thin spots, and the rule
for fringe length.
[PDF](https://bioresources.cnr.ncsu.edu/wp-content/uploads/2024/03/1997.2.1249.pdf)

**2. Takei, Roman, Bico, Hamm and Melo 2013, forbidden directions in anisotropic sheets.** *Full text.* A crack sits in
a local minimum of cost over direction, so two directions can be stable for one pull, and history decides between them.
Between guides 5 mm apart the crack made sawteeth [C]. The material was a 50 µm polymer film, not paper. **Use:** the
direction rule for each step, with the last direction as its memory.
[PDF](https://blog.espci.fr/jbico/files/2018/05/takei13.pdf), DOI 10.1103/PhysRevLett.110.144301

**3. Moffatt, Beath and Mihelich 1973, newsprint strength.** *Full text.* Break lines ran through lighter places in
uncalendered sheets (median 50 against 56.5 g/m² for the whole sheet) [C]. In calendered sheets the tensile break did
the opposite (67.4 against 51.1), although the discussion reports in-plane tears going around heavy flocs there too.
**Use:** the coarse wander of a tear should come from a cloudy basis-weight map. This is a tendency, not a law.
[PDF](https://bioresources.cnr.ncsu.edu/wp-content/uploads/2022/03/1973.1.104.pdf), DOI 10.15376/frc.1973.1.104

**4. Pfaff, Narain, de Joya and O'Brien 2014, adaptive tearing of thin sheets.** *Abstract only.* The mesh is refined
where a crack may start or move and coarsened behind it, with small sub-steps for fracture and plastic bending and
stretching. **Use:** the principle for 3D modes. We do not need the solver to get a contour.
[Project page](https://objf.ai/papers/Pfaff-ATC-2014-07/), DOI 10.1145/2601097.2601132

**5. Schreck, Rohmer and Hahmann 2017, interactive paper tearing.** *Abstract only.* The closest published goal to ours.
Geometry gives the places where a tear starts, a mixed geometric and physical rule steers it, and fine detail comes
from a texture. Results were compared with real paper. **Use:** support for "coarse path by rule, fine path by
correlated noise". [Record](https://research-explorer.ista.ac.at/record/670), DOI 10.1111/cgf.13110

**6. Lejemble and co-authors 2015, interactive tearing with sound.** *Project page only.* Hand motion makes a cone in
the sheet, the cone guides the tear, and directed noise adds detail. **Use:** the rip animation, more than the edge.
[Page](https://manteapi.github.io/pages/publications/tearing_MIG2015/index.html)

**7. Romero, Roman, Hamm and Cerda 2013, spiral tearing.** *Full text.* Pulling a flap gives a logarithmic spiral. The path
follows from the convex outline of the part that bends easily, and hardly from the material. The curve jumps when the
pivot changes. **Use:** each pull should be a smooth arc with a jump at the re-grip, not a noisy straight chord.
[PDF](https://blog.espci.fr/benoitroman/files/2018/04/Romero13.pdf)

**8. ScissorBot 2024.** *Full text.* A paper-cutting simulator: thin shell, solid scissors, and a crack that follows the
crossing point of the closing blades. Actions are push, rotate, close and open. Straight closes of 20, 15 and 10 mm
gave errors of 1.9, 1.4 and 1.3 mm on curves; a person cutting one-handed erred by 2 ± 1 mm on 75 g/m² paper [C].
**Use:** it supports our facets and snips, and gives a check value for error against closing length.
[Paper](https://arxiv.org/html/2409.13966v1)

**9. Narain, Pfaff and O'Brien 2013, folding and crumpling.** *Full text.* Past a yield curvature the rest shape changes,
and a damage value then softens the crease, which keeps it sharp. Their paper airplane took about 15 s per frame, and
a crumple about 169 s [C]. **Use:** the rest-angle and weakening rule, in one dimension across a fold. The full method
is far too slow for us. [PDF](https://escholarship.org/content/qt6p48z6mj/qt6p48z6mj.pdf),
DOI 10.1145/2461912.2462010

**10. Macklin, Müller and Chentanez 2016, XPBD.** *Full text.* Position-based constraints whose stiffness no longer
depends on the number of iterations or the time step. **Use:** the default solver if the 3D modes ever need a moving
flap. [PDF](https://matthias-research.github.io/pages/publications/XPBD.pdf), DOI 10.1145/2994258.2994272

**11. Beex and Peerlings 2009, creasing and folding of laminated board.** *Text read in part.* Creasing works together
with ply separation. Their board was 0.9 mm thick, the rule 1.05 mm wide, the channel 2.5 mm wide and 1.0 mm high [C].
**Use:** the crease profile, and why a missing crease cracks the top ply.
[PDF](https://orbilu.uni.lu/bitstream/10993/17431/1/BeexPeerlings2009.pdf), DOI 10.1016/j.ijsolstr.2009.08.012

### Also read, with a smaller role

- **Hesham, Joslin and Ansara 2018** (*text and web version*): a fibre field turns cracks in soft solids, with a control
  from clean to feathered. Not compared with a real material.
  [Paper](https://scitepress.org/Papers/2018/66239/pdf/index.html)
- **Grinspun and co-authors 2003, Discrete Shells** (*secondary*, a lecture deck): bending energy at hinges.
  [Slides](https://www.cs.jhu.edu/~misha/Fall09/8-shells.pdf)
- **Bouaziz and co-authors 2014, Projective Dynamics** (*project page*): local projections plus one global solve. No gain
  over XPBD at our sizes. [Page](https://users.cs.utah.edu/~ladislav/bouaziz14projective/bouaziz14projective.html)
- **Goldenthal and co-authors 2007, inextensible cloth** (*project page*).
  [Page](https://www.cs.columbia.edu/cg/ESIC/esic.html)
- **AnisoMPM 2020** (*abstract only*, [page](https://history.siggraph.org/?p=78717)) and **Kakouris and Triantafyllou
  2019** (*abstract only*, [arXiv](https://arxiv.org/abs/1906.04740)): continuum fracture with a preferred direction.
  Built for thick solids and much too heavy for an outline.
- **Tojaga and co-authors 2022** (*abstract only*, [arXiv](https://arxiv.org/abs/2203.15924)): fracture of networks made of
  fibre beams. The right physics for a microscope view, not for a card.
- **Tallinen and Mahadevan 2011** (*text*, [arXiv](https://arxiv.org/abs/1108.3534)): a wide blunt tool gives a wavy crack
  in brittle sheets and twin cracks with folds in ductile ones.
- **Cohen and Procaccia 2010** (*text*, [arXiv](https://arxiv.org/abs/1002.4207)): two tears run towards each other until
  a tongue comes free. Supports narrow tongues that close to a point.
- **Zhang and co-authors 2019** (*text read in part*, [PDF](https://par.nsf.gov/servlets/purl/10086739)): cutting energy mixes
  tearing and true cutting, and more tearing brings stick-slip. The material was silicone rubber, not paper.
- **Kropholler and Prior 1993** (*abstract only*, [page](https://bioresources.cnr.ncsu.edu/?p=29508)): how a perforated board
  fails depends on the ratio of ply bond to tear strength.
- **Jina and Nagasawa 2018, creased white-coated board** (*abstract only*,
  [page](https://www.jstage.jst.go.jp/article/jamdsm/12/2/12_2018jamdsm0063/_article/-char/en)): in 0.43 mm board of 8
  layers the split zone was at least about 1.5 times the crease width [C].

**What I could not find.** No measured width of the pale band. No measured burr on hand-cut thin paper. No peridynamics
study of paper. A scissors force model (Mahvash and co-authors 2008) and the paper tearing thermography work appeared
in search results, but their pages could not be opened, so nothing here rests on them.

## A2. Measured on our own real photos

Two reference images were traced column by column: the black card with a jagged white tear, and the black paper with
direction-flip bands (both in `references/03-torn-edges`, both marked ground truth). There is no ruler in either, so
lengths are pixels. A fifth stretch was dropped because it may be a gap between two pieces and not a core band.

| | Card 1 | Card 2 | Black paper 1 | Black paper 2 |
|---|---|---|---|---|
| Columns | 426 | 630 | 1320 | 750 |
| Band width, mean (px) | 12.3 | 13.7 | 14.7 | 24.6 |
| Width variation (SD / mean) | 0.51 | 0.59 | 0.46 | 0.46 |
| Coarse correlation of the two lines | 0.98 | 0.95 | 0.99 | 0.90 |
| Fine correlation (detail under about 40 px) | 0.20 | 0.25 | -0.04 | 0.05 |
| Exponent of outer line, 2-12 px | 0.51 | 0.61 | 0.63 | 0.64 |
| Exponent of inner line, 2-12 px | 0.53 | 0.54 | 0.55 | 0.55 |
| Width halves its self-correlation after (px) | about 10 | about 23 | about 45 | about 80 |

What this says [M]:

- **Two lines, one hand.** Shared large shape, separate fine detail. The inner line is as rough as the outer one.
- **The width changes over about 1 to 3 band widths.** It swells and pinches; it is not a constant with jitter.
- **Wide on bulges, with care.** Width against outward bulge gives r = 0.3-0.8, depending on scale. Two unrelated lines
  would also give a positive number, because the outer line is part of the width. Only one stretch (black paper 1,
  r = 0.69 outside against 0.01 inside) shows a clear extra effect. Treat "wider on tongues" as likely, not proven.

Limits: two images, one threshold each, and hairs that pull the traced line outwards.

## B. Edge by edge: physics, signature, our code, gap

Sizes without a mark are from PAPER_MECHANICS.md. `t` is the sheet thickness.

### B1. Torn along the grain
- **Happens:** the crack runs beside fibres, crosses few of them, and pulls them out more often than it breaks them.
- **Signature:** a straighter line, a short sparse fringe, a long shallow bevel. Pulls of 7-30 mm.
- **Our code:** `cut/torn.ts` scales the wander by about 0.4-0.55 along the grain; the direction itself does not change.
- **Gap:** no deflection towards the grain, and `tearRatio` in `model/grain.ts` is not read. The band does not know it.

### B2. Torn across the grain
- **Happens:** the crack must cross fibres. It keeps trying to turn along them, and the hand pulls it back.
- **Signature:** sawteeth between re-grips, a denser fringe of 0.5-0.9 fibre lengths, a strongly varying band:
  0.3-1.5 mm on copy paper, 1-3 mm on card (read from our photos) [E].
- **Our code:** wander times 1.15; one core width per piece. The shader modulates it with noise in paper space, kept
  inside the single outline.
- **Gap:** the largest one. The band never crosses to the other side by itself, its inner line is not a tear line, and
  today's card can show a band on every side of a piece, which one tear direction would not give.

### B3. Scissors, straight
- **Happens:** the sheet shears between two blades that pass each other. The crack stays at the blade crossing. Each
  blade bends its side of the sheet a little.
- **Signature:** a clean wall seen as at most 0.36 `t`: about 0.04 mm on copy paper. A lip on one face only shows on
  stock from about 0.25 mm. Re-grip kinks each 20-60 mm.
- **Our code:** `cut/snips.ts` plans closes, re-grips and offsets. The shader draws a bright bevel of 0.05-0.2 mm at low
  skill on both faces.
- **Gap:** the bevel is wide for thin paper, and does not depend on `t`. No one-sided roll-over (CUT-122).

### B4. Scissors on curves, with re-entry steps
- **Happens:** a stiff blade cannot follow a curve, so the line is a chain of nearly straight closes. Opening the blades
  and starting again a little off the old line leaves a step or a hanging sliver.
- **Signature:** facets; steps up to about 0.9 mm for a small child; slits that run past the corner.
- **Our code:** all present, by skill.
- **Gap:** small. Slivers lie flat, while a real one lifts slightly and throws a shadow. Check error against closing
  length with the ScissorBot values.

### B5. Knife and over-cuts
- **Happens:** the tip opens the sheet from above, on a mat. A sharp blade slices; a dull one drags and tears in bursts.
- **Signature:** the straightest edge, fine over-cuts at corners, parallel lines from second passes. A dull blade leaves
  short fuzzy stretches.
- **Our code:** `cut/knife.ts` has strokes, over-cuts, tags and double passes.
- **Gap:** a dull-blade stretch should switch briefly to the torn rule. The lip belongs on the back face.

### B6. Pinking and deckle blades
- **Happens:** a shaped blade repeats its own pattern, and the hand must line up each close.
- **Signature:** exact teeth inside one close; phase and angle errors between closes; crushed tooth tips.
- **Our code:** `cut/decorative.ts` has phase error and chewed teeth.
- **Gap:** small: soft or bent tips on thin paper. A true torn or mould-made deckle is not a blade edge. It should use
  the torn model with a wide band.

### B7. Punched
- **Happens:** a punch shears the whole outline at once into a die. Clearance bends the rim towards the die.
- **Signature:** a perfect repeated outline, slightly rounded at the entry face, with a lip at the exit face on card.
  A worn punch leaves hairs or a torn stretch. The entry rounding would be about 0.1-0.4 `t` [E].
- **Our code:** decorative and hole shapes are cut; a plain crisp edge is drawn. A die route is still only designed.
- **Gap:** no entry or exit side.

### B8. Folded and creased
- **Happens:** the inner side buckles, the layers slide or part, and the outer side stretches. A good crease parts the
  layers on purpose. Without one, coated stock cracks across the outer skin.
- **Signature:** a rounded ridge 1-3 `t` wide [E]; a thin broken white line on coated or dyed stock, mostly for folds
  across the grain; flaps that reopen a little.
- **Our code:** `cut/folded.ts` sets the shape, and the shader draws a rounded bevel with no core.
- **Gap:** cracks and reopening. A one-dimensional hinge with a plastic rest angle is enough.

### B9. Burned
- **Happens:** a front moves inwards at uneven speed. Slow spots and ember lobes make scallops, and char shrinks.
- **Signature:** scallops of 3-15 mm with outward cusps, char of 0.55-1.3 mm, scorch of 2.5-6 mm.
- **Our code:** `cut/burned.ts` builds scallops and crumbs. The shader adds char, ash and scorch from distance.
- **Gap:** the exponent is one regime where there should be two. The scorch follows the outline exactly, although heat
  spreads and should smooth it: wider in notches, narrower on tips.

## C. Recommended model per edge

Three costs. **Rule:** procedural, a few milliseconds. **Cut-time simulation:** seeded, on the CPU, once per piece,
under about 50 ms. **Full simulation:** 3D modes only.

| Edge | Rule | Cut-time simulation | Full simulation | Worth it |
|---|---|---|---|---|
| Torn | Second line = outline + correlated gap; fringe by angle to the grain | **Two coupled crack tips in a toughness map** | Shell with tip refinement | **Cut-time simulation.** Biggest visible gain |
| Scissors, straight | One-sided lip, width from `t` | None needed | Shell and blades | Rule |
| Scissors, curved | Present snip planner; lift for slivers | Two-dimensional hinge for a long sliver | XPBD flap | Rule |
| Knife | Present; dull stretch uses the torn rule | Short torn run on dull stretches | None | Rule |
| Pinking | Present; soft tips | None | None | Rule |
| Torn deckle | Torn rule with a wide band | Same as torn | None | Reuses torn |
| Punched | Entry rounding, exit lip, hairs when worn | None | None | Rule |
| Folded | Ridge from `t`; cracks by grain | One-dimensional hinge with plastic rest angle | XPBD hinge | Rule now, hinge for 3D |
| Burned | Present scallops; two exponents | Small front simulation on a grid of 0.5-1 mm | None | Rule first; front simulation later |

### C1. The torn model in detail

State: two tips that advance along the planned tear, `f` for the front skin and `b` for the back skin, each with a
sideways offset from the plan and a direction.

1. **Toughness map.** A cloudy basis-weight field (floc size 2-10 mm [E]) plus finer fibre noise. The skins share the
   cloudy part and have their own fine part.
2. **Direction.** Each tip looks at a few directions around its last one and takes the best local score: progress along
   the pull, minus toughness times the grain cost cos² + r·sin² (r is `tearRatio`, the angle measured from the grain).
   Looking only near the last direction gives the memory in paper A2.
3. **Pull.** The hand re-aims each 7-30 mm. Each pull also carries a tilt: towards or away from the viewer. The tilt sets
   which skin leads, so it sets the wanted gap and its sign.
4. **Coupling.** Splitting the sheet costs energy in proportion to the area split, so the gap is pulled back to its
   wanted value.
5. **Output.** Kept outline = the outer of the two lines. Pale band = where the front line lies inside the back line.
   Where the front line lies outside, the kept piece shows no band and its thin front skin overhangs.
6. **Fibres.** A fibre crossing the line sticks out by its embedded length, uniform from 0 to half a fibre [C]. Longer
   than the critical length means it broke, so it is cut short.

**Known trap.** A purely greedy crack in a random map is too straight in the statistical sense: exponent about 0.46,
where paper is 0.6-0.7 [PM]. The map must therefore have long-range correlation, and the prototype must measure the
exponent.

**Why not a finite-element or MPM model at cut time?** The visible result is two curves and a set of hairs. A field solver
spends nearly all its work on stresses that nobody sees, and would still need the same toughness map for its detail.

## D. Build order, by visible improvement

| # | Step | Files | Proof | Risk |
|---|---|---|---|---|
| 1 | Tear gives two lines: outline and front-skin line, with sign per pull | `app/src/cut/torn.ts`, `app/src/build/types.ts` | Fine correlation under 0.3 and coarse over 0.85, width SD / mean 0.4-0.6, as in A2; blind look beside the two black photos | Clashes with current work on `torn.ts`; narrow letters need the local-width clamp for both lines |
| 2 | Shader draws the band from the second line (a second distance channel) | `app/src/render/shaders/paper.ts`, the piece mask build | Band edge has no noise lattice at 300 and 600 dpi; the present single-line look returns with the switch off | One more texture channel; raster cost |
| 3 | Direction rule and per-paper `tearRatio` | `app/src/cut/torn.ts`, `app/src/model/grain.ts` | 45° tears on newspaper turn 25-35° towards the grain; across/along SD at least 1.5 there | Shapes may drift from the line at high skill, so scale by skill |
| 4 | Fringe length and density by angle to the grain, denser on the back-skin line | shader hair field (`docs/EDGE_FIBRES.md`) | White-on-black fibre photos | Aliasing at small zoom |
| 5 | Scissors, knife and punch lip from `t`, one face only | `app/src/render/shaders/paper.ts`, `app/src/cut/scissors.ts` meta | Real cut-card photos; at most 0.36 `t` on clean cuts | Edges may look too plain at Daycare; keep the chew marks |
| 6 | Fold cracks and small reopening | `app/src/cut/folded.ts`, shader | Fold photos in `references/05-folds-creases` | Few photos show grain |
| 7 | Burn: two exponents, scorch from a smoothed distance | `app/src/cut/burned.ts`, shader | Exponent 0.8-0.9 below the crossover, 0.45-0.6 above; photos in `references/04-burned-edges` | Costs a blur of the distance field |
| 8 | Slivers and flaps lift (hinge, XPBD) | 3D modes | Shadow width against real photos | Only useful when 3D ships |

Steps 1 and 2 belong together: a second line without the shader shows nothing.

## E. Prototype: the torn model of C1

Code: `references/prototypes/edge-tear/` (plain JavaScript, no dependencies, not imported by the app). `stats.mjs` prints the
numbers below, and `render.mjs` makes the pictures. It follows C1, with one addition: small sideways skips when a clump of
fibres comes out at once. Without them the fine edge was too smooth (exponent 0.81 over 0.1-1 mm, against 0.65 with
skips of 0.07 mm) [M].

One stretch of the black card, traced the same way in all three pictures. Both models were given the photo's coarse path,
so the coarse correlation is not a result. The scale of 10 px per mm is assumed.

| | Photo | Today | Prototype |
|---|---|---|---|
| Band width, mean (mm) | 1.37 | 0.55 | 1.22 |
| Width variation (SD / mean) | 0.59 | 0.63 | 0.79 |
| Fine correlation of the two lines | 0.25 | 0.53 | 0.39 |
| Fine roughness of the outer line, SD (mm) | 0.33 | 0.13 | 0.26 |
| Exponent, outer line, 2-12 px | 0.61 | 0.85 | 0.74 |

Prototype alone [M], mean of 8 seeds:

| Check | Result | Wanted |
|---|---|---|
| Exponent, 0.1-1 mm | 0.63 | 0.6-0.75: met |
| Exponent, 1-10 mm | 0.46 | 0.6-0.7: **not met**, the known greedy-crack trap |
| Across / along the grain, newspaper | 1.56 | at least 1.5: met, narrowly |
| Across / along the grain, copy paper | 1.11 | 1.15-1.4: **just missed** |
| Turn towards a 45° grain, newspaper | 28° | 25-35°: met, but this only checks that the rule is coded correctly |
| Same seed gives the same result | yes | yes |

**Time.** For a 286 mm heart outline, five runs of 12 tears gave medians of 14, 24, 36, 45 and 136 ms, on a machine at 100 %
load from other work. The 50 ms target looks reachable, but should be timed again on a quiet machine. Today's `tornCut`
took 82 ms for the same outline under the same conditions, though it does more (local width limits, tear-outs, over-tears).

**What is better than today.** The band has two torn edges. It swells, pinches out, and changes side at pulls, and the
part without a band looks like a real undercut edge.

**What is still wrong.** The photo has a denser, combed fringe, and its band swells more often. The prototype loses its band
completely in places where the photo keeps a thin one. It has no local-width limit, so it is not safe on narrow letters.
Sharp points need rounding first, and crossing lines there leave crumbs that the picture code removes.

**Limits of the comparison.** The settings were tuned against this photo and these measures, so the match is a fit, not
independent proof. "Today" is the app's real `tornCut`, but its band is a transcription of the shader rule, with the
prototype's hairs. It is not a screenshot of the app.

**For the port.** Add the long-range part with the correlated noise the app already has (`LoopFbm`, exponent about 0.65-0.7)
and use the two tips only below about 2 mm. That should repair the 1-10 mm exponent and cost less.
## Questions for the owner

1. **Should the white band appear on only some sides of a torn piece?** Real tears do that. *Recommended: yes. Default to
   "shows on most pulls", because the band is what people recognise as torn paper.*
2. **May a tear leave the drawn line to follow the grain, at low skill?** *Recommended: yes for Daycare to Weekend crafter,
   fading to none at God-like.* **Closed 22 Dec:** built and compared; the difference was too
   small to see, so it was removed.
3. **Could someone tear a few printed sheets beside a ruler?** Eight tears (copy paper and card, along and across, towards
   and away) would replace most estimates here. *Recommended: yes, ten minutes of work; nothing waits for it.*
