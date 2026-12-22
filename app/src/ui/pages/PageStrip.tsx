/**
 * The four pages of a card that opens, at the bottom of the card view. Nothing at all on a single card.
 */
import { useEffect, useRef, useState } from 'react';
import { openPage, PAGE_IDS, pageLabel, pageProject, type PageId } from '../../model/pages';
import type { Project } from '../../model/types';
import { useStore } from '../../state/store';
import { drawPreview, layoutPreview } from '../panels/historyPreview';
import { isTypingTarget } from '../viewport/shortcuts';
import { showPage, turnPage } from './pageOps';
import { savePages } from './savePages';
import './pages.css';

const THUMB_W = 46;
const THUMB_H = 46;

function Thumb({ project, page }: { project: Project; page: PageId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const lay = layoutPreview(pageProject(project, page), THUMB_W, THUMB_H);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (g) drawPreview(g, lay);
  });
  return <canvas ref={ref} width={Math.round(lay.width)} height={Math.round(lay.height)} aria-hidden="true" />;
}

export function PageStrip() {
  const project = useStore((s) => s.project);
  const [saving, setSaving] = useState(false);
  const folded = !!project.opening;

  useEffect(() => {
    if (!folded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'PageUp' && e.key !== 'PageDown') return;
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target) || useStore.getState().ui.dialog) return;
      e.preventDefault();
      turnPage(e.key === 'PageDown' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [folded]);

  if (!project.opening) return null;
  const { fold } = project.opening;
  const open = openPage(project);
  return (
    <nav className="page-strip" aria-label="Pages of the card" onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      {PAGE_IDS.map((page) => (
        <button key={page} type="button" className="page-strip-page" aria-current={page === open ? 'page' : undefined} onClick={() => showPage(page)}>
          <Thumb project={project} page={page} />
          <span>{pageLabel(page, fold)}</span>
        </button>
      ))}
      <button
        type="button"
        className="page-strip-save"
        disabled={saving}
        title="A picture of every page and one of the open card, in a zip file"
        onClick={() => {
          setSaving(true);
          void savePages().finally(() => setSaving(false));
        }}
      >
        {saving ? 'Saving…' : 'Save every page'}
      </button>
    </nav>
  );
}
