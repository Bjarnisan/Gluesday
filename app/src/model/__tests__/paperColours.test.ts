/**
 * The default and suggested paper colours stay inside what dyed paper can be (docs/research/REAL_COLOURS.md): a
 * saturation limit by hue, black paper no blacker than L* 16, nothing whiter than the white the owner chose.
 * The limits are estimates from a few photos; an exception is allowed only with its reason written here.
 */
import { describe, expect, it } from 'vitest';
import { CHRISTMAS_SWATCHES } from '../../ui/kit';
import { LETTER_PRESETS } from '../../ui/panels/letterColorOps';
import { FONTS } from '../../fonts/registry';
import { TISSUES } from '../candle';
import { STOCK } from '../occasions';
import { PAPER } from '../paperColours';
import { PAPER_TYPES } from '../papers';
import { STYLES } from '../styles';

function lab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/**
 * Largest C* of fresh matte dyed paper by hue (real-colours.json, chroma_limit_fresh_matte_card). Red is raised from the
 * study's 65 to 78: red school paper measured C* 77 at h 27, and red is among the strongest colours paper can have.
 */
const LIMIT: [number, number][] = [[0, 62], [22, 75], [28, 78], [40, 72], [50, 70], [70, 80], [90, 80], [110, 62], [140, 48], [170, 42], [220, 40], [270, 46], [300, 46], [330, 42], [360, 62]];
const maxChroma = (h: number): number => {
  const i = LIMIT.findIndex(([at]) => at >= h);
  if (i <= 0) return LIMIT[0][1];
  const [[h0, c0], [h1, c1]] = [LIMIT[i - 1], LIMIT[i]];
  return c0 + ((c1 - c0) * (h - h0)) / (h1 - h0);
};
/** The curve is an estimate: this much over it is not an impossible paper. */
const SLACK = 4;

/** Colours that may be outside the limits, each with why. */
const EXCEPTIONS: Record<string, string> = {
  // the lime of the children's palette: the limit dips steeply between yellow and green, and a greyer lime read as dusty
  [PAPER.lime]: 'bright lime paper; deeper was preferred to greyer',
  '#d3551d': 'orange is nearly right in the study and vivid in real construction paper: not dulled',
  '#e07b00': 'orange, as above',
};

const all = new Map<string, string>();
const add = (where: string, colours: readonly (string | null | undefined)[]) => {
  for (const c of colours) if (c && /^#[0-9a-f]{6}$/i.test(c) && !all.has(c.toLowerCase())) all.set(c.toLowerCase(), where);
};
add('PAPER', Object.values(PAPER));
add('occasion stock', Object.values(STOCK));
add('suggested swatches', CHRISTMAS_SWATCHES);
for (const s of STYLES) add(`style ${s.id}`, [...s.palette, s.background.color, s.background.paper?.tint]);
for (const t of PAPER_TYPES) add(`paper ${t.name}`, [t.baseColor, t.coreColor, t.backColor]);
for (const p of LETTER_PRESETS) add(`letter preset ${p.name}`, p.colors);
for (const f of FONTS) add(`lettering ${f.id}`, f.palette);
add('candle tissue', TISSUES);

describe('paper colours are colours of paper', () => {
  it('are no more saturated than dyed card can be', () => {
    const over = [...all].filter(([hex]) => !EXCEPTIONS[hex]).flatMap(([hex, where]) => {
      const [, a, b] = lab(hex);
      const C = Math.hypot(a, b), h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
      return C > maxChroma(h) + SLACK ? [`${hex} (${where}): C* ${C.toFixed(0)} at h ${h.toFixed(0)}, limit ${maxChroma(h).toFixed(0)}`] : [];
    });
    expect(over).toEqual([]);
  });

  it('have no black blacker than black paper', () => {
    const under = [...all].filter(([hex]) => lab(hex)[0] < 15.5).map(([hex, where]) => `${hex} (${where}): L* ${lab(hex)[0].toFixed(0)}`);
    expect(under).toEqual([]);
  });

  it('keep the reds red: not brown, not pale', () => {
    for (const c of [PAPER.red, PAPER.brightRed, PAPER.tissueRed, PAPER.matisseRed, STOCK.red]) {
      const [L, a, b] = lab(c);
      expect(L, c).toBeGreaterThan(34);
      expect(L, c).toBeLessThan(50);
      expect(Math.hypot(a, b), c).toBeGreaterThan(56);
      expect((Math.atan2(b, a) * 180) / Math.PI, c).toBeLessThan(36);
    }
  });
});
