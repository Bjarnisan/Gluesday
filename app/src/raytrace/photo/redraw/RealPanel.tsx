/** "Make it more real", under a finished photo. */
import { useEffect, useState } from 'react';
import type { PixelImage } from '../../../engine/renderModes';
import { Button, ChoiceChips, Spinner } from '../../../ui/kit';
import { freeCard } from '../job';
import { canRedraw } from './client';
import { chooseStrength, makeReal, showWhich, stopReal, STRENGTHS, useReal, type Scene, type StrengthId } from './real';

/** "near the top left": where the check found the change. */
function placeOf([x, y]: [number, number]): string {
  const up = y < 0.38 ? 'top' : y > 0.62 ? 'bottom' : '', side = x < 0.38 ? 'left' : x > 0.62 ? 'right' : '';
  const where = [up, side].filter(Boolean).join(' ') || 'middle';
  return `near the ${where} of the picture`;
}

export function RealPanel(props: { picture: PixelImage; scene: Scene; onChange: () => void }) {
  const s = useReal(), [there, setThere] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    void canRedraw().then((ok) => !gone && setThere(ok));
    return () => {
      gone = true;
    };
  }, [props.picture]);
  if (there === null) return null;
  if (!there) return <p className="pk-dlg-hint">"Make it more real" is left out: it needs the helper program with its picture generator (FLUX.2 klein) and a graphics card, and that is not running or not installed here.</p>;
  const has = s.of === props.picture && !!s.result, strength = STRENGTHS.find((x) => x.id === s.strength)!;
  const go = (): void => {
    props.onChange();
    freeCard(); // (the photo renderer lets go of the graphics card first)
    void makeReal(props.picture, props.scene);
  };
  return (
    <div className="photo-real">
      <div className="pk-field-label pk-np-label">Make it more real</div>
      <ChoiceChips<StrengthId> ariaLabel="How much may change?" value={s.strength} onChange={chooseStrength} columns={3} options={STRENGTHS.map((x) => ({ value: x.id, label: x.name, hint: x.about }))} />
      <p className="pk-dlg-hint">{strength.about} A picture generator draws the photo once more and may change small things. Your exact photo is kept.{props.scene.keep ? ' Photos on the card are not redrawn.' : ''}</p>
      {s.busy ? (
        <div role="status">
          <Spinner label={s.doing} />
          <Button size="sm" variant="plain" onClick={stopReal}>
            Stop
          </Button>
        </div>
      ) : (
        <Button onClick={go}>{has ? 'Try again' : 'Make it more real'}</Button>
      )}
      {s.error && s.of === props.picture && (
        <p className="pk-dlg-error" role="alert">
          {s.error}
        </p>
      )}
      {has && s.found && !s.found.same && (
        <p className="pk-dlg-error" role="alert">
          Look closely: something in this one is not as on your card{s.found.at ? `, ${placeOf(s.found.at)}` : ''}. Try again, choose less, or keep the exact photo.
        </p>
      )}
      {has && (
        <ChoiceChips<'exact' | 'real'>
          ariaLabel="Which picture?"
          value={s.show}
          onChange={(v) => {
            props.onChange();
            showWhich(v);
          }}
          columns={2}
          options={[
            { value: 'exact', label: 'Exact photo', hint: 'As the light was followed' },
            { value: 'real', label: 'More real', hint: 'Drawn once more' },
          ]}
        />
      )}
    </div>
  );
}
