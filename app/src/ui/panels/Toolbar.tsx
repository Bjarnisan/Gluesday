/**
 * Left tool strip + option flyouts (shape kind, tape kind, glue type & brush size...).
 * Keys: V H T S L P G (handled in ui/viewport/shortcuts.ts). OWNER: panels/viewport agent.
 */
import { useState, type ReactNode } from 'react';
import { useStore, type ToolId } from '../../state/store';
import { Button, ChoiceChips, ColorSwatch, IconButton, Panel, Slider, CHRISTMAS_SWATCHES, type IconName } from '../kit';
import type { GlueTypeId, ShapeKind, TapeKind } from '../../model/types';
import { getGlueType } from '../../model/glues';
import { getStyle } from '../../model/styles';
import { PAINTABLE_GLUES, TAPE_KINDS, tapeKindDef, useToolPrefs } from './toolPrefs';
import { SHAPE_NAMES, SHAPE_TOOL_KINDS, ShapeGlyph } from './shapeIcons';
import { glueSwatch, tapeSwatch } from './swatches';
import { GLUE_SHORT } from './LookSections';
import { setTool, TOOL_HINTS } from '../viewport/shortcuts';
import './panels.css';

const TOOLS: { id: ToolId; icon: IconName; label: string; key: string }[] = [
  { id: 'select', icon: 'select', label: 'Select & move', key: 'V' },
  { id: 'pan', icon: 'pan', label: 'Pan', key: 'H / Space' },
  { id: 'text', icon: 'text', label: 'Cut-out letters', key: 'T' },
  { id: 'shape', icon: 'shape', label: 'Cut a paper shape', key: 'S' },
  { id: 'lasso', icon: 'scissors', label: 'Freehand cut', key: 'L' },
  { id: 'tape', icon: 'tape', label: 'Tape', key: 'P' },
  { id: 'glue', icon: 'glue', label: 'Glue smear brush', key: 'G' },
];

function ColourPick(props: { value: string | null; auto: string; onChange: (c: string | null) => void; swatches: string[]; autoLabel: string }) {
  return (
    <div className="tb-colour">
      <ColorSwatch color={props.value ?? props.auto} swatches={props.swatches} onChange={(c) => props.onChange(c)} label="Colour" />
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
  const color = useToolPrefs((s) => s.shapeColor);
  const set = useToolPrefs((s) => s.set);
  const pal = getStyle(styleId).palette;
  return (
    <>
      <div className="tb-shapes">
        {SHAPE_TOOL_KINDS.map((k) => (
          <Button key={k} className="tb-shape" active={shapeKind === k} title={SHAPE_NAMES[k]} onClick={() => setUi({ shapeKind: k })}>
            <ShapeGlyph kind={k} size={24} />
            <span className="tb-shape-name">{SHAPE_NAMES[k]}</span>
          </Button>
        ))}
      </div>
      <div className="pp-sub">Paper colour</div>
      <ColourPick value={color} auto={pal[0]} swatches={[...new Set([...pal, ...CHRISTMAS_SWATCHES])]} autoLabel="mix it up" onChange={(c) => set({ shapeColor: c })} />
      <p className="tb-hint">Drag on the card. Shift = square.</p>
    </>
  );
}

function LassoFlyout() {
  const styleId = useStore((s) => s.project.styleId);
  const color = useToolPrefs((s) => s.shapeColor);
  const set = useToolPrefs((s) => s.set);
  const pal = getStyle(styleId).palette;
  return (
    <>
      <div className="pp-sub">Paper colour</div>
      <ColourPick value={color} auto={pal[0]} swatches={[...new Set([...pal, ...CHRISTMAS_SWATCHES])]} autoLabel="mix it up" onChange={(c) => set({ shapeColor: c })} />
      <p className="tb-hint">Draw a loop on the card — a piece of paper is cut along your line.</p>
    </>
  );
}

function TapeFlyout() {
  const tapeKind = useStore((s) => s.ui.tapeKind) as TapeKind;
  const setUi = useStore((s) => s.setUi);
  const color = useToolPrefs((s) => s.tapeColor);
  const set = useToolPrefs((s) => s.set);
  return (
    <>
      <ChoiceChips<TapeKind>
        value={tapeKindDef(tapeKind).id}
        columns={3}
        options={TAPE_KINDS.map((t) => ({ value: t.id, label: t.name, hint: t.hint, swatch: tapeSwatch(t.id, t.color) }))}
        onChange={(v) => setUi({ tapeKind: v })}
      />
      <div className="pp-sub">Colour</div>
      <ColourPick value={color} auto={tapeKindDef(tapeKind).color} swatches={[...TAPE_KINDS.map((t) => t.color), ...CHRISTMAS_SWATCHES]} autoLabel="natural" onChange={(c) => set({ tapeColor: c })} />
      <p className="tb-hint">Drag from one end of the strip to the other. Click = a short piece.</p>
    </>
  );
}

function GlueFlyout() {
  const glueType = useToolPrefs((s) => s.glueType);
  const set = useToolPrefs((s) => s.set);
  const brush = useStore((s) => s.ui.glueBrushMm);
  const setUi = useStore((s) => s.setUi);
  return (
    <>
      <ChoiceChips<GlueTypeId>
        value={glueType}
        columns={3}
        options={PAINTABLE_GLUES.map((g) => ({ value: g, label: GLUE_SHORT[g], swatch: glueSwatch(g), hint: getGlueType(g).description }))}
        onChange={(v) => set({ glueType: v })}
      />
      <Slider label="Brush size" value={brush} min={2} max={40} step={0.5} format={(v) => `${v.toFixed(1)} mm`} onChange={(v) => setUi({ glueBrushMm: v })} />
      <p className="tb-hint">Paint smears on the card. A new glue layer starts for each glue type.</p>
    </>
  );
}

function TextFlyout() {
  return <p className="tb-hint">Click on the card to place cut-out letters, then type in the Layers panel. Double-click lettering to edit it.</p>;
}

const FLYOUTS: Partial<Record<ToolId, { title: string; body: () => ReactNode }>> = {
  shape: { title: 'Paper shape', body: () => <ShapeFlyout /> },
  lasso: { title: 'Freehand cut', body: () => <LassoFlyout /> },
  tape: { title: 'Tape', body: () => <TapeFlyout /> },
  glue: { title: 'Glue brush', body: () => <GlueFlyout /> },
  text: { title: 'Letters', body: () => <TextFlyout /> },
};

export function Toolbar() {
  const tool = useStore((s) => s.ui.tool);
  const [hidden, setHidden] = useState<ToolId | null>(null);
  const fly = FLYOUTS[tool];
  return (
    <div className="toolbar tb">
      {TOOLS.map((t) => (
        <div key={t.id} className={`tb-slot ${tool === t.id ? 'is-active' : ''}`}>
          <IconButton
            icon={t.icon}
            label={`${t.label} (${t.key})`}
            active={tool === t.id}
            onClick={() => {
              if (tool === t.id && FLYOUTS[t.id]) setHidden(hidden === t.id ? null : t.id);
              else {
                setHidden(null);
                setTool(t.id);
              }
            }}
          />
          <span className="tb-key" aria-hidden>
            {t.key[0]}
          </span>
          {tool === t.id && fly && hidden !== t.id && (
            <div className="tb-flyout" onPointerDown={(e) => e.stopPropagation()}>
              <Panel title={fly.title} tone="note" actions={<IconButton icon="close" size="sm" label="Hide options (click the tool again to show)" onClick={() => setHidden(t.id)} />}>
                {fly.body()}
              </Panel>
            </div>
          )}
        </div>
      ))}
      <div className="tb-spacer" />
      <div className="tb-help" title={TOOL_HINTS[tool]}>
        ?
      </div>
    </div>
  );
}
