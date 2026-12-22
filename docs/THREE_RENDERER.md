# The 3D paper renderer (Three.js)

One of the render modes in the View menu (`Standard`, `3D paper`, `Ray traced`; also `?renderer=three`). Same card, same cutting, same files: only the drawing is different. Every piece is a real sheet with thickness that lies on whatever is under it, and the card can be tilted.

## Verdict

- **Tilted: clearly better.** Standard cannot do it at all. Lifted tree tips, bowed letters, foam pads, crinkled foil, lines of glue and the edge of the card read as real objects.
- **Straight down: better where paper is raised or thin, equal on a flat card.** Better: shadows (sharp where paper touches, wider with height), light that follows bends, tissue that glows, foil, glossy prints, calmer dyed paper. In low light from the side it comes close to the ray tracer in about a tenth of the time. Worse: crinkled tape ends, the thin glint on hot glue.
- **Neither has as much light falloff as a real photo** (see Light). That is shared by both renderers.

Keep it as a mode of its own beside Standard. It is not ready to replace it: see the parity table.

## How it works

1. **Scene** (`app/src/three/scene3d/`). `SceneBuilder` turns the built pieces into closed meshes in millimetres. Pure and seeded: the same card gives the same bytes. No Three.js in here, so the ray tracer uses it too.
   - Outlines come from the cut, simplified to 0.015 mm, with needles thinner than 0.04 mm removed.
   - A sheet is draped over a height grid (0.4 mm cells) of everything under it. Stiff card bridges a step further than tissue.
   - Loose edges bow up; torn paper thins out towards the edge; blade cuts are slightly slanted.
   - Pieces on foam pads stand on blocks whose outlines come from the glue map.
   - The card itself bows by a few tenths of a millimetre.
   - Hot glue, white glue and glitter glue are solids (`glue.ts`, `glueField.ts`, `glueMesh.ts`), and so are buttons, eyes, cotton and yarn (`craft.ts`): the height map of the thing as a closed mesh, with its pictures as a skin (`Skin3D`); loose fibres are a see-through layer of their own.
2. **Material** (`app/src/three/material/`). Physically based paper: fibres, tooth, print, white core, torn band, crumpling, aging, tissue and vellum that show what is under them. What happens along a cut (the lip a dull knife leaves, the pencil line of a child's template, the second line of a tear) reads the exact distance to the cut for every pixel.
3. **Light** (`render/lighting.ts`, `litMaterial.ts`). A picture is the average of 64 passes (exports 96). Each pass picks one point on every lamp and two directions of the sky, draws one shadow map for each and lights the sheets with them. The average gives soft shadows and dark crevices without screen tricks. The lamps, the room and the exposure are the app's own.
   - Shadow maps are projected onto the card plane, so 0.1 mm paper casts its shadow without a gap.
   - Light through thin paper is scattered. A thin sheet casts a full shadow, and what lies under it is lit by its glow: each pass looks up in one direction and asks a small map which sheet is there and how much it lets through. A thin sheet with the lamp behind it glows too.
   - The **Edge shadow** setting (`render/ring.ts`) works as in Standard, with the same laws: real light gives 0.1 mm paper a shadow no wider than itself, which no picture can show. One map per picture says what lies on top where, seen from straight above.
   - Light that a piece blocks at its foot comes back in part off that piece, so the edge shadow and the sky's own shadow there turn towards its colour. The map carries the colour of what lies on top; with the Edge shadow at 0 there is none of this.
   - On a folded card (closed, open, standing) both of these are worked out page by page, as the page lies flat: every point knows its page and where it was on it (`Mesh3D.onLeaf`, `Scene3D.leaves`), and each page has a tile in the maps. Turning a page changes only the side its light comes from. Light through paper stays on its own page: a page of thin paper throws a full shadow on the next one and on the table.
4. **Films** (`render/decals.ts`). Tape, glue-stick smears and glitter are painted by the app's own passes and laid over the sheets.
   - **Fallback** (`render/flat.ts`): whatever has no shape in 3D yet is drawn alone by the Standard renderer on a black and on a white card; the two pictures give its colour and how much shows through, and that picture is laid on the card. A kind of layer this renderer has never heard of gets it by itself, so nothing vanishes. The relief shading and the thing's own shadow are baked in.
   - **Ink** (`render/inks.ts`): handwriting and drawing are drawn on the very triangles of the sheet they are on, so they bend and tilt with it. A line across several sheets is on each of them. Felt-tip filters the paper; crayon, pencil and paint are lit, with relief.
   - **Marks of lifted pieces** (`flat.ts paintPeels`): the difference between the real card with and without them, as a film on the card.
   - `scene3d/__tests__/everyKind.test.ts` checks every kind on one card (`harness/scenes/everyKind.ts`).
5. **Frame** (`render/ThreeRenderer.ts`). Extends the standard `Renderer` and replaces only the scene passes. Zoom, pan, borders, capture looks and tiled export are inherited. The straight-down view is orthographic, so overlays and clicking match exactly.
6. **Desk** (`desk/top.ts`, `render/desk.ts`, `raytrace/desk.ts`). Straight down, scraps and handmade sheets are painted over the viewport. In the tilted view they are handed to the renderer (`ViewState.desk`) and lie on its table at the same place, in 3D paper and in the live ray traced view.
   - All that is flat is one painted picture on the table, with its shadows. Balls and wads are bodies. Their contact shadow is painted in 3D paper (the shadow maps are for the card) and traced in the ray tracer.
   - It has the light of the middle of the card everywhere, as the desk is painted straight down. With the lamp's own fall-off it came out about 14 % too dark.
   - What lies beside the mat lies on the table, 3 mm lower; a sheet over the edge steps down there.
   - A click on a handmade sheet opens its menu where the sheet is seen, unless the card hides that spot; dragging still turns the view.
   - A folded card brings the desk along. A page that opens over a ball presses it, and a ball with no room left is not drawn.
   - Pictures printed on scraps are decoded a second time for this. Drawing the shared ones on a canvas that is read back changes how the browser samples them afterwards, and with it the straight-down view.

7. **Work mat** (`render/deskSheet.ts`, `three/render/workDesk.ts`, `raytrace/table.ts`). The tilted views show the mat of the straight-down view: same size, place, print, look and hand.
   - All its numbers are in `render/workSurface.ts`. The straight-down desk shader itself paints it into three pictures (the mat, the table near it, the rest), without corners darkened or grain. In 3D paper they have smaller copies and 16-fold directional filtering, so far lines get thin and pale instead of jagged.
   - The mat is a body of 3 mm with a rounded edge. The table goes over into a quiet dark from 420 to 900 mm from the card.
   - If the card is shown on a table the user chose (wood, linen, felt, kraft), that surface is there instead.
   - The shadow maps cover the card and 20 mm round it. For a card that stands they reach as far as its shadow falls, at most 250 mm.
8. **Tilting** (`ui/viewport/tiltMove.ts`). The eye starts exactly above, where the straight-down picture was taken from, and moves in about half a second. It waits until the first tilted picture and the things on the desk are ready, and it takes its next step only when the last picture is finished, so nothing jumps. With reduced motion it switches at once.
9. **Deleting while tilted** (`fx/overlay/ground.ts`). The rip, crumple and scatter animations are drawn in the perspective of the table and end where the scraps then lie.

### Colours

A colour is what one sees of a thing in even light. Three causes made colours paler here than in Standard; they are corrected where they arise:
- The room with its lamps is a picture that surfaces mirror. A matte surface has a lobe as wide as its facets lean (`litMaterial.ts gdRoomAt`); before, a lamp showed as a pale patch on matte paper.
- The reflection off a matte surface belongs to its colour already, so it is taken out of what scatters below the surface.
- Dark paper reflects less, and less is taken out of it, or dark green turns grey.
- The relief of paper and wax takes a few percent of the light; that is given back (`GD_GAIN`).
- The app mixes colours in sRGB, Three.js in linear light: `mixing.ts` finds the colour and the coverage that look the same on the sheet below. Films (tape) let through what all three colours let through; the rest is in their own colour.

## Parity with Standard

| Feature | 3D paper |
|---|---|
| Cut outlines, torn, burned, folded corners | yes, as geometry |
| Paper types, print, crumpling, aging | yes |
| Tissue and vellum over print | yes; light scatters through them, also on a card that stands |
| Watercolour paper, painted pictures | yes; the tooth is as deep as in Standard at every size measured (0.1 to 2.5 mm), and dark paint is a little stronger in colour |
| Glossy photo paper | yes; gentle waves break the reflection of a lamp into patches |
| Foam pads, hot glue, white glue, glitter glue | yes, as solids; paper and tape laid on glue later bend over it. No air bubbles, no bending of the picture under the glue |
| Tape | flat film; the crinkled, folded ends are weaker than in Standard |
| Glue-stick smears, loose glitter | film painted by the app |
| Handwriting and drawing | yes, on the sheet, with relief |
| Stickers | white: as a sheet of its own. Clear: flat picture |
| Buttons, eyes, cotton, yarn | yes, as solids with thickness; they cast and catch shadows |
| Wet glue | yes: white glue is opaque, white and higher until it dries; glitter glue lies in milk |
| Foil | yes, with sharp facets. It has no really dark spots (real crinkled foil: 7 % of it is nearly black), because the reflected room is bright |
| Creases | drawn, not in the geometry |
| Corrugated card | flat; no flutes at the edge |
| Fibre hairs sticking out of cuts | no |
| Print screens | posterize falls back to plain print; risograph uses a coarse halftone |
| Capture looks, straight down | yes, inherited |
| Capture looks, tilted | camera, film (also instant, black and white), phone, VHS and clean. Scanner, CRT, old compact camera and computer graphics show as clean. No depth of field, dust or VHS movement |
| Table, work mat | yes, the same as straight down |
| Scraps, balls and handmade sheets on the desk | yes, also tilted and with a folded card. The card's shadow falls on them, also that of a standing card in low light. Not in exported pictures |
| Peel marks on the card | yes, flat |
| Edge shadow setting | yes, also on a card that stands. It takes colour from the piece beside it with Standard's own share; beside a yellow piece it is still a little less warm, because the true shadow of the lamps lies under it |
| Dull knife and punch, drawn template line | yes |
| Export, tiled | yes, no seams (at most 9 of 255 between two tilings, mean 0.001). While the card is tilted the Export dialog offers "Tilted, as on screen" (not for print; drawn at up to 9 million pixels, enlarged above that). The folded card seen open or standing is always saved flat |
| Lost graphics context | the card is drawn with Standard again and the status line says so; 3D can be chosen again |
| Switching renderer during a drag | the piece stays where it was by then; a half-drawn shape or stroke is dropped |

## Measured

RTX 3080, on a computer at 100 % CPU load from other work, so times are upper limits and vary.

| | Standard | 3D paper |
|---|---|---|
| Export at scale 1, example card | 0.3 to 1.0 s | 0.8 to 1.3 s |
| Export at scale 1, hard card | 0.3 to 0.4 s | 0.8 s |
| Export at scale 2 (3000 x 4200) | 2.6 s | 2.1 s |
| Viewport: first picture after a change | not measured | 21 to 54 ms |
| Viewport: finished (64 passes) | not measured | 0.3 to 0.7 s |
| First build of a card with much glue | not measured | 0.8 s; 2.5 to 3.4 s with 27 long lines (most of it is the app painting the strokes) |
| A picture while turning the tilted card | - | 18 ms, with the real mat as without it (the screen's own pace) |
| Graphics memory, card fitted / tilted | not measured | 135 / 170 MB (own estimate) |
| Peak texture memory while exporting, scale 1 / 2 | 348 / 962 MB | 536 / 1375 MB |
| Graphics memory, zoomed in | not measured | about 400 MB (own estimate) |

Switching back and forth leaves nothing behind: after three rounds Standard has the same number of textures, buffers and programs as at the start.

Plain card areas are within 3 of 255 of Standard. Dark print is slightly more saturated.

## Light

The lamps have real positions, and this renderer reads them, their falloff and the tone curve from the shared code. With main's nearer lamps, the light on a blank 127 x 178 mm card in the default style now varies by 7.0 % (3.4 % before), before the tone curve. As shown on screen that is 5.5 % (Standard: 4.0 %; the difference is the bow of the card). Without the app's evenness limit (`light.ts`) it would be 11.6 %. Real photos have 13 to 30 % (`docs/research/REALISM_GAPS.md`).

## Next

- Torn edges as two crack lines (`CutResult.front`, `team/edge-sim`): the front and back outline of the sheet, instead of today's evenly thinned edge.
- A page of thin paper that throws a lighter, tinted shadow on the next page and on the table (needs a map of its own: how each page is lit from behind, seen from the other pages), creases as geometry, and a darker corner in the reflected room for foil.
