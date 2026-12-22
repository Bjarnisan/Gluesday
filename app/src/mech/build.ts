/**
 * Building it for real, for the cut-out kit (export/kitDraw.ts): where to fold, where the pins and the string go, and the steps in
 * words. Pure; canvas px. Loaded only when a kit of a card with a mechanism is printed.
 */
import type { ID, Layer, Project, Vec2 } from '../model/types';
import { pointInRings } from '../geometry/polygon';
import { apply, inv, layerToCard, type Mat } from './frames';
import type { Geo, Resolved } from './resolve';

export interface BuildMark {
  id: ID;
  kind: 'fold' | 'pin' | 'string';
  /** A fold has two ends, a hole one place; in the layer's own px at scale 1. */
  pts: Vec2[];
}

export interface BuildGuide {
  marks: BuildMark[];
  /** One block of steps for each mechanism. */
  blocks: { title: string; steps: string[] }[];
  /** What it takes besides scissors and glue. */
  needs: string[];
  /** For the picture of the finished card: pieces behind a cover or in a pocket carry no number there, the steps name them ... */
  inside: ID[];
  /** ... and what holds them is numbered where it shows, canvas px. */
  spots: Map<ID, Vec2>;
}

/** "a", "a and b", "a, b and c". */
export const words = (all: readonly string[]): string => (all.length < 2 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`);

/** `nums`: the numbers a layer's pieces have on the sheets, as words ("4" or "4 and 5"). */
export function buildGuide(p: Project, geo: Geo, r: Resolved, nums: (id: ID) => string): BuildGuide {
  const marks: BuildMark[] = [];
  let pins = 0;
  let strings = false;
  const inside: ID[] = [];
  const spots = new Map<ID, Vec2>();
  const byId = new Map(p.layers.map((l) => [l.id, l]));
  const local = (l: Layer, q: Vec2): Vec2 => apply(inv(layerToCard(l)), q);
  const blocks = r.mechs.map((m) => {
    const on = (part: string) => m.ids.map((id) => byId.get(id)!).filter((l) => r.carrier.get(l.id)?.part === part);
    const own = (part: string) => on(part).find((l) => l.moves && !l.moves.on);
    const no = (l: Layer | undefined): string => (l && nums(l.id)) || '';
    const riders = (part: string, main: Layer | undefined): string => {
      const all = on(part).filter((l) => l !== main && nums(l.id)).map((l) => `${nums(l.id)} (${l.name.trim().slice(0, 24) || 'piece'})`);
      return words(all);
    };
    /** What lies on `main` cannot be seen; `main` itself shows at the place where it is pulled. */
    const hides = (part: string, main: Layer): void => {
      inside.push(...on(part).filter((l) => l !== main).map((l) => l.id));
      spots.set(main.id, apply(m.frame, m.hold));
    };
    const steps: string[] = [];
    if (m.kind === 'flap') {
      const door = own('door')!;
      marks.push({ id: door.id, kind: 'fold', pts: [local(door, apply(m.frame, [0, -m.wid / 2])), local(door, apply(m.frame, [0, m.wid / 2]))] });
      const extra = riders('door', door);
      steps.push(`Score the dashed line on ${no(door)} with a ruler and an empty pen, then fold it.`);
      if (extra) steps.push(`Glue ${extra} on the door.`);
      steps.push('Glue only the narrow strip beside the fold to the card. The rest of the door stays loose.');
    }
    if (m.kind === 'pullup') {
      const strip = own('slider')!;
      const extra = riders('slider', strip);
      if (!m.up) hides('slider', strip);
      steps.push(`Glue ${no(strip)} on stiff card and cut it out: it is the part that is pulled.`);
      if (extra) steps.push(`Glue ${extra} on it, above the wide foot.`);
      steps.push(`Put glue on the back of ${no(own('pocket'))}: 3 mm along both sides and along the bottom, and nowhere else.`);
      steps.push('Under the top corners glue two small bits of card, as stops: the wide foot must not get past them.');
      steps.push('Lay the strip in its place, press the pocket over it, and try it before the glue is dry.');
    }
    if (m.kind === 'jack') {
      strings = true;
      const body = own('body')!;
      for (const [part, f] of m.parts) {
        const limb = part === 'string' ? undefined : own(part);
        if (!limb) continue;
        pins++;
        pinThrough(f, [limb, ...on('body')]);
        const b = limb.moves!.box;
        if (b) marks.push({ id: limb.id, kind: 'string', pts: [[limb.moves!.at![0], b[1] - b[0]]] });
      }
      const limbs = ['armL', 'armR', 'legL', 'legR'].map((q) => no(own(q))).filter(Boolean).join(', ');
      steps.push(`Glue ${[no(body), limbs].filter(Boolean).join(', ')} on stiff card and cut them out.`);
      steps.push('Make a hole at every cross, a little wider than the pin, and a small hole at every ring.');
      steps.push('Pin the arms and legs behind the body. Fold the legs of the pins out loosely: everything has to swing.');
      steps.push('With all four hanging down, tie a string from ring to ring across both arms, and one across both legs. Tie one long string to the middle of both, and a bead to its end.');
      steps.push('Glue the body to the card with two foam pads, one high and one low in the middle, where nothing swings.');
    }
    if (m.kind === 'wheel') {
      pins++;
      const disc = own('disc')!;
      const cover = own('cover');
      pinThrough(m.frame, [disc, ...on('cover')]);
      const extra = riders('disc', disc);
      if (cover) hides('disc', disc);
      steps.push(`Glue ${no(disc)} on stiff card and cut it out.`);
      if (extra) steps.push(`Glue ${extra} on it, in a ring, the feet towards the middle.`);
      steps.push('Make a hole at every cross, a little wider than the pin, and one in the card behind them.');
      steps.push(`Push the pin through ${no(cover) ? `${no(cover)}, ` : ''}the wheel and the card, and fold its legs out loosely at the back.`);
      if (cover) steps.push('Glue the cover to the card only at its outer sides, beyond the wheel.');
    }
    return { title: m.name, steps };
  });
  return { marks, blocks, inside, spots, needs: [...(pins ? [pins > 1 ? `${pins} split pins` : 'a split pin'] : []), ...(strings ? ['thin string with a bead'] : [])] };

  /** A cross on each of these pieces that lies under the pin. */
  function pinThrough(f: Mat, pieces: readonly Layer[]): void {
    const at = apply(f, [0, 0]);
    for (const l of pieces) if ((geo.rings(l.id) ?? []).some((rings) => pointInRings(at[0], at[1], rings))) marks.push({ id: l.id, kind: 'pin', pts: [local(l, at)] });
  }
}

