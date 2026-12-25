# Mended with gold, and a card that has been through the post

Owner, 23 Dec (both tried as lab films on `cloud/wild-experiments`, both got a yes, then put on hold; off hold 25 Dec):
gold mending, "Yes, on any card, and the skill level decides how neat the gold is"; the posted card, "Yes, with a
slider for how rough the trip was". Known faults of the films: the gold was too clean and even, the bent corner too simple.

Neither film's code is used. Both are built on what the card already has, so that every view draws them.

## 1. Mended with gold

Owner, 25 Dec, on the first form: "It's not looking quite right. Look up more examples of kintzugi. The Japanese style".
So 1.1 is what new mends are; 1.2 is the first form, kept for the cards that already have it.

### 1.1 As old bowls are mended (new mends, from 25 Dec 2026)

**What was measured** (about 20 museum pieces looked at, 5 measured; widths from the size of the piece, about 20 % sure):

| | Real pieces | Ours at God-like |
|---|---|---|
| Width of a line | in the middle 0.6 to 1.8 mm; on one bowl the widest is 3 to 6 times the narrowest | about 1.1 mm at the default 1.6 mm, thinner in long runs, wider into a joint and at a chip |
| Height | a small round swell that runs out to nothing at the sides; no shadow, no gap | about 0.08 mm in the middle, nothing at the sides; no shadow of its own; where it steps down from a glued piece the step is filled with a short slope |
| Surface | gold powder on lacquer, burnished: satin; the light comes back along one side, brighter where it was polished | roughness 0.29 to 0.51 in patches, each grain its own way; in photos four tenths mirror, the rest scatters |
| Colour (sRGB) | from 221,164,81 to 139,85,40 as the light is; beside white a sixth to two fifths as light, hue 33 to 40 | the picked colour, a quarter darker and slightly browner |
| Joints | nearly always three lines, a small web between them | the same |
| Lines | nearly straight between small sharp turns; some die out thin | the same |
| Missing bits | filled with solid gold, at the rim and where it was hit | a patch where it was hit (most cards), a chip at the edge (more than half) |
| Red-brown lacquer | a hair, here and there; mostly none | none; a hair at Weekend crafter |

**What it is in the card.** The same layer, kind `gold`, locked, with `mend` (`v: 2`): every crack point by point with its
width, the chips, in how many parts it broke, and where it was hit or the line that was drawn. `path` is the main crack.
A layer without `mend` is the first form and is drawn by the code of the first form.

**The break** (`craftbox/goldBreak.ts`). Click = the card was hit there: three cracks run from that point to the edges,
the main one across the shorter way and askew. Drag = the main crack is the drawn line. Each further piece is a crack
that forks off another one and runs to the edge or into a third, where there is most room. "Pieces" (2 to 8, 4 to
begin with; All settings) adds cracks to the same break: those that were there stay. One or two hair cracks die out.

**The gold** (`craftbox/goldMend.ts`, one relief sprite, worked out in squares).

| Skill | The gold |
|---|---|
| God-like | covers every crack, flowing width, clean edges, a web in every joint |
| Master paper artist | the same with a small pool here and there |
| Weekend crafter | width wavers, longer pools, brush marks, now and then a hair of lacquer or a torn edge beside it, some powder |
| Kindergarten | gold paint with a brush that is too big, streaks where it ran dry, white glue at the sides, a drop |
| Daycare | the same, wider off the line, whole stretches bare, smears and dust |

**Views.** Standard: its own metal look in the craft box pass (`u_metal` 2). 3D paper, ray tracing and photos: the relief as a
solid with a metal skin. The sprite of a mend is built finer than other things (at least 11 px per mm, to 3.6 million px).
The film lays the gold crack after crack.

**Not done.** The parts of the card do not really lie at different heights (only the gold leans a little). Where a crack
crosses a piece that stands well off the card, the gold steps up steeply and shows a small dark place in photos.

### 1.2 The first form (cards mended before 25 Dec 2026)

**What it is in the card.** One craft box layer, kind `gold`, locked in place (a tear cannot be dragged about):
`path` (the line of the tear, stored point by point, so it never changes), `seed`, `sizeMm` (width of the seam),
`color`. The maker's skill is the layer's own, else the card's, like every other craft box thing. A card without
such a layer is drawn exactly as before.

**The tear.** The app has no other way to tear a card in two, so the tear is made when the card is mended: pick
"Gold mend" in the craft box and click (a natural tear right across the card, through that point), or drag to say
where it went. A slow wander, a middle one and a fine jag, as torn board does; one or two short side cracks.

**What is drawn** (`craftbox/gold.ts`, one relief sprite): the torn lips (the pale inside of the paper, wide on one
side and thin on the other), the dark line of the crack, a bead of lacquer and on it the gold powder.

| Skill | The gold |
|---|---|
| God-like | exactly on the tear, one width, smooth, no spill |
| Master paper artist | a slight hand: width breathes a little, small pools where cracks meet |
| Weekend crafter | off the line here and there, pools, thin places where the brown lacquer shows |
| Kindergarten | wandering, lumpy, drips and dabs beside it |
| Daycare | very uneven, stretches left bare, blobs and specks |

**Views.** Standard and saved pictures: the craft box pass, with a metal look for this kind only (the gold takes its
colour into what it mirrors). 3D paper and photos: the same relief as a solid with a metal skin.

## 2. Through the post

**What it is in the card.** A craft box layer of kind `post`, locked (`seed`, `trip` 0..1 = how rough, `sheet` = the
id of its creases), and one generated sheet of creases in `crease.sheets` (the format a crumpled card uses: bent
corners, soft creases, waves in the outline, cracked print on the sharp folds). Taking the card out of the post
removes both, and so does deleting the layer. Skill has no say: the post office is not the maker.

**Where.** "Send it through the post" is in the card's menus beside crumpling; the slider "How rough the trip was"
and "Take it out of the post" are under Style, The card (All settings), and under the layer's own properties.
The slider redoes the same trip when it is let go.

**Ink and dirt lie on top.** A stamp and a sorting belt touch whatever stands highest, so the marks are drawn
after everything else in every view, over pieces, tape and letters, also ones glued on after the trip. In 3D paper and
photos the film rests on the highest spot within 1.2 mm, so it does not dip into a piece's edge. A bead of hot glue
takes no ink and stays clean. (Not done: ink breaking at the edge of a foam-raised piece, and the missed paper in
its "shadow"; water droplets take ink like the rest.)

**The belts** leave a few soft scuffs: one to three degrees off the way it travelled, each its own way, of uneven
length and strength, fading out at both ends, with the odd short scuff across.

**With the rest of the app.** The film of the card shows the marks last, without a hand; the gold is laid along its
tear like a line of yarn. The marks are not copied or duplicated (a card has been on one trip). A folded card
travels shut: the inside cannot be posted, only the front or the back. The creases and bent corners are of the
sheet, so they show through on the other pages; no ink or dirt does.

**One trip from one number** (`post/trip.ts`): the seed decides which corner went first into the sack, the way the
sorting belts ran and where the postmark landed; the roughness decides how far all of it goes. The bent corner is
rubbed, dirty and creased where it is bent.

| On the card | Gentle (0) | Middling (0.5) | Rough (1) |
|---|---|---|---|
| Bent corners | one, barely | one clear fold | two or three, one crushed |
| Creases | none | one or two soft ones | several, one across |
| Rubbed edges and corners | a touch at the corners | bands 1 to 2 mm | up to 4 mm, fluffed corners |
| Sorter scuffs, scratches | faint | a few belt scuffs | stronger, with scuffs across and black rubber marks |
| Postmark | clean, a little uneven | smudged | dragged and doubled |
| Dirt | almost none | grey bloom at the edges | grime, thumb print, specks |

The postmark is invented: a made-up town, a made-up date line, wavy bars. No real service's name or mark.

Numbers for the wear come from the real photos listed in `references/17-paper-wear-deformation/NOTES.md`: rubbed
bands 1 to 4 mm wide, larger at corners; hairlines 0.1 to 0.3 mm; handling dirt as low-contrast grey blotches
5 to 50 mm across.
