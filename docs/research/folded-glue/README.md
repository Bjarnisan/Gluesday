# Hot glue on a folded card in a photo: today and with `?foldedglue=1`

For the owner to decide from. This branch is for pictures only and is not to be merged. The switch itself is on `cloud/glue-memory`
(GLU-166, `raytrace/RayRenderer.ts`), off by default, in test builds only.

- `today.png` the quick shape, which is what a photo of a folded card shows now
- `settled.png` the slow shape, which is what a flat card has had all along
- `close-line.png`, `close-under-paper.png` parts of the two, three times as large

The same card, the same seeds, the same camera; hot glue at skill 0.5; 760 pixels wide, 16 samples, ray traced in software.
The speckle on the upper rims comes from the few samples and is in both.

What to see
- The line is rounder and more even. The knob in the middle of it (`close-line.png`) spreads into a gentle swelling.
- The blob at the start of a line has one smooth outline (`close-under-paper.png`).
- Under the paper there is next to no difference.
- At normal size it takes a second look. It is an improvement, not a different picture.

What it costs: the first photo waits until the glue is laid, here 33 s for 4 lines of 100 mm on 4 cores; nothing when the same glue
has been laid before.
