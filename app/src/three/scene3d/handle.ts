/**
 * A pipe cleaner that stands up as a handle (craftbox/handle.ts: the line it takes) as a body in the scene of 3D paper and photos. For a photo
 * every hair of it, made as those of a pipe cleaner that lies flat (raytrace/shape/pipe.ts, tinsel.ts). For a view drawn many times a second a dull
 * inside and short blades of fur in the same bundles, or fewer and wider strips of film; looked at as a pom-pom's are (render/pomLook.ts).
 */
import { handleForm, placeOn, settled, STEP, type HandleForm, type HandleLook, type Strand } from '../../craftbox/handle';
import { PITCH_CRISP, squashed, tufted } from '../../craftbox/pipe';
import { add, cross, unit, type V3 } from '../../craftbox/pompom';
import { tinselStripsSteps } from '../../craftbox/tinsel';
import { bareEnd, furOn, furParts, trimmed, type Buf, type FurWire } from '../../raytrace/shape/pipe';
import { filmOn } from '../../raytrace/shape/tinsel';
import { mulberry32 } from '../../util/random';
import { finish } from '../../util/steps';
import type { CraftSite } from './craft';
import { inWorld, linear } from './pom';
import type { Solid3D } from './types';

/** Of the hairs of a flat one: a handle's hairs have two sides, and it is up to three times as long. */
const PHOTO_SHARE = 0.9;
/** For the live view: blades of fur and strips of film for a mm of wire, how wide a blade is, and how thick its dull inside (share of the thickness). */
const LIVE = { fur: 30, film: 11, wide: 0.66, core: 0.5, ring: 1.5, sides: 7 } as const;

type Part = { position: Float32Array; normal: Float32Array; index: Uint32Array; shade: Float32Array };
interface Parts { inside?: Part; fur?: Part; film?: Part; body?: Part; hairs?: Part; wire: Part }

export const part = (b: Buf, shade: number[] = []): Part => ({ position: Float32Array.from(b.p), normal: Float32Array.from(b.n), index: Uint32Array.from(b.i), shade: Float32Array.from(shade) });
export const empty = (): Buf => ({ p: [], n: [], i: [] });

/** How the furs of its strands are told apart. */
const seedOf = (look: HandleLook, i: number): number => (look.seed + 7919 * i) >>> 0;
const wireOf = (form: HandleForm, s: Strand) => ({ total: (s.at.length - 1) * STEP, place: (d: number) => placeOn(s, d), settle: (p: V3, from: V3, d: number): V3 => settled(form, s, Math.round(d / STEP), from, p), free: s.cut });

function ends(form: HandleForm, s: Strand, i: number, wire: Buf): void {
  const { slop, seed } = form.look, long = 0.15 + 1.2 * slop * slop * (0.6 + 0.8 * mulberry32(seed + i)()), n = s.at.length - 1;
  if (s.cut[0]) bareEnd(wire, s.at[0], s.way[0].map((v) => -v) as V3, s.side[0], s.up[0], long);
  if (s.cut[1]) bareEnd(wire, s.at[n], s.way[n], s.side[n], s.up[n], long);
}

function forPhoto(form: HandleForm, tinsel: boolean, crisp: boolean): Parts {
  const { slop, sizeMm } = form.look, b = furParts();
  form.strands.forEach((s, i) => {
    const seed = seedOf(form.look, i), look = { sizeMm, seed, ...(crisp ? { crisp: true as const } : {}), ...(form.look.dense ? { dense: true as const } : {}) };
    if (tinsel) filmOn(wireOf(form, s), look, slop, [b.body, b.fur], b.wire);
    else furOn(wireOf(form, s), look, slop, mulberry32(seed), b, PHOTO_SHARE);
    ends(form, s, i, b.wire);
  });
  return { body: part(b.body), hairs: part(b.fur), wire: part(b.wire) };
}

/** What is made for a view that is drawn many times a second, and how light it is where. */
export interface LiveParts { inside: Buf; fur: Buf; film: Buf; deep: number[]; tones: number[]; shine: number[]; /** Per point of the fur of one that lies: across its blade, -1..1, and out from where that starts, 0..1. */ blade: number[] }
export const liveParts = (): LiveParts => ({ inside: empty(), fur: empty(), film: empty(), deep: [], tones: [], shine: [], blade: [] });
/** One that lies on the card is looked at from close by: more blades (each of which is seen as single hairs, render/pomLook.ts) and strips, and less broad. */
const FLAT = { fur: 64, film: 17, wide: 0.7, strip: 1.1, core: 0.34, aside: 2.4 } as const;
/** One wire's fur or film, whether it stands (here) or lies on the card (stem.ts). `share`: of the usual number of them, each so much broader. */
export function* liveOnSteps(w: FurWire, o: { sizeMm: number; seed: number; slop: number; tinsel: boolean; cut: readonly [boolean, boolean]; share?: number; flat?: boolean }, b: LiveParts): Generator<void, void> {
  const { sizeMm, seed, slop, tinsel, cut, share = 1, flat: lies } = o, per = lies ? FLAT : { ...LIVE, strip: 1.45, aside: 1.3 }, own = mulberry32(seed ^ 0x77a1), R = sizeMm / 2, core = per.core * R * (tinsel ? 0.35 : 1), broad = share === 1 ? 1 : 1 / Math.sqrt(share);
  const rnd = mulberry32(seed), rings = Math.max(2, Math.round(w.total / LIVE.ring));
  // (tinsel that lies has no dull inside: its wires are seen)
  if (!lies || !tinsel) for (let j = 0; j <= rings; j++) {
    const { from, side, up } = w.place((w.total * j) / rings), first = b.inside.p.length / 3, r = j && j < rings ? core : 0.4 * core;
    for (let q = 0; q < LIVE.sides; q++) {
      const a = (2 * Math.PI * q) / LIVE.sides, n = add([side[0] * Math.cos(a), side[1] * Math.cos(a), side[2] * Math.cos(a)], up, Math.sin(a));
      b.inside.p.push(...w.settle(add(from, n, r), from, (w.total * j) / rings));
      b.inside.n.push(...n);
      b.deep.push(0.8, 0.1);
      if (j) { const v = first + q, o = first + ((q + 1) % LIVE.sides); b.inside.i.push(v - LIVE.sides, o - LIVE.sides, o, v - LIVE.sides, o, v); }
    }
  }
  if (tinsel) for (const [k, q] of (yield* tinselStripsSteps(w.total, sizeMm, seed, slop)).entries()) {
    if (k % 400 === 0) yield;
    if (rnd() > (per.film / 26) * share) continue;
    const f = w.place(q.d), world = (v: readonly number[]): V3 => add(add([f.along[0] * v[0], f.along[1] * v[0], f.along[2] * v[0]], f.side, v[1]), f.up, v[2]);
    const at = (k: number): V3 => w.settle(add(f.from, world([q.line[k][0] - q.d, q.line[k][1], q.line[k][2]])), f.from, q.d), a = at(0), z = at(3), across = world(q.across[1]), wide = per.strip * broad * q.wide, n = unit(cross(across, add(z, a, -1))), first = b.film.p.length / 3;
    if (lies) {
      // (bent where it is kinked, and curled: each half mirrors another part of the room)
      const line = [a, at(2), z], flash = [0.7, 1.15, 2.4][q.lot] * q.tone;
      for (let h = 0; h < 2; h++) {
        const run = unit(add(line[h + 1], line[h], -1)), c = world(q.across[h ? 2 : 1]), m = unit(cross(c, run)), v = b.film.p.length / 3;
        for (const e of [0, 1]) for (const o of [-0.5, 0.5]) {
          const lean = unit(add(add(m, run, 0.5 * (own() - 0.5)), c, 0.9 * o + 0.3 * (own() - 0.5)));
          b.film.p.push(...w.settle(add(line[h + e], c, o * wide), f.from, q.d)); b.film.n.push(...lean); b.shine.push(flash, h + e ? 1 : 0.3);
        }
        b.film.i.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
      continue;
    }
    for (const [p, u] of [[a, 0.3], [z, 1]] as const) for (const o of [-0.5, 0.5]) { b.film.p.push(...add(p, across, o * wide)); b.film.n.push(...n); b.shine.push([0.75, 1, 1.2][q.lot] * q.tone, u); }
    b.film.i.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
  } else for (let k = 0, all = Math.round(w.total * per.fur * share); k < all; k++) {
    if (k % 400 === 399) yield;
    const t = tufted(w.total * rnd(), 2 * Math.PI * rnd(), PITCH_CRISP * sizeMm, seed, true), aside = (rnd() - 0.5) * per.aside, d = Math.min(w.total, Math.max(0, t.d)), { from, along, side, up } = w.place(d), end = Math.max(0, 1 - Math.min(d, w.total - d) / 0.9);
    const flat = 1 - squashed(d, seed, slop), way = add(add([side[0] * Math.cos(t.turn), side[1] * Math.cos(t.turn), side[2] * Math.cos(t.turn)], up, Math.sin(t.turn) * flat), along, (rnd() - 0.5) * 0.9 + (d < w.total / 2 ? -0.4 : 0.4) * end * end);
    const a = w.settle(add(from, way, (lies ? 0.25 : 0.42) * R), from, d), z = w.settle(add(from, unit(add(way, cross(along, way), aside)), R * (0.94 + 0.1 * rnd()) * trimmed(cut, d, w.total, R)), from, d), twist = Math.PI * rnd(), u = unit(cross(way, along)), v = unit(cross(way, u)), n = unit(way), first = b.fur.p.length / 3, tone = 0.85 + 0.3 * rnd();
    const across = add([u[0] * Math.cos(twist), u[1] * Math.cos(twist), u[2] * Math.cos(twist)], v, Math.sin(twist));
    // (each leans to a side: looked straight down on, blades that stand upright would show the bare inside between them)
    // (broad where it stands and at its end: a point would leave the rim bare)
    b.fur.p.push(...add(a, across, -0.2 * per.wide * broad), ...add(z, across, -0.5 * per.wide * broad), ...add(z, across, 0.5 * per.wide * broad));
    b.fur.n.push(...n, ...n, ...n);
    b.tones.push(tone, 0.35, tone, 1, tone, 1);
    if (lies) b.blade.push(0, 0, -1, 1, 1, 1);
    b.fur.i.push(first, first + 1, first + 2);
  }
}

function forLive(form: HandleForm, tinsel: boolean): Parts {
  const { slop, sizeMm } = form.look, b = liveParts(), wire = empty();
  form.strands.forEach((s, i) => {
    finish(liveOnSteps(wireOf(form, s), { sizeMm, seed: seedOf(form.look, i), slop, tinsel, cut: s.cut }, b));
    ends(form, s, i, wire);
  });
  return { inside: part(b.inside, b.deep), ...(tinsel ? { film: part(b.film, b.shine) } : { fur: part(b.fur, b.tones) }), wire: part(wire) };
}

/** Made once for a line and a look; the last few are kept (moving one moves it, and moves it only). */
const made = new Map<string, Parts>();
const KEEP = 4;

function shapes(look: HandleLook, tinsel: boolean, crisp: boolean, photo: boolean): Parts {
  const key = JSON.stringify([look, tinsel, crisp, photo]);
  let m = made.get(key);
  if (!m) {
    const form = handleForm(look);
    m = photo ? forPhoto(form, tinsel, crisp) : forLive(form, tinsel);
    if (made.size >= KEEP) made.delete(made.keys().next().value!);
  } else made.delete(key);
  made.set(key, m);
  return m;
}

/** `rest`: how high the card's face is where its holes are; `size`: how much larger than made. */
export function handleSolids(site: CraftSite, look: HandleLook, rest: number, size: number, version: string): Solid3D[] {
  const { layer } = site, tinsel = layer.yarn === 'tinsel', all = shapes(look, tinsel, layer.pipeV === 2, !!site.photo), put = inWorld(site, rest, size), color = linear(layer.color);
  const solid = (name: string, m: Part, more: Partial<Solid3D>): Solid3D => ({ id: `${layer.id}#body${name}`, layerId: layer.id, kind: 'craft', mesh: put(m), meshVersion: version, color, roughness: 0.95, opacity: 1, ior: 1.5, ...more });
  const steel: Partial<Solid3D> = { color: tinsel ? [0.6, 0.6, 0.62] : [0.36, 0.36, 0.38], roughness: 0.35 };
  if (site.photo) return [solid('', all.body!, { stem: { part: 'body', tinsel } }), ...(all.hairs!.index.length ? [solid('-hairs', all.hairs!, { stem: { part: 'hairs', tinsel, ...(look.endsOut && !tinsel ? { lit: true as const } : {}) } })] : []), ...(all.wire.index.length ? [solid('-wire', all.wire, { ...steel, stem: { part: 'wire', tinsel } })] : [])];
  const pom = (part: 'inside' | 'fur' | 'film', m: Part): Partial<Solid3D> => ({ stem: { part: 'body', tinsel }, pom: { part, shade: m.shade, tinsel }, ...(part === 'film' ? { roughness: 0.3 } : {}) });
  return [solid('', all.inside!, pom('inside', all.inside!)), ...(all.fur ? [solid('-fur', all.fur, pom('fur', all.fur))] : []), ...(all.film ? [solid('-film', all.film, pom('film', all.film))] : []), ...(all.wire.index.length ? [solid('-wire', all.wire, { ...steel, stem: { part: 'wire', tinsel } })] : [])];
}
