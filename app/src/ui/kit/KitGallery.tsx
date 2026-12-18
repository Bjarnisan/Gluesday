/**
 * Visual test page for the kit (open the app with ?kit=1, optionally &theme=<id>).
 * OWNER: UI theme agent.
 */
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
  Toggle,
} from './index';
import { UI_THEMES } from '../theme/themes';
import { useStore } from '../../state/store';
import './gallery.css';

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
          <Slider label="Skill" value={skill} min={0} max={1} onChange={setSkill} ends={['Daycare', 'God-like']} hint="How carefully the piece is cut" />
          <Slider label="Margin (mm)" value={2.5} min={0} max={10} onChange={() => {}} />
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
      </div>
    </div>
  );
}
