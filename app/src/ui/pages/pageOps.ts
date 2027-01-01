/** What the interface does with the pages of a card that opens. The rules themselves are in model/pages.ts. */
import { asCut } from '../../fx/intent';
import { flattenCard, foldCard, openPage, PAGE_IDS, PAGE_PARTS, pageContent, pageLabel, sendToPage, switchPage, type FoldKind, type PageId } from '../../model/pages';
import type { ID, Project } from '../../model/types';
import { keepInHand } from '../../desk/session';
import { endCoalesce, useStore } from '../../state/store';
import { finishNow } from '../../state/unfinished';
import { cloneLayer } from '../panels/layerOps';
import { confirmBox } from '../project/overlays';

const st = () => useStore.getState();

/** Turns to a page. Not an edit: no undo step, and a saved card stays saved. */
export function showPage(page: PageId): void {
  finishNow(); // (it writes the card itself)
  const p = st().project;
  if (!p.opening || openPage(p) === page) return;
  endCoalesce();
  useStore.setState({ project: switchPage(p, page), selection: [] });
  st().setUi({ status: `${pageLabel(page, p.opening.fold)} of the card` });
}

export function turnPage(dir: 1 | -1): void {
  const p = st().project;
  const next = PAGE_IDS[PAGE_IDS.indexOf(openPage(p)) + dir];
  if (next) showPage(next);
}

/** Writes a card made by model/pages into the store as one undo step. */
function commit(next: Project, label: string): void {
  st().updateProject(
    (d) => {
      const draft = d as unknown as Record<string, unknown>;
      for (const key of ['layers', 'background', 'opening', ...PAGE_PARTS] as const) {
        if (next[key] === undefined) delete draft[key];
        else draft[key] = next[key];
      }
    },
    { label },
  );
}

export function fold(kind: FoldKind): void {
  const had = !!st().project.opening;
  commit(foldCard(st().project, kind), had ? 'Change the fold' : 'Fold the card');
  st().setUi({ status: kind === 'side' ? 'The card opens at the side. Its pages are below the card.' : 'The card opens upwards. Its pages are below the card.' });
}

export async function makeSingle(): Promise<void> {
  const p = st().project;
  if (!p.opening) return;
  const used = PAGE_IDS.filter((id) => id !== 'front' && (pageContent(p, id).layers.length || pageContent(p, id).face.imageAssetId));
  if (used.length) {
    const names = used.map((id) => pageLabel(id, p.opening!.fold).toLowerCase()).join(', ');
    const ok = await confirmBox({ title: 'Make it a single card?', message: `Only the front stays. What is on ${names} is taken off. Undo brings it back.`, confirmLabel: 'Keep the front only', danger: true });
    if (!ok) return;
  }
  showPage('front');
  commit(flattenCard(st().project), 'Make it a single card');
  st().select([]);
}

/** Puts the picked pieces on another page, in the same place. */
export function sendSelection(target: PageId, copy: boolean): ID[] {
  const { project, selection } = st();
  if (!project.opening) return [];
  const cloner = copy
    ? (l: Project['layers'][number]) => {
        const c = cloneLayer(project, l, 0, 'exact');
        c.name = l.name;
        return c;
      }
    : undefined;
  const r = sendToPage(project, selection, target, cloner);
  if (!r.ids.length) return [];
  const where = pageLabel(target, project.opening.fold).toLowerCase();
  const many = r.ids.length === 1 ? 'piece' : `${r.ids.length} pieces`;
  const run = () => commit(r.project, `${copy ? 'Copy' : 'Move'} ${many} to ${where}`);
  // (a move lifts the pieces and carries them over: nothing is cut or thrown on the desk)
  if (copy) run();
  else {
    keepInHand(true, () => asCut(run));
    st().select([]);
  }
  st().setUi({ status: `${copy ? 'Copied' : 'Moved'} ${many} to ${where}` });
  return r.ids;
}
