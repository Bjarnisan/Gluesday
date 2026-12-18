# 28 - Duct tape tears, scrim and poking threads

Eleven REAL photos (no renders), all from Wikimedia Commons under open licences (CC0, CC BY, CC BY-SA). See
`manifest.json` for source page, licence, author and a one-line description of each. Image files are git-ignored;
`manifest.json` and this file are committed. Re-download from the `source_page` URLs.

Used to build EndStyle 4 ("scrim tear") for duct tape in `app/src/glue/tapeLook.ts` and the scrim texture in the
duct branch of the tape shader in `app/src/glue/shaders.ts`.

Honesty about the numbers: they are estimated from photos with no ruler in frame. Scale came from the known tape
width (standard duct tape is 48 mm; the 50 mm cloth tape and 25 mm gaffa roll are noted where used) and the roll
diameter, so every figure is good to about plus or minus 30 percent. Where a number is a design choice, not a
measurement, it says so.

## What a real duct tape end looks like

How the tape tears: duct tape is a polyethylene film laminated onto a woven cotton/polyester scrim. The warp yarns
(the many fine ones) run along the tape; the sparser weft yarns run across it. A hand tear across the tape travels
along one weft yarn, so the end comes out almost perfectly straight and perpendicular, then jumps by one weft
yarn now and then. Tearing along the tape splits between two warp yarns and leaves a dense white fringe (see the
pink bumper photo; that lengthwise rip is NOT implemented, see openIssues in the lane report).

| Item | What the photos show | Value used in code |
| --- | --- | --- |
| End straightness | Straight to within 1-2 degrees of perpendicular over the full 48 mm width on the free end of the 2016 roll, the Silvertejp roll, the silver tab and the straight patch in the ESO photo. The ESO photo also has one ragged diagonal tear, so a clean scrim tear is common but not universal | slope about 1 degree (gauss sigma 1 degree, `0.017` rad), about 15 percent of duct ends stay on the old cut/scissors style 0 |
| Step size | Steps of one weft yarn, about 0.8-2 mm, now and then two. Between steps the end runs dead straight, usually 5-40 mm | `DUCT_WEFT_MM = 1.7` mm per level (bounded random walk, at most plus or minus 2 levels, 85 percent of steps return toward 0, next step 6 + Exp(18) mm further along) |
| Faint ripple | The film edge is very slightly scalloped (about 0.1 mm), the cut film does not tear exactly on the yarn | two `noise1` terms of about 0.1 and 0.06 mm |
| Warp pitch (across the width) | About 1 mm: the slit edge of the 2016 roll is scalloped with a period of about 1 mm, the 20170827 roll wall shows continuous fine lines about 1.1 mm apart. Finer cloth tapes (Silvertejp, gaffa) look like 0.5-0.6 mm | `DUCT_WARP_MM = 0.95` mm (also the grid the poking threads sit on) |
| Weft pitch (along the tape) | The weft is visible only as short, sparse raised dashes, about one every 1.5-3 mm in a row, with the dashes of neighbouring rows out of step | `DUCT_WEFT_MM = 1.7` mm (same constant drives the dash spacing and the tear step) |
| Poking threads | A hand-torn 48 mm end carries about 0-3 loose threads (0 to 0.6 per cm of width), straight, 0.5-2 mm long, rarely up to about 6 mm; they come in twos and threes next to each other and hang on the warp row grid. Some ends have none at all | 6/42/36/16 percent of ends have 0/1/2/3 clusters, each cluster 1-3 adjacent rows (45/35/20 percent); length `0.9 + 5.1 u^2.3` mm so most are short, capped at `DUCT_FIB_MAX = 6` mm; thread width `DUCT_THREAD_MM = 0.28` mm. Poking rows are a few percent of all rows |
| Thread colour | The loose scrim threads look greyish white, brighter than the grey film, slightly darker where they are thin | linear colour about (0.74, 0.74, 0.72) with noise, lit like paper |
| Cloth lip at the end | The film stops a hair before the cloth on a tear: a 0.1-0.3 mm pale band of bare scrim runs along the end | pale lip 0.1-0.27 mm wide, noise-varied, only for duct |
| Scrim seen through the film | Warp: thin continuous lines (groove between neighbouring yarns, a lit and a shaded wall) with small wander; weft: short raised dashes and, on the glossy dark cloth tapes, small round bumps where yarns cross. Individual yarns differ a little in brightness | groove profile Gaussian, wander of 0.05 mm across and 0.25 mm along, per-yarn brightness plus or minus 5 percent, weft dashes in runs |
| Film colour and gloss | Silver duct tape looks cool mid-grey (roughly sRGB 150-175 in daylight), warmer under warm light. Gloss is satin, not mirror: broad soft highlights with about plus or minus 6-10 percent brightness variation over the width, sharper streaks only on crinkles and edges (Kohler photo) | existing duct specular lobe kept; relief only tilts the normal by about 0.01 rad so it reads under the gloss |

## Per photo notes

- `commons-duct-tape-roll-torn-end-scrim__commons.jpg` - best end reference: straight free end, scalloped slit edge,
  fine mesh on the roll wall. 3840 px thumbnail of the original.
- `commons-silver-roll-wall-scrim-closeup__commons.jpg` - best scrim reference: warp lines about 1 mm apart, sparse
  weft dashes, soft broad highlights.
- `commons-silvertejp-50mm-cloth-tape__commons.jpg`, `commons-grey-cloth-tape-roll-mesh__commons.jpg`,
  `commons-black-cloth-tape-folded-flat__commons.jpg` - cloth-tape cousins: finer mesh (0.5-0.6 mm), small bumps at
  the yarn crossings, glossier film. Calibrate texture contrast on these, not the pitch.
- `commons-silver-roll-end-tab-crack__commons.jpg` - an end tab with a ragged lifted lip.
- `commons-black-duct-tape-ragged-and-straight-ends__commons.jpg` - one ragged diagonal tear and one straight end
  on matt grey-black tape.
- `commons-pink-duct-tape-bumper-lengthwise-tear__commons.jpg` - lengthwise tears with a dense white fringe.
- `commons-silver-duct-tape-crumpled-with-thread__commons.jpg` - crumpled film highlights and a loose thread.
- `commons-bedbug-barrier-*__commons.jpg` - the scrim seen from the adhesive side (pale fine-lined mesh). Low
  resolution, only used qualitatively.

A transparent duct tape roll (Wikimedia File:Transparent duct tape roll.png, CC BY-SA 3.0) was tried but the download
was throttled and was skipped.

## Not covered

- A lengthwise rip (along the warp, x direction on the card) with its dense white fringe is only noted, not built.
- The adhesive side of the tape and its scrim as seen from below is not modelled.
