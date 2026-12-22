/**
 * The bookkeeping behind the chip and the footnote, as plain stores: what a scope's Settings add up to (`summarize`), what a
 * scope then looks like (`scopeShape`: the at-least-2 rule, chip-only, a frame with nothing but `all`), the lone-row rule (A10),
 * and what the root lists in its footnote.
 */
import { describe, expect, it } from 'vitest';
import { EMPTY_SUMMARY, createRootStore, createScopeStore, scopeShape, summarize, type SettingEntry } from '../registry';

const e = (tier: SettingEntry['tier'], o: { changed?: boolean; shown?: boolean } = {}): SettingEntry => ({ tier, changed: !!o.changed, shown: o.shown ?? tier === 'simple' });
const sum = (...entries: [string, SettingEntry][]) => summarize(entries);

describe('summarize', () => {
  it('nothing registered is the empty summary, and a scope with no settings counts as having a simple one', () => {
    expect(sum()).toBe(EMPTY_SUMMARY);
    expect(EMPTY_SUMMARY.hasSimple).toBe(true);
    expect(EMPTY_SUMMARY.more).toBe(0);
  });

  it('counts the chip: only `more` settings, hidden or open, and how many of them changed', () => {
    const s = sum(['a', e('simple')], ['b', e('more')], ['c', e('more', { changed: true })], ['d', e('more')], ['x', e('all')]);
    expect(s).toMatchObject({ total: 5, simple: 1, more: 3, moreChanged: 1, hiddenMore: 3, hiddenAll: 1, hasSimple: true, lone: null });
  });

  it('a peek shows the `more` ones but they still count (the chip then says "Fewer settings"); `all` stays hidden', () => {
    const s = sum(['a', e('simple')], ['b', e('more', { shown: true })], ['c', e('more', { shown: true })], ['x', e('all')]);
    expect(s.more).toBe(2);
    expect(s.hiddenMore).toBe(0);
    expect(s.hiddenAll).toBe(1);
  });

  it('a changed `all` setting arrives already promoted to `more` (effectiveTier): it is counted by the chip, not by hiddenAll', () => {
    const s = sum(['a', e('simple')], ['b', e('more', { changed: true })], ['c', e('more')]);
    expect(s.hiddenAll).toBe(0);
    expect(s.more).toBe(2);
    expect(s.moreChanged).toBe(1);
  });

  it('hiddenChanged: what "Reset to style" also resets without showing it (hidden and changed; not the lone row that is shown)', () => {
    expect(sum(['a', e('simple')], ['b', e('more', { changed: true })], ['c', e('more')], ['x', e('all', { changed: true })]).hiddenChanged).toBe(2);
    // shown by a peek: not hidden any more
    expect(sum(['a', e('simple')], ['b', e('more', { changed: true, shown: true })], ['c', e('more', { shown: true })]).hiddenChanged).toBe(0);
    // the lone `more` row is shown instead of a chip: it is not hidden
    expect(sum(['a', e('simple')], ['b', e('more', { changed: true })]).hiddenChanged).toBe(0);
  });

  it('lone: the key of the only `more` setting (A10), null for none or two', () => {
    expect(sum(['a', e('simple')], ['b', e('more')]).lone).toBe('b');
    expect(sum(['a', e('simple')]).lone).toBeNull();
    expect(sum(['b', e('more')], ['c', e('more')]).lone).toBeNull();
  });

  it('hasSimple is false only when settings exist and none is simple', () => {
    expect(sum(['b', e('more')], ['c', e('more')]).hasSimple).toBe(false);
    expect(sum(['x', e('all')]).hasSimple).toBe(false);
    expect(sum(['a', e('simple')], ['b', e('more')]).hasSimple).toBe(true);
  });
});

describe('scopeShape (what a shown scope looks like at Simple)', () => {
  const shape = (entries: [string, SettingEntry][], chip: 'auto' | 'manual' | 'none' = 'auto') => scopeShape(summarize(entries), chip);

  it('the chip needs at least two `more` settings (A10): one hidden setting is shown instead', () => {
    expect(shape([['a', e('simple')], ['b', e('more')]]).showChip).toBe(false);
    expect(shape([['a', e('simple')], ['b', e('more')], ['c', e('more')]]).showChip).toBe(true);
    expect(shape([['a', e('simple')], ['x', e('all')], ['y', e('all')], ['z', e('all')]]).showChip).toBe(false); // `all` settings never make a chip
    expect(shape([]).showChip).toBe(false);
  });

  it('chip="none" draws no chip however many settings hide', () => {
    expect(shape([['a', e('simple')], ['b', e('more')], ['c', e('more')]], 'none').showChip).toBe(false);
  });

  it('chip-only: no simple setting and a chip (header plus chip, no caret)', () => {
    expect(shape([['b', e('more')], ['c', e('more')]]).chipOnly).toBe(true);
    expect(shape([['a', e('simple')], ['b', e('more')], ['c', e('more')]]).chipOnly).toBe(false);
    expect(shape([['b', e('more')]]).chipOnly).toBe(false); // a lone row is a normal row
  });

  it('a frame with nothing but `all` settings has no frame', () => {
    expect(shape([['x', e('all')], ['y', e('all')]]).frameHidden).toBe(true);
    expect(shape([['x', e('all')], ['b', e('more')]]).frameHidden).toBe(false);
    expect(shape([['x', e('all')], ['a', e('simple')]]).frameHidden).toBe(false);
    expect(scopeShape(summarize([['x', e('all')]]), 'none', true).frameHidden).toBe(false); // the rows of a list show without a Setting
    expect(shape([]).frameHidden).toBe(false); // an old section with no Settings at all is untouched
  });
});

describe('ScopeStore', () => {
  it('publishes a new summary only when it changes, and tells its listeners once', () => {
    const st = createScopeStore();
    let calls = 0;
    const off = st.subscribe(() => calls++);
    expect(st.getSnapshot()).toBe(EMPTY_SUMMARY);
    st.set('a', e('simple'));
    expect(calls).toBe(1); // hasSimple stays true, but the total changed
    const after = st.getSnapshot();
    st.set('a', e('simple')); // the same entry again: nothing to say
    expect(calls).toBe(1);
    expect(st.getSnapshot()).toBe(after);
    st.set('b', e('more'));
    st.set('c', e('more'));
    expect(st.getSnapshot()).toMatchObject({ more: 2, total: 3 });
    st.set('b', e('more', { shown: true })); // a peek
    expect(st.getSnapshot().hiddenMore).toBe(1);
    st.set('b', null);
    st.set('c', null);
    st.set('zzz', null); // removing what was never there changes nothing
    expect(st.getSnapshot().more).toBe(0);
    off();
    const n = calls;
    st.set('d', e('all'));
    expect(calls).toBe(n); // unsubscribed
  });

  it('registering the same set in any order gives the same summary', () => {
    const a = createScopeStore();
    const b = createScopeStore();
    const items: [string, SettingEntry][] = [['1', e('simple')], ['2', e('more')], ['3', e('all')], ['4', e('more', { changed: true })]];
    for (const [k, v] of items) a.set(k, v);
    for (const [k, v] of [...items].reverse()) b.set(k, v);
    expect(a.getSnapshot()).toEqual(b.getSnapshot());
  });
});

describe('RootStore (the footnote data)', () => {
  const rep = (title: string, o: Partial<{ sectionHidden: boolean; sectionChanged: boolean; settingsHidden: boolean }> = {}) => ({ title, sectionHidden: false, sectionChanged: false, settingsHidden: false, ...o });

  it('nothing hidden: no footnote', () => {
    const r = createRootStore();
    r.report('props:paper', rep('Paper'));
    expect(r.getSnapshot()).toEqual({ sections: [], settings: false });
  });

  it('lists hidden sections in report order, marks changed ones, and notes hidden settings', () => {
    const r = createRootStore();
    r.report('props:glue', rep('Glue', { sectionHidden: true }));
    r.report('props:paper', rep('Paper', { settingsHidden: true }));
    r.report('props:height', rep('Height', { sectionHidden: true, sectionChanged: true }));
    expect(r.getSnapshot()).toEqual({ sections: [{ title: 'Glue', changed: false }, { title: 'Height', changed: true }], settings: true });
  });

  it('a late-mounting section is still listed in panel order when the root is given the order', () => {
    const order = ['props:paper', 'props:cut', 'props:glue', 'props:height'];
    const r = createRootStore(() => order);
    r.report('props:height', rep('Height', { sectionHidden: true }));
    r.report('props:glue', rep('Glue', { sectionHidden: true }));
    expect(r.getSnapshot().sections.map((s) => s.title)).toEqual(['Glue', 'Height']);
    r.report('props:paper', rep('Paper', { sectionHidden: true })); // mounted last, belongs first
    expect(r.getSnapshot().sections.map((s) => s.title)).toEqual(['Paper', 'Glue', 'Height']);
  });

  it('a scope that goes away (or reports null) leaves the footnote; listeners hear only real changes', () => {
    const r = createRootStore();
    let calls = 0;
    r.subscribe(() => calls++);
    r.report('a', rep('A', { sectionHidden: true }));
    expect(calls).toBe(1);
    r.report('a', rep('A', { sectionHidden: true })); // same
    expect(calls).toBe(1);
    r.report('b', rep('B')); // nothing hidden: the footnote data is unchanged
    expect(calls).toBe(1);
    r.report('a', null);
    expect(calls).toBe(2);
    expect(r.getSnapshot().sections).toEqual([]);
    r.report('zzz', null);
    expect(calls).toBe(2);
  });
});
