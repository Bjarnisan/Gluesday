# Simple interface option (owner request U055): the final design

## Amendments after review (18 Dec 2026): these win over the text below

An independent review checked the design against the real code. These amendments are decisions; where they disagree with the text further down, they win. The text below is kept as the working design.

A1. **Build slot.** Simple gets its own wave, now: after the usability commits (done) and before Wave 1 of the build plan. Phase S1 builds the kit, the switch and the M key (lanes A and B) and the permanent e2e (lane H). Phase S2 sweeps the surfaces (lanes C to G) once the edge-handle job has committed its edits to the piece panel files. `level` stays optional (default `simple`, one dev warning) until the last surface lands; then one commit makes it required and turns the coverage test from warn to fail. Every later wave declares levels in its own files and carries the sentence of section 13 in its brief. Interaction gates are headless e2e only (no DOM test library is installed, rule D24); unit tests use pure functions and static markup with `LevelOverride`.

A2. **"Changed" promotion only where the code can know it.** Only piece looks have a per-field baseline (`isOverridden`): there a hidden `all` setting that differs from the style is promoted to `more`. The Render tab and Style > The card know only section-level changes (`changedSections`, `cardDiffersFromStyle`): their hidden `all` rows are not promoted and their chip says "N more settings" plus "(differs from the style)" when the section differs, without a count of changed settings. Gate G9 is read that way. Per-field baselines for the scene and the card are a later item.

A3. **Paper on lettering and shapes.** "Printed on" (the paper material: foil, glitter, kraft...) stays `simple` for every kind, because choosing glitter or kraft letters is a first-card step. Only Age and Wrinkles are `more`. The sentence in section 3 about `hasPrint` is wrong: `hasPrint` hides only the Paper colour row for non-image layers. Glue and Height keep the existing flat-style fold. This answers question Q3.

A4. **Explanations belong to their control.** A disabled-reason, the Lights `LampNote` ("Use a camera") or any note that explains a visible control is shown in Simple whenever its owner is visible (`keepWhen` the owner is disabled by a hidden setting). Test: every `disabledReason` whose cause is a hidden setting is itself visible or carries a peek link.

A5. **Camera "More..." and Room "More..." folds.** The review asked to retire them; the decision is to keep them as `all` rows exactly as audited, because retiring them would lengthen All and undo the audited folds. A chip and an old fold never show at the same level (the chip exists only in Simple, the folds only in All). Add a test that no section shows both. Folding the two into one device stays an open item for the capture waves.

A6. **Baselines and test seams.** The control inventory is re-baselined now that the usability commit has landed, and keyed by a stable id (section id plus field), not by label. Tests set the level with `LevelOverride` or `setLevel('all')` in `beforeEach`; product code never looks at `?ids=fixed` (the rule "ids=fixed implies All" in section 2 is dropped). `?level=simple|all` is a documented dev URL parameter (this session only, never written); the audit kit passes it, or an init script, explicitly. The product default stays Simple.

A7. **Switch name.** The accessible name is "All settings" (the visible label first; the on/off state comes from `aria-checked`). Measure the menu bar at 900, 1024 and 1179 px as well as 1440.

A8. **M key guard.** Ignored when `ui.dialog != null` or `useMenuUi.getState().local != null` (the AI status dialog, the log viewer, the lightbox), while typing and with Ctrl, Alt or Meta; unit tests for both modal paths. M is registered in the shortcuts table so the keyboard list and the View menu read one source.

A9. **Tier tables come from the source.** A script walks each panel in render order and prints id, label and tier; tiers are then edited by hand. One counting unit: a Setting is one labelled control however many options it has; dynamic children (letter chips, palette swatches) are excluded from budgets. Depth of field is `more` on every camera (the rule is the first 2 of the look's primary list, not 3); the Render ceiling stays 12. Group and Ungroup are not counted in "Layers 8" until they exist.

A10. **A chip hides at least two Settings.** With one hidden Setting the row is shown instead. For a glue smear "Last stroke" is `simple`; "Clear" stays where it is.

A11. **Layer rows keep fixed column widths** (grip, thumb, kind icon, name, height buttons, eye, lock) so hiding Lock or Height never moves the name.

A12. **Preference storage.** `gluesday.ui.level` is versioned JSON as designed; the theme keeps its stored form for now. One shared preferences module for theme, level and the planned App look is a later cleanup.

A13. **Cost.** Gate: the re-render counts of a Skill slider drag are the same at Simple and All as today. `Setting` registers in a layout effect only while hidden. Recap lines only in Generate and Export; `contains` lists only in dialogs. `budgets.ts` is a warning test until the tier tables settle, then a gate.

A14. **About.** The About dialog is the same at both levels (it is help, not settings): the Reference library button stays; it gains a short paragraph on Simple and All settings and the M row. The Refs tab keeps its name for now.

A15. **Announcements and focus.** The level change writes the status live region ("Simple: showing the main settings." / "All settings: showing every setting."). A test covers focus repair when the focused control disappears.

A16. **Group layers (U056).** The group design (model, selection, undo, render order, saving) is its own document. Group and Ungroup sit in the Layers toolbar and the right-click menu at both levels and are declared `simple`, as section 9 says.

A17. **As built (21 Dec 2026).** (1) The coverage test is a gate: a surface without a level, or over its ceiling, fails; `level` is required on `Setting` and `Section`. (2) To meet the ceilings some rows moved behind the chips instead of the ceilings going up; most-used rows stayed. Moved to `more`: letter spacing, a photo's print and paper colour, a paper shape's glue (it comes back when it is the piece's own). Moved to `all`: a shape's width and height fields, raise, lower and lock on layer rows (the lock stays on a locked row). (3) The hidden sections a panel's footnote names are links: one click opens that section in place, for this session, with a button to put it away. A changed one reads "Height (changed)". (4) Dialogs with hidden settings that shape the result carry a line under the chip that tells their values. In a dialog a chip says "1 of them changed", without "from the style". (5) Two bars are over their ceiling and stay complete under UI-84: the tabs (6 of 5, History) and the tool strip (9 of 8, Glitter). The ceilings are unchanged and wait for the owner (`awaitingOwner` in `level/budgets.ts`). (6) `app/tests/ui/level.mjs` and `firstcard.mjs` take `--browser` for machines without Microsoft Edge.


Owner request: "a simplified UI option so it's not so overwhelming with all the configuration options to start with". This document joins the mechanism study and the four surface studies (pieces, render, chrome, dialogs) into one design. Nothing is built yet. Where the studies disagreed, section 15 says what was decided and why. The same owner also asked (U056) to "group layers": section 9 says how groups fit.

## 1. What this is, and the seven rules it keeps

Simple is a user preference that chooses what the panels SHOW. It removes nothing and locks nothing.

1. A hidden setting keeps its value and keeps shaping the card. Switching never changes a pixel. The skill ladder (Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like) is never gated: Simple is not tied to any skill name, and Skill is shown in Simple on every piece.
2. Simple shows the high-impact subset in the same order as All. Simple order = All order minus the hidden rows.
3. Defaults look good untouched, no blur, default style Cut & Glue, every slider reads like its title (right = more of it). Simple adds no look of its own.
4. The new switch and the "more settings" chip are cut paper, made from the same tokens as the rest of the UI, and work in all six themes and with Less motion.
5. Plain words. Targets at least 44 px, text at least 13 px, keyboard complete, screen-reader names on everything new.
6. The choice is a user preference like the theme. It is never in a card file, an autosave or an undo step. Its stored form has a version field.
7. Every UI change is tested headless, with vitest next to the code.

Words: users see "Simple" and "All settings". The word "level" is never user-visible for this feature. In code the type is `InterfaceLevel`, so a search never collides with the skill ladder.

## 2. The switch

- Component `LevelSwitch` (new, `app/src/ui/level/LevelSwitch.tsx`, no props). It renders the existing kit `Switch` with label "All settings", accessible name "Show all settings", `keyShortcut="M"`, `size="lg"`, checked when the level is All. Off means Simple.
- Hint: "Simple shows the main settings. Turn this on to see every setting. Nothing is lost: hidden settings keep their values and still shape the card."
- Kit change: `Switch` gets `size?: 'sm' | 'md' | 'lg'`; `lg` is 44 px high, 14 px text, a track slot about 44 x 24 and a hand-cut thumb (`chipPolygon(strHash('switch:All settings'),1.4)`). Colours only from `--ui-input`, `--ui-ink`, `--ui-accent`, `--ui-focus`. `Switch.test.tsx` gains an `lg` case.
- Place: the right cluster of the menu bar (`app/src/ui/menus/MenuBar.tsx`), immediately left of the undo, redo, save and export buttons, `flex:none`. Measured: zero vertical cost at 1440x900 and 1024x700 (the bar stays 66 px). At 1024 px the card-name tag gives way first (it already shrinks with an ellipsis). It is NOT in the status bar (a status line, 45 px) and NOT in App look (App look is about looks of menus and panels).
- Second door: View menu item "All settings" (checked, accelerator M) after "Show cut lines", built like `renderViewMenuItem` (`levelMenuItem(level)` in `menus/actions.ts`). Hint: "Show every setting in the panels. Off shows the main settings (Simple)."
- Third door, inside the panels: the footnote button "Show all settings" (section 4).
- Shortcut: single key M (unused today). Same rules as the other single keys in `viewport/shortcuts.ts`: ignored while typing in a field, with Ctrl/Alt/Meta, and while a modal dialog is open. It is added to the keyboard list in the About dialog.
- First run: Simple. No tour, no modal, no sticky note. The switch is always on screen and every section with hidden settings says so.
- Announcement: the switch announces itself (role switch). M and the menu item also write the status live region: "Simple: showing the main settings." or "All settings: showing every setting."

### Storage and state

- Key `gluesday.ui.level`, value `{"v":1,"level":"simple"|"all"}`. One entry point `normalizeLevelPrefs(raw: unknown)` (garbage, wrong version, missing field all become Simple) is the migration seam. Separate from `ui-theme` and from the planned `gluesday.ui.look`.
- `resolveInitialLevel(search, storage?)`, pure and injectable. Order: `?level=all|simple` (this session only, never written), then `?ids=fixed` implies All when no explicit `level=` (the fixed-id render harness keeps seeing the full UI), then the stored value, then Simple. Read once at module load of `levelStore.ts`, guarded for no localStorage (vitest) and for storage that throws (reads fall back to Simple, a failed write is swallowed, the level still works for the session).
- Own tiny zustand store `useLevel` in `levelStore.ts`: `{ level, peeked: ReadonlySet<string>, setLevel(level, {announce?}), toggleLevel(opts?), peek(scopeId, on) }`. Not in `UiState`, not in the project, not in autosave, not in undo, never sets `dirty`. Only `setLevel` writes storage. `levelStore.ts` imports neither `state/store` nor `model/skill`.
- Reading: one hook `useInterfaceLevel()` that first reads a React context `LevelOverride` and only then the store. Tests wrap in `<LevelOverride level="all" peeked=...>` because zustand v5 static rendering ignores `setState`.
- Changing the level clears every peek (section 3) and adds nothing to the History panel.

## 3. What a control declares: two interface levels, three declared values

Two interface levels (Simple, All settings). The in-between is the per-section chip, not a third global state.

Each control declares one of three values (this is how the surface tables map onto code):

| Declared | Table words | In Simple | In All | Counted by chip |
|---|---|---|---|---|
| `simple` | basic | shown | shown | no |
| `more` | more / section-more | hidden until the section's chip is opened (peek) | shown | yes |
| `all` | more / all-only | hidden, even when the chip is open | shown | no (named in the panel footnote) |

A Section declares `simple` or `all` only. A section that is `all` is not shown in Simple at all (its children never mount) and is named in the panel footnote.

Levels are static for a given piece kind and dialog. A declaration may depend on the kind of piece (this is how `hasPrint` already works: Paper is `simple` for photos and `all` for letters and shapes) but never on the project style, the skill, or any user setting. Flat-style behaviour stays the existing fold (`defaultCollapsed`), which is a separate axis.

### The two escapes (state is never hidden)

1. `changed` promotion. A hidden `all` setting that differs from the style is treated as `more`: the chip counts it and the peek reveals it. "Changed" is the same notion as the round-arrow dot (`ovr(f)`, `isOverridden`, `changedSections`); settings with no style baseline never count as changed.
2. `keepWhen`. A setting may stay visible in Simple while its state is not the default: `<Setting level="all" keepWhen={layer.locked}>`. Used for: the lock icon of a locked layer row; the options of the ACTIVE tool (Brush size while Brush or Eraser is active; Colour match and Only touching pixels while Wand is active); the button of a hidden mat tool while it is the active tool (a shortcut can activate it). Rule: a hidden control whose state is not the default stays visible, and an active tool's options are always shown.

Pure functions in `levels.ts` (unit-tested as a table):
```ts
export type InterfaceLevel = 'simple' | 'all';
export type ControlLevel = 'simple' | 'more' | 'all';
export type SectionLevel = 'simple' | 'all';
export function effectiveTier(declared: ControlLevel, o: { changed?: boolean; keepWhen?: boolean }): ControlLevel {
  if (declared === 'simple' || o.keepWhen) return 'simple';
  if (declared === 'all' && o.changed) return 'more';
  return declared;
}
export function isShown(tier: ControlLevel, level: InterfaceLevel, peeked: boolean): boolean {
  return level === 'all' || tier === 'simple' || (tier === 'more' && peeked);
}
```

### The chip (MoreSettings)

- A 44 px high cut-paper chip button at the foot of the section body, drawn by `LevelScope` when at least one `more`-tier setting is hidden. Collapsed: "3 more settings" (singular "1 more setting"); with changes: "3 more settings, 1 changed"; open: "Fewer settings". Accessible names: "Show 3 more settings in Paper", "Show 3 more settings in Paper, 1 of them changed from the style", "Show fewer settings in Paper". `aria-expanded` true or false. No `aria-controls` (revealed rows are interleaved in All order).
- Optional props: `noun` ('settings' default, 'tools', 'options': "5 more tools"), `contains` (a short plain list shown muted under the count and in the tooltip, for dialogs: "shape, quality, how many"), `recap` (one quiet line while collapsed saying which hidden values are in force, used only where a hidden default shapes the result: Generate "Cut-out ready, Square, Fast, 2 pictures" and Export).
- Peek is session-only (`useLevel.peeked`, scope ids like `props:paper`, `render:mood`, `dialog:generate`), cleared whenever the global level changes, never persisted. Simple stays a deterministic set (tests, screenshots). A collapsed section shows no chip (its children are not mounted).
- Chip-only section: a visible Section that has no `simple` setting but at least one `more` setting is drawn in Simple as its header plus the chip, with no caret (the chip is the expander). This is how Render's Lights, Paper and Room and the Backing section of lettering look. A `simple` Section with no `simple` and no `more` setting (only `all`) hides its frame, lists itself in the footnote, warns once in dev, and fails the coverage test.
- Fold and level are independent axes. Level decides which rows exist; the caret fold (`pp-collapsed:<id>`, `defaultCollapsed` on Glue and Height) decides whether the body shows. No Simple-only fold defaults and no second fold key (one fold memory, no surprise when switching).

### Panel footnote (LevelRoot)

One `LevelRoot id="props|style|render|assets|refs"` per panel body provides the registry, sets `data-level-root`, renders one quiet, non-sticky footnote at the end of the panel body, and repairs focus (section 6). Strings, exact:
- whole sections hidden: `Not shown here: Glue and Height.` (changed section: `Height (changed)`)
- only `all` settings hidden: `A few more settings are only in All settings.`
- both: `Not shown here: Paper and Height, and a few more settings.`
- followed by the button `Show all settings` (flips the global level, 44 px).
Nothing is shown when nothing is hidden. Dialogs and flyouts have no footnote in v1 (their `all` items are maintenance tools, section 10).

## 4. Component API

```tsx
<LevelRoot id="props">
  <Section id="paper" title="Paper" level={hasPrint ? 'simple' : 'all'} ...existing props>
    <Setting level="simple" changed={ovr('printMode')}><Select label="Print" .../></Setting>
    <Setting level="more"   changed={ovr('wrinkles')}><Slider label="Wrinkles" .../></Setting>
    <Setting level="all"    changed={ovr('x')}>...</Setting>
  </Section>
</LevelRoot>
```
- `Setting` (`level` required, `changed?`, `keepWhen?`): one labelled row. It owns the row's companions (the Skill stops under the Skill slider, "natural" next to a colour, the round reset arrow). Shown: `<div className="lv-setting" data-level data-changed>` with `display: contents`. Hidden: renders null and registers `{ key: useId(), tier, changed }` with its scope in a `useLayoutEffect` (so the chip count is right before paint). Pure context consumer: subscriptions equal the number of scopes, not controls.
- `LevelScope { id; title; level: SectionLevel; noun?; contains?; recap?; chip?: 'auto' | 'manual' | 'none'; children }` is the primitive. `Section` in `panels/controls.tsx` is `LevelScope` plus the existing Panel chrome and gets required `level` and `id`. Dialogs, flyouts and the layer list use `LevelScope` directly. `chip='manual'` lets a dialog place `<MoreSettings/>` itself (one scope may span the Cutting mat's side panel and cut bar). `chip='none'` is the quiet scope used for the layer list rows.
- Conditional controls stay conditional in the parent's JSX; an unmounted `Setting` is not counted, so counts equal what All would show for that selection. Disabled controls count normally.
- Why a wrapper and not a prop on kit controls: kit `Slider`, `Select`, `Button` are also used in menus and dialogs where a required `level` would be noise. Why not a central table: it would be one hot file for every wave and goes stale when JSX moves.
- Exempt (`data-level-chrome`): tabs, layer list rows and toolbar buttons, Section header and its Reset button, chips, footnote, status bar, menu bar, view bar, tool strip, menus and context menus. The lint test lists them.
- Required inputs (anything a primary button needs, for example the card name) are always `simple`. A Simple control is never disabled or reshaped by a hidden control. If a reason text must name a hidden cause, the reason carries a link that opens that scope's peek (Render's Warmth: "The device decides the colour. (change in Mood)" opens `render:mood`).
- Rollout safety: the first landing makes `level` optional (default `simple`, one dev warning) so the lanes can sweep their own files in parallel without a red build. The last step makes `level` and `id` required; from then on a missing declaration is a compile error (`npm run typecheck`).

## 5. Hidden but changed: said once, in place, never nagging

- Footer chip carries the count ("3 more settings, 1 changed"). That is the whole signal: no toast, banner, dialog, count on the switch or badge in the menu bar. The card itself is the evidence (switching never changes a pixel).
- "Reset to style" on a section still resets the whole section including hidden values (otherwise a hidden changed value would keep the round arrow lit with nothing visible to explain it). Its hint and accessible name gain, only when hidden changed settings exist: "This also resets 2 changed settings that Simple does not show."
- Reset all pieces to style (Style tab) is unchanged.

## 6. Layout, focus, scroll

- Hiding is instant, no animation (so Less motion needs nothing). A later craft wave may add a short fade that obeys Motion.
- Focus stays where it is. If the focused element is inside a `Setting` that is about to disappear (switching to Simple), `LevelRoot` moves it before paint to: that scope's chip, else the selected tab, else the switch. Switching to All with focus on a chip that vanishes moves focus to the first newly shown setting of that scope. The chip keeps its element while peeking.
- Scroll: before the change the scroll container records its first visible section and its offset; after layout it restores the same offset (within 2 px).
- 1024x700: Properties is only 258 px tall; the first visible section must show its first control without scrolling for every kind. If a footer chip (44 px each) breaks that, the fallback is to move the chip into the section header row.

## 7. What Simple shows, surface by surface (1440x900, default state)

Counting rule: panels count `Setting`s with `data-level="simple"` (the chips, section headers with their Reset buttons, tabs and list rows are chrome and counted separately). Dialogs and flyouts count every interactive element visible at once, including the close X, footer buttons and chips. Today's All counts are in brackets.

- **Photo piece, 11 max (23).** Photo cut-out: Edit cut-out (AI)... Paper: Print, Paper colour with natural, Printed on (Dot size appears only for halftone). Cut: Margin around the subject, Cut with, Skill with its five stops. Position: Rotation, Size. Glue: Stuck down with. Chips: Paper (Age, Wrinkles), Cut (Margin shows, Roughness, Holes inside the shape, New wobble), Position (X, Y, Flipped, Straighten), Glue (Mess, Lifted edges, Amount). Not shown: Height. Order as today: kind section, Paper, Cut, Position, Glue, Height.
- **Lettering, 13.** Lettering: Type your text, Font, Letter height, Letter spacing, Line spacing (chip: Align, Wonkiness). Letter colours: Letter chips, Palette presets, One colour for every letter (chip: swatches, how letters get their colour, Shuffle, Clear). Backing: header plus chip only (Behind each letter, Backing colour, auto). Cut: Cut with, Skill (chip). Position: Rotation, Size (chip). Glue: Stuck down with (chip). Footnote: Paper and Height.
- **Paper shape, 7.** Paper shape: Shape, Shape colour with mix it up (chip: W, H). Cut: Cut with, Skill (chip). Position: Rotation, Size (chip). Glue: Stuck down with (chip). Footnote: Paper and Height.
- **Tape, 6.** Tape: Kind of tape, Length, Colour, Width (Pattern when the kind has one). Position: Rotation (chip: X, Y, Flipped, Straighten).
- **Glue smear layer, 4.** Glue kinds, Paint more, Clear, Brush for new strokes (chip: Last stroke). Position section is `all`.
- **Several pieces, 9.** Note plus Group these pieces. Paper (only when a photo is in the selection): Print, Paper colour, Printed on. Cut: Margin (photo selections), Cut with, Skill. Glue: Stuck down with. Height not shown.
- **Layers, 8 fixed controls.** Toolbar: Bring forward, Send backward, Duplicate, Delete, Group, Ungroup; the Card row; the splitter. Rows: name, hide/show eye, drag; the lock button only on a locked row; the Height buttons not shown. At most 2 buttons per row.
- **Tabs, 5.** Layers, Style, Render, Assets, Refs (exempt, see section 15).
- **Style tab, 7 max (10).** Project style (11 cards); Reset all pieces to style (only when pieces differ); The card: Card colour, Picture printed on the card, Card paper (chip: Age, Wrinkles, Card edge); Card maker (planned, W3): Made by with its five stops (chip: the six channel faders and Materials, More makers, Reset channels); the Render pointer. The "UI: <theme>" suggestion is `all`.
- **Assets, 7.** Import, AI picture, the picture grid, per-picture Cut out, Print as card background, Remove (and its confirm), the AI status line.
- **Refs, 4.** Add (mood board), Pinned pictures, Open the library, Reference categories. "Real photos only" is `all`.
- **Render tab, 12 max (43).** Style's scene; Presets; Mood: mood chips, Warmth, Exposure (chip: White balance, Camera white balance and its named colours); Camera: Change (look gallery), New variation, Type chips, Table with Lying on, Noise, Vignette (chip: Depth of field, Glow and the look's other rows). Lights, Paper, Room are chip-only sections (chip: Lights pad, Direction, Height, Distance, the Lights list with Add a light, Copy, Make main, Remove, On, Kind of light, Colour, Evenness; Paper texture and Handling marks; Room, Room light, Reflections). `all`: Strength, Softness, Casts a second shadow, Room turns, Room rotation, Tree lights, Photographer, Dust, Depth blur, Lens character on the modern camera. Footnote line: "A few more settings are only in All settings." Camera look rule (data, not hand tiering, in `captureUi.controlsFor()`): the sub-look chips (Type, Film, Frame, Copier, Screen, Framing) and Table always `simple`, plus the first 3 of the look's primary list, plus any default-on visible thing (date stamps); everything else `more`, with the pro rows `all`. After capture B and C ship (VHS, CRT, 90s art, Digital render, Old photo) the ceiling is 14.
- **Toolbar flyouts, 3 each.** Shape (shape cards, Colour with mix it up), Freehand cut (Colour), Tape (Kind, Colour with natural), Glue (Glue kinds, Brush size), Letters (nothing). Nothing hidden today; wrapped in `LevelScope` so later controls declare a level.
- **Menus, status bar, tool strip, view bar, context menus: unchanged and complete at both levels.** Ceilings so a regression shows: menu bar strip 12 (six menus, Demo card, undo, redo, save, export, the switch), status bar 3, tool strip 8, view bar 6. View menu gains "All settings".
- **Dialogs (every interactive element at once, including X and chips).**
  - New card 7: name, size, style, Save it first when unsaved, Cancel, Start cutting, X. `all`: "Also switch the app look".
  - About 3: X, Let's cut, one chip (the six less-used keyboard rows). `all`: Reference library button (Help menu and the Refs tab still open it).
  - Open a card 6: X, Open file, saved cards, Find a card (over 6 cards), Restore, Discard. `all`: Save current card, Refresh, per-card Delete.
  - AI server 4: X, Check again, Done, the closed "Details for helpers" fold (already a fold, so no chip in front of it).
  - Export 7: X, file name, Format, JPEG quality (when JPEG), Export, Cancel or Done, one chip (Size 1x or 2x). Recap line: "Made on 2x, JPEG 85%".
  - Make a picture with AI 9: X, What should it make, Ideas, Style, Make, one chip (Ready to cut out, Shape, Fast or Best, How many, Things to avoid), results Cut out, Card background, keep for later. `all`: Seed, Roll, New seed every time, full prompt readout, the seed link and the preview flip. Recap line: "Cut-out ready, Square, Fast, 1 picture".
  - Cutting mat 18 (50). Tool strip: AI select, Brush, Eraser, Undo, Redo, Fit photo and a "5 more tools" chip (Lasso, Wand, Move, Zoom in, Zoom out; keyboard L, W, H, wheel stay live). Picture: Change. AI selection: Auto subject, Plain background. Cut bar: Cut with, Margin around the subject, Skill, Printed on, Cut it out and place on card, Cancel. One chip for the side panel and cut bar (Find by text, Done, New selections, Touch up, Cut line, New wobble). Brush size and the Wand options are `simple` or `keepWhen` the tool is active, so the active tool's setting is never hidden. Simple needs no side-panel scrolling at 1024x700.
  - References 6: Done, Categories, Pictures grid, Filter, Pin; lightbox Close, Previous, Next, Pin. `all`: Real photos only, Reload, Read all, source links.
  - Save as 4. Crash log 5: Copy all, Save as .txt, Go to the last error, Close, one chip (Session, Show). `all`: AI helper log, re-read, open file, show in folder, earlier lines.
  - Confirmations and inline errors are the same at both levels.

## 8. First-card walk-through (proof that Simple is enough; gate G3 scripts it)

1. New card: File, New card (name, size, style, Start cutting), or the empty card's five buttons including Show me an example. All Simple.
2. Add a photo: Import (Assets, File menu or empty card) opens the Cutting mat: pick the picture, AI select or Auto subject, Brush and Eraser to refine, Margin, Cut with, Skill, Printed on, Cut it out and place on card. Lasso and Wand are one chip away (and L, W).
3. Add lettering: T tool or Add lettering; Properties: Type your text, Font, Letter height, Letter colours (chips, presets, One colour), Cut with, Skill.
4. Move and resize: drag on the card; Size and Rotation sliders; arrows nudge; typed X and Y are one chip away.
5. Card colour and picture: Style tab, The card: Card colour, Picture printed on the card, Card paper.
6. Change the style: Style tab cards or Style menu.
7. Save: Save button, Ctrl+S, Save as (name).
8. Export: Export button, Ctrl+E (file name, Format, Export).
9. Group: select several, Group (Layers toolbar, Edit menu, Ctrl+G).
The script runs the whole list at 1440x900 and 1024x700 with Simple on throughout and fails if it ever needs the switch.

## 9. Group layers (U056) and Simple

Group layer design stays in the DOC area. The rules it must follow here:
- Group, Ungroup (Layers toolbar, several-pieces panel, Edit menu, Ctrl+G, Ctrl+Shift+G): `simple`. Grouping is how a beginner moves a composed picture as one.
- Group row: name, expand and collapse, hide: `simple` (list chrome). Drag a piece into or out of a group: `simple`. Lock on a group row: `all` with `keepWhen` locked, like piece rows.
- A group's own panel: Size and Rotation `simple`; X, Y, Flip, Straighten `more`; anything about editing inside a group `more`.
- Declared with a level from its first commit (the required prop and the coverage test enforce it). The group lane edits `LayersPanel.tsx` after lane C's small sweep of that file has landed.

## 10. Menus, flyouts, dialogs, context menus

- Menus and context menus never follow the level (no `level` field on `MenuItem`, with a test). They are commands, they are closed until asked for, and they are the safety net that makes the panel tiers safe: Flip, Straighten, New wobble, Lock, Hide, Copy and Cut are hidden in the panels in Simple precisely because the complete right-click menu still has them. Menu accelerators are global listeners and work at both levels.
- Flyouts: `LevelScope` ids `flyout:glue` etc. Today nothing in them is hidden.
- Dialogs: each has a `LevelScope` with its own chip because a modal blocks M and covers the switch. Form state lives in the dialog's parent component, so an unmounted hidden control loses nothing; a test sets a hidden value in All, switches to Simple and runs the action, and the value still reaches the request or file (Generate shape, Export size, mat Margin shows).
- In All there is no extra fold: everything is shown, so All remains exactly the audited set.
- Existing devices: Camera's "More..." button (`sc-cap-more`) and Room's `<details>` are `all` in code (hidden in Simple, where the chip takes over; peeked means open) and unchanged in All. Open item for capture C: fold them into level declarations and retire the old key.

## 11. Look, accessibility

- Switch and chip: hand-cut chip outlines seeded from their text, `--ui-*` tokens only, visible focus ring, 44 px minimum, 13 px minimum text, text contrast at least 4.5:1 computed from styles in the e2e, one screenshot per theme (kraft, construction, newsprint, holiday, midnight, corkboard).
- Hidden settings are unmounted, so they are out of the tab order and the accessibility tree.
- Names contain the visible words. `M` and the menu item announce through the status live region; `document.activeElement` is never `body` after a toggle by click, key or menu.
- Existing sub-44 px targets elsewhere (menu rows 30 px, dialog buttons 34 px, mat icons 30 px) are a separate kit-wide fix and are not part of this task, except that every NEW element here meets 44 px.

## 12. Tests and gates

Unit (vitest, next to the code, in `app/src/ui/level/__tests__/`): `levelPrefs.test.ts` (normalize and resolve order, blocked storage, `?level` never writes), `levelStore.test.ts` (persist once, peek does not persist, level change clears peeks, failed write swallowed, no import of `state/store` or `model/skill`), `levels.test.ts` (effectiveTier and isShown table including both escapes), `Setting.test.tsx`, `LevelScope.test.tsx` (hidden renders nothing, display:contents wrapper, fail-safe outside a scope, chip wording singular and plural and changed, accessible names, footnote strings, pure `summarize()`), `LevelSwitch.test.tsx` and `Switch.test.tsx` (`lg`), `independence.test.ts` (Simple set identical for the five skill names; no import of the skill model; extend `noGating.test.ts` when the skill lane creates it).
Coverage test `levelCoverage.test.tsx`: a runner in lane A plus one fixture file per surface in `level/__tests__/surfaces/<surface>.tsx`, written by each surface's own lane. For every Properties kind, Style, Render, Assets, Refs, flyout and dialog it renders static markup at `all` and `simple` and asserts: every interactive element has a `[data-level]` or `[data-level-chrome]` ancestor (failure names the element); Simple is an ordered subset of All; no Section is empty; counts within `budgets.ts`; at most 50 percent of All's count on any surface with 10 or more controls; no Simple control disabled by a hidden control (reason text must not name a hidden label without a peek link). `propsOrder.test.tsx`, `sceneOrder.test.tsx`, `styleOrder.test.tsx` hold their order assertions at both levels. Menu tests: View menu has "All settings" (checked follows the level, accelerator M), `MenuItem` has no level; shortcut tests: M toggles, ignored while typing, with modifiers, and while a dialog is open.
`budgets.ts` holds the `targets` below (first-build ceilings; a number may go down freely and goes up only with the owner's OK).

Headless e2e `app/tests/ui/level.mjs` and `app/tests/ui/firstcard.mjs` at 1440x900 and 1024x700. Gates:
- G1 First run Simple: fresh context, switch present, role=switch, aria-checked=false, name contains "All settings", aria-keyshortcuts=M, 44 px; state survives reload; throwing storage still loads Simple and toggles for the session.
- G2 Ceilings: the `targets` list; and at most 50 percent of All on every surface with 10 or more controls; at most one chip per scope; chip-only sections have no caret.
- G3 First-card journey (section 8) completes in Simple without the switch.
- G4 All unchanged: with All on, the inventory equals the baseline (651 controls matched on surface, label and control type) except a whitelist (switch, footnote, chips only appear in Simple); every control reports simple, more, all or chrome, never null.
- G5 Declared everywhere: typecheck with `level` required; coverage test passes.
- G6 Switching never changes the card: `captureCard` before and after toggling is pixel-identical (diff 0.00) in Render view on and off, with a hidden `more` setting (Wrinkles), a hidden `all` setting and a hidden `all` Section (Height) deliberately changed.
- G7 No document side effects: undo stack, History entries and `dirty` unchanged by toggling or peeking; exported file and autosave contain no level text; only `gluesday.ui.level` is written; `?level` and `?ids=fixed` write nothing.
- G8 Order preserved at both levels (Properties: kind section, Paper, Cut, Position, Glue, Height; Render: Presets, Mood, Camera, Lights, Paper, Room).
- G9 Hidden but changed: chip reads "N more settings, 1 changed" with a matching name; a changed `all` setting appears in the peek; the Section reset hint names the hidden changed count; no toast or dialog; reset clears the count.
- G10 Layout stability: menu bar one row, no overlap; first control of the first Simple section visible without scrolling in Properties for every kind and in Style and Render at 1024x700; scroll offset kept within 2 px; toggle takes at most 100 ms to the next frame.
- G11 Accessibility: sizes, focus ring, activeElement never body, M ignored while typing and while a modal is open, live-region text, names contain visible text.
- G12 Looks: one screenshot per theme of switch on and off and of a chip; contrast at least 4.5:1; no animation.
- G13 Independence: Simple set identical for the five skill names; style, theme, App look, Motion and Render view never change the level and the level never changes them.
- G14 Menus complete: every menu bar command (56) and every context-menu row present at both levels.
- G15 Seams: existing audit scripts run unchanged against All via `launch()`'s default init script; `?ids=fixed` opens in All; `launch({level:null})` is a true first run in Simple.
- G16 Briefs: every later wave brief carries the sentence in section 13.
- G17 Hidden values reach the result: values set in All still reach the Generate request, the export file and the cut after switching to Simple.
- G18 State escapes: a locked layer row shows its lock in Simple; an active hidden tool shows its button and options; the Warmth link opens the Mood peek.
- G19 Footnote: strings exactly as in section 3; absent when nothing is hidden.

Audit kit (the headless check library, kept with the design notes outside the repo): `launch({ level = 'all' })` adds an init script storing `{"v":1,"level":"all"}` so all existing scripts keep testing All; `launch({level:'simple'})` and `launch({level:null})` for the new tests; `scrapeControls` reports `level` from the nearest `[data-level]`; `inventory.mjs` writes a level column and a Simple/All count table per surface.

## 13. What every later wave must do

Every later brief (H2 history, H3a, M4 peel and mark modes, ui-mixer W3, capture B and C, L1-L8 including glitter and stickers, workspace desk, the layer-group work) carries this sentence: "Every new control declares a level (`Setting`, `Section` or `LevelScope` `level`; tsc and the coverage test enforce it; menus, list rows and tabs are exempt; a Simple control is never disabled by a hidden control; required inputs are Simple; an active tool's options and any non-default hidden state stay visible)." Defaults for newcomers when unsure: `more` for a polish control, `all` for a maintenance or pro control, never `simple` by accident. The seven-channel skill mixer (ui-mixer): the Made by master with its five stops is `simple` in Style > Card maker; the six faders and Materials are `more`; it must not become a skill gate. Per-piece Pressed, Spread, Glue used and tape Rubbed down: `more`. Laser and die cut chips: `more` in the mat. Glitter and sticker tools: `more` tools from day one (the Glue brush stays in the tool strip).

## 14. What is NOT part of this

- No third global level and no "pin my own settings" (a later wave if the owner asks).
- No hiding or folding of menus, context menus, the tool strip, the status bar, the view bar or tabs.
- No Simple-only fold defaults, no compact preset cards or compact style cards, no compact Style menu in v1 (listed as polish for a later pass; each keeps names and tooltips so nothing is lost).
- No jargon renames (Push, Cross-process, Phosphor mask, "AI ready - GPU", the Refs tab name) and no kit-wide 44 px fix of existing controls: those stay with the audit's deferred list.
- No change to the skill ladder, the card file format, autosave, undo or the History panel.
- No footnote in dialogs and flyouts.

## 15. Where the studies disagreed, and what was decided

1. Switch home: menu bar (mechanism) over status bar chip (chrome). Measured free space, no vertical cost, 44 px fits, the global convention for a workspace switch.
2. Menus and context menus: stay complete (mechanism) over a "More..." row in menus (chrome). The pieces study hides Flip, Straighten, New wobble, Lock and Hide in the panels because the right-click menu has them; folding the same rows in the menu would strand them. Menus are closed until asked for and carry the accelerators. Reopen only if the owner finds the Style menu (17 rows) or context menus too long.
3. Refs tab: stays visible (mechanism: tabs exempt) over hiding it (pieces). Pin-to-mood-board from the library would otherwise pin into a tab nobody can see, and a hidden tab needs fallbacks for stored `rightTab` and deep links for a gain of one control.
4. Layer row buttons: Lock and Height raise or lower follow the level through a quiet scope (pieces) although rows are exempt (mechanism); Lock has `keepWhen` locked.
5. Disclosure device: one chip (mechanism) over caret folds for Lights, Paper, Room (render) and a "More options" fold present in both modes (dialogs). One device, one wording, All unchanged.
6. Three declared values (`simple`, `more`, `all`), because the tables distinguish section-more from all-only and Lights, Paper, Room need rows that show only after the chip is opened. Interface levels stay two.
7. Same control in two places: Printed on is `simple` in the Cutting mat as in Properties (7.19 measured on the card); Brush for new strokes is `simple` like the flyout Brush size (same `glueBrushMm`); Reference categories and Real photos only match between the Refs tab and the library dialog.
8. Measured number beats judgement: Paper colour (10.72, photos and several pieces) is `simple`, above Printed on (7.19) and Margin (9.1), both `simple` in the table.
9. Backing on lettering: `more` (header plus chip) instead of `all`, because legibility over a busy photo is a first-card need.
10. Lights list: Add a light, Copy, Make main, Remove, On are `more` with the list and the pad; only Strength, Softness and Casts a second shadow stay `all`.
11. Fold memory: one set of keys, no separate Simple folds (pieces suggested two).
12. Chrome ceilings, tab counts: the tier table's `more` rows for menus, status bar, view bar and context menus become `simple` (exempt); counts for them are ceilings, not tiers.
13. Counting: panels count `Setting`s; dialogs and flyouts count every interactive element. The Cutting mat is 18 (analysts said 14 and 15) because Printed on is `simple` and two chips are real controls; against All's 50 that is 36 percent.
14. Disabled-by-hidden dependency (Warmth with white balance on Device): fixed with a link that opens the peek, not by making White balance `simple`.
