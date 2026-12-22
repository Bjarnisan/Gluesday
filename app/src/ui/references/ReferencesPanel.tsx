/**
 * Right-panel "References" tab: the card's mood board (pinned pictures saved with the project,
 * own uploads, remove, enlarge, cut out) and the research reference library by category.
 * OWNER: project/IO agent.
 */
import '../../project/autoInstall'; // fallback until App.tsx calls useProjectLifecycle()
import React, { useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { Button, Panel, Spinner, Tape } from '../kit';
import { PrintSheet } from '../project/paper';
import { getAssetUrl } from '../../assets/assetStore';
import { addFilesToMoodBoard, removeFromMoodBoard } from '../../project/moodboard';
import type { AssetMeta } from '../../model/types';
import { openCuttingMat } from '../ai/actions';
import { captureCounts, filterReal, hasCaptureInfo, sizedUrls, useLibrary, useRefFilter, type RefImage } from './library';
import { FallbackImg, Lightbox, type LightboxItem } from './Lightbox';
import { Credit, OfflineNote, openReferenceLibrary } from './ReferenceLibrary';
import { CaptureBadge, CaptureNote } from './CaptureBadge';
import { RealOnlyToggle } from './RealOnlyToggle';
import { LevelRoot } from '../level/LevelRoot';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import '../project/project.css';

function tilt(i: number): string {
  return `${(((i * 29) % 7) - 3) * 0.9}deg`;
}

export function ReferencesPanel() {
  const ids = useStore((s) => s.project.referenceAssetIds);
  const assets = useStore((s) => s.project.assets);
  const metas = useMemo(() => ids.map((id) => assets[id] as AssetMeta | undefined).filter((m): m is AssetMeta => !!m), [ids, assets]);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [dropping, setDropping] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [lib, reload] = useLibrary();
  const cats = useMemo(() => (lib.status === 'ok' ? lib.categories : []), [lib]);
  const labelled = hasCaptureInfo(cats);
  const realOnly = useRefFilter((s) => s.realOnly) && labelled;
  const allCounts = useMemo(() => captureCounts(cats.flatMap((c) => c.images)), [cats]);
  // pinned library pictures get their real/rendered badge from the library (the mood board keeps only category + file)
  const libImage = useMemo(() => {
    const m = new Map<string, RefImage>();
    for (const c of cats) for (const im of c.images) m.set(`${c.slug}/${im.file}`, im);
    return (meta: AssetMeta): RefImage | undefined => (meta.source?.category && meta.source.file ? m.get(`${meta.source.category}/${meta.source.file}`) : undefined);
  }, [cats]);

  const add = async (files: File[]) => {
    if (!files.length) return;
    setAdding(true);
    try {
      await addFilesToMoodBoard(files);
    } finally {
      setAdding(false);
    }
  };

  const items: LightboxItem[] = metas.map((m) => {
    const url = getAssetUrl(m.id);
    const li = labelled ? libImage(m) : undefined;
    return {
      key: m.id,
      urls: url ? [url] : [],
      title: m.name,
      caption: m.source ? (
        <>
          {li && <CaptureBadge img={li} inline />}
          {m.source.description && <div>{m.source.description}</div>}
          <Credit img={{ author: m.source.author ?? '', license: m.source.license ?? '', sourcePage: m.source.pageUrl ?? '' }} />
          {li && <CaptureNote img={li} open />}
        </>
      ) : (
        <span className="pp-muted">Your own picture{m.width ? ` · ${m.width}×${m.height}` : ''}</span>
      ),
    };
  });

  return (
    <LevelRoot id="refs">
    <div
      className={dropping ? 'pp-drop-hint' : ''}
      onDragOver={(e) => {
        if ([...e.dataTransfer.types].includes('Files')) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        void add([...e.dataTransfer.files]);
      }}
    >
      <Panel
        title="Mood board"
        tone="note"
        actions={
          <Button size="sm" icon="plus" onClick={() => fileRef.current?.click()} disabled={adding} title="Pin your own inspiration pictures (saved with the card)">
            Add
          </Button>
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void add([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
        {adding && <Spinner label="Pinning…" />}
        {metas.length === 0 && !adding && (
          <p className="pp-hint" style={{ margin: '2px 0 4px' }}>
            Pin inspiration here — pictures from the library below or your own (drop them on this panel). They are saved with the card.
          </p>
        )}
        {metas.length > 0 && (
          <div className="pp-mood-grid">
            {metas.map((m, i) => {
              const li = labelled ? libImage(m) : undefined;
              return (
              <div key={m.id} className="pp-mood-item pp-sheeted" style={{ ['--r' as string]: tilt(i) } as React.CSSProperties}>
                <PrintSheet seed={m.id} />
                <Tape seed={i * 11 + 2} angle={((i * 17) % 11) - 5} length={34} width={12} style={{ left: '50%', top: 1 }} />
                <button type="button" className="pp-mood-open" onClick={() => setLightbox(i)} title={m.name}>
                  <FallbackImg urls={items[i].urls} alt={m.name} />
                </button>
                {li && <CaptureBadge img={li} size="sm" />}
                <button type="button" className="pp-mood-x" onClick={() => removeFromMoodBoard(m.id)} aria-label={`Unpin ${m.name}`} title="Unpin">
                  ✕
                </button>
              </div>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel
        title="Reference library"
        actions={
          <Button size="sm" icon="book" onClick={() => openReferenceLibrary()} title="Open the full-screen library">
            Open
          </Button>
        }
      >
        {lib.status === 'loading' && <Spinner label="Loading…" />}
        {(lib.status === 'offline' || lib.status === 'error') && <OfflineNote message={lib.message} onRetry={reload} />}
        {lib.status === 'ok' && (
          <>
            <p className="pp-hint" style={{ margin: '0 0 6px' }}>
              Pictures of cut, torn, burned and glued paper collected as references for the look.{' '}
              {labelled ? 'Badges tell real photos and scans from renders and other pictures: calibrate only on the real ones.' : ''}
            </p>
            <LevelScope id="refs:library" title="Reference library" level="simple" chip="none">
            {/* Simple (UI-86): 'Real photos only' and its counts are All settings (kept while it is on: it hides pictures); the
                categories are basic */}
            <Setting level="all" keepWhen={realOnly}>
            <div className="rf-panel-tools">
              <RealOnlyToggle labelled={labelled} count={{ real: allCounts.real, total: allCounts.total }} />
              {labelled ? (
                <span className="rf-split">
                  <span className="rf-real-n">{allCounts.real} real photos &amp; scans</span> · <span className="rf-other-n">{allCounts.other} renders &amp; other</span>
                  {allCounts.none > 0 && (
                    <>
                      {' '}
                      · <span className="rf-none-n">{allCounts.none} unlabelled</span>
                    </>
                  )}
                </span>
              ) : (
                <span className="rf-old-backend">Real / rendered labels need the updated helper (restart Gluesday).</span>
              )}
            </div>
            </Setting>
            <Setting level="simple">
            <div className="pp-cat-list">
              {lib.categories.map((c, i) => {
                const shown = filterReal(c.images, realOnly, labelled);
                const n = captureCounts(c.images);
                return (
                  <button
                    key={c.slug}
                    type="button"
                    className="pp-cat-row pp-sheeted"
                    style={{ ['--r' as string]: `${((i * 7) % 5 - 2) * 0.3}deg` } as React.CSSProperties}
                    onClick={() => openReferenceLibrary(c.slug)}
                    title={labelled ? `Browse ${c.title}: ${n.real} real photos & scans, ${n.other} other${n.none ? `, ${n.none} unlabelled` : ''}` : `Browse ${c.title}`}
                  >
                    <PrintSheet seed={c.slug} color="var(--ui-chip)" amp={2} />
                    <span className="pp-cat-thumbs">
                      {shown.slice(0, 3).map((im) => (
                        <FallbackImg key={im.file} urls={sizedUrls(im.urls, 160)} alt="" lazy />
                      ))}
                    </span>
                    <span className="pp-cat-title">{c.title}</span>
                    <span className="pp-count">{realOnly ? `${shown.length}/${c.images.length}` : c.images.length}</span>
                  </button>
                );
              })}
              {lib.categories.length === 0 && <p className="pp-hint">No reference categories yet.</p>}
            </div>
            </Setting>
            </LevelScope>
          </>
        )}
      </Panel>

      {lightbox != null && items[lightbox] && (
        <Lightbox
          items={items}
          index={lightbox}
          onIndex={setLightbox}
          onClose={() => setLightbox(null)}
          actions={(it) => (
            <>
              <Button
                icon="scissors"
                onClick={() => {
                  setLightbox(null);
                  openCuttingMat({ assetId: it.key });
                }}
                title="Use this picture: cut something out of it"
              >
                Cut out of this
              </Button>
              <Button
                variant="plain"
                icon="trash"
                onClick={() => {
                  const n = items.length;
                  removeFromMoodBoard(it.key);
                  setLightbox(n <= 1 ? null : Math.min(lightbox, n - 2));
                }}
              >
                Unpin
              </Button>
            </>
          )}
        />
      )}
    </div>
    </LevelRoot>
  );
}
