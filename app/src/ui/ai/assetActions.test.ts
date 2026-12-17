import { describe, expect, it } from 'vitest';
import { useStore } from '../../state/store';
import { createProject } from '../../model/factory';
import { getStyle } from '../../model/styles';
import { normalizeProject } from '../../project/zip';
import type { AssetMeta } from '../../model/types';
import { aiMaskOf, paperSwapOf, setCardBackground } from './assetActions';

describe('aiMaskOf', () => {
  const meta = (id: string, kind: AssetMeta['kind'], createdAt: number, parentId?: string): AssetMeta => ({ id, kind, name: id, mime: 'image/png', width: 8, height: 8, createdAt, parentId });
  it("finds the generator's mask (the oldest) of an AI picture, and nothing for photos", () => {
    const assets: Record<string, AssetMeta> = {
      g: meta('g', 'generated', 1),
      cut: meta('cut', 'mask', 9, 'g'), // a piece cut from it later
      ai: meta('ai', 'mask', 2, 'g'),
      other: meta('other', 'mask', 1, 'p'),
      p: meta('p', 'source', 1),
    };
    expect(aiMaskOf({ assets }, 'g')).toBe('ai');
    expect(aiMaskOf({ assets }, 'p')).toBeNull();
    expect(aiMaskOf({ assets }, 'missing')).toBeNull();
    expect(aiMaskOf({ assets: { g: assets.g } }, 'g')).toBeNull();
  });
});

const paper = () => {
  const p = useStore.getState().project.background.paper;
  return { type: p.type, tint: p.tint };
};

describe('card background picture paper swap', () => {
  it('switches dark card to white, puts it back, and follows undo/redo', () => {
    const p = createProject({ styleId: 'diorama' }); // dark-blue card
    useStore.getState().setProject(p, { resetHistory: true });
    const own = paper();
    expect(own.tint).toBeTruthy();

    setCardBackground('a_pic');
    expect(paper().tint).toBeNull();
    expect(paperSwapOf(useStore.getState().project.background)?.from).toEqual(own);

    setCardBackground(null);
    expect(paper()).toEqual(own);

    // undo the removal: picture and white card again, and the memory with them
    useStore.getState().undo();
    expect(useStore.getState().project.background.imageAssetId).toBe('a_pic');
    expect(paper().tint).toBeNull();
    setCardBackground(null);
    expect(paper()).toEqual(own);
  });

  it('survives save + reopen (unknown keys are kept)', () => {
    const p = createProject({ styleId: 'diorama' });
    useStore.getState().setProject(p, { resetHistory: true });
    const own = paper();
    setCardBackground('a_pic');
    const reopened = normalizeProject(JSON.parse(JSON.stringify(useStore.getState().project)));
    useStore.getState().setProject(reopened, { resetHistory: true });
    setCardBackground(null);
    expect(paper()).toEqual(own);
  });

  it('a picture on a light card leaves the paper alone; a paper picked since is not undone', () => {
    const p = createProject({ styleId: 'diorama' });
    p.background = { ...p.background, paper: { ...p.background.paper, tint: '#f4efe2' } };
    useStore.getState().setProject(p, { resetHistory: true });
    setCardBackground('a_pic');
    expect(paper().tint).toBe('#f4efe2');
    setCardBackground(null);
    expect(paper().tint).toBe('#f4efe2');

    // dark card → swapped → the user picks kraft → removing the picture keeps kraft
    const q = createProject({ styleId: 'diorama' });
    useStore.getState().setProject(q, { resetHistory: true });
    setCardBackground('a_pic');
    useStore.getState().updateProject((d) => {
      d.background.paper.type = 'kraft';
    });
    setCardBackground(null);
    expect(paper().type).toBe('kraft');
  });

  it('older projects (no memory): falls back to the style card paper only when it would have been swapped', () => {
    const p = createProject({ styleId: 'diorama' });
    const sp = getStyle('diorama').background!.paper!;
    // what an earlier session's swap left behind
    p.background = { ...p.background, imageAssetId: 'a_pic', paper: { ...p.background.paper, tint: null } };
    useStore.getState().setProject(p, { resetHistory: true });
    setCardBackground(null);
    expect(paper()).toEqual({ type: sp.type, tint: sp.tint });
  });
});
