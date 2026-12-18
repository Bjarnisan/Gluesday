/**
 * The card viewport: WebGL canvas (engine) + SVG interaction overlay + tools.
 * OWNER: panels/viewport agent.
 *
 *  - wheel zoom at cursor, middle-drag / Space-drag / pan tool to pan, fit on load & canvas change
 *  - select tool: click / Shift / Ctrl select, marquee, drag to move (Alt = duplicate), handles to
 *    rotate (Shift snaps 15°), scale (corners, uniform) and stretch the width / height (edge chips;
 *    Shift keeps the proportions, Alt stretches about the centre), hover highlight
 *  - text / shape / lasso / tape / glue tools
 *  - drag & drop or paste photos -> import + cutting mat
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { continueLastStep, markHistory, rewindTo, useStore, type AppState, type HistoryMark } from '../../state/store';
import { engine, layerMatrix } from '../../engine/Engine';
import { mat3Apply, mat3Invert } from '../../render/glkit';
import type { ViewState } from '../../render/Renderer';
import type { GlueLayer, GlueTypeId, ID, Layer, ShapeKind, SurfaceKind, TapeKind, Vec2 } from '../../model/types';
import { getGlueType } from '../../model/glues';
import { createGlueLayer, createShapeLayer, createTapeLayer } from '../../model/factory';
import { mmToPx, pxToMm } from '../../model/units';
import { importPhotos } from '../../project/io';
import { openCuttingMat } from '../ai/actions';
import { Overlay, selectionFrame, type Preview } from './Overlay';
import { hitTestAll, layerFrame, layerWorldBox, pointInPoly, polygonArea, simplifyClosed, wrapAngle, cornersBox, boxesOverlap, deg, rad, type Box } from './geometry';
import { cancelSmoothZoom, fitKey, registerViewportElement, zoomSmoothBy, zoomToFit } from './viewActions';
import { isSidewaysWheel, wheelPixels, wheelZoomFactor } from './wheelZoom';
import { installShortcuts } from './shortcuts';
import { EmptyState } from './EmptyState';
import { ViewControls } from './ViewControls';
import { EngineStatusOverlay } from './EngineStatus';
import { cardTargets, pieceTargets, snapMove, type SnapGuide, type SnapTarget } from './snap';
import { edgeGeometry, edgeTravel, formatSizeMm, stretchMulti, stretchSingle, type EdgeGeom, type EdgeIndex, type MultiLayer, type StretchBase } from './stretch';
import { ContextMenu, type ContextMenuState } from './ContextMenu';
import { requestTextFocus, tapeKindDef, useToolPrefs } from '../panels/toolPrefs';
import { addLettering, duplicateSelection, nextPaperColor } from '../panels/layerOps';
import { loadDemoProject } from '../panels/demo';
import './viewport.css';

type Snapshot = { x: number; y: number; rotation: number; scale: number; aspect: number; lengthMm?: number; widthMm?: number };

type Gesture =
  | { kind: 'pan'; sx: number; sy: number; panX: number; panY: number }
  | {
      kind: 'move';
      ids: ID[];
      start: Vec2;
      t0: Map<ID, Snapshot>;
      key: string;
      /** The undo history at pointerdown (Escape rewinds to it). */
      mark: HistoryMark;
      moved: boolean;
      clickedId: ID;
      additive: boolean;
      sx: number;
      sy: number;
      /** World box of the moved pieces at the start (for snapping). */
      box0: Box | null;
      /** Lines to snap to (card edges/margins/centre + the other pieces), collected at the start. */
      targets: SnapTarget[];
      /** Alt was held when the drag started (Alt-drag duplicates): Alt only disables snapping once released and pressed again. */
      altAtStart: boolean;
      /** Last pointer position (re-applied when a modifier key changes mid-drag). */
      last?: { p: Vec2; sx: number; sy: number; shift: boolean; alt: boolean; ctrl: boolean };
    }
  | { kind: 'scale'; ids: ID[]; c: Vec2; start: Vec2; t0: Map<ID, Snapshot>; key: string; mark: HistoryMark; single: boolean }
  | {
      /** An edge chip: width or height only (see stretch.ts). */
      kind: 'stretch';
      /** The stretched layers (locked / hidden ones are left out) with their state at pointerdown. */
      layers: MultiLayer[];
      /** The dragged edge of the selection frame at pointerdown. */
      geom: EdgeGeom;
      start: Vec2;
      key: string;
      mark: HistoryMark;
      single: boolean;
      /** Last pointer position (re-applied when Shift / Alt change mid-drag). */
      last?: { p: Vec2; sx: number; sy: number; shift: boolean; alt: boolean };
    }
  | { kind: 'rotate'; ids: ID[]; c: Vec2; a0: number; t0: Map<ID, Snapshot>; key: string; mark: HistoryMark; single: boolean }
  | { kind: 'marquee'; a: Vec2; b: Vec2; base: ID[] }
  | { kind: 'shape'; a: Vec2; b: Vec2; shape: ShapeKind; color: string }
  | { kind: 'lasso'; points: Vec2[]; color: string }
  | { kind: 'tape'; a: Vec2; b: Vec2; tape: TapeKind; color: string; widthMm: number }
  | { kind: 'glue'; layerId: ID; key: string; last: Vec2 };

let gestureSeq = 0;
let demoLoaded = false;

const st = (): AppState => useStore.getState();

function snapshot(l: Layer): Snapshot {
  const s: Snapshot = { x: l.transform.x, y: l.transform.y, rotation: l.transform.rotation, scale: l.transform.scale, aspect: l.transform.aspect ?? 1 };
  if (l.kind === 'tape') {
    s.lengthMm = l.lengthMm;
    s.widthMm = l.widthMm;
  }
  return s;
}

const nextShapeColor = nextPaperColor;

/** Snap distance in screen px while moving pieces. */
const SNAP_PX = 7;
/** Card margin guides (mm from the edge). */
const SNAP_MARGIN_MM = 5;

export async function importAndCut(files: File[]): Promise<void> {
  if (!files.length) return;
  try {
    // importPhotos filters non-pictures (with a toast), handles HEIC, shows its own busy note and
    // opens dropped project files instead of importing them (then it returns []).
    const metas = await importPhotos(files);
    if (!metas.length) return;
    st().setUi({ status: `Imported ${metas.length} photo${metas.length > 1 ? 's' : ''} — pick what to cut out` });
    openCuttingMat({ assetId: metas[0].id });
  } catch (err) {
    st().setUi({ status: `Import failed: ${err instanceof Error ? err.message : String(err)}` });
  }
}

export function Viewport() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const project = useStore((s) => s.project);
  const selection = useStore((s) => s.selection);
  const zoom = useStore((s) => s.ui.zoom);
  const panX = useStore((s) => s.ui.panX);
  const panY = useStore((s) => s.ui.panY);
  const tool = useStore((s) => s.ui.tool);
  const showCutLines = useStore((s) => s.ui.showCutLines);
  const glueBrushMm = useStore((s) => s.ui.glueBrushMm);

  const [tick, setTick] = useState(0);
  const [hoverId, setHoverId] = useState<ID | null>(null);
  const [preview, setPreview] = useState<Preview>(null);
  const [pointer, setPointer] = useState<Vec2 | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [active, setActive] = useState<Gesture['kind'] | null>(null);
  const [hud, setHud] = useState<{ x: number; y: number; text: string } | null>(null);
  const [dropHint, setDropHint] = useState(false);
  const [guides, setGuides] = useState<SnapGuide[] | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const spaceRef = useRef(false);
  const pointerRef = useRef<Vec2 | null>(null);
  const updatePointer = (p: Vec2 | null) => {
    if (p === pointerRef.current) return;
    pointerRef.current = p;
    setPointer(p);
  };

  // ---- engine ------------------------------------------------------------------------------
  useEffect(() => {
    if (canvas.current) engine.attach(canvas.current);
    registerViewportElement(wrap.current);
    const ro = new ResizeObserver(() => engine.requestRender());
    if (wrap.current) ro.observe(wrap.current);
    // Outlines / frames only change when a layer finishes (re)building (moves arrive as project
    // changes), so the overlay is bumped on builds rather than on every rendered frame.
    let raf = 0;
    const off = engine.builder.onBuilt(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setTick((t) => (t + 1) % 1e9);
      });
    });
    const params = new URLSearchParams(location.search);
    const w = window as unknown as Record<string, unknown>;
    if (import.meta.env.DEV || params.has('demo')) {
      w.__store = useStore;
      w.__engine = engine;
      w.__toolPrefs = useToolPrefs;
    }
    if (params.get('demo') === '1' && !demoLoaded) {
      demoLoaded = true;
      void loadDemoProject(params.get('style') ?? undefined, { fixedIds: params.get('ids') === 'fixed' });
    }
    return () => {
      ro.disconnect();
      off();
      cancelAnimationFrame(raf);
      registerViewportElement(null);
    };
  }, []);

  useEffect(() => engine.setProject(project), [project]);
  useEffect(() => engine.setView({ zoom, panX, panY }), [zoom, panX, panY]);
  // Render view on / off (session UI state): only what the viewport draws changes. Fit (fitKey / zoomToFit below)
  // stays on the full project, so toggling never refits: zoom and pan are kept and the card does not move.
  const renderOn = useStore((s) => s.ui.renderOn);
  useEffect(() => engine.setRenderOn(renderOn), [renderOn]);
  // the table around the card follows the UI theme (render reads ViewState.desk when the card's own
  // surface is not shown)
  const themeId = useStore((s) => s.ui.theme);
  useEffect(() => engine.setView({ desk: viewportDesk(themeId) }), [themeId]);

  // Fit the card when a project is loaded / created or the card size changes, and (UI-L6) the print when the
  // capture starts or stops presenting one (instant photo, its frame format)
  const fitOn = useStore((s) => fitKey(s.project));
  useEffect(() => {
    zoomToFit();
  }, [project.id, fitOn]);

  // ---- wheel zoom (native, non-passive so the page never zooms) ---------------------------
  useEffect(() => {
    const el = wrap.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const { dx, dy } = wheelPixels(e);
      if (isSidewaysWheel(dx, dy)) {
        // a sideways wheel (or Shift + wheel) pans
        const u = st().ui;
        st().setUi({ panX: u.panX - dx });
        return;
      }
      zoomSmoothBy(wheelZoomFactor(dy, e.ctrlKey), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // ---- keyboard + paste ------------------------------------------------------------------------
  useEffect(
    () =>
      installShortcuts({
        setSpace(on) {
          spaceRef.current = on;
          setSpaceDown(on);
        },
        cancelGesture() {
          const g = gesture.current;
          if (!g) return false;
          if (g.kind === 'move' || g.kind === 'rotate' || g.kind === 'scale' || g.kind === 'stretch') {
            // put the pieces back as they were at pointerdown (a copy made by Alt-drag goes too), leaving no undo step
            gesture.current = null;
            rewindTo(g.mark);
            engine.setInteracting(false);
            setActive(null);
            setHud(null);
            setGuides(null);
            return true;
          }
          if (g.kind === 'shape' || g.kind === 'lasso' || g.kind === 'tape' || g.kind === 'marquee') {
            gesture.current = null;
            setPreview(null);
            setActive(null);
            setHud(null);
            return true;
          }
          return false;
        },
        pasteFiles: (files) => void importAndCut(files),
      }),
    [],
  );

  // Clear transient state when the tool changes.
  useEffect(() => {
    setPreview(null);
    setHoverId(null);
    setHud(null);
  }, [tool]);

  // ---- coordinate helpers ----------------------------------------------------------------------
  const screenXY = (e: { clientX: number; clientY: number }): Vec2 => {
    const r = wrap.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const toCanvas = (e: { clientX: number; clientY: number }): Vec2 => {
    const [sx, sy] = screenXY(e);
    const { zoom, panX, panY } = st().ui;
    return [(sx - panX) / zoom, (sy - panY) / zoom];
  };

  // ---- gestures ----------------------------------------------------------------------------
  const begin = (g: Gesture) => {
    if (g.kind === 'pan') cancelSmoothZoom(); // dragging the view takes over from a wheel glide
    gesture.current = g;
    setActive(g.kind);
  };

  const startTransform = (handle: string, p: Vec2) => {
    const s = st();
    const frame = selectionFrame(s.project, s.selection);
    if (!frame) return;
    const layers = s.project.layers.filter((l) => s.selection.includes(l.id) && !l.locked && l.visible);
    if (!layers.length) return;
    const single = layers.length === 1 && s.selection.length === 1;
    const t0 = new Map(layers.map((l) => [l.id, snapshot(l)]));
    const key = `xf:${++gestureSeq}`;
    const c: Vec2 = single ? frame.origin : frame.center;
    const edge = /^edge([0-3])$/.exec(handle);
    if (edge) {
      // an edge chip: only the width or only the height changes (stretch.ts)
      const geom = frame.canScale ? edgeGeometry(frame.corners, Number(edge[1]) as EdgeIndex) : null;
      if (!geom) return;
      const sl: MultiLayer[] = layers.map((l) => {
        const t = t0.get(l.id)!;
        const base: StretchBase = { x: t.x, y: t.y, rotation: t.rotation, scale: t.scale, aspect: t.aspect };
        return { id: l.id, kind: l.kind === 'tape' ? 'tape' : l.kind === 'glue' ? 'glue' : 'piece', base, lengthMm: t.lengthMm, widthMm: t.widthMm };
      });
      engine.setInteracting(true);
      begin({ kind: 'stretch', layers: sl, geom, start: p, key, mark: markHistory(), single });
      return;
    }
    const mark = markHistory();
    engine.setInteracting(true);
    if (handle === 'rotate') begin({ kind: 'rotate', ids: layers.map((l) => l.id), c, a0: Math.atan2(p[1] - c[1], p[0] - c[0]), t0, key, mark, single });
    else begin({ kind: 'scale', ids: layers.map((l) => l.id), c, start: p, t0, key, mark, single });
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    const target = e.target as Element;
    if (target.closest('.vp-ui')) return; // floating controls (zoom bar, empty-state card, context menu)
    const s = st();
    if (s.ui.dialog) return;
    if (menu) setMenu(null);
    (document.activeElement as HTMLElement | null)?.blur?.();
    wrap.current!.setPointerCapture(e.pointerId);
    e.preventDefault();
    const p = toCanvas(e);
    const [sx, sy] = screenXY(e);

    if (e.button === 1 || s.ui.tool === 'pan' || spaceRef.current) {
      begin({ kind: 'pan', sx, sy, panX: s.ui.panX, panY: s.ui.panY });
      return;
    }
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle');
    if (handle && s.ui.tool === 'select') {
      startTransform(handle, p);
      return;
    }
    const tolPx = 3 / s.ui.zoom;
    switch (s.ui.tool) {
      case 'select': {
        let hit = hitTestAll(s.project, p[0], p[1], { tolPx });
        if (!hit) {
          // inside the box of a selected piece (e.g. between letters) still grabs it
          for (const id of s.selection) {
            const l = s.project.layers.find((x) => x.id === id);
            const f = l && l.visible && !l.locked ? layerFrame(s.project, l) : null;
            if (f && pointInPoly(f.corners, p[0], p[1])) {
              hit = id;
              break;
            }
          }
        }
        const additive = e.shiftKey || e.ctrlKey || e.metaKey;
        if (!hit) {
          if (!additive) s.select([]);
          begin({ kind: 'marquee', a: p, b: p, base: additive ? s.selection : [] });
          return;
        }
        let sel = s.selection;
        if (additive) {
          if (sel.includes(hit)) {
            if (e.ctrlKey || e.metaKey) {
              s.select(sel.filter((x) => x !== hit));
              return;
            }
          } else sel = [...sel, hit];
          s.select(sel);
        } else if (!sel.includes(hit)) {
          sel = [hit];
          s.select(sel);
        }
        const key = `move:${++gestureSeq}`;
        const mark = markHistory();
        if (e.altKey) {
          // the copy and the drag that follows are one undo step
          if (duplicateSelection(0).length) continueLastStep('Copy by dragging', key);
          sel = st().selection;
        }
        const proj = st().project;
        const layers = proj.layers.filter((l) => sel.includes(l.id) && !l.locked);
        if (!layers.length) return;
        // world boxes of what is visible (rotated pieces: of their cut outlines, not the turned frame)
        const corners = layers.flatMap((l) => {
          const b = l.visible ? layerWorldBox(proj, l) : null;
          return b ? ([[b.x0, b.y0], [b.x1, b.y1]] as Vec2[]) : [];
        });
        // snap targets: the card's edges, margins and centre lines + the boxes of the other pieces
        const moving = new Set(layers.map((l) => l.id));
        const others = proj.layers
          .filter((l) => l.visible && !moving.has(l.id) && l.kind !== 'glue')
          .map((l) => layerWorldBox(proj, l))
          .filter((b): b is NonNullable<typeof b> => !!b);
        const targets = [...cardTargets(proj.canvas.widthPx, proj.canvas.heightPx, mmToPx(SNAP_MARGIN_MM, proj.canvas.dpi)), ...pieceTargets(others)];
        begin({
          kind: 'move',
          ids: layers.map((l) => l.id),
          start: p,
          t0: new Map(layers.map((l) => [l.id, snapshot(l)])),
          key,
          mark,
          moved: false,
          clickedId: hit,
          additive,
          sx,
          sy,
          box0: corners.length ? cornersBox(corners) : null,
          targets,
          altAtStart: e.altKey,
        });
        return;
      }
      case 'text': {
        const hit = hitTestAll(s.project, p[0], p[1], { tolPx });
        const hl = hit ? s.project.layers.find((l) => l.id === hit) : undefined;
        if (hl?.kind === 'text') {
          s.select([hl.id]);
          s.setUi({ rightTab: 'layers', tool: 'select' });
          requestTextFocus();
        } else {
          addLettering(p);
        }
        return;
      }
      case 'shape':
        begin({ kind: 'shape', a: p, b: p, shape: (s.ui.shapeKind as ShapeKind) || 'star', color: nextShapeColor() });
        setPreview({ kind: 'shape', a: p, b: p, shape: (s.ui.shapeKind as ShapeKind) || 'star', color: nextShapeColor() });
        return;
      case 'lasso':
        begin({ kind: 'lasso', points: [p], color: nextShapeColor() });
        return;
      case 'tape': {
        const def = tapeKindDef(s.ui.tapeKind);
        begin({ kind: 'tape', a: p, b: p, tape: def.id, color: useToolPrefs.getState().tapeColor ?? def.color, widthMm: def.widthMm });
        return;
      }
      case 'glue':
        startGlue(p);
        return;
    }
  };

  const startGlue = (p: Vec2) => {
    const s = st();
    const prefs = useToolPrefs.getState();
    const widthMm = s.ui.glueBrushMm;
    const key = `glue:${++gestureSeq}`;
    const cur = s.selection.length === 1 ? s.project.layers.find((l) => l.id === s.selection[0]) : undefined;
    engine.setInteracting(true);
    if (cur && cur.kind === 'glue' && !cur.locked && cur.visible && cur.glue === prefs.glueType) {
      const lp = mat3Apply(mat3Invert(layerMatrix(cur, null)), p[0], p[1]);
      s.updateLayer(cur.id, (l) => void (l as GlueLayer).strokes.push({ points: [lp], widthMm }), { label: 'Glue stroke', coalesce: key });
      begin({ kind: 'glue', layerId: cur.id, key, last: p });
      return;
    }
    const l = createGlueLayer(s.project);
    l.glue = prefs.glueType;
    l.name = `${glueName(prefs.glueType)} smear`;
    const lp = mat3Apply(mat3Invert(layerMatrix(l, null)), p[0], p[1]);
    l.strokes = [{ points: [lp], widthMm }];
    s.updateProject((d) => void d.layers.push(l as never), { label: 'Glue smear', coalesce: key });
    s.select([l.id]);
    begin({ kind: 'glue', layerId: l.id, key, last: p });
  };

  /**
   * Moves the dragged pieces to pointer `m.p`. Shift keeps the drag horizontal / vertical; pieces
   * snap to the card's edges, 5 mm margins, centre lines and the other pieces (hold Alt — or Ctrl —
   * to move freely; an Alt held from the start of an Alt-drag duplicate does not count).
   */
  const applyMove = (g: Extract<Gesture, { kind: 'move' }>, m: NonNullable<Extract<Gesture, { kind: 'move' }>['last']>) => {
    const s = st();
    g.last = m;
    if (g.altAtStart && !m.alt) g.altAtStart = false;
    let dx = m.p[0] - g.start[0];
    let dy = m.p[1] - g.start[1];
    let lockX = false;
    let lockY = false;
    if (m.shift) {
      if (Math.abs(dx) > Math.abs(dy)) {
        dy = 0;
        lockY = true;
      } else {
        dx = 0;
        lockX = true;
      }
    }
    const free = m.ctrl || (m.alt && !g.altAtStart);
    let next: SnapGuide[] | null = null;
    if (g.box0 && !free) {
      const r = snapMove(g.box0, dx, dy, g.targets, SNAP_PX / s.ui.zoom, { x: lockX, y: lockY });
      dx = r.dx;
      dy = r.dy;
      if (r.guides.length) next = r.guides;
    }
    setGuides((prev) => (sameGuides(prev, next) ? prev : next));
    s.updateProject(
      (d) => {
        for (const l of d.layers) {
          const t = g.t0.get(l.id);
          if (!t) continue;
          l.transform.x = t.x + dx;
          l.transform.y = t.y + dy;
        }
      },
      { label: 'Move', coalesce: g.key },
    );
    const mm = (v: number) => pxToMm(v, s.project.canvas.dpi).toFixed(1);
    setHud({ x: m.sx, y: m.sy, text: `${mm(dx)}, ${mm(dy)} mm${free && g.box0 ? ' · no snap' : ''}` });
  };

  /**
   * Stretches the layers of an edge-chip drag to pointer `m.p` (stretch.ts): the dragged dimension follows the pointer,
   * the opposite edge stays; Shift keeps the proportions, Alt stretches about the centre. One undo step ("Stretch").
   */
  const applyStretch = (g: Extract<Gesture, { kind: 'stretch' }>, m: NonNullable<Extract<Gesture, { kind: 'stretch' }>['last']>) => {
    const s = st();
    g.last = m;
    const d = edgeTravel(g.geom, g.start, m.p);
    const opts = { shift: m.shift, alt: m.alt };
    let results: Map<ID, ReturnType<typeof stretchSingle>>;
    let text: string;
    const dpi = s.project.canvas.dpi;
    if (g.single) {
      const l = g.layers[0];
      const r = stretchSingle(l.base, g.geom, d, opts, l.kind === 'tape' ? { lengthMm: l.lengthMm ?? 0, widthMm: l.widthMm ?? 0 } : undefined);
      results = new Map([[l.id, r]]);
      text = formatSizeMm(r.wPx, r.hPx, dpi);
    } else {
      const r = stretchMulti(g.layers, g.geom, d, opts);
      results = r.layers;
      text = formatSizeMm(r.wPx, r.hPx, dpi);
    }
    s.updateProject(
      (draft) => {
        for (const l of draft.layers) {
          const r = results.get(l.id);
          if (!r) continue;
          l.transform.x = r.x;
          l.transform.y = r.y;
          if (l.kind === 'tape') {
            l.lengthMm = r.lengthMm ?? l.lengthMm;
            l.widthMm = r.widthMm ?? l.widthMm;
          } else if (l.kind !== 'glue') {
            l.transform.scale = r.scale;
            if (r.aspect === undefined) delete l.transform.aspect;
            else l.transform.aspect = r.aspect;
          }
        }
      },
      { label: 'Stretch', coalesce: g.key },
    );
    setHud({ x: m.sx, y: m.sy, text });
  };

  // a modifier pressed / released mid-drag takes effect at once (and Alt never opens the menus)
  useEffect(() => {
    if (active !== 'move' && active !== 'stretch') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Alt' && e.key !== 'Control' && e.key !== 'Shift' && e.key !== 'Meta') return;
      if (e.key === 'Alt') e.preventDefault();
      const g = gesture.current;
      if (g?.kind === 'stretch') {
        if (g.last) applyStretch(g, { ...g.last, shift: e.shiftKey, alt: e.altKey });
        return;
      }
      if (g?.kind !== 'move' || !g.moved || !g.last) return;
      applyMove(g, { ...g.last, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = st();
    const p = toCanvas(e);
    const g = gesture.current;
    const [sx, sy] = screenXY(e);
    const overUi = !!(e.target as Element).closest('.vp-ui');
    if ((s.ui.tool === 'glue' && !overUi) || g?.kind === 'glue') updatePointer(p);
    else if (pointerRef.current) updatePointer(null);
    if (!g) {
      if (s.ui.tool === 'select' && !spaceRef.current && !overUi && !menu) {
        const h = hitTestAll(s.project, p[0], p[1], { tolPx: 3 / s.ui.zoom });
        setHoverId((prev) => (prev === h ? prev : h));
      }
      return;
    }
    switch (g.kind) {
      case 'pan':
        s.setUi({ panX: g.panX + sx - g.sx, panY: g.panY + sy - g.sy });
        return;
      case 'move': {
        if (!g.moved) {
          if (Math.hypot(sx - g.sx, sy - g.sy) < 3) return;
          g.moved = true;
          engine.setInteracting(true);
        }
        applyMove(g, { p, sx, sy, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });
        return;
      }
      case 'scale': {
        const d0 = Math.hypot(g.start[0] - g.c[0], g.start[1] - g.c[1]);
        const d1 = Math.hypot(p[0] - g.c[0], p[1] - g.c[1]);
        let f = d0 > 1e-3 ? d1 / d0 : 1;
        f = Math.max(0.02, Math.min(50, f));
        let shown = f;
        s.updateProject(
          (d) => {
            for (const l of d.layers) {
              const t = g.t0.get(l.id);
              if (!t) continue;
              if (!g.single) {
                l.transform.x = g.c[0] + (t.x - g.c[0]) * f;
                l.transform.y = g.c[1] + (t.y - g.c[1]) * f;
              }
              if (l.kind === 'tape') {
                l.lengthMm = Math.max(3, (t.lengthMm ?? l.lengthMm) * f);
                l.widthMm = Math.max(2, (t.widthMm ?? l.widthMm) * f);
              } else if (l.kind !== 'glue') {
                l.transform.scale = Math.max(0.02, Math.min(20, t.scale * f));
                if (g.single) shown = l.transform.scale;
              }
            }
          },
          { label: 'Scale', coalesce: g.key },
        );
        setHud({ x: sx, y: sy, text: `${Math.round(shown * 100)}%` });
        return;
      }
      case 'stretch':
        applyStretch(g, { p, sx, sy, shift: e.shiftKey, alt: e.altKey });
        return;
      case 'rotate': {
        const a = wrapAngle(Math.atan2(p[1] - g.c[1], p[0] - g.c[0]) - g.a0);
        const snap = rad(15);
        let shown = a;
        s.updateProject(
          (d) => {
            for (const l of d.layers) {
              const t = g.t0.get(l.id);
              if (!t) continue;
              if (g.single) {
                let r = t.rotation + a;
                if (e.shiftKey) r = Math.round(r / snap) * snap;
                l.transform.rotation = wrapAngle(r);
                shown = l.transform.rotation;
              } else {
                const aa = e.shiftKey ? Math.round(a / snap) * snap : a;
                const cs = Math.cos(aa), sn = Math.sin(aa);
                const rx = t.x - g.c[0], ry = t.y - g.c[1];
                l.transform.x = g.c[0] + rx * cs - ry * sn;
                l.transform.y = g.c[1] + rx * sn + ry * cs;
                if (l.kind !== 'glue') l.transform.rotation = wrapAngle(t.rotation + aa);
                shown = aa;
              }
            }
          },
          { label: 'Rotate', coalesce: g.key },
        );
        setHud({ x: sx, y: sy, text: `${Math.round(deg(shown))}°` });
        return;
      }
      case 'marquee': {
        g.b = p;
        setPreview({ kind: 'marquee', a: g.a, b: g.b });
        const box = cornersBox([g.a, g.b]);
        const hits = s.project.layers
          .filter((l) => {
            if (!l.visible || l.locked) return false;
            const f = layerFrame(s.project, l);
            return !!f && boxesOverlap(box, cornersBox(f.corners));
          })
          .map((l) => l.id);
        const next = [...new Set([...g.base, ...hits])];
        if (next.join() !== s.selection.join()) s.select(next);
        return;
      }
      case 'shape': {
        let b = p;
        if (e.shiftKey) {
          const w = Math.max(Math.abs(p[0] - g.a[0]), Math.abs(p[1] - g.a[1]));
          b = [g.a[0] + Math.sign(p[0] - g.a[0] || 1) * w, g.a[1] + Math.sign(p[1] - g.a[1] || 1) * w];
        }
        g.b = b;
        setPreview({ kind: 'shape', a: g.a, b, shape: g.shape, color: g.color });
        const mm = (v: number) => pxToMm(Math.abs(v), s.project.canvas.dpi).toFixed(0);
        setHud({ x: sx, y: sy, text: `${mm(b[0] - g.a[0])} × ${mm(b[1] - g.a[1])} mm` });
        return;
      }
      case 'lasso': {
        const last = g.points[g.points.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) * s.ui.zoom >= 2.5) {
          g.points.push(p);
          setPreview({ kind: 'lasso', points: g.points.slice() });
        }
        return;
      }
      case 'tape': {
        g.b = p;
        const dpi = s.project.canvas.dpi;
        setPreview({ kind: 'tape', a: g.a, b: p, widthPx: mmToPx(g.widthMm, dpi), color: g.color });
        setHud({ x: sx, y: sy, text: `${pxToMm(Math.hypot(p[0] - g.a[0], p[1] - g.a[1]), dpi).toFixed(0)} mm` });
        return;
      }
      case 'glue': {
        const layer = s.project.layers.find((l) => l.id === g.layerId);
        if (!layer || layer.kind !== 'glue') return;
        const widthPx = mmToPx(s.ui.glueBrushMm, s.project.canvas.dpi);
        const spacing = Math.max(1.5 / s.ui.zoom, widthPx * 0.08);
        if (Math.hypot(p[0] - g.last[0], p[1] - g.last[1]) < spacing) return;
        g.last = p;
        const lp = mat3Apply(mat3Invert(layerMatrix(layer, null)), p[0], p[1]);
        s.updateLayer(
          g.layerId,
          (l) => {
            const strokes = (l as GlueLayer).strokes;
            strokes[strokes.length - 1]?.points.push(lp);
          },
          { label: 'Glue stroke', coalesce: g.key },
        );
        return;
      }
    }
  };

  const finish = (e: React.PointerEvent<HTMLDivElement> | null) => {
    const g = gesture.current;
    gesture.current = null;
    setActive(null);
    setHud(null);
    setGuides(null);
    if (!g) return;
    const s = st();
    switch (g.kind) {
      case 'move':
        engine.setInteracting(false);
        if (!g.moved && !g.additive && s.selection.length > 1 && !e?.altKey) s.select([g.clickedId]);
        return;
      case 'scale':
      case 'stretch':
      case 'rotate':
      case 'glue':
      case 'pan':
        engine.setInteracting(false);
        return;
      case 'marquee':
        setPreview(null);
        return;
      case 'shape': {
        setPreview(null);
        const p = s.project;
        const l = createShapeLayer(p, g.shape, g.color);
        const w = Math.abs(g.b[0] - g.a[0]);
        const h = Math.abs(g.b[1] - g.a[1]);
        if (w * s.ui.zoom > 8 && h * s.ui.zoom > 8) {
          l.width = Math.round(w);
          l.height = Math.round(h);
          l.transform = { ...l.transform, x: (g.a[0] + g.b[0]) / 2, y: (g.a[1] + g.b[1]) / 2 };
        } else {
          l.transform = { ...l.transform, x: g.a[0], y: g.a[1] };
        }
        s.addLayer(l);
        s.setUi({ tool: 'select', status: `Cut a ${l.name.toLowerCase()} from paper` });
        return;
      }
      case 'lasso': {
        setPreview(null);
        const tol = 1.6 / s.ui.zoom;
        let pts = simplifyClosed(g.points, tol);
        const minArea = Math.pow(12 / s.ui.zoom, 2);
        if (pts.length < 3 || polygonArea(pts) < minArea) {
          s.setUi({ status: 'Draw a bigger closed loop to cut a piece' });
          return;
        }
        const b = cornersBox(pts);
        const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
        pts = pts.map(([x, y]) => [x - cx, y - cy] as Vec2);
        const l = createShapeLayer(s.project, 'polygon', g.color);
        l.name = 'Freehand cut';
        l.points = pts;
        l.width = Math.max(2, Math.round(b.x1 - b.x0));
        l.height = Math.max(2, Math.round(b.y1 - b.y0));
        l.transform = { ...l.transform, x: cx, y: cy, rotation: 0 };
        s.addLayer(l);
        s.setUi({ tool: 'select', status: 'Freehand piece cut — drag it around, or change its paper on the right' });
        return;
      }
      case 'tape': {
        setPreview(null);
        const dpi = s.project.canvas.dpi;
        const len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
        let rot = Math.atan2(g.b[1] - g.a[1], g.b[0] - g.a[0]);
        if (rot > Math.PI / 2) rot -= Math.PI;
        if (rot < -Math.PI / 2) rot += Math.PI;
        const click = len * s.ui.zoom < 8;
        const cx = click ? g.a[0] : (g.a[0] + g.b[0]) / 2;
        const cy = click ? g.a[1] : (g.a[1] + g.b[1]) / 2;
        const l = createTapeLayer(s.project, cx, cy, click ? ((gestureSeq % 7) - 3) * 0.06 : rot);
        l.tape = g.tape;
        l.color = g.color;
        l.widthMm = g.widthMm;
        l.lengthMm = click ? 40 : Math.max(8, pxToMm(len, dpi));
        l.name = `${tapeKindDef(g.tape).name} tape`;
        s.addLayer(l);
        s.setUi({ tool: 'select' });
        return;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wrap.current?.hasPointerCapture(e.pointerId)) wrap.current.releasePointerCapture(e.pointerId);
    finish(e);
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const s = st();
    if (s.ui.tool !== 'select' || (e.target as Element).closest('.vp-ui')) return;
    const p = toCanvas(e);
    const hit = hitTestAll(s.project, p[0], p[1], { tolPx: 3 / s.ui.zoom });
    const l = hit ? s.project.layers.find((x) => x.id === hit) : undefined;
    if (!l) return;
    s.select([l.id]);
    if (l.kind === 'text') {
      s.setUi({ rightTab: 'layers' });
      requestTextFocus();
    } else if (l.kind === 'image') {
      openCuttingMat({ layerId: l.id });
    }
  };

  // ---- right-click menu ----------------------------------------------------------------------
  const closeMenu = useCallback(() => setMenu(null), []);
  const onContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const s = st();
    if (s.ui.dialog || gesture.current || (e.target as Element).closest('.vp-ui')) return;
    const p = toCanvas(e);
    const hit = hitTestAll(s.project, p[0], p[1], { tolPx: 3 / s.ui.zoom, includeLocked: true });
    if (hit && !s.selection.includes(hit)) s.select([hit]);
    if (!hit && s.selection.length) {
      // right-click inside the box of the current selection keeps it
      const inSel = s.selection.some((id) => {
        const l = s.project.layers.find((x) => x.id === id);
        const f = l && l.visible ? layerFrame(s.project, l) : null;
        return !!f && pointInPoly(f.corners, p[0], p[1]);
      });
      if (!inSel) s.select([]);
    }
    const [sx, sy] = screenXY(e);
    const r = wrap.current!.getBoundingClientRect();
    setHoverId(null);
    setMenu({ x: sx, y: sy, at: p, viewW: r.width, viewH: r.height });
  };

  // ---- drag & drop photos ------------------------------------------------------------------
  const hasFiles = (e: React.DragEvent) => [...e.dataTransfer.types].includes('Files');
  const onDragOver = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!dropHint) setDropHint(true);
  };
  const onDragLeave = (e: React.DragEvent) => {
    if (!wrap.current?.contains(e.relatedTarget as Node | null)) setDropHint(false);
  };
  const onDrop = (e: React.DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDropHint(false);
    void importAndCut([...e.dataTransfer.files]);
  };

  // ---- render ------------------------------------------------------------------------------
  const panning = active === 'pan';
  const cls = [
    'viewport',
    `tool-${tool}`,
    spaceDown ? 'is-space' : '',
    panning ? 'is-panning' : '',
    active === 'move' ? 'is-moving' : '',
    tool === 'select' && hoverId && !active ? 'is-over-piece' : '',
  ].join(' ');
  const brush = (tool === 'glue' || active === 'glue') && pointer && !spaceDown ? { at: pointer, radiusPx: mmToPx(glueBrushMm, project.canvas.dpi) / 2 } : null;

  return (
    <div
      className={cls}
      ref={wrap}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => finish(null)}
      onPointerLeave={() => {
        if (!gesture.current) {
          setHoverId(null);
          updatePointer(null);
        }
      }}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      data-testid="viewport"
    >
      <canvas ref={canvas} className="viewport-canvas" />
      <Overlay
        project={project}
        selection={selection}
        hoverId={tool === 'select' && !active ? hoverId : null}
        zoom={zoom}
        panX={panX}
        panY={panY}
        preview={preview}
        brush={brush}
        showCutLines={showCutLines}
        showHandles={tool === 'select' && active !== 'move' && active !== 'marquee'}
        tick={tick}
        guides={guides}
      />
      {hud && (
        <div className="vp-hud" style={{ left: hud.x + 16, top: hud.y + 18 }}>
          {hud.text}
        </div>
      )}
      {project.layers.length === 0 && !project.background.imageAssetId && !active && !menu && <EmptyState />}
      <ViewControls />
      <EngineStatusOverlay />
      {menu && <ContextMenu key={`${menu.x},${menu.y}`} state={menu} onClose={closeMenu} />}
      {dropHint && (
        <div className="vp-drop">
          <div className="vp-drop-card">Drop your photo — then pick what to cut out</div>
        </div>
      )}
    </div>
  );
}

/**
 * Table drawn around the card in the viewport, per UI theme (a render SurfaceKind; the theme's own
 * CSS desk texture is used around the panels). Kraft and construction keep the green cutting mat.
 */
const VIEWPORT_DESK: Record<string, SurfaceKind> = {
  kraft: 'cutting-mat',
  construction: 'cutting-mat',
  newsprint: 'none',
  holiday: 'linen',
  midnight: 'felt',
  corkboard: 'kraft-desk',
};
function viewportDesk(themeId: string): SurfaceKind {
  return VIEWPORT_DESK[themeId] ?? 'cutting-mat';
}

function sameGuides(a: SnapGuide[] | null, b: SnapGuide[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((g, i) => g.axis === b[i].axis && g.at === b[i].at && Math.abs(g.from - b[i].from) < 0.5 && Math.abs(g.to - b[i].to) < 0.5 && g.marks.length === b[i].marks.length && g.marks.every((m, k) => Math.abs(m - b[i].marks[k]) < 0.5));
}

function glueName(id: GlueTypeId): string {
  return getGlueType(id).name;
}
