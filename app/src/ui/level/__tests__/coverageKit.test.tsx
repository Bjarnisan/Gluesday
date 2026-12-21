/**
 * The coverage runner's own rules, on synthetic markup and on the good fixture: each rule catches what it is for and lets a
 * correct surface through, so a lane's fixture failing means the surface, not the runner.
 */
import { describe, expect, it } from 'vitest';
import { LevelOverride } from '../useInterfaceLevel';
import { Setting } from '../Setting';
import { Section } from '../../panels/controls';
import {
  analyzeSurface,
  chipAndFoldSections,
  disabledByHidden,
  emptySections,
  isOrderedSubset,
  parseMarkup,
  renderToStaticMarkup,
  settingLabels,
  textOfMarkup,
  uncoveredControls,
} from './coverageKit';
import { surface as good } from './surfaces/_selftest';
import { BUDGET_MODE, MAX_SIMPLE_SHARE, SHARE_FROM_ALL_COUNT, TARGETS, checkBudget, targetFor } from '../budgets';

describe('parseMarkup', () => {
  it('builds elements with attributes, ancestors, text and void elements', () => {
    const els = parseMarkup('<div class="a b" data-level="more"><label>Age <input type="range" min="0"/></label><button disabled="" title="Why &amp; how">Go</button></div>');
    expect(els.map((e) => e.tag)).toEqual(['div', 'label', 'input', 'button']);
    expect(els[0].attrs).toEqual({ class: 'a b', 'data-level': 'more' });
    expect(els[0].text).toBe('Age Go');
    expect(els[2].ancestors.map((a) => a.tag)).toEqual(['div', 'label']);
    expect(els[3].attrs.title).toBe('Why & how');
    expect(els[3].attrs.disabled).toBe('');
    expect(textOfMarkup('<b>x</b> &amp; <i>y</i>')).toBe('x & y');
  });
});

describe('rules', () => {
  it('uncovered: a control outside any [data-level] / [data-level-chrome] is named; marked and kit-chrome ones are fine', () => {
    const els = parseMarkup('<div><button>bare</button><div data-level="simple"><button>ok</button></div><div data-level-chrome="chip"><button>chip</button></div><header class="pk-panel-head"><button>caret</button></header><p>text</p></div>');
    expect(uncoveredControls(els).map((e) => e.text)).toEqual(['bare']);
  });

  it('uncovered: roles and tab stops count as controls', () => {
    const els = parseMarkup('<div role="switch" aria-checked="false">s</div><span tabindex="0">t</span><span tabindex="-1">n</span><a href="#x">l</a><a>no</a><input type="hidden"/>');
    expect(uncoveredControls(els).map((e) => e.tag + (e.attrs.role ? ':' + e.attrs.role : ''))).toEqual(['div:switch', 'span', 'a']);
  });

  it('order: Simple must be an ordered subset of All', () => {
    expect(isOrderedSubset(['a', 'c'], ['a', 'b', 'c'])).toBe(true);
    expect(isOrderedSubset([], ['a'])).toBe(true);
    expect(isOrderedSubset(['c', 'a'], ['a', 'b', 'c'])).toBe(false);
    expect(isOrderedSubset(['z'], ['a'])).toBe(false);
    const r = analyzeSurface({ id: 'x' }, { simple: '<div data-level="simple">B</div><div data-level="simple">A</div>', all: '<div data-level="simple">A</div><div data-level="simple">B</div>' });
    expect(r.findings.some((f) => f.rule === 'order')).toBe(true);
  });

  it('settingLabels reads each wrapper in order', () => {
    expect(settingLabels(parseMarkup('<div data-level="simple"><label>Print</label></div><div data-level="more"><label>Age</label></div>'))).toEqual(['Print', 'Age']);
  });

  it('empty section: a frame with no control in its body at Simple', () => {
    const bad = parseMarkup('<section class="pk-panel pp-section "><header class="pk-panel-head"><h3>Cut</h3><button>Reset</button></header><div class="pk-panel-body"></div></section>');
    expect(emptySections(bad)).toHaveLength(1);
    const ok = parseMarkup('<section class="pk-panel pp-section "><header class="pk-panel-head"><h3>Cut</h3></header><div class="pk-panel-body"><div data-level="simple"><button>x</button></div></div></section>');
    expect(emptySections(ok)).toHaveLength(0);
    const folded = parseMarkup('<section class="pk-panel pp-section  is-collapsed"><div class="pk-panel-body"></div></section>');
    expect(emptySections(folded)).toHaveLength(0);
    const note = parseMarkup('<section class="pk-panel pk-tone-note pp-section "><div class="pk-panel-body"><p>note</p></div></section>');
    expect(emptySections(note)).toHaveLength(0);
  });

  it('chip and fold: a section with both a chip and a <details> or Camera "More..." is flagged', () => {
    const both = parseMarkup('<section class="pk-panel"><div data-level-chrome="chip"><button data-level-chip="x">3 more</button></div><details><summary>Room</summary></details></section>');
    expect(chipAndFoldSections(both)).toHaveLength(1);
    const cam = parseMarkup('<section class="pk-panel"><button data-level-chip="x">3 more</button><button class="sc-cap-more">More...</button></section>');
    expect(chipAndFoldSections(cam)).toHaveLength(1);
    expect(chipAndFoldSections(parseMarkup('<section class="pk-panel"><details><summary>Room</summary></details></section>'))).toHaveLength(0);
    expect(chipAndFoldSections(parseMarkup('<section class="pk-panel"><button data-level-chip="x">3 more</button></section>'))).toHaveLength(0);
  });

  it('disabled by hidden: a reason that names a hidden label is flagged unless a peek link sits in the same row', () => {
    const els = parseMarkup('<div data-level="simple"><button disabled="" title="Turn on White balance first">Warmth</button></div>');
    expect(disabledByHidden(els, ['White balance'])).toHaveLength(1);
    expect(disabledByHidden(els, ['Exposure'])).toHaveLength(0);
    const linked = parseMarkup('<div data-level="simple"><button disabled="" title="Turn on White balance first">Warmth</button><a data-level-peek-link="render:mood" href="#">change in Mood</a></div>');
    expect(disabledByHidden(linked, ['White balance'])).toHaveLength(0);
  });
});

describe('budgets', () => {
  it('the ceilings of section 7 are there, once each', () => {
    const ids = TARGETS.map((t) => t.surface);
    expect(new Set(ids).size).toBe(ids.length);
    expect(targetFor('props:image')?.simple).toBe(12); // 11 + Height on depth styles (owner answer interface-height-simple)
    expect(targetFor('render')?.simple).toBe(12);
    expect(targetFor('dialog:mat')?.simple).toBe(18);
    expect(targetFor('menubar')?.simple).toBe(12);
    expect(targetFor('statusbar')?.simple).toBe(3);
    expect(targetFor('toolstrip')?.simple).toBe(8);
    expect(targetFor('viewbar')?.simple).toBe(6);
    expect(TARGETS.length).toBeGreaterThanOrEqual(30);
  });

  it('over the ceiling, over half of All, and more than All are all findings; a good count is none', () => {
    expect(checkBudget('props:image', 12, 24)).toEqual([]); // (12 of 23 would be over half of All: the share rule still applies)
    expect(checkBudget('props:image', 13, 30).map((f) => f.message).join()).toMatch(/ceiling is 12/);
    expect(checkBudget('props:tape', 5, 9)).toEqual([]); // under 10 controls in All: no share rule
    expect(SHARE_FROM_ALL_COUNT).toBe(10);
    expect(MAX_SIMPLE_SHARE).toBe(0.5);
    expect(checkBudget('props:glue', 4, 10)).toEqual([]);
    expect(checkBudget('props:glue', 4, 7)).toEqual([]);
    expect(checkBudget('unknown', 6, 10).map((f) => f.message).join()).toMatch(/more than 50 percent/);
    expect(checkBudget('unknown', 6, 5).map((f) => f.message).join()).toMatch(/more than All/);
  });

  it('is a gate now (every surface firstcard.mjs counts is within its ceiling at both viewport sizes)', () => {
    expect(BUDGET_MODE).toBe('fail');
  });
});

describe('a correct surface passes every rule (the self-test fixture)', () => {
  it('good fixture: no findings; Simple shows 2 of 5 Settings, in the same order as All', () => {
    const at = (level: 'simple' | 'all') => renderToStaticMarkup(<LevelOverride level={level}>{good.render()}</LevelOverride>);
    const r = analyzeSurface(good, { simple: at('simple'), all: at('all') });
    expect(r.findings).toEqual([]);
    expect(r.simpleLabels).toHaveLength(2);
    expect(r.allLabels).toHaveLength(6); // Print, Paper colour, Age, Wrinkles, Dust, Raise (Height is a section of All only)
    expect(isOrderedSubset(r.simpleLabels, r.allLabels)).toBe(true);
    expect(r.simpleCount).toBe(2);
    expect(r.allCount).toBe(6);
  });

  it('good fixture: the Simple footnote and the hidden Height section are what the design says (no frame for Height)', () => {
    const simple = renderToStaticMarkup(<LevelOverride level="simple">{good.render()}</LevelOverride>);
    expect(simple).toContain('Paper');
    expect(simple).not.toContain('>Height<');
    expect(simple).not.toContain('Dust');
    const all = renderToStaticMarkup(<LevelOverride level="all">{good.render()}</LevelOverride>);
    expect(all).toContain('>Height<');
    expect(all).toContain('Dust');
  });

  it('a surface that forgets to wrap a control in a Setting is caught by name', () => {
    const bad = (level: 'simple' | 'all') =>
      renderToStaticMarkup(
        <LevelOverride level={level}>
          <Section title="Cut" id="cut" level="simple">
            <Setting level="simple"><button>wrapped</button></Setting>
            <button>forgotten</button>
          </Section>
        </LevelOverride>,
      );
    const r = analyzeSurface({ id: 'selftest:bad' }, { simple: bad('simple'), all: bad('all') });
    const unc = r.findings.filter((f) => f.rule === 'uncovered');
    expect(unc.length).toBeGreaterThanOrEqual(1);
    expect(unc[0].message).toContain('forgotten');
    expect(unc.some((f) => f.message.includes('wrapped'))).toBe(false);
  });
});
