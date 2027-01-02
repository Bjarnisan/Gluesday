/**
 * CUT / PAPER / GLUE property sections. Values shown = effectiveLook(project, firstLayer) (style,
 * per-kind defaults, a lettering font's look, layer overrides); edits write layer.look overrides
 * on every selected piece. OWNER: panels/viewport agent.
 */
import { PRESSING_V, STITCH_MARKS } from '../../model/newMarks';
import { useRef } from 'react';
import { PAPER } from '../../model/paperColours';
import type { CutParams, CutToolId, GlueParams, GlueTypeId, ID, ImageLayer, Layer, PaperParams, PaperTypeId, PrintModeId, Project, StitchKind } from '../../model/types';
import { STITCH_KINDS } from '../../craftbox/model';
import { SEAM_THREAD } from '../../craftbox/stitches';
import { isOverridden } from '../../model/look';
import { CUT_PAGE, USED_PRINT } from '../../model/newMarks';
import { isPage, printsOf, USED_NAMES, type UsedPrint } from '../../model/usedPrint';
import { inkBleedSliderShown } from '../../build/watercolour';
import { PIECE_DEFAULT_LOOK, type PieceDefaultField } from '../../model/pieceDefaults';
import { followState, setFollow, type FollowState } from '../../state/pieceDefaults';
import { useStore } from '../../state/store';
import { CUT_TOOLS, getCutTool, formatMarginMm, MARGIN_MAX_MM, MARGIN_MIN_MM, marginValueText } from '../../model/cutTools';
import { HANDMADE_PAPER, SHELF_PAPERS, getPaperType, isEmbossed, isWatercolour, shelfPaperOf, stockOf, surfacesOf } from '../../model/papers';
import { GLUE_TYPES, getGlueType } from '../../model/glues';
import { getStyle } from '../../model/styles';
import { defaultPressing } from '../../glue/contact';
import { formatSkill, skillName, SKILL_END_NAMES, SKILL_LADDER, SKILL_WORDS } from '../../model/skill';
import { Button, ChoiceChips, ColorSwatch, Select, Slider } from '../kit';
import { useAnew } from '../kit/anew';
import { ovrLabel, Section, Stops } from './controls';
import { customNowStatus, defaultValueName, followAgainStatus, isNoopPick, type FollowChoice } from './defaultsText';
import { FollowRow } from './FollowRow';
import { Setting } from '../level/Setting';
import { PinchRow } from './PinchRow';
import { useWho } from './who';
import { editLayers, effectiveLook, recutLayers, resetLook, setLook } from './layerOps';
import { isPhotoPaper } from '../../build/printBorder';
import { glueSwatch, paperSwatch, sheetSwatch } from './swatches';
import { cutFrom, throwAway, UNDRESS } from '../../papermill/actions';
import { sheetLabel, sheetsOf } from '../../papermill/sheets';
import { DOT_PITCH_MAX_MM, DOT_PITCH_MIN_MM, DOT_STEP_MM, dotLpiForPitch, dotPitchText, dotSliderValue, pct, pctText } from './format';

/** The skill ladder's stops under the Skill slider: the full level names (never the short chip text). */
export const SKILL_STOPS = SKILL_LADDER.map((s) => ({ label: s.name, value: s.value, hint: `${s.name}: ${s.description}` }));

import { CUT_ICON, CUT_SHORT } from './cutToolLooks';


const PAPER_SHORT: Record<PaperTypeId, string> = {
  cardstock: 'Cardstock',
  'cardstock-ribbed': 'Cardstock',
  'cardstock-canvas': 'Cardstock',
  construction: 'Coloured',
  felt: 'Felt',
  printer: 'Printer',
  'glossy-photo': 'Glossy',
  'matte-photo': 'Matte',
  magazine: 'Magazine',
  newspaper: 'Newspaper',
  kraft: 'Kraft',
  cardboard: 'Cardboard',
  tissue: 'Tissue',
  watercolor: 'Watercolour',
  handmade: 'Handmade',
  foil: 'Foil',
  glitter: 'Glitter',
  vellum: 'Vellum',
  wrapping: 'Gift wrap',
  parchment: 'Parchment',
  recycled: 'Recycled',
  crepe: 'Crepe',
  washi: 'Washi',
  laid: 'Laid',
  linen: 'Linen',
  greyboard: 'Grey board',
  'watercolor-smooth': 'Watercolour',
  'watercolor-rough': 'Watercolour',
};

export const PRINT_MODES: { value: PrintModeId; label: string; hint: string }[] = [
  { value: 'auto', label: 'Paper default', hint: "Whatever suits the paper (magazine = halftone, photo paper = photo...)" },
  { value: 'inkjet', label: 'Inkjet', hint: 'Plain-paper inkjet: soaked in, a bit dull, faint banding' },
  { value: 'photo', label: 'Photo print', hint: 'Photographic print: rich and smooth' },
  { value: 'halftone', label: 'Halftone (magazine)', hint: 'Magazine print: tiny dots in four inks' },
  { value: 'newsprint', label: 'Newsprint', hint: 'Coarse halftone, grey paper, ink gain' },
  { value: 'photocopy', label: 'Photocopy', hint: 'High-contrast toner grit' },
  // (the id stays 'riso': stored projects keep working; the shown name is generic, no trade names: NFR-036)
  { value: 'riso', label: 'Stencil print (two inks)', hint: 'Two or three bright inks, grainy, slightly out of line' },
  { value: 'posterize', label: 'Flat colours', hint: 'Posterised flat colour areas (construction-paper cartoon)' },
  { value: 'silhouette', label: 'Plain paper — not printed', hint: 'The picture is not printed: the piece is plain paper (its own colour and texture) cut to the outline' },
  { value: 'none', label: 'As-is (no print effect)', hint: 'Colours and pictures shown exactly as they are; colour fills look like dyed paper' },
];

const THREADS = ['#b3262c', '#2f6b45', '#d0a63a', '#ece8de', '#2f5f9e', '#8a5a36', '#222226'];

export const GLUE_SHORT: Record<GlueTypeId, string> = {
  none: 'Loose',
  'glue-stick': 'Glue stick',
  pva: 'White glue',
  'rubber-cement': 'Rubber cement',
  spray: 'Spray',
  'glitter-glue': 'Glitter',
  'hot-glue': 'Hot glue',
  'foam-pads': 'Foam pads',
  'tape-corners': 'Tape',
  stitched: 'Sewn',
};

/**
 * What the three Holes chips do with the chosen cut tool. Scissors reach a hole with a slit in from the edge, a
 * fold or a poke with the tip (the hand's technique); a knife or a laser cuts it directly; the other tools
 * (torn, burned, folded, pinking, deckle) cannot cut holes well, so "Auto" leaves them filled.
 */
export function holeChipHints(toolId: CutToolId): { auto: string; cut: string; fill: string } {
  const canCut = getCutTool(toolId).canCutHoles;
  return {
    auto: canCut ? 'Cuts out the holes this hand would bother with: more skill, smaller holes' : 'Holes stay filled with this tool',
    cut:
      toolId === 'scissors'
        ? 'Cuts out every hole the way this hand would: a slit in from the edge, a fold, or a poke with the tip'
        : canCut
          ? 'Cuts out every hole'
          : 'Cuts out every hole, as well as this tool can',
    fill: 'Leave the paper inside holes',
  };
}

/** What a readout shows when the selected pieces differ in that setting. */
export const MIXED = 'mixed';
const mixedText = () => 'mixed values';

interface Props {
  project: Project;
  /** Selected piece layers (image/text/shape); edits apply to all of them. */
  layers: Layer[];
}

/**
 * Per field: do the selected pieces differ? (Their effective look, so style and font defaults count.) A mixed
 * control shows "mixed" (sliders) or no picked chip; nothing is written until the user changes it, and then the
 * new value goes to every selected piece.
 */
export function mixedFields(project: Project, layers: Layer[], section: 'cut' | 'paper' | 'glue'): (field: string) => boolean {
  if (layers.length < 2) return () => false;
  const looks = layers.map((l) => effectiveLook(project, l)[section] as unknown as Record<string, unknown>);
  return (f) => looks.some((x) => JSON.stringify(x[f]) !== JSON.stringify(looks[0][f]));
}

/** Opens the Style tab (the link of "Using the default: ... (Style tab)"). */
const openStyleTab = () => {
  useStore.getState().setUi({ rightTab: 'style' });
  // the "Every piece" section sits below the project style cards, out of sight in a window of this height: bring it up once the tab has drawn
  let frames = 0;
  const reveal = () => {
    const el = document.querySelector<HTMLElement>('.sp-every');
    if (el) el.scrollIntoView({ block: 'start' });
    else if (++frames < 30) requestAnimationFrame(reveal);
  };
  requestAnimationFrame(reveal);
};

/**
 * The Follow default / Custom chips of Skill and "Stuck down with": Follow deletes the piece's own value, Custom keeps the
 * value it shows as its own (state/pieceDefaults setFollow, one undo step each). The status line names the value the piece
 * has now. Choosing the chip that is already picked does nothing.
 */
export function chooseFollow(ids: ID[], field: PieceDefaultField, current: FollowState, choice: FollowChoice): void {
  if (choice === current) return;
  const follow = choice === 'follow';
  if (field === 'skill') setFollow(ids, 'cut', 'skill', follow);
  else setFollow(ids, 'glue', 'type', follow);
  const { project, setUi } = useStore.getState();
  const layer = project.layers.find((l) => l.id === ids[0]);
  if (!layer) return;
  const where = PIECE_DEFAULT_LOOK[field];
  const value = (effectiveLook(project, layer)[where.section] as unknown as Record<string, number | GlueTypeId>)[where.key];
  const name = defaultValueName(field, value);
  setUi({ status: follow ? followAgainStatus(field, name) : customNowStatus(field, name) });
}

function useSection<S extends 'cut' | 'paper' | 'glue'>(props: Props, section: S) {
  const ids = useWho(props.layers);
  const ovr = (f: string) => props.layers.some((l) => isOverridden(l, section, f));
  const any = props.layers.some((l) => l.look[section] && Object.keys(l.look[section]!).length > 0);
  const mixed = mixedFields(props.project, props.layers, section);
  /** A slider's readout and spoken value: "mixed" while the pieces differ. */
  const fmt = (f: string, format: (v: number) => string, text?: (v: number) => string) =>
    mixed(f) ? { format: () => MIXED, valueText: mixedText, mixed: true } : { format, valueText: text };
  return { ids, ovr, any, mixed, fmt };
}

export function CutSection(props: Props) {
  const { project, layers } = props;
  const look = effectiveLook(project, layers[0]).cut;
  const { ids, ovr, any, mixed, fmt } = useSection(props, 'cut');
  const set = (patch: Partial<CutParams>, key?: string) => setLook(ids(), 'cut', patch, key);
  const reset = (f: keyof CutParams) => () => setLook(ids(), 'cut', { [f]: undefined } as Partial<CutParams>);
  const L = (text: string, f: keyof CutParams) => ovrLabel(text, ovr(f), reset(f));
  const tool = getCutTool(look.tool);
  const skillState = followState(project, layers, 'cut', 'skill');
  const holes = look.fillHoles === 'auto' ? 'auto' : look.fillHoles ? 'fill' : 'cut';
  const holeHints = holeChipHints(look.tool);
  // the margin is photo paper left around the subject: letters and paper shapes have none
  const isImage = layers.some((l) => l.kind === 'image');
  // a paper shape has no holes to cut (letters do: the counters of O, A, B...)
  const shapesOnly = layers.every((l) => l.kind === 'shape');
  // order: measured impact x how often it is used; conditional controls sit under their parent
  return (
    <Section title="Cut" id="cut" level="simple" collapsible onReset={() => resetLook(ids(), 'cut')} canReset={any} className="pp-cut">
      {isImage && (
        <>
          <Setting level="simple" changed={ovr('marginMm')}>
          <Slider
            label={L('Margin around the subject', 'marginMm')}
            fx="margin"
            value={look.marginMm}
            min={MARGIN_MIN_MM}
            max={MARGIN_MAX_MM}
            step={0.1}
            mark={0}
            ends={['Into the subject', 'Wide border']}
            {...fmt('marginMm', formatMarginMm, marginValueText)}
            hint="Paper left around the subject when cutting it out. Below zero the cut goes inside the outline: trims a halo or a sloppy selection"
            onChange={(v) => set({ marginMm: v }, 'margin')}
          />
          </Setting>
          <Setting level="more" changed={ovr('marginFill')}>
          <div className="pp-sub">{L('Margin shows', 'marginFill')}</div>
          <ChoiceChips<CutParams['marginFill']>
            value={mixed('marginFill') ? ('' as CutParams['marginFill']) : look.marginFill}
            columns={2}
            options={[
              { value: 'source', label: 'Photo', hint: 'The photo background around the subject stays visible' },
              { value: 'subject', label: 'Own colours', hint: 'The colours of the subject go on past its edge, so no background shows' },
              { value: 'white', label: 'White', hint: 'A white border (the subject was printed with a white outline)' },
              { value: 'paper', label: 'Paper', hint: 'The plain paper colour' },
            ]}
            onChange={(v) => set({ marginFill: v })}
          />
          </Setting>
        </>
      )}
      <Setting level="simple" changed={ovr('tool')}>
      <div className="pp-sub">{L('Cut with', 'tool')}</div>
      <div className="pp-cut-tools">
        <ChoiceChips<CutToolId>
          value={mixed('tool') ? ('' as CutToolId) : look.tool}
          columns={4}
          options={CUT_TOOLS.map((t) => ({ value: t.id, label: CUT_SHORT[t.id], icon: CUT_ICON[t.id], hint: `${t.name}: ${t.description}` }))}
          onChange={(v) => set({ tool: v })}
        />
      </div>
      <p className="pp-desc">{mixed('tool') ? 'The selected pieces are cut with different tools: pick one for all of them.' : tool.description}</p>
      </Setting>
      {/* Skill follows the card-wide default (Style tab) or is the piece's own: the chips replace the round reset mark here. The
          chips, the slider and its five stops are one Setting */}
      <Setting level="simple" changed={ovr('skill')}>
      <FollowRow
        field="skill"
        state={skillState}
        valueName={mixed('skill') ? null : skillName(look.skill)}
        onChoose={(c) => chooseFollow(ids(), 'skill', skillState, c)}
        onOpenStyleTab={openStyleTab}
      />
      {/* (always the same element: a touch that makes the piece custom must not remount the slider under the pointer) */}
      <div className={skillState === 'follow' ? 'pp-follow-on' : undefined}>
        <Slider
          label="Skill"
          fx={mixed('tool') ? 'skill' : look.tool === 'torn' ? 'skillTearing' : look.tool === 'folded' ? 'skillFolding' : 'skill'}
          value={look.skill}
          min={0}
          max={1}
          step={0.01}
          ends={[SKILL_LADDER[0].name, SKILL_LADDER[SKILL_LADDER.length - 1].name]}
          {...fmt('skill', formatSkill, formatSkill)}
          hint={`Who cut it: ${SKILL_END_NAMES[0]} = wobbly, chunky, notched, uneven margins; ${SKILL_END_NAMES[1]} = no mistakes at all, slightly better than the tool physically allows`}
          onChange={(v) => set({ skill: v }, 'skill')}
        />
        <p className="pp-desc">{SKILL_WORDS}</p>
        <Stops stops={SKILL_STOPS} value={look.skill} onPick={(v) => (isNoopPick(skillState, mixed('skill'), Math.abs(v - look.skill) < 1e-9) ? undefined : set({ skill: v }))} />
      </div>
      </Setting>
      {/* every slider reads like its title: more to the right (Roughness: Clean to Ragged) */}
      <Setting level="more" changed={ovr('roughness')}>
      <Slider
        label={L('Roughness', 'roughness')}
        fx="roughness"
        value={look.roughness}
        min={0}
        max={1}
        step={0.01}
        ends={['Clean', 'Ragged']}
        {...fmt('roughness', pct, pctText)}
        hint="Extra raggedness on top of what the skill level gives"
        onChange={(v) => set({ roughness: v }, 'rough')}
      />
      </Setting>
      {!shapesOnly && (
        <Setting level="more" changed={ovr('fillHoles')}>
          <div className="pp-sub">{L('Holes inside the shape', 'fillHoles')}</div>
          <ChoiceChips<'auto' | 'cut' | 'fill'>
            value={mixed('fillHoles') ? ('' as 'auto') : holes}
            columns={3}
            options={[
              { value: 'auto', label: 'Auto', hint: holeHints.auto },
              { value: 'cut', label: 'Cut out', hint: holeHints.cut },
              { value: 'fill', label: 'Leave', hint: holeHints.fill },
            ]}
            onChange={(v) => set({ fillHoles: v === 'auto' ? 'auto' : v === 'fill' })}
          />
        </Setting>
      )}
      <Setting level="more">
        <div className="pp-actions">
          <Button icon="refresh" onClick={() => recutLayers(ids())} title="Cut it again: same settings, a new random wobble">
            New wobble
          </Button>
        </div>
      </Setting>
    </Section>
  );
}

/** The creases of the piece the panel is about now (the section around it may have been drawn for one that looks the same). */
const PiecePinch = ({ id }: { id: ID }) => <PinchRow target={useAnew() || id} />;

const borderText = (v: number): string => (v > 0 ? `${v} mm` : 'None');

export function PaperSection(props: Props) {
  const { project, layers } = props;
  const look = effectiveLook(project, layers[0]).paper;
  const { ids, ovr, any, mixed, fmt } = useSection(props, 'paper');
  const set = (patch: Partial<PaperParams>, key?: string) => setLook(ids(), 'paper', patch, key);
  const reset = (f: keyof PaperParams) => () => setLook(ids(), 'paper', { [f]: undefined } as Partial<PaperParams>);
  const L = (text: string, f: keyof PaperParams) => ovrLabel(text, ovr(f), reset(f));
  const pt = getPaperType(look.type);
  /** A pointer is on the Dot size slider (a drag or a click): without one the change came from a key (see dotLpiForPitch). */
  const pointerDown = useRef(false);
  const effPrint = look.printMode === 'auto' ? pt.defaultPrint : look.printMode;
  const halftone = effPrint === 'halftone' || effPrint === 'newsprint';
  // the paper colour shows only under a printed photo: letters and shapes take their colour from the lettering
  // colours / the shape's paper colour
  const hasPrint = layers.some((l) => l.kind === 'image');
  const prints = printsOf(look.type, layers.every((l) => l.kind === 'shape') ? 'shape' : 'text');
  // Simple shows what the paper IS for every kind of piece (glitter or kraft letters are a first-card step); how it is printed,
  // and the paper's own colour under a photo, are one chip away: the style and the paper already chose them to match
  // order: measured impact x how often it is used; Dot size sits under Print, which switches it on
  return (
    <Section title="Paper" id="paper" level="simple" collapsible onReset={() => resetLook(ids(), 'paper')} canReset={any} className="pp-paper">
      <Setting level="more" changed={ovr('printMode')}>
      <Select<PrintModeId>
        label={L(mixed('printMode') ? 'Print (mixed)' : 'Print', 'printMode')}
        value={look.printMode}
        options={PRINT_MODES.map((m) => ({
          ...m,
          // "Paper default (As-is)", not "Paper default (As-is (no print effect))"
          label: m.value === 'auto' ? `Paper default (${(PRINT_MODES.find((x) => x.value === pt.defaultPrint)?.label ?? pt.defaultPrint).replace(/\s*\(.*\)$/, '')})` : m.label,
        }))}
        onChange={(v) => set({ printMode: v })}
        hint={hasPrint ? 'How the picture is printed on the paper' : 'How the paper is printed (letters and shapes are usually unprinted coloured paper)'}
      />
      </Setting>
      {halftone && (
        <Setting level="more" changed={ovr('halftoneLpi')}>
        {/* right = bigger dots (UI-96): the slider shows the dot pitch in mm (25.4 / lines per inch), the model keeps lines per inch */}
        <Slider
          label={L('Dot size', 'halftoneLpi')}
          fx="dots"
          value={dotSliderValue(look.halftoneLpi)}
          min={DOT_PITCH_MIN_MM}
          max={DOT_PITCH_MAX_MM}
          step={DOT_STEP_MM}
          ends={['Fine dots', 'Big dots']}
          {...fmt('halftoneLpi', dotPitchText)}
          hint="How big the printed dots are: to the right the dots get bigger and easier to see"
          onGesture={(on) => void (pointerDown.current = on)}
          onChange={(v) => {
            const lpi = dotLpiForPitch(v, look.halftoneLpi, !pointerDown.current);
            if (lpi !== look.halftoneLpi) set({ halftoneLpi: lpi }, 'lpi');
          }}
        />
        </Setting>
      )}
      {hasPrint && (
        <Setting level="more" changed={ovr('tint')}>
        <div className="pp-frow pp-tint">
          <span className="pp-sub">{L(mixed('tint') ? 'Paper colour (mixed)' : 'Paper colour', 'tint')}</span>
          <ColorSwatch color={look.tint ?? pt.baseColor} label="Paper colour" swatches={getStyle(project.styleId).palette.concat(['#ffffff', '#f4efe2', PAPER.black, '#b58a5a'])} onChange={(c) => set({ tint: c }, 'tint')} />
          <Button size="sm" variant="plain" disabled={look.tint == null} onClick={() => set({ tint: null })} title="Use the paper's own colour">
            natural
          </Button>
        </div>
        </Setting>
      )}
      <Setting level="simple" changed={ovr('type')}>
      <div className="pp-sub">{L('Printed on', 'type')}</div>
      <ChoiceChips<string>
        value={mixed('type') || mixed('sheetId') ? '' : look.sheet ? `sheet:${look.sheet.id}` : shelfPaperOf(look.type)}
        columns={3}
        options={[
          ...SHELF_PAPERS.map((p) => ({ value: p.id as string, label: PAPER_SHORT[p.id], swatch: paperSwatch(p.id), hint: `${p.name}: ${p.description}` })),
          // your own sheets, made from the desk's scraps
          ...sheetsOf(project).map((h) => ({ value: `sheet:${h.id}`, label: sheetLabel(h).replace('Handmade', 'Own'), swatch: sheetSwatch(h), hint: `${sheetLabel(h)} paper: ${HANDMADE_PAPER.description}` })),
        ]}
        // (already on watercolour paper or card stock: it keeps its surface)
        onChange={(v) => (!mixed('type') && !look.sheet && surfacesOf(look.type) && v === shelfPaperOf(look.type) ? undefined : v.startsWith('sheet:') ? cutFrom(v.slice(6), ids()) : set({ type: v as PaperTypeId, ...(layers.some((l) => l.look.paper?.sheetId) ? UNDRESS : {}) }))}
      />
      <p className="pp-desc">{mixed('type') ? 'The selected pieces are on different papers: pick one for all of them.' : pt.description}</p>
      {!mixed('type') && !look.sheet && isWatercolour(look.type) && <PaperSurfaceChoice value={look.type} onChange={(type) => set({ type })} />}
      {look.sheet && !mixed('sheetId') && (
        <div className="pp-actions">
          <Button size="sm" variant="plain" icon="trash" onClick={() => throwAway(look.sheet!.id)} title="Remove this sheet; what was cut from it goes back on ordinary paper">
            Throw this sheet away
          </Button>
        </div>
      )}
      </Setting>
      {!mixed('type') && !look.sheet && stockOf(look.type) === 'cardstock' && surfacesOf(look.type) && (
        <Setting level="more" changed={isEmbossed(look.type)}>
          <PaperSurfaceChoice value={look.type} onChange={(type) => set({ type })} />
        </Setting>
      )}
      {/* (the sheet was something else before: build/usedSheet.ts) */}
      {!mixed('type') && !look.sheet && !hasPrint && prints.length > 0 && ((isPage(look.type) ? CUT_PAGE : USED_PRINT) || look.used) && (
        <Setting level="more" changed={ovr('used')}>
        <Select<UsedPrint>
          label={L(mixed('used') ? 'Printed with (mixed)' : 'Printed with', 'used')}
          value={look.used ?? 'plain'}
          options={prints.map((value) => ({ value, label: USED_NAMES[value] }))}
          onChange={(v) => set({ used: v })}
          hint={isPage(look.type) ? 'What was on the page the piece was cut from; each piece is cut from another place on it' : 'What was on the gift wrap the piece was cut from; each piece is cut from another place on it'}
        />
        </Setting>
      )}
      {inkBleedSliderShown(hasPrint, look.type) && (
        <Setting level="more" changed={ovr('inkBleed')}>
        <Slider label={L('Water', 'inkBleed')} fx="colourBleed" value={look.inkBleed ?? 0.5} min={0} max={1} step={0.01} ends={['Dry', 'Wet']} {...fmt('inkBleed', pct, pctText)} hint="How much water the picture is painted with: to the right the colours run and mix more, all the way to the left it stays a crisp print" onChange={(v) => set({ inkBleed: v }, 'inkBleed')} />
        </Setting>
      )}
      {/* (on the print itself, not the paper's look: build/printBorder.ts) */}
      {!mixed('type') && isPhotoPaper(look.type) && layers.every((l) => l.kind === 'image') && (
        <Setting level="more">
        <Slider label="White border" fx="margin" value={(layers[0] as ImageLayer).printBorderMm ?? 0} min={0} max={6} step={0.5} ends={['None', 'Wide']} format={borderText} hint="The white edge a photo shop leaves round a print: cut the piece to another shape and the border is cut with it" onChange={(v) => editLayers(ids(), (l) => void (v > 0 ? ((l as ImageLayer).printBorderMm = v) : delete (l as ImageLayer).printBorderMm), 'White border', 'print-border')} />
        </Setting>
      )}
      <Setting level="more" changed={ovr('aging')}>
      <Slider label={L('Age', 'aging')} fx="age" value={look.aging} min={0} max={1} step={0.01} ends={['New', 'Old']} {...fmt('aging', pct, pctText)} hint="Yellowing, fading and wear" onChange={(v) => set({ aging: v }, 'aging')} />
      </Setting>
      <Setting level="more" changed={ovr('wrinkle')}>
      <Slider label={L('Wrinkles', 'wrinkle')} fx="wrinkles" value={look.wrinkle} min={0} max={1} step={0.01} ends={['Flat', 'Crumpled']} {...fmt('wrinkle', pct, pctText)} hint="Crumples and handling creases" onChange={(v) => set({ wrinkle: v, folds: 1 }, 'wrinkle')} />
        {/* (on one piece of paper: cut-outs, pictures and lettering; handwriting is ink) */}
        {layers.length === 1 && (layers[0].kind === 'image' || layers[0].kind === 'shape' || (layers[0].kind === 'text' && !layers[0].written)) && <PiecePinch id={layers[0].id} />}
      </Setting>
    </Section>
  );
}

/** Watercolour paper and card stock are each one paper in the list; what their surface is like is chosen below it. */
export function PaperSurfaceChoice(props: { value: PaperTypeId; onChange: (v: PaperTypeId) => void }) {
  const kinds = surfacesOf(props.value);
  if (!kinds) return null;
  return (
    <>
      <div className="pp-sub">Surface</div>
      <ChoiceChips<PaperTypeId>
        ariaLabel={`Surface of the ${getPaperType(props.value).name.toLowerCase()}`}
        value={props.value}
        columns={3}
        options={kinds.map((w) => ({ value: w.id, label: w.label, hint: getPaperType(w.id).description }))}
        onChange={props.onChange}
      />
    </>
  );
}

export function GlueSection(props: Props) {
  const { project, layers } = props;
  const full = effectiveLook(project, layers[0]);
  const look = full.glue;
  const { skill: cutSkill } = full.cut; // ladder value, only to show the maker's default pressing
  const { ids, ovr, any, mixed, fmt } = useSection(props, 'glue');
  const set = (patch: Partial<GlueParams>, key?: string) => setLook(ids(), 'glue', patch, key);
  const reset = (f: keyof GlueParams) => () => setLook(ids(), 'glue', { [f]: undefined } as Partial<GlueParams>);
  const L = (text: string, f: keyof GlueParams) => ovrLabel(text, ovr(f), reset(f));
  const loose = look.type === 'none';
  const sewn = look.type === 'stitched';
  const glueState = followState(project, layers, 'glue', 'type');
  // on flat styles the glue barely shows: the section starts folded (a caret the user
  // clicked is remembered and wins)
  const flat = getStyle(project.styleId).depthScale < 0.5;
  // a paper shape's glue is the card-wide default (Style tab) unless it was changed by hand: behind the chip (the Simple
  // budget of the Paper shape panel; a piece that is custom keeps its rows). Every other kind keeps it basic.
  const shapesOnly = layers.every((l) => l.kind === 'shape');
  const gl: 'simple' | 'more' = shapesOnly ? 'more' : 'simple';
  const keep = shapesOnly && (glueState !== 'follow' || ovr('type'));
  // order: "Stuck down with" first (it switches the sliders below on and off), then measured impact (plan 1.4)
  return (
    <Section title="Glue" id="glue" level="simple" collapsible defaultCollapsed={flat} onReset={() => resetLook(ids(), 'glue')} canReset={any} className="pp-glue">
      {/* the label has no round reset mark: the Follow default / Custom chips below say whether it is the piece's own */}
      <Setting level={gl} changed={ovr('type')} keepWhen={keep}>
      <div className="pp-sub">Stuck down with</div>
      <FollowRow
        field="glueType"
        state={glueState}
        valueName={mixed('type') ? null : defaultValueName('glueType', look.type)}
        onChoose={(c) => chooseFollow(ids(), 'glueType', glueState, c)}
        onOpenStyleTab={openStyleTab}
      />
      <div className={glueState === 'follow' ? 'pp-follow-on' : undefined}>
        <ChoiceChips<GlueTypeId>
          value={mixed('type') ? ('' as GlueTypeId) : look.type}
          columns={3}
          ariaLabel="Stuck down with"
          options={GLUE_TYPES.map((g) => ({ value: g.id, label: GLUE_SHORT[g.id], swatch: glueSwatch(g.id), hint: `${g.name}: ${g.description}` }))}
          // (the glue the piece already follows is not a choice: it would make a custom value that looks the same)
          onChange={(v) => (isNoopPick(glueState, mixed('type'), v === look.type) ? undefined : set({ type: v, ...(v === 'stitched' ? STITCH_MARKS : {}) }))}
        />
        <p className="pp-desc">{mixed('type') ? 'The selected pieces are stuck down with different glues: pick one for all of them.' : getGlueType(look.type).description}</p>
      </div>
      </Setting>
      {sewn && (
        <Setting level={gl} changed={ovr('stitch') || ovr('thread')} keepWhen>
          <div className="pp-sub">{L('Stitch', 'stitch')}</div>
          <ChoiceChips<StitchKind> ariaLabel="Stitch" value={mixed('stitch') ? ('' as StitchKind) : (look.stitch ?? 'running')} columns={3} options={[...STITCH_KINDS]} onChange={(v) => set({ stitch: v })} />
          <ColorSwatch label="Thread colour" color={look.thread ?? SEAM_THREAD} swatches={THREADS} onChange={(c) => set({ thread: c }, 'thread')} />
        </Setting>
      )}
      {(look.type === 'pva' || look.type === 'glitter-glue') && (
        <Setting level="more" changed={ovr('wet')}>
        <div className="pp-sub">{L('Wet or dried', 'wet')}</div>
        <ChoiceChips
          ariaLabel="Wet or dried"
          value={mixed('wet') ? '' : look.wet ? 'wet' : 'dry'}
          columns={2}
          options={[
            { value: 'dry', label: 'Dried', hint: 'Set hard: clear and low' },
            { value: 'wet', label: 'Still wet', hint: 'Just squeezed out: white, shiny and raised' },
          ]}
          onChange={(v) => set({ wet: v === 'wet' ? true : undefined })}
        />
        </Setting>
      )}
      {!loose && !sewn && (
        <Setting level="more" changed={ovr('mess')}>
        <Slider
          label={L('Mess', 'mess')}
          fx="mess"
          value={look.mess}
          min={0}
          max={1}
          step={0.01}
          ends={['Neat', 'Messy']}
          {...fmt('mess', pct, pctText)}
          hint="Smears, squeeze-out and overspray beyond the edge"
          onChange={(v) => set({ mess: v }, 'mess')}
        />
        </Setting>
      )}
      <Setting level="more" changed={ovr('lift')}>
      <Slider
        label={L('Lifted edges', 'lift')}
        fx="liftedEdges"
        value={look.lift}
        min={0}
        max={1}
        step={0.01}
        ends={['Flat', 'Curling up']}
        {...fmt('lift', pct, pctText)}
        hint="How much unglued edges and corners lift and curl off the card"
        onChange={(v) => set({ lift: v }, 'lift')}
      />
      </Setting>
      {!loose && !sewn && (
        <Setting level="more" changed={ovr('pressing')}>
        <Slider
          label={L('Pressing', 'pressing')}
          fx="pressing"
          value={look.pressing ?? defaultPressing(cutSkill)}
          min={0}
          max={1}
          step={0.01}
          ends={['Barely', 'Pressed hard']}
          {...fmt('pressing', pct, pctText)}
          hint="How hard the piece is pressed down: more contact and less lift, but more squeeze-out of wet glue"
          onChange={(v) => set({ pressing: v, pressingV: PRESSING_V }, 'pressing')}
        />
        </Setting>
      )}
      {/* a plain amount: more to the right */}
      {!loose && (
        <Setting level="more" changed={ovr('amount')}>
        <Slider label={L('Amount', 'amount')} fx="glueAmount" value={look.amount} min={0} max={1} step={0.01} ends={['A dab', 'Lots']} {...fmt('amount', pct, pctText)} hint="How much adhesive is under the piece (shows with Mess)" onChange={(v) => set({ amount: v }, 'amount')} />
        </Setting>
      )}
    </Section>
  );
}
