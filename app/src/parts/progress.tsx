/** How far "Make a card from a photo" is: a bar with the step it is at (owner, 26 Dec: "add a progress bar if possible"). */
import { useEffect, useRef, useState } from 'react';
import { peelProgress, type PeelProgress } from '../ai/client';

/** A step that goes from one share to the next in about so many seconds. Nobody tells how far within it: it goes by the clock, ever slower. */
export interface Step {
  from: number;
  to: number;
  seconds: number;
  text: string;
}
export const within = (s: Step, seconds: number): number => s.from + (s.to - s.from) * (1 - Math.exp(-seconds / s.seconds));

/** Where the taking apart ends on the bar: the rest is putting the card together. */
export const APART = 0.85;
/** What the helper says about it, as a share of the bar and in words. */
export function apartStep(p: PeelProgress): { share: number; text: string } {
  return { share: APART * p.share, text: p.what === 'layer' ? `Drawing what is behind the pieces: layer ${p.layer} of ${p.of}` : p.what === 'loading' ? 'Starting the picture generator' : 'Taking the photo apart' };
}
export const TOGETHER: Step = { from: APART, to: 0.99, seconds: 4, text: 'Putting the card together' };

function Bar({ share, text }: { share: number; text: string }) {
  // (never back: another way of counting must not take away what was there)
  const most = useRef(0);
  most.current = Math.max(most.current, share);
  const n = Math.round(most.current * 100);
  return (
    <div className="pps-progress">
      <div className="pps-bar" role="progressbar" aria-label={text} aria-valuemin={0} aria-valuemax={100} aria-valuenow={n}>
        <span style={{ width: `${n}%` }} />
      </div>
      <p>{text}…</p>
    </div>
  );
}

export function StepBar({ step }: { step: Step }) {
  const began = useRef({ step, at: performance.now() });
  if (began.current.step !== step) began.current = { step, at: performance.now() };
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(t);
  }, []);
  return <Bar share={within(step, (performance.now() - began.current.at) / 1000)} text={step.text} />;
}

/** While the photo is taken apart: asks the helper. `together`: that is done, and the card is being made. */
export function ApartBar({ together }: { together: boolean }) {
  const [at, setAt] = useState<PeelProgress>({ share: 0, what: '', layer: 0, of: 0 });
  useEffect(() => {
    if (together) return;
    let live = true, asking = false;
    const t = setInterval(() => {
      if (asking) return;
      asking = true;
      peelProgress().then((p) => live && p.what && setAt(p), () => undefined).finally(() => (asking = false));
    }, 300);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [together]);
  return together ? <StepBar step={TOGETHER} /> : <Bar {...apartStep(at)} />;
}
