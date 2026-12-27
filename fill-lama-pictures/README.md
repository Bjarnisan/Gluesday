# Fill-in comparison on a Snapdragon X2 Elite (for review only, not to be merged)

Pictures for branch `cloud/fill-lama`. Each sheet: the photo with the hole in magenta, today's soft closing, MI-GAN
(processor), Big-LaMa (processor) and LaMa-Dilated (NPU), put into the photo the program's way (`fill.grown`, 0.6 MP, only
the holes taken, `fill.join` with its colour matching).

- `fence-person.jpg`, `fence-2holes.jpg`: a picket fence before a striped wall, drawn by a script; a person-shaped hole
  (a third of the picture), then the same with an oval.
- `christmas-presents.jpg`: two small holes in the presents of `app/public/samples/christmas-tree-presents.jpg`
  (Unsplash License, see app/public/samples/SOURCES.md).
- `fence-three-layers.jpg`: three overlapping holes filled one after another (as peel.py does for layers) against all three
  at once; top row Big-LaMa, bottom row LaMa-Dilated.

Times per fill: Big-LaMa 1.6 s (processor, half the cores), LaMa-Dilated 42 ms (NPU), MI-GAN 135 ms (processor).
