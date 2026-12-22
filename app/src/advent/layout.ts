/**
 * Where the 24 doors go. Pure. Everything in mm of the card. A door is cut INTO the card (its front is the picture itself), so the
 * only things a door hides are its own cut lines and the paper number: those keep off the faces and the greeting.
 */
export type Box = [number, number, number, number]; // x0, y0, x1, y1
export type Hinge = 'left' | 'right' | 'top' | 'bottom' | 'double';

export interface DoorPlan {
  /** The day it opens. */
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

export function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const overlap = (a: Box, b: Box): number => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

export function layoutDoors(w: number, h: number, keepClear: readonly Box[], skill: number, seed: number): DoorPlan[] {
  const r = rng(seed);
  const careless = Math.max(0, 1 - skill * 2); // 1 at Daycare, 0 from Weekend crafter up
  let base = Math.sqrt((w * h * 0.4) / 27);
  let placed: Box[] = [];
  let found = false;
  // the big door first; if they do not all fit, everything gets a little smaller and may touch what should stay clear a little
  for (let attempt = 0; attempt < 14 && !found; attempt++) {
    placed = [];
    const give = attempt * 0.012;
    for (let i = 0; i < 24; i++) {
      const big = i === 0;
      const dw = base * (big ? 1.75 : 0.92 + r() * 0.14);
      const dh = base * (big ? 1.7 : 1.05 + r() * 0.16);
      const margin = Math.min(w, h) * 0.035;
      let best: Box | null = null;
      let bestScore = -Infinity;
      for (let y = margin; y + dh <= h - margin; y += 2) {
        for (let x = margin; x + dw <= w - margin; x += 2) {
          const box: Box = [x, y, x + dw, y + dh];
          const gap: Box = [x - 4.5, y - 2.4, x + dw + 4.5, y + dh + 2.4];
          if (placed.some((p) => overlap(gap, p) > 0)) continue;
          const hidden = keepClear.reduce((s, k) => s + overlap(box, k), 0) / (dw * dh);
          if (hidden > give) continue;
          let near = Infinity;
          for (const p of placed) near = Math.min(near, Math.hypot((p[0] + p[2]) / 2 - x - dw / 2, (p[1] + p[3]) / 2 - y - dh / 2));
          // the big door low in the middle; the others as far from each other as they can be
          const score = big ? -Math.hypot(x + dw / 2 - w / 2, y + dh / 2 - h * 0.64) - hidden * 4000 : placed.length === 1 ? r() * 100 : -near * 0.25 - y * 0.02 - x * 0.01 - hidden * 60 + r() * 2.5;
          if (score > bestScore) {
            bestScore = score;
            best = box;
          }
        }
      }
      if (!best) break;
      placed.push(best);
    }
    found = placed.length === 24;
    if (!found) base *= 0.955;
  }
  if (!found) throw new Error('There is no room for 24 doors on this card');

  // days in no order, as on a real calendar
  const days = Array.from({ length: 23 }, (_, i) => i + 1);
  for (let i = days.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [days[i], days[j]] = [days[j], days[i]];
  }
  const all = [24, ...days];
  const doors: DoorPlan[] = placed.map((box, i) => {
    const day = all[i];
    const [x0, y0, x1, y1] = box;
    const off = () => (r() - 0.5) * (0.25 + 2.2 * careless);
    const poly: [number, number][] = [
      [x0 + off(), y0 + off()],
      [x1 + off(), y0 + off()],
      [x1 + off(), y1 + off()],
      [x0 + off(), y1 + off()],
    ];
    const big = day === 24;
    const tilt = (r() - 0.5) * (0.1 + 0.6 * careless);
    const at: [number, number] = [(x0 + x1) / 2 + (r() - 0.5) * (x1 - x0) * (0.08 + 0.25 * careless), big ? y0 + (y1 - y0) * 0.5 : (y0 + y1) / 2 + (r() - 0.5) * (y1 - y0) * (0.08 + 0.25 * careless)];
    // it swings to the side with more room, so that it stands over no number
    const room = (dir: -1 | 1) => {
      let near = dir < 0 ? x0 : w - x1;
      for (const p of placed) if (p !== box && p[3] > y0 && p[1] < y1 && (dir < 0 ? p[2] <= x0 : p[0] >= x1)) near = Math.min(near, dir < 0 ? x0 - p[2] : p[0] - x1);
      return near;
    };
    const lr = room(-1) - room(1);
    const hinge: Hinge = big ? 'double' : Math.abs(lr) > 1 ? (lr > 0 ? 'left' : 'right') : (x0 + x1) / 2 < w / 2 ? 'left' : 'right';
    return { day, label: day, hinge, box, poly, tilt, at };
  });
  if (careless > 0.6) {
    // Daycare: two doors have the same number, and one opens the wrong way
    const seven = doors.find((d) => d.day === 7)!;
    const twin = doors.find((d) => d.day === 17)!;
    twin.label = seven.label;
    doors.find((d) => d.day === 9)!.hinge = 'top';
  }
  return doors.sort((a, b) => a.day - b.day);
}
