#!/usr/bin/env node
/**
 * Contact sheets of every cut tool at the nine ladder levels (Daycare 0 .. God-like 1) through the cut debug page.
 *
 *   node scripts/cut-contact-sheet.mjs [--out <dir>] [--base http://localhost:5173]
 *        [--subjects tree,ornament,star,letters,snowflake] [--views paper,outline,plan,events]
 *        [--tools scissors,knife,torn,burned,folded,pinking,deckle,laser] [--levels 0,0.125,...,1]
 *        [--scale 0.3] [--margin <mm>] [--holes auto|keep|fill] [--paper printer] [--size 70]
 *
 * One PNG per subject x view x tool (a row of the nine levels): <out>/<subject>_<view>_<tool>.png, plus
 * <out>/index.html that shows them all. view=plan and view=events need the scissors v2 debug hook.
 * Needs the Vite dev server (npm run dev). Uses Edge headless (playwright-core, no download).
 */
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const base = opt('base', 'http://localhost:5173');
const out = path.resolve(opt('out', path.join(process.cwd(), 'contact-sheets')));
const subjects = opt('subjects', 'tree,ornament,star,letters,snowflake').split(',');
const views = opt('views', 'paper,outline').split(',');
const tools = opt('tools', 'scissors,knife,torn,burned,folded,pinking,deckle,laser').split(',');
const levels = opt('levels', '0,0.125,0.25,0.375,0.5,0.625,0.75,0.875,1');
const scale = opt('scale', '0.3');
const extra = ['margin', 'holes', 'paper', 'size', 'rough', 'seed', 'text', 'style']
  .map((k) => [k, opt(k, null)])
  .filter(([, v]) => v !== null)
  .map(([k, v]) => `&${k}=${encodeURIComponent(v)}`)
  .join('');

fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 2400, height: 900 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
const files = [];
let failed = 0;
try {
  for (const subject of subjects)
    for (const view of views)
      for (const tool of tools) {
        const url = `${base}/cutdebug.html?subject=${subject}&tools=${tool}&skills=${levels}&view=${view}&scale=${scale}&cols=9${extra}`;
        await page.goto(url, { waitUntil: 'load', timeout: 240000 });
        await page.waitForFunction(() => window.__harnessDone === true, null, { timeout: 240000 });
        const err = await page.evaluate(() => window.__harnessError);
        if (err) {
          failed++;
          console.log(`[error] ${subject} ${view} ${tool}: ${err.split('\n')[0]}`);
        }
        const name = `${subject}_${view}_${tool}.png`;
        await page.screenshot({ path: path.join(out, name), fullPage: true });
        files.push({ name, subject, view, tool });
        console.log(`saved ${name}`);
      }
} finally {
  await browser.close();
}
const names = ['Daycare', '.125', 'Kindergarten', '.375', 'Weekend crafter', '.625', 'Master paper artist', '.875', 'God-like'];
fs.writeFileSync(
  path.join(out, 'index.html'),
  `<!doctype html><meta charset="utf-8"><title>Cut contact sheets</title><style>body{background:#222;color:#ddd;font:13px sans-serif} img{max-width:100%;display:block;margin:4px 0 18px}</style>
<h1>Cut tools at the nine levels</h1><p>Columns: ${names.join(' | ')}</p>
${files.map((f) => `<h3>${f.subject} - ${f.view} - ${f.tool}</h3><img src="${f.name}">`).join('\n')}`,
);
console.log(`${files.length} sheets -> ${out}${failed ? ` (${failed} with errors)` : ''}`);
process.exit(failed ? 1 : 0);
