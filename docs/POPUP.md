# The pop-up card

Edit > Pop-up card (also in the menu on the bare card). The page being looked at becomes the back wall of a card that
opens to a right angle; some of its pieces stand on a floor page in front of it and fold flat when the card shuts.

## The one mechanism

Parallel folds. A standing piece is parallel to the wall at depth `a`, held by a tab folded back onto the floor and by one
or two paper strips to the wall (or to a piece behind) at height `b`. With the two pages these are parallelograms, so every
length holds at every opening. `a + height <= page height - 5 mm`: nothing sticks out of the shut card. A piece whose own
foot is too thin gets a card post behind it.

## What stands (`popup/units.ts`, `popup/solver.ts`)

- A piece lying mostly on another, or overlapping one of its group, stands with it.
- Flat: loose bits (cut-out lettering), too small, wider than the card, too tall, high up in the picture (sky), very large
  (background), no depth left, no spot for a strip or a foot, or more than six already standing. Each gets one sentence.
- Lower in the picture stands nearer the front; what lies on top stands in front of what it covers.
- The person may turn any piece off or on (`project.popup`, undoable). On overrides sky, background and the limit of six,
  never the geometry.

## Sheets (`popup/sheets.ts`, `popup/draw.ts`)

One page of steps, then the card (in two halves joined by a 12 mm tab when it is too long for one sheet), then the parts.
True size; the whole card is made smaller only when a page cannot go on the paper. Cut = solid, mountain fold = dash-dot,
valley fold = dashed, glue = hatched with a number that is on both faces. A 10 cm line on every sheet.

The maker's skill never changes the sheets. At Daycare the on-screen card shows one piece glued to the wrong page.

## Not done

- Nothing has been built in paper yet.
- V-folds, the printed outside of the card, and the pop-up in the 3D paper and ray traced views (the dialog draws it itself,
  the same in every mode).
- The four-page card: only the page being looked at is used.
