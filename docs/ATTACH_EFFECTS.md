# What the way a piece is made and stuck down does to the piece

Owner, 20 Dec: "the method of sticking something down should have more effect on what's being stuck down. Glue makes paper a bit wet,
especially when done by someone not skilled. using foam pads can be seen through some papers where the pads are. it also lifts the
paper up from the card since it has thickness" and "you should go through all the things and think about these types of effects".

Rule: every method (glue, tape, tool, paper) has a physical side effect on the piece, not only a look of its own. Effects scale with
skill (clumsy = more, God-like = the physical minimum) and with the paper (thin and absorbent = most). Status: B built, P partly, M missing.

## Adhesives (GLU-141..)
| Method | Effect on the piece | Skill | Status |
|---|---|---|---|
| Wet glue (PVA, glue stick, glitter glue) | paper cockles (buckles) and darkens a touch where wet; thin absorbent paper worst | clumsy hand = wetter (x1.5 Daycare, x1 Weekend, x0.5 God-like) | B 20 Dec (`glueCockleFactor`, `wetSkillMult`, seen: yes (21 Dec: newsprint tree, PVA vs no glue at Daycare, amplified difference shows darker horizontal wet bands and a darker rim; modest at 1x, plausible)) |
| Wet glue | wet patch dries to a faint tide-mark / stiffer paper; ink on newsprint/inkjet can bleed | by skill | P 20 Dec: faint darker tide line at the rim of damp patches built (seen: renders, too faint to judge); ink feather B 20 Dec (`inkFeatherShow`, `u_feather` in piece.ts: wet PVA on newsprint-like paper, one wider print sample plus slight darkening; seen: yes (21 Dec: no feathering you can pick out by eye on the soft bauble photo; only a faint darkening; text letters ignored the newspaper paper override)) |
| Wet glue | paper stretches then shrinks: a big glued sheet pulls the card into a gentle bow | by size and skill | P 21 Dec: big-sheet bow of the piece between glue points built as shading (`bigSheetBow`, shader `u_sheetBow`: unglued stretches puff up and slope into each glue point; pieces over 80 mm, thin paper and wet glue most, clumsy hand more; seen: yes (21 Dec: 100 mm tree on newsprint, the middle lightens and the sides darken in the difference image; at 1x it reads only as a slightly uneven tone, subtle)); the card itself does not bow M |
| Glue stick | dry-ish: little cockle, streaks telegraph through thin paper; lumps raise the paper | by skill | P (streak bumps built) |
| Spray / rubber cement | very thin film, almost no wetting; rubber cement yellows and stains thin paper with age | age | P 20 Dec: footprint yellow-brown tint built (`adhesiveAgeTint`, shader `u_ageTint`; rubber cement 0.5, foam and tape 0.3, scaled by paper aging; seen: yes (21 Dec: tissue, aging 1, rubber cement vs none is only about 2.5/255 darker, no clear yellow; faint, plausible but too subtle)); paper stain around it M |
| Foam pads | lift the piece by the pad thickness (2 mm) with a hard shadow gap and visible pad edges | pad size and placement by skill | B (lift + pads poking out) |
| Foam pads | white pads show through thin or translucent paper as pale squares | paper only | B 20 Dec (`foamPadShow`, shader `u_padShow`, seen: no) |
| Foam pads | the middle of a big piece sags between pads; thin paper dimples at pad corners | paper stiffness | B 20 Dec (soft dimple at each pad rim, up to 0.12 mm on thin paper; seen: too subtle to judge at fit zoom) |
| Hot glue | blobs lift the piece 0.8 mm; strings and hairs at the edge; the glue shows as a lump or a dark spot through thin paper; hot glue can melt and warp thin plastic/foil | by skill | P (lift, blobs, strings, dark show-through under thin paper built 20 Dec, seen: too subtle to judge; foil warp B 20 Dec: `hotGlueFoilWarp`, shader `u_foilWarp`, raised bump over the bead footprint with a bright rim, foil only, thin more than stiff; seen: yes (21 Dec: bright bump rims over the bead footprints show in the difference image but are lost in the strong foil crinkle at 1x; long hot-glue strings crossing the piece are the most visible thing); thin plastic M) |
| Tape (corners, loops) | flat; the piece lies on the card; tape shows through thin paper only on the sticky side | by skill (cut, laid) | B (GLU-135) |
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

## Next build order
1. Seen check of the two built effects in the running app (wet cockle at Daycare vs God-like; pads under newspaper/tissue).
2. Hot-glue warp of foil / thin plastic.
3. Wet glue: tide-mark when dry, ink feather on newsprint, big-sheet bow.
4. Rubber cement / foam / tape yellowing with age.
5. Pressing and bubbles under glued paper (built 20 Dec, unseen).
