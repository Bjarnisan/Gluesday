/**
 * Full-screen reference library: research reference photos by category (NOTES.md + captioned
 * photo grid with licence/author/source), lightbox with prev/next, "Keep with this card" (the picture then lies in the Assets tab).
 * Rendered by App.tsx for ui.dialog === 'references' (dialogArgs.category selects a category). From Help and About.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { create } from 'zustand';
import { useStore } from '../../state/store';
import { Button, PaperSheet, Spinner, StickyNote, Tape, TextInput } from '../kit';
import { CUT, PrintSheet, TORN_BOTTOM } from '../project/paper';
import { LARGE_W, captureCounts, filterReal, hasCaptureInfo, sizedUrls, useLibrary, useRefFilter, type RefCategory, type RefImage } from './library';
import { Markdown } from './Markdown';
import { FallbackImg, Lightbox, type LightboxItem } from './Lightbox';
import { CaptureBadge, CaptureNote, CaptureSummary } from './CaptureBadge';
import { RealOnlyToggle } from './RealOnlyToggle';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { addLibraryImageToMoodBoard, findOnMoodBoard, removeFromMoodBoard } from '../../project/moodboard';
import { webLink } from './link';
import '../project/project.css';

function tilt(i: number): string {
  return `${(((i * 53) % 9) - 4) * 0.35}deg`;
}

export function Credit({ img }: { img: Pick<RefImage, 'author' | 'license' | 'sourcePage'> }) {
  const bits: React.ReactNode[] = [];
  if (img.author) bits.push(<span key="a">{img.author}</span>);
  if (img.license) bits.push(<span key="l">{img.license}</span>);
  // only a web address becomes a link, and it is written out: the reader sees where it leads before it opens
  const link = webLink(img.sourcePage);
  if (link)
    bits.push(
      <span key="s">
        source:{' '}
        <a href={link.href} title={link.href} target="_blank" rel="noopener noreferrer">
          {link.shown}
        </a>
      </span>,
    );
  if (!bits.length) return null;
  return (
    <div className="pp-ref-credit">
      {bits.map((b, i) => (
        <React.Fragment key={i}>
          {i > 0 && ' · '}
          {b}
        </React.Fragment>
      ))}
    </div>
  );
}

function PinButton({ cat, img, size = 'sm' }: { cat: RefCategory; img: RefImage; size?: 'sm' | 'md' }) {
  const pinned = useStore((s) => {
    for (const id of s.project.referenceAssetIds) {
      const m = s.project.assets[id] as { source?: { category?: string; file?: string } } | undefined;
      if (m?.source?.category === cat.slug && m.source.file === img.file) return id;
    }
    return null;
  });
  const [busy, setBusy] = useState(false);
  if (pinned)
    return (
      <Button size={size} variant="plain" icon="trash" title="Take it out of this card's pictures" onClick={() => removeFromMoodBoard(pinned)}>
        Remove from this card
      </Button>
    );
  return (
    <Button
      size={size}
      variant="tape"
      icon="plus"
      disabled={busy}
      title="Put it with this card's pictures, in the Assets tab (saved with the card)"
      onClick={async () => {
        setBusy(true);
        try {
          // a 1600 px copy is plenty to look at and keeps the saved card small (originals: up to ~4 MB);
          // the remembered source is the original file, not the resized copy that was downloaded
          await addLibraryImageToMoodBoard(sizedUrls(img.urls, LARGE_W), img.title, { category: cat.slug, file: img.file, url: img.urls[0], pageUrl: img.sourcePage, author: img.author, license: img.license, description: img.description });
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? 'Keeping it…' : 'Keep with this card'}
    </Button>
  );
}

export function ReferenceLibraryView(props: { onClose: () => void; initialCategory?: string }) {
  const [lib, reload] = useLibrary();
  const [slug, setSlug] = useState<string | undefined>(props.initialCategory);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const box = useRef<HTMLDivElement>(null);

  // take the focus on open (the filter box, else the sheet), give it back on close
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const raf = requestAnimationFrame(() => (box.current?.querySelector<HTMLElement>('.pp-lib-filter') ?? box.current)?.focus({ preventScroll: true }));
    return () => {
      cancelAnimationFrame(raf);
      if (prev?.isConnected) prev.focus({ preventScroll: true });
    };
  }, []);
  // the filter box appears once the library has loaded: move there if the focus is still on the sheet
  useEffect(() => {
    if (lib.status === 'ok' && document.activeElement === box.current) box.current?.querySelector<HTMLElement>('.pp-lib-filter')?.focus({ preventScroll: true });
  }, [lib.status]);
  /** Tab and Shift+Tab stay inside the library while it is open (not while the lightbox is). */
  const trapTab = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab' || lightbox != null || !box.current) return;
    const f = [...box.current.querySelectorAll<HTMLElement>('button:not([disabled]), input, select, textarea, a[href], [tabindex="0"]')].filter((x) => x.offsetParent);
    if (!f.length) return;
    const i = f.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && i <= 0) {
      e.preventDefault();
      f[f.length - 1].focus();
    } else if (!e.shiftKey && i === f.length - 1) {
      e.preventDefault();
      f[0].focus();
    }
  };

  const cats = lib.status === 'ok' ? lib.categories : [];
  const cat = cats.find((c) => c.slug === slug) ?? cats[0];
  const labelled = hasCaptureInfo(cats);
  const realOnly = useRefFilter((s) => s.realOnly) && labelled;
  const allCounts = useMemo(() => captureCounts(cats.flatMap((c) => c.images)), [cats]);
  const catCounts = useMemo(() => (cat ? captureCounts(cat.images) : null), [cat]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && lightbox == null) props.onClose();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [lightbox, props]);
  useEffect(() => {
    setLightbox(null);
    setNotesOpen(false);
  }, [cat?.slug]);

  // display order: grouped by subtopic (first appearance), optionally filtered
  const { ordered, groups, tags } = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const imgs = filterReal(cat?.images ?? [], realOnly, labelled).filter(
      (im) => !f || `${im.title} ${im.description} ${im.author} ${im.license} ${im.subtopic} ${im.file} ${im.capture.replace(/-/g, ' ')} ${im.captureNote}${im.captureDisputed ? ' disputed' : ''}${im.realismUse === 'mood-only' ? ' mood only' : ''}`.toLowerCase().includes(f),
    );
    const map = new Map<string, RefImage[]>();
    for (const im of imgs) {
      const g = im.subtopic || '';
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(im);
    }
    const ordered = [...map.values()].flat();
    // headings only when they help (a few real groups), else one grid with small group tags
    const useHeadings = map.size > 1 && map.size <= 14 && imgs.length / map.size >= 2.5;
    let n = 0;
    const groups = useHeadings
      ? [...map.entries()].map(([g, list]) => ({ title: g || 'Other', items: list.map((im) => ({ im, i: n++ })) }))
      : [{ title: '', items: ordered.map((im) => ({ im, i: n++ })) }];
    return { ordered, groups, tags: !useHeadings && map.size > 1 };
  }, [cat, filter, realOnly, labelled]);

  const items: LightboxItem[] = useMemo(
    () =>
      ordered.map((im) => ({
        key: im.file,
        urls: sizedUrls(im.urls, LARGE_W),
        title: im.title,
        caption: (
          <>
            {labelled && <CaptureBadge img={im} inline />}
            {im.subtopic && <div className="pp-muted">{im.subtopic}</div>}
            {im.description && <div>{im.description}</div>}
            <Credit img={im} />
            {labelled && <CaptureNote img={im} open />}
          </>
        ),
      })),
    [ordered, labelled],
  );
  const resolve = (u: string) => (/^(https?:|\/)/.test(u) || !cat ? u : `/api/references/files/${encodeURIComponent(cat.slug)}/${u.replace(/^\.\//, '')}`);
  const totalImages = cats.reduce((n, c) => n + c.images.length, 0);

  return (
    <LevelScope id="dialog:references" title="Reference library" level="simple" chip="none">
    <div className="pp-lib-backdrop" onPointerDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div ref={box} tabIndex={-1} className="pp-lib" role="dialog" aria-modal="true" aria-label="Reference library" onKeyDown={trapTab}>
        <header className="pp-lib-head pp-sheeted">
          <PaperSheet seed="lib-head" color="var(--ui-panel)" edges={TORN_BOTTOM} amp={3} />
          <h2>Reference library</h2>
          {lib.status === 'ok' && (
            <span className="pp-muted" title={labelled ? `${allCounts.real} real photos and scans, ${allCounts.other} renders and other pictures${allCounts.none ? `, ${allCounts.none} unlabelled` : ''}` : undefined}>
              {cats.length} categories · {totalImages} pictures
              {labelled && (
                <>
                  {' '}
                  ({allCounts.real} real, {allCounts.other + allCounts.none} other)
                </>
              )}
            </span>
          )}
          <span className="pp-spacer" />
          {lib.status === 'ok' && (
            <Setting level="all" keepWhen={realOnly}>
              <RealOnlyToggle labelled={labelled} />
            </Setting>
          )}
          {lib.status === 'ok' && (
            <Setting level="simple">
              <TextInput value={filter} onChange={setFilter} placeholder="Filter this category…" className="pp-lib-filter" ariaLabel="Filter pictures" />
            </Setting>
          )}
          <Setting level="all">
            <Button variant="plain" icon="refresh" onClick={reload} title="Reload (research may still be adding photos)">
              Reload
            </Button>
          </Setting>
          <span data-level-chrome="close" style={{ display: 'contents' }}>
            <Button variant="primary" onClick={props.onClose}>
              Done
            </Button>
          </span>
        </header>
        <nav className="pp-lib-side" aria-label="Categories">
          <Setting level="simple">
          {cats.map((c, i) => {
            const shown = realOnly ? filterReal(c.images, true).length : c.images.length;
            return (
              <button
                key={c.slug}
                type="button"
                className={`pp-lib-tab pp-sheeted ${c === cat ? 'is-active' : ''}`}
                style={{ ['--r' as string]: tilt(i) } as React.CSSProperties}
                onClick={() => setSlug(c.slug)}
                title={realOnly ? `${shown} of ${c.images.length} pictures are real photos or scans` : undefined}
              >
                <PaperSheet seed={`tab-${c.slug}`} color={c === cat ? 'var(--ui-accent)' : 'var(--ui-chip)'} edges={CUT} amp={2} />
                <span>{c.title}</span>
                <span className="pp-count">{realOnly ? `${shown}/${c.images.length}` : c.images.length}</span>
              </button>
            );
          })}
          </Setting>
        </nav>
        <main className="pp-lib-main">
          {lib.status === 'loading' && <Spinner label="Fetching the reference library…" />}
          {(lib.status === 'offline' || lib.status === 'error') && <OfflineNote message={lib.message} onRetry={reload} />}
          {lib.status === 'ok' && cats.length === 0 && <StickyNote className="pp-offline" seed="lib-empty">The reference library is empty so far — the research is still collecting photos.</StickyNote>}
          {cat && (
            <>
              {cat.notesMd.trim() && (
                <section className="pp-lib-section pp-sheeted">
                  <PaperSheet seed={`notes-${cat.slug}`} color="var(--ui-panel)" />
                  <div className="pp-row">
                    <h3>Research notes</h3>
                    <span className="pp-spacer" />
                    <Setting level="all" keepWhen={notesOpen}>
                      <Button size="sm" variant="plain" onClick={() => setNotesOpen(!notesOpen)}>
                        {notesOpen ? 'Fold up' : 'Read all'}
                      </Button>
                    </Setting>
                  </div>
                  <Markdown source={cat.notesMd} resolve={resolve} collapsed={!notesOpen} />
                </section>
              )}
              {labelled && catCounts && catCounts.total > 0 && (
                <div className="rf-kinds pp-sheeted">
                  <PaperSheet seed={`kinds-${cat.slug}`} color="var(--ui-panel)" edges={CUT} amp={2} />
                  <CaptureSummary counts={catCounts} />
                </div>
              )}
              {!labelled && cat.images.length > 0 && (
                <div className="rf-kinds pp-sheeted">
                  <PaperSheet seed={`kinds-${cat.slug}`} color="var(--ui-panel)" edges={CUT} amp={2} />
                  <span className="rf-old-backend">The running backend does not say yet which pictures are real photos and which are renders: restart Gluesday to see the badges.</span>
                </div>
              )}
              {cat.images.length === 0 && <StickyNote className="pp-offline" seed="cat-empty">No pictures in this category yet.</StickyNote>}
              {cat.images.length > 0 && ordered.length === 0 && (
                <p className="pp-lib-empty">{filter.trim() ? `No ${realOnly ? 'real ' : ''}picture matches “${filter}”.` : 'No real photos or scans in this category: switch off “Real photos only” to see the others.'}</p>
              )}
              {/* the pictures: one control, however many there are (enlarge, keep) */}
              <Setting level="simple">
              {groups.map((g) => (
                <div key={g.title || '_'} className="pp-ref-group">
                  {g.title && (
                    <h4 className="pp-ref-sub pp-sheeted">
                      <PaperSheet seed={`sub-${g.title}`} color="var(--ui-note)" edges={CUT} amp={2} />
                      {g.title} <span className="pp-count">{g.items.length}</span>
                    </h4>
                  )}
                  <div className="pp-ref-grid">
                    {g.items.map(({ im, i }) => (
                      <figure key={im.file} className="pp-ref pp-sheeted" style={{ ['--r' as string]: tilt(i) } as React.CSSProperties}>
                        <PrintSheet seed={`${cat.slug}/${im.file}`} />
                        {i % 3 === 0 && <Tape seed={i * 13 + 5} angle={(i % 5) - 2} length={62} style={{ left: '50%', top: 0 }} />}
                        <PinnedBadge cat={cat} img={im} />
                        {labelled && <CaptureBadge img={im} />}
                        <button type="button" className="pp-ref-img" onClick={() => setLightbox(i)} title="Enlarge">
                          <FallbackImg urls={im.thumbUrls} alt={im.title} lazy style={im.width && im.height ? { aspectRatio: `${im.width} / ${im.height}` } : undefined} />
                        </button>
                        <figcaption className="pp-ref-cap">
                          {tags && im.subtopic && <span className="pp-ref-tag">{im.subtopic}</span>}
                          <strong>{im.title}</strong>
                          {im.description && <span className="pp-ref-desc">{im.description}</span>}
                          <Credit img={im} />
                          {labelled && <CaptureNote img={im} />}
                          <div className="pp-ref-actions">
                            <PinButton cat={cat} img={im} />
                          </div>
                        </figcaption>
                      </figure>
                    ))}
                  </div>
                </div>
              ))}
              </Setting>
            </>
          )}
        </main>
      </div>
      {lightbox != null && cat && (
        <Lightbox
          items={items}
          index={lightbox}
          onIndex={setLightbox}
          onClose={() => setLightbox(null)}
          actions={(_, i) => (
            <>
              <PinButton cat={cat} img={ordered[i]} size="md" />
              {webLink(ordered[i].sourcePage) && (
                <Setting level="all">
                  <Button variant="plain" title={webLink(ordered[i].sourcePage)!.href} onClick={() => window.open(webLink(ordered[i].sourcePage)!.href, '_blank', 'noopener')}>
                    Source page ↗
                  </Button>
                </Setting>
              )}
            </>
          )}
        />
      )}
    </div>
    </LevelScope>
  );
}

function PinnedBadge({ cat, img }: { cat: RefCategory; img: RefImage }) {
  const pinned = useStore((s) => (s.project.referenceAssetIds.length ? !!findOnMoodBoard(cat.slug, img.file) : false));
  return pinned ? <span className="pp-pinned">kept with this card</span> : null;
}

export function OfflineNote(props: { message: string; onRetry?: () => void }) {
  return (
    <StickyNote className="pp-offline" seed="ref-offline">
      <b>Reference library unavailable.</b> {props.message} Restart Gluesday to browse the research photos here. You can always look at them
      without the app: open <code>references\index.html</code> in the project folder.
      {props.onRetry && (
        <div style={{ marginTop: 6 }}>
          <Setting level="simple">
            <Button size="sm" icon="refresh" onClick={props.onRetry}>
              Try again
            </Button>
          </Setting>
        </div>
      )}
    </StickyNote>
  );
}

// Only one instance renders even if both App.tsx and the fallback host mount it.
const useHosts = create<{ ids: number[] }>(() => ({ ids: [] }));
let hostSeq = 0;

/** The library as an App-level dialog (render it for ui.dialog === 'references'). */
export function ReferenceLibraryDialog() {
  const [me] = useState(() => ++hostSeq);
  const first = useHosts((s) => s.ids[0]);
  useEffect(() => {
    useHosts.setState((s) => ({ ids: [...s.ids, me] }));
    return () => useHosts.setState((s) => ({ ids: s.ids.filter((x) => x !== me) }));
  }, [me]);
  const close = useStore((s) => s.closeDialog);
  const category = useStore((s) => s.ui.dialogArgs.category as string | undefined);
  if (first !== me) return null;
  return createPortal(<ReferenceLibraryView onClose={close} initialCategory={category} />, document.body);
}

function LibraryHost() {
  const open = useStore((s) => s.ui.dialog === 'references');
  return open ? <ReferenceLibraryDialog /> : null;
}

let hostRoot: Root | null = null;
/**
 * Mounts a tiny React root that shows the library whenever ui.dialog === 'references', so it
 * works even if App.tsx has no case for it. Idempotent (called by openReferenceLibrary).
 */
export function mountReferenceLibraryHost(): void {
  if (hostRoot || typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.id = 'reference-library-host';
  document.body.appendChild(el);
  hostRoot = createRoot(el);
  hostRoot.render(<LibraryHost />);
}

/** Opens the full-screen library (optionally at a category). */
export function openReferenceLibrary(category?: string): void {
  mountReferenceLibraryHost();
  useStore.getState().openDialog('references', category ? { category } : {});
}
