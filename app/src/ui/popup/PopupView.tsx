/**
 * The picture of the pop-up card: a 3D paper view of its own, on its own canvas, so the card on screen is not touched.
 * Drag to turn it.
 */
import { useEngineCanvas } from '../useGpuAgain';
import { useEffect, useRef, useState } from 'react';
import { Engine } from '../../engine/Engine';
import type { Project } from '../../model/types';
import { framing, seen } from '../../popup/frame';
import { point } from '../../popup/solver';
import type { HandsOver } from '../../hands/over';
import { lazyHands, whose } from '../../hands/who';
import { popupScenes, type PopupScenes, type ScenePlan } from '../../popup/scene';
import { Spinner } from '../kit';

export interface ViewHandle {
  /** The finished card standing open, as a picture, for the guide page. */
  snapshot(): Promise<ImageBitmap | null>;
}

interface Props {
  plain: Project;
  plan: ScenePlan | null;
  /** 0 shut .. 1 open as built. */
  open: number;
  handle: { current: ViewHandle | null };
}

/** View > Show hands: loaded when it is on, never otherwise. */
const popupHands = lazyHands(() => import('../../hands/over'));
/** The hands let go when the card has stood still for so long, ms. */
const REST_MS = 400;

const EYE = { yawDeg: -10, tiltDeg: 60, zoom: 1 };
const NO_3D = 'The 3D picture cannot be shown on this computer. The pieces and the sheets work all the same.';

export function PopupView({ plain, plan, open, handle }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const scenes = useRef<PopupScenes | null>(null);
  const now = useRef({ plan, open, n: 0 });
  const eye = useRef({ ...EYE });
  const over = useRef<HTMLCanvasElement>(null);
  const hands = useRef<HandsOver | null>(null);
  /** The last time the card was opened or shut a bit further, and how far it was then. */
  const moved = useRef({ at: -Infinity, open });
  const [state, setState] = useState<'loading' | 'ready' | string>('loading');
  /** A picture is on the canvas (until then it is black). */
  const [drawn, setDrawn] = useState(false);

  const canvasNo = useEngineCanvas(engine.current, canvas);

  /** Shows the plan at this opening. */
  const pose = () => {
    const e = engine.current;
    if (!e || !now.current.plan) return;
    const key = `popup|${++now.current.n}`;
    const { plan: p, open: o } = now.current;
    // the whole card in the window at every opening, whatever its format
    const c = canvas.current!;
    const { W, D } = p!.solution;
    const f = framing(W, D, c.clientWidth / Math.max(1, c.clientHeight), eye.current.yawDeg, eye.current.tiltDeg);
    // (there at once; when more of its hot glue has come it is shown again)
    scenes.current ??= popupScenes(() => pose());
    e.setScenePose({ key, apart: true, apply: (_scene, input, light) => {
      const scene = scenes.current!(input, light, p!, (o * Math.PI) / 2, key);
      return { ...scene, camera: { ...scene.camera, target: f.target } };
    } });
    e.setView({ orbit: { yawDeg: eye.current.yawDeg, tiltDeg: eye.current.tiltDeg, zoom: f.zoom } });
  };

  useEffect(() => {
    let alive = true;
    let e: Engine;
    try {
      e = new Engine({ aside: true });
      e.attach(canvas.current!);
    } catch {
      setState(NO_3D);
      return;
    }
    void e.setRenderMode('three').then(
      (can) => {
        if (!alive) return;
        if (!can.ok) return setState(can.reason === '' ? NO_3D : `${NO_3D} (${can.reason})`);
        engine.current = e;
        e.onFrame(() => alive && setDrawn(true));
        e.setView({ orbit: { ...eye.current } });
        setState('ready');
      },
      () => alive && setState(NO_3D),
    );
    return () => {
      alive = false;
      engine.current = null;
      scenes.current?.stop();
      scenes.current = null;
      e.detach();
      e.builder.prune(new Set());
    };
  }, []);

  useEffect(() => {
    now.current.plan = plan;
    now.current.open = open;
    if (state !== 'ready' || !engine.current) return;
    engine.current.setProject(plain);
    pose();
  }, [state, plain, plan, open]);

  // two hands open and shut it: one has the wall at its side, the other the page that lies in front
  useEffect(() => (void popupHands.ready(), () => hands.current?.stop()), []);
  useEffect(() => {
    const m = popupHands(), el = over.current;
    if (moved.current.open === open) return;
    moved.current = { at: performance.now(), open };
    if (!m || !el || !drawn) return;
    const spots = () => {
      const { plan: p, open: o } = now.current, w = el.clientWidth, h = el.clientHeight;
      if (!p || !w || !h) return null;
      const { W, D } = p.solution, { yawDeg, tiltDeg } = eye.current, f = framing(W, D, w / h, yawDeg, tiltDeg), th = (o * Math.PI) / 2;
      const px = (x: number, floor: number, up: number): [number, number] => { const [a, b] = seen(point(th, x, floor, up), f, W, D, w / h, yawDeg, tiltDeg); return [((a + 1) / 2) * w, ((1 - b) / 2) * h]; };
      const left = whose().left, near = left ? 0 : W, far = left ? W : 0, a = px(near, 0, D * 0.62), b = px(far, D * 0.7, 0), c = px(W / 2, 0, D * 0.62), d = px(W / 2, D * 0.7, 0);
      return { wall: a, page: b, inWall: [c[0] - a[0], c[1] - a[1]] as [number, number], inPage: [d[0] - b[0], d[1] - b[1]] as [number, number], scale: (2 * Math.hypot(c[0] - a[0], c[1] - a[1])) / W };
    };
    hands.current ??= new m.HandsOver(el, whose(), (w, h, dpr) => ({ w, h, dpr, mm: (spots()?.scale ?? 1) * dpr }), (t, dpr) => {
      const s = t - moved.current.at < REST_MS ? spots() : null, at = (p: [number, number]): [number, number] => [p[0] * dpr, p[1] * dpr];
      return { lead: s && { at: at(s.wall), into: s.inWall }, other: s && { at: at(s.page), into: s.inPage } };
    });
    hands.current.wake();
  }, [open, drawn]);

  handle.current = {
    snapshot: async () => {
      const e = engine.current;
      const c = canvas.current;
      if (!e || !c || !now.current.plan) return null;
      const was = now.current.open;
      now.current.open = 1;
      await e.whenIdle();
      await e.whenWarm();
      pose();
      // (a printed picture has all of its glue: asked for with the first picture, waited for, and drawn)
      for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(() => r(null)));
      await scenes.current?.settled();
      pose();
      // (until the light has added up)
      for (let i = 0; i < 400; i++) {
        await new Promise((r) => requestAnimationFrame(() => r(null)));
        if (i > 4 && (e.getModeStatus().progress?.value ?? 1) >= 1) break;
      }
      const shot = await createImageBitmap(c);
      now.current.open = was;
      pose();
      return shot;
    },
  };

  const turn = (ev: React.PointerEvent) => {
    if (!ev.buttons || !engine.current) return;
    const o = eye.current;
    o.yawDeg = Math.max(-80, Math.min(80, o.yawDeg - ev.movementX * 0.4));
    o.tiltDeg = Math.max(20, Math.min(80, o.tiltDeg - ev.movementY * 0.3));
    pose();
  };

  return (
    <div className="popup-stage">
      <canvas
        key={canvasNo}
        ref={canvas}
        style={{ visibility: drawn ? 'visible' : 'hidden' }}
        role="img"
        aria-label="The pop-up card"
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId);
          engine.current?.setInteracting(true);
        }}
        onPointerMove={turn}
        onPointerUp={() => engine.current?.setInteracting(false)}
      />
      <canvas ref={over} width={1} height={1} className="popup-hands" aria-hidden="true" data-testid="popup-hands" />
      {(state === 'loading' || (state === 'ready' && !drawn)) && <Spinner label="Folding the card…" />}
      {state !== 'loading' && state !== 'ready' && <p className="pk-dlg-hint popup-no3d">{state}</p>}
    </div>
  );
}
