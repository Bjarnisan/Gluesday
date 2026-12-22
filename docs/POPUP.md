# The pop-up card

Edit > Pop-up card, the menu on the bare card, and a button on the home printing page (File > Print). The card opens to a
right angle: the page it is made from is the back wall, and some of its pieces stand on a floor page in front of it and
fold flat when the card shuts. A folded card gives its inside (the inside page being looked at, else the fuller one); its
front and back pages go on the outside. A one-page card has nothing on the outside.

## The one mechanism

Parallel folds. A standing piece is parallel to the wall at depth `a`, held by a tab folded back onto the floor and by one
or two paper strips to the wall (or to a piece behind) at height `b`. With the two pages these are parallelograms, so every
length holds at every opening. `a + height <= page height - 5 mm`: nothing sticks out of the shut card. A piece whose own
foot is too thin gets a card post behind it.

## What stands (`popup/units.ts`, `popup/solver.ts`)

- A piece lying mostly on another, or overlapping one of its group, stands with it.
- Flat: loose bits (cut-out lettering), too small, wider than the card, too tall, high up in the picture (sky), very large
  (background), no depth left, no spot for a strip or a foot, or more than six already standing. Each gets one sentence.
- Depth: 25 mm for the backmost to 45 mm for the frontmost, each its own, deeper only where pieces behind one another ask.
- Strips and their glue areas never cross words or faces on the wall (lettering, handwriting, pictures that are not
  card-sized, stuck-on eyes). Other decoration is crossed only when nothing else folds, and the dialog says so. A piece
  whose strip could only cross words stays flat. A picture counts as a face: the program cannot tell.
- A standing piece may not hide words. Lettering that one would hide, seen from 24 to 40 degrees above the floor, goes
  down onto the floor in front of every standing piece: same size, same materials, reading towards the viewer, at least as
  far from the fold as it was. It is printed on the floor sheet (no extra cut-outs to glue: nothing to misplace). No room
  there: the piece stays flat and the window says why. Words that are not hidden stay on the wall.
- A strip is printed, and shown, in the colour of what is behind it: the wall, or the piece it is glued onto. An end that
  goes on the front of a piece has a flap with that bit of the piece's picture, folded under onto its bare side.
- The person may turn any piece off or on (`project.popup`, undoable). On overrides sky, background and the limit of six,
  never the geometry.

## The picture (`popup/scene.ts`, `ui/popup/PopupView.tsx`)

The 3D paper renderer, on a canvas of its own inside the dialog: the card's own paper, lamps and shadows, the pieces built
as the app builds them and moved where the solver puts them. It does not change the renderer chosen for the card. A
eye is aimed and set back so that the whole card is in view at every opening, for any format (`popup/frame.ts`). A
computer that cannot run 3D paper gets a sentence instead of the picture; choosing pieces and printing still work, and the
guide page then has no picture of the finished card.

## Sheets (`popup/sheets.ts`, `popup/draw.ts`)

One page of steps, then the card (in two halves joined by a 12 mm tab when it is too long for one sheet), then the parts.
True size; the whole card is made smaller only when a page cannot go on the paper. Cut = solid, mountain fold = dash-dot,
valley fold = dashed, glue = hatched with a number that is on both faces, both areas the same size (the drawings of a
piece's back are full size). The one exception is the joining tab of a two-half card: it goes behind the wall, where
nothing can be printed, so only the tab carries the number. A 10 cm line on every sheet.

The outside pages come last and are printed by their own button, on the back of the card sheets: the sheet is turned over
left to right like the page of a book. They are mirrored for that.

The maker's skill never changes the sheets. At Daycare the on-screen card shows one piece glued to the wrong page.

Glue drawn on the card is left out: the piece it was under now stands.

## The demo card

It has the same seeds and layer ids on every load (a photo's cut edge depends on the id), so what stands does not change.

## Not done

- Nothing has been built or printed on paper; the turning guide for the outside is untried on a printer.
- V-folds.
- The floor page is plain: the other inside page of a folded card is not used.
- The ray traced view does not show the pop-up (the dialog always uses 3D paper).
