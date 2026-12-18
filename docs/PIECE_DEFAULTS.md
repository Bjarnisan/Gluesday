# Piece defaults (skill and attachment) and a custom picture for the card

Ledger: UI-99 (defaults in the Style tab), UI-100 (follow the default or custom, per piece), UI-101 (a custom picture for the card), DOC-240 to DOC-243, UI-102, SKL-69, RND-150. Source: the owner's messages of 18 Dec: "in the style section I want to be able to set default attachment type and skill level and for each of the layer I can choose between following the default setting or a custom one" and "for the card, I want to be able to choose a custom picture as an option".

Status: designed from the code as it is (the style, resolve, panel and card-picture paths were read); nothing is built yet. The Style tab, the Cut and Glue sections and `layerOps.ts` are being edited by the slider-knob job, so the interface lanes wait for that job to commit; the model lane does not touch them.

## 1. What exists today

- A piece's look is `resolveLook(project, layer)`: style look, then the style's per-kind look, then the piece's own `layer.look` overrides (`model/look.ts`). Lettering also takes a font suggestion for tool and paper (`ui/panels/layerOps.ts effectiveLook`, and the builder's own copy of that rule). No font sets skill or glue.
- The style gives the skill (`STYLE_SKILL`, one number per style) and the glue type (`style.look.glue.type`, some styles differ per kind: Diorama shapes use foam pads, Zine lettering uses a glue stick).
- A piece "follows the style" when it stores no value, and has a custom value when it stores one. The only sign is a small ↺ next to the label; there is no place to set a card-wide value, and no explicit choice.
- The card picture is `Background.imageAssetId`, set with `setCardBackground` (`ui/ai/assetActions.ts`). The Style tab offers it only from a list of pictures already in the project ("None (import or generate a picture first)"). The renderer shows it as a centred crop that covers the card.

## 2. Decisions

1. **One stored place for the defaults.** `Project.pieceDefaults?: { skill?: number; glueType?: GlueTypeId }`. Absent, or with no field set, means "use the style"; an empty set is never written (like `groups`). Pieces of kind image, text and shape read it; tape and glue strokes have neither a skill nor a "stuck down with".
2. **Order of precedence** (this is the user-visible rule): the piece's own value, then the project default, then the font's suggestion, then the style's per-kind value, then the style's value. The project default is the owner's explicit choice, so it also beats the style's per-kind values: set "Foam pads" and every piece, including Diorama shapes, follows it.
3. **Follow or custom is the piece's own override, nothing more.** Custom = the piece stores the value (also when it equals the default today: it then stays when the default changes). Follow = the piece stores nothing. No new field on layers, so every saved project keeps its meaning.
4. **Where the choice lives for a piece.** In the Cut section, directly above the Skill slider, and in the Glue section, directly above "Stuck down with": two chips, **Follow default** and **Custom**. While a piece follows, the control shows the default's value, a line says "Using the default: Weekend crafter (Style tab)" with a link to the Style tab, and the control is slightly muted. Touching the control switches the piece to Custom with that value (one undo step); the Follow chip puts it back. Several pieces selected: the chip shows the common state, or none when they differ ("mixed"); choosing one applies to all. Choosing Custom on a mixed selection keeps each piece's own current value.
5. **Where the defaults live.** A new section **Every piece** in the Style tab, directly under the project style cards (it changes more than the card background does, and the order of the panel follows measured impact). It holds the Skill slider (ends Daycare and God-like, the five stops under it, right = more skilled), the "Stuck down with" chips, one line per default saying where its value comes from ("The style's own" or "Set by you", with the ↺ mark to use the style's again), and, only when some pieces have their own value, "3 pieces have their own skill — make them follow" (and the same for glue). That button clears the piece's own value for that one field on every piece (one undo step).
6. **Style switch keeps the defaults** (they are the owner's choices, like the pieces' own values and the scene sections edited by hand). The status line says so: "your own default skill and attachment kept". Reset all pieces to style does not clear the defaults; it only clears the pieces' own values.
7. **New pieces follow.** A new piece stores no look, so it follows the defaults; nothing is copied into it.
8. **The default skill is the future master fader.** The card-maker mixer (wave 1, model-mixer, ledger SKL-01 to SKL-11) has an overall skill: that is the same quantity. When the mixer lands, `pieceDefaults.skill` is read as the master (the model-mixer role migrates it; there are no users, so no reader for the old shape is needed), the Style tab's Skill default becomes the mixer's overall fader, and `pieceDefaults.glueType` stays here, because skill never swaps a chosen type (SKL-06). The Cutting channel is what a piece's Custom skill replaces. `resolveLook` already takes the project as a whole, so the mixer adds one more step after this one without a signature change; the brief for model-mixer carries this note.
9. **The card picture gets a direct file choice.** In "The card" section, under the existing picture list: a button **Choose a picture…** opens the file picker, imports the file into the project's picture library (the same import as the cutting mat uses, so it is kept in the saved project), and prints it on the card with the existing `setCardBackground` (same paper swap note, same undo). Cancelling the picker does nothing; a file that is not a picture says so in the status line. The list stays for pictures already in the project and its empty text no longer asks the owner to import first. The card shows a small thumbnail and the picture's name, with Choose again and Remove.
10. **Not in this round (written down so it is not forgotten):** moving and zooming the picture on the card (the renderer fills the card by a centred crop; a Fit row with zoom and two offsets is RND-150, needs a few lines in `Renderer.ts` and the zoom job owns that file), a drop target for pictures dragged onto the card section, and a per-kind default (for example "lettering: Kindergarten, pictures: Master").

## 3. Data and code

- `model/types.ts`: `PieceDefaults`, `Project.pieceDefaults?`.
- `model/look.ts`: `resolveLook(project: Pick<Project, 'styleId' | 'pieceDefaults'>, layer, style?)` applies the defaults after the style's per-kind look and before the piece's own values; the font suggestion in `layerOps.effectiveLook` and in the builder must skip a field the project default sets (one shared function for both, so the panel never shows something the builder does not use). Callers that pass only `{ styleId }` (the mat placement in `ui/ai/mat/place.ts`) are found by a source scan test and either pass the project or are on a short, commented allow-list.
- `project/zip.ts`: `normalizePieceDefaults` inside `normalizeProject`: skill must be a finite number and is clamped to 0..1, an unknown glue id is dropped, unknown keys are dropped, an empty result is removed; a second pass returns the same object. `version` is unchanged.
- `state/pieceDefaults.ts` (new): `setPieceDefault(field, value | undefined, label, coalesce?)` (the slider coalesces into one undo step), `makePiecesFollow(field)`, `setFollow(ids, section, field, follow)`, `followState(project, layers, section, field): 'follow' | 'custom' | 'mixed'`, `countOwn(project, field)`.
- `project/styleSwitch.ts`: the status line mentions kept defaults.
- Build keys: a piece's build key already comes from its resolved look; a test proves a change of default rebuilds the pieces that follow it and does not touch custom pieces or tape.
- `ui/panels/StylePanel.tsx`: the section, the card picture row. `ui/panels/LookSections.tsx`: the Follow or Custom row in the Cut and Glue sections. `ui/ai/cardPicture.ts` (new): `chooseCardPicture()` = pick, import, set, with the status messages.

## 4. Gates

1. With no defaults set, `resolveLook` and the panel's effective look deep-equal what they gave before for every style, every kind and several piece overrides (a fixture recorded before the edit): saved projects and exports are unchanged.
2. Precedence: a table test over (style, kind, font, default set or not, piece custom or not) for skill and for glue type.
3. Setting a default changes exactly the pieces that follow it: a headless check on the demo card reads the build keys before and after (custom pieces and tape unchanged) and compares a render crop of a following piece.
4. Follow, Custom and mixed states: ChoiceChips named and in the Tab order; touching the slider while following switches to Custom with one undo step; Follow clears the stored value; "mixed" shows no chip; Ctrl+Z restores each.
5. Style tab section: right = more skilled; at level Simple the section and the Follow or Custom rows follow the interface level rules (basic); in all six app looks at 1440x900 and 1024x700 no overflow and no console errors; the layout rectangles of the rest of the panel are unchanged.
6. Save and load: a project with defaults round-trips; garbage values (NaN, 7, an unknown glue id) are repaired; an old project without the field is byte-identical after a save.
7. Card picture: Choose a picture… with a real file (a generated PNG), the picture appears on the card and in the project library, undo removes the print (and the paper swap), a non-picture file shows the message, cancelling changes nothing, the saved project contains the file and reloads with it.
8. tsc clean; the whole vitest suite; `crash.mjs`, `roundtrip.mjs`, `level.mjs`.

## 5. Open questions (defaults taken; they can change later)

- **PD-1.** Should a default also be settable per kind (pictures, lettering, shapes)? Default: no, one value for every piece; the owner can still give any piece its own.
- **PD-2.** When the default glue is "Loose" (none), Mess, Amount and Lifted edges are hidden on pieces as they are today. Default: unchanged.
- **PD-3.** The Follow chip text shows the value on a line below instead of inside the chip, so the chip stays short in the narrow panel. Default: below.
- **PD-4.** Should the card picture be movable and zoomable now? Default: later (RND-150).
