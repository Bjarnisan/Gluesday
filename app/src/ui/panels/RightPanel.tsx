/** Right side: tabs for Layers/Properties, Style, Assets (AI), References. OWNER: panels/viewport agent. PLACEHOLDER. */
import { useStore } from '../../state/store';
import { Panel, Tabs } from '../kit';
import { AssetsPanel } from '../ai/AssetsPanel';
import { ReferencesPanel } from '../references/ReferencesPanel';

export function RightPanel() {
  const tab = useStore((s) => s.ui.rightTab);
  const setUi = useStore((s) => s.setUi);
  const layers = useStore((s) => s.project.layers);
  const selection = useStore((s) => s.selection);
  const select = useStore((s) => s.select);
  return (
    <div className="rightpanel">
      <Tabs
        tabs={[
          { id: 'layers', label: 'Layers' },
          { id: 'style', label: 'Style' },
          { id: 'assets', label: 'Assets' },
          { id: 'references', label: 'References' },
        ]}
        active={tab}
        onChange={(id) => setUi({ rightTab: id })}
      />
      {tab === 'layers' && (
        <Panel title="Layers">
          {[...layers].reverse().map((l) => (
            <div key={l.id} onClick={() => select([l.id])} style={{ fontWeight: selection.includes(l.id) ? 700 : 400, cursor: 'pointer' }}>
              {l.name}
            </div>
          ))}
        </Panel>
      )}
      {tab === 'assets' && <AssetsPanel />}
      {tab === 'references' && <ReferencesPanel />}
    </div>
  );
}
