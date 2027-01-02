/**
 * How a hard coat of print breaks over a fold (build/worn.ts, CUT-248): glossy photo paper, gift wrap, a thickly printed card. The coat can not bend, so along a sharp fold it
 * splits into hairlines of bare paper, 0.05 to 0.2 mm wide. None of them is straight or of even width: each goes from grain to grain with small corners, leaves the fold a little
 * here and there, breaks off and begins again beside where it ended; short cracks branch off to the side, and where folds meet they join into a small net. Between the folds the
 * coat holds.
 *
 * Given a fold as points with how hard it bent there, for the folds of a wrinkled sheet (foldLines.ts) as for one that was pressed. Pure and seeded.
 */
import { mulberry32 } from '../util/random';

/** Points STEP_MM apart (mm), and how hard the coat was bent at each, 0..1: below BREAKS it holds. */
export interface Bent { x: ArrayLike<number>; y: ArrayLike<number>; hard: ArrayLike<number>; /** 1 where another fold crosses it: there the cracks of both make a small net. */ meets?: ArrayLike<number> }
export const STEP_MM = 0.25;
/** One hairline: its corners (mm) and how wide it gapes at each, mm. */
export interface Crack { x: number[]; y: number[]; wide: number[]; side: boolean }
/** A bit of the print that came off beside a crack: its corners, mm. Never round: a coat breaks along straight lines. */
export interface Flake { x: number[]; y: number[] }
/**
 * How a fold breaks what lies on it. A thin coat over the many folds of a wrinkled sheet: fine hairlines, close together. `PRESSED`: one fold that was pressed flat in a thick printed
 * sheet: one wider line, whole again for most of its length, and flakes off beside it.
 */
export interface Way { thinnest: number; widest: number; /** This share of a fold is open at the least and at the most, where given. */ open?: readonly [number, number]; flakes: number; strands: number; side: number }
export const COAT: Way = { thinnest: 0.045, widest: 0.21, flakes: 0, strands: 3, side: 1 }, PRESSED: Way = { thinnest: 0.08, widest: 0.3, open: [0.1, 0.35], flakes: 0.8, strands: 2, side: 1.1 };
const BREAKS = 0.2;
const CROWD_MM = 0.45;

/** `off`: gets the flakes. */
export function cracksOf(folds: readonly Bent[], seed: number, way: Way = COAT, off?: Flake[]): Crack[] {
  const { thinnest: THINNEST, widest: WIDEST } = way;
  const out: Crack[] = [], crowds = new Map<number, number>(), cell = (x: number, y: number): number => Math.floor(y / CROWD_MM) * 65536 + Math.floor(x / CROWD_MM);
  /** How many cracks run through the spot where this is: the coat between them holds by itself. */
  const crowd = (x: number, y: number): number => crowds.get(cell(x, y)) ?? 0;
  const put = (c: Crack): void => {
    out.push(c);
    const mine = new Set<number>();
    for (let i = 0; i + 1 < c.x.length; i++) for (let t = 0; t <= 1; t += 0.34) mine.add(cell(c.x[i] + t * (c.x[i + 1] - c.x[i]), c.y[i] + t * (c.y[i + 1] - c.y[i])));
    for (const k of mine) crowds.set(k, (crowds.get(k) ?? 0) + 1);
  };
  for (const [n, f] of folds.entries()) {
    const rnd = mulberry32((seed ^ Math.imul(n + 1, 0x9e3779b1)) >>> 0), last = f.x.length - 1;
    if (last < 2) continue;
    /** Where the fold is so many mm along it, which way it runs, and how hard it bent. */
    const at = (mm: number): [number, number, number, number, number] => {
      const q = Math.min(last - 1e-3, Math.max(0, mm / STEP_MM)), i = Math.floor(q), t = q - i, a = Math.max(0, i - 1), b = Math.min(last, i + 2), dx = f.x[b] - f.x[a], dy = f.y[b] - f.y[a], l = Math.hypot(dx, dy) || 1;
      return [f.x[i] * (1 - t) + f.x[i + 1] * t, f.y[i] * (1 - t) + f.y[i + 1] * t, dx / l, dy / l, f.hard[i] * (1 - t) + f.hard[i + 1] * t];
    };
    const long = last * STEP_MM, meets = (mm: number): number => f.meets?.[Math.min(last, Math.max(0, Math.round(mm / STEP_MM)))] ?? 0;
    /** A crack that branches off at (x, y) into the direction (dx, dy). */
    const branch = (x: number, y: number, dx: number, dy: number, hard: number, deep: number): void => {
      if (crowd(x + 0.3 * dx, y + 0.3 * dy) > 2) return;
      const far = Math.min(2.2, 0.3 - Math.log(1 - 0.97 * rnd()) * (0.18 + 0.32 * hard)) * (deep ? 0.6 : 1), crack: Crack = { x: [x], y: [y], wide: [THINNEST + (0.7 * (WIDEST - THINNEST)) * hard * (0.5 + 0.5 * rnd())], side: true };
      let gone = 0, turn = (rnd() - 0.5) * 0.5;
      while (gone < far) {
        const d = 0.14 + 0.3 * rnd(), c = Math.cos(turn), s = Math.sin(turn);
        x += d * (dx * c - dy * s); y += d * (dx * s + dy * c);
        gone += d;
        // (into another crack it runs, and ends there)
        if (gone > 0.3 && crowd(x, y) > 1) { crack.x.push(x); crack.y.push(y); crack.wide.push(THINNEST); break; }
        turn = 0.35 * turn + (rnd() - 0.5) * 1.3;
        crack.x.push(x); crack.y.push(y); crack.wide.push(Math.max(0.045, crack.wide[0] * (1 - gone / far) + 0.02 * rnd()));
        if (deep < 2 && rnd() < 0.16 * hard) { const a = (rnd() < 0.5 ? -1 : 1) * (0.5 + 0.7 * rnd()), C = Math.cos(a), S = Math.sin(a); branch(x, y, dx * C - dy * S, dx * S + dy * C, hard * 0.7, deep + 1); }
      }
      put(crack);
    };
    // the main hairline, and where the fold is very sharp one or two beside it
    for (let strand = 0; strand < way.strands; strand++) {
      const least = BREAKS + 0.27 * strand, aside = strand ? (strand === 1 ? 1 : -1) * (0.3 + 0.35 * rnd()) : 0;
      let mm = rnd() * 1.2, off = aside;
      while (mm < long) {
        // (1 to 6 mm of it, longer where the fold is sharp; then the coat holds for a bit)
        const hard0 = at(mm)[4], run = (strand ? 0.7 : 1) * (1 + 4.6 * rnd() ** 1.5 * Math.min(1, 0.35 + hard0)), end = Math.min(long, mm + run), crack: Crack = { x: [], y: [], wide: [], side: false };
        const fat = 0.45 + 0.55 * rnd();
        for (let s = mm; s <= end; ) {
          const [x, y, dx, dy, hard] = at(s);
          // (folds that lie close together share one net)
          if (hard < least || (strand && crowd(x - off * dy, y + off * dx) > 2)) { if (crack.x.length > 2) break; crack.x.length = crack.y.length = crack.wide.length = 0; s += 0.3; continue; }
          // (from grain to grain; now and then it leaves the fold by half a mm)
          off += (rnd() - 0.5) * 0.2 + 0.16 * (aside - off) + (rnd() < 0.05 ? (rnd() - 0.5) * 0.7 : 0);
          const near = Math.min(1, (s - mm) / 0.5, (end - s) / 0.5);
          crack.x.push(x - off * dy); crack.y.push(y + off * dx);
          crack.wide.push(Math.max(0.045, (THINNEST + (WIDEST - THINNEST) * Math.min(1, 1.15 * hard) * fat * (0.2 + 0.95 * rnd() ** 1.3)) * (0.35 + 0.65 * near)));
          // (side cracks: more of them the harder the bend)
          if (rnd() < (0.03 + 0.11 * hard * hard) * way.side + 0.3 * meets(s)) { const a = (rnd() < 0.5 ? -1 : 1) * (Math.PI / 6 + (Math.PI / 3) * rnd()) + (rnd() < 0.5 ? Math.PI : 0), c = Math.cos(a), q = Math.sin(a); branch(x - off * dy, y + off * dx, dx * c - dy * q, dx * q + dy * c, hard, 0); }
          s += 0.12 + 0.34 * rnd();
        }
        if (crack.x.length > 2) put(crack);
        // (then the print holds for a bit; of a pressed fold for most of it)
        const gap = meets(end) > 0.3 ? 0.15 + 0.5 * rnd() : way.open ? run * (1 / (way.open[0] + (way.open[1] - way.open[0]) * Math.min(1, hard0)) - 1) * (0.5 + rnd()) : 0.25 + 1.5 * rnd() * (1.25 - Math.min(1, hard0));
        mm = end + gap + (strand ? 1.5 * rnd() : 0);
        off += (rnd() - 0.5) * 0.3;
      }
    }
    // flakes that came off beside the line: small, most of them close to it, more where it is open
    if (off) for (let mm = rnd(); mm < long; mm += 0.5 - Math.log(1 - 0.98 * rnd()) * (2.2 - 1.6 * at(mm)[4])) {
      const [x, y, dx, dy, hard] = at(mm);
      if (hard < BREAKS || rnd() > way.flakes * (0.35 + 0.65 * hard)) continue;
      const side = (rnd() < 0.5 ? -1 : 1) * 0.95 * rnd() ** 2.2, size = 0.07 + 0.2 * rnd() ** 2 * (0.5 + 0.5 * hard), corners = 3 + Math.floor(2.6 * rnd()), turn = rnd() * 2 * Math.PI, flat = 0.5 + 0.5 * rnd(), flake: Flake = { x: [], y: [] };
      for (let k = 0; k < corners; k++) { const a = turn + ((k + 0.5 * (rnd() - 0.5)) / corners) * 2 * Math.PI, r = size * (0.7 + 0.5 * rnd()), u = r * Math.cos(a), v = flat * r * Math.sin(a); flake.x.push(x - side * dy + u * dx - v * dy); flake.y.push(y + side * dx + u * dy + v * dx); }
      off.push(flake);
    }
  }
  return out;
}

/** How much of a dot of `dotMm` is bare, asked spot by spot (mm), on a sheet of w x h mm. Null: nothing broke. */
export function crackedAt(cracks: readonly Crack[], w: number, h: number, flakes: readonly Flake[] = []): ((x: number, y: number, dotMm: number) => number) | null {
  if (!cracks.length && !flakes.length) return null;
  const NEAR = 0.8, W = Math.ceil(w / NEAR) + 1, H = Math.ceil(h / NEAR) + 1, cells: (number[] | undefined)[] = new Array(W * H), all: number[] = [], PAD = 0.3;
  for (const c of cracks) for (let i = 0; i + 1 < c.x.length; i++) {
    const at = all.length;
    all.push(c.x[i], c.y[i], c.x[i + 1] - c.x[i], c.y[i + 1] - c.y[i], c.wide[i] / 2, (c.wide[i + 1] - c.wide[i]) / 2);
    const x0 = Math.floor((Math.min(c.x[i], c.x[i + 1]) - PAD) / NEAR), x1 = Math.floor((Math.max(c.x[i], c.x[i + 1]) + PAD) / NEAR), y0 = Math.floor((Math.min(c.y[i], c.y[i + 1]) - PAD) / NEAR), y1 = Math.floor((Math.max(c.y[i], c.y[i + 1]) + PAD) / NEAR);
    for (let b = Math.max(0, y0); b <= Math.min(H - 1, y1); b++) for (let a = Math.max(0, x0); a <= Math.min(W - 1, x1); a++) (cells[b * W + a] ??= []).push(at);
  }
  const bits: (number[] | undefined)[] = [];
  for (const [n, f] of flakes.entries()) for (let b = Math.max(0, Math.floor((Math.min(...f.y) - PAD) / NEAR)); b <= Math.min(H - 1, Math.floor((Math.max(...f.y) + PAD) / NEAR)); b++) for (let a = Math.max(0, Math.floor((Math.min(...f.x) - PAD) / NEAR)); a <= Math.min(W - 1, Math.floor((Math.max(...f.x) + PAD) / NEAR)); a++) (bits[b * W + a] ??= []).push(n);
  return (x, y, dotMm) => {
    const list = x >= 0 && y >= 0 && x <= w && y <= h ? cells[Math.floor(y / NEAR) * W + Math.floor(x / NEAR)] : undefined;
    const near = flakes.length && x >= 0 && y >= 0 && x <= w && y <= h ? bits[Math.floor(y / NEAR) * W + Math.floor(x / NEAR)] : undefined;
    if (!list && !near) return 0;
    let most = 0;
    for (const n of near ?? []) {
      const f = flakes[n], m = f.x.length;
      // (how far inside all of its sides: its corners turn with the sheet, y down)
      let inside = Infinity;
      for (let k = 0; k < m; k++) { const ax = f.x[k], ay = f.y[k], bx = f.x[(k + 1) % m] - ax, by = f.y[(k + 1) % m] - ay; inside = Math.min(inside, (bx * (y - ay) - by * (x - ax)) / (Math.hypot(bx, by) || 1)); }
      most = Math.max(most, Math.min(1, Math.max(0, inside / dotMm + 0.5)));
    }
    for (const o of list ?? []) {
      const px = x - all[o], py = y - all[o + 1], dx = all[o + 2], dy = all[o + 3], t = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(px - t * dx, py - t * dy), half = all[o + 4] + t * all[o + 5];
      // (a dot is bare by as much of it as the gap takes: between its two sides, across)
      const lo = Math.max(d - dotMm / 2, -half), hi = Math.min(d + dotMm / 2, half);
      if (hi > lo) most = Math.max(most, (hi - lo) / dotMm);
    }
    return Math.min(1, most);
  };
}
