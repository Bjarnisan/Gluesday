/**
 * Colour-temperature slider: the kit Slider on a log-kelvin track painted with the blackbody colours
 * (mixed toward paper white so it reads on every theme), plus a ruler of named stops in two
 * staggered rows (Candle, Tungsten, ... Shade) that set the value when clicked. The value is
 * announced as "2800 kelvin, tungsten" (aria-valuetext), never by colour alone.
 */
import { memo } from 'react';
import { Slider } from '../../kit';
import { KELVIN_STOPS, K_MAX, K_MIN } from '../../../model/sceneData';
import { kelvinToRgb } from '../../../model/scene';

const PAPER: [number, number, number] = [244 / 255, 239 / 255, 226 / 255];

export const kelvinToTrack = (k: number, min = K_MIN, max = K_MAX) => Math.min(1, Math.max(0, Math.log(k / min) / Math.log(max / min)));
export const trackToKelvin = (t: number, min = K_MIN, max = K_MAX) => min * Math.pow(max / min, Math.min(1, Math.max(0, t)));

/** CSS colour of a light of `k` kelvin, mixed `toPaper` toward paper white (UI only). */
export function kelvinCss(k: number, toPaper = 0.22): string {
  const c = kelvinToRgb(k).map((v, i) => Math.round((v * (1 - toPaper) + PAPER[i] * toPaper) * 255));
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

function trackCss(min: number, max: number): string {
  const stops = Array.from({ length: 13 }, (_, i) => `${kelvinCss(trackToKelvin(i / 12, min, max))} ${((i / 12) * 100).toFixed(1)}%`);
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/** The named stop within ~8 % of `k` (log), if any. */
export function kelvinStop(k: number): string | undefined {
  return KELVIN_STOPS.find((s) => Math.abs(Math.log(k / s.kelvin)) < 0.08)?.label;
}

export const kelvinText = (k: number) => {
  const s = kelvinStop(k);
  return `${Math.round(k / 50) * 50} K${s ? ` · ${s.toLowerCase()}` : ''}`;
};

export const KelvinSlider = memo(function KelvinSlider(p: { label: string; kelvin: number; onChange: (k: number) => void; min?: number; max?: number; hint?: string; disabled?: boolean }) {
  const min = p.min ?? K_MIN;
  const max = p.max ?? K_MAX;
  const stops = KELVIN_STOPS.filter((s) => s.kelvin >= min && s.kelvin <= max);
  const active = kelvinStop(p.kelvin);
  return (
    <div className="sc-kelvin" style={{ ['--k-track' as string]: trackCss(min, max) } as React.CSSProperties}>
      <Slider
        label={p.label}
        fx="kelvin"
        hint={p.hint}
        value={kelvinToTrack(p.kelvin, min, max)}
        min={0}
        max={1}
        step={0.002}
        disabled={p.disabled}
        format={() => kelvinText(p.kelvin)}
        valueText={() => `${Math.round(p.kelvin / 50) * 50} kelvin${active ? `, ${active.toLowerCase()}` : ''}`}
        onChange={(t) => p.onChange(Math.round(trackToKelvin(t, min, max) / 10) * 10)}
      />
      <div className="sc-kelvin-ruler" aria-label={`${p.label}: named colours`} role="group">
        {stops.map((s, i) => {
          const t = kelvinToTrack(s.kelvin, min, max);
          return (
            <button
              key={s.label}
              type="button"
              disabled={p.disabled}
              className={`sc-kelvin-stop ${i % 2 ? 'is-b' : 'is-a'} ${active === s.label ? 'is-active' : ''} ${t < 0.1 ? 'is-start' : t > 0.9 ? 'is-end' : ''}`}
              style={{ ['--t' as string]: t } as React.CSSProperties}
              title={`${s.label}: ${s.kelvin} K`}
              aria-pressed={active === s.label}
              onClick={() => p.onChange(s.kelvin)}
            >
              {s.label}
            </button>
          );
        })}
      </div>
    </div>
  );
});
