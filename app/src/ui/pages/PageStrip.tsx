/**
 * The four pages of a card that opens, at the bottom of the card view. Nothing at all on a single card.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cardOutline } from '../../cut/cardOutline';
import { openPage, PAGE_IDS, pageContent, pageLabel, pageProject, type PageId } from '../../model/pages';
import type { Project } from '../../model/types';
import { useStore } from '../../state/store';
import { isTypingTarget } from '../viewport/shortcuts';
import { showPage, turnPage } from './pageOps';
import { usePageThumbs } from './pageThumbs';
import { later } from '../../util/later';
import { useCardView } from './card3d/cardSeen';
import { savePages } from './savePages';
import './pages.css';

// (only in 3D paper)
const CardViewControl = later(() => import('./card3d/CardViewControl').then((m) => m.CardViewControl));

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
    // (a card with a shape: its picture is see-through beside it)
    const cut = project.background.shape ? cardOutline(pageProject(project, page)) : null;
    g.clearRect(0, 0, w * 2, h * 2);
    g.fillStyle = pageContent(project, page).face.color;
    if (!cut) g.fillRect(0, 0, w * 2, h * 2);
    else if (!picture) {
      const s = (w * 2) / cut.widthPx;
      g.beginPath();
      for (const r of cut.rings) { r.forEach(([x, y], i) => (i ? g.lineTo(x * s, y * s) : g.moveTo(x * s, y * s))); g.closePath(); }
      g.fill();
    }
    if (picture) {
      g.imageSmoothingQuality = 'high';
      g.drawImage(picture, 0, 0, w * 2, h * 2);
    }
  });
  return <canvas ref={ref} width={w * 2} height={h * 2} className={project.background.shape ? 'is-cut' : undefined} style={{ width: w, height: h }} aria-hidden="true" />;
}

/** Air between the strip and the view controls, px. */
const AIR = 8;

/** How far (px) the strip has to move up to clear the view controls beside it: not at all while both fit side by side. */
export function stripLift(strip: { left: number; width: number }, controls: { left: number; height: number }): number {
  return strip.left + strip.width + AIR > controls.left ? controls.height + AIR : 0;
}

/**
 * Keeps the strip clear of the view controls in the same corner. Measured, not a window width: the room depends on the side panels, the
 * strip is wider with the folded card's buttons in it, and the controls with larger text.
 */
function useClearOfControls(strip: React.RefObject<HTMLElement | null>, shown: boolean): void {
  useLayoutEffect(() => {
    const el = strip.current;
    const host = el?.parentElement;
    const controls = host?.querySelector<HTMLElement>('.vp-viewctl');
    if (!shown || !el || !host || !controls) return;
    const place = () => {
      const up = stripLift({ left: el.offsetLeft, width: el.offsetWidth }, { left: controls.offsetLeft, height: controls.offsetHeight });
      host.style.setProperty('--pages-lift', `${up}px`);
      host.style.setProperty('--pages-height', `${el.offsetHeight}px`);
    };
    place();
    const ro = new ResizeObserver(place);
    for (const e of [host, el, controls]) ro.observe(e);
    return () => {
      ro.disconnect();
      host.style.removeProperty('--pages-lift');
      host.style.removeProperty('--pages-height');
    };
  }, [strip, shown]);
}

/** What changes in a drag and shows in none of the faces, their shape or the names of the pages: the pieces themselves show in the small pictures, which follow by themselves (pageThumbs.ts). */
const NOT_SEEN: ReadonlySet<string> = new Set<keyof Project>(['layers', 'groups', 'peels', 'desk', 'updatedAt']);
function sameForStrip(a: Project, b: Project): boolean {
  if (a === b) return true;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Project>;
  for (const k of keys) if (!NOT_SEEN.has(k) && a[k] !== b[k]) return false;
  return true;
}

export function PageStrip() {
  const strip = useRef<HTMLElement>(null);
  // (nothing of a card that does not open; of one that does, not where its pieces lie)
  const kept = useRef<Project | null>(null);
  const project = useStore((s) => (!s.project.opening ? null : kept.current && sameForStrip(kept.current, s.project) ? kept.current : (kept.current = s.project)));
  const [saving, setSaving] = useState(false);
  const folded = !!project;
  const pictures = usePageThumbs();
  useClearOfControls(strip, folded);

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

  if (!project?.opening) return null;
  const { fold } = project.opening;
  const open = openPage(project);
  return (
    <nav ref={strip} className="page-strip" aria-label="Pages of the card" onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
      {PAGE_IDS.map((page) => (
        <button key={page} type="button" className="page-strip-page" aria-current={page === open ? 'page' : undefined} onClick={() => (useCardView.getState().pose ? void import('./card3d/cardView').then((m) => m.goToPage(page)) : showPage(page))}>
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
