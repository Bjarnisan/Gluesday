/**
 * LightPad: the lights seen from above. A paper disc with the card in the middle (true aspect), dashed
 * distance rings (log scale: 0.3 m in the middle, 8 m at the rim; far lights such as the sun sit on
 * the rim) and one puck per light in its colour. Drag a puck to move that light round the card and
 * nearer / further; press on the empty disc to move the selected light there (Shift: 15 degree steps).
 * A drag is ONE undo step (sceneOps.lightGesture), store updates are rAF-throttled and the engine
 * renders at low resolution while dragging (engine.setInteracting).
 * Keyboard on the focused puck: Left/Right turn it round the card (anticlockwise / clockwise, Shift 15 deg), Up/Down
 * distance, PageUp/PageDown height, Space on/off and Delete remove (extra lights). Mouse wheel on the focused pad:
 * distance.
 */
import { memo, useEffect, useRef } from 'react';
import { engine } from '../../../engine/Engine';
import { LIGHT_KINDS, MAX_DIST_MM, MIN_DIST_MM } from '../../../model/sceneData';
import { wrap360, type SceneLightView } from '../../../model/scene';
import { kelvinCss } from './KelvinSlider';
import { lightGesture, lightKey, remove, setLight, toggleLight } from './sceneOps';

// the pad runs from the nearest to the farthest distance a light can have, so a dragged puck never stops short
const D0 = MIN_DIST_MM;
const D1 = MAX_DIST_MM;
const rad = (d: number) => (d * Math.PI) / 180;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const isFar = (l: Pick<SceneLightView, 'distanceMm'>) => l.distanceMm >= 1e6;

/** "top left" etc. for an azimuth (0 = right, 90 = top). */
export function directionWord(az: number): string {
  const names = ['the right', 'top right', 'the top', 'top left', 'the left', 'bottom left', 'the bottom', 'bottom right'];
  return names[Math.round(wrap360(az) / 45) % 8];
}

export function lightName(l: Pick<SceneLightView, 'kind'>): string {
  return LIGHT_KINDS[l.kind]?.name ?? 'Light';
}

export function distanceText(mm: number): string {
  return mm >= 1e6 ? 'far away' : `${(mm / 1000).toFixed(mm < 1000 ? 2 : 1)} m`;
}

/** "Window", "Window 2": numbers repeated kinds so two lights never share a name. */
export function lightLabel(l: Pick<SceneLightView, 'id' | 'kind'>, lights: readonly Pick<SceneLightView, 'id' | 'kind'>[]): string {
  const same = lights.filter((x) => x.kind === l.kind);
  return same.length > 1 ? `${lightName(l)} ${same.findIndex((x) => x.id === l.id) + 1}` : lightName(l);
}

/** Spoken name of a puck (with `lights`, a repeated kind gets its number). */
export function puckLabel(l: SceneLightView, lights: readonly SceneLightView[] = [l]): string {
  return `${lightLabel(l, lights)}, ${l.main ? 'main light' : 'extra light'}, from ${directionWord(l.azimuthDeg)}, ${isFar(l) ? 'far away' : `${(l.distanceMm / 1000).toFixed(1)} metres away`}, ${Math.round(l.elevationDeg)} degrees high, ${Math.round(l.kelvin / 50) * 50} kelvin${l.on ? '' : ', off'}, arrow keys turn it round the card, Page Up and Page Down set its height`;
}

export const LightPad = memo(function LightPad(props: {
  lights: SceneLightView[];
  selected: string;
  onSelect: (id: string) => void;
  /** Card width / height. */
  aspect: number;
  disabled?: boolean;
  size?: number;
}) {
  const S = props.size ?? 164;
  const c = S / 2;
  const R = c - 14;
  const svg = useRef<SVGSVGElement>(null);
  const live = useRef(props);
  live.current = props;

  const dh = (l: SceneLightView) => l.distanceMm * Math.cos(rad(Math.min(85, l.elevationDeg)));
  const toR = (l: SceneLightView) => (isFar(l) ? R + 7 : R * (0.12 + 0.88 * clamp01(Math.log(Math.max(1, dh(l)) / D0) / Math.log(D1 / D0))));
  const fromR = (r: number) => D0 * Math.pow(D1 / D0, clamp01((r / R - 0.12) / 0.88));
  const ringR = (mm: number) => R * (0.12 + 0.88 * clamp01(Math.log(mm / D0) / Math.log(D1 / D0)));
  const pos = (l: SceneLightView) => {
    const r = toR(l);
    return { x: c + Math.cos(rad(l.azimuthDeg)) * r, y: c - Math.sin(rad(l.azimuthDeg)) * r };
  };

  // ---- drag gesture (one undo step, rAF-throttled, low-res render while dragging)
  const drag = useRef<{ id: string; g: ReturnType<typeof lightGesture>; dx: number; dy: number; pt: { x: number; y: number; shift: boolean } | null; raf: number } | null>(null);
  const toSvg = (e: { clientX: number; clientY: number }) => {
    const b = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - b.left) / b.width) * S, y: ((e.clientY - b.top) / b.height) * S };
  };
  const apply = () => {
    const d = drag.current;
    if (!d || !d.pt) return;
    const l = live.current.lights.find((x) => x.id === d.id);
    const { x, y, shift } = d.pt;
    d.pt = null;
    if (!l) return;
    const px = x - d.dx - c;
    const py = y - d.dy - c;
    if (Math.hypot(px, py) < 3) return;
    let az = wrap360((Math.atan2(-py, px) * 180) / Math.PI);
    az = shift ? Math.round(az / 15) * 15 : Math.round(az);
    const patch: { azimuthDeg: number; distanceMm?: number } = { azimuthDeg: wrap360(az) };
    if (!isFar(l)) {
      const h = fromR(Math.hypot(px, py));
      patch.distanceMm = Math.round(Math.min(MAX_DIST_MM, Math.max(MIN_DIST_MM, h / Math.cos(rad(Math.min(85, l.elevationDeg))))) / 10) * 10;
    }
    d.g.move(patch);
  };
  const end = () => {
    const d = drag.current;
    if (!d) return;
    cancelAnimationFrame(d.raf);
    apply();
    drag.current = null;
    engine.setInteracting(false);
  };
  useEffect(() => () => end(), []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- wheel = distance (only while the pad has focus, so the panel still scrolls normally)
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const p = live.current;
      if (p.disabled || !el.contains(document.activeElement)) return;
      const l = p.lights.find((x) => x.id === p.selected);
      if (!l || isFar(l)) return;
      e.preventDefault();
      const k = e.deltaY < 0 ? 1 / 1.12 : 1.12;
      setLight(l.id, { distanceMm: Math.round((l.distanceMm * k) / 10) * 10 }, 'Light distance', lightKey(l.id, 'dist'));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const onKey = (l: SceneLightView, e: React.KeyboardEvent) => {
    if (props.disabled) return;
    const step = e.shiftKey ? 15 : 5;
    const k = 'Move light';
    const key = lightKey(l.id, 'pos');
    let done = true;
    // the light turns the way the key points: azimuth grows anticlockwise on screen (0 = right, 90 = top)
    if (e.key === 'ArrowLeft') setLight(l.id, { azimuthDeg: l.azimuthDeg + step }, k, key);
    else if (e.key === 'ArrowRight') setLight(l.id, { azimuthDeg: l.azimuthDeg - step }, k, key);
    else if (e.key === 'ArrowUp' && !isFar(l)) setLight(l.id, { distanceMm: l.distanceMm / 1.12 }, k, key);
    else if (e.key === 'ArrowDown' && !isFar(l)) setLight(l.id, { distanceMm: l.distanceMm * 1.12 }, k, key);
    else if (e.key === 'PageUp') setLight(l.id, { elevationDeg: l.elevationDeg + 5 }, k, key);
    else if (e.key === 'PageDown') setLight(l.id, { elevationDeg: l.elevationDeg - 5 }, k, key);
    else if ((e.key === 'Delete' || e.key === 'Backspace') && !l.main) {
      remove(l.id);
      props.onSelect('key');
    } else if (e.key === ' ' && !l.main) toggleLight(l.id);
    else done = false;
    if (done) e.preventDefault();
  };

  const main = props.lights[0];
  const sel = props.lights.find((l) => l.id === props.selected) ?? main;
  const aspect = Math.min(1.6, Math.max(0.5, props.aspect || 0.7));
  const ch = aspect >= 1 ? 36 / aspect : 36;
  const cw = ch * aspect;
  const shOff = 9 * Math.cos(rad(main.elevationDeg));
  const sp = pos(sel);
  return (
    <svg
      ref={svg}
      className={`sc-pad ${props.disabled ? 'is-disabled' : ''}`}
      width={S}
      height={S}
      viewBox={`0 0 ${S} ${S}`}
      role="group"
      aria-label="Lights seen from above"
      onPointerDown={(e) => {
        if (props.disabled || e.button !== 0) return;
        const t = (e.target as Element).closest('[data-id]');
        const id = t?.getAttribute('data-id') ?? sel.id;
        const l = props.lights.find((x) => x.id === id) ?? sel;
        if (id !== props.selected) props.onSelect(id);
        const p = toSvg(e);
        const lp = pos(l);
        // grabbing a puck moves it relative to where it was grabbed; the empty disc moves the light there
        const grab = !!t;
        e.currentTarget.setPointerCapture(e.pointerId);
        engine.setInteracting(true);
        drag.current = { id: l.id, g: lightGesture(l.id), dx: grab ? p.x - lp.x : 0, dy: grab ? p.y - lp.y : 0, pt: grab ? null : { ...p, shift: e.shiftKey }, raf: 0 };
        if (!grab) apply();
        (t as SVGGElement | null)?.focus?.({ preventScroll: true });
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        d.pt = { ...toSvg(e), shift: e.shiftKey };
        if (!d.raf)
          d.raf = requestAnimationFrame(() => {
            if (drag.current) drag.current.raf = 0;
            apply();
          });
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <defs>
        <radialGradient id="sc-pad-disc" cx="45%" cy="40%" r="70%">
          <stop offset="0" stopColor="#fbf6ea" />
          <stop offset="1" stopColor="#e2d6bd" />
        </radialGradient>
        <filter id="sc-pad-blur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation={1.5 + 3 * main.softness} />
        </filter>
      </defs>
      <circle cx={c} cy={c} r={R + 8} className="ld-disc" fill="url(#sc-pad-disc)" />
      {[1000, 2000, 4000].map((mm) => (
        <g key={mm}>
          <circle cx={c} cy={c} r={ringR(mm)} className="sc-pad-ring" />
          <text x={c} y={c + ringR(mm) + 3.2} className="sc-pad-ring-label">
            {mm / 1000} m
          </text>
        </g>
      ))}
      {/* the card and the main light's shadow */}
      <rect
        x={c - cw / 2 - Math.cos(rad(main.azimuthDeg)) * shOff}
        y={c - ch / 2 + Math.sin(rad(main.azimuthDeg)) * shOff}
        width={cw}
        height={ch}
        className="sc-pad-shadow"
        filter="url(#sc-pad-blur)"
      />
      <rect x={c - cw / 2} y={c - ch / 2} width={cw} height={ch} className="sc-pad-card" />
      <line x1={c} y1={c} x2={sp.x} y2={sp.y} className="ld-ray sc-pad-ray" />
      {props.lights.map((l) => {
        const p = pos(l);
        const selected = l.id === sel.id;
        const r = l.main ? 10 : 8;
        return (
          <g
            key={l.id}
            data-id={l.id}
            className={`sc-puck ${selected ? 'is-selected' : ''} ${l.on ? '' : 'is-off'} ${l.main ? 'is-main' : ''}`}
            transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}
            role="button"
            tabIndex={selected && !props.disabled ? 0 : -1}
            aria-pressed={selected}
            aria-label={puckLabel(l, props.lights)}
            onKeyDown={(e) => onKey(l, e)}
            onFocus={() => !selected && props.onSelect(l.id)}
          >
            <title>{puckLabel(l, props.lights)}</title>
            <circle r={16} className="sc-puck-hit" />
            {selected && <circle r={r + 4} className="sc-puck-ring" />}
            {l.main && <circle r={r + 1.8} className="sc-puck-main" />}
            <circle r={r} className="sc-puck-core" fill={kelvinCss(l.kelvin, 0.1)} style={l.kind === 'fairy' ? { strokeDasharray: '2 2' } : undefined} />
            {l.main && (
              <text className="sc-puck-letter" y={3.6}>
                M
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
});
