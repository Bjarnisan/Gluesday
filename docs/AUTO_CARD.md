# A card made from one photo

File > "Make a card from a photo…" (also a button in the New card window). You give one photo. The program takes it apart from the front to the
back, rips each part out of a print of it and glues them on again, the farthest first, on a card that shows what was behind them all. The window has four sliders, **Cut-outs** (how many),
**Skill** (the same ladder as everywhere, from Daycare to God-like), **Border** and **Out of place**, and a choice of how the pieces are cut out (ripped to start with).

The owner's words (26 Dec 2026): "I give you a photo, then you use segmentation to select differnent parts of the card that are cut out and
placed back on the photo. I want you to really think about how to solve this. Which parts should be cut out and which not to cut out. Maybe use
a scoring system and then we can add a slider to make more or less of the card cutouts." And: "it would be one slider for number of cutouts and
another for quality/skill".

## The steps

| Step | Where | What it does |
|---|---|---|
| Find | `backend/ai/parts.py`, `POST /api/segment/parts` | Finds everything that could be cut out: a grid of points over the photo (SAM 2.1) and a list of words (Grounding DINO: person, dog, snowman, gift box, tree …). At most 80 outlines, each with a word (or none) and how sure it is. The main subject comes from the matting model. No new models. Grounding DINO looks at the photo once for both word lists; on a computer without a graphics card where PyTorch would use one core (as for the matting) its layers run in pieces on every core, and the depth is worked out beside the lists (`CCC_MATTING_CORES=one`: as before). |
| Choose | `app/src/parts/score.ts` | Gives every part a score and puts them in the order they are cut out. Pure code, no AI. |
| Order | `app/src/parts/order.ts` | Decides which piece is glued first (the farthest) and which last (the nearest). |
| Take apart | `app/src/parts/apart.ts`, `POST /api/peel` (`backend/ai/peel.py`, `fill.py`) | Takes the pieces out of the photo from the front to the back and fills in what was behind each, so every piece is whole. |
| Make | `app/src/parts/makeCard.ts` | Makes the card. It can be edited like any other. |

## What is worth cutting out

A part's score is a product, so one bad mark is enough to keep it off the card:

- **Interest.** People and animals first, then presents, cakes, balloons and toys, then flowers and trees, then houses and chairs. Something the
  AI has no word for counts only when its outline is sharp and there is something to see on it. The main subject counts for more.
- **Size.** Too small for scissors (under 3 mm on the card) is out. So is what fills most of the photo; a portrait may.
- **Whole.** What runs out over the photo's border is worth less: its straight side looks wrong.
- **Cuttable.** Thin twigs and loose scraps count against it.
- **Edge.** The outline should follow a clear edge in the photo.
- **Overlap.** The owner: "Overlap is super important when determining priority of cutting something out". A part that stands before or behind
  something else worth cutting out scores up to 30 % more, and up to 60 % more again once that other one is taken: layers are what makes the card
  look built. Its notches count only half against it, since it is cut out whole.

Never cut out: a face, an ear or a hand of somebody who is cut out; a blurred patch of background; a wall, floor or sky; one outline round two
people when both were found by themselves. Allowed on top of another piece: a hat or scarf on its wearer, a present in front of a tree, and a
large plain part such as the hair or a jumper (a second layer, as in 3D decoupage).

**The slider only ever adds.** The next part is the best of what is left, given what was taken: one more of the same is worth a little less, and
one that lies on or under a piece that is taken is worth more. A card with eight pieces therefore holds the card with five. A new card
starts with what is clearly worth it: 1 to 8 pieces. Parts can also be clicked on and off, on the photo or in the row under the sliders.

## Which piece lies on top

Two pieces that touch are compared, by the first of these that says anything:

1. One lies inside the other: it is on top.
2. With a depth map: the nearer side of the line they share is on top. It comes from a small model, Depth Anything V2 Small
   (99 MB, Apache-2.0, `backend/ai/depth.py`), which looks at the photo itself. About 1 s on four cores of a processor. Where it is not downloaded, 3 and 4 decide.
3. One lies across the other and leaves it in two pieces: it is in front (a child's arm across a snowman).
4. The one that fills a deep bite in the other is in front, and so is the one that stands lower in the photo. A shallow bite says nothing: an arm
   held out makes one too.

Checked on 24 pairs in seven photos where a person can tell: 21 right, none wrong, and three that say nothing because the two hardly touch (before the third
rule: 20 right, one wrong). That was without the depth map; with it the same 21 are right, only surer. The difference shows in the harder pairs: of 316 pairs that meet in
the same photos the two ways disagree on 78. Of the 24 largest of those a person can judge 21: the depth map is right in 19, the outlines in 2. Judged by the assistant alone,
on generated photos, and many are pairs of a thing and the wall or ground behind it. How the outline bends beside the line they share was tried as well, and is no better than a coin.

## Taken apart, front to back

The owner (26 Dec 2026): "we can remove the front most item, for eksemple a person standing of front of a tree, then we use image gen to fill in
the [missing] parts, [some] of which will be tree that was covered. Then we cut out the entire tree and glue it on again. That way when we glue on
the person that was standing in front of the tree we'll get the bumps from the person cutout laying on top of the tree."

1. The pieces nothing lies on are taken out together. What was behind them is painted.
2. In that picture SAM is asked for the outline of each piece right behind, at points that could be seen before. What was seen of it is kept as
   it was; only inside the hole its new part is added. When no answer agrees with what was seen, the gap is closed as a rubber band would.
3. Those are taken out, and so on, at most five layers deep.
4. What is printed on the card is painted once more, straight from the photo with everything taken out at once: taken out one by one, a gap in the shape of
   a person beside another person tends to be filled with a new person.

**The painting** is FLUX.2 klein, which is installed already for "Make it more real". Painting only inside a hole gives fog, and "remove every
person" also takes people that should stay. What works is to paint the pieces over in one loud colour and ask for that colour to be taken away.
Only the holes are used from its picture, with the colours brought back to the photo's.

**How quick** (the owner: "Can we use [a] really quick one?"). RTX 3080, one picture:

| Size, steps | Time | |
|---|---|---|
| 1.05 megapixels, 4 steps | 7.7 s | a pink tint |
| 0.6 megapixels, 4 steps | 4.3 s | |
| **0.6 megapixels, 2 steps** | **2.4 s** | as good: used |
| SDXL-Lightning, 1.05 megapixels, 4 steps | 2.2 to 3.2 s | knows nothing of the photo: outlines stay, things are made up |

Six pieces in four layers take about 12 s. The window starts on it as soon as the choice of pieces has
stood still for 1.2 s, so it is often done before the button is pressed. Without a graphics card the holes are closed with the colours round them
(under a second a layer): nearly all of that is covered again, and the pieces still lie on each other.

The generator stays ready on the graphics card after a card is made. It steps aside when the next photo is looked at (`manager.step_aside`): with both
there the card is full, and finding the parts took 40 s instead of 3.

**The first card after a start** (owner, 26 Dec 2026: "I think under a minute is preferable and add a progress bar if possible") took a bit over a minute,
because the generator had to be read from disk first: 36 to 52 s. Half of that was its text reader (8 of 16 GB), and the words for this job are always the
same. What the reader makes of them is now kept in a small file beside the models (`models/.prompts`), so it is read once ever. The rest is read while the
parts are being found (`/api/peel/ready`, called when the window opens). Measured from picking the photo to the finished card, the button pressed at once,
RTX 3080, six pieces, a newly started helper each time: 56 s the very first time, then 40, 33 and 31 s.

**The bar** (`app/src/parts/progress.tsx`): while looking it goes through four steps by the clock; while the photo is taken apart the helper says which layer it is
at (`/api/peel/progress`). It never goes back and never stands at the end before it is done. How long the steps take differs from computer to computer (looking for things: 7 s on an RTX 3080, 40 s on a Snapdragon X2 Elite, where the bar stood at 95 % for half of the time), so each computer keeps its own times (`stepClock`), and the first time ever it goes by one of two lists: with a graphics card the helper can use, or without (`LOOKING_NO_CARD`), stretched by as much as finding the main one was slower than that. Measured on the Snapdragon on 28 Dec, before the second list: the first card crept from 91 to 98 % for 38 s, the second climbed evenly.

**Two models must not be built at the same moment.** The libraries switch a setting of the whole program while they build one, and the other came out
empty and stayed so until the helper was started again. `vram.build_lock` lets only one be built at a time; reading from disk may still overlap.

## The pieces

The card and the pieces are the same matte photo paper, printed equally well: otherwise the pieces look paler than what they are cut from.
How crooked each is cut and glued is up to the skill.

**A border, and a little out of place** (owner, 27 Dec 2026: "Can you give the cut outs some margin/boarder? And offset them randomly a tiny bit from original position").
Each piece keeps 0.75 mm of white paper round it (0 to 4) and is glued 0.9 to 1.5 mm from where it was, every one another way (0 to 5; `asideOf` in `makeCard.ts`, the window
shows the same places). Compared on three photos, ripped and with scissors: a border of the photo's own background is hardly seen, only a thin line round the piece shows,
and the owner had said of it: "When the boarder is the background it doesn't like like something cut out from a different photo". The window starts with the border, the place and the way of cutting of the last card made ("For the version after, make it configurable", the owner, same evening);
a single piece is changed afterwards with Margin around the subject. White looks cut out and glued on. It began at 1.5 mm; the owner the same evening: "The White boarder is great, but it needs to be about half as thick". At 0.75 the
pictures show 43 to 60 % of the white they had (three photos, ripped and with scissors, on average half). With the
border at 0 the pieces are as before: cut close, see below.

**Cut close** (owner, 26 Dec 2026: "For the cut outs you need to replace the boarder and cut closer to the subjects"). SAM draws its outline on 256
dots over the whole photo and runs 2 to 3 dots outside the subject; the helper now moves it to where the colours in the photo change
(`refine.snap_to_picture`). Measured on 21 outlines in three photos, as how strong the photo's own edge is along the line: 146 as SAM draws it, 178 gone
over once, 187 three times. A longer reach (2.5 dots instead of 1.5) hits a clear edge even better, but nibbles at hair in front of something
equally dark. Where a hand strays outside that line, the
paper shows the subject mirrored at its edge (margin fill 'subject', `app/src/build/marginBleed.ts`), never the room behind it. Averaged colours
were tried first: a wide strip then looks like a brown smear.

**Ripped, not cut** (owner, 26 Dec 2026: "I think it's better to rip than cut out since rip boarder makes it clearer that it's a cutout"). Neatly cut pieces of the
same photo can hardly be told from a plain print. The rip follows the outline itself (margin 0), and the white core shows only where the paper gave way. Tried
and left then: an even white border of 1.2 mm looks like a sticker (since 27 Dec the hand makes it uneven, and the owner asked for one); a rip 1.6 mm further out needs a wide strip of made-up colour. The window has a choice
("Let's make cut out method selectable") of all eight ways the program can cut, and any piece can still be changed afterwards. Each tool has its own distance
to the outline (`OUTSIDE_MM`): scissors and knives 0.2 mm inside, a rip on it, a burnt edge 2.5 mm outside: the fire eats into it, and the brown goes further still (at 1.2 mm it went over the faces).

## Known weak spots

- What was hidden is made up: somebody half hidden in the photo gets legs the program has never seen. Nearly all of it is covered again.
- Which of two pieces is in front can still come out wrong, mostly when both are about as near (two snowmen side by side). Without the depth model it is guessed from the outlines.
- Things seen through a window, or two chairs that overlap, are sometimes one part.
- Without the AI helper the window says so and makes nothing.

## Tried on

Twelve photos (families, pets, snow, birthday, street, portraits), looked at one by one, three rounds of scores. Tests:
`app/src/parts/__tests__/parts.test.ts`, `backend/tests/parts_test.py`, `backend/tests/peel_test.py`; with the real AI and real clicks: `app/tests/ui/autocard.mjs`.
