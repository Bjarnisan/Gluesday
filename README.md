# Wheel pictures: 4, 2 and 1 passes (review only, not to be merged)

The demo card in 3D paper, zoomed in, on this branch's base (main 51d92513), 1920x1130 at 1.5, Adreno X2-90. Each picture is the very
picture drawn while the wheel turns, kept on screen with nothing refined after it.

- `wheel-passes-crop.png`: 1:1 crops where a piece casts a shadow over slanting edges. Top: the wheel picture with 4 passes (main), 2,
  and 1 (cloud/wheel-one-pass). Bottom: the next wheel step, scaled back to match, to show what moves from picture to picture.
- `wheel-four.png`, `wheel-two.png`, `wheel-one.png`: the whole canvas of the top row.

With 1 pass, the shadow edges show the steps of the shadow map, and these move between wheel steps; the soft shadow across the kraft piece
is lighter. With 2, the picture is close to 4.
