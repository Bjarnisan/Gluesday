/**
 * The fine work of Master and God-like (GLU-188): the glitter is laid where the light itself is, flake by flake, straight
 * into the glitter record. Master follows the shape of each thing with fine glitter and lets a few grains go astray; God-like
 * does what no hand can: ultrafine, the outline to the edge of the bright part, the glow fading out by fewer flakes, the rim
 * in its own colour, not one flake outside. Pure.
 */
import { addLattice, emptyDeposit, latticeKey, MAX_LATTICES, MAX_TOTAL_SLOTS, SIZE_PITCH_MM, SLOT_HELD, type Deposit, type FlakeSize } from '../deposit/format';
import { decodeLevels } from './patch';
import { handOf, thingAt } from './thing';
import type { GlueStroke } from '../../model/types';
import { dabInks, FINE_FROM, shown, spotCount, type GlueSpots, type SpotMark, type SpotPlace } from './record';

const GOD_FROM = 0.875;

export interface Painted {
  deposit: Deposit;
  inks: string[];
  held: number;
  /** Grains lying beside the glue. */
  stray: number;
}

function chance(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** `covered`: card mm that a piece lying higher hides. */
export function paintFlakes(rec: GlueSpots, place: SpotPlace, card: { wMm: number; hMm: number; dpi: number }, skill: number, seed: number, covered: (x: number, y: number) => boolean, dabs: readonly GlueStroke[] = []): Painted {
  const god = skill >= GOD_FROM;
  const fine = skill >= FINE_FROM;
  const size: FlakeSize = god ? 'ultrafine' : fine || skill >= 0.375 ? 'fine' : skill >= 0.125 ? 'medium' : 'chunky';
  const pitch = SIZE_PITCH_MM[size];
  const pxPerMm = card.dpi / 25.4;
  const deposit = emptyDeposit(card.wMm, card.hMm);
  // (a large card holds fewer colours of the finest glitter)
  const slots = Math.ceil(card.wMm / pitch) * Math.ceil(card.hMm / pitch);
  const most = Math.max(2, Math.min(MAX_LATTICES, Math.floor(MAX_TOTAL_SLOTS / slots)));
  const inks = dabInks(rec, most);
  const all = new Set(inks);
  const used: string[] = [];
  const lattice = (ink: string) => {
    const key = latticeKey(ink, size);
    let l = deposit.lattices.find((q) => q.key === key);
    if (!l) {
      l = addLattice(deposit, key, ink, pitch);
      used.push(key);
    }
    return l;
  };
  const t = place.transform;
  const kx = t.scale * (t.aspect ?? 1) * (t.flipX ? -1 : 1), ky = t.scale;
  const cos = Math.cos(t.rotation), sin = Math.sin(t.rotation);
  // photo px -> card mm and back
  const toCard = (x: number, y: number): [number, number] => {
    const lx = (x - place.cx) * place.k * kx, ly = (y - place.cy) * place.k * ky;
    return [(t.x + cos * lx - sin * ly) / pxPerMm, (t.y + sin * lx + cos * ly) / pxPerMm];
  };
  const toPhoto = (mx: number, my: number): [number, number] => {
    const dx = mx * pxPerMm - t.x, dy = my * pxPerMm - t.y;
    return [(cos * dx + sin * dy) / kx / place.k + place.cx, (-sin * dx + cos * dy) / ky / place.k + place.cy];
  };
  // how much: more reaches further out into the light
  const reach = (rec.much - 0.5) * 0.9;
  let held = 0;
  let stray = 0;
  // what was pointed at is covered whole, by every hand (first: a light on it does not change its colour)
  const marks = shown(rec);
  marks.forEach((s, i) => s.t && s.p && cover(i, s));
  if (!fine) {
    pourDabs();
    return { deposit, inks: used, held, stray };
  }
  rec.list.slice(0, spotCount(rec)).forEach((s, i) => {
    const p = s.p;
    const levels = p ? decodeLevels(p.d, p.w * p.h) : null;
    const at = (u: number, v: number): number => (u < 0 || v < 0 || u >= p!.w || v >= p!.h ? 0 : levels![v * p!.w + u]);
    /** 0..3 at a place of the photo, smooth between the cells. */
    const light = (x: number, y: number): number => {
      if (!p) return Math.hypot(x - s.x, y - s.y) <= s.r ? 3 : 0;
      const u = (x - p.x) / p.s - 0.5, v = (y - p.y) / p.s - 0.5;
      const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
      return (at(iu, iv) * (1 - fu) + at(iu + 1, iv) * fu) * (1 - fv) + (at(iu, iv + 1) * (1 - fu) + at(iu + 1, iv + 1) * fu) * fv;
    };
    const midX = p ? p.x + (p.w * p.s) / 2 : s.x, midY = p ? p.y + (p.h * p.s) / 2 : s.y;
    const most = (20 * pxPerMm) / (place.k * t.scale); // 20 mm: more than any find, whatever a file says
    const halfX = Math.min(most, p ? (p.w * p.s) / 2 : s.r), halfY = Math.min(most, p ? (p.h * p.s) / 2 : s.r);
    const corners = [toCard(midX - halfX, midY - halfY), toCard(midX + halfX, midY - halfY), toCard(midX + halfX, midY + halfY), toCard(midX - halfX, midY + halfY)];
    const x0 = Math.max(0, Math.floor(Math.min(...corners.map((c) => c[0])) / pitch)), x1 = Math.min(Math.ceil(card.wMm / pitch) - 1, Math.ceil(Math.max(...corners.map((c) => c[0])) / pitch));
    const y0 = Math.max(0, Math.floor(Math.min(...corners.map((c) => c[1])) / pitch)), y1 = Math.min(Math.ceil(card.hMm / pitch) - 1, Math.ceil(Math.max(...corners.map((c) => c[1])) / pitch));
    const put = (ix: number, iy: number, ink: string) => {
      const l = lattice(ink);
      if (ix < 0 || iy < 0 || ix >= l.w || iy >= l.h) return;
      // one flake in a place, whichever spot got there first
      if (deposit.lattices.some((q) => q.data[iy * q.w + ix])) return;
      l.data[iy * l.w + ix] = SLOT_HELD;
      held++;
    };
    if (p?.soft) {
      dust(i, s, s.x, s.y, god ? 0.55 : 0.6);
      return;
    }
    if (p?.white) {
      // (a burnt-out light: its middle stays the photo's own light, the glitter takes the colour of the glow round it)
      const [cx, cy] = toCard(s.x, s.y);
      halo(i, cx, cy, (p.white * place.k * t.scale) / pxPerMm, god ? 0 : 0.18);
      return;
    }
    // God-like leaves a light's own bright middle to snow (not that of a gold thing, which is gold all over)
    const core = god && !p?.gold && inks[i] === 'gold' && (all.has('snow') || all.size < most) && (s.r * place.k * t.scale) / pxPerMm > 0.8;
    if (core) all.add('snow');
    let second = inks[i];
    if (god && p?.ink2 && (all.has(p.ink2) || all.size < most)) {
      second = p.ink2;
      all.add(second);
    }
    for (let iy = y0; iy <= y1; iy++)
      for (let ix = x0; ix <= x1; ix++) {
        const mx = (ix + 0.5) * pitch, my = (iy + 0.5) * pitch;
        const [x, y] = toPhoto(mx, my);
        const raw = light(x, y);
        if (raw <= 0.05) continue;
        const f = raw + reach;
        const c = chance(seed, ix, iy);
        const take = (god ? (f >= 2.4 ? c < 0.97 : f >= 1.6 ? c < 0.55 : f >= 0.55 && c < 0.1 * f) : f + (c - 0.5) * 0.8 >= 1.75 && chance(seed ^ 77, ix, iy) < 0.9);
        if (take && !covered(mx, my)) put(ix, iy, core && f >= 2.6 && Math.hypot(x - s.x, y - s.y) < s.r * 0.45 ? 'snow' : god && f < 2.4 ? second : inks[i]);
      }
    const [mx, my] = toCard(s.x, s.y);
    if (!covered(mx, my)) {
      // the smallest light is still a dot of its own
      put(Math.floor(mx / pitch), Math.floor(my / pitch), inks[i]);
      // Master's hand lets a grain or two go astray
      if (!god && chance(seed, i, 991) < 0.5) {
        const way = chance(seed, i, 992) * Math.PI * 2, far = 1.2 + chance(seed, i, 993) * 1.6;
        put(Math.floor((mx + Math.cos(way) * far) / pitch), Math.floor((my + Math.sin(way) * far) / pitch), inks[i]);
      }
    }
  });
  return { deposit, inks: used, held, stray };

  /** A thing: its own shape, thinner in its shade so that it keeps its form; a young hand beside it and with a wavy edge. */
  function cover(i: number, s: SpotMark): void {
    const h = handOf(skill);
    const p = s.p!;
    const l = lattice(inks[i]);
    const look = thingAt(s);
    const way = chance(seed, i, 41) * Math.PI * 2;
    const slip = h.slip * (0.5 + 0.5 * chance(seed, i, 42));
    const dx = Math.cos(way) * slip, dy = Math.sin(way) * slip;
    const corners = [toCard(p.x, p.y), toCard(p.x + p.w * p.s, p.y), toCard(p.x + p.w * p.s, p.y + p.h * p.s), toCard(p.x, p.y + p.h * p.s)];
    const out = slip + h.wave + pitch;
    const x0 = Math.max(0, Math.floor((Math.min(...corners.map((c) => c[0])) - out) / pitch)), x1 = Math.min(l.w - 1, Math.ceil((Math.max(...corners.map((c) => c[0])) + out) / pitch));
    const y0 = Math.max(0, Math.floor((Math.min(...corners.map((c) => c[1])) - out) / pitch)), y1 = Math.min(l.h - 1, Math.ceil((Math.max(...corners.map((c) => c[1])) + out) / pitch));
    // a slow waver, the same for this thing whatever the sliders say
    const wave = (mx: number, my: number, k: number): number => {
      const u = mx / 2.2, v = my / 2.2, iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv;
      const n = (a: number, b: number): number => chance(seed ^ (k + i * 31), a, b) - 0.5;
      return 2 * ((n(iu, iv) * (1 - fu) + n(iu + 1, iv) * fu) * (1 - fv) + (n(iu, iv + 1) * (1 - fu) + n(iu + 1, iv + 1) * fu) * fv) * h.wave;
    };
    const need = 0.5 - (rec.much - 0.5) * 0.4;
    // grains spilled: within a millimetre and a half of the thing (photo px)
    const ring = 1.5 / Math.max(1e-6, (place.k * t.scale) / pxPerMm);
    for (let iy = y0; iy <= y1; iy++)
      for (let ix = x0; ix <= x1; ix++) {
        const mx = (ix + 0.5) * pitch, my = (iy + 0.5) * pitch;
        const [x, y] = toPhoto(mx - dx + wave(mx, my, 5), my - dy + wave(mx, my, 6));
        const here = look(x, y);
        const inside = here.in >= need;
        const full = here.level >= 2.5 ? h.shade[2] : here.level >= 1.5 ? h.shade[1] : h.shade[0];
        const want = inside ? full * h.fill * (0.9 + 0.2 * rec.much) : h.spill && (look(x - ring, y).in > 0 || look(x + ring, y).in > 0 || look(x, y - ring).in > 0 || look(x, y + ring).in > 0) ? h.spill : 0;
        if (chance(seed ^ i, ix, iy) >= want || covered(mx, my) || deposit.lattices.some((q) => q.data[iy * q.w + ix])) continue;
        l.data[iy * l.w + ix] = SLOT_HELD;
        if (inside) held++;
        else stray++;
      }
  }

  /** A large soft glow: thickest where it is brightest, thinning out with no edge; the light shines through. */
  function dust(i: number, s: GlueSpots['list'][number], x: number, y: number, most: number): void {
    const l = lattice(inks[i]);
    const [mx0, my0] = toCard(x, y);
    const r = Math.min(20, (s.r * place.k * t.scale) / pxPerMm);
    const amount = most * (0.6 + 0.8 * rec.much);
    for (let iy = Math.max(0, Math.floor((my0 - 1.8 * r) / pitch)); iy <= Math.min(l.h - 1, Math.ceil((my0 + 1.8 * r) / pitch)); iy++)
      for (let ix = Math.max(0, Math.floor((mx0 - 1.8 * r) / pitch)); ix <= Math.min(l.w - 1, Math.ceil((mx0 + 1.8 * r) / pitch)); ix++) {
        const mx = (ix + 0.5) * pitch, my = (iy + 0.5) * pitch;
        const q = Math.hypot(mx - mx0, my - my0) / (0.75 * r);
        if (chance(seed ^ i, ix, iy) >= amount * Math.exp(-q * q) || covered(mx, my) || deposit.lattices.some((o) => o.data[iy * o.w + ix])) continue;
        l.data[iy * l.w + ix] = SLOT_HELD;
        held++;
      }
  }

  /** The glow round a white middle, thinning outward; a few snow flakes in the middle. `rough`: how far a hand wavers, mm. */
  function halo(i: number, cx: number, cy: number, core: number, rough: number): void {
    const l = lattice(inks[i]);
    const snow = inks[i] !== 'snow' && (all.has('snow') || all.size < most) ? (all.add('snow'), lattice('snow')) : null;
    core = Math.min(core, 15);
    const wide = core + Math.max(core * 0.65, 0.35) + (rec.much - 0.5) * 0.5;
    const reach = wide + rough + pitch;
    for (let iy = Math.max(0, Math.floor((cy - reach) / pitch)); iy <= Math.min(l.h - 1, Math.ceil((cy + reach) / pitch)); iy++)
      for (let ix = Math.max(0, Math.floor((cx - reach) / pitch)); ix <= Math.min(l.w - 1, Math.ceil((cx + reach) / pitch)); ix++) {
        const mx = (ix + 0.5) * pitch, my = (iy + 0.5) * pitch;
        const wave = (chance(seed ^ 5, ix >> 2, iy >> 2) - 0.5) * 2 * rough;
        const q = Math.hypot(mx - cx, my - cy) + wave;
        const c = chance(seed ^ i, ix, iy);
        const inside = q < core;
        const want = inside ? 0.05 : q > wide ? 0 : 0.85 - (0.55 * (q - core)) / (wide - core);
        if (c >= want || covered(mx, my) || deposit.lattices.some((o) => o.data[iy * o.w + ix])) continue;
        const to = inside && snow ? snow : l;
        to.data[iy * to.w + ix] = SLOT_HELD;
        held++;
      }
  }

  /** The coarser hands: each dab of glue takes what lands in it, and what was spilled round it stays. */
  function pourDabs(): void {
    // the share of places filled in the dab, and in the ring round it
    const fill = skill < 0.125 ? 0.82 : 0.85;
    const spill = skill < 0.125 ? 0.09 : skill < 0.375 ? 0.035 : 0.004;
    dabs.forEach((dab, i) => {
      const [a, b] = [dab.points[0], dab.points[dab.points.length - 1]].map(([lx, ly]): [number, number] => [(t.x + cos * lx * kx - sin * ly * ky) / pxPerMm, (t.y + sin * lx * kx + cos * ly * ky) / pxPerMm]);
      const s = marks[i];
      if (s.t) return;
      const p = s.p;
      const own = (s.r * place.k * t.scale) / pxPerMm;
      let r = Math.max(pitch * (skill < 0.125 ? 1.4 : skill < 0.375 ? 1.7 : 1.1), (dab.widthMm * t.scale) / 2);
      // a weekend hand stays somewhat inside the thing
      if (skill >= 0.375) r = Math.min(r, Math.max(0.65, own * 0.9));
      const out = r * 1.9 + pitch;
      if (p?.soft) {
        const [x, y] = toPhoto((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        dust(i, s, x, y, 0.55);
        return;
      }
      if (p?.white && skill >= 0.375) {
        const [cx, cy] = toCard(s.x, s.y);
        halo(i, cx + ((a[0] + b[0]) / 2 - cx) * 0.3, cy + ((a[1] + b[1]) / 2 - cy) * 0.3, (p.white * place.k * t.scale) / pxPerMm, 0.3);
        return;
      }
      // at the lower levels both colours lie mixed in one dab: snow in its middle, the glow's colour round it
      const white = p?.white && inks[i] !== 'snow' && (all.has('snow') || all.size < most) ? (all.add('snow'), lattice('snow')) : null;
      // ...and draws a clumsy copy of a thing with a shape
      const shaped = skill >= 0.375 && !!p && !!s.sx;
      const [sx, sy] = toCard(s.x, s.y);
      const slipX = (a[0] + b[0]) / 2 - sx, slipY = (a[1] + b[1]) / 2 - sy;
      const levels = p ? decodeLevels(p.d, p.w * p.h) : null;
      const lit = (mx: number, my: number): boolean => {
        const [x, y] = toPhoto(mx, my);
        const u2 = Math.floor((x - p!.x) / p!.s), v2 = Math.floor((y - p!.y) / p!.s);
        return u2 >= 0 && v2 >= 0 && u2 < p!.w && v2 < p!.h && levels![v2 * p!.w + u2] > 0;
      };
      const abx = b[0] - a[0], aby = b[1] - a[1], len = abx * abx + aby * aby;
      const l = lattice(inks[i]);
      for (let iy = Math.max(0, Math.floor((Math.min(a[1], b[1]) - out) / pitch)); iy <= Math.min(l.h - 1, Math.ceil((Math.max(a[1], b[1]) + out) / pitch)); iy++)
        for (let ix = Math.max(0, Math.floor((Math.min(a[0], b[0]) - out) / pitch)); ix <= Math.min(l.w - 1, Math.ceil((Math.max(a[0], b[0]) + out) / pitch)); ix++) {
          const mx = (ix + 0.5) * pitch, my = (iy + 0.5) * pitch;
          const u = len ? Math.min(1, Math.max(0, ((mx - a[0]) * abx + (my - a[1]) * aby) / len)) : 0;
          const d = Math.hypot(mx - a[0] - abx * u, my - a[1] - aby * u);
          let inGlue = d <= r;
          if (shaped) {
            // (moved as the dab was, its edge wavering by half a millimetre)
            const jx = (chance(seed ^ 5, ix >> 2, iy >> 2) - 0.5) * 0.9, jy = (chance(seed ^ 6, ix >> 2, iy >> 2) - 0.5) * 0.9;
            inGlue = lit(mx - slipX * 0.35 + jx, my - slipY * 0.35 + jy) && chance(seed ^ 7, ix >> 3, iy >> 3) > 0.12;
          }
          let want = inGlue ? fill * (0.7 + 0.6 * rec.much) : d <= out ? spill * (0.5 + rec.much) : 0;
          if (chance(seed ^ i, ix, iy) >= want || covered(mx, my) || deposit.lattices.some((q) => q.data[iy * q.w + ix])) continue;
          const to = white && d < r * 0.55 && chance(seed ^ 11, ix, iy) < 0.8 ? white : l;
          to.data[iy * to.w + ix] = SLOT_HELD;
          if (inGlue) held++;
          else stray++;
        }
    });
  }
}
