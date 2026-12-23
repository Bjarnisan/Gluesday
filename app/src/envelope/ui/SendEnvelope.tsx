/**
 * "In an envelope they tear open", under Send to someone (ui/dialogs/ExportDialog.tsx): a name to write on the envelope
 * (or none), what is in the file, and the button that makes it. The rendering code is loaded here, when first used.
 */
import { useEffect, useRef, useState } from 'react';
import { asCut } from '../../model/cardShapes';
import { useStore } from '../../state/store';
import { Button, Field, Spinner, StickyNote, TextArea } from '../../ui/kit';
import './sendEnvelope.css';

const fmtBytes = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} kB`);
/** Said in the dialog, under the card (ui/dialogs/ExportDialog.tsx). */
export const ENVELOPE_ABOUT = 'They tear it open, or crack the seal, and pull your card out. You get one web page file that works without internet; it holds pictures of your card and of the envelope, nothing else.';
export const ENVELOPE_MAIL = 'Many e-mail programs and phones do not open such a file directly: it may have to be saved first and opened in a web browser (a computer works best). If that is too much to ask, send a picture instead.';

/** Many mail services refuse attachments somewhere past this. */
const MAIL_LIMIT = 10e6;

export function SendEnvelope() {
  const project = useStore((s) => s.project);
  const [name, setName] = useState('');
  const [stage, setStage] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; file: string; size: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  const card = useRef<{ of: unknown; bmp: Promise<ImageBitmap> } | null>(null);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  // the envelope as it will look, with the name on it
  useEffect(() => {
    let alive = true;
    setResult(null);
    setError(null);
    const t = setTimeout(async () => {
      try {
        const art = await import('../art');
        if (card.current?.of !== project) card.current = { of: project, bmp: art.cardPictures(asCut(project), true).then((p) => p[0].bmp) };
        const c = await art.frontPicture(project, name, await card.current.bmp);
        const url = URL.createObjectURL(await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 }));
        urls.current.push(url);
        if (alive) setPreview(url);
      } catch {
        if (alive) setPreview('');
      }
    }, name ? 500 : 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [name, project]);

  const save = async () => {
    setError(null);
    setResult(null);
    setStage('Folding the envelope…');
    try {
      const [{ makeEnvelope }, { download }] = await Promise.all([import('../make'), import('../../export/run')]);
      const made = await makeEnvelope(project, name);
      const url = URL.createObjectURL(made.blob);
      urls.current.push(url);
      download(url, made.file);
      setResult({ url, file: made.file, size: made.blob.size });
      useStore.getState().setUi({ status: `Saved ${made.file} (${fmtBytes(made.blob.size)})` });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      useStore.getState().setUi({ status: `Export failed: ${msg}` });
    } finally {
      setStage(null);
    }
  };

  return (
    <div className="env-send">
      <Field label="Name on the envelope (or leave it empty)">
        <TextArea value={name} onChange={(v) => setName(v.slice(0, 90))} rows={2} />
      </Field>
      <div className="env-preview">{preview ? <img src={preview} alt="The envelope" /> : preview === '' ? <span className="pk-dlg-hint">Preview not available</span> : <Spinner label="Folding the envelope…" />}</div>
      <Button variant="primary" size="lg" icon="download" onClick={() => void save()} disabled={!!stage}>
        {result ? 'Save it again' : 'Save the envelope'}
      </Button>
      {stage && <Spinner label={stage} />}
      {result && (
        <StickyNote seed="envelope-done" color="#d9f2c4">
          Saved <b>{result.file}</b> ({fmtBytes(result.size)}) to your downloads.{' '}
          <a href={result.url} download={result.file}>
            Download again
          </a>
          {result.size > MAIL_LIMIT && <span> It is big: an e-mail may refuse it.</span>}
        </StickyNote>
      )}
      {error && <p className="pk-dlg-error">Export failed: {error}</p>}
    </div>
  );
}
