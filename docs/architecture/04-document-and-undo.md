## 4. Document, styles and undo

**The project** (`Project` in `app/src/model/types.ts`): `format` and `version`, id, name, timestamps, `styleId`,
`canvas` (size in px, dpi, preset), `background` (the card: paper, colour, an optional full-bleed picture, its edge
finish and the table it lies on), `lighting` (main light, plus
the optional light rig `lighting.rig`), `finish` (the capture `finish.capture`, paper texture and handling marks),
`layers` (bottom to top), `assets` (metadata only; the bytes live in `app/src/assets/assetStore.ts` and in the saved
zip) and `referenceAssetIds` (the card's mood board).

**Layers** have seven kinds: `image` (a photo or generated picture plus its mask), `text` (cut-out lettering, or
writing and drawing), `shape` (paper shapes), `tape`, `glue` (brush strokes), `glitter` and `craft`. Every layer has a transform, an elevation, a seed and `look` overrides.

**Looks** are resolved in `app/src/model/look.ts`: style defaults, then the style's per-kind defaults, then the layer's
own overrides (`cut`, `paper`, `glue`). The properties panel writes overrides and can reset them to the style
(`app/src/ui/panels/LookSections.tsx`, `layerOps.ts`).

**Styles** (`app/src/model/styles.ts`): Cut & Glue (the default, and the fallback for an unknown id:
`DEFAULT_STYLE_ID` in `model/styleIds.ts`, with each style's maker skill in `STYLE_SKILL`), 2.5D Paper Diorama,
Cut-out Cartoon, Kindergarten Art Time, Punk Zine Collage, Vintage Scrapbook, Victorian Scraps, Burnt & Rustic,
Painted Paper Cut-outs, Silhouette Papercut and Painted Tissue Collage. A style sets
the default look, the lettering, the card and a whole render environment (lights, room, mood, camera; see
`STYLE_SCENES` in `app/src/model/sceneData.ts` and the style captures in `app/src/model/captureStyles.ts`). The style
can be switched at any time through `app/src/project/styleSwitch.ts`: one undo step; layer overrides are kept;
lettering that still uses the old style's font and palette follows (`project/styleFollow.ts`, keeping each line's
width); the render environment follows section by section, so a section the user picked or edited by hand is kept
(`restyleScene` in `app/src/model/scene.ts`).

### Undo

All edits go through `updateProject(recipe, {label, coalesce, noHistory})` in `app/src/state/store.ts` (immer; the
document is immutable). `past` and `future` hold whole project snapshots (immer shares unchanged parts) with a label,
at most 150 steps (`MAX_HISTORY`). Edits with the same `coalesce` key within 1.2 s merge into one step (slider drags,
moves); `endCoalesce()` on pointer-up makes two quick drags two steps. `noHistory` edits (the rest of a LightPad
gesture, for example) change the card without a step. Feature modules add helpers that call the store; they do not
add actions to `store.ts`. Undo history in saved files and the autosave is in [section 8](08-files-and-crashes.md#8-project-files-history-and-compatibility).

### Layer groups

The design is `docs/LAYER_GROUPS.md` (its "Amendments after review" win over the text below them). A group is an
organising folder, not paper: a name, an eye and a lock. It never changes how a piece is built, cut, printed, shaded,
glued or stacked; the only thing it can change in a picture is visibility. The first release is one level deep (one
constant, `MAX_GROUP_DEPTH` in `model/groups.ts`; the model, the heal and the fuzz tests handle any depth).

- **Storage is a sidecar.** `Project.layers` stays the one flat bottom-to-top list of pieces. The optional
  `Project.groups` holds `{ v, list: [{ id, name, visible, locked }], parent: { childId: groupId } }`; it is absent
  when there are no groups, so a card without groups packs byte for byte as before. Group ids are `g_1`, `g_2`, ... from
  a counter (`newGroupId`, minted outside the recipe, never a random draw, so `?ids=fixed` runs do not shift).
- **Invariant.** The deep members of every group occupy one interval of `layers`. `healGroups` (`model/groupsHeal.ts`)
  restores it, moving as little as it can; it runs after every `updateProject` and in `setProject` (so an autosave
  recovery is healed too) and on every file load (`normalizeGroups` in `project/zip.ts`, one warning, never throws).
- **Selection stays a list of piece ids.** A group is picked when all its pieces are picked (`selectionUnits`,
  `unitFor`, `deepMembers`). Eye and lock on a group are the group's own flags and are inherited (`groupIndex`
  gives `visible(layer)` and `locked(layer)`); the pieces keep their own flags, and ungroup bakes the group's state
  into them. The engine has four reads of this (setProject, renderInput, hitTest, whenIdle); no other module reads
  `layer.visible` or `layer.locked` for a decision (the scan test of GRP-10 is G3's).
- **Operations** are pure mutators in `model/groupsOps.ts` and the store-facing functions in `state/groupOps.ts`
  (group, ungroup, move in and out, restack, rename, hide, lock, delete, duplicate, copy, paste, flip). Each rehearses
  its mutator on the committed project, then makes exactly one `updateProject` call (one undo step with a plain
  label); a refusal or a no-op makes none and sets the status line. `state/groupTurn.ts` turns a picked group by 15
  degrees (the same baked rotate as a multi-selection).
- **Open or closed** is a view setting in `state/groupUi.ts` (`localStorage` key `lp-closed:<project.id>`): never in
  the file, never an undo step, never "unsaved changes"; ids of groups that are gone are pruned.
- **The Layers list** (`ui/panels/LayersPanel.tsx`, `GroupRow.tsx`, `treeCells.tsx`) is a flat-DOM `role="tree"` of
  treeitem rows, built from `visibleRows` (`state/groupUi.ts`); the pure parts are `treeKeys.ts` (keys),
  `dropPlan.ts` (drag and drop, which rehearses the model's own move so the list never promises a refused move) and
  `treeWords.ts` (every row string). The Properties group card is `GroupCard.tsx`; the canvas menu and the keys
  (`ContextMenu.tsx`, `shortcuts.ts`) call the same `state/groupOps.ts`.
- **Simple and All.** Every group control declares its level through `ui/panels/groupLevels.ts` (the table of section
  10 of the design); the first release's controls are all `basic`.
- **Tests.** vitest for the model (a fuzz of 3000 runs of 40 steps), the operations, the words, the keys and the
  drop plan; `app/tests/ui/groups.mjs` (headless Edge on the dev server: group and ungroup by list, button, menu and
  keys, caret and reload, drag and drop, a keyboard-only run, hide and lock cascade, delete, duplicate, paste, file
  round trip with an old flat file and damaged groups blocks, crash restore, hit boxes and text sizes in six looks at
  1440x900 and 1024x700, reduced motion, the flat-card gate, Simple and All; `--shots <dir>` also writes the
  six-look screenshots).
- **On the canvas:** groups are picked, moved, turned, scaled and flipped as one (`ui/viewport/**`,
  `ui/panels/groupBox.ts`). A flip or turn clicked before a new cut has landed waits for it, and doing it twice gives
  back the old places (`state/groupOps.ts`, `state/groupTurn.ts`; `app/tests/ui/groupsCanvas.mjs`, and the unit tests
  in `state/__tests__`).

### Pages (a card that opens)

- **What.** Four pages on one folded sheet. `project.layers`, `groups`, `peels` and the face of `background` are
  always the OPEN page; the others wait in `project.opening.parked` (`model/pages.ts`, pure; design
  `docs/OPEN_CARD.md`). `ui/pages/`: the page strip, turning, sending pieces to a page, "Save every page"
  (`savePages.ts`) and the fold drawn on the open spread (`foldLine.ts`).
- **Keep.** Everything that edits or renders works on the open page without knowing about pages. An undo step holds all
  pages. A style change reaches parked pages too. Anything that must see the whole card uses `allLayers`.
- **Guard.** `model/__tests__/pages.test.ts`, `app/tests/ui/export-pages.mjs`.

### Writing and drawing

- **What.** A `text` layer with `written` is ink, not cut pieces. Its letters come from the hand alphabet
  (`fonts/handwriting/`); `written.strokes` holds a free drawing (`build/drawing.ts`: the stored form). The media
  (felt-tip, crayon, pencil, poster paint) are in `build/marks/`; the work runs in `build/inkWorker.ts` with the same
  function on the main thread as a fallback (`build/inkClient.ts`, `inkRun.ts`).
- **Keep.** A stroke is rendered once and kept, so a new stroke costs one stroke (`build/drawn.ts`). Ink goes with the
  piece it was drawn on. Seeded: a card redraws the same.
- **Guard.** `build/__tests__/drawing.test.ts`, `inkMix.test.ts`, `build/marks/__tests__/hand.test.ts`,
  `fonts/handwriting/__tests__/write.test.ts`.

### A drawing into paper

- **What.** A photo or scan of a drawing becomes ordinary `polygon` shape layers on the person's own card (`app/src/drawing/`,
  window `ui/dialogs/DrawingDialog.tsx`; File menu, right-click menu, the note on an empty card). Coloured areas are
  pieces, lines are strips, a black or pencil outline stays a strip on top of the colour inside it. An outline that is
  not coloured in is a filled shape, or (choice "Only the lines") its strips. The pieces arrive as one group, "Drawing".
  With fewer colours, a small piece never takes the paper of what it lies on.
- **How.** In a worker (`drawing.worker.ts`, cancel = terminate), pure: `sheet.ts` finds the sheet and flattens a
  crooked shot; `ink.ts` divides out uneven light, removes ruled lines and sorts pixels by pen; `vectorize.ts` makes
  outlines; `toPieces.ts` makes the layers. No AI, no network, and the photo is not stored in the card.
- **Skill.** Cut and glue come from the card like any piece; landing error is `place.piece` (halved, capped).
- **Refusals.** A nearly empty page and a picture that is mostly not bare paper get a plain message.
- **Guard.** `drawing/__tests__/vectorize.test.ts` (pictures made by the program; no real drawing has been read yet).

### Craft box

- **What.** Things glued on that are not paper: cotton wool, buttons, googly eyes, yarn (`craftbox/model.ts`,
  `place.ts`, `ui.tsx`). Each is a relief sprite (colour, normals, top and underside height) built on the CPU
  (`sprites.ts`, `build.ts`); `craftPass.ts` draws its shadow through the relief, the thing under the card's rig and its
  height.
- **Keep.** A sprite is keyed by what the thing is (`craftSpec`), never by where it lies, so a move builds nothing.
- **Guard.** `craftbox/__tests__/craftbox.test.ts`.

### Needle and thread

- **What.** Sewn lines and words are craft box things (`craft: 'thread'`); a sewn piece is held by `glue.type: 'stitched'`; a
  button may be sewn on (`sewn`: the thread colour). `craftbox/stitches.ts` plans holes and thread (pure), `thread.ts`
  paints them, `holes.ts` paints any pierced hole, `sewn.ts` makes a piece's seam and the marks, `seamLayer.ts` lays the
  seam as its own sprite after the piece (so all three renderers draw it), `backSide.ts` shows the reverse on the inside
  page of a card that opens. `fx/overlay/needle.ts` is the needle, on screen and in films.
- **Keep.** A card without thread takes none of these paths. A cut thread leaves holes: a peel mark (`holes`) on the card and
  `pricked` on the piece.
- **Guard.** `craftbox/__tests__/stitches.test.ts`.

### Pin holes

- **What.** `craft: 'pins'` layers keep their holes (x, y, radius), made once by `craftbox/pins.ts` as the hand's skill had it.
  A pierced piece keeps its share in `punctures`, by the pins layer that made them; `punctureLayers` turns that into layers
  that exist only for drawing. `pinSprite.ts` stamps the holes, `ui/viewport/pinTool.ts` is the needle on the card,
  `candle/flat.ts` `paintShine` lights them (and those of sewn things).
- **Keep.** Holes in the card are drawn under every piece; a card without pins takes none of these paths. Shine is the
  lighter of two, never their sum, so that close holes do not read as an open window.
- **With the rest of the card.** A spot under a pin picture is the card's: the holes take no part in the fire's grid (so
  no spill lies "on" them), burn where the card burns, and are drawn left for right on the back of the leaf of a card that
  opens. The layers made for pierced pieces carry the piece's burn and stain. Pins cannot be part of a mechanism; a part
  that moves takes the holes it was pricked with.
- **The flame** (`candle/flame.ts`) is a place as well as a brightness. The light pass moves its source with it; where a
  hole is (noted in the alpha of the light filter) each one also changes by itself. A still screen and every still
  picture use `STEADY`, the middle.
- **Guard.** `craftbox/__tests__/pins.test.ts`.

### Poked holes

The Holes tool (under Cut; `ui/viewport/holeTool.ts`, `ui/panels/HoleFlyout.tsx`) opens the paper; the pin holes above only let light through.
All of it is in `docs/HOLES.md`. In short: `model/pokes.ts` is what is saved (`pokes` of the card, of a page and of a layer), `holes/make.ts`
says where a hand of some skill pokes and through what, `holes/shape.ts` makes the outline and `holes/stamp.ts` the picture of the rim.
`Engine.asDrawn` joins the holes of the card to its `burn` (`holes/drawn.ts`, never saved), so whatever looks through a burnt hole looks
through these. Code that means fire itself (char, thin rims, curl) must ask `fireOf(burn)`, not `burn`.

### Glitter and stickers

- **Glitter.** A `glitter` layer is a deposit poured on glue and blown (`glitter/model.ts`, `actions.ts`; the
  simulation in `glitter/sim/`, its result a binary asset in `glitter/deposit/`, drawn by `glitter/render/`; design
  `docs/GLITTER.md`). **Keep:** each action is one undo step; the glitter follows the glue it was poured on
  (`follow.ts`); `Engine.whenIdle` waits for deposits to decode, so an export never meets a missing one. **Guard:**
  `glitter/__tests__/`, `engine/__tests__/whenIdleGlitter.test.ts`, `app/tests/glitter/`.
- **Stickers.** `layer.sticker` on a picture, shape or lettering layer: a die-cut outline, machine-clean at every
  skill (`model/sticker.ts`, `stickerContour.ts`, `build/stickerSource.ts`; `ui/panels/StickerSection.tsx`; design
  `docs/STICKERS_DESIGN.md`). **Guard:** `model/__tests__/sticker.test.ts`, `stickerContour.test.ts`,
  `build/__tests__/stickerSource.test.ts`. The laying slip is not switched on (section 13).

### The paper cat

- **What.** A cut-paper cat that visits the desk (`app/src/cat/`). Only the door loads with the app (`choice.ts`, `door.ts`, `install.ts`: one sleeping timeout and passive listeners). `visit.ts` is imported 90 s before a visit is due; the pieces are then cut one at a time in idle moments by an offscreen engine (`sprites.ts`), once per skill level.
- **Keep.** The cat is a canvas of its own over the desk view, never part of the card or an export. It sits only on bare desk (`seat.ts`) and walks under the card and the controls. Its canvas takes no pointer input: only a click squarely on the cat, with Select or Pan, is its own. Its two choices live on the computer (`localStorage`), not in the card. Paw prints (off by default) become one undoable layer (`prints.ts`).
- **Walk.** `gait.ts`: four beats (left hind, left front, right hind, right front), driven by distance walked, never by the clock, so a planted paw cannot slide (`gait.test.ts`). `rig.ts` bends two- and three-part legs to reach the paws; sitting down, getting up and turning round are fixed frames (`visit.ts`).
- **Guard.** `cat/__tests__/`, `app/tests/ui/cat.mjs` (needs the dev server).

### The card's shape and pieces over its edge

`background.shape` (`model/cardShapes.ts`, with a version `v`) is the drawn line; missing = rectangle. `cut/cardOutline.ts` cuts
along it with the card's edge tool and the maker's skill and is **the one outline of the card**: whoever needs to know where the
card ends asks `cardOutline(p)`, as rings, or as the distance picture of `build/cardEdgeField.ts`. It returns null for a plain
rectangle that is not torn, and then nothing here runs.

`background.overEdge` and `layer.overEdge` (`'cut'` | `'out'`) say what happens to pieces beyond it; ask `sticksOut(p, layer)`.
`beyondCard(p)` says how much room the picture needs around the card: an exported picture can then be larger than the card, so code
that lays a picture over the card uses `engine.exportCard`, `asCut` or `asRectangle`. A view that cannot draw shapes gets
`asRectangle(p)`, and `ui/cardShape/words.ts` says so to the person.

3D paper, Ray traced and the photo have one scene (`three/scene3d/build.ts`). `three/scene3d/rim.ts` turns the outline into its
millimetres: the card's sheet starts from `rim.rings`, windows are cut out of that, pieces, films and glue end at it, and "on the card"
is `rim.inside(x, y) > 0`. Cutting one outline by another is `geometry/cutAway.ts`, for the edge and for windows. A piece that may stick
out is not cut; beyond the edge it lies on the card's height as if the card went on, less its sag. `Scene3D.roomMm` tells cameras and
shadow maps how much further to look; a photo takes the exact box, `reachOf(p)`. `rimOf(p)` is null for a plain rectangle, which goes
the way it always went: `tests/shapes/meshes.mjs` compares all its meshes and keys.

A card that opens has one outline for its four pages. `pageProject` tells the shape which page it is on (`CardShape.leaf`, never saved;
ask `leafOf(p)`), and `cardOutline` mirrors it for the pages seen from the other side. `cut/hinge.ts` moves the drawn shape over the fold
until it has a straight stretch there; the cut runs on past the fold and is clipped at it, so the hand's wander never shows on the fold.
`unfolded(rings, fold)` is the open sheet, for print. In 3D and in the photo `Book.rims` holds the outlines and
`ui/pages/card3d/leafMesh.ts` the panels; without a shape there is none of that. `tests/shapes/opens.mjs` compares rectangular cards that open.

Beside a card with nothing around it the picture is see-through (`render/cutSheet.ts`). Every renderer therefore has to leave in the alpha
of the scene how much paper there is: 3D paper does it in its resolve step, Ray traced keeps what the standard scene below it says.

### Crumpling the card

Edit menu (and right-click on the card): *Crumple the card…*, *Smooth it more*, *Put the loose pieces back*. All of it is in
`app/src/crumple/` and is loaded when it is used.

- **Calculation** (`sim.ts`, `story.ts`, in `worker.ts`): a thin sheet of about 3 mm triangles with hinges that stay bent. One sheet
  from the first grip to the last frame, in mm and seconds with the desk at z = 0: four presses between two hands with a turn and a
  small spring back between, the throw, a slow relax where it lies, a hand that fetches it, three pulls at the corners, two strokes
  of the palm. The first press bulges the sheet like a dome. (It was a vault from top to bottom, and that laid bands of folds across the sheet, on a
  white A4 plain to see; counted over the smoothed sheet, folds now favour no direction: 0.03 to 0.04 of all their length, before 0.08.) It
  sends its frames while it works; those frames are the film. About 8 s of processor time for a 5 x 7 in card.
  `storyOf` is a generator, so the worker can listen in between: after *Skip* (`hurry`) and with reduced motion it sends no more
  frames, leaves the throw out and takes longer steps to the same kind of card. Fine folds cost time: 8 s for a 5 x 7 in card, up to 20 s
  for a large or thin sheet. The note then has a line that shows how far it is (`StoryNews.far`), and the rest of the app can be used in
  the meantime: menus, panels and scrolling. Any change to the card stops it, with a word about it. Esc stops it too, unless a menu, a
  window or a field is what it is for.
- **How it was handled** (`temper.ts`): the seed picks a kind (`SHARE`) and everything that goes with it: how soon the paper gives way, the size
  of its folds, where the sheet bulges, up to four long nearly straight folds (`sim.ts Fold`: the mesh is laid along them, so they are sharp
  all the way), how much of a crease stays, and broad waves of 34 to 74 mm. *Light*: few folds, 1.6 cm of bends on every cm2, waves of a few mm.
  *Usual*: 3.5 cm. *Crushed*: small facets all over, 6 to 7 cm; the hands leave its ball a little more room, or it ends smaller than the others. The waves come up over the last 0.75 s, when the hands let go.
- **A head start** (`show/run.ts getReady`): the calculation begins when the pointer or the focus is on the menu item, or when the
  question about loose pieces opens. It is dropped after 20 s, or as soon as the card is another one.
- **The throw** (`throw.ts`): the ball as a stiff lumpy body under real gravity; what touches the desk are its own points. It keeps
  0.52 of its speed (27 % of the height) in a bounce. Up to 260 launches are tried from the seed; the one that ends in view with most
  of the picture upwards (`survey.ts sight`: print, and pieces that will probably stay on) is taken. The eye of the film rises with the
  size of the card (`eyeOver`), as the throw does.
- **The film** (`show/`): `run.ts` plays the frames on their own clock, `stage.ts` draws them on a small WebGL canvas over the view, with
  the engine's picture of the card on the sheet and the hands as shadows only (pale and without an edge at a distance, clearly dark where palm and fingers close round the paper, gone past the wrist); the real card is
  lifted off the desk meanwhile (`engine.liftCard`). Over the last 1.5 s every point moves to where the card will be drawn (`edge.ts`) and
  the film's light gives way to a picture of the finished card, so the last frame is that card (`Finish`); the start does the same
  the other way round when the card was crumpled before. `bits.ts`: when a loose piece comes off (at the press that tore it, or a bounce) and how it flutters down to
  where `desk/record.ts` puts it. The view leans back for the throw (`ui.zoom`, `panX`, `panY`) and is put back in every case. The film's
  time (`clock.ts`) goes at most 0.05 s on per picture, so a page that stalls delays the film and never skips any of it. Whenever there is
  nothing more to play yet the hands go on kneading; at the end the palm strokes once more until the picture of the card is there. Work on the
  main thread is done in pieces between two pictures, the programs that draw creases are compiled before the film starts
  (`engine.creasesSoon`), and the lifted card is not drawn again behind it. *Skip* goes to the end as soon as the shortened calculation is done; *Stop* and Esc
  leave the card as it was.
- **Record** (`record.ts`): `project.crease` (version 1) names up to three sheets, stored as assets of kind `crease` (`format.ts`,
  about 75 KB each), how much relief is left (`relief`, never under 0.24), and where each piece lay at the time. A card that was never
  crumpled has no such key.
- **What comes loose** (`survey.ts`, `loosen.ts`): the real glue map of every piece (kind, amount, dried or not) against how
  sharply the sheet bent at that spot. A piece stays, hangs (turned about the glue that is left) or falls beside the card
  (`desk/record.ts`). Tape, glue smears, glitter and craft things stay on. Only the open page has pieces that can come loose.
- **Drawing** (`render/creaseDraw.ts`): `bake.ts` makes a slope and height map of the sheets; small programs of their own, compiled
  the first time a creased card is drawn, shade the finished card under the current light. The piece shader knows nothing of it. The
  creases are drawn once above everything that lay on the card then, and pieces added or moved later get none or keep their own.
- **Cracks in print** (`cracks.ts`, from the folds in `lines.ts`): `straightened` first lays every fold along a ruler (the mesh lets it wander up to
  0.75 mm), and relief and cracks both use that. Long folds that stayed sharp break most, as thin lines with gaps; an edge of a facet under some
  3 mm hardly breaks. Where folds meet the print flakes off: next to nothing at most such places, a ragged patch of a few mm along the sharpest fold at a few.
  Between them lies a web of very faint hairs, and specks: tiny and faint anywhere, a few larger ragged ones beside cracks only. All of it is kept as short strokes in mm (`CreaseMap.bits`), not as a picture:
  read from a picture of the map's size hairs came out in crumbs. Real blue print has 1.84 cm of plainly white line on every cm2. The more folds a sheet has
  the less each has to give (`LOAD`): without that, thin crushed paper had 3.3.
  **Cards from version 1.0.0 keep their look:** the file holds the sheet, not the drawing. A sheet made since then has a mark (`format.ts` `ruled`); one without it is
  drawn with the cracks of that time (`cracksV1.ts`, `raytrace/shape/onFoldsV1.ts`; `crumple/__tests__/v1.test.ts` holds it to numbers made with the old code).
  Change how sheets are drawn again and the mark needs a new value, and the drawing of today a copy. Version 1.0.0 opens new sheets too and draws them its own way.
- **3D paper and Ray traced**: the scene's ground gets the height of the sheet (`heights.ts`), so everything lies on the real creased
  sheet. The white cracks in the ink are not drawn there.
- **The outline** (`edge.ts`, one source for everybody): the sheet stores how far each point ended from its flat place; the paper near
  the edge (26 mm in) is drawn there, the middle stays dot for dot. Never outside the flat card. Standard paints the card flat as
  always and then moves the finished picture (`render/edgeWarp.ts`: in the scene when a table is around the card, when the picture is
  laid on the desk otherwise); the 3D modes move the points of their sheets (`three/scene3d/build.ts`). Straight by `straightEdge`:
  print, cut-out kit, the two inside pages in one picture, moving parts, the advent calendar. A file without a table: see-through beyond
  the edge if it was asked for with `cutOut` (PNG, envelope, thumbnails, films), else straight. `crease.edge` is never stored.
  The 3D card view (closed, open, standing) makes its own four faces: `ui/pages/card3d/book.ts crumpleOf` gives them the creases and
  the outline, running out to nothing at the fold. The outline drawn round a picked piece follows too (`viewport/geometry.ts followEdge`).
  Without creases nothing of this runs or is compiled.

### Glue, wet and dried

- **What.** White glue and glitter glue can be left "Still wet": `wet: true` on a piece's glue look or on a glue brush
  layer. Absent means dried, the default at every skill level. Wet is opaque, glossy and raised; dried school glue is
  clear (`glue/shaders.ts`, `u_wet`; the control is in `ui/panels/LookSections.tsx` and `KindProps.tsx`).
- **Apart from that**, `model/glueCure.ts` sets how long a glue takes to set, which decides how much a lifted piece
  tears (peel marks).
- **Guard.** `glue/__tests__/stillWet.test.ts` (look and file); `model/__tests__/glueCure.test.ts` guards the curing.

---
