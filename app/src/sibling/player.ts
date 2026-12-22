/**
 * EXPERIMENT (little sibling): plays its wishes. Each act is a little script (move the hand, carry a piece, wait to be
 * asked nicely) advanced by tick(dt), so the app drives it by the frame and the film script by hand. Every act that adds
 * something is ONE undo step: the layer is added through updateProject, and the motion to its place is view-only.
 */
import { useStore } from '../state/store';
import { groupUnits, renameGroup } from '../state/groupOps';
import { pourGlitter } from '../glitter/actions';
import { useToolPrefs } from '../ui/panels/toolPrefs';
import type { GlueLayer, ID, Layer, Project, Transform, Vec2 } from '../model/types';
import { mmToPx } from '../model/units';
import { mulberry32 } from './rnd';
import { decide, newMind, remember, type Mind, type Wish } from './mind';
import { copyOf, noseSticker, puddle, puddlePath, scrap, signature, sun, type Rnd } from './things';
import type { HandPose } from './handShape';

export interface Hand {
  x: number;
  y: number;
  pose: HandPose;
  /** Height over the card, 0 = touching, 1 = high (drives the shadow). */
  lift: number;
  visible: boolean;
}

type Step =
  | { k: 'move'; to: () => Vec2; dur: number; pose?: HandPose; lift?: number; with?: (at: Vec2, u: number) => void; wobble?: number }
  | { k: 'run'; fn: () => void | Promise<unknown> }
  | { k: 'hold'; max: number; with?: (at: Vec2, t: number) => void };

const st = () => useStore.getState();
const W = () => st().project.canvas.widthPx;
const H = () => st().project.canvas.heightPx;
const mm = (v: number) => mmToPx(v, st().project.canvas.dpi);
/** Its side of the table: below and to the right of the card. */
export const home = (): Vec2 => [W() * 1.3, H() * 1.08];

/** A view-only change of one layer: no undo step, no peel marks. */
function nudge(id: ID, patch: (l: Layer) => Layer): void {
  const p = st().project;
  useStore.setState({ project: { ...p, layers: p.layers.map((l) => (l.id === id ? patch(l) : l)) } });
}
const place = (id: ID, t: Partial<Transform>): void => nudge(id, (l) => ({ ...l, transform: { ...l.transform, ...t } }));

/** The first `u` (0..1) of the strokes. */
function partStrokes(full: GlueLayer['strokes'], u: number): { strokes: GlueLayer['strokes']; tip: Vec2 } {
  const n = full.reduce((a, s) => a + s.points.length, 0);
  let left = Math.max(2, Math.round(u * n));
  const strokes: GlueLayer['strokes'] = [];
  let tip = full[0].points[0];
  for (const s of full) {
    if (left <= 0) break;
    const points = s.points.slice(0, Math.max(2, left));
    strokes.push({ ...s, points });
    tip = points[points.length - 1];
    left -= s.points.length;
  }
  return { strokes, tip };
}

export interface SiblingView {
  on: boolean;
  /** It is holding something of yours. */
  holding: boolean;
  /** Switched off, asking what to do with what it made. */
  asking: ID | null;
  /** A short line from it, shown by the hand. */
  says: string | null;
}

export class SiblingPlayer {
  hand: Hand = { x: 0, y: 0, pose: 'open', lift: 1, visible: false };
  view: SiblingView = { on: false, holding: false, asking: null, says: null };
  mind: Mind | null = null;
  /** The film script sets this and calls tick itself. */
  manual = false;
  private steps: Step[] = [];
  private t = 0;
  private from: Vec2 = [0, 0];
  private busy = false;
  private quiet = 0;
  private rnd: Rnd = mulberry32(7);
  private current: { wish: Wish; before: Set<ID> } | null = null;
  private restore: (() => void) | null = null;
  private listeners = new Set<() => void>();

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  snapshot = (): SiblingView => this.view;
  private set(patch: Partial<SiblingView>): void {
    this.view = { ...this.view, ...patch };
    this.listeners.forEach((f) => f());
  }

  get acting(): boolean {
    return this.busy || this.steps.length > 0;
  }

  start(seed = 7): void {
    this.mind = newMind(st().project, seed);
    this.rnd = mulberry32(seed);
    this.steps = [];
    this.current = null;
    this.quiet = 2.5;
    const [x, y] = home();
    this.hand = { x, y, pose: 'open', lift: 1, visible: false };
    this.set({ on: true, asking: null, holding: false, says: null });
  }

  /** "Please", or a click on the hand. */
  please(): void {
    const s = this.steps[0];
    if (s?.k === 'hold') {
      this.steps.shift();
      this.t = 0;
      this.set({ holding: false, says: 'here' });
    }
  }

  /** Switch off: finish what it is at (giving back what it holds), then put all it made in one group and ask. */
  async stop(): Promise<void> {
    if (!this.view.on) return;
    this.set({ on: false, holding: false, says: null });
    // (a pour that is under way ends first)
    while (this.busy) await new Promise((r) => setTimeout(r, 50));
    this.restore?.();
    for (const s of this.steps.splice(0)) {
      if (s.k === 'move') s.with?.(s.to(), 1);
      else if (s.k === 'run') await s.fn();
    }
    this.finish();
    this.hand.visible = false;
    this.set({ holding: false, says: null });
    const ids = (this.mind?.made ?? []).filter((id) => st().project.layers.some((l) => l.id === id));
    if (!ids.length) return this.set({});
    const r = groupUnits(ids);
    if (r.groupId) renameGroup(r.groupId, 'From your little sibling');
    st().select([]);
    this.set({ asking: r.groupId ?? ids[0] });
  }

  keep(): void {
    this.set({ asking: null });
  }

  takeOff(): void {
    const gone = new Set(this.mind?.made ?? []);
    const peels = st().project.peels;
    st().updateProject((d) => {
      d.layers = d.layers.filter((l) => !gone.has(l.id));
    }, { label: "Take off your sibling's things" });
    // (taking it all off leaves no glue marks of its own)
    st().updateProject((d) => {
      d.peels = peels;
    }, { noHistory: true });
    this.set({ asking: null });
  }

  tick(dt: number): void {
    if (!this.view.on || this.busy) return;
    if (!this.steps.length) {
      this.finish();
      this.quiet -= dt;
      if (this.quiet > 0 || !this.mind) return;
      const wish = decide(this.mind, st().project, st().selection);
      if (wish) this.perform(wish);
      else this.quiet = 2;
      return;
    }
    const s = this.steps[0];
    if (s.k === 'run') {
      this.steps.shift();
      const r = s.fn();
      if (r instanceof Promise) {
        this.busy = true;
        void r.finally(() => (this.busy = false));
      }
      return this.tick(0);
    }
    if (this.t === 0) this.from = [this.hand.x, this.hand.y];
    this.t += dt;
    if (s.k === 'hold') {
      // holds it up and waves it about
      const at: Vec2 = [this.from[0] + Math.sin(this.t * 5) * mm(5), this.from[1] - Math.abs(Math.sin(this.t * 2.5)) * mm(3)];
      [this.hand.x, this.hand.y] = at;
      s.with?.(at, this.t);
      if (this.t >= s.max) {
        this.hand.x = this.from[0];
        this.hand.y = this.from[1];
        this.please();
      }
      return;
    }
    const u = Math.min(1, this.t / s.dur);
    const e = u * u * (3 - 2 * u);
    const [tx, ty] = s.to();
    const w = (s.wobble ?? 4) * Math.sin(u * Math.PI);
    this.hand.x = this.from[0] + (tx - this.from[0]) * e + Math.sin(u * 11) * mm(w);
    this.hand.y = this.from[1] + (ty - this.from[1]) * e + Math.cos(u * 9) * mm(w * 0.6);
    if (s.pose) this.hand.pose = s.pose;
    if (s.lift !== undefined) this.hand.lift += (s.lift - this.hand.lift) * Math.min(1, u * 1.5);
    s.with?.([this.hand.x, this.hand.y], u);
    if (u >= 1) {
      this.steps.shift();
      this.t = 0;
    }
  }

  private finish(): void {
    if (!this.current || !this.mind) return;
    const { wish, before } = this.current;
    this.current = null;
    const now = st().project.layers.filter((l) => !before.has(l.id)).map((l) => l.id);
    this.mind = remember(this.mind, wish, st().project, now);
    this.quiet = 1.5 + this.rnd() * 2;
  }

  /** Runs one wish now (the player picks them itself; the film asks for them by name). */
  perform(wish: Wish): void {
    const p: Project = st().project;
    const r = this.rnd;
    this.finish();
    this.current = { wish, before: new Set(p.layers.map((l) => l.id)) };
    this.t = 0;
    this.hand.visible = true;
    const find = (id: ID) => st().project.layers.find((l) => l.id === id);
    const say = (says: string | null): Step => ({ k: 'run', fn: () => this.set({ says }) });
    const go = (to: () => Vec2, dur: number, rest: Partial<Extract<Step, { k: 'move' }>> = {}): Step => ({ k: 'move', to, dur, ...rest });
    const leave = go(home, 0.55, { pose: 'open', lift: 1 });
    const pat = (at: () => Vec2): Step[] => [
      go(at, 0.12, { pose: 'open', lift: 0, wobble: 0 }),
      go(() => [at()[0], at()[1] - mm(9)], 0.14, { lift: 0.5, wobble: 0 }),
      go(at, 0.12, { lift: 0, wobble: 0 }),
      go(at, 0.18, { wobble: 0 }),
    ];
    /** Brings new pieces in, the hand holding the first one, and presses them down. */
    const bring = (layers: Layer[], label: string, pose: HandPose = 'pinch', after: Step[] = []): Step[] => {
      if (!layers.length) return [];
      const dest = layers.map((l) => ({ ...l.transform }));
      const lead = dest[0];
      const carry = (at: Vec2) => layers.forEach((l, i) => place(l.id, { x: at[0] + dest[i].x - lead.x, y: at[1] + dest[i].y - lead.y }));
      return [
        {
          k: 'run',
          fn: () => {
            st().updateProject((d) => {
              for (const l of layers) d.layers.push(structuredClone({ ...l, transform: { ...l.transform, x: l.transform.x + W(), y: l.transform.y + H() } }) as never);
            }, { label: `Little sibling: ${label}` });
            carry([this.hand.x, this.hand.y]);
          },
        },
        go(() => [lead.x, lead.y], 0.85, { pose, lift: 0.3, with: carry }),
        ...pat(() => [lead.x, lead.y + mm(2)]),
        ...after,
      ];
    };
    /** Squeezes glue (or writes) along its path, the fingertip leading. */
    const draw = (g: GlueLayer, label: string, dur: number): Step[] => {
      const full = g.strokes;
      const start = full[0].points[0];
      return [
        go(() => start, 0.6, { pose: 'point', lift: 0.15 }),
        {
          k: 'run',
          fn: () => st().updateProject((d) => void d.layers.push(structuredClone({ ...g, strokes: partStrokes(full, 0).strokes }) as never), { label: `Little sibling: ${label}` }),
        },
        go(() => full[full.length - 1].points.at(-1)!, dur, {
          wobble: 0,
          lift: 0,
          with: (_at, u) => {
            const part = partStrokes(full, u);
            nudge(g.id, (l) => ({ ...(l as GlueLayer), strokes: part.strokes }));
            [this.hand.x, this.hand.y] = part.tip;
          },
        }),
      ];
    };

    if (wish.kind === 'sun') this.steps = [say('a sun!'), ...bring([sun(p, r)], 'a sun'), say(null), leave];
    else if (wish.kind === 'scrap') this.steps = [...bring([scrap(p, r)], 'glued a scrap there'), say('better'), leave, say(null)];
    else if (wish.kind === 'nose') {
      const photo = find(wish.on);
      this.steps = photo ? [...bring([noseSticker(p, photo, r)], 'a sticker on the nose', 'point'), say('hee'), go(() => [this.hand.x + mm(14), this.hand.y + mm(14)], 0.5, { lift: 0.5 }), leave, say(null)] : [];
    } else if (wish.kind === 'copy') {
      const src = find(wish.of);
      const mine = src ? copyOf(p, src, r) : [];
      this.steps = src && mine.length ? [go(() => [src.transform.x + mm(8), src.transform.y + mm(10)], 0.7, { pose: 'point', lift: 0.4 }), say('me too'), go(() => home(), 0.45, { lift: 1 }), ...bring(mine, 'made one too'), leave, say(null)] : [];
    } else if (wish.kind === 'treat') {
      const src = find(wish.of);
      if (src) {
        const star = sun(p, r);
        star.transform = { ...star.transform, x: src.transform.x, y: src.transform.y - mm(3), scale: 0.45 };
        this.steps = [say('ooh'), ...bring([star], 'decorated yours'), leave, say(null)];
      }
    } else if (wish.kind === 'take') {
      const src = find(wish.of);
      if (!src) return;
      const was = src.transform;
      const lifted = src.elevationMm;
      let off: Vec2 = [0, 0];
      const held = (at: Vec2) => place(src.id, { x: at[0] + off[0], y: at[1] + off[1], rotation: was.rotation + Math.sin((at[0] / mm(5)) * 0.8) * 0.16 });
      const giveBack = () => {
        nudge(src.id, (l) => ({ ...l, transform: was, elevationMm: lifted }));
        this.restore = null;
      };
      this.steps = [
        go(() => [was.x + mm(6), was.y + mm(9)], 0.7, { pose: 'open', lift: 0.3 }),
        {
          k: 'run',
          fn: () => {
            off = [was.x - this.hand.x, was.y - this.hand.y];
            nudge(src.id, (l) => ({ ...l, elevationMm: lifted + 5 }));
            st().select([]);
            this.restore = giveBack;
          },
        },
        go(() => [Math.min(W() * 0.74, was.x), Math.max(H() * 0.24, was.y - mm(20))], 0.6, { pose: 'pinch', lift: 1, with: held }),
        { k: 'run', fn: () => this.set({ holding: true, says: 'mine!' }) },
        { k: 'hold', max: 8, with: held },
        go(() => [was.x - off[0], was.y - off[1]], 0.7, { lift: 0.2, with: held, wobble: 0 }),
        { k: 'run', fn: giveBack },
        say(null),
        leave,
      ];
    } else if (wish.kind === 'glue') {
      this.steps = [say('glue!'), ...draw(puddle(p, r), 'lots of glue', 1.5), say('more'), ...pat(() => [this.hand.x, this.hand.y]), leave, say(null)];
    } else if (wish.kind === 'glitter') {
      let g = [...p.layers].reverse().find((l): l is GlueLayer => l.kind === 'glue' && !!this.mind?.made.includes(l.id));
      const first: Step[] = [];
      if (!g) {
        g = puddle(p, r);
        first.push(...draw(g, 'lots of glue', 1.2));
      }
      const path = g.strokes[0].points;
      const at = (i: number): Vec2 => [path[i][0] + mm(5), path[i][1] - mm(4)];
      this.steps = [
        ...first,
        say('GLITTER'),
        go(() => at(0), 0.7, { pose: 'pinch', lift: 0.7 }),
        go(() => at(path.length - 1), 0.7, { wobble: 6 }),
        go(() => at(Math.floor(path.length / 2)), 0.4, { wobble: 7 }),
        {
          k: 'run',
          fn: async () => {
            const prefs = useToolPrefs.getState();
            const keep = { glitterInk: prefs.glitterInk, glitterAmount: prefs.glitterAmount, glitterSize: prefs.glitterSize };
            prefs.set({ glitterInk: 'purple', glitterAmount: 1, glitterSize: 'chunky' });
            await pourGlitter({ path: puddlePath(st().project, g!), amount: 1 });
            useToolPrefs.getState().set(keep);
          },
        },
        go(() => at(3), 0.3, { wobble: 8 }),
        say(null),
        leave,
      ];
    } else if (wish.kind === 'sign') {
      const sig = signature(p, r);
      const end = (): Vec2 => [W() * 0.82, H() * 0.93];
      this.steps = [...draw(sig, 'signed it', 1.6), say('I DID IT'), go(() => [end()[0], end()[1] - mm(30)], 0.4, { pose: 'open', lift: 1 }), ...pat(() => [end()[0], end()[1] - mm(22)]), leave, say(null)];
    }
  }
}

export const sibling = new SiblingPlayer();
