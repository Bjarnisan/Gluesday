/**
 * The picture of the pop-up card: a 3D paper view of its own, on its own canvas, so the card on screen is not touched.
 * Drag to turn it.
 */
import { useEffect, useRef, useState } from 'react';
import { Engine } from '../../engine/Engine';
import type { Project } from '../../model/types';
import { framing } from '../../popup/frame';
import { popupScenes, type ScenePlan } from '../../popup/scene';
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

const EYE = { yawDeg: -10, tiltDeg: 60, zoom: 1 };
const NO_3D = 'The 3D picture cannot be shown on this computer. The pieces and the sheets work all the same.';

export function PopupView({ plain, plan, open, handle }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const scenes = useRef(popupScenes());
  const now = useRef({ plan, open, n: 0 });
  const eye = useRef({ ...EYE });
  const [state, setState] = useState<'loading' | 'ready' | string>('loading');
  /** A picture is on the canvas (until then it is black). */
  const [drawn, setDrawn] = useState(false);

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
    e.setScenePose({ key, apply: (_scene, input, light) => {
      const scene = scenes.current(input, light, p!, (o * Math.PI) / 2, key);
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
      {(state === 'loading' || (state === 'ready' && !drawn)) && <Spinner label="Folding the card…" />}
      {state !== 'loading' && state !== 'ready' && <p className="pk-dlg-hint popup-no3d">{state}</p>}
    </div>
  );
}
