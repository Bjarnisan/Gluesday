# How people lay out a handmade card, and what Gluesday should do by default

Research written 22 Dec 2026. Nothing here changes the app. The recipes are also data in
`app/src/model/compositionRecipes.ts` (pure, not imported anywhere).

`SKILL_MODEL.md` says how well each job is done (cut, glue, tape, place, letter). This document is about **what the
maker meant to make**: where things go, how big, how many, which colours.

**Tags**

| Tag | Meaning |
|---|---|
| **[C]** | A source whose page was opened and read for this document. |
| **[S]** | Seen only as a web-search summary of the source. Check before relying on an exact figure. |
| **[M]** | Seen in a photo or scan in `references/` whose manifest says `photo` or `scan` and `ground-truth`. Judged by eye. |
| **[E]** | My estimate. No source. A starting value to tune by looking at cards. |

**Read this first.** No study was found that measures where children of each age put pieces on a card, how crooked
they stick them on purpose, or how many colours a crafter uses. The research gives the *direction* of change. **Every
number in sections 3 to 7 is [E]** unless tagged.

## 0. Principles

1. **Two kinds of disorder.** *Plan* (where the maker meant to put it) and *hand* (where it landed). `skillTasks.ts`
   has the hand: 3.3 mm and 8.5 degrees at Daycare. That is far too little to make a toddler's card. The child's
   card differs mostly in plan.
2. **A child does not do an adult layout badly. They do a different one:** one thing at a time, no whole-card plan,
   big what matters, stop when bored or out of pieces.
3. **Planning arrives late**, so margins, running out of room, balance and layering follow the planning ability of
   SKILL_MODEL B.1, not aim.
4. **More skill means more decisions, not only more neatness.** Master differs from Weekend crafter in hierarchy,
   layers and restraint. Making it only straighter does not show.
5. **The default (Weekend crafter) is a plain good card**: one focal thing, one greeting, a few accents, clear margin.
6. **A layout is a suggestion.** It never locks anything and never hides a tool.

## 1. What is known

### Children

- Young children tend to spread figures over the page with little relation between them; lining things up and
  centring with symmetry become the two organising principles by middle childhood, and alignment is used with more
  confidence at 5 to 6, while symmetry takes more planning (Golomb and Farmer 1983, as summarised) [S].
- At about 4 to 7 (preschematic) objects seem to float, placing follows importance and story, and nothing is to
  scale; a ground line and sky line organise the page at about 7 to 9 [C: LibreTexts, Artistic Development].
  Important things are drawn larger [S]. Age bands differ between sources.
- A very old survey of about 18,867 drawings found balance or symmetry in 0.5 % at age four, rising only to about
  5 % in older groups [S]. Old method; use only as "rare".
- First collages are pieces laid at random or on top of one another [S: a teacher's account using Lowenfeld's
  stages]. Toddlers often hold the glue in one spot [S].
- Scissors: snips at about 3, simple shapes about 4, neat round shapes about 6 to 7 [S: several therapy charts].
- Word spacing is not reliable before about kindergarten to first grade [S: therapy site, not peer reviewed].
  4 to 5-year-olds sometimes fail to keep letter size and spacing even [S]. A child may add letters wherever there
  is room [S: University of Alberta roadmap, one example].

### Adults and design

- People like a single object near the centre, and like a facing object to look *into* the frame: right-facing
  left of centre, left-facing right of centre (Palmer, Gardner and Wickens 2008) [S].
- The rule of thirds "seems to play only a minor, if any, role" in rated photographs and paintings (Amirshahi and
  others 2014) [S]. So centred layouts are not a beginner's fault.
- Symmetry is preferred by most people; liking for asymmetry rises with art training, though even the trained
  students still rated symmetry higher (abstract patterns, 79 students) [C: PMC5937629].
- Card-making advice: group related pieces rather than spreading them; leave space; do not fill every corner;
  remove rather than add; dry-fit before gluing; common faults are competing backgrounds and mismatched scale
  [C: Spellbinders, Card Layout Design for Beginners].
- A layer cut 1/4 inch smaller each way leaves a 1/8 inch (3.2 mm) border; 1/4 inch borders are also used [S: card
  makers' forum]. Common advice: two to five colours, odd numbers of accents [S: craft guides].
- Large text wants 3:1 contrast against what is directly behind it [S: W3C, written for screens, not print].
- Preschoolers like and name brown and grey least (Pitchford and Mullen 2005) [S]. Studies of how many colours
  children use disagree with each other [S], so the colour counts below are estimates.

### What the real photos show [M]

| Photo (`references/...`) | What it shows about composition |
|---|---|
| `01-scissors-cuts/kid-cut__red-things-homework-collage` | Even with printed boxes a child's cut-outs overflow them, cover printed words and sit off centre. Handwriting fills the space differently in each box; one word is repeated larger in the empty space below. |
| `06-glue-adhesives/kids-collage__school-collage-torn-blue-paper-cut-sun` | A school child: ground, sea and sky bands to the edges (overhanging, uneven), sun top left, one tree one side, one figure near the centre, a small caption squeezed into a free patch at the left. No margin at all. |
| `06-glue-adhesives/kids-collage__dense-mixed-collage-paint-glitter-specks-foil` | The other extreme of play: every square centimetre covered, many layers, no focal point. |
| `12-christmas-paper-crafts/kids__cp-tree-hat-candycane` | Dots on a tree: 7 dots, spread fairly evenly, none lined up. A second ornament: about 40 small dots filling a disc, not quite to the rim. Children add *many small* things as readily as few big ones. |
| `22-layer-contact-glue-soak/tissue-overlap__kids-tissue-squares-apple-on-card` | Pieces overlap freely and cross the drawn outline; same colours clump. The word is at the top, centred, adult-neat. |
| `12-christmas-paper-crafts/card__homemade-christmas-cards` | Home-made cards, mixed skill: nearly all have **one** motif, 1 to 3 colours plus the stock, large free areas. Words go in a corner or along the top. A thin ruled or gold border 5 to 8 % in. Three pigs in a loose triangle. |
| `07-tapes-fasteners/layering__aperture-xmas-cards-felt-ribbon-gems` | One or three motifs, centred in a window; a ribbon with words down the side or along the top; small dots spaced round evenly. |
| `12-christmas-paper-crafts/papercut__glitter-snowflakes-card` | Three pieces, three sizes, a triangle, one running close to the edge; about two thirds of the card empty. |
| `11-cutout-lettering/hand-cut__merry-cut-from-patterned-paper-card` | Words as the whole card, in four stacked bands with a ribbon behind one; one word very large, small words between; margin under 5 %. |
| `11-cutout-lettering/hand-cut__printed-letters-cut-out-xmas-card` | Two words on two curved strings, letter gaps very even except one tight pair; two trees of unequal size as a frame; signature low and off centre. |
| `12-christmas-paper-crafts/card__tarjetas-navidad` | Skilled scrap work: a tall central garland with a mirrored field of small shapes, or layered panels with accents on two opposite corners. |
| `12-christmas-paper-crafts/papercut__snowman-card` | One big figure filling the panel and cut off by its lower edge, a mat with unequal side borders. |

## 2. What changes with skill (the model)

| Decision | Youngest | Middle | Best |
|---|---|---|---|
| Plan | One piece at a time | A main thing, then fill | The whole card dry-fitted first |
| Position | Scattered, drawn to the middle | Rows, pairs, corners, a ground line | Deliberate centre, third or corner cluster |
| Size | Set by interest, by the pieces at hand | Main thing bigger | Three clear steps of size |
| Overlap | Accidental, clumped | Mostly avoided | Deliberate layers |
| Edge | No notion of it | Touches or crowds it | An equal margin |
| Words | Written where there is room | From the left, shrinking at the end | Laid out before gluing |
| Colour | Whatever is picked up | Bright, many | Few, one accent repeated |

## 3. Per level (all [E]; "S" = the card's short side)

The first block is encoded as `LEVEL_STYLE` in `compositionRecipes.ts`.

| Number | Daycare | Kindergarten | Weekend crafter | Master | God-like |
|---|---|---|---|---|---|
| Fillers kept (of the recipe's) | 0.6 to 2 x | 0.8 to 1.6 x | as recipe | 1 to 1.5 x | 1 to 1.5 x |
| Pieces besides letters | 2 to 12 | 3 to 9 | 3 to 6 | 4 to 10 | 4 to 10 |
| Size factor per piece | 0.6 to 1.4 | 0.8 to 1.25 | 0.95 to 1.05 | exact | exact |
| Focal piece, long side, % S | 25 to 65 | 35 to 60 | 50 to 70 | 50 to 75 | 50 to 75 |
| Filler long side, % S, at most | 26 | 20 | 18 | 21, in three steps | as Master |
| Plan scatter around the slot, SD % S | 12 | 6 | 1.5 | 0.4 | 0 |
| Fillers drawn to the middle | 0.45 | 0.2 | 0 | 0 | 0 |
| Chosen tilt SD / most, degrees | 35 / 90 | 10 / 30 | 2 / 8 | 0 / 6 | 0 / 0 |
| A shape with "up" stuck any way | 30 % | 5 % | never | never | never |
| Overlap between pieces | up to 60 % of a small piece | up to 30 % | 0, or 10 to 25 % on purpose | 0, or 15 to 35 % in layers | as Master |
| Words covered by one piece, most | 10 % | 4 % | 0 | 0 | 0 |
| Least distance to the edge, % S | -4 (may hang over) | 0 | 5 | 6, equal all round | 6, exact |
| Least gap when not overlapping, % S | none | none | 3 | 3 | 3 |
| Mat border, mm | none | 2 to 12, unequal | 3.2, unequal by under 1 | 1.5 to 3, double mat | exact |
| Capital height of greeting, % S | 10 to 22 | 10 to 18 | 9 to 15 | 8 to 15 | 8 to 15 |
| Size spread between letters | +-35 % | +-18 % | +-5 % | +-1 % | 0 |
| Paper colours, stock included | 4 to 8 | 4 to 6 | 3 to 5 | 3 to 4 (+ a metal) | 3 to 4 (+ a metal) |
| Words against their ground, least | 1.6:1 | 2:1 | 3:1 | 3:1 | 4.5:1 |
| Balance: visual weight off centre, most | free | 15 % | 8 % | 5 % | 3 % |
| Typical layouts | scatter, pile, one big thing | row of three, one big thing, picture on the ground | centred picture, framed, strip down the side | thirds, triangle, corner cluster, framed with double mat, bands | as Master, on an exact grid |
| Typical mistakes | pieces in a heap; upside down; hanging over; words over pictures; most of a side empty | everything in the bottom half or in the corners; row that slopes; word squeezed at the end; no margin | dead centre and a little small; mat borders unequal; accents evenly sprinkled; two things touching | (rare) too much on it; one accent too weak to read | none |

A *habit per seed* should pick the child's way once per card: "a few big things" or "lots of small things", "starts
top left" or "starts in the middle". One card must be consistent with itself.

## 4. Words

SKILL_MODEL C.18 covers turn, baseline drift, crowding the end of a line and damaged letters. What it does not
cover is **what happens when the word does not fit**, and the app's `fonts/layout.ts` has no wrapping: it breaks only
at typed line breaks.

| Level | Size is chosen | Letter gap, share of capital height | Word gap | When the next letter would cross the margin |
|---|---|---|---|---|
| Daycare | by the first letter, no measuring | 0 to 0.5, uneven | often none, or as wide as a letter | squeeze gaps to zero, shrink the rest down to 60 %, then carry on underneath wherever there is room, even mid-word |
| Kindergarten | by eye, too big | 0.05 to 0.35 | 0.2 to 0.8, uneven | gaps to 15 % of normal, shrink to 75 %, then the whole last word drops to a new line; never mid-word (a word longer than a line is made smaller) |
| Weekend crafter | to fit, roughly | 0.08 to 0.16 | about 0.45 | break between words; at most one line shrinks its last letters by up to 12 %, about 1 line in 150 (C.18) |
| Master | dry fit, centred | optical, even | even | never happens: relays the lines or changes size first |
| God-like | exact | exact | exact | never |

Rules at every level [E]: letters never swap places; reading order stays top to bottom, left to right; a typed line
break is kept; the text is never cut off or shortened. Line choice for adults is already well specified in
`MINIMAL_VERSION.md` 6.4 (on branch `team/minimal-spec`); use it, do not write a second one. Capital height below
8 mm means cut letters are too small to make by hand (same document) [E].

## 5. Colour (all [E] except as tagged in section 1)

- **Youngest:** drawn independently from the bright stock colours; neighbours may be the same colour and vanish
  into each other; brown and grey rarely [S].
- **Kindergarten:** bright primaries and green; a tree green and a heart red (object colour) more often than not.
- **Weekend:** card stock, one main colour, one second, one small accent. The greeting uses a colour already there.
- **Master:** two close hues and a neutral, one accent used in exactly 2 or 3 places (that repetition carries the eye),
  a metal or glitter only on the smallest pieces.
- **Every level:** a filler is never the exact colour of what it lies on (contrast under 1.3 is skipped from Weekend
  up, as `MINIMAL_VERSION.md` 5.5 already says).

## 6. Recipes

Positions are the **centre** of a box, x in % of card width and y in % of height; size is width x height in % of the
same. A piece is fitted inside its box keeping its shape. Cards are taken as 5:7. Slots are listed in gluing order.

**Roles.** `focal`: the photo, or the main shape. `greeting`: the words. `filler`: small accents. `mat`: paper behind
the focal piece. `strip`, `ground`: bands of paper that may run to the edge.

**The three kinds of card**

| Card | focal | greeting | if a slot has nothing |
|---|---|---|---|
| Photo | the photo (cut out or cropped) | words | no words: the focal box grows down over the greeting box |
| Shapes | the theme's main shape | words | same |
| Text only | none; use the recipe's *words only* box for the words; `focal` and `mat` become the panel behind the words or are dropped | | fillers stay outside the words box |

Weights are how often "Surprise me" picks the recipe per level (0 = not by itself; the user still can). Only
overlaps between `filler` and `focal` in `framed` and `corner-cluster` are meant.

**1. `hero-over-words`** One big thing, words under. D/K/W/M/G 3/3/3/2/2.
- Portrait: focal 50,40 70x50; greeting 50,80 84x20; filler 12,8 12x8; filler 88,8 12x8; *words only* 50,50 84x56
- Landscape: focal 50,39 52x62; greeting 50,83 84x20; filler 11,18 11x16; filler 89,18 11x16; *words only* 50,50 82x62

**2. `words-over-hero`** Words on top, picture standing below. 2/3/3/2/2.
- Portrait: ground 50,92 100x16; greeting 50,18 84x24; focal 50,62 62x56; filler 10.5,84 11x12; filler 89.5,84 11x12; *words only* 50,44 84x64
- Landscape: ground 50,90 100x20; greeting 50,18 84x22; focal 50,63 48x60; filler 13,74 12x18; filler 87,74 12x18; *words only* 50,46 84x58

**3. `framed`** Picture on a mat, words under. 1/1/3/3/3.
- Portrait: mat 50,38 76x62; focal 50,38 70x58; greeting 50,84 80x16; filler 83,67 16x11; *words only* 50,50 66x62
- Landscape: mat 50,42 66x72; focal 50,42 62x66; greeting 50,87 70x15; filler 84,66 12x17; *words only* 50,50 64x64

**4. `thirds`** Off centre, words opposite. 0/1/2/3/3.
- Portrait: focal 39,39 62x56; greeting 57,81 72x20; filler 83,14 17x12; filler 83,31 10x7; *words only* 45,40 74x52
- Landscape: focal 33,50 50x80; greeting 77.5,67 33x36; filler 83,20 14x20; filler 68,30 8x12; *words only* 43,45 70x56

**5. `side-strip`** Coloured strip down the side. 1/1/3/3/2.
- Portrait: strip 13,50 14x100; focal 59,40 66x56; greeting 59,82 66x18; filler 13,14 10x7; filler 13,29 10x7; filler 13,44 10x7; *words only* 59,50 66x64
- Landscape: strip 12,50 12x100; focal 56,42 66x66; greeting 56,86.5 72x16; filler 12,20 8x12; filler 12,40 8x12; filler 12,60 8x12; *words only* 57,50 70x66

**6. `row-of-three`** Three alike in a row (focal is the middle one; a photo takes the middle). 2/4/2/1/2.
- Portrait: greeting 50,20 84x26; focal 50,57 26x26; filler 20,59 26x26; filler 80,59 26x26; strip 50,80 88x4; *words only* 50,40 84x56
- Landscape: greeting 50,21 84x28; focal 50,61 24x38; filler 21,63 24x38; filler 79,63 24x38; strip 50,87 88x5; *words only* 50,44 84x60

**7. `triangle-scatter`** Three sizes in a triangle. 2/2/2/3/3.
- Portrait: focal 61,27 56x40; filler 24,63 36x26; filler 70,62 30x21; greeting 50,86 84x15; *words only* 50,45 80x56
- Landscape: focal 68,36 40x56; filler 20,30 24x34; filler 36.5,62 18x24; greeting 50,87 84x16; *words only* 50,45 78x60

**8. `bands`** Stacked bands of words. 1/2/2/3/3.
- Portrait: strip 50,50 100x16; greeting 50,23 86x28; focal 50,50 40x20; strip 50,80 100x28; filler 14,80 12x9; filler 86,80 12x9; *words only* 50,46 86x70
- Landscape: strip 50,56 100x18; greeting 50,23 88x32; focal 50,56 24x28; strip 50,82 100x26; filler 12,82 9x13; filler 88,82 9x13; *words only* 50,48 86x70

**9. `wreath`** Small things around the words (a border made of pieces). 1/2/2/2/3.
- Portrait: greeting 50,50 64x34; focal 50,19 34x22; filler 17,24 17x12; filler 83,24 17x12; filler 17,76 17x12; filler 83,76 17x12; filler 50,84 17x12; *words only* 50,50 64x40
- Landscape: greeting 50,54 52x36; focal 50,19 22x28; filler 17,24 13x18; filler 83,24 13x18; filler 17,84 13x18; filler 83,84 13x18; filler 50,86 11x15; *words only* 50,52 56x52

**10. `corner-cluster`** Cluster in one corner, words in the other. 0/0/1/3/3.
- Portrait: strip 50,66 100x10; focal 39,35 62x52; filler 68,55 30x21; filler 20,60 18x13; greeting 56,83 74x17; *words only* 52,40 76x50
- Landscape: strip 50,68 100x12; focal 29,42 44x68; filler 48,61 22x30; filler 16,74 13x18; greeting 77.5,35 31x40; *words only* 52,40 76x52

### How a level changes a recipe

| Step | Daycare | Kindergarten | Weekend | Master | God-like |
|---|---|---|---|---|---|
| Mirroring the recipe (seed) | either | either | either | either; a facing subject looks inward | as Master |
| Mat, strip, ground | left out more often than not; if used, overhanging and crooked | ground line kept, mats uneven | as listed | plus a second mat or a thin second strip | as Master, exact |
| Fillers | count and size from section 3; any order; may land on the words | rows and pairs straightened less than the adult's, mirrored pairs | as listed | a second smaller tier near the focal piece, one accent raised on a pad | as Master on a grid |
| Gluing order | random; words may be glued first and covered | back to front, mostly | back to front | back to front | back to front |

## 7. "Arrange for me" (proposed order of work)

1. Sort the pieces: the photo or largest picture is `focal`; text is `greeting`; small shapes and stickers are
   `filler`; large rectangles are `mat`, `strip` or `ground`. Locked and hidden pieces are obstacles, not moved.
2. Pick a recipe by level weight and seed, among those whose slots can take what is there. Extra fillers share the
   filler slots in clusters (youngest) or a second ring (others). A second text piece is a signature: low, one side.
3. Fit each piece to its box, then apply the level: size factor, pull to the middle, plan scatter, chosen tilt.
4. From Weekend up run a check: margin, words uncovered, gap or clear overlap, balance. Move the smallest
   offender first; never move the words to suit a filler. Daycare and Kindergarten only check that every piece's
   centre is on the card and the words-covered limit holds.
5. Then the hand: `place.piece` slip and turn from `skillTasks.ts`. Keep it separate so it can be replayed.
6. Deterministic from (recipe id, seed, level). Store `{ v: 1, recipe, seed, mirrored }` as the version seam.

A "Surprise me" that only redraws the seed changes too little. Each press should change at least one of recipe,
mirroring or colour set.

## 8. How this fits the minimal version's spec

`MINIMAL_VERSION.md` already has five layouts in mm, word fitting and decoration places. These recipes widen that
set; they do not replace its photo cropping or word fitting. Points to settle when it is built:

- It spends skill on margin, mess, turn and slip, keeps the **same layout** at every level, and notes itself that
  Master looks like Weekend crafter. Sections 3 and 6 are the missing difference: asymmetric recipes, three size
  steps, double mat, an accent colour repeated.
- It gives children about 70 % as many decorations, 15 % larger. Real children's work goes both ways [M]; let the
  seed pick "few big" or "many small".
- It fits words perfectly at child levels. Section 4 and SKILL_MODEL C.18 say a child runs out of room.
- It keeps every piece 2 mm inside. A Daycare card may hang over (owner question in the research report).

## 9. What could go wrong, and what the user must control

**Risks**

| Risk | Guard |
|---|---|
| Arrange destroys an hour of the user's placing | One undo step for the whole thing; locked pieces stay; a clear name in History |
| A face or the main subject is covered | A keep-clear area from the cut-out mask or face box; never more than 10 % of the photo, 0 % of a face from Weekend up |
| Child levels read as a bug, not as a child | Keep words mostly uncovered; one habit per card; a note "arranged like Daycare" in History |
| Re-arranging tears glued pieces or leaves peel marks | Arrange is a layout act, not peeling: dry-fit, no marks (as MINIMAL_VERSION 5.7) |
| Changing the skill later silently moves things | Never. Skill changes how pieces are made; positions change only when the user presses Arrange |
| Recipes feel like templates; all cards look alike | Ten recipes x mirroring x seed; never the same recipe twice in a row |
| Very long words, very wide photo, 30 stickers | Fall back: words take the text-only box; fillers cluster; say what was left where it was |
| Tests pass, cards look wrong | A contact sheet of recipes x levels x both orientations, looked at by eye before it ships |

**The user keeps:** the words exactly as typed, the photo's crop, which pieces exist (Arrange never adds or deletes
on a card the user built), locked pieces, their chosen colours, "another one", and undo. No level and no recipe
disables anything.

## 10. What the renders taught (22 Dec)

`compose.ts` (this branch, not wired in) does sections 6 and 7; `composition-sheet.mjs` renders one recipe at the five
levels. Where the pictures disagreed with the plan above, the code follows the pictures:

- A child's main shape in a random colour can vanish into the card stock. Colour must be checked against what is under
  it at **every** level.
- Accents sized by the recipe box alone were far too big next to a main shape: they need a longest-side limit.
- A card of words in bands needs one band behind every second line, placed from the lines, not from fixed slots.
- Master on a recipe that is already off centre (thirds, corner cluster, triangle) keeps its places and only steps the
  sizes. Adding the Master cluster on top looked random.
- Master needs something visible on a symmetrical recipe too: pinstripes beside each band, or a second smaller ring.
- A child's main shape or photo must give the words some room, and accents must not hide the main thing.
- A plain disc reads as a blob. Metal and accents look better as stars or flakes.

## 11. Sources

- LibreTexts, Artistic Development: https://socialsci.libretexts.org/Courses/Irvine_Valley_College/Creative_Development_in_Young_Child_(HD131)/03:_Artistic_Development
- Golomb, research overview (reached through search): https://www.researchgate.net/scientific-contributions/Claire-Golomb-2031700043
- Early drawing survey: https://brittlebooks.library.illinois.edu/brittlebooks_closed/Books2009-07/mccast0001chidra/mccast0001chidra.pdf
- Children and collage: https://robinbrooksart.com/children-and-collage-some-thoughts-from-the-elementary-classroom/
- Scissor ages: https://pathways.org/when-will-child-use-scissors and https://www.gatesheadhealth.nhs.uk/resources/scissor-skills/
- Word spacing: https://www.tinyhandsot.com/spacing-between-words-in-handwriting
- 4 and 5-year-olds' drawing and name writing: https://www.researchgate.net/publication/249744087
- Writing roadmap: http://www.theroadmap.ualberta.ca/spellings/parents/37-48
- Palmer, Gardner and Wickens 2008: https://palmerlab.berkeley.edu/pdf/PalmerGardner&Wickens-1.pdf
- Amirshahi and others 2014: https://pub.inf-cv.uni-jena.de/cite/amirshahi2014evaluating
- Symmetry and art expertise: https://pmc.ncbi.nlm.nih.gov/articles/PMC5937629/
- Card layout advice: https://spellbinders.com/blogs/spellbinders-blog/card-layout-design-for-beginners
- Layer sizes: https://www.splitcoaststampers.com/forums/general-stamping-talk-17/dimensions-there-such-thing-425393/
- Contrast: https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html
- Colour naming and preference: https://www.mvr.mcgill.ca/Kathy/PDF-05-09/Pitchford-Mullen-2005.pdf
