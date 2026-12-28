/**
 * Fetching a thrown-away piece back from the desk: the discard event still holds the layer as it was (`src`), and the scrap
 * says which part of it lies there and how. The piece that comes back is an ordinary layer with `fromDesk` for what it went
 * through. Pure: works on a plain project and on an immer draft, so it is one undo step.
 */
import { FROM_DESK_FOLDS } from '../model/newMarks';
import { layerScaleXY } from '../engine/layerGeometry';
import { newId } from '../util/random';
import { resolveLook } from '../model/look';
import { capPeels } from '../model/peelMarks';
import { MAX_KEPT_POINTS, MAX_KEPT_RINGS, type FromDesk } from '../model/fromDesk';
import type { ID, Layer, Project, Vec2 } from '../model/types';
import { unpackOutline } from './geometry';
import { forKeeps, mend } from './mend';
import type { DiscardEvent, PlacedScrap } from './types';

const PIECES: ReadonlySet<PlacedScrap['kind']> = new Set(['piece', 'half', 'letter', 'ball', 'wad']);

export function discardOf(p: Pick<Project, 'desk'>, s: Pick<PlacedScrap, 'event'>): DiscardEvent | undefined {
  const e = p.desk?.events.find((x) => x.id === s.event);
  return e?.k === 'discard' ? e : undefined;
}
/** A deleted piece that can be picked up again. Offcuts, tape and spills cannot. */
export const takeable = (p: Pick<Project, 'desk'>, s: PlacedScrap): boolean => PIECES.has(s.kind) && !!discardOf(p, s)?.src;

/** What to call it in a menu: "Cake", "torn half of Cake", "crumpled Cake". */
export function scrapName(p: Pick<Project, 'desk'>, s: PlacedScrap): string {
  const e = discardOf(p, s), name = e?.src?.name ?? 'piece';
  if (s.kind === 'half' || (e?.torn && s.kind === 'piece')) return `torn ${name}`;
  if (s.kind === 'ball' || s.kind === 'wad') return `crumpled ${name}`;
  if (s.kind !== 'letter') return name;
  // (which letter, when every letter is one piece of paper: so that the menu rows can be told apart)
  const chars = e?.src?.kind === 'text' ? [...e.src.text].filter((c) => /\S/.test(c)) : [];
  return chars.length && chars.length === e?.out.length ? `the ${chars[s.part]} of ${name}` : `a letter of ${name}`;
}

/** The layer this scrap becomes, its middle at `at` (card mm; absent = where the piece was before it was thrown away). */
export function broughtBack(project: Project, s: PlacedScrap, total: number, at?: readonly [number, number]): Layer | null {
  const e = discardOf(project, s);
  if (!e?.src) return null;
  const src = JSON.parse(JSON.stringify(e.src)) as Layer;
  const crumpled = s.kind === 'ball' || s.kind === 'wad';
  const perMm = project.canvas.dpi / 25.4;
  const [sx, sy] = layerScaleXY(src.transform);
  const flip = !!src.transform.flipX;
  // the middle of what lies there, in the piece's own frame
  let off: Vec2 = s.off;
  if (crumpled) {
    const all = unpackOutline(e.out).flatMap((p) => p[0]);
    const xs = all.map((q) => q[0]), ys = all.map((q) => q[1]);
    off = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  }
  const rot = s.rot;
  const c = Math.cos(rot), n = Math.sin(rot), ox = (flip ? -1 : 1) * off[0], oy = off[1];
  // where the piece's origin goes, so that this part's middle is where it was put
  const was: [number, number] = (() => {
    const t = src.transform, cc = Math.cos(t.rotation), nn = Math.sin(t.rotation);
    return [t.x / perMm + ox * cc - oy * nn, t.y / perMm + ox * nn + oy * cc];
  })();
  const to = at ?? was;
  const transform = { ...src.transform, rotation: rot, x: (to[0] - (ox * c - oy * n)) * perMm, y: (to[1] - (ox * n + oy * c)) * perMm };

  const local = (q: Vec2): number[] => [Math.round(((q[0] * perMm) / sx) * 10) / 10, Math.round(((q[1] * perMm) / sy) * 10) / 10];
  const thin = (r: Vec2[]): Vec2[] => (r.length > MAX_KEPT_POINTS ? r.filter((_, i) => i % Math.ceil(r.length / MAX_KEPT_POINTS) === 0) : r);
  const fromDesk: FromDesk = { v: 1, ...src.fromDesk };
  // one of several (a half, a letter): only that comes back
  const part = !crumpled && (total > 1 || !!s.rip?.length);
  if (part) {
    const piece = (r: Vec2[]): Vec2[] => r.map(([x, y]) => [x + s.off[0], y + s.off[1]]);
    fromDesk.keep = s.rings.slice(0, MAX_KEPT_RINGS).map((r) => thin(piece(r)).flatMap(local));
    const torn = (s.rip ?? []).flatMap(({ ring, from, to: end }) => {
      const r = s.rings[ring];
      if (!r) return [];
      const count = (end - from + r.length) % r.length;
      return [thin(piece(Array.from({ length: count + 1 }, (_, i) => r[(from + i) % r.length]))).flatMap(local)];
    });
    if (torn.length) fromDesk.torn = torn.slice(0, MAX_KEPT_RINGS);
    else delete fromDesk.torn;
    if (src.kind === 'text') fromDesk.text = src.text;
  }
  if (crumpled) (fromDesk.creased = e.sd), (fromDesk.folds = FROM_DESK_FOLDS);

  const out = { ...src, id: newId('l_'), transform, visible: true, locked: false } as Layer;
  if (fromDesk.keep || fromDesk.creased !== undefined) out.fromDesk = fromDesk;
  delete out.moves; // (it is no part of a mechanism any more)
  delete out.behind;
  delete out.gluedAt;
  return out;
}

export interface PutBackArgs {
  scrap: PlacedScrap;
  /** How many scraps its event shows in all (with the ones already fetched). */
  total: number;
  at?: readonly [number, number];
  now: number;
}

/** Puts it on top of the card and takes it off the desk. Returns the new layer's id, or null when it cannot come back. */
export function putBackScrap(d: Project, a: PutBackArgs): ID | null {
  const e = discardOf(d, a.scrap);
  const layer = e && broughtBack(d, a.scrap, a.total, a.at);
  if (!e || !layer || !d.desk) return null;
  if (d.editMode !== 'dry-fit' && resolveLook(d, layer).glue.type !== 'none') layer.gluedAt = a.now;
  // (For keeps it comes back as this hand can get it back, and the card keeps what stayed: desk/mend.ts)
  if (forKeeps(d, e.src!)) {
    const marks = mend(d, e, a.scrap, layer, a.at);
    if (marks.length) d.peels = capPeels([...(d.peels ?? []), ...marks]);
  }
  d.layers.push(layer);
  // (the lines drawn on it go with it again, when all of it came back)
  if (!layer.fromDesk?.keep)
    for (const l of d.layers) {
      if (l.kind !== 'text' || !l.written?.strokes) continue;
      for (const st of l.written.strokes) for (const on of st.on ?? []) if (on.id === e.of) on.id = layer.id;
    }
  const taken = [...(e.taken ?? []), a.scrap.key];
  const ev = d.desk.events.find((x) => x.id === e.id) as DiscardEvent;
  if (taken.length >= a.total) d.desk.events = d.desk.events.filter((x) => x.id !== e.id);
  else ev.taken = taken;
  return layer.id;
}
