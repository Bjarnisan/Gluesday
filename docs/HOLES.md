# Holes: poke one through the card

Owner, 25 Dec 2026: "And I want to be able to puncture holes. How clean the hole is depends on skill".

## What it is

The third choice of the **Cut** tool, **Holes** (key O). (It has no button of its own: the tool strip has a ceiling of ten
things, `ui/level/budgets.ts`, which only the owner raises.) A click makes a hole there, a drag a row of holes. The hole goes straight
through everything that lies at that spot: the glued pieces and the card. Through it one sees what lies behind: the table,
the cutting mat when no table is in the picture, or the inside page of a card that opens.

| Tool | Hole, mm | What it does to the paper |
|---|---|---|
| Pin | 0.5 to 1.6 (0.9) | pushed apart: a dent, a few hair tears |
| Awl | 1.2 to 4 (2.2) | pushed apart: a dent, tears along the grain, at low skill a flap |
| Pencil | 2.5 to 7 (4.5) | as the awl, wider, and a grey smudge of graphite on the rim |
| Hole punch | 2 to 8 (6) | cut out: round and clean, a small burr |

One size control. Each tool remembers its own size. "Space in a row" is how much paper stays between two holes of a drag. Shift keeps the row straight.
The fifth choice, "Take away", makes the paper whole again where one clicks or drags.

This is not the craft box's "Pin holes" (`craftbox/pins.ts`). Those are painted points for pictures that shine by
candlelight, up to 8000 of them, and do not open the paper. These are openings. Both stay.

## What a real hole looks like

Looked at (real photos, `references/`): `03-torn-edges/tear-profile__torn-hole-curled-flaps__commons.jpg`,
`13-ui-paper-craft/craft-desk__spiral-binding-punched-holes__commons.jpg`,
`11-cutout-lettering/inventive__cross-stitched-pierced-letters-bookmark__flickr.jpg`,
`17-paper-wear-deformation/torn-corner__spiral-page-ripped-holes__flickr.jpg`.

- Pushed through: the paper opens in petals between tears. The petals bend away from the hand, so the front slopes down
  into the hole and the back has a raised collar with a torn, fibrous, uncoloured rim. Tears end in a sharp slit.
- Punched: no slope to speak of, a sharp line, the odd tooth where the punch was blunt.
- What lies behind is in shade on the side the light comes from. A hole of a millimetre is simply dark.

Measured later the same day, for version 2 (real photographs and films; only the numbers are kept here):

| | Real | How many, how sure |
|---|---|---|
| Line of a punched hole (1.17 and 1.83 mm, paper tape) | uneven by 6 to 14 µm | 6 holes, one photograph with a scale: sure for that paper |
| Fibres standing into a punched hole | 0 to 3, each 0.02 to 0.15 mm | the same 6 |
| Pin from the front | the dent is about twice as wide as the opening and lies to one side of it; the opening is a nearly black crescent; one flank dark, one light; dents of neighbours run together | about 25 in one row, one film |
| Awl in card on foam, from the front | small dark ovals, hardly a rim | about 40, one film |
| A point through foil or paper | 3 to 6 straight sides with corners, not round | about 15, two films |
| The back | torn collar 0.5 to 0.8 of the tool high, fur 0.1 to 0.25 of the tool, single fibres to 0.9 mm | a few, two films, scale only from the tool |

No real close-up of a pencil's hole in white card from the front was found: how much graphite stays on the rim is an estimate.

## Skill

Skill decides how clean a hole is when it is made; it is kept with the hole. Changing the card's skill later changes no
hole (a hole in paper stays as it was made, as with pin holes). No tool is locked at any level.

| | Daycare | Kindergarten | Weekend crafter | Master | God-like |
|---|---|---|---|---|---|
| Too big, up to | 45 % | 31 % | 18 % | 7 % | exact |
| Out of round | much | some | a little | hardly | round |
| Tears | 3 to 6, long | 3 to 5 | 3 or 4, short | hair tears | none |
| Hanging flap | often | sometimes | rarely | never | never |
| Punch: dot pulled off, torn bit | always, if it does not hang | often | sometimes | never | never |
| Second try beside it | often | sometimes | rarely | never | never |
| Off the spot | 1.2 mm | 0.7 mm | 0.3 mm | 0.07 mm | 0 |
| Row | uneven, off the line | | | | exact |

## Version 2: the paper itself, bent and torn

The owner on version 1: "The holes look artificial. They are too smooth and have a CGI look". It was a painted picture round a cut-out line: the same glow on
every side, no thickness, no fibres. A new hole (`f: 2` in the saved hole) is one body, and every view shows that same body.

- `holes/form.ts`, `holeForm(q, paper, detail, limit?)`: a net of the front, one of the back, the torn band between them, loose fibres, the punched dot where
  it still hangs, dirt. In mm round the hole's middle. The paper is pulled down round the tool, more on the side the tool leaned to; it gives way at a few corners
  chosen by the grain; the tongues between them hang down and are worn by the tool. A punch cuts straight, rounds the front edge a little and leaves a
  few fibres. All of it comes from the hole's seed, so no two are alike and the same one is the same every time.
- Skill: a surer hand makes a rounder opening with shorter tears. Even God-like has fibres, thickness and a slightly uneven line, and no fault. Below about
  Weekend crafter a hole may be only half through, or a dot may still hang.
- The thinnest pins (up to 1.1 mm) at Daycare and Kindergarten (skill under 0.375) mostly leave a dent: one soft tongue stays in the hole and the opening is a small nearly black
  crescent on one side of it (`moonOf`). With the tears of a bigger tool they read as little stars from card distance.
- Each sheet under one push tears in its own way (`o`: how many sheets the tool had gone through before).
- Holes close together share the sheet between them (`Limit`): their dents add up and neither draws the other's paper. Near the edge of a piece the dent runs out (photo).

| View | How it shows the body |
|---|---|
| Photo | laid into the sheet as real paper (`raytrace/shape/poked.ts`, `punched`). Light, shadow and what lies under it come by themselves |
| Standard, saved picture, PDF | the body lit once from the card's light (`holes/lightForm.ts`), laid on as a small picture |
| 3D paper (cards with `pokedAs`) | the same body laid into the sheets, coarser (`three/scene3d/bentRims.ts`), with the light of the painted rim laid over it; tape and a card that stands open as in the next row |
| 3D paper of older cards, Ray traced while one works | the outline is cut out, the lit rim is on the sheet, and the opening has the shade of the same body (`holes/shadeSheet.ts`): without it the table in the hole was as light as beside the card and read as a film lying on it |

Tape over a hole (`holes/tapeForm.ts`) has no form of its own: it takes the dent of the sheet right under it, made by the same push. That may be another strip of tape (`Poke.onTape`, holes made from 1 Jan 2027 on): the upper one lies on it, tears by itself, and is not bent down a second time. Before, it took the dent of the paper below both. Masking and washi tape tear there, short and
crisp, with a few small creases, and a little of the tape is pulled in over the rim. Clear, electrical and duct tape stretch first: a smaller, rounder hole with a smooth lip that catches
a thin line of light. A punch cuts all of them along the sheet's own line. In the photo the strip itself goes down (`raytrace/shape/pokedTape.ts`): by as much as the sheets under
it did, never steeper than tape bends and never more, so the paper cannot come through. In the other views its light and shade are laid on the strip (`holes/tapeLight.ts`); clear tape gets
only the line on its lip there, for the shade of the paper is seen through it.

Ray traced while one works does not bend the paper: its light is too soft to show a dent, tried and looked at.

A hole without `f` is version 1 and is drawn by `holes/shape.ts` and `holes/stamp.ts` as before. `holes/sheetOf.ts` decides. An old card shown by the old and the new code: no pixel
is different. The numbers of version 2 are pinned too (`holes/__tests__/form.test.ts`, `samples/holes-v2.gluesday`): a better hole is a version 3.

## Saved data

Two optional fields with the same shape, `model/pokes.ts`:

- `Project.pokes` (and `PageContent.pokes` for a page that waits): holes in the card, canvas px.
- `LayerBase.pokes`: holes in a piece, in the piece's own coordinates (canvas px at scale 1). So a hole goes where its
  piece goes: move, turn, resize, copy and delete need no code of their own.

```
pokes: { v: 1, list: [{ x, y, d, t, s, n, m?, b?, f?, o? }] }
```

`x y` middle, `d` how wide the tool is (mm on the card), `t` tool, `s` skill 0..1, `n` seed, `m` how a step on the card lay in
the sheet when the hole was made (2 x 2: turn, size, stretch and flip of the piece; absent = as the card), `b: 1` seen from
the back of the leaf. All sheets one push went through share `n`. `f: 2` the form of the hole (absent = version 1), `o` how many sheets the tool had been through before.
**`v` is a promise.** `holes/shape.ts` draws version 1 and is not changed any more once a release has it: a better hole
gets a mark beside it (`f`). `holes/__tests__/shape.test.ts` pins the outline of some version 1 holes by number.
The samples test reads a card with holes.

A card without holes has none of these keys, and takes none of the paths below.

## How it is drawn

A hole is one closed outline in mm round its middle (`holes/shape.ts`), and a small picture of its rim
(`holes/stamp.ts`: what the paper's colour is multiplied by, what is added, how open it is, the shade inside).
Everything else uses those two.

1. **Pieces**: `build/pokePiece.ts` cuts the outline out of the built piece, as `burnPiece.ts` does for fire. So every
   renderer, the print, hit testing and shadows have the hole. Tape is no built piece: `build/tapeHoles.ts` ends it at the hole the
   way a strip is torn across the edge of a card.
2. **The card**: `Engine.asDrawn` hands the renderers a card whose `burn` is the fire's map with the holes joined to it
   (`holes/drawn.ts`). That map is in no file. Everything that already looks through a burnt hole (table under the card,
   glue that ends at the hole, the page behind, candle, ball of paper) therefore looks through these. The map has the
   fire's own map in it (`fire`), and char, thinning and curling ask only that.
3. **Standard, saved picture, PDF**: `render/holeCard.ts` lays the small pictures on the card in one draw call.
4. **3D paper, photo**: the outline is cut exactly out of the card's sheet; the rim comes with the marks film. With `pokedAs`, 3D paper lays the sheets whole (`holes/whole.ts` `wholePaper`) and puts the holes in afterwards, as the photo does.
5. **A card that opens**: the other face of the leaf gets the same holes mirrored, with `b` turned round. With one page open, the inside page behind it is pictured (`burn/underPage.ts`) and shown in the hole by every view; 3D paper and photos lay it as a sheet under the card (`pageBehind`, three/scene3d/build.ts).

## What it takes (1 Jan, cloud, one core, no workers)
A card with 70 holes and four pieces, from nothing, the middle of three runs: pieces 898 ms (1,196 before), 3D paper 930 (1,101), a photo's scene 2,448 (2,786), its bodies 677
(the same); together 4.96 s instead of 5.76. The card's outline is filled and traced anew for each lot of holes that touch, and both pass over what is empty now
(`geometry/raster.ts`, `geometry/contour.ts`: everything that is cut, lettered or glued goes through them); for the outline of a hole it is only asked whether there is paper
(`lightForm.ts`). The same to the last bit: `geometry/__tests__/passedOver.test.ts`, `holes/__tests__/seenFromAbove.test.ts`.

## Not done

- The dot of the punch does not fall on the desk.
- In Ray traced while one works, in 3D paper on tape, on a card that stands open and on cards without `pokedAs`, the rim is a lit picture on a flat sheet: seen from low down it has no height. The photo has it.
- Paper that is creased, posed or curled is bent only in the photo; 3D paper leaves out the shade in the opening there.
- Tape glued over a hole that was there before it stays flat, as it should.
- The graphite of a pencil and the back of an awl's hole have no real close-up of the same paper to compare with.
- A dot that still hangs from a punched hole lies over the inside page in Standard and 3D paper; in a photo of one open page little of it is seen. A PDF or picture saved through the Export dialog is made of the page alone and shows the table (or nothing) in the hole, not the inside page (looked at 26 Dec); not fixed.
- Buttons, eyes and pins are too hard: the tool leaves them whole and says so.
