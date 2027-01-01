/** LayerBuilder: build keys, coalescing, previews during bursts, ensure() semantics (main-thread path, node). */
import { describe, expect, it, vi } from 'vitest';
import { LayerBuilder, bucketScale, buildKey, buildScaleFor, hashString, lightKey } from '../builder';
import { createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../model/factory';
import { captureFor, withCapture } from '../../model/capture';
import type { BuiltLayer } from '../types';
import type { ImageLayer, Project, ShapeLayer } from '../../model/types';

function setup(): { p: Project; shape: ShapeLayer } {
  // low dpi: small pieces, fast builds
  const p = createProject({ dpi: 60 });
  const shape = createShapeLayer(p, 'star');
  p.layers = [shape];
  return { p, shape };
}

const withSkill = (l: ShapeLayer, skill: number): ShapeLayer => ({ ...l, look: { ...l.look, cut: { ...(l.look.cut ?? {}), skill } } });

describe('buildKey', () => {
  it('depends on the light azimuth for lettering only, quantised to 15 degrees', () => {
    const p = createProject({ dpi: 60 });
    const text = createTextLayer(p, 'NOEL');
    const shape = createShapeLayer(p, 'heart');
    const lit = (az: number): Project => ({ ...p, lighting: { ...p.lighting, azimuthDeg: az } });
    expect(lightKey(lit(121))).toBe(120);
    expect(lightKey(lit(128))).toBe(135);
    expect(buildKey(lit(120), text)).toBe(buildKey(lit(124), text));
    expect(buildKey(lit(120), text)).not.toBe(buildKey(lit(150), text));
    expect(buildKey(lit(120), shape)).toBe(buildKey(lit(300), shape));
    // other light parameters never rebuild
    expect(buildKey({ ...p, lighting: { ...p.lighting, elevationDeg: 10, intensity: 0.2 } }, text)).toBe(buildKey(p, text));
  });

  it('the render environment (extra lights, room, mood, paper look) never rebuilds pieces: only the main azimuth bucket counts', () => {
    const p = createProject({ dpi: 60 }); // the default style has a rig with extra lights
    const text = createTextLayer(p, 'NOEL');
    const shape = createShapeLayer(p, 'star');
    const rig = p.lighting.rig!;
    expect(rig).toBeDefined();
    const changed: Project = {
      ...p,
      lighting: {
        ...p.lighting,
        warmth: -0.4,
        ambient: 0.9,
        rig: { ...rig, fills: rig.fills.map((f) => ({ ...f, azimuthDeg: (f.azimuthDeg + 90) % 360, kelvin: 7000, on: !f.on })), environmentId: 'snowy-daylight', grade: -0.3, exposureEv: 0.5, unevenness: 1, key: { ...rig.key, kelvin: 6000, distanceMm: 500 } },
      },
      finish: { ...withCapture(p.finish, captureFor('vhs')), paperTexture: 2, handling: 1, showSurface: !p.finish.showSurface },
    };
    for (const l of [text, shape]) expect(buildKey(changed, l)).toBe(buildKey(p, l));
    // no rig at all (old card) gives the same keys too
    expect(buildKey({ ...p, lighting: { ...p.lighting, rig: undefined } }, text)).toBe(buildKey(p, text));
  });

  it('ignores placement but not scale buckets', () => {
    const { p, shape } = setup();
    const moved = { ...shape, transform: { ...shape.transform, x: 5, y: -3, rotation: 1 }, name: 'x', opacity: 0.5 };
    expect(buildKey(p, moved)).toBe(buildKey(p, shape));
    expect(buildKey(p, { ...shape, transform: { ...shape.transform, scale: 2 } })).not.toBe(buildKey(p, shape));
  });

  it('a stretched layer is built at its larger axis factor: scale * max(1, aspect), never magnified', () => {
    const { p, shape } = setup();
    const at = (scale: number, aspect?: number): ShapeLayer => ({ ...shape, transform: { ...shape.transform, scale, ...(aspect === undefined ? {} : { aspect }) } });
    // no aspect, or aspect <= 1: the bucket (and so the key and the built pieces) are the old ones
    expect(buildScaleFor(at(1.3))).toBe(bucketScale(1.3));
    expect(buildScaleFor(at(1.3, 1))).toBe(bucketScale(1.3));
    expect(buildScaleFor(at(1.3, 0.4))).toBe(bucketScale(1.3));
    expect(buildKey(p, at(1.3, 0.4))).toBe(buildKey(p, at(1.3)));
    expect(buildKey(p, at(1.3, 1))).toBe(buildKey(p, at(1.3)));
    // aspect > 1: the horizontal factor scale * aspect is the build scale
    expect(buildScaleFor(at(1, 3))).toBe(bucketScale(3));
    expect(buildScaleFor(at(0.5, 4))).toBe(bucketScale(2));
    expect(buildKey(p, at(1, 3))).not.toBe(buildKey(p, at(1)));
    // within one 1/8-octave bucket the key stays (no rebuild per pixel of a drag)
    expect(buildKey(p, at(1, 3))).toBe(buildKey(p, at(1, 3.02)));
    expect(buildKey(p, at(1, 3))).not.toBe(buildKey(p, at(1, 3.5)));
    // the same width through a different scale / aspect mix needs the same build when the larger factor matches
    expect(buildScaleFor(at(2, 1.5))).toBe(buildScaleFor(at(3, 1)));
  });
});

describe('LayerBuilder', () => {
  it('builds once per state and reports status', async () => {
    const { p, shape } = setup();
    const b = new LayerBuilder({ workers: false });
    const built: BuiltLayer[] = [];
    b.onBuilt((_, x) => built.push(x));
    const statuses: number[] = [];
    b.onStatus((s) => statuses.push(s.building));
    const r = await b.ensure(p, shape);
    expect(r?.pieces.length).toBeGreaterThan(0);
    expect(r?.preview).toBeFalsy();
    expect(b.isUpToDate(p, shape)).toBe(true);
    expect(await b.ensure(p, { ...shape, transform: { ...shape.transform, x: 99 } })).toBe(r);
    expect(built.length).toBe(1);
    expect(statuses).toEqual([1, 0]);
    expect(b.getStatus().lastBuildMs).toBeGreaterThan(0);
    expect(await b.ensure(p, createTapeLayer(p, 0, 0))).toBeNull();
  });

  it('coalesces rapid changes: the latest state wins, intermediate ones are skipped', async () => {
    const { p, shape } = setup();
    const b = new LayerBuilder({ workers: false });
    const built: BuiltLayer[] = [];
    b.onBuilt((_, x) => built.push(x));
    const s1 = withSkill(shape, 0.1), s2 = withSkill(shape, 0.5), s3 = withSkill(shape, 0.9);
    const p1 = b.ensure(p, s1);
    const p2 = b.ensure(p, s2);
    const p3 = b.ensure(p, s3);
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(r2).toBe(r3);
    expect(b.isUpToDate(p, s3)).toBe(true);
    expect(b.latest(shape.id)).toBe(r3);
    // s2 was never built (s3 may show a preview first if s1's build was slow)
    const v2 = `${shape.id}:${hashString(buildKey(p, s2))}`;
    expect(built.some((x) => x.version.startsWith(v2))).toBe(false);
    expect(built.filter((x) => !x.preview).length).toBe(2);
    expect(r1).not.toBeNull();
    expect(b.pendingCount()).toBe(0);
  });

  it('shows half-scale previews while a heavy layer is edited in a burst, then the full build', async () => {
    const { p, shape } = setup();
    const b = new LayerBuilder({ workers: false, previewMinMs: 0, rapidMs: 60_000, idleMs: 30 });
    const full = await b.ensure(p, withSkill(shape, 0.2));
    const built: BuiltLayer[] = [];
    b.onBuilt((_, x) => built.push(x));
    b.ensure(p, withSkill(shape, 0.4));
    b.ensure(p, withSkill(shape, 0.6));
    const last = withSkill(shape, 0.8);
    const r = await b.ensure(p, last);
    const previews = built.filter((x) => x.preview);
    expect(previews.length).toBeGreaterThan(0);
    for (const pv of previews) {
      expect(pv.buildScale).toBeCloseTo(full!.buildScale * 0.5, 9);
      expect(pv.version.endsWith(':lo')).toBe(true);
    }
    // ensure() resolves with the full build of the final state only
    expect(r?.preview).toBeFalsy();
    expect(r?.buildScale).toBe(full!.buildScale);
    expect(b.isUpToDate(p, last)).toBe(true);
    expect(b.latest(shape.id)).toBe(r);
    expect(built[built.length - 1]).toBe(r);
  });

  it('builds programmatic bursts (no pointer gesture, e.g. a style switch + lettering restyle) at full scale only', async () => {
    const { p, shape } = setup();
    const b = new LayerBuilder({ workers: false, previewMinMs: 0, rapidMs: 60_000, idleMs: 30 });
    b.setGesture(false);
    await b.ensure(p, withSkill(shape, 0.2));
    const built: BuiltLayer[] = [];
    b.onBuilt((_, x) => built.push(x));
    b.ensure(p, withSkill(shape, 0.4));
    b.ensure(p, withSkill(shape, 0.6));
    const last = withSkill(shape, 0.8);
    const r = await b.ensure(p, last);
    expect(built.filter((x) => x.preview)).toHaveLength(0);
    // superseded heavy builds are cancelled: only the final state is built
    expect(built).toEqual([r]);
    expect(b.isUpToDate(p, last)).toBe(true);
  });

  it('builds the full version as soon as the pointer is released (no idle wait)', async () => {
    const { p, shape } = setup();
    // idleMs 60 s: only the release can start the full build within the test timeout
    const b = new LayerBuilder({ workers: false, previewMinMs: 0, rapidMs: 60_000, idleMs: 60_000 });
    b.setGesture(true);
    await b.ensure(p, withSkill(shape, 0.2));
    const last = withSkill(shape, 0.6);
    const lastPreview = `${shape.id}:${hashString(buildKey(p, last))}:lo`;
    const previewShown = new Promise<void>((resolve) => b.onBuilt((_, x) => x.version === lastPreview && resolve()));
    void b.ensure(p, withSkill(shape, 0.4));
    const done = b.ensure(p, last);
    await previewShown;
    expect(b.latest(shape.id)?.preview).toBe(true);
    expect(b.pendingCount()).toBe(1);
    b.setGesture(false);
    const r = await done;
    expect(r?.preview).toBeFalsy();
    expect(b.isUpToDate(p, last)).toBe(true);
    expect(b.pendingCount()).toBe(0);
  });

  it('resolves pending requests with null when the layer is removed', async () => {
    const { p, shape } = setup();
    const b = new LayerBuilder({ workers: false });
    const pending = b.ensure(p, shape);
    b.prune(new Set());
    expect(await pending).toBeNull();
    expect(b.pendingCount()).toBe(0);
    expect(b.latest(shape.id)).toBeUndefined();
  });

  it('returns to an already built state without rebuilding', async () => {
    const { p, shape } = setup();
    // rapidMs 0: separate edits, never a burst (no previews however slow the machine)
    const b = new LayerBuilder({ workers: false, rapidMs: 0 });
    const a = withSkill(shape, 0.3);
    const ra = await b.ensure(p, a);
    await b.ensure(p, withSkill(shape, 0.7));
    let n = 0;
    b.onBuilt(() => n++);
    // undo back to `a`: rebuilt once (the cache keeps the latest build only), then cached
    const again = await b.ensure(p, a);
    expect(again?.version).toBe(ra?.version);
    expect(await b.ensure(p, a)).toBe(again);
    expect(n).toBe(1);
  });
});

describe('a photo piece whose picture is gone', () => {
  const photo = (p: Project): ImageLayer => createImageLayer(p, { sourceAssetId: 'gone', maskAssetId: 'gone-mask', crop: { x: 0, y: 0, w: 100, h: 100 } });
  const told = (say: { mock: { calls: unknown[][] } }): string[] => say.mock.calls.filter((c) => c[0] === 'build failed').map((c) => String(c[2]));

  it('says nothing when the piece goes too: another card has been opened over this one', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const say = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const p = createProject({ dpi: 60 }), b = new LayerBuilder({ workers: false }), l = photo(p);
      expect(await b.ensure(p, l)).toBeNull();
      b.prune(new Set());
      vi.advanceTimersByTime(10_000);
      expect(told(say)).toEqual([]);
    } finally {
      say.mockRestore();
      vi.useRealTimers();
    }
  });

  it('is told, a little later, when the piece is still on the card', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const say = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const p = createProject({ dpi: 60 }), b = new LayerBuilder({ workers: false }), l = photo(p);
      expect(await b.ensure(p, l)).toBeNull();
      expect(told(say)).toEqual([]);
      vi.advanceTimersByTime(10_000);
      expect(told(say)).toHaveLength(1);
      expect(told(say)[0]).toMatch(/gone.* missing/);
    } finally {
      say.mockRestore();
      vi.useRealTimers();
    }
  });
});
