/**
 * The card in the quick view: the engine's own picture of it, exactly as large as the card, and on top of that what can be
 * picked, moved and pulled. While a new card is made the old one stays on screen.
 */
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref } from 'react';
import { engine } from '../engine/Engine';
import type { Layer, Project } from '../model/types';
import { partAt, placePart } from './actions';
import { beginDrag, endDrag } from '../project/history/coalesce';
import type { QuickPart } from './composeCard';
import { quickOf } from './meta';
import { T } from './text';

interface Box { x: number; y: number; w: number; h: number }

export interface StageApi {
  /** A small picture of the card as it looks now. */
  /** A small picture of the card, or '' while the one on screen is not fit to be kept (Engine.keepable). */
  thumb(): string;
  /** Puts the keyboard on a thing. */
  focus(role: string): void;
}

const ORDER = ['card', 'hero', 'photo', 'words', 'small', 'fine'];
const rank = (role: string): number => ORDER.findIndex((o) => role.startsWith(o));

/** Bounds of a thing's cut outlines, canvas px. */
function boxOf(ids: readonly string[]): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) for (const ring of engine.outlines(id)) for (const [x, y] of ring) {
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** The thing moved by (dx, dy) and scaled by k about its first piece: the picture during a drag, nothing is cut again. */
function moved(p: Project, ids: readonly string[], dx: number, dy: number, k: number): Project {
  const own = new Set(ids);
  const first = p.layers.find((l) => own.has(l.id));
  if (!first) return p;
  const o = first.transform;
  return {
    ...p,
    layers: p.layers.map((l): Layer => {
      if (!own.has(l.id)) return l;
      const t = l.transform;
      return { ...l, transform: { ...t, x: o.x + dx + (t.x - o.x) * k, y: o.y + dy + (t.y - o.y) * k, scale: t.scale * k } } as Layer;
    }),
  };
}

interface Drag { part: QuickPart; box: Box; x: number; y: number; dx: number; dy: number; k: number; corner: boolean; on: boolean }

export function QuickStage(props: {
  project: Project;
  canvas: HTMLCanvasElement;
  /** Shown until the first card is drawn: its picture, made beforehand. */
  first: string | null;
  describe: string;
  picked: string | null;
  onPick: (role: string | null) => void;
  onTakeOff: (role: string) => void;
  ref?: Ref<StageApi>;
}) {
  const { project, canvas, picked, onPick } = props;
  const room = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLCanvasElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [busy, setBusy] = useState(true);
  const [drawn, setDrawn] = useState(false);
  const [covered, setCovered] = useState(false);
  const [tick, setTick] = useState(0);
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef<Drag | null>(null);
  const [at, setAt] = useState('card');

  const { widthPx, heightPx, dpi } = project.canvas;
  const zoom = Math.min(size.w / widthPx, size.h / heightPx) || 0;
  const cssW = Math.floor(widthPx * zoom), cssH = Math.floor(heightPx * zoom);

  useLayoutEffect(() => {
    const el = room.current!;
    const measure = (): void => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    holder.current!.prepend(canvas);
    return () => ro.disconnect();
  }, [canvas]);

  useLayoutEffect(() => {
    if (zoom) engine.setView({ zoom, panX: 0, panY: 0 });
  }, [zoom, cssW, cssH]);

  useEffect(() => {
    let raf = 0;
    const off = engine.builder.onBuilt(() => {
      raf ||= requestAnimationFrame(() => { raf = 0; setTick((t) => t + 1); });
    });
    return () => { off(); cancelAnimationFrame(raf); };
  }, []);

  // a new card: the old one is kept as a picture over the canvas until the new one is ready
  const was = useRef<Project | null>(null);
  useEffect(() => {
    let current = true;
    const c = cover.current;
    if (was.current && c && canvas.width > 1) {
      c.width = canvas.width;
      c.height = canvas.height;
      c.getContext('2d')!.drawImage(canvas, 0, 0);
      setCovered(true);
    }
    was.current = project;
    setBusy(true);
    engine.setProject(project);
    void (async () => {
      await engine.whenShowable();
      await engine.whenIdle();
      if (!current) return;
      engine.requestRender();
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (!current) return;
      setCovered(false);
      setDrawn(true);
      setBusy(false);
      setTick((t) => t + 1);
    })();
    return () => { current = false; };
  }, [project, canvas]);

  const parts = useMemo(() => {
    const live_ = new Set(project.layers.map((l) => l.id));
    const all = (quickOf(project)?.parts ?? []).filter((p) => p.ids.some((id) => live_.has(id)));
    return [{ role: 'card', label: T.card, ids: [] } as QuickPart, ...all.sort((a, b) => rank(a.role) - rank(b.role))];
  }, [project]);
  const boxes = useMemo(() => {
    void tick;
    return new Map(parts.map((p) => [p.role, p.role === 'card' ? { x: 0, y: 0, w: widthPx, h: heightPx } : boxOf(p.ids)]));
  }, [parts, tick, widthPx, heightPx]);

  useImperativeHandle(props.ref, () => ({
    thumb() {
      if (!engine.keepable()) return '';
      const c = document.createElement('canvas');
      c.width = 150;
      c.height = Math.round((150 * canvas.height) / Math.max(1, canvas.width));
      const g = c.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(canvas, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.85);
    },
    focus(role) {
      setAt(role);
      buttons.current.get(role)?.focus();
    },
  }), [canvas]);

  // --- pointer ---
  const point = (e: PointerEvent): [number, number] => {
    const r = holder.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom];
  };
  const show = (d: Drag | null): void => {
    live.current = d;
    setDrag(d);
  };
  const down = (e: PointerEvent, corner = false): void => {
    if (e.button !== 0 || !zoom) return;
    const [x, y] = point(e);
    const part = corner ? parts.find((p) => p.role === picked) : partAt(project, engine.hitTest(x, y));
    if (!part || part.role === 'card') { onPick('card'); return; }
    onPick(part.role);
    setAt(part.role);
    // arrow keys and Delete work on what was clicked
    requestAnimationFrame(() => buttons.current.get(part.role)?.focus({ preventScroll: true }));
    const box = boxes.get(part.role);
    if (!box) return;
    holder.current!.setPointerCapture(e.pointerId);
    e.stopPropagation();
    show({ part, box, x, y, dx: 0, dy: 0, k: 1, corner, on: false });
  };
  const move = (e: PointerEvent): void => {
    const d = live.current;
    if (!d) return;
    const [x, y] = point(e), b = d.box;
    if (!d.on && Math.hypot(x - d.x, y - d.y) * zoom < 4) return;
    let next: Drag;
    if (d.corner) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const least = (6 * dpi) / 25.4 / Math.max(b.w, b.h);
      const k = clamp(Math.hypot(x - cx, y - cy) / Math.max(1, Math.hypot(d.x - cx, d.y - cy)), Math.max(0.25, least), Math.min(4, (1.2 * widthPx) / b.w));
      // about the middle of the thing, not about its first piece
      const o = project.layers.find((l) => d.part.ids.includes(l.id))!.transform;
      next = { ...d, on: true, k, dx: (o.x - cx) * (k - 1), dy: (o.y - cy) * (k - 1) };
    } else {
      // at least a third of it stays on the card
      next = { ...d, on: true, dx: clamp(x - d.x, -b.x - b.w * 0.67, widthPx - b.x - b.w * 0.33), dy: clamp(y - d.y, -b.y - b.h * 0.67, heightPx - b.y - b.h * 0.33) };
    }
    show(next);
    engine.setInteracting(true, d.part.ids);
    engine.setProject(moved(project, d.part.ids, next.dx, next.dy, next.k));
  };
  const place = useCallback((part: QuickPart, dx: number, dy: number, k: number): void => {
    const o = project.layers.find((l) => part.ids.includes(l.id))?.transform;
    if (o) placePart(part.role, [((o.x + dx) * 25.4) / dpi, ((o.y + dy) * 25.4) / dpi], k);
  }, [project, dpi]);
  const up = (cancel: boolean): void => {
    const d = live.current;
    show(null);
    if (!d?.on) return;
    engine.setInteracting(false);
    if (cancel) {
      engine.setProject(project);
      return;
    }
    // the drag writes the card once, at release: its own undo step, never merged with arrow keys or a drag just before
    // (project/history/coalesce.ts)
    const token = beginDrag();
    try {
      place(d.part, d.dx, d.dy, d.k);
    } finally {
      endDrag(token);
    }
  };

  // --- keyboard ---
  const key = (e: KeyboardEvent, part: QuickPart): void => {
    if (e.key === 'Escape' && live.current) { e.preventDefault(); up(true); return; } // lets go of a drag: nothing moves
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const mm = dpi / 25.4;
    if (picked === part.role && part.role !== 'card') {
      const b = boxes.get(part.role);
      if (step && b) {
        const far = (e.shiftKey ? 5 : 1) * mm;
        place(part, clamp(step[0] * far, -b.x - b.w * 0.67, widthPx - b.x - b.w * 0.33), clamp(step[1] * far, -b.y - b.h * 0.67, heightPx - b.y - b.h * 0.33), 1);
      } else if (/^[+=-]$/.test(e.key) && b) {
        const k = e.key === '-' ? 1 / 1.1 : 1.1;
        if (Math.max(b.w, b.h) * k < 6 * mm || b.w * k > widthPx * 1.2) return;
        const o = project.layers.find((l) => part.ids.includes(l.id))!.transform;
        place(part, (o.x - b.x - b.w / 2) * (k - 1), (o.y - b.y - b.h / 2) * (k - 1), k);
      } else if (e.key === 'Delete' || e.key === 'Backspace') props.onTakeOff(part.role);
      else if (e.key === 'Escape') onPick(null);
      else return;
      e.preventDefault();
      return;
    }
    if (e.key === 'Escape') onPick(null);
    if (!step && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const i = parts.indexOf(part), n = parts.length;
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (step![0] + step![1]) + n) % n;
    setAt(parts[to].role);
    buttons.current.get(parts[to].role)?.focus();
  };

  const tabStop = parts.some((p) => p.role === at) ? at : 'card';
  const css = (b: Box): { left: number; top: number; width: number; height: number } => ({ left: b.x * zoom, top: b.y * zoom, width: b.w * zoom, height: b.h * zoom });
  const frame = ((): Box | null => {
    if (!picked || picked === 'card') return null;
    const b = drag?.part.role === picked ? drag.box : boxes.get(picked);
    if (!b || !drag?.on) return b ?? null;
    if (!drag.corner) return { ...b, x: b.x + drag.dx, y: b.y + drag.dy };
    return { x: b.x + (b.w * (1 - drag.k)) / 2, y: b.y + (b.h * (1 - drag.k)) / 2, w: b.w * drag.k, h: b.h * drag.k };
  })();

  return (
    <div className="q-room" ref={room} aria-busy={busy}>
      <div
        className="q-card" ref={holder} data-ready={!busy || undefined} style={{ width: cssW, height: cssH, backgroundColor: project.background.color }}
        onPointerDown={(e) => down(e)} onPointerMove={move} onPointerUp={() => up(false)} onPointerCancel={() => up(true)}
      >
        {/* the engine's canvas is put here as the first child */}
        <canvas ref={cover} className="q-cover" hidden={!covered} aria-hidden />
        {!drawn && (props.first ? <img className="q-cover" src={props.first} alt="" draggable={false} /> : <div className="q-cover" style={{ backgroundColor: project.background.color }} />)}
        <div className="q-parts" role="group" aria-label={props.describe}>
          <span id="q-parts-how" className="q-spoken">{T.pieces}</span>
          {parts.map((p) => {
            const b = boxes.get(p.role);
            return (
              <button
                key={p.role} type="button" className="q-part" style={b ? css(b) : undefined} tabIndex={p.role === tabStop ? 0 : -1}
                ref={(el) => void (el ? buttons.current.set(p.role, el) : buttons.current.delete(p.role))}
                aria-label={picked === p.role && p.role !== 'card' ? T.picked(p.label) : p.label} aria-describedby="q-parts-how" aria-pressed={picked === p.role}
                onFocus={() => setAt(p.role)} onClick={() => onPick(p.role)} onKeyDown={(e) => key(e, p)}
              />
            );
          })}
        </div>
        {frame && (
          <div className="q-frame" style={css(frame)}>
            {['nw', 'ne', 'sw', 'se'].map((c) => <span key={c} className={`q-corner is-${c}`} onPointerDown={(e) => down(e, true)} />)}
          </div>
        )}
      </div>
      <p className="q-status" role="status">{busy ? T.making : ''}</p>
    </div>
  );
}
