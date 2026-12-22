# The 3D paper renderer (Three.js)

One of the render modes in the View menu (`Standard`, `3D paper`, `Ray traced`; also `?renderer=three`). Same card, same cutting, same files: only the drawing is different. Every piece is a real sheet with thickness that lies on whatever is under it, and the card can be tilted.

## Verdict

- **Tilted: clearly better.** Standard cannot do it at all. Lifted tree tips, bowed letters, foam pads, blobs of glue and the edge of the card read as real objects.
- **Straight down: about equal.** Better: shadows (sharp where paper touches, wider with height), light that follows bends, calmer dyed paper. Worse: foil, crinkled tape ends, the relief of dried glue.
- **Neither has enough light falloff** (see Light). That is shared by both renderers and has to be fixed for both.

Keep it as a mode of its own beside Standard. It is not ready to replace it: see the parity table.

## How it works

1. **Scene** (`app/src/three/scene3d/`). `SceneBuilder` turns the built pieces into closed meshes in millimetres. Pure and seeded: the same card gives the same bytes. No Three.js in here, so the ray tracer uses it too.
   - Outlines come from the cut, simplified to 0.015 mm, with needles thinner than 0.04 mm removed.
   - A sheet is draped over a height grid (0.4 mm cells) of everything under it. Stiff card bridges a step further than tissue.
   - Loose edges bow up; torn paper thins out towards the edge; blade cuts are slightly slanted.
   - Pieces on foam pads stand on blocks whose outlines come from the glue map.
   - The card itself bows by a few tenths of a millimetre.
   - Hot glue, white glue and glitter glue are solids (`glue.ts`, `glueField.ts`, `glueMesh.ts`).
2. **Material** (`app/src/three/material/`). Physically based paper: fibres, tooth, print, white core, torn band, crumpling, aging, tissue and vellum that show what is under them.
3. **Light** (`render/lighting.ts`, `litMaterial.ts`). A picture is the average of 64 passes (exports 96). Each pass picks one point on every lamp and two directions of the sky, draws one shadow map for each and lights the sheets with them. The average gives soft shadows and dark crevices without screen tricks. The lamps, the room and the exposure are the app's own.
   - Shadow maps are projected onto the card plane, so 0.1 mm paper casts its shadow without a gap.
   - A sheet that lets a share of the light through casts no shadow in that share of the passes. No dither pattern is left.
4. **Films** (`render/decals.ts`). Tape, glue-stick smears and glitter are painted by the app's own passes and laid over the sheets.
5. **Frame** (`render/ThreeRenderer.ts`). Extends the standard `Renderer` and replaces only the scene passes. Zoom, pan, borders, capture looks and tiled export are inherited. The straight-down view is orthographic, so overlays and clicking match exactly.

## Parity with Standard

| Feature | 3D paper |
|---|---|
| Cut outlines, torn, burned, folded corners | yes, as geometry |
| Paper types, print, crumpling, aging | yes |
| Tissue and vellum over print | yes |
| Foam pads, hot glue, white glue, glitter glue | yes, as solids |
| Tape | flat film; the crinkled, folded ends are weaker than in Standard |
| Glue-stick smears, loose glitter | film painted by the app |
| Foil | **weaker**: smooth folds instead of crinkle facets, and flat brown when tilted |
| Creases | drawn, not in the geometry |
| Corrugated card | flat; no flutes at the edge |
| Fibre hairs sticking out of cuts | no |
| Print screens | posterize falls back to plain print; risograph uses a coarse halftone |
| Capture looks, straight down | yes, inherited |
| Capture looks, tilted | camera, film (also instant, black and white), phone, VHS and clean. Scanner, CRT, old compact camera and computer graphics show as clean. No depth of field, dust or VHS movement |
| Table | yes |
| Peel marks on the card | no |
| Export, tiled | yes, no seams (at most 9 of 255 between two tilings, mean 0.001). Exporting while tilted gives the straight-down picture |
| Lost graphics context | not handled |

## Measured

RTX 3080, on a computer at 100 % CPU load from other work, so times are upper limits and vary.

| | Standard | 3D paper |
|---|---|---|
| Export at scale 1, example card | 0.3 to 0.9 s | 0.8 to 1.3 s |
| Export at scale 1, hard card | 0.3 s | 0.8 s |
| Export at scale 2 (3000 x 4200) | 2.6 s | 2.1 s |
| Viewport: first picture after a change | not measured | 20 to 54 ms |
| Viewport: finished (64 passes) | not measured | 0.3 to 0.6 s |
| Graphics memory, card fitted / tilted | not measured | 135 / 170 MB (own estimate) |
| Peak texture memory while exporting, scale 1 / 2 | 348 / 962 MB | 536 / 1375 MB |
| Graphics memory, zoomed in | not measured | about 400 MB (own estimate) |

Switching back and forth leaves nothing behind: after three rounds Standard has the same number of textures, buffers and programs as at the start.

Plain card areas are within 3 of 255 of Standard. Dark print is slightly more saturated.

## Light

Brightness range over a blank 127 x 178 mm card in the default style, as shown on screen: Standard 3.1 %, 3D paper 4.5 %. The difference is the bow of the card. Real photos have 13 to 30 % (`docs/research/REALISM_GAPS.md`).

- The lamps have real positions, but their falloff is damped by the app's evenness limit (`light.ts`: 12 % x the style's `unevenness`). Before the tone curve the card gets 3.4 %.
- Without that damping it would be 6.5 %. The window stands almost 3 m away, so physics alone does not give more.
- The rest is lost in the tone curve.

So the cure is a nearer window and the new tone curve (G1 and G2 in that document). Both are read from the shared code: this renderer changes with them, without work of its own.

## Merging with `team/integrate`

Two small conflicts, both "keep both sides": `render/Renderer.ts` (peel marks moved out of the class there, `private` became `protected` here) and `ui/menus/MenuBar.tsx` (menu items added on both sides). The new peel marks need a call of their own in this renderer.

Planned once they are in main: the wandering glue lines (`team/glue`) in `scene3d/glue.ts`, and torn edges as two crack lines (`CutResult.front`, `team/edge-sim`) as the front and back outline of the sheet, which replaces today's evenly thinned edge.
