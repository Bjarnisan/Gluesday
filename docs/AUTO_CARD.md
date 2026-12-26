# A card made from one photo

File > "Make a card from a photo…" (also a button in the New card window). You give one photo. The program prints it on a new card, cuts parts
out of a second print of the same photo and glues them back where they were. The window has two sliders: **Cut-outs** (how many) and
**Skill** (the same ladder as everywhere, from Daycare to God-like).

The owner's words (26 Dec 2026): "I give you a photo, then you use segmentation to select differnent parts of the card that are cut out and
placed back on the photo. I want you to really think about how to solve this. Which parts should be cut out and which not to cut out. Maybe use
a scoring system and then we can add a slider to make more or less of the card cutouts." And: "it would be one slider for number of cutouts and
another for quality/skill".

## The steps

| Step | Where | What it does |
|---|---|---|
| Find | `backend/ai/parts.py`, `POST /api/segment/parts` | Finds everything that could be cut out: a grid of points over the photo (SAM 2.1) and a list of words (Grounding DINO: person, dog, snowman, gift box, tree …). At most 80 outlines, each with a word (or none) and how sure it is. The main subject comes from the matting model. No new models. |
| Choose | `app/src/parts/score.ts` | Gives every part a score and puts them in the order they are cut out. Pure code, no AI. |
| Order | `app/src/parts/order.ts` | Decides which piece is glued first (the farthest) and which last (the nearest). |
| Make | `app/src/parts/makeCard.ts` | Makes the card. It can be edited like any other. |

## What is worth cutting out

A part's score is a product, so one bad mark is enough to keep it off the card:

- **Interest.** People and animals first, then presents, cakes, balloons and toys, then flowers and trees, then houses and chairs. Something the
  AI has no word for counts only when its outline is sharp and there is something to see on it. The main subject counts for more.
- **Size.** Too small for scissors (under 3 mm on the card) is out. So is what fills most of the photo; a portrait may.
- **Whole.** What runs out over the photo's border is worth less: its straight side looks wrong.
- **Cuttable.** Thin twigs and loose scraps count against it.
- **Edge.** The outline should follow a clear edge in the photo.

Never cut out: a face, an ear or a hand of somebody who is cut out; a blurred patch of background; a wall, floor or sky; one outline round two
people when both were found by themselves. Allowed on top of another piece: a hat or scarf on its wearer, a present in front of a tree, and a
large plain part such as the hair or a jumper (a second layer, as in 3D decoupage).

**The slider only ever adds.** The next part is the best of what is left, given what was taken: one more of the same is worth a little less, and so
is a piece that would lie edge to edge with others like a jigsaw puzzle. A card with eight pieces therefore holds the card with five. A new card
starts with what is clearly worth it: 1 to 8 pieces. Parts can also be clicked on and off, on the photo or in the row under the sliders.

## Which piece lies on top

Two pieces that touch are compared, by the first of these that says anything:

1. One lies inside the other: it is on top.
2. With a depth map: the nearer side of the line they share is on top. (There is no depth model in the program yet; the code is ready for one.)
3. The piece whose outline goes on round, where the other has a bite out of it, is in front. So is the one that stands lower in the photo.

## The pieces

The card and the pieces are the same matte photo paper, printed equally well: otherwise the pieces look paler than what they are cut from.
Each lies exactly where it was in the photo; how crooked it is cut and glued is up to the skill. At high skill the pieces are therefore hard to see
in the everyday view. A photo of the card shows their edges and shadows.

**Cut close** (owner, 26 Dec 2026: "For the cut outs you need to replace the boarder and cut closer to the subjects"). SAM draws its outline on 256
dots over the whole photo and runs 2 to 3 dots outside the subject; the helper now moves it to where the colours in the photo change
(`refine.snap_to_picture`). Measured on 21 outlines in three photos, as how strong the photo's own edge is along the line: 146 as SAM draws it, 178 gone
over once, 187 three times. A longer reach (2.5 dots instead of 1.5) hits a clear edge even better, but nibbles at hair in front of something
equally dark. The scissors aim 0.2 mm inside that line instead of the style's 1 mm outside. Where they stray outside anyway, the
paper shows the subject mirrored at its edge (margin fill 'subject', `app/src/build/marginBleed.ts`), never the room behind it. Averaged colours
were tried first: a wide strip then looks like a brown smear.

## Known weak spots

- Behind a cut-out the card still shows the same thing, as with two real prints. At Daycare a second tree top, or half a second
  face, can stick out beside the first: with the strip of background gone there is less paper to hide it.
- Things seen through a window, or two chairs that overlap, are sometimes one part.
- Without the AI helper the window says so and makes nothing.

## Tried on

Twelve photos (families, pets, snow, birthday, street, portraits), looked at one by one, three rounds of scores. Tests:
`app/src/parts/__tests__/parts.test.ts`, `backend/tests/parts_test.py`; with the real AI and real clicks: `app/tests/ui/autocard.mjs`.
