/**
 * "Send error report" (Help, the Crash log, the crash screen's button does the same without this window).
 *
 * The user says what happened, reads exactly what goes along (names and folders taken out, diag/report.ts) and can change
 * it. [Open on GitHub] opens the filled-in report in the browser; it is sent when the user presses Create there.
 * [Save as a file] is for someone without a GitHub account. Shows the session that crashed last time when this one is fine.
 */
import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, Field, TextArea } from '../kit';
import { toast } from '../project/overlays';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { browserName, buildId } from '../../diag/buildInfo';
import { downloadText, loadSessionLog, type SessionLog } from '../../diag/logSource';
import { reportDetails, reportText, reportUrl } from '../../diag/report';
import { roundingLine } from '../../diag/rounding';
import { currentSessionId, lastSessionAssessment, listSessions } from '../../diag/session';
import type { ReportOptions } from './types';

/** The names of the cards this browser knows: they never go along. */
export function knownCardNames(): string[] {
  try {
    return listSessions().flatMap((s) => [s.project?.name, s.project?.savedName]).filter((n): n is string => !!n);
  } catch {
    return [];
  }
}

const detailsOf = (records: SessionLog['records']) => reportDetails({ build: buildId(), browser: browserName(navigator.userAgent), rounding: roundingLine(), records, names: knownCardNames() });

async function readDetails(session: string | undefined): Promise<string> {
  const me = currentSessionId();
  const crashed = lastSessionAssessment()?.crash?.session.id;
  const first = session ?? me ?? crashed;
  let log = first ? await loadSessionLog(first) : null;
  const fine = !log?.records.some((r) => r.level === 'ERROR' || r.level === 'CRITICAL');
  if (!session && fine && crashed && crashed !== first) log = await loadSessionLog(crashed);
  return detailsOf(log?.records ?? []);
}

/** `initialData`: a log that is already read (the level coverage test). */
export function ReportDialog({ opts, onClose, initialData }: { opts: ReportOptions; onClose: () => void; initialData?: SessionLog }) {
  const [what, setWhat] = useState('');
  const [details, setDetails] = useState<string | null>(initialData ? detailsOf(initialData.records) : null);
  const touched = useRef(false);
  useEffect(() => {
    if (initialData) return;
    let gone = false;
    const put = (t: string) => {
      if (!gone && !touched.current) setDetails(t);
    };
    // (no log to read is no reason to have no report)
    readDetails(opts.session).then(put, () => put(detailsOf([])));
    return () => {
      gone = true;
    };
  }, [opts.session, initialData]);

  const open = () => {
    window.open(reportUrl(what, details ?? ''), '_blank', 'noopener');
    toast('The report is open in your browser. Press Create there to send it.', 'ok', 12_000);
    onClose();
  };
  const save = () => downloadText('gluesday-error-report.txt', reportText(what, details ?? ''));

  return (
    <LevelScope id="dialog:report" title="Send error report" level="simple">
      <Dialog
        title="Send error report"
        icon="file"
        onClose={onClose}
        width="min(640px, 94vw)"
        className="dg-report"
        seed="error-report"
        footer={
          <>
            <Button icon="download" onClick={save} disabled={details == null} title="For when you don't have a GitHub account">
              Save as a file
            </Button>
            <span className="pp-spacer" />
            <Button variant="primary" icon="open" onClick={open} disabled={details == null}>
              Open on GitHub
            </Button>
          </>
        }
      >
        <Setting level="simple">
        <Field label="What happened?">
          <TextArea value={what} onChange={setWhat} rows={4} placeholder="What did you do, and what went wrong?" />
        </Field>
        <Field label="This goes along">
          <TextArea
            value={details ?? 'Reading the log…'}
            onChange={(t) => {
              touched.current = true;
              setDetails(t);
            }}
            rows={9}
          />
        </Field>
        </Setting>
        <p className="dg-report-note">
          Anyone can read reports on GitHub. Card names, folders and e-mail addresses are taken out, and you can delete more above. Your card is not sent. The report is sent when you press Create on GitHub (needs an account).
        </p>
      </Dialog>
    </LevelScope>
  );
}
