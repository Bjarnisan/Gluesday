/**
 * Hand-cut paper icons. Every icon is a few pieces of coloured paper (polygons with slightly
 * jittered, faceted outlines — like shapes cut with scissors), layered, with a thin shaded
 * edge and a contact shadow (SVG filter #pk-icon from ThemeProvider). Colours come from the
 * theme (--ic-* CSS variables). OWNER: UI theme agent.
 */
import { mulberry32 } from '../../util/random';

export type IconName =
  | 'select'
  | 'pan'
  | 'text'
  | 'shape'
  | 'lasso'
  | 'tape'
  | 'glue'
  | 'scissors'
  | 'knife'
  | 'torn'
  | 'flame'
  | 'fold'
  | 'pinking'
  | 'deckle'
  | 'laser'
  | 'magic'
  | 'image'
  | 'layers'
  | 'eye'
  | 'eye-off'
  | 'lock'
  | 'unlock'
  | 'trash'
  | 'up'
  | 'down'
  | 'plus'
  | 'save'
  | 'open'
  | 'export'
  | 'undo'
  | 'redo'
  | 'sparkle'
  | 'palette'
  | 'refresh'
  | 'duplicate'
  | 'brush'
  | 'eraser'
  | 'box'
  | 'zoom-in'
  | 'zoom-out'
  | 'light'
  | 'book'
  // additions (theme agent)
  | 'close'
  | 'check'
  | 'chevron-down'
  | 'chevron-right'
  | 'download'
  | 'upload'
  | 'help'
  | 'info'
  | 'warning'
  | 'snowflake'
  | 'tree'
  | 'heart'
  | 'file'
  | 'swatches'
  | 'fit'
  | 'pin'
  | 'gear'
  | 'camera'
  | 'minus'
  | 'star'
  // render environment (Render tab light kinds)
  | 'sun'
  | 'window'
  | 'candle'
  | 'fairy-lights'
  // layer groups (Layers tree)
  | 'group'
  | 'ungroup'
  | 'caret'
  // glitter tool and layer (a jar of flakes; the AI sparkle stays 'sparkle')
  | 'craftbox'
  | 'cotton'
  | 'button'
  | 'eyes'
  | 'yarn'
  | 'thread'
  | 'pins'
  | 'gold'
  | 'post'
  | 'pompom'
  | 'glitter'
  // things that move (mech/)
  | 'flap'
  | 'pullup'
  | 'jack'
  | 'wheel'
  // the toy theatre (theatre/)
  | 'theatre';

/** Paper colours (resolved through CSS variables --ic-<name>). */
type C = 'red' | 'green' | 'gold' | 'paper' | 'white' | 'ink' | 'metal' | 'blue' | 'brown' | 'orange' | 'pink' | 'tape' | 'sky' | 'skin' | 'dark';

interface Part {
  d: string;
  c: C;
  /** stroke width: draw as a line (hand-drawn ink/paper strip) instead of a filled piece */
  line?: number;
  dash?: string;
  evenodd?: boolean;
  o?: number;
  /** skip the shaded edge */
  noEdge?: boolean;
}

// ---------------------------------------------------------------------------
// geometry helpers (24×24 grid)
// ---------------------------------------------------------------------------
type P = [number, number];
const f = (n: number) => Math.round(n * 100) / 100;
let jseed = 1;

/** Polygon with a little hand-cut jitter. */
function poly(pts: P[], j = 0.18): string {
  const r = mulberry32(jseed++ * 7919);
  return 'M' + pts.map(([x, y]) => `${f(x + (r() - 0.5) * 2 * j)} ${f(y + (r() - 0.5) * 2 * j)}`).join('L') + 'Z';
}

/** Faceted circle (scissor-cut circles are never perfectly round). */
function circlePts(cx: number, cy: number, r: number, n = 14, j = 0.12, a0 = 0): P[] {
  const rnd = mulberry32(jseed++ * 104729);
  const pts: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2;
    const rr = r * (1 + (rnd() - 0.5) * 2 * j * 0.3);
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts;
}
function circle(cx: number, cy: number, r: number, n = 14): string {
  return poly(circlePts(cx, cy, r, n), 0.05);
}
function ring(cx: number, cy: number, R: number, r: number, n = 16): string {
  return circle(cx, cy, R, n) + circle(cx, cy, r, Math.max(8, n - 4));
}
function star(cx: number, cy: number, R: number, r: number, n = 5, rotDeg = -90, j = 0.2): string {
  const pts: P[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = ((rotDeg + (i * 180) / n) * Math.PI) / 180;
    const rr = i % 2 === 0 ? R : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return poly(pts, j);
}
/** Annulus sector (angles in degrees, SVG orientation: 270 = up). */
function arcBand(cx: number, cy: number, R: number, r: number, a0: number, a1: number, n = 10): P[] {
  const outer: P[] = [];
  const inner: P[] = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    outer.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]);
    inner.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return [...outer, ...inner.reverse()];
}
function rot(pts: P[], cx: number, cy: number, deg: number): P[] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
}
function mirrorX(pts: P[]): P[] {
  return pts.map(([x, y]) => [24 - x, y]);
}
function mirrorY(pts: P[]): P[] {
  return pts.map(([x, y]) => [x, 24 - y]);
}
function line(pts: P[]): string {
  return 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L');
}
function rect(x: number, y: number, w: number, h: number): P[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

// ---------------------------------------------------------------------------
// icon definitions
// ---------------------------------------------------------------------------
const UP_ARROW: P[] = [
  [12, 3],
  [20.2, 11.6],
  [15.3, 11.6],
  [15.3, 20.8],
  [8.7, 20.8],
  [8.7, 11.6],
  [3.8, 11.6],
];
const HAND: P[] = [
  [8.6, 21.6], [6.1, 18.7], [3.8, 15.4], [3.6, 14.1], [4.4, 13.2], [5.6, 13.4], [7.5, 15.2],
  [7.5, 7.0], [7.9, 5.9], [8.9, 5.6], [9.7, 6.3], [9.8, 11.2],
  [9.9, 4.3], [10.4, 3.2], [11.4, 3.1], [12.0, 4.0], [12.1, 11.0],
  [12.5, 4.9], [13.1, 4.0], [14.1, 4.1], [14.5, 5.1], [14.3, 11.4],
  [15.1, 7.2], [15.7, 6.3], [16.7, 6.5], [17.1, 7.5], [16.6, 14.6], [15.9, 17.8], [14.6, 20.1], [13.8, 21.6],
];
const BLADE: P[] = [
  [9.3, 15.6], [11.5, 12.3], [17.8, 2.5], [18.6, 3.1], [13.3, 13.5], [11.3, 16.8],
];
const SCALLOP: P[] = (() => {
  const top: P[] = [];
  for (let x = 3; x <= 21.01; x += 0.5) top.push([x, 7.2 + 1.9 * (1 - Math.pow(Math.abs(Math.sin((Math.PI * (x - 3)) / 3)), 0.55))]);
  return [...top, [21, 19.5], [3, 19.5]];
})();
const ZIGZAG: P[] = (() => {
  const top: P[] = [];
  const bot: P[] = [];
  for (let i = 0; i <= 12; i++) {
    const x = 3 + i * 1.5;
    top.push([x, i % 2 ? 6 : 7.8]);
    bot.push([x, i % 2 ? 18 : 16.2]);
  }
  return [...top, ...bot.reverse()];
})();
function snowflakeParts(): Part[] {
  const parts: Part[] = [];
  const arms: string[] = [];
  const branches: string[] = [];
  for (let k = 0; k < 3; k++) {
    const a = (k * 60 * Math.PI) / 180 + Math.PI / 2;
    const dx = Math.cos(a) * 9;
    const dy = Math.sin(a) * 9;
    arms.push(line([[12 - dx, 12 - dy], [12 + dx, 12 + dy]]));
  }
  for (let k = 0; k < 6; k++) {
    const a = (k * 60 * Math.PI) / 180 + Math.PI / 2;
    const bx = 12 + Math.cos(a) * 5.6;
    const by = 12 + Math.sin(a) * 5.6;
    for (const s of [-1, 1]) {
      const b = a + s * 0.75;
      branches.push(line([[bx, by], [bx + Math.cos(b) * 3, by + Math.sin(b) * 3]]));
    }
  }
  parts.push({ d: arms.join(''), c: 'sky', line: 2.1 });
  parts.push({ d: branches.join(''), c: 'sky', line: 1.5 });
  parts.push({ d: circle(12, 12, 1.9, 8), c: 'white' });
  return parts;
}
function swatchFan(): Part[] {
  const base = rect(9.6, 3.5, 4.8, 15.5);
  return [
    { d: poly(rot(base, 12, 18.5, -28)), c: 'red' },
    { d: poly(rot(base, 12, 18.5, 0)), c: 'gold' },
    { d: poly(rot(base, 12, 18.5, 28)), c: 'green' },
    { d: circle(12, 18.5, 1.2, 8), c: 'metal' },
  ];
}
function gear(): string {
  const pts: P[] = [];
  const n = 8;
  for (let i = 0; i < n * 4; i++) {
    const a = (i / (n * 4)) * Math.PI * 2;
    const r = i % 4 === 0 || i % 4 === 1 ? 9 : 6.6;
    pts.push([12 + Math.cos(a) * r, 12 + Math.sin(a) * r]);
  }
  return poly(pts, 0.12) + circle(12, 12, 3, 10);
}

function build(): Record<IconName, Part[]> {
  jseed = 1;
  const lockBody = poly([[4.6, 10.4], [19.4, 10.1], [19.8, 21.4], [4.2, 21.6]]);
  const keyhole = circle(12, 14.6, 1.5, 9) + poly([[11.3, 15], [12.7, 15], [13.1, 18.4], [10.9, 18.4]], 0.05);
  const zoomBase: Part[] = [
    { d: poly([[14.6, 16.6], [16.6, 14.6], [21.6, 19.6], [19.6, 21.6]]), c: 'ink' },
    { d: circle(10, 10, 5.4, 16), c: 'sky', o: 0.85 },
    { d: ring(10, 10, 7.2, 5.3, 18), c: 'metal', evenodd: true },
  ];
  const tray = poly([[3, 15.6], [6, 15.6], [6, 18], [18, 18], [18, 15.6], [21, 15.6], [21, 21.2], [3, 21.2]]);
  const eyeLens = 'M2.5 12 Q12 2.6 21.5 12 Q12 21.4 2.5 12Z';
  return {
    select: [{ d: poly([[5.4, 2.8], [5.5, 19.2], [9.3, 15.5], [12.2, 21.3], [14.9, 20], [12.1, 14.3], [17.4, 14.1]]), c: 'dark' }],
    pan: [{ d: poly(HAND, 0.08), c: 'skin' }],
    text: [
      { d: poly([[3.8, 4.2], [19.8, 3.4], [20.4, 19.9], [3.5, 20.4]]), c: 'gold' },
      { d: poly([[7.6, 17.6], [11, 6.1], [13.2, 6.1], [16.6, 17.6], [14.3, 17.6], [13.6, 15], [10.6, 15], [9.9, 17.6]], 0.1) + poly([[11.1, 13], [13.1, 13], [12.1, 9]], 0.05), c: 'red', evenodd: true },
    ],
    shape: [{ d: star(12, 12.6, 10, 4.3, 5, -90, 0.3), c: 'gold' }],
    star: [{ d: star(12, 12.6, 10, 4.3, 5, -90, 0.3), c: 'gold' }],
    lasso: [
      { d: poly(circlePts(12, 12.5, 5.6, 11, 0.9), 0.4), c: 'green' },
      { d: line([...circlePts(12, 12, 8.6, 18, 0.5), circlePts(12, 12, 8.6, 18, 0.5)[0]]), c: 'dark', line: 1.1, dash: '1.7 1.3', noEdge: true },
    ],
    tape: [
      { d: poly([[13.8, 17.2], [21.6, 15.3], [22.4, 16.2], [21.6, 17], [22.5, 17.8], [21.8, 18.8], [15.2, 20.5]], 0.08), c: 'tape' },
      { d: ring(10.5, 11, 7.4, 3.5, 18), c: 'tape', evenodd: true },
      { d: ring(10.5, 11, 4.6, 3.5, 14), c: 'brown', evenodd: true, o: 0.75 },
    ],
    glue: [
      { d: poly([[7, 9.2], [17, 9.2], [17.6, 21.2], [6.4, 21.2]]), c: 'white' },
      { d: poly([[8.7, 6.6], [15.3, 6.6], [17, 9.4], [7, 9.4]]), c: 'white' },
      { d: poly([[7.3, 12.3], [16.7, 12.2], [16.9, 17.4], [7.1, 17.5]]), c: 'red' },
      { d: poly([[10.2, 3.7], [13.8, 3.7], [13.4, 6.8], [10.6, 6.8]]), c: 'orange' },
      { d: poly([[11.4, 1.5], [12.6, 1.5], [12.9, 3.8], [11.1, 3.8]], 0.05), c: 'orange' },
    ],
    scissors: [
      { d: poly(mirrorX(BLADE), 0.06), c: 'metal' },
      { d: ring(16.8, 17.9, 3.4, 1.75, 14), c: 'red', evenodd: true },
      { d: poly(BLADE, 0.06), c: 'metal' },
      { d: ring(7.2, 17.9, 3.4, 1.75, 14), c: 'red', evenodd: true },
      { d: circle(12, 12.7, 0.95, 8), c: 'dark' },
    ],
    knife: [
      { d: poly([[14.4, 7.7], [16.3, 9.6], [21.3, 2.7]], 0.05), c: 'white' },
      { d: poly([[2.4, 19.2], [12, 9.6], [14.4, 12], [4.8, 21.6]], 0.08), c: 'metal' },
      { d: line([[4.2, 17.4], [6.6, 19.8]]) + line([[5.6, 16], [8, 18.4]]) + line([[7, 14.6], [9.4, 17]]), c: 'dark', line: 0.7, noEdge: true },
      { d: poly([[11.6, 9.2], [13.6, 7.2], [16.8, 10.4], [14.8, 12.4]], 0.06), c: 'gold' },
    ],
    torn: [
      { d: poly([[3.5, 11], [6, 10], [7.4, 11.5], [9.6, 9.8], [11.4, 11.2], [13.5, 9.6], [15.6, 11.4], [17.4, 10.2], [20.5, 11.2], [20.5, 20.6], [3.5, 20.6]], 0.12), c: 'white' },
      { d: poly([[3.5, 12.1], [5.8, 11.3], [7.5, 12.8], [9.7, 11.1], [11.3, 12.6], [13.6, 11], [15.5, 12.8], [17.5, 11.6], [20.5, 12.6], [20.5, 20.6], [3.5, 20.6]], 0.08), c: 'red' },
      { d: poly([[4, 3.4], [20, 3.2], [20.1, 8.2], [17.6, 7.2], [15.8, 8.6], [13.4, 7.2], [11.6, 8.8], [9.4, 7.4], [7.6, 9], [5.6, 7.4], [4, 8.4]], 0.08), c: 'red' },
    ],
    flame: [
      { d: 'M12 2.4C13.6 6 18.6 8.5 18.6 14C18.6 18.4 15.5 21.6 12 21.6C8.5 21.6 5.4 18.8 5.4 14.8C5.4 11.5 7.6 9.8 8.6 7.7C9.2 9.6 10 10.6 10.9 11.1C10.8 8 11.2 5.2 12 2.4Z', c: 'orange' },
      { d: 'M12 10.8C13.4 12.9 15.4 14.6 15.2 17.2C15 19.4 13.6 20.5 12 20.5C10.4 20.5 8.9 19.4 8.9 17.4C8.9 15.6 10.2 14.8 10.6 13.3C11.2 14.1 11.6 14.4 12 14.6C11.8 13.2 11.6 12.2 12 10.8Z', c: 'gold' },
    ],
    fold: [
      { d: poly([[4.4, 3], [14.6, 3], [19.6, 8], [19.6, 21.2], [4.4, 21.2]], 0.1), c: 'sky' },
      { d: poly([[14.6, 3], [13.7, 9.1], [19.6, 8]], 0.05), c: 'white' },
    ],
    pinking: [{ d: poly(ZIGZAG, 0.06), c: 'green' }],
    deckle: [{ d: poly(SCALLOP, 0.04), c: 'red' }],
    laser: [
      { d: poly([[3, 12.5], [21, 12.2], [21.2, 21.4], [2.8, 21.5]]), c: 'white' },
      { d: circle(12, 16.9, 3.3, 20), c: 'green' },
      { d: line([[12, 7.6], [12, 13.6]]), c: 'red', line: 1.1, noEdge: true },
      { d: poly([[7.6, 2.2], [16.4, 2.2], [16.4, 6.2], [7.6, 6.2]], 0.05) + poly([[10.8, 6.2], [13.2, 6.2], [12.6, 7.8], [11.4, 7.8]], 0.02), c: 'metal' },
    ],
    magic: [
      { d: poly([[3.2, 19.4], [14.2, 8.4], [15.8, 10], [4.8, 21]], 0.05), c: 'dark' },
      { d: poly([[11.6, 11], [14.2, 8.4], [15.8, 10], [13.2, 12.6]], 0.03), c: 'white' },
      { d: star(16.6, 7.2, 5.4, 2.3, 5, -80, 0.15), c: 'gold' },
      { d: star(5.6, 5.6, 2.6, 0.7, 4, 0, 0.05) + star(20.2, 15.6, 2.2, 0.6, 4, 0, 0.05), c: 'gold' },
    ],
    image: [
      { d: poly([[2.8, 4.4], [21.1, 3.8], [21.5, 20], [2.6, 20.4]]), c: 'white' },
      { d: poly([[4.9, 6.2], [19.2, 5.8], [19.4, 15.8], [4.9, 16.1]], 0.08), c: 'sky' },
      { d: poly([[4.9, 16.1], [9.5, 9.4], [12.6, 13.2], [14.8, 10.6], [19.4, 15.8]], 0.12), c: 'green' },
      { d: circle(15.6, 8.6, 1.5, 9), c: 'gold' },
    ],
    layers: [
      { d: poly([[12, 13.4], [21.6, 17.1], [12, 21.2], [2.4, 17.1]]), c: 'red' },
      { d: poly([[12, 8.6], [21.6, 12.4], [12, 16.6], [2.4, 12.4]]), c: 'gold' },
      { d: poly([[12, 3], [21.6, 7.4], [12, 11.8], [2.4, 7.4]]), c: 'green' },
    ],
    eye: [
      { d: eyeLens, c: 'white' },
      { d: circle(12, 12, 4.2, 14), c: 'blue' },
      { d: circle(12, 12, 1.9, 10), c: 'dark', noEdge: true },
      { d: circle(13.3, 10.7, 0.75, 6), c: 'white', noEdge: true },
    ],
    'eye-off': [
      { d: eyeLens, c: 'white', o: 0.75 },
      { d: circle(12, 12, 4.2, 14), c: 'blue', o: 0.55 },
      { d: poly([[3.6, 18.9], [18.9, 3.6], [20.6, 5.3], [5.3, 20.6]], 0.08), c: 'tape' },
    ],
    lock: [
      { d: poly(arcBand(12, 10.5, 5.6, 3.5, 180, 360, 10)) + poly([[6.4, 10.5], [8.5, 10.5], [8.5, 12], [6.4, 12]], 0.02) + poly([[15.5, 10.5], [17.6, 10.5], [17.6, 12], [15.5, 12]], 0.02), c: 'metal' },
      { d: lockBody + keyhole, c: 'gold', evenodd: true },
    ],
    unlock: [
      { d: poly(arcBand(12, 6.6, 5.6, 3.5, 180, 360, 10)) + poly([[15.5, 6.6], [17.6, 6.6], [17.6, 11.5], [15.5, 11.5]], 0.02) + poly([[6.4, 6.6], [8.5, 6.6], [8.5, 8.2], [6.4, 8.2]], 0.02), c: 'metal' },
      { d: lockBody + keyhole, c: 'gold', evenodd: true },
    ],
    trash: [
      { d: poly([[5.6, 7.6], [18.4, 7.6], [17.2, 21.6], [6.8, 21.6]]), c: 'metal' },
      { d: line([[9.4, 10.4], [9.8, 19]]) + line([[12, 10.4], [12, 19]]) + line([[14.6, 10.4], [14.2, 19]]), c: 'dark', line: 0.9, noEdge: true, o: 0.6 },
      { d: poly([[3.6, 4.9], [20.4, 4.7], [20.5, 7.6], [3.5, 7.8]]), c: 'metal' },
      { d: poly([[9.4, 2.6], [14.6, 2.5], [14.7, 4.9], [9.3, 5]], 0.05), c: 'dark' },
    ],
    up: [{ d: poly(UP_ARROW), c: 'green' }],
    down: [{ d: poly(mirrorY(UP_ARROW)), c: 'green' }],
    plus: [
      { d: poly([[9.9, 3.2], [14.1, 3.4], [14.2, 20.8], [9.8, 20.6]]), c: 'green' },
      { d: poly([[3.2, 9.9], [20.8, 9.7], [20.7, 14.1], [3.3, 14.3]]), c: 'green' },
    ],
    minus: [{ d: poly([[3.2, 9.9], [20.8, 9.7], [20.7, 14.1], [3.3, 14.3]]), c: 'red' }],
    save: [
      { d: poly([[3.4, 3.4], [17.6, 3.4], [20.6, 6.4], [20.6, 20.6], [3.4, 20.6]], 0.1), c: 'dark' },
      { d: poly([[7.4, 3.4], [16, 3.4], [16, 9.2], [7.4, 9.2]], 0.06) + poly([[12.8, 4.6], [14.6, 4.6], [14.6, 8], [12.8, 8]], 0.02), c: 'metal', evenodd: true },
      { d: poly([[5.8, 12.4], [18.2, 12.4], [18.2, 20.6], [5.8, 20.6]], 0.08), c: 'white' },
      { d: poly([[5.8, 12.4], [18.2, 12.4], [18.2, 13.9], [5.8, 13.9]], 0.03), c: 'red', noEdge: true },
    ],
    open: [
      { d: poly([[3, 5.6], [9.6, 5.6], [11.1, 7.6], [21, 7.6], [21, 19.8], [3, 19.8]]), c: 'brown' },
      { d: poly(rot(rect(5.6, 8.4, 12.8, 9), 12, 13, -4), 0.06), c: 'white' },
      { d: poly([[2, 11.2], [22, 10.8], [20.6, 20.4], [3.4, 20.4]]), c: 'gold' },
    ],
    export: [
      { d: poly([[3.8, 3.4], [15.2, 3.2], [15.4, 20.6], [3.6, 20.8]]), c: 'white' },
      { d: line([[6, 7.5], [12.6, 7.5]]) + line([[6, 17.4], [12.6, 17.4]]), c: 'ink', line: 0.8, noEdge: true, o: 0.5 },
      { d: poly([[9.6, 10.1], [16, 10.1], [16, 6.8], [21.8, 12], [16, 17.2], [16, 13.9], [9.6, 13.9]]), c: 'red' },
    ],
    undo: [
      { d: poly(arcBand(13, 14.2, 7.6, 4.4, 180, 362, 12), 0.08), c: 'blue' },
      { d: poly([[3.2, 13.6], [12, 13.6], [7.6, 20]], 0.08), c: 'blue' },
    ],
    redo: [
      { d: poly(mirrorX(arcBand(13, 14.2, 7.6, 4.4, 180, 362, 12)), 0.08), c: 'blue' },
      { d: poly(mirrorX([[3.2, 13.6], [12, 13.6], [7.6, 20]]), 0.08), c: 'blue' },
    ],
    sparkle: [
      { d: star(10, 13.4, 8.6, 2.1, 4, -90, 0.12), c: 'gold' },
      { d: star(18.6, 5.4, 3.8, 1, 4, -90, 0.05), c: 'gold' },
    ],
    palette: [
      { d: 'M12 2.9C17.6 2.9 21.6 6.8 21.3 11.4C21.1 14.5 18.4 14.1 17 14.6C15.4 15.1 15.6 17 16.2 18.2C17 20 15 21.5 12 21.3C6.5 21.1 2.7 17 2.7 12C2.7 7 7 2.9 12 2.9Z' + circle(16.4, 8.6, 1.5, 9), c: 'brown', evenodd: true },
      { d: circle(7.8, 9.4, 1.9, 9), c: 'red' },
      { d: circle(11.8, 6.6, 1.8, 9), c: 'gold' },
      { d: circle(7, 14.3, 1.9, 9), c: 'blue' },
      { d: circle(11.4, 17.6, 1.8, 9), c: 'green' },
    ],
    refresh: [
      { d: poly(arcBand(12, 12, 8.4, 5.4, 200, 335, 9), 0.06), c: 'green' },
      { d: poly([[22.2, 8.4], [21, 14.6], [15.6, 11]], 0.06), c: 'green' },
      { d: poly(arcBand(12, 12, 8.4, 5.4, 20, 155, 9), 0.06), c: 'green' },
      { d: poly([[1.8, 15.6], [3, 9.4], [8.4, 13]], 0.06), c: 'green' },
    ],
    duplicate: [
      { d: poly([[8.2, 2.8], [20.8, 3.2], [20.6, 15.8], [8, 15.6]]), c: 'gold' },
      { d: poly([[3.4, 8.2], [16, 8], [16.2, 21.2], [3.2, 21]]), c: 'red' },
    ],
    brush: [
      { d: poly([[2.4, 20], [10.4, 12], [12, 13.6], [4, 21.6]], 0.06), c: 'red' },
      { d: poly([[10.2, 11.8], [13, 9], [15, 11], [12.2, 13.8]], 0.04), c: 'metal' },
      { d: poly([[13, 9], [15, 11], [19.3, 6.5], [21, 3], [17.5, 4.7]], 0.08), c: 'blue' },
    ],
    eraser: [
      { d: poly([[3.4, 14.2], [12.4, 5], [20.6, 13], [11.6, 22.2]], 0.1), c: 'pink' },
      { d: poly([[8, 9.6], [12.4, 5], [20.6, 13], [16.2, 17.6]], 0.08), c: 'blue' },
    ],
    box: [
      { d: poly([[4, 10.6], [20, 10.4], [20.2, 21.2], [3.8, 21.4]]), c: 'red' },
      { d: poly([[2.8, 7.4], [21.2, 7.2], [21.2, 11], [2.8, 11.2]]), c: 'red' },
      { d: poly([[10.8, 7.3], [13.2, 7.3], [13.3, 21.3], [10.7, 21.3]], 0.05), c: 'gold' },
      { d: poly([[12, 7.6], [6.8, 3.1], [6.4, 7.4]], 0.08) + poly([[12, 7.6], [17.2, 3.1], [17.6, 7.4]], 0.08), c: 'gold' },
    ],
    'zoom-in': [...zoomBase, { d: poly([[9.1, 6.7], [10.9, 6.7], [10.9, 13.3], [9.1, 13.3]], 0.04) + poly([[6.7, 9.1], [13.3, 9.1], [13.3, 10.9], [6.7, 10.9]], 0.04), c: 'red' }],
    'zoom-out': [...zoomBase, { d: poly([[6.7, 9.1], [13.3, 9.1], [13.3, 10.9], [6.7, 10.9]], 0.04), c: 'red' }],
    light: [
      { d: line([[12, 0.9], [12, 2.3]]) + line([[3.6, 4.2], [4.7, 5.2]]) + line([[20.4, 4.2], [19.3, 5.2]]) + line([[1.6, 11], [3, 11]]) + line([[22.4, 11], [21, 11]]), c: 'gold', line: 1.4 },
      { d: poly([...arcBand(12, 9.6, 6.3, 6.3, 125, 415, 14).slice(0, 15), [14.4, 15.6], [14.2, 17], [9.8, 17], [9.6, 15.6]], 0.06), c: 'gold' },
      { d: poly([[9.6, 17], [14.4, 17], [14.2, 20.8], [9.8, 20.8]], 0.04), c: 'metal' },
      { d: line([[9.8, 18.3], [14.2, 18.3]]) + line([[9.8, 19.6], [14.2, 19.6]]), c: 'dark', line: 0.6, noEdge: true, o: 0.6 },
    ],
    book: [
      { d: poly([[1.4, 6.8], [12, 8.4], [22.6, 6.8], [22.6, 20.2], [12, 21.8], [1.4, 20.2]], 0.1), c: 'red' },
      { d: poly([[2.6, 5.8], [11.6, 7.3], [11.6, 20.1], [2.6, 18.7]], 0.08), c: 'white' },
      { d: poly([[12.4, 7.3], [21.4, 5.8], [21.4, 18.7], [12.4, 20.1]], 0.08), c: 'white' },
      { d: line([[4.4, 9.4], [9.8, 10.3]]) + line([[4.4, 12], [9.8, 12.9]]) + line([[4.4, 14.6], [9.8, 15.5]]) + line([[14.2, 10.3], [19.6, 9.4]]) + line([[14.2, 12.9], [19.6, 12]]), c: 'ink', line: 0.7, noEdge: true, o: 0.45 },
    ],
    close: [
      { d: poly([[4.8, 6.6], [6.6, 4.8], [19.2, 17.4], [17.4, 19.2]], 0.1), c: 'red' },
      { d: poly([[17.4, 4.8], [19.2, 6.6], [6.6, 19.2], [4.8, 17.4]], 0.1), c: 'red' },
    ],
    check: [{ d: poly([[3.2, 12.6], [5.9, 9.9], [9.8, 13.8], [18.1, 5.5], [20.8, 8.2], [9.8, 19.2]], 0.1), c: 'green' }],
    'chevron-down': [{ d: poly([[4.4, 8.6], [6.8, 6.4], [12, 11.6], [17.2, 6.4], [19.6, 8.6], [12, 16.6]], 0.08), c: 'dark' }],
    'chevron-right': [{ d: poly(rot([[4.4, 8.6], [6.8, 6.4], [12, 11.6], [17.2, 6.4], [19.6, 8.6], [12, 16.6]], 12, 12, -90), 0.08), c: 'dark' }],
    download: [
      { d: tray, c: 'brown' },
      { d: poly([[9.8, 2.6], [14.2, 2.6], [14.2, 9.2], [18.2, 9.2], [12, 15.8], [5.8, 9.2], [9.8, 9.2]]), c: 'green' },
    ],
    upload: [
      { d: tray, c: 'brown' },
      { d: poly([[9.8, 16], [14.2, 16], [14.2, 9.4], [18.2, 9.4], [12, 2.8], [5.8, 9.4], [9.8, 9.4]]), c: 'blue' },
    ],
    help: [
      { d: poly([[3.4, 3.6], [20.6, 3], [21, 20.6], [3.2, 21]]), c: 'gold' },
      { d: 'M8.9 9.6C8.9 7.1 10.4 6 12.2 6C14 6 15.5 7.2 15.5 9C15.5 11.3 12.3 11.6 12.3 14.2', c: 'dark', line: 2.2, noEdge: true },
      { d: circle(12.3, 17.4, 1.3, 8), c: 'dark', noEdge: true },
    ],
    info: [
      { d: poly([[3.4, 3.6], [20.6, 3], [21, 20.6], [3.2, 21]]), c: 'sky' },
      { d: poly([[10.8, 10.2], [13.2, 10.2], [13.3, 18], [10.7, 18]], 0.05), c: 'dark', noEdge: true },
      { d: circle(12, 7.2, 1.4, 8), c: 'dark', noEdge: true },
    ],
    warning: [
      { d: poly([[12, 2.6], [22.2, 20.6], [1.8, 20.6]], 0.15), c: 'gold' },
      { d: poly([[10.9, 8.4], [13.1, 8.4], [12.6, 14.8], [11.4, 14.8]], 0.04), c: 'dark', noEdge: true },
      { d: circle(12, 17.4, 1.2, 8), c: 'dark', noEdge: true },
    ],
    snowflake: snowflakeParts(),
    tree: [
      { d: poly([[10.6, 19.6], [13.4, 19.6], [13.4, 22.6], [10.6, 22.6]], 0.05), c: 'brown' },
      { d: poly([[12, 3.4], [16.8, 9], [14.6, 9], [19.4, 14.8], [16.6, 14.8], [21, 20.2], [3, 20.2], [7.4, 14.8], [4.6, 14.8], [9.4, 9], [7.2, 9]], 0.14), c: 'green' },
      { d: circle(9.6, 12.8, 0.95, 7) + circle(14.6, 16.8, 0.95, 7) + circle(8.4, 18.2, 0.95, 7) + circle(13.4, 10.6, 0.8, 7), c: 'red' },
      { d: star(12, 3.4, 3, 1.25, 5, -90, 0.05), c: 'gold' },
    ],
    heart: [{ d: 'M12 20.6C8 17.1 3.1 13.6 3.1 8.9C3.1 6 5.4 3.9 8 3.9C9.8 3.9 11.2 4.9 12 6.4C12.8 4.9 14.2 3.9 16 3.9C18.6 3.9 20.9 6 20.9 8.9C20.9 13.6 16 17.1 12 20.6Z', c: 'red' }],
    file: [
      { d: poly([[4.4, 3], [14.6, 3], [19.6, 8], [19.6, 21.2], [4.4, 21.2]], 0.1), c: 'white' },
      { d: poly([[14.6, 3], [14.2, 8.4], [19.6, 8]], 0.04), c: 'paper' },
    ],
    swatches: swatchFan(),
    fit: [
      { d: poly([[7.4, 6.6], [16.6, 6.6], [16.6, 17.4], [7.4, 17.4]], 0.15), c: 'red' },
      { d: line([[2.6, 7.4], [2.6, 2.6], [7.4, 2.6]]) + line([[16.6, 2.6], [21.4, 2.6], [21.4, 7.4]]) + line([[21.4, 16.6], [21.4, 21.4], [16.6, 21.4]]) + line([[7.4, 21.4], [2.6, 21.4], [2.6, 16.6]]), c: 'dark', line: 1.6, noEdge: true },
    ],
    pin: [
      { d: poly([[11.2, 13], [12.8, 13], [12.3, 22.4], [11.7, 22.4]], 0.02), c: 'metal' },
      { d: poly([[7, 12.4], [17, 12.4], [15, 9.8], [15, 5.6], [16.4, 3.4], [7.6, 3.4], [9, 5.6], [9, 9.8]], 0.08), c: 'red' },
    ],
    gear: [{ d: gear(), c: 'metal', evenodd: true }],
    camera: [
      { d: poly([[2.6, 7.4], [8, 7.2], [9.4, 4.6], [14.6, 4.6], [16, 7.2], [21.4, 7.4], [21.4, 19.6], [2.6, 19.6]]), c: 'dark' },
      { d: circle(12, 13.2, 4.6, 16), c: 'metal' },
      { d: circle(12, 13.2, 3, 14), c: 'sky' },
      { d: circle(18.4, 9.8, 0.9, 7), c: 'gold', noEdge: true },
    ],
    // (added last: the jitter of the icons above stays exactly as it was)
    sun: [
      {
        d: [0, 1, 2, 3, 4, 5, 6, 7]
          .map((k) => {
            const a = (k * Math.PI) / 4 + 0.2;
            return line([[12 + Math.cos(a) * 7.6, 12 + Math.sin(a) * 7.6], [12 + Math.cos(a) * 10.6, 12 + Math.sin(a) * 10.6]]);
          })
          .join(''),
        c: 'gold',
        line: 1.7,
      },
      { d: circle(12, 12, 5.4, 16), c: 'gold' },
      { d: circle(13.2, 10.8, 1.6, 9), c: 'white', o: 0.45, noEdge: true },
    ],
    window: [
      { d: poly(rect(3.4, 2.6, 17.2, 19)), c: 'brown' },
      { d: poly(rect(5.3, 4.5, 5.8, 6.8), 0.05) + poly(rect(12.9, 4.5, 5.8, 6.8), 0.05) + poly(rect(5.3, 12.9, 5.8, 6.9), 0.05) + poly(rect(12.9, 12.9, 5.8, 6.9), 0.05), c: 'sky' },
      { d: poly([[6.2, 9.6], [9.6, 5.6], [10.4, 6.3], [7, 10.3]], 0.03) + poly([[13.8, 18], [17.2, 14], [18, 14.7], [14.6, 18.7]], 0.03), c: 'white', o: 0.75, noEdge: true },
    ],
    candle: [
      { d: poly([[8.5, 10.4], [15.5, 10.1], [15.7, 21.5], [8.3, 21.7]]), c: 'red' },
      { d: poly([[13.2, 10.2], [15.5, 10.1], [15.6, 14.6], [14.4, 13.8], [13.4, 12.2]], 0.04), c: 'white', o: 0.55 },
      { d: line([[12, 10.3], [12, 8.2]]), c: 'dark', line: 0.8, noEdge: true },
      { d: 'M12 1.9C13.7 4.4 14.8 5.9 14.8 7.4C14.8 9 13.5 10 12 10C10.5 10 9.2 9 9.2 7.4C9.2 5.9 10.3 4.4 12 1.9Z', c: 'orange' },
      { d: 'M12 4.9C12.8 6.1 13.3 6.9 13.3 7.7C13.3 8.5 12.7 9 12 9C11.3 9 10.7 8.5 10.7 7.7C10.7 6.9 11.2 6.1 12 4.9Z', c: 'gold', noEdge: true },
    ],
    'fairy-lights': [
      { d: 'M1.2 6.6Q7 14 12 8.6T22.8 8.4', c: 'dark', line: 0.9, noEdge: true },
      { d: circle(4.4, 12.4, 2.1, 10), c: 'red' },
      { d: circle(9.6, 13.6, 2.1, 10), c: 'gold' },
      { d: circle(15.2, 9.9, 2.1, 10), c: 'green' },
      { d: circle(20.4, 11.6, 2.1, 10), c: 'blue' },
      { d: poly(rect(3.7, 9.2, 1.4, 1.4), 0.02) + poly(rect(8.9, 10.4, 1.4, 1.4), 0.02) + poly(rect(14.5, 6.7, 1.4, 1.4), 0.02) + poly(rect(19.7, 8.4, 1.4, 1.4), 0.02), c: 'metal', noEdge: true },
    ],
    // layer groups (added last: the jitter of the icons above stays exactly as it was)
    // group: three scraps held together by one strip of tape
    group: [
      { d: poly([[3.2, 9.6], [12.4, 8.8], [13, 18.4], [3.8, 19]]), c: 'red' },
      { d: poly([[9.6, 4.2], [19, 5], [18.4, 13.4], [9, 12.8]]), c: 'gold' },
      { d: poly([[10.4, 11.6], [20.6, 12.4], [19.8, 21], [9.8, 20.2]]), c: 'green' },
      { d: poly(rot(rect(5.4, 11.2, 13.2, 3.2), 12, 12.8, -12), 0.08), c: 'tape', o: 0.92 },
    ],
    // ungroup: the same scraps moved apart, without the strip
    ungroup: [
      { d: poly([[1.6, 11.4], [8.8, 10.6], [9.4, 17.6], [2.2, 18.2]]), c: 'red' },
      { d: poly([[8.6, 2.6], [16.4, 3.2], [15.8, 9.6], [8, 9]]), c: 'gold' },
      { d: poly([[14.8, 13.4], [22.4, 14], [21.8, 21.6], [14.2, 21]]), c: 'green' },
    ],
    // caret: a paper wedge with a folded dog-ear; it points right (closed) and the row turns it down (open)
    caret: [
      { d: poly([[7.2, 4.2], [18.6, 12], [7.2, 19.8]], 0.1), c: 'dark' },
      { d: poly([[7.2, 4.2], [11.6, 7.2], [7.2, 9.6]], 0.04), c: 'white', o: 0.5, noEdge: true },
    ],
    // the craft box and what is in it
    craftbox: [
      { d: poly([[3, 10.4], [21, 10.4], [19.8, 21], [4.2, 21]], 0.1), c: 'gold' },
      { d: circle(8, 8.4, 3.6, 12), c: 'red' },
      { d: circle(14.4, 7.6, 4.2, 12), c: 'white' },
      { d: poly([[2.4, 10.4], [21.6, 10.4], [21.4, 13.2], [2.6, 13.2]], 0.06), c: 'green' },
    ],
    cotton: [
      { d: circle(8, 14, 5.2, 12), c: 'white' },
      { d: circle(15.6, 13.6, 5.6, 12), c: 'white' },
      { d: circle(12, 9.4, 5, 12), c: 'white' },
    ],
    button: [
      { d: circle(12, 12, 9, 18), c: 'red' },
      { d: circle(9.6, 9.6, 1.5, 8), c: 'ink' },
      { d: circle(14.4, 9.6, 1.5, 8), c: 'ink' },
      { d: circle(9.6, 14.4, 1.5, 8), c: 'ink' },
      { d: circle(14.4, 14.4, 1.5, 8), c: 'ink' },
    ],
    eyes: [
      { d: circle(7.2, 12, 5.6, 14), c: 'white' },
      { d: circle(16.8, 12, 5.6, 14), c: 'white' },
      { d: circle(8.4, 13.8, 2.8, 10), c: 'ink' },
      { d: circle(17.6, 14, 2.8, 10), c: 'ink' },
    ],
    yarn: [
      { d: circle(10.6, 11.4, 7.6, 16), c: 'red' },
      { d: line([[5, 9.4], [15.8, 8]]), c: 'white', line: 1.2 },
      { d: line([[4.2, 13.6], [16.4, 13]]), c: 'white', line: 1.2 },
      { d: line([[15, 17], [18.4, 20.4], [22, 19.6]]), c: 'red', line: 1.8 },
    ],
    // glitter (added last, same reason): a jar with a red lid, a bed of gold flakes in it and a few flakes falling
    glitter: [
      { d: poly([[4.4, 10.6], [15.6, 10.6], [16.4, 21.4], [3.6, 21.4]], 0.08), c: 'sky', o: 0.9 },
      { d: poly([[4, 21.4], [3.8, 17.2], [7.2, 15.8], [10, 17], [13.2, 15.4], [16.2, 17.2], [16.4, 21.4]], 0.1), c: 'gold' },
      { d: poly([[3.8, 6.6], [16.2, 6.6], [16.2, 10.6], [3.8, 10.6]], 0.06), c: 'red' },
      { d: star(19.2, 4.6, 3, 0.8, 4, -90, 0.05), c: 'gold' },
      { d: star(20, 13.4, 2.4, 0.7, 4, -90, 0.05), c: 'gold' },
      { d: star(10, 2.8, 1.8, 0.5, 4, -90, 0.04), c: 'gold' },
    ],
    // things that move (added last, same reason): an open door, a star out of a pocket, a jumping jack, a wheel behind a window
    flap: [
      { d: poly([[8, 3], [21, 3], [21, 21], [8, 21]], 0.06), c: 'paper' },
      { d: star(15.2, 12, 4.2, 1.8, 5, -90, 0.05), c: 'gold' },
      { d: poly([[8, 3], [8, 21], [2, 23], [2, 5.4]], 0.06), c: 'red' },
      { d: circle(3.8, 14, 0.9, 8), c: 'ink' },
    ],
    pullup: [
      { d: poly([[10, 1.6], [14, 1.6], [14, 14], [10, 14]], 0.05), c: 'paper' },
      { d: star(12, 9, 5.6, 2.4, 5, -90, 0.05), c: 'gold' },
      { d: poly([[3.4, 12.6], [9.6, 12.6], [12, 14.4], [14.4, 12.6], [20.6, 12.6], [20.6, 22.4], [3.4, 22.4]], 0.06), c: 'red' },
    ],
    jack: [
      { d: line([[9.4, 9.6], [4, 4.6]]), c: 'green', line: 3 },
      { d: line([[14.6, 9.6], [20, 4.6]]), c: 'green', line: 3 },
      { d: line([[10.4, 16], [7, 22]]), c: 'green', line: 3 },
      { d: line([[13.6, 16], [17, 22]]), c: 'green', line: 3 },
      { d: poly([[9, 8.4], [15, 8.4], [15.8, 17], [8.2, 17]], 0.06), c: 'red' },
      { d: circle(12, 5.4, 3.5, 12), c: 'skin' },
      { d: line([[12, 17.4], [12, 22.4]]), c: 'ink', line: 0.9 },
    ],
    wheel: [
      { d: circle(12, 12.8, 9.8, 14), c: 'gold' },
      { d: poly([[2, 2], [22, 2], [22, 17.6], [2, 17.6]], 0.05), c: 'red' },
      { d: circle(12, 7.4, 3.5, 12), c: 'paper' },
      { d: star(12, 7.4, 2.6, 1.1, 5, -90, 0.04), c: 'green' },
      { d: circle(12, 13.6, 1.2, 9), c: 'metal' },
    ],
    // needle and thread (added last, same reason): a needle across, red thread through its eye
    thread: [
      { d: poly([[18.6, 3], [21, 5.4], [6.4, 19], [3, 21], [5, 17.6]], 0.03), c: 'metal' },
      { d: line([[18.4, 5.8], [20.6, 10], [15, 11.6], [17.6, 17], [13.4, 19.6], [9.4, 17.8]]), c: 'red', line: 1.7, noEdge: true },
    ],
    // the toy theatre (added last, same reason): a gold-edged front with red curtains tied back over a small stage
    theatre: [
      { d: poly([[2.4, 5.4], [12, 2.2], [21.6, 5.4], [21.4, 21.6], [2.6, 21.6]], 0.08), c: 'blue' },
      { d: poly(rect(5, 7.6, 14, 11.4), 0.05), c: 'dark' },
      { d: poly([[5, 7.6], [10.8, 7.6], [9, 12.4], [6.8, 14.4], [8, 19], [5, 19]], 0.06), c: 'red' },
      { d: poly([[19, 7.6], [13.2, 7.6], [15, 12.4], [17.2, 14.4], [16, 19], [19, 19]], 0.06), c: 'red' },
      { d: star(12, 5, 2, 0.85, 5, -90, 0.04), c: 'gold' },
      { d: poly(rect(3.6, 19.2, 16.8, 1.6), 0.03), c: 'gold' },
    ],
    // the needle tool: a needle stuck in a cork
    pins: [
      { d: poly([[6.2, 13.6], [17.8, 13], [16.8, 21.4], [7.4, 21.8]], 0.04), c: 'brown' },
      { d: poly([[11.4, 4.4], [13, 4.4], [12.6, 15.6], [11.9, 16.4]], 0.02), c: 'metal' },
      { d: poly([[12.2, 1.8], [14.4, 3.4], [12.3, 6], [10, 3.6]], 0.05), c: 'red' },
    ],
    // a torn card, mended: two halves and the seam of gold between
    gold: [
      { d: poly([[3.4, 5], [10.4, 4.6], [13, 9.4], [9.6, 13.2], [12.4, 19.4], [3.8, 19.2]], 0.05), c: 'red' },
      { d: poly([[12.6, 4.6], [20.4, 5], [20.2, 19], [14.6, 19.4], [11.8, 13.2], [15.2, 9.4]], 0.05), c: 'red' },
      { d: poly([[10.2, 4.2], [12.8, 4.2], [15.4, 9.5], [12, 13.2], [14.8, 19.8], [12.2, 19.8], [9.3, 13.2], [12.8, 9.4]], 0.03), c: 'gold' },
    ],
    // through the post: an envelope with a stamp
    post: [
      { d: poly(rect(3, 6, 18, 12.4), 0.04), c: 'brown' },
      { d: poly([[3, 6], [12, 13], [21, 6]], 0.04), c: 'dark' },
      { d: poly(rect(15.4, 13.2, 3.8, 3.4), 0.03), c: 'red' },
    ],
    // a pom-pom: a soft red ball, thin shiny strips standing out all round
    pompom: [
      ...[8, 41, 68, 103, 131, 166, 197, 229, 262, 290, 325].map((a, i) => { const q = (a * Math.PI) / 180, r = i % 3 === 1 ? 9.4 : 10.9; return { d: line([[12 + 5 * Math.cos(q), 12 + 5 * Math.sin(q)], [12 + r * Math.cos(q), 12 + r * Math.sin(q)]]), c: 'red' as const, line: 1.1 }; }),
      { d: circle(12, 12, 7.2, 16), c: 'red' },
      { d: line([[9.4, 8.2], [7.6, 6]]), c: 'white', line: 0.8, noEdge: true, o: 0.75 },
      { d: line([[13.4, 8.6], [14.6, 6.4]]), c: 'white', line: 0.8, noEdge: true, o: 0.75 },
      { d: line([[9, 13.4], [7, 14.4]]), c: 'white', line: 0.8, noEdge: true, o: 0.6 },
    ],
  };
}

const ICONS = build();

export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export function Icon(props: { name: IconName; size?: number; className?: string; title?: string }) {
  const parts = ICONS[props.name] ?? ICONS.star;
  const size = props.size ?? undefined;
  return (
    <svg
      className={`pk-icon pk-icon-${props.name} ${props.className ?? ''}`}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden={props.title ? undefined : true}
      role={props.title ? 'img' : undefined}
      focusable="false"
    >
      {props.title && <title>{props.title}</title>}
      <g filter="url(#pk-icon)">
        {parts.map((p, i) =>
          p.line ? (
            <g key={i} opacity={p.o}>
              {!p.noEdge && <path d={p.d} fill="none" stroke="var(--ic-edge)" strokeWidth={p.line + 0.9} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={p.dash} />}
              <path d={p.d} fill="none" stroke={`var(--ic-${p.c})`} strokeWidth={p.line} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={p.dash} />
            </g>
          ) : (
            <path
              key={i}
              d={p.d}
              fill={`var(--ic-${p.c})`}
              fillRule={p.evenodd ? 'evenodd' : undefined}
              stroke={p.noEdge ? undefined : 'var(--ic-edge)'}
              strokeWidth={p.noEdge ? undefined : 0.55}
              strokeLinejoin="round"
              opacity={p.o}
            />
          ),
        )}
      </g>
    </svg>
  );
}
