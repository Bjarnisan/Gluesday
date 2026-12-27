/**
 * Engine status in the viewport:
 *  - while the renderer warms up (first start compiles every paper shader) a paper note covers the
 *    card: "Mixing the paste…"
 *  - while pieces are (re)built a small "cutting…" chip sits in the corner.
 * Uses engine.getStatus()/onStatus() when the engine has them (see docs: CROSS-AREA APIS); until
 * then falls back to polling the layer builder. OWNER: UI agent.
 */
import { memo, useEffect, useRef, useState } from 'react';
import { engine } from '../../engine/Engine';
import { renderModeDef } from '../../engine/renderModes';
import { useRenderMode } from '../../state/renderMode';
import { CutoutTitle, Icon, Panel, Spinner } from '../kit';

export interface EngineStatusInfo {
  warming: boolean;
  building: number;
  lastBuildMs?: number;
  finishing?: boolean;
}

type BuilderStatusApi = {
  isBusy?: () => boolean;
  onBuilt?: (fn: () => void) => () => void;
  getStatus?: () => { building: number; lastBuildMs?: number };
  onStatus?: (cb: (s: { building: number; lastBuildMs?: number }) => void) => () => void;
};

type StatusApi = {
  getStatus?: () => EngineStatusInfo;
  onStatus?: (cb: (s: EngineStatusInfo) => void) => () => void;
  builder?: BuilderStatusApi;
};

const same = (a: EngineStatusInfo, b: EngineStatusInfo) => a.warming === b.warming && a.building === b.building && a.finishing === b.finishing;

function fallbackStatus(): EngineStatusInfo {
  const b = (engine as unknown as StatusApi).builder;
  const s = b?.getStatus?.();
  return { warming: false, building: s ? s.building : b?.isBusy?.() ? 1 : 0, lastBuildMs: s?.lastBuildMs };
}

/** Current engine status (re-renders only when warming / building change). */
export function useEngineStatus(): EngineStatusInfo {
  const e = engine as unknown as StatusApi;
  const [s, setS] = useState<EngineStatusInfo>(() => e.getStatus?.() ?? fallbackStatus());
  const cur = useRef(s);
  useEffect(() => {
    const push = (n: EngineStatusInfo) => {
      if (same(cur.current, n)) return;
      cur.current = { ...n };
      setS(cur.current);
    };
    if (typeof e.onStatus === 'function') {
      push(e.getStatus?.() ?? cur.current);
      return e.onStatus(push);
    }
    const tick = () => push(fallbackStatus());
    // engine without a status API: the layer builder's own status (no warm-up information)
    if (typeof e.builder?.onStatus === 'function') {
      tick();
      return e.builder.onStatus(tick);
    }
    // older builder: poll it (cheap) and listen for finished builds
    const off = e.builder?.onBuilt?.(tick);
    const t = window.setInterval(tick, 200);
    return () => {
      off?.();
      window.clearInterval(t);
    };
  }, [e]);
  return s;
}

/** Shows `on` only after it has been true for `delayMs` (no flicker for quick builds), and keeps it a little. */
function useDebounced(on: boolean, delayMs: number, holdMs: number): boolean {
  const [v, setV] = useState(() => on && delayMs === 0);
  useEffect(() => {
    if (on === v) return;
    const t = window.setTimeout(() => setV(on), on ? delayMs : holdMs);
    return () => window.clearTimeout(t);
  }, [on, v, delayMs, holdMs]);
  return v;
}

export const EngineStatusOverlay = memo(function EngineStatusOverlay() {
  const s = useEngineStatus();
  // (at once: nothing is drawn while warming, the note covers an otherwise black canvas)
  const warming = useDebounced(s.warming, 0, 0);
  const cutting = useDebounced(s.building > 0 && !s.warming, 260, 350);
  // another view is on its way (3D paper asked for right after the start waits for the shaders): a tag in the corner
  const pending = useRenderMode((r) => r.status.pending);
  const coming = useDebounced(!!pending && !s.warming, 260, 0);
  // fade the warm-up note out instead of popping it away
  const [leaving, setLeaving] = useState(false);
  const wasWarming = useRef(false);
  useEffect(() => {
    if (warming) {
      wasWarming.current = true;
      setLeaving(false);
    } else if (wasWarming.current) {
      wasWarming.current = false;
      setLeaving(true);
      const t = window.setTimeout(() => setLeaving(false), 450);
      return () => window.clearTimeout(t);
    }
  }, [warming]);
  return (
    <>
      {(warming || leaving) && (
        <div className={`vp-warm vp-ui ${leaving ? 'is-leaving' : ''}`} role="status" aria-live="polite" onPointerDown={(e) => e.stopPropagation()}>
          <Panel tone="note" className="vp-warm-card" seed="warm-up-note">
            <div className="vp-warm-title">
              <CutoutTitle text="Mixing the paste…" size={24} />
            </div>
            <p className="vp-warm-text">First start prepares the paper shaders — the card appears in a moment.</p>
            <div className="vp-warm-spin">
              <Spinner label="Stirring the glue pot" />
            </div>
          </Panel>
        </div>
      )}
      {coming && pending && (
        <div className="vp-cutting" role="status" aria-live="polite">
          <Icon name="scissors" className="vp-cutting-icon" />
          <span>{renderModeDef(pending)?.label ?? pending} is coming…</span>
        </div>
      )}
      {cutting && !coming && (
        <div className="vp-cutting" role="status" aria-live="polite" title={`Cutting ${s.building} piece${s.building === 1 ? '' : 's'}…`}>
          <Icon name="scissors" className="vp-cutting-icon" />
          <span>cutting{s.building > 1 ? ` ${s.building}` : ''}…</span>
        </div>
      )}
    </>
  );
});
