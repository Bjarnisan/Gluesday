# Gluesday: where things are

A local web app that makes greeting cards that look like real, hand-cut, glued paper. TypeScript, React, zustand, raw WebGL2,
three.js, a WebGPU ray tracer, and a small Python helper (`backend`).

**The code comes before this file.** Where the two differ, the code is right: follow it, and mend the line here.
Paths are from the root of the repository; in the lists of folders and tests they are from `app/src`.

## Finding things
- Nearly every file begins with a comment that says what it does and why. Search those first; open whole files last.
- The wishes behind the code have numbers (`NFR-191`, `GLU-128`). They stand in comments, and as rows in the requirements in `docs`.
  Search for the number; never read that document whole.
- `docs/ARCHITECTURE.md` is long: read its list of headings, then one section.
- Very large files, read in parts: `app/src/render/Renderer.ts`, `app/src/three/scene3d/build.ts`, `app/src/engine/Engine.ts`,
  `app/src/glue/gluePass.ts`, `app/src/ui/viewport/Viewport.tsx`, `app/src/cut/snips.ts`, `app/src/cut/plan.ts`.

## How a card gets on the screen
`state/store.ts` (the card, undo) > `engine/Engine.ts` (watches it, asks for builds, draws frames) > `build/builder.ts` (a piece worked
out in a worker: cut, print, relief) > one of three views, `engine/renderModes.ts`: `render/Renderer.ts` (Standard),
`three/mode.ts` (3D paper), `raytrace/RayRenderer.ts` (photos). 3D paper and photos share one scene: `three/scene3d/build.ts`,
`raytrace/fromScene3d.ts`. What a card is made of: `model/types.ts`. Saving and opening: `project/zip.ts`.

The setup program and releases: `scripts/installer` (its README; the check for updates is `backend/updates.py`, `app/src/ui/update`).

## Folders of `app/src`
Card and program
- `model` what a card is: types, papers, glues, skill, defaults; pure, no screen. `state` the store and the actions on it.
- `project` files, autosave, start, last card, history. `export` files for print and picture. `quick` the quick card.
- `engine` between store and views; when to draw. `util` randomness, work in steps. `geometry` polygons, distance fields.
- `diag` log, crash notes. `gpu` a lost graphics card, or none at all. `assets` pictures in a card. `color` photo colours.
- `parts` a card made from a photo. `ai` talks to `backend`. `sound` every sound. `harness` test scenes for the browser.
Paper and what lies on it
- `build` pieces: print, watercolour, folds, workers. `cut` how a hand cuts and tears. `fonts` paper letters. `sheet` how paper lies.
- `glue` glue, tape, hot glue. `glitter` glitter (`glitter/spots`: found bright spots). `sticker` clear film on paper.
- `marks` what hands leave on a card: glue that shows, colour that rubs off, fingerprints, worn corners of the card (`RenderInput.hands`, not among the layers).
- `craftbox` pins, thread, wool, gold, pipe cleaners (also as a handle), pom-poms. `holes` poked and punched. `burn` burnt. `crumple` crumpled and flattened.
- `spill` cocoa and paint. `post` traces of the mail. `papermill` handmade paper. `drawing` a child's drawing cut out.
- `mech` moving parts. `popup` pop-up cards. `snowflake`, `candle`, `envelope`, `advent`.
Views
- `render` Standard view and its shaders (`render/shaders`), camera looks (`render/capture`). `three` 3D paper. `raytrace` photos.
- `desk` the scraps on the table round the card. `raytest` speed test for photos.
Screen
- `ui/viewport` pan, zoom, drag, marks, right-click menu. `ui/panels` the panel on the right. `ui/menus` menus and status bar.
- `ui/ai` cutting mat. `ui/dialogs`, `ui/project` windows. `ui/kit` buttons and sliders. `ui/level` Simple, More, Everything.
- `ui/pages` folded card and its pages. `ui/version` version line, updating a card. `ui/theme`, `ui/craft`, `ui/references`.
Small shows
- `fx` pieces that leave and arrive. `hands`, `motion` the paper hands. `film` the making-of film. `alive`, `cat`, `sibling`,
  `theatre`, `puppet`, `musicbox`, `timemachine`.

## Adding something: what to touch
The type check names every table that lacks a row. These are the places it does not name.
- **A saved field:** `model/types.ts`, and its reader in `project/zip.ts` (a field without a reader is lost on opening). On a page of a
  folded card also `model/pages.ts` and `ui/pages/pageOps.ts`.
- **A change to how saved things look:** only for new things. A mark in `model/newMarks.ts` or `model/factory.ts`, its reader in
  `project/zip.ts`, a row in `project/newestLook.ts`. Old cards keep their look.
- **A paper:** `model/papers.ts` first, then the tables the type check names, `three/material/paperTiles.ts`, `ui/panels/swatches.ts`.
- **A menu entry:** `ui/menus/MenuBar.tsx`, what it does in `ui/menus/actions.ts`; on a right click `ui/viewport/ContextMenu.tsx`. The
  exact list is in `ui/menus/__tests__/menuBarItems.test.tsx`.
- **A way to make a text** (cut out, written, big letters): `TEXT_WAYS` and `setWay` in `ui/panels/WrittenProps.tsx`; what the hand does in `fonts/handwriting`
  (`flow.ts` writing, `blocks.ts` letters drawn round and coloured in), a mark in `written`.
- **A setting of a piece:** `ui/panels/KindProps.tsx` or `ui/panels/LookSections.tsx`, with a level (`ui/level/Setting.tsx`).
- **A control in the properties of a piece:** the panel stays when another piece is picked. What it edits is asked when it is used
  (`ui/panels/who.ts`); what it SHOWS may be a picture old while a hand is at work in the panel (`ui/panels/panelPick.ts`), so read the
  store where a value of before counts; a control with a state of its own begins anew by `ui/kit/anew.ts`. `ui/panels/__tests__/panelStays.test.tsx` asks.
- **Something a row of the Layers list shows:** `ui/panels/listView.ts` (the rows ask the store nothing themselves; what it leaves out of
  `sameForRow` and the facts is not drawn when it changes). `ui/panels/__tests__/pageWork.test.tsx` holds how much is drawn. Rows far
  from sight are only their names and small pictures (`ui/panels/listWindow.ts`, `farThumbs.ts`, which counts on 53 px a row), and many new pieces come into the list one picture later than on the card
  (`ui/panels/listLater.ts`, by `util/oneLater.ts`, as the desk does); `app/tests/ui/longlist.mjs` asks.
- **Something that moves with the hand over the card:** through `ui/viewport/Spot.tsx`. A `transform`, a `left` or bounds that change have the browser put the
  whole page together anew for each picture (NFR-209). What waits for a quiet moment looks by a timer, never by asking for frames (`desk/ui/lookLater.ts`).
- **The focus given to something in the properties:** `allInSight()` first (`ui/panels/outOfSight.ts`): far from sight they are left out while a hand works.
- **Something that shows on the card:** all three views, or say which are left out. `three/scene3d/__tests__/everyKind.test.ts` and
  `raytrace/__tests__/everyKind.test.ts` ask.

## Rules that tests hold
- What the start need not read comes `later` (`util/later.tsx`), not by React's `lazy` where it is the first thing to show: `util/__tests__/later.test.tsx`.
- Skill has two scales: the ladder (what is stored and shown) and `Research` (what the cutting tables take, a type of its own); turn it with
  the functions of `model/skill.ts`, never read `cut.skill` raw: `model/__tests__/cutSkillReads.test.ts`.
- A new field of a card: say in `WHOSE` (`model/pages.ts`) whether each page has its own; turning, saving and clearing go by that list.
- Hidden and locked go through the group: `model/__tests__/groupReads.test.ts`. On other things write `// own flag`.
- Colours of files: `model/__tests__/fileColours.test.ts`. Camera look: `__tests__/legacyFinishReads.test.ts`.
- What the Simple level may show: `ui/panels/__tests__/simpleSweep.test.tsx`, `ui/level/__tests__/levelCoverage.test.tsx`.
- Randomness only from `util/random.ts`. No network but the helper. No brand names in texts.
- Limits and kept pictures in tests are the owner's: never loosen one or make one anew to get green.

## Commands, in `app`
- Every use of a thing, exactly: `node scripts/where.mjs <name>[@part/of/its/path] [more names] --uses [--no-tests]`. Many names here are
  made in several files; `@` picks the one. Ask for all names in one call (2 s for one or for ten).
- `npx tsc --noEmit -p tsconfig.json`. The tests a change needs: `node scripts/near.mjs`
  (`--since main`, or file names; prints only what failed). All: `npx vitest run` (12 to 40 minutes).
- `npm run dev`, then in the browser, all taking `--base <address>`: zoom and pan `app/tests/zoom` (see its README), speed `app/tests/perf`
  (`zoomdraws.mjs` drawings in a zoom, `behind.mjs` lag behind the pointer, `zoomstops.mjs` what stops the page in a zoom or a drag, `frames.mjs` a drag, `firstmoves.mjs` after loading,
  `firstparts.mjs` what a first start is made of, `start.mjs` start-up, `tocard.mjs` a second start, several builds by turns (also without a graphics card: `--as-card`), `firstshape.mjs` the first shape some seconds after it, `droppedfile.mjs` a file opened in the first seconds of a new browser (two builds by turns), `close.mjs` closing soon after it, `changes3d.mjs` large changes in 3D paper (`--what piece`: one piece; `--when yes`: what the time until it is seen is made of; `--memory yes`, `--heap <change>`: what the page holds after each, and who), `wholeskill.mjs` a slider that cuts every piece anew and what its stops are made of, `programs.mjs` shaders, `stops.mjs` how long saving, opening and undo hold the page up, `pagepicture.mjs` what one picture of the page is made of, `onepiece.mjs` typing, sliders and handles on one piece: stops and the time to the first picture, `firstletter.mjs` the first letters after the start, each by itself, `gluestops.mjs` hot glue on cards that stand and in photos, `pagework.mjs` what React and the store do, `listroll.mjs` a list that is rolled: smoothness, empty rows, gaps; these two and `stops.mjs` need no graphics card), stops of the page while something burns `app/tests/burn/stops.mjs`, where burnt tape ends in Standard `app/tests/burn/tapeEnds.mjs`, the light and dark of a pen's dent `app/tests/ink/penDent.mjs`, windows and tools `app/tests/ui` (`samepicture.mjs` is the interface the same px by px as with another version), how light white fur is in a photo and what makes it grey `app/tests/photo/whitefur.mjs`, rubbed-off colour close up as a photo lays it `app/tests/photo/rubgrain.mjs`, memory and size `app/tests/budget` (`heap.mjs` who holds the page's memory).
- Helper: `backend/dev.ps1`; its tests are plain scripts in `backend/tests`.

## Before you say it is done
Type check, the tests `near.mjs` picks, and look at the picture itself at normal size and close up. Update the row in the
requirements. Cards saved by earlier versions must open and look as they did: `project/__tests__/samples.test.ts`.
