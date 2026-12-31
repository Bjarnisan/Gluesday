/** "Write a message": the text layer's handwriting mode (fonts/handwriting), shown inside the text tool's panel. */
import { WRITTEN_BITE, WRITTEN_EDGE, WRITTEN_FLOW } from '../../model/newMarks';
import type { Draft } from 'immer';
import { WRITTEN_WONKINESS } from '../../build/written';
import type { MarkTool } from '../../build/marks/types';
import { isOverridden } from '../../model/look';
import { formatSkill, SKILL_LADDER } from '../../model/skill';
import type { HandId, Project, TextLayer } from '../../model/types';
import { nextHand } from '../../fonts/handwriting/hands';
import { useStore } from '../../state/store';
import { Button, ChoiceChips, ColorSwatch, Slider, CHRISTMAS_SWATCHES } from '../kit';
import { Setting } from '../level/Setting';
import { startDrawing } from '../viewport/drawStore';
import { Section } from './controls';
import { Stops } from './controls';
import { mm, pct } from './format';
import { editLayers, effectiveLook } from './layerOps';
import { SKILL_STOPS } from './LookSections';

const PENS: { value: MarkTool; label: string; hint: string }[] = [
  { value: 'felt', label: 'Felt-tip', hint: 'Soaks into the paper' },
  { value: 'ballpoint', label: 'Ballpoint', hint: 'A thin line, with a blob now and then' },
  { value: 'crayon', label: 'Crayon', hint: 'Waxy, skips over the paper’s grain' },
  { value: 'pencil', label: 'Pencil', hint: 'A thin coloured pencil' },
  { value: 'poster', label: 'Paint', hint: 'Thick poster paint with a brush' },
];

const WHOSE: { value: HandId; label: string; hint: string }[] = [
  { value: 'plain', label: 'Plain print', hint: 'Simple letters, each on its own' },
  { value: 'round', label: 'Round', hint: 'Wide, upright, round letters' },
  { value: 'narrow', label: 'Narrow', hint: 'Tall, narrow letters that lean' },
  { value: 'school', label: 'Joined up', hint: 'Loops and joins, as learnt at school' },
  { value: 'capitals', label: 'Capitals', hint: 'Small capitals all the way' },
  { value: 'hurried', label: 'In a hurry', hint: 'Low and quick, the ends run off' },
];

/** A message is written much smaller than a cut-out title. */
export const MESSAGE_CAP_MM = 9;

function edit(layer: TextLayer, recipe: (l: Draft<TextLayer>) => void, label: string, coalesce?: string): void {
  editLayers([layer.id], (l) => recipe(l as Draft<TextLayer>), label, coalesce);
}

export function TextModeChips({ layer }: { layer: TextLayer }) {
  return (
    <ChoiceChips<'cut' | 'write'>
      ariaLabel="How the text is made"
      value={layer.written ? 'write' : 'cut'}
      columns={2}
      options={[
        { value: 'cut', label: 'Cut-out letters', hint: 'Each letter cut from paper and glued on' },
        { value: 'write', label: 'Write a message', hint: 'Written by hand, straight onto the card' },
      ]}
      onChange={(v) =>
        edit(
          layer,
          (l) => {
            if (v === 'cut') {
              delete l.written;
              return;
            }
            l.written = { v: 1, tool: 'felt', e: WRITTEN_EDGE, flow: WRITTEN_FLOW, bite: WRITTEN_BITE, hand: nextHand(useStore.getState().project) };
            l.colorMode = 'single';
            l.sizeMm = Math.min(l.sizeMm, MESSAGE_CAP_MM);
          },
          v === 'cut' ? 'Cut-out letters' : 'Write a message',
        )
      }
    />
  );
}

/** The panel of a drawing layer. */
export function DrawingSection({ layer }: { layer: TextLayer }) {
  const n = layer.written?.strokes?.length ?? 0;
  return (
    <Section title="Drawing" id="text" level="simple" className="pp-text">
      <Setting level="simple">
        <p className="tb-hint">
          {n} {n === 1 ? 'stroke' : 'strokes'}. Undo takes them back one at a time.
        </p>
        <Button onClick={startDrawing}>Keep drawing</Button>
      </Setting>
    </Section>
  );
}

export function WrittenControls({ project, layer, swatches }: { project: Project; layer: TextLayer; swatches: string[] }) {
  const color = layer.palette[0] ?? '#222222';
  const skill = effectiveLook(project, layer).cut.skill;
  const setSkill = (v: number, coalesce?: string) => edit(layer, (l) => void (l.look.cut = { ...l.look.cut, skill: v }), 'Skill', coalesce);
  return (
    <>
      <Setting level="simple">
        <Slider label="Skill" fx="skill" value={skill} min={0} max={1} step={0.01} ends={[SKILL_LADDER[0].name, SKILL_LADDER[SKILL_LADDER.length - 1].name]} format={formatSkill} hint="Who is writing" onChange={(v) => setSkill(v, 'written-skill')} />
        <Stops stops={SKILL_STOPS} value={skill} onPick={(v) => setSkill(v)} />
        {isOverridden(layer, 'cut', 'skill') && (
          <Button size="sm" variant="plain" onClick={() => edit(layer, (l) => void delete l.look.cut?.skill, 'Skill follows the card')}>
            Follow the card’s skill
          </Button>
        )}
      </Setting>
      <Setting level="simple">
        <Slider label="Writing size" fx="letterHeight" value={layer.sizeMm} min={3} max={40} step={0.5} format={mm} hint="Height of a capital letter" onChange={(v) => edit(layer, (l) => void (l.sizeMm = v), 'Writing size', 'size')} />
      </Setting>
      <Setting level="simple">
        <div className="pp-sub">Write with</div>
        <ChoiceChips<MarkTool> ariaLabel="Write with" value={layer.written!.tool} columns={3} options={PENS} onChange={(v) => edit(layer, (l) => void (l.written = { ...l.written, v: 1, tool: v }), 'Pen')} />
      </Setting>
      <Setting level="simple">
        <div className="pp-frow pp-tint">
          <span className="pp-sub">Colour</span>
          <ColorSwatch
            color={color}
            swatches={[...new Set([...swatches, ...CHRISTMAS_SWATCHES, '#1c3f94', '#1a1a1a'])]}
            label="Writing colour"
            onChange={(c) => edit(layer, (l) => {
              l.palette = [c];
              l.colorMode = 'single';
              l.letterColors = [];
            }, 'Writing colour', 'written-color')}
          />
        </div>
      </Setting>
      {layer.written!.flow && (
        <Setting level="more">
          <div className="pp-sub">Handwriting</div>
          <ChoiceChips<HandId> ariaLabel="Handwriting" value={layer.written!.hand ?? 'plain'} columns={3} options={WHOSE} onChange={(v) => edit(layer, (l) => void (l.written!.hand = v), 'Handwriting')} />
        </Setting>
      )}
      <Setting level="more">
        <Slider label="Line spacing" fx="lineSpacing" value={layer.lineSpacing} min={1} max={3} step={0.05} format={(v) => `${v.toFixed(2)}×`} hint="Gap between the lines" onChange={(v) => edit(layer, (l) => void (l.lineSpacing = v), 'Line spacing', 'lines')} />
      </Setting>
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
      <Setting level="more">
        <Slider label="Wonkiness" fx="wonkiness" value={layer.jitter ?? WRITTEN_WONKINESS} min={0} max={1} step={0.01} format={pct} hint="How much the letters turn and jump (on top of the skill level)" onChange={(v) => edit(layer, (l) => void (l.jitter = v), 'Wonkiness', 'jitter')} />
      </Setting>
    </>
  );
}
