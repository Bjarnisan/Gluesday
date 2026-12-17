# 12 - Christmas paper craft motifs and handmade cards

Reference set for the paper cut-and-glue Christmas card editor. It covers:

- paper snowflakes and paper chains
- Froebel and Moravian stars, and garlands (pegged, punched-dot, linked-card, bunting)
- kids' construction-paper crafts, including slit lanterns
- handmade collage cards, layered papercut cards and pop-up cards (modern and Victorian stand-up)
- gift wrap, tags, ribbons and bows
- vintage scraps (Glanzbilder / Oblaten) and the albums they were glued into
- Danish woven hearts (julehjerter)
- silhouette and folk papercuts (Scherenschnitt, Polish wycinanki)
- tissue honeycomb
- cut-out photo collage

**Folder and contents**
- Folder: `C:\Source\ChristmasCardCreator\references\12-christmas-paper-crafts`
- **63 images**, all valid JPEGs and all viewed. Every image has an entry in `manifest.json` with source page, image URL, license and author.
- Measurements marked "obs." are estimates read from the photos. Unmarked numbers come from the craft literature and the tutorials listed in section 5.

**Licenses**
- The folder mixes Public Domain / CC0 / PDM, CC BY, CC BY-SA, and many Flickr CC BY-NC / NC-SA / NC-ND images.
- **Treat NC and ND images as internal visual reference only.** Do not ship them as app assets or derive textures from them. Section 3.10 lists what is safe to ship.

## 0. Audit log (quality pass, 2026-12-17)

**Verification:** all 47 original files were checked (magic bytes FFD8, 15 KB to 2.4 MB, 683 to 1920 px on the long side) and viewed.

**Removed (2):**
- `julehjerte__christmas-hearts__commons.jpg`: blurry and noisy with a heavy yellow cast. Curved-slit and foil hearts are already covered by `julehjerte__red-green-construction-paper` and `julehjerte__textured-red-silver`.
- `snowflake__handmade-snowflakes-window__commons.jpg`: a heavy Instagram-style filter makes its colour and translucency unreliable.

**Corrected manifest descriptions:**
- `chain__macro-printed-link`: these links have colour on both faces, not a white back.
- `moravian__herrnhuter-stern-half-done`: the material is pale yellow, not cream.
- `julehjerte__hca-copy-yellow-green`: the weave is a coarse 4-5 strip checker.
- `julehjerte__munch-children-1877`: about 13-15 strips, not 12.

**License flags added:**
- `vintage__angel-sisters-scrap`: the sheet carries the Ernst Freihoff "ef" logo and a "ges. gesch." (legally protected) mark. It is a modern reprint, so the uploader's PDM tag is doubtful.
- `vintage__scrap-sheet-garland-pzb`: a 20th-century PZB sheet. The CC0 dedication comes from the scanner, so the status of the artwork itself is unverified.
- `popup__christmas-card-jo`: the card artwork is a commercial product.

**Thin subtopics filled with 18 new images:**
- 4 PD/CC files from Commons that the first pass could not fetch because of HTTP 429.
- 4 more Commons finds (Wellcome Victorian cards, a Scherenschnitt nativity, a pop-up card).
- 10 Flickr CC images.

**Rejected after viewing (not kept):**
- Watermarked: an Etsy "lucky star" garland.
- Digital composites: a Santa garland collage, a star mosaic and a Russian-style postcard.
- Off-topic: an iTunes gift card, fabric/bead crafts and photos centred on people (including identifiable children).
- Near-duplicates of existing images: a second katybird glitter card, a second pop-up prototype and an origami wreath.
- Too small: the Sockl & Nathan c1895 pop-up (311 px) and the Commons "Julehjerter" image (640 px). Both are now link-only.

**Source status during this audit:**
- Openverse anonymous API: timed out or rate-limited.
- Unsplash napi: HTTP 401.
- Met Museum API: HTTP 410 Gone.
- `upload.wikimedia.org` originals: HTTP 429. Workaround: request **standard thumbnail widths** from `thumb.wikimedia.org` (`/960px-`, `/1280px-`, `/1920px-`). Non-standard widths such as 799px return HTTP 400.

**Coverage after the audit:** every subtopic has at least 3 images except two:
- honeycomb-tissue has 1 dedicated image, plus the honeycomb base of `popup__victorian-standup-valentine-honeycomb`.
- ribbons-bows has 2 dedicated images, plus ribbons in 5 gift-wrap and tag images.

Sources for honeycomb ran dry on Commons and Flickr CC.

---

## 1. Visual characteristics per subtopic (quantitative)

### 1.1 Cut paper snowflakes
| Trait | Typical value |
|---|---|
| 6-point fold | Square, then diagonal (2 layers), then half (4 layers, 90 deg wedge), then thirds. Result: **30 deg unit wedge, 12 layers**, dihedral D6 symmetry |
| 8-point fold | Square, then diagonal, then halves. A 45 deg wedge with 8 layers gives D4 symmetry (cuts repeat 8x). One more fold gives a 22.5 deg wedge, 16 layers, D8 symmetry |
| 4-fold / square "snowflakes" | Kids often skip the trim, so the outline stays square (obs. pink square in `kids__cp-tree-hat-candycane`, square B/W design in `snowflake__8fold-creases-overcuts`) |
| Paper | Copy paper 75-90 gsm (most common). Origami or foil 60-70 gsm. Construction paper 100-115 gsm (hard to cut through 12 layers) |
| Minimum bridge width | Obs.: adult with scissors about 1.5-3 mm; kids 4-8 mm. Thin foil allows under 1 mm |
| Hole shapes | Triangles and diamonds (two straight cuts), circles and crescents (curved cuts), stars, hearts. "Straight cuts only" designs give faceted polygon holes (`snowflake__faceted-straight-cuts`) |
| Crease lines after unfolding | Visible on every mirror axis, alternating mountain/valley. Obs. relief 0.2-0.8 mm, readable as a light/dark line pair 1-2 mm wide in raking light. On the kid snowflake, 12 radial creases plus random wrinkles (`snowflake__ragged-kid-cut`) |
| Overcut slits | At concave inner corners, 1-3 mm long (obs. `snowflake__8fold-creases-overcuts`, at the V notches). About 0-10 % of corners for adults, 30-60 % for kids |
| Chewed holes (low skill) | Holes cut by poking the scissor tip in leave **small hanging flaps and torn tabs of 1-3 mm** on the hole rim. Holes are lumpy circles, not true arcs (obs. `snowflake__ragged-kid-cut`) |
| Layer shift | Layers slip while cutting, so symmetry breaks by 0.5-2 mm (adults) or 2-5 mm (kids). Bottom layers get blunter cuts |
| Rim | A trimmed arc or point. Kids leave chewed, ragged rims with 3-10 mm scallops of uneven depth |
| Foil snowflakes | Gold and silver foil laminated on paper. The cut edge shows a thin white paper core, and the surface has crinkle facets that flip between bright and dark (obs. `snowflake__assorted-snowflakes`) |
| Mounting | Window tape squares about 10-15 mm (darker when backlit), or a thread loop through a punched 5-6 mm hole |
| 3D strip snowflake | 6 squares, each slit into 3-4 concentric V cuts. Alternate strips are curled and stapled, then the 6 units are stapled together (`snowflake__giant-paper-snowflake`) |

### 1.2 Paper chains
| Trait | Typical value |
|---|---|
| Strip size | Classic 2.5 x 15 cm (1 x 6 in). Wider "chunky" strips 5 cm (2 in). Obs.: glossy strips about 2 cm; printed scrapbook strips 2-2.5 cm |
| Overlap | 1-2 cm, glued (stick or tape), or one staple (standard 26/6 staple, crown about 12 mm; obs. `chain__glossy-stapled-links`) |
| Loop | A 15 cm strip gives about 4.3-4.5 cm diameter. Loops become ovals when hanging, and each link is rotated about 90 deg to the previous one |
| Pitch | About 0.8-0.9 x the inner loop length, so about 4 cm per link for classic strips |
| Material cues | One-side-printed or coated paper shows a white back inside every loop and a 0.1 mm white core line on cut edges (`chain__tree-with-paper-chains`, magenta links in `chain__glossy-stapled-links`). Dyed-through or two-side-printed links have no white back (`chain__macro-printed-link`). Glossy links give sharp specular streaks |
| Low-skill chains | Width jitter +/-15-25 %, length jitter +/-10-20 %, mixed fasteners (tape, glue, staple), torn-looking edges (`chain__construction-paper-uneven`) |

### 1.3 Froebel star (Fröbelstern, German / Moravian woven star)
- **Strips:** four identical strips with width:length about **1:25-1:30**. Retail sizes are 15 mm x 45 cm (standard), 10 mm x 35 cm (mini) and 45 mm x 135 cm (XXL). Folding takes about 40 weave-and-fold steps and needs no glue.
- **Shape:** a centre square of 2w x 2w (w = strip width), **8 flat triangular prongs** around it and **8 rolled cone points**, 4 on each face. Obs. diameter is about 5-6 w.
- **Two-sided paper** shows both sides alternately, because each strip end is folded over (`froebel__patterned-paper-star`).
- **Finishes:**
  - Traditional: dipped in wax and sprinkled with glitter.
  - Foil: strong specular with dark facets (`froebel__red-foil-star`).
  - Embossed paper: a diamond emboss with obs. 1-2 mm cells that catch light on each curved cone (`froebel__embossed-white-star`).
  - Printed maps: the printed pattern is chopped up by the folds (`froebel__map-paper-stars`).

### 1.4 Moravian / Herrnhut star
- **Structure:** **25 points** on a rhombicuboctahedron core, 17 square-based and 8 triangle-based. The 18th square face is the mount, so some sources count 26.
- **Points:** cones are about 1.5-2.5x as long as their base edge. Each base has a flange with holes, and points are joined with brass split-pin paper fasteners (obs. heads about 4-5 mm, `moravian__herrnhuter-stern-half-done`).
- **Material and light:** translucent pale-yellow, white, red or cream material. When lit from inside the faces glow, and the flange seams and fastener slots read darker.
- **History:** the first paper stars date from the early 1800s (Niesky school, about 1821). The frameless, dismantlable star was patented in 1925.

### 1.5 Garlands
- **Pegged garlands:** cardstock shapes (160-250 gsm) about 8-12 cm, on two-tone baker's twine with 25-35 mm mini clothespins. The shapes have rounded, machine-smooth outlines (`garland__cardstock-stars-twine`).
- **Punched-dot garlands:** 15-20 mm punched circles sewn on thread at a 25-40 mm pitch. Dots twist, so some read as edge-on slivers. Mixed printed and plain papers (obs. `garland__punched-circles-folded-stars`).
- **Linked-card garland:** rectangles of linen-embossed cardstock joined by wire S-hooks through 8-10 mm punched holes. The holes have crisp rims, and the card glows slightly when backlit (`garland__linked-cardstock-wire-hooks`).
- **Book-page bunting:** pennants cut from yellowed book pages, triangles about 6-9 cm, with body text at random angles (`garland__book-page-bunting-pennants`).
- **Hanging:** the string sags as a catenary between fixing points with 5-15 % sag of the span. Each element rotates +/-5-15 deg in-plane and twists out of plane.
- **Vintage version:** die-cut chromolitho garland scraps (`vintage__scrap-sheet-garland-pzb`).

### 1.6 Kids' construction-paper crafts
| Trait | Typical value (obs.) |
|---|---|
| Paper | Groundwood construction paper about 100-115 gsm (heavyweight 72 lb is about 114 gsm). Matte with visible fibres, fades in light. Sulphite grades are smoother and fade-resistant |
| Palette | Saturated but chalky: red, kelly green, royal blue, purple, orange, pink, brown/kraft |
| Edges | Scissor wobble 0.5-2 mm amplitude over a 5-20 mm wavelength. Stair-step facets where the child re-gripped. Corners rounded or overcut |
| Trace lines | Pencil or marker outline often left on the piece, 0-2 mm from the cut. The black marker trace stays visible along parts of the edge (`kids__traced-handprint-reindeer-kraft`) |
| Layering | Freehand offset margins of 3-10 mm that are not uniform around the shape (`kids__layered-cp-tree-ornament`) |
| Decorations | Hole-punch confetti (6.35 mm, 1/4 in dots), glued paper circles 10-20 mm that are lumpy rather than round, marker faces, glitter (`kids__cp-tree-hat-candycane`) |
| Decorative scissors | Scallop pitch about 5-8 mm, pinking teeth about 3-5 mm (`kids__snowflake-on-scalloped-backing`) |
| Fringe cuts | Radial or parallel slits 3-8 mm apart with uneven depth (`kids__cp-snowflakes-fringe-ornaments`) |
| 3D | Curled strip loops glued onto flat shapes; spiral strips; slit lanterns with 10-15 mm strips bowed outward around a contrasting inner tube, with an overlapped glue seam (`kids__slit-paper-lanterns`) |
| Hanging | Punched hole near the top plus a thread, fishing-line or curling-ribbon loop |

### 1.7 Handmade collage cards
- **Card bases:** A6 (105 x 148 mm), 5 x 7 in, or square 13-15 cm, in 220-300 gsm card. Folds are scored and show a slight bulge at the spine.
- **Matting:** layered panels with 3-6 mm reveals (1/8 in, 1/4 in). Corners are square, rounded with a punch, or trimmed with a decorative corner punch (`card__tarjetas-navidad`). Many homemade cards use 1 or 2 mats of contrasting card (`card__homemade-christmas-cards`).
- **Strip collage:** vertical strips of patterned paper about 25-35 mm wide, laid edge to edge or slightly overlapping, with 0-2 mm gaps or overlaps and 0-1 deg skew. The bottom edge is cut with wave scissors, obs. wavelength about 15-25 mm (`card__striped-christmas-card`).
- **Fussy cut:** a printed or stamped image cut out with a 1-4 mm white margin, then raised on foam pads.
- **Cut silhouettes:** simple flat-colour animals cut from coloured paper and glued flat on a contrasting card. Edges are straight-faceted with small notches (pigs in `card__homemade-christmas-cards`). A sheep there is raised on foam pads and casts a soft offset shadow.
- **Embellishments:** pearl or epoxy dots 3-6 mm, glitter-glue edging 1-3 mm (`papercut__glitter-snowflakes-card`), 15 mm washi tape, buttons, twine.
- **Common materials:** book pages, music paper, script paper, magazine strips (`card__collage-strip-trees`; note that its triangles are clear acrylic tiles over paper strips, so they are thicker and more bevelled than paper would be).

### 1.8 Layered papercut and pop-up cards
- **Layer stacking:**
  - Flat-glued layers give almost no shadow (0.1-0.3 mm paper thickness).
  - Foam pads are 0.8 / 1.6 / 3.2 mm thick (craft pads usually 1-2 mm). Shadow offset and blur grow with pad height.
  - Large pieces need pads in the middle or they sag.
- **Clean layered cards:** adult or machine-cut layers have crisp edges and flat colour. Stamp-perforation scallops have obs. semicircle radius about 4-5 mm on a 12-14 mm pitch (`papercut__snowman-card`).
- **Window cut-outs:** a die-cut aperture in the top layer reveals a second printed layer about 0.5-1 mm behind it.
  - The aperture edge shows a thin light card-core line about 0.3-0.5 mm wide.
  - A small shadow falls on the under-layer along the aperture edge on the side away from the light (`papercut__vintage-diecut-window-valentine`).
- **Pop-up mechanisms:**
  - Parallel fold (step or box): two parallel cuts across the spine. The element stands at 90 deg when the card is open at 90 deg.
  - V-fold: a piece glued across the spine at an angle. It opens fully when the card is at 180 deg.
  - Commercial printed pop-ups have 3-6 parallel planes with white die-cut edges (`popup__christmas-card-jo`).
  - The all-white laser-cut architectural pop-up has 3-5 planes, sub-millimetre window cuts and gold foil accents. Its form reads entirely through shading (`popup__2013-xmas-card`).
  - Paper-engineer prototypes are white 250-300 gsm card with a snowflake cut on the spine fold (`popup__xmas-card-development`).
- **Victorian and Edwardian stand-up (pull-out) cards:**
  - 3-5 embossed chromolitho die-cut layers stand 1-3 cm apart.
  - Coloured tissue is set behind openings, and a fold-out **tissue honeycomb** puff sits at the base (`popup__victorian-standup-valentine-honeycomb`).
  - Christmas cards of 1880-1920 used the same construction. Sockl & Nathan pop-ups date from about 1895 (link only).

### 1.9 Gift wrap, tags, ribbons and bows
| Item | Typical value |
|---|---|
| Wrapping paper | 60-80 gsm typical, 90-140 gsm premium. About 95 gsm is roughly 100 um thick with about 90 % opacity. Coated one side (vivid, glossy) or uncoated (muted). Foil accents |
| Kraft paper | 70-120 gsm, brown with fibre speckle, sometimes ribbed. Takes stamps unevenly, with voids and halo (`giftwrap__kraft-beeba`) |
| Crumpled kraft | Pre-crumpled and re-flattened wrap shows an irregular polygonal facet network, facets obs. 5-30 mm, with bright ridge lines and darker valleys under raking light (`giftwrap__crumpled-kraft-twine`) |
| Wrapped-box cues | Sharp corner creases with a highlight line, diagonal end folds, tape strips 12-19 mm wide |
| Vintage print | 2-4 flat spot colours, slight misregistration of 0.2-1 mm, dot grounds, storage creases (`giftwrap__vintage-wrapping-paper`) |
| Tag shape | Shipping-tag shape with 45 deg clipped corners and a 5-6 mm hole, often with a reinforcing ring. Common sizes are about 4.5 x 9 cm to 6 x 12 cm. Pinked or deckle edges (`giftwrap__gold-bow-angel-card`) |
| Distressed tags | Ink-sponged edge bands. Brown/tea-stain bands 3-10 mm (`tag__primitive-gift-tags`). Coloured bands (olive, red, green) are obs. 2-5 mm with a hard outer edge and a soft inner fade; sponge-applied green has a softer 5-15 mm gradient (`tag__distressed-stamped-tags-inked-edges`, `tag__crumpled-inked-reindeer-tags`) |
| Crumpled tags | Crumpled then flattened cream paper gives a dense crease network at a 3-15 mm spacing. Ink catches on the ridges (`tag__crumpled-inked-reindeer-tags`) |
| Freehand tags | Marker or paint drawings cut out with an uneven 2-6 mm white margin. Negative cut-outs (gingerbread-man holes) in painted card (`tag__handmade-present-tags`) |
| Ribbons | Satin 6-25 mm with a **strongly anisotropic** sheen along its length; the sheen flips bright/dull at each twist (`bow__white-silk-ribbon-wrapping`). Organza and mesh are semi-transparent with metallic edge threads (`bow__brown-gold-ribbon`). Curling ribbon about 5 mm with tight helix curls of 5-15 mm radius. Baker's twine 1-2 mm, two-tone. Jute or burlap. Fuzzy cotton twine |
| Bows | Star "pull" bow from metallic ribbon with 12-20 loops. Hand-tied loop bows |

### 1.10 Vintage paper ornaments (scraps, Dresdens) and scrap albums
- **Scrap sheets (Glanzbilder, Oblaten, "scrap reliefs"):**
  - Chromolithographed and embossed (obs. relief about 0.2-0.5 mm), with a gloss varnish layer.
  - Motifs are held together by narrow white **tab bridges 1-3 mm wide**. The tabs carry the maker's name, the series number and "Printed in Germany".
  - Each motif keeps a 0.5-2 mm white die-cut margin, and small tab stubs remain on the outline when it is cut free.
  - Makers: Hildesheimer and Mamelok (about 1875-1890s); PZB and EF (Ernst Freihoff) in the 20th century.
  - Images: `vintage__angel-sisters-scrap`, `vintage__scrap-reliefs-children`, `vintage__scrap-sheet-garland-pzb`.
- **Glued into albums (obs. `vintage__oblaten-album-c1890`, `vintage__glanzbilder-album-1914`):**
  - Scraps sit slightly proud of the page with soft 1-2 mm shadows. The embossed parts (wings, hair) catch highlights.
  - Edges lift in places, and brownish glue tide-marks show around some scraps.
  - Pages are foxed and yellowed. One page corner is torn where a scrap was pulled off.
  - Underlying ledger rules and print show between scraps.
  - This is the closest real reference for the "vintage scrapbook" style.
- **Dresden ornaments:**
  - Made about 1870/1880-1910 by about 9-10 firms around Dresden and Leipzig.
  - Dampened cardboard was embossed, then covered with gold or silver foil and sometimes hand-painted.
  - Forms are "flats" (embossed on one side) or hollow 3D (two halves).
  - No freely licensed image was found, so this item is link-only.

### 1.11 Danish / Scandinavian woven paper hearts (julehjerter)
- **Construction:** two pieces of paper, each folded in half. Each is a rectangle of w x 1.5-2 w with a semicircular end, slit into **n strips**, and the two are woven at 90 deg.
  - n is 3 for beginners, 4 is common and 6-15 is advanced (the Munch heart of about 1877 has about 13-15).
- **Appearance:** hung point-down, the checker reads as diamonds rotated 45 deg. Strip width is w/n.
- **Colours and paper:** traditionally red/white, red/green, or H.C. Andersen's yellow/green. Glossy *glanspapir* was the traditional material (about 1910, in kindergartens).
- **Imperfections (obs.):**
  - Strip ends stick out 1-5 mm past the edge, unevenly; the Munch heart shows a comb of uneven stubs along both lower edges.
  - Lobes are not identical semicircles.
  - Woven cells differ in size by +/-10-20 %.
  - A small tear or nick at a strip end where it was forced through (`julehjerte__hca-copy-yellow-green`).
  - The double layer (4 paper thicknesses) shows at the edges.
- **Variants:** curved slits with circle and heart motifs (`julehjerte__red-green-construction-paper`, `julehjerte__textured-red-silver`), embossed and metallic strips, and cut-silhouette decorations glued on the lobes in the opposite colour (`julehjerte__munch-children-1877`).
- **Handle:** a 10-15 mm strip, sometimes two-tone, glued or stapled inside the lobes.

### 1.12 Photo collage with cut-out faces
- **Victorian photocollage and Disdéri mosaïques** (1860s-1870s; `collage__imperial-court-mosaic`, `collage__disderi-jambes-opera-mosaic`, `collage__madame-b-album-photocollage`):
  - Heads and figures are cut from albumen prints, sometimes pasted onto watercolour bodies or scenes. The butterfly page sets circular portrait cut-outs into painted wing eye-spots.
  - The cut follows the silhouette loosely, leaving a 0-2 mm halo of the original background.
  - Ovals, circles and arches are cut with templates.
  - Overlaps are stacked top to bottom, and figure scale varies by +/-20-40 %.
  - Sepia tone, foxing, card-mount wear.
- **Modern equivalent:** printed photos cut around the head with a 1-3 mm white or background halo, stuck onto drawn or printed bodies. No CC example of the modern version was found; it is link-only.

### 1.13 Silhouette and folk papercuts (Scherenschnitt, wycinanki)
Images: `papercut__nativity-silhouette-scherenschnitt` (PD, 19 x 28 cm at 1920 px, so about 0.1 mm per pixel), `papercut__wycinanki-folded-cuts-on-backing` and `papercut__wycinanki-layered-multicolour`.

- **Black silhouette paper is white-cored.** A **0.2-0.4 mm white line** shows along many cut edges, wider where the scissors were tilted. Rubbed areas show white fibres through the black surface (scuffs, pills).
- **Hand-scissor facets:** curves are made of straight segments 3-8 mm long, with tiny fibre tufts at sharp inner corners. Very thin parts (halo ring, staff) are about 1 mm wide and slightly wavy.
- **Glue on black paper** shows as **glossy streaks and smears**, especially on long thin pieces (the comet tail), because glue squeezed onto the top surface dries shiny.
- **Kurpie-style wycinanki:** one colour, folded 2-8x, cut freehand, glued onto a contrasting backing. Bridges are 2-5 mm, and thin glued paper wrinkles slightly.
- **Łowicz-style wycinanki:** multi-layer. Each upper layer is smaller, so a **1-3 mm rim** of the colour below shows. The paper is matte, dyed and glazed with fibre mottle. Petals are fringe-cut, and layer registration is slightly uneven.

### 1.14 Tissue honeycomb
Images: `honeycomb__tissue-honeycomb-ball-macro`, plus the base of `popup__victorian-standup-valentine-honeycomb`.

- **Structure:** a stack of tissue sheets (about 17-20 gsm) glued in alternating stripes, so the expanded block forms diamond cells.
- **Cells:** obs. 15-25 mm long at the equator of a ball, smaller toward the poles. The bonded seams read as lighter lines.
- **Light:** the tissue is very translucent with cloudy fibre density, so light passes through 2-4 layers before it reads as opaque colour.
- **Craft rule:** closer glue lines give more and smaller cells. Guides call for about 50 sheets for a 20 cm (8 in) ball.

---

## 2. Variation with skill level and material

| Skill (0 = young child, 10 = expert) | Cut path | Symmetry / alignment | Gluing | Visible artefacts |
|---|---|---|---|---|
| 0-2 | Wobble 1.5-3 mm, re-grip stair steps every 10-25 mm, ragged chewed rims, poked holes with hanging 1-3 mm flaps, torn segments | Snowflake layers shift 2-5 mm, so the result is clearly asymmetric. Woven hearts have skipped or doubled cells | Heavy glue stick with lumps, wet wrinkles, tape on top, staples anywhere | Trace lines left on, overcuts of 2-5 mm at 50 % of corners, fingerprints and smudges, uneven 3-10 mm offset margins |
| 3-5 | Wobble 0.5-1.5 mm, rounded corners, facets 8-15 mm on curves | Shift 1-2 mm. Chain widths +/-15 % | Visible glue edges, slight lifting corners | Overcuts at about 20 % of corners, uneven strip widths |
| 6-8 | Wobble 0.2-0.5 mm, mostly clean scissors, facets 3-8 mm on curves (obs. Nicolai silhouette) | Shift 0.5 mm | Clean, with occasional glue sheen or a shiny smear on dark paper | Rare overcuts, small fibre tufts at sharp corners, white core line 0.2-0.4 mm on cored papers |
| 9-10 (knife or die) | Under 0.1 mm wobble, crisp internal corners, 1 mm bridges and sub-mm windows possible | Exact | Foam pads, clean edges | Knife: slight burr or overcut at sharp corners. Die-cut: tab stubs and identical repeats |

Material dependence (rendering and cutting behaviour):
- **Copy paper 80 gsm:** thin; cuts through 8-12 layers; slightly translucent when backlit; crisp creases.
- **Construction paper 100-115 gsm:** matte with fibres. Cut edges fuzz and look torn at low skill. Fades in light. Resists multi-layer cutting, so kids' snowflakes made of it look chunky.
- **Black silhouette paper (white-cored):** a white core line at the cut, scuffs show white, and glue smears read as gloss.
- **Glossy one-side-coated paper (gift wrap, glanspapir):** specular 0.3-0.6, white back and white core, cracks white at sharp folds, easy to weave.
- **Foil (gold/silver):** mirror-like specular with crinkle normals. Edges are dark or show a thin white core. Shows every fingerprint and dent.
- **Kraft:** brown fibre speckle; absorbs stamp ink unevenly; crumples into a 5-30 mm facet network.
- **Book, music and map pages:** printed text continues across the cut shapes; off-white or yellowed; slightly translucent.
- **Cardstock 220-300 gsm:** very straight edges, visible edge thickness (0.25-0.35 mm), real shadows; scored folds bulge. Linen- or ribbed-embossed variants have a fine rib texture.
- **Tissue 17-20 gsm:** highly translucent; wrinkles easily; colour builds up with the number of layers.
- **Embossed or chromolitho scrap:** varnish gloss and an embossed relief normal map; white die-cut margin.
- **Photo paper (collage):** thick, with the white core visible at the cut edge; edges curl up 0.5-2 mm.

---

## 3. WebGL / procedural implementation hints

### 3.1 Cut edges (all styles)
- Represent each piece as a vector polygon. Rasterise it into a **signed distance field** texture (or compute the SDF in the shader) for edge effects.
- Displace the outline with 1D noise along arc length:
  - Low frequency (wobble): amplitude 0.2-3 mm by skill, wavelength 5-20 mm.
  - High frequency (fibre): amplitude 0.05-0.3 mm by paper type.
- For hand-scissor looks, **polygonise curves into straight facets** whose length depends on skill (3-8 mm at skill 6-8, 8-15 mm at skill 3-5). Then add "re-grip" discontinuities (small angle kinks) every N mm at low skill.
- Render a core band at the edge in the paper's core colour, 0.2-0.4 mm (2-4 px at 300 dpi). It is white for coated, printed or black silhouette stock and the same hue for dyed-through construction paper. Widen it on one side to mimic blade tilt.
- Add a fibre-fuzz alpha fringe for construction paper and torn edges, and occasional 0.3-1 mm fibre tufts at concave corners.

### 3.2 Snowflake fold-and-cut simulator
- **UI:** the user picks 6-point (30 deg wedge, 12 layers) or 8-point (22.5 deg, 16 layers; or 45 deg, 8 layers), then draws cuts or holes on the wedge or picks presets.
- **Boolean cuts:** do the boolean difference with a polygon clipper (Clipper2-js or polygon-clipping).
- **Per-layer perturbation:** give each layer copy a small random transform (translate 0 to a skill-dependent number of mm, rotate 0-1 deg) and an independent edge-noise seed before mirroring. This reproduces real asymmetry better than one perfect wedge mirrored 12 times.
- **Overcuts:** at concave vertices, add overcut slits (thin triangles 1-5 mm, probability by skill).
- **Low-skill holes:** for "poked" holes, leave 1-3 mm flaps attached along part of the rim.
- **Unfold animation:** hinge rotations along the mirror lines.
- **Crease normal map:** a ridge along each fold line with a Gaussian profile 1-2 mm wide and alternating sign (mountain/valley), plus faint radial wrinkles.

### 3.3 Paper chains and garlands (sticker or 2.5D)
- **Chain links:** generate bent ribbon meshes, or 2D sprites with alternating front, edge and back views, each rotated 90 deg from the last.
- **Variation:** jitter width, length and colour order. Draw the seam overlap as a darker 1-2 cm band with glue sheen, or as a staple decal.
- **Hanging:** use a catenary, y = a*cosh(x/a), with sag about 5-15 % of the span. Add random roll and twist per element. For punched-dot garlands, render some dots as thin edge-on ellipses.

### 3.4 Woven heart generator
- **Parameters:** n strips (2-15), straight or curved slits, two materials or colours, lobe radius jitter.
- **Weave:** use the weave parity (cell (i,j) is over if (i+j) mod 2 == 0) to set a micro-height and normal offset of about 0.1 mm per crossing.
- **Details:** add a small shadow at each crossing, protruding strip ends (1-5 mm, random), occasional end nicks, and an optional handle strip.
- **Curved variants:** the slit lines are arcs. Generate them as polylines and weave with the same parity rule.

### 3.5 Stars (Froebel / Moravian)
- These are truly 3D. Two options for a 2.5D card app:
  - Pre-render them as sticker assets with normal and spec maps from a low-poly procedural mesh.
  - Use a simple three.js mesh: Froebel is about 16 prisms and cones around a 2w x 2w core; Moravian is a rhombicuboctahedron (26 faces) with 17 square pyramids, 8 triangular pyramids and one open mount.
- **Moravian translucency:** emissive interior times paper transmission (0.3-0.6), with darker flange seams and fastener slots.

### 3.6 Layer stacking, windows and shadows
- **Layer height h:** paper 0.1-0.3 mm, foam pad 0.8/1.6/3.2 mm, stand-up card planes 10-30 mm.
- **Shadow per layer:** offset = h * tan(light elevation), blur radius = k*h. Add a contact ambient-occlusion band 1-3 mm wide at the base of each layer.
- **Window cut-outs:** cut a hole in layer L so layer L-1 shows through. Draw the core-colour rim on the hole edge and cast a short shadow (0.3-1 mm) onto L-1 inside the hole, on the side away from the light.
- **Sag:** large pieces on pads sag between the pads. Fake this with a low-frequency normal and height bend if desired.
- **Łowicz-style layering:** auto-generate each upper layer as an inward offset of the layer below by 1-3 mm (with skill jitter), so a coloured rim shows.

### 3.7 Embellishment materials
- **Glitter / glitter glue:** a band 1-3 mm wide along the SDF with bumpy height and noise. Point-sprite sparkles with view- or time-dependent flicker, density 30-80 sparkles per cm^2.
- **Foil:** high metalness with a crinkle normal (Voronoi plus fbm) and anisotropy along the fold direction. Laminated foil keeps a thin white core at cut edges.
- **Satin ribbon:** anisotropic specular (Ward or Ashikhmin-Shirley) with the tangent along the ribbon length. Flip the tangent sign at twists to get the bright/dull alternation.
- **Washi tape:** alpha 0.6-0.85, zigzag or torn ends, fine paper fibres.
- **Rubber stamp on kraft:** multiply blend with a void mask (fbm threshold) and a slight 0.2-0.5 mm double-impression offset.
- **Distressed (inked) edges:** darken or tint colour by SDF distance, using a hard outer edge plus a soft inner fade. Use 2-5 mm for an ink pad and 5-15 mm for a sponge, and modulate with sponge noise. Multiply the result with the crumple ridges so ink catches on high points.
- **Crumpled paper:** generate a facet network by Voronoi cells (5-30 mm for wrap, 3-15 mm for small tags) with random per-cell normals. Sharpen ridges along cell borders and add a few long crease lines. Use it for both the normal map and the ink-catch mask.
- **Tissue honeycomb:** a diamond lattice with per-cell normals and transmission 0.4-0.7 per layer. Seam lines are slightly lighter.
- **Scrap-sheet cut-outs:** when the user cuts a motif free of a PD scrap sheet, keep 1-2 mm tab stubs where the bridges were. Apply varnish specular (0.4) and an embossing normal map derived from luminance edges.

### 3.8 AI selection for the photo-collage style
- Use segmentation (for example a SAM- or U2-Net-style model run locally) to get a person or head mask. Then build a "scissor cut" outline:
  - Dilate the mask by 0-3 mm (a halo of the original background, decreasing with skill).
  - Simplify the polygon with a tolerance proportional to the inverse of skill (kids get blobby cuts), or polygonise into straight facets as in 3.1.
  - Add wobble noise as in 3.1.
- Offer template cuts (oval, circle or arch, Victorian), an optional sepia/albumen grade, and paper-curl lift at the edges.

### 3.9 Glued-down look (from the scrap albums and the silhouette)
- **Glue tide marks:** a faint brownish halo 1-4 mm outside some pieces on aged paper.
- **Glossy smears:** on dark pieces, low-alpha specular streaks with random direction, about 2-10 mm long.
- **Edge lift:** a per-piece random subset of edge segments lifts by 0.2-1 mm, casting a thin shadow and showing a sliver of the underside.

### 3.10 Licensing: which images can feed built-in textures or stickers
**Public domain / CC0 (ship without attribution; status as declared on the source page):**
- `collage__imperial-court-mosaic__commons.jpg` (CC0, Met)
- `collage__disderi-jambes-opera-mosaic__commons.jpg` (PD)
- `collage__madame-b-album-photocollage__commons.jpg` (PD, 1870s)
- `vintage__oblaten-album-c1890__commons.jpg` (PD, c1890). This is the safest vintage scrap source.
- `papercut__nativity-silhouette-scherenschnitt__commons.jpg` (PD per Commons' license tag)
- `chain__glossy-stapled-links__commons.jpg` (PD)
- `giftwrap__vintage-wrapping-paper__flickr.jpg` (PDM declared by the uploader; mid-century print, so verify before commercial use)

**Do not ship despite the PD/CC0 tag:**
- `vintage__angel-sisters-scrap__flickr.jpg`: a modern Ernst Freihoff reprint marked "ges. gesch.".
- `vintage__scrap-sheet-garland-pzb__flickr.jpg`: a 20th-century PZB sheet whose artwork status is unverified.

**CC BY (usable with attribution):**
- `card__homemade-christmas-cards`, `card__collage-strip-trees`
- `chain__macro-printed-link`, `chain__tree-with-paper-chains`
- `froebel__map-paper-stars`
- `garland__book-page-bunting-pennants`
- `giftwrap__gold-bow-angel-card`
- `snowflake__giant-paper-snowflake`
- `tag__distressed-stamped-tags-inked-edges`, `tag__crumpled-inked-reindeer-tags`
- `kids__slit-paper-lanterns`
- `bow__white-silk-ribbon-wrapping`
- `popup__victorian-standup-valentine-honeycomb`, `papercut__vintage-diecut-window-valentine` (both Wellcome Collection)

**CC BY-SA (attribution plus share-alike):**
- `snowflake__assorted-snowflakes`
- `julehjerte__hca-copy-yellow-green`, `julehjerte__munch-children-1877`
- `moravian__herrnhuter-stern-half-done`
- `vintage__glanzbilder-album-1914`
- `popup__2013-xmas-card`: the photo license only; the card design itself is not openly licensed.

---

## 4. Image index (63 files)

| File | Subtopic | License | Author | What to look at |
|---|---|---|---|---|
| bow__brown-gold-ribbon__flickr.jpg | ribbons-bows | CC BY-NC-SA 4.0 | arbyreed | Sheer mesh ribbon with lurex edges, loop curvature, frayed ends |
| bow__white-silk-ribbon-wrapping__commons.jpg | ribbons-bows | CC BY 4.0 | W.carter | Anisotropic satin sheen and twist flips; ribbed wrap paper |
| card__collage-strip-trees__flickr.jpg | handmade-collage-cards | CC BY 2.0 | Lauren Manning | Strip-collage trees under acrylic, raking-light shadows, typographic paper |
| card__homemade-christmas-cards__commons.jpg | handmade-collage-cards | CC BY 4.0 | DrThneed | 20 real homemade cards: mats, cut-paper pigs, foam-pad sheep, honeycomb tree |
| card__striped-christmas-card__flickr.jpg | handmade-collage-cards | CC BY-NC-SA 2.0 | divadea | Strip collage, wave-scissor edge, fussy-cut margin |
| card__tarjetas-navidad__flickr.jpg | handmade-collage-cards | CC BY-NC-ND 2.0 | dmmalva | Corner-punch edges, punched snowflakes, glossy die-cuts |
| chain__construction-paper-uneven__flickr.jpg | paper-chains | CC BY-NC-SA 2.0 | tommaync | Rough construction-paper links, backlit glow |
| chain__glossy-stapled-links__commons.jpg | paper-chains | Public domain | Sand~commonswiki | One-side-coated glossy links, white backs, staples (slightly blurry) |
| chain__macro-printed-link__flickr.jpg | paper-chains | CC BY 2.0 | Steve Snodgrass | Print grain, distressed type, crisp trimmed edges |
| chain__printed-links-glued-overlap__flickr.jpg | paper-chains | CC BY-NC-SA 2.0 | the_amanda | About 1 cm glued overlap, printed front / plain back |
| chain__tree-with-paper-chains__commons.jpg | paper-chains | CC BY 2.0 | Rebecca Wilson | Mixed-pattern chains draped on a tree, white undersides |
| collage__disderi-jambes-opera-mosaic__commons.jpg | photo-collage | Public domain | Disdéri | Overlapping oval photo cut-outs, sepia, card mount |
| collage__imperial-court-mosaic__commons.jpg | photo-collage | CC0 | Disdéri / Met | Hundreds of cut-out figures and heads |
| collage__madame-b-album-photocollage__commons.jpg | photo-collage | Public domain | M.-B.-H. Fournier | Circular photo cut-outs set into a painted butterfly |
| froebel__embossed-white-star__flickr.jpg | paper-stars | CC BY-NC-SA 2.0 | Eva the Weaver | Embossed white Froebel star, cone points |
| froebel__map-paper-stars__flickr.jpg | paper-stars | CC BY 2.0 | storebukkebruse | Map-paper Froebel stars |
| froebel__patterned-paper-star__flickr.jpg | paper-stars | CC BY-NC 2.0 | ebygomm | Two-sided patterned star, prongs and cones |
| froebel__red-foil-star__flickr.jpg | paper-stars | CC BY-NC 2.0 | theotheramy | Foil specular (subject fairly small) |
| garland__book-page-bunting-pennants__flickr.jpg | paper-garlands | CC BY 2.0 | workshoppe | Book-page triangles, text across cuts, yellowed paper |
| garland__cardstock-stars-twine__flickr.jpg | paper-garlands | CC BY-NC 2.0 | marceline | Pegged pastel star garland, baker's twine |
| garland__linked-cardstock-wire-hooks__flickr.jpg | paper-garlands | CC BY-NC-SA 2.0 | misterbisson | Linen-embossed cardstock macro, punched holes, wire hooks |
| garland__punched-circles-folded-stars__flickr.jpg | paper-garlands | CC BY-NC-SA 2.0 | roserevolution | Punched-dot garland catenaries, folded card stars |
| giftwrap__button-gift-wrap__flickr.jpg | gift-wrap | CC BY-NC-SA 2.0 | kiwikewlio | Kraft, baker's twine, washi tag |
| giftwrap__crumpled-kraft-twine__flickr.jpg | gift-wrap | CC BY-NC 2.0 | Chiot's Run | Crumpled-kraft facet network, cotton twine bow |
| giftwrap__gold-bow-angel-card__commons.jpg | gift-wrap | CC BY 2.0 | Iwona Erskine-Kellie | Metallic star bow, pinked tag, wrap creases |
| giftwrap__kraft-beeba__flickr.jpg | gift-wrap | CC BY-NC-ND 2.0 | beeba528 | Kraft speckle, hand-stamp voids, burlap |
| giftwrap__vintage-wrapping-paper__flickr.jpg | gift-wrap | PDM 1.0 | paratextarchive | Vintage spot-colour wrap pattern, storage creases |
| honeycomb__tissue-honeycomb-ball-macro__flickr.jpg | honeycomb-tissue | CC BY-NC-SA 2.0 | Mykl Roventine | Diamond cells, translucent tissue, glue seams |
| julehjerte__hca-copy-yellow-green__commons.jpg | woven-paper-hearts | CC BY-SA 4.0 | IbenIVA | Coarse weave, H.C. Andersen colours, nicked strip end, glossy backing |
| julehjerte__munch-children-1877__commons.jpg | woven-paper-hearts | CC BY-SA 4.0 | Norsk Folkemuseum | 13-15 strip historical heart, uneven strip stubs, cut silhouettes |
| julehjerte__red-green-construction-paper__flickr.jpg | woven-paper-hearts | CC BY-NC 2.0 | ebygomm | 3 complexity levels in construction paper |
| julehjerte__textured-red-silver__flickr.jpg | woven-paper-hearts | CC BY-NC 2.0 | ebygomm | Embossed plus metallic curved weave |
| kids__cp-snowflakes-fringe-ornaments__flickr.jpg | kids-construction-paper | CC BY-NC 2.0 | Patrick Q | Fringe starburst, curled strips, kid snowflakes |
| kids__cp-tree-hat-candycane__flickr.jpg | kids-construction-paper | CC BY-NC 2.0 | Patrick Q | Hole-punch confetti, lumpy glued circles, square snowflake |
| kids__layered-cp-tree-ornament__flickr.jpg | kids-construction-paper | CC BY-NC 2.0 | Patrick Q | Uneven 3-10 mm offset layers |
| kids__slit-paper-lanterns__flickr.jpg | kids-construction-paper | CC BY 2.0 | R. D. Frazier | Slit lanterns, bowed strips, glue seam |
| kids__snowflake-on-scalloped-backing__flickr.jpg | kids-construction-paper | CC BY-NC 2.0 | Patrick Q | Scallop-scissor backing, creases |
| kids__traced-handprint-reindeer-kraft__flickr.jpg | kids-construction-paper | CC BY-NC 2.0 | Patrick Q | Traced hands, marker line left on the edge |
| moravian__herrnhuter-stern-half-done__commons.jpg | paper-stars | CC BY-SA 3.0 | Gohnarch | Moravian star construction, translucent glow, split pins |
| papercut__glitter-snowflakes-card__flickr.jpg | layered-papercut-cards | CC BY-NC-SA 2.0 | katybird | Book-page snowflakes, glitter-glue rims |
| papercut__nativity-silhouette-scherenschnitt__commons.jpg | silhouette-folk-papercut | Public domain | Walter Nicolai | White core line, scissor facets, glossy glue smears (about 0.1 mm/px) |
| papercut__snowman-card__flickr.jpg | layered-papercut-cards | CC BY-NC 2.0 | marceline | Clean layered card, stamp-perforation edge |
| papercut__vintage-diecut-window-valentine__commons.jpg | layered-papercut-cards | CC BY 4.0 | Wellcome Collection | Die-cut windows showing the layer behind, core line, metallic ink |
| papercut__wycinanki-folded-cuts-on-backing__flickr.jpg | silhouette-folk-papercut | CC BY-NC 2.0 | kightp | Folded symmetric cuts on contrasting backing |
| papercut__wycinanki-layered-multicolour__flickr.jpg | silhouette-folk-papercut | CC BY-NC-SA 2.0 | Zormasa | Łowicz layering with 1-3 mm colour rims |
| popup__2013-xmas-card__commons.jpg | pop-up-cards | CC BY-SA 4.0 | PLBechly | All-white laser-cut pop-up, gold foil, planes |
| popup__christmas-card-jo__flickr.jpg | pop-up-cards | CC BY-NC-ND 2.0 | Jo Zimny Photos | Multi-plane commercial pop-up, white die-cut edges, glitter |
| popup__victorian-standup-valentine-honeycomb__commons.jpg | pop-up-cards | CC BY 4.0 | Wellcome Collection | Stand-up embossed layers 1-3 cm apart, honeycomb base |
| popup__xmas-card-development__flickr.jpg | pop-up-cards | CC BY-NC-SA 2.0 | elod beregszaszi | White pop-up snowflake prototype |
| snowflake__8fold-creases-overcuts__flickr.jpg | paper-snowflakes | CC BY-NC 2.0 | dollyhaul | Creases and overcut slits |
| snowflake__assorted-snowflakes__commons.jpg | paper-snowflakes | CC BY-SA 4.0 | Annatsach | About 30 designs; white, gold and silver foil with white core |
| snowflake__faceted-straight-cuts__flickr.jpg | paper-snowflakes | CC BY-NC-SA 2.0 | josquin2000 | Straight-cut-only design |
| snowflake__giant-paper-snowflake__commons.jpg | paper-snowflakes | CC BY 2.0 | Ruth Hartnup | 3D curled-strip snowflake |
| snowflake__ragged-kid-cut__flickr.jpg | paper-snowflakes | CC BY-NC 2.0 | melissambwilkins | Low-skill ragged rim, flapped holes, 12 creases |
| tag__crumpled-inked-reindeer-tags__flickr.jpg | gift-tags | CC BY 2.0 | GlitterandFrills | Crumple crease network, sponged green edge, mica snow |
| tag__distressed-stamped-tags-inked-edges__flickr.jpg | gift-tags | CC BY 2.0 | GlitterandFrills | Coloured inked edge bands 2-5 mm, stamp voids, glitter |
| tag__handmade-present-tags__flickr.jpg | gift-tags | CC BY-NC-ND 2.0 | mmatins | Freehand cut tags, curling ribbon on kraft |
| tag__primitive-gift-tags__flickr.jpg | gift-tags | CC BY-NC 2.0 | LilyWhitesParty | Tea-stain inked tag edges, ribbons |
| vintage__angel-sisters-scrap__flickr.jpg | vintage-paper-ornaments | PDM 1.0 (doubtful) | iHanna | Scrap sheet tab bridges, maker label (EF reprint) |
| vintage__glanzbilder-album-1914__commons.jpg | vintage-paper-ornaments | CC BY-SA 3.0 | Oxfordian Kissuth | Scraps glued in a ledger: lift, glue stains, torn page |
| vintage__oblaten-album-c1890__commons.jpg | vintage-paper-ornaments | Public domain | unknown | Glued scraps on aged album page, die-cut margins |
| vintage__scrap-reliefs-children__flickr.jpg | vintage-paper-ornaments | CC BY-NC-SA 2.0 | Vintage Printery | Full scrap sheet web of tabs (modern reprint) |
| vintage__scrap-sheet-garland-pzb__flickr.jpg | vintage-paper-ornaments | CC0 1.0 (scan) | paratextarchive | PZB garland scrap sheet |

---

## 5. Link-only references and videos (not downloaded)

### 5.1 Wikimedia Commons files worth fetching later
Use standard thumbnail widths on `thumb.wikimedia.org`, because originals on `upload.wikimedia.org` were rate-limited (HTTP 429).
- **Pop-up cards:**
  - Sockl and Nathan pop-up card c1895 (PD, only 311 px): https://commons.wikimedia.org/wiki/File:Sockl_%26_Nathan_Pop-up_Card_c1895.jpg
  - Pop-up Rosh Hashanah greeting card (Center for Jewish History, "no known restrictions", 800 px; the thumbnail failed): https://commons.wikimedia.org/wiki/File:Pop-up_Rosh_Hashanah_greeting_card_(7974346286).jpg
  - More Wellcome Victorian pop-up / lace valentines (CC BY 4.0, 2500-4300 px), L0043882-L0043888: https://commons.wikimedia.org/wiki/File:Valentines_Card_Wellcome_L0043882.jpg
- **Photo collage:**
  - Disdéri, *Mosaïque Auteurs et Compositeurs* (PD, 710 px): https://commons.wikimedia.org/wiki/File:Disderi_Mosaique_Auteurs_et_Compositeurs.jpg
  - Rijksmuseum mosaïque of famous women (CC0; the title lookup failed on encoding): https://commons.wikimedia.org/wiki/File:Verzameling_(%27mosa%C3%AFque%27)_van_portretten_van_bekende_vrouwen_(%27Sommit%C3%A9s%27),_Frankrijk,_RP-F-2007-158.jpg
- **Woven hearts:**
  - Julehjerter (PD, only 640 px): https://commons.wikimedia.org/wiki/File:Julehjerter.jpg
  - Munch heart #2 (CC BY-SA 4.0, similar to the one kept): https://commons.wikimedia.org/wiki/File:Juletrepynt,_juletrekurv_-_NF.1952-0901_-_Norsk_Folkemuseum.jpg
- **Froebel stars:**
  - https://commons.wikimedia.org/wiki/File:A_froebel_star.jpg (CC BY 2.0, 2008x3008, on a tree)
  - https://commons.wikimedia.org/wiki/File:Fr%C3%B6belstern.jpg (CC BY-SA 3.0)
  - https://commons.wikimedia.org/wiki/File:Fr%C3%B6belstern_Faltung1.jpg (CC BY-SA 3.0, folding step)
- **Gift wrap:**
  - https://commons.wikimedia.org/wiki/File:Holiday_Paper.jpg (CC BY-SA 4.0)
  - https://commons.wikimedia.org/wiki/File:Coloured_gift_paper.jpg (CC BY 2.0)
- **Categories:** [Froebel stars](https://commons.wikimedia.org/wiki/Category:Froebel_stars), [Moravian stars](https://commons.wikimedia.org/wiki/Category:Moravian_stars), [Paper garlands](https://commons.wikimedia.org/wiki/Category:Paper_garlands), [Paper chains](https://commons.wikimedia.org/wiki/Category:Paper_chains), [Pop-up cards](https://commons.wikimedia.org/wiki/Category:Pop-up_cards), [Glanzbilder](https://commons.wikimedia.org/wiki/Category:Glanzbilder), [Pleated Christmas hearts](https://commons.wikimedia.org/wiki/Category:Pleated_Christmas_hearts), [Gift wrapping paper](https://commons.wikimedia.org/wiki/Category:Gift_wrapping_paper), [Paper cutting](https://commons.wikimedia.org/wiki/Category:Paper_cutting), [Photomontages](https://commons.wikimedia.org/wiki/Category:Photomontages), [Christmas cards](https://commons.wikimedia.org/wiki/Category:Christmas_cards)

### 5.2 Museums and history
- **Victorian photocollage:**
  - Met, *Playing with Pictures: The Art of Victorian Photocollage* (2010): https://www.metmuseum.org/perspectives/playing-with-pictures
  - Met press release: https://www.metmuseum.org/press/exhibitions/2010/photocollages-reveal-wit-and-whimsy-of-the-victorian-era-in-metropolitan-museum-exhibition-opening-february-2
  - PBS NewsHour, "Photocollage was Facebook for the parlor crowd": https://www.pbs.org/newshour/arts/photocollage-was-facebook-for-the-parlor-crowd
- **Scrap sheets:** V&A records https://collections.vam.ac.uk/item/O1110906/ and https://collections.vam.ac.uk/item/O1110913/
- **Dresden ornaments:**
  - Collectors Weekly interview: https://www.collectorsweekly.com/articles/an-interview-with-antique-christmas-ornament-collector-jerry-arnold/
  - Winterthur object: https://museumcollection.winterthur.org/object/108910
  - Deutsches Weihnachtsmuseum, paper ornaments: https://weihnachtsmuseum.de/en/papier
  - PBS Antiques Roadshow: https://www.pbs.org/wgbh/roadshow/articles/ornaments-of-christmas-past
- **Froebel star:**
  - Wikipedia: https://en.wikipedia.org/wiki/Froebel_star
  - Maths variants: https://mathematische-basteleien.de/froebelsstar.html
  - MSU STEAM article: https://www.canr.msu.edu/news/froebel-star-a-holiday-craft-and-steam-activity
- **Wycinanki:**
  - Wikipedia: https://en.wikipedia.org/wiki/Wycinanki
  - Kurpie and Łowicz style guides by Joyce Brown: https://www.sheldonbrown.com/org/joyce/wyc-kurpie.html and https://www.sheldonbrown.com/org/joyce/wyc-lowicz.html
  - Google Arts and Culture Łowicz papercut: https://artsandculture.google.com/asset/wycinanka-łowicka/owGmWmoZVKAFYw
  - MSU "Crafts around the world" lesson with a hosted video: https://www.canr.msu.edu/resources/crafts-around-the-world-series-polish-wycinanki-traditional-cut-paper

### 5.3 Copyrighted / living-artist work (look, do not copy)
These define styles the user mentioned, but the images are copyrighted:
- Monty Python / Terry Gilliam cut-out animation; the early *South Park* construction-paper look.
- Hannah Höch and John Heartfield photomontage.
- Rob Ryan and Hina Aoyama papercuts.
- Robert Sabuda pop-up books.
- Commercial pop-up cards (Up With Paper and similar).

### 5.4 Tutorials (written, with embedded videos)
- **Snowflakes:**
  - Red Ted Art 6-point snowflake: https://www.redtedart.com/how-to-make-a-six-pointed-snowflake/
  - wild.maths.org fold-and-cut videos: https://wild.maths.org/node/1902 and https://wild.maths.org/node/1903
  - Instructables: https://www.instructables.com/Six-pointed-Paper-Snowflake-Cutting-Instruction
- **Woven hearts:**
  - Cloudberry Living: https://www.cloudberryliving.co.uk/blogs/blog/how-to-make-danish-woven-paper-hearts
  - Hygge Style PDF: https://www.hyggestyle.co.uk/wp-content/uploads/2018/10/how-to-make-danish-christmas-woven-heart-baskets.pdf
  - KiwiCo: https://www.kiwico.com/diy/art-creativity/quick-easy-crafts/danish-woven-paper-heart-baskets
  - Heart-in-heart pattern: https://danishthings.com/en/christmas-heart-with-a-christmas-heart
- **Froebel star:**
  - danishthings guide: https://danishthings.com/en/home/wprm_print/how-to-make-a-froebel-christmas-star-a-step-by-step-guide
  - DIY Joy (embeds a Cynthia Cratsley video): https://diyjoy.com/?p=185021
  - Two-part video: https://gratefulprayerthankfulheart.com/making-german-paper-stars-again/
- **Pop-up:**
  - V-fold tutorial: https://juditorosz.substack.com/p/v-fold-pop-up-tutorial-bringing-your
  - Kids' tree pop-up with video: https://www.artycraftykids.com/christmas/christmas-tree-pop-up-card-for-kids-to-make
  - Instructables Christmas tree pop-up: https://www.instructables.com/Christmas-Tree-Pop-Up-Greeting-Card
- **Scherenschnitt (German):**
  - Christmas silhouette tutorial and templates: https://www.selbst.de/scherenschnitt-weihnachten-42807.html
  - Snowflake tutorial: https://www.selbst.de/scherenschnitt-schneeflocke-schneeflocken-aus-papier-basteln-42806.html
  - Template ideas: https://www.heimwerker.de/scherenschnitt-vorlagen/
- **Tissue honeycomb:**
  - Hobbycraft: https://www.hobbycraft.co.uk/ideas/how-to-make-tissue-paper-honeycombs.html
  - Gathering Beauty: https://gatheringbeauty.com/blog/2016/01/diy-tissue-paper-honeycomb-balls.html
  - Envato Tuts+ glittery honeycomb balls for Christmas: https://design.tutsplus.com/tutorials/how-to-make-glittery-honeycomb-balls-for-christmas--craft-16450
  - DIY Joy, with an embedded video by Ashlee White: https://diyjoy.com/?p=126499

### 5.5 Videos (YouTube; IDs found via pages that embed them, not opened directly)
- Snowflake folding and cutting, Maggie May's Gifts: https://www.youtube.com/watch?v=7rHBfpZrQKE
- "How to cut snowflakes", World of art and craft: https://www.youtube.com/watch?v=6UFmMOoRlDI
- "How to Make a Pop-Up Christmas Card" (Mahalo, 5:31): https://www.youtube.com/watch?v=dByTBjvtg2Q
- WTTW Chicago clip of a wycinanki master cutting with sheep shears (watch how the paper, not the scissors, is turned): https://www.wttw.com/a/main.taf-erube_fh=wttw&wttw.submit.viewArtsStory=true&wttw.id=wycinanki.html
- Suggested searches for motion reference of hands cutting and gluing:
  - "julehjerte flette" (Danish)
  - "Fröbelstern falten" (German)
  - "Scherenschnitt Stern basteln" (German)
  - "wycinanki tutorial"
  - "paper chain time lapse"
  - "glue stick paper collage asmr" (shows glue smear, wrinkle and press-down behaviour)

---

## 6. Open questions for the user
1. **Photo-collage style:** should "cut-out family faces on bodies" emulate **Victorian photocollage** (sepia; oval, circle or arch template cuts; painted backgrounds, as in the Madame B butterfly page), **modern scrapbook / kid style** (glossy photo print, white halo, marker-drawn bodies), or both as separate styles?
2. **3D paper objects** (Froebel and Moravian stars, chains, pop-ups, woven hearts, honeycomb): render them as true 3D inside the card, or as 2.5D sticker assets pre-rendered from procedural meshes?
3. **Snowflake tool:** should it be an interactive **fold, cut and unfold** simulator (draw on the wedge), a preset generator, or both? The same question applies to wycinanki-style symmetric cuts.
4. **Licensing:** most Flickr references are NC or ND. Is it fine to keep them as internal visual reference only, and to ship only the verified PD/CC0 scans (Oblaten album c1890, Disdéri mosaics, Madame B page, Nicolai silhouette) as built-in textures and stickers?
5. **Printable templates:** since the final cards will be printed, do you also want templates (SVG with cut and score lines) for pop-ups, woven hearts and snowflakes, so people can make them physically?
6. **Spot layers:** should glitter, foil and embossing only be simulated visually in the print, or also exported as separate spot layers for foil or glitter printing services?
7. **Vintage scrapbook style:** should it include ageing effects on the base page (foxing, glue tide marks, torn corners where a scrap was removed, as in the 1914 Glanzbilder album), or keep the page clean and only age the scraps?
