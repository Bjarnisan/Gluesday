import { describe, expect, it } from 'vitest';
import { useStore } from '../../state/store';
import { createProject, createTextLayer } from '../../model/factory';
import { applyProjectStyle } from '../styleSwitch';
import { STYLES, STYLE_CAPTURE, getStyle, legacyStyleFinish } from '../../model/styles';
import { setCardBackground } from '../../ui/ai/assetActions';

describe('applyProjectStyle', () => {
  it('is one undo step and undo names it in the status bar', () => {
    const p = createProject({ styleId: 'diorama' });
    p.layers.push(createTextLayer(p, 'NOEL'));
    useStore.getState().setProject(p, { resetHistory: true });
    expect(applyProjectStyle('diorama')).toBe(false); // already active: no history entry
    expect(useStore.getState().past).toHaveLength(0);

    expect(applyProjectStyle('zine')).toBe(true);
    const s = useStore.getState();
    expect(s.project.styleId).toBe('zine');
    expect(s.past).toHaveLength(1);
    expect(s.ui.status).toContain(getStyle('zine').name);

    s.undo();
    const u = useStore.getState();
    expect(u.project.styleId).toBe('diorama');
    expect(u.ui.status).toBe(`Undid: Style: ${getStyle('zine').name}`);
    u.redo();
    expect(useStore.getState().project.styleId).toBe('zine');
    expect(useStore.getState().ui.status).toBe(`Redid: Style: ${getStyle('zine').name}`);
  });

  it('a card picture survives a style switch, and clearing it gives the NEW style its own card back', () => {
    const paper = () => {
      const b = useStore.getState().project.background.paper;
      return { type: b.type, tint: b.tint };
    };
    // dark-blue diorama card -> white card under the picture (memo: the diorama card)
    useStore.getState().setProject(createProject({ styleId: 'diorama' }), { resetHistory: true });
    setCardBackground('a_pic');
    expect(paper().tint).toBeNull();
    // switch to the kindergarten style (green construction card): still printable white card
    applyProjectStyle('kindergarten');
    expect(useStore.getState().project.background.imageAssetId).toBe('a_pic');
    expect(paper()).toEqual({ type: 'cardstock', tint: null });
    // clearing the picture: kindergarten's green construction card, not diorama's blue
    setCardBackground(null);
    const kg = getStyle('kindergarten').background!.paper!;
    expect(paper()).toEqual({ type: kg.type, tint: kg.tint });

    // printable card (no swap memo) -> dark style -> clearing restores the dark style's card
    useStore.getState().setProject(createProject({ styleId: 'zine' }), { resetHistory: true });
    setCardBackground('a_pic');
    applyProjectStyle('diorama');
    expect(paper().tint).toBeNull();
    setCardBackground(null);
    const di = getStyle('diorama').background!.paper!;
    expect(paper()).toEqual({ type: di.type, tint: di.tint });
  });

  it('[RV3] an untouched old card (legacy camera, no capture) follows every style switch and nothing is reported kept', () => {
    for (const from of STYLES)
      for (const to of [STYLES[(STYLES.indexOf(from) + 1) % STYLES.length], STYLES[(STYLES.indexOf(from) + 5) % STYLES.length]]) {
        const p = createProject({ styleId: from.id });
        const { capture: _c, ...rest } = p.finish;
        void _c;
        p.finish = { ...rest, ...legacyStyleFinish(from.id) };
        useStore.getState().setProject(p, { resetHistory: true });
        applyProjectStyle(to.id);
        const s = useStore.getState();
        expect(s.project.finish.capture, `${from.id}->${to.id}`).toEqual(STYLE_CAPTURE[to.id as keyof typeof STYLE_CAPTURE]);
        expect(s.ui.status, `${from.id}->${to.id}`).not.toMatch(/kept/);
        s.undo();
        expect(useStore.getState().project.finish, `${from.id}->${to.id} undo`).toEqual(p.finish);
      }
  });

  it('undo drops selected pieces that no longer exist', () => {
    const p = createProject();
    useStore.getState().setProject(p, { resetHistory: true });
    const t = createTextLayer(p, 'JOY');
    useStore.getState().updateProject((d) => void d.layers.push(t), { label: 'Add lettering' });
    useStore.getState().select([t.id]);
    useStore.getState().undo();
    expect(useStore.getState().selection).toEqual([]);
  });
});
