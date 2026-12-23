/**
 * Render defaults: the Cut & Glue default style, the styles' cut skill on the ladder, the blur policy of every
 * default, the skill seam's three read sites and the lettering colours (render defaults design B, C, F; gates G4,
 * G10, G11, G13, G19, G24).
 */
import { describe, expect, it, vi } from 'vitest';

// the demo card draws its photos on an OffscreenCanvas and waits for the engine: neither exists in node
vi.mock('../../engine/Engine', () => ({ engine: { whenIdle: () => Promise.resolve() } }));
vi.mock('../../harness/testImages', () => {
  const meta = (id: string, kind: string) => ({ id, kind, mime: 'image/png', width: 900, height: 900, createdAt: 0, name: id });
  return {
    ornamentPhoto: async () => ({ image: meta('a_orn', 'source'), mask: meta('a_orn_m', 'mask') }),
    treePhoto: async () => ({ image: meta('a_tree', 'source'), mask: meta('a_tree_m', 'mask') }),
  };
});

import type { CaptureSettings, Finish } from '../types';
import {
  CAMERA_BODY_PRESETS,
  DEFAULT_CAPTURE,
  LEGACY_SCAN_DEPTH_BLUR,
  activeBlocks,
  resolveCapture,
  scannerBlur,
  withCapture,
} from '../capture';
import {
  DEFAULT_STYLE_ID,
  LEGACY_STYLE_FINISH,
  LETTERING_PRESET_COLOURS,
  STYLES,
  STYLE_CAPTURE,
  STYLE_CAPTURE_SPEC,
  STYLE_IDS,
  STYLE_SKILL,
  colourContrast,
  getStyle,
  isCameraFromStyle,
  legacyStyleFinish,
  letteringPalette,
  letteringRestylePatch,
  styleCapture,
  styleCaptureFor,
  type StyleId,
} from '../styles';
import { LEGACY_STYLE_LIGHTING, STYLE_FINISH_EXTRA, STYLE_SCENES } from '../sceneData';
import { applyStyle, createProject, createTextLayer, styleScene } from '../factory';
import { NUDGE_FIELDS, defaultsSkill, type NudgeField } from '../defaultsSkill';
import { ladderToResearch, skillName } from '../skill';
import { normalizeProject } from '../../project/zip';
import { captureReachMm } from '../../render/capture/plan';
import { loadDemoProject } from '../../ui/panels/demo';
import { resetScene, setCapture } from '../../ui/panels/scene/sceneOps';
import { useStore } from '../../state/store';

// node:fs without @types/node (the app tsconfig is browser-only), as src/__tests__/legacyFinishReads.test.ts
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
  readdirSync(p: string, o: { withFileTypes: true }): Dirent[];
}
const nodeFs = async (): Promise<NodeFs> => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const SRC = cwd.endsWith('/src') ? cwd : cwd + '/src';
/** Source files under src/ (relative paths), tests and the harness (test tooling) left out. */
function sources(fs: NodeFs, dir = SRC, rel = ''): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (e.name !== '__tests__' && e.name !== 'node_modules' && e.name !== 'harness') out.push(...sources(fs, `${dir}/${e.name}`, r));
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(r);
  }
  return out;
}

describe('Cut & Glue is the default style (G4)', () => {
  it('first in the list, and every place that picks a style for the user resolves to it', async () => {
    expect(DEFAULT_STYLE_ID).toBe('cutglue');
    expect(STYLES[0].id).toBe(DEFAULT_STYLE_ID); // the New card dialog preselects STYLES[0]
    expect(STYLES.map((s) => s.id)).toEqual([...STYLE_IDS]);
    expect(createProject().styleId).toBe('cutglue');
    expect(getStyle('no-such-style').id).toBe('cutglue');
    expect(legacyStyleFinish('no-such-style')).toEqual(LEGACY_STYLE_FINISH.cutglue);
    expect(styleCapture('no-such-style')).toBe(STYLE_CAPTURE.cutglue);
    // project/zip.ts: a file without a style id (or an unknown one) takes the default style
    const json = JSON.parse(JSON.stringify(createProject({ styleId: 'zine' })));
    delete json.styleId;
    expect(normalizeProject(json).styleId).toBe('cutglue');
    expect(normalizeProject({ ...json, styleId: 'no-such-style' }).styleId).toBe('no-such-style'); // kept, renders as Cut & Glue
    // the demo card
    await loadDemoProject(undefined, { fixedIds: true });
    const p = useStore.getState().project;
    expect(p.styleId).toBe('cutglue');
    expect(p.finish.capture).toEqual(STYLE_CAPTURE.cutglue);
    const txt = p.layers.find((l) => l.kind === 'text');
    expect(txt && txt.kind === 'text' ? txt.palette : null).toEqual(letteringPalette(getStyle('cutglue')));
  });

  it('nothing in the app source falls back to the diorama any more', async () => {
    const fs = await nodeFs();
    for (const f of ['model/factory.ts', 'ui/panels/demo.ts', 'project/zip.ts', 'model/captureStyles.ts', 'ui/dialogs/NewProjectDialog.tsx']) {
      const src = fs.readFileSync(`${SRC}/${f}`, 'utf8');
      expect(src, f).not.toMatch(/['"]diorama['"]/);
    }
  });

  it('Cut & Glue: flat, scissors-cut plain-paper prints on a cardstock card (design B.1)', () => {
    const s = getStyle('cutglue');
    expect(s.name).toBe('Cut & Glue');
    expect(s.description).toMatch(/glue stick/);
    expect(s.look.cut).toEqual({ tool: 'scissors', skill: 0.5, marginMm: 1, marginFill: 'source', fillHoles: 'auto', roughness: 0.12, seed: 1 });
    expect(s.look.paper).toEqual({ type: 'printer', tint: null, printMode: 'inkjet', halftoneLpi: 150, wrinkle: 0.06, aging: 0 });
    expect(s.look.glue).toEqual({ type: 'glue-stick', amount: 0.5, mess: 0.05, lift: 0.06 });
    expect(s.lookByKind).toEqual({
      text: { paper: { type: 'printer', printMode: 'none' }, cut: { marginMm: 0 } },
      shape: { paper: { type: 'cardstock', printMode: 'none' }, cut: { marginMm: 0 } },
    });
    expect([s.depthScale, s.defaultElevationMm, s.shadowStrength, s.shadowSoftness, s.placementJitter]).toEqual([0.25, 0.15, 0.5, 0.45, 0.03]);
    expect(s.background).toEqual({ paper: { type: 'cardstock', tint: '#f5f5f5', printMode: 'none', halftoneLpi: 150, wrinkle: 0, aging: 0 }, color: '#f5f5f5', edge: 'clean', surface: 'wood' });
    expect([s.fontId, s.uiTheme]).toEqual(['snip-block', 'kraft']);
    expect(s.palette).toEqual(['#bd0b2b', '#1f7a4d', '#1d4e89', '#e07b00', '#2b2a2a', '#e86a92']);
    for (const c of s.palette) expect(colourContrast(c, s.background.color!), c).toBeGreaterThanOrEqual(2.7);
    // scene: daylight from a near window (falls off over the card up to the cap), neutral grade, calm paper, a sharp camera
    expect(STYLE_SCENES.cutglue).toEqual({ preset: 'daylight-window', az: 120, el: 55, int: 1, soft: 0.8, amb: 0.5, grade: 0, unevenness: 1 });
    expect(LEGACY_STYLE_LIGHTING.cutglue).toEqual({ azimuthDeg: 120, elevationDeg: 55, intensity: 1, ambient: 0.5, warmth: 0, softness: 0.8 });
    expect(STYLE_FINISH_EXTRA.cutglue).toEqual([0.8, 0.25, 1, 1]);
    expect(LEGACY_STYLE_FINISH.cutglue).toEqual({ mode: 'photo', vignette: 0.12, grain: 0.08, showSurface: false });
    expect(s.lighting.rig?.grade).toBe(0);
    const c = STYLE_CAPTURE.cutglue;
    expect(c.mode).toBe('camera');
    expect(c.camera).toMatchObject({ body: 'dslr', noise: 0.15, vignette: 0.12, depthOfField: 0, focus: 'card', glow: 0.12, lens: 0.08 });
    expect(createProject().finish.showSurface).toBe(false);
  });

  it('every style is complete in every per-style table', () => {
    for (const id of STYLE_IDS) {
      expect(getStyle(id).id, id).toBe(id);
      expect(STYLE_SCENES[id], id).toBeDefined();
      expect(STYLE_FINISH_EXTRA[id], id).toBeDefined();
      expect(LEGACY_STYLE_LIGHTING[id], id).toBeDefined();
      expect(LEGACY_STYLE_FINISH[id], id).toBeDefined();
      expect(STYLE_CAPTURE[id], id).toBeDefined();
      expect(STYLE_CAPTURE_SPEC[id], id).toBeDefined();
      expect(STYLE_SKILL[id], id).toBeDefined();
    }
  });

  it('look tweaks: rustic corners, calmer grounds for matisse and tissue, zine shapes stay visible', () => {
    expect(STYLE_SCENES.rustic.unevenness).toBe(0.55);
    expect(getStyle('rustic').lighting.rig?.unevenness).toBe(0.55);
    expect(STYLE_FINISH_EXTRA.matisse[0]).toBe(0.75);
    expect(STYLE_FINISH_EXTRA.tissue[0]).toBe(0.75);
    expect(getStyle('zine').lookByKind?.shape?.paper?.printMode).toBe('halftone');
  });
});

describe('cut skill on the ladder (G24)', () => {
  /** The research-indexed values before the ladder (HEAD e5443d1). */
  const OLD_RESEARCH: Record<Exclude<StyleId, 'cutglue'>, number> = {
    kindergarten: 0.12, zine: 0.55, rustic: 0.6, cartoon: 0.7, tissue: 0.7, scrapbook: 0.8, diorama: 0.88, matisse: 0.9, silhouette: 0.97, victorian: 1,
  };

  it('look.cut.skill is STYLE_SKILL (one table)', () => {
    for (const id of STYLE_IDS) expect(getStyle(id).look.cut.skill, id).toBe(STYLE_SKILL[id]);
    expect(STYLE_SKILL.cutglue).toBe(0.5);
    expect(skillName(STYLE_SKILL.cutglue)).toBe('Weekend crafter');
    expect(ladderToResearch(STYLE_SKILL.cutglue)).toBe(0.75);
  });

  it("keeps each style's cut look (ladderToResearch(new) = old), except kindergarten", () => {
    for (const [id, r] of Object.entries(OLD_RESEARCH) as [StyleId, number][]) {
      // kindergarten is the named Kindergarten level on purpose (made by an age-5 child: research 0.25, was 0.12);
      // its 4 mm margin and roughness 0.5 keep it clumsy
      if (id === 'kindergarten') {
        expect(STYLE_SKILL.kindergarten).toBe(0.25);
        expect(skillName(0.25)).toBe('Kindergarten');
        continue;
      }
      expect(Math.abs(ladderToResearch(STYLE_SKILL[id]) - r), id).toBeLessThanOrEqual(0.005);
    }
    // the per-kind overrides (literal ladder numbers)
    const scrap = getStyle('scrapbook').lookByKind?.shape?.cut?.skill;
    const rust = getStyle('rustic').lookByKind?.shape?.cut?.skill;
    expect([scrap, rust]).toEqual([0.6, 0.485]);
    expect(Math.abs(ladderToResearch(scrap!) - 0.85)).toBeLessThanOrEqual(0.005);
    expect(Math.abs(ladderToResearch(rust!) - 0.72)).toBeLessThanOrEqual(0.005);
  });
});

describe('blur policy of every default (G10, G11)', () => {
  it('no depth of field anywhere, the card in focus', () => {
    expect(DEFAULT_CAPTURE.camera.depthOfField).toBe(0);
    expect(DEFAULT_CAPTURE.camera.focus).toBe('card');
    expect(CAMERA_BODY_PRESETS.dslr.depthOfField).toBe(0);
    expect(CAMERA_BODY_PRESETS.compact.depthOfField).toBe(0);
    for (const id of STYLE_IDS) {
      const spec = STYLE_CAPTURE_SPEC[id];
      if (spec.mode === 'camera') expect([spec.over.camera?.depthOfField, spec.over.camera?.focus], id).toEqual([0, 'card']);
      // the camera block of every style (the one a user gets by picking the camera) is sharp too
      for (const s of [0, 0.25, 0.5, 0.75, 1]) expect([styleCaptureFor(id, s).camera.depthOfField, styleCaptureFor(id, s).camera.focus], `${id} @ ${s}`).toEqual([0, 'card']);
    }
    expect(STYLE_CAPTURE.diorama.camera.depthOfField).toBe(0);
  });

  it('scanner depth blur: 0 is sharp, the legacy value is unchanged, every default is a hint (<= 0.02)', () => {
    expect(scannerBlur(0).kMmPerMm).toBe(0);
    expect(scannerBlur(0).capMm).toBe(0);
    expect(scannerBlur(LEGACY_SCAN_DEPTH_BLUR).kMmPerMm).toBeCloseTo(0.07, 9);
    expect(scannerBlur(LEGACY_SCAN_DEPTH_BLUR).capMm.toFixed(3)).toBe('0.550');
    expect(scannerBlur(1).capMm).toBeLessThanOrEqual(1.2);
    expect(DEFAULT_CAPTURE.scanner.depthBlur).toBeLessThanOrEqual(0.02);
    for (const id of STYLE_IDS) for (const s of [0, 0.5, 1]) expect(styleCaptureFor(id, s).scanner.depthBlur, id).toBeLessThanOrEqual(0.02);
    // at the default: the cap is 0.029 mm (0.34 px at 300 dpi)
    expect(scannerBlur(0.02).capMm).toBeCloseTo(0.0286, 4);
  });

  it('render/capture/plan.ts reads the scanner reach through scannerBlur (one formula)', async () => {
    for (const d of [0, 0.02, LEGACY_SCAN_DEPTH_BLUR, 0.5, 1]) {
      const c: CaptureSettings = { ...DEFAULT_CAPTURE, mode: 'scanner', scanner: { ...DEFAULT_CAPTURE.scanner, kind: 'colour', depthBlur: d } };
      expect(captureReachMm(c, 1500, 300 / 25.4), `${d}`).toBeCloseTo(scannerBlur(d).capMm + 0.4, 9);
    }
    const plan = (await nodeFs()).readFileSync(`${SRC}/render/capture/plan.ts`, 'utf8');
    expect(plan).not.toMatch(/0\.02\s*\+\s*0\.13/);
    expect(plan).toMatch(/scannerBlur\(/);
  });

  it('calmer chips and lo-fi looks at their crisp end (design B.3, A.7)', () => {
    expect(CAMERA_BODY_PRESETS.dslr).toEqual({ noise: 0.2, vignette: 0.2, depthOfField: 0, glow: 0.15, lens: 0.1 });
    expect(CAMERA_BODY_PRESETS.compact).toMatchObject({ lens: 0.3, jpeg: 0.35, vignette: 0.25, noise: 0.35, megapixels: 2, flash: true });
    expect(DEFAULT_CAPTURE.phone).toMatchObject({ processing: 0.25, lowLight: 0.1, vignette: 0.1 });
    expect(DEFAULT_CAPTURE.scanner).toMatchObject({ depthBlur: 0.02, sharpening: 0.2, dust: 0.1, noise: 0.15 });
    expect([DEFAULT_CAPTURE.vhs.wear, DEFAULT_CAPTURE.vhs.colourBleed, DEFAULT_CAPTURE.crt.glow, DEFAULT_CAPTURE.retro.resolution]).toEqual([0.15, 0.3, 0.25, 'medium']);
  });
});

describe('the skill seam: never rewrite an edit (G13)', () => {
  it('a new card is its style scene; the style camera is recognised', () => {
    for (const id of STYLE_IDS) {
      expect(createProject({ styleId: id }).finish, id).toEqual(styleScene(id).finish);
      expect(createProject({ styleId: id }).finish.capture, id).toEqual(styleCapture(id));
      expect(isCameraFromStyle(styleScene(id).finish, id), id).toBe(true);
      expect(isCameraFromStyle(styleScene(id).finish, id, defaultsSkill({ styleId: id })), id).toBe(true);
    }
  });

  it('only the capture at the current skill counts: a camera made for another skill is an edit', () => {
    for (const id of STYLE_IDS) {
      const f = styleScene(id).finish;
      const other = withCapture(f, styleCaptureFor(id, STYLE_SKILL[id] === 0 ? 1 : 0));
      if (JSON.stringify(styleCaptureFor(id, 0)) === JSON.stringify(styleCaptureFor(id, 1))) continue;
      expect(isCameraFromStyle(other, id), id).toBe(false);
      // with the skill it was made for, it is the style's
      expect(isCameraFromStyle(other, id, STYLE_SKILL[id] === 0 ? 1 : 0), id).toBe(true);
    }
  });

  it('every single-field edit of a nudged field to another on-grid value is an edit', () => {
    const grid = Array.from({ length: 101 }, (_, i) => i / 100);
    for (const id of STYLE_IDS) {
      const base = styleScene(id).finish;
      const c = resolveCapture(base);
      const active = new Set<string>(activeBlocks(c));
      for (const f of NUDGE_FIELDS as readonly NudgeField[]) {
        const [b, k] = f.split('.') as [keyof CaptureSettings, string];
        if (!active.has(b)) continue;
        const cur = (c[b] as unknown as Record<string, number>)[k];
        for (const v of grid) {
          if (Math.abs(v - cur) < 1e-9) continue;
          const edited: Finish = withCapture(base, { ...c, [b]: { ...(c[b] as object), [k]: v } } as CaptureSettings);
          expect(isCameraFromStyle(edited, id), `${id} ${f} ${cur} -> ${v}`).toBe(false);
        }
      }
    }
  });

  it('an edited fixed anchor (depth of field, focus, depth blur, halation, film stock) is an edit too', () => {
    for (const id of STYLE_IDS) {
      const base = styleScene(id).finish;
      const c = resolveCapture(base);
      const edits: CaptureSettings[] = [];
      if (c.mode === 'camera') edits.push({ ...c, camera: { ...c.camera, depthOfField: 0.05 } }, { ...c, camera: { ...c.camera, focus: 'front' } });
      if (c.mode === 'scanner') edits.push({ ...c, scanner: { ...c.scanner, depthBlur: 0.03 } }, { ...c, scanner: { ...c.scanner, kind: 'photocopy' } });
      if (c.mode === 'film') edits.push({ ...c, film: { ...c.film, halation: 0.5 } }, { ...c, film: { ...c.film, stock: 'bw' } });
      if (c.mode === 'phone') edits.push({ ...c, phone: { ...c.phone, flash: true } });
      if (c.mode === 'clean') edits.push({ ...c, mode: 'camera' });
      expect(edits.length, id).toBeGreaterThan(0);
      for (const e of edits) expect(isCameraFromStyle(withCapture(base, e), id), id).toBe(false);
    }
  });

  it('a style switch follows an untouched camera and keeps an edited one', () => {
    for (const a of STYLE_IDS)
      for (const b of STYLE_IDS) {
        if (a === b) continue;
        const p = createProject({ styleId: a });
        const q = applyStyle(p, b);
        expect(q.finish.capture, `${a} -> ${b}`).toEqual(styleCapture(b));
        const c = resolveCapture(p.finish);
        const edited = { ...p, finish: withCapture(p.finish, { ...c, seed: c.seed + 7 }) };
        expect(applyStyle(edited, b).finish.capture, `${a} -> ${b} (edited)`).toEqual(edited.finish.capture);
      }
  });

  it('"Camera to style" gives the style capture back', () => {
    const s = useStore.getState();
    for (const id of ['cutglue', 'diorama', 'zine', 'kindergarten'] as const) {
      s.setProject(createProject({ styleId: id }));
      setCapture({ mode: 'film' }, 'Camera: Film');
      expect(resolveCapture(useStore.getState().project.finish).mode, id).toBe('film');
      resetScene('camera');
      expect(useStore.getState().project.finish.capture, id).toEqual(styleCapture(id));
    }
  });

  it('the skill is read only at createProject, applyStyle and the reset (the seam, model/defaultsSkill.ts)', async () => {
    const fs = await nodeFs();
    // (the harness, left out, measures captures AT a skill for the gates: test tooling, not an app read site)
    const all = sources(fs);
    expect(all.length).toBeGreaterThan(50); // the walk found the sources
    const callers = all.filter((f) => /\bdefaultsSkill\(/.test(fs.readFileSync(`${SRC}/${f}`, 'utf8'))).sort();
    // factory: createProject / styleScene / applyStyle (the reset calls styleScene); captureStyles: the defaults of
    // styleCapture and isCameraFromStyle; defaultsSkill.ts: the seam itself
    expect(callers).toEqual(['model/captureStyles.ts', 'model/defaultsSkill.ts', 'model/factory.ts']);
  });
});

describe('lettering colours (G19)', () => {
  /** Palettes at HEAD e5443d1: the ORDER is never changed (thumbnails, the style gallery and tape pick by index). */
  const HEAD_PALETTES: Record<Exclude<StyleId, 'cutglue'>, string[]> = {
    diorama: ['#f26b5b', '#f4a23a', '#f2d33c', '#f4efe2', '#4fbfae', '#e98fc4'],
    cartoon: ['#cd1732', '#34925a', '#f4d35e', '#ffffff', '#396fc2', '#8d5524', '#f2c9a0', '#2b2a2a'],
    kindergarten: ['#cd1732', '#feae1f', '#219ebc', '#89c749', '#f671a3', '#ffffff'],
    zine: ['#2b2a2a', '#cd1732', '#f5f5f0', '#fdd027', '#e0e0e0', '#e55996'],
    scrapbook: ['#7a1c22', '#2f4f3a', '#c9a227', '#efe6d2', '#5b3a29', '#9c6b4e'],
    victorian: ['#7a1c22', '#c9a227', '#1f4d2e', '#f2e6cc', '#3b2a4f', '#b8860b'],
    rustic: ['#5b3a29', '#7a1c22', '#2f4f3a', '#efe6d2', '#c9a227'],
    matisse: ['#26428f', '#d02931', '#f2c230', '#2e8b57', '#f08a4b', '#2b2a2a', '#f7a6c1'],
    silhouette: ['#2a2726', '#302b29', '#362f2c', '#8b1e24', '#a07c14', '#5b3a29', '#1d3557'],
    tissue: ['#d12641', '#f49d37', '#1b98e0', '#277f48', '#f6d55c', '#6a4c93'],
  };

  it('palette order is unchanged', () => {
    for (const [id, pal] of Object.entries(HEAD_PALETTES)) expect(getStyle(id).palette, id).toEqual(pal);
  });

  it('three colours that read on the card, every >= 3 colour first (design B.5 values)', () => {
    expect(Object.fromEntries(STYLE_IDS.map((id) => [id, letteringPalette(getStyle(id))]))).toEqual({
      cutglue: ['#bd0b2b', '#1f7a4d', '#1d4e89'],
      diorama: ['#f26b5b', '#f4a23a', '#f2d33c'],
      cartoon: ['#2b2a2a', '#cd1732', '#ffffff'],
      kindergarten: ['#feae1f', '#89c749', '#ffffff'],
      zine: ['#2b2a2a', '#cd1732', '#e55996'],
      scrapbook: ['#7a1c22', '#5b3a29', '#2f4f3a'],
      victorian: ['#7a1c22', '#1f4d2e', '#3b2a4f'],
      rustic: ['#5b3a29', '#7a1c22', '#2f4f3a'],
      matisse: ['#26428f', '#d02931', '#2e8b57'],
      silhouette: ['#2a2726', '#302b29', '#362f2c'],
      tissue: ['#d12641', '#277f48', '#6a4c93'],
    });
    for (const s of STYLES) {
      const card = s.background.color!;
      const lp = letteringPalette(s);
      expect(lp, s.id).toHaveLength(3);
      for (const c of lp) expect(colourContrast(c, card), `${s.id} ${c}`).toBeGreaterThanOrEqual(2);
      const hi = s.palette.filter((c) => colourContrast(c, card) >= 3);
      expect(lp.slice(0, Math.min(3, hi.length)), s.id).toEqual(hi.slice(0, 3));
    }
  });

  it('new lettering takes them, and follows a style switch with the new style ones (every pair)', () => {
    for (const a of STYLE_IDS) {
      const p = createProject({ styleId: a });
      const t = createTextLayer(p, 'HELLO');
      expect(t.palette, a).toEqual(letteringPalette(getStyle(a)));
      for (const b of STYLE_IDS) {
        if (a === b) continue;
        const patch = letteringRestylePatch(t, a, b);
        expect(patch?.palette ?? t.palette, `${a} -> ${b}`).toEqual(letteringPalette(getStyle(b)));
      }
    }
  });

  it("the Letter colours panel's 4-colour 'Style' preset reads on the card and follows a switch the same way", () => {
    for (const a of STYLE_IDS) {
      const pre = letteringPalette(getStyle(a), LETTERING_PRESET_COLOURS);
      expect(pre, a).toHaveLength(4);
      expect(pre.slice(0, 3), a).toEqual(letteringPalette(getStyle(a)));
      for (const b of STYLE_IDS) {
        if (a === b) continue;
        const patch = letteringRestylePatch({ fontId: 'x', palette: pre }, a, b);
        expect(patch?.palette ?? pre, `${a} -> ${b}`).toEqual(letteringPalette(getStyle(b), LETTERING_PRESET_COLOURS));
      }
    }
  });
});
