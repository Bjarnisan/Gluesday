# Layer contact, glue soak and show-through: reference notes

This folder has 52 images (54 before the verification pass, see the end of the audit log), all listed in `manifest.json` with title, description, source page, image URL, licence, author, capture type and realism use. The topic is what happens where one glued paper layer meets another:
- the edge of a lower layer telegraphing through the upper sheet as a bump or ridge
- wet glue darkening a sheet and making it translucent
- lower print or texture bleeding through a soaked upper layer
- cockling, wrinkles and bubbles from wet glue
- squeeze-out, glue streaks and dried sheen
- foam-raised versus flat-glued pieces

It supports the design work on layer contact realism and on the card-maker skill sliders: overall skill, plus per-category skill for pressure, glue amount and glue evenness.

**Real vs rendered:** every file is a real capture: 51 camera photographs and 1 flatbed scan (`label-over__library-pocket-and-date-slip-spot-glued__flickr.jpg`; the uploader calls it a "direct scan"). There are no renders, product mock-ups, digital illustrations or AI images. Every file was viewed downscaled and as a native-resolution crop.

`realism_use` is `ground-truth` for 51 files and `mood-only` for 1. The mood-only file is `wallpaper__pasting-wallpaper-on-pasting-table__commons.jpg`: it has a strong tungsten cast and motion blur, so it is kept for the process only.

Some files carry uploader additions; their `capture_note` says so:
- a grey border and signature on `ridge__stacked-cartridge-paper-squares-raking-light__flickr.jpg`
- a thin black frame on `poster-layers__torn-posters-many-layers-on-rusty-metal__flickr.jpg`

Two files are dominated by third-party printed designs (a torn poster fragment and political stickers); their `capture_note` says to use them for structure only, not as texture sources.

**Sources and licences:**
- 45 files are from Flickr and 7 from Wikimedia Commons.
- Licence counts (each re-checked against its source page in the verification pass):
  - CC BY 2.0: 34
  - CC BY-SA 2.0: 9
  - CC BY-SA 4.0: 5
  - CC0 1.0: 4
- There are no NonCommercial or NoDerivatives files and no Unsplash-licence files.
- One Commons file was re-encoded: `gum__stamp-gum-side-print-ghost__commons.jpg` came as a PNG thumbnail and was saved as JPEG at quality 92. This is noted in its `capture_note`.
- The titles are the uploaders' own titles and may contain trade names. Descriptions use generic names only, such as "decoupage medium", "glue stick" and "PVA".

**Scale convention.** As in `08-paper-types` and `17-paper-wear-deformation`, a finished A6 card (148 x 105 mm) rendered 1500 px wide is about **0.1 mm per px**, so 1 mm is about 10 px.

**Value labels:**
- "(est.)": judged by eye from the photos, using known object sizes. These include book text lines, newspaper column widths, standard foam pads (1, 2 or 3 mm), 3 mm (1/8 in) acrylic as stated by one maker, and stamp perforations.
- "(meas.)": measured on the files here with `System.Drawing`.
- "(lit.)": typical published paper weights and calipers, such as tissue 17-25 gsm, newsprint 40-49 gsm, copier 80 gsm at about 0.1 mm, and cardstock 200-300 gsm at 0.25-0.35 mm.

**Per-file numbers in `manifest.json`** use the same method as folder 17:
- Each image is downscaled to 400 px on the long side, and the centre 60% of the frame is used.
- *Light-tone mean* is the mean sRGB of the brightest 40% of those pixels.
- *Dark-tone mean* is the darkest 10%.
- *Luma mean and SD* are Rec.709 luma over the same area.
- *Fine-grain SD* is computed after a 5 x 5 box high-pass on the central 256 px at native resolution.

Six files have a fine-grain SD below 2. The central 256 px of each is out of focus (shallow depth of field) or a smooth surface, so this does not mean retouching:
- two of the purple-collage grazing shots (`sheen__tissue-layers-wrinkles-under-medium-grazing` and `ridge__torn-edge-ridges-under-gloss-medium`)
- the balsa wing
- the kraft card base close-up (`ridge__kraft-card-base-layers-foam-pad-and-eyelet__flickr.jpg`)
- the pasting-table and stamp-gum Commons files

The named patch measurements below were taken on hand-placed rectangles, using the median (p50) or 90th percentile (p90) of luma.

## Measured anchors

| What | Numbers (meas.) | File |
|---|---|---|
| Thin pasted slip vs. the page around it (dry, centuries old) | Slip paper p90 luma 177 vs 187-190 on the page, about 6% darker and more neutral grey (slip mean RGB 134,127,122 vs page 160,150,136). Original letters ghost through. | `showthrough__errata-slip-over-printed-name-ghost-letters__flickr.jpg` |
| Wet wheat paste on porous concrete, just past the paper edge | Column-matched medians: 156-200 in the wet band vs 206-235 on dry concrete directly above, about 15-24% darker on the sunlit side (up to about 40% on the shaded side, where stains on the dry concrete confound it). An earlier figure of 12% (183 vs 209) did not reproduce with column-matched patches. | `wet-darkening__wheatpaste-sheet-on-concrete-pole-roller__flickr.jpg` |
| Print seen through one paper sheet soaked in decoupage medium | Mirrored text on pieces most likely glued face down: p10-p90 luma spread 85, against 69 on face-up text nearby, so about full contrast. Fainter mirrored verso ghosts: spread about 35, about half. | `showthrough__book-pages-overlapped-in-decoupage-medium__flickr.jpg` |
| Dry glue band on a spot-glued label (scan) | No tone change: median 244-245 in the glued band vs 245-247 lower on the slip. Visible only as relief, with luma SD 3.6-4.3 from faint cockle. | `label-over__library-pocket-and-date-slip-spot-glued__flickr.jpg` |

Takeaway: **dry** glue on ordinary paper often adds almost no darkening. The darkening the user describes is mainly a **wet-state** effect, plus a lasting effect where heavy PVA or decoupage medium soaked thin paper and dried glossy and slightly yellow. The renderer should model wetness and dryness, not just glue presence. Under the skill sliders, a low-skill, heavy-glue card should look darker mainly because it is shown before it has dried, or because it was flooded with medium.

## What each photo teaches

### Show-through of lower print (showthrough, 5)
| File | Lesson |
|---|---|
| `showthrough__book-pages-overlapped-in-decoupage-medium__flickr.jpg` | **Key image.** Book paper soaked with medium becomes translucent. Print directly under one soaked sheet (pieces most likely glued face down) reads at about full contrast, mirrored (meas.); fainter verso ghosts reach about half (meas.). Each overlap edge is a 0.1-0.3 mm step with a bright meniscus. |
| `showthrough__errata-slip-over-printed-name-ghost-letters__flickr.jpg` | **Key image.** Thin pasted slip over print: ghost letters beneath, a slip about 6% darker (meas.), and fine dark edge lines. |
| `showthrough__errata-slip-lifted-to-show-original__flickr.jpg` | What lies under a pasted slip; the thin slip's free end curls up. |
| `showthrough__torn-pages-glued-over-printed-page__flickr.jpg` | Torn thin layers glued flat: white fibre rims 0.5-2 mm (est.), lower text showing through near the edges, almost no shadow. |
| `showthrough__dictionary-collage-under-paint-wash__flickr.jpg` | Glued dictionary pages stay readable under a translucent top coat; the piece outlines telegraph as faint steps. (Renamed from `showthrough__newspaper-collage-...`: the paper is dictionary pages.) |

### Ridges and bumps through the upper sheet (ridge, 6)
| File | Lesson |
|---|---|
| `ridge__paper-wing-glued-over-balsa-stick__flickr.jpg` | **Key image.** An object about 3 mm wide (est.) under 80 gsm paper gives a narrow soft ridge with a one-sided highlight, plus a thin darker line along the stick. The big tone step between the two wing halves is the dihedral bend, not the stick. |
| `ridge__turn-in-edge-under-pastedown-with-bookplate__flickr.jpg` | **Key image.** A board turn-in edge under a pastedown shows as a 3-5 mm (est.) soft vertical ridge with a darker band; paste tide lines stain the pastedown. |
| `ridge__torn-white-paper-edge-over-black-strip-grazing__flickr.jpg` | Raking light: torn thin edges read as 0.5-1.5 mm (est.) ridges with bright rims. The blue on the white paper is most likely surface colour, not show-through. |
| `ridge__torn-edge-ridges-under-gloss-medium__flickr.jpg` | Under gloss, a glued edge is most visible as a **break in the specular highlight**, not as a colour change. |
| `ridge__stacked-cartridge-paper-squares-raking-light__flickr.jpg` | Plain white stacked sheets with no glue darkening: every edge is a thin bright line plus a 1-3 mm (est.) soft shadow at raking light. |
| `ridge__kraft-card-base-layers-foam-pad-and-eyelet__flickr.jpg` | Kraft card base with the low step of a glued, edge-inked paper layer, and a foam pad visible under a raised piece. (Renamed from `ridge__chipboard-tag-...`: it is a card corner, not a tag.) |

### Wet darkening (wet-darkening, 3)
| File | Lesson |
|---|---|
| `wet-darkening__book-pages-wet-medium-over-embossed-towel__flickr.jpg` | Wet pages and prints go glossy and semi-translucent, with soft cockle 10-30 mm across (est.). Texture bleed is **ambiguous** here: one pale area shows only the towel's fine dot emboss, muted, and it cannot be told whether a wet sheet lies over the towel. Not a reliable texture-bleed anchor. |
| `wet-darkening__wheatpaste-sheet-on-concrete-pole-roller__flickr.jpg` | Squeeze-out halo around the sheet; wet base about 15-24% darker on the sunlit side (meas.); paste smears on the face. |
| `wet-darkening__wheatpaste-printed-poster-over-paste-coat__flickr.jpg` | The wet margin darkens the base around a freshly squeegeed poster; little sheen or cockle shows yet at this size. |

### Glue streaks, blobs and squeeze-out (glue-streak, 3)
| File | Lesson |
|---|---|
| `glue-streak__wet-medium-blobs-on-painted-pages__flickr.jpg` | Unspread medium is opaque milky white, 2-5 mm thick (est.). No darkened halo shows around the fresh blobs yet. |
| `glue-streak__tissue-on-jar-white-glue-streaks__flickr.jpg` | Low skill, heavy glue: undried white glue in the hollows of crumpled tissue, wrinkles 2-8 mm apart (est.). |
| `glue-streak__glue-stick-on-embossed-paper-towel__commons.jpg` | Glue stick on absorbent paper: almost no darkening, only a faint smear sheen. |

### Wrinkles and cockling from wet glue (wrinkle, 2)
| File | Lesson |
|---|---|
| `wrinkle__dictionary-strips-crinkled-in-decoupage-medium__flickr.jpg` | **Key image.** Thin paper expands in wet medium and locks into sharp 1-2 mm (est.) fold ridges, with highlight and dark crease line, plus yellowing and verso show-through. |
| `wrinkle__joss-paper-pasted-on-wall__flickr.jpg` | Very thin paper pasted large: wrinkles, small bubbles, darker overlap bands, fine edge ridges. |

### Dried sheen (sheen, 2)
| File | Lesson |
|---|---|
| `sheen__glossy-medium-over-torn-tissue-edges__flickr.jpg` | Dried medium gloss breaks into long ripples over the layered torn edges; single fibres are not resolved. |
| `sheen__tissue-layers-wrinkles-under-medium-grazing__flickr.jpg` | Small frozen creases 2-10 mm long (est.) and a lit overlap step. The blue patches look like surface colour, not show-through. |

### Tissue overlaps (tissue-overlap, 4)
| File | Lesson |
|---|---|
| `tissue-overlap__tissue-squares-on-box-overlaps-darker__flickr.jpg` | **Key image.** Each extra tissue layer darkens and shifts the hue subtractively, and every lower edge shows as a hard line through the piece above. The base is clear plastic (CD cases, per the photographer), so some light is transmitted: overlaps read darker than they would on white card. |
| `tissue-overlap__tissue-on-clear-film-backlit-overlaps__flickr.jpg` | Transmitted-light extreme: overlaps of two or more layers go nearly black-purple. |
| `tissue-overlap__kids-tissue-squares-apple-on-card__flickr.jpg` | Low-skill tissue mosaic on white card: darker overlaps and lifted, wrinkled corners. |
| `tissue-overlap__blue-green-tissue-on-jar-wrinkles__flickr.jpg` | Overlaps are darker and more saturated, with lumps where pieces were pushed into glue. |

### Foam-raised vs flat (foam-raised, 7)
| File | Lesson |
|---|---|
| `foam-raised__scalloped-circle-raised-on-striped-card__flickr.jpg` | **Key image.** A white foam block is visible at the edge; hard shadow 3-5 mm (est.) at low light. |
| `foam-raised__card-with-flat-mats-and-raised-cutouts__flickr.jpg` | **Key image.** In hard sun, raised pieces cast shadows and flat-glued mats cast none: the clearest flat-vs-foam contrast. |
| `foam-raised__stamped-panel-on-foam-pads-over-mat__flickr.jpg` | Foam pad visible under the lowest edge; about 2 mm proud (est.); crisp shadow. |
| `foam-raised__layered-die-cut-mats-each-on-foam__flickr.jpg` | Every level on foam (per the maker): stepped, offset thin shadows. |
| `foam-raised__scalloped-circle-edge-gap-closeup__flickr.jpg` | Air gap under a mounted piece; card edge about 0.3 mm (est.). |
| `foam-raised__bird-and-sign-raised-closeup__flickr.jpg` | Distressed, inked card edges; soft shadow along the lower edge of a raised piece. |
| `foam-raised__foam-letters-and-acrylic-trees-on-card__flickr.jpg` | Thick foam letters and acrylic pieces on a Christmas card: matte side walls and short soft shadows. |

### Labels, slips and stickers over other layers (label-over, 9)
| File | Lesson |
|---|---|
| `label-over__herbarium-labels-and-gummed-strap-over-stem__flickr.jpg` | **Key image.** A gummed strip bridging an object tents up beside it: the bump-over-object case. |
| `label-over__fruit-stickers-stacked-layers__flickr.jpg` | Sticker over sticker, years deep: each lower edge shows as a fine ridge, with creases where a sticker spans a step. |
| `label-over__library-pocket-and-date-slip-spot-glued__flickr.jpg` | Scan. A spot-glued slip: the glue band is visible as relief only, with no tone change (meas.). |
| `label-over__bookplate-mottled-on-marbled-pastedown__flickr.jpg` | Flat bookplate with mottled grey-brown spots (foxing or paste staining, cannot tell) and a small round seal on marbled paper. (Renamed from `...-paste-stain`: the corner stain could not be confirmed.) |
| `label-over__bookplate-and-round-label-on-marbled__flickr.jpg` | Opaque labels over a bold pattern: **no** show-through, crisp flat edges. Contrast case. |
| `label-over__marbled-patch-pasted-on-marbled-pastedown__flickr.jpg` | Well-pressed thin patch: no ridge and no stain; only the pattern break reveals it. |
| `label-over__ms-note-pasted-over-printed-page__flickr.jpg` | Paper of the same tone pasted over print still reads as a separate layer through its edge line. |
| `label-over__paper-labels-on-leather-suitcase__commons.jpg` | Aged paper labels on a curved non-paper base, with worn, torn edges. |
| `label-over__stickers-over-sticker-remains-on-pipe__commons.jpg` | Stickers over torn older stickers; lower edges ridge through; wrinkles on the curved base. |

### Papier-mache strips (papier-mache, 3)
| File | Lesson |
|---|---|
| `papier-mache__newspaper-strips-over-cardboard-shoulder__flickr.jpg` | Overlapping newsprint strips: low ridges, darker soaked overlap lines, print through the upper strips. |
| `papier-mache__first-layer-newspaper-on-form__flickr.jpg` | Single wet layer: overlaps of 5-20 mm (est.) and many small wrinkles. |
| `papier-mache__newspaper-covered-balloons-drying__flickr.jpg` | Patchwork of slightly darker overlap bands on curved forms. |

### Poster layers (poster-layers, 3)
| File | Lesson |
|---|---|
| `poster-layers__torn-poster-layers-split-paper__flickr.jpg` | Where paste held, the paper splits in its thickness, leaving white fibre patches; base is OSB board. Structure only (third-party poster fragment). |
| `poster-layers__torn-posters-many-layers-on-rusty-metal__flickr.jpg` | Multi-layer torn edges, each with a thin white rim. |
| `poster-layers__ripped-poster-remnants-where-paste-held__flickr.jpg` | Uneven glue coverage made visible: only well-glued areas remain. |

### Wallpaper (wallpaper, 4) and gum (gum, 1)
| File | Lesson |
|---|---|
| `wallpaper__stripped-wall-old-layer-and-paste-stains__flickr.jpg` | Old layer patches where paste held, with paste stains and tide-like edges. |
| `wallpaper__hanging-textured-wallpaper-at-ceiling__commons.jpg` | Heavy wet paper rounds over a step instead of taking its exact shape. |
| `wallpaper__pasting-wall-before-hanging-next-strip__commons.jpg` | Edge of a single heavy sheet on a flat base: a thin 0.5-1 mm (est.) shadow line. |
| `wallpaper__pasting-wallpaper-on-pasting-table__commons.jpg` | Mood-only. The process: paste the whole back of the sheet first. |
| `gum__stamp-gum-side-print-ghost__commons.jpg` | Dried gum: mottled, slight toning, front print ghosting through thin stamp paper. |

## Already in other folders (not duplicated here)

These existing files show the same cues. Use them alongside this folder.

- `06-glue-adhesives/glue-stick__damp-translucent-glue-band-folded-paper__commons.jpg`: a glue-stick seam on copier paper, darker and translucent while damp. This is the best glue-stick darkening reference and is from the same series as the balsa wing here.
- `06-glue-adhesives/cockling__torn-collage-glue-wrinkles-bubbles__unsplash.jpg`, `cockling__torn-collage-creased-wet-paper-on-black__unsplash.jpg`, `cockling__junk-journal-crumpled-torn-paper-glued__unsplash.jpg` and `cockling__art-journal-spread-glued-book-pages__unsplash.jpg`: wet-glue cockle, bubbles and creases in collage.
- `06-glue-adhesives/decoupage__box-thick-varnish-pooling-ridges__commons.jpg`, `decoupage__napkin-eggs-basket-wrinkles-edges__unsplash.jpg`, `decoupage__napkin-box-gloss-subtle-wrinkles__commons.jpg` and `decoupage__glossy-napkin-plate-crackle__commons.jpg`: medium pooling against edges, and napkin wrinkles.
- `06-glue-adhesives/lifted-edges__*` (6 files): low-pressure or low-glue edges lifting, with shadows.
- `06-glue-adhesives/kids-collage__child-squeezing-white-glue-blob-blue-paper__unsplash.jpg` and `kids-collage__school-collage-torn-blue-paper-cut-sun__unsplash.jpg`: glue-blob amount at low skill.
- `06-glue-adhesives/wheatpaste__torn-poster-conforming-to-stucco-bumps__unsplash.jpg`: paper conforming to the bumps of the base under it, the texture-bleed case for a rough base. Also `wheatpaste__torn-poster-layers-paste-residue__unsplash.jpg` and `wheatpaste__torn-poster-layers-white-tear-cores-closeup__unsplash.jpg`.
- `11-cutout-lettering/ransom-note__1616-verso-glue-rectangles-showthrough__flickr.jpg`: the reverse of a leaf with pasted chips, where each glued area shows through as a darker translucent rectangle. This is the clearest glue-darkening-seen-from-behind reference. Its pair is `ransom-note__1616-title-page-pasted-letters-glue-halos__flickr.jpg`, which shows glue halos around the chips.
- `10-styles-collage-art/victorian-scraps__poezieplaatjes-fruit-sheet__rijksmuseum.jpg`: glue staining around scraps in an album.
- `09-print-halftone/show-through__wet-printed-paper-goes-translucent__flickr-cheeseborough.jpg`: wet paper translucency. `show-through__law-dictionary-thin-paper-reverse-text-ghost__flickr-thought107.jpg` and `show-through__mirrored-reverse-writing-thin-paper__flickr-mpclemens.jpg` give the dry show-through baseline.
- `15-paper-light-transport/stacked-layers__baking-paper-white-vs-brown-on-pattern__commons.jpg`, `stacked-layers__baking-paper-sheets-over-print__commons.jpg` and `oiled-paper__waxed-paper-over-tiles__commons.jpg`: how pattern under translucent sheets fades with each layer. Also `oiled-paper__oil-paper-roll-blotchy-saturation__commons.jpg`: blotchy, uneven saturation, the same look as uneven glue soak.
- `17-paper-wear-deformation/stain__grease-translucency-paper-towel__flickr.jpg`: translucency from a liquid in paper. Also `wet__book-tide-line-band__commons.jpg` (tide line at a wet front) and `cockle__raking-light-cockled-sheet__flickr.jpg`.
- `08-paper-types/crepe-tissue__crepe-ridges-tissue-translucency__commons.jpg`: tissue in lots of PVA. Also `tissue-paper__translucent-sheets-overlap__commons.jpg`.
- `07-tapes-fasteners/foam-tape__black-foam-and-double-sided-liner-peeled__commons.jpg`: what foam tape is (thickness). Also `washi-tape__translucent-over-print-on-badge__commons.jpg` and `washi-tape__crinkled-translucent-strip-in-junk-journal__commons.jpg`.
- `05-folds-creases/pop-up__ziggurat-raking-light__flickr.jpg`: step faces and shadows of stacked white card at raking light. Also `dog-ear__printed-page-corner-showthrough__flickr.jpg`.
- `12-christmas-paper-crafts/card__homemade-christmas-cards__commons.jpg` and `13-ui-paper-craft/scrapbook__valentine-makers-cut-paper__met.jpg`: the latter shows glue stains bleeding through.
- `14-paper-macro-textures/cardboard__laminated-building-board-surface__commons.jpg`: lower structure ridging through a liner.

## Visual-cue summary

All values are (est.) from these photos, unless marked (meas.) or (lit.). Widths are at the 0.1 mm/px card scale, for a well-glued joint at normal pressure unless stated.

### 1. Bump or ridge from a lower edge, by upper sheet

| Upper sheet (lit. weight, caliper) | Lower step | Ridge in raking light | In diffuse light | Photos |
|---|---|---|---|---|
| Tissue, 17-25 gsm, 0.03-0.05 mm | Any paper edge, 0.05-0.3 mm | Follows the edge almost exactly. Width is about the step plus 0.3-1 mm; sharp. | The edge still shows as a tone or colour line (show-through) | tissue-overlap__*, ridge__torn-white-paper-edge... |
| Newsprint or dictionary, 40-50 gsm, 0.06-0.08 mm | Another strip, about 0.07 mm | Soft ridge 0.5-1.5 mm, plus a darker soaked line at the overlap | Faint line; lower print readable if glue-soaked | papier-mache__*, wrinkle__dictionary... |
| Text or copier, 70-90 gsm, about 0.1 mm | Paper edge, 0.1 mm | Soft shoulder 1-2 mm, low contrast | Nearly invisible; the edge line alone may show | showthrough__errata-slip..., label-over__ms-note... |
| Text or copier, about 0.1 mm | Solid object, about 3 mm (stick, string, wire) | Clear ridge 4-6 mm wide with a one-sided soft shadow | Visible as a shading band | ridge__paper-wing... |
| Heavy paper, pastedown or wallpaper, 120-200 gsm, 0.15-0.25 mm | Board turn-in or thick card, about 0.5 mm | Soft band 3-5 mm, slightly darker | Faint band | ridge__turn-in-edge..., wallpaper__hanging... |
| Cardstock, 200-300 gsm, 0.25-0.35 mm | Paper under card, 0.1 mm | Only a 2-4 mm soft bump at grazing light; corners show it best | Invisible | foam-raised__card-with-flat-mats... (flat mats) |
| Any card on foam | Gap 1-3 mm (pads) | No ridge. Cast-shadow offset is about the gap x tan(light angle from vertical): 1-3 mm at 45 deg, 3-10 mm at grazing. The pad shows at the edges. | Soft contact shadow 0.5-2 mm | foam-raised__* |

Rule of thumb (est.): the ridge's **height** is set by the lower step's thickness. Its **width** grows with the upper sheet's stiffness, at roughly 5-15 times the upper caliper, plus the step. A stiff top sheet gives a wider, lower, softer bump; tissue gives a sharp, narrow one. Raking light makes ridges visible. Diffuse light hides them, except where show-through carries the edge as a tone line.

### 2. Glue darkening and translucency

| Glue and amount | Thin paper (tissue, newsprint, book) wet | Same, dry | Card 200+ gsm wet | Card dry | Photos |
|---|---|---|---|---|---|
| Glue stick (low moisture) | 3-10% darker; a slightly translucent band that follows the stick's strokes | 0-3%; often invisible. A faint cockle may stay at the band edge (0% tone change, meas. on a dry glued label). | 0-3% | 0% | 06 glue-stick__damp..., glue-streak__glue-stick-on-embossed..., label-over__library-pocket... |
| White PVA or school glue, thin even coat | 10-25% darker; tissue saturates and goes translucent | 3-8% darker, slight sheen | 3-8% | 0-2% | glue-streak__tissue-on-jar..., 08 crepe-tissue... |
| PVA or decoupage medium, flooded or brushed on top | 20-35% darker; strongly translucent | Stays 5-15% darker, yellower and glossy; verso and lower print still visible | 5-10% | 2-5%, plus gloss | showthrough__book-pages..., wrinkle__dictionary..., sheen__* |
| Wheat or wallpaper paste (very wet) | 10-30% darker; the base under the paste darkens too (concrete 15-24% darker on the sunlit side, meas.) | Dries back to 0-3%; wrinkles, bubbles and tide lines remain | Some cockle | Slight | wet-darkening__wheatpaste..., wallpaper__stripped-wall... |
| Old starch paste or gum (dry, aged) | Not applicable | A pasted slip is about 6% darker and greyer than the page (meas.), with tide-line stains or mottling (paste or foxing) | Not applicable | Not applicable | showthrough__errata-slip..., ridge__turn-in-edge..., label-over__bookplate-mottled..., gum__stamp... |

Darkening is uneven. It follows the glue: streaks along the application direction, blotches where glue pooled, and a lighter rim where the glue thinned toward the edges. With squeeze-out, a dark band of 1-5 mm runs **outside** the upper piece's edge on the lower layer (wheatpaste halo; 11 ransom-note glue halos).

### 3. Show-through of the lower layer

Values are the contrast of dark lower print seen through the top sheet, as a fraction of its contrast when seen directly (est., except where marked meas.). Tissue values partly come from photos where light also passes through from behind (a clear plastic box, a window), so they are upper bounds for tissue on opaque card.

| Upper sheet | Dry | Glue-soaked (wet, or flooded medium) | Photos |
|---|---|---|---|
| Tissue, 17-25 gsm | 40-70%; colour clearly visible | 70-90%; colours saturate and multiply. Each extra layer darkens subtractively. | tissue-overlap__* (backlit is the extreme) |
| Newsprint, about 45 gsm | 10-20% | 30-50% | papier-mache__* |
| Book or dictionary, 40-80 gsm | 5-12% (09 show-through refs) | Print directly under one soaked sheet: about 100% (meas., mirrored text on face-down pieces). Verso ghosts: about 50% (meas.). The earlier 25-40% estimate was too low. | showthrough__book-pages..., wrinkle__dictionary..., showthrough__dictionary-collage... |
| Copier, 80 gsm | 3-8% | 15-25% | 06 glue-stick__damp..., 11 ransom-note__1616-verso... |
| Card, 200+ gsm, or coated or opaque labels | 0-2% | 0-8%; usually none | label-over__bookplate-and-round-label... |

**Texture bleed** (the lower layer's relief or emboss showing in the top sheet) has two separate causes:
- **Optical, wet only.** A soaked thin sheet shows the lower surface's shading pattern through it. No photo in this folder shows it unambiguously: `wet-darkening__book-pages-wet-medium-over-embossed-towel__flickr.jpg` has one pale area with the towel's fine dot emboss muted, but it cannot be told whether a wet sheet lies over the towel there. The 15 `stacked-layers__baking-paper-*` and `oiled-paper__waxed-paper-over-tiles` files show the same optics with a translucent sheet. This effect fades as the sheet dries.
- **Physical, permanent.** Pressure while the sheet is wet presses it into the lower texture, and it dries in that shape (06 `wheatpaste__torn-poster-conforming-to-stucco-bumps`). This stays and is a relief (normal-map) effect. It is strongest with thin paper, wet glue and firm pressure.

### 4. How the maker's skill changes each cue (for the sliders)

| Category | Low skill (0) | High skill (1) | Main visual levers | Photos |
|---|---|---|---|---|
| Glue amount | Too much: blobs and squeeze-out beads or halos 1-5 mm past the edge, strong darkening and show-through on thin paper, cockle and wrinkles (ridges 1-2 mm high on 40-80 gsm). Too little gives lifted edges and corners instead. | Just enough: no squeeze-out; darkening near 0 once dry | Wetness, translucency, cockle amplitude, halo | glue-streak__*, wrinkle__*, 06 kids-collage, 06 lifted-edges |
| Glue evenness | Streaks and dry spots give patchy darkening along stroke lines, bubbles 3-15 mm, lifted corners, uneven adhesion (poster remnants show the pattern) | Uniform coverage to about 1-2 mm from the edges | Spatial noise in the wetness map; per-corner lift | poster-layers__ripped-poster-remnants..., glue-streak__tissue-on-jar... |
| Pressure | Light: edges lift 0.2-1 mm, soft wide ridges, bubbles stay, lower texture barely transfers. Very heavy, wet: sharp ridges, lower texture embossed through, glue pushed out to the edges. | Firm and even: flat edges with no shadow, ridges narrow and low, no bubbles | Ridge sharpness and width, edge lift, texture-bleed strength | showthrough__torn-pages-glued... (well pressed), label-over__marbled-patch... (well pressed), 06 lifted-edges |
| Smoothing and handling | Wet paper expands and wrinkles; glue smears and fingerprints on top; torn fibres stuck down crooked | Smoothed from the centre out; no wrinkles | Wrinkle field (direction and count), smear spots | wrinkle__dictionary..., glue-streak__tissue-on-jar... |
| Mounting choice (flat vs foam) | Foam pads too close to the edge show, pads tilt the piece, uneven height | Pads hidden, piece level | Gap height, tilt, visible pad | foam-raised__* |

Interactions to keep:
- The same glue amount darkens **thin paper far more** than card.
- Pressure **raises** texture bleed and ridge sharpness but **lowers** lifted edges and bubbles.
- Darkening and show-through are strongest **while wet**; a "drying time" or "just made" state is a natural way to show low skill without making dry cards look dirty.

### Short rendering hints (WebGL)
- **Ridge or bump.** Build a height field from the lower layers' alpha (distance-to-edge), times the lower caliper. Blur it with a kernel whose radius grows with the upper sheet's caliper (about 5-15x), and sharpen it with pressure. Use it only for normals and specular on the upper sheet. Raking key light makes it visible.
- **Wetness map.** Glue coverage (per piece) times evenness noise (stroke-aligned streaks), plus a squeeze-out band outside the edge. Darkening = wetness x paper absorbency (high for tissue and newsprint, low for card). Add a slight yellow and gloss term for flooded medium.
- **Show-through.** Mix the lower layer's colour into the upper albedo, weighted by translucency(paper) + wetness x (soaked translucency - dry translucency). Use a multiplicative tint for tissue. Mirror-print the verso only if the piece carries printed content on its back.
- **Cockle and wrinkles.** Amplitude rises with glue amount and wetness and falls with caliper. Run wrinkles roughly perpendicular to the paper grain or the stroke direction.

## Audit log
- **Searched:**
  - Flickr search pages with licences 4, 5, 7, 8, 9, 10, 11 and 12 only (CC BY, CC BY-SA, no known restrictions, US Gov, CC0, PDM).
  - Topic queries: decoupage, collage glue, tissue paper collage, wheatpaste, papier-mache, scrapbook and card layering, foam pads, glue squeeze out, dried glue, wallpaper seams and repair, errata slip, bookplate, paste-in, collage macro, paper layers close up, and similar.
  - Per-user searches for productive uploaders: Julie Jordan Scott, Provenance Online Project, Walters Art Museum and Bill Abbott.
  - Wikimedia Commons by category browsing: wallpapering, papier-mache, glue sticks, stickers, posters and advertising columns, postage stamp gum.
- **Blocked:**
  - Commons CirrusSearch returned "cirrussearch-too-busy-error" on every try, so full-text search was not available.
  - upload.wikimedia.org returned frequent 429s, and HTTP 400 for a non-standard 320 px thumb size. Commons previews used 250 px thumbs with pauses, and kept files are the standard 1920 px thumbnails.
  - The Openverse API returned 429.
  - Unsplash was not used, because its licence is not on the allowed list (CC0, CC BY, CC BY-SA, public domain).
- **Checks on every kept file:**
  - JPEG magic FF D8 FF, size between 15 KB and 8 MB, and the file opens in System.Drawing.
  - Viewed downscaled and as a native-resolution crop.
  - Duplicate check by Flickr photo id and Commons file name against the 1,115 entries in the other 21 manifests: no overlap. `ridge__paper-wing-glued-over-balsa-stick__flickr.jpg` comes from the same photographer and project as a 06 file, but it is a different frame.
- **Rejected after preview:**
  - A sepia-processed twin of the torn-pages collage (Flickr 4589426396).
  - A foam-letter card cut out onto white with a digital drop shadow (3148287190).
  - A mirrored decoupage shot (13952481985).
  - Two scans of strip-collage art with little contact detail (50701948641, 51862256245).
  - A typed conservation label on wood, which is weak for this topic (25087093520).
  - Gilt and marbled pastedowns with no layering cue (6266426942, 10950235043).
  - A crackle-medium surface of unclear origin (8060353696).
  - Creased gold foil with no glue (4009557266).
  - An unexplained "Stain" (3090055347).
  - A torn-paper sculpture macro (2168062542).
  - Three more Wuppertal and torn-poster shots, near-duplicates of the kept ones (8145445144, 8142870014, 6682898345).
  - A distant advertising column (Commons "Litfasssaeule Obermarchtal").
  - Commons sticker-column and wallpaper-stripping files that were too distant or generic.
  - Keyword noise: desktop "wallpaper" images, origami, and posters that are digital artwork.
- Working files (candidate lists, contact sheets, crops and scripts) were kept in the research session's scratch folder, not in the repository.
- **Verification pass (separate agent):**
  - Every source page was fetched again with the research fetcher's User-Agent (no personal data): all 54 licences matched the page (Flickr licence label, Commons extmetadata). Every `image_url` was downloaded again and its SHA-256 matched the local file, except the stamp-gum file, which was re-encoded on purpose. Every image was viewed again, with native crops where a claim was doubtful.
  - **Removed (2):**
    - `foam-raised__die-cut-fist-popped-up-on-card__flickr.jpg` (Flickr 4307761142): a burned-in "(c) 2012" watermark naming a different business from the Flickr account, on a photo posted in January 2010. Also redundant with the other foam-raised files.
    - `poster-layers__thick-poster-stack-on-pole__flickr.jpg` (Flickr 11491878726): half the frame is an intact commercial concert poster with a recognisable performer's face and the promoter's branding. That is third-party artwork the photo licence cannot cover.
  - **Renamed (3):** `showthrough__newspaper-collage-...` became `showthrough__dictionary-collage-...`; `ridge__chipboard-tag-...` became `ridge__kraft-card-base-layers-foam-pad-and-eyelet...`; `label-over__bookplate-on-marbled-paper-paste-stain...` became `label-over__bookplate-mottled-on-marbled-pastedown...`.
  - **Corrected claims:**
    - Wheat-paste wet-band darkening changed from 12% to 15-24% (re-measured with column-matched patches).
    - Soaked show-through changed from 25-40% (est.) to about 100% for print directly under one sheet and about 50% for verso ghosts (meas.).
    - The towel texture-bleed claim is now marked ambiguous.
    - Removed claims that the photos do not show: the glue-blob halo, the blue show-through in the purple-collage shots, and the bookplate corner stain.
    - Added that the tissue box base is clear plastic.
  - The full verification report was kept in the research session's scratch folder, not in the repository.

## Gaps and open questions
- **No controlled series.** No photo shows the same paper and glue with only the amount, pressure or drying time changed. One home test would anchor the sliders better than any found photo:
  - Glue a strip of 160 gsm coloured card under A6 80 gsm copier paper and under tissue.
  - Do it three ways: glue stick, thin PVA and flooded PVA.
  - Press each one two ways: by hand, and with a bone folder.
  - Shoot each at 10-15 deg raking light and in diffuse light, with a ruler in frame, at about 1 minute wet and again dry.
- **No ruler-scale macro** of a glued edge ridge, so the ridge widths here are estimates.
- **No unambiguous photo of optical texture bleed** (the lower surface's relief showing through a wet sheet). The home test above, shot over an embossed or corrugated lower layer, would cover it.
- **Foam pad heights** are estimated from common products (1, 2 and 3 mm), not measured.
- **Few true raking-light shots of flat card-on-card gluing.** Most card photos show foam mounting. Folder 05 `pop-up__ziggurat-raking-light` and `ridge__stacked-cartridge-paper-squares-raking-light__flickr.jpg` are the closest.
