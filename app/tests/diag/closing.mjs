#!/usr/bin/env node
/**
 * Closes the program's tab in every way that matters and asks the next start what it thinks happened: closed at rest, closed while the page
 * stands still (the browser ends it after half a second, without a goodbye), and really crashed, at rest.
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
for (const [name, block, how] of [['closed at rest', 0, 'close'], ['closed, still for 0.8 s', 800, 'close'], ['closed, still for 4 s', 4000, 'close'], ['crashed', 0, 'crash']]) {
  const { page, id } = now;
  if (block) {
    page.evaluate((ms) => void setTimeout(() => { const t = performance.now(); while (performance.now() - t < ms); }, 0), block).catch(() => {});
    await sleep(30);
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
