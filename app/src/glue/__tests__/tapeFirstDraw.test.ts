/**
 * The first draw of a tape is like every later one. It used to lose its end profile: the texture of the long edges is made on
 * first use, in the middle of binding the draw's textures, and its upload took the profile off its unit. Straight ends came out
 * instead of torn ones, on screen only (an export normally comes after the view has drawn it).
 */
import { expect, it } from 'vitest';
import { GLKit } from '../../render/glkit';
import type { PassContext, RenderLayer } from '../../render/contracts';
import type { TapeLayer } from '../../model/types';
import { createGluePass } from '../gluePass';
import { ductLongTearPick } from '../tapeLook';

interface Tex { id: number; w: number }

/** A WebGL2 that keeps what is bound where, and which texture every sampler of a tape draw reads. */
function recordingGl() {
  const bound = new Map<number, Tex | null>();
  const draws: Record<string, Tex | null>[] = [];
  let unit = 0, ids = 0;
  let program: { samplers: Map<string, number> } | null = null;
  const known: Record<string, unknown> = {
    TEXTURE0: 0x84c0,
    getExtension: () => ({}),
    isEnabled: () => false,
    isContextLost: () => false,
    getProgramParameter: () => true,
    getShaderParameter: () => true,
    getParameter: () => 32,
    createProgram: () => ({ samplers: new Map() }),
    useProgram: (p: typeof program) => void (program = p),
    getUniformLocation: (p: typeof program, name: string) => ({ p, name }),
    uniform1i: (l: { p: NonNullable<typeof program>; name: string }, v: number) => void l.p.samplers.set(l.name, v),
    createTexture: () => ({ id: ++ids, w: 0 }),
    activeTexture: (u: number) => void (unit = u - 0x84c0),
    bindTexture: (_t: number, tex: Tex | null) => void bound.set(unit, tex),
    texImage2D: (_t: number, level: number, _f: number, w: number) => {
      const tex = bound.get(unit);
      if (tex && level === 0) tex.w = w;
    },
    drawArrays: () => {
      const s = program!.samplers;
      if (s.has('u_prof')) draws.push(Object.fromEntries(['u_backdrop', 'u_height', 'u_prof', 'u_long', 'u_tent'].map((n) => [n, bound.get(s.get(n)!) ?? null])));
    },
  };
  const gl = new Proxy(known, { get: (t, k: string) => (k in t ? t[k] : /^[A-Z0-9_]+$/.test(k) ? k.length : (): unknown => ({})) });
  return { gl: gl as unknown as WebGL2RenderingContext, draws };
}

it.each(['masking', 'washi', 'duct', 'clear'] as const)('%s tape: the first draw reads the same textures as the second', (tape) => {
  const { gl, draws } = recordingGl();
  const kit = new GLKit(gl);
  const pass = createGluePass(kit);
  const colour = kit.texture({ width: 400, height: 400 });
  const ctx = {
    gl, kit, target: { textures: [colour], bindDrawBuffers: () => {} }, view: [0.005, 0, 0, 0, 0.005, 0, -1, -1, 1], scale: 1, pxPerMm: 4,
    light: { dir: [0.3, 0.3, 0.9], color: [1, 1, 1], ambientColor: [1, 1, 1], ambient: 0.4, intensity: 1, softness: 0.5 },
    heightTex: null, targetSize: [400, 400], camera: [50, 50, 200], style: {}, project: { canvas: { widthPx: 400, heightPx: 400 }, background: { paper: { type: 'printer' } }, finish: {} },
  } as unknown as PassContext;
  let seed = 7;
  while (tape === 'duct' && !ductLongTearPick(seed)) seed++; // (a duct strip that is ripped along its length has the texture too)
  const layer = { id: 't', kind: 'tape', tape, lengthMm: 40, widthMm: 16, color: '#e6d9b3', pattern: 0, seed, opacity: 1, look: {}, laid: { skill: 0.5 } } as unknown as TapeLayer;
  const rl = { layer, layerMatrix: [1, 0, 0, 0, 1, 0, 200, 200, 1] } as unknown as RenderLayer;
  pass.drawTapeLayer(ctx, layer, rl);
  pass.drawTapeLayer(ctx, layer, rl);
  expect(draws).toHaveLength(2);
  expect(draws[0].u_prof?.w).toBe(512); // tapeLook PROFILE_N
  expect(draws[0]).toEqual(draws[1]);
});
