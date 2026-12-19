# Zoom gate harness (lane N6)

Measures the gates G1 to G22 of `docs/ZOOM_TEXTURES.md` (with its amendments Z1 to Z15) against the running app, in
headless Edge, so that every later lane can be judged by numbers. Nothing here edits the app: the scripts only read it
through the dev hooks (`window.__engine`, `window.__store`) and a page-side kit (`window.__zk`, installed by `lib.mjs`).

## Run

Needs the Vite dev server on `http://localhost:5173` (`--base <url>` to change it) and `playwright-core` with Edge
(already a dev dependency). Run everything from `app/`.

```
npm run zoom:identity            # G1: compare with golden/identity-baseline.json (exit 1 on any mismatch)
npm run zoom:identity:record     # re-record the baseline (see "The identity baseline" first)
npm run zoom:all                 # every script below, one table at the end
node tests/zoom/all.mjs --quick  # a smoke run (fewer zooms and dprs)
node tests/zoom/<script>.mjs --out <dir> [--before] [--quick]
```

Common options: `--out <dir>` folder for crops and `<script>/<script>.json` (default: the system temp folder, subfolder
`gluesday-zoom`), `--before` merge the numbers into `golden/before-numbers.json` (only on the untouched tree), `--quick`
fewer cases, `--base <url>`. Each script prints one line per check, `PASS`, `FAIL` or `SKIP`, with the gate's numbers, and
exits 1 on any FAIL. `all.mjs` exits 1 only when the identity gate fails or a script crashed (`--strict`: on any FAIL),
because most rows are red on purpose until the lanes land.

The scripts retry a page load that stalls (fresh browser, up to 4 attempts), cut the Vite HMR websocket (other jobs edit
source files live; a hot reload would wipe the page mid-measurement; `--hmr` keeps it), block network writes and use
`?demo=1&ids=fixed`. Timings are wall-clock on a shared machine: repeat a red timing before believing it.

## Scripts and gates

| script | gate | measures | today |
| --- | --- | --- | --- |
| `identity.mjs` | G1 | SHA-256 of `Renderer.render` at scales 0.25, 0.354, 0.5, 0.707, 1.0; of `renderToPixels` at scale 1 (default, phone, 110 film, glow = 1); of `present()` card-interior pixels at zoom 0.334, 0.5, 1.0 (frame-edge ring kept separately), on the demo card and three probe projects (torn and burned edges; halftone and photocopy print; tape incl. duct and glue incl. hot glue) | green by definition |
| `equiv.mjs` | G2 | export side: region render against `renderToPixels` crop and region against region (other origin, apron) at S = 2, 4, 8 (`--s16`); present path against export crop at dpr 1, 1.25, 1.5, 2; the view region (`readViewRegion`) against export | green since lane W2 (one 3 LSB px at S = 16 dpr 2 on the tree edge with `--s16`) |
| `energy.mjs` | G3 | E_fine per CSS px for paper, felt, tape film, star, glue, lettering at zoom 2, 4, 8 (dpr 1) and the same magnification at dpr 2; ratio to zoom 1, viewport over export | red |
| `edges.mjs` | G4 | 10 to 90 % width of the E letter edge and the tree cut line at zoom 8 (dpr 1), dpr 2 zoom 4 and 8, the analytic card edge | red (letter, tree), card edge green |
| `seams.mjs` | G5 | export tile seams (small tiles against big tiles, brightness step at the boundaries); release-after-drag pop; paper repeat index; view-region recentre and S = 16 region overlap (lane W2); SKIP rows for table margin, glide residual | green since lane W2 |
| `shimmer.mjs` | G6, G13 | half-pixel alias index of card and desk, desk mean luma across zoom, paper mean RGB across 21 zooms, pan by 3 device px moves the texture by 3 | desk alias red, rest green |
| `perf.mjs` | G9, G22 | frame times of pan, wheel zoom and the 125-frame ladder, direct and through the store, interacting policy, GPU timer queries when offered | mostly green and noisy: a shared GPU moves p95 across the 4 ms line from run to run (best of 3 passes is taken); the drag cap at S = 0.5 is printed |
| `memory.mjs` | G10 | frame-target bytes, largest allocation, peak, `makeFrame` count during a 125-frame pan | green (the renderer's counter; the transient peak gate is 200 MB (Z5), including rapid S = 1 toggling at dpr 1 and 2, W2b D4) |
| `glide.mjs` | G14 | lane W2: a fast zoom glide (stale region within 1.09x of S), the settle (exact render within 150 + 14 ms + a frame), the canvas = the region 1:1 after the settle, a drag at zoom 4 and 8 at full S, at dpr 1 and 2 | green |
| `determinism.mjs` | G12 | identical readback hashes in fresh browsers and after `invalidate()`; grep of the new shader sources | green |
| `fractional.mjs` | Z11 | canvas bitmap size at dpr 1, 1.25, 1.5, 2; the card edge against the true pan; a pan by whole device px; the picture against a DOM selection outline at dpr 1.25 and 1.5, with a broken-snap negative control (D6) | green (a regression guard for the snapping of lane W2) |
| `desk-live.mjs` | G7 (live) | the desk in the running app (lane W1): for all six looks at zoom 0.15, 0.334, 1, 4, 8 and dpr 1, 2 a view centred on the mat and one on the bare table (a magenta-mat clone of the surface makes the answer palette-independent), the whole mat with a margin of table at 0.15, the mat edge where the spec puts it, the pan limit under the real middle-button drag and the wheel, Fit inside the limit; writes a contact sheet | green by definition of lane W1 |
| `all.mjs` | all | runs the above and prints the table | |

Not measurable before their lanes land (listed by `all.mjs`, not silently dropped): G7 desk geometry (N3 / W1), G8 side
bars (W5), G11 compile times (`compilebench.mjs` of lane N1, run by hand, not part of `all.mjs`), G15 frozen lattices (N1, N2, W3), G16 capture
parity (W6), G17 float precision (N1), G18 look on real references (a human judgement on contact sheets, real photos
labelled real), G19 default view costs nothing, G20 piece detail tiles (W4), G21 (Z2) detail stops at the cut edge.

## The identity baseline (G1)

`golden/identity-baseline.json` was recorded twice in fresh browsers (identical) on the tree before any zoom lane edited a
shader or the renderer. It is only valid on the GPU recorded inside it (a warning says so otherwise). Rules:

* Every lane that touches `app/src/render`, `engine` or a shader runs `npm run zoom:identity` before it is done. A
  mismatch is a regression, not a re-record.
* Lane W1 split the present into the world pass (render-desk) and the card composite. The desk under the frame-edge ring is a new
  desk by design, so the ring can no longer be compared with the baseline's bytes: the check now draws the same view as the world
  pass alone (D) and as the card composite alone over a black and a white clear (Cb, Cw; `Renderer.debugFlags.presentParts`), recovers
  the coverage from them (the canvas has no alpha) and requires `P = Cb + D x (1 - a)` per ring pixel, within `--edge-tol` LSB (0 on
  the GPU of the baseline; the design allows 1). Every interior pixel and every `render` / `renderToPixels` hash stays at 0.
* `--record` is for the rare, deliberate change of the default look (the lead decides); it refuses to write unless two
  fresh runs agree, and says whether the new file differs from the old.

`golden/before-numbers.json` holds the BEFORE numbers of every other gate, written by the scripts with `--before` on the
same tree; the build lanes quote them when they turn a row green.

## Hooks the later lanes must provide

Both W2 hooks below exist since lane W2 (`engine.readViewRegion()`, `renderer.gpuAccounting()` / `gpuAccountingReset()`;
`engine.lastResult` of a view frame also carries `mode: 'view'`, `region`, `exact`, `draft` and `devOrigin`).

**W2, the view region renderer** (`equiv.mjs`, `seams.mjs`, `fractional.mjs`, G14): when the view is drawn from a region
frame at scale S above 1, expose in dev builds

```
window.__engine.readViewRegion()   // or window.__gluesdayDiag.viewRegion()
  -> null while the whole-frame path drew the last frame, else
     { S, tileX, tileY, width, height, data }
       S = zoom x dpr exactly; data = RGBA8, row 0 = the TOP row of the region (as renderToPixels returns), covering frame
       pixels [tileX, tileX + width) x [tileY, tileY + height) at scale S, read from the view frame before the desk is composed
```

`equiv.mjs` then compares the on-screen crop (from `alignedView`, which puts a frame pixel under an integer device pixel)
with `__zk.exportRegion` of the same frame rectangle: mean <= 0.01, max <= 2 LSB, 0 px over 2 LSB.

**W2, the GPU accounting counter** (`memory.mjs`, G10, amendment Z5):

```
window.__gluesdayDiag.gpuAccounting()   // or window.__engine.renderer.gpuAccounting()
  -> { steadyBytes, peakBytes, maxSingleBytes, makeFrameCalls, byKind? }
window.__gluesdayDiag.gpuAccountingReset()   // or renderer.gpuAccountingReset(): restart the peak, the maximum and the count
```

`steadyBytes` is what `makeFrame`, the `lin` target, the glow pyramid and `cread` hold now. Without the hook the script
estimates the frame targets from the renderer's frame list (w x h x 28 B, +8 B with `cread`) and counts texture
allocations through a wrapper around the GL calls (`window.__zk.mem`).

## Writing a new gate script

`lib.mjs` exports the harness: `withDemo({ width, height, dpr, setup }, async ({ page }) => ...)` (launch, open the demo,
retry), `reporter(name)` (`check`, `info`, `skip`, `done(extra, beforeNumbers)`), `setView`, `alignedView` (a frame pixel
under an integer device pixel, for viewport against export crops), `grab` (a device-px rectangle of the viewport canvas),
`exportCrop` (one export tile at any scale, as an image), `SPOTS` (measurement spots of the demo card: paper, felt, tape,
star, glue, lettering, the tree cut edge, the torn tape end) and `assertSpots` (checks them with `hitTest`). `img.mjs`
holds the dependency-free image maths (PNG codec, Gaussian, band energies, edge profiles, diff statistics). The page kit
is `window.__zk`: `exportRegion`, `mem`, `memReset`, `sync`, `layout`, `frames`, `env`.

The demo card the spots belong to: 1500 x 2100 canvas px at 300 dpi, layers l0 moon, l1 star, l2 glue, l3 tree, l4
bauble, l5 tape, l6 text (`?demo=1&ids=fixed`).

**W2b (D1, D3, D4, D6)**: `equiv.mjs --full-only` runs the FULL-viewport rows (the edge band included; S 4 and 16, dpr 1 and 2, tape end; a depth-of-field row with a piece outside the viewport) with `Renderer.debugFlags.viewMarginMax = 0` (no pan slack: the band is exactly the reach) and a negative control (`viewReach0`, the plan before the reach floor) that must be red. The criterion is equality up to the float floor (isolated pixels, density bound, no 16 x 16 block above 3 pixels), because two exports of different origin already differ by isolated pixels on the torn tape end (Z18 (e)). `perf.mjs` adds the owner display to G22 (W2c: the REAL windows, see below); its dpr 2 store rows gate at 8 ms. `memory.mjs` has the rapid-toggling rows. `fractional.mjs` has the overlay rows (`debugFlags.viewSnapOffset` is the negative control).

**W2c (D1, D3)**: the owner's real display is 2560 x 1440, but the app's CANVAS is the window minus its panels (396 x 111 css px): a 2560 x 1440 browser viewport at dpr 1 gives a 2164 x 1329 canvas, a 1707 x 960 viewport at dpr 1.5 a 1967 x 1274 one. W2b's owner rows used a 2956 x 1551 page (a 2560 x 1440 canvas, bigger than the real one) and passed vacuously. `perf.mjs` now runs the REAL windows (`--owner-only` skips the rest): a 130-frame store pan of +-150 css px at zoom 2, 4 and 8, at most 2 scene renders and p95 <= 4 ms; the legacy 2956 x 1551 rows stay, and a NEGATIVE CONTROL per window (`Renderer.debugFlags.viewPanDraftOff`: no pan draft) must be red at zoom 8. `equiv.mjs` adds the tape-over-a-raised-piece rows (`--tape-only` runs just those): the torn tape end over the tree at 3 % / 5 % and 97 % / 95 % of the viewport (36 to 60 px from the edge at dpr 2, S 16), no pan slack, "tent only" (Edge shadow 0) and default scenes, dpr 2 S 16 and dpr 1 S 4; the negative control `debugFlags.viewReachShort = 0` (the scene-stage reach cut to nothing, the plan before W2c) must turn the dpr 2 S 16 bottom-right row red (8581 px over 2 LSB, a 256-px dense block). Because the reach grew, each full-viewport row now names a page small enough for the exact plan (S 16 and the S 8 DOF row need a 408 x 578 to 504 x 409 canvas); a row whose region scale is below S fails. `all.mjs` runs `memory.mjs` a second time at dpr 2 with its own out folder (`<out>/dpr2/memory/`, table row `memory-dpr2`).