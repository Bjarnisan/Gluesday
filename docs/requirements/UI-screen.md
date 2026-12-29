## User interface (UI)

The app's own look and feel: a physical paper UI, animations, themes, slider direction and naming, and usability. 121 requirements (56 met, 35 partly met, 3 in progress, 11 designed, 8 standing rules, 7 superseded, 1 built).

**UI-01 · Whole UI in cut-out paper style** — *Partly met* (owner: build order: L1-L3, UI design) · user

- The whole user interface, menus included, has the same cut-out paper styling as the cards.
- Source: U001, 17 Dec.
- Check: Menus, panels and controls look like cut paper, not like a stock app theme.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`.  Missing: the cutting mat, crash notes and lightbox draw their own buttons; History has one native checkbox.
- Note: Extended by U019 (physically made UI).
- Update 21 Dec round 5: panel titles are now torn strips of chip paper with a 1 px paper-edge shadow, and the active right-panel tab has a strip of tape across its top (`ui/kit/kit.css`, section "paper strips and tape tab"; pure CSS, no layout change, no motion). Per-theme: chip/chip-ink tokens, contrast >= 4.5:1 in all six themes pinned by `ui/kit/paperStrip.test.ts`. seen: yes (21 Dec round 5: Layers title strip and the red Layers tab with tape in Kraft and Midnight). Not seen: the other four themes, other panels' titles. Still missing: native select popup, per-element random strip shape (CSS cannot hash; only two fixed shapes by even/odd panel).
- Update 21 Dec round 5 (strips part 2): section titles inside panels (Photo cut-out, Photo colour, Cut, Glue ...), the toolbar flyout and the group card all use `.pk-panel-title`, so they already carried the strip; section titles now get a lighter, tighter one (`.pp-section .pk-panel-title` in `ui/kit/kit.css`: insets -1/-4/-2/-6 px, edge shadow 0.22 vs 0.4, own tear shape; contrast pinned for all six themes in `paperStrip.test.ts`). Also fixed: newsprint "History" tab ran off the right edge (`ui/panels/panels.css`). seen: yes (21 Dec round 5, headless 1440x900 `looks9`: Layers title and Properties section titles with a piece selected, in Construction, Newsprint, Holiday and Corkboard; all titles readable, none clipped, strips do not cover controls). Not seen: flyout and group card in these themes, Kraft/Midnight/other section titles after this change.

**UI-02 · UI looks physically made** — *Partly met* (owner: build order: L1-L3, UI design) · user

- The user interface looks physically made.
- Source: U019, 18 Dec.
- Check: Panels and controls look like real paper and card, with real shadows and edges.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`.  Missing: the same surfaces as UI-01 keep their own controls.

**UI-03 · Buttons look like paper pieces** — *Partly met* (owner: build order: L1-L3, UI design) · user

- All UI buttons look like real physical pieces of paper.
- Source: U019, 18 Dec. The user wrote 'pises': pieces.
- Check: Every button is drawn as a paper piece with an edge, thickness and shadow.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`.  Missing: the cutting mat, crash notes and lightbox draw their own buttons.

**UI-04 · Every control drawn as cut paper** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Every UI control (buttons, chips, tabs, fields, badges, toggles, sliders, tooltips, menus, dialogs, toasts, panels) is drawn as a cut piece of paper with a visible cut edge, a little thickness on its lower-right side, a paper texture and a shadow.
- Source: Deduced from U001 (17 Dec); U019 (18 Dec); UI design (physical paper UI) §0, §2 (design notes, not in repo): Concrete form of 'all UI buttons should look like real physical pieces of paper'.
- Check: Kit gallery snapshots (6 themes × craft levels) show paper edges, thickness and shadow on every control.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`.  Missing: the cutting mat, crash notes and lightbox draw their own controls.
- Note: Owner: UI design (build order L1-L3).

**UI-05 · Hover lifts, press flattens the paper** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Hovering a control lifts its paper toward the viewer (shadow grows, 100 ms in, 140 ms out, never stepped) and pressing presses it flat (60 ms down, 140 ms up); selected controls are a different paper glued on with a tick.
- Source: Deduced from U019 (18 Dec); UI design §2.4: Physical feedback for paper buttons.
- Check: Interaction snapshots of hover, press and selected states.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`. 

**UI-06 · Control boxes never move** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- A control's box (its hit target and label) never moves, transforms or is filtered in any state or at any craft level; only the paper layer behind it moves.
- Source: Deduced from U019 (18 Dec); UI design §2.1 D1, §8 gate H1: Hover used to move the button box 1.5-5 px, making the pointer flicker at the edge.
- Check: Gate H1: control boxes identical within ±0.5 px at every craft level and state; source scan T5: no transform/filter on control boxes.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`.  Missing: some card classes still move on hover (.cm-print, .pk-style-card, .pp-preset, .pp-card, .pp-mood-item, .pp-cat-row, .pp-lib-tab).

**UI-07 · Labels barely move** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Label text never moves more than ±1 px across craft levels and states, and the paper under a label never moves more than 4.5 px.
- Source: Deduced from U019 (18 Dec); UI design §2.1, §8 gate H2: The UI must stay readable and stable at every skill.
- Check: Gate H2 rect measurements; contract checks every control size at every craft level.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`.  Missing: the hover moves of UI-06 shift labels by more than 1 px.

**UI-08 · Paper tilt and offset caps** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Paper tilt is capped per control size (≤ 4° for tiny controls down to 0.66° for wide ones), label tilt at 0.6° (hard cap 1°), paper offset at 1.5 px, chip edge amplitude at 5 px, scissor snip depth at 1.6 px and panel offset at 2.5 px.
- Source: Deduced from U019 (18 Dec); UI design §2.1, §5.5 CRAFT_LIMITS: Keeps the low-skill UI usable.
- Check: `craft.test.ts`: knobs capped.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`.  Missing: large panels ignore --pk-rough.

**UI-09 · Paper thickness constant in pixels** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Paper thickness, shadow and edge features of UI controls stay a constant size in CSS px whatever the control's size.
- Source: Deduced from U026 (18 Dec); UI design §2.2; UI design context ADDED NOTE scale: Physical features keep their physical size, as with card pieces.
- Check: Paper classes define thickness in px; large and small buttons show the same edge size.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`. 

**UI-10 · Desk text sits on paper slips** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Text that sits directly on the desk (e.g. status texts) is always placed on a paper slip.
- Source: Deduced from U019 (18 Dec); UI design §2.6: Paper everywhere, and cork desk text failed contrast.
- Check: Flat-sweep review: no text directly on desk texture.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`.  Missing: status bar, footnote and library slips are paper; not every screen has been swept.

**UI-11 · Paper listbox replaces the native select** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- The native select popup is replaced by a paper listbox with full keyboard parity (open with Alt+Down/Enter/Space, arrows, Home/End, type-ahead, Esc, Tab commits); the OS colour picker, scrollbars and file dialogs stay native.
- Source: Deduced from U019 (18 Dec); UI design §2.5, §2.8: Paper everywhere the app can draw it.
- Check: Interaction test I5.
- Note: seen: yes (21 Dec round 7, looks17, built app 8765, construction + newsprint): the Look (Print), New card (Card paper, New cards start in), Cutting mat (Printed on), Style (Picture printed on the card, Card paper, Card edge) and Render (Add a light) dropdowns all open inside the viewport (flipped above when low), the 16-row list scrolls, a pick works, Esc closes only the list, the exit fade keeps the list in the DOM for a moment, ArrowUp/Down/Home/End/Tab/Enter do not nudge the piece. FIXED 21 Dec: ArrowLeft/Right (open list and focused closed button) nudged the selected piece; PaperSelect.tsx now stops them. Not opened: the capture-mode selects (Light, Backdrop, Palette, Lying on) inside the Camera section; same component.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`.  Missing: row height per level.

**UI-12 · Layer rows as paper slips** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Layer rows become keyboard-reachable paper slips in a multi-select listbox (arrows, Shift, Ctrl, Space).
- Source: Deduced from U001 (17 Dec); U019 (18 Dec); UI design §2.6: Layer rows were translucent rectangles not reachable by keyboard.
- Check: Interaction test I5 layer list listbox.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`. Layer rows are paper slips in a multi-select listbox (`LayersPanel.tsx`).

**UI-13 · Accessible cut-paper switch** — *Met* (owner: none) · deduced

- The kit gains a cut-paper Switch control (a slot cut in card with a sliding paper tab, accent tint when on) that is accessible: role=switch, aria-checked, visible label, focus ring, Space/Enter toggle, and no motion under prefers-reduced-motion.
- Source: Deduced from U019 (18 Dec); U039 (18 Dec); render defaults design §D Kit Switch: The render toggle needs a switch in the physical-paper kit style.
- Check: `Switch.test.tsx` markup checks; KitGallery entry.
- Evidence: `app/src/ui/kit/Switch.tsx:34-56` is a native `<button type=button role=switch aria-checked>` with a visible label, optional aria-label and aria-keyshortcuts (Space and Enter toggle by native activation); `app/src/ui/kit/switch.css:60-61` tints the track with the accent when on, `:104` is the focus-visible ring, `:112-115` removes the transitions under prefers-reduced-motion; the slot and sliding paper tab are drawn in the same file. `app/src/ui/kit/Switch.test.tsx` (7 tests: role, aria-checked, label in name, shortcut, disabled, click toggles, kit index export) passes; the KitGallery entry is `app/src/ui/kit/KitGallery.tsx` (Render, Small, Disabled).
- Note: Checked 18 Dec: Motion and focus-ring styling are CSS only; there is no DOM test (no jsdom). On is to the right as on any switch, not a messy-to-neat control.

**UI-14 · Ticket-strip segmented control** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Small tab-like choices (e.g. the Dry fit / Stuck down / For keeps mode chip) use a 'ticket strip' segmented control whose segments fold only at the perforation and whose active ticket is pressed flat.
- Source: Deduced from U016 (18 Dec); UI design §2.5, §13: Physical metaphor for segmented choices.
- Check: Segmented component in the kit gallery.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`.  Missing: TicketStrip is used only in the kit gallery; the status bar mode switch has the same look but no arrow keys (`ModeSwitch.tsx`).

**UI-15 · Toasts peel off, never crumple** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Toasts are dismissed by peeling, never crumpling; crumpling is reserved for deleting pieces.
- Source: Deduced from U019 (18 Dec); UI design §12 Q9, §13: Keeps the delete language distinct.
- Check: Toast exit animation review.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/{paper.css,paperCraft.ts,surfaces.css,ticket.css,TicketStrip.tsx}`; `paper.test.ts`, `craft.test.ts`, `ticketStrip.test.tsx`; browser gate `tests/ui/paper.mjs`. pk-peel-off in surfaces.css.

**UI-16 · Choice of UI themes** — *Met* · user

- The user can choose between several UI styles (themes).
- Source: U001, 17 Dec.
- Check: A setting switches the UI between at least two paper-craft styles.
- Evidence: `app/src/ui/theme/themes.ts` (six themes); `app/src/state/store.ts:111`.

**UI-17 · Six UI themes, kraft by default** — *Met* · deduced

- Six UI themes ship: kraft, construction, newsprint, holiday, midnight and corkboard, with kraft as the default.
- Source: Deduced from work log 1 §3; work log 2 §3: U001: 'UI can have different styles to choose between'.
- Check: Theme menu lists six themes; a fresh profile starts in kraft.
- Evidence: `app/src/ui/theme/themes.ts` (kraft, construction, newsprint, holiday, midnight, corkboard); `app/src/state/store.ts:111` (default 'kraft').

**UI-18 · Each theme has its own craft** — *Met* · deduced

- Each of the six UI themes has its own paper craft: kraft (cut, masking tape), construction (cut, clear tape), newsprint (cut/torn, clear tape, toner speckle), holiday (deckle edges, washi), midnight (torn, silver tape), corkboard (push pins instead of tape).
- Source: Deduced from U001 (17 Dec); UI design §2.7: 'UI can have different styles to choose between as well.'
- Check: Snapshots in all six themes.
- Evidence: `app/src/ui/theme/themes.ts:118-120` kraft, :170-172 construction, :221-223 newsprint, :271-273 holiday, :321-323 midnight, :372-374 corkboard.

**UI-19 · The UI theme persists** — *Met* · deduced

- The chosen UI theme persists between sessions.
- Source: Deduced from work log 1 §3 (localStorage ui-theme): Basic usability.
- Check: Switch theme, reload: the theme is kept.
- Evidence: `app/src/state/store.ts:174` (initialTheme reads localStorage 'ui-theme'), :288 (setItem). Pinned 20 Dec by `state/__tests__/themePersist.test.ts` (default kraft; switch stores it; a fresh module load starts on it). UI-side pin 20 Dec: `app/src/ui/theme/__tests__/uiThemePersist.test.ts` (`setUiTheme` stores `ui-theme`; a fresh load starts on it; an unknown id falls back to a known theme).

**UI-20 · Logo legible in every theme** — *Met* · deduced

- The Gluesday logo reads correctly in every UI theme (no letter misreads, e.g. 'l' as '1').
- Source: Deduced from work log 4 §3-4 (logo seed 186): The first logo seed read as 'G1uesday' in newsprint.
- Check: Screenshot grid of the logo in all six themes.
- Evidence: `app/src/ui/kit/index.tsx:685-693` (APP_NAME, APP_LOGO_SEED 186 chosen for legibility).

**UI-21 · Desk follows the theme without a table** — *Met* · deduced

- When the card's own table is hidden, the desk under the card follows the UI theme: kraft and construction show a cutting mat, newsprint none, holiday linen, midnight felt, corkboard a kraft desk.
- Source: Deduced from work log 3 §5 item (b); work log 4 §3: Round-2 reviewer finding; keeps the workspace consistent with the theme.
- Check: Switch themes with the table off: the desk surface changes accordingly.
- Evidence: `app/src/ui/viewport/Viewport.tsx:844-853` (VIEWPORT_DESK per theme); `app/src/render/Renderer.ts:625`.

**UI-22 · UI look preferences stored locally** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- UI look preferences are stored locally with a version field and one normalising entry point, and nothing about the UI look is saved in card files or autosave records.
- Source: Deduced from U022 (18 Dec); UI design §5.1, Compatibility to add later: Migration seam for later; the UI look is derived, not card data.
- Check: normalizeUiLookPrefs tests (defaults, clamps, unknown version).
- Evidence: `app/src/state/store.ts:111,223` (theme kept in localStorage 'ui-theme', not in card files). Audit 20 Dec: the Simple/All level pref is versioned with one normalising entry point (`ui/level/levelPrefs.ts` `normalizeLevelPrefs`, `LEVEL_PREFS_VERSION`, `levelPrefs.test.ts`), but the look prefs (theme, motion) are not: no `normalizeUiLookPrefs` exists. Missing: version field and single normaliser for the look prefs.

**UI-23 · Quick tab-change animation** — *Partly met* (owner: build order: L1-L3, UI design) · user

- Changing tabs plays a quick animation.
- Source: U019, 18 Dec.
- Check: Switching tabs plays a short paper-like transition (well under half a second) that does not slow down work.
- Evidence: build plan (design notes, not in repo) L1-L3; `app/src/ui/panels/panels.css` (`rp-slide-in`, 180 ms, transform+opacity, off under prefers-reduced-motion), `app/src/ui/kit/paperMotion.test.ts`. Partly built (seen: no): the new pane slides in; no exit animation, no skill-dependent feel, not yet viewed in a recording.

**UI-24 · Tabs as index dividers** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- The right panel is a box of index dividers: each tab is a divider card with a flag at a fixed position; clicking a flag pulls that divider forward over the others in about 200 ms (≤ 250 ms), animating only transform and opacity.
- Source: Deduced from U019 (18 Dec); UI design §3.1, §3.3: Concrete form of 'changing tabs should have a quick animation'.
- Check: Gate M1 tab swap ≤ 250 ms; V3 frozen-frame snapshots.
- Evidence: `app/src/ui/kit/kit.css` (`.pk-tab` transform+filter transition from the shared `--pk-motion-*` tokens, off under Less motion), `app/src/ui/panels/RightPanel.tsx`, `app/src/ui/kit/tabMotion.test.ts`. Partly built (seen: no): flags drop/rise by transform and the pane slides in over 180 ms; not a literal pull-forward divider stack, no frozen-frame snapshots.

**UI-25 · Tab animation feel by skill** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Tab changes animate quickly as paper (about 180-260 ms: the old tab drops 2-4 px and its shadow shrinks, the new tab rises 4-6 px), stepped and wobbly at low skill and smoothly eased at high skill; a paper button presses down in under 100 ms.
- Source: Deduced from U019 (18 Dec); `references/24-paper-motion-and-ui/NOTES.md` §5 motion cue table: U019 asks for a quick tab animation and a UI that looks more professional at higher skill.
- Check: Measure tab and button timings in a recording at each skill level.
- Evidence: `app/src/ui/kit/kit.css` tokens `--pk-motion-in` 180 ms, `--pk-motion-out` 140 ms, `--pk-motion-press` 80 ms; `tabMotion.test.ts`. Partly built (seen: no): timings and press speed done and tested; the skill-dependent feel (stepped/wobbly vs eased), the 2-6 px offsets with shadow shrink and a recording at each level are not built.
- Note: Starting values; the UI design sets the final timings.

**UI-26 · Tab flags never move** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Tab flags sit in five fixed slots and never change width or position when the active tab changes.
- Source: Deduced from U019 (18 Dec); UI design §3.1 D9, §8 gate H4: The tab row reflowed 25 px on every switch.
- Check: Gate H4: flag rects identical across tab changes.
- Evidence: `app/src/ui/panels/panels.css` (`.rp-tabs .pk-tab { flex: 1 1 0 }`, equal fixed slots so the hidden-icon change no longer resizes flags), `tabMotion.test.ts` (source check). Built (seen: no); gate H4 rect comparison not run.

**UI-27 · Prewarmed tabs open fast** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Switching to a prewarmed tab shows its first frame within 50 ms, keeps later frames ≤ 25 ms and stays at ≥ 55 fps; right-panel panes stay mounted and are prewarmed in idle time.
- Source: Deduced from U019 (18 Dec); UI design §3.2, §8 gate P1: Render tab took 170 ms to mount on first visit.
- Check: Gate P1 trace for all 20 tab pairs.
- Evidence: `app/src/ui/panels/RightPanel.tsx` (22 Dec): each pane mounts on first visit and stays mounted inside React 19 `<Activity mode="hidden">` (display none, state kept, effects and listeners cleaned up while hidden, re-renders deferred to low priority, so hidden panes run no listeners or per-frame work; no pane has its own rAF loop, the cutting mat is not in a pane); after the first paint (`requestAnimationFrame`) one pane at a time is mounted from `requestIdleCallback(…, { timeout: 2000 })` (fallback `setTimeout` 200 ms), postponed while a pointer is down (drag). Pure `nextToWarm` in `kit/tabSwap.ts`; `tabMotion.test.ts` (source and logic checks). Built (seen: yes (21 Dec round 5, headless Edge on the built app: all six panes are in the DOM within 1.5 s of load, hidden ones `display: none`; a second visit to any tab shows its first frame at once with 17 ms frames and no console errors; hidden History pane shows no hover preview and none is left after switching away). round 5 found the Render pane hitching on its first reveal even after 12 s idle (Style about 65 ms)). CAUSE found and FIXED (22 Dec round 6, seen: yes, headless Edge trace of the built app after 12 s idle): a pane first mounted hidden (`display: none`) measures every `PaperSheet` as 0 x 0 (no outline drawn), so the first reveal re-measured and re-drew each sheet one after the other (a forced layout per sheet: 13 style/layout passes, ~50 ms of `offsetWidth` alone, click to second frame 61-73 ms on the built app, 95-105 ms on the dev server). Now the idle prewarm mounts the pane SHOWN for one synchronous commit (`flushSync` in `RightPanel.tsx`: `warming` state keeps the `<Activity>` visible) so the sheets measure for real, then hides it again in the same task (no paint between, no focus change since the pane was never focused): all sheets already carry their outline while hidden (Render 6 of 6, Style 3 of 3; was 0 of 6) and the first reveal measures 28-34 ms click to second frame on the built app (3 runs; trace: 3 layout passes, 3 ms layout, 20 ms microtask), Style 19-21, Assets 14-17 (one run 56), Refs 6-17, History 19-22 (a 2-frame floor in headless is about 17-33 ms); the Render and Style panes were looked at after the change and are unchanged (paper edges, presets, swatches). A `content-visibility: auto` on the Render sections was tried first and gave no gain (reverted). Cost moved: each pane's mount plus layout now runs once as one idle-time task (a 54 ms long task was seen once in a 12 s idle window), not on the click; a pointer down still postpones it. `tabMotion.test.ts` source checks updated for the warming mode. tests/ui/firstcard.mjs 74/74 on 5173 after the change, tsc clean, full vitest 3791 passed. Not verified: the full P1 trace for all 20 tab pairs, a mid-range or low-end machine (the first reveal is ~2x the floor here), a real display with a scrollbar (a sheet whose width differs by a scrollbar re-measures once at the first reveal); hidden panes still re-render at low priority on store changes; History now reads past/future/historyLeft/project through `usePaneStore` (`ui/panels/paneActive.ts`, `PaneActiveContext` provided per pane by RightPanel), which returns the last value while hidden so those subscriptions never re-render the hidden pane (selector-level edit only; hover/preview logic untouched; `paneActive.test.tsx`, source and logic level; saved lag not measured in a browser). RenderPanel (ScenePanel) not changed. Seen: no.

**UI-28 · Panes keep their scroll position** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Each right-panel pane keeps its scroll position when you switch away and back.
- Source: Deduced from UI design §3.2: Persistent panes should feel like real pages.
- Check: Interaction test I2.
- Evidence: `app/src/ui/panels/RightPanel.tsx` (scrollTop saved per tab on switch, restored in a layout effect), `tabMotion.test.ts` (source check). Built as save/restore (seen: no); panes are still remounted, so inner state other than the right-panel scroll is not kept; test I2 not run.

**UI-29 · Tab selection immediate for keyboard** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Tab selection updates immediately for keyboard and screen-reader users; the outgoing pane is inert from the start of the swap, and focus inside it moves to the new tab flag.
- Source: Deduced from UI design §3.2, §3.4: Animation must not delay or confuse focus.
- Check: I1 checks no inert left on the front pane and focus on the active flag.
- Evidence: `RightPanel.tsx` (`changeTab` sets the store synchronously, no animation delay; the old pane unmounts at once so it cannot hold focus; arrow keys move focus to the new flag in `kit/index.tsx` `Tabs`), `tabMotion.test.ts` (source check). Built (seen: no); test I1 not run.

**UI-30 · Rapid tab switching behaves** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Rapid tab switching behaves sensibly: a new switch during a swap finishes the running one first, clicking back before 60 % of a swap reverses it, switches less than 90 ms apart snap without animation, and at most two pages are ever visible.
- Source: Deduced from UI design §3.5: Quick animations must never queue or lag behind input.
- Check: Interaction test I1 (five flags in 300 ms).
- Evidence: `app/src/ui/kit/tabSwap.ts` (`registerSwap`: switches < 90 ms apart snap), `RightPanel.tsx` (`data-motion`), `tabMotion.test.ts` (unit test of the 90 ms rule; hidden panes are `display: none` so at most one page visible). Also built (seen: yes (21 Dec round 5, per-frame sampling: a tab to the right enters from x+6 px, a tab to the left from x-16 px, both settle at 0 over ~140 ms; `data-dir` fwd/back), 22 Dec): going to a tab to the left plays the mirrored slide (`swapDirection` in `tabSwap.ts`, `data-dir` on `.rp-body`, `rp-slide-in-back` keyframes on the same tokens, off under Less motion). Partly built (seen: no): snap rule, single visible pane and direction are done; reverse-before-60 % and finish-the-running-swap are still not built: panes have no exit animation (they unmount at once), so there is nothing to reverse; I1 not run.

**UI-31 · Paper enter and exit for overlays** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Every overlay has a paper-physical enter and exit animation: menus are torn off a notepad and slapped down, submenus slide from under the sheet, dialogs drop onto the desk and get taped, tooltips are sticky notes, toasts are slips stuck on and peeled off, sections fold away.
- Source: Deduced from U019 (18 Dec); UI design §4.2 motion table: One motion language for the physical UI; there were no exit animations before.
- Check: Motion table in code; snapshots of overlays in and out.
- Evidence: build plan (design notes, not in repo) L1-L3; dialogs/backdrop/tooltip/popover animate in <= 240 ms in kit.css (`pk-drop`, `pk-fade`, `pk-pop`, `pk-tip`), AI sticky notes in `ai.css` (`cm-note-in`, 160 ms), all off under prefers-reduced-motion; paperMotion.test.ts (seen: no). Exit built for the shared `Dialog` frame only (seen: yes, 21 Dec round 3, sampled per frame over ~140 ms: Dialog via Esc, menu, toast and confirm all fade 1 -> ~0.08 with inert, aria-hidden and pointer-events none from the first frame; the New card Cancel footer button still closes at once, as noted below; 21 Dec round 4, sampled again: Cancel, Export Done, About and the Cutting mat (Esc, with a photo open) all fade 1 -> 0 over ~140 ms and stay hidden until unmounted. A flash back to full opacity for ~130 ms at the end of a sheet-own close, and the mat losing its picture args during the exit, were fixed in `kit/index.tsx` and `ai/CuttingMat.tsx`): `kit/useExit.ts` (`useExit`, `scheduleExit`, `setClosing`), `kit.css` `pk-fade-out`/`pk-lift` on the out token (140 ms), Less motion off; Esc, backdrop and the X button play it. Dialogs closed by their own footer buttons still unmount at once. `exit.test.ts` (fake timers, source checks). Also built (seen: no): menu bar drop-downs (`MenuBar.tsx` TopMenu) and the right-click menu (`ContextMenu.tsx`) via `NotepadMenu` `closing` prop + `.pk-menu[data-state=closing]` in menus.css (Esc, outside click, wheel, selection: the item action runs first, then the exit); colour popover (`ColorSwatch`), tooltip layer (`TooltipLayer.tsx`), toasts (`overlays.tsx` ToastItem timer/button, `pp-toast-out`); exit tests in `exit.test.ts` (source wiring + fake-timer order). Also built (seen: no): store-driven overlays in `overlays.tsx` (confirm, prompt, restore note, toasts incl. one taken away early by its returned cancel function) and the crash/log-ask/step-picker notes in `diag/DiagHost.tsx`: `useExitList(items, keyOf)` in `kit/useExit.ts` keeps an exiting copy of a removed entry rendered with closing=true for EXIT_MS (`nextExiting`/`mergeExiting` are the testable logic), then drops it; the answer or action runs first (the entry leaves the store at once, the promise resolves), `Dialog` takes `closing` and `onCloseStart`, `.pp-restore`/`.dg-scrim`/`.dg-corner` `[data-state=closing]` CSS on the out token with Less motion off; tests in `exit.test.ts` (fake timers + source checks; two old source checks were changed, with comments). The MoreSettings chip is an inline expander (its rows are not an overlay) and the only other popover is the colour popover, so no further chip menu exists to adopt it; HistoryPreviewPopover (hover preview) and sections were not changed. Not seen in a browser; the hook itself (React state/timer wiring) has no DOM test, only its pure logic. Layers panel delete (`LayersPanel.tsx` `lp-ghost` row, `layersTree.css`, `lp-row-out`; seen: yes (21 Dec round 5, headless Edge, per-frame sampling after the trash button on the Bauble row): the store drops the layer at once (7 -> 6), the ghost shows only the name (no thumbnail or chips), opacity 1 -> 0.26 and height 50 -> 13 px over ~140 ms with the rows below sliding up in step, no flicker, and Ctrl+Z brings the row back with no ghost left. Flaw seen then: the ghost was removed while still at ~13 px / 26 % opacity (the 140 ms removal timer starts at the commit, the animation a frame or two later), so the list popped up by ~13 px at the very end. FIXED 22 Dec round 6 (seen: yes, dev server, per-frame sampling of the list height after selecting a row and pressing Delete): `useExitList(rows, key, EXIT_MS + 120)` keeps the copy past the animation, which ends at height 0 / opacity 0 (fill both), so it is removed invisibly: list height 374 -> 321 px in steps (369, 359, 352, 344, 335, 325) with the ghost at 0 px / 0 opacity for ~120 ms and no jump on removal; the ghost's name now starts where a normal row's name does (75 px, 102 px on a card with groups; looked at with the animation paused at 70 ms: "Bauble" lines up with the names above and below; it still has no thumbnail or chips). `layerRowExit.test.ts` updated.

**UI-32 · Animation durations same at every craft** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- UI animation durations are the same at every craft level (only easing, stepping, overshoot and wobble change), with every 'in' animation ≤ 260 ms and every 'out' ≤ 180 ms.
- Source: Deduced from U019 (18 Dec); UI design §4.2, §8 gates M2-M3: Quick, never sluggish, at every skill.
- Check: `craft.test.ts` motion table limits.
- Evidence: `kit.css` `--pk-motion-*` token set (in 180 ms, out 140 ms, press 80 ms); no per-craft selector alters a duration (checked in `tabMotion.test.ts`). Partly built (seen: no): holds for tab/pane motion; `kit/craft.test.ts` now holds the motion table limits, the no-craft-selector rule and exits-use-the-out-token; overlay exits are built for Dialog, menus, colour popover, tooltip, toasts, confirm/prompt/restore notes and crash notes (all on the out token, seen: no); not yet for sections.

**UI-33 · Closing overlays are inert** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- An overlay that is closing is inert and returns focus at once; re-opening it during its exit reverses the exit.
- Source: Deduced from UI design §4.1: Exit animations must not trap focus or input.
- Check: Interaction test I7.
- Evidence: `kit/index.tsx` `Dialog` (closing sets inert, aria-hidden, data-state=closing and `pointer-events: none` via kit.css, and focus returns to the opener when closing starts), `useExit` cancels the exit on re-open; `exit.test.ts`. Partly built (seen: no): shared Dialog, menu bar and context menus, colour popover, tooltip, toasts, confirm/prompt/restore notes and crash notes (all inert via setClosing; store-driven ones through `useExitList` exiting copies, and a copy that returns during its exit stops exiting; focus back to the opener/title by NotepadMenu); re-opening a menu or popover during its exit cancels it (useExit); the Dialog itself has no re-open path (parents unmount it), so reversal exists only in the hook; I7 not run.

**UI-34 · Skill-change UI animation looks good** — *Partly met* (owner: build order: L1-L3, UI design) · user

- The animation between UI skill looks looks good.
- Source: U019, 18 Dec.
- Check: Changing skill animates the UI change smoothly, with no flicker or jumps.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- 27 Dec 2026: Still so: only the pointers read --craft-* (ui/viewport/viewport.css). The task faders do not change the app's look; only Skill does. Not tried in a browser today.

**UI-35 · Skill change as a paper wave** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Changing skill animates the UI as a wave: each piece lifts, is re-cut in a few snips (scissors going down, knife going up), straightens and settles; tape is peeled off or pressed on; big sheets get a snip-sweep to their new outline; the pointer changes once at the midpoint.
- Source: Deduced from U019 (18 Dec); UI design §6.1: 'Work on the animation for changing between those to look good.'
- Check: Craft wave screen recording and V-snapshots.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- 27 Dec 2026: Still so (see UI-34).

**UI-36 · Skill wave duration** — *Met* (owner: build order: L1-L3, UI design) · deduced

- A skill-change wave lasts clamp(220 + 520 × |change|, 220, 700) ms and spreads out from where the change was made (the released fader or clicked chip).
- Source: Deduced from U019 (18 Dec); UI design §6.2; contact design §7 hint: Bigger skill changes take a little longer; origin ties cause and effect.
- Check: `craft.test.ts` planner duration checks.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`. 
- Note: Reduced-motion handling belongs to the UI design.

**UI-37 · Skill change events throttled** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Skill change events are throttled and timed for animation: drag events at most one per 50 ms with no geometry change, one release event whose transition starts 150 ms after pointer-up and never moves the focused control, animated changes for stops, presets, resets, style, new card, undo and redo, and a snap on load.
- Source: Deduced from contact design §7 events; contact design §11.4 M6: Serves U019 ('work on the animation for changing between those to look good').
- Check: Gate M6 `makerSignal.test.ts`.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`. 

**UI-38 · Only looks follow during a drag** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- While the skill fader is being dragged, only non-geometric looks follow live (ink mottle, handling marks, shadow unevenness, rest lift; at most 20 updates per second); edges, tape, outlines and the pointer change once on release.
- Source: Deduced from UI design §6.4: Live feedback without constant re-cutting.
- Check: Drag the master fader: no geometry change until release.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- 27 Dec 2026: Still so (see UI-34).

**UI-39 · Waves never stack** — *Met* (owner: build order: L1-L3, UI design) · deduced

- A new skill change during a running wave never stacks animations: pieces jump to the running wave's end and one new wave starts from there.
- Source: Deduced from UI design §6.5: Nothing accumulates; at most one wave.
- Check: Interrupted-wave traces.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`. 

**UI-40 · Opening a card applies craft instantly** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Opening a card applies its UI craft instantly (no wave).
- Source: Deduced from UI design §6.6: Loading is not a change the user made.
- Check: Open a card at a different skill: UI snaps.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`. 

**UI-41 · Less motion setting** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- One 'Less motion' app setting, also on when the system prefers reduced motion, turns every UI animation into an instant change or a fade of at most 90-100 ms (tabs, menus, context menu, dialogs, toasts, notes, pulses, craft changes); end states never depend on motion.
- Source: Deduced from UI design §4.3, §3.7, §6.6; UI design context Rules (accessibility); render defaults design §D Motion; `references/24-paper-motion-and-ui/NOTES.md` §5 (reduced motion); uidesign brief, accessibility (design notes, not in repo): Menus, toasts and pulses ignored reduced motion before.
- Check: Interaction test I4: no animation longer than 100 ms with reduced motion.
- Evidence: `app/src/ui/kit/kit.css:1149` (prefers-reduced-motion respected). Missing: No in-app 'Less motion' setting.
- Note: Also stated in the UI design.

**UI-42 · Visible keyboard focus** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Keyboard focus shows as a contrasting double paper mat behind the control, with at least 3:1 contrast against every surface in all six themes.
- Source: Deduced from UI design §2.4 D10, §8 gate A2: Theme focus colours alone reached only 1.06-3.0:1 on their worst surface.
- Check: `contrast.test.ts` focus ring per surface; V6 snapshots.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Focus stitches on the paper ring (`ui/kit/paper.css`; `paper.test.ts` checks 3:1 in the six themes). Missing: some surfaces draw their own outline only (glitter, desk, diagnostics and crash screens).

**UI-43 · Disabled controls stay readable** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Disabled controls look like faded, unglued paper with labels still at ≥ 3:1 contrast (no opacity on the label).
- Source: Deduced from UI design §2.4, §8 gate A3: Accessible disabled state in the paper language.
- Check: Source scan T6; contrast test.
- Evidence: build plan (design notes, not in repo) L1-L3. No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

**UI-44 · Forced-colours mode** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Under forced-colours (high contrast) mode the paper layers are hidden and system outlines and system cursors are used.
- Source: Deduced from UI design §2.4, §7.7: Respect OS high-contrast settings.
- Check: Playwright forced-colors emulation I6.
- Evidence: build plan (design notes, not in repo) L1-L3. Missing: No forced-colors CSS today.

**UI-45 · Label contrast of 4.5:1** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Every label pair has at least 4.5:1 contrast in all six themes, even at the worst-case marker ink mottle of low craft; labels on accent and danger papers are never mottled.
- Source: Deduced from UI design §8 gate A1, contrast fixes: Skill-driven messy lettering must not break readability.
- Check: `contrast.test.ts` across themes and craft.
- Evidence: build plan (design notes, not in repo) L1-L3. No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- Note: Includes fixes: darker kraft soft ink, midnight key tags, corkboard desk text moved onto slips.

**UI-46 · Hit targets at least 24 px** — *Designed* (owner: build order: L1-L3, UI design) · deduced

- Every migrated control has a hit target of at least 24 × 24 CSS px.
- Source: Deduced from UI design §5.5: WCAG 2.5.8 target size.
- Check: Playwright rect measurement.
- Evidence: build plan (design notes, not in repo) L1-L3. No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

**UI-47 · Warm-up overlay while compiling** — *Partly met* · deduced

- While shaders compile, the app shows a warm-up overlay or status instead of a frozen or blank canvas.
- Source: Deduced from work log 2 §7 (round 2 ui: warm-up overlay): First launch compile takes seconds.
- Check: Cold launch screenshot shows the warm-up indicator.
- Evidence: `app/src/ui/viewport/EngineStatus.tsx:3,85-104` (warm-up overlay). Missing: audit 20 Dec: built, not seen in a recorded browser check of its own; unit test added 20 Dec (`app/src/ui/viewport/__tests__/engineStatus.test.tsx`: shown with title, text, spinner and `role=status` while warming; gone when ready; not shown for a build alone); `app/tests/diag/crash.mjs` also waits for the warm-up card. Still missing: a recorded cold-launch screenshot.

**UI-49 · Keep control names when flipping** — *Met* · user

- Keep each control's own name (e.g. Wonkiness) and only flip its direction; do not rename controls to 'Neatness' and similar.
- Source: U043, 18 Dec (also: standing-rules note neat-on-the-right). 'I preferred the name wonkeyness'. The shown number is still the amount the name describes; end labels show the direction.
- Check: Controls are labelled Wonkiness, Roughness, Wrinkles, Mess, Lifted edges, Handling marks (right = more of the named quality, UI-96; the 'neat on the right' half is withdrawn).
- Evidence: `app/src/ui/panels/KindProps.tsx` (Wonkiness keeps its name, neat on the right).
- Note: Reverses the developer's renaming, not an earlier user request. Replaces: UI-50 (Flipped sliders renamed to neatness). U064 (18 Dec) withdrew only the direction half of this rule: names are still kept; the direction now follows the title (UI-96).

**UI-55 · Skill faders low-left to high-right** — *Standing rule* · deduced

- Skill-type faders (the mixer channels, Tidiness, Pressed, Spread) store skill directly, so more is neater with no flip, and every mixer fader runs low skill (left/bottom) to high skill (right/top).
- Source: Deduced from U014 (18 Dec); U042 (18 Dec); build order: build_plan D4: Consistent direction with the master Skill slider.
- Check: `labels.test.ts` checks every mixer fader's ends run low → high skill.
- Evidence: build plan (design notes, not in repo) D4 (skill-type faders store skill, no flip). Missing: audit 20 Dec: `labels.test.ts` named in the Check does not exist in the repo (nor do UI-56 and UI-60's); nothing enforces this rule by test yet (the nearest is the `1 -` source scan in `ui/kit/thumbFx.test.tsx`).
- Note: Enforced in the ui-mixer role (W3) and its labels test. U064: titles of skill faders name the skill (for example "Cutting skill") so that right = more still matches the title (UI-96).

**UI-56 · Skill faders read 'up = more skilled'** — *Standing rule* · deduced

- Every skill fader reads 'up = more skilled', no fader is labelled with a bare quantity noun, and no two visible sliders share a noun with opposite directions.
- Source: Deduced from contact design §6.2 labels (CR-07, CR-18); contact design §11.4 M10: Serves U014 (U042's neat-on-the-right direction was withdrawn by U064).
- Check: Gate M10 label scan (`labels.test.ts`) over StylePanel and LookSections.
- Evidence: build plan (design notes, not in repo) D4; `ui/__tests__/labels.test.ts` planned in W3.
- Note: Test not written yet. U064: the "up = more skilled" reading stays; it is the skill case of UI-96.

**UI-58 · Gluing fader end labels** — *Designed* (owner: build order: ui-mixer, W3) · deduced

- The Gluing fader's ends read 'Gloopy or skimpy' (left) and 'Just right' (right).
- Source: Deduced from build order: build_plan D4: Too little glue is as unskilled as too much; 'dry' clashes with glue states.
- Check: Mixer UI shows these end labels.
- Evidence: contact design (design notes, not in repo) (ui-mixer brief). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- Note: Replaces: UI-57 (Gluing fader 'Gloopy or dry'); contact design O24 'Gloopy or dry ↔ Just right'.

**UI-59 · Per-piece glue section labels** — *Designed* (owner: build order: ui-mixer, W3) · deduced

- The per-piece Glue section shows 'Glue used: A dab ↔ Lots', 'Pressed: Lightly ↔ Firmly' and 'Spread: Blotchy ↔ Even' (tape: 'Rubbed down'); Pressed and Spread are hidden for loose pieces, foam pads and hot glue.
- Source: Deduced from contact design §6.4; contact design §6.6: Serves U014 per piece (U042's neat-on-the-right direction was withdrawn by U064).
- Check: LookSections screenshot and label test.
- Evidence: contact design (design notes, not in repo) (ui-mixer brief). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

**UI-60 · Slider labels never use mode names** — *Standing rule* · deduced

- No slider label equals an editing-mode name ('Dry fit', 'Stuck down', 'For keeps').
- Source: Deduced from build order: build_plan D4; build order: review_changes C10: A slider called 'Stuck down' would be confused with the mode.
- Check: `ui/__tests__/labels.test.ts` fails on any slider label equal to a mode name.
- Evidence: build plan (design notes, not in repo) D4: `labels.test.ts` (ui-mixer, W3) checks no slider label equals a mode name.
- Note: Test not written yet; no mode names exist in the UI today.

**UI-61 · Margin slider labels** — *Met* · deduced

- The margin slider shows a tick at 0, end labels 'Into the subject' and 'Wide border', and reads 'on the outline', 'x mm into the subject' or 'x mm around the subject' with a true minus sign.
- Source: Deduced from work log 8 §3: Makes negative margins understandable (U038).
- Check: Screenshot and aria text of the margin slider.
- Evidence: `app/src/ui/panels/LookSections.tsx:136-148` (tick at 0, 'Into the subject'/'Wide border'); `app/src/model/cutTools.ts:22-31` (formatMarginMm: true minus sign, 'on the outline').

**UI-62 · Scissors hole hint updated** — *Met* (owner: none) · deduced

- The UI hint about scissors and holes reflects that skilled scissor users cut holes (not 'Scissors rarely cut holes').
- Source: Deduced from U041 (18 Dec); realistic-cutting brief Holes; work log 8 §7 item 2 (scissors hand-over): The hint would contradict the new behaviour.
- Check: LookSections hole hint text updated (developer edit).
- Evidence: `app/src/ui/panels/LookSections.tsx:94-105` holeChipHints: for scissors "Cuts out every hole the way this hand would: a slit in from the edge, a fold, or a poke with the tip"; "Auto" says holes stay filled only for a tool that cannot cut them. The old "Scissors rarely cut holes" text is gone.
- Note: Checked 18 Dec: Done in the UI follow-up commit.

**UI-63 · Plain laser and die descriptions** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- Laser and die tool descriptions use plain words and no brand names (e.g. laser: 'Cut by a laser beam: razor-sharp detail, browned edges and a little smoke. Skill is how well the machine was set up.').
- Source: Deduced from U030 (18 Dec); print-adjust brief Decisions in force (no brand names); laser design §1.2: Standing no-brand rule; tool must explain itself.
- Check: Self-test checks strings against a brand list.
- Evidence: `app/src/model/cutTools.ts:11` ('Die / laser cut', plain words, no brand). Missing: No separate laser and die tools with their own plain descriptions yet.

**UI-64 · Laser and die controls at every skill** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The laser and die controls appear in the cutting mat and look panel for every skill (9 tool chips: one row in the cutting mat, 3 × 3 in the look panel), with the laser's margin hint mentioning the kerf and the Re-cut button giving a new smoke direction and artefact placement.
- Source: Deduced from U034 (18 Dec); laser design §8: No gating; UI fits the new tool.
- Check: Gate L17 no gating; UI screenshot.
- Evidence: `app/src/model/cutTools.ts:11` (one combined die/laser tool today); build plan (design notes, not in repo) L4 (printadjust laser). Missing: Nine tool chips, kerf hint and Re-cut wording not built.

**UI-65 · Card maker section layout** — *Designed* (owner: build order: ui-mixer, W3) · deduced

- The Card maker section lives in the Style tab: six 38 px channel strips plus a 52 px master (280 px, 140 px travel), falling back to horizontal sliders below 280 px, rendering in all six UI themes.
- Source: Deduced from contact design §6.6 (D17); contact design brief ui-mixer: Serves U014 (mixing desk) and U001 (cut-paper UI themes).
- Check: Screenshots of the desk in all six themes at 280 px and the fallback below.
- Evidence: contact design (design notes, not in repo) (ui-mixer brief). Missing: Card maker section not built.
- Note: Widths need revisiting once the Materials channel is added.

**UI-66 · Skill faders are accessible** — *Designed* (owner: build order: ui-mixer, W3) · deduced

- The skill faders are accessible: vertical range inputs with aria-orientation and aria-valuetext (for example 'Pressing: Weekend crafter, 0.50, 0.20 above overall'), ↑↓ ±0.01, PgUp/PgDn to the next stop, and Home/End.
- Source: Deduced from contact design §6.6 kit Fader: Serves U014 with keyboard and screen-reader use.
- Check: `Fader.test.tsx`: aria attributes and keys.
- Evidence: contact design (design notes, not in repo) (ui-mixer brief). Missing: Card maker section not built.

**UI-67 · Maker desk geometry fixed** — *Designed* (owner: build order: ui-mixer, W3) · deduced

- The Card maker desk's tracks, caps and hit targets never move or resize with the skill-driven UI look; only its surface finish may follow the skill, and a dragged fader cap stays within 1 px of the pointer at every skill level.
- Source: Deduced from contact design §6.6 (CR-16); contact design open questions O30; contact design §11.4 M6; build order: build_plan D13 (contact O30): Serves U019 (UI changes with skill) without breaking U014's mixer.
- Check: Gate M6 UI part.
- Evidence: contact design (design notes, not in repo) (ui-mixer brief). Missing: Card maker section not built.
- Note: UI_SKILL_GEOMETRY_EXCLUDED. The UI design also keeps the desk geometry fixed (build plan O30).

**UI-68 · Render tab works in all themes** — *Partly met* (owner: UI usability job) · deduced

- The render tab works in all six UI themes and its tab bar fits in 340 px.
- Source: Deduced from paper design brief_ui: UI standing rules applied to the U004/U006 render tab.
- Check: Screenshots per theme at 340 px.
- Evidence: `app/src/ui/panels/RightPanel.tsx:122` (Render tab exists). Missing: No recorded check in all six themes and no 340 px tab-bar fit check.

**UI-69 · Every theme clicked through** — *Standing rule* · deduced

- Every UI theme gets a full click-through test with screenshots.
- Source: Deduced from work log 2 §7 (round 2 ui); work log 6 §5 (shots in kraft and midnight): Themes change every control's look; each must stay usable.
- Check: Screenshot set covering menus, panels and dialogs in all six themes.
- Evidence: build plan (design notes, not in repo) §7 step 9 (screenshots in all 6 themes); `app/tests/project/screens.mjs:24`. Missing: `screens.mjs` leaves corkboard out of its default theme list.
- Note: Enforcement gap: the default run covers only five themes.

**UI-70 · Test the UI for mistakes and usability** — *Standing rule* (owner: every UI change, UI-72) · user

- The UI is tested for mistakes and usability as a standing practice: every UI change is exercised in the running app, not only reviewed in code.
- Source: U053, 18 Dec. 'You should also be testing the UI for mistakes and usability' (U053).
- Check: Every UI change has a recorded usability pass in the running app, with its findings fixed or listed.
- Evidence: build-order decision 21 (design notes, not in repo); the UI usability audit and its deferred fixes, every lane driven in headless Edge; later UI changes checked the same way.
- Note: Standing rule. Owner: the UI usability job. How: UI-71, run in every wave (UI-72). Every UI change is driven in headless Edge before hand-over.

**UI-71 · Headless usability pass** — *Partly met* (owner: every wave: usability pass (UI-72)) · deduced

- Before any UI change is handed off, a headless usability pass drives the real app (playwright, in a separate browser profile, never the user's own browser pane) and checks console errors, controls that do nothing or the wrong thing, clipped or overlapping text at 1024×700, 1440×900 and 1920×1080 in every UI theme, skill names (five levels only) and original control names, neat-on-the-right, units and hint text, undo for every edit, and keyboard and aria labels.
- Source: Deduced from U053 (18 Dec); build-order decision 21; print-adjust brief ADDED REQUIREMENT usability (design notes, not in repo): Concrete checklist for 'test the UI for mistakes and usability'.
- Check: Each wave hand-over includes the usability pass report with these checks.
- Evidence: Every UI lane of the usability audit and its deferred fixes drove the running app in headless Edge (menus and dialogs 16 of 16 checks, viewport and history 40 of 40, five more lane scripts, and lead checks of the Layers keys, the New card question, error toasts, the log viewer and the wheel zoom 13 of 13). Missing: the repo has per-feature headless scripts (`app/tests/ui/*.mjs`, for example `defaults.mjs`, `level.mjs` and `groups.mjs` check console errors, aria labels, themes and sizes), but no script runs the whole checklist (the three sizes in every theme, skill and control names, undo for every edit); the audit's lane scripts live in design notes, and the full regression run was not repeated after the deferred fixes.
- Note: Same ADDED REQUIREMENT appears in every running design brief.

**UI-72 · Every wave runs the usability pass** — *Standing rule* · deduced

- Every implementation wave's gates include the headless usability pass.
- Source: Deduced from U053 (18 Dec); build-order decision 21: Usability must be checked continuously, not once.
- Check: Wave verification routine lists the usability pass.
- Evidence: build-order decision 21 (design notes, not in repo). Missing: Build plan §7 does not list the usability pass as a step yet.
- Note: Enforced by the developer at each wave.

**UI-73 · Higher-impact settings placed higher** — *Partly met* (owner: every wave: usability pass (UI-72)) · user

- Within each panel and section, settings with a higher impact on the result are placed higher than lower-impact, fine-tuning settings.
- Source: U053, 18 Dec. 'Settings that have a higher impact should be placed higher' (U053).
- Check: An audit of every panel finds no low-impact control placed above a higher-impact one.
- Evidence: Panels reordered by measured impact: Render tab (Presets, Mood, Camera, Lights, Paper, Room; `sceneOrder.test.tsx`, 16 tests), piece Properties (`propsOrder.test.tsx`), Letter colours (`letterColorsOrder.test.tsx`), Style tab (`styleOrder.test.tsx`), cutting mat (Margin above Skill). Missing: the open question UI-A2 (Position first?) and every control later waves add (the Width and Height fields, Simple interface levels) still has to be placed by this rule.
- Note: Owner: the UI usability job. Ordering rule: UI-74.

**UI-74 · Settings ordered by measured impact** — *Partly met* (owner: every wave: usability pass (UI-72)) · deduced

- In every panel and section, settings are ordered by measured impact: the visual change from default to min and max, weighed by how often it is needed; low-impact fine-tuning goes lower or into a collapsed 'Fine-tuning' group.
- Source: Deduced from U053 (18 Dec); build-order decision 21; print-adjust brief ADDED REQUIREMENT usability: Concrete form of 'settings that have a higher impact should be placed higher'.
- Check: Impact measurements per control; panel order matches; ui-usability audit list applied.
- Evidence: The audit measured the change from default to minimum and maximum per control for the audited panels and the orders are pinned by `sceneOrder`, `propsOrder`, `letterColorsOrder` and `styleOrder` tests. Missing: the impact table is in design notes, not in the repo; the only fold for low-impact controls is the Render tab "More" group; new controls are not measured yet.
- Note: A UI-wide 'ui-usability' audit job reorders existing panels; design jobs keep new controls consistent with the rule.

**UI-116 · The interface is easier to understand** — *Met* (owner: team/gui-clarity) · user

- Research and work on making the GUI more understandable.
- Source: 22 Dec. "I want you to set another agent to work on and research how to make the GUI more understandable" (owner; docs/BACKLOG.md).
- Check: Usability test of the changed screens.
- Evidence: Running on team/gui-clarity.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): merged; `docs/GUI_CLARITY.md`, commit ae6f1dc6 (a word under each tool).

**UI-117 · Minimal version with as little choice as possible (spec)** — *Met* (owner: team/minimal-spec) · user

- A spec for a minimum version with good defaults that follow the picked theme and skill level. Spec only; the owner comments before anything is built.
- Source: 22 Dec. "and I want a different agent to work on a spec for how to make a minimum version where I want as little choice as possible. Just good defaults depending on theme and skill level picked" (owner; docs/BACKLOG.md).
- Check: The spec is delivered and commented on.
- Evidence: Running on team/minimal-spec.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): `docs/MINIMAL_VERSION.md`, approved by the owner 22 Dec, and built (`app/src/quick/`).

**UI-121 · A paper cat lives on the desk** — *Met* (owner: team/cat) · user

- On for everyone: it visits by itself until told to stay away. It strolls in, bats a paper ball and sits on bare desk, cut at the card's skill level; a click pets it; typing or clicking beside it sends it off. It never touches the card, takes a click, a key or focus, or appears in an export; at most every ten minutes, never in the first minutes, during a drag, an export or a dialog. "Tell it to stay away" sits beside it, View > Paper cat invites it back (remembered on the computer, not in the card). With reduced motion it comes only when called. Glitter paw prints on the card are off unless turned on, and are left only when it leaves by itself. With no bare desk it stays away.
- It walks like a cat: jointed legs, footfalls left hind, left front, right hind, right front, two or three paws down, no sliding; sitting down, getting up and turning have their own frames; the far legs are a shade darker; lower skill levels keep split pins and wobbly pieces.
- Source: 22 Dec. The owner's yes to the paper cat experiment: "Yes, on for everyone"; then "Can you make the legs nice when it walks".
- Check: `app/tests/ui/cat.mjs` in the real app; `app/src/cat/__tests__/`.
- Evidence: `app/src/cat/`; tests `door.test.ts`, `seat.test.ts`, `gait.test.ts`, `app/tests/ui/cat.mjs`; commit 0f368ea.

**UI-122 · A little sibling helps, but only when you pause** — *Met* (owner: team/sibling) · user

- Off unless switched on (View > Little sibling). It comes only after the person has been still for 25 s (no pointer, keys, dialog, menu, drag, typing, drawing or pouring), waits minutes between visits and until you have done something again, and is never there with the paper cat. Moving sends the hand away at once; a thing is then wholly added or not at all; its hand takes no click.
- A child's arm cut from paper. One or two small things a visit, always at Daycare settings: a sun, a heart sticker, a present, a copy of your piece, a star beside it, a puddle of glue with purple glitter, borrowing a piece and giving it back, and "ME" when proud. Ordinary pieces, one undo step each, in a group "From your little sibling", only where there is room (never on photos, words, pieces, tape, glue or poured glitter).
- Its glitter and glue are layers of their own; your pour or glue stroke never joins them, and taking its things off leaves yours.
- A note offers Keep it, Take it off and Not now; the menu's "Take off what it made" works later too. Reduced motion: the hand does not travel.
- What it brings is finished: it leaves no offcuts, drips or specks on the desk. A copy you make of one of its things is yours (Take it off leaves it). It stays away for a minute after you last touched a piece that is still selected. "ME" is purple crayon.
- Source: 22 Dec. The owner's answer to the little-sibling experiment: "Yes, but only when I pause".
- Check: `app/src/sibling/__tests__/`; used in the running app in a headless browser.
- Evidence: `app/src/sibling/`; tests `mind.test.ts`, `things.test.ts`, `door.test.ts`; branch team/sibling.

**UI-124 · "Send error report"** — *Met* (owner: lead) · user

- Help > Send error report, a button in the crash log and one on the crash screen. The user says what happened, sees and can change everything that goes along, and a filled-in report opens on Gluesday's GitHub page; it is sent when they press Create there. "Save as a file" for someone without an account.
- Deduced: the page is public, so card names, folders and e-mail addresses are taken out before it is shown, the card itself is never sent, and nothing leaves the computer without two clicks of the user. The crash log keeps its limit of five controls: "Copy all" moved behind "more settings".
- Source: U101.
- Check: `src/diag/__tests__/report.test.ts` (what is taken out, the length of the address); the button in the browser, with the opening of GitHub caught.
- Evidence: `diag/report.ts`, `ui/diag/ReportDialog.tsx`; browser trial 23 Dec: menu, crash log and crash screen, names and folders gone, address under 5,600 characters.

**UI-123 · Hands can be shown doing the work** — *Built* (owner: team/hands) · user

- One switch shows hands cut out of card in the animations: crumpling first, then everything else a hand does.
- Deduced: off at first; one shared set of hands for the whole program, cut at the card's skill level; they never catch the pointer or hide what must be clicked; none with less motion.
- Source: review site, 22 Dec: "Make it an option. Will have to add hand for all the other stuff as well then".
- Owner, 22 Dec: placing a piece with hands on takes about 1 second ("A little faster, about 1 second"; it was 1.6).
- Owner, 23 Dec: a rip may take longer than the one second ("Yes, a rip may take longer"): 1.5 s, only when it really rips.
- Owner, 23 Dec: the receiver sees the hands "Yes, if I had hands on": the maker's switch goes with every sent page and film; the receiver's own setting changes nothing, and a card sent before this shows none.
- Check: a film of each animation with the switch on; pictures unchanged with it off.
- Evidence so far: three example films (3143fb19). All 5 steps (branch team/hands): the switch and the card colour in the View menu, the crumple film, laying, dropping, sticking, taping and moving pieces, and the tools (pens, glue, glitter tube, needle, match, mug, snowflake), every way of taking a piece off, the broom, taking a piece back from the desk, the folded card, moving parts, the pop-up, the receiver's envelope and advent pages, and the making-of, music box and singing pet films. A piece is placed in about 1 second (owner, 22 Dec: "A little faster, about 1 second"). Second round (22 to 23 Dec): the hand glides behind the scissors on one side, small pieces are held with finger tips, doors are opened by one finger, the crank of the music box is reached without covering the comb, and the scenes of steps 4 and 5 were looked at left-handed and those of step 5 at 1024 wide (no button is under a hand). Third round (23 Dec): a sheet that is torn is held by its outer edges from both sides, so that the tear is seen, and finger and thumb go through the rings of the scissors in the making-of and singing pet films. Which hand does what, or why none: docs/HANDS.md. Tests: app/src/hands/__tests__, app/src/fx/__tests__/placeHands.test.ts, leaveHands.test.ts.

**UI-129 · The thumb is under the hand** — *Built* · user

- Where a hand holds something, the fingers and the back of the hand lie over it and the thumb under it and under the palm; the thumb is still seen at its base beside the palm. In the scissors the thumb stays in its ring, under the palm.
- Source: the owner, 26 Dec, on the hands films: "The thumb needs to be under the hand. It looks weird with the thumb resting on top".
- Check: pictures of every hold with the switch on, right and left hand, Weekend crafter and Daycare; `src/hands/__tests__/hands.test.ts` says for each pose which part lies over and which under.
- Evidence: `hands/shape.ts`, `fold.ts` (the crumple film), `tools.ts` (what lies over a tool). Nothing about hands is saved in a card.

**UI-133 · A narrow window still shows the card** — *Met* (owner: team/next-narrow) · deduced

- Where the card would get less than about half the window (under 820 px wide) the side panel folds away; a paper tab over the card opens it and closes it again. Open, it lies under the card in an upright window and beside it in a wider-than-high one, and the card is fitted into what is left, so what a slider does is seen. Tool strip, top line and status line do not run over each other. Windows 1000 px and wider look as before.
- Source: Deduced: the card area measured 0 px wide at 390 px and 358 px at 768 px (27 Dec).
- Check: pictures at 390 x 844, 640 x 800, 768 x 1024, 960 x 700 with mouse, touch and keyboard; 1280 x 800 compared pixel by pixel.
- Evidence: 27 Dec: `ui/panels/PanelFold.tsx`, the last block of `ui/app.css`; headless with the pictures looked at. Esc inside the panel closes it; another panel tab asked for by the program opens it; closing puts the view back. While it is open in an upright window, New paper, the zoom buttons, the page strip and the status chips wait. Not tried on a real phone. In a window about 480 px high the tool strip runs off the bottom, as a wide window that low already does.

### Superseded in UI

- **UI-50 · Flipped sliders renamed to neatness** (deduced) — superseded by UI-49. Was: Flipped messy-to-neat sliders get new names describing neatness. Source: work log 8 §3. Note: Superseded by U043 ('I prefered the name wonkeyness'): names kept, only direction flipped.
- **UI-57 · Gluing fader 'Gloopy or dry'** (deduced) — superseded by UI-58. Was: The Gluing fader runs 'Gloopy or dry' (left/bottom) to 'Just right' (right/top) and Pressing 'Patted on' to 'Pressed flat'. Source: contact design §6.2 labels; contact design open questions O24.
- **UI-48 · Neat end on the right** (user) — superseded by UI-96. Was: Every control that runs from messy to neat puts the neat end on the right (or at the top of a vertical fader). Source: U042, 18 Dec. 'same applies to everything else'. It matches the skill slider (low left, high right). Plain amounts with no neat end keep 'more = right'. Note: Withdrawn by U064 (18 Dec): the owner was wrong about the direction; a slider must match what its title says (right = more of it). See UI-96.
- **UI-51 · Messy-to-neat end labels** (deduced) — superseded by UI-96. Was: Messy-to-neat sliders keep their names and show end labels with neat on the right: Wonkiness 'Ransom note'/'Neat', Roughness 'Ragged'/'Clean', Wrinkles 'Crumpled'/'Flat', Mess 'Messy'/'Neat', Lifted edges 'Curling up'/'Flat', Handling marks 'Well-loved'/'Pristine'. Source: Deduced from work log 8 §3: Implements U042 and U043 with concrete end labels. Note: Withdrawn by U064: the end labels now read low to high of the title (Roughness Clean/Ragged, Wonkiness Neat/Ransom note, Wrinkles Flat/Crumpled, Mess Neat/Messy, Lifted edges Flat/Curling up, Handling marks Pristine/Well-loved).
- **UI-52 · Flipped thumb shows the named amount** (deduced) — superseded by UI-96. Was: For every messy-to-neat control whose model stores the messy amount, the thumb sits at 1 − amount, the end labels show the direction (e.g. Ransom note → Neat), and the number and spoken value are still the amount the control's name describes. Source: Deduced from U042 (18 Dec); U043 (18 Dec); build order: build_plan D4; build order: integration context CORRECTION; work log 8 §3; standing-rules note neat-on-the-right; standing-rules note neat-on-the-right: Implements 'neat on the right' while keeping the user's preferred names (Wonkiness etc.). Note: Withdrawn by U064: the thumb sits at the stored amount again (no 1 minus amount), so the thumb, the number and the spoken value agree.
- **UI-53 · Plain amounts are not flipped** (deduced) — superseded by UI-96. Was: Plain amounts with no neat end (Age, Paper texture, Amount, Wear, Glow, Reflections, Colour bleed, Tracking, Scan lines, Phosphor mask, Room light) are not flipped. Source: Deduced from U042 (18 Dec); build order: build_plan D4; build order: wave-1 capture-B brief amendment 4: The rule applies only to careless↔careful scales. Note: No longer needed: every slider now has more on the right, flipped or not.
- **UI-54 · New controls follow neat-on-the-right** (deduced) — superseded by UI-96. Was: Every new control in every later design (skill mixer faders, Tidiness, glitter spread, scrap amount, delete roughness, adjustment sliders, capture sliders) follows messy-left/neat-right and keeps a natural, playful name. Source: Deduced from U042 (18 Dec); U043 (18 Dec); build order: integration context ADDED RULE; build order: build_plan D4: The user said 'same applies to everything else'. Note: Replaced by the new standing rule in UI-96: every new control has the right end mean more of what its title says.

**UI-75 · Mouse-wheel zoom glides and is not abrupt** — *Met* (owner: none) · user

- One wheel notch zooms about 10% (it was 16%), the zoom glides to its target in about 70 ms instead of jumping, a fast spin adds up, the point under the pointer stays still, Fit and dragging the view take over from a glide, and a sideways wheel or Shift + wheel pans. The cut-out mat uses the same step.
- Source: U057, 18 Dec. 'The zooming with mouse wheel is also behaving a bit weird.' (U057, second paragraph). The user did not say what felt wrong; the facts that were measured and the changes are in the evidence.
- Check: Headless wheel check: step, glide, anchor, burst, limits, Fit, pan; unit tests of the steps.
- Evidence: `app/src/ui/viewport/wheelZoom.ts`, `viewActions.ts` (`zoomSmoothBy`), the wheel handler in `Viewport.tsx`, `MatCanvas.tsx`; tests `wheelZoom.test.ts` (8) and a 13-check headless run (glide only moves one way, 10.5% per notch, no drift of the point under the pointer, five notches add up, limits 0.03 and 8, Fit during a glide, sideways and Shift pan, drag pan, no console errors).
- Note: Before the change: 16% per notch, no easing, no drift, no frame cost and no visible pop, and no sideways handling. OPEN_QUESTIONS UI-A4 asks what felt odd if it still does.

**UI-76 · A Simple / All settings switch** — *Met* · user

- A switch labelled "All settings" sits in the menu bar, next to undo, redo, save and export. Off shows Simple (the main settings only); on shows every setting. The same choice is in the View menu.
- Source: U055, 18 Dec. "You should also make a simplified UI option so it's not so overwhelming with all the configuration options to start with" (U055).
- Check: Headless: the switch is in the bar at 900, 1024, 1179 and 1440 px in all six themes, role=switch, name "All settings", at least 44 px high, keyboard usable.
- Evidence: `app/src/ui/level/LevelSwitch.tsx` mounted first in `.pk-quick` of `ui/menus/MenuBar.tsx`, the View menu item `levelMenuItem` in `ui/menus/actions.ts`; kit Switch has a 44 px `lg` size. The bar stays one row at 900, 1024, 1179 and 1440 px in all six looks, with a short and a 69-character card name. The off switch was faint (tab against slot 1.05 to 1.37:1), so the slot is now deeper when off (`ui/kit/switch.css`): 3.6 to 4.4:1 in all six looks (measured, screenshots looked at). Checked 18 Dec: `app/tests/ui/level.mjs` in headless Edge (87 passed, 0 failed, 14 skipped for gates that wait for the surfaces); tsc clean; vitest of `src/ui` passes (527 tests); crash and round-trip scripts pass.
- Note: Words users see: "Simple" and "All settings"; the word "level" is never shown. The panels do not hide anything yet (UI-79, UI-80); until the surfaces declare levels the switch only changes its own state.

**UI-77 · Simple is the first-run default and belongs to the user, not the card** — *Met* · deduced

- A new user starts in Simple. The choice is remembered on this computer like the app look, is never saved in a card, autosave or undo, never marks the card as changed, has a version field, and survives blocked storage.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md).
- Check: Headless: fresh profile is Simple; reload keeps the choice; undo, History, dirty and the saved file are unchanged by toggling; storage that throws still loads.
- Evidence: `ui/level/levelPrefs.ts` (`gluesday.ui.level`, versioned, `?level=simple|all` per session, never read from `?ids=fixed`), `levelStore.ts`. A fresh profile starts in Simple and writes nothing; reload keeps All; garbage or blocked storage falls back to Simple without console errors; seven toggles left past, future, dirty, selection, theme and the project object unchanged. Checked 18 Dec: `app/tests/ui/level.mjs` in headless Edge (87 passed, 0 failed, 14 skipped for gates that wait for the surfaces); tsc clean; vitest of `src/ui` passes (527 tests); crash and round-trip scripts pass.
- Note: If every localStorage call throws, the whole app stops at module load in `state/store.ts` (before this work); only the level key being blocked is handled.

**UI-78 · Hidden settings keep their values; the picture never changes** — *Designed* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- Switching between Simple and All settings never changes a pixel of the card. A hidden setting keeps its value and still shapes the card, the export and the cut. Nothing is removed or locked.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), rule 1.
- Check: Capture the card before and after toggling with a hidden setting changed: pixel-identical; a value set in All still reaches Generate, Export and the cut after switching to Simple.
- Evidence: Design only: `docs/SIMPLE_INTERFACE.md` (reviewed against the real code on 18 Dec). Nothing built for this yet.

**UI-79 · Every control declares what Simple does with it** — *Met* (owner: Simple interface job, phase S2 (surface sweep)) · deduced

- Every setting and section declares one of three values: simple (always shown), more (hidden until its section chip is opened) or all (only in All settings). Once every surface is done the declaration is required: a missing one fails the type check and a coverage test names the control.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 3 and 4.
- Check: Unit tests of the tier table and the components; the coverage test renders every surface at both levels.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-80 · A "more settings" chip in every section that hides settings** — *Met* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- A section that hides at least two settings ends in a 44 px paper chip: "3 more settings" (one setting is shown instead of a chip). Opening it shows the section's extra rows in their normal order; it says "Fewer settings" when open. Opening is for this session only. Sections with nothing basic (Lights, Paper, Room) show a header and the chip.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 3.
- Check: Unit tests of wording, singular and plural, accessible names and the at-least-two rule; headless open and close.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-81 · A footnote says what Simple hides** — *Met* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- At the end of each panel one quiet line names the hidden sections ("Not shown here: Glue and Height.") and says when a few more settings are only in All settings, with a button "Show all settings". Nothing is shown when nothing is hidden.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 3.
- Check: Exact strings in unit tests (section 3 of the design); absent when nothing is hidden.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-82 · Hidden but changed settings are never invisible** — *Met* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- On a piece, a hidden setting that differs from the style is counted by the chip ("3 more settings, 1 changed") and can be opened. On the Render tab and the card section the chip says the section differs from the style (the code has no per-setting baseline there). "Reset to style" on a section also resets its hidden values and its hint says so. No toast, banner or dialog.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 5 and amendment A2.
- Check: Headless: change a hidden piece setting, see the count, open it, reset.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".
- Note: Per-setting baselines for the scene and the card are a later item.

**UI-83 · State and explanations are never hidden** — *Met* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- A hidden control whose state is not the default stays visible: the lock on a locked layer, the options of the active tool, the button of a hidden tool while it is active. A note that explains a visible control (Warmth disabled by the white balance, the Lights note when a camera replaces the lights) is shown with its owner and links to the hidden setting.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 3 and amendment A4.
- Check: Headless: lock a layer, activate a hidden tool, choose a camera that sets the white balance; each stays explained.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-84 · Menus, right-click menus, tabs and bars stay complete** — *Met* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- All menus, context menus, tabs, the tool strip, the status bar and the view bar show everything at both levels. They are the safety net for settings hidden in the panels (Flip, Straighten, New wobble, Lock, Hide, Copy and Cut stay in the right-click menu), and menu accelerators work at both levels. Menu items have no level.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 10.
- Check: Every menu command and context-menu row present at both levels; MenuItem has no level field.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-85 · What Simple shows for each kind of piece** — *Met* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- Simple Properties at most: photo 11, lettering 13, paper shape 7, tape 6, glue smear 4, several pieces 9 settings, in the same order as All settings. Skill with its five stops is shown for every piece. "Printed on" (the paper material) is shown for every kind. Height and Position details (X, Y, Flip, Straighten) are behind the chip or All.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 7 and amendments A3, A9, A10.
- Check: Coverage test per kind with budget ceilings; order tests at both levels.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-86 · What Simple shows on Render, Style, Assets and References** — *Met* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- Render at most 12 (presets, mood, warmth, exposure, camera look with its first rows), Style 7, Assets 7, References 4; Lights, Paper and Room are a header plus chip. The Camera and Room "More..." folds stay as they are in All settings; the chip exists only in Simple.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 7 and amendments A5, A9.
- Check: Coverage test and budgets; headless at 1440x900 and 1024x700.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-87 · What Simple shows in dialogs** — *Met* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- Every dialog keeps its required inputs in Simple and folds its extras behind one chip: New card 7, Export 7 (size behind the chip, with a recap line), Make a picture with AI 9, Cutting mat 18 (of 50), References 6, About 3 (it stays identical at both levels), Save as 4. Values set in All still reach the request or file.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 7 and amendment A14.
- Check: Coverage test; unit tests that hidden values reach the Generate request and the export.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-88 · M switches between Simple and All settings** — *Met* · deduced

- The key M flips the choice (not while typing, with Ctrl, Alt or Meta, or while any dialog, the AI status dialog, the log viewer or the lightbox is open). It is listed in the keyboard help and announced to screen readers ("Simple: showing the main settings.").
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 2 and amendment A8.
- Check: Unit tests of both modal paths; headless live-region text.
- Evidence: `ui/viewport/shortcuts.ts` (M ignored while typing, with Ctrl, Alt, Meta or Shift, on a held key, when `ui.dialog` or `useMenuUi.local` is open), `ui/level/wording.ts` (one source for the key, the menu label and the hint); M and the View item write "Simple: showing the main settings." or "All settings: showing every setting." to the status line; focus never falls to the body. Also fixed a latent bug: with a piece selected, Esc in the AI status dialog deselected the piece and Delete, R and tool keys reached the card behind the dialog. Checked 18 Dec: `app/tests/ui/level.mjs` in headless Edge (87 passed, 0 failed, 14 skipped for gates that wait for the surfaces); tsc clean; vitest of `src/ui` passes (527 tests); crash and round-trip scripts pass.
- Note: The About keyboard list does not have the M row yet (another lane can import `LEVEL_KEY` and `LEVEL_KEY_HELP`).

**UI-89 · The first card can be made in Simple without the switch** — *Met* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- A first-time user can make, style, save and export a card in Simple: new card, add a photo (cut out on the mat), add lettering, move and resize, card colour and picture, change the style, save, export and group, without ever turning on All settings.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 8.
- Check: A headless first-card script at 1440x900 and 1024x700 that fails if it ever needs the switch.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-90 · Simple is not a skill gate** — *Met* (owner: build order: Simple interface, phase S2 (surface sweep)) · deduced

- The Simple set is the same for all five skill levels and is not tied to a skill name, and the skill ladder is never gated by it. Skill is always shown.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), rule 1; U023, U038 (no gating).
- Check: A test that the Simple set is identical for the five names and that the level store never imports the skill model.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".
- Note: 19 Dec (U071): Height shows in Simple on depth styles (UI-103); that depends on the style, not on skill, so this row still holds.
- Evidence (20 Dec): Skill is a basic row on every piece, in the Cutting mat bar and the Style rows swept so far; no `Setting` level is derived from a skill name. `simpleSweepDialogs.test.tsx` checks that the level kit files (`Setting`, `LevelScope`, `levels`, `levelStore`, `levelPrefs`, `useInterfaceLevel`, `registry`) never import a skill module. Seen: no. Missing: the "identical for the five names" test (needs the whole app rendered per skill name).

**UI-91 · The switch and chip are cut paper in every theme and accessible** — *Met* (owner: Simple interface job, phase S2 (surface sweep)) · deduced

- The switch and the chip use only the theme colours and hand-cut outlines, work in all six themes and with less motion, are at least 44 px high with text of at least 13 px, have names that start with their visible words, a visible focus ring, text contrast of at least 4.5:1, and focus never falls to the page when the thing under it disappears.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 11 and amendments A7, A15.
- Check: Headless: one screenshot per theme (looked at), contrast computed from styles, focus checks.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-92 · Every new control declares its Simple level** — *Standing rule* (owner: every wave) · deduced

- From the first commit, every new setting, section or dialog row says whether it is simple, more or all: required inputs and an active tool's options are simple; polish controls are more; maintenance and pro controls are all; never simple by accident. A simple control is never disabled by a hidden control.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), section 13.
- Check: Type check and the coverage test; every later wave brief carries the sentence.
- Evidence: Section 13 of docs/SIMPLE_INTERFACE.md has the wording for the briefs.

**UI-93 · The audit and e2e scripts keep testing every setting** — *Met* (owner: Simple interface job, phase S2 (surface sweep)) · deduced

- The existing headless scripts and audits still see the full interface (they pass the documented ?level=all parameter or an init script), new scripts run in Simple and All settings, and product code never reads ?ids=fixed to decide the level.
- Source: Deduced from U055 (the Simple interface design, docs/SIMPLE_INTERFACE.md), amendment A6.
- Check: level.mjs plus crash.mjs and roundtrip.mjs pass.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/level/`, ceilings in `budgets.ts` (tabs 6 and tools 9, raised by the owner 21 Dec); coverage test `ui/level/__tests__/levelCoverage.test.tsx`; browser gates `tests/ui/level.mjs` and `firstcard.mjs` (not run in this pass); `docs/SIMPLE_INTERFACE.md` A17 "As built".

**UI-94 · Side bars and the work surface use different textures** — *Met* (owner: the zoom, mat and table job must keep every work surface out of the paper texture family) · user

- The backgrounds of the side panels and bars (right panel and tabs, tool strip, menu bar, status bar) never use the same texture as the work surface the card lies on, in every app look.
- Source: U060, 18 Dec. "can you check the background of the side bars. It has to be a different texture from the work surfice".
- Check: Headless screenshots of all six app looks with the demo card: the bar and panel textures differ clearly from the mat and the table; a test that lists each theme's panel texture and the work surface texture and fails when they are the same.
- Evidence: Built on 18 Dec (`docs/SIDEBAR_LEVEL.md`): each bar is a kit `PaperSheet` board cut from the paper texture family (kraft fibre, construction, newsprint, cardstock, dark, aged), while the work surface is always the desk or surface family (wood, cutting mat, toner, linen, felt, cork, kraft desk, none), so the two sets never intersect. `app/src/ui/theme/__tests__/boards.test.ts` fails when a look's board texture is a surface kind or its board colour equals its desk colour. Seen in headless screenshots of all six looks at 1440x900 and 1024x700 and all 36 look and surface pairs at 25 % size. Before this, Construction Paper, Holiday, Midnight and Corkboard shared a material with the surface.
- Note: The zoom design's lane N5 (a new construction chrome texture, device-density chrome tiles, a viewport inner-edge shadow) is dropped because the boards cover the bars (`docs/SIDEBAR_LEVEL.md`); the family test must be extended when the new mat and table surfaces land.

**UI-95 · The side bars sit clearly on a different level from the work surface** — *Met* (owner: the zoom, mat and table job keeps the boards over any new table) · user

- The left tool strip and the right panel read as separate paper layers lying above the work surface, in every app look: a visible edge and a cast shadow onto the surface (the same light direction as the rest of the app), so the bars and the work surface are visually separated at a glance. Nothing about the layout, the 44 px targets or the work surface width changes.
- Source: U063, 18 Dec. "the side bars also need to be clearly on a different level from the rest of the background so they are visually seperated".
- Check: Headless screenshots in all six app looks at 1440x900 and 1024x700 (looked at); a measured luminance or shadow step along the bar edge; reduced-motion and contrast checks; every existing UI test still passes.
- Evidence: Built on 18 Dec (`docs/SIDEBAR_LEVEL.md`): a coloured board per look with a cut, torn or deckled inner edge, a lighter paper rim, a hard 1 px underside line and the kit's soft cast shadow onto the surface, reaching 4 px (8 px on the torn looks) over the work surface and 12 px under the menu and status bars. Measured in the real app: 96 layout rectangles identical before and after in all six looks at both sizes, tools still 44x44, no console errors; the luminance step to the surface rose in kraft (1.31 to 1.64), construction (1.56 to 1.76), midnight (1.10 to 1.22) and corkboard (1.32 to 1.79) and the surface darkens next to the left bar edge by 0.43 to 0.63 instead of 0.07 to 0.13. Weakest pairs: Kraft over the kraft-desk surface (1.19) and Midnight over felt (1.22), legible through the rim and shadow; listed as a limit, and the owner can review them.

**UI-96 · A slider's right end means more of what its title says** — *Partly met* · user

- Every slider runs from less to more of what its title names: the thumb sits at the stored amount (no 1 minus amount), the number and the spoken value are that same amount, and the end labels read low to high of the title. Wonkiness: Neat to Ransom note; Roughness: Clean to Ragged; Wrinkles: Flat to Crumpled; Mess: Neat to Messy; Lifted edges: Flat to Curling up; Handling marks: Pristine to Well-loved; Age: New to Old. Skill-type sliders already agree (more skill to the right) and their titles name the skill. Names stay (Wonkiness and so on). Every new control follows the rule.
- Source: U064, 18 Dec. "I was wrong about the direction for the sliders. They need to match what the title says." This withdraws the neat-on-the-right rule of U042 (UI-48, UI-51 to UI-54, TXT-14, now superseded); U043 (keep the names) still stands.
- Check: A source scan of every slider (in the slider knob tests) finds no `1 -` value except the four sliders whose title names the inverse of the stored field (Evenness, JPEG quality, Depth of field, Colour sensitivity), and every slider's end labels read low to high of its title; the headless direction script drives Wonkiness, Roughness, Wrinkles, Mess, Lifted edges and Handling marks to both ends and checks the stored amount rises to the right; screenshots of the sliders in all six looks.
- Evidence: Done on 18 Dec for the six obvious sliders: Wonkiness (`ui/panels/KindProps.tsx`), Roughness, Wrinkles, Mess and Lifted edges (`ui/panels/LookSections.tsx`), card Wrinkles (`ui/panels/StylePanel.tsx`) and Handling marks (`ui/panels/scene/ScenePanel.tsx`); `pctFlip` and `pctFlipText` removed from `ui/panels/format.ts`; tests updated (`styleOrder`, `uiTextPanels`). Evenness and JPEG quality already read like their titles (right = more even, right = better quality) and are kept. A headless Edge check (18 Dec, 16 checks, all pass) confirms end labels low to high, the thumb equals the stored amount, and dragging right raises it. Missing: the full audit of every other slider (for example Dot size, whose right end is finer dots, and the scene, capture and mat sliders) is part of the slider design job. The `1 -` source scan is written (18 Dec, `ui/kit/thumbFx.test.tsx`: the four mirrored sliders are one array, MIRRORED_SLIDERS; it also reads the capture sliders in `captureUi.ts`).
- 25 Dec (status In progress to Partly met, checked in code and git, tests not run): the six plain sliders are turned round. Missing: the sliders left to the slider design job are not shown to follow it.

**UI-97 · The slider button shows the effect it controls** — *Met* (owner: slider knob build job) · user

- The slider's button (the thumb or knob) is itself changed by the setting as it moves, live: a Wonkiness button tilts and jitters more, a Roughness button gets a more ragged edge, a Wrinkles button crumples, a Mess button smears glue, a Lifted edges button curls, a Blur button blurs, a Warmth or colour button takes the colour, an Age button yellows, a Shadow button casts a longer shadow, and so on. It never changes the button's hit box (44 px target), the layout, or the keyboard focus ring.
- Source: U064, 18 Dec. "It would also be great if the effect the slider controls is applied to the slider button itself as it's moved."
- Check: Screenshots of the button at minimum, middle and maximum for every slider (the three differ measurably); the effect follows the pointer on every frame without layout work; Less motion setting respected; works in all six app looks and at every App look (wobble) level.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/kit/thumbFx.ts` and `thumbFx.css`; `thumbFx.test.tsx`, `thumbFxLive.test.tsx`; the 22 Dec audit saw the knobs change live in the served app (the Rotation knob looks the same at both ends).

**UI-98 · Every slider has a button effect or a stated reason for none** — *Standing rule* (owner: every wave) · deduced

- Each slider is registered with the effect its button shows, or with a one-line reason that none fits (for example a slider whose value has no visible meaning). A test fails when a slider has neither, so new sliders cannot skip it.
- Source: Deduced from U064 (18 Dec): "the effect the slider controls is applied to the slider button itself".
- Check: A registry test lists every Slider id and its effect or reason; a new slider without one fails the test.
- Evidence: Designed on 18 Dec (`docs/SLIDERS.md`): a required `fx` prop on Slider (a key of the `THUMB_FX` registry), a registry-versus-CSS test, a markup test, and a source scan of every `<Slider` that fails one without a valid `fx` (run against the repo today it reported 48 of 48 sliders). Built on 18 Dec (lane K) in `ui/kit/thumbFx.test.tsx`: the registry-versus-CSS test (every kind and mode has CSS, every kind is used), the polygon test, the markup test (the knob after one input, `aria-hidden`), the native-thumb test, and the source scan, which now passes (audit 20 Dec: all production call sites name an `fx`; `thumbFx.test.tsx` passes). Nothing missing but the live-app look (UI-97).

**UI-99 · The Style tab sets the default skill level and attachment type for every piece** — *Met* (owner: piece defaults build job) · user

- The Style tab has a section for the defaults of every piece: the skill level (the five-level ladder) and the attachment type (what the piece is stuck down with: glue stick, white glue, hot glue, foam pads, tape...). Every piece follows them unless it has its own value. A style switch keeps them.
- Source: U065, 18 Dec. "in the style section I want to be able to set default attachment type and skill level and for each of the layer I can choose between following the default setting or a custom one".
- Check: Headless: set the default skill and the default attachment in the Style tab; pieces that follow change, pieces with their own value and tape do not; undo restores; the section exists in all six app looks at 1440x900 and 1024x700.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Interface built on 19 Dec (lane U): the section "Every piece" (`ui/panels/EveryPiece.tsx`, `defaultsText.ts`) sits under the style cards and above "The card", basic level, with the Skill slider (ends from the ladder, the five stops, right = more skilled, a drag is one undo step), the "Stuck down with" chips, the source note under each and a reset that clears both; tested as markup in `pieceDefaultsUi.test.tsx` and `defaultsText.test.ts`. (Audit 20 Dec: the headless check now exists, see below; files `app/tests/ui/defaults.mjs` and `cardpicture.mjs` are in the repo; not re-run in this audit.) Model side built 18 Dec; interface side built 19 Dec; headless real-click runs `app/tests/ui/defaults.mjs` (700 checks) and `app/tests/ui/cardpicture.mjs` (22 checks) pass in six looks at two window sizes. Small open items: the "(Style tab)" link shows gaps inside its brackets, setting a default prints no status line, "Reset all pieces to style" keeps the owner's defaults without saying so.

**UI-100 · Each piece chooses between following the default and a custom value** — *Met* (owner: piece defaults build job) · user

- For skill and for attachment type, every piece has an explicit choice: Follow default or Custom. A custom value stays when the default changes (also when it equals the default today); Follow puts the default back. Several selected pieces show the common state, or none when they differ.
- Source: U065, 18 Dec. "in the style section I want to be able to set default attachment type and skill level and for each of the layer I can choose between following the default setting or a custom one".
- Check: Chips named and in the Tab order; touching the control while following switches to Custom in one undo step; Follow clears the stored value; mixed selection shows no chip; the line under the chip names the default and its value.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Interface built on 19 Dec (lane U): `FollowRow.tsx` above the Skill slider (Cut) and "Stuck down with" (Glue) with the chips Follow default and Custom, the line "Using the default: ... (Style tab)" with a link that opens the Style tab, a slightly quieter control while following, no round reset mark on those two labels, the status lines, and the Properties panel redraws when only the defaults change (`lookEqual`); tested as markup and state in `pieceDefaultsUi.test.tsx` (audit 20 Dec: the old "missing headless check" is closed by `tests/ui/defaults.mjs`, in the repo, not re-run now). Model side built 18 Dec; interface side built 19 Dec; headless real-click runs `app/tests/ui/defaults.mjs` (700 checks) and `app/tests/ui/cardpicture.mjs` (22 checks) pass in six looks at two window sizes.

**UI-101 · The card can use a custom picture chosen from the computer** — *Met* (owner: piece defaults build job) · user

- In the Style tab, "The card" has a Choose a picture button that opens the file picker; the chosen file is added to the project and printed on the card (undoable), with a thumbnail and name, Choose again and Remove.
- Source: U066, 18 Dec. "for the card, I want to be able to choose a custom picture as an option".
- Check: Headless with a real generated PNG: the picture appears on the card and in the library, undo removes the print, a non-picture file shows a message, cancelling changes nothing, the saved project contains the file and reloads with it.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Interface built on 19 Dec (lane U): `CardPictureRow.tsx` under the picture list ("Choose a picture…", then the 56 px thumbnail, the name, "Choose again" and "Remove"), the list's empty text from `cardPictureEmptyText`; markup tested in `pieceDefaultsUi.test.tsx`; the headless check `tests/ui/cardpicture.mjs` now runs for real (audit 20 Dec: in the repo, not re-run now). Model side built 18 Dec; interface side built 19 Dec; headless real-click runs `app/tests/ui/defaults.mjs` (700 checks) and `app/tests/ui/cardpicture.mjs` (22 checks) pass in six looks at two window sizes.

**UI-102 · The Style tab shows how many pieces have their own value and can make them follow** — *Met* (owner: piece defaults build job) · deduced

- Under each default the Style tab says how many pieces have their own value ("3 pieces have their own skill") and offers "make them follow", which clears that one field on every piece in one undo step; the line is absent when no piece has its own value.
- Source: Deduced from U065 (18 Dec): without it a changed default seems to do nothing for pieces with their own values, and there is no bulk way back.
- Check: Headless: counts equal the demo card's own values; the button changes only that field; undo restores.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Interface built on 19 Dec (lane U): the count line ("3 pieces have their own skill", "1 piece has its own attachment") and the button "Make them follow" show only while pieces have their own value; tested in `pieceDefaultsUi.test.tsx` (audit 20 Dec: headless check is `tests/ui/defaults.mjs`, in the repo, not re-run now). Model side built 18 Dec; interface side built 19 Dec; headless real-click runs `app/tests/ui/defaults.mjs` (700 checks) and `app/tests/ui/cardpicture.mjs` (22 checks) pass in six looks at two window sizes.

**UI-103 · Height shows in Simple on depth styles** — *Met* (owner: owner decisions build, docs/DECISIONS.md) · user

- On depth styles such as the 2.5D Paper Diorama the Simple view shows the Height row; flat styles keep it under All settings. It depends on the style, never on skill.
- Source: U071 (19 Dec, answered on the questions page), question interface-height-simple, answer "Show it in Simple on depth styles".
- Check: Headless usability test: Simple on a 2.5D card shows Height, Simple on Cut & Glue does not; budgets updated.
- Evidence: Built 19 Dec (lane B). `ui/panels/heightLevel.ts` (depth style = default Height of 0.5 or more) gives the Height section level simple on depth styles and all on flat ones (folded there); `propsOrder.test.tsx` (3 new tests, rendered at each level); budgets props:image 11 to 12, props:text 13 to 14, props:shape 7 to 8, props:multi 9 to 10 (notes in budgets.ts); headless real-click gate G20 in `tests/ui/level.mjs` (Style tab cards, Simple and All) passes. Limit: the Properties panel is not swept for levels yet, so the new ceilings are unmeasured. 19 Dec audit: unit test `ui/panels/__tests__/heightLevel.test.ts` added (threshold, diorama simple, cutglue all).

**UI-104 · The Generate ideas follow the card style or season** — *Met* (owner: owner decisions build, docs/DECISIONS.md) · user

- The suggested ideas in the Generate window change with the card style and the season, not Christmas only.
- Source: U071 (19 Dec, answered on the questions page), question interface-ideas, answer "Ideas follow style or season".
- Check: Headless: a Victorian card and a December date give different lists; every list has about a dozen ideas.
- Evidence: Built 19 Dec (lane B). Local and offline: `ui/ai/ideas.ts` (`seasonOf`, `scoreIdea`, `ideasFor`: 12 ideas, season first, then the style, a fixed tie-break), `ui/ai/ideaList.ts` (49 non-Christmas ideas) and `prompts.ts` (34 Christmas ideas, not 33), 14 unit tests in `ideas.test.ts`; headless real-click run `tests/ui/ideas.mjs` (December vs July, Victorian vs Cut & Glue, click fills the box, no outside request) passes 15 of 15. No season picker: the date and the style decide.

**UI-105 · Deleting a group with a locked piece refuses the whole delete** — *Met* (owner: owner decisions build, docs/DECISIONS.md) · user

- If a pick holds a locked piece (alone or through a locked group), Delete does nothing and says the locked pieces must be unlocked first; no undo step is made.
- Source: U071 (19 Dec, answered on the questions page), question layers-delete-locked, answer "Refuse the whole delete".
- Check: Unit tests of the delete operation and its message.
- Evidence: Built 19 Dec (lane B). `state/groupOps.ts` `deletePicked` refuses the whole delete and `lockedDeleteMessage` names the locked piece ("Nothing was deleted: “X” is locked — unlock it first", or "“X” and N more ..."); unit tests in `groupOps.test.ts` (one, two, a locked group, a flat card); headless real-key scenario C12 in `tests/ui/groupsCanvas.mjs` (no undo step, pick unchanged). Replaces the earlier rule that locked pieces stay.

**UI-106 · Glue strokes turn with a group** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- Turning a group with the Turn buttons turns its glue strokes together with its pieces.
- Source: U071 (19 Dec, answered on the questions page), question layers-glue-turn, answer "Glue turns too".
- Check: Turn a group with glue 90 degrees and mirror it: the glue stays under its pieces; undo restores.
- Evidence: Built 19 Dec (lane B). Glue now turns, moves and scales with its group (`state/groupTurn.ts`, `ui/viewport/groupCanvas.ts` rotateTo/scaleTo/scaleBoundsFor); undo is exact; unit tests in `groupTurn.test.ts` and `groupCanvas.test.ts`; headless real-input scenario C6B (pin rotate, chip scale, Turn right, undo, redo) passes. The transform seam for GLU-124 (glitter follows glue) is written up in the groupTurn.ts header: read `layerMatrix(glue, null)` before and after and apply after * inverse(before). Limits: glue does not follow a single moved piece (the model has no piece-to-glue link, so it follows a group only); a non-uniform stretch still moves glue by position only; export equals view is argued from the one shared `layerMatrix` path, not pixel-tested.

**UI-107 · A second click on a picked item picks only that item** — *Met* (owner: owner decisions build, docs/DECISIONS.md) · user

- The first click picks the whole group; a second click picks only the clicked piece; Alt+click picks one piece at once; a selection rectangle picks whole groups.
- Source: U071 (19 Dec, answered on the questions page), question layers-pick-inside, answer "As built" with the note: "Second click on the same item should select only that one".
- Check: Headless click test: second click on an already picked item leaves only that item picked, also for an ungrouped piece.
- Evidence: Built 19 Dec (lane B). `model/groups.ts` `unitFor`: a second click on an item picked inside a group picks only that piece at once, however deep the groups go (it used to narrow one level per click); unit test updated; headless real-mouse scenario C1C in `tests/ui/groupsCanvas.mjs` (first click the group, second the piece, a loose piece resets, Esc leaves, a drag moves the group) passes.

**UI-108 · Interface answers confirmed** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- The owner confirmed: Simple first with the names Simple and All settings; the piece panel order Paper, Cut, Position, Glue, Height; complete menus at both levels; the big preset and style cards; the style name Kindergarten Art Time; the wand slider named Colour range (right = a wider range); Render off shows the working view and is not remembered; the choppy Daycare steps; one default skill and glue for all kinds of piece; groups one level deep first; the Layers list height unchanged; the group messages as worded; Master stays almost perfect.
- Source: U071 (19 Dec, answered on the questions page), questions interface-simple-default, interface-position-first, interface-menus, interface-compact-cards, interface-kindergarten-name, interface-colour-range, interface-render-off, interface-daycare-stepping, piece-defaults-kinds, layers-depth, layers-list-height, layers-group-words, skill-master-level.
- Check: See UI-90 to UI-93, UI-73 and the Simple interface budgets.
- Evidence: Built as stated; the Colour range label is verified (CuttingMat.tsx, uiTextAi.test.ts). The other defaults are as recorded in OPEN_QUESTIONS and were not re-run headless in this pass.

**UI-115 · Paste a picture from another app into the card** — *Met* (owner: this session) · user

- Ctrl+V on the card imports a picture copied in another app or browser (image file, or an inline data: picture in copied HTML) through the same route as Import photos (then the cutting mat). Edit > Paste photo from clipboard does the same from the menu, with a friendly message if the browser refuses clipboard access. Dropping picture files on the card already existed. Web links to pictures are never fetched; the status says so.
- Source: U073, 21 Dec. "I also want to be able to copy photos from somewhere else, then paste in Gluesday".
- Check: Copy a picture in a browser or image viewer, click the card, press Ctrl+V: the cutting mat opens with it. Edit > Paste photo from clipboard does the same; with text on the clipboard the status reads "The clipboard has no picture"; typing in a text field still pastes text.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/menus/clipboardPaste.ts`, the paste handler in `shortcuts.ts`, pastePhotoFromClipboard in `ui/menus/actions.ts`; `clipboardPaste.test.ts`; the 22 Dec audit saw Ctrl+V, Edit > Paste and drop open the cutting mat.

**UI-110 · A new card can start from the owner's own photo, with the card taking the photo's shape and a crop** — *Met* (owner: this session) · user

- In the New card dialog, "Start from my own photo…" opens the file picker. The photo appears with a bright crop box (drag it to move, drag its eight handles to crop, arrows and Shift+arrows from the keyboard, Home or "Whole photo" to keep it all). The card takes the shape of the box at a chosen longest side (105 to 297 mm), the readout says the size in mm, and "Use a standard size instead" goes back to the preset tiles. Start cutting makes a custom-size card with the cropped photo printed on it so exactly the crop fills the card; the owner can still move and zoom the picture later in the Style tab. The crop is at least a quarter of the photo on each side (the picture zoom stops at 4).
- Source: U072, 19 Dec. "I also want the option to start out with using a custom photo as background card following the dimensions of that photo, but with ability to crop it".
- Check: Crop maths round trip (the framing shows exactly the crop for several photos and crops, the card is covered, bad numbers never give a bad card); start with the whole photo gives the photo shape and the plain framing; a crop gives the crop shape; an unreadable photo leaves a card of the chosen size and says so; cancelling the unsaved-changes question imports nothing; the new card has an empty undo history.
- Evidence: Built 19 Dec. `model/photoCard.ts`, `canvasFromSize` (units.ts), `createProject({ sizeMm })`, `ui/dialogs/PhotoCropper.tsx`, `startNewCard` with `photo`; 16 tests in `model/__tests__/photoCard.test.ts` (including the save and reopen round trip through `packProject` and `unpackProject`: size, picture, crop framing and photo bytes come back exactly) and 6 in `newProjectDialog.test.tsx`. Tried by hand in the browser (dev build) with a 1200 x 800 four-colour photo: whole photo 177.8 x 118.5 mm, bottom-right handle dragged in gave 177.8 x 146.9 mm and the card showed exactly the cropped part. Missing: a scripted real-mouse headless run in `tests/ui` (only the hand run so far) and an export of a photo card checked end to end (export uses the same renderer and canvas size as every card, but it was not run for a photo card).
- Update 22 Dec: "Start from my own photo" is a level "more" setting, so in Simple it sits behind "3 more settings" (`NewProjectDialog.tsx`).

**UI-111 · Always show whether I am in Dry fit or gluing stuff down** — *Partly met* (owner: this session) · user

- The status bar always carries a mode label: "Dry fit: nothing stuck, pieces move freely" (outlined, no piece has a glue), "Stuck down: every piece is held" or "Stuck down: n of m" (filled paper), and an amber "Gluing: <glue>" / "Gluing: glitter" / "Taping" while the glue, glitter or tape tool is in hand. Each Layers row has a small chip (Loose, Glued, Taped, Foam; Smear, Tape, Glitter for the glue layers), and the selected-piece panel opens with a line such as "Glued: Glue stick · stuck down (change under "Stuck down with")". All have tooltips in plain words that also say moving is free for now.
- Source: 20 Dec. "it's not clear to me when I'm in Dry fit mode and when I'm gluing stuff down".
- Check: An empty card or one whose pieces all have the glue "Loose" reads Dry fit; any piece with a glue reads Stuck down; picking the glue/tape/glitter tool reads Gluing and going back to Select clears it; the Layers chip and the piece panel agree with the status bar.
- Evidence: `ui/panels/holdState.ts` (pieceHold, cardMode: derived from `look.glue.type` via effectiveLook and the active tool; no new field, no file change), `ui/panels/HoldNote.tsx`, chip in `ui/menus/StatusBar.tsx`, row chip in `ui/panels/LayersPanel.tsx`; 7 tests in `ui/panels/__tests__/holdState.test.tsx`. Seen in the dev build (demo card: "Stuck down: every piece is held", row chips "Glued", glue tool gave amber "Gluing: Glue stick"). Missing: the real Dry fit / Stuck down / For keeps modes of DOC-079..139 are not built (no mode switch, no peel marks, no glue clock): every default style gives every piece a glue, so a fresh card reads Stuck down, and moving a piece is always free. A scripted real-mouse headless run in `tests/ui` was not done.

**UI-114 · New pieces start Loose, with a "Fix in place" button** — *Partly met* (owner: this session) · user

- A new card (New card dialog, and the blank card at start-up) sets the card's default "Stuck down with" to Loose, so every piece you add is a dry fit and can be moved freely. The piece panel's first line has a button: "Fix in place" sticks a Loose piece down with the style's own glue (a glue stick if the style has none), "Make loose" lifts it back; with several pieces picked it fixes the loose ones. A fixed piece keeps its glue when the card default changes later. Demo card and harness scenes keep the style's glue.
- Source: 20 Dec. "yes, and add a button on the controls to make it fixed in place" (answer to: should new pieces start Loose).
- Check: new card, add a piece, it reads Loose; press Fix in place, it reads Glued; undo returns it to Loose.
- Evidence: `startLoose` (model/factory.ts), `fixInPlace` / `loosen` (state/pieceDefaults.ts), `ui/panels/HoldNote.tsx`; 4 tests in `state/__tests__/fixInPlace.test.ts`. Missing: a look in the running app; peel marks and a glue clock (DOC-079..139) are still not built, so a fixed piece can still be moved without marks.

**UI-112 · Choose what the card is printed on when starting a new card** — *Met* (owner: this session) · user

- The New card dialog has a "Card paper" choice under the size tiles ("Print the photo on" once a photo is picked): the style's own card (default), Cardstock, Printer paper, Matte photo paper, Glossy photo paper, Watercolour paper, Magazine page, Parchment or Kraft paper. The pick becomes the card's paper (no dyed tint), so a photo printed on it follows that paper's print look (photo, inkjet, halftone).
- Source: 20 Dec. "I also want to be able to select what the paper should be printed on when starting a new card".
- Check: choosing Glossy photo paper makes the new card's background paper type glossy-photo with no tint; leaving the default keeps the style's own paper.
- Evidence: ui/dialogs/NewProjectDialog.tsx (`PRINT_ON_PAPERS`, `NewCardChoice.paperId`), 1 test in `newProjectDialog.test.tsx`; seen in the running app (dialog shows the list, the card started). Missing: a look at the printed result of each paper with a real photo; dark or dyed papers (construction, foil) are left out on purpose because a print on them comes out nearly black.

**UI-113 · A photo that createImageBitmap cannot read still imports** — *Met* (owner: this session) · user

- A file the browser's bitmap decoder rejects (the owner's BURST cover JPEG) is tried again through an image element, re-encoded as a plain JPEG; the real format is taken from the first bytes, not the name; a HEIC with a .jpg name says so; other failures say what to try.
- Source: 20 Dec. "I get this error when trying to start a new card from a picture: 00001IMG_00001_BURST20170807225124_COVER.jpg: This file could not be read as a picture."
- Check: sniffMime knows jpeg/png/gif/webp/bmp/avif and flags HEIC; unknown bytes give null.
- Evidence: `project/photos.ts` (`sniffMime`, `decodeViaImg`), 3 tests in `project/__tests__/sniffMime.test.ts`. Missing: the owner's actual file was not available here, so the fallback was not run on it; if it still fails the message now names the reason.

**UI-118 · The tab with the lamps is called Light** — *Met* (owner: team/gui-answers) · user

- The right-hand tab "Render" is now "Light". Its tip and heading name the camera and the table, and its sections read "Light presets" and "Camera and table". The "Render view" switch and View > Renderer keep their names.
- Source: 22 Dec. "Yes, call it Light" (owner).
- Check: Find the camera and the table from the tab strip.
- Evidence: `app/src/ui/panels/RightPanel.tsx`, `scene/ScenePanel.tsx`; seen in a browser.

**UI-119 · A word under each tool** — *Met* (owner: team/gui-answers) · user

- Each tool has a short word under its picture (Select, Move view, Letters, Shapes, Cut, Tape, Glue, Glitter, Craft box). The key letter is in the tip. Where the window is too low for the words, only the pictures show; no word is ever cut.
- Source: 22 Dec. "Yes" to a word under each tool (owner).
- Check: Every theme, 100 to 150 % text, window 900 and 720 px high.
- Evidence: `app/src/ui/panels/Toolbar.tsx`; browser measurement of every word.

### Rows added later

**UI-125 · The mode switch answers to arrow keys** — *Met* · deduced

- Arrow keys walk the three answers of "Moving a stuck piece"; Enter or Space picks one; the keys do not move the selected piece.
- Source: UI-14.
- Check: focus and the card after arrow keys.
- Evidence: headless walk on the demo card, 25 Dec: two ArrowRight moved the focus and left the card as it was, Enter picked.

**UI-126 · Unwanted parts of a selection go with one click** — *Met* · user

- On the cutting mat a plain click outside the selection adds what is there; a click on a selected part takes away that part and nothing else. A loose bit goes at once, without the AI. For the rest the AI is asked about that one click alone; the smallest outline it is fairly sure of is cut out, never more than half of the selection. Where it sees only the whole thing, nothing is taken away and the note names the eraser. Each is one undo step, and the note has an Undo button.
- Source: owner, 25 Dec: "Can you work a bit on the UI to make it easier to modify the selection and remove unwanted parts?"
- Check: select a subject in a photo, click a selected part: more than half stays, nothing is added, Ctrl+Z gives it back.
- Evidence: 25 Dec, `tests/ui/matclicks.mjs` (pretend AI) at 1280 x 720 and 1024 x 700, and `tests/ui/matreal.mjs` with the real AI on the five sample photos, all passed; `ai/maskOps.test.ts`. Not good yet: a part of a person or an animal is often not seen as a part, so the eraser is needed there.

**UI-127 · Several things from one photo, each its own piece** — *Met* · user

- On the cutting mat "Keep this, select another" (N) keeps the selection as a piece and starts the next one empty. Kept pieces are outlined and numbered on the photo and stand in a list beside it, all of them in view up to six: a click changes one, the x removes it. "Cut out 3 pieces" lays them all on the card in one undo step, with the places and sizes they have to each other in the photo; the photo is stored once. Somebody who wants one thing meets no extra step.
- A click inside a kept piece gives something else than that piece again (a bauble on the tree that was kept). Another picture, or closing the mat, asks before kept pieces are thrown away.
- Source: owner, 25 Dec: "I also want it to add the option of adding multiple selections from the same photo as separate items to put on the card".
- Check: keep a tree and some presents from one photo, then a bauble on the tree; cut out; one Ctrl+Z takes all of them off the card.
- Evidence: 25 Dec, `tests/ui/matitems.mjs` (pretend AI) at 1280 x 720 and 1024 x 700; by hand with the real AI on the sample photo of a tree with presents, five pieces; `MatDoc.test.ts`, `maskOps.test.ts`. Not split up: what a word search finds.

**UI-130 · The kept pieces can be put in another order before they go on the card** — *Met* · deduced

- With two or more kept, the list beside the photo runs from on top to underneath, as the Layers list does, and says which end is on top. A piece is dragged to another place with mouse, finger or pen, or moved with Alt+Up / Alt+Down or ] and [; the move is said to screen readers and is one undo step on the mat. A selection not yet kept lies above them all, and the list says so. Untouched, the order is the order they were kept in. On a narrow window the list is a row over the mat, on top at the left.
- Source: deduced from the owner's 25 Dec wish for several pieces from one photo (UI-127): which piece lies on top could not be chosen.
- Check: keep three things that overlap, drag the lowest to the top, cut out: the card has them as listed; one Ctrl+Z takes all of them off.
- Evidence: 26 Dec, `tests/ui/matorder.mjs` (mouse, touch events, keys) at 1400 x 850, 1024 x 700 and 390 x 844, and `tests/ui/matitems.mjs` at 1024 x 700, 1280 x 720 and 1400 x 850, all passed in headless Edge; `MatDoc.test.ts`. Not tried: a real touch screen or screen reader. The rest of the cutting mat is not laid out for a window as narrow as 390.

**UI-128 · A card made from one photo** - *Partly met* · user

- File > "Make a card from a photo…": the photo is printed on a new card, and parts of it are cut from a second print and glued back where they were. Two sliders: "Cut-outs" (right = more; it only ever adds) and "Skill" (the ladder). Parts can be clicked on and off. People and animals first; never a face by itself, a wall or a blur (docs/AUTO_CARD.md).
- The pieces are glued from the farthest to the nearest.
- Source: owner, 26 Dec: "I give you a photo, then you use segmentation to select differnent parts of the card that are cut out and placed back on the photo."; "it would be one slider for number of cutouts and another for quality/skill"; "make sure that pieses are added in the correct order".
- Test: `parts/__tests__/parts.test.ts`, `backend/tests/parts_test.py`, `tests/ui/autocard.mjs` (real AI, real clicks).
- Since 27 Dec a small depth model says which piece is nearer (docs/AUTO_CARD.md, "Which piece lies on top"); without it the outlines do. The owner said yes to its download, "here and on my other computers".
- Each cut-out has a white paper border (0.75 mm to start with, 0 to 4) and lies a little beside its place in the photo (up to 1.5 mm, 0 to 5), as the owner asked on 27 Dec: "Can you give the cut outs some margin/boarder? And offset them randomly a tiny bit from original position". The owner on the first pictures, with 1.5 mm: "The White boarder is great, but it needs to be about half as thick"; halved the same evening.
- Second round (26 Dec): the pieces are cut close to the subject at every skill, and no strip of the photo's background is left around them. Owner: "For the cut outs you need to replace the boarder and cut closer to the subjects". Check: `build/__tests__/marginBleed.test.ts`, `parts.test.ts` ("cuts close"), `backend/tests/parts_test.py` (the outline is moved to the edge in the photo).
- Third round (26 Dec): the photo is taken apart from the front to the back and what was behind each piece is painted, so a tree behind a person is whole and the person bends over it; the pieces are ripped; things that overlap are chosen first. Owner: "I think we need to use image gen to fill in the photo where we cut stuff out. And I think it's better to rip than cut out since rip boarder makes it clearer that it's a cutout"; "we can remove the front most item, [...] then we use image gen to fill in [...]. Then we cut out the entire tree and glue it on again"; "How quick is the image gen? Can we use s really quick one?" (2.4 s a layer); "Let's make cut out method selectable" (all eight, ripped to start with); "Overlapp is super important when determining priority of cutting something out". Check: `backend/tests/peel_test.py`, `parts.test.ts`. "I think under a minute is preferable and add a progress bar if possible": the first card after a start 31 to 40 s (56 s the very first time), was a bit over a minute; a bar says what is being done (`progress.tsx`).

**UI-131 · A hand holds the folded card by its edge** - *Partly met* (not yet judged) · deduced

- In the 3D card view the hand takes the front by its free edge, fingers on top and thumb under it, about 17 mm in, stays on it the whole way round and lets go when the card lies still. The wrist turns a little as it goes. A swing opens or shuts in 1.3 s (a short one in 0.45 s or more). Dragging is as before.
- Weak: the same flat paper hand, so the grip is only seen by what covers what; lower cards and cards folded at the top were not filmed.
- Test: `ui/pages/card3d/__tests__/edgeHand.test.ts`.

**UI-132 · No grey ghost on the table while the card swings** - *Partly met* (not yet judged) · deduced

- The hard grey shapes beside a swinging card came from the two points of sky that its one pass had. While a standing card moves those points are now taken high up; a still picture takes the whole sky as before.
- A faint narrow shadow can still be seen on the far side: the real shadow of the second (fill) lamp, drawn with a hard edge while the card moves. Left in.
