/**
 * Save or send > The card itself: a card file for somebody who has Gluesday too. It is not the owner's own saved card:
 * project/giveCopy.ts lists what goes along. The two lines under the choice say what is in the file and what is not.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { giveLine, giveSummary } from '../../project/giveCopy';
import { fmtBytes } from '../../export/run';
import { Button, Spinner, StickyNote } from '../kit';

export const CARD_FILE_ABOUT = 'For somebody who has Gluesday too: they can open your card and go on working on it. Your own saved card is not changed, and keeps everything.';

export function SendCardFile() {
  const project = useStore((s) => s.project);
  const steps = useStore((s) => s.past.length + s.future.length);
  const [stage, setStage] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; file: string; size: number; trimmed: number; missing: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => setResult(null), [project]);
  const line = useMemo(() => giveLine(giveSummary(project, steps)), [project, steps]);

  const save = async () => {
    setError(null);
    setResult(null);
    setStage('Packing the copy…');
    try {
      const [{ buildGiveCopy }, { download }] = await Promise.all([import('../../project/giveSend'), import('../../export/run')]);
      const made = await buildGiveCopy(project);
      const url = URL.createObjectURL(new Blob([made.bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
      urls.current.push(url);
      download(url, made.fileName);
      setResult({ url, file: made.fileName, size: made.bytes.length, trimmed: made.trimmed, missing: made.missing });
      useStore.getState().setUi({ status: `Saved ${made.fileName} (${fmtBytes(made.bytes.length)})` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      useStore.getState().setUi({ status: `Export failed: ${msg}` });
    } finally {
      setStage(null);
    }
  };

  return (
    <div className="pk-give">
      <p className="pk-give-line" data-give="inside">{line.inside}</p>
      <p className="pk-give-line pk-dlg-hint" data-give="left">{line.left}</p>
      <Button variant="primary" size="lg" icon="download" onClick={() => void save()} disabled={!!stage}>
        {result ? 'Save it again' : 'Save the copy to give'}
      </Button>
      {stage && <Spinner label={stage} />}
      {result && (
        <StickyNote seed="give-done" color="#d9f2c4">
          Saved <b>{result.file}</b> ({fmtBytes(result.size)}) to your downloads.{' '}
          <a href={result.url} download={result.file}>
            Download again
          </a>
          {result.trimmed > 0 && <span> Of {result.trimmed === 1 ? 'one cut-out photo' : `${result.trimmed} cut-out photos`} only the part that shows went along.</span>}
          {result.missing > 0 && <span> {result.missing === 1 ? 'One picture was' : `${result.missing} pictures were`} missing and could not go along.</span>}
        </StickyNote>
      )}
      {error && <p className="pk-dlg-error">Export failed: {error}</p>}
    </div>
  );
}
