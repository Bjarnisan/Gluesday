/** docs/GUI_CLARITY.md: the small changes that make the program easier to follow, each pinned by what a person would notice. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createProject, createShapeLayer, createTapeLayer } from '../../../model/factory';
import { SKILL_WORDS } from '../../../model/skill';
import { endCoalesce, useStore } from '../../../state/store';
import { TOOL_HINTS } from '../../viewport/shortcuts';
import { convexOverlap } from '../../panels/crossing';
import { jumpTargets, JumpStrip } from '../../panels/JumpStrip';
import { printCss, printSize } from '../printCard';
import { installStatusFeedback, isSpent, SETTLE_MS, stepMessage } from '../statusFeedback';

const st = () => useStore.getState();

describe('the status line keeps up with what happened', () => {
  let stop: () => void = () => undefined;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    const p = createProject();
    p.layers = [createShapeLayer(p, 'star')];
    st().setProject(p, { resetHistory: true });
    endCoalesce();
    st().select([]);
    st().setUi({ tool: 'select', status: 'Type your text in the panel on the right' });
    stop = installStatusFeedback();
    vi.advanceTimersByTime(1000);
  });
  afterEach(() => {
    stop();
    vi.useRealTimers();
  });
  const settle = () => vi.advanceTimersByTime(SETTLE_MS + 5);

  it('a step without a message of its own is named, with the way back', () => {
    st().updateProject((d) => void (d.layers[0].transform.x += 5), { label: 'Move' });
    settle();
    expect(st().ui.status).toBe('Move. Ctrl+Z takes it back.');
  });
  it('a message of the step itself wins, written before or after the step', () => {
    st().setUi({ status: 'Cut a star from paper' });
    st().updateProject((d) => void (d.layers[0].transform.x += 5), { label: 'Add Star' });
    settle();
    expect(st().ui.status).toBe('Cut a star from paper');
    vi.advanceTimersByTime(1000);
    st().updateProject((d) => void (d.layers[0].transform.x += 5), { label: 'Fix in place' });
    st().setUi({ status: 'Stuck down in place.' });
    settle();
    expect(st().ui.status).toBe('Stuck down in place.');
  });
  it('a busy computer (the announcement comes late) still keeps the step’s own message', () => {
    st().updateProject((d) => void (d.layers[0].transform.x += 5), { label: 'Add Star' });
    st().setUi({ status: 'Cut a star from paper' });
    vi.setSystemTime(Date.now() + 5000); // the clock runs on while the page is blocked
    settle();
    expect(st().ui.status).toBe('Cut a star from paper');
  });
  it('undo keeps its own line', () => {
    st().updateProject((d) => void (d.layers[0].transform.x += 5), { label: 'Move' });
    settle();
    vi.advanceTimersByTime(2000);
    st().undo();
    settle();
    expect(st().ui.status).toBe('Undid: Move');
  });
  it('picking a piece replaces a line that is over, not one that still matters', () => {
    st().select([st().project.layers[0].id]);
    settle();
    expect(st().ui.status).toBe(TOOL_HINTS.select);
    st().select([]);
    st().setUi({ status: 'Save failed: the disk is full' });
    vi.advanceTimersByTime(1000);
    st().select([st().project.layers[0].id]);
    settle();
    expect(st().ui.status).toBe('Save failed: the disk is full');
  });
  it('the words', () => {
    expect(stepMessage('New wobble…')).toBe('New wobble. Ctrl+Z takes it back.');
    expect(isSpent('Undid: Move')).toBe(true);
    expect(isSpent('Printing failed: no picture')).toBe(false);
  });
  it('the Select hint fits the bar (the old one was cut off after a third)', () => {
    expect(TOOL_HINTS.select.length).toBeLessThan(100);
  });
});

describe('print', () => {
  it('prints at the card’s real size and turns the paper with the card', () => {
    expect(printSize({ w: 1500, h: 2100 }, 300)).toEqual({ wMm: 127, hMm: 177.8 });
    expect(printCss({ wMm: 127, hMm: 177.8 })).toMatch(/size: portrait/);
    expect(printCss({ wMm: 177.8, hMm: 127 })).toMatch(/size: landscape/);
    expect(printCss({ wMm: 127, hMm: 177.8 })).toMatch(/width: 127mm; height: 177\.8mm; max-width: 100%; max-height: 100%/);
  });
});

describe('jump to a group of settings', () => {
  it('a shape: the four groups in panel order; the cut says what it is about', () => {
    const p = createProject();
    const html = renderToStaticMarkup(<JumpStrip layers={[createShapeLayer(p, 'star')]} />);
    expect(html).toContain('aria-label="Jump to a group of settings"');
    expect(html).toContain('data-level-chrome="nav"');
    expect([...html.matchAll(/<button[^>]*>([^<]+)</g)].map((m) => m[1])).toEqual(['Paper', 'Cut: neat or messy', 'Position', 'Glue']);
  });
  it('a strip of tape has a short panel: nothing to jump to', () => {
    const p = createProject();
    expect(jumpTargets([createTapeLayer(p, 100, 100, 0)])).toEqual([]);
  });
  it('the skill slider says which way is messy', () => {
    expect(SKILL_WORDS).toMatch(/Left: messy.*Right: neat/);
  });
});

describe('what a strip of tape crosses', () => {
  const box = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  it('overlap counts, touching and near misses do not, turned boxes included', () => {
    expect(convexOverlap(box(0, 0, 10, 10), box(5, 5, 10, 10))).toBe(true);
    expect(convexOverlap(box(0, 0, 10, 10), box(10, 0, 10, 10))).toBe(false);
    expect(convexOverlap(box(0, 0, 10, 10), [[14, 0], [20, 6], [14, 12], [8, 6]])).toBe(true);
    // the bounding boxes overlap, the shapes do not
    expect(convexOverlap(box(0, 0, 10, 10), [[20, 0], [32, 12], [20, 24], [8, 12]])).toBe(false);
  });
});
