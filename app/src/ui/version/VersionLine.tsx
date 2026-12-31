/**
 * A quiet slip in the top corner of the card view (not in the status line: its few controls have a ceiling): which Gluesday this is (the day it was built says more than the number), and, when the
 * open card is drawn an older way, that it is, with the way to bring it up to date.
 */
import { useEffect, useState } from 'react';
import { buildId, buildInfo, type BuildInfo } from '../../diag/buildInfo';
import { usePointing } from '../../glitter/spots/pointing';
import { keptOld } from '../../project/updateCard';
import { useStore } from '../../state/store';
import { copyText } from '../diag/LogViewer';
import { APP_NAME } from '../kit';
import { useEngineStatus } from '../viewport/EngineStatus';
import { looksOlder } from './older';
import './version.css';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Gluesday 1.0.0, 28 December 18:05": updates come several times a day. The build's time is written "2026-12-28 18:05" (vite.config.ts). */
export function versionWords(b: BuildInfo = buildInfo()): string {
  const m = /^\d{4}-(\d\d)-(\d\d)( \d\d:\d\d)?/.exec(b.time);
  const day = m && MONTHS[Number(m[1]) - 1] ? `, ${Number(m[2])} ${MONTHS[Number(m[1]) - 1]}${m[3] ?? ''}` : '';
  return `${APP_NAME}${b.version === 'unknown' ? '' : ` ${b.version}`}${day}`;
}

/** After the card has rested: a drag changes it every frame, and nothing it moves can turn old or new. */
const REST_MS = 250;

export function useOlderCard(): boolean {
  const project = useStore((s) => s.project);
  const { building } = useEngineStatus();
  const [older, setOlder] = useState<{ id: string; yes: boolean }>(() => ({ id: '', yes: false }));
  useEffect(() => {
    // (asked when all pieces are cut: whether the card's edge takes something off one shows only then)
    if (building) return;
    const t = setTimeout(() => setOlder({ id: project.id, yes: looksOlder(project) }), REST_MS);
    return () => clearTimeout(t);
  }, [project, building]);
  return older.yes && older.id === project.id;
}

export function VersionLine() {
  const older = useOlderCard();
  const id = useStore((s) => s.project.id);
  const openDialog = useStore((s) => s.openDialog);
  // (read again when the window has closed: "Keep the old look" may just have been said there)
  useStore((s) => s.ui.dialog);
  const pointing = usePointing((s) => s.of !== null);
  const full = buildId();
  const copy = (): void =>
    void copyText(`${APP_NAME} ${full}`).then((ok) => useStore.getState().setUi({ status: ok ? `Copied: ${APP_NAME} ${full}` : `This is ${APP_NAME} ${full}` }));
  // (the bar of "Glitter what I click" needs the place in a narrow window)
  if (pointing) return null;
  return (
    <div className="pk-version vp-ui" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <button type="button" className="pk-version-btn" onClick={copy} title={`${APP_NAME} ${full}\nClick to copy`}>
        {versionWords()}
      </button>
      {older && !keptOld(id) && (
        <span className="pk-older">
          This card has an older look
          <button type="button" className="pk-older-btn" onClick={() => openDialog('update-card')} title="See the card before and after, then choose">
            Update…
          </button>
        </span>
      )}
    </div>
  );
}
