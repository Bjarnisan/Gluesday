# Pictures from words on a Snapdragon X2 Elite laptop (for the owner to look at; not to be merged)

`wishes-sheet.jpg`: the same ten short wishes ("a single thing on white", worded by the program's own `build_prompt`), one row each:

- **SD 1.5 on the NPU, as made**: Qualcomm's precompiled Stable Diffusion 1.5 (w8a16) for the X2 Elite, 20 steps, 2.2 s a picture
  (4 s to load). Plain SD 1.5 ignores "on white" (grey studio or a scene behind everything); what is shown keeps a soft white
  edge for the first half of the steps and asks against backgrounds, and then all ten come out on white at the same speed.
- **SD 1.5, cut out**: by the program's own BiRefNet lite. About 7 of 10 come out clean; the bicycle brings a tree stump, the
  cocoa a stalk under the cup, the tulips a bit of vase. It follows the words less well than FLUX (the "yellow" tulips are
  partly pink).
- **FLUX.2 klein 4B on the processor, as made and cut out**: what the program uses on an NVIDIA card. Exactly what was asked, on
  clean white, cut out perfectly, but 5.3 minutes a picture here (float32: this PyTorch has no fast bf16 on this processor),
  so only four were made.

Nothing of this is in the program. Before SD 1.5 could be offered there are two questions for the owner: its terms of use
(CreativeML OpenRAIL-M) and the chip maker's onnxruntime-qnn package it needs to run on the NPU.
