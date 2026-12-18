/**
 * Properties of the selected piece(s): transform, height, cut, paper, glue, and the kind-specific
 * sections. Multi-selection edits apply to all selected pieces. OWNER: panels/viewport agent.
 */
import { memo, useLayoutEffect, useRef } from 'react';
import type { GlueLayer, Layer, Project } from '../../model/types';
import { useStore } from '../../state/store';
import { isPieceLayer } from '../../build/builder';
import { effectiveElevationMm } from '../../engine/Engine';
import { getStyle } from '../../model/styles';
import { mmToPx, pxToMm } from '../../model/units';
import { Button, Panel, Slider, Toggle } from '../kit';
import { NumField, Row, Section } from './controls';
import { CutSection, GlueSection, PaperSection } from './LookSections';
import { GlueProps, ImageProps, ShapeProps, TapeProps, TextProps } from './KindProps';
import { editLayers, KIND_LABEL, sameLayerExceptTransform } from './layerOps';
import { deg as fmtDeg, mm } from './format';

const r2d = (r: number) => (r * 180) / Math.PI;
const d2r = (d: number) => (d * Math.PI) / 180;

/**
 * Section order under the kind section (UI audit plan 1.1): measured impact x how often the PANEL is used. Paper
 * changes the picture most on every kind of piece, then Cut; Position (Size is the biggest single change, but pieces
 * are usually moved, scaled and turned on the card itself) beats Glue and Height by about 100x; Glue and Height
 * start folded on flat styles. Swap entries here to change the order.
 */
export const PROPS_SECTION_ORDER = ['paper', 'cut', 'position', 'glue', 'height'] as const;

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

function sameLooks(a: Layer[], b: Layer[]): boolean {
  // (lettering: the font's look defaults are part of the shown look)
  const font = (l: Layer) => (l.kind === 'text' ? l.fontId : '');
  return a.length === b.length && a.every((l, i) => l.id === b[i].id && l.kind === b[i].kind && l.look === b[i].look && l.seed === b[i].seed && font(l) === font(b[i]));
}

type LookProps = { project: Project; layers: Layer[] };
const lookEqual = (a: LookProps, b: LookProps) => a.project.styleId === b.project.styleId && sameLooks(a.layers, b.layers);
const CutSectionM = memo(CutSection, lookEqual);
const PaperSectionM = memo(PaperSection, lookEqual);
const GlueSectionM = memo(GlueSection, lookEqual);

type KindP<L extends Layer> = { project: Project; layer: L };
function kindEqual<L extends Layer>(a: KindP<L>, b: KindP<L>): boolean {
  return a.project.styleId === b.project.styleId && a.project.canvas === b.project.canvas && sameLayerExceptTransform(a.layer, b.layer);
}
const TextPropsM = memo(TextProps, kindEqual);
// (shape sizes are shown as on the card, i.e. × scale)
const ShapePropsM = memo(ShapeProps, (a, b) => kindEqual(a, b) && a.layer.transform.scale === b.layer.transform.scale);
const TapePropsM = memo(TapeProps, (a, b) => sameLayerExceptTransform(a.layer, b.layer));
const GluePropsM = memo(GlueProps, (a, b) => sameLayerExceptTransform(a.layer, b.layer));
const ImagePropsM = memo(
  ImageProps,
  (a, b) => kindEqual(a, b) && a.layer.transform.scale === b.layer.transform.scale && a.project.assets === b.project.assets,
);

function TransformSection(props: { project: Project; layer: Layer }) {
  const { project, layer } = props;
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
    <Section title="Position" id="transform" collapsible className="pp-transform">
      {!glue && !tape && (
        <Slider
          label="Size"
          value={Math.round(t.scale * 1000) / 10}
          min={5}
          max={300}
          step={0.5}
          format={(v) => `${v.toFixed(0)}%`}
          hint="Uniform scale of the piece (cutting detail is kept at real-world size)"
          onChange={(v) => set((l) => void (l.transform.scale = Math.max(0.02, v / 100)), 'Scale', 'scale')}
        />
      )}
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
      {!glue && (
        <Slider
          label="Rotation"
          value={deg}
          min={-180}
          max={180}
          step={0.1}
          format={fmtDeg}
          hint="Turn the piece (or drag the round handle on the card)"
          onChange={(v) => set((l) => void (l.transform.rotation = d2r(v)), 'Rotate', 'rot')}
        />
      )}
      {!glue && (
        <div className="pp-frow">
          <Toggle label="Flipped (mirror)" checked={t.flipX} onChange={(v) => set((l) => void (l.transform.flipX = v), 'Flip', 'flip')} />
          <Button
            size="sm"
            variant="plain"
            disabled={t.rotation === 0 && (tape || t.scale === 1)}
            onClick={() =>
              editLayers(ids, (l) => {
                l.transform.rotation = 0;
                if (l.kind !== 'tape') l.transform.scale = 1;
              }, 'Straighten')
            }
            title="Rotation 0°, size 100%"
          >
            Straighten
          </Button>
        </div>
      )}
    </Section>
  );
}

function HeightSection(props: { project: Project; layers: Layer[] }) {
  const { project, layers } = props;
  const style = getStyle(project.styleId);
  const first = layers[0];
  const eff = effectiveElevationMm(project, first);
  // (one control, little effect on flat styles: it starts folded there, Tlook-29; a clicked caret wins)
  return (
    <Section title="Height" id="height" collapsible defaultCollapsed={style.depthScale < 0.5} className="pp-height">
      <Slider
        label="Raised above the card"
        value={first.elevationMm}
        min={0}
        max={10}
        step={0.05}
        format={mm}
        hint="Height of this piece above whatever it is glued onto"
        onChange={(v) => editLayers(layers.map((l) => l.id), (l) => void (l.elevationMm = v), 'Height', 'height')}
      />
      <p className="pp-desc">
        Higher pieces cast longer, softer shadows onto what is underneath — like sticking them on foam pads. The <b>{style.name}</b> style multiplies height by{' '}
        {style.depthScale}× (now ≈ {mm(eff)} incl. glue).
      </p>
    </Section>
  );
}

const HeightSectionM = memo(HeightSection, (a, b) => lookEqual(a, b) && a.layers.every((l, i) => l.elevationMm === b.layers[i].elevationMm));

export function PropertiesPanel() {
  const project = useStore((s) => s.project);
  const selection = useStore((s) => s.selection);
  const layers = project.layers.filter((l) => selection.includes(l.id));
  // A different kind of piece has different sections: start at the top. (Same kind keeps the
  // scroll position, so e.g. the paper of two pieces can be compared.)
  const kindKey = layers.length === 1 ? layers[0].kind : layers.length ? 'multi' : 'none';
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const sc = anchor.current?.closest('.rp-props');
    if (sc) sc.scrollTop = 0;
  }, [kindKey]);
  const marker = <span ref={anchor} className="pp-anchor" aria-hidden />;
  if (!layers.length) {
    return (
      <>
        {marker}
        <Panel tone="note" className="pp-none" seed="pp-none">
          <p>Click a piece on the card (or in the list) to change how it is cut, printed and glued.</p>
          <p className="pp-soft">Shift-click picks several — changes then apply to all of them. Drag on empty card to lasso-select. Right-click a piece for more.</p>
        </Panel>
      </>
    );
  }
  const single = layers.length === 1 ? layers[0] : null;
  const pieces = layers.filter(isPieceLayer);
  return (
    <div className="pp" key={single?.id ?? 'multi'}>
      {marker}
      {!single && (
        <div className="pp-multi">
          {layers.length} pieces selected — {pieces.length ? 'paper, cut and glue changes apply to all of them' : 'drag them on the card to move them together'}.
        </div>
      )}
      {/* the kind's own section first: the beginner's primary input (the text box, the shape, the photo) */}
      {single?.kind === 'text' && <TextPropsM project={project} layer={single} />}
      {single?.kind === 'image' && <ImagePropsM project={project} layer={single} />}
      {single?.kind === 'shape' && <ShapePropsM project={project} layer={single} />}
      {single?.kind === 'tape' && <TapePropsM layer={single} />}
      {single?.kind === 'glue' && <GluePropsM layer={single} />}
      {PROPS_SECTION_ORDER.map((s) =>
        s === 'paper' ? (
          pieces.length > 0 && <PaperSectionM key={s} project={project} layers={pieces} />
        ) : s === 'cut' ? (
          pieces.length > 0 && <CutSectionM key={s} project={project} layers={pieces} />
        ) : s === 'position' ? (
          single && <TransformSection key={s} project={project} layer={single} />
        ) : s === 'glue' ? (
          pieces.length > 0 && <GlueSectionM key={s} project={project} layers={pieces} />
        ) : (
          pieces.length > 0 && <HeightSectionM key={s} project={project} layers={pieces} />
        ),
      )}
      {single && <div className="pp-kind-note">{KIND_LABEL[single.kind]}</div>}
    </div>
  );
}
