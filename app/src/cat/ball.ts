/**
 * The cat's paper ball: a real little solid (a crumpled sphere of 80 facets) turned in 3D and lit from the top left like the
 * card, so that it reads as a ball from every side and not as a round disc with a pie drawn on it. Pure but for the canvas.
 */
import { rand } from './shapes';

type V3 = [number, number, number];

const unit = ([x, y, z]: V3): V3 => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

/** An icosahedron split once: 42 corners, 80 faces, each corner pushed in or out (the folds). */
export function crumple(seed = 7): { verts: V3[]; faces: [number, number, number][] } {
  const t = (1 + Math.sqrt(5)) / 2;
  const verts = ([[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]] as V3[]).map(unit);
  const base = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const mids = new Map<string, number>();
  const mid = (a: number, b: number): number => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    let i = mids.get(key);
    if (i === undefined) mids.set(key, (i = verts.push(unit([verts[a][0] + verts[b][0], verts[a][1] + verts[b][1], verts[a][2] + verts[b][2]])) - 1));
    return i;
  };
  const faces: [number, number, number][] = [];
  for (const [a, b, c] of base) {
    const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
  }
  const r = rand(seed);
  return { verts: verts.map(([x, y, z]): V3 => {
    const k = 1 + r() * 0.3;
    return [x * k, y * k, z * k];
  }), faces };
}

const BALL = crumple();
const TONE = BALL.faces.map((_, i) => rand(100 + i)());
const LIGHT = unit([-0.55, -0.7, 0.55]);
/** The axis it rolls about: mostly into the screen, a little tipped so that new folds come round. */
const AXIS = unit([0.35, 0.2, 0.92]);

export function drawBall(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, x: number, y: number, radius: number, roll: number): void {
  const cos = Math.cos(roll), sin = Math.sin(roll);
  const [ux, uy, uz] = AXIS;
  const pts = BALL.verts.map(([a, b, c]): V3 => {
    const d = (ux * a + uy * b + uz * c) * (1 - cos);
    return [a * cos + (uy * c - uz * b) * sin + ux * d, b * cos + (uz * a - ux * c) * sin + uy * d, c * cos + (ux * b - uy * a) * sin + uz * d];
  });
  g.save();
  // where it rests: a soft dark patch under it
  g.fillStyle = 'rgba(30,18,8,0.14)';
  for (const k of [1.15, 0.85]) {
    g.beginPath();
    g.ellipse(x + radius * 0.3, y + radius * 0.82, radius * k, radius * 0.34 * k, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.lineJoin = 'round';
  const seen = BALL.faces
    .map((f, j) => {
      const [p, q, s] = f.map((i) => pts[i]);
      const e: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], h: V3 = [s[0] - p[0], s[1] - p[1], s[2] - p[2]];
      let n = unit([e[1] * h[2] - e[2] * h[1], e[2] * h[0] - e[0] * h[2], e[0] * h[1] - e[1] * h[0]]);
      if (n[0] * p[0] + n[1] * p[1] + n[2] * p[2] < 0) n = [-n[0], -n[1], -n[2]];
      return { face: j, tri: [p, q, s], n, depth: p[2] + q[2] + s[2] };
    })
    .filter((f) => f.n[2] > -0.15)
    .sort((a, b) => a.depth - b.depth);
  for (const f of seen) {
    const lit = Math.max(0, f.n[0] * LIGHT[0] + f.n[1] * LIGHT[1] + f.n[2] * LIGHT[2]);
    // a crumpled sheet: neighbouring folds catch the light differently
    const v = Math.max(120, Math.min(254, Math.round(146 + 106 * lit + TONE[f.face] * 20)));
    g.fillStyle = g.strokeStyle = `rgb(${v},${v - 3},${v - 12 + Math.round(6 * lit)})`;
    g.beginPath();
    f.tri.forEach(([px, py]) => g.lineTo(x + px * radius, y + py * radius));
    g.closePath();
    g.fill();
    // (closes the hairline seams between facets)
    g.lineWidth = 0.8;
    g.stroke();
    // the sharp folds
    if (TONE[f.face] > 0.45) {
      g.strokeStyle = 'rgba(92,82,66,0.55)';
      g.lineWidth = Math.max(0.7, radius / 26);
      g.beginPath();
      g.moveTo(x + f.tri[0][0] * radius, y + f.tri[0][1] * radius);
      g.lineTo(x + f.tri[1][0] * radius, y + f.tri[1][1] * radius);
      g.stroke();
    }
  }
  g.restore();
}
