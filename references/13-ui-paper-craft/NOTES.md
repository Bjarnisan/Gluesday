# 13 - Paper-craft UI design references

Folder: `C:\Source\ChristmasCardCreator\references\13-ui-paper-craft`
Scope: how to make the app's own UI (menus, panels, tool palette, icons, labels) look like cut paper, tape and stationery, plus visual targets for the in-canvas simulation.
All downloaded images are openly licensed (CC0, PD, CC BY, CC BY-SA) or public-domain museum images; licenses and authors are listed per file in `manifest.json`. Copyrighted game/website material is link-only (section 5).
Two images (`css-svg__technique-swatches__own-render.png`, `ui-theme__six-theme-concept-boards__own-render.png`) are our own renders of the CSS/SVG recipes and UI themes described below (made with headless Edge from scratch HTML files).

**Audit status (quality audit, 2026-12-17):** every image was byte-checked and viewed. 6 weak images were removed, 14 new ones added, all manifest entries re-checked; the folder now holds **45 images** (43 openly licensed photos/scans + 2 own renders) in 11 subtopics. See section 4 for the index and the audit log.

---

## 1. Visual characteristics to simulate, per subtopic

### 1a. Paper-craft video games (link-only, see section 5)

**Tearaway / Tearaway Unfolded (Media Molecule, 2013/2015)** - the single most relevant reference, because its decoration editor *is* our app's workflow.
- Customisation happens on a **virtual cutting mat** with a choice of **coloured paper sheets**: trace with a pencil tool, fix with an eraser, press a **scissors icon** to cut the shape out, **stack sheets on top of each other** like real paper, save to a collection, stick it onto characters (Media Molecule blog). Copy this mental model for our "cut-out" tool flow.
- Look: limited palettes of **construction paper** "like the choices you'd find in an art shop"; the team deliberately **removed texture** so the flatness reads as honest paper. Because the paper is flat, all visual interest comes from **tiny shadows under unglued paper, torn edges and visible glue tabs** (PocketGamer making-of). That is a strong hint for us: grain texture should be subtle; edges, gaps and micro-shadows carry the realism.
- Construction paper "has little texture, and can't be cut into very small pieces" -> in the kindergarten style, enforce a minimum feature size (no detail thinner than ~2-3 mm at card scale).
- Unfolded (PS4) added **procedural "thick edges"** on paper edges that are not torn; all edging is **real geometry, not texture** (PlayStation Blog "17 things"). For us: render an edge band (paper thickness, lighter/darker than the face) on every cut edge, torn edges get the white fibrous core instead.
- The **game menu was first built as a physical paper prototype** by graphic designer Tom Kiss, and the icons were made with the same tools as the game art. Recommendation: prototype our UI the same way (cut real paper, photograph, then rebuild).
- Scale numbers they quoted: 280,918 sheets and 647,708 folds in the whole game (fun fact, shows that density of small pieces is what reads as hand-made).

**Paper Mario (Intelligent Systems / Nintendo)**
- Color Splash: the art team **bought and studied many real paper types** and used "different paper for hard environments and soft environments"; the shoreline needed the right **number of stacked sheets - too many looked too thick** (Game Informer Afterwords). Lesson: the number of visible layers and their edge thickness is a primary realism control. Unpainted areas are bare white paper (useful idea for an "unprinted back side" look).
- Sticker Star: whole UI built around stickers (album page, peelable stickers with white die-cut border and glossy sheen) - see Iwata Asks link.
- Origami King: world of paper, cardboard, papier-mache; characters are flat sheets with visible thickness edge. Menus are notebook/paper-panel style (link-only screenshots).

**Yoshi's Crafted World (Good-Feel, 2019)** - kindergarten-craft benchmark.
- Theme is literally a kindergarten; craft items are **milk cartons, biscuit boxes, bottle-lid wheels**, chosen because children could plausibly make them; the team **sized materials relative to the character** so props did not look tiny (Nintendo Everything interview). The "flip side" shows the **unprinted back of the cardboard props, tape and supports** - exactly the 2.5D diorama look (front printed, back plain grey/brown card with tape strips).

**South Park: The Stick of Truth (Obsidian/Ubisoft, 2014)** - recreated the show's construction-paper cut-out look; the main menu/inventory is presented as the character's in-game social-media page (Wikipedia). Link-only, copyrighted.

**LittleBigPlanet (Media Molecule, 2008)** - the "Popit" pop-up radial menu holds all creation tools; **stickers** can be pasted on any surface, including stickers made from camera photos; materials include cardboard, sponge, felt (LBP wiki, PlayStation Blog). Good model for a sticker drawer UI.

**Lumino City (State of Play, 2014)** - world built as a real hand-made paper/card model and photographed; IGF 2015 nominee for Excellence in Visual Art; a Polygon documentary shows the miniature world (Wikipedia). Reference for lighting a real paper diorama (2.5D style).

Hohokum and Ori were on the brief but are **not paper-craft** (Hohokum = flat colourful vector shapes; Ori = painterly). Low relevance; skip.

### 1b. Websites / apps with torn paper, tape, sticky notes, scrapbook UI
Concrete rules distilled from scrapbook/sticker UI guides and tutorials (daisyUI trend guide, retro-scrapbook tutorial):
- Base: warm paper / notebook / cork neutrals; **many sticker colours tied together by one recurring tape or ink hue**.
- Shape language: die-cut sticker outlines, scallops, torn notes, tape strips, label-maker labels, imperfect snapshot rectangles.
- **Decorative ephemera around active content, never across it**; handwriting only for annotations/names, long text in a readable serif/sans; vary rotation without breaking scan order.
- Motion: peel stickers, press stamps, slide snapshots under tape - brief, tactile, triggered by user action.
- Measured CSS values from a working tutorial: tape strip 80x26 px `rgba(224,164,88,.55)` rotated -3 deg, centred over the top edge, `top:-12px`; polaroid frame padding 12/12/34 px, shadow `0 8px 20px rgba(0,0,0,.25)`; rotations used: -8, -5, -3, -1, 1.5, 3 deg (every item a different angle); torn note `clip-path: polygon()` whose edge points alternate between 0% and ~5% depth; washi `repeating-linear-gradient(45deg, c1 0 14px, c2 14px 28px)`; sticker = coloured shape + 4 px white border + `0 4px 10px rgba(0,0,0,.2)`; craft-paper page `#efe6d2` with 1 px dots of `rgba(150,120,70,.08)` every 8 px.
- Classic sticky-note list UI: yellow squares, random small rotations, scale + bigger shadow on hover/focus (Tuts+).

### 1c. CSS / SVG techniques (see `css-svg__technique-swatches__own-render.png`)
Verified recipes (our swatch sheet renders all of them):
1. **Paper grain**: `feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="5"` -> `feDiffuseLighting surfaceScale="2"` with `feDistantLight azimuth="45" elevation="60"`, multiplied over the paper colour. baseFrequency 0.02-0.2 is the useful range; octaves above ~5 add nothing; lowering elevation to ~40 increases relief contrast (Codrops).
2. **Torn edge** = two layers: (a) white core layer displaced with `baseFrequency 0.06, numOctaves 5, scale 20` plus a second fine pass `baseFrequency 0.6, scale 4` for fibres; (b) coloured face inset 6 px, displaced with a *different seed* `baseFrequency 0.035, scale 16`. The mismatch between the two produces the irregular white core band (0-10 px at screen scale) that real torn printed paper shows.
3. **Tape torn ends but straight long edges**: anisotropic noise `baseFrequency="0.01 0.35"` and zero the Y displacement with `feColorMatrix` (G channel forced to 0.5) so only X is displaced -> jagged ends, factory-straight slit edges. Washi pinked ends: `clip-path` polygon with 6-7 teeth of 7 px depth (or Temani Afif's `repeating-conic-gradient` mask: `--s` spike height, `--a` spike angle).
4. **Scissor cut**: jittered `clip-path: polygon()` with 10-14 vertices per rectangle (1-4% deviation), plus an offset blurred copy as a shadow.
5. **Kid cut**: outer white-margin polygon that is *not* a scaled copy of the inner shape (margin varies 4-18 px), straight facets on curves.
6. **Dymo label**: glossy vertical gradient (dark-bright-dark band), bold condensed caps, `text-shadow: -1px -1px 0 rgba(255,255,255,.45), 1px 1px 1px rgba(0,0,0,.55)`, per-letter +-1 px baseline jitter and 5-10% opacity variation.
7. **Typewriter strip**: monospace, per-letter random ink density (opacity 0.6-1.0), occasional 1 px vertical offset and a faint `text-shadow: 0 0 .6px` ink spread.
8. **Kraft tag**: speck filter (high-frequency `feTurbulence 0.7` -> alpha-thresholded dark brown specks multiplied in), clipped corners (~14% of length), reinforced hole ring.
9. **Burned edge**: displacement `baseFrequency 0.03, scale 26` + double inset shadow (wide brown `rgba(90,45,10,.75)` 18 px + thin near-black 4 px).
10. **2.5D stacking**: shadow offset and blur grow with layer height (2/4/6 px -> 4/9/12 px).
- Other building blocks: `mask-image` accepts gradients, SVG files or inline `<mask>` (luminance by default for SVG masks unless `mask-type: alpha`); keep `-webkit-mask` prefix (MDN, Chrome guide). Jagged banner edges can be built from a repeated inline SVG polygon data-URI (CSS-Tricks).
- **Performance caution**: SVG filters on large or animated DOM elements are re-rasterised often and are slow; in the app, bake torn/burned edge masks once per panel size (offscreen canvas/WebGL), cache them as images, and apply via `mask-image` or `border-image` 9-slice.

### 1d. Physical craft desk (UI backgrounds / workspace)
- **Self-healing cutting mat**: vinyl/olefin, 3-5 mm thick, grid every 5 or 10 mm (Wikipedia), commonly A4/A3/A1. Typical look (see the two mat photos): teal-green body (roughly `#1E6B60`-`#2A7A6A`; some brands are a warmer green) with pale cyan or white grid lines, heavier line every 1 in / 1 cm, fine ruler ticks, diagonal 45/60 deg guide lines, printed rulers along two edges. Knife scores show as thin lighter hairlines; V-shaped cuts leave visible permanent grooves. Great default "desk" behind the card canvas.
- **Kraft paper**: brown `#B08A5A`-`#C8A27A`, dark fibre specks, slight mottling; tileable public-domain kraft texture is in this folder.
- **Shipping/gift tags**: kraft or manila card with clipped corners, reinforced hole (ring ~2x hole diameter, often a lighter card or metal eyelet) and string/twine.
- **Sticky notes**: classic 3x3 in (76 x 76 mm) Canary Yellow; low-tack glue strip on the back along the top edge only (Wikipedia). Visual consequence: top band lies flat, the lower part lifts/curls slightly -> shadow strongest at the bottom corners, none at the top.
- **Dymo embossed labels**: hard glossy vinyl tape, typically 3/8 in (9 mm) wide; characters are raised and **white because the plastic is stress-whitened by embossing** (not printed); labels come out curved and can lift if not flattened; characters are stamped one at a time from a wheel, so spacing and baseline vary slightly (Wikipedia, McMaster listing).
- **Masking tape**: creped paper backing (fine parallel crinkles across the width), beige/cream, easy to tear by hand (Wikipedia) -> torn ends are fibrous and slightly angled; painter's tape is the same in blue. **Washi tape**: thinner, semi-translucent printed paper tape (pattern underneath shows through), commonly 15 mm wide; ends torn (fibrous) or cut (straight/pinked).
- **Hole reinforcement rings**: small white gummed rings around punched holes - cute UI detail for tabs/tags.
- **Corrugated cardboard** (added in audit): cut edges show a wavy flute core between two liners; edge band 1 mm (F/E flute) to 4-7 mm (B/C, double wall). Torn cardboard peels in plies: the outer brown liner rips away to reveal paler ridged flutes (ridge pitch ~3-4 mm on B flute) with fibrous, delaminated edges. Use for a "cardboard" panel material in the 2.5D/diorama and kindergarten themes (Yoshi's Crafted World "flip side").
- **Felt notice board**: fine fuzzy noise at very high frequency with almost no low-frequency variation (unlike paper mottling); real boards collect staples (bent, random 0-90 deg) and tiny torn paper scraps under them - perfect "lived-in" detail for a felt or zine desk.
- **Spiral/coil binding**: punched holes are slightly torn/feathered, not clean circles; hole diameter ~0.6x hole pitch; wire coil passes over the top edge. Good header for a notebook-style panel.
- **Brass brads (split pins)**: domed warm-gold head with a strong specular highlight; prongs hidden behind the paper. Scrapbook "button" detail.
- **Torn printed card** (box flaps in `label__hole-reinforcement-rings` and `craft-desk__brass-paper-fasteners`): where printed card tears, a 1-3 mm ragged band of grey-white fibrous core appears on the side that was pulled toward the viewer; loose fibres stick out 0.5-1 mm.

### 1e. Paper prototypes (UI built from real paper) - added in audit
- `paper-proto__sticky-note-ui-mockup`: a real software UI prototyped with sticky notes. Observations: panels are distinguished by **paper colour** (pale yellow vs orange vs white), not by heavy shadows; overlaps give hairline shadows only; each note is skewed 0.5-2 deg; handwritten labels; an index-tab flag marks a state. This is the most direct evidence for how our layer panel/dialogs should read.
- `paper-proto__hand-cut-game-tokens`: tiny scissor-cut tokens (squares, pentagons) on a printed sheet; corners are a few degrees off-square, the cut side shows as a thin dark line under raking light, and some corners lift 0.5-1 mm. Good model for chips/badges in the tool panel.

### 1f. Holiday trims (Theme D) - added in audit
- Folded-and-cut **paper snowflakes**: 6-fold (sometimes 8-fold/4-fold) symmetry, fold creases visible as pale radial lines, arms slightly wavy because the paper never lies perfectly flat. Neat version (`holiday__paper-snowflakes-white-gold`) vs amateur version (`holiday__hand-cut-snowflakes-amateur`: strip widths vary 2-3x, faceted curves, over-cut nicks) is a ready-made skill-level comparison.
- **Paper doily**: die-cut lace of small holes in concentric rings, scalloped outer edge (~16-20 scallops per circle), embossed relief that catches light; use as panel corners or under the "Export" card preview.
- Foil paper (gold/silver snowflakes) crinkles, so its specular is broken into many small facets rather than one smooth highlight.

### 1g. Tool icons (real objects, for designing cut-paper icons)
Key silhouettes and the one detail that makes each read at 24-32 px:
- Kid scissors: big round coloured loop handles + short blunt rounded blades (red/blue plastic).
- Craft scissors: asymmetric handles (one round, one oval), pointed blades, pivot rivet.
- X-Acto #11 knife: slim cylinder, knurled collar, long angled triangular blade.
- Snap-off box cutter: chunky handle, slider, blade with diagonal score lines.
- Glue stick: cylinder + cap; when open, white domed glue; in use a faint wet sheen trail.
- PVA school glue bottle: white bottle, cone nozzle cap (orange is iconic - avoid brand marks).
- Tape: clear tape in snail-shaped dispenser; washi = short wide patterned ring.
- Lighter: rectangular body + metal hood + striker wheel (no photo kept - the lighter photo was cluttered/branded; the match photo is the recommended burn-tool icon): match = thin pale wood stick, red/brown bulb head, teardrop flame.
- Hole punch: U-shaped lever over a base plate; single-hole plier punch for tags.
- Pinking shears (added in audit): long blades with a sawtooth profile; the cut edge is a regular zigzag (3-5 mm pitch, ~90 deg teeth). Icon + "pinked edge" cutter option.
Build icons as 2-3 layered paper pieces with a 1-2 px offset shadow; in "kid" theme add a white cut margin.

## 2. Variation with skill level and material (UI-relevant)
- UI chrome should follow the *theme*, not the user's cutter-skill setting, to keep hit areas predictable. Optional easter egg: the "Cutter skill" slider previews on a swatch strip inside the tool panel (pro -> clean 0.2 mm jitter, kid -> 2-8 mm wobble, white margin, facets).
- Tape realism by type: clear office tape = glossy, nearly invisible, sharp serrated end (dispenser teeth, ~1 mm zigzag); masking = matte, opaque, crepe lines, fibrous torn end; washi = semi-translucent (approx. 55-75% opacity), printed, torn or pinked end; Dymo = rigid, glossy, square-cut ends.
- Paper thickness in UI panels: card stock panels get a visible 1-2 px light edge band + contact shadow; thin papers (newsprint, tissue) get no edge band, softer shadow and slight translucency.
- Skill level, as seen in the photos (audit): neat/pro cutting (`holiday__paper-snowflakes-white-gold`, Met valentine scraps) = straight facets 5-20 mm long joined at crisp angles, widths constant within ~10%; amateur/kid (`holiday__hand-cut-snowflakes-amateur`) = strip widths vary 2-3x, curves become 3-8 visible facets, small notches where the blades restarted, the odd over-cut slit going 1-3 mm past a corner. The 19th-c. scrap cutters also chamfered corners instead of cutting them square - a nice "vintage" cut style.
- Glue: glue-stick pieces lie flat with only a hairline contact shadow (`icon__glue-stick-in-action`); old wet glue (Met valentine page) shows as brown translucent stains that bleed through thin paper, darker at the blob rim.

## 3. Implementation hints (WebGL / React UI)
- Generate every panel/button edge **deterministically from a seed** (hash of component id) so edges do not "boil" on re-render; re-roll only on explicit user action.
- Bake textures: one 512 px tileable paper-grain map per paper type, one fibre map; torn/burned edge alpha masks generated once per size bucket and cached (`OffscreenCanvas` / WebGL -> `ImageBitmap` -> CSS `mask-image` or `border-image`).
- Two-part shadows: tight contact shadow (1 px, 35-45% black) + soft ambient shadow scaled by layer height; never one big blur.
- Use **real paper photos sparingly** (backgrounds, tags) and keep them low-contrast; text never sits directly on a busy texture - put text on a flat paper strip/label.
- Interaction: hover lifts a paper piece 1-2 px (shadow grows), press flattens it (shadow shrinks); peel/press animations <= 200 ms; honour `prefers-reduced-motion` (no rotation/peel, just fade).
- Focus state: a high-contrast dashed "cut here" outline (3 px, contrast >= 3:1 against both the element and the background).
- Rotation of labels/panels: max +-2 deg for anything containing text; decorative bits can go to +-8 deg.
- Fonts via `@fontsource/*` packages (all verified on npm, see section 7).
- Audit corrections to the own swatch render (`css-svg__technique-swatches__own-render.png`), after comparing with the photos:
  - Torn edge (#1): our white core is an even ~6-8 px rim all the way round, which reads as a sticker border. Real torn printed paper/card shows the core **on one side of the tear only** (the side pulled toward the viewer), 0-3 mm wide, swelling and vanishing along the edge, with fibres sticking out 0.5-1 mm. Fix: drive core width with a low-frequency noise (period ~2-4 cm) clamped at 0 for ~40% of the length, and add a separate fibre-hair pass.
  - Burned edge (#12): our version is a soft brown gradient. The match photo shows a **sharp black char line** (<1 mm transition) followed by a brown scorch halo 2-6 mm wide; add the black line and make the outer contour brittle/porous (small bites), not smooth.
  - Kid cut (#10): our white margin is too even; real kid margins vary 2-8 mm and the facets on curves should be visible.
  - Masking tape (#4): add crepe ridges running across the width (~0.5-1 mm spacing, irregular) as a normal map; the photo shows them clearly.
  - Washi (#3): washi lightens what is underneath (semi-opaque white film) rather than tinting it; use `mix-blend-mode: screen`/lighten-style compositing for the tape base before printing the pattern.
- Felt texture: use very high-frequency noise only (1-2 px features at 100% zoom) with <4% luminance variation; avoid the cloudy mottling used for paper.
- Cardboard edge band: draw the flute as a sine wave (period ~1.3x board thickness) between two liner lines when a cardboard layer's edge is visible in the 2.5D style.

## 4. Image index
45 images (43 openly licensed photos/scans + 2 own renders) in 11 subtopics: craft-desk 6, css-svg 1, holiday 3, icon 13, label 4, paper-proto 2, scrapbook 3, sticky 3, tape-deco 4, texture 5, ui-theme 1. Full license/author/URL per file in `manifest.json`. Files marked (new) were added during the audit.

| File | What to look at |
|---|---|
| `ui-theme__six-theme-concept-boards__own-render.png` | Our render of the six UI themes in section 7 (panel, button, label, note, palette, fonts per theme). Start here. |
| `css-svg__technique-swatches__own-render.png` | Our render of the 12 CSS/SVG recipes in section 1c (see the audit corrections in section 3). |
| `paper-proto__sticky-note-ui-mockup__commons.jpg` (new) | A real software UI built from sticky notes: colour separates levels, hairline overlap shadows, 0.5-2 deg skew. Model for our panels. |
| `paper-proto__hand-cut-game-tokens__commons.jpg` (new) | Game UI paper prototype: tiny scissor-cut tokens with off-square corners, dark cut-side line, lifted corners. |
| `craft-desk__cutting-mat-closeup__commons.jpg` | Teal-green mat, pale cyan 1 in grid, tick rulers: default workspace look. |
| `craft-desk__rotary-mat-ruler-cutters__commons.jpg` | Worn mat with 45 deg diagonals and white scuff marks; clear ruler overlay idea. |
| `craft-desk__kraft-paper-tileable__commons.png` | Seamless PD kraft texture, directly usable for panels (randomise tiling). |
| `craft-desk__coloured-craft-card-sheets__commons.jpg` | Fan of 12 mottled craft-card colours = paper picker palette. |
| `craft-desk__spiral-binding-punched-holes__commons.jpg` (new) | Coil binding: punched holes with slightly torn/feathered rims - notebook panel header. |
| `craft-desk__brass-paper-fasteners__commons.jpg` (new) | Brass brads (scrapbook buttons) + torn green box flap showing white fibrous core. |
| `texture__torn-wrinkled-paper__commons.jpg` | Torn hole: curled flaps, thin white fibre rim, long hard lifted-flap shadows. |
| `texture__torn-poster-layers__commons.jpg` (new) | Many layers of torn posters: white-rimmed tear holes revealing older layers - zine theme background. |
| `texture__corrugated-cardboard-torn__commons.jpg` (new) | Torn cardboard: liner ripped off to reveal ridged flutes, delaminated fibrous edges. |
| `texture__cardboard-edge-stack__commons.jpg` (new) | Every corrugated flute size stacked: edge-band thickness 1-7 mm, wavy flute core. |
| `texture__felt-board-staples-scraps__commons.jpg` (new) | Green felt board with hundreds of staples and torn paper scraps: felt texture + lived-in detail. |
| `label__dymo-tape-message__commons.jpg` | Real embossed labels: stress-whitened caps, uneven spacing, curled scuffed tape. |
| `label__embossing-labeler-vintage__commons.jpg` | Character wheel embosser, 9.5 mm (3/8 in) tape width. |
| `label__japanese-paper-tags__commons.jpg` | Manila tags, 45 deg clipped corners, kraft reinforcement ring, twisted string: tooltip template. |
| `label__hole-reinforcement-rings__commons.jpg` | Gummed kraft rings + torn printed-card box edge (1-3 mm fibrous core). |
| `sticky__note-hung-with-washi-tape__commons.jpg` | Orange note hung by washi strip; shadow only under the free lower part: "taped note" callout. |
| `sticky__message-wall-many-colours__commons.jpg` | Hundreds of notes: colour mix, rotations, overlaps, lifted corners. |
| `sticky__stack-of-four__commons.jpg` | Pastel pad stack (yellow/blue/pink/green). |
| `tape-deco__masking-tape-crepe-roll__commons.jpg` (new) | Masking tape crepe ridges across the width (~0.5-1 mm) - normal-map reference. |
| `tape-deco__masking-tape-peeling-lift__commons.jpg` (new) | Tape peeling off: curl radius, paler underside, overlapping torn ends - peel animation reference. |
| `tape-deco__washi-taped-badge__commons.jpg` | Washi translucency over print (lightens the print 40-60%). |
| `tape-deco__washi-tape-presentation__commons.jpg` | Washi roll pattern set incl. glitter. |
| `scrapbook__page-layered__commons.jpg` | Scallop mat, die-cut chipboard letters, brads, ribbon: modern scrapbook layering. |
| `scrapbook__valentine-makers-cut-paper__met.jpg` | 19th-c. hand-cut scraps, chamfered corners, brown glue stains, torn residue (Met, CC0). |
| `scrapbook__victorian-ephemera-album-spread__met.jpg` | Aged tan album spread (Met, CC0): palette for theme F. |
| `holiday__paper-snowflakes-white-gold__commons.jpg` (new) | ~30 neat folded-cut snowflakes incl. gold/silver foil: Holiday trims, fold creases. |
| `holiday__hand-cut-snowflakes-amateur__commons.jpg` (new) | Amateur snowflakes scanned: width variation, facets, nicks - low-skill cut reference. |
| `holiday__paper-doily-lace-edge__commons.jpg` (new) | Embossed paper doily: die-cut lace and scalloped edge for Holiday/Vintage panel corners. |
| `icon__xacto-knife-white-bg__commons.jpg` | Precision knife icon silhouette. |
| `icon__craft-knife-olfa__commons.jpg` | Alternative craft knife silhouette (steel/black flat handle, brass thumbscrew). |
| `icon__box-cutter-white-bg__commons.jpg` | Snap-off cutter silhouette. |
| `icon__kids-safety-scissors__commons.jpg` | Kid scissors (red loops, blunt blue blades) for kindergarten skill. |
| `icon__scissors-small-blue__commons.jpg` | Regular craft scissors. |
| `icon__pinking-shears-zigzag-edge__commons.jpg` (new) | Pinking shears + pinked zigzag edge on cloth (3-5 mm teeth). |
| `icon__glue-stick-in-action__commons.jpg` | Glue stick in use, faint wet sheen, glued card lies flat. |
| `icon__school-glue-bottle__commons.jpg` | White bottle, cone nozzle (liquid glue). |
| `icon__pva-glue-in-use__commons.jpg` | Ransom-note collage of newspaper letters + PVA, brush, scissors: zine theme / cut-out font reference. |
| `icon__tape-clear-rolls__commons.jpg` | Clear tape + snail dispenser. |
| `icon__tape-rolls-assorted__commons.jpg` | Painter's, kraft and foil tape; torn ends. |
| `icon__match-striking__commons.jpg` | Unlit, burning, burnt match heads: burn colour progression and burn-tool icon. |
| `icon__hole-punch-blue__commons.jpg` | Two-hole desk punch silhouette. |

### Audit log (2026-12-17)
Removed (files and manifest entries deleted):
- `scrapbook__vintage-style__commons.png` - a digitally composited kit page, not real paper (fake burn/grunge filters), and it shows two private people's faces prominently; not a trustworthy physical reference.
- `label__dymo-tape-closeup__commons.jpg` - only two tape cartridges with brand text; no embossed lettering visible. `label__dymo-tape-message` covers Dymo much better.
- `tape-deco__washi-tape-shop-display__commons.jpg` - branded retail shelf; rolls too small to show tape surface, duplicates the pattern idea of `washi-tape-presentation`.
- `icon__single-hole-punch-grey__commons.jpg` - black-and-white photo of an unusual push-button punch, wrongly described as a plier punch; the blue desk punch covers the icon.
- `icon__lighters-colorful-white-bg__commons.jpg` - cluttered, brand-heavy row of transparent lighters; the match photo is a clearer burn-tool icon and burn-colour reference.
- `icon__glue-stick-open__commons.jpg` - heavily branded product shot, redundant with `icon__glue-stick-in-action`.
Fixed: the OLFA knife description (it said "slim yellow body"; the photo shows steel and black handles with brass thumbscrews). Several descriptions were extended with measured/estimated traits.
Added: 14 images to fill thin areas (texture had 1 image, tape had no masking-tape crepe close-up, nothing covered paper-built UI prototypes or Holiday trims).
Still thin / not found: a close-up of **coloured Dymo labels** (red/black tape with white letters), a **cork board** texture, a **kraft shipping tag with string close-up**, and a real **paper diorama** (Lumino City-style) with good detail. Openverse returned HTTP 429 for the whole audit and the Unsplash endpoint returned 401, and Wikimedia's search API was mostly "too busy", so only Commons category browsing worked.

Observations from the photos (estimates from viewing, not measured pixel values):
- Cutting mats in the photos are **teal-green** (roughly `#1E6B60`-`#2A7A6A`) with **pale cyan** grid lines, not the yellow-green of our first mock; heavy lines every 1 in, thin ticks every 1/8 in along the rulers, 45 deg diagonals. A used mat shows many short white scratch marks, mostly parallel to the grid. Our theme A uses a slightly warmer green `#4F7F57` for better white-text contrast (4.66:1); `#1F6F66` would give 5.9:1 with white and look closer to the real mats - recommend switching to it.
- Dymo labels: letters about 55-65% of tape height, caps only, tracking varies by +-15%, the clear tape looks frosted/smoky with age and picks up dirt along the edges; ends are square-cut with slightly rounded corners.
- Shipping tags: clipped corners at 45 deg, clip length about 12-15% of tag width; reinforcement ring outer diameter about 2.3x the hole.
- Torn paper: torn flaps curl towards the viewer and cast shadows 3-6x the paper thickness; the white fibre band is wider where the tear direction changes.
- Ransom-note cut letters (PVA photo): each letter cut as a loose rectangle with 1-3 mm margin of the source page colour, mixed font sizes (roughly 1:3 ratio), baseline jitter about 10-20% of cap height, a few letters rotated 3-8 deg.
- Match burn progression: red head -> yellow/orange flame -> charred black, swollen, porous head; bare wood stays pale right up to the char line, a good colour ramp for the burned-edge effect (pale paper -> tan -> brown -> black).
- (audit) Torn printed card (box flaps in two photos): the white/grey core band is 1-3 mm, appears only on the side that tore toward the viewer, is ragged at ~1-2 mm frequency and carries loose fibres; on the opposite side the print runs right to the edge.
- (audit) Torn posters: when several layers are pasted, each tear exposes white paper back first, then the next poster's print; tear holes are rounded-irregular, 2-20 cm, with flaps peeling outward. Layer count 3-6 - a good model for a "torn reveal" brush in the zine style.
- (audit) Glued-flat paper (glue stick, scanned snowflakes, Met album): shadows are hairline (<0.3 mm) or absent; any visible soft shadow means the piece is lifted (taped top, curled corner, foam pad). Use shadow softness as the main cue for "glued vs. loose".
- (audit) Taped note (washi photo): only the part below the tape lifts; shadow begins ~1 cm below the tape and grows toward the bottom corners.
- (audit) Masking tape: crepe ridges run across the tape width, 0.5-1 mm apart, irregular; tape peeled from a surface curls with a radius of roughly 3-6 mm and its underside is paler/more matte.
- (audit) Sticky-note UI prototype: four distinct paper colours were enough to separate panel levels; text is marker/handwriting; no note is perfectly square to the page (0.5-2 deg).
- (audit) Felt: fuzz features are 0.2-0.5 mm, very uniform; staples sit at random angles, 10-15 mm long, with small paper scraps trapped under ~20% of them.
- (audit) Doily: scallops ~16-20 per circle, 2-4 rings of holes, embossed bosses visible as soft highlights; the paper is thin enough to show the tablecloth through the holes only.

### Own demo files (outside the reference folder)
The HTML sources for the two own renders are in the agent scratchpad and may be cleaned up by the OS:
`%TEMP%\scratchpad\refs\13-ui-paper-craft\demo\css-svg-techniques.html` and `...\demo\ui-themes.html`.
The key values are reproduced in sections 1c and 7 so nothing is lost if the scratchpad is cleared. The theme render loaded fonts from `https://cdn.jsdelivr.net/npm/@fontsource/<name>/files/<name>-latin-400-normal.woff2`, which confirms the font files for all 15 fonts used there.

## 5. Link-only references and videos

### Games (copyrighted - look, do not copy assets)
- Tearaway GDC 2013 talk by Rex Crowle, "Building the Touchy-Feely World of Tearaway" (video on GDC Vault): http://www.gdcvault.com/play/1017845/Building-the-Touchy-Feely-World - watch for how paper flexes, folds, tears and crumples; printable real-paper versions.
- Tearaway customisation tool (cutting mat, pencil, eraser, scissors, layering): https://www.mediamolecule.com/blog/article/tearaways_papery_challenges_and_character_customisation
- Making of Tearaway (construction paper, no texture, small shadows under unglued paper, UI prototyped in paper): https://www.pocketgamer.biz/unfolding-story-the-making-of-tearaway/
- 17 things about Tearaway Unfolded (procedural thick edges, paper-prototyped menu): https://blog.playstation.com/archive/2015/10/06/17-amazing-things-you-probably-didnt-know-about-tearaway-unfolded - embedded video: https://www.youtube.com/watch?v=KAGs8jd_MH0 (watch edge thickness and torn-edge rendering).
- Tearaway imperfection interview: https://gamedeveloper.com/design/how-i-tearaway-i-s-emphasis-on-imperfection-made-the-game-more-personal
- Tearaway Christmas papercraft reindeer (holiday tie-in): https://blog.playstation.com/?p=94128
- Paper Mario Color Splash "Afterwords" (paper research, stacked sheets): https://gameinformer.com/b/features/archive/2016/12/28/afterwords-paper-mario-color-splash
- Iwata Asks: Paper Mario Sticker Star, "Going All Out With Stickers": https://www.nintendo.com/en-gb/Iwata-Asks/Iwata-Asks-Paper-Mario-Sticker-Star/Paper-Mario-Sticker-Star/2-Going-All-Out-With-Stickers-/2-Going-All-Out-With-Stickers--690537.html
- Paper Mario: The Origami King (overview, screenshots): https://en.wikipedia.org/wiki/Paper_Mario:_The_Origami_King and dev interview https://www.videogameschronicle.com/features/interviews/paper-mario-origami-king/
- Yoshi's Crafted World art-style interview (kindergarten, milk cartons, scale): http://nintendoeverything.com/yoshis-crafted-world-devs-on-the-art-style-kindergarten-inspiration-flip-side-gimmick-more/2/
- South Park: The Stick of Truth (construction-paper look, menu): https://en.wikipedia.org/wiki/South_Park:_The_Stick_of_Truth ; unused graphics (UI sprites): https://tcrf.net/South_Park:_The_Stick_of_Truth_(Windows)/Unused_Graphics
- LittleBigPlanet Popit menu: https://littlebigplanet.fandom.com/wiki/Popit_Menu?oldid=7302
- Lumino City (real paper model world): https://en.wikipedia.org/wiki/Lumino_City

### Web UI / technique write-ups
- Scrapbook / sticker UI trend rules: https://trends.daisyui.com/trend/scrapbook-sticker-ui/ and collage trend https://trends.daisyui.com/trend/collage/
- Retro scrapbook CSS tutorial (tape, torn note, washi, sticker, polaroid): https://drjulsgilliam.github.io/HTML-CSS-Visual-Playground/retro-scrapbook.html
- Codrops, SVG feTurbulence textures: https://tympanus.net/codrops/2019/02/19/svg-filter-effects-creating-texture-with-feturbulence/
- Zig-zag edges with CSS mask: https://css-tip.com/zig-zag-edge/ (3D variant https://css-tip.com/3d-zig-zag-edge/)
- CSS-Tricks jagged edge with repeated SVG / mask: https://css-tricks.com/?p=307852
- Tape on photos with pseudo-elements: https://accessun.github.io/2016/10/16/Make-a-Tape-Photo-by-CSS/ ; tape CodePen: https://codepen.io/kingkool68/pen/poORVzg
- Paper effects experiments (fold, tape, tear-off slips): https://dev.to/s_aitchison/3-experiments-with-css-paper-effects-2o56
- Sticky-note list tutorial: https://webdesign.tutsplus.com/create-a-sticky-note-effect-in-5-easy-steps-with-css3-and-html5--net-13934t
- Roughened image edges with SVG filter (CodePens): https://codepen.io/fguilleme/pen/MMyKXB , https://codepen.io/thebabydino/pen/LYgqPbQ
- MDN mask-image / multiple masks: https://developer.mozilla.org/docs/Web/CSS/mask-image , https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_masking/Multiple_masks
- Embossed/letterpress text-shadow technique: https://www.smashingmagazine.com/2012/07/20/letterpress-effect-fireworks-css/
- Paper-in-web-design showcase (older): https://www.webfx.com/blog/web-design/30-creative-examples-of-using-paper-in-web-designs ; scrapbook sites roundup (blocked our fetcher, open in browser): https://designmodo.com/scrapbook-website-design
- Commercial Framer components for torn notes / taped notes (paid, look only): https://www.framer.com/marketplace/components/papiratornnote/ , https://www.framer.com/marketplace/components/paper-note/
- Wikimedia standard thumbnail sizes (needed if the app ever fetches Commons images): https://www.mediawiki.org/wiki/Common_thumbnail_sizes

### Videos
- GDC Vault Tearaway talk (above) and the Tearaway Unfolded video embedded in the PlayStation Blog post (above).
- Gap: our web-search quota ran out before a YouTube sweep. Suggested searches for the user: "paper craft UI prototype", "stop motion paper cut out animation behind the scenes", "Tearaway Unfolded paper prototype", "Dymo label maker embossing close up", "washi tape tearing macro", "self healing cutting mat X-Acto cutting".
- Audit additions (search terms only, not verified links - the audit had no video search available): "paper prototyping usability test" (how real paper UIs are moved around and layered), "how to cut paper snowflakes" (fold + cut sequence for a Holiday tool preview), "pinking shears on paper" (zigzag edge close-up), "peeling masking tape slow motion" (curl and lift for the peel animation).

### Openly licensed sources that were wanted but not reachable during the audit
- Wikimedia Commons categories worth re-checking later for coloured Dymo labels and cork boards: `Category:Label makers`, `Category:Bulletin boards` (has `File:Bulletin Board Texture.jpg`, CC BY-SA 4.0 - original-file download was rate-limited), `Category:Paper models` (`File:Miniboxcity 072.jpg`, a printed paper-model city, viewed but too small/far for detail).

## 6. Open questions for the user
1. Default workspace: should the card sit on a **green cutting mat** (craft-desk realism) or on a neutral surface so the card colours are judged correctly? (We suggest the mat with a "neutral grey desk" toggle.)
2. Do you want the UI chrome to **change with the chosen project style** (kindergarten style -> crayon/construction-paper UI) or stay in one UI theme you pick separately?
3. How far should UI playfulness go: rotated labels and tape everywhere, or a calmer "pro tool" layout with paper materials only on panels and icons?
4. Should the reference-photo browser inside the app show these folders directly (with license/attribution overlays)?
5. Any Christmas-specific UI touches you want (gold foil labels, twine, snowflake punches, felt) or keep holiday elements to the card only?
6. Language of UI labels (English only, or also Norwegian/other)? Some decorative fonts lack extended Latin glyphs.
7. (audit) Should panels be separated mainly by **paper colour** (as in the sticky-note prototype photo, calmer) or by **visible shadows and lift** (more 2.5D, busier)? We suggest colour first, shadows only for floating things (menus, tooltips, dragged layers).
8. (audit) Do you want extra decorative edge cutters in the tool panel (pinking shears zigzag, scallop punch, doily lace) besides scissors / knife / tear / burn / fold?
9. (audit) For the Holiday UI theme: paper snowflakes and doilies as decoration - yes, or keep the UI free of seasonal ornaments?

## 7. UI design recommendations (themes)
All font packages below were verified to exist on the npm registry (version 5.3.x, OFL-1.1 or Apache-2.0). Contrast ratios computed with the WCAG 2.x formula.

### Theme A - "Kraft & Tape" (recommended default)
- Concept: card canvas on a green cutting mat; panels are kraft-card and cream cardstock pieces held with masking tape; tool names on Dymo labels; tooltips as shipping tags; layer list as a stack of paper strips.
- Palette: cutting mat `#4F7F57` (as rendered) or the more realistic teal `#1F6F66` (white text 5.96:1, cream `#F6F1C8` 5.2:1) + grid `#F6F1C8` / pale cyan at 35-55% alpha; kraft `#C9A574` / `#B98A5A`; cream card `#F3E9D2`; masking tape `#E9DDB5`; ink `#2B2116`; accent Dymo red `#B3122A`, Dymo black `#151515`.
- Contrast: ink on kraft card 6.85:1, ink on cream 13.1:1, ink on masking tape 11.6:1, Dymo white `#F4E9EA` on red 5.8:1, white on mat green 4.66:1 (ok for >=14 px bold only). **White on kraft `#B98A5A` is only 3.07:1 - never use white text on kraft.**
- Fonts: labels/headings `@fontsource/special-elite` (typewriter) or `@fontsource/courier-prime`; Dymo labels `@fontsource/rubik-mono-one` or `@fontsource/archivo-black` uppercase with letter-spacing; body `@fontsource/atkinson-hyperlegible` or `@fontsource/nunito`.
- Materials: masking tape (crepe stripes, torn ends), kraft speck texture, hole-reinforcement rings on tabs, string for tag tooltips.

### Theme B - "Construction Paper Kids" (kindergarten art time)
- Concept: everything is cut from saturated construction paper with wobbly scissor edges and white margins; glue-blob dots as bullets; crayon underlines for active state; big chunky buttons.
- Palette (accessible variants in brackets): red `#D7263D`, orange `#F46036`, yellow `#FFD23F`, green `#2E9E4F` [`#23803F` for text backgrounds], blue `#1B98E0` [`#1570B8`], purple `#6A4C93`, brown `#8A5A2B`, black `#1E1E1E`, manila background `#EED9A4`.
- Contrast: white on red 4.96, white on `#1B98E0` only 3.17 (use `#1570B8` 5.2), white on `#2E9E4F` 3.43 (use `#23803F` 4.96), black on yellow 11.5, black on orange 5.2, white on purple 6.85, black on manila 12.0.
- Fonts: `@fontsource/schoolbell`, `@fontsource/gochi-hand` or `@fontsource/patrick-hand` for short labels; body `@fontsource/andika` (designed for literacy) or `@fontsource/fredoka`; display `@fontsource/londrina-solid`.
- Cautions: large fields of saturated colour are tiring - keep the main background manila/white and use colour for pieces; never yellow text; minimum feature size for edges (Tearaway: construction paper "can't be cut into very small pieces").

### Theme C - "Newsprint Zine" (punk/ransom collage)
- Concept: photocopied newsprint panels, black ink, halftone dots, xerox speckle, staples, ransom-note headers cut from mixed fonts, fluoro-red accent stamps.
- Palette: newsprint `#E8E4D8`, ink `#111111`, grey halftone `#8C8A84`, accent red `#C8102E` (4.63:1 on newsprint; brighter `#E10600` is only 3.91:1 -> use for large shapes only), fluoro pink `#FF2E88` decoration only.
- Fonts: ransom headers mix `@fontsource/anton`, `@fontsource/abril-fatface`, `@fontsource/rubik-mono-one`, `@fontsource/special-elite`, `@fontsource/bebas-neue`, `@fontsource/alfa-slab-one`, `@fontsource/black-ops-one`; body `@fontsource/ibm-plex-mono` or `@fontsource/space-grotesk`.
- Cautions: ransom-note mixing only for headings of 1-3 words, never on buttons or menu items (screen readers are fine since it is real text, but scanning speed drops); no text on halftone areas; keep contrast >= 7:1 for body.

### Theme D - "Holiday Craft" (Christmas)
- Concept: cream cardstock panels, holly-green felt sidebars, red berry accents, gold-foil Dymo/sticker labels, twine, punched snowflakes, paper doily corners.
- Palette: holly green `#1F5135`, berry red `#B3202A`, cream `#F7F0E1`, kraft `#B98A5A`, gold foil gradient `#8C6A1F -> #E0C068 -> #9B7A2A`.
- Contrast: cream on green 8.1, cream on red 5.9, green on cream 8.1; **gold `#C9A34A` on cream is only 2.1:1 - gold is decoration only; light gold `#E0C068` on green is 5.2:1 for large labels**.
- Fonts: titles only `@fontsource/mountains-of-christmas` or `@fontsource/berkshire-swash`; body `@fontsource/lexend` or `@fontsource/nunito`; notes `@fontsource/caveat`.
- Cautions: red/green is the most common colour-blind confusion pair - never signal state (on/off, error/ok) by red vs green alone; add icons/text. Glitter/foil animations off under reduced motion.

### Theme E - "Midnight Felt" (dark mode)
- Concept: charcoal felt desk, pastel paper chips, white gel-pen and chalk annotations, metallic star stickers.
- Palette: felt `#24262B` (or navy felt `#1C2541`), cream paper `#F2E8CF`, coral `#E07A5F`, sage `#81B29A`, mustard `#F2CC8F`.
- Contrast on `#24262B`: cream 12.4, coral 5.1, sage 6.3.
- Fonts: `@fontsource/patrick-hand` labels, `@fontsource/atkinson-hyperlegible` body, `@fontsource/caveat` annotations.
- Cautions: felt fuzz noise must stay subtle (<4% luminance variation) or thin text shimmers; avoid pure black; put text on solid paper chips, not on the felt.

### Theme F - "Vintage Scrapbook" (Victorian ephemera)
- Concept: aged album pages (tan or pale sage-blue, see Met scrapbooks), hand-cut scraps with chamfered corners, photo corners, old glue stains, sepia ink handwriting.
- Palette: album tan `#CDB891` / `#D8C7A0`, sage-blue page `#CFE0D7`, paper scrap `#F3EBDD`, sepia ink `#3B2A1A`, faded gilt `#B08D3C`, glue stain `#D9B56B` at 30-50% alpha.
- Contrast: sepia `#3B2A1A` on `#E8DCC0` 10.1, `#4A3420` on aged `#CDB891` 6.0.
- Fonts: `@fontsource/eb-garamond` or `@fontsource/libre-baskerville` body, `@fontsource/old-standard-tt` headings, `@fontsource/special-elite` labels.
- Cautions: low-contrast sepia-on-tan looks authentic but fails quickly; keep body text >= 7:1 and decorative script out of controls.

### Cross-theme accessibility rules
- WCAG 2.2 target size >= 24x24 px (we recommend 32 px) regardless of the visual torn edge - the hit box is the un-distorted rectangle.
- Text rotation <= 2 deg; text never directly on photo textures.
- `prefers-reduced-motion`: disable peel/flutter/glitter; `prefers-contrast: more`: switch to flat paper colours without textures and with 2 px solid borders.
- Every icon has a text label or tooltip; tool state uses shape + colour, not colour alone.
- Theme switching should be a pure token swap (CSS variables for colours, textures, fonts, edge style) so the user can change theme or project style at any time.
