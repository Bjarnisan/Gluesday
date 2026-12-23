/**
 * Photo colour (CLR-08, CLR-10, CLR-22, CLR-24): per-picture print adjustments, 0 = unchanged; the source picture is never
 * changed. The maths is color/adjust.ts, what the paper can show of a change is color/media.ts. "Show original" never reaches a
 * saved picture (compareOriginal.ts).
 */
import { useEffect } from 'react';
import type { Draft } from 'immer';
import type { ImageLayer, Project } from '../../model/types';
import { Button, IconButton, Slider } from '../kit';
import type { ThumbFxKey } from '../kit/thumbFx';
import { isNeutralAdjust, normalizeAdjust, type AdjustField } from '../../color/adjust';
import { conditionFor, describeCondition } from '../../color/media';
import { resolveLook } from '../../model/look';
import { getPaperType } from '../../model/papers';
import { Section } from './controls';
import { Setting } from '../level/Setting';
import { beginCompareOriginal, dropStrayCompareFlag, endCompareOriginal, useCompareOriginal } from './compareOriginal';
import { editLayers } from './layerOps';
import './photoColour.css';

type Level = 'simple' | 'more';
/** Most used first: the Simple three, then the rest. */
const ROWS: Array<[AdjustField, string, ThumbFxKey, [string, string], Level]> = [
  ['brightness', 'Brightness', 'photoBrightness', ['Darker', 'Lighter'], 'simple'],
  ['contrast', 'Contrast', 'photoContrast', ['Softer', 'Punchier'], 'simple'],
  ['colour', 'Colour', 'photoColour', ['Muted', 'Vivid'], 'simple'],
  ['warmth', 'Warmth', 'photoWarmth', ['Cooler', 'Warmer'], 'more'],
  ['shadows', 'Shadows', 'photoBrightness', ['Darker', 'Lighter'], 'more'],
  ['highlights', 'Highlights', 'photoBrightness', ['Darker', 'Lighter'], 'more'],
  ['cast', 'Colour cast', 'photoCast', ['Greener', 'Pinker'], 'more'],
];

const signed = (v: number) => (v > 0 ? `+${Math.round(v)}` : v < 0 ? `−${Math.round(-v)}` : '0');

const edit = (layer: ImageLayer, recipe: (l: Draft<ImageLayer>) => void, label: string, coalesce?: string) => {
  endCompareOriginal(); // a change must be visible
  editLayers([layer.id], (l) => recipe(l as Draft<ImageLayer>), label, coalesce);
};

/** Holding the backslash key shows the original too (not while typing in a text field). */
function useHoldToCompare(layerId: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    let held = false;
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('textarea, [contenteditable="true"], input:not([type="range"]):not([type="checkbox"])');
    const down = (e: KeyboardEvent) => {
      if (e.key !== '\\' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
      e.preventDefault();
      held = true;
      beginCompareOriginal(layerId);
    };
    const up = () => {
      if (held) endCompareOriginal();
      held = false;
    };
    const keyUp = (e: KeyboardEvent) => e.key === '\\' && up();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', keyUp);
    window.addEventListener('blur', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', up);
      up();
    };
  }, [layerId, enabled]);
}

export function PhotoColourSection(props: { project: Project; layer: ImageLayer }) {
  const { project, layer } = props;
  const a = layer.photoAdjust ?? {};
  const changed = !isNeutralAdjust(layer.photoAdjust);
  const comparing = useCompareOriginal(layer.id);
  useHoldToCompare(layer.id, changed);
  // never leave the picture showing the original once the panel has moved on
  useEffect(() => () => endCompareOriginal(), [layer.id]);
  useEffect(() => {
    if (!changed) endCompareOriginal();
  }, [changed]);
  // a flag that came back without a button holding it (undo, an old autosave) is cleared
  useEffect(() => {
    if (layer.photoAdjustBypass && !comparing) dropStrayCompareFlag(layer.id);
  }, [layer.id, layer.photoAdjustBypass, comparing]);

  const look = resolveLook(project, layer);
  const paperName = getPaperType(look.paper.type).name;
  const set = (f: AdjustField, label: string) => (v: number) =>
    edit(
      layer,
      (l) => {
        const n = normalizeAdjust({ ...(l.photoAdjust ?? {}), [f]: v });
        if (n) l.photoAdjust = n;
        else delete l.photoAdjust;
      },
      `Photo colour: ${label}`,
      `photoAdjust-${f}`,
    );

  return (
    <Section title="Photo colour" id="photo-colour" level="simple" className="pp-photo-colour">
      {ROWS.map(([f, label, fx, ends, level]) => (
        <Setting key={f} level={level} changed={!!a[f]}>
          <div className="pc-row">
            <Slider
              label={label}
              fx={fx}
              value={a[f] ?? 0}
              min={-100}
              max={100}
              step={1}
              mark={0}
              typed
              defaultValue={0}
              ends={ends}
              format={signed}
              valueText={(v) => `${signed(v)}, ${v === 0 ? 'unchanged' : v > 0 ? ends[1] : ends[0]}`}
              hint={`${ends[0]} to ${ends[1]}. 0 leaves the picture as it is (double-click or press 0). Shift and an arrow key moves by 10.`}
              onChange={set(f, label)}
            />
            <span className="pc-reset">{a[f] ? <IconButton icon="undo" label={`Reset ${label}`} onClick={() => set(f, label)(0)} /> : null}</span>
          </div>
        </Setting>
      ))}
      {changed && (
        <Setting level="simple">
          <div className="pp-actions">
            <Button
              size="sm"
              variant="plain"
              active={comparing}
              title="Show the picture without your colour changes. Click again to bring them back, or hold the \ key."
              onClick={() => (comparing ? endCompareOriginal() : beginCompareOriginal(layer.id))}
            >
              Show original
            </Button>
            <Button size="sm" variant="plain" title="Put every photo colour slider back to 0" onClick={() => edit(layer, (l) => void delete l.photoAdjust, 'Photo colour: reset')}>
              Reset colours
            </Button>
          </div>
        </Setting>
      )}
      {/* a line of text, not a control: it is no Setting, so it does not count towards the Simple ceiling */}
      <p className="pp-desc pc-medium">{describeCondition(conditionFor(look.paper.type, look.paper.printMode), paperName)}</p>
    </Section>
  );
}
