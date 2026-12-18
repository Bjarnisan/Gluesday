/** Kit Switch markup: a native button with role=switch, its state, shortcut, label and disabled state (gate G18). */
import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Switch } from './Switch';
import { Switch as FromIndex } from './index';
import { chipPolygon, strHash } from './paperGeometry';
import { readSrc } from '../level/__tests__/nodeFs';

const html = (el: ReactElement) => renderToStaticMarkup(el);
const noop = () => {};

describe('kit Switch', () => {
  it('is a type=button with role=switch and aria-checked that follows `checked`', () => {
    const on = html(<Switch label="Render" checked onChange={noop} />);
    expect(on).toMatch(/^<button /);
    expect(on).toContain('type="button"');
    expect(on).toContain('role="switch"');
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain('is-on');
    const off = html(<Switch label="Render" checked={false} onChange={noop} />);
    expect(off).toContain('aria-checked="false"');
    expect(off).not.toContain('is-on');
  });

  it('shows its label, extends the accessible name, announces the shortcut and carries the hint', () => {
    const s = html(<Switch label="Render" ariaLabel="Render view" keyShortcut="R" hint="Render view (R)" checked onChange={noop} />);
    expect(s).toContain('<span class="pk-switch-label">Render</span>');
    expect(s).toContain('aria-label="Render view"');
    // label in name: the visible label (read back from the markup) is part of the accessible name
    const visible = /<span class="pk-switch-label">([^<]*)<\/span>/.exec(s)?.[1];
    const name = /aria-label="([^"]*)"/.exec(s)?.[1];
    expect(visible).toBe('Render');
    expect(name?.startsWith(visible ?? '\u0000')).toBe(true);
    expect(s).toContain('aria-keyshortcuts="R"');
    expect(s).toContain('title="Render view (R)"');
    // the track and the paper tab are decoration only
    expect(s).toContain('class="pk-switch-track" aria-hidden="true"');
    expect(s).toContain('pk-switch-thumb');
  });

  it('without aria-label / shortcut / hint those attributes are left out (the visible label names it)', () => {
    const s = html(<Switch label="Small" checked={false} onChange={noop} />);
    expect(s).not.toContain('aria-label=');
    expect(s).not.toContain('aria-keyshortcuts=');
    expect(s).not.toContain('title=');
  });

  it('disabled and size', () => {
    const s = html(<Switch label="Render" checked disabled size="sm" className="x-extra" onChange={noop} />);
    expect(s).toContain('disabled=""');
    expect(s).toContain('pk-switch-sm');
    expect(s).toContain('x-extra');
    expect(html(<Switch label="Render" checked onChange={noop} />)).toContain('pk-switch-md');
  });

  it('size lg (the Simple / All settings switch): its own class, still a button, label and name intact', () => {
    const s = html(<Switch label="All settings" ariaLabel="All settings" keyShortcut="M" size="lg" checked={false} onChange={noop} />);
    expect(s).toContain('pk-switch-lg');
    expect(s).not.toContain('pk-switch-md');
    expect(s).not.toContain('pk-switch-sm');
    expect(s).toContain('role="switch"');
    expect(s).toContain('aria-checked="false"');
    expect(s).toContain('aria-keyshortcuts="M"');
    expect(s).toContain('<span class="pk-switch-label">All settings</span>');
    // the hand-cut tab is seeded from the label: chipPolygon(strHash('switch:All settings'), 1.4)
    expect(s).toContain(`--switch-clip:${chipPolygon(strHash('switch:All settings'), 1.4)}`);
    expect(html(<Switch label="All settings" size="lg" checked onChange={noop} />)).toContain('is-on');
  });

  it('size lg is 44 px high with 14 px text and a 44 x 24 slot (switch.css)', async () => {
    const css = await readSrc('ui/kit/switch.css');
    const block = /\.pk-switch-lg\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(block).toMatch(/min-height:\s*44px/);
    expect(block).toMatch(/font-size:\s*14px/);
    expect(block).toMatch(/--sw-w:\s*44px/);
    expect(block).toMatch(/--sw-h:\s*24px/);
  });

  it('label in name: an accessible name equal to the visible label is allowed, and one that extends it starts with it', () => {
    const same = html(<Switch label="All settings" ariaLabel="All settings" checked onChange={noop} />);
    expect(/aria-label="([^"]*)"/.exec(same)?.[1]).toBe('All settings');
    expect(/<span class="pk-switch-label">([^<]*)<\/span>/.exec(same)?.[1]).toBe('All settings');
    // without ariaLabel the visible label is the whole name (no aria-label attribute at all)
    expect(html(<Switch label="All settings" checked onChange={noop} />)).not.toContain('aria-label=');
  });

  it('the paper tab shape is deterministic per label', () => {
    const a = html(<Switch label="Render" checked onChange={noop} />);
    const b = html(<Switch label="Render" checked onChange={noop} />);
    const c = html(<Switch label="Other" checked onChange={noop} />);
    expect(a).toBe(b);
    expect(a).toContain('--switch-clip:polygon(');
    expect(a).not.toBe(c.replace('Other', 'Render'));
  });

  it('is re-exported by the kit index', () => {
    expect(FromIndex).toBe(Switch);
  });

  it('a click (and so Space / Enter, native button activation) calls onChange with the opposite state', () => {
    const seen: boolean[] = [];
    const press = (checked: boolean) => {
      const el = Switch({ label: 'Render', checked, onChange: (v) => seen.push(v) }) as ReactElement<{ onClick: () => void; type: string }>;
      expect(el.type).toBe('button'); // a native button: the browser turns Space / Enter into this click
      el.props.onClick();
    };
    press(true);
    press(false);
    expect(seen).toEqual([false, true]);
  });
});
