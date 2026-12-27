/** No ray may hold the graphics card for ever (Windows restarts the driver then, and every program on the screen loses its pictures): each loop says how often it turns at most. */
import { describe, expect, it } from 'vitest';
import { PHOTO_PRESENT_WGSL } from '../photo/wgsl';
import { MOST_FILMS, MOST_TURNS } from '../search';
import { denoiseWgsl, PRESENT_WGSL, traceWgsl } from '../shaders';
import { WALKS_WGSL } from '../walks';

const PROGRAMS: Record<string, string> = {
  live: traceWgsl('live'), 'live, the old way': traceWgsl('live', undefined, 'old'), photo: traceWgsl('photo'), 'photo, the old way': traceWgsl('photo', undefined, 'old'), 'photo, walks made ahead': traceWgsl('photo', undefined, 'ahead'),
  walks: WALKS_WGSL, filter: denoiseWgsl('live'), 'filter of a photo': denoiseWgsl('photo', true), camera: PHOTO_PRESENT_WGSL, present: PRESENT_WGSL,
};
/** The three parts of every for (...) of a program. Their round brackets may hold more of them. */
function loops(code: string): string[][] {
  const out: string[][] = [];
  for (const m of code.matchAll(/\bfor\s*\(/g)) {
    let deep = 1, i = m.index + m[0].length;
    const parts = [''];
    for (; deep; i++) {
      const c = code[i];
      if (c === '(') deep++;
      if (c === ')' && !--deep) break;
      if (c === ';' && deep === 1) parts.push('');
      else parts[parts.length - 1] += c;
    }
    out.push(parts.map((p) => p.trim()));
  }
  return out;
}

describe('the loops of the graphics programs', () => {
  for (const [name, wgsl] of Object.entries(PROGRAMS)) it(`${name}: every one ends by its count`, () => {
    const code = wgsl.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
    expect(code).not.toMatch(/\bloop\s*\{|\bwhile\s*[({]/);
    for (const [start, end, next] of loops(code)) {
      const v = /^var (\w+)\s*=/.exec(start)?.[1];
      // (it counts up, and what it counts to stays what it is while it turns)
      expect(v, start).toBeTruthy();
      expect(end, start).toMatch(new RegExp(`^${v} <=? [\\w.$ +]+$`));
      expect(next, start).toMatch(new RegExp(`^${v}\\+\\+$|^${v} \\+= \\d`));
      const to = end.split(/<=?/)[1].trim();
      expect(/^-?\d+u?$/.test(to) || ['P.spp', 'P.bounces', 'P.lightCount', 'layers', 'end', 'first + cnt'].includes(to), `${name}: ${start}; ${end}`).toBe(true);
    }
  });

  it('count high enough never to end a search that is under way', () => {
    // (longest measured on the cards of the speed test, live and in photos: see docs/RAYTRACING.md)
    expect(MOST_TURNS).toBeGreaterThanOrEqual(8192);
    expect(MOST_FILMS).toBeGreaterThanOrEqual(1024);
  });
});
