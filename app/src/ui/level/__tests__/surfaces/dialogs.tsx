/** Every dialog, as it opens on a new card. A picture, a log and a list of cards are handed in: static markup loads nothing. */
import type { SessionLog } from '../../../../diag/logSource';
import { useStore } from '../../../../state/store';
import { CuttingMat } from '../../../ai/CuttingMat';
import { GenerateDialog } from '../../../ai/GenerateDialog';
import type { MatDoc } from '../../../ai/mat/MatDoc';
import { LogViewer } from '../../../diag/LogViewer';
import { AboutDialog } from '../../../dialogs/AboutDialog';
import { AiStatusDialog } from '../../../dialogs/AiStatusDialog';
import { ExportDialog } from '../../../dialogs/ExportDialog';
import { NewProjectDialog } from '../../../dialogs/NewProjectDialog';
import { OpenProjectDialog } from '../../../project/OpenProjectDialog';
import { ReferenceLibraryView } from '../../../references/ReferenceLibrary';
import type { SurfaceFixture } from '../coverageKit';
import { ReportDialog } from '../../../diag/ReportDialog';
import { setCard } from './_project';

const noop = () => {};

/** A photo of 40 x 30 px with the middle selected: enough of a MatDoc for the mat to draw all its panels. */
function photoOnMat(): MatDoc {
  const W = 40;
  const H = 30;
  const data = new Uint8Array(W * H);
  for (let y = 8; y < 22; y++) data.fill(255, y * W + 10, y * W + 30);
  return { assetId: 'a_src', name: 'Tree.jpg', bitmap: { width: W, height: H }, srcW: W, srcH: H, W, H, k: 1, mask: { width: W, height: H, data }, session: null, items: [], version: 1, canUndo: true, canRedo: true, undoLabel: 'Brush', redoLabel: 'Brush', subscribe: () => noop } as unknown as MatDoc;
}

const line = (key: string, level: 'INFO' | 'ERROR', msg: string, rest: string[] = []) =>
  ({ key, ts: '2026-12-21 10:00:00.000', level, session: 's1', source: 'app', head: `2026-12-21 10:00:00.000 ${level} s1 app ${msg}`, rest, origin: 'both' }) as const;
const LOG: SessionLog = { session: 's1', records: [line('a', 'INFO', 'started'), line('b', 'ERROR', 'something broke', ['  at here'])], path: 'logs/app.log', folder: 'logs', backend: 'ok', browserOnly: 0 };

const cards = (n: number) => ({ available: true, projects: Array.from({ length: n }, (_, i) => ({ name: `Card ${i + 1}`, updatedAt: 1, size: 1000 })) }) as unknown as NonNullable<Parameters<typeof OpenProjectDialog>[0]>['initialListing'];

export const surfaces: SurfaceFixture[] = [
  {
    id: 'dialog:new-card',
    title: 'New card',
    render: () => {
      setCard();
      return <NewProjectDialog />;
    },
  },
  { id: 'dialog:about', title: 'About', render: () => <AboutDialog /> },
  { id: 'dialog:open', title: 'Open a card', render: () => <OpenProjectDialog initialListing={cards(9)} /> },
  { id: 'dialog:ai-status', title: 'AI server', render: () => <AiStatusDialog /> },
  {
    id: 'dialog:export',
    title: 'Export',
    render: () => {
      setCard();
      return <ExportDialog />;
    },
  },
  {
    id: 'dialog:generate',
    title: 'Make a picture with AI',
    render: () => {
      setCard();
      useStore.getState().openDialog('generate');
      return <GenerateDialog />;
    },
  },
  {
    id: 'dialog:mat',
    title: 'Cutting mat',
    render: () => {
      setCard();
      useStore.getState().openDialog('cutting-mat', { assetId: 'a_src' });
      return <CuttingMat initialDoc={photoOnMat()} />;
    },
    also: [
      {
        name: 'choosing the picture',
        render: () => {
          setCard();
          useStore.getState().openDialog('cutting-mat', {});
          return <CuttingMat />;
        },
      },
    ],
  },
  { id: 'dialog:references', title: 'References', render: () => <ReferenceLibraryView onClose={noop} /> },
  { id: 'dialog:report', title: 'Send error report', render: () => <ReportDialog opts={{}} onClose={noop} initialData={LOG} /> },
  { id: 'dialog:crash-log', title: 'Crash log', render: () => <LogViewer opts={{ session: 's1' }} onClose={noop} initialData={LOG} /> },
];
