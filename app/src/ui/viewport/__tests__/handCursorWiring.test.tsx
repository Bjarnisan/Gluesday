/**
 * SKL-60/63: the viewport root carries an inline hand cursor for the scissors (lasso), knife and hand (pan) tools,
 * following the project's skill; absent for other tools and when the 'Hand cursors' preference is off.
 * (Server render: zustand reads its INITIAL state there, so the test sets the tool on that object. No jsdom installed.)
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));
vi.mock('../../ai/actions', () => ({ openCuttingMat: () => undefined }));

import { Viewport } from '../Viewport';
import { useStore } from '../../../state/store';
import { useToolPrefs } from '../../panels/toolPrefs';
import { handCursorCss, handCursorSpec } from '../handCursor';

const setTool = (tool: string) => {
  (useStore.getInitialState().ui as { tool: string }).tool = tool;
};
const root = (): string => /<div class="viewport[^"]*"([^>]*)>/.exec(renderToStaticMarkup(<Viewport />))?.[1] ?? '';

describe('hand cursor wiring', () => {
  beforeEach(() => {
    useToolPrefs.getInitialState().handCursors = true;
  });

  it('applies an inline hand cursor for lasso/pan and none for text', () => {
    setTool('lasso');
    expect(root()).toContain('style="cursor:url(');
    setTool('pan');
    expect(root()).toContain('style="cursor:url(');
    setTool('text');
    expect(root()).not.toContain('style=');
  });

  it('is absent when the preference is off', () => {
    setTool('lasso');
    expect(root()).toContain('style="cursor:url(');
    useToolPrefs.getInitialState().handCursors = false;
    expect(root()).not.toContain('style=');
  });

  it('memoises per tool and rounded skill, and glue keeps its own ring', () => {
    expect(handCursorCss('lasso', 0.501)).toBe(handCursorCss('lasso', 0.499));
    expect(handCursorCss('lasso', 0)).toBe(handCursorSpec('scissors', 0).css);
    expect(handCursorCss('glue', 0)).toBeUndefined();
    expect(handCursorCss('select', 0)).toBeUndefined();
  });
});

