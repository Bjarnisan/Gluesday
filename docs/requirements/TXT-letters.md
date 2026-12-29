## Lettering (TXT)

Cut-out lettering: 6 to 12 cut-out font styles, a colour per letter, and Wonkiness. 19 requirements (10 met, 4 partly met, 4 in progress, 1 superseded).

**TXT-01 · Six to twelve cut-out fonts** — *Met* · user

- The program ships between 6 and 12 purpose-made fonts in a cut-out style.
- Source: U001, 17 Dec. 'develop a bunch of different fonts, 6 to 12 different ones that follow the style of cut out'.
- Check: The font picker lists 6 to 12 cut-out fonts made for the program.
- Evidence: `app/src/fonts/registry.ts:39-166` (12 cut-out fonts).

**TXT-02 · Twelve cut-out fonts** — *Met* · deduced

- Twelve cut-out fonts: Ransom, Snip Block, Torn Strip, Kinder Wobble, Stencil Cut, Folded Ribbon, Headline, Pinked Block, Puffy Layered, Punch Dots, Origami Facet and Burnt Serif.
- Source: Deduced from work log 1 §3 (`fonts/registry.ts`); work log 2 §3: Concrete set for U001's 6-12 cut-out fonts.
- Check: Font picker lists twelve; fontdebug renders each.
- Evidence: `app/src/fonts/registry.ts:39-166`; `app/src/fonts/fonts.test.ts:431` 'builds valid pieces for every font'.

**TXT-03 · Fonts legible at small sizes** — *Partly met* (owner: build order: tests-gates) · deduced

- Every font is legible at letter heights of 6.5-12 mm in every style.
- Source: Deduced from work log 2 §7 (round 2 fonts): Card text is small; cut effects can destroy legibility.
- Check: Font grid screenshots per style at 6.5 and 12 mm.
- Evidence: `app/src/fonts/fonts.test.ts:357` 'no font throws on tiny letters', :377 'small pinked letters keep their counters open'. Missing: No per-style legibility gate at the small size.

**TXT-04 · Cut letters keep notches and counters** — *Partly met* (owner: build order: W2 csg (O22 lettering detail; legibility guard later)) · deduced
- Note: Checked 18 Dec: G12 is opt-in (CUT_GATES=1); the cutfixes and local tests are in the default suite.

- Cut lettering keeps notches and counters legible (E, M, W, R, A, O) at every skill.
- Source: Deduced from U001 (17 Dec); realistic-cutting brief Tests: Lettering is cut with 0 mm margin through the same cut code.
- Check: `cutfixes.test.ts` lettering cases green.
- Evidence: Counters stay open at all nine ladder levels: gate G12 on HEAD gives 'Cut out' every counter open 36/36 and counter area and facets 36/36 for 'MERRY XMAS' and for 'ABDOPQR' in both hand models (718 of 720 checks), and cutfixes.test.ts:117-135 (kindergarten scissors on letter strokes), :170-186 (decorative blades on lettering) and local.test.ts:69-84 (the notches of an 8 mm E stay open for every tool at skill 0.5 and 1) pass (18 tests). Missing: notches are only tested at Weekend crafter and God-like (kid levels bridge them by design, notchFollow 0-0.35 at Daycare, gates.test.ts:252), W is in no lettering test, and 2 G12 validity checks fail at 12 mm 'ABDOPQR' (ladder 0.5 and 0.625, hole wall under 0.25 mm).
- Update 22 Dec: `cut/__tests__/lettering.test.ts` checks A-Z and 0-9 (W included) at five levels, so scissor lettering stays readable from Weekend crafter up. The owner since asked for Daycare letters to be hard to read (TXT-16).
- Update 23 Dec: small letters could not be read because the fonts drew them shut: in the block font G, g, the bowl of 5 and (at God-like) S were rings at every size and skill, 4 had no hole, and small caps a, e, ø, å were too fat for theirs. Now G, S, 3, 4, 5 and Q have wide openings (`fonts/skeleton.ts` BLOCK_DEFS, ROUND_DEFS) and letters under 9 mm and small caps are drawn with lighter strokes (`fonts/paperFonts.ts` strokeShare). `lettering.test.ts` 'a letter keeps its holes and its open mouths, from 5 mm up' compares the number of holes as drawn and as cut at 5, 8, 12 and 20 mm: none wrong in the block font from Weekend crafter up, under 12.5 % at Kindergarten; a mouth under 0.3 mm counts as shut. Daycare keeps the old closed letters and fat strokes (TXT-16; `paperFonts.ts` drawnSpec, CHILD_VARIANT), point for point as before, and between Daycare and Kindergarten one letter after the other opens; the test 'a small child draws its letters shut' holds about a third of them wrong. The puffy font drew an Å in one blob with its ring and dots too small to cut: from Kindergarten up its ring, dots and accents now stand free of the letter and are larger (`fonts/printFonts.ts` puffyBox), and its letters under 14 mm are drawn thinner so that their holes can be cut; the round 4 of the wobbly font is open (tests 'what stands over a bubble letter, and the round 4'). The ring of an Å was a dot in every cut font: from Kindergarten up it is now a ring with its own thinner stroke and a hole, free of the letter, in the block, wobbly, stencil and origami fonts (`fonts/skeleton.ts` RING; test 'and so in the other cut fonts'). Torn and pinked letters keep the dot. Missing: small a and å and the A of Æ in the wobbly font, small a and å in the origami font, and the puffy B at 5 mm.

**TXT-05 · Colour per letter** — *Met* · user

- Each letter of a text can have its own colour.
- Source: U001, 17 Dec.
- Check: In a text piece the user can set a different colour on any single letter, and it survives save and reload.
- Evidence: `app/src/model/types.ts:203` (letterColors); `app/src/ui/panels/LetterColors.tsx:71`; `app/src/project/__tests__/zip.test.ts:54-65` (round trip).

**TXT-06 · Letter colour modes** — *Met* · deduced

- Letter colour modes: single, alternate, random from palette and custom per letter.
- Source: Deduced from work log 1 §3 (TextLayer colorMode): U001: different colours for each letter.
- Check: Each mode selectable and rendered.
- Evidence: `app/src/model/types.ts:185` (TextColorMode); `app/src/fonts/fonts.test.ts:246` 'every font honours single, alternate, random and per-letter colours'.

**TXT-07 · Colours skip empty characters** — *Met* · deduced

- Per-letter colours skip characters that draw nothing (e.g. spaces), so colours land on visible letters.
- Source: Deduced from work log 2 §7 (round 2 fonts): Otherwise alternate colours look out of step.
- Check: 'MERRY XMAS' alternate: colours alternate across letters ignoring the space.
- Evidence: `app/src/fonts/layout.ts:126-134`; `app/src/fonts/fonts.test.ts:220` 'skips characters the font cannot draw (emoji)...'; `app/src/ui/panels/__tests__/letterColors.test.ts:40` 'shuffle ... skips spaces'.

**TXT-08 · Ransom honours per-letter colours** — *Met* · deduced

- The Ransom font honours per-letter colours.
- Source: Deduced from work log 2 §7 (round 2 fonts): Bug found in round 1.
- Check: Ransom text with custom letter colours renders them.
- Evidence: `app/src/fonts/fonts.test.ts:183` 'uses per-letter custom colours'; `app/src/fonts/registry.ts:39` (Ransom Note).

**TXT-09 · One letter-colour resolution** — *Met* · deduced

- The text panel and the renderer use the same letter-colour resolution (resolveLayerLetterColors).
- Source: Deduced from work log 3 §5 item (p): Swatches in the panel must match what renders.
- Check: Code review; panel swatches match the render.
- Evidence: `app/src/fonts/lettering.ts:74` (resolveLayerLetterColors), used by `app/src/ui/panels/LetterColors.tsx:71` and `letterColorOps.ts:31`; `app/src/fonts/fonts.test.ts:197` 'resolveLetterColors matches the rendered colours in every mode'.

**TXT-10 · Letter backings** — *Partly met* (owner: tests-gates) · deduced

- Letters can have a backing: none, font default, chip or outline.
- Source: Deduced from work log 1 §3 (TextLayer backing): Cut-out lettering is often glued on a backing chip.
- Check: Each backing option renders.
- Evidence: `app/src/fonts/backings.ts:2-42` (chip, outline); `app/src/ui/panels/KindProps.tsx:234-250` (Backing section).
- Note: Audit 20 Dec: code exists; `fonts/__tests__/backings.test.ts` (13 tests) pins only the automatic backing paper colour. Missing: no test or recorded browser check renders each of none, font default, chip and outline.

**TXT-20 · Letters clipped out of magazines and newspapers look like real ones** — *Partly met* · owner: realism first

- Headline letters are scraps out of different headlines (own face, size and case), cut with four or five straight snips with uneven margins, now and then with a bit of the next letter, small print or a column rule. Black mostly; another colour of the palette seldom.
- Where nothing is printed the paper is bare (no screen of dots on white margins or newsprint); black type is solid grey-black without a coloured rim. Magazine scraps often carry a bit of a picture drawn by the program, or the edge of a colour block.
- Only lettering made from now on (`TextLayer.clipV` 2); lettering saved before draws as it did.
- Check: `fonts/__tests__/scraps.test.ts` (old lettering by fingerprint, scrap shapes, colours, bare paper); pictures against real clippings.
- Evidence: `app/src/fonts/scraps.ts`, `ransom.ts`, `printFonts.ts`. Missing: no blind comparison; the sheen and curl of thin glossy paper were not worked on. Newspaper scraps are printed smooth (no screen), with about half a page's show-through, different on each. Redraws are not quicker than before: changing a letter or a colour of 30 headline letters in Standard takes about 0.1 s longer, as the scraps are over twice the paper of the old tight cut; the words are also wider than before.

**TXT-11 · Punch Dots keeps its dots** — *Met* · deduced

- Punch Dots keeps its small dot islands instead of filtering them out as specks.
- Source: Deduced from work log 3 §5 item (n); work log 5 §5 (F10): The region filter dropped small islands the font needs.
- Check: `fonts/punch.test.ts`; fontdebug shows dots.
- Evidence: `app/src/fonts/punch.test.ts:96-112`; `app/src/fonts/fonts.test.ts:334` 'punch dots: one piece per dot when tiny...'.

**TXT-12 · Text contrast in dark styles** — *Met* · deduced

- Text in the silhouette and diorama styles has enough contrast against the card.
- Source: Deduced from work log 3 §5 item (q): Dark font palettes had low contrast.
- Check: Style gallery text legibility check.
- Evidence: `app/src/model/__tests__/scene.test.ts:384-394` 'dark-paper palettes read on their card (luminance contrast >= 3)' for silhouette and diorama.

**TXT-13 · Palette contrast against the card** — *Met* (owner: none) · deduced

- For every style, the first three lettering palette colours have a luminance contrast of at least 2.0 against the style's card.
- Source: Deduced from U039 (18 Dec); render defaults design §B.4: New text takes the first three colours; some were nearly invisible on their card.
- Check: `styleDefaults.test.ts` palette contrast check.
- Evidence: `app/src/model/styles.ts:413-420` (`letteringPalette`: colours with contrast at least 3 first, then at least 2) feeds new lettering (`app/src/model/factory.ts:274-275`). `app/src/model/__tests__/styleDefaults.test.ts:351-373` asserts the exact three colours of all 11 styles and that every one has contrast of at least 2 against that style's card (and that every 3+ colour comes first); `:375-399` checks new lettering takes them and follows a style switch in every pair. Vitest run: styleDefaults.test.ts passes.
- Note: Checked 18 Dec: Lettering made before this change keeps its old colours on a style switch (accepted, no backward compatibility).

**TXT-15 · Copied words re-cut every letter** — *Partly met* (owner: build order: L1-L3, UI design) · deduced

- Copying a word re-cuts every letter with its own new wobble, jitter (rotation, baseline, size) and edge while keeping each letter's face, colour and case.
- Source: Deduced from U019 (18 Dec); UI motion design §2.4, gate G-C6: Lettering copies are re-cut per letter.
- Check: G-C6: every letter differs, every face the same.
- Evidence: `app/src/ui/panels/layerOps.ts:31-36` (a copy gets a fresh seed and cut seed, so it is re-cut); UI motion design (design notes, not in repo): gate G-C6, separate design and defect seeds. Missing: A fresh seed may also change ransom faces and random colours; keeping face, colour and case needs the design/defect seed split.

**TXT-16 · Daycare letters are hard to read** — *Met* (owner: team/craft) · user

- Daycare letters come out really hard to read; Kindergarten a little worse than before.
- Source: 22 Dec. "I think Daycare is too good. I really liked how letters became really hard to read. Kindergarten can get a slight downgrade. the rest is good" (owner; docs/BACKLOG.md).
- Check: The same word at all five levels.
- Evidence: Built and seen on team/craft (c1722f8), not yet on main.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): merged; openings stay readable from Kindergarten up (`app/src/cut/__tests__/lettering.test.ts`), Daycare stays hard.

**TXT-17 · Mirrored letters now and then at the lowest levels** — *Met* (owner: team/craft) · user

- Some letters come out mirrored: about 10 percent at Kindergarten, about 25 percent at Daycare.
- Source: 22 Dec. "Kindergarten now and then (like 10ish%) while daycare about 25 percent of the time" (owner; docs/BACKLOG.md).
- Check: Count mirrored letters over many seeds at both levels.
- Evidence: Running on team/craft.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): `app/src/fonts/layout.ts` (25 % at Daycare, 10 % at Kindergarten), `fonts/handwriting/write.ts`.

**TXT-18 · Write a message by hand** — *Met* (owner: team/crayon) · user

- The text tool can write its text by hand with crayon, felt-tip, coloured pencil or poster paint, in a chosen colour and size, stroke by stroke in one hand per card, in Gluesday's own single-stroke alphabet (Norwegian letters and common accents included). Skill sets the hand; long text breaks into more lines; no typed character ever disappears.
- Source: 22 Dec. "Yes, both drawing and handwriting" (owner; relayed by the coordinator with the brief for it).
- Check: fonts/handwriting/__tests__/write.test.ts; harness scenes writing, writing-chart, writing-tools.
- Master writes calligraphy (broad nib, joined letters), God-like the same flawlessly. A long message keeps its size and takes more lines; when the card is full it stays on the card, crammed smaller at the end (below Master) or written smaller throughout.
- Evidence: Built and seen on team/crayon at five levels, not yet on main.
- A message that takes a while is pencilled in faintly at once; the ink follows.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): merged; `app/src/fonts/handwriting/`, `__tests__/write.test.ts`.

**TXT-19 · Draw by hand** — *Met* (owner: team/crayon) · user

- Free drawing on the card and over pieces with crayon, felt-tip, coloured pencil or poster paint, in a chosen colour and tip width. One undo step per stroke; strokes stored compactly with a version field; a new stroke renders only itself. Crayon is dragged along the stroke, wax and paint relief follows the lamp.
- Drawing is in the text tool, "Write & draw" (no room for a tenth tool).
- Rule for ink on pieces: at the moment a stroke is drawn it is parted along the cut outlines of the pieces then under it (photo, paper shape, cut lettering; the topmost wins). Each part goes with its piece: moved, turned, resized, hidden or deleted with it, and drawn right after it, so whatever lies over the piece covers the ink too. The rest stays on the card. One undo still takes back the whole stroke. A duplicated piece does not carry the ink; tape, glue, glitter and craft things take none (the ink stays on the card under them).
- Felt-tip over crayon is repelled by the wax (it takes in the paper between the streaks); crayon over paint catches only on the ridges; paint covers both. Within one drawing layer.
- A drawn line is never shaken by skill; skill only changes how evenly a mouse line's pressure varies, and God-like has clean edges.
- Source: 22 Dec. "Yes, both drawing and handwriting" (owner; relayed by the coordinator).
- Check: build/__tests__/drawing.test.ts, inkMix.test.ts; harness scene crayon-draw.
- Evidence: Built and walked through headless on team/crayon, not yet on main.
- 25 Dec (status In progress to Met, checked in code and git, tests not run): merged; `app/src/build/drawing.ts`, `build/__tests__/drawing.test.ts`.
- 26 Dec, a fault found and mended (c8adcfcd): on a card with nothing but drawings the everyday view drew ink with blending off, so each felt-tip stroke brought a pale box that hid the strokes under it, and crayon, pencil and the edges of paint came out black. `Renderer` now sets blending in the reset before every draw. Check: `node tests/ui/drawpens.mjs --base <address>` (the version before fails it).

**PAP-070 · Crayon and coloured pencil look like wax on the paper's grain** — *Partly met* (owner: team/next-drawings-2) · user

- New crayon strokes and handwriting: the wax sits on the bumps of the paper and leaves small specks of uneven size, drawn out across the hand's way and mostly thinly tinted; it is a little see-through (coloured paper shows through), deep along lanes where the tip pressed, at the ends and at the turns, with its own tone for each pass back and forth; small loose crumbs beside dark strokes. Coloured pencil: finer tooth, dense to pale by pressure, strokes side by side run into one field. Rough paper shows more specks than smooth; Daycare presses hard and unevenly, God-like lays an even tone without crumbs. Saved drawings keep their look (`StoredStroke.e` / `written.e` 3 marks the new ones, now pencil strokes too).
- Source: 26 Dec, "drawings that look drawn by hand on real paper" (owner; relayed by the lead).
- Check: build/marks/__tests__/waxAndPaint.test.ts.
- Evidence: 26 Dec, round two, compared with real photos (crayon: a child's drawing and three light swatches; pencil: three boxes of one scanned colour chart, scale uncertain). Crayon speck width 0.23 mm (real 0.20 to 0.36), tint left in specks 0.33 of the full tone (real 0.18 to 0.43), bare paper in a mouse field 2 % (real child's field 0 %, light swatches 12 to 21 %). Old strokes byte for byte as before (waxAndPaint.test.ts). Seen in Standard, 3D paper, Ray traced, photo and a part of a Very best photo, on white card, plain, blue and rough paper; not yet on main. Missing: tone varies less at 1 to 2 mm than in the real photos (0.11 against 0.12 to 0.19); on rough watercolour paper the specks come in patches of 1 to 2 mm, with no real photo to judge by; pencil against one chart only.

**PAP-071 · Brush paint lies flat, with the hairs' streaks** — *Partly met* (owner: team/next-drawings) · user

- New paint strokes and handwriting: a flat matt coat whose tone varies (thin where the hairs pressed, rich at the dried rim and where the brush was set down or turned), wet strokes running a little into each other (drawings), and a dry brush of bundles of fine broken streaks towards the end of a long stroke (not at God-like). Saved drawings keep their look (as PAP-070).
- Source: as PAP-070.
- Check: build/marks/__tests__/waxAndPaint.test.ts.
- Evidence: 26 Dec, round two, compared with two strokes of one real gouache painting and looked at beside two more (sheet size unknown, so by ratio to the stroke's width). Seen in all views and on white, plain, blue and rough paper; not yet on main. Missing: at God-like it is very smooth and round-ended; handwriting does not run wet into itself; in photos the paper's light dots show on the paint (as before this round); the paper does not wave under wet paint here (another job).

### Superseded in TXT

- **TXT-14 · Text Wonkiness neat on the right** (user) — superseded by UI-96. Was: The text Wonkiness slider is flipped so that neat is on the right. Source: U042, 18 Dec. Note: Withdrawn by U064 (18 Dec): the owner was wrong about the direction; a slider must match what its title says (right = more of it). See UI-96.
