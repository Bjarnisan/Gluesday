/**
 * A tiny "card on the table under the light" picture of a scene, drawn from its data with CSS only
 * (no GL): the room's colours behind, the table, a cream card lit from the main light's side in its
 * colour (and the mood's warmth), its shadow falling the other way, and a glowing dot on the rim for
 * every extra light (tree lights as a little string of coloured bulbs). Scanner = dark lid + lamp bar.
 */
import { memo } from 'react';
import type { FairyPalette, Lighting, SurfaceKind } from '../../../model/types';
import { environmentMeta } from '../../../model/sceneData';
import { kelvinToRgb, resolveRig } from '../../../model/scene';

const PAPER: [number, number, number] = [0.957, 0.937, 0.886];

const TABLES: Partial<Record<SurfaceKind, string>> = {
  wood: 'repeating-linear-gradient(176deg, #8a5a34 0 3px, #9b6a40 3px 7px, #7d5030 7px 9px)',
  'dark-wood': 'repeating-linear-gradient(176deg, #3f271b 0 4px, #4d3123 4px 9px, #38221a 9px 12px)',
  'grey-paper': 'linear-gradient(180deg, #a3a19c, #8d8b87)',
  linen: 'repeating-linear-gradient(90deg, rgba(0,0,0,.05) 0 1px, transparent 1px 3px), repeating-linear-gradient(0deg, rgba(0,0,0,.05) 0 1px, transparent 1px 3px), #d9cfbd',
  'cutting-mat': 'repeating-linear-gradient(90deg, rgba(255,255,255,.18) 0 1px, transparent 1px 8px), #2f6b4a',
  'kraft-desk': '#b48a5a',
  felt: '#7a2a2a',
};

const FAIRY: Record<FairyPalette, string[]> = {
  warm: ['#ffd27a', '#ffc35c', '#ffe0a0', '#ffcf70'],
  multi: ['#ff4d4d', '#ffd24d', '#4dd27a', '#5aa0ff'],
  cool: ['#e8f2ff', '#d6e8ff', '#f2f8ff', '#dcecff'],
};

const css = (c: number[]) => `rgb(${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)).join(', ')})`;

export const SceneSwatch = memo(function SceneSwatch(p: { lighting: Lighting; mode?: 'clean' | 'scan' | 'photo'; surface?: SurfaceKind; tilt?: number }) {
  const l = p.lighting;
  const r = resolveRig(l);
  const env = environmentMeta(r.environmentId);
  const scanner = r.environmentId === 'scanner' || p.mode === 'scan';
  const az = (l.azimuthDeg * Math.PI) / 180;
  const el = (Math.min(90, Math.max(5, l.elevationDeg)) * Math.PI) / 180;
  const ux = Math.cos(az);
  const uy = -Math.sin(az);
  const kc = kelvinToRgb(r.key.kelvin);
  const g = r.grade;
  const grade = (c: number[]) => [c[0] * (1 + 0.08 * g), c[1] * (1 + 0.01 * g), c[2] * (1 - 0.14 * g)];
  const lit = grade(PAPER.map((v, i) => v * 0.65 + kc[i] * 0.35 * Math.min(1.15, l.intensity)));
  const shadeK = 0.55 + 0.35 * l.ambient;
  const shade = grade(PAPER.map((v, i) => (v * 0.7 + kc[i] * 0.3) * shadeK));
  const off = 6 * Math.cos(el);
  const blur = 2 + 6 * l.softness;
  const table = p.surface ? TABLES[p.surface] : undefined;
  const glow = css(kc.map((v) => v * 0.9 + 0.1));
  return (
    <span
      className={`sc-swatch ${scanner ? 'is-scan' : ''}`}
      aria-hidden
      style={{
        ['--tilt' as string]: `${p.tilt ?? 0}deg`,
        background: scanner
          ? 'linear-gradient(180deg, #1b1b1d 0 30%, #e8f0ff 30% 38%, #2a2a2c 38%)'
          : `radial-gradient(circle at ${50 + ux * 46}% ${50 + uy * 60}%, ${glow} 0, transparent 46%), ${table ? `linear-gradient(180deg, ${env.swatch[0]} 0 44%, transparent 44%), ${table}` : `linear-gradient(180deg, ${env.swatch[0]}, ${env.swatch[1]})`}`,
      } as React.CSSProperties}
    >
      <span
        className="sc-swatch-card"
        style={{
          background: scanner ? css(PAPER) : `radial-gradient(circle at ${50 + ux * 55}% ${50 + uy * 55}%, ${css(lit)} 0, ${css(shade)} 95%)`,
          boxShadow: p.mode === 'clean' ? '0 0 0 0.5px rgba(0,0,0,.25)' : `${(-ux * off).toFixed(1)}px ${(-uy * off).toFixed(1)}px ${blur.toFixed(1)}px rgba(0,0,0,${scanner ? 0.25 : 0.5})`,
        }}
      />
      {!scanner &&
        r.fills
          .filter((f) => f.on)
          .map((f) => {
            const a = (f.azimuthDeg * Math.PI) / 180;
            const x = 50 + Math.cos(a) * 40;
            const y = 50 - Math.sin(a) * 34;
            if (f.kind === 'fairy') {
              return FAIRY[r.fairyPalette].map((c, i) => (
                <span key={`${f.id}-${i}`} className="sc-swatch-bulb" style={{ left: `calc(${x}% + ${(i - 1.5) * 5}px)`, top: `calc(${y}% + ${(i % 2) * 3 - 1}px)`, background: c, boxShadow: `0 0 4px 1px ${c}` }} />
              ));
            }
            const c = css(kelvinToRgb(f.kelvin));
            return <span key={f.id} className="sc-swatch-dot" style={{ left: `${x}%`, top: `${y}%`, background: c, boxShadow: `0 0 ${4 + 6 * f.intensity}px ${1 + 2 * f.intensity}px ${c}` }} />;
          })}
    </span>
  );
});
