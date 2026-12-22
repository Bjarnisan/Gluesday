/**
 * The four pages of a card that opens, at the bottom of the card view. Nothing at all on a single card.
 */
import { useEffect, useRef, useState } from 'react';
import { openPage, PAGE_IDS, pageContent, pageLabel, type PageId } from '../../model/pages';
import type { Project } from '../../model/types';
import { useStore } from '../../state/store';
import { isTypingTarget } from '../viewport/shortcuts';
import { showPage, turnPage } from './pageOps';
import { usePageThumbs } from './pageThumbs';
import { CardViewControl } from './card3d/CardViewControl';
import { goToPage, useCardView } from './card3d/cardView';
import { savePages } from './savePages';
import './pages.css';

const THUMB = 48;

/** The page's picture; until it is made, a blank of the face's colour in the same size. */
function Thumb({ project, page, picture }: { project: Project; page: PageId; picture: ImageBitmap | undefined }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { widthPx, heightPx } = project.canvas;
  const k = THUMB / Math.max(widthPx, heightPx);
  const w = Math.round(widthPx * k);
  const h = Math.round(heightPx * k);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    g.fillStyle = pageContent(project, page).face.color;
    g.fillRect(0, 0, w * 2, h * 2);
    if (picture) {
      g.imageSmoothingQuality = 'high';
      g.drawImage(picture, 0, 0, w * 2, h * 2);
    }
  });
  return <canvas ref={ref} width={w * 2} height={h * 2} style={{ width: w, height: h }} aria-hidden="true" />;
}

export function PageStrip() {
  const project = useStore((s) => s.project);
  const [saving, setSaving] = useState(false);
  const folded = !!project.opening;
  const pictures = usePageThumbs(project);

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
        <button key={page} type="button" className="page-strip-page" aria-current={page === open ? 'page' : undefined} onClick={() => (useCardView.getState().pose ? goToPage(page) : showPage(page))}>
          <Thumb project={project} page={page} picture={pictures[page]} />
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
      <CardViewControl />
    </nav>
  );
}
