# Edge fibres: the loose fibres and fuzz at every paper edge (and the companion tape edge shadow)

Status: design only (19 Dec), reviewed 19 Dec (fixes: true pixel footprint for the stroke width, orientation divisor, resize and stretch rule and gate G15, G4 rewritten, long-hair share, compile caution, file ownership of the detail hunk). Nothing in `app/src` has been changed. Ledger rows: RND-154 to RND-164 (owner requests U069 and U070), links to CUT-012, CUT-018, CUT-023, CUT-094, CUT-098, CUT-114, CUT-123, CUT-135, RND-136, RND-137, RND-148. Owner requests, verbatim:

- U070: "and all the edges need a little bit of texture. right now they are smooth, but in reality there would be some fibers and stuff sticking out".
- U069: "the tape also needs edge shadow" (decided: it reverses open question 5 of `docs/EDGE_OCCLUSION.md`; section 9 of this file is its design).

Image labels used below: REAL = a photograph, micrograph or scan from `references/`; RENDERED = our renderer. Realism is calibrated on REAL plain-paper photographs only. REAL numbers come from a measurement pass of this lane: 18 REAL photographs looked at one by one (list in section 1.1; two more, a ribbed kraft wrap and a black duct tape on equipment, were viewed and gave nothing usable), one of them measured with a script (white torn paper on black, 1016 columns), the others measured by eye against a known object in frame or against the paper's own fibre width, so most millimetre figures are low to medium confidence (a factor of 2 either way) and scale-free ratios are better. RENDERED numbers come from reading the shaders and from five RENDERED contact sheets of earlier lanes (listed in section 2.1). Raw measurement scripts and crops are design notes, not in the repo.

## 0. The design in twelve lines

1. Today a cut edge is an exact signed-distance step with a constant thin band; for every tool except torn the shader discards everything outside the silhouette (`if (e < -reach) discard`, `piece.ts:178-179`, `reach = pixMm`), so a fibre cannot stick OUT anywhere. Torn edges have one soft haze term (`tornFibres`, `paper.ts:528-551`) made of value-noise blobs, not strokes, whose lattice scales with the pixel footprint (it re-arranges when you zoom, CUT-023).
2. The new term is a SHADER-SIDE, analytic hair field outside (and a short fuzz just inside) every cut edge: hashed hair roots on the 2-D cell of the edge foot (piece-local millimetres, piece seed), each a thin curved capsule that leans a little from the outward normal and tapers to its tip. It is drawn in the existing piece draw, not in the mask.
3. Two populations share one loop body: SHORT fuzz (0.03 to 0.25 mm, dense, 4 to 12 per mm) and LONG hairs (up to the paper's fibre length, 0.3 to 3 per mm), plus coarse "tuft zones" along the edge where both thicken (cluster behaviour).
4. Everything is physical millimetres: length, width (10 to 25 um), density per mm of edge. Positions depend only on piece-local position, the piece seed and the paper; never on zoom, dpi, tile origin or frame. Pieces rotate and mirror with their hairs; a viewport frame, an export tile and a 600 dpi export draw the same hairs.
5. Rim micro-roughness (a 0.004 to 0.07 mm displacement of the cut line itself, in the shader) and a thin inside lightening band give the edge its grain where hairs are still sub-pixel; this is what "a little bit of texture" is at the default zoom.
6. Per tool and per paper numbers (section 5) come from the REAL photographs; paper stiffness and length come from the paper table (`tearFiberMm`, a new per-paper fuzz factor).
7. Skill sets blade sharpness (`bladeSharpnessFor`, later the Materials channel): Daycare is ragged and fuzzy (about 3x the hairs of Master, longer, with tufts), God-like keeps only the paper's own physical floor (a little under Master: `fibreK` 0.5 against 0.6) and is never a vector line.
8. New setting "Edge fibres", Render tab, Paper section, second row under "Edge shadow": 0 to 2, 1 = real paper, ends None and Fuzzy, level `all`, the knob shows a ragged edge. Style defaults vary (Cut & Glue 1.0); skill never scales the setting.
9. Fibres cast no ring: the Edge shadow reads the piece's coverage mask, hairs are not in it. They are drawn after the shadow pass, so hairs read bright against a shadow, as in the REAL photographs.
10. Tape: long edges of masking and washi get the same hairs (clear film and electrical vinyl none), torn ends keep their profile fibres, both scaled by the setting; the tape also gets the Edge shadow ring in the glue pass, strength by tape thickness (table in section 9). Printed, photo and card edges use the same model with their paper rows (RC photo paper and coated card are nearly clean).
11. Cost: no new pass, no new texture. The hair function REPLACES `tornFibres` (compile roughly neutral, budget +120 ms of the 368 ms headroom), the piece quad grows from 0.6 mm to at most 2.7 mm of reach. Detail-pass hairs (W3, `detail.ts`) are dropped in favour of this one function (it is footprint adaptive).
12. Identity: every default render with a piece or a visible card edge changes once (intended); with Edge fibres 0 non-torn edges are bit-identical to today and torn edges lose their old haze. One baseline re-record, in two fresh browsers, after the determinism lane and the zoom W2 lane (section 11).

## 1. What REAL edges show (REAL)

### 1.1 What was looked at

All REAL (none RENDERED). Path under `references/`:

| Photo | What it is | Used for |
|---|---|---|
| `03-torn-edges/tear-profile__white-paper-on-black-3-fibers__flickr.jpg` (also measured by script) | torn white paper on black, 1024 x 683 | fringe depth, mean tail, long hairs |
| `03-torn-edges/white-core__black-paper-jagged-tear-white-fibres__unsplash.jpg` | torn black card, white core, hairs on the dark ground | density and brightness on dark |
| `01-scissors-cuts/dull-cut__newspaper-torn-10x-micrograph__commons.jpg` | torn newsprint, 10x, letters give the scale (x-height 60 px, about 1.1 mm, so about 50 px per mm) | hair density, length, angle, curl |
| `01-scissors-cuts/dull-cut__frayed-edge__flickr.jpg` | macro of a frayed printed paper edge, shallow focus | tuft shape, colour of fibres |
| `08-paper-types/construction-paper__macro-cut-edge-loose-fibers__commons.jpg` | scissors-cut yellow construction paper disc, macro | the cut-edge fuzz rim and snip-restart tufts |
| `08-paper-types/construction-paper__stacked-sheet-edges-fibrous__flickr.jpg` | stack of cut construction sheets, edge on | edge lightening on dyed paper |
| `14-paper-macro-textures/microscope__blotting-paper-cut-edges__flickr.jpg` | scissor-cut blotting paper under a microscope | cut edge at 50 to 150 um scale |
| `08-paper-types/cardstock__closeup-cut-edges-scallop-zigzag__flickr.jpg` | die-cut and scissor-cut cardstock | coated and thick card: almost clean |
| `02-knife-cuts/papercut__black-papercut-edge-tilted__flickr.jpg` | knife and scissor cut black card, grazing | rough matte edge face, no hairs outside |
| `01-scissors-cuts/cut-edge__paper-edge-macro-jesse1dog__flickr.jpg` | sharp-cut sheets, macro | sharp cut: a thin pale rim only |
| `14-paper-macro-textures/copy-paper__ream-stack-edge-macro__commons.jpg` | guillotined ream, side on | fine fuzz in rows, 0.02 to 0.06 mm |
| `04-burned-edges/macro-edge__charred-edge-ash-fringe-lifted__flickr.jpg` | burned paper edge macro | no hairs; micro-ragged rim, ash lip, flakes |
| `25-laser-cut-paper/laser-paper-edge__layered-coloured-paper-light-core-edges__flickr.jpg` | laser-cut layered paper | sealed: no hairs |
| `03-torn-edges/cardstock-layers__torn-kraft-liner-pieces-over-honeycomb__unsplash.jpg` | torn kraft pieces | thin pale fringe, long fibres rare at 10 cm |
| `03-torn-edges/photo-tear__bw-torn-photo-of-person__pexels.jpg` | torn printed photo on white | white core 1 to 2 px, hairs nearly invisible on white |
| `07-tapes-fasteners/washi-tape__torn-ragged-end-print-through__commons.jpg` and `masking-tape__strips-on-newspaper__commons.jpg` | washi roll, masking strips | slit edge fuzz, torn end |
| `07-tapes-fasteners/clear-tape__dispenser-serrated-blade-macro-residue__commons.jpg` | clear tape on a dispenser | film edges clean; dust at the edge |

The notes of those folders (`01-scissors-cuts/NOTES.md` lines 184-192 and 283-286, `03-torn-edges/NOTES.md` lines 35-44 and 180-182, `07-tapes-fasteners/NOTES.md` lines 44, 59, 208) are the source of the written ranges below; each number says whether it was seen in a photograph [R], read from those notes [N] or is an estimate [E].

### 1.2 Measured and observed

Measured by script on the torn white paper on black photograph (levels 0 for the ground, 232 for the paper; fringe depth = rows between the 25 % and 75 % crossings per column, 1016 columns): median 2 px, 75th percentile 3, 90th 4, 99th 8, maximum 22. Mean coverage profile above each column's 75 % line (paper = 1): 0.64, 0.41, 0.25, 0.14, 0.08, 0.04, 0.02 at 1, 2, 3, 4, 5, 7, 9 px. That is a dense micro-fuzz with a steep tail (coverage halves every 1.5 px) plus a few isolated long hairs (1 to 3 per 260 px of edge, 15 to 25 px long, 1 px wide, within 20 degrees of the normal, nearly straight, 30 to 60 % of the paper's brightness). One pixel is about 0.03 to 0.06 mm if a single fibre (20 to 40 um) is one px wide [E], so the fuzz reaches 0.12 to 0.25 mm (90 %), the long hairs 0.5 to 1.4 mm, about 0.3 to 0.8 long hairs per mm. The mean profile includes the edge's own roughness, so it is an upper bound of the fuzz.

Review re-count (19 Dec, an independent script on the same REAL photograph, per column the height of the highest pixel above 40 of 232 within 45 px above the paper edge, runs of adjacent columns counted once, 1016 columns): 25 hairs at 8 px or more, 18 at 10 px or more, 9 at 15 px or more, 8 at 20 px or more (the 1 to 3 per 260 px above reproduce at 15 px and over: 2.2). Per millimetre that is 0.4 to 0.8 hairs of 0.25 mm or more (8 px) and 0.13 to 0.27 of 0.5 mm or more (15 px) if a pixel is 0.03 to 0.06 mm. So the G1 band "long (>= 0.3 mm) 0.3 to 1.0 per mm" rests on the 8 px count; the "0.5 mm and over" subset is 3 to 6 times rarer, and the length distribution of section 3.1 (median `L/2.3`, p95 about 3.4 times that, cap 0.9 mm on printer) gives about 0.55 of the long hairs over 0.5 mm against 0.36 in the photograph (9 of 25), so F3 should expect to narrow the length spread (the exponent 1.5 in the `len` law; the share over 0.5 mm moves little with the median alone) when it fits G1. The pixel scale is the weak point (no ruler in frame).

### 1.3 Per paper and tool (what REAL edges show)

| Edge | Fibre length | Density per mm of edge | Angle from the outward normal | Brightness | Thickness | Cluster behaviour | Source |
|---|---|---|---|---|---|---|---|
| Torn, wood-pulp (copy, newsprint, magazine strips) | fuzz 0.05 to 0.25 mm; hairs 0.2 to 1 mm, rare to 1.5 mm | fuzz 5 to 8 (dense); distinct hairs 2 to 3 on newsprint, 0.3 to 0.8 on copy paper | 60 % within 20 deg, tail to 60-70 deg; newsprint curled, some lie along the edge | on dark ground: fuzz 60 to 90 % of the paper, single hairs 30 to 60 %; on a light ground: a faint grey halo, 3 to 8 % contrast | 15 to 40 um | tufts where a fibre bundle was pulled: about 1 per 5 to 15 mm | [R] micrograph, white-on-black; [N] 03 notes lines 35-38 |
| Torn, cotton / rag (watercolour, handmade) | 1 to 3 mm | 1 to 3 | wider, curved | as above, thicker feathers | 15 to 40 um | frequent | [N] 03 notes line 37 and 98 |
| Torn, kraft / board | 0.5 to 2 mm, thin pale fringe; at 10 cm field only the fringe shows | 2 to 4 | wide | pale tan, lighter than the face by 10 to 25 % | 20 to 40 um | ply fuzz patches on board | [R] kraft photograph |
| Torn, dyed-through construction paper | short and dense: 0.2 to 0.6 mm | 6 to 10 | wide | the same hue lifted 5 to 15 % toward white | 15 to 30 um | rare | [N] 03 notes lines 50-53 |
| Scissors, sharp, uncoated (printer, construction) | fuzz 0.03 to 0.15 mm all along; snip-restart tufts 0.3 to 1.2 mm | fuzz 6 to 12 (a lighter, grainy rim); tufts 1 per 20 to 40 mm | within 45 deg, many lie along the edge | rim 10 to 25 % lighter than the face on dyed paper; tufts pale | 10 to 25 um | tufts at snip restarts only | [R] construction disc, blotting paper; [N] 01 notes line 40 |
| Scissors, dull or low skill | 0.1 to 0.5 mm, up to about 1 mm; a folded lip | 2 to 3 times sharp | wide | lighter, chewed | 15 to 30 um | stretches of torn-ahead edge, 5 to 20 mm | [N] 01 notes lines 184, 252-253; ledger CUT-123 |
| Scissors on coated or thick card (cardstock, photo, magazine) | under 0.06 mm | under 2 | - | a thin white core line only | - | none | [R] cardstock scallop and zigzag, 01 notes line 40 |
| Knife, sharp | under 0.05 mm; pull-out on soft paper 0.1 to 0.3 mm | 1 to 3 | - | thin pale rim | 10 to 20 um | rare at corners and overruns | [R] jesse1dog macro, black papercut |
| Guillotine / clean stock edge | 0.02 to 0.06 mm | rows of fuzz | - | slight | - | none | [R] ream edge |
| Burned | no paper hairs; ash flakes 0.03 to 0.15 mm and a grey ash lip 0.1 to 0.2 mm | 1 to 2 flakes | - | grey, darker than paper | 30 to 80 um | flakes along curls | [R] charred edge macro |
| Laser | none (sealed, brown) | 0 | - | thin pale or brown line | - | none | [R] laser layered paper |
| Slit tape edge: masking | 0.05 to 0.3 mm | 2 to 4 | - | pale, faint | 15 to 25 um | - | [N] 07 notes line 44, [R] strips photograph |
| Slit tape edge: washi | 0.1 to 0.6 mm; long kozo fibres to 1 mm | 1 to 3 | wide | pale whiskers | 15 to 25 um | - | [R] washi roll, [N] 07 notes line 59 |
| Torn tape end: masking / washi | 0.2 to 0.8 mm / 0.5 to 2 mm | feathery | wide | paper-coloured | - | - | [N] 07 notes lines 44, 59 |
| Clear film, vinyl | none (a bright specular edge line) | 0 | - | - | - | - | [R] dispenser macro; 07 notes line 199 |

How it changes with the blade and the maker [R/N]: a sharp blade shears fibres cleanly (a smooth fibre end, a fuzz under 0.1 mm); a dull blade crushes, folds a lip over and tears ahead (long single fibres 0.2 to 0.5 mm, sometimes 1 mm); a tear is fibre-by-fibre and always leaves the long fibres (the skill of the tearer changes the path, not the fibres: `torn.ts:13` already says so). The maker's skill sets only the blade, hence only the cut tools.

Confidence: lengths and densities are low to medium (no ruler in any frame); brightness, angles and cluster behaviour are medium (scale free). What is not in any REAL photograph: a controlled series of one paper cut with one blade at several sharpness values; an arc-length-resolved count of tufts. Both are open (section 13, question 9).

## 2. Why our edges look smooth (RENDERED and the code)

### 2.1 What was looked at

RENDERED, all from earlier lanes' output: the Edge shadow contact sheet (clean white and cream cards, S 1, 4, 8: straight crisp edges with a soft shadow), the demo card crop at zoom 2 (tree, ornaments and tape: crisp circles, a ragged tape end), the ornament at five skill levels (scissors, skill 0.05 to 1: wobble and facets at the low end, a clean disc at the top, a smooth edge line at every level), the zoom lane's "kraft torn, S4 and S8, base and detail" strip (a few white hairs only in the detail pass) and "printer scissors, S4 and S8, base and detail" (a clean straight edge, 2 to 3 tiny hairs in the detail version). Verdict, same as the owner's: the paper has fibre texture inside but the edge is a clean vector line with a constant rim.

### 2.2 Where the smoothness comes from, edge kind by edge kind

| Edge | What draws it | Why it reads smooth | Can a fibre stick OUT beyond the mask today? |
|---|---|---|---|
| Scissors, knife, pinking, deckle, laser, folded, clean | `cutEdge` (`paper.ts:494-525`): `alpha = clamp(e/pixMm + 0.5)` on the exact signed-distance field; a core band of constant width modulated by one 1.6 mm noise; a crush shadow; a bevel | the field is exact (`rasterize.ts:6-9`), so the line is mathematically straight to 0.1 px; the only modulation is 1.6 mm and slower; nothing varies at 0.02 to 0.3 mm, where real fibres live | NO: `reach = pixMm` and `if (e < -reach) discard` (`piece.ts:178-179`); the quad margin is 0.6 mm (`Renderer.ts:2082`) |
| Torn | geometry (fine fractal outline down to 0.09 mm and teeth, `torn.ts:200-229`) + core band + `tornFibres` | the haze is isotropic value-noise blobs cut at `smoothstep(0.62, 0.8)` of a lattice of cell `max(0.035, pixMm)` (`paper.ts:532-537`), 0.18 haze within 0.04 + 0.05 L mm, `dens * 0.9 * sub` with `sub = min(1, 0.06/fw)`: at the fit zoom (0.12 mm/px) sub = 0.5 and the whole thing is a faint, structureless soft rim | YES, to `tearFiberMm + 0.15` mm, but as blobs, and the pattern scales with `pixMm` so it re-arranges while zooming (ledger CUT-023, RND-137) |
| Burned | `cutEdge` burned branch | char / ash bands are mm-scale; the rim jitter is 0.14 mm x skill | no (no flakes, no crumbs outside) |
| Cut geometry fibres | `strokes.ts` tags, tabs, undercut bridges (`fibrePx` 0.05 to 0.12 mm, only at events) | rare events; a clean polygon at God-like | those are real geometry, so yes, but 0 to 3 per piece |
| Mask texel | `rasterize.ts`: 11.8 px/mm at 300 dpi, texel 0.085 mm; field pad 8 to 13 mm (`piecePad`) | a hair (15 to 25 um) is 1/4 of a texel: it cannot live in the mask at 300 dpi | n/a |
| Printed and photo piece edges | same `cutEdge`, white core colour | edge colour is right (core band) but the line is clean | no |
| Card edge (table on) | `cardSdfAt` + `cutEdge` with the card's edge tool, default `clean` = tool 8: bevel only (`paper.ts:503-506`) | the smoothest edge in the app: no band, no fibres | no: the card quad is the card rectangle (`Renderer.ts:1600`); the detail design extends it, the base does not |
| Tape long edges | `cov = ss(hw+aa, hw-aa, abs(p.y))` (`glue/shaders.ts:749`) | exact straight lines | no |
| Tape torn ends | per-sample fibre lengths along the cross profile (`tapeLook.ts` `tapeProfile`, `glue/shaders.ts:750-800`) | already fibrous, only for kinds 1 to 3 and only at the ends | yes (ends only) |
| Zoom detail pass hairs (W3) | `detail.ts` `detailHairs` | designed (median 0.09 mm, 12 um wide, shed 0.3 scissors) but gated to a pixel under 0.08 mm and "skipped entirely at default views and at 300 dpi exports" (RND-136); not registered yet | at S >= 1.06 only |

So there are exactly two reasons, and they stack: (a) NOTHING IS DRAWN OUTSIDE THE SILHOUETTE for 7 of the 8 tools (the discard and the 0.6 mm quad), and (b) INSIDE the silhouette the only modulation is 1.6 mm or slower, so the AA step of an exact distance field is the whole edge. A fibre is a feature of 10 to 25 um wide and 30 to 1500 um long: it needs a coverage term outside the SDF edge (hashed strokes, below), a displacement of the line at 5 to 70 um (rim roughness), and a quad that is allowed to reach.

## 3. The model

All lengths are millimetres in the piece's paper frame (`pmm = v_tex * mmPerTex + u_seedOff`, the frame every paper texture already uses, `piece.ts:181`). Notation: `e` signed distance to the cut (mm, plus inside), `d = max(-e, 0)` distance outside, `foot = pmm + nOut * e` the point of the edge below the pixel, `tng = (-nOut.y, nOut.x)` the edge tangent.

### 3.1 The hair

One hair is a curved, tapered capsule rooted at the edge, hashed on the 2-D cell of the foot (the same device as `detailHairs`, `detail.ts:108-129`, kept because it is curvature safe without an arc-length parameter):

```
cell     = floor((foot + tng * k * C) / C), k = -1, 0, 1        three cells along the tangent cover a leaning hair
h, h2    = hash of (cell, seed, class)                          one hash, the second draw derived (the shipped "hair1" form)
root     = (cell + h.xy) * C                                    jittered inside the cell
a        = gauss(h.y) * sigma(class)                            lean from the outward normal, truncated at maxAng
len      = min(Lmed * exp(1.5 * (h2.x + h2.y + h2.z - 1.5)), Lcap)   log-normal-like: most short, a few long
bend     = (h2.w - 0.5) * 0.5 * len * t^2                        curl, t = 0..1 along the hair
width    = W * (1 - 0.5 t)                                       tapers to the tip
cov      = max over the 3 cells of  step(h.w, p) * amp * (1 - smoothstep(...distance to the capsule axis...)) * (1 - smoothstep(0.7, 1, t))
```

Footprint adaptivity (the rule that keeps it free of shimmer): `wE = max(W, 0.8 * pixMm)`, `lenE = max(len, wE)`, `amp = (W / wE) * (len / lenE)`, so a hair thinner or shorter than a pixel is drawn as a 0.8 px wide, correspondingly fainter line (area preserving, the existing rule of `detail.ts:110-124`, which uses the TRUE `pixMm`). The TRUE footprint is used, not the RND-137 frozen one (`max(pixMm, 0.9995 / pxPerMm)`, ZOOM_TEXTURES Z4): the freeze exists for lattices whose CELL SIZE follows the pixel (`tornFibres` uses `fw = max(0.035, pixMm)`, so its pattern re-arranges when zooming). Here every cell size, root and length is fixed in millimetres and the footprint only widens the stroke, so there is nothing to freeze: positions are identical at every zoom by construction, and past one canvas pixel a hair RESOLVES (a 20 um hair is 0.8 px wide at S 4 and 1.9 px at S 8 at 300 dpi) instead of staying a faint 0.07 mm smear. (Review fix, 19 Dec: an earlier draft froze `pixMm` here, which would have capped the resolution of hairs at one canvas pixel, contradicting G1, which counts hairs on an S 8 crop.)

### 3.2 Two populations, one loop body

The cell must be wide enough that a leaning hair stays within the three cells: `C >= Lcap * (sin(maxAng) + 0.25) / 0.95` (`detailParams.ts:464`). With the long cap of a paper (0.9 mm for printer) that forces C to 0.7 mm and caps the density near 1 hair per mm, an order below the REAL fuzz (5 to 12 per mm). So the loop runs over two classes with one body and a small uniform array of class parameters:

| Class | Cell C | Hairs per cell | Length | Purpose |
|---|---|---|---|---|
| S (short fuzz) | 0.12 to 0.2 mm | 2 or 3 derived from one hash | 0.03 to min(0.25, Lcap) mm | the dense fuzz and the grainy rim; at the default zoom these are the soft light fringe |
| L (long hairs) | `Lcap * (sin(maxAng)+0.25)/0.95` | 1 | up to Lcap | the visible single hairs and tufts |

2 classes x 3 cells = 6 hash evaluations and 12 capsule tests, in one nested constant loop with ONE body (the Z3 rule: each heavy helper at one call site). A fragment evaluates it only where `d <= reach` (section 4.4): with the early branch it costs nothing away from edges.

Orientation bias (review note): the cells are 2-D, so a straight edge crosses `(|tx| + |ty|) / C` cells per mm of its length (1 / C along an axis, 1.41 / C at 45 degrees), and the hair density per mm would follow it: a round ornament would carry up to 41 % more hairs on its diagonals than at its poles. The table densities are for an axis-aligned edge; the build divides each class probability by `(|tng.x| + |tng.y|)` (one `abs` and one add per fragment, computed from the same `tng` as the loop) so the density per mm of edge is orientation free. G1 measures a straight edge at 0 and at 45 degrees and wants both inside the band.

### 3.3 Clusters (tuft zones)

A coarse hash of the foot (cell 5 to 12 mm along the edge, one hash) decides per zone a multiplier `z` in {1, up to `zMax`} with probability `zoneRate`: inside a zone the long class's probability and the length are multiplied (`p * (1 + 2z)`, `len * (1 + 0.6z)`). That is the REAL clustering (tufts at snip restarts and where a fibre bundle was pulled) without storing positions. Optional later (phase 2): snip joins known to the build place the zones exactly (section 13, question 7).

### 3.4 Rim micro-roughness and the inside band

Outside the hairs, the line itself: `e' = e + a_r * (n1 - 0.5) * 2`, with `n1` a hashed 1-D value noise of the foot's arc-like coordinate (`dot(foot, tng)` plus cell hash, wavelength 0.05 to 0.25 mm, two octaves) and `a_r` from the table (scissors 0.012 mm, knife 0.006, torn keeps its existing 0.07 jitter, clean 0.004). It displaces only the alpha and the core band: at the default zoom (0.12 mm per px) it appears as a faint grain on the AA ramp of +-10 % (a "little bit of texture" without any blur), at S 8 as a 1 px wobble, which is what the REAL macro photographs show (10 to 30 um ragged silhouettes). It never moves the SDF the shadow and glue passes use.

Inside, the existing core band already carries the lightening (`bw` 0.02 to 0.31 mm); the new term adds a hashed modulation to the band width (x 0.6 to 1.4 by a 0.3 mm noise) and, for dyed and uncoated papers, a +6 to +15 % lightening over 0.05 to 0.15 mm (the `01-scissors-cuts` notes line 40 give 5 to 15 % on dyed paper; the REAL stack photograph reads about 10 to 25 % by eye at its glancing angle, so the table stays at the lower, written range). Both scale with the setting and the paper factor.

### 3.5 Colour, opacity and compositing

Hair colour is the sheet's core colour (not the printed colour): `coreLin * 0.96` for undyed paper, `mix(core, 0.9, 0.3)` for dyed-through, times the rig's flat light `rg.eflat` (the existing `fibCol`, `piece.ts:613`). Opacity at full coverage 0.6 for torn and long hairs, 0.5 for cuts (the shipped `hairParamsFor` values). The composite is the shipped one (`piece.ts:612-617`): `lit = (lit * alpha + fibCol * fibA) / outA`, `alpha = outA`, `fibA` scaled by `(1 - alpha)`; hairs never write height, never enter `geomA` (so the edge glow and the Edge shadow ignore them) and are drawn in the same fragment as the piece: no extra pass.

## 4. Where it is drawn: shader, not geometry

### 4.1 The choice

| | Hairs in the mask / outline geometry | Hairs in the piece shader (chosen) |
|---|---|---|
| Resolution | the mask texel is 0.085 mm at 300 dpi (11.8 px/mm); a 20 um hair is a quarter of a texel and cannot be rasterised; at 600 dpi the export would have to rebuild the piece at 2x | analytic in mm: identical positions at every zoom and dpi, resolves into capsules as pixels shrink |
| Count | 400 mm of edge x 5 to 12 hairs per mm = 2000 to 5000 spikes per piece; outlines are decimated to 192 points per ring for stacking (`stacking.ts:29`); a ring with thousands of spikes breaks overlap tests (GLU-011), the SDF (`propagateClosestPoints`), the `width.ts` inside-distance probe and the build cost | no geometry change at all; the build key is untouched (render-side only) |
| Re-cut and rebuild | every hair is in the build key: a zoom or a dpi change that re-cuts re-rolls them (the exact problem CUT-023 names) | none: the render re-draws the same function |
| Shadows and rings | spikes would feed the Edge shadow coverage and the height field (a dark comb along every edge) | hairs are outside `geomA`, so no ring, no height |
| View frame W2, export tiles | tiles would need the spikes in the mask of neighbouring tiles | per-fragment, depends only on piece-local mm: no tile seam, no origin dependence |
| Cost at 600 dpi | rebuild x4 pixels of the mask | an edge band only (section 11.3) |

Geometry keeps what is bigger than a texel and belongs to the cut: torn teeth and fractal outline (>= 0.09 mm), snip tags, tabs and undercut bridges (0.05 to 0.12 mm, `strokes.ts`), whiskers up to 1 mm on dull scissors that CUT-123 wants as geometry events (kept, still planned: they are mistakes, the hairs here are the paper). Below one texel the shader owns the edge.

### 4.2 The base pass owns the hairs; the zoom detail pass gives its hairs up

`docs/ZOOM_TEXTURES.md` and `detail.ts` designed edge hairs for the footprint-gated detail pass (below 0.08 mm per pixel, not registered in the renderer yet): the owner's request is about the default view, so they cannot live only there. Decision: the one function lives in `PIECE_FS` (shared by the piece and card draws, it is already footprint adaptive); `detail.ts` loses its `hairs` chunk, `hairParamsFor` and the `u_dHair*` uniforms (the render-detail program gets cheaper, the ledger target is 150 ms idle), and the W3 card-quad extension by hair reach becomes unnecessary. `detailParams.ts` keeps the Q12 link (median `tearFiberMm / 2.3`) as the source of the torn row of section 5.2. Ledger: RND-136 keeps tooth, fibres and pores; its "loose fibres at cut and torn edges" moves to RND-159 (a note on RND-136 says so).

### 4.3 Zoom lane interaction (W3, W4)

- W4 windowed signed-distance tiles (corners exact to under a device pixel) improve `e` and `nOut`; hairs only read `e`, `nOut`, so they follow the better field with no change.
- RND-148 ("cut edges crisp, straight and exact at every zoom") is amended, not broken: the straight line stays exact in the mean; the rim micro-roughness is an intended local deviation of at most `a_r` (0.012 mm, 1.1 px at S 8). The gate for RND-148 measures the mean line (a fit), and the edge width gate (<= 2 device px) measures the ramp width, which a displacement does not widen.
- The detail pass, when it lands, is told "no hairs" (a uniform `u_dHair2.w = 0` until the chunk is deleted).

### 4.3b Resize and stretch (review addition, U026 to U028, CUT-079, CUT-082)

Hairs are physical: their length, width and density per mm are millimetres of paper and are never magnified with the piece (the resize rule keeps the band below 3 mm of the edge spectrum unchanged). The positions follow the rule every paper texture already has: the hash domain is `pmm = v_tex * mmPerTex + seedOff` with `mmPerTex = ps / pxPerMm` of the CURRENT layer matrix, so during a resize inside the free band (+-13 %) the roots stay fixed in paper millimetres counted from the texture corner while the edge moves through them (the geometry in those units scales by the resize factor): the fuzz slides along the edge (like the tooth), it does not grow, and the count per mm is unchanged. A rebuild (a bucket step of 1/8 octave, a re-cut, a dpi change) moves the texture rectangle by up to one texel plus the pad rounding (`pieceRect`, `rasterize.ts:51-69`), which re-rolls the hairs of that piece once; this is the same event that re-rolls the paper tooth and is accepted for F1 (open question 8, arc-length keying, removes both). A stretched layer (`Transform.aspect`) draws the hairs in the same stretched texture frame as the paper texture (lengths along the stretched axis grow by the aspect; the quad margin and reach use `mmPerTexMin`, as `Renderer.ts:2083` does today, so no hair is clipped). Gate G15.

### 4.4 Reach, quad and the early discard

`reach` (`piece.ts:178`) becomes `hairReach + pixMm` with `hairReach = min(2.7, Lcap_eff + 0.15)` (`Lcap_eff = Lcap x lengthFactor`, 0 when the setting is 0 or the tool/paper has no hairs): `u_efReach`. The quad margin (`Renderer.ts:2082`, `reachMm`) uses the same number (today torn only: `tearFiberMm + 0.3 + 0.6`). The field texture's pad is 8 to 13 mm (`piecePad`), so the field is valid far past the reach; the export tile apron is 3.5 mm (`SCENE_REACH_MM`), above the cap. The card draw's quad (`Renderer.ts:1600`, the card rectangle) is extended by `hairReach` only when the table is on (`u_clip.z = 1`, `edgeOn`); with the table off the frame is the card and nothing exists beyond it.

An optimisation that belongs to this lane: the early discard currently happens after three taps of `u_fields` (`F`, `Fx`, `Fy`, `piece.ts:156-179`); the discard test needs only `F`, so the two gradient taps move below it. Fragments of the enlarged quad that are outside the reach then cost one tap.

## 5. Parameters

### 5.1 Per paper (starting values, to be calibrated in lane F3)

`L` = `tearFiberMm` (`model/papers.ts`), already the single fibre-length constant of the edges (Q12). `rho` = a new per-paper fuzz factor (a new field `edgeFuzz` in the paper table; documented here so the build lane adds it): the density multiplier. `sc` = a length multiplier.

| Paper | L (mm) | rho | sc | Notes (source) |
|---|---|---|---|---|
| cardstock | 0.6 | 0.5 | 1.0 | [R] clean thin rim; fuzz at tears only |
| construction | 1.4 | 1.4 | 0.7 | [N] short dense fuzz 0.2 to 0.6; dyed: pale hairs |
| printer | 0.9 | 1.0 | 1.0 | reference paper (ledger CUT-135 note: do not shorten without photos) |
| glossy-photo | 0.25 | 0.25 | 1.0 | [N] RC base: clean, glassy |
| matte-photo | 0.5 | 0.5 | 1.0 | |
| magazine | 0.4 | 0.6 | 1.0 | coated, bright white band, short |
| newspaper | 1.1 | 1.4 | 1.0 | [R] micrograph: densest and longest of the wood-pulp papers; across the grain x1.5 |
| kraft | 1.8 | 1.1 | 1.0 | [R] long fibres, pale fringe |
| cardboard | 1.0 | 1.0 | 1.0 | ply fuzz (cap raised 0.6 mm on tears) |
| tissue | 1.5 | 0.7 | 1.0 | translucent: low contrast |
| watercolor | 2.2 | 0.9 | 1.0 | cotton, long feathers |
| vellum | 0.2 | 0.3 | 1.0 | |
| wrapping | 0.6 | 0.9 | 1.0 | thin, coated |
| parchment | 1.2 | 0.8 | 0.8 | stiff fine fuzz |
| foil, glitter | 0.5, 0.4 | 0 | - | metal or flake coat: no hairs from the face (the white core still shows on a tear) |
| stickers: vinyl, clear, foil | - | 0 | - | no paper fibres; Paper stickers use `printer` with rho 0.5 |

### 5.2 Per tool (base values at Master skill, setting 1, printer paper; the paper row scales density by `rho` and length by `sc`)

Density is hairs per mm of edge, S plus L together, before the skill factor.

| Tool | Class S: p x hairs per cell, C | S length (mm) | Class L: p, length median, cap | Width | maxAng | Opacity | Tuft zones: rate, multiplier | Rim a_r | Inside lighten |
|---|---|---|---|---|---|---|---|---|---|
| Torn | 0.6 x 3, C 0.2 (9/mm) | 0.04 to 0.25 | 0.75, `L/2.3` (printer 0.39), `min(2.2, max(0.3, L))` (printer 0.9) | 14 to 20 um | 0.5 | 0.6 | 0.35, x3 | 0.07 (existing) | core band as today |
| Deckle | 0.6 x 3, C 0.2 | 0.05 to 0.3 | 0.75, `L/1.8`, `min(2.2, 1.2 L)` | 15 to 22 um | 0.6 | 0.6 | 0.4, x3 | 0.07 | band as today |
| Scissors | 0.5 x 2, C 0.14 (7/mm) | 0.03 to 0.14 | 0.15, `0.06 + 0.04 L`, `0.25 + 0.25 L` | 10 to 14 um | 0.7 | 0.5 | 0.12, x4 (snip restarts) | 0.012 | +8 % over 0.1 mm |
| Pinking | as scissors, x1.2 density | 0.03 to 0.14 | as scissors | 12 um | 0.7 | 0.5 | 0.15, x4 | 0.015 | +8 % |
| Knife | 0.4 x 2, C 0.14 | 0.03 to 0.08 | 0.08, `0.04 + 0.03 L`, `0.15 + 0.15 L` | 10 um | 0.5 | 0.5 | 0.05, x3 | 0.006 | +5 % over 0.05 mm |
| Clean (card, guillotine) | 0.25 x 2, C 0.14 | 0.02 to 0.06 | none | 10 um | 0.4 | 0.4 | 0 | 0.004 | +3 % |
| Burned | ash flakes only: class S, 0.3 x 2, C 0.25 | 0.03 to 0.15, 30 to 80 um wide, ash grey (0.30), opacity 0.5 | none | - | 0.9 | 0.5 | 0 | 0.04 | char as today |
| Laser | none | - | none | - | - | - | - | 0.004 | none |
| Folded | none (a fold is closed; cracks are a separate effect) | - | none | - | - | - | - | 0 | none |

The table values are those of a reference blade (`fibreK` = 1, section 6) on printer paper at setting 1. Densities that result: torn about 9 (S: 0.6 x 3 / 0.2 mm) plus 1.1 (L: 0.75 / 0.69 mm) = 10 per mm, of which the long ones (>= 0.3 mm) are about 0.5 to 0.8 per mm (REAL 0.3 to 0.8 on copy paper; newsprint with `rho` 1.4 and `L` 1.1 gives 1.5, REAL 2 to 3 distinct hairs); scissors about 7.1 (S: 0.5 x 2 / 0.14 mm) plus 0.34 (L: 0.15 / 0.45 mm) = 7.4 per mm at `fibreK` 1, 4.5 at Master (0.6), with tufts raising the local L density in 12 % of the edge (REAL fuzz 6 to 12 per mm for dyed uncoated paper: construction `rho` 1.4 gives 6.3 at Master; coated card `rho` 0.5 gives 2.3); knife 5.7 (S: 0.4 x 2 / 0.14) plus 0.2 (L) at `fibreK` 1 and about 3 at Master.

Hash classes (class index in the hash) keep S and L independent of each other, so changing the setting changes the amount, not the positions of the hairs that remain: density is applied as a threshold on `h.w`, so the set at 0.5 is a subset of the set at 1.

### 5.2b Lane F1 calibration and the D1 band rule (19 Dec)

D1 (edges through cell corners got about half the hairs): the loop now visits the 3 x 3 cells round `floor(foot / C)` and keeps a hair only when its root lies within C/2 of the edge line (`efBand`); density per mm is `n p / C` at every offset and angle, and the orientation divisor is gone (unit test: 3 tools x 5 angles x 12 offsets within 10 %).

Table changes after measuring the GPU output beside the REAL bands (each with its reason):
- torn S `p` 0.6 to 0.7: at S 8 the printer tear resolved only 5 per mm of the designed 9 (the shortest hairs fall under the 0.8 px width floor); the table density is 10.5 per mm now.
- torn L `p` 0.75 to 0.72, and the long class density is held per mm across papers (more hairs per cell on the wide-cell papers): watercolour long hairs measured 0.15 per mm against the REAL 0.5 to 2.
- scissors S: `p` 0.5 to 0.6, cell 0.14 to 0.16, median 0.06 to 0.08 mm (hairs shorter than 0.05 mm are not visible at any zoom, and the Master median measured 0.04, below the REAL 0.05 to 0.15); knife S: `p` 0.4 to 0.42, median 0.065 mm.
- The G1 measurement counts only hairs of 0.045 mm and more, over both edges of a piece (`hairsBoth`).

What the sheet shows (RENDERED beside REAL, zoom 1, 4, 8): at zoom 1 a slightly rough edge, no halo, no blur; at zoom 4 and 8 a fuzz of short hairs along the tear with a few long ones, tufts visible; fibres 0 is the clean edge; scissors Master and knife are sparse and faint, Daycare rougher. Still unlike REAL: the short hairs lean alike and read as a comb; the long kraft hairs are thick and branching, heavier than the REAL loose fibres. Next calibration: more lean variation and thinner long hairs.

### 5.2c Lane F1b: the measure was wrong, then the look (19 Dec, later)

**The big finding: the G1, G6, G7 failures of F1 were mostly a measuring fault.** `edgeCrop` gave `measureOutside` the RAW crop of a LEFT edge unmirrored (paper on the right), so every left-edge count was junk (a torn left edge counted 1 hair in 20 mm, a laser and a folded edge 0.025 per mm from the same junk). Fixed in `tests/fibres/lib.mjs` (`raw` is now outward for both sides). That one fix gave: laser and folded exactly 0, G6 left and right within 4 %, G7 monotone (the "Weekend below Master" was the left side), and G1 within a few hairs of the bands. The coverage integral "3.5 x at S 1" of G4 was the paper's own anti-aliased edge ramp (one pixel wide, so 8 x wider at S 1) in the raw integral: the HAIR integral (with Edge fibres minus with 0) is 1.11, 0.85 (S 2), 0.91 (S 4) of the S 8 value: no halo, no widening (the stroke is footprint adaptive in coverage, not in width: the 0.8 px floor with `amp = W / wE`, and now a probabilistic union of overlapping hairs instead of `max`, which had lost 26 % of the area at S 1).

**Counting like a person.** A connected component of hair pixels merges the hairs of a dense row that touch near the root (Daycare scissors: 13 drawn per mm, 4 counted). `measureOutside` now counts the hairs that CROSS a line parallel to the paper body: at max(0.045 mm, the ramp + 1 px) out for the total, at 0.3 mm for "long". The 0.045 mm is the shortest hair the measure counts (a hair under 0.045 mm is under half a pixel at S 4 and is not seen as a hair at any zoom); the torn ramp for the measure is 0.03 mm (it was 0.05, which hid the shortest tear fuzz). Medians and p95 still come from the connected components' lengths. Samples are 20 mm per edge, both edges (the 6 mm samples of the parity and resize gates gave 3 to 8 hairs and were noise; they are 18 to 22 mm now).

**Look changes** (each against the REAL close-ups: the short hairs read as an evenly spaced comb with parallel lean; the long ones thick and branching):
- Curl: `efCapsule` takes `bend` and `lref`: a one-sided bend (0.7) plus a slow wave (0.3) whose sign is a second draw (a C or an S), at most `bend` x the class's longest hair sideways (S 0.25, L 0.5), as a function of the distance along the hair over `lref`, so a shorter hair at a smaller setting is the start of the same curve (the nested sets stay nested: gate G8 0.99+). bw = 0.5 is straight.
- Lean: 60 % the hair's own draw plus 40 % that of its 0.5 mm region (tufts lean the same way); `maxAng` torn and deckle 0.5/0.6 to 0.8 (60 to 70 % within 20 degrees: the REAL 60 %), scissors and pinking 0.8, knife and clean 0.7.
- Clumping: the density of each 0.5 mm region is 0.6 to 1.4 (mean 1): the fuzz is not a comb. (At p = 1, the capped Daycare class, the mean of min(1, gain) is 0.9.)
- Long hairs are finer: width x 0.65 (`EF_LONGW`); 0.5 was tried and rejected (G1 newsprint long 0.975, watercolour p95 long 0.86: too faint to count). The long cell now holds the lean and the curl (`EF_CAPS_L` 0.5), so it is larger; the long class's `p` is now a DENSITY per mm on printer (torn 1.043, deckle 0.809, scissors 0.336, knife 0.366: the old per-cell values divided by the old cell) so the count does not follow the cell.
- Scissors and pinking: width 12 to 14 um, opacity 0.5 to 0.65; knife 10 to 12 um, opacity 0.5 to 0.6 (Master scissors and knife fuzz is visible at zoom 4 and Daycare is clearly rougher, 2.3 x the count). Torn S class: `p` 0.7 to 0.85 (G3 reseed 5.999 was a band edge; 6.25 now), `lenMax` 0.25 to 0.19 (the cell must hold the lean: 0.2 mm).
- Cardstock and glossy photo stay nearly clean (p95 0.138 and 0.148 mm, totals 2.0 and 1.05 per mm); at zoom 1 only a slightly rough edge.

**Numbers after F1b** (S 8, both edges, 20 mm each): torn printer total 6.4 (band 6 to 12), long 0.93 (0.3 to 1.0), medianLong 0.51; newsprint long 1.15; watercolour long 1.3, p95 long 1.43; scissors printer 3.7 (2.5 to 6), cardstock 2.0, glossy photo 1.05, knife 2.4; laser and folded 0. Ladder (scissors, printer): Daycare 8.6, Kindergarten 8.3, Weekend 5.2, Master 3.7, God-like 3.2: ratios 2.3 and 0.87. The analytic expectation of the table (`expectedHairsPerMm`) is about 2 x the count of a person (torn S 12.75 drawn per mm): the unit-test bands for it are wider (15) than the REAL bands of the GPU gate.

**Setting 0 and the torn haze (decision).** The owner rule is "0 = off = clean". The shipped program has no old torn haze, so a torn edge at Edge fibres 0 is a clean edge (21 of the 175 identity probes differ from the old baseline in that mode: the torn ones, and the 3 tape ones below); the legacy haze lives only in the `?legacytorn=1` program the identity proof (`tests/fibres/identity-off.mjs`) uses. With the legacy program, fibres 0 and the tape ring off, 172 of 175 hashes equal the pre-feature baseline (`tests/zoom/golden/identity-baseline.pre-fibres.json`, kept for the proof); the other 3 (tape/render/scale-0.707 frame and padded, tape/export/phone@1) differ by one byte of 1 LSB each (lane T1's extra tape shader code, measured by T1; not re-measured here).

**View reach.** The view keeps the hair reach the scene needs (the largest hair of any piece's tool and paper, and of the card's edge, plus the 0.3 mm margin: `Renderer.fibreSceneReachMm`), not the 3.0 mm worst case; the worst case cut the pixel budget of scenes with tape and dropped the exact-S rows of G2 to S 12.

### 5.3 Per grain

Across the grain the fringe is longer and denser on newsprint and wrapping (ledger CUT-135: 1.5 to 2.5x); the edge's angle to the grain is `dot` of the tangent with the grain vector (`u_grainV`, already in `paperSurf`): length x `(1 + 0.5 * across)` on papers with anisotropy >= 0.8 (`PAPER_ANISOTROPY` newsprint 1, wrapping 1, tissue 0.9, kraft 0.8), x 1 on the rest. The hairs' lean is symmetric.

## 6. Skill ladder, Materials and God-like

The skill that matters is blade sharpness: `bladeSharpnessFor(s)` = 0.15, 0.25, 0.35, 0.6, 0.8, 0.9, 0.95 at levels 0 to 0.75 and 1 at God-like (`scale.ts:260`), later replaced in the same call by the Materials channel of the skill mixer (so the hairs follow Materials automatically if the build passes `ctx.bladeSharpness`, as `cut/index.ts:150` does). The cut tools use

```
fibreK(tool, paper) = clamp(0.5 + 2.0 * (1 - sharpness) * fuzzOf(paper), 0.5, 3.0)         scissors, pinking, knife (x0.6 on the dull part), deckle (x0.5), clean (x0.2)
fibreK = 1.0 for torn (physics: the fibres are the paper's, `torn.ts:13`); 0.85 at God-like; a careless tear (Daycare) 1.15
```

`fuzzOf` is `DULL_FUZZ` (`scale.ts:235`: newspaper 2, tissue 2, magazine 1.5, wrapping 1.5, construction 1.2, printer 1, ... cardstock 0.5, photo 0.3). `fibreK` multiplies the class S and L probabilities and the length (`len * (0.8 + 0.2 * fibreK)`), and sets the tuft zone rate (`zoneRate * fibreK`, capped at 0.6). Numbers on printer paper:

| Level | sharpness | scissors `fibreK` | scissors hairs per mm on printer (S+L; the S class is capped at probability 1) | Look |
|---|---|---|---|---|
| Daycare (0) | 0.15 | 2.2 | about 15 (14 S + 0.8 L), tuft zones in 26 % of the edge, hairs to 0.5 mm | ragged and fuzzy: a folded, chewed rim, visible tufts at 1x |
| Kindergarten (0.25) | 0.35 | 1.8 | about 13 | clearly fuzzy |
| Weekend crafter (0.5) | 0.8 | 0.9 | about 6.7 | a normal hand-cut fuzz |
| Master (0.75) | 0.95 | 0.6 | about 4.5, no tufts | a fine, even fuzz |
| God-like (1) | 1 | 0.5 | about 3.8 | the paper's own physical floor, a little under Master: a fine grainy rim and a few short hairs; never a vector line |

God-like keeps `a_r` at its floor (not scaled by skill) and keeps at least the class S fuzz, so the edge is still a paper edge (ledger CUT-018: every edge keeps its material character, and the God-like contact sheet must tell tools apart by edge: torn keeps its feathers, scissors and knife stay a fine rim, burned its flakes). The maker's skill never changes the setting; the setting scales everything (section 7). The ratio Daycare : Master of scissors hairs on printer is about 3.3 (gate G7 asks 2 to 4.5); the Daycare short class is capped at probability 1, so the ladder cannot run away on soft papers (newspaper at Daycare would ask for `fibreK` 3.9, clamped to 3).

## 7. The control

One plain setting, the twin of "Edge shadow".

| Item | Decision |
|---|---|
| Label | "Edge fibres" |
| Hint | "Loose paper fibres along cut and torn edges (0 = clean edges, 1 = like real paper)" |
| Place | Render tab, Paper section, second row (Edge shadow first, Paper texture and Handling marks after): the sections's highest-impact settings first |
| Interface level | `all` (the default is right untouched; a changed `all` control is promoted by `effectiveTier` as the Edge shadow one is) |
| Range | 0 to 2, step 0.05, per-style default; 1 = like REAL paper |
| Ends | `['None', 'Fuzzy']`; right = more of what the title says |
| Display | word plus value: `none` below 0.05, `faint` below 0.6, `natural` up to 1.25, `fuzzy` above, e.g. `natural 1.0x` |
| Knob effect key | `edgeFibres: { kind: 'ragged' }` in `THUMB_FX` (`ui/kit/thumbFx.ts`, the key of Roughness, an existing kind, so no CSS change; a dedicated `fuzz` mode is open, question 8); no blur kind |
| What it scales | density (x setting, the set is nested), length (x `0.5 + 0.5 * setting`, capped at 2.7 mm reach), `a_r` and the inside band (x setting); width, angle and colour never |
| Off | 0: `u_efK = 0`, the shader skips the whole term (cuts: identical to today; torn: the old haze goes too) |
| Storage | `Finish.edgeFibres?: number` next to `edgeOcclusion`: a finish with no field reads the style value, a bare finish (harness, tests) reads `?? 1`; style values from `STYLE_FINISH_EXTRA`; "Style's scene" and the Paper reset return to it; undo coalesces as `scene:paper:fibres` |
| Scene key | `finishSceneKey` gets `|${edgeFibres ?? 1}` (without it the viewport frame and the export tile key stay stale) |
| Capture trim | only when `capture.mode === 'render'`: `early3d` 0, `clay` 0.3, others 1 (hairs are real-paper detail; the edge-shadow note about the persistent `render` block applies) |
| Skill | does not scale the setting |

Style presets (the value a style puts in `finish.edgeFibres`):

| Style | Value | Why |
|---|---|---|
| Cut & Glue (the default, flat basic cut and glue) | 1.0 | real paper; "defaults look good untouched" |
| 2.5D diorama | 0.8 | boards and foam read cleaner |
| Cartoon | 0.3 | flat graphic look |
| Kindergarten | 1.4 | loose, kid cut |
| Scrapbook, Rustic | 1.1, 1.2 | |
| Zine, Victorian | 1.0, 0.9 | |
| Matisse, Silhouette, Tissue | 0.8, 0.6, 0.8 | thin, flat, scanned looks |

## 8. Printed, photo, card and tape edges

- Printed and photo pieces: hair colour is the core colour, never the picture; coated and RC papers have small `rho` (0.25 to 0.6), so a glossy photo cut with scissors is nearly clean (REAL), a torn photo shows a white core band with a faint fibre fringe. Cut photo edges still get the rim micro-roughness (it is a displacement of the line, not paper).
- Card: with the table on, the card edge (default `clean`: guillotine) gets class S fuzz at 0.25 density, the rim `a_r` 0.004 and the +3 % band, so the smoothest edge in the app is no longer a perfect line; a torn or deckle card edge gets the full model and its quad is extended. With the table off there is no edge (as today).
- Tape: kinds 1 (masking) and 2 (washi) get hairs on their LONG edges: the same loop in the tape frame (`foot = (p.x, sign * hw)`, tangent (1, 0), the tape seed as the hash seed): masking class S only, 2 to 4 per mm, 0.05 to 0.3 mm; washi S plus L (kozo, median 0.2 mm, cap 1.0 mm). Clear film (0) and electrical vinyl (4) none; duct (3) slit edges a light scalloped yarn fuzz (0.2 to 0.6 mm, 1 to 2 per mm). Torn ends keep the profile fibres of `tapeProfile` (their numbers are GLU-006 and GLU-119 and stay), scaled by the setting. `u_efK` is one more uniform of the tape program; kinds 0 and 4 skip it at compile time (`#if TK`).
- Glue and hot glue: no paper fibres (films and beads); a glue-wet edge flattens its hairs (a coupling to GLU-045: `fibreK x (1 - 0.7 wet)`), phase 2.

## 9. Companion: the tape edge shadow (U069)

Reverses `EDGE_OCCLUSION.md` section 3.6's "Tape and glue layers: no shadow pass and no ring" and its question 5 for tape (glue layers stay without a ring: the ring is for a step in paper-like stock; a squeeze-out bead has its own AO, `hotGlueShader.ts:143`). The owner's answer: tape strips get the same soft one-sided Edge shadow on what they lie on, strength by tape thickness, under the same "Edge shadow" setting (no second slider).

### 9.1 Where: the tape fragment shader

`tapeFS` already draws a margin around the strip for its cast shadow (`glue/shaders.ts:838-880`: `if (tot < 0.002 && shadow < 0.002) discard; vec3 Cs = C * (1.0 - shadow);` with `C` the backdrop colour under the pixel) and already has the disc coverage function `covAt(p, radius)` of the strip, the key direction `ldir`, the elevation `tanE` and the softness `u_soft`. The ring is one more term in the same fragment, computed with the SAME constants as the paper ring (`render/edgeOcclusion.ts`: `R(h)`, `O0(h)`, shift, `AO_CAP`, GLSL text), outside the strip only (`ring *= 1 - cov`):

```
h     = tapeThickness(kind) + lift + gap above the surface (the tent field already gives gap)     mm
R     = edgeOcclusionR(h);  shift = ... * R toward the light, the same law as shadow.ts
ao    = min(O0(h) * pow(n, 1.3) * u_edgeK, AO_CAP)              n from covAt(p + dir * shift, R)
Cs    = C * (1 - shadow) - u_amb * ao * C * (1 - cov)           u_amb = the ambient share 1 - sTint (a uniform from computeLight, as the shadow pass gets it)
```

The quad margin of the strip grows by `EDGE_AO_REACH_MM` (3.3 mm; today room is made only for tented shadows, `gluePass.ts:498-510`). Tape on tape: the receiver is the lower tape (the height buffer already holds it), `h` is the upper strip's thickness. Tape over a piece edge: the tent drapes, the gap enters `h`. A tape end lifted by `liftAt` raises `h` as it raises the cast shadow. Nothing is drawn where the tape is (the tape's own colour wins), so no ring inside a clear tape's footprint. Tape programs are compiled per kind (`#define TK`, five variants): the ring is in all five (clear tape needs it most: it is where the eye finds a clear strip).

> **As built (lane T1, 19 Dec).** The ring is in `glue/shaders.ts` (`tapeDiscCov`, `ringAo`, branch-free clip). The table (`tapeThicknessMm`) is used for the RING and the view reach only: the cast-shadow constants `hc = 0.05` and `+ 0.05` were kept so the cast shadow, and with it the identity baseline, stays unchanged; and tape still does NOT write the height buffer, so a piece lying over tape sees no tape step (needs a tape height pass: open). Compile cost is +28 to +101 ms per variant, not +15.

### 9.2 Thickness by tape type (new table, `glue/tapeLook.ts`)

Today every kind uses a constant 0.05 mm (`hc = 0.05 + gapAll`, `P ... + 0.05`). The table replaces both constants and the height the tape writes for pieces that lie on it:

| Kind | Thickness (mm) | Source | R (mm) | O0 | Foot of the ring, shadow side, K 0.7, ambient 0.42 |
|---|---|---|---|---|---|
| clear | 0.06 | [N] 07 notes line 20 (magic tape 0.056-0.0625) | 0.91 | 0.127 | about 0.97 (faint, as REAL) |
| washi | 0.09 | [N] 07 notes line 54 | 0.95 | 0.216 | about 0.95 |
| masking | 0.13 | [N] 07 notes line 39 (0.11-0.15) | 1.00 | 0.326 | about 0.93 |
| electrical | 0.15 | [E] PVC tape, no reference photo of its thickness | 1.03 | 0.374 | about 0.92 |
| duct | 0.20 | [E] cloth duct tape 0.15 to 0.3, scrim visible | 1.08 | 0.478 | about 0.90 |

For reference the paper steps are printer 0.138 mm (O0 0.345), cardstock 0.338 mm (0.675): masking tape reads like a sheet of printer paper, clear tape like a third of one. Values are computed from the laws of `EDGE_OCCLUSION.md` 3.2 (`R = clamp(0.5 + 1.1 sqrt(h + 0.08), 0.5, 2)`, `O0 = (1 - e^(-h/0.3)) (1 - e^(-h/0.05))`); the foot uses `n^1.3` about 0.75 at the edge. Tape thickness is an effective step (film plus adhesive, pressed). The shadow shader's `shOp` (0.2 clear, 0.4 washi, 0.6 others) stays; the cast shadow's `ss(0, 0.12, hc)` fade follows the new `hc`.

### 9.3 Identity and gates for the tape ring

- Cards without tape are unchanged by U069 (the tape program is not run). The tape probe of the identity baseline changes (ring, and `hc` from 0.05 to the table); it is re-recorded in the same step as the fibre change (section 11).
- Gates (the paper ring's, on a strip scene with one tape of each kind on a card): ring foot monotone in thickness (clear < washi < masking < electrical < duct); no ring under or inside the strip; one-sided under a hard key, near symmetric under soft light; far field (beyond 3.3 mm) bit-identical to the same render with the setting 0; setting 0 removes it; viewport equals export (G5-style parity, max 1 LSB at S 2, 4, 8); a piece laid over tape sees a taller receiver and a weaker ring than on the card (`hr` includes the tape thickness, so it is the same rule as piece-on-piece); no NaN with an overhead light (`tl = 0`).
- Compile: five tape variants, budget +15 ms each against their recorded reference (`compilebench`, to be recorded before the lane starts; the shipped reference does not list tape programs).

## 10. Interplay with other edge terms

| Term | Rule |
|---|---|
| Edge shadow (RND-151 to 153) | the ring is computed from the coverage mask in `shadow.ts`; hairs are not in it, so fibres cast no ring and add no height. Hairs are drawn in the piece pass after the shadow pass: over the ring's darker side they read bright, as in the REAL photographs |
| Cast shadow | unchanged (hairs are too thin to cast one) |
| Edge glow (`piece.ts:577-583`) | uses `geomA`, which hairs do not enter: no glow on hairs |
| Torn core band, burned char, scissors core band | unchanged; the old `tornFibres` haze and `fibA` are removed, hairs replace them at `fibA` |
| Detail pass (W3) | gives up its hairs (section 4.2); keeps tooth, fibres, pores |
| Glue map, glue outset | a glue smear outside the edge sits below the piece; hairs draw above it (glue pass order unchanged) |
| Translucent sheets (tissue, newsprint, vellum, `u_transmit`) | hairs are drawn at `u_Tw`-reduced opacity (x `0.6 + 0.4 (1 - u_Tw)`): fibres of a see-through sheet are see-through |
| Lifted edges (`u_liftMm`) | a lifted edge's hairs follow the piece (they are in its plane); no extra lift term |
| Skill, "Messy/neat" | none beyond section 6 |

## 11. Gates, identity, cost

### 11.1 Pure tests (`render/__tests__/edgeFibres.test.ts`, no GL)

- F1 Tables: every paper and tool has a row; `Lcap_eff <= 2.7`; `C >= Lcap (sin maxAng + 0.25) / 0.95`; foil and glitter have `rho` 0.
- F2 Monotone: density, length and reach are non-decreasing in the setting; the hair set at setting s is a subset of the set at s' > s (threshold on `h.w`).
- F3 Skill: `fibreK` is non-increasing in sharpness; Daycare : Master hairs per mm of scissors on printer in [2, 4.5]; God-like between 0.7 and 1.0 times Master; torn `fibreK` within [0.85, 1.15].
- F4 The TS reference of the hair field equals the GLSL text interpreted as JS (as `edgeOcclusionGlsl`) within 1e-5 on 10 000 random points.
- F5 Statistics of the reference: hairs per mm, median and p95 length, angle SD, tuft share, for each tool on printer, kraft and newsprint, inside the bands of F6.

### 11.2 Render gates (headless, `tests/fibres/`, reusing the `tests/zoom` and `tests/edgeao` kits; strip scene with every tool x paper)

- G1 Profile bands, RENDERED against REAL (section 1.3), measured on an S 8 export crop (0.0106 mm per pixel) of a straight torn or cut edge, hairs counted as connected components outside the 0.5 coverage line: torn, printer: total 6 to 12 per mm, long (>= 0.3 mm) 0.3 to 1.0 per mm, median length of the long ones 0.25 to 0.55 mm, p95 <= 1.0 mm, fuzz depth (25 to 75 %) p50 within 0.05 to 0.15 mm; torn newsprint: long 1.0 to 3.0 per mm, p95 <= 1.3 mm; torn watercolour: long 0.5 to 2 per mm, p95 1.5 to 2.5 mm; scissors Master, printer: 2.5 to 6 per mm, median 0.05 to 0.15 mm, p95 <= 0.5 mm; scissors on cardstock and glossy photo: <= 2.5 per mm, p95 <= 0.15 mm; knife on printer: 1.5 to 4 per mm, p95 <= 0.25 mm; laser, folded: 0; burned: 0 paper hairs, ash flakes 0.5 to 2 per mm.
- G2 Brightness: no hair pixel brighter than the lit core colour of the sheet (+2 %); a hair on a dark ground reads between 25 and 90 % of the paper luminance; on a light ground the mean contrast of the hair field is 2 to 10 % (REAL, section 1.3).
- G3 Determinism: the same project rendered twice, in two fresh browsers, is byte-identical; reseeding the piece changes the hairs and keeps the statistics inside G1.
- G4 Zoom and dpi independence (the G15 pattern of ZOOM_TEXTURES): hair-mask cross-correlation >= 0.95 between S 2, 4, 8, 16 renders and between a 300 dpi and a 600 dpi export of the same piece, after removing the footprint blur (every render blurred to the coarsest footprint, as that gate does; a 1 px line and its 4 px, fainter twin do not correlate raw); the mean coverage profile outside the edge (the integral over distance, area preserving) differs by at most 10 % between S 1 and S 8; the count of LONG hairs (>= 0.3 mm) per mm differs by at most 15 % between S 2 and S 8 (the short fuzz is sub-pixel below S 2 and is covered by the profile).
- G5 Tile and view independence: an export tile whose border cuts through a tuft equals the same region of a single-tile export (the RND-135 tolerance: mean <= 0.01, max 2 LSB, 0 px over 2 LSB); viewport frame at S 2, 4, 8 equals the export region (the zoom `equiv.mjs` kit); the frame origin shifted by 1000 px gives the same hairs.
- G6 Rotation and mirror: a piece rotated by 37 degrees and mirrored has the same hairs rotated and mirrored (counts and lengths equal; the positions map within 1 px at S 8); an existing rule of CUT-098.
- G7 Skill ladder: counts per mm Daycare > Kindergarten > Weekend > Master >= God-like on scissors printer, ratio Daycare / Master 2 to 4.5, God-like 0.7 to 1.0 times Master; God-like keeps >= 1.5 per mm and a non-zero rim roughness (SD of edge alpha along the line at S 8 >= 0.03: never a vector line); torn at God-like still has feathers.
- G8 Setting: 0 removes every hair and every rim term; the hair set is nested (set at 0.5 a subset of the set at 1); the setting 2 has at most 2.1x the hairs and reach <= 2.7 mm; moving it changes `finishSceneKey` (the viewport and export tile keys refresh).
- G9 Reach and no-ring: no hair pixel farther than `reach` from the edge; the Edge shadow ring profile of an edge is the same with fibres on and off within 0.002 (hairs are not in the ring's mask); no height written.
- G10 Straight edge: the mean cut line is straight within 1 device px at S 1 to 16 (RND-148 as amended) and the edge ramp stays <= 2 device px; star tip rounding unchanged.
- G11 God-like contact sheet: scissors, knife, torn, burned, pinking, deckle, laser remain tellable by edge (CUT-018), RENDERED beside REAL, looked at by the builder and the owner.
- G12 UI: the row is second in the Paper section, declares `level="all"`, undo coalesces, reset returns the style value, the knob key exists in `THUMB_FX`, the layout test counts it (as G14 of the Edge shadow lane).
- G13 Tape: long-edge fuzz on masking and washi, none on clear and electrical; torn ends unchanged at setting 1 (their gates GLU-006 and GLU-119 stay green), scaled at other values; the tape ring gates of section 9.3.
- G14 Mutations (each must fail a named gate): remove the footprint rule (`wE`), G4; hash on pixel position, G4 and G5; drop the nested class loop's S class, G1; remove the setting's subset threshold, G8; let hairs write `geomA`, G9; skip the quad extension, G9 (hairs clipped at the old 0.6 mm margin) and G1; make a cell size depend on `pixMm` (the `tornFibres` fault), G4; freeze the stroke width at one canvas pixel, G1 (hairs stop resolving at S 8); drop the orientation divisor of section 3.2, G1 (45 degree edge above the band); swap the skill factor sign, G7.
- G15 Resize and stretch (section 4.3b): a piece scaled by 0.87, 1.0 and 1.15 (inside the free band, no re-cut) has the same hairs per mm (within 10 %) and the same length statistics, the longest hair stays within the reach, and no hair is clipped at the quad edge; a layer with `Transform.aspect` 2 shows no clipped hair.

### 11.3 Cost

- Per fragment: only where `d <= reach`; the 2 classes x 3 cells loop, 6 hashes, 12 capsule tests, about 130 ALU operations and no texture tap. Away from edges the early branch costs a compare.
- Fragments: the enlarged quad adds about `perimeter x (reach - 0.6 mm)`: a 100 mm piece (perimeter 400 mm, reach 1.2 mm) adds 240 mm^2, 2.4 % of its 10 000 mm^2; with the early discard after the first field tap those fragments cost one tap.
- 300 dpi export (11.8 px/mm): 240 mm^2 = 33 000 fragments per such piece; 600 dpi (23.6 px/mm): 134 000 fragments; against a 5 x 7 in card of 12.6 million px at 600 dpi that is about 1 % per big piece. No extra pass, no extra memory, no re-cut.
- Compile: `PIECE_FS` replaces `tornFibres` (2 `vnoise4` and 1 `vnoise`, about 3 noise lattices of code) by the loop. Estimate net +40 to +90 ms on render-piece against the ledger (reference 2578 ms measured, ceiling 1.20 x = 2946 ms, NFR-147; headroom 368 ms); budget for this lane +120 ms and a rule: if the measured delta is above it, fall back to 2 cells (C widened) or class S analytic coverage (no loop). `render-detail` gets cheaper (its `detailHairs` goes). Review caution: `render-piece` compiles at about 17 us per translated HLSL character (2455 ms for 144 376 chars, `compile-reference.json`), so +120 ms is about +7 000 HLSL characters; ANGLE unrolls constant loops, and 12 inlined capsule tests with 6 hashes plus the tuft, rim and band terms are likely 4 000 to 8 000 characters. The estimate of +40 to +90 ms is therefore at the optimistic end; the fall-back rule (2 cells, or the analytic class S) is a real possibility, and the lane must measure the HLSL length first (`WEBGL_debug_shaders`, deterministic) before the timing. The headroom is also shared with the other `render-piece` edits of the zoom job (NFR-147 says it does not grow there). Measure with `node tests/zoom/compilebench.mjs --program render-piece,render-detail,render-tape-0..4 --runs 5` before and after, and write the numbers into NFR-147.

### 11.4 Identity: which baselines change

`app/tests/zoom/golden/identity-baseline.json` has probes demo, edges, print, tape and (after lane E1) bare-card, each at render scales 0.25 to 1.0 and the exports.

| Probe | Changes? | Why |
|---|---|---|
| demo | yes | pieces cut with scissors get rim grain, hairs, inside band; ring from the tape ring if tape is in it |
| edges | yes | every tool: all of them change except laser, folded and the sealed tools |
| print | yes | printed pieces' cut edges |
| tape | yes | the tape ring (U069) and the long-edge fuzz and the new thickness |
| bare-card | yes | the card's own edge with the table on (guillotine fuzz, rim): "all the edges" includes the card |
| other zoom gates (equiv, parity, ladder) | no | they compare the renderer with itself; they are re-run, not re-recorded |

Procedure (the Edge shadow one): (1) land with the setting present; (2) with `edgeFibres = 0` the bare-card probe and the non-torn probes must equal the CURRENT baseline byte for byte (torn changes: its old haze is removed) - this proves 0 = off before the look is judged; (3) look at a before / after contact sheet (RENDERED) beside REAL crops; (4) `identity.mjs --record` in two fresh browsers with equal hashes, only after the owner's decision (`tests/zoom/README.md`); (5) commit the baseline with the note "default look intentionally changed (edge fibres U070, tape edge shadow U069)"; (6) a different machine's GPU string is a re-record, not a regression. The determinism lane (the lane before this) must have landed first: two `--record` runs must not overlap, and its flake note (two states of 151 isolated 1-LSB pixels in the bare probe) must be understood before a new baseline is cut.

## 12. Build lanes, file ownership, order

The determinism lane comes first (it owns the identity baseline now); the zoom job (view frame W2) owns `Renderer.ts`, `finish.ts`, `Engine.ts` and `capture/*` until it lands. Order: F0 now (touches none of those), then the determinism lane, then U069 (tape ring), then F1, F2, then F3. The tape ring comes before F2 because both edit `glue/shaders.ts`.

| Lane | Work | Files (owner) | Size |
|---|---|---|---|
| F0 (can start now) | pure model and tests: `render/edgeFibres.ts` (tables of 5.1 to 5.3, `fibreK`, `edgeFibresStrength(finish, capture)`, the TS reference of the hair field, the GLSL text, `tapeThicknessMm`); model `Finish.edgeFibres` in `model/types.ts`, load clamp and `finishSceneKey` in `model/capture.ts`, `STYLE_FINISH_EXTRA` (a `[number, number, number]` tuple in `model/sceneData.ts`, destructured in `model/styles.ts:36`: both files get the 4th element); UI row in `ui/panels/scene/ScenePanel.tsx`, `sceneOps`, `thumbFx.ts` key; paper table field `edgeFuzz` in `model/papers.ts`; harness parameter `efib=<n>`; tests F1 to F5; `tests/fibres/` scripts (real-photo measurement script, profile, parity, mutations, contact sheet) | new files plus the small model and UI hunks (check W2 is not editing `model/capture.ts`) | about 450 lines of code, 300 of tests |
| T1 (after the determinism lane) | the tape ring (section 9): `glue/shaders.ts` ring term, `u_edgeK` and `u_amb` uniforms, quad margin in `gluePass.ts`, thickness table in `glue/tapeLook.ts`, tape ring gates, cost, identity | `glue/` (glue agent) | about 120 lines, 120 of tests |
| F1 (after W2) | `render/shaders/paper.ts` (`edgeHairs` replaces `tornFibres`; rim roughness and inside band in `cutEdge`), `render/shaders/piece.ts` (reach, early discard, composite), `Renderer.ts` `drawPiece` (uniforms `u_efK`, class vec4s, reach, quad margin, card quad extension) and `cut/index.ts` (`meta.fibreK`, passes `bladeSharpness`), `detail.ts` / `detailParams.ts` and `render/__tests__/detailParams.test.ts` (drop hairs: the names `hairParamsFor` and `u_dHair` have 6 hits in `detailParams.ts`, 12 in `detail.ts`, 8 in its test) | renderer agent (owner of `Renderer.ts`), cut agent for `cut/index.ts`; the detail hunk belongs to the zoom W3 lane: if W3 has not landed, W3 is told to omit hairs (RND-136 note) and F1 deletes nothing; if it has, F1 deletes | about 160 lines |
| F2 (after T1) | tape long-edge fuzz and the setting for torn ends in `glue/shaders.ts`, `tapeLook.ts`, `gluePass.ts`; print, photo and card rows verified | glue agent | about 70 lines |
| F3 | calibration: contact sheet RENDERED beside REAL crops, fit the constants inside the G1 bands, one owner look, freeze; identity re-record; compile bench; ledger | tester and lead | the one hard-judgement stage |
| F4 (optional, later) | arc-length key instead of the 2-D foot cell (CUT-094 `arcSeed`: a closest-point arc length channel in `rasterize.ts`), snip-join tufts | cut and build agents (cut-scale-grain W2) | open |

One builder and one tester on Sonnet; the calibration look (F3) is the only judgement stage that may need Opus. Rough size 1000 lines in total.

## 13. Open questions for the owner (non-blocking, default taken)

1. Honest or stylised at the default zoom (default: honest). At the fit zoom (0.12 mm per pixel) real scissor hairs are below a pixel and read as a faint soft rim; "a little bit of texture" there comes mostly from the rim grain and the inside band, hairs resolve at 2x and up (and tufts at 1x on low skill). The alternative is a visibility floor (every hair drawn at least 0.4 px wide at 0.15 opacity), more visible at 1x and less true.
2. Torn edges: remove the old soft haze for good (default: yes; it is a blob, the hairs replace it).
3. Setting name "Edge fibres" (default), or "Edge fuzz", or "Fuzzy edges".
4. Level `all` (default) versus `simple`.
5. A dedicated `fuzz` mode of the knob effect (default: reuse the Roughness `ragged`).
6. Tape long-edge fuzz on by default for masking and washi (default: yes); duct tape slit edges (default: a light fuzz).
7. Snip-join tufts placed by the build (phase 2) versus hashed tuft zones (default: hashed zones now).
8. Arc-length keying (phase 2, F4) for exact "no boiling on resize": the 2-D foot cell is stable under zoom, dpi, tile origin, rotation and mirroring but, like the paper texture, shifts when a re-cut moves the texture rectangle; CUT-094 asks for arc-length cells.
9. A controlled REAL series (a ruler in frame, one paper, one scissors at three sharpness values) would turn the +-2x lengths and densities into millimetres (default: calibrate to the REAL bands only).
10. Glue wet-edge coupling (hairs flattened under wet glue) now or later (default: later).
11. Duct and electrical tape thickness 0.20 and 0.15 mm are estimates; a REAL caliper reading would fix them (default: estimates).
12. Fibres on 2.5D foam and cardboard (ply fuzz): whether a board's cut edge shows hairs at all (default: cardboard rho 1.0, ply fuzz on tears only).
