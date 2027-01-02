/** The envelope file: what may be in it, its Content-Security-Policy, and what the sender types. */
import { describe, expect, it } from 'vitest';
import { handOfCard } from '../../fonts/handwriting/hands';
import { createProject, createTextLayer } from '../../model/factory';
import { nameLines, envelopePaper, frontProject, NAME_MAX } from '../art';
import { envelopeSize, type EnvelopeConfig } from '../config';
import { buildPage, ENVELOPE_FILE } from '../page';

const PIC = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const config = (): EnvelopeConfig => {
  const { mmPerUnit: _, ...size } = envelopeSize(127, 178);
  return { v: 1, skill: 0.5, seed: 3, ...size, glitter: false, paper: '#b79468', tex: { front: PIC, outer: PIC, inner: PIC, flapOut: PIC, flapIn: PIC } };
};
const sha = async (s: string) => `sha256-${btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))))}`;

describe('the envelope page', () => {
  it('allows its own script and style by their hash, pictures from itself, and nothing else', async () => {
    const player = await import('virtual:envelope-player');
    const html = buildPage(config(), [{ id: 'front', src: PIC }], player);
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)![1];
    const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)![1];
    expect(csp.split('; ')).toEqual(["default-src 'none'", `script-src '${await sha(script)}'`, `style-src '${await sha(style)}'`, 'img-src data:', "base-uri 'none'", "form-action 'none'"]);
    expect(csp).not.toContain('unsafe');
    // nothing points anywhere outside the file, and the markup has no inline handlers or styles the policy would block
    const markup = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style>[\s\S]*?<\/style>/, '').replace(/data:image\/[^"]+/g, '');
    expect(markup).not.toMatch(/https?:|\/\/|url\(|\son\w+=|\sstyle=|<link|<iframe|<form/i);
    expect(script).not.toMatch(/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|innerHTML|eval\(/);
    expect(style).not.toMatch(/url\(|@import/);
  }, 120000);

  it('takes pictures only, as made by a canvas', () => {
    const player = { script: '', style: '', scriptHash: 'sha256-a', styleHash: 'sha256-b' };
    for (const src of ['https://example.invalid/a.jpg', 'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', `${PIC}"><script>`]) {
      expect(() => buildPage(config(), [{ id: 'front', src }], player)).toThrow();
      expect(() => buildPage({ ...config(), tex: { ...config().tex, inner: src } }, [{ id: 'front', src: PIC }], player)).toThrow();
    }
  });

  it('is saved under a name that says nothing about the card or the sender', () => {
    expect(ENVELOPE_FILE).toBe('A card for you.html');
  });
});

describe('the name on the envelope', () => {
  const card = createProject({ styleId: 'cutglue' });

  it('is up to three short lines of ordinary characters, or nothing', () => {
    expect(nameLines('')).toEqual([]);
    expect(nameLines('  \n \n')).toEqual([]);
    expect(nameLines('A\n\nB\nC\nD')).toEqual(['A', 'B', 'C']);
    expect(nameLines('x\u0000y\u202Ez')).toEqual(['x y z']);
    expect(nameLines('n'.repeat(500)).join('').length).toBeLessThanOrEqual(NAME_MAX);
  });

  it('is written by hand at the card skill, and only when given', () => {
    const p = frontProject(195, 155, 0.25, '<b>Gran</b>', card);
    const t = p.layers.find((l) => l.kind === 'text');
    expect(t?.kind === 'text' && t.written?.tool).toBe(envelopePaper(0.25).pen);
    expect(t?.kind === 'text' && t.text).toBe('<b>Gran</b>');
    expect(t?.look.cut?.skill).toBe(0.25);
    expect(frontProject(195, 155, 0.25, '', card).layers.some((l) => l.kind === 'text')).toBe(false);
  });

  it('is written as new writing is, in the hand the card is written in', () => {
    const name = (c: Parameters<typeof frontProject>[4]) => frontProject(195, 155, 0.5, 'Gran', c).layers.flatMap((l) => (l.kind === 'text' ? [l.written] : []))[0];
    expect(name(card)).toMatchObject({ e: 4, flow: 3, bite: 2, hand: handOfCard(card.id) });
    const words = createTextLayer(card, 'Dear Gran');
    words.written = { v: 1, tool: 'felt', hand: 'narrow' };
    expect(name({ ...card, layers: [words] })?.hand).toBe('narrow');
  });

  it('gets far too much of the app’s own tape at Daycare and none from a grown-up hand', () => {
    const tapes = (skill: number) => frontProject(195, 155, skill, '', card).layers.filter((l) => l.kind === 'tape').length;
    expect([tapes(0), tapes(0.25), tapes(0.5), tapes(0.75), tapes(1)]).toEqual([9, 2, 0, 0, 0]);
  });
});

describe('the envelope fits the card', () => {
  it('holds an upright, a lying and a square card', () => {
    for (const [w, h] of [[127, 178], [178, 127], [148, 148], [100, 400]]) {
      const s = envelopeSize(w, h);
      expect(s.w).toBeGreaterThan(s.long);
      expect(s.h).toBeGreaterThan(s.short);
      expect(s.flap).toBeLessThan(s.h);
      expect(s.portrait).toBe(h >= w);
    }
  });
});
