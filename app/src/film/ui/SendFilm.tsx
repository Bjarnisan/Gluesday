/**
 * The films in the Export dialog under "Send to someone": a film of making the card, or a music box that plays it. Reads the
 * card and its undo history from the store, shows progress, can be cancelled, previews the film and saves it. Sound is only
 * ever in the film file (the preview starts muted): the program itself stays quiet. Nothing leaves the computer. Deleted
 * pieces stay out unless the person turns them on.
 */
import { failText } from '../../gpu/loss';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { groupIndex } from '../../model/groups';
import { Button, ChoiceChips, Toggle } from '../../ui/kit';
import { filmScript, filmSeconds } from '../plan';
import { soundSupport, type SoundSupport } from '../support';
import './sendFilm.css';

interface Made {
  url: string;
  file: string;
  ext: string;
  size: number;
  seconds: number;
  sound: boolean;
}

export type FilmKind = 'making' | 'box' | 'candle';

const TITLE: Record<FilmKind, string> = { making: 'A film of making it', box: 'A music box', candle: 'The candle burning' };
const ABOUT: Record<FilmKind, string> = {
  making: 'A short stop-motion film of your card being cut, glued and pressed down.',
  box: 'Your card becomes a music box. Its outlines are punched into a paper strip as a tune, and the comb and crank are fitted where the card has most room. A careful maker plays it right; a young one hits some wrong notes.',
  candle: 'Your card in the dark with the candle flickering behind it. It has no beginning and no end, so it can play over and over. It is silent.',
};
const PINS_ABOUT = 'Your card by day, then the candle is lit behind it and your pin holes light up. It is silent.';
const FILE: Record<FilmKind, string> = { making: 'making of', box: 'music box', candle: 'candle' };

const safeName = (s: string): string => s.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ') || 'card';

export function SendFilm({ kind }: { kind: FilmKind }) {
  const project = useStore((s) => s.project);
  const past = useStore((s) => s.past);
  const history = useMemo(() => [...past.map((e) => e.project), project], [past, project]);
  const [sound, setSound] = useState(true);
  const [support, setSupport] = useState<SoundSupport | null>(null);
  const [mistakes, setMistakes] = useState(false);
  // the music box: the side picked here, and the one the program would pick
  const [from, setFrom] = useState<'left' | 'right' | null>(null);
  const [own, setOwn] = useState<'left' | 'right' | 'bottom' | null>(null);
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const [progress, setProgress] = useState<number | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [error, setError] = useState<string | null>(null);
  const job = useRef<AbortController | null>(null);

  const items = useMemo(() => filmScript(history, { mistakes }).items, [history, mistakes]);
  const length = useMemo(() => Math.round(filmSeconds(filmScript(history, { mistakes, leftOut }))), [history, mistakes, leftOut]);
  const shown = items.filter((i) => !leftOut.has(i.key)).length;
  const heard = sound && support !== 'silent';

  useEffect(() => {
    let gone = false;
    void soundSupport().then((s) => !gone && setSupport(s));
    return () => void (gone = true);
  }, []);
  // a changed card or choice makes the last film out of date (and it may show what was just left out)
  useEffect(() => {
    job.current?.abort();
    setMade(null);
    setError(null);
  }, [history, mistakes, leftOut, kind, sound, from]);
  useEffect(() => {
    if (kind !== 'box') return;
    const ctl = new AbortController();
    setOwn(null);
    void import('../../musicbox/film')
      .then((m) => m.pickSide(project, ctl.signal))
      .then((side) => !ctl.signal.aborted && setOwn(side))
      .catch(() => {}); // (nothing is shown as picked; making the film says what is wrong)
    return () => ctl.abort();
  }, [kind, project]);
  useEffect(() => () => job.current?.abort(), []);
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made]);

  const make = async (): Promise<void> => {
    const ctl = new AbortController();
    job.current = ctl;
    setError(null);
    setMade(null);
    setProgress(0);
    try {
      const shared = { sound: heard, signal: ctl.signal, onProgress: (p: number) => job.current === ctl && setProgress(p) };
      const r = kind === 'candle' ? { ...(await (await import('../../candle/film')).flameFilm(project, shared)), sound: false } : kind === 'box' ? await (await import('../../musicbox/film')).makeMusicBox({ project, from: from ?? undefined, ...shared }) : await (await import('../film')).makeFilm({ history, mistakes, leftOut, ...shared });
      if (ctl.signal.aborted) return;
      const url = URL.createObjectURL(new Blob([r.bytes.slice().buffer as ArrayBuffer], { type: r.mime }));
      setMade({ url, file: `${safeName(project.name)} - ${FILE[kind]}.${r.ext}`, ext: r.ext, size: r.bytes.length, seconds: r.seconds, sound: r.sound });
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
  const flip = (key: string): void => {
    const next = new Set(leftOut);
    if (!next.delete(key)) next.add(key);
    setLeftOut(next);
  };

  return (
    <section className="film-send" aria-label={kind === 'box' ? 'A music box film' : TITLE[kind]}>
      <h3 className="pk-field-label">{TITLE[kind]}</h3>
      <p className="pk-dlg-hint">{kind === 'candle' && project.layers.some((l) => l.kind === 'craft' && l.craft === 'pins' && groupIndex(project).visible(l)) ? PINS_ABOUT : ABOUT[kind]}</p>
      {kind !== 'candle' && (
      <>
      <Toggle label="Sound" checked={heard} onChange={setSound} disabled={busy || support === 'silent'} hint={kind === 'making' ? 'Scissors, tearing, glue and the rest, in the film only. The program itself stays quiet.' : 'The tune, in the film only. The program itself stays quiet.'} />
      {support === 'silent' && <p className="pk-dlg-hint">This browser cannot put sound in a film that phones can play, so the film will be silent. An up to date Edge or Chrome on Windows or a Mac can.</p>}
      {support === 'webm' && heard && <p className="pk-dlg-hint">This browser cannot make an MP4. The film with sound will be a WebM file, which many iPhones will not play.</p>}
      </>
      )}
      {kind === 'box' && (
        <>
          <div className="pk-field-label">The music comes from</div>
          {!from && own === 'bottom' && <p className="pk-dlg-hint">On this card it comes up from below, where there is most room. Pick a side to change that.</p>}
          <ChoiceChips<'left' | 'right' | ''>
            ariaLabel="The music comes from"
            value={from ?? (own === 'left' || own === 'right' ? own : '')}
            onChange={(v) => !busy && v && setFrom(v)}
            columns={2}
            options={[{ value: 'left', label: 'Left' }, { value: 'right', label: 'Right' }]}
          />
        </>
      )}
      {kind === 'making' && (
        <>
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
        </>
      )}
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
    </section>
  );
}
