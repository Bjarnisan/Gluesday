/**
 * Save or send > The card itself: a card file for somebody who has Gluesday too. It is not the owner's own saved card:
 * project/giveCopy.ts lists what goes along. The two lines under the choice say what is in the file and what is not.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { giveChoices, giveLine, giveSummary, type GiveOptions } from '../../project/giveCopy';
import { fmtBytes } from '../../export/run';
import { Button, Spinner, StickyNote, Toggle } from '../kit';

export const CARD_FILE_ABOUT = 'For somebody who has Gluesday too: they can open your card and go on working on it. Your own saved card is not changed, and keeps everything.';

export function SendCardFile() {
  const project = useStore((s) => s.project);
  const steps = useStore((s) => s.past.length + s.future.length);
  const [stage, setStage] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; file: string; size: number; trimmed: number; missing: number; redrawn: number; leftOut: number } | null>(null);
  // what cannot be seen on the card goes along only when the person ticks it
  const [take, setTake] = useState<GiveOptions>({});
  const [error, setError] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => setResult(null), [project, take]);
  const summary = useMemo(() => giveSummary(project, steps, take), [project, steps, take]);
  const line = giveLine(summary);
  const choices = giveChoices(summary);

  // on a small screen the note about what was saved lies below the fold: bring it into view
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (result) done.current?.scrollIntoView?.({ block: 'nearest' });
  }, [result]);

  const save = async () => {
    setError(null);
    setResult(null);
    setStage('Packing the copy…');
    try {
      const [{ buildGiveCopy }, { download }] = await Promise.all([import('../../project/giveSend'), import('../../export/run')]);
      const made = await buildGiveCopy(project, take);
      const url = URL.createObjectURL(new Blob([made.bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' }));
      urls.current.push(url);
      download(url, made.fileName);
      setResult({ url, file: made.fileName, size: made.bytes.length, trimmed: made.trimmed, missing: made.missing, redrawn: made.redrawn, leftOut: made.leftOut });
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
      {choices.length > 0 && (
        <div className="pk-give-take" data-give="take">
          <p className="pk-give-line">Your card has things that nobody sees on it. They stay with you, unless you tick them:</p>
          {choices.map((c) => (
            <Toggle key={c.key} label={c.label} checked={!!take[c.key]} onChange={(v) => setTake((t) => ({ ...t, [c.key]: v }))} disabled={!!stage} />
          ))}
        </div>
      )}
      <Button variant="primary" size="lg" icon="download" onClick={() => void save()} disabled={!!stage}>
        {result ? 'Save it again' : 'Save the copy to give'}
      </Button>
      {stage && <Spinner label={stage} />}
      {result && (
        <div ref={done} className="pk-give-done">
        <StickyNote seed="give-done" color="#d9f2c4">
          Saved <b>{result.file}</b> ({fmtBytes(result.size)}) to your downloads.{' '}
          <a href={result.url} download={result.file}>
            Download again
          </a>
          {result.trimmed > 0 && <span> Of {result.trimmed === 1 ? 'one cut-out photo' : `${result.trimmed} cut-out photos`} only the part that shows went along.</span>}
          {result.redrawn > 0 && <span> {result.redrawn === 1 ? 'One picture was' : `${result.redrawn} pictures were`} stored anew for the copy, so that the notes in the file stay behind.</span>}
          {result.leftOut > 0 && (
            <span data-give="left-out">
              {' '}
              {result.leftOut === 1 ? 'One picture or sound' : `${result.leftOut} pictures or sounds`} could not be freed of the notes in the file and did not go along. Your own card still has {result.leftOut === 1 ? 'it' : 'them'}.
            </span>
          )}
          {result.missing > 0 && <span> {result.missing === 1 ? 'One picture was' : `${result.missing} pictures were`} missing and could not go along.</span>}
        </StickyNote>
        </div>
      )}
      {error && <p className="pk-dlg-error">Export failed: {error}</p>}
    </div>
  );
}
