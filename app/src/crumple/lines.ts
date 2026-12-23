/** The crease lines of a crumpled sheet: hinges that were bent sharply in the ball, joined into ridges. Pure. */
export interface Creased {
  /** material mm, card centre, y up */
  mat: ArrayLike<number>;
  /** per hinge: opposite, opposite, edge a, edge b */
  bend: ArrayLike<number>;
  /** per hinge: the sharpest it was bent (rad) */
  peak: ArrayLike<number>;
}

export interface CreaseLine {
  /** material mm */
  pts: [number, number][];
  /** The mesh points they stand for. */
  ids: number[];
  /** 0..1, how sharply the sheet was bent there */
  s: number;
  mountain: boolean;
}

/** Joins the yielded mesh edges into ridge lines and takes the mesh's zigzag out of them. */
export function creaseLines(st: Creased): CreaseLine[] {
  const adj = new Map<number, { to: number; e: number }[]>();
  const strength = new Float32Array(st.peak.length);
  for (let e = 0; e < st.peak.length; e++) {
    const s = Math.min(1, (Math.abs(st.peak[e]) - 0.42) / 1.5);
    if (s <= 0) continue;
    strength[e] = s;
    const a = st.bend[e * 4 + 2];
    const b = st.bend[e * 4 + 3];
    (adj.get(a) ?? adj.set(a, []).get(a)!).push({ to: b, e });
    (adj.get(b) ?? adj.set(b, []).get(b)!).push({ to: a, e });
  }
  const used = new Uint8Array(st.peak.length);
  const order = [...strength.keys()].filter((e) => strength[e] > 0).sort((a, b) => strength[b] - strength[a]);
  const m = st.mat;
  const lines: CreaseLine[] = [];
  /** the straightest unused continuation from `at`, coming from `from` */
  const next = (from: number, at: number) => {
    let best: { to: number; e: number } | null = null;
    let bc = 0.45;
    const dx = m[at * 2] - m[from * 2];
    const dy = m[at * 2 + 1] - m[from * 2 + 1];
    for (const c of adj.get(at) ?? []) {
      if (used[c.e]) continue;
      const ex = m[c.to * 2] - m[at * 2];
      const ey = m[c.to * 2 + 1] - m[at * 2 + 1];
      const cos = (dx * ex + dy * ey) / (Math.hypot(dx, dy) * Math.hypot(ex, ey) || 1) + strength[c.e] * 0.15;
      if (cos > bc) (bc = cos), (best = c);
    }
    return best;
  };
  for (const e0 of order) {
    if (used[e0]) continue;
    used[e0] = 1;
    const ids = [st.bend[e0 * 4 + 2], st.bend[e0 * 4 + 3]];
    let sum = strength[e0];
    let sign = Math.sign(st.peak[e0]) * strength[e0];
    let count = 1;
    for (const end of [0, 1]) {
      for (;;) {
        const k = ids.length;
        const c = end ? next(ids[1], ids[0]) : next(ids[k - 2], ids[k - 1]);
        if (!c) break;
        used[c.e] = 1;
        sum += strength[c.e];
        sign += Math.sign(st.peak[c.e]) * strength[c.e];
        count++;
        if (end) ids.unshift(c.to);
        else ids.push(c.to);
      }
    }
    if (count < 3) continue;
    const pts = ids.map((i) => [m[i * 2], m[i * 2 + 1]] as [number, number]);
    for (let it = 0; it < 4; it++)
      for (let i = 1; i < pts.length - 1; i++) pts[i] = [(pts[i - 1][0] + 2 * pts[i][0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * pts[i][1] + pts[i + 1][1]) / 4];
    lines.push({ pts, ids, s: (sum / count) * Math.min(1, 0.45 + count / 14), mountain: sign > 0 });
  }
  return lines;
}

/** Paper folds along a ruler: where the mesh lets a line wander less than this (mm) it does not turn. */
const RULER_MM = 0.75;
/** The same lines, straight from one place where folds meet to the next, or to where they really turn. The strongest are laid first; a weaker one keeps the places it shares with them. */
export function straightened(lines: readonly CreaseLine[]): CreaseLine[] {
  const at = new Map<number, [number, number]>();
  const out: CreaseLine[] = [];
  for (const line of [...lines].sort((a, b) => b.s * b.ids.length - a.s * a.ids.length)) {
    const { ids } = line, p = ids.map((i, k) => at.get(i) ?? line.pts[k]), keep = new Uint8Array(p.length);
    const cut = (a: number, b: number): void => {
      if (b - a < 2) return;
      const [x, y] = p[a], dx = p[b][0] - x, dy = p[b][1] - y, l = Math.hypot(dx, dy) || 1;
      let far = 0, top = 0;
      for (let k = a + 1; k < b; k++) { const d = Math.abs((p[k][0] - x) * dy - (p[k][1] - y) * dx) / l * (at.has(ids[k]) ? 4 : 1); if (d > far) (far = d), (top = k); }
      if (far > RULER_MM) { keep[top] = 1; cut(a, top); cut(top, b); return; }
      for (let k = a + 1; k < b; k++) { const u = Math.min(1, Math.max(0, ((p[k][0] - x) * dx + (p[k][1] - y) * dy) / (l * l))); p[k] = [x + dx * u, y + dy * u]; }
    };
    cut(0, p.length - 1);
    ids.forEach((i, k) => { if (!at.has(i)) at.set(i, p[k]); });
    out.push({ ...line, pts: p });
  }
  return out;
}
