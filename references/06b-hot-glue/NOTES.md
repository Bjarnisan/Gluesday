# 06b - Hot glue (real photos)

Eight real, openly licensed photographs of hot-melt glue. Every picture is a REAL photograph (see
`manifest.json`, field `real_or_rendered`; licence, author and source page per entry). Nothing in this
folder is a render. The images are git-ignored; `manifest.json` and this file are committed.

This folder replaces the statement in `06-glue-adhesives/NOTES.md` that no photo shows real hot glue.
It is not a complete set: see "What the photos do not cover" at the end.

## Index

| File | What it shows | Use it for |
| --- | --- | --- |
| flickr-hot-glued-in-place-blobs-board__flickr.jpg | 4 clear domes, 10-12 mm wide, 2-4 mm high, on a pale wood disc and a circuit board; one with a pointed tail and a thin flat skirt | Body, rim, contour, highlight of a blob (best single picture) |
| flickr-perfboard-hot-glue-feet__flickr.jpg | 5 milky peach domes (9-12 mm) used as feet | Milky body, darker refracted band on the unlit side, soft broad highlight |
| flickr-hot-glue-sculpture-heap-1__flickr.jpg | Big white pool of overlapping lobes with bubbles | Spread film, rolled rim, scalloped contour, trapped bubbles |
| flickr-hot-glue-sculpture-from-gun__flickr.jpg | Glossy white column with bulbous drips | Drips, wet skin, warm light through thin parts |
| flickr-hot-glue-sculpture-column__flickr.jpg | Whole column and pool | Silhouette of spread glue |
| flickr-glue-sticks-clear-amber__flickr.jpg | Clear amber sticks, 11 mm | True colour of thick clear glue |
| flickr-glue-sticks-stacked__flickr.jpg | Pale milky green-yellow sticks | Range of stick colour (most "clear" sticks are slightly milky) |
| flickr-glue-gun-on-paper__flickr.jpg | 2-3 clear beads, 3-4 mm, with a tail, on plain white paper (low resolution, watermark) | Glue on plain paper; size of a small dab |

## What real hot glue looks like (read off the photos)

Numbers are estimates from the photos, using the nozzle, the board holes and the 11 mm sticks for scale.
Treat them as typical, not exact.

**Body, colour and translucency**
- The glue is a translucent gel, not a paint. Clear sticks are warm amber-yellow when thick, and
  paler and milkier at the cut ends. Applied blobs are nearly water clear at the thin edge and gain a
  faint amber or peach milky tint where thick (2-4 mm). Opaque white sticks give a glossy white body.
- The surface underneath always shows through. It is shifted and slightly magnified by the dome (the
  wood grain and the copper traces bend near the rim of a blob) and lightened a little by scattering.
  On white paper a clear blob is a warm cream, slightly darker than the white card, never grey.
- Per millimetre of clear glue, blue is absorbed most (about 15 %), green a little (about 5 %), red
  hardly at all (about 1 %). A round trip through a 2 mm blob therefore reads as a faint yellow.

**Outline, rim and edge shape**
- The outline is smooth and lobed: ovals and rounded merges of ovals. There are no stair steps, no
  jagged or frayed edge and no dark outline line around it. Overlapping blobs join with rounded
  fillets, and a pool's contour is scalloped on a scale of a few millimetres, not a few tenths.
- The edge rolls down to the surface at a contact angle of roughly 30-60 degrees (the dome is a
  steep-sided cap, not a gentle hump). That steep flank is where the rim effects come from:
  - a thin bright rim (a few tenths of a millimetre wide) on the side facing the light,
  - a slightly darker, refracted band just inside the edge on the side away from the light,
  - never a uniform dark ring all round.
- Many blobs have a thin flat translucent skirt around the base, 0.2-1 mm wide, with a faint thin edge
  line. Squeezed-out glue forms the same kind of film with a rounded rolled rim.

**Size and thickness**
- A typical dab is 9-12 mm across and 2-4 mm high (height is 0.2-0.4 of the width). A small dab next
  to the nozzle is 3-4 mm across. Pools and squeeze-out run from a thin film (about 0.2-0.6 mm) to
  lumps several millimetres thick. Domes are almost always taller than they look in a flat-lit photo.
- Under thin paper a dab reads as a hard bump 0.5-2 mm high.

**Highlights**
- Gloss is high (roughness about 0.05). A dome shows one soft broad highlight patch plus a small hard
  glint where the normal bisects lamp and camera. A window or soft box gives a long bright streak
  along the steep flank. The highlight stays inside the blob and moves with the light.
- Thin film is a weak, broad sheen. It is almost invisible face-on on white paper and shows mostly by
  its edge, its refraction and its shadow.

**Tails and strings**
- Where the nozzle lifts, the blob ends in a pointed tail 1-4 mm long (a teardrop outline), often
  pointing away from the work.
- Strings ("angel hair") trail from the tail: extremely thin (well under 0.1 mm), they curve, sag, and lie
  on the surface, sometimes crossing. They are barely visible as pale, glinting threads. They are few
  (one to three near a messy dab), not a dense web. Each strand shows as a faint bright line.
  A few strand-like streaks are visible beside the pointed blob in the board photo.

**Bubbles**
- Thick glue traps tiny air bubbles (0.2-0.8 mm): a bright ring with a small glint and a slightly
  clearer centre. They are occasional, in the thickest parts of the pool, and do not occur in thin film.

**Shadow**
- The shadow of a blob is very soft and faint in the flat-lit photos. Because the glue is clear, it
  casts a weak, light shadow, with a bit of light focused through the dome on the side away from the lamp.
  A small dark contact line at the very base is plausible but faint.

**Squeeze-out under a paper edge**
- Not directly photographed (see below). Reasoning from the blob and pool photos: glue pressed out from
  under a piece forms a thin flat film that tapers to a rolled edge, widest where a dab sits close to the
  edge (a few millimetres) and absent elsewhere; its outline is smooth and follows the paper edge at a
  distance that changes slowly along it, with a lobe or two where more glue came out.

## How the renderer uses this

`app/src/glue/hotGlue.ts` builds the glue as smooth distance fields (lobes, tails, an edge band) so the
outline is smooth at any zoom. The shader (`hotGlueShader.ts`) draws a translucent lens: the refracted
backdrop with a Beer-law amber tint and a faint milky veil, broad and sharp highlights, a thin rim that
is bright on the lit side, a faint thin edge line, a soft contact shadow, tiny bubbles in thick glue
and thin pale strings.

## What the photos do not cover (honest gaps)

- No photo of a thin flat film or squeeze-out along the edge of a glued paper piece. Wikimedia Commons
  photos listed in the search (hot glue on pasta, a hot glue gun in use) could not be downloaded (the
  upload server answered HTTP 429 to every request), and Pexels refused the automated request. Neither
  was worked around.
- No photo of hot glue strings lying on paper in close-up. Strings are described from the text and
  video sources in `06-glue-adhesives/NOTES.md` and from the faint strand streaks in the board photo.
- Only one photo shows glue on plain white paper (small, low resolution, with a flash).
- Unsplash and Pixabay searches returned mostly people using glue guns, not close-ups of glue.
- A set of 10-20 pictures was asked for; 8 usable ones were found.
