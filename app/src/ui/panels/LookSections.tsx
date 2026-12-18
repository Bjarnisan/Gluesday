/**
 * CUT / PAPER / GLUE property sections. Values shown = effectiveLook(project, firstLayer) (style,
 * per-kind defaults, a lettering font's look, layer overrides); edits write layer.look overrides
 * on every selected piece. OWNER: panels/viewport agent.
 */
import type { CutParams, CutToolId, GlueParams, GlueTypeId, Layer, PaperParams, PaperTypeId, PrintModeId, Project } from '../../model/types';
import { isOverridden } from '../../model/look';
import { CUT_TOOLS, getCutTool, formatMarginMm, MARGIN_MAX_MM, MARGIN_MIN_MM, marginValueText } from '../../model/cutTools';
import { PAPER_TYPES, getPaperType } from '../../model/papers';
import { GLUE_TYPES, getGlueType } from '../../model/glues';
import { getStyle } from '../../model/styles';
import { Button, ChoiceChips, ColorSwatch, Select, Slider, type IconName } from '../kit';
import { OvrLabel, Section, Stops } from './controls';
import { effectiveLook, recutLayers, resetLook, setLook } from './layerOps';
import { glueSwatch, paperSwatch } from './swatches';

const CUT_ICON: Record<CutToolId, IconName> = {
  scissors: 'scissors',
  knife: 'knife',
  torn: 'torn',
  burned: 'flame',
  folded: 'fold',
  pinking: 'pinking',
  deckle: 'deckle',
  laser: 'laser',
};
const CUT_SHORT: Record<CutToolId, string> = {
  scissors: 'Scissors',
  knife: 'Knife',
  torn: 'Torn',
  burned: 'Burned',
  folded: 'Folded',
  pinking: 'Pinking',
  deckle: 'Deckle',
  laser: 'Laser',
};

export const SKILL_STOPS = [
  { label: 'Toddler', value: 0.05 },
  { label: 'Kid', value: 0.25 },
  { label: 'Grown-up', value: 0.55 },
  { label: 'Crafter', value: 0.8 },
  { label: 'Pro', value: 1 },
];

export function skillName(v: number): string {
  let best = SKILL_STOPS[0];
  for (const s of SKILL_STOPS) if (Math.abs(s.value - v) < Math.abs(best.value - v)) best = s;
  return best.label;
}

const PAPER_SHORT: Record<PaperTypeId, string> = {
  cardstock: 'Cardstock',
  construction: 'Coloured',
  printer: 'Printer',
  'glossy-photo': 'Glossy',
  'matte-photo': 'Matte',
  magazine: 'Magazine',
  newspaper: 'Newspaper',
  kraft: 'Kraft',
  cardboard: 'Cardboard',
  tissue: 'Tissue',
  watercolor: 'Watercolour',
  foil: 'Foil',
  glitter: 'Glitter',
  vellum: 'Vellum',
  wrapping: 'Gift wrap',
  parchment: 'Parchment',
};

export const PRINT_MODES: { value: PrintModeId; label: string; hint: string }[] = [
  { value: 'auto', label: 'Paper default', hint: "Whatever suits the paper (magazine = halftone, photo paper = photo...)" },
  { value: 'inkjet', label: 'Inkjet', hint: 'Plain-paper inkjet: soaked in, a bit dull, faint banding' },
  { value: 'photo', label: 'Photo print', hint: 'Photographic print: rich and smooth' },
  { value: 'halftone', label: 'Halftone (magazine)', hint: 'Offset CMYK rosette dots' },
  { value: 'newsprint', label: 'Newsprint', hint: 'Coarse halftone, grey paper, ink gain' },
  { value: 'photocopy', label: 'Photocopy', hint: 'High-contrast toner grit' },
  { value: 'riso', label: 'Risograph', hint: 'Limited inks, grain and misregistration' },
  { value: 'posterize', label: 'Flat colours', hint: 'Posterised flat colour areas (construction-paper cartoon)' },
  { value: 'silhouette', label: 'Plain paper — not printed', hint: 'Silhouette: the picture is not printed; the piece is plain paper (its own colour and texture) cut to the outline' },
  { value: 'none', label: 'As-is (no print effect)', hint: 'Colours and pictures shown exactly as they are; colour fills look like dyed paper' },
];

export const GLUE_SHORT: Record<GlueTypeId, string> = {
  none: 'Loose',
  'glue-stick': 'Glue stick',
  pva: 'White glue',
  'rubber-cement': 'Rubber',
  spray: 'Spray',
  'glitter-glue': 'Glitter',
  'hot-glue': 'Hot glue',
  'foam-pads': 'Foam pads',
  'tape-corners': 'Tape',
};

/** Messy-to-neat sliders sit flipped (neat on the right) but show the amount their label names. */
const flipFmt = (v: number): string => (1 - v).toFixed(2);
const flipText = (v: number): string => `${Math.round((1 - v) * 100)} percent`;

interface Props {
  project: Project;
  /** Selected piece layers (image/text/shape); edits apply to all of them. */
  layers: Layer[];
}

function useSection<S extends 'cut' | 'paper' | 'glue'>(props: Props, section: S) {
  const ids = props.layers.map((l) => l.id);
  const ovr = (f: string) => props.layers.some((l) => isOverridden(l, section, f));
  const any = props.layers.some((l) => l.look[section] && Object.keys(l.look[section]!).length > 0);
  return { ids, ovr, any };
}

export function CutSection(props: Props) {
  const { project, layers } = props;
  const look = effectiveLook(project, layers[0]).cut;
  const { ids, ovr, any } = useSection(props, 'cut');
  const set = (patch: Partial<CutParams>, key?: string) => setLook(ids, 'cut', patch, key);
  const reset = (f: keyof CutParams) => () => setLook(ids, 'cut', { [f]: undefined } as Partial<CutParams>);
  const L = (text: string, f: keyof CutParams) => <OvrLabel text={text} overridden={ovr(f)} onReset={reset(f)} />;
  const tool = getCutTool(look.tool);
  const holes = look.fillHoles === 'auto' ? 'auto' : look.fillHoles ? 'fill' : 'cut';
  const isImage = layers.some((l) => l.kind === 'image');
  return (
    <Section title="Cut" id="cut" collapsible onReset={() => resetLook(ids, 'cut')} canReset={any} className="pp-cut">
      <div className="pp-sub">{L('Cut with', 'tool')}</div>
      <div className="pp-cut-tools">
        <ChoiceChips<CutToolId>
          value={look.tool}
          columns={4}
          options={CUT_TOOLS.map((t) => ({ value: t.id, label: CUT_SHORT[t.id], icon: CUT_ICON[t.id], hint: `${t.name}: ${t.description}` }))}
          onChange={(v) => set({ tool: v })}
        />
      </div>
      <p className="pp-desc">{tool.description}</p>
      <Slider
        label={L('Skill', 'skill')}
        value={look.skill}
        min={0}
        max={1}
        step={0.01}
        ends={['Toddler', 'Pro']}
        format={(v) => `${skillName(v)} · ${Math.round(v * 100)}`}
        hint="How carefully it was cut: low skill = wobbly, chunky facets, notches, uneven margins"
        onChange={(v) => set({ skill: v }, 'skill')}
      />
      <Stops stops={SKILL_STOPS} value={look.skill} onPick={(v) => set({ skill: v })} />
      <Slider
        label={L('Margin around the subject', 'marginMm')}
        value={look.marginMm}
        min={MARGIN_MIN_MM}
        max={MARGIN_MAX_MM}
        step={0.1}
        mark={0}
        ends={['Into the subject', 'Wide border']}
        format={formatMarginMm}
        valueText={marginValueText}
        hint="Paper left around the subject when cutting it out. Below zero the cut goes inside the outline: trims a halo or a sloppy selection"
        onChange={(v) => set({ marginMm: v }, 'margin')}
      />
      <div className="pp-sub">{L('Margin shows', 'marginFill')}</div>
      <ChoiceChips<CutParams['marginFill']>
        value={look.marginFill}
        columns={3}
        options={[
          { value: 'source', label: isImage ? 'Photo' : 'Print', hint: 'The photo background around the subject stays visible' },
          { value: 'white', label: 'White', hint: 'A white border (the subject was printed with a white outline)' },
          { value: 'paper', label: 'Paper', hint: 'The plain paper colour' },
        ]}
        onChange={(v) => set({ marginFill: v })}
      />
      {/* messy-to-neat scales run messy left, neat right (like Skill): the thumb sits at 1 - the stored
          amount, the number shown is the amount the label names */}
      <Slider
        label={L('Roughness', 'roughness')}
        value={1 - look.roughness}
        min={0}
        max={1}
        step={0.01}
        ends={['Ragged', 'Clean']}
        format={flipFmt}
        valueText={flipText}
        hint="Extra raggedness on top of what the skill level gives"
        onChange={(v) => set({ roughness: 1 - v }, 'rough')}
      />
      <div className="pp-sub">{L('Holes inside the shape', 'fillHoles')}</div>
      <ChoiceChips<'auto' | 'cut' | 'fill'>
        value={holes}
        columns={3}
        options={[
          { value: 'auto', label: 'Auto', hint: tool.canCutHoles ? 'Big holes get cut out' : 'Scissors rarely cut holes: small ones stay filled' },
          { value: 'cut', label: 'Cut out', hint: 'Cut out interior holes (needs a knife really)' },
          { value: 'fill', label: 'Leave', hint: 'Leave the paper inside holes' },
        ]}
        onChange={(v) => set({ fillHoles: v === 'auto' ? 'auto' : v === 'fill' })}
      />
      <div className="pp-actions">
        <Button icon="refresh" onClick={() => recutLayers(ids)} title="Cut it again: same settings, new random wobbles">
          Re-cut
        </Button>
      </div>
    </Section>
  );
}

export function PaperSection(props: Props) {
  const { project, layers } = props;
  const look = effectiveLook(project, layers[0]).paper;
  const { ids, ovr, any } = useSection(props, 'paper');
  const set = (patch: Partial<PaperParams>, key?: string) => setLook(ids, 'paper', patch, key);
  const reset = (f: keyof PaperParams) => () => setLook(ids, 'paper', { [f]: undefined } as Partial<PaperParams>);
  const L = (text: string, f: keyof PaperParams) => <OvrLabel text={text} overridden={ovr(f)} onReset={reset(f)} />;
  const pt = getPaperType(look.type);
  const effPrint = look.printMode === 'auto' ? pt.defaultPrint : look.printMode;
  const halftone = effPrint === 'halftone' || effPrint === 'newsprint';
  const hasPrint = layers.some((l) => l.kind === 'image');
  return (
    <Section title="Paper" id="paper" collapsible onReset={() => resetLook(ids, 'paper')} canReset={any} className="pp-paper">
      <div className="pp-sub">{L('Printed on', 'type')}</div>
      <ChoiceChips<PaperTypeId>
        value={look.type}
        columns={4}
        options={PAPER_TYPES.map((p) => ({ value: p.id, label: PAPER_SHORT[p.id], swatch: paperSwatch(p.id), hint: `${p.name}: ${p.description}` }))}
        onChange={(v) => set({ type: v })}
      />
      <p className="pp-desc">{pt.description}</p>
      <div className="pp-frow pp-tint">
        <span className="pp-sub">{L('Paper colour', 'tint')}</span>
        <ColorSwatch color={look.tint ?? pt.baseColor} label="Paper colour" swatches={getStyle(project.styleId).palette.concat(['#ffffff', '#f4efe2', '#111111', '#b58a5a'])} onChange={(c) => set({ tint: c }, 'tint')} />
        <Button size="sm" variant="plain" disabled={look.tint == null} onClick={() => set({ tint: null })} title="Use the paper's own colour">
          natural
        </Button>
      </div>
      <Select<PrintModeId>
        label={L('Print', 'printMode')}
        value={look.printMode}
        options={PRINT_MODES.map((m) => ({
          ...m,
          // "Paper default (As-is)", not "Paper default (As-is (no print effect))"
          label: m.value === 'auto' ? `Paper default (${(PRINT_MODES.find((x) => x.value === pt.defaultPrint)?.label ?? pt.defaultPrint).replace(/\s*\(.*\)$/, '')})` : m.label,
        }))}
        onChange={(v) => set({ printMode: v })}
        hint={hasPrint ? 'How the picture is printed on the paper' : 'How the paper is printed (letters and shapes are usually unprinted coloured paper)'}
      />
      {halftone && (
        <Slider
          label={L('Halftone screen', 'halftoneLpi')}
          value={look.halftoneLpi}
          min={20}
          max={150}
          step={1}
          format={(v) => `${Math.round(v)} lpi`}
          hint="Lines per inch of the dot screen: lower = bigger, more visible dots"
          onChange={(v) => set({ halftoneLpi: v }, 'lpi')}
        />
      )}
      <Slider label={L('Wrinkles', 'wrinkle')} value={1 - look.wrinkle} min={0} max={1} step={0.01} ends={['Crumpled', 'Flat']} format={flipFmt} valueText={flipText} hint="Crumples and handling creases" onChange={(v) => set({ wrinkle: 1 - v }, 'wrinkle')} />
      <Slider label={L('Age', 'aging')} value={look.aging} min={0} max={1} step={0.01} hint="Yellowing, fading and wear" onChange={(v) => set({ aging: v }, 'aging')} />
    </Section>
  );
}

export function GlueSection(props: Props) {
  const { project, layers } = props;
  const look = effectiveLook(project, layers[0]).glue;
  const { ids, ovr, any } = useSection(props, 'glue');
  const set = (patch: Partial<GlueParams>, key?: string) => setLook(ids, 'glue', patch, key);
  const reset = (f: keyof GlueParams) => () => setLook(ids, 'glue', { [f]: undefined } as Partial<GlueParams>);
  const L = (text: string, f: keyof GlueParams) => <OvrLabel text={text} overridden={ovr(f)} onReset={reset(f)} />;
  const loose = look.type === 'none';
  return (
    <Section title="Glue" id="glue" collapsible onReset={() => resetLook(ids, 'glue')} canReset={any} className="pp-glue">
      <div className="pp-sub">{L('Stuck down with', 'type')}</div>
      <ChoiceChips<GlueTypeId>
        value={look.type}
        columns={3}
        options={GLUE_TYPES.map((g) => ({ value: g.id, label: GLUE_SHORT[g.id], swatch: glueSwatch(g.id), hint: `${g.name}: ${g.description}` }))}
        onChange={(v) => set({ type: v })}
      />
      <p className="pp-desc">{getGlueType(look.type).description}</p>
      {!loose && (
        <Slider label={L('Amount', 'amount')} value={look.amount} min={0} max={1} step={0.01} hint="How much adhesive is under the piece" onChange={(v) => set({ amount: v }, 'amount')} />
      )}
      {!loose && (
        <Slider
          label={L('Mess', 'mess')}
          value={1 - look.mess}
          min={0}
          max={1}
          step={0.01}
          ends={['Messy', 'Neat']}
          format={flipFmt}
          valueText={flipText}
          hint="Smears, squeeze-out and overspray beyond the edge"
          onChange={(v) => set({ mess: 1 - v }, 'mess')}
        />
      )}
      <Slider
        label={L('Lifted edges', 'lift')}
        value={1 - look.lift}
        min={0}
        max={1}
        step={0.01}
        ends={['Curling up', 'Flat']}
        format={flipFmt}
        valueText={flipText}
        hint="How much unglued edges and corners lift and curl off the card"
        onChange={(v) => set({ lift: 1 - v }, 'lift')}
      />
    </Section>
  );
}
