/**
 * Render view off (final design D.3 / D.4, gates G15 / G16 / G26): the working view keeps the card as made and drops
 * the photograph of it (capture, lights, room, mood, table); the Engine draws it in the viewport only, never in exports.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORK_CAPTURE, WORK_LIGHTING, WORK_LIGHT_KELVIN, workingView } from '../workingView';
import { Engine } from '../Engine';
import { createProject } from '../../model/factory';
import { captureFor, withCapture } from '../../model/capture';
import { legacyWarmth } from '../../model/scene';
import { layoutOf, renderedCapture } from '../../render/capture/caps';
import { lightRoleOf } from '../../render/light';
import type { CaptureSettings, Layer, Project } from '../../model/types';
import type { DeepPartial } from '../../model/capture';

function project(styleId = 'diorama'): Project {
  return createProject({ styleId });
}

function withCap(p: Project, mode: CaptureSettings['mode'], over: DeepPartial<CaptureSettings> = {}, showSurface = p.finish.showSurface): Project {
  return { ...p, finish: withCapture({ ...p.finish, showSurface }, captureFor(mode, over)) };
}

const cardRect = (p: Project) => [0, 0, p.canvas.widthPx, p.canvas.heightPx];
/** captureLayout writes the no-margin scene rect as [-0, -0, W, H]: compare values, not signed zeros. */
const plain = (r: readonly number[]) => r.map((v) => v + 0);

/** A layer stand-in: the working view never looks inside layers, it only passes the array on. */
const fakeLayer = (id: string) => ({ id, kind: 'image', visible: true }) as unknown as Layer;

/** Sources that exercise every part the working view must drop. */
function sources(): [string, Project][] {
  const p = project();
  return [
    ['style default', p],
    ['instant film on the table', withCap(p, 'film', { film: { stock: 'instant', flash: true } }, true)],
    ['instant film without the table', withCap(p, 'film', { film: { stock: 'instant' } }, false)],
    ['scanner with the bed', withCap(p, 'scanner', { scanner: { showBed: true, lid: 'closed' } }, true)],
    ['photocopy', withCap(p, 'scanner', { scanner: { kind: 'photocopy' } }, false)],
    ['disposable film with flash', withCap(p, 'film', { film: { stock: 'disposable', flash: true } }, true)],
    ['2000s digicam with flash', withCap(p, 'camera', { camera: { body: 'compact', flash: true } }, true)],
    ['phone with flash, device white balance', withCap(p, 'phone', { phone: { flash: true }, whiteBalance: 'device' }, true)],
    ['camera with DOF', withCap(p, 'camera', { camera: { depthOfField: 0.6, focus: 'front', glow: 0.5 } }, true)],
  ];
}

describe('workingView: pure and memoised', () => {
  it('the same project object gives the same view object', () => {
    const p = project();
    const a = workingView(p);
    expect(workingView(p)).toBe(a);
    expect(a).not.toBe(p);
  });

  it('reuses the derived finish while only layers change', () => {
    const p = project();
    const a = workingView(p);
    const p2: Project = { ...p, layers: [...p.layers, fakeLayer('l1')] };
    const b = workingView(p2);
    expect(b).not.toBe(a);
    expect(b.finish).toBe(a.finish);
    expect(b.lighting).toBe(a.lighting);
    expect(b.layers).toBe(p2.layers);
  });

  it('a new finish gives a new derived finish', () => {
    const p = project();
    const p2: Project = { ...p, finish: { ...p.finish, handling: 0.9 } };
    expect(workingView(p2).finish).not.toBe(workingView(p).finish);
    expect(workingView(p2).finish.handling).toBe(0.9);
  });

  it('keeps layers, background and every other field by identity', () => {
    const p: Project = { ...project(), layers: [fakeLayer('a'), fakeLayer('b')] };
    const v = workingView(p);
    for (const k of Object.keys(p) as (keyof Project)[]) {
      if (k === 'finish' || k === 'lighting') continue;
      expect(v[k], k).toBe(p[k]);
    }
    expect(Object.keys(v).sort()).toEqual(Object.keys(p).sort());
  });

  it('does not mutate the source project', () => {
    for (const [name, p] of sources()) {
      const before = JSON.stringify(p);
      const fin = p.finish;
      const light = p.lighting;
      workingView(p);
      expect(JSON.stringify(p), name).toBe(before);
      expect(p.finish, name).toBe(fin);
      expect(p.lighting, name).toBe(light);
      expect(Object.isFrozen(p.lighting), name).toBe(false);
    }
  });
});

describe('workingView: what it renders (G15)', () => {
  it('renders Clean with vignette 0, grain 0 and the Mood white balance', () => {
    for (const [name, p] of sources()) {
      const c = renderedCapture(workingView(p));
      expect(c.mode, name).toBe('clean');
      expect(c.clean, name).toEqual({ vignette: 0, grain: 0 });
      expect(c.whiteBalance, name).toBe('mood');
      expect(c, name).toBe(WORK_CAPTURE);
      const f = workingView(p).finish;
      expect([f.mode, f.vignette, f.grain, f.showSurface], name).toEqual(['clean', 0, 0, false]);
    }
  });

  it('is laid out as the card: no table, no print border, no scanner bed (G26)', () => {
    const p = project();
    const instant = withCap(p, 'film', { film: { stock: 'instant' } }, true);
    // the source really is bordered: the test would pass trivially otherwise
    expect(plain(layoutOf(instant).frameRect)).not.toEqual(cardRect(instant));
    for (const [name, src] of sources()) {
      const lay = layoutOf(workingView(src));
      expect(plain(lay.frameRect), name).toEqual(cardRect(src));
      expect(plain(lay.sceneRect), name).toEqual(cardRect(src));
      expect(lay.surround, name).toBe('none');
      expect(lay.border, name).toBeNull();
      expect(lay.presentAs, name).toBe('card');
      expect(lay.framing, name).toBe('card');
    }
  });

  it('the card keeps its canvas coordinates: the source layout contains the same card rect (G26)', () => {
    for (const [name, src] of sources()) {
      const full = layoutOf(src).imageRect;
      const card = cardRect(src);
      // every layout keeps the card at [0, 0, W, H] in canvas px; only the frame around it differs
      expect(full[0] <= card[0] && full[1] <= card[1] && full[2] >= card[2] && full[3] >= card[3], name).toBe(true);
    }
  });

  it('has no scanner lamp, no flash and no photographer', () => {
    const p = project();
    // the sources do ask for them
    expect(lightRoleOf(withCap(p, 'scanner', {}, false)).lamp).toBe('scanner');
    expect(lightRoleOf(withCap(p, 'film', { film: { stock: 'disposable', flash: true } })).flash).not.toBeNull();
    for (const [name, src] of sources()) {
      const role = lightRoleOf(workingView(src));
      expect(role, name).toEqual({ lamp: null, photographer: false, flash: null });
    }
  });

  it('keeps the Paper section: paperTexture and handling', () => {
    const p = project();
    const src: Project = { ...p, finish: { ...withCap(p, 'film', { film: { stock: 'bw' } }, true).finish, paperTexture: 1.4, handling: 0.65 } };
    const f = workingView(src).finish;
    expect(f.paperTexture).toBe(1.4);
    expect(f.handling).toBe(0.65);
    const bare: Project = { ...p, finish: { mode: 'photo', vignette: 0.2, grain: 0.1, showSurface: true } };
    const fb = workingView(bare).finish;
    expect(fb.paperTexture).toBeUndefined();
    expect(fb.handling).toBeUndefined();
  });

  it('keeps the Edge shadow (finish.edgeOcclusion): the ring still draws with the Render view off', () => {
    const p = project();
    for (const v of [0, 0.85, 2]) {
      const src: Project = { ...p, finish: { ...withCap(p, 'film', { film: { stock: 'bw' } }, true).finish, edgeOcclusion: v } };
      expect(workingView(src).finish.edgeOcclusion, String(v)).toBe(v);
    }
    const bare: Project = { ...p, finish: { mode: 'photo', vignette: 0.2, grain: 0.1, showSurface: true } };
    expect(workingView(bare).finish.edgeOcclusion).toBeUndefined();
  });

  it('keeps the Edge fibres (finish.edgeFibres): the fuzz still draws with the Render view off', () => {
    const p = project();
    for (const v of [0, 1, 2]) {
      const src: Project = { ...p, finish: { ...withCap(p, 'film', { film: { stock: 'bw' } }, true).finish, edgeFibres: v } };
      expect(workingView(src).finish.edgeFibres, String(v)).toBe(v);
    }
    const bare: Project = { ...p, finish: { mode: 'photo', vignette: 0.2, grain: 0.1, showSurface: true } };
    expect(workingView(bare).finish.edgeFibres).toBeUndefined();
  });
});

describe('WORK_LIGHTING', () => {
  it('is deep-frozen and the same object in every view', () => {
    expect(Object.isFrozen(WORK_LIGHTING)).toBe(true);
    expect(Object.isFrozen(WORK_LIGHTING.rig)).toBe(true);
    expect(Object.isFrozen(WORK_LIGHTING.rig.key)).toBe(true);
    expect(Object.isFrozen(WORK_LIGHTING.rig.fills)).toBe(true);
    expect(Object.isFrozen(WORK_CAPTURE)).toBe(true);
    expect(Object.isFrozen(WORK_CAPTURE.clean)).toBe(true);
    for (const [name, p] of sources()) expect(workingView(p).lighting, name).toBe(WORK_LIGHTING);
    expect(workingView(project('cartoon')).lighting).toBe(WORK_LIGHTING);
  });

  it('is one neutral lamp in the plain room: no fills, no photographer, grade 0, auto white balance', () => {
    const l = WORK_LIGHTING;
    const r = l.rig;
    expect(r.environmentId).toBe('plain');
    expect(r.fills).toEqual([]);
    expect(r.photographer).toBe(false);
    expect(r.grade).toBe(0);
    expect(r.autoWhiteBalance).toBe(true);
    expect(r.key.kelvin).toBe(WORK_LIGHT_KELVIN);
    expect(WORK_LIGHT_KELVIN).toBe(5500);
    expect(r.unevenness).toBe(0);
    expect(r.exposureEv).toBe(0);
    expect([l.azimuthDeg, l.elevationDeg, l.intensity, l.softness, l.ambient]).toEqual([120, 55, 1, 0.75, 0.5]);
    expect(l.warmth).toBe(legacyWarmth(r));
    expect(l.warmth).toBe(0);
  });

  it('is unchanged by building views', () => {
    const before = JSON.stringify(WORK_LIGHTING);
    for (const [, p] of sources()) workingView(p);
    expect(JSON.stringify(WORK_LIGHTING)).toBe(before);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Engine: the switch (setRenderOn) chooses what the viewport frame draws; exportPng always draws the full project.

interface FakeRenderer {
  render: ReturnType<typeof vi.fn>;
  present: ReturnType<typeof vi.fn>;
  gc: ReturnType<typeof vi.fn>;
  settle: () => boolean;
  renderToPixels: ReturnType<typeof vi.fn>;
}
type EnginePriv = { renderer: FakeRenderer | null; canvas: unknown; warming: boolean };

describe('Engine.setRenderOn', () => {
  let rafCalls = 0;
  beforeEach(() => {
    vi.useFakeTimers();
    rafCalls = 0;
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
      rafCalls++;
      cb(0);
      return 0;
    });
    vi.stubGlobal('window', { devicePixelRatio: 1 });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function attached(p: Project): { e: Engine; r: FakeRenderer } {
    const e = new Engine();
    const r: FakeRenderer = {
      render: vi.fn(() => ({ texture: null, width: 1, height: 1 })),
      present: vi.fn(),
      gc: vi.fn(),
      settle: () => false,
      renderToPixels: vi.fn((input: { project: Project }, scale: number) => {
        const lay = layoutOf(input.project);
        const w = Math.round((lay.frameRect[2] - lay.frameRect[0]) * scale);
        const h = Math.round((lay.frameRect[3] - lay.frameRect[1]) * scale);
        return { width: w, height: h, data: new Uint8Array(w * h * 4) };
      }),
    };
    const priv = e as unknown as EnginePriv;
    priv.renderer = r;
    priv.canvas = { clientWidth: 400, clientHeight: 300, width: 400, height: 300 };
    e.setProject(p);
    return { e, r };
  }

  const lastInputProject = (fn: ReturnType<typeof vi.fn>, arg = 0) => (fn.mock.calls.at(-1)![arg] as { project: Project }).project;

  it('is on by default and draws the full project', () => {
    const p = withCap(project(), 'film', { film: { stock: 'instant' } }, true);
    const { e, r } = attached(p);
    expect(e.isRenderOn()).toBe(true);
    expect(r.render).toHaveBeenCalledTimes(1);
    expect(lastInputProject(r.render)).toBe(p);
  });

  it('off draws the working view in render and present (the same input); on draws the project again', () => {
    const p = withCap(project(), 'film', { film: { stock: 'instant' } }, true);
    const { e, r } = attached(p);
    e.setRenderOn(false);
    expect(e.isRenderOn()).toBe(false);
    expect(r.render).toHaveBeenCalledTimes(2);
    expect(lastInputProject(r.render)).toBe(workingView(p));
    expect(r.present.mock.calls.at(-1)![2]).toBe(r.render.mock.calls.at(-1)![0]);
    // the project in the engine is untouched (hit testing, outlines, fit read it)
    expect(e.getProject()).toBe(p);
    e.setRenderOn(true);
    expect(r.render).toHaveBeenCalledTimes(3);
    expect(lastInputProject(r.render)).toBe(p);
  });

  it('requests a frame only when the flag changes', () => {
    const { e } = attached(project());
    const n = rafCalls;
    e.setRenderOn(true);
    expect(rafCalls).toBe(n);
    e.setRenderOn(false);
    expect(rafCalls).toBe(n + 1);
    e.setRenderOn(false);
    expect(rafCalls).toBe(n + 1);
  });

  it('edits while off are drawn in the working view of the new project', () => {
    const p = project();
    const { e, r } = attached(p);
    e.setRenderOn(false);
    const p2: Project = { ...p, layers: [...p.layers] };
    e.setProject(p2);
    expect(lastInputProject(r.render)).toBe(workingView(p2));
    expect(workingView(p2).finish).toBe(workingView(p).finish);
  });

  it('exportPng always renders the full project, with render view on or off (G16)', async () => {
    class FakeOffscreen {
      constructor(public width: number, public height: number) {}
      getContext() {
        return { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => {} };
      }
      convertToBlob() {
        return Promise.resolve(new Blob([]));
      }
    }
    vi.stubGlobal('OffscreenCanvas', FakeOffscreen);
    const p = withCap(project(), 'film', { film: { stock: 'instant' } }, true);
    const { e, r } = attached(p);
    e.setRenderOn(false);
    await e.exportPng(1);
    expect(r.renderToPixels).toHaveBeenCalledTimes(1);
    expect(lastInputProject(r.renderToPixels)).toBe(p);
    e.setRenderOn(true);
    await e.exportPng(1);
    expect(lastInputProject(r.renderToPixels)).toBe(p);
    // the viewport frame after the export is still the working view while off
    e.setRenderOn(false);
    await e.exportPng(0.5);
    expect(lastInputProject(r.renderToPixels)).toBe(p);
    expect(lastInputProject(r.render)).toBe(workingView(p));
  });
});
