/**
 * Entry of the standalone kit test page (gallery.html). Independent of the engine so the UI look
 * can be checked even when other modules are mid-edit.
 *   ?theme=<id>       UI theme
 *   ?shell=1          app-like layout (menu bar, tool strip, panels, status bar)
 *   ?dialog=<id>      open a dialog (new-project | export | about | ai-status)
 * OWNER: UI theme agent.
 */
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../../fonts/loadFonts';
import '../app.css';
import { ThemeProvider } from '../theme/ThemeProvider';
import { KitGallery } from './KitGallery';
import { MenuBar } from '../menus/MenuBar';
import { StatusBar } from '../menus/StatusBar';
import { NewProjectDialog } from '../dialogs/NewProjectDialog';
import { ExportDialog } from '../dialogs/ExportDialog';
import { AboutDialog } from '../dialogs/AboutDialog';
import { useStore } from '../../state/store';
import { SKILL_END_NAMES } from '../../model/skill';
import { ChoiceChips, IconButton, Panel, Slider, Tabs, Toggle, type IconName } from './index';

const q = new URLSearchParams(location.search);

function Dialogs() {
  const d = useStore((s) => s.ui.dialog);
  if (d === 'new-project') return <NewProjectDialog />;
  if (d === 'export') return <ExportDialog />;
  if (d === 'about') return <AboutDialog />;
  return null;
}

const TOOLS: { id: string; icon: IconName; label: string }[] = [
  { id: 'select', icon: 'select', label: 'Select / move (V)' },
  { id: 'pan', icon: 'pan', label: 'Pan (H)' },
  { id: 'text', icon: 'text', label: 'Cut-out letters (T)' },
  { id: 'shape', icon: 'shape', label: 'Paper shape (S)' },
  { id: 'lasso', icon: 'lasso', label: 'Freehand cut (L)' },
  { id: 'tape', icon: 'tape', label: 'Tape (P)' },
  { id: 'glue', icon: 'glue', label: 'Glue smear (G)' },
];

function FakeShell() {
  const [tool, setTool] = useState('select');
  const [tab, setTab] = useState('layers');
  const [cut, setCut] = useState('scissors');
  const [skill, setSkill] = useState(0.4);
  const [lift, setLift] = useState(true);
  return (
    <div className="app">
      <MenuBar />
      <div className="app-main">
        <div className="toolbar">
          {TOOLS.map((t) => (
            <IconButton key={t.id} icon={t.icon} label={t.label} active={tool === t.id} onClick={() => setTool(t.id)} />
          ))}
        </div>
        <div className="viewport" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: 420, height: 588, background: '#1d3557', boxShadow: '0 3px 6px rgba(0,0,0,.4), 0 18px 30px rgba(0,0,0,.35)' }} />
        </div>
        <div className="rightpanel">
          <Tabs
            tabs={[
              { id: 'layers', label: 'Layers' },
              { id: 'style', label: 'Style' },
              { id: 'assets', label: 'Assets' },
              { id: 'references', label: 'References' },
            ]}
            active={tab}
            onChange={setTab}
          />
          <Panel title="Layers">
            {['Merry Christmas', 'Snowman photo', 'Star', 'Tape', 'Glue smear'].map((n, i) => (
              <div key={n} style={{ padding: '3px 0', fontWeight: i === 1 ? 700 : 400 }}>
                {n}
              </div>
            ))}
          </Panel>
          <Panel title="Cut">
            <ChoiceChips
              value={cut}
              onChange={setCut}
              columns={4}
              options={[
                { value: 'scissors', label: 'Scissors', icon: 'scissors' },
                { value: 'knife', label: 'Knife', icon: 'knife' },
                { value: 'torn', label: 'Torn', icon: 'torn' },
                { value: 'burned', label: 'Burned', icon: 'flame' },
              ]}
            />
            <Slider label="Skill" fx="skill" value={skill} min={0} max={1} onChange={setSkill} ends={SKILL_END_NAMES} />
            <Toggle label="Lift corners" checked={lift} onChange={setLift} />
          </Panel>
        </div>
      </div>
      <StatusBar />
      <Dialogs />
    </div>
  );
}

const w = window as unknown as { __pkGalleryRoot?: ReturnType<typeof createRoot> };
w.__pkGalleryRoot ??= createRoot(document.getElementById('root')!);
w.__pkGalleryRoot.render(
  <StrictMode>
    <ThemeProvider>{q.has('shell') ? <FakeShell /> : <KitGallery />}</ThemeProvider>
  </StrictMode>,
);
