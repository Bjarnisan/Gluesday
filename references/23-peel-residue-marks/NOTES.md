# 23 - Peel and residue marks (what lifting or moving a glued piece leaves behind)

34 images: 24 ground-truth and 10 mood-only. **All 34 are real captures: 17 photos and 17 scans.** None is a render, AI image or digital composite. One digital composite was found and rejected, and three more images were removed in verification (see the audit log).

Purpose: reference for a "marks remain" editing mode, where taking a piece off or sliding it leaves residue, ghosts, fibre tears and dents on the sheet and on the piece's back. It complements 06 (glue), 07 (tapes) and 17 (wear); see section 2 for the useful photos already in those folders, which are not duplicated here.

- **Ground-truth** means a real photo or scan in which the marked material is paper or card: the base itself, or a paper face layer whose own tear is the subject. Calibrate colour, contrast and texture only on these.
- **Mood-only** means real photos of the same mechanism on non-paper bases (paint, metal, glass, plastic), process shots, small files, or material that cannot be identified. Use them for shape and pattern only, never for colour or contrast.

Sources and licences (only CC0, CC BY, CC BY-SA and public domain were accepted; no NC, ND or Unsplash):

| Licence | n |
|---|---|
| CC BY 2.0 | 18 |
| CC BY-SA 2.0 | 7 |
| Public Domain Mark 1.0 (Flickr) | 3 |
| CC BY-SA 4.0 | 2 |
| CC BY 4.0 | 1 |
| CC BY-SA 3.0 | 1 |
| Public domain (Flickr Commons, "no known copyright restrictions", Smithsonian) | 1 |
| Public domain (Wikimedia Commons, PD-ineligible faithful scan) | 1 |

30 images come from Flickr and 4 from Wikimedia Commons. Flickr files are the 1024 px ("_b") size, except one 800 px file where nothing larger is offered. Commons files are standard thumbnails (500, 960, 1280 or 3840 px wide) of larger originals. Each manifest entry gives the exact image URL, author and source page. The images themselves are gitignored. The notes and manifest are tracked.

**Scale convention** (same as folder 17): an A6 card, 148x105 mm, rendered at 1500 px is about 0.1 mm/px. Each description gives an approximate mm/px from a known object size: a US postcard is 140x89 mm, a carte-de-visite mount 64x100 mm, a revenue stamp about 20x25 mm, a postage stamp about 22x27 mm, and the two Boston Public Library costume boards 470x290 mm (from the holder's record). "(est.)" marks an estimate and "probe" marks a value I measured on the file. Every description ends with the folder-17 measurement block: light-tone mean, dark-tone mean, luma mean and SD at 400 px, and native fine-grain SD.

## Audit log

- **Searched:** Flickr public search pages with a licence filter for CC BY, CC BY-SA, CC0, PDM and "no known restrictions". Queries included glue residue, sticker residue, peeled sticker, label removed, torn label, tape marks, masking tape stain, glue stick, dried glue, glue smear, foam tape, glue dots, pop dots, scrapbook in progress, album page, photo removed from album, missing photo album, postcard back, CDV back, tax stamp, stamp hinge, dented or indented paper, and others. I also searched user-specific streams, for example the "Richard" CDV set and the Quinn Daedal texture sets. Wikimedia Commons was searched through the API (full-text search plus the categories *Stamp hinges*, *Damaged stickers* and *Reverses of photographs*), and Europeana through its open-reuse API. In total about 3,000 candidates were gathered; every one was viewed on a contact sheet and about 150 were opened at preview size. All of them were deduplicated against the 1,115 entries in folders 01-21.
- **Blocked:** Openverse returned 429 for the whole session. Wikimedia's image hosts throttled hard (429 with retry-after 600 s), and non-standard thumbnail widths such as 1600 px returned HTTP 400. Standard widths (500, 960, 1280, 3840) on `thumb.wikimedia.org` worked with 5-10 s spacing between requests.
- **Checks:** each file starts with the JPEG signature FF D8 FF, is 15 KB-8 MB and decodes in System.Drawing. I viewed every file whole and as native-resolution crops of the marks. File names were corrected where the full view showed something different from the thumbnail: the "torn album strip" postcard is really a torn-off stamp corner, and the "tape ghost" postcard still has its hinge attached.
- **Rejected:** "Taped Paper Scrap" (the uploader says the tape was added in Photoshop, so it is a composite). "ヒンジ割れ.JPG", found in the *Stamp hinges* category, shows a cracked hinge on a game console, not a stamp; it was downloaded, checked and deleted. Many "glue" hits were models, toys or wood. NC- and ND-licensed images were skipped, including several good ones.
- **Not found** (gaps; nothing openly licensed and real turned up):
  - wet glue smeared by sliding a piece across paper;
  - foam-pad leftovers on card after a mounted piece is pulled off;
  - a repositioned scrapbook piece showing both old and new positions;
  - tacky residue that has collected dust;
  - glue-stick or PVA residue in a fresh craft setting, after peeling paper off paper;
  - a pressure dent or deboss outline, with no colour change, left where a piece sat (the one candidate turned out to be corner slits; see Verification below).

  The nearest stand-ins are listed in sections 2 and 4.
- **Verification (2026-12-18, separate pass):**
  - **Checked for all 37 original files:**
    - each file was viewed whole and as crops;
    - each image_url was downloaded again and its SHA-256 matched the file on disk (37 of 37);
    - each Flickr licence was read from the photo page and from oEmbed;
    - each Commons licence, author and categories were read from the API;
    - there are no duplicates by URL, photo id or hash in any other folder, 01-22.
  - **Licences:** every licence matched its source. One author and licence label was corrected: `stamp-hinge__hinge-remnant-on-stamp-back` is a PD-ineligible scan by Stan Shebs, not an anonymous release.
  - **Removed (3), now in the session scratchpad `markdesign/refs-verify/removed/`:**
    - `photo-corner-ghost__album-mount-corner-outlines-and-dents`: the corner lines are through-cut corner slits of a slit mount, with pencil guide marks, not pressure dents. The holder records the sheet as a page of notes, so it shows no removal mark.
    - `sticker-tear__damaged-street-sticker-face-torn`: the main subject is a third party's character artwork, which the photo licence cannot cover. The photo is also blurry and repeats another image here.
    - `glue-dots__clear-glue-dot-domes-on-chipboard`: it carries a visible watermark for a website other than the uploader's own. It also shows no mark.
  - **Renamed (1):** `album-remnant__snapshot-corners-glue-stain-skinned-emulsion` is now `tape-ghost__snapshot-corners-tape-stain-skinned-surface`. The museum's caption says the corner stains are tape residue.
  - **Descriptions corrected:**
    - BPL costume boards: they are 470x290 mm, not 108x165 mm, so the mark sizes are about 2.9 times larger than first stated.
    - Black-album postcard: its streaks follow the brush strokes of the paste.
    - Kraft sticker: the kraft is not corrugated board.
    - Glue-dab bleed-through: the stains are about 28-38 mm, and the base is clipped white.
    - Others: the Cambridge clipping's date, a hedge on the glassine-hinge show-through, and a hedge on the macro label's object type.

## 1. What the measurements say (ground-truth only)

**Glue and tape ghosts on uncoated paper are a warm multiply, not a grey one.** Probe means, mark against bare base nearby, as a per-channel factor (mark / base):

| Mark (file) | R | G | B | Note |
|---|---|---|---|---|
| Revenue-stamp ghost, dark tide-line rim (stamp-ghost ... dark-tideline) | 0.83 | 0.72 | 0.61 | rim 1-2 mm wide |
| same ghost, interior | 0.93 | 0.85 | 0.72 | paler centre |
| crisp even ghost (... crisp-perforated) | 0.83 | 0.79 | 0.65 | no tide-line |
| tilted ghost (... tilted-yellow) | 0.91 | 0.87 | 0.75 | |
| pale diffuse ghost (... pale-diffuse) | 0.93 | 0.88 | 0.72 | |
| scraped ghost (... rectangle-ghost-fibre-scuff) | 0.95 | 0.89 | 0.81 | plus scuff streaks |
| corner tape stain on photo print (tape-ghost ... snapshot) | 0.89 | 0.85 | 0.75 | tape residue per the holder, coated base |
| yellowed hinge or tape still attached (hinge-remnant ...) | 0.93 | 0.89 | 0.79 | translucent, print shows through |
| glassine hinge remnant on stamp back (stamp-hinge ... remnant) | 0.88 | 0.83 | 0.66 | |
| torn album strip left on card (album-remnant ... top-edge) | 0.89 | 0.81 | 0.77 | this is foreign paper, not a stain |
| masking-tape stain on painted wall (mood-only) | 0.93 | 0.92 | 0.83 | for comparison: much less yellow on paint |

- **Blue always drops most.** Across the paper marks, blue loss is 1.5-3 times red loss, so the ghost reads as yellow-tan. These are all decades-old marks. A mark made in the app should start far weaker and closer to neutral, since fresh glue stick and PVA dry nearly clear on paper. That is my inference, not a measurement: think about 0.97-0.99 with only a slight warm tilt, and age it toward the table above.
- **Outline fidelity:** every stamp ghost keeps the piece's exact outline and rotation, perforation teeth included. A tide-line, darker at the rim than inside, appears where water-based glue dried from the edge in. A ghost with no tide-line is uniform. Ghost edges are sharp at about 0.1 mm/px; they are not blurred.
- **Texture:** glue ghosts barely change the paper's fine grain, which stays at fine-grain SD 26-36 on the CDV mounts. Scraping or abrasion pushes it to about 39 (... rectangle-ghost-fibre-scuff). No real reference for a purely mechanical dent remains in this folder (the candidate was removed in verification), so any dent mark is unmeasured.

**Fibre tears go lighter, not darker.** Wherever paper split inside itself, the exposed layer is whiter, matte and fuzzy:
- the label islands on wood;
- the white back-fibres over kraft;
- the fuzzy tear margin on the postcard, 0.5-1.5 mm wide;
- the white flakes on the snapshot corner, where tape came away;
- the thinned stamp paper in stamp-hinge ... folded, where the colour printed on the other side shows through.

On a coloured or printed sheet, a skinned patch means lower saturation, higher lightness, raised fibre whiskers 0.5-2 mm long at the edges, and printed ink partly gone. On a dark sheet, as on the black album page, the piece's back carries dark fibre islands and horizontal streaks 5-20 mm long that follow the paste's brush strokes, and the sheet shows the matching pale patches. The fibres stay where the glue was.

## 2. Useful photos already in other folders (listed, not copied)

| Folder / file | What it adds for peel and residue marks |
|---|---|
| 07-tapes-fasteners/clear-tape__removal-skinned-paper-damage__europeana.webp | Tape removal that skinned the paper surface off a label (CC BY 4.0); a real fibre-tear ghost |
| 07-tapes-fasteners/foam-tape__black-foam-and-double-sided-liner-peeled__commons.jpg | Black foam pad and double-sided liner: closest stand-in for foam-pad leftovers |
| 07-tapes-fasteners/masking-tape__peeling-from-painted-canvas__commons.jpg | Masking tape mid-peel, with lift angle and edge |
| 07-tapes-fasteners/staples__bulletin-board-torn-paper-and-tape__commons.jpg | Torn paper corners left under staples and tape after notices were pulled |
| 07-tapes-fasteners/scrapbook__victorian-pasted-papers-and-string__commons.jpg | Pasted scrapbook layers, lifted edges |
| 07-tapes-fasteners/clear-tape__yellowed-tape-on-1897-photo__europeana.jpg | Aged clear tape on a photo: the yellow-brown end state |
| 07-tapes-fasteners/clear-tape__aged-silvered-on-lacquer-album__europeana.jpg | Silvered, dried-out tape on an album page |
| 07-tapes-fasteners/clear-tape__dispenser-serrated-blade-macro-residue__commons.jpg | Adhesive residue build-up, macro |
| 07-tapes-fasteners/clear-tape__glossy-roll-trapped-hairs-dust__commons.jpg | Dust and hairs trapped in tacky adhesive: the best stand-in for "tacky residue with dust" |
| 17-paper-wear-deformation/tape-residue__sticker-remains-torn-fibres__flickr.jpg | Sticker remains with torn fibres on paper (CC BY 2.0) |
| 17-paper-wear-deformation/tape-residue__yellowed-tape-on-1991-letterhead__flickr.jpg | Yellowed tape on letterhead (NC, kept in 17 only) |
| 17-paper-wear-deformation/tape-residue__water-stained-sign-yellowed-masking-tape__flickr.jpg | Masking tape plus water stain on a paper sign |
| 17-paper-wear-deformation/dust__lint-and-dust-on-black-textured-card__flickr.jpg | Lint and dust on dark card, for dust caught in residue |
| 17-paper-wear-deformation/stain__grease-translucency-paper-towel__flickr.jpg | Translucency from an oily or wet stain, as with wet glue darkening thin paper |
| 06-glue-adhesives/glue-stick__damp-translucent-glue-band-folded-paper__commons.jpg | Damp glue-stick band going translucent: the wet stage of a glue-stick mark |
| 06-glue-adhesives/glue-stick__elmers-stick-crumb-satin-sheen-green-paper__commons.jpg | Glue-stick crumbs and satin sheen on coloured paper: dried glue-stick residue |
| 06-glue-adhesives/pva__wet-white-blob-brush-magazine-letters__commons.jpg | Wet white PVA blob and brush: the wet-smear starting point |
| 06-glue-adhesives/clear-glue__dried-film-microbubbles-white-smears__commons.jpg | Dried clear-glue film with microbubbles and white smears: dried smear residue |
| 06-glue-adhesives/wheatpaste__torn-poster-layers-paste-residue__unsplash.jpg, ...white-tear-cores-closeup__unsplash.jpg | Paste residue and white tear cores in torn poster layers (Unsplash licence, kept in 06 only) |
| 06-glue-adhesives/lifted-edges__*.jpg (6 files) | Lifted and curled edges of glued pieces, the state just before removal |
| 06-glue-adhesives/kids-collage__child-squeezing-white-glue-blob-blue-paper__unsplash.jpg | Too much white glue on paper: the source of smears |
| 03-torn-edges/cardstock-layers__honeycomb-board-liner-delamination__unsplash.jpg | Ply split in board: the fibre-tear zone in section |
| 08-paper-types/corrugated__torn-liner-exposed-flutes__commons.jpg | Liner torn off corrugated board: a deep tear-away on board |
| 11-cutout-lettering/torn__torn-poster-letters-macro-fibres__flickr.jpg | Macro of fibre whiskers on torn printed paper |
| 13-ui-paper-craft/texture__torn-poster-layers__commons.jpg | Layered torn-poster remnants |
| 13-ui-paper-craft/tape-deco__masking-tape-peeling-lift__commons.jpg | Masking tape lifting from paper |

## 3. What each new photo teaches

**Piece backs and remnants left behind (on paper or card)**
- `album-remnant__postcard-back-covered-in-black-album-paper-fibres` is the key image for **the back of a peeled piece**. The dark album paper comes off with the piece as feathered islands and streaks that follow the paste's brush strokes. The yellowed, brush-marked paste footprint is visible, and the cream card shows through in small skinned windows.
- `album-remnant__card-verso-torn-band-top-edge` and `...torn-band-glue-spot-swatches`: on 470x290 mm boards, a strip of foreign paper 12-20 mm deep stays glued along one edge, with a ragged lower edge and lighter skinned spots. A removed cloth sample leaves a **glossy, paler, slightly raised dried-glue spot** about 7x9 mm with fibres in it.
- `tape-ghost__snapshot-corners-tape-stain-skinned-surface`: a piece taped only at its corners (tape, per the holder). The corners have amber stains; at one, the surface layer was ripped into white flakes. On coated paper the flake edges are sharper.
- `hinge-remnant__postcard-back-yellowed-translucent-hinge`: a remnant still attached is translucent and warm, with print showing through. It is not opaque.
- `tear-away__postcard-back-stamp-corner-torn-off`: the "bite" case. The base itself tears, with a white fuzzy margin 0.5-1.5 mm wide where the plies split.
- `stamp-hinge__hinge-remnant-on-stamp-back` and `stamp-hinge__folded-glassine-hinges`: semi-transparent glassine remnants. A torn-off hinge **thins** the base until the other side's colour shows through.

**Ghosts where a piece sat**
- The six `stamp-ghost__cdv-back-*` files form a graded set on one paper type: crisp even ghost, dark tide-line, pale diffuse, tilted, scraped with fibre scuffs, and ghost beside foxing. Use them to tune a "mark strength" range and to keep marks distinct from age spots: glue ghosts keep the piece's outline, while foxing is round and scattered.
- No real **pressure dent** reference remains, so the "something sat here" mark for pieces that were never glued is unmeasured.
- `glue-bleed__glue-dab-stains-bleeding-through-mount-back`: three oval dabs, 28-38 mm across, that soaked through uncoated paper, soft-edged with no tide-line. Use it for their shape only: the base is clipped white. This is what dabs under a piece look like from the far side or after lifting.
- `glue-bleed__glue-stains-in-front-of-mounted-print`: glue that went past a piece's edge and dried on the base as streaks plus a scatter of fine droplets. It is the nearest real reference for a smear.

**Scrapbook context**
- `scrapbook-paste__clippings-glue-showing-through-newsprint`: paste darkening and translucency in thin newsprint, wavy lifted edges, uneven ageing around glued areas.
- `scrapbook-paste__clipping-on-black-page-lifted-corners`: a light clipping on a black page, the "before" for the black-fibre piece back.

**Paper's own tear when a label or sticker is pulled**
- `label-tear__paper-label-torn-off-wood-white-islands`: the label splits inside itself. The bottom ply stays as white matte islands that keep the soaked-in ink.
- `label-tear__delaminated-torn-label-layers-macro`: fibre whiskers at macro scale, and mirrored print on the underside of a peeled ply.
- `sticker-tear__white-face-layer-remnants-over-kraft`: on a flat kraft base, removal leaves white fibre patches from the sticker's back.
- `sticker-tear__price-sticker-torn-on-coated-book-cover`: on a **coated** base, the sticker's paper gives way and the coated base stays clean.
- `sticker-tear__paper-sticker-remnant-on-blue-metal`: a thin, cloudy fibre-and-adhesive skin that keeps scratch strokes.
- `poster-tear__torn-poster-remnants-and-tape-on-pole`: taped paper torn off. Tape and paper fringe stay behind, with curled flakes still half attached.

**Mood-only (shape and pattern references)**
- `adhesive-ghost__removed-sticker-grey-adhesive-pattern`: pressure-sensitive adhesive splitting into islands, voids and peel-direction streaks. The best pattern for foam-pad, double-sided-tape or glue-dot leftovers.
- `adhesive-ghost__removed-sticker-outline-on-sign`: a patchy interior inside an exact outline.
- `adhesive-ghost__sticker-paper-scraps-on-glass` and `adhesive-ghost__label-glue-residue-on-plastic`: scrape streaks, and thick tacky adhesive rolled into ridges.
- `adhesive-ghost__sticker-residue-islands-on-railing`: a weathering crack network. It is the counter-example: removal does not look like this.
- `glue-residue__dried-glue-bead-relief-raking-light`: the 3D form of dried PVA beads, with rounded glossy rims. Use it for a normal or height map of glue lines.
- `glue-residue__glue-bead-ghost-on-wall`: the looping pattern of hand-applied glue.
- `tape-ghost__masking-tape-stain-frame-on-painted-wall`: a four-strip "tape frame" ghost with partial tape transfer.
- `glue-stick__applying-stick-wet-film-on-paper`: process and scale for a craft glue stick.
- `sticker-tear__print-layer-skinned-off-peeled-sticker`: a skinned print layer and a half-peeled, curling flap. The material is uncertain, and the sticker art is a third party's.

## 4. Cue table: mark type against glue, wet or dry, and base

| Mark type | Glue or fixing | Wet or dry when moved | Base: uncoated (copy, kraft, card, newsprint) | Base: coated (gloss print, photo paper, book cover) | Best references |
|---|---|---|---|---|---|
| Glue ghost (outline stain) | water-based gum, paste, dextrin, PVA | dry (aged) | warm yellow-tan multiply, B < G < R (table, section 1). Sharp outline; tide-line if the glue dried from the edge | weaker, sits on top. Seen only as a gloss or sheen change (inference; no real coated example found) | stamp-ghost x6, glue-bleed dab stains |
| Tide-line rim | water-based glue | dried in place | rim darker than the inside (0.83/0.72/0.61 against 0.93/0.85/0.72) | n/a | stamp-ghost ... dark-tideline |
| Soak-through, translucency | paste, wet PVA, glue stick when damp | wet | thin paper goes darker and translucent; shows through to the back | little soak-in | scrapbook-paste newsprint; 06 glue-stick damp band; 17 grease translucency |
| Smear past the edge | PVA, paste | wet, slid | streaks along the slide direction plus fine droplets; dries slightly glossy, then yellows | glossy film on top, easy to see in a highlight | glue-bleed ... front strip; 06 pva wet blob; 06 clear-glue dried film |
| Dried glue bead or spot | PVA, gum | dry | raised, rounded, glossy, slightly paler; fibres from the lost piece stuck in it | same, more prominent | album-remnant ... glue-spot swatches; glue-residue bead relief (mood) |
| Fibre tear, skinned patch | any strong glue: PVA, paste, permanent sticker adhesive | dry (fully bonded) | the base tears: white, matte, fuzzy patch, ink partly lost, whiskers 0.5-2 mm | the base resists, so the piece's paper tears instead, or a thin layer of coating or emulsion flakes off with sharp edges | label-tear x2, sticker-tear kraft, tear-away postcard, tape-ghost snapshot, 07 tape skinned label |
| Remnant of the piece left behind | strong glue, tape, hinge | dry | islands or strips of the piece's own paper stay on the base, with ragged edges | same, but cleaner edges | album-remnant black album, card-verso bands, poster-tear, stamp-hinge |
| Piece's back carries the base | strong glue on a weaker base | dry | the piece's back shows the base's fibres and colour as islands and drag streaks | rarely, because coated bases hold together | album-remnant black album (key) |
| Translucent remnant still attached | tape, glassine hinge, gummed paper | dry, aged | warm, translucent, print shows through, crisp edge | same | hinge-remnant postcard, stamp-hinge x2, 07 clear tape aged |
| Pressure-sensitive patterns (islands, voids, streaks) | foam pads, double-sided tape, glue dots, stickers | tacky (never dries) | grey or clear residue islands with stringy edges, streaks along the peel direction; picks up dust | same, more visible gloss | adhesive-ghost grey pattern (mood); 07 foam tape; 07 tape with dust and hairs |
| Tape frame or corner tape | masking or clear tape at the edges or corners | dry, aged | strip- or corner-shaped stains of tape width, partial tape transfer, darker where strips overlapped | amber corner stains, surface skinned where the tape was pulled | tape-ghost wall (mood); tape-ghost snapshot; 17 masking tape sign |
| Dent or deboss only | none (photo corners, pressure, tucked pieces) | n/a | expected: light and dark line pair at the piece's outline or corners, no colour shift (inference; no real reference) | expected: a gloss break | none in this folder (gap) |
| Scrape or abrasion | any residue scraped off | dry | short parallel streaks, fibre grain roughened (fine-grain SD rises about 30-50%) | scratches in the coating | stamp-ghost ... fibre-scuff; adhesive-ghost scraps on glass (mood) |

**Reading the table for the two editing modes.** This is a suggestion from the references, not a decision.
- Standard mode leaves nothing.
- Marks-remain mode should pick the mark from glue type, wet or dry state, and base coating. While the glue is still wet, moving a piece gives a smear or soak-through. Once dry, lifting a piece gives a ghost plus a chance of fibre tear on uncoated bases, with the tear on the piece's back if the base is weaker. Pressure-sensitive fixings give residue islands that collect dust. Unglued pieces give dents only.
- Every mark keeps the piece's exact outline and rotation (stamp-ghost ... tilted).

## Index

P/S = photo or scan; GT/MO = ground-truth or mood-only.

| # | file | title | licence | P/S | GT/MO |
|---|---|---|---|---|---|
| 1 | album-remnant__postcard-back-covered-in-black-album-paper-fibres__flickr.jpg | Back, Baltimore Postcard | PDM 1.0 | S | GT |
| 2 | tear-away__postcard-back-stamp-corner-torn-off__flickr.jpg | BNSC-11, Postcard Back | PDM 1.0 | S | GT |
| 3 | hinge-remnant__postcard-back-yellowed-translucent-hinge__flickr.jpg | Back, "Lexington Market, Baltimore, MD." Postcard | PDM 1.0 | S | GT |
| 4 | tape-ghost__snapshot-corners-tape-stain-skinned-surface__flickr.jpg | NMNW 2009_033_098 | CC BY 2.0 | S | GT |
| 5 | album-remnant__card-verso-torn-band-glue-spot-swatches__flickr.jpg | Jana [verso] | CC BY 2.0 | S | GT |
| 6 | album-remnant__card-verso-torn-band-top-edge__flickr.jpg | Gavino [verso] | CC BY 2.0 | S | GT |
| 7 | scrapbook-paste__clippings-glue-showing-through-newsprint__flickr.jpg | Newspaper clippings: "Tom, 12, Turtle Collector"; "Argentine Artist Teaches Poor" | PD (no known restrictions) | S | GT |
| 8 | scrapbook-paste__clipping-on-black-page-lifted-corners__flickr.jpg | Justin McCarthy scrapbook page #30 | CC BY 2.0 | S | GT |
| 9 | stamp-ghost__cdv-back-dark-tideline-perforation-outline__flickr.jpg | 12 CDV back | CC BY 2.0 | S | GT |
| 10 | stamp-ghost__cdv-back-crisp-perforated-glue-ghost__flickr.jpg | 6 CDV back | CC BY 2.0 | S | GT |
| 11 | stamp-ghost__cdv-back-pale-diffuse-glue-ghost__flickr.jpg | 8 CDV back | CC BY 2.0 | S | GT |
| 12 | stamp-ghost__cdv-back-ghost-with-foxing__flickr.jpg | 16 CDV back | CC BY 2.0 | S | GT |
| 13 | stamp-ghost__cdv-back-rectangle-ghost-fibre-scuff__flickr.jpg | 17 CDV back - Civil War Sailor from NJ 2 of 4 | CC BY 2.0 | S | GT |
| 14 | stamp-ghost__cdv-back-tilted-yellow-ghost__flickr.jpg | 15 CDV back | CC BY 2.0 | S | GT |
| 15 | label-tear__paper-label-torn-off-wood-white-islands__flickr.jpg | Old Label | CC BY 2.0 | P | GT |
| 16 | label-tear__delaminated-torn-label-layers-macro__flickr.jpg | Torn and upside-down | CC BY-SA 2.0 | P | GT |
| 17 | sticker-tear__white-face-layer-remnants-over-kraft__flickr.jpg | Sticker Remnants | CC BY 2.0 | P | GT |
| 18 | sticker-tear__price-sticker-torn-on-coated-book-cover__flickr.jpg | 15th February 2022 | CC BY-SA 2.0 | P | GT |
| 19 | sticker-tear__paper-sticker-remnant-on-blue-metal__flickr.jpg | scribbly post | CC BY-SA 2.0 | P | GT |
| 20 | poster-tear__torn-poster-remnants-and-tape-on-pole__flickr.jpg | Lost upward facing dog | CC BY-SA 2.0 | P | GT |
| 21 | glue-bleed__glue-dab-stains-bleeding-through-mount-back__commons.jpg | Glue Damage D.D. Teoli Jr. A.C (2) | CC BY-SA 4.0 | S | GT |
| 22 | glue-bleed__glue-stains-in-front-of-mounted-print__commons.jpg | Glue Damage D.D. Teoli Jr. A.C. (1) | CC BY-SA 4.0 | S | GT |
| 23 | stamp-hinge__folded-glassine-hinges__commons.jpg | Stamp hinges | CC BY-SA 3.0 | P | GT |
| 24 | stamp-hinge__hinge-remnant-on-stamp-back__commons.jpg | Hinge remnant on stamp | Public domain (PD-ineligible scan) | S | GT |
| 25 | adhesive-ghost__removed-sticker-grey-adhesive-pattern__flickr.jpg | Art from removed sticker | CC BY-SA 2.0 | P | MO |
| 26 | adhesive-ghost__removed-sticker-outline-on-sign__flickr.jpg | Traces of cow | CC BY-SA 2.0 | P | MO |
| 27 | adhesive-ghost__sticker-residue-islands-on-railing__flickr.jpg | Sticker residue | CC BY 2.0 | P | MO |
| 28 | adhesive-ghost__sticker-paper-scraps-on-glass__flickr.jpg | Ltrain_sticker_residue | CC BY 2.0 | P | MO |
| 29 | adhesive-ghost__label-glue-residue-on-plastic__flickr.jpg | Formerly labeled | CC BY-SA 2.0 | P | MO |
| 30 | glue-residue__dried-glue-bead-relief-raking-light__flickr.jpg | Glue Residue Relief | CC BY 2.0 | P | MO |
| 31 | glue-residue__glue-bead-ghost-on-wall__flickr.jpg | Residue | CC BY 2.0 | P | MO |
| 32 | tape-ghost__masking-tape-stain-frame-on-painted-wall__flickr.jpg | Masking Tape is Bad for Walls | CC BY 2.0 | P | MO |
| 33 | glue-stick__applying-stick-wet-film-on-paper__flickr.jpg | Glue stick | CC BY 2.0 | P | MO |
| 34 | sticker-tear__print-layer-skinned-off-peeled-sticker__flickr.jpg | Torn Sticker Bad | CC BY 4.0 | P | MO |
