/**
 * Visual test page for the kit (open the app with ?kit=1, optionally &theme=<id>).
 * OWNER: UI theme agent.
 */
import type React from 'react';
import { useState } from 'react';
import {
  APP_LOGO_SEED,
  APP_NAME,
  Button,
  ChoiceChips,
  ColorSwatch,
  CutoutTitle,
  Divider,
  Field,
  Icon,
  IconButton,
  ICON_NAMES,
  Kbd,
  Panel,
  Select,
  Slider,
  Spinner,
  StickyNote,
  Switch,
  Tabs,
  TextArea,
  TextInput,
  THUMB_FX,
  Toggle,
  type ThumbFxKey,
} from './index';
import { UI_THEMES } from '../theme/themes';
import { useStore } from '../../state/store';
import { SKILL_END_NAMES } from '../../model/skill';
import './gallery.css';

/** The values each knob is shown at: the left end, the middle and the right end of its track. */
const KNOB_VALUES = [0, 0.5, 1] as const;

/**
 * The knobs that wear the colour of their track (`tint` with mode `grad`) sample `--k-track`, which the panel declares on the
 * slider's wrapper (.sc-grad for Warmth, .sc-kelvin for Colour). The gallery has no such panel, so it declares stand-ins.
 */
const KNOB_TRACKS: Partial<Record<ThumbFxKey, string>> = {
  warmth: 'linear-gradient(90deg, #9ec4f2 0%, #f4efe2 33%, #f3c27a 70%, #e98a3a 100%)',
  kelvin: 'linear-gradient(90deg, #ff9a3a, #ffe6bf 40%, #bcd3ff)',
};

/**
 * Slider knobs: every key of THUMB_FX (kit/thumbFx.ts) at 0, 0.5 and 1, so a new effect is looked at in the gallery before
 * it is used, in every look (?theme=). A new key or kind shows up here without any change to this block.
 */
export function SliderKnobs() {
  const keys = Object.keys(THUMB_FX) as ThumbFxKey[];
  return (
    <Panel title="Slider knobs">
      <div className="pk-gallery-knobs">
        {keys.map((key) => {
          const { kind, mode } = THUMB_FX[key] as { kind: string; mode?: string };
          return (
            <div key={key} className="pk-gallery-knob-row" data-fx-key={key} style={KNOB_TRACKS[key] ? ({ ['--k-track' as string]: KNOB_TRACKS[key] } as React.CSSProperties) : undefined}>
              <span className="pk-gallery-knob-name">
                {key}
                <small>{mode ? `${kind} · ${mode}` : kind}</small>
              </span>
              {KNOB_VALUES.map((v) => (
                <Slider key={v} label={String(v)} ariaLabel={`${key} at ${v}`} fx={key} value={v} min={0} max={1} step={0.01} format={() => ''} onChange={() => {}} />
              ))}
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function KitGallery() {
  const [skill, setSkill] = useState(0.62);
  const [tool, setTool] = useState('scissors');
  const [tab, setTab] = useState('layers');
  const [on, setOn] = useState(true);
  const [off, setOff] = useState(false);
  const [color, setColor] = useState('#b3202a');
  const [paper, setPaper] = useState('cardstock');
  const [text, setText] = useState('Merry Christmas');
  const theme = useStore((s) => s.ui.theme);
  const setUi = useStore((s) => s.setUi);
  return (
    <div className="pk-gallery">
      <div className="pk-gallery-col">
        <CutoutTitle text={APP_NAME} seed={APP_LOGO_SEED} size={34} />
        <div style={{ height: 10 }} />
        <ChoiceChips value={theme} options={UI_THEMES.map((t) => ({ value: t.id, label: t.name }))} onChange={(v) => setUi({ theme: v })} columns={2} />
        <Panel title="Cut tool" actions={<IconButton icon="refresh" label="Re-cut" size="sm" />}>
          <ChoiceChips
            value={tool}
            onChange={setTool}
            columns={4}
            options={[
              { value: 'scissors', label: 'Scissors', icon: 'scissors' },
              { value: 'knife', label: 'Craft knife', icon: 'knife' },
              { value: 'torn', label: 'Torn', icon: 'torn' },
              { value: 'burned', label: 'Burned', icon: 'flame' },
              { value: 'folded', label: 'Folded', icon: 'fold' },
              { value: 'pinking', label: 'Pinking', icon: 'pinking' },
              { value: 'deckle', label: 'Deckle', icon: 'deckle' },
              { value: 'laser', label: 'Laser', icon: 'laser' },
            ]}
          />
          <Slider label="Skill" fx="skill" value={skill} min={0} max={1} onChange={setSkill} ends={SKILL_END_NAMES} hint="How carefully the piece is cut" />
          <Slider label="Margin (mm)" fx="margin" value={2.5} min={0} max={10} onChange={() => {}} />
          <Slider label="Disabled" fx="age" value={0.7} min={0} max={1} disabled onChange={() => {}} />
          <Toggle label="Fill holes" checked={on} onChange={setOn} />
          <Toggle label="Show cut lines" checked={off} onChange={setOff} hint="Outline the cut paths" />
          <div className="pk-gallery-switches">
            <Switch label="Render" ariaLabel="Render view" keyShortcut="R" checked={on} onChange={setOn} hint="A switch: on is to the right" />
            <Switch label="Small" size="sm" checked={off} onChange={setOff} />
            <Switch label="Disabled" size="sm" checked disabled onChange={() => {}} />
          </div>
        </Panel>
        <Panel title="Paper" tone="alt">
          <ChoiceChips
            value={paper}
            onChange={setPaper}
            columns={3}
            options={[
              { value: 'cardstock', label: 'Cardstock', swatch: '#f4efe2' },
              { value: 'construction', label: 'Construction', swatch: '#d62828' },
              { value: 'glossy', label: 'Glossy photo', swatch: '#fdfdfd' },
              { value: 'magazine', label: 'Magazine', swatch: '#e8e0d0' },
              { value: 'newspaper', label: 'Newspaper', swatch: '#ddd8c8' },
              { value: 'kraft', label: 'Kraft', swatch: '#b58a5a' },
            ]}
          />
          <Select label="Print" value="auto" options={[{ value: 'auto', label: 'Paper default' }, { value: 'halftone', label: 'Offset halftone' }]} onChange={() => {}} />
          <Field label="Tint" inline>
            <ColorSwatch color={color} onChange={setColor} label="Paper tint" />
          </Field>
        </Panel>
      </div>
      <div className="pk-gallery-col">
        <Tabs
          tabs={[
            { id: 'layers', label: 'Layers', icon: 'layers' },
            { id: 'style', label: 'Style', icon: 'palette' },
            { id: 'assets', label: 'Assets', icon: 'magic' },
            { id: 'refs', label: 'References', icon: 'book' },
          ]}
          active={tab}
          onChange={setTab}
        />
        <Panel title="Layers" actions={<><IconButton icon="plus" label="Add" size="sm" /><IconButton icon="trash" label="Delete" size="sm" /></>}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button icon="save">Save</Button>
            <Button variant="primary" icon="export">Export</Button>
            <Button variant="danger" icon="trash">Delete</Button>
            <Button variant="tape">Tape label</Button>
            <Button variant="plain">Plain</Button>
            <Button active>Active</Button>
            <Button disabled>Disabled</Button>
            <Button size="sm">Small</Button>
            <Button size="lg" icon="sparkle">Large</Button>
          </div>
          <Divider />
          <Field label="Lettering">
            <TextInput value={text} onChange={setText} placeholder="Type your greeting" />
          </Field>
          <Field label="Prompt">
            <TextArea value="A cosy cottage in the snow, paper craft" onChange={() => {}} />
          </Field>
          <StickyNote>Tip: hold <Kbd>Shift</Kbd> while dragging to keep things straight.</StickyNote>
          <Spinner label="Cutting it out…" />
        </Panel>
        <Panel title="Note" tone="note">
          A sticky-note toned panel for hints.
        </Panel>
      </div>
      <div className="pk-gallery-col pk-gallery-icons">
        <Panel title="Icons">
          <div className="pk-gallery-icongrid">
            {ICON_NAMES.map((n) => (
              <div key={n} className="pk-gallery-icon">
                <IconButton icon={n} label={n} active={n === 'scissors'} />
                <span>{n}</span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
            {ICON_NAMES.map((n) => (
              <Icon key={n} name={n} size={20} />
            ))}
          </div>
        </Panel>
        <SliderKnobs />
      </div>
    </div>
  );
}
