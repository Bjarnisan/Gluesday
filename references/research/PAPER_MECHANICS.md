# Paper mechanics for Gluesday: tearing, cutting, burning, folding, crumpling, peeling and wetting

What the research literature says about how real paper breaks, bends and gets wet, measured against
what Gluesday draws today, and what to change. This is strand A of the realism research ("Look for research papers on
ripping and cutting to see if you can gain any more insights for realism"). Strand B (optics, print, real-time
rendering) is in `RENDER_REALISM.md` in this folder. `RENDERING.md` is the older pipeline reference.

Written 2026-12-18 from the strand A research notes (tear-fracture, cut-peel, crumple-fold, hand-precision), their
verification passes, and a measurement of Gluesday's current edges (the measure-edges harness). Every sourced number
below went through a verification pass. Where the verifier corrected a note, only the corrected value is used here.
Numbers worked out for this document are tagged [D] and come from `synth-mechanics/tools/derive_synth.mjs` in the
research scratch folder.

Critic review, 2026-12-18: 21 sources were re-opened and the [D] numbers re-derived (`critic/tools/check.py`). Fixes
are marked "critic" in the text: the crumpled-ball law below 66 mm, the cockle height caveat, Higashi's 17 mm result,
Mallick's slow-tear window, Myllys's r_c, file paths, [E] labels and tolerances on gates, and gates for change items
12 and 13. The full change log went to the lead in the critic's returned report.

Ladder: five names since 18 Dec; older notes used ten.

**Tags**

| Tag | Meaning |
|---|---|
| **[S]** | Stated in the cited source (read in full text, or the abstract where noted). |
| **[fig]** | Read off a figure in the source. Approximate. |
| **[D]** | Derived here or in the notes from sourced formulas. The scripts are in the research scratch folders (`tools/derive*.mjs`, `check_*.py`). |
| **[E]** | Engineering estimate or hypothesis. Not shown by any source. Tune on real photos. |
| **[M]** | Measured on Gluesday's output before the ladder: 300 dpi, printer paper, roughness 0.3, research index 0 / 0.5 / 1 (Daycare, Kindergarten +, Master paper artist; see "Skill names"), straight test edges. |
| **[style]** | A knob for look and feel. The source does not support it as physics for hand work. |

**Skill names.** The skill ladder (`app/src/model/skill.ts`) has five evenly spaced names: Daycare 0, Kindergarten
0.25, Weekend crafter 0.5, Master paper artist 0.75 and God-like 1. Between two names the app shows the nearest one
with + or −, so 0.375 reads "Kindergarten +". Every tool is available at every skill.
- **Research index.** The hand-precision tables below use the study's research index r (0 to 1), not the ladder
  value. They map as r 0 = Daycare 0, r 0.25 = Kindergarten 0.25, r 0.5 = Kindergarten + 0.375, r 0.75 = Weekend
  crafter 0.5 and r 1 = Master paper artist 0.75 (`RESEARCH_KNOTS`, ladder → research [0, 0], [0.25, 0.25],
  [0.5, 0.75], [0.75, 1], [1, 1]).
- **God-like (1) is beyond the data.** It makes no mistakes at all (hand error and gross mistakes × 0,
  `beyondHumanScale`) and is slightly better than the tool physically allows (physical limits × 0.75,
  `beyondPhysicsScale`). A torn edge still shows fibres and a burned one char.
- **The [M] measurements predate the ladder.** Their skill 0, 0.5 and 1 were the generators' own inputs, which are
  research indices, so they are Daycare, Kindergarten + and Master paper artist. God-like was not measured. The cut
  tools have been re-tuned since, so re-measure before using an [M] number as a baseline.

**Calibration rule.** Tune only against real captures: photos or scans tagged as ground truth, never renders.
Before using a reference folder (`references/03`, `08`, `14` and so on), check that each image in it is a real
photo or scan.

---

## 0. The short version

1. **Physical units everywhere.** Every edge effect has a size in millimetres set by the paper (fibre length, process
   zone, thickness) or by the hand and tool (stroke length, steering band). Nothing should be "a fraction of the piece".
   Enlarging a cut-out is physically a different piece cut by the same hand from the same paper. Its fine detail stays
   the same size in mm. Its hand wobble grows more slowly than the piece (about size^0.6). (Section 1.)
2. **The grain changes the path of a tear, not just how rough it is.** A tear bends towards the grain by a rule
   borrowed from crystal shapes (the Wulff construction). Above an anisotropy ratio of about 2, straight tears across
   the grain become impossible and the edge turns into a sawtooth. Gluesday only scales the amplitude, and its
   measured across/along ratio is 1.09-1.32, against a target of at least 1.5 for wrapping paper. (Section 2.)
   Every other tool responds too, by far smaller amounts: folding strongly, scissors and knife weakly, burning
   slightly, laser and die cut hardly at all (decision of 18 Dec, section 4.3).
3. **A torn edge has three bands.** Fibre fringe below about 0.5 mm. A fracture process zone of 0.5-3 mm with
   occasional large jumps. A self-affine (fractal) line above about 2-3 mm, with roughness exponent H ≈ 0.6-0.7.
   Gluesday gets the 1-10 mm exponent right (0.57-0.64) [M]. It has no geometric roughness below 0.25 mm. Its
   0.1-1 mm exponent changes with skill (0.77 / 0.68 / 0.44), although this band is set by the paper. (Section 3.)
4. **Repetition is visible.** The shader noise tile repeats every 28.9 mm at export. The pinking table repeats every
   294 mm. The fibre lattice re-arranges when you zoom, because it is tied to screen pixels. (Section 3.)
5. **Burned edges are smooth below 5-11 mm and rough above.** The front exponent is about 0.85 at short range and
   about 0.5 at long range. Char is about 55 % as thick as the paper. Burn speed goes as 1/thickness. Gluesday's
   burned edge is too jagged at 1-10 mm, and more so at high skill. (Section 6.)
6. **Scissors and knife edges are mostly set by the hand, not the paper.** The paper-scale burr on 0.1 mm paper is
   about 40 µm, which is below a pixel. At the top of the measured range (research 1, now Master paper artist 0.75)
   Gluesday's scissors and knife were 5-20× more precise than the best measured human hand (0.17 mm RMS, an expert
   holding a tool still in the air; a braced hand may do somewhat better). That is right only for God-like (1), which
   makes no mistakes at all; Master paper artist and below should keep the human floor. Its scissors accidental-slit
   rate is about 5× its own design table. (Sections 4-5.)
7. **Crumple facets are wrong in kind.** Real flattened crumples have about 4 corners per facet, 46 % triangles and a
   very broad spread of facet sizes. The current Voronoi bake gives about 6 corners, no triangles and a narrow spread.
   No cheap generator that matches all three is known yet. (Section 8.)
8. **Folds never stay shut.** Printing paper springs back to at least about 36° after a hard press. Fold lines
   across the grain on coated paper crack into a continuous white hairline. (Section 7.)
9. **Peeled glued paper tears into tongues.** Pieces narrower than about 5-20 mm tear through. Wider ones peel or
   delaminate. A torn-up flap narrows into a triangle with a half-angle of 8-25° for printer paper. (Section 9.)
10. **Wet paper keeps 2-10 % of its dry strength.** It tears by pulling fibres out (long feathers, no lip). It
    cockles in cells of about 30 mm (20-40), with a modelled height index of 0.1-0.15 mm and real peaks up to about
    1 mm. A wetted face curls convex within about a second,
    then the sheet flattens as the water soaks through. (Section 10.)

---

## 1. Scale: what changes when a cut-out is enlarged or shrunk

The user asked for edges that update when a cut-out is resized ("Since effects are dependent on scale enlarging and
shrinking a cutout should update the edges"). The research gives a clear model.

### 1.1 What the literature says

**Two kinds of deviation.**

| Band | Set by | Size law | Sources |
|---|---|---|---|
| **Gross** (wobble, drift, overshoot, a missed line) | The hand and the tool: stroke length, steering tolerance, skill | Grows with piece size as size^α. α ≈ 0.6, plausible range 0.35-0.8 **[E]**. The number of visible gross deviations grows as size^(1−α). Per doubling of size: amplitude ×1.52, count ×1.32. | Steering law ([Drury 1971](https://doi.org/10.1080/00140137108931246); [Accot & Zhai 1997](https://doi.org/10.1145/258549.258760)); scissors steering ([Yamanaka & Miyashita 2018](https://doi.org/10.1016/j.apergo.2017.12.018)); circle drawing in children ([Vinter & Mounoud 1991](https://www.unige.ch/fapse/PSY/persons/mounoud/files/AVPM_WannWingSovik_1991.pdf)) |
| **Fine** (fibre fringe, teeth, process-zone jumps, burr, char, damage band) | The paper: fibre length, thickness, bonding, coating | Fixed in mm, whatever the piece size. | [Niskanen et al. 2001](https://doi.org/10.15376/frc.2001.2.1467); [Alava, Nukala & Zapperi 2006](https://doi.org/10.1088/1742-5468/2006/10/L10002); [Mallick et al. 2007](https://doi.org/10.1103/PhysRevLett.98.255502) |

- **Steering.** For a given skill, the speed a hand can hold along a path goes in proportion to the tolerance width
  [S] (Drury; Accot & Zhai). Read in reverse: a cutter on a bigger shape moves faster and uses a wider band. This is
  the best support for size^α, but α itself is a hypothesis **[E]**. The only direct size data are weak: adults
  tracing with a haptic pen erred 2.55 mm on a 65 mm circle and 1.84 mm on 25 mm circles, p = 0.10
  ([Wight et al. 2024](https://digitalcommons.wku.edu/ijesab/vol16/iss3/327), abstract).
- **The crossover** between the gross and fine bands is about one tool stroke: 10-30 mm **[E]**.
- **The hand's floor.** Expert surgeons holding still: 0.17 mm RMS, 0.41 mm maximum
  ([Peral-Gutierrez, Liao & Riviere 2004](https://doi.org/10.1109/IEMBS.2004.1403783), abstract). Physiological
  tremor is about 0.04-0.16 mm RMS.
- **Torn edges are self-affine in the paper itself.** Above about 2-3 mm, a torn line is a fractal with H ≈ 0.6-0.65
  ([Salminen, Alava & Niskanen 2003](https://doi.org/10.1140/epjb/e2003-00111-x); Alava et al. 2006). For a
  self-affine line, the amplitude at a given wavelength is fixed. A longer edge reveals longer wavelengths, so the
  overall amplitude grows as length^H. Doubling the piece multiplies the wander by 2^0.64 ≈ 1.56 **[D]**, which is
  close to the hand's 2^0.6. Relative to the piece, a bigger torn piece looks smoother (×0.78 per doubling).

### 1.2 What changes character with scale

| Phenomenon | Fixed size (mm) | What happens on enlarging | What happens on shrinking | Source |
|---|---|---|---|---|
| Torn fringe, teeth | 0.05-2 mm (fibre length) | Unchanged in mm, so it looks finer relative to the piece | Same mm; on a small piece it dominates | Niskanen et al. 2001; Tanaka et al. 2001 (section 3) |
| Tear process zone, jumps | 0.5-3 mm | Unchanged | Same; strips narrower than about 3 mm are all process zone | Alava et al. 2006 |
| Tear wander | Self-affine above 2-3 mm | Grows as size^0.64 | Shrinks as size^0.64, down to the process zone | Salminen et al. 2003 |
| Grain sawtooth (r > 2) | Tooth length = pull length, 7-30 mm | More teeth | Fewer; below one pull length, a single facet | Takei et al. 2013; [D] |
| Hand wobble (all tools) | None: size^α | ×1.52 per doubling | ÷1.52 per halving, down to the tool's minimum feature | [E] |
| Tool minimum features | Fixed in mm per tool and skill (table 1.3) | Hidden detail reappears | Detail below the minimum is bridged or skipped | [E] from hand data |
| Burned lobes | Smooth below r_c = 5-11 mm | Unchanged per depth | Unchanged per depth | Myllys et al. 2001 |
| Crumple facets, creases | Set by paper and handling (crease length per area) | More facets, same size | Fewer facets | Gottesman et al. 2018 |
| Crumpled ball size | d ≈ 36 mm × (L / 212 mm)^0.8 for L ≥ 66 mm; d ≈ 14 mm × (L / 66 mm) below | Grows sublinearly | Shrinks sublinearly down to 66 mm, then in proportion | Leal & Gomes 2022 plus scaling [D], section 8 |
| Cockle cells | About 30 mm (20-40); height index 0.1-0.15 mm, real peaks up to about 1 mm | More cells | A piece under about 30 mm shows one bump or plain curl | Kajanto 1993 |
| Peel outcome | Tear-through below W* ≈ 5-20 mm width | Wide pieces peel or delaminate | Narrow pieces tear through | [D] from Kruglova et al. 2011 |
| Gravity sag | ℓ_g: copy 4.7-8.6 cm, tissue 2.4-6.5 cm, card 11-19 cm | Pieces larger than ℓ_g drape | Pieces smaller than ℓ_g act as stiff plates | Cerda, Mahadevan & Pasini 2004 |
| Fold reopening | ≥ 36° (angle, size-free) | Lift height grows with flap length, until gravity sag takes over | Lift becomes a small gap | Farain 2020 |

### 1.3 Minimum feature sizes per tool and skill

All values **[E]**, anchored on the hand data (Higashi, Ratcliffe, Faber, Indreica, the hand floor). The index is the
research index of the hand-precision research. Use the "Ladder" column to map it to the skill ladder; the study
column names the group of people each row rests on, not a Gluesday setting.

| Research index | Study group | Ladder | Scissors: radius / spike / gap / hole | Knife: radius / spike / gap / hole | Tear: radius / spike |
|---|---|---|---|---|---|
| 0 | Younger than any group studied (extrapolated) | Daycare 0 | 12-15 / 10-12 / 8-10 / skipped | 3-4 / 4-5 / 1 / ≥ 4 | 25-30 / 15-20 |
| 0.25 | Children aged about 5 in the studies | Kindergarten 0.25 | (interpolate) | (interpolate) | (interpolate) |
| 0.5 | Children aged 7-8 in the studies | Kindergarten + 0.375 | 5-6 / 3-4 / 3 / ≥ 12 | 1-1.5 / 1.5-2 / 0.6 / ≥ 1.5 | 10-15 / 8-10 |
| 0.75 | Ordinary adults in the studies | Weekend crafter 0.5 | (interpolate) | (interpolate) | (interpolate) |
| 1 | Experts in the studies | Master paper artist 0.75 | 1.5-3 / 0.8-1 / 1-1.5 / ≥ 3-5 | 0.3-0.5 / 0.5 / 0.3 / ≥ 0.6-1 | 5-8 / 4-6 (gap 5; holes: no data) |
| beyond the data | none | God-like 1 | 1.1-2.25 / 0.6-0.75 / 0.75-1.1 / ≥ 2.25-3.75 | 0.23-0.38 / 0.38 / 0.23 / ≥ 0.45-0.75 | 3.75-6 / 3-4.5 (gap 3.75) |

The God-like row is the Master paper artist row × 0.75 (the God-like rule, not data).

- **Gross deviation rate**, visible events per 100 mm of cut [E]: about 4-6 (index 0), 1.5-4 (0.25), 0.25-0.7 (0.5),
  0.15-0.25 (0.75), about 0.02 (1; an assumption with no data), and none at God-like. The anchors are Faber et al.
  2025 (median 6, 3 and 1 mistakes per wavy line by children aged 5, 6 and 7-8; line length assumed 150-250 mm), and
  Indreica 2023 (55 % of 10 cm flowers cut by adults showed a visible deviation).
- **Line-following half-band** for scissors [E]: ±3-6 / ±2-3 / ±1 / ±0.5-1 / ±0.25 mm at index 0 / 0.25 / 0.5 / 0.75
  / 1. For a knife, freehand: ±3 / ±1 / ±0.25-0.5 mm at index 0 / 0.5 / 1. God-like has no hand error (× 0).
- **Steering tunnels** ([Higashi & Kanai 2020](https://doi.org/10.1587/transinf.2019IIP0020), knife on copier paper):
  13 mm tunnels count as easy and 5 mm as narrow; at 17 mm novices and experts alike cut accurately. The novice slope
  of the steering law (0.0322) was 5.65× the expert slope (0.0057), computed from the fitted slopes; the paper's text
  gives a different multiple, probably a typo (critic check). Read as a band at equal speed, a novice needs about 5.6×
  the width **[E]**.
- **Re-key to the ladder.** The hand-precision index is a population (research) index, not the ladder value.
  `model/skill.ts` converts once (`ladderToResearch`): index 0.25 lands on Kindergarten (0.25), 0.5 on
  Kindergarten + (0.375), 0.75 on Weekend crafter (0.5) and 1 on Master paper artist (0.75). God-like (1) goes beyond
  the human data: no mistakes, and the tool's physical limits × 0.75.
- **Do not derive radius from facet length.** The scissors minimum radius R_min = c²/(8s) (c = chord length, s =
  sagitta tolerance) gives 13.5 / 7.6 / 6.1 / 3.1 mm from the facet lengths in `scissors.ts` **[D]**. That is circular,
  because those facet lengths are Gluesday's own guesses. Use the table above instead.

### 1.4 What Gluesday does today [M]

- 75-95 % of the edge variance sits at wavelengths of 10-100 mm. It comes from the `region.ts` margin noise
  (wavelengths 18-80 mm by tool and skill) plus the `torn.ts` wander. This is the gross band.
- Amplitudes are already in mm (`pxPerMm`), so a resized piece re-cut at the new size keeps the fine band in mm.
  But no rule says how the gross band should grow. Contactdesign's ADDED REQ 3 asks for one.
- The torn fibre lattice is tied to `pixMm`, so it re-arranges with zoom. The shader noise tile (256 texels) puts a
  28.9 mm period on the torn fibre placement at export.

### 1.5 Gap and recommended change

1. **Split every tool's deviation into a gross term and a fine term.** Gross: amplitude A_g(skill) × (S/S₀)^α, with
   α = 0.6 [E], where S is the piece's size (for example √area or its stroke length) and S₀ = 100 mm. Fine: fixed mm
   per paper. Contactdesign's ADDED REQ 3 has the threshold (rebuild when the scale changes by more than about
   ±12-15 %, with hysteresis) and keep-rank add and remove of features. Use that.
2. **Count, not only amplitude.** Gross events (slits, overcuts, restarts, bites) per piece go as size^(1−α).
   Keep each event's rank in a seeded list, so that enlarging adds new events and shrinking removes the lowest-ranked
   ones. The others stay where they were.
3. **Minimum features in mm**, from table 1.3, re-keyed to the ladder. The `region.ts` closing radius and hole
   keep-radius already are in mm. Make every tool read one table.
4. **Anchor all noise in paper mm**, never in screen or mask pixels. Seed by piece, sample by arc length in mm.
5. **Cost.** Large (3-5 days), mostly in `cut/index.ts`, `cut/region.ts` and the per-tool files. It is the core of
   contactdesign REQ 3.

**Gates** (from contactdesign REQ 3, plus the research): at least 70 % of features keep their identity per doubling;
gross amplitude follows size^α within ±15 %; the fine-band spectrum below 3 mm is unchanged within ±10 %; no rebuild
for a scale change inside the threshold.

### Illustration ideas (scale)

1. **Same paper, three sizes.** One torn heart at 25, 50 and 100 mm, drawn at the same mm scale and normalised to the
   same height. Numbers: wander ×1.56 per doubling (H 0.64); fringe 0.5-1.5 mm at all three. An interactive slider
   for size shows the fringe staying put while the wobble grows.
2. **Two-band spectrum.** A log-log plot of edge power against wavelength from 0.05 to 200 mm, with a fine band below
   3 mm (fixed) and a gross band above 10-30 mm that slides up as size^(2α) when the size slider moves.
3. **Minimum-feature ladder.** A star shape cut with scissors at Daycare (0), Kindergarten + (0.375, research 0.5),
   Master paper artist (0.75) and God-like (1), with spikes of 10, 4, 1 and 0.75 mm and gaps of 8, 3, 1.5 and 1.1 mm.
   Features below the tool's minimum get bridged in the drawing.
4. **Steering tunnel.** Tunnels 1, 5, 9, 13 and 17 mm wide, with a novice and an expert speed line (slopes 0.032 and
   0.0057 s per unit of D/W).

---

## 2. Grain (anisotropy): one cause, many effects

Machine-made paper has most of its fibres along the machine direction (MD, the grain). Across it is the cross
direction (CD). This one fact changes tears, folds, curls, cockles, moisture expansion and peel outcomes.

### 2.1 What the literature says

**Tear path: the Wulff rule.**
- When a thin sheet is torn (trouser tearing), the energy released is G = 2(F/t)·cos(ψ − α). Here F is the pull
  force, t the thickness, α the pull direction and ψ the crack direction. The elastic anisotropy drops out: only the
  anisotropy of fracture energy Gc(ψ) matters [S] ([Takei, Roman, Bico, Hamm & Melo 2013](https://doi.org/10.1103/PhysRevLett.110.144301),
  on polypropylene film, not paper).
- The crack runs where G/Gc is largest. With Gc(ψ) = cos²ψ + r·sin²ψ (ψ from the grain; r = fracture energy
  across ÷ along), the direction solves tan(α − ψ) = Gc′(ψ)/Gc(ψ) [D, sign corrected by the verifier]. The crack
  always bends **towards** the grain. The rule matches measured tear paths
  ([Ibarra, Roman & Melo 2016](https://doi.org/10.1039/C6SM00734A); its cos² fit could not be checked in the text).
- Takei et al. show that strong anisotropy makes whole sectors of directions **forbidden**. A crack forced along one
  makes a sawtooth of two allowed directions. Cracks pick a locally best direction, and history (where it started)
  decides between several [S].
- For the cos² form, the local test (Gc + Gc″ < 0) makes directions near straight across the grain forbidden once
  r > 2 [D]: 71-90° from the grain at r = 2.5, 66-90° at r = 3. If code takes the global best direction instead
  (the argmax of G/Gc over all angles), the band is wider: 66-90° at r = 2.2, 55-90° at r = 2.5 and 45-90° at r = 3
  [D, `synth-mechanics/tools/derive_synth.mjs`]. Both agree that cross-grain tears in strongly oriented paper cannot
  run straight.

Crack direction ψ (degrees from the grain) for a pull at α, from the global rule [D]:

| r | α = 15° | 30° | 45° | 60° | 75° | 85° |
|---|---|---|---|---|---|---|
| 1.0 | 15 | 30 | 45 | 60 | 75 | 85 |
| 1.3 | 9.5 | 19.6 | 31.2 | 45.4 | 64.3 | 80.8 |
| 1.5 | 7.6 | 15.8 | 25.4 | 37.8 | 55.9 | 75.8 |
| 2.0 | 5.1 | 10.6 | 17.4 | 26.4 | 40.2 | 56.5 |
| 2.5 | 3.8 | 8.0 | 13.2 | 20.4 | 31.5 | 44.0 |
| 3.0 | 3.1 | 6.5 | 10.7 | 16.7 | 26.2 | 36.8 |

The largest deflection (α − ψ) is about 22° at r = 1.5 and about 35° at r = 2, at crack angles of about 35-39°.

**Roughness by direction.** Five commercial papers broken in tension: newsprint H = 0.73 across the fibres and 0.65
along them; towel 0.78 / 0.71 and silk 0.94 / 0.90 (the authors call these "probably" anisotropic); coated (couché)
0.74 / 0.74 and sulfite 0.80 / 0.77, equal within error [S]
([Menezes-Sobrinho, Couto & Ribeiro 2005](https://doi.org/10.1103/PhysRevE.71.066121)). Cracks across the fibres
left many more long protruding fibres than cracks along them [S]. Long-fibre papers had a lower H.

**Process zone and strength by direction**
([Coffin, Li & Li 2013](https://doi.org/10.15376/frc.2013.2.637); "MD-loaded" means the crack runs across the grain):

| Sheet | Process zone, crack across grain | Crack along grain | Tensile MD/CD |
|---|---|---|---|
| Copy paper, 77 g/m² | 2.3 mm | 5.0 mm | 1.5 |
| Newsprint, 46 g/m² | 1.8 mm | 4.0 mm | 4.8 |
| Paperboard, 200 g/m² | 2.6 mm | 6.5 mm | 2.7 |
| Tissue, 22 g/m² | 4.2 mm | 7.0 mm | 1.3 |
| Polypropylene film | 0.23 mm | – | – |

The process zone is 1.7-2.5× longer for cracks running along the grain. It is a fitted model length, so use the
ratio, not the absolute size, for shading.

**Other grain effects.**
- Bending stiffness MD/CD ≈ 2-2.3 for machine papers and about 1 for handmade
  ([Wahlström 2009](https://doi.org/10.15376/frc.2009.2.1039), FRC proceedings; see the references). Curl or roll radius is 1.26-1.52× larger when bending along the MD [D].
- Moisture expansion CD/MD can reach about 7 ([Lindner 2018](https://doi.org/10.1007/s10853-017-1358-1), review).
- Fold lines across the grain on coated paper crack into long connected lines (section 7).
- Scissors cutting is barely affected by grain (one test, on board; section 4). How much each tool responds is
  settled in the decision of 18 Dec (section 4.3).

### 2.2 Per-paper starting values

All r values are **[E]** starting points (the notes' S12 suggestions, bounded above by the tensile ratios).
Fit them on real photos of 45° tears: the measured deflection inverts the rule for r.

| Gluesday paper | r (tear) | ΔH (across − along) | Fringe across vs along | MD/CD stiffness | Hygro CD/MD |
|---|---|---|---|---|---|
| newspaper | 2.2-3 | 0.08 | more and longer across | 2-2.3 | 2.5-4 |
| wrapping | 2.2-3 | 0.08 | more and longer across | 2-2.3 | 2.5-4 |
| kraft | about 2 | 0.05 | more across | 2-2.3 | 2.5-4 |
| printer, magazine | 1.3 | 0.03 | slightly more across | 2 | 2.5-4 |
| cardstock, matte-photo, glitter | 1.5 | 0.02 | slight | 2 | 2.5-4 |
| construction, parchment | 1.5 | 0.04 | more across | 2 | 2.5-4 |
| tissue | 1.2 | 0.04-0.07 | more across | 1.3 | 4-7 |
| watercolour (mould-made cotton) | 1.0-1.1 | 0 | none | about 1 | about 1 |
| glossy-photo, foil, vellum | 1.0-1.1 | 0 | none | 1-1.5 | low |
| cardboard | 1.5-2 | 0.02 | slight | 2.7 (board tensile) | 2.5-4 |

### 2.3 What Gluesday does today [M]

- `cut/context.ts grainFactor` scales amplitudes only: 0.55 along the grain (0.4 for newspaper), 1.15 across.
  The grain never changes the direction of a tear, the exponent or the fringe density.
- Measured across/along SD ratio for torn edges: 1.09-1.32 overall, at most 1.44 for the tool part alone, against an
  intended value of about 2.1. For the same seed, along and across edges correlate at r = 0.97-0.99: the grain only
  rescales the same shape.
- Scissors, knife, burned, pinking and deckle edges have a ratio of exactly 1.00.
- The render grain comes from a hash of the layer id (`Renderer.ts`, `hash01(layer.id, 'grain')`). Image layers
  already pass the same angle to the cutter (`build/imageSources.ts` `layerGrainAngle`, critic check). Any source
  without a `grainAngle` falls back to a draw from the paper or piece seed (`cut/index.ts:75-76`), and there the two
  can disagree on one piece.

### 2.4 Gap and recommended change

1. **Direction model at the pull stage** of `torn.ts` (the pull chords, around lines 83-134).
   - For each pull, take the intended direction α from the outline tangent, relative to the piece's grain angle.
   - Solve ψ = α − atan[(r−1)·sin2ψ / (cos²ψ + r·sin²ψ)] with 2-3 fixed-point iterations, starting from the
     previous pull's direction (history picks the branch, as Takei et al. propose). Check value: r = 1.5 and α = 60°
     gives ψ ≈ 38°.
   - Let the pull's chord drift at ψ, and let the hand re-aim at each pull boundary. The sawtooth period is then the
     pull length (7-30 mm), and the tooth height is about pull length × tan(α − ψ) × (1 − steering) **[E]**, where
     steering grows with skill. Where α is in the forbidden band, alternate between the two allowed facets.
   - This should produce the 5-30 mm saw-teeth seen on long diagonal tears of posters (`references/03` notes; check
     that the images are real photos).
2. **Exponent by direction.** `rough` gets H = H₀ + ΔH·(|sin(edge − grain)| − 0.5), with ΔH from table 2.2.
3. **Fringe by direction.** Hand the renderer a fringe density and length scaled by about 0.8 + 0.4·|sin| **[E]**
   (the source gives "many more" fibres across, with no number).
4. **One grain per piece.** Store the grain angle on the piece (or sheet, with copies keeping the sheet's grain) and
   use it for both the cut and the render.
5. **Cost.** Medium: 2-3 days for `torn.ts`, `context.ts` and `model/papers.ts` (add `grainRatio`, `grainDH`).

**Gates.**
- Wrapping and newspaper: across/along SD ratio at least 1.5 over 1-30 mm (target about 2). Printer: 1.15-1.4.
  Coated, photo and foil: 1.0-1.1. **[E]**: these targets rest on the code's own intended 2.1 and on the [E] r values
  of table 2.2, not on a measured ratio. Re-set them once 45° tears on real newsprint have been photographed.
- On newspaper (r ≥ 2.2) a tear aimed at 45° shows facets whose mean direction is 25-35° closer to the grain than the
  aim, in teeth of 7-30 mm. The 25-35° band is the Wulff rule's output for r 2.2-3 (27.6° at r 2.0, 34.3° at r 3.0,
  critic re-derivation), so it tests the implementation, not the physics; r itself is [E].
- Newspaper: ζ(0.2-2 mm) across minus along = 0.06-0.10 (Menezes-Sobrinho et al. 2005 measured 0.73 − 0.65 = 0.08 on
  newsprint; other methods gave differences of 0.08-0.10).
- Same piece, same grain angle in the cut and the render.

### Illustration ideas (grain)

1. **The Wulff plot.** The polar curve of 1/Gc for r = 1, 1.5, 2.5 and its convex hull, with the forbidden sector
   shaded (55-90° at r = 2.5 by the global rule; 71-90° by the local test). An interactive slider for r and a pull
   arrow; the crack arrow snaps to the result in the table above.
2. **Tear aimed at 45°.** Three sheets (r = 1, 1.5, 2.5) with the same 120 mm aim line. The r = 2.5 sheet shows a
   sawtooth with 15 mm teeth deflected about 32° towards the grain.
3. **Fibre pictogram.** A top view of oriented fibres with a crack along them (bonds break, short pull-outs) and
   across them (the crack zig-zags, fibres slide out). Process zone 2.3 vs 5.0 mm drawn to scale for copy paper.
4. **Newsprint vs coated.** Two torn edges side by side with H = 0.65 / 0.73 (newsprint, along / across) and
   0.74 / 0.74 (coated).

---

## 3. Tearing

### 3.1 What the literature says

**The torn line is a fractal above a few mm.**
- Long crack lines in paper webs are self-affine with ζ ≈ 0.6 [S], but only above about 2-3 mm
  ([Salminen, Alava & Niskanen 2003](https://doi.org/10.1140/epjb/e2003-00111-x), abstract; cross-checked in the
  Alava et al. review).
- Below about 0.1 mm the paper acts as a 3D network and the crack is not a line. Damage spreads over a fracture
  process zone (FPZ) of up to 2-3 mm, with steep gradients and overhangs [S]
  ([Alava, Nukala & Zapperi 2006](https://doi.org/10.1088/1742-5468/2006/10/L10002)).
- On fax paper scanned at 16 µm, H = 0.64 for fast and 0.70 for slow tears, over a usable window of 0.16-1.6 mm
  for fast tears and 0.16-0.8 mm for slow ones. Above the window the local slope drifts towards 0.5. The local slope has an extremum at about 0.5 mm; the authors ask
  whether that is the fibre length [S] ([Mallick et al. 2007](https://doi.org/10.1103/PhysRevLett.98.255502)). The "fast"
  regime is dynamic fracture at about 300 m/s. Hand tears are almost certainly in the slow class, so a speed-based
  H is only a style knob **[style]**.
- Small-scale jumps have fat tails. Structure-function exponents follow ζₙ = nH − λn² with H = 0.64 and λ = 0.026
  [S] ([Bouchbinder, Procaccia, Santucci & Vanel 2006](https://doi.org/10.1103/PhysRevLett.96.055509)). So
  ζ₄ ≈ 2.14 instead of 2.56 for a plain fractal [D]. Alava et al. argue this applies only below the 2-3 mm crossover.
- A greedy, directed crack (the tip always steps to the weakest neighbour) gives ζ ≈ 0.46, close to a random walk
  [S] (Alava et al. 2006). Branching and a process zone are needed for paper's 0.64. Graphics methods that grow
  tear detail by a greedy walk over noise are an analogy to that case, so keep Gluesday's spectral (fBm) edge.

**Fibres at the edge.**
- The damage zone around a crack scatters light (broken bonds). Its total width, both sides, is about 1.2 × the
  length-weighted fibre length [S] ([Niskanen, Kettunen & Yu 2001](https://doi.org/10.15376/frc.2001.2.1467)). Per
  edge that is about 0.6 × fibre length: about 0.5 mm for copy paper and 1.2-1.8 mm for kraft [D]. It was shown only
  in silicone-impregnated (translucent) sheets, so its strength on dry paper is unknown.
- Fibres stick out of the fracture line by about 0.5-0.9 × the length-weighted fibre length (TMP 0.86 mm; pure kraft
  1.40-1.98 mm) [S] ([Tanaka, Hiltunen, Kettunen & Niskanen 2001](https://doi.org/10.15376/frc.2001.2.1403)). It is
  not clear whether this width is per edge or both sides.
- The in-plane fracture energy is roughly 20-200× the out-of-plane (Scott bond) energy [D]. So peeling a thin skin off
  one face while a crack runs is cheap. That fits the one-sided white lip on torn printed paper, but no source was
  found on which face gets the lip or how wide it is.

**How a crack moves.**
- Slow cracks in fax paper are intermittent: the tip waits, then jumps. Jump sizes run from about 0.1 to 10 mm [fig],
  with p(s) ∝ s^(−3/2)·e^(−s/ξ). The cut-off ξ grows as the load nears critical [S]
  ([Santucci, Vanel & Ciliberto 2004](https://doi.org/10.1103/PhysRevLett.93.095505);
  [Santucci et al. 2006](https://doi.org/10.1209/epl/i2005-10575-2)). These were constant-force creep tests on very dry
  paper, so for a hand rip it is a style model.
- A very slow tear held near the ear is a series of discrete clicks; a fast tear is an avalanche of clicks [S]
  ([Corte, Blinco & Hurst 1981](https://doi.org/10.15376/frc.1981.2.571)).
- Recorded tears have a roughly flat spectrum. Graphics work synthesises them as white noise × r^100 (r uniform in
  [0, 1]), with gain and pitch growing linearly with tear speed [S]
  ([Lejemble et al. 2015](https://doi.org/10.1145/2822013.2822029)).

**Special tear shapes.**
- A blunt tool pushed through a clamped sheet makes the crack oscillate with a wavelength of 1.15-1.5 w and an
  amplitude of 0.75-0.95 w, w being the tool width, for w from 0.3 to 50 mm [S]
  ([Roman 2013](https://doi.org/10.1007/s10704-013-9869-5), review;
  [Tallinen & Mahadevan 2011](https://doi.org/10.1103/PhysRevLett.107.245502)). A finger (w about 15-18 mm) gives
  a zig-zag of about 20-25 mm [D].
- A flap pulled up from a glued sheet tears into a triangle (section 9).
- A ruler steers a tear only over a range of pulling directions; outside that range the crack leaves the ruler.
  Anisotropy and bending stiffness shift the range [S]
  ([Ibarra et al. 2021](https://doi.org/10.1103/PhysRevMaterials.5.025601), polypropylene film). For a
  ruler-guided tear this means a straight edge with occasional sudden excursions (an event, not a wobble) **[E]**.
- No study measured how far a freehand tear strays from a drawn line, so the tear rows of table 1.3 are
  extrapolations.

**Wet and humid paper.** Humid paper is ductile and dry paper brittle [S]
([Alava & Niskanen 2006](https://doi.org/10.1088/0034-4885/69/3/R03), abstract). Wet paper fails mostly by fibres
pulling out and bonds failing, not by fibres breaking [S]
([Lin et al. 2022](https://doi.org/10.1007/s10570-021-04355-y)). Untreated paper keeps about 2-10 % of its dry
strength when wet (one study gives 5 %) [S/E] ([Francolini et al. 2023](https://doi.org/10.3390/ijms24119268)).

### 3.2 What Gluesday does today [M]

`cut/torn.ts`: pulls of 7-30 mm; `wander` (H 0.85, 8-60 mm); `rough` (H 0.68, 0.09-7 mm); `teeth` (0.22 mm);
`rip` tanh steps at 9-18 mm; kids' bites; over-tear slits.

| Measure | Research 0 (Daycare) | 0.5 (Kindergarten +) | 1 (Master paper artist) | Literature |
|---|---|---|---|---|
| SD along the grain (mm) | 1.64 | 0.96 | 0.385 | – |
| SD across the grain (mm) | 1.78 | 1.08 | 0.48 | ratio ≥ 1.5 wanted for oriented papers |
| ζ over 1-10 mm | 0.61 | 0.64 | 0.57 | 0.6-0.65 (good) |
| ζ over 0.1-1 mm | 0.77 | 0.68 | 0.44 | 0.64-0.70, and set by the paper, not the skill |
| Overhangs (research ≥ 0.5) | – | 0 | 0 | real edges have overhangs within the 0.5-3 mm FPZ |

- The spectrum drops by 430× between wavelengths of 0.285 and 0.113 mm: there is no geometric roughness below about
  0.25 mm. The cause: the LoopNoise wavelength equals its node spacing. There is a spectral line at 0.220 mm (the
  `teeth` noise).
- The fringe is drawn by the shader only, with a median length of about 0.22 mm.
- The white lip is driven by noise on every edge. It is not one-sided, and it ignores skill and grain.
  `CutResult.meta` is only read by debug code.
- The shader noise tile (256 texels) gives the torn fibre placement a 28.9 mm period at export. The fibre lattice is
  tied to `pixMm`, so it re-arranges with zoom.
- Paper values: `tearFiberMm` printer 0.9, kraft 1.8, newspaper 1.1, tissue 1.5, watercolour 2.2.

### 3.3 Gap and recommended change

1. **Grain** (section 2). Highest value.
2. **Fine band from the paper, not the skill.** Make the 0.1-3 mm band depend only on the paper (fibre length,
   anisotropy), so ζ(0.1-1 mm) stays at 0.6-0.75 at every skill. Skill should act on the gross band.
   Cost: small to medium.
3. **Roughness down to the fibre scale.** Continue the spectrum below 0.25 mm to about 0.05 mm, either in geometry
   at export resolution or in the shader as an arc-length noise in mm. Replace the `teeth` lattice by jittered
   (Poisson) spacing, so the 0.220 mm line disappears. Cost: medium.
4. **Fat tails below 2-3 mm.** Replace the `rip` tanh steps by jumps with a heavy-tailed size law, band-limited to
   0.2-3 mm (for example Student-t with about 3 degrees of freedom, or log-normal multipliers with variance set by
   λ = 0.026). Allow small overhangs inside this band. Cost: small to medium.
5. **One law above 3 mm.** Either lower `wander` to H 0.6-0.65 so the edge is one power law, or keep 0.85 on purpose
   as "hand steering" and say so. The notes found the top `rough` octave about 1.5× above the extrapolated wander line
   at the 7-8 mm join [D]: remove that bump either way.
6. **No repetition, no zoom dependence.** Anchor fibre placement in paper mm with a hash per piece, not a 256-texel
   tile; check that the 600 dpi export has the same fibres as the 300 dpi export.
7. **One-sided lip.** On a torn pair, put the lip on the face that was pulled towards the viewer, per pull, and let
   it switch only at pull boundaries **[E]**. Its width should scale with the damage band. Its probability and width
   follow skill and grain. Needs the photo test in open question 1.
   - Photo check (critic): the ground-truth photos in `references/03` show the band widest on convex tongues and
     pinching to zero in notches (`white-core__black-paper-jagged-tear-white-fibres__unsplash.jpg`, 0-4 mm on black
     card), and switching sides along one strip on coated paper
     (`collage__torn-magazine-pages-collage__pexels.jpg`, 1-4 mm). So also couple the width to the signed outline
     curvature, and do not hold it constant within a pull.
8. **Damage band.** A faint lightening and desaturation inside the torn edge, about 0.6 × fibre length per edge,
   1.7-2.5× wider along the grain, narrow on coated and beaten papers, wide on tissue. Strength must be fitted on
   photos (uncalibrated). Do not change `tearFiberMm` without photos: the S9 data do not show 0.9 mm to be too long
   for printer paper.
9. **Wet mode.** A wet tear: long feathered fibres (pull-out, about 1-2 × fibre length **[E]**), no lip, no teeth,
   rounded shape. A dryness factor moves between sharp and soft.
10. **Poke and finger tears** (if a tool or animation ever needs them): zig-zag of 1.15-1.5 w and amplitude
    0.75-0.95 w, with w the tool width.

**Gates.** ζ(0.1-1 mm) 0.6-0.75 at every skill; ζ(1-10 mm) 0.55-0.7; no spectral line or cliff between 0.05 and
1 mm; ζ₄/(2ζ₂) in 0.88-0.94 below 2-3 mm and 0.97-1.03 above (the source's λ = 0.026 ± 0.002 alone gives
0.90-0.92 [D]; the wider band allows for estimation noise on a 100-200 mm edge [E]; average at least 10 seeds); no
autocorrelation peak above 0.15 at lags of 5-500 mm; identical fringe at 300 and 600 dpi.

### Illustration ideas (tearing)

1. **Three bands of a torn edge.** One 60 mm torn edge zoomed at three levels: 60 mm (fractal wander, H 0.64),
   5 mm (jumps and overhangs within a 2-3 mm process zone), 1 mm (fibres of 0.5-2 mm sticking out). Bands labelled
   in mm.
2. **Structure-function plot.** log S_q(ℓ) against log ℓ for q = 1, 2, 4, from 0.1 to 30 mm, showing slopes 0.64,
   1.18 and 2.14 below 2-3 mm and 0.64·q above.
3. **Jumping crack.** An animation of a tear tip that waits and jumps, with jump sizes drawn from p(s) ∝ s^−1.5·e^(−s/ξ)
   (ξ from 0.5 to 10 mm), each jump making a click in a waveform strip below.
4. **Damage band.** A cross-section of a torn edge with fibres pulled out by 0.5-0.9 fibre lengths, a whitened band
   of 0.5 mm (copy) or 1.5 mm (kraft), and the one-sided lip.

---

## 4. Scissors

### 4.1 What the literature says

- **The cut edge.** Shearing 0.45 mm white-coated board with a punch and die, which works like a pair of blades
  ([Mitsomwang & Nagasawa 2014](https://doi.org/10.1299/jamdsm.2014jamdsm0026)) [S]:
  - the face the tool presses into is rounded over to a depth of about 0.4 × thickness;
  - the sheet separates after the tool has gone 0.68-0.73 × thickness in;
  - the roll-over is on the upper face of one part and the lower face of the other, so the two edges are mirror
    images;
  - with zero or positive (loose) clearance, many long single fibres are pulled out of the edge ("whiskers"); with
    overlapping blades there are far fewer, and those measured were 200-400 µm long. Positive-clearance whisker
    lengths are only in a figure.
  Scaled by 0.4 × thickness, the roll-over is about 40 µm on 0.1 mm printer paper and about 120 µm on 0.3 mm card
  [D]. On thin paper that is below a pixel at normal zoom.
- **Dull or loose scissors.** For hair-cutting scissors on nylon string, a looser pivot screw increased the
  clearance and the cutting load, and a dull edge squashed the string before cutting it [S]
  ([Inoue et al. 2006](https://doi.org/10.9773/sosei.47.69), abstract). That a loose pair folds paper into the gap,
  giving a chewed edge, is an inference **[E]**.
- **Cutting is stepwise.** Robot-driven scissors on paper: fracture toughness 4.9 kJ/m² at 0.1 mm thickness; the
  cut alternates between deformation and rupture, so the force fluctuates [S]
  ([Mahvash et al. 2008](https://doi.org/10.1109/TBME.2007.908069)). This is a mechanism for the small steps that
  `scissors.ts` draws, but the source gives no step spacing.
- **Grain.** Cutting direction (0°, 45°, 90° to the grain) barely changed the edge in the board test, at one
  clearance only. "No grain factor for scissors" is a reasonable default, not a proven fact for thin oriented paper.
  Section 4.3 records the decision of 18 Dec for every tool.
- **The hand.** Cutting time along a path follows the steering law (Drury's form, MT = a + b·A/W)
  ([Yamanaka & Miyashita 2018](https://doi.org/10.1016/j.apergo.2017.12.018), abstract). Children cut inside circles
  whatever the line thickness; programmes for 5-6-year-olds start on 3 mm lines, and grade-1 lines are at most 1 mm
  wide ([Ratcliffe, Franzsen & Bischof 2011](https://doi.org/10.17159/2310-3833/sajot/v41i2a19742)). Dutch children
  made a median of 6 mistakes per wavy line at age 5, 3 at age 6, 1 at ages 7-8 and 0 at ages 9-10
  ([Faber et al. 2025](https://doi.org/10.3390/bs15040489)). Of 116 adult students cutting a 10 cm flower, 55 %
  showed a visible deviation ([Indreica 2023](https://doi.org/10.31926/but.ssl.2023.16.65.2.2)).

### 4.2 What Gluesday does today [M]

| Measure | Research 0 (Daycare) | 0.5 (Kindergarten +) | 1 (Master paper artist) |
|---|---|---|---|
| SD along a straight edge (mm) | 1.71 | 0.50 | 0.032 |
| Bias (outward) | +2.8 mm | small | small |
| Restarts per 100 mm | 9.3 | 3.1 | 0.43 |
| Accidental slits per metre (design table: about 4 / 2.5 / 0.8) | 19.4 | 0.81 | 0 |
| Concave corners with an overcut, mean length | 97 %, 4.0 mm | 69 %, 2.0 mm | 16 %, 0.34 mm |
| Across/along ratio | 1.00 | 1.00 | 1.00 |

- At research 0.5 (Kindergarten +) the SD (0.50 mm) matches the hand band of about ±1 mm. At research 0 (Daycare)
  the SD of 1.71 mm is inside the ±3-6 mm band.
- At research 1 (Master paper artist) the SD (0.032 mm) is about 5× below the measured human floor (0.17 mm RMS).
  Only God-like may go below that floor.
- No burr or roll-over; the crush is shading only.

### 4.3 Gap and recommended change

1. **Slit rate.** 19.4 per metre at research 0 (Daycare) against the table's 4: find the multiplier (possibly `rf` or
   the per-px conversion in `scissors.ts accidental`). Gate: within ±30 % of the table. Cost: small.
2. **Bias.** Separate "leaves a margin" (a choice, outward) from "follows the line" (an error). On a drawn line,
   children's error on convex curves goes inward (Ratcliffe). Gate: the mean signed error on the line is within
   0.2 × half-band of zero unless a margin is set, and inward on circles below Kindergarten + (ladder 0.375, the
   same research index 0.5 as before: the children aged 7-8 in the studies) **[E]**. Cost: small.
3. **Human floor.** From Master paper artist (0.75) down, hand error should not fall below about 0.15 mm RMS. Only
   God-like (1) goes below it: the hand error ramps to none between 0.75 and 1 (`beyondHumanScale`). Cost: small
   (tables). The 0.17 mm figure is for an unsupported hand holding a
   tool still in the air (3D RMS; per-axis tremor 76-101 µm). A hand braced on the table while cutting can do better,
   so treat 0.15 mm as a conservative floor for the look, not a measured limit for paper cutting **[E]**.
4. **Roll-over and mirror image.** For stock of 0.25 mm and up, a rounded roll-over of about 0.4 × thickness on
   one face and a slightly raised fracture rim on the other, constant along a stroke and flipping when the cutter
   reverses direction; the offcut gets the mirror image. A "loose or dull scissors" knob adds sparse single-fibre
   whiskers of 0.2-0.4 mm (longer, up to about 1 mm, is **[E]**) and a wider crush band. The roll-over is the same
   in every direction (the board test); the grain touches only the fine fuzz (decision below). Cost: small (meta
   plus shader).
5. **Gross events scale** as size^(1−α) (section 1). Cost: part of the scale work.

**Decision 18 Dec: every tool responds to the grain, by very different amounts.** The contact design (section 5.2,
design notes, not in repo) applies one shared `grainFactor` to every tool (along 1 − 0.6 × anisotropy, across 1.15,
so 2.9× on newsprint and wrapping), including scissors drift and the burned char width. Earlier versions of this
document kept scissors and burning at exactly 1.00. Both were half right. The grain belongs to the paper, so it shows
wherever the paper itself gives way: tears, fold cracks, fibre fuzz. It does not steer the hand, so hand drift,
wobble and gross mistakes are the same in every direction. This fits the user's report that wrapping paper is much
easier to cut along the grain: along it the thin, oriented sheet parts just ahead of the blades and the cut glides;
across it every fibre has to be sheared, and any split ahead of the blades veers off towards the grain **[E]**.
R below is the across ÷ along ratio at anisotropy 1 (newsprint, wrapping). Other papers use
1 + (R − 1) × anisotropy × |sin(edge − grain)|, so a paper with no grain (foil) is exactly 1 in every direction.
Tears are the exception: they use the per-paper r of table 2.2 and the gates of section 2.4.

| Tool | What the grain changes | R at anisotropy 1 | Basis |
|---|---|---|---|
| Tearing | path (Wulff rule with the per-paper r of table 2.2), wander, exponent, fringe, damage band | strong: wander SD about 2 (at least 1.5); deflection up to about 35° at r 2; ΔH 0.08; fringe × 1.5; process zone 1.7-2.5× longer for cracks along the grain | [S] Takei, Menezes-Sobrinho, Coffin; R and r **[E]** (section 2) |
| Folding | crack length on coated stock, fold-line roughness, stiffness, spring-back | strong: cracks along at least 60 % of a fold across the grain, at most 30 % along it (uncoated at most 5 %); roughness about 1.5; bending stiffness 2-2.3; reopening gap about 1.2 | [S] Pál, Wahlström; `references/05` notes; gates, roughness and gap **[E]** (gap direction unconfirmed: check on photos) |
| Scissors, pinking, deckle | fine band only (chatter steps, fibre whiskers, fuzz); small tear-ahead events (tags, hangnails, jogs) on thin oriented paper, shaped by the tear rule | weak: hand drift, wobble and gross mistakes 1.0; fine band 1.2 (1.1-1.3); tear-ahead events 1.5 on papers of anisotropy 0.8 and up, more often with a dull or loose blade | board test about 1.0 [S, one clearance]; the rest **[E]** |
| Knife | fibre pull-out and fuzz; drag tears from a dull blade, shaped by the tear rule | weak: hand drift 1.0; fine band 1.15 (1.1-1.2) | **[E]** |
| Burning | front speed and scorch width: a front running along the grain (an edge across it) is a little faster; holes slightly oval along the grain | slight: 1.1 (1.05-1.2); hole aspect at most 1.2; exponents unchanged | no paper data **[E]**; `references/04` holes "round to oval" |
| Laser | kerf and char band; fuzz on the cut face | negligible: 1.0; fuzz at most 1.05 | no contact **[E]** |
| Die cut | a shear with no hand | negligible: 1.0; whisker fuzz at most 1.1 on thin oriented paper | board test [S]; fuzz **[E]** |

- **Skill never removes the grain.** It scales the hand. At God-like the grain's physical effects are × 0.75
  (`beyondPhysicsScale`), never 0, so in a tear the grain belongs to the physics part, not the hand part.
- **Materials** (blade sharpness and gap) sets how often scissors and knife tear ahead, so how much grain a cut edge
  shows. It never changes the paper's anisotropy.
- **Gate split.** The across/along wander gate (at least 1.5 on wrapping and newsprint) applies to tears only.
  Scissors and knife: gross wander 0.9-1.1 on every paper (mean of at least 10 seeds), fine band below 3 mm
  1.1-1.3 on wrapping and newsprint. Foil: 1.0 for every tool.

### Illustration ideas (scissors)

1. **Shearing cross-section.** Two blades closing on a 0.45 mm board: roll-over 0.18 mm (0.4 t), separation at
   0.68-0.73 of the thickness, mirror-image halves. A toggle for a loose clearance shows single-fibre whiskers of
   0.2-0.4 mm.
2. **Hand bands by study group.** One wavy line as cut by the study's children aged 5, 6 and 7-8 and by adults,
   with 6, 3, 1 and about 0.2 visible mistakes, on a 200 mm line.
3. **Inside vs outside.** A circle as the young children in the study cut it (inside the line) next to Gluesday's
   margin choice (outside).

---

## 5. Knife

### 5.1 What the literature says

- **Steering on paper.** Knife cutting of copier paper on straight tunnels 1-17 mm wide: at 17 mm novices and
  experts alike cut accurately; 13 mm was easy and 5 mm narrow; the novice slope of the steering law was 5.65× the
  expert slope (0.0322 vs 0.0057, from the fitted slopes) [S] ([Higashi & Kanai 2020](https://doi.org/10.1587/transinf.2019IIP0020)).
- **Blade sharpness.** For soft solids, cutting force grows with blade tip radius
  ([Goda et al. 2024](https://arxiv.org/abs/2412.02021), abstract; an analogy for paper).
- **Cut edges start peeling.** A cut edge is where delamination starts, which matters for glued pieces
  (Bikerman 1961, cited by [Zhao, Pelton & Bartzoka 2005](https://doi.org/10.15376/frc.2005.2.827)).
- **Ribbons curl** when drawn over a blade, through stress relaxation in thin polymer films
  ([Prior et al. 2016](https://doi.org/10.1073/pnas.1514626113); an analogy only, not paper).

### 5.2 What Gluesday does today [M]

| Measure | Research 0 (Daycare) | 0.5 (Kindergarten +) | 1 (Master paper artist) |
|---|---|---|---|
| SD along a straight edge (mm) | 0.234 | 0.100 | 0.009 |
| Concave corners with an overcut, mean length | 100 %, 1.14 mm | 61 %, 0.96 mm | 13 %, 0.30 mm |

The knife is 5-6× more precise than the freehand knife bands (±3 / ±1 / ±0.25-0.5 mm), and below the human floor at
research 1 (Master paper artist), where only God-like should be.

### 5.3 Gap and recommended change

1. **Decide what the knife means.** If it is ruler-guided on straight runs, the current SD is plausible there. On
   curves it should follow the freehand bands. Make that explicit per segment (straight vs curved). Cost: small to
   medium.
2. **Human floor** as for scissors (at least 0.15 mm RMS up to Master paper artist, 0.75; only God-like goes below).
3. **Overcuts** stay at concave corners only, 0.3-2 mm (contactdesign). Their length in mm should not scale with the
   piece.
4. **Minimum features** from table 1.3.

### Illustration ideas (knife)

1. **Ruler vs freehand.** The same letter cut with a ruler (SD about 0.01 mm on straights) and freehand (±1 mm at
   Kindergarten +, ladder 0.375, research 0.5), with overcuts of 0.3-2 mm at the concave corners.
2. **Tunnel test.** The Higashi tunnels (1, 5, 9, 13, 17 mm) with error rates for a novice and an expert.

---

## 6. Burning

### 6.1 What the literature says

- **Front shape.** Slow-combustion fronts in copier paper (70 and 80 g/m²) and lens paper (9.1 g/m²), all doped with
  KNO₃ so they smoulder evenly ([Myllys et al. 2001](https://doi.org/10.1103/PhysRevE.64.036101)) [S]:

  | Quantity | 70 g/m² | 80 g/m² | Lens paper |
  |---|---|---|---|
  | Front speed | 0.64 mm/s | 0.50 mm/s | 9.0 mm/s |
  | Short-range exponent | 0.88 | 0.89 | 0.83 |
  | Long-range exponent | 0.53 | 0.51 | 0.53 |
  | Crossover r_c | 4.7 mm | 6.0 mm | 11 mm |

  The r_c row is the paper's table; a figure caption in the same paper gives 5.2, 7.9 and 11.1 mm (critic check), so
  read r_c as about 5-8 mm for copier paper.

  Below r_c the front is smooth (rounded scallops); above it, rough like a random walk. Fronts form rounded bays that
  meet in sharp cusps pointing into the burnt area, which supports Gluesday's scallop construction.
- **Growth with depth.** The long-range (KPZ) law, amplitude ∝ depth^(1/3), holds only after about 25 s, i.e. beyond
  about 13-16 mm of burn depth in copier paper. Shallower singes grow faster, about depth^0.6-0.75 [S/D].
- **Char.** Char of Whatman #2 filter paper is 0.10 mm thick against 0.18 mm for the paper (about 55 %), with a
  density of 0.30 against 0.66 g/cm³ [S] ([Zik, Olami & Moses 1998](https://arxiv.org/abs/cond-mat/9707333)). With
  little oxygen (paper burning face-down), fronts break into fingers.
- **Speed.** Flame spread over thin cellulose goes as 1/thickness [S]
  ([Shang, Altenkirch & Eichhorn 1978](https://ntrs.nasa.gov/citations/19790002982), NASA report). Card 0.3 mm thick
  burns about 3× slower than 0.1 mm copy paper [D]. Bonded sheets tend to split and burn separately.
- **Caveat.** These are doped smoulder fronts. A singe that is blown out is a flame front; use the numbers as shape
  guidance.

### 6.2 What Gluesday does today [M]

| Measure | Research 0 (Daycare) | 0.5 (Kindergarten +) | 1 (Master paper artist) |
|---|---|---|---|
| SD (mm) | 1.92 | 0.77 | 0.30 |
| Bias (into the paper) | −2.9 mm | −1.4 mm | −0.7 mm |
| ζ over 0.1-1 mm (tool part) | 0.72 | 0.73 | 0.70 |
| ζ over 1-10 mm (tool part) | 0.62 | 0.45 | 0.28 |

`burned.ts`: retreat noise `fbm2D`, 3 octaves at gain 0.5 (H about 0.95) at 9-16 mm; scallop discs; crumbs (H 0.55,
0.08-1.6 mm). Char 0.2-1.2 mm, ash 0.06-0.22 mm, scorch 1-6.7 mm. No height step at the char.

### 6.3 Gap and recommended change

1. **Two-regime spectrum.** Smooth below r_c (H about 0.85-0.9), rough above (H about 0.5). r_c ≈ 5-8 mm for copy
   paper and about 11 mm for tissue. In `fbm2D`, use a gain of about 0.55 for octaves below r_c and about 0.70 above.
   The crumbs octave (H 0.55 at 0.08-1.6 mm) is what makes the 1-10 mm exponent too low at high skill. Cost: medium.
2. **Depth, not skill, sets lobe size.** Tie lobe amplitude and spacing to the burn depth: about depth^0.6-0.75 for
   singes under 15 mm, depth^(1/3) beyond. Skill should set the depth and the hand control, not the front statistics.
3. **Char step.** Lower the height by 0.4-0.5 × thickness over the char band, so it catches a small shadow and lets
   more light through.
4. **Speed by thickness** for any burn animation: 0.5-0.64 mm/s for copy paper, about 1/3 of that for card, about
   15× faster for tissue (lens paper 9 mm/s, no airflow).
5. **Grain**: no burning data. Decision 18 Dec (section 4.3): a slight response only. A front running along the
   grain (on an edge across it) moves about 1.1× faster (1.05-1.2) and leaves a scorch band about 1.1× wider; burn
   holes are slightly oval along the grain (aspect at most 1.2); the exponents and r_c stay the same in every
   direction **[E]**. Not the contact design's char width × 1/`grainFactor` (2.5× on newsprint).

**Gates.** ζ(0.2 mm to r_c) 0.8-0.9; ζ(r_c to 50 mm) 0.45-0.6; char height step 0.4-0.5 × thickness.

### Illustration ideas (burning)

1. **Front growth.** An animated smoulder front in 80 g/m² copier paper at 0.5 mm/s, with a moving window showing
   smooth bays below 6 mm and random-walk roughness above.
2. **Cusps and bays.** A close-up of a front with rounded bays meeting in cusps that point into the char.
3. **Char cross-section.** Paper 0.18 mm thick, char 0.10 mm, density 0.66 vs 0.30 g/cm³, drawn to scale.
4. **Thickness vs speed.** Tissue, copy paper and card side by side after 10 s, burned depth in proportion to
   1/thickness.

---

## 7. Folding and creasing

### 7.1 What the literature says

- **Folds spring open.** A fold pressed between plates and released jumps open, then keeps opening slowly
  (logarithmically in time). No pressing force gets it below a minimum angle: about 36° for printing paper, 50° for
  Mylar, 118° for polyethylene and 0° for aluminium foil. That angle was measured 3 s after release, with the free
  side unloaded [S] ([Farain 2020](https://doi.org/10.1103/PhysRevApplied.13.014031)). A better crafter presses
  harder and longer and gets a smaller angle, but not below the floor.
- **Creases are hinges.** In Mylar strips a crease acts as a linear torsional spring with a spontaneous rest angle
  of 30-40°, almost independent of thickness, with elastic panels whose bending dies out next to it [S]
  ([Lechenault, Thiria & Adda-Bedia 2014](https://doi.org/10.1103/PhysRevLett.112.244301)). Plasticity changes the
  crease's rest angle, not the panels ([Jules, Lechenault & Adda-Bedia 2020](https://doi.org/10.1103/PhysRevE.102.033005),
  Mylar). Single folds in Mylar and paper unfold by a quick opening and then a slow logarithmic relaxation
  ([Thiria & Adda-Bedia 2011](https://doi.org/10.1103/PhysRevLett.107.025506), abstract). In polymer sheets and
  woven fabric, creases reopen by slow creep, and humidity speeds this up strongly in the fibrous material
  ([Benusiglio et al. 2012](https://doi.org/10.1039/C2SM07151G), abstract). That a wet-glued paper crease relaxes
  faster is plausible but not tested on paper.
- **Fold cracks.** On glossy coated papers of 90-170 g/m², the cracked (white) area grows with grammage. Folds whose
  line runs across the grain crack into long connected lines even on light papers; folds along the grain give fewer,
  smaller, separate cracks. Cracks show more while the fold is bent open [S]
  ([Pál et al. 2021](https://doi.org/10.1515/npprj-2021-0041), abstract, and their open 2022 poster). Board studies
  agree that folds along the cross direction are the problem case
  ([Beex & Peerlings 2009](https://doi.org/10.1016/j.ijsolstr.2009.08.012)).
- **Stiffness by direction.** MD/CD bending stiffness ≈ 2-2.3 (Wahlström 2009).

### 7.2 What Gluesday does today [M]

- Folded edges: SD 0.24 / 0.22 / 0.018 mm.
- Folded-back flaps lie flat (`piece.ts`, flap drawing). Fold creases exist in `folded.ts`. Ridge cracks to the
  white core exist for crumple ridges (`piece.ts`), not for fold creases.

### 7.3 Gap and recommended change

1. **A small reopening gap.** Lifting the free end by sin(36°) × flap length (about 12 mm for a 20 mm flap) overreaches:
   Farain's angle was measured 3 s after release with nothing pressing. A flap glued, held or pressed by a hand
   stays lower. Default to a small gap at the hinge of 0.2-1 mm plus a contact shadow **[E]**, with a "freshly
   folded, not pressed" option that opens more. Better crafters press harder (smaller gap), never to zero. A fold
   across the grain opens about 1.2× as far as one along it **[E]** (decision 18 Dec, section 4.3; check on photos).
2. **Fold cracks on coated stock** (magazine, glossy-photo, matte-photo, glitter, foil, cardstock): a hairline of
   core colour on the outside of the fold. Fold line across the grain: continuous over most of the length. Along the
   grain: sparse dashes. More with grammage and with the fold angle. Uncoated papers: almost none. Copies of a piece
   get different dashes. Cost: small to medium (`folded.ts` creases plus the existing ridge-crack shading).
3. **Animation:** creases as hinges with a 30-40° rest angle and stiff panels (section 11).

**Gates [E].** On coated stock, a fold across the grain shows a crack along at least 60 % of its length; a fold along
the grain at most 30 %, in dashes. Uncoated: at most 5 %.

### Illustration ideas (folding)

1. **Spring-back.** A fold pressed flat, released, and opening to 36° for paper, 50° for Mylar, 118° for
   polyethylene and 0° for foil, side by side.
2. **Crease hinge.** Two flat panels joined by a hinge with a 30-40° rest angle; dragging one panel shows the
   restoring torque.
3. **Fold cracks by grain.** Two folds on 130 g/m² glossy paper: across the grain (one long white crack line) and
   along it (scattered short dashes).

---

## 8. Crumpling

### 8.1 What the literature says

- **Facets.** Printing paper (51-220 µm) crumpled by hand into 26-43 mm balls, then flattened: facets have about
  4 corners on average and 46 % are triangles, counting every network node on a facet's border (T-junctions
  included). Facet areas are log-normal with σ(ln area) ≈ 1.17; mean facet sides are about 6-18 mm [S/D]
  ([Andresen, Hansen & Schmittbuhl 2007](https://doi.org/10.1103/PhysRevE.76.026108)).
- **Ridges.** Ridge lengths are log-normal, consistent with ridges breaking hierarchically; many ridges end without
  branching, so the network is less connected than a tiling. The reflattened surface has H = 0.72 in 2D, and
  0.95 (small windows) to 0.71 (large) along lines. A fold's curvature grows linearly with the force per length
  that made it, down to a radius equal to the thickness [S]
  ([Blair & Kudrolli 2005](https://doi.org/10.1103/PhysRevLett.94.166107)). A mean of 4 corners needs ridges that
  cross, i.e. fold lines that run on through neighbouring facets [D, Euler's formula].
- **Repeated crumpling.** The total crease length grows with the number of crumples n and the compaction Δ as
  ℓ = c₁·(1 − Δ)·ln(1 + c₂·n/Δ), with c₁ = 5200 mm and c₂ = 0.063 for 100 mm Mylar sheets [S]
  ([Gottesman et al. 2018](https://doi.org/10.1038/s42005-018-0072-x); fragmentation kinetics in
  [Andrejevic et al. 2021](https://doi.org/10.1038/s41467-021-21625-2)). Paper scars more permanently than Mylar.
- **Plasticity.** Paper's plasticity index b ≈ 0.74 (Mylar 0.55, aluminium 0.86) [S]
  ([Habibi, Adda-Bedia & Bonn 2017](https://doi.org/10.1039/C6SM02817A)). A crumpled ball keeps settling slowly
  (logarithmic creep) and does not spring back to its pre-squeeze size
  ([Matan et al. 2002](https://doi.org/10.1103/PhysRevLett.88.076101);
  [Lin et al. 2008](https://arxiv.org/abs/0804.4768)). No source gives a rebound number for paper.
- **Ball size.** A 212 mm sheet crumpled by hand gave a ball of radius 18 ± 1 mm [S]
  ([Leal & Gomes 2022](https://doi.org/10.1103/PhysRevE.106.025002)). The same paper finds two regimes: ball size
  grows as L^(2/D) with D = 2 (exponent 1) below a crossover L_c = 66 ± 9 mm, and with exponent about 0.8 above it
  [S] (critic check; see also [Cambou & Menon 2011](https://doi.org/10.1073/pnas.1019192108) for the inside of a
  ball). So, with ±25 % from hand to hand (Andresen's 26-43 mm for one size) [D]:
  - L ≥ 66 mm: d ≈ 36 mm × (L / 212 mm)^0.8, about 20 mm for a 100 mm piece and 27 mm for 150 mm;
  - L < 66 mm: d ≈ 14 mm × (L / 66 mm), about 10.7 mm for 50 mm and 6.4 mm for 30 mm.

  Above 66 mm small pieces make relatively larger balls; below 66 mm the ball keeps a constant fraction (about 21 %)
  of the sheet side.
- **Crumple vertices** are d-cones with a buckled sector of 110-140° [S]
  ([Cerda & Mahadevan 1998](https://doi.org/10.1103/PhysRevLett.80.2358)).
- **Folding vs crumpling** builds the crease network hierarchically, fold after fold
  ([Deboeuf et al. 2013](https://doi.org/10.1103/PhysRevLett.110.104301)).

### 8.2 What Gluesday does today [M]

`finish.ts CRUMPLE_BAKE_FS` is a Voronoi bake, 8 cells per tile; `piece.ts` uses three octaves (cell size
mix(11, 20, stiffness) mm, ×0.42, ×0.16) and ridge cracks. Counted Andresen's way: 5.95 corners per facet, 0 %
triangles, σ(ln area) 0.22.

### 8.3 Gap and recommended change

This is an open design problem. Tested alternatives (research scratch, not validated):
- Hierarchical chord fragmentation gives about 5.8 corners counted Andresen's way: no better.
- Crossing fold lines give 4.0-4.8 corners, but σ(ln area) of 2.0-2.6, with too many slivers. A rule that merges or
  forbids slivers is still missing.

Recommendation: prototype crossing straight crease lines that may stop mid-facet, plus a sliver rule, and measure
against the gates before replacing the bake. Keep cell sizes in mm (paper and handling, not piece size). Cost: large.

**Gates.** Triangles at least 30 %; mean corners per facet 4.0-4.8 with T-junctions counted; σ(ln area) at least 0.9;
some creases end inside facets.

### Illustration ideas (crumpling)

1. **Facet census.** A flattened crumpled sheet with facets coloured by corner count (3, 4, 5, 6+), showing 46 %
   triangles, next to a Voronoi pattern with 0 %.
2. **Ball size slider.** Sheet side 30-300 mm and the ball diameter from d = 36 mm × (L/212)^0.8 above 66 mm and
   d = 14 mm × (L/66) below it (6.4 mm at 30 mm, 20 mm at 100 mm, 47 mm at 300 mm), with the kink at 66 mm marked.
3. **Crease growth.** Total crease length after n = 1-20 crumples from Gottesman's formula, at two compactions.
4. **d-cone.** A sheet pushed into a ring, with the 110-140° buckled sector highlighted.

---

## 9. Peeling and delamination (glued pieces)

### 9.1 What the literature says

- **Peel front.** A strip peeled from a rigid base bends at the front with a radius R₀ = √(B/2G), independent of the
  peel angle [D]. B is the bending stiffness and G the joint's fracture energy. For printer paper
  (B = 2.2·10⁻⁴ N·m): R₀ = 2.35 mm at G = 20 J/m², 1.48 mm at 50, 1.05 mm at 100 and 0.66 mm at 250, with surface
  strains of 2.1 %, 3.4 %, 4.8 % and 7.5 % [D]. Thin sheets are strained hardest: ε ∝ √(G/Et). Kendall's elastic
  term is negligible for paper ([Kendall 1975](https://doi.org/10.1088/0022-3727/8/13/005)). After peeling, the
  bent arm keeps a residual curl ([Kinloch, Lau & Williams 1994](https://doi.org/10.1007/BF00012635);
  [Wei & Hutchinson 1998](https://doi.org/10.1023/A:1007545200315)).
- **Torn tongues.** A flap torn while being peeled narrows into a triangle. Each crack makes a half-angle θ with the
  pull, sin θ = (α/γt)·√(B(2γt + τW)/(2W)), where α is the peel angle (radians), γt the tear energy per length, τ the
  adhesion energy and W the flap width [S] ([Kruglova et al. 2011](https://arxiv.org/abs/1106.5366); tapes, not
  paper; [Hamm et al. 2008](https://doi.org/10.1038/nmat2161)). For printer paper with γt ≈ 1 J/m (range 0.6-1.5)
  at a 90° peel: θ ≈ 8-25° [D]. Stronger glue gives a wider angle (a short, blunt tongue); weak or wet glue a long,
  narrow one. Tongue length W/(2 tan θ): about 30-50 mm for a 20 mm piece.
- **Tear through or peel?** Tearing two side cracks costs 2γt per unit of advance; peeling costs Z·W, with Z the peel
  energy per area. Narrow pieces tear through below W* = 2γt/Z ≈ 5-20 mm (range 3-30 mm) [D].
- **Peel maps on paper** (pressure-sensitive tape peeled from filter paper, newsprint and handsheets at 2-500
  mm/min) [S] ([Zhao, Pelton & Bartzoka 2005](https://doi.org/10.15376/frc.2005.2.827) and Zhao's 2004 thesis):
  - slow peels fail at the interface (filter paper: 2 and 5 mm/min), fast peels tear the paper (25 and 500 mm/min);
    higher paper density moves failure towards the interface;
  - the peak force is about 2.6× the steady force (fitted slope 2.57; not found in the critic's text extraction of the
    FRC paper, possibly from the thesis, so unconfirmed);
  - failure goes from mixed to full paper failure over a distance D_t of 3-35 mm, shorter for faster peels and
    longer for newsprint than filter paper, with islands at the floc scale (2-20 mm);
  - peeling one way along the machine direction always delaminated one paper, while peeling the opposite way
    always failed at the interface: a mode flip, probably from fibre ends tilted in the thickness;
  - a cut in the paper surface switched a clean peel into paper failure at the cut, and peels started at a sheet
    edge needed a lower peak force (Bikerman 1961, as cited by Zhao). Tears start at flaws and cut edges;
  - a 180° peel needed more force than a 90° peel, against simple theory; the peel angle is a weak control.
- **Scott bond** (the standard out-of-plane strength test) overstates the strength against a rip, at least for
  low-strength handsheets ([Fellers, Östlund & Mäkelä 2012](https://doi.org/10.3183/npprj-2012-27-02-p231-236),
  abstract).
- **Stick-slip.** Fast tape peeling stick-slips at 0.35-5.6 m/s, leaving bands about 120 µm apart (tape on tape)
  [S] ([Dalbe et al. 2015](https://arxiv.org/abs/1509.02799)).

### 9.2 What Gluesday does today

Markdesign's design (not code yet) has the cell outcomes (clean, residue, split, coat pick, fibre tear, remnant,
tear-through), a front factor, grain stretch 1 + 2·aniso and a ±20 % grain tear factor, a peel radius of
3·10^c·(1 + 3·stiffness) mm, and a permanent curl κ = 0.4·(1/R − 2·0.004/t), about 26 mm for printer paper.

### 9.3 Gap and recommended change

Details are in `insights_marks.md` (research scratch). In short: use R_front = max(√(B/2G), R_support(care)) for
the peel radius (care can only make it larger, by supporting the piece); make tear-through a width rule (W < W*);
give torn-up regions tongue shapes with θ from the formula; add the D_t mixed zone and a per-piece direction flag
instead of a ±20 % grain bias; start tears at flaws and cut edges.

### Illustration ideas (peeling)

1. **Peel front.** A strip peeling at 90° with the front radius R₀ drawn for G = 20, 100 and 250 J/m² (2.35, 1.05
   and 0.66 mm).
2. **Tongue angle explorer.** Sliders for glue strength τ (30-250 J/m²), width W (5-40 mm) and peel angle; the
   tongue's half-angle and length update (8-25° for printer paper at 90°).
3. **Tear through or peel.** Pieces of 3, 10 and 30 mm wide pulled up: the narrow one tears through, the wide one
   peels, with W* ≈ 5-20 mm marked.

---

## 10. Wetting, cockling and curl

### 10.1 What the literature says

- **Expansion.** Paper expands with moisture much more across the grain: CD up to 7 × MD; single fibres swell
  about 10-12× more across than along [S] ([Lindner 2018](https://doi.org/10.1007/s10853-017-1358-1), review).
  Strips cut along the CD twist more than strips cut along the MD. Uneven fibre orientation gives sheet waviness at
  about 4-5 cm. Suggested ratios [E]: machine papers 2.5-4, tissue 4-7, mould-made about 1.
- **Liquid water acts fast.** Sprayed handsheets expand within 0.05-0.55 s (mechanical pulp lags by 0.1-0.2 s) and
  partly re-shrink after a couple of seconds [S]
  ([Larsson, Hoc & Wågberg 2009](https://doi.org/10.15376/frc.2009.1.355)).
- **Cockle.** A finite-element model of copy-like sheets gives cockles of 30.7 / 32.4 / 33.5 mm and 0.145 / 0.136 /
  0.125 mm high at 60 / 80 / 100 g/m²: thinner sheets cockle more, in smaller cells. In a mill trial, better
  formation cut cockling from 0.217 to 0.161 mm and made the cells rounder (an elongation value of 1.81 to 1.30).
  Stronger fibre orientation makes cockles more oval [S]
  ([Kajanto 1993](https://doi.org/10.15376/frc.1993.1.237)). Caveat (critic check): the 0.12-0.22 mm values are the
  model's "cockling" index, most likely a statistical (rms-type) measure, not the peak-to-valley height. The same
  paper's abstract describes real cockles as 5-50 mm across with height variations of the order of 1 mm. Use
  0.1-0.15 mm as a lower bound on the visible height and the 20-40 mm cell size as the robust number. The rule
  h ≈ (L/2)·√(2ε) (strain ε over length L)
  ignores bending stiffness: it shows what is possible, not how high cockles get. Which way the cells elongate was
  not found in the text.
- **Curl.** Tracing paper laid on water curls away from the wet face at once, then flattens as the swelling front
  crosses the thickness [S, abstracts] ([Reyssat & Mahadevan 2011](https://doi.org/10.1209/0295-5075/93/54001);
  [Douezan et al. 2011](https://doi.org/10.1039/C0SM00189A)). A locally wetted strip bends out of plane quickly
  because swelling through the thickness is faster than spreading in the plane
  ([Lee et al. 2016](https://doi.org/10.1063/1.4944659)). Uneven drying through the thickness mainly sets curl,
  local fibre-orientation variation mainly sets cockle, and the two are separated at a 50 mm cutoff
  ([Lipponen et al. 2009](https://doi.org/10.15376/frc.2009.1.389)). After drying, the glued face shrinks and the
  piece curls the other way (contactdesign's reading of these sources).
- **Wet strength**: section 3.1.

### 10.2 What Gluesday does today

Each paper has a `cockle` value from 0 to 1. Contactdesign's wet optics (Kubelka-Munk) are designed. The cockle cell
size in mm and its grain dependence were not measured in this pass.

### 10.3 Gap and recommended change

1. **Cockle in mm.** Free cockle cells of about 30 mm (20-40), fixed in mm (not relative to the piece), with a
   height index of 0.1-0.15 mm for 60-100 g/m² and visible peaks up to about 1 mm on strongly wetted sheets (see the
   caveat above; fit the height on photos), thinner papers more and in smaller cells, scaled by the paper's `cockle`
   value. Pieces under about 30 mm show at most one bump, or a plain curl. Wet-glue wrinkles under pressing are a
   separate, shorter regime (contactdesign: 8-18 mm for printer paper).
2. **Grain.** Expansion 2.5-4× larger across the grain for machine papers. Narrow pieces whose long axis runs across
   the grain lift, curl and twist more; a multiplier 1 + a·|sin(axis − grain)| with a ≈ 0.5-1 **[E]**.
3. **Timeline** for wet glue: expansion within 0.05-0.55 s; curl with the wet face convex within about a second;
   flattening over seconds as the moisture evens out; reverse curl after drying.
4. **Curl and cockle as two terms**: a low-order bow above 50 mm and cockle below it, with separate drivers.

### Illustration ideas (wetting)

1. **Wet curl timeline.** A strip wetted on top: curls up within 0.5 s, flattens over seconds, curls the other way
   once dry.
2. **Cockle map.** A 100 × 100 mm sheet with 30 mm cells, 0.13 mm rms (peaks up to about 1 mm when soaked),
   exaggerated 20-50× in a side view.
3. **Expansion by direction.** A square swelling into a rectangle, 3× more across the grain than along it.

---

## 11. Motion (animations of tearing, peeling, crumpling and folding)

- **Bending poses without a simulator.** Page curl as a cone or cylinder warp: blend a few parameters, not vertex
  positions ([Hong, Card & Chen 2006](https://doi.org/10.1109/VR.2006.135)). Physics simulators for paper take
  0.1-170 s per frame ([Narain, Pfaff & O'Brien 2013](https://doi.org/10.1145/2461912.2462010);
  [Pfaff et al. 2014](https://doi.org/10.1145/2601097.2601132);
  [Schreck et al. 2015](https://doi.org/10.1145/2829948)), too slow for a delete animation.
- **Rip pose.** Two near-rigid halves rotating about the crack tip, with a guiding cone (Lejemble et al. 2015).
  Interactive tear paths cost about 2-6 ms on average ([Schreck, Rohmer & Hahmann 2017](https://doi.org/10.1111/cgf.13110)).
- **Crack tip** in jumps (section 3), sound as white noise × r^100 scaled by tip speed.
- **Crumple and toss**: hierarchical folds along the piece's own crease network; final ball size from section 8; no
  visible rebound.
- **Sag**: pieces larger than the gravity length ℓ_g = (B/(ρ_s·g))^(1/3) droop when lifted; smaller ones stay flat
  ([Cerda, Mahadevan & Pasini 2004](https://doi.org/10.1073/pnas.0307160101)).
- **Grain**: roll radius 1.26-1.52× larger when bending along the grain.

Details for implementers are in `insights_motion.md` (research scratch).

### Illustration ideas (motion)

1. **Cone page curl.** A sheet bent by a cone whose apex slides along the peel front, with the parameters (apex,
   angle, radius) on sliders.
2. **Rip pose.** Two halves rotating about a crack tip that advances in jumps, with the sound waveform below.
3. **Sag vs size.** Copy-paper pieces of 30, 60 and 120 mm held at one edge; only pieces longer than ℓ_g (about
   5-8 cm) droop.

---

## 12. Prioritised change list

Effort: S = under a day, M = 1-3 days, L = 3-5 days. "Owner" is the code area or the running design.

| # | Change | Owner | Gate | Effort |
|---|---|---|---|---|
| 1 | Grain changes tear direction (Wulff rule with history, sawtooth at pull boundaries), H by direction, fringe by direction; per-paper r and ΔH. Other tools get the smaller per-tool ratios of the 18 Dec decision (section 4.3), with no grain on hand drift and exactly 1 for a paper with no grain | `cut/torn.ts`, `cut/context.ts`, `model/papers.ts`; contactdesign REQ 2 | Across/along SD (1-30 mm) at least 1.5 for wrapping and newspaper (target about 2), 1.15-1.4 printer, 1.0-1.1 coated **[E]**; 45° tears on newspaper deflect 25-35° towards the grain in 7-30 mm teeth (implementation check; r is [E]); ζ across − along 0.06-0.10 on newspaper [S] | M |
| 2 | Scale model: gross band size^α (α 0.6), event count size^(1−α), fine band fixed in mm, keep-rank add and remove, re-cut threshold ±12-15 % with hysteresis | `cut/index.ts`, `cut/region.ts`, all tools; contactdesign REQ 3 | At least 70 % feature identity per doubling; gross amplitude size^α ±15 %; spectrum below 3 mm unchanged ±10 %; no rebuild inside the threshold | L |
| 3 | Fine band set by paper, not skill; roughness continued down to 0.05 mm; jittered teeth | `cut/torn.ts`, piece shader | ζ(0.1-1 mm) 0.6-0.75 at every skill; no line or cliff in the spectrum between 0.05 and 1 mm | M |
| 4 | No repetition and no zoom dependence: fibre placement in paper mm, no 256-texel tile, longer pinking sequence | piece shader, `cut/decorative.ts` (pinking lives there; there is no `pinking.ts`) | No autocorrelation peak above 0.15 at lags 5-500 mm; same fibres at 300 and 600 dpi | M |
| 5 | Re-key the skill tables to the ladder by research index (`ladderToResearch` in `model/skill.ts`); fix the scissors slit rate; separate margin from line error; human floor below God-like | `cut/scissors.ts`, `cut/region.ts`, `cut/knife.ts` | Slits within ±30 % of the table; line error mean within 0.2 × half-band; RMS at least 0.15 mm at Master paper artist | S |
| 6 | Burned edge: two-regime spectrum with r_c 5-8 mm (copy) to 11 mm (tissue), lobes by burn depth, char height step, speed ∝ 1/thickness | `cut/burned.ts`, piece shader | ζ(0.2 mm to r_c) 0.8-0.9; ζ above r_c 0.45-0.6; char step 0.4-0.5 t | M |
| 7 | One-sided tear lip per pull, width tied to the damage band, by skill and grain | `cut/torn.ts` meta, piece shader | Lip on one face for at least 80 % of each pull's length; switches only at pull boundaries [E]; width positively correlated with convex outline curvature (r ≥ 0.3 [E]) and near zero in notches, as in the `references/03` ground-truth photos; needs the photo test first | M |
| 8 | Fat-tailed jumps below 2-3 mm, small overhangs allowed; one power law above 3 mm (remove the 7-8 mm bump) | `cut/torn.ts` | ζ₄/(2ζ₂) 0.88-0.94 below 2-3 mm, 0.97-1.03 above (mean of at least 10 seeds); no bump at the rough/wander join | S-M |
| 9 | Fold cracks on coated stock by grain direction; small fold-reopening gap with shadow | `cut/folded.ts`, piece shader; contactdesign lift | Coated, across the grain: cracks on at least 60 % of the fold; along: at most 30 %; uncoated at most 5 %; flap gap 0.2-1 mm | S-M |
| 10 | Crumple bake replacement (crossing creases plus a sliver rule), cells in mm | `finish.ts`, `piece.ts`; uidesign put-back | Triangles at least 30 %; 4.0-4.8 corners per facet; σ(ln area) at least 0.9 | L |
| 11 | Cockle cells 20-40 mm in mm, height index 0.1-0.15 mm (real peaks up to about 1 mm; fit on photos), grain-dependent wet expansion, wet curl timeline | contactdesign wet; paper look | Dominant cockle wavelength 20-40 mm, independent of piece size (same within ±15 % on 40 mm and 150 mm pieces) | M |
| 12 | Peel outcomes: R₀ = √(B/2G); tear-through for W < W*; tongues with θ 8-25°; D_t mixed zone; MD flag; tears start at flaws | markdesign | Front radius within ±20 % of max(√(B/2G), R_support) (printer 0.66-2.35 mm); parts under 3 mm tear through in ≥ 90 % of seeded trials and parts over 30 mm in ≤ 10 %; tongue half-angle 8-25° and length within ±30 % of W/(2 tan θ); D_t 3-35 mm. Full list in `insights_marks.md` | M |
| 13 | Animations: jumping tear tip, procedural tear sound, cone page curl, rip pose, ball size law, no rebound, sag by ℓ_g | uidesign | Largest 10 % of per-frame tip advances carry ≥ 40 % of the torn length [E]; ball diameter within ±25 % of the two-regime law (section 8); size change ≤ 5 % after the squeeze and none after 0.3 s [E]; a 30 mm copy-paper piece droops < 5 % of its length, a 120 mm one > 15 % [E]. Full list in `insights_motion.md` | M-L |
| 14 | Damage band (faint lightening inside torn edges, about 0.6 × fibre length per edge) | piece shader | Photo calibration only | S |
| 15 | Scissors roll-over on stock of 0.25 mm and up (0.4 t on one face, mirror image on the offcut), loose-scissors whiskers 0.2-0.4 mm | `cut/scissors.ts` meta, `render/shaders/paper.ts cutEdge` | Roll-over on one face per stroke, flipping with stroke direction | S |
| 16 | Wet tear mode (long feathers, no lip, no teeth) | `cut/torn.ts` | Visual, on photos | S-M |
| 17 | One grain per piece in cut and render (image layers already share it via `build/imageSources.ts` `layerGrainAngle`; the remaining sources fall back to `cut/index.ts:75-76`) | `Renderer.ts`, `cut/index.ts`, `build/` sources | Same angle in both, for every source type | S |

---

## 13. Open questions

1. **Which face gets the white lip, and how wide is it?** No source found. Test: tear printed copy paper and
   newsprint towards and away from the camera; photograph against black under raking light; measure lip width
   against fibre length and edge curvature.
2. **Real values of r.** No open MD/CD fracture-energy data set was read. Measuring the deflection of 45° tears on
   newsprint, wrapping and copy paper inverts the rule for r directly.
3. **Hand-guided tears at large scale.** All roughness data are machine-driven, unguided cracks. Whether the hand's
   pulls change the large-scale exponent is unknown; Gluesday's H 0.85 wander may be right or too smooth.
4. **Hand-tear speed.** No measurement found. Probably 0.01-1 m/s, in the slow class.
5. **Damage whitening on dry, coloured paper.** Shown only in impregnated sheets.
6. **Singe vs smoulder.** Whether r_c and the exponents carry over to a blown-out flame.
7. **α for gross deviation.** 0.6 is a hypothesis (0.35-0.8). A test: one person cuts the same shape at 25, 50 and
   100 mm; measure deviation against size.
8. **A crumple generator** that gives about 4 corners, many triangles and a broad size spread at once.
9. **Paper-ball rebound** in the first second: no number for paper.
10. **Laser-cut edges** (critic completeness check). `RENDERING.md` lists a laser tool with an estimated 0.05-0.2 mm
    char line. The only paper-specific study found is Hovikorpi, Laakso, Malmberg, Kujanpää & Miikki (2004), "Laser
    cutting of paper", *ICALEO 2004*, https://doi.org/10.2351/1.5060256; its abstract gives no kerf or char width.
    Until a source or a real photo is measured, keep the char width as [E].
11. **Peel curl and edge lift on real photos.** Folder 06's `lifted-edges__*` photos are the only real captures of
    glued-edge lift; no peel-curl radius of a removed paper piece has been measured on a real photo (M2 in
    `insights_marks.md`).

---

## 14. References

Grouped by topic. Each was opened by the research roles and re-checked by a verifier, unless marked otherwise.
Abstract-only sources are marked (abstract).

**Torn edges and fracture**
- Menezes-Sobrinho, I. L., Couto, M. S., Ribeiro, I. R. B. (2005). Anisotropy in rupture lines of paper sheets. *Phys. Rev. E* 71, 066121. https://doi.org/10.1103/PhysRevE.71.066121 (arXiv: https://arxiv.org/abs/cond-mat/0509120)
- Mallick, N., Cortet, P.-P., Santucci, S., Roux, S. G., Vanel, L. (2007). Discrepancy between sub-critical and fast rupture roughness: a cumulant analysis. *Phys. Rev. Lett.* 98, 255502. https://doi.org/10.1103/PhysRevLett.98.255502
- Bouchbinder, E., Procaccia, I., Santucci, S., Vanel, L. (2006). Fracture surfaces as multiscaling graphs. *Phys. Rev. Lett.* 96, 055509. https://doi.org/10.1103/PhysRevLett.96.055509
- Alava, M. J., Nukala, P. K. V. V., Zapperi, S. (2006). Morphology of two-dimensional fracture surfaces. *J. Stat. Mech.* L10002. https://doi.org/10.1088/1742-5468/2006/10/L10002
- Salminen, L. I., Alava, M. J., Niskanen, K. J. (2003). Analysis of long crack lines in paper webs. *Eur. Phys. J. B* 32, 369-374. https://doi.org/10.1140/epjb/e2003-00111-x (abstract)
- Santucci, S., Vanel, L., Ciliberto, S. (2004). Subcritical statistics in rupture of fibrous materials: experiments and model. *Phys. Rev. Lett.* 93, 095505. https://doi.org/10.1103/PhysRevLett.93.095505
- Santucci, S., Cortet, P.-P., Deschanel, S., Vanel, L., Ciliberto, S. (2006). Subcritical crack growth in fibrous materials. *Europhys. Lett.* 74, 595-601. https://doi.org/10.1209/epl/i2005-10575-2
- Niskanen, K., Kettunen, H., Yu, Y. (2001). Damage width: a measure of the size of fracture process zone. Trans. XIIth Fund. Res. Symp., Oxford, 1467-1482. https://doi.org/10.15376/frc.2001.2.1467
- Tanaka, A., Hiltunen, E., Kettunen, H., Niskanen, K. (2001). Fracture properties in filled papers. Same proceedings, 1403-1421. https://doi.org/10.15376/frc.2001.2.1403
- Coffin, D. W., Li, K., Li, J. (2013). Utilization of modified linear elastic fracture mechanics to characterize the fracture resistance of paper. Trans. XVth Fund. Res. Symp., Cambridge, 637-672. https://doi.org/10.15376/frc.2013.2.637
- Takei, A., Roman, B., Bico, J., Hamm, E., Melo, F. (2013). Forbidden directions for the fracture of thin anisotropic sheets: an analogy with the Wulff plot. *Phys. Rev. Lett.* 110, 144301. https://doi.org/10.1103/PhysRevLett.110.144301
- Ibarra, A., Roman, B., Melo, F. (2016). The tearing path in a thin anisotropic sheet from two pulling points: Wulff's view. *Soft Matter* 12, 5979-5985. https://doi.org/10.1039/C6SM00734A
- Roman, B. (2013). Fracture path in brittle thin sheets: a unifying review on tearing. *Int. J. Fract.* 182, 209-237. https://doi.org/10.1007/s10704-013-9869-5
- Tallinen, T., Mahadevan, L. (2011). Forced tearing of ductile and brittle thin sheets. *Phys. Rev. Lett.* 107, 245502. https://doi.org/10.1103/PhysRevLett.107.245502
- Ibarra, A., Fuentealba, J.-F., Bico, J., Roman, B., Melo, F. (2021). Guided tearing: the ruler test. *Phys. Rev. Materials* 5, 025601. https://doi.org/10.1103/PhysRevMaterials.5.025601
- Alava, M., Niskanen, K. (2006). The physics of paper. *Rep. Prog. Phys.* 69, 669-723. https://doi.org/10.1088/0034-4885/69/3/R03 (abstract)
- Lin, B., Auernhammer, J., Schäfer, J.-L., Meckel, T., Stark, R., Biesalski, M., Xu, B.-X. (2022). Humidity influence on mechanics of paper materials: joint numerical and experimental study on fiber and fiber network scale. *Cellulose* 29, 1129-1148. https://doi.org/10.1007/s10570-021-04355-y
- Francolini, I., Galantini, L., Rea, F., Di Cosimo, C., Di Cosimo, P. (2023). Polymeric wet-strength agents in the paper industry: an overview of mechanisms and current challenges. *Int. J. Mol. Sci.* 24, 9268. https://doi.org/10.3390/ijms24119268
- Corte, H., Blinco, K., Hurst, S. (1981). Fracture modes of sheet materials. Trans. VIIth Fund. Res. Symp., Cambridge, 571-584. https://doi.org/10.15376/frc.1981.2.571

**Burning**
- Myllys, M., Maunuksela, J., Alava, M., Ala-Nissila, T., Merikoski, J., Timonen, J. (2001). Kinetic roughening in slow combustion of paper. *Phys. Rev. E* 64, 036101. https://doi.org/10.1103/PhysRevE.64.036101
- Zik, O., Olami, Z., Moses, E. (1998). Fingering instability in combustion. *Phys. Rev. Lett.* 81, 3868. https://arxiv.org/abs/cond-mat/9707333
- Shang, P. C., Altenkirch, R. A., Eichhorn, R. (1978). An experimental study of the influence of elevated buoyancy levels on flame spread rate over thermally thin cellulosic materials. Univ. of Kentucky report to NASA. https://ntrs.nasa.gov/citations/19790002982

**Cutting and the hand**
- Mitsomwang, P., Nagasawa, S. (2014). Cutting characteristics of white-coated paperboard subjected to straight punch/die shearing under overlapped clearance. *J. Adv. Mech. Des. Syst. Manuf.* 8(3), JAMDSM0026. https://doi.org/10.1299/jamdsm.2014jamdsm0026
- Mahvash, M., Voo, L. M., Kim, D., Jeung, K., Wainer, J., Okamura, A. M. (2008). Modeling the forces of cutting with scissors. *IEEE Trans. Biomed. Eng.* 55(3), 848-856. https://doi.org/10.1109/TBME.2007.908069
- Inoue, K., Motomura, M., Iimura, T., Sonoda, T. (2006). Presumption of fiber cutting load by hair-cutting scissors. *J. JSTP* 47(540), 69-73. https://doi.org/10.9773/sosei.47.69 (abstract)
- Goda, B. A., Ma, Z., Fregonese, S., Bacca, M. (2024). Cutting soft matter: scaling relations controlled by toughness, friction, and wear. https://arxiv.org/abs/2412.02021 (abstract)
- Prior, C., Moussou, J., Chakrabarti, B., Jensen, O. E., Juel, A. (2016). Ribbon curling via stress relaxation in thin polymer films. *PNAS* 113(7), 1719-1724. https://doi.org/10.1073/pnas.1514626113 (abstract)
- Drury, C. G. (1971). Movements with lateral constraint. *Ergonomics* 14(2), 293-305. https://doi.org/10.1080/00140137108931246
- Accot, J., Zhai, S. (1997). Beyond Fitts' law: models for trajectory-based HCI tasks. *CHI '97*, 295-302. https://doi.org/10.1145/258549.258760
- Yamanaka, S., Miyashita, H. (2018). Paper-cutting operations using scissors in Drury's law tasks. *Applied Ergonomics* 69, 32-39. https://doi.org/10.1016/j.apergo.2017.12.018 (abstract)
- Higashi, T., Kanai, H. (2020). Improvement in the effectiveness of cutting skill practice for paper-cutting creations based on the steering law. *IEICE Trans. Inf. & Syst.* E103-D(4), 730-738. https://doi.org/10.1587/transinf.2019IIP0020 (knife stylus on 0.09 mm copier paper; tunnel lengths 50 and 100 mm)
- Ratcliffe, I., Franzsen, D., Bischof, F. (2011). Development of a scissors skills programme for grade 0 children in South Africa: a pilot study. *S. Afr. J. Occup. Ther.* 41(2), 24-32. https://doi.org/10.17159/2310-3833/sajot/v41i2a19742
- Faber, L., Hartman, E., Houwen, S., Schoemaker, M. M. (2025). Sharp skills or snipping struggles? Qualitative paper-cutting performance in 5- to 10-year-old children using Hands-On! *Behavioral Sciences* 15(4), 489. https://doi.org/10.3390/bs15040489 (title and authors confirmed by the critic; mistakes are counted over the whole wavy-line task, and the line length is not stated)
- Indreica, E.-S. (2023). Contour cutting with scissors: a study on manual dexterity and time management. *Bull. Transilvania Univ. Brasov, Ser. VII* 16(65) No. 2, 153-160. https://doi.org/10.31926/but.ssl.2023.16.65.2.2
- Peral-Gutierrez, F., Liao, A. L., Riviere, C. N. (2004). Static and dynamic accuracy of vitreoretinal surgeons. *Proc. 26th IEEE EMBS*, 2734-2737. https://doi.org/10.1109/IEMBS.2004.1403783 (abstract)
- Vinter, A., Mounoud, P. (1991). Isochrony and accuracy of drawing movements in children: effects of age and context. In *Development of Graphic Skills*, Academic Press, 113-134. https://www.unige.ch/fapse/PSY/persons/mounoud/files/AVPM_WannWingSovik_1991.pdf
- Wight et al. (2024). Assessing hand precision with a haptic pen: impact of shape size on drawing accuracy. *Int. J. Exerc. Sci. Conf. Proc.* 16(3), 327. https://digitalcommons.wku.edu/ijesab/vol16/iss3/327 (conference abstract)

**Peeling, moisture**
- Kendall, K. (1975). Thin-film peeling: the elastic term. *J. Phys. D* 8(13), 1449-1452. https://doi.org/10.1088/0022-3727/8/13/005
- Kinloch, A. J., Lau, C. C., Williams, J. G. (1994). The peeling of flexible laminates. *Int. J. Fract.* 66, 45-70. https://doi.org/10.1007/BF00012635 (abstract)
- Wei, Y., Hutchinson, J. W. (1998). Interface strength, work of adhesion and plasticity in the peel test. *Int. J. Fract.* 93, 315-333. https://doi.org/10.1023/A:1007545200315
- Zhao, B., Pelton, R., Bartzoka, V. (2005). Peeling pressure sensitive tape from paper. Trans. XIIIth Fund. Res. Symp., Cambridge, 827-850. https://doi.org/10.15376/frc.2005.2.827
- Hamm, E., Reis, P., LeBlanc, M., Roman, B., Cerda, E. (2008). Tearing as a test for mechanical characterization of thin adhesive films. *Nature Materials* 7, 386-390. https://doi.org/10.1038/nmat2161 (abstract)
- Kruglova, O., Brau, F., Villers, D., Damman, P. (2011). How geometry controls the tearing of adhesive thin films on curved surfaces. *Phys. Rev. Lett.* 107, 164303. https://arxiv.org/abs/1106.5366
- Dalbe, M.-J., Cortet, P.-P., Ciccotti, M., Vanel, L., Santucci, S. (2015). Multiscale stick-slip dynamics of adhesive tape peeling. *Phys. Rev. Lett.* 115, 128301. https://arxiv.org/abs/1509.02799
- Fellers, C., Östlund, S., Mäkelä, P. (2012). Evaluation of the Scott bond test method. *Nord. Pulp Pap. Res. J.* 27(2), 231-236. https://doi.org/10.3183/npprj-2012-27-02-p231-236 (abstract)
- Lindner, M. (2018). Factors affecting the hygroexpansion of paper. *J. Mater. Sci.* 53, 1-26. https://doi.org/10.1007/s10853-017-1358-1
- Larsson, P. A., Hoc, M., Wågberg, L. (2009). The influence of grammage, moisture content, fibre furnish and chemical modifications on the hygro- and hydro-expansion of paper. Trans. XIVth Fund. Res. Symp., Oxford, 355-388. https://doi.org/10.15376/frc.2009.1.355
- Kajanto, I. (1993). Finite element analysis of paper cockling. Trans. Xth Fund. Res. Symp., Oxford, 237-262. https://doi.org/10.15376/frc.1993.1.237
- Lipponen, P., Erkkilä, A.-L., Leppänen, T., Hämäläinen, J. (2009). On the importance of in-plane shrinkage and through-thickness moisture gradient during drying on cockling and curling phenomena. Trans. XIVth Fund. Res. Symp., Oxford, 389-436. https://doi.org/10.15376/frc.2009.1.389
- Reyssat, E., Mahadevan, L. (2011). How wet paper curls. *EPL* 93, 54001. https://doi.org/10.1209/0295-5075/93/54001 (abstract)
- Douezan, S., Wyart, M., Brochard-Wyart, F., Cuvelier, D. (2011). Curling instability induced by swelling. *Soft Matter* 7, 1506-1511. https://doi.org/10.1039/C0SM00189A (abstract)
- Lee, M., Kim, S., Kim, H.-Y., Mahadevan, L. (2016). Bending and buckling of wet paper. *Physics of Fluids* 28, 042101. https://doi.org/10.1063/1.4944659 (abstract)

**Folding and crumpling**
- Farain, K. (2020). A relaxation constant in the folding of thin viscoelastic sheets. *Phys. Rev. Applied* 13, 014031. https://doi.org/10.1103/PhysRevApplied.13.014031
- Lechenault, F., Thiria, B., Adda-Bedia, M. (2014). Mechanical response of a creased sheet. *Phys. Rev. Lett.* 112, 244301. https://doi.org/10.1103/PhysRevLett.112.244301
- Jules, T., Lechenault, F., Adda-Bedia, M. (2020). Plasticity and aging of folded elastic sheets. *Phys. Rev. E* 102, 033005. https://doi.org/10.1103/PhysRevE.102.033005
- Thiria, B., Adda-Bedia, M. (2011). Relaxation mechanisms in the unfolding of thin sheets. *Phys. Rev. Lett.* 107, 025506. https://doi.org/10.1103/PhysRevLett.107.025506 (abstract)
- Benusiglio, A., Mansard, V., Biance, A.-L., Bocquet, L. (2012). The anatomy of a crease, from folding to ironing. *Soft Matter* 8, 3342-3347. https://doi.org/10.1039/C2SM07151G
- Wahlström, T. (2009). Prediction of fibre orientation and stiffness distributions in paper: an engineering approach. In *Advances in Pulp and Paper Research*, Trans. XIVth Fund. Res. Symp., Oxford, S. J. I'Anson (ed.), FRC, 1039-1078. https://doi.org/10.15376/frc.2009.2.1039 ; PDF: https://bioresources.cnr.ncsu.edu/wp-content/uploads/2019/05/2009.2.1039.pdf (DOI found by the critic). MD/CD stiffness values for an 80 g/m² copy paper were cross-checked on a manufacturer datasheet: https://cdn.lomax.dk/image/upload/dokumenter/1515200_4.pdf
- Pál, M., Dedijer, S., Koltai, L., Gregor-Svetec, D., Cigula, T., Pavlović, Ž., Milić-Keresteš, N. (2021). Fold cracking of coated papers: investigation on automated computer-aided visual assessment method. *Nord. Pulp Pap. Res. J.* 36(4), 626-642. https://doi.org/10.1515/npprj-2021-0041 (abstract; author list as found by the critic, initials after the first author not all checked; the direction claim was not re-read)
- Beex, L. A. A., Peerlings, R. H. J. (2009). An experimental and computational study of laminated paperboard creasing and folding. *Int. J. Solids Struct.* 46, 4192-4207. https://doi.org/10.1016/j.ijsolstr.2009.08.012
- Blair, D. L., Kudrolli, A. (2005). Geometry of crumpled paper. *Phys. Rev. Lett.* 94, 166107. https://doi.org/10.1103/PhysRevLett.94.166107
- Andresen, C. A., Hansen, A., Schmittbuhl, J. (2007). Ridge network in crumpled paper. *Phys. Rev. E* 76, 026108. https://doi.org/10.1103/PhysRevE.76.026108
- Deboeuf, S., Katzav, E., Boudaoud, A., Bonn, D., Adda-Bedia, M. (2013). Comparative study of crumpling and folding of thin sheets. *Phys. Rev. Lett.* 110, 104301. https://doi.org/10.1103/PhysRevLett.110.104301
- Gottesman, O., Andrejevic, J., Rycroft, C. H., Rubinstein, S. M. (2018). A state variable for crumpled thin sheets. *Commun. Phys.* 1, 70. https://doi.org/10.1038/s42005-018-0072-x
- Andrejevic, J., Lee, L. M., Rubinstein, S. M., Rycroft, C. H. (2021). A model for the fragmentation kinetics of crumpled thin sheets. *Nat. Commun.* 12, 1470. https://doi.org/10.1038/s41467-021-21625-2
- Matan, K., Williams, R. B., Witten, T. A., Nagel, S. R. (2002). Crumpling a thin sheet. *Phys. Rev. Lett.* 88, 076101. https://doi.org/10.1103/PhysRevLett.88.076101
- Habibi, M., Adda-Bedia, M., Bonn, D. (2017). Effect of the material properties on the crumpling of a thin sheet. *Soft Matter* 13, 4029-4034. https://doi.org/10.1039/C6SM02817A
- Lin, Y. C., Wang, Y. L., Liu, Y., Hong, T. M. (2008). Crumpling under an ambient pressure. *Phys. Rev. Lett.* 101, 125504. https://arxiv.org/abs/0804.4768
- Cambou, A. D., Menon, N. (2011). Three-dimensional structure of a sheet crumpled into a ball. *PNAS* 108(36), 14741-14745. https://doi.org/10.1073/pnas.1019192108
- Leal, F. C. B., Gomes, M. A. F. (2022). Unfolding of crumpled thin sheets. *Phys. Rev. E* 106, 025002. https://doi.org/10.1103/PhysRevE.106.025002
- Cerda, E., Mahadevan, L. (1998). Conical surfaces and crescent singularities in crumpled sheets. *Phys. Rev. Lett.* 80, 2358. https://doi.org/10.1103/PhysRevLett.80.2358
- Cerda, E., Mahadevan, L., Pasini, J. M. (2004). The elements of draping. *PNAS* 101(7), 1806-1810. https://doi.org/10.1073/pnas.0307160101

**Graphics and animation**
- Schreck, C., Rohmer, D., Hahmann, S. (2017). Interactive paper tearing. *Comput. Graph. Forum* 36(2), 95-106. https://doi.org/10.1111/cgf.13110
- Lejemble, T., Fondevilla, A., Durin, N., Blanc-Beyne, T., Schreck, C., Manteaux, P.-L., Kry, P. G., Cani, M.-P. (2015). Interactive procedural simulation of paper tearing with sound. *MIG 2015*, 143-149. https://doi.org/10.1145/2822013.2822029
- Schreck, C. et al. (2015). Nonsmooth developable geometry for interactively animating paper crumpling. *ACM Trans. Graph.* 35(1), 10. https://doi.org/10.1145/2829948
- Narain, R., Pfaff, T., O'Brien, J. F. (2013). Folding and crumpling adaptive sheets. *ACM Trans. Graph.* 32(4), 51. https://doi.org/10.1145/2461912.2462010
- Pfaff, T., Narain, R., de Joya, J. M., O'Brien, J. F. (2014). Adaptive tearing and cracking of thin sheets. *ACM Trans. Graph.* 33(4). https://doi.org/10.1145/2601097.2601132
- Hong, L., Card, S. K., Chen, J. (2006). Turning pages of 3D electronic books. *Proc. IEEE 3DUI 2006*, 159-165. https://doi.org/10.1109/VR.2006.135
