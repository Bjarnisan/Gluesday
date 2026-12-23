# Faster tests

What made the full test run slow, what was changed, and what was tried and left out. Measured on an 18-core Windows ARM64
machine with native ARM64 Node, `vitest run --testTimeout=400000 --hookTimeout=300000`, 18 workers, nothing else running
unless said otherwise.

## Result

| | before (main b45ceebc) | after |
|---|---|---|
| wall time, full run | about 121 s | about 78 s (after the glitter change; the two test changes come on top) |
| sum of the time of every file | 1224 s | 925 s (after the glitter change) |
| tests | 6174 passed, 37 skipped | 6174 passed, 37 skipped |

The full names of all tests and their outcomes are the same before and after (compared from `--reporter=json`). No limit,
timeout, case count or reference picture changed.

Seconds per file, the slowest before, against after the glitter change:

| file | before | after |
|---|---|---|
| glitter/\_\_tests\_\_/sim.test.ts | 120 | 44 |
| ui/pages/card3d/\_\_tests\_\_/leafShape.test.ts | 55 | 56, then 14 alone after its own change |
| cut/\_\_tests\_\_/hinge.test.ts | 50 | 39 |
| cut/\_\_tests\_\_/tools.test.ts | 46 | 27 |
| craftbox/\_\_tests\_\_/craftbox.test.ts | 44 | 52 |
| glitter/\_\_tests\_\_/patchy.test.ts | 33 | 12 |
| glitter/\_\_tests\_\_/blowDirection.test.ts | 32 | 10 |
| popup/\_\_tests\_\_/popup.test.ts | 32 | 29, then 2 alone after its own change |
| all of src/glitter | 259 | 104 |

Files that were not changed move by a few seconds between runs because of where they land among the workers.

## The three changes

1. **Glitter blow: local names for the helpers called per flake** (`glitter/sim2/blow2.ts`, `det.ts`, `wind.ts`,
   `surfaces.ts`, `breath.ts`). Under vitest every imported name is reached through a getter on the module object
   (vite's SSR transform), and V8 then does not inline the small helpers that run once per flake. Taking local names
   once at module level (`import * as ns` and `const { a, b } = ns`) gives the test runner the same speed the app
   already had. In the app bundle and in plain Node it changes nothing: the bytes of 71 recorded blows are identical,
   the worst blow in the production bundle is unchanged (three runs of old against new), and `gates.mjs` still holds
   every gate.
2. **3D card test** (`leafShape.test.ts`, "in a photo: nothing goes through the table"): four `expect` calls per point
   became the least and most of each axis, checked once per kind and pose against the same limits. About 40% of the
   file's time was in the assertion library. 45 s → 14 s alone; a deliberately tightened limit still fails.
3. **Pop-up test** (`popup.test.ts`, the shared `check`): the same, for the corners of the shut card and every degree
   of opening. 21 s → 2 s alone; three deliberately tightened limits (width, opening angle, flatness) each still fail.

`Math.min`/`Math.max` keep a NaN, so a NaN still fails these checks as it did before.

## Tried and left out: loading tests without vite

Vitest 5 can load test files with Node's own loader (`experimental.viteModuleRunner: false`). A trial with a small
resolve-and-strip-types hook ran every test natively where it could:

- 270 of 464 test files cannot load that way: TypeScript parameter properties (`geometry/noise.ts`, `render/glkit.ts`,
  `assets/cleanImage.ts`, `engine/Engine.ts`, …), `import.meta.env` and `import.meta.glob` need vite.
- Before the glitter change, native loading made the glitter tests about 2.8 times faster. All of that was the import
  getters. After the change, src/glitter, model, puppet and glue took 27 s through vite against 28 s natively, and
  the 58 files that load both ways summed to 125 s against 135 s.

So a second, native test project would add a config file and a loader hook for no gain, and no `vitest.config.ts`
was added. If the slow files ever grow again, look first for imports used in hot loops (the getter cost) and for
`expect` inside loops over many points.

## Where the time is now

With 18 workers the run cannot be shorter than the slowest file, and it is not much longer than the sum divided by
the workers (925 s / 18 ≈ 51 s). The slowest files left are craftbox (per-pixel sprite work in the "coarse first look"
cotton cases), glitter `sim.test.ts` (retention), the cut tests (`cut/net.ts` and `geometry/edt.ts`, the program itself,
not the test), adversarial history storage and the ray-traced shapes.
