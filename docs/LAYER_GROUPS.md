# Layer groups (U056 "I also want to be able to group layers"): the one design

## Amendments after review (18 Dec 2026): these win over the text below

An independent review checked the design against the real code, including the edge-handle work that landed meanwhile (`Transform.aspect`, the `stretch` gesture). These amendments are decisions; where they disagree with the text further down, they win.

**G1. Smallest useful slice first.** The first release is: groups one level deep (a group holds pieces, not other groups; `MAX_GROUP_DEPTH = 1`, one constant; the model, the heal and the fuzz tests still handle any depth so the second step raises it to 3), Group and Ungroup (Ctrl+G, Ctrl+Shift+G, Edit menu, both right-click menus, "Group them" and "Ungroup" on the Properties card), the Layers tree with caret, eye, lock and rename, click picks the group, move, turn, scale, flip and nudge, delete, duplicate, copy and paste of a group, hide and lock on a group, put in and take out by dragging in the list, undo labels, save and reopen. Deferred to a second step, after the owner has tried the first: nesting up to 3 levels, the list right-click menu, pile thumbnails, App-look tilts on group rows, Open all and Close all, Show every piece and Unlock every piece, the numeric group Position fields (Width, Height, X, Y, Turn by) and relative Height, the level pick while dragging, spring-open and auto-scroll, isolation mode (G4). The cut order in section 15 applies to the second step. Questions Q6 and Q7 are answered this way.

**G2. One-piece groups.** A group left with one piece (after a delete) stays; "Group" with only one piece picked is refused with "Pick two or more pieces to group them". Wrapper groups (a group whose only child is a group) cannot exist at depth 1; when nesting arrives the heal collapses them (the inner group is hoisted and takes the outer name and flags). This removes the case where a click narrows nothing.

**G3. Locked pieces inside a group.** Move, nudge, turn, scale and flip of a picked group move the unlocked pieces and leave the locked ones where they are, with the status line "2 locked pieces stayed" (as a plain multi-pick does today). A group that is itself locked is not moved: "“Snowman” is locked — unlock it to move it". Delete of a picked group removes its unlocked pieces and leaves the locked ones (they stay in the group): "Deleted 3 pieces; 1 locked piece stayed". This replaces the refusals in sections 4, 5 and GRP-16 and GRP-31, and question Q5's default. A pick of a group plus loose pieces follows the same rule. Every group delete reports N pieces to the desk when the desk exists (one scrap per piece, none for the group).

**G4. Hidden pieces ride along.** A group transform acts on every effectively unlocked member, hidden or not; only the pivot and the box come from members that have geometry (built, visible ones). If no member has geometry, the group's Position fields and gestures are unavailable with the line "Show the group to move it". Flip mirrors about that box centre. Test: a group with one hidden member keeps its arrangement after a scale and a flip.

**G5. Plain Flip, Straighten, Lock, Hide on a picked group.** The context menu and Properties route through group-aware operations when a group is picked: Flip is the group flip, Straighten is not offered, Lock and Hide set the group's own flag, "Show hidden pieces" also lists the groups that hide pieces. One test per item on a picked group.

**G6. Picking one piece inside a group.** Alt+click (Option on a Mac) picks just the piece; Ctrl keeps its two meanings (free move while dragging, remove when selecting). Alt-drag still copies; Alt+click without a drag is the pick. The "Ctrl/Cmd+click picks the piece" lines in sections 5 and 8 and Q2 read Alt. Clicking empty card inside a group's box deselects or starts a marquee: pieces are grabbed only on a member's frame or a hit on the piece, and the union box is used for the handles only. Test: a click on empty card inside the union box deselects.

**G7. Ungroup with only a piece picked** ungroups that piece's group and keeps the freed pieces picked. F2 and Properties act on the group the person clicked in the list; on the canvas, on the outermost picked group.

**G8. Group ids** come from a deterministic counter ("g_1", "g_2", ... the smallest unused one that is not a layer id), minted by the action outside the recipe, so the seeded layer ids and seeds never shift and a `?ids=fixed` run is identical with or without a group elsewhere. Section 2.1's `newId('g_')` is replaced. The mutators stay pure and replay-safe.

**G9. The heal moves nothing it does not have to.** It never reorders `layers` by gathering at the topmost member. For each group it chooses the window of consecutive members that minimises (members left out + other pieces inside the window); members outside the window leave the group and stay where they are; other pieces found inside the window move to just above it. Ties keep more members. The deliberate "gather" is only the Group operation (section 4). Idempotent and identity on valid input, fuzz-tested (GRP-06, GRP-07). The store's writers that touch `layers` directly (`moveLayer`, `removeLayers`, `addLayer({index})`, the AI placement and asset removal) get a test each.

**G10. Where the heal runs.** There is no commit-hook seam in `store.ts` yet (it arrives with the history job). The first release adds one small hunk to `updateProject` (at most 6 lines) that calls `healAfterProduce(prev, next)`, and `setProject` runs `normalizeGroups` (so an autosave recovery is healed too). The history job's brief gets a named request to turn the hunk into the order-5 commit hook. GRP-23's "store.ts zero lines" reads "at most 6 lines, until the hook seam exists".

**G11. Glued pieces move as one.** The mark recorder (M2) classifies each layer's change alone, so a group move would look like members sliding off each other. Named request in M2's brief: pieces changed by one group operation in one commit are a rigid cluster and are not peeled from each other (the group operation passes the hint; group flip counts as a flip of the cluster, not as replace). Gate: group a glued pair, drag it, no peel event between them.

**G12. Edge handles and `aspect`.** The side handles work on a picked group only when every member is turned by a multiple of 90 degrees (their stretch is exact there); otherwise only the corner handles show. Group flip, ungroup and Position tests include pieces with an `aspect`; a mirror keeps `aspect`. A group scale clamps the factor once against the most restrictive member so the shape holds; a 20-member group drag re-cuts nothing until pointer-up and only the members beyond the band.

**G13. The Layers list.** The list is a `tree` from the start (the role never flips), so `controlsA11y.test.tsx` (listbox and option rows) is rewritten for the tree in the same change, and the audit scripts that select `.lp-list[role=listbox]` and `.lp-row[tabindex=0]` are updated by the lead. A card without groups renders the same rows and glyphs apart from role names, hit boxes and the 13 px height value (GRP-02). Per-row buttons sit in a `role="group"` or are reached by the roving key handler; they are not nested tab stops. Rows have fixed column widths so hiding a button never moves the name; at depth 1 the name column is 157 px (Simple) or 105 px (All) with 26 px buttons.

**G14. Undo labels.** The Edit menu stops lowercasing the label ("Undo Group 2 pieces", "Undo Hide group “Sleigh”"); a MenuBar test covers a label with a quoted group name.

**G15. Words.** The interface says only "group", "piece" and "pieces inside". "Partly locked" reads "some pieces are locked"; a mixed pick draws one box and no tag. Internal words (unit, level, wrapper, pile, heal) stay in code comments.

**G16. Build slot.** Groups are a UI job that runs before Wave 1 of the build plan and after the edge-handle job has committed (it owns `Transform`, `Engine.ts` scale and hit-test code, `Viewport.tsx`, `Overlay.tsx`). G1 core: new model files plus the hunks (`types.ts` 2 lines, `zip.ts` 3 lines, `Engine.ts` the four reads, `store.ts` the heal hunk). G2 operations and the Layers panel: `state/groupOps.ts`, `state/groupUi.ts`, `layerOps`, `LayersPanel`, the Properties group card, `ContextMenu`; `shortcuts.ts` only after the Simple interface's key-M change has landed. G3 canvas and menus: `Viewport`, `Overlay`, `geometry`, the Edit menu, `StatusBar`. The Simple interface's sweep of the surfaces waits for G2, so its lane for the piece panels declares levels on the group rows and the group card. Every group control declares its Simple level from its first commit (UI-92); the table of section 10 is wired through that mechanism, not a separate file.

**G17. Other rewriters.** Round-trip tests check that `styleFollow`, `moodboard`, `styleSwitch` and the demo keep `groups`; code that recreates layers with new ids loses membership, which is accepted.


**G2 status (18 Dec 2026, after the model, operations, Layers tree and Properties lanes and their headless check).** Shipped, first release, groups one level deep (`MAX_GROUP_DEPTH`):

- Model (G1 core): `model/groups.ts`, `groupsHeal.ts`, `groupsOps.ts`; `Project.groups` in `types.ts`, `zip.ts` (written only when it has groups, repaired on every load with one warning), the heal in `store.ts` `updateProject` and `setProject`, the four reads in `Engine.ts` (visibility, locks, hit test).
- Operations (lane S): `state/groupOps.ts` (every operation is one `updateProject` call and one undo step, with the section 4 labels, and a refusal or no-op makes no step), `state/groupUi.ts` (open or closed per card in `localStorage` `lp-closed:<id>`, never in the file, undo or `dirty`), group-aware `layerOps.ts` (duplicate, delete, restack, reorder, nudge).
- Layers tree (lane L): always-on `role="tree"`, flat treeitem rows, caret, eye, lock, rename (double-click, F2), click picks the group, drag in, out and onto the Card row with the drop line and chips, the keys of 6.7, 50 px rows, 44 x 48 hit boxes, 13 px text, sheet and rail, group icon; files `LayersPanel.tsx`, `GroupRow.tsx`, `treeCells.tsx`, `treeKeys.ts`, `dropPlan.ts`, `treeWords.ts`, `groupLevels.ts`, `layersTree.css`; icons `group`, `ungroup`, `caret`.
- Properties and menus (lane C): the group card (name, composition line, Ungroup), "Group them", the "In “G” — Pick the whole group" line, Turn left 15, Turn right 15 and Flip (mirror) buttons (`state/groupTurn.ts`), the group-aware canvas menu (Group, Ungroup, Take out of, Pick just this piece, Pick the whole group, Flip group, Lock, Hide, Show hidden pieces, Select all), the keys Ctrl+G, Ctrl+Shift+G, F2, Alt+Shift+Right and Left, group-aware copy, cut, paste, delete and Ctrl+A, `?groups=1` on the demo card.
- Simple and All: the six group controls and the tree declare `basic` through `groupLevels.ts` (they show at both levels); every control of the deferred second step is listed as `detail`.
- Checked: vitest (model, state, panels, viewport), `tests/ui/groups.mjs` (S1, S2, S3, S4, S7, S8, S9, S11, S12, the flat-card gate of GRP-02, the Simple and All gate and the six-look screenshots of S10; 320 checks, 322 with `--shots`), `tests/project/roundtrip.mjs`, `tests/diag/crash.mjs`, `tests/ui/level.mjs`.
- Found and fixed by the headless pass: Enter or Esc in the rename box left the focus on the page body (a keyboard user lost the row; now the row gets the focus back); the "N pieces selected" note (`.pp-multi`) had no ink colour and was pale on pale in Midnight (this also affected flat cards).

**G3 status (19 Dec 2026, canvas and menus lane).** Built, on top of the G2 status above:

- Canvas (`ui/viewport/groupCanvas.ts`, pure and tested; `Viewport.tsx`, `Overlay.tsx`, `geometry.ts`, `viewport.css`): a click picks the group, a second click without a drag, Alt+click or a double-click picks the piece, a marquee picks whole groups (Alt: pieces), a click on empty card inside a group's box deselects; the pick is ONE box over the unlocked members with the usual chips and pin, faint dashed member outlines and the paper tag; move, turn, scale and stretch write every unlocked member's own transform in one step (labels Move, Rotate, Scale, Stretch kept), locked pieces stay and the status line says how many, hidden pieces ride along; side handles only when every moved piece is turned a quarter; the scale factor is clamped once. Alt-drag copies from the first 3 px of drag (an Alt+click without a drag is a pick).
- Menus and words (`ui/menus/groupMenu.ts`, `MenuBar.tsx`, `ContextMenu.tsx`, `StatusBar.tsx`, `AboutDialog.tsx`, `shortcuts.ts`): Edit menu Group, Ungroup, Put in a group (a list of groups, nearest first), Take out of “G”, Select group members; the same items with icons in the right-click menu; undo and redo words are no longer lower-cased; the status bar counts units (`Snowman (group of 4) picked`); the select hint and the About keys speak of groups.
- Direct reads: `model/__tests__/groupReads.test.ts` scans every source file and passes with an EMPTY pending list (GRP-10); the canvas, hit test, select-all and overlay use `groupIndex`. Files that own the flags are listed there with a reason.
- Simple and All: five new ids in `groupLevels.ts` (`selectMembers`, `pickJust`, `pickWhole`, `lockedStay`, `sideHandles`, all basic).
- Layers tree: the drop chip stops left of the eye and lock (no longer covers them).
- Not done here: the re-cut on release (GRP-15, D5: the store has no commit hook yet), the headless canvas matrix and screenshots (`tests/ui/groups.mjs` is extended in the next lane; its 320 checks were not re-run in this lane), the mark recorder's peel gate (DOC-238), the `exportPng` comparison (GRP-09). The name column on a grouped card stays at 82 px (72 inside a group), the design's number; the flat-row signature checked by `groups.mjs` is why the kind icon and stepper stay at Simple.

**G3 headless pass (19 Dec 2026, lane H).** `app/tests/ui/groupsCanvas.mjs` (new, the canvas half of `groups.mjs`, same style, every scenario a fresh context, real mouse clicks, drags, marquees and keys): C1 and C1B the click matrix (group, narrow, third click, Alt+click, Shift add and remove at pointer-up, Shift+drag, Ctrl, Ctrl+Shift, empty card outside and inside a group's box, double-click), C2 marquee (part of a group, Alt, Shift, hidden and locked members), C3 real drags that move, turn (pin), scale (corner chip) and stretch (side chip) a group (one step each, plain labels, undo, redo), C4 keys (arrow nudge, Ctrl+G, Ctrl+Shift+G, Alt+Shift+Left and Right, F2, Delete), C5 a locked member stays behind, a locked group does not move, hidden members ride along, C6 glue and tape move as one cluster and Flip group twice, C7 the drawing (one box, member outlines, one tag, none during a gesture, hover), C8 the Edit menu and the right-click menu (Group, Ungroup, Put in a group, Take out of, Select group members, Pick just this piece, Pick the whole group, Flip group), C9 status bar words, Ctrl+D, Alt-drag copy, copy and paste, C10 the walk-through of section 11 (S13) with the export hash, undo of every step, save and reopen, C11 six looks x 1440x900 and 1024x700 x Simple and All (box, tag, chips and both menus inside the window, no clipped label, tag contrast, group rows 44 px) with screenshots (`--shots <dir>`). Defects found and fixed: (1) the paper tag lay over the top-left corner chip and, in a narrow box, over the brass pin: it now sits 14 px in from the corner and drops under the box when its words would reach the pin; its slip is cut to the measured width of the words (it was a guess of 7 px a letter, twice too wide in the narrow hand); (2) an arrow nudge of a locked group said `2 locked pieces stayed` where a drag, turn and flip say `“Snowman” is locked — unlock it to move it` (amendment G3): `nudgeSelection` now uses the same plan; (3) the group rows of the Edit and right-click menus (Group, Ungroup, Put in a group and its list, Take out of, Select group members, Pick just this piece, Pick the whole group, Flip group) were about 31 px high: they are now 44 px (`MenuItem.tall`, `.pk-menu-item.is-tall`); (4) the status line is cut with an ellipsis at 1024 px wide, so it now carries its full words as a tooltip. Menu rows that are not group commands stay about 31 px: at 44 px every row, the right-click menu of a piece (14 rows) would be about 700 px high and no longer fit a 700 px window, and the sheet cannot scroll. Accepted: flipping twice returns a group within half a pixel (the app measures the mirror line from the drawn frames; the model's own flip is exact for a given line); Alt+Shift+Right puts a piece in the group directly ABOVE it, so a piece just taken out above its group cannot be put back with the same key (it is the keyboard form of the list's drop line).

Deferred, as G1 says: nesting past depth 1 in the UI; the Layers-list right-click menu and Shift+F10; pile thumbnails; App-look tilts on group rows; Open all and Close all; Show every piece and Unlock every piece; Pick the pieces inside; the numeric group Position fields (Width, Height, X, Y, Turn by) and relative Height; the level pick while dragging, spring-open and auto-scroll of the list; isolation mode. Belongs to the next job (G3: Viewport, Overlay, geometry, Edit menu, StatusBar): group transforms on the canvas (move, turn, scale, flip, the box, tag and member outlines, click-narrowing, Alt+click, marquee) and with them scenarios S5, S6 and S13 of GRP-36, the `TOOL_HINTS.select` text, the Edit menu items Group and Ungroup, the direct-read scan (GRP-10) with an empty allowlist. Not built, with a named seam: the "Put in a group" submenu of the canvas menu, icons on the Group and Ungroup menu rows, the desk report of one scrap per deleted piece, `peel: 'free'` for group operations (`updateProject` has no such option yet; see the comment at `commit()` in `groupOps.ts`). Known and accepted: the menu rows that are not group commands are about 31 px high (the group rows are 44 px since the G3 headless pass; see that paragraph); the list is about 3 rows tall at 1024x700 (UI-G8); Turn on a group moves glue strokes but does not rotate them.

Status: reconciled from three analyst studies (model and engine, interaction and UI, build order), then reviewed against the code by an independent reviewer. Every disputed claim was checked against the code at the time; the checks are listed in section 16 (line numbers there are from the design date: cite function names, they move). The first release is built as the G2 status above says; the text below is the design as written, with the amendments winning where they differ.

## 0. The design in twelve lines

1. A group is an organising folder over pieces (and other groups): a name, an eye (visible), a lock. It is not paper. It has no pose, no opacity, no Height, no paper, cut, print or glue. A group never changes how any piece is cut, printed, shaded, glued or stacked. The only thing it can change in a render is visibility.
2. Storage is a sidecar. `Project.layers` stays the one flat bottom-to-top list of pieces (no new layer kind). New optional field `Project.groups?: GroupSet` holds the group list and a child-to-parent map. It is absent when there are no groups, so every old file round-trips byte for byte.
3. Z-order has one source of truth: the flat list. Invariant: the deep members of every group occupy one interval of `layers`. One pure function, `relinearise`, restores it. It is the heal on commit, the repair on load, and the core of the grouping operations.
4. Selection stays an array of PIECE ids. A group is "picked" when all its deep members are picked. Group rows pick their members. No selection consumer (store, undo, overlay, properties, nudge, delete) changes meaning.
5. Moving, turning, scaling, flipping a group is the same baked multi-selection gesture the app has today: each member's own transform is written. So the renderer, builder cache, D5 re-cut rule (+-13 % of cutScale), hit-testing, contact stacking, glue and export need no group knowledge.
6. Eye and lock on a group are the group's own flags and are INHERITED: a piece is effectively hidden when it or any ancestor group is hidden, effectively locked when it or any ancestor is locked. Pieces keep their own flags, so hide-then-show never reveals something the person hid on purpose. Ungroup and take-out bake the dissolved group's own state into the pieces, so they never change a look.
7. The engine change is four reads (setProject, renderInput, hitTest, whenIdle) in Engine.ts, plus about 27 reads in UI files that already change for groups. A source-scan test stops anyone adding a direct read later. Export goes through `renderInput`, so it honours group visibility with no extra code.
8. The Layers list becomes a flat-DOM `role="tree"` with levels (indent, caret, group rows, a pile thumbnail when closed). Open or closed is remembered per card in the browser, never in the file, never in undo, never "unsaved changes".
9. Commands: Group = Ctrl+G, Ungroup = Ctrl+Shift+G (Cmd on Mac), Edit menu, both right-click menus, and a "Group them" button on the Properties card. The new group takes the place of the topmost picked unit. One piece may be grouped. Nothing is refused except by depth (3 levels) and "already a group".
10. Canvas: a click on a grouped piece picks its outermost group; a second click on a member of the picked group (no drag) narrows one level; Ctrl/Cmd+click picks just the piece; Shift+click adds or removes a unit; Alt-drag still copies. A picked group shows ONE box, faint member outlines and a paper tag with its name.
11. Every operation is one `updateProject` call = one undo step with a plain label. New state lives in new files; `store.ts`, `builder.ts`, `render/*` are not touched. Group repair rides on the D9 commit-hook chain (order 5).
12. Build: G1 core (W1, new files; two tiny hunks via model-mixer), G2 operations and Layers panel (W2), G3 canvas and menus (W3). M4 (W4) builds on the group-aware files.

## 1. What a group is, and is not

A group is a named bundle in the Layers list and on the card. It can hold pieces of any kind (photo cut-out, lettering, paper shape, tape, glue smear) and other groups, up to 3 levels deep. A group of one piece is allowed. An empty group never exists.

| A group has | A group does not have, on purpose |
|---|---|
| name (plain text, up to 80 characters; default "Group N", N the smallest unused number) | its own position, turn or size (it is baked into the pieces) |
| visible (eye) and locked (lock), both stored in the file | opacity, blend, Height, contact, paper, cut, print, glue |
| open or closed (browser memory only) | any effect on stacking, shadows or glue between pieces |

Why no transform: similarity transforms plus flipX are closed under composition, so baking is exact. A stored group transform would force the D5 re-cut band, the builder key, glue offsets, snapping and the frame to read an effective world scale and an oriented frame. Paper truth: a glued assembly cannot be resized without re-cutting its pieces. A non-destructive group transform is a possible later project (section 15).

## 2. Data and file format

### 2.1 Types (new file `app/src/model/groups.ts`; `types.ts` gets two lines)

```ts
export interface Group {
  id: ID;            // 'g_' + newId('g_'); never equal to a layer id; never '__proto__'
  name: string;      // trimmed, 1..80 characters; default 'Group N'
  visible: boolean;  // false hides every piece inside, at any depth
  locked: boolean;   // true: pieces inside cannot be picked on the card, moved or deleted
}
export interface GroupSet {
  v: 1;                    // version of this stored shape (NFR-057)
  list: Group[];           // creation order; no z meaning
  parent: Record<ID, ID>;  // child id (piece id OR group id) -> holding group id; absent = top level
}
export const MAX_GROUP_DEPTH = 3;   // most ancestor groups a PIECE may have (a group therefore has at most 2)
// model/types.ts, interface Project, after layers:   groups?: GroupSet;   // absent = no groups. NEVER an empty set.
```

Ids come from `newId('g_')` (seeded under `setSeededRandom`, so `?ids=fixed` stays deterministic).

### 2.2 Invariants of a valid `Project.groups` (checked by `validateGroups(p): string | null`)

- I1 group ids are unique non-empty strings, not equal to any layer id, not `__proto__`.
- I2 every `parent` key is a piece id or a group id; every value is a group id; no key equals its value; no cycles.
- I3 no empty group (a group with no deep piece does not exist; pruned to a fixpoint). A group whose only child is another group (a "wrapper") is allowed.
- I4 CONTIGUITY: the deep members of every group occupy an interval of `Project.layers`.
- I5 depth: every piece has at most `MAX_GROUP_DEPTH` (3) ancestor groups.
- I6 no stale `parent` keys (ids that are neither a piece nor a group).
- I7 `groups` is absent when `list` is empty.

### 2.3 Files in `app/src/model/` (all new; `groups.ts` is the public barrel and re-exports the other two)

- `groups.ts`: types, `groupIndex`, queries, selection helpers, `treeRows`, `validateGroups`.
- `groupsHeal.ts`: `relinearise`, `healGroups`, `normalizeGroups`, `healAfterProduce`.
- `groupsOps.ts`: the pure draft mutators `(d: Draft<Project>, ...) => result` that every store operation wraps (applyGroup, applyUngroup, applyMove, applyRestack, applyDeleteGroups, applyDuplicate, applyFlip, applyTurn, applyResize, applyRaise, applyShowAll). They import nothing from `state/` or `ui/`.

All pure functions treat their inputs as deeply frozen (immer freezes the committed project) and return new objects only when something changed.

```ts
export interface GroupIndex {
  readonly empty: boolean;
  group(id: ID): Group | undefined;
  parentOf(id: ID): ID | undefined;
  ancestors(id: ID): ID[];                 // nearest first
  depthOf(id: ID): number;
  hiddenByGroup(id: ID): boolean;          // some ancestor has visible === false
  lockedByGroup(id: ID): boolean;          // some ancestor has locked === true
  visible(layer: Layer): boolean;          // layer.visible && !hiddenByGroup(layer.id)
  locked(layer: Layer): boolean;           // layer.locked || lockedByGroup(layer.id)
}
groupIndex(p): GroupIndex      // memoised in a WeakMap keyed by the GroupSet object; one shared EMPTY_INDEX when absent
isGroupId, directChildren(p, groupId|null), deepMembers(p, groupId)
selectionUnits(p, ids)         // outermost fully-picked groups plus loose pieces, bottom to top
isGroupSelected(p, groupId, selection)
unitFor(p, pieceId, selection, mods)   // the click rule of section 5
treeRows(p, closed): TreeRow[] // top-of-stack first, pre-order, closed groups hide descendants; memoised on (layers, groups, closed)
  TreeRow = { kind: 'layer' | 'group'; id; depth; parentId; posInSet; setSize; pieces /* deep count, groups */ }
selectionUnitBoxes(p, ids)     // union box per unit (for any future align)
healGroups, relinearise, normalizeGroups, validateGroups
```

The index depends only on the `groups` object identity, never on `layers`, so while a piece is dragged (layers change every frame, groups do not) it is a WeakMap hit and costs nothing.

### 2.4 Re-linearise and heal (the one algorithm)

`relinearise(layers, groups)` returns the SAME array when I4 already holds. Otherwise it orders each node's children by anchor (a piece's anchor is its index; a group's anchor is the highest index among its deep members) and flattens in pre-order. Properties (fuzz-verified in the model study): identity on valid input; idempotent; a scattered group is gathered at its topmost member, and pieces that were between the members drop below the block.

`healGroups(p)` (pure, structural sharing, returns `p` itself when valid) prunes stale keys and invalid parents, cuts cycles deterministically (groups walked in `list` order; the link that would revisit is dropped), hoists anything deeper than `MAX_GROUP_DEPTH` to its ancestor at the limit, prunes empty groups to a fixpoint, calls `relinearise`, and drops `groups` when the list is empty. It returns the original `groups` object when nothing changed.

Where it runs (two seams only):

1. Commit seam. `installGroups()` (in `state/groupOps.ts`) registers a D9 commit hook named `groups` at order 5 (before cutScale 10 and peel 20, so those hooks see the healed project): `commit(prev, next) => ({ prev, next: healAfterProduce(prev, next) })`. D9's `CommitResult` returns `next`, so a hook may amend the committing project; `store.ts` is not touched. The fast paths: `next.groups` absent = one property read; `next.groups === prev.groups && sameLayerIds(prev.layers, next.layers)` = n pointer compares (every drag and every look edit); otherwise one validity pass O(n x depth), and a repair only if invalid. It runs for every commit kind. Registration is idempotent by name; the single install line goes in `main.tsx`.
2. File load. `normalizeProject` calls `normalizeGroups(json.groups, layers, warnings)` after the layer loop. `restoreHistory` already runs `normalizeProject` on every restored snapshot, so saved history is healed by the same seam. (Autosave restore installs the stored project through `setProject` as stored today, `autosave.ts:821`; DOC-024 adds the normaliser in H3b. Groups survive it because the stored project was healed at commit; no groups work is needed there.)

Operations build valid states by construction and never rely on the heal; the heal is the safety net for code that does not know about groups (`assetActions.removePictureAsset`, `mat/place`, moodboard, StylePanel, styleSwitch and any later `d.layers = ...`), for undo of foreign steps and for hand-edited files. Code that recreates layers with NEW ids loses their membership (stale keys are pruned); that is accepted.

### 2.5 File and version

- `Project.version` and `CURRENT_VERSION` stay 1 (D17: no migration chain). `GroupSet.v = 1` is the version of the new stored shape. `normalizeGroups` is the single seam future format changes extend.
- Hunk in `zip.ts` (3 lines, after the layer loop): `const g = normalizeGroups(json.groups, p.layers, warnings); p.layers = g.layers; if (g.groups) p.groups = g.groups;`. A file without `groups` gives a project without the key. `normalizeProject` NEVER writes an empty set.
- `normalizeGroups(raw, layers, warnings)` never throws. `raw` not an object, `v` missing or `v !== 1` gives no groups (a newer `v` adds the warning "This card has grouping from a newer version; the pieces are shown ungrouped."). List entries are sanitised (string id, not a layer id, not `__proto__`, unique; name trimmed and clipped, default `Group N`; booleans coerced). `parent` is read with own-key iteration only. Then the heal runs. Output key order is canonical (`v`, `list`, `parent`; parent keys in z-order then list order), so normalisation is idempotent and diff-stable.
- `packProject` already writes `JSON.stringify(project)`, so groups are saved with no change. Old builds ignore the unknown key (a hidden group's pieces show there): accepted, no users yet.
- History codec: no new layer kind, so `CARD_LAYER_KINDS` and `LAYER_KINDS` stay equal; no `HISTORY_VERSION` change. Groups are a plain set node; `list` is a keyed array (unique string ids), `parent` a keyed record. Measured with the real `diff.ts` in the model study: 140 bytes to group 3 pieces, 16 bytes to remove the last group, 53 bytes to move one piece into a group, 902 bytes to move a 20-member group (the existing per-layer transform cost, nothing added by grouping).

## 3. Engine and rendering rules

- Groups never appear in `RenderInput`. "Flattening" is the existing flat list filtered by effective visibility. A group has no world matrix, no z slot, no builder entry.
- Four reads in `engine/Engine.ts` (a named request to the Engine.ts holder in W2, rc S0b; at most 8 lines including the import):
  - `setProject` and `whenIdle`: `const gi = groupIndex(p)`, build only `gi.visible(l)` layers. `prune` still uses all piece ids (membership never changes the id set).
  - `renderInput`: `const gi = groupIndex(project)` once; `if (!gi.visible(layer)) continue;`. Base heights, contact shadows, tape and glue are computed from the same visible layers in the same order, so a hidden group's pieces contribute no height, exactly like individually hidden pieces today.
  - `hitTest`: `if (!gi.visible(l) || (gi.locked(l) && !opts.includeLocked)) continue;`. It still returns a PIECE id.
- Why inside `renderInput` and not an "effective project" handed to the engine: `exportPng`, thumbnails and harness scenes all call `renderInput(this.project)` (Engine.ts:533, io.ts:173, ExportDialog), so one read covers export; a projected view would have to be remembered by every consumer.
- `buildKey` is untouched (no new layer field; it already excludes transform, name, visible, locked, opacity, elevationMm). Grouping, ungrouping, moving in or out, renaming, locking and collapsing rebuild nothing. `Renderer.sceneKey` compares layer identity and the project fields it lists, not `groups`: rename, lock, collapse and contiguous group/ungroup do not re-render; hide or show does (the input layers change), as it should. `workingView(p)` spreads `...p`, so `groups` rides along.
- D5: scaling a group is N member scale changes in one coalesced step; the gesture-end hook re-cuts each member that crossed its +-13 % band, once, folded into the same history entry. Nothing group-specific.
- Determinism: group ids are seeded; a group changes no pixel unless its eye changes.
- Paper rule gate: no file under `build/`, `render/`, `cut/`, `glue/`, `fonts/` mentions `groups`.

## 4. Operations and undo labels

All logic is a pure mutator in `model/groupsOps.ts` wrapped by a function in `state/groupOps.ts` that makes exactly one `useStore.getState().updateProject(recipe, { label, peel? })` call. Names inside labels are cut to 24 characters. `peel: 'free'` (H2's option) is passed when no overlapping piece changes z-order or pose (group when contiguous, ungroup, rename, hide, lock, move in or out that keeps z). Real restacks are classified by M2's recorder from the layer list as usual.

| Operation | Undo label | Rules |
|---|---|---|
| `groupUnits(ids)` (ids: piece or group ids; resolved to units) | `Group 3 pieces` (`Group 1 piece`) | New group (open, visible, unlocked, "Group N") goes into the parent of the TOPMOST unit, at its slot; the other units are pulled adjacent below it, order kept, and leave their old groups; groups left empty vanish. Contiguous selection: `layers` is not touched (render-identical). Non-contiguous: pieces between drop below the group; status says so. Locked and hidden pieces may be grouped. One piece may be grouped. Refused: the selection is already exactly one group ("It is already a group"); the result would be deeper than 3. Selection is unchanged. |
| `ungroup(groupIds)` | `Ungroup “Sleigh”` / `Ungroup 2 groups` | Dissolves ONE level: direct children take the group's place in the same order. The dissolved group's own state is baked into its direct children (hidden: they get visible=false; locked: locked=true), so nothing appears or becomes movable by surprise. Selection unchanged. |
| `moveRelative(nodeIds, targetId, where: 'above' \| 'below' \| 'into')` | `Put “Star” in “Sleigh”` / `Take “Star” out of “Sleigh”` / `Reorder` | Units move as blocks. Above or below a group row = outside its block; above or below a piece joins that piece's parent; into = top of the target group. A node that leaves a hidden or locked group has the inherited state baked; one that enters a hidden group takes it on (status: `“Star” is now hidden with “Sleigh”`). Refused: a group into itself or a descendant, depth over 3. Replaces `layerOps.moveLayerRelative`. |
| `putInGroupAbove(ids)` / `takeOutOfGroup(ids)` (keys Alt+Shift+Right / Left) | same as above | Keyboard equal of drag. Put in = into the group directly above in the list, keeping the exact place in the stack. Take out = just above the group when in its top half, just below otherwise. |
| `restackWithinParent(ids, how)` | existing `Bring forward` / `Send backward` | Replaces `layerOps.restackSelection` (its wholesale `d.layers = [...]` would break I4). Each unit moves among its SIBLING units; a sibling group is one block. A member at the front of its group stops there (status `Already at the front of “Sleigh”`). |
| `renameGroup(id, name)` | `Rename group` | Empty name restores "Group N". |
| `setGroupVisible(ids, v)` / `setGroupLocked(ids, v)` | `Hide group “Sleigh”` / `Show group “Sleigh”` / `Hide 2 groups`; `Lock group “Sleigh”` / `Unlock group “Sleigh”` | Group field only; no layer object changes. Showing a group does not force individually hidden pieces visible. |
| `showEveryPiece(id)` / `unlockEveryPiece(id)` (All level) | `Show all in group` / `Unlock all in group` | Sets the own flag of the group, its nested groups and every piece inside. |
| `deleteGroups(ids)`; `deleteSelection` routes here when a picked unit is a group | `Delete group “Sleigh”` / `Delete 2 groups`; mixed units keep `Delete` | Removes the group and every deep piece in ONE step (D3: each piece is reported deleted, in z order; the group itself leaves no scrap). REFUSED with `“Sleigh” has locked pieces — unlock them first` if the group or any deep piece is effectively locked (no half delete). Loose pieces keep today's rule (locked ones skipped, status). |
| `duplicateSelection` (group-aware) | `Duplicate` / `Duplicate group “Sleigh”`; Alt-drag keeps `Copy by dragging` | One pass over `layers`: fully-picked outermost groups are cloned as new groups (fresh ids, fresh piece ids and seeds via `cloneLayer`, name "Sleigh copy", unlocked, same parent) as a block directly above the original's top member; loose picked pieces are cloned directly above the original AND join the original's group (otherwise the copy would sit inside a group interval without belonging to it and break I4). Selection becomes the clones. |
| copy, cut, paste (`shortcuts.ts`) | `Paste`, existing | Clipboard becomes `{ layers, groups }` holding the copied pieces and the groups whose deep members are ALL copied; pasted partial groups land ungrouped. Paste clones everything with new ids as a block on top. |
| Move, rotate, scale, nudge (gesture, arrows) | existing `Move`, `Rotate`, `Scale`, `Nudge`, coalesced | Baked per member; unchanged code path. One drag = one step. |
| Properties Position edits (section 7) | `Move group`, `Resize group`, `Turn group`, `Flip group`, `Raise group`, `Lower group` | Baked per member. Typing coalesces like `NumField` today. |
| Flip (`flipUnits('x')`) | `Flip group “Sleigh”` / `Flip 3 pieces` | About the frame centre cx: `x' = 2cx - x`, `rotation' = -rotation`, `flipX` toggled (pieces); tape: rotation negated; glue: `x' = 2cx - x` and stroke point x values negated (exact, independent of the glue pipeline). Vertical flip is later. Flipping twice returns the originals within 1e-9. |
| Collapse, expand, open all, close all | none | UI state only. |

Refusals are plain status lines and change nothing: "Groups can go 3 deep — ungroup one first", "A group cannot go inside itself", "It is already a group".

## 5. Canvas interaction

`hitTestAll` still returns a piece. The click rule (`unitFor`, pure, in `model/groups.ts`, used by `ui/viewport/pickUnits.ts`):

| Input | Result |
|---|---|
| Click | Picks the unit under the pointer: the piece, or its OUTERMOST group. |
| Click without drag on a member of an already picked group | Narrows ONE level: if the picked set equals the deep members of group G (outermost such G), the new pick is the child of G on the path to the clicked piece (a sub-group or the piece). This is the existing rule at `Viewport.finish` (`!g.moved && !g.additive && selection.length > 1`), generalised. The first pointer-down keeps the whole group so a drag moves it. |
| Double-click | Existing handler: picks the piece itself and runs today's action (text edit, open cut-out). So a grouped lettering piece is edited with a double-click. |
| Ctrl/Cmd+click | Picks just the piece, even inside groups. A drag from there moves that piece alone. (Ctrl at pointer-down used to toggle; the free-move meaning of Ctrl during a drag, `Viewport.tsx:451`, is read on every move event and is unchanged.) |
| Shift+click | Adds the unit, or removes it if it is already fully picked (removal happens on pointer-up if the pointer never moved, so Shift+drag still moves). Ctrl+Shift+click adds or removes one piece. |
| Alt-drag | Copies (made at pointer-down, `Viewport.tsx:338`): a picked group is copied as a group. Alt cannot be a click modifier. |
| Marquee | Touch-select as today, every touched effectively visible and unlocked piece mapped through `unitFor` (a group is picked when the rectangle touches any of its pieces). Ctrl held = pieces. Shift keeps the base pick. |
| Right-click | Picks the unit like a click; the menu offers "Pick just this piece" and "Pick the whole group". |
| Esc, Enter, arrows | Unchanged: Esc cancels a gesture, then clears the pick; arrows nudge the pick. The Layers tree is the keyboard way to pick at any level. |
| Ctrl+A | Picks every effectively visible, unlocked piece. |

How a picked group looks: ONE solid pencil box (the multi-pick union frame with its 4 chips and brass pin; chips and pin get a 44 px hit box), each member's cut outline dashed at 45 % strength, a paper tag on the box's top-left corner reading `Snowman · 4 pieces` (13 px, theme note colours; hidden while a gesture runs; kept inside the viewport). Mixed picks (a group plus loose pieces) draw one box and no tag. A locked group draws no chips or pin and the tag notes `locked` (`partly locked` if only some pieces are). Hover outlines the whole unit, so the highlight shows what a click will pick (Ctrl held: only the piece). Clicking inside the empty middle of the box grabs the group.

Transform gestures: `selectionFrame` and `startTransform` take the pieces; pivot = centre of the axis-aligned union box; Shift snaps turns to 15 degrees; snapping uses the union box; HUD as today; Esc rewinds. Glue smears move with the group but, as in a multi-pick today (`Viewport.tsx:533-541, 571`), they are not turned or scaled; tape lengths scale. This is a known limit (section 15).

Locked members: if any picked unit is a group that contains an effectively locked piece, move, nudge, rotate, scale and flip are REFUSED with `“Snowman” has locked pieces — unlock them first` (or `“Snowman” is locked — unlock it to move it`), because a group must never tear apart. Plain multi-picks of loose pieces keep today's behaviour (locked pieces are left behind).

## 6. The Layers panel

### 6.1 Structure and roles

The list is `role="tree"` (always, so the role never flips when the first group appears; a flat card is level-1 treeitems), `aria-label="Pieces and groups on the card"`, `aria-multiselectable="true"`. DOM stays FLAT (rows are siblings; since 1 Jan 2027 the rows far from sight are slips with only their name and small picture, a stretch of them in one block with `role="presentation"`: `ui/panels/listWindow.ts`): each row is `role="treeitem"` with `aria-level` (depth + 1), `aria-posinset`, `aria-setsize` (among siblings), `aria-expanded` (groups only), `aria-selected`, and an `aria-label` such as `Snowman, group of 4 pieces, hidden` or `Christmas tree, photo cut-out, locked`. Flat DOM keeps today's sibling-based arrow-key code working and lets the sheet and rail be row pseudo-elements. The Card row stays below the tree, outside it.

Why `tree` and not the UI study's `treegrid`: the standing rule asks for a tree with levels; the eye and lock are already reached from the keyboard by H and L on the focused row (`rowKeyAction`), so cell navigation is not needed and Left/Right keep one meaning (fold); treegrid screen-reader support is the weaker. The attributes are identical, so a later switch changes the role names only. One tab stop (the first picked visible row, else the nearest visible ancestor, else the top row); eye, lock, caret, stepper are `tabIndex=-1`.

### 6.2 Rows

Left to right: grip (as today), indent (10 px per level), caret cell 28 px (group rows: a dog-ear button that rotates 90 degrees, no animation under reduced motion; piece rows: an empty spacer, only while the card has at least one group, otherwise 0 so a card without groups lays out as today), thumb 40 px, name, kind icon and height stepper (as today), eye, lock. Row height 50. Eye, lock and caret have 44 x 48 hit boxes (glyphs stay 26 px, transparent slop, eye and lock on a 44 px pitch). The height value rises from 11 to 13 px. Closed group: the thumb is a pile of up to three member thumbs (26 px, tilted by App look, topmost member on top); open group: the group icon alone. Names are 15 px, truncate with an ellipsis, never wrap; the full name is the tooltip and the Properties name box.

Group row buttons: eye, lock; no height stepper, no kind icon. Header `Layers (n)` counts PIECES; group rows are not counted. The head keeps its four buttons (bring forward, send backward, duplicate, delete); group commands do not go in the head (measured: 61 px free beside the title, two more 34 px buttons need 69).

Open group = a "sheet": the child rows get a slightly darker panel colour and a 4 px accent rail on the left, drawn with row pseudo-elements (no wrapper element, no hit target, so App look may wobble it).

| Row state | Look |
|---|---|
| Picked directly (a unit) | note-yellow slip and red index tab, as today |
| Inside a picked group | 40 % note tint, no tab |
| Closed group with picked pieces inside | 3 px accent tick on its left edge |
| Hidden by itself | name and thumb 40 %, closed-eye glyph (as today) |
| Hidden because an ancestor is hidden | same dimming; eye shows its own flag at 50 % with the title `Hidden because “Snowman” is hidden`; still clickable (changes the piece's own flag) |
| Locked because an ancestor is locked | lock at 50 %, same idea |
| Group partly hidden or partly locked | eye or lock glyph with a small "1/2" paper nick; the click still toggles the group's own flag |
| Focus | the kit's double paper mat ring |

### 6.3 How many levels fit (measured by the UI study: right panel fixed at 340 px, row inner width 306, list 222 px tall = 4.3 rows at 1440x900 and 174 px = 3.2 rows at 1024x700)

Name column in px (caret 28, thumb 40, gaps and padding 16, indent 10 per level):

| Level | Simple, 26 px buttons | Simple, 44 px buttons | All, 26 px buttons | All, 44 px buttons |
|---|---|---|---|---|
| 0 | 167 | 134 | 115 | 82 |
| 1 | 157 | 124 | 105 | 72 |
| 2 | 147 | 114 | 115 | 82 |
| 3 | 137 | 104 | 105 | 72 |

("Simple" assumes the Simple/All design hides the kind icon and height stepper, which that design owns; if it does not, the "All" columns apply everywhere.) A fourth level would leave under 60 px, so `MAX_GROUP_DEPTH = 3`. The lowest cell (72 px, about 8 letters) is accepted with ellipsis and tooltip. The 44 px targets cost 33 px of name on every row; the ledger's older UI-46 says 24 px but the standing rule is 44 (question Q12).

### 6.4 Click, rename, count

Row click picks the node: a piece row picks that piece; a group row picks `deepMembers(group)`. Ctrl toggles the node's pieces; Shift picks the range of visible rows from the anchor (group rows contribute their deep members). F2, or double-click on the name, renames (the same inline 15 px box and `toolPrefs.renamingId`, which now may hold a group id; Enter or click away commits, Esc cancels). F2 on the canvas renames when exactly one unit is picked and it is a group. Groups do not open a name box on creation (a box that stole the focus after Ctrl+G would swallow the next shortcut); the status line says "press F2 to name it". The status bar `N sel.` counts picked units, tooltip `Snowman (group of 4) picked`.

### 6.5 Open and closed

New groups start open. The caret toggles; Left and Right do the same from the keyboard. The closed set is stored per card in `localStorage` key `lp-closed:<project.id>` (a JSON list of CLOSED group ids), in `state/groupUi.ts`, never in the project, never in undo, never sets `dirty`; ids that no longer exist are pruned on read. Picking a piece anywhere (canvas, undo) opens its closed ancestors and scrolls the row into view. Closing a group around the focused row moves focus to the group row. A file opened on another machine starts open.

### 6.6 Drag and drop (HTML5 drag as today)

Zones on a row (height 50): piece rows keep today's upper half = above, lower half = below. Group rows: closed = top 25 % above, middle 50 % into (front of the group), bottom 25 % below; open = top 25 % above, the rest into. A drop-line (3 px accent) with a 9 px bead at the destination indent shows the level without colour; "into" draws a 2 px dashed outline on the group row and a 13 px chip `Put in “Snowman”`; refusals draw nothing, show `not-allowed`, and the status line explains. Dropping on the Card row = `Behind everything` (bottom of the top level). Dragging one of several picked rows moves just that row (today's rule). 600 ms over a closed group opens it; the list scrolls 8 px per frame within 24 px of its top or bottom. Boundary level-pick (pointer x at the lower half of the last row of an open group decides whether to stay inside or leave, one level per 10 px) is in the cut order. `dropPlan(dragId, overId, zone, level?)` is a pure function with its own tests and maps to `moveRelative`.

### 6.7 Keyboard (focus on a row; one tab stop)

| Key | Effect |
|---|---|
| Up / Down | previous / next visible row (Shift extends the pick) |
| Right | closed group: open; open group: first child; piece: nothing |
| Left | open group: close; otherwise the parent group row |
| Home / End | first / last visible row |
| Enter / Space | pick it (Ctrl adds, Shift ranges) |
| F2 | rename |
| H, L | hide, lock (existing; on a group row they act on the group) |
| + / - | raise / lower a piece by 0.5 mm (existing); on a group row, all pieces by 0.5 mm (All level) |
| Delete | delete the pick (focus moves to the next row) |
| Ctrl+G, Ctrl+Shift+G | group, ungroup (focus lands on the new group row, or the first released row) |
| Alt+Shift+Right / Left | put in the group above / take out |
| Shift+F10, Menu key | list menu |

`Ctrl+G` and `Ctrl+Shift+G` are handled in the Ctrl branch of `shortcuts.ts` with `preventDefault` (they are the browser's find-next and find-previous); typing in a text box is untouched; single `g` stays the glue tool.

### 6.8 List right-click menu (new; same `NotepadMenu` as the canvas)

Heading = name; Rename (F2); Group (Ctrl+G) / Ungroup (Ctrl+Shift+G); Put in a group (submenu of group names, nearest first) / Take out of “Snowman”; Pick the pieces inside (groups); Show every piece in this group / Unlock every piece in this group (only when something inside differs; All level); Open all groups / Close all groups (All level); then Duplicate, Bring to front ... Send to back, Hide, Lock, Delete as on the canvas. Opens with right-click, Shift+F10 or the Menu key. Menu builders are shared with the canvas menu in one new file.

### 6.9 Themes and App look

Every colour is a theme token (`--ui-note`, `--ui-note-ink`, `--ui-accent`, `--ui-panel-alt`, `--ui-ink-soft`, `--ui-focus`), so kraft, construction, newsprint, holiday, midnight and corkboard all work; contrast: names 4.5:1 on their slip, rail and drop line 3:1, tag text on `--ui-note`. Tilt follows the paper kit (`rotate(calc(<deg> * var(--ui-wonk, 1))))`, never above the kit caps, text rotation at most 1 degree, hit boxes never shrink, slop at most 6 px):

| Thing | Daycare | Kindergarten | Weekend crafter | Master paper artist | God-like |
|---|---|---|---|---|---|
| Row slip tilt (hard cap 1 degree) | up to 1 | 0.73 | 0.33 | 0.07 | 0 |
| Group tab (small paper tab on the row's top-left corner) | up to 3 | 2.2 | 1 | 0.2 | 0 |
| Label tilt | 0.6 | 0.24 | 0 | 0 | 0 |
| Nested row left-edge jitter (at most a third of the 10 px indent) | 2 px | 1.5 | 0.75 | 0.2 | 0 |
| Sheet and rail offset / tilt (no hit target) | 2.5 px / 0.8 | 1.67 / 0.53 | 0.83 / 0.27 | 0 | 0 |
| Pile thumb tilts | -5 / 0 / +4 | x0.73 | x0.33 | x0.07 | 0 |

At God-like every computed transform is `none`. The ladder names come from `model/skill.ts` only and appear nowhere in group strings. No blur anywhere. New icons `group` and `ungroup` (hand-cut polygons in the kit's 24-unit grid: three scraps and a tape strip, the same scraps moved apart without the strip) and a dog-ear `caret` go in `ui/kit/icons.tsx`.

## 7. Properties for a group

The selection is exactly one group (`selectionUnits` gives one group; this includes a group of one piece): a note card on top, then the existing panels acting on every piece, then the group Position section.

```
+-- note card ------------------------------------------------------+
| Group “Snowman” — 4 pieces                                          |
| 2 photo cut-outs, 1 lettering, 1 tape                               |
| Group name  [ Snowman                         ]   [ Ungroup ]       |
+---------------------------------------------------------------------+
  Changes below apply to all 4 pieces in “Snowman”, including the 1 hidden.
  PAPER, CUT (the multi-selection panel, "(mixed)" as today)
  POSITION  Moves, sizes and turns the whole group. Each piece goes along.
     [ Turn left 15 ] [ Turn right 15 ] [ Flip (mirror) ]        (Simple)
     Width, Height (mm, keep shape), X, Y (centre), Turn by (deg) (All)
  GLUE
  HEIGHT   Raise or lower the whole group   [ - 0.5 mm ] [ + 0.5 mm ]  (All; relative)
```

- "Every piece" is the existing multi-selection panel on the picked pieces, hidden and locked ones included (looks are not blocked by lock today). Kind sections (text box, shape, photo) do not appear for groups, as for multi-picks. A group of one piece shows the group card above that piece's own panel.
- Group Position is baked: Width and Height are the union box in mm (typing one scales every piece uniformly about the group centre, proportion kept; tape scales its lengths; glue is repositioned only); X and Y move the union centre; Turn buttons and "Turn by" are relative (the box returns to 0 after Enter) and rotate about the centre; Flip mirrors as in section 4. Disabled with a plain tooltip when a member is locked. Group Height is relative (a stack with a raised head keeps its shape; the multi panel's Height slider sets all pieces equal).
- Two or more units picked (not one group): the existing "N pieces selected" note plus a 44 px high "Group them" button (tooltip `Keep them together (Ctrl+G)`). A group plus pieces: "A group and 2 pieces — 6 pieces in all". One piece picked whose parent group holds more pieces: a one-line "In “Snowman” — Pick the whole group" under the piece's heading. Nothing picked: today's text plus "Pick two or more pieces and press Ctrl+G to keep them together."

## 8. Words (exact strings)

Plain words only: "group", "piece". No "node", "child", "parent", "flatten".

| Where | Text |
|---|---|
| Edit menu | `Group` (hint `Keep the picked pieces together so they move as one`), `Ungroup` (hint `Let the pieces in this group go their own ways again`); disabled Group hint `It is already a group`. Order: Undo, Redo, line, Duplicate, Delete, line, Group, Ungroup, line, Select all, Select none |
| Canvas and list menus | `Group`, `Ungroup`, `Pick just this piece`, `Pick the whole group`, `Pick the pieces inside`, `Put in a group` (submenu), `Take out of “Snowman”`, `Rename` (F2), `Show every piece in this group`, `Unlock every piece in this group`, `Open all groups`, `Close all groups`, `Flip group`; for a piece locked or hidden only by its group the Lock and Hide items read `Unlock “Snowman”` and `Show “Snowman”` and act on the group; the card menu `Show hidden pieces (n)` also shows the groups that hide them |
| Undo labels (Edit shows "Undo ...") | as the table in section 4 |
| Status line | `Grouped 3 pieces as “Group 1” — press F2 to name it`; `Grouped 3 pieces as “Group 1” — the pieces between them now sit below it. F2 names it`; `Ungrouped “Snowman” — its 4 pieces are free again`; `Ungrouped 2 groups`; `Moved “Star” into “Snowman”`; `Moved “Star” out of “Snowman”`; `“Star” is now hidden with “Snowman”`; `Hid “Snowman” (4 pieces)`; `Deleted “Snowman” and its 4 pieces — Ctrl+Z brings them back`; `“Snowman” is locked — unlock it to move it`; `“Snowman” has locked pieces — unlock them first`; `Groups can go 3 deep — ungroup one first`; `A group cannot go inside itself`; `It is already a group`; `Already at the front of “Snowman”`; when a group is picked: `Group “Snowman” — click a piece again to pick it, Ctrl+click picks just the piece` |
| Row tooltips | caret `Open “Snowman”` / `Close “Snowman”`; row `Group of 4 pieces — double-click the name to rename`; eye `Hide “Snowman” and its pieces` / `Show “Snowman” and its pieces` / mixed `Hide “Snowman” (some pieces inside are already hidden)` / inherited `Hidden because “Snowman” is hidden`; lock `Lock “Snowman” (stops accidental moves)` / `Unlock “Snowman”` / `Locked because “Snowman” is locked` |
| Drop chips | `Put in “Snowman”`, `Take out of “Snowman”`, `Behind everything` |
| Canvas | tag `Snowman · 4 pieces` (`1 piece`); notes `locked`, `partly locked`; select hint (TOOL_HINTS.select) `Select: click a piece to pick it — a grouped piece picks its whole group (click again for one level down, Ctrl+click picks just the piece). Drag to move (snaps to the card edges, centre and other pieces — hold Alt to move freely), corner chips scale, the brass pin rotates (Shift = 15° steps). Alt-drag copies.` |
| Properties | `Group “Snowman” — 4 pieces`; `2 photo cut-outs, 1 lettering, 1 tape`; `Group name`; `Ungroup`; `Group them`; `Changes below apply to all 4 pieces in “Snowman”, including the 1 hidden.`; `Moves, sizes and turns the whole group. Each piece goes along.`; `Turn left 15`, `Turn right 15`, `Flip (mirror)`, `Width`, `Height`, `X`, `Y`, `Turn by`; `Raise or lower the whole group`; `Every piece goes up or down by the same amount, so the stack inside keeps its shape.` |
| Accessible names | tree `Pieces and groups on the card`; eye `Hide Snowman` / `Show Snowman` (the action; the current `aria-pressed` on the same buttons is dropped so name and state do not contradict); rows as in 6.1 |

## 9. Persistence, history, autosave, export

- File: section 2.5. Open or closed is not in the file.
- Undo: one action = one step; snapshots are stored post-heal, so undo and redo run no heal. `HistoryEntry.selection` holds piece ids, so `keepExisting`, `rewindTo`, `selectedLayers` work unchanged. Gestures coalesce as today.
- Saved history (`history.json`): groups are a plain set node in the diff chain; restored snapshots equal `normalizeProject(clone)`.
- Autosave and crash restore: the autosave stores the whole project, so groups survive; DOC-024's normaliser (H3b) adds repair on restore. Collapse state is not in autosave; a change of collapse never marks the card dirty, every real group edit does.
- Export: unaffected by grouping except through visibility (hidden-group pieces are not printed, exactly as individually hidden pieces).
- Undo of a group delete restores group, pieces (and, when workspace lands, the desk) in one step.

## 10. Simple and All

`ui/panels/groupLevels.ts` (new) is a table `controlId -> 'basic' | 'detail'` that the Simple/All design wires in one place; until then everything shows.

| Control | Level |
|---|---|
| Group, Ungroup (keys, Edit menu, both menus, "Group them", "Ungroup"); group name (row rename, F2, double-click, Properties box); caret; eye and lock on a group; drag into and out, Put in a group, Take out of, Alt+Shift+Left and Right; canvas box, tag and member outlines; delete, duplicate, copy, paste of groups; Turn left 15, Turn right 15, Flip group | basic |
| Group Width, Height, X, Y, Turn by; Raise or lower the group; Show every piece, Unlock every piece, Pick the pieces inside, Open all and Close all groups; boundary level-pick while dragging | detail |
| Row kind icon and height stepper | owned by the Simple/All design (proposed: detail) |

## 11. First-use walk-through (demo card: moon, star, glue, tree, bauble, tape, text)

1. The list shows seven rows and "Layers (7)". Click the Christmas tree on the card, then Shift+click the bauble. Properties reads "2 pieces selected" with a "Group them" button.
2. Press Ctrl+G. The list gets a row "Group 1" (open) with the tree and bauble indented under it, both still picked; the card shows one box, faint outlines and the tag `Group 1 · 2 pieces`; the status line reads `Grouped 2 pieces as “Group 1” — press F2 to name it`. The pieces were next to each other, so the card is pixel-identical. Edit shows "Undo Group 2 pieces".
3. Drag the pair: both move, one step "Move". Drag a corner chip: both scale about the box centre, one step "Scale"; past +-13 % of the cut size each piece is re-cut once on release, inside the same step.
4. Press F2, type "Tree and bauble", Enter: "Undo Rename group".
5. Click the caret: the group closes to a pile of two thumbs and the list shortens. Nothing enters undo, the title bar does not show unsaved changes. Reload: it is still closed.
6. Click the group's eye: both pieces vanish from the card and from an export; "Undo Hide group “Tree and bauble”". Click again: they return. (A piece hidden by hand earlier stays hidden.) Click the lock: a click on the card no longer picks them, the rows still do.
7. Ctrl+Shift+G: the pieces stand free where the group was, still picked, in the same order and the same render; "Undo Ungroup “Tree and bauble”".
8. Press Ctrl+Z repeatedly: each step undoes in reverse with its label; Ctrl+Y redoes. Save and reopen: the group is back.

## 12. Build plan, files, hot-file rules

Hot-file matrix check (build plan section 4): `zip.ts` has no free wave (mixer W1, H3a W2, M2 W3), `Engine.ts` is free only in W4, `store.ts` is H2 W1 only, `main.tsx` is csg W2 and M2 W3. So hunks in those files are named requests and `store.ts`, `builder.ts`, `render/*`, `build/types.ts`, `render/contracts.ts` are not touched at all.

| Wave | Role | Content |
|---|---|---|
| W1 | G1 groups-core | New files only: `model/groups.ts`, `groupsHeal.ts`, `groupsOps.ts`, tests, history and zip round-trip tests. Two named hunks into model-mixer's W1 brief: `model/types.ts` (import type and `groups?: GroupSet`, 2 lines), `project/zip.ts` (3 lines). G1 merges first in the wave. |
| W2 | G2 groups-ops-panel | `state/groupOps.ts`, `state/groupUi.ts`, group-aware `layerOps`, tree `LayersPanel`, `PropertiesPanel` group card and Position, `ContextMenu`, `shortcuts` (Ctrl+G, clipboard), icons, css, tests. Named hunks: Engine.ts four reads into rc S0b's task; `main.tsx` `installGroups()` line into csg's task. Depends on H2 (commit hooks, `peel: 'free'`). The lead merges rc S0b before G2's engine gate runs. |
| W3 | G3 groups-canvas | `Viewport`, `Overlay`, `geometry`, `MenuBar`, `actions`, `StatusBar`, `viewport.css`, `shortcuts` hint text; empties the direct-read allowlist. |
| W4 | M4 (existing) | Named request: M4 builds on the group-aware `LayersPanel`, `Overlay`, `shortcuts`, `ContextMenu`, `StatusBar`, `Viewport`, `MenuBar`, `actions`; its peel badge goes on the leaf row and may aggregate on group rows; no direct `.visible`/`.locked` read (the scan test fails it). |
| later | uidesign L2 ContextMenu restyle, L3 flat sweep (LayersPanel, StatusBar), L5 glitter and sticker UI, L6 workspace | Named requests: keep the tree roles and attributes; restyle group rows; new layer kinds render through the same leaf row; group delete = N layer removals (N desk scraps, the group leaves none). |
| optional | G4 groups-inside | Isolation mode (section 15). |

New files (full list): `app/src/model/{groups,groupsHeal,groupsOps}.ts`; `app/src/state/{groupOps,groupUi}.ts`; `app/src/ui/panels/{GroupRow,GroupCard,ListMenu}.tsx`, `ui/panels/{dropPlan,treeKeys,groupLevels}.ts`; `app/src/ui/viewport/pickUnits.ts`; tests beside each (model, state, panels static-markup, `engine/__tests__/groupVisibility.test.ts`, `model/__tests__/groupReads.test.ts`, `project/history/__tests__/groups.test.ts`, `project/__tests__/zipGroups.test.ts`, `ui/__tests__/groupStrings.test.ts`); `app/tests/ui/groups.mjs` (headless, on the uiaudit helpers); `ui/panels/demo.ts` gains `?groups=1` (wraps tree and bauble in a group) for headless tests. `docs/ARCHITECTURE.md` sections 4 and 8 and `docs/OPEN_QUESTIONS.md` get group entries from G1; the lead updates `docs/REQUIREMENTS.md`.

The direct-read guard `model/__tests__/groupReads.test.ts` fails on any read of `.visible` or `.locked` (not writes, not `d.visible = x`) outside an allowlist: `model/groups*.ts`, the own-flag display marked in `LayersPanel`, `zip.ts` normalisation, tests. It starts with the G3-owned files on a pending list (the `resolveLookCallers` pattern) that G3 empties. It also lists wholesale `d.layers =` assignments so new ones are reviewed. Today's reads to migrate: 31 lines in 8 files (Engine 4, Viewport 8, ContextMenu 9, Overlay 5, layerOps 2, geometry 1, shortcuts 1, actions 1), plus the 11 own-flag displays in `LayersPanel`.

## 13. Gates and tests

Unit tests with vitest (pure functions, `react-dom/server` static markup for structure and aria, D24: no DOM environment), headless Playwright against the running dev server with `?ids=fixed` for gestures and pixels, screenshots only in the job's own design-notes folder, never in the repo.

| Gate | Statement |
|---|---|
| GRP-01 | `model/groups.ts` exports the section 2.3 API; `Project.groups` optional; `npm run typecheck` clean; `Layer`, `LAYER_KINDS`, `CARD_LAYER_KINDS` unchanged (the equality test passes). |
| GRP-02 | No groups, no change: every zip, demo and test fixture packs and normalises to byte-identical JSON with no `groups` key; `groupIndex` returns the shared `EMPTY_INDEX`; the commit hook returns its input object; a flat card's Layers panel has the same rows, classes and glyphs as today apart from role names, 44 px hit boxes and the 13 px height value. |
| GRP-03 | Render identity: contiguous group then ungroup leaves `layers` order and every layer object `===`, `renderInput` deep-equal, and (ids=fixed) viewport pixels and `exportPng` bytes identical; hide then show restores exact per-piece flags; ungroup of a hidden or locked group bakes them. |
| GRP-04 | Builder untouched: `buildKey` string-identical and zero builds (ensure spy) for group, ungroup, move in or out, rename, lock, hide, collapse. |
| GRP-05 | `Renderer.sceneKey` unchanged by rename, lock, collapse and contiguous group or ungroup; changed by hide or show. |
| GRP-06 | Invariant fuzz: at least 3000 seeded runs of 40 steps of group, ungroup, moveRelative, restack, delete, duplicate, paste, undo, redo; `validateGroups` is null after every step; every op result is a fixpoint of `healGroups`. |
| GRP-07 | Heal: idempotent; same object when valid; fixes stale keys, empty groups (fixpoint), cycles, over-depth, non-contiguous members deterministically; drops an empty set. |
| GRP-08 | `normalizeProject` fuzz: garbage in `json.groups` (wrong type, wrong `v`, duplicate ids, id equal to a layer id, `__proto__` keys, cycles, stale keys, depth 9, empty groups, non-contiguous) never throws, never pollutes `Object.prototype`, and is idempotent. |
| GRP-09 | Effective flags in the engine at depth 3: `renderInput` omits, `hitTest` returns neither hidden nor locked, `setProject` and `whenIdle` build only visible pieces, `exportPng` omits hidden-group pieces (equal to the same pieces hidden individually). |
| GRP-10 | The direct-read scan passes with an empty allowlist after G3. |
| GRP-11 | History: grouped states round-trip through diff and apply (`deepEqualJson`), `validateStepNode` accepts them, `restoreHistory` snapshots equal `normalizeProject(clone)`, saved history and autosave record round trips keep groups, order and selection; `HISTORY_VERSION` unchanged. |
| GRP-12 | One user action = one undo step with the section 4 label (group, ungroup, put in, take out, rename, hide, lock, delete, duplicate, flip, resize, turn); undo then redo restores the project deep-equal incl. groups and the selection; a group move of N members is one coalesced step. |
| GRP-13 | Membership operations never touch layer objects (`===`) and change only `groups`; `project.groups` keeps identity across commits that do not touch it; the heal returns the original object when nothing needed repair. |
| GRP-14 | Transforms bake exactly: rotate, scale, flip, nudge of a group equal the multi-selection result; flip twice is identity within 1e-9; mirrored `layerMatrix` equals the reflection; mirrored glue strokes render the mirror image. |
| GRP-15 | D5: a group scale crossing +-13 % gives one history entry and re-cuts each member once after release; inside the band nothing re-cuts. |
| GRP-16 | Delete group: one undo step; refused with the status line when the group or a member is effectively locked and nothing changes; when M2's recorder exists each piece is reported deleted once, in z order. |
| GRP-17 | Budgets: no groups adds at most 20 microseconds per edit (H2 G7); with 200 pieces in 40 nested groups the index builds in under 0.2 ms, the heal fast path under 20 microseconds, a validity pass under 0.3 ms, grouping or ungrouping 200 layers under 5 ms; a drag frame rebuilds neither the index nor `treeRows`; the list renders under 16 ms with 200 pieces in 20 groups; moving a piece 60 times a second re-renders no row (`sameForRow` kept). |
| GRP-18 | Duplicate and paste: duplicating a middle member keeps the copy in the same group inside the interval; duplicating a whole group makes a new group "X copy" as a block above the original with all ids fresh; pasting a whole group clones structure; a partial group pastes ungrouped; nothing shares a reference with the clipboard. |
| GRP-19 | Nesting: depth over 3 refused with the plain message and no state change; the loader hoists deeper nodes; a group of one is allowed; the last piece leaving removes the group in the same commit. |
| GRP-20 | Selection holds piece ids only after every group operation; `selectionUnits` and `unitFor` cover nested groups and wrapper groups; Select all excludes effectively hidden or locked pieces. |
| GRP-21 | Old and foreign files: a file with no groups opens unchanged; `groups.v` 2 opens ungrouped with the warning; corrupt groups open healed and never throw. |
| GRP-22 | Paper rule: no group property reaches `build/`, `render/`, `cut/`, `glue/`, `fonts/` (source scan); a card with groups renders the same pixels as the same pieces ungrouped with the same visibility. |
| GRP-23 | Hot-file hygiene (git diff of the group waves): `builder.ts`, `render/*`, `build/types.ts`, `render/contracts.ts`, `project/history/*.ts`, `store.ts` zero lines; `types.ts` at most 2; `zip.ts` at most 4; `Engine.ts` at most 8. |
| GRP-24 | Layers tree structure: `role="tree"`, `treeitem`, `aria-level`, `aria-posinset`, `aria-setsize`, `aria-expanded` (groups only), `aria-selected`, one tab stop, Card row outside the tree, names as 6.1 (static markup and the headless accessibility tree); the `controlsA11y` listbox test is rewritten for the tree, not deleted. |
| GRP-25 | Layout: row 50 px; name column at least the 6.3 table at levels 0 to 3, both levels, six themes, 1440x900 and 1024x700; no horizontal overflow; caret, eye, lock, "Group them", "Ungroup" hit boxes at least 44 x 44; all new text at least 13 px. |
| GRP-26 | Collapse never changes `dirty`, `past` or the project; it survives a reload; stale closed ids are pruned. |
| GRP-27 | Keyboard completeness: every pointer action in sections 5 to 8 has a keyboard path; the keys of 6.7 work; focus rules (closing around the focus, delete, group, ungroup) leave focus on a visible row. |
| GRP-28 | `dropPlan` yields the stated destination for every zone and level; a cycle and a 4th level are refused with the status text. |
| GRP-29 | The canvas input matrix of section 5 (click, narrow, double-click, Ctrl, Shift with pointer-up removal, Ctrl+Shift, Alt-drag copy of a group, marquee, right-click). |
| GRP-30 | Picked-group drawing: one box, member outlines at 45 %, tag text, locked and partly locked notes, no tag during a gesture. |
| GRP-31 | A group with a locked member refuses move, nudge, rotate, scale and flip with the plain line and nothing moves; plain multi-picks keep today's behaviour. |
| GRP-32 | Properties group card: composition line, name edit (one `Rename group` step), Ungroup, Group them; every Position edit is one step with its label; locked members disable it. |
| GRP-33 | App look: values of 6.9, computed transforms `none` at God-like, no hit box shrinks at any level. |
| GRP-34 | Strings: every string of section 8 exists exactly; plain words; no ladder names; no blur in any new style. |
| GRP-35 | Every new control id appears in `groupLevels.ts` as basic or detail. |
| GRP-36 | Headless scenarios (`tests/ui/groups.mjs`): S1 group from canvas, list, menu, key; S2 open, close, reload, no dirty; S3 drag into, out, spring-open, auto-scroll, Card row; S4 keyboard-only run; S5 canvas matrix; S6 move, rotate, scale, nudge are one step each; S7 hide and lock cascade, partial marks, ungroup bakes; S8 delete, duplicate, paste; S9 crash restore and file round trip, old flat file; S10 six themes x two sizes x five App looks screenshots; S11 hit boxes, font sizes, name column; S12 reduced motion; S13 the walk-through of section 11 with pixel comparison. |
| GRP-37 | Wave routine after G1, G2 and G3: tsc, vitest, backend tests, the e2e set (crash, roundtrip, screens, historyPanel, history, mixer, groups.mjs), contact gates, blur gate, harness baselines byte-compare, brand and path grep, ledger update. |

## 14. Risks and how they are covered

- Hot files: four Engine.ts reads, one `main.tsx` line, `LayersPanel`, `shortcuts`, `ContextMenu`, `Viewport` are held by other roles in other waves; mitigated by new files first, tiny hunks, three waves placed in free cells, named requests in the holders' task text.
- Interim state between W2 and W3: group eye and lock exist in the panel before `Viewport`'s marquee, snap targets and `Overlay` read them. Waves are local commits and the lead verifies; nothing ships until W3. GRP-10 starts with those files on its pending list.
- Direct `d.layers` writers can break contiguity; the commit heal repairs it (stragglers gathered at the group's topmost member, which may move a piece unexpectedly). The replacements of restack, move, duplicate and paste are group-aware.
- Code that recreates layers with new ids (a style switch, AI re-place) drops membership silently. Audit `styleSwitch`, `styleFollow`, `ai/mat/place` at integration; stale keys are pruned.
- A later module that reads `layer.visible` directly would ignore groups; GRP-10 stops it.
- Grouping non-contiguous pieces changes stacking (and so contact, peel classification and render); it is the only operation that can change a render; status line and undo cover it.
- A wrong fast path in the commit hook (groups identical but ids changed) would skip a needed heal; `sameLayerIds` compares length and ids pairwise; GRP-06 exercises it.
- Panel width: 72 px of name at the deepest nested All row with 44 px buttons; ellipsis and tooltip; the 3-level cap; Simple hides detail.
- The list is about 3 rows tall at 1024x700; closed groups, auto-reveal, Close all groups, the existing splitter and drag auto-scroll are the counter-measures; the default list height is not changed here (question Q13).
- Remapping Ctrl+click and Shift+click changes existing gestures (no users yet, so it is free); the deferral of Shift removal to pointer-up must keep Shift+drag working (GRP-29).
- Baked group transforms: the union box is axis-aligned and recomputed after each gesture, so turning +30 then -30 can leave a small net shift; accepted.
- For-keeps undo (M2): a generic merge that replaces non-layer fields from the undo target takes `groups` from that target; the commit heal keeps it valid; a later group rename may be lost by a For-keeps undo of an earlier step. A three-way `mergeGroups(base, from, to)` is a later improvement if the owner objects.
- Screen readers: tree support is good, but the nested buttons need a manual NVDA and VoiceOver check before sign-off.

## 15. Deliberately not included, and what could come later

Not in this release: a group transform (non-destructive scale or rotation; would need `Group.transform`, effective scale in `buildKey` and the D5 check, matrix composition in `renderInput`, rotated frames); group opacity, blend or "stuck together" glue state; group Height state (only relative raise or lower); isolation mode (double-click goes inside, new pieces join the group, breadcrumb; designed in the UI study, deferred as slice G4 because it needs a creation-path helper across the cutting mat, AI placement and tools); vertical flip; align and distribute (none exist in the app today; they would work per unit through `selectionUnitBoxes`); glue smears that turn and scale with a rotated or scaled group (a glue-owner change; today they only follow by position as in any multi-pick); hover preview polish; group thumbnails beyond the pile; a three-way merge for For-keeps undo; grouping across cards; open or closed state in the file (it could move to an autosave sidecar, not into `Project`); the exported desk scrap for a whole group; a deeper nesting limit (one constant plus a row-width re-measure).

Cut order if time runs short (drop first): group Position numeric fields (Width, Height, X, Y, Turn by) and relative Height; Open all and Close all; Show every piece and Unlock every piece; list right-click menu (the canvas menu and Alt+Shift keys stay); hover outline of the whole unit; level pick by pointer x while dragging; spring-open; pile thumbnails (use the group icon); App look tilts for group rows. Never cut: the heal, normaliser, tests, undo labels, keyboard path, 44 px and 13 px sizes, theme tokens.

## 16. What was checked in the code to settle the disputes

- `buildKey` strips only transform, name, visible, locked, opacity, elevationMm (`builder.ts:61`): a `groupId` layer field would re-cut every member, so membership is a sidecar.
- `Renderer.sceneKey` (`Renderer.ts:822`) compares `rl.layer` identity and a fixed list of project fields, never `groups`.
- `Engine.exportPng` calls `renderInput(this.project)` (`Engine.ts:533`); `workingView` spreads `...p` (`workingView.ts`).
- 31 non-panel read sites of `.visible` or `.locked` in 8 files plus 11 own-flag displays in `LayersPanel` (grep); the analysts counted 25 and 35.
- `store.ts` has no hook seam yet (H2 W1 builds D9's `addCommitHook`, whose `CommitResult` returns `next`); `keepExisting`, `selectedLayers`, `HistoryEntry.selection` and `rewindTo` all key on layer ids, so group ids cannot enter the selection without a `store.ts` hunk.
- `Viewport.tsx`: Alt at pointer-down duplicates (`:338`), `additive` is Shift or Ctrl and only Ctrl removes (`:317-330`), Ctrl during a drag means free move (`:451`), click without drag on a multi-pick narrows (`:655`), double-click picks the piece (`:740`), multi scale and rotate move glue without turning it (`:533-541, :571`), move filters locked pieces silently (`:344`).
- `packProject` writes `JSON.stringify(project)` (`zip.ts:112`), `CURRENT_VERSION` is 1, `version: 1` is a literal in `normalizeProject` and in `Project`.
- Autosave restore uses `setProject` with the stored project (`autosave.ts:821`); `restoreHistory` and `unpackProject` run `normalizeProject`.
- `LayersPanel` rows are `role="option"` with nested buttons in a `listbox` (`:153, :358`); the head has four buttons (`:341-344`); H and L on a focused row already hide and lock (`rowKeyAction`).
- `diff.ts` matches arrays of objects with unique ids by `id` (`:49, :102`) and forbids `__proto__` keys (`:72`).
