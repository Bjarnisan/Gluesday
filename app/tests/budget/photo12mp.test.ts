/**
 * NFR-085 (docs/REQUIREMENTS.md): a piece built from a REAL 12 MP full-card photo.
 *
 * tests/budget/looks.mjs times the full-card photo piece with the only picture the harness can reach (900x900 px). A
 * camera photo is 12 MP: it decodes, is kept at full size by the import (MAX_PHOTO_SIDE 4000) and is resampled down to
 * the piece. The card is portrait, so the photo is too: 3000x4000, the camera held upright. This test makes such a
 * photo itself, inside the page, and builds a piece from it:
 *
 *   1. a vite dev server for the app (no build, nothing written to app/dist) and a headless browser;
 *   2. a 3000x4000 picture drawn in the page from a fixed seed (sky, sun, hills, trees, sensor noise) and encoded by the
 *      browser as a JPEG (quality 0.92), so it decodes like a camera file; nothing is downloaded or kept on disk;
 *   3. the JPEG goes through the app's own photo import (project/io.ts importPhotos), like a dropped file;
 *   4. a single image layer, the whole photo, scaled to cover the 1500x2100 px card (as looks.mjs), no glue;
 *      timed from setProject to engine.whenIdle(): first build, then 4 more with fresh layer ids (median);
 *   5. for scale, the same full-card piece from the demo card's own 900x900 picture (the looks.mjs case), same page.
 *
 * Gate: the first (cold) 12 MP build under the 400 ms of NFR-085, as looks.mjs gates photoPieceBuildMs, whenever the
 * browser has a real GPU. A software GL (SwiftShader, llvmpipe: headless Chromium in a cloud container, no GPU) is not
 * the machine the budget is for: there the numbers are printed and only the build itself is checked, unless
 * GLUESDAY_PHOTO_BUDGET=strict. The page runs on the dev server (unminified), not on the production build.
 * The test is skipped (and says why) when no browser can be launched.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, '..', '..');
const BUDGET_MS = 400; // NFR-085
const STRICT = process.env.GLUESDAY_PHOTO_BUDGET === 'strict';
const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software|microsoft basic render/i;
const W = 3000;
const H = 4000;

type Browser = { newPage(o?: object): Promise<Page>; close(): Promise<void>; version(): string };
type Page = {
  goto(url: string, o?: object): Promise<unknown>;
  waitForFunction(fn: string | (() => unknown), arg?: unknown, o?: object): Promise<unknown>;
  evaluate<R, A>(fn: (a: A) => R | Promise<R>, arg: A): Promise<R>;
  on(ev: string, fn: (e: { message?: string; text?(): string; type?(): string }) => void): void;
};

const { chromium } = createRequire(join(APP, 'package.json'))('playwright-core') as {
  chromium: { launch(o: object): Promise<Browser> };
};

/** Edge on the reference machine, then Playwright's own Chromium, then the Chromium of a cloud container. */
async function launch(): Promise<{ browser: Browser; how: string } | { browser: null; why: string }> {
  const tries: [string, object][] = [
    ['msedge', { channel: 'msedge' }],
    ['chromium', {}],
    ...(existsSync('/opt/pw-browsers/chromium') ? ([['/opt/pw-browsers/chromium', { executablePath: '/opt/pw-browsers/chromium' }]] as [string, object][]) : []),
  ];
  const errs: string[] = [];
  for (const [how, o] of tries) {
    try {
      const browser = await chromium.launch({ headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'], ...o });
      return { browser, how };
    } catch (e) {
      errs.push(`${how}: ${String((e as Error).message).split('\n')[0]}`);
    }
  }
  return { browser: null, why: errs.join('; ') };
}

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const r1 = (v: number) => Math.round(v * 10) / 10;
/** Straight to stderr, past vitest's console capture, so the numbers show when the test passes too. */
const say = (s: string) => process.stderr.write(s + '\n');

interface Result {
  renderer: string;
  jpegBytes: number;
  drawMs: number;
  encodeMs: number;
  importMs: number;
  asset: { width: number; height: number; mime: string };
  coverScale: number;
  pieces: number;
  pieceSizePx: [number, number] | null;
  firstMs: number;
  repeatMs: number[];
  small: { width: number; height: number; firstMs: number; repeatMs: number[] };
}

let server: { listen(): Promise<unknown>; close(): Promise<void>; resolvedUrls: { local: string[] } | null } | null = null;
let browser: Browser | null = null;
let skipWhy = '';

beforeAll(async () => {
  const l = await launch();
  if (!l.browser) {
    skipWhy = `no browser could be launched (${l.why})`;
    return;
  }
  browser = l.browser;
  say(`[photo12mp] browser ${l.how} ${browser.version()}`);
  const { createServer } = await import('vite');
  server = (await createServer({
    root: APP,
    configFile: join(APP, 'vite.config.ts'),
    logLevel: 'error',
    server: { port: 0, strictPort: false, host: '127.0.0.1', hmr: false, watch: null },
  })) as unknown as typeof server;
  await server!.listen();
}, 120000);

afterAll(async () => {
  await browser?.close().catch(() => {});
  await server?.close().catch(() => {});
});

describe('NFR-085: piece build from a real 12 MP full-card photo', () => {
  it('builds a 3000x4000 JPEG imported as a photo into one full-card piece within the budget', async (ctx) => {
    if (!browser || !server) {
      say(`[photo12mp] SKIPPED: ${skipWhy}`);
      ctx.skip();
      return;
    }
    const base = server.resolvedUrls!.local[0].replace(/\/$/, '');
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => console.error('[photo12mp pageerror]', String(e.message).slice(0, 300)));
    await page.goto(`${base}/?demo=1&ids=fixed&theme=kraft`, { waitUntil: 'load', timeout: 180000 });
    await page.waitForFunction(
      () => {
        const w = window as unknown as { __store?: { getState(): { project: { name: string; layers: unknown[] }; ui: { busy: unknown } } }; __engine?: unknown };
        const s = w.__store?.getState();
        return !!(s && w.__engine && s.project.name === 'Demo card' && s.project.layers.length >= 7 && !s.ui.busy);
      },
      null,
      { timeout: 180000 },
    );

    const res = await page.evaluate(
      async ({ W, H }): Promise<Result> => {
        /* eslint-disable @typescript-eslint/no-explicit-any */
        const w = window as any;
        const st = w.__store;
        const e = w.__engine;
        await e.whenWarm();
        await e.whenIdle();
        const gl = e.gl as WebGL2RenderingContext;
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown';

        // ---- the photo: a landscape drawn from a fixed seed, then camera-like sensor noise, then a JPEG
        let seed = 0x12345678;
        const rnd = () => {
          seed = (seed + 0x6d2b79f5) | 0;
          let t = seed;
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        let t0 = performance.now();
        const c = new OffscreenCanvas(W, H);
        const g = c.getContext('2d')!;
        const sky = g.createLinearGradient(0, 0, 0, H * 0.6);
        sky.addColorStop(0, '#2f5f9e');
        sky.addColorStop(0.7, '#9cc3e6');
        sky.addColorStop(1, '#f2d7b0');
        g.fillStyle = sky;
        g.fillRect(0, 0, W, H);
        const sun = g.createRadialGradient(W * 0.72, H * 0.3, 10, W * 0.72, H * 0.3, H * 0.35);
        sun.addColorStop(0, 'rgba(255,250,220,1)');
        sun.addColorStop(0.08, 'rgba(255,240,190,0.9)');
        sun.addColorStop(1, 'rgba(255,220,160,0)');
        g.fillStyle = sun;
        g.fillRect(0, 0, W, H);
        for (let k = 0; k < 40; k++) {
          // clouds
          g.fillStyle = `rgba(255,255,255,${0.08 + 0.12 * rnd()})`;
          g.beginPath();
          g.ellipse(W * rnd(), H * 0.35 * rnd(), 100 + 400 * rnd(), 30 + 90 * rnd(), 0, 0, Math.PI * 2);
          g.fill();
        }
        const hills = ['#55764a', '#3f6138', '#2f4b2a', '#243b20'];
        hills.forEach((col, i) => {
          const y0 = H * (0.5 + i * 0.1);
          g.fillStyle = col;
          g.beginPath();
          g.moveTo(0, H);
          for (let x = 0; x <= W; x += 20) g.lineTo(x, y0 + Math.sin(x / (300 + 150 * i) + i * 2) * 90 + Math.sin(x / 97 + i) * 18 + rnd() * 10);
          g.lineTo(W, H);
          g.closePath();
          g.fill();
        });
        for (let k = 0; k < 900; k++) {
          // trees, smaller further away
          const y = H * (0.58 + 0.4 * rnd());
          const s = 8 + 120 * ((y - H * 0.58) / (H * 0.4)) * (0.5 + rnd());
          const x = W * rnd();
          g.fillStyle = `hsl(${95 + 40 * rnd()},${30 + 30 * rnd()}%,${12 + 18 * rnd()}%)`;
          g.beginPath();
          g.moveTo(x, y - s * 2.2);
          g.lineTo(x - s * 0.6, y);
          g.lineTo(x + s * 0.6, y);
          g.closePath();
          g.fill();
          g.fillStyle = '#3b2a1c';
          g.fillRect(x - s * 0.06, y, s * 0.12, s * 0.35);
        }
        const id = g.getImageData(0, 0, W, H);
        const d = id.data;
        for (let i = 0; i < d.length; i += 4) {
          // per-pixel luminance + a little chroma noise, as a camera at ISO 400 leaves it
          const n = (rnd() - 0.5) * 18;
          d[i] = d[i] + n + (rnd() - 0.5) * 6;
          d[i + 1] = d[i + 1] + n + (rnd() - 0.5) * 6;
          d[i + 2] = d[i + 2] + n + (rnd() - 0.5) * 6;
        }
        g.putImageData(id, 0, 0);
        const drawMs = performance.now() - t0;
        t0 = performance.now();
        const jpeg = await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
        const encodeMs = performance.now() - t0;

        // ---- the app's own import (decode, size check, clean), as a dropped camera file
        // the module the app itself loaded (same URL on the dev server); a string, so vitest leaves the import() alone
        const io = await (0, eval)("import('/src/project/io.ts')");
        t0 = performance.now();
        const [meta] = await io.importPhotos([new File([jpeg], 'IMG_3000x4000.JPG', { type: 'image/jpeg' })]);
        const importMs = performance.now() - t0;
        if (!meta) throw new Error('the 12 MP photo was not imported');

        // ---- one full-card photo piece on a 1500x2100 px card (as looks.mjs), timed setProject -> whenIdle
        const CW = 1500;
        const CH = 2100;
        const demo = structuredClone(st.getState().project);
        const img = demo.layers.find((l: any) => l.kind === 'image');
        if (!img) throw new Error('the demo card has no image layer to copy');
        const card = structuredClone(demo);
        card.canvas = { widthPx: CW, heightPx: CH, dpi: 300 };
        card.assets = { ...card.assets, [meta.id]: meta };
        const mkFrom = (m: { id: string; width: number; height: number }) => (lid: string, lseed: number) => {
          const l = structuredClone(img);
          l.id = lid;
          l.seed = lseed;
          l.name = 'full-card photo';
          l.sourceAssetId = m.id;
          l.maskAssetId = null;
          l.crop = { x: 0, y: 0, w: m.width, h: m.height };
          l.sourceScale = 1;
          l.transform = { ...l.transform, x: CW / 2, y: CH / 2, rotation: 0, scale: Math.max(CH / m.height, CW / m.width) };
          l.look = { ...(l.look ?? {}), glue: { ...(l.look?.glue ?? {}), type: 'none' } };
          l.elevationMm = 0;
          return l;
        };
        const mk = mkFrom(meta);
        const blank = structuredClone(card);
        blank.layers = [];
        const solo = (l: any) => {
          const p = structuredClone(card);
          p.layers = [l];
          return p;
        };
        const buildOnce = async (p: any) => {
          const s = performance.now();
          st.getState().setProject(p, { resetHistory: true });
          await e.whenIdle();
          return performance.now() - s;
        };
        await buildOnce(blank);
        const firstMs = await buildOnce(solo(mk('photo12mp0', 7)));
        const built = e.renderInput(e.getProject()).layers.flatMap((l: any) => l.built?.pieces ?? []);
        const p0 = built[0];
        const pieceSizePx: [number, number] | null = p0 ? [p0.width ?? p0.w ?? 0, p0.height ?? p0.h ?? 0] : null;
        const repeatMs: number[] = [];
        for (let i = 1; i <= 4; i++) {
          await buildOnce(blank);
          repeatMs.push(await buildOnce(solo(mk(`photo12mp${i}`, 7 + i))));
        }
        // for scale: the demo card's own picture as the same full-card piece (the looks.mjs case)
        const sm = demo.assets[img.sourceAssetId];
        const mkSmall = mkFrom(sm);
        await buildOnce(blank);
        const smallFirst = await buildOnce(solo(mkSmall('small0', 7)));
        const smallRepeat: number[] = [];
        for (let i = 1; i <= 4; i++) {
          await buildOnce(blank);
          smallRepeat.push(await buildOnce(solo(mkSmall(`small${i}`, 7 + i))));
        }
        return {
          renderer,
          jpegBytes: jpeg.size,
          drawMs,
          encodeMs,
          importMs,
          asset: { width: meta.width, height: meta.height, mime: meta.mime },
          coverScale: mk('x', 1).transform.scale,
          pieces: built.length,
          pieceSizePx,
          firstMs,
          repeatMs,
          small: { width: sm.width, height: sm.height, firstMs: smallFirst, repeatMs: smallRepeat },
        };
      },
      { W, H },
    );

    const rep = median(res.repeatMs);
    const smallRep = median(res.small.repeatMs);
    const gated = STRICT || !SOFTWARE_GL.test(res.renderer);
    say(
      `[photo12mp] renderer ${res.renderer}\n` +
        `[photo12mp] photo ${res.asset.width}x${res.asset.height} ${res.asset.mime}, JPEG ${(res.jpegBytes / 1048576).toFixed(2)} MB ` +
        `(drawn ${r1(res.drawMs)} ms, encoded ${r1(res.encodeMs)} ms); import ${r1(res.importMs)} ms\n` +
        `[photo12mp] piece: ${res.pieces} built, cover scale ${res.coverScale.toFixed(4)}, size ${res.pieceSizePx?.join('x') ?? '?'} px\n` +
        `[photo12mp] 12 MP build setProject -> idle: first ${r1(res.firstMs)} ms, repeat median ${r1(rep)} ms (${res.repeatMs.map(r1).join(' / ')})\n` +
        `[photo12mp] ${res.small.width}x${res.small.height} demo picture, same piece: first ${r1(res.small.firstMs)} ms, repeat median ${r1(smallRep)} ms ` +
        `(${res.small.repeatMs.map(r1).join(' / ')}); 12 MP / small: first x${(res.firstMs / res.small.firstMs).toFixed(2)}, repeat x${(rep / smallRep).toFixed(2)}\n` +
        `[photo12mp] NFR-085 budget ${BUDGET_MS} ms on the first build: ` +
        (gated ? (res.firstMs < BUDGET_MS ? 'PASS' : 'OVER') : 'not gated (software GL, not the reference machine; GLUESDAY_PHOTO_BUDGET=strict gates it)'),
    );
    expect(res.asset).toMatchObject({ width: W, height: H, mime: 'image/jpeg' });
    expect(res.jpegBytes).toBeGreaterThan(1_000_000); // a camera-like JPEG, not a flat picture
    expect(res.pieces).toBe(1);
    if (gated) expect(res.firstMs).toBeLessThan(BUDGET_MS);
  }, 400000);
});
