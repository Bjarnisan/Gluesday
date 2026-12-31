# Glide drafts going in on a frame of what is seen: a trial (switch off, not for merging)

Switch: `Renderer.debugFlags.glideTight` (false, as shipped). On, a glide draft going in is drawn on a frame of what is seen at
its scale plus the reach (viewPlan with marginMax = the apron), rounded to a bucket; the two last such frames are kept and the
view's own frame waits aside; anything else (going out, panning, at rest) goes back to it.

Measured on the Snapdragon X2 laptop, page 1920x1130 at 1.5: the card's part of the window is 2265x1529 device px (3.46 Mpx).

| card, zoom | today's frame | tight frame | px of today's | shown px that differ (largest step) | of them in the 92 px edge band |
|---|---|---|---|---|---|
| crowded, 1.0 | 2432x1920 @1.341 | 2048x1792 | 0.79 | 18,773 to 20,395 (20 of 255) | 3,092 |
| crowded, 1.3 | 2432x1920 @1.608 | 2432x1920 | 1.00 | 0 | 0 |
| crowded, 1.7 | 2432x1920 @1.890 | 2560x1792 | 0.98 | 19,885 to 21,546 (59) | 3,434 |
| crowded, 2.2 | 2432x1920 @2.349 | 2304x1792 | 0.88 | 20,020 (19) | |
| crowded, 2.9 | 2432x1920 @3.076 | 2368x1856 | 0.94 | 24,496 to 25,744 (157) | 5,093 |
| crowded, 3.6 | 2432x1920 @3.818 | 2432x1920 | 1.00 | 0 | 0 |
| tape at the window's edge, 1.4 | 2560x1792 @2.100 | 2560x1792 | 1.00 | 0 | 0 |
| tape at the window's edge, 2.2 | 2560x1792 @3.026 | 2560x1792 | 1.00 | 0 | 0 |

The same picture drawn twice, off and off or on and on, never differs. Read back from the screen after present().

Why so little: what is seen already fills most of the frame. The draft's scale is held below the view's by the pixel budget, and
the pan margin left over is 0 to 21 % of the pixels. As the chip's time follows the pixels (glide-soft-trial.md), the gain going in
is under a fifth, and where the frame changes, 0.5 to 0.7 % of the shown pixels change too, most of them inside, not at the edge.
So it stops here: the off switch is the record, nothing to merge.
