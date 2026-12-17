# Rendering physical paper craft in real time (WebGL2 + TypeScript)

Technical notes for the Christmas Card Creator renderer. They cover how we turn a subject mask into
something that looks physically printed, cut, glued, layered and photographed. The focus is on what a
shader or a CPU preprocess has to reproduce: shapes, widths, colours, light behaviour, frequencies, and
how each of these changes with tool, skill and material.

Tags used throughout:

* **[S]**: backed by a source in section 12.
* **[est.]**: an engineering estimate, either eyeballed from reference photos or derived from physics.
  Tune these visually against `references/01-…` to `references/13-…`.
* **[repo]**: already implemented in `app/src/…`. Section 10 maps the recommendations onto the code.
* **[mem]**: a classic reference cited from memory. The web-search budget ran out before it could be re-checked.

---

## 0. Key decisions (TL;DR)

1. **Work in millimetres on the card ("paper space").** Every physical quantity is in mm: margins,
   fibre length, band width, penumbra, halftone cell, glue bead. Pixels are used only for anti-aliasing
   (`pixMm` = mm per output pixel, `fwidth`). A 300 dpi export and a 600 dpi export are then the same
   picture at different sharpness, and a zoomed-in viewport shows the real detail.
2. **Geometry is built on the CPU, shading happens on the GPU.** The CPU pipeline runs in a Worker: mask → SDF →
   morphological margin and tool reachability → contour → tool simulation in mm → coverage raster → signed
   EDT → per-piece *field* texture. The GPU never re-derives geometry. It reads `d` (signed distance) and
   `∇d` and shades the edge from them.
3. **Edges are shaded from the distance field, not painted.** This covers the white core band, bevel normal,
   fibre fuzz, char ramp, fold rim, slits and glue beads. All of them are functions of `d`, `∇d`, a few
   per-edge attributes and noise in mm space.
4. **Paper is modelled as a layered reflector.** It has a base reflectance R and transmittance T (Kubelka–Munk), a GGX gloss lobe
   and an environment reflection for coated or photo stock. Fibre, formation and tooth textures are baked once with mipmaps. The print model
   (halftone + dot gain, inkjet, laser/photocopy, riso) is applied to albedo *before* lighting.
5. **Compositing runs bottom to top over a height buffer.** Each piece casts a height-aware key-light shadow
   (offset `Δh·L.xy/L.z`, penumbra width `∝ Δh·tan α_light`), plus a wide ambient lobe and a tight contact line.
   Translucent papers composite as **multiply + add**, not alpha (see 5.4).
6. **Glue and tape are thin layers with their own height, gloss and transmittance.** Their masks come from stroke models
   (CPU, or GPU with JFA) and are shaded with the same lighting.
7. **Finishing (clean, scanned or photographed) is a separate full-frame pass that can read the height buffer.**
   Scanner depth of field, for example, depends on height.
8. **Dependencies.** Keep the in-house geometry code (marching squares, Felzenszwalb EDT, RDP, Chaikin are already written).
   Add `clipper2-ts` only if robust vector booleans or offsets become necessary. **Avoid AGPL/GPL packages**
   (`marchingsquares`, `potrace`).

---

## 1. Units, scales, determinism

At 300 dpi, 1 px = 25.4/300 mm = **0.0847 mm** and `pxPerMm` = **11.81**. A 5×7 in card is 1500×2100 px (3.15 MP).

| Physical feature | Size | Pixels @300 dpi | Consequence |
|---|---|---|---|
| Single cellulose fibre width | 0.015–0.045 mm | 0.2–0.5 px | Sub-pixel. Fibres show only as streaky noise or fuzz alpha. |
| Fibre length, hardwood / softwood | 0.7–1.2 / 2–4 mm | 8–14 / 24–47 px | Visible as anisotropic streaks |
| Paper thickness, newsprint → card | 0.07 → 0.4 mm [S] | 0.8 → 4.7 px | Cut wall is at most a 1–2 px rim from straight above |
| Halftone cell at 150 / 133 / 85 lpi | 0.169 / 0.191 / 0.299 mm | 2.0 / 2.26 / 3.5 px | Near Nyquist, so it aliases unless faded (5.5) |
| Scissor snip length | 8–40 mm [est.] | 100–470 px | Facets clearly visible |
| Torn white band | 0.3–4 mm [est.] | 4–47 px | Clearly visible, the main torn-edge cue |
| Glue bead (PVA squeeze-out) | 0.5–3 mm wide [est.] | 6–35 px | Visible, mostly through its specular |

Rules:

* **Seeded and deterministic.** Each piece has a seed. Noise is sampled at `pmm + seedOffsetMm`, and CPU randomness
  (snip lengths, notches) comes from a seeded PRNG keyed by `(pieceSeed, purpose)`, so re-renders and exports are identical.
* **Anti-aliasing uses one rule everywhere.** A feature of width `w` mm with a boundary at signed distance `x` mm becomes
  `cov = clamp(x / pixMm + 0.5, 0, 1)`, or `smoothstep(-0.5*pixMm, 0.5*pixMm, x)`. A feature narrower than
  ~`pixMm` contributes its **area-averaged** value: `contrast * min(w / pixMm, 1)` (Gustavson's aastep idea [S]).
* **Linear-light workflow.** Albedo textures use `SRGB8_ALPHA8` (hardware decode). Accumulation runs in
  `RGBA16F` (needs `EXT_color_buffer_float` to render to). Encode to sRGB only in the finish pass.
  WebGL2 can linearly filter 16F textures but needs `OES_texture_float_linear` to filter 32F ones.

---

## 2. Pipeline overview

```
 AI mask (logits/prob, any res)
   │ 3.1 upsample logits → threshold 0.5 → island/hole cleanup
   ▼
 subject SDF  d_sub (px→mm)            [Felzenszwalb EDT, CPU worker]
   │ 3.2 variable margin m(p) + tool reachability closing r_tool + hole policy
   ▼
 cut region SDF  → 3.3 marching squares (iso 0) → RDP → resample Δs (mm)
   ▼
 target ring(s) in mm
   │ 3.4 tool simulation (scissors / knife / torn / burned / fold / pinking / deckle / punch / laser)
   ▼
 CutResult { rings, slits, creases, flaps, per-vertex edge attributes }
   │ 3.6 coverage raster (exact-area AA) → signed EDT → nearest-edge feature transform
   ▼
 BuiltPiece textures: albedo (print), fields (d, flap, crease/slit, lift), edge-attr, glue map
   ▼  GPU, per piece (bottom→top):  glue underlay → shadow (height-aware) → paper shading (+height write) → overlay (tape/beads)
 accumulation (linear RGBA16F) + height buffer (mm)
   ▼  finish: scan / photo / clean (+ optional global photocopy for zine style)
 output (sRGB, PNG with pHYs = 300 dpi)
```

---

## 3. From AI mask to cut path

### 3.1 Mask cleanup

* Segmentation models in the SAM family output **low-resolution logits** (for example 256×256 per box or prompt). Upsample the
  **logits** bilinearly, or with a guided filter using the photo, *then* threshold at logit 0 (p = 0.5). Thresholding
  first and upsampling the binary mask afterwards produces stair-steps the cutter would then "follow" [est.].
* Remove islands with area < `A_min` (≈ 4 mm² at print scale). Fill holes with area < `H_min(tool)` (see the 3.2 table).
* Convert to a **subject SDF `d_sub`** (mm, positive *outside* the subject for this step) with the EDT of 3.6. Everything
  downstream is a threshold or contour of an SDF, so margins, closings and offsets cost one or two EDTs each.

### 3.2 Margin, reachability and holes: SDF morphology

Real cutters leave a margin of unprinted or background paper around the subject. A tool also cannot enter a notch
narrower than its own working radius, and nobody cuts out a hole they cannot reach.

```
m(p)   = clamp(m0 + Am * fbm(p / λm), m_min, m_max)       // variable margin (mm), λm ≈ 15–40 mm
C0     = { p : d_sub(p) <= m(p) }                           // dilation with a *spatially varying* radius
D      = { p : sdf(C0)(p) <= r_tool }                       // dilate by r_tool …
C      = { p : sdf_inside(D)(p) >= r_tool }                 // … then erode by r_tool  ⇒ closing(C0, r_tool)
```

* The closing fills concave notches narrower than `2·r_tool` and bridges gaps between nearby subjects, which
  matches how people actually cut ("I'm not cutting between the fingers").
* **Holes** (inner rings of `C`) are kept only if the hole's inscribed radius, i.e. its maximum interior distance,
  is ≥ `r_hole` *and* its area is ≥ `A_hole`. Otherwise the hole is filled in.
* The variable margin `m(p)` is the cheapest strong "hand-made" cue. Kids leave big, wandering margins. Pros
  leave 0.5–1 mm, or cut flush on the subject edge.

| Tool (skill 0 → 1) | margin m0 (mm) | margin wander Am (mm) | reach radius r_tool (mm) | min hole r_hole (mm) |
|---|---|---|---|---|
| Scissors (kid) | 4–8 | 2–4 | 4–6 | ∞ (never cuts holes) |
| Scissors (adult) | 1.5–3 | 0.6–1.2 | 1.5–3 | 8–12 (needs a pierce) |
| Scissors (pro, detail) | 0.3–1 | 0.1–0.3 | 0.6–1 | 4–6 |
| X-Acto knife | 0–1 | 0–0.2 | 0.2–0.5 | 1–2 |
| Hand torn | 3–10 | 2–5 | 6–15 | ∞ |
| Fold-under | — (polygon, 3.4.5) | — | ∞ for concave parts | ∞ |
| Pinking / scallop | 3–6 | 0.5–2 | 8–12 | ∞ |
| Punch / die / laser | 0–0.5 | 0 | 0.05–0.2 | 0.5 |

All values are [est.].

### 3.3 Contour extraction and clean-up

1. **Marching squares** on the SDF at iso 0 with linear interpolation (`t = (iso − a) / (b − a)` along each cell edge).
   Resolve saddles with the cell-centre average. Because the input is an SDF rather than a binary mask, the contour is
   sub-pixel accurate and has no stair-steps [repo: `geometry/contour.ts`].
2. **Orientation.** Outer rings CCW and holes CW in y-up. Canvas is y-down, so the sign flips. Normalise once
   [repo: `normalizeOrientation`].
3. **Ramer–Douglas–Peucker** with ε = 0.15–0.3 px, only to drop collinear points. Visvalingam–Whyatt is an alternative that
   produces nicer shapes at large ε if a "simplified sticker" look is wanted.
4. **Resample** to uniform arc length, Δs = 0.25 mm for scissors and knife, 0.1 mm for torn and burned (fine fractal detail).
   Keep corners whose turning angle exceeds ~35° over a ±1 mm window.
5. **Smooth the target** (not the result) with Gaussian smoothing on the resampled ring, σ = 0.5–2 mm, or
   Chaikin corner cutting (`Q = ¾Pi + ¼Pi+1`, `R = ¼Pi + ¾Pi+1`, 2–3 iterations; it converges to the quadratic B-spline
   and rounds corners, so mask the detected corners). Smoothing is what lets a pro follow a "clean" line.
6. **Curvature.** Estimate `κi = turningAngle_i / Δs`. The radius of curvature `ρ = 1/|κ|` drives snip length (scissors) and
   facet length (knife on curves).

### 3.4 Tool models (CPU, mm, on the target ring)

Every tool returns `rings`, `slits`, `creases` and `flaps` [repo: `CutResult`]. Each tool should also return **per-vertex edge
attributes**: `edgeType`, `bandSide` (torn: does the white band show on the front?), `bandWidthMm`, `charWidthMm`,
`fuzzMm` and `dullness`. They are rasterised into an edge-attribute texture via the nearest-edge feature transform (3.6), so the shader
can vary the edge look *along* the outline.

#### 3.4.1 Scissors

Physics: a pair of scissors cuts in discrete **snips**. Each closing of the blades advances the cut by a fraction of the blade
length (craft scissors have ~5–7 cm blades, kids' safety scissors 3–4 cm, and a snip uses about 30–70% of that) [est.]. Within a
snip the cut is nearly straight. On curves people take shorter snips and rotate the paper. Visible artefacts:

* **Faceting**: polygonal approximation of curves, with facet length = snip length.
* **Restart artefacts**: at each snip junction there is a small kink (angle error), a lateral step (0.05–0.4 mm), and sometimes a
  **notch**. The blade tips close past the end of the cut and nick 0.2–1 mm into the paper (a "bite"), usually into
  the waste but sometimes into the piece. Occasionally a **hangnail** is left: a thin sliver still attached where the new snip started
  slightly outside the old one.
* **Concave corners**: either an **overcut slit** (the blade runs 1–5 mm past the corner into the piece) or a corner approached
  from both sides that leaves a little triangular nib or a rounded notch.
* **Convex corners**: rounded with radius 0.3–3 mm (the paper is rotated through the corner) or chamfered (two cuts).
* **Closure mismatch**: where the cut returns to its start, the two ends rarely meet perfectly. This leaves a small step or nib, a
  classic tell.
* **Kids: chewing.** Blunt or loose scissors fold the paper between the blades instead of shearing it, leaving short torn
  segments with fibre fuzz and small creases near the edge.
* **Edge micro-look**: clean, very slightly compressed or rolled. Forensic SEM work on *textile* fibre ends could not tell scissor cuts from knife cuts
  (both "compressed, clean"), while tears were distinguishable [S]. So scissors vs knife differ mainly in *path* geometry, not edge texture. On printed coated stock a 0.05–0.15 mm white core line shows at the edge.

Model: a damped lateral drift (Ornstein–Uhlenbeck) plus discrete snips.

```ts
// target: resampled ring (mm), s ∈ [0,1] skill
const Lmax   = lerp(12, 35, s);          // mm, longest snip on straights
const cCurve = lerp(0.25, 0.6, s);       // snip ≤ cCurve * radius of curvature
const sigTh  = deg(lerp(9, 0.8, s));     // heading error per snip
const tau    = lerp(8, 30, s);           // mm, drift correlation length (OU)
const sigE   = lerp(1.6, 0.12, s);       // mm, stationary lateral drift std
const pNotch = lerp(0.35, 0.03, s), pStep = lerp(0.6, 0.15, s), pHang = lerp(0.12, 0.01, s);
const pOver  = lerp(0.7, 0.1, s);        // overcut probability at concave corners > 35°
const pChew  = lerp(0.15, 0, s);

let e = 0;                               // lateral drift (mm), OU state
for (pos = 0; pos < perimeter; ) {
  const L = clamp(Math.min(Lmax, cCurve * radiusOfCurvature(pos)), 2, Lmax) * rnd.uniform(0.7, 1.15);
  e += (-e / tau) * L + sigE * Math.sqrt(2 * L / tau) * rnd.gauss();        // OU update over the snip
  const aim  = pointAt(pos + L) + normalAt(pos + L) * e;
  const dir  = rotate(normalize(aim - cur), rnd.gauss() * sigTh);
  const bend = rnd.gauss() * deg(1.5) / L;                                  // blades flex: slight arc
  emitArc(cur, dir, L, bend, 0.25);                                         // points every 0.25 mm
  if (rnd() < pStep)  jog(rnd.uniform(0.05, 0.4) * (1.2 - s));
  if (rnd() < pNotch) notch(depth = rnd.uniform(0.2, 1.0) * (1.2 - s), intoPiece = rnd() < 0.3);
  if (rnd() < pHang)  hangnail(len = rnd.uniform(0.5, 2), width = rnd.uniform(0.1, 0.3));
  if (rnd() < pChew)  markChewed(segment, fuzzMm = 0.3, creaseNear = true);
  if (isConcaveCorner(pos) && rnd() < pOver) slits.push(overcut(len = rnd.uniform(1, 5) * (1.2 - s)));
  pos += L;
}
closeWithMismatch(maxGap = lerp(1.2, 0.1, s));
```

Self-intersections from notches and drift are removed afterwards [repo: `removeSelfIntersections`].

#### 3.4.2 X-Acto / craft knife

* **Straight edges** are cut against a ruler and are essentially perfect lines. Detect straight runs with a large-ε RDP and snap them.
* **Freehand curves** are long smooth drags with micro-wobble: heading noise σ = 0.3–1.5°, lateral drift σ = 0.05–0.3 mm, and
  faint faceting every 1–3 mm where the wrist re-positions [est.].
* **Overcuts** appear at **concave** corners of the piece. To free a corner you run the blade past the vertex along *both* incoming
  edges, so slits of 0.3–3 mm continue each edge line into the piece. At convex corners the overrun goes into the waste and
  is invisible.
* **Entry hook**: the start of a stroke can show a 0.1–0.3 mm hook where the blade was set down at an angle.
* **Dull blade**: fibre fuzz and tiny torn "pills" along the edge, plus small ripped corners where the cut failed to meet.
* **Thick board** (≥0.4 mm) needs several passes. If a pass wanders, the edge shows a **double line or step** of 0.05–0.2 mm.
  A slanted blade (10–20°) gives a bevel `t·tanβ` of about 0.05–0.15 mm, which renders as a 1 px light rim.

#### 3.4.3 Hand-torn

* **Statistics.** Tear lines in paper are **self-affine** with a roughness (Hurst) exponent of about 0.6–0.7 [mem: Kertész et al. 1993,
  "Self-affine rupture lines in paper sheets"]. Model the edge displacement along the normal as 1D fBm with `H ≈ 0.65`:
  per-octave amplitude gain `2^-H ≈ 0.64`. Use octaves from λ0 = 20–40 mm down to 0.1 mm.
* **Amplitude.** Freehand tears wander 1–5 mm at the coarse scale. Tears along a ruler or a creased fold (fold-and-tear) have
  low-frequency amplitude ≈ 0 but keep the fine (< 1 mm) roughness.
* **Grain.** Tearing *across* the machine direction is rougher (×1.6–2 amplitude, more high frequency). Tearing *with* the grain is
  straighter [S: torn-paper craft guides]. Real-time tearing models also use fibre orientation at the crack tip to add the fine
  detail [S: Lejemble et al. 2015].
* **The white band.** Paper tears through its thickness at an angle. When the colour/print side faces you and you tear
  **toward** yourself, the front of one piece shows a **rough white bevel** (the exposed core). Tearing away
  hides it on the back [S]. Encode this per vertex as `bandSide ∈ {front, back}`. Because people rotate the paper while tearing around a
  shape, the side flips occasionally: model it as a 2-state Markov chain with a mean run length of 30–100 mm [est.].
* **Band width** scales with thickness and fibre length: `w_b ≈ k_b·t`, k_b ≈ 6–15. That gives 0.5–1.5 mm on copy paper, 1–2 mm on newsprint,
  1.5–4 mm on cardstock (which also **delaminates** into a stepped band) [est.]. Modulate along the edge with fBm (0.3–1.7×).
  The inner boundary between ink and band is itself ragged at 0.05–0.3 mm and leaves **ink islands**, i.e. remnants of the coating.
* **Fibre fuzz** beyond the edge is 0.2–1 mm on uncoated paper and very little on glossy coated paper. Mulberry and handmade papers are the
  exception, with long fibres of 3–15 mm pulled out of the edge.
* **Special cases.** Photo (RC) paper tears badly: the plastic layer stretches, whitens and curls. Magazine paper gives a cleaner
  band, but the coating can flake.

```ts
const H = 0.65, oct = 8, lam0 = lerp(30, 20, s);
const amp0 = (rulerTear ? 0 : lerp(4, 1.2, s)) * grainFactor(tangent);   // mm
disp(sArc) = Σ_k amp0 * 2^(-H*k) * noise1D(sArc / (lam0 * 2^-k) + seed_k);
edge(sArc) = target(sArc) + normal(sArc) * (disp(sArc) - margin);
attrs: bandSide (Markov), bandW = kb*t*(0.3 + 1.4*fbm(sArc/12)), fuzz = paper.fuzzMm
```

#### 3.4.4 Burned edges

Start from a cut or torn edge, then let the "fire" eat inward:

* The burn front is a lobed, fingering contour: fBm with H ≈ 0.5, amplitude 1.5–5 mm, λ0 15–30 mm, plus occasional
  **burn-through holes** 1–6 mm inside the front where the noise crosses a second threshold [est.].
* Zones from outside in, along `x` = distance inside the burn front (mm). Burned paper shows a black char → yellow/brown → white gradient,
  with heterogeneous shrinkage [S: Nature Sci. Rep. 2018]. Fabric burns show scorch, char, brown ash and white ash zones [S]. The bands below are [est.]:

| Zone | x range (mm) | look |
|---|---|---|
| ash fringe | −0.3…0 | grey→whitish crumbly flakes, partial alpha, broken outline |
| char | 0…0.4–2 | near-black (#120d0a), satin sheen, crack network, curls up 0.1–0.5 mm |
| dark scorch | …+1–2 | very dark brown (#3d2414 → #5a3418) |
| brown scorch | …+1–3 | brown → amber (#8a5a2b → #c08a4a) |
| toast | …+2–6 | tan (#d9b98a) fading into the paper, low-frequency noise |
| tide line | at the outer end of the toast zone | thin, slightly darker brown line (pyrolysis front) |
| soot haze | 2–10 mm, front only | faint grey-brown low-frequency stain where smoke rose |

* Glossy coated and photo papers **blister and bubble**: glossy black/brown with domes, more curl.
* Laser cutting is a burn too: a crisp edge with a 0.05–0.2 mm sepia char line and a faint smoke halo on the top surface [est.].

#### 3.4.5 Fold edges: "fold-under" and "fold-and-tear"

* **Fold-under** (margin folded behind the piece). Fold lines are **straight**, so the outline is a polygon of tangent lines
  around the subject: use a large-ε RDP of the margin contour, then push each edge outward to the support line. Concave curves cannot
  be folded. Real crafters cut **relief notches** (V-snips) into concave parts or accept bunching, so emit slits and small
  crumple creases there. Corners where two folds overlap are double-thick or triple-thick (raised 2–3·t, slightly lifted).
* Shading: the fold is a **rounded bead** of radius ~0.3–1 mm (pressed paper springs back). It produces a bright rim on the light side, a dark rim
  away from the light, double thickness under the piece (a slightly stronger contact shadow), and the fold edge lifts 0.1–0.5 mm from springback [est.].
  Small flaps of the back side may peek out at corners [repo: flaps].
* **Fold-and-tear** (crease hard, then tear along the crease) gives a straight edge with short fibre fuzz and a narrow, even band (0.2–0.6 mm).
  It is the classic "clean torn" look.

#### 3.4.6 Decorative scissors, deckle, punches

* **Pinking shears**: zig-zag with a period of ≈4–7 mm and roughly right-angle teeth [est.]. Each re-grip must re-align the teeth.
  Misalignment causes **phase jumps** (a half tooth or a double tooth) every blade length (~8–10 cm). Probability ∝ (1−skill).
* **Scallop and deckle-pattern craft scissors**: a periodic pattern (scallop period 6–10 mm) repeating every blade length, with the same
  phase-jump artefact.
* **True deckle** (handmade or mould-made paper): a feathered, untrimmed edge that is **thinner**, so it looks lighter against the light [S].
  Use a soft alpha falloff over 2–6 mm, wavy at 5–20 mm, with fibrous noise, increasing translucency toward the edge, and no core band.
  Machine "fake deckle" is torn or cut wavy [S].
* **Punches and dies**: perfect geometric shapes, a slight burr (0.03 mm), and sometimes a faint emboss ring.

### 3.5 Skill mapping

| Parameter (skill 0 = kid → 1 = pro) | 0.0 | 0.5 | 1.0 |
|---|---|---|---|
| margin m0 (scissors) | 6 mm | 2 mm | 0.5 mm |
| margin wander Am | 3 mm | 1 mm | 0.15 mm |
| lateral drift σ | 1.6 mm | 0.5 mm | 0.12 mm |
| snip length (straights) | 12 mm | 22 mm | 35 mm |
| heading error / snip | 9° | 3° | 0.8° |
| notch probability / snip | 0.35 | 0.12 | 0.03 |
| overcut probability (concave) | 0.7 | 0.35 | 0.1 |
| holes cut | never | large only | yes |
| corner rounding radius | 3 mm | 1 mm | 0.3 mm |
| chewing | 15% of edge | 3% | 0 |
| glue: missed corners (lift) | frequent | some | rare |
| placement error (rotation / offset) | ±6° / ±3 mm | ±2° / ±1 mm | ±0.3° / ±0.2 mm |

All values [est.]. Interpolate with a slight ease (`s' = s^0.8`) so mid skill still reads as hand-made.

### 3.6 Rasterise → distance fields

* **Coverage**: exact-area polygon rasterisation (analytic AA) at build resolution [repo: `rasterizeCoverage`], or 4×4 supersampling.
* **Signed EDT from AA coverage** (the tiny-sdf trick [mem]): seed both grids from fractional coverage `a`.
  ```
  outer[i] = a==1 ? 0 : a==0 ? INF : max(0, 0.5 - a)^2
  inner[i] = a==0 ? 0 : a==1 ? INF : max(0, a - 0.5)^2
  d = sqrt(EDT(outer)) - sqrt(EDT(inner))       // px, + inside
  ```
* **Felzenszwalb–Huttenlocher 1D lower envelope of parabolas** (exact squared EDT in O(n); run on columns, then rows) [S]:
  ```
  k=0; v[0]=0; z[0]=-INF; z[1]=+INF
  for q in 1..n-1:
    s = ((f[q]+q*q) - (f[v[k]]+v[k]*v[k])) / (2q - 2v[k])
    while s <= z[k]: k--; s = ((f[q]+q*q) - (f[v[k]]+v[k]*v[k])) / (2q - 2v[k])
    k++; v[k]=q; z[k]=s; z[k+1]=+INF
  k=0
  for q in 0..n-1: while z[k+1] < q: k++ ;  d[q] = (q-v[k])^2 + f[v[k]] ;  arg[q] = v[k]
  ```
  Keeping `arg` gives the **feature transform** (nearest seed) for free [repo: `nearestSeed`]. Use it to look up the arc-length position
  and per-vertex attributes of the nearest outline point, i.e. an **edge UV** `(u = arc length mm, v = d mm)`. With that, band width, char
  width, bandSide, scissor notches or tape serration can be read in the shader instead of being baked as pixels.
* **Cost**: about 15–40 ms in JS for an 800×800 piece with two passes [est.]. Run it in a Worker with transferable buffers.
* **GPU alternative: Jump Flooding** for anything that changes every frame (live glue brush, whole-card SDF for global AO).
  Seeds go in an RG16F/RG32F texture. Passes use step k = N/2, N/4, …, 1, and each pixel takes the closest seed among its 9 neighbours at ±k.
  That is log2(N) passes (11 for 2048²). Adding an extra k = 1 pass first ("1+JFA") reduces errors [S: demofox, Golus, rreusser]. Sign comes from the
  coverage mask, or by subtracting a small β as in RTSDF [S].
* **Storage**: fields as **RGBA16F** (±65504 with ~0.06 px precision at 100 px, filterable in WebGL2 core). RGBA8 quantises
  `±pad` into 255 steps and gives wobbly edges. Pad = `ceil((maxShadowOffset + penumbra + 1 mm) · pxPerMm)`, typically 2–6 mm.
* **Resolution independence**: build at ≥ the export pixel density, or rebuild at export scale. Generate the cut geometry in mm so
  it is identical at any scale.

---

## 4. Edge shading per tool (fragment shader)

Inputs per fragment: `d` (mm, + inside), `nOut = −∇d/|∇d|` (outward unit normal), edge attributes, paper parameters,
`pixMm`, the light `L`, and `pmm` (paper-space mm).

### 4.1 Generic cut edge (scissors, knife, punch)

```glsl
float alpha = clamp(d / pixMm + 0.5, 0.0, 1.0);                       // geometric AA
// core rim: the cut exposes the core; scissors roll the edge slightly, dull tools more
float wRim  = u_thickMm * mix(0.4, 1.2, u_dullness) + u_rimExtraMm;   // ≈0.05–0.15 mm
float rim   = 1.0 - smoothstep(0.0, max(wRim, 0.5 * pixMm), d);
rim        *= min(wRim / pixMm, 1.0);                                 // sub-pixel → area average
col = mix(col, coreColor, rim * u_coreVisible);                        // coreVisible: 0 for dyed-through paper
// bevel normal: compressed/rolled edge tilts outward within ~thickness of the edge
float beta  = u_bevelMax * (1.0 - smoothstep(0.0, u_thickMm, d));     // scissors 15–30°, knife 5–15°
N = normalize(N + vec3(nOut * tan(beta), 0.0));
// side-wall glint toward the light (1-px rim light)
col += u_rimLight * max(dot(nOut, normalize(L.xy)), 0.0) * rim * lightColor;
```

* **Core visibility by paper**: white-core papers (photo RC, coated stock, printed copy paper) show a white line. Dyed-through
  construction paper and "solid-core" cardstock show a line in the same hue but ~10–20% lighter (fluffed fibres). Two-tone paper shows its
  back colour [S: torn-paper craft guides].
* **Slits** (overcuts, notches) use the fields B channel: a dark line 0.05–0.15 mm wide (the gap shows the shadowed surface below) with a light rim
  on the side where the slit flap lifts slightly.

### 4.2 Torn

```glsl
// fuzz outside the edge: streaks roughly perpendicular to the edge
float tornFuzz(vec2 pmm, float d, vec2 nOut, float fuzzW, float pixMm) {
  if (d > 0.0 || d < -fuzzW) return 0.0;
  vec2 t = vec2(-nOut.y, nOut.x);
  vec2 q = vec2(dot(pmm, t) / 0.035, dot(pmm, nOut) / 0.45);    // fine along edge, coarse across
  float f = 0.6 * vnoise(q) + 0.4 * vnoise(q * vec2(2.1, 1.7) + 7.3);
  float reach = 1.0 + d / fuzzW;                                  // 1 at edge → 0 at tip
  float a = smoothstep(1.0 - reach, 1.0 - reach + 0.25, f);
  return mix(a, 0.35 * reach, smoothstep(0.02, 0.08, pixMm)) * 0.6;   // sub-pixel fibres → mean
}
// band inside the edge (only where bandSide == front); bandW, bandFront come from the edge-attribute texture (3.6)
float j    = (vnoise(pmm / 0.12) - 0.5) * 0.15 + (vnoise(pmm / 0.04) - 0.5) * 0.05;   // ragged ink boundary
float band = 1.0 - smoothstep(bandW - pixMm, bandW + pixMm, d + j);
band      *= 1.0 - step(0.82, vnoise(pmm / 0.25 + 3.1)) * smoothstep(0.3 * bandW, bandW, d); // ink islands
col  = mix(col, coreColor * (0.96 + 0.08 * vnoise(pmm / 0.05)), band);
gloss *= 1.0 - band;                          // band is matte fibre
hgt  += band * 0.03;                          // fibres fluff up a little (mm)
// back-side tear: only a thin grey line of shadowed fibres
col *= 1.0 - (1.0 - bandFront) * 0.25 * (1.0 - smoothstep(0.0, 0.2, d));
```

* The fibrous band is thinner, so it transmits some of what is underneath. Mix 10–30% of the background colour into it (5.4).
* Long-fibre papers (mulberry, kozo, tissue) need **visible individual fibres**: draw 1–3 px lines along curved random
  paths, splatted on the CPU into the albedo/alpha, extending 2–10 mm outside the edge at 30–60% opacity.

### 4.3 Burned

Use `x = d − charW · n(pmm)`, the distance inside the burn front (the attribute or noise gives the lobed front), and a colour ramp interpolated
**in linear space**:

```glsl
const float BX[7] = float[7](-0.3, 0.0, 0.5, 1.4, 2.6, 4.2, 6.5);           // mm (scale by u_burnScale)
const vec3  BC[7] = vec3[7](vec3(.47,.45,.43), vec3(.07,.05,.04), vec3(.24,.14,.08),
                            vec3(.35,.20,.10), vec3(.66,.45,.22), vec3(.85,.72,.52), vec3(1.)); // sRGB, est.
vec3 burnTint(float x) { /* piecewise mix of toLin(BC[i]) over BX[i] */ }
col *= burnTint(x);                                   // multiplies print + paper (inks brown too)
alpha *= smoothstep(-0.3, 0.0, x + 0.15 * vnoise(pmm / 0.2));   // crumbly ash fringe
// char: satin sheen, cracks, curl
float charM = 1.0 - smoothstep(0.0, charW, x);
gloss = mix(gloss, 0.25, charM); rough = mix(rough, 0.35, charM);
col *= 1.0 - charM * 0.6 * voronoiEdge(pmm / 0.6);  // crack network
hgt += charM * u_charCurlMm;                         // 0.1–0.5 mm
col *= 1.0 - 0.15 * exp(-pow((x - tideX) / 0.15, 2.0));   // tide line
```

Burn-dissolve shaders in game engines all use the same "noise vs threshold, two offset thresholds for glow and char" structure [S]. Replace the
emissive glow with the static char/scorch ramp above.

### 4.4 Fold rim, creases, deckle

* **Fold rim** (fold-under): within `w_f ≈ 0.5–1 mm` of the edge, tilt the normal outward by up to 60–80° with a cylindrical profile
  `θ(d) = acos(clamp(d / w_f, 0, 1))`. Add the height of the doubled paper (+t). The highlight and shadow rims then come from lighting.
* **Creases** (valley −, mountain +): `h(x) = ±A · (1 − min(|x| / w, 1))²` with A = 0.05–0.3 mm and w = 0.3–1.5 mm. `x` is the distance to the crease segment.
  On **coated or printed** paper a mountain fold cracks the coating and the ink, leaving a 0.05–0.15 mm white crack line [est.]. A flattened crumple keeps the crease
  network at low amplitude.
* **Deckle**: alpha falls off over 2–6 mm with fibrous noise, translucency rises toward the edge, and there is no band.

### 4.5 Anti-aliasing rule for all of the above

Compute each feature in mm, then box-filter analytically by `pixMm`. Fade any texture or noise whose period is < ~2 px to its mean
value (`smoothstep(0.35, 0.7, pixMm / period)`). Never let 0.03 mm fibre noise alias at 300 dpi. Real photos are also not
razor sharp: a final ~0.5 px blur (lens MTF) in the finish pass makes edges read as photographed, not vector [est.].

---

## 5. Paper material model

### 5.1 Paper presets (starting values)

Thickness and grammage are [S] (Vistaprint/Bachelorprint/Grammage); everything else is [est.] derived from typical opacity, gloss classes and reference photos.
R = diffuse reflectance over black (luminance, linear), T = diffuse transmittance, α = GGX roughness, spec = specular weight (F0 = 0.04).

| Paper | gsm | thick (mm) | base sRGB | R | T | α | spec | fibres / formation | core | print default | notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Copy / printer | 75–90 | 0.10 | #f3f4f1 (OBA cool) | 0.80 | 0.15 | 0.55 | 0.3 | fine / low | white | laser / inkjet | opacity ≈ 90–94% |
| Cardstock | 200–300 | 0.25–0.40 | dyed | 0.85·dye | 0.03 | 0.5 | 0.3 | medium / low | white or solid | none / inkjet | stiff, so less cockle |
| Construction / sugar | 90–130 | 0.15–0.25 | dyed, muted | 0.75·dye | 0.08 | 0.75 | 0.1 | coarse + flecks / high | same hue, lighter | none | fades fast in light |
| Glossy photo (RC) | 240–280 | 0.25–0.27 | #f6f7f7 | 0.90 | 0.02 | 0.04 | 1.0 (clear coat) | none | bright white | photo | curls; Newton rings in scans |
| Luster / satin photo | 240–260 | 0.26 | #f5f5f3 | 0.88 | 0.02 | 0.14 | 0.8 | none, orange-peel 0.3–1 mm | white | photo | |
| Magazine (coated) | 60–90 | 0.05–0.08 | #f0efea | 0.78 | 0.15 | 0.2 | 0.7 | none / low | grey-white #e6e2d6 | CMYK 150 lpi | show-through, fold cracks |
| Newsprint | 42–49 | 0.065–0.075 | #e8e4d8 (≈L*83, b*+4) | 0.62 | 0.20 | 0.8 | 0.05 | short, grey flecks / medium | same | CMYK 85–100 lpi | yellows fast (lignin) |
| Kraft / brown | 70–120 | 0.10–0.18 | #b99062 | 0.45 | 0.10 | 0.65 | 0.15 | long dark streaks / medium | same | none / flexo | |
| Tissue | 17–20 | 0.03–0.04 | dyed | 0.35 | 0.60 | 0.7 | 0.05 | long / high | same | none | bleeds colour when wet |
| Vellum / tracing | 90–110 | 0.08–0.1 | #eef0ee | 0.35 | 0.55 | 0.3 | 0.4 | none | same | laser | frosted look |
| Watercolour / handmade | 300 | 0.4–0.6 | #f2ede0 | 0.83 | 0.03 | 0.8 | 0.05 | strong tooth, deckle | same | none | |
| Corrugated card | — | 3–5 | kraft | 0.45 | 0 | 0.7 | 0.1 | liner | flutes visible at cut edge, C-flute pitch ≈ 7–8 mm | none | |
| Foil / metallic | 80–250 | 0.1–0.3 | metal | — | 0 | 0.15–0.3 | metal F0 = colour | crinkle | white/grey core | none | |
| Wrapping paper | 50–80 | 0.06–0.1 | printed | 0.75 | 0.12 | 0.35 | 0.5 | low | white | flexo / gravure | |

The ISO 12647-2 table quoted in the LANAT/Kolseth slides gives "uncoated white" as L* 92, a* 0, b* −3 and "uncoated slightly yellowish" as L* 88, b* 6 [S].
Real copy papers with optical brighteners measure b* far below that (−20 under D65) [S]. Newsprint is darker and warmer.

### 5.2 Surface textures: bake once, sample in mm

* **Fibre texture** (bake once on the GPU or in a Worker): a 40×40 mm tile at 50 px/mm (2000² R16F, mipmapped).
  Splat N random fibres with length ~ lognormal (median 1 mm hardwood, 2.5 mm softwood, σ_log 0.5), width 25 µm Gaussian cross-section, and
  orientation `θ_MD + N(0, 25–35°)` (machine-direction bias). Add slight curvature. Modulate splat density by **formation** (flocculation) noise
  at 2–8 mm scale with ±20–40% density, then normalise. The result serves as both a height map (amplitude 2–10 µm) and an albedo modulator [est.]. A similar
  recipe with domain-warped, rotated fibre layers and a formation cloud is described in the "3d-paper-material" notes [S].
* **Formation** in reflection is subtle (±2–5% albedo). In transmission (backlight, show-through, the tissue look) it is strong (±10–30%) [est.].
* **Tooth** (isotropic micro-roughness) at 0.1–0.5 mm. Normal slope standard deviation: glossy photo 0.005, copy 0.02–0.05, construction 0.06,
  cold-press watercolour 0.08–0.15 [est.].
* **Flecks**: recycled, kraft and construction papers have dark or coloured specks of 0.1–1 mm at 0.5–5 per cm².
* **Laid paper** (vintage scrapbook): laid lines about 1 mm apart, and chain lines 20–30 mm apart visible as faint translucency
  stripes. Watermarks only show in transmission.
* **Avoid tiling repetition**: give each piece its own random rotation and offset into the tile. For backgrounds larger than the tile use hex-tiling
  (Mikkelsen, "Practical Real-Time Hex-Tiling", JCGT 2022 [mem]) or blend two rotated samples by a low-frequency mask.
* Analytic per-pixel alternatives are Gabor noise (anisotropic, Lagae et al. 2009 [mem]) and `psrdnoise` flow noise (MIT, JCGT 2022 [S]).
  Both are heavier than one mipmapped fetch and need manual AA.

### 5.3 Lighting and BRDF

* **Diffuse**: paper is close to Lambertian. A small Oren–Nayar roughness (σ ≈ 0.3–0.5) flattens the falloff a little. Multiply
  diffuse by `(1 − F)` for energy conservation under a gloss lobe.
* **Specular**: GGX D, Smith G, Schlick F with **F0 = 0.04** (cellulose, binders, coatings and PE are all n ≈ 1.5). Glossy photo and
  coated magazine stock use a **clear-coat lobe** over the diffuse base.
* **Environment reflection** is the main cue for glossy stock. A photo print or magazine page on a table reflects the **window or softbox**. The
  highlight shape moves across each piece with its tilt, cockle and curl, and that is what tells you the paper is glossy.
  Model the environment as an analytic gradient plus a soft rectangle "window", sampled with `reflect(-V, N)` from a camera at a finite
  distance (about 300–500 mm above the card). This gives parallax across the card [repo: `envMap`].
* **Satin/luster**: the same environment, blurred (α 0.12–0.2), plus a pebbled "orange-peel" normal texture.
* **Metallic foil**: F0 = foil colour, an anisotropic stretch along crinkle direction, and high-contrast crinkle normals.
* **Glitter**: Voronoi cells of 0.2–0.6 mm, each with a random normal tilt (±40°) and a sharp lobe (exponent 40–300) [repo: sparkle].
* **Toner and ink gloss**: laser toner and offset varnish are glossier than the paper. Raise spec on dark printed areas ×2–4 for laser and
  coated offset. On uncoated paper ink "dries back" to matte.

### 5.4 Translucency, show-through, wet paper: Kubelka–Munk

Two-flux Kubelka–Munk for a layer of thickness X, with scattering S and absorption K [mem: Kubelka 1948, the standard form]:

```
a = 1 + K/S,   b = sqrt(a² − 1)
R = sinh(bSX) / (a·sinh(bSX) + b·cosh(bSX))          // reflectance over black
T = b         / (a·sinh(bSX) + b·cosh(bSX))          // diffuse transmittance
R∞ = a − b                                            // infinitely thick stack
```

A paper layer (R1, T1) over anything that has already been composited (reflectance Rb) gives the **two-layer formula**:

```
R_total = R1 + T1² · Rb / (1 − R1 · Rb)        // per channel, linear
```

* **Check**: copy paper with R ≈ 0.80, T ≈ 0.15 over white Rb = 0.85 gives R_total ≈ 0.86, so opacity R/R_white ≈ 0.93, which matches typical
  90–94%. Newsprint with R ≈ 0.62, T ≈ 0.20 gives ≈ 0.90 [est. fit].
* **What alpha blending gets wrong**: under coloured tissue, what lies below is **filtered by T²**, i.e. tinted and darkened by the dye, not just mixed.
  Implement it as **two blend passes** per translucent piece. This works without dual-source blending.
  * Pass A (multiply): `blendFunc(ZERO, SRC_COLOR)`, output `m = 1 − a + a · T1² / (1 − R1·R̄b)` with R̄b ≈ 0.6.
  * Pass B (add): `blendFunc(ONE, ONE)`, output `a · R1 · lighting`.
  * The single-pass alternative is `WEBGL_blend_func_extended` (`SRC1_COLOR`) where available.
* **Coloured shadows**: light passing through a translucent piece is tinted by `T1·dyeColour`, so the shadow under tissue is coloured and lighter.
* **Show-through of the back-side print** (newsprint, magazine): mirror the back content, blur it by σ ≈ 1–3× thickness (light spreads
  inside the sheet), and apply it as `T1²`-weighted darkening, typically 3–12% contrast [est.].
* **Backlit translucency**: `formation` and `fibre` modulate T strongly (5.2).
* **Wet paper is darker and more translucent.** Water (n ≈ 1.33) replaces air (n = 1.0) around cellulose (n ≈ 1.5), so there is less
  refractive-index mismatch and much less scattering [S]. In KM terms S drops (×0.2–0.5 when wet [est.]). R falls (darker) and T rises (more show-through).
  Dried PVA partly fills the pores, so a permanent **slightly darker, more translucent, glossier blotch** remains on thin papers.

### 5.5 Print simulation

Order: image (sRGB) → separation → coverage per ink → **physical dot gain** → screening → **optical model** → ink-on-paper
texture → lighting.

* **RGB → CMYK** (simple GCR, on sRGB-encoded values) [S: Heckel]:
  `k = 1 − max(r,g,b); c = (1−r−k)/(1−k); m = (1−g−k)/(1−k); y = (1−b−k)/(1−k)` (guard k = 1).
* **Screen angles**: **C 15°, M 75°, Y 0°, K 45°**, which minimises moiré and forms rosettes [S: Gustavson, Heckel].
* **Spot functions** in cell coordinates `(x, y) ∈ [−1, 1]²`:
  * Round dot: ink if `length(xy) < r`. Area `π r²` = coverage × cell area (4 in these coordinates), so `r = 2·sqrt(cov/π)`,
    i.e. `r ∝ sqrt(cov)` [S: Heckel]. Dots touch at cov = π/4 ≈ 78%. Beyond that, switch to inverted (white) dots.
  * **Euclidean dot** (round → checkerboard at 50% → inverted round), the classic offset look:
    `s = (|x|+|y| ≤ 1) ? 1 − (x²+y²)/2 : ((1−|x|)² + (1−|y|)²)/2`. Values are ≥ 0.5 inside the diamond and ≤ 0.5 outside, so the ordering is nested and
    50% gives exactly the checkerboard. Coverage is **not linear** in the threshold. Build a 256-entry LUT `t = quantile(s, 1 − cov)` by sampling
    `s` over the cell once, and ink where `s > t`. The same applies to the PostScript Euclidean spot function.
  * **Cos-cos dot**: `s = 0.5 + 0.25·(cos πx + cos πy)`. Smooth and cheap; calibrate coverage with a 1D LUT.
  * **Ben-Day dots** (vintage comics, pop art): a fixed dot size per tint, 45° or 0°, no variable size.
* **Anti-aliasing and Nyquist**: `aa = fwidth(spot)` with `smoothstep(t − aa, t + aa, s)`. Sample the image at the **cell centre**, not per pixel,
  so each dot has one colour [S: Heckel]. When the cell is < ~3 output px, fade to the mean coverage
  (`mix(dot, cov, smoothstep(0.28, 0.5, pixMm / cellMm))`) [repo]. At 300 dpi, true-scale 150 lpi magazine dots are invisible (2 px cells).
  They appear when the viewport is zoomed in, or when the style uses an **artistic LPI** of 20–60 (zine, pop art).
* **Typical screen rulings** [S]: newsprint 85 (–100) lpi, magazine 133–150 lpi, art books 175–200, old comics 65–85, laser printers ≈ 100–150.
* **Physical dot gain (TVI)**: `a' = a + g · 4a(1 − a)` (peaks at 50%, where it adds g). Typical midtone g values:
  * coated at 150 lpi ≈ **0.20–0.23** [S]
  * magazine heatset web ≈ **0.22** [S]
  * newspaper non-heatset web ≈ **0.28–0.32** [S: X-Rite]
  * modern CTP sheetfed coated is often lower, **0.12–0.16** [est.]

  Finer screens on newsprint gain more [S: RIT thesis].
* **Optical dot gain (Yule–Nielsen)** for reflectance, per channel in linear light [S]:
  `R(a) = [a · R_ink^(1/n) + (1 − a) · R_paper^(1/n)]^n`. n = 1 is Murray–Davies (no optical gain). Use n ≈ 1.2–1.5 for coated and
  1.6–2.5 for uncoated or newsprint [est. within the ranges reported]. In practice, multiply the inks in linear light,
  `col = paper · Π_i mix(1, inkColour_i, a_i)`, and let n soften the dots.
* **Ink colours** (sRGB at 100% on their paper, approx [est.]). Coated: C #00a0e3, M #e5007e, Y #ffed00, K #231f20.
  Newsprint: C #4a8fc0, M #c64a86, Y #f0dc50, K #3a3836, on #e8e4d8 paper. paper.design's default "retro" palette uses
  00B3FF, FC4F9D, FFD900, 231F20 on FBFAF4 [S].
* **Misregistration**: newsprint 0.1–0.3 mm per plate, magazine < 0.05 mm, vintage comics up to 0.5 mm [est.]. Offset each plate's
  *image sample* and *grid*.
* **Ink on uncoated paper**: ink skips the valleys of the tooth (density × (1 − 0.3·valley)), and there is low-frequency **mottle** (±2–5% at 1–10 mm).
* **Inkjet**:
  * Plain paper: wicking blur anisotropic along fibres (σ 0.05–0.15 mm), inter-colour bleed at edges, slight desaturation,
    head-pass banding (1–3% light stripes every ~10–25 mm), strike-through on thin paper, and **cockle** under heavy coverage (wet ink) [est.].
  * Photo paper: crisp, glossy, no visible dots.
* **Laser and photocopy**:
  * GIMP's Photocopy filter darkens pixels that are darker than their neighbourhood mean and whitens the rest. Radius sets how thick the
    black regions get, "percent black" sets toner amount [S].
  * Add toner **satellites** (stray dots within 0.1–0.3 mm of edges), sparse background speckle, solid-area fill-in, streaks along the feed
    direction, skew of 0.5–2°, a black border from the glass/lid edge, and toner gloss. For copy-of-a-copy, iterate threshold + blur.
* **Zine trick**: photocopy the **whole composite** in the finish pass, not each piece. The copier lamp casts thin shadows at the edges of
  pasted-up pieces, which become the characteristic **black paste-up lines** around every cut-out [est.].
* **Riso**: spot inks multiply. Plate misregistration is 0.2–0.5 mm, stencil grain makes coverage uneven, there is slight set-off, and dot screens are
  coarse (~50–100 lpi) [est.].

### 5.6 Ageing

* **Yellowing**: increase b*. Newsprint (lignin) yellows fastest, to about #e0d2b0 after years. Add **edge toning**,
  `age(p) = age0 + k_e · exp(−d/λ_e)` with λ_e = 3–10 mm.
* **Foxing**: clustered reddish-brown spots of 0.3–3 mm (#b07a4a at 20–60%). Vintage scrapbook style only.
* **Fading**: dyed construction paper loses saturation quickly. Blue and purple dyes fade first, and printed blue fades before red [est., repo].
* **Handling**: smudges near edges, fingerprints, dog-ears and soft rounded corners.

### 5.7 Deformation: crumple, cockle, curl

* **Crumple**: multi-octave **Worley F1** as a height map. **F2 − F1** gives crease ridges, and F1's gradient discontinuities produce sharp folds
  [S: Worley 1996, Lambers tutorial]. Convert to normals by finite differences in mm. A crumpled-then-flattened sheet keeps the creases at
  10–30% amplitude. Crease normal discontinuities alias, so filter by `pixMm` (Parilov et al. address sharp crease normal maps [S]).
* **Cockle** from wet glue or heavy ink: random waviness with **5–50 mm** features, oval along the fibre direction [S: Kajanto 1993].
  Recent work finds no single wavelength [S: Nam et al.]. Amplitude 0.2–1.5 mm for thin paper and near zero for card.
  It follows the glue map: wet regions swell.
* **Curl**: unglued edges and corners lift. See 6.4.

---

## 6. Layer compositing for 2.5D

### 6.1 Height model and style presets

The height of the top of a piece is `h = h_receiver_below + t_paper + t_glue + elevation + lift`, in mm, written to the height buffer [repo].

| Style | layer separation | key light elevation / softness | shadow look | extras |
|---|---|---|---|---|
| Flat cut-out cartoon (South Park-like) | paper thickness only (0.15–0.25) | 65–80°, medium soft | tight 0.3–1 mm soft shadow + contact line | matte construction paper, flat colours, clean or light-photo finish |
| Kindergarten art time | thickness + glue lumps (0.1–0.3), lifted corners | overhead fluorescent, very soft (α 25–35°) | faint, wide | glue stick streaks, big margins, phone-photo finish, slight tilt |
| 2.5D diorama / shadow box | 3–15 mm per layer (foam / spacers) | 35–55°, α 5–12° | long, clearly offset, soft | depth of field, inner box walls, warm key light |
| Punk zine collage | flat (0.1–0.3) | photocopier lamp | black paste-up lines (5.5) | global photocopy finish, tape, newsprint |
| Vintage scrapbook | 0.2–1 mm, photo corners | warm 2700–3200 K, soft | gentle | deckle edges, ageing, foxing, sepia |

### 6.2 Key-light shadow (per piece, onto everything below)

For a receiver point `p` at height `h_r` (from the height buffer) and a caster top at `h_c`, `Δh = h_c − h_r` (skip if ≤ 0):

```
q      = p + (L.xy / max(L.z, 0.15)) · Δh          // walk toward the light up to the caster height
w      = w0 + Δh · tan(α_light)                       // penumbra half-width (mm); w0 ≈ 0.05–0.1 mm
```

* **Straight edge + disk light**: the fraction of the light's disk that is occluded, with `u = clamp(d_caster(q) / w, −1, 1)`, is
  `f(u) = 0.5 + (u·sqrt(1 − u²) + asin(u)) / π`. This is exact for a straight edge under a disk light.
* **Gaussian approximation**: `f = 0.5 · (1 + erf(d / (√2 σ)))` with σ ≈ 0.5w, using Winitzki's erf
  `erf(x) ≈ sign(x)·sqrt(1 − exp(−x²(4/π + 0.147x²)/(1 + 0.147x²)))` [mem].
* **SDF vs blurred coverage**:
  * SDF formulas are exact for straight edges, cheap, and resolution independent. They *over-darken* features thinner than 2w, because the SDF does
    not know the caster is thin.
  * Mip-blurred coverage (box/Gaussian integral of the mask) is correct for thin features and wide penumbrae [repo: 9-tap mip blur].
  * **Use the SDF when w < ~1 mm and mip coverage otherwise**, or clamp the SDF result by the medial thickness `max(d_inside)`.
* **Light size → penumbra** [est., geometry]:

| Light | angular radius α | tan α | penumbra (full width) for Δh = 5 mm |
|---|---|---|---|
| Direct sun | 0.27° | 0.005 | 0.05 mm (crisp) |
| Bare bulb at 1 m | ~1.5° | 0.026 | 0.26 mm |
| Desk lamp shade (15 cm at 50 cm) | ~8.5° | 0.15 | 1.5 mm |
| Window 1 m wide at 2 m | ~14° | 0.25 | 2.5 mm |
| Overcast / big softbox close | 25–35° | 0.5–0.7 | 5–7 mm |

* **Darkness**: `lit = ambient·AO + direct·cosθ·(1 − f·(1 − T_caster))`. Long shadows get filled by bounce light, so reduce strength with
  Δh (`× mix(1, 0.6, 1 − exp(−Δh/14 mm))` [repo]).
* **Offset direction**: shadows fall *away* from the light (`q` samples toward it). Light elevation 45° gives offset = Δh. 60° gives 0.58·Δh.

### 6.3 Ambient lobe and contact line

* **Ambient (sky) occlusion lobe**: a second shadow with *no offset* and a much wider, lighter penumbra (`w_a ≈ 0.5–1.5·Δh`, strength 0.1–0.3).
  Real photos and good 2.5D renders show both a directional shadow and an all-round darkening.
* **Contact line**: even a flat-glued piece has a thickness step `t` and a microscopic lift at the edge. This gives a **tight dark line hugging the outline**:
  `AO = k · exp(−max(−d, 0) / (r0 + c·Δh)) · (1 − exp(−Δh / h0))`, with r0 = 0.1–0.3 mm, c ≈ 0.45, h0 ≈ 0.35 mm [repo uses this form].
  It is the single most important cue that a piece is a separate sheet of paper.
* **Rim light**: on the light-facing side of the edge, a 1-px brighter rim (side wall lit, 4.1).

### 6.4 Lifted corners, curl, foam pads

* **Lift field** (fields A, 0..1 × liftMm): unglued regions lift with roughly constant curvature, `z(x) ≈ κx²/2`, where x is the distance beyond
  the glue boundary. With κ ≈ 1/80–1/200 mm⁻¹, a 15 mm unglued corner lifts 0.6–1.4 mm [est.]. Glue stick commonly misses corners and edges (kids).
  Edges lift *upward* after the paper dries.
* Shading: the normal comes from `∇lift`, so lifted corners facing the light brighten. The shadow uses `Δh + lift` [repo]. At a strongly lifted edge the
  contact line detaches into a soft shadow with a thin bright gap.
* **Foam pads**: 1–3 mm uniform elevation. Add a random plane tilt of ±0.5–1° (`h = h0 + ax + by`) because pads are never even. Thin paper sags
  slightly between pads.
* **Curl** of glossy photo paper (RC curls toward the emulsion): a cylindrical lift along the long axis, 0.5–3 mm at the ends.

### 6.5 Optional: global heightfield shadow pass

As an alternative or complement to per-piece shadows, a single full-screen pass ray-marches the final height buffer toward the light. It uses iq-style
penumbra, `res = min(res, k · (h_ray − h_field) / t)` [S: iq], or horizon-based heightfield methods [S: MSR "fast soft shadows on height fields"].

* Cost: 3.15 MP × 24 steps ≈ 75 M fetches, about 1–2 ms on an RTX 3080 [est.].
* Pros: correct inter-layer occlusion for any number of pieces, and it handles tape, glue blobs and lifts uniformly.
* Cons: one height per pixel, so no shadow under an overhang that is itself covered. It also needs a deferred albedo/normal buffer because shadows must darken what is *below*
  a piece and not the piece itself. Keep it as the "diorama" quality option.

### 6.6 Performance and export

* **Budget**: 30 pieces, each with a quad = bbox + pad and 3 passes (glue underlay, shadow, paper) ≈ 25–40 M fragments at 1500×2100. With a 300–800 ALU
  shader that is a few ms on a 3080 [est.]. The bottleneck is **CPU builds** (contour, tool, EDT) and **texture uploads**: run builds in Workers
  and cache them by `version` [repo].
* **Height-buffer read-after-write**: copy only the piece's bbox (`blitFramebuffer` with the rect) before the shadow pass, not the full target.
* **While dragging**: cache the composite *and* height buffer of all layers below the active layer. Re-render the active layer and the layers above
  (they shade onto it). Optionally render at half resolution while dragging.
* **Memory**: RGBA16F at 1500×2100 is 25 MB per target. At 2× supersampled export (3000×4200) it is 100 MB per target. Per-piece fields in RGBA16F are 8 B/px.
  ANGLE/D3D11 limits textures to 16384². **Tile exports above ~8k** (noise in mm makes tiles seamless).
* **Export**: render at 1× with analytic AA, or at 2× and downsample with a box or Lanczos filter (cleaner fibre and halftone detail). Read back with a
  `PIXEL_PACK_BUFFER` and `fenceSync` to avoid a stall. Write PNG with a **pHYs chunk = 11811 px/m (300 dpi)** so printers size it correctly.

---

## 7. Glue and tape

### 7.1 Glue stick

* **Stroke model** in stroke coordinates (s along the stroke, t across, W = stick diameter 10–25 mm):
  ```
  deposit(s,t) = clamp( base·pressure(s) · (1 + 0.6·ridge(t)) · striation(t) · (1 − skip(s,t)), 0, 1 )
  ridge(t)     = exp(−((|t| − W/2) / 0.6)²)                 // glue pushed to the stroke edges
  striation(t) = 0.7 + 0.3·noise1D(t / 0.35 + seed)          // parallel lines from the stick face
  skip(s,t)    = smoothstep(0.55, 0.75, noise2D(s/6, t/1.5)) · (1 − pressure)   // dry skips, elongated 4:1
  ```
  Add a heavier blob where the stick lands and a tapering tail at the lift-off [est.].
* **Under the piece**: the paper bridges the film, so blur the deposit by about 2× paper thickness (~0.3 mm) and use it as height of 0.01–0.04 mm. You get
  visible streak bumps on thin paper and cockle along streaks [repo]. Missed corners → lift (6.4).
* **Squeeze-out** beyond the edge: a thin translucent smear of 0.5–3 mm, streaked in the press or slide direction, with a slight gloss (α 0.15–0.25,
  spec 0.3). It **collects lint, crumbs and glitter**.
* **Disappearing purple glue stick** (kindergarten): purple tint (~#9a5ac8 at 30%) while wet, clear when dry. A nice style option.

### 7.2 PVA / white glue

* **Bead geometry** along an edge, from the SDF: the bead centre sits `w/2` outside the edge. With a contact angle θc (wet 30–60° on paper,
  flattening as it soaks) [est.], base half-width `a = w/2`, cap height `h = a·tan(θc/2)` and radius `R = (a² + h²)/(2h)`:
  ```glsl
  float x  = (-d) - a;                                  // -a..a across the bead (d<0 outside the piece)
  float rr = R*R - x*x;
  float z  = sqrt(max(rr, 0.0)) - (R - h);              // bead height (mm)
  vec3  N  = normalize(vec3(nOut * (x / sqrt(max(rr, 1e-6))), 1.0));
  ```
  For w = 2 mm and θc = 40°, h ≈ 0.36 mm wet. PVA is ~50% water, so the dried bead is about half as high [est.].
* **Wet**: milky white, nearly opaque (emulsion scattering), alpha 0.6–0.9, low gloss. **Dry**: clear, or slightly opalescent where thick
  [S: Bostik]. High gloss (α 0.03–0.08) and strong environment reflection. The bead edge darkens through refraction and Fresnel:
  `col *= 1 − k·(1 − N.z)²`. A bright caustic line sits on the side away from the light [est.].
* **Drying front** (a parameter): dries from the edges inward, so the rim is clear and the centre still white.
* **Wet paper under PVA**: darker and more translucent while wet (5.4). After drying, a slight permanent translucency and gloss blotch,
  **tide lines** (a darker rim where the wet front stopped), and **cockle** (5.7). Thin papers wrinkle heavily [S: collage blog].
* **Fingerprints** in glue smears: elliptical ridge patterns, ridge spacing ~0.4–0.5 mm, visible only in the specular.
* **Strings and spills**: thin glossy threads, puddles with meniscus edges, and brush lines in Mod-Podge-style coats that catch light [S].

### 7.3 Other adhesives

* **Hot glue**: thick (1–3 mm), translucent, faintly yellow blobs, very glossy, with tiny bubbles and "spider-web" strings. Strong refraction darkening at
  the rim.
* **Rubber cement**: dries clear and rubbery and yellows with age. Rubbed-off residue leaves little grey-brown rolls and crumbs.
* **Spray mount**: almost invisible under the piece. A fine speckle overspray halo of 5–30 mm around the piece on dark backgrounds, slightly tacky
  and dust-catching.
* **Glue dots and foam pads**: visible only via elevation and shadow (6.4).
* **Glitter glue**: a PVA bead plus a glitter sparkle mask [repo: glue map A channel].

### 7.4 Tape

| Tape | width | look | shading recipe |
|---|---|---|---|
| Clear glossy (packing / "crystal") | 12–19 mm (¾") | transparent, specular | `dst·0.92`, GGX α 0.02–0.05 + window reflection. **Edges are double lines** (one bright, one dark) from the film step. Trapped **air bubbles** are ellipses with bright rims. Thin diagonal **wrinkles**, dust. **Tenting**: where the tape crosses a piece edge it bridges the step and leaves a 0.5–2 mm **silvery** band (air gap → total internal reflection). |
| Matte "magic" | 19 mm | frosted, almost invisible on white | `dst·0.94 + 0.03` haze, low spec. A faint lighter 1-px edge line. Clearly whitish on dark backgrounds. |
| Masking (crepe) | 18–48 mm | beige #e9d9b5 → #f1e6c8, low gloss, semi-opaque (T ≈ 0.3–0.5) | **Crepe ridges run across the width**, irregular spacing 0.2–0.6 mm, wavy and branching, height 10–20 µm. Visible under raking light. Overlaps darken. Torn ends are ragged and fibrous, sometimes lifted [S: Shurtape crepe description]. |
| Washi | 10–15 mm | thin translucent printed paper, T ≈ 0.5–0.7 | multiply onto below. Fibrous texture. Ends **torn** with feathering. Straight slit edges. |
| Duct | 48 mm | grey metallic, glossy | fabric scrim weave (~1 mm grid) embossed. Torn ends with threads. |
| Double-sided / foam | — | hidden | elevation only |

* **End shapes**:
  * Dispenser cut: serrated zig-zag with period ≈ 1–1.5 mm and amplitude 0.4–0.6 mm.
  * Scissor cut: straight, slightly angled.
  * Hand-torn plastic tape: an angled tear with **stretched, whitened, wavy** plastic for 0.5–2 mm.
  * Torn masking or washi: fibrous [est.].
* **Generic tape shading**: thin dielectric layer, per channel `out = dst·T_tape² + R_tape·light + spec·env`. Edge lines come from the tape SDF
  (a rectangle with an end function). A layered "thin dielectric over a base" model is standard (Autodesk Standard Surface) [S].
* **Crepe snippet**:
  ```glsl
  // u along tape length (mm), v across width (mm)
  float wob = 0.12 * vnoise(vec2(v / 2.0, u / 3.0));
  float r   = abs(sin(3.14159 * (u + wob) / mix(0.25, 0.55, vnoise(vec2(u / 4.0, 1.7)))));
  float h   = 0.015 * pow(r, 0.6) * (0.7 + 0.3 * vnoise(vec2(u, v) / 0.3));   // mm
  ```

---

## 8. Photographic finishing

### 8.1 "Scanned on a flatbed"

* **Light**: very even. The lamp sits on the carriage on one side of the scan line, so raised pieces show short shadows **along the scan axis**
  (one side, ~45° incidence) [est.; repo light.ts models it].
* **Depth of field depends on height**: CIS scanners have almost no depth of field. Anything ~0.5 mm off the glass starts to blur. CCD scanners have roughly 10× more [S].
  Blur radius `r = k·max(0, h − 0.3 mm)` with k ≈ 2–4 px/mm (CIS) or ≈ 0.3 (CCD) [est.]. The height buffer must be available to the finish pass.
* **Lid open** (thick collage): the surround is black. Illumination falls with height, `I ≈ I0 / (1 + (h/h0)²)`, h0 ≈ 5–10 mm [est.].
  **Lid closed**: lifts are flattened (lift → 0).
* **Artefacts**:
  * White point clipping (paper whites go to 255), slight sharpening halos, dust specks and hairs, faint streaks along the scan direction.
  * **Newton rings** where a glossy photo touches the glass.
  * On CIS scanners with sequential RGB LEDs, slight colour fringing along the scan axis [est.].

### 8.2 "Photographed on a table"

* **Table surface**: wood, cutting mat or linen under the card. The card casts its own shadow (6.2) and may bow slightly (0.5–2 mm) [repo: table surface].
* **Light falloff**: a window gives a linear gradient across the card (10–30% from the near to the far edge). A lamp gives `I ∝ cosθ / r²`.
* **Vignetting**: natural cos⁴θ falloff. For a 26 mm-equivalent phone lens the corner field angle is ~40°, so cos⁴ ≈ 0.35. Phones correct most of it,
  so apply `mix(1, cos⁴θ, 0.2–0.35)`, which leaves corners at ~0.77–0.87 [est.].
* **White balance** (camera auto-WB corrects 60–80%, so apply 20–40% of the shift). Approximate blackbody colours (sRGB-encoded; convert to linear and normalise)
  [mem: Charity / Helland tables]:

| K | sRGB | look |
|---|---|---|
| 2700 | (255,167,87) | incandescent / warm living room |
| 3200 | (255,187,120) | halogen / studio tungsten |
| 4000 | (255,209,163) | warm-white LED |
| 5000 | (255,228,206) | daylight LED |
| 5500 | (255,236,224) | noon daylight |
| 6500 | (255,249,253) | overcast / D65 |
| 8000 | (227,233,255) | shade / blue sky |

* **Sensor noise**: Poisson–Gaussian, `σ²(y) = a·y + b` in linear units [mem: Foi et al. 2008]. Phone at ISO 100: a ≈ 2e−4, b ≈ 1e−6. At ISO 800: a ≈ 2e−3,
  b ≈ 2e−5 [est.]. After in-camera processing you get luminance grain peaking in the midtones and shadows, plus blotchy chroma noise (4–8 px scale) in shadows
  [S: film grain shader practice].
* **Optics**: overall softness of ~0.5–0.8 px, lateral chromatic aberration ≤ 0.5–1 px at the corners, mild sharpening (unsharp mask radius 1 px, amount
  0.3–0.6). If the card is tilted 5–15°, blur grows with distance from the focal plane. Optional keystone perspective.
* **Glossy reflections clip**: window highlights on photo paper and glue go to pure white with a soft bloom. This is a strong "real photo" cue.

### 8.3 Order of finishing operations (linear light)

1. Optional global photocopy (zine).
2. Height-dependent defocus (scan/DOF).
3. Light falloff / lamp gradient.
4. White balance.
5. Vignette.
6. Chromatic aberration.
7. Sensor noise (linear).
8. Tone curve / camera "look", and sRGB encode.
9. Sharpen.
10. Grain/dither to 8-bit.

---

## 9. Libraries

Sizes are approximate; verify with bundlephobia before adding.

| Purpose | npm package | Licence | Size / notes | Verdict |
|---|---|---|---|---|
| Polygon boolean + offset (Clipper2) | **`clipper2-ts`** (2.x, J. Tribby / countertype) | BSL-1.0 | full Clipper2: booleans, `inflatePaths`, Minkowski, triangulation; uses BigInt internally [S] | **Best choice if vector offsets or booleans are needed** (tape clipping, merging pieces). The SDF approach covers most needs. |
| (older scoped build) | `@countertype/clipper2-ts` 1.5.x | BSL-1.0 | 194/195 polygon tests pass [S]; marked deprecated on jsDelivr | use the unscoped one |
| Clipper2 port | `clipper2-js` (IRobot1) | BSL-1.0 (Clipper2) | README: "some polygon tests still failing" [S] | avoid |
| Clipper2 WASM | `clipper2-wasm` | BSL-1.0 | WASM; async init | alternative |
| Clipper1 WASM | `js-angusj-clipper` | MIT | mature, fast; Clipper 1 API | fallback |
| Booleans only | `polyclip-ts` / `polygon-clipping` | MIT | Martinez–Rueda sweep; polyclip-ts uses bignumber.js; no offsetting [S] | only for booleans |
| Marching squares | in-house [repo] / `d3-contour` | ISC | d3-contour is small and emits GeoJSON | **keep in-house**. Avoid `marchingsquares` (**AGPL-3.0**) [S] |
| Bitmap → Bézier tracing | `potrace` / `oslllo-potrace` / `potrace-wasm` | **GPL-2.0** [S] | — | **avoid** (copyleft). `ts-potrace` (MIT) is immature |
| Line simplification | in-house RDP [repo] / `simplify-js` | BSD-2-Clause | ~1 KB | keep in-house |
| EDT | in-house Felzenszwalb [repo] / `@thi.ng/distance-transform` | Apache-2.0 | thi.ng is "alpha" [S]; `distance-transform` (scijs) uses Meijster | keep in-house |
| SDF reference | `@mapbox/tiny-sdf` | BSD-2-Clause | EDT with AA-coverage seeding [mem] | reference only |
| CPU noise | `simplex-noise` v4 + `alea` | MIT | tree-shakable; `createNoise2D(alea(seed))` [S] | OK (or in-house value noise [repo]) |
| GLSL noise | `psrdnoise` (stegu) / webgl-noise (Ashima) | MIT [S] | tiling simplex + flow noise with analytic derivatives | copy the functions in |
| GLSL halftone | `glsl-halftone` | public-domain origin (Gustavson) [S] | needs derivatives | reference |
| GLSL film grain | `glsl-film-grain` (mattdesl) | MIT | 3D-noise grain with luminance response [S] | reference |
| Shader library | `lygia` | **Prosperity (non-commercial) + Patron** [S] | huge | fine for a personal tool, but note the licence. Copy ideas, not files |
| WebGL helpers | `twgl.js` | MIT | ~7 KB gz in jsulpis' benchmark [S] | optional. The in-house `glkit` [repo] is enough |
| | `picogl` | MIT | minimal WebGL2 [S] | optional |
| | `regl` | MIT | ~42 KB gz, WebGL1-oriented [S] | avoid |
| Triangulation | `earcut` | ISC | ~3 KB | only if meshes are needed (folded 3D flaps) |
| Workers | `comlink` | Apache-2.0 | tiny RPC | recommended for the build worker |
| Zip / PNG | `fflate` (already used) / `upng-js` | MIT | write the pHYs chunk manually (13-byte chunk + CRC32) | — |

Raw WebGL2 with a small kit is the right call here. three.js would only pay off for a real 3D diorama camera.

---

## 10. Notes for this codebase

These come from a quick read of `app/src/render`, `build` and `geometry`. Verify before acting.

**Already present** (good alignment with this document):

* In-house geometry: marching squares, Felzenszwalb EDT, `sdfFromCoverage`, `nearestSeed`, RDP, Chaikin, Catmull-Rom, resample, self-intersection removal.
* Field layout: R = signed distance, G = flap, B = crease/slit, A = lift.
* Height buffer with height-aware shadows: caster point `q = p + L.xy/L.z·Δh`, mip-blurred coverage penumbra, lift, distance-dependent strength
  falloff, contact AO.
* Print models: photo, inkjet, halftone with dot gain and Nyquist fade, newsprint misregistration, photocopy, riso, posterise.
* Paper surface model: formation, fibres, flecks, crumple, crinkle, glue cockle, show-through, ageing, environment-map gloss, sparkle.
* Finish modes (clean/scan/photo), with scanner DOF and light falloff, vignette, grain and chromatic aberration.

**Candidate refinements, in order of visual payoff:**

1. **Edge UV and per-vertex edge attributes.** Use the feature transform to drive band width, bandSide flips, char width and fuzz from the CPU tool model
   (3.4, 3.6) instead of pure shader noise. This makes the tool simulation and the shading agree, e.g. notches and white band on the same spot.
2. **Kubelka–Munk two-pass compositing for translucent papers** (tissue, vellum, newsprint) instead of `alpha *= 1 − transl` (5.4). Under coloured
   tissue the content should be *tinted*, not faded.
3. **Explicit ambient lobe** (a wide, unoffset, light shadow) in addition to the key shadow and the contact AO (6.3), and the **disk-light penumbra profile**
   (6.2) for narrow penumbrae.
4. **Tool-reachability closing and hole policy** (3.2) if not already in `cut/region.ts`. Kids never cut out holes or finger gaps.
5. **Zine "global photocopy"** of the whole composite in the finish pass (5.5), producing paste-up edge lines.
6. **PNG pHYs = 300 dpi** on export, and tiled export above ~8k px (6.6).
7. **PVA bead normals from the SDF** with a spherical-cap profile, and a wet→dry state (7.2). Fingerprints in glue speculars.
8. **Tape tenting/silvering** where tape crosses a piece edge (7.4). Use the height buffer: tape bridging a step > 0.1 mm.

---

## 11. Small reference snippets

```glsl
// --- AA coverage from a signed distance in mm ---------------------------------------
float covMm(float dMm, float pixMm) { return clamp(dMm / pixMm + 0.5, 0.0, 1.0); }

// --- disk-light penumbra for a straight edge (u = d / w, clamped) -------------------
float diskPenumbra(float d, float w) {
  float u = clamp(d / max(w, 1e-4), -1.0, 1.0);
  return 0.5 + (u * sqrt(1.0 - u * u) + asin(u)) / 3.14159265;
}

// --- Euclidean halftone dot (cell coords in [-1,1]) ---------------------------------
float euclidSpot(vec2 c) {
  vec2 a = abs(c);
  return (a.x + a.y <= 1.0) ? 1.0 - 0.5 * dot(c, c)
                            : 0.5 * (dot(1.0 - a, 1.0 - a));
}
uniform sampler2D u_spotLUT;   // 256x1 R16F: threshold t such that area(s > t) == cov (see 5.5)
float halftone(vec2 pmm, float cellMm, float angleRad, float cov, float pixMm) {
  mat2 R = mat2(cos(angleRad), -sin(angleRad), sin(angleRad), cos(angleRad));
  vec2 g = R * pmm / cellMm;
  vec2 c = 2.0 * fract(g) - 1.0;
  float s = euclidSpot(c), t = texture(u_spotLUT, vec2(cov, 0.5)).r;
  float aa = max(fwidth(s), 1e-4);
  float dotv = smoothstep(t - aa, t + aa, s);
  return mix(dotv, cov, smoothstep(0.28, 0.5, pixMm / cellMm));   // Nyquist fade
}

// --- TVI (physical dot gain) and Yule–Nielsen (optical) ------------------------------
float tvi(float a, float g) { return clamp(a + g * 4.0 * a * (1.0 - a), 0.0, 1.0); }
vec3  yuleNielsen(vec3 Rink, vec3 Rpaper, float a, float n) {
  return pow(a * pow(Rink, vec3(1.0 / n)) + (1.0 - a) * pow(Rpaper, vec3(1.0 / n)), vec3(n));
}

// --- Kubelka–Munk two-layer composite (paper R1,T1 over background Rb) ---------------
vec3 kmOver(vec3 R1, vec3 T1, vec3 Rb) { return R1 + T1 * T1 * Rb / (1.0 - R1 * Rb); }

// --- Worley crumple height (F2-F1 ridges), multi-octave ------------------------------
float crumpleH(vec2 pmm, float cellMm) {
  float h = 0.0, amp = 1.0;
  for (int o = 0; o < 3; o++) {
    vec2 f = worleyF1F2(pmm / cellMm);       // returns (F1, F2)
    h += amp * (f.y - f.x);
    pmm *= 2.03; amp *= 0.45;
  }
  return h;
}
```

---

## 12. Sources

**Paper craft renderers / games**

* Tearaway GDC 2013 talk (Rex Crowle), on building a world that can be printed out and rebuilt in paper: https://gdcvault.com/play/1017845/contactUs
* "Unfolding story: the making of Tearaway". The engine simulates *the process* of cutting flat sheets, cutting holes and folding: https://www.pocketgamer.biz/unfolding-story-the-making-of-tearaway/
* Yoshi's Crafted World graphics analysis (UE4; DOF and material realism): https://nintendosoup.com/a-graphics-analysis-yoshis-crafted-world-technical/amp , https://nintendowire.com/news/2019/02/18/digital-foundry-unravels-yoshis-crafted-world-demo/
* 3D paper material recipe (fibre height map, formation, torn-edge mask, translucency): https://www.skills.sh/mengto/skills/3d-paper-material

**Tearing, cutting, edges**

* Lejemble et al., Interactive procedural simulation of paper tearing with sound (MIG 2015): https://manteapi.github.io/pages/publications/tearing_MIG2015/index.html , https://core.ac.uk/download/49462447.pdf
* Schreck, Rohmer, Hahmann, Interactive Paper Tearing (CGF 2017): https://diglib.eg.org/handle/10.1111/cgf13110
* Shinozaki et al., tearing with anisotropic fibre structure: https://fj.ics.keio.ac.jp/publication/en/archives/811
* Torn-paper craft technique (white edge shows when tearing toward you; grain direction): https://thegraphicsfairy.com/paper-craft-techniques-paper-tearing , https://www.favecrafts.com/Techniques/Paper-Tearing , https://www.bellaonline.com/article.asp?id=7760
* Deckle edge: https://en.wikipedia.org/wiki/Deckle_edge , https://www.paperslurry.com/2015/12/30/the-real-deckle-edge-in-handmade-paper-animated-gif
* Fibre-end damage, scissor vs knife vs tear (SEM): https://ojp.gov/ncjrs/virtual-library/abstracts/distinguishing-cause-textile-fiber-damage-using-scanning-electron
* Paper-mosaic NPR with torn-paper expression (KoreaScience 2002): https://www.koreascience.or.kr/article/JAKO200211920915054.page
* Xu & Kaplan, digital paper-cut designs: https://cs.uwaterloo.ca/~csk/publications/Papers/xu_kaplan_mi_2007.pdf
* [mem] Kertész, Horváth, Weber, "Self-affine rupture lines in paper sheets", Fractals 1993 (roughness exponent ≈ 0.6–0.7).

**Burning**

* Burned book paper, char→yellow→white gradient and heterogeneous shrinkage (Sci. Rep. 2018): https://www.nature.com/articles/s41598-018-30424-7.pdf
* Manufacturing heat-damaged papers (Cellulose 2022): https://link.springer.com/10.1007/s10570-022-04657-9
* Burn-dissolve shader structure: https://godotshaders.com/shader/2d-dissolve-with-burn-edge/ , https://mirzabeig.substack.com/p/unity-tutorial-dissolve-shader-part-2 , https://deepspacebanana.github.io/blog/shader/art/unreal%20engine/Flowmapped-Burn-Shader

**Distance fields, contours, shadows**

* Felzenszwalb & Huttenlocher, Distance Transforms of Sampled Functions: https://cs.brown.edu/people/pfelzens/papers/dt.pdf , https://zesty2.cs.uchicago.edu/articles/v008a019/v008a019.pdf
* Jump flooding: https://en.wikipedia.org/wiki/Jump_flooding_algorithm , https://blog.demofox.org/2016/02/29/fast-voronoi-diagrams-and-distance-dield-textures-on-the-gpu-with-the-jump-flooding-algorithm/ , https://observablehq.com/@rreusser/jump-flood-algorithm-for-buffering-raster-images , https://bgolus.medium.com/the-quest-for-very-wide-outlines-ba82ed442cd9 , https://discourse.threejs.org/t/demo-realtime-sdf-effects-with-the-jump-flood-algorithm/88012
* RTSDF, real-time SDFs for soft shadows: https://arxiv.org/pdf/2210.04449
* Inigo Quilez, soft shadows in raymarched SDFs: https://iquilezles.org/articles/rmshadows
* Red Blob Games, distance-field effects (bevel from SDF gradient, outlines, glow/shadow): https://www.redblobgames.com/x/2404-distance-field-effects/
* 2D soft shadows: https://slembcke.github.io/SuperFastSoftShadows
* Soft shadows on height fields (MSR): https://www.microsoft.com/en-us/research/?p=153239

**Paper optics, print, gloss**

* Gustavson WebGL shader tutorial (halftone, aastep, angles 15/75/0/45): https://itn-web.it.liu.se/~stegu76/webglshadertutorial/shadertutorial.html ; procedural patterns: https://computer-graphics.se/TNM084/Files/procedural_patterns.pdf
* Maxime Heckel, Shades of Halftone (CMYK separation, sqrt radius, fwidth AA, cell-centre sampling): https://blog.maximeheckel.com/posts/shades-of-halftone/
* paper.design CMYK halftone shader: https://paper.design/blog/retro-print-cmyk-halftone-shader ; glsl-halftone: https://www.npmjs.com/package/glsl-halftone
* Lines per inch: https://en.wikipedia.org/wiki/Lines_per_inch ; dot gain: https://en.wikipedia.org/wiki/Dot_gain ; X-Rite density guide: https://www.xrite.com/documents/literature/en/L7-093_Understand_Dens_en.pdf ; newsprint dot gain vs screen ruling (RIT): https://repository.rit.edu/theses/6516
* Yule–Nielsen: https://www.stevenabbott.co.uk/practical-coatings/Yule-Nielsen.php , https://lspwww.epfl.ch/publications/colour/idnfftynmsnm_10.pdf
* Paper white CIELAB (ISO 12647-2 table; OBA papers): https://www.slideshare.net/LucLANAT/iarigai-kolseth-lanat-savborg-printing-bythenumbers-stockholm-2009-paper , https://color.org/events/colorimetry/LANAT_Leeds_workshop_2013_0704.pdf
* Paper thickness vs grammage: https://www.bachelorprint.com/printing-guide/printer-paper/paper-weight/paper-thickness , https://en.wikipedia.org/wiki/Grammage
* Gloss classes of coated paper: https://www.printing.org/content/2018/03/07/what-are-the-gloss-values-for-the-different-finishes-of-coated-paper ; TAPPI T480 (75° gloss): https://chromachecker.com/manuals/en/show/tappi_t_480
* Wet paper translucency (refractive-index matching, scattering): https://hal.univ-grenoble-alpes.fr/hal-03370965v1/document , https://www.physicsforums.com/threads/why-does-wet-paper-allow-more-light-to-pass-through.576509/
* GIMP Photocopy filter: https://docs.gimp.org/2.6/en/plug-in-photocopy.html
* [mem] Kubelka–Munk (1931/1948) two-flux model; Schlick Fresnel (1994); Walter et al. GGX (2007); Oren–Nayar (1994).

**Deformation**

* Worley, A Cellular Texture Basis Function: https://cedric.cnam.fr/~cubaud/PROCEDURAL/worley.pdf ; crumple bump tutorial: https://marlam.de/path-tracing/tutorial-09.pdf ; crease normal maps (Parilov et al.): https://cs.nyu.edu/media/publications/TR2005-872.pdf
* Cockling: Kajanto 1993: https://bioresources.cnr.ncsu.edu/wp-content/uploads/2020/02/1993.1.237.pdf ; Nam et al. 2022: https://bioresources.cnr.ncsu.edu/wp-content/uploads/2024/05/frc.2022.1.441.pdf

**Glue and tape**

* PVA drying and finish: https://diy.bostik.com/en-UK/ideas-and-inspiration/pva-glue-explained-uses-drying-time-and-finishes
* Masking tape crepe backing: https://www.shurtape.com/tape-university/building-construction/masking-tape-standard-vs-fine-structured-crepe-paper-backing/
* Tape shader (RenderMan): https://people.eecs.berkeley.edu/~jfc/cs184f98/labs/proj2/cm/tape.sl ; Autodesk Standard Surface (layered dielectrics): https://www.github.com/Autodesk/standard-surface/blob/master/index.html

**Photographic finishing**

* Contact image sensor (DOF): https://en.wikipedia.org/wiki/Contact_image_sensor ; scanning tips: https://scantips.com/chap3c.html ; scanography: https://expertphotography.com/scanography-photos
* Film grain: https://github.com/mattdesl/glsl-film-grain , https://docs.unity3d.com/Packages/com.unity.postprocessing@3.4/manual/Grain.html
* [mem] Foi et al. 2008, Poisson–Gaussian sensor noise; Mitchell Charity / Tanner Helland blackbody RGB tables; Winitzki erf approximation.

**Noise and libraries**

* psrdnoise (Gustavson & McEwan, JCGT 2022, MIT): https://jcgt.org/published/0011/01/02/paper-lowres.pdf ; webgl-noise (McEwan et al.): https://arxiv.org/pdf/1204.1461
* [mem] Mikkelsen, Practical Real-Time Hex-Tiling (JCGT 2022); Lagae et al., Procedural Noise using Sparse Gabor Convolution (SIGGRAPH 2009).
* clipper2-ts: https://cdn.jsdelivr.net/npm/clipper2-ts@2.0.1-17/README.md ; @countertype/clipper2-ts: https://cdn.jsdelivr.net/npm/@countertype/clipper2-ts@1.5.4-3.9a869ba/README.md ; clipper2-js: https://npmjs.com/package/clipper2-js ; clipper2-wasm: https://www.jsdelivr.com/package/npm/clipper2-wasm ; js-angusj-clipper: https://github.com/xaviergonz/js-angusj-clipper
* polyclip-ts: https://www.npmjs.com/package/polyclip-ts ; polygon-clipping: https://npmjs.com/package/polygon-clipping
* marchingsquares (AGPL-3.0): https://npmjs.com/package/marchingsquares ; potrace (GPL-2.0): https://www.npmjs.com/package/potrace ; ts-potrace: https://npmjs.com/package/ts-potrace
* @thi.ng/distance-transform: https://www.npmjs.com/package/@thi.ng/distance-transform ; distance-transform (scijs): https://www.npmjs.com/package/distance-transform
* simplex-noise: https://www.npmjs.com/package/simplex-noise ; lygia licence: https://www.npmjs.com/package/lygia
* WebGL lib size comparison (twgl vs regl): https://awesome.ecosyste.ms/projects/github.com%2Fjsulpis%2Fwebgl-libs-comparison ; picogl: https://npmjs.com/package/picogl

---

### Open questions for the user (non-blocking; defaults chosen above)

1. **Export target**: 1500×2100 (5×7 in at 300 dpi) only, or also A5/A6 and 2× "print shop" resolution? This decides the tiling and supersampling defaults.
2. **Halftone visibility**: physically correct LPI (invisible at 300 dpi, visible when zoomed) vs an artistic coarse LPI for magazine and newspaper cut-outs
   by default? Current default: physical, with a "pop-art dots" option.
3. **Torn white band**: random side flips (realistic), or always show the band (more readable, the classic collage look)?
4. **Licensing**: is this purely personal? If so `lygia` is usable. Otherwise keep to MIT/BSD/BSL dependencies.
