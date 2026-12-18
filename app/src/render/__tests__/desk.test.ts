/**
 * Desk program (design 3.7, lane N3): the uniform packing helpers, the constants taken from workSurface.ts, and the
 * structure contract of the GLSL (no u_noise, no sin-fract hash, constant loop bounds, ONE colour output, one call site
 * per heavy helper). The picture itself is judged by tests/zoom/desk-harness.mjs on a real GL context.
 */
import { describe, expect, it } from 'vitest';
import {
  DESK_CARD_HEIGHT_MM,
  DESK_EDGE_PX,
  DESK_FS,
  DESK_POST_DEFAULT,
  DESK_PROGRAM,
  DESK_SHADOW,
  DESK_TABLE_KIND_INDEX,
  DESK_UNIFORMS,
  DESK_VS,
  DESK_WORK_LIGHT,
  buildDeskFs,
  deskPxPerMm,
  deskUniforms,
  deskViewCentredOn,
  splitOrigin,
} from '../shaders/desk';
import { bracketBalance, colourOutputs, countCallSites, definedFunctions, functionText, loopBounds, loopCount, stripGlslComments } from '../shaders/noiseHRef';
import {
  MAT_BEVEL_MM,
  MAT_BOLD_EVERY_MM,
  MAT_DIGIT_MM,
  MAT_GRID_MM,
  MAT_RULER_BAND_MM,
  MAT_THICK_MM,
  workSurfaceFor,
} from '../workSurface';

const PX_PER_MM = 300 / 25.4;
const LOOKS = ['kraft', 'construction', 'newsprint', 'holiday', 'midnight', 'corkboard'] as const;
const mainAt = DESK_FS.indexOf('void main()');

describe('desk program: names and uniform list', () => {
  it('has the program name of the plan', () => {
    expect(DESK_PROGRAM).toBe('render-desk');
  });

  it('declares exactly the uniforms of DESK_UNIFORMS, with their types', () => {
    const src = stripGlslComments(DESK_FS);
    const declared = [...src.matchAll(/^\s*uniform\s+(\w+)\s+(\w+)\s*;/gm)].map((m) => ({ name: m[2], type: m[1] }));
    const listed = DESK_UNIFORMS.map((u) => ({ name: u.name, type: u.type }));
    expect([...declared].sort((a, b) => a.name.localeCompare(b.name))).toEqual([...listed].sort((a, b) => a.name.localeCompare(b.name)));
    expect(new Set(DESK_UNIFORMS.map((u) => u.name)).size).toBe(DESK_UNIFORMS.length);
  });

  it('never declares a noise texture or the old table uniforms (everything is analytic)', () => {
    const src = stripGlslComments(DESK_FS);
    expect(src).not.toMatch(/\bu_noise\b/);
    expect(src).not.toMatch(/\buniform\s+(?:highp\s+|mediump\s+|lowp\s+)?sampler\w*\b/); // the header's precision line is not a sampler
    expect(src).not.toMatch(/\btexture\s*\(/);
    expect(src).not.toMatch(/\btexelFetch\s*\(/);
  });
});

describe('desk program: constants come from workSurface.ts', () => {
  it('interpolates the mat geometry and the printed grid into the GLSL constants', () => {
    const src = stripGlslComments(DESK_FS);
    const val = (name: string) => Number(new RegExp(`const float ${name}\\s*=\\s*([0-9.]+);`).exec(src)?.[1]);
    expect(val('K_BEVEL')).toBeCloseTo(MAT_BEVEL_MM, 9);
    expect(val('K_THICK')).toBeCloseTo(MAT_THICK_MM, 9);
    expect(val('K_GRID')).toBeCloseTo(MAT_GRID_MM, 9);
    expect(val('K_BOLD')).toBeCloseTo(MAT_BOLD_EVERY_MM, 9);
    expect(val('K_BAND')).toBeCloseTo(MAT_RULER_BAND_MM, 9);
    expect(val('K_DIGIT')).toBeCloseTo(MAT_DIGIT_MM, 9);
  });

  it('keeps the plan numbers: 3 mm thick, 0.6 mm bevel, 10 / 50 mm grid, 4 mm numerals in a 12 mm strip', () => {
    expect([MAT_THICK_MM, MAT_BEVEL_MM, MAT_GRID_MM, MAT_BOLD_EVERY_MM, MAT_DIGIT_MM, MAT_RULER_BAND_MM]).toEqual([3, 0.6, 10, 50, 4, 12]);
  });
});

describe('desk uniforms packing', () => {
  const view = deskViewCentredOn(100, 120, 2, 2, PX_PER_MM, 1440, 900);

  it('splits an origin into an exact integer and a remainder', () => {
    for (const v of [0, 1.25, -3.75, 1234.5678, -98765.4321, 5.5]) {
      const [hi, lo] = splitOrigin(v);
      expect(Number.isInteger(hi)).toBe(true);
      expect(Math.abs(lo)).toBeLessThanOrEqual(0.5);
      expect(hi + lo).toBeCloseTo(v, 9);
      expect(Math.fround(hi)).toBe(hi);
    }
  });

  it('gives device pixels per millimetre as zoom x dpr x canvas px per mm', () => {
    expect(deskPxPerMm({ zoom: 1, dpr: 1, pxPerMm: PX_PER_MM })).toBeCloseTo(PX_PER_MM, 12);
    expect(deskPxPerMm({ zoom: 32, dpr: 2, pxPerMm: PX_PER_MM })).toBeCloseTo(64 * PX_PER_MM, 9);
  });

  it('centres a canvas point on the viewport: its device position is the middle of the viewport', () => {
    for (const [zoom, dpr] of [[0.03, 1], [1, 1], [8, 2], [32, 2]] as const) {
      const v = deskViewCentredOn(77.7, 31.3, zoom, dpr, PX_PER_MM, 1440, 900);
      const k = deskPxPerMm(v);
      expect(v.panX * dpr + 77.7 * k).toBeCloseTo(720, 6);
      expect(v.panY * dpr + 31.3 * k).toBeCloseTo(450, 6);
    }
  });

  it('packs every uniform of DESK_UNIFORMS, in the arity of its type, for every look', () => {
    const arity: Record<string, number> = { float: 1, int: 1, vec2: 2, vec3: 3, vec4: 4 };
    for (const look of LOOKS) {
      const spec = workSurfaceFor(127, 177.8, 'right', look);
      const u = deskUniforms(spec, view);
      for (const d of DESK_UNIFORMS) {
        expect(u, `${look}: ${d.name}`).toHaveProperty(d.name);
        const v = u[d.name];
        expect(Array.isArray(v) ? v.length : 1, `${look}: ${d.name} arity`).toBe(arity[d.type]);
        for (const x of Array.isArray(v) ? v : [v]) expect(Number.isFinite(x as number), `${look}: ${d.name} finite`).toBe(true);
      }
      expect(Object.keys(u).sort()).toEqual(DESK_UNIFORMS.map((d) => d.name).sort());
    }
  });

  it('puts the mat and card rectangles, the mat constants and the table kind into the block', () => {
    const spec = workSurfaceFor(127, 177.8, 'right', 'construction');
    const u = deskUniforms(spec, view);
    const m = spec.mat;
    expect(u.u_matRect).toEqual([m.x, m.y, m.x + m.w, m.y + m.h]);
    expect(u.u_cardRect).toEqual([spec.card.x, spec.card.y, spec.card.x + spec.card.w, spec.card.y + spec.card.h]);
    expect(u.u_matPar).toEqual([8, 3, m.lineMm, m.boldMm]);
    expect(m.lineMm).toBeCloseTo(0.3, 9);
    expect(m.boldMm).toBeCloseTo(0.55, 9);
    expect(u.u_matOrigin).toEqual([m.origin.x, m.origin.y]);
    expect(u.u_tableKind).toBe(DESK_TABLE_KIND_INDEX[spec.table.kind]);
    expect(u.u_cardH).toBe(DESK_CARD_HEIGHT_MM);
    expect(u.u_pxPerMm).toBeCloseTo(deskPxPerMm(view), 12);
  });

  it('maps the three table kinds to 0, 1, 2 and every look to a kind', () => {
    expect(DESK_TABLE_KIND_INDEX).toEqual({ wood: 0, laminate: 1, bench: 2 });
    const kinds = new Set(LOOKS.map((l) => workSurfaceFor(127, 177.8, 'right', l).table.kind));
    expect([...kinds].sort()).toEqual(['bench', 'laminate', 'wood']);
  });

  it('recovers the canvas millimetre of a device pixel from the split origin (the shader formula) to a micrometre', () => {
    // pc = ((fd - hi) - lo) / pxPerMm with fd = (fragX, vpH - fragY); here in double precision as the exact reference.
    const spec = workSurfaceFor(127, 177.8, 'right', 'kraft');
    for (const [zoom, dpr] of [[1, 1], [8, 2], [32, 2]] as const) {
      const v = deskViewCentredOn(spec.mat.x + 5, spec.mat.y + 9, zoom, dpr, PX_PER_MM, 1440, 900);
      const u = deskUniforms(spec, v);
      const hi = u.u_originHi as number[];
      const lo = u.u_originLo as number[];
      const k = u.u_pxPerMm as number;
      const pc = ((720.5 - hi[0]) - lo[0]) / k;
      expect(pc).toBeCloseTo(spec.mat.x + 5 + 0.5 / k, 3);
    }
  });

  it('has the design defaults: vignette 12 %, 1 LSB dither, edge ramp 1.3 px, light from the upper left', () => {
    expect(DESK_POST_DEFAULT).toEqual({ vignette: 0.12, ditherLsb: 1.0, edgePx: DESK_EDGE_PX });
    expect(DESK_EDGE_PX).toBe(1.3);
    const [x, y, z] = DESK_WORK_LIGHT.dir;
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 2); // the shader normalises it; the constant is a rounded unit vector
    expect(x).toBeLessThan(0);
    expect(y).toBeLessThan(0);
    expect(z).toBeGreaterThan(0);
  });
});

describe('desk program: structure contract', () => {
  const src = DESK_FS;

  it('has one colour output, balanced brackets, constant loop bounds, no duplicate function definitions', () => {
    expect(colourOutputs(src)).toBe(1);
    expect(bracketBalance(src).ok).toBe(true);
    for (const b of loopBounds(src)) expect(b, 'loop bound').toMatch(/^-?\d+$/);
    expect(loopBounds(src).length).toBe(loopCount(src));
    const defs = definedFunctions(src);
    expect(new Set(defs).size).toBe(defs.length);
  });

  it('uses no sin-fract hash and no value-noise helper of the old library', () => {
    const text = stripGlslComments(src);
    expect(text).not.toMatch(/fract\s*\(\s*sin\s*\(/);
    expect(text).not.toMatch(/\bvnoise\b/);
    expect(text).not.toMatch(/\bfbm\s*\(/);
    // a sine of the board coordinate is a smooth curve, never a hash: it is not fed through fract
    expect(text).not.toMatch(/fract\s*\([^;]*sin\s*\(/);
  });

  it('calls every heavy helper from exactly one site of main (Z3)', () => {
    for (const h of ['bandFbm4', 'specks', 'sdDigit', 'scars', 'printInk', 'deskShadow', 'deskRectSd']) {
      expect(countCallSites(src, h, mainAt), `call sites of ${h} in main`).toBe(1);
    }
    // the vec4 line packer: the print (2), the ruler ticks and the laminate seam (1 + 1) are the only sites
    expect(countCallSites(src, 'gridCov4')).toBe(countCallSites(functionText(src, 'printInk') ?? '', 'gridCov4') + countCallSites(functionText(src, 'gridCov') ?? '', 'gridCov4') + countCallSites(src, 'gridCov4', mainAt));
  });

  it('keeps the loop-bearing heavy noise out of the program (no bandFbm8 / bandFbmL / fibres)', () => {
    for (const h of ['bandFbm8', 'bandFbmL', 'fibres', 'fibres2', 'edgeFibres', 'bandFbm4Lanes']) {
      expect(countCallSites(src, h, mainAt), h).toBe(0);
    }
  });

  it('defines every function it calls (the noiseH chunks it uses carry their own dependencies)', () => {
    const have = new Set(definedFunctions(src));
    for (const f of ['bandFbm4', 'specks', 'sdDigit', 'sdRBox', 'vnH', 'vis', 'hash42', 'hash12', 'toLin', 'toSrgb', 'deskShadow', 'deskRectSd', 'scars', 'printInk', 'gridCov4', 'lightSurf']) {
      expect(have.has(f), f).toBe(true);
    }
  });

  it('writes the alpha-0 early-out under the card and nothing else besides the single colour output', () => {
    const text = stripGlslComments(src);
    expect(text).toMatch(/if \(dCard < -2\.0 \* pix\) \{ o_color = vec4\(0\.0\); return; \}/);
    expect(text.match(/\bo_color\s*=/g)?.length).toBe(2);
  });

  it('shares one shadow model between the card on the mat and the mat on the table', () => {
    expect(DESK_SHADOW).toContain('float deskRectSd(');
    expect(DESK_SHADOW).toContain('vec2 deskShadow(');
    // the rig-light uniforms drive the slope of the cast
    const text = stripGlslComments(src);
    expect(text).toMatch(/u_lightDir/);
    expect(text).toMatch(/u_lightCol/);
    expect(text).toMatch(/u_ambCol/);
    expect(text).toMatch(/u_lightDist/);
  });

  it('has the vertex stage of a full-screen quad and no varyings', () => {
    expect(DESK_VS).toContain('a_unit');
    expect(colourOutputs(DESK_VS)).toBe(0);
    expect(bracketBalance(DESK_VS).ok).toBe(true);
  });

  it('builds the production source without the precision probe, and the probe variant differs only by that hook', () => {
    // the production source only carries the marker as a comment
    expect(stripGlslComments(src)).not.toContain('@probe');
    expect(src).not.toContain('o_color = vec4(mp, tp)');
    const probe = buildDeskFs({ probe: true });
    expect(probe).toContain('o_color = vec4(mp, tp); return;');
    expect(probe).not.toContain('// @probe');
    expect(probe.replace('o_color = vec4(mp, tp); return;', '// @probe')).toBe(src);
  });

  it('is deterministic: building twice gives the same source', () => {
    expect(buildDeskFs()).toBe(buildDeskFs());
    expect(DESK_FS).toBe(buildDeskFs());
  });
});
