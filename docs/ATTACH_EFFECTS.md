# What the way a piece is made and stuck down does to the piece

Owner, 20 Dec: "the method of sticking something down should have more effect on what's being stuck down. Glue makes paper a bit wet,
especially when done by someone not skilled. using foam pads can be seen through some papers where the pads are. it also lifts the
paper up from the card since it has thickness" and "you should go through all the things and think about these types of effects".

Rule: every method (glue, tape, tool, paper) has a physical side effect on the piece, not only a look of its own. Effects scale with
skill (clumsy = more, God-like = the physical minimum) and with the paper (thin and absorbent = most). Status: B built, P partly, M missing.

## Adhesives (GLU-141..)
| Method | Effect on the piece | Skill | Status |
|---|---|---|---|
| Wet glue (PVA, glue stick, glitter glue) | paper cockles (buckles) and darkens a touch where wet; thin absorbent paper worst | clumsy hand = wetter (x1.5 Daycare, x1 Weekend, x0.5 God-like); ridges run across the paper grain on grained papers (21 Dec, seen: yes (21 Dec round 3: PVA on a 1.6x star at Daycare, grain 0 vs 90 degrees, glue-minus-dry difference shows vertical ridge streaks at 0 and horizontal ones at 90, i.e. across the grain and rotating with it; soft and not noisy, but at normal view faint under the fibre texture)) | B 20 Dec (`glueCockleFactor`, `wetSkillMult`, seen: yes (21 Dec: newsprint tree, PVA vs no glue at Daycare, amplified difference shows darker horizontal wet bands and a darker rim; modest at 1x, plausible)) |
| Wet glue | wet patch dries to a faint tide-mark / stiffer paper; ink on newsprint/inkjet can bleed | by skill | P 20 Dec: faint darker tide line at the rim of damp patches built (seen: renders, too faint to judge); ink feather B 20 Dec (`inkFeatherShow`, `u_feather` in piece.ts: wet PVA on newsprint-like paper, one wider print sample plus slight darkening; seen: yes (21 Dec: no feathering you can pick out by eye on the soft bauble photo; only a faint darkening; text letters ignored the newspaper paper override)) |
| Wet glue | paper stretches then shrinks: a big glued sheet pulls the card into a gentle bow | by size and skill | P 21 Dec: big-sheet bow of the piece between glue points built as shading (`bigSheetBow`, shader `u_sheetBow`: unglued stretches puff up and slope into each glue point; pieces over 80 mm, thin paper and wet glue most, clumsy hand more; seen: yes (21 Dec: 100 mm tree on newsprint, the middle lightens and the sides darken in the difference image; at 1x it reads only as a slightly uneven tone, subtle)); the card itself does not bow M |
| Glue stick | dry-ish: little cockle, streaks telegraph through thin paper; lumps raise the paper | by skill | P (streak bumps built) |
| Spray / rubber cement | very thin film, almost no wetting; rubber cement yellows and stains thin paper with age | age | P 20 Dec: footprint yellow-brown tint built (`adhesiveAgeTint`, shader `u_ageTint`; rubber cement 0.5, foam and tape 0.3, scaled by paper aging; seen: yes (21 Dec: tissue, aging 1, rubber cement vs none is only about 2.5/255 darker, no clear yellow; faint, plausible but too subtle)); paper stain around it M |
| Foam pads | lift the piece by the pad thickness (2 mm) with a hard shadow gap and visible pad edges | pad size and placement by skill | B (lift + pads poking out) |
| Foam pads | white pads show through see-through paper (tissue, vellum, newspaper, parchment) as pale squares; never through opaque paper, fresh or aged, in Standard, 3D paper and Ray traced | paper only (its transmittance at its own thickness, `isOpaqueSheet`) | B 20 Dec, corrected 22 Dec: office, magazine and wrapping paper showed them too (`foamPadShow`, `adhesiveAgeTint`; seen: yes) |
| Foam pads | the middle of a big piece sags between pads; thin paper dimples at pad corners | paper stiffness | B 20 Dec (soft dimple at each pad rim, up to 0.12 mm on thin paper; seen: too subtle to judge at fit zoom) |
| Hot glue | blobs lift the piece 0.8 mm; strings and hairs at the edge; the glue shows as a lump or a dark spot through thin paper; hot glue can melt and warp thin plastic/foil | by skill | P (lift, blobs, strings, dark show-through under thin paper built 20 Dec, seen: too subtle to judge; foil warp B 20 Dec: `hotGlueFoilWarp`, shader `u_foilWarp`, raised bump over the bead footprint with a bright rim, foil only, thin more than stiff; seen: yes (21 Dec: bright bump rims over the bead footprints show in the difference image but are lost in the strong foil crinkle at 1x; long hot-glue strings crossing the piece are the most visible thing); thin plastic M); bead look tuned 21 Dec against the REAL photos in references/06b-hot-glue (blobs on a board, perfboard feet, glue gun on paper; all real, no renders used for calibration): headless renders at 240 % on printer paper over the bauble, default light and christmas-evening, skill 0, 0.5, 1 (seen: yes (21 Dec: before, the beads were grey-cream with a thin flat interior and a faint dome; after, flanks are darker on the unlit side, the body is warmer amber, a broad soft sheen plus the sharp glint sit on the lit side, thin edges glow faintly, the card is visibly bent under the lens; closer to the real domes, still cleaner and less milky than the perfboard feet); not compared at the real photos' exact lighting, strings not re-checked) |
| Tape (corners, loops) | flat; the piece lies on the card; tape shows through thin paper only on the sticky side | by skill (cut, laid); overlapping strips darken a little where doubled; masking/washi long edges fray by skill (21 Dec, `tapeSeam.ts`, seen: yes headless, subtle) | B (GLU-135) |
| Glue under glitter | wet glue under glitter makes thin paper curl toward the glued side | by skill | P 20 Dec: glitter-glue curl built as a shading tilt/lift toward the glue (`glitterGlueCurl`, shader `u_gCurl`; grows with amount, falls with stiffness, 0 at God-like; no CPU geometry curl hook exists, so the piece outline does not actually bend; seen: yes (21 Dec: tiny, mean about 2/255; a soft tonal lift only, not readable as a curl)) |
| Loose (dry fit) | no effect; pieces can lift, slide, curl at the edges | none | P |

## Papers (what each paper does when it is stuck)
| Paper | Effect | Status |
|---|---|---|
| Tissue, vellum | glue shows through as darker/clearer patches; wrinkles easily; tears when wet | P (4 % transmission patches built) |
| Newspaper, magazine, printer, wrapping | thin: cockle most, pads and glue show through, ink may feather | B (cockle, pads, ink feather) |
| Construction paper | absorbent: glue soaks in and darkens | P |
| Cardstock, cardboard, foil | rigid or non-absorbent: almost no wet effect; foil shows every lump and wrinkle as a bright ridge | P |
| Glossy photo paper | glue does not soak in: stays wet longer, slides when pressed; can mark the print | P 21 Dec: squeeze-out smear built as shading only (`glossySlideSmear`, shader `u_slide`: bright glossy smear along one per-piece side of the edge, wet glue on gloss >= 0.85 non-metal paper, 0 at God-like; no CPU placement hook outside state/, so the piece does not actually offset or rotate; seen: yes (21 Dec: NO smear visible by eye on a glossy bauble at Daycare, amount 1, mess 0.5; mean difference 0.7/255, only a thin dark rim; looks wrong/too weak, not changed)) |

## Tools and handling (CUT / glue skill)
| Tool | Effect | Status |
|---|---|---|
| Scissors, knife, torn | edge quality by skill (built); torn edges curl a little as they dry | B / P 21 Dec: torn curl built as shading (`tornEdgeCurl`, shader `u_tornCurl`: edge band lifts and tilts outward within 2.5 mm, more where glue is absent, thin paper most; torn tool only; seen: yes (21 Dec: torn newsprint tree, glued vs not; edge band differs by a few levels, no readable curl; subtle)) |
| Pressing the piece down | an unskilled press traps air bubbles and wrinkles; a skilled press is flat | P (tape bubbles built; wet-glue bubbles B 20 Dec: `pressBubbleShow`, shader `u_bubble`, sparse soft blisters that lift and lighten a hair, 0 for dry glues and at God-like, capped 0.6; seen: yes (21 Dec: three small round blisters with a colour fringe on glossy photo paper at Daycare, visible in the difference image, barely by eye)) |
| Time under a heavy book | flatter; wet-glue cockle relaxes | M |
| Age | wet-glue tide-marks and foam yellow; tape and rubber cement yellow | P (tape yellows in the glue layer; rubber cement / foam / tape footprint tint under the paper built 20 Dec, seen: yes 21 Dec, faint) |

## Strengthening pass, 21 Dec (agent, headless A/B at Daycare vs God-like / Master, normal zoom)
The first look check found these effects too faint at 1x. Gains were raised (shader numeric constants in piece.ts only, no new code paths, piece HLSL stays 1.038x of reference) and re-seen:
| Effect | Before | After (seen) |
|---|---|---|
| Ink feather (PVA, newsprint) | not pickable by eye | wider print sample (blur +3.0), x2.2 gain, darkening 0.2: Daycare newsprint tree and bauble show soft, darker, bled ink and dimmed edges; God-like crisp. Mean diff vs no glue on the tree 3.7 -> 8.7/255. Slightly heavy on busy photos but plausible |
| Rubber cement / foam / tape yellowing | 2.5/255 | tint colour (0.90,0.74,0.44), k rubber 0.75, foam/tape 0.45, cap 0.75: aged rubber cement on printer paper now shows clear brown-yellow blotches where the cement lies (stain-like); on red tissue still only 3.6/255 (yellow on red hides) |
| Press bubbles | invisible | blister density 55 % of 11 mm cells, radius 1.6-3.4 mm, lift x5 and lighten x1.0: pale soft round blots on printer paper at Daycare; at Master only a few faint ones; none at God-like. Pale blots on beige can read slightly spot-like |
| Big-sheet bow | invisible | size ramp 80-200 mm (was 80-300), slope and lift x4: a 100 mm tree shows an uneven puffed tone between glue points; still shading only |
| Torn-edge curl | a few levels | band 4 mm (was 2.5), lift and tilt x3-5: glued torn newsprint edge band shows a darker, lifted shadow fringe |
| Hot-glue foil warp | lost in crinkle | slope x7, rim glint x4: bright raised bead outlines along the bead worm now show in the diff (up to 125/255) and faintly by eye in the foil crinkle; still the weakest effect |
| Glitter-glue curl | 1.4/255 | slope x10, lift x6: soft bright streak and tilt along the glued rim; subtle by eye |
| Glossy slide smear | 0.7/255 | band 4 mm (was 1.6), side width wider, brightness x5, lift x4: lighter squeeze-out band along one side of a glossy cut at Daycare; mean diff 0.7 -> 1.6/255, still modest |
| Round 2 (21 Dec, look check round 2: bow, bubbles, slide still faint at 1x Daycare) | see rows above | CPU gains: pressBubbleShow x1.25 / cap 0.9 (was x0.8 / 0.6), bigSheetBow x2.2 (was 1.4), glossySlideSmear x1.3 / cap 0.9 (was 0.9 / 0.7). Shader constants: bow slope 0.7 / lift 0.7 / slope cap 0.3 (were 0.4/0.4/0.2), slide lighten x3 (2.0 vs 1.2) and lift 0.35, bubble lift 0.8 and lighten 1.4 (were 0.6 / 1.0). Seen at 1x Daycare: three pale round blots on the newsprint bauble, scattered soft blots on the printer tree, bright domed blisters on glossy photo paper (a touch bead-like), slide smear still shows only as a light edge band; the bow is still the weakest (puffing is shading only). Piece HLSL ratio stays <= 1.05 (0.84). G1 identity re-recorded (only piece-bearing probes change; the bare card is identical) |
| Hot-glue strings | 30-150 mm (looked ~20 mm over-long) | length 4-18 mm at Daycare, 3-14 Kindergarten, 2-5 Master, cap 40 mm (HOT_STRING_VERSION 2): typical 6-10 mm at Daycare, shorter at Master, none at God-like |
| Round 5 (21 Dec, effect off vs on in one session, Daycare vs Master, 1.2x and 3x; seen: yes) | foil warp: bright bump rims and a changed crinkle over the bead footprints, faint but visible, unchanged. Adhesive yellowing (aged rubber cement): clear warm brown cast and blotches over the footprint, unchanged. Hot-glue strings: clearly visible, glassy, 4-18 mm, unchanged. Glossy slide smear: lighter band down one edge, just noticeable, unchanged | glitter curl invisible by eye: shader slope 0.8 to 4.0, cap 0.45 to 1.5, lift 0.9 to 5.0 (two steps, 2.5x then 2x), now faint creases and soft pink patches inside the glued rim. Sheet bow invisible by eye: slope 0.7 to 2.8, cap 0.3 to 0.8, lift 0.7 to 2.8 (a step to 4.0 drew dark crease lines across the whole default tree, too strong, backed off); still the weakest, a faint uneven tone. Piece HLSL 0.84x; G1 identity re-recorded |

## Next build order
1. Seen check of the two built effects in the running app (wet cockle at Daycare vs God-like; pads under newspaper/tissue).
2. Hot-glue warp of foil / thin plastic.
3. Wet glue: tide-mark when dry, ink feather on newsprint, big-sheet bow.
4. Rubber cement / foam / tape yellowing with age.
5. Pressing and bubbles under glued paper (built 20 Dec, unseen).

## The attachment effects looked at on 25 Dec (on and off, Standard view, normal size; not compared with a real photo)
| Effect | Seen | Done |
|---|---|---|
| Glitter-glue curl | dark slanting creases across the whole sheet | mended for pieces made from now on: the sheet's edges rise toward the glue with a soft shade, no creases (subtle) |
| Slide on glossy photo paper | a washed-out band with a tinted halo | mended for pieces made from now on: a thin film along one side that dries matt, no band, no halo |
| Big-sheet bow (newspaper, Daycare) | cannot be seen: at most 3 of 255 levels | nothing changed |
| Torn-edge curl (newspaper, Daycare) | cannot be seen: 0.16 % of pixels differ by more than 6 levels | nothing changed |
| Hot glue showing through (newspaper, Daycare) | cannot be seen: at most 5 of 255 levels | nothing changed |

Pieces saved before keep their drawing (layer mark `drawV`).
