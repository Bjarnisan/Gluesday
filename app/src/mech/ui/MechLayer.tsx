/**
 * Trying a mechanism right on the card: a small paper handle where the fingers go, and a canvas over the card while something moves.
 * At rest there is no canvas at all: then the card is drawn by the program as always. Loaded only for a card with a mechanism.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { engine } from '../../engine/Engine';
import { seesTilted, useRenderMode } from '../../state/renderMode';
import { useStore } from '../../state/store';
import type { Project, Vec2 } from '../../model/types';
import { prefersReducedMotion } from '../../ui/kit/useExit';
import { makeArt, readCard, releaseMechEngine, type Art } from '../art';
import { apply, mul, scaling, shift, type Mat } from '../frames';
import { Player } from '../player';
import { setWorking } from '../actions';
import { isOpen } from '../work';
import { OPEN_WORDS } from './words';
import type { Mech } from '../resolve';
import { useMech } from '../state';
import type { Grab, Which } from '../../hands/holding';
import type { HandsOver } from '../../hands/over';
import { useHands } from '../../hands/settings';
import { lazyHands, roomOf, whose } from '../../hands/who';
import './mech.css';

const HINTS: Record<Mech['kind'], [string, string]> = {
  flap: ['Open the door', 'Drag to open and shut the door, or click'],
  pullup: ['Pull the strip', 'Drag up to pull the picture out, down to push it back, or click'],
  jack: ['Pull the string', 'Drag down and let go, or click'],
  wheel: ['Turn the wheel', 'Drag round to turn the wheel, or click'],
};

/** Which way the handle stands off from the part (screen px), so it does not cover the part's own corner chips. */
const AWAY: Record<Mech['kind'], [number, number]> = { flap: [24, 0], pullup: [0, -4], jack: [0, 26], wheel: [0, 24] };

/** View > Show hands: loaded when it is on, never otherwise. */
const mechHands = lazyHands(() => import('../../hands/over'));

/** The art of the last card, kept while nothing on it changes. */
let kept: { key: readonly unknown[]; job: Promise<Art | null> } | null = null;

function artFor(p: Project, scale: number): Promise<Art | null> {
  const key = [p.layers, p.burn, p.spill, p.background, p.lighting, p.styleId, p.pieceDefaults, p.canvas, p.candle, p.crease, engine.isRenderOn(), engine.getRenderMode(), scale];
  if (kept && kept.key.every((v, i) => v === key[i])) return kept.job;
  const job = makeArt(p, { scale, onScreen: true });
  kept = { key, job };
  job.catch(() => {
    if (kept?.job === job) kept = null;
  });
  return job;
}

/** Picture px per canvas px, in steps, so that a small zoom does not make everything again. */
const scaleFor = (zoom: number): number => {
  const want = zoom * (window.devicePixelRatio || 1);
  return want <= 0.35 ? 0.35 : want <= 0.6 ? 0.6 : 1;
};

export default function MechLayer() {
  const project = useStore((s) => s.project);
  const zoom = useStore((s) => s.ui.zoom);
  const panX = useStore((s) => s.ui.panX);
  const panY = useStore((s) => s.ui.panY);
  const tool = useStore((s) => s.ui.tool);
  const tilted = useRenderMode(seesTilted);
  const show = useMech((s) => s.show);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<{ player: Player; art: Art; layers: Project['layers']; candle: Project['candle']; burn: Project['burn']; spill: Project['spill'] } | null>(null);
  const handCanvas = useRef<HTMLCanvasElement>(null);
  const hands = useRef<HandsOver | null>(null);
  /** The part a hand has hold of, and until when it is still on its way to it. */
  const pulled = useRef({ i: -1, wait: 0, opening: true });
  const stuck = useRef(new Set<string>());
  const raf = useRef(0);
  const soft = useRef(null as unknown as HTMLCanvasElement);
  soft.current ??= document.createElement('canvas');
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, setFrame] = useState(0);
  const [built, setBuilt] = useState(0);

  useEffect(() => {
    const off = engine.builder.onBuilt(() => setBuilt((n) => n + 1));
    return () => {
      off();
      releaseMechEngine();
    };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => readCard(project).mechs, [project, built]);
  const mechs = all.filter((m) => !isOpen(project, m.id));
  const opened = all.filter((m) => !mechs.includes(m));

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    raf.current = 0;
    // (what stuck is still free for the next pull, also when that comes after the parts were put away)
    live.current?.player.motions.forEach((q, i) => {
      const { id } = live.current!.art.resolved.mechs[i];
      if (q.jammed) stuck.current.add(id);
      else stuck.current.delete(id);
    });
    live.current = null;
    setOn(false);
  }, []);
  // the card changed under it: what was drawn is no longer true
  useEffect(() => {
    if (live.current && (live.current.layers !== project.layers || live.current.candle !== project.candle || live.current.burn !== project.burn || live.current.spill !== project.spill)) stop();
  }, [project.layers, project.candle, project.burn, project.spill, stop]);
  useEffect(() => {
    if (tool !== 'select' || tilted) stop();
  }, [tool, tilted, stop]);
  useEffect(() => stop, [stop]);

  const view = useCallback((): Mat => {
    const u = useStore.getState().ui;
    const k = useStore.getState().project.canvas.dpi / 25.4;
    const d = window.devicePixelRatio || 1;
    return mul(scaling(d), mul(shift(u.panX, u.panY), scaling(u.zoom * k)));
  }, []);

  const paint = useCallback(() => {
    const c = canvas.current;
    const l = live.current;
    if (!c || !l) return;
    const d = window.devicePixelRatio || 1;
    const w = Math.round(c.clientWidth * d);
    const h = Math.round(c.clientHeight * d);
    if (!w || !h) return;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const v = view();
    const k = useStore.getState().project.canvas.dpi / 25.4;
    l.player.draw(ctx, v);
    // only the part of the card where something is moving stays, with a soft border: the rest is the program's own picture
    const s = soft.current;
    if (s.width !== w >> 2 || s.height !== h >> 2) [s.width, s.height] = [w >> 2, h >> 2];
    const g = s.getContext('2d')!;
    g.setTransform(0.25, 0, 0, 0.25, 0, 0);
    g.clearRect(0, 0, w, h);
    l.art.resolved.mechs.forEach((m, i) => {
      const q = l.player.motions[i];
      if (!q.held && Math.abs(q.pos - l.player.restPos(i)) < 0.0005 && Math.abs(q.vel) < 0.001) return;
      const [x, y] = apply(v, [m.reach.x / k, m.reach.y / k]);
      const r = (m.reach.r / k) * Math.hypot(v[0], v[1]) * 1.12 + 8 * d;
      const f = g.createRadialGradient(x, y, r, x, y, r * 1.35);
      f.addColorStop(0, '#000');
      f.addColorStop(1, 'transparent');
      g.fillStyle = f;
      g.fillRect(x - r * 1.35, y - r * 1.35, r * 2.7, r * 2.7);
    });
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(s, 0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  }, [view]);

  const run = useCallback(() => {
    if (raf.current) return;
    let last = performance.now();
    const loop = (now: number) => {
      const l = live.current;
      if (!l) {
        raf.current = 0;
        return;
      }
      const moving = l.player.step(Math.min(0.05, (now - last) / 1000));
      last = now;
      paint();
      setFrame((n) => n + 1);
      if (moving) raf.current = requestAnimationFrame(loop);
      else {
        raf.current = 0;
        if (!l.player.moved) stop();
      }
    };
    raf.current = requestAnimationFrame(loop);
  }, [paint, stop]);

  useEffect(() => {
    void mechHands.ready();
    const off = useHands.subscribe(() => void mechHands.ready());
    return () => (off(), hands.current?.stop());
  }, []);
  /** Where the hand has the part it moves. */
  const grab = useCallback((now: number, dpr: number): Partial<Record<Which, Grab>> => {
    const l = live.current, { i, wait, opening } = pulled.current, q = l?.player.motions[i], by = mechHands();
    if (!l || !q || !by || !(q.held || q.shown || now < wait)) return {};
    type P = [number, number];
    const m = l.art.resolved.mechs[i], k = useStore.getState().project.canvas.dpi / 25.4, v = view(), { left } = whose();
    const put = (p: Vec2): P => apply(v, apply(m.frame, p).map((n) => n / k) as Vec2) as P, from = (a: P, b: P): P => [b[0] - a[0], b[1] - a[1]];
    const at = apply(v, l.player.handle(i)) as P, o = put([0, 0]), aimed = q.held && dpr > 0;
    // (a string has nothing to put the fingers under)
    if (m.kind === 'jack') return { lead: { at, aimed } };
    if (m.kind === 'flap') {
      const g = by.doorFinger(o, at, from(o, put([m.len, 0])), opening);
      return g ? { [by.handFor(g.out!, left)]: { ...g, aimed } } : {};
    }
    // a wheel by its rim, from outside; the tab of a figure by its side, so that what comes up is seen
    if (m.kind === 'wheel') return { lead: { at, pose: 'tips', into: from(at, o), out: from(o, at), aimed } };
    // (from the nearer side of the card; in its middle third the leading hand)
    const share = (at[0] - v[4]) / (v[0] * useStore.getState().project.canvas.widthPx * 25.4 / useStore.getState().project.canvas.dpi), onLeft = share < 1 / 3 || (share < 2 / 3 && left);
    const across = from(o, put([1, 0])), way = across[0] < 0 === onLeft ? 1 : -1, out: P = [across[0] * way, across[1] * way + Math.abs(across[0]) * 0.35];
    const l5 = (5 * Math.hypot(v[0], v[1])) / (Math.hypot(...across) || 1);
    return { [onLeft === left ? 'lead' : 'other']: { at: [at[0] + across[0] * way * l5, at[1] + across[1] * way * l5], pose: 'tips', into: [-out[0], -out[1]], out, aimed } };
  }, [view]);
  const withHand = useCallback((i: number): number => {
    const m = mechHands(), el = handCanvas.current;
    if (!m || !el || i < 0) return 0;
    pulled.current = { i, wait: performance.now() + m.COME_MS + 60, opening: (live.current?.player.motions[i].pos ?? 0) < 0.5 };
    hands.current?.stop();
    hands.current = new m.HandsOver(el, whose(), (w, h, dpr) => {
      const v = view();
      return roomOf(w, h, dpr, [v[4], v[5]], Math.hypot(v[0], v[1]));
    }, grab);
    hands.current.wake();
    return m.COME_MS;
  }, [grab, view]);
  /** It goes by itself: at once, or when the hand is there. */
  const tapBy = useCallback((p: Player, i: number): void => {
    const go = () => {
      if (live.current?.player !== p || p.motions[i].held) return;
      p.tap(i);
      run();
    };
    const ms = withHand(i);
    if (ms) setTimeout(go, ms);
    else go();
  }, [run, withHand]);

  /** The player for the card as it is now; null when nothing can move. */
  const ready = useCallback(async (): Promise<Player | null> => {
    const s = useStore.getState();
    if (live.current) return live.current.player;
    setBusy(true);
    try {
      const art = await artFor(s.project, scaleFor(s.ui.zoom));
      if (!art || useStore.getState().project.layers !== s.project.layers || useStore.getState().project.candle !== s.project.candle) return null;
      if (!live.current) {
        const player = new Player(art.config, art.pictures);
        art.resolved.mechs.forEach((m, i) => (player.motions[i].jammed = stuck.current.has(m.id)));
        live.current = { player, art, layers: s.project.layers, candle: s.project.candle, burn: s.project.burn, spill: s.project.spill };
      }
      setOn(true);
      return live.current.player;
    } catch (e) {
      console.warn('The moving parts could not be drawn', e);
      return null;
    } finally {
      setBusy(false);
    }
  }, []);
  const indexOf = (id: string): number => live.current?.art.resolved.mechs.findIndex((m) => m.id === id) ?? -1;

  // a view that moves takes the pictures along
  useEffect(() => {
    if (live.current) paint();
  }, [zoom, panX, panY, on, paint]);

  // --- it shows what it can do ------------------------------------------------------------------------------------------------
  useEffect(() => {
    if (!show) return;
    let alive = true;
    const times: number[] = [];
    void (async () => {
      const p = await ready();
      const i = indexOf(show.id);
      if (!alive || !p || i < 0) return;
      const still = prefersReducedMotion();
      const go = () => {
        if (live.current?.player !== p || p.motions[i].held) return;
        tapBy(p, i);
      };
      go();
      // a second pull where the first one stuck; a door and a figure go back again
      const back = () => {
        if (live.current?.player !== p || p.motions[i].held) return;
        if (p.motions[i].jammed) {
          go();
          times.push(window.setTimeout(shut, 1700));
        } else shut();
      };
      const shut = () => {
        if (live.current?.player !== p || p.motions[i].held || p.motions[i].turns) return;
        withHand(i);
        p.motions[i].send(0);
        run();
      };
      times.push(window.setTimeout(back, still ? 900 : 1700));
    })();
    return () => {
      alive = false;
      times.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [show?.n]);

  // --- a click beside it: everything goes back, so that the card can be worked on ---------------------------------------------
  useEffect(() => {
    if (!on) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Element | null;
      const l = live.current;
      if (!l || t?.closest('.mech-handle') || !t?.closest('.viewport')) return;
      l.player.motions.forEach((q, i) => (q.turns ? (q.pos = q.target = 0) : q.send(l.player.restPos(i))));
      run();
      setTimeout(() => live.current === l && !l.player.motions.some((q) => q.held) && stop(), 420);
    };
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [on, run, stop]);

  if (!all.length || tilted) return null;
  const k = project.canvas.dpi / 25.4;
  const toScreen = ([x, y]: Vec2): Vec2 => [x * zoom + panX, y * zoom + panY];
  const cardMm = (e: { clientX: number; clientY: number }): Vec2 => {
    // (the canvas itself has no place on the screen while it is hidden)
    const r = canvas.current!.parentElement!.getBoundingClientRect();
    return [(e.clientX - r.left - panX) / zoom / k, (e.clientY - r.top - panY) / zoom / k];
  };

  return (
    <>
      <canvas ref={canvas} className="mech-canvas" hidden={!on} aria-hidden data-testid="mech-canvas" />
      <canvas ref={handCanvas} width={1} height={1} className="mech-canvas is-hand" aria-hidden data-testid="mech-hand" />
      {opened.map((m) => {
        // below where it was: the place itself is being worked on
        const box = m.kind === 'flap' ? ([[0, -m.wid / 2], [m.len, -m.wid / 2], [0, m.wid / 2], [m.len, m.wid / 2]] as Vec2[]) : ([[0, m.len]] as Vec2[]);
        const at = box.map((v) => toScreen(apply(m.frame, v)));
        const x = at.reduce((s, v) => s + v[0], 0) / at.length;
        const y = Math.max(...at.map((v) => v[1]));
        return (
          <button key={m.id} type="button" className="mech-back vp-ui" style={{ transform: `translate(${x}px, ${y + 10}px) translate(-50%, 0)` }} data-testid={`mech-back-${m.kind}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => setWorking(m, false)}>
            {OPEN_WORDS[m.kind as keyof typeof OPEN_WORDS][1]}
          </button>
        );
      })}
      {tool === 'select' &&
        mechs.map((m) => {
          const i = on ? indexOf(m.id) : -1;
          const at = i >= 0 ? toScreen(live.current!.player.handle(i).map((v) => v * k) as Vec2) : toScreen(apply(m.frame, m.hold));
          // away from the part, whichever way it is turned
          const o = toScreen(apply(m.frame, [0, 0]));
          const e = toScreen(apply(m.frame, m.kind === 'flap' ? [1, 0] : [0, 1]));
          const l = Math.hypot(e[0] - o[0], e[1] - o[1]) || 1;
          const dir: Vec2 = [(e[0] - o[0]) / l, (e[1] - o[1]) / l];
          const side: Vec2 = m.kind === 'pullup' ? [-dir[1], dir[0]] : [0, 0];
          const d = AWAY[m.kind][0] || AWAY[m.kind][1];
          const open = i >= 0 && m.kind === 'flap' && live.current!.player.motions[i].pos > 0.5 ? -1 : 1;
          const x = at[0] + dir[0] * d * open - side[0] * 34;
          const y = at[1] + dir[1] * d * open - side[1] * 34;
          return <Handle key={m.id} mech={m} x={x} y={y} angle={Math.atan2(dir[1], dir[0])} busy={busy} on={on} cardMm={cardMm} ready={ready} index={() => indexOf(m.id)} run={run} tapBy={tapBy} withHand={withHand} warm={() => void artFor(useStore.getState().project, scaleFor(zoom)).catch(() => {})} stop={stop} />;
        })}
    </>
  );
}

function Handle(props: {
  mech: Mech;
  x: number;
  y: number;
  angle: number;
  busy: boolean;
  /** Something is moving: no hint in the way. */
  on: boolean;
  cardMm: (e: { clientX: number; clientY: number }) => Vec2;
  ready: () => Promise<Player | null>;
  index: () => number;
  run: () => void;
  tapBy: (p: Player, i: number) => void;
  withHand: (i: number) => number;
  warm: () => void;
  stop: () => void;
}) {
  const { mech } = props;
  const drag = useRef<{ id: number; from: Vec2; to: Vec2; sx: number; sy: number; moved: boolean; player: Player | null; i: number } | null>(null);
  const skipClick = useRef(false);
  const [held, setHeld] = useState(false);
  const [name, tip] = HINTS[mech.kind];
  const now = useRef(props);
  now.current = props;

  const tap = async () => {
    const p = await props.ready();
    const i = now.current.index();
    if (!p || i < 0) return;
    props.tapBy(p, i);
  };
  const step = async (by: number) => {
    const p = await props.ready();
    const i = now.current.index();
    if (!p || i < 0) return;
    const q = p.motions[i];
    q.send(q.turns ? q.pos + by : Math.max(0, Math.min(1, Math.round((q.pos + by) * 10) / 10)));
    props.run();
  };
  return (
    <button
      type="button"
      className={`mech-handle vp-ui is-${mech.kind} ${props.busy ? 'is-busy' : ''} ${held ? 'pk-no-tip' : ''}`}
      style={{ transform: `translate(${props.x}px, ${props.y}px) translate(-50%, -50%)` }}
      data-tip={props.on ? undefined : tip}
      aria-label={`${mech.name}: ${name.toLowerCase()}`}
      data-testid={`mech-handle-${mech.kind}`}
      onPointerEnter={props.warm}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        setHeld(true);
        e.currentTarget.setPointerCapture(e.pointerId);
        const at = props.cardMm(e);
        const d = { id: e.pointerId, from: at, to: at, sx: e.clientX, sy: e.clientY, moved: false, player: null as Player | null, i: -1 };
        drag.current = d;
        void props.ready().then((p) => {
          d.i = now.current.index();
          if (!p || d.i < 0) return;
          d.player = p;
          // (the hand may have gone on while the pictures were made)
          if (drag.current === d && d.moved) {
            p.grab(d.i, d.from);
            props.withHand(d.i);
            p.move(d.to);
            props.run();
          }
        });
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        d.to = props.cardMm(e);
        if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) {
          d.moved = true;
          d.player?.grab(d.i, d.from);
          if (d.player) props.withHand(d.i);
        }
        if (d.moved && d.player) {
          d.player.move(d.to);
          props.run();
        }
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        setHeld(false);
        skipClick.current = !!d?.moved;
        if (d?.moved) {
          d.player?.release();
          props.run();
        }
      }}
      onPointerCancel={() => {
        drag.current?.player?.release();
        drag.current = null;
        setHeld(false);
        props.run();
      }}
      onClick={() => {
        if (skipClick.current) skipClick.current = false;
        else void tap();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        const more = mech.kind === 'jack' ? ['ArrowDown', 'ArrowRight'] : ['ArrowUp', 'ArrowRight'];
        if (more.includes(e.key)) void step(mech.kind === 'wheel' ? 1 / 24 : 0.1);
        else if (e.key.startsWith('Arrow')) void step(mech.kind === 'wheel' ? -1 / 24 : -0.1);
        else if (e.key === 'Escape') props.stop();
        else if (e.key !== ' ' && e.key !== 'Enter') return;
        else {
          e.stopPropagation();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
      }}
      onKeyUp={(e) => e.stopPropagation()}
    >
      <span style={{ transform: `rotate(${props.angle}rad)` }}>
        <svg width="20" height="12" viewBox="0 0 20 12" aria-hidden>
          <path d="M1 6 L6.5 1 V4.3 H13.5 V1 L19 6 L13.5 11 V7.7 H6.5 V11 Z" fill="#2b2119" />
        </svg>
      </span>
    </button>
  );
}
