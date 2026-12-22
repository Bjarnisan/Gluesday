# The skill model: how skill changes each task, and how faults happen

Written 22 Dec 2026. This document defines how the skill ladder should act on every job a card maker does in
Gluesday, and exactly how each fault comes about. It answers the owner's request: "really think about and define how
skill level should effect how things are done. For example you don't need a high skill level before you're able to
lay down tape straight. I'm sure other things should be equally adjusted. While at it it should also better define
how exactly the faults occure."

The numbers in sections C and D are encoded in `app/src/model/skillTasks.ts` (pure, tested, not wired in yet).
Section E lists what to change in today's code. Nothing in this document changes a render by itself.

**Tags on numbers**

| Tag | Meaning |
|---|---|
| **[M]** | Read off a real photo or scan in `references/` (only files whose manifest says `capture: photo` or `scan` and `realism_use: ground-truth`). The file or the folder's notes are named. These are ranges judged by eye, not instrument measurements. |
| **[C]** | Cited: stated in a published source. The sources are those already checked in `references/research/PAPER_MECHANICS.md` section 14 and the occupational-therapy checklists quoted in `references/01-scissors-cuts/NOTES.md`. |
| **[D]** | Derived here from tagged numbers, or from the model, by arithmetic that is shown or by running `skillTasks.ts`. |
| **[E]** | Estimated. No source. A starting value to tune against real photos. |
| **[T]** | Today's value in the code (file named). |
| **[O]** | The owner's own observation, quoted. |

Most numbers for gluing, pressing, placing and tidiness are [E]: there is no published measurement of how crooked a
five-year-old sticks a paper star. Every *worst* and *master* value in the model is [E] unless a tag beside it says
otherwise; the values at the levels in between are [D] from those.

---

## 0. The principles in short

1. **A task is as hard as the abilities it needs.** Each task draws on a few of eight abilities (aim, steadiness,
   two hands together, force control, planning, patience, knowing the material, tidiness). A maker has each ability
   to a degree set by the ladder. A task goes wrong only as far as an ability it needs falls short. Tape needs
   little more than aim, which comes early, so it is reliable from just above Kindergarten. A small inside curve
   with scissors needs two hands working together, a steady hand and patience, which come late, so it is still
   shaky at Weekend crafter.
2. **The tool and the material do part of the job, and skill only acts on what is left.** A strip of tape is
   straight and equally wide because it comes off a roll that way; a punched hole is round because the punch is; a
   pinking tooth has the blade's shape; paper comes flat with straight factory edges; glue comes out of a nozzle of
   one size; foam pads are pre-cut squares. Skill must never bend the tape, vary its width, deform the hole or
   change the pad. For each task the model lists what is actually free (section A), and a fault is only allowed if
   it is possible given how the material is made and supplied.
3. **How often and how big are separate.** Skill mostly changes how often a fault happens. Faults come in two
   kinds. A *mark* is the hand's ordinary error showing at one moment (the step where a cut restarts, an overcut at
   a corner); it shrinks with skill. An *accident* is all or nothing (a snip into the piece, a fingerprint, a glue
   string, a folded-over tape end); its size is set by what happened, so a Master's rare accident is still plain
   to see. Today most tables shrink rate and size together, which is why skilled work reads as "the same mess,
   fainter".
4. **A fault has a trigger, not just a probability.** A restart step can only sit where the scissors were
   reopened; a glue string only where the nozzle was lifted; a lifted corner only at a corner the glue did not
   reach; a bubble only where the edges were pressed before the middle. Every fault in section C names its
   trigger, so the code can place it where it would really be.
5. **Skill changes the method, not only the noise.** A master does not tear freehand more steadily; they fold,
   crease and tear along the crease. A child does not pierce a hole worse; they cut in from the edge. Tasks list
   the method per level, and the method decides which faults are possible at all.
6. **Some things are hard for every real hand.** Not everything is clean at Master. Ending a bead of hot glue
   neatly, tearing freehand to a line, and keeping the ridge of a glue bead even are never fully mastered; the
   model gives them a large value at Master, and only God-like removes it. The opposite also holds: an easy job
   (tape, a sticker, a punch) is as good at Weekend crafter as it will ever get.
7. **Order matters.** A card is built in an order, and what is laid later presses on what lies below. Glue under a
   piece is squashed flat by that piece; a strip of tape over a raised edge bridges it; a fingerprint can only be
   on something that was already there when the finger was gluey. A fault or a shape that ignores the order looks
   pasted on.
8. **Habits and moods tie faults together.** Part of every error is the maker's habit and has one sign all over
   the card (a right-hander's letters climb to the right; their tape tilts the same way each time). A rushed piece
   is badly cut and badly glued. Faults are not independent dice per piece.
9. **Context makes the same task easier or harder.** A tight curve, a small letter, thick card, floppy tissue and
   working across the grain raise what the task needs; a ruler or a tape dispenser lowers it. So a hard spot can
   trouble even a Master, and an easy one is done well by a child.
10. **The fixed rules stay.** No gating; God-like has exactly zero faults and zero hand error, with the tool's
    physical limits times 0.75; everything is seeded; Weekend crafter, the default, must look good untouched. Two
    new hard guarantees: from Weekend crafter up, tape is laid straight and lettering is readable (in full from
    ladder 0.4). By the owner's decision Kindergarten lettering is clumsy but readable and Daycare lettering may be
    really hard to read [O]: "I think Daycare is too good. I really liked how letters became really hard to read.
    Kindergarten can get a slight downgrade. the rest is good".

---

## A. Inventory: every task, what it does today, and whether that is believable

"Free" lists what the hand actually decides; everything else is fixed by the tool or the material. "Today" names
the file and the shape of its curve. The ladder values are Daycare 0, Kindergarten 0.25, Weekend crafter 0.5,
Master 0.75, God-like 1 (D, K, W, M, G below).

### A.1 Cutting

| Task | Free | Today [T] | Believable? |
|---|---|---|---|
| Scissors, straight line | sideways wander; where each snip restarts | `cut/snips.ts` `snipParams`: wander SD 1.2 / 0.8 / 0.2 / 0.07 mm (D/K/W/M), one value for straight and curved runs, widened by an "awkward" term | Mostly. Straight runs should be a little easier than curves and their error should grow with length (a long cut drifts). |
| Scissors, outside curve | wander; chord length; where the paper is re-gripped | same table; facets by `thetaTurn` 38 to 8 degrees; at W every regrip leaves a kink (`kinkP` 1, about 12 degrees) and a tag (`regripTag` 1) | The amounts are fine. The rates at W are not: a fault at every single regrip reads as a pattern, not as "the odd slip". Should be about 1 regrip in 5 at W and 1 in 8 at M (C.3). |
| Scissors, inside corner | whether to go in at all; where the snip stops | `overcutSpec` chance 0.6 to 0.05; `overcutMean` 3.5 / 3 / 0.6 / 0.35 mm; `UNDERSHOOT_P`; bridging by `minFeatureMm` | Yes. This is the best-modelled task. |
| Scissors, hole | whether to bother; how to get in; where the loop closes | `cut/holePlan.ts`: pierce or slit by level (`TECHNIQUE_PIERCE`, `TECHNIQUE_SLIT`), `closureMark` 0.8 to 0.4 | Yes. It already changes the method with the level (principle 5). |
| Scissors, small letters | stroke width; counters | same tables with small-work caps (error at most 0.35 of the stroke, events at most 0.4) | Yes, and the caps are what keeps letters readable. Keep them as a named guarantee. |
| Knife, straight | wander; where the blade stops | `cut/knife.ts` `KNIFE.driftMm` 1 / 0.55 / 0.15 / 0.05; `slipsPer350` (ruler slips) | Unclear. The code has ruler slips, so a ruler is implied, but the wander does not say whether a ruler is in use. With a ruler a W cut is as straight as a Master's [C: Higashi and Kanai 2020, wide tunnels]; freehand it is not. Make the ruler explicit (C.7). |
| Knife, curve | wander; stroke length | same table | Yes. |
| Knife, inside corner | where the stroke stops | `overcutP` 0.75 to 0.12, 4 to 0.35 mm | Yes. |
| Knife, small letters | counters | `holeHack`, `KNIFE_HOLE_KID_FLOOR` | Yes. |
| Pinking shears | lining the teeth up at each new bite; the envelope | `cut/decorative.ts` `DECO.phaseErr` 0.4 to 0.05 of a tooth | Yes: the tooth shape is the blade's and only the restart is the hand's. This is principle 2 done right. |
| Deckle shears | the same | same table as pinking | Nearly. An irregular pattern hides a missed restart, so deckle should be easier than pinking; today they share every number. |
| Tearing | where each pull ends; how far the pinch is from the tear | `cut/torn.ts` `TORN.wanderMm` 6 / 4.7 / 1 / 0.32, `driftMm` 5 / 3.7 / 0.5 / 0.16 | No. Freehand tearing is hard for everyone: the paper, not the hand, decides much of the path. Real careful adults wander 2 to 6 mm over 10 cm and casual adults 5 to 15 mm [M: `references/03-torn-edges` notes]. Today's W and M are three to five times too precise. A skilled tearer gets a clean line by changing method (crease, ruler or wet line), not by a steadier freehand pull. |
| Burning | where the flame is held and for how long | `cut/burned.ts` `BURN` tables | Yes. Hard at every level, and it is. |
| Folding (as an edge) | where the fold lands; whether it is scored | `cut/folded.ts`: straight lerps on the research index | Partly. Position and angle errors are not modelled as such; double creases and cracks are missing (C.10). |
| Punching | where the punch is put | `fonts/punch.ts`: no skill effect | Right for the shape. Placement scatter and the odd hanging chad at the low end are missing. |
| Laser and die | nothing by hand; the set-up | `cut/laser.ts` `laserSetupLite`: kerf, registration, incomplete cuts by badness | Yes. It is a machine and the skill is the set-up; it belongs to the Materials channel, not Cutting. |

### A.2 Tape

| Task | Free | Today [T] | Believable? |
|---|---|---|---|
| Laying a strip straight | the angle and the place it lands; nothing else: the strip itself is a straight ribbon of one width | `glue/tapeSkill.ts`: no angle or offset at all, but `EDGE_WAVE_MM` 1.1 / 0.7 / 0.3 / 0.07 (wavy long edges) and `TAPER_MM` 1.6 / 1.0 / 0.4 / 0.08 (narrower at one end) | No, and the owner has said so [O]: "It becomes wider and narrower in places as if streched, but the tape comes on a roll with equal width the entire way." Wavy edges and taper are impossible for a slit ribbon. They go to zero at every level. What a clumsy hand really does is lay the strip at an angle, crease it, and now and then fold an end over on itself (C.11). |
| Cutting or tearing the end | how square; how ragged; with a dispenser, nothing | `TEAR_SCALE`, `CUT_WAVER_MM`, `END_SKEW` 3 / 2 / 1 / 0.3, `CUT_JAG_MM` | Mostly. A 15 to 19 mm cut across a strip is easy from about age 7, so W should already equal M. Crepe and washi tear square by themselves; film tape stretches and whitens [M: `references/07-tapes-fasteners` notes 1.1 to 1.3]. |
| Rubbing it down | creases, bubbles, lifted tips | `WRINKLES_PER_40MM` 6 / 4 / 2 / 0.5, `BUBBLES_PER_STRIP` 2.4 / 1.6 / 0.8 / 0.2 | Too clumsy at W: two creases on every 40 mm strip is not an ordinary adult. About 0.4 [E]. |

### A.3 Glue, spreading, pressing

| Task | Free | Today [T] | Believable? |
|---|---|---|---|
| Glue stick | where it is rubbed; how hard | `model/materials.ts` adds mess, amount and lift linearly in the ladder | The line is the problem: the same slope for every glue. Coverage to the edges is a planning matter, learned by about age 8. |
| Liquid glue line | squeeze force; speed; the bead width is set by the nozzle | `strokeHand.ts` in the glue worktree: `BEAD_WOBBLE` 1.6 / 1.3 / 1 / 0.5, blobs and thin spots only below W | Yes in shape. Note the nozzle rule (principle 2): the bead can be fatter where the hand slows or squeezes, never thinner than the nozzle lays at that speed, and blobs sit at starts and stops. |
| Spray | distance; masking | none | Missing. |
| Hot glue | when and how the nozzle is lifted; the squeeze; the speed | `glue/hotStringMap.ts`: strings per piece 7 / 5 / 2.5 / 0.7 by area; the bead itself is a smooth, even ridge with round ends | No, and the owner has said so [O]: "the glue is still too even. the top ridge is in too straight of a line", "The start is too evenly round and the tip is a bit too perfect as it's dificult to end the glue line properly", and "where the glue is under the red felt pad, it should have gotten squished when the red felt was placed on top". Three things are wrong: the ridge is uneven for every real hand; a clean end is a late-learned skill and a worked end is normal even for adults; and glue under a piece is flattened by it (C.14). Also the string count is tied to the piece's area, where strings are really made one per lift-off of the nozzle. |
| Foam pads | how many, how near the edge | `glue/glueMap.ts` `foamPadShow`: paper only | Missing: pad showing at the edge, sag between pads. The pads themselves are identical squares at every level. |
| Spreading | evenness, reaching the edges | `glue/contact.ts` `glueEvenness` = 0.3 + 0.93 s (linear); `wetSkillMult` = 1.5 - s (linear) | Linear in the ladder: this is the "same curve for everything" the owner describes. |
| Pressing | how evenly, edges or not | `defaultPressing` 0.35 / 0.65 / 0.90 / 1.0 | Fine. |
| Smoothing out bubbles | order of pressing | `pressBubbleShow`: human x (1 - 0.6 s), so M still has 55 % of D's bubbles, then none at G | No. A cliff at God-like and almost no slope below it. Smoothing from the middle outwards is learned; a Master has next to none. |
| Other wet-glue looks | (several) | `glossySlideSmear`, `glitterGlueCurl`, `hotGlueFoilWarp`, `tornEdgeCurl`: multiplied by `beyondHumanScale` only | No slope at all below Master, then a cliff. Split each into its physical part (stays, x 0.75 at G) and its hand part (follows the task). |

### A.4 Placing

| Task | Free | Today [T] | Believable? |
|---|---|---|---|
| Placing a piece | where and at what angle it lands | `glue/contact.ts` `placementSlipMm`: 0.6 mm x (1 - s), used by nothing | The size is far too small at the low end (children are 1 to 5 mm and 5 to 20 degrees off [M: `references/06-glue-adhesives` notes]) and it is linear. |
| Stickers | the same, plus bubbles | `sticker/laySlip.ts`: angle SD 8 / 5.7 / 2 / 0.7 / 0, position 3 / 2.1 / 0.8 / 0.4 / 0 | Yes. This table is the pattern for all placing. |
| Lettering spacing and baseline | turn, height, gap of each letter; the drift of the line | `fonts/layout.ts`: the layer's `jitter` (default 0.4, giving up to 4.8 degrees and 2.8 % of the height), the same at every level | Not skill-driven at all. And the scatter is independent per letter, where a real line also climbs or sags as a whole and gets squeezed at the end (C.18). |

### A.5 Glitter, tidiness, materials

| Task | Free | Today [T] | Believable? |
|---|---|---|---|
| Glitter pour and blow | pour path, how hard the shake | `glitter/skill.ts`: five-stop tables | Yes. |
| Fingerprints, pencil lines, bends | clean hands; rubbing out | `render/imperfections.ts`: finger strength 0.4 + 0.6 kid; pencil trace only below ladder 0.375; bends by kid | The trace rule is right (a mark with a trigger: the line was drawn on the front). Fingerprints fade in strength with skill, where really they get rarer and stay fingerprint-sized. |
| Peeling care | speed and angle of the pull | `model/peelMarks.ts` `clumsiness` = 0.25 + 0.75 (1 - s); `model/glueCure.ts` `tugRisk` the same | Linear again. |
| Material and kit grade | nothing by hand | `model/materials.ts`: every effect linear in (1 - s); `BLADE_SHARPNESS` table | Sharpness has a real table. The rest is linear and God-like is "ideal". Acceptable until tuned; see E for the kit list. |

**The pattern behind the "no" rows.** Four shapes cause nearly all the trouble: a straight line in the ladder
value (`0.3 + 0.93 s`, `1.5 - s`, `0.25 + 0.75 (1 - s)`); a multiplication by `beyondHumanScale` alone (flat from
Daycare to Master, then a cliff); five-stop tables copied from one job to the next with the same proportions
(about 2.4 : 1.7 : 1 : 0.45); and faults the material cannot have (tape that changes width, a glue bead as even as
an extrusion). The cut tools, the hole plan and the sticker slip do not have these problems, because each was
given its own table and its own physical reasoning.

---

## B. The human model

### B.1 Eight abilities and when they arrive

Each ability is a number from 0 to 1 at each level, where 1 is the best real hand. God-like has the Master values;
its faults are removed separately (`beyondHumanScale`). All values are [E].

| Ability | What it is | D | K | W | M | When it matures, and the evidence |
|---|---|---|---|---|---|---|
| Aim | putting a point, an edge or a tool tip where the eye wants it | 0.15 | 0.45 | 0.85 | 1 | First. A 3-year-old cuts within 13 mm of a line, a 4-year-old within 6 mm [C: PDMS-2 scale as quoted in `references/01-scissors-cuts/NOTES.md` 1b]. |
| Steadiness | moving smoothly along a line | 0.10 | 0.35 | 0.80 | 1 | Middle childhood. Mistakes per wavy line cut: median 6 at age 5, 3 at 6, 1 at 7 to 8, 0 at 9 to 10 [C: Faber et al. 2025]. The floor is tremor: 0.17 mm RMS for an expert hand [C: Peral-Gutierrez et al. 2004]. |
| Two hands | one hand feeds and turns the paper while the other works the tool | 0.05 | 0.25 | 0.75 | 1 | Late childhood. Children close the blades fully at each stroke and do not turn the sheet; adults "rotate the paper, not the scissors" [M: `references/01-scissors-cuts` notes 1b, 1c]. |
| Force | grading a squeeze, a press, a pull | 0.10 | 0.30 | 0.75 | 1 | Late childhood. Children use 3 to 5 times the glue needed [M: `references/06-glue-adhesives` notes section 2]. |
| Planning | where to start, what order, a dry fit, a relief cut | 0.02 | 0.15 | 0.60 | 1 | Adolescence and practice. Children skip concave notches and bridge them with one straight cut [M: `references/01-scissors-cuts` notes 1b]. |
| Patience | going slowly where it matters; waiting for glue | 0.05 | 0.20 | 0.65 | 1 | Adulthood and care. Accuracy is bought with time: the steering law [C: Drury 1971; Accot and Zhai 1997; Yamanaka and Miyashita 2018 for scissors]. |
| Knowledge | how much glue, which way the grain runs, how hot glue strings | 0.02 | 0.10 | 0.55 | 1 | Only by doing. Of 116 adult students cutting a 10 cm flower, 55 % showed a visible deviation [C: Indreica 2023]: an ordinary adult is not an expert. |
| Tidiness | clean hands, wiping up, rubbing out the pencil | 0.05 | 0.15 | 0.60 | 1 | A habit, not a motor skill. |

"Two hands" is added to the seven abilities the brief names because it, more than anything, separates cutting a
straight line from cutting a curve.

### B.2 From abilities to a task's difficulty

Each task states how much of each ability it **needs** (0 to 1; context can push a need above 1, meaning harder
than the best hand does cleanly). For each needed ability take min(1, have / need). The maker's **ability at the
task** is the weighted geometric mean of those ratios, each weighted by its need. **Clumsiness** is 1 minus that:
0 means nothing falls short and the task is reliable; 1 means hopeless.

Every error size is then `master + (worst - master) x clumsiness^gamma`, where *worst* is a hand with no ability and
*master* the best real hand, and every fault rate the same. A task that is hard for everyone simply has a large
*master* value (principle 6). From Master to God-like everything of the hand is multiplied by `beyondHumanScale`
(to 0) and every physical limit by `beyondPhysicsScale` (to 0.75).

This gives one curve per task instead of one curve for all. "Reliable from" is the ladder value where clumsiness
first drops to 0.15 [D]:

| Reliable from | Tasks | Left at Master |
|---|---|---|
| 0.33 to 0.40 (age about 7 to 9) | deckle shears 0.33; cutting or tearing a tape end 0.36; laying a sticker 0.39; **laying tape straight 0.39**; scissors on a straight line 0.40; a punch 0.40 | tape 0.6 degrees SD; a straight scissors cut 0.08 mm RMS |
| 0.41 to 0.46 (a careful older child) | placing a piece 0.42; pressing down 0.44; folding 0.44; a knife along a straight line 0.44; tearing along a crease 0.44; pouring glitter 0.44; pinking 0.45; glue stick 0.45; spreading 0.46; knife inside corner 0.46 | fold 0.25 mm off; lifted corner at 3 % of corners |
| 0.47 to 0.51 (the ordinary adult, just) | liquid glue line 0.47; scissors and knife curves 0.48; foam pads 0.48; rubbing tape down 0.49; knife letters 0.50; smoothing bubbles 0.50; scissors inside corner 0.51; lining things up 0.51; leaving no marks 0.51 | a kink at 1 regrip in 8; overcut at 1 corner in 20, 0.35 mm |
| 0.53 to 0.57 (only with practice) | scissors letters 0.53; hot glue 0.53; peeling 0.53; freehand tearing 0.55; setting lettering 0.55; scissors holes 0.56; burning 0.56; containing glitter 0.56; cleaning up 0.56; clean hands 0.57; spray glue 0.57 | tearing still wanders 0.9 mm RMS; a worked end on 45 % of hot-glue beads |
| 0.63 | setting up a laser or die cutter | registration 0.03 mm |

So the default, Weekend crafter, is past "reliable" on the easy and middle jobs and still short on the last two
rows. That is the intended picture of an ordinary adult: tape, stickers, straight cuts and folds are fine; curves
and corners show the odd slip; tearing to a line, lettering by eye, hot glue and clean hands are where it shows.

### B.3 What context does

Context multiplies the needs (never the maker). All factors are the same at every level, so skill stays monotone.

| Context | Effect | Basis |
|---|---|---|
| Curve radius R against the task's reference (scissors 25 mm, knife 10 mm, tearing 40 mm) | needs for two hands and steadiness x (ref / R)^0.2, between 0.85 (straight) and 1.25 | [E]; direction from the steering law [C]. A 4 mm scissors curve leaves a Master at clumsiness 0.10. |
| Feature size against the reference (letter stroke 8 mm for scissors, 4 mm for a knife) | needs for aim x (ref / size)^0.3, between 0.85 and 1.5 | [E] |
| Length L | a drift grows as sqrt(L / 100 mm), between 0.5 and 2; an angle set by where two ends land (tape, a fold) goes as (40 mm / L)^0.7: short strips are more crooked | first [E], after the self-affine wander in `PAPER_MECHANICS.md` 1.1; second [D]: angle = end error / length |
| Paper 0.25 mm and thicker | force x 1.25, steadiness x 1.1 | [E]; `snips.ts` already treats 0.25 mm as "thick" |
| Floppy paper (low stiffness) | aim up to x 1.2, patience up to x 1.25, for placing, spreading, pressing | [E] |
| Across the grain on a paper with grain | knowledge up to x 1.35, for tearing and folding only | the grain steers a tear and cracks a fold, it does not steer the hand [C: `PAPER_MECHANICS.md` 4.3] |
| A guide (ruler, crease, dispenser) | needs for steadiness and two hands x 0.45 (knife and ruler); the wander itself x 0.25 | at 17 mm tunnels novices and experts cut alike [C: Higashi and Kanai 2020]; sizes [E] |
| Hurry (0 to 1) | every need x up to 1.25 | steering law [C]; size [E] |
| Fatigue (0 to 1) | patience and tidiness x up to 1.3, steadiness x up to 1.15 | [E] |

### B.4 Habit against chance, and what ties faults together

- **Habit.** Each error size carries a share that is the maker's habit: the same sign everywhere on the card. The
  card's seed fixes the maker (`makerTraits`): one in ten is left-handed; the direction things get turned, whether a
  line of letters climbs or sags, which side of the line the scissors keep to, and which corner of a piece the
  pressing hand reaches last (where lifted corners gather). Shares [E]: scissors side of the line 0.5, tape and
  piece turn 0.3, line-up 0.4, baseline drift of a line of letters 1.
- **One piece, one mood.** `pieceState` gives each piece a hurry value from its seed (about one piece in five is
  rushed) and a fatigue value from its place in the making order (none for the first eight pieces, full by the
  fortieth) [E]. Both enter every task on that piece through the context, so a rushed piece is worse in its cut,
  its glue and its placing together.
- **Chains.** Some faults cause others; section C notes each. Too much glue leads to squeeze-out, cockle and
  gluey fingers, and gluey fingers lead to fingerprints and strays. A lifted and re-laid tape strip gets a crease.
  A dull blade (kit) raises drag tears, chewed ends and folded lips whatever the hand does.
- **Order.** A fault belongs to a moment in the making. What is glued later lies on, presses on and can hide what
  came before (principle 7): a squeeze-out bead is covered by the next piece; a glue string made while sticking
  the third piece lies over the first two and under the fourth.

### B.5 What the maker does about a fault

A maker who notices a fault may put it right. The share put right is `fixAtMaster x (tidiness x patience)`, so
Daycare fixes nothing and a Master fixes most of what can be fixed [E]. What is fixed leaves either nothing (a
hangnail trimmed off, a string picked away) or the trace of the repair (a wiped smear is a faint matt patch; a
re-laid strip has a crease). What cannot be fixed (an overcut, a snip into the piece) is left, or at Master the
piece is cut again, which in the app simply means the fault does not appear.

---

## C. Fault catalogue

Each entry: **cause and sequence**; **trigger** (where and when it can happen); **look** with sizes; **relations**;
**reaction**; **levels** (rate at D / K / W / M, always 0 at G); **support**. Rates and sizes at the four levels
are [D]: what `skillTasks.ts` returns with no context, from [E] end values unless a tag says otherwise.

### Scissors

**C.1 Restart step** (mark). The blades are closed to the tips, opened, and the paper pushed back into the throat;
the new snip starts 0.1 to 2 mm to one side of where the old one ended. *Trigger:* each full closure; a hand that
stops short of the tips (partial closures) makes none, which is why the count falls from one per 8 to 10 mm of cut
to almost none. *Look:* a step or shallow V, never a right angle; up to 1.8 / 1.1 / 0.23 / 0.15 mm. *Rate:* 7.9 /
4.9 / 0.8 / 0.4 per 100 mm. *Relations:* the place where a hangnail or a chewed end can form. *Reaction:* left.
*Support:* steps of 0.5 to 2 mm for children and 0.05 to 0.3 mm every 20 to 40 mm for adults [M:
`references/01-scissors-cuts` notes 1b, 1c; `kid-cut__students-paper-cutting-workshop-offcuts`]; cutting proceeds
by alternating deformation and rupture [C: Mahvash et al. 2008].

**C.2 Hangnail** (accident). The new snip starts beside the end of the old one instead of in it; a sliver 1 to 4 mm
long stays attached between the two cuts. *Trigger:* a restart step larger than about 0.5 mm. *Rate:* 2.2 / 1.3 /
0.08 / 0.002 per 100 mm; *size* up to 3.8 / 3.0 / 1.3 / 0.6 mm. *Reaction:* trimmed off by a careful maker (90 % at
Master), leaving a tiny flat. *Support:* [M: same offcuts photo; notes 1b "sliver or hangnail 1-4 mm"].

**C.3 Regrip kink** (mark). On a curve the paper hand must let go and take a new hold. While it does, the scissors
hand keeps its heading; the cut resumes on a chord that meets the old one at an angle. *Trigger:* each regrip, every
20 to 60 mm, on curved runs only. *Look:* a joint of 28 / 23 / 10 / 8 degrees. *Rate:* 0.84 / 0.64 / 0.21 / 0.12 of
regrips. *Relations:* children also facet between regrips (chords of 17 / 13 / 3.3 / 1.5 mm), so their kinks are
one facet joint among many. *Reaction:* left. *Support:* facet joints of 10 to 35 degrees, 5 to 20 mm chords in
children's work [M: `kid-cut__giraffe-door-craft`]; even a practised adult cut a 17 cm disc as 20 to 30 chords [M:
`collage__andersen-picture-book-cut-pictures`]. Today every regrip kinks at W [T].

**C.4 Overcut at an inside corner** (mark). The snip into the corner is closed a little too far and the tips run
past it into the piece. *Trigger:* each concave corner cut from two sides. *Look:* a slit continuing one edge of
the corner, 5.6 / 4.2 / 1.3 / 0.35 mm. *Rate:* 0.61 / 0.46 / 0.15 / 0.05 per corner. *Relations:* the opposite
fault is the **torn tag** (the two cuts stop short of meeting and the waste is pulled off, leaving a torn nub of
0.4 to 2 mm; 0.28 / 0.20 / 0.04 / 0.002). A maker tends to one or the other (habit). Below about Kindergarten most
deep corners are not attempted at all but **bridged** with one straight cut (0.74 / 0.37 / 0 / 0). *Reaction:*
left; the tag is trimmed. *Support:* children overshoot by 2 to 8 mm or chop the corner; adults overcut 0.2 to 1 mm
[M: `references/01-scissors-cuts` notes 1b, 1c]; bridged notches [M: `kid-cut__cutting-printed-chick-outline`,
`kid-cut__red-things-homework-collage`].

**C.5 Accidental snip** (accident). The blades close while the paper hand is repositioning, and nick the piece.
*Trigger:* a regrip, with the piece (not the waste) between the blades. *Look:* a straight slit 2 to 10 mm long at
a random angle. *Rate:* 0.37 / 0.16 / 0 / 0 per 100 mm (2 to 4 per metre at the low end). *Reaction:* left; it
cannot be mended. *Support:* slits of 3 to 10 mm, about one per 20 to 40 cm at age 3 to 4, rarer at 5 to 6 [M:
notes 1b].

**C.6 Hole entry.** With no way into the middle, a child cuts in from the edge: an **entry slit** from the outline
to the hole (0.87 / 0.59 / 0 / 0 per hole), often later pressed shut or covered. From about W the sheet is pinched
and snipped or pierced with the tip, which leaves at most a **closure step** where the loop returns to its start
(0.77 / 0.68 / 0.45 / 0.35; 1.1 down to 0.25 mm). Holes below a size are simply left filled: 37 / 28 / 9 / 4 mm,
3 mm at God-like. *Support:* [T: `holePlan.ts` already does this]; counters often missing in children's letters
[M: `hand-cut__kindergarten-alphabet-wall-construction-paper`].

### Knife

**C.7 Ruler slip** (accident). The ruler creeps under side pressure, or the blade climbs its edge; the blade
leaves the line and scores a straight cut into the piece. *Trigger:* a straight cut against a ruler, more on long
cuts and thick card. *Look:* a straight score 3 to 15 mm long leaving the edge at a shallow angle. *Rate:* 0.09 /
0.06 / 0 / 0 per cut. *Reaction:* at Master the piece would be cut again, so none shows. *Support:* "1 per 10 to
20 straight cuts" for novices, rare for intermediates, none for experts [M: `references/02-knife-cuts` notes
section 2]. With the ruler the wander is 0.20 / 0.14 / 0.03 / 0.03 mm RMS; freehand 0.82 / 0.61 / 0.17 / 0.12.

**C.8 Double pass, end overrun, drag tear.** *Double pass* (mark): the first pass does not go through, and the
second does not land in the same groove, leaving a sliver or a step of 0.1 to 0.6 mm (0.40 / 0.28 / 0.04 / 0.01
per cut; more on thick card). *End overrun* (mark): the blade is still moving at the end of the line; this is the
knife's overcut, 3.6 / 2.6 / 0.6 / 0.35 mm at 0.68 / 0.51 / 0.14 / 0.10 of cut ends. Masters overrun on purpose by
a hair so the waste drops out clean, which is why the rate never reaches zero below God-like. *Drag tear*
(accident): a dull tip on a tight turn tears instead of cutting, 0.3 to 0.9 mm; its rate follows the kit's blade
more than the hand. *Support:* overcut chance 50 to 80 % and 1 to 5 mm for novices, under 5 % and under 0.5 mm for
experts [M: `references/02-knife-cuts` notes; `stencil-knife__backlit-knife-cut-letters-overcuts`].

### Tearing, burning, folding

**C.9 Tear-out** (accident). A tear is steered by where the fingers pinch. On a long pull the crack is free to run
where the paper is weakest, which is along the grain, and it runs into the piece. *Trigger:* a pull longer than
about 20 mm, more across the grain on papers with strong grain. *Look:* a bite 2 to 6 mm deep with the torn white
core showing; a Master's is still 2 mm. *Rate:* 1.1 / 0.9 / 0.29 / 0.05 per 100 mm. *Relations:* the **over-tear**
(a pull not stopped in time runs past the next start; 0.33 / 0.27 / 0.09 / 0.02 per pull) and, at the low end, the
**thumb bite** (the pinch is too far from the tear and a chunk comes away). *Reaction:* left. The skilled answer is
the method: crease first, or tear against a ruler, or wet the line, which makes the task "tearing along a guide"
(wander 0.2 mm RMS at Master instead of 0.9). *Support:* tears deflect toward the grain [C: Takei et al. 2013];
wander by tearer [M: `references/03-torn-edges` notes section 2]; guided tearing [C: Ibarra et al. 2021].

**C.10 Fold faults.** *Missed fold and ghost crease* (accident): the sheet is brought edge to edge by eye and
creased; if the edges did not meet it is opened and folded again, leaving two parallel creases 1 to 4 mm apart
(0.54 / 0.35 / 0 / 0 per fold). The remaining error is 3.8 / 3.3 / 0.8 / 0.25 mm and 5.8 / 4.9 / 1.2 / 0.4
degrees. *Cracked fold* (mark): card or coated paper folded without scoring, or across the grain, splits white
along the outside of the fold (0.74 / 0.54 / 0.07 / 0.05); a Master scores first and folds with the grain.
*Support:* position 2 to 5 mm and 3 to 8 degrees for children, about 1 mm for casual adults, under 0.3 mm for
crafters; "refolded 2-3 times, parallel lines 1-4 mm apart" [M: `references/05-folds-creases` notes section 2];
cracking across the grain [C: Pal et al. 2021, abstract].

### Tape

**C.11 What tape can and cannot do.** A strip is a straight ribbon slit to one width. Its long edges are straight
and parallel and its width is constant at every level, including Daycare (a test pins both at exactly 0). The
owner [O]: "the tape comes on a roll with equal width the entire way. It's more common for the tape to have folds
and that the tape at the end is folded in on itself causing it to not stick and some of the back side (sticky
side) of the tape to be visible, since it isn't wrapped straight. (this shouldn't be done for all the tapes though
as we don't want to over do it)".

- **Crooked strip** (continuous). One end is touched down, then the other. The angle error is the sideways miss of
  the second end divided by the length, so short strips are more crooked [D]. SD 14.7 / 10.5 / 1.9 / 0.6 degrees
  on a 40 mm strip. From Weekend crafter up it is capped: SD at most 2 degrees and no strip more than 4 degrees
  off. *Support:* four strips laid by an adult round a newspaper sheet are each straight and within about 1 to 3
  degrees of the sheet edge [M: `masking-tape__strips-on-newspaper`]; beginners 10 to 20 degrees [M:
  `references/07-tapes-fasteners` notes section 2].
- **Folded-over end** (accident). The free end, held by one finger, swings round as the strip is brought to the
  paper; the sticky side meets itself or the finger. It is pressed down as it is: the last 4 to 12 mm doubled
  back, askew by 10 to 40 degrees, the folded part not stuck and showing its sticky back as a shinier, slightly
  darker patch. *Trigger:* a strip longer than about 25 mm handled without a dispenser; one end only; some strips
  only. *Rate:* 0.28 / 0.12 / 0 / 0 per strip, so about 1 strip in 4 at Daycare, 1 in 8 at Kindergarten,
  never from Weekend crafter up (the owner's default must look good untouched). The reason for the steep fall
  at W: an adult who folds an end peels the strip off and takes a new one. *Reaction:* left (children), or
  replaced (adults).
- **Crease across the strip** (continuous count). Both ends are stuck first and the slack between them is pressed
  flat into a crease, sometimes doubled. 4.5 / 3.2 / 0.4 / 0.1 per 40 mm. Creases, not width changes, are what a
  clumsy strip shows. *Support:* transverse folds every 10 to 25 mm on loosely laid washi [M:
  `washi-tape__crinkled-translucent-strip-in-junk-journal`].
- **Re-laid strip** (accident). Laid crooked, peeled back and laid again: one crease where it was bent back, and
  on soft paper lifted fibres under the tape. 0.27 / 0.16 / 0.02 / 0.01. *Support:* skinned paper where tape was
  repositioned [M: `clear-tape__removal-skinned-paper-damage`].
- **The end.** With a dispenser (kit, from just below W) the end is a clean toothed line at any level. By hand,
  paper tapes tear nearly square with a short fibre fringe; film tape pulled instead of snapped has a whitened,
  curled end 1 to 4 mm long (0.43 / 0.26 / 0.02 / 0.02). The whitened end is a real, local stretch of film tape at
  the tear; it is not a change of width along the strip. End skew SD 12 / 7.7 / 1.5 / 1.5 degrees. *Support:* torn
  masking tape ends about 15 degrees off square, 20 to 30 common [M:
  `masking-tape__handwritten-label-strip-on-box`]; whitish stress zone 0.5 to 1.5 mm on cellophane [M: notes 1.1].
- **Lifted tip.** The end that was held is not rubbed down and curls up 0.5 to 3 mm (0.47 / 0.37 / 0.13 / 0.08).

### Glue

**C.12 Lifted corner** (mark). The glue stick is run round the middle of the piece and never reaches the corner.
As the glue dries and the paper shrinks, the dry corner springs up. *Trigger:* a corner (the sharper, the more
likely) with no glue within about 3 mm; gathers at the maker's weak corner. *Look:* 2.8 / 2.2 / 0.5 / 0.3 mm of
lift with its own small shadow. *Rate:* 0.38 / 0.30 / 0.05 / 0.03 of corners. *Support:* 20 to 40 % of corners at
0.5 to 3 mm for children, under 3 % and at most 0.2 mm for experts [M: `references/06-glue-adhesives` notes;
`lifted-edges__ransom-letters-lifted-corners`].
*As built* (`app/src/build/cornerLift.ts`): the gap from `skillTasks.ts` is multiplied by 1.8, so the tip stands about 0.3 to
0.7 mm at Weekend crafter, because the table's own 0.17 to 0.38 mm could not be seen in the picture. One corner of a
piece, seldom two; none at God-like.

**C.13 Start blob and squeeze-out** (marks). The bottle is squeezed before it moves, or an air bubble burps out, so
a blob sits where each line starts (0.83 / 0.64 / 0.18 / 0.10 per start; 2.4 down to 1.3 times the bead width).
The bead cannot be narrower than the nozzle lays it: unevenness is fat places, plus gaps where the squeeze let up.
Too much glue too near the edge is pushed out when the piece is pressed: a glossy bead or halo along 0.64 / 0.47 /
0.07 / 0.01 of the outline, 4.6 / 3.5 / 0.9 / 0.4 mm wide; a tidy maker wipes it, leaving a matt smear. Children
lay 4.2 times what is needed, W 1.4, M 1.05. *Support:* glue 3 to 5 times needed; squeeze-out on 30 to 70 % of the
outline, 1 to 5 mm [M: `references/06-glue-adhesives` notes; `kids-collage__child-squeezing-white-glue-blob-blue-paper`].

**C.14 Hot glue.** Four things, the first three raised by the owner [O].

- **An uneven ridge** (continuous, at every human level). The gun feeds glue in pulses, one per squeeze of the
  trigger, and the hand never moves at one speed. Where the gun moves slowly or the trigger has just been pulled,
  the bead is tall and fat; between pulls it thins. The crest is not a ruled line either: the nozzle is held at
  an angle and dragged, so the highest line of the bead wanders from one side of it to the other. Height varies
  by 49 / 44 / 29 / 20 % along a bead and the crest wanders 34 / 31 / 19 / 12 % of the bead width off the middle;
  width varies less (43 / 36 / 16 / 10 %) because the glue levels sideways while hot. The swells are spaced one
  trigger pull apart, roughly 15 to 40 mm [E]. A Master's ridge is still visibly uneven; only God-like lays an
  extrusion.
- **The start** (continuous). The gun is pressed to the paper and the trigger pulled before the hand moves, so a
  dab forms; it is not a round dome but leans the way the gun set off, with a flat or dimpled spot where the
  nozzle sat. Out of round by 48 / 43 / 25 / 15 %.
- **The end** (mark, common at every human level). "It's dificult to end the glue line properly" [O]. When the
  trigger is let go, glue keeps oozing, and it is still liquid when the nozzle is pulled away. What is left is one
  of: a blunt lump (the gun stopped while still feeding), a peak pulled up where the nozzle lifted, or a short
  tail curled over to one side where the nozzle was wiped off sideways. Never a neat round tip. *Trigger:* every
  bead end. *Rate:* 0.92 / 0.82 / 0.54 / 0.45 of ends; *size* up to 5.7 / 4.9 / 2.7 / 2.0 mm. The wipe-off tail is
  the Master's version: it is the cure for strings and it leaves its own small mark.
- **Strings** (accident). When the nozzle is pulled straight away, a thread is drawn out between nozzle and bead;
  it cools in the air, breaks near the nozzle and falls across the card. *Trigger:* each lift-off; it starts at
  the bead end, as a continuation of the peak. Avoided by knowing the trick (stop squeezing, wait a second, wipe
  the nozzle sideways on the bead), not by a steady hand. *Look:* a hair-thin clear thread, up to 39 / 35 / 20 /
  6 mm, lying in a loose curve. *Rate made:* 0.95 / 0.78 / 0.29 / 0.15 per lift-off; a Master picks off 9 in 10,
  so what shows is 0.89 / 0.72 / 0.19 / 0.015. The owner [O]: "very easy to end up with very long strings".
- **Squashed under what is laid on it** (physics, every level, God-like too). A piece pressed onto a bead while it
  is hot flattens it. The glue has nowhere to go but sideways: a round bead 3 mm across (7 mm2 in section) pressed
  to a 0.5 mm film becomes about 14 mm wide [D: 7.1 / 0.5]. So under the piece there is no ridge at all, only a
  wide, flat, irregular pad whose outline shows faintly through thin material; where the bead runs out from under
  the edge of the piece it keeps its full height, and right at the edge a small bulge is pushed out. If the piece
  was pressed too late the glue had already skinned: it does not flatten, and the piece sits proud on a hard lump
  (the **cold joint**, 0.37 / 0.30 / 0.09 / 0.02 per piece). The same rule holds for a liquid glue line and for
  foam pads (which compress a little and do not spread).

*Support:* strings and blobs [M: `flickr-glue-gun-on-paper`, `clear-glue__clear-blobs-strings-squeeze-nozzle`,
`flickr-hot-glued-in-place-blobs-board`]. No count or size has been measured on a photo: all hot-glue numbers [E].

**C.15 Dry spot, puddle, bubble, pressed wrinkle.** A missed patch never sticks and stands as a blister of 3 to
15 mm; an unspread pool soaks the paper, which darkens and cockles over it. When the edges of a piece are pressed
before its middle, the air has no way out and stays as a **bubble** (0.83 / 0.60 / 0.08 / 0.03 per piece that is
large, thin and wet-glued). Wet paper also grows; pressing the slack flat folds it into a sharp **pressed wrinkle**
8 to 30 mm long (0.74 / 0.53 / 0.06 / 0.02). Both are prevented by smoothing from the middle outwards. *Support:*
bubbles 3 to 15 mm, wrinkles [M: `references/22-layer-contact-glue-soak` notes section 4;
`cockling__torn-collage-glue-wrinkles-bubbles`]; wet paper expands and cockles [C: Kajanto 1993].

**C.16 Foam pads.** The pads are identical pre-cut squares at every level. What varies is where they go: a pad
nearer than 2 mm to the edge shows its side (0.47 / 0.36 / 0.07 / 0.01 per piece); pads more than 20 to 30 mm
apart under thin paper let it sag; too few on one side tilt the piece (3.8 / 2.9 / 0.7 / 0.3 degrees).
*Support:* [M: `references/07-tapes-fasteners` notes 1.4; `foam-raised__scalloped-circle-edge-gap-closeup`].

### Placing and lettering

**C.17 Misplaced piece.** The piece is lowered onto its place by eye; once it touches wet glue it grabs. Error SD
3.3 / 2.6 / 0.85 / 0.3 mm and 8.5 / 6.7 / 2.0 / 0.5 degrees, with 30 % of the turn the maker's habit. If it is
then slid or lifted to where it should be, a **glue ghost** stays where it first touched (0.27 / 0.18 / 0.02 /
0.004). *Support:* children 5 to 20 degrees and 1 to 5 mm, experts under 1 degree and 0.5 mm [M:
`references/06-glue-adhesives` notes]; squares each 3 to 10 degrees off with gaps of 2 to 8 mm [M:
`kid-cut__preschool-cutting-img4488`].

**C.18 Lettering.** Readable from Weekend crafter up; clumsy but readable at Kindergarten; really hard to read at
Daycare (the owner's decision, section 0.10). What makes a small child's word hard to read is a pile of separate,
believable things, not noise:

- (a) **Each letter is turned and sits high or low.** SD 12 / 7.2 / 2.5 / 0.5 degrees, with no letter past
  30 / 18 / 12 / 12 degrees; height scatter SD 12 / 7 / 2.5 / 0.5 % of the letter height, none past 30 / 18 / 12 /
  12 %. The child values are now the real ranges.
- (b) **The line drifts** as a whole: with no ruled line the eye follows the previous letter, not the page, so the
  line climbs or sags steadily, in the maker's own direction: 46 / 32 / 6 / 1 % of the letter height over ten
  letters, at most 100 / 70 / 50 / 50 % over the line.
- (c) **The maker runs out of room.** Letters are set from the left with no dry fit, and the last few are crowded:
  0.79 / 0.56 / 0.007 / 0 of lines, the last gaps shrinking by up to 88 / 80 / 52 %. At Daycare a gap may close to
  nothing so that letters touch; at Kindergarten at least 15 % of each gap stays, from ladder 0.4 at least 25 %.
  Gaps are uneven by 57 / 45 / 16 / 4 %.
- (d) **The cut letters themselves are damaged** (the cutting side, C.4 and C.6): openings are skipped, so A, B,
  D, O, P, R are solid shapes; notches are bridged with one straight cut, so the gap of a C or the fork of a Y or
  K is lost; arms are chopped short by an overcut or a stray snip. A stroke may lose up to 70 / 45 / 35 / 35 % of
  its width, and one cutting fault may be as long as 80 / 50 / 40 / 40 % of the stroke.

One thing never happens at any level: letters do not swap places, and a gap never goes below zero. A Master lays
all the letters out dry, or works outward from the middle letter. *Support:* turn and height scatter of 10 to 20
degrees and 20 % for children, 3 to 8 degrees and 8 % for casual adults, 1 to 3 degrees and 3 % for careful
crafters [M: `references/11-cutout-lettering` notes section 2]; counters often missing in children's letters [M:
`hand-cut__kindergarten-alphabet-wall-construction-paper`]; drift, squeezing and the stroke-loss limits are [E].

### Tidiness

**C.19 Fingerprint** (accident). A fingertip with glue on it holds a piece down, or touches glossy paper. *Trigger:*
on a piece glued with a wet glue, near where it would be held (an edge or corner), after too much glue was used,
and only on something already on the card at that moment. *Look:* a fingertip-sized (8 to 15 mm) matt or glossy
oval with ridges; the same size at every level. *Rate:* 0.81 / 0.60 / 0.07 / 0.02 per piece. *Reaction:* left; it
cannot be rubbed off paper. *Support:* fingerprints in glue 0 to 2 per piece for children [M:
`references/06-glue-adhesives` notes].

**C.20 Pencil line and handling bend.** The shape was drawn on the front and cut inside or beside the line, and
nobody rubbed it out (0.65 / 0.49 / 0 / 0 per plain-paper piece). A thin piece picked up by one corner bends; the
bend is 10 to 30 mm long (0.68 / 0.47 / 0.03 / 0.01). *Support:* 1 to 3 creases per piece at age 3 to 4 [M:
`references/01-scissors-cuts` notes 1b]; the pencil-line rate is [E].

**C.21 Peeling damage.** Pulled up fast and steeply, the top layer of the paper comes away with the glue: a white
fibrous patch 3 to 20 mm (0.86 / 0.73 / 0.21 / 0.05 per peel), or glue stays behind. Slow, flat peeling avoids
both. *Support:* [M: `clear-tape__removal-skinned-paper-damage`]; peel force and paper failure [C: Zhao, Pelton
and Bartzoka 2005].

---

## D. Task by level

### D.1 The headline numbers

All [D] from `skillTasks.ts` with no context (a 100 mm run, a 40 mm strip, a 25 mm scissors curve).

| Task | Daycare | Kindergarten | Weekend crafter | Master | God-like |
|---|---|---|---|---|---|
| Scissors, straight: wander RMS | 1.4 mm | 0.87 mm | 0.14 mm | 0.08 mm | 0 |
| Scissors, curve: wander RMS; chord length | 1.7 mm; 17 mm | 1.2 mm; 13 mm | 0.28 mm; 3.3 mm | 0.09 mm; 1.5 mm | 0 |
| Scissors, inside corner: overcut chance; length | 61 %; 5.6 mm | 46 %; 4.2 mm | 15 %; 1.3 mm | 5 %; 0.35 mm | none |
| Scissors: smallest hole cut out | 37 mm | 28 mm | 9 mm | 4 mm | 3 mm |
| Knife against a ruler: wander RMS | 0.20 mm | 0.14 mm | 0.03 mm | 0.03 mm | 0 |
| Knife freehand, straight: wander RMS | 0.82 mm | 0.61 mm | 0.17 mm | 0.12 mm | 0 |
| Pinking: restart miss, share of a tooth | 0.42 | 0.34 | 0.13 | 0.05 | 0 |
| Tearing freehand: wander RMS | 5.7 mm | 4.7 mm | 1.9 mm | 0.9 mm | 0 (fibres stay) |
| Tearing along a crease: wander RMS | 1.4 mm | 1.1 mm | 0.24 mm | 0.20 mm | 0 |
| Fold: off its line | 3.8 mm | 3.3 mm | 0.8 mm | 0.25 mm | 0 |
| **Tape: angle SD (40 mm strip); width change; bow** | 14.7 deg; 0; 0 | 10.5 deg; 0; 0 | 1.9 deg; 0; 0 | 0.6 deg; 0; 0 | 0; 0; 0 |
| Tape: folded-over end, share of strips | 28 % | 12 % | 0 | 0 | 0 |
| Tape: creases per 40 mm | 4.5 | 3.2 | 0.4 | 0.1 | 0 |
| Glue stick: bare share of the back; lifted corners | 57 %; 38 % | 44 %; 30 % | 6 %; 5 % | 3 %; 3 % | none |
| Liquid glue: amount against need; squeeze-out share of outline | 4.2 x; 64 % | 3.4 x; 47 % | 1.4 x; 7 % | 1.05 x; 1 % | exact; none |
| **Hot glue: ridge height variation; worked (not neat) ends** | 49 %; 92 % | 44 %; 82 % | 29 %; 54 % | 20 %; 45 % | even; none |
| Hot glue: strings left, per nozzle lift-off; longest | 0.89; 39 mm | 0.72; 35 mm | 0.19; 20 mm | 0.015; 6 mm | none |
| Bubbles per large wet-glued piece | 0.83 | 0.60 | 0.08 | 0.03 | none |
| Placing a piece: position SD; turn SD | 3.3 mm; 8.5 deg | 2.6 mm; 6.7 deg | 0.85 mm; 2.0 deg | 0.3 mm; 0.5 deg | 0 |
| Sticker: position SD; turn SD | 2.7 mm; 7.2 deg | 1.9 mm; 4.9 deg | 0.63 mm; 1.3 deg | 0.4 mm; 0.7 deg | 0 |
| **Lettering: letter turn SD (limit); line drift per 10 letters** | 12 deg (30); 46 % | 7.2 deg (18); 32 % | 2.5 deg (6.4); 6 % | 0.5 deg (1.3); 1 % | 0 |
| Lettering: line crowded at the end; smallest gap left | 79 % of lines; none (letters touch) | 56 %; 15 % | 0.7 %; 61 % | never | never |
| Lettering: reading it | really hard | clumsy, readable | easy | easy | easy |
| Fingerprints per wet-glued piece | 0.81 | 0.60 | 0.07 | 0.02 | none |
| Glitter left off the glue | 12 % | 11 % | 3 % | 0.5 % | physical floor only |
| Laser: cut against print | 2.4 mm | 1.7 mm | 0.16 mm | 0.03 mm | 0.02 mm |

### D.2 What must never happen

| Rule | Where it is enforced |
|---|---|
| Tape is never wavy-edged, tapered, wider or narrower along its length, or bowed sideways, at any level. | `TAPE_GUARANTEE.widthVarMm` and `bowMm` are 0; tested at every level. |
| From Weekend crafter up, no strip of tape is more than 4 degrees off, whatever its length; angle SD at most 2 degrees; at most 0.75 creases per 40 mm. | `tapeLay`, `TAPE_GUARANTEE`; tested from 0.5 to 1 at lengths 10 to 300 mm. |
| A folded-over tape end never happens from Weekend crafter up (exactly 0 at the default). | fault `tape.lay.foldedEnd` and `TAPE_GUARANTEE.noFoldedEndFrom`; tested. |
| From ladder 0.4 up (so at Weekend crafter and above) lettering is readable: no letter turned more than 12 degrees or shifted more than 12 % of its height; a gap never closes below a quarter of its width; a line never drifts more than half a letter height; a stroke never loses more than 35 % of its width to a cutting error and no cutting fault is longer than 40 % of the stroke. | `LETTERING_LIMITS`, `letteringLimitsAt`, `letteringPlacement`; tested in every context. |
| Kindergarten lettering is clumsy but readable (18 degrees, 18 % of the height, gaps keep 15 %, stroke loss 45 %); Daycare lettering may be really hard to read (30 degrees, 30 %, letters may touch, stroke loss 70 %). The limits never tighten as skill falls. | `LETTERING_LIMITS_KINDERGARTEN`, `LETTERING_LIMITS_DAYCARE`; tested. |
| Letters never swap places at any level. | gap scale never below 0; tested. |
| God-like: every fault rate and every hand error is exactly 0; physical limits are the Master value times 0.75. | tested for every task. |
| More skill never makes anything worse, in any context. | tested for every task, measure and fault. |
| A Master's accident is still visible: no accident shrinks below its smallest visible size, and its rate always falls faster than its size. | tested for every accident. |
| A hot-glue bead is never an even extrusion with a neat round tip at any human level. | `glue.hot.ridgeHeightCv` at least 0.2 and `messyEnd` at least 0.45 up to Master; tested. |
| The pre-made things stay as made: foam pads are identical squares, a punched hole has the punch's shape, a pinking tooth the blade's, a glue bead is never thinner than the nozzle lays. | by construction: none of these is an output of the model. |
| No tool is ever unavailable. The kit list (ruler, dispenser, bone folder) only changes how well a job goes. | `kitFor` returns accessories, never permissions. |

### D.3 Method by level

| Job | Daycare | Kindergarten | Weekend crafter | Master |
|---|---|---|---|---|
| Curves with scissors | full closures, 8 mm snips, no turning of the sheet | chords, turns the scissors | half-blade strokes, turns the sheet | short strokes with small scissors, sheet turned continuously |
| Holes | left filled, or cut in from the edge | cut in from the edge | pinched and snipped, or pierced | pierced at a hidden spot, or cut with a knife |
| Straight knife cut | freehand, short stabs | freehand, or a ruler that slips | against a ruler, one or two passes | against a steel ruler on a mat, several light passes |
| Tearing to a line | grab and rip | short rips | pinch-and-pull in 2 cm steps | creased, wetted or against a ruler |
| Folding card | by eye, pressed with the palm | by eye, refolded | by eye or to a mark, thumbnail | measured, scored, with the grain, bone folder |
| Tape | pulled off the roll, laid one end then patted | torn by hand | dispenser; one end down, pulled taut, rubbed along | dispenser or scissors; laid to a mark; burnished |
| Liquid glue | squeezed in a puddle | dots and a thick line | a thin line in from the edge | fine nozzle, thin even film spread with a card |
| Hot glue | long squeeze, pulled away | dabs, pulled away | beads and dabs, some strings picked off | short pulls, nozzle wiped sideways on the bead, strings removed |
| Pressing | pat with a flat hand | pressed in the middle | pressed, edges run along with a finger | smoothed from the middle out under a clean sheet |
| Lettering | where there is room | from the left, by eye | from the left along the card edge | dry fit first, to a faint line, from the middle outward |

### D.4 Full table

Every measure and fault of every task at the five levels is produced by `taskSkill` and pinned by the tests; the
values above are a selection. To print the whole table, call `taskSkill(level, task)` for each `TASK_IDS` entry.

---

## E. Change list against today's code

Ordered by how much the change will show on a card. "Effect" is what the eye should see. None of this is done
here: other agents own these files now, and the lead schedules the wiring. Changes 1 and 2 are already being built
by the peel and glue teams from the owner's feedback; the numbers here are for them.

### E.1 The ten with the most visible effect

| # | File | Change | Effect |
|---|---|---|---|
| 1 | `glue/tapeSkill.ts`, `glue/tapeLook.ts` | Set `EDGE_WAVE_MM` and `TAPER_MM` to 0 at every level. Lower the Weekend row: creases 2 to 0.4 per 40 mm, bubbles 0.8 to 0.25. Add the folded-over end (`tapeLay().foldedEndChance`: 28 % / 12 % / 0 / 0) and the lay angle (SD 14.7 / 10.5 / 1.9 / 0.6 degrees, capped at 4 degrees from W up), both decided once when the strip is laid and stored, like the sticker slip. | Tape stops looking stretched. Default tape looks like an adult laid it. Clumsy tape reads as crooked, creased and now and then folded over. |
| 2 | glue worktree `strokeHand.ts`, `glue/hotStringMap.ts`, the hot-glue height map | Ridge height varying 20 to 50 % in swells one trigger pull apart, crest wandering off the middle (`glue.hot.ridgeHeightCv`, `ridgeWanderFrac`); lopsided start dab; a worked end on 45 to 92 % of beads (`messyEnd`: lump, peak or curled tail); strings counted per lift-off and starting at the bead end (`string`: 0.89 / 0.72 / 0.19 / 0.015 left); and the bead flattened to a wide film under any piece laid on it while hot. | Hot glue reads as squeezed from a gun by a hand, at every level, and as lying under the things stuck on it. |
| 3 | `cut/torn.ts` | Raise the hand part at W and M: `wanderMm` W 1 to about 2.4, M 0.32 to about 1.1; `driftMm` W 0.5 to 1.2, M 0.16 to 0.5; `errMm` likewise. Add a method switch: from about ladder 0.6 straight runs are torn along a crease (wander x 0.25). Keep the physics rows. | A torn edge at the default looks hand-torn instead of nearly ruled; a Master's tear is neat on straight runs and still alive on curves. |
| 4 | `fonts/layout.ts`, `model/factory.ts` | Make the default lettering scatter follow the Placing skill (`letteringPlacement`) when the layer has no jitter of its own; add the whole-line drift and the squeezed line end; clamp everything by `letteringLimitsAt(ladder)`. Weekend keeps today's amount (SD 2.5 degrees against today's 2.8). | A Daycare title is really hard to read and a Kindergarten one clumsy: letters turned, climbing and crowded at the end; a Master's sit on a line; the default is unchanged. |
| 5 | `glue/glueMap.ts` | Replace the `beyondHumanScale`-only terms (`pressBubbleShow`, `glossySlideSmear`, `glitterGlueCurl`, `hotGlueFoilWarp`, `tornEdgeCurl`) and the linear `wetSkillMult` by the task curves: bubbles from `press.smooth`, smear from `press.down.slide`, wetness from `glue.pvaLine.amountFactor`. Split curl and warp into a physical part (x 0.75 at God-like) and a hand part. | No more cliff between Master and God-like. A Master's glued pieces are visibly flatter and cleaner than a child's. |
| 6 | `cut/snips.ts` | At W and above, make regrip traces rare instead of universal: `kinkP` 1 / 1 / 0.85 to 0.21 / 0.16 / 0.12 and `regripTag` 1 / 0.35 / 0.04 to 0.1 / 0.04 / 0.01, keeping their sizes. | Default scissors curves lose the regular bead of kinks and tags and show the odd one. |
| 7 | `render/imperfections.ts` | Fingerprints: a chance per piece (0.81 / 0.60 / 0.07 / 0.02) at full strength and fingertip size, near an edge, only on wet-glued pieces, instead of a strength that fades with skill. Bends the same way. | Skilled cards have clean pieces and, rarely, one real fingerprint, instead of faint smudging everywhere. |
| 8 | `glue/contact.ts` | `placementSlipMm`: use `place.piece` (SD 3.3 / 2.6 / 0.85 / 0.3 mm and 8.5 / 6.7 / 2.0 / 0.5 degrees, 30 % habit) and apply it when a piece is laid, as the sticker slip is. `glueEvenness` from `spread.filmCv`. | Children's pieces sit visibly crooked, all leaning the same way. |
| 9 | `cut/knife.ts`, `cut/context.ts` | Make the ruler explicit: straight runs use the guided values when the kit has a ruler (from ladder 0.3), freehand otherwise; ruler slips only on guided runs. | A Kindergarten knife cut is straight but stabbed and overcut; a Daycare one wanders. |
| 10 | `model/materials.ts` | Add the kit (`kitFor`: ruler, dispenser, cutting mat, bone folder, tweezers, scissors size, nozzle size) beside the grade values, and let tasks read it (dispenser gives a clean toothed tape end at any level; a bone folder removes cracked folds). | The same hand looks neater with better kit, which is what the Materials fader is for. |

### E.2 Smaller changes

| File | Change |
|---|---|
| the layer stack (build order) | Apply "later presses on earlier" generally: liquid glue beads, glitter glue and foam pads under a piece take the piece's pressure; tape over a raised edge bridges it with a small tent. |
| `cut/decorative.ts` | Give deckle its own, easier restart table (`deckle` task) instead of sharing pinking's. |
| `cut/folded.ts` | Add fold position and angle error, the ghost crease and the cracked fold (`fold` task). |
| `fonts/punch.ts` | Add placement scatter (`punch.placeErrMm`) and, below Kindergarten, the odd hanging chad. |
| `glue/painters.ts` and the glue worktree's `strokeHand.ts` | Keep the table shape, but tie blobs to starts and stops (their trigger) and never thin the bead below the nozzle width. |
| `model/peelMarks.ts`, `model/glueCure.ts` | Replace `0.25 + 0.75 (1 - s)` by `tidy.peel`. |
| `glue/glueMap.ts` `foamPadShow` | Add the pad showing at the edge and sag (`glue.foamPads`); the pads stay identical squares. |
| `model/handWander.ts` | Its tables are the old region wander; once the tools read `skillTasks`, delete it. |
| `cut/scale.ts` `TOOL_FACTOR` | Tearing's deviation factor rises to match change 3; or drop the single factor in favour of the per-task tables. |

### E.3 Mixer channels

Under the mixer each task reads the value of its own channel in place of the one ladder value.

| Channel | Tasks |
|---|---|
| Cutting | scissors (straight, curve, inside corner, hole, letters), knife (the same), pinking, deckle, tearing, burning, folding, punching, cutting a tape end |
| Gluing | glue stick, liquid glue, spray, hot glue, foam pads |
| Spreading | spreading glue; pouring glitter |
| Pressing | pressing down; smoothing bubbles; rubbing tape down |
| Placing | placing a piece; lining up; lettering; stickers; laying tape |
| Tidiness | clean hands; no working marks; cleaning up; peeling; containing glitter |
| Materials | the grade of paper, glue and blades; the kit; the laser or die set-up |

Three things follow. Laser and die cutting move from Cutting to Materials: a child with a well set-up machine gets
a clean cut. Hot-glue strings split in two: how many are made is Gluing, how many are left is Tidiness. Tape is
three tasks in three channels, which is right: a neat cutter with poor placing lays clean-ended, crooked tape.

### E.4 Materials by skill

Skill sets the grade, never the choice. What each level's kit is, and what it does to the tasks [E]:

| Level | Blades | Paper and glue | Accessories | What it changes |
|---|---|---|---|---|
| Daycare | blunt short safety scissors (sharpness 0.15, 45 mm blades) | thin sugar paper; a bottle with a wide, half-clogged nozzle (4 mm) | none | short snips, chewed ends, fat beads and burps of glue, tape torn by hand |
| Kindergarten | dull kid scissors (0.35) | whatever is at hand | a ruler from just above | folded lips and torn stretches on thin paper |
| Weekend crafter | household scissors (0.8, 90 mm blades) | decent craft paper, ordinary glue | ruler, tape dispenser, cutting mat | straight knife cuts, clean tape ends |
| Master | fresh blades, small detail scissors (0.95, 40 mm) | thick even stock, good glue, fine nozzle (0.8 mm) | steel ruler, bone folder, tweezers | scored folds without cracks, thin beads, small pieces placed exactly |
| God-like | perfect | flawless | everything | physical limits x 0.75 |

The paper stays what the user chose, at every grade: its sheet is flat with straight factory edges, its thickness
varies by the paper's own few per cent, and a cheap grade is thinner and cockles sooner but is never pre-creased
or mis-cut. The same goes for everything bought ready-made: tape of one width, pads of one size, stickers die-cut
clean.

### E.5 Open questions for the owner

1. **Should a piece be nudged when it is laid, as stickers are?** Placing error only shows if the app moves and
   turns a piece a little when it is glued down (0.85 mm and 2 degrees SD at the default). *Recommendation:* yes,
   for new pieces only, with the exact position kept so that undo and God-like give it back; at the default the
   nudge is small enough to read as hand-made, not as a mistake.
2. **Should tape be nudged the same way?** *Recommendation:* yes, with the hard limit of 4 degrees from Weekend
   crafter up, and nothing at all for a strip the user has snapped to an edge or to another strip.
3. *(Decided: a folded-over tape end never happens at Weekend crafter or above.)*
4. **Mirror-written letters at Daycare and Kindergarten?** Young children often cut S, N, Z or J the wrong way
   round. It is true to life and stays readable for those letters. *Recommendation:* leave it out for now; it
   reads as a bug in the app unless the whole card is plainly a small child's.
5. **Should the default get rougher tearing?** Change 3 makes the default torn edge wander about twice as much as
   today. *Recommendation:* yes, because a torn edge that is nearly straight does not read as torn; look at it
   next to the real photos in `references/03-torn-edges` before it ships.

---

## Sources

Papers are cited through `references/research/PAPER_MECHANICS.md` section 14, where each was opened and checked:
Drury 1971; Accot and Zhai 1997; Yamanaka and Miyashita 2018; Higashi and Kanai 2020; Faber et al. 2025; Indreica
2023; Peral-Gutierrez, Liao and Riviere 2004; Mahvash et al. 2008; Takei et al. 2013; Ibarra et al. 2021; Pal et
al. 2021; Kajanto 1993; Zhao, Pelton and Bartzoka 2005. The child development stages (PDMS-2 by way of
occupational-therapy handouts) are as quoted in `references/01-scissors-cuts/NOTES.md` section 1b and were not
re-opened here. Nothing else is cited.

Photos are named by the first two parts of their file name in `references/` (folders 01, 02, 03, 05, 06, 06b, 07,
11, 22). Sizes "read off" them are the by-eye ranges recorded in the folder notes, not instrument measurements.
