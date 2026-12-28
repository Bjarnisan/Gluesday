/**
 * The fine work of Master and God-like (GLU-NEW-1): the glitter is laid where the light itself is, flake by flake, straight
 * into the glitter record. Master follows the shape of each thing with fine glitter and lets a few grains go astray; God-like
 * does what no hand can: ultrafine, the outline to the edge of the bright part, the glow fading out by fewer flakes, the rim
 * in its own colour, not one flake outside. Pure.
 */
import { addLattice, emptyDeposit, latticeKey, MAX_LATTICES, MAX_TOTAL_SLOTS, SIZE_PITCH_MM, SLOT_HELD, type Deposit, type FlakeSize } from '../deposit/format';
import { decodeLevels } from './patch';
import { dabInks, spotCount, type GlueSpots, type SpotPlace } from './record';

/** Skill from which the glitter is laid this way. */
export const FINE_FROM = 0.625;
const GOD_FROM = 0.875;

export interface Painted {
  deposit: Deposit;
  inks: string[];
  held: number;
}

function chance(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x + 1, 0x9e3779b1) ^ Math.imul(y + 1, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** `covered`: card mm that a piece lying higher hides. */
export function paintFlakes(rec: GlueSpots, place: SpotPlace, card: { wMm: number; hMm: number; dpi: number }, skill: number, seed: number, covered: (x: number, y: number) => boolean): Painted {
  const god = skill >= GOD_FROM;
  const size: FlakeSize = god ? 'ultrafine' : 'fine';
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
    const halfX = p ? (p.w * p.s) / 2 : s.r, halfY = p ? (p.h * p.s) / 2 : s.r;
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
        const take = god ? (f >= 2.4 ? c < 0.97 : f >= 1.6 ? c < 0.72 : f >= 0.55 && c < 0.14 * f) : f + (c - 0.5) * 0.8 >= 1.75 && chance(seed ^ 77, ix, iy) < 0.9;
        if (take && !covered(mx, my)) put(ix, iy, god && f < 2.4 ? second : inks[i]);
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
  return { deposit, inks: used, held };
}
