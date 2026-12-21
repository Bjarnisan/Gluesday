/**
 * Open a saved card: saved projects on the backend (thumbnail, name, date, size), open, delete,
 * "Open file…" for downloaded .gluesday (and older .xmascard) files, and the autosave recovery if one is pending.
 * OWNER: project/IO agent.
 */
import '../../project/autoInstall'; // fallback until App.tsx calls useProjectLifecycle()
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '../../state/store';
import { Button, Dialog, DialogCloseButton, Kbd, Spinner, Tape, TextInput } from '../kit';
import { NOTEPAD, PrintSheet, TORN_BOTTOM } from './paper';
import {
  deleteBackendProject,
  formatBytes,
  listBackendProjectsDetailed,
  loadProjectFromBackend,
  openProjectFile,
  projectThumbnailUrl,
  saveProject,
  type BackendListing,
} from '../../project/io';
import { getRecoveryInfo, restoreRecoveryNow, discardRecovery } from '../../project/autosave';
import { confirmBox, timeAgo } from './overlays';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { isProjectFile } from '../../project/photos';
import { PROJECT_FILE_ACCEPT } from '../../project/zip';
import { cursorVar } from '../craft/cursors';
import './project.css';

function tilt(i: number): string {
  return `${(((i * 47) % 7) - 3) * 0.55}deg`;
}

/** `initialListing`: a list that is already there (the level coverage test renders the dialog without a backend). */
export function OpenProjectDialog(props: { initialListing?: BackendListing } = {}) {
  const close = useStore((s) => s.closeDialog);
  const savedName = useStore((s) => s.savedName);
  const [listing, setListing] = useState<BackendListing | null>(props.initialListing ?? null);
  const [recovery, setRecovery] = useState<{ name: string; savedAt: number; layers: number } | null>(null);
  const [filter, setFilter] = useState('');
  const [opening, setOpening] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);

  const refresh = useCallback(() => {
    setListing(null);
    listBackendProjectsDetailed().then(setListing);
    getRecoveryInfo().then(setRecovery, () => setRecovery(null));
  }, []);
  useEffect(refresh, [refresh]);

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (listing?.projects ?? []).filter((p) => !f || p.name.toLowerCase().includes(f));
  }, [listing, filter]);

  const openFile = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = PROJECT_FILE_ACCEPT;
    input.onchange = () => {
      const f = input.files?.[0];
      if (f) void openProjectFile(f).catch(() => {});
    };
    input.click();
  };

  const open = async (name: string) => {
    setOpening(name);
    try {
      await loadProjectFromBackend(name);
    } catch {
      /* toasted */
    } finally {
      setOpening(null);
    }
  };

  const del = async (name: string) => {
    const ok = await confirmBox({
      title: 'Throw this card away?',
      message: (
        <>
          “{name}” and its photos will be removed from your saved cards. (The file is moved to <code>projects\.trash\</code>, so it can still be rescued by
          hand.)
        </>
      ),
      confirmLabel: 'Delete card',
      danger: true,
    });
    if (!ok) return;
    try {
      await deleteBackendProject(name);
      useStore.getState().setUi({ status: `Deleted “${name}”` });
    } catch (e) {
      useStore.getState().setUi({ status: `Delete failed: ${(e as Error).message}` });
    }
    refresh();
  };

  const restore = async () => {
    const ok = await confirmBox({
      title: 'Restore autosave?',
      message: `This replaces the card you have open with the autosaved “${recovery?.name}”.`,
      confirmLabel: 'Restore',
    });
    if (ok && (await restoreRecoveryNow())) close();
  };

  const onDrop = (e: React.DragEvent) => {
    setDropping(false);
    const f = [...e.dataTransfer.files].find(isProjectFile);
    if (!f) return;
    e.preventDefault();
    void openProjectFile(f).catch(() => {});
  };

  const backendDown = listing && !listing.available;

  return (
    <Dialog
      title="Open a card"
      icon="open"
      onClose={close}
      width={940}
      className={`pp-open ${dropping ? 'pp-drop-hint' : ''}`}
      footer={
        <>
          <span className="pp-hint pp-spacer">
            Tip: drop a .gluesday (or older .xmascard) file anywhere to open it · <Kbd>Ctrl+S</Kbd> save · <Kbd>Ctrl+Shift+S</Kbd> save a copy
          </span>
          <DialogCloseButton variant="plain">Close</DialogCloseButton>
        </>
      }
    >
      <div
        onDragOver={(e) => {
          if ([...e.dataTransfer.types].includes('Files')) {
            e.preventDefault();
            setDropping(true);
          }
        }}
        onDragLeave={() => setDropping(false)}
        onDrop={onDrop}
      >
        {/* Simple: open a file, find a card, the cards. Save current, Refresh and the ✕ on a card are upkeep: All settings only */}
        <LevelScope id="dialog:open" title="Open a card" level="simple" chip="none">
        <div className="pp-open-bar">
          <Setting level="simple">
            <Button icon="open" variant="primary" onClick={openFile}>
              Open file…
            </Button>
          </Setting>
          <Setting level="all">
            <Button icon="save" onClick={() => void saveProject().then(refresh)} title="Save the card that is open now">
              Save current card
            </Button>
          </Setting>
          <Setting level="all">
            <Button icon="refresh" variant="plain" onClick={refresh} title="Refresh the list">
              Refresh
            </Button>
          </Setting>
          <span className="pp-spacer" />
          {(listing?.projects.length ?? 0) > 6 && (
            <Setting level="simple">
              <TextInput value={filter} onChange={setFilter} placeholder="Find a card…" />
            </Setting>
          )}
        </div>

        {backendDown && (
          <div className="pp-empty pp-sheeted">
            <PrintSheet seed="empty-note" edges={TORN_BOTTOM} />
            <h4>Saved cards are out of reach</h4>
            The local backend isn’t running, so cards saved in <code>projects\</code> can’t be listed. Restart Gluesday to see them, or open a
            downloaded <b>.gluesday</b> (or older <b>.xmascard</b>) file with <b>Open file…</b>.
          </div>
        )}
        {listing?.error && listing.available && <p className="pp-warn">Could not list saved cards: {listing.error}</p>}

        {!listing && (
          <div className="pp-row" style={{ padding: 20 }}>
            <Spinner label="Looking for saved cards…" />
          </div>
        )}

        {(listing || recovery) && (
          <Setting level="simple">
          <div className="pp-grid">
            {recovery && (
              <div className="pp-card pp-sheeted" style={{ ['--r' as string]: '-1.5deg' } as React.CSSProperties}>
                <PrintSheet seed="recovery" color="var(--ui-note)" edges={NOTEPAD} curl />
                <button type="button" className="pp-card-thumb" style={{ cursor: cursorVar('pointer') }} onClick={restore} title="Restore the unsaved autosave">
                  <span className="pp-card-ph">↻</span>
                </button>
                <span className="pp-card-name">{recovery.name}</span>
                <span className="pp-card-meta">
                  <span>Unsaved autosave</span>
                  <span>{timeAgo(recovery.savedAt)}</span>
                </span>
                <span className="pp-row">
                  <Button size="sm" variant="primary" onClick={restore}>
                    Restore
                  </Button>
                  <Button
                    size="sm"
                    variant="plain"
                    onClick={async () => {
                      await discardRecovery();
                      setRecovery(null);
                    }}
                  >
                    Discard
                  </Button>
                </span>
              </div>
            )}
            {shown.map((p, i) => (
              <div
                key={p.name}
                role="button"
                tabIndex={0}
                className={`pp-card pp-sheeted ${p.name === savedName ? 'is-current' : ''}`}
                style={{ ['--r' as string]: tilt(i), ['--tr' as string]: `${((i * 13) % 9) - 4}deg` } as React.CSSProperties}
                onClick={() => void open(p.name)}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), void open(p.name))}
                title={`Open “${p.name}”`}
              >
                <PrintSheet seed={p.name} />
                {i % 2 === 0 && <Tape seed={i * 7 + 3} angle={((i * 13) % 9) - 4} length={64} style={{ left: '50%', top: 3 }} />}
                <span className="pp-card-thumb">
                  <Thumb name={p.name} bust={p.updatedAt} />
                  {opening === p.name && (
                    <span style={{ position: 'absolute' }}>
                      <Spinner />
                    </span>
                  )}
                </span>
                <span className="pp-card-name">{p.name}</span>
                <span className="pp-card-meta">
                  <span>{p.updatedAt ? timeAgo(p.updatedAt) : ''}</span>
                  <span>{p.size ? formatBytes(p.size) : ''}</span>
                </span>
                <Setting level="all">
                <button
                  type="button"
                  className="pp-card-del"
                  aria-label={`Delete ${p.name}`}
                  title="Delete this card"
                  onClick={(e) => {
                    e.stopPropagation();
                    void del(p.name);
                  }}
                >
                  ✕
                </button>
                </Setting>
              </div>
            ))}
          </div>
          </Setting>
        )}

        {listing?.available && listing.projects.length === 0 && !recovery && (
          <div className="pp-empty pp-sheeted">
            <PrintSheet seed="empty-note" edges={TORN_BOTTOM} />
            <h4>No saved cards yet</h4>
            Press <Kbd>Ctrl+S</Kbd> (or File ▸ Save) to keep the card you are making. Saved cards include every photo, mask and reference picture.
          </div>
        )}
        {listing?.available && listing.projects.length > 0 && shown.length === 0 && <p className="pp-hint">No card matches “{filter}”.</p>}
        </LevelScope>
      </div>
    </Dialog>
  );
}

function Thumb({ name, bust }: { name: string; bust: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="pp-card-ph">{name.trim().charAt(0).toUpperCase() || '?'}</span>;
  return <img src={projectThumbnailUrl(name, bust)} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}
