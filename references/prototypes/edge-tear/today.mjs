/** Runs the app's present tornCut without a build step: Node strips the types, the hook adds the missing extensions. */
import { registerHooks } from 'node:module';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && ctx.parentURL && !/\.(m?js|ts|json)$/.test(spec)) {
      const b = fileURLToPath(new URL(spec, ctx.parentURL));
      for (const f of [b + '.ts', b + '/index.ts']) if (existsSync(f) && statSync(f).isFile()) return next(pathToFileURL(f).href, ctx);
    }
    return next(spec, ctx);
  },
  // type stripping does not know parameter properties: turn `constructor(readonly a: T)` into an assignment
  load(url, ctx, next) {
    if (!url.endsWith('.ts')) return next(url, ctx);
    const source = readFileSync(fileURLToPath(url), 'utf8').replace(/constructor\(([^)]*)\)\s*\{/g, (all, args) => {
      const names = [];
      const plain = args.replace(/((?:(?:public|private|protected|readonly)\s+)+)(\w+)/g, (_, mod, name) => { names.push(name); return name; });
      return names.length ? `constructor(${plain}) { ${names.map((n) => `this.${n} = ${n};`).join(' ')}` : all;
    });
    return { format: 'module-typescript', source, shortCircuit: true };
  },
});
const app = new URL('../../../app/src/', import.meta.url);
const { tornCut } = await import(new URL('cut/torn.ts', app));
const { getPaperType } = await import(new URL('model/papers.ts', app));
const { Rng } = await import(new URL('util/random.ts', app));

/** ring in mm -> { ring (mm), meta, ms } */
export function today(ringMm, { seed = 1, ladder = 0.5, paper = 'cardstock', grain = 0, pxPerMm = 12 } = {}) {
  const ctx = { pxPerMm, skill: ladder, ladder, rough: 0.5, marginMm: 3, seed, rng: new Rng(seed), paper: getPaperType(paper), look: {}, featureMm: 40, grainAngle: grain };
  const t0 = performance.now();
  const r = tornCut([ringMm.map(([x, y]) => [x * pxPerMm, y * pxPerMm])], ctx);
  return { ms: performance.now() - t0, meta: r.meta, ring: r.rings[0].map(([x, y]) => [x / pxPerMm, y / pxPerMm]) };
}
