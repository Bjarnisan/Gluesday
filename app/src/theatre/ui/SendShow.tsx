/**
 * Save or send > A show: the play as a film file. MP4 with the same encoder as the other films, WebM where the browser cannot.
 * The sound (paper and craft sounds) is only in the file; the program stays quiet. Nothing leaves the computer.
 */
import { failText } from '../../gpu/loss';
import { useEffect, useRef, useState } from 'react';
import { soundSupport, type SoundSupport } from '../../film/support';
import { useStore } from '../../state/store';
import { Button, Toggle } from '../../ui/kit';
import '../../film/ui/sendFilm.css';
import { recordShow } from '../show';
import { CastList } from './CastList';

interface Made {
  url: string;
  file: string;
  ext: string;
  size: number;
  seconds: number;
  sound: boolean;
}

const safeName = (s: string): string => s.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') || 'card';

export default function SendShow() {
  const project = useStore((s) => s.project);
  const [sound, setSound] = useState(true);
  const [support, setSupport] = useState<SoundSupport | null>(null);
  const [who, setWho] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [error, setError] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);
  const heard = sound && support !== 'silent';

  useEffect(() => {
    let gone = false;
    void soundSupport().then((s) => !gone && setSupport(s));
    return () => void (gone = true);
  }, []);
  // a changed card, cast or choice makes the last film out of date
  useEffect(() => {
    job.current?.abort();
    setMade(null);
    setError(null);
  }, [project, sound]);
  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made]);

  const make = async (): Promise<void> => {
    const ctl = new AbortController();
    job.current = ctl;
    setError(null);
    setMade(null);
    setProgress(0);
    try {
      const r = await recordShow(project, project.show, { sound: heard, signal: ctl.signal, onProgress: (p) => job.current === ctl && setProgress(p) });
      if (ctl.signal.aborted) return;
      const url = URL.createObjectURL(new Blob([r.bytes.slice().buffer as ArrayBuffer], { type: r.mime }));
      setMade({ url, file: `${safeName(project.name)} - show.${r.ext}`, ext: r.ext, size: r.bytes.length, seconds: r.seconds, sound: r.sound });
    } catch (e) {
      if (!ctl.signal.aborted) setError(failText('The film could not be made: ', e));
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

  return (
    <section className="film-send" aria-label="A show">
      <h3 className="pk-field-label">A show</h3>
      <p className="pk-dlg-hint">The things on your card act a little play in a toy theatre, about twenty seconds long.</p>
      <Toggle label="Sound" checked={heard} onChange={setSound} disabled={busy || support === 'silent'} hint="Curtain, cardboard footsteps and confetti, in the film only. The program itself stays quiet." />
      {support === 'silent' && <p className="pk-dlg-hint">This browser cannot put sound in a film that phones can play, so the film will be silent. An up to date Edge or Chrome on Windows or a Mac can.</p>}
      {support === 'webm' && heard && <p className="pk-dlg-hint">This browser cannot make an MP4. The film with sound will be a WebM file, which many iPhones will not play.</p>}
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
          {made.sound && <p className="pk-dlg-hint">The preview is muted. Press its speaker button to hear it.</p>}
          <p>
            <a href={made.url} download={made.file}>
              Save {made.file}
            </a>{' '}
            ({made.seconds.toFixed(0)} s, {(made.size / 1e6).toFixed(1)} MB)
          </p>
          {made.ext === 'webm' && <p className="pk-dlg-hint">This browser could not make an MP4. Some phones and message apps will not play a WebM file.</p>}
        </div>
      )}
      {error && <p className="pk-dlg-error">{error}</p>}
      <details className="film-steps" onToggle={(e) => setWho(e.currentTarget.open)}>
        <summary>Who plays</summary>
        {who && <CastList disabled={busy} />}
      </details>
    </section>
  );
}
