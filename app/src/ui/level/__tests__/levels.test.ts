/** The two pure functions that decide what a panel shows, as a table (docs/SIMPLE_INTERFACE.md section 3), incl. both escapes. */
import { describe, expect, it } from 'vitest';
import { CONTROL_LEVELS, INTERFACE_LEVELS, effectiveTier, isControlLevel, isInterfaceLevel, isSectionLevel, isSectionShown, isShown, type ControlLevel } from '../levels';

describe('effectiveTier', () => {
  const T: [ControlLevel, { changed?: boolean; keepWhen?: boolean }, ControlLevel][] = [
    // no escape
    ['simple', {}, 'simple'],
    ['more', {}, 'more'],
    ['all', {}, 'all'],
    // changed promotion: only an `all` control becomes `more`; `more` and `simple` stay as they are
    ['simple', { changed: true }, 'simple'],
    ['more', { changed: true }, 'more'],
    ['all', { changed: true }, 'more'],
    ['all', { changed: false }, 'all'],
    // keepWhen (state is never hidden): the control counts as simple, whatever it declared
    ['simple', { keepWhen: true }, 'simple'],
    ['more', { keepWhen: true }, 'simple'],
    ['all', { keepWhen: true }, 'simple'],
    ['all', { keepWhen: false }, 'all'],
    // both escapes: keepWhen wins (visible in Simple, not merely countable)
    ['all', { changed: true, keepWhen: true }, 'simple'],
    ['more', { changed: true, keepWhen: true }, 'simple'],
  ];
  for (const [declared, o, want] of T) {
    it(`${declared} + ${JSON.stringify(o)} -> ${want}`, () => expect(effectiveTier(declared, o)).toBe(want));
  }

  it('covers every declared value with and without each escape', () => {
    for (const d of CONTROL_LEVELS) for (const changed of [false, true]) for (const keepWhen of [false, true]) expect(CONTROL_LEVELS).toContain(effectiveTier(d, { changed, keepWhen }));
  });
});

describe('isShown', () => {
  it('All shows everything, whatever the tier and the peek', () => {
    for (const tier of CONTROL_LEVELS) for (const peeked of [false, true]) expect(isShown(tier, 'all', peeked)).toBe(true);
  });

  it('Simple: simple always, more only while the chip is open, all never (even open)', () => {
    expect(isShown('simple', 'simple', false)).toBe(true);
    expect(isShown('simple', 'simple', true)).toBe(true);
    expect(isShown('more', 'simple', false)).toBe(false);
    expect(isShown('more', 'simple', true)).toBe(true);
    expect(isShown('all', 'simple', false)).toBe(false);
    expect(isShown('all', 'simple', true)).toBe(false);
  });

  it('a changed `all` setting is revealed by the peek, an unchanged one is not (escape 1 through effectiveTier)', () => {
    const shown = (changed: boolean, peeked: boolean) => isShown(effectiveTier('all', { changed }), 'simple', peeked);
    expect(shown(true, false)).toBe(false); // hidden until the chip is opened ...
    expect(shown(true, true)).toBe(true); // ... then shown
    expect(shown(false, true)).toBe(false);
  });

  it('keepWhen keeps a hidden control on screen in Simple without any peek (escape 2)', () => {
    for (const d of ['more', 'all'] as const) expect(isShown(effectiveTier(d, { keepWhen: true }), 'simple', false)).toBe(true);
    for (const d of ['more', 'all'] as const) expect(isShown(effectiveTier(d, { keepWhen: false }), 'simple', false)).toBe(false);
  });

  it('Simple is a subset of All for every declaration', () => {
    for (const d of CONTROL_LEVELS) for (const changed of [false, true]) for (const keepWhen of [false, true]) {
      const tier = effectiveTier(d, { changed, keepWhen });
      for (const peeked of [false, true]) if (isShown(tier, 'simple', peeked)) expect(isShown(tier, 'all', peeked)).toBe(true);
    }
  });
});

describe('sections and guards', () => {
  it('an `all` section has no frame in Simple; a `simple` one always has', () => {
    expect(isSectionShown('simple', 'simple')).toBe(true);
    expect(isSectionShown('simple', 'all')).toBe(true);
    expect(isSectionShown('all', 'simple')).toBe(false);
    expect(isSectionShown('all', 'all')).toBe(true);
  });

  it('type guards accept exactly the declared words', () => {
    expect(INTERFACE_LEVELS).toEqual(['simple', 'all']);
    expect(CONTROL_LEVELS).toEqual(['simple', 'more', 'all']);
    expect(isInterfaceLevel('all') && isInterfaceLevel('simple')).toBe(true);
    expect(isInterfaceLevel('more') || isInterfaceLevel('') || isInterfaceLevel(undefined) || isInterfaceLevel('ALL')).toBe(false);
    expect(isControlLevel('more') && isControlLevel('all') && isControlLevel('simple')).toBe(true);
    expect(isControlLevel('some')).toBe(false);
    expect(isSectionLevel('simple') && isSectionLevel('all')).toBe(true);
    expect(isSectionLevel('more')).toBe(false);
  });
});
