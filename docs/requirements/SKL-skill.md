## Skill (SKL)

The skill ladder (five named levels, no gating), the master and per-category skill mixer, material quality, and how skill shows in the cursor and the UI. 74 requirements (19 met, 21 partly met, 21 designed, 4 planned, 1 standing rule, 8 superseded).

**CUT-199 · A piece across the card's torn edge tears on a line of its own** — *Partly met* (owner: this session) · user

- A piece that lies across the torn edge of the card is torn there too, but as a sheet of its own: its line follows the card's tear loosely, inside or outside it, and is torn as its own paper (its fibre length, core, colour). Where it ends inside the card's line the card's torn core shows in front of it; where it reaches outside it hangs over the table with its own shadow. Tape across the torn edge: masking tape tears there too, short and ragged and close to the card's line, washi a little further off; clear, duct and electrical tape do not tear with paper and stay whole, hanging on over the table. Cut and burnt card edges, cards without a tear, and pieces let stick out over the edge are as they were.
- Source: 23 Dec, the owner on a photo of a torn heart with letters across the torn edge: "The letters tear shouldn't align perfectly with the tear in the card as it's a different element and often a different material", and "The tear looks amazingly realistic overall though" (so the look of the tear stays).
- Check: Tear the demo card as a heart, put the lettering across its edge and look at Standard, 3D paper and a photo at Daycare, Weekend crafter and God-like.
- Evidence: Built 23 Dec. `app/src/build/ownTear.ts`: the card's torn line (`cardEdgeAt`, the one Standard draws) moved by a slow wobble of the layer's own seed, up to 2.2 / 1.5 / 0.9 / 0.3 mm from Daycare to God-like, never more than 0.6 mm into the piece, and torn as the piece's paper by the rule of a torn half from the desk (`keptPiece.ts`). `app/src/engine/Engine.ts` hands every view these pieces, with a layer that trims itself and is torn along those runs, so Standard, 3D paper and the photo draw the same line; a layer being moved keeps the card's trim until it has lain still for 160 ms; on screen the tearing runs in a piece worker (`build/worker/handler.ts` 'kept', the very same pieces as here), an export or a photo tears at once. Tape: `tapeTear` in the same file (the pieces' stray times 0.4 for masking and 0.6 for washi, with short ragged teeth), read by Standard's keep pass (`render/cornerKeep.ts`, colour and heights put back beyond the line, over the strip's own box) and by 3D paper and the photo (`three/scene3d/build.ts`, the strip cut and ended on that line). Test `build/__tests__/ownTear.test.ts` (three of its first five checks failed first, and three of the four on tape; the others guard what must not change): the line strays from the card's both ways, by more than 0.3 mm on average at Weekend crafter and less at God-like; it never takes more than 1.5 mm beyond the card's line, at Daycare either; the band of its tear is its own paper's in 3D paper and the photo, and its pieces keep their paper in Standard; none of the three views trims it at the card's line; a cut card, a piece away from the edge and one that sticks out keep the very same objects; the worker tears to the very same pieces; masking tape strays from the card's line less than washi, 3D paper and the photo end it on its own line, clear tape hangs whole beyond the card in both, tape on the card or on a cut card is untouched. Pictures before and after at three levels, Standard, and tape in Standard and 3D paper: `docs/research/torn-pieces/`. By hand (`app/tests/shapes/tornHands.mjs`, mouse in a real browser): dragged onto the edge, turned, scaled, Ctrl+Z, Ctrl+Y, off and back: torn 0.25 to 0.4 s after each drop with no frame over 50 ms; the tearing itself takes 60 to 160 ms for a shape or the lettering and 0.75 s for the tree at twice its size, in the worker; saved to a file and opened again it is the very same picture (`by-hand.txt`).
- Looked at 25 Dec (Standard, 3D paper, photo; Daycare to God-like): the pieces' lines differ from the card's in all three, foil and tissue included. One fault found and fixed: in Standard with no table shown a rectangular card is drawn straight, and pieces across it were torn all the same; now they are torn only where the card is (test `ownTear.test.ts`, a sixth check). That also straightens such pieces on cards saved since 23 Dec, in that view and its pictures.
- Missing: the program has no felt or cloth sheets (duct tape is the only cloth), so there is nothing of those to tear; clear tape over the table hardly shows in 3D paper (as clear film does). A letter the line goes through loses at most 1.3 mm more than the card's own trim took (Daycare, three seeds in the test; 1.5 allowed).

**SKL-01 · Overall card-maker skill** — *Met* (owner: build order) · user

- The user can set an overall skill level for the card maker.
- Source: U014, 18 Dec.
- Check: One master skill control changes the craft quality of the whole card.
- Evidence: contact design §6.1-§6.2 master fader (design notes, not in repo); build order model-mixer W1, ui-mixer W3 (design notes, not in repo); today: per-piece skill only (`app/src/ui/panels/PropertiesPanel.tsx:206` CutSection). Missing: No card-level skill in the model or UI.
- 27 Dec 2026: The overall Skill slider of Style > Every piece (UI-99) is the card's master: one undo step a drag, in both interfaces. Tried in Edge at 1280 and 390.

**SKL-02 · Per-category skill faders like a mixer** — *Met* (owner: build order) · user

- The user can also set skill per category with individual faders, like a volume mixer, alongside the overall skill.
- Source: U014, 18 Dec. 'a bit like a volume control where you can set a slider for overall skill level as well as individual category'.
- Check: A skill mixer shows a master fader plus per-category faders (e.g. cutting, gluing); moving one category changes only that aspect.
- Evidence: contact design §6.2 channel faders (design notes, not in repo); build order ui-mixer W3 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: All settings: "Each task on its own" under Skill has seven faders (app/src/model/tasks.ts, ui/panels/TaskFaders.tsx); a fader not moved follows Skill, a moved one shows a notch where Skill is. Tests: state/__tests__/taskLevels.test.ts.

**SKL-03 · Master plus additive channel trims** — *Designed* (owner: build order) · deduced

- The card-maker skill is one master fader plus per-category channel faders combined additively: each channel = clamp(master + its trim), trims are stored in [−1, 1], and moving the master away and back restores every channel exactly.
- Source: Deduced from contact design §6.2 (D13); contact design open questions O4: Direct design of U014 ('overall skill ... as well as individual category, a bit like a volume control').
- Check: `maker.test.ts`: additive combine, reversible master moves, channels reach 0 and 1.
- Evidence: contact design §6.2 (D13), O4 additive trims (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: Not built as written: a moved fader holds its own level (Project.pieceDefaults.tasks) and is not a trim added to the master (the card-maker task of 27 Dec: each follows the master until it is moved).

**SKL-05 · Seven natural channels incl. Materials** — *Partly met* (owner: build order) · deduced

- The skill mixer channels have natural names (Cutting, Gluing, Spreading, Pressing, Placing, Tidiness, and Materials) and every channel drives at least one model parameter.
- Source: Deduced from U014 (18 Dec); U049 (18 Dec); build order: wave-1 model-mixer brief amendments 4, 6; build-order decision 18: Per-category skill must actually change something; names follow the craft steps.
- Check: CHANNEL_PARAMS has at least one row per channel; UI shows these names.
- Evidence: contact design §6.2 six channels (Cutting, Gluing, Spreading, Pressing, Placing, Tidiness) (design notes, not in repo); build-order decisions 18, 20: add a Materials channel (design notes, not in repo). Missing: Materials is not in the wave-1 model-mixer brief yet (the build-order decision 20 patch is not applied).
- 27 Dec 2026: Seven faders: Cutting, Gluing, Lettering, Materials, Tidiness, Taping, Placing (Taping and Lettering by the card-maker task; pressing and spreading go with Gluing).
- Note: Materials channel added by U049. Replaces: SKL-04 (Five or six mixer channels).

**SKL-06 · Materials channel follows the master** — *Partly met* (owner: build order) · deduced

- The mixer has a Materials channel that follows the master and sets the grade of the chosen paper, print, glue and tool (thickness uniformity, flatness, coating, print quality, glue grade, blade sharpness) without ever swapping the chosen type.
- Source: Deduced from U034 (18 Dec); U049 (18 Dec); contact design context ADDED REQUIREMENT (quality of the materials); build order: integration context ADDED REQUIREMENT materials; build-order decision 18: The developer's placement of U049 ('skill level should also affect the quality of the materials used') in the mixer, so a pro cutter can use cheap paper.
- Check: Materials trim moves only material-quality parameters (isolation test as M3); the paper/glue/tool selection is unchanged at every value.
- Evidence: build-order decisions 18, 20 (design notes, not in repo); render-defaults design C.6 leaves material quality to the mixer Materials channel (design notes, not in repo). Missing: No design; the wave-1 model-mixer brief is not patched.
- 27 Dec 2026: The Materials fader sets paper grade: thickness, evenness, curl, yellowing, show-through, home-print faults. Glue grade goes with Gluing; blade sharpness still goes with Cutting.
- Note: Material-quality values should feed existing paper, print and glue models through parameters, not new shaders (render-piece is at its compile cap). Replaces: The six-channel mixer of the contact design (§6.2).

**SKL-07 · No Peeling fader; Tidiness sets care** — *Met* (owner: build order) · deduced

- The skill mixer has no separate Peeling fader; how carefully a piece is peeled comes from the Tidiness channel.
- Source: Deduced from U014 (18 Dec); build order: build_plan D8 A1; build-order decision 9 A1: The user wants a volume-control mixer; fewer faders are easier to use.
- Check: Mixer shows Cutting, Gluing, Spreading, Pressing, Placing, Tidiness (+ Materials); peel care follows Tidiness.
- Evidence: build order D8 A1; model-mixer amendment 4 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: No Peeling fader; tears and peel marks take the Tidiness level (state/peel.ts, state/moveRecorder.ts, fx/tear.ts).
- Note: Replaces: SKL-08 (Peeling care from a Peeling channel); mark design assumption A1 (a Peeling channel).

**SKL-09 · Fader re-follows master when dropped near** — *Met* (owner: build order) · deduced

- Dragging a channel fader and dropping it within 0.04 of the master returns it to following the master, with a click and a follow pip.
- Source: Deduced from contact design §6.2; contact design brief ui-mixer: Serves U014's mixer usability.
- Check: CardMakerSection test: follow snap at 0.04.
- Evidence: contact design §6.2 0.04 follow snap; ui-mixer brief (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: A fader let go within 0.04 of Skill follows it again (TaskFaders.tsx letGo), tried with the mouse. The notch goes; there is no click sound.

**SKL-10 · Ghost tick for pinned channels** — *Designed* (owner: build order) · deduced

- A channel pinned at 0 or 1 by the master shows a ghost tick at its wanted value and returns there when the master comes back.
- Source: Deduced from contact design §6.2 (CR-18): Serves U014's mixer behaviour.
- Check: `maker.test.ts` 'pinned ghost value'; UI shows the ghost tick with no 'held' text.
- Evidence: contact design §6.2 ghost tick (CR-18) (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: Does not arise while a fader holds a level and not a trim (SKL-03).

**SKL-11 · Made-by presets move only the master** — *Designed* (owner: build order) · deduced

- 'Made by' preset chips move only the master (keeping trims); 'Reset channels' and 'Reset to style' are separate explicit actions.
- Source: Deduced from contact design §6.2 (CR-15); contact design §6.6: Serves U014; presets must not silently wipe per-category choices.
- Check: CardMakerSection test: chips move the master only; Reset channels clears trims.
- Evidence: contact design §6.2 (CR-15), §6.6 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: Not built (no made-by chips).

**SKL-12 · Mixed marker on the master** — *Partly met* (owner: build order) · deduced

- When the mean of the channels differs from the master by more than 0.2, the master shows a mixed marker and offers 'Move overall to match'.
- Source: Deduced from contact design §6.2 (CR-19): Serves U014: the overall level stays truthful when channels are trimmed.
- Check: `maker.test.ts` mixed marker; UI test.
- Evidence: contact design §6.2 mixed marker (CR-19) (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: A line under Skill names the tasks that differ and their levels, in both interfaces; there is no "Move overall to match".

**SKL-13 · Continuous master, soft-snap on release** — *Partly met* (owner: build order) · deduced

- The master skill slider is continuous with the named levels as ticks, its label shows the nearest name with '+' or '−' between stops, it soft-snaps to a stop within 0.02 only on release, and PgUp/PgDn, arrows and typed values work.
- Source: Deduced from contact design §6.1 Slider; contact design open questions O20; build order: wave-1 model-mixer brief gate M11: Serves U034 (named skill levels) and U014.
- Check: Fader tests: soft snap on release only; PgUp/PgDn jump stops; skillLabel '+'/'−'.
- Evidence: contact design §6.1 slider, O20 soft snap (design notes, not in repo); helpers exist: `app/src/model/skill.ts` skillLabel / nearestStop / formatSkill. Missing: Master slider, soft snap on release, PgUp/PgDn.
- 27 Dec 2026: Continuous, "+" and "−" between the levels, five level buttons, arrow keys; no soft snap on release.
- Note: The design had ten stops; there are now five (U050).

**SKL-14 · Per-piece fields override channels** — *Partly met* (owner: build order) · deduced

- A per-piece skill field (cut skill, glue pressure, glue evenness) replaces that channel for the piece, and a per-piece physical field (amount, mess, lift, wrinkle) replaces the parameter with the note 'Set here: Card maker ignored for this piece'.
- Source: Deduced from contact design §6.4 per-layer rule (D16): Serves U014 alongside existing per-piece controls.
- Check: `maker.test.ts` per-layer fields; LookSections shows the override note.
- Evidence: contact design §6.4 per-layer rule (D16) (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: A skill set on a piece is its skill for every task, and a value stored on a piece wins over the faders. No "Set here: ignored" note.

**SKL-15 · Style looks like itself at its profile** — *Partly met* (owner: build order) · deduced

- Each style looks exactly like itself at its own maker profile: a card with no maker settings builds identically to one whose maker equals the style profile.
- Source: Deduced from contact design §6.4 pivot (F19, D14); contact design §11.4 M1: Serves U001 (styles) and U039 (defaults usable untouched).
- Check: Gate M1: all 10 styles × 3 kinds give the same build keys; applyMaker at the profile is Object.is-identical.
- Evidence: contact design §6.4 pivot, gate M1 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: A card with no task levels and no overall level of its own is the style itself; there is no per-style maker profile.

**SKL-16 · No maker settings means no change** — *Met* (owner: build order) · deduced

- With no maker settings on a card, the resolved look of every style, layer kind and layer override is exactly what it was before the skill mixer existed.
- Source: Deduced from build order: build_plan D10, D18; build order: wave-1 model-mixer brief gates (lookParity): The mixer must not change existing cards until the user moves a fader.
- Check: `lookParity.test.ts` deep-equals a fixture; pivots return Object.is-identical values at the profile.
- Evidence: build order D10 lookParity gate (model-mixer W1), D18 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: With no task levels every look resolves as before, in every style (taskLevels.test.ts); samples.test.ts passes.

**SKL-17 · Style masters placed by who makes them** — *Partly met* (owner: build order: W1 model-mixer S0a) · deduced

- Each style's master skill is placed on the ladder by who would make that card (kindergarten style at Kindergarten, silhouette and victorian near the top), and each style's Cutting channel equals its converted cut skill so the cut look survives the remap.
- Source: Deduced from contact design §6.3 STYLE_MAKER (D15); contact design open questions O17: Serves U001 (styles) and U034 (named ladder).
- Check: Self-test 'Cutting channel = converted style cut.skill' for every style.
- Evidence: STYLE_SKILL puts every style on the ladder (app/src/model/styleIds.ts:38-50: kindergarten 0.25, cutglue 0.5, silhouette 0.72, victorian 0.75). It is read by app/src/model/styles.ts (11 `skill: STYLE_SKILL.<id>` reads) and app/src/model/defaultsSkill.ts:35. Tests 'look.cut.skill is STYLE_SKILL (one table)' and "keeps each style's cut look (ladderToResearch(new) = old), except kindergarten" (app/src/model/__tests__/styleDefaults.test.ts:168,175) pass, and the ladder-to-research readers (cut/index.ts:84 skillScales, build/shapes.ts:626, render/Renderer.ts:972, render/imperfections.ts:60, fonts/paperFonts.ts:711) are pinned by model/__tests__/cutSkillReads.test.ts:54-86. Missing: there is no STYLE_MAKER and no Cutting channel yet, so the self-test 'Cutting channel = converted style cut.skill' cannot exist; model-mixer S0a adds STYLE_MAKER[id].master = STYLE_SKILL[id] by direct equality (W1) and S0c adds the contractSelfTest check (W3).
- Note: The ladder-to-research conversion is in `app/src/cut/index.ts` (skillScales): every style cuts as before the remap except Kindergarten (0.12 to 0.25).

**SKL-18 · Render-time effects live during a drag** — *Designed* (owner: build order) · deduced

- While a mixer fader is dragged, render-time effects update every frame and build-time effects wait for release: a master drag on the biggest demo causes 0 rebuilds while moving, and build-time rows settle within 300 ms of release.
- Source: Deduced from contact design §6.5 drag rule (F1, F2, D26); contact design §11.4 M4: Serves U014 (a live 'volume control').
- Check: Gate M4 per row type.
- Evidence: contact design §6.5 drag rule, gate M4 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: Not built: a fader drag cuts the pieces anew as it moves, as the Skill slider does.

**SKL-19 · One mixer drag is one undo step** — *Partly met* (owner: build order) · deduced

- A mixer fader drag previews live and commits once on release as one undo step; Escape cancels the drag.
- Source: Deduced from U014 (18 Dec); build order: wave-1 model-mixer brief task 3-4; contact design §11.4 M7: Volume-control style faders need live feedback without flooding history.
- Check: `tests/ui/mixer.mjs`: drag commits once, keys work, soft snap on release only.
- Evidence: contact design §11.4 M7 (design notes, not in repo); build order wave-1 model-mixer brief tasks 3-4 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: One drag is one undo step, Skill and faders (tested and tried). Escape does not cancel a drag.
- Note: makerSignal drag events at most 1 per 50 ms.

**SKL-20 · Master moves every channel** — *Met* (owner: build order) · deduced

- Moving only the master from 0 to 1 moves every channel; none is stuck.
- Source: Deduced from contact design §11.4 M9: Serves U014 (overall skill).
- Check: Gate M9 on every style.
- Evidence: contact design §11.4 M9 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: Every fader that was not moved follows Skill (taskLevels.test.ts).

**SKL-21 · Raising the master never adds mess** — *Designed* (owner: build order) · deduced

- Raising the master never increases raggedness, squeeze-out, blotch or lift area, and ridge contrast never decreases with more Pressing.
- Source: Deduced from contact design §11.4 M2: Serves U014: higher skill must look more skilled.
- Check: Gate M2 master sweep on the kindergarten and cartoon demos.
- Evidence: contact design §11.4 M2 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: Not checked.

**SKL-22 · Each channel changes only its own rows** — *Met* (owner: build order) · deduced

- Each channel, moved alone, changes only its own parameter rows.
- Source: Deduced from contact design §11.4 M3; contact design §6.5 CHANNEL_PARAMS: Serves U014 (independent categories).
- Check: Gate M3 unit test.
- Evidence: contact design §11.4 M3, §6.5 CHANNEL_PARAMS (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: Each task moved alone to 0 and to 1 changes only its own fields, in every style (taskLevels.test.ts).

**SKL-23 · Skill effect clearly visible** — *Designed* (owner: build order) · deduced

- Skill is clearly visible: on the kindergarten demo, Daycare vs Master paper artist gives ≥ 3x raggedness, ≥ 5x squeeze-out area and a mean ΔE00 ≥ 3 over glued areas, and Pressing alone and Gluing alone each give ≥ 1 ΔE00.
- Source: Deduced from contact design §11.4 M5: Serves U014 and U045 (low skill genuinely clumsy).
- Check: Gate M5 with the rig light; kid end vs 06 child-squeezing and 01 preschool cutting photos; expert end vs 02 die-cut santa hat.
- Evidence: contact design §11.4 M5 (design notes, not in repo). Missing: Not built or measured.
- 27 Dec 2026: Seen by eye on the demo card (cutting God-like with gluing Daycare is plain to see); not measured.

**SKL-24 · New card 'Made by' slider** — *Designed* (owner: build order) · deduced

- The New card dialog has a 'Made by' skill slider that writes the maker only when it is changed; new projects store maker settings only once the mixer or that slider is touched.
- Source: Deduced from contact design §6.6; contact design §8 new projects: Serves U014 and U022 (new fields absent by default).
- Check: New card created without touching the slider has no maker field.
- Evidence: contact design §6.6, §8 new projects (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: Not built.

**SKL-25 · Character maker presets** — *Designed* (owner: build order) · deduced

- 'More makers' offers 'Like &lt;style>' presets and three character presets: 'Neat cutter, messy gluer', 'Rushed grown-up' and 'Patient model maker'.
- Source: Deduced from contact design §6.6 presets; contact design open questions O13; build order: build_plan D13 (contact O13): Serves U014 (per-category skill made approachable).
- Check: Presets set master + trims; UI test.
- Evidence: contact design §6.6 presets, O13 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: Not built.
- Note: Build order D13 defers O13, so these presets have no wave yet.

**SKL-26 · Placing affects only new layers** — *Met* (owner: build order) · deduced

- The Placing channel affects only newly added layers; existing pieces never move when it changes.
- Source: Deduced from contact design open questions O5: Serves U014 without moving the user's layout.
- Check: Changing Placing leaves existing layer transforms unchanged.
- Evidence: contact design open question O5 (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: The Placing level is read only when a piece is put or fixed down; nothing on the card moves.

**SKL-27 · Untouched maker follows a style switch** — *Met* (owner: build order) · deduced

- On a style switch, maker parts the user left untouched (skill, drying) follow the new style, and touched parts stay.
- Source: Deduced from contact design §8 style switch: Serves U001 (swap style after starting) with U014.
- Check: styleSwitchMaker unit tests.
- Evidence: contact design §8 style switch (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- 27 Dec 2026: An overall level or task level the owner set stays through a style switch; without one the new style's skill holds (skill only; drying is not part of this).

**SKL-076 · The way to the skill from the top of the Style tab** — *Met* · deduced

- In All settings a button over the style cards says the card's overall level and how many tasks differ, and goes to the Skill slider, which is below the styles, more than a window down. Simple has no such button (its count of controls has a ceiling).
- Source: Deduced from the owner's rule that the highest-impact setting is within reach; the card-maker task of 27 Dec.
- Check: Style tab, All settings: one click to the Skill slider.
- Evidence: ui/panels/StylePanel.tsx SkillJump; tried in Edge at 1280 and 390, 27 Dec.

**SKL-29 · Lowest level is Daycare** — *Met* · user

- The lowest skill level is named Daycare.
- Source: U034, 18 Dec. 'Lowest skill would be day care or something like that?'
- Check: The ladder's bottom level (0) is Daycare.
- Evidence: `app/src/model/skill.ts:42` Daycare = 0; test 'has five named levels, Daycare to God-like, evenly spaced' (`skill.test.ts`).

**SKL-30 · Highest level is God-like** — *Met* · user

- The highest skill level is named God-like.
- Source: U034, 18 Dec.
- Check: The ladder's top level (1) is God-like.
- Evidence: `app/src/model/skill.ts:46` God-like = 1; test 'has five named levels, Daycare to God-like, evenly spaced' (`skill.test.ts`).

**SKL-31 · Banned level names** — *Standing rule* · user

- Never use 'Design student', 'Professional designer' or 'Art teacher' as skill level names.
- Source: U035, 18 Dec; U036, 18 Dec (also: work log 7 standing constraints and §4). Follows U035 and U036.
- Check: Neither name appears in the UI or code.
- Evidence: `app/src/model/__tests__/skill.test.ts:12` asserts the banned names are absent; grep of `app/src`: no 'Design student', 'Professional designer' or 'Art teacher'.
- Note: Still valid with the five-level ladder. Checked by the skill test; the planned skillNames test (ui-mixer W3, build order D6) extends the check to every UI string. Replaces: U034: 'design student' as a level name.

**SKL-34 · Five evenly spaced skill levels** — *Met* · user

- There are five named skill levels, evenly spaced: Daycare (0), Kindergarten (0.25), Weekend crafter (0.5), Master paper artist (0.75) and God-like (1).
- Source: U050, 18 Dec. 'There are too many names for skill levels. Drop half of them' (10 down to 5). Kindergarten was kept because the user wrote it right after (U051).
- Check: `app/src/model/skill.ts` holds exactly these five levels, and the UI shows only these names.
- Evidence: `app/src/model/skill.ts:42-46` five levels at 0, 0.25, 0.5, 0.75, 1; test 'has five named levels, Daycare to God-like, evenly spaced' (`skill.test.ts`).
- Note: Replaces: SKL-33 (Ten-level skill ladder); SKL-32 (Paper engineer instead of Art teacher); SKL-28 (Named levels from pre-school to God-like); U034, U036: the ten-level ladder (Daycare, Preschool, Kindergarten, Elementary school, Middle school, Weekend crafter, Scrapbook club regular, Paper engineer, Master paper artist, God-like).

**SKL-35 · Only the renamed level names** — *Partly met* (owner: build order: W1 model-mixer (types.ts:76), W2 csg (cut/ comments and test names), W3 ui-mixer (skillNames deny-list test)) · user

- Use the renamed skill levels everywhere; never the old slider labels such as 'Toddler' or 'Pro'.
- Source: U034, 18 Dec; U035, 18 Dec; U046, 18 Dec; U050, 18 Dec (also: realistic-cutting brief ADDED REQUIREMENTS ladder names; standing-rules note skill-ladder-no-gating; build order skill-name copies table (design notes, not in repo)). 'Remember that we re-named the skill levels'.
- Check: No 'Toddler', 'Kid', 'Grown-up', 'Crafter' or 'Pro' skill label in UI, code comments or tests.
- Evidence: The UI shows only the five ladder names: the stops and the Skill slider ends read model/skill.ts (LookSections.tsx:12,20,180-185; CuttingMat.tsx:1017). Tests: 'the skill stops are the five ladder names in order, nothing else' (uiTextPanels.test.ts:86-92, which bans Novice, Beginner, Expert, Pro and Crafter in panel text), 'has five named levels, Daycare to God-like, evenly spaced' (skill.test.ts:8-13, which bans Toddler, Pro and the dropped names inside SKILL_LADDER), and app/scripts/cut-usability.mjs:39 flags old names in UI text. Fixed 20 Dec: the word 'toddler' is gone from all of app/src (types.ts, cut/context.ts, snips.ts, burned.ts, region.ts, render/imperfections.ts, model/skill.ts), pinned by the deny-list test 'SKL-35' in model/__tests__/skillNames.test.ts (scans app/src recursively outside that file). Missing: the old word 'pro' survives in test names:  Test names still say 'pro scissors keep the requested average margin' (cut.test.ts:62), 'kids leave a wider, uneven margin; pros an even one' (cut.test.ts:119), 'pro scissors / knife follow letter bowls at margin 0' (local.test.ts:150) and describe 'pro scissors' (local.test.ts:188). The deny-list test covers 'toddler' only, not 'pro'.
- Note: Checked 18 Dec: Several of the 'toddler' comments describe the research index (0 = toddler .. 1 = expert), not the ladder, but the check bans the word in code comments too. The UI follow-up already rewords the skill.ts tooltip in the working tree; that is not committed.

**SKL-36 · Skill names live in one table** — *Partly met* (owner: build order) · deduced

- Skill level names exist in exactly one table (`model/skill.ts`) and every UI string reads them from there; the old 'Toddler'/'Pro' labels and duplicated name lists are removed.
- Source: Deduced from U034 (18 Dec); U050 (18 Dec); build order: build_plan D6; build-order decision 6, 16; work log 7 §3 (`CuttingMat.tsx:1079`); work log 8 §2 (SKILL_STOPS); contact design §6.1 one table; contact design §11.4 M11; contact design brief ui-mixer `skillNames.test.ts`: Names changed twice; copies drift.
- Check: `skillNames.test.ts`: no skill-name literal outside `model/skill.ts`; grep finds no 'Toddler'/'Pro' labels.
- Evidence: `app/src/model/skill.ts` single name table (SKILL_LADDER, skillName, skillLabel). Fixed 20 Dec: `SKILL_END_NAMES` (model/skill.ts) feeds the Skill slider ends in `KitGallery.tsx` and `galleryMain.tsx` and the hints in `LookSections.tsx` and `EveryPiece.tsx`; `model/__tests__/skillNames.test.ts` pins it. Added 21 Dec (seen: no): `skillNames.test.ts` 'SKL-36: no level name is typed into code outside model/skill.ts' scans every non-test app/src file (comments stripped) for the five names; the only code hit is the style title 'Kindergarten Art Time' (allowed). Fixed 21 Dec (seen: no): the two UI strings in `glitter/text.ts` (daycareSideways, daycareDirHint) now take the name from SKILL_END_NAMES[0] (same text), and the DEBT allowlist entry is gone from the test; full vitest green, `identity.mjs --check` 175/175. Code has no typed-in level name (the test scans it). Missing: comments and test fixtures (cut/__tests__/gateFixtures.ts LEVEL_NAME) still spell names, which is allowed; the .mjs test scripts (app/tests, app/scripts) also spell them.
- Note: Dropped names now include Preschool, Elementary school, Middle school, Scrapbook club regular and Paper engineer (U050). Replaces: CuttingMat 'Toddler'/'Pro' end labels.

**SKL-37 · One shared ladder, no second ladder** — *Partly met* (owner: build order) · deduced

- One shared skill ladder in `app/src/model/skill.ts` feeds the master skill slider, every per-category mixer channel, the cutting mat and the UI craft level; no second ladder is created.
- Source: Deduced from U050 (18 Dec); standing-rules note skill-ladder-no-gating; build-order decisions items 16, 20 (design notes, not in repo); build-order decision 20: Several ad-hoc ladders (SKILL_STOPS, skillName copies) drifted out of date.
- Check: Code search: all skill names and stops import from `model/skill.ts`.
- Evidence: `app/src/model/skill.ts` imported by `app/src/ui/ai/CuttingMat.tsx:13` and `app/src/ui/panels/LookSections.tsx:12`. Pinned 20 Dec: `model/__tests__/skillNames.test.ts` asserts the five names in one module. Missing: Master slider, mixer channels and UI craft do not exist yet; the wave-1 model-mixer brief still ports a 10-stop ladder (build-order decision 20 patch not applied), a risk of a second ladder.
- 27 Dec 2026: The Skill slider and the task faders exist and use the one ladder; the app's own paper still does not.
- Note: Replaces: build_plan/model-mixer brief: port a ladder from the contact contract with 10 stops.

**SKL-38 · Ladder to research-index mapping** — *Met* · deduced

- The research skill index maps to the ladder by population: research 0 (toddler) = Daycare 0, 0.25 (age 5) = Kindergarten 0.25, 0.75 (ordinary adult) = Weekend crafter 0.5, 1 (expert) = Master paper artist 0.75; God-like 1 = research 1 plus the beyond-human and beyond-physics ramps.
- Source: Deduced from U050 (18 Dec); `app/src/model/skill.ts` RESEARCH_KNOTS, ladderToResearch; standing-rules note skill-ladder-no-gating; `PAPER_MECHANICS.md` §1.3 'Re-key to the ladder'; build order: integration context OVERRIDE five levels; build-order decision 19: Hand-precision data are indexed by who is cutting; the five-level ladder (U050) must reuse them consistently in every tool.
- Check: `skill.ts` unit test: ladderToResearch(0.25) = 0.25, (0.5) = 0.75, (0.75) = 1; every generator converts through this one function.
- Evidence: `app/src/model/skill.ts` RESEARCH_KNOTS [[0,0],[.25,.25],[.5,.75],[.75,1],[1,1]], ladderToResearch, researchToLadder; test 'places the research anchors by who is cutting and round-trips below God-like' (`skill.test.ts`).
- Note: `PAPER_MECHANICS.md` still prints the 10-level names; the code is the source of truth. Stale 'no pipeline uses it yet' removed: SKL-40 and SKL-41 show every cut reader converts through it (cutSkillReads.test.ts passes, 20 Dec). Replaces: SKL-39 (Ten-level research mapping); `PAPER_MECHANICS.md` and insights_contact mapping to the 10-level ladder (Kindergarten 0.24, Elementary school 0.36, Weekend crafter 0.60, Master paper artist 0.90); 10-level ladder (Daycare, Preschool, Kindergarten, Elementary school, Middle school, Weekend crafter, Scrapbook club regular, Paper engineer, Master paper artist, God-like) and every '.9 = Master', '.6 = Weekend crafter', '.24 = Kindergarten'.

**SKL-40 · Ladder converted at a single point** — *Met* (owner: none) · deduced

- Skill is stored on the ladder (0..1, five named levels) inside the model and converted to the research index at a single point where it leaves the model; every non-UI read of the cut skill goes through that conversion.
- Source: Deduced from U046 (18 Dec); U050 (18 Dec); build order: build_plan D18; build-order decision 16; contact design §6.1 two scales (D21); contact design context OVERRIDE (FIVE skill levels): UI shows ladder names while physics is tuned on the research index; mixing units would put wrong values in shaders.
- Check: A code search after W3: every non-UI cut.skill read goes through ladderToResearch, makerRenderValues or cardEdgeSkill.
- Evidence: Style skills are stored on the ladder (model/styleIds.ts STYLE_SKILL, model/styles.ts) and every non-UI reader converts with ladderToResearch where the value leaves the model: cut/index.ts:84 (skillScales, scale.ts:204-207), Renderer.ts:972 (u_skill), build/shapes.ts:626 and fonts/paperFonts.ts:711, while imperfections() takes the ladder value and converts inside (imperfections.ts:60); MASTER_LEVEL is 0.75 (model/skill.ts). model/__tests__/cutSkillReads.test.ts pins it ('no raw cut.skill read outside cut/', 'the research-calibrated readers convert', 'every style keeps its pre-ladder cut look once converted') and passes.
- Note: Checked 18 Dec: The conversion is one function at five reader sites (D18), not one call site. makerRenderValues and cardEdgeSkill from the model-mixer do not exist yet; the card uses CARD_EDGE_SKILL 0.475 (Renderer.ts:51). The old 'Missing' text is stale.

**SKL-41 · Cut skill converted once in the pipeline** — *Met* (owner: none) · deduced

- The cut skill stored on a piece is a ladder value and is converted to the research index exactly once in the cut pipeline; research-calibrated tables take the research value and the beyond-human scale removes gross mistakes and hand jitter toward God-like.
- Source: Deduced from U046 (18 Dec); U048 (18 Dec); realistic-cutting brief ADDED REQUIREMENTS: One conversion point avoids double conversion.
- Check: `cut/index.ts` converts with ladderToResearch; no other cut file converts.
- Evidence: cutPiece converts once: skillScales(cut.skill) at cut/index.ts:84 gives the research index, beyondHumanScale and beyondPhysicsScale (scale.ts:204-207) and puts them in the ToolContext (index.ts:141-146) and the scissors plan (:118-125); every tool then reads ladder, r, human and physics through toolSkill and row (toolRegion.ts:194-214), mistake and jitter rows times beyondHumanScale and physical rows times beyondPhysicsScale (scale.ts:170-191). scale.test.ts 'skill scales of a cut' and 'row kinds: God-like follows from Master' pin it, and tools.test.ts 'God-like: no mistakes at all' passes.
- Note: Checked 18 Dec: Literal check 'no other cut file converts' is not strictly true: scissors.ts:552 (planFromRings, test-only entry) and laser.ts:81 (laserSetupLite) call ladderToResearch, but on a ladder argument, never on an already converted value, so there is no double conversion.

**SKL-42 · God-like scales in the skill model** — *Partly met* (owner: build order: W1 model-mixer (God-like and Materials rows), W3 M2 (peel care), W4 glue-build, W5 glue-wet) · deduced

- God-like has no gross mistakes and no hand jitter (beyondHumanScale(1) = 0) and multiplies each tool's and material's physical limits (minimum radius, kerf, char width, tear fibre wander, grain deflection, laser registration, thickness variation, print resolution) by 0.75 (beyondPhysicsScale(1)), while the tool's material character stays recognisable.
- Source: Deduced from U046 (18 Dec); U048 (18 Dec); `app/src/model/skill.ts` beyondHumanScale, beyondPhysicsScale, GOD_LIKE_PHYSICS; standing-rules note skill-ladder-no-gating; build-order decisions items 14, 17 (design notes, not in repo): U048: 'no mistakes... slightly better than physically possible'. This is the committed numeric form.
- Check: `skill.ts` tests: beyondHumanScale(1) = 0, beyondPhysicsScale(1) = 0.75, both 1 at ≤0.75; every generator applies them.
- Evidence: The scales exist and are pinned: model/skill.ts:89 beyondHumanScale, :91 GOD_LIKE_PHYSICS = 0.75, :97 beyondPhysicsScale. Tests: 'God-like: no mistakes, and slightly better than the tool physically allows; Master paper artist unchanged' (skill.test.ts:25) and 'row kinds: God-like follows from Master' (cut/scale.test.ts:50-54: beyondHumanScale(1) = 0, beyondPhysicsScale(1) = 0.75, both 1 at Master); the scale.test.ts and tools.test.ts God-like tests pass today. Every cut tool applies them: skillScales (scale.ts:204-207) feeds the ToolContext, skillRow kinds (scale.ts:170-191), toolRegion.ts:149-158, plan.ts:89-124, snips.ts:188-192, and torn, burned, knife, folded, decorative and laser all read physics. tools.test.ts:145 'God-like: no mistakes at all' holds for knife, torn, burned, folded, pinking, deckle and laser, and scissors gate G7 (45 of 45 pass) shows 0 tags, bites and accidental slits. Missing: nothing outside cut/ calls either scale (only ladderToResearch is used in build/shapes.ts, fonts/paperFonts.ts, render/Renderer.ts and render/imperfections.ts), so glue, pressing, placing, paper thickness variation and print resolution have no God-like rule (update below). The burned char width also stays at its Master value (burned.ts:396, a fixed-habit row), so not every physical limit is x0.75. Update 20 Dec: outside cut/, the tape strip hand (glue/tapeSkill.ts tapeHand) and the hot-glue string hand (glue/hotStringMap.ts stringHand) already multiply by beyondHumanScale (exactly 0 at God-like); the snowflake shape now also takes it (fonts/snowflake.ts designFlake `human`: layer slip 0 at God-like) and its scissors minimum snip is x beyondPhysicsScale (build/shapes.ts snowflakeMinCutMm: 1.8 mm at Master, 1.35 mm at God-like); test 'God-like: no layer slip...' in fonts/shapes.test.ts, unchanged at <= 0.75. Glue bead minimum widths done 21 Dec: PaintArgs.skill (ladder; glueMap.ts passes look.cut.skill on, allowlisted in cutSkillReads.test.ts) feeds painters.ts physicsOf = beyondPhysicsScale, so squeezeBead minW (0.12 pva, 0.25 glitter glue) is x0.75 at God-like and exactly unchanged at <= 0.75 (scale is exactly 1; the beads' width variation is glue-flow noise, not hand jitter, so beyondHumanScale has nothing to remove there). Test 'squeeze-out bead minimum width takes the God-like physics scale' (glue/__tests__/glueMap.test.ts): skill undefined/0/.25/.5/.75 byte-identical, God-like differs for glitter glue (pva's floor sits below one map cell, so no visible change). Hand-made handling marks done 21 Dec: render/imperfections.ts takes `human = beyondHumanScale(i.skill)` (CPU side only, no shader change) and multiplies the finger-mark amount and the handling-bend probability by it, and gates the pencil/marker trace on `human > 0`; exactly 1 up to Master paper artist (output unchanged), 0 at God-like. Dust, scratches, dents, bow and dye lot stay (the paper's and the room's, not the hand's). Test 'God-like (SKL-42): no finger marks, traces or handling bends' (render/__tests__/imperfections.test.ts). Paper thickness variation done 21 Dec: render/thickness.ts thicknessJitter/thicknessFor (+-4% caliper per piece, deterministic by piece seed, x beyondPhysicsScale: exactly 1 up to Master, 0.75 of the variation at God-like, never removed); consumed only by Renderer.setPaper u_thick of cut pieces (the card sheet and the other u_thick sites at ~2159/2263/2390 still use the constant, <=4% apart); identity baseline re-recorded (76 hash diffs, shading only, with note). Helpers printRegistrationMm(skill, kind) and printDotsPerMm(skill) exist and are tested but NOT consumed (no registration uniform exists and no lpi cap exists; shaders off-limits). Test render/__tests__/thickness.test.ts. Still missing, and nothing to attach a rule to today: (1, now done, see above) paper thickness VARIATION did not exist: thickness is one constant per paper (papers.ts thicknessMm, fonts/common.ts paperThicknessMm), so there is no variation term to scale by beyondPhysicsScale; (2) print resolution: halftoneLpi is a user setting passed straight to the shader (Renderer.ts u_lpi) and print misregistration/wobble lives only in GLSL (render/shaders/piece.ts, paper.ts, glue/shaders.ts), which this job may not edit, so there is no CPU-side decision to scale; (3) pressing and placing have no code at all (no pressing or placing generator exists to scale; placement slip is not modelled).
- Note: 21 Dec (seen: no): placing = `placementSlipMm(skill, seed)` in `app/src/glue/contact.ts` (0 mm at God-like via beyondHumanScale, up to 0.6 mm at Daycare, deterministic, tested) exists but is NOT applied: there is no glue-layer offset hook in glue/ and piece position is state/ (off limits for that stage). Pressing/spread read the skill through glue/contact.ts.
- Note: Checked 18 Dec: Stale wording: 'nothing outside skill.ts uses the scales, so God-like cuts still make mistakes' is no longer true for cuts. The glue, pressing and placing part is build-order decision 17 and belongs to the mixer and glue waves.

**SKL-44 · No skill gating of anything** — *Partly met* · user

- All tools are available at every skill level; skill never gates a tool or feature.
- Source: U034, 18 Dec (also: contact design §6.1; contact design §11.4 M11; contact design brief ui-mixer `noGating.test.ts`; standing-rules note skill-ladder-no-gating; UI design §5.1, gate A5). 'While it doesn't make sense logically, all tools should be available for all skill levels. Anything else just becomes messy'.
- Check: At Daycare and at God-like, every tool, material and feature can be picked; nothing is hidden or disabled by skill.
- Evidence: `app/src/ui/panels/LookSections.tsx:113-120` every CUT_TOOLS chip, none disabled; `app/src/ui/ai/CuttingMat.tsx:978` every tool offered. Pinned 20 Dec: `app/src/ui/level/__tests__/noGating.test.ts` (registries have no level/lock fields and do not import model/skill; no UI line combines a skill read with disabled/hidden/filter). Extended 21 Dec (seen: no): `noGating.test.ts` also pins that no registry row holds a function under any key, that no statement combining a skill read with an option word (tool/paper/glue/option/registry) and disabled/hidden/display none/locked/.filter within a 3-line window exists in ui/, that no CSS rule keyed on [data-skill|level|ladder] hides or disables, and that state/model/build/fonts/sticker never filter CUT_TOOLS/PAPER_TYPES/GLUE_TYPES by skill. Missing: still a static code pin, not a run of every tool at every level in every mode; cut/, render/ and glue/ are not scanned for gating (look thresholds inside generators are allowed).
- Note: Also recorded as: "No tool, paper, glue or option is disabled, hidden or swapped by skill anywhere in the UI or styles; look thresholds inside generators are allowed." Guarded by noGating.test.ts (static pin, SKL-45).

**SKL-45 · Standing no-gating test** — *Partly met* (owner: build order) · deduced

- Every tool is enabled in all three editing modes at every skill level (modes are not skill levels), checked by a standing noGating test in every later wave.
- Source: Deduced from U034 (18 Dec); build order: build_plan D6: No gating applies to modes and skill alike.
- Check: `noGating.test.ts` and M4's E-gate: every tool enabled in 3 modes × every ladder stop.
- Evidence: build order D6 noGating test from ui-mixer W3 as a standing gate (design notes, not in repo). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.
- Note: The D6 wording '3 modes x 10 ladder stops' must become 5 stops. Replaces: build_plan D6 wording '3 modes × 10 ladder stops' (ladder is now 5 levels).

**SKL-46 · Skill sets material quality** — *Partly met* · user

- Skill level also sets the quality of the materials used.
- Source: U049, 18 Dec. It sets the grade of the chosen material (paper, print, glue, blades), never swaps the chosen type.
- Check: Moving skill changes material quality while the chosen paper type, glue and tool stay the same.
- Evidence: Paper and glue wired 22 Dec: `model/look.ts` resolveLook ends with `applyMaterials` (`model/materials.ts`, MATERIALS_VERSION 2), so thickness, evenness, wrinkle, ageing and show-through of the paper and mess, amount and lift of the glue follow the piece's skill. It moves in steps from the level the style was designed for, so a style at its own skill is unchanged, and a value stored on the piece wins. Never changes the chosen paper, glue or tool; ready-made stickers keep their paper. Tests `model/__tests__/materials.test.ts`, `pieceDefaultsParity.test.ts`; pictures: harness scene `skill-levels`. Blades: `cut/scale.ts` bladeSharpnessFor. The unread `tack` value was removed: a piece that did not hold shows as lift and as a slide. Print 22 Dec: `printFaults` (PAP-45). Missing: a print of a higher grade than Weekend crafter's.
- Note: The developer added a 'Materials' channel to the skill mixer.

**SKL-47 · Material quality along the ladder** — *Partly met* · deduced

- Material quality along the ladder: Daycare = cheap, thin, uneven paper and a streaky home print; Weekend crafter = decent office or craft supplies; Master paper artist = archival, perfectly uniform stock and a pro print; God-like = flawless, slightly better than a real material allows.
- Source: Deduced from U048 (18 Dec); U049 (18 Dec); build order: integration context ADDED REQUIREMENT materials: Anchors for tuning the Materials channel.
- Check: Renders at the four anchors reviewed against this description.
- Evidence: The five stops of `model/materials.ts` TABLE, rendered at all five levels at normal size and 200 % and reviewed 22 Dec (harness scene `skill-levels`): Daycare thin, cockled paper with lifted corners, glue smears and drops; Weekend crafter as the style was designed; Master paper artist and God-like flatter and cleaner. A streaky home print at Daycare since 22 Dec (PAP-45). Missing: a pro print that differs from Weekend crafter's.

**SKL-48 · Skill sets glue grade and blade sharpness** — *Partly met* · deduced

- Skill sets glue grade (cheap sticks that dry lumpy, lose tack or wrinkle thin paper at low skill; even, acid-free adhesive at high skill) and tool sharpness (blunt safety scissors or a dull blade with chewed or snagged edges at low skill; fresh sharp blades at high skill; a poorly set-up laser).
- Source: Deduced from U049 (18 Dec); build order: integration context ADDED REQUIREMENT materials: Concrete list for glue and tool quality.
- Check: Low-skill glue shows lumps/wrinkling; low-skill scissors show chewed edges.
- Evidence: Glue 22 Dec: mess, amount and lift by skill through `applyMaterials` (Daycare: smears, drops, squeezed-out beads and wrinkled paper round white glue; from Weekend crafter an even film), see SKL-46. Blades: `cut/scale.ts` bladeSharpnessFor (chewed and snagged edges low down). Missing: a poorly set-up laser.

**SKL-49 · Material-quality effects subtle, never blurry** — *Met* · deduced

- Material-quality effects are subtle at middle skill, never blurry, and feed the existing paper, print and glue models through parameters (existing uniforms) rather than new shaders where possible.
- Source: Deduced from U039 (18 Dec); U049 (18 Dec); build order: integration context ADDED REQUIREMENT materials; build-order decision 18: Defaults must stay usable and render-piece is at its compile cap.
- Check: Default renders at Weekend crafter reviewed; no new PIECE_FS program added for materials.
- Evidence: No shader or program was added: the grade only moves existing parameters (`model/materials.ts`), and `evenness` feeds the existing ink mottle and dye lot (`render/imperfections.ts`) and caliper spread (`render/thickness.ts`). At Weekend crafter every step is 0; the default card and five styles were compared before and after on 22 Dec, nothing blurred or got worse.

**SKL-50 · UI looks more professional with skill** — *Partly met* (owner: build order: L1-L3, UI design) · user

- Changing the skill level makes the UI itself look more or less professionally made.
- Source: U019, 18 Dec. Higher skill gives a neater, more professional UI craft.
- Check: Moving skill from Daycare to God-like visibly changes the UI's craft (wonky to neat).
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.

**SKL-51 · UI craft follows the card's master skill** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- The UI's craft level is the open card's effective master skill on the ladder, unless the user fixes it in View ▸ App look ('Made by the card's maker' by default, or 'Always made by' a chosen level); per-piece skill fields never change it.
- Source: Deduced from U019 (18 Dec); U037 (18 Dec); UI design §5.1; work log 7 §3 (uidesign context, contact O12); build order: build_plan D13 (contact O12); contact design §7 (D18); contact design context ADDED REQUIREMENT (UI signal): 'Changing the skill level should also update the UI to be more professional.'
- Check: Change master skill: UI look follows; with a fixed level it does not.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- Note: The design's list of ten ladder names is superseded by the five-level ladder (U050). makerSignal source 'card'/'fixed'.

**SKL-52 · UI craft can be pinned; no-card fallback** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- The UI look follows the open card's maker skill by default and can be pinned to a fixed level as an app preference; with no card open it uses the last card's value, else a default level.
- Source: Deduced from contact design §7; contact design open questions O12: Serves U019.
- Check: UiSkillPrefs source 'card' | 'fixed'; switching cards changes the UI look; pinning stops it.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- Note: The final UI design sets the no-card default to Master paper artist 0.75 (DEFAULT_UI_SKILL) and makes Weekend crafter 0.5 match today's look (TODAY_LOOK_SKILL), on the five-level ladder (U050). Contact O12 is deferred in build order D13; the UI design covers it. Replaces: SKL-53 (No card open uses Paper engineer).

**SKL-54 · UI craft from child-made to God-like** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- At Daycare the UI looks made by a small child (chunky scissor cuts with snip notches, crooked pieces, lots of tape, marker labels, fingerprints and glue smudges on big sheets, jerky stop-motion); at God-like it is knife-cut, square, pressed flat, held by hidden adhesive or neat photo corners, with smooth motion, but still visibly paper.
- Source: Deduced from U019 (18 Dec); UI design §0, §5.2-§5.3: Defines the two ends of the skill-driven UI.
- Check: Kit gallery snapshots at each level.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.

**SKL-55 · UI craft knobs monotonic with skill** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Every UI craft knob changes monotonically with skill, and today's UI look is the Weekend crafter level (all multipliers 1 there).
- Source: Deduced from U019 (18 Dec); UI design §5.2-§5.3, D4: Smooth, predictable change with skill.
- Check: `craft.test.ts`: knobs monotonic, multiplier 1 at Weekend crafter.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.
- Note: Design anchors use the old values 0.60 (Weekend crafter) and 0.80 (Paper engineer, no-card default); re-anchor on the five-level ladder.

**SKL-56 · Labels keep their font at every craft** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Label lettering never changes font, size or letter spacing with craft; low craft adds only marker mottle, a slight tilt and baseline offset and a heavier stroke.
- Source: Deduced from U019 (18 Dec); UI design §5.6 D11: No layout shift when skill changes.
- Check: Gate H2; snapshots.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.

**SKL-57 · UI tape follows skill** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Tape on UI panels and dialogs follows skill: lots of crooked tape at Daycare, fewer neat square strips at higher levels, hidden adhesive and paper photo corners on dialogs at the top.
- Source: Deduced from U019 (18 Dec); UI design §5.3.1: 'Lots of tape' at low skill, professional at high.
- Check: Tape plan ids stable; snapshots per level.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.

**SKL-58 · Some UI geometry fixed at every craft** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Some UI geometry is fixed at every craft level: the card maker's desk, the viewport selection frame and handles, slider knob positions, text in inputs, and the crash screen.
- Source: Deduced from UI design §5.5, §2.5: Precision-critical parts must not wobble with skill.
- Check: data-craft-geometry='fixed' elements unchanged across craft levels.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.

**SKL-59 · Low-craft UI edges follow the grain** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- At low craft, UI paper edges along the paper's grain run straighter and edges across it are rougher.
- Source: Deduced from U020 (18 Dec); UI design §2.3; UI design context ADDED NOTE anisotropy: Paper is anisotropic, also in the UI.
- Check: Snapshot at Daycare shows grain-dependent edges.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `ui/craft/{craft,craftRuntime,makerSignal,wave}.ts` compute and publish the values (installed in `ThemeProvider.tsx`, View > App look); tests in `ui/craft/__tests__/`, `tests/ui/craft.mjs`.  Missing: no stylesheet reads any --craft-* look variable, so the app's paper does not change with skill; only the pointers and the wave do.

**SKL-60 · Pointer look depends on skill** — *Met* (owner: build order: L1-L3, UI design) · user

- The mouse pointer's look depends on the skill level.
- Source: U037, 18 Dec.
- Check: Changing skill changes the cursor (e.g. a chunky crayon-like pointer at Daycare, a fine precise one at God-like).
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Hand cursors built from `ui/craft` and routed to stylesheets by the craftCursorCss plugin in `vite.config.ts`; `ui/craft/__tests__/cursors.test.ts` (sizes, weight, build time, monotonic, hotspot, contrast, source scan); `tests/ui/craft.mjs`. Replaces handCursor.ts and HandSprite.tsx, which are removed.

**SKL-61 · One cursor module owns pointers** — *Met* (owner: build order: L1-L3, UI design) · deduced

- One cursor module owns every mouse pointer in the app; no other code sets a literal cursor (except 'none', 'inherit' and the crash screen).
- Source: Deduced from U037 (18 Dec); UI design §7.1: 81 cursor declarations in 13 files had to follow skill.
- Check: Source scan T7.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Hand cursors built from `ui/craft` and routed to stylesheets by the craftCursorCss plugin in `vite.config.ts`; `ui/craft/__tests__/cursors.test.ts` (sizes, weight, build time, monotonic, hotspot, contrast, source scan); `tests/ui/craft.mjs`. Replaces handCursor.ts and HandSprite.tsx, which are removed.

**SKL-62 · Every pointer kind at every level** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Every pointer kind the app uses (27: arrow, hand, grab, grabbing, move, text, crosshair, resize directions, rotate, help, zoom-in, not-allowed, progress, cell, scissors, knife, tape, shape, glue, glitter, eraser, eyedropper) exists for every skill level, theme and size.
- Source: Deduced from U037 (18 Dec); UI design §7.2: 'The look of the mouse pointer should depend on the skill level.'
- Check: `cursors.test.ts` existence check.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Hand cursors built from `ui/craft` and routed to stylesheets by the craftCursorCss plugin in `vite.config.ts`; `ui/craft/__tests__/cursors.test.ts` (sizes, weight, build time, monotonic, hotspot, contrast, source scan); `tests/ui/craft.mjs`. Replaces handCursor.ts and HandSprite.tsx, which are removed.
- Note: Design used 10 steps; the five-level ladder supersedes the step count.

**SKL-63 · Pointers range from crayon to precise** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Pointers range from a chunky, wobbly crayon drawing with blunt safety scissors at Daycare to a crisp, precise pointer with precision scissors at God-like, drawn in the active theme's colours.
- Source: Deduced from U037 (18 Dec); UI design §7.2; UI design context ADDED REQUIREMENT cursor: Defines the cursor ladder's ends.
- Check: Cursor sheet ?cursors=1 per theme.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Hand cursors built from `ui/craft` and routed to stylesheets by the craftCursorCss plugin in `vite.config.ts`; `ui/craft/__tests__/cursors.test.ts` (sizes, weight, build time, monotonic, hotspot, contrast, source scan); `tests/ui/craft.mjs`. Replaces handCursor.ts and HandSprite.tsx, which are removed.

**SKL-64 · Pointer hotspot exact at every skill** — *Met* (owner: build order: L1-L3, UI design) · deduced

- The pointer hotspot is exact and identical at every skill, size and theme: wobble is zero at the tip, the ink edge touches the hotspot within 0.25 px, a click lands within 0.5 px of the drawn tip at device scale 1 and 2, and hit-testing never uses the drawing.
- Source: Deduced from U037 (18 Dec); UI design §7.3; UI design context (precision is never compromised): A wobbly pointer must never make clicking imprecise.
- Check: `cursors.test.ts` hotspot checks; interaction test I8.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Hand cursors built from `ui/craft` and routed to stylesheets by the craftCursorCss plugin in `vite.config.ts`; `ui/craft/__tests__/cursors.test.ts` (sizes, weight, build time, monotonic, hotspot, contrast, source scan); `tests/ui/craft.mjs`. Replaces handCursor.ts and HandSprite.tsx, which are removed.

**SKL-65 · Real CSS cursors with a halo** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Pointers are real CSS cursors (no DOM-drawn cursor, so no added latency), with a halo so they are visible on light and dark card areas and every desk.
- Source: Deduced from U037 (18 Dec); UI design §7.4; UI design context; work log 7 §3 (uidesign context: cursor by skill): DOM cursors lag behind the hardware pointer.
- Check: Visual check on light/dark cards in all themes.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Hand cursors built from `ui/craft` and routed to stylesheets by the craftCursorCss plugin in `vite.config.ts`; `ui/craft/__tests__/cursors.test.ts` (sizes, weight, build time, monotonic, hotspot, contrast, source scan); `tests/ui/craft.mjs`. Replaces handCursor.ts and HandSprite.tsx, which are removed.

**SKL-66 · Pointer sizes and build budget** — *Met* (owner: build order: L1-L3, UI design) · deduced

- Pointer sizes are Normal 32, Large 48 and Extra large 64 CSS px with high-DPI images (max 128 px), each data URL ≤ 4 KB, and a cursor set builds in ≤ 8 ms in idle time.
- Source: Deduced from U037 (18 Dec); UI design §7.5, §8 gate T8: Browser cursor size limits and performance.
- Check: `cursors.test.ts` size and URL checks.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Hand cursors built from `ui/craft` and routed to stylesheets by the craftCursorCss plugin in `vite.config.ts`; `ui/craft/__tests__/cursors.test.ts` (sizes, weight, build time, monotonic, hotspot, contrast, source scan); `tests/ui/craft.mjs`. Replaces handCursor.ts and HandSprite.tsx, which are removed.

**SKL-67 · Pointer swaps once per skill change** — *Met* (owner: build order: L1-L3, UI design) · deduced

- The pointer swaps once per skill change, at the midpoint of the UI wave; there are no animated cursors.
- Source: Deduced from U037 (18 Dec); UI design §7.6, D12: CSS cursors cannot tween; several swaps would flicker.
- Check: Wave trace shows one cursor change.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Hand cursors built from `ui/craft` and routed to stylesheets by the craftCursorCss plugin in `vite.config.ts`; `ui/craft/__tests__/cursors.test.ts` (sizes, weight, build time, monotonic, hotspot, contrast, source scan); `tests/ui/craft.mjs`. Replaces handCursor.ts and HandSprite.tsx, which are removed.

**SKL-68 · Hand-made pointer setting and size** — *Met* (owner: build order: L1-L3, UI design) · deduced

- App look settings offer 'Hand-made pointer' (on by default; off uses the system pointer) and a manual pointer size, since the OS large-cursor setting cannot be detected.
- Source: Deduced from U037 (18 Dec); UI design §7.7, §5.1; work log 7 §3 (uidesign context): Accessibility and choice.
- Check: View ▸ App look menu items; turning off shows system cursors.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). Hand cursors built from `ui/craft` and routed to stylesheets by the craftCursorCss plugin in `vite.config.ts`; `ui/craft/__tests__/cursors.test.ts` (sizes, weight, build time, monotonic, hotspot, contrast, source scan); `tests/ui/craft.mjs`. Replaces handCursor.ts and HandSprite.tsx, which are removed.

**SKL-71 · Pieces and tape land slightly crooked by skill** — *Met* · user

- New pieces and tape land slightly crooked, more the lower the skill.
- Source: 22 Dec. "Yes, pieces and tape" (owner; docs/BACKLOG.md).
- Check: Add pieces and tape at Daycare and Master and compare angles.
- Evidence: Pieces: `state/placeByHand.ts` (test `placeByHand.test.ts`: about 1 mm and 2 degrees at Weekend crafter, 3 mm and 8 degrees at Daycare, exact at God-like). Tape: `glue/tapePose.ts` (test `tapePose.test.ts`). Stickers: GLU-127. Lettering: SKL-72.

**SKL-72 · Lettering is set in a line the way the skill level would** — *Met* · deduced

- Cut and glued lettering stands turned, high or low, unevenly spaced and on a line that climbs or sags by skill; readable from Weekend crafter up, clumsy but readable at Kindergarten, exact at God-like. A Wonkiness the user sets wins.
- Source: Deduced from the owner's "Yes, connect it" (22 Dec) and the lettering limits of docs/SKILL_MODEL.md D.2: the quick card already did this, the full program used one fixed wonkiness at every level.
- Check: The same words at the five levels; letters never overlap or swap from Weekend crafter up.
- Evidence: `app/src/fonts/setByHand.ts` (task model `letteringPlacement`), read by `fonts/layout.ts` when the layer stores no `jitter`; the slider and its follow mark in `ui/panels/KindProps.tsx`. Tests `fonts/setByHand.test.ts`.

**SKL-73 · The kit a maker has shows in the work** — *Partly met* · deduced

- A ruler gives straight long knife cuts, a tape dispenser neat toothed ends, a bone folder a sharp fold. The kit never decides which tool may be used.
- Source: Deduced from the owner's "Yes, connect it" (22 Dec); docs/SKILL_MODEL.md D.3 and E.1 rows 9 and 10.
- Check: Long knife sides, clear tape ends and the fold of a card below and above the level where each tool arrives.
- Evidence: `model/skillTasks.ts` kitUse: each piece goes over to the tool at a skill of its own within KIT_RANGE, so moving the slider never changes everything at once (22 Dec; test `skillTasks.test.ts`). Read by `cut/knife.ts` (.25 to .5: straight sides of 30 mm and more keep a quarter of the wander, `cut/strokes.ts` ruledStretches; test `cut/__tests__/ruler.test.ts`), `glue/tapeLook.ts` (.25 to .5; with it clear tape has the dispenser's teeth, square and never jagged; without, scissors; test `tapeSkill.test.ts`) and `ui/pages/foldLine.ts` (.5 to .7 a narrower valley with no soft stretch; test `model/__tests__/pages.test.ts`). Missing: cutting mat, tweezers, scissors blade length and glue nozzle have no reader.

**SKL-74 · Fingerprints and smudges fade with skill** — *Met* · deduced

- Fingerprints and glue smudges are common at Daycare, rare at Weekend crafter and gone at God-like; more Handling still means more of them.
- Source: Deduced from the owner's "Yes, connect it" (22 Dec); docs/SKILL_MODEL.md E.1 row 7.
- Check: The same card at the five levels with Handling at full.
- Evidence: `render/imperfections.ts` printRate follows the `tidy.hands` task (1, .74, .09, .02, 0 of the Daycare rate) for pieces and for the card itself; each print keeps its size and strength. Smudges and prints in wet glue follow the glue mess (SKL-48). Test `render/__tests__/imperfections.test.ts`.

### Superseded in SKL

- **SKL-04 · Five or six mixer channels** (deduced) — superseded by SKL-05. Was: The skill mixer has a master fader plus category faders: Cutting (with a detail level), Gluing, Pressing, Placing and Tidiness. Source: work log 7 §5 (contact design); contact design §6.2 (D12); contact design open questions O3, O14. Note: A Materials channel was added later (U049); not in the work logs. Extended by the user's material-quality request (U049): a seventh Materials channel. The peel design also recommends a Peeling channel (mark design A1).
- **SKL-08 · Peeling care from a Peeling channel** (deduced) — superseded by SKL-07. Was: Peeling care comes from the skill mixer's resolved channels: a Peeling channel if one exists, otherwise the Cutting channel, otherwise the piece's cut skill, plus ±0.15 seeded jitter; drag speed is never used. Source: mark design §2.7; mark design §8 A1; mark design open questions Q15. Note: The peel design recommends a seventh 'Peeling' channel; until then Cutting is used.
- **SKL-28 · Named levels from pre-school to God-like** (user) — superseded by SKL-34. Was: Skill levels have names that run from pre-school through elementary and design student up to God-like. Source: U034, 18 Dec. Note: The example names were superseded by U035, U036 and U050 (five levels).
- **SKL-32 · Paper engineer instead of Art teacher** (user) — superseded by SKL-34. Was: Use 'Paper engineer' as a level name instead of 'Art teacher'. Source: U036, 18 Dec.
- **SKL-33 · Ten-level skill ladder** (deduced) — superseded by SKL-34. Was: Skill ladder of 10 named levels: Daycare 0, Preschool .12, Kindergarten .24, Elementary school .36, Middle school .48, Weekend crafter .60, Scrapbook club regular .70, Paper engineer .80, Master paper artist .90, God-like 1.00. Source: work log 7 standing constraints; work log 8 §2; standing-rules note skill-ladder-no-gating (earlier version); contact design §6.1; contact design open questions O18. Note: Superseded by U050 (drop half the names): five levels Daycare 0, Kindergarten .25, Weekend crafter .5, Master paper artist .75, God-like 1 (`app/src/model/skill.ts`). Superseded by U050 ('Drop half of them'): five levels Daycare 0, Kindergarten 0.25, Weekend crafter 0.5, Master paper artist 0.75, God-like 1.
- **SKL-39 · Ten-level research mapping** (deduced) — superseded by SKL-38. Was: Ladder values map to research skill as .24 to .25, .36 to .5, .6 to .75 and .9 to 1. Source: work log 8 §2 (contact design ladderToResearch). Note: Superseded by the five-level ladder (U050): `skill.ts` maps research 0 to Daycare, .25 to Kindergarten, .75 to Weekend crafter, 1 to Master paper artist.
- **SKL-43 · God-like halves a master's mistakes** (deduced) — superseded by SKL-42. Was: God-like equals research skill 1 with gross mistakes halved (×0.5). Source: work log 7 §5 (contact design); contact design §6.1 (D22); contact design open questions O15. Note: Superseded by U048 (no mistakes, slightly better than physically possible): `skill.ts` beyondHumanScale to 0 and beyondPhysicsScale 0.75 at God-like. Superseded by U048: God-like has no mistakes and is slightly better than physically possible.
- **SKL-53 · No card open uses Paper engineer** (deduced) — superseded by SKL-52. Was: With no card open, the UI uses the Paper engineer level (0.80). Source: work log 7 §3 (contact O12). Note: Superseded: Paper engineer is no longer a level after U050; a new no-card default from the five-level ladder is needed. Contact design §7 still names the removed 'Paper engineer 0.80' level as the fallback.

**SKL-69 · The default skill in the Style tab is the card-maker mixer's overall skill when the mixer lands** — *Designed* (owner: piece defaults build job) · deduced

- The project default skill and the mixer's master fader are the same quantity: when the mixer is built, the master reads and writes it (the attachment type stays a default of its own, because skill never swaps the chosen type), and a piece's Custom skill is what replaces its Cutting channel.
- Source: Deduced from U065 and U014 (18 Dec): one overall skill, not two.
- Check: The model-mixer brief carries the note; after that job, one overall skill control exists and the Follow or Custom rows still work.
- Evidence: Designed on 18 Dec in `docs/PIECE_DEFAULTS.md`. Nothing is built yet.

**SKL-70 · The Roughness slider changes edges visibly** — *Partly met* (owner: owner decisions build, docs/DECISIONS.md) · user

- The Roughness slider range is widened so the high end clearly roughens an edge (today about 0.01 on a 0 to 255 scale at 100 percent); the default stays 0 and the skill ladder order does not change.
- Source: U071 (19 Dec, answered on the questions page), question skill-roughness-slider, answer "Widen the slider".
- Check: Edge roughness metric rises visibly with the slider; God-like stays clean at 0; the ladder gates stay green.
- Evidence: Built 19 Dec (lane C): every tool's roughness factor now comes from one function, `roughFactor()` in app/src/cut/scale.ts: the old 0.6 + 0.8 r up to the middle of the slider (so the default 0 and every style preset, which are 0 to 0.5, keep their exact shapes), then steeper to 3.0 at the top (the old top was 1.4; the whole slider spans a factor of 5, was 2.3). Used by scissors (snips), knife, burned, folded, pinking, deckle, torn and the legacy scissors region. Tests `src/cut/__tests__/roughness.test.ts` (7: the mapping range, strictly rising, continuous, any input; edge spread of a 30 mm disc rises at four levels for scissors and knife; God-like identical at 0 and at 1; the widest setting still gives valid, non-crossing outlines for seven tools). Edge spread (mm, three seeds), slider 0, 0.5, 1: scissors Daycare 1.17, 1.40, 2.72; Kindergarten 0.66, 0.91, 2.09; Weekend crafter 0.19, 0.23, 0.55; Master 0.04, 0.06, 0.19; knife Daycare 0.86, 1.13, 2.63; Master 0.03, 0.05, 0.14. Renders of a star at both ends, all levels, looked at: visible at Daycare, Kindergarten and Weekend crafter, subtle but present at Master, identical at God-like. Not met: the frozen pre-v2 region and wander tables (`toolRegion.ts`, pinned by a golden test) still use the old factor, so the region wander of burned and the other non-scissors tools is not widened (their hand error is); at Master the top of the slider is a fraction of a millimetre. Partly met. Slice added 21 Dec (seen: no): the per-level hand-wander tables now exist in `app/src/model/handWander.ts` (WANDER_TABLE: unevenMm and unevenBias per non-scissors tool at the five ladder stops, from the frozen region lerps through ladderToResearch, God-like x beyondHumanScale = 0; `handWander(tool, ladder)` interpolates). Tests `model/__tests__/handWander.test.ts` (5: rows equal legacyToolRegionParams at Daycare..Master, never grow with skill, God-like zero, lookup hits stops/interpolates/clamps). Wired 21 Dec (seen: no): `cut/toolRegion.ts` legacyToolRegionParams now reads unevenMm and unevenBias of knife, torn, burned, folded, pinking and deckle from `handWander(tool, researchToLadder(sk))` (the duplicate lerp numbers are gone; laser stays 0), so legacyWander, which torn.ts and burned.ts use, reads the table too. The table has no human factor in this read (the tools still multiply by their own beyondHumanScale), so God-like stays 0 wander as before. Daycare..Master output is identical (regionGolden and toolRegion tests green; `identity.mjs --check` 175/175; table values are rounded to 4 decimals, below any pixel). Scissors (cut/snips.ts) untouched. Still not met: the region wander still uses the frozen pre-v2 factor 0.6 + 0.8 r, not roughFactor, so burned and the other tools' region wander is not widened by the slider; that is a deliberate output change for a later job.
- 26 Dec (pieces made from now on, drawV 4; `cut/roughLine.ts`, test `roughLine.test.ts`): above the usual setting a burnt, knife, folded, pinking or deckle edge now also goes in and out in lumps (on a 30 mm disc at Weekend crafter the top of the slider: knife 0.32 to 0.81 mm, burnt 0.86 to 1.12, deckle 0.57 to 0.91). Torn and scissors edges answered the slider already. Up to 0.2 nothing changes. The card's own outline has no slider and is as it was.
