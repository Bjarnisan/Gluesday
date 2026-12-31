/**
 * What the knob of a Slider shows. Every slider says what it controls with a key of THUMB_FX (`<Slider fx="wonkiness" />`);
 * the key names the MEANING (so Skill looks the same in the Cut section, in the cutting mat and in the skill mixer), and
 * maps to a KIND (one of the 18 visual ideas below, drawn in thumbFx.css) and optionally a MODE (a variant of the kind).
 *
 * The effect follows the slider's value as a fraction of its range, 0 at the left end and 1 at the right end, and the right
 * end is always MORE of what the title says. Nothing is animated: dragging only changes --pct, the CSS does the rest.
 *
 * New slider: pick the closest existing key (or add a key that reuses a kind and mode). New kind: add its name to
 * THUMB_KINDS, its rules to thumbFx.css under `.pk-knob[data-fx='<kind>']`, a row to the kit gallery. thumbFx.test.tsx fails
 * a key whose kind or mode has no CSS, and any <Slider> in the UI that does not name a key.
 */
import { hash32, strHash } from './paperGeometry';

export const THUMB_KINDS = [
  'tilt', // Wonkiness (a crooked ransom-note tile), Rotation (a chip with a tick that turns)
  'ragged', // Roughness: a torn edge with a white fibre rim
  'cut', // Skill: a clumsy scissor cut that becomes a perfect circle; its modes: the other things a hand does, clumsy to perfect
  'crumple', // Wrinkles (creased and faceted), Handling marks (thumbprint, crease)
  'curl', // Lifted edges: a corner peels up
  'smear', // Mess, glue Amount: glue squeezed out around the chip
  'age', // Age: yellowing, foxing spots, brown edge
  'tint', // Warmth, Light colour (the chip takes the track's colour), Colour range, the camera's veils (Low light, Light leak, Toning)
  'bright', // Exposure, Room light
  'blur', // Depth blur (the chip blurs), Depth of field (it sharpens), Feather (its edge softens)
  'glow', // Glow, Tree lights
  'shadow', // Distance, Strength, Softness, Raised above the card
  'grain', // Paper texture (tooth), Noise (film grain)
  'halftone', // Dot size (dots), Brush size (a dab), Pattern (stripes), JPEG quality (blocks)
  'size', // Size, Length, Width, Letter height, Letter and Line spacing
  'thick', // Margin, Grow/shrink (a border ring), Thickness (an extruded edge), How many (a stack)
  'gloss', // Reflections: a mirror sheen
  'vignette', // Vignette (dark corners), Evenness (even lighting)
] as const;
export type ThumbKind = (typeof THUMB_KINDS)[number];

export interface ThumbFx {
  kind: ThumbKind;
  /** a variant of the kind; thumbFx.css reads it as data-m */
  mode?: string;
  /**
   * `tint` with two colour ends (a at 0, b at 1) and the value n where there is no tint; omit them to follow the track's own
   * colours (--k-track). With only `b` the chip is veiled: no tint at 0, rising to b at 1 (a dim room, a light leak, a toner).
   * On `glow`, `a` is the glow colour.
   */
  a?: string;
  b?: string;
  n?: number;
}

export const THUMB_FX = {
  // paper and cut
  wonkiness: { kind: 'tilt', mode: 'jitter' }, // Wonkiness
  rotation: { kind: 'tilt', mode: 'turn' }, // Rotation, Room rotation
  roughness: { kind: 'ragged' }, // Roughness
  skill: { kind: 'cut' }, // Skill (Cut section, cutting mat, skill mixer)
  skillTearing: { kind: 'cut', mode: 'tear' }, // Skill of a piece torn by hand: deep rags to an even torn edge
  skillFolding: { kind: 'cut', mode: 'fold' }, // Skill of a piece with folded edges: a flap that misses to one that fits
  skillWriting: { kind: 'cut', mode: 'write' }, // Skill of handwriting: a scrawl to an even line
  skillGluing: { kind: 'cut', mode: 'glue' }, // The card maker, Gluing: a puddle with a drip to a thin even rim
  skillLettering: { kind: 'cut', mode: 'letter' }, // Lettering: a letter that stands crooked to a straight one
  skillMaterials: { kind: 'cut', mode: 'print' }, // Materials: a streaky print to an even one
  skillTidiness: { kind: 'cut', mode: 'tidy' }, // Tidiness: a thumbprint and a crease that go
  skillTaping: { kind: 'cut', mode: 'tape' }, // Taping: a strip laid askew to a level one
  skillPlacing: { kind: 'cut', mode: 'place' }, // Placing: a piece beside its place to one in it
  wrinkles: { kind: 'crumple' }, // Wrinkles
  handling: { kind: 'crumple', mode: 'handled' }, // Handling marks
  mess: { kind: 'smear' }, // Mess
  glueAmount: { kind: 'smear' }, // Amount (glue)
  liftedEdges: { kind: 'curl' }, // Lifted edges
  pressing: { kind: 'smear' }, // Pressing (glue: how hard the piece is pressed down)
  age: { kind: 'age' }, // Age
  paperTexture: { kind: 'grain', mode: 'tooth' }, // Paper texture
  // geometry
  size: { kind: 'size' }, // Size
  length: { kind: 'size', mode: 'x' }, // Length
  width: { kind: 'size', mode: 'y' }, // Width
  letterHeight: { kind: 'size', mode: 'y' }, // Letter height
  letterSpacing: { kind: 'size', mode: 'spread' }, // Letter spacing
  lineSpacing: { kind: 'size', mode: 'spreadY' }, // Line spacing
  margin: { kind: 'thick', mode: 'ring' }, // Margin around the subject, Margin (mm)
  grow: { kind: 'thick', mode: 'ring' }, // Grow / shrink by
  thickness: { kind: 'thick', mode: 'edge' }, // (a thickness slider)
  count: { kind: 'thick', mode: 'stack' }, // How many
  // brush, picture, export
  brush: { kind: 'halftone', mode: 'dab' }, // Brush size, Brush for new strokes
  dots: { kind: 'halftone', mode: 'dots' }, // Dot size
  stripes: { kind: 'halftone', mode: 'stripes' }, // Pattern
  jpeg: { kind: 'halftone', mode: 'blocks' }, // JPEG quality
  feather: { kind: 'blur', mode: 'feather' }, // Feather / smooth outline
  tolerance: { kind: 'tint', mode: 'tolerance' }, // Colour range (the wand)
  // scene and camera
  exposure: { kind: 'bright' }, // Exposure
  roomLight: { kind: 'bright' }, // Room light
  warmth: { kind: 'tint', mode: 'grad' }, // Warmth (on a .sc-grad track)
  kelvin: { kind: 'tint', mode: 'grad' }, // Colour (light colour temperature)
  vignette: { kind: 'vignette' }, // Vignette
  evenness: { kind: 'vignette', mode: 'even' }, // Evenness
  noise: { kind: 'grain', mode: 'noise' }, // Noise
  depth: { kind: 'blur' }, // Depth blur (scanner: right = softer)
  depthOfField: { kind: 'blur', mode: 'sharp' }, // Depth of field (right = more depth = sharper: the slider is mirrored, see MIRRORED_SLIDERS)
  glow: { kind: 'glow' }, // Glow
  treeLights: { kind: 'glow', a: '#ff9a4a' }, // Tree lights in the room
  distance: { kind: 'shadow', mode: 'len' }, // Distance
  raised: { kind: 'shadow', mode: 'len' }, // Raised above the card
  strength: { kind: 'shadow', mode: 'dark' }, // Strength
  softness: { kind: 'shadow', mode: 'soft' }, // Softness
  reflections: { kind: 'gloss' }, // Reflections
  // photo colour (Photo colour section of a picture)
  photoBrightness: { kind: 'bright' }, // Brightness
  photoContrast: { kind: 'shadow', mode: 'dark' }, // Contrast
  photoColour: { kind: 'tint', b: '#e0345a' }, // Colour (muted to vivid)
  photoWarmth: { kind: 'tint', a: '#7fb0f5', b: '#f5a94a', n: 0.5 }, // Warmth (cooler to warmer)
  photoCast: { kind: 'tint', a: '#5cc46a', b: '#d65cc4', n: 0.5 }, // Colour cast (greener to pinker)
  // the capture looks (Camera section). They reuse a kind and mode; a look with no drawing of its own wears the nearest one.
  lens: { kind: 'blur', mode: 'feather' }, // Lens character: softer corners and fringes
  lowLight: { kind: 'tint', b: '#3c4668' }, // Low light: the chip dims towards a slate dusk
  darkness: { kind: 'tint', b: '#4a4a4a' }, // Darkness (photocopy toner): the chip fills in dark
  processing: { kind: 'shadow', mode: 'dark' }, // Processing: heavier, crunchier edges
  sharpening: { kind: 'shadow', mode: 'dark' }, // Sharpening: a harder edge
  halation: { kind: 'glow', a: '#ff6a3a' }, // Glow around lights (film): red-orange
  fade: { kind: 'age' }, // Fade: faded, yellowed colours
  lightLeak: { kind: 'tint', b: '#ff7a2e' }, // Light leak: an orange wash
  crossProcess: { kind: 'tint', b: '#2f86c9' }, // Cross-process: loud, wrong colours
  colourBleed: { kind: 'blur', mode: 'feather' }, // Colour bleed: the colours smear past the edge
  tracking: { kind: 'halftone', mode: 'lines' }, // Tracking: lines across the picture
  scanLines: { kind: 'halftone', mode: 'lines' }, // Scan lines
  curvature: { kind: 'vignette' }, // Screen curve: a bulged, dark-edged glass
  shininess: { kind: 'gloss' }, // Shininess (early 3D): plastic highlights
  edgeFibres: { kind: 'ragged' }, // Edge fibres (Paper section): a paper edge with loose fibres sticking out (the Roughness kind; a dedicated mode is an open question)
  edgeShadow: { kind: 'shadow', mode: 'dark' }, // Edge shadow (Paper section): a darker foot where one piece lies on another
  cleanliness: { kind: 'grain', mode: 'clean' }, // Cleanliness (right = cleaner: the texture goes)
  toning: { kind: 'tint', b: '#8a5a2b' }, // Toning: the colour of the print deepens
  sensitivity: { kind: 'tint', a: '#3a63c4', b: '#e9a23b', n: 0.5 }, // Colour sensitivity (tintype; right = full colour: mirrored): blue only to every colour
} as const satisfies Record<string, ThumbFx>;
export type ThumbFxKey = keyof typeof THUMB_FX;

// ---- shapes: polygons that morph with the value ---------------------------------------------------------------------
type Pt = [number, number];
const TAU = Math.PI * 2;
const f = (n: number) => String(Math.round(n * 1000) / 1000);
/** n points on the unit circle (x right, y down) from `phase` degrees on */
const circle = (n: number, phase = 0): Pt[] => Array.from({ length: n }, (_, i) => [Math.cos(((phase + (i * 360) / n) * Math.PI) / 180), Math.sin(((phase + (i * 360) / n) * Math.PI) / 180)]);
const scaled = (pts: Pt[], r: number[]): Pt[] => pts.map(([x, y], i) => [x * r[i], y * r[i]]);

/**
 * A polygon() whose every point moves in a straight line from `from` (value 0) to `to` (value 1):
 * calc(50% + 50% * (x0 + dx * var(--e))). Points are in chip radii; `k` rescales them for a bigger box.
 * `w` is the variable that drives it: --v (the value) or --e (the value eased out, so a tear or a curl shows early).
 */
export function morphPolygon(from: Pt[], to: Pt[], w: 'v' | 'e' = 'v', k = 1): string {
  const co = (a: number, b: number) => `calc(50% + 50% * (${f(a * k)} ${b < a ? '-' : '+'} ${f(Math.abs(b - a) * k)} * var(--${w})))`;
  return `polygon(${from.map(([x0, y0], i) => `${co(x0, to[i][0])} ${co(y0, to[i][1])}`).join(',')})`;
}

type Shape = { a: string; b?: string };
const SHAPES: Partial<Record<ThumbKind, (seed: number) => Shape>> = {
  /** torn paper: the face gets deep random pits, the core (the lighter inner paper that shows as the white tear band) a third as deep */
  ragged(seed) {
    const c = circle(34, 7);
    const k = c.map((_, i) => 0.12 + 0.88 * Math.pow(hash32(seed, i), 1.5));
    return { a: morphPolygon(c, scaled(c, k.map((x) => 1 - 0.36 * x)), 'e'), b: morphPolygon(c, scaled(c, k.map((x) => 1.03 - 0.12 * x)), 'e') };
  },
  /** scissors: straight cuts between nine wobbly anchors at value 0, a perfect circle at value 1 */
  cut(seed) {
    const n = 40;
    const m = 9;
    const anchorR = Array.from({ length: m }, (_, k) => 0.66 + 0.56 * hash32(seed, k + 40));
    const anchorA = Array.from({ length: m }, (_, k) => ((k + (hash32(seed, k + 80) - 0.5) * 0.7) / m) * TAU);
    const anchors: Pt[] = anchorA.map((a, k) => [Math.cos(a) * anchorR[k], Math.sin(a) * anchorR[k]]);
    const c = circle(n);
    const clumsy: Pt[] = c.map((_, i) => {
      const a = (i / n) * TAU;
      let k = 0;
      for (let j = 0; j < m; j++) if (anchorA[j] <= a) k = j;
      const A = anchors[k];
      const B = anchors[(k + 1) % m];
      const a0 = anchorA[k];
      let a1 = anchorA[(k + 1) % m];
      if (a1 <= a0) a1 += TAU;
      const t = Math.min(1, Math.max(0, (a - a0) / (a1 - a0)));
      return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
    });
    return { a: morphPolygon(clumsy, c) };
  },
  /** crumpled: a dented, faceted outline */
  crumple(seed) {
    const c = circle(14, 11);
    return { a: morphPolygon(c, scaled(c, c.map((_, i) => 0.72 + 0.3 * hash32(seed, i + 10))), 'e') };
  },
  /** a lifted corner: a = the chip with the bottom-right corner cut off along the fold, b = the flap (that corner folded back over the chip) */
  curl() {
    const d = 0.5;
    const nx = Math.SQRT1_2;
    const c = circle(28);
    const face: Pt[] = c.map(([x, y]) => {
      const s = (x + y) * nx;
      return s > d ? [x - (s - d) * nx, y - (s - d) * nx] : [x, y];
    });
    const half = Math.acos(d);
    const k = 8;
    const arc: Pt[] = Array.from({ length: k + 1 }, (_, i) => {
      const a = Math.PI / 4 - half + (2 * half * i) / k;
      return [Math.cos(a), Math.sin(a)];
    });
    const refl: Pt[] = arc.map(([x, y]) => {
      const s = (x + y) * nx;
      return [x - 2 * (s - d) * nx, y - 2 * (s - d) * nx];
    });
    const flap: Pt[] = [arc[0], ...refl.slice(1, k), arc[k]];
    const p0: Pt = [Math.SQRT1_2, Math.SQRT1_2];
    return { a: morphPolygon(c, face, 'e'), b: morphPolygon(flap.map(() => p0), flap, 'e') };
  },
  /** squeezed-out glue: a lumpy puddle in a box 18 px around the centre (inset -7px) with a drip at the bottom right */
  smear(seed) {
    const n = 28;
    const c = circle(n);
    const base = c.map((_, i) => 1.22 + 0.2 * hash32(seed, i + 5) + 0.1 * Math.sin((i / n) * TAU * 3 + (seed % 7)));
    const to: Pt[] = c.map(([x, y], i) => {
      const deg = (i / n) * 360;
      const drip = deg > 58 && deg < 104 ? 0.55 * Math.exp(-Math.pow((deg - 80) / 8, 2)) : 0;
      return [x * base[i], y * base[i] + drip];
    });
    return { a: morphPolygon(c.map(([x, y]) => [x * 0.8, y * 0.8] as Pt), to, 'e', 11 / 18) };
  },
};

/** The shapes of modes, by kind and mode. */
const MODE_SHAPES: Record<string, (seed: number) => Shape> = {
  /** torn: a = the face, b = the white core that shows round it. Deep rags at 0; at 1 the same narrow white rim all round */
  'cut:tear'(seed) {
    const c = circle(34, 7), k = c.map((_, i) => Math.pow(hash32(seed, i), 1.3));
    return { a: morphPolygon(scaled(c, k.map((x) => 0.9 - 0.5 * x)), scaled(c, k.map((x) => 0.84 - 0.05 * x))), b: morphPolygon(scaled(c, k.map((x) => 1.06 - 0.32 * x)), scaled(c, k.map((x) => 1 - 0.03 * x))) };
  },
  /** one pen stroke, two waves: uneven and running uphill at 0, all alike and level at 1 */
  'cut:write'(seed) {
    const n = 40, thick = 0.09, waves = 2;
    const line = (at: (t: number) => Pt): Pt[] => {
      const mid = Array.from({ length: n + 1 }, (_, i) => at(i / n));
      const side = (s: number): Pt[] => mid.map(([x, y], i) => {
        const [a, b] = [mid[Math.max(0, i - 1)], mid[Math.min(n, i + 1)]], [dx, dy] = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(dx, dy) || 1;
        return [x - (s * thick * dy) / l, y + (s * thick * dx) / l];
      });
      return [...side(1), ...side(-1).reverse()];
    };
    const wave = (t: number): number => Math.cos(t * waves * TAU);
    const tall = [0.14, 0.62, 0.2].map((h, i) => h + 0.1 * hash32(seed, i + 3));
    const scrawl = (t: number): Pt => {
      const w = t * waves, i = Math.min(waves - 1, Math.floor(w)), g = tall[i] + (tall[i + 1] - tall[i]) * (w - i);
      return [-0.74 + 1.5 * t + 0.12 * Math.sin(t * 11 + seed), 0.3 - 0.6 * t + g * wave(t)];
    };
    return { a: morphPolygon(line(scrawl), line((t) => [-0.68 + 1.36 * t, 0.38 * wave(t)])) };
  },
  /** glue under the chip, in a box of 18 px: lumps and a drip at 0, at 1 a thin rim that is the same all round */
  'cut:glue'(seed) {
    const n = 28, c = circle(n);
    const mess: Pt[] = c.map(([x, y], i) => {
      const r = 1.2 + 0.24 * hash32(seed, i + 5) + 0.1 * Math.sin((i / n) * TAU * 3 + (seed % 7)), deg = (i / n) * 360;
      return [x * r, y * r + (deg > 58 && deg < 104 ? 0.5 * Math.exp(-Math.pow((deg - 80) / 8, 2)) : 0)];
    });
    return { a: morphPolygon(mess, scaled(c, c.map(() => 1.13)), 'v', 11 / 18) };
  },
};

const cache = new Map<ThumbFxKey, Record<string, string>>();

/** The inline CSS custom properties a Slider puts on its .pk-range for this key (cached: the same object on every render). */
export function thumbFxProps(key: ThumbFxKey): Record<string, string> {
  const hit = cache.get(key);
  if (hit) return hit;
  const fx: ThumbFx | undefined = thumbFxOf(key);
  const out: Record<string, string> = {};
  if (!fx) {
    cache.set(key, out);
    return out;
  }
  const shape = (fx.mode ? MODE_SHAPES[`${fx.kind}:${fx.mode}`] : SHAPES[fx.kind])?.(strHash(key));
  if (shape) {
    out['--fx-a'] = shape.a;
    if (shape.b) out['--fx-b'] = shape.b;
  }
  if (fx.kind === 'tint' && !fx.mode && fx.b) {
    const n = fx.n ?? 0;
    out['--fx-ca'] = n > 0 && fx.a ? fx.a : 'transparent';
    out['--fx-cb'] = fx.b;
    out['--fx-ka'] = n > 0 ? f(1 / n) : '0';
    out['--fx-kb'] = f(1 / (1 - n));
    out['--fx-n'] = f(n);
  } else if (fx.kind === 'tint' && fx.mode === 'grad') {
    out['--fx-grad'] = 'var(--k-track)';
  } else if (fx.a) out['--fx-c'] = fx.a;
  cache.set(key, out);
  return out;
}

/**
 * The kind and mode a key stands for. A key that is not in the registry (a caller that got past the compiler) gives undefined: the Slider
 * then draws the plain chip instead of crashing its whole panel; thumbFx.test.tsx fails every such call in the sources.
 */
export function thumbFxOf(key: ThumbFxKey): ThumbFx | undefined {
  return THUMB_FX[key];
}
