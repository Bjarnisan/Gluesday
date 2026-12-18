/** The "All settings" switch (docs/SIMPLE_INTERFACE.md section 2, A7): the kit Switch at size lg with its exact words. */
import { describe, expect, it } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LevelSwitch } from '../LevelSwitch';
import { LevelOverride } from '../useInterfaceLevel';
import { SWITCH_HINT, SWITCH_LABEL, SWITCH_NAME } from '../wording';
import { chipPolygon, strHash } from '../../kit/paperGeometry';

const html = (el: ReactElement) => renderToStaticMarkup(el);
const at = (level: 'simple' | 'all') => html(<LevelOverride level={level}><LevelSwitch /></LevelOverride>);

describe('LevelSwitch', () => {
  it('Simple: a switch that is off; All settings: on', () => {
    const off = at('simple');
    expect(off).toMatch(/^<button type="button" role="switch" aria-checked="false"/);
    expect(off).not.toContain('is-on');
    const on = at('all');
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain('is-on');
  });

  it('the label "All settings" is the accessible name (the state comes from aria-checked, not the name)', () => {
    const h = at('simple');
    expect(SWITCH_LABEL).toBe('All settings');
    expect(SWITCH_NAME).toBe('All settings');
    expect(h).toContain('aria-label="All settings"');
    expect(h).toContain('<span class="pk-switch-label">All settings</span>');
    expect(at('all')).toContain('aria-label="All settings"'); // the same name at both states
  });

  it('announces the shortcut M, is size lg, and carries the hint of section 2', () => {
    const h = at('simple');
    expect(h).toContain('aria-keyshortcuts="M"');
    expect(h).toContain('pk-switch-lg');
    expect(h).toContain('lv-switch');
    expect(SWITCH_HINT).toBe('Simple shows the main settings. Turn this on to see every setting. Nothing is lost: hidden settings keep their values and still shape the card.');
    expect(h).toContain(`title="${SWITCH_HINT}"`);
  });

  it('its hand-cut tab is the one the design names: chipPolygon(strHash("switch:All settings"), 1.4)', () => {
    expect(at('simple')).toContain(`--switch-clip:${chipPolygon(strHash('switch:All settings'), 1.4)}`);
  });

  it('takes no props', () => {
    expect(LevelSwitch.length).toBe(0);
  });

  it('plain words: no "level", no brand names, no skill names', () => {
    expect(`${SWITCH_LABEL} ${SWITCH_NAME} ${SWITCH_HINT}`).not.toMatch(/level|daycare|kindergarten|weekend|master|god-like/i);
  });
});
