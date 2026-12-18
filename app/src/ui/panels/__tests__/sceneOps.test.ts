/**
 * Render tab store ops: undo granularity (preset = 1 step, LightPad drag = 1 step, slider drags
 * coalesce), capacity, old cards, presets leave the camera alone, resets, style switch.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { useStore } from '../../../state/store';
import type { Project } from '../../../model/types';
import { DEFAULT_LIGHTING, createProject, projectScene, styleScene } from '../../../model/factory';
import { changedSections, getPreset, sceneLights, sectionEquals } from '../../../model/scene';
import { captureWhiteBalance, featuresThrough, legacyMirror, resolveCapture, whiteBalanceChoice } from '../../../model/capture';
import { STYLE_CAPTURE, legacyStyleFinish } from '../../../model/captureStyles';
import { applyProjectStyle } from '../../../project/styleSwitch';
import {
  addLight,
  applyScenePreset,
  lightGesture,
  lightKey,
  newCaptureVariation,
  pickCaptureMode,
  remove,
  resetScene,
  setCamera,
  setCapture,
  setLight,
  setMood,
  setPaperLook,
  setRoom,
  setWhiteBalance,
  type CameraPatch,
} from '../scene/sceneOps';
import { cameraLayout, coalesceKey, nextSeed, undoLabel } from '../scene/captureUi';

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
    setCapture({ mode: 'scanner', scanner: { noise: 0.4 } }, 'Camera: Scanner');
    setCamera({ showSurface: true, surface: 'felt' }, 'Camera');
    setPaperLook({ paperTexture: 1.7, handling: 0.1 }, 'Paper');
    const f = { ...st().project.finish };
    applyScenePreset('studio');
    expect(st().project.finish).toEqual(f);
    expect(st().project.background.surface).toBe('felt');
    const pre = getPreset('studio').lighting;
    for (const sec of ['lights', 'room', 'mood'] as const) expect(sectionEquals(scene(), { ...scene(), lighting: pre }, sec)).toBe(true);
    // the preset's photographer comes with it (lead decision: on in photo presets except Studio)
    expect(st().project.lighting.rig!.photographer).toBe(false);
    // the scan check reads the capture (resolveCapture), not the legacy finish.mode
    expect(st().ui.status).toMatch(/the Scanner still lights the card with its own lamp/);
  });

  it("resets: one section, or everything back to the style's scene in one step", () => {
    applyScenePreset('candlelight');
    setCapture({ camera: { noise: 0.9 } }, 'Digital camera: Noise', 'scene:capture:camera.noise');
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

// ---- capture modes [RV3]

/** A card saved before capture modes: the style's scene with its LEGACY camera, no capture block. */
function oldCard(styleId: string): Project {
  const p = createProject({ styleId });
  const { capture: _c, ...rest } = p.finish;
  void _c;
  p.finish = { ...rest, ...legacyStyleFinish(styleId) };
  return p;
}
const changed = () => changedSections(scene(), styleScene(st().project.styleId), st().project.styleId);

describe('capture ops', () => {
  it('setCapture merges a patch into the current capture (old cards get their derived block), one undo step, slider drags coalesce', () => {
    st().setProject(oldCard('zine'), { resetHistory: true });
    expect(st().project.finish.capture).toBeUndefined();
    setCapture({ scanner: { dust: 0.5 } }, 'Dust', 'scene:capture:dust');
    setCapture({ scanner: { dust: 0.6 } }, 'Dust', 'scene:capture:dust');
    const f = st().project.finish;
    expect(st().past).toHaveLength(1);
    expect(f.capture!.mode).toBe('scanner');
    expect(f.capture!.scanner).toEqual({ ...resolveCapture(oldCard('zine').finish).scanner, dust: 0.6 });
    expect([f.mode, f.vignette, f.grain]).toEqual(['scan', 0.1, 0.35]); // mirror
    st().undo();
    expect(st().project.finish.capture).toBeUndefined();

    // a mode switch keeps the other blocks; junk is clamped; the mirror follows
    setCapture({ mode: 'film', film: { grain: 7, stamp: { show: true } } }, 'Camera: Film');
    const g = st().project.finish;
    expect(g.capture!.mode).toBe('film');
    expect(g.capture!.film.grain).toBe(1);
    expect(g.capture!.film.stamp.show).toBe(true);
    expect(g.capture!.film.stamp.date).toBe('1998-12-24');
    expect({ mode: g.mode, vignette: g.vignette, grain: g.grain }).toEqual(legacyMirror(g.capture!));
    expect(resolveCapture(g)).toBe(g.capture);
    expect(changed()).toContain('camera');
  });

  it('setWhiteBalance: one control for both fields; device on an old card is a Mood change, not a Camera change', () => {
    st().setProject(oldCard('diorama'), { resetHistory: true });
    expect(changed()).toEqual([]);
    setWhiteBalance('device');
    expect(st().past).toHaveLength(1);
    expect(captureWhiteBalance(st().project.finish)).toBe('device');
    expect(st().project.lighting.rig!.autoWhiteBalance).toBe(true);
    expect(changed()).toEqual(['mood']);
    setWhiteBalance('manual');
    expect(captureWhiteBalance(st().project.finish)).toBe('mood');
    expect(st().project.lighting.rig!.autoWhiteBalance).toBe(false);
    expect(whiteBalanceChoice(resolveCapture(st().project.finish), st().project.lighting.rig)).toBe('manual');
    setWhiteBalance('mood');
    expect(whiteBalanceChoice(resolveCapture(st().project.finish), st().project.lighting.rig)).toBe('mood');
    expect(changed()).toEqual([]);

    // a classic card (no rig): 'mood' leaves it classic, 'manual' needs (creates) the rig
    const p = oldCard('diorama');
    p.lighting = { ...DEFAULT_LIGHTING };
    st().setProject(p, { resetHistory: true });
    setWhiteBalance('mood');
    expect(st().project.lighting.rig).toBeUndefined();
    expect(st().project.finish).toEqual(p.finish);
    setWhiteBalance('manual');
    expect(st().project.lighting.rig!.autoWhiteBalance).toBe(false);
  });

  it('setCamera writes only the table, the surface and the photographer: never mode, vignette or grain', () => {
    // an old card: the table is a camera edit, the card stays capture-less
    st().setProject(oldCard('diorama'), { resetHistory: true });
    const old = st().project.finish;
    setCamera({ showSurface: true }, 'Show table');
    expect(st().project.finish.capture).toBeUndefined();
    expect([st().project.finish.mode, st().project.finish.vignette, st().project.finish.grain]).toEqual([old.mode, old.vignette, old.grain]);
    expect(changed()).toEqual(['camera']);

    st().setProject(createProject({ styleId: 'diorama' }), { resetHistory: true });
    const before = st().project.finish;
    const cap = before.capture!;
    setCamera({ showSurface: true }, 'Show table');
    expect(st().project.finish.showSurface).toBe(true);
    expect(st().project.finish.capture).toBe(cap); // the table is not the capture
    // legacy fields smuggled in (an old caller): ignored, the capture and its mirror are untouched
    setCamera({ mode: 'scan', vignette: 0.9, grain: 0.9, surface: 'linen' } as CameraPatch, 'Camera');
    const f = st().project.finish;
    expect([f.mode, f.vignette, f.grain]).toEqual([before.mode, before.vignette, before.grain]);
    expect(f.capture).toBe(cap);
    expect(st().project.background.surface).toBe('linen');
    // the photographer (Camera ▸ More) is stored in the rig; one undo step
    const n = st().past.length;
    setCamera({ photographer: false }, 'Photographer out');
    expect(st().project.lighting.rig!.photographer).toBe(false);
    expect(st().past).toHaveLength(n + 1);
    expect(st().past[n].label).toBe('Photographer out');
    expect(st().project.finish).toBe(f);
  });

  it('setCapture writes the capture AND its legacy mirror; a slider drag is one undo step named "Film: Grain"', () => {
    setCapture({ mode: 'film' }, 'Camera: Film');
    const L = cameraLayout(resolveCapture(st().project.finish), st().project.finish, featuresThrough('A'), 'mood');
    const grain = L.primary.find((c) => c.id === 'film.grain')!;
    expect(grain.kind).toBe('slider');
    const n = st().past.length;
    for (let i = 0; i <= 14; i++) if (grain.kind === 'slider') setCapture(grain.patch(0.2 + i * 0.05), undoLabel(L, grain, 0.2 + i * 0.05), coalesceKey(grain));
    expect(st().past).toHaveLength(n + 1);
    expect(st().past[n].label).toBe('Film: Grain');
    const f = st().project.finish;
    expect(f.capture!.film.grain).toBeCloseTo(0.9, 5);
    expect({ mode: f.mode, vignette: f.vignette, grain: f.grain }).toEqual(legacyMirror(f.capture!));
    // a chip is one step, labelled by its option
    const stock = L.typeRow!;
    setCapture(stock.patch('tungsten'), undoLabel(L, stock, 'tungsten'));
    expect(st().past.at(-1)!.label).toBe('Film: Tungsten');
    // the chip's preset (absolute): the tungsten halo, calmer than before (0.6) so blacks stay black
    expect(st().project.finish.capture!.film).toMatchObject({ stock: 'tungsten', halation: 0.35, grain: 0.45 });
  });

  it('pickCaptureMode: one step "Camera: <look>", a shipped type, no step for the current look', () => {
    const A = featuresThrough('A');
    const n = st().past.length;
    pickCaptureMode('camera', A); // already the diorama's look
    expect(st().past).toHaveLength(n);
    pickCaptureMode('film', A);
    expect(st().past).toHaveLength(n + 1);
    expect(st().past[n].label).toBe('Camera: Film');
    expect(resolveCapture(st().project.finish).mode).toBe('film');
    // a stored type this build cannot draw (the toy camera is phase C) is replaced by the first shipped one
    setCapture({ mode: 'scanner', film: { stock: 'toy' } }, 'x');
    pickCaptureMode('film', A);
    expect(resolveCapture(st().project.finish).film.stock).toBe('colour');
    // with every feature shipped it is kept
    setCapture({ mode: 'scanner', film: { stock: 'toy' } }, 'x');
    pickCaptureMode('film', featuresThrough('C'));
    expect(resolveCapture(st().project.finish).film.stock).toBe('toy');
  });

  it('New variation: a new seed (deterministic, never 0), one undo step', () => {
    const s0 = resolveCapture(st().project.finish).seed;
    const n = st().past.length;
    newCaptureVariation();
    const s1 = resolveCapture(st().project.finish).seed;
    expect(st().past).toHaveLength(n + 1);
    expect(st().past[n].label).toBe('Camera: New variation');
    expect(s1).toBe(nextSeed(s0));
    expect(s1).not.toBe(s0);
    const seen = new Set<number>([s1]);
    let s = s1;
    for (let i = 0; i < 200; i++) {
      s = nextSeed(s);
      expect(s).toBeGreaterThanOrEqual(1);
      expect(s).toBeLessThanOrEqual(65535);
      seen.add(s);
    }
    expect(seen.size).toBeGreaterThan(190);
  });

  it('setWhiteBalance writes both fields in ONE undo step, and undo restores both', () => {
    setWhiteBalance('device');
    const n = st().past.length;
    const before = { wb: captureWhiteBalance(st().project.finish), auto: st().project.lighting.rig!.autoWhiteBalance };
    expect(before).toEqual({ wb: 'device', auto: true });
    setWhiteBalance('manual'); // device -> manual: capture 'mood' AND rig.autoWhiteBalance false
    expect(st().past).toHaveLength(n + 1);
    expect(st().past[n].label).toBe('White balance: Set by hand');
    expect({ wb: captureWhiteBalance(st().project.finish), auto: st().project.lighting.rig!.autoWhiteBalance }).toEqual({ wb: 'mood', auto: false });
    st().undo();
    expect({ wb: captureWhiteBalance(st().project.finish), auto: st().project.lighting.rig!.autoWhiteBalance }).toEqual(before);
  });

  it('a Mood reset restores the white balance, a Camera reset does not', () => {
    setCapture({ mode: 'film' }, 'Camera: Film');
    setWhiteBalance('device');
    resetScene('camera');
    expect(st().project.finish.capture).toEqual({ ...STYLE_CAPTURE.diorama, whiteBalance: 'device' });
    expect(changed()).toEqual(['mood']);
    resetScene('mood');
    expect(captureWhiteBalance(st().project.finish)).toBe('mood');
    expect(st().project.finish.capture).toEqual(STYLE_CAPTURE.diorama);
    expect(changed()).toEqual([]);
  });

  it("a preset writes 'mood' and leaves the rest of the capture alone", () => {
    setCapture({ mode: 'film', film: { stock: 'bw' } }, 'Camera: Film');
    const before = st().project.finish;
    applyScenePreset('studio');
    expect(st().project.finish).toBe(before); // already 'mood': nothing written
    setWhiteBalance('device');
    const dev = st().project.finish;
    applyScenePreset('candlelight');
    const f = st().project.finish;
    expect(captureWhiteBalance(f)).toBe('mood');
    expect({ ...f.capture!, whiteBalance: 'device' }).toEqual(dev.capture);
    expect([f.mode, f.vignette, f.grain, f.showSurface]).toEqual([dev.mode, dev.vignette, dev.grain, dev.showSurface]);
    // an old card stays capture-less through a preset
    st().setProject(oldCard('zine'), { resetHistory: true });
    const old = st().project.finish;
    applyScenePreset('studio');
    expect(st().project.finish).toBe(old);
  });

  it('a style switch moves an untouched (old or new) camera and keeps a touched one', () => {
    // an untouched OLD card: the legacy camera is the style's, it follows the new style
    st().setProject(oldCard('diorama'), { resetHistory: true });
    applyProjectStyle('scrapbook');
    expect(st().project.finish.capture).toEqual(STYLE_CAPTURE.scrapbook);
    expect(st().project.finish.showSurface).toBe(true);
    expect(st().ui.status).not.toMatch(/camera/);
    // ... also after 'Like the real device' (a Mood choice: kept, the camera still follows)
    st().setProject(oldCard('diorama'), { resetHistory: true });
    setWhiteBalance('device');
    applyProjectStyle('rustic');
    expect(st().project.finish.capture).toEqual({ ...STYLE_CAPTURE.rustic, whiteBalance: 'device' });
    // a touched old camera (its table) stays as it was, still capture-less
    st().setProject(oldCard('diorama'), { resetHistory: true });
    setCamera({ showSurface: true }, 'Show table');
    const f = st().project.finish;
    applyProjectStyle('victorian');
    expect(st().project.finish.capture).toBeUndefined();
    expect([st().project.finish.mode, st().project.finish.vignette, st().project.finish.grain]).toEqual([f.mode, f.vignette, f.grain]);
    expect(st().ui.status).toMatch(/camera/);
    // a touched NEW capture stays
    st().setProject(createProject({ styleId: 'cartoon' }), { resetHistory: true });
    setCapture({ mode: 'crt' }, 'Camera: Old TV');
    const crt = st().project.finish.capture;
    applyProjectStyle('tissue');
    expect(st().project.finish.capture).toEqual(crt);
  });
});
