import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// node 26 has no usable localStorage
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} });

import { HistoryList, HistoryPanel, rowsFor, stepTime } from '../HistoryPanel';
import { useStore } from '../../../state/store';
import { createProject, startLoose } from '../../../model/factory';

const meta = (id: string, label: string, at = 0) => ({ id, label, at });

describe('HistoryPanel rows', () => {
  it('lists newest on top: undone steps, then the current one, then older ones, then the start', () => {
    const rows = rowsFor([meta('a', 'First'), meta('b', 'Second')], [meta('c', 'Third')], null);
    expect(rows.map((r) => r.label)).toEqual(['Third', 'Second', 'First', 'Start of the undo history']);
    expect(rows.map((r) => r.state)).toEqual(['undone', 'current', 'done', 'origin']);
    expect(rows.map((r) => r.offset)).toEqual([1, 0, -1, -2]);
  });

  it('says when older steps were not saved with the card', () => {
    const rows = rowsFor([meta('a', 'Only')], [], { undo: 5, redo: 0, reason: 'bytes' });
    expect(rows[rows.length - 1].label).toMatch(/weren’t saved/);
  });

  it('an empty history shows only the start row, marked current', () => {
    const rows = rowsFor([], [], null);
    expect(rows).toHaveLength(1);
    expect(rows[0].state).toBe('current');
  });

  it('renders one button per row, marks the current step and the undone ones', () => {
    const html = renderToStaticMarkup(<HistoryList rows={rowsFor([meta('a', 'Move')], [meta('b', 'Delete')], null)} onJump={() => {}} />);
    expect(html.match(/<button/g)).toHaveLength(3);
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('is-undone');
    expect(html.indexOf('Delete')).toBeLessThan(html.indexOf('Move'));
  });

  it('every row has a kind icon (aria-hidden, with a hidden word), and the start row has the flag', () => {
    const rows = rowsFor([meta('a', 'Move'), meta('b', 'Hide group “Sleigh”')], [meta('c', 'Delete'), meta('d', 'Frobnicate')], null);
    const html = renderToStaticMarkup(<HistoryList rows={rows} onJump={() => {}} />);
    expect(html.match(/<button/g)).toHaveLength(rows.length);
    expect(html.match(/data-testid="history-kind"/g)).toHaveLength(rows.length);
    const kinds = [...html.matchAll(/data-kind="(\w+)"/g)].map((m) => m[1]);
    expect(kinds).toEqual(['other', 'delete', 'visibility', 'move', 'start']);
    expect(html.match(/<svg[^>]*aria-hidden="true"/g)).toHaveLength(rows.length);
    expect(html).toContain('Removed');
    expect(html).toContain('Shown or hidden');
    // the icon is not a control: still one button per row and no nested interactive element
    expect(html).not.toMatch(/<button[^>]*>(?:(?!<\/button>).)*<(button|a|input|select)\b/s);
  });

  it('stepTime is empty for an unknown time', () => {
    expect(stepTime(0)).toBe('');
    expect(stepTime(null)).toBe('');
    expect(stepTime(Date.now())).toMatch(/\d/);
  });
});

describe('HistoryPanel with the store', () => {
  beforeEach(() => {
    useStore.getState().setProject(startLoose(createProject()));
  });

  it('shows the live undo steps by label, newest first', () => {
    const st = useStore.getState();
    st.updateProject((d) => void (d.name = 'a'), { label: 'Rename one' });
    st.updateProject((d) => void (d.name = 'b'), { label: 'Rename two' });
    // (static markup of a store hook shows the store's initial state, so the rows are built from the live lists)
    const { past, future } = useStore.getState();
    const metas = (l: typeof past) => l.map((e) => ({ id: e.id!, label: e.label, at: e.at ?? 0 }));
    const html = renderToStaticMarkup(<HistoryList rows={rowsFor(metas(past), metas(future), null)} onJump={() => {}} />);
    expect(typeof HistoryPanel).toBe('function');
    expect(html.indexOf('Rename two')).toBeGreaterThan(-1);
    expect(html.indexOf('Rename two')).toBeLessThan(html.indexOf('Rename one'));
  });

  it('clicking a row goes to that step (the jump the row asks for)', () => {
    const st = useStore.getState();
    st.updateProject((d) => void (d.name = 'a'), { label: 'Rename one' });
    st.updateProject((d) => void (d.name = 'b'), { label: 'Rename two' });
    const { past, future } = useStore.getState();
    const rows = rowsFor(past.map((e) => ({ id: e.id!, label: e.label, at: e.at ?? 0 })), future.map((e) => ({ id: e.id!, label: e.label, at: e.at ?? 0 })), null);
    const row = rows.find((r) => r.label === 'Rename one')!;
    useStore.getState().jumpBy(row.offset);
    expect(useStore.getState().project.name).toBe('a');
    const now = useStore.getState();
    const metas = (l: typeof now.past) => l.map((e) => ({ id: e.id!, label: e.label, at: e.at ?? 0 }));
    const start = rowsFor(metas(now.past), metas(now.future), null).find((r) => r.state === 'origin')!;
    useStore.getState().jumpBy(start.offset);
    expect(useStore.getState().project.name).not.toBe('a');
    expect(useStore.getState().future).toHaveLength(2);
  });
});
