# Sliders: direction, and the button that shows its own effect

Ledger: UI-96 (direction), UI-97 (the button shows the effect), UI-98 (every slider declares one). Source: the owner's
message of 18 Dec: "I was wrong about the direction for the sliders. They need to match what the title says. It would
also be great if the effect the slider controls is applied to the slider button itself as it's moved."

The mechanism was designed and prototyped in headless Edge (contact sheets in all six app looks, a real drag, keyboard
and focus checks, a frame-cost measurement) before anything was built.

## 1. Direction

- The right end of every slider means MORE of what its title names. Wonkiness right = wonkier, Roughness right =
  rougher, Wrinkles right = more crumpled, Mess right = messier, Lifted edges right = more lifted, Handling marks
  right = more handled, Age right = older, Dot size right = bigger dots. The thumb sits at the stored amount, the shown
  number is that amount, the spoken value is the same, and the end labels read low to high of the title.
- A title may name the good end and the model may store the inverse. Then the slider shows `1 - stored`, and the
  title decides what right means: **Evenness** (stored unevenness), **JPEG quality** (stored blockiness), **Depth of
  field** (right = more depth, stored blur), **Colour sensitivity** (right = more sensitive, stored authenticity).
  These four are the only sliders allowed a mirrored value; the list is one array in the test that scans for `1 -`.
- **Dot size** shows the dot pitch in millimetres (25.4 divided by the lines per inch), so right = a bigger dot and the
  number is a size: ends "Fine dots" to "Big dots". The model keeps `halftoneLpi`.
- **Colour match** (the wand tolerance) has no natural direction in its title, so it becomes **Colour range**: ends
  "Exact" to "Similar colours". This is the one rename; it is an open question for the owner (non-blocking).
- Names stay otherwise (Wonkiness stays Wonkiness). Skill-type sliders already read left to right as less to more
  skilled, and their titles name the skill.

## 2. The button (knob)

**Mechanism.** The native `<input type="range">` stays on top and keeps all pointer, touch, keyboard and screen-reader
behaviour; only its thumb paint becomes transparent (still 22 by 22). An `aria-hidden` `.pk-knob` span placed after
the input is positioned by `--pct` with the same maths as `.pk-range-fill`, `pointer-events: none`, and draws a 22 px
paper chip with a gold brad that wears the effect. Hover, active and the focus ring come from sibling selectors on the
input (`input:hover ~ .pk-knob`), so the knob must come after the input in the DOM. The focus ring is a separate
upright round layer, so a torn, tilted or curled chip never clips it.

**Structure.** `.pk-knob[data-fx=kind][data-m=mode] > .pk-knob-ring + .pk-knob-body > i.core, i.face, i.over, i.brad`.
The brad is always painted last. The shadow is on the body.

**Driving the effect.** Every rule reads `--v` (declared on `.pk-range` as `var(--pct)`, with an eased `--e`). Shapes
that deform are `polygon()` strings of `calc()` points generated once per registry key (cached) and set as inline
custom properties on `.pk-range`, like the existing `--strip-clip`. No JavaScript runs per frame; the Slider already sets
`--pct` on every change. No new images; the grain uses an inline SVG data URI. Less motion removes only the hover
transition; no effect is animated.

**Kinds (18):** tilt, ragged, cut, crumple, curl, smear, age, tint, bright, blur, glow, shadow, grain, halftone, size,
thick, gloss, vignette. Each has modes. About 40 slider meanings map onto them, for example Wonkiness is a tilted
ransom-note tile with a crooked second tile and a drifting brad, Roughness a torn outline with a pale fibre rim, Skill
a clumsy polygon with a dashed pencil circle that becomes a perfect circle, Wrinkles a creased faceted chip, Mess a glue
puddle, Lifted edges a curling corner with an underside, Age yellowing with foxing, Warmth and Colour the light's colour
(the knob samples the track gradient through `--k-track`).

**Registry.** `app/src/ui/kit/thumbFx.ts` holds `THUMB_KINDS`, `THUMB_FX` (a record keyed by meaning, such as
`wonkiness`, `skill`, `glueAmount`) and `thumbFxProps(key)`. `Slider` gets a REQUIRED prop `fx: ThumbFxKey`, and writes
`data-fx-key` on `.pk-slider`. The same meaning looks the same everywhere (Skill in the Cut section, the cutting mat and
the skill mixer, with a drawing of its own for each task: gluing, lettering, writing, tearing, folding and so on are modes
of the kind `cut`, clumsy at the left end and perfect at the right; Brush size in the toolbar and the mat). A new slider writes `fx="wrinkles"`; if nothing fits it adds a
row to `THUMB_FX` reusing a kind and mode, and a brand-new look adds a kind, its rules in `thumbFx.css` and a gallery
row. The capture sliders get an `fx` field on `SliderCtl`, set in the `slider()` helper from a table keyed by
`block.field`.

**Tests (no DOM, vitest node).** (1) TypeScript: `fx` is required. (2) Every registry key's kind is in `THUMB_KINDS`,
every kind is used, and every kind and mode appears in `thumbFx.css`. (3) Every polygon string is balanced and uses
`--v` or `--e`, no NaN. (4) `renderToStaticMarkup(<Slider fx="skill"/>)` has the knob after a single input, with
`aria-hidden`. (5) A source scan walks `app/src/ui/**/*.tsx` (skipping tests and `dev/`) and fails any `<Slider` without
a valid `fx`, and any `1 -` slider value outside the four mirrored sliders.

## 3. Decisions on the design's open questions

1. **Hit box**: unchanged (the whole 24 px bar is clickable, the thumb is 22 px). The 44 px rule is for buttons.
2. **Chip contrast** against the paper is unchanged (it was already low on its own, helped by the shadow and the
   dark-rimmed brad; the effects keep both). No outline is added; the owner likes the paper look.
3. **Overflow**: a knob effect may paint up to about 7 px outside its box (size, smear, ring, glow); it never blocks the
   pointer (`pointer-events: none`) and no panel clips it.
4. **One pass**: `fx` and the direction fixes are applied at all call sites together (about 87 sliders: 48 `<Slider>`
   tags plus 42 capture sliders, which come from one definition list).
5. **Dev and test fixtures also pass `fx`** (a required prop), so the section baseline (`level/__tests__/sectionBaseline.json`,
   which embeds Slider markup) is re-recorded once and the diff reviewed.
6. **Neutral points** (Rotation 0, Margin 0, Letter spacing 0, Exposure 0 EV, Warmth 0, Reflections 1.0, Paper texture
   1.0): the effect follows the normalised position of the knob (Exposure at 0 EV is mid brightness, Rotation 0 is an
   upright tick). Where the neutral position matters the registry mode handles it.
7. **Camera white balance** knob shows the light's colour (the painted track colour), not the compensating hue.
8. **Warmth** needs one small refactor in `scene.css`: `.sc-grad` declares `--k-track` and the strip uses it.
9. `app/src/ui/panels/LightDial.tsx` has no importer (dead code); it is left alone.

## 4. Gates

- Hit box and layout unchanged: every slider rect and input rect identical before and after (0 differences), the
  panel scroll height unchanged.
- Drag cost: about 1.3 ms more main-thread time per frame for the one knob being dragged, 60 fps; measured again after
  the build.
- Focus ring visible and upright on every effect; keyboard (arrows, Home, End, PageUp, PageDown), click on the track
  and a real drag all still work; forced colours show a 1 px edge and a 3 px focus outline.
- Screenshots of every effect at min, middle and max in all six looks, looked at.
- tsc, the whole vitest suite, `node tests/diag/crash.mjs`, `tests/project/roundtrip.mjs`, `tests/ui/level.mjs`.

## 5. Known limits

- Firefox: only the transparent `::-moz-range-thumb` at 22 by 22 is set; the position maths is untested there (the app
  runs in Edge or Chromium).
- Style recalculation costs 0.3 to 1 ms per dragged knob (Lifted edges, Roughness and Thickness are the highest). Do not
  animate dozens of knobs at once (a preset that sets every Render slider should skip knob transitions).
- Exposure and Room light at their minimum on a dark look are dark chips whose outline relies on the pale inset rim
  and the shadow.
- Forced colours were emulated, not run on real Windows High Contrast.
