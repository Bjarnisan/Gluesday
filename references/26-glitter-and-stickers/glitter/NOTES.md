# 26 / glitter: glitter on glue, strays, pours, flakes, holographic sparkle

25 images: **13 ground-truth, 12 mood-only**. All are real captures: 6 flatbed-style scans of old postcards, and 19 photos. None are renders, illustrations or AI images. (Verified 2026-12-18: 2 images removed, several descriptions corrected; see "Verification" below.)

These references support the poured-and-blown glitter feature. It works in three steps: place glue, pour glitter, then blow the loose glitter off towards the top of the screen. Glitter should stay mostly on the glue, leave a light scatter elsewhere, and catch on seams between layers. The physics, rendering research and simulation parameters are in the research notes `glitterstickers/glitter-research/notes.md` (kept outside the repository, in the research session's scratch folder).

- **ground-truth (GT)**: a real capture of glitter on paper or card, or a sharp macro of real loose flakes. You can use it for numbers: stroke width, fill density, edge roughness, flake shape and size ratio, glint density, and the stray halo.
- **mood-only (MO)**: a real capture that is not suitable for numeric calibration. Reasons include a base that is not paper (fabric, skin, floor, a mirror), very shallow focus, a strong colour cast, or an uncertain subject. Use these only for look and feel.

| Licence | Count |
|---|---|
| CC BY 2.0 | 10 |
| CC BY-SA 2.0 | 8 |
| CC BY 4.0 | 3 |
| CC0 1.0 | 3 |
| Public Domain Mark 1.0 | 1 |

The counts above are from `manifest.json`. Every entry there carries `capture` and `realism_use`. Images are gitignored; this file and the manifest are tracked.

**Licence caveat:** the two Blue Mountains Library postcards (Ada Reeve, Traut) are CC BY 4.0 in the Flickr licence field, but the library's own text on the same pages says attribution and share-alike. Treat them as CC BY-SA.

## Verification (2026-12-18)
Every file was re-downloaded from its `image_url` and matched its SHA-256. Every licence and author was re-read on its source page. Changes:
- **Removed** (files moved out of this folder; entries kept in the verifier's `removed/removed_entries.json`):
  - `glue-lettering__new-year-card-c1920-glitter-outlines__flickr.jpg`: the holder's page limits use to personal, research and educational purposes, so the terms are not open.
  - `flakes__mixed-fine-glitter-bed-with-glue-drop__flickr.jpg`: a burned-in copyright signature (watermark) in the frame.
- **Corrected descriptions or notes:**
  - purple spill: one jar plus its mirror reflection, not two jars, and the glitter is pushed into a heart shape, so its outline is arranged, not a natural spill;
  - lapbook: the glitter along the lower edge of the 'THANKFUL' strip is glitter glue painted up to the edge. It is weak evidence for seam trapping;
  - classroom card: the patch may be glitter glue or glitter in paste rather than poured glitter;
  - gift bag and outlet cover: the regular texture suggests holographic film or laminate, not loose flakes;
  - gold bauble: provenance caveat (institutional CC0 upload, photographer not named);
  - rainbow macro and gold pour: EXIF checked; both are real camera photos.

## Sources and sizes
- All 25 images are from Flickr, downloaded at the largest public size: 1024 px on the long side for most, with a few smaller originals (582, 600, 799, 800 px).
- Every file was checked as a decodable JPEG (FF D8 FF signature, 15 KB-8 MB). Its SHA-256 is in the manifest `capture_note`.
- Licence and author were read from each photo page, not taken from search results.
- **Scale convention:** a standard old postcard is about 140x89 mm, so at 1024 px it is about 0.14 mm/px. Craft photos are angled, so their scale is only estimated from objects in frame and marked "est.".
- **Scans:** "scan" is inferred from flat, shadowless, edge-to-edge framing. Collection scans of postcards may be photographs on a copy stand.
- **Glitter in scans:** a flatbed scanner lights from one side at a fixed angle. Glitter in a scan therefore reads as grey or dark grit with only sparse bright points. That makes scans a good reference for the "scanner" capture mode and a poor one for glint brightness.

## Audit log
- **Searched:** Flickr API search with licence filter (CC BY, BY-SA, CC0, PDM, no-known-restrictions), about 60 queries, roughly 700 candidates logged. The queries covered:
  - glitter postcard, glitter lettering, glitter glue, kids/preschool/school glitter craft;
  - glitter mess, spill, scattered, everywhere, stuck, residue, cleanup;
  - holographic/rainbow/iridescent glitter, chunky/hexagon glitter, macro;
  - glitter on edges.
- **Also searched:** Wikimedia Commons, through category browsing and full-text search for glitter terms. 58 Commons candidates were queued.
- **Dedupe:** checked against all manifests in folders 01-23 (1201 rows). No duplicates.
- **Blocked:** Wikimedia thumbnail requests began returning HTTP 429 (throttling) partway through, so the queued Commons candidates were not viewed. The throttle was not worked around. Commons is the first place to look for more seam or edge photos later.
- **Rejected:**
  - `fl_26567051898` ("all that glitters"): the author says it blends four macro exposures, so it is a composite;
  - `fl_55500053182`: AI generated;
  - kaleidoscope "glitter" wallpapers: digital art;
  - Hubble "glitter galaxy" hits: not relevant;
  - food sprinkles, cookie and candy hits;
  - sequins and glitter fabric;
  - portraits with glitter make-up or glitter hats: not needed.
- **Re-labelled:**
  - The lapbook cover's notes say "glitter-glue". It shows glitter glue spread thin, not loose glitter poured onto glue, and was renamed to match.
  - The castle-gateway postcard's glitter cannot be told apart from the card texture, so it was moved to mood-only.
- **Not found (gaps):**
  1. **No clear open-licence photo of loose glitter caught against a raised paper edge, in a layer seam, or under a lifted edge.** This is the most important gap. The closest evidence:
     - the splatter snowman, where glitter sits under a later layer and never on top of it;
     - the lapbook, where glitter glue was painted up to the lower edge of a pasted strip (weak: glue laid against an edge, not loose glitter caught there);
     - the classroom card, where strays cling to cotton wool.
  2. No modern child's glitter lettering written in white glue and shaken, under good light. The old postcards stand in for it.
  3. No real photo or video still of glitter being blown off a card.
- **Videos (links only):** an article about a slow-motion video of glitter clouds, https://nerdist.com/article/break-internet-glitter-slo-mo-guys/. It is useful for how a glitter cloud disperses and glints in flight, not for a card on a table. No craft "blow off the excess" video with a verifiable open page was found.

## Measurement findings (probes, not measurements)
- **Glitter lettering on postcards** (0.14-0.24 mm/px):
  - Strokes are 1.4-2.5 mm wide, filled solid, with edges ragged by about one grain.
  - Roughly one clear glint per 1-2 mm of stroke under scanner light.
  - The bare card beside the strokes shows no resolvable stray grains in any of the six scans.
  - The usual practice of tapping off and then brushing leaves very little off the glue, at least on cards that survived a century of handling.
- **Poured pile on white paper** (`pour__three-colour...`):
  - A crude hue-mask probe counted about 57 grain-starts per 10,000 px inside the red pile, about 6.5 in a 30 px band at the pile edge, about 2 in the next band, and 0 beyond.
  - The stray halo of a pour is therefore only a few grain-widths deep before anything is blown. The mask also catches some gold grains and misses dark-red ones, so treat this as order-of-magnitude only.
- **Glitter-glue patch** (lapbook): about 50% of pixels in the densest part of the green patch pass a green hue mask. That suggests a thin spread of glitter glue covers about half the area with flakes.
- **Flat-flake tilt:** loose flakes and flakes in glue show the same flake colour at many brightness levels, from near black to white. This is visible in the blue hex scatter, the purple hex bed and the gold bauble. Each flake has its own tilt, and only those near the mirror angle light up. Loose beds also show some flakes standing on edge as thin bright lines.
- **Holographic flakes:** neighbouring flakes show unrelated saturated colours under one small light (the outlet cover under flash). This matches per-flake grating orientation, not a smooth iridescent gradient.
- **Classroom card** (the closest real target): solid coverage on the glue, a sparse uneven scatter of single specks on the paper around it, and extra specks on fibrous material (cotton wool). There is no sharp edge to the scatter.
- **Probe sources:** `scripts/probe.ps1` (hue-mask rectangles) and `scripts/stats.ps1` in the research folder. Overlay images are in `refs/sheets/probe_*.jpg`.

## Useful glitter photos in other folders
| Folder | File | What it adds |
|---|---|---|
| 06-glue-adhesives | glitter-glue__glitter-on-glue-patches-craft-plate__commons.jpg | glitter on glue patches, craft |
| 06-glue-adhesives | glitter-glue__glitter-clumps-macro__commons.jpg | clumped glitter macro |
| 06-glue-adhesives | glitter-glue__loose-hex-glitter-silver-gold-macro__unsplash.jpg | loose hex flakes |
| 06-glue-adhesives | glitter-glue__iridescent-glitter-scatter-macro__unsplash.jpg | iridescent scatter |
| 06-glue-adhesives | glitter-glue__holographic-glitter-stencil-card-dark-blue__unsplash.jpg | holographic glitter through a stencil on card |
| 06-glue-adhesives | glitter-glue__glitter-foam-angel-ornament-uniform-sparkle__commons.jpg | uniform sparkle on foam |
| 06-glue-adhesives | glitter-glue__collage-on-gold-glitter-card-torn-paper-waves__unsplash.jpg | glitter card base under torn paper |
| 06-glue-adhesives | glitter-glue__red-glitter-cardstock-paper-chain__unsplash.jpg | glitter cardstock |
| 06-glue-adhesives | kids-collage__dense-mixed-collage-paint-glitter-specks-foil__unsplash.jpg | child collage with glitter specks |
| 07-tapes-fasteners | brads__glitter-dome-brads-macro__commons.jpg, washi-tape__pattern-library-chevron-glitter__commons.jpg | glitter in other materials |
| 08-paper-types | glitter__glitter-cardstock-diecuts-on-cards__flickr.jpg, glitter__glitter-ink-printed-floral-paper__commons.jpg | glitter papers (not loose glitter) |
| 11-cutout-lettering | banner__pennant-bunting-glitter-letters__flickr.jpg | glitter letters |
| 12-christmas-paper-crafts | papercut__glitter-snowflakes-card__flickr.jpg | glitter on a papercut card |
| 18-special-papers-materials | glitter__glitter-close-up-macro__commons.jpg, glitter__glitter-film-rolls-brokat__commons.jpg, glitter__red-glitter-bauble-tree__commons.jpg, glitter__marbled-paper-with-glitter-rijksmuseum__commons.jpg | macro, film, bauble, historic glitter paper |

## What each group teaches
- **glue-lettering (6, scans):** how glitter on glue lines looks at card scale:
  - the stroke is filled solid;
  - the edge breaks by one grain;
  - the strokes keep the pen's swell;
  - blobs sit at starts and stops;
  - the card around stays clean.
  The Traut card shows heaped, clumpy glitter on thick glue. The Ada Reeve card contrasts smooth embossed gilt with grainy glitter.
- **glue-craft (6):**
  - glitter carried in glue splatter;
  - layer order (later layers cover glitter);
  - superfine holographic glitter seen only as coloured points;
  - glitter-glue domes with clean edges;
  - a dense, hard-edged fully covered area (collar);
  - chunky-plus-fine holographic mix (angel).
- **strays (5):**
  - the classroom card is the target look;
  - the floor and table show how separate chunky strays read (mostly dark, with an occasional glint);
  - the blue hex scatter shows per-flake tilt as per-flake brightness;
  - the palm shows dry adhesion to a moist, textured surface and collection in creases.
- **pour (3):**
  - heap shape and the short stray halo of a pour on paper;
  - the narrow stream that widens as it falls;
  - flakes glinting as they tumble.
- **flakes (2):**
  - hexagon shape;
  - overlap like scales;
  - edge-on flakes as thin lines;
  - a chunky-to-fine size ratio of about 4-6x on a real bauble.
- **holographic (3):** per-flake spectral colour that changes from one flake to the next, under a point light and in soft focus.

## Cue table (for the renderer and the simulation)
| Cue | Seen in | Value or rule |
|---|---|---|
| Glitter stroke width (lettering) | postcards | 1-2.5 mm; edge roughness about 1 grain |
| Stroke fill | postcards, collar | solid monolayer or more; no paper visible |
| Stray grains next to old lettering | postcards | none resolvable at 0.14-0.24 mm/px |
| Stray scatter after a messy child session | classroom card | sparse single specks, uneven, no edge; extra on fibres |
| Pour halo before blowing | three-colour piles | density falls about 10x within a few grain widths of the heap edge |
| Flake brightness spread | blue hex, purple hex, bauble | same colour from near black to white; only flakes near the mirror angle are bright |
| Edge-on flakes in loose beds | purple hex | thin bright lines, a few per cent of flakes (est.) |
| Chunky to fine size ratio | gold bauble | about 4-6x |
| Holographic colour | outlet cover, gift bag, rainbow macro | unrelated saturated colours flake to flake (outlet cover and gift bag are probably holographic film, so use them for colour only, not flake layout) |
| Scanner look | all postcards | grey grit with sparse bright points |
| Layer order | splatter snowman | glitter under later pieces, never on top |

## Index
| # | File | Title | Licence | P/S | GT/MO |
|---|---|---|---|---|---|
| 1 | glue-lettering__postcard-c1910-greeting-script-in-glitter__flickr.jpg | Unused Greetings from Ann Arbor | CC BY-SA 2.0 | S | GT |
| 2 | glue-lettering__postcard-c1910-greetings-script-in-glitter__flickr.jpg | Greetings from Valparaiso, circa 1910 | CC BY 2.0 | S | GT |
| 3 | glue-lettering__postcard-1907-embossed-script-glitter-outline__flickr.jpg | Miss Ada Reeve - 'Dinna Forget, Sincere Wishes' | CC BY 4.0 | S | GT |
| 4 | glue-lettering__portrait-postcard-glitter-stripes-on-dress__flickr.jpg | Postcard by Traut | CC BY 4.0 | S | GT |
| 5 | glue-lettering__college-postcard-1906-glitter-glued-on-dress__flickr.jpg | A postcard with glitter glued on: University of Michigan coed... | CC BY-SA 2.0 | S | GT |
| 6 | glue-lettering__castle-gateway-postcard-glitter-highlights__flickr.jpg | Vintage Postcard PPC, Glitter - Nottingham Castle Gateway | PDM 1.0 | S | MO |
| 7 | strays__classroom-card-blue-glitter-patch-and-strays__flickr.jpg | Project 365 #95: Watch Me Sparkle | CC BY 2.0 | P | GT |
| 8 | glue-craft__child-lapbook-cover-glitter-glue-patches__flickr.jpg | Front Cover - D | CC BY 2.0 | P | GT |
| 9 | glue-craft__splattered-glitter-and-glue-snowman-card__flickr.jpg | Christmas Snowman | CC BY 2.0 | P | GT |
| 10 | glue-craft__snowman-card-superfine-glitter-in-paste-detail__flickr.jpg | Snowman card detail | CC BY 2.0 | P | GT |
| 11 | glue-craft__angel-decoration-glitter-on-glue-edge-and-gems__flickr.jpg | Detail of an angel decoration I made | CC BY-SA 2.0 | P | MO |
| 12 | glue-craft__glitter-collar-chunky-and-fine-coverage-edge__flickr.jpg | DIY Glitter Shirt | CC BY-SA 2.0 | P | MO |
| 13 | glue-craft__glitter-glue-dots-on-painted-paper__flickr.jpg | Purple Glitter Spots | CC BY 2.0 | P | GT |
| 14 | strays__shaped-chunky-glitter-scattered-on-floor__flickr.jpg | Glitter: It's everywhere | CC BY-SA 2.0 | P | MO |
| 15 | strays__gold-glitter-on-table-around-paper-snowflake__flickr.jpg | Snowflake Factory | CC BY-SA 2.0 | P | MO |
| 16 | strays__blue-hex-glitter-scattered-shallow-focus__flickr.jpg | glitter | CC BY 2.0 | P | MO |
| 17 | strays__mixed-glitter-clinging-to-palm__flickr.jpg | glitter in the air | CC BY 2.0 | P | MO |
| 18 | pour__three-colour-glitter-piles-spilled__flickr.jpg | Explored: holiday craft | CC BY 2.0 | P | GT |
| 19 | pour__purple-glitter-spilled-from-jar__flickr.jpg | love in glitter | CC BY-SA 2.0 | P | MO |
| 20 | pour__gold-glitter-poured-from-jar__flickr.jpg | Sprinkling Gold Glitter Stock Photo Wallpaper 2021 | CC0 1.0 | P | MO |
| 21 | flakes__purple-hex-glitter-bed-macro__flickr.jpg | Purple Glitter 2 | CC0 1.0 | P | GT |
| 22 | flakes__gold-bauble-chunky-and-fine-glitter__flickr.jpg | ju-Glitter Christmas Decoration Close Up | CC0 1.0 | P | GT |
| 23 | holographic__gold-holographic-glitter-gift-bag-macro__flickr.jpg | Gift Bag Glitterati, 2 | CC BY 2.0 | P | MO |
| 24 | holographic__rainbow-glitter-soft-focus-macro__flickr.jpg | Rainbow Glitter in Soft Focus | CC BY 4.0 | P | MO |
| 25 | holographic__holographic-glitter-sheet-on-outlet-cover__flickr.jpg | plug this glittery | CC BY-SA 2.0 | P | MO |

P = photo, S = scan.
