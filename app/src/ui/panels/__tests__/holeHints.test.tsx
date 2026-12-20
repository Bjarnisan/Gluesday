/**
 * The Holes chips of the Cut section (Auto / Cut out / Leave): the hint of each chip says what it does with the
 * chosen cut tool, in plain words ("needs a knife really" is gone). Scissors reach a hole with a slit, a fold or a
 * poke; a knife or a laser cuts it directly; the tools that cannot cut holes keep them filled on Auto.
 */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
// These tests pin the ALL SETTINGS panel (every row, in order); Simple hides some rows by design (UI-79), covered by simpleSweep.test.tsx.
import { LevelOverride } from '../../level/useInterfaceLevel';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k) },
    configurable: true,
    writable: true,
  });
});
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));

import { CutSection, holeChipHints } from '../LookSections';
import { CUT_TOOLS } from '../../../model/cutTools';
import { createProject, createTextLayer } from '../../../model/factory';
import type { CutToolId } from '../../../model/types';

const AUTO_CAN = 'Cuts out the holes this hand would bother with: more skill, smaller holes';
const AUTO_CANNOT = 'Holes stay filled with this tool';
const CUT_SCISSORS = 'Cuts out every hole the way this hand would: a slit in from the edge, a fold, or a poke with the tip';
const CUT_CAN = 'Cuts out every hole';
const CUT_CANNOT = 'Cuts out every hole, as well as this tool can';

describe('hole chip hints', () => {
  it('scissors: Auto picks the holes this hand would bother with; Cut out names the three ways in', () => {
    const h = holeChipHints('scissors');
    expect(h.auto).toBe(AUTO_CAN);
    expect(h.cut).toBe(CUT_SCISSORS);
    expect(h.fill).toBe('Leave the paper inside holes');
  });

  it('a knife and a laser cut every hole directly', () => {
    for (const t of ['knife', 'laser'] as CutToolId[]) {
      expect(holeChipHints(t).auto, t).toBe(AUTO_CAN);
      expect(holeChipHints(t).cut, t).toBe(CUT_CAN);
    }
  });

  it('the tools that cannot cut holes keep them filled on Auto and cut them as well as they can', () => {
    for (const t of ['torn', 'burned', 'folded', 'pinking', 'deckle'] as CutToolId[]) {
      expect(holeChipHints(t).auto, t).toBe(AUTO_CANNOT);
      expect(holeChipHints(t).cut, t).toBe(CUT_CANNOT);
    }
  });

  it('follows the tool table: every tool gets one of the texts, matching its canCutHoles', () => {
    for (const t of CUT_TOOLS) {
      const h = holeChipHints(t.id);
      expect(h.auto, t.id).toBe(t.canCutHoles ? AUTO_CAN : AUTO_CANNOT);
      expect(h.cut, t.id).toBe(t.id === 'scissors' ? CUT_SCISSORS : t.canCutHoles ? CUT_CAN : CUT_CANNOT);
      for (const text of Object.values(h)) expect(text, t.id).not.toMatch(/needs a knife|rarely|\(/);
    }
  });
});

describe('the Holes chips in the Cut section', () => {
  function chipTitles(tool: CutToolId): Record<string, string> {
    const p = createProject({ styleId: 'cutglue' });
    const txt = createTextLayer(p, 'NOEL');
    txt.look = { ...txt.look, cut: { ...(txt.look.cut ?? {}), tool } };
    const html = renderToStaticMarkup(<LevelOverride level="all"><CutSection project={{ ...p, layers: [txt] }} layers={[txt]} /></LevelOverride>);
    const out: Record<string, string> = {};
    for (const label of ['Auto', 'Cut out', 'Leave']) {
      const m = new RegExp(`title="([^"]*)"[^>]*>(?:<[^>]*>)*<span class="pk-chip-label">${label}</span>`).exec(html);
      out[label] = (m?.[1] ?? '').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"');
    }
    return out;
  }

  it('with scissors', () => {
    expect(chipTitles('scissors')).toEqual({ Auto: AUTO_CAN, 'Cut out': CUT_SCISSORS, Leave: 'Leave the paper inside holes' });
  });

  it('with a tool that cannot cut holes (torn)', () => {
    expect(chipTitles('torn')).toEqual({ Auto: AUTO_CANNOT, 'Cut out': CUT_CANNOT, Leave: 'Leave the paper inside holes' });
  });

  it('with a knife', () => {
    expect(chipTitles('knife')).toEqual({ Auto: AUTO_CAN, 'Cut out': CUT_CAN, Leave: 'Leave the paper inside holes' });
  });
});
