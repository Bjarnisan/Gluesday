/**
 * Kind-specific properties: lettering, paper shapes, tape, glue-brush layers, photo cut-outs.
 * OWNER: panels/viewport agent.
 */
import { useEffect, useRef, useState } from 'react';
import type { Draft } from 'immer';
import type { GlueLayer, ImageLayer, Layer, Project, ShapeKind, ShapeLayer, TapeKind, TapeLayer, TextColorMode, TextLayer } from '../../model/types';
import { useStore } from '../../state/store';
import { Button, ChoiceChips, ColorSwatch, Slider, TextArea, CHRISTMAS_SWATCHES } from '../kit';
import { FONTS, getFont, type CutoutFont } from '../../fonts/registry';
import { renderFontPreview } from '../../fonts/preview';
import { getStyle } from '../../model/styles';
import { getGlueType } from '../../model/glues';
import { mmToPx, pxToMm } from '../../model/units';
import { openCuttingMat } from '../ai/actions';
import { getAssetMeta } from '../../assets/assetStore';
import { NumField, Row, Section } from './controls';
import { editLayers } from './layerOps';
import { PAINTABLE_GLUES, TAPE_KINDS, tapeKindDef, useToolPrefs } from './toolPrefs';
import { SHAPE_NAMES, SHAPE_TOOL_KINDS, ShapeGlyph } from './shapeIcons';
import { glueSwatch, tapeSwatch } from './swatches';
import { GLUE_SHORT } from './LookSections';
import { mulberry32 } from '../../util/random';

function edit<L extends Layer>(layer: L, recipe: (l: Draft<L>) => void, label: string, coalesce?: string) {
  editLayers([layer.id], (l) => recipe(l as Draft<L>), label, coalesce);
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

function FontPreview(props: { font: CutoutFont; colors: string[] }) {
  const key = `${props.font.id}|${props.colors.join(',')}`;
  const [url, setUrl] = useState(previewCache.get(key) ?? null);
  useEffect(() => {
    if (previewCache.has(key)) {
      setUrl(previewCache.get(key)!);
      return;
    }
    let alive = true;
    // render previews one after another so the panel stays responsive
    previewQueue = previewQueue.then(async () => {
      if (!alive) return;
      try {
        const c = await renderFontPreview(props.font.id, 'Noel', { height: 40, colors: props.colors });
        const u = c.toDataURL();
        previewCache.set(key, u);
        if (alive) setUrl(u);
      } catch {
        /* preview not available yet */
      }
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return url ? <img className="pp-font-img" src={url} alt="" draggable={false} /> : <span className="pp-font-ph">Noel</span>;
}

function FontPicker(props: { layer: TextLayer }) {
  const { layer } = props;
  const pick = (f: CutoutFont) => {
    // one undo step: font + the font's suggested defaults (the user can reset them to the style)
    edit(
      layer,
      (l) => {
        l.fontId = f.id;
        if (f.defaults?.jitter !== undefined) l.jitter = f.defaults.jitter;
        if (f.defaults?.backing) l.backing = 'font';
        if (f.defaults?.cutTool) l.look.cut = { ...(l.look.cut ?? {}), tool: f.defaults.cutTool };
        if (f.defaults?.paper) l.look.paper = { ...(l.look.paper ?? {}), type: f.defaults.paper };
      },
      'Change font',
    );
  };
  const colors = layer.palette.length ? layer.palette.slice(0, 4) : ['#b3202a'];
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

function letterDefault(layer: TextLayer, i: number): string {
  const pal = layer.palette.length ? layer.palette : ['#b3202a'];
  if (layer.colorMode === 'single') return pal[0];
  if (layer.colorMode === 'palette-random') {
    const r = mulberry32((layer.seed ^ (i * 2654435761)) >>> 0)();
    return pal[Math.floor(r * pal.length) % pal.length];
  }
  return pal[i % pal.length];
}

type LetterToken = { kind: 'word'; start: number; chars: string[] } | { kind: 'space'; start: number } | { kind: 'break'; start: number };

/** Splits the text (as code points) into words, spaces and line breaks, keeping string indices. */
function letterTokens(chars: string[]): LetterToken[] {
  const out: LetterToken[] = [];
  let word: { kind: 'word'; start: number; chars: string[] } | null = null;
  chars.forEach((ch, i) => {
    if (ch === '\n' || !ch.trim()) {
      word = null;
      out.push({ kind: ch === '\n' ? 'break' : 'space', start: i });
    } else {
      if (!word) {
        word = { kind: 'word', start: i, chars: [] };
        out.push(word);
      }
      word.chars.push(ch);
    }
  });
  return out;
}

const COLOR_MODES: { value: TextColorMode; label: string; hint: string }[] = [
  { value: 'single', label: 'Single', hint: 'Every letter from the same paper' },
  { value: 'alternate', label: 'Alternate', hint: 'Cycle through the palette' },
  { value: 'palette-random', label: 'Random', hint: 'Random picks from the palette' },
  { value: 'custom', label: 'Per letter', hint: 'Pick a colour for each letter below' },
];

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

  const setText = (v: string) =>
    edit(
      layer,
      (l) => {
        const autoName = !l.name || l.name === (l.text.split('\n')[0].slice(0, 24) || 'Lettering');
        l.letterColors = remapLetterColors(l.text, v, l.letterColors);
        l.text = v;
        if (autoName) l.name = v.split('\n')[0].slice(0, 24) || 'Lettering';
      },
      'Edit text',
      'text',
    );

  const chars = [...layer.text];
  const setLetter = (i: number, c: string) =>
    edit(
      layer,
      (l) => {
        const arr = [...l.letterColors];
        while (arr.length < chars.length) arr.push(null);
        arr[i] = c;
        l.letterColors = arr;
        l.colorMode = 'custom';
      },
      'Letter colour',
    );
  const shuffle = () =>
    edit(
      layer,
      (l) => {
        const pal = l.palette.length ? l.palette : style.palette;
        const rnd = mulberry32((Date.now() ^ l.seed) >>> 0);
        let prev = -1;
        l.letterColors = chars.map((ch) => {
          if (!ch.trim()) return null;
          let k = Math.floor(rnd() * pal.length);
          if (k === prev && pal.length > 1) k = (k + 1) % pal.length;
          prev = k;
          return pal[k];
        });
        l.colorMode = 'custom';
      },
      'Shuffle letter colours',
    );
  const palette = layer.palette;
  const swatches = [...new Set([...style.palette, ...CHRISTMAS_SWATCHES])];
  const letterSwatches = palette.length ? [...new Set([...palette, ...swatches])] : swatches;
  const font = getFont(layer.fontId);

  return (
    <>
      <Section title="Lettering" id="text" className="pp-text">
        <div ref={box} className="pp-textbox">
          <TextArea value={layer.text} rows={Math.min(5, Math.max(2, layer.text.split('\n').length + 1))} placeholder="Type your text…" onChange={setText} />
        </div>
        <div className="pp-sub">Font — {font.name}</div>
        <FontPicker layer={layer} />
        <Slider label="Letter height" value={layer.sizeMm} min={3} max={80} step={0.5} format={(v) => `${v.toFixed(1)} mm`} hint="Cap height of the letters on the card" onChange={(v) => edit(layer, (l) => void (l.sizeMm = v), 'Letter size', 'size')} />
        <Slider label="Letter spacing" value={layer.letterSpacing} min={-0.3} max={1} step={0.01} format={(v) => `${v.toFixed(2)} em`} onChange={(v) => edit(layer, (l) => void (l.letterSpacing = v), 'Letter spacing', 'spacing')} />
        {layer.text.includes('\n') && (
          <Slider label="Line spacing" value={layer.lineSpacing} min={0.7} max={3} step={0.05} format={(v) => `× ${v.toFixed(2)}`} onChange={(v) => edit(layer, (l) => void (l.lineSpacing = v), 'Line spacing', 'lines')} />
        )}
        <div className="pp-sub">Align</div>
        <ChoiceChips<TextLayer['align']>
          value={layer.align}
          columns={3}
          options={[
            { value: 'left', label: 'Left' },
            { value: 'center', label: 'Centre' },
            { value: 'right', label: 'Right' },
          ]}
          onChange={(v) => edit(layer, (l) => void (l.align = v), 'Align')}
        />
        <Slider label="Wonkiness" value={layer.jitter} min={0} max={1} step={0.01} ends={['Neat', 'Ransom note']} hint="Random rotation, baseline and size per letter" onChange={(v) => edit(layer, (l) => void (l.jitter = v), 'Wonkiness', 'jitter')} />
      </Section>

      <Section title="Letter colours" id="text-colors" collapsible className="pp-text-colors">
        <ChoiceChips<TextColorMode> value={layer.colorMode} columns={4} options={COLOR_MODES} onChange={(v) => edit(layer, (l) => void (l.colorMode = v), 'Colour mode')} />
        <div className="pp-sub">Palette</div>
        <div className="pp-palette">
          {palette.map((c, i) => (
            <span key={i} className="pp-pal-item">
              <ColorSwatch color={c} swatches={swatches} label={`Palette colour ${i + 1}`} onChange={(nc) => edit(layer, (l) => void (l.palette[i] = nc), 'Palette colour', `pal${i}`)} />
              {palette.length > 1 && (
                <button type="button" className="pp-pal-x" title="Remove colour" onClick={() => edit(layer, (l) => void l.palette.splice(i, 1), 'Remove colour')}>
                  ×
                </button>
              )}
            </span>
          ))}
          {palette.length < 10 && (
            <Button
              size="sm"
              icon="plus"
              title="Add a colour"
              onClick={() => edit(layer, (l) => void l.palette.push(style.palette.find((c) => !l.palette.includes(c)) ?? '#ffffff'), 'Add colour')}
            />
          )}
          <Button size="sm" variant="plain" title="Use the project style's palette" onClick={() => edit(layer, (l) => void (l.palette = style.palette.slice(0, 4)), 'Style palette')}>
            style colours
          </Button>
        </div>
        <div className="pp-sub">Each letter {layer.colorMode !== 'custom' && <em className="pp-soft">(click one to colour it yourself)</em>}</div>
        <div className="pp-letters">
          {letterTokens(chars).map((tok) =>
            tok.kind === 'break' ? (
              <span key={tok.start} className="pp-letter-break" />
            ) : tok.kind === 'space' ? (
              <span key={tok.start} className="pp-letter-space" />
            ) : (
              // a word's chips stay together on one line
              <span key={tok.start} className={`pp-letter-word ${tok.chars.length > 9 ? 'is-long' : ''}`}>
                {tok.chars.map((ch, k) => {
                  const i = tok.start + k;
                  return (
                    <span key={i} className={`pp-letter ${layer.letterColors[i] ? 'is-set' : ''}`} title={layer.letterColors[i] ? `“${ch}” has its own colour` : `“${ch}”: click to pick its colour`}>
                      <ColorSwatch color={layer.letterColors[i] ?? letterDefault(layer, i)} swatches={letterSwatches} label={`Colour of “${ch}”`} onChange={(c) => setLetter(i, c)} />
                      <span className="pp-letter-ch" aria-hidden>
                        {ch}
                      </span>
                    </span>
                  );
                })}
              </span>
            ),
          )}
        </div>
        <div className="pp-actions">
          <Button size="sm" icon="sparkle" onClick={shuffle} title="Give every letter a random colour from the palette">
            Shuffle
          </Button>
          <Button
            size="sm"
            variant="plain"
            disabled={!layer.letterColors.some((c) => c)}
            onClick={() =>
              edit(
                layer,
                (l) => {
                  l.letterColors = [];
                  if (l.colorMode === 'custom') l.colorMode = 'alternate';
                },
                'Clear letter colours',
              )
            }
          >
            Clear letter colours
          </Button>
        </div>
      </Section>

      <Section title="Backing" id="text-backing" collapsible className="pp-text-backing">
        <ChoiceChips<TextLayer['backing']>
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
        {layer.backing !== 'none' && (
          <div className="pp-frow pp-tint">
            <span className="pp-sub">Backing colour</span>
            <ColorSwatch color={layer.backingColor ?? '#f4efe2'} swatches={swatches} label="Backing colour" onChange={(c) => edit(layer, (l) => void (l.backingColor = c), 'Backing colour')} />
            <Button size="sm" variant="plain" disabled={layer.backingColor == null} onClick={() => edit(layer, (l) => void (l.backingColor = null), 'Backing colour')} title="Let the font pick (often a different paper per letter)">
              auto
            </Button>
          </div>
        )}
      </Section>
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
  const sc = Math.max(0.01, layer.transform.scale);
  const kinds: ShapeKind[] = layer.shape === 'polygon' ? ['polygon', ...SHAPE_TOOL_KINDS] : SHAPE_TOOL_KINDS;
  const color = layer.fill.kind === 'color' ? layer.fill.color : '#cccccc';
  return (
    <Section title="Paper shape" id="shape" className="pp-shape">
      <div className="pp-shapes">
        {kinds.map((k) => (
          <Button key={k} className="pp-shape-btn" active={layer.shape === k} title={SHAPE_NAMES[k]} onClick={() => edit(layer, (l) => void (l.shape = k), 'Change shape')}>
            <ShapeGlyph kind={k} size={22} color={layer.shape === k ? undefined : color} />
          </Button>
        ))}
      </div>
      <div className="pp-frow pp-tint">
        <span className="pp-sub">Paper colour</span>
        <ColorSwatch color={color} swatches={swatches} label="Shape colour" onChange={(c) => edit(layer, (l) => void (l.fill = { kind: 'color', color: c }), 'Shape colour', 'shape-color')} />
      </div>
      {/* sizes as they are on the card (natural size × the piece's scale) */}
      <Row>
        <NumField
          label="W"
          suffix="mm"
          value={pxToMm(layer.width * sc, dpi)}
          min={2}
          step={1}
          hint="Width on the card"
          onChange={(v) => setSize(mmToPx(v, dpi) / sc, layer.height)}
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
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Tape
// ---------------------------------------------------------------------------------------------

export function TapeProps(props: { layer: TapeLayer }) {
  const { layer } = props;
  return (
    <Section title="Tape" id="tape" className="pp-tape">
      <ChoiceChips<TapeKind>
        value={layer.tape}
        columns={5}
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
      <Slider label="Width" value={layer.widthMm} min={4} max={60} step={0.5} format={(v) => `${v.toFixed(1)} mm`} onChange={(v) => edit(layer, (l) => void (l.widthMm = v), 'Tape width', 'tape-w')} />
      <Slider label="Length" value={layer.lengthMm} min={5} max={250} step={0.5} format={(v) => `${v.toFixed(0)} mm`} onChange={(v) => edit(layer, (l) => void (l.lengthMm = v), 'Tape length', 'tape-l')} />
      <div className="pp-frow pp-tint">
        <span className="pp-sub">Colour</span>
        <ColorSwatch
          color={layer.color}
          swatches={[...TAPE_KINDS.map((t) => t.color), ...CHRISTMAS_SWATCHES]}
          label="Tape colour"
          onChange={(c) => edit(layer, (l) => void (l.color = c), 'Tape colour', 'tape-c')}
        />
      </div>
      {layer.tape === 'washi' && (
        <Slider label="Pattern" value={layer.pattern} min={0} max={7} step={1} format={(v) => `#${Math.round(v) + 1}`} onChange={(v) => edit(layer, (l) => void (l.pattern = Math.round(v)), 'Washi pattern', 'tape-p')} />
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
    <Section title="Glue smears" id="glue-layer" className="pp-gluelayer">
      <ChoiceChips
        value={layer.glue}
        columns={3}
        options={PAINTABLE_GLUES.map((g) => ({ value: g, label: GLUE_SHORT[g], swatch: glueSwatch(g), hint: getGlueType(g).description }))}
        onChange={(v) => {
          edit(layer, (l) => void (l.glue = v), 'Glue type');
          useToolPrefs.getState().set({ glueType: v });
        }}
      />
      <Slider label="Brush size" value={brush} min={2} max={40} step={0.5} format={(v) => `${v.toFixed(1)} mm`} onChange={(v) => setUi({ glueBrushMm: v })} />
      <p className="pp-desc">
        {layer.strokes.length} stroke{layer.strokes.length === 1 ? '' : 's'}. Paint with the glue brush (G) to add more.
      </p>
      <div className="pp-actions">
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
        <Button size="sm" icon="undo" disabled={!layer.strokes.length} onClick={() => edit(layer, (l) => void l.strokes.pop(), 'Remove glue stroke')}>
          Last stroke
        </Button>
        <Button size="sm" variant="danger" icon="eraser" disabled={!layer.strokes.length} onClick={() => edit(layer, (l) => void (l.strokes = []), 'Clear glue')}>
          Clear
        </Button>
      </div>
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Photo cut-out
// ---------------------------------------------------------------------------------------------

export function ImageProps(props: { project: Project; layer: ImageLayer }) {
  const { project, layer } = props;
  const meta = project.assets[layer.sourceAssetId] ?? getAssetMeta(layer.sourceAssetId);
  const dpi = project.canvas.dpi;
  const wMm = pxToMm(layer.crop.w * layer.sourceScale * layer.transform.scale, dpi);
  const hMm = pxToMm(layer.crop.h * layer.sourceScale * layer.transform.scale, dpi);
  const effDpi = (layer.crop.w / Math.max(0.1, wMm)) * 25.4;
  return (
    <Section title="Photo cut-out" id="image" className="pp-image">
      <Button icon="magic" variant="primary" onClick={() => openCuttingMat({ layerId: layer.id })} title="Change what is cut out (AI selection) on the cutting mat">
        Edit cut-out (AI)…
      </Button>
      <p className="pp-desc">
        {meta ? `${meta.name} · ${meta.width}×${meta.height}px` : 'Photo'} {layer.maskAssetId ? '' : '· no mask (whole picture)'}
        <br />
        Printed at {wMm.toFixed(0)} × {hMm.toFixed(0)} mm ({Math.round(effDpi)} dpi){effDpi < 150 ? ' — a bit low-res, it may look soft' : ''}
      </p>
    </Section>
  );
}
