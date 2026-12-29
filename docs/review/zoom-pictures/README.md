# Mid-zoom pictures (review only, never merged)

The demo card, 1920 x 1130 at dpr 1.5, eight notches of the wheel 60 ms apart, the picture taken 40 ms after the last one
(zoom 0.96-0.97, where the view budget already holds less than the scale).

1. `1-today.png`: main 49ebd94a.
2. `2-cure-43ee69a6.png`: cloud/arm-zoom-budget 43ee69a6 (a gliding picture may be a glide step under the budget's share).
3. `3-stretched-1.147.png`: NOT a screen picture. Picture 2 shrunk by 1.147 and stretched back (bilinear), to show how soft a
   picture shown at 1.147x from its size looks: the most the 43ee69a6 bound allows where the budget holds 0.95 of S.

The two screen pictures are each one moment of a glide; the glide may show any picture within its limits at that moment.
