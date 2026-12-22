/**
 * "A card they can move", under Send to someone (ui/dialogs/ExportDialog.tsx), offered only for a card with a mechanism: one button.
 * The code that draws the pictures is loaded here, when first used.
 */
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { Button, Spinner, StickyNote } from '../../ui/kit';

const fmtBytes = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} kB`);

/** Said in the dialog, under the card; the second one under the button, so that nothing has to be scrolled. */
export const MOVING_ABOUT = 'They open the door, pull the strip or turn the wheel themselves, with a mouse, a finger or the keyboard. You get one web page file that works without internet. It holds pictures of this side of your card, nothing else.';
const MOVING_MAIL = 'Many e-mail programs and phones do not open such a file directly: it may have to be saved first and opened in a web browser. If that is too much to ask, send a picture instead.';

export function SendMoving() {
  const project = useStore((s) => s.project);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ url: string; file: string; size: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(() => setResult(null), [project]);

  const save = async () => {
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const [{ makeMovingCard }, { download }] = await Promise.all([import('./make'), import('../../export/run')]);
      const made = await makeMovingCard(project);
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
      setBusy(false);
    }
  };

  return (
    <div className="mech-send">
      <Button variant="primary" size="lg" icon="download" onClick={() => void save()} disabled={busy}>
        {result ? 'Save it again' : 'Save the moving card'}
      </Button>
      {busy && <Spinner label="Cutting the parts loose…" />}
      {result && (
        <StickyNote seed="moving-done" color="#d9f2c4">
          Saved <b>{result.file}</b> ({fmtBytes(result.size)}) to your downloads.{' '}
          <a href={result.url} download={result.file}>
            Download again
          </a>
        </StickyNote>
      )}
      {error && <p className="pk-dlg-error">Export failed: {error}</p>}
      <p className="pk-dlg-hint">{MOVING_MAIL}</p>
    </div>
  );
}
