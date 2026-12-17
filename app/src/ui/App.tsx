/**
 * App shell layout. Regions are owned by different modules; keep this file thin.
 *   MenuBar (ui/menus)  |  Toolbar (ui/panels) | Viewport (ui/viewport) | RightPanel (ui/panels)  |  StatusBar
 *   Dialogs switch on ui.dialog.
 */
import { useStore } from '../state/store';
import { ThemeProvider } from './theme/ThemeProvider';
import { MenuBar } from './menus/MenuBar';
import { StatusBar } from './menus/StatusBar';
import { Toolbar } from './panels/Toolbar';
import { RightPanel } from './panels/RightPanel';
import { Viewport } from './viewport/Viewport';
import { NewProjectDialog } from './dialogs/NewProjectDialog';
import { ExportDialog } from './dialogs/ExportDialog';
import { AboutDialog } from './dialogs/AboutDialog';
import { CuttingMat } from './ai/CuttingMat';
import { GenerateDialog } from './ai/GenerateDialog';
import { OpenProjectDialog } from './project/OpenProjectDialog';
import { ReferenceLibraryDialog } from './references/ReferenceLibrary';
import { useProjectLifecycle } from '../project/lifecycle';
import './app.css';

/** Save/open shortcuts, autosave, drag-and-drop import, style-follow for lettering. */
function ProjectLifecycle() {
  useProjectLifecycle();
  return null;
}

function Dialogs() {
  const dialog = useStore((s) => s.ui.dialog);
  switch (dialog) {
    case 'new-project':
      return <NewProjectDialog />;
    case 'export':
      return <ExportDialog />;
    case 'about':
      return <AboutDialog />;
    case 'cutting-mat':
      return <CuttingMat />;
    case 'generate':
      return <GenerateDialog />;
    case 'open-project':
      return <OpenProjectDialog />;
    case 'references':
      return <ReferenceLibraryDialog />;
    default:
      return null;
  }
}

export function App() {
  return (
    <ThemeProvider>
      <ProjectLifecycle />
      <div className="app">
        <MenuBar />
        <div className="app-main">
          <Toolbar />
          <Viewport />
          <RightPanel />
        </div>
        <StatusBar />
        <Dialogs />
      </div>
    </ThemeProvider>
  );
}
