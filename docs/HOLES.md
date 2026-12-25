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

No close-up of an awl hole with a free licence was found on 25 Dec (the archive's search was too busy), so depth of
the dent and width of the white rim are estimates.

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

## Saved data

Two optional fields with the same shape, `model/pokes.ts`:

- `Project.pokes` (and `PageContent.pokes` for a page that waits): holes in the card, canvas px.
- `LayerBase.pokes`: holes in a piece, in the piece's own coordinates (canvas px at scale 1). So a hole goes where its
  piece goes: move, turn, resize, copy and delete need no code of their own.

```
pokes: { v: 1, list: [{ x, y, d, t, s, n, m?, b? }] }
```

`x y` middle, `d` how wide the tool is (mm on the card), `t` tool, `s` skill 0..1, `n` seed, `m` how a step on the card lay in
the sheet when the hole was made (2 x 2: turn, size, stretch and flip of the piece; absent = as the card), `b: 1` seen from
the back of the leaf. All sheets one push went through share `n`.
**`v` is a promise.** `holes/shape.ts` draws version 1 and is not changed any more once a release has it: a better hole
is version 2 beside it. `holes/__tests__/shape.test.ts` pins the outline of some version 1 holes by number.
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
4. **3D paper, photo**: the outline is cut exactly out of the card's sheet; the rim comes with the marks film.
5. **A card that opens**: the other face of the leaf gets the same holes mirrored, with `b` turned round.

## Not done

- The dot of the punch does not fall on the desk.
- In 3D paper and photos the collar is painted, not bent paper.
- 3D paper and photos of one page of a card that opens show the table in the hole, not the inside page (the tool says so there). Standard and saved pictures show the page, and so does the card lying shut in 3D paper. The PDF of such a card was not looked at yet.
- Buttons, eyes and pins are too hard: the tool leaves them whole and says so.
