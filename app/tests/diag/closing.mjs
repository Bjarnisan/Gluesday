#!/usr/bin/env node
/**
 * Closes the program's tab in every way that matters and asks the next start what it thinks happened: closed at rest, closed while the page
 * stands still over what a press of the mouse set going (the browser ends it after half a second, without a goodbye), and really crashed, at
 * rest. And listens whether a page that nobody touches keeps still.
 *
 *   node tests/diag/closing.mjs --base http://localhost:5173      (GLUESDAY_BROWSER = another browser than Edge)
 *
 * Exit code 1 when a close is told as a crash, or the crash is not.
 */
import { chromium } from 'playwright-core';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const i = process.argv.indexOf('--base'), BASE = (i > 0 ? process.argv[i + 1] : 'http://localhost:5173').replace(/\/$/, ''), dir = mkdtempSync(join(tmpdir(), 'gluesday-close-'));
const ctx = await chromium.launchPersistentContext(dir, { ...(process.env.GLUESDAY_BROWSER ? { executablePath: process.env.GLUESDAY_BROWSER } : { channel: 'msedge' }), headless: true, args: ['--enable-unsafe-swiftshader'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
/** How often each page has said that it lives (diag/still.ts). */
await ctx.addInitScript(() => {
  const post = Worker.prototype.postMessage;
  window.__pulses = 0;
  Worker.prototype.postMessage = function (...a) {
    if (a[0] && typeof a[0] === 'object' && 'pulse' in a[0]) window.__pulses++;
    return post.apply(this, a);
  };
});
/** The next start: its own session, and what it has written of the others once it has looked. */
const next = async () => {
  const p = await ctx.newPage();
  await p.goto(`${BASE}/`, { waitUntil: 'load' });
  await sleep(6000); // (it looks at its start; and the pulse is listened to once the page has had time)
  const all = await p.evaluate(() => JSON.parse(localStorage.getItem('gluesday.sessions') ?? '{}')), id = Object.values(all).sort((a, b) => b.startedAt - a.startedAt)[0]?.id;
  if (!id) throw new Error('the page keeps no sessions');
  return { page: p, id, all };
};
let now = await next();
{
  const count = () => now.page.evaluate(() => window.__pulses);
  // (a start goes on for a while: pictures land, the card is kept once)
  let idle = Infinity, from = await count();
  for (let t = 0; t < 40 && idle; t += 5) {
    await sleep(5000);
    const n = await count();
    idle = n - from;
    from = n;
  }
  await now.page.mouse.move(300, 300);
  await now.page.mouse.move(320, 310);
  await sleep(2000);
  const awake = (await count()) - from, ok = !idle && awake > 4;
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'} the pulse: ${idle} beats in 5 s at rest, ${awake} in the 2 s after a move`);
}
for (const [name, block, how] of [['closed at rest', 0, 'close'], ['closed, still for 0.8 s after a press', 800, 'close'], ['closed, still for 4 s after a press', 4000, 'close'], ['crashed', 0, 'crash']]) {
  const { page, id } = now;
  if (block) {
    // (at rest, as a person's page is before the press)
    await page.evaluate((ms) => window.addEventListener('pointerdown', () => { const t = performance.now(); while (performance.now() - t < ms); }, { once: true }), block);
    await sleep(5000);
    void page.mouse.move(300, 300).then(() => page.mouse.down()).catch(() => {});
    await sleep(100);
  }
  if (how === 'crash') page.goto('chrome://crash').catch(() => {});
  else page.close().catch(() => {});
  await sleep(1500);
  now = await next();
  const told = now.all[id]?.state, right = told === (how === 'crash' ? 'crashed' : 'closed');
  if (!right) bad++;
  console.log(`${right ? 'PASS' : 'FAIL'} ${name}: told as ${told}`);
}
await ctx.close();
rmSync(dir, { recursive: true, force: true });
process.exitCode = bad ? 1 : 0;
