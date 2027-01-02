/**
 * Where hands have left something on this card (RND-240): few places and uneven ones, as on a real card, of which most is clean. Every piece has its
 * own number for each kind of mark, and those with the lowest get it: a piece moved keeps its marks, and a card less dirty has a part of the same ones.
 * Nothing is laid on a photo, and nothing but glue beside letters. Pure; some ms for a card.
 */
import { cardSides } from '../model/paperSides';
import type { Project } from '../model/types';
import type { RenderLayer } from '../render/contracts';
import { Rng, hashSeed, mulberry32 } from '../util/random';
import { finish } from '../util/steps';
import { clamp01 } from '../glue/noise';
import { cardDirt, glueMess } from './amount';
import { edgesOf, facing, Ground, hex, lightOf, put, type Edge, type Lying, type P, type V3 } from './ground';
import { crumbs, dragged, pressedOut, print, puddle, rubbed, soiled, wiped, wornCorner, type Dot, type Painting, type Picture } from './paint';

export interface Mark {
  what: 'glue' | 'puddle' | 'crumbs' | 'wiped' | 'rubbed' | 'soiled' | 'finger' | 'dragged' | 'edge' | 'corner';
  /** What it lies on or under; null: the bare card. It goes where that goes. */
  host: Lying | null;
  /** 'under' its piece (drawn before it), on top of it, or over everything. */
  place: 'under' | 'on' | 'top';
  picture: Picture;
  /** sRGB, 0..1: the sheet it lies on. Only for measuring how much is seen of it: the views ask the sheets themselves. */
  under: V3;
}

const LIGHTER = 0.1;
const chance = (rng: Rng, n: number): number => Math.floor(n) + (rng.float() < n - Math.floor(n) ? 1 : 0);

/** In steps, for the page (util/stepRunner.ts). */
export function* planInSteps(project: Project, layers: readonly RenderLayer[], pxPerMm: number): Generator<void, Mark[]> {
  const g = yield* Ground.inSteps(project, layers, pxPerMm), out: Mark[] = [], dirt = cardDirt(project), own = new Rng(hashSeed(project.id, 'hands'));
  const edges = new Map<Lying, Edge[]>(), of = (q: Lying): Edge[] => edges.get(q) ?? (edges.set(q, edgesOf(q)), edges.get(q)!);
  const roll = (q: Lying, k: string): number => mulberry32(hashSeed(q.rl.layer.id, q.piece.key, 'hands', k))();
  /** `under`: the colour it lies on, if it is not that of the card. */
  const add = function* (what: Mark['what'], host: Lying | null, place: Mark['place'], painting: Painting, under: V3 = g.card): Generator<void> {
    yield;
    const picture = yield* painting;
    if (picture) out.push({ what, host, place, picture, under });
  };
  /** A place on the edge of `q`, sooner one that stands out; `ok`: may it be there? */
  const pick = (q: Lying, rng: Rng, ok: (e: Edge) => boolean, sticks = 2.5): Edge | null => {
    let best: Edge | null = null, most = 0;
    for (const e of of(q)) {
      const w = (0.15 + sticks * e.sticks) * (0.2 + rng.float());
      if (w > most && ok(e)) (best = e), (most = w);
    }
    return best;
  };
  const beside = (e: Edge, far: number): P => [e.at[0] + e.out[0] * far, e.at[1] + e.out[1] * far];
  const onCard = ([x, y]: P, rim = 1): boolean => x > rim && y > rim && x < g.w - rim && y < g.h - rim;

  // ---- glue that shows
  const sticky = g.pieces.map((q) => ({ q, mess: glueMess(project, q.rl.layer), u: roll(q, 'glue') })).filter(({ q, mess }) => mess > 0.03 && (q.box[2] - q.box[0]) * (q.box[3] - q.box[1]) > 25).sort((a, b) => a.u - b.u);
  const mostMess = Math.max(0, ...sticky.map((k) => k.mess));
  // (small things, few of them: 5 or 6 where it went worst, 2 or 3 at Kindergarten, at Weekend crafter mostly none)
  let places = chance(own, 6 * mostMess ** 1.6), puddles = mostMess > 0.8 && own.chance(0.6) ? 1 : 0;
  for (const { q, mess } of sticky) {
    if (places <= 0) break;
    const rng = new Rng(hashSeed(q.rl.layer.seed, q.piece.key, 'glue shows')), e = pick(q, rng, (k) => { const p = beside(k, 1.2), s = g.at(p[0], p[1]); return !!s && (s.on === null || s.on.n < q.n) && !s.on?.spared && onCard(p); });
    if (!e) continue;
    places--;
    const p = beside(e, 1.2), under = g.at(p[0], p[1], q.n)?.color ?? g.card, kind = rng.float(), stick = q.piece.look.glue.type === 'glue-stick', words = q.rl.layer.kind === 'text';
    if (puddles && !words) puddles--, yield* add('puddle', q, 'under', puddle(q, e, rng), under);
    else if (kind < (stick ? 0.15 : 0.6)) yield* add('glue', q, 'under', pressedOut(q, e, mess, rng), under);
    else if (kind < (stick ? 0.45 : 0.8) && !words) yield* add('wiped', q, 'under', wiped(q, e, mess, rng), under);
    else yield* add('crumbs', q, 'under', crumbs(e, mess, rng), under);
  }
  if (!(dirt > 0.01)) return out;

  // ---- colour that comes off
  const luck = own.range(0.7, 1.3), dark = (q: Lying): number => q.chalky * clamp01(1.15 - 1.6 * lightOf(q.color) ** 0.6);
  /** A long edge is touched sooner than a short one. */
  const long = (q: Lying): number => Math.min(1, 0.25 + (q.box[2] - q.box[0] + q.box[3] - q.box[1]) / 70);
  // a hand goes one way, and another way at another time: these two on this card, there or back
  const way = own.range(0, 2 * Math.PI), ways = [way, way + own.range(0.5, 1)].flatMap((a) => [a, a + Math.PI]);
  const wayTo = ([x, y]: P, rng: Rng): number => ways.reduce((a, b) => (Math.cos(b) * x + Math.sin(b) * y > Math.cos(a) * x + Math.sin(a) * y ? b : a)) + rng.range(-0.15, 0.15);
  /** How much of it one sees on a sheet of this colour: on a dark one hardly any. */
  const shows = (c: V3): number => 0.2 + 0.8 * clamp01((lightOf(c) - 0.12) / 0.3);
  // (`go` says whether there is something to see for it: a place where there is not is no turn, or a dark card had all of them)
  const touch: { u: number; go: () => Generator<void, boolean> }[] = [];
  for (const q of g.pieces) {
    const k = dark(q);
    // (most of it comes from black; a long black strip, the frame of a picture, rubs off in two places)
    if (k > 0.25 && q.rl.layer.kind !== 'image') for (const place of k > 0.85 && long(q) === 1 ? ['rubs', 'rubs too'] : ['rubs']) touch.push({
      u: roll(q, place) / (k ** 4 * long(q)), go: function* () {
        const rng = new Rng(hashSeed(q.rl.layer.seed, q.piece.key, place));
        const onto = (far: number) => (c: Edge): boolean => { const p = beside(c, far), s = g.at(p[0], p[1]); return !!s && (s.on === null || s.on.n < q.n) && !s.on?.spared && onCard(p) && lightOf(s.color) > lightOf(q.color) + LIGHTER; };
        // (sooner where there is sheet to rub on than on a narrow strip of it)
        const e = pick(q, rng, (c) => onto(1.5)(c) && onto(7)(c), 1.6) ?? pick(q, rng, onto(1.5), 1.6);
        if (!e) return false;
        const p = beside(e, 1.5), on = g.at(p[0], p[1])!.color, much = shows(on);
        if (much < 0.4 && rng.chance(0.6)) return false;
        yield* add('rubbed', q, 'under', rubbed(q, e, wayTo(facing(q, e.at), rng), k * much * rng.range(0.6, 1), (X, Y) => g.toothAt(X, Y, q.n), rng), on);
        return much >= 0.4;
      },
    });
    // (a light piece that lies on something dark, or beside it)
    if (!q.spared && lightOf(q.color) > 0.12) touch.push({
      u: (0.4 * roll(q, 'soiled')) / long(q), go: function* () {
        const rng = new Rng(hashSeed(q.rl.layer.seed, q.piece.key, 'soiled'));
        let from: V3 | null = null, k = 0;
        const e = pick(q, rng, (c) => {
          // (a hand carries black a good way, and other colours to what lies right beside them)
          for (const far of [1.5, 5, 9, 14, 20, 26]) {
            const p = beside(c, far), s = g.at(p[0], p[1]);
            if (s?.on && s.on !== q && dark(s.on) > (far > 10 ? 0.85 : 0.4) && lightOf(s.on.color) < lightOf(q.color) - 0.5 * LIGHTER) return (from = s.on.color), (k = dark(s.on)), true;
          }
          return false;
        });
        if (!e || !from) return false;
        const [x, y] = facing(q, e.at);
        yield* add('soiled', q, 'on', soiled(q, e, wayTo([-x, -y], rng), from, Math.min(1, k) * shows(q.color) * rng.range(0.55, 0.95), (X, Y) => g.toothAt(X, Y, q.n + 1), rng), q.color);
        return shows(q.color) >= 0.4;
      },
    });
  }
  touch.sort((a, b) => a.u - b.u);
  let turns = chance(own, 5.5 * dirt * luck);
  for (const t of touch) if (turns <= 0) break; else if (yield* t.go()) turns--;

  // a finger that was on something dark touches something light next
  const darkest = g.pieces.filter((q) => dark(q) > 0.35).sort((a, b) => roll(a, 'finger') / dark(a) - roll(b, 'finger') / dark(b));
  const clear = (x: number, y: number, r: number, from: V3): Lying | null | undefined => {
    const mid = g.at(x, y);
    if (!mid || mid.on?.spared || lightOf(mid.color) < lightOf(from) + 2 * LIGHTER) return undefined;
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, s = g.at(x + r * Math.cos(a), y + r * Math.sin(a)); if (s?.on?.spared) return undefined; }
    return mid.on;
  };
  const visible = (host: Lying | null) => (x: number, y: number): boolean => g.at(x, y)?.on === host;
  for (let n = chance(own, 1.8 * dirt * luck), i = 0; n > 0 && i < darkest.length; i++, n--) {
    const q = darkest[i], rng = new Rng(hashSeed(q.rl.layer.seed, q.piece.key, 'finger'));
    for (let tries = 0; tries < 24; tries++) {
      const es = of(q), e = es[rng.int(0, es.length - 1)];
      if (!e) break;
      const a = Math.atan2(e.out[1], e.out[0]) + rng.range(-0.8, 0.8), far = rng.range(8, 30), x = e.at[0] + far * Math.cos(a), y = e.at[1] + far * Math.sin(a), host = onCard([x, y], 5) ? clear(x, y, 7, q.color) : undefined;
      if (host === undefined) continue;
      const c = q.color.map((v, k) => 0.68 * v + 0.32 * [0.36, 0.31, 0.27][k]) as V3;
      yield* add('finger', host, 'on', print([x, y], rng.range(-0.9, 0.9), c, rng.range(0.15, 0.24) * dark(q) * shows(g.at(x, y)!.color), rng, { drag: rng.chance(0.45) ? rng.range(4, 9) : 0, only: visible(host) }));
      break;
    }
  }

  // felt pen, crayon and pencil that a hand went over
  const written = layers.filter((rl) => rl.built?.pieces.some((p) => p.ink && !p.ink.on && !p.ink.gloss) && (rl.layer.opacity ?? 1) > 0.5);
  if (written.length && own.float() < 0.9 * dirt) {
    const rl = own.pick(written), piece = own.pick(rl.built!.pieces.filter((p) => p.ink && !p.ink.on)), m = new InkOf(rl, piece, pxPerMm), rng = new Rng(hashSeed(rl.layer.seed, 'dragged'));
    for (let tries = 0; tries < 60; tries++) {
      const u = rng.float() * piece.width, v = rng.float() * piece.height, [x, y] = put(m.to, u, v), d = m.at(x, y), s = d && d.much > 0.35 ? g.at(x, y) : null;
      if (!d || !s || s.on?.spared || lightOf(d.color) > 0.35 || lightOf(s.color) < 0.3) continue;
      yield* add('dragged', s.on, 'on', dragged((X, Y) => m.at(X, Y), [x, y], rng.range(-0.5, 0.5) + (rng.chance(0.25) ? Math.PI : 0), rng));
      break;
    }
  }

  // ---- hands that held the card
  for (let n = chance(own, 1.5 * dirt * luck); n > 0; n--) {
    const side = own.int(0, 3), along = own.range(0.12, 0.88), deep = own.range(2.5, 7);
    const [x, y, turn] = ([[deep, along * g.h, 1.57], [g.w - deep, along * g.h, -1.57], [along * g.w, g.h - deep, 0], [along * g.w, g.h - deep, 0.3]] as const)[side], s = g.at(x, y);
    if (!s || s.on?.spared) continue;
    // (on dark paper a hand leaves grease: a shine, and hardly any colour)
    const pale = lightOf(s.color) < 0.16;
    yield* add('edge', null, 'top', print([x, y], turn + own.range(-0.5, 0.5), pale ? [0.8, 0.77, 0.7] : [0.47, 0.4, 0.33], own.range(0.1, 0.17) * (pale ? 0.3 : 1), own, { pale, only: (X, Y) => !g.at(X, Y)?.on?.spared }), s.color);
  }

  // ---- the card's own corners
  if (g.square) {
    const bare = hex(cardSides(project.background).core), face = g.card, pale = bare.some((v, c) => Math.abs(v - face[c]) > 0.12) ? bare : (face.map((v, c) => 0.4 * v + 0.6 * [0.93, 0.9, 0.86][c]) as V3);
    if (Math.abs(lightOf(pale) - lightOf(face)) > 0.08) for (let i = 0; i < 4; i++) yield* add('corner', null, 'on', wornCorner(g.w, g.h, i % 2 === 1, i > 1, pale, Math.min(1.25, 0.28 + 0.87 * dirt), own));
  }
  return out;
}

export const planMarks = (project: Project, layers: readonly RenderLayer[], pxPerMm: number): Mark[] => finish(planInSteps(project, layers, pxPerMm));

/** The ink of a piece of writing by card place. */
class InkOf {
  readonly to: [number, number, number, number, number, number];
  private readonly back: [number, number, number, number, number, number];
  constructor(rl: RenderLayer, private readonly piece: NonNullable<RenderLayer['built']>['pieces'][number], pxPerMm: number) {
    const L = rl.layerMatrix, k = 1 / pxPerMm;
    this.to = [L[0] * k, L[1] * k, L[3] * k, L[4] * k, (L[0] * piece.x + L[3] * piece.y + L[6]) * k, (L[1] * piece.x + L[4] * piece.y + L[7]) * k];
    const [a, b, c, d, e, f] = this.to, q = a * d - b * c || 1;
    this.back = [d / q, -b / q, -c / q, a / q, (c * f - d * e) / q, (b * e - a * f) / q];
  }
  at(x: number, y: number): Dot | null {
    const [u, v] = put(this.back, x, y), i = Math.floor(u), j = Math.floor(v), { width, height, albedo: { data }, ink } = this.piece;
    if (i < 0 || j < 0 || i >= width || j >= height) return null;
    const o = 4 * (j * width + i), a = data[o + 3] / 255;
    if (!ink!.multiply) return a > 0.05 ? { color: [0, 1, 2].map((c) => Math.min(1, data[o + c] / 255 / a)) as V3, much: a } : null;
    const c: V3 = [data[o] / 255, data[o + 1] / 255, data[o + 2] / 255], much = 1 - Math.min(...c);
    return much > 0.05 ? { color: c.map((w) => clamp01(1 - (1 - w) / much)) as V3, much } : null;
  }
}
