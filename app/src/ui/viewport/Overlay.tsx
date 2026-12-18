/**
 * SVG overlay drawn over the WebGL card: selection outlines in a pencil "cut here" style,
 * transform handles (corner chips = uniform scale, edge chips = width / height, rotate pin), hover highlight, cut-line
 * view and live tool previews.
 * Everything is drawn in screen px (viewport CSS px). OWNER: panels/viewport agent.
 */
import { memo, type ReactNode } from 'react';
import type { ID, Project, ShapeKind, Vec2 } from '../../model/types';
import { mat3Apply } from '../../render/glkit';
import { cornersBox, layerFrame, layerOutlineLocal, ringsToPath, svgMatrix, type Frame, type LocalOutline } from './geometry';
import { SHAPE_ICONS } from '../panels/shapeIcons';
import type { SnapGuide } from './snap';
import { edgeHandles } from './stretch';

export type Preview =
  | { kind: 'marquee'; a: Vec2; b: Vec2 }
  | { kind: 'shape'; a: Vec2; b: Vec2; shape: ShapeKind; color: string }
  | { kind: 'lasso'; points: Vec2[] }
  | { kind: 'tape'; a: Vec2; b: Vec2; widthPx: number; color: string }
  | null;

export interface OverlayProps {
  project: Project;
  selection: ID[];
  hoverId: ID | null;
  zoom: number;
  panX: number;
  panY: number;
  preview: Preview;
  /** Glue brush cursor (canvas px centre + radius in canvas px). */
  brush: { at: Vec2; radiusPx: number } | null;
  showCutLines: boolean;
  /** Hide transform handles (e.g. while painting / when the tool isn't select). */
  showHandles: boolean;
  /** Bumped by the engine after every frame so freshly built outlines appear. */
  tick: number;
  /** Snap guides (canvas px) shown while dragging (see viewport/snap.ts). */
  guides?: SnapGuide[] | null;
}

export const HANDLE_ROTATE_OFFSET = 30;

/** Frame used for handles: the layer's oriented box for one layer, the union box for several. */
export function selectionFrame(project: Project, selection: ID[]): Frame | null {
  const layers = project.layers.filter((l) => selection.includes(l.id) && l.visible);
  if (!layers.length) return null;
  if (layers.length === 1) return layerFrame(project, layers[0]);
  const pts: Vec2[] = [];
  for (const l of layers) {
    const f = layerFrame(project, l);
    if (f) pts.push(...f.corners);
  }
  if (!pts.length) return null;
  const b = cornersBox(pts);
  const c: Vec2 = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  return {
    id: '*',
    corners: [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]],
    center: c,
    origin: c,
    rotation: 0,
    canRotate: true,
    canScale: true,
  };
}

/** Screen positions of the handles of a frame. */
export function handlePositions(f: Frame, S: (p: Vec2) => Vec2) {
  const c = f.corners.map(S);
  const ctr = S(f.center);
  const top: Vec2 = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
  // outward normal of the top edge
  let nx = top[0] - ctr[0], ny = top[1] - ctr[1];
  const nl = Math.hypot(nx, ny) || 1;
  nx /= nl;
  ny /= nl;
  if (nl < 1) {
    nx = 0;
    ny = -1;
  }
  const rot: Vec2 = [top[0] + nx * HANDLE_ROTATE_OFFSET, top[1] + ny * HANDLE_ROTATE_OFFSET];
  return { corners: c, top, rot };
}

function Scissors(props: { at: Vec2; angle: number; scale?: number; className?: string }) {
  const s = props.scale ?? 1;
  return (
    <g
      className={props.className ?? 'vp-scissors'}
      transform={`translate(${props.at[0].toFixed(1)} ${props.at[1].toFixed(1)}) rotate(${((props.angle * 180) / Math.PI).toFixed(1)}) scale(${s}) translate(-21 -12)`}
    >
      {/* light halo so the blades read on dark card colours too */}
      <path d="M7.9 8.7L21.5 16.4M7.9 15.3L21.5 7.6" className="vp-scissors-halo" />
      <circle cx="5" cy="7" r="3.4" />
      <circle cx="5" cy="17" r="3.4" />
      <path d="M7.9 8.7L21.5 16.4M7.9 15.3L21.5 7.6" />
      <circle cx="12.6" cy="12" r="0.9" className="vp-scissors-pivot" />
    </g>
  );
}

/**
 * Top-most point (on screen) of an outline and the path direction there (for the little scissors).
 * Works on the local rings + a local->screen mapping, without building screen-space arrays.
 */
function scissorsSpot(o: LocalOutline, toScreen: (x: number, y: number) => Vec2): { at: Vec2; angle: number } | null {
  let best: { ring: Vec2[]; i: number } | null = null;
  let bestY = Infinity;
  for (const r of o.rings) {
    if (r.length < 3) continue;
    // big photo outlines have thousands of points: a stride keeps this cheap, then refine locally
    const stride = Math.max(1, Math.floor(r.length / 600));
    for (let i = 0; i < r.length; i += stride) {
      const y = toScreen(r[i][0], r[i][1])[1];
      if (y < bestY) {
        bestY = y;
        best = { ring: r, i };
      }
    }
  }
  if (!best) return null;
  const r = best.ring;
  const n = r.length;
  let bi = best.i;
  const stride = Math.max(1, Math.floor(n / 600));
  for (let k = -stride; k <= stride; k++) {
    const j = (best.i + k + n) % n;
    const y = toScreen(r[j][0], r[j][1])[1];
    if (y < bestY) {
      bestY = y;
      bi = j;
    }
  }
  // Walk ~26 screen px along the outline from the top-most point, so the scissors sit on an edge
  // ("cutting along the line") instead of on a corner where they would hide a handle. Both
  // directions are tried; the one that stays higher (the flatter edge) wins.
  const start = toScreen(...r[bi]);
  const walk = (dir: 1 | -1): { at: Vec2; angle: number } => {
    let p = start;
    let j = bi;
    let left = 26;
    for (let steps = 0; steps < n; steps++) {
      const nj = (j + dir + n) % n;
      const q = toScreen(...r[nj]);
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (len >= left) {
        const t = left / len;
        p = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        break;
      }
      left -= len;
      p = q;
      j = nj;
    }
    // the chord from the top-most point is a steadier direction than one jagged segment
    return { at: p, angle: Math.atan2(p[1] - start[1], p[0] - start[0]) };
  };
  const fw = walk(1);
  const bw = walk(-1);
  const pick = bw.at[1] < fw.at[1] - 0.5 ? bw : fw;
  let ang = pick.angle;
  // keep the blades pointing roughly to the right so it never draws upside down
  if (Math.cos(ang) < 0) ang += Math.PI;
  return { at: pick.at, angle: ang };
}

function OverlayImpl(props: OverlayProps) {
  const { project, selection, hoverId, zoom, panX, panY, preview } = props;
  const S = (p: Vec2): Vec2 => [p[0] * zoom + panX, p[1] * zoom + panY];
  const byId = new Map(project.layers.map((l) => [l.id, l]));
  // Outline paths are cached per build in layer-local coordinates; only the transform changes.
  const outlinePath = (o: LocalOutline, className: string, key?: string) => (
    <path key={key} className={className} d={o.d} transform={svgMatrix(o.m, zoom, panX, panY)} />
  );

  const cutLines: ReactNode[] = [];
  if (props.showCutLines) {
    for (const l of project.layers) {
      if (!l.visible) continue;
      const o = layerOutlineLocal(project, l);
      if (o) cutLines.push(outlinePath(o, `vp-cutline ${o.open ? 'is-open' : ''}`, l.id));
    }
  }

  let hover: ReactNode = null;
  if (hoverId && !selection.includes(hoverId)) {
    const l = byId.get(hoverId);
    const o = l ? layerOutlineLocal(project, l) : null;
    if (o) hover = outlinePath(o, `vp-hover ${o.open ? 'is-open' : ''}`);
  }

  const sel: ReactNode[] = [];
  let snip: ReactNode = null;
  for (const id of selection) {
    const l = byId.get(id);
    if (!l || !l.visible) continue;
    const o = layerOutlineLocal(project, l);
    if (!o) continue;
    sel.push(
      <g key={id} className={`vp-sel ${o.open ? 'is-open' : ''} ${l.locked ? 'is-locked' : ''}`}>
        {outlinePath(o, 'vp-sel-halo')}
        {outlinePath(o, 'vp-sel-line')}
      </g>,
    );
    if (selection.length === 1 && !o.open) {
      const toScreen = (x: number, y: number): Vec2 => S(mat3Apply(o.m, x, y));
      const spot = scissorsSpot(o, toScreen);
      if (spot) snip = <Scissors at={[spot.at[0], spot.at[1] - 1]} angle={spot.angle} scale={0.85} />;
    }
  }

  let guides: ReactNode = null;
  if (props.guides?.length) {
    // pencil lines ruled across the card (red: the card's own lines, blue: lined up with a piece),
    // with a light halo, small cross ticks where things line up and a paper tag naming card lines
    guides = (
      <g className="vp-guides">
        {props.guides.map((g, i) => {
          const card = g.kind === 'edge' || g.kind === 'margin' || g.kind === 'centre';
          const over = 14 / zoom; // run a little past the things it lines up
          const a: Vec2 = g.axis === 'x' ? [g.at, g.from - over] : [g.from - over, g.at];
          const b: Vec2 = g.axis === 'x' ? [g.at, g.to + over] : [g.to + over, g.at];
          const A = S(a);
          const B = S(b);
          const ticks = g.marks.map((m) => S(g.axis === 'x' ? [g.at, m] : [m, g.at]));
          const tag = card && g.label ? S(g.axis === 'x' ? [g.at, g.from - over] : [g.from - over, g.at]) : null;
          return (
            <g key={`${g.axis}${i}`} className={`vp-guide-g ${card ? 'is-card' : 'is-piece'} is-${g.kind}`}>
              <line className="vp-guide-halo" x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} />
              <line className="vp-guide" x1={A[0]} y1={A[1]} x2={B[0]} y2={B[1]} />
              {ticks.map(([x, y], k) => (
                <path key={k} className="vp-guide-tick" d={`M${x - 4} ${y - 4}L${x + 4} ${y + 4}M${x + 4} ${y - 4}L${x - 4} ${y + 4}`} />
              ))}
              {tag && (
                <g transform={`translate(${tag[0] + (g.axis === 'x' ? 0 : -4)} ${tag[1] + (g.axis === 'x' ? -4 : 0)}) rotate(${g.axis === 'x' ? -3 : -90})`}>
                  <rect className="vp-guide-tag" x={g.axis === 'x' ? -22 : -2} y={-15} width={g.label!.length * 6.4 + 12} height={15} rx={1} />
                  <text className="vp-guide-text" x={g.axis === 'x' ? -16 : 4} y={-4}>
                    {g.label}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </g>
    );
  }

  let handles: ReactNode = null;
  const frame = props.showHandles ? selectionFrame(project, selection) : null;
  const anyLocked = selection.some((id) => byId.get(id)?.locked);
  if (frame) {
    const h = handlePositions(frame, S);
    const box = h.corners.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(' L');
    const locked = anyLocked;
    handles = (
      <g className={`vp-handles ${locked ? 'is-locked' : ''}`}>
        <path className="vp-frame" d={`M${box}Z`} />
        {!locked && frame.canRotate && (
          <g className="vp-rot" data-handle="rotate">
            <line className="vp-rot-thread" x1={h.top[0]} y1={h.top[1]} x2={h.rot[0]} y2={h.rot[1]} />
            <circle className="vp-hit" cx={h.rot[0]} cy={h.rot[1]} r={13} data-handle="rotate" />
            <circle className="vp-rot-pin" cx={h.rot[0]} cy={h.rot[1]} r={6.5} data-handle="rotate" />
            <circle className="vp-rot-pin-hole" cx={h.rot[0]} cy={h.rot[1]} r={1.8} data-handle="rotate" />
          </g>
        )}
        {!locked &&
          frame.canScale &&
          h.corners.map((p, i) => (
            <g key={i} data-handle={`corner${i}`} className="vp-corner">
              <rect className="vp-hit" x={p[0] - 11} y={p[1] - 11} width={22} height={22} data-handle={`corner${i}`} />
              <rect
                className="vp-corner-chip"
                x={p[0] - 5.5}
                y={p[1] - 5.5}
                width={11}
                height={11}
                transform={`rotate(${[-6, 4, -3, 7][i]} ${p[0]} ${p[1]})`}
                data-handle={`corner${i}`}
              />
            </g>
          ))}
        {/* width / height: a paper chip on the middle of each side long enough to hold it (level: basic) */}
        {!locked &&
          frame.canScale &&
          edgeHandles(h.corners).map((e) => (
            <g key={`edge${e.edge}`} data-handle={`edge${e.edge}`} className="vp-edge" style={{ cursor: e.cursor }}>
              <g transform={`translate(${e.at[0].toFixed(1)} ${e.at[1].toFixed(1)}) rotate(${e.angle.toFixed(1)})`} data-handle={`edge${e.edge}`}>
                <rect className="vp-hit" x={-11} y={-11} width={22} height={22} data-handle={`edge${e.edge}`} />
                <rect
                  className="vp-edge-chip"
                  x={-7}
                  y={-4}
                  width={14}
                  height={8}
                  transform={`rotate(${[-2, 3, -3, 2][e.edge]})`}
                  data-handle={`edge${e.edge}`}
                />
              </g>
            </g>
          ))}
        {locked && (
          <text className="vp-locked-note" x={h.top[0]} y={h.top[1] - 8} textAnchor="middle">
            locked
          </text>
        )}
      </g>
    );
  }

  let pv: ReactNode = null;
  if (preview?.kind === 'marquee') {
    const a = S(preview.a), b = S(preview.b);
    pv = <rect className="vp-marquee" x={Math.min(a[0], b[0])} y={Math.min(a[1], b[1])} width={Math.abs(b[0] - a[0])} height={Math.abs(b[1] - a[1])} />;
  } else if (preview?.kind === 'shape') {
    const a = S(preview.a), b = S(preview.b);
    const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]);
    const w = Math.max(1, Math.abs(b[0] - a[0])), hh = Math.max(1, Math.abs(b[1] - a[1]));
    const def = SHAPE_ICONS[preview.shape] ?? SHAPE_ICONS.rect;
    pv = (
      <g className="vp-shape-preview">
        <rect className="vp-marquee is-soft" x={x} y={y} width={w} height={hh} />
        <g transform={`translate(${x} ${y}) scale(${w / 24} ${hh / 24})`}>
          <path
            d={def.d}
            vectorEffect="non-scaling-stroke"
            style={def.stroke ? { fill: 'none', stroke: preview.color, strokeWidth: (def.stroke * Math.min(w, hh)) / 24, opacity: 0.55 } : { fill: preview.color, opacity: 0.5 }}
          />
          <path d={def.d} className="vp-preview-cut" vectorEffect="non-scaling-stroke" />
        </g>
      </g>
    );
  } else if (preview?.kind === 'lasso' && preview.points.length > 1) {
    const pts = preview.points.map(S);
    const n = pts.length;
    const a = pts[Math.max(0, n - 4)], b = pts[n - 1];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    pv = (
      <g>
        <path className="vp-lasso-fill" d={ringsToPath([pts], true)} />
        <path className="vp-sel-halo" d={ringsToPath([pts], false)} />
        <path className="vp-sel-line" d={ringsToPath([pts], false)} />
        <path className="vp-lasso-close" d={`M${b[0]} ${b[1]}L${pts[0][0]} ${pts[0][1]}`} />
        <Scissors at={b} angle={ang} scale={1.1} className="vp-scissors is-live" />
      </g>
    );
  } else if (preview?.kind === 'tape') {
    const a = S(preview.a), b = S(preview.b);
    const len = Math.max(4, Math.hypot(b[0] - a[0], b[1] - a[1]));
    const ang = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
    const w = preview.widthPx * zoom;
    pv = (
      <g transform={`translate(${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2}) rotate(${ang})`}>
        <rect className="vp-tape-preview" x={-len / 2} y={-w / 2} width={len} height={w} style={{ fill: preview.color }} />
      </g>
    );
  }

  let brush: ReactNode = null;
  if (props.brush) {
    const c = S(props.brush.at);
    const r = Math.max(2, props.brush.radiusPx * zoom);
    brush = (
      <g className="vp-brush">
        <circle cx={c[0]} cy={c[1]} r={r} className="vp-brush-ring-halo" />
        <circle cx={c[0]} cy={c[1]} r={r} className="vp-brush-ring" />
        <circle cx={c[0]} cy={c[1]} r={1.5} className="vp-brush-dot" />
      </g>
    );
  }

  return (
    <svg className="vp-overlay" width="100%" height="100%">
      <defs>
        <filter id="vp-pencil" x="-2%" y="-2%" width="104%" height="104%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      <g className="vp-cutlines">{cutLines}</g>
      {guides}
      {hover}
      <g filter="url(#vp-pencil)">{sel}</g>
      {snip}
      {handles}
      {pv}
      {brush}
    </svg>
  );
}

export const Overlay = memo(OverlayImpl);
