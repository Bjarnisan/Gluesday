/**
 * Render tab store ops: undo granularity (preset = 1 step, LightPad drag = 1 step, slider drags
 * coalesce), capacity, old cards, presets leave the camera alone, resets, style switch.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../../../state/store';
import { DEFAULT_LIGHTING, createProject, projectScene, styleScene } from '../../../model/factory';
import { getPreset, sceneLights, sectionEquals } from '../../../model/scene';
import { applyProjectStyle } from '../../../project/styleSwitch';
import { addLight, applyScenePreset, lightGesture, lightKey, remove, resetScene, setCamera, setLight, setMood, setPaperLook, setRoom } from '../scene/sceneOps';

const st = () => useStore.getState();
const scene = () => projectScene(st().project);

beforeEach(() => {
  st().setProject(createProject({ styleId: 'diorama' }), { resetHistory: true });
  // forget the store's last coalesce key (module state) so tests don't merge into each other
  st().updateProject((d) => void (d.name = 'Test'), { label: 'reset coalesce' });
  st().setProject(st().project, { resetHistory: true });
});

describe('undo granularity', () => {
  it('a preset is one undo step and undo restores the previous scene', () => {
    const before = st().project;
    applyScenePreset('snowy-day');
    expect(st().past).toHaveLength(1);
    expect(st().past[0].label).toBe('Scene: Snowy day');
    expect(st().project.lighting.rig!.presetId).toBe('snowy-day');
    expect(st().ui.status).toContain('Snowy day');
    st().undo();
    expect(st().project.lighting).toEqual(before.lighting);
    expect(st().project.finish).toEqual(before.finish);
  });

  it('a LightPad drag (many moves) is one undo step', () => {
    const before = st().project.lighting;
    const g = lightGesture('key');
    for (let i = 0; i < 12; i++) g.move({ azimuthDeg: 100 + i * 5, distanceMm: 1000 + i * 100 });
    expect(st().past).toHaveLength(1);
    expect(st().project.lighting.azimuthDeg).toBe(155);
    expect(st().project.lighting.rig!.key.distanceMm).toBe(2100);
    st().undo();
    expect(st().project.lighting).toEqual(before);
  });

  it('slider drags coalesce per light and field', () => {
    for (let k = 2000; k <= 4000; k += 250) setLight('key', { kelvin: k }, 'Light colour', lightKey('key', 'kelvin'));
    expect(st().past).toHaveLength(1);
    for (let v = 0.1; v < 0.5; v += 0.1) setLight('key', { softness: v }, 'Light softness', lightKey('key', 'soft'));
    expect(st().past).toHaveLength(2);
    setRoom({ reflection: 0.5 }, 'Reflections', 'scene:room:refl');
    setRoom({ reflection: 0.7 }, 'Reflections', 'scene:room:refl');
    setMood({ grade: 0.1 }, 'Warmth', 'scene:mood:grade');
    setPaperLook({ handling: 0.9 }, 'Handling marks', 'scene:paper:hand');
    expect(st().past).toHaveLength(5);
  });
});

describe('ops', () => {
  it('at most 4 lights: a refused add writes no undo step', () => {
    // the diorama scene has the main light + 2
    expect(addLight('candle')).toBeTruthy();
    expect(sceneLights(st().project.lighting)).toHaveLength(4);
    const n = st().past.length;
    expect(addLight('lamp')).toBeNull();
    expect(st().past).toHaveLength(n);
    expect(st().ui.status).toMatch(/Up to 4 lights/);
    remove('key'); // the main light stays
    expect(sceneLights(st().project.lighting)).toHaveLength(4);
  });

  it('the first edit of an old card creates its rig in that same undo step', () => {
    const p = createProject({ styleId: 'diorama' });
    p.lighting = { ...DEFAULT_LIGHTING };
    st().setProject(p, { resetHistory: true });
    setLight('key', { elevationDeg: 30 }, 'Move light');
    expect(st().project.lighting.rig).toBeDefined();
    expect(st().project.lighting.rig!.environmentId).toBe('plain');
    expect(st().past).toHaveLength(1);
    st().undo();
    expect(st().project.lighting.rig).toBeUndefined();
  });

  it('presets change lights, room and mood only: never the camera, the table or the paper look', () => {
    setCamera({ mode: 'scan', vignette: 0.6, grain: 0.4, showSurface: true, surface: 'felt' }, 'Camera');
    setPaperLook({ paperTexture: 1.7, handling: 0.1 }, 'Paper');
    const f = { ...st().project.finish };
    applyScenePreset('studio');
    expect(st().project.finish).toEqual(f);
    expect(st().project.background.surface).toBe('felt');
    const pre = getPreset('studio').lighting;
    for (const sec of ['lights', 'room', 'mood'] as const) expect(sectionEquals(scene(), { ...scene(), lighting: pre }, sec)).toBe(true);
    // the preset's photographer comes with it (lead decision: on in photo presets except Studio)
    expect(st().project.lighting.rig!.photographer).toBe(false);
    expect(st().ui.status).toMatch(/Scan camera/);
  });

  it("resets: one section, or everything back to the style's scene in one step", () => {
    applyScenePreset('candlelight');
    setCamera({ grain: 0.9 }, 'Grain');
    resetScene('lights');
    const def = styleScene('diorama');
    expect(sectionEquals(scene(), def, 'lights')).toBe(true);
    expect(sectionEquals(scene(), def, 'room')).toBe(false);
    const n = st().past.length;
    resetScene('all');
    expect(st().past).toHaveLength(n + 1);
    expect(scene()).toEqual(def);
  });
});

describe('style switch', () => {
  it('an untouched scene follows the new style; a hand-picked preset and table stay (one undo step)', () => {
    applyProjectStyle('kindergarten');
    expect(scene()).toEqual(styleScene('kindergarten'));

    st().setProject(createProject({ styleId: 'diorama' }), { resetHistory: true });
    applyScenePreset('snowy-day');
    setCamera({ surface: 'linen' }, 'Table surface');
    const n = st().past.length;
    applyProjectStyle('zine');
    expect(st().past).toHaveLength(n + 1);
    expect(st().project.lighting.rig!.presetId).toBe('snowy-day');
    expect(st().project.background.surface).toBe('linen');
    // the camera section was set by hand (the table): kept as a whole, so it stays a photo (zine scans)
    expect(styleScene('zine').finish.mode).toBe('scan');
    expect(st().project.finish.mode).toBe('photo');
    expect(st().ui.status).toMatch(/your own lights, room, mood and camera \(“Snowy day”\) kept/);
    st().undo();
    expect(st().project.styleId).toBe('diorama');
    expect(st().project.lighting.rig!.presetId).toBe('snowy-day');
  });

  it('a preset that switches the photographer off does not make the camera hand-picked (lead decisions 6, 8)', () => {
    applyScenePreset('studio');
    expect(st().project.lighting.rig!.photographer).toBe(false);
    applyProjectStyle('zine');
    // the camera still followed the style (zine scans), only lights / room / mood were kept
    expect(st().project.finish).toMatchObject(styleScene('zine').finish);
    expect(st().ui.status).toMatch(/your own lights, room and mood \(“Studio”\) kept/);
  });

  it('a kept hand-picked mood is named by its chip, and the preset tile follows the new lights and room', () => {
    setMood({ grade: -0.35 }, 'Mood: Frosty');
    applyProjectStyle('cartoon');
    const r = st().project.lighting.rig!;
    expect(r.grade).toBe(-0.35);
    expect(r.presetId).toBe(styleScene('cartoon').lighting.rig!.presetId);
    expect(st().ui.status).toMatch(/your own mood \(“Frosty”\) kept/);
  });
});
