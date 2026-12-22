# What still gives the card away as computer-made

22 December 2026. A critic's look at `team/integrate`, first at 860eec9 and checked again at bc00bb2, against 20 real photos. No app code was changed.

**Short answer.** The paper pieces are good. The light is what gives the card away: a white card is almost the same white from corner to corner. Real cards are not. The cause is partly the light, but mostly the tone curve, which removes over half of all shading on white paper. That one curve also hides relief, tilt and soft shadow tails that are already computed. Fix it first, then judge everything else again.

Sizes: S = up to about half a day of one agent, M = about a day, L = more. [E] = my estimate, not measured.

## 1. How it was done

- 20 photos from `references/`, all marked `realism_use: ground-truth` in their manifests (section 6). No renders were used as evidence.
- Seven new harness pictures (`depth`, `styles`, `papers`, `whitestack`), plus pictures other agents had made.
- Each point was judged first at normal size (whole card about 600 to 800 px high), then close up.
- Brightness is relative luminance Y (0 to 1), averaged over patches of plain paper. "Range" = (brightest - darkest) / brightest or middle; the difference between the two is small here.
- Working pictures are in the session scratchpad, folder `research-gaps/`: `top5-comparison.png` (the five biggest, real beside render), `real1.png`, `real2.png`, `s1` to `s7` (new pictures), `sim-tone-light.png` (a simulation of briefs 1 and 2).

Limits: the photos have no ruler, so their millimetres are estimates. The white-card stack is a contrasty edit; use it for the kind of shading, not the amount. The harness trees and bauble are synthetic test art, so their drawing style was not judged.

Left out because agents are on them: letters with a double shadow, hot glue rim and steps, tape folds, sticker contact, torn edges as two lines, desk scraps, watercolour. Letters cut in facets were also left to the craft work.

## 2. What was measured

| What | Render | Real |
|---|---|---|
| White paper, range over the sheet | **about 4 %** (default style) | **about 27 %** (teardrop O), about 30 % (letter chips), about 13 % (nativity) |
| Colour drift over the sheet (R/G) | 1.010 to 1.012 | 1.008 to 1.034 (teardrop O) |
| Eleven patches on the overlapping white cards | L* 89.5 to 89.9 | L* 81 to 89 (contrasty edit) |
| Evening scene with phone camera, range on the card | 8 % | no matching photo |
| Dyed paper, brightness variation inside one letter | 2.8 to 4 % | 0.7 % (orange copier paper) |
| White paper grain, medium size against fine | 0.39 | 0.6 to 1.0 |
| Phone picture, colour noise R-G (fine / medium / coarse, of 255) | .41 / .95 / .70 | .20 / .35 / .53 (sheet on laminate), .24 / .41 / .50 (letter) |

## 3. Every giveaway

"Normal size" says how easily it is seen without zooming.

### G1. All white paper is the same white
- **Seen:** overlapping white sheets merge into one flat grey-white. Only the thin edge shadows part them.
- **Normal size:** strong, on every white or cream card.
- **Cause:** `shoulder()` in `render/capture/toneLut.ts`. Its slope drops from 1.00 to 0.56 at encoded 0.86, and is 0.42 at 0.93, just where white card lies. So about 58 % of the contrast on white paper is lost. It also has a kink at 0.86.
- **Fix:** the existing `shoulderFrom(e, k)` with k = 0.90. A model of the default light predicts 6.6 % range instead of 3.9 % (3.8 % was measured). White rises from Y 0.78 to about 0.85. To keep today's white, lower the exposure by about 8 %; white then lies below the bend and the range should be 8 to 9 % [E], but colours and table get 8 % darker too.
- **Size:** S for the code, M with the golden pictures.

### G2. The light has no direction on the card
- **Seen:** no bright side, no dim corner, no change from cool to warm.
- **Normal size:** strong once G1 is fixed; weak before.
- **Cause:** the default window is 1800 mm away (`daylight-window` in `model/sceneData.ts`), so the light itself varies only about 10 % over a small card. The bounce light (5200 K, 2500 mm) is too far and too like the window to add colour. Setting the harness to `uneven=1` changed nothing visible, so at this distance the owner's cap is not the limit.
- **Fix:** window at 1200 mm, `STYLE_SCENES.cutglue.unevenness` 0.5 to 1.0 (stays inside the owner's 15 % cap), bounce 4000 K at 900 mm, strength 0.3, casting no shadow. With G1 the model predicts about 10 % shown.
- **Size:** S. Going to the 27 to 30 % of real photos needs the owner (section 5).

### G3. The card looks pasted onto the table
- **Seen:** (a) planks run exactly parallel to the card and one seam lies exactly on its top edge; (b) the card's shadow is an even band along two whole sides; (c) all four corners are rounded.
- **Normal size:** strong, but only where the table shows. The default style exports without a table.
- **Cause:** (a) `plank = floor(pmm.y / pw)` in `render/shaders/surface.ts` starts at the card's corner; (b) `boxSd` with one constant `u_cardH` (card + 1.2 mm, `Renderer.ts`); (c) `float r = 0.6` in `cardSdfAt`, `render/shaders/piece.ts`.
- **Fix:** turn and shift the table by the card's seed: 4 to 12 degrees either way, never a seam within 8 mm of an edge that runs along it. Shadow height from 0.3 mm (mid-edge) to 2 mm (one or two corners), wavelength 40 to 90 mm. Corner radius 0.1 mm.
- **Size:** S.

### G4. Coloured paper looks scratched or patchy
- **Seen:** long pale scratches on the red, green and blue letters, like worn leather. On the dark green kindergarten card: large greyish patches with visible borders.
- **Normal size:** scratches clear on letters; patches faint but visible.
- **Cause:** scratches: light fibres in the `printer` row of `PAPER_SURFACES` (`model/papers.ts`), `albedo[1]` = 0.07, mixed 45 % toward white in `piece.ts` (`lightC`, `fibK`). White paper hides them, dyed paper shows them. Patches: most likely the "rubbed patches" term `rub` in `piece.ts`, driven by `scuff` = 1.0 for `construction`. This was read from the code, not tested by switching it off.
- **Fix:** `printer` albedo[1] 0.07 to 0.012, toothAlbedo 0.14 to 0.08; `construction` scuff 1.0 to 0.4.
- **Size:** S.

### G5. The paper border is too even
- **Seen:** a border of nearly the same width follows the picture into every notch, like a printed sticker.
- **Normal size:** clear on trees, figures and the knife-cut diorama pieces.
- **Real:** the border goes from nothing to wide on one piece, and narrow notches are cut straight across.
- **Cause:** `marginWander()` in `cut/plan.ts` moves the border by at most 0.3 x margin (0.3 mm at the default 1 mm), with a new value every 5 mm. That is small and quick, so it reads as a shaky edge, not as an uneven border.
- **Fix:** add a second, slow wander: wavelength 15 to 40 mm, sigma 0.45 x margin at Weekend crafter and 0.6 x margin at Kindergarten, final border 0.2 to 2.2 x margin. Cut across notches narrower than 5 mm at Kindergarten and 3 mm at Weekend crafter. None at God-like, very little at Master. Never for letters.
- **Size:** M.

### G6. Phone pictures have coloured clouds
- **Seen:** soft pink and green blotches on white card, 1 to 2 mm wide.
- **Normal size:** visible on plain card with the phone camera (also the Kindergarten style).
- **Cause:** `PHONE_NOISE` in `render/capture/uniforms.ts`: colour noise 1.0 and 1.3 times the brightness noise, large grains (0.35 texels per 1920).
- **Fix:** base 0.8 to 0.4, chroma [0.5, 0.6], texelsPer1920 0.7. Keep `perLowLight`, so dark rooms stay noisy.
- **Size:** S.

### G7. Every piece lies equally flat
- **Seen:** the shadow has about the same width round a whole piece; no corner comes up.
- **Normal size:** medium. One lifted leg or corner on a card is enough to read as real.
- **Cause:** `computeLift` in `build/rasterize.ts` gives about 0.1 to 0.3 mm in the default style. The bow in `render/imperfections.ts` changes the shading only, not the height that casts the shadow.
- **Fix:** on about one piece in three, lift one or two corners 0.3 to 0.8 mm over 8 to 15 mm, and put the bow in the same height field. 0 at God-like.
- **Against it:** well glued thick card really is this flat (teardrop O). Do not lift everything.
- **Size:** M.

### G8. The wood looks drawn
- **Seen:** thin contour lines on flat orange-brown. No pores, no soft window shine.
- **Normal size:** strong where the table shows.
- **Cause:** `render/shaders/surface.ts`, kind 1. Pores fade out above 0.035 to 0.1 mm per pixel, so they are gone at normal zoom.
- **Fix:** dark dashes 1 to 8 mm long and 0.15 to 0.4 mm wide along the grain, 10 to 20 % darker, kept at normal zoom; line contrast down by about 40 %; one wide soft shine toward the window, +4 to 8 %.
- **Size:** M.

### G9. Paper grain is only pixel-fine
- **Seen:** plain card looks like flat colour with camera noise. Real card has soft structure of 0.3 to 1.5 mm.
- **Normal size:** weak to medium; clear at half zoom.
- **Cause:** `cardstock` row in `model/papers.ts` (whiteFormation 0.02, toothAlbedo 0.08) and the finest scale in `render/shaders/paper.ts`.
- **Fix:** raise the 0.3 to 1.5 mm band until medium / fine is 0.6 to 0.8. Do it after G1, which already makes all relief on white about 1.7 times stronger.
- **Size:** S to M.

### G10. A dark, hairy line round every piece, even on the lit side
- **Seen:** letters look stitched on; small dark dots follow every edge.
- **Normal size:** medium on small letters, weak on big pieces.
- **Real:** scissor cuts are clean at this size, with no line on the lit side.
- **Cause:** `edgeFibres` 1.0 and `edgeOcclusion` 1.0 for the default style, `EO_FLOOR` 1.0 in `render/edgeOcclusion.ts`.
- **Fix:** for scissor and knife cuts only: fibres 1.0 to 0.3, lit-side floor 1.0 to 0.5. Torn edges stay.
- **Size:** S, but the owner asked for bolder fibres and a darker edge shadow. **Ask first.**

### G11. The card is always seen square from above
- **Seen:** exactly parallel to the picture, no perspective, usually cropped at its own edge. Most of the 20 photos show the card as an object, slightly turned, with something around it.
- **Fix:** a "photographed" framing: table visible, card turned 1 to 3 degrees, slight perspective.
- **Size:** M for turning, L for true perspective. Leave it to the 3D and ray-tracing work; G3 gives a good part of the effect cheaply.

## 4. Ranking by visible effect for the work

| # | Giveaway | Effect at normal size | Work |
|---|---|---|---|
| 1 | G1 tone curve on white | strong, everywhere | S to M |
| 2 | G2 window light | strong after 1 | S |
| 3 | G3 table turned, uneven card shadow, sharp corners | strong with a table | S |
| 4 | G4 scratched and patchy coloured paper | clear | S |
| 5 | G5 uneven border | clear | M |
| 6 | G6 phone colour clouds | medium, phone only | S |
| 7 | G7 a few lifted corners | medium | M |
| 8 | G8 wood pores and shine | strong with a table | M |
| 9 | G9 medium-size paper grain | weak to medium | S to M |
| 10 | G10 cleaner blade edges | medium | S, owner first |

### Popular ideas nobody would notice at normal size

- Exact paper thickness (a few percent either way), and a white core on 0.1 mm paper.
- Print plates slightly out of register, and glow from paper brighteners.
- Glints from tiny tilts on matte paper.
- More fingerprints, dust and scratches. Clean cards are normal in the photos, and more of it looks like a filter.
- Lens colour fringes, and light bouncing straight back to the camera.
- Ordinary card letting 1 to 2 % of light through.
- Shadow colour changed by 1 to 2 %.
- Still finer edge fibres. There is already more than the photos show (G10).

## 5. Questions for the owner

1. **How uneven may window light be?** The cap is 15 %. Two real photos have 27 to 30 %. Suggestion: 25 % for windows, judged on two pictures after briefs 1 and 2.
2. **Cleaner scissor edges?** You asked for bolder fibres and a darker edge shadow. The photos show clean cuts. Suggestion: keep both for torn edges, reduce them for scissors and knife, judged on two pictures.
3. **May white paper become a little brighter?** Brief 1 does that unless the exposure is lowered too. Suggestion: keep today's brightness.

## 6. The real photos

All are photos, not scans or renders. Folders are under `references/`.

| Folder | Files | Used for |
|---|---|---|
| `12-christmas-paper-crafts` | `papercut__snowman-card`, `card__homemade-christmas-cards`, `card__striped-christmas-card`, `card__tarjetas-navidad`, `kids__layered-cp-tree-ornament`, `kids__snowflake-on-scalloped-backing`, `papercut__nativity-silhouette-scherenschnitt`, `papercut__glitter-snowflakes-card` | table, corners, light, plain card |
| `11-cutout-lettering` | `hand-cut__printed-letters-cut-out-xmas-card`, `hand-cut__merry-cut-from-patterned-paper-card`, `hand-cut__letter-o-from-scissor-cut-teardrops`, `hand-cut__kindergarten-alphabet-wall-construction-paper`, `hand-cut__freehand-scissor-letters-orange-paper`, `hand-cut__kid-letter-k-painted-paper-glue-shine`, `ransom-note__alphabet-chips-varied-fonts`, `ransom-note__magazine-collage-card-silhouette-chips` | border, dyed paper, light, lift |
| `01-scissors-cuts` | `kid-cut__preschool-cutting-img4515`, `kid-cut__red-things-homework-collage`, `cut-edge__printed-paper-hearts-white-core` | cutting, border, edges |
| `16-paper-on-tables-lighting` | `stack__scattered-white-cards-top-down` | white on white |

Extra photos for noise only: `single-sheet__blank-sheet-on-wood-laminate` and `letter-envelope__handwritten-letter-phone-shadow`, both in folder 16.

## 7. Task briefs

For all briefs: paths are under `app/src`. Work from `team/integrate`. Make the same harness picture before and after. Do not record golden pictures in each branch; record them once after merging, and look at them first. God-like must stay free of mistakes.

**1. Give white paper its shading back (S to M).**
Goal: shading on white card becomes visible. Files: `render/capture/toneLut.ts`, `render/deskPass.ts` (`deskToneFit`), `render/shaders/desk.ts` (line 294 repeats the curve), `render/__tests__/captureChain.test.ts`. Fix: replace `shoulder()` by `shoulderFrom(e, 0.90)` for clean, camera and phone; leave the scanner alone; then lower the exposure by about 8 % so white card stays at Y 0.78 to 0.80. The film curves use `shoulder()` too: decide film by film, by eye. Check: `styles&styles=cutglue` range over the plain card at least 6 % (now about 4 %); in `whitestack` the sheets can be told apart; nothing clips to 255; table and desk still match in tone.

**2. A window that is near (S).**
Goal: one side of the card is a little brighter and cooler. Files: `model/sceneData.ts` and its tests. Fix: the numbers in G2. Check: with brief 1, range about 10 %, R/G drift 0.01 to 0.02, no second visible shadow, and other presets unchanged. Changing the `daylight-window` preset also changes every style that uses it; look at each.

**3. A card that lies on the table (S).**
Goal: card and table stop looking like two layers. Files: `render/shaders/surface.ts`, `render/Renderer.ts` (table uniforms), one constant in `render/shaders/piece.ts`. Fix: the numbers in G3. Check: `depth&styles=cutglue&surface=wood`, three seeds: no seam along an edge, shadow width clearly varies, corners sharp at 200 %. Tiled exports must agree across tile borders.

**4. Plain coloured paper (S).**
Goal: dyed paper is smooth. File: `model/papers.ts`. Fix: the numbers in G4. First set scuff to 0 once, to prove that the patches come from it. Check: variation inside one red letter at most 1.5 % (now 2.8 to 4 %); no patch borders on the dark green card; white printer paper unchanged to the eye.

**5. An uneven border (M).**
Goal: the border looks cut by hand, not computed. Files: `cut/plan.ts` and its tests. Fix: the numbers in G5, as an extra term in `marginWander()`; keep the fast one. Check: widest / narrowest border on one tree at least 3 at Weekend crafter; the picture is never cut into more than today; letters and God-like byte-identical.

**6. Phone noise without colour clouds (S).**
Goal: phone pictures look like good modern phones. Files: `render/capture/uniforms.ts`, its tests. Fix: the numbers in G6. Check: medium band R-G at most 0.45 of 255 on plain card in the evening scene (now 0.95); the low-light setting is still clearly noisy.

**7. A few corners come up (M).**
Goal: one or two places per card where the shadow opens. Files: `build/rasterize.ts` (`computeLift`), `render/imperfections.ts`, possibly `glue/contact.ts` (`contactLiftMm`) and `model/paperBend.ts`, which are written but not used. Fix: the numbers in G7. Check: `depth` with two seeds: about one piece in three has a shadow from 0 to 0.7 mm wide; the rest are unchanged; God-like flat. Read `PAPER_BENDING.md` first; its lifted-corner task is the same work.

**8. Wood that looks like wood (M).**
Goal: the table passes at normal size. File: `render/shaders/surface.ts`. Fix: the numbers in G8. Check: beside `card__homemade-christmas-cards` at the same scale; no shimmer when zooming; frame time not more than 0.5 ms higher.

**9. Paper structure you can see (S to M).**
Goal: plain card has soft structure, not only noise. Files: `model/papers.ts`, `render/shaders/paper.ts` only if the table values are not enough. Fix: the numbers in G9. Check: medium / fine 0.6 to 0.8; no visible repeat over a whole A5 card. The piece shader is close to its compile-time limit, so add nothing without removing something.

**10. Clean blade cuts (S, after question 2).**
Goal: scissor and knife edges are clean on the lit side. Files: `render/edgeFibres.ts`, `render/edgeOcclusion.ts`, `model/sceneData.ts` (`STYLE_FINISH_EXTRA`) and `model/__tests__/edgeFibresModel.test.ts`. Fix: the numbers in G10. Check: two pictures side by side for the owner; torn edges byte-identical.

### What can run together

State of the branches at 02:20 on 22 December; check again before starting.

- **Now, at the same time: 1, 4, 5, 6.** They share no source file. 1 and 6 may both change `captureChain.test.ts`; put new tests in separate files.
  Brief 5: `team/edge-sim` and `team/minimal` also hold a version of `cut/plan.ts`, so merge those first or expect a small conflict. Brief 4: `team/watercolour` also changes `model/papers.ts`, in another table.
- **After `team/realism-light` has landed: 2 and 3.** It has uncommitted work in `sceneData.ts`, `surface.ts`, `piece.ts` and `Renderer.ts`. 2 and 3 can then run together.
- **Next: 8 after 3** (same shader), **9 after 1 and 4** (same table, and 1 changes how strong it looks), **7 after `team/edge-sim`** (same `rasterize.ts`). 7, 8 and 9 can run together.
- **10** waits for the owner, and shares `sceneData.ts` with 2: run it after 2.
- Judge 2 and 9 only with 1 merged; their numbers assume it.
