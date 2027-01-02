/**
 * The card viewport: WebGL canvas (engine) + SVG interaction overlay + tools.
 * OWNER: panels/viewport agent.
 *
 *  - wheel zoom at cursor, middle-drag / Space-drag / pan tool to pan, fit on load & canvas change
 *  - select tool: click / Shift / Ctrl select, marquee, drag to move (Alt = duplicate), handles to
 *    rotate (Shift snaps 15°), scale (corners, uniform) and stretch the width / height (edge chips;
 *    Shift keeps the proportions, Alt stretches about the centre), hover highlight
 *  - layer groups (docs/LAYER_GROUPS.md section 5): a click picks the piece's outermost group, a second click without a drag
 *    (or Alt+click, or a double-click) picks the piece, a marquee picks whole groups (Alt: pieces); a picked group is ONE box
 *    and moves, turns, scales and stretches every unlocked member together (the rules are in ./groupCanvas.ts)
 *  - text / shape / lasso / tape / glue tools
 *  - drag & drop or paste photos -> import + cutting mat
 */
import { heldPicked, heldPressed } from '../../render/heldAbove';
import { glueLaid, STITCH_MARKS } from '../../model/newMarks';
import { VersionLine } from '../version/VersionLine';
import { followPictures, useShownProject, useShownView, viewAsked, viewDrawn, type ShownView } from '../../state/shownView';
import { taskLevel } from '../../model/pieceDefaults';
import { useEngineCanvas } from '../useGpuAgain';
import { isSnipped, openSnowflake } from '../../snowflake/ops';
import { placeByHand } from '../../state/placeByHand';
import { lazy, memo, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useBurn } from '../../burn/session';
import { useSpill } from '../../spill/session';
import { commitRecuts, holdCut, scaleStartOf, type ScaleStart } from './recutEdit';
import { continueLastStep, markHistory, rewindTo, useStore, type AppState, type HistoryMark } from '../../state/store';
import { beginDrag, endDrag } from '../../project/history/coalesce';
import { engine, layerMatrix } from '../../engine/Engine';
import { mat3Apply, mat3Invert } from '../../render/glkit';
import type { ViewState } from '../../render/Renderer';
import type { GlueLayer, GlueTypeId, ID, Layer, PeelMark, Project, ShapeKind, TapeKind, Vec2 } from '../../model/types';
import { getGlueType } from '../../model/glues';
import { inView } from '../../model/candle';
import { BehindNote } from '../candle/CandleControls';
import { createGlueLayer, createShapeLayer, createTapeLayer } from '../../model/factory';
import { CRAFT_DEFAULTS, isPipe, newHandle, newSizeMm, sizeKey } from '../../craftbox/model';
import { isDrawn, placeCraft, type CraftPick } from '../../craftbox/place';
import { settleInto, unsettled, withHandleHoles } from '../../state/handleHoles';
import { prickAt } from './pinTool';
import { isStickable } from '../panels/holdState';
import { setLook } from '../panels/layerOps';
import { effectiveDefault } from '../../state/pieceDefaults';
import { tapeLaid } from '../../glue/tapeSkill';
import { later } from '../../util/later';
import { BlowFx } from '../../glitter/ui/BlowFx';
import { HandsAtWork } from '../../hands/HandsAtWork';
import { SiblingNote } from '../../sibling/SiblingNote';
import { groupIndex, unitFor } from '../../model/groups';
import { clampScale, groupPickedMessage, marqueePick, moveTo, rotateTo, scaleBoundsFor, scaleTo, sideHandlesAllowed, singlePickedGroup, snapshotOf, transformPlan, type ScaleBounds, type Snapshot } from './groupCanvas';
import { mmToPx, pxToMm } from '../../model/units';
import { importPhotos } from '../../project/io';
import { openCuttingMat } from '../ai/actions';
import { Overlay, selectionFrame, Still, type Preview, type OverlayProps } from './Overlay';
import { hitGlue, hitTestAll, layerFrame, layerWorldBox, pointInPoly, polygonArea, simplifyClosed, wrapAngle, cornersBox, boxesOverlap, deg, rad, type Box } from './geometry';
import { cancelSmoothZoom, clampPan, fitKey, glideLanding, registerViewportElement, zoomSmoothBy, zoomToFit } from './viewActions';
import { useWorkSurfaceSync } from './workSurfaceView';
import { primeRenderMode, useRenderModeSync } from './renderModeSync';
import { shapeFromLoop, tellAtEdge } from '../cardShape/ops';
import { OrbitLayer } from './OrbitLayer';
import { useRenderMode } from '../../state/renderMode';
import { isSidewaysWheel, wheelPixels, wheelZoomFactor } from './wheelZoom';
import { installShortcuts } from './shortcuts';
import { EmptyState } from './EmptyState';
import { tapeLaidNote } from '../panels/holdActions';
import { handOnCard } from '../panels/panelPick';
import { tapedSets } from '../../model/tapeHold';
import { onTug, tugs } from '../../state/mode';
import { moveCost, type Stuck } from '../../state/moveCost';
import { foreseeMarks } from '../../render/peelBake';
import { afterPaint } from '../../util/afterPaint';
import { liftedBy } from '../../model/peelMarks';
import { Spot } from './Spot';
import { MoveSign } from './MoveSign';
import { hideSign, showSign, tellMoveCost } from './moveWords';
import { ViewControls } from './ViewControls';
import { PageStrip } from '../pages/PageStrip';
import { DeskLayer } from '../../desk/ui/DeskLayer';
import { DeskBroom } from '../../desk/ui/DeskBroom';
import { DeskPaper } from '../../papermill/ui/DeskPaper';
import { EngineCanvas } from './EngineCanvas';
import { EngineStatusOverlay } from './EngineStatus';
import { cardTargets, pieceTargets, snapMove, type SnapGuide, type SnapTarget } from './snap';
import { edgeGeometry, edgeTravel, formatSizeMm, stretchMulti, stretchSingle, type EdgeGeom, type EdgeIndex, type MultiLayer, type StretchBase } from './stretch';
import type { ContextMenuState } from './ContextMenu';
import { ContextMenu } from './ContextMenuLater';
import { requestTextFocus, tapeKindDef, useToolPrefs } from '../panels/toolPrefs';
import { addLettering, duplicateSelection, nextPaperColor } from '../panels/layerOps';
import { PointSurface } from './PointSurface';
import { DrawSurface } from './DrawSurface';
import { PinchSurface } from './PinchSurface';
import { inHand, plannedHoles, pokeAt } from './holeTool';
import { WritingSketch } from './WritingSketch';
import { pourGlitter } from '../../glitter/actions';
import { GLITTER_INKS } from '../../glitter/model';
import { dwellAmount, dwellEnd, dwellMove, pointsToMm, startDwell, type Dwell } from '../../glitter/pourPath';
import { GLITTER_TEXT } from '../../glitter/text';
import { hasMechanism } from '../../mech/tag';
import { TEST_SWITCHES } from '../../testSwitches';
import './viewport.css';

/** The marks that moving what one has in hand will leave, made ready before the hand moves (render/peelBake.ts). */
let foreseeOff = (): void => {};
/** After the outline and the properties are seen (a drag that begins before that makes its marks itself). */
const foreseeOn = (p: Project, marks: PeelMark[]): void => {
  foreseeOff();
  foreseeOff = afterPaint(() => {
    foreseeOff = afterPaint(() => foreseeMarks(marks, p.peels, p.canvas.widthPx / (p.canvas.dpi / 25.4), p.canvas.heightPx / (p.canvas.dpi / 25.4)));
  });
};

/** The moving parts, only for a card that has some. */
// (pieces that leave and arrive: nothing does before the card is there)
const DeleteFx = later(() => import('../../fx/overlay/DeleteFx').then((m) => m.DeleteFx));
const MechLayer = lazy(() => import('../../mech/ui/MechLayer'));

type Gesture =
  | { kind: 'pan'; sx: number; sy: number; panX: number; panY: number }
  | {
      kind: 'move';
      /** The pieces that move (the unlocked ones of the pick: locked ones stay behind). */
      ids: ID[];
      start: Vec2;
      t0: Map<ID, Snapshot>;
      key: string;
      /** The undo history at pointerdown (Escape rewinds to it). */
      mark: HistoryMark;
      moved: boolean;
      clickedId: ID;
      /** The pick for a click that never became a drag (narrow one level, or Shift removes a group): the click rule of model/groups `unitFor`. */
      up: ID[] | null;
      /** Picked pieces that stay where they are (locked): the status line says so when the drag starts. */
      stayed: number;
      /** Alt-drag copies, but the copy is made when the pointer first moves: Alt+click without a drag is a plain pick. */
      copyPending: boolean;
      sx: number;
      sy: number;
      /** World box of the moved pieces at the start (for snapping). */
      box0: Box | null;
      /** Lines to snap to (card edges/margins/centre + the other pieces), collected at the start. */
      targets: SnapTarget[];
      /** Alt was held when the drag started (Alt-drag duplicates): Alt only disables snapping once released and pressed again. */
      altAtStart: boolean;
      /** Stuck pieces among them: what moving them costs and how far the drag pulls before they come free (DOC-095, -098). */
      stuck: Stuck | null;
      /** The card's peel marks at pointerdown. */
      peels0: Project['peels'];
      /** The pieces have left their place (until then the card is not touched). */
      applied?: boolean;
      /** Last pointer position (re-applied when a modifier key changes mid-drag). */
      last?: { p: Vec2; sx: number; sy: number; shift: boolean; alt: boolean; ctrl: boolean };
    }
  | { kind: 'scale'; ids: ID[]; c: Vec2; start: Vec2; t0: Map<ID, Snapshot>; key: string; mark: HistoryMark; single: boolean; bounds: ScaleBounds; starts: Map<ID, ScaleStart>; changed?: boolean; stuck: Stuck | null; peels0: Project['peels']; layers0: Project['layers'] }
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
      /** The scale and cut scale of each piece at pointerdown (the re-cut at release, recutEdit.ts). */
      starts: Map<ID, ScaleStart>;
      changed?: boolean;
      stuck: Stuck | null;
      peels0: Project['peels'];
      layers0: Project['layers'];
      /** Last pointer position (re-applied when Shift / Alt change mid-drag). */
      last?: { p: Vec2; sx: number; sy: number; shift: boolean; alt: boolean };
    }
  | { kind: 'rotate'; ids: ID[]; c: Vec2; a0: number; t0: Map<ID, Snapshot>; key: string; mark: HistoryMark; single: boolean; stuck: Stuck | null; peels0: Project['peels']; layers0: Project['layers'] }
  | { kind: 'marquee'; a: Vec2; b: Vec2; base: ID[] }
  | { kind: 'shape'; a: Vec2; b: Vec2; shape: ShapeKind; color: string }
  | { kind: 'lasso'; points: Vec2[]; color: string }
  | { kind: 'tape'; a: Vec2; b: Vec2; tape: TapeKind; color: string; widthMm: number }
  | { kind: 'glue'; layerId: ID; key: string; last: Vec2 }
  /** The craft box: the line being drawn for yarn or cotton wool. */
  | { kind: 'craft'; points: Vec2[]; pick: CraftPick; widthPx: number }
  /** Holes: a click, or the line of a row. */
  | { kind: 'hole'; points: Vec2[] }
  /** The glitter pour: the drag in canvas px, how long the pointer rested (holding still pours more), the colour and stream width for the preview. */
  | { kind: 'pour'; points: Vec2[]; dwell: Dwell; color: string; widthPx: number };

/** The match and the fire are loaded when one is first held. */
const BurnLayer = lazy(() => import('../../burn/BurnLayer'));
const SpillLayer = lazy(() => import('../../spill/SpillLayer'));

let gestureSeq = 0;
let demoLoaded = false;

const st = (): AppState => useStore.getState();

/** Everything a move gesture needs about the pieces it moves (read from the committed project). */
function prepareMove(sel: readonly ID[]): { ids: ID[]; t0: Map<ID, Snapshot>; box0: Box | null; targets: SnapTarget[]; stayed: number } {
  const proj = st().project;
  const gi = groupIndex(proj);
  const plan = transformPlan(proj, sel);
  const moving = new Set(plan.ids);
  const layers = proj.layers.filter((l) => moving.has(l.id));
  // world boxes of what is visible (rotated pieces: of their cut outlines, not the turned frame); a hidden piece rides along unmeasured
  const corners = layers.flatMap((l) => {
    const b = gi.visible(l) ? layerWorldBox(proj, l) : null;
    return b ? ([[b.x0, b.y0], [b.x1, b.y1]] as Vec2[]) : [];
  });
  // snap targets: the card's edges, margins and centre lines + the boxes of the other pieces (not those tape brings along)
  const tied = new Set(tapedSets(proj).flatMap((s) => (s.pieces.some((p) => moving.has(p.id)) ? [...s.pieces, ...s.tapes].map((l) => l.id) : [])));
  const others = proj.layers
    .filter((l) => gi.visible(l) && !moving.has(l.id) && !tied.has(l.id) && l.kind !== 'glue')
    .map((l) => layerWorldBox(proj, l))
    .filter((b): b is NonNullable<typeof b> => !!b);
  const targets = [...cardTargets(proj.canvas.widthPx, proj.canvas.heightPx, mmToPx(SNAP_MARGIN_MM, proj.canvas.dpi)), ...pieceTargets(others)];
  return { ids: plan.ids, t0: new Map(layers.map((l) => [l.id, snapshotOf(l)])), box0: corners.length ? cornersBox(corners) : null, targets, stayed: plan.stayed };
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

/**
 * The layers over (and under) the picture that take nothing from the card view: each follows the card, the tool and the view by itself.
 * React passes them by when the card view is drawn, and that is at every step of a drag, for the outline and the figures beside it.
 */
const LayersOnCard = memo(function LayersOnCard() {
  return (
    <>
      <DeskLayer />
      <DeleteFx />
      <BlowFx />
      <SiblingNote />
    </>
  );
});
const Surfaces = memo(function Surfaces() {
  return (
    <>
      <WritingSketch />
      <DrawSurface />
      <PointSurface />
      <PinchSurface />
      <HandsAtWork />
    </>
  );
});
const Corners = memo(function Corners() {
  return (
    <>
      <PageStrip />
      <ViewControls />
      <VersionLine />
      <BehindNote />
      <DeskBroom />
      <DeskPaper />
    </>
  );
});

/** The outlines and handles, on the picture that is on the screen (state/shownView.ts). */
function ShownOverlay(p: Omit<OverlayProps, keyof ShownView | 'project'>) {
  return <Overlay {...p} project={useShownProject()} {...useShownView()} />;
}

export function Viewport() {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewWidth = useCallback(() => wrap.current?.clientWidth ?? 0, []), viewHeight = useCallback(() => wrap.current?.clientHeight ?? 0, []);
  const project = useStore((s) => s.project);
  const matchOut = useBurn((s) => s.on);
  const mugOut = useSpill((s) => s.on);
  const selection = useStore((s) => s.selection);
  const zoom = useStore((s) => s.ui.zoom);
  const panX = useStore((s) => s.ui.panX);
  const panY = useStore((s) => s.ui.panY);
  const tool = useStore((s) => s.ui.tool);
  const showCutLines = useStore((s) => s.ui.showCutLines);
  const glueBrushMm = useStore((s) => s.ui.glueBrushMm);
  const glitterStep = useToolPrefs((s) => s.glitterStep);
  const glitterStreamMm = useToolPrefs((s) => s.glitterStreamMm);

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
  /** The undo step the gesture edits is held open from pointer down to release (project/history/coalesce.ts). */
  const dragToken = useRef(0);
  // the canvas taken away in the middle of a drag (the layout switches): no pointer up comes, so the held step ends here
  useEffect(() => () => endDrag(dragToken.current), []);
  const spaceRef = useRef(false);
  const pointerRef = useRef<Vec2 | null>(null);
  const updatePointer = (p: Vec2 | null) => {
    if (p === pointerRef.current) return;
    pointerRef.current = p;
    setPointer(p);
  };

  // ---- engine ------------------------------------------------------------------------------
  // (another canvas element when the graphics card was restarted and the old one stays dead)
  const canvasNo = useEngineCanvas(engine, canvas);
  useEffect(() => {
    primeRenderMode();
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
    if (TEST_SWITCHES) {
      w.__store = useStore;
      w.__engine = engine;
      w.__toolPrefs = useToolPrefs;
    }
    if (TEST_SWITCHES && params.get('demo') === '1' && !demoLoaded) {
      demoLoaded = true;
      const demoStyle = params.get('style') ?? undefined;
      const demoFixed = params.get('ids') === 'fixed';
      void import('../panels/demo').then((m) => m.loadDemoProject(demoStyle, { fixedIds: demoFixed, always: true })).catch((e) => console.error('demo card failed to load', e));
    }
    return () => {
      ro.disconnect();
      off();
      cancelAnimationFrame(raf);
      registerViewportElement(null);
    };
  }, []);

  useEffect(() => {
    engine.setProject(project);
    viewAsked();
  }, [project]);
  // (render/heldAbove.ts, a trial: what lies above a picked piece is made while the hand rests)
  useEffect(() => heldPicked(selection), [selection]);
  useEffect(() => {
    engine.setView({ zoom, panX, panY });
    viewAsked();
  }, [zoom, panX, panY]);
  useEffect(() => {
    engine.drawing = viewDrawn;
    const off = followPictures(() => engine.canDraw());
    return () => {
      engine.drawing = null;
      off();
    };
  }, []);
  useEffect(() => {
    engine.landing = glideLanding;
    return () => void (engine.landing = null);
  }, []);
  // Render view on / off (session UI state): only what the viewport draws changes. Fit (fitKey / zoomToFit below)
  // stays on the full project, so toggling never refits: zoom and pan are kept and the card does not move.
  const renderOn = useStore((s) => s.ui.renderOn);
  useEffect(() => engine.setRenderOn(renderOn), [renderOn]);
  const behindView = useStore((s) => s.ui.behindView);
  useEffect(() => engine.setBehindView(behindView), [behindView]);
  const byLamp = useStore((s) => s.ui.byLamp);
  useEffect(() => engine.setByLamp(byLamp), [byLamp]);
  // which renderer draws, and the tilted view of the 3D ones (session / per-browser state, never the card)
  useRenderModeSync();
  // the cutting mat on its table around the card follows the card size and the UI look (render-desk reads
  // ViewState.workSurface; one hook, ui/viewport/workSurfaceView.ts)
  useWorkSurfaceSync();

  // Fit the card when a project is loaded / created or the card size changes, and (UI-L6) the print when the
  // capture starts or stops presenting one (instant photo, its frame format)
  const fitOn = useStore((s) => fitKey(s.project));
  const fitted = useRef('');
  useEffect(() => {
    const key = `${project.id} ${fitOn}`, held = gesture.current?.kind;
    if (key === fitted.current || held === 'move' || held === 'rotate' || held === 'scale' || held === 'stretch') return;
    fitted.current = key;
    zoomToFit();
  }, [project.id, fitOn, active]);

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
        st().setUi(clampPan(u.panX - dx, u.panY, u.zoom));
        return;
      }
      zoomSmoothBy(wheelZoomFactor(dy, e.ctrlKey), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /** Forgets a shape, cut, strip or pour that is only half drawn. */
  const dropDrawing = (): boolean => {
    const k = gesture.current?.kind;
    if (k !== 'shape' && k !== 'lasso' && k !== 'tape' && k !== 'marquee' && k !== 'pour' && k !== 'craft' && k !== 'hole') return false;
    gesture.current = null;
    setPreview(null);
    setActive(null);
    setHud(null);
    return true;
  };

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
            endDrag(dragToken.current);
            engine.setInteracting(false);
            setActive(null);
            setHud(null);
            setGuides(null);
            hideSign();
            return true;
          }
          return dropDrawing();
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
    hideSign();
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
    // a gesture that edits the card as the pointer moves (it has a key) is ONE undo step, however long the pointer rests on
    // the way: the step stays open until release (`release`), the re-cut at release included
    if ('key' in g) dragToken.current = beginDrag(g.key);
    gesture.current = g;
    setActive(g.kind);
  };

  const startTransform = (handle: string, p: Vec2) => {
    const s = st();
    const frame = selectionFrame(s.project, s.selection);
    if (!frame) return;
    // every effectively unlocked picked piece moves, hidden ones too (they ride along); locked ones stay behind (amendments G3, G4)
    const plan = transformPlan(s.project, s.selection);
    const moving = new Set(plan.ids);
    const layers = s.project.layers.filter((l) => moving.has(l.id));
    if (!layers.length) {
      if (plan.refusal) s.setUi({ status: plan.refusal });
      return;
    }
    if (plan.message) s.setUi({ status: plan.message });
    const single = layers.length === 1 && s.selection.length === 1;
    const t0 = new Map(layers.map((l) => [l.id, snapshotOf(l)]));
    const key = `xf:${++gestureSeq}`;
    const c: Vec2 = single ? frame.origin : frame.center;
    const edge = /^edge([0-3])$/.exec(handle);
    if (edge) {
      // an edge chip: only the width or only the height changes (stretch.ts); on a picked group only when every piece is turned
      // by a multiple of 90 degrees (the stretch is exact there), as the overlay draws it
      const geom = frame.canScale && sideHandlesAllowed(s.project, s.selection) ? edgeGeometry(frame.corners, Number(edge[1]) as EdgeIndex) : null;
      if (!geom) return;
      const sl: MultiLayer[] = layers.map((l) => {
        const t = t0.get(l.id)!;
        const base: StretchBase = { x: t.x, y: t.y, rotation: t.rotation, scale: t.scale, aspect: t.aspect };
        return { id: l.id, kind: l.kind === 'tape' ? 'tape' : l.kind === 'glue' ? 'glue' : 'piece', base, lengthMm: t.lengthMm, widthMm: t.widthMm };
      });
      engine.setInteracting(true, layers.map((l) => l.id));
      const stuck = moveCost(s.project, layers.map((l) => l.id));
      if (stuck) showSign({ cost: stuck.cost, resize: single ? 'inside' : undefined });
      begin({ kind: 'stretch', layers: sl, geom, start: p, key, mark: markHistory(), single, starts: new Map(layers.map((l) => [l.id, scaleStartOf(l)])), stuck, peels0: s.project.peels, layers0: s.project.layers });
      return;
    }
    const mark = markHistory();
    engine.setInteracting(true, layers.map((l) => l.id));
    if (handle === 'rotate') {
      const stuck = moveCost(s.project, layers.map((l) => l.id));
      if (stuck) showSign({ cost: stuck.cost });
      begin({ kind: 'rotate', ids: layers.map((l) => l.id), c, a0: Math.atan2(p[1] - c[1], p[0] - c[0]), t0, key, mark, single, stuck, peels0: s.project.peels, layers0: s.project.layers });
    }
    else {
      const stuck = moveCost(s.project, layers.map((l) => l.id));
      if (stuck) showSign({ cost: stuck.cost, resize: single ? 'inside' : undefined });
      begin({ kind: 'scale', ids: layers.map((l) => l.id), c, start: p, t0, key, mark, single, bounds: scaleBoundsFor(layers, t0), starts: new Map(layers.map((l) => [l.id, scaleStartOf(l)])), stuck, peels0: s.project.peels, layers0: s.project.layers });
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    const target = e.target as Element;
    if (target.closest('.vp-ui')) return; // floating controls (zoom bar, empty-state card, context menu)
    const s = st();
    if (s.ui.dialog) return;
    handOnCard();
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
        const gi = groupIndex(s.project);
        let hit = hitTestAll(s.project, p[0], p[1], { tolPx });
        if (!hit) {
          // inside the frame of a picked piece (e.g. between letters) still grabs it. Only a piece's OWN frame does: the empty
          // card inside a group's box does not (it deselects or starts a marquee), the union box is for the handles (amendment G6)
          for (const id of s.selection) {
            const l = s.project.layers.find((x) => x.id === id);
            const f = l && gi.visible(l) && !gi.locked(l) ? layerFrame(s.project, l) : null;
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
        // the click rule (model/groups `unitFor`): a click picks the piece's outermost group (the piece itself on a flat card); a
        // click without a drag on a piece of the picked group narrows one level (at pointer-up, so a drag still moves the whole
        // group); Alt picks just the piece; Shift adds a group, or removes it at pointer-up; Ctrl adds or removes a group at once
        // (Ctrl+Shift: one piece). Alt-drag copies what is picked.
        const ctrl = e.ctrlKey || e.metaKey;
        const picked0 = s.selection;
        let sel = picked0;
        let up: ID[] | null = null;
        if (ctrl) {
          const pk = unitFor(s.project, hit, picked0, { shift: true, alt: e.shiftKey });
          if (pk.pieces.length && pk.pieces.every((x) => picked0.includes(x))) {
            s.select(pk.up ?? picked0);
            return;
          }
          sel = pk.down;
        } else {
          const pk = unitFor(s.project, hit, picked0, { shift: e.shiftKey, alt: e.altKey });
          sel = pk.down;
          up = pk.up;
        }
        if (sel !== picked0) s.select(sel);
        // a click that picks exactly one whole group says how to get to a piece inside it
        const gid = singlePickedGroup(s.project, sel);
        if (gid !== null && sel !== picked0) s.setUi({ status: groupPickedMessage(gi.group(gid)!.name) });
        const key = `move:${++gestureSeq}`;
        const mark = markHistory();
        const prep = prepareMove(sel);
        if (!prep.ids.length) {
          if (up) s.select(up);
          return;
        }
        const marks: PeelMark[] = [];
        const stuck = e.altKey ? null : moveCost(s.project, prep.ids, Date.now(), marks);
        foreseeOn(s.project, marks);
        if (stuck) showSign({ cost: stuck.cost, touch: e.pointerType === 'touch' });
        else hideSign();
        begin({
          kind: 'move',
          stuck,
          peels0: s.project.peels,
          ids: prep.ids,
          start: p,
          t0: prep.t0,
          key,
          mark,
          moved: false,
          clickedId: hit,
          up,
          stayed: prep.stayed,
          copyPending: e.altKey,
          sx,
          sy,
          box0: prep.box0,
          targets: prep.targets,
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
      case 'craft': {
        const pick = craftPick();
        if (!isDrawn(pick.craft) || (pick.craft === 'thread' && pick.word?.trim()) || (pick.craft === 'pins' && useToolPrefs.getState().pinWord.trim())) {
          stickCraft(pick, [p]);
          return;
        }
        const widthPx = mmToPx(pick.craft === 'cotton' ? pick.sizeMm * 0.6 : pick.sizeMm, s.project.canvas.dpi);
        begin({ kind: 'craft', points: [p], pick, widthPx });
        setPreview({ kind: 'pour', points: [p], widthPx, color: pick.color });
        return;
      }
      case 'hole':
        begin({ kind: 'hole', points: [p] });
        showHoles([p]);
        return;
      case 'glitter': {
        // the open step decides what a drag does; the tool never moves to another step by itself (docs/GLITTER.md 1.7)
        const prefs = useToolPrefs.getState();
        if (prefs.glitterStep === 'glue') startGlue(p, 'pva');
        else if (prefs.glitterStep === 'pour') startPour(p, sx, sy);
        else s.setUi({ status: GLITTER_TEXT.blowStepHint });
        return;
      }
    }
  };

  const showHoles = (points: Vec2[]) => {
    const { mm, away } = inHand(), dpi = st().project.canvas.dpi;
    setPreview(away ? null : { kind: 'holes', points: plannedHoles(points, dpi), radiusPx: mmToPx(mm, dpi) / 2 });
  };

  /** What the craft box tool has in hand. */
  const craftPick = (): CraftPick => {
    const t = useToolPrefs.getState();
    const d = CRAFT_DEFAULTS[t.craftKind];
    return { craft: t.craftKind, sizeMm: t.craftSizes[sizeKey(t.craftKind, t.craftYarn)] ?? newSizeMm(t.craftKind, t.craftYarn), color: t.craftColors[t.craftKind] ?? d.color, yarn: t.craftYarn, pom: t.craftPom, trims: st().project.background.overEdge !== 'out', stitch: t.craftStitch, word: t.craftWord, pieces: t.goldPieces, card: { w: st().project.canvas.widthPx, h: st().project.canvas.heightPx, pxPerMm: st().project.canvas.dpi / 25.4 } };
  };

  /** A click with the needle on a piece: it is sewn on (the same holding method as "Stuck down with"). */
  const sewPieceAt = (p: Vec2, pick: CraftPick) => {
    const s = st();
    const hit = hitTestAll(s.project, p[0], p[1], { tolPx: 3 / s.ui.zoom });
    const l = s.project.layers.find((x) => x.id === hit);
    if (!l || !isStickable(l)) {
      s.setUi({ status: 'Drag to sew a line, or click a piece to sew it on' });
      return;
    }
    // (thread of the piece's own colour would not be seen: cream then)
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const fill = l.kind === 'shape' && l.fill.kind !== 'image' && 'color' in l.fill ? l.fill.color : null;
    const same = fill && Math.hypot(...rgb(fill).map((v, i) => v - rgb(pick.color)[i])) < 90;
    setLook([l.id], 'glue', { type: 'stitched', ...STITCH_MARKS, thread: same ? (rgb(pick.color).reduce((a, v) => a + v, 0) > 500 ? '#b3262c' : '#ece8de') : pick.color, stitch: pick.stitch });
    s.select([l.id]);
    s.setUi({ status: 'Sewn on: held at the stitches' });
  };

  /** Sticks a craft box thing on the card; the tool stays in hand for the next one. */
  const stickCraft = (pick: CraftPick, points: Vec2[]) => {
    const s = st();
    if (pick.craft === 'pins') {
      prickAt(points, s.ui.zoom);
      setPreview(null);
      return;
    }
    const l = placeCraft(pick, points, 10 / s.ui.zoom);
    if (l && isPipe(l.yarn) && useToolPrefs.getState().craftHandle) l.handle = newHandle(s.project, l);
    if (!l) {
      setPreview(null);
      // a click with the needle on a piece sews that piece on
      if (pick.craft === 'thread') void sewPieceAt(points[0], pick);
      else s.setUi({ status: 'Drag to lay the yarn along a line' });
      return;
    }
    // what was drawn or clicked stays on screen until the first build of the thing is there to take over
    const widthPx = mmToPx(pick.craft === 'cotton' ? pick.sizeMm * 0.6 : pick.sizeMm, s.project.canvas.dpi);
    const held: Preview = { kind: 'pour', points: isDrawn(pick.craft) ? points.slice() : [points[0]], widthPx, color: pick.color };
    setPreview(held);
    const release = () => {
      off();
      requestAnimationFrame(() => requestAnimationFrame(() => setPreview((now) => (now === held ? null : now))));
    };
    const off = engine.builder.onBuilt((id) => void (id === l.id && release()));
    s.addLayer(l);
    void engine.builder.ensure(st().project, l).then(release);
    s.setUi({ status: l.kind === 'craft' && l.handle ? 'A handle: it goes down through a hole at each end' : pick.craft === 'thread' ? (l.kind === 'craft' && l.word ? 'Sewn' : 'Sewn. Click a piece to sew it on') : pick.craft === 'gold' ? 'Mended with gold' : `Glued on: ${l.name.toLowerCase()}` });
  };

  /** A drag in the Pour step: the stream follows the pointer; the pour itself is made when the pointer is released. */
  const startPour = (p: Vec2, sx: number, sy: number) => {
    const s = st();
    const prefs = useToolPrefs.getState();
    if (prefs.glitterBusy) {
      s.setUi({ status: GLITTER_TEXT.busyWait });
      return;
    }
    const color = (GLITTER_INKS.find((i) => i.id === prefs.glitterInk) ?? GLITTER_INKS[0]).hex;
    const widthPx = mmToPx(prefs.glitterStreamMm, s.project.canvas.dpi);
    begin({ kind: 'pour', points: [p], dwell: startDwell(sx, sy, performance.now()), color, widthPx });
    setPreview({ kind: 'pour', points: [p], widthPx, color });
  };

  /** `glueType`: the glue the smear is painted with (default: the glue tool's pick). The glitter tool paints with white glue. */
  const startGlue = (p: Vec2, glueType?: GlueTypeId) => {
    const s = st();
    const prefs = useToolPrefs.getState();
    const glue = glueType ?? prefs.glueType;
    const widthMm = s.ui.glueBrushMm;
    const key = `glue:${++gestureSeq}`;
    const cur = s.selection.length === 1 ? s.project.layers.find((l) => l.id === s.selection[0]) : undefined;
    engine.setInteracting(true);
    const gi = groupIndex(s.project);
    // (a picked glitter layer is never a glue layer, so a smear never joins it)
    // hot glue is one liquid: a bead that starts on or next to an older hot-glue smear joins that layer (even when it is
    // not the selected one), so the two melt into one mass instead of lying on top of each other as separate layers
    let target = cur && cur.kind === 'glue' && !cur.sibling && !gi.locked(cur) && gi.visible(cur) && cur.glue === glue ? cur : undefined;
    if (!target && glue === 'hot-glue') {
      const tol = mmToPx(widthMm * 3, s.project.canvas.dpi);
      for (let i = s.project.layers.length - 1; i >= 0; i--) {
        const l = s.project.layers[i];
        if (l.kind === 'glue' && !l.sibling && l.glue === glue && !gi.locked(l) && gi.visible(l) && hitGlue(s.project, l as GlueLayer, p[0], p[1], tol)) { target = l; break; }
      }
    }
    if (target) {
      const lp = mat3Apply(mat3Invert(layerMatrix(target, null)), p[0], p[1]);
      const tid = target.id;
      begin({ kind: 'glue', layerId: tid, key, last: p });
      s.updateLayer(tid, (l) => void (l as GlueLayer).strokes.push({ points: [lp], widthMm }), { label: 'Glue stroke', coalesce: key });
      if (s.selection.length !== 1 || s.selection[0] !== tid) s.select([tid]);
      return;
    }
    const l = createGlueLayer(s.project);
    l.glue = glue;
    l.name = `${glueName(glue)} smear`;
    // the hand that squeezes it is kept with the layer, so a later change of the default skill leaves this glue alone
    l.laid = glueLaid(glue, taskLevel(s.project, 'gluing'));
    const lp = mat3Apply(mat3Invert(layerMatrix(l, null)), p[0], p[1]);
    l.strokes = [{ points: [lp], widthMm }];
    begin({ kind: 'glue', layerId: l.id, key, last: p });
    s.updateProject((d) => void d.layers.push(l as never), { label: 'Glue smear', coalesce: key });
    s.select([l.id]);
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
    // (snapped back to where it was: the card is not touched, so the first real step is the one that peels the piece off)
    if (!g.applied && Math.abs(dx) <= 0.5 && Math.abs(dy) <= 0.5) return;
    g.applied = true;
    const before = tugs();
    // (found in the card as it is, not the draft: only the moved layers are drafted, not every layer of a crowded card)
    const ls = st().project.layers;
    s.updateProject(
      (d) => {
        for (let i = 0; i < ls.length; i++) {
          const t = g.t0.get(ls[i].id);
          if (t) moveTo(d.layers[i], t, dx, dy);
        }
      },
      { label: 'Move', coalesce: g.key },
    );
    if (tugs() !== before) {
      // refused (tape, or a stuck piece that may not move): nothing went anywhere, so no distance and no guide lines
      setGuides(null);
      setHud(null);
      return;
    }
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
    g.changed = true;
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
            holdCut(l as Layer, g.starts.get(l.id)); // the edges stay as cut until release (CUT-084)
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

  // Holding still while pouring pours more: say so beside the pointer once it has rested a moment, with the Amount it reaches
  useEffect(() => {
    if (active !== 'pour') return;
    const id = window.setInterval(() => {
      const g = gesture.current;
      if (g?.kind !== 'pour') return;
      const base = useToolPrefs.getState().glitterAmount;
      const now = dwellAmount(base, dwellEnd(g.dwell, performance.now()));
      setHud(now > base + 0.05 ? { x: g.dwell.x, y: g.dwell.y, text: GLITTER_TEXT.pouringMore(now) } : null);
    }, 150);
    return () => window.clearInterval(id);
  }, [active]);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = st();
    const p = toCanvas(e);
    const g = gesture.current;
    const [sx, sy] = screenXY(e);
    const overUi = !!(e.target as Element).closest('.vp-ui');
    const ringStep = s.ui.tool === 'glitter' && useToolPrefs.getState().glitterStep !== 'blow';
    if (((s.ui.tool === 'glue' || s.ui.tool === 'hole' || ringStep) && !overUi) || g?.kind === 'glue' || g?.kind === 'pour') updatePointer(p);
    else if (pointerRef.current) updatePointer(null);
    if (!g) {
      if (s.ui.tool === 'select' && !spaceRef.current && !overUi && !menu) {
        const h = hitTestAll(s.project, p[0], p[1], { tolPx: 3 / s.ui.zoom });
        setHoverId((prev) => (prev === h ? prev : h));
        const handle = handleOf(e.target);
        if (handle) hoverSign(s.selection[0] ?? null, handle);
        else hoverSign(h);
      } else hideSign();
      return;
    }
    switch (g.kind) {
      case 'pan':
        s.setUi(clampPan(g.panX + sx - g.sx, g.panY + sy - g.sy, s.ui.zoom));
        return;
      case 'move': {
        if (g.stuck) showSign({ cost: g.stuck.cost, touch: e.pointerType === 'touch' });
        if (!g.moved) {
          // a stuck piece takes a slightly firmer pull, so nothing tears by a slip of the hand (DOC-095)
          if (Math.hypot(sx - g.sx, sy - g.sy) < Math.max(3, g.stuck?.pullPx ?? 0)) return;
          g.moved = true;
          engine.setInteracting(true, g.ids);
          if (g.copyPending) {
            // Alt-drag copies what is picked (a picked group as a group); the copy and the drag that follows are one undo step
            g.copyPending = false;
            if (duplicateSelection(0).length) continueLastStep('Copy by dragging', g.key);
            const prep = prepareMove(st().selection);
            g.ids = prep.ids;
            g.t0 = prep.t0;
            g.box0 = prep.box0;
            g.targets = prep.targets;
            g.stayed = prep.stayed;
            g.stuck = null; // (a copy is in the hand: nothing comes off)
            hideSign();
            engine.setInteracting(true, g.ids);
          }
          if (g.stayed) s.setUi({ status: transformPlan(st().project, st().selection).message ?? '' });
          // (the held piece trial: what lies above it is made now, at the first move, before the piece leaves its place, unless it was made at the press: a small card, Renderer.heldSoon)
          heldPressed(g.ids);
        }
        applyMove(g, { p, sx, sy, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });
        return;
      }
      case 'scale': {
        const d0 = Math.hypot(g.start[0] - g.c[0], g.start[1] - g.c[1]);
        const d1 = Math.hypot(p[0] - g.c[0], p[1] - g.c[1]);
        // one factor for every piece, clamped once against the most restrictive one so the shape of a group holds
        const f = clampScale(d0 > 1e-3 ? d1 / d0 : 1, g.bounds);
        let shown = f;
        g.changed = true;
        s.updateProject(
          (d) => {
            for (const l of d.layers) {
              const t = g.t0.get(l.id);
              if (!t) continue;
              const now = scaleTo(l, t, g.c, f, g.single);
              holdCut(l as Layer, g.starts.get(l.id)); // the edges stay as cut until release (CUT-084)
              if (g.single && l.kind !== 'tape' && l.kind !== 'glue') shown = now;
            }
          },
          { label: 'Scale', coalesce: g.key },
        );
        setHud({ x: sx, y: sy, text: `${Math.round(shown * 100)}%` });
        resizeSign(g);
        return;
      }
      case 'stretch':
        applyStretch(g, { p, sx, sy, shift: e.shiftKey, alt: e.altKey });
        resizeSign(g);
        return;
      case 'rotate': {
        const a = wrapAngle(Math.atan2(p[1] - g.c[1], p[0] - g.c[0]) - g.a0);
        const snap = e.shiftKey ? rad(15) : null;
        let shown = a;
        s.updateProject(
          (d) => {
            for (const l of d.layers) {
              const t = g.t0.get(l.id);
              if (!t) continue;
              shown = rotateTo(l, t, g.c, a, g.single, snap);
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
        // the pieces the box touches (hidden and locked ones cannot be touched); a touched piece picks its whole group, with Alt
        // held just the piece (model of the rule: groupCanvas `marqueePick`)
        const gi = groupIndex(s.project);
        const touched = s.project.layers
          .filter((l) => {
            if (!gi.visible(l) || gi.locked(l) || !inView(l, s.ui.behindView)) return false;
            const f = layerFrame(s.project, l);
            return !!f && boxesOverlap(box, cornersBox(f.corners));
          })
          .map((l) => l.id);
        const next = marqueePick(s.project, touched, g.base, e.altKey);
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
      case 'pour': {
        g.dwell = dwellMove(g.dwell, sx, sy, performance.now());
        const last = g.points[g.points.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) * s.ui.zoom >= 2.5) {
          g.points.push(p);
          setPreview({ kind: 'pour', points: g.points.slice(), widthPx: g.widthPx, color: g.color });
        }
        return;
      }
      case 'craft': {
        const last = g.points[g.points.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) * s.ui.zoom >= 4) {
          g.points.push(p);
          setPreview({ kind: 'pour', points: g.points.slice(), widthPx: g.widthPx, color: g.pick.color });
        }
        return;
      }
      case 'hole': {
        const last = g.points[g.points.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) * s.ui.zoom < 3) return;
        g.points.push(p);
        // (Shift: a straight row)
        if (e.shiftKey) g.points = [g.points[0], p];
        showHoles(g.points);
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
        // (one press is one undo step, however long the hand rests before it moves on: the drag holds its step, see begin)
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
        // a click that never became a drag: narrow the pick one level (a click on a piece of the picked group picks the piece),
        // or Shift takes a whole group out of it
        if (!g.moved && g.up && e) s.select(g.up);
        else if (g.moved) tellAtEdge();
        // (a mouse stays over the picked piece: the sign stays with it; a finger has gone)
        if (!g.moved && e && e.pointerType === 'mouse') hoverSign(g.clickedId);
        else hideSign();
        return;
      case 'scale':
      case 'stretch':
        engine.setInteracting(false);
        // the re-cut: a resize that crossed the +-13 % band is cut again once, in the drag's own undo step (CUT-083, CUT-084)
        if (g.changed) commitRecuts(g.starts, g.key, g.kind === 'scale' ? 'Scale' : 'Stretch');
        hideSign();
        return;
      case 'rotate':
        hideSign();
        engine.setInteracting(false);
        return;
      case 'glue':
      case 'pan':
        engine.setInteracting(false);
        return;
      case 'marquee':
        setPreview(null);
        return;
      case 'craft':
        setPreview(null);
        if (e) stickCraft(g.pick, g.points);
        return;
      case 'hole':
        setPreview(null);
        if (e) pokeAt(g.points, s.ui.zoom);
        return;
      case 'pour': {
        setPreview(null);
        // a released drag is the pour (one undo step when it ends); a cancelled one (pointer lost) is not
        if (!e) return;
        const amount = dwellAmount(useToolPrefs.getState().glitterAmount, dwellEnd(g.dwell, performance.now()));
        void pourGlitter({ path: pointsToMm(g.points, s.project.canvas.dpi), amount });
        return;
      }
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
        s.addLayer(placeByHand(l, p));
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
        const { lassoCut, windowTissue } = useToolPrefs.getState();
        if (lassoCut === 'card') return void shapeFromLoop(pts);
        const b = cornersBox(pts);
        const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
        pts = pts.map(([x, y]) => [x - cx, y - cy] as Vec2);
        const l = createShapeLayer(s.project, 'polygon', g.color);
        l.name = 'Freehand cut';
        l.points = pts;
        l.width = Math.max(2, Math.round(b.x1 - b.x0));
        l.height = Math.max(2, Math.round(b.y1 - b.y0));
        l.transform = { ...l.transform, x: cx, y: cy, rotation: 0 };

        if (lassoCut === 'window') {
          // (a hole is where it was drawn: nothing is laid down by hand)
          l.name = 'Window';
          l.window = { v: 1, tissue: windowTissue };
          s.addLayer(l);
          s.setUi({ tool: 'select', status: 'A window in the card. Light the candle (Render tab, Lights) to see it shine.' });
          return;
        }
        s.addLayer(placeByHand(l, s.project));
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
        // how well it is laid and torn is the skill at this moment, read once and kept with the strip (GLU-135)
        l.laid = tapeLaid(taskLevel(s.project, 'taping'));
        s.addLayer(l);
        s.setUi({ tool: 'select', status: tapeLaidNote(st().project, st().project.layers.find((x) => x.id === l.id) ?? l) });
        return;
      }
    }
  };

  // Another renderer, or the tilted view over the card, in the middle of a drag: a moved piece stays where it is by then, half a drawing goes.
  // a refused move gives one small tug: the outline of what was pulled jerks and settles back (viewport.css .vp-tug). A
  // drag keeps asking, so the class stays until the asking stops and the outline does not shake for as long as you pull
  useEffect(() => {
    let timer = 0;
    const off = onTug(() => {
      const el = wrap.current;
      if (!el) return;
      el.classList.add('vp-tug');
      window.clearTimeout(timer);
      timer = window.setTimeout(() => el.classList.remove('vp-tug'), 420);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, []);
  /** The gesture ends (`e` null: cancelled): its last edits (the re-cut) still go into its undo step, then the step closes. */
  const release = (e: React.PointerEvent<HTMLDivElement> | null) => {
    const g = gesture.current;
    try {
      finish(e);
      // (a pipe cleaner handle that was moved goes down into its holes, in the step of the drag)
      if (g && 'key' in g && unsettled(st().project)) st().updateProject((d) => settleInto(d, withHandleHoles(null, st().project)), { label: 'Move', coalesce: g.key });
    } finally {
      endDrag(dragToken.current);
    }
    // what it cost, said once it is over (DOC-099, -103)
    if (g?.kind === 'move' && g.applied) tellMoveCost(g.peels0, g.stuck?.cost ?? null);
    else if (g?.kind === 'rotate' && st().project.layers !== g.layers0) tellMoveCost(g.peels0, g.stuck?.cost ?? null);
    else if ((g?.kind === 'scale' || g?.kind === 'stretch') && liftedSince(g.layers0)) tellMoveCost(g.peels0, g.stuck?.cost ?? null);
  };

  /** Whether any picked piece has left its place since `before` (a resize inside the free band has not). */
  const liftedSince = (before: Project['layers']): boolean => {
    const now = new Map(st().project.layers.map((l) => [l.id, l] as const));
    return before.some((l) => now.get(l.id) !== l && liftedBy(l, now.get(l.id)));
  };
  /** While a resize handle is pulled: the cost once the free band is left, and until then that a big resize would come to it. */
  const resizeSign = (g: { stuck: Stuck | null; layers0: Project['layers'] }) => {
    if (g.stuck) showSign({ cost: g.stuck.cost, resize: liftedSince(g.layers0) ? undefined : 'inside' });
  };

  /** Over a picked piece that is stuck down, before anything is pulled: what moving it would cost (DOC-098). */
  const hoverAsked = useRef<{ project: Project; selection: ID[]; found: Stuck | null } | null>(null);
  const handleOf = (t: EventTarget): string | null => (t as Element).closest?.('[data-handle]')?.getAttribute('data-handle') ?? null;
  const hoverSign = (h: ID | null, handle?: string) => {
    const s = st();
    if (!h || !s.selection.includes(h)) return hideSign();
    let asked = hoverAsked.current;
    const marks: PeelMark[] = [];
    if (!asked || asked.project !== s.project || asked.selection !== s.selection) asked = hoverAsked.current = { project: s.project, selection: s.selection, found: moveCost(s.project, s.selection, Date.now(), marks) };
    if (marks.length) foreseeOn(s.project, marks);
    if (asked.found) showSign({ cost: asked.found.cost, resize: handle && handle !== 'rotate' && s.selection.length === 1 ? 'inside' : undefined });
    else hideSign();
  };

  const drawnBy = useRenderMode((s) => `${s.status.mode}|${!!s.orbit && s.status.canOrbit}`);
  useEffect(() => {
    if (gesture.current && !dropDrawing()) release(null);
  }, [drawnBy]);

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wrap.current?.hasPointerCapture(e.pointerId)) wrap.current.releasePointerCapture(e.pointerId);
    release(e);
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
    } else if (isSnipped(l)) {
      openSnowflake(l.id);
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
    // a right-click picks the unit under the pointer like a click (a grouped piece picks its group); the menu then offers
    // "Pick just this piece" and "Pick the whole group"
    if (hit && !s.selection.includes(hit)) s.select(unitFor(s.project, hit, s.selection).down);
    if (!hit && s.selection.length) {
      // right-click inside the box of the current selection keeps it
      const gi = groupIndex(s.project);
      const inSel = s.selection.some((id) => {
        const l = s.project.layers.find((x) => x.id === id);
        const f = l && gi.visible(l) ? layerFrame(s.project, l) : null;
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
  // a ring follows the pointer: the glue brush (glue tool; glitter Glue step) or the stream of glitter (Pour step)
  const ringMm =
    active === 'glue' ? glueBrushMm : active === 'pour' ? glitterStreamMm : tool === 'glue' ? glueBrushMm : tool === 'glitter' ? (glitterStep === 'glue' ? glueBrushMm : glitterStep === 'pour' ? glitterStreamMm : 0) : tool === 'hole' ? inHand().mm : 0;
  const cls = [
    'viewport',
    `tool-${tool}`,
    tool === 'glitter' && ringMm > 0 ? 'is-ring' : '',
    spaceDown ? 'is-space' : '',
    panning ? 'is-panning' : '',
    active === 'move' ? 'is-moving' : '',
    tool === 'select' && hoverId && !active ? 'is-over-piece' : '',
  ].join(' ');
  const brush = ringMm > 0 && pointer && !spaceDown ? { at: pointer, radiusPx: mmToPx(ringMm, project.canvas.dpi) / 2 } : null;

  const emptyNote = project.layers.length === 0 && !project.pokes && !project.background.imageAssetId && (!project.opening || project.opening.open === 'front') && !active && !menu && (tool === 'select' || tool === 'pan');
  return (
    <div
      className={cls}
      ref={wrap}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => release(null)}
      onPointerLeave={() => {
        if (!gesture.current) {
          hideSign();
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
      data-unfinished-ok={tool === 'select' || tool === 'pan' ? 'card' : undefined}
    >
      <EngineCanvas key={canvasNo} into={canvas} />
      <LayersOnCard />
      <ShownOverlay
        behindView={behindView}
        selection={selection}
        hoverId={tool === 'select' && !active ? hoverId : null}
        preview={preview}
        brush={brush}
        showCutLines={showCutLines}
        showHandles={tool === 'select' && active !== 'move' && active !== 'marquee'}
        tick={tick}
        guides={guides}
        showTag={tool === 'select' && !active}
      />
      {hasMechanism(project.layers) && (
        <Suspense fallback={null}>
          <MechLayer />
        </Suspense>
      )}
      <Surfaces />
      <MoveSign width={viewWidth} height={viewHeight} near={hud} />
      {hud && (
        <Spot x={hud.x + 16} y={hud.y + 18}>
          <div className="vp-hud">{hud.text}</div>
        </Spot>
      )}
      <svg className="vp-floor" width="100%" height="100%" aria-hidden><Still /></svg>
      {/* (not while a drawing tool is in hand: the note would lie over the spot to draw on and swallow the click) */}
      {emptyNote && <EmptyState />}
      <OrbitLayer />
      {matchOut && (
        <Suspense fallback={null}>
          <BurnLayer />
        </Suspense>
      )}
      {mugOut && (
        <Suspense fallback={null}>
          <SpillLayer />
        </Suspense>
      )}
      <Corners />
      <EngineStatusOverlay quiet={emptyNote} />
      {menu && <ContextMenu key={`${menu.x},${menu.y}`} state={menu} onClose={closeMenu} />}
      {dropHint && (
        <div className="vp-drop">
          <div className="vp-drop-card">Drop your photo — then pick what to cut out</div>
        </div>
      )}
    </div>
  );
}

function sameGuides(a: SnapGuide[] | null, b: SnapGuide[] | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((g, i) => g.axis === b[i].axis && g.at === b[i].at && Math.abs(g.from - b[i].from) < 0.5 && Math.abs(g.to - b[i].to) < 0.5 && g.marks.length === b[i].marks.length && g.marks.every((m, k) => Math.abs(m - b[i].marks[k]) < 0.5));
}

function glueName(id: GlueTypeId): string {
  return getGlueType(id).name;
}
