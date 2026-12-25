# Mended with gold, and a card that has been through the post

Owner, 23 Dec (both tried as lab films on `cloud/wild-experiments`, both got a yes, then put on hold; off hold 25 Dec):
gold mending, "Yes, on any card, and the skill level decides how neat the gold is"; the posted card, "Yes, with a
slider for how rough the trip was". Known faults of the films: the gold was too clean and even, the bent corner too simple.

Neither film's code is used. Both are built on what the card already has, so that every view draws them.

## 1. Mended with gold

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
