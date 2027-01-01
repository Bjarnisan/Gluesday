/**
 * Cutting mat: pick a picture, select what to cut out (AI points/box/text/auto subject, or
 * brush/lasso/magic wand), preview the cut the chosen tool + skill would make, then cut it out
 * and place it on the card. OWNER: AI frontend agent.
 *
 * dialogArgs: { assetId?: string; layerId?: string; maskAssetId?: string }
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { LevelScope } from '../level/LevelScope';
import { MoreSettings } from '../level/MoreSettings';
import { Setting } from '../level/Setting';
import { Button, ChoiceChips, Dialog, IconButton, Panel, PrintButton, Select, Slider, Spinner, StickyNote, SwatchButton, TextInput, Toggle, type IconName } from '../kit';
import { CUT_ICON, CUT_SHORT } from '../panels/cutToolLooks';
import type { CutToolId, ImageLayer, PaperTypeId, PieceLook } from '../../model/types';
import { CUT_TOOLS, getCutTool, formatMarginMm, MARGIN_MAX_MM, MARGIN_MIN_MM, marginValueText } from '../../model/cutTools';
import { formatSkill, SKILL_LADDER } from '../../model/skill';
import { SHELF_PAPERS, getPaperType } from '../../model/papers';
import { resolveLook } from '../../model/look';
import { pxPerMm } from '../../model/units';
import { randomSeed } from '../../util/random';
import { getAssetMeta, type MaskData } from '../../assets/assetStore';
import {
  AI_OFFLINE_MESSAGE,
  AiError as AiErrorClass,
  b64PngToMask,
  errorMessage,
  isAbort,
  matting,
  modelAvailable,
  modelWarming,
  segment,
  segmentImage,
  segmentPrepare,
  segmentRefined,
  segmentSupportsText,
  type AiError,
  type PreparedImage,
} from '../../ai/client';
import { getAiStatus, refreshAiStatus } from '../../ai/status';
import { magicWandAsync, primeWand, releaseWand } from '../../ai/wand';
import {
  fillHoles,
  fillPolygon,
  growMask,
  invertMask,
  looseBitAt,
  partToRemove,
  maskBBox,
  pickBesideKept,
  removeSpecks,
  smoothMask,
  subjectFromPlainBackground,
  type CombineMode,
  type Pt,
} from '../../ai/maskOps';
import { MatDoc, type AiSession } from './mat/MatDoc';
import { MatCanvas, type MatCanvasHandle, type MatTool, type Mods, type TintId } from './mat/MatCanvas';
import { MatBackdrop } from './mat/MatBackdrop';
import { KeptPieces } from './mat/KeptPieces';
import { computeCutPreview, type CutPreview } from './mat/cutPreview';
import { planPlacement } from './mat/placement';
import { idAhead, pieceAhead } from './mat/ahead';
import { commitCutout, commitItems, effectiveLook, matLookFrom, mergeOverrides, styleImageLook, type MatLook } from './mat/place';
import { useAiStatus } from './useAiStatus';
import { filesFromDataTransfer, importImages, pickImageFiles, pictureAssets, picturesFromClipboard, useThumb } from './sources';
import { ERROR_PAPER, openGenerate } from './actions';
import './ai.css';
import { debugHandles } from './debug';

interface MatArgs {
  assetId?: string;
  layerId?: string;
  maskAssetId?: string;
  /** Where "Cancel" goes back to (the generator opened us). */
  returnTo?: 'generate';
}

/** Largest brush, for the slider and the ] key alike. */
const BRUSH_MAX_PX = 300;



/**
 * Simple shows AI select, Brush and Eraser (docs/SIMPLE_INTERFACE.md section 7); the others are behind the strip's chip, and the
 * tool in your hand always shows. Without the AI helper the Lasso takes the place of AI select: that is the tool the mat picks then.
 */
export function matToolLevel(t: MatTool, aiOff: boolean): 'simple' | 'more' {
  if (t === 'brush' || t === 'eraser') return 'simple';
  return t === (aiOff ? 'lasso' : 'ai') ? 'simple' : 'more';
}

const MAT_TOOLS: { id: MatTool; icon: IconName; label: string; key: string }[] = [
  { id: 'ai', icon: 'magic', label: 'AI select: click the thing, drag a box (A)', key: 'a' },
  { id: 'brush', icon: 'brush', label: 'Brush: paint the selection on (B)', key: 'b' },
  { id: 'eraser', icon: 'eraser', label: 'Eraser: paint the selection off (E)', key: 'e' },
  { id: 'lasso', icon: 'lasso', label: 'Lasso: draw around an area (L)', key: 'l' },
  { id: 'wand', icon: 'sparkle', label: 'Magic wand: select by colour (W)', key: 'w' },
  { id: 'pan', icon: 'pan', label: 'Move the photo (H, or hold Space)', key: 'h' },
];

/** Most instances of a text prompt offered separately ("the baubles" → all / each one). */
const MAX_INSTANCES = 8;
/** A second click this soon after one that added is the other half of a double-click, not "take it away again". */
const DOUBLE_CLICK_MS = 500;
/** Notes after a click took something away: they carry an Undo button. */
const REMOVED_BIT = 'Removed that loose bit.';
const REMOVED_PART = 'Took away the part you clicked.';
const UNDO_NOTES = new Set([REMOVED_BIT, REMOVED_PART]);
/** A click inside where the AI sees no smaller part: nothing goes (a round hole in somebody's chest is no help). */
const ONE_THING = 'The AI sees that as one whole thing, so nothing was taken away. Rub out what you do not want with the eraser (E).';
const WARMING_MSG = 'Warming up the AI — the first selection after starting takes a few seconds…';
/** Said when a selection takes long. Only a computer with a graphics card for the AI can have it busy with another job. */
const slowMsg = (warming: boolean): string => {
  const gpu = !!getAiStatus().health?.gpu;
  if (warming) return gpu ? 'Still warming up the AI (loading it onto the graphics card) — only the first time…' : 'Still warming up the AI — only the first time after starting…';
  return gpu ? 'The AI is busy (another job is using the graphics card) — your selection is queued…' : 'The AI is still working on this photo — your selection comes next…';
};

const HINTS: Record<MatTool, string> = {
  ai: 'Click to select • click a selected part to remove only that part • Shift-click: add to this piece',
  brush: 'Paint to add to the selection • Alt = erase • [ ] = brush size',
  eraser: 'Paint to remove from the selection • Alt = add • [ ] = brush size',
  lasso: 'Draw around an area • Shift = add • Alt = subtract',
  wand: 'Click a colour to select it • Shift = add • Alt = subtract',
  pan: 'Drag to move the photo • mouse wheel zooms',
};

/** ... and while the arrow keys move a mark over the photo (mat/keyMark.ts). */
const KEY_HINTS: Partial<Record<MatTool, string>> = {
  ai: 'Arrow keys move the mark, Shift in leaps • Enter selects • Enter on a selected part removes only that part',
  brush: 'Arrow keys move the brush, Shift in leaps • Enter adds • [ ] = brush size',
  eraser: 'Arrow keys move the eraser, Shift in leaps • Enter removes • [ ] = brush size',
  wand: 'Arrow keys move the mark, Shift in leaps • Enter selects the colour there',
};

function useDocTick(doc: MatDoc | null): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!doc) return;
    let raf = 0;
    const off = doc.subscribe(() => {
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          setTick((t) => t + 1);
        });
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [doc]);
  return tick;
}

/** `initialDoc`: a picture that is already on the mat (the level coverage test renders the mat without loading one). */
export function CuttingMat(props: { initialDoc?: MatDoc } = {}) {
  const storeArgs = useStore((s) => s.ui.dialogArgs) as MatArgs;
  const matOpen = useStore((s) => s.ui.dialog === 'cutting-mat');
  // the store resets dialogArgs to {} the moment the mat closes; the dialog host keeps this sheet mounted for its exit, which
  // must still show the same picture (not flash to an empty / error mat): keep the args the mat had while it was open
  const keptArgs = useRef(storeArgs);
  if (matOpen) keptArgs.current = storeArgs;
  const args = keptArgs.current;
  const closeStore = useStore((s) => s.closeDialog);
  /** Leave without cutting (back to the generator if it sent us here). */
  const closeDialog = useCallback(() => (args.returnTo === 'generate' ? openGenerate() : closeStore()), [args.returnTo, closeStore]);
  const project = useStore((s) => s.project);
  const editLayer = useMemo(
    () => (args.layerId ? (project.layers.find((l) => l.id === args.layerId && l.kind === 'image') as ImageLayer | undefined) : undefined),
    // only resolve once per open
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [args.layerId],
  );

  const [sourceId, setSourceId] = useState<string | null>(editLayer?.sourceAssetId ?? args.assetId ?? null);
  const [doc, setDoc] = useState<MatDoc | null>(props.initialDoc ?? null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const tick = useDocTick(doc);
  const hasDocRef = useRef(false);
  hasDocRef.current = !!doc;

  // --- look controls -------------------------------------------------------------
  const [seed, setSeed] = useState<number>(() => (editLayer ? editLayer.look.cut?.seed ?? editLayer.seed : randomSeed()));
  const baseOverrides = useMemo(() => editLayer?.look ?? {}, [editLayer]);
  // the style and the project's piece defaults (skill, attachment) decide what a picture follows
  const lookProject = useMemo(() => ({ styleId: project.styleId, pieceDefaults: project.pieceDefaults }), [project.styleId, project.pieceDefaults]);
  const [mat, setMat] = useState<MatLook>(() => matLookFrom(editLayer ? resolveLook(project, editLayer) : styleImageLook(project, seed)));
  const marginTouched = useRef(!!editLayer?.look.cut?.marginMm);
  const styleLook = useMemo(() => styleImageLook(lookProject, seed), [lookProject, seed]);
  const look = useMemo(() => effectiveLook(lookProject, mergeOverrides(baseOverrides, mat, styleLook), seed), [lookProject, baseOverrides, mat, styleLook, seed]);

  // --- tools ---------------------------------------------------------------------
  const ai = useAiStatus();
  const segOk = ai.state === 'online' && modelAvailable(ai.health, 'segment');
  const mattingOk = ai.state === 'online' && modelAvailable(ai.health, 'matting');
  const textOk = segOk && segmentSupportsText(ai.health);
  const [tool, setTool] = useState<MatTool>('ai');
  const toolChosen = useRef(false);
  const [mode, setMode] = useState<CombineMode>('add');
  const [brushPx, setBrushPx] = useState(24);
  const [wandTol, setWandTol] = useState(22);
  const [wandContiguous, setWandContiguous] = useState(true);
  const [growMm, setGrowMm] = useState(1);
  const [smoothAmt, setSmoothAmt] = useState(3);
  const [tint, setTint] = useState<TintId>('blue');
  const [showAnts, setShowAnts] = useState(true);
  const [showPreview, setShowPreview] = useState(true);
  const [zoomPct, setZoomPct] = useState(100);
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [prepState, setPrepState] = useState<'idle' | 'preparing' | 'ready' | 'error'>('idle');
  const [findText, setFindText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [committing, setCommitting] = useState(false);
  /** What waits for a yes to throw the work away: closing the mat, or another picture (null: back to choosing one). */
  const [confirmClose, setConfirmClose] = useState<null | 'close' | { photo: string | null }>(null);
  const [dragOver, setDragOver] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  /** When (performance.now()) and where the last plain click that adds was made. */
  const lastAddClick = useRef({ t: -Infinity, x: 0, y: 0 });
  const canvasRef = useRef<MatCanvasHandle>(null);
  const [byKeys, setByKeys] = useState(false);
  // (who goes about with Tab is told how to get to the photo)
  const [tabs, setTabs] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Tab') setTabs(true); }, pointer = () => setTabs(false);
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', pointer, true);
    return () => { window.removeEventListener('keydown', key, true); window.removeEventListener('pointerdown', pointer, true); };
  }, []);
  const rootRef = useRef<HTMLDivElement>(null);
  /** Height of the bottom cut bar (it wraps on narrow screens / big UI fonts). */
  const [barH, setBarH] = useState(112);
  const [rootH, setRootH] = useState(800);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let bar: HTMLElement | null = null;
    const ro = new ResizeObserver(() => {
      const rr = root.getBoundingClientRect();
      setRootH((old) => (Math.abs(old - rr.height) > 1 ? Math.round(rr.height) : old));
      if (!bar || !bar.isConnected) return;
      const r = bar.getBoundingClientRect();
      const h = Math.max(60, Math.round(rr.bottom - r.top));
      setBarH((old) => (Math.abs(old - h) > 1 ? h : old));
    });
    ro.observe(root);
    const attach = () => {
      const b = root.querySelector<HTMLElement>('.cm-cutbar');
      if (b === bar) return;
      if (bar) ro.unobserve(bar);
      bar = b;
      if (bar) ro.observe(bar);
    };
    attach();
    const mo = new MutationObserver(attach);
    mo.observe(root, { childList: true, subtree: false });
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, []);

  // pick a sensible default tool once we know whether AI is up — and switch back to the AI tool when
  // the helper comes up later (e.g. the mat was opened while it was still starting), unless the user
  // picked a tool themselves
  useEffect(() => {
    if (toolChosen.current || ai.state === 'unknown' || ai.state === 'checking') return;
    setTool(segOk ? 'ai' : 'lasso');
  }, [ai.state, segOk]);

  const chooseTool = (t: MatTool) => {
    toolChosen.current = true;
    setTool(t);
  };
  // the brush, the eraser and the wand have a setting of their own in "Touch up": in a low window it lies below the edge
  const sideRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (toolChosen.current && (tool === 'brush' || tool === 'eraser' || tool === 'wand')) sideRef.current?.querySelector('.cm-touch .pk-slider')?.scrollIntoView({ block: 'nearest' });
  }, [tool]);

  // --- load the picture ------------------------------------------------------------
  useEffect(() => {
    if (!sourceId) {
      setDoc(null);
      return;
    }
    let live = true;
    setLoading(true);
    setLoadError(null);
    const isEditSource = editLayer && editLayer.sourceAssetId === sourceId;
    MatDoc.load(sourceId, {
      maskAssetId: isEditSource ? editLayer!.maskAssetId : sourceId === args.assetId ? args.maskAssetId ?? null : null,
      crop: isEditSource ? editLayer!.crop : null,
    })
      .then((d) => {
        if (!live) return;
        setDoc(d);
        setPrepState('idle');
        setAiError(null);
        if (d.initialFromAlpha) setNote('This picture already has a transparent background, so it is selected for you.');
        else if (sourceId === args.assetId && args.maskAssetId) setNote('The AI made a cut-out mask for this picture. Check it, touch it up, then cut it out.');
        else setNote(null);
      })
      .catch((e) => live && setLoadError(errorMessage(e)))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceId]);

  // warm up the AI on this picture (encodes embeddings so the first click is quick)
  useEffect(() => {
    prepRef.current = null;
    setRefinedReady(false);
    setHoverMask(null);
    if (!doc || !segOk) return;
    let live = true;
    setPrepState('preparing');
    doc
      .workingBlob()
      .then((b) => segmentPrepare(b, { cacheKey: doc.aiCacheKey }))
      .then(
        (prep) => {
          if (!live) return;
          setPrepState('ready');
          prepRef.current = prep;
          setRefinedReady(!prep.refining);
          // a quick first look (8-bit SAM): when the real one has followed, what is selected by then is asked again
          if (prep.refining)
            void segmentRefined(prep.image_id).then(
              (ok) => {
                if (!live) return;
                setRefinedReady(true);
                if (ok) refineRef.current();
              },
              () => live && setRefinedReady(true),
            );
          // the subject hint for the first click, fetched now (it takes ~10 s on a processor): a small SAM often ranks
          // the whole thing below one of its parts, and the hint is what picks the whole
          if (mattingOk) doc.subjectPrior(() => fetchSubjectMatte(doc)).catch(() => null);
        },
        (e) => {
          if (!live) return;
          setPrepState('error');
          if ((e as AiError).kind === 'offline') void refreshAiStatus();
          else setAiError(errorMessage(e));
        },
      );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, segOk]);

  useEffect(() => () => abortRef.current?.abort(), []);
  /** The picture on the mat now (async results for an older one are dropped). */
  const docRef = useRef<MatDoc | null>(null);
  docRef.current = doc;
  useEffect(
    () => () => {
      docRef.current = null;
    },
    [],
  );
  useEffect(() => {
    debugHandles.doc = doc;
    debugHandles.canvas = canvasRef;
    return () => {
      if (debugHandles.doc === doc) debugHandles.doc = null;
    };
  }, [doc]);

  // --- placement + cut preview ----------------------------------------------------------
  const ppm = pxPerMm(project.canvas.dpi);
  const bbox = useMemo(() => (doc ? maskBBox(doc.mask) : null), [doc, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const placement = useMemo(() => (doc ? planPlacement(project, doc, bbox, mat.marginMm, editLayer) : null), [doc, bbox, mat.marginMm, project, editLayer]);
  const [preview, setPreview] = useState<CutPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  // nothing selected: the button lays down the whole photo, and that piece can be made already
  useEffect(() => (doc && !bbox && !editLayer && !doc.items.length ? pieceAhead({ doc, mat, seed }) : undefined), [doc, bbox, editLayer, mat, seed]);
  debugHandles.preview = preview;
  useEffect(() => {
    if (!doc || !placement || !showPreview) return;
    if (!bbox) {
      setPreview(null);
      return;
    }
    const key = `${doc.version}:${JSON.stringify(look.cut)}:${look.paper.type}:${placement.printScale.toFixed(4)}`;
    let live = true;
    const t = setTimeout(() => {
      computeCutPreview(doc, look, placement, ppm, key).then(
        (pv) => {
          if (!live) return;
          setPreview(pv);
          setPreviewError(null);
        },
        (e) => {
          if (!live) return;
          console.warn('cut preview failed', e);
          setPreviewError(errorMessage(e));
        },
      );
    }, preview ? 160 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, tick, look, placement, showPreview, ppm]);

  // --- AI actions ----------------------------------------------------------------------
  const aiUnavailableMsg = () =>
    ai.state === 'online' ? `AI selection isn't available: ${ai.health?.models?.segment?.note ?? 'the segmentation model is not installed.'}` : AI_OFFLINE_MESSAGE;

  /** The outline the AI chose by itself for a session (a better look may replace it; one the user chose stays). */
  const autoPick = useRef<{ s: AiSession; chosen: number } | null>(null);
  /** The photo as the AI studied it, and whether its better look is there (the hover preview waits for it). */
  const prepRef = useRef<PreparedImage | null>(null);
  const [refinedReady, setRefinedReady] = useState(false);
  const [hoverMask, setHoverMask] = useState<MaskData | null>(null);
  const hov = useRef({ timer: 0, busy: false, next: null as { x: number; y: number } | null, took: [] as number[], off: false, seq: 0 });
  const hoverEnv = useRef({ doc, tool, aiBusy, refinedReady });
  hoverEnv.current = { doc, tool, aiBusy, refinedReady };
  /** The subject hint is still on its way for the selection showing (it may then pick the whole thing): the chip says so. */
  const [hintWait, setHintWait] = useState(false);
  /** quiet: asking again after the photo's quick first look, with no busy note, error or undo of the user's click. */
  const runSegment = useCallback(async (quiet = false) => {
    if (!doc) return;
    const s = doc.session;
    if (!s) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const cold = modelWarming(getAiStatus().health, 'segment');
    if (!quiet) setAiBusy(cold ? WARMING_MSG : s.text ? `Looking for “${s.text}”…` : prepState === 'ready' ? 'Selecting…' : 'The AI is looking at your photo…');
    // a click normally answers in ~0.1-0.3 s: if it doesn't, say why instead of looking stuck
    const slow = setTimeout(() => {
      if (abortRef.current === ctrl && !quiet) setAiBusy(slowMsg(cold || modelWarming(getAiStatus().health, 'segment')));
    }, 2500);
    if (!quiet) setAiError(null);
    try {
      const single = s.points.length === 1 && !s.box && !s.text;
      // For a lone "this one" click, also fetch the salient-subject matte (once per photo) so the
      // whole object can win over SAM's favourite small part.
      const wantPrior = single && s.points[0].label === 1 && mattingOk;
      const priorP = wantPrior ? doc.subjectPrior(() => fetchSubjectMatte(doc)).catch(() => null) : Promise.resolve(null);
      const r = await segmentImage(
        { cacheKey: doc.aiCacheKey, blob: () => doc.workingBlob() },
        (prep) => {
          const fx = prep.width / doc.W, fy = prep.height / doc.H;
          return {
            points: s.points.map((p) => [p.x * fx, p.y * fy] as [number, number]),
            labels: s.points.map((p) => p.label),
            box: s.box ? [s.box[0] * fx, s.box[1] * fy, s.box[2] * fx, s.box[3] * fy] : undefined,
            text: s.text ?? undefined,
            multimask: single,
          };
        },
        { signal: ctrl.signal },
      );
      setPrepState('ready');
      if (ctrl.signal.aborted || doc.session !== s) return;
      if (!r.masks.length) throw new Error(s.text ? `The AI found no “${s.text}” in this picture. Try other words, or click it.` : 'The AI found nothing there. Try clicking somewhere else or drag a box.');
      // text prompt with several hits: [all of them, each one...] (pick one, several or all);
      // click/box prompts: up to 3 alternative outlines (pick one)
      const isUnion = r.union && r.masks.length > 2;
      const limit = isUnion ? 1 + MAX_INSTANCES : 3;
      const masks = await Promise.all(r.masks.slice(0, limit).map((b) => b64PngToMask(b, doc.W, doc.H)));
      if (ctrl.signal.aborted || doc.session !== s) return;
      const cands = masks.map((m) => m.data);
      const scores = r.scores.slice(0, limit);
      let chosen = 0;
      let prior: Awaited<typeof priorP> = null;
      if (single && cands.length > 1 && !isUnion) {
        // don't hold the selection up for long if the matte is slow (first load)
        prior = wantPrior ? await Promise.race([priorP, new Promise<null>((res) => setTimeout(() => res(null), 4000))]) : null;
        if (ctrl.signal.aborted || doc.session !== s) return;
        chosen = pickBesideKept(cands, scores, prior, doc.items, doc.W, doc.H, s.points[0].x, s.points[0].y);
      }
      doc.setCandidates(cands, scores, chosen, { union: isUnion, labels: r.labels });
      const mine = { s, chosen };
      autoPick.current = mine;
      setHintWait(false);
      if (single && cands.length > 1 && !isUnion && wantPrior && !prior) {
        // the hint came too late: when it is there, pick again among THESE outlines, unless the user chose an outline,
        // clicked on, or a better look asked again since (autoPick is then another answer's)
        setHintWait(true);
        void priorP.then((late) => {
          if (autoPick.current === mine) setHintWait(false);
          if (!late || autoPick.current !== mine || doc.session !== s || s.chosen !== mine.chosen || s.points.length !== 1) return;
          const again = pickBesideKept(cands, scores, late, doc.items, doc.W, doc.H, s.points[0].x, s.points[0].y);
          if (again !== mine.chosen) doc.choose(again);
          autoPick.current = { s, chosen: again };
        });
      }
    } catch (e) {
      if (isAbort(e) || quiet) return;
      setAiError(errorMessage(e));
      if (doc.session === s) doc.revertCheckpoint();
      if ((e as AiError).kind === 'offline') void refreshAiStatus();
    } finally {
      clearTimeout(slow);
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        if (!quiet) setAiBusy(null);
      }
      if (cold) void refreshAiStatus(); // the chip leaves its "warming up" state
    }
  }, [doc, prepState, mattingOk]);
  /** After the quick first look: the AI's own pick is asked again with the better look (not while a request runs, not
   * when the user picked another outline or the selection was finished meanwhile). */
  const refineRef = useRef(() => {});
  refineRef.current = () => {
    const s = doc?.session;
    const a = autoPick.current;
    if (!s || !a || a.s !== s || s.chosen !== a.chosen || abortRef.current || !s.candidates.length || s.picked?.length) return;
    void runSegment(true);
  };

  /**
   * A click on a part of the selection: ask the AI about that one click alone (the selection going on is left out of it, so
   * nothing else can come or go), and cut the part it finds out of what is selected now (partToRemove: at most 80 %).
   */
  const removePartAt = async (p: { x: number; y: number }) => {
    if (!doc) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setAiBusy(prepState === 'ready' ? 'Finding that part…' : 'The AI is looking at your photo…');
    const slow = setTimeout(() => {
      if (abortRef.current === ctrl) setAiBusy(slowMsg(modelWarming(getAiStatus().health, 'segment')));
    }, 2500);
    setAiError(null);
    try {
      const r = await segmentImage(
        { cacheKey: doc.aiCacheKey, blob: () => doc.workingBlob() },
        (prep) => ({ points: [[(p.x * prep.width) / doc.W, (p.y * prep.height) / doc.H]], labels: [1], multimask: true }),
        { signal: ctrl.signal },
      );
      setPrepState('ready');
      if (ctrl.signal.aborted) return;
      const masks = await Promise.all(r.masks.slice(0, 3).map((b) => b64PngToMask(b, doc.W, doc.H)));
      if (ctrl.signal.aborted) return;
      const part = partToRemove(doc.mask, masks.map((m) => m.data), r.scores.slice(0, 3), p.x, p.y);
      if (!part) {
        setNote(ONE_THING);
        return;
      }
      let n = 0, all = 0;
      for (let i = 0; i < part.length; i++) {
        if (part[i]) n++;
        if (doc.mask.data[i] >= 128) all++;
      }
      if (n < all * 0.001) {
        setNote('Almost nothing came off there. To take away a thin edge, rub it out with the eraser (E).');
        return;
      }
      op('Remove a part', (d) => {
        for (let i = 0; i < part.length; i++) if (part[i]) d.mask.data[i] = 0;
      });
      setNote(REMOVED_PART);
    } catch (e) {
      if (isAbort(e)) return;
      setAiError(errorMessage(e));
      if ((e as AiError).kind === 'offline') void refreshAiStatus();
    } finally {
      clearTimeout(slow);
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setAiBusy(null);
      }
    }
  };

  // --- hover preview: what a click would select, as a light outline while the mouse rests --------------------------------
  const onHover = (p: { x: number; y: number } | null) => {
    const h = hov.current;
    clearTimeout(h.timer);
    h.next = p;
    if (!p || h.off) {
      h.seq++;
      setHoverMask(null);
      return;
    }
    h.timer = window.setTimeout(() => void askHover(), HOVER_REST_MS);
  };
  const askHover = async () => {
    const h = hov.current, env = hoverEnv.current, p = h.next, prep = prepRef.current, d = env.doc;
    if (!p || !d || !prep || h.busy || h.off || !env.refinedReady || env.tool !== 'ai' || env.aiBusy || abortRef.current) return;
    // over the selection a click takes a part away (not a new selection): no outline there
    if (d.mask.data[Math.floor(p.y) * d.W + Math.floor(p.x)] >= 128) {
      setHoverMask(null);
      return;
    }
    h.busy = true;
    h.next = null;
    const seq = ++h.seq;
    const t0 = performance.now();
    try {
      const fx = prep.width / d.W, fy = prep.height / d.H;
      const r = await segment({ image_id: prep.image_id, points: [[p.x * fx, p.y * fy]], labels: [1], multimask: true, preview: true }, { timeoutMs: 5000 });
      const ms = performance.now() - t0;
      h.took = [...h.took.slice(-2), ms];
      // the outline must follow the mouse: if the AI is slower than that here, it switches itself off (for this mat)
      if (h.took.length === 3 && [...h.took].sort((a, b) => a - b)[1] > HOVER_MAX_MS) {
        h.off = true;
        setHoverMask(null);
        return;
      }
      if (seq !== h.seq || hoverEnv.current.doc !== d || !r.masks.length) return;
      const masks = await Promise.all(r.masks.slice(0, 3).map((b) => b64PngToMask(b)));
      if (seq !== h.seq) return;
      const { width: w, height: hh } = masks[0];
      // the same pick as a click (the subject hint and the kept pieces, sampled down to the preview's size)
      const down = (m: Uint8Array) => {
        const o = new Uint8Array(w * hh);
        for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) o[y * w + x] = m[Math.min(d.H - 1, Math.floor(((y + 0.5) * d.H) / hh)) * d.W + Math.min(d.W - 1, Math.floor(((x + 0.5) * d.W) / w))];
        return o;
      };
      const k = w / d.W;
      const i = pickBesideKept(masks.map((m) => m.data), r.scores.slice(0, 3), d.priorNow ? down(d.priorNow) : null, d.items.map(down), w, hh, p.x * k, p.y * k);
      setHoverMask(masks[i] ?? masks[0]);
    } catch {
      // only a preview: a failed one shows nothing
    } finally {
      h.busy = false;
      if (h.next && !h.off) void askHover();
    }
  };

  const onAiPoint = useCallback(
    (p: { x: number; y: number; label: 0 | 1 }, mods: Mods) => {
      if (!doc) return;
      hov.current.seq++;
      hov.current.next = null;
      setHoverMask(null);
      if (!segOk) {
        setAiError(aiUnavailableMsg());
        return;
      }
      // A plain click on what is already selected takes that part away again (click to take, click again to drop):
      // a separate loose bit goes at once, a part of the main piece as "not this bit". Outside the selection a click
      // still adds, to the same thing while an AI selection is going on.
      const plain = p.label === 1 && !mods.shift && !mods.ctrl && !mods.alt;
      const at = Math.floor(p.y) * doc.W + Math.floor(p.x);
      if (plain && doc.mask.data[at] >= 128) {
        const last = lastAddClick.current;
        // the second half of a double-click: soon after, and on (nearly) the same spot
        if (performance.now() - last.t < DOUBLE_CLICK_MS && Math.hypot(p.x - last.x, p.y - last.y) < Math.max(doc.W, doc.H) * 0.02) return;
        const bit = looseBitAt(doc.mask, p.x, p.y);
        if (bit) {
          op('Remove a loose bit', (d) => {
            for (let i = 0; i < bit.length; i++) if (bit[i]) d.mask.data[i] = 0;
          });
          setNote(REMOVED_BIT);
          return;
        }
        void removePartAt(p);
        return;
      }
      if (plain) {
        lastAddClick.current = { t: performance.now(), x: p.x, y: p.y };
        setNote((n) => (n && UNDO_NOTES.has(n) ? null : n));
      }
      let s = doc.session;
      doc.checkpoint(p.label ? 'AI point' : 'AI “not this” point');
      const newObject = mods.shift || mods.ctrl;
      if (!s || newObject || s.text) {
        let m: CombineMode = mods.shift ? 'add' : mods.ctrl ? 'subtract' : doc.isEmpty() ? 'replace' : mode;
        if (s?.text && !newObject) m = p.label ? 'add' : 'subtract';
        if (!s && !newObject && p.label === 0) {
          // right-click on a fresh selection: "remove this object"
          m = 'subtract';
          p = { ...p, label: 1 };
        }
        s = doc.startSession(m);
      }
      s.points.push(p);
      doc.changed(null);
      void runSegment();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, segOk, mode, runSegment],
  );

  const onAiBox = useCallback(
    (box: [number, number, number, number], mods: Mods) => {
      if (!doc) return;
      if (!segOk) {
        setAiError(aiUnavailableMsg());
        return;
      }
      doc.checkpoint('AI box');
      let s = doc.session;
      if (!s || mods.shift || mods.ctrl || s.text) s = doc.startSession(mods.shift ? 'add' : mods.ctrl ? 'subtract' : doc.isEmpty() ? 'replace' : mode);
      s.box = box;
      doc.changed(null);
      void runSegment();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, segOk, mode, runSegment],
  );

  const onFind = () => {
    if (!doc || !findText.trim()) return;
    doc.checkpoint(`Find “${findText.trim()}”`);
    const s = doc.startSession(doc.isEmpty() ? 'replace' : mode);
    s.text = findText.trim();
    doc.changed(null);
    void runSegment();
  };

  const autoSubject = async () => {
    if (!doc) return;
    if (!mattingOk) {
      plainBackground();
      return;
    }
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setAiBusy(modelWarming(getAiStatus().health, 'matting') ? WARMING_MSG : 'Finding the main subject…');
    setAiError(null);
    try {
      const data = await untilAborted(doc.subjectPrior(() => fetchSubjectMatte(doc)), ctrl.signal);
      if (ctrl.signal.aborted) return;
      doc.applySelection(data, doc.isEmpty() ? 'replace' : mode, 'Auto subject');
    } catch (e) {
      if (isAbort(e)) return;
      setAiError(errorMessage(e));
      if ((e as AiError).kind === 'offline') void refreshAiStatus();
    } finally {
      if (abortRef.current === ctrl) {
        abortRef.current = null;
        setAiBusy(null);
      }
    }
  };

  const plainBackground = () => {
    if (!doc) return;
    const sel = subjectFromPlainBackground(doc.rgba(), doc.W, doc.H, Math.max(10, wandTol));
    if (!sel) {
      setAiError('The background has more than one colour, so the subject can’t be found without the AI. Draw around it with the Lasso, or paint over it with the Brush.');
      return;
    }
    setAiError(null);
    doc.applySelection(sel.data, doc.isEmpty() ? 'replace' : mode, 'Select subject (plain background)');
  };

  const cancelAi = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setAiBusy(null);
  };

  // --- manual tools ------------------------------------------------------------------
  const modeFor = (mods: Mods): CombineMode => (mods.alt ? 'subtract' : mods.shift ? 'add' : mode);

  const onLasso = (pts: Pt[], mods: Mods) => {
    if (!doc) return;
    doc.checkpoint('Lasso');
    doc.session = null;
    const m = modeFor(mods);
    const r = fillPolygon(doc.mask, pts, doc.isEmpty() && m !== 'subtract' ? 'add' : m);
    if (r) doc.changed(r);
    else doc.dropCheckpoint();
  };

  // The wand fills in a worker (a 2048² flood fill no longer blocks the page); clicks apply in order.
  const wandBusy = useRef(0);
  const onWand = (x: number, y: number, mods: Mods) => {
    if (!doc) return;
    const mode = modeFor(mods);
    const t0 = performance.now();
    wandBusy.current++;
    const slow = setTimeout(() => setNote('Selecting by colour…'), 250);
    void magicWandAsync(doc.rgba(), doc.W, doc.H, x, y, wandTol, wandContiguous)
      .then((r) => {
        if (docRef.current !== doc) return; // the mat closed or shows another picture
        const m = doc.isEmpty() && mode !== 'subtract' ? 'replace' : mode;
        doc.applySelection(r.data, m, 'Magic wand', m === 'replace' ? undefined : r.bbox);
        debugHandles.wandMs = { fill: Math.round(r.ms), total: Math.round(performance.now() - t0), where: r.where };
      })
      .catch((e) => setAiError(`Magic wand failed: ${errorMessage(e)}`))
      .finally(() => {
        clearTimeout(slow);
        if (--wandBusy.current === 0) setNote((n) => (n === 'Selecting by colour…' ? null : n));
      });
  };
  // hand the picture to the wand worker before the first click
  useEffect(() => {
    if (doc && tool === 'wand') primeWand(doc.rgba(), doc.W, doc.H);
  }, [doc, tool]);
  useEffect(() => () => releaseWand(), []);

  /** working px per mm on the card (as placed) */
  const workPxPerMm = placement && doc ? (ppm / placement.printScale) * doc.k : 4;

  const op = (label: string, fn: (d: MatDoc) => void) => {
    if (!doc) return;
    doc.checkpoint(label);
    doc.session = null;
    fn(doc);
    doc.changed('all');
  };

  const undo = () => {
    cancelAi();
    setNote((n) => (n && UNDO_NOTES.has(n) ? null : n));
    doc?.undo();
  };
  const redo = () => {
    cancelAi();
    doc?.redo();
  };

  // --- several items from one photo ---------------------------------------------------------
  /** "Keep this, select another": the selection becomes a piece of its own, and the next one starts empty. */
  const keep = () => {
    if (!doc || editLayer) return;
    cancelAi();
    autoPick.current = null;
    setHintWait(false);
    const at = (doc.home ?? doc.items.length) + 1;
    if (doc.keepItem()) setNote(`Kept as piece ${at}. Now select the next thing, or cut them all out.`);
  };

  // --- commit ----------------------------------------------------------------------------
  const canCommit = !!doc && !committing;
  const commit = async () => {
    if (!doc) return;
    setCommitting(true);
    try {
      cancelAi();
      const st = useStore.getState();
      if (!editLayer && doc.items.length) {
        // several items: one piece each, placed in one step (one undo), all selected
        const ids = await commitItems({ doc, masks: doc.pieces(), mat, seed });
        st.closeDialog();
        st.select(ids);
        st.setUi({ status: `Cut out ${ids.length} pieces — they are all selected: drag them into place together, or one by one.` });
        return;
      }
      const id = await commitCutout({ doc, layerId: editLayer?.id ?? null, mat, seed, newId: idAhead(doc) });
      st.closeDialog();
      st.select([id]);
      st.setUi({ status: editLayer ? 'Cut-out updated.' : `Cut out “${doc.name.replace(/\.[a-z0-9]{2,5}$/i, '')}” — drag it into place on the card.` });
    } catch (e) {
      setAiError(errorMessage(e));
      setCommitting(false);
    }
  };

  /** Closing throws a selection away: it is asked first, on the mat itself, so the sheet stays until the answer (Dialog's own controls ask here). */
  const mayClose = useCallback(() => {
    if (!doc?.edited || committing) return true;
    setConfirmClose('close');
    return false;
  }, [doc, committing]);
  const requestClose = () => {
    if (mayClose()) closeDialog();
  };
  // the question gone, the keyboard goes back to where it was asked from
  const cancelRef = useRef<HTMLDivElement>(null);
  const keepCutting = () => setConfirmClose(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current && !confirmClose) cancelRef.current?.querySelector('button')?.focus({ preventScroll: true });
    asked.current = !!confirmClose;
  }, [confirmClose]);

  /** Another picture on the mat. The kept pieces belong to this one: they are not thrown away without asking. */
  const changePhoto = (id: string | null) => {
    if (doc?.items.length && id !== sourceId) setConfirmClose({ photo: id });
    else setSourceId(id);
  };
  const changePhotoRef = useRef(changePhoto);
  changePhotoRef.current = changePhoto;
  const discard = () => {
    if (!confirmClose || confirmClose === 'close') return closeDialog();
    setConfirmClose(null);
    setSourceId(confirmClose.photo);
  };

  // --- keyboard ----------------------------------------------------------------------------
  const keyState = useRef({ undo, redo, chooseTool, setBrushPx, doc, op, setShowPreview, keep, confirmClose, keepCutting });
  keyState.current = { undo, redo, chooseTool, setBrushPx, doc, op, setShowPreview, keep, confirmClose, keepCutting };
  useEffect(() => {
    // sliders and tick boxes are not typing: the mat's keys keep working after you touch one
    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement &&
      (t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable || (t.tagName === 'INPUT' && !/^(range|checkbox|radio|button)$/i.test((t as HTMLInputElement).type)));
    const onKey = (e: KeyboardEvent) => {
      const k = keyState.current;
      const ctrl = e.ctrlKey || e.metaKey;
      // Escape answers the question whether to throw the pieces away: no
      if (e.key === 'Escape' && k.confirmClose) {
        e.preventDefault();
        e.stopImmediatePropagation();
        k.keepCutting();
        return;
      }
      if (ctrl && (e.key === 'z' || e.key === 'Z')) {
        if (isTyping(e.target)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.shiftKey) k.redo();
        else k.undo();
        return;
      }
      if (ctrl && (e.key === 'y' || e.key === 'Y')) {
        if (isTyping(e.target)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        k.redo();
        return;
      }
      if (isTyping(e.target)) return;
      if (ctrl && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        k.op('Clear selection', (d) => d.mask.data.fill(0));
        return;
      }
      if (ctrl && (e.key === 'i' || e.key === 'I')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        k.op('Invert', (d) => invertMask(d.mask));
        return;
      }
      if (ctrl || e.altKey) return;
      // on a kept piece [ and ] move it down and up, as in the Layers list (not the brush size)
      if ((e.key === '[' || e.key === ']') && e.target instanceof HTMLElement && e.target.matches('.cm-items.can-order .cm-item-pick')) return;
      const t = MAT_TOOLS.find((x) => x.key === e.key.toLowerCase());
      if (t) {
        k.chooseTool(t.id);
        e.stopImmediatePropagation();
        return;
      }
      if (e.key === '[') k.setBrushPx((b) => Math.max(2, Math.round(b / 1.2)));
      else if (e.key === ']') k.setBrushPx((b) => Math.min(BRUSH_MAX_PX, Math.round(b * 1.2 + 1)));
      else if (e.key === 'f' || e.key === 'F') canvasRef.current?.fit();
      else if (e.key === 'p' || e.key === 'P') k.setShowPreview((v) => !v);
      else if (e.key === 'n' || e.key === 'N') k.keep();
      else return;
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  // paste a picture straight onto the mat
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const { files, note } = picturesFromClipboard(e.clipboardData);
      if (!files.length) {
        if (note) {
          e.preventDefault();
          if (hasDocRef.current) setAiError(note);
          else setLoadError(note);
        }
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      const { metas, errors } = await importImages(files);
      if (errors.length) setAiError(errors.join(' '));
      if (metas[0]) changePhotoRef.current(metas[0].id);
    };
    window.addEventListener('paste', onPaste, true);
    return () => window.removeEventListener('paste', onPaste, true);
  }, []);

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = filesFromDataTransfer(e.dataTransfer);
    if (!files.length) return;
    const { metas, errors } = await importImages(files);
    if (errors.length) setAiError(errors.join(' '));
    if (metas[0]) changePhotoRef.current(metas[0].id);
  };

  const importFromDisk = async () => {
    const files = await pickImageFiles(true);
    if (!files.length) return;
    const { metas, errors } = await importImages(files);
    if (errors.length) setAiError(errors.join(' '));
    if (metas[0]) changePhotoRef.current(metas[0].id);
  };

  // --- render ----------------------------------------------------------------------------
  const session = doc?.session ?? null;
  const empty = !bbox;
  /** Pieces the Cut button makes: the kept items plus the selection. */
  const pieceCount = editLayer || !doc ? 1 : doc.items.length + (empty ? 0 : 1);
  const title = editLayer ? `Cutting mat — re-cut “${editLayer.name}”` : 'Cutting mat';
  const cutTool = getCutTool(mat.tool);
  // free height above the cut bar for the left tool strip
  const stripRoom = rootH - barH - 20;
  const compact = stripRoom < 640;
  const veryCompact = stripRoom < 470;
  const aiOff = !segOk && (ai.state === 'online' || ai.state === 'offline');

  /** Where the mat is free: right of the tools and the kept pieces, left of the paper notes. */
  const freeLeft = !doc?.items.length ? 76 : doc.items.length > 3 ? 262 : 172;

  return (
    <Dialog title={title} onClose={closeDialog} mayClose={mayClose} width="95vw" className="cm-dialog">
      <div
        ref={rootRef}
        className={`cm-root ${dragOver ? 'is-drop' : ''}`}
        style={{ ['--cm-bar-h' as string]: `${barH}px`, ['--cm-left' as string]: `${freeLeft}px` } as React.CSSProperties}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={(e) => e.currentTarget === e.target && setDragOver(false)}
        onDrop={onDrop}
      >
        {doc ? (
          <MatCanvas
            ref={canvasRef}
            doc={doc}
            tool={tool}
            brushRadius={brushPx}
            tint={tint}
            showAnts={showAnts}
            showPreview={showPreview}
            preview={showPreview ? preview : null}
            paperColor={look.paper.tint ?? getPaperType(look.paper.type).baseColor}
            marginColor={marginColorFor(look)}
            aiBusy={!!aiBusy}
            insets={{ left: freeLeft, right: 356, top: 30, bottom: barH + 6 }}
            onAiPoint={onAiPoint}
            onAiBox={onAiBox}
            onWand={onWand}
            onLasso={onLasso}
            onStroke={() => undefined}
            onZoom={setZoomPct}
            onHover={onHover}
            onKeys={setByKeys}
            hoverMask={tool === 'ai' && !aiBusy ? hoverMask : null}
          />
        ) : (
          <MatBackdrop />
        )}

        {!doc && (
          <SourcePicker
            loading={loading}
            error={loadError}
            onPick={(id) => setSourceId(id)}
            onImport={importFromDisk}
            onGenerate={() => openGenerate()}
          />
        )}

        {doc && (
          <>
            {/* left tool strip */}
            <Panel className={`cm-tools ${compact ? 'is-compact' : ''}`} seed="mat-tools" tape="none">
              <LevelScope id="dialog:mat-tools" title="Selection tools" level="simple" chip="manual" noun="tools">
              <div className="cm-tools-col" role="toolbar" aria-label="Selection tools">
                {MAT_TOOLS.map((t) => (
                  <Setting key={t.id} level={matToolLevel(t.id, aiOff)} keepWhen={tool === t.id}>
                  <IconButton icon={t.icon} label={t.label} active={tool === t.id} size={compact ? 'sm' : undefined} onClick={() => chooseTool(t.id)} />
                  </Setting>
                ))}
                <div className="cm-tools-sep" />
                <Setting level="simple">
                <IconButton icon="undo" label={doc.undoLabel ? `Undo ${doc.undoLabel} (Ctrl+Z)` : 'Undo'} disabled={!doc.canUndo} size={compact ? 'sm' : undefined} onClick={undo} />
                </Setting>
                <Setting level="simple">
                <IconButton icon="redo" label={doc.redoLabel ? `Redo ${doc.redoLabel} (Ctrl+Shift+Z)` : 'Redo'} disabled={!doc.canRedo} size={compact ? 'sm' : undefined} onClick={redo} />
                </Setting>
                <div className="cm-tools-sep" />
                {!veryCompact && (
                  <Setting level="more">
                    <IconButton icon="zoom-in" label="Zoom in (mouse wheel)" size="sm" onClick={() => canvasRef.current?.zoomBy(1.25)} />
                  </Setting>
                )}
                {!veryCompact && (
                  <Setting level="more">
                    <IconButton icon="zoom-out" label="Zoom out (mouse wheel)" size="sm" onClick={() => canvasRef.current?.zoomBy(0.8)} />
                  </Setting>
                )}
                <Setting level="simple">
                <IconButton icon="fit" label="Fit photo (F)" size="sm" onClick={() => canvasRef.current?.fit()} />
                </Setting>
                <span className="cm-zoom">{zoomPct}%</span>
                <MoreSettings />
              </div>
              </LevelScope>
            </Panel>

            {/* floating status chips on the mat */}
            <div className="cm-float cm-float-top" data-level-chrome="note">
              <AiChip state={ai.state} message={ai.message} prep={prepState} segOk={segOk} warming={modelWarming(ai.health, 'segment')} looking={hintWait && doc?.session === autoPick.current?.s} />
              {aiBusy && (
                <span className="cm-chip cm-chip-busy">
                  <Spinner label={aiBusy} />
                  <IconButton icon="close" size="sm" variant="plain" label="Cancel" onClick={cancelAi} />
                </span>
              )}
            </div>
            {(aiError || note) && (
              <div className={`cm-note ${aiError ? 'is-error' : ''}`} role={aiError ? 'alert' : 'status'} data-level-chrome="note">
                <StickyNote seed="mat-note" color={aiError ? ERROR_PAPER : undefined}>
                <span>{aiError ?? note}</span>
                {!aiError && note && UNDO_NOTES.has(note) && (
                  <Button size="sm" onClick={undo} title="Undo (Ctrl+Z)">
                    Undo
                  </Button>
                )}
                <IconButton icon="close" size="sm" variant="plain" label="Dismiss" onClick={() => (aiError ? setAiError(null) : setNote(null))} />
                </StickyNote>
              </div>
            )}
            <div className="cm-hint" role="status">{(byKeys && KEY_HINTS[tool]) || (tabs && KEY_HINTS[tool] && 'Arrow keys point at something in the photo • Enter does what a click there would') || HINTS[tool]}</div>
            {doc.items.length > 0 && (
              <Setting level="simple">
                <KeptPieces
                  doc={doc}
                  selecting={!empty}
                  onPick={(i) => {
                    cancelAi();
                    doc.editItem(i);
                    setNote(`Piece ${doc.home! + 1} is selected again: change it, then keep it or cut out.`);
                  }}
                  onRemove={(i) => doc.removeItem(i)}
                  onMoved={() => setNote(null)}
                />
              </Setting>
            )}

            {/* right side: paper notes. One scope for them and the cut bar: Simple keeps what every cut-out needs, the rest is
                behind one chip in "Touch up" */}
            <LevelScope id="dialog:mat" title="Cutting mat" level="simple" chip="manual" contains="add or subtract, grow, invert, smooth, view, cut line">
            <div className="cm-side" ref={sideRef}>
              <Panel
                title="Picture"
                className="cm-sec"
                actions={
                  !editLayer && (
                    <Setting level="simple">
                      <Button size="sm" variant="plain" icon="image" onClick={() => changePhoto(null)} title="Choose another picture">
                        Change
                      </Button>
                    </Setting>
                  )
                }
              >
                <div className="cm-pic">
                  <SmallThumb id={doc.assetId} />
                  <div className="cm-pic-meta">
                    <div className="cm-pic-name" title={doc.name}>
                      {doc.name}
                    </div>
                    <div className="cm-muted">
                      {doc.srcW} × {doc.srcH} px
                    </div>
                    {placement && (
                      <div className="cm-muted" title="Printed size of the piece on the card (you can resize it later)">
                        ≈ {(placement.widthMm / 10).toFixed(1)} × {(placement.heightMm / 10).toFixed(1)} cm on the card
                      </div>
                    )}
                  </div>
                </div>
              </Panel>

              <Panel title="AI selection" className="cm-sec" tone="alt">
                {!segOk && (
                  <StickyNote className="cm-offline" seed="mat-offline">
                    {ai.state === 'online' ? aiUnavailableMsg() : AI_OFFLINE_MESSAGE}
                    <div className="cm-muted">You can still cut by hand: draw around the thing with the Lasso, or paint over it with the Brush.</div>
                    {/* `all`: the mat looks for the helper by itself every few seconds */}
                    <Setting level="all">
                      <Button size="sm" icon="refresh" onClick={() => void refreshAiStatus()}>
                        Check again
                      </Button>
                    </Setting>
                  </StickyNote>
                )}
                <div className="cm-row">
                  <Setting level="simple">
                  <Button size="sm" icon="magic" variant="primary" onClick={() => void autoSubject()} disabled={!!aiBusy} title={mattingOk ? 'Let the AI find the main subject' : 'No AI: selects everything that is not the plain background colour'}>
                    {mattingOk ? 'Find the subject' : 'Find the subject (plain background)'}
                  </Button>
                  </Setting>
                  {/* without the AI, Auto subject does exactly this */}
                  <Setting level={mattingOk ? 'simple' : 'more'}>
                  <Button size="sm" onClick={plainBackground} title="Select everything that differs from the plain background colour along the edges (works without AI)">
                    Plain background
                  </Button>
                  </Setting>
                </div>
                {textOk && (
                  <Setting level="more">
                  <div className="cm-row cm-find">
                    <TextInput value={findText} onChange={setFindText} placeholder="Describe it: “the red ball”" ariaLabel="Describe what to find" onEnter={onFind} />
                    <Button size="sm" onClick={onFind} disabled={!findText.trim() || !!aiBusy}>
                      Find
                    </Button>
                  </div>
                  </Setting>
                )}
                {/* a mode other than Add changes what the next click does: then it is never hidden */}
                <Setting level="more" keepWhen={mode !== 'add'}>
                <div className="cm-label">New selections</div>
                <ChoiceChips<CombineMode>
                  ariaLabel="New selections"
                  value={mode}
                  onChange={(m) => {
                    setMode(m);
                    if (doc.session) doc.setSessionMode(m);
                  }}
                  columns={3}
                  options={[
                    { value: 'add', label: 'Add', hint: 'New selections are added (Shift)' },
                    { value: 'subtract', label: 'Subtract', hint: 'New selections are cut away (Alt / Ctrl-click)' },
                    { value: 'replace', label: 'Replace', hint: 'New selections replace the old one' },
                  ]}
                />
                </Setting>
                {session && session.candidates.length > 1 && session.union && (
                  <Setting level="simple">
                  <div className="cm-cands">
                    <div className="cm-label">
                      Found {session.candidates.length - 1} — pick one, several or all:
                    </div>
                    <div className="cm-cand-row is-instances" role="group" aria-label="Things the AI found">
                      {session.candidates.map((c, i) => {
                        const picked = doc.isPicked(i);
                        const all = !(session.picked?.length);
                        // labels only help when the AI found different kinds of things
                        const lbl = session.labels?.[i - 1];
                        const mixed = new Set(session.labels ?? []).size > 1;
                        return (
                          <CandidateThumb
                            key={i}
                            doc={doc}
                            mask={c}
                            zoom={i > 0}
                            active={i === 0 ? all : !all && picked}
                            dimmed={i > 0 && !picked}
                            label={i === 0 ? `All ${session.candidates.length - 1}` : mixed && lbl ? `${i} · ${lbl}` : `${i}`}
                            score={i > 0 ? session.scores[i] : undefined}
                            title={i === 0 ? 'Cut out all of them' : picked && !all ? 'Click to leave this one out' : all ? 'Click to take only this one' : 'Click to add this one'}
                            onClick={() => doc.toggleInstance(i)}
                          />
                        );
                      })}
                    </div>
                  </div>
                  </Setting>
                )}
                {session && session.candidates.length > 1 && !session.union && (
                  <Setting level="simple">
                  <div className="cm-cands">
                    <div className="cm-label">The AI has a few ideas — pick one:</div>
                    <div className="cm-cand-row" role="group" aria-label="Ideas of the AI">
                      {session.candidates.map((c, i) => (
                        <CandidateThumb key={i} doc={doc} mask={c} active={session.chosen === i} score={session.scores[i]} onClick={() => doc.choose(i)} />
                      ))}
                    </div>
                  </div>
                  </Setting>
                )}
                {session && (session.points.length > 0 || session.box) && (
                  <div className="cm-row cm-muted">
                    {session.points.filter((p) => p.label).length} in · {session.points.filter((p) => !p.label).length} out{session.box ? ' · box' : ''}
                    <Setting level="more">
                      <Button size="sm" variant="plain" onClick={() => doc.endSession()} title="Keep this selection and start a fresh AI selection">
                        Done
                      </Button>
                    </Setting>
                  </div>
                )}
              </Panel>

              <Panel title="Touch up" className="cm-sec cm-touch">
                {(tool === 'brush' || tool === 'eraser') && <Setting level="simple"><Slider label="Brush size" fx="brush" value={brushPx} min={2} max={BRUSH_MAX_PX} step={1} onChange={setBrushPx} format={(v) => `${Math.round(v)} px`} /></Setting>}
                {tool === 'wand' && (
                  <>
                    <Setting level="simple">
                    <Slider
                      label="Colour range"
                      fx="tolerance"
                      value={wandTol}
                      min={1}
                      max={100}
                      step={1}
                      onChange={setWandTol}
                      format={(v) => `${Math.round(v)}`}
                      ends={['Exact', 'Similar colours']}
                      hint="How close a colour must be to the one you clicked to be selected"
                    />
                    </Setting>
                    <Setting level="simple">
                    <Toggle label="Only touching pixels" checked={wandContiguous} onChange={setWandContiguous} />
                    </Setting>
                  </>
                )}
                <Setting level="more">
                <div className="cm-row">
                  <Slider label="Grow / shrink by" fx="grow" value={growMm} min={0.2} max={8} step={0.1} onChange={setGrowMm} format={(v) => `${v.toFixed(1)} mm`} />
                </div>
                <div className="cm-row">
                  <Button size="sm" disabled={empty} onClick={() => op(`Grow ${growMm.toFixed(1)} mm`, (d) => growMask(d.mask, growMm * workPxPerMm))}>
                    Grow
                  </Button>
                  <Button size="sm" disabled={empty} onClick={() => op(`Shrink ${growMm.toFixed(1)} mm`, (d) => growMask(d.mask, -growMm * workPxPerMm))}>
                    Shrink
                  </Button>
                </div>
                </Setting>
                {/* whole-selection actions sit above the fine smoothing (impact order) */}
                <div className="cm-row">
                  <Setting level="more">
                    <Button size="sm" disabled={empty} onClick={() => op('Clean specks', (d) => removeSpecks(d.mask, Math.round(d.W * d.H * 0.0004)))} title="Remove stray little islands and pinholes">
                      Clean specks
                    </Button>
                  </Setting>
                  <Setting level="more">
                    <Button size="sm" disabled={empty} onClick={() => op('Fill holes', (d) => fillHoles(d.mask))} title="Fill gaps inside the selection">
                      Fill holes
                    </Button>
                  </Setting>
                  <Setting level="more">
                    <Button size="sm" onClick={() => op('Invert', (d) => invertMask(d.mask))} title="Ctrl+I">
                      Invert
                    </Button>
                  </Setting>
                  <Setting level="more">
                    <Button size="sm" onClick={() => op('Select all', (d) => d.mask.data.fill(255))}>
                      All
                    </Button>
                  </Setting>
                  <Setting level="more">
                    <Button size="sm" variant="danger" disabled={empty} onClick={() => op('Clear selection', (d) => d.mask.data.fill(0))} title="Ctrl+D">
                      Clear
                    </Button>
                  </Setting>
                </div>
                <Setting level="more">
                <Slider label="Feather / smooth outline" fx="feather" value={smoothAmt} min={1} max={12} step={0.5} onChange={setSmoothAmt} format={(v) => v.toFixed(1)} hint="Rounds off jaggies and AI noise in the outline" />
                <div className="cm-row">
                  <Button size="sm" disabled={empty} onClick={() => op('Smooth', (d) => smoothMask(d.mask, smoothAmt * Math.max(1, d.W / 900)))}>
                    Smooth
                  </Button>
                </div>
                </Setting>
                <Setting level="more">
                <div className="cm-row cm-view" role="group" aria-label="View">
                  <span className="cm-label">View</span>
                  {(['blue', 'magenta', 'yellow', 'dim'] as TintId[]).map((t) => {
                    const what = t === 'dim' ? 'Darken what is not selected' : `Tint the selection ${t}`;
                    return <SwatchButton key={t} className={`cm-tint-${t}`} paint={TINT_PAINT[t]} label={what} active={tint === t} onClick={() => setTint(t)} />;
                  })}
                </div>
                </Setting>
                <Setting level="more">
                  <Toggle label="Dotted outline" hint="Moving dotted line around the selection" checked={showAnts} onChange={setShowAnts} />
                </Setting>
                <MoreSettings />
              </Panel>

            </div>

            {/* bottom strip: how it gets cut + commit */}
            <Panel className="cm-cutbar" seed="mat-cutbar" tape="none">
              <div className="cm-cutbar-tools">
                <Setting level="simple">
                <span className="cm-cutbar-title">Cut with</span>
                <ChoiceChips<CutToolId>
                  ariaLabel="Cut with"
                  value={mat.tool}
                  columns={8}
                  onChange={(t) => {
                    setMat((m) => ({ ...m, tool: t, marginMm: marginTouched.current ? m.marginMm : getCutTool(t).defaultMarginMm }));
                  }}
                  options={CUT_TOOLS.map((t) => ({ value: t.id, label: CUT_SHORT[t.id], hint: t.description, icon: CUT_ICON[t.id] }))}
                />
                </Setting>
              </div>
              {/* same names and order as the Cut section: the margin changes the piece most */}
              <div className="cm-cutbar-sliders">
                <Setting level="simple">
                <Slider
                  label="Margin around the subject"
                  fx="margin"
                  value={mat.marginMm}
                  min={MARGIN_MIN_MM}
                  max={MARGIN_MAX_MM}
                  step={0.1}
                  mark={0}
                  ends={['Into the subject', 'Wide border']}
                  onChange={(v) => {
                    marginTouched.current = true;
                    setMat((m) => ({ ...m, marginMm: v }));
                  }}
                  format={formatMarginMm}
                  valueText={marginValueText}
                  hint={`${cutTool.name}: people usually leave about ${cutTool.defaultMarginMm} mm around the subject. Below zero the cut goes inside the outline`}
                />
                </Setting>
                <Setting level="simple">
                <Slider label="Skill" fx="skill" value={mat.skill} min={0} max={1} step={0.01} ends={[SKILL_LADDER[0].name, SKILL_LADDER[SKILL_LADDER.length - 1].name]} onChange={(v) => setMat((m) => ({ ...m, skill: v }))} format={formatSkill} valueText={formatSkill} />
                </Setting>
              </div>
              <div className="cm-cutbar-paper">
                <Setting level="simple">
                <Select<PaperTypeId> label="Printed on" value={mat.paper} onChange={(v) => setMat((m) => ({ ...m, paper: v }))} options={SHELF_PAPERS.map((p) => ({ value: p.id, label: p.name, hint: p.description }))} />
                </Setting>
                <div className="cm-row">
                  {/* switched off it stays in view: the line is missing from the mat for a reason you can see */}
                  <Setting level="more" keepWhen={!showPreview}>
                    <Toggle label="Cut line" checked={showPreview} onChange={setShowPreview} hint="Show where the paper will be cut (P)" />
                  </Setting>
                  <Setting level="more">
                    <Button size="sm" icon="refresh" onClick={() => setSeed(randomSeed())} title="Cut it again: same tool, a new random wobble">
                      New wobble
                    </Button>
                  </Setting>
                </div>
              </div>
              <div className="cm-cutbar-go">
                {confirmClose ? (
                  <div className="cm-confirm" role="alert" data-level-chrome="note">
                    <StickyNote seed="mat-confirm">
                    <span>{doc?.items.length ? `Throw away ${pieceCount > 1 ? `these ${pieceCount} pieces` : 'this piece'}?` : 'Throw away this selection?'}</span>
                    <Button size="sm" autoFocus onClick={keepCutting}>
                      Keep cutting
                    </Button>
                    <Button size="sm" variant="danger" onClick={discard}>
                      Discard
                    </Button>
                    </StickyNote>
                  </div>
                ) : (
                  <>
                    {/* one group: finish this selection, by cutting it out now or by keeping it and selecting another */}
                    <Setting level="simple">
                    <div className="cm-go-row">
                      {!editLayer && !empty && (
                        <Button size="sm" icon="plus" onClick={keep} title="Keep this as a piece of its own, and select the next thing in this photo (N)">
                          Keep this, select another
                        </Button>
                      )}
                      <Button variant="primary" size="lg" icon="scissors" disabled={!canCommit} onClick={() => void commit()}>
                        {committing ? 'Cutting…' : editLayer ? 'Re-cut it' : pieceCount > 1 ? `Cut out ${pieceCount} pieces` : empty && !doc?.items.length ? 'Cut out the whole photo' : 'Cut it out & place on card'}
                      </Button>
                    </div>
                    </Setting>
                    <div className="cm-cutbar-sub">
                      {previewError ? `Cut preview unavailable: ${previewError}` : isStyleDefault(mat, styleLook) ? 'Following the project style' : 'Custom for this piece'}
                      <Setting level="simple">
                        <div ref={cancelRef}>
                          <Button size="sm" variant="plain" onClick={requestClose}>
                            {args.returnTo === 'generate' ? 'Back to the AI pictures' : 'Cancel'}
                          </Button>
                        </div>
                      </Setting>
                    </div>
                  </>
                )}
              </div>
            </Panel>
            </LevelScope>
          </>
        )}
        {dragOver && <div className="cm-dropzone">Drop the picture on the mat</div>}
      </div>
    </Dialog>
  );
}

/**
 * The colour the cut margin round the subject will have on the card (mirrors build/rasterize):
 * null when the margin shows the photo itself.
 */
function marginColorFor(look: PieceLook): string | null {
  const mode = look.cut.marginFill;
  if (mode === 'source' || mode === 'subject' || look.cut.marginMm <= 0) return null;
  const paper = getPaperType(look.paper.type);
  if (mode === 'paper') return look.paper.tint ?? paper.baseColor;
  const white = paper.dyedThrough ? '#f7f5ef' : paper.coreColor;
  const n = parseInt(white.slice(1), 16);
  const lum = (((n >> 16) & 255) + ((n >> 8) & 255) + (n & 255)) / 3;
  return lum < 200 ? '#f7f5ef' : white;
}

/** The AI helper's automatic subject matte for the working image (one byte per working px). */
async function fetchSubjectMatte(doc: MatDoc): Promise<Uint8Array> {
  const b64 = await matting(await doc.workingBlob());
  return (await b64PngToMask(b64, doc.W, doc.H)).data;
}

/** Resolves like `p`, but rejects with an 'aborted' AiError as soon as `signal` fires (p keeps running). */
function untilAborted<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new AiErrorClass('aborted', 'Cancelled'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new AiErrorClass('aborted', 'Cancelled'));
    signal.addEventListener('abort', onAbort, { once: true });
    p.then(
      (v) => {
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener('abort', onAbort);
        reject(e);
      },
    );
  });
}

function isStyleDefault(m: MatLook, s: ReturnType<typeof styleImageLook>): boolean {
  return m.tool === s.cut.tool && Math.abs(m.skill - s.cut.skill) < 1e-6 && Math.abs(m.marginMm - s.cut.marginMm) < 1e-6 && m.paper === s.paper.type;
}

/** The mouse rests this long before the hover preview asks the AI. */
const HOVER_REST_MS = 80;
/** A hover preview slower than this (median of 3) switches itself off: an outline that lags the mouse misleads. */
const HOVER_MAX_MS = 150;

/** The colours of "View" as paint samples (MatCanvas draws with its own, see-through, values). */
const TINT_PAINT: Record<TintId, string> = { blue: '#248cff', magenta: '#ff24a8', yellow: '#ffd600', dim: 'linear-gradient(90deg, #0b1d14 50%, #e8e2d0 50%)' };

function AiChip(props: { state: string; message: string; prep: string; segOk: boolean; warming?: boolean; looking?: boolean }) {
  const { state, prep, segOk } = props;
  let cls = 'is-off', text = 'AI helper offline';
  if (state === 'unknown' || state === 'checking') {
    cls = 'is-wait';
    text = 'Looking for the AI helper…';
  } else if (state === 'online' && !segOk) {
    cls = 'is-warn';
    text = 'AI selection not installed';
  } else if (state === 'online' && prep === 'error') {
    // preparing the photo failed: say so instead of "running"
    cls = 'is-warn';
    text = 'AI selection unavailable: select by hand';
  } else if (state === 'online') {
    cls = prep === 'ready' && !props.looking ? 'is-on' : 'is-wait';
    text =
      prep === 'preparing'
        ? props.warming
          ? 'Warming up the AI (first time after start)…'
          : 'AI is studying the photo…'
        : prep === 'ready'
          ? props.looking
            ? 'AI is looking for the whole thing…'
            : 'AI ready — click the subject'
          : props.warming
            ? 'AI is warming up…'
            : 'AI helper running';
  }
  return (
    <span className={`cm-chip cm-ai ${cls}`} title={props.message}>
      <span className="cm-dot" />
      {text}
    </span>
  );
}

function SmallThumb(props: { id: string }) {
  const url = useThumb(props.id, 160);
  return <div className="cm-thumb">{url ? <img src={url} alt="" /> : <Spinner />}</div>;
}

function CandidateThumb(props: {
  doc: MatDoc;
  mask: Uint8Array;
  active: boolean;
  dimmed?: boolean;
  label?: string;
  title?: string;
  score?: number;
  /** Show a square around the selected part (instances: each one is small in the whole picture). */
  zoom?: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const { doc, mask } = props;
    // source region (working px): the whole picture, or a padded square around the selection
    let rx = 0, ry = 0, rw = doc.W, rh = doc.H;
    const b = props.zoom ? maskBBox({ width: doc.W, height: doc.H, data: mask }) : null;
    if (b) {
      const side = Math.min(Math.max(doc.W, doc.H), Math.max(b.x1 - b.x0, b.y1 - b.y0) * 1.5 + 16);
      rw = Math.min(doc.W, side);
      rh = Math.min(doc.H, side);
      rx = Math.max(0, Math.min(doc.W - rw, (b.x0 + b.x1) / 2 - rw / 2));
      ry = Math.max(0, Math.min(doc.H - rh, (b.y0 + b.y1) / 2 - rh / 2));
    }
    const s = props.zoom ? Math.min(64 / rw, 64 / rh) : Math.min(84 / rw, 64 / rh);
    const w = Math.max(1, Math.round(rw * s)), h = Math.max(1, Math.round(rh * s));
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    const k = doc.bitmap.width / doc.W; // bitmap px per working px
    g.drawImage(doc.bitmap, rx * k, ry * k, rw * k, rh * k, 0, 0, w, h);
    // dim what is not selected (sampled straight at thumbnail size: up to 9 thumbs of a 2048 px mask)
    const sm = new OffscreenCanvas(w, h);
    const sg = sm.getContext('2d')!;
    const id = sg.createImageData(w, h);
    const sx = rw / w, sy = rh / h;
    for (let y = 0, j = 0; y < h; y++) {
      const row = Math.min(doc.H - 1, Math.floor(ry + (y + 0.5) * sy)) * doc.W;
      for (let x = 0; x < w; x++, j += 4) {
        id.data[j] = 10;
        id.data[j + 1] = 30;
        id.data[j + 2] = 20;
        id.data[j + 3] = 255 - mask[row + Math.min(doc.W - 1, Math.floor(rx + (x + 0.5) * sx))];
      }
    }
    sg.putImageData(id, 0, 0);
    g.globalAlpha = 0.78;
    g.drawImage(sm, 0, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.mask, props.zoom]);
  const conf = props.score != null ? `AI confidence ${(props.score * 100).toFixed(0)}%` : '';
  return (
    <PrintButton className={`cm-cand ${props.dimmed ? 'is-dimmed' : ''}`} seed={props.label ?? props.score} active={props.active} onClick={props.onClick} title={[props.title, conf].filter(Boolean).join(' · ') || undefined}>
      <canvas ref={ref} />
      {props.label ? <span className="cm-cand-label">{props.label}</span> : props.score != null && <span>{Math.round(props.score * 100)}%</span>}
    </PrintButton>
  );
}

function SourcePicker(props: { loading: boolean; error: string | null; onPick: (id: string) => void; onImport: () => void; onGenerate: () => void }) {
  const project = useStore((s) => s.project);
  const pics = pictureAssets(project);
  return (
    <LevelScope id="dialog:mat-picker" title="Choose a picture" level="simple" chip="none">
    <div className="cm-picker">
      <Panel title="What are we cutting out?" className="cm-picker-panel">
        {props.loading && <Spinner label="Laying the picture on the mat…" />}
        {props.error && <div className="cm-note is-error cm-note-inline" role="alert"><StickyNote color={ERROR_PAPER}>{props.error}</StickyNote></div>}
        <div className="cm-row">
          <Setting level="simple">
            <Button variant="primary" icon="open" onClick={props.onImport}>
              Import photos…
            </Button>
          </Setting>
          <Setting level="simple">
            <Button icon="sparkle" onClick={props.onGenerate}>
              Make a picture with AI…
            </Button>
          </Setting>
        </div>
        <div className="cm-muted">…or paste a picture (Ctrl+V), or drop photo files onto the mat.</div>
        {pics.length > 0 && (
          <Setting level="simple">
            <div className="cm-label">Pictures in this project</div>
            <div className="cm-picker-grid">
              {pics.map((a) => (
                <PickerItem key={a.id} id={a.id} name={a.name} kind={a.kind} onPick={props.onPick} />
              ))}
            </div>
          </Setting>
        )}
      </Panel>
    </div>
    </LevelScope>
  );
}

function PickerItem(props: { id: string; name: string; kind: string; onPick: (id: string) => void }) {
  const url = useThumb(props.id, 200);
  const missing = !getAssetMeta(props.id);
  return (
    <PrintButton className="cm-print" onClick={() => props.onPick(props.id)} disabled={missing} title={missing ? 'File not loaded' : `Cut out ${props.name}`}>
      <span className="cm-print-img">{url ? <img src={url} alt="" /> : <Spinner />}</span>
      <span className="cm-print-name">
        {props.kind === 'generated' ? '✦ ' : ''}
        {props.name}
      </span>
    </PrintButton>
  );
}
