/** DOC-149, 160, 162: a scan of the source. The estimates stay inside src/fx, in memory; nothing in fx is truly random. */
import { describe, expect, it } from 'vitest';

const raw = import.meta.glob<string>('../../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
const files = Object.entries(raw)
  .filter(([name]) => !name.includes('__tests__') || name.startsWith('./'))
  .map(([name, text]) => ({ name: name.replace(/^\.\.\/\.\.\//, '').replace(/^\.\.\//, 'fx/'), text }))
  .filter((f) => !f.name.startsWith('./'));
const code = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
const fx = files.filter((f) => f.name.startsWith('fx/'));

describe('source scan', () => {
  it('finds the files', () => expect(fx.length).toBeGreaterThan(15));

  it('DOC-149: no Math.random and no Date.now in fx/', () => {
    expect(fx.filter((f) => /Math\.random|Date\.now|new Date\b/.test(code(f.text))).map((f) => f.name)).toEqual([]);
  });

  it('DOC-160: only the two on/off settings are stored, and nothing in fx/ sends anything', () => {
    expect(fx.filter((f) => /localStorage|sessionStorage|indexedDB|\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|postMessage/.test(code(f.text))).map((f) => f.name)).toEqual(['fx/settings.ts']);
    expect(code(fx.find((f) => f.name === 'fx/settings.ts')!.text)).not.toMatch(/mood|pace|frustration/i);
  });

  it('DOC-160: the estimates are never logged', () => {
    for (const f of fx) for (const line of code(f.text).split('\n')) if (/console\./.test(line)) expect(line).not.toMatch(/mood|pace|frustration|tempo/i);
  });

  it('DOC-160, 162: nothing outside fx/ reads the estimates', () => {
    expect(files.filter((f) => !f.name.startsWith('fx/') && /fx\/mood|\bnew Mood\(/.test(code(f.text))).map((f) => f.name)).toEqual([]);
  });
});
