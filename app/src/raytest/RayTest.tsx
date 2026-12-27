/**
 * The speed test for ray tracing (Help, or `?raytest=1`): draws three cards the old way and the new way and says how fast each was, in a
 * text to copy. It is a page of its own, so that no open card is drawn meanwhile. Nothing is sent anywhere.
 */
import { useEffect, useRef, useState } from 'react';
import { browserName, buildId } from '../diag/buildInfo';
import type { Quality } from '../raytrace/quality';
import { Button, TextArea } from '../ui/kit';
import { ThemeProvider } from '../ui/theme/ThemeProvider';
import { givenFor, testCards, type Given } from './cards';
import { measure, tracers, type Measured } from './measure';
import './raytest.css';
import { lineText, LIMITS, reportOf, VIEW, type Chip, type Line, type Told } from './words';

async function chipOf(): Promise<Chip> {
  const a = await navigator.gpu?.requestAdapter();
  if (!a) return { name: '', features: [], limits: {} };
  const { vendor, architecture, device, description } = a.info;
  return { name: [vendor, architecture, device, description].filter(Boolean).join(' '), features: [...a.features], limits: Object.fromEntries((Object.keys(LIMITS) as (keyof typeof LIMITS)[]).map((n) => [n, a.limits[n]])) };
}

interface Shown extends Line {
  picture: Measured;
}

function Picture({ of }: { of: Measured }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => ref.current?.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(of.pixels), of.width, of.height), 0, 0), [of]);
  return <canvas ref={ref} width={of.width} height={of.height} aria-hidden />;
}

export default function RayTest() {
  const [doing, setDoing] = useState<string | null>(null);
  const [shown, setShown] = useState<Shown[]>([]);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const stop = useRef(false);
  useEffect(() => {
    document.title = 'Ray tracing speed test';
    return () => void (stop.current = true);
  }, []);

  const run = async (): Promise<void> => {
    stop.current = false;
    setShown([]);
    setText(null);
    setError(null);
    setCopied(false);
    const lines: Line[] = [], told: Told = { build: buildId(), browser: browserName(navigator.userAgent), chip: await chipOf(), start: {}, lines };
    const stopped = (): boolean => stop.current;
    try {
      setDoing('Cutting paper…');
      const cards = await testCards();
      for (const view of ['live', 'photo'] as Quality[]) {
        const given: Given[] = [];
        for (const c of cards.filter((c) => view === 'live' || !c.slow)) {
          if (stopped()) break;
          setDoing(`Making: ${c.name}, ${VIEW[view]}…`);
          given.push(await givenFor(c.project, view));
        }
        if (stopped()) break;
        setDoing('The graphics chip is getting ready. This can take a minute…');
        const { by, startMs } = await tracers(view, new Set(given.flatMap((g) => [...g.needs])));
        told.start[view] = startMs;
        try {
          for (const [i, g] of given.entries()) {
            if (stopped()) break;
            setDoing(`Measuring: ${cards[i].name}, ${VIEW[view]}…`);
            const picture = await measure(by, g, stopped);
            if (!picture) break;
            const line: Line = { card: cards[i].name, view, speed: picture.speed, apart: picture.apart };
            lines.push(line);
            setShown((l) => [...l, { ...line, picture }]);
          }
        } finally {
          Object.values(by).forEach((t) => t.dispose());
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
    setText(reportOf(told));
    setDoing(null);
  };
  const copy = (): void => void navigator.clipboard.writeText(text ?? '').then(() => setCopied(true), () => setError('Select the text and press Ctrl+C.'));

  return (
    <ThemeProvider>
      <main className="rt-page">
        <h1>Ray tracing speed test</h1>
        <p>Draws three cards and measures how fast your graphics chip is. It takes about three minutes. Close other programs and keep this page in front.</p>
        <div className="rt-row">
          {doing === null ? <Button variant="primary" onClick={() => void run()}>{text === null ? 'Start' : 'Test again'}</Button> : <Button onClick={() => void (stop.current = true)}>Stop</Button>}
          <span role="status">{doing}</span>
        </div>
        {error && <p className="rt-error" role="alert">{error}</p>}
        <ul className="rt-lines">
          {shown.map((l) => (
            <li key={`${l.card} ${l.view}`}>
              <Picture of={l.picture} />
              <span>{lineText(l)}</span>
            </li>
          ))}
        </ul>
        {text !== null && (
          <>
            <TextArea value={text} onChange={setText} rows={18} />
            <div className="rt-row">
              <Button onClick={copy}>Copy the text</Button>
              <span role="status">{copied ? 'Copied' : 'Nothing is sent. The text is yours to paste.'}</span>
            </div>
          </>
        )}
      </main>
    </ThemeProvider>
  );
}
