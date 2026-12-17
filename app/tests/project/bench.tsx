/**
 * Test bench for the project/IO area (save/open dialogs, autosave restore, references panel and
 * library) that does not depend on the rest of the app shell. Served by Vite at
 *   http://localhost:5173/tests/project/index.html[?theme=<ui theme>&panel=0]
 * Used by tests/project/roundtrip.mjs when the main app fails to load, and for screenshots.
 */
import { createRoot } from 'react-dom/client';
import { useStore } from '../../src/state/store';
import { useProjectLifecycle } from '../../src/project/lifecycle';
import { OpenProjectDialog } from '../../src/ui/project/OpenProjectDialog';
import { ReferencesPanel } from '../../src/ui/references/ReferencesPanel';
import { Button } from '../../src/ui/kit';
import { ThemeProvider } from '../../src/ui/theme/ThemeProvider';
import { saveProject, saveProjectAsInteractive, downloadProjectFile } from '../../src/project/io';
import '../../src/ui/app.css';

const params = new URLSearchParams(location.search);
const theme = params.get('theme');
if (theme) useStore.getState().setUi({ theme });

function Bench() {
  useProjectLifecycle();
  const dialog = useStore((s) => s.ui.dialog);
  const name = useStore((s) => s.project.name);
  const dirty = useStore((s) => s.dirty);
  const status = useStore((s) => s.ui.status);
  const busy = useStore((s) => s.ui.busy);
  const t = useStore((s) => s.ui.theme);
  return (
    <div className="app" data-theme={t}>
      <div className="menubar">
        <b>Project bench</b>
        <Button onClick={() => useStore.getState().openDialog('open-project')}>Open…</Button>
        <Button onClick={() => void saveProject()}>Save</Button>
        <Button onClick={() => void saveProjectAsInteractive()}>Save as…</Button>
        <Button onClick={() => void downloadProjectFile()}>Download</Button>
        <span>
          {name}
          {dirty ? ' *' : ''}
        </span>
      </div>
      <div className="app-main">
        <div className="viewport" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff8' }}>
          (viewport placeholder)
        </div>
        {params.get('panel') !== '0' && (
          <div className="rightpanel">
            <ReferencesPanel />
          </div>
        )}
      </div>
      <div className="statusbar">
        <span>{busy ?? status}</span>
      </div>
      {dialog === 'open-project' && <OpenProjectDialog />}
    </div>
  );
}

declare global {
  interface Window {
    __engineAttached?: boolean;
  }
}

// ?engine=1: attach the render engine to a hidden canvas so saving can render thumbnails.
if (params.get('engine') === '1') {
  void (async () => {
    try {
      await import('../../src/fonts/loadFonts').catch(() => {});
      const { engine } = await import('../../src/engine/Engine');
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      c.style.cssText = 'position:absolute;left:-10000px;width:16px;height:16px';
      document.body.appendChild(c);
      engine.attach(c);
      useStore.subscribe((s) => engine.setProject(s.project));
      engine.setProject(useStore.getState().project);
      window.__engineAttached = true;
    } catch (e) {
      console.warn('bench: engine unavailable', e);
    }
  })();
}

document.documentElement.dataset.theme = useStore.getState().ui.theme;
useStore.subscribe((s) => (document.documentElement.dataset.theme = s.ui.theme));
// HMR may re-run this module: reuse the root instead of mounting a second tree.
const w = window as unknown as { __benchRoot?: ReturnType<typeof createRoot> };
w.__benchRoot ??= createRoot(document.getElementById('root')!);
w.__benchRoot.render(
  <ThemeProvider>
    <Bench />
  </ThemeProvider>,
);
