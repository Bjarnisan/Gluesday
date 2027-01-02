/**
 * Properties of the selected piece(s): transform, height, cut, paper, glue, and the kind-specific
 * sections. Multi-selection edits apply to all selected pieces. OWNER: panels/viewport agent.
 */
import { allInSight } from './outOfSight';
import { isSnipped } from '../../snowflake/ops';
import { lazy, memo, Suspense, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { GlueLayer, Layer, LookOverrides, PieceLook, Project } from '../../model/types';
import { useStore } from '../../state/store';
import { mirrorLayer, setScaleEdit } from '../../state/recutRules';
import { isPieceLayer } from '../../build/builder';
import { effectiveElevationMm, engine } from '../../engine/Engine';
import { defaultPressing } from '../../glue/contact';
import { layerFrame } from '../viewport/geometry';
import { edgeGeometry, stretchSingle } from '../viewport/stretch';
import { getStyle, STYLES } from '../../model/styles';
import { mmToPx, pxToMm } from '../../model/units';
import { Button, Panel, Select, Slider, Toggle } from '../kit';
import { AnewContext } from '../kit/anew';
import { canStickOut, sticksOut } from '../../model/cardShapes';
import { crossesEdge, setPieceOverEdge } from '../cardShape/ops';
import { OVER_EDGE_ONE } from '../cardShape/words';
import { NumField, Row, Section } from './controls';
import { CutSection, GlueSection, PaperSection } from './LookSections';
import { GlueProps, ImageProps, ShapeProps, TapeProps, TextProps } from './KindProps';
import { StickerSection } from './StickerSection';
import { GrainSection } from './GrainSection';
import { GlitterProps } from '../../glitter/ui/GlitterProps';
import { CraftProps } from '../../craftbox/ui';
import { PostRow } from '../../post/PostRow';
import { editLayers, effectiveLook, KIND_LABEL, sameLayerExceptTransform } from './layerOps';
import { GroupCard, GroupPosition } from './GroupCard';
import { HoldNote } from './HoldNote';
import { CostZone } from './CostZone';
import { COST_WORDS, moveCost, type MoveCost } from '../../state/moveCost';
import { BehindSection } from '../candle/CandleControls';
import { isBehind, isWindow } from '../../model/candle';
import { hasMechanism } from '../../mech/tag';
import { JumpStrip } from './JumpStrip';
import { usePanelView } from './panelPick';
import { Setting } from '../level/Setting';
import { LevelRoot } from '../level/LevelRoot';
import { heightSectionLevel, isDepthStyle } from './heightLevel';
import { deg as fmtDeg, mm } from './format';
import { WhoContext } from './who';

const r2d = (r: number) => (r * 180) / Math.PI;
const d2r = (d: number) => (d * Math.PI) / 180;

/**
 * Section order under the kind section: measured impact x how often the PANEL is used. Paper
 * changes the picture most on every kind of piece, then Cut; Position (Size is the biggest single change, but pieces
 * are usually moved, scaled and turned on the card itself) beats Glue and Height by about 100x; Glue and Height
 * start folded on flat styles. Swap entries here to change the order.
 */
const MechPanel = lazy(() => import('../../mech/ui/MechPanel'));

export const PROPS_SECTION_ORDER = ['paper', 'cut', 'position', 'glue', 'height'] as const;

/** Scope ids of the sections in panel order, for the footnote (the Position section's scope id is "transform"). */
const FOOTNOTE_ORDER = PROPS_SECTION_ORDER.map((s) => (s === 'position' ? 'transform' : s));

/** Middle of a glue layer's strokes (layer-local px). */
function strokesCentre(l: GlueLayer): [number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of l.strokes)
    for (const [x, y] of s.points) {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  return isFinite(x0) ? [(x0 + x1) / 2, (y0 + y1) / 2] : [0, 0];
}

// ---------------------------------------------------------------------------------------------
// Re-render only what changed: dragging a piece rewrites its transform ~60×/s, which must not
// rebuild the cut / paper / glue chip grids or the font picker every time. (immer keeps the
// identity of everything that didn't change, so identity checks are enough.)
// ---------------------------------------------------------------------------------------------

export function sameLooks(a: Layer[], b: Layer[]): boolean {
  // (lettering: the font's look defaults are part of the shown look)
  const font = (l: Layer) => (l.kind === 'text' ? l.fontId : '');
  return a.length === b.length && a.every((l, i) => l.id === b[i].id && l.kind === b[i].kind && l.look === b[i].look && l.seed === b[i].seed && font(l) === font(b[i]));
}

type LookProps = { project: Pick<Project, 'styleId' | 'pieceDefaults'>; layers: Layer[] };
/**
 * Cut, Paper and Glue (and Height) redraw when the style, the card-wide piece defaults (a Follow row shows the default's
 * value) or a piece's look, kind, seed or font change; not when only a piece moves. `pieceDefaults` keeps its identity
 * while untouched (immer), so an identity check is enough.
 */
export const lookEqual = (a: LookProps, b: LookProps) => a.project.styleId === b.project.styleId && a.project.pieceDefaults === b.project.pieceDefaults && sameLooks(a.layers, b.layers);

const sameValues = (a: object, b: object, but?: string): boolean => {
  const ka = Object.keys(a) as (keyof typeof a)[];
  return ka.length === Object.keys(b).length && ka.every((k) => k in b && (k === but || a[k] === b[k]));
};
/**
 * The same pieces; or one piece and another one (whom a control edits is asked when it is used: who.ts) of the same `sort`: what the part of
 * the panel makes of the kind of piece.
 */
const alike = (a: readonly Layer[], b: readonly Layer[], sort: (l: Layer) => unknown = () => ''): boolean => a.length === b.length && a.every((l, i) => (a.length === 1 ? sort(l) === sort(b[i]) : l.id === b[i].id));
/**
 * The pieces' looks differ, but not in what this part of the panel shows: the values in force are the same, and so is what the piece has of
 * its own there (the marks "differs from the style"). A slider in Cut then leaves Paper and Glue alone, unless it really changes them (a
 * neater hand takes better paper and glue), and another piece that is cut and glued alike leaves all of them. (The seed of the cut is
 * nowhere shown.)
 */
function sameShown(a: LookProps, b: LookProps, own: keyof LookOverrides, shows: (look: PieceLook) => object, sort: (l: Layer) => unknown): boolean {
  if (a.project.styleId !== b.project.styleId || a.project.pieceDefaults !== b.project.pieceDefaults || (a.project as Project).sheets !== (b.project as Project).sheets || !alike(a.layers, b.layers, sort)) return false;
  return a.layers.every((l, i) => {
    const m = b.layers[i];
    return l === m || (sameValues(l.look[own] ?? {}, m.look[own] ?? {}, 'seed') && sameValues(shows(effectiveLook(a.project, l)), shows(effectiveLook(b.project, m)), 'seed'));
  });
}
const CutSectionM = memo(CutSection, (a, b) => lookEqual(a, b) || sameShown(a, b, 'cut', (look) => look.cut, (l) => l.kind));
// (the White border slider stands in this section and reads the layer itself, not its look)
const PaperSectionM = memo(PaperSection, (a, b) => (lookEqual(a, b) || sameShown(a, b, 'paper', (look) => look.paper, (l) => l.kind === 'image')) && a.layers.every((l, i) => (l as { printBorderMm?: number }).printBorderMm === (b.layers[i] as { printBorderMm?: number }).printBorderMm));
// (how hard a piece is pressed down goes by the skill it is cut with, until it is set)
const GlueSectionM = memo(GlueSection, (a, b) => lookEqual(a, b) || sameShown(a, b, 'glue', ({ glue, cut: { skill: ladder } }) => ({ ...glue, pressing: glue.pressing ?? defaultPressing(ladder) }), (l) => l.kind === 'shape'));

type KindP<L extends Layer> = { project: Project; layer: L };
function kindEqual<L extends Layer>(a: KindP<L>, b: KindP<L>): boolean {
  return a.project.styleId === b.project.styleId && a.project.pieceDefaults === b.project.pieceDefaults && a.project.canvas === b.project.canvas && sameLayerExceptTransform(a.layer, b.layer);
}
const TextPropsM = memo(TextProps, kindEqual);
// (shape sizes are shown as on the card, i.e. × scale)
// (of its look only the sheet it is cut from: for the colour)
const ShapePropsM = memo(ShapeProps, (a, b) => kindEqual(a, a.layer.look.paper === b.layer.look.paper ? { ...b, layer: { ...b.layer, look: a.layer.look } } : b) && a.layer.transform.scale === b.layer.transform.scale && a.layer.transform.aspect === b.layer.transform.aspect);
const TapePropsM = memo(TapeProps, (a, b) => sameLayerExceptTransform(a.layer, b.layer));
const GluePropsM = memo(GlueProps, (a, b) => sameLayerExceptTransform(a.layer, b.layer));
const ImagePropsM = memo(
  ImageProps,
  (a, b) =>
    kindEqual(a, b) && a.layer.transform.scale === b.layer.transform.scale && a.layer.transform.aspect === b.layer.transform.aspect && a.project.assets === b.project.assets,
);

// (these three show one field of their own each)
const StickerSectionM = memo(StickerSection, (a, b) => a.layer.kind === b.layer.kind && !a.layer.sticker === !b.layer.sticker && sameValues(a.layer.sticker ?? {}, b.layer.sticker ?? {}));
const GrainSectionM = memo(GrainSection, (a, b) => alike(a.layers, b.layers) && a.layers.every((l, i) => l.grainAngle === b.layers[i].grainAngle));
const BehindSectionM = memo(BehindSection, (a, b) => alike(a.layers, b.layers) && a.layers.every((l, i) => isBehind(l) === isBehind(b.layers[i])));

/** "Keep proportions" of the Width / Height fields: a session preference (on at the start), shared by every piece. */
let keepProportionsPref = true;

/** Re-renders when the layer finishes a (re)build: its frame (and so its size in mm) comes from the built pieces. */
function useBuildTick(layerId: string): void {
  const [, setN] = useState(0);
  useEffect(
    () =>
      engine.builder.onBuilt((id) => {
        if (id === layerId) setN((n) => n + 1);
      }),
    [layerId],
  );
}

/**
 * Width and Height of a photo / lettering / paper shape in mm, as drawn on the card (the size of its selection frame, the
 * same one the edge handles show while dragging). "Keep proportions" (on at the start): editing one scales the whole
 * piece, otherwise only that dimension changes, exactly as the edge handles do (scale / aspect, see viewport/stretch.ts).
 * The piece's centre stays where it is.
 */
function SizeFields(props: { project: Project; layer: Layer }) {
  const { project, layer } = props;
  const dpi = project.canvas.dpi;
  const [keep, setKeepState] = useState(keepProportionsPref);
  useBuildTick(layer.id);
  const frame = layerFrame(project, layer);
  // right edge = the width, bottom edge = the height (stretchSingle works from one edge of the frame)
  const gw = frame ? edgeGeometry(frame.corners, 1) : null;
  const gh = frame ? edgeGeometry(frame.corners, 2) : null;
  if (!gw || !gh) return null;
  const t = layer.transform;
  const resize = (axis: 'w' | 'h', mmValue: number) => {
    const g = axis === 'w' ? gw : gh;
    const cur = axis === 'w' ? gw.w : gh.h;
    if (!(cur > 1e-6)) return;
    // Alt = about the centre: the edge travels half the change
    const r = stretchSingle({ x: t.x, y: t.y, rotation: t.rotation, scale: t.scale, aspect: t.aspect ?? 1 }, g, (mmToPx(mmValue, dpi) - cur) / 2, { shift: keep, alt: true });
    editLayers(
      [layer.id],
      (l) => {
        l.transform.x = r.x;
        l.transform.y = r.y;
        setScaleEdit(l as Layer, r.scale); // inside +-13 % of the cut scale the cut is only magnified; beyond it, one re-cut
        if (r.aspect === undefined) delete l.transform.aspect;
        else l.transform.aspect = r.aspect;
      },
      'Resize',
      'xf-size',
    );
  };
  return (
    <>
      {/* level: behind the chip. A beginner sizes a piece on the card (its corner and side handles) or with Size; typed
          millimetres are for matching something */}
      <Setting level="more">
      <Row>
        <NumField label="Width" suffix="mm" value={pxToMm(gw.w, dpi)} min={1} step={1} onChange={(v) => resize('w', v)} hint="Width of the piece on the card (or drag the chips on its left and right sides)" />
        <NumField label="Height" suffix="mm" value={pxToMm(gh.h, dpi)} min={1} step={1} onChange={(v) => resize('h', v)} hint="Height of the piece on the card (or drag the chips on its top and bottom sides)" />
      </Row>
      </Setting>
      <Setting level="more">
      <div className="pp-frow">
        <Toggle
          label="Keep proportions"
          checked={keep}
          onChange={(v) => {
            keepProportionsPref = v;
            setKeepState(v);
          }}
        />
      </div>
      </Setting>
    </>
  );
}

/** (a piece over the card's edge: CUT-193) */
function TransformSection(props: { project: Project; layer: Layer; /** What moving it costs (state/moveCost.ts), when it is stuck down. */ peels: MoveCost | undefined; /** It reaches over the card's edge as it is cut now. */ crosses: boolean }) {
  const { project, layer, peels, crosses } = props;
  const t = layer.transform;
  const dpi = project.canvas.dpi;
  const ids = [layer.id];
  const set = (recipe: (l: Layer) => void, label: string, key: string) => editLayers(ids, (l) => recipe(l as Layer), label, `xf-${key}`);
  const glue = layer.kind === 'glue';
  const tape = layer.kind === 'tape';
  const deg = Math.round(r2d(t.rotation) * 10) / 10;
  // glue layers: the transform is just an offset of the painted strokes; show their middle instead
  const [ox, oy] = layer.kind === 'glue' ? strokesCentre(layer) : [0, 0];
  // order: Size (the biggest single change), X / Y, Rotation, Flip + Straighten (plan 1.5)
  return (
    <Section title="Position" id="transform" level={glue ? 'all' : 'simple'} collapsible className="pp-transform">
      {/* (DOC-100: the settings here that lift a stuck piece say so first) */}
      {peels && (
        <p className="pp-peels" data-testid="peels-sign" data-level-chrome="status" title={`Moving, turning or flipping it: ${COST_WORDS[peels].toLowerCase()}. Undo puts it back.`}>
          Moving, turning or a big resize peels it off
        </p>
      )}
      {!glue && !tape && layer.kind !== 'craft' && (
        <Setting level="simple">
        <CostZone key={layer.id} layer={layer} resize>
        <Slider
          label="Size"
          fx="size"
          value={Math.round(t.scale * 1000) / 10}
          min={5}
          max={300}
          step={0.5}
          format={(v) => `${v.toFixed(0)}%`}
          hint="Uniform scale of the piece (cutting detail is kept at real-world size)"
          onChange={(v) => set((l) => void setScaleEdit(l, Math.max(0.02, v / 100)), 'Scale', 'scale')}
        />
        </CostZone>
        </Setting>
      )}
      {isPieceLayer(layer) && <SizeFields project={project} layer={layer} />}
      <Setting level="more">
      <Row>
        <NumField
          label="X"
          suffix="mm"
          value={pxToMm(t.x + ox, dpi)}
          step={1}
          onChange={(v) => set((l) => void (l.transform.x = mmToPx(v, dpi) - ox), 'Move', 'x')}
          hint="Distance of the piece's centre from the left edge of the card"
        />
        <NumField
          label="Y"
          suffix="mm"
          value={pxToMm(t.y + oy, dpi)}
          step={1}
          onChange={(v) => set((l) => void (l.transform.y = mmToPx(v, dpi) - oy), 'Move', 'y')}
          hint="Distance of the piece's centre from the top edge of the card"
        />
      </Row>
      </Setting>
      {!glue && (
        <Setting level="simple">
        <CostZone key={layer.id} layer={layer}>
        <Slider
          label="Rotation"
          fx="rotation"
          value={deg}
          min={-180}
          max={180}
          step={0.1}
          format={fmtDeg}
          hint="Turn the piece (or drag the round handle on the card)"
          onChange={(v) => set((l) => void (l.transform.rotation = d2r(v)), 'Rotate', 'rot')}
        />
        </CostZone>
        </Setting>
      )}
      {!glue && (
        <Setting level="more">
        <div className="pp-frow">
          <Toggle label="Flipped (mirror)" checked={t.flipX} onChange={(v) => set((l) => void (l.transform.flipX !== v && (l.transform.flipX = mirrorLayer(l).transform.flipX)), 'Flip', 'flip')} />
          <Button
            size="sm"
            variant="plain"
            disabled={t.rotation === 0 && (tape || (t.scale === 1 && t.aspect === undefined))}
            onClick={() =>
              editLayers(ids, (l) => {
                l.transform.rotation = 0;
                if (l.kind !== 'tape') {
                  setScaleEdit(l as Layer, 1);
                  delete l.transform.aspect;
                }
              }, 'Straighten')
            }
            title="Rotation 0°, size 100%, no stretch"
          >
            Straighten
          </Button>
        </div>
        </Setting>
      )}
      {/* (in Simple only while it matters: the piece reaches over the edge) */}
      {canStickOut(layer) && (
        <Setting level="more" changed={!!layer.overEdge} keepWhen={!!layer.overEdge || crosses}>
          <Select label="Over the card’s edge" value={sticksOut(project, layer) ? 'out' : 'cut'} options={OVER_EDGE_ONE} onChange={(v) => setPieceOverEdge(ids, v)} />
        </Setting>
      )}
    </Section>
  );
}

/**
 * Place, size and turn read the piece (not how it is cut, printed or glued: what that means for a move comes in as `peels`), the card's
 * size and its edge; the size in mm comes from the built piece (SizeFields asks for that itself).
 */
const TransformSectionM = memo(TransformSection, (a, b) => a.peels === b.peels && a.crosses === b.crosses && a.project.id === b.project.id && a.project.canvas === b.project.canvas && a.project.background === b.project.background && a.layer.transform === b.layer.transform && sameLayerExceptTransform(a.layer, { ...b.layer, look: a.layer.look } as Layer));

function HeightSection(props: { project: Project; layers: Layer[] }) {
  const { project, layers } = props;
  const style = getStyle(project.styleId);
  const first = layers[0];
  const eff = effectiveElevationMm(project, first);
  // changed by hand: not the height a new piece gets in this style (nor in any other: a style switch keeps a piece's height)
  const changed = layers.some((l) => !STYLES.some((s) => Math.abs(s.defaultElevationMm - l.elevationMm) < 1e-6));
  // (one control, little effect on flat styles: it starts folded there; a clicked caret wins)
  return (
    // owner answer interface-height-simple: Simple shows Height on depth styles (2.5D and the like); flat styles keep it under
    // All settings. The style decides, never the skill (ui/panels/heightLevel.ts).
    <Section title="Height" id="height" level={heightSectionLevel(style)} sectionChanged={changed} collapsible defaultCollapsed={!isDepthStyle(style)} className="pp-height">
      <Setting level="simple">
        <Slider
          label="Raised above the card"
          fx="raised"
          value={first.elevationMm}
          min={0}
          max={10}
          step={0.05}
          format={mm}
          hint="Height of this piece above whatever it is glued onto"
          onChange={(v) => editLayers(layers.map((l) => l.id), (l) => void (l.elevationMm = v), 'Height', 'height')}
        />
      </Setting>
      <p className="pp-desc">
        Higher pieces cast longer, softer shadows onto what is underneath — like sticking them on foam pads. The <b>{style.name}</b> style multiplies height by{' '}
        {style.depthScale}× (now ≈ {mm(eff)} incl. glue).
      </p>
    </Section>
  );
}

// (of a look only what it is stuck down with, and that is in the height it comes to)
const HeightSectionM = memo(
  HeightSection,
  (a, b) =>
    a.project.styleId === b.project.styleId && alike(a.layers, b.layers) && a.layers.every((l, i) => l.elevationMm === b.layers[i].elevationMm) &&
    effectiveElevationMm(a.project, a.layers[0]) === effectiveElevationMm(b.project, b.layers[0]),
);

/**
 * The panel stays when another piece is picked, for what is the same: making a whole panel anew for every pick took most of the time a pick
 * takes. What holds something of the piece before is made anew all the same (kit/anew.ts; the words and the craft box as a whole). Two
 * things have to be as if everything were: the keyboard is no longer in the panel (else the arrow keys would set a setting of the new
 * piece, where they move that piece), and nothing glides from the old piece's look to the new one's.
 */
function useStay(body: RefObject<HTMLDivElement | null>, piece: string): void {
  const was = useRef(piece);
  useLayoutEffect(() => {
    const el = body.current;
    if (was.current === piece || !el) return void (was.current = piece);
    was.current = piece;
    const at = document.activeElement;
    if (at instanceof HTMLElement && el.contains(at)) at.blur();
    // (asked for, not switched off for all: a rule for every element of the panel took as long as making it anew)
    for (const a of el.getAnimations?.({ subtree: true }) ?? []) if (a instanceof CSSTransition) a.finish();
  }, [body, piece]);
}

export function PropertiesPanel() {
  const { project, selection } = usePanelView(); // (one frame behind the outline on the card)
  const layers = project.layers.filter((l) => selection.includes(l.id));
  // A different kind of piece has different sections: start at the top. (Same kind keeps the
  // scroll position, so e.g. the paper of two pieces can be compared.)
  const kindKey = layers.length === 1 ? layers[0].kind : layers.length ? 'multi' : 'none';
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const sc = anchor.current?.closest('.rp-props');
    if (sc) sc.scrollTop = 0;
  }, [kindKey]);
  const piece = layers.length === 1 ? layers[0].id : 'multi';
  const body = useRef<HTMLDivElement>(null);
  useStay(body, piece);
  const [who] = useState(() => ({ id: piece }));
  useLayoutEffect(() => void (who.id = piece), [who, piece]);
  // (a sheet that is left out is as tall as with the piece before, and would push the others about when it comes back)
  useLayoutEffect(allInSight, [piece, kindKey]);
  const marker = <span ref={anchor} className="pp-anchor" aria-hidden />;
  if (!layers.length) {
    return (
      <>
        {marker}
        <Panel tone="note" className="pp-none" seed="pp-none">
          <p>Click a piece on the card (or in the list) to change how it is cut, printed and glued.</p>
          <p className="pp-soft">Shift-click picks several — changes then apply to all of them. Drag on empty card to lasso-select. Right-click a piece for more.</p>
          <GroupCard project={project} selection={selection} />
        </Panel>
      </>
    );
  }
  const single = layers.length === 1 ? layers[0] : null;
  // (handwriting is ink: no paper, cut, glue or height to set)
  const pieces = layers.filter((l) => isPieceLayer(l) && !(l.kind === 'text' && l.written));
  // (a window has an edge that was cut, and nothing else of a piece of paper)
  const papers = pieces.filter((l) => !isWindow(l));
  // (a snipped snowflake is already cut: no cut tool runs over it)
  const toCut = pieces.filter((l) => !isSnipped(l));
  return (
    <AnewContext.Provider value={piece}>
    <WhoContext.Provider value={who}>
    <div className="pp" key={single ? 'one' : 'multi'} ref={body}>
      <LevelRoot id="props" sectionOrder={FOOTNOTE_ORDER}>
      {marker}
      <GroupCard project={project} selection={selection} />
      {!(single?.kind === 'text' && single.written) && !(single && (isWindow(single) || isBehind(single))) && <HoldNote project={project} layers={layers} />}
      {hasMechanism(project.layers) && (
        <Suspense fallback={null}>
          <MechPanel key={piece} project={project} layers={layers} />
        </Suspense>
      )}
      {!(single && isWindow(single)) && <JumpStrip layers={layers} />}
      {/* the kind's own section first: the beginner's primary input (the text box, the shape, the photo) */}
      {single?.kind === 'text' && <TextPropsM key={piece} project={project} layer={single} />}
      {single?.kind === 'image' && <ImagePropsM project={project} layer={single} />}
      {single?.kind === 'shape' && <ShapePropsM project={project} layer={single} />}
      {(single?.kind === 'image' || single?.kind === 'shape' || single?.kind === 'text') && !isWindow(single) && <StickerSectionM layer={single} />}
      {papers.length > 0 && <GrainSectionM layers={papers} />}
      {papers.length > 0 && papers.length === layers.length && <BehindSectionM layers={papers} />}
      {single?.kind === 'tape' && <TapePropsM layer={single} />}
      {single?.kind === 'glue' && <GluePropsM layer={single} />}
      {single?.kind === 'glitter' && <GlitterProps key={piece} layer={single} />}
      {single?.kind === 'craft' && (single.craft === 'post' ? <PostRow key={piece} project={project} /> : <CraftProps key={piece} layer={single} />)}
      {PROPS_SECTION_ORDER.map((s) =>
        s === 'paper' ? (
          papers.length > 0 && <PaperSectionM key={s} project={project} layers={papers} />
        ) : s === 'cut' ? (
          toCut.length > 0 && <CutSectionM key={s} project={project} layers={toCut} />
        ) : s === 'position' ? (
          // (a glitter layer has no position: its deposit is in absolute card mm and it is skipped by every move)
          single ? single.kind !== 'glitter' && <TransformSectionM key={s} project={project} layer={single} peels={moveCost(project, [single.id])?.cost} crosses={canStickOut(single) && crossesEdge(project, single)} /> : <GroupPosition key={s} project={project} selection={selection} />
        ) : s === 'glue' ? (
          papers.length > 0 && <GlueSectionM key={s} project={project} layers={papers} />
        ) : (
          papers.length > 0 && <HeightSectionM key={s} project={project} layers={papers} />
        ),
      )}
      {single && <div className="pp-kind-note">{KIND_LABEL[single.kind]}</div>}
      </LevelRoot>
    </div>
    </WhoContext.Provider>
    </AnewContext.Provider>
  );
}
