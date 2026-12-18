/** Kit Switch markup: a native button with role=switch, its state, shortcut, label and disabled state (gate G18). */
import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Switch } from './Switch';
import { Switch as FromIndex } from './index';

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
