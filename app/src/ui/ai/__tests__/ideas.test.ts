/**
 * The Generate ideas follow the card style and the season (owner answer interface-ideas, UI-104): the catalogue, the season of
 * a date, and the dozen chosen for each style and date. Pure data, offline.
 */
import { describe, expect, it } from 'vitest';
import { QUICK_PICKS } from '../prompts';
import { IDEAS_SHOWN, ideasFor, scoreIdea, seasonOf, type Season } from '../ideas';
import { STYLES } from '../../../model/styles';

async function readSrc(rel: string): Promise<string> {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as { readFileSync(p: string, e: 'utf8'): string };
  const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
  const src = cwd.endsWith('/src') ? cwd : cwd + '/src';
  return fs.readFileSync(`${src}/${rel}`, 'utf8');
}

const on = (m: number, d: number, y = 2026) => new Date(y, m - 1, d, 12);
const ids = (l: { id: string }[]) => l.map((p) => p.id);
const STYLE_IDS = STYLES.map((s) => s.id);

describe('the catalogue', () => {
  it('keeps the Christmas ideas (34 in the list; the decision said 33) and adds 30 to 60 new ones, every one tagged', () => {
    const christmas = QUICK_PICKS.filter((p) => p.themes.includes('christmas'));
    expect(christmas).toHaveLength(34);
    const added = QUICK_PICKS.length - christmas.length;
    expect(added).toBeGreaterThanOrEqual(30);
    expect(added).toBeLessThanOrEqual(60);
    for (const p of QUICK_PICKS) {
      expect(p.themes.length, p.id).toBeGreaterThan(0);
      expect(p.label.length, p.id).toBeGreaterThan(1);
      expect(p.emoji.length, p.id).toBeGreaterThan(0);
      expect(p.subject.length, p.id).toBeGreaterThan(8);
    }
    expect(new Set(ids(QUICK_PICKS)).size).toBe(QUICK_PICKS.length);
    for (const t of ['winter', 'birthday', 'spring', 'summer', 'autumn', 'general'] as const) {
      expect(QUICK_PICKS.filter((p) => p.themes.includes(t)).length, t).toBeGreaterThanOrEqual(7);
    }
  });

  it('every style a pick leans to is a real card style, and the new ideas say nothing seasonal in their words wrongly', () => {
    for (const p of QUICK_PICKS) for (const s of p.styles ?? []) expect(STYLE_IDS, `${p.id} -> ${s}`).toContain(s);
    // a non-Christmas idea never mentions Christmas in what it asks the AI for
    for (const p of QUICK_PICKS.filter((q) => !q.themes.includes('christmas'))) expect(p.subject, p.id).not.toMatch(/christmas|xmas|santa/i);
  });
});

describe('seasonOf', () => {
  it('December is Christmas, and so is the lead-in from 20 November to 6 January', () => {
    for (const [m, d] of [[12, 1], [12, 25], [12, 31], [1, 1], [1, 6], [11, 20], [11, 30]] as const) expect(seasonOf(on(m, d)), `${d}/${m}`).toBe('christmas');
  });
  it('the rest of the year', () => {
    const want: [number, number, Season][] = [[1, 7, 'winter'], [2, 28, 'winter'], [3, 1, 'spring'], [5, 31, 'spring'], [6, 1, 'summer'], [8, 31, 'summer'], [9, 1, 'autumn'], [11, 19, 'autumn']];
    for (const [m, d, s] of want) expect(seasonOf(on(m, d)), `${d}/${m}`).toBe(s);
  });
});

describe('ideasFor', () => {
  it('always about a dozen, no idea twice, for every style and every day of a year', () => {
    for (const style of STYLE_IDS) {
      for (let month = 1; month <= 12; month++) {
        for (const day of [1, 15, 28]) {
          const l = ideasFor(style, on(month, day));
          expect(l, `${style} ${day}/${month}`).toHaveLength(IDEAS_SHOWN);
          expect(new Set(ids(l)).size).toBe(IDEAS_SHOWN);
        }
      }
    }
    expect(IDEAS_SHOWN).toBe(12);
  });

  it('December keeps the Christmas set: a December list is all Christmas ideas', () => {
    for (const style of STYLE_IDS) expect(ideasFor(style, on(12, 15)).every((p) => p.themes.includes('christmas')), style).toBe(true);
  });

  it('a Victorian card in December and a Cut & Glue card in December give different lists, the Victorian one led by its own set', () => {
    const v = ideas('victorian', on(12, 15));
    const c = ideas('cutglue', on(12, 15));
    expect(v).not.toEqual(c);
    for (const id of ['angel', 'robin', 'holly']) expect(v).toContain(id);
    // its leaning ideas come first
    const lean = QUICK_PICKS.filter((p) => p.themes.includes('christmas') && p.styles?.includes('victorian')).length;
    expect(ideasFor('victorian', on(12, 15)).slice(0, Math.min(lean, IDEAS_SHOWN)).every((p) => p.styles?.includes('victorian'))).toBe(true);
  });

  it('the same style on a December date and on a July date gives different lists; July has no Christmas ideas', () => {
    const dec = ideas('cutglue', on(12, 15));
    const jul = ideas('cutglue', on(7, 15));
    expect(dec).not.toEqual(jul);
    const julPicks = ideasFor('cutglue', on(7, 15));
    expect(julPicks.some((p) => p.themes.includes('christmas'))).toBe(false);
    expect(julPicks.filter((p) => p.themes.includes('summer')).length).toBeGreaterThanOrEqual(7);
  });

  it('spring, autumn and winter lean to their own ideas', () => {
    expect(ideasFor('cutglue', on(4, 10)).filter((p) => p.themes.includes('spring')).length).toBeGreaterThanOrEqual(7);
    expect(ideasFor('cutglue', on(10, 10)).filter((p) => p.themes.includes('autumn')).length).toBeGreaterThanOrEqual(7);
    expect(ideasFor('cutglue', on(2, 10)).filter((p) => p.themes.includes('winter')).length).toBeGreaterThanOrEqual(7);
  });

  it('a style leans in any season: Rustic in October puts its own ideas before the others', () => {
    const l = ideasFor('rustic', on(10, 10));
    expect(l.slice(0, 4).every((p) => p.styles?.includes('rustic') && p.themes.includes('autumn'))).toBe(true);
    expect(ideas('rustic', on(10, 10))).not.toEqual(ideas('victorian', on(10, 10)));
  });

  it('the dozen is stable: the same style and date give the same list every time, and it needs nothing from outside', () => {
    expect(ideas('zine', on(3, 3))).toEqual(ideas('zine', on(3, 3)));
    expect(ideas('zine', on(3, 3))).toEqual(ideas('zine', on(3, 28)));
  });

  it('an unknown style still gets a season list; scoring is season 4, always-welcome 1, style +2', () => {
    expect(ideasFor('nope', on(7, 7))).toHaveLength(IDEAS_SHOWN);
    const cake = QUICK_PICKS.find((p) => p.id === 'birthday-cake')!;
    expect(scoreIdea(cake, 'none', 'summer')).toBe(1);
    expect(scoreIdea(cake, 'kindergarten', 'summer')).toBe(3);
    const sun = QUICK_PICKS.find((p) => p.id === 'sun')!;
    expect(scoreIdea(sun, 'none', 'summer')).toBe(4);
    expect(scoreIdea(sun, 'none', 'winter')).toBe(0);
  });
});

describe('the Generate window uses it, offline', () => {
  it('GenerateDialog gets its ideas from ideasFor with the card style, and adds no setting', async () => {
    const g = await readSrc('ui/ai/GenerateDialog.tsx');
    expect(g).toMatch(/ideasFor\(cardStyleId/);
    expect(g).toMatch(/s\.project\.styleId/);
    expect(g).toMatch(/\{ideas\.map\(/);
    expect(g).not.toMatch(/\{QUICK_PICKS\.map\(/);
  });
  it('the idea files never reach for the network', async () => {
    for (const f of ['ui/ai/ideas.ts', 'ui/ai/ideaList.ts']) expect(await readSrc(f), f).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|import\(/);
  });
});

function ideas(style: string, d: Date): string[] {
  return ideasFor(style, d).map((p) => p.id);
}
