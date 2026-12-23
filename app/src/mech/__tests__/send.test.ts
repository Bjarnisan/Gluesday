import { describe, expect, it } from 'vitest';
import { buildGuide } from '../build';
import { apply, inv, layerToCard } from '../frames';
import { HOLDS, holdPart } from '../hold';
import type { Player, PlayerConfig } from '../player';
import { MOVING_FILE, bareConfig, buildMovingPage, contentSecurityPolicy } from '../send/page';
import { boxOf, card, geoFor, piece, put, read } from './helpers';

const PIC = 'data:image/webp;base64,AAAA';
const JPG = 'data:image/jpeg;base64,BBBB';
const page = { script: "document.documentElement.className='js';", style: 'html{margin:0}', scriptHash: 'sha256-abc', styleHash: 'sha256-def' };
const config = {
  v: 1, w: 105, h: 148, skill: 0.5, light: [0.3, -0.4, 0.86],
  order: [{ part: 0 }, { pic: 2, box: [1, 2, 3, 4] }],
  parts: [{ mech: 0, part: 'door', m: [1, 0, 0, 1, 20, 30], box: [0, 0, 10, 10], pic: 1 }],
  mechs: [{ kind: 'flap', name: 'Door', seed: 123456789, frame: [1, 0, 0, 1, 20, 30], len: 30, wid: 40, travel: 0, stops: 1, up: 0, hold: [28, 0] }],
} as PlayerConfig;

describe('the file the receiver gets', () => {
  const html = buildMovingPage(config, [JPG, PIC, PIC], JPG, page);

  it('allows nothing from outside, and no script or style but its own', () => {
    const csp = contentSecurityPolicy(page);
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="${csp}">`);
    expect(csp).toBe("default-src 'none'; script-src 'sha256-abc'; style-src 'sha256-def'; img-src data:; base-uri 'none'; form-action 'none'");
    expect(html).not.toMatch(/https?:|\/\/[a-z]|unsafe-inline| on[a-z]+=|style="/i);
    expect(html.match(/<script/g)).toHaveLength(2);
    // the policy comes before anything it has to guard
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<style'));
  });

  it('holds pictures and measures only: whatever else is in the objects stays behind', () => {
    const dirty = JSON.parse(JSON.stringify(config)) as PlayerConfig & Record<string, unknown>;
    dirty.project = { name: 'Secret' };
    (dirty.mechs[0] as unknown as Record<string, unknown>).file = 'secret.png';
    (dirty.parts[0] as unknown as Record<string, unknown>).layerName = 'Secret';
    expect(JSON.stringify(bareConfig(dirty))).not.toMatch(/secret/i);
    expect(Object.keys(bareConfig(dirty)).sort()).toEqual(['h', 'light', 'mechs', 'order', 'parts', 'skill', 'v', 'w']);
  });

  it('refuses anything that is not a picture made by a canvas', () => {
    for (const bad of ['https://example.com/a.png', 'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,AA"><script>', '']) {
      expect(() => buildMovingPage(config, [JPG, bad], JPG, page)).toThrow('Not a picture');
      expect(() => buildMovingPage(config, [JPG], bad, page)).toThrow('Not a picture');
    }
  });

  it('text can never end the data block', () => {
    const odd = { ...config, mechs: [{ ...config.mechs[0], name: '</script><script>alert(1)</script>' }] } as PlayerConfig;
    expect(buildMovingPage(odd, [JPG], JPG, page).match(/<script/g)).toHaveLength(2);
  });

  it('has the same file name for everyone, and shows a plain picture where scripts do not run', () => {
    expect(MOVING_FILE).toBe('A card that moves.html');
    expect(html).toMatch(/<div id="plain">[\s\S]*<img src="data:image\/jpeg;base64,BBBB" alt="The card">/);
  });
});

describe('the hands of the maker', () => {
  const hand = { under: PIC, over: PIC }, hands = { left: false, sets: [{ pose: 'point' as const, lead: hand, other: hand }] };
  const data = (html: string) => JSON.parse(/id="data">(.*?)<\/script>/s.exec(html)![1]) as Record<string, unknown>;

  it('go with the file when the maker had them on', () => {
    expect(data(buildMovingPage(config, [JPG, PIC, PIC], JPG, page, hands)).hands).toEqual(hands);
  });
  it('are not in it otherwise: it is the same file as one sent before there were hands', () => {
    const before = { config: bareConfig(config), pics: [JPG, PIC, PIC] };
    for (const html of [buildMovingPage(config, [JPG, PIC, PIC], JPG, page), buildMovingPage(config, [JPG, PIC, PIC], JPG, page, undefined)]) expect(data(html)).toEqual(before);
  });
  it('are pictures made by a canvas and nothing else', () => {
    const bad = { left: false, sets: [{ pose: 'point' as const, lead: hand, other: { under: PIC, over: 'https://example.com/a.png' } }] };
    expect(() => buildMovingPage(config, [JPG, PIC, PIC], JPG, page, bad)).toThrow('Not a picture');
  });
  it('has a door by one finger from outside, and a tab by its side', () => {
    const view = [4, 0, 0, 4, 100, 50] as const, player = (kind: 'flap' | 'pullup' | 'jack' | 'wheel') => ({ c: { ...config, mechs: [{ ...config.mechs[0], kind }] }, handle: () => [50, 30] }) as unknown as Player;
    expect(holdPart(player('flap'), 0, [...view], false, true, false)).toMatchObject({ lead: { at: [300, 170], pose: 'point' } });
    for (const kind of ['flap', 'pullup', 'jack', 'wheel'] as const)
      for (const left of [false, true]) {
        const [g, ...more] = Object.values(holdPart(player(kind), 0, [...view], left, true, true));
        expect(more).toEqual([]);
        expect(g).toMatchObject({ pose: HOLDS[kind], aimed: true });
      }
  });
});

describe('the page itself, as it is built', () => {
  it('is one small script that asks for nothing, and its hashes are right', async () => {
    const m = await import('virtual:mech-page');
    const sha = async (s: string) => `sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))))}`;
    expect(m.scriptHash).toBe(await sha(m.script));
    expect(m.styleHash).toBe(await sha(m.style));
    expect(m.script).not.toMatch(/fetch\(|XMLHttpRequest|WebSocket|sendBeacon|https?:|import\(|localStorage|document\.cookie|eval\(/);
    expect(m.script).not.toMatch(/<\/script/i);
    expect(m.style).not.toMatch(/url\(|@import/);
    expect(m.script.length).toBeLessThan(40_000);
  });
});

describe('building it for real', () => {
  const guide = (kind: 'flap' | 'pullup' | 'jack' | 'wheel') => {
    const p = put(card(), kind);
    return { p, g: buildGuide(p, geoFor(p), read(p), (id) => String(p.layers.findIndex((l) => l.id === id) + 1)) };
  };
  it('folds a door along its crease, over its whole height', () => {
    const { p, g } = guide('flap');
    const [a, b] = g.marks[0].pts;
    const box = p.layers[0].moves!.box!;
    expect(a[0]).toBeCloseTo(b[0], 6);
    expect(a[0]).toBeGreaterThan(box[0]);
    expect(Math.abs(b[1] - a[1])).toBeCloseTo(box[3] - box[1], 4);
  });
  it('makes a hole for every pin in both sheets it joins, exactly over each other', () => {
    const { p, g } = guide('jack');
    const at = g.marks.filter((m) => m.kind === 'pin').map((m) => apply(layerToCard(p.layers.find((l) => l.id === m.id)!), m.pts[0]));
    expect(at).toHaveLength(8);
    for (let i = 0; i < 8; i += 2) expect(Math.hypot(at[i][0] - at[i + 1][0], at[i][1] - at[i + 1][1])).toBeLessThan(1e-6);
    expect(g.marks.filter((m) => m.kind === 'string')).toHaveLength(4);
    expect(g.needs).toEqual(['4 split pins', 'thin string with a bead']);
    // the ring for the string is on the short end, above the pin
    const arm = p.layers.find((l) => l.name === 'Left arm')!;
    const ring = g.marks.find((m) => m.id === arm.id && m.kind === 'string')!;
    expect(ring.pts[0][1]).toBeLessThan(0);
    expect(inv(layerToCard(arm))).toHaveLength(6);
  });
  it('says how each one is put together, with the numbers on the pieces', () => {
    for (const kind of ['flap', 'pullup', 'jack', 'wheel'] as const) {
      const { g } = guide(kind);
      expect(g.blocks).toHaveLength(1);
      expect(g.blocks[0].steps.length).toBeGreaterThan(1);
      expect(g.blocks[0].steps.join(' ')).not.toMatch(/undefined|null|NaN| {2}| ,/);
    }
  });
  it('names the pieces that were glued on', () => {
    const c = put(card(), 'flap', { at: [600, 700] });
    const k = c.canvas.dpi / 25.4;
    const p = { ...c, layers: [...c.layers, piece(c, 'Star', 600 / k, 700 / k, 6, 6)] };
    const g = buildGuide(p, geoFor(p), read(p), (id) => String(p.layers.findIndex((l) => l.id === id) + 1));
    expect(g.blocks[0].steps[1]).toBe('Glue 2 (Star) on the door.');
  });
  it('gives a wheel one number where it shows, and names its pictures in the steps', () => {
    const { p, g } = guide('wheel');
    const by = (name: string) => p.layers.find((l) => l.name === name)!;
    expect(g.inside).toEqual(['Star', 'Tree', 'Heart', 'Snowflake', 'Ornament'].map((n) => by(n).id));
    expect(g.inside).not.toContain(by('Wheel').id);
    expect(g.blocks[0].steps[1]).toBe('Glue 2 (Star), 3 (Tree), 4 (Heart), 5 (Snowflake) and 6 (Ornament) on it, in a ring, the feet towards the middle.');
    // below the cover, where the finger goes
    const cover = boxOf(p, by('Cover with a window').id)!;
    expect(g.spots.get(by('Wheel').id)![1]).toBeGreaterThan(cover.y1);
  });
});
