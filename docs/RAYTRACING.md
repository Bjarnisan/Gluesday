# Ray tracing the card

Can Gluesday render the card with ray tracing, what does it bring, and what does it cost? Measured 21-22 December 2026 on the
development PC (Windows 11, RTX 3080 10 GB, Ryzen 5 3600), while other programs used the same graphics card: times vary by
about 1.5x between runs.

## Answer

**Yes, in the browser, with nothing to install.** "Ray traced" is a third choice in the render mode switch, beside Standard and
3D paper. It is our own path tracer in WebGPU compute shaders (`app/src/raytrace/`).

- First traced picture about 1 s after an edit, finished about 2.5-3 s after it (demo card, 1.1 million pixel view).
- A 1500 x 2100 px export at 256 samples takes about 6 s. Noise is then below one step of 255.
- As fast as the two professional tracers we tried on the RTX hardware, and the same picture within 0.3 % (Mitsuba 3).

**Use it for:** looking at the finished card, exports, and as the reference when tuning the two fast renderers.
**Not as the default yet:** glue, glitter and some print effects are missing (see "What is missing").

## Options compared

| Option | Runs in | Licence | Install | Hardware ray tracing | Thin paper that lets light through | Verdict |
|---|---|---|---|---|---|---|
| **Own WebGPU tracer** | browser | ours | 62 kB of script | no (browsers do not offer it) | yes, built for it | **Chosen** |
| three-gpu-pathtracer 0.0.31 | browser, WebGPU only | MIT | three, three-mesh-bvh | no | glass-like thin walls and solid subsurface; we found no diffuse thin sheet | Not measured. Its own README calls the WebGPU version not yet stable |
| Mitsuba 3.9.1 | Python | BSD | 213 MB (43 MB download) | yes, OptiX | with a small material of our own | Best reference tool for developers |
| Blender Cycles (bpy 5.3.1) | Python 3.13 only | GPL-3.0 | 820 MB (340 MB download) | yes, OptiX | translucent mix, close to ours | Works, not worth its cost |

WebGPU has no ray tracing in its standard. The request (gpuweb issue 535) is open, and two proposals from October 2026 are still
under discussion. If they are accepted, the tracer's own search tree could be replaced by the hardware's, with the rest kept.

All four work offline. None is a spectral render here: Mitsuba can do that, but the app's colours are sRGB to begin with.

## Measurements

Same hand-made scene everywhere (86,000 triangles: curled page, tissue, stacked card, letters), 1500 x 2100 px. Noise = RMS
difference from that program's own 1024-sample picture, in steps of 255. "Filtered" = with a denoiser.

| Samples | Own tracer: time | noise | filtered | Mitsuba: time | noise | filtered | Cycles: time | noise | filtered (OptiX) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | 0.11 s | 20.4 | 20.4 | - | - | - | 0.54 s | 48.4 | 3.46 |
| 4 | 0.18 s | 7.3 | 2.5 | - | - | - | 1.2 s | 12.0 | 1.75 |
| 16 | 0.5-0.9 s | 3.3 | 1.3 | 1.3 s | 7.6 | 5.3 | 2.7 s | 4.4 | 0.97 |
| 64 | 1.6 s | 1.5 | 0.9 | 2.7 s | 3.7 | 2.8 | 4.5 s | 1.9 | 0.69 |
| 256 | 6-9 s | 0.75 | 0.7 | 10 s | 1.7 | 1.3 | 13.7 s | 1.0 | 0.55 |
| 1024 | 27-37 s | - | - | 41 s | - | - | 79 s | - | - |

- **Recognisable** at 4 samples, **clean to the eye** at 64 filtered, **finished** at 256.
- The numbers compare whole programs, not only ray speed: Cycles' times include writing the picture file, and each program mixes
  its samples differently.
- **Start-up:** own tracer about 2.5-3 s on first use (paper textures 1.2 s, shaders 1.4 s), then nothing. Mitsuba 1.3-6 s to
  import plus 1.5 s per scene. Cycles 16 s to import, 1.8 s per scene, 7.7 s for its first picture.
- **Intel's denoiser** in Cycles added about 22 s per picture and was no better than OptiX's.
- **Graphics memory, own tracer:** demo card 71 MB for the scene and 55 MB for the view; a 1500 x 2100 picture needs 151 MB plus
  101 MB while filtering. Peak memory of Mitsuba and Cycles was not measured.

### In the app (demo card, 27,000 triangles)

| Step | Time |
|---|---|
| Card to 3D sheets (`three/scene3d`) | 120-370 ms |
| Converting for the tracer | 30-110 ms |
| Search tree and upload | 180-490 ms |
| First traced picture after an edit | 0.9-1.0 s (of which 0.22 s waits for the next edit) |
| First traced picture after a zoom (sheets are kept) | 0.4 s |
| Finished (256 samples) after an edit | 2.4-2.8 s |
| First traced picture after choosing the mode | 4-5.5 s |

### Is it right?

Our picture and Mitsuba's, both at 1024 samples: mean brightness 0.6063 and 0.6036, median difference per 30 x 30 px block
0.31 %. The largest differences (about 5 %) are at the thin lines where two sheets meet. Against Cycles the median is 0.57 %; its paper
material is a close stand-in, not the same formula. This checks the hand-made scene and the basic paper, not the fibre detail
added later.

## What looks better, honestly

Same card, light from low on the left, pieces glued loosely. Compared with real photos (`references/`,
22 foam-raised card with mats and cut-outs, 16 stacked prints in hard sun).

**Clearly better than Standard**
- **Shadows belong to the paper.** Standard draws one shadow copy of a piece, shifted by one distance. It floats beside flat parts
  and is too short at lifted corners. Traced shadows start as a thin dark line where the paper is glued and grow wider and softer
  where it lifts, as in the photos. This is the biggest single gain.
- Pieces shade each other and the light bounces between them, without tuning.
- Tape and tissue let the real thing below show through, darker where they lie on dark paper.
- The card can be tilted, with the same light.

**About the same**
- A flat, well-glued card in soft window light. There is little shadow to improve, and most people would not see the difference.

**Worse today, because the scene lacks it, not because of ray tracing**
- Standard's surfaces are richer: print mottle, wrinkles from wet glue, crepe texture and torn ends of tape, visible fibres in
  coloured paper. The traced card looks cleaner and slightly plastic beside it at 1:1.
- Curved thin paper can show small flat facets close up (the scene's triangles are about 1 mm).

## What ray tracing cannot fix

- Wrong shapes: cut lines, tears, curls and glue ridges come from the geometry. More detail there helps every 3D mode.
- Paper colour and texture: these come from the material's numbers, not from the light.
- The camera look (film, scanner, phone) is a separate step afterwards. It already works on traced pictures.

## What is missing in the mode

- **Glue, glue smears and glitter** are not drawn. The app paints them with its own passes, and the shared 3D scene only marks
  where they are. A card that depends on them should be exported in Standard.
- Halftone and newsprint dots, photocopy toner, edge fibres and the thin back-print ghost.
- Tape has straight ends and no crepe or folds. Clear tape looks frosted, because the paper model scatters all light.
- Coated paper has one highlight lobe instead of two.
- The table is Standard's own picture of it, laid flat: it receives shadows but has no relief.
- Views over 4.5 million pixels are traced smaller and scaled up. Exports are always full size.

## How it works

- `mode.ts` tells the switch whether WebGPU is there, and why not if it is missing. `RayRenderer.ts` extends the standard Renderer:
  Standard's picture shows at once, and the traced one replaces it as it improves. An edit starts it again, a zoom reuses the
  sheets. An export that cannot be traced fails with a message; it never silently becomes a Standard picture.
- `fromScene3d.ts` turns the shared 3D scene into the tracer's. `paper.ts` takes the 3D paper mode's own numbers and textures.
- `tracer.ts` and `shaders.ts` trace in short slices (about 28 ms), so the page stays usable. The random numbers are seeded: the
  same card gives the same picture on the same machine.
- Checks: `scripts/raytrace-modes.mjs` drives the switch like a user, `scripts/raytrace-app.mjs` renders and exports the app's
  card, `scripts/raytrace-lab.mjs` measures speed and noise, `scripts/raytrace/mitsuba_render.py` renders the same scene in Mitsuba.

### Paper is thinner than usual ray tracing expects

Tracers usually start a bounced ray slightly above the surface, so it does not hit that surface again. Sheets of 0.1 mm that touch
make this fail: the ray may start on the far side of the neighbour, and light leaks in. Starting with no offset left visibly more
noise (2.2 against 1.5 steps after filtering).

We do the reverse. Every face counts only from outside, and a bounced ray starts 0.015 mm **inside** its own sheet. It cannot hit its
own face, but still meets a neighbour that touches or dips in slightly. This also removed the hard shadow edge that coarse curved
meshes usually show. A depth of 0.05 mm made contact shadows of thin sheets too wide; 0.015 and 0.004 mm are nearly equal
(0.31 % and 0.30 % from Mitsuba), and 0.015 tolerates more overlap. No leaks were seen on the demo card.

## If we want a Python tracer as well

**Mitsuba, for developers.** `pip install mitsuba numpy pillow` in a separate environment, never in the app's `backend\.venv`. It
works with the app's Python 3.12. The CPU variant also needs LLVM, which is not on this machine; the graphics card variant needs
an NVIDIA card. Its licence allows shipping.

**Cycles, not recommended.**
- *Licence.* The `bpy` package is GPL-3.0. Shipping it with Gluesday, or shipping our own script that imports it, would put that
  combined work under the GPL: source available, same licence, for everyone who gets it. The public repo makes the source part easy,
  but the licence choice for the combined part would no longer be ours. Calling a Blender the user installed themselves, as a separate
  program with files in and out, is generally treated as separate works. This is a developer's reading, not legal advice.
  For this reason the Cycles test script is not in the repo.
- *Second Python.* `bpy` 5.3.1 needs exactly Python 3.13, and the app uses 3.12. It would need a second interpreter (38 MB) and
  environment (782 MB), its own update path, and a separate process with a 16 s start.
- *Gain.* None that we could see over the browser tracer.

## Recommendation

1. **Keep "Ray traced" in the switch** for viewing and exporting finished cards, labelled as slower.
2. **Use it to tune the fast renderers.** Standard's shadow offset is the first thing to compare: fixing how it follows lift would
   bring much of the gain to the live view.
3. **Do not build a Python route.** Keep the Mitsuba script as a cross-check.

| Next step | Effort | Why |
|---|---|---|
| Lay the app's own glue and glitter painting over the traced picture | medium | removes the main reason not to export with it |
| Torn tape ends, crepe and wrinkles in `scene3d` | medium | helps both 3D modes |
| Ink mottle and halftone in the shader (3D paper has the formulas) | small | closes most of the surface gap |
| Finer triangles where paper bends | small | removes the facets |

**Risks**
- WebGPU is needed. Current Edge and Chrome on Windows have it; Firefox, Safari and other graphics cards were not tested. The mode
  says so when it cannot run.
- A slow graphics card has only been guarded against (short slices), not tried.
- The mode extends Standard's `Renderer`, so large changes there can break it. `scripts/raytrace-modes.mjs` is the quick check.
