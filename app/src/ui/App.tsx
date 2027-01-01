/**
 * App shell layout. Regions are owned by different modules; keep this file thin.
 *   MenuBar (ui/menus)  |  Toolbar (ui/panels) | Viewport (ui/viewport) | RightPanel (ui/panels)  |  StatusBar
 *   Dialogs switch on ui.dialog.
 * Each region sits in its own error boundary (ui/diag/RegionBoundary): a region that crashes shows a
 * "came unglued" patch while the rest keeps working. The whole app is under the top-level boundary
 * in main.tsx.
 */
import { lazy, Suspense, useEffect } from 'react';
import { useStore, type DialogId } from '../state/store';
import { ThemeProvider } from './theme/ThemeProvider';
import { MenuBar } from './menus/MenuBar';
import { StatusBar } from './menus/StatusBar';
import { Toolbar } from './panels/Toolbar';
import { RightPanel } from './panels/RightPanel';
import { Viewport } from './viewport/Viewport';
import { RegionBoundary } from './diag/RegionBoundary';
import { useProjectLifecycle } from '../project/lifecycle';
import { startPaintSubjects } from '../ai/paintSubject';
import { DialogHostContext, useDialogHost } from './kit/useDialogHost';
import { useQuickEntry } from '../quick/view';
import { QuickNote } from '../quick/QuickLink';
import { installCat } from '../cat/install';
import { installAlive } from '../alive/install';
import { installSibling } from '../sibling/install';
import { PanelTab, usePanelFold } from './panels/PanelFold';
import { later } from '../util/later';
import './app.css';

// the windows that are opened often: not read at the start, but fetched as soon as the card stands there
const NewProjectDialog = later(() => import('./dialogs/NewProjectDialog').then((m) => m.NewProjectDialog));
const OpenProjectDialog = later(() => import('./project/OpenProjectDialog').then((m) => m.OpenProjectDialog));
const ExportDialog = later(() => import('./dialogs/ExportDialog').then((m) => m.ExportDialog));
const CuttingMat = later(() => import('./ai/CuttingMat').then((m) => m.CuttingMat));
const GenerateDialog = later(() => import('./ai/GenerateDialog').then((m) => m.GenerateDialog));
const ReferenceLibraryDialog = later(() => import('./references/ReferenceLibrary').then((m) => m.ReferenceLibraryDialog));
const AboutDialog = later(() => import('./dialogs/AboutDialog').then((m) => m.AboutDialog));

// DEV crash tests (__gluesdayDiag.crash('render' | 'region')): the probe is loaded lazily from
// diag/devCrash and only in a DEV build, so a production build has no probe code at all
// the drawing window (and the reading of drawings) is loaded when it is first opened
const DrawingDialog = lazy(() => import('./dialogs/DrawingDialog').then((m) => ({ default: m.DrawingDialog })));

const DevProbe = import.meta.env.DEV ? lazy(() => import('../diag/devCrash')) : null;

// the quick card (docs/MINIMAL_VERSION.md): the other way in, loaded when it is shown
// the pop-up card (popup/): loaded when it is asked for
const PopupDialog = lazy(() => import('./popup/PopupDialog'));
const PhotoDialog = lazy(() => import('../raytrace/photo/ui/PhotoDialog'));
const PhotoPartsDialog = lazy(() => import('../parts/PhotoPartsDialog'));
const SnowflakeDialog = lazy(() => import('../snowflake/SnowflakeDialog'));
const AdventDialog = lazy(() => import('../advent/ui/AdventDialog'));
// the toy theatre (theatre/): nothing of it is loaded until a show is asked for
const ShowDialog = lazy(() => import('../theatre/ui/ShowDialog'));
/** (where it is the first thing to show, program.tsx has it there before React begins) */
export const QuickApp = later(() => import('../quick/QuickApp').then((m) => m.QuickApp), 'asked');

/** Save/open shortcuts, autosave, drag-and-drop import, style-follow for lettering. */
function ProjectLifecycle() {
  useProjectLifecycle();
  useEffect(() => startPaintSubjects(), []);
  // the paper cat: only its door loads now (one sleeping timeout); the cat itself when it first visits
  useEffect(() => installCat(), []);
  // the card that comes alive when left alone: the same, one timeout until then
  useEffect(() => installAlive(), []);
  // the little sibling: off unless switched on, and then only its door
  useEffect(() => installSibling(), []);
  return null;
}

// View > Your card in fifty years: loaded when it is opened
const YearsDialog = lazy(() => import('./dialogs/YearsDialog'));
// a card with an older look, before and after
const UpdateCardDialog = lazy(() => import('./version/UpdateCardDialog'));

function DialogSwitch({ dialog }: { dialog: DialogId }) {
  switch (dialog) {
    case 'new-project':
      return <NewProjectDialog />;
    case 'years':
      return (
        <Suspense fallback={null}>
          <YearsDialog />
        </Suspense>
      );
    case 'export':
      return <ExportDialog />;
    case 'update-card':
      return (
        <Suspense fallback={null}>
          <UpdateCardDialog />
        </Suspense>
      );
    case 'advent':
      return (
        <Suspense fallback={null}>
          <AdventDialog />
        </Suspense>
      );
    case 'popup':
      return (
        <Suspense fallback={null}>
          <PopupDialog />
        </Suspense>
      );
    case 'take-photo':
      return (
        <Suspense fallback={null}>
          <PhotoDialog />
        </Suspense>
      );
    case 'photo-parts':
      return (
        <Suspense fallback={null}>
          <PhotoPartsDialog />
        </Suspense>
      );
    case 'show':
      return (
        <Suspense fallback={null}>
          <ShowDialog />
        </Suspense>
      );
    case 'about':
      return <AboutDialog />;
    case 'snowflake':
      return (
        <Suspense fallback={null}>
          <SnowflakeDialog />
        </Suspense>
      );
    case 'cutting-mat':
      return <CuttingMat />;
    case 'generate':
      return <GenerateDialog />;
    case 'open-project':
      return <OpenProjectDialog />;
    case 'references':
      return <ReferenceLibraryDialog />;
    case 'drawing':
      return (
        <Suspense fallback={null}>
          <DrawingDialog />
        </Suspense>
      );
    default:
      return null;
  }
}

function Dialogs() {
  const dialog = useStore((s) => s.ui.dialog);
  // the store drops the dialog at once; the host keeps it mounted for the exit (UI-31/33)
  const { shown, closing } = useDialogHost(dialog);
  return (
    <RegionBoundary region={`dialog (${shown ?? 'none'})`} kind="dialog" resetKey={shown} onClose={() => useStore.getState().closeDialog()}>
      <DialogHostContext.Provider value={{ closing }}>
        <DialogSwitch dialog={shown} />
      </DialogHostContext.Provider>
    </RegionBoundary>
  );
}

export function App() {
  const view = useQuickEntry((s) => s.view);
  const fold = usePanelFold();
  return (
    <ThemeProvider>
      <ProjectLifecycle />
      {/* DEV crash test 'render': throws inside <App/>, under the top-level boundary only */}
      {DevProbe && (
        <Suspense fallback={null}>
          <DevProbe kind="render" />
        </Suspense>
      )}
      {view === 'full' ? (
      <div className="app">
        <MenuBar />
        <div className={`app-main${fold.folds ? ' folds' : ''}${fold.open ? ' panel-open' : ''}`}>
          <RegionBoundary region="toolbar" kind="toolbar">
            <Toolbar />
          </RegionBoundary>
          <RegionBoundary region="card view" kind="viewport">
            <Viewport />
          </RegionBoundary>
          <PanelTab fold={fold} />
          <RegionBoundary region="right panel" kind="panel">
            <RightPanel />
            {/* DEV crash test 'region': throws inside the right panel's boundary */}
            {DevProbe && (
              <Suspense fallback={null}>
                <DevProbe kind="region" />
              </Suspense>
            )}
          </RegionBoundary>
        </div>
        <StatusBar />
        <QuickNote />
        <Dialogs />
      </div>
      ) : (
        <RegionBoundary region="quick card" kind="viewport">
          {view === 'quick' && <QuickApp />} {/* ('ask': the question stands beside this, main.tsx) */}
          <Dialogs />
        </RegionBoundary>
      )}
    </ThemeProvider>
  );
}
