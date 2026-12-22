# Occasions: what the app should offer out of the box

Research only; nothing is wired into the app. Data: `app/src/model/occasions.ts` (16 occasions, 22 motifs, paper colours).
Motifs: `docs/research/occasions/*.svg`, all on one page in `occasions/contact-sheet.svg`.
Meant to feed the minimal version (`docs/MINIMAL_VERSION.md`: theme + skill).

## 1. What is Christmas-only today

| Where (under `app/src`) | What |
|---|---|
| `model/factory.ts` `DEFAULT_LETTERING` | New lettering says "Merry Christmas" on every card |
| `model/styles.ts` `XMAS` | The diorama style's palette is a Christmas palette |
| `model/styles.ts`, `ui/theme/themes.ts` | `diorama` and `victorian` use the `holiday` app theme (Mountains of Christmas title font) |
| `ui/kit/index.tsx` `CHRISTMAS_SWATCHES` | The default colour swatches, also offered for shapes, letters and tape (`KindProps.tsx`, `LetterColors.tsx`) |
| `model/types.ts` `ShapeKind` | tree, snowflake, ornament, stocking, bell, candy cane are 6 of 13 kinds. No balloon, flower, leaf, house... |
| `ui/panels/demo.ts` (the sample card) | Christmas tree, bauble, gold star, moon, "MERRY XMAS", masking tape, glue smear; diorama palette in `harness/scenes/glue.ts` mirrors it |
| `ui/ai/prompts.ts`, `ideaList.ts` | 33 Christmas ideas; 45 others exist. `ideas.ts` picks by season, so only December is all Christmas |
| `model/sceneData.ts`, `scene.ts` | `christmas-evening` is the first and fallback light preset and is what `diorama` and `victorian` use. Its room is already labelled "Living room"; the preset is still named "Christmas evening" |
| `ui/theme/textureGen.ts` | The newsprint UI texture is made of Christmas words |
| `ui/dialogs/StyleThumb.tsx` | A style thumbnail reads "Xmas ’86" |
| `app/public/samples` | One of five sample photos is a Christmas tree |

Already neutral: the name Gluesday, the default style `cutglue` and its palette, the AI prompt itself, the card sizes.

## 2. Findings

1. **Real handmade cards are built from a few large flat pieces on one strong card colour.** In the real photos (`references/12-christmas-paper-crafts/card__homemade-christmas-cards__commons.jpg`, `08-paper-types/construction-paper__kids-cutout-collage-flowers__flickr.jpg`) the card is saturated red, blue or green or plain white, with one to three subjects. Pale cards with many small decorations are not the pattern.
2. **Layering one shape on a smaller copy is the cheapest richness.** The flower collage is circles on circles in two colours. A recipe can do this for heart, flower, egg, sun and lantern with no new outlines.
3. **A zigzag strip is how a child makes grass** (same photo). One "ground" piece with variants (zigzag, hill, wave) serves Easter, summer, new home and Halloween.
4. **Paper colours are less bright than screen colours.** Medians measured from two real stack photos are in `STOCK`: for example red `#b31c1b`, leaf green `#2d6a2c`, amber `#f8c243`. No maker publishes colour codes; Pacon lists 30 Tru-Ray [colour names](https://pacon.com/premium-sulphite/tru-ray-sulphite-construction-paper.html) only.
5. **Amber and yellow lettering needs the darkest cards.** Amber on leaf green is 3.98, under the minimal spec's floor; all 48 sets in the data are now at least 4.1.
6. **Cultural occasions are safest with light and plant motifs**, never people, deities or scripture (section 4).
7. **Norway's Easter is yellow**, with chicks, hens, bunnies, eggs, daffodils and birch twigs ([Life in Norway](https://www.lifeinnorway.net/easter-traditions/), [Science Norway](https://sciencenorway.no/cultural-history-food-cultures-food-traditions/suffering-morphs-into-cosiness-in-easter-celebrations/1399970)).
8. **A hanukkiah cannot be a small piece.** Nine lights need about 60 mm to keep 2 mm gaps; make it the one large subject.
9. **Twenty motifs cover all 16 occasions** together with the app's tree, star, snowflake, ornament, bell and circle.
10. **The minimal spec's ten themes have no Easter, Halloween, Valentine's, graduation, new home, summer, Eid, Diwali, Hanukkah or Lunar New Year.** They fit the same recipe shape. Ten tiles fill one screen, so a second row group or "More occasions" is needed.

## 3. How to read the data

- `sets`: three card and letter colour sets, as the minimal spec asks.
- `motifs`: in order of importance; `app:` means a shape kind the app has today.
- `print`: decorations are cut from dyed paper, not printed. A photo prints as the minimal spec says.
- `moodLight`: **not** for the first version, which keeps the even daylight of `cutglue`. Stored so a later one can use it.
- Accent glitter or foil from Weekend crafter up; none for children.
- Greetings have no exclamation mark and no names (minimal spec 4.3).
- Norwegian greetings are written from general knowledge. Those for Eid, Diwali, Hanukkah and Lunar New Year in particular were **not** confirmed by any source and need a reader who celebrates them.
- Layout: all use the spec's `words` layout when there is no photo; with a photo the spec's layout rules apply.

## 4. Religious and cultural occasions

Sources: the Wikipedia and Pacon pages were opened. The others were read only as search-result summaries; open them before quoting. None of this replaces a reader who celebrates the occasion.

**Eid.** Fitting: crescent, star, lanterns, flowers, leaves, geometric shapes; "Eid Mubarak" serves both Eids ([EBSCO](https://ebsco.com/research-starters/communication-and-mass-media/eid-mubarak)). Avoid by default: people and animals, since Islamic art commonly avoids living beings, though practice varies widely ([Wikipedia](https://en.wikipedia.org/wiki/Aniconism_in_Islam)); Quran verses or the name of God, because cards get thrown away ([Darul Iftaa Birmingham](https://daruliftabirmingham.co.uk/home/?p=2068), one institution's view). Do not generate Arabic lettering automatically: the fonts are Latin and broken Arabic is worse than none. Some Muslims do not send cards at all; that needs no handling.

**Diwali.** Fitting: oil lamps, flowers, leaves, rangoli-like rings of petals ([symbols](https://www.shantitravel.com/en/blog/6-symbols-of-the-diwali-festival-to-brighten-your-trip-to-india)). Avoid by default: images of Ganesh, Lakshmi or other deities, and the Om sign, on a card that will be discarded. The Hindu American Foundation asks makers not to put [sacred images on disposable or lowly goods](https://www.hinduamerican.org/?p=2408) (read through a search summary, not the page itself; cards are not named there).

**Hanukkah.** Fitting: a nine-light hanukkiah with eight level lights and the helper on a different level ([Wikipedia](https://en.wikipedia.org/wiki/Hanukkah_menorah)), dreidels, coins, doughnuts; blue, white, gold. Avoid: the seven-branched menorah (a different object); Christmas trees, holly, red with green; calling it a Jewish Christmas. Both "Hanukkah" and "Chanukah" are used. A six-pointed star is not in the app; do not offer the five-pointed star as if it were one.

**Lunar New Year.** Fitting: red and gold, lanterns, blossoms; red stands for [luck](https://en.wikipedia.org/wiki/Red_envelope). Avoid: white or black card (mourning), clocks, groups of four ([Korea Times](https://www.koreatimes.co.kr/world/20250701/gifts-you-must-avoid-giving-in-chinese-culture-from-clocks-and-shoes-to-pears-and-why); these are gift customs applied to cards by inference). Not only Chinese: say "Lunar New Year". No zodiac animal in the first version.

**Christmas, Easter.** The defaults are secular (tree, eggs). No cross or nativity unless asked for.

**Wedding and condolence.** White means mourning in several cultures, so the wedding defaults include blush and green sets. No condolence theme here; the minimal spec's "Thinking of you" covers it with no sparkle.

**Valentine's Day, Halloween, New baby.** No pink-for-girls or blue-for-boys sets. Halloween stays friendly: no blood, no gravestones.

## 5. Motifs

One closed path each, 100 x 100 box. Every motif was rastered and checked for necks and openings of at least 2 mm at its stated smallest size. The only thing removed by that test is the two natural points of the crescent and flame tips.

- At 20 mm: balloon, cake, heart, flower, leaf, egg, rabbit, pumpkin, cloud, house, crescent, dreidel.
- Need 25 mm: sun, bird, boat, star with hole, lantern, present, diya, mortarboard. Bat 30 mm. Hanukkiah 60 mm.
- `star-hole` reaches its hole through a zero-width cut-in, as scissors would. **Not tried in the app's polygon shape**, which fills with `pieceFromUnion`; it may need a real hole instead.
- To use in the app: scale the flattened path into `ShapeLayer.points` with `shape: 'polygon'`. A polygon gets no freehand warp and no accent pieces today, so a skill-level wobble has to come from the cut.
- Not drawn: six-pointed star, ground strips, stems, speech bubble, confetti dots (rect, circle and star geometry can make them in code).

## 6. Per occasion

### Christmas

| Field | Value |
|---|---|
| Colours | red `#b31c1b`, leaf `#2d6a2c`, amber `#f8c243`, cream `#f4efe2`, paleblue `#abc8d3` |
| Card / letters A, B, C | leaf / cream yellow · red / cream yellow · cream / red leaf |
| Motifs | app:tree, app:star, app:snowflake, app:ornament, heart, present |
| Papers | card cardstock, pieces cardstock, accent glitter |
| Print, light | cut paper (no print), mood light christmas-evening |
| Greetings (en) | Merry Christmas · Happy Christmas · Season’s greetings |
| Greetings (nb) | God jul · God jul og godt nytt år · Julehilsen |
| Layout | One tree standing low in the middle, star above it, greeting across the top. |

### Birthday

| Field | Value |
|---|---|
| Colours | red `#b31c1b`, amber `#f8c243`, sky `#3784b3`, mint `#46b091`, pink `#df8f92` |
| Card / letters A, B, C | cream / red blue leaf · paleblue / maroon navy · yellow / darkred navy |
| Motifs | balloon, cake, present, app:star, heart, sun |
| Papers | card cardstock, pieces cardstock, accent glitter |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Happy birthday · Hooray for you · Have a lovely day |
| Greetings (nb) | Gratulerer med dagen · Hipp hurra · Ha en fin dag |
| Layout | Greeting on top; three balloons in three colours, overlapping a little, one tilted; cake at the bottom as the other choice. |

### New baby

| Field | Value |
|---|---|
| Colours | paleblue `#abc8d3`, blush `#f1cec8`, yellow `#fadf53`, mint `#46b091`, cream `#f4efe2` |
| Card / letters A, B, C | paleblue / navy maroon · blush / navy darkred · cream / blue leaf |
| Motifs | crescent, cloud, app:star, rabbit, heart, bird |
| Papers | card cardstock, pieces cardstock, accent none |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Hello little one · Welcome to the world · Congratulations |
| Greetings (nb) | Velkommen til verden · Gratulerer med den lille · Hei, lille venn |
| Layout | Crescent top left, two clouds, a few stars, rabbit sitting on the lower cloud. |

### Easter

| Field | Value |
|---|---|
| Colours | yellow `#fadf53`, amber `#f8c243`, mint `#46b091`, sky `#3784b3`, white `#f7f3ea` |
| Card / letters A, B, C | yellow / leaf navy · mint / maroon navy · paleblue / navy maroon |
| Motifs | egg, rabbit, bird, flower, leaf, sun |
| Papers | card cardstock, pieces cardstock, accent none |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Happy Easter · Have a sunny Easter · Happy spring |
| Greetings (nb) | God påske · Riktig god påske · God vår |
| Layout | Grass strip with three eggs, bird or rabbit beside them, sun in a corner. |

### Halloween

| Field | Value |
|---|---|
| Colours | orange `#d3551d`, black `#141312`, violet `#2f1e55`, purple `#614c83`, amber `#f8c243` |
| Card / letters A, B, C | violet / amber cream · orange / black · black / amber salmon |
| Motifs | pumpkin, bat, crescent, house, app:star, cloud |
| Papers | card cardstock, pieces construction, accent none |
| Print, light | cut paper (no print), mood light candlelight |
| Greetings (en) | Happy Halloween · Boo · Trick or treat |
| Greetings (nb) | God halloween · Bø · Knask eller knep |
| Layout | Big pumpkin low in the middle, two bats and a crescent above, greeting at the top. |

### Valentine’s Day

| Field | Value |
|---|---|
| Colours | red `#b31c1b`, darkred `#762222`, pink `#df8f92`, blush `#f1cec8`, white `#f7f3ea` |
| Card / letters A, B, C | blush / darkred maroon · red / white blush · cream / red maroon |
| Motifs | heart, flower, bird, leaf, present |
| Papers | card cardstock, pieces cardstock, accent foil |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Be mine · With love · You make me happy |
| Greetings (nb) | Glad i deg · Med kjærlighet · Bare du |
| Layout | One large heart with a smaller heart layered inside it; greeting under. |

### Thank you

| Field | Value |
|---|---|
| Colours | salmon `#fb9068`, leaf `#2d6a2c`, amber `#f8c243`, cream `#f4efe2`, maroon `#4c1c28` |
| Card / letters A, B, C | kraft / black maroon · blush / darkred leaf · leaf / cream yellow |
| Motifs | flower, leaf, heart, bird, sun |
| Papers | card kraft, pieces cardstock, accent none |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Thank you · Thanks so much · You are so kind |
| Greetings (nb) | Tusen takk · Takk for hjelpen · Takk for sist |
| Layout | Three flowers on strip stems with two leaves; greeting above. |

### Get well

| Field | Value |
|---|---|
| Colours | yellow `#fadf53`, orange `#d3551d`, mint `#46b091`, sky `#3784b3`, white `#f7f3ea` |
| Card / letters A, B, C | yellow / maroon leaf · paleblue / maroon navy · blush / darkred navy |
| Motifs | sun, cloud, flower, leaf, bird |
| Papers | card cardstock, pieces cardstock, accent none |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Get well soon · Feel better soon · Thinking of you |
| Greetings (nb) | God bedring · Bli fort frisk · Tenker på deg |
| Layout | Sun coming out from behind a cloud in one corner, one flower low. |

### Graduation

| Field | Value |
|---|---|
| Colours | navy `#292f56`, amber `#f8c243`, white `#f7f3ea`, red `#b31c1b`, black `#141312` |
| Card / letters A, B, C | navy / amber cream · cream / navy maroon · maroon / cream amber |
| Motifs | mortarboard, app:star, balloon, sun, leaf |
| Papers | card cardstock, pieces cardstock, accent foil |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Well done · Congratulations · You did it |
| Greetings (nb) | Gratulerer · Godt jobbet · Du klarte det |
| Layout | Cap tilted at the top, stars round it, greeting below. |

### Wedding

| Field | Value |
|---|---|
| Colours | cream `#f4efe2`, blush `#f1cec8`, leaf `#2d6a2c`, amber `#f8c243`, paleblue `#abc8d3` |
| Card / letters A, B, C | cream / leaf blue · blush / maroon leaf · leaf / cream yellow |
| Motifs | heart, leaf, flower, bird, app:bell |
| Papers | card watercolor, pieces cardstock, accent foil |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Just married · Congratulations · To the happy couple |
| Greetings (nb) | Til brudeparet · Gratulerer med bryllupet · Lykke til |
| Layout | Two birds facing each other (one mirrored) under one heart; leaf sprays in two corners. |

### New home

| Field | Value |
|---|---|
| Colours | sky `#3784b3`, rust `#ac3e27`, mint `#46b091`, amber `#f8c243`, cream `#f4efe2` |
| Card / letters A, B, C | paleblue / navy maroon · cream / rust blue · navy / cream amber |
| Motifs | house, sun, cloud, flower, bird, heart |
| Papers | card cardstock, pieces cardstock, accent none |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Happy new home · Home sweet home · Enjoy your new place |
| Greetings (nb) | Gratulerer med nytt hjem · Hjem, kjære hjem · God innflytting |
| Layout | House on a ground strip, sun and cloud above, a flower by the door. |

### Eid

| Field | Value |
|---|---|
| Colours | leaf `#2d6a2c`, navy `#292f56`, violet `#2f1e55`, amber `#f8c243`, cream `#f4efe2` |
| Card / letters A, B, C | navy / amber cream · leaf / cream yellow · cream / leaf violet |
| Motifs | crescent, lantern, app:star, flower, leaf |
| Papers | card cardstock, pieces cardstock, accent foil |
| Print, light | cut paper (no print), mood light kitchen-table |
| Greetings (en) | Eid Mubarak · Happy Eid · Blessed Eid to you |
| Greetings (nb) | Eid mubarak · God eid · Velsignet eid |
| Layout | Crescent with one star, two or three lanterns hung on thin strips from the top edge. |

### Diwali

| Field | Value |
|---|---|
| Colours | orange `#d3551d`, amber `#f8c243`, darkred `#762222`, purple `#614c83`, leaf `#2d6a2c` |
| Card / letters A, B, C | violet / amber cream · darkred / yellow cream · cream / darkred purple |
| Motifs | diya, flower, leaf, sun, app:star |
| Papers | card cardstock, pieces cardstock, accent foil |
| Print, light | cut paper (no print), mood light candlelight |
| Greetings (en) | Happy Diwali · A bright Diwali to you · Wishing you light and joy |
| Greetings (nb) | God diwali · Happy Diwali · Lys og glede til deg |
| Layout | Row of three or five lamps low; above them a flower in rings of two or three colours; greeting on top. |

### Hanukkah

| Field | Value |
|---|---|
| Colours | navy `#292f56`, blue `#34578d`, paleblue `#abc8d3`, white `#f7f3ea`, amber `#f8c243` |
| Card / letters A, B, C | navy / white amber · cream / navy blue · blue / white yellow |
| Motifs | hanukkiah, dreidel, present, app:circle, app:star |
| Papers | card cardstock, pieces cardstock, accent foil |
| Print, light | cut paper (no print), mood light candlelight |
| Greetings (en) | Happy Hanukkah · Happy Chanukah · A bright Hanukkah to you |
| Greetings (nb) | God hanukka · Glad hanukka · Lys og glede til hanukka |
| Layout | One wide hanukkiah low in the middle, greeting above, two dreidels or coins beside. |

### Lunar New Year

| Field | Value |
|---|---|
| Colours | red `#b31c1b`, darkred `#762222`, amber `#f8c243`, yellow `#fadf53`, pink `#df8f92` |
| Card / letters A, B, C | red / amber yellow · darkred / amber cream · red / cream yellow |
| Motifs | lantern, flower, cloud, leaf, sun |
| Papers | card cardstock, pieces cardstock, accent foil |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Happy Lunar New Year · Happy New Year · Good fortune to you |
| Greetings (nb) | Godt nytt år · Godt månenyttår · Lykke og hell i det nye året |
| Layout | Two lanterns hanging from the top, blossoms (five petals) on a brown branch, greeting in the middle. |

### Summer greeting

| Field | Value |
|---|---|
| Colours | sky `#3784b3`, yellow `#fadf53`, orange `#d3551d`, mint `#46b091`, white `#f7f3ea` |
| Card / letters A, B, C | paleblue / navy maroon · yellow / navy darkred · blue / white yellow |
| Motifs | boat, sun, cloud, bird, flower, house |
| Papers | card cardstock, pieces cardstock, accent none |
| Print, light | cut paper (no print), mood light daylight-window |
| Greetings (en) | Hello summer · Greetings from here · Have a lovely summer |
| Greetings (nb) | God sommer · Sommerhilsen · Ha en fin sommer |
| Layout | Sea as a wavy blue strip with a boat on it, sun top corner, greeting in the sky. |
