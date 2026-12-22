# View > Your card in fifty years

A look at the user's own card as it might be after up to fifty years, in one of four life stories: on the fridge in the
sun, in a shoebox, in a wallet, with a coffee ring. From the view a picture of the old card and a film of the years can
be saved. **The card is never changed**: the view only reads it, so there is nothing to undo and nothing new in the
project file.

A new card with the old look is **not** offered. The fading, the bright shapes, the rings and the wear belong to a
picture of the card, not to its pieces; no setting of the pieces can carry them. (The saved picture can of course be
used with File > New card from my own photo, as a flat print.)

## How it works

Code: `app/src/timemachine/` (`model.ts` numbers, `maps.ts` maps, `shader.ts` ageing, `view.ts` drawing, `output.ts`
picture and film) and `app/src/ui/dialogs/YearsDialog.tsx` (loaded when the view is opened).

Made once per card: a picture of the flat card from the **Standard** renderer (the card's light, no camera look, no
table; also while 3D paper or Ray traced is on), the same without glitter, and per story the same without the pieces
that will let go. Per pixel: what it is made of, distance from its own edge, which loose piece it belongs to. After that
only the year changes: one shader pass, so the slider follows the hand. The colour drawn is the lit card plus
(aged colour - made colour) times the light on it, so at "just made" it is the card itself.

Everything random is seeded from the card's id and the story: the same card ages the same way every time.

A piece does not let go while something stuck on top of it still holds (a strip of tape, another piece), so a stack
leaves from the top down. Small pieces hold longer than large sheets, and cut letters longer still, so the greeting is
the last to go. Some paper pieces that stay come loose at all but one corner: on the fridge they swing down, lying flat
they are only nudged round. Nothing with something stuck on it does that.

## How much comes off

The owner chose "about half as much" as the first version: you still see what the card was, and some bright shapes.
Counted over eleven cards (ten quick cards, one per occasion, made at each level, and one busy card with every material),
pieces that have let go after fifty years, first version -> now:

| Level | Fridge | Shoebox | Wallet | Coffee ring |
|---|---|---|---|---|
| Daycare | 55 % -> 62 % | 32 % -> 41 % | 69 % -> 73 % | 52 % -> 53 % |
| Kindergarten | 24 % -> 49 % | 15 % -> 33 % | 31 % -> 65 % | 17 % -> 41 % |
| Weekend crafter | 63 % -> 31 % | 28 % -> 14 % | 82 % -> 40 % | 51 % -> 25 % |
| Master paper artist | 14 % -> 15 % | 2 % -> 4 % | 25 % -> 22 % | 10 % -> 10 % |
| God-like | 0 -> 0 | 0 -> 0 | 0 -> 0 | 0 -> 0 |

Letters gone at Weekend crafter: fridge 64 % -> 16 %, shoebox 35 % -> 3 %, wallet 88 % -> 26 %, coffee ring 50 % -> 10 %.
The halving is of all the cards together. A card made mostly of large shapes drops less: the busy card went from
25 to 17 of 34 pieces on the fridge and from 27 to 18 in a wallet; a birthday card from 11 to 5 of 25 and 14 to 6.

In the first version a Weekend crafter's card lost more than a Kindergarten one, because the younger styles use white
glue and the others a glue stick; the two now hold closer to each other, so the order is that of the skill levels.

Film: up to 1280 px on the long side, 24 frames a second, about 13 seconds, webm or mp4 as the browser can write it
(about 6 MB as webm for a busy card).

## Skill

The maker's skill level sets how fast the materials age (x1.7 Daycare, x1 Weekend crafter, x0.25 God-like: cheap or
archival stock) and how long glue and tape hold (x0.4, x0.45, x1, x1.5, x1000). God-like loses no piece within fifty
years but still fades and yellows.

## Known and guessed

Nothing here has been compared with real old cards. Treat every number as a plausible choice, not a measurement.

**Known from conservation practice (the direction and the order, not our exact numbers):**

- Light fading is roughly first order and goes with the total dose (lux x hours). The ISO Blue Wool steps are used as a
  ladder of light sensitivity; each step needs about two to three times the dose of the one before.
- Among the most light-sensitive things on a card: felt-tip and other dye inks, dyed tissue and construction paper, dye
  inkjet prints. Carbon black, graphite and most artists' pigments hardly fade.
- Colour photographs lose dyes unevenly: in light and in dark storage the balance of a print shifts.
- Paper with much groundwood (newsprint, construction paper, many magazines) yellows and browns in a few years;
  alkaline office paper and cotton rag (watercolour paper) very slowly. Heat and damp speed it up.
- Outdoor and window-lit offset print tends to turn blue: magenta and yellow go before cyan and black.
- Rubber cement and pressure-sensitive tapes darken to amber and brown, lose their tack, and leave a stain; old clear
  tape dries and its carrier can fall off leaving the stain. PVA stays comparatively clear.
- Foxing comes with damp storage. Handled and folded items wear first at corners, edges and creases.

**Guessed:**

- The light in each story: 3 Mlx h a year on a sunny fridge, 0.5 on a kitchen table, 0.05 in a wallet, 0.002 in a box.
  Real rooms differ by a factor of ten.
- The dose that takes half of each material's colour (Mlx h): felt-tip 8, tissue 7, construction 14, newsprint 20,
  inkjet 25, wrapping 25, printer 40, magazine 40, offset 45, coloured card 60, chromogenic print 75-80, poster paint
  150, watercolour paper dye 150, wax crayon 250. They follow the order above; the values are not measured.
- Years for most of the yellowing in a dry dark room: newsprint 9, construction 16, kraft 35, cardstock 90, printer
  120, cotton watercolour paper 400.
- Years a fixing holds paper (before the place, the size and the skill are counted in): loose 0.6, rubber cement 24,
  tape corners 32, foam pads 44, spray 48, hot glue 56, glue stick 80, glitter glue 120, white glue 140; tape: masking
  24, clear 32, electrical 40, washi and duct 80. The places multiply by 0.28 (wallet) to 0.5 (shoebox). These are not
  lifetimes from any source: they are set to give the counts above.
- Everything about coffee, dust, grease, creases, cotton, eyes, buttons, yarn and foil.

## Limits

- Shows the open page of a card that opens.
- Opening takes several seconds the first time (the card is rendered and the shader is built); another story takes a
  second or two the first time. The slider itself follows the hand.
- A faded or bright footprint shows the colour under a piece as it was, so over a photo it can look like a dark patch.
- Fallen pieces lie below the card; a busy old card ends with a heap there, some of it cut off by the picture's edge.
- Lifted and curling corners are not added over the years.
- A piece that lets go leaves the card as a flat cut-out of how it looked; see-through tape is drawn as its own colour.
- The faded colour of a dark paper is pulled towards one pale pulp colour; real dyes differ from brand to brand.
