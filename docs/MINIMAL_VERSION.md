# Minimal version: pick an occasion, get a finished card

Status: approved by the owner on 22 Dec 2026 and being built (answers and changes: section 12). This text is the plan; no app code was written when it was made. The pictures of screens are mock-ups. The cards in them are real renders by the existing app, made with the rules below by a prototype script (`docs/mockups/minimal/sample-cards.mjs`).

Owner's request: "a minimum version where I want as little choice as possible. Just good defaults depending on theme and skill level picked".

Words used here:

- **Theme**: the occasion a person picks (Birthday, Christmas...). It is not a *style* (Cut & Glue, Scrapbook...), which the app already has. A theme uses one style underneath.
- **Skill**: the five levels Daycare 0, Kindergarten 0.25, Weekend crafter 0.5, Master paper artist 0.75, God-like 1.
- **Recipe**: the stored data of one theme.
- **Seed**: the number that makes one result differ from the next. The same seed gives the same card.
- **[estimate]** marks a number that comes from judgement, not from a measurement or from existing code.

---

## 1. What it is, for whom, and the promise

**Promise: say what the card is for, and it is already made. Add your words and your photo if you like.**

It is for a person who wants one card today and does not want to learn a program: a parent, a grandparent, someone who sends three cards a year. It is also the first five minutes for someone who later wants the full app.

It is not a wizard. A wizard asks first and shows the result last. Here the result comes first, and each answer changes a card the person already sees.

Why this shape, from pages that were opened and read:

- People mostly keep what is preselected, and a prefilled value also shows what is expected ([NN/g on defaults](https://www.nngroup.com/articles/the-power-of-defaults/)). So every field is filled in, and the default must be good enough to send.
- People use an imperfect automatic result more, and are happier with it, when they can change it even a little ([Dietvorst and others, 2018](https://ideas.repec.org/a/inm/ormnsc/v64y2018i3p1155-1170.html)). So pieces can be moved and swapped, and nothing more is needed for trust.
- Automatic results need editing, undo and a way over to doing it by hand ([Google PAIR guidebook](https://pair.withgoogle.com/chapter/feedback-controls/)). So: Undo, earlier cards kept, and the full app one click away.
- Many options hurt most when the person has no clear wish and wants little effort ([Chernev and others, 2015](https://www.kellogg.northwestern.edu/academics-research/research/detail/2015/when-product-assortment-leads-to-choice-overload-a-conceptual/)). That describes this person.
- PowerPoint Designer reads the content and offers finished layouts ([Microsoft](https://support.microsoft.com/en-us/powerpoint/create-professional-slide-layouts-with-designer)); Shutterfly fills a book from an occasion and photos ([Shutterfly](https://www.shutterfly.com/ideas/how-to-organize-photos-for-a-photo-book-using-ai/)). Both start from content and an occasion, not from settings.

---

## 2. The flow

Pictures are made by `docs/mockups/minimal/flow.mjs` (how: section 13).

| # | Picture | What happens | What the person does |
|---|---|---|---|
| 1 | `flow-1-pick-occasion.png` | Ten small real cards. The first one follows the date. | Clicks one. **Decision 1.** |
| 2 | `flow-2-card-is-ready.png` | A finished card with the theme's greeting. It can be saved now. | Nothing, or goes on. |
| 3 | `flow-3-own-photo-and-words.png` | The card is laid out again as words or a photo come in. | Types and drops a photo. **Decision 2.** |
| 4 | `flow-4-other-skill.png` | The same card made by another hand. | Clicks a level, or leaves Weekend crafter. **Decision 3, optional.** |
| 5 | `flow-5-fix-one-thing.png` | Clicking a piece shows its few actions beside the card. | Only if something is disliked. |
| 6 | `flow-6-another-one.png` | A different card with the same content. Earlier ones stay on the left. | Only if wanted. |
| 7 | `flow-7-saved.png` | The picture is saved. Three ways on. | Done. |

Fewest steps: click a theme, click Save picture. **One decision, two clicks.** With own words and photo: two decisions. With another skill: three.

Rules for the screens:

1. No screen is empty and no screen waits for an answer. The card is complete at every moment.
2. There is no Next button and no Apply button.
3. The card redraws 0.6 s after the last key press [estimate], not at every key. While a new one is made the old one stays, with "Making your card" under it. No blank screen and no spinner on the card.
4. The words box holds the greeting, selected, so typing replaces it. Emptying the box removes the words from the card.
5. The strip of actions sits beside the card, never on top of the words or the face.
6. These are never shown here: "Dry fit", "Loose", "AI offline", layer, mask, dpi, seed, style.
7. On a narrow screen the card is on top and the sheet under it. Save picture stays visible.
8. Everything works by keyboard and has a spoken name. Theme tiles and skill tiles are two radio groups. A card is described as "Birthday card, Weekend crafter, words: Happy birthday Ella".

**Time.** The target is a finished card in under a minute. It has not been tested with people. What was measured: making and drawing one card took 0.5 to 8 s once the page was warm. The first card after the page was opened mostly took 11 to 19 s. This was on a very busy computer, with the picture saved at 60 % of full print size. Such a first card is too slow to feel instant. See section 9, part 8.

---

## 3. The choices

### What stays

| Choice | Why it must be asked | If not answered |
|---|---|---|
| **Theme** (10) | The program cannot guess the occasion. It decides more of the look than anything else. | Cannot be skipped, but the likely one comes first |
| **Words** | Only the person knows the name. | The theme's greeting |
| **Photo** (up to 3) | Only the person has it. | A card with words and decorations |
| **Skill** (5) | The owner asked for it. It is a matter of taste that no content reveals, and it changes the whole card. | Weekend crafter |

That is **4 settings against about 55** met on the same way through today's app at its Simple level, and **26 clickable things against 298**. Today's numbers were counted in the running app: New card, cutting mat, photo, lettering, Style, Render and Export, making the same dog and "Happy birthday Ella" card. The minimal numbers are counted from the mock-ups: 12 on screen 1 and 14 on screen 3.

Skill is on the second screen, not the first. A name such as "Master paper artist" says little to a new person, but the same card made by another hand says it at once.

### What is an action, not a choice

Another one, Undo, Save picture, Print, Other occasion, Open in full Gluesday. Each does one thing at once.

### What is removed

Card name, card size, style, card paper and colour, editing mode, cutting tool, cut quality, margin, holes, paper of each piece, print method, wrinkles, age, glue kind and amount, mess, lift, pressing, height, lettering font, letter size, spacing, alignment, letter colours, backing, tape, glitter, stickers, groups, layers, photo colours, table, lights, room, camera look, paper texture, edge effects, desk scraps, file type, export size, AI settings. Section 5 says how each is decided.

Two that were hard to leave out:

- **Colour.** People have favourite colours. "Another one" goes through three card colours per theme, and a click on the card offers the same three (section 7).
- **Card size.** Fixed at 5 x 7 in (127 x 178 mm), today's default. See question 2.

---

## 4. The themes

Ten, in two rows of five. More than that no longer fits one screen without scrolling.

### 4.1 Order

Fixed order except the first place. The first tile is the theme that fits the date and carries the word "Soon". It extends the existing `seasonOf(date)`: Christmas from 15 November to 24 December [estimate], otherwise Birthday, which fits every day. A tile never disappears, so a person finds it again.

### 4.2 Recipe table

Every theme has **three colour sets** (A, B, C). Set A is used first, unless the photo decides otherwise (5.2). All letters reach a contrast of at least 4.1 against their card; this was calculated for all 30 sets.

| Theme | Set A: card / letters | Set B | Set C | Decoration colours | Card paper |
|---|---|---|---|---|---|
| **Christmas** | `#1f4d37` / `#f7efdc` `#f0c75e` | `#b3202c` / `#fff6e0` `#f6d27a` | `#f3ead6` / `#b3202c` `#1f4d37` | cream, gold, soft green, red | cardstock |
| **Birthday** | `#fbf3df` / `#c8102e` `#1d4e89` `#1f7a4d` | `#bfe0ee` / `#c8102e` `#1b2f5b` | `#f7c948` / `#a3123a` `#1b2f5b` `#17603d` | red, yellow, blue, green, pink | cardstock |
| **Thank you** | `#e9d5b3` / `#8c2f39` `#2f5d50` | `#f6d6c8` / `#8c2f39` `#2f5d50` | `#2f5d50` / `#f6ead2` `#f2c063` | coral, green, amber, cream | kraft (A), cardstock (B, C) |
| **Invitation** | `#1d3557` / `#f4efe2` `#e8b23a` | `#f4efe2` / `#1d3557` `#b23a48` | `#6b2d5c` / `#fbeedd` `#f2c14e` | gold, coral, cream, light blue | cardstock |
| **New baby** | `#cfe3ea` / `#2b5f7c` `#a8455c` | `#fbe6d4` / `#2b5f7c` `#a8455c` | `#dfead0` / `#2f5d50` `#8a4a63` | cream, soft yellow, soft pink | cardstock |
| **Wedding** | `#f8f3e8` / `#4f6b57` | `#dfe6dc` / `#3f5a48` | `#2f4a3e` / `#f8f3e8` `#e3c878` | gold, blush, two leaf greens | watercolor |
| **Get well** | `#fdeeb8` / `#b8401c` `#2c6e49` | `#cfe8ef` / `#b8401c` `#1f5f73` | `#fbd9cf` / `#9c2f1f` `#2c6e49` | orange, coral, green, white | cardstock |
| **Congratulations** | `#125a5c` / `#ffd166` `#fff6e0` | `#fff1cf` / `#125a5c` `#b8321f` | `#c23b2e` / `#fff6e0` `#ffe08a` | gold, coral, cream, mint | cardstock |
| **Thinking of you** | `#e6e2d8` / `#44546a` | `#d5dde0` / `#3b4a5c` | `#3d4a5c` / `#efe9dc` | two grey greens, dusty lilac, straw | watercolor |
| **Just because** | `#f5f1e6` / `#1f3f99` `#c8321f` | `#f7c9d4` / `#1f3f99` `#a3201f` | `#1f3f99` / `#f5f1e6` `#f2c230` | blue, red, yellow, green, pink | watercolor |

New baby is not blue for boys and pink for girls. The three sets are free of that, and nobody is asked.

| Theme | Base style | Decorations (in order) | Lettering: child / Weekend / Master and up | Star or heart accent |
|---|---|---|---|---|
| Christmas | cutglue | snowflake, star, tree; with photo: mat behind it | kinder-wobble / snip-block / stencil-cut | yes |
| Birthday | cutglue | bunting, balloon with knot, star, hill | kinder-wobble / snip-block / pinked-block | yes |
| Thank you | cutglue | flower with centre, leaf | kinder-wobble / snip-block / stencil-cut | no |
| Invitation | cutglue | bunting, dots, star | kinder-wobble / snip-block / origami-facet | yes |
| New baby | cutglue | moon, cloud, star, heart | kinder-wobble / snip-block / stencil-cut | yes |
| Wedding | cutglue | two hearts, leaf sprays | kinder-wobble / snip-block / origami-facet | one heart only |
| Get well | cutglue | sun with centre, cloud, flower, leaf | kinder-wobble / snip-block / stencil-cut | no |
| Congratulations | cutglue | rosette (sun and circle), star, dots | kinder-wobble / snip-block / pinked-block | yes |
| Thinking of you | cutglue | one flower on a stem of leaves | kinder-wobble / snip-block / stencil-cut | **never** |
| Just because | matisse | leaf, heart, sun, dots | kinder-wobble / snip-block / stencil-cut | no |

Child means Daycare and Kindergarten. The accent is glitter paper at Weekend crafter, foil at Master and up, and plain paper for children.

`folded-ribbon` was tried for Wedding at Master and dropped: its pale back side vanished against the pale card and the words could not be read. This is why a font is approved for each theme and level by looking at a picture, not from a list.

### 4.3 Greeting, layouts and what the theme says about materials

| Theme | Norwegian | English | Layouts allowed (6.1) |
|---|---|---|---|
| Christmas | God jul | Merry Christmas | framed, cut-out, words, side by side, several |
| Birthday | Gratulerer med dagen | Happy birthday | cut-out, framed, words, side by side, several |
| Thank you | Tusen takk | Thank you | words, framed, side by side, several |
| Invitation | Du er invitert | You are invited | words, framed, side by side |
| New baby | Velkommen til verden | Hello little one | framed, words, side by side, several |
| Wedding | Til brudeparet | Just married | words, framed, side by side |
| Get well | God bedring | Get well soon | words, cut-out, framed, side by side |
| Congratulations | Gratulerer | Well done | words, cut-out, framed, side by side |
| Thinking of you | Vi tenker på deg | Thinking of you | words, framed |
| Just because | Hei du | Hello you | cut-out, words, framed, side by side, several |

- A greeting never contains an invented name, because the card may be sent untouched.
- A greeting has no exclamation mark. In `snip-block` it looks like a capital I ("HEI DUI"). That is a small fault to mend in the font.
- "Thinking of you" is also used when someone has died. It has no glitter, foil, tape, dots, stars or jokes at any skill, and never a cut-out figure.

| Theme | Glue | Tape | Table shown | Light | Camera look |
|---|---|---|---|---|---|
| All ten, first version | From skill (5.3) | None | No | The `cutglue` style's own | The style's own: even daylight, sharp photo |

This is deliberate. Flat cut-and-glue in even light is the owner's default look, it exports as the card alone, and it prints well. No theme uses VHS, CRT, film, old photo or 90s looks: these are fun when chosen and puzzling when not. The recipe still has fields for light, table and camera so that a later theme (Halloween by candlelight) can use them without new code.

Later themes, when wanted: 17 May, Easter, Love, Halloween, Confirmation, New home.

---

## 5. How everything else is decided

Order of decision: **words and photo → theme → skill → seed**. A later one never undoes an earlier one: the seed may move a star, but never onto a face.

### 5.1 Values by skill

These are the anchors already in the code: the `kindergarten` style at 0.25, `cutglue` at 0.5, `diorama` and `silhouette` from 0.75. The turn and slip rows are `place.piece` in `skillTasks.ts` (skill-model branch). Values between levels are read off a straight line.

| Value | Daycare | Kindergarten | Weekend | Master | God-like |
|---|---|---|---|---|---|
| Margin left round a cut-out (mm) | 4 | 4 | 1.0 | 0.8 | 0.8 |
| Extra roughness of the cut | 0.5 | 0.5 | 0.12 | 0.08 | 0.02 |
| Wrinkles | 0.28 | 0.28 | 0.06 | 0.02 | 0 |
| Glue mess | 0.75 | 0.75 | 0.05 | 0 | 0 |
| Lift of edges | 0.4 | 0.4 | 0.06 | 0.05 | 0.03 |
| Glue amount | 0.9 | 0.9 | 0.5 | 0.5 | 0.5 |
| Turn of a piece (SD, degrees) | 8.5 | 6.7 | 2.0 | 0.5 | 0 |
| Slip of a piece (SD, mm) | 3.3 | 2.6 | 0.85 | 0.3 | 0 |
| Letter jitter (the app's 0 to 1) | 1 | 1 | 0.36 | 0.07 | 0 |

Turn and slip are cut off at 1.8 times the SD here, tighter than the 2.5 in `SLIP_SD_LIMIT`, because on a small card one extreme piece spoils the picture [estimate]. When `skillTasks.ts` is wired into the app, the composer asks it directly and this table goes away.

**Skill also changes the method**, not only the mess:

| | Child levels | Weekend crafter | Master and God-like |
|---|---|---|---|
| Tool | Scissors | Scissors | Knife for photo and small pieces, scissors for large ones |
| Decoration paper | Construction | Cardstock | Cardstock, foil accents, second paper layer |
| Photo paper | Plain printer paper | Matte photo paper | Matte photo paper |
| Glue | White glue | Glue stick | Glue stick; foam pads under one accent |
| Letters | Capitals and small letters as typed | All capitals | All capitals, finer font |
| Decorations | About 70 % as many, 15 % larger | As the recipe | As the recipe, plus a second smaller tier (Master +3, God-like +5) |
| Mat behind a photo | One | One | Two, 3 mm and 1.5 mm |

The first four rows follow the materials and method lists in SKILL_MODEL D.3 and E.4. The last two are [estimate].

The samples show why the last column matters. The prototype has only the foil and the finer font, and **Master looks too much like Weekend crafter** at a glance. The second tier, the double mat and the raised accent are needed to make it plain.

### 5.2 Card, colour and photo

| Setting | Rule |
|---|---|
| Card size, dpi | 5 x 7 in, 300 dpi |
| Card direction | Landscape if the photo or cut-out is wider than 1.25 times its height; otherwise portrait. No photo: portrait. |
| Card name, file name | The first line of the words; if none, the theme's name; then a number if taken |
| Style | The theme's base style |
| Colour set | The one of A, B, C whose card colour differs most from the photo's outer edge, by contrast. A wins if it reaches 1.5 [estimate]. No photo: A. "Another one" takes the next. |
| Card paper and tint | Theme. The tint is the card colour. |
| Card picture, its zoom and place | None |
| Card outline (edge) | Clean at all levels. A child gets a ready-made card. |
| Card wrinkle, age | From the base style |
| Letter colours | The set's colours, taken in turn. Any below contrast 3 is dropped; if none is left, near-black or cream, whichever is stronger. |
| Mat colour | The set's strongest letter colour that differs from the card by at least 2 and from the photo's edge by at least 1.5 [estimate] |
| Photo crop | 6.2 |
| Photo mask | Cut-out if one is trusted (6.3), else the whole crop |
| Photo print method | Follows the paper: `inkjet` on printer paper, `photo` on photo paper |
| Photo colours (`photoAdjust`) | Unchanged. The person's photo is not altered without asking. |
| Photo size | Fits its zone, with the cut margin taken off first |
| Photo resolution | Below 100 dpi at its printed size, the photo gets a smaller zone; below 60 dpi a line says "This photo is small and will look soft" [estimate] |

### 5.3 Every piece

| Setting | Rule |
|---|---|
| `pieceDefaults.skill` | The chosen level |
| `pieceDefaults.glueType` | Not set. The composer writes the glue on each piece. |
| `cut.tool` | Method table, 5.1 |
| `cut.skill` | Follows the card |
| `cut.marginMm`, `roughness` | 5.1. Margin 0 on letters, shapes and whole photos. |
| `cut.marginFill`, `fillHoles` | From the base style |
| `cut.seed`, layer `seed` | Card seed and the piece's place in the recipe |
| `paper.type` | Theme for the card, method table for pieces |
| `paper.tint` | None, except the card |
| `paper.printMode` | Photo: 5.2. Others: `auto`. |
| `paper.wrinkle` | 5.1. Halved on photos, so that a face is not creased [estimate]. |
| `paper.aging` | 0 |
| `halftoneLpi`, `thicknessMm`, `gloss`, `showThrough`, `inkBleed` | Not set. The paper type decides. |
| `glue.type`, `amount`, `mess`, `lift` | 5.1 |
| `glue.pressing` | Not set. The app already derives it from skill. |
| Place, turn | Zone (section 6), then slip and turn from 5.1 |
| Size (`scale`) | 1. The size is given in `width`, `sizeMm` or `sourceScale`. |
| `aspect`, `flipX` | 1; no flip. A photo is never mirrored. Mirrored layouts move places, not pictures. |
| `elevationMm` | From the base style. The one Master accent: foam pads. |
| `opacity`, `visible`, `locked` | 1, yes, no |
| `cutScale`, `grainAngle`, `gluedAt` | Not set |
| Layer name | What it is: "Photo", "Words", "Red balloon" |
| Order | Ground, bunting, mat, photo, decorations, words on top |

### 5.4 Words

| Setting | Rule |
|---|---|
| Text | As typed. Capitals are used on the card only, so the box keeps what was written. |
| `fontId` | Theme and level, 4.2. If the words are long: 6.4. |
| `sizeMm` | The largest that fits, at most 24 mm, measured on the real cut letters (6.4) |
| `letterSpacing` | 0.04 child, 0.08 from Weekend |
| `lineSpacing` | 1.32; 1.5 when a letter carries a mark above it (Å, Ä, Ö, É...) |
| `align` | Centre. Left in the side by side layout. |
| `colorMode`, `letterColors` | The font's normal mode; no single letter is coloured by hand |
| `jitter` | 5.1. Later from `letteringPlacement`. |
| `backing`, `backingColor` | What the font prefers |
| Slope of the line | At most 0.05 radians at Daycare, 0.006 at Weekend, 0 at God-like |

### 5.5 Decorations, tape, glitter, stickers

| Setting | Rule |
|---|---|
| Shape kind, points | Recipe. New outlines as `polygon` data: balloon, knot, flower, leaf, cloud, sun, pennant, hill. |
| Shape size | Recipe, within 20 % by seed |
| Shape fill | The theme's decoration colours in turn; a colour with contrast below 1.3 to the card is skipped [estimate] |
| How many, where | Recipe places (6.1), by skill (5.1) |
| Tape strips (`tape`, length, width, colour, pattern, `laid`) | None in the first version. If a theme gets tape later: `tapeLay(skill)` decides, which gives folded ends only as often as that table says and never from Weekend crafter up. |
| Painted glue smears | None. Mess comes from the pieces' own glue. |
| Poured glitter | Never automatic. Glitter paper does the job, is quick and cannot fail. |
| Stickers | None |
| Groups | One group each for bunting, a flower and its centre, a balloon and its knot, a mat and its photo, so that they move together |

### 5.6 Light, table, camera, finish

| Setting | Rule |
|---|---|
| All of `lighting` and `rig` (direction, height, strength, softness, room light, warmth, fills, room, reflections, fairy lights, photographer, white balance, grade, exposure) | The base style's values, unchanged |
| `surface`, `showSurface` | The table is not shown |
| `capture.mode` and every camera, phone, film, VHS, CRT, scanner, render, retro and antique value | What `styleScene('cutglue', skill)` gives |
| `capture.seed` | 0: derived from the card's id |
| `paperTexture`, `edgeOcclusion`, `edgeFibres` | From `styleScene` |
| `handling` | From `styleScene` at that skill |
| Blur | None |
| Desk scraps | None |

### 5.7 The file and the program

| Setting | Rule |
|---|---|
| `editMode` | `dry-fit`. Pieces look glued, and moving one leaves no torn paper. |
| `peels`, `dryFitMoves`, `referenceAssetIds` | Empty |
| Saving | By itself, as today's autosave does |
| Export | PNG, full size at 300 dpi, the card only |
| Print | The same picture at true size, one card on the page, on A4 or Letter by the computer's region |
| Language of greetings | The browser's: Norwegian for `nb`, `nn` and `no`, otherwise English. When the person types, their words decide. |
| App colours | `kraft`. The minimal version has no theme setting of its own. |
| Simple / All settings | Not shown; the person's own setting in the full app is not touched |
| AI | Section 11 |

A new setting in the app must get a row here, or its style default is used. A test compares the list of fields with this table (section 10).

---

## 6. Automatic layout

Sizes are for the portrait card, 127 x 178 mm. x runs from the left, y from the top. Section 10 says what the prototype has shown and what it has not.

### 6.1 The five layouts

| Layout | Photo zone (mm) | Words zone (mm) | Used when |
|---|---|---|---|
| **Cut-out** | x 30 to 97, y 77 to 175, standing on the ground | x 10 to 117, y 25 to 72 (from 11 without bunting) | One photo with a trusted cut-out, and the theme allows it |
| **Framed** | x 25 to 102, y 13 to 106, on a mat | x 10 to 117, y 119 to 169 | One photo without a trusted cut-out |
| **Words** | None | By theme, about 100 mm wide and 30 to 80 mm high | No photo |
| **Side by side** | Landscape card: left 55 % | Right 38 % | Landscape photo |
| **Several** | Two or three prints, each on a mat, overlapping by at most 15 % and turned up to 4 degrees, in the top 60 % | Bottom 30 % | Two or three photos |

A theme's first allowed layout that fits the content is used. "Another one" may use the next.

**Decorations** go to fixed places in the recipe, each with a size. A place is dropped when its piece would touch the words, or cover more than 10 % of the photo or any of the face [estimate]. In the framed layout a decoration may lie over the edge of the mat: it ties the pieces together and looks made by hand.

**Edge of the card.** Every piece stays at least 2 mm inside, after slip and turn. If one does not, it is moved in. Only the ground may run off the bottom.

### 6.2 Where to crop a photo

First that applies:

1. A trusted cut-out: its outline, with 3 % air.
2. A face found by the browser or by the AI helper: the face is kept whole, with its eyes on the upper third.
3. A light-weight guess from edges, skin colours and strong colours, as [smartcrop.js](https://github.com/jwagner/smartcrop.js/) does (MIT licence, runs in the browser). To be tried before it is trusted.
4. Otherwise: centred from side to side, and 35 % of the spare height taken from the top.

The prototype uses rule 4. It worked on the cat photo. It will sometimes cut a head, which is why the photo can be moved inside its frame (section 7).

| Photo | What happens |
|---|---|
| Portrait | Portrait card. Framed crop 77 x 93 mm. |
| Square | Portrait card. The frame becomes square, 80 x 80 mm, and the words get more room. |
| Landscape, over 1.25 | Landscape card, side by side |
| Very wide, over 2 | Landscape card, the photo across the full width on top, words under |
| Very small | Smaller zone (5.2) |

### 6.3 When is a cut-out trusted?

A bad cut-out is worse than none. It is used only when:

- it comes from `subjectFromPlainBackground` (already in the app, no AI) or from the AI helper, and
- it is one main piece of at least 12 % and at most 85 % of the photo, and
- it does not touch the top or both sides of the photo [all three estimate].

Otherwise the photo is framed. The person is not told that something failed; a framed photo is a good card.

Touching the bottom is normal for a person photographed from the waist up. The cut-out then stands on the bottom edge of the card.

### 6.4 Words

1. **Lines.** Try every way to break between words into 1 to 4 lines. Keep those that give letters within 6 % of the largest possible. Of these, take the one with the most even lines.
2. **Do not end a line** with a small word (fra, til, og, i, på, from, to, and, of). Such a break counts as 25 % smaller.
3. **Names stay whole.** Words after "fra", "til", "from" or "to", and a last word with a capital, are kept on one line when it costs less than 15 % in size. A double name may break after its hyphen.
4. **Capitals from Weekend crafter up.** The fonts draw small letters as small capitals, about two thirds as high, so mixed case makes most of the text smaller. Capitals gave clearly larger words in the samples. Capital letters are made with the language's own rules, so æ, ø and å are right.
5. **Measure, then fit.** Guess a size, build the real letters, measure their cut outlines (`engine.outlines`), scale and measure again, at most three times. `engine.layerBounds` is padded and gave letters a third too small or worse, so it is not used for this.
6. **Long words.** Below 8 mm, cut-out letters look like more work than anyone would do [estimate]. Then:

| Letters would be | What is used |
|---|---|
| 8 mm or more | Each letter cut out |
| 5 to 8 mm | Whole words on paper strips (`torn-strip` at child and Weekend, `headline` from Master) |
| Under 5 mm, or more than 4 lines | The first sentence or line as cut-out letters; the rest as a **printed note**: a small piece of paper with printed or handwritten text, at least 4 mm high |

The printed note does not exist yet (section 9, part 5). At most 300 characters; the box says so when it is reached.

7. **Line breaks typed by the person** are kept as typed.
8. **Emoji and signs the font lacks** are left out of the cut-out letters, and a line under the box says which. Hearts and stars are kept; the fonts have them.
9. **Other alphabets.** The fonts cover Latin letters with accents. For others the whole text goes on the printed note.

Tested: "Gratulerer med konfirmasjonen Christoffer-Alexander" came out readable, whole and inside the card in 3 lines, but at 5 mm. Rule 3 (hyphen) and rule 6 would both improve it. "Blåbær på brød" was right in all fonts used, at Daycare, Weekend crafter and Master.

---

## 7. "Another one", and fixing one thing

### Another one

The words, photo, theme and skill stay. In this order, each click changes:

1. the next colour set, with the layout mirrored,
2. the next layout the theme allows,
3. always: a new seed, which moves, turns and cuts everything a little differently and picks other decorations from the list.

So two clicks in a row never give nearly the same card. Pieces the person has moved, swapped or taken off **stay that way**; the rest is made anew around them.

The last eight cards stay in a strip on the left. A click brings one back. Undo works on everything.

### Fixing one thing

A click on a piece shows at most four actions beside the card. Drag moves it, a corner makes it larger or smaller.

| Clicked | Actions |
|---|---|
| Photo | Another photo · Whole photo / Cut out · Take off. Double-click: move the picture inside its frame. |
| Words | Write (the cursor goes to the box) · Other letters (the theme's next font) · Other colours |
| A decoration | Another shape · Another colour · Take off |
| The card itself | The three card colours of the theme |

There are no sliders and no panels. "Whole photo / Cut out" is the answer to a cut-out that went wrong, or to one the person misses.

A piece that is taken off is not replaced. When a piece is moved, nothing else moves: a card that shifts under the hand feels out of control.

---

## 8. When they want more

"Open in full Gluesday" is always at the top right.

- It is the same card: one project, the same pieces, the same seeds. Nothing is converted, so nothing can be lost. The picture on the card does not change at the switch.
- Every piece can be moved. It is a dry fit; no torn paper.
- Undo goes on working across the switch.
- The first time, one note says: "This is your card with every tool. Click a piece to change it."
- The way back is "Back to the quick view", in the same place. The quick view shows the card as it is, with all changes made in the full app. "Another one" then warns once: "This makes a new card. The one you worked on is kept in the strip."

The project stores what it was made from: `quick: { v: 1, theme, skill, words, seed, set, layout, touched }`. It is optional and carries a version number. A card without it opens in the full app as today. The full app keeps the field and never reads it.

---

## 9. How to build it

### Three ways, compared

| | A. A mode of the same app | B. A separate start page on the same engine | C. A separate program |
|---|---|---|---|
| Same card in the full app | Same file in memory, instant | Must be saved and opened again | File exchange |
| Extra code to keep alive | One composer, one screen | Those, plus a second start-up, state and tests | Nearly everything twice |
| Loads faster | No, unless the panels are loaded later | Yes, somewhat | Yes |
| Risk | The full app's words and states leak in | The two drift apart | High |
| Can be sent to others alone | No | Later, yes | Yes |

**Recommendation: A**, with a clear border. The minimal screen is its own component, and what it needs is a pure function that knows nothing about screens:

`composeCard(theme, skill, content, seed, touched) → Project`

If a stand-alone page is wanted later (B), this function and the recipes move over unchanged. The honest cost of A: it shares the full app's start-up time, and it needs a test that none of the full app's words show.

### What exists already

Project format and creation of all pieces (`factory.ts`), 11 styles, 12 fonts with æ ø å, 16 papers, deterministic seeds, polygon shapes, cut outlines for measuring, cut-out from a plain background, AI cut-out, `seasonOf`, autosave, undo, dry fit, PNG export, contrast calculation.

### What is missing

Sizes are for this project's way of working. S = half a day or less, M = one to two days, L = three to five [estimate].

| # | Part | Size | Notes |
|---|---|---|---|
| 1 | Recipes: ten themes as data, eight outlines, greetings in two languages | M | The prototype holds a first draft of all ten |
| 2 | `composeCard`: layouts, colours, words, measured fit, skill values | L | Three of five layouts are drafted in the prototype |
| 3 | The screen: start tiles, card, sheet, strip of earlier cards | M | |
| 4 | Fixing one thing on the card, and `touched` | M | Selection and dragging exist; the small strip and the memory do not |
| 5 | Printed note for long text | M | Text drawn to a picture and placed as a photo piece |
| 6 | Photo: trusting a cut-out, crop rules, small-photo warning | M | |
| 7 | Print at true size | S | The app has no print function today |
| 8 | A quick first card: warm up on screen 1; ready-made pictures for the ten tiles | S | Tiles are pictures shipped with the app, made by a script |
| 9 | Hand-over to the full app and back | S | |
| 10 | Tests (section 10) | M | |

Order: 1 and 2 first, checked with pictures only. Then 3, 7, 8, 9: **a usable first version** with one photo and short words. Then 4 and 6, then 5 and several photos. Master's method changes (5.1) go into 2.

---

## 10. Quality bar and tests

### The grid

10 themes x 5 skills x 6 contents = 300 cards, in a script that runs on demand. A fast part (10 x 3 x 2 = 60) runs for each change. All with fixed seeds.

Contents: no photo and the default greeting · portrait photo with cut-out and "Happy birthday Ella" · portrait photo framed and "God jul fra Åse og Bjørn" · landscape photo and "Tusen takk" · three photos and a short text · no photo and a long text with a double name and æ ø å.

### What must hold

| Check | Limit | How |
|---|---|---|
| Nothing outside the card | 0 pieces, except the ground | Cut outlines |
| Letters against card | Contrast at least 3 from Kindergarten up, 4 as the aim | Calculated |
| Words readable from Weekend crafter up | Text recognition reads at least 95 % of the letters; a person looks at each theme once | Text recognition as a test tool only, not part of the app |
| Words not covered | 0 overlap with other pieces | Cut outlines |
| Words and photo apart | At least 3 mm | Cut outlines |
| Face not covered | 0 decorations on it | Marked by hand in the test photos |
| Letter height | At least 8 mm cut out, 4 mm printed | From the project |
| No two alike | Ten "Another one" in a row: each pair differs in colour set, layout or at least half of the decoration places | From the project |
| Same seed, same card | Identical file | Compare |
| Levels differ | A person sorts five cards of one theme by skill without an error | Looked at |
| Faults not overdone | Never more than two clear faults at Weekend crafter; none from God-like | Looked at |
| No setting without a rule | Every field in `types.ts` is in section 5 or in a list of exceptions | Test |
| Quick view shows no expert words | None of the words in 2.6 | Test |
| Time | First card under 5 s, next under 3 s on an idle computer | Measured |

And once with people: three who have not seen the app make a birthday card with a photo. Goal: under a minute, no help.

### What the samples have shown so far

Fifteen real cards (3 themes x 5 skills), ten themes with words only, two of "Another one", two with long text, six with æ ø å.

| Checked | Result |
|---|---|
| Pieces outside the card | None on any card |
| Lowest letter contrast | 4.2 |
| Words to photo | 3.8 mm or more |
| Same card twice | Identical file (one card tried) |
| Readable at Weekend crafter and Master | Yes, by eye, except the dropped ribbon font |

Seen and not good enough:

- Master is too close to Weekend crafter (5.1).
- The dog has a green rim. Its outline was **traced by hand** for the test, roughly. It stands in for a cut-out by the AI helper, which was not running. So the quality of an automatic cut-out is not shown here.
- Kindergarten and Daycare look much alike, because most of their values are the same today. The skill model has separate values for them. God-like and Master look alike too.
- In the mock-ups the five skill tiles show the whole card, and at that size only child and adult can be told apart. The real tiles should show a close-up of one letter and one edge.

Not tried at all: landscape cards, several photos, faces, square photos, the printed note, word strips, colour sets B and C except for Birthday (whose C had other decoration colours too).

---

## 11. Without AI and without network

- The minimal version never needs AI and never needs a network. Themes, fonts, tile pictures and greetings are in the app.
- The photo stays on the computer. It is read by the browser and saved in the card's own file.
- **AI helper on this computer, if it is running:** a better cut-out, and finding the face. It is used without asking, because it stays on the same computer. If it is missing or slow (over 5 s [estimate]), the card is made without it. If the cut-out comes later, the card is not changed by itself; "Cut out" appears among the photo's actions.
- **AI over the network:** never from here.
- No message says that AI is off. Nothing is missing for the person.
- Made-up pictures (asking AI to draw a dog) are left out. That is a new choice and a new text box, and the full app has it.

---

## 12. The owner's answers (22 Dec 2026)

| Question | Answer |
|---|---|
| What opens first? | **Ask the first time**: one question at the first start, quick card or full app. After that the program opens the one used last. |
| Card size? | 5 x 7 in. Shown as the default on the plan; no objection. |
| Where is skill chosen? | Beside the finished card, Weekend crafter already chosen. Shown as the default on the plan; no objection. |
| May Daycare words be unreadable here too? | **Yes, the same as today.** |
| Capital letters? | **Capitals** from Weekend crafter up. |
| Which themes? | **These ten, and 17 May next.** (Built.) |

### What changed in the plan when it was built

These win over the text above where they disagree.

- **Layouts** come from `model/compositionRecipes.ts` and `model/compose.ts` (docs/research/COMPOSITION.md), not from the five layouts in section 6. They differ by skill, which was the weak point of the samples.
- **Colours, motifs and greetings** come from `model/occasions.ts` (docs/research/OCCASIONS.md). The colour table in 4.2 was the first draft. The four themes that file does not have (Invitation, Congratulations, Thinking of you, Just because) are added in the same form.
- **No zigzag letters** at Master (`pinked-block`): they look wrong.
- **Turn and slip** come from `model/skillTasks.ts`.
- **Master's letters** are solid and raised, on a rim of the card's own paper. The stencil letters looked like a stencil. God-like keeps the folded letters.
- **Long greetings**: when the letters would be lower than 10 mm, a shorter default is used ("Congrats", "Godt jobbet"). Words a person typed are never changed.
- **Covered words** and things off the card happen at Daycare only.
- **What is remembered** when the card is made again (Another one, other skill, other photo): shapes, colours and things taken off. Places and sizes are not, because the layout is new.
- **The tiles** are ordinary buttons; the arrow keys walk over them as they lie.
- **Small windows**: below 860 px, and on an upright tablet, the card is on top, the actions for a picked thing come right under it, and Save picture and Print stay at the bottom.
- **Print** goes through the browser at true size for now (`quick/output.ts`, `printCard`). The export work on team/print-send can take over inside that one function.
- **Printed note** (6.4): when the cut-out letters would be under 6.5 mm (5 mm without a good first line) or on more than 4 lines, the first line or sentence is cut out and the rest is printed in typewriter letters on a paper that is glued on. No word is added or lost. The note has the lowest part of the card to itself; the rest is laid out above it. The step with whole words on paper strips (5 to 8 mm) is not built.
- **Small photos** (5.2): under 100 dots per inch the photo gets a smaller place (down to three quarters), and a line under it says that it will look a little soft on paper; under 60 the line says blurred. It is worked out from the size the photo has on the card at the moment, so it goes away when the photo is made smaller. Both limits are still estimates: nobody has printed and compared.
- **17 May** is the eleventh tile, first from 15 April to 17 May. The flag and the ribbon rosette have one right colour each: no "Another colour", and no red card under them.
- **New baby at Daycare** says "Hello baby" / "Hei baby": the longer greeting could not even be guessed there.
- **Nothing lies on a flag** or right beside its pole from Weekend crafter up: a leaf there looked as if it grew from the pole. Other small shapes still overlap in a cluster at Master, on purpose.
- **Several photos**: up to three. The same box takes them (drop, choose or paste one or more); new ones join those that are there. Two layouts have room for them, `triangle-scatter` (one large, the others smaller) and `row-of-three` (all alike), at all five levels, also with a printed note and without words. The recipes are used as they are: `placesFor` in `composeCard.ts` gives their places to the photos and leaves one or two for the occasion's small shapes. Each photo is cut out or framed for itself. "Another one" goes back and forth between the two layouts. A click on a photo offers the same as before, for that photo only.
- **The first page in a narrow window**: four tiles in a row with the last three in the middle; on a phone two in a row with the nearest occasion large on top. In a wide window the last five stand in the middle.
- **On a 1280 x 800 screen** long words, three photos, the line about a small photo and all five makers fit without scrolling.

### Where it is

The code is in `app/src/quick`: `composeCard.ts` (one pure function), `QuickApp.tsx` (the screen), `text.ts` (every text), `entry.ts` (what opens first). `?view=ask`, `?view=quick` and `?view=full` choose the view by hand. A browser run by a test script opens the full app on the dev server, so the older browser tests still work.

With the dev server running, from `app`:

```
node tests/quick/screens.mjs --out <folder> --base <address> [--only mouse,keys,photo,long,small]
node tests/quick/grid.mjs --out <folder>
node tests/quick/tiles.mjs
```

The tile pictures are made by the last script. **Run it again when `composeCard`, a recipe or an occasion changes**, or the tiles will show another card than the one that is made.
## 13. Making the pictures again

With the app's dev server running, from the repository root (paths are examples):

```
node docs/mockups/minimal/sample-cards.mjs --app app --out <folder> --skill 0,0.25,0.5,0.75,1
node docs/mockups/minimal/sample-cards.mjs --app app --out <folder> --set themes --lang en --tag -en --skill 0.5
node docs/mockups/minimal/sample-cards.mjs --app app --out <folder> --only birthday --skill 0.5 --variant 1 --seed 21
node docs/mockups/minimal/sample-cards.mjs --app app --out <folder> --only birthday --skill 0.5 --variant 2 --seed 35
node docs/mockups/minimal/flow.mjs --app app --samples <folder> --out <folder>
```

The script makes projects in memory only. It answers every call to the backend with "not allowed", so it can neither write a project nor use AI. It needs `engine.outlines` and the `window.__projectIO` hooks of the dev build.
