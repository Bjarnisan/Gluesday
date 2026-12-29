## The little sibling (`app/src/sibling`)

A second visitor to the desk, off unless switched on (View > Little sibling). Loaded with the app: `choice.ts` (the switch, the note's state, taking off), `install.ts` and `SiblingNote.tsx`. It uses the paper cat's door (`cat/door.ts`) with its own `DoorTimes` and rules (`door.ts`, tested without a window); while off there is no door. `visit.ts` and the rest load on the first visit.

- **When**: still for 25 s, nothing open, typed, drawn or poured, no cat (each visitor's `busy` looks for the other's canvas), something done since its last visit, and no selected piece touched in the last minute. Pointer, key, wheel, drag, a change to the card or a moved view ends a visit.
- **Shown, then added**: on the way a thing is only shown (`engine.setProject` with a card that has it, Standard view only); one `updateProject` adds it on arrival. Borrowing your piece is only ever shown, so it cannot be saved moved.
- **Its things** are ordinary layers with `sibling: 1` and Daycare looks, in one group. `pourTarget`, the glue tool and the pen skip them, so your glitter, glue and drawing stay in layers of your own. `recordDesk` passes over them (no offcuts), and both copy rules (`state/recutRules.ts`) drop the mark. Its pour runs through `pourGlitter({ own })`, which leaves your tool settings, selection and busy flag alone and drops the result if you have moved.
- **Where**: `places.ts` keeps off every visible piece, tape, glue and poured path; a plain shape over 55 % of the card counts as paper; a picture used as the card's paper means it adds nothing.
- **The hand** (`hand.ts`) is construction paper cut by the app as the cat is (`cat/sprites.ts`), on its own canvas that takes no pointer input and is in no export.
- **3D paper and Ray traced**: the hand comes, the piece appears when it arrives. Not while the card is tilted.

## The toy theatre (`app/src/theatre`)

The things on the card act a little play, watched or filmed (DOC-283). Loaded only when asked for: `ui/ShowDialog` (File > Put on a show) and `ui/SendShow` (Save or send > A show) are lazy; `model/show.ts` (the saved cast) is the only part loaded with the app.

- **Reading the card** (`parts.ts`): an off-screen Standard engine renders one picture of the whole card, and one more for each player that something else lies over; each is cut along its outline. `cast.ts` (pure) decides what is stuck onto what and suggests the parts.
- **The play** (`play.ts`, pure and seeded from the card): tracks of key poses for every piece. A move asked for while the last one runs waits its turn. `motion.ts` measures speed picture by picture for the tests.
- **The stage** (`stage.ts`, `gl.ts`, `geometry.ts`): its own small WebGL2 renderer (three shadow maps, several samples a picture). The backdrop is lit evenly (a row of small lights would print each flat on it several times); a near-white card gets a sky of paper strips under it.
- **Show and film** (`show.ts`, `sound.ts`): the film uses `film/sink.ts` and `sound/mix.ts`.

## Paper snowflakes (`app/src/snowflake`)

A sheet folded to a 30 degree wedge, snipped, and opened out. A piece on the card is a shape layer with `snow` (versioned recipe: sheet size, seed, skill, the snips as cut, and which part this is). `geometry.ts` is pure and seeded: the snips are made once in wedge coordinates, `unfold` samples the sheet back through the twelve reflections (plus each layer's slip, which is zero on a fold) and every part that is no longer joined is its own outline. A line that goes right across the packet on its own is a trim (the offcut is binned); paper freed because snips meet is kept as pieces. `source.ts` hands the outline to the normal piece build with `punched` (the cut is already made) and `folds` (the creases: lift and groove, stamped by `rasterize.ts`). `SnowflakeDialog.tsx` is the snipping table, loaded on first use. The sheet is unfolded in a worker (`unfold.worker.ts`), since that is seconds of pixel work for a card with a few flakes. `surprise.ts` plans the "Surprise me" snips (mixtures of rim, middle and shapes, with bridges sized by skill). The creases are both a lean in the lift field and a faint tone in the colour (the lamp alone does not show a few degrees at card size). Ways in: the Shapes flyout, the File menu, right-click on the card; a snipped piece opens again by double-click. Not done: the lace shadow from a lamp behind (needs renderer work).
