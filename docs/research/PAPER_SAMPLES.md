# Bare paper: real samples and what makes each type look like itself

RND-179, job 1. 22 December 2026. No app code was changed.

Only real photos and scans from `references/` are used. No renders.

## How far to trust the numbers

- **mm per pixel is estimated** for every photo and most scans. Confidence is given per sample. "Low" can mean a factor of 2.
- Variation is the standard deviation of linear luminance as a percentage of the mean, after one straight slope is taken away. It includes camera noise, JPEG, vignette and bowing. Use it as a direction, not a target.
- Colours are what that photo shows, with its own white balance and exposure. They are **not** paper albedo. Do not copy the hex values into `papers.ts`.
- Speck counts come from a threshold on local contrast (3.5 robust sigma, at least 4 %). Noise and tooth shading add false ones, especially on raked surfaces.
- Direction is the coherence of a structure tensor, 0 to 1. On a raked photo it can be the light and not the grain.
- The three distances: **card** (whole card on a table, 0.2 mm/px), **hand** (0.05 mm/px), **close** (0.01 mm/px).

## What holds for all types

1. At card distance most bare paper is a flat colour. What reads as paper is slow shading (a few percent to about 15 % across the sheet), the edge and its shadow, and for some types flecks, fibres or creases.
2. Side light matters more than type. On white papers the fine detail is about 3 times stronger under raking light than under soft light or in a scan (folder 14 notes, measured on different papers, so approximate).
3. Backlight shows formation (cloudy density, 2 to 10 mm) that front light barely shows. A4 bond on a light box: 4 to 5 % in the 1 to 20 mm bands, against about 1 % front lit.
4. Grain direction is weak or invisible on office paper, card and construction paper (coherence 0.0 to 0.35). It is clear in crepe (0.71), one machine-made cold press scan (0.74) and a creased kraft bag (0.52).
5. For comparison, our Standard bare card (measured by the sheet job): slow variation 0.3 to 0.6 %, 1 to 4 mm 0.4 to 0.5 %, under 1 mm 1.0 to 1.2 %. The fine noise is already about enough. The slow part is missing.

## Summary table

Sample files are in `references/`. Folder numbers are given as `08/`, `14/` and so on.

| Type | Card (0.2) | Hand (0.05) | Close (0.01) | Numbers (estimates) | Best samples (capture, scale confidence) |
|---|---|---|---|---|---|
| Copy paper | Flat; soft slope 5 to 9 %; thin edge, almost no shadow | Still nearly flat | Felt of flat fibres 20 to 40 µm wide, a few dark specks, filler clouds | 1 to 4 mm 0.7 to 0.9 %; floc not visible from the front | `16/single-sheet__blank-sheet-on-wood-laminate` (photo, medium); `16/single-sheet__marker-sheet-oblique` (photo, medium); `08/printer-paper__plain-paper-fibers-microscope` (photo, low) |
| White cardstock | Flat, faint even grain; 1 to 3 mm shadow on the side away from the window | Fine pebble, very low contrast | No good sample | 1 to 4 mm about 1 %; finer about 3 % (mostly noise); grain about 0.5 mm; about 1 dark and 1 light speck per cm2, 0.5 mm | `16/stack__scattered-white-cards-top-down` (photo, medium); `16/greeting-card__letterpress-tent-card` (photo, medium) |
| Linen embossed | Weave just visible; reads as a very fine grid | Crossed threads, 0.7 mm pitch; stronger one way | No sample | 0.2 to 1 mm 3 %; pitch about 0.7 mm; coherence 0.3 | `14/cardstock__white-linen-emboss` (photo, low) |
| Coloured cardstock | Dyed-through colour with soft mottle 5 to 20 mm; some light flecks | Fibre bundles show more than on white | No sample | 1 to 4 mm 1.3 to 1.7 %; light specks about 3 to 15 per cm2, 0.3 mm | `08/cardstock__textured-coloured-craft-card` (photo, medium); `14/cardstock__green-card-on-white-board-edge` (photo, low) |
| Construction / sugar | Matte, faint mottle; flecks only just visible | Short fibres, many light ones; velvety | Criss-crossing dyed and pale fibres | Card: 1 to 4 mm 1.3 %. Raked close: 0.2 to 1 mm 8 %, finer 11 %; tooth 0.2 to 0.3 mm; light fibres about 85 per cm2, dark 26, 0.1 to 0.25 mm long | `14/construction-paper__magenta-surface-raking-dof` (photo, low); `18/coloured-paper__construction-sheets-on-carpet` (photo, medium) |
| Watercolour, cold press | Flat in soft light; a fine pebble under side light | Rounded cells and valleys | No sample | Cells 0.3 to 0.7 mm wide, repeat about 0.7 to 1.8 mm. Soft: 0.2 to 1 mm 4 to 5 %. Raked: 15 %. Machine-made scan: streaks about 0.7 x 0.2 mm | `08/watercolor-paper__cotton-fine-grain-scan` (scan, low); `14/watercolour-paper__white-recycled-cold-press-like-tooth` (photo, low); `14/watercolour-paper__directional-tooth-scan` (scan, low) |
| Watercolour, hot press | **No sample** | | | Trade description only: nearly smooth | none |
| Watercolour, rough | **No sample** | | | Trade description only: deeper, larger tooth than cold press | none |
| Kraft | Warm brown, soft blotches, sparse dark shives; creases where handled | Orange-peel tooth, pale and dark fibres | No sample | Flat strip: 1 to 4 mm 2.5 %, finer 7 %. Creased: 4 to 20 mm 7 %, 1 to 4 mm 7 to 11 %. Shives about 1 to 3 per cm2, 0.4 to 0.7 mm | `14/kraft__kraft-strip-flat` (photo, low); `08/kraft__brown-bag-crumpled-scan` (scan, low); `14/kraft__creased-brown-paper-shives` (photo, low) |
| Newsprint | Grey, a little uneven, show-through | Grey felt | Coarse short fibres, long brown ones, dark specks | Macro: finer 25 %; structure about 0.16 mm; printed stock with even light reads far flatter (4 %) | `14/newsprint__grey-newsprint-fibre-macro` (photo, very low); `08/newsprint__macro-halftone-red-ink-fibers` (photo, medium) |
| Glossy photo | A mirror: what shows is the room and the bend, not texture | Featureless; dust | No sample | White border scan: 1 to 4 mm 0.5 %, finer about 1 % | `08/photo-paper__instant-print-polaroid` (scan, high); `16/postcard-photo-print__glossy-postcard-specular-pen` (photo, specular only) |
| Matte photo / cotton inkjet | Smooth, soft sheen, cards bow gently | No sample | No sample | No usable bare patch | `16/greeting-card__matte-cotton-inkjet-cards-on-wood` (photo, low) |
| Handmade / cotton | Lumps, inclusions and soft cockle show even at card distance | Lumpy relief with fibres and bits | No sample | Plain hemp: 1 to 4 mm 2 %, finer 6 %. With long fibres: 1 to 4 mm 20 %; dark fibres 0.4 to 2 mm and longer | `14/handmade__hemp-paper-surface`; `14/handmade__long-dark-fibres`; `14/raking-light__antique-rag-paper-sunlit` (photos, low to medium) |
| Washi / unryu | Long curved strands, pale or dark, 1 to 4 cm | Strands over a thin crinkled ground | No sample | Plain cream: 1 to 4 mm 2 %; dark unryu 30 %; strands 0.1 to 0.3 mm wide | `14/washi__unryu-heavy-scan` (colour-managed scan); `14/washi__white-green-fibres-crinkle-scan`; `14/washi__white-unryu-dark-fibres-scan` (scans, low) |
| Tissue | Milky veil, soft wrinkles, wavy edges; layers get whiter | No sample | Open network with about half open area (micrograph) | 1 to 20 mm about 3 %; passes about 10 to 15 % of the colour below | `08/tissue-paper__translucent-sheets-overlap` (photo, low); `14/microscope__lens-tissue-brightfield-10x` |
| Crepe | Strong wavy ridges in one direction; soft folds | Branching ridges and dark troughs | No sample | Ridge pitch about 1.3 mm in this sample (folder 14 guessed 0.3 to 0.6); 0.2 to 1 mm 21 %; coherence 0.71 | `14/crepe__orange-crepe-flat` (photo, low); `14/crepe__yellow-blue-crepe-sheets` |
| Vellum / tracing | Milky grey, very smooth, cloudy 5 to 20 mm; lifted edge | No sample | No sample | Front lit: 1 to 4 mm 1.4 % | `08/vellum-tracing__tracing-sheet-mottle-ink-on-top` (photo, medium) |
| Parchment (real skin, old) | Blotchy, darker where handled, cockled, irregular edge | No sample | No sample | 1 to 20 mm 7 % | `08/parchment__medieval-leaf-cockled-blotchy` (photo, low) |
| Wrapping | Gloss and creases carry it; print hides texture | No sample | No sample | Only an embossed gift wrap could be patched; numbers are dominated by the highlight | `18/christmas-wrap__blue-embossed-gift-gold-foil-box` (photo, low) |
| Laid | Lines only clear against light | | | Laid lines about 0.9 mm apart, chain lines about 22 mm | `14/transmitted-light__laid-chain-lines-pale-watermark` (photo, low) |
| Recycled with flecks | Even ground with dark and light flecks | No sample | No sample | About 4 dark and 3 light per cm2, 0.3 to 0.6 mm; 1 to 20 mm 4 to 5 % | `14/cardboard__chipboard-flecks` (photo, low) |
| Grey board | Neutral grey, fine light flecks | No sample | No sample | 1 to 4 mm 6 % (includes a gradient); light flecks about 4 per cm2, 0.3 mm | `14/cardboard__grey-board-recycled` (photo, low) |

## Shape: how a sheet lies

Read by eye from photos on tables. Heights are guesses from shadow width, not measurements.

| Sheet | What it does | Size (guess) |
|---|---|---|
| Blank A4 on wood laminate | Flat; one corner rounds up a little; no real contact shadow | corner 1 to 4 mm |
| A4 with marker writing | Flat; a near corner curls up; thin dark line under the near edge | 1 to 3 mm |
| Loose white cards | Rigid and flat; a thin contact shadow only on the sides away from the light | shadow 1 to 3 mm, card 0.3 mm thick |
| Sugar paper sheets on carpet | Flat; edges very slightly bowed | under 2 mm |
| Stack of packing kraft | Broad soft undulation seen as patches of sheen; fold ridges; edges not aligned | waves 50 to 150 mm long, a few mm high |
| Old thin sheets in a sunbeam | Fold grid; shallow panels between creases tilt differently | 1 to 3 mm |
| Tissue sheets | Soft wrinkles and wavy edges | 1 to 3 mm |
| Magazine spread | Page arches up from the gutter; a broad highlight follows the arch | 10 to 20 mm |
| Greaseproof off a roll | Keeps the roll curl at both ends | radius a few cm |
| Cockled book pages | Regular waves | wavelength about 15 to 25 mm |

Published figures (read from search summaries, not from the full papers):

- Cockles are randomly spaced bulges roughly 5 to 50 mm across. One finite-element study uses about 0.06 mm amplitude at 10 to 20 mm wavelength ([BioResources, Kajanto](https://bioresources.cnr.ncsu.edu/wp-content/uploads/2020/02/1993.1.237.pdf)). That is far smaller than corner lift or bow, and shows only in a highlight or raking light.
- Office paper curl is reported as inverse radius (1/m) in [ISO 14968](https://cdn.standards.iteh.ai/samples/83283/6963bcf4047f43bb836d48ab9bb92e97/ISO-14968-2022.pdf). No typical value was found.
- Surface roughness (PPS) runs from about 0.7 µm (coated) to 7.7 µm (uncoated) in one set of samples ([Mettänen and Hirn preprint](https://trepo.tuni.fi/bitstream/10024/125646/1/Mettanen_Hirn_TAPPI_2015_preprint.pdf)). This is below every pixel size here: it matters for gloss, not for drawn texture.
- Floc direction follows fibre direction with a correlation of about 0.7 across a paper web ([BioResources](https://bioresources.cnr.ncsu.edu/resources/local-orientation-of-flocs-in-paper/), page read).

## What our sheet does wrong, by type

Compared with `app/src/model/papers.ts` as it stands on `team/integrate`. These are readings of the data against the photos, not tests of the app.

| Type in `papers.ts` | Gap |
|---|---|
| All | `bow` and `cockle` exist, but the measured bare card barely varies. The sheet needs slow shading from shape, one lifted corner and an edge shadow that differs by side. More fine noise is not the answer. |
| `cardstock` | Close to right at the fine end. Real card has about 1 % at 1 to 4 mm (ours 0.4 to 0.5 %) and about one speck per cm2. One entry covers white and coloured: coloured craft card has a 5 to 20 mm mottle. |
| `printer` | `cockle` 0.85 is high for a dry A4 sheet, which lies nearly flat in the photos. Its character is evenness and a thin edge. Formation should show mainly when backlit. |
| `construction` | Real: many short pale fibres, more light than dark. `albedo` has 0.03 light against 0.35 dark inclusions, the other way round. Check by eye before changing. |
| `watercolor` | One entry only; no hot press or rough. `fiberScaleMm` 1.2 is about right for the cell repeat, though cells are only 0.3 to 0.7 mm wide. Tooth should grow strongly as the light drops. |
| `kraft` | Has fibres and flecks. Real handled kraft also has soft 4 to 20 mm blotches (7 %) and creases; `albedo` large mottle is only 0.02. |
| `newspaper` | `cockle` 1 and show-through are reasonable. The long brown fibres are a close-up feature; check `fibreTint`. |
| `glossy-photo` | Correct to have no texture. Realism comes from the reflection and the curl. |
| `matte-photo`, `magazine`, `wrapping` | No bare close sample, so not judged. |
| `tissue`, `vellum` | Need wavy edges and soft wrinkles more than surface noise. |
| `parchment` | Real old skin is blotchy, darker at handled edges and has an irregular outline. Laid lines belong to laid paper, not to skin parchment (the app's entry says parchment-style paper, so this may be intended). |
| `handmade` | Real handmade shows its lumps at card distance. `cockle` 0.35 and tooth should read in flat light too. |
| `cardboard` | Grey board and flecked chipboard are greyer and more speckled than the brown default. |
| Missing | Washi/unryu, crepe, laid, linen card, grey board, recycled with flecks, hot press, rough. |

## Gaps

- No photo of clean hot press or rough watercolour paper under a free licence was found.
- No photo found of one blank A4/A5 sheet or one blank card by a window with visible soft shading that could be confirmed from its page.
- No close-up (0.01 mm/px) sample for card, coloured card, watercolour, kraft or photo paper. The close contact sheet has only office paper, construction paper and newsprint.
- The best single fix would be the owner's own photos: a sheet of each paper on a table by a window, with a ruler in frame, once in soft light and once with a low lamp from one side.

## Candidates to fetch (owner says yes or no to each)

Nothing below has been downloaded or looked at. Sizes and licences are as the page or catalogue states them. "?" means not shown. Openverse is a catalogue: confirm the licence on the source page before fetching.

| # | Title, author | Licence, pixels, bytes | Page and file | Why |
|---|---|---|---|---|
| 1 | "White printer paper on white table", sq lim | Unsplash License; size ? | [page](https://unsplash.com/photos/white-printer-paper-on-white-table-xWkTsxTMdbo) | Blank sheet on a table |
| 2 | "White printer paper on black wooden table", Kelly Sikkema | Unsplash License; size ? | [page](https://unsplash.com/photos/white-printer-paper-on-black-wooden-table-LzfP2KtuvVQ) | Edge and shadow on dark. The page also calls it a blank book cover |
| 3 | "White papers on table", Lukas Blazek | Unsplash License; size ? | [page](https://unsplash.com/photos/white-papers-on-table-_eoobUKLFAI) | Loose sheets on a white table |
| 4 | "Papier aquarelle en cellulose", Les.aqua | CC0; 1781 x 2048; 4.3 MB | [page](https://commons.wikimedia.org/wiki/File:Papier_aquarelle_en_cellulose.png), [file](https://upload.wikimedia.org/wikipedia/commons/6/66/Papier_aquarelle_en_cellulose.png) | Second watercolour grain (300 g cellulose) to set against the cotton one we have |
| 5 | "Brown paper bag texture", Matt Edward | CC BY 2.0; 4861 x 5652; 18.7 MB | [page](https://commons.wikimedia.org/wiki/File:Brown_paper_bag_texture.jpg), [file](https://upload.wikimedia.org/wikipedia/commons/6/6e/Brown_paper_bag_texture.jpg) | Kraft at high resolution |
| 6 | "Coloured Paper 1 (3859559393)", Tony Hisgett | CC BY 2.0; 2040 x 2946; 3.4 MB | [page](https://commons.wikimedia.org/wiki/File:Coloured_Paper_1_(3859559393).jpg), [file](https://upload.wikimedia.org/wikipedia/commons/d/da/Coloured_Paper_1_%283859559393%29.jpg) | Coloured paper close |
| 7 | "Crumpled olive green paper", Photos Public Domain | Public domain; 3888 x 2592; 1.5 MB | [page](https://commons.wikimedia.org/wiki/File:Crumpled_olive_green_paper.jpg), [file](https://upload.wikimedia.org/wikipedia/commons/7/74/Crumpled_olive_green_paper.jpg) | Dyed sheet with relief |
| 8 | "Laid watermark, Robert C. Williams Paper Museum, DSC00498", Daderot | Public domain; 4422 x 2851; 2.5 MB | [page](https://commons.wikimedia.org/wiki/File:Laid_watermark_-_Robert_C._Williams_Paper_Museum_-_DSC00498.JPG), [file](https://upload.wikimedia.org/wikipedia/commons/5/52/Laid_watermark_-_Robert_C._Williams_Paper_Museum_-_DSC00498.JPG) | Another laid sheet, backlit |
| 9 | "Antique Laid Paper, Paris 1746", MeeshKapiche | **CC BY-SA 4.0**; 3455 x 2255; 2.4 MB | [page](https://commons.wikimedia.org/wiki/File:Antique_Laid_Paper,_Paris_1746.jpg), [file](https://upload.wikimedia.org/wikipedia/commons/5/52/Antique_Laid_Paper%2C_Paris_1746.jpg) | Laid lines; share-alike, reference only |
| 10 | "Bütten Briefpapier aus Königstein ... Bild 001", Lupus in Saxonia | **CC BY-SA 4.0**; 2322 x 3780; 2.5 MB | [page](https://commons.wikimedia.org/wiki/File:B%C3%BCtten_Briefpapier_aus_K%C3%B6nigstein_in_Sachsen_-_DDR_Produktion_um_1970_-_Bild_001.jpg), [file](https://upload.wikimedia.org/wikipedia/commons/4/44/B%C3%BCtten_Briefpapier_aus_K%C3%B6nigstein_in_Sachsen_-_DDR_Produktion_um_1970_-_Bild_001.jpg) | Handmade letter paper with deckle; share-alike |
| 11 | "Blank white note paper", rawpixel (no author given) | CC0 per Openverse; 3120 x 4811; ? | [page](https://www.rawpixel.com/image/6041039/photo-image-paper-template-public-domain) | Blank sheet. Page refused our reader; may be an edited mock-up |
| 12 | "Natural beige paper background", rawpixel (no author given) | CC0 per Openverse; 2550 x 3509; ? | [page](https://www.rawpixel.com/image/5906314/photo-image-background-paper-texture) | Plain surface. May be a processed texture; check before using |
| 13 | "White Shapes", The World is a Stage | CC0 per Openverse; 4319 x 3239; ? | [page](https://stocksnap.io/photo/white-shapes-VUXSNMRVSW) | Possibly white card shapes with soft shadow. Content unconfirmed |
| 14 | "Letterpress Paper", Birch Landing Home | CC0 per Openverse; 5472 x 3648; ? | [page](https://stocksnap.io/photo/letterpress-paper-KM7BX1QANF) | Possibly thick cotton card. Content unconfirmed |
| 15 | "(365 challenge) Week 10, fingerprint on white paper", ambabheg | CC BY 2.0 per Openverse; 1024 x 683; ? | [page](https://www.flickr.com/photos/31518985@N04/51932294486) | White paper macro; the one close-up candidate |

Commons search was refusing requests ("too busy"), so Commons was searched by category only. A later pass may find more.

## Fetched on 22 December

The owner said yes to the pictures needed. In `references/14-paper-macro-textures` (pictures stay out of git): 6 and 15 from their Flickr pages at 1024 px, and a CC0 watercolour paper photo from itch.io. Number 15 fills the close-up gap for white paper: the fingerprint gives a scale of about 0.04 mm/px. Number 6 turned out to be stacks on a shelf, useful for colour only.

Not fetched: Wikimedia Commons answered "too many requests" (4, 5, 7 to 10; try again later, slowly). Unsplash and StockSnap refuse automated visits (1 to 3, 13, 14).
