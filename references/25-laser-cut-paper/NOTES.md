# 25 - Laser-cut paper and card, with die-cut for comparison

32 images: 31 ground-truth and 1 mood-only. **All 32 are real captures: 30 photos and 2 scans.** None is a render, AI image or digital composite. Three photos carry an Instagram-style filter (bristol vellum stack, stacked-corrugated stand, die-cut squid); their `capture_note` says the colours are unreliable, as in other folders.

[verify 2026-12-18: the Rankin "Laser-cut Christmas Card" (Flickr 16400863980) was removed. The photographer calls it a processing variant, and a native-resolution crop shows posterised areas with drawn dark contours, so the "photo" label was not honest and its "no browning" lesson could not be read from it. The unprocessed photo of the same card is already in `02-knife-cuts` (16587885335). The file is kept outside the repo in the verify folder.]

- 27 are laser cuts: paper, card, board and corrugated, plus one wood analogue.
- 5 are die cuts, for comparison.

The images are reference for a "Laser cutter" cut-out option. They show:

- how a CO2 laser cut actually looks on paper and card: wall colour, the line on the top face, soot haze, dwell and pierce marks, perforation, slugs, and the minimum feature size;
- how that differs from a steel-rule die cut.

The research behind the numbers is in the workflow notes (`laser-research/notes.md`). The citations needed to check every claim are repeated in **References** below, so this file stands alone.

- **Ground-truth** means a real photo or scan in which the cut material is paper, card or paperboard. Calibrate colour, contrast and size only on these.
- **Mood-only** means a real photo of the same mechanism on another material. Only the wood-puzzle underside is mood-only. Use it for pattern only, never for colour.

Licences:

| Licence | n | Shippable? |
|---|---|---|
| CC BY 2.0 | 13 | yes, with credit |
| CC BY-SA 2.0 | 3 | yes, with credit, share-alike |
| CC0 1.0 | 2 | yes |
| CC BY-NC-SA 2.0 | 7 | **reference only** |
| CC BY-NC 2.0 | 3 | **reference only** |
| CC BY-NC-ND 2.0 | 3 | **reference only** |
| CC BY-ND 2.0 | 1 | **reference only** |

18 images are under free licences and 14 are reference-only. All 32 licences were re-read from the source pages on 2026-12-18 and match. NC and ND images follow the folder 02 and 04 rule: they are for looking at and measuring, never for shipping, cropping into assets or training a texture. Each such entry says "Reference only" in its `capture_note`.

Sources:

- 27 images come from Flickr, at the 1024 px "_b" size. One is 800 px because that is the largest public size.
- 5 come from Wikimedia Commons, as 1280 or 1920 px thumbnails. [verify: the earlier "27 Flickr + 6 Commons" was miscounted; it was 28 + 5 before the removal above.] The `capture_note` names the size of the original and the Flickr original.

**Scale convention** (same as folders 17 and 23): an A6 card, 148x105 mm, rendered at 1500 px is about 0.1 mm/px.

- "(est.)" marks an estimate made from known object sizes.
- "probe" marks a value I measured on the file.
- Each description ends with the standard measurement block: light-tone mean, dark-tone mean, luma mean and SD at 400 px, and fine-grain SD at native resolution.
- For laser images on a pale ground, the dark-tone mean is usually dominated by cut walls and kerf shadow, which makes it a usable wall colour.

## Audit log

- **Searched.** Flickr CC search pages, filtered to licences 1-6 and 9-16, with 59 queries. Examples: laser cut paper (edge, macro, closeup, detail), laser cut cardstock, bristol, vellum, kraft, chipboard, mat board, photo paper, tissue paper, laser cut tabs, laser scorch, laser cut burn marks, laser cutter honeycomb, laser cutter fire, laser perforated paper, laser engraved paper, laser cut Christmas card, laser cut filigree, die cut paper, die cut scrap victorian, steel rule die, kiss cut stickers. Searching gave 690 candidates (466 in round 1 and 224 in round 2). All were viewed on contact sheets. 65 were shortlisted, and about 40 were opened at 1024 px with native-resolution crops of the edges. Wikimedia Commons was searched through the API (generator=search, filetype:bitmap). Openverse was throttled for the whole session.
- **Checks.**
  - Every file starts with the JPEG signature FF D8, is larger than 15 KB, and decodes in System.Drawing.
  - Every Flickr licence was re-read from the photo page.
  - Duplicates were checked against all manifests in 01-26. Three duplicates of folder 02 were removed: the single paper cube, the kraft circle card 6899009333 and the Hoffmann cat stand-up. They are listed in section 2.
- **Rejected.**
  - Acrylic with protective paper, acrylic flame shots and metal cards: not paper.
  - Plywood on the bed: not paper.
  - Tarbell "detail" (1278618271) and "unwhole cube pieces" (1278612755): the material is not stated and looks like thin plywood, although "detail" is the only clear photo of faceted small holes.
  - Tilt-shift duplicates, an Etsy-style mock-up, and a Reader's Digest ornament whose cutting method is unknown.
- **Not found (gaps).** No openly licensed real photo turned up for:
  - a flame or flare-up on paper during cutting;
  - masking tape on paper before or after a cut;
  - honeycomb flashback dots on the back of paper (the only clear case is the wood puzzle);
  - a glossy melted bead on coated, laminated or photo paper;
  - deliberate tabs or bridges in paper, shown close up (the mat-board rings show dashed circles at a distance only);
  - a diode-laser cut on white paper.

  These cues are taken from the literature and vendor notes listed under References, and are marked "(lit.)" or "(vendor)".

## 1. What the images and the literature agree on

1. **The wall is browned; the face mostly is not.** Paper is cut by thermal decomposition and evaporation of cellulose and hemicellulose. What remains at the wall is a thin heat-affected zone (HAZ), from yellow through brown to carbonised black (lit.: Rosnan 2022; GRID 2020 review). In photos it shows as:
   - a **tan rim** on white paper (watercolour cubes, rainbow cubes);
   - **tan to brown walls** on bristol, cover stock and mat board (bristol vellum stack, the Collins invitation, the mat-board rings);
   - **grey-brown walls** on grey-core board (white-top test pieces);
   - **brown to near-black** on corrugated (hub, stacked stand).
   
   Seen square-on, a skilled cut on white card shows only a hairline, and often nothing at all at card distance (the waste skeleton; the removed Christmas card no longer supports this).
2. **Darkness scales with energy per length, not with power alone.**
   - Slower speed widens both the kerf and the HAZ. Speed is the most significant parameter for HAZ size (lit.: Rosnan 2022).
   - Excess power widens the kerf and adds char and fumes (lit.: Federle & Keller 1992, via the GRID 2020 review).
   - In one class test on cardboard, a 50 mm part measured 49.80-49.89 mm at the usual speed but 49.43 mm at one fifth of that speed (vendor/maker: MIT 863.20 group report). That is about 0.1-0.2 mm against about 0.57 mm of material lost, so roughly three to five times the kerf. The board was about 4.4 mm thick, and speeds 5.0 and 7.6 did not cut through.
3. **Lignin-rich papers yellow and brown more.** In the colour-change work on laser-cut paper, lignin is named as the main cause of yellowing (lit.: Stepanov et al. 2010, LIA abstract). So kraft, newsprint, chipboard and corrugated brown more than bleached white paper.
4. **Soot is lumpy and directional, not an even halo.**
   - The Tim Regan sheet shows neutral-grey blooms at spires, inner corners and run ends, all leaning the same way. They are 15-30 % darker than clean card (probe).
   - The engraved kraft card has a smoke band on one side of the text only, up to about 20 % darker (probe).
   - Vendors say fumes are pulled across the sheet by the exhaust, and that air assist reduces surface and underside smoke deposits (vendor: Cut Laser Cut).
5. **Corners and pierces get extra dose.** The head slows at corners while the beam stays on. Controllers therefore offer a separate "min" or "corner" power, to be lowered if corners scorch (vendor: LightBurn docs). Where perforation lines cross, the extra dose punches a full, brighter hole (the elephant-hide grid). The square ends of the grey-card slits are darker than their sides.
6. **Pulsed beam = beaded kerf.** Seen close up, a pulsed cut shows a regular dashed or beaded pattern along the kerf (grey-card slits; the photographer notes the laser "seems to be pulsed"). At low power the same mechanism leaves a dotted perforation instead of a full cut (the elephant-hide grid, the pierce stipple).
7. **Small features fail by shape, not by blur.**
   - In red paper, a 7x7 grid of 0.5 mm holes at about 0.95 mm pitch leaves webs of about 0.35-0.4 mm, and they survive (probe, with a ruler). [verify: earlier text said 8x8, 0.8 mm pitch and 0.25-0.3 mm webs; re-measured on the ruler ticks at about 19.4 px/mm.]
   - Below a few kerf widths, holes stop being faithful. They turn C-shaped or blobby, or keep a partly attached slug ("Test many circles").
   - [verify: struck "small islands go missing (the city map)". The map shows cream shapes behind a black sheet that are most likely cut openings, not islands, and there is no scale in frame.]
   - Literature, 30 W CO2 on lab papers: the smallest channel widths that still worked ranged from 24 µm on nitrocellulose to 139 µm on filter paper, and a designed 1100 µm feature came out at 931-1009 µm, so about 90-170 µm was lost to the beam (lit.: Mahmud et al. 2018).
8. **Slugs often stay in.** In paper, a cut-out frequently stays in its hole, held by friction and a few uncut fibres. It then reads as a dark outline, not a hole (cross-cut squares, the Regan sheet, the grey-card slits). Small slugs that do fall out lie about as flat discs with the same tan rim (watercolour cubes).
9. **The laser edge is sealed.** A laser-cut paper edge has no protruding fibres and sheds less dust than a mechanically cut edge (lit.: Malmberg & Kujanpää 2006, via the GRID 2020 review). A die edge shows a slight burnished bevel and rounded slot ends instead (edge-die card).

## 2. Useful images already in other folders (listed, not copied)

- `02-knife-cuts/laser-cut__single-paper-cube__commons.jpg`: the clearest tan to brown wall on white paper finger joints (`#b08a5a` to `#7a5a3a`).
- `02-knife-cuts/laser-cut__kraft-circle-pattern__flickr.jpg` (Flickr 6899009333): kraft board, where every cut reads as a dark outline about 0.2-0.3 mm wide (`#3a2a1a`).
- `02-knife-cuts/laser-cut__layered-white-card__flickr.jpg`, `laser-cut__christmas-tree-card__flickr.jpg` and `laser-cut__popup-card-rickshaw__unsplash.jpg`.
- `02-knife-cuts/die-cut__*`: the cat stand-up (the die follows the print with a 0-1 mm margin), book-page leaves (nicks), Santa-hat cardstock (scalloped die), and a plotter-cut flower.
- `04-burned-edges`: flame and char colours, to use for a beginner flare-up scorch.

## 3. What each image teaches

### laser-paper-edge (8)
| File | Lesson |
|---|---|
| `watercolor-paper-cubes-and-fallen-slugs__commons` | Expert look on white paper: a thin light-tan rim, clean faces, and loose disc slugs with the same rim. |
| `watercoloured-paper-cubes__commons` | The wall keeps its own browned-core colour whatever is painted on the face. Teeth show as dotted tan lines. |
| `layered-coloured-paper-light-core-edges__flickr` | Surface-coloured paper shows a pale core line at the cut, while dyed-through paper does not. The cutting method is not stated: use for the core line only. |
| `green-origami-paper-lace__flickr` | Thin paper (about 0.07 mm, est.) cut into strands about 1 mm wide (est.). The wall is too thin to show a brown rim. Thin lace ripples. A clear film shows in the openings, so the lace seems to sit on a carrier: it does not prove unsupported 1 mm strands hold. |
| `grey-card-slits-pulsed-kerf__flickr` | A cut but unremoved sliver reads as a dark line. The pulsed kerf beads, and slit ends are darker. |
| `bristol-vellum-layers-brown-walls__flickr` | Wall colour on white bristol is warm tan-brown, darker deep in a stack. Darkest-10 % probe 111,69,34, but the photo is heavily filtered (clipped highlights, warm grade), so treat that value as graded, not calibrated. |
| `bristol-and-mat-board-ring-layers__flickr` | Many white layers give gold-tan wall lines. Dashed circles show what tabs or perforations look like. |
| `cover-stock-trees-on-kraft-invitation__flickr` | White cover-stock letter walls are clearly brown when seen at an angle, while the face stays white. Shows pop-up tabs. |

### laser-filigree (2)
| File | Lesson |
|---|---|
| `black-cardstock-fine-lines__flickr` | On black stock the char is invisible, so only the geometry and the minimum feature show. |
| `city-map-paper-cut__flickr` | Dense machine-cut filigree with crisp square corners. Which layer was cut is not stated and there is no scale, so it gives no minimum-island size. |

### laser-min-feature (2) and laser-perforation (2)
| File | Lesson |
|---|---|
| `perforated-circles-backlit__commons` | Holes near the resolution limit turn C-shaped or blobby, or keep their slug. |
| `half-mm-holes-red-paper-with-ruler__flickr` | A checkable scale: a 7x7 grid of 0.5 mm holes at about 0.95 mm pitch, with webs of about 0.35-0.4 mm (rim to rim) surviving. |
| `elephant-hide-partial-cut-grid__flickr` | Perforation looks like a chain of pulse holes. Crossings get a double dose and make bigger holes. |
| `pierce-stipple-backlit__flickr` | Single pierce holes of about 0.2-0.4 mm in pale paper. The dark dots are most likely the same holes against a dark ground, not scorch; no scorched ring is resolvable. |

### laser-slugs-dropouts (2)
| File | Lesson |
|---|---|
| `card-squares-some-fallen-out__flickr` | Most slugs stay in and read as grey outlines. A few drop out. The board is pale grey-beige, and its faint diagonal lattice covers the whole sheet, not just the squares. |
| `waste-skeleton-white-board__flickr` | What the waste skeleton looks like. Thick white board can be cut with no visible scorch. |

### laser-coated-board (1)
| File | Lesson |
|---|---|
| `white-top-chipboard-test-pieces__flickr` | White-top board: the face is clean and the wall shows the grey core, slightly browned. |

### laser-cardboard (6)
| File | Lesson |
|---|---|
| `double-wall-tooth-macro__flickr` | A light, skilled cut on corrugated: darker liner edges and the flutes in section. |
| `corrugated-hub-dark-edges__flickr` | A heavier cut: dark grey-brown cut faces. |
| `corrugated-slot-sample__flickr` | A product shot of one kerf-wide slot, about 0.2-0.3 mm (est.). |
| `stacked-corrugated-darkened-edges__flickr` | The beginner or too-slow end: near-black liner edges grading to tan over a few mm. |
| `double-wall-panels-with-teeth__commons` | How cut density reads on a panel. The fit is precise enough to need no glue. |
| `cardboard-cubes-finger-joints__flickr` | At arm's length, finger joints read as dotted brown lines. |

### laser-smoke-haze (2), laser-bed-honeycomb (1), laser-backside-scorch (1)
| File | Lesson |
|---|---|
| `white-card-peeled-off-honeycomb__flickr` | Grey soot blooms sit at vertices, 15-30 % darker and directional. The best haze reference. |
| `kraft-engraved-text-smoke-shadow__flickr` | Engraving smoke falls on one side only, in a band about two thirds of the letter height, up to 20 % darker. |
| `white-card-parts-left-on-bed__flickr` | Bed context: parts fall loose and a hex bed lies under the sheet. |
| `wood-puzzle-underside-not-paper__flickr` | Wood analogue (mood-only): exhaust-side staining is worst where cuts crowd together. |

### die-cut (5)
| File | Lesson |
|---|---|
| `german-santa-scrap-sheet__flickr` (scan) | Eight Santas. Smooth die outline 0.5-1 mm outside the print, ties and ladder, white edge, no scorch. |
| `business-card-shaped-corners__flickr` (scan, inferred) | Ornamental die corners on old card. Clean; the grey-silver edge line is the silver-leaf die-cut edge named in the museum description, not aging. |
| `paper-squid-and-octopus__flickr` | Dyed-through card: perfectly smooth curves, a punched hole, no wall colour. |
| `edge-die-card-border__flickr` | Burnished, slightly rounded die edge. Small slots have rounded ends. |
| `embossed-lace-paper-valentine__commons` | Historical punched lace: soft, slightly feathered holes and embossing, with no brown. |

## 4. Cue table: edge colour, haze, kerf and dwell marks by paper

All widths are physical mm on the sheet. A colour shown as a hex code is a probe or a value from folder 02. "est." means an estimate.

| Paper / board | Kerf on the face | Wall colour, seen at an angle | Line on the top face | Soot haze (expert to beginner) | Dwell / pierce / corners | Notes |
|---|---|---|---|---|---|---|
| Office or text paper, 80-120 g, about 0.1 mm | 0.1-0.2 mm (lit. and est.) | Pale tan. Too short to see except edge-on | Usually invisible to a hairline | 0 to 1-3 mm grey blooms | Pierce holes 0.2-0.4 mm (stipple photo; their colour as a surface mark is not shown) | Slugs often stay in. Thin sheets need hold-down (vendor) |
| White card, cover stock, bristol, 200-300 g, 0.25-0.4 mm | 0.15-0.25 mm | Warm tan to light brown, `#b08a5a`-`#7a5a3a`; deep stack about 111,69,34 (from a filtered photo, so graded) | Hairline of brown, at most about 0.05 mm per side | 0 (expert, invisible at card distance) to 2-5 mm grey blooms, 15-30 % darker (probe) | Blooms at spires, inner corners, pierces and run ends | The main Christmas-card case |
| Watercolour or cotton paper and board | 0.15-0.25 mm | Light tan rim | None visible | 0 to faint | Same | Paler than kraft because there is no lignin |
| Kraft paper and board | 0.15-0.25 mm | Dark brown | Dark outline 0.2-0.3 mm wide, `#3a2a1a` (folder 02) | Brown-grey, low contrast on kraft; engraving band up to 20 % darker (probe) | Darker corner spots | Lignin makes it brown more (lit.) |
| Coloured, dyed through | 0.15-0.25 mm | Body colour, darkened toward brown | Thin darker line | Grey | Same | Squid-style die-cut shows no line at all |
| Coloured, surface or printed only | 0.15-0.25 mm | Pale core plus tan | Pale core line can show | Grey | Same | Rosenberg layers |
| Clay- or mineral-coated (gloss or silk art paper, C1S board) | Probably close to uncoated at hobby power (see note) | Coloured or greyish edge, with more smoke (lit.) | Thin grey-brown line | More haze than uncoated (lit.) | Same | No photo found. Coating needs more energy (lit.: Malmberg 2006) and scatters and absorbs more of the beam (Rämö 2004 via the GRID review). [verify: Malmberg 2006 saw a wider kerf only on CaCO3-coated paper above 1100 W with a short focal length, from a blue pigment flame; that does not carry over to 30-100 W cutters.] |
| Film-laminated or resin-coated (photo paper, PE board) | Wider | Possible dark, slightly glossy melted bead | Bead | More | Same | Inference from vendor notes on plastics. No photo found |
| White-top or grey chipboard | 0.2-0.3 mm | Grey-brown core | Clean white face, crisp | Low | Same | Tarbell test pieces |
| Corrugated, single or double wall, 3-7 mm | 0.17-0.25 mm at the usual speed; about 0.57 mm at one fifth speed (maker data) | Liner edges brown to near-black; flute walls tan to brown, graded over a few mm when heavy | Darker liner line | Brown-grey | Corner darkening. Possible flare-up at dense joints | Taper is visible only on thick board |
| Black card | 0.15-0.25 mm | Invisible | None | Invisible | Invisible | Geometry is the only cue |

Rules of thumb (my synthesis, see `laser-research/notes.md`):

- **Kerf** grows with energy per length (P/v) and with defocus. A slower cut or a cut out of focus means a wider kerf.
- **Wall and HAZ band** grows roughly with 1/sqrt(speed), the thermal diffusion length. It is about 0.03 mm per side at fast settings and about 0.06-0.2 mm per side when slow.
  - Rosnan's best HAZ areas, divided by the 5 mm cut length, give about 0.13-0.15 mm total. Their slowest settings give about 0.35 mm (read off their plot, which runs to 2 mm²; not checked independently).
  - These are my arithmetic, and the measured areas may include the kerf itself.
- **Haze** has a direction (the exhaust airflow) and clusters at slow points (vertices, pierces, run ends). On white it is neutral grey. It is not a uniform warm halo.
- **Tiny shapes.** Holes under about 3 kerf widths (about 0.5 mm) go ragged or keep their slug. Webs of about 0.35-0.4 mm are shown surviving in paper (red-paper photo); nothing in this folder shows where narrower webs fail, so a 1.5-2 kerf (0.25-0.3 mm) limit is an estimate. [verify: struck "islands under about 1 mm tend to get lost"; no image here supports an island size.]

## 5. Skill (operator competence) table

| | Beginner | Intermediate | Expert |
|---|---|---|---|
| Settings | Too slow or too much power, focus off, no air assist, no hold-down, dirty bed | Roughly tuned | Energy per length matched to the paper, focus on the surface, moderate air assist, vacuum or pins, clean bed, reduced corner power |
| Kerf | 0.3-0.5 mm | 0.2-0.3 mm | 0.1-0.2 mm |
| Wall | Dark brown to black; kraft and corrugated near-black | Tan-brown | Pale tan; invisible face-on |
| Top-face band | 0.2-0.4 mm brown per side | About 0.1 mm | Hairline (0.03-0.05 mm) |
| Haze | Grey blooms of 2-5 mm at vertices, 15-30 % darker, one direction; a faint wash over dense areas | Faint 1-2 mm blooms at corners only | None visible at card distance |
| Dwell / pierce | Dark dots of 0.3-0.5 mm at every start, plus corner spots | Small dots on close-up | Hidden at lead-ins |
| Completeness | Some segments not through, slugs hanging by fibres, small fibre tears where a piece was pushed out | Occasional stuck slug | Clean, or deliberate tabs |
| Back side | Honeycomb dots and smears (vendor) | Faint | Clean |
| Rare events | Flare-up: a local brown-black scorch blot of a few mm at a dense spot, with the edge burned back (no photo; colours as in folder 04) | | |

## 6. Die-cut against laser (should they be two tools?)

| Cue | Die cut (steel rule) | Laser cutter |
|---|---|---|
| Edge colour | None. A core line shows only on surface-coloured or coated stock | Browned wall from tan to near-black, depending on paper and skill. Neutral-grey soot on the face |
| Edge profile | Slight crush or burnished bevel on the entry face, a slightly rounded top edge (0.05-0.1 mm), a possible burr on the back | Near-vertical sealed wall. A slight V shows only on thick board |
| Inner corners | Radius about 0.2-0.5 mm (rule bending limit, folder 02). Slots have rounded ends | Sharp, down to the beam radius (about 0.05-0.1 mm) |
| Holding | Nicks or ties of 0.3-0.5 mm, and a ladder on scrap sheets | No ties by default. Tabs only if chosen; they look like dashed gaps (vendor: LightBurn) |
| Small holes | Punched clean, or feathered in lace | Ragged or C-shaped below about 0.5 mm; slugs stuck |
| Soot and back side | None | Directional haze, corner blooms, possible bed marks |
| Registration to the print | Margin of 0-1 mm around the printed figure (scraps) | Exact, or offset by registration error only |
| Skill shows as | Die misregistration, a dull die (fibre fuzz, incomplete kiss cut), visible nicks | Char, haze, dwell dots, incomplete cut, wider kerf |

**Recommendation: two tools.**

- **Die cut**: clean edge, slight crushed bevel, nicks or ties, rounded inner corners, no scorch.
- **Laser cutter**: brown wall, haze, dwell marks, sharp corners, kerf-limited detail.

They share the machine-precise path (no wobble, rotation-invariant, physical mm), but their colour cues are opposite and cannot be one slider.

**Isotropy.** The cut itself is isotropic: a round beam gives the same kerf and wall in every direction, and no paper-grain dependence was found in the literature. Two cues are not rotation-symmetric within the sheet:

1. **Haze direction**, set by the airflow at cutting time.
2. **Toolpath-dependent marks**: pierce or start points, corners and run ends.

Both are baked into the piece when it is cut. Rotating the piece afterwards rotates them with it, so "rotation never changes the cut" still holds. Give each piece a fixed haze angle in its own frame, chosen at cut time.

## 7. Implementation hints for the current laser shading

The current shading, from `paper.ts` (tool 7), is:

- a 0.045 mm brown line (0.30, 0.17, 0.08) at 0.9;
- a uniform 0.25 mm warm halo (0.88, 0.78, 0.64) at 0.45;
- smoothing in `laser.ts`.

1. **Keep the hairline line**, but scale its width with skill: about 0.03 mm (expert) to 0.3 mm (beginner) per side. Set its colour per paper: tan on white, near-black on kraft and corrugated, invisible on black.
2. **Replace the uniform warm halo** with:
   - a neutral-grey haze that is directional (one angle per piece) and accumulates with local cut density;
   - extra blooms at vertices with turning angle above about 60 deg, at path start points and at run ends.
   
   Strength: 0 for expert, up to 15-30 % darkening and 2-5 mm long for beginner. The current halo is too warm and too even for white card. Folder 02's estimate of a 0.5-3 mm halo stays valid as the range for intermediate to beginner.
3. **Wall colour (bevel)**: tan to brown, from `#b08a5a` to `#7a5a3a` on white, darker on kraft. It shows only when the wall is lit or seen at an angle. The 2 deg laser bevel in the contact design is fine; there is no measurable taper on sheets under 0.5 mm.
4. **Detail limit**: smoothing at 0.12 mm is about one kerf, so keep it as a function of kerf. Features under about 0.5 mm should degrade into rounding, C-shapes or dropped islands, not into blur.
5. **Optional slugs**: in "cut but not removed" states, a slug reads as a dark outline. Small slugs can lie loose on the table with the same rim.
6. **Back side**: for beginners, faint hex-pattern dots and smears on the back where the piece lay on a dirty bed.

## 8. Links only (videos and pages, not downloaded)

- Eric Strebel, a cardboard and paper-board laser shootout (cube tests on bristol, mat board, chipboard and more): https://www.youtube.com/watch?v=PXW2QNDpxSo (via https://hackaday.com/2021/12/06/cardboard-vs-laser-shootout-a-tale-of-speed-and-power-settings/).
- Make: a round-up of laser-cut paper-lace videos (gantry and galvo): https://makezine.com/article/digital-fabrication/laser-cutting-digital-fabrication/watch-lasers-cut-intricate-lace-designs-paper/.
- Three cardstock scorch and soot videos are already listed in `02-knife-cuts/NOTES.md` (Links).

## References

Peer-reviewed and technical:

- Rosnan, Kong, Enomae, Nakagawa-Izumi (2022). Image analysis of the heat-affected zone of laser-cut heat-resistant paper using Otsu thresholding technique. IJACSA 13(4). doi:10.14569/IJACSA.2022.0130405. Setup: 20 W CO2, 20-100 % power, 4-20 mm/s, 100 g/m² eucalyptus handsheets with 0-40 % aluminium hydroxide. The smallest HAZ areas were 0.63-0.76 mm² per 5 mm cut (all at 20 mm/s, at 60-100 % power), and speed was the most significant factor.
- Pinćjer, Miketić, Tomić, Adamović (2020). Exploring the various parameters of CO2 laser in the cutting of paper. GRID 2020, pp. 261-267. doi:10.24867/GRID-2020-p28 (CC BY). This is a review. It summarises:
  - Federle & Keller 1992 on power, speed and carbonisation;
  - Malmberg 2006 on coatings;
  - Stepanov 2015 on moisture (16.4 J/m dry against 94 J/m wet);
  - Malmberg & Kujanpää 2006 on sealed edges;
  - the poor results with Nd:YAG.
- Pinćjer et al. (2023). Materials 16:2719. doi:10.3390/ma16072719. 80 W CO2 on C1S board: cut failures at low power and high speed.
- Malmberg, Salminen, Kujanpää (2006). Laser cutting of mineral pigment coated papers. ICALEO. doi:10.2351/1.5060924. More coating needs more power. The kerf widened only for CWF paper above 1100 W with a 63.5 mm lens, where a blue flame of pigment particles blocked the beam.
- Hovikorpi et al. (2004). Laser cutting of paper. ICALEO. doi:10.2351/1.5060256.
- Stepanov, Piili, Salminen (2010). Color change in laser cutting of paper material. ICALEO. doi:10.2351/1.5061990. Abstract (also on Crossref; the lia.org node now returns 404): yellowing and carbonisation are the main problems, and lignin is called the commonly known main cause.
- Stepanov, Piili, Saukkonen, Salminen (2011). Effect of linear cutting energy on coloration of paper in laser cutting of paper material. ICALEO. doi:10.2351/1.5062317. Abstract on Crossref (lia.org node 404).
- Stepanov, Saukkonen, Piili, Salminen (2015). Effect of moisture content of paper material on laser cutting. Phys. Procedia 78:120-127. doi:10.1016/j.phpro.2015.11.024. [verify: corrected from 78:138-146, doi .026, which is a different paper, "Possibilities of laser processing of paper materials".]
- Piili (2015). Phys. Procedia 78:163-173. doi:10.1016/j.phpro.2015.11.029. Thesis abstract: https://lutpub.lut.fi/handle/10024/88848.
- Mahmud et al. (2018). Micromachines 9:220. doi:10.3390/mi9050220 (CC BY 4.0). Smallest working channel widths for a 30 W CO2 laser on lab papers, and design-vs-measured widths (1100 µm designed, 931-1009 µm measured).
- Pagès et al. (2005). Opt. Express 13:2351. doi:10.1364/OPEX.13.002351. Diode cutting of paper only works with an IR-absorbing ink.

Vendor and maker (labelled as such):

- LightBurn docs, Min or corner power: https://docs.lightburnsoftware.com/2.0/Reference/CutSettingsEditor/SharedSettings/. Tabs: https://docs.lightburnsoftware.com/2.1/Reference/AddTabs/.
- Cut Laser Cut, burn marks (smoke drawn across the sheet, air assist, separate honeycomb beds for paper, masking): https://cutlasercut.com/drawing-resources/expert-tips/burn-marks/.
- Trotec, processing paper (comb support to limit back-side residue, vacuum hold-down): https://www.troteclaser.com/en-sg/learn-support/helpcenter/laser-processing-paper.
- Xometry, laser cutting paper: https://www.xometry.com/resources/sheet/laser-cutting-paper/.
- MIT 863.20 group laser report (cardboard part widths against speed): https://fab.cba.mit.edu/classes/863.20/CBA/people/group/reports/laser.html.
- MIT EHS laser cutter guidance (flare-ups): https://ehs.mit.edu/wp-content/uploads/MITEHS_Laser_Cutter_Guidance.pdf.
- LightBurn forum, white paper on a low-power diode (the beam is reflected, so the paper skips): https://forum.lightburnsoftware.com/t/white-paper-cutting-problems-on-an-eleksmaker-a3-2-5w/3205.

## Index

| Subtopic | n |
|---|---|
| laser-paper-edge | 8 |
| laser-cardboard | 6 |
| die-cut | 5 |
| laser-filigree | 2 |
| laser-min-feature | 2 |
| laser-perforation | 2 |
| laser-slugs-dropouts | 2 |
| laser-smoke-haze | 2 |
| laser-coated-board | 1 |
| laser-bed-honeycomb | 1 |
| laser-backside-scorch (wood, mood-only) | 1 |
