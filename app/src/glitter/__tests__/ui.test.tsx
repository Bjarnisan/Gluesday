/**
 * The glitter layer in the lists and words (lane G0): its own icon (not the AI sparkle), the Layers-panel label, the
 * thumbnail stub, the tool id and its key, the status hint.
 */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Icon, ICON_NAMES } from '../../ui/kit/icons';
import { createProject } from '../../model/factory';
import { KIND_LABEL } from '../../ui/panels/layerOps';
import { TOOL_HINTS } from '../../ui/viewport/shortcuts';
import { GlitterThumb, inkHex, swatchFlakes } from '../ui/glitterThumb';
import { createGlitterLayer, depositMeta, GLITTER_INKS } from '../model';

const nodeFs = async (): Promise<{ readFileSync(p: string, enc: 'utf8'): string }> => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as never;

describe('icon', () => {
  it('the glitter icon exists and is not the AI sparkle', () => {
    expect(ICON_NAMES).toContain('glitter');
    expect(ICON_NAMES).toContain('sparkle');
    const g = renderToStaticMarkup(<Icon name="glitter" />);
    const s = renderToStaticMarkup(<Icon name="sparkle" />);
    expect(g).toContain('pk-icon-glitter');
    expect(g.match(/<path/g)!.length).toBeGreaterThan(s.match(/<path/g)!.length);
    expect(g).not.toBe(s);
  });

  it('adding it did not move the cut of an older icon (new icons come last)', () => {
    expect(ICON_NAMES.slice(ICON_NAMES.indexOf('yarn'))).toEqual(['yarn', 'glitter', 'flap', 'pullup', 'jack', 'wheel', 'thread', 'theatre', 'pins', 'gold', 'post', 'pompom']);
  });
});

describe('words', () => {
  it('the Layers label and the status hint are plain words, no brand names', () => {
    expect(KIND_LABEL.glitter).toBe('Glitter');
    expect(TOOL_HINTS.glitter).toMatch(/glue/i);
    expect(TOOL_HINTS.glitter).toMatch(/blow/i);
    expect(TOOL_HINTS.glitter.endsWith('.')).toBe(true);
    expect(TOOL_HINTS.glitter).not.toMatch(/deposit|slot|lattice/i);
  });

  it('J is the glitter tool key and B is not taken by any other tool', async () => {
    const src = (await nodeFs()).readFileSync('src/ui/viewport/shortcuts.ts', 'utf8');
    const m = /const TOOL_KEYS[^=]*=\s*\{([^}]*)\}/.exec(src);
    expect(m).not.toBeNull();
    const keys = Object.fromEntries([...m![1].matchAll(/(\w+):\s*'(\w+)'/g)].map((x) => [x[1], x[2]]));
    expect(keys.j).toBe('glitter');
    expect(keys.b).toBeUndefined();
    expect(Object.keys(keys).length).toBe(new Set(Object.keys(keys)).size);
  });
});

describe('GlitterThumb', () => {
  it('an empty layer shows the plain icon', () => {
    const l = createGlitterLayer(createProject());
    const html = renderToStaticMarkup(<GlitterThumb layer={l} />);
    expect(html).toContain('lp-thumb-glitter');
    expect(html).toContain('pk-icon-glitter');
  });

  it('a poured layer shows a swatch of flakes in its first colour, the same every time', () => {
    const p = createProject();
    const l = { ...createGlitterLayer(p), depositId: 'gd0123456789abcdef', inks: ['red', 'gold'], seed: 77 };
    p.assets[l.depositId] = depositMeta(l.depositId);
    const a = renderToStaticMarkup(<GlitterThumb layer={l} />);
    expect(a).toBe(renderToStaticMarkup(<GlitterThumb layer={l} />));
    expect(a).toContain(`fill="${inkHex('red')}"`);
    expect(a).not.toContain(`fill="${inkHex('gold')}"`);
    expect(a.match(/<circle/g)!.length).toBe(swatchFlakes(77).length);
    expect(a).not.toBe(renderToStaticMarkup(<GlitterThumb layer={{ ...l, seed: 78 }} />));
  });

  it('an unknown colour falls back to gold', () => {
    expect(inkHex('nope')).toBe(GLITTER_INKS[0].hex);
    expect(inkHex(undefined)).toBe(GLITTER_INKS[0].hex);
  });
});
