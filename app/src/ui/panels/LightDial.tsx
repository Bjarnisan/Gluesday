/**
 * Draggable light-direction dial: a paper disc with a little sun you drag around it.
 * Azimuth convention (model/types Lighting): degrees, 0 = light from the right, 90 = from the top.
 * OWNER: panels/viewport agent.
 */
import { useRef } from 'react';

export function LightDial(props: { azimuthDeg: number; elevationDeg: number; onChange: (azimuthDeg: number) => void; onCommit?: () => void; size?: number }) {
  const size = props.size ?? 120;
  const ref = useRef<SVGSVGElement>(null);
  const R = size / 2 - 12;
  const c = size / 2;
  const a = (props.azimuthDeg * Math.PI) / 180;
  // higher elevation = sun closer to the centre
  const rr = R * (1 - Math.max(0, Math.min(90, props.elevationDeg)) / 110);
  const sx = c + Math.cos(a) * rr;
  const sy = c - Math.sin(a) * rr;
  // shadow direction: opposite of the light
  const shx = c - Math.cos(a) * (R * 0.42);
  const shy = c + Math.sin(a) * (R * 0.42);

  const setFrom = (e: { clientX: number; clientY: number }, snap: boolean) => {
    const r = ref.current!.getBoundingClientRect();
    const x = e.clientX - r.left - (r.width / 2);
    const y = e.clientY - r.top - (r.height / 2);
    let deg = (Math.atan2(-y, x) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    if (snap) deg = Math.round(deg / 15) * 15;
    props.onChange(Math.round(deg) % 360);
  };

  return (
    <svg
      ref={ref}
      className="ld"
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="slider"
      aria-label="Light direction"
      aria-valuenow={Math.round(props.azimuthDeg)}
      tabIndex={0}
      onPointerDown={(e) => {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
        setFrom(e, e.shiftKey);
      }}
      onPointerMove={(e) => {
        if (e.buttons & 1) setFrom(e, e.shiftKey);
      }}
      onPointerUp={() => props.onCommit?.()}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') props.onChange((props.azimuthDeg + 355) % 360);
        else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') props.onChange((props.azimuthDeg + 5) % 360);
      }}
    >
      <defs>
        <radialGradient id="ld-disc" cx="45%" cy="40%" r="70%">
          <stop offset="0" stopColor="#fbf6ea" />
          <stop offset="1" stopColor="#e2d6bd" />
        </radialGradient>
        <filter id="ld-blur" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.2" />
        </filter>
      </defs>
      <circle cx={c} cy={c} r={R + 6} className="ld-disc" fill="url(#ld-disc)" />
      {[0, 45, 90, 135, 180, 225, 270, 315].map((d) => {
        const t = (d * Math.PI) / 180;
        return <line key={d} x1={c + Math.cos(t) * (R + 1)} y1={c - Math.sin(t) * (R + 1)} x2={c + Math.cos(t) * (R + 5)} y2={c - Math.sin(t) * (R + 5)} className="ld-tick" />;
      })}
      {/* a little paper square in the middle and its shadow */}
      <rect x={shx - 9} y={shy - 9} width={18} height={18} className="ld-shadow" filter="url(#ld-blur)" transform={`rotate(-4 ${shx} ${shy})`} />
      <rect x={c - 9} y={c - 9} width={18} height={18} className="ld-piece" transform={`rotate(-4 ${c} ${c})`} />
      <line x1={c} y1={c} x2={sx} y2={sy} className="ld-ray" />
      <g className="ld-sun" transform={`translate(${sx} ${sy})`}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const t = (i * Math.PI) / 4;
          return <line key={i} x1={Math.cos(t) * 8} y1={Math.sin(t) * 8} x2={Math.cos(t) * 12} y2={Math.sin(t) * 12} className="ld-sun-ray" />;
        })}
        <circle r={6.5} className="ld-sun-core" />
      </g>
    </svg>
  );
}
