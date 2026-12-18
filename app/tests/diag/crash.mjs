#!/usr/bin/env node
/**
 * End-to-end crash recovery and logging checks in the real app (headless Edge).
 *
 *   node tests/diag/crash.mjs [--headed] [--shots <dir>]
 *
 * Requires the Vite dev server on http://localhost:5173 (and, for the app.log checks, a backend
 * with GET /api/log; an older backend answers 404 and those checks are skipped with a message).
 * Uses ONE persistent browser profile in a temp folder, so localStorage and IndexedDB carry over
 * from page to page like they do for a real user:
 *   6. normal close with unsaved changes -> the corner "Unsaved work found!" note, not the crash note
 *   7. two tabs open -> no false crash report
 *   1. real renderer crash (CDP Page.crash) -> crash note -> Restore -> same pieces -> "view the
 *      log file?" -> View log -> the viewer shows the crashed session; app.log has its entries
 *   5. restore, crash again within 90 s -> the crash-loop wording
 *   4. unhandled rejection -> toast with View log; a second one within 60 s -> no second toast
 *   3. region error -> the patch shows, the rest works, Try again; no crash note after a reload
 *   2. render error -> the crash screen -> View log shows the error and its stack -> Reload ->
 *      the crash note
 * The order matters: each step starts from the state the one before left behind.
 * Exit code 1 on any failure.
 */
import { chromium } from 'playwright-core';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const args = process.argv.slice(2);
const headed = args.includes('--headed');
const shotsIdx = args.indexOf('--shots');
const SHOTS = shotsIdx >= 0 ? args[shotsIdx + 1] : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
// ?level=all: the full interface (this session only, never stored), so the crash dialogs show every control whatever the first-run default is
const BASE = 'http://localhost:5173/?level=all';

// the crash note waits for the viewport's warm-up card (at most 12 s) before it shows
const NOTE_TIMEOUT = 45_000;

const watchdog = setTimeout(() => {
  console.log('  FAIL watchdog: the test took longer than 10 minutes');
  process.exit(1);
}, 600_000);
watchdog.unref();

let failures = 0;
let skips = 0;
const check = (cond, name, detail) => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${!cond && detail ? `\n       ${String(detail).slice(0, 400)}` : ''}`);
  if (!cond) failures++;
  return cond;
};
const skip = (name, why) => {
  skips++;
  console.log(`  SKIP ${name}\n       ${why}`);
};
const shot = async (page, name) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => {});
};

const dir = mkdtempSync(join(tmpdir(), 'gluesday-crash-'));
const ctx = await chromium.launchPersistentContext(dir, {
  channel: 'msedge',
  headless: !headed,
  viewport: { width: 1500, height: 950 },
  args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'],
});
// Cut the Vite HMR websocket: other work edits files and a full reload would wipe a page mid-test.
await ctx.routeWebSocket(/:5173/, () => {});

const EXPECTED_ERRORS = /Test crash|Target crashed|Page crashed/;
async function open() {
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(90_000);
  page.on('pageerror', (e) => {
    if (!EXPECTED_ERRORS.test(e.message)) console.log(`   [pageerror] ${e.message.slice(0, 200)}`);
  });
  // "Leave site?" (unsaved changes) must let the reload go ahead; anything else is unexpected
  page.on('dialog', (d) => {
    if (d.type() !== 'beforeunload') console.log(`   [dialog] ${d.type()} ${d.message().slice(0, 120)}`);
    void (d.type() === 'beforeunload' ? d.accept() : d.dismiss());
  });
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.__projectIO && !!window.__gluesdayDiag, null, { timeout: 90_000 });
  return page;
}

/** A card with `n` pieces, then waits for its (debounced) autosave. */
async function makeCard(page, name, n = 3) {
  await page.evaluate(
    ({ name, n }) => {
      const { store, factory } = window.__projectIO;
      store.useStore.getState().setProject(factory.createProject({ name }));
      const st = store.useStore.getState();
      for (let i = 0; i < n; i++) st.addLayer(factory.createShapeLayer(st.project, 'star', '#e8b23a'));
    },
    { name, n },
  );
  await page.waitForFunction(
    (nm) => {
      const { autosave, store } = window.__projectIO;
      return !!autosave.lastAutosaveTime() && store.useStore.getState().project.name === nm && !autosave.hasUnautosavedChanges();
    },
    name,
    { timeout: 20_000 },
  );
}

const sessionId = (page) => page.evaluate(() => window.__gluesdayDiag.session.currentSessionId());
const pieces = (page) => page.evaluate(() => window.__projectIO.store.useStore.getState().project.layers.length);
const cardName = (page) => page.evaluate(() => window.__projectIO.store.useStore.getState().project.name);

/** Kills the renderer the way a real crash does (no pagehide, no unload). */
async function crashRenderer(page) {
  const cdp = await ctx.newCDPSession(page);
  void cdp.send('Page.crash').catch(() => {});
  await new Promise((r) => setTimeout(r, 1000));
  await page.close().catch(() => {});
}

const CRASH_NOTE = '[data-testid="crash-note"]';
const ASK_LOG = '[data-testid="ask-log"]';
const flat = async (loc) => (await loc.first().innerText()).replace(/\s+/g, ' ');

/**
 * The Crash log viewer's text once its lines are in: it says "Reading the log…" until GET /api/log
 * answers, so a check right after it appears would read the placeholder. Polls until `ok(text)`
 * holds (or 20 s), then returns the text either way.
 */
async function viewerText(page, ok) {
  const log = page.locator('.dg-viewer .dg-log');
  await log.waitFor({ timeout: 20_000 });
  let text = '';
  for (const until = Date.now() + 20_000; Date.now() < until; await page.waitForTimeout(250)) {
    text = await log.innerText().catch(() => '');
    if ((await page.locator('.dg-viewer .dg-log .dg-loading').count()) === 0 && ok(text)) break;
  }
  return text;
}

/**
 * app.log (through GET /api/log) has the session's header and at least one of its entries. The
 * new page re-ships what the crashed one could not, so this polls for a while. Skipped with a
 * message when the running backend has no /api/log yet.
 */
async function checkAppLog(page, sid) {
  const deadline = Date.now() + 25_000;
  let last = null;
  for (;;) {
    last = await page.evaluate(async (sid) => {
      try {
        const r = await fetch(`/api/log?session=${encodeURIComponent(sid)}&tail=5000`, { cache: 'no-store' });
        let j = null;
        try {
          j = await r.json();
        } catch {}
        const raw = j && j.lines;
        const lines = Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? raw.split(/\r?\n/) : [];
        return { status: r.status, lines };
      } catch (e) {
        return { status: 0, lines: [], error: String(e) };
      }
    }, sid);
    if (last.status === 404 || last.status === 405) {
      skip('app.log has the crashed session', 'The running backend is an older version without /api/log (it answered 404). Restart Gluesday to run these checks.');
      return;
    }
    if (last.status === 0) {
      skip('app.log has the crashed session', `The backend is not reachable (${last.error ?? 'no answer'}).`);
      return;
    }
    const header = last.lines.some((l) => l.includes(sid) && /started/.test(l));
    const entry = new RegExp(`^\\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d\\.\\d{3}\\s+\\w+\\s+${sid}\\s`);
    const entries = last.lines.filter((l) => entry.test(l)).length;
    if ((last.status === 200 && header && entries > 0) || Date.now() > deadline) {
      check(last.status === 200, `GET /api/log answers (${last.status})`);
      check(header, 'app.log has the crashed session\'s header line', last.lines.slice(-5).join(' | '));
      check(entries > 0, `app.log has entries of the crashed session (${entries})`);
      return;
    }
    await page.waitForTimeout(1500);
  }
}

try {
  for (const p of ctx.pages()) await p.close();

  // ---------------------------------------------------------------------------------------------
  console.log('6. normal close with unsaved changes -> the corner note, not the crash note');
  const a = await open();
  await makeCard(a, 'Closed card');
  await a.close();
  const b = await open();
  await b.waitForSelector('.pp-restore', { timeout: NOTE_TIMEOUT });
  check(/Unsaved work found/.test(await b.locator('.pp-restore').innerText()), 'the corner note says "Unsaved work found!"');
  check((await b.locator(CRASH_NOTE).count()) === 0, 'no crash note');
  await shot(b, '6-unsaved-work');
  await b.locator('.pp-restore').getByRole('button', { name: 'Restore', exact: true }).click();
  await b.waitForFunction(() => window.__projectIO.store.useStore.getState().project.name === 'Closed card', null, { timeout: 15_000 });
  check(true, 'Restore brings the card back');

  // ---------------------------------------------------------------------------------------------
  console.log('7. two tabs open -> no false crash report');
  const second = await open();
  await second.waitForTimeout(3000);
  check((await second.locator(CRASH_NOTE).count()) === 0, 'the second tab shows no crash note');
  check((await second.locator(ASK_LOG).count()) === 0, 'the second tab does not ask about the log');
  const alive = await second.evaluate(() => window.__gluesdayDiag.session.aliveSessionIds());
  check(alive.length >= 1, `the first tab counts as still open (${alive.length})`);
  await second.close();

  // ---------------------------------------------------------------------------------------------
  console.log('1. real renderer crash -> crash note -> Restore -> view the log');
  await makeCard(b, 'Crash card', 4);
  const crashedSid = await sessionId(b);
  await crashRenderer(b);
  const c = await open();
  await c.waitForSelector(CRASH_NOTE, { timeout: NOTE_TIMEOUT });
  const t1 = await flat(c.locator(CRASH_NOTE));
  check(/Gluesday closed unexpectedly/.test(t1), 'step 1 title', t1);
  check(/while you were working on “Crash card”/.test(t1) && /\(4 pieces\)/.test(t1), 'step 1 names the card and its pieces', t1);
  await shot(c, '1-crash-note');
  await c.locator(CRASH_NOTE).getByRole('button', { name: 'Restore my card' }).click();
  await c.waitForSelector(ASK_LOG, { timeout: 20_000 });
  check(true, 'step 2 follows');
  check((await pieces(c)) === 4 && (await cardName(c)) === 'Crash card', `the restored card has the same pieces (${await pieces(c)})`);
  const t2 = await flat(c.locator(ASK_LOG));
  check(/Do you want to view the log file\? It shows what happened, so the crash can be fixed\./.test(t2), 'step 2 asks the question', t2);
  await shot(c, '1-ask-log');
  await c.locator(ASK_LOG).getByRole('button', { name: 'View log', exact: true }).click();
  // the viewer first says "Reading the log…": wait for the real lines
  const viewer = await viewerText(c, (t) => t.includes(`session ${crashedSid} started`));
  check(viewer.includes(`session ${crashedSid} started`), 'the viewer shows the crashed session\'s header', viewer.slice(0, 300));
  check(/card changed to “Crash card”|autosave written/.test(viewer), 'the viewer shows entries of the crashed session', viewer.slice(0, 300));
  await shot(c, '1-log-viewer');
  await checkAppLog(c, crashedSid);
  await c.keyboard.press('Escape');
  await c.waitForSelector('.dg-viewer', { state: 'detached', timeout: 10_000 });
  check(true, 'Esc closes the viewer');

  // ---------------------------------------------------------------------------------------------
  console.log('5. restore, crash again within 90 s -> the crash-loop wording');
  await c.waitForTimeout(1000);
  await crashRenderer(c);
  const d = await open();
  await d.waitForSelector(CRASH_NOTE, { timeout: NOTE_TIMEOUT });
  const t5 = await flat(d.locator(CRASH_NOTE));
  check(/Gluesday closed again/.test(t5) && /closed again soon after restoring “Crash card”/.test(t5), 'crash-loop wording', t5);
  check(/Restore anyway/.test(t5) && /Start fresh \(keep the autosave\)/.test(t5), 'crash-loop buttons', t5);
  await shot(d, '5-crash-loop');
  await d.keyboard.press('Escape');
  await d.waitForSelector(ASK_LOG, { timeout: 20_000 });
  await d.keyboard.press('Escape');
  await d.waitForSelector(ASK_LOG, { state: 'detached', timeout: 10_000 });
  const rec = await d.evaluate(() => window.__projectIO.autosave.getRecoveryDetails());
  check(rec.card?.name === 'Crash card', 'Esc = start fresh, and the autosave is kept');

  // ---------------------------------------------------------------------------------------------
  console.log('4. unhandled rejection -> a toast with View log, once a minute');
  await d.evaluate(() => window.__gluesdayDiag.crash('rejection'));
  const toast = d.locator('.pp-toast-has-action');
  await toast.first().waitFor({ timeout: 10_000 });
  check(/Something went wrong \(it's in the log\)/.test(await toast.first().innerText()), 'toast text');
  await shot(d, '4-toast');
  await d.evaluate(() => window.__gluesdayDiag.crash('rejection'));
  await d.waitForTimeout(1200);
  check((await toast.count()) === 1, `no second toast within 60 s (${await toast.count()})`);
  await toast.first().getByRole('button', { name: 'View log' }).click();
  await d.waitForSelector('.dg-viewer .dg-row.is-error', { timeout: 20_000 });
  check(/Unhandled promise rejection: Error: Test crash/.test(await d.locator('.dg-viewer .dg-log').innerText()), 'the viewer shows the rejection');
  await d.keyboard.press('Escape');
  await d.waitForSelector('.dg-viewer', { state: 'detached', timeout: 10_000 });

  // ---------------------------------------------------------------------------------------------
  console.log('3. region error -> the patch, the rest keeps working');
  await d.evaluate(() => window.__gluesdayDiag.crash('region'));
  await d.waitForSelector('.dg-patch', { timeout: 10_000 });
  check(/This panel came unglued\./.test(await d.locator('.dg-patch').innerText()), 'the patch says the panel came unglued');
  await shot(d, '3-region-patch');
  check((await d.locator('[data-testid="crash-screen"]').count()) === 0, 'no crash screen');
  // the menus still work: Help -> Crash log… opens the viewer
  await d.click('[data-menu="help"]');
  await d.getByText('Crash log…').first().click();
  const t3 = await viewerText(d, (t) => /came unglued|Test crash \(region\)/.test(t));
  check(/came unglued|Test crash \(region\)/.test(t3), 'Help → Crash log… shows the region error', t3.slice(-300));
  await d.keyboard.press('Escape');
  await d.waitForSelector('.dg-viewer', { state: 'detached', timeout: 10_000 });
  // the store and the viewport still take edits
  const before = await pieces(d);
  await d.evaluate(() => {
    const { store, factory } = window.__projectIO;
    const st = store.useStore.getState();
    st.addLayer(factory.createShapeLayer(st.project, 'heart', '#c33'));
  });
  check((await pieces(d)) === before + 1, 'the card still takes new pieces');
  await d.locator('.dg-patch').getByRole('button', { name: 'Try again' }).click();
  await d.waitForSelector('.dg-patch', { state: 'detached', timeout: 10_000 });
  check(true, 'Try again brings the panel back');
  await d.reload({ waitUntil: 'load' });
  await d.waitForFunction(() => !!window.__projectIO && !!window.__gluesdayDiag, null, { timeout: 90_000 });
  await d.waitForFunction(() => !document.querySelector('.vp-warm'), null, { timeout: 30_000 }).catch(() => {});
  await d.waitForTimeout(2500);
  check((await d.locator(CRASH_NOTE).count()) === 0 && (await d.locator(ASK_LOG).count()) === 0, 'no crash note after a reload');

  // ---------------------------------------------------------------------------------------------
  console.log('2. render error -> the crash screen -> View log -> Reload -> the crash note');
  await makeCard(d, 'Render crash card', 2);
  await d.evaluate(() => window.__gluesdayDiag.crash('render'));
  const screen = d.locator('[data-testid="crash-screen"]');
  await screen.waitFor({ timeout: 15_000 });
  await d.waitForFunction(() => /autosaved at|couldn't autosave/.test(document.querySelector('.dg-cs-text')?.textContent ?? ''), null, { timeout: 10_000 }).catch(() => {});
  const ts = (await screen.innerText()).replace(/\s+/g, ' ');
  check(/Oops, something came unglued\./i.test(ts), 'the crash screen shows', ts.slice(0, 200));
  check(/Do you want to view the log file\?/.test(ts), 'the crash screen asks about the log');
  check(/Your work was autosaved at/.test(ts), 'the crash screen says when the work was autosaved', ts.slice(0, 200));
  await shot(d, '2-crash-screen');
  await screen.getByRole('button', { name: 'View log' }).click();
  await d.waitForSelector('.dg-cs-log', { timeout: 10_000 });
  const inline = await d.locator('.dg-cs-log').innerText();
  check(/Test crash \(render\)/.test(inline), 'View log shows the error');
  check(/\n\s*at \S+/.test(inline), 'View log shows its stack');
  await shot(d, '2-crash-screen-log');
  const marker = await d.evaluate(() => JSON.parse(localStorage.getItem('gluesday.sessions') ?? '{}')[window.__gluesdayDiag.session.currentSessionId()]);
  check(marker?.state === 'crashed', `the session is marked crashed (${marker?.state})`);
  const loaded = d.waitForEvent('load', { timeout: 30_000 });
  await screen.getByRole('button', { name: 'Reload Gluesday' }).click();
  await loaded;
  await d.waitForFunction(() => !!window.__gluesdayDiag, null, { timeout: 90_000 });
  await d.waitForSelector(CRASH_NOTE, { timeout: NOTE_TIMEOUT });
  const t6 = await flat(d.locator(CRASH_NOTE));
  check(/Gluesday closed unexpectedly/.test(t6) && /“Render crash card”/.test(t6), 'the crash note after Reload', t6);
  await d.locator(CRASH_NOTE).getByRole('button', { name: 'Restore my card' }).click();
  await d.waitForSelector(ASK_LOG, { timeout: 20_000 });
  check((await pieces(d)) === 2, 'the restored card has its 2 pieces');
  await d.locator(ASK_LOG).getByRole('button', { name: 'Not now' }).click();
  await d.waitForSelector(ASK_LOG, { state: 'detached', timeout: 10_000 });
} catch (e) {
  failures++;
  console.log('  FAIL exception', e.stack || e);
} finally {
  await ctx.close().catch(() => {});
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {}
}
console.log(failures ? `${failures} FAILURE(S)${skips ? `, ${skips} skipped` : ''}` : `all crash checks passed${skips ? ` (${skips} skipped, see above)` : ''}`);
process.exit(failures ? 1 : 0);
