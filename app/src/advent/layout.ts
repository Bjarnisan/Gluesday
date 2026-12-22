/**
 * Where the doors go. Pure. Everything in mm of the card. A door is cut INTO the card (its front is the picture itself), so the
 * only things a door hides are its own cut lines and the paper number: those keep off the faces and the greeting.
 */
export type Box = [number, number, number, number]; // x0, y0, x1, y1
export type Hinge = 'left' | 'right' | 'top' | 'bottom' | 'double';

export interface DoorPlan {
  /** 1..n, in the order they open; n is the big one. */
  day: number;
  /** The number glued on it (at Daycare two doors may share one). */
  label: number;
  hinge: Hinge;
  box: Box;
  /** Corners, clockwise from top left. */
  poly: [number, number][];
  /** Turn of the number, radians. */
  tilt: number;
  /** Middle of the number. */
  at: [number, number];
}

export interface LayoutOptions {
  /** Faces and words. */
  keepClear: readonly Box[];
  skill: number;
  seed: number;
  doors: number;
  /** Doors the owner dragged: their middle, fractions of the card. Only doors in their way move. */
  moved?: Record<string, readonly [number, number]>;
}

export function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const overlap = (a: Box, b: Box): number => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const margin = (w: number, h: number) => Math.min(w, h) * 0.035;

/** Too close: paper must be left between two doors. */
const crowds = (a: Box, b: Box): boolean => overlap([a[0] - 4.5, a[1] - 2.4, a[2] + 4.5, a[3] + 2.4], b) > 0;

/**
 * The doors' places, the big one first. They are spread as evenly as the card allows; if they cannot all keep clear, all get
 * smaller and may lie a little on what should stay clear (never on each other). A dragged door (`to`, by index) goes where it
 * was put; only the doors in its way move, to the nearest free place.
 */
function places(w: number, h: number, o: LayoutOptions, to: (i: number) => readonly [number, number] | undefined): Box[] {
  const n = o.doors;
  // fewer doors are bigger ones, up to a point
  let base = Math.min(Math.sqrt((w * h * 0.4) / (n + 3)), Math.min(w, h) * 0.21);
  const m = margin(w, h);
  const step = Math.max(1.5, Math.min(w, h) / 70);
  for (let attempt = 0; ; attempt++) {
    const r = rng(o.seed);
    const sizes = Array.from({ length: n }, (_, i) => [base * (i === 0 ? 1.75 : 0.92 + r() * 0.14), base * (i === 0 ? 1.7 : 1.05 + r() * 0.16)] as const);
    // after many tries what should stay clear is given up rather than a door
    const give = attempt < 16 ? attempt * 0.012 : (attempt - 15) * 0.12;
    const best = (i: number, taken: readonly Box[], score: (box: Box, hidden: number) => number): Box | null => {
      const [dw, dh] = sizes[i];
      let found: Box | null = null;
      let top = -Infinity;
      for (let y = m; y + dh <= h - m; y += step) {
        for (let x = m; x + dw <= w - m; x += step) {
          const box: Box = [x, y, x + dw, y + dh];
          if (taken.some((p) => crowds(box, p))) continue;
          const hidden = o.keepClear.reduce((s, k) => s + overlap(box, k), 0) / (dw * dh);
          if (hidden > give) continue;
          const s = score(box, hidden);
          if (s > top) {
            top = s;
            found = box;
          }
        }
      }
      return found;
    };
    // first as if nothing had been dragged: the big door low in the middle, each next one where there is most room
    const free: Box[] = [];
    for (let i = 0; i < n; i++) {
      const box = best(i, free, (b, hidden) => {
        const [cx, cy] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
        if (i === 0) return -Math.hypot(cx - w / 2, cy - h * 0.64) - hidden * 4000;
        let near = Math.min(cx, w - cx, cy, h - cy) * 1.9;
        for (const p of free) near = Math.min(near, Math.hypot((p[0] + p[2]) / 2 - cx, (p[1] + p[3]) / 2 - cy));
        return near - hidden * 60 + r() * 1.5;
      });
      if (!box) break;
      free.push(box);
    }
    if (free.length === n) {
      // then the dragged ones, and whatever is now in their way
      const out: (Box | null)[] = free.map(() => null);
      const taken: Box[] = [];
      const put = (i: number, box: Box) => void ((out[i] = box), taken.push(box));
      for (let i = 0; i < n; i++) {
        const want = to(i);
        if (!want) continue;
        const box = movedBox([0, 0, ...sizes[i]], want, w, h);
        if (!taken.some((p) => crowds(box, p))) put(i, box);
      }
      for (let i = 0; i < n; i++) if (!out[i] && !to(i) && !taken.some((p) => crowds(free[i], p))) put(i, free[i]);
      for (let i = 0; i < n; i++) {
        if (out[i]) continue;
        const want = to(i);
        const [px, py] = want ? [want[0] * w, want[1] * h] : [(free[i][0] + free[i][2]) / 2, (free[i][1] + free[i][3]) / 2];
        const box = best(i, taken, (b) => -Math.hypot((b[0] + b[2]) / 2 - px, (b[1] + b[3]) / 2 - py));
        if (!box) break;
        put(i, box);
      }
      if (out.every(Boolean)) return out as Box[];
    }
    if (attempt > 60) throw new Error('This card is too narrow for so many doors');
    base *= attempt < 30 ? 0.955 : 0.9;
  }
}

/** A dragged door stays wholly on the card. */
export function movedBox(box: Box, to: readonly [number, number], w: number, h: number): Box {
  const [bw, bh] = [box[2] - box[0], box[3] - box[1]];
  const m = margin(w, h) * 0.5;
  const x = Math.max(m, Math.min(w - m - bw, to[0] * w - bw / 2));
  const y = Math.max(m, Math.min(h - m - bh, to[1] * h - bh / 2));
  return [x, y, x + bw, y + bh];
}

export function layoutDoors(w: number, h: number, o: LayoutOptions): DoorPlan[] {
  const n = o.doors;
  const r = rng(o.seed ^ 0x5eed);
  const careless = Math.max(0, 1 - o.skill * 2); // 1 at Daycare, 0 from Weekend crafter up
  // numbers in no order, as on a real calendar
  const days = Array.from({ length: n - 1 }, (_, i) => i + 1);
  for (let i = days.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [days[i], days[j]] = [days[j], days[i]];
  }
  const all = [n, ...days];
  const boxes = places(w, h, o, (i) => o.moved?.[String(all[i])]);
  const doors: DoorPlan[] = boxes.map((box, i) => {
    const day = all[i];
    const own = rng(o.seed + day * 7919); // so that dragging one door changes no other's look
    const [x0, y0, x1, y1] = box;
    const off = () => (own() - 0.5) * (0.25 + 2.2 * careless);
    const poly: [number, number][] = [
      [x0 + off(), y0 + off()],
      [x1 + off(), y0 + off()],
      [x1 + off(), y1 + off()],
      [x0 + off(), y1 + off()],
    ];
    const big = day === n;
    const tilt = (own() - 0.5) * (0.1 + 0.6 * careless);
    const jx = (own() - 0.5) * (0.08 + 0.25 * careless);
    const jy = (own() - 0.5) * (0.08 + 0.25 * careless);
    const at: [number, number] = [(x0 + x1) / 2 + jx * (x1 - x0), (y0 + y1) / 2 + (big ? 0 : jy * (y1 - y0))];
    // it swings to the side with more room, so that it stands over no number
    const room = (dir: -1 | 1) => {
      let near = dir < 0 ? x0 : w - x1;
      for (const p of boxes) if (p !== box && p[3] > y0 && p[1] < y1 && (dir < 0 ? p[2] <= x0 : p[0] >= x1)) near = Math.min(near, dir < 0 ? x0 - p[2] : p[0] - x1);
      return near;
    };
    const lr = room(-1) - room(1);
    const hinge: Hinge = big ? 'double' : Math.abs(lr) > 1 ? (lr > 0 ? 'left' : 'right') : (x0 + x1) / 2 < w / 2 ? 'left' : 'right';
    return { day, label: day, hinge, box, poly, tilt, at };
  });
  doors.sort((a, b) => a.day - b.day);
  if (careless > 0.6 && n >= 5) {
    // Daycare: two doors have the same number, and one opens the wrong way
    const a = Math.floor(n / 3);
    doors[Math.floor((2 * n) / 3)].label = a + 1;
    doors[a === 0 ? 1 : a + 1].hinge = 'top';
  }
  return doors;
}
