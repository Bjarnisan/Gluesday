### 7.5 The Render tab

The right panel has five tabs: Layers, Style, **Render**, Assets and Refs (`app/src/ui/panels/RightPanel.tsx`). The
Render tab (`app/src/ui/panels/scene/ScenePanel.tsx`) is where the card is photographed. Its sections:

- **Presets**, and "Style's scene" to reset everything to the style;
- **Lights**: the LightPad (`LightPad.tsx`: the lights seen from above, drag a puck to move a light; keyboard
  accessible), the light list and editor (`KelvinSlider.tsx` for colour temperature) and evenness;
- **Room** (with the photographer for hand-held captures);
- **Mood** (grade, exposure and the one white-balance control);
- **Camera**: the look gallery (`CaptureGallery.tsx`, thumbnails from `app/public/capture-thumbs/`), the controls of
  the current look (`CaptureControls.tsx`) and the table. The section is described as data in `captureUi.ts`
  (unit-tested: control budget, tooltips, undo labels, generic names only); `captureCaps.ts` hides every tile and
  control the renderer does not ship;
- **Paper**: paper texture (0 to 2, 1 = calibrated on real paper) and handling marks.

Each section shows when it differs from the style's scene and can go back to it. All edits go through
`app/src/ui/panels/scene/sceneOps.ts`: presets, resets, add / remove / duplicate / make-main and toggles are one undo
step each; a LightPad drag is one step; sliders coalesce per light and field. The first edit of a card without a rig
creates the rig in that same step. Opening the tab starts compiling the idle capture programs.

### 7.5b The candle behind the card, windows and secrets

What is kept (`model/candle.ts`): `Project.candle` (`v`, `on`, `light`), `ShapeLayer.window` (`v`, `tissue`: a colour, or null for an open hole) and `behind` on a piece glued behind the card. A card without any of them has none of the keys.

- `Engine.renderInput` takes windows and secrets out of `layers` and hands them over as `RenderInput.candle`. The three renderers therefore draw the card as always, and `Renderer.sceneAndCandle` draws the light and the holes over the result (`candle/pass.ts`, loaded on first use). Without a candle, a window or a secret the field is absent and nothing extra runs.
- How much light a sheet lets through is one table for all three renderers, the foam pads and the candle: `sheetTransmittance` in `model/papers.ts`. `model/transmission.ts` adds what only a light behind needs (colour, clouds, tape, glue).
- The night camera (`nightExposure`) exposes up to 2.5 times longer for a card that lets little light through (`cardThrough`). Bright parts keep their exposure.
- Glue is drawn from its own stroke maps (`glue/strokes.ts`), so brush marks and ridges show. The tissue behind a window (`candle/tissue.ts`) is the hole made 5 to 10 mm larger and cut with the scissors code at the card's skill.
- The flame (`candle/flame.ts`) is a calm 12 s loop at 15 frames a second. A flicker repeats only the last pass. It stops in a hidden tab, for reduced motion, during a drag and after 60 s without input.
- "Look behind the card" (`ui.behindView`) shows the front as a ghost and the secrets on top, not mirrored. Picking follows it (`inView`).
- Print copies (`export/choices.ts`) put the candle out and set `print`: windows are white with a cut line. `candle/film.ts` makes the film of one loop; the send dialog offers it while the candle is lit. The other films and the card in fifty years are photographed under a lamp, with the candle out (`candleOut`).
- A crumpled card: `filter()` multiplies the card's own creases (`CreasePass.sheet`) into the light: each facet by its angle to the flame, darker along the folds, lighter where the print cracked. While the card is being crumpled the lamp is on and the candle put aside (`ui.byLamp`, `candleOut`), so no glow is left on the empty desk.
- Parts that move (`mech/art.ts`) are photographed by candlelight too. Windows and secrets are in every one of those pictures and never count as a piece on or over a moving part.
- Not covered: the tilted view and the folded card standing open show neither candle nor windows; glitter does not block the light.

### 7.6 Zoom and texture classes

How each class of texture reaches the screen at a zoom (the full per-class table of sizes in mm, footprint fades and
float strategy, RND-141, comes with the detail lanes of `docs/ZOOM_TEXTURES.md`):

| Range | Path | What a texture class shows |
|---|---|---|
| S = zoom x dpr <= 1 | whole frame at a 1/4-octave scale, mipmapped (7.4) | each class at the frame's scale, minified; byte-identical to before lane W2 (G1) |
| S > 1 | the view frame at S exactly (7.4, lane W2) | each class as the export at scale S draws it: paper tooth, fibres, print screens, cut and torn edges, tape, glue, lettering and the capture (grain, glare, lens) are evaluated per device pixel, so edges stay about one device pixel wide at every zoom and the view equals the export crop (G2) |
| desk (mat and table) | `render-desk`, per device pixel from mm (lane W1) | analytic at every zoom; drawn at the true pan |

Design notes: one rule serves all classes. Nothing is magnified from a lower-resolution frame above S = 1 (except a
glide draft, within 1.09 x, and the S_eff fallback when the window exceeds the budget), so a class gains visible detail
exactly when its shader has detail at that scale; the detail lanes add the finer octaves, the view frame does not
need to change for them.

---

### Fire (the match, and "Burn the edges")

The user holds a match over their own card (Edit menu or a right-click on the card: `burn/session.ts`, which is all of
it that ships at start-up). `burn/BurnLayer.tsx` lies over the viewport while the match is out.

- **What burns** is stored per thing, in its own coordinates (`model/burn.ts`, a small versioned map of scorch, gone
  and melt): `Project.burn` for the card, `LayerBase.burn` for a layer. So a burn moves with its piece. What fire
  took is ash: it makes no scraps on the desk (`desk/session.ts` burntAway).
- **How it looks afterwards**: `build/burnPiece.ts` turns holes into the piece's real outline (every renderer, the
  export, the print and hit testing see them) and browns and curls the surface; `render/burnCard.ts` does the card.
  Glue and glitter are drawn by their own passes, which read the card's burn as a small texture (`burn/charTex.ts`):
  hot glue browns and bubbles, glitter stays and blackens. A hole shows the cutting mat, or the table when the table is
  shown, in all three renderers; a card that opens shows the inside page (`burn/underPage.ts`, Standard renderer only)
  and gets the mirrored burn on the other face of the sheet.
- **While it burns**: `burn/sim.ts` (grid, pure) holds up to four stacked levels, each of the real paper's kind and
  thickness (`burn/grid.ts`); `burn/view.ts` draws the card from one picture per level, so a hole shows what really is
  underneath. The flame never flashes; with reduced motion it stands still.
- **Nothing waits after a press**: the pictures and the grid are made once, when the match is taken (about 1 s), and the
  fire goes on in the same grid. The builder rebuilds the card behind the live view, which leaves when the real picture
  is ready. Undo and redo put the grid back from memory (one snapshot per project the match has seen).
- **One press = one undo step**, written when the fire is out. Escape or Ctrl+Z while it burns leaves nothing.
- **Skill is the hand** (`burn/hand.ts`): shake, lag, how long it holds on, how far the fire gets from the flame.
  God-like burns exactly where it points.
- The fire goes out by itself when 42 % of the card shows as a hole (counted where the picture cuts it, `HOLE_F`);
  "Burn the edges" keeps to the same limit. In a development build `window.gluesdayBurnSpeed` runs the fire that many
  times faster (to try the stop).
- **With other things**: creases are left out where the card is gone (`render/shaders/crease.ts`), and the ball of
  "Crumple the card" is see-through there (`crumple/show/holes.ts`). By candlelight a hole is as open as a window
  without tissue and brown paper lets less through (`candle/pass.ts`). A moving part takes its holes with it
  (`mech/burnt.ts`); one whose pin, fold or pocket edge is gone stands still, and a pin or button with no paper round it
  drops off (`burn/grid.ts`). The status line says which part stopped and why (`mech/stopped.ts`); the screen, the
  cut-out kit and "A card they can move" all read the card with `resolveMechanisms`, so they agree.
- **What hangs on nothing** comes off when the fire is out (`Sim.crumble`): charred slivers under about 3.5 mm crumble,
  and a scrap cut loose all round (less than an eighth of the card) falls away. The whole stack counts as one, so a
  scrap something is glued across stays. This can take the hole a little past the 42 %.
- Glue smeared out beyond a piece's outline goes where what it lies on goes. The card's map is one cell wider than the
  card all round, so that no thread of paper is left along its edge.
