/** EXPERIMENT (crumple it): the precomputed story (scripts/crumple-sim.mjs) and the crease lines taken from it. Pure. */
export interface StoryFrame {
  phase: 'squeeze' | 'open' | 'smooth';
  t: number;
  palm: [number, number, number];
  pos: Float32Array;
  crease: Float32Array;
}
export interface Story {
  n: number;
  seconds: number;
  mat: Float32Array;
  tris: Uint32Array;
  bend: Uint32Array;
  peak: Float32Array;
  rest: Float32Array;
  frames: StoryFrame[];
}

export function parseStory(buf: ArrayBuffer): Story {
  const hl = new DataView(buf).getUint32(0, true);
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
  let o = 4 + hl;
  const f32 = (len: number) => {
    const a = new Float32Array(buf, o, len);
    o += len * 4;
    return a;
  };
  const u32 = (len: number) => {
    const a = new Uint32Array(buf, o, len);
    o += len * 4;
    return a;
  };
  const mat = f32(h.n * 2);
  const tris = u32(h.tris);
  const bend = u32(h.bend * 4);
  const peak = f32(h.bend);
  const rest = f32(h.bend);
  const frames = (h.frames as Omit<StoryFrame, 'pos' | 'crease'>[]).map((m) => ({ ...m, pos: f32(h.n * 3), crease: f32(h.n) }));
  return { n: h.n, seconds: h.seconds, mat, tris, bend, peak, rest, frames };
}

export interface CreaseLine {
  /** material mm */
  pts: [number, number][];
  /** 0..1, how sharply the sheet was bent there */
  s: number;
  mountain: boolean;
}

/** Joins the yielded mesh edges into ridge lines and takes the mesh's zigzag out of them. */
export function creaseLines(st: Story): CreaseLine[] {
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
    lines.push({ pts, s: (sum / count) * Math.min(1, 0.45 + count / 14), mountain: sign > 0 });
  }
  return lines;
}
