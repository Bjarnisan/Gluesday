# Real craft-paper colours, and how Gluesday's differ

Colours are CIE L\*a\*b\* / LCh (D65): L\* lightness 0–100, C\* saturation, h hue angle.
Companion files: `real-colours.json` (ours → proposed, with ranges) and `real-colours.png`.

## Answer first

1. **Our bright reds, greens, blues and pinks are screen colours, not paper colours.** Real dyed card and paper in photos and references mostly stops around C\* 40–50 for green, blue and purple and 55–65 for red. We have `#d00000` (C\* 90), `#ffd400` (87), `#8ac926` (80), `#d62828` (79), `#3a86ff` (69), `#2a9d3c` (66). 18 of our 159 paper colours exceed the estimated limit.
2. **Yellow and orange are nearly right.** Real yellow card does reach C\* 70–84. Do not dull the yellows with everything else.
3. **Our blacks are too black.** `#111111`–`#1b1b1b` and `#141312` are L\* 5–10. Black paper measured next to white paper was L\* 11–16; a printer's black ink on uncoated paper is about L\* 31; the black patch of a standard matte colour chart is about L\* 22. Use L\* 17–20.
4. **Our whites are slightly too white, a small error.** Printing standards put real white paper near L\* 93.5–95. `#ffffff` (L\* 100) exists on no paper; our creams at L\* 96–98 should come down to about 94.
5. **Grain should depend on the colour, not only on the paper type.** In one photo of a stack of school paper, lightness noise was 1.8–2.6 (L\* standard deviation) on green, purple and navy and 1.1–1.4 on yellow, orange and red.
6. **No two sheets should be identical at low skill, and low-skill paper should be faded.** I found no per-sheet colour variation or colour fading in the paper model (I searched, not exhaustively); `evenness` changes thickness and formation.

## Note on the reds

The proposed reds keep their lightness and lose saturation, which turns them brownish. The reds measured in photos are darker (L\* 30-44) and nearer to h 21-35. Darken reds and turn them towards h 28-32 before dulling them.

## How sure

| Claim | Basis |
|---|---|
| Our colours and their L\*a\*b\* | Read from source code; exact |
| Photo values below | **Measured**, from a handful of real photos; camera processing usually raises saturation, so treat C\* as an upper bound |
| White, black ink, tolerances, office-paper colour | **Published** (links below) |
| Saturation limit, every proposed colour, fading rates, per-skill variation, two-sidedness | **Estimated** |

## Real colours, measured from photos

Each colour was divided by a white paper in the same picture, taken as L\* 92.5 and neutral. Samples marked * had no white and are as photographed.

| Family | L\* | C\* | h | Samples |
|---|---|---|---|---|
| Red (incl. rust) | 30–44 | 45–77 (mostly 45–65) | 21–35 | 7 |
| Orange | 68–75 | 55–80 | 41–79 | 3 |
| Yellow | 80–85 | 69–84 | 86–95 | 3 |
| Green, saturated | 43–64 | 39–47 | 139–165 | 4 |
| Green, dark card | 26–29 | 13–17 | 123–131 | 2 |
| Blue | 31–47 | 41–48 | 269–284 | 3* (one) |
| Navy | 17–26 | 27–39 | 291–301 | 3* (one) |
| Purple | 46 | 40 | 331 | 1 |
| Maroon* | 26 | 45 | 42 | 1 |
| Black paper | 11–16 | under 1 | – | 2 |
| Kraft* | 57–65 | 23–38 | 69–70 | 2 |

The greens are bluer (h 140–165) than a screen green (`#2a9d3c` is h 142, `#8ac926` h 122).

## Published reference points

- **Coloured office paper** (deinking study, untreated samples): yellow a\* −9.8, b\* 45.7; red a\* 42.5, b\* 18.4; green a\* −21.4, b\* 32.7, so C\* about 39–47. [BioResources](https://bioresources.cnr.ncsu.edu/resources/recycling-of-colored-office-paper-part-i-pre-bleaching-with-formamidine-sulfinic-acid-at-pulper/). The strongest evidence that dyed paper is far from screen primaries.
- **Matte painted chart**, a generous upper bound for matte material: red C\* 55, green 52, blue 56, yellow 78; white L\* 96, black L\* 22 (converted from the listed sRGB). [ColorChecker](https://en.wikipedia.org/wiki/ColorChecker)
- **White paper**: uncoated ISO 12647-2 paper L\* 95, a\* 1, b\* −4; FOGRA52 uncoated (brightened) L\* 93.5, a\* 2.5, b\* −10. [Fogra report](https://www.kalibracje.pl/pliki/standardiso.pdf) (search summary)
- **Black ink on uncoated paper**: L\* 31. [Acta Graphica](https://hrcak.srce.hr/file/243018) (search summary)
- **Brown kraft liner**, uncoated: L\* 61.9, b\* 10.6. [US8114486](https://patents.google.com/patent/US8114486B2/en) (search summary). Our photo kraft is much yellower (b\* 21–36), so brown papers differ widely.
- **Mill tolerance for coloured paper**: ΔL\* ±0.5, Δa\* ±0.8, Δb\* ±1.8 for saturated colours (±0.5/±0.5/±1.2 for pastels). [Industrial Physics](https://industrialphysics.com/knowledgebase/articles/lab-production-tolerances-for-colored-papers/)

## Fading

- **Measured, one sheet.** A scan of a sun-faded green school sheet: covered area (62.5, −15.1, 26.7), exposed area (66.3, −11.2, 33.9). That is lighter (+3.8), less green (+3.9) and yellower (+7.2), ΔE about 9. The covered area may itself have aged.
- **Lab test.** Dyed papers after 48 h of accelerated light became slightly lighter and lost colour; in the palest samples b\* moved 2–3 towards neutral. [Applied Sciences 15/13216](https://www.mdpi.com/2076-3417/15/24/13216)
- **Cheap wood-pulp paper also yellows**, quickly at first and then levelling off; mainly b\* rises and L\* falls. [ACS chapter](https://pubs.acs.org/doi/pdf/10.1021/bk-1992-0531.ch001), [Mid Sweden University](https://miun.diva-portal.org/smash/get/diva2:2057/FULLTEXT01.pdf) (search summaries)
- **Makers** of better school paper advertise fade resistance, without instrument figures. [Retailer summary](https://www.sprichards.com/office-supplies/how-to-create-construction-paper-projects-that-last/)

**Proposed rule** (estimated; `s` = how long it lay in the light, 0–1):
`faded = colour + s·k·(paper − colour) + (0, 0, s·yellow)`
`paper` = (82, 2, 22) for wood-pulp school paper, (92, 0, 8) for card. `k`: pink/purple 0.30, blue 0.25, red/orange/green 0.18, yellow/brown/black 0.10, white/kraft 0. `yellow`: school paper 6, printer/newsprint 8, card 1.5. The green sheet matches roughly at `s` = 1; the ordering between families is general dye knowledge, not measured here.

## Differences inside one sheet

L\* standard deviation in photos (includes camera noise). *Fine* is grain of a few pixels, *mid* is mottle.

| Paper | Fine | Mid |
|---|---|---|
| School (construction) paper | 1.0–2.6 | 0.25–0.8 |
| Smooth craft card | 0.9–1.1 | 0.1–0.2 |
| Textured (marbled) craft card | 1.0–4 | 0.6–3.5 |
| Ribbed kraft | 1.8 | 0.45 |

The high ends of textured card probably include edges and lighting.

- **By colour** (estimate from the stack photo): grain multiplier yellow, orange, red 1.0; green 1.6; blue, purple, navy 2.0.
- **Seen in the photos**: school paper has dark fibre flecks and felt-like mottling; kraft has dark shives 0.2–1 mm and lighter fibres; marbled card has cloudy mottle at 5–20 mm.
- **Fibres of other colours** (recycled sugar paper): I found no measurement. Estimate for Daycare school paper: about 0.5–2 short flecks per cm², 0.3–2 mm long, mostly dark, a few red or blue.
- **Two sides**: dyed paper often differs between felt and wire side, but sources disagree on which is darker ([dictionary](https://cool.culturalheritage.org/don/dt/dt3619.html), [Hahnemühle](https://www.hahnemuehle.com/en/artist-papers/paper-quality-parameters-traditional-fineart.html)). Estimate: ΔL\* 0.5–1.5, random sign per paper.

## What to change

**Colours** (all in the JSON): cap saturation by hue (red 65, orange 80, yellow 80, green 48, cyan 40, blue 46, purple 42), compressing softly so ordering and character stay; nudge pure screen greens up to 10° bluer; raise blacks to L\* 17–20; hold whites to about 94. 49 of 159 paper colours move by more than ΔE 3. For school paper multiply C\* by a further 0.9 and keep L\* within 25–86.

The largest changes:

| Ours | Proposed | Where |
|---|---|---|
| `#8ac926` | `#9ec360` | kindergarten pieces |
| `#d00000` | `#b73c24` | zine pieces |
| `#3a86ff` | `#6c87d3` | cartoon pieces |
| `#2a9d3c` | `#409a62` | cartoon pieces |
| `#ff4fa3` | `#e669a0` | zine pieces |
| `#d62828` | `#c44238` | cartoon pieces |
| `#c8102e` | `#b83339` | default style pieces |
| `#b31c1b` | `#a92e24` | occasion red |
| `#c8302c` | `#bd3e35` | construction paper base |
| `#111111` | `#2b2b2c` | black paper |

**By skill level** (estimated; sheet-to-sheet standard deviation of L\*, a\*, b\*, anchored on the mill tolerance for the better levels):

| Level | Paper | Sheet σ (L, a, b) | Fading `s` |
|---|---|---|---|
| Daycare | cheap school paper | 2.0, 1.5, 2.5 | 0–0.6 |
| Kindergarten | school paper | 1.5, 1.2, 2.0 | 0–0.35 |
| Weekend crafter | good paper and card | 0.8, 0.8, 1.5 | 0–0.15 |
| Master | art card | 0.4, 0.6, 1.2 | 0–0.05 |
| God-like | perfect | 0 | 0 |

Draw the offset once per *sheet*, so pieces cut from one sheet match and pieces from different sheets do not.

**Pens**: the same saturation cap; black ink L\* 24–30, not 5–15. **Tape, foil, glitter, buttons, yarn**: left unchanged; they are not paper and I have no real data for them.

**Check after changing**: these are surface colours. Lighting and tone mapping in the final render can push saturation and black level again, so compare the *rendered* picture against a photo.

## Not found

No open measured data set for construction or sugar paper, coloured card, tissue, crayons, felt pens or tempera. No maker's L\*a\*b\* values for coloured card. No measured fading series for school or tissue paper, no batch-to-batch figures for craft paper, no quantitative comparison of dyed against printed colour. Tissue, crayon, felt-pen and watercolour proposals therefore rest on the paper limit alone. A colour chart and a few real sheets photographed together would replace most estimates here.

Related artist-paint data, not used: [RIT artist paint spectra](https://www.rit.edu/science/sites/rit.edu.science/files/2019-03/ArtistSpectralDatabase.pdf), [artistpigments.org](https://artistpigments.org/our_database).

## Photos measured

Openly licensed photographs and scans; only numbers are reported.
[craft card close-up](https://www.flickr.com/photos/98846724@N04/35104772492/) ·
[textured craft card](https://commons.wikimedia.org/wiki/File:Coloured,_textured_craft_card.jpg) ·
[child's collage](https://www.flickr.com/photos/editor/6066646400/) ·
[school paper stack](https://www.flickr.com/photos/vanhoosear/8716718762/) ·
[faded sheet scan](https://www.flickr.com/photos/34881492@N00/6343539894/) ·
[brown bag scan](https://commons.wikimedia.org/wiki/File:Brown_paper_bag_texture.jpg) ·
[ribbed kraft](https://commons.wikimedia.org/wiki/File:Kraft.jpg) ·
[homemade cards](https://commons.wikimedia.org/wiki/File:Homemade_christmas_cards.jpg) ·
[snowman card](https://www.flickr.com/photos/diskant/31681400350/) ·
[snowflakes on black](https://commons.wikimedia.org/wiki/File:Paper_snowflakes.jpg)
