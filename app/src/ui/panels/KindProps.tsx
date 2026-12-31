/**
 * Kind-specific properties: lettering, paper shapes, tape, glue-brush layers, photo cut-outs.
 * OWNER: panels/viewport agent.
 */
import { stripSheet } from '../../papermill/actions';
import { openSnowflake } from '../../snowflake/ops';
import { useEffect, useRef, useState } from 'react';
import type { Draft } from 'immer';
import type { GlueLayer, ImageLayer, Layer, Project, ShapeLayer, TapeKind, TapeLayer, TextLayer } from '../../model/types';
import { useStore } from '../../state/store';
import { Button, ChoiceChips, ColorSwatch, Slider, TextArea, Toggle, CHRISTMAS_SWATCHES } from '../kit';
import { isWindow } from '../../model/candle';
import { useSpotsWork } from '../../glitter/spots/find';
import { usePointing } from '../../glitter/spots/pointing';
import { glitterBrightSpots } from '../../glitter/spots/make';
import { GLITTER_TEXT } from '../../glitter/text';
import { WindowTissue } from '../candle/CandleControls';
import { setWindow } from '../candle/ops';
import { FONTS, getFont, type CutoutFont } from '../../fonts/registry';
import { autoBackingFor } from '../../fonts/backings';
import { EM } from '../../fonts/layout';
import { handWonkiness } from '../../fonts/setByHand';
import { renderFontPreview } from '../../fonts/preview';
import { getStyle } from '../../model/styles';
import { getGlueType } from '../../model/glues';
import { getCutTool } from '../../model/cutTools';
import { getPaperType } from '../../model/papers';
import { isOverridden } from '../../model/look';
import { letteringName } from '../../model/factory';
import { cardWidthMm, wasArranged } from '../../model/textWrap';
import { measureLettering, measureNow, type LetteringSize } from '../../fonts/measure';
import { mmToPx, pxToMm } from '../../model/units';
import { openCuttingMat } from '../ai/actions';
import { getAssetMeta } from '../../assets/assetStore';
import { NumField, ovrLabel, Row, Section } from './controls';
import { Setting } from '../level/Setting';
import { PhotoColourSection } from './PhotoColourSection';
import { editLayers,effectiveLook, fontOverride } from './layerOps';
import { PAINTABLE_GLUES, TAPE_KINDS, tapeKindDef, useToolPrefs } from './toolPrefs';
import { SHAPE_NAMES, ShapeGlyph } from './shapeIcons';
import { ShapePicker } from './ShapePicker';
import { glueSwatch, tapeSwatch } from './swatches';
import { GLUE_SHORT } from './LookSections';
import { LetterColors } from './LetterColors';
import { DrawingSection, TextModeChips, WrittenControls } from './WrittenProps';
import { mm, mult, pct } from './format';
import { PAPER } from '../../model/paperColours';

/** What gives a piece its colour. Picking one takes a piece off a handmade sheet: coloured paper has no colour of the sheet's. */
const colourOf = (l: object): string => {
  const c = l as { fill?: unknown; palette?: unknown; letterColors?: unknown; colorMode?: unknown; backingColor?: unknown };
  return JSON.stringify([c.fill, c.palette, c.letterColors, c.colorMode, c.backingColor]);
};
function edit<L extends Layer>(layer: L, recipe: (l: Draft<L>) => void, label: string, coalesce?: string) {
  editLayers([layer.id], (l) => {
    const sheet = l.look.paper?.sheetId;
    const before = sheet ? colourOf(l) : '';
    recipe(l as Draft<L>);
    if (sheet && colourOf(l) !== before) stripSheet(l);
  }, label, coalesce);
}

// ---------------------------------------------------------------------------------------------
// Lettering
// ---------------------------------------------------------------------------------------------

/** Keeps per-letter colours attached to the same letters when the text is edited in the middle. */
export function remapLetterColors(oldText: string, newText: string, colors: (string | null)[]): (string | null)[] {
  if (!colors.some((c) => c)) return colors.length ? [] : colors;
  const a = [...oldText];
  const b = [...newText];
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const full = a.map((_, i) => colors[i] ?? null);
  const out = [...full.slice(0, pre), ...b.slice(pre, b.length - suf).map(() => null), ...full.slice(a.length - suf)];
  while (out.length && out[out.length - 1] == null) out.pop();
  return out;
}

const previewCache = new Map<string, string>();
let previewQueue: Promise<unknown> = Promise.resolve();
/** Until the page has drawn and answered what waits: a sample must never hold up a drag or a key. */
const whenFree = (): Promise<void> => new Promise((ok) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => ok(), { timeout: 200 }) : setTimeout(ok, 0)));

function FontPreview(props: { font: CutoutFont; colors: string[] }) {
  const key = `${props.font.id}|${props.colors.join(',')}`;
  const [url, setUrl] = useState(previewCache.get(key) ?? null);
  const place = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (previewCache.has(key)) {
      setUrl(previewCache.get(key)!);
      return;
    }
    let alive = true;
    const draw = (): void => {
      // one after another, each when the page has nothing better to do
      previewQueue = previewQueue.then(async () => {
        await whenFree();
        if (!alive) return;
        try {
          const c = await renderFontPreview(props.font.id, 'Hello', { height: 40, colors: props.colors });
          const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok));
          if (!blob) return;
          const u = previewCache.get(key) ?? URL.createObjectURL(blob);
          previewCache.set(key, u);
          if (alive) setUrl(u);
        } catch {
          /* preview not available yet */
        }
      });
    };
    // only what is in sight of the list (and a row more)
    const at = place.current;
    const seen = at && typeof IntersectionObserver === 'function' ? new IntersectionObserver((all) => {
      if (!all.some((x) => x.isIntersecting)) return;
      seen!.disconnect();
      draw();
    }, { root: at.closest('.pp-fonts'), rootMargin: '60px' }) : null;
    if (seen) seen.observe(at!);
    else draw();
    return () => {
      alive = false;
      seen?.disconnect();
    };
  }, [key]);
  return url ? <img className="pp-font-img" src={url} alt="" draggable={false} /> : <span ref={place} className="pp-font-ph">Hello</span>;
}

function FontPicker(props: { project: Project; layer: TextLayer }) {
  const { project, layer } = props;
  const pick = (f: CutoutFont) => {
    const prev = getFont(layer.fontId);
    // what the style + the new font's look give for tool / paper without the layer's own overrides
    const bare = (sec: 'cut' | 'paper', key: string): TextLayer => {
      const s = { ...((layer.look[sec] as Record<string, unknown> | undefined) ?? {}) };
      delete s[key];
      return { ...layer, fontId: f.id, look: { ...layer.look, [sec]: s } };
    };
    const tool = fontOverride(layer.look.cut?.tool, prev.defaults?.cutTool, f.defaults?.cutTool, effectiveLook(project, bare('cut', 'tool')).cut.tool);
    const paper = fontOverride(layer.look.paper?.type, prev.defaults?.paper, f.defaults?.paper, effectiveLook(project, bare('paper', 'type')).paper.type);
    // one undo step: font + only the suggestions that change something (Reset to style undoes them)
    edit(
      layer,
      (l) => {
        l.fontId = f.id;
        if (f.defaults?.backing) l.backing = 'font';
        // letters clipped out of print that are chosen now are made as they are now, also on a card saved before
        if (l.fontId !== prev.id && (f.id === 'ransom' || f.id === 'headline')) l.clipV = 2;
        const setOvr = (sec: 'cut' | 'paper', key: string, v: unknown) => {
          const cur = { ...((l.look[sec] as Record<string, unknown> | undefined) ?? {}) };
          if (v === undefined) delete cur[key];
          else cur[key] = v;
          if (Object.keys(cur).length) (l.look as Record<string, unknown>)[sec] = cur;
          else delete (l.look as Record<string, unknown>)[sec];
        };
        setOvr('cut', 'tool', tool);
        setOvr('paper', 'type', paper);
      },
      'Change font',
    );
  };
  const colors = layer.palette.length ? layer.palette.slice(0, 4) : [PAPER.red];
  return (
    <div className="pp-fonts">
      {FONTS.map((f) => (
        <Button key={f.id} className="pp-font" active={f.id === layer.fontId} onClick={() => pick(f)} title={f.description}>
          <FontPreview font={f} colors={colors} />
          <span className="pp-font-name">{f.name}</span>
        </Button>
      ))}
    </div>
  );
}

/** "This lettering uses its own tool / paper" note with Reset to style (shown under the font picker). */
function LetteringOverrides(props: { project: Project; layer: TextLayer }) {
  const { project, layer } = props;
  const look = effectiveLook(project, layer);
  const parts: string[] = [];
  if (isOverridden(layer, 'cut', 'tool')) parts.push(`cut with ${getCutTool(look.cut.tool).name.toLowerCase()}`);
  if (isOverridden(layer, 'paper', 'type')) parts.push(`on ${getPaperType(look.paper.type).name.toLowerCase()}`);
  if (!parts.length) return null;
  const style = getStyle(project.styleId);
  return (
    <div className="pp-ovr-note">
      <span>
        Letters {parts.join(', ')} — not from the <b>{style.name}</b> style.
      </span>
      <Button
        size="sm"
        variant="plain"
        onClick={() =>
          // one undo step for both (cut tool + paper type)
          edit(
            layer,
            (l) => {
              for (const [sec, key] of [['cut', 'tool'], ['paper', 'type']] as const) {
                const cur = { ...((l.look[sec] as Record<string, unknown> | undefined) ?? {}) };
                delete cur[key];
                if (Object.keys(cur).length) (l.look as Record<string, unknown>)[sec] = cur;
                else delete (l.look as Record<string, unknown>)[sec];
              }
            },
            'Lettering tool & paper to style',
          )
        }
        title="Use the style's cut tool and paper for these letters again"
      >
        ↺ Reset to style
      </Button>
    </div>
  );
}

export function TextProps(props: { project: Project; layer: TextLayer }) {
  const { project, layer } = props;
  const focusReq = useToolPrefs((s) => s.focusTextReq);
  const box = useRef<HTMLDivElement>(null);
  const style = getStyle(project.styleId);
  useEffect(() => {
    if (!focusReq) return;
    const t = setTimeout(() => {
      const ta = box.current?.querySelector('textarea');
      if (ta) {
        ta.focus();
        ta.select();
        ta.scrollIntoView({ block: 'nearest' });
      }
    }, 30);
    return () => clearTimeout(t);
  }, [focusReq]);

  // how it is set on the card: lines (long text breaks by itself) and width, for the note below
  const [size, setSize] = useState<LetteringSize | null>(null);
  useEffect(() => {
    let live = true;
    void measureLettering(project, layer).then((s) => live && setSize(s));
    return () => {
      live = false;
    };
  }, [project, layer]);
  const tooWide = !!size && size.widthMm > cardWidthMm(project) + 0.5;

  const setText = (v: string) => {
    // lettering the owner has moved or resized before it ever needed a second line does not start breaking by itself
    const stopWrap = wasArranged(layer) && measureNow(project, layer)?.lines === layer.text.split('\n').length;
    edit(
      layer,
      (l) => {
        if (stopWrap) delete l.wrap;
        const old = l.text;
        const autoName = !l.name || l.name === letteringName(old) || l.name === (old.split('\n')[0].slice(0, 24) || 'Lettering');
        l.letterColors = remapLetterColors(old, v, l.letterColors);
        l.text = v;
        if (autoName) l.name = letteringName(v);
      },
      'Edit text',
      'text',
    );
  };

  const swatches = [...new Set([...style.palette, ...CHRISTMAS_SWATCHES])];
  const font = getFont(layer.fontId);

  // what the "Font" backing gives for this font: the colour row shows only when a backing is actually cut
  const effBacking = layer.backing === 'font' ? (font.defaults?.backing ?? 'none') : layer.backing;
  const multiLine = layer.text.includes('\n') || (size?.lines ?? 1) > 1;

  // order (plan 1.7): the text box first (the beginner's primary input), then measured impact: Letter height above
  // the (tall) font grid, the font, Line spacing, Letter spacing, Align (only with several lines), Wonkiness
  if (layer.written?.strokes) return <DrawingSection layer={layer} />;

  return (
    <>
      <Section title="Lettering" id="text" level="simple" className="pp-text">
        <Setting level="simple">
        <div ref={box} className="pp-textbox">
          <TextArea value={layer.text} rows={Math.min(5, Math.max(2, layer.text.split('\n').length + 1))} placeholder="Type your text…" onChange={setText} />
        </div>
        {tooWide && (
          <p className="pp-desc pp-too-wide" role="status">
            This is wider than the card. Make the Letter height smaller, or split a very long word.
          </p>
        )}
        </Setting>
        <Setting level="simple">
        <TextModeChips layer={layer} />
        </Setting>
        {layer.written ? <WrittenControls project={project} layer={layer} swatches={style.palette} /> : (<>
        <Setting level="simple">
        <Slider label="Letter height" fx="letterHeight" value={layer.sizeMm} min={3} max={80} step={0.5} format={mm} hint="Cap height of the letters on the card" onChange={(v) => edit(layer, (l) => void (l.sizeMm = v), 'Letter size', 'size')} />
        </Setting>
        <Setting level="simple">
        <div className="pp-sub">Font — {font.name}</div>
        <FontPicker project={project} layer={layer} />
        <LetteringOverrides project={project} layer={layer} />
        </Setting>
        {multiLine && (
          <Setting level="simple">
          <Slider label="Line spacing" fx="lineSpacing" value={layer.lineSpacing} min={0.7} max={3} step={0.05} format={mult} hint="Gap between the lines" onChange={(v) => edit(layer, (l) => void (l.lineSpacing = v), 'Line spacing', 'lines')} />
          </Setting>
        )}
        <Setting level="more">
        <Slider label="Letter spacing" fx="letterSpacing" value={layer.letterSpacing} min={-0.3} max={1} step={0.01} format={(v) => `${Math.round(v * EM * 100)}%`} hint="Gap between the letters, as a share of the letter height" onChange={(v) => edit(layer, (l) => void (l.letterSpacing = v), 'Letter spacing', 'spacing')} />
        </Setting>
        {/* alignment only matters with more than one line */}
        {multiLine && (
          <Setting level="more">
            <div className="pp-sub">Align</div>
            <ChoiceChips<TextLayer['align']>
              ariaLabel="Align"
              value={layer.align}
              columns={3}
              options={[
                { value: 'left', label: 'Left' },
                { value: 'center', label: 'Centre' },
                { value: 'right', label: 'Right' },
              ]}
              onChange={(v) => edit(layer, (l) => void (l.align = v), 'Align')}
            />
          </Setting>
        )}
        <Setting level="more">
        <Slider label={ovrLabel('Wonkiness', layer.jitter !== undefined, () => edit(layer, (l) => void delete l.jitter, 'Wonkiness follows skill'), 'Set on this lettering — click to let the skill level decide again')} fx="wonkiness" value={layer.jitter ?? handWonkiness(effectiveLook(project, layer).cut.skill)} min={0} max={1} step={0.01} ends={['Neat', 'Ransom note']} format={pct} valueText={(v) => `${Math.round(v * 100)} percent wonky`} hint={layer.jitter === undefined ? 'Turn, height and size of each letter. The skill level decides until you move it' : 'Turn, height and size of each letter'} onChange={(v) => edit(layer, (l) => void (l.jitter = v), 'Wonkiness', 'jitter')} />
        </Setting>
        </>)}
      </Section>

      {!layer.written && <LetterColors project={project} layer={layer} />}

      {!layer.written && (
      <Section title="Backing" id="text-backing" level="simple" collapsible className="pp-text-backing">
        <Setting level="more">
        <div className="pp-sub">Behind each letter</div>
        <ChoiceChips<TextLayer['backing']>
          ariaLabel="Behind each letter"
          value={layer.backing}
          columns={4}
          options={[
            { value: 'font', label: 'Font', hint: "Whatever the font likes (e.g. ransom letters sit on their clipping)" },
            { value: 'none', label: 'None', hint: 'Just the letters' },
            { value: 'chip', label: 'Chip', hint: 'Each letter glued on a little paper chip' },
            { value: 'outline', label: 'Outline', hint: 'A contrasting paper outline cut around each letter' },
          ]}
          onChange={(v) => edit(layer, (l) => void (l.backing = v), 'Backing')}
        />
        </Setting>
        {effBacking !== 'none' && (
          <Setting level="more">
          <div className="pp-frow pp-tint">
            <span className="pp-sub">Backing colour</span>
            <ColorSwatch color={layer.backingColor ?? autoBackingFor(layer, project)} swatches={swatches} label="Backing colour" onChange={(c) => edit(layer, (l) => void (l.backingColor = c), 'Backing colour')} />
            <Button size="sm" variant="plain" disabled={layer.backingColor == null} onClick={() => edit(layer, (l) => void (l.backingColor = null), 'Backing colour')} title="Let the font pick (often a different paper per letter)">
              auto
            </Button>
          </div>
          </Setting>
        )}
      </Section>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------------------------

export function ShapeProps(props: { project: Project; layer: ShapeLayer }) {
  const { project, layer } = props;
  const dpi = project.canvas.dpi;
  const style = getStyle(project.styleId);
  const swatches = [...new Set([...style.palette, ...CHRISTMAS_SWATCHES])];
  const setSize = (wPx: number, hPx: number) =>
    edit(
      layer,
      (l) => {
        const sx = wPx / Math.max(1, l.width);
        const sy = hPx / Math.max(1, l.height);
        if (l.points) l.points = l.points.map(([x, y]) => [x * sx, y * sy]);
        l.width = Math.max(4, Math.round(wPx));
        l.height = Math.max(4, Math.round(hPx));
      },
      'Shape size',
      'shape-size',
    );
  // factors of the shape's own width / height on the card (Transform.aspect: width = scale * aspect)
  const sc = Math.max(0.01, layer.transform.scale);
  const scx = sc * (layer.transform.aspect ?? 1);
  // (a piece cut from a handmade sheet shows the sheet's colour; picking one puts it back on coloured paper)
  const sheet = project.sheets?.list.find((h) => h.id === layer.look.paper?.sheetId);
  const color = sheet?.ground ?? (layer.fill.kind === 'color' ? layer.fill.color : '#cccccc');
  return (
    <Section title={isWindow(layer) ? 'Window' : 'Paper shape'} id="shape" level="simple" className="pp-shape">
      <Setting level="simple">
      {layer.snow ? (
        <Button icon="scissors" onClick={() => openSnowflake(layer.id)}>Snip it again</Button>
      ) : (
      <ShapePicker
        of={layer.id}
        value={layer.shape}
        render={(k) => (
          <Button key={k} className="pp-shape-btn" active={layer.shape === k} title={SHAPE_NAMES[k]} onClick={() => edit(layer, (l) => void (l.shape = k), 'Change shape')}>
            <ShapeGlyph kind={k} size={22} color={layer.shape === k ? undefined : color} />
          </Button>
        )}
        gridClass="pp-shapes"
        before={layer.shape === 'polygon' ? ['polygon'] : []}
      />
      )}
      </Setting>
      {isWindow(layer) ? <WindowTissue layer={layer} /> : (
      <Setting level="simple">
      <div className="pp-frow pp-tint">
        <span className="pp-sub">Paper colour</span>
        <ColorSwatch color={color} swatches={swatches} label="Shape colour" onChange={(c) => edit(layer, (l) => void (l.fill = { kind: 'color', color: c }), 'Shape colour', 'shape-color')} />
      </div>
      </Setting>
      )}
      <Setting level="all" changed={isWindow(layer)}>
        <Toggle label="Window in the card" checked={isWindow(layer)} onChange={(v) => setWindow(layer.id, v)} hint="Not a piece of paper but a hole in this shape, through the card and what lies under it" />
      </Setting>
      {/* sizes as they are on the card (natural size × the piece's scale). `all`: Position has the same Width and Height */}
      <Setting level="all">
      <Row>
        <NumField
          label="W"
          suffix="mm"
          value={pxToMm(layer.width * scx, dpi)}
          min={2}
          step={1}
          hint="Width on the card"
          onChange={(v) => setSize(mmToPx(v, dpi) / scx, layer.height)}
        />
        <NumField
          label="H"
          suffix="mm"
          value={pxToMm(layer.height * sc, dpi)}
          min={2}
          step={1}
          hint="Height on the card"
          onChange={(v) => setSize(layer.width, mmToPx(v, dpi) / sc)}
        />
      </Row>
      </Setting>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Tape
// ---------------------------------------------------------------------------------------------

export function TapeProps(props: { layer: TapeLayer }) {
  const { layer } = props;
  // order (plan 1.9): Kind first (it sets the default colour and width), then measured impact: Length, Colour, Width
  return (
    <Section title="Tape" id="tape" level="simple" className="pp-tape">
      <Setting level="simple">
      <div className="pp-sub">Kind of tape</div>
      <ChoiceChips<TapeKind>
        ariaLabel="Kind of tape"
        value={layer.tape}
        columns={3}
        options={TAPE_KINDS.map((t) => ({ value: t.id, label: t.name, hint: t.hint, swatch: tapeSwatch(t.id, t.color) }))}
        onChange={(v) =>
          edit(
            layer,
            (l) => {
              const prev = tapeKindDef(l.tape);
              l.tape = v;
              const def = tapeKindDef(v);
              if (l.color === prev.color) l.color = def.color;
              if (Math.abs(l.widthMm - prev.widthMm) < 0.01) l.widthMm = def.widthMm;
              if (/tape$/i.test(l.name)) l.name = `${def.name} tape`;
            },
            'Tape kind',
          )
        }
      />
      </Setting>
      <Setting level="simple">
      <Slider label="Length" fx="length" value={layer.lengthMm} min={5} max={250} step={0.5} format={mm} hint="How long the strip is (or drag its ends on the card)" onChange={(v) => edit(layer, (l) => void (l.lengthMm = v), 'Tape length', 'tape-l')} />
      </Setting>
      <Setting level="simple">
      <div className="pp-frow pp-tint">
        <span className="pp-sub">Colour</span>
        <ColorSwatch
          color={layer.color}
          swatches={[...TAPE_KINDS.map((t) => t.color), ...CHRISTMAS_SWATCHES]}
          label="Tape colour"
          onChange={(c) => edit(layer, (l) => void (l.color = c), 'Tape colour', 'tape-c')}
        />
      </div>
      </Setting>
      <Setting level="simple">
      <Slider label="Width" fx="width" value={layer.widthMm} min={4} max={60} step={0.5} format={mm} hint="How wide the strip is" onChange={(v) => edit(layer, (l) => void (l.widthMm = v), 'Tape width', 'tape-w')} />
      </Setting>
      {layer.tape === 'washi' && (
        <Setting level="simple">
        <Slider label="Pattern" fx="stripes" value={layer.pattern} min={0} max={7} step={1} format={(v) => `#${Math.round(v) + 1}`} onChange={(v) => edit(layer, (l) => void (l.pattern = Math.round(v)), 'Washi pattern', 'tape-p')} />
        </Setting>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Glue brush layer
// ---------------------------------------------------------------------------------------------

export function GlueProps(props: { layer: GlueLayer }) {
  const { layer } = props;
  const brush = useStore((s) => s.ui.glueBrushMm);
  const setUi = useStore((s) => s.setUi);
  return (
    <Section title="Glue smears" id="glue-layer" level="simple" className="pp-gluelayer">
      <Setting level="simple">
      <div className="pp-sub">Glue</div>
      <ChoiceChips
        ariaLabel="Glue"
        value={layer.glue}
        columns={3}
        options={PAINTABLE_GLUES.map((g) => ({ value: g, label: GLUE_SHORT[g], swatch: glueSwatch(g), hint: getGlueType(g).description }))}
        onChange={(v) => {
          edit(layer, (l) => void (l.glue = v), 'Glue type');
          useToolPrefs.getState().set({ glueType: v });
        }}
      />
      {(layer.glue === 'pva' || layer.glue === 'glitter-glue') && (
        <Setting level="more">
        <ChoiceChips
          ariaLabel="Wet or dried"
          value={layer.wet ? 'wet' : 'dry'}
          columns={2}
          options={[
            { value: 'dry', label: 'Dried', hint: 'Set hard: clear and low' },
            { value: 'wet', label: 'Still wet', hint: 'Just squeezed out: white, shiny and raised' },
          ]}
          onChange={(v) => edit(layer, (l) => void (v === 'wet' ? (l.wet = true) : delete l.wet), 'Wet or dried glue')}
        />
        </Setting>
      )}
      <p className="pp-desc">
        {layer.strokes.length} stroke{layer.strokes.length === 1 ? '' : 's'}. Paint with the glue brush (G) to add more.
      </p>
      </Setting>
      <div className="pp-actions">
        <Setting level="simple">
        <Button
          size="sm"
          icon="brush"
          onClick={() => {
            useToolPrefs.getState().set({ glueType: layer.glue });
            setUi({ tool: 'glue' });
          }}
        >
          Paint more
        </Button>
        </Setting>
        {/* taking glue away again: two buttons, one chip (Undo and the Delete key do the same) */}
        <Setting level="more">
        <Button size="sm" icon="undo" disabled={!layer.strokes.length} onClick={() => edit(layer, (l) => void l.strokes.pop(), 'Remove glue stroke')}>
          Last stroke
        </Button>
        </Setting>
        <Setting level="more">
        <Button size="sm" variant="danger" icon="eraser" disabled={!layer.strokes.length} onClick={() => edit(layer, (l) => void (l.strokes = []), 'Clear glue')}>
          Clear
        </Button>
        </Setting>
      </div>
      {/* a tool setting, not part of this smear (it never changes it and is not undone): under "Paint more" */}
      <Setting level="simple">
      <Slider label="Brush for new strokes" fx="brush" value={brush} min={2} max={40} step={0.5} format={mm} hint="Size of the glue brush for the next strokes you paint (G). It does not change this smear." onChange={(v) => setUi({ glueBrushMm: v })} />
      </Setting>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Photo cut-out
// ---------------------------------------------------------------------------------------------

export function ImageProps(props: { project: Project; layer: ImageLayer }) {
  const spotsOn = useSpotsWork((s) => s.on);
  const { project, layer } = props;
  const meta = project.assets[layer.sourceAssetId] ?? getAssetMeta(layer.sourceAssetId);
  const dpi = project.canvas.dpi;
  // printed size: the photo's own width is stretched by Transform.aspect, so the sharpness is that of its worse axis
  const wMm = pxToMm(layer.crop.w * layer.sourceScale * layer.transform.scale * (layer.transform.aspect ?? 1), dpi);
  const hMm = pxToMm(layer.crop.h * layer.sourceScale * layer.transform.scale, dpi);
  const effDpi = Math.min(layer.crop.w / Math.max(0.1, wMm), layer.crop.h / Math.max(0.1, hMm)) * 25.4;
  return (
    <>
    {/* one row: the first look setting stays on screen at 1024 x 700; the details are in the tooltip */}
    <Section title="Photo cut-out" id="image" level="simple" className="pp-image">
      <Setting level="simple">
      <div className="pp-frow pp-image-row" style={{ flexWrap: 'wrap' }}>
        <Button size="sm" icon="magic" variant="primary" onClick={() => openCuttingMat({ layerId: layer.id })} title="Change what is cut out (AI selection) on the cutting mat">
          Change the cut-out…
        </Button>
        <Button size="sm" icon="glitter" onClick={() => void glitterBrightSpots(layer.id)} title={GLITTER_TEXT.spots.hint}>
          {spotsOn ? GLITTER_TEXT.spots.working : GLITTER_TEXT.spots.button}
        </Button>
        <Button size="sm" icon="glitter" onClick={() => usePointing.getState().set({ of: layer.id })} title={GLITTER_TEXT.point.hint}>
          {GLITTER_TEXT.point.button}
        </Button>
        <span
          className={`pp-soft pp-image-dpi ${effDpi < 150 ? 'is-warn' : ''}`}
          title={`${meta ? `${meta.name} · ${meta.width}×${meta.height}px` : 'Photo'}${layer.maskAssetId ? '' : ' · no mask (whole picture)'} · printed at ${wMm.toFixed(0)} × ${hMm.toFixed(0)} mm`}
        >
          {Math.round(effDpi)} dpi{effDpi < 150 ? ' · low-res, may look soft' : ''}
        </span>
      </div>
      </Setting>
    </Section>
      <PhotoColourSection project={project} layer={layer} />
    </>
  );
}
