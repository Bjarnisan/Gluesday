# 26 / stickers: construction, application, conformity, lift, dust and ageing

16 images: **11 ground-truth, 5 mood-only**. **All 16 are real captures: 15 photos and 1 flatbed scan.** None is a render, illustration, AI image or composite. (Verified 2026-12-18: 3 images removed, 2 renamed, several descriptions corrected; see "Verification" below.)

Purpose: reference for the sticker option. The player peels a sticker off its backing, places it and presses it down. Skill shows as how neatly it is stuck: bubbles, wrinkles, straightness and edge lift. A removed sticker leaves marks. The physics, derived numbers and design hooks are in the research notes `glitterstickers/sticker-research/notes.md` (kept outside the repository, in the research session's scratch folder). Glitter on glue is in the sibling folder `../glitter/`.

- **Ground-truth (GT):** a real capture in which the sticker material itself (face, border, liner, cut edge, foil, glitter) is sharp and lit well enough to calibrate. Where the base is not paper, calibrate the sticker only and not the base.
- **Mood-only (MO):** a real capture of the right mechanism in conditions that make it unsafe for numbers. Reasons include weathered outdoor ageing, non-paper bases, dim or colour-cast light, and process shots. Use these for shape and pattern only.

| Licence | n |
|---|---|
| CC BY 2.0 | 7 |
| CC BY-SA 2.0 | 6 |
| CC BY-SA 4.0 | 2 |
| CC0 1.0 | 1 |

| Subtopic (file prefix) | n | What it covers |
|---|---|---|
| construction | 4 | kiss-cut sheets on liner; overlapping sheets on a translucent liner; a part-used sheet (scan) |
| foil | 2 | embossed gold foil seals on liner strips; silver foil snowflake on an envelope |
| glitter | 1 | glitter flower and butterfly stickers on a clear liner |
| puffy | 1 | glossy raised (gel- or resin-like) letter stickers on a handmade card, with a puffy sticker sheet beneath |
| on-card | 3 | sentiment strip and gem stars on a card; dog sticker sealing an envelope flap; dot stickers on flip-chart paper |
| conform | 2 | large white-border vinyl on mosaic tile; weeded thin vinyl on metal |
| dust | 1 | clear film edge with dust and fibres collected along it |
| aging | 2 | wrinkled, torn postal labels (graffiti tags) on a door; crazed old printed face |

## Verification (2026-12-18)
Every file was re-downloaded from its `image_url` and matched its SHA-256. Every licence and author was re-read on the Flickr page or the Commons API. Changes:
- **Removed** (files moved out of this folder; entries kept in the verifier's `removed/removed_entries.json`):
  - `application__clear-label-peeled-from-liner-over-paper-form__flickr.jpg`: it shows vehicle registration stickers in a sealed clear pouch over a motor-vehicle form with a state seal. It is not a clear label being peeled from its liner.
  - `application__hand-at-paper-label-on-pumpkin-curve__commons.jpg`: the Commons description says it is a temporary tattoo, not a sticker, and an agency logo is the focal subject.
  - `conform__paper-fruit-label-on-apple-curve__flickr.jpg`: a produce brand label is the focal subject, which this folder's own rule rejects.
- **Renamed** (the old name is kept in `capture_note`):
  - `construction__dot-sticker-sheets-partly-used-gaps-in-matrix__commons.jpg` → `construction__dot-sticker-sheets-overlapping-translucent-liner__commons.jpg`. Nothing is missing: the "bare liner circles" are white dot stickers, and the liner is translucent.
  - `puffy__glitter-foam-letter-stickers-on-birthday-card__flickr.jpg` → `puffy__purple-raised-letter-stickers-on-birthday-card__flickr.jpg`. The letters show no glitter and read as glossy gel or resin rather than foam.
- **Corrected descriptions or notes:**
  - weathered labels: these are postal parcel labels painted with graffiti-style tags (third-party artwork), not hand-lettered sticker labels;
  - dog envelope: the embossed maker's mark is clearly legible and the dog is commercial artwork; use only for the fringe, placement and flat lie;
  - snowflake: a third-party ornament design; use for foil behaviour only.
- **Consequences:** clear-sticker cues now rest on the dust-film photo only, and "a small label on a curved surface" is now a gap.

13 images come from Flickr and 3 from Wikimedia Commons. Flickr files are the 1024 px ("_b") size, except two smaller originals (499x640 and 600x800). Commons files are 1280 px standard thumbnails of larger originals. Each manifest entry gives the exact image URL, author, source page, licence, `capture`, `realism_use`, and a `capture_note` with the file's SHA-256. Images are gitignored (`references/**/*.jpg`); this file and `manifest.json` are tracked.

**Scale convention** (same as folders 17 and 23): an A6 card, 148x105 mm, rendered at 1500 px is about 0.1 mm/px. Few stickers here have a known size, so sizes are given as ratios or marked "(estimate)". "Probe" marks a value I measured on the file. Every description ends with the folder-17 measurement block: light-tone mean, dark-tone mean, luma mean and SD at 400 px, and native fine-grain SD.

## Audit log

- **Searched:**
  - **Flickr,** with a licence filter for CC BY, CC BY-SA, CC0, PDM and "no known restrictions". With the Commons categories, there were 83 distinct queries. They covered:
    - sticker sheet, kiss cut, die cut, white border, label roll;
    - puffy, foam, glitter, holographic, foil, gold seal and clear stickers;
    - sticker bubbles, air bubble decal, screen protector bubble, window film bubbles;
    - sticker wrinkle and crease, peeling sticker or label, sticker coming off, lifted sticker, bumper sticker peeling, old cracked sticker;
    - decal installation, squeegee, wall decal, envelope seal sticker, sticker chart, scrapbook stickers and card-making;
    - tag searches such as `sticker,bubbles` and `puffystickers`.
  - **Wikimedia Commons:** category browsing of *Stickers*, *Peeling stickers*, *Damaged stickers* (and *in Japan*), *Decals* and *Wall decals*. *Screen protectors* and *Window films* are empty.
  - **Totals:** 1,195 candidates were logged (1,039 Flickr, 156 Commons). The plausible ones were viewed on contact sheets (10 sheets), and about 90 were opened at preview size.
- **Dedupe:** checked against all 2,559 image URLs in the other reference manifests (folders 01-26 as of 2026-12-18 afternoon). Three picks turned out to be already in `24-paper-motion-and-ui` and were removed from here (see Rejected). Folder 27 had no manifest yet, so its one sticker image was checked by eye; it is not a duplicate.
- **Blocked:**
  - Commons full-text search returned `cirrussearch-too-busy-error` for most queries.
  - Commons image hosts returned 429 (retry-after 600 s) for part of the session; standard 960/1280 px widths on `thumb.wikimedia.org` worked with 8-10 s spacing.
  - Openverse returned 429 throughout.
  - 3M technical PDFs returned 403, so their figures are cited only from search-result text, in the research notes.
- **Checks:**
  - each file starts with FF D8 FF, is 15 KB-8 MB, and decodes in System.Drawing;
  - each Flickr licence and author was read from the photo page (licence id), and each Commons licence and author from the API's extmetadata;
  - every file was viewed whole, and the key ones as native crops.
  - **Corrections after the native view:**
    - The dot "stickers on dark paper" scan is really a part-used sheet on a regular grid, so it was renamed into `construction`.
    - On the mosaic-tile vinyl, the tile grid does *not* show through the print; the description says so.
    - On the envelope, the dog sticker is two die-cuts (dog and bone). The uploader's caption confirms it was used as the seal.
- **Rejected:**
  - **Privacy:**
    - `fl_4933110287`, a paper address label on a kraft envelope: a private person's full name and address are readable.
    - `fl_526469368`, crumpled peeled mailing labels: an excellent "removed paper label comes back creased" reference, but a partial ZIP+4 and route text are readable.
  - **Third-party artwork is the dominant subject** (folder-23 verification rule: the photo licence cannot cover it):
    - `fl_50137967471`, an archive sheet of puffy airline-mascot stickers. It was the best puffy dome and edge-roll reference, and it was downloaded, described and then removed.
    - `fl_54721771400`, stickers on notebook covers with one curled edge: several intact third-party designs dominate.
    - Puffy character stickers (`fl_2302232387`, `fl_2302202487`), holographic street stickers (`fl_51322603051`, `fl_54957003647`), an illustrated cow sticker (`fl_5477479285`), a 1970s Christmas sticker sheet (`fl_11250336254`), and Christmas seal sheets.
  - **Trade marks dominate:**
    - `fl_6994317657`, a foil label folded over a box edge, whose design parodies a payment card;
    - `fl_5571838049`, a laptop sticker-skin being peeled;
    - a branded label roll (`fl_2185006417`) and a logo sticker sheet (`fl_3920537138`).
  - **Duplicates of folder 24** (dropped here; use them there):
    - `wc_185285567`, peeling a back-slit liner;
    - `wc_113588243`, an eggshell label breaking into fragments;
    - `fl_14063904305`, a sticker curling off a pole.
  - **Other:**
    - screen-protector product shots, which have no visible defect;
    - transit decal installation photos, which show staff faces and logos;
    - scrapbook layouts with family faces;
    - a stone-paper sticker sheet with a brand name.
- **Not found** (gaps; no openly licensed real photo turned up):
  1. **Air bubbles under a sticker**, the core skill defect: none on any substrate, under any query.
  2. A wrinkle or crease formed when a sticker is pressed over a raised layer or across a fold on a card.
  3. A lifted corner of a sticker on paper or card (the one candidate was rejected for artwork).
  4. Fingerprints on a gloss sticker face, or a fingerprint in the adhesive seen through a clear sticker.
  5. Dust or a fibre trapped under a sticker on paper. The only stand-in is the clear film on a device.
  6. A clear sticker on a card.
  7. Vinyl stretching while being peeled off paper.
  8. Tacky residue that has collected fluff (also a gap in folder 23).
  9. Glitter caught at a sticker edge (also a gap in `../glitter/`).
  10. A clear label being peeled from its liner, and a small label lying on a curved surface. The earlier candidates for both were removed in verification.

## 1. Related images in other folders (not duplicated here)

| Folder / file | Use |
|---|---|
| 24 `peel__backing-folded-off-slit-sticker-hands` | peel-the-backing gesture, liner versus face stiffness |
| 24 `peel__fingernail-lifting-small-sticker-corner` | starting a peel at a corner |
| 24 `peel__sticker-curling-back-from-corner-macro` | curl of a lifting face, dirt on exposed adhesive |
| 24 `peel__vinyl-film-rolled-back-with-tweezers` | vinyl peeling as one continuous film |
| 24 `peel__printed-decal-delaminating-mid-peel-hand` | print layer splitting from its carrier during removal |
| 24 `tear__eggshell-label-breaking-into-fragments` | destructible face: fragments, not one piece |
| 23 `sticker-tear__white-face-layer-remnants-over-kraft` | paper sticker removed: white face-paper layer left behind |
| 23 `sticker-tear__print-layer-skinned-off-peeled-sticker` | print skin separating from the paper face |
| 23 `sticker-tear__price-sticker-torn-on-coated-book-cover` | paper label torn on a coated base |
| 23 `sticker-tear__paper-sticker-remnant-on-blue-metal` | remnant islands |
| 23 `adhesive-ghost__removed-sticker-grey-adhesive-pattern` | adhesive left after removal (on a non-paper base) |
| 23 `adhesive-ghost__sticker-residue-islands-on-railing`, `adhesive-ghost__sticker-paper-scraps-on-glass` | residue islands and paper scraps |
| 23 `label-tear__delaminated-torn-label-layers-macro`, `label-tear__paper-label-torn-off-wood-white-islands` | layer structure of a torn label |
| 22 `label-over__fruit-stickers-stacked-layers` | stickers stacked on stickers: ridges show through |
| 22 `label-over__stickers-over-sticker-remains-on-pipe` | new stickers over old remains |
| 22 `foam-raised__foam-letters-and-acrylic-trees-on-card` | raised foam letters on a card |
| 17 `tape-residue__sticker-remains-torn-fibres` | fibre tear left by a sticker |
| 11 `die-cut__patterned-sticker-letters-per-letter-color` | die-cut letter stickers |
| 07 `foam-tape__black-foam-and-double-sided-liner-peeled`, `clear-tape__glossy-roll-trapped-hairs-dust` | foam with liner; hairs trapped in clear adhesive |
| 13 `label__hole-reinforcement-rings` | ring labels on a sheet |
| 27 `stickers__card-making-sticker-sheets-picked-over` | card with stickers, picked-over sticker sheet, sticker as envelope seal (folder still in progress) |

## 2. What the images say

- **Kiss-cut regularity is the "factory-neat" baseline.** In the part-used dot sheet (probe), the dots are about 58 px across. Across 82 single dots, the scatter perpendicular to each fitted row line is 2.5 px SD, which is 0.044 of a dot diameter, and row tilt stays within about 1°. The one dot that sits off the grid is clearly a re-stuck one. Hand placement on a card should be judged against this: a sticker set by hand is never this regular.
- ~~**Missing stickers leave clean liner holes.** On used sheets the bare liner is whiter and glossier than the paper faces.~~ Withdrawn in verification: that claim came from a misread photo, where the white circles are white dot stickers. The only part-used sheet here is the scan: its gaps show the dark ground, and the uploader does not say whether that is a coloured liner. What a bare liner hole looks like is therefore not shown by these references.
- **Liners can be translucent.** In the overlapping-sheets photo, the dots of a lower sheet show through the liner of the sheet above as faint coloured circles.
- **White border proportion:** on the large vinyl figure (probe), the border is about 10 px against a 56 px leg and an 870 px figure. That is roughly 18% of a limb width and 1.2% of the sticker's height, with even width and rounded inner corners.
- **Paper stickers show a white cut-edge fringe.** On the paper dog sticker the die-cut edge shows a thin white line where the paper core is exposed. The glitter and vinyl stickers show no such line. This matches the app's white cut-core edge, which an edge critique in `contactdesign` flagged as making every piece read like a sticker: for real stickers that look is correct.
- **A clear film edge is a 1-2 px bright line** under specular light, and dust and fibres collect along it more densely than in the middle.
- **Foil faces go from near-black to near-white on one flat sticker.** The snowflake's light-tone mean is 210,196,187 and its dark-tone mean 33,23,25. Embossed gold seals break into curved highlight arcs. Foil stickers should be rendered as mirrors of the environment (render-environment tab), not as a grey "silver" colour.
- **Glitter stickers** are a dense, raised layer of individual sparkle points on a die-cut shape with no border. They read differently from loose glitter on glue: the coverage is complete, the edge is crisp, and there are no strays.
- **Raised letter stickers (glossy gel or resin) and gem stickers** stand proud of the card (a millimetre or two, estimate), with rounded edges, and cast short shadows. A flat paper sticker casts none. No foam sticker is shown in this folder; see folder 22 for foam letters.
- **Wrinkles** in a paper label (the weathered postal labels) appear as short irregular ridges over the whole face. That is the paper-sticker failure mode; thin vinyl instead stretches and conforms (see the research notes).
- **Ageing is out of scope for a fresh card.** Crazing of the printed face and wholesale wrinkling come from years outdoors. They are kept only for a possible "found object" or far-future look.
