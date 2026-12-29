## Colour adjustments (CLR)

Colour and brightness adjustments that respect the print medium and printing technique, with a live preview of the finished result. 34 requirements (8 met, 13 partly met, 13 designed).

**CLR-01 · Adjust colour and brightness** — *Met* (owner: build order: L4, print-adjust design) · user

- The user can adjust colour and brightness.
- Source: U030, 18 Dec.
- Check: Colour and brightness controls exist and change the printed image of a piece.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. Approved by the owner 22 Dec.
- Note: User requirement U030.

**CLR-02 · Adjustments respect medium and technique** — *Partly met* (owner: build order: L4, print-adjust design) · user

- Colour adjustments respect the medium the photo is printed on and the printing technique.
- Source: U030, 18 Dec. E.g. newspaper or inkjet on uncoated paper cannot reach the gamut or contrast of photo paper.
- Check: The same adjustment gives a result limited by the paper and print technique (gamut, black point, dot gain).
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`.  Missing: papers and print modes without measured data (and posterised, silhouette, photocopy, riso) show changes in full.
- Note: User requirement U030.

**CLR-03 · Adjust the file, then print it** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- Photo colour adjustments edit the file sent to the printer; the chosen paper and print technique then print it, so a print is never whiter than its paper, never darker than that medium's black and never more colourful than that ink on that paper.
- Source: Deduced from U030 (18 Dec); print-adjust design (photo colour) §0, D1 (design notes, not in repo): Concrete physical model for 'respect the medium a photo is printed on and printing technique'.
- Check: PA-G1 paper white cap (white source on newsprint never exceeds bare newsprint); PA-G2 black floor = medium black ±3 %.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`.  Missing: the limit applies to the change; the unadjusted picture and the final file-black are not gamut-limited.
- Note: Owner: print-adjust design (build order L4).

**CLR-04 · The medium limits what adjustments show** — *Met* (owner: build order: L4, print-adjust design) · deduced

- Brightening a newsprint picture makes it greyer and washed out, not glowing, and boosting colour on newsprint or kraft barely helps, while a glossy photo print has the most range (newsprint keeps about 0.75 of a +0.5 EV brightness change and 0.30 of a ×1.5 colour boost; glossy keeps 0.98 and 0.51).
- Source: Deduced from U030 (18 Dec); print-adjust brief Part 1; print-adjust design §1.2: Research-calibrated behaviour per medium.
- Check: PA-G4: ordering newsprint < uncoated < coated < photo; chroma kept within −0.15..+0.05 of research; ΔL\* ±0.06.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. `media.test.ts` checks newsprint against glossy (kraft uses the newsprint condition).

**CLR-05 · How each adjustment behaves** — *Met* (owner: build order: L4, print-adjust design) · deduced

- Lightening rolls highlights into file white with a soft shoulder (white stays white, nothing clips), Contrast grows evenly along the track, Shadows/Highlights leave black and white fixed, positive Colour boosts dull colours most (vibrance) and −100 Colour gives black and white, and Warmth/Colour cast act like a printer's filter that never brightens white.
- Source: Deduced from U030 (18 Dec); print-adjust design §1: Decided adjustment model (Oklab and linear light), backed by research on how prints keep edits.
- Check: PA-G6: controls monotonic, ends fixed; PA-G5 identity at all-zero.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. `adjust.test.ts`: ends stay fixed, controls monotonic, vibrance, -100 gives grey; brightness has a soft shoulder.

**CLR-06 · Black-point compensation and gamut clip** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- File black prints as the medium's black with shadow detail kept (black-point compensation), and out-of-gamut colours are softly clipped to the measured gamut of that print condition (ISO 15339 reference conditions per technique and paper surface).
- Source: Deduced from U030 (18 Dec); print-adjust design §1 step 6, §1.1, §3: Soft-proofing as professional software does.
- Check: PA-G3 primaries vs research; PA-G7 LUT vs analytic ΔE00 mean ≤ 0.15, p95 ≤ 0.5.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. Changes are soft-limited to the print condition and keep hue. Missing: black-point compensation (`color/blackpoint.ts`) is not wired into the pipeline.
- Note: Constants only from verified research; vendor Dmax claims not used.

**CLR-07 · Print branches tone-neutral; margin bare** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- In printed modes a flat margin prints as bare paper, and print branches in the piece shader become tone-neutral (they keep only technique texture: screen dots, misregistration, banding, tooth, toner grit, riso mottle, ink spread) so black, white and gamut are applied once.
- Source: Deduced from U030 (18 Dec); print-adjust design §1.1, §4.3, D9-D10: Avoids double tone/gamut and fixes a paper² margin on kraft.
- Check: PA-G11 margins; PA-G12 tone-neutral screens (mean ≤ 0.6, max ≤ 1.2 ΔE00 unit).
- Evidence: print-adjust design §1.1, §4.3, D9-D10; gates PA-G11, PA-G12 (design notes, not in repo). Missing: No code; print branches still apply tone (`app/src/render/shaders/piece.ts:269-300`).
- Note: Changes how existing print modes look (acceptable, no users yet).

**CLR-08 · Seven photo-lab sliders** — *Met* (owner: build order: L4, print-adjust design) · deduced

- The adjustment controls are seven sliders from −100 to +100 (0 = unchanged) with plain photo-lab words at both ends: Brightness (Darker ↔ Lighter), Contrast (Softer ↔ Punchier), Colour (Muted ↔ Vivid), Warmth (Cooler ↔ Warmer), and under 'More': Shadows, Highlights, Colour cast (Greener ↔ Pinker); no levels or curves.
- Source: Deduced from U030 (18 Dec); print-adjust design §2: Plain, physically made UI language; levels/curves add a big UI for little gain.
- Check: Panel screenshot; control names and ends.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. Seven sliders with words at both ends; approved by the owner 22 Dec.
- Note: 'Colour cast' not 'Tint' because Tint already names the paper tint.

**CLR-09 · Adjustments are not skill-dependent** — *Met* (owner: build order: L4, print-adjust design) · deduced

- Colour adjustments are printer settings, not hand skills: the skill ladder does not change their maths and the whole section is the same at every level.
- Source: Deduced from U034 (18 Dec); print-adjust design §2 Skill: No gating; skill-driven print quality is a separate Materials effect.
- Check: Adjust output identical at skill 0 and 1 for the same values.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. The maths takes no skill input.
- Note: Print quality by skill (U049) is applied by the Materials channel, not by these controls.

**CLR-10 · Adjustments stored per picture** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- Adjustment values are stored per picture layer and for the card's own photo (absent = neutral), not in looks or styles, so a style switch never wipes them; copies keep them; the built picture is never changed (non-destructive).
- Source: Deduced from U030 (18 Dec); print-adjust design §9, D8: Non-destructive per-layer edits.
- Check: Switch style: values kept; copy: values kept.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. Stored per picture layer, absent = unchanged, source never changed. Missing: the card's own photo has no adjustment.
- Note: normalisePrintAdjust in normalizeProject; version field v: 1.

**CLR-11 · Multi-picture adjustment behaviour** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- With several pictures selected, colour sliders set absolute values; differing values show 'Mixed' with a hollow thumb and the first movement sets all; Quick picks and 'Back to natural' apply to all; Test prints need one picture.
- Source: Deduced from print-adjust design §9 Multi-select, O1: Predictable multi-selection behaviour.
- Check: Multi-select test.
- Evidence: print-adjust design §9 Multi-select, O1 (design notes, not in repo). Missing: No code.

**CLR-12 · Paper change re-prints adjustments** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- Changing the paper, tint or print mode keeps the adjustment values and re-prints them on the new medium (cooling the photo cools the ink, never the paper; a cream paper keeps cream highlights); in silhouette mode the section is disabled with a note and the values are kept.
- Source: Deduced from U030 (18 Dec); print-adjust design §10: Values belong to the file, the medium belongs to the paper.
- Check: Change paper: values unchanged, look re-printed; silhouette note shown.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. Values are kept and re-printed on the new paper. Missing: no disabled state or note in silhouette mode.

**CLR-13 · Colour edits never peel pieces** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Photo colour edits are free in the glued editing modes (a re-print, like a style look): they never peel the piece or leave marks.
- Source: Deduced from U016 (18 Dec); print-adjust design §10, O2: Re-printing the file is not a physical move.
- Check: Adjust a glued piece in Stuck down: no peel event.
- Evidence: print-adjust design §10, O2 (design notes, not in repo). Missing: No code; also depends on the editing modes (mark design).

**CLR-14 · Glue and shadows see the adjusted print** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- The wet glue, shadow colour and translucent papers all see the same adjusted picture as the visible print.
- Source: Deduced from print-adjust design §10: One adjusted albedo at all binding sites keeps effects consistent.
- Check: Adjusted picture under wet glue matches the adjusted print.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. 

**CLR-15 · Laser marks unaffected by adjustments** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser marks are deposits on top of the print, so photo colour adjustments never change them, and the colour-adjust test prints include them.
- Source: Deduced from U030 (18 Dec); laser design §6.5: Smoke and char are on the paper, not in the file.
- Check: Shared harness scene with a laser layer.
- Evidence: laser design §6.5 (design notes, not in repo). Missing: No code.

**CLR-16 · Sticker faces map to print conditions** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Sticker faces map to print conditions for colour adjustment: vinyl/puffy/glitter or gloss coat = coated gloss, matte coat = coated matte, paper sticker = uncoated, clear = ink as a filter, foil = ink tinting the metal; glitter adds a haze; a hint says which faces a home inkjet can print.
- Source: Deduced from U030 (18 Dec); U031 (18 Dec); sticker design §9.1-§9.2: Printed vinyl's gamut in the print-aware adjustments.
- Check: Print condition per face in the adjust pipeline.
- Evidence: sticker design §9.1-§9.2 (design notes, not in repo). Missing: No code.

**CLR-17 · Live preview of the finished result** — *Partly met* (owner: build order: L4, print-adjust design) · user

- Colour adjustments show what the finished result will look like, live, while the user edits.
- Source: U032, 18 Dec. 'I don't want to play guessing games and redo all the time'.
- Check: Dragging an adjustment slider updates the rendered, print-aware result interactively.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. The piece rebuilds live from the adjusted picture. Missing: what the user sees while dragging is not measured.
- Note: User requirement U032.

**CLR-18 · Finished look shown while dragging** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- While a colour slider is dragged, the viewport shows the finished look of the piece at every moment (print simulation, paper white, medium black, gamut clip, dot gain and screen, room light, capture mode), with no raw preview.
- Source: Deduced from U032 (18 Dec); print-adjust brief ADDED REQUIREMENT; print-adjust design §5: 'Show what the finished result will look like as I'm editing.'
- Check: PA-G8 harness scene printadjust.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. Adjustment is applied when the picture source is built, so no raw preview is drawn. Missing: frame-by-frame behaviour during a drag is not measured.

**CLR-19 · Settled result matches the drag preview** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- The settled render after releasing a colour slider matches the last mid-drag frame: ΔE00 mean ≤ 0.1 and p99 ≤ 0.5 (design target), well inside the brief's ceiling of mean ≤ 1.5 and p99 ≤ 3, with no frame showing the old value after release.
- Source: Deduced from U032 (18 Dec); print-adjust brief ADDED REQUIREMENT; print-adjust design PA-G8; work log 7 §3 (printadjust ADDED REQUIREMENT): No 'raw preview then different result'.
- Check: PA-G8: 4 controls × 5 values.
- Evidence: print-adjust design PA-G8 (design notes, not in repo). Missing: No code.
- Note: Brief ceiling 1.5/3; design tightens it.

**CLR-20 · Adjustment latency about 50 ms** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Slider-to-updated-pixels latency is at most about 50 ms (p95) on the demo card at 60 fps, with no stall at the end of the drag (release long task ≤ 16 ms).
- Source: Deduced from U032 (18 Dec); print-adjust brief ADDED REQUIREMENT; print-adjust design PA-G9; work log 7 §3 (printadjust ADDED REQUIREMENT): Live editing must feel immediate.
- Check: PA-G9 CDP drag latency test.
- Evidence: print-adjust design PA-G9 (design notes, not in repo). Missing: No code.
- Note: CLR-34 measures one photo colour step (14-24 ms median, `app/tests/budget/photoColour.mjs`); the slider-to-pixels latency of this row is still not measured.

**CLR-21 · Many pictures: work budget per frame** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- With many pictures selected, each frame spends at most 8 ms on adjustment passes (pieces in view first) and the rest finish within 3 frames, always showing the finished look, never a raw one.
- Source: Deduced from U032 (18 Dec); print-adjust design §5 step 4: Multi-select must stay live.
- Check: Multi-picture drag trace.
- Evidence: print-adjust design §5 step 4 (design notes, not in repo). Missing: No code.

**CLR-22 · Typed values and keyboard steps** — *Met* (owner: build order: L4, print-adjust design) · deduced

- Each colour slider's value can be typed ('+20', '−20', '20', clamped; Enter commits, Esc reverts) and stepped by keyboard (arrows ±1, Shift+arrow/PgUp/PgDn ±10, Home −100, End +100, 0 or double-click resets).
- Source: Deduced from U032 (18 Dec); print-adjust brief tools; print-adjust design §6: Exact values remove guessing.
- Check: Keyboard-only script PA-G18.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. Typed values and keys in `ui/kit` Slider (Shift 10, 0 and double-click reset).

**CLR-23 · One undo step per adjustment** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- Each drag, preset, reset or test print is one undo step with a clear label (e.g. 'Photo colour: Brightness +20 (3 pictures)', 'Photo colour: Punchy'); arrow and typing bursts coalesce within the 1.2 s window.
- Source: Deduced from U032 (18 Dec); print-adjust design §9 Undo labels, PA-G17: Clean history for repeated tweaking.
- Check: PA-G17 exact labels, one step each.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. Sliders coalesce and are labelled "Photo colour: <control>"; Reset colours is one step. Missing: labels carry no value or picture count; no presets or test prints.

**CLR-24 · Before/after compare** — *Met* (owner: build order: L4, print-adjust design) · deduced

- Holding '\\' or the Compare button (or clicking it as a toggle) shows the print without your colour changes on the same paper, light and capture.
- Source: Deduced from U032 (18 Dec); print-adjust brief before/after; print-adjust design §6; work log 7 §3 (printadjust ADDED REQUIREMENT): Before/after removes guessing; toggle for users who cannot hold a key.
- Check: Compare shows unadjusted print; aria-pressed on toggle.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. "Show original" toggle and backslash hold (`compareOriginal.ts`). Export while "Show original" is on still exports the edited photo: a dialog, a busy message, another button or menu item, or a shortcut key ends the compare before its command runs (`ui/panels/compareOriginal.ts`; tests 'Show original (CLR-24)' in `ui/panels/__tests__/compareOriginal.test.ts`, from `cloud/photo-colour`, accepted 23 Dec).

**CLR-25 · Dead-zone hints on sliders** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Each colour slider shows, as a diagonal hatch with a friendly tooltip, the stretches where it has little or no effect on this picture and paper (e.g. 'Newspaper can show only about a third of this extra colour', 'Newspaper can't print a deeper black than this'), computed from the picture's own pixels and naming whether the picture or the paper is the cause.
- Source: Deduced from U032 (18 Dec); print-adjust brief 'slider stopped doing anything'; print-adjust design §8 Zones; work log 7 §3 (printadjust ADDED REQUIREMENT): So the user does not drag into a dead zone and wonder why nothing changes.
- Check: PA-G13: newsprint Colour+ weak, glossy full; dead stretches labelled picture vs paper.
- Evidence: print-adjust design §8 Zones; gate PA-G13 (design notes, not in repo). Missing: No code.
- Note: Zones computed in a worker (≤ 150 ms), never during a drag.

**CLR-26 · Soft-proof feedback never nags** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Soft-proof feedback never nags: no gamut-warning overlay, no dialogs, red or warning icons; at most one pencil-style note when a drag ends in a weak or dead stretch, once per control and paper per session, fading after 6 s and announced once politely.
- Source: Deduced from U032 (18 Dec); print-adjust brief 'friendly and never nag'; print-adjust design §8: 51-75 % of the sRGB cube is out of every printed gamut, so an overlay would always be on.
- Check: Review: only the one-time note appears.
- Evidence: print-adjust design §8 (design notes, not in repo). Missing: No code.

**CLR-27 · Quick picks preview on hover** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Nine 'Quick picks' (Natural, Brighter, Punchy, Soft, Warm, Cool, Faded, Black & white, Sepia) set all seven values, preview on the card on hover or keyboard focus (after 120 ms) before you click, and store their values (not their id).
- Source: Deduced from U032 (18 Dec); print-adjust brief presets and hover preview; print-adjust design §7; work log 7 §3 (printadjust ADDED REQUIREMENT): Hovering a preset previews it, like the history panel.
- Check: Hover preview through the same pipeline; chip shows chosen while values match.
- Evidence: print-adjust design §7 (design notes, not in repo). Missing: No code.
- Note: Quick picks are not part of card styles.

**CLR-28 · Test-print ring-around** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- A 'Test prints' ring-around shows 5 small prints of the last-touched control (−2, −1, now, +1, +2 steps) plus a 3×3 warmer/cooler × greener/pinker ring, each a crop of a full finished render; clicking one takes it.
- Source: Deduced from U032 (18 Dec); print-adjust brief ring-around; print-adjust design §6 (P2); work log 7 §3 (printadjust ADDED REQUIREMENT): The classic photo-lab tool against guessing.
- Check: PA-G14: each thumbnail vs the viewport crop at the same value ΔE00 mean ≤ 1, p99 ≤ 3.
- Evidence: print-adjust design §6 (P2); gate PA-G14 (design notes, not in repo). Missing: No code.
- Note: Second release (P2); needs an offscreen render hook. Second release.

**CLR-29 · Ship order of later colour features** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- A 'What &lt;paper> can print' swatch strip and adjusted layer thumbnails come in the second release; split compare, optical brighteners under room light and a 'home printer without colour management' option in the third.
- Source: Deduced from print-adjust design §6 ship order, D11: Decided ship order.
- Check: Release notes per phase.
- Evidence: print-adjust design §6 ship order, D11 (design notes, not in repo). Missing: No code.

**CLR-30 · Photo colour section placement** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- The Photo colour section sits after the paper section in the Properties panel for image layers (and as 'Card photo colour' under Style › Background), with a plain subtitle and a one-line description of the medium in words (e.g. 'Printed with newsprint on newspaper: a mid grey for black and muted colours').
- Source: Deduced from U030 (18 Dec); print-adjust design §8 Layout: Explains the medium's limits without numbers.
- Check: Panel screenshot.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. Section with a one-line description of the medium. Missing: no "Card photo colour" under Style > Background.

**CLR-31 · Colour controls accessible** — *Partly met* (owner: build order: L4, print-adjust design) · deduced

- Colour adjustments are accessible: native sliders with value text that includes the direction word and any zone hint, keyboard reachable in reading order, Compare as a toggle, Quick picks previewing on focus, reduced motion respected, axe clean.
- Source: Deduced from print-adjust design §8 Accessibility, PA-G18: Accessibility standing rule.
- Check: PA-G18 axe clean and keyboard-only script.
- Evidence: Checked in code 22 Dec (no tests or browser run in this pass). `color/{adjust,media,oklab,blackpoint}.ts`, `ui/panels/PhotoColourSection.tsx`, `build/imageSources.ts`; tests `color/__tests__/`. Sliders with value text naming the direction; Show original is a toggle. Missing: no axe run or reading-order check.

**CLR-32 · Default and suggested paper colours are colours of paper** — *Partly met* (owner: team/true-colours) · user

- The colours Gluesday gives paper by itself (styles, occasion stock, shapes, lettering palettes and presets, paper types, suggested swatches) are colours dyed paper can have: less saturated than screen colours, red still clearly red to crimson and never brown, black paper no blacker than L* 16, whites as the owner chose them. A colour the user picks, or one stored in a saved card, is never changed.
- Source: owner, 23 Dec: "No feel feel to update the colors to make them more accurate". Blind-test viewers named "the same pure red, green, blue and yellow each time". `docs/research/REAL_COLOURS.md`.
- Check: the palettes stay inside the saturation and black limits, exceptions listed with reasons; text on paper is no worse where it was already hard to read.
- Evidence: `app/src/model/paperColours.ts`; test `model/__tests__/paperColours.test.ts`. Missing: the limits are estimates from a few photos, not from measured sheets; the blind test has not been repeated; on the dark green children's card a red piece stands out less than before.

**CLR-33 · Sheets of one colour differ a little, by skill** — *Partly met* (owner: team/true-colours) · user

- Coloured paper differs a little from sheet to sheet and may have faded: most for Daycare, barely for a Weekend crafter, not at all from skill 0.99 up. A sheet is drawn once from the card, the paper and the colour, so its pieces match and the card looks the same every time, in every view and in the export. White paper is never darkened, and stored or picked colours are not changed.
- Source: owner, 23 Dec (true colours). `docs/research/REAL_COLOURS.md`.
- Check: none at the top skill; more the lower the skill; same card, same colours; pieces of one paper and colour match; white unchanged.
- Evidence: `app/src/model/pulp.ts` (sheetColour, beside the sheet's grain), applied to the pieces in `build/builder.ts`; test `model/__tests__/sheetShade.test.ts`. Missing: the amounts are estimates; the face of the card, stickers, printed pictures and craft things keep their colour; the older small differences from piece to piece and layer to layer (`render/imperfections.ts`, the renderers' shade per piece) are still there beside it.

**CLR-34 · A photo colour step is fast and gives the same bytes** — *Met* (owner: cloud/photo-colour) · deduced

- One slider step on a photo (draw, read, adjust, write back, bitmap, as `build/imageSources.ts` does it) takes 14-24 ms median on 1.7-2.7 MP photos, against 68-130 ms before, and gives the same bytes as before.
- Source: Deduced from CLR-20 (adjustment latency about 50 ms) and U032 (18 Dec, live preview): a step was mostly the colour cube and the pixel loop.
- Check: `tests/budget/photoColour.mjs` in the browser (old and new take turns per photo; --check fails on a differing byte or a median step of 30 ms or more); the new code equals the old byte for byte.
- Evidence: `app/src/color/adjust.ts` (cube nodes worked out on demand, the last picture kept as a palette); measured by `app/tests/budget/photoColour.mjs`; test 'the fast path gives the old bytes' (`color/__tests__/adjustSpeed.test.ts`, against the old code in `color/__tests__/adjustReference.ts`). From `cloud/photo-colour`, accepted 23 Dec.
- Note: The first step on a new picture is no faster (it builds the palette).
