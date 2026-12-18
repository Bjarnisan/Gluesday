# Print colour: how the paper and the printing technique limit colour and brightness

What happens to a photo's colour and brightness when it is printed on a given paper with a given technique, and how
Gluesday's photo colour controls are designed to respect that. The user asked for colour and brightness adjustments that
"still respect the medium a photo is printed on and printing technique", and asked for research on it. This file is
that research write-up (requirement REF-29). The feature itself is CLR-01, CLR-02 and CLR-03.

Written 2026-12-18 from the print-adjust colour research notes, their independent verification pass, the print-adjust
design (photo colour), its contract self-test and the review of both (all design notes, not in repo). Where the
verifier corrected a note, only the corrected value is used here. This file adds no new measurements. A few numbers
were worked out for it from the registered data and the design constants; they are tagged [derived].

**Status.** The photo colour controls and the print medium model are **designed, not built** (build order, later wave
L4). Where this file says what Gluesday does with photo colour, read "what the design does". Section 10 says what the
app does today.

**Companions.** `RENDER_REALISM.md` §3.9 (ink tables, dot gain, misregistration, screen ruling) and §3.4 (optical
brighteners) in this folder. `RENDERING.md` is the older pipeline reference.

**Tags**

| Tag | Meaning |
|---|---|
| **[measured]** | A number in a standard's registered data, a vendor datasheet or a paper. |
| **[derived]** | Computed from registered data or design constants (research scripts, reproduced by an independent recheck; or worked out for this file). |
| **[est]** | Estimate. No open source was found; reasoned from neighbouring data. Tune on real prints. |
| **[figure]** | Read off a published plot. Approximate. |
| **[design]** | A design choice, not a measurement. |

**Calibration rule.** The colour numbers here come from measured characterisation data, never from photos or renders.
Reference photos check texture and relative look only. `references/09-print-halftone` has 47 entries: 39 photos and 5
scans marked ground-truth, plus 3 mood-only images (1 digital illustration, 2 photo composites) that must not be used
for calibration. None of its photos was taken under measured light, so they can check dot size, rosettes, banding, ink
soak and toner grit, but not absolute colour.

---

## 0. The short version

1. **A print can only take light away from its paper.** Ink works like a coloured filter laid on the paper. So the
   brightest thing a print can show is bare paper, the darkest is that medium's black, and in between it can only reach
   the colours its inks make on that paper (the gamut). A screen makes its own light, so it can always look brighter
   and more colourful than a print. (Section 1.)
2. **Soft-proofing simulates four things:** the paper white, the medium's black (Dmax), the gamut boundary between
   them, and dot gain. In a colour-managed print the separation already corrects dot gain, so it does not show as a
   tone change. It shows only as texture, or in "home printer, no colour management" prints. (Section 2.)
3. **The black is the biggest difference between media.** Relative to its own paper, the darkest black is L\* 4.5 on
   photo-class media, 9-13 on coated, 17-21 on super-calendered (magazine), 25-29 on uncoated (office) and 39 on
   newsprint. That is a white-to-black range of about 200:1 down to 9:1 [derived]. (Section 3.)
4. **Newsprint cannot print bright, saturated colours.** Its paper is darker and yellower (L\* 85, b\* +5), its inks
   are weaker, its black is a mid grey, and its gamut holds about a tenth of the colour volume of an sRGB screen.
   72-73 % of a uniform grid of screen colours lies outside it. File yellow prints at chroma C\* 57 on newsprint against
   88 on glossy photo paper. (Section 4.)
5. **Edits survive printing only in part.** A saturation boost keeps about a third of the requested extra colour on
   newsprint and office paper, about 0.6 on coated and about 0.65 on photo-class paper. Dull colours keep more, so a
   vibrance-style Colour control works best. Brightening survives in the mid tones, but never glows: pushed to white,
   it prints as bare paper. (Section 5.)
6. **Paper colour alone is not enough.** Predicting a print on darker or absorbent paper by "white-paper print × paper
   colour" gets the light tones right but makes the shadows 4-12 L\* too dark. Each medium needs its own black and
   gamut on top of the paper colour. (Sections 5 and 6.)
7. **The model:** edit the file in Oklab and linear light, clamp to what the file can hold, then apply the medium:
   black-point compensation, a cusp-directed lightness fit and a soft gamut clip on six measured cusps. It is baked into
   one 33³ lookup table per print condition. Screened prints (halftone, newsprint) go through an ink separation into
   that press's own inks. Against a full measured-gamut clip it is within about 1 ΔE00 on average and about 3 at the
   95th percentile. That is smaller than the disagreement between two equally valid gamut-mapping choices. (Section 6.)
8. **Seven controls:** Brightness, Contrast, Colour, Warmth, and under "More" Shadows, Highlights and Colour cast. White
   never gets brighter than the paper. This is built into every step, and a gate tests it at every control's ends.
   (Section 7.)
9. **The Materials skill channel sets print quality, never the paper or technique.** At Daycare a print has a faded
   black, a colour cast, a coarse screen, misregistered plates, inkjet banding and an offset from the cut. Weekend
   crafter is subtle. Master is a correct press. God-like has no faults, with a screen and ink spread slightly finer
   than any real press, and still the medium's black and gamut. (Section 8.)
10. **Optical brighteners only work in UV.** Office and photo papers look bluer and brighter under daylight, and lose
    that under LED, candle and fairy lights. Newsprint, kraft and cotton papers do not change. This is a later stage.
    (Section 9.)

---

## 1. What a print can and cannot do

### 1.1 Light: a screen emits it, a print filters it

- A screen pixel makes its own light. Its white is the brightest thing on the desk, and its black is very dark (a
  typical monitor reaches about 1000:1 [est]).
- A print is lit by the room. Light goes through the ink, bounces off the paper and comes back through the ink. The
  ink can only remove light.
- So the useful number for a print is the **ink transmittance relative to the paper**, T, per colour channel in linear
  light. Bare paper is T = 1. Solid black ink on coated paper is about T = 0.024; on newsprint about 0.15 [measured,
  registered data via `RENDER_REALISM.md` §3.9].
- The colour you see is `paper colour × T × light`. Nothing in that product can exceed the paper under the same light.

### 1.2 Density and contrast

- Printers measure darkness as **optical density**, D = −log10(reflectance). D 1 reflects 10 % of the light, D 2
  reflects 1 %.
- **Dmax** is the density of the darkest patch a print condition makes. Relative to its own paper, Dmax runs from 0.98
  on newsprint to 2.31 on the extra-large-gamut reference [derived].
- The white-to-black contrast of a print is 10^Dmax: about 9:1 for newsprint, 17:1 for office paper, 100:1 for premium
  coated paper and 200:1 for photo-class media [derived].
- For comparison, the ICC's reference medium for perceptual rendering is an ideal reflection print with a range of
  about 288:1 (black Y about 0.35 %, L\* about 3.1) [measured, ICC specification and PRMG page].

### 1.3 The shape of a gamut

- At each hue there is one most-colourful printable colour, the **cusp**. Above it, the reachable colourfulness
  shrinks to zero at paper white. Below it, it shrinks to zero at the medium's black.
- The cusp sits at different lightness per hue. Yellow's cusp is near white (L\* 93-96 on every paper, chroma 65-108).
  Blue (cyan + magenta) is the lowest and weakest: C\* 29-33 on uncoated and newsprint against 50-65 on coated and
  extended-gamut media [derived].
- Going from coated to uncoated to newsprint, most of the loss is **in the darks**: the cusps move up and dark
  colourful colours collapse toward grey [derived; agrees with Perales et al. 2009].
- Printed gamuts are not a subset of the screen's. On every paper, the cyan, yellow and green solids lie outside what
  an sRGB file can hold. On premium coated and photo-class paper the magenta solid does too, and on photo-class paper
  also red [derived, design self-test]. So on good paper, pushing those colours stops at the file's edge, not the
  paper's.

### 1.4 Dot gain (tone value increase, TVI)

- A halftone dot meant to cover 50 % prints darker. The ink spreads (physical gain), and light that enters the paper
  between dots wanders under them (optical gain).
- Registered TVI of the black ink at 50 % [measured, ICC registry]: coated 15.9-19.1, super-calendered 18-22, uncoated
  22, newsprint about 26 tone units.
- The colorimetric TVI of every registered set follows `TVI(a) = 4·TVI50·a·(1 − a)` closely: mean error 0.3-1.9 tone
  units, worst 3.1. The real curve is a little fuller in the quarter tones on high-gain paper [derived].
- Of the total gain, the optical share is about 6-11 tone units; the rest is physical (`RENDER_REALISM.md` §2).

---

## 2. What soft-proofing simulates

Soft-proofing means showing on screen what a print will look like. Professional colour management does it with ICC
profiles. These are the parts that matter here.

### 2.1 Paper white and black: the rendering intents

- **Media-relative colorimetric:** the paper's white is treated as white, and in-gamut colours match relative to the
  paper.
- **Absolute colorimetric:** reproduces the paper colour itself (used to proof one press on another). Without help,
  everything above paper white and below the medium's black flattens.
- **Perceptual:** each profile maker's own smooth squeeze of the whole picture into the destination. The ICC does not
  define its curves, so it differs between vendors [ICC White Paper 1].
- **Relative colorimetric without black-point compensation:** every tone darker than the medium's black clips to that
  black. Printers call this *blocked shadows* [ICC White Paper 40].

### 2.2 Black-point compensation (BPC)

- BPC scales the picture so that the file's black lands on the medium's black, with white held fixed. Only the black
  point's lightness is used, not its tint [Adobe BPC, documented for standardisation; later ISO 18619, not opened].
- In linear light relative to the paper it is one line: `T = c·(1 − Yk) + Yk`, where Yk is the medium's black
  luminance [derived; exact, because linear RGB is a linear map of XYZ with white fixed].
- With BPC, shadow detail is kept but lifted toward grey on a low-Dmax medium. That is the washed-out newspaper look.
  Without it, shadows block into one tone.

### 2.3 The gamut boundary, and what to do outside it

- Colours outside the medium's gamut must be mapped inside. A hard clip makes flat patches and bands in saturated
  gradients.
- A smooth knee that starts at 80 % of the boundary differs from a hard clip by only ΔE00 0.2 on average (1.0 at the
  95th percentile), and avoids the banding [derived]. It stands in for a perceptual intent, which is vendor-specific
  anyway [ICC White Paper 1; Morovič & Luo 2001].
- **Gamut warnings would always be on.** 51-75 % of a uniform grid of sRGB colours lies outside *every* printed gamut
  (an independent recheck found 50-74 %) [derived]. A classic out-of-gamut overlay would cover most of every photo.

### 2.4 Dot gain

- In colour-managed printing, the separation is made through the press's own profile, which already pre-compensates
  the gain. The printed tone then follows the intent (white to paper, black to Dmax), not the gain [ICC White Paper 1
  and 40; Adobe BPC].
- So a soft proof of a managed print shows no midtone darkening. Dot gain shows only in the texture (dot size and
  softness under magnification) and in prints made *without* colour management. An unmanaged separation on newsprint
  would darken mid tones by about 20 % (print-and-ink research notes, design notes, not in repo).

### 2.5 The light and the viewer

- **Viewing light.** ISO 3664:2009 asks for D50 at about 2000 lux for critical print comparison and about 500 lux for
  practical appraisal (via summaries; the standard was revised in 2025 and the new values were not checked). Kodak
  recommends judging its chromogenic prints at 5000 ± 1000 K, colour rendering index ≥ 85, up to 500 lux (E-7020
  datasheet).
- **Measurement conditions.** M0 has undefined UV (close to tungsten), M1 is D50 including UV, and M2 cuts UV.
  Today's paper specifications use M1, so optical brighteners count [ISO 13655:2009 as summarised in TAGA 2016].
- **The viewer adapts.** A print seen alone looks white-papered, because the eye adapts to the paper. That is why
  professional soft proofs with paper simulation look dull: the screen's white is brighter than the paper. The ICC
  models partial adaptation as a blend between none and full von Kries adaptation [ICC partial-adaptation technote].
  In print-against-screen matching experiments, a simple von Kries transform predicted the matches best in the
  preliminary analysis [Henley & Fairchild 2000, abstract].

### 2.6 What Gluesday takes from this

| Soft-proof element | A professional tool | Gluesday (design) |
|---|---|---|
| Paper white | A *simulate paper colour* option, often switched off because it looks dull | Always on and physical. The card sits in a lit scene, so the print is `paper colour × T`, and the paper's real colour shows. |
| Medium black | A *simulate black ink* option; BPC on or off | BPC always on, with the medium's measured black. |
| Gamut | Profile clip; grey or red warning overlay | Soft clip on measured cusps. No overlay; instead, hatched "little effect" stretches on each slider (section 7.3). |
| Dot gain | Absorbed by the profile | Absorbed (`tviMix` 0). Kept as texture in the screen. A "home printer, no colour management" option may come later. |
| Adaptation | Partial adaptation in the colour engine | Left to the capture stage's white balance. Each piece is **not** normalised to its own paper white, because that would erase the medium the user asked to respect. |

The ink layer is computed relative to its paper (BPC and gamut in media-relative space) and then multiplied by the
absolute paper colour. So newsprint reads grey-cream next to white card, as it does on a real table.

---

## 3. The numbers per medium

### 3.1 Registered print conditions

The ICC registry holds measured characterisation data for standard print conditions: 928-1617 measured patches each
[measured]. The ISO 15339-2 sets CRPC1-7 are reference conditions spanning the gamuts of printing processes, not tied
to one technology. That is why they can stand in for inkjet and toner below. All values in this table were computed
from the registered data files and reproduced by an independent recheck [derived].

"Black L\*" is the darkest patch after scaling to the paper's white (paper = 100): it is the black that BPC maps to.
"Volume" is the gamut hull volume in thousands of cubic ΔE (CIELAB). The share of sRGB uses the same hull method
(sRGB: 906).

| Set | What it is | Paper white L\* / a\* / b\* | Black L\* (rel. paper) | Dmax (rel. paper) | White : black | Volume (share of sRGB) | Black TVI at 50 % |
|---|---|---|---|---|---|---|---|
| CRPC7 | Extra-large gamut (photo class) | 97 / 1 / −4 | 4.5 | 2.31 | 204 : 1 | 566 (62 %) | 19.1 |
| FOGRA53 | Large-gamut exchange space | 96.5 / 1 / −3 | 5.2 | 2.24 | 167 : 1 | 608 (67 %) | 15.7 |
| CRPC6 | Premium coated | 95 / 1 / −4 | 9.0 | 2.00 | 100 : 1 | 428 (47 %) | 19.0 |
| FOGRA39 | Coated offset (M0) | 95 / 0 / −2 | 9.0 | 2.00 | 100 : 1 | 437 (48 %) | 17.1 |
| FOGRA51 | Premium coated, moderate brightener | 95 / 1.5 / −6 | 12.7 | 1.82 | 66 : 1 | 436 (48 %) | 15.9 |
| CRPC5 | Publication coated | 92 / 0 / 0 | 9.9 | 1.95 | 89 : 1 | 361 (40 %) | 19.1 |
| CRPC4 | Super-calendered (magazine) | 89 / 0 / 3 | 16.6 | 1.65 | 45 : 1 | 267 (29 %) | 22.1 |
| FOGRA54 | Super-calendered SC-B | 88.3 / −0.5 / 4.2 | 21.1 | 1.49 | 30 : 1 | 225 (25 %) | 18.1 |
| CRPC3 | Matte uncoated | 95 / 1 / −4 | 28.9 | 1.24 | 17 : 1 | 188 (21 %) | 22.0 |
| FOGRA52 | Wood-free uncoated, high brightener | 93.5 / 2.5 / −10 | 28.9 | 1.24 | 17 : 1 | 182 (20 %) | 22.0 |
| FOGRA47 | Uncoated white (M0) | 95 / 0 / −2 | 25.2 | 1.35 | 22 : 1 | 198 (22 %) | 22.3 |
| FOGRA29 | Uncoated white (M0) | 95.7 / 0.6 / −2.3 | 27.8 | 1.27 | 19 : 1 | 197 (22 %) | 22.3 |
| CRPC2 | Heatset news, improved newsprint | 87 / 0 / 3 | 26.1 | 1.32 | 21 : 1 | 165 (18 %) | 22.0 |
| CRPC1 | Coldset news (small gamut) | 85 / 1 / 5 | 38.8 | 0.98 | 9 : 1 | 89 (10 %) | 26.2 |
| IFRA26 | Coldset newsprint | 85.2 / 0.9 / 5.2 | 38.8 | 0.98 | 9 : 1 | 92 (10 %) | 26.1 |

- **Paper white.** Coated, uncoated and photo-class papers all sit at L\* 93.5-97. Only newsprint (85) and
  super-calendered stock (88-89) are visibly darker. Paper b\* runs from −10 (high brightener, measured with UV) to +5
  (newsprint).
- **Hull method.** Volumes from commercial tools differ from each other by 1-16 % on these reference sets. This method
  reads 5-11 % higher than both on the uncoated sets [measured, Yordanov et al. 2022 tables; derived]. Use the volumes
  for ranking, not as exact values.

### 3.2 Which condition each Gluesday paper and print uses

The design picks a reference condition from the **technique** and the paper's **surface class** [design]. The table
lists each paper with its default print in the app.

| Paper (default print) | Surface class | Condition | Black L\* (rel.) | Dmax | Volume share of sRGB | How sure |
|---|---|---|---|---|---|---|
| Glossy photo paper (photo) | glossy | CRPC7 | 4.5 | 2.31 | 62 % | Data [measured]. Using it for a resin-coated photo print is a class match [est]. |
| Matte photo paper (photo) | matte coated | CRPC5 | 9.9 | 1.95 | 40 % | Class match [est]. No open matte photo Dmax datasheet was found. |
| Magazine page, wrapping paper (halftone) | thin coated | CRPC4 | 16.6 | 1.65 | 29 % | Registered super-calendered offset: a direct match for thin magazine stock. Wrapping paper's class is [est]. |
| Printer paper (inkjet) | uncoated | CRPC3 | 28.9 | 1.24 | 21 % | Class match [est]. No open characterisation of desktop inkjet on office paper exists. |
| Cardstock, watercolour, vellum, parchment (inkjet) | uncoated | CRPC3 | 28.9 | 1.24 | 21 % | Watercolour is listed as uncoated by the research. Cardstock, vellum and parchment classes are [est]. |
| Newspaper (newsprint) | absorbent | CRPC1 | 38.8 | 0.98 | 10 % | Registered coldset newsprint: a direct match [measured]. IFRA26 agrees. |
| Kraft, cardboard (inkjet); construction and tissue if printed | absorbent | CRPC1 | 38.8 | 0.98 | 10 % | Newsprint-class black and gamut, then × the paper's own colour [est]. |
| Glossy photo paper printed as halftone | glossy | CRPC6 | 9.0 | 2.00 | 47 % | Registered premium coated offset [measured]. |
| Foil and glitter (if printed) | thin coated | CRPC4 | 16.6 | 1.65 | 29 % | Stand-in. There is no open data for ink on foil or glitter [est]. |
| Any paper, photocopy | — | none | about 24 | about 1.4 | — | Black and white toner; the mode's own threshold look [est, see 3.4]. |
| Any paper, riso (stencil duplicator) | — | none | about 29 | about 1.24 | — | Three spot inks; the mode's own ink colours [est, see 3.4]. |
| Construction, tissue, foil, glitter (As-is); posterize; silhouette | — | none | — | — | — | No print transform. As-is and posterize show the dyed paper or fill colour directly. Silhouette prints no picture. |

Photo (continuous tone) on a non-glossy paper borrows the inkjet column [est]. Newsprint printing on a non-newsprint
paper uses the offset column, so the surface sets the black and gamut.

### 3.3 The six cusps per condition

These are the constants the model uses: media-relative Oklab (paper white = L 1), lightness L and chroma C of the six
solids [derived]. The hues barely change between conditions: cyan 219-229°, magenta 355-1°, yellow 99-103°, red (M+Y)
21-27°, green (C+Y) 157-162°, blue (C+M) 272-283°.

| Condition | Black L | Cyan L / C | Magenta L / C | Yellow L / C | Red L / C | Green L / C | Blue L / C |
|---|---|---|---|---|---|---|---|
| CRPC7 (glossy photo) | 0.170 | 0.61 / 0.231 | 0.59 / 0.250 | 0.93 / 0.216 | 0.58 / 0.241 | 0.56 / 0.214 | 0.34 / 0.148 |
| CRPC6 (premium coated) | 0.215 | 0.64 / 0.207 | 0.60 / 0.243 | 0.94 / 0.207 | 0.59 / 0.223 | 0.57 / 0.202 | 0.39 / 0.130 |
| CRPC5 (matte, publication coated) | 0.223 | 0.67 / 0.202 | 0.62 / 0.239 | 0.95 / 0.201 | 0.61 / 0.222 | 0.60 / 0.195 | 0.41 / 0.134 |
| CRPC4 (magazine) | 0.281 | 0.67 / 0.195 | 0.63 / 0.228 | 0.94 / 0.194 | 0.61 / 0.216 | 0.60 / 0.176 | 0.43 / 0.128 |
| CRPC3 (office) | 0.387 | 0.68 / 0.159 | 0.67 / 0.194 | 0.94 / 0.182 | 0.65 / 0.182 | 0.61 / 0.136 | 0.49 / 0.084 |
| CRPC1 (newsprint) | 0.473 | 0.74 / 0.139 | 0.73 / 0.167 | 0.94 / 0.153 | 0.71 / 0.157 | 0.69 / 0.123 | 0.58 / 0.082 |

Read across a row: on newsprint every solid is lighter and weaker, and blue loses almost half its chroma compared with
glossy photo paper.

### 3.4 Media without registered data

There is no open, registered characterisation for desktop inkjet, toner, photographic (RA-4) prints or stencil
duplicators. What is known:

| Medium | Paper white | Black | Gamut | Stand-in |
|---|---|---|---|---|
| Glossy photo, inkjet | A fine-art baryte inkjet sheet: 97.1 / −0.1 / 1.1 [measured, Fujifilm datasheet]. The verifier found that sheet is a low-gloss coating (60° gloss 15), so "glossy" overstates it. | Dmax up to 2.4 or more (a vendor claim; not used) | Glossy papers give the largest inkjet gamut; gamut volume rises linearly with the depth of the black [Perales et al. 2009, abstract]. | CRPC7 [est] |
| Glossy photo, chromogenic (RA-4) | Not stated by the maker | Status-A densities level off at about 2.2-2.35; paper base 0.05-0.1 [figure, Kodak E-7020] | Continuous tone: no screen, no dot gain | CRPC7 [est] |
| Matte photo / fine-art inkjet | 95-97 [est] | Lower than glossy; matte papers reproduce black worse [Perales et al. 2009, abstract] | — | CRPC5 [est] |
| Inkjet on plain office paper | 93-95, usually with strong brightener [est] | A dye-ink patent targets optical density 1.3-1.5 on plain paper [measured, HP patent]. Dye inks soak in and lose density on uncoated paper (qualitative). | Industrial inkjet on uncoated stock has a gamut volume 22 % smaller to 39 % larger than uncoated offset by one tool, and 10 % to 143 % larger by another. It beats offset in the darks and is about half the offset gamut at L\* 75 [measured, Yordanov et al. 2022]. Those were industrial machines, so applying this to desktop inkjet is an extrapolation. | CRPC3 [est] |
| Colour laser / toner | As plain paper | A 1.40 solid-black calibration aim in a toner patent (search summary only) | Toner is fused on the surface, so paper absorbency matters less than for inkjet. Density depends far more on the machine than on the paper [measured, Kašiković et al. 2023, uncoated papers, three machines]. | CRPC3-CRPC4 [est] |
| Photocopy (black toner) | Office paper | About D 1.4, black Y about 0.04 [est, from the toner aim] | One ink: a neutral line from paper to black | The mode's own steep or thresholded tone curve |
| Stencil duplicator (riso) | Uncoated | Not found | Spot inks, quoted by community lists as uncoated spot-colour-guide equivalents (search summaries only, not opened). Overprints multiply. | CRPC3 black, the mode's own spot inks [est] |

- **Inkjet against toner.** Inkjet ink soaks in, so the paper decides inkjet's black and gamut. Toner sits on top, so
  the machine dominates. On rough or absorbent paper, inkjet should lose more black than toner [measured
  qualitatively; Perales et al. 2009; Kašiković et al. 2023].
- **Uncertainty.** For these stand-in media the error is set by the stand-in choice, not by the model. A Dmax
  uncertainty of ±0.2 D moves the black by about ±3-6 L\* [derived].

### 3.5 Screen ruling, misregistration and ink spread

| Condition | Inks | Screen ruling (when left on Auto) | Plate misregistration of a correct press |
|---|---|---|---|
| Newsprint (CRPC1, IFRA26) | newsprint | 85 lpi (cell 0.30 mm) | 0.09 mm |
| Improved news (CRPC2) | newsprint | 100 lpi | 0.07 mm |
| Uncoated (CRPC3, FOGRA52) | uncoated | 120 lpi | 0.05 mm |
| Super-calendered (CRPC4) | coated | 133 lpi | 0.05 mm |
| Coated and photo class (CRPC5-7, FOGRA51) | coated | 150 lpi (cell 0.17 mm) | 0.03-0.04 mm |

- Magazines print at about 150 lpi (FOGRA39 is 60 lines/cm) [measured, `RENDER_REALISM.md` §3.9]. The newsprint and
  uncoated rulings are [est], consistent with common practice.
- The misregistration values are [est], set below the measured *maxima*: 80-100 µm for coated offset and 150 µm for
  newsprint [measured, Oztan, Sharma & Loce 2005, via `RENDER_REALISM.md`].
- **Ink spread** (the print's own blur, fixed in mm on the paper so the look does not change with zoom) [est]: glossy
  0.01 mm, matte coated 0.015, thin coated 0.02, uncoated 0.035, absorbent 0.06. Measured *light* spread inside paper
  is tens of µm: 41 µm on gloss-coated and 83 µm on uncoated offset paper [measured, Ukishima et al. 2009].

### 3.6 Ink colours

Screened prints use three measured ink sets (coated from FOGRA39, uncoated from FOGRA29, newsprint from IFRA26), as
linear transmittance relative to the paper. The table is in `RENDER_REALISM.md` §3.9. Two examples show the size of
the difference [measured]:

- Cyan lets through 35 % of green light on coated paper and 50 % on newsprint: newsprint cyan is paler.
- Solid black lets through 2.4 % of the light on coated paper and 13-15 % on newsprint: a newspaper black is a dark grey.

---

## 4. Why bright, saturated colours cannot print on newsprint

Five things add up.

1. **The paper is the brightest colour, and newsprint paper is darker and yellower.** Its white is L\* 85, b\* +5,
   against 95 for coated paper and 97 for photo-class media [measured]. It reflects about 66 % of the light a perfect
   white would, against about 88 % for coated paper [derived]. Every printed colour is that paper with ink on it, so
   nothing can be lighter or cleaner than that cream-grey.
2. **The inks are weaker.** The measured newsprint solids pass more of the light they should block (section 3.6).
   The usual explanation is that coldset ink sinks into the open, absorbent fibres instead of forming a smooth film on
   top, and that light scattered back from the rough surface never passes through the ink, which greys every colour
   [est; not measured here].
3. **The black is high.** The darkest four-colour patch on newsprint is L\* 32 in absolute terms and 39 relative to
   the paper. The white-to-black range is about 9:1, against 100:1 on coated paper [measured, derived].
4. **The gamut narrows toward that black.** Every colour must lie between the paper white and that high black, so
   dark, colourful colours (deep red, bottle green, navy) lose the most. Blue (cyan + magenta) reaches only C\* 29-33
   on newsprint and uncoated paper, against 50-65 on coated paper [derived].
5. **Coarse screens and heavy dot gain.** Newspapers print at 85-100 lpi with about 26 % gain at 50 %. Colour
   management corrects the tone, but it cannot give back the lost chroma.

**The result in numbers** [derived]:
- The gamut volume is about 90 thousand cubic ΔE: about 10 % of an sRGB screen and about a fifth of premium coated
  paper.
- 72-73 % of a uniform grid of screen colours falls outside it.
- File yellow prints at C\* 57 on newsprint, 69 on office paper and 88 on glossy photo paper (design model).
- A Colour boost reaches the paper at only about a third of what was asked (section 5).

**What it looks like.** A newspaper photo made brighter becomes paler and greyer, never luminous. A boosted red stays
a brick red. Shadows are kept with their detail but read as a soft grey.

**What helps.** Boosting dull colours rather than strong ones: dull colours keep 53 % of a boost on newsprint, against
34-35 % for all colours. For strong colours, choose a better paper (magazine page or glossy photo). The muted,
grey-cream newspaper look is part of what makes a newspaper cut-out read as newspaper. Gluesday shows it honestly.

---

## 5. How edits behave after printing

The research tested edits on photo-like colours (a grid of screen colours with chroma C\* ≤ 40) printed through each
measured gamut with BPC and a hard clip [derived]. The design then measured its own model, which includes the
cusp-directed lightness fit (design self-test).

| Paper class | Colour ×1.5: share of the extra chroma kept, research (all / dull colours) | Same, design model | Brightness +0.5 stop: share of the lightness change kept, research | Same, design model | Contrast ×1.2: printed L\* range (file 77 → 92.5) | Share of screen colours out of gamut |
|---|---|---|---|---|---|---|
| Newsprint | 0.34-0.35 / 0.53 | 0.45 | 0.75 | 0.65 | 51 → 60 | 72-73 % |
| Uncoated (office) | 0.35-0.38 / 0.56-0.60 | 0.51-0.52 | 0.84-0.87 | 0.70-0.71 | 59-62 → 69-72 | 71-75 % |
| Super-calendered, improved news | 0.41-0.52 / 0.63-0.71 | 0.62 | 0.86-0.93 | 0.82 | 61-68 → 72-80 | 66-72 % |
| Coated | 0.57-0.58 / 0.75-0.77 | 0.64-0.65 | 0.95-0.96 | 0.84-0.87 | 70.5-72.5 → 83-85 | 56-63 % |
| Photo class | 0.63-0.67 / 0.80-0.82 | 0.68 | 0.98 | 0.88 | 74.5 → 88 | 51-55 % |

**Reading it.**
- **Colour.** On newsprint and office paper, a third to a half of a boost survives. Most of the gain goes into
  colours that were already at the edge, which then flatten. Dull colours keep the most, so the Colour control
  boosts dull colours most (vibrance).
- **The research test was not clamped to the screen file.** About 40 % of the boosted colours left what a screen can
  show. Measured against the gain actually visible on an sRGB screen, the kept share is about 0.42 (newsprint), 0.44
  (office), 0.66 (coated) and 0.70 (photo class). The ranking and the conclusion stand.
- **Brightness.** It mostly survives in the mid tones. Anything pushed to the file's white prints as bare paper.
  Darkening never deepens the shadows, because the medium's black is the floor. The design model keeps a little less
  lightness change than the research because its cusp fit trades some lightness near the gamut edge for chroma.
- **Contrast** is compressed by the shorter lightness range: newsprint's printed range is about 2/3 of the file's.
- **Paper colour alone is wrong.** Predicting a darker or absorbent print as "white-paper print × paper colour" gets
  the light tones right (ΔE00 about 1.3-1.5, 2.3 for coated to high-brightener uncoated). The dark tones come out 4-12
  L\* too dark in four of five tests (the CRPC3 → CRPC2 case is right). Absorbent and rough papers raise the black
  independently of their colour [derived].

---

## 6. The adjustment model in plain words

The idea: **the user edits the file sent to the printer, and the chosen paper and technique then print it** [design].
A print is never whiter than its paper, never darker than that medium's black, and never more colourful than that ink
on that paper.

### 6.1 The steps, in order

1. **Decode** the picture to linear light (the app's gamma 2.2). Flat margins (white or paper fill) are separated from
   the picture first, so in printed modes they print as bare paper.
2. **Brightness**, as an exposure change in linear light.
3. **Contrast, Shadows, Highlights and Colour** in Oklab.
4. **Warmth and Colour cast** as a colour filter in linear light, after Colour, so Sepia (Colour −100, Warmth +80)
   tones a grey picture the way a darkroom filter does.
5. **File clamp.** The file cannot hold more than its white or less than its black. If an edited colour leaves that
   range, the pixel takes the furthest point that still fits on the straight line from its pre-edit colour to the
   edited one. A colour already at the file's edge stays there when pushed further.
6. **The medium:** black-point compensation, the cusp-directed lightness fit and the soft gamut clip. The result is
   the ink transmittance relative to the paper. File white gives exactly T = 1.
7. **Materials** (section 8): black lift and colour cast.
8. **Screened prints only:** separation into that press's four inks.
9. **The technique's texture:** screen dots, inkjet banding and tooth, toner grit, spot-ink mottle, and ink spread in
   mm. In the design these add no tone or gamut of their own.
10. **Paper colour × room light**, then the capture mode (film, VHS, CRT, digital, phone, scanner) on the whole card.

### 6.2 Why Oklab

- Oklab is a colour space built so that equal steps look like roughly equal changes, and so that changing
  colourfulness keeps the hue looking the same. CIELAB, the older standard, bends blues toward purple when their
  chroma changes [Ottosson 2020].
- It is cheap: two 3×3 matrices and a cube root.
- The gamut model fits equally well in both spaces: within ΔE00 0.63-0.95 on average of a full Oklab hull clip, against
  0.50-1.08 in CIELAB [derived].

### 6.3 Black-point compensation

`T = c·(1 − Yk) + Yk` in linear light (section 2.2). File black prints as the medium's black, white stays white and
shadow detail is kept. Yk is 0.0049 for glossy photo, 0.010 for premium coated, 0.022 for magazine, 0.058 for office
paper and 0.106 for newsprint (section 3.1).

### 6.4 The cusp fit and the soft clip

- **The limit at each lightness.** For a colour's hue, the model finds the medium's cusp by blending between the six
  measured cusps (section 3.3). The most colourful printable chroma at a given lightness then runs in a straight line
  from the cusp up to paper white, and in a slightly bowed line (exponent 0.8) down to the medium's black.
- **Chroma scale.** At the six cusp hues the limit is the measured solid itself (scale 1.0). Half-way between two
  cusps it is 0.9, because straight blending overstates the real boundary there [design, from the research fit].
- **The cusp-directed lightness fit.** If a colour is more colourful than the paper can print at its lightness, its
  lightness first moves toward the lightness where that hue is most colourful on this paper, in proportion to how
  saturated it was. Colours that already fit do not move, so skin, red and orange are untouched.
  - Without this step, very light and very colourful file colours (yellow, cyan, green) were clipped at their own
    lightness and turned into a pale cream on every paper, even glossy: file yellow at C\* 20 instead of 88.
  - With it, file primaries print as that medium's solids: hue within 6°, 0.95-1.00 of the reachable chroma.
- **The soft clip.** Chroma up to 80 % of the limit passes unchanged. Above that it eases smoothly into the limit, so
  saturated gradients do not flatten into bands.

### 6.5 Screened prints: through an ink separation

- Halftone and newsprint make colour from four inks in dots, so the target colour has to become ink amounts.
- The design converts each colour into cyan, magenta, yellow and black amounts against that press's measured inks
  (coated, uncoated or newsprint; section 3.6).
- **Moderate grey-component replacement.** Black ink starts at 45 % grey and reaches at most 95 %. Skin tones get no
  black, and a mid grey gets about 16 % black [derived, design self-test].
- Where the inks cannot reach the target, the colour is clipped at constant hue. This costs ΔE00 0.9-1.5 on average
  (2.5-4.3 at the 95th percentile, hue shift under 1.6°).
- The gamut of a screened print is the ink gamut, built from 24 ink mixes, not the cusp table. The ISO cusps and the
  measured ink model disagree by up to 16° in hue for coated cyan.
- The ink amounts are baked into a 17³ table. The print pass writes both the colour those inks make and the ink
  amounts, and the piece shader draws dots of those amounts in those inks. So the dots and the average colour agree:
  the average of the real dots is within ΔE00 0.5-0.7 of the target.
- The four screens get fixed phase offsets so they do not share a centre. With a shared centre, the cell average
  missed by up to 5.2 ΔE00; with the offsets the worst is 0.74.
- **Photocopy and stencil prints** are not mapped. The mode's own toner threshold or spot inks are the medium, and the
  adjustments act on the file before them.

### 6.6 How exact it is

| Part | Compared with | Mean ΔE00 | 95th percentile |
|---|---|---|---|
| Six-cusp model, CIELAB (research version) | Full measured-hull clip, all 15 sets | 0.50-1.08 | 1.7-3.3 |
| Same model in Oklab | Full Oklab hull clip | 0.63-0.95 | 2.2-3.1 |
| Two equally valid clips (CIELAB hue against Oklab hue) | Each other | 1.0-1.35 | 3.3-5.7 |
| Soft knee against hard clip | Each other | 0.16-0.23 | 0.75-1.04 |
| Design model primaries | Research primaries | 0.07 (max 0.22) | — |
| 33³ lookup table | The exact model | 0.040-0.048 | 0.18-0.22 |
| Screened ink-gamut clip | The medium target | 0.9-1.5 | 2.5-4.3 |
| Stand-in media (inkjet, toner, RA-4) | An unknown real device | — | Set by the black: ±3-6 L\* |

Against a real colour-managed print of a registered condition, the model is within about 1 ΔE00 on average and about
3 at the 95th percentile. That is less than the spread between valid gamut-mapping choices and between vendors'
perceptual tables.

### 6.7 What was tried and rejected

| Approach | Why not |
|---|---|
| One 3×4 colour matrix per medium | Mean error 6-8 ΔE00 against the measured hull. |
| Paper colour only, no per-medium black | Dark tones off by 4-12 L\*. |
| Clipping chroma at constant lightness | Bleached light saturated colours on every paper (file yellow at C\* 20 on glossy photo). |
| Clamping the file edit at constant Oklab lightness | Made pure blue *less* blue at Colour +10. |
| Repainting screen dots to match a target (a normaliser) | Replaced by the ink separation, which makes dots and target agree by construction. |
| An out-of-gamut overlay | It would always be on (section 2.3). |

### 6.8 Where it runs

- A small GPU pass per printed piece applies the edit and the medium. It writes a "print albedo" that the piece,
  shadow and glue shaders read instead of the raw picture.
- The medium is a 33³ lookup table built once per print condition (22-41 ms, in idle time or a worker, never during a
  drag).
- The values never enter the piece build key, so a drag never rebuilds or re-cuts anything. The frame after release is
  the same as the last drag frame.

---

## 7. The seven controls

All seven are integers from −100 to +100, 0 means unchanged, and they are stored per picture (and for the card's own
photo) [design]. The same seven appear at every skill level. They are amount sliders centred on 0, so the neat-on-the-
right rule for messy↔neat controls does not apply to them.

| Control | Ends | What it does | Inside |
|---|---|---|---|
| **Brightness** | Darker ↔ Lighter | Like asking the photo lab for a lighter or darker print. | ±1.5 stops of exposure in linear light. Lighter: a smooth shoulder from 0.75 rolls the highlights into file white, so nothing clips. Darker: a plain multiply, so highlights go grey, like a darker lab print. |
| **Contrast** | Softer ↔ Punchier | Spreads light and dark tones apart, or brings them together. | An S-curve on Oklab lightness about L 0.6, blended in evenly along the track. Midtone slope 1.07 at +10, 1.21 at +30, 1.68 at +100, 0.60 at −100. Black and white stay fixed. The medium's black sets how far it can go. |
| **Colour** | Muted ↔ Vivid | Makes colours stronger (dull ones most) or quieter, down to black and white. | Negative: chroma × (1 + value/100), so −100 is black and white. Positive: vibrance, up to +70 % chroma for dull colours and +28 % for strong ones. |
| **Warmth** | Cooler ↔ Warmer | Like a colour filter in the printer: warms or cools the photo itself (room light is a separate setting). | A filter along the colour of daylight and lamplight: ±80 mired around 6504 K, like whites from 13,560 K to 4,280 K. |
| **Shadows** (More) | Darker ↔ Lighter | Lightens or darkens the dark parts only. Black stays black. | A smooth bump of ±0.12 Oklab lightness peaking a third of the way up. |
| **Highlights** (More) | Darker ↔ Lighter | Lightens or darkens the light parts only. White stays the paper. | The same bump peaking two thirds of the way up. |
| **Colour cast** (More) | Greener ↔ Pinker | Removes a green or pink tinge, like the fine colour filter at a photo lab. | A green gain of up to ×1.41 or ÷1.41, applied as a filter. |

**Quick picks** set all seven at once: Natural (the one reset), Brighter, Punchy, Soft, Warm, Cool, Faded, Black &
white and Sepia. A pick stores its values, not its name.

### 7.1 Why white never gets brighter than the paper

1. **Physics.** The print is `paper × T`, and ink can only remove light, so T ≤ 1.
2. **Brightness** lightens with a shoulder that ends at the file's white, and the file clamp keeps every edit inside
   the file.
3. **Warmth and Colour cast** are scaled so that white's brightest channel stays at 1. A filter only removes light.
4. **The medium** maps file white to T = 1 exactly: the whitest a print can be is bare paper.
5. **Materials** black lift and colour cast leave T = 1 at 1. The cast is a per-channel ink-density exponent, and 1
   to any power is still 1.
6. **There is no white ink.** In printed modes on a paper that is not white (kraft, coloured card, newsprint), the
   White margin option is disabled with a plain note, because a printer has no white ink and the margin shows the
   paper.
7. **A test checks it** (gate PA-G1): every control at ±100, every Quick pick, every print condition and every
   Materials level. A white picture on newsprint never comes out brighter than bare newsprint beside it.

The one exception is the paper itself. A whitened paper can look bluer and slightly brighter under UV-rich light
(section 9). That is the paper, and the print on it follows.

So a newspaper photo made brighter becomes paler and greyer, never glowing.

### 7.2 Black never gets darker than the medium

The medium's black is the floor: file black prints at the medium's black luminance within ±3 %, and nothing prints
darker (gate PA-G2). On newsprint, darkening a picture compresses the shadows instead of deepening them.

### 7.3 Telling the user when a control stops working

- Each slider shows a **hatched stretch** where the print keeps less than half of the file's change, worked out from
  the picture's own pixels. A tooltip gives a plain reason, for example that newspaper can show only about a third of
  the extra colour, or cannot print a deeper black.
- When a print ignores a control over its whole range, the track is **greyed** with one short line. Example: Colour on
  a black-toner photocopy.
- A small pencil-style note appears once, only when a drag ends inside a weak stretch. No dialogs, no red, no warning
  icons.
- Measured on a test palette: on the default office-inkjet style no track is hatched, nor on glossy photo paper. On
  newsprint about a fifth of the total track length is hatched [design self-test].

---

## 8. The Materials skill channel and print quality

Skill in Gluesday sets how well things are made and the quality of the materials and kit used, never which paper,
glue or tool is allowed. For prints, the design adds a **Materials** channel to the planned skill mixer [design]. It
follows the master skill and can be trimmed. Like every skill control it runs from Daycare on the left to God-like on
the right. It never changes the paper or the technique, only how well that print is made.

| Level | Black lift | Colour cast (max extra ink density) | Screen ruling × | Plate misregistration | Inkjet banding × | Ink spread × | Print-to-cut offset |
|---|---|---|---|---|---|---|---|
| Daycare | 0.050 | ×1.29 | 0.55 | 0.30 mm | 3.0 | 1.8 | 1.5 mm |
| Kindergarten | 0.032 | ×1.16 | 0.66 | 0.19 mm | 2.3 | 1.6 | 0.87 mm |
| Weekend crafter | 0.006 | ×1.02 | 0.89 | 0.066 mm | 0.98 | 1.2 | 0.14 mm |
| Master paper artist | 0 | none | 1.00 | 0.05 mm (a correct press) | 0.3 | 1.0 | 0.05 mm |
| God-like | 0 | none | 1.33 | 0 | 0 | 0.75 | 0 |

All constants are [est]. The misregistration column is for office paper; each press class has its own correct-press
value (section 3.5).

**What each term does.**
- **Black lift:** weak or worn ink. The black rises toward grey; white stays paper. Relative black L\* by level
  [derived]:

  | Paper (condition) | Master and God-like | Weekend crafter | Kindergarten | Daycare |
  |---|---|---|---|---|
  | Glossy photo (CRPC7) | 4.5 | 9.7 | 22.6 | 28.0 |
  | Premium coated (CRPC6) | 9.0 | 13.2 | 24.2 | 29.3 |
  | Magazine (CRPC4) | 16.6 | 19.3 | 27.7 | 32.1 |
  | Office (CRPC3) | 28.9 | 30.3 | 35.6 | 38.7 |
  | Newsprint (CRPC1) | 38.8 | 39.8 | 43.4 | 45.7 |

  At Daycare, a glossy photo's black is about as grey as an office print's at its best.
- **Colour cast:** a wrong or faded profile, or a low cartridge. One channel gets denser, with one hue per sheet. A
  mid tone in that channel prints at 0.41 instead of 0.50 at Daycare, and 0.494 at Weekend crafter [derived].
- **Screen ruling:** a cheap, coarse screen at the low end. Newsprint drops from 85 to about 47 lpi at Daycare, with
  dots you can see. At God-like a coated screen reaches about 200 lpi, finer than a real press [derived].
- **Misregistration:** the colour plates sit apart, so edges fringe. Flat areas do not change.
- **Inkjet banding:** stripes along the paper from clogged nozzles.
- **Ink spread:** cheap ink bleeding on cheap paper.
- **Print-to-cut offset:** where the print sits relative to the cut. Materials owns this, and the Cutting channel owns
  the cutter's own error. Each is tested separately.

**Rules.**
- Weekend crafter is subtle, so the defaults look good untouched.
- God-like has no faults, and its screen and ink spread are slightly better than physics allows. It still prints with
  that medium's black and gamut: a God-like newspaper print is still a newspaper print.
- White stays exactly the paper at every level.
- Every term is a shader uniform, so dragging the Materials channel rebuilds nothing.
- The seven photo colour controls do not depend on skill. They are printer settings the user chooses, not hand skills.

---

## 9. Optical brighteners under room light (later stage)

- **What they are.** Optical brighteners in paper absorb UV light and re-emit it as blue, so the paper looks
  blue-white under daylight. Registered classes [measured, ICC registry]: moderate brightener 8-14 ΔB (FOGRA51) and
  high brightener above 14 ΔB (FOGRA52, whose white has b\* −10 when measured with UV). ΔB is the difference in b\*
  between measuring without and with UV [measured, Yu, Chung & Myers 2015, describing ISO 15397].
- **How big.** A measured inkjet medium: white 95.6 / 2.7 / −10.4 with UV against 95.1 / −0.2 / +1.3 without. The
  brightener lowers b\* by 11.7 and raises L\* by 0.5 [measured, Birkett & Spontelli 2016].
- **Light sources.** White LEDs carry almost no UV, so they do not excite brighteners [measured, Birkett & Spontelli
  2016; see also `RENDER_REALISM.md` §3.4].
- **The design** (stage P3):

  | Per paper: brightener ΔB | Per light: UV share |
  |---|---|
  | Printer paper 15 (high class) | Sun 0.8 |
  | Glossy photo 12 [est] | Window 0.6 |
  | Magazine 10 [est] | Scanner lamp 0.3 |
  | Matte photo, cardstock 8 [est] | Softbox 0.1 |
  | Wrapping paper 6 [est] | Lamp 0.05 |
  | Newsprint, kraft, cardboard, construction, tissue, watercolour (cotton), foil, glitter, vellum, parchment: 0 | Fire 0.02; candle and fairy lights 0 |

  The UV shares are all [est]. The paper colour moves by b\* −u·ΔB and L\* +u·ΔB·0.043, where u is the UV share
  reaching the card. Office paper in full UV goes from L\* 97.6, b\* +1.4 to L\* 98.2, b\* −13.6 [derived, design
  self-test].
- **What the viewer sees.** Under candle and fairy lights a whitened office or photo paper falls back to its slightly
  warm base and looks closer to cream card. Under window light it looks blue-white next to newsprint or kraft. Printed
  areas shift less than bare paper, because inks are not fluorescent (fluorescent spot inks aside).
- Because a whitened paper can send back more blue than falls on it, its colour may exceed 1 in the blue channel. The
  renderer must not clamp it.

---

## 10. Today in Gluesday

As of this writing the app has no photo colour controls, and each print mode makes its own tone and colour in the
piece shader (`render/shaders/piece.ts`, `render/shaders/paper.ts`):

- **Photo:** a 6 % saturation boost, and file black prints as pure black, darker than any real print.
- **Inkjet:** a black floor tied to the paper's ink absorption (0.022-0.082 of the paper) and a slight desaturation.
- **Halftone and newsprint:** one shared ink table, a simple RGB-to-CMYK split, simulated dot gain and, on newsprint, a
  "dull" ink mix plus a 12 % grey mix.
- **Stencil (riso):** three fixed spot inks. **Photocopy:** a toner threshold.

So black, white and gamut are not tied to measured data, and there is nothing for an edit to respect. The design
replaces these with one measured medium per print condition and keeps only each technique's texture. It lines up with
`RENDER_REALISM.md` R-04 (per-condition ink tables, newsprint paper colour, 150 lpi for magazines) and R-15 (optical
gain). Physical gain stays at 0 in mapped screened prints, because the separation already lands on the measured colour.

---

## 11. Where results disagree

1. **How much of a Colour boost survives.** The research (hard clip, edit not clamped to the file) found 0.34-0.67 of
   the extra chroma kept. The design model with the cusp fit keeps 0.45-0.68. Relative to the gain visible on screen,
   the research figure is 0.42-0.70. All three agree on the order: newsprint < office < coated < photo.
2. **How much of a brightening survives.** Research 0.75-0.98, design model 0.65-0.88. The cusp fit trades a little
   lightness near the gamut edge for chroma.
3. **Gamut volumes.** Commercial tools differ from each other by 1-16 % on the offset reference sets, and by 45-91 % on
   measured inkjet profiles. Volumes rank media; they are not exact.
4. **Office inkjet black.** The research value is Yk 0.058 (L\* 29), from the CRPC3 stand-in. The realism critic
   suggested 0.04-0.05 for a modern pigment black, based on a single patent range. The verified 0.058 stays until a
   real print is measured.
5. **Photo paper black.** A fine-art sheet's datasheet claims Dmax up to 2.4 or more; that sheet is a low-gloss
   coating, and the claim is a vendor one. The chromogenic paper curve levels off at about 2.2-2.35 [figure]. The
   design uses CRPC7 (2.31, measured).
6. **Cardstock.** The research grid puts card under uncoated, but one research summary row pairs cardstock with premium
   coated paper (CRPC6 or FOGRA51). Greeting-card board is often coated on its face [est]. The design uses uncoated
   (CRPC3) for now.
7. **Magazine.** The research suggests publication coated (CRPC5) for magazines, or super-calendered (CRPC4) for thin
   stock. The design maps the magazine page to CRPC4: black L\* 16.6 instead of 9.9.
8. **Cusp tables against measured inks.** The ISO cusps and the measured coated inks disagree by up to 16° in cyan's
   hue. Screened prints therefore use cusps built from their own inks.
9. **App paper whites against real paper.** Approximate CIELAB of the app's paper colours [derived; screen colours
   with a D65 white, while the registered values use D50, so compare loosely]: glossy photo #ffffff is L\* 100,
   brighter than any real paper (97 at most); the magazine page is about 96, against 88-89 for super-calendered stock;
   newspaper is about 88 / −0.5 / +8, against 85 / 1 / 5 for registered newsprint. The design keeps the app's paper
   colours and reports this to the paper owner. It changes no paper colour.
10. **Brightener size.** The design shifts office paper's b\* by −15 at full UV: about −9 under window light and −12 in
    sun. `RENDER_REALISM.md` R-19 sizes the daylight shift at −5 to −10, a target it marks unverified.
11. **Viewing standard.** ISO 3664 was revised in 2025. The lux values above are from the 2009 edition.

---

## 12. Open questions

- **Check against a real soft proof.** Do the design model's kept shares (section 5) hold against an ICC soft proof of
  the same edit? The two later changes (cusp fit, chroma scale 1.0 at the cusps) were checked against the research
  primaries, but not re-measured against the full measured hulls. Until then, the gate tolerance stays widened.
- **Measure real prints.** There is no open data for desktop inkjet, toner, chromogenic photo prints or stencil
  prints. A test chart printed on each paper, photographed or scanned under known light next to a grey card, would
  replace the stand-ins. By the calibration rule, only real photos and scans count.
- **Office inkjet black:** 0.058 or 0.04-0.05 (section 11.4).
- **Surface classes** of cardstock, foil, glitter and vellum (section 11.6).
- **App paper whites** for glossy photo, magazine and newspaper (section 11.9). This is for the paper owner.
- **"Home printer, no colour management"** (full dot gain, `tviMix` 1): later stage, no UI yet.
- **Optical brighteners under room light:** later stage. Its UV shares are estimates.
- **Photocopy and stencil prints** have no model for hatched slider stretches yet.
- **Materials constants** are all estimates. Tune them on real home prints with weak ink, a clogged head and a
  misfed sheet.

---

## 13. Illustration ideas

1. **Gamut slices.** One hue slice (red, then blue) for newsprint, office, magazine, coated and glossy photo, with the
   sRGB slice behind it: the cusp triangles shrinking and rising.
2. **One photo, four papers.** The same picture with the same Colour +30 edit on newsprint, office, magazine and
   glossy photo paper, side by side under the same light.
3. **Black-point compensation.** A grey ramp on newsprint without BPC (shadows blocked) and with it (shadows kept but
   grey).
4. **Paper colour is not enough.** Kraft paper: "white print × kraft colour" against the per-medium black. The
   shadows differ by up to 12 L\*.
5. **Brighteners.** Office paper and newsprint side by side under window light and under candle light.
6. **The Materials ladder.** The same newspaper photo at Daycare, Kindergarten, Weekend crafter, Master and God-like.

---

## 14. Sources

Only sources checked in the research notes behind this file or `RENDER_REALISM.md` are listed. Notes in brackets say
how a source was used, or what limits it.

**Standards bodies and registered data**
- ICC: CMYK characterisation data registry (FOGRA29, 39, 47, 51, 52, 53, 54; IFRA26; CRPC1-7). https://registry.color.org/cmyk-registry/
- ISO: ISO 15339-2 reference characterisation data CRPC1-CRPC7. https://standards.iso.org/iso/15339/-2/
- ICC: Colorimetric TVI explainer. https://registry.color.org/cmyk-registry/files/ColorimetricTVI.pdf
- ICC: White Paper 1, Perceptual rendering fundamentals (revised 2012). https://archive.color.org/files/whitepapers/ICC_White_Paper1_revised-Feb2012.pdf
- ICC: White Paper 40, Black-point compensation: theory and application (2010). https://archive.color.org/files/WP40-Black_Point_Compensation_2010-07-27.pdf
- Adobe Systems (2006): Adobe Systems' implementation of black point compensation (hosted by the ICC). https://www.color.org/AdobeBPC.pdf
- ICC: Technote, Partial adaptation. https://www.color.org/technotes/ICC-Technote-PartialAdaptation.pdf
- ICC: v4 perceptual reference medium gamut. https://www.color.org/v4_prmg/
- ISO 3664:2025, Graphic technology and photography: viewing conditions. https://www.iso.org/standard/83759.html [catalogue page only; 2009 values via summaries]

**Papers**
- Birkett, W. B. & Spontelli, C. (2016). Color management with OBAs: theory and practice. TAGA Proceedings. https://printing.org/docs/default-source/publications/t160085.pdf
- Yu, C., Chung, R. & Myers, B. L. (2015). The effect of OBA in paper and illumination level on perceptibility of printed colors. TAGA Proceedings. https://library-files.taga.org/2015-proceedings/T20150096.pdf
- Yordanov, S., Spiridonov, I. & Boeva, R. (2022). Investigation of the colour reproduction quality of inkjet digital printing machines. GRID 2022. https://doi.org/10.24867/GRID-2022-p42
- Perales, E. et al. (2009). Comparison of color gamuts among several types of paper with the same printing technology. Color Research & Application 34(4). https://doi.org/10.1002/col.20506 [abstract only]
- Kašiković, N. et al. (2023). Influence of paper properties and printing machines properties on optical density in electrophotography. Tehnički vjesnik 30(2). https://doi.org/10.17559/TV-20220725151112 [qualitative finding used]
- Henley, S. A. & Fairchild, M. D. (2000). Quantifying mixed adaptation in cross-media color reproduction. IS&T Color Imaging Conference 8. https://doi.org/10.2352/CIC.2000.8.1.art00055 [abstract only]
- Morovič, J. & Luo, M. R. (2001). The fundamentals of gamut mapping: a survey. Journal of Imaging Science and Technology 45(3). https://doi.org/10.2352/J.ImagingSci.Technol.2001.45.3.art00013 [abstract only]
- Ukishima, M. et al. (2009). A simple method to measure MTF of paper and its application for dot gain analysis. IEICE Transactions on Fundamentals E92-A(12). https://doi.org/10.1587/transfun.E92.A.3328
- Oztan, B., Sharma, G. & Loce, R. P. (2005). Quantitative evaluation of misregistration induced color shifts in color halftones. Proc. SPIE 5667. https://doi.org/10.1117/12.585072 [via `RENDER_REALISM.md`]
- Ottosson, B. (2020). A perceptual color space for image processing (Oklab). https://bottosson.github.io/posts/oklab/
- Ottosson, B. (2021). sRGB gamut clipping (the cusp-triangle idea adapted here). https://bottosson.github.io/posts/gamutclipping/
- Sharma, G., Wu, W. & Dalal, E. N. (2005). The CIEDE2000 color-difference formula: implementation notes, supplementary test data, and mathematical observations. Color Research & Application 30(1). https://doi.org/10.1002/col.20070 [the self-test's ΔE00 reference]

**Vendor documents and manuals**
- Fujifilm Europe (2025). Fine Art Baryte Gloss Paper 310 gsm, datasheet. https://asset.fujifilm.com/master/emea/files/2025-07/e7e30d50d67beb75aceb8cc28055cddb/Fine-Art-Baryte-Gloss-Paper-310gsm_new.pdf
- Kodak Alaris (2019). Kodak Ektacolor Edge paper, publication E-7020. https://business.kodakmoments.com/sites/default/files/wysiwyg/pro/paper/E7020.pdf
- HP. US patent 8147602 B2, Dye-based ink. https://patents.google.com/patent/US8147602B2/en
- Krita manual: Soft proofing. https://docs.krita.org/en/user_manual/soft_proofing.html

**Not opened (search summaries only):** professional photo-editor help pages (they refused automated access); community
spot-ink lists for stencil duplicators; a toner patent with a 1.40 calibration aim; the full texts of ISO 3664, ISO
15397 and ISO 18619.
