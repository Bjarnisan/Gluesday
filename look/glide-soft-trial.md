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

## Is it target changes on a tiling chip? Mostly not: it is the shading of the pixels the pieces cover

One draft of the crowded card (glide and exact alike, zoom 1.6 and 2.4, frame about 2432x1920):
- 740 to 1,160 draws; the render target changes 1,420 to 2,370 times (about twice a draw: the frame, the height target, back);
  290 to 505 blits, each a piece's box (163 to 249 Mpx in all, 35 to 50 frames' worth); 10 to 13 small copies; 2 clears; no
  invalidates; no reads. Drawn right after a blit: shadows (about 115), glue copies (about 110), pieces (about 80 + 35 full).
- The same pieces in view (the same window and zoom) on a frame with two thirds of the pixels (3.15 against 4.67 Mpx, page at
  0.75 device px a px against 1.5; the frame does not get smaller than that: its size follows the pixel budget and the pan margin):
  exact 89 / 98 ms against 156 / 150, glide 96 / 97 against 156 / 149, with 786 / 976 draws against 777 / 937.
  The time follows the pixels, not the draws.
- A test of its own (a frame of two RGBA16F colours as the view frame has, 400 rounds of draw a box, copy that box out, back):
  a round with a copy costs 64 to 86 us whatever the frame (0.29 to 4.67 Mpx) and the box (60 or 300 px); without copies 1 to 17 us.
  The whole target is not loaded and stored at each change. 300 to 500 such rounds are 25 to 35 ms of a draft.
- Each draw timed on its own (glide, dpr 1.5 and 0.75, zoom 2.4): 113 ms in all of the 150. Shadows 45 ms (190 draws, 240 us
  each; 224 at 194), pieces 36 ms (71 draws, 510 us each), full pieces 11 ms (29, 380 us), glue copies 5 ms (110, 45 us),
  tape 4 to 6 ms, the height and glue-tent passes 1 ms each, blits under 0.4 ms. The 37 ms left is the changing and copying.
- So at most about a quarter of a draft could go by fewer target changes. The rest is shading the pixels the pieces and
  their shadows cover, which on a crowded card is about the frame's pixels times how many layers lie over each other. That is
  why a draft at a lower scale on a frame of the same size costs the same: it covers more card with the same pixels.
