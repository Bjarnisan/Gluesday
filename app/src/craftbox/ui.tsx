/** Craft box: the tool's flyout (four pictures, size, colour) and the same settings for a picked thing. */
import { Button, ChoiceChips, ColorSwatch, Icon, Panel, Slider, CHRISTMAS_SWATCHES } from '../ui/kit';
import { LevelScope } from '../ui/level/LevelScope';
import { Setting } from '../ui/level/Setting';
import { useToolPrefs } from '../ui/panels/toolPrefs';
import { editLayers } from '../ui/panels/layerOps';
import { mm } from '../ui/panels/format';
import type { CraftKind, CraftLayer } from '../model/types';
import { CRAFT_DEFAULTS, CRAFT_KINDS } from './model';
import { MECH_NAMES } from '../mech/tag';
import { MECH_HINTS, MECH_READY, addMoving } from '../mech/menu';
import './craftbox.css';

export const CRAFT_HINTS: Record<CraftKind, string> = {
  cotton: 'Dab on the card for a tuft, or drag to draw a drift of cotton wool.',
  button: 'Click where the button goes.',
  eyes: 'Click where the pair of eyes goes.',
  yarn: 'Drag to lay yarn along your line.',
  pin: 'Click where the split pin goes through the paper.',
};

const SIZE_LABEL: Record<CraftKind, string> = { cotton: 'Width of the tuft', button: 'Button size', eyes: 'Size of each eye', yarn: 'Thickness', pin: 'Size of the head' };

const SWATCHES: Record<CraftKind, string[]> = {
  cotton: ['#f6f5f2', '#f4c9d2', '#c5dcf0', '#f4e3a1', '#c9e3bd'],
  button: ['#c23b33', '#ece8de', '#e6dcc2', '#2f5f9e', '#2f6b45', '#e0a526', '#222226', '#8a5a36'],
  eyes: [],
  yarn: ['#b3262c', '#2f6b45', '#d0a63a', '#ece8de', '#2f5f9e', '#8a5a36', '#222226'],
  pin: ['#c99a3c', '#b9bcc0', '#b3262c', '#2f6b45', '#2f5f9e', '#ece8de'],
};

function Colour(props: { craft: CraftKind; value: string; onChange: (c: string) => void }) {
  if (!SWATCHES[props.craft].length) return null;
  return (
    <Setting level="simple">
      <div className="pp-sub">Colour</div>
      <ColorSwatch color={props.value} swatches={[...new Set([...SWATCHES[props.craft], ...CHRISTMAS_SWATCHES])]} onChange={props.onChange} label="Colour" />
    </Setting>
  );
}

function YarnKind(props: { value: 'cord' | 'wool'; onChange: (v: 'cord' | 'wool') => void }) {
  return (
    <Setting level="simple">
      <div className="pp-sub">Kind of yarn</div>
      <ChoiceChips<'wool' | 'cord'>
        ariaLabel="Kind of yarn"
        value={props.value}
        columns={2}
        options={[
          { value: 'wool', label: 'Knitting wool', hint: 'Soft, fuzzy and plump.' },
          { value: 'cord', label: 'Cord', hint: 'A hard twisted string.' },
        ]}
        onChange={props.onChange}
      />
    </Setting>
  );
}

export function CraftFlyout() {
  const craft = useToolPrefs((s) => s.craftKind);
  const sizes = useToolPrefs((s) => s.craftSizes);
  const colors = useToolPrefs((s) => s.craftColors);
  const yarn = useToolPrefs((s) => s.craftYarn);
  const set = useToolPrefs((s) => s.set);
  const d = CRAFT_DEFAULTS[craft];
  return (
    <LevelScope id="flyout:craft" title="Craft box" level="simple" chip="none">
      <Setting level="simple">
        <div className="cb-things">
          {CRAFT_KINDS.map((k) => (
            <Button key={k} className="cb-thing" active={craft === k} title={CRAFT_HINTS[k]} onClick={() => set({ craftKind: k })}>
              <Icon name={k} size={34} />
              <span>{CRAFT_DEFAULTS[k].name}</span>
            </Button>
          ))}
        </div>
        <div className="pp-sub">Parts that move</div>
        <div className="cb-things cb-moves">
          {MECH_READY.map((k) => (
            <Button key={k} className="cb-thing" title={MECH_HINTS[k]} onClick={() => void addMoving(k)}>
              <Icon name={k} size={34} />
              <span>{MECH_NAMES[k]}</span>
            </Button>
          ))}
        </div>
      </Setting>
      <Setting level="simple">
        <Slider label={SIZE_LABEL[craft]} fx={craft === 'yarn' ? 'width' : 'size'} value={sizes[craft] ?? d.sizeMm} min={d.minMm} max={d.maxMm} step={craft === 'yarn' ? 0.1 : 0.5} format={mm} onChange={(v) => set({ craftSizes: { ...sizes, [craft]: v } })} />
      </Setting>
      <Colour craft={craft} value={colors[craft] ?? d.color} onChange={(c) => set({ craftColors: { ...colors, [craft]: c } })} />
      {craft === 'yarn' && <YarnKind value={yarn} onChange={(v) => set({ craftYarn: v })} />}
      <p className="tb-hint">{CRAFT_HINTS[craft]}</p>
    </LevelScope>
  );
}

/** The settings of one picked craft box thing (right-hand panel). */
export function CraftProps(props: { layer: CraftLayer }) {
  const { layer } = props;
  const d = CRAFT_DEFAULTS[layer.craft];
  const edit = (recipe: (l: CraftLayer) => void, label: string) => editLayers([layer.id], (l) => recipe(l as CraftLayer), label, `craft-${label}`);
  return (
    <Panel tone="note" seed="pp-craft" title={d.name}>
      <Setting level="simple">
        <Slider label={SIZE_LABEL[layer.craft]} fx={layer.craft === 'yarn' ? 'width' : 'size'} value={layer.sizeMm} min={d.minMm} max={d.maxMm} step={layer.craft === 'yarn' ? 0.1 : 0.5} format={mm} onChange={(v) => edit((l) => void (l.sizeMm = v), 'Size')} />
      </Setting>
      <Colour craft={layer.craft} value={layer.color} onChange={(c) => edit((l) => void (l.color = c), 'Colour')} />
      {layer.craft === 'yarn' && <YarnKind value={layer.yarn ?? 'wool'} onChange={(v) => edit((l) => void (l.yarn = v), 'Yarn')} />}
    </Panel>
  );
}
