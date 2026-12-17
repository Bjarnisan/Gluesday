/**
 * Isolated dev/test shell for the AI UI (cutting mat, generator, assets panel), so it can be
 * tested even while other modules of the app are mid-edit. Not part of the app bundle.
 * Loaded by the AI frontend's Playwright scripts via page.setContent() on the Vite origin.
 * OWNER: AI frontend agent.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useStore } from '../../../state/store';
import { CuttingMat } from '../CuttingMat';
import { GenerateDialog } from '../GenerateDialog';
import { AssetsPanel } from '../AssetsPanel';

function Shell() {
  const dialog = useStore((s) => s.ui.dialog);
  const layers = useStore((s) => s.project.layers);
  const bg = useStore((s) => s.project.background.imageAssetId);
  return (
    <div style={{ display: 'flex', height: '100vh', background: 'var(--ui-bg)' }}>
      <div style={{ flex: 1, color: '#eee', padding: 16, fontFamily: 'sans-serif' }}>
        <div>AI dev shell</div>
        <div data-testid="layers">{layers.map((l) => l.name).join(', ') || 'no layers'}</div>
        <div data-testid="bg">{bg ? 'background set' : 'no background'}</div>
      </div>
      <div style={{ width: 340, overflowY: 'auto' }}>
        <AssetsPanel />
      </div>
      {dialog === 'cutting-mat' && <CuttingMat />}
      {dialog === 'generate' && <GenerateDialog />}
    </div>
  );
}

document.documentElement.dataset.theme = localStorage.getItem('ui-theme') || 'kraft';
const w = window as unknown as { __aiDevRoot?: ReturnType<typeof createRoot> };
w.__aiDevRoot ??= createRoot(document.getElementById('root')!);
w.__aiDevRoot.render(
  <StrictMode>
    <Shell />
  </StrictMode>,
);
