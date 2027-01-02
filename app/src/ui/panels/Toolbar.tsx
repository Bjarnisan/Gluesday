/**
 * Left tool strip + option flyouts (shape kind, tape kind, glue type & brush size...).
 * Keys: V H T S L P G J C O (handled in ui/viewport/shortcuts.ts). OWNER: panels/viewport agent.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useStore, type ToolId } from '../../state/store';
import { Button, ChoiceChips, ColorSwatch, Icon, IconButton, PaperSheet, Panel, Slider, Toggle, CHRISTMAS_SWATCHES, type IconName } from '../kit';
import { DRAW_HINT } from '../cardShape/ops';
import { useUiTheme } from '../theme/useUiTheme';
import { boardEdgeKind } from '../theme/themes';
import type { GlueTypeId, ShapeKind, TapeKind } from '../../model/types';
import { getGlueType } from '../../model/glues';
import { getStyle } from '../../model/styles';
import { PAINTABLE_GLUES, TAPE_KINDS, tapeKindDef, useToolPrefs } from './toolPrefs';
import { SHAPE_NAMES, ShapeGlyph } from './shapeIcons';
import { ShapePicker } from './ShapePicker';
import { glueSwatch, tapeSwatch } from './swatches';
import { GLUE_SHORT } from './LookSections';
import { paperColorCycle } from './layerOps';
import { openSnowflake } from '../../snowflake/ops';
import { setTool, TOOL_HINTS } from '../viewport/shortcuts';
import { startDrawing } from '../viewport/drawStore';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { GlitterFlyout } from '../../glitter/ui/GlitterFlyout';
import { GLITTER_TEXT } from '../../glitter/text';
import { mm } from './format';
import { CraftFlyout } from '../../craftbox/ui';
import { CutChoice } from './CutChoice';
import { HoleFlyout } from './HoleFlyout';
import { usePanelSlot } from './panelSlots';
import { TissuePick } from '../candle/CandleControls';
import './panels.css';
import { atPageStart, notAnyMore } from '../kit/sizeAtStart';

/** `word` is written under the picture; `label` and the key letter are the tip. */
export const TOOLS: { id: ToolId; word: string; icon: IconName; label: string; key: string }[] = [
  { id: 'select', word: 'Select', icon: 'select', label: 'Select & move', key: 'V' },
  { id: 'pan', word: 'Move view', icon: 'pan', label: 'Move view (pan)', key: 'H / Space' },
  { id: 'text', word: 'Letters', icon: 'text', label: 'Write & draw', key: 'T' },
  { id: 'shape', word: 'Shapes', icon: 'shape', label: 'Cut a paper shape', key: 'S' },
  { id: 'lasso', word: 'Cut', icon: 'scissors', label: 'Freehand cut, and poke holes', key: 'L / O' },
  { id: 'tape', word: 'Tape', icon: 'tape', label: 'Tape', key: 'P' },
  { id: 'glue', word: 'Glue', icon: 'glue', label: 'Glue smear brush', key: 'G' },
  { id: 'glitter', word: 'Glitter', icon: 'glitter', label: 'Glitter: glue, pour, blow', key: 'J' },
  { id: 'craft', word: 'Craft box', icon: 'craftbox', label: 'Craft box', key: 'C' },
];

/**
 * A colour, or the automatic choice. `mix`: the automatic choice gives each new piece a different colour from these,
 * so the swatch then shows several of them, not just the first.
 */
function ColourPick(props: { value: string | null; auto: string; onChange: (c: string | null) => void; swatches: string[]; autoLabel: string; mix?: string[] }) {
  const mixed = props.value == null && !!props.mix && props.mix.length > 1;
  return (
    <div className="tb-colour">
      <ColorSwatch
        color={props.value ?? props.auto}
        swatches={props.swatches}
        onChange={(c) => props.onChange(c)}
        label={mixed ? 'Colour (mixed: a different colour for each piece)' : 'Colour'}
        className={mixed ? 'tb-swatch-mix' : undefined}
      >
        {mixed ? <span className="tb-mix" aria-hidden style={{ background: `conic-gradient(${[...props.mix!.slice(0, 5), props.mix![0]].join(', ')})` }} /> : null}
      </ColorSwatch>
      <Button size="sm" variant={props.value ? 'plain' : 'chip'} active={!props.value} onClick={() => props.onChange(null)}>
        {props.autoLabel}
      </Button>
    </div>
  );
}

function ShapeFlyout() {
  const shapeKind = useStore((s) => s.ui.shapeKind) as ShapeKind;
  const styleId = useStore((s) => s.project.styleId);
  const setUi = useStore((s) => s.setUi);
  const card = useStore((s) => s.project.background.color);
  const color = useToolPrefs((s) => s.shapeColor);
  const set = useToolPrefs((s) => s.set);
  const pal = getStyle(styleId).palette;
  const cycle = paperColorCycle(styleId, card);
  return (
    <LevelScope id="flyout:shape" title="Paper shape" level="simple" chip="none">
      <Setting level="simple">
      <ShapePicker
        value={shapeKind}
        render={(k) => (
          <Button key={k} className="tb-shape" active={shapeKind === k} title={SHAPE_NAMES[k]} onClick={() => setUi({ shapeKind: k })}>
            <ShapeGlyph kind={k} size={24} />
            <span className="tb-shape-name">{SHAPE_NAMES[k]}</span>
          </Button>
        )}
        gridClass="tb-shapes"
        extra={
          <Button key="snip-your-own" className="tb-shape" title="Fold a sheet, snip it and open it out: your own snowflake" onClick={() => openSnowflake()}>
            <Icon name="scissors" size={24} />
            <span className="tb-shape-name">Snip one</span>
          </Button>
        }
      />
      </Setting>
      <Setting level="simple">
      <div className="pp-sub">Paper colour</div>
      <ColourPick value={color} auto={cycle[0] ?? pal[0]} mix={cycle} swatches={[...new Set([...pal, ...CHRISTMAS_SWATCHES])]} autoLabel="mix it up" onChange={(c) => set({ shapeColor: c })} />
      </Setting>
      <p className="tb-hint">Drag on the card, or click for a standard size. Shift = square.</p>
    </LevelScope>
  );
}

function LassoFlyout() {
  const styleId = useStore((s) => s.project.styleId);
  const card = useStore((s) => s.project.background.color);
  const color = useToolPrefs((s) => s.shapeColor);
  const handCursors = useToolPrefs((s) => s.handCursors);
  const cut = useToolPrefs((s) => s.lassoCut);
  const tissue = useToolPrefs((s) => s.windowTissue);
  const set = useToolPrefs((s) => s.set);
  const pal = getStyle(styleId).palette;
  const cycle = paperColorCycle(styleId, card);
  return (
    <LevelScope id="flyout:lasso" title="Freehand cut" level="simple" chip="none">
      {/* (one choice: what is cut out, and of which colour) */}
      <Setting level="simple">
      <CutChoice />
      {cut === 'card' ? null : cut === 'window' ? (
        <>
          <div className="pp-sub">Tissue paper behind it</div>
          <TissuePick value={tissue} onChange={(c) => set({ windowTissue: c })} />
        </>
      ) : (
        <>
      <div className="pp-sub">Paper colour</div>
      <ColourPick value={color} auto={cycle[0] ?? pal[0]} mix={cycle} swatches={[...new Set([...pal, ...CHRISTMAS_SWATCHES])]} autoLabel="mix it up" onChange={(c) => set({ shapeColor: c })} />
        </>
      )}
      </Setting>
      <Setting level="simple">
        <Toggle label="Hand cursors" checked={handCursors} onChange={(v) => set({ handCursors: v })} hint="Draw every pointer by hand: thick crayon at low skill, fine and precise at high skill" />
      </Setting>
      <p className="tb-hint">{cut === 'card' ? DRAW_HINT : cut === 'window' ? 'Draw a loop on the card — a hole is cut in it along your line.' : 'Draw a loop on the card — a piece of paper is cut along your line.'}</p>
    </LevelScope>
  );
}

function TapeFlyout() {
  const tapeKind = useStore((s) => s.ui.tapeKind) as TapeKind;
  const setUi = useStore((s) => s.setUi);
  const color = useToolPrefs((s) => s.tapeColor);
  const set = useToolPrefs((s) => s.set);
  return (
    <LevelScope id="flyout:tape" title="Tape" level="simple" chip="none">
      <Setting level="simple">
      <div className="pp-sub">Kind of tape</div>
      <ChoiceChips<TapeKind>
        ariaLabel="Kind of tape"
        value={tapeKindDef(tapeKind).id}
        columns={3}
        options={TAPE_KINDS.map((t) => ({ value: t.id, label: t.name, hint: t.hint, swatch: tapeSwatch(t.id, t.color) }))}
        onChange={(v) => setUi({ tapeKind: v })}
      />
      </Setting>
      <Setting level="simple">
      <div className="pp-sub">Colour</div>
      <ColourPick value={color} auto={tapeKindDef(tapeKind).color} swatches={[...TAPE_KINDS.map((t) => t.color), ...CHRISTMAS_SWATCHES]} autoLabel="natural" onChange={(c) => set({ tapeColor: c })} />
      </Setting>
      <p className="tb-hint">Drag from one end of the strip to the other. Click = a short piece.</p>
    </LevelScope>
  );
}

function GlueFlyout() {
  const glueType = useToolPrefs((s) => s.glueType);
  const set = useToolPrefs((s) => s.set);
  const brush = useStore((s) => s.ui.glueBrushMm);
  const setUi = useStore((s) => s.setUi);
  return (
    <LevelScope id="flyout:glue" title="Glue brush" level="simple" chip="none">
      <Setting level="simple">
      <div className="pp-sub">Glue</div>
      <ChoiceChips<GlueTypeId>
        ariaLabel="Glue"
        value={glueType}
        columns={3}
        options={PAINTABLE_GLUES.map((g) => ({ value: g, label: GLUE_SHORT[g], swatch: glueSwatch(g), hint: getGlueType(g).description }))}
        onChange={(v) => set({ glueType: v })}
      />
      </Setting>
      <Setting level="simple">
      <Slider label="Brush size" fx="brush" value={brush} min={2} max={40} step={0.5} format={mm} hint="Size of the glue brush" onChange={(v) => setUi({ glueBrushMm: v })} />
      </Setting>
      <p className="tb-hint">Paint smears on the card. A new glue layer starts for each glue type.</p>
    </LevelScope>
  );
}

function TextFlyout() {
  return (
    <>
      <Setting level="simple">
        <Button onClick={startDrawing}>Draw by hand</Button>
      </Setting>
      <p className="tb-hint">Or click on the card to place words, then type in the Lettering box on the right. There you choose cut-out letters or a message written by hand.</p>
    </>
  );
}

/** `aside`: in the right panel, not over the card (panelSlots.ts). */
const FLYOUTS: Partial<Record<ToolId, { title: string; body: () => ReactNode; className?: string; reservePx?: number; aside?: true }>> = {
  shape: { title: 'Paper shape', body: () => <ShapeFlyout /> },
  lasso: { title: 'Freehand cut', body: () => <LassoFlyout /> },
  tape: { title: 'Tape', body: () => <TapeFlyout /> },
  glue: { title: 'Glue brush', body: () => <GlueFlyout />, aside: true },
  text: { title: 'Write & draw', body: () => <TextFlyout /> },
  craft: { title: 'Craft box', body: () => <CraftFlyout />, reservePx: 460 },
  hole: { title: 'Poke holes', body: () => <HoleFlyout />, reservePx: 330 },
  glitter: { title: GLITTER_TEXT.title, body: () => <GlitterFlyout />, className: 'gl-wide', reservePx: 560 },
};

/** Words under the tools, unless the window is too low (or narrow) for them: then the pictures alone, never a cut word. */
function useWordsFit(ref: React.RefObject<HTMLDivElement | null>, look: unknown): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.classList.remove('no-words');
      const last = el.querySelector('.tb-help');
      if (last && last.getBoundingClientRect().bottom > el.getBoundingClientRect().bottom - 2) el.classList.add('no-words');
    };
    // (asking for the letters makes the browser lay out the page just as well)
    const begin = () => (fit(), void document.fonts?.ready.then(fit));
    if (!atPageStart(el, begin)) begin();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    ro?.observe(el);
    window.addEventListener('resize', fit);
    return () => {
      notAnyMore(el);
      ro?.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [ref, look]);
}

/** The menu bar above the tool strip and the status bar below it: a flyout stays between them (px). */
const FLYOUT_TOP_PX = 56;
const FLYOUT_BOTTOM_PX = 48;

/**
 * Where a flyout sits: at the top of its tool, moved up when it would run past the bottom of the window (the last tools are low
 * on the strip and the glitter flyout is tall), and given a scroll when it is taller than the room there is. Runs after every
 * render, and when the flyout changes size (a step, the Simple / All switch) or the window does.
 */
function useFlyoutFit(ref: React.RefObject<HTMLDivElement | null>, reservePx: number): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.top = '';
      el.style.maxHeight = '';
      el.style.overflowY = '';
      const r = el.getBoundingClientRect();
      const limit = window.innerHeight - FLYOUT_BOTTOM_PX;
      // (a flyout with a reserve keeps its place from step to step: the room of its tallest state is kept, so nothing jumps)
      const over = r.top + Math.max(r.height, reservePx) - limit;
      if (over <= 0) return;
      const shift = Math.min(over, Math.max(0, r.top - FLYOUT_TOP_PX));
      el.style.top = `${-6 - shift}px`;
      const room = limit - FLYOUT_TOP_PX;
      if (r.height > room) {
        el.style.maxHeight = `${Math.max(120, room)}px`;
        el.style.overflowY = 'auto';
      }
    };
    fit();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(fit);
    ro?.observe(el);
    window.addEventListener('resize', fit);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', fit);
    };
  });
}

function Flyout(props: { className?: string; reservePx?: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useFlyoutFit(ref, props.reservePx ?? 0);
  return (
    <div ref={ref} className={`tb-flyout ${props.className ?? ''}`.trim()} onPointerDown={(e) => e.stopPropagation()}>
      {props.children}
    </div>
  );
}

export function Toolbar() {
  const tool = useStore((s) => s.ui.tool);
  const [hidden, setHidden] = useState<ToolId | null>(null);
  const fly = FLYOUTS[tool];
  // (poking holes is one of the things the Cut tool does: the strip has no button of its own for it, its ten places are taken)
  const shown: ToolId = tool === 'hole' ? 'lasso' : tool;
  const slot = usePanelSlot('tool');
  const theme = useUiTheme();
  const bar = useRef<HTMLDivElement>(null);
  useWordsFit(bar, theme);
  const pick = (id: ToolId) => {
    if (shown === id && fly) setHidden(hidden === id ? null : id);
    else {
      setHidden(null);
      setTool(id);
    }
  };
  const options = (id: ToolId, f: NonNullable<typeof fly>) => {
    const panel = (
      <Panel title={f.title} tone="note" actions={<IconButton icon="close" size="sm" label="Hide options (click the tool again to show)" onClick={() => setHidden(id)} />}>
        {f.body()}
      </Panel>
    );
    if (f.aside && slot) return createPortal(panel, slot);
    return (
      <Flyout className={f.className} reservePx={f.reservePx}>
        {panel}
      </Flyout>
    );
  };
  return (
    <div className="toolbar tb" ref={bar}>
      {/* a board lying on the work surface (the work surface is a different level, UI-94) */}
      <PaperSheet seed="toolbar-board" className="bar-sheet bar-sheet-l" color="var(--ui-board)" edges={['straight', boardEdgeKind(theme), 'straight', 'straight']} amp={theme.edges.amp} />
      {TOOLS.map((t) => (
        <div key={t.id} className={`tb-slot ${shown === t.id ? 'is-active' : ''}`}>
          <IconButton
            icon={t.icon}
            label={`${t.label} (${t.key})`}
            active={shown === t.id}
            onClick={() => pick(t.id)}
          />
          <span className="tb-word" aria-hidden title={`${t.label} (${t.key})`} onClick={() => pick(t.id)}>
            {t.word}
          </span>
          {shown === t.id && fly && hidden !== t.id && options(t.id, fly)}
        </div>
      ))}
      <div className="tb-spacer" />
      {/* opens the how-to (a click that only changed the status line looked like nothing had happened); the tool's own hint is the tooltip */}
      <button type="button" className="tb-help" title={`Help: how to make a card. ${TOOL_HINTS[tool]}`} aria-label="Help: how to make a card" onClick={() => useStore.getState().openDialog('about')}>
        ?
      </button>
    </div>
  );
}
