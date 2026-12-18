/**
 * Entry of the standalone level kit page (level.html). A fake right panel (same classes as the real one, so the scroll
 * container, the paper sections and the fold behave as they will) with every case the kit has to handle:
 *   Paper    simple x2, more x3 (one changed), all x1 (changed: promoted), a normal chip
 *   Cut      simple x2, more x1                     the lone row: shown instead of a chip (A10)
 *   Lights   more x3, no simple                     chip-only: header plus chip, no caret
 *   Position simple x1, more x2, noun "tools"       a chip with another noun, a contains list and a recap
 *   Glue     simple x1, more x1 (collapsible)       a caret section
 *   Mistake  simple scope, only `all` settings      its frame is hidden (and the coverage test would fail it)
 *   Height   level all                              named in the footnote
 *   Lock row keepWhen=locked on a hidden setting
 * ?theme=<id> picks the UI theme, ?level=simple|all the level (this session only).
 */
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../fonts/loadFonts';
import '../../app.css';
import '../../panels/panels.css';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { Panel as PaperPanel, Select, Slider, Tabs, Toggle } from '../../kit';
import { Section } from '../../panels/controls';
import { LevelRoot } from '../LevelRoot';
import { LevelScope } from '../LevelScope';
import { PeekLink } from '../PeekLink';
import { LevelSwitch } from '../LevelSwitch';
import { Setting } from '../Setting';
import { useInterfaceLevel } from '../useInterfaceLevel';
import { useLevel } from '../levelStore';

const noop = () => {};

function Panel() {
  const [locked, setLocked] = useState(false);
  const [wrinkles, setWrinkles] = useState(0.3);
  const [dust, setDust] = useState(0.4);
  const [seen, setSeen] = useState('');
  return (
    <LevelRoot id="props" sectionOrder={['dev:paper', 'dev:cut', 'dev:lights', 'dev:position', 'dev:glue', 'dev:mistake', 'dev:height']}>
      <Section title="Paper" id="dev:paper" level="simple" onReset={noop} canReset>
        <Setting level="simple">
          <Select label="Print" value="a" options={[{ value: 'a', label: 'Photo' }, { value: 'b', label: 'Halftone' }]} onChange={noop} />
          <p style={{ margin: 0 }}>
            <PeekLink scope="dev:lights">change in Lights</PeekLink>
          </p>
        </Setting>
        <Setting level="simple">
          <Slider label="Paper colour" fx="age" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="more">
          <Slider label="Age" fx="age" value={0.1} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="more" changed>
          <Slider label="Wrinkles" fx="wrinkles" value={wrinkles} min={0} max={1} onChange={setWrinkles} />
        </Setting>
        <Setting level="more">
          <Slider label="Grain" fx="paperTexture" value={0.2} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="all" changed>
          <Slider label="Dust" fx="noise" value={dust} min={0} max={1} onChange={setDust} />
        </Setting>
        <Setting level="all">
          <Slider label="Fibres" fx="paperTexture" value={0.2} min={0} max={1} onChange={noop} />
        </Setting>
      </Section>
      <Section title="Cut" id="dev:cut" level="simple" collapsible>
        <Setting level="simple">
          <Select label="Cut with" value="a" options={[{ value: 'a', label: 'Scissors' }, { value: 'b', label: 'Knife' }]} onChange={noop} />
        </Setting>
        <Setting level="simple">
          <Slider label="Skill" fx="skill" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="more">
          <Slider label="Roughness" fx="roughness" value={0.2} min={0} max={1} onChange={noop} />
        </Setting>
      </Section>
      <Section title="Lights" id="dev:lights" level="simple" collapsible>
        <Setting level="more">
          <Slider label="Direction" fx="rotation" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="more">
          <Slider label="Height" fx="raised" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="more">
          <Slider label="Distance" fx="distance" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
      </Section>
      <Section title="Position" id="dev:position" level="simple" noun="tools" contains="X, Y, flipped" recap="X and Y at their centre values" sectionChanged>
        <Setting level="simple">
          <Slider label="Size" fx="size" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="more">
          <Slider label="X" fx="length" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="more">
          <Slider label="Y" fx="width" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
      </Section>
      <Section title="Glue" id="dev:glue" level="simple" collapsible defaultCollapsed>
        <Setting level="simple">
          <Select label="Stuck down with" value="a" options={[{ value: 'a', label: 'Glue stick' }, { value: 'b', label: 'Tape' }]} onChange={noop} />
        </Setting>
        <Setting level="more">
          <Slider label="Mess" fx="mess" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="more">
          <Slider label="Amount" fx="glueAmount" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
      </Section>
      <Section title="Mistake" id="dev:mistake" level="simple">
        <Setting level="all">
          <Slider label="Only in All" fx="size" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
      </Section>
      <Section title="Height" id="dev:height" level="all" sectionChanged>
        <Setting level="all">
          <Slider label="Raise" fx="raised" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
      </Section>
      <LevelScope id="dev:rows" title="Layer rows" level="simple" chip="none">
        <div style={{ padding: '6px 14px' }}>
          <Setting level="simple">
            <button type="button" onClick={() => setSeen('name')}>Row name</button>
          </Setting>
          <Setting level="all" keepWhen={locked}>
            <button type="button" id="lock-btn" onClick={() => setSeen('lock')}>Lock</button>
          </Setting>
          <Toggle label="Lock this row" checked={locked} onChange={setLocked} />
          <p id="seen">{seen}</p>
        </div>
      </LevelScope>
    </LevelRoot>
  );
}

function Shell() {
  const { level } = useInterfaceLevel();
  const [tab, setTab] = useState('layers');
  return (
    <div className="app" style={{ height: '100vh' }}>
      <div style={{ flex: 'none', width: 420, margin: '6px 12px' }}>
        <PaperPanel>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <LevelSwitch />
            <span id="level-readout">{level}</span>
            <button type="button" id="outside-btn" onClick={() => useLevel.getState().toggleLevel({ announce: true })}>M key stand-in</button>
          </div>
        </PaperPanel>
      </div>
      <div className="app-main" style={{ minHeight: 0 }}>
        <div className="viewport" style={{ flex: 1 }} />
        <div className="rightpanel rp">
          <div className="rp-tabs">
            <Tabs
              ariaLabel="Panels"
              tabs={[
                { id: 'layers', label: 'Layers' },
                { id: 'style', label: 'Style' },
              ]}
              active={tab}
              onChange={setTab}
            />
          </div>
          <div className="rp-body" data-tab="style">
            <Panel />
          </div>
        </div>
      </div>
    </div>
  );
}

const w = window as unknown as { __lvRoot?: ReturnType<typeof createRoot>; __level?: typeof useLevel };
w.__level = useLevel;
w.__lvRoot ??= createRoot(document.getElementById('root')!);
w.__lvRoot.render(
  <StrictMode>
    <ThemeProvider>
      <Shell />
    </ThemeProvider>
  </StrictMode>,
);
