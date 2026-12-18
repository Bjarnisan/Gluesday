# Render realism: what the research says, and what Gluesday should change

Strand B synthesis (role synth-render), 2026-12-18. This builds on `RENDERING.md` and does not repeat it. Where this file
disagrees with `RENDERING.md`, this file wins; section 2 lists every correction. The companion implementation spec is
`scratchpad/mechresearch/final/insights_render.md` (REQ ids R-01 ... R-25 match section 5 here).

Critic review, 2026-12-18: citations and derived numbers were spot-checked against the sources and re-derived. Fixes are
marked "critic" in the text (R-01 umbra formula, R-07 tap, R-10 double count, falloff azimuth, Ukishima unit, gate
measurability). The full change log went to the lead in the critic's returned report.

Inputs:
- verified research notes: paper optics, print and ink, real-time techniques and perception;
- the render-gap measurements (renders against ground-truth photos, 15 gaps);
- the current shaders: `rig.ts`, `shadow.ts`, `piece.ts`, `paper.ts`, `light.ts` computeRig, `Renderer.ts`, `glue/shaders.ts`;
- the contactdesign briefs S1 (render-contact), S2 (glue-wet) and S3 (edges). Those designs are not repeated; this file
  says where research supports, corrects or extends them.

**Labels.**
- **(derived)**: my own calculation from a cited formula.
- **(est.)**: an engineering estimate, not from a source.
- **(unverified)**: from a source that could not be checked in full.
- **(figure-read)**: read off a plot.

Every reference image is labelled **photo** or **scan**. Realism is calibrated only on real photos and scans marked
`ground-truth` in their folder manifest, never on renders or `mood-only` images.

---

## 0. Constraints every recommendation must meet

| Constraint | What it means here | Source |
|---|---|---|
| One output per program | No MRT. A second target forces a separate small program (this is why HEIGHT_FS exists). | Renderer.ts program list |
| Compile cost on ANGLE/D3D11 | PIECE cold compile is about 2.1 s and is the bottleneck. The contactdesign ledger caps render-piece at 1.20× the earlier HEAD, render-shadow at 70 ms (ratio ≤ 1.29), render-under at 60 ms and render-height at 20 ms. New PIECE_FS work must be ALU-only and branch-free where possible. Larger features belong in small programs or on the CPU. | realtime notes §0; contactdesign ledger |
| GPU time | PIECE costs 0.32 ms per 4.2 MP plus about 0.04 ms per light. The perf scene (32 pieces) has a median frame of 10.7 ms on an RTX 3080. The budget for everything in this file: **≤ 0.5 ms extra at 4.2 MP** (est.). That keeps the demo card at 60 fps (16.7 ms). | design_light-rig §9 |
| Determinism | Export must equal the viewport at the same zoom. No temporal accumulation and no per-frame random seeds. All noise is seeded by piece id and position in mm. Bakes are keyed by content, never by view. | project rule; environment.ts header |
| Physical units | Every size below is in mm or µm on the card, never relative to piece size. | context rules |

**Pixel scale.** A 127 mm card side spans 1000-2400 px at fit zoom, i.e. 127-53 µm/px. Export at 300 dpi is 85 µm/px; at
600 dpi it is 42 µm/px. Anything under about 50 µm is sub-pixel except in macro capture. It still matters through its
**integrated** brightness (a 1-px lip) and through roughness (lobe width).

---

## 1. The ten things that matter most (summary)

1. **Contact shadows are wrong in the opposite direction from what the physics notes suggested.**
   - Photos show near-black crevices on the shadow side of a step: 0.02-0.12 of the open-paper level. Renders give 0.71-0.81.
   - Renders also darken the lit side to 0.96, where photos stay at 1.0.
   - Cause: the umbra is scaled by the style's `shadowStrength` (0.35-0.95). The shader's `sTint` (light.ts:657,
     `colV/Etot`) already carries the directional share, so the physical umbra needs `u_strength` ≈ 1, not the style value.
     The AO is grey and omnidirectional.
   - Fix it on the CPU first (R-01), then in SHADOW_FS (R-07). It costs almost nothing.
2. **Penumbra and highlight must come from the same physical source size** (R-02).
   - Today shadows are 0.6-0.8× as soft as the highlights imply. Candles get soft shadows, though a real flame is about 1°.
   - Never go far below about 1-1.5° unless the source really is tiny (Rademacher et al. 2001; Kluge & Staadt 2024).
3. **Missing glints on glossy paper are mostly geometry, not shading.**
   - The camera sits 305 mm above a 5×7 card. A lamp at 42° elevation 2.8 m away mirrors 291 mm off centre, outside the card.
   - A flat glossy piece would need a 24° tilt to show it (derived).
   - The glinting reference photos are oblique. Fixes: per-piece micro-tilt (R-11), zenith content in the room (R-14),
     and later an oblique camera (R-23).
4. **The white cut-edge core is lit like albedo, so it glows on the shadow side** (+31 L*).
   - From above, a cut wall projects to at most 0.36 × the sheet thickness (derived). For printer paper that is
     ≤ 36 µm, under half a pixel.
   - Render the wall as a lit, sub-pixel lip, not as a white band (R-08, with edges S3).
5. **Paper is not Lambertian.**
   - Dyed and thin sheets get lighter and less saturated toward grazing view (Neuman & Edström 2010; Neuman et al. 2011).
   - Coated gloss is a coherent fraction that grows toward grazing, on top of a wide lobe (Oittinen 1981; Baba et al. 2014).
   - This matters for walls, curls and tilted pieces (R-18, R-13).
6. **Wet glue darkening depends on albedo.**
   - White paper keeps 0.89, mid tones 0.61 and dark paper 0.40 under a liquid film (Lekner & Dorf 1988, derived ratios).
   - Today's glue-stick pass multiplies everything by 0.80. That is too dark on white and far too light on dark paper (R-10).
7. **Print constants: newsprint black is 4× too dark and the magazine screen is too coarse.**
   - Real newsprint K is 0.14-0.15 of paper, not 0.035 (IFRA26 data).
   - Magazines print at about 150 lpi (FOGRA39 is 60 l/cm), not 86.
   - Optical dot gain should come from the paper's measured light-spread length d = 41-83 µm for offset papers, and about
     106 µm for glossy inkjet if its unit is confirmed (Ukishima et al. 2009) (R-04, R-15).
8. **Card-wide falloff is suppressed to 0.8-2.9 %.**
   - Physics gives at least 10 % for the Christmas lamp, 16 % for the fire and 49 % for a candle at 700 mm on a 127×178 mm
     card, and up to 17 %, 27 % and 78 % depending on lamp azimuth (derived).
   - Photos show 6-43 %. The cap in `scene.ts:186` causes this (R-03).
9. **Show-through at contact is too soft.**
   - The resolution limit of transmission is about the sheet thickness (Norman & Wahren 1973): 0.1 mm for printer paper.
     Today the blur radius at contact is 0.34 mm.
   - Light spreads about 1.2× farther along the grain (Pini et al. 2024). Stacked white sheets add opacity "resistance"
     1/T − 1 (Kubelka 1954) (R-09, R-17).
10. **Relief disappears under soft and scanner light.**
    - Under diffuse light viewers read dark as deep (Langer & Bülthoff 2000), so relief needs an occlusion (cavity) term,
      not only normal shading.
    - Scanner relief contrast is 20× too low. Rough surfaces read as real far more often than smooth ones
      (P(real) 0.71 vs 0.39, Rademacher et al. 2001) (R-06, R-16).

---

## 2. Corrections to `RENDERING.md`

| RENDERING.md | Says | Replace with | Source |
|---|---|---|---|
| §5.3 Diffuse | "paper is close to Lambertian"; Oren-Nayar σ 0.3-0.5 | Lambert plus a grazing lift and desaturation that grows with absorption (1 − albedo) and thinness. Strongly dyed matte paper shifts by ΔE 9-14 at grazing, beyond white paper's own ΔE 17-19 against an ideal diffuser. Oren-Nayar flattens the wrong way for dyed stock. | Neuman & Edström 2010; Neuman, Coppel & Edström 2011 |
| §5.3 Specular | GGX clear-coat lobe for coated stock | Two scales: a coherent (mirror) fraction `exp(−(4πσcosθ/λ)²)` with σ 0.16-0.81 µm, plus a wide lobe that carries the near-normal highlight. Coated micro RMS slope m ≈ 0.03; gloss unevenness from meso facets ≥ 0.2 mm. | Oittinen 1981; Baba et al. 2014; Béland & Bennett 2000 |
| §5.3 Toner gloss "×2-4 [est.]" | ×2-4 spec on dark print | Differential gloss of 5-60 GU on coated papers; black glossiest; light tints can be matter than paper. Toner is 2.5 µm thick (uncoated) to 5 µm (coated). Offset ink is about 1 µm: no relief. | Wang 1999; Häkkänen et al. 2023; Ström 2005 |
| §5.4 Wet | "S drops ×0.2-0.5 [est.]" | The interface reflectivity drop gives S ≈ 0.36× (diffuse Fresnel 0.096 → 0.035, derived). Measured visible transmission gain for a soaked sheet is about ×3. Water re-dries slightly *more* opaque. Dried polymer can exceed water only if solids fill the pores (upper bound). | Scallan & Borch 1973; Hernádi et al. 1977 |
| §5.4 Show-through blur | "σ ≈ 1-3× thickness" | The transmission resolution limit is about one thickness at contact; keep the gap term; about 1.2× longer along the grain. | Norman & Wahren 1973; Pini et al. 2024 |
| §5.2 Formation | "±2-5 % reflection, ±10-30 % transmission [est.]" | Contrast ∝ grammage^−½ (F = 1/√n). Transmission CV = F·b·s·w (printer b·s·w ≈ 0.65, derived). Spectrum from 1-2 mm to > 30 mm. | Norman & Wahren 1973 |
| §5.5 Yule-Nielsen n [est.] | n 1.2-1.5 coated, 1.6-2.5 uncoated | No single global n exists (n 1.5-10 across fits). Use the MTF blend `M = 1/√(1+(2πd/cell)²)` between Murray-Davies and n = 2, with d = 41 µm (gloss-coated) to 83 µm (uncoated). | Hébert & Hersch 2015; Ukishima et al. 2009 |
| §5.5 Ink colours [est.] | sRGB guesses | Linear "transmittance vs paper" tables from FOGRA39, FOGRA29 and IFRA26 (section 3.9). Newsprint K 0.150/0.140/0.132; paper #dad4cb. | ICC registry data |
| §5.5 TVI g | coated 0.20-0.23 | Total TVI at 50 %: coated 14-17 %, uncoated 19-22 %, newsprint about 26 %. Of that, the optical share is 6-11 %; the rest is physical. | FOGRA/IFRA data; Seymour & Stanton 2011 |
| §5.5 Misregistration [est.] | newsprint 0.1-0.3 mm, magazine < 0.05 mm | Expected maxima: 80-100 µm coated offset, 150 µm newsprint, 200-250 µm flexo and kraft. Flat colour is unchanged with rotated screens; only edges fringe. | Oztan, Sharma & Loce 2005 |
| §6.2 Light-size table | penumbra per light type | Geometry is right. Add: the highlight must use the same angle (today it does not), and candles are about 1° (est. flame 10-15 mm at 0.7 m). | Fernando 2005; Rademacher et al. 2001 |
| §6.3 Ambient lobe | "strength 0.1-0.3", all-round | Sky visibility beside a step of height h: `F(x) = ½(1 − x/√(x²+h²))`. AO acts only on the ambient share, is one-sided under a key light, and its colour bleeds from the caster. | Zhukov et al. 1998; Jimenez et al. 2016; Madison et al. 2001 |
| §8.2 Noise | "grain peaking in the midtones" | Raw Poisson-Gaussian noise falls monotonically from shadows to highlights; λ_shot ≈ 0.004 gives 8/255 at mid-grey. | Foi et al. 2008; Brooks et al. 2019 |

---

## 3. Topics

Each topic follows the same order:
- **Research**: the cited findings, with numbers.
- **Now**: what the code does today.
- **Gap**: the render-gap measurement it explains.
- **Do**: the technique and its cost.
- **Scale**: sizes in mm or µm.
- **Illustration ideas**: for a later explainer site. They are original diagrams only; never copy a paper's figure.

### 3.1 Paper reflectance and gloss

**Research.**
- *Paper has four lobes.* Measured paper has subsurface scattering, a specular lobe, retroreflection and a grazing sheen
  (Papas, de Mesa & Jensen 2014). The paper is closed access, so the magnitudes are unknown.
- *Grazing light is not Lambertian.* Relatively more light leaves at grazing angles when absorption rises, when the
  incidence angle rises, or when the sheet is thinner (Neuman & Edström 2010; handsheets of 32 and 65 g/m², 0-1 % dye).
  - Size of the effect: the largest angular ΔE*ab for four matte papers was 19.2 / 19.5 / 21.1 / 22.8 against an ideal
    diffuser, and 0 / 4.6 / 9.0 / 13.5 against the undyed paper (Neuman, Coppel & Edström 2011).
  - Lightness rises and chroma falls with polar angle.
- *Gloss of coated paper is a product of two terms* (Oittinen 1981):
  - a base-paper micro-slope term, with depressions 20-200 µm wide;
  - a pigment-roughness term `exp(−(4πσcosθ/λ)²)`, with σ 0.16-0.81 µm.

  The coherent fraction at σ = 0.2 µm is 0.25 at 75° and about 0 at 20° (derived). σ was fitted at 75° only.
- *Meso facets.* Coated art paper has micro RMS slope m ≈ 0.03 plus meso facets measured on a 0.2 mm grid. The macro lobe
  is a sum of tilted facets (Baba et al. 2014).
- *Gloss mottle.* Low-gloss patches are 2.8-3.6× rougher by AFM (Béland & Bennett 2000).
- *Gloss classes (TAPPI 75°)*: gloss-coated 65 %, matte-coated 38 %, LWC 55 %, SC 20 %, uncoated 6 %, improved newsprint
  < 10 %. PPS roughness 0.9-3.5 µm (Bertholdt & Dolezalek 2006, quoting ISO 12647-2/-4).
- *Perception.* Gloss is judged accurately only under natural illumination (Fleming, Dror & Adelson 2003). Positive
  luminance skew reads as glossier and darker (Motoyoshi et al. 2007).

**Now.**
- Diffuse: `shadePaper` (rig.ts) uses wrapped Lambert normalised per light, SH9 ambient, and Schlick F0 0.04.
- Specular: `rigHi` is a hand-shaped disc or rect, blurred by 0.03 + 0.45·rough, with a glow `exp(−(1−c)·s.y)·0.45`.
  It is not a microfacet lobe.
- Room reflection: `envRefl` taps the baked room only for gloss ≥ 0.3, metal or glitter (`u_envTap` in Renderer.ts, about line 948 at review time; the file is being edited, so search by uniform name).
- Gloss mottle (`u_surfA2.z`) scales gloss amplitude.
- A Toksvig-like widening covers peel and crumple (piece.ts 546-550).
- Presets: magazine gloss/rough 0.5/0.18; glossy-photo 0.95/0.05; matte-photo 0.18/0.45; printer 0.03/0.3.

**Gap.**
- Gap 8: glossy pixels peak at p99.9 141-158 in renders. Glossy photos show clipped glints (photo:
  `16/postcard-photo-print__glossy-instax-prints-white-table`, `16/postcard-photo-print__glossy-postcard-specular-pen`,
  the latter a candle flame mirrored in the coating).
- Geometry (derived): the camera is at 1.4 × the card diagonal (305 mm for 5×7) and V is per pixel. A lamp at elevation e
  and distance D mirrors on the table at `D·cos e · H/(H + D·sin e)` from the centre:

  | Lamp | Mirror point from centre | Tilt needed at centre |
  |---|---|---|
  | el 42°, D 2800 (Christmas evening) | 291 mm | 24° |
  | el 68°, D 2200 (kitchen) | 107 mm: on the card only near a corner (half-diagonal 109 mm, half-length 89 mm), so only when the lamp azimuth lies along a card diagonal | 11° |
  | el 24°, D 2200 (fire) | 511 mm | 33° |

  `environmentDefs.ts` already notes that flat paper only reflects the sky within about 20° of straight up.
  So **the key lamp cannot glint in a top-down shot of a flat card**. The GT photos are oblique.
- Gap 10: foil renders have 0 % of pixels below 40 luma; the photo (`08/metallic-foil__crinkled-flattened-foil`) has 7.3 %
  below 40 and 11.5 % above 250.

**Do.**
- **R-13, two-scale gloss** (PIECE_FS, about 8 ALU, no taps).
  - Per paper, a new `sigmaUm` (coherent roughness). Multiply the narrow part of `rigHi` by `exp(−(4π·σ·cosθ/0.55)²)` and
    give the lost energy to a wide lobe. Keep the wide lobe for near-normal so magazines still show a broad sheen.
  - Values: magazine micro rough 0.18 → about 0.05 with the rest in the peel meso field; σ ≈ 0.15-0.2 µm (magazine),
    0.3-0.8 (matte-photo), ≥ 1 (uncoated, no coherent lobe), 0.02-0.05 (glossy photo, unverified).
  - Drive `glossMottle` through roughness ×1-3.6, not gloss amplitude.
  - Lower the env-tap threshold to gloss ≥ 0.1. That is one `textureLod` already inside a branch; measure the compile.
- **R-11, per-piece micro-tilt** (CPU plus one uniform vec2 added to N, about 3 ALU).
  - Tilt glued pieces 0.5-3°, curled or lifted pieces more (coordinate with PAPER_MECHANICS.md).
  - The coherent glint still needs a lamp within about 20° of the camera's mirror direction.
- **R-14, zenith content in the room bakes** (environment.ts; zero PIECE cost).
  - A dark photographer and camera silhouette and a ceiling fixture near the zenith. That is what top-down glossy and foil
    photos actually reflect.
  - Darken the ceiling at night presets.
  - Widen foil crinkle tilts to ±30-40° (est.) so facets reach the lamps and the dark room.
- **R-23, oblique "photographed" camera** (later). Glints and walls need it. The capture design defers it because it
  needs re-projection.
- **R-18, Neuman grazing term** (`shadePaper`, about 6 ALU):
  - `w = (1 − n·v)²·(1 − luma(alb))`;
  - lift luminance and desaturate toward luma;
  - target 25-40 % chroma loss for dark construction red at ≥ 75° from normal (derived).

  It only shows on walls, curls, folds and animations, since the camera is near-normal elsewhere.
- **R-25, retro lobe for phone flash** (later). Wait for a flash GT photo of plain paper (Papas: magnitudes unknown).
  The GT photos `16/flash__ruled-paper-pen-resolutions` and `16/flash__vintage-christmas-cards-wood-floor` show hot
  spots, but they mix falloff and retro-reflection.

**Scale.**
- Coherent gloss needs σ ≲ 0.05 µm near normal.
- Meso facets are ≥ 0.2 mm. They fade into roughness below about 2 px, i.e. 0.1-0.25 mm at fit zoom.
- Micro-tilt from cockle and curl has a 5-50 mm wavelength. It is always resolved and is the main source of sheen
  variation in top-down shots.

**Illustration ideas.**
1. Mirror geometry: side view of a camera 305 mm above a card, with lamps at 24° (2.2 m), 42° (2.8 m) and 68° (2.2 m).
   Draw the mirror points (511, 291 and 107 mm) against the card's 109 mm half-diagonal. A slider for lamp elevation.
2. Gloss versus viewing angle: the coherent fraction `exp(−(4πσcosθ/0.55)²)` for σ 0.05, 0.2 and 0.6 µm, θ 0-85°.
   It shows matte-coated paper "turning glossy" at grazing.
3. Dyed paper at grazing: one red and one white swatch, face-on and at 75°. The red loses 25-40 % chroma; the white lightens.
4. Interactive micro-tilt: a glossy print tilted 0-25° under a 42° lamp. The glint enters the frame at 24°.

### 3.2 Translucency and back-light

**Research.**
- *Diffusion regime.* A sticky note (about 100 µm) has transport mean free path ℓ* = 22.4 µm (in-plane, slow axis),
  34 µm (fast axis) and 14.6 µm (through thickness), at 820 nm (Pini et al. 2024; one sample).
  - So printer paper is about 7 transport lengths thick: a diffusion slab (derived).
  - Light spreads about 1.17-1.23× farther along the grain (derived from √ of the D and ℓ* ratios). Reading the paper's
    fast axis as the machine (grain) direction is an inference; the paper reports axes, not MD/CD (critic check).
- *Lateral spread is underestimated by models.* Measured spread exceeds cylinder-fibre Monte Carlo (Linder et al. 2013),
  so do not shrink blur radii below about the thickness.
- *Transmission resolution and mottle* (Norman & Wahren 1973):
  - the attainable transmission-image resolution is about the sheet thickness;
  - formation shows far more in transmission (CV_T ≈ F·b·s·w);
  - water alone cuts lateral diffusion.
- *Stacking.* For nearly non-absorbing white sheets, 1/T − 1 adds per sheet: two printer sheets at T = 0.14 transmit
  0.075, not 0.02 (Kubelka 1954, derived). Real interfaces need the Markov composition of Hébert, Hersch & Becker 2007.
- *Perception.* Objects look more translucent when lit from behind (Fleming, Jensen & Bülthoff 2004).

**Now.**
- Transmit branch: `belowBlur` radius `min(u_frostMax, 0.15 + 1.2·u_thick + u_sssMm + 0.3·gap)` mm, about 0.34 mm for
  printer paper at contact (piece.ts ~634).
- `backPrintT` footprint `max(pixMm, mix(0.4, 0.05, flap))` mm. It exists only for newspaper and magazine (about 6× their
  0.07 mm thickness).
- Edge glow is isotropic, `rG = 0.5·u_thick + u_sssMm` (piece.ts ~578).
- `backW` lets lifted parts take back light (piece.ts 567).
- KM `kmT`/`kmR0`, with flap two-layer KM.

**Gap.** No direct render-gap measurement. The checks below use GT photos:
- photo `15/show-through__invoice-held-to-window-mirrored-letterhead`;
- photo `09/show-through__thin-dictionary-paper-ghost-text__flickr-mackenzie`;
- photo `15/stacked-layers__baking-paper-sheets-over-print`;
- photo `15/stacked-layers__yellow-trace-roll-layers-deepen-to-red`;
- photo `15/backlit-sheet__white-handmade-sheet-lightbox-cloudy-formation`.

**Do.**
- **R-09, show-through sharpness at contact** (piece.ts constants; 0 ms).
  - The belowBlur radius at zero gap becomes about the sheet thickness: printer 0.1 mm, newsprint 0.07, tissue 0.04.
    Keep `+0.3·gap`.
  - The back-print footprint for newspaper and magazine becomes 0.07-0.1 mm.
  - Apply the 1.2× along-grain ellipse through `u_grainV`: rotate the IGN taps, no extra taps. Apply it to uncoated
    papers only; see section 7, item 9.
  - Scale the edge-glow band rG by 1.2 where the wall normal is along the grain.
- **R-17, transmission mottle and stacks** (PIECE ALU).
  - Modulate local T by the formation field with CV_T = F·b·s·w. F comes from the existing formation tap.
    For printer paper, b·s·w ≈ 0.65 (derived).
  - Coalesce stacked white sheets with `1/T = Σ(1/T_i − 1) + 1`.
  - Dyed sheets absorb, so they are not covered by this rule. Stack them per channel with absorption (the yellow
    trace-paper roll turns red: linear Y 0.21 → 0.10 → 0.05, blue gone first).
- **Back-light preset** (model/sceneData; 0 ms): a light-table or window-behind preset. It is the condition in which thin
  papers read as translucent (Fleming et al. 2004).

**Scale.**
- Show-through blur ≈ thickness: 40-100 µm at contact, sub-pixel to 1 px at fit zoom. A ghost image is therefore *sharp*
  at contact and blurs only with the gap (0.3 mm per mm of gap today; keep it).
- Edge glow ≈ 0.5 t + ℓ ≈ 50-120 µm: a 1-px effect except on thick card or tissue, and in macro.
- Formation: 1-30 mm, so it is always visible in transmission.

**Illustration ideas.**
1. Light entering a 100 µm sheet as a random walk, with steps scaled to ℓ* 15 µm (through) and 22-34 µm (in-plane).
   The exit spot is an ellipse about 1.2× longer along the grain.
2. Stack slider, 1-4 sheets: white printer paper T = 0.14, 0.075, 0.051, 0.039 (the 1/T − 1 rule), beside the naive
   product 0.14, 0.020, 0.003. A second track for pale yellow paper going orange-red.
3. Ghost text through a sheet at gap 0, 1 and 3 mm. Blur ≈ 0.1 mm at contact, then about 0.3 mm per mm of gap.
4. Lightbox formation: the same sheet lit from the front (CV small) and from behind (CV ≈ F·0.65), with formation
   contrast scaled by (80/gsm)^½ for tissue, printer and card.

### 3.3 Fibre texture, relief and formation

**Research.**
- *Formation* (Norman & Wahren 1973):
  - power from 1-2 mm to beyond 30 mm (wavelength = 2 × floc size);
  - F = 1/√n, so contrast ∝ grammage^−½: tissue about 2.2×, newsprint about 1.33× and 300 g/m² card about 0.52× printer
    paper (derived);
  - a measuring spot of about 100 µm implies fibres about 25 µm wide.
- *Realism of rough surfaces.* Rough surfaces were judged real far more often than smooth ones: P(real) 0.71 vs 0.39 for
  photos (p = 0.0003) and 0.77 vs 0.27 in CG (Rademacher et al. 2001). This is the strongest, best-powered realism
  result found.
- *Diffuse light.* Viewers use dark-means-deep (Langer & Bülthoff 2000), so relief under soft light shows through
  occlusion, not slope shading.
- *Bump maps cast no shadows* without horizon data (Max 1988). Exact height-field horizons are cheap to bake
  (Timonen & Westerholm 2010).
- *Filtering relief.* LEAN mapping keeps filtered slope variance, so the specular stays the same at every zoom
  (Olano & Baker 2010).
- *Tiling.* Histogram-preserving blending keeps contrast when tiles mix (Heitz & Neyret 2018; Burley 2019).

**Now.**
- `paperSurf` uses 6 `textureGrad` taps (two incommensurate taps × 3 finite differences) of a 1024² bake:
  R tooth, G fibres, B flecks, A cells.
- `u_surfHd` low-passes relief by the sheet MTF, floored at 0.5 (Renderer.ts, `u_surfHd`, about line 950 at review time).
- `paperForm` handles formation (2-100 mm) and mottle, with variance renormalisation (paper.ts:121).
- Relief from the two taps is summed as `h_a + 0.8·h_b`, so its sd is 1.28× the bake's. Check that the amplitudes
  account for this (derived).

**Gap.**
- Gap 4: white-paper relief is invisible under soft or scanner light.
  - Band contrast is 0.05-0.08 %.
  - The scanner high-pass (hp5) gives 0.27-0.31, against 6.7 for scan `14/watercolour-paper__directional-tooth-scan` and
    7.2 for the render-gap's kraft GT (taken here to be photo `14/kraft__kraft-strip-flat`).
- Gap 5: the raking-light tooth spectrum is far too weak.
  - Printer 0.10-0.19 % and watercolour about 0.9 %.
  - Photo `14/raking-light__coin-emboss-white-paper` has 3.7 % at 0.125 mm falling to 0.72 % at 1 mm.
  - The render-gap decile-ratio statistic is 0.63 for renders against 0.87 and 0.96 for photos.
- Gap 9: dyed formation and mottle are 1.3-2.2 %, about 2× photo `08/construction-paper__kids-cutout-collage-flowers`.
  The target is ≤ 0.5-0.8 %.

**Do.**
- **R-16, cavity (occlusion) term and a stronger fine octave** (PIECE ALU; 1 tap).
  - A cavity term needs curvature. `h0 − ½(hx + hy)` from the forward-difference samples `paperSurf` already has is a
    slope, not a curvature (critic correction; matches `insights_render.md` R-16). Sample the dominant relief tap once
    more with a 4× larger footprint and use `cav = clamp(−(h − h_blur)/hRms, 0, 2)`.
  - Apply it to the ambient term as `1 − k_cav·cav` and to direct diffuse at half strength. Calibrate k_cav (about 0.1,
    est.) on the scan and photo gates.
  - Raise the 0.05-0.3 mm relief octave (tooth channel) until the raking band ratio (3.7 % at 0.125 mm : 0.72 % at 1 mm,
    i.e. 5:1) and its magnitude match within 2×.
  - If a spare channel is needed, add a cavity bake to the formation texture. The sampler budget is about 9 of 16.
- **R-06, scanner lamp** (preset data; 0 ms).
  - The scan GT shows directional tooth, so the lamp is one-sided. Lower the scanner ambient from 0.62 to about 0.2-0.3
    and use a single lamp at about 45° elevation, perpendicular to the scan axis.
  - These are estimates; calibrate hp5 against the scan. No verified CIS geometry source was found.
- **R-05, formation and mottle calibration** (papers.ts SURF; 0 ms).
  - Scale `albedo[0]` and the large mottle by (80/gsm)^½ relative to printer paper.
  - Cap dyed construction paper at a 1-4 mm luminance CV of 0.5-0.8 %.
- **R-21, horizon map for crumple, cockle and emboss** (later): a light-visibility bake per shadow slot, 16-32 steps along
  L, about 1024² × 32 taps per light change, under 1 ms (est.). One tap in the existing `u_wrinkle` branch.
- **Harness check, 0 ms**: renormalise the 1.28× relief sd, or confirm the amplitudes were tuned with it.

**Scale.**
- Tooth and fibres: 25 µm fibre width; 0.05-0.3 mm tooth. Visible only through slope and cavity shading at ≥ 2 px,
  and through roughness below that.
- Formation flocs: 1-30 mm. Always resolved, scale-free (1/f-like).
- The diffuse MTF removes relief finer than about 2πd: 0.25-0.7 mm for d = 40-110 µm. That is why white printer paper
  looks smooth under soft light and only raking or occlusion reveals it.

**Illustration ideas.**
1. One relief profile (0.125 mm and 1 mm bumps) lit by a lamp sweeping from 90° to 10° elevation. Contrast rises toward
   3.7 % / 0.72 %, the raking photo's values.
2. Diffuse light on the same profile: a slope-only shader is flat; adding cavity occlusion brings the valleys back.
3. Formation contrast vs grammage: four swatches at 17, 45, 80 and 300 g/m², with contrast 2.2×, 1.33×, 1× and 0.52×.
4. Zoom slider, fit to macro: tooth goes from roughness (lobe width) to visible bumps at about 2 px.

### 3.4 Optical brighteners (OBA) under warm light

**Research.**
- *Office papers* (Coppel 2010):
  - FWA quantum efficiency is fairly constant;
  - more FWA shifts the paper toward green and saturates whiteness;
  - simultaneous contrast with neighbours changes perceived whiteness.
- *Effect size (fabric).* Instrumental CIE WI ranged from about 57 to 147.5 across brightener levels and UV settings.
  Perceived whiteness tracked the metrics well only with UV (r 0.95 with full UV against 0.60 without, D65) (Lin, Shamey &
  Hinks 2012). Treat it as an order of magnitude.
- *LEDs.* Blue-pumped LEDs do not excite brighteners, and observers then ordered white samples essentially at random.
  Violet-pumped LEDs restored it (Houser et al. 2014; two co-authors worked for a violet-LED maker).
- *Standards.* ISO 11475 and 11476 tie paper whiteness to the illuminant's UV content.

**Now.** Paper white is a fixed `baseColor` per paper. No light carries UV.

**Gap.** The render-gap report found **no gap** in white R/B under warm presets. OBA is therefore a correctness item for
daylight presets and for OBA paper beside non-OBA paper (kraft, newsprint, cream), not a visible error today.

**Do.**
- **R-19** (CPU, 0 GPU ms).
  - Per-light `uv` weight: window and daylight high; halogen and tungsten low; candle, fire, warm LED string, blue-pumped
    LED bulbs and the phone-flash LED 0. The phone-flash value is inferred.
  - Per-paper `oba`: printer, copy and cardstock high; kraft, newsprint, parchment and cream 0.
  - Add `oba·Σ(uv_i·E_i)/E_tot` as a small blue emission folded into the per-piece paper colour uniform. Size it to about
    Δb* −5 to −10 under daylight (unverified target, Q6).

**Scale.** Not spatial; illuminant-dependent only.

**Illustration ideas.**
1. Two sheets, office (OBA) and recycled (none), under daylight, halogen, warm LED and candle. The office sheet is bluer
   only under daylight.
2. A spectrum strip: UV 350-400 nm absorbed, re-emitted at 420-470 nm. Blue-pumped LED spectra start above 420 nm.
3. Simultaneous contrast: the same cream sheet beside a blue-white sheet and beside a grey one.

### 3.5 Wet glue darkening

**Research.**
- *Water in the pores* lowers the fibre/medium index ratio from 1.53 to 1.15.
  - Diffuse interface reflectivity falls from 0.096 to 0.035, i.e. S ≈ 0.36× dry (Scallan & Borch 1973; diffuse Fresnel
    average, derived, matches their Judd table).
  - The normal-incidence 9× drop does not apply to diffuse light.
- *Measured transmission gain.* A soaked sheet transmits about ×3 more in visible light (3-8× over the spectrum, ethanol)
  (Hernádi, Huszár & Lengyel 1977).
  - Water did not raise transmission of hard-sized paper.
  - Re-dried paper is slightly more opaque.
  - Their ×24 for n ≈ 1.49 liquids is at 370 nm and needs full pore fill: an upper bound for dried glue.
- *Front and back.* A wet spot is darker under front light and brighter under back light. Subsurface liquid is the main
  cause of darkening; a surface film adds a glazed look (Jensen, Legakis & Dorsey 1999).
- *Film on top.* A liquid film traps diffusely reflected light (p ≈ 0.475 for water). Seen through the film, the albedo
  is `ρ_w = (1−R1)(1−a′)(1−p)/(1−p(1−a′))` with a′ = 1.07(1 − ρ) (Lekner & Dorf 1988). Derived ratios with R1 0.02:

  | Dry albedo ρ | ρ_w/ρ |
  |---|---|
  | 0.9 | 0.89 |
  | 0.8 | 0.81 |
  | 0.7 | 0.74 |
  | 0.5 | 0.61 |
  | 0.35 | 0.52 |
  | 0.2 | 0.40 |

  For PVA, p is likely 0.54-0.58 (extrapolated).
- *Keep two terms.* The bulk soak (forward scattering, Twomey, Bohren & Mergenthaler 1986) and the top film are separate
  effects.

**Now.**
- `glue/shaders.ts` (395-474): glue stick `col = satur(C, 1+0.3·wet)·(1 − 0.2·wet)`; PVA `satur(Cr, 1+0.45·wet)·(1 − 0.2·wet)`
  plus haze, refraction rim and caustic.
- piece.ts adds `col *= 1 − w0·u_wet·0.07·(1−stiff)·(0.6+0.8·pf.f)`.
- The darkening is the same ratio (0.80) for every albedo.
- The contactdesign contract replaces this with a KM scatter drop, `frontFilmRatio` (re 0.07, no a′ term) and an
  interface ratio. Its ratios are 0.85 / 0.64 / 0.54 at ρ 0.9 / 0.5 / 0.2 (derived).

**Gap.** Gap 13: glue barely changes the paper in renders. GT:
- photo `06/glue-stick__damp-translucent-glue-band-folded-paper`: a damp band, darker and translucent;
- photo `09/show-through__wet-printed-paper-goes-translucent`;
- scan `22/label-over__library-pocket-and-date-slip-spot-glued`.

**Do.**
- **R-10** (glue program and the S2 PIECE wet path; about 6 ALU).
  - Replace `(1 − 0.2·wet)` with the Lekner-Dorf ratio per channel, applied only where the liquid reaches the viewed face
    (S2's `strikeThrough`).
  - Use the full a′ form. It darkens dark paper to 0.40, where the contract's simpler form gives 0.54.
  - Let the bulk soak raise T and lower R through KM (S2), with no separate darkening hack.
  - Do not apply both darkenings at full strength on the same pixel (critic note). Lekner-Dorf describes a liquid layer
    *on* the surface; the KM S-drop describes liquid *in* the pores. On strike-through pixels the KM path already lowers
    R. Apply the Lekner-Dorf ratio only where a free film sits on the viewed face (wet surface, or a dried glossy film),
    or blend the two so the combined ratio on white stays inside RG11's 0.70-0.80. Check this with RG11 before shipping.
  - Add the sign test: under back light a wet patch must be brighter than dry.
- The drying optics should run faster than cockle (pores first, fibres later: Alava & Niskanen 2006). Use separate time
  constants for `u_wetF` and cockle.

**Scale.**
- Film darkening is spatially sharp: it follows the glue footprint and the bead (0.5-3 mm).
- Soak darkening spreads by wicking (mechanics strand) and sharpens show-through. Water cuts lateral diffusion
  (Norman & Wahren 1973).

**Illustration ideas.**
1. Ratio curve ρ_w/ρ against ρ from 0.05 to 0.95, with today's flat 0.80 line and the contract's line overlaid.
   It shows why white barely changes and kraft goes deep brown.
2. A light path in a water film: a diffuse ray is trapped by total internal reflection (47.5 %) and has another chance to
   be absorbed.
3. Front-lit vs back-lit wet patch: dark in front, bright behind, on the same sheet.
4. Interface reflectivity for dry vs wet fibre walls (0.096 → 0.035) as a bar pair, with "3× fewer scattering events".

### 3.6 Cut-wall and edge lighting

**Research.**
- *Thin skins.* A full-tone offset ink layer is about 1 µm. A dry 400 % print (four inks) is 1.3-1.4 µm.
  - So the wall of printed paper is > 97 % core (derived).
  - Coated skins are about 7-24 µm per side (derived from Ström's composition) (Ström 2005).
- *Inkjet* sits in the top layer of uncoated paper, so the core is still white (Li et al. 2015, qualitative).
- *Board cores.* Recycled-centre board can have a darker centre ply. The 0.4-0.5 under 0.8-0.9 values are illustrative
  inputs, not measurements; SBS and white cardstock have white cores (Norman & Wahren 1973).
- *Walls are dyed bulk seen edge-on.* They should be paler and less saturated than the face (Neuman et al. 2011).
- *Edge glow.* In-plane spread is 1.5-2.3× the through-thickness spread (Pini et al. 2024), which supports light piping.

**Now.**
- `cutEdge` (paper.ts) mixes a core band into **albedo before lighting**:
  - knife bw 0.02 + 0.035·sk mm;
  - scissors (0.05 + 0.16·sk + 0.1·cutRough)·(0.45 + 1.1·n1) mm;
  - bevel width clamp(thick·1.3, 0.07, 0.35) mm.
- The lip adds `rg.rim·bevel·lipW`.
- piece.ts 571-575 says coloured sheets show no light outline.

**Gap.**
- Gap 3: core L* 82.5-88.9, independent of light, +31 L* on the shadow side.
- In the render-gap edge renders, 8-35 % of boundary pixels carry a core band, with p90 width up to 0.54 mm.
- In photo `16/stack__scattered-white-cards-top-down` the profile across a lit edge runs:
  open paper 0.70 → one bright 1-px lip 0.87 (1.25×) → crevice 0.03 (about 0.04 of open paper) → recovery
  (linear Y, from the render-gap profile).
- Gap 12: torn cores are uniform on both sides; real tears show a white band on one face only, 0-4 mm wide
  (mechanics: PAPER_MECHANICS.md).

**Derived geometry.**
- From the camera at 1.4 × diagonal, the off-axis view angle at a 5×7 card corner is 19.7°. A vertical wall of
  thickness t therefore projects to at most t·tan(19.7°) = 0.36 t:

  | Stock | Thickness | Projected wall (max) | At 85 µm/px |
  |---|---|---|---|
  | Printer | 0.1 mm | 36 µm | 0.4 px |
  | Cardstock | 0.3 mm | 0.11 mm | 1.3 px |
  | Cardboard | 1.5 mm | 0.54 mm | 6 px |

- The visible "core" of a cleanly cut sheet seen from above is therefore a sub-pixel lit lip: bevel, burr and rounding.
  It is not a 0.2-0.5 mm white band. Wide white bands are physical only for crushed or dull-scissor bevels, delaminated
  card and tears.

**Do.**
- **R-08** (PIECE_FS, with edges S3; about 15 ALU).
  - Move the core out of albedo. Shade it with a tilted wall normal: S3's lit wall at 30-70 % coverage.
  - Width = projected wall + bevel, in mm: t·tan(θ_view) + bevel (knife bevel 0.01-0.03 mm est.; scissors crush
    0.03-0.15 mm est.).
  - Apply the Neuman grazing term to the wall colour. A dyed wall is paler and less saturated, so the "no outline" rule
    for coloured sheets should change to "a dim, desaturated lip on the lit side" (verify against GT, Q3 of the optics
    notes).
  - Cardboard and greyboard get a darker centre ply as a per-paper option.
  - Edge glow 1.2× wider where the wall normal is along the grain.

**Scale.**
- The wall is sub-pixel below about 0.25 mm thickness at fit and export zoom, so shade it as integrated coverage.
- Ink skin (1 µm) and coating skins (7-24 µm) never form a visible band, even in macro at 10 µm/px, except as a faint
  grey middle on coated card.

**Illustration ideas.**
1. A cross-section of printed 80 g/m² paper to scale: 100 µm core, 1 µm ink skin. The skin is a hairline.
2. The camera-to-wall view angle across the card, 0° at the centre to 19.7° at the corner, with the projected wall
   width for 0.1, 0.3 and 1.5 mm stock.
3. Edge profile from the white-cards photo, re-drawn as a simple chart: 0.70 → 1-px lip 0.87 → crevice 0.03 → recovery
   by about 3 mm.
4. Lit-wall toggle: the core as albedo (glows in shadow) against the core as a lit wall (bright toward the lamp, dark away).

### 3.7 Contact shadows and AO between layers

**Research.**
- *View factor beside a step.* The hidden-sky fraction at distance x from a wall of height h is
  `F(x) = ½(1 − x/√(x²+h²))`: 0.5 at the foot, 0.146 at x = h, integral h/2 (standard view factor; realtime notes Part 3).

  | x \ h | h 0.1 mm | h 0.3 mm | h 1 mm | h 3 mm |
  |---|---|---|---|---|
  | 0 | 0.50 | 0.50 | 0.50 | 0.50 |
  | 0.1 mm | 0.15 | 0.34 | 0.45 | 0.48 |
  | 0.3 mm | 0.03 | 0.15 | 0.36 | 0.45 |
  | 1 mm | 0.00 | 0.02 | 0.15 | 0.34 |
  | 3 mm | 0.00 | 0.00 | 0.03 | 0.15 |

- *Ambient obscurance* (Zhukov, Iones & Kronin 1998).
- *GTAO* solves the AO integral exactly for height fields (Jimenez et al. 2016). Its multi-bounce fit is
  `a = 2.0404ρ − 0.3324; b = −4.7951ρ + 0.6417; c = 2.7552ρ + 0.6903; v′ = max(v, ((va + b)v + c)v)`.
  - White paper (ρ 0.88) keeps 0.93 at v 0.7 and 0.85 at v 0.5 (derived).
  - Coloured paper gets *more saturated* in contact zones.
  - XeGTAO costs about 0.56 ms at 1080p on an RTX 2060 (full res, 18 spp).
- *Colour bleed.* One-bounce colour from occluders (Ritschel, Grosch & Seidel 2009).
- *Contact judgements* (Madison et al. 2001): shadow alone or interreflection alone each improved them; both together were
  best; with no cue, judgements were at chance.
- *Mutual illumination* in a folded card is perceived and discounted only when geometry explains it (Bloj, Kersten &
  Hurlbert 1999).
- *Diffuse light* makes dark mean deep (Langer & Bülthoff 2000).
- *Shadow offset* is read as height (Mamassian, Knill & Kersten 1998; Kersten, Mamassian & Knill 1997).

**Now.**
- SHADOW_FS uses a 13-tap disc for direct coverage, `pen = (0.12 + dh·sPar·softMul)·pxPerMm`.
- `rem = sTint·s·u_strength·mix(1, 0.62, 1 − exp(−dh/14))`, where u_strength = style shadowStrength (0.35-0.95) × opacity.
- AO: `aoR = (0.12 + 0.45·dh)` mm, strength `(1 − exp(−dh/0.35))·u_aoStrength`, darkening by `0.22-0.32·ao`. It is grey,
  omnidirectional and applied to all light, through a multiplicative blend (Renderer.ts shadow-pass uniforms
  `u_strength`/`u_aoStrength`, about lines 1520-1541 at review time). Today `u_aoStrength = shadowStrength × opacity`.

**Gap.**
- Gap 1: the shadow-side crevice minimum is 0.71-0.81 of open paper in renders against 0.02-0.12 in the photos
  `16/stack__scattered-white-cards-top-down` and `02/layered-figures__stacked-colored-paper-corners`. The lit-side halo
  is 0.96 in renders and 1.0 in photos.
- Gap 2: renders have a raised plateau with a hard outer edge 0.17-0.25 mm wide. In the photo, light recovers 50 % at
  about 1.5 mm and 90 % at about 3 mm.
- Gap 14: no near-field colour bleed.
- Resolution of an apparent disagreement:
  - The view-factor estimate says today's AO darkens white paper about 2.7× more than ambient-only physics on the *lit*
    side. The photos say the *crevice* is far darker than the render.
  - Both are true. The dark crevice is the **direct-light umbra**, floored at the ambient share. Today's umbra is
    capped by the style strength. The grey AO meanwhile over-darkens the lit side.

**Do.**
- **R-01** (CPU uniforms; 0 ms).
  - `u_strength` ≈ 1 (times layer opacity), with the style kept only as a ±20 % artistic trim, for example
    `opacity·(0.8 + 0.2·styleTrim)`. Do **not** set it to `1 − ambientShare`: `u_sTint[i] = colV[i]/Etot` (light.ts:657)
    already scales the removed light by that lamp's share of the total, so multiplying by `1 − ambientShare` again would
    leave the crevice too light by that factor (critic correction; matches `insights_render.md` R-01).
  - `u_aoStrength = ambientShare` (E_amb/E_tot at the card centre, from computeRig).
  - The `mix(1, 0.62, …)` far-field fill should come from the rig's bounce share, not a constant.
- **R-07** (SHADOW_FS; about 0.01-0.03 ms; within its 70 ms compile ledger).
  - Replace the AO falloff with the view-factor profile F(x) for x measured from the caster edge in mm. Take h from the
    height buffer.
  - Make it one-sided (S3): sample at `p + k·dirToLight·min(dh, 0.3)`, ×0.2 on the lit side.
  - Apply the Filament multi-bounce with the *caster* albedo, which is the visible wall colour:
    `v′ = v + (1 − v)·kb·ρ_caster`, kb 0.5-0.7 (est.). This needs **one new coarse `u_albedo` tap** at the AO centre.
    The existing `casterT` tap cannot be reused: it runs only when `u_Tw > 0.005 && s > 0.002` (translucent casters in
    direct shadow) and it samples the shadow-offset point q, not the contact edge (shadow.ts, critic check).
  - This adds the interreflection half of the contact cue (Madison et al. 2001).
- **R-22, AO_FS** (later; 0.1-0.3 ms est.). A half-res height-field GTAO plus colour bounce on the final height buffer.
  It retires the 13 AO taps per SHADOW pass and is exact in multi-layer corners. Deterministic: fixed slices and no
  temporal filter. Needs a copy of the composited colour (one output, so a separate program).
- Animations: write lifted heights every frame so shadows slide and widen. Never fade shadows by opacity
  (Kersten et al. 1997).

**Scale.**
- AO width scales with the step height h:

  | Case | h | AO band |
  |---|---|---|
  | Glued sheet | 0.1-0.3 mm | 1-4 px at fit |
  | Foam pad | 1-3 mm | resolved: 0.5-3 mm wide |

- Below about h = 0.3 mm the contact cue is a line (AO plus a 1-px wall). Above about 1 mm the directional shadow's
  offset h·cot(elevation) dominates: 1.1 h at 42°, 2.2 h at 24°.

**Illustration ideas.**
1. The view-factor curve F(x) for h 0.1, 0.3, 1 and 3 mm (the table above), as an interactive plot with an h slider.
2. Multi-bounce: one patch of white, red and black paper at visibility 0.5; white keeps 0.85, black about 0.5.
   Coloured contact zones saturate.
3. The contact cue test: a sheet glued flat vs on a 3 mm pad, with (a) no cue, (b) shadow only, (c) colour bleed only,
   (d) both (after Madison et al.).
4. Measured edge profile (photo) against today's render against the fixed render, as three lines across the edge.

### 3.8 Area lights, soft shadows and card-scale falloff

**Research.**
- *Penumbra width* (PCSS, Fernando 2005): w = gap·w_light/d_blocker; slope = tan(source half-angle).
- *Realism of shadow softness* (Rademacher et al. 2001):
  - CG experiment: P(real) .38 at 0° against .72 at 1.5°, then flat (n = 7).
  - Real photos: a small log trend, .47 → .62 (p 0.038).
- *Kluge & Staadt 2024* (preprint): a 1° shadow under a real light of about 5.9° × 3.2° was rated worst (d ≈ 1.5-1.7).
  5°, 10° and HDRI did not differ. The finding is about *mismatch*, not a 5° threshold.
- *LTC* gives physically shaped area-light highlights in closed form (Heitz et al. 2016). The cost is mostly compile.

**Now.**
- Source radius `a = D·(0.06 + 0.26·soft)`.
- Shadow slope `sPar = clamp(0.06 + 0.26·soft, 0.02, 0.6)`.
- Highlight half-angle `0.1 + 0.3·soft` rad (fairy 0.04, candle 0.05).
- Flash uses its physical size.
- Penumbra floor 0.12 mm.
- Card falloff tempered so the flat-white range is ≤ 12 % × unevenness (scene.ts:186; tests require ≤ 6 % ×
  unevenness).
- Preset softness and distance:

  | Preset | Softness | Distance |
  |---|---|---|
  | Christmas evening | 0.5 | 2.8 m |
  | Candlelight | 0.35 | 0.7 m |
  | Fire | 0.6 | 2.2 m |

**Gap.**
- Gap 2 (penumbra and plateau, above).
- Gap 6: card falloff is 0.8-2.9 %. Photos show 6-43 %; photo `16/night-lamp__sheet-pen-figure-warm-lamp` has 43 %, with
  R/B rising 1.16 → 1.42 toward the dark end.
- Derived irradiance range across a 127×178 mm card (inverse square × cosine; (max − min)/mean). The range depends on the
  lamp azimuth relative to the card: the first column is the minimum over azimuth, the second the maximum (critic
  re-derivation; the presets' own azimuths, sceneData.ts, fall in between):

  | Preset | Range, best-case azimuth | Range, worst-case azimuth |
  |---|---|---|
  | Christmas lamp (42°, 2.8 m) | 10.2 % | 17.4 % |
  | Candle (28°, 0.7 m) | 49 % | 78 % |
  | Fire (24°, 2.2 m) | 16 % | 27 % |
  | Kitchen (68°, 2.2 m) | 6.7 % | 11.1 % |
  | Window (35°, 3 m) | 10.5 % | 17.9 % |
  | Softbox (50°, 2.6 m) | 9.6 % | 16.2 % |

  The cap therefore hides most of the physical falloff and all of the candle's.
- Gap 7: coplanar tone differs by +0.6 % in renders and 26 % in the photo. Derived: a tilt δ changes irradiance by
  ≈ tan(i)·δ, i.e. 5.8 % for 3° under a 42° lamp. The photo's 26 % likely also includes curl and sheen.

**Do.**
- **R-02** (light.ts; 0 ms).
  - `sPar_i = tan(half_i)` from the physical source size and distance for every lamp, as for the flash, and use the same
    `half_i` for `u_lShp.x`.
  - Candle flame: about 10-15 mm (est.), so about 1° at 0.7 m: crisp shadows, as candle photos show.
  - Drop the penumbra floor from 0.12 to 0.04 mm (S3).
- **R-03** (scene.ts, light.ts; 0 ms).
  - Physical inverse-square falloff for lamp, candle and fire. Replace the 12 % × unevenness cap with a cap of 25-50 %
    (candle) and let "unevenness" scale toward physics.
  - The warm R/B shift toward the dark end follows from the key-to-ambient mix and needs no extra code.
  - Update `scene.test.ts` and `sceneContract.test.ts`; no backward compatibility is needed.
- **R-11, micro-tilt** (above): it also creates coplanar tone variation of 1-6 % under a 42° key (derived).
- **R-24, LTC** (later): only when gloss, foil and glitter become a priority. Prototype in TABLE_FS first to measure the
  ANGLE compile.

**Scale.**
- Full penumbra width = 2·h·tan(half):

  | Source | h 0.1 mm | h 3 mm |
  |---|---|---|
  | Christmas lamp, half 0.188 rad | 0.04 mm | 1.1 mm |
  | Candle, about 0.009 rad | 2 µm | 0.05 mm |

  A glued sheet's shadow is always a line; only foam-pad heights resolve penumbrae.
- Falloff is a whole-card (100-200 mm) effect: candles and close lamps change character from "flat" to "pool of light"
  below about 1 m.

**Illustration ideas.**
1. A lamp-size slider (1°-40°) showing a 3 mm-high card edge's shadow and the same lamp's highlight in a glossy print,
   locked together. Today's mismatch is a ghost overlay.
2. A falloff heat map on a 127×178 mm card for candle 0.7 m, lamp 2.8 m and window 3 m: 49 %, 10 %, 10.5 %.
3. The Rademacher result as a simple dot chart: P(real) .38 at 0° rising to about .7 by 1.5°.
4. Tilt-to-tone: a 3° tilt under a 42° lamp changes brightness by about 6 %.

### 3.9 Print and ink appearance per paper

**Research.**
- *Paper light spread* (Ukishima et al. 2009): `MTF = 1/√(1+(2πfd)²)`, with measured d:

  | Paper | d |
  |---|---|
  | Gloss-coated offset | 0.041 mm |
  | Matte-coated | 0.047 mm |
  | Semi-gloss-coated | 0.051 mm |
  | Uncoated offset | 0.083 mm |
  | Glossy inkjet | 0.106 mm (unit unconfirmed) |

  - The glossy-inkjet value appears as "d = 0.0106" with no unit in the revised manuscript (550 nm). It equals 0.106 mm
    only if the unit is cm; confirm it in the published version before using it (critic check).
  - Isotropic on the inkjet paper.
  - The wavelength dependence is not significant, per the authors.
  - Print CTF = (1 + MTF)/2, so fine-pattern contrast never falls below ½ (Inoue, Tsumura & Miyake 1998).
- *No global Yule-Nielsen n* fits all processes and papers: fits range 1.5-10 (Hébert & Hersch 2015).
- *Between the dots.* Paper between dots is darker than bare paper, and dots are lighter than the solid (Nyström 2011).
- *Characterisation data* (FOGRA39 coated, FOGRA29 uncoated, IFRA26S newsprint; D50, 45/0). Solid inks as linear-RGB
  transmittance relative to paper:

  | Ink | Coated | Uncoated | Newsprint | Gluesday (coated / newsprint) |
  |---|---|---|---|---|
  | C | (0, .354, .772) | (0, .381, .744) | (.026, .501, .852) | (0, .42, .87) / (.066, .394, .745) |
  | M | (.798, .004, .216) | (.796, .087, .288) | (.882, .175, .399) | (.85, .02, .27) / (.729, .082, .277) |
  | Y | (1, .851, 0) | (1, .819, .036) | (1, .861, .124) | (1, .88, .02) / (.92, .82, .07) |
  | K | .024 | (.089, .076, .069) | (.150, .140, .132) | .022 / .035 |

  - TVI at 50 %: coated 14-17 %, uncoated 19-22 %, newsprint about 26 %.
  - Newsprint paper white is #dad4cb; maximum chroma about 62.
  - C+M and CMY overprints on uncoated and newsprint are 1.3-1.5× lighter than the product of solids; C+Y and M+Y are not.
- *Press variation.* Between 102 newspapers (different presses), solid density SD ≈ 0.055 and 50 % TVI SD ≈ 7 points
  (Seymour & Stanton 2011). This is not within-run variation.
- *Misregistration maxima*: 80-100 µm coated offset, 150 µm newsprint, 200-250 µm flexo (Oztan, Sharma & Loce 2005).
- *Ink layers*: offset ink about 1 µm, no relief (Ström 2005); toner 2.5-5 µm with differential gloss 5-60 GU (Wang 1999;
  Häkkänen et al. 2023).
- *Inkjet* edge raggedness is about 20 µm on plain paper (Briggs, Klein & Tse 1999). Office-paper solid densities are
  0.6-0.86× photo paper (Perales et al. 2009).
- *Ink oil* lowers newsprint scattering by 13-17 % at 2 g/m² (Larsson & Trollsås 1973), so print-through exceeds what
  opacity alone predicts.

**Now.**
- PRINT library (paper.ts): `inkT` multiplies `mix(1, ink, cov)`.
- Newsprint has "dull" 0.22 and K 0.035.
- `htScreen` uses a cos-cos dot with a Nyquist fade `smoothstep(0.28, 0.5, pixMm/cellMm)`.
- screenT gain: newsprint 0.3; halftone 0.12 + 0.2·inkAbs.
- Misregistration: newsprint 0.09 mm, riso 0.28 mm, halftone none.
- No optical gain. Magazine default 86 lpi (render-gap).

**Gap.**
- Gap 15: magazine halftone at 86 lpi against about 150-200 lpi in photo `14/coated-paper__halftone-print-microscope`.
- Newsprint GT: photo `09/newspaper-halftone__coarse-cmyk-face-on-newsprint__flickr-joshi`, photo
  `09/newspaper-text__column-text-on-newsprint-fibers__flickr-joshi`, photo `08/newsprint__macro-halftone-red-ink-fibers`.

**Do.**
- **R-04** (constants; 0 ms).
  - Per-condition ink tables (coated, uncoated, newsprint) in `paper.ts PRINT`.
  - Newsprint paper #dad4cb; magazine default 150 lpi; magazine misregistration ≤ 0.1 mm max; newsprint ≤ 0.15 mm.
- **R-15** (PIECE print block; about 20 ALU; moderate compile risk inside the switch).
  - Optical gain: `T = M·T_md + (1 − M)·t_px·t̄` with `M = 1/√(1+(2π·d/cell)²)`. Take d from `PaperSss.ellMm`:
    printer 0.07 → 0.083; magazine 0.04 matches 0.041; glossy-photo 0.03 against 0.106 measured for glossy inkjet is
    unresolved (Q2).
  - Physical gain: about 0.25-0.3 (coated) and 0.6-0.8 (newsprint) in `d + g·d(1−d)`, applied to a prepress-compensated
    separation (Q1).
  - Use 8 Neugebauer primaries per condition, not trap exponents.
  - Per newspaper *source*, draw solid density (SD 0.055) and TVI (SD 7 points) once.

**Scale.**

| Feature | Size |
|---|---|
| Halftone cell, 150 lpi | 0.17 mm |
| Halftone cell, 85-100 lpi | 0.25-0.3 mm |
| Misregistration | 80-250 µm |
| Inkjet raggedness | 20 µm |

- At fit zoom, 150 lpi cells are sub-pixel: what matters there is the **cell average**, which optical gain changes by
  +2 to +13 % at 50 % (derived). Dots appear above about 3 px per cell.
- M is a property of the paper (d), not of the pixel. It must stay identical across zoom (determinism).

**Illustration ideas.**
1. Optical dot gain: a 50 % cell on gloss-coated vs uncoated paper, with light paths spreading 41 vs 83 µm, plus a chart
   of M against lpi (85-200) for d 0.041, 0.083 and 0.106 mm.
2. Newsprint vs magazine black: swatches at linear 0.15 vs 0.024 of paper, with paper whites #dad4cb vs FOGRA39 white.
3. Misregistration at true scale: 0.1 mm and 0.25 mm plate offsets at 1×, 4× and 16× zoom, showing that only edges fringe.
4. Overprint lightness: blue (C+M) on coated vs newsprint against the multiplied prediction (1.0× vs 1.33×).

### 3.10 Specular aliasing

**Research.** Add the pixel footprint's normal variance, from screen-space derivatives, to the NDF roughness and clamp it
(Kaplanyan et al. 2016). Projected-space variants fix grazing and silhouette errors (Tokuyoshi & Kaplanyan 2019, 2021).
Glints need dedicated filtering (Chermain et al. 2021). LEAN mapping keeps slope moments under mipmapping
(Olano & Baker 2010).

**Now.** The Toksvig-like widening covers texture relief: peel, c2/c3 crumple, `lostSlope`. Geometric normals that change
inside a pixel are not covered: cut-edge bevel, creases, c1 ridges, curls and flaps.

**Gap.** Not in the still-frame render-gap. It will show as shimmer in peel, rip and crumple animations, and at fit zoom on
glossy bevels.

**Do.**
- **R-12** (`shadePaper`; about 10 ALU, no taps): `blur′ = min(√(blur² + σ²(|dN/dx|² + |dN/dy|²)), blur + κ)`.
  - Start from σ² 0.15 and κ 0.2. Filament's values act on α², not on radians, so they are only starting points.
    Tune on a moving bevel.
  - Deterministic: it depends only on geometry and zoom.
- Later (no REQ id yet): LEAN slope moments would cut relief taps from 6 to about 4 and make viewport and export specular
  match exactly.

**Scale.** It matters when a geometric normal turns by more than the lobe width within one pixel: a bevel 0.07-0.35 mm
wide is 1-4 px at fit zoom, and creases are under 1 px.

**Illustration ideas.**
1. A glossy bevel at 4 px/mm vs 12 px/mm, with and without footprint widening. Flicker is shown as a frame strip.
2. A pixel footprint drawn over a normal field: the spread of normals inside the pixel becomes lobe width.

### 3.11 Perception cues and the measurement harness

**Research.**
- Shadow softness has a small effect on photos and a big one on CG from 0° to 1.5°. Surface roughness is the strongest
  factor (Rademacher et al. 2001).
- Mismatched hard shadows are worst (Kluge & Staadt 2024).
- Shadows and interreflection are both contact cues (Madison et al. 2001). Mutual illumination is expected
  (Bloj et al. 1999).
- Luminance and sub-band skewness track perceived gloss and darkness (Motoyoshi et al. 2007).
- Realism ratings fall off as Gaussians with σ 2.99 stops (luminance), 64.9 mired (CCT) and 0.97 stops (saturation)
  between composited zones (Xue et al. 2012).
- Machine classifiers catch 98.8 % of photorealistic CG (Lyu & Farid 2005). Local fractal dimension and per-tone gradient
  statistics separate CG from photos (Ng et al. 2005). These are CG detectors, not validated predictors of human ratings.
- Shading outweighs colour at low resolution (Fan et al. 2014). This supports ranking layer-scale shading first.

**Now.** The compare tool uses HP energy and zone checks (capture design).

**Gap.** All 15 gaps are measured with ad-hoc statistics. A standing harness would catch regressions.

**Do (0 runtime ms):**
- per-patch luminance skewness and one band-pass (0.2-1 mm) skewness;
- zone means (shadow, mid, highlight) of luminance, CCT and saturation;
- local fractal dimension per 64×64 block;
- mean gradient per luma tercile.

All are compared with GT photos at equal px/mm. Keep table-to-card CCT mismatch under 30 mired.

**Illustration ideas.**
1. Skewness: the same paper patch with and without sparkle specks, and the histogram tail that makes it read glossy.
2. A "real or not" gallery: hard vs 1.5° shadows, smooth vs rough card, after Rademacher's conditions, with our own renders.

### 3.12 Camera noise and depth of field (brief)

- **Noise.**
  - Raw noise is `N(x, λ_read + λ_shot·x)`. λ_shot ≈ 0.004 gives 8/255 at mid-grey after a 1/2.2 encode, which matches
    "Noise 1.0 = 7.6/255" (Brooks et al. 2019; Foi et al. 2008).
  - The curve falls from shadows to highlights, and the highest-WB-gain channel is noisiest (blue under tungsten).
  - **R-20**: compute `u_nShape` and per-channel amplitudes on the CPU (0 ms).
  - Chroma grain should partly follow luma grain (AV1 film grain, Norkin & Birkbeck 2018).
- **Depth of field.**
  - Thin lens `c = A·(s0/z0)·|1 − z0/z1|` (Held et al. 2010).
  - A 3 mm foam pad blurs 0.6 px at f/2.8 from 0.5 m, so layers never defocus in a top-down shot.
  - A background 1 m behind gives a disc 5.7 % of frame width at f/1.8, matching the capture design's 5 %.
  - Blur must follow the real depth gradient, never a screen ramp.

**Illustration ideas.**
1. Noise vs brightness, physical curve against a mid-tone-peaked curve.
2. A thin-lens calculator: f-number and distance → blur in mm and % of frame for a 3 mm pad and a 1 m background.

---

## 4. Scale: what changes character, and minimum feature sizes

| Phenomenon | Physical size | Below this it changes character | At fit zoom (53-127 µm/px) |
|---|---|---|---|
| Transport length ℓ* | 15 µm (through), 22-34 µm (in-plane) | Never resolved | Sets d and the glow |
| Paper light spread d | 41-106 µm | Relief finer than 2πd (0.25-0.7 mm) loses diffuse contrast | Resolved only via MTF |
| Ink skin / coating skin | 1-1.4 µm / 7-24 µm | Never a band | Invisible |
| Fibre width | about 25 µm | Fibres read as texture, not lines | Sub-pixel |
| Tooth | 0.05-0.3 mm | Below about 2 px: roughness (lobe width), not bumps | 0.5-6 px |
| Meso gloss facets | ≥ 0.2 mm | Below about 2 px: lobe width | 2-4 px |
| Halftone cell | 0.17 mm (150 lpi), 0.3 mm (85 lpi) | Below about 3 px/cell: cell average with optical gain | Sub-pixel to 6 px |
| Misregistration | 80-250 µm | Only edges fringe | 1-5 px |
| Projected cut wall | ≤ 0.36 t (36 µm printer, 0.54 mm board) | Sub-pixel lip: shade by coverage | 0.3-10 px |
| Show-through blur at contact | ≈ t (40-100 µm) | A sharp ghost; blur grows 0.3 mm per mm of gap | ≤ 1 px at contact |
| Contact AO band | ≈ h (0.1-0.3 mm glued; 1-3 mm foam) | Below 0.3 mm a line; above 1 mm offset dominates | 1-60 px |
| Penumbra (glued) | 2·h·tan(half), 2-80 µm | Always a line | ≤ 1 px |
| Penumbra (foam 3 mm) | 0.05-1.1 mm | Hard (candle) to soft (lamp) | 1-20 px |
| Formation | 1-30 mm | Scale-free; contrast ∝ gsm^−½ | Resolved |
| Card falloff | 100-200 mm | Near sources (< 1 m) give a pool of light | Resolved |
| Micro-tilt / cockle | 5-50 mm wavelength, 0.5-3° | Drives sheen and tone variation | Resolved |
| Glitter cell | 0.2-0.6 mm (RENDERING.md) | Below 2 px: glint AA needed | 2-10 px |

Rule of thumb: anything under 2 px must survive as **integrated brightness** (coverage) or **lobe width** (roughness),
never as aliasing. Anything above 2 px must be geometrically right.

---

## 5. Prioritised change list

Ranking is by realism gain per GPU ms and per compile ms.
- **Effort:** S = under a day; M = 1-3 days; L = a week or more.
- **Gates** refer to section 6.
- **Compile:** "0" means no shader change. "ALU" means a few lines in an existing program (measure with the ledger).
  "new" means a new small program.

| # | Change | Gaps | Owner (program / file) | GPU ms (est.) | Compile | Effort | Gates |
|---|---|---|---|---|---|---|---|
| R-01 | Umbra `u_strength` ≈ 1 × opacity (style only a ±20 % trim; `sTint` already carries the lamp share); AO strength = ambient share; far-field fill from the rig bounce | 1, 2, 6 | light.ts computeRig; Renderer.ts shadow-pass uniforms `u_strength`/`u_aoStrength` | 0 | 0 | S | RG1, RG2, RG3 |
| R-02 | Penumbra slope = tan(physical half-angle); the same half for highlights; floor 0.12 → 0.04 mm; candle about 1° | 2 | light.ts 625/656; SHADOW_FS constant | 0 | ≈0 | S | RG3, RG6 |
| R-03 | Physical inverse-square falloff for lamp, candle and fire; cap 25-50 %; update tests | 6 | model/scene.ts:186; light.ts tau; scene tests | 0 | 0 | S | RG5 |
| R-04 | Ink tables per condition (FOGRA39, FOGRA29, IFRA26); newsprint white #dad4cb; magazine 150 lpi; misregistration maxima | 15 | paper.ts PRINT; papers.ts | 0 | ≈0 (constants) | S | RG15, RG16 |
| R-05 | Formation and mottle ∝ (80/gsm)^½; dyed CV ≤ 0.8 % at 1-4 mm | 9 | papers.ts SURF | 0 | 0 | S | RG8 |
| R-06 | Scanner preset: one-sided lamp about 45°, ambient about 0.2-0.3 | 4 | model/sceneData.ts scanner preset | 0 | 0 | S | RG10 |
| R-07 | One-sided view-factor AO plus caster-colour bounce (kb 0.5-0.7); +1 coarse `u_albedo` tap at the AO centre (the existing `casterT` tap is conditional and offset) | 1, 2, 14 | SHADOW_FS (shadow.ts) | +0.01-0.03 | ALU + 1 tap (≤ 70 ms ledger) | M | RG1, RG2, RG3, RG4 |
| R-08 | Cut core as a lit sub-pixel wall (width t·tanθ + bevel), grazing desaturation, board ply option, grain-wise glow | 3, 12 | PIECE_FS cutEdge (paper.ts EDGES) with edges S3 | +<0.01 | ALU (≤ 1.20× ledger shared with S1-S3) | M | RG4, RG13b |
| R-09 | Show-through blur at contact ≈ t; back-print footprint 0.07-0.1 mm; 1.2× along grain (uncoated) | — | piece.ts belowBlur / backPrintT constants | 0 | ≈0 | S | RG12 |
| R-10 | Lekner-Dorf albedo-dependent film ratio replaces (1 − 0.2·wet); front-dark/back-bright. Apply it only where a liquid or dried film sits on the viewed face; never stack it on the KM S-drop of strike-through pixels without RG11 (double count) | 13 | glue/shaders.ts; S2 wet path | +<0.01 | ALU (glue program) | S | RG11 |
| R-11 | Per-piece micro-tilt 0.5-3° (seeded) on N | 7, 8 | CPU (layout) plus 1 uniform in PIECE_FS | +<0.01 | ALU | S | RG17, RG6 |
| R-12 | Specular AA from dN/dx, dN/dy | (anim) | rig.ts shadePaper | +<0.01 | ALU | S | RG19 |
| R-13 | Two-scale gloss (coherent σ, wide lobe), roughness mottle; env tap from gloss ≥ 0.1 | 8 | rig.ts rigHi/envRefl; papers.ts; Renderer.ts `u_envTap` | +0.01-0.02 | ALU + 1 tap in a branch | M | RG6, RG18 |
| R-14 | Room bakes: zenith photographer and ceiling, darker night ceilings; foil crinkle ±30-40° | 8, 10 | environment.ts / environmentDefs.ts; foil normals | 0 (bake) | 0 / ALU | S | RG7, RG6 |
| R-15 | Optical dot gain via paper MTF (d = ellMm); physical gain; 8 Neugebauer primaries; per-source press draw | 15 | PIECE_FS print block (paper.ts PRINT) | +<0.01 | ALU in a switch (measure) | M | RG15, RG16 |
| R-16 | Cavity term (+1 `textureGrad` tap at a 4× footprint: forward differences of the existing taps cannot give curvature); stronger 0.05-0.3 mm octave | 4, 5 | paper.ts paperSurf; papers.ts amplitudes | +0.01-0.02 | ALU + 1 tap | M | RG9, RG10 |
| R-17 | Transmission mottle CV_T = F·b·s·w; stacked-sheet 1/T − 1 rule | — | PIECE_FS transmit branch; S2 cread coalescing | +<0.01 | ALU | S | RG13, RG14 |
| R-18 | Neuman grazing lift and desaturation in shadePaper | (walls, tilt) | rig.ts shadePaper | +<0.01 | ALU | S | RG4 |
| R-19 | OBA: per-light uv, per-paper oba, blue emission into paper colour | — | light.ts; papers.ts; Renderer.ts uniforms | 0 | 0 | S | RG20 |
| R-20 | Physical noise shape (Poisson-Gaussian, WB gains) | — | render/capture/uniforms.ts | 0 | 0 | S | RG21 |
| R-21 | Horizon (light-visibility) bake for crumple, cockle and emboss | 4 | crumple bake + 1 tap in the u_wrinkle branch | bake < 1 per light change; +0.01 | ALU + 1 tap | M | RG9b |
| R-22 | AO_FS: half-res height-field GTAO plus colour bounce; retire the 13 AO taps | 1, 14 | new program (render-ao) | +0.1-0.3, maybe net 0 | new (target ≤ 60 ms) | L | RG1-RG4 |
| R-23 | Oblique "photographed" camera (re-projection) for glints, walls and parallax | 8, 11 | Renderer cameraFor; capture | ? | ? | L | RG6b |
| R-24 | LTC area lights for gloss, foil and glitter | 8 | rig.ts (+2 samplers) | +0.05-0.1 | high (prototype in TABLE_FS) | L | RG6 |
| R-25 | Retro lobe for the phone-flash mode | — | rig.ts | +<0.01 | ALU | S (after Q1 photo) | — |

**Recommended order.**
1. R-01 to R-06: zero GPU and zero compile; they fix gaps 1, 2, 4, 6, 9 and 15.
2. R-07 together with edges S3, then R-08 inside S3's PIECE budget.
3. R-10 together with glue-wet S2.
4. R-09, R-11, R-12 and R-18: tiny ALU changes.
5. R-13, R-14, R-15, R-16 and R-17.
6. Later: R-21, R-22, R-23, R-24 and R-25.

**Total budget check.** R-07 to R-18 add about 0.05-0.1 ms at 4.2 MP (est.), well inside the 0.5 ms budget. Every PIECE_FS
item is ALU-only except R-13's tap, which sits inside an existing branch, and R-16's cavity tap in paperSurf (spend the
headroom S1 frees by moving six `u_glue` taps out of PIECE_FS on it first). R-07 adds one coarse texture tap to
SHADOW_FS (not PIECE_FS); measure it against the 70 ms render-shadow ledger.

---

## 6. Gates (renders against named ground truth)

All GT images below are marked `ground-truth` in their manifests. They are photos unless marked **scan**. Measure at
equal px/mm and in linear light, on paper-only patches unless stated.

| Gate | What | GT image(s) | Target | Today |
|---|---|---|---|---|
| RG1 | Crevice minimum on the shadow side of a step, as a fraction of open paper | `16/stack__scattered-white-cards-top-down__commons.jpg`; `02/layered-figures__stacked-colored-paper-corners__unsplash.jpg` | ≤ ambient share + 0.05; ≤ 0.30 under Christmas evening and Studio | 0.71-0.81 |
| RG2 | Lit-side halo at 0.5-2 mm from the edge | same | ≥ 0.99 of open paper | 0.96 |
| RG3 | Recovery outside the edge on the shadow side | `16/stack__scattered-white-cards-top-down__commons.jpg`; `16/single-sheet__curled-sheet-cast-shadow-macro__flickr.jpg` | 50 % at about 1.5 mm, 90 % at about 3 mm (±30 %) for matched height; no hard outer edge (max gradient ≤ 2× the photo's). First estimate the photo's step height (from shadow offset ÷ cot of the estimated light elevation, or from a known card thickness) and render at that height; without it the gate is not comparable | plateau with a 0.17-0.25 mm hard edge |
| RG4 | Edge lip | `16/stack__scattered-white-cards-top-down__commons.jpg`; `02/layered-figures__stacked-colored-paper-corners__unsplash.jpg` | Lit side: 1-px lip 1.1-1.3× open paper (photo 1.25×). Shadow side: never brighter than the face | core L* 82.5-88.9 everywhere, +31 L* in shadow |
| RG5 | Card-wide falloff (range over a 127×178 mm card, flat white) | `16/night-lamp__sheet-pen-figure-warm-lamp__flickr.jpg`; `16/notebook__spiral-graph-pad-page-falloff__commons.jpg` | Within ±25 % of the physical range for the preset's own azimuth (section 3.8 table spans best to worst azimuth: candle 49-78 %, lamp 10-17 %, fire 16-27 %, window and softbox 10-18 %); candle ≥ 35 % in any case; warm R/B rises toward the dark end (photo 1.16 → 1.42) | 0.8-2.9 % |
| RG6 | Glossy glint geometry | `16/postcard-photo-print__glossy-postcard-specular-pen__flickr.jpg`; `16/postcard-photo-print__glossy-instax-prints-white-table__flickr.jpg` | Kitchen preset (lamp 68°), with the lamp azimuth set along a card diagonal (the 107 mm mirror point is off the card otherwise): a glossy-photo piece at the corner toward the lamp shows ≥ 0.1 % clipped pixels. Other presets, top-down: zenith reflection modulates glossy pieces by ≥ 10 % luminance. RG6b: once R-23 exists, compare oblique shots directly with these photos | p99.9 141-158, no clipping |
| RG7 | Foil histogram | `08/metallic-foil__crinkled-flattened-foil__commons.jpg` | below 40 luma 4-10 %; above 250 luma 6-15 %; p50 140-190 (photo 7.3 %, 11.5 %, 165) | 0 %, 0-8 %, 120-222 |
| RG8 | Dyed formation and mottle CV at 1-4 mm | `08/construction-paper__kids-cutout-collage-flowers__flickr.jpg` | ≤ 0.8 % (target 0.5-0.8 %) | 1.3-2.2 % |
| RG9 | Raking tooth spectrum | `14/raking-light__coin-emboss-white-paper__flickr.jpg` | band ratio (0.125 mm : 1 mm) 5 ± 2; magnitudes within 2× of 3.7 % / 0.72 % at matched elevation (estimate the photo's raking elevation first, from the coin relief's shadow length; the band ratio is the robust part) | printer 0.10-0.19 % |
| RG9b | Crumple self-shadowing under a ≤ 30° key | `15/crease-shading__crumpled-white-packing-paper-diffuse__commons.jpg` | cast micro-shadows present on the far side of ridges. Measurable proxy: luminance skew of the crumpled region ≤ −0.3 and ≥ 2 % of its pixels below 0.3 of its median (est. thresholds; measure the photo first and replace them) | none |
| RG10 | Scanner relief (hp5) | **scan** `14/watercolour-paper__directional-tooth-scan__flickr.jpg`; photo `14/kraft__kraft-strip-flat__commons.jpg` (upper sanity) | watercolour hp5 ≥ 3.5 (scan 6.7) | 0.27-0.31 |
| RG11 | Wet glue | `06/glue-stick__damp-translucent-glue-band-folded-paper__commons.jpg`; `09/show-through__wet-printed-paper-goes-translucent__flickr-cheeseborough.jpg`; **scan** `22/label-over__library-pocket-and-date-slip-spot-glued__flickr.jpg` | S2's G9 wet/dry ratio 0.70-0.80 on white over a darker below; dark kraft ≤ 0.55 under film; back-lit wet patch brighter than dry | glue stick 0.80 for every albedo |
| RG12 | Show-through sharpness at contact | `15/show-through__invoice-held-to-window-mirrored-letterhead__commons.jpg`; `09/show-through__thin-dictionary-paper-ghost-text__flickr-mackenzie.jpg` | ghost-text 10-90 % edge width ≤ 2t + 1 px at contact (printer ≤ 0.2 mm + 1 px) | about 0.7 mm diameter |
| RG13 | Stacks | `15/stacked-layers__baking-paper-sheets-over-print__commons.jpg`; `15/stacked-layers__yellow-trace-roll-layers-deepen-to-red__commons.jpg` | white: underlying contrast ≈ ½ per sheet (manifest est.), T follows 1/T − 1; dyed: per-channel deepening (linear Y 0.21 → 0.10 → 0.05, blue first) | not measured |
| RG13b | Torn band one-sided | `08/glossy-magazine__torn-flyer-collage-white-tear-edges__commons.jpg`; `22/ridge__torn-white-paper-edge-over-black-strip-grazing__flickr.jpg` | band on one face only, 0-4 mm | uniform both sides |
| RG14 | Backlit formation | `15/backlit-sheet__white-handmade-sheet-lightbox-cloudy-formation__commons.jpg` | transmitted CV at 2-20 mm within ±30 % of the photo's (measure); ≥ 3× the same sheet's reflected CV | not measured |
| RG15 | Newsprint tone | `09/newspaper-halftone__coarse-cmyk-face-on-newsprint__flickr-joshi.jpg`; `09/newspaper-text__column-text-on-newsprint-fibers__flickr-joshi.jpg` | darkest ink ≥ 0.12 of paper (linear); paper ≈ #dad4cb ± 5 under a neutral preset; 50 % tint TVI about 26 % | K 0.035 |
| RG16 | Magazine screen | `14/coated-paper__halftone-print-microscope__commons.jpg` | 133-175 lpi (cell 0.15-0.19 mm); 50 % TVI 14-17 % | 86 lpi |
| RG17 | Coplanar tone between adjacent same-paper glued pieces | `16/stack__scattered-white-cards-top-down__commons.jpg` | 1-6 % under a 42° key; photo 26 % is an upper bound | +0.6 % |
| RG18 | Satin and coated sheen | `08/glossy-magazine__open-spread-sheen-curl__flickr.jpg`; `08/photo-paper__surface-finishes-comparison__commons.jpg` | broad sheen, no mirror image, on magazine; luster breaks the highlight into grain. Measurable proxy: in the highlight region, the 10-90 % width of the sheen profile ≥ 10 mm on magazine, and the luster highlight's CV at 0.2-1 mm ≥ 2× the gloss-coated one (est. thresholds; measure the two photos first) | not measured |
| RG19 | Specular stability | animation capture (no GT) | frame-to-frame highlight flicker on a moving bevel ≤ 2 % luma | not measured |
| RG20 | OBA | `16/mixed-light__desk-paperwork-flash-and-window__commons.jpg` (sanity) | office paper bluer than kraft and newsprint only under window and daylight presets; Δb* within −5 to −10 (unverified target) | none |
| RG21 | Noise shape | capture design GT (digicam reference) | sd falls from shadows to highlights; B−G sd > R−G sd under tungsten | hand triangle |

---

## 7. Where results disagree

1. **Wet scattering drop.** The diffuse interface reflectivity gives S × 0.36 (Scallan & Borch, derived). The
   contactdesign contract uses `rhoWet 0.111` (the 9× normal-incidence ratio). Its tests anchor printer T wet ≈ 0.35,
   which agrees with Hernádi's measured ×3 visible transmission gain. Swelling, wicking and ballistic transport do not
   map one-to-one onto interface reflectivity.
   - Keep the contract's calibrated T gain.
   - Do not reuse 0.111 to scale *reflectance* darkening without gate RG11.
2. **Film darkening form.** Lekner-Dorf with the a′ term gives 0.89 / 0.61 / 0.40 at ρ 0.9 / 0.5 / 0.2. The contract's
   `frontFilmRatio` (re 0.07, no a′) gives 0.85 / 0.64 / 0.54. The difference is largest on dark papers.
3. **Gloss near normal.** Oittinen's coherent term (fitted at 75°) removes all mirror gloss within 45° for σ ≥ 0.15 µm.
   Magazine pages still show a broad lamp sheen near normal (photo `08/glossy-magazine__open-spread-sheen-curl`).
   A wide lobe must carry it.
4. **Shadow softness.** On real photos the effect is small (P(real) .47 → .62) and significant only on a log scale.
   On CG it is large from 0° to 1.5°, with n = 7 (Rademacher). Kluge & Staadt find a mismatch effect, not a threshold.
5. **AO strength.** The view factor says today's AO darkens the lit side about 2.7× too much on white. The photos say the
   crevice is far too light. See section 3.7: these are different terms (ambient AO vs direct umbra).
6. **Lateral spread.** Norman & Wahren give resolution ≈ thickness; Linder et al. measured more spread than models.
   Both argue against shrinking blur below the thickness.
7. **Glossy-photo light spread.** Gluesday uses ellMm 0.03. Ukishima measured about 0.106 mm for glossy *inkjet* paper
   (the manuscript prints 0.0106 without a unit; 0.106 mm assumes cm). Resin-coated photo paper is unmeasured (Q2).
8. **Physical vs optical gain.** Newsprint gain must be mostly physical (optical cannot reach 26 %). Namedanian et al.
   found physical gain *higher* on coated than on uncoated offset paper. So "uncoated means physical" holds only for
   newsprint.
9. **Grain anisotropy.** Pini et al. found 1.2-1.5× in-plane anisotropy on one NIR sample. Ukishima found an isotropic
   MTF on one glossy inkjet paper. Apply anisotropy to uncoated stock only.
10. **OBA magnitude.** The only quantitative data are on fabric (Lin et al.). The paper data (Coppel) are qualitative here.
11. **Contact cue weight.** Madison et al. used a box on a floor, Rademacher cubes on a table. Transfer to near-flat paper
    layers, where shadows are slivers, is untested (realtime Q2).

---

## 8. Open questions

- **Q1. Prepress compensation.** How much TVI compensation should the virtual separation apply? It needs an A/B with
  the owner.
- **Q2. Light spread d** for newsprint, kraft, construction paper, cardstock and RC photo paper; and the unit of
  Ukishima's glossy-inkjet value (0.0106, printed without a unit).
- **Q3. Dyed cut walls.** Do they look paler from above in the GT (folders 02, 08, 14)? This decides the "no outline"
  rule.
- **Q4. Retro and sheen magnitudes** for plain paper. Needs a phone-flash GT photo of plain paper, camera next to the flash.
- **Q5. Scanner geometry.** CIS lamp elevation and one-sidedness have no verified source. Calibrate on the scan only.
- **Q6. OBA emission size** for office paper in linear RGB.
- **Q7. GTAO and LTC costs on ANGLE/D3D11.** Prototype in small programs before committing.
- **Q8. Coplanar tone.** How much of the 26 % in the photo is tilt, and how much is curl and sheen? Measure tilt in
  photos with a known lamp.
- **Q9. Torn-band side and width** distribution (strand A, PAPER_MECHANICS.md).
- **Q10. Measured BRDF/BTF of rough and crumpled paper** (critic completeness check). No source in this file measures
  paper's angular reflectance as image data. The CUReT database has three paper samples measured under 205 light and view
  combinations: 12 Rough Paper, 28 Crumpled Paper and 38 Ribbed Paper (Dana, van Ginneken, Nayar & Koenderink 1999,
  "Reflectance and texture of real-world surfaces", *ACM TOG* 18(1):1-34, DOI 10.1145/300776.300778;
  https://www.cs.columbia.edu/CAVE/software/curet/html/sample.html). These are measurements, not renders, so they could
  calibrate RG9, RG9b and R-18 at known light angles. Not yet read; check the licence before downloading.
- **Q11. Laser-cut edges** (critic completeness check). RENDERING.md lists laser as a tool with an [est.] 0.05-0.2 mm
  char line. The only paper-specific study found is Hovikorpi, Laakso, Malmberg, Kujanpää & Miikki (2004), "Laser cutting
  of paper", *ICALEO 2004*, DOI 10.2351/1.5060256. Its abstract has no kerf or discolouration numbers, so the char width
  stays an estimate.

---

## 9. Sources

Only sources verified in the research notes are listed. Notes in brackets say how a source was used or what limits it.

**Paper optics**
- Papas, M., de Mesa, K., Jensen, H. W. (2014). A Physically-Based BSDF for Modeling the Appearance of Paper. *CGF* 33(4):133-142. DOI 10.1111/cgf.12420. [abstract only]
- Neuman, M., Edström, P. (2010). Anisotropic reflectance from turbid media. I. Theory; II. Measurements. *JOSA A* 27(5):1032-1039; 1040-1045. DOI 10.1364/JOSAA.27.001032; 10.1364/JOSAA.27.001040.
- Neuman, M., Coppel, L. G., Edström, P. (2011). Angle resolved color of bulk scattering media. *Applied Optics* 50(36):6555-6563. DOI 10.1364/AO.50.006555.
- Pini, E., Naglič, P., Bürmen, M., Gatto, A., Schäfer, H., Wiersma, D. S., Pattelli, L. (2024). Experimental determination of effective light transport properties in fully anisotropic media. *Advanced Photonics Nexus* 3(5):056017. DOI 10.1117/1.APN.3.5.056017; arXiv:2403.19558.
- Linder, T., Löfqvist, T., Coppel, L. G., Neuman, M., Edström, P. (2013). Lateral light scattering in fibrous media. *Optics Express* 21(6):7835. DOI 10.1364/OE.21.007835.
- Norman, B., Wahren, D. (1973). Mass distribution and sheet properties of paper. Trans. Vth Fund. Res. Symp., Cambridge, pp. 7-70. DOI 10.15376/frc.1973.1.7.
- Scallan, A. M., Borch, J. (1973). Fundamental parameters affecting the opacity and brightness of uncoated paper. Trans. Vth Fund. Res. Symp., pp. 152-163. DOI 10.15376/frc.1973.1.152.
- Hernádi, S., Huszár, J., Lengyel, P. (1977). Interactions between liquids and paper. Trans. VIth Fund. Res. Symp., Oxford, pp. 693-707. DOI 10.15376/frc.1977.1.693. [extinction table at about 370 nm]
- Jensen, H. W., Legakis, J., Dorsey, J. (1999). Rendering of Wet Materials. *Rendering Techniques '99*, pp. 273-281. DOI 10.1007/978-3-7091-6809-7_24.
- Lekner, J., Dorf, M. C. (1988). Why some things are darker when wet. *Applied Optics* 27(7):1278-1280. DOI 10.1364/AO.27.001278.
- Twomey, S. A., Bohren, C. F., Mergenthaler, J. L. (1986). Reflectance and albedo differences between wet and dry surfaces. *Applied Optics* 25(3):431-437. DOI 10.1364/AO.25.000431.
- Kubelka, P. (1948). New Contributions to the Optics of Intensely Light-Scattering Materials. Part I. *JOSA* 38(5):448-457. DOI 10.1364/JOSA.38.000448; (1954) Part II: Nonhomogeneous Layers. *JOSA* 44(4):330-335. DOI 10.1364/JOSA.44.000330.
- Hébert, M., Hersch, R. D., Becker, J.-M. (2007). Compositional reflectance and transmittance model for multilayer specimens. *JOSA A* 24(9):2628-2644. DOI 10.1364/JOSAA.24.002628.
- Oittinen, P. (1981). The surface structure of coated paper and the formation of gloss. Trans. VIIth Fund. Res. Symp., pp. 635-654. DOI 10.15376/frc.1981.2.635.
- Baba, K., Inoue, S., Takano, R., Tsumura, N. (2014). Reproducing Gloss Unevenness on Printed Paper Based on the Measurement and Analysis of Mesoscopic Facets. *J. Imaging Sci. Technol.* 58(3):030501. [DOI not checked; author PDF at mi.tj.chiba-u.jp]
- Béland, M.-C., Bennett, J. M. (2000). Effect of local microroughness on the gloss uniformity of printed paper surfaces. *Applied Optics* 39(16):2719-2726. DOI 10.1364/AO.39.002719.
- Ström, G. (2005). Interaction between offset ink and coated paper: a review of the present understanding. Trans. XIIIth Fund. Res. Symp., pp. 1101-1137. DOI 10.15376/frc.2005.2.1101.
- Coppel, L. G. (2010). *Whiteness and Fluorescence in Paper: Perception and Optical Modelling.* Licentiate thesis, Mid Sweden University. DiVA urn:nbn:se:miun:diva-12143.
- Lin, J., Shamey, R., Hinks, D. (2012). Factors affecting the whiteness of optically brightened material. *JOSA A* 29(11):2289-2299. DOI 10.1364/JOSAA.29.002289. [fabric]
- Houser, K. W., Wei, M., David, A., Krames, M. R. (2014). Whiteness perception under LED illumination. *LEUKOS* 10(3):165-180. DOI 10.1080/15502724.2014.902750.
- ISO 11475:2017 and ISO 11476 (CIE whiteness, D65/10° and C/2°). https://www.iso.org/standard/63614.html [scope only]
- Alava, M., Niskanen, K. (2006). The physics of paper. *Rep. Prog. Phys.* 69(3):669-723. DOI 10.1088/0034-4885/69/3/R03.
- Li, R., Zhang, Y., Cao, Y., Liu, Z. (2015). Ink Penetration of Uncoated Inkjet Paper and Impact on Printing Quality. *BioResources* 10(4):8135-8147. [abstract only]

**Print and ink**
- Hébert, M., Hersch, R. D. (2015). Review of spectral reflectance models for halftone prints. *Color Res. Appl.* 40(4):383-397. DOI 10.1002/col.21907.
- Ukishima, M., Kaneko, H., Nakaguchi, T., Tsumura, N., Hauta-Kasari, M., Parkkinen, J., Miyake, Y. (2009). A simple method to measure MTF of paper and its application for dot gain analysis. *IEICE Trans. Fundamentals* E92-A(12):3328-3335. DOI 10.1587/transfun.E92.A.3328.
- Ukishima, M., et al. (2007). Efficient and accurate MTF measurement for spatially nonuniform paper. *NIP23*, pp. 571-576. DOI 10.2352/ISSN.2169-4451.2007.23.1.art00017_2.
- Inoue, S., Tsumura, N., Miyake, Y. (1998). Analyzing CTF of print by MTF of paper. *J. Imaging Sci. Technol.* 42(6):572-576. DOI 10.2352/J.ImagingSci.Technol.1998.42.6.art00017.
- Namedanian, M., Nyström, D., Zitinski Elias, P., Gooran, S. (2014). Physical and optical dot gain: characterization and relation to dot shape and paper properties. *Proc. SPIE* 9015, 901509. DOI 10.1117/12.2035713.
- Nyström, D. (2011). Micro-reflectance measurements of multiple colorants in halftone prints. *TAGA 2011*. https://library-files.taga.org/2011-proceedings/T20110157.pdf
- Fogra (2006) FOGRA39; Fogra (2003) FOGRA29L; WAN-IFRA (2004) IFRA26S characterization data. https://registry.color.org/cmyk-registry/
- Seymour, J., Stanton, A. (2011). An analysis of the current status of process control for color reproduction in newspapers. *TAGA 2011*. https://library-files.taga.org/2011-proceedings/T20110001.pdf
- Bertholdt, U., Dolezalek, F. (2006). Properties of printing papers (presentation, quoting ISO 12647-2/-4). https://archive.color.org/files/Dolezalek--PropertiesPrintingpaper.pdf
- Wang, C. J. (1999). Differential gloss in electrophotography. *NIP15*, pp. 406-407. DOI 10.2352/ISSN.2169-4451.1999.15.1.art00009_2.
- Häkkänen, H., Backfolk, K., Sirviö, P., Korppi-Tommola, J. (2023). Study of toner penetration in papers by laser induced plasma spectroscopy and optical profilometry. *Coatings* 13(2):346. DOI 10.3390/coatings13020346.
- Briggs, J. C., Klein, A. H., Tse, M.-K. (1999). Applications of ISO-13660. *Japan Hardcopy '99*. https://www.qea.com/wp-content/uploads/2015/04/Paper_1999_ISJ-JH_Applications_of_ISO-13660-newaddr.pdf
- Oztan, B., Sharma, G., Loce, R. P. (2005). Quantitative evaluation of misregistration induced color shifts in color halftones. *Proc. SPIE* 5667. DOI 10.1117/12.585072.
- Larsson and Trollsås (1973). Print-through as an ink/paper interaction effect in newsprint. Trans. Vth Fund. Res. Symp., pp. 600-612. https://bioresources.cnr.ncsu.edu/wp-content/uploads/2022/03/1973.2.600.pdf
- Perales, E., et al. (2009). Comparison of color gamuts among several types of paper with the same printing technology. *Color Res. Appl.* 34(4):330-336. DOI 10.1002/col.20506.

**Real-time techniques and perception**
- Jimenez, J., Wu, X.-C., Pesce, A., Jarabo, A. (2016). Practical Realtime Strategies for Accurate Indirect Occlusion. Activision ATVI-TR-16-01. https://research.activision.com/publications/archives/practical-real-time-strategies-for-accurate-indirect-occlusion ; XeGTAO https://github.com/GameTechDev/XeGTAO
- Zhukov, S., Iones, A., Kronin, G. (1998). An ambient light illumination model. *Rendering Techniques '98*. DOI 10.1007/978-3-7091-6453-2_5. [cited by the render-gap report for the mechanism]
- Ritschel, T., Grosch, T., Seidel, H.-P. (2009). Approximating Dynamic Global Illumination in Image Space. *I3D 2009*, pp. 75-82. DOI 10.1145/1507149.1507161.
- Fernando, R. (2005). Percentage-Closer Soft Shadows. SIGGRAPH Sketches. DOI 10.1145/1187112.1187153.
- Max, N. L. (1988). Horizon mapping: shadows for bump-mapped surfaces. *The Visual Computer* 4(2):109-117. DOI 10.1007/BF01905562.
- Timonen, V., Westerholm, J. (2010). Scalable Height Field Self-Shadowing. *CGF* 29(2):723-731. DOI 10.1111/j.1467-8659.2009.01642.x.
- Heitz, E., Dupuy, J., Hill, S., Neubelt, D. (2016). Real-time polygonal-light shading with linearly transformed cosines. *ACM TOG* 35(4):41. DOI 10.1145/2897824.2925895.
- Kaplanyan, A. S., Hill, S., Patney, A., Lefohn, A. (2016). Filtering Distributions of Normals for Shading Antialiasing. *HPG 2016*.
- Tokuyoshi, Y., Kaplanyan, A. S. (2019). Improved Geometric Specular Antialiasing. *I3D 2019*. DOI 10.1145/3306131.3317026; (2021) *JCGT* 10(2).
- Chermain, X., et al. (2021). Real-Time Geometric Glint Anti-Aliasing with Normal Map Filtering. *Proc. ACM CGIT* 4(1). DOI 10.1145/3451257.
- Olano, M., Baker, D. (2010). LEAN Mapping. *I3D 2010*, pp. 181-188. DOI 10.1145/1730804.1730834.
- Heitz, E., Neyret, F. (2018). High-Performance By-Example Noise using a Histogram-Preserving Blending Operator. DOI 10.1145/3233304. Burley, B. (2019). *JCGT* 8(4).
- Fleming, R. W., Jensen, H. W., Bülthoff, H. H. (2004). Perceiving translucent materials. *APGV 2004*, pp. 127-134. DOI 10.1145/1012551.1012575.
- Rademacher, P., Lengyel, J., Cutrell, E., Whitted, T. (2001). Measuring the Perception of Visual Realism in Images. *EGWR 2001*, pp. 235-248. DOI 10.2312/EGWR/EGWR01/235-248.
- Kluge, S., Staadt, O. (2024). Assessing Photorealism of Rendered Objects in Real-World Images. arXiv:2407.01767. [preprint]
- Madison, C., Thompson, W., Kersten, D., Shirley, P., Smits, B. (2001). Use of interreflection and shadow for surface contact. *Perception & Psychophysics* 63(2):187-194. DOI 10.3758/BF03194461.
- Bloj, M. G., Kersten, D., Hurlbert, A. C. (1999). Perception of three-dimensional shape influences colour perception through mutual illumination. *Nature* 402:877-879. DOI 10.1038/47245.
- Mamassian, P., Knill, D. C., Kersten, D. (1998). The perception of cast shadows. *Trends Cogn. Sci.* 2(8):288-295. DOI 10.1016/S1364-6613(98)01204-2. Kersten, D., Mamassian, P., Knill, D. C. (1997). Moving cast shadows induce apparent motion in depth. *Perception* 26(2):171-192. DOI 10.1068/p260171.
- Langer, M. S., Bülthoff, H. H. (2000). Depth discrimination from shading under diffuse lighting. *Perception* 29(6):649-660. DOI 10.1068/p3060.
- Held, R. T., Cooper, E. A., O'Brien, J. F., Banks, M. S. (2010). Using Blur to Affect Perceived Distance and Size. *ACM TOG* 29(2):19. DOI 10.1145/1731047.1731057.
- Motoyoshi, I., Nishida, S., Sharan, L., Adelson, E. H. (2007). Image statistics and the perception of surface qualities. *Nature* 447:206-209. DOI 10.1038/nature05724.
- Fleming, R. W., Dror, R. O., Adelson, E. H. (2003). Real-world illumination and the perception of surface reflectance properties. *JoV* 3(5):347-368. DOI 10.1167/3.5.3.
- Xue, S., Agarwala, A., Dorsey, J., Rushmeier, H. (2012). Understanding and Improving the Realism of Image Composites. *ACM TOG* 31(4):84. DOI 10.1145/2185520.2185580.
- Lyu, S., Farid, H. (2005). How realistic is photorealistic? *IEEE TSP* 53(2):845-850. DOI 10.1109/TSP.2004.839896. Ng, T.-T., et al. (2005). Physics-motivated features for distinguishing photographic images and computer graphics. *ACM MM 2005*, pp. 239-248.
- Fan, S., et al. (2014). Human Perception of Visual Realism for Photo and Computer-Generated Face Images. *ACM TAP* 11(2):7. DOI 10.1145/2620030.
- Foi, A., Trimeche, M., Katkovnik, V., Egiazarian, K. (2008). Practical Poissonian-Gaussian noise modeling and fitting for single-image raw-data. *IEEE TIP* 17(10):1737-1754. DOI 10.1109/TIP.2008.2001399.
- Brooks, T., Mildenhall, B., Xue, T., Chen, J., Sharlet, D., Barron, J. T. (2019). Unprocessing Images for Learned Raw Denoising. *CVPR 2019*. arXiv:1811.11127.
- Norkin, A., Birkbeck, N. (2018). Film Grain Synthesis for AV1 Video Codec. *DCC 2018*. https://norkin.org/pdf/DCC_2018_AV1_film_grain.pdf
