/**
 * The desk in the viewport: starts the recording (session.ts), turns the project into a scene, moves from one scene to the
 * next and hands it to a DeskPainter. The canvases take no pointer input and are hidden from assistive tech: what can be
 * done with the desk is in the broom, the menus and the right-click menu, and a thrown-away piece can also be dragged
 * back onto the card (useTake.ts).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getAssetBitmap } from '../../assets/assetStore';
import { engine } from '../../engine/Engine';
import { workingView } from '../../engine/workingView';
import type { ID, Layer, Project } from '../../model/types';
import { layoutOf } from '../../render/capture/caps';
import { deskLightFor } from '../../render/deskPass';
import { computeLight } from '../../render/light';
import { candleLit } from '../../model/candle';
import { useStore } from '../../state/store';
import { shownView, useShownView } from '../../state/shownView';
import { seesTilted, useRenderMode } from '../../state/renderMode';
import { prefersReducedMotion } from '../../ui/kit/useExit';
import { glideLanding } from '../../ui/viewport/viewActions';
import { onTaken, useHands } from '../../hands/settings';
import { lazyHands, roomOf, whose } from '../../hands/who';
import { anyInAir, onLanded, withoutFlying } from '../flying';
import { useOneLater } from '../../util/oneLater';
import { afterTheCut, deskMayFollow, onlyLeftovers } from './follows';
import { deskScene } from '../scene';
import { getPileUp, handFollows, onPileUp, startDesk } from '../session';
import type { Desk, DeskPainter, DeskScene, DeskView } from '../types';
import { engineOutlines } from './actions';
import { between, MOTION_MS, motionKind, REDUCED_MS, type MotionKind } from './motion';
import { DeskPaint2D } from './paint2d';
import { gpuMark } from './gpuMark';
import { lookLater } from './lookLater';
import { around, DESK_MARGIN, deskMove, farView, reachesFurther, reaching, scrapBox, seenBy, type Painted, type Region } from './deskMove';
import { useTake, type Held } from './useTake';
import { useTiltedDesk } from './useTiltedDesk';
import type { BroomHand, TakingHand } from './deskHands';
import { atPageStart, notLaidOut } from '../../ui/kit/sizeAtStart';

/** View > Show hands: loaded when it is on, never otherwise. */
const deskHands = lazyHands(() => import('./deskHands'));

/** The view has rested (ms) after a pan or a jump, and after the mouse wheel: longer than from one notch to the next of a wheel turned slowly. */
const REST_MS = 90, WHEEL_REST_MS = 250;
/** After so long a rest the picture that reaches every scrap is made out of sight, before a pan needs it (reachesFurther). */
const AHEAD_MS = 1200;

/** The canvas reaches beyond the viewport (deskMove.ts). */
const WIDER = { left: -DESK_MARGIN, top: -DESK_MARGIN, width: `calc(100% + ${2 * DESK_MARGIN}px)`, height: `calc(100% + ${2 * DESK_MARGIN}px)`, transformOrigin: '0 0' } as const;
/** The coarse picture of every scrap: shown only in place of the desk's own while a zoom out reaches past that (deskMove.ts farView). */
const FAR = { transformOrigin: '0 0', visibility: 'hidden' } as const;

export const usePileUp = (): boolean => useSyncExternalStore(onPileUp, getPileUp, getPileUp);

const pictures = new Map<ID, CanvasImageSource | null>();
function pictureSource(redraw: () => void): (id: ID) => CanvasImageSource | null {
  return (id) => {
    const hit = pictures.get(id);
    if (hit !== undefined) return hit;
    pictures.set(id, null);
    getAssetBitmap(id).then(
      (b) => {
        pictures.set(id, b);
        if (pictures.size > 40) pictures.delete(pictures.keys().next().value!);
        redraw();
      },
      () => setTimeout(() => pictures.delete(id), 3000), // (not in this card: blank paper; asked again later)
    );
    return null;
  };
}

/** Same piece as far as its scraps go? Moving, turning and renaming do not count (a drag must not work out the desk again). */
function sameCutLayer(a: Layer, b: Layer): boolean {
  if (a === b) return true;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Layer>) {
    if (k === 'name' || k === 'elevationMm' || k === 'locked' || k === 'transform') continue;
    if (a[k] !== b[k]) return false;
  }
  return a.transform.scale === b.transform.scale && a.transform.aspect === b.transform.aspect;
}
export function sameForDesk(a: Project, b: Project): boolean {
  if (a === b) return true;
  if (a.id !== b.id || a.desk !== b.desk || a.canvas !== b.canvas || a.pieceDefaults !== b.pieceDefaults || a.styleId !== b.styleId || a.groups !== b.groups) return false;
  if (a.layers === b.layers || !b.desk) return true;
  const of = new Set(b.desk.events.flatMap((e) => ((e.k === 'cut' || e.k === 'liner') && !e.was ? [e.of] : [])));
  const live = (p: Project): Layer[] => p.layers.filter((l) => of.has(l.id));
  const x = live(a), y = live(b);
  return x.length === y.length && x.every((l, i) => sameCutLayer(l, y[i]));
}

export function deskViewOf(project: Project, ui: { zoom: number; panX: number; panY: number }, size: { w: number; h: number }, dpr: number, renderOn: boolean): DeskView {
  const seen = renderOn ? project : workingView(project);
  const l = deskLightFor(computeLight(seen));
  const mm = 25.4 / project.canvas.dpi;
  const f = layoutOf(seen).frameRect;
  return {
    x: ui.panX, y: ui.panY, pxPerMm: ui.zoom / mm, width: size.w, height: size.h, dpr,
    light: { dir: l.dir, rgb: [0, 1, 2].map((i) => l.col[i] * Math.max(0, l.dir[2]) + l.amb[i]) as [number, number, number] },
    keepOut: { x0: f[0] * mm, y0: f[1] * mm, x1: f[2] * mm, y1: f[3] * mm },
  };
}

/** A picture of the desk being made out of sight (DeskPaint2D.steps). */
interface Job extends Painted {
  quick: boolean;
  on: OffscreenCanvas;
  steps: Generator<number, void, void>;
  raf: number;
  timer?: ReturnType<typeof setTimeout>;
  /** Behind the card: begun and gone on with only while nothing else wants the page or the graphics process (calm), each step once that process is through with the one before (mark). */
  slow?: boolean;
  mark?: (() => boolean) | null;
}
/** With one screen frame it goes on for this long, or for about this many px, whichever is first. */
const STEP_MS = 4, STEP_PX = 1_500_000;

/** Lays the canvas where it shows `r`, each of its px on one of the screen. */
function layAt(el: HTMLCanvasElement, r: Region, dpr: number): void {
  Object.assign(el.style, { left: `${r.x0}px`, top: `${r.y0}px`, width: `${el.width / dpr}px`, height: `${el.height / dpr}px` });
}

const whenCut = afterTheCut({ building: () => engine.getStatus().building > 0, handRestsFor: () => engine.handRestsFor() });

interface Motion {
  from: DeskScene;
  kind: MotionKind;
  start: number;
  ms: number;
  reduced: boolean;
}

export function DeskLayer() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const heldCanvas = useRef<HTMLCanvasElement>(null);
  const farCanvas = useRef<HTMLCanvasElement>(null);
  const held = useRef<Held | null>(null);
  const pressed = useRef(false);
  const heldPainter = useRef<DeskPainter | null>(null);
  const pile = usePileUp();
  // The card as far as the desk goes (sameForDesk): the same object while pieces only move, so a drag draws nothing here. What a picture of
  // the desk is made with is read from the store when it is made (viewNow).
  const live = useRef(useStore.getState().project);
  const asked = useStore((s) => (sameForDesk(live.current, s.project) ? live.current : (live.current = s.project)));
  // (the card goes first: follows.ts; not while a hand has hold of a scrap)
  const { value: card } = useOneLater(asked, (was, now) => !held.current && deskMayFollow(was, now) && (onlyLeftovers(was, now) && !anyInAir() ? whenCut : true));
  const { zoom, panX, panY } = useShownView();
  const renderOn = useStore((s) => s.ui.renderOn);
  const tilted = useRenderMode(seesTilted);
  const dark = useStore((s) => candleLit(s.project) && s.ui.renderOn && !s.ui.behindView && !s.ui.byLamp) && !tilted; // (only the candle behind the card is lit; the tilted view is by day)
  const [tick, setTick] = useState(0);
  // one mark for everything that lies or walks on the desk: scraps, handmade sheets, the cat (desk.css)
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-desk-night', dark);
    return () => document.documentElement.removeAttribute('data-desk-night');
  }, [dark]);

  // recording: on while the viewport is there
  useEffect(() => {
    const stop = startDesk({ outlineOf: (id) => engine.builder.latest(id), picked: () => useStore.getState().selection });
    const off = useStore.subscribe((s, p) => void (s.selection !== p.selection && handFollows(s.selection)));
    return () => {
      off();
      stop();
    };
  }, []);

  const active = pile && !!card.desk?.events.length;
  // outlines arrive with the builds
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const off = engine.builder.onBuilt(() => {
      raf ||= requestAnimationFrame(() => {
        raf = 0;
        setTick((t) => t + 1);
      });
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [active]);

  const scene = useMemo(() => deskScene(pile ? card : { ...card, desk: undefined }, engineOutlines(card)), [card, pile, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const st = useRef<{ painter: DeskPainter | null; shown: DeskScene | null; scene: DeskScene; desk: Desk | undefined; card: string; motion: Motion | null; raf: number; late: ReturnType<typeof setTimeout> | 0; ahead?: ReturnType<typeof setTimeout> | 0; aheadFor?: DeskScene; wheel?: boolean; broom?: BroomHand | null; taking?: TakingHand | null; painted?: (Painted & { quick: boolean }) | null; job?: Job | null; behind?: boolean; /** The same desk with other outlines, come while scraps still land on it: shown when they lie. */ next?: DeskScene | null; far?: Painted | null; farJob?: Job | null; /** What is about to land, being drawn out of sight. */ coming?: Job | null; farT?: ReturnType<typeof setTimeout> | 0; size?: { w: number; h: number } }>({
    painter: null, shown: null, scene, desk: undefined, card: '', motion: null, raf: 0, late: 0,
  });

  // tilted: the renderer lays the desk on its table, this canvas is empty
  const tiltedNow = useRef(tilted);
  tiltedNow.current = tilted;
  const viewNow = (): DeskView | null => {
    const el = canvas.current?.parentElement;
    if (!el) return null;
    const s = useStore.getState();
    // (asked of the page itself, the size makes it lay out everything that has just changed there and then: at every undo, in the middle of it)
    return deskViewOf(s.project, shownView(), st.current.size ?? { w: el.clientWidth, h: el.clientHeight }, Math.min(3, window.devicePixelRatio || 1), s.ui.renderOn);
  };
  /** Lets go of the coarse picture being made. */
  const dropFar = (): void => {
    const j = st.current.farJob;
    if (!j) return;
    cancelAnimationFrame(j.raf);
    clearTimeout(j.timer);
    j.on.width = j.on.height = 0;
    st.current.farJob = null;
  };
  /** Lets go of what is about to land. */
  const dropComing = (): void => {
    const j = st.current.coming;
    if (!j) return;
    cancelAnimationFrame(j.raf);
    clearTimeout(j.timer);
    j.on.width = j.on.height = 0;
    st.current.coming = null;
  };
  /**
   * Draws every scrap of a desk once, out of sight, a little with each screen frame and only while nothing else wants the page; then `land`. The painter
   * keeps what it has drawn: in the landing itself they are only laid down. Drawn there they held up the letter that was typed just then.
   */
  const readyToLand = (scene: DeskScene, desk: Desk | undefined, land: () => void): void => {
    const r = st.current, v = viewNow();
    if (!v || !r.painter?.steps) return land();
    const region = around(v), on = new OffscreenCanvas(Math.max(1, Math.round(region.w * v.dpr)), Math.max(1, Math.round(region.h * v.dpr)));
    const j: Job = { scene, view: v, region, quick: false, on, steps: r.painter.steps(withoutFlying(scene, desk?.events), seenBy(v, region), on), raf: 0, slow: true };
    r.coming = j;
    const go = (): void => {
      if (!calm()) return lookLater(j, calm, go);
      for (let px = 0, t = performance.now(); px < STEP_PX && performance.now() - t < STEP_MS; ) {
        const n = j.steps.next();
        if (n.done) {
          dropComing();
          return land();
        }
        px += n.value;
      }
      j.raf = requestAnimationFrame(go);
    };
    j.raf = requestAnimationFrame(go);
  };
  /** The desk's own picture is shown, or (`far`) the coarse one in its place. */
  const showFar = (far: boolean): void => {
    if (canvas.current) canvas.current.style.visibility = far ? 'hidden' : '';
    if (farCanvas.current) farCanvas.current.style.visibility = far ? 'visible' : 'hidden';
  };
  /** Lets go of the picture being made. */
  const drop = (): void => {
    const j = st.current.job;
    if (!j) return;
    cancelAnimationFrame(j.raf);
    clearTimeout(j.timer);
    j.on.width = j.on.height = 0;
    st.current.job = null;
  };
  /** Makes a new picture of the desk for the view as it is, out of sight and a little with each screen frame, then shows it. */
  const remake = (quick: boolean, slow = false): void => {
    const r = st.current, el = canvas.current, v = viewNow();
    if (el && typeof OffscreenCanvas !== 'undefined') r.painter ??= new DeskPaint2D(el, pictureSource(() => paint.current()));
    if (!el || !v || !r.painter?.steps || typeof OffscreenCanvas === 'undefined') {
      r.behind = false;
      return paint.current(quick);
    }
    drop();
    const scene = r.scene, region = reaching(v, scrapBox(scene)), on = new OffscreenCanvas(Math.max(1, Math.round(region.w * v.dpr)), Math.max(1, Math.round(region.h * v.dpr)));
    const j: Job = { scene, view: v, region, quick, on, steps: r.painter.steps(withoutFlying(scene, r.desk?.events), seenBy(quick ? { ...v, draft: true } : v, region), on), raf: 0, slow };
    r.job = j;
    const go = (): void => {
      if (j.slow && !calm()) return lookLater(j, calm, go);
      if (j.slow && j.mark && !j.mark()) return void (j.raf = requestAnimationFrame(go));
      for (let px = 0, t = performance.now(); px < STEP_PX && performance.now() - t < STEP_MS; ) {
        const n = j.steps.next();
        if (n.done) return show();
        px += n.value;
      }
      if (j.slow) j.mark = gpuMark();
      j.raf = requestAnimationFrame(go);
    };
    const show = (): void => {
      // (the page waits at the copy for all that stands before it in the graphics process: in a new browser the first drawings of the card)
      if (!engine.atRest()) return void (j.raf = requestAnimationFrame(show));
      el.width = on.width;
      el.height = on.height;
      el.getContext('2d')?.drawImage(on, 0, 0);
      drop();
      layAt(el, region, v.dpr);
      r.painted = { scene, view: v, region, quick };
      r.behind = false;
      follow();
      if (!quick) planFar();
    };
    if (slow && !calm()) lookLater(j, calm, go);
    else j.raf = requestAnimationFrame(go);
  };
  /** The view has moved, or rests (`still`): the picture of the desk goes with it, and a new one is begun when it is not enough. */
  const follow = (still = !st.current.late): void => {
    const r = st.current, el = canvas.current, p = r.painted, v = viewNow();
    if (r.behind) {
      // the desk as it was goes with the view meanwhile; at rest elsewhere the new one is begun again for the view as it is then
      const to = el && v && p && !tiltedNow.current ? deskMove(p, v) : null;
      showFar(false);
      if (el && to) el.style.transform = to.x || to.y || to.k !== 1 ? `translate(${to.x}px, ${to.y}px) scale(${to.k})` : '';
      if (still && v && (!r.job || Math.abs(r.job.view.pxPerMm / v.pxPerMm - 1) >= 1e-9 || r.job.view.width !== v.width || r.job.view.height !== v.height)) remake(false, true);
      return;
    }
    const to = el && v && p?.scene === r.scene && !r.motion && !r.broom && !r.taking && !held.current && !tiltedNow.current ? deskMove(p, v) : null;
    if (!el || !v || !p || !to) return paint.current(!still);
    el.style.transform = to.x || to.y || to.k !== 1 ? `translate(${to.x}px, ${to.y}px) scale(${to.k})` : '';
    // scraps beyond the picture in a zoom out: the coarse one of them all goes along in its place
    const f = r.far, fe = farCanvas.current, tf = !still && !to.covers && f && fe && f.scene === r.scene ? deskMove(f, v) : null;
    if (fe && tf?.covers) fe.style.transform = `translate(${tf.x}px, ${tf.y}px) scale(${tf.k})`;
    showFar(!!tf?.covers);
    // While the view moves the picture there is goes along, however far it is stretched: every scrap made anew for each step of a zoom kept
    // the graphics process busy for the whole of it on a desk of many scraps. At rest a new one is made, a pan needs none (the same picture,
    // moved by whole px).
    if (!still) return;
    const same = (a: DeskView): boolean => Math.abs(a.pxPerMm / v.pxPerMm - 1) < 1e-9;
    if (to.enough && !p.quick && same(p.view)) return;
    if (r.job && !r.job.quick && same(r.job.view)) return;
    remake(false);
  };
  /** Nothing else wants the page or the graphics process: no hand, no move of the view, no build, no new picture of the card being made. */
  const calm = (): boolean => {
    const r = st.current, s = engine.getStatus();
    return !r.late && !r.motion && !r.broom && !r.taking && !held.current && !pressed.current && !s.building && !s.finishing && !s.warming;
  };
  /**
   * While the view rests: the picture that reaches every scrap, made now, once for a scene, so that the first longer pan finds it
   * there. Made during that pan instead it held the screen up three times for 0.1 to 0.5 s: the graphics process takes in every
   * scrap anew for the first such picture of a page.
   */
  const planAhead = (): void => {
    const r = st.current;
    clearTimeout(r.ahead || undefined);
    r.ahead = 0;
    if (!r.painted || r.painted.quick || r.aheadFor === r.scene || typeof OffscreenCanvas === 'undefined') return;
    r.ahead = setTimeout(() => {
      r.ahead = 0;
      const p = r.painted, v = viewNow();
      if (!p || p.quick || r.job || r.late || r.motion || r.broom || r.taking || held.current || tiltedNow.current || !v || p.scene !== r.scene || r.aheadFor === r.scene) return;
      const to = deskMove(p, v);
      if (!to || !to.enough || to.k !== 1) return;
      r.aheadFor = r.scene;
      // (the picture there is, where it lies now)
      if (reachesFurther({ ...p, view: v, region: { ...p.region, x0: p.region.x0 + to.x, y0: p.region.y0 + to.y } }, v)) remake(false, true);
    }, AHEAD_MS);
  };
  /**
   * While the view rests: the coarse picture of every scrap, made once for a scene, where the desk's own does not hold them all (deskMove.ts
   * farView). Like the desk made anew, behind the card: only while nothing else wants the page or the graphics process.
   */
  const planFar = (): void => {
    const r = st.current;
    clearTimeout(r.farT || undefined);
    r.farT = 0;
    const now = viewNow();
    if (typeof OffscreenCanvas === 'undefined' || !now || (r.far?.scene === r.scene && deskMove(r.far, now)) || r.farJob?.scene === r.scene) return;
    r.farT = setTimeout(() => {
      r.farT = 0;
      const p = r.painted, v = viewNow(), el = farCanvas.current;
      if (!el || !p || p.quick || p.scene !== r.scene || !v || !r.painter?.steps || tiltedNow.current) return;
      if (r.job || !calm()) return planFar();
      const want = farView(p, v);
      if (!want) return void (r.far = null);
      dropFar();
      const { region, dpr } = want, scene = r.scene, on = new OffscreenCanvas(Math.max(1, Math.round(region.w * dpr)), Math.max(1, Math.round(region.h * dpr)));
      const j: Job = { scene, view: v, region, quick: true, on, steps: r.painter.steps(withoutFlying(scene, r.desk?.events), { ...seenBy(v, region), dpr, draft: true }, on), raf: 0, slow: true };
      r.farJob = j;
      const go = (): void => {
        if (r.scene !== scene) return dropFar();
        if (!calm()) return lookLater(j, calm, go);
        if (j.mark && !j.mark()) return void (j.raf = requestAnimationFrame(go));
        for (let px = 0, t = performance.now(); px < STEP_PX && performance.now() - t < STEP_MS; ) {
          const n = j.steps.next();
          if (n.done) {
            el.width = on.width;
            el.height = on.height;
            el.getContext('2d')?.drawImage(on, 0, 0);
            Object.assign(el.style, { left: `${region.x0}px`, top: `${region.y0}px`, width: `${region.w}px`, height: `${region.h}px` });
            r.far = { scene, view: v, region };
            return dropFar();
          }
          px += n.value;
        }
        j.mark = gpuMark();
        j.raf = requestAnimationFrame(go);
      };
      j.raf = requestAnimationFrame(go);
    }, AHEAD_MS);
  };
  const moved = useRef(follow);
  moved.current = follow;
  const paint = useRef((_draft?: boolean) => undefined as void);
  paint.current = (draft = false) => {
    const r = st.current;
    const el = canvas.current;
    if (!el || (!r.size && notLaidOut())) return; // (the first picture is begun when the page has its measures)
    // (a new look of the same scraps is made behind the card, unless a hand wants the desk now)
    if (r.behind && !r.motion && !r.broom && !r.taking && !held.current && !tiltedNow.current) return remake(false, true);
    r.behind = false;
    const m = r.motion, now = performance.now(), hands = tiltedNow.current ? null : deskHands();
    if (r.broom && (!hands || r.broom.over(now))) r.broom = null;
    if (r.taking && (!hands || r.taking.over(now))) r.taking = null;
    let show = r.scene, landed = false;
    if (m) {
      const t = (now - m.start) / m.ms;
      if (t >= 1) (r.motion = null), (landed = !!r.next);
      else show = between(m.from, r.scene, m.kind, t, m.reduced, r.broom ? hands?.SWEEP : undefined);
    }
    r.shown = show;
    show = tiltedNow.current ? { ...show, scraps: [] } : withoutFlying(show, r.desk?.events);
    if (r.motion || r.broom || r.taking) r.raf ||= requestAnimationFrame(() => ((r.raf = 0), paint.current()));
    if (!show.scraps.length && !r.painter) return;
    const v = viewNow();
    if (!v) return;
    r.painter ??= new DeskPaint2D(el, pictureSource(() => paint.current()));
    drop();
    // the scrap in the hand lies on a sheet of its own, above the card
    const h = held.current;
    if (h) show = { ...show, scraps: show.scraps.filter((s) => s.key !== h.key) };
    const quick = !!(r.motion || r.broom || r.taking || draft || landed);
    const region = around(v);
    r.painter.paint(show, seenBy(quick ? { ...v, draft: true, ...(r.motion?.kind === 'land' ? { comingMs: STEP_MS } : {}) } : v, region));
    layAt(el, region, v.dpr);
    el.style.transform = '';
    showFar(false);
    r.painted = r.motion || r.broom || r.taking || h || tiltedNow.current ? null : { scene: r.scene, view: v, region, quick };
    if (landed) {
      r.scene = r.shown = r.next!;
      r.next = null;
      r.behind = true;
      return remake(false, true);
    }
    planAhead();
    planFar();
    const over = heldCanvas.current;
    const s = h && r.scene.scraps.find((x) => x.key === h.key);
    if (!s && r.taking) r.taking.release(now, !r.scene.scraps.some((q) => q.key === r.taking!.key));
    const lies = s && h ? { ...s, x: h.x, y: h.y } : r.taking?.still;
    if (over && (s || r.broom || heldPainter.current)) {
      heldPainter.current ??= new DeskPaint2D(over, pictureSource(() => paint.current()));
      heldPainter.current.paint({ ...r.scene, scraps: lies ? [{ ...lies, z: 0 }] : [] }, { ...v, keepOut: null, overCard: true, draft: true });
      const x = hands && over.getContext('2d');
      if (!x) return;
      const room = roomOf(over.width, over.height, v.dpr, [v.x * v.dpr, v.y * v.dpr], v.pxPerMm * v.dpr);
      r.broom?.draw(x, room, v, now);
      if (s && r.taking?.key !== s.key) {
        r.taking = new hands.TakingHand(whose(), room, s.key, now);
        r.raf ||= requestAnimationFrame(() => ((r.raf = 0), paint.current()));
      }
      if (s && lies) r.taking?.move(lies, v);
      r.taking?.draw(x, v.dpr, now);
      x.setTransform(1, 0, 0, 1, 0, 0);
    }
  };

  useEffect(() => onLanded(() => paint.current()), []);
  useEffect(() => {
    onTaken(() => (st.current.taking?.taken(), paint.current()));
    return () => onTaken(null);
  }, []);
  // hands: fetched as soon as they are wanted, and gone at a press of the pointer (nobody wants one where they click)
  useEffect(() => {
    void deskHands.ready();
    const off = useHands.subscribe(() => void deskHands.ready());
    const up = (): void => void (pressed.current = false);
    const press = (): void => {
      pressed.current = true;
      const r = st.current;
      if (r.broom && r.motion) r.motion.start = Math.min(r.motion.start, performance.now());
      r.broom = null;
    };
    window.addEventListener('pointerdown', press, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    window.addEventListener('blur', up); // (a button let go of outside the window is never told)
    return () => {
      off();
      window.removeEventListener('pointerdown', press, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
      window.removeEventListener('blur', up);
    };
  }, []);

  // a new scene: work out how to get there
  useLayoutEffect(() => {
    const r = st.current;
    dropComing();
    const same = r.card === card.id;
    const kind = same && r.shown ? motionKind(r.desk, card.desk) : 'snap';
    // (the piece was cut anew while its offcuts still land: every one of them would be drawn anew in the middle of that)
    if (kind === 'fader' && r.desk === card.desk && r.motion?.kind === 'land' && !tiltedNow.current) return void (r.next = scene);
    r.next = null;
    // Only the look of the scraps changed (the skill, the hand, a piece cut anew), or another card is opened: the card goes first.
    // The new desk is made behind it, while nothing else wants the page or the graphics process, and shown at once when whole; the old
    // one stays meanwhile (none for another card). Made at once instead it stood the page still for seconds.
    if (pile && !tiltedNow.current && typeof OffscreenCanvas !== 'undefined' && (!same || (kind === 'fader' && !r.motion))) {
      const el = canvas.current;
      r.motion = null;
      r.broom = null;
      if (!same) {
        drop();
        if (el) el.width = el.height = 0;
        r.painted = null;
      }
      r.scene = r.shown = scene;
      r.desk = card.desk;
      r.card = card.id;
      r.behind = true;
      const begin = (): void => remake(false, true);
      if (!el?.parentElement || !atPageStart(el.parentElement, begin)) begin(); // (it asks for its room on the page)
      return;
    }
    const begin = (): void => {
      const from = r.motion && kind === 'fader' ? r.shown! : r.scene; // (anything but the fader starts from the finished desk)
      const reduced = prefersReducedMotion();
      const still = kind === 'fader' && r.desk === card.desk && from.scraps.length === scene.scraps.length && scene.scraps.every((s, i) => s.key === from.scraps[i].key && s.x === from.scraps[i].x && s.y === from.scraps[i].y && s.rot === from.scraps[i].rot);
      r.motion = kind === 'snap' || still || !MOTION_MS[kind] || (!from.scraps.length && !scene.scraps.length) ? null : { from, kind, start: performance.now(), ms: reduced ? REDUCED_MS : MOTION_MS[kind], reduced };
      const hands = r.motion && !reduced && !tiltedNow.current && (kind === 'tidy' || kind === 'clean') ? deskHands() : null;
      r.broom = null;
      if (hands && r.motion && (kind === 'tidy' || kind === 'clean')) {
        const start = r.motion.start + hands.LEAD_MS, broom = new hands.BroomHand(whose(card), from, scene, kind, start, r.motion.ms);
        if (!broom.idle) [r.broom, r.motion.start] = [broom, start];
      }
      r.scene = scene;
      r.desk = card.desk;
      r.card = card.id;
      paint.current();
    };
    // (left over from a piece that was cut anew: nobody waits for it)
    if (kind === 'land' && typeof OffscreenCanvas !== 'undefined' && !tiltedNow.current && !r.motion && !anyInAir() && onlyLeftovers({ id: card.id, desk: r.desk }, card)) readyToLand(scene, card.desk, begin);
    else begin();
  }, [scene, card]);

  useLayoutEffect(() => paint.current(), [tilted]);
  // (laid while the first tilted picture is still being made)
  useTiltedDesk(useRenderMode((s) => !!s.orbit && s.status.canOrbit), scene, card.desk);

  // the view: the picture of the desk moved in the same frame as the card (shownView.ts); made anew when that is not enough
  const cv = useStore((s) => s.project.canvas), lighting = useStore((s) => s.project.lighting), finish = useStore((s) => s.project.finish);
  useLayoutEffect(() => {
    const r = st.current;
    if (!r.painter) return;
    clearTimeout(r.late || undefined);
    clearTimeout(r.ahead || undefined);
    r.ahead = 0;
    moved.current(false);
    // (every scrap is made anew for the full one: not while the zoom glides, however long a picture takes, nor between two notches)
    r.wheel ||= !!glideLanding();
    const rest = (): void => {
      if (glideLanding()) return void (r.late = setTimeout(rest, WHEEL_REST_MS));
      r.late = 0;
      r.wheel = false;
      moved.current(true);
      planAhead();
      planFar();
    };
    r.late = setTimeout(rest, r.wheel ? WHEEL_REST_MS : REST_MS);
  }, [zoom, panX, panY, renderOn, cv, lighting, finish]);

  useEffect(() => {
    const r = st.current;
    const box = canvas.current?.parentElement;
    const ro = typeof ResizeObserver === 'undefined' || !box ? null : new ResizeObserver(() => {
      r.size = { w: box.clientWidth, h: box.clientHeight };
      if (r.painter) paint.current();
    });
    if (box) ro?.observe(box);
    return () => {
      ro?.disconnect();
      r.size = undefined;
      cancelAnimationFrame(r.raf);
      clearTimeout(r.late || undefined);
      clearTimeout(r.ahead || undefined);
      clearTimeout(r.farT || undefined);
      drop();
      dropFar();
      dropComing();
      r.raf = 0;
      r.painter?.dispose();
      r.painter = null;
      heldPainter.current?.dispose();
      heldPainter.current = null;
    };
  }, []);

  // (not in the tilted view, which has no way yet to tell where on its table the pointer is)
  useTake(canvas, held, () => st.current.scene, pile && !tilted, () => paint.current());

  return (
    <>
      <canvas ref={farCanvas} className="desk-canvas" style={FAR} aria-hidden="true" data-testid="desk-far" />
      <canvas ref={canvas} className="desk-canvas" style={WIDER} aria-hidden="true" data-testid="desk-canvas" />
      <canvas ref={heldCanvas} className="desk-canvas desk-held" aria-hidden="true" data-testid="desk-held" />
    </>
  );
}
