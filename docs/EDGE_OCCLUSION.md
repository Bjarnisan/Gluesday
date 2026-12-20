# Edge occlusion: the soft shadow where one piece lies on another

Status: design only (19 Dec). Nothing in `app/src` has been changed. Ledger rows: RND-151, RND-152, RND-153 (owner request U067), refinements and new rows in section 11. Owner request, verbatim: "I think you should add Ambient Occlusion for the transitions. it would basically be a slight shadow around all cutouts that are on top of another cutout and depends a bit on thickness and stuff. I think that will help with realism since the edge around the pieces isn't quite realistic".

Image labels used below: REAL = a photograph or scan from `references/`; RENDERED = our renderer. Realism is calibrated on REAL plain-paper photos only. REAL numbers come from a measurement pass on 18 photographs and one flatbed scan (design notes, not in repo); RENDERED numbers from a measurement pass on our renderer (design notes, not in repo). This design lane looked at no new images; its own numbers are computed from the formulas below (a half-plane disc-coverage profile, the same quantity the shader samples).

## 0. The design in ten lines

1. The new term is a height-aware, ambient-light occlusion on the RECEIVING sheet, drawn by the existing shadow pass (`SHADOW_FS`) for every piece, against whatever is below it (card, another piece, tape). It REPLACES the current AO block in `shadow.ts` (lines 123-126 and 137). The cast shadow is untouched.
2. Step height `h` (mm) = the piece's top minus the receiver's top from the height buffer, plus local lift. That is already computed as `dh2` in the shader: no new input.
3. Width law: `R = clamp(0.50 + 1.10 * sqrt(h + 0.08), 0.50, 2.00)` mm. Strength law: `O0 = (1 - exp(-h/0.30)) * (1 - exp(-h/0.05))`, 0 at `h = 0`, 1 for boards. Both rise with `h` and never fall.
4. Shape: one disc-filtered coverage sample (the existing `covAt`, same call site count as today), its centre shifted toward the key light by `0.45..0.60 R`, then `pow(min(2c,1.5)/1.5, 1.3)`. Under soft or overhead light the shift fades to zero (all-round ring); under a hard low key it is one-sided (shadow side about 3x wider and deeper than the lit side).
5. It darkens only the AMBIENT share of the light: `f = 1 - cast - (1 - sTint) * ao`. This is the rule that prevents double counting with the cast shadow, and it is RND-065's rule ("AO acts only on the ambient share").
6. It no longer reads `style.shadowStrength`. It has its own project setting, "Edge shadow", in the Render tab, Paper section (stored as `finish.edgeOcclusion`, 0 to 2, 1 = calibrated to REAL photos, 0 = off and the shader skips it). Interface level `all`.
7. Style presets: Cut & Glue 0.85 (subtle), 2.5D 1.25 (stronger), Cartoon 0.6, others 0.8 to 1.1. The maker's skill never scales it. The dead capture slider `render.occlusion` ("Ambient occlusion") is removed.
8. Default numbers (Cut & Glue, daylight window, printer on cardstock, this term alone): shadow side 0.908 at 0.1 mm, 0.957 at 0.5 mm, 1.0 by 1.5 mm; lit side 0.958 at 0.1 mm, 0.991 at 0.5 mm. Cardstock on card: 0.814 / 0.896 shadow side. Today: 0.938 at 0.1 mm and 0.994 at 0.3 mm.
9. Reach is at most 3.2 mm on the shadow side (inside the 3.5 mm tile apron), so viewport and export agree and no apron change is needed.
10. Cost: no new texture tap, one `covAt` call as today, about 35 ALU operations more; render-shadow compile estimated 49 to 52 ms against the 70 ms ledger. The default look of every card with a piece on it changes once; the identity baseline is re-recorded once (section 7).

## 1. What the real photos say (REAL)

All of this is from the measurement pass on REAL photographs; values are luminance relative to open paper far from the edge (1.00 = open paper). Millimetres rest on an assumed pixel scale (A4 board 0.13 mm/px, 5x3 in cards 0.2 mm/px, studio stack 0.15 mm/px) and are low to medium confidence; scale-free ratios are better.

| Finding | Numbers | Confidence |
|---|---|---|
| Nearly all visible occlusion is a one-sided soft shadow on the side away from the light | Lit-side edges 0.99 to 1.06 (two coloured-stack edges, the cream sheet in the kraft collage 1.00, scanner bright halo +15 to +20 %) | medium-high |
| The all-round, thickness-only part of one glued thin sheet is tiny | 3 to 6 % darker over 1 to 2 px (0.1 to 0.3 mm); the snowman card scarf shows about 5 % | medium (scale estimated) |
| Depth at the foot on the shadow side | 0.03 to 0.13 of open paper in 8 of 11 usable cases (median about 0.07) under softbox, window or sun; scanner 0.75 to 0.80; on-axis flash and very diffuse light 0.94 to 1.0 | medium-high |
| Width on the shadow side for thin glued or loose paper (t 0.1 to 0.3 mm) | 50 % recovery at 5 to 10 t (0.8 to 2 mm), 90 % recovery at 10 to 20 t (2 to 3.5 mm) | low-medium |
| Shape, scale-free | d25 : d50 : d75 : d90 = 0.6 : 1 : 1.5-1.8 : 2.0-2.8; d90/d50 median 1.9 (range 1.5 to 2.8): steep foot, slow tail | medium |
| Thick or stacked pieces | three stacked cards: plateau about 8 x the stack thickness; chipboard 1.5 to 2 mm and foam 2 to 3 mm under hard sun: hard umbra 3 to 6 mm, penumbra 3 to 5 px, floor 0.03 to 0.10; glued-flat cardstock in hard sun: 1 to 2 px only | medium |
| Colour | Multiplicative: relative depth similar on white, kraft, red, blue (0.02 to 0.10); the shadow side drifts toward the receiver's own hue and a little more saturated (G fraction 0.34 to 0.42-0.50 on pale cards) | low |
| Lit cut wall | A 1 to 2 px bright line on the lit side (+10 to +34 %), a 1 px dark hairline on the shadow side | medium-low |
| Kinds of light | Glued flat, neat, diffuse or flash: nearly nothing (at most 5 %); hand-glued, soft window light: hairline plus a 1 to 2 mm soft tail; loose or lifted: 3 mm and more | medium |

Unmeasurable and open: no REAL photo is lit by a pure symmetric dome, so the ambient-only profile is not isolated; the pixel scale is not calibrated (no ruler in frame); whether the 1 to 2 mm tail on glued edges is real edge lift (0.1 to 0.3 mm) or the key light's penumbra cannot be told apart. This design therefore uses the physics for the split (ambient share gets the new term, key light gets the cast shadow) and the photos for ranges (bands in section 8), not for single "right" numbers.

## 2. What we have and why it reads wrong (RENDERED)

RENDERED measurements, export scale 4 (0.021 mm per px), straight cuts, a printer-paper piece on cardstock unless stated:

| Case | Shadow side (right edge) | Lit side (left edge) |
|---|---|---|
| Cut & Glue, daylight window | 0.938 at 0.1 mm, 0.979 at 0.2, 0.994 at 0.3, 1.000 at 1 mm: a 6 % line 0.15 mm wide | 1.001, then +0.8 %: no darkening |
| Cut & Glue, Christmas evening | 0.835 at 0.1, 0.924 at 0.2, 0.979 at 0.3 mm: 17 % line 0.25 mm wide | 1.003 |
| 1.8 mm board on card | 0.758 at 0.1 mm, 0.885 at 0.5, 1.000 at 1 mm | not measured |
| 2.5D (6 mm per layer) | plateau 0.70 to 1 mm, 0.87 at 3 mm, no darker foot | 0.955 at 0.1 mm (grey halo, 4.5 %, 2 mm wide) |

Why it looks wrong, in order of effect:

- The thin pieces get at most a 2 to 6 % line 0.15 to 0.3 mm wide. At zoom 1 it is below one pixel. The step has no cue, so the piece reads as printed on, not stacked. This is the owner's complaint.
- The AO term (`shadow.ts:124-125, 137`): radius `0.12 + 0.45 dh` mm, strength `(1 - exp(-dh/0.35)) * 0.32 * shadowStrength`. For a 0.14 mm sheet that is 2.6 % at a 0.18 mm radius. The `1 - exp(-dh/0.35)` gate removes 75 % of it exactly for thin paper, where the owner wants it.
- It is tied to `style.shadowStrength`: Cut & Glue 0.5, 2.5D 0.95, shadows off means AO off.
- It is omnidirectional with no light awareness; in 2.5D it is a grey 2 mm halo on the lit side, which REAL photos do not show (RND-066).
- It acts on all light, not on the ambient share, so a hard key light gets the same AO as a soft one.
- The profile is a feathered plateau, not a crevice with a foot and a tail.
- Receiver and glue are unknown to it (only height).

Also on record: `RenderCapture.occlusion` ("Ambient occlusion", "Soft contact shadows where pieces meet") exists in the model (`model/types.ts:612`), the capture defaults (`model/capture.ts:89,127-129,505`) and the Render capture UI (`captureUi.ts:228,643`, `thumbFx.ts:114`) and no shader reads it.

## 3. The model

### 3.1 Which quantity is the step height

Per receiver pixel, as in the shader today:

```
hr  = height buffer at the pixel (mm; card = cardThick, table = 0, earlier pieces, tape tents, glue write their height)
top = cardThick + base + elevation + piece elevation + thickness      (u_casterH; Renderer.drawPiece)
dh  = top - hr                                                      (discard if dh <= 0.005: nothing underneath to shade)
h   = dh2 = dh + lift                                               (lift = liftAt(...) * LIFT_MM, already in the shader)
E0 = 0.08 mm                                                         (edge standoff: hand-glued edges are not on the surface)
```

E0 enters ONLY the width law, as the `+ 0.08` under the square root in `R(h)` (section 3.2). The strength law `O0` and every gate that says "step height" use `h` WITHOUT E0 (the O0 column of the table below was computed that way). So `E0 = 0` shortens `R` by about 0.1 mm for a printer sheet and leaves `O0` alone; it does not make a thin ring vanish (review note, lane E).

Contributions to `h`, per paper (thickness from `model/papers.ts`; the style's depthScale adds `elevation * depthScale`, Cut & Glue 0.0375 mm per layer):

| Upper piece on the card | thickness | + elevation | h (mm) |
|---|---|---|---|
| tissue | 0.03 | 0.0375 | 0.068 |
| printer | 0.10 | 0.0375 | 0.138 |
| kraft | 0.15 | 0.0375 | 0.188 |
| cardstock | 0.30 | 0.0375 | 0.338 |
| watercolour | 0.45 | 0.0375 | 0.488 |
| printer on foam pads (+1.0 mm) | 0.10 | 1.0375 | 1.138 |
| cardboard | 1.80 | 0.0375 | 1.838 |
| 2.5D piece (depthScale 3, 3 mm layer + 3 mm foam) | 0.10 | about 6 | about 6.1 |

`E0` stands for what is not in the height buffer today: the edge of a hand-glued sheet stands 0.05 to 0.2 mm off the receiver. When GLU-009 lands, glued pieces drop from the style elevation (0.0375 mm per layer in Cut & Glue) to the dry glue-film height (0.003 to 0.01 mm), so `h` falls by about 0.03 mm (printer 0.138 to about 0.108, cardstock 0.338 to about 0.308) and `R` and `O0` fall with it; that is a calibration event (re-run section 8 G6 and G13), not something `E0` can absorb.

Receiver = whatever is below at that pixel: card, an earlier piece, a tape tent, a glue bead. A piece lying on tape sees a taller receiver, so `h` is smaller and the ring is weaker, with no special case.

Stacking: each step is evaluated by the piece that makes it, against the height buffer at that moment. C on B on A on the card gives C's ring on B (with `h` = C's thickness), B's ring on A, A's ring on the card. Where C overhangs B's edge onto A, the receiver is lower and `h` is larger (the sum of the two thicknesses): a deeper, wider ring at the overhang, as in a real stack. The rings multiply where they overlap.

### 3.2 Width and strength laws (pure functions of h)

```
R(h)  = clamp(0.50 + 1.10 * sqrt(h + 0.08), 0.50, 2.00)               mm, disc radius of the filter
O0(h) = 1.0 * (1 - exp(-h / 0.30)) * (1 - exp(-h / 0.05))              0..1, peak occlusion of the ambient share
```

| Paper | h (mm) | R (mm) | O0 |
|---|---|---|---|
| tissue | 0.068 | 0.92 | 0.15 |
| printer | 0.138 | 1.01 | 0.34 |
| kraft | 0.188 | 1.07 | 0.45 |
| cardstock | 0.338 | 1.21 | 0.67 |
| watercolour | 0.488 | 1.33 | 0.80 |
| printer on foam | 1.138 | 1.71 | 0.98 |
| cardboard, 2.5D | 1.84 and up | 2.00 | 1.00 |

Both are monotone non-decreasing in `h` (checked numerically from 0.01 to 8 mm), zero strength at `h = 0`, and capped (a tall step is not infinitely wide). The second factor of `O0`, `(1 - exp(-h/0.05))`, makes the ring vanish smoothly when the step goes to zero instead of switching off at the 0.005 mm discard.

The constants were chosen so that the profile shape matches the REAL scale-free ratios (below) and the ring is clearly visible, but slight, on the default thin papers. They are starting values with a calibration step (section 9, B3), not final.

### 3.3 Falloff shape and sidedness

One disc-filtered coverage sample, the existing 12-tap golden-angle filter `covAt`, with the centre shifted toward the key light:

```
tau   = sDir(0, pmm, hr) / u_pxPerMm       the key's horizontal reach per mm of height (= 1/tan(elevation) for a distant light; 0 for an overhead light)
tl    = length(tau);  dir = tau / max(tl, 1e-4)         (guard: an overhead light or a lamp straight above the pixel gives tl = 0; an unguarded divide is NaN and a NaN covAt centre draws garbage)
soft  = clamp((u_sPar[0].x - 0.06) / 0.26, 0, 1)        the rig's softness 0..1 (par.x = 0.06 + 0.26 * softness)
shift = (0.45 + 0.15 * R / 2.0) * (1 - 0.55 * soft) * min(tl, 1) * R     mm
c     = covAt(v_canvas + dir * shift * u_pxPerMm, R * u_pxPerMm)         0..1; 0.5 at the edge when shift = 0
n     = min(2 c, 1.5) / 1.5
ao    = min(O0(h) * pow(n, 1.3) * K, AO_CAP)            K = effective setting (section 5), AO_CAP = 0.9
```

`AO_CAP` is a review addition. K reaches 2 at the slider's `Deep` end and the combine of 3.7 subtracts `(1 - sTint) * ao`; with `ao` up to 2 and an ambient share above 0.5 that is below zero, `clamp(f, 0, 1)` turns it into pure black, which is exactly the dark outline the owner rules out. With the cap the ambient is never fully removed by this term (the cast shadow alone can still make black, as in the REAL photos). The cap clips the flat top of the profile (where `n` is 1) on foam and board once `K * O0` exceeds 0.9 (K from about 0.9; 2.5D at 1.25 is clipped to 0.9 there, a soft plateau, not an outline), on cardstock only for K above about 1.35, and never on printer, kraft or tissue below K = 2. Section 3.3's tables are the uncapped values; the profile tests (G6, G10) must compare the capped ones.

Why this shape:

- A pixel on the shadow side (away from the light) moves its disc toward the piece: more coverage, darker, wider. A pixel on the lit side moves away: less coverage, narrower. No outward normal is needed, and one `covAt` call is enough.
- Under an overhead or very soft light the shift goes to 0 and the ring is symmetric all round (the owner's "around all cutouts"). Under a hard low key it is one-sided, as the REAL photos are.
- `pow(., 1.3)` makes the near-edge drop steeper than the far tail (steep foot, slow tail). Resulting d90/d50 = 2.0 to 2.1 for printer, cardstock and cardboard (REAL range 1.5 to 2.8, median 1.9).
- The result is a smooth, monotone function of distance from the edge: no blur of the picture, no halo, no dark outline. There is no zero-width line.
- Largest reach on the shadow side: `R + shift = 2.00 + 1.20 = 3.20` mm.

Profiles of this term alone, as a multiplicative factor on open paper (1.0 = no darkening), computed from the formulas (distance from the edge in mm, outward):

Default Cut & Glue light (daylight window: softness 0.8, key elevation 55 deg so `min(tl,1) = 0.70`, ambient share A = 0.45, preset K = 0.85). Review check: `computeLight` on the demo card (Cut & Glue) returns `shadow.tint` = 0.571 / 0.578 / 0.587 and `par.x` = 0.268, so the real ambient share `1 - sTint` is 0.41 to 0.43 and softness is 0.8: the table's A is about 5 % high, and every darkening below is about 5 % too strong (printer 0.908 becomes about 0.914). It is a rounding, not an error, and G10 must read the live `sTint`, not a constant:

| Paper | side | 0.05 | 0.1 | 0.2 | 0.3 | 0.5 | 0.75 | 1.0 | 1.5 |
|---|---|---|---|---|---|---|---|---|---|
| printer | shadow | 0.902 | 0.908 | 0.921 | 0.934 | 0.957 | 0.980 | 0.995 | 1 |
| printer | lit | 0.953 | 0.958 | 0.968 | 0.977 | 0.991 | 1 | 1 | 1 |
| kraft | shadow | 0.870 | 0.878 | 0.894 | 0.910 | 0.939 | 0.969 | 0.990 | 1 |
| cardstock | shadow | 0.804 | 0.814 | 0.836 | 0.857 | 0.896 | 0.939 | 0.972 | 1 |
| cardstock | lit | 0.908 | 0.916 | 0.933 | 0.948 | 0.974 | 0.994 | 1 | 1 |
| printer on foam | shadow | 0.705 | 0.716 | 0.738 | 0.760 | 0.803 | 0.852 | 0.897 | 0.966 |
| cardboard | shadow | 0.694 | 0.704 | 0.723 | 0.742 | 0.780 | 0.825 | 0.867 | 0.937 |
| tissue | shadow | 0.958 | 0.961 | 0.967 | 0.973 | 0.983 | 0.994 | 0.999 | 1 |

Christmas evening lamp (softness 0.45, `min(tl,1) = 1`, ambient share A = 0.25, K = 0.85): printer shadow 0.931 / 0.935 / 0.942 / 0.950 / 0.964 at 0.05 / 0.1 / 0.2 / 0.3 / 0.5 mm, lit 0.985 to 0.999; cardstock shadow 0.862 at 0.05 mm, 0.916 at 0.5 mm; printer on foam shadow 0.792 at 0.05 mm, 0.848 at 0.5 mm. (With A this small, the darkness there is mostly the cast shadow, which is physically right: a warm lamp in a dark room leaves little ambient to occlude.)

With A = 0.5, K = 1 and a hard side light (`soft = 0.4`, `tl = 1`): shadow-side foot 0.83 printer, 0.78 kraft, 0.66 cardstock, 0.51 foam, 0.50 board; d50 0.52 / 0.55 / 0.63 / 0.94 / 1.13 mm; d90 (10 % left) 1.06 / 1.12 / 1.28 / 1.86 / 2.2 mm; lit-side foot 0.96 / 0.95 / 0.93 / 0.90 / 0.91 with reach 0.43 to 0.76 mm.

These are the AO term only. The cast shadow adds on the shadow side (it is the main source of the long tail). Totals are measured in the calibration step against the bands in section 8; section 8 gives the targets.

### 3.4 One-sided versus all-round

| Light | `tl` | `soft` | What shows |
|---|---|---|---|
| Overhead, dome, light tent, on-axis flash | about 0 | any | symmetric ring (flash: A is small, so almost nothing, as REAL) |
| Daylight window (Cut & Glue default) | 0.70 | 0.8 | nearly symmetric: shift = 0.2 R; shadow side about 1.5 x the lit side |
| Studio / softbox at 55 deg | 0.70 | 0.6 to 0.75 | mildly one-sided |
| Christmas lamp, 42 deg | 1.0 | 0.45 | strongly one-sided: lit-side foot 0.985, lit reach about 0.3 mm |
| Hard sun | 1.0 | 0.0 | one-sided (shadow side 3 x), A small so the cast shadow dominates |

RND-066 ("lit side not darkened") is refined to: lit side at least 0.99 of open paper from 0.8 mm for sheets up to 0.5 mm thick, and at least 0.97 at 1 mm for foam and board; with a hard key (`soft <= 0.3`) at least 0.99 from 0.5 mm. Under soft light a small symmetric ring is the physics and the owner's request, and REAL stack photos show a 1 to 2 px lit-side hairline (3 to 6 %); our lit-side foot is 0.95 to 0.98 for thin papers.

### 3.5 Receiver colour and bounce

Version 1: multiplicative and neutral. `f` multiplies the receiver's colour in linear light, so a red receiver stays red and a navy receiver hides the ring (as REAL: depth is similar in relative terms on every receiver, visibility scales with the receiver's luminance). The ambient share is per channel (`1 - sTint`), which gives a warm lamp a slightly cooler ring automatically.

Deferred: the REAL drift to a more saturated receiver hue (low confidence, 8-bit floors) and caster-colour bounce (RND-066, R-07: one coarse `u_albedo` tap, `kb` about 0.6). Both fit the same slot later: `f += kb * bounceColour * ao`. They are not in version 1 because the albedo texture holds the sheet's pixels, not an outside-the-edge average, and a wrong colour would be worse than none.

### 3.6 At the card, lifted edges, translucent paper, tape, glue, lettering, desk

- Card (the lowest sheet): the card is the receiver with `hr = cardThick`; the same law. With the table shown (`u_clip.z = 1`, `Renderer.ts:1494`) pixels beyond the card edge get `ao = 0` (the existing `u_clip` rule, kept): an overhang is trimmed flush with the card. With the table off `u_clip.z = 0`, the rule is inactive and the frame is the card, so there is nothing beyond it to shade; G2's "beyond the card edge" case is therefore a table-on case.
- Desk or table: not touched. `desk.ts` is the only owner of the card-on-table occlusion (AO band 0.6 to 2 mm, contact line 0.15 to 0.3 mm). The new term never runs on the table surface, so nothing is counted twice there.
- Lifted or curled edges: lift enters through `h = dh + lift` (the field the cast shadow already uses). A curl of 1 mm gives `R = 1.55`, `O0 = 0.97` at that spot: a deeper, wider ring, which is correct (REAL: loose or lifted pieces 3 mm and more, with the cast shadow). The skill of the maker does not scale the setting; it matters only because it moves the geometry (the lift field), exactly as it does for the cast shadow today.
- Translucent paper (tissue, vellum, newsprint with `u_transmit`): inside its own footprint the ring is cancelled by the existing `own` factor (`ao *= 1 - own`); outside, the ring is scaled by `(1 - u_Tw)`, the sheet's diffuse transmittance, because ambient light passes through it. Tissue (h 0.068) gives 0.96 at 0.05 mm, a faint ring, which is right.
- **Amended 19 Dec (owner request U069, "the tape also needs edge shadow"): tape strips DO get the ring, with strength from a thickness-by-kind table; see docs/EDGE_FIBRES.md section on the tape ring (RND-154 to RND-157). Glue beads still get none.** Original text: Tape and glue layers: no shadow pass and no ring, as today (a clear tape edge is a specular line, not occlusion). They write height, so a piece on top of tape sees a taller receiver and a weaker ring. Tape corners and hot glue beads keep their own AO (`glue/hotGlueShader.ts:143`) for their own contact with the card; a piece's ring never draws on top of a glue bead's own AO because the bead's height raises the receiver.
- Lettering: cut-out lettering layers are pieces and use the same pass. In tight counters and between close letters the disc coverage rises and the gap darkens, which is the correct crevice effect.
- Lit cut wall and edge lip: the 1 to 2 px bright line on the lit side and dark hairline on the shadow side are the piece's own edge (the bevel in `PIECE_FS`), not part of this work. `PIECE_FS` is frozen by the compile ledger (NFR-093).

### 3.7 Interplay with the cast shadow and AO that exist: exact rule

Today's code (`shadow.ts:135-137`):

```
rem = u_sTint[0] * (s * u_strength * fillIn);   f = 1 - rem * (1 - Tq);   f *= 1 - ao * mix(0.32, 0.22, ...);
```

New code, one line replaces two:

```
vec3 amb = vec3(1.0) - u_sTint[0];            // the ambient share of the light, per channel (key share = sTint)
vec3 f   = vec3(1.0) - rem * (1.0 - Tq) - amb * ao;
```

The rule: the direct light is removed only by the cast shadow (`rem`), and only the ambient share is removed by occlusion (`amb * ao`). Where the cast shadow is full and the ambient is fully occluded the result is 0 (`1 - D - (1 - D)`), where only one acts it is exactly that one, and where `ao = 0` the expression equals today's `f` bit for bit (same operations). Nothing is counted twice, because the two terms act on disjoint shares of the light.

Decision: REPLACE, not extend and not add next to the old block. The old AO block, its `u_aoStrength` uniform and its coupling to `style.shadowStrength` go. RND-065 (crevice depth from the rig; AO on the ambient share), RND-066 (lit side, one-sided AO), RND-067 (recovery with no hard outer edge: the AO tail provides its soft part), RND-068 (glued flat pieces cast almost no shadow: the ring is what remains visible for them) and GLU-065 (contact shadow at a foot) get this as their AO half; their direct-shadow halves (umbra from physics, penumbra floor 0.04 mm, R-02) are untouched and stay planned. The first-pass-only rule (`u_aoStrength = 0` for later light slots) becomes `u_edgeK = 0` for later slots.

## 4. Where it runs

### 4.1 Shader (`app/src/render/shaders/shadow.ts`)

- Replace lines 123-126 (the AO block) with the code of 3.2 and 3.3, keeping the `u_clip` zeroing and the `u_transmit` own-cancel; add `ao *= 1.0 - u_Tw;` before the combine; replace line 137 with the `amb * ao` combine of 3.7.
- New uniform `u_edgeK` (float, replaces `u_aoStrength`); no new sampler, no new texture tap. The `covAt` call count stays 2 in the text (cast shadow, ring).
- Skip when off: `if (u_edgeK > 0.0) { ... }` so the off setting costs nothing.
- Constants (`E0, RMIN, RK, RCAP, KAP, KAPR, SOFTK, GAM, OMAX, H0, G0, TOP`) live once in a pure TS module `app/src/render/edgeOcclusion.ts` and are interpolated into the shader text with a template string, as `HEADER` is. The TS functions `edgeOcclusionR(h)`, `edgeOcclusionO0(h)`, `edgeOcclusionShift(...)` and `edgeOcclusionProfile(...)` (the half-plane disc profile of 3.3) are what the unit tests and the harness use.
- `glue/hotGlueShader.ts:143` has its own, separate AO for glue beads and stays as it is. `harness/glueDebug.ts` (program `dbg-shadow`, line 285) is NOT a copy of `SHADOW_FS`: it is an unrelated signed-distance debug shader with its own contact term and no `u_aoStrength`, so it needs no change (the first version of this design said it did; corrected in the lane E review).

### 4.2 Uniforms and host code (`Renderer.drawPiece`, owned by the zoom job right now)

- `u_edgeK = edgeOcclusionStrength(project.finish, capture) * opacity`: `clamp(finish.edgeOcclusion ?? 1, 0, 2)` times the capture-variant trim (clay 1.3, early3d 0, others 1), times the layer opacity (as the old AO was). `capture` is `renderedCapture(project)` (already imported in `Renderer.ts`, called in many places, so no fourth hunk is needed; call it once per frame, not per piece, if the profile shows it). The trim applies ONLY when `capture.mode === 'render'`: the `render` block (with its `variant`) persists in the stored capture while another mode is active, and an ungated trim would let a left-over `early3d` variant switch the ring off under the camera or film looks. In the working view (clean capture) the trim is 1.
- The shadow pass is currently skipped when `style.shadowStrength * opacity <= 0.001`. New condition: `strength > 0.001 || edgeK > 0.001`; in the shader `u_strength = 0` then removes the cast part and only the ring draws. A style with its shadows switched off keeps its edge shadow (the owner's request is independent of the drop shadow).
- The shadow quad margin `quad(k)` adds `0.12 + maxDh * 0.45` mm for slot 0 (AO radius); replace by the fixed `EDGE_AO_REACH_MM = 3.3`. Test: `EDGE_AO_REACH_MM >= RCAP + max shift` and `<= SCENE_REACH_MM (3.5)`, so the export tile apron needs no change.
- `covPad` (empty border around the piece, `min(320, ceil(12 * pxPerMm))` texels, `pxPerMm` being the RENDER scale's) is 12 mm only at render scale 1 and about 3 mm at scale 0.25, because the piece texels are fixed by the build resolution. That is harmless here: `covTap` returns 0 outside the texture, which is the true coverage of an empty border, and `u_maxLod` keeps the mip blocks inside it. The claim of "at least 12 mm" in the first version was wrong; the conclusion (the ring is not truncated wrongly) stands.

### 4.3 Keys, scale and view

- `sceneKey`: the setting is in `finish`, and `finishSceneKey(f)` (`model/capture.ts:374`) is `showSurface|paperTexture|handling`. Add `|${f.edgeOcclusion ?? 1}`, otherwise the viewport frame and the export tile key stay stale when the slider moves. The capture-variant trim is covered by `captureSceneKey`. This edit is in `model/capture.ts`, not in the hot files.
- `buildKey` is untouched: the term is render-side only, reads no per-layer look field, and `elevationMm`/`opacity` are excluded already. A slider move re-composites, it does not rebuild layers.
- Millimetres, not pixels: `R`, `shift` and `E0` are converted with `u_pxPerMm`, so a ring is the same size in mm at zoom 1 and at S = 8, in the viewport and in an export tile. There is no noise or pixel-anchored pattern in the term (no dithering). Sub-pixel rings are averaged by the mip-filtered `covAt` (floor 0.35 texel), so they fade smoothly instead of aliasing.
- The shadow pass is the same code for viewport frames (`renderView`), export tiles (`drawScene`) and the zoom detail pass (the pass draws through the same `drawPiece`). The parity gate (section 8, G5) measures it at S = 2, 4, 8 rather than trusting this; the earlier parity measurement of the old term was within 1 LSB.
- Render view off: `workingView` builds the working finish by `{...f, showSurface: false}`, so `finish.edgeOcclusion` survives; the working light (studio rig, key az 120 / el 55, softness 0.75, ambient 0.5) is used for `tl`, `soft` and `A`. A test pins that the ring still draws with the Render view off, and the Paper section already stays live there.

## 5. The control

One plain setting.

| Item | Decision |
|---|---|
| Label | "Edge shadow" (not "Ambient occlusion", which is jargon and collides with the old capture slider) |
| Hint | "A soft shadow where one piece lies on another (0 = none, 1 = like real paper)" |
| Place | Render tab, Paper section, first row (the section's highest-impact setting), above Paper texture and Handling marks |
| Interface level | `all` = `<Setting level="all" changed={edge !== styleValue}>` around the slider (`ui/level/Setting.tsx`; `ControlLevel` is `simple`, `more` or `all`; `all` is hidden in Simple even when the chip is open, and a changed `all` control is promoted to `more` by `effectiveTier`, which needs the `changed` baseline passed in, here the style's value). The Render tab's `Section`s declare no `level` yet (the level kit is rollout-optional and the scope is inert there), so the wrapper is correct but has no visible effect until that tab is swept; the declaration is still part of this job (owner rule) and G14 must check the `data-level="all"` attribute |
| Range | 0 to 2, step 0.05, default per style (below); 1 = calibrated to REAL photos |
| Ends | `['None', 'Deep']`; right = more of the title (slider direction rule) |
| Display | word + value: `none` below 0.05, `faint` below 0.6, `natural` up to 1.25, `deep` above; e.g. `natural 0.85x` |
| Knob effect key | `edgeShadow: { kind: 'shadow', mode: 'dark' }` in `THUMB_FX` (an existing kind and mode, so no CSS change; the knob shows a darker foot as it moves right; the old key `occlusion` is removed) |
| Off switch | slider at 0: `u_edgeK = 0`, the shader skips the term, the cast shadow is unchanged |
| Storage | `Finish.edgeOcclusion?: number`. Two defaults, kept apart: (a) a NEW card or a file written without the field gets the STYLE's value, because `migrateFinish` (`model/capture.ts:556`) spreads the style default's legacy fields (`...defLegacy`) under the file's own; `zip.ts:251-252`'s "old file: 1" rule is for `paperTexture` and `handling` only and must NOT be copied for this field; (b) a finish built with no field at all (harness `captureFinish`, tests) reads `?? 1` at render time. The style's value comes from `STYLE_FINISH_EXTRA` (third element, via `styleFinish`); "Style's scene" and the Paper section reset return to it; undo coalesces as `scene:paper:edge` |
| Skill | The maker's skill does not scale it (RND-153) |

Style presets (the value a style puts in `finish.edgeOcclusion`):

| Style | Value | Why |
|---|---|---|
| Cut & Glue (flat, neat glue) | 0.85 | subtle: printer 0.91 at 0.1 mm, cardstock 0.81 |
| 2.5D diorama | 1.25 | stronger: boards and foam read as boards and foam |
| Cartoon | 0.6 | flat graphic look |
| Kindergarten | 1.1 | loose, thick, kid-glued |
| Scrapbook, Rustic | 1.0 | calibrated |
| Zine, Victorian | 0.9 | |
| Matisse, Silhouette, Tissue | 0.8 | thin, flat, scanned looks |

The capture-side slider `render.occlusion` has no shader behind it, and a second "Ambient occlusion" slider for the same effect in the Render capture variants would be two controls for one thing. Decision (default, section 10): remove it (`model/types.ts:612`, `model/capture.ts:89,127-129,505`, `captureUi.ts:228,643`, `thumbFx.ts:114` and their tests) and let the variants trim the one setting by constants (clay 1.3, early3d 0, studio 1). No old-file reader is kept (no users yet); the version field and migration seam stay.

## 6. Performance and compile budget

- Measured now (RTX 3080, ANGLE D3D11, median of 5): render-shadow 49 ms (min 49, max 57), HLSL 14764; render-height 6 ms; render-piece 2578 ms, HLSL 144376, unchanged against the recorded reference.
- Ledger: render-shadow <= 70 ms (NFR-093), render-piece <= 1.20 x reference (about 2946 ms; NFR-147), no ALU or sampler added to `PIECE_FS` (this design adds none: PIECE_FS is not touched).
- This design: no third `covAt` call site (the ring reuses the AO call site), no new sampler, plus about 35 ALU operations (two `exp`, one `sqrt`, one `pow`, one `length`, a few `clamp`s). Estimate render-shadow 49 to 52 ms (headroom 18 ms). A uniform branch on `u_edgeK` removes the cost when off.
- GPU cost per frame: unchanged tap count; the quad margin grows from `0.12 + 0.45 maxDh` (about 1.5 mm for thin pieces) to 3.3 mm: about +17 % pixels in the shadow quad of a 40 mm piece. The quad already covers the cast shadow's reach for tall pieces; negligible against the piece pass.
- Measure: `node tests/zoom/compilebench.mjs --program render-shadow,render-height,render-piece --runs 5` before (record one with `--record --ref before.json`; the shipped reference has no render-shadow entry) and after (`--check --ref before.json`); write the numbers into NFR-093.

## 7. Identity: what changes in default renders

Precisely:

- Cards with no piece (card, background and table only): no shadow pass runs; byte-identical.
- Any card with a piece: pixels within 3.3 mm of a piece outline change (ring replaces the old AO). Pixels farther than the old AO's reach and the new reach that the cast shadow touches are bit-identical, because with `ao = 0` the expression `1 - rem * (1 - Tq) - amb * 0` equals the old `1 - rem * (1 - Tq)` (checked by the gate in section 8, G9).
- The Cut & Glue default (pieces on card and pieces on pieces) is therefore intentionally changed: the owner asked for it. Every demo and probe card that has a piece changes.
- Interface themes do not change card pixels (earlier measurement: the overview hash is equal for two themes).
- Hashes to re-record: `app/tests/zoom/golden/identity-baseline.json` (the demo card, the edges, print and tape probes, at render scales 0.25 to 1.0 and the exports). The other zoom gates compare the renderer with itself and stay green if the term is a pure function of millimetres and canvas position; they are re-run, not re-recorded.
- Review corrections to this section: (i) `identity.mjs` has four probes (demo, edges, print, tape) and EVERY one contains pieces, so "fails only for probes with a piece" cannot be observed as written: add a fifth, bare-card probe (card, background, table, no piece) BEFORE the change lands and record it, so the claim "no piece, byte-identical" is a gate and not a promise; (ii) `README.md` of `tests/zoom` says `--record` is the lead's decision for a deliberate default-look change, so step (4) needs that decision first; (iii) `all.mjs` exits 1 whenever the identity gate fails, so `npm run zoom:all` is red from landing until the re-record, and the zoom job must not be running its own re-record at the same time (two `--record` runs would overwrite each other): sequence E1 after the zoom job's last baseline; (iv) RND-135 and RND-138 promise "0 LSB / pixel-identical" for default views and exports at scale 1 or below: add a note to both that the edge-shadow change (U067) is the one intended exception.
- One-time procedure: (1) land the change; (2) run `node tests/zoom/identity.mjs` and confirm that G1 fails only for probes that contain a piece and not for the bare-card probe of (i); (3) look at a before/after contact sheet of the demo card (RENDERED) and of two REAL references; (4) `node tests/zoom/identity.mjs --record` in two fresh browsers and require equal hashes; (5) commit the baseline together with the ledger note "default look intentionally changed (edge shadow, U067)"; (6) the recorded GPU string will differ on another machine: that is a re-record, not a regression.
- No legacy parity is kept (no users yet): a file without `finish.edgeOcclusion` reads as the style's value; a file with the old `render.occlusion` ignores it.

## 8. Gates and tests

Pure-function unit tests (`render/__tests__/edgeOcclusion.test.ts`, no GL):

- G1 Monotone in step height: `R(h)` and `O0(h)` non-decreasing on 0.001 to 10 mm; and the foot depth of the profile is non-decreasing over the paper list tissue, printer, kraft, cardstock, watercolour, printer on foam, cardboard.
- G2 Zero where nothing is underneath: `O0(0) = 0`, `ao = 0` for `dh <= 0.005` and beyond the card edge (`u_clip`).
- G3 Bounds: `R` in [0.50, 2.00]; reach `R + shift <= EDGE_AO_REACH_MM <= 3.5`; `ao` in [0, K].
- G4 Sidedness: shift is 0 for an overhead light, grows with `tl` and falls with softness; the shadow side is not shallower than the lit side at any distance.

Render gates (headless Edge via playwright-core, the patterns of `tests/zoom/lib.mjs`, strips of every paper on a card, exports at S = 4):

- G5 Viewport equals export: crops at zoom 2, 4, 8 against the export region. Do not write a new harness: reuse `tests/zoom/equiv.mjs` (`alignedView`, `__zk.exportRegion`) on a strip scene and use its tolerance (mean at most 0.01, max 2 LSB, 0 px over 2 LSB, RND-135); the 1 LSB of the first draft is stricter than the gate that already exists. The ring is the only difference between the two sides in this test, so the same strip scene run with `eao=0` must give 0 differing pixels beyond what `equiv.mjs` already allows.
- G6 Profile bands (RENDERED against REAL ranges): shadow-side d90/d50 in [1.5, 2.8] (REAL range; design 2.0 to 2.1); foot of any sheet up to 0.5 mm thick, total including the cast shadow, not darker than 0.60 at default and not lighter than 0.95 for sheets of 0.1 mm and more under the default light; foot of boards and foam not darker than 0.30 (REAL median 0.07); no darkening beyond 3.3 mm (factor 1.0 exactly where `ao = 0` and no cast shadow).
- G7 Lit side: at least 0.99 from 0.8 mm for sheets up to 0.5 mm; at least 0.97 at 1 mm for foam and board; with a hard key at least 0.99 from 0.5 mm (RND-066 refined).
- G8 No halo, no outline: the darkening profile is non-increasing with distance, maximum factor 1.0005 (nothing brightens), no dark line narrower than 0.1 mm, no value below the foot.
- G9 Off and far field: `edgeOcclusion = 0` removes the ring (profile = cast shadow only); pixels beyond 3.3 mm from every outline are bit-identical to the same render with the term off.
- G10 GLSL equals TS: the GPU profile of a straight edge for three papers matches `edgeOcclusionProfile` within 0.01.
- G11 Render view off: with the Render view off the ring is present (same gate as G6 on the working view), and the setting still changes it.
- G12 Keys: moving the slider changes `finishSceneKey`, so the viewport frame and the export tile key refresh.
- G13 Contact sheets: a RENDERED sheet (printer, kraft, cardstock, foam, cardboard, two stacked pieces, tissue; default light and Christmas evening; zoom 1, 4, 8) beside REAL crops (stack of scattered white cards, studio coloured paper stack, kraft collage, snowman card, flatbed pocket), looked at by the builder and by the owner; the ring must read as a physical step at zoom 1 without reading as an outline.
- G14 UI: the slider is in the Paper section, first row, declares `level="all"`, undo coalesces, reset returns the style value, the knob effect key exists in `THUMB_FX` (the existing `thumbFx` test), the layout test counts it.
- G15 Compile and time: render-shadow <= 70 ms, render-piece <= 1.20 x reference.
- G16 (added in review) Cases the first draft had no gate for: (a) a style with `shadowStrength = 0` still draws the ring (the new `strength > 0.001 || edgeK > 0.001` gate), and `eao = 0` with strength 0 draws no shadow pass at all; (b) an overhead light (`tl = 0`) and a lamp directly above a pixel give a finite, symmetric ring (no NaN: read back the pixels and assert all finite and within [0, 1]); (c) the two-slot cases (flash role, a fill that casts): the ring is drawn exactly once (compare with and without the second slot); (d) tissue and vellum (`u_transmit`): no ring inside the sheet's own footprint, a faint ring outside scaled by `1 - u_Tw`; (e) a lifted corner (Daycare skill) has a wider ring than the same piece at Master, via `lift` only, and `eao` does not change with skill; (f) `Deep` (2.0) on foam and board never reads below `1 - 0.9 A` from this term (the `AO_CAP`) and produces no pixel that is pure black without a cast shadow; (g) legacy `classic` rigs (`legacyRig`, pre-scene files) still give a finite `sTint` and a ring.

- G17 (added by the independent check of lane E1, `tests/edgeao/reach.mjs`, 9 rows): the view plan's ring reach (`Renderer.edgeRingReachMm`) equals `edgeOcclusionSceneReach(tallest step, key softness)` for a printer, a cardstock and a cardboard strip (within 0.01 mm), takes the tallest piece of a mixed scene, grows with foam pads and with a lifted corner, and follows the key softness (default and christmas-evening light). Before it, dropping the lift term, the sheet thickness or the softness in the Renderer left every test green; each of those three mutations now fails it.

Mutation tests (each must make a named gate fail): remove the shift (lit side fails G7); flip the shift sign (shadow side shallower, G4); set `E0 = 0` (the ring gets narrower by about 0.1 mm for printer, G10 against the TS profile; it does not vanish, see 3.1); drop the ambient factor `amb` (hard-sun case too dark, G6/G9); use `dh` where `h` is meant (lifted corners fail); drop the `(1 - exp(-h/0.05))` factor (nonzero at `h = 0`, G2); drop the clip zeroing (ring on the table, G2); double-draw for later light slots (G9 and a parity count).

## 9. Build plan

Another job (the zoom view frame, W2) owns `app/src/render/Renderer.ts`, `finish.ts`, `Engine.ts` and `capture/*` right now. Everything below the line "after W2" waits for it.

Lane E0 (can start now, touches none of those files): about 250 lines of code, 150 of tests.
1. `app/src/render/edgeOcclusion.ts` and its test: constants, `R`, `O0`, shift, profile, `edgeOcclusionStrength(finish, capture)`.
2. Model: `Finish.edgeOcclusion` (`model/types.ts`), the file-load clamp (`model/capture.ts` near line 568), `finishSceneKey` (`model/capture.ts:374`), `captureFinish`'s paper pick (`model/capture.ts:735`), `STYLE_FINISH_EXTRA` third element and the tuple reads (`model/sceneData.ts:226`, `model/styles.ts:36`, `model/scene.ts:469-531`), load default (`project/zip.ts` seam), `DEFAULT_FINISH` (`model/factory.ts`). Check before touching `model/capture.ts` that W2 is not editing it.
3. UI: `ScenePanel.tsx` PaperSection (first row), `sceneOps.setPaperLook` and the paper reset and "changed" detection, `thumbFx.ts` key, harness parameter `eao=<n>` in `harness/scenes/render.ts` (like `ptex`).
4. Remove the dead `render.occlusion` slider and field with its tests.
5. Harness: `tests/edgeao/` strip scene, profile measurement, contact sheet, parity (G5-G14 scripts). Mutation test list.

Lane E1: after W2 lands (about 60 lines):
6. `shadow.ts`: the shader of 3.2, 3.3, 3.7 and 4.1 (built from the constants of lane E0).
7. `Renderer.ts` `drawPiece`, three hunks only: (a) the gate `if (strength > 0.001)` becomes `if (strength > 0.001 || edgeK > 0.001)` (line about 1892); (b) `.f('u_aoStrength', ...)` becomes `.f('u_edgeK', edgeK)` and the later-slot `u_aoStrength = 0` becomes `u_edgeK = 0` (lines about 1935 and 1952); (c) the quad margin `(k === 0 ? 0.12 + maxDh * 0.45 : 0)` becomes `(k === 0 ? EDGE_AO_REACH_MM : 0)` (line about 1911). Nothing else in `Renderer.ts` changes: the scene key comes from `finishSceneKey`.
8. (removed in review: `harness/glueDebug.ts` has no copy of `SHADOW_FS`; add instead the bare-card identity probe of section 7 (i) and the G16 cases, before step 10.)
9. Calibration pass (B3): fit constants inside the section 8 bands on the contact sheets; one owner look; then freeze.
10. Identity re-record, compile bench, ledger.

Order: 1, 2, 4, 3, 5 in parallel with W2; then 6, 7, 8; then 9, 10. Rough size: 700 lines in total, one builder and one tester on Sonnet; the calibration look (step 9) is the only hard-judgement stage.

## 10. Open questions for the owner (non-blocking, default taken)

1. Remove the dead "Ambient occlusion" slider in the Render capture variants (default: remove; the variants trim the one setting by constants). Alternative: keep it as a second, variant-only slider.
2. Cut & Glue strength 0.85 versus 1.0 (default 0.85: subtle, as the ledger says glued flat pieces cast almost no shadow). The slider's 1.0 is "like real paper".
3. Label "Edge shadow" (default) versus "Layer shadow" or "Ambient occlusion".
4. Level `all` (default) versus `simple`: the default looks right untouched, so a Simple user is not asked.
5. Do tape strips and glue layers get an edge ring of their own? ANSWERED by the owner (U069): tape yes, with strength by thickness; glue beads no.
6. Per-piece override (default: no, project-wide only; a per-piece value would add a look field and a rebuild on drag).
7. Colour bounce and the saturated receiver drift (default: later, with R-07; version 1 is neutral).
8. Should the ring depend on how well the maker glued (default: no; skill only moves the geometry through lift, never scales the setting). A "Daycare" piece with a lifted corner gets a wider ring there through the lift field, as its cast shadow does.
9. Overhanging parts rest at the lower sheet's top height along the whole layer (stacking by overlap), so a ring over an overhang is too big; a thickness-driven ring makes this more visible. Default: accept for now, separate stacking job.
10. A controlled REAL reference (a ruler in frame, a glued sheet on card under a light tent) would let the constants be calibrated to millimetres (default: calibrate to the REAL bands only).

## 10b. Review notes (lane E, adversarial pass, 19 Dec)

Checked against the code, the ledger and four REAL photographs (REAL: `references/02-knife-cuts` handcut-letters-christmas-card, stacked-colored-paper-corners, laser-cut layered-white-card; `references/06-glue-adhesives` cut-torn-collage-on-kraft-lifted-edge).

What the REAL photos say about the laws: (1) glued-flat printed pieces on cardstock (Hawaiian card) show almost nothing, a 1 to 2 px pale edge and no visible soft ring; (2) loose stacked coloured sheets (studio, softbox) show a thin dark crease on the side away from the key, steep foot, short tail, and nothing on the lit side; (3) the kraft collage (glued flat cardstock-weight pieces) shows a hairline only; (4) layered laser-cut board on black shows deep, hard crevices. So the sidedness and the foot-and-tail shape are credible; the strength of the default for FLAT-GLUED pieces is the risk. The Cut & Glue default (printer 9 %, cardstock about 19 % at 0.1 mm, cardstock still 10 % at 0.5 mm on the shadow side) is 2 to 3 times the 3 to 6 % hairline of photos (1) and (3). The owner asked for a slight shadow, so the term stays, but: the calibration pass (step 9) must judge cardstock-on-card at zoom 1 against photos (1) and (3) first and is allowed to take the Cut & Glue preset below 0.85 (0.6 to 0.7) or flatten the `O0` curve for 0.2 to 0.35 mm sheets; the bands of section 8 are the limit, not the starting values. Read as a halo risk: at zoom 4 and above the 1 to 2 mm tail of a cardstock ring is wider than any glued-flat photo shows, so G13 must be looked at at zoom 4 and 8, not only 1.

Conflicts with ledger rows that the first draft did not list, and how this design resolves them (each needs a note when the ledger is written): GLU-065 says the lit side "never darkens more than 0.5 L*"; this design's lit side is 0.958 (printer) and 0.916 (cardstock) at 0.1 mm, which is about 1.6 and 3.2 L*, so GLU-065's lit-side clause is refined the same way as RND-066 (a small symmetric ring within 0.4 mm is physics, the REAL hairline 3 to 6 %). RND-068 says glued flat pieces show a 0.1 to 0.3 mm dark hairline; this design adds a soft ambient tail of about 0.5 to 1.5 mm beside it, so RND-068's width is the hairline of the direct shadow only and the ring is separate (owner request U067 supersedes the "almost no shadow" reading for the ambient part). RND-135 and RND-138 (0 LSB identity, view equals export): see section 7 corrections. GLU-065's shadow-side figure under the softbox (minus 3 to 6 L*) is met by the printer case (about 3.5 L*) and slightly exceeded by cardstock (about 7 L*).

Other findings that were wrong or unverifiable in the first draft, now corrected above: `harness/glueDebug.ts` is not a copy of the shadow shader (4.1, step 8); `E0` was defined as part of `h` but used only inside `R` (3.1); the `covPad` "12 mm" claim (4.2); the `u_clip` zeroing holds only with the table shown (3.6); the level wording and the two defaults of `edgeOcclusion` (section 5); no bare-card identity probe exists (section 7); capture-variant trim needs a mode gate (4.2); the divide by `tl` and the unbounded `K` (3.3). Unverifiable without a GPU run and left to the build: the d90/d50 numbers (computed from the model, they reproduce by hand to 3 digits for printer and cardstock), the compile estimate (49 to 52 ms), the 17 % quad cost, and whether the zoom detail pass (W4, not built) needs its own ring (it must call the same `drawPiece`).

## 11. Ledger text (proposed; `docs/REQUIREMENTS.md` is not edited here)

See the lane answer. In short: refine RND-151/152/153 with the numbers above, add rows for the pure function and its constants, the control, the capture slider removal, the identity re-record, the gates and the compile budget; add notes to RND-065, RND-066, RND-067, RND-068, GLU-065 and NFR-093.

## 13. Omnidirectional floor (owner request, 20 Dec)

Owner: layers need a slight ambient-occlusion darkening toward every edge, not only away from the key.

Finding at the defaults (Cut & Glue K 1.0, soft 0.8, tl 0.7, pure functions): the light-facing side was NOT empty. At the edge the ambient occlusion is about 0.04 (tissue, 0.07 mm), 0.10 (printer), 0.19 (cardstock), 0.26 (foam, cardboard) against 0.11 to 0.77 on the shadow side, but it dies within about 0.5 mm (0.00 to 0.05), because the filter centre is shifted toward the key (EO_SHIFT0, EO_SHIFTR). With an overhead light (tl 0) there is no shift and both sides already agree.

Change: `ao = max(eoAo(shifted coverage), EO_FLOOR * eoAo(coverage centred on the pixel))` (TS twin `edgeOcclusionAoWithFloor`, `edgeOcclusionProfileAoFloored`; GLSL `eoAoFloor`; one extra `covAt` tap set in the shadow shader, so about 13 more texture reads per ring pixel). max, not sum: the shadow side is unchanged. EO_FLOOR = 0.5 (the brief suggested 0.25 to 0.4; at 0.3 the floor sat below the ring already at the edge and only lifted the tail, so it was raised). Same R(h), same profile, no extra blur; K scales it, K 0 and a step under EO_DH_MIN give 0; AO_CAP holds; reach is inside the existing ring reach, so the quad margin and tile apron do not change. Tape strips (glue shader) are not changed. Not yet judged visually or compiled on a GPU; EO_FLOOR may move at calibration.