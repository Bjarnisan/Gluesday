# Hot glue settles onto its slow shape (GLU-166)

A hot-glue stroke shows its quick shape at once. After half a second without a change, its slow shape is worked out in a
worker (one stroke at a time, the newest first), and Standard and 3D paper then change from the quick shape to the slow one
in 0.4 s. A file waits for the slow shape (render/onItsWay.ts) and never holds a half-settled picture. Nothing new is saved in
the card: the slow shapes are worked out again when a card is opened.

The same 50 mm stroke, 4 mm wide, at Daycare and at Weekend crafter, quick on the left and settled on the right:

- `daycare-standard-quick-and-settled.png`, `weekend-standard-quick-and-settled.png`
- `daycare-3d-quick-and-settled.png`, `weekend-3d-quick-and-settled.png`

And as short films, each frame as the view drew it (the quick picture held, the change, the settled picture held):
`daycare-standard.gif`, `weekend-standard.gif`, `daycare-3d.gif`, `weekend-3d.gif` (the 3D films at half size; their grainy
middle frames are the 3D view gathering its light again after each change, as it does after any edit).

## What the change is

A plain soft change between the two real shapes, and nothing else: each view blends its picture of the layer before the
slow shape came into the one after it, eased, in twelve steps over 0.4 s. Nothing is made up in between (no pearls drawing
together, no drop falling in). Both pictures are made before the first step, each in a task of its own, so a step costs a
blend of two maps (Standard) or of two height fields and a new mesh (3D paper).

## Checks in the browser

- The settled view against the file (exportPng at the same view, the bead found as what differs from the card without it):
  Daycare the same pixels (outline overlap 1.0, no pixel off by more than 1 of 255), Weekend crafter overlap 0.9999 (one
  pixel of 16 546). The quick view against the same file: 0.50 and 0.59.
- A piece laid on glue whose slow shape is still being worked out: the glue under a piece keeps today's look, so the job
  stops and nothing changes afterwards (no pixel in 8 s).
- Undo of a stroke during its change: the view is exactly what it was before the stroke, and stays so; nothing is waiting.

## Frames while settling

Headless Edge on this computer (ARM64, Adreno X2-90), the view zoomed so that the stroke fills it, the longest frame from the
moment the slow shape came until 0.9 s later, and every task over 50 ms on the page (none in any run):

| View | Daycare | Weekend crafter |
| --- | --- | --- |
| Standard | 7.4, 9.9, 16.9 ms | 6.0, 15.2, 4.2 ms |
| 3D paper | 40.3, 25.5, 19.4 ms | 27.2, 18.2, 10.7 ms |

Making each step's whole map again took 60 to 180 ms in Standard, and 3D paper compiled the glue's shadow program again at
every step (65 to 110 ms); both are gone.
