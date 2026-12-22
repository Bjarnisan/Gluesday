/** "The candle burning": the Export dialog's film of the lit card, under "Send to someone". Nothing leaves the computer. */
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { Button } from '../kit';
import '../../film/ui/sendFilm.css';

const fileName = (s: string): string => s.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') || 'card';

export function CandleFilm() {
  const project = useStore((s) => s.project);
  const [progress, setProgress] = useState<number | null>(null);
  const [made, setMade] = useState<{ url: string; file: string; ext: string; size: number; seconds: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made]);

  const make = async (): Promise<void> => {
    const ctl = new AbortController();
    job.current = ctl;
    setError(null);
    setMade(null);
    setProgress(0);
    try {
      const { flameFilm } = await import('../../candle/film');
      const r = await flameFilm(project, { signal: ctl.signal, onProgress: (p) => !ctl.signal.aborted && setProgress(p) });
      if (ctl.signal.aborted) return;
      setMade({ url: URL.createObjectURL(new Blob([r.bytes.slice().buffer as ArrayBuffer], { type: r.mime })), file: `${fileName(project.name)} - candle.${r.ext}`, ext: r.ext, size: r.bytes.length, seconds: r.seconds });
    } catch (e) {
      if (!ctl.signal.aborted) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (job.current === ctl) setProgress(null);
    }
  };

  return (
    <section className="film-send" aria-label="A film of the candle">
      <h3 className="pk-field-label">The candle burning</h3>
      <p className="pk-dlg-hint">Your card in the dark with the candle flickering behind it. It has no beginning and no end, so it can play over and over.</p>
      <div className="film-row">
        {progress !== null ? (
          <>
            <progress max={1} value={progress} aria-label="Making the film" />
            <span role="status">{Math.round(progress * 100)}%</span>
            <Button variant="plain" onClick={() => job.current?.abort()}>Cancel the film</Button>
          </>
        ) : (
          <Button variant="primary" onClick={() => void make()}>{made ? 'Make it again' : 'Make the film'}</Button>
        )}
      </div>
      {made && (
        <div className="film-result">
          <video src={made.url} controls autoPlay loop muted playsInline aria-label="Preview of the film" />
          <p>
            <a href={made.url} download={made.file}>Save {made.file}</a> ({made.seconds.toFixed(0)} s, {(made.size / 1e6).toFixed(1)} MB)
          </p>
          {made.ext === 'webm' && <p className="pk-dlg-hint">This browser could not make an MP4. Some phones and message apps will not play a WebM file.</p>}
        </div>
      )}
      {error && <p className="pk-dlg-error">The film could not be made: {error}</p>}
    </section>
  );
}
