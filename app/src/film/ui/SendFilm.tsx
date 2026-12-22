/**
 * "A film of making it": the one piece the Export dialog places under "Send to someone". Self-contained: it reads the card
 * and its undo history from the store, lets the person leave steps out, shows progress, can be cancelled, previews the film
 * and saves it. Nothing leaves the computer. Deleted pieces stay out unless the person turns them on.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { Button, Toggle } from '../../ui/kit';
import { filmScript, filmSeconds } from '../plan';
import './sendFilm.css';

interface Made {
  url: string;
  file: string;
  ext: string;
  size: number;
  seconds: number;
}

const safeName = (s: string): string => s.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') || 'card';

export function SendFilm() {
  const project = useStore((s) => s.project);
  const past = useStore((s) => s.past);
  const history = useMemo(() => [...past.map((e) => e.project), project], [past, project]);
  const [mistakes, setMistakes] = useState(false);
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const [progress, setProgress] = useState<number | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [error, setError] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);

  const items = useMemo(() => filmScript(history, { mistakes }).items, [history, mistakes]);
  const length = useMemo(() => Math.round(filmSeconds(filmScript(history, { mistakes, leftOut }))), [history, mistakes, leftOut]);
  const shown = items.filter((i) => !leftOut.has(i.key)).length;

  // a changed card or choice makes the last film out of date (and it may show what was just left out)
  useEffect(() => {
    job.current?.abort();
    setMade(null);
    setError(null);
  }, [history, mistakes, leftOut]);
  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made]);

  const make = async (): Promise<void> => {
    const ctl = new AbortController();
    job.current = ctl;
    setError(null);
    setMade(null);
    setProgress(0);
    try {
      const { makeFilm } = await import('../film');
      const r = await makeFilm({ history, mistakes, leftOut, signal: ctl.signal, onProgress: (p) => job.current === ctl && setProgress(p) });
      if (ctl.signal.aborted) return;
      const url = URL.createObjectURL(new Blob([r.bytes.slice().buffer as ArrayBuffer], { type: r.mime }));
      setMade({ url, file: `${safeName(project.name)} - making of.${r.ext}`, ext: r.ext, size: r.bytes.length, seconds: r.seconds });
    } catch (e) {
      if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (job.current === ctl) {
        job.current = null;
        setProgress(null);
      }
    }
  };

  const busy = progress !== null;
  // "Make the film" and "Cancel the film" replace each other: hand the focus on, or a keyboard drops out of the dialog
  const row = useRef<HTMLDivElement>(null);
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current === busy) return;
    wasBusy.current = busy;
    if (!document.activeElement || document.activeElement === document.body) row.current?.querySelector('button')?.focus();
  }, [busy]);
  const flip = (key: string): void => {
    const next = new Set(leftOut);
    if (!next.delete(key)) next.add(key);
    setLeftOut(next);
  };

  return (
    <section className="film-send" aria-label="A film of making it">
      <h3 className="pk-field-label">A film of making it</h3>
      <p className="pk-dlg-hint">A short stop-motion film of your card being cut, glued and pressed down, to send along with it.</p>
      <Toggle label="Show my mistakes" checked={mistakes} onChange={setMistakes} hint="Pieces you deleted are peeled off on film. Check the list first: a deleted photo would be seen." disabled={busy} />
      <details className="film-steps">
        <summary>
          What is in the film ({shown} of {items.length})
        </summary>
        {items.length === 0 && <p className="pk-dlg-hint">Nothing to show yet: the film is made from the steps you can undo.</p>}
        <ul>
          {items.map((i) => (
            <li key={i.key} className={i.mistake ? 'film-mistake' : undefined}>
              <Toggle label={i.label} checked={!leftOut.has(i.key)} onChange={() => flip(i.key)} disabled={busy} />
            </li>
          ))}
        </ul>
        <p className="pk-dlg-hint">A piece that is on the card but unticked is simply there from the start.</p>
      </details>
      {items.length > 0 && <p className="pk-dlg-hint">The film will be about {length} seconds long: as long as the card needs, up to 40.</p>}
      {busy ? (
        <div className="film-row" ref={row}>
          <progress max={1} value={progress} aria-label="Making the film" />
          <span role="status">{Math.round(progress * 100)}%</span>
          <Button variant="plain" onClick={() => job.current?.abort()}>
            Cancel the film
          </Button>
        </div>
      ) : (
        <div className="film-row" ref={row}>
          <Button variant="primary" onClick={() => void make()}>
            {made ? 'Make it again' : 'Make the film'}
          </Button>
        </div>
      )}
      {made && (
        <div className="film-result">
          <video src={made.url} controls autoPlay loop muted playsInline aria-label="Preview of the film" />
          <p>
            <a href={made.url} download={made.file}>
              Save {made.file}
            </a>{' '}
            ({made.seconds.toFixed(0)} s, {(made.size / 1e6).toFixed(1)} MB)
          </p>
          {made.ext === 'webm' && <p className="pk-dlg-hint">This browser could not make an MP4. Some phones and message apps will not play a WebM file.</p>}
        </div>
      )}
      {error && <p className="pk-dlg-error">The film could not be made: {error}</p>}
    </section>
  );
}
