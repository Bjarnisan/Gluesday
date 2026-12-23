# Wild experiments, third batch: three short films

Three wild ideas, each as a short film for a yes or a no. None of them is in the app: they are lab films, drawn by
their own code in `app/src/lab/`, on a stand-in card made for each film (not a card built with Gluesday).

| Film | Idea | Length | Stills |
|---|---|---|---|
| [`kintsugi.webm`](kintsugi.webm) | **Mended with gold**: the card tears in two and is mended with a seam of gold | 13 s | `kintsugi-1.jpg` … `kintsugi-4.jpg` |
| [`sprout.webm`](sprout.webm) | **Plant the card**: a card of seed paper is planted, watered, and the seeds come up | 14 s | `sprout-1.jpg` … `sprout-4.jpg` |
| [`posted.webm`](posted.webm) | **Really posted**: a postcard keeps every mark of its journey through the post | 14 s | `posted-1.jpg` … `posted-4.jpg` |

All three films are 1280 x 720, 30 frames a second, VP9 WebM. Sizes are in the table at the end.

Of the five ideas offered I left out two because they come too close to ideas that were already rejected or done.
**The figures that repair the card at night** is close to "tiny people". **The whole card folding out of one sheet** is
close to "origami" (`exp/origami`, the card folds itself).

---

## 1. Mended with gold (`kintsugi`)

**Pitch.** Kintsugi for cards: a card that tore, mended so that the mend is the most beautiful part. In the film a
finished card (a red paper bird on a night sky) rips from top to bottom. The halves part, come back together, and a
bead of gold runs down the tear. Then the lamp sweeps across, and the gold catches the light while the paper does not.
In the app it could be a "Tear and mend" action on a finished card, or a way to save a card that was torn by accident
(the rips of `fx/rip.ts` and `fx/tear.ts`).

**How it was made.** `lab/kintsugi/tear.ts` works out the tear: a seeded line from edge to edge, in three sizes of
wander (slow, medium and a fine jag), and how wide the white torn core shows on each side. Real torn card shows a wide
feathered white edge on one half and a thin one on the other, so the film does that too. The two halves are the card
clipped on either side of the line. While the rip runs, each half leans away about the front of the tear (a small
shear, so the uncut part below stays joined). The gold is four strokes along the tear, each narrower and higher than
the one below, which makes a rounded bead. It has a fuller drop at its front while it runs. The light is
`lab/kit/relief.ts`: the gold is a metal that mirrors a bright window, and the paper is matte with fibres.

**Risks.**
- *Performance.* Nothing heavy: a split of the card, a stroke and a metal material. The film takes about 0.35 s a frame
  in software WebGL. On a graphics card it would run in real time.
- *Work to ship.* This is the big part. A tear through a *built* card has to cut every piece and every layer, in the
  flat view, in 3D paper and in the ray tracer, and save the result in the project. Today rips only cut one piece as it
  comes off. Gold also needs a metal in all three renderers. The ray tracer has metals (`raytrace/surface.ts`), and
  glitter already has a gold. I guess one to two weeks of work.
- *What could look wrong.* The gold here is too clean and too even. Real kintsugi lacquer is lumpy, sometimes
  overflows, and is less bright where it is thin. The white core is drawn the same through every layer, but thick
  layers tear differently from thin ones. Only one tear was tried: a tear that leaves a thin sliver, or runs along an
  edge, has not been tried.

---

## 2. Plant the card (`sprout`)

**Pitch.** Seed paper is real: handmade paper with seeds in it, which you plant after reading the card. In the film
the card drops onto soil, is dusted with soil and watered. Wet fronts spread through the paper, and the seeds swell,
split and put out white root tips. Then pale hooks rise and open into green leaf pairs that lean toward the sun. A few
seeds never come up. In the app this could be a paper choice ("seed paper", with flecks and seeds you can see), and
the receiver could "plant" the card in the envelope player and come back to find seedlings.

**How it was made.** `lab/sprout/seeds.ts` places the seeds, keeping them apart, and decides whether and when each
germinates (about 80 % do). `plantAt(seed, t)` gives each plant's shape over time, always in the same order: swell,
root, shoot, then the leaves open and green. The tests check that nothing ever shrinks. Wet paper is darker, warmer
and a little shiny. Each drop's patch grows with the square root of time, as water spreads in paper (Washburn, as in
the cocoa spill). The leaves float above the paper. To show that, the height map got an *underside*: the lamp shines
under a leaf, so its shadow is a leaf shape cast to one side, not a solid pillar. Seeds, crumbs and wet soil are drawn
from seeded noise. The paper's flecks are drawn too, not photographed.

**Risks.**
- *Performance.* The slowest of the three: about 0.7 s a frame in software WebGL, because leaf shadows need more
  steps. On a graphics card, a few milliseconds. In the app, plants would be small sprites or meshes over the card.
- *Work to ship.* Medium if it is only the film and a seed-paper look: the paper is flecks and seeds on an existing
  paper, plus a short film in the envelope player. Large if the plants should be real 3D in the ray tracer. It could
  also grow in real time ("come back tomorrow"), but that needs the receiver's copy to keep state. That has not been
  designed.
- *What could look wrong.* Top-down plants are hard to read: from straight above, a seedling is two leaves and a
  shadow. The film depends on the sun being low. Shadows are lamp shadows only: there is no light bouncing
  off the leaves onto the paper. All plants are the same
  kind (heart-shaped leaves like radish or cress). The paper does not soften or sink into the soil as it would over
  days. Real germination takes 5 to 10 days, so the film is a time-lapse, and it does not say so.

---

## 3. Really posted (`posted`)

**Pitch.** A card that has *really* been through the post: not the clean copy you made, but the one your aunt picks up
from the mat. The film goes through six steps, each with a caption:
1. the back is written by hand
2. a stamp lands
3. a rubber postmark cancels it
4. a sorting machine sprays its orange four-state barcode along the bottom and leaves grey belt marks
5. three days in a sack bend a corner up with a crease, leave grime on the edges and a thumb print, and give the card
   a slight wave
6. it drops through the letterbox onto a coir door mat in the morning light

In the app this could be the last step of sending: the receiver gets the card *as delivered*, and the sender can
choose "clean" or "posted".

**How it was made.** `lab/posted/marks.ts` holds the plain data:
- the steps and their captions
- the barcode: 63 bars of four states (full, ascender, descender, tracker), the same for the same address, with full
  bars at both ends
- the stamp's outline with half-round perforation bites

The postmark is drawn once: two rings, the town around the edge, the date, and five wavy lines. A noise mask then
inks it unevenly, as a rubber stamp does. At the strike it also presses the paper a little, and the paper springs back.
The handwriting is the Kalam font (one of the app's own font packages), revealed letter by letter. The bent corner is
a raised triangle with a crease line. The desk is drawn wood with boards, and the mat is drawn coir fibres.

**Risks.**
- *Performance.* Cheap: about 0.35 s a frame in software WebGL, and it is all 2D marks on the card.
- *Work to ship.* Small to medium. The envelope experiment (`envelope/art.ts`) already draws a perforated stamp and a
  postmark, so the new parts are:
  - the sorting barcode and belt marks
  - the wear: bent corner, grime, thumb print, waves
  - the mat
  - a choice of "how posted" for the sender

  The marks are flat pictures on the card, so they can go into the flat view and the ray tracer as decals. The bent
  corner needs the card's geometry, which crumple and folding already change.
- *What could look wrong.* It can read as *ageing*, which was rejected. The difference is that it is one specific
  journey with a date and a place, but the owner should judge that. The handwriting is a font, so every "e" is the
  same. Real postal barcodes and postmarks differ by country, and this one belongs to none: no real postal service's
  marks or logo were copied. The town and the people are invented. The cut from desk to mat is abrupt. The half second in which the card drops onto the mat
  is soft and blocky in the film: a busy mat moving under a card is hard for VP9 at this size. The picture itself is
  sharp, as the last still shows.

---

## How to make the films again

```bash
cd app
node scripts/lab-wild.mjs --software
```

That starts a Vite server, opens `labwild.html` in Playwright's Chromium, renders every frame, encodes it with
WebCodecs (VP9) and writes it with the app's own WebM writer (`film/webm.ts`). The films and stills land in this
folder. The options are:
- `--films kintsugi` makes one film
- `--still 7.5` writes one JPEG at 7.5 s instead of a film
- `--seconds 2` makes a short test
- `--bitrate 850000` sets the bit rate (constant, so 14 s come to about 1.5 MB)
- `--software` uses SwiftShader (no graphics card); leave it out on a machine with one
- `--browser <path>` or `--channel msedge` picks the browser

Open `http://localhost:5173/labwild.html?film=sprout` on the dev server to watch a film play live. On a graphics card
it plays at full speed.

## The lab kit (`app/src/lab/kit`)

| File | What it does |
|---|---|
| `layers.ts` | The four maps a film draws each frame, in mm: colour, height (top in red, underside in green), fine relief, material (paper, wet, gold). |
| `relief.ts` | WebGL2, three passes: height into a float target; the lamp's shadow, marched through the height map in even steps (each step tests the ray's whole height span, so a floating leaf is never stepped over, and the light passes under it); then lighting, with the shadow softened only between places of about the same height. It also has ambient occlusion, gold that mirrors a window, gloss for wet things, and a film-like tone curve. |
| `paper.ts` | Seeded tiles: fibres, mottle with flecks, wood grain, coir. |
| `film.ts` | Draws, lights and records a film: VP9 through WebCodecs, then `film/webm.ts`, with JPEG stills. |
| `math.ts`, `fonts.ts` | Seeded noise and easing; the fonts from the app's own `@fontsource` packages. |

The pure parts are tested in `app/src/lab/__tests__/wild.test.ts`: the tear, the seeds and their growth, the barcode,
the stamp outline and the noise. Nothing in the app imports `src/lab`. The production build does not include
`labwild.html` (only `index.html` is an input), so the app's bundle does not change.

## Sizes and times (software WebGL, 4 cores, no graphics card)

| Film | Frames | Size | Time a frame |
|---|---|---|---|
| `kintsugi.webm` | 390 (13 s) | 1.39 MB | 363 ms |
| `sprout.webm` | 420 (14 s) | 1.50 MB | 706 ms |
| `posted.webm` | 420 (14 s) | 1.70 MB | 372 ms |

The bit rate is constant (850 kbit/s). This needs Chromium's WebCodecs, which here was the Playwright Chromium in
software WebGL (SwiftShader). Rendering a film once takes 2.5 to 5 minutes.
