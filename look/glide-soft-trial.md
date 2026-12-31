# Softer glide drafts while the chip is slow: a trial (switch off, not for merging)

Switch: `Renderer.debugFlags.glideSoft` (1 = off, as shipped). Below 1, while notches keep coming and the last glide draft took the
chip over 60 ms (a soft one counted as if drawn whole), the next glide draft is drawn at that share of its scale (Engine.softGlide).

Measured on the Snapdragon X2 laptop (Adreno X2-90, Edge, ANGLE d3d11), 1920x1130 at 1.5 device px per px, Standard, plugged in.
The card: a crowded one of our own (76 to 154 pieces in view, 600 to 1,170 draws a picture), the same person-like wheel zoom for
each seed (in and out, uneven notches, the pointer wandering), about 25 s a run. Stops: gaps between screen frames over 150 ms.

| seed | today: stops / worst ms | 0.7: stops / worst | 0.5: stops / worst |
|---|---|---|---|
| 7  | 7 / 311 | 9 / 236  | 4 / 194 |
| 11 | 9 / 187 | 10 / 246 | 7 / 323 |
| 13 | 3 / 237 | 4 / 263  | 2 / 297 |
| 17 | 2 / 265 | 6 / 270  | 2 / 225 |
| 19 | 8 / 313 | 2 / 176  | 5 / 350 |
| all | 29 stops, worst 313 | 31, worst 270 | 20, worst 350 |

The switch was on for 23 to 69 % of the glide calls. The seeds differ from each other more than the settings do: no clear gain.

Why not: what a draft costs the chip hardly follows its pixels.
- A glide draft and an exact picture of the same view have the same region (about 2432x1856) and the same draws.
- Drawn again and again, both cost 113 to 160 ms. A draft at a new scale level, while busy, 124 to 200 ms: not dearer.
- The same picture after 2 s of rest: 270 to 334 ms. In a real zoom the drafts come between frames that only stretch the last
  picture (about 2 ms of chip each), so the chip is mostly idle between them.
- A new view frame (2304x2048 and so on) is made 31 times in a 25 s zoom; the drafts that make one cost a little more, 150 to
  200 ms against 126 to 143.
- Drafts at 0.5 of the scale still cost 76 to 145 ms; drawing only the part that is needed (not committed: it showed pieces wrongly)
  did not make them cheaper either.
- Small extra chip work every screen frame through the zoom (to keep it awake) did not lower the stops (6, 2, 6 for none, some, more).

Stills: `glide-soft-stills.png`, the demo card in the middle of a wheel zoom (after the 8th of 14 notches, 60 ms apart), seen size
(640x400 px of the page at 1.5). The switch is forced on there, as the demo never makes the chip slow enough to turn it on.
