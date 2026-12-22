/**
 * Engine.whenIdle and glitter deposits: after an Undo, a Redo or a reopen the decoded deposit may not be in memory (evicted,
 * or the asset was registered a moment ago and is still decoding), and the draw only ASKS for a decode and skips the layer.
 * So an export that follows must wait: whenIdle starts the decode of every visible glitter layer's deposit that is not in
 * memory and resolves when it is there. A hidden layer, a layer without a deposit and a bad deposit do not hold it up.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createProject } from '../../model/factory';
import type { Project } from '../../model/types';
import { createGlitterLayer, depositMeta, GLITTER_MIME } from '../../glitter/model';
import { addLattice, emptyDeposit, encodeDeposit } from '../../glitter/deposit/format';
import { depositIdOf } from '../../glitter/deposit/hash';
import { depositCache, isBadDeposit, resetGlitterRegistry, whenGlitterReady } from '../../glitter/deposit/cache';
import { registerAsset } from '../../assets/assetStore';

type EngineModule = typeof import('../Engine');
let E: EngineModule;

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../Engine');
  E.engine.builder.setWorkers(false);
});

beforeEach(() => resetGlitterRegistry());

/** A project with one glitter layer whose deposit is registered as an asset (as a reopened file leaves it) but is NOT decoded. */
function cardWithDeposit(opts: { visible?: boolean; bytes?: Uint8Array } = {}): { p: Project; id: string } {
  const d = emptyDeposit(50, 50);
  addLattice(d, 'gold:fine', 'gold', 0.5).data[3] = 1;
  // (named and registered the way a pour does it, glitter/actions.ts)
  const good = encodeDeposit(d);
  const id = depositIdOf(good);
  const meta = depositMeta(id);
  const bytes = opts.bytes ?? good;
  const p = createProject({ dpi: 60 });
  const l = createGlitterLayer(p);
  l.depositId = id;
  l.visible = opts.visible ?? true;
  p.layers = [l];
  p.assets = { [id]: meta };
  registerAsset(meta, new Blob([bytes.slice().buffer as ArrayBuffer], { type: GLITTER_MIME }));
  return { p, id };
}

describe('Engine.whenIdle and glitter deposits', () => {
  it('a visible deposit that is not in memory (evicted after an Undo) is decoded when whenIdle resolves', async () => {
    const { p, id } = cardWithDeposit();
    await whenGlitterReady(); // let the decode that registerAsset started finish ...
    depositCache.clear(); // ... then evict it, as an undo of a long stack can
    expect(depositCache.get(id)).toBeUndefined();
    E.engine.setProject(p);
    await E.engine.whenIdle();
    expect(depositCache.get(id)).toBeDefined();
  });

  it('a deposit registered a moment ago (reopening a card) is ready when whenIdle resolves', async () => {
    const { p, id } = cardWithDeposit();
    E.engine.setProject(p);
    await E.engine.whenIdle();
    expect(depositCache.get(id)?.lattices).toHaveLength(1);
  });

  it('a hidden glitter layer is not decoded (nothing draws it)', async () => {
    const { p, id } = cardWithDeposit({ visible: false });
    await whenGlitterReady();
    depositCache.clear();
    E.engine.setProject(p);
    await E.engine.whenIdle();
    expect(depositCache.get(id)).toBeUndefined();
  });

  it('a deposit that cannot be decoded is remembered as bad and does not hold whenIdle up', async () => {
    const { p, id } = cardWithDeposit({ bytes: new Uint8Array([1, 2, 3, 4, 5]) });
    E.engine.setProject(p);
    await E.engine.whenIdle();
    expect(isBadDeposit(id)).toBe(true);
    expect(depositCache.get(id)).toBeUndefined();
  });
});
