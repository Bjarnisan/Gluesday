#!/usr/bin/env node
/**
 * A real crash with unsaved work, every button of the crash note (DOC-020..023, DOC-048), in the real app.
 *
 *   node tests/diag/crash-walk.mjs [--browser <chrome or edge exe>] [--base <url>] [--backend <python exe>] [--steps AB…N] [--shots <dir>]
 *
 * Needs the Vite dev server (default http://localhost:5173). The page is killed with CDP Page.crash (no pagehide, like a
 * renderer crash). One persistent browser profile in a temp folder, so the autosave and the session markers carry over
 * from page to page as they do for a real user. The order matters: each step starts where the one before ended.
 *
 * Saved cards: the backend that the dev server talks to keeps them; the cards this walk saves are named "crash-walk …"
 * and deleted at the end.
 *
 * --backend <python>: also kills the BACKEND mid-work. The walk then starts its own backend (python backend/server.py,
 * on the usual port, with temporary project and log folders) and kills it with SIGKILL. Stop your own Gluesday first:
 * the walk refuses to start when something already answers on the port. Without --backend those steps are skipped.
 *
 * Steps (see docs/CRASH_WALK.md for what each found):
 *   A  unsaved card, killed mid-work: Go back further, Back, a step; Start fresh keeps the autosave; Esc
 *   B  restored, killed again within 90 s: the loop note leads with "without the last change" (one step back)
 *   C  undo, killed: "without" brings the undone step back
 *   D  Throw the autosave away: Keep it, then Throw it away; the earlier copy link
 *   E  a new card killed before its first autosave: the note says so
 *   F  a saved card: Open again, Open without the last change, Go back further, the name of the card
 *   G  an unsaved card, then a saved card opened and killed at once: the saved card leads, the unsaved one beside it
 *   H  a card from a file: Choose the file…, the open guard; Start fresh
 *   I  every piece deleted: only the earlier copy
 *   N  (--backend) the backend killed: save goes to the downloads and the card stays unsaved; with the page killed too;
 *      the saved card can't be read; the AI helper's own note
 * Exit code 1 on any failure.
 */
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const BASE = opt('--base') ?? 'http://localhost:5173/?level=all';
const BROWSER = opt('--browser');
const PYTHON = opt('--backend');
/** --steps ABN: only these steps (G needs F). */
const STEPS = opt('--steps');
const want = (step) => !STEPS || STEPS.toUpperCase().includes(step);
const SHOTS = opt('--shots');
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const PORT = /^\d{1,5}$/.test(process.env.CCC_PORT ?? '') ? Number(process.env.CCC_PORT) : 8765;
const NOTE_TIMEOUT = 60_000;

const watchdog = setTimeout(() => {
  console.log('  FAIL watchdog: the walk took longer than 40 minutes');
  process.exit(1);
}, 40 * 60_000);
watchdog.unref();

let failures = 0;
let skips = 0;
const check = (cond, name, detail) => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}${!cond && detail !== undefined ? `\n       ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500)}` : ''}`);
  if (!cond) failures++;
  return cond;
};
const skip = (name, why) => {
  skips++;
  console.log(`  SKIP ${name}\n       ${why}`);
};

const dir = mkdtempSync(join(tmpdir(), 'gluesday-crash-walk-'));
const ctx = await chromium.launchPersistentContext(join(dir, 'profile'), {
  ...(BROWSER ? { executablePath: BROWSER } : { channel: 'msedge' }),
  headless: !args.includes('--headed'),
  acceptDownloads: true,
  viewport: { width: 1400, height: 900 },
  args: ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'],
});
// no Vite HMR: other work edits files, and a full reload would wipe a page mid-walk
await ctx.routeWebSocket(/:5173/, () => {});

const EXPECTED = /Test crash|Target crashed|Page crashed/;
async function open() {
  const page = await ctx.newPage();
  page.setDefaultTimeout(60_000);
  page.on('pageerror', (e) => {
    if (!EXPECTED.test(e.message)) console.log(`   [pageerror] ${e.message.slice(0, 200)}`);
  });
  page.on('dialog', (d) => void (d.type() === 'beforeunload' ? d.accept() : d.dismiss()));
  await page.goto(BASE, { waitUntil: 'load', timeout: 120_000 });
  await page.waitForFunction(() => !!window.__projectIO && !!window.__gluesdayDiag, null, { timeout: 120_000 });
  return page;
}

/** Kills the page the way a renderer crash does (no pagehide, no unload), then opens the app again. */
async function crashAndReopen(page, { note = true } = {}) {
  // wait for the crash itself: a busy renderer (software WebGL drawing the card) takes Page.crash late, and closing
  // the page before that is a normal close (pagehide), not a crash
  const crashed = page.waitForEvent('crash', { timeout: 30_000 });
  const cdp = await ctx.newCDPSession(page);
  void cdp.send('Page.crash').catch(() => {});
  await crashed;
  await page.close().catch(() => {});
  const next = await open();
  if (note) {
    try {
      await next.waitForSelector(CRASH_NOTE, { timeout: NOTE_TIMEOUT });
    } catch (e) {
      // what is on screen instead, and what the crashed session's marker says
      const seen = await next.evaluate(() => ({
        notes: [...document.querySelectorAll('[data-testid], .pp-restore, [role="dialog"], [role="alertdialog"]')].map((el) => (el.getAttribute('data-testid') ?? el.className) + ': ' + (el.textContent ?? '').replace(/\s+/g, ' ').slice(0, 160)).filter((x) => !/^(desk-|delete-fx|place-fx|blow-fx|history-)/.test(x)),
        sessions: Object.values(JSON.parse(localStorage.getItem('gluesday.sessions') ?? '{}')).map((x) => ({ id: x.id, state: x.state, reviewed: x.reviewed, frozen: x.frozen, restoredAt: x.restoredAt, project: x.project?.name, step: x.step?.name })),
      })).catch(() => null);
      console.log('   [no crash note]', JSON.stringify(seen, null, 1).slice(0, 3000));
      throw e;
    }
  }
  return next;
}

const CRASH_NOTE = '[data-testid="crash-note"]';
const ASK_LOG = '[data-testid="ask-log"]';
const PICKER = '[data-testid="step-picker"]';
const AI_NOTE = '[data-testid="ai-helper-crash"]';
const flat = async (loc) => (await loc.first().innerText()).replace(/\s+/g, ' ');
const noteText = (p) => flat(p.locator(CRASH_NOTE));
const click = (p, sel, name) => p.locator(sel).getByRole('button', { name, exact: typeof name === 'string' }).first().click();
const shot = async (p, name) => {
  if (SHOTS) await p.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => {});
};
const state = (p) =>
  p.evaluate(() => {
    const s = window.__projectIO.store.useStore.getState();
    return { name: s.project.name, pieces: s.project.layers.length, past: s.past.length, future: s.future.length, dirty: s.dirty, savedName: s.savedName };
  });
const details = (p) => p.evaluate(() => window.__projectIO.autosave.getRecoveryDetails());
async function newCard(p, name) {
  await p.evaluate((name) => {
    const { store, factory } = window.__projectIO;
    store.useStore.getState().setProject(factory.createProject({ name }));
  }, name);
}
/** n pieces, one step each (a little apart, so they are separate steps). */
async function add(p, n, shape = 'star') {
  for (let i = 0; i < n; i++) {
    await p.evaluate((shape) => {
      const { store, factory } = window.__projectIO;
      const st = store.useStore.getState();
      st.addLayer(factory.createShapeLayer(st.project, shape, '#e8b23a'));
    }, shape);
    await p.waitForTimeout(250);
  }
}
const autosaved = (p) =>
  p.waitForFunction(() => {
    const a = window.__projectIO.autosave;
    return !!a.lastAutosaveTime() && !a.hasUnautosavedChanges();
  }, null, { timeout: 30_000 });
const saveAs = (p, name) => p.evaluate((name) => window.__projectIO.io.saveProjectAs(name), name);
const openSaved = (p, name) => p.evaluate((name) => window.__projectIO.io.loadProjectFromBackend(name, { skipConfirm: true }), name);
async function notNow(p) {
  await p.waitForSelector(ASK_LOG, { timeout: 20_000 });
  await click(p, ASK_LOG, 'Not now');
  await p.waitForSelector(ASK_LOG, { state: 'detached', timeout: 10_000 });
}
/** The corner note "Unsaved work found!" (cards left by earlier steps) waits for a later start: closed with × here (nothing is thrown away). */
async function closeCorner(p, waitMs = 1200) {
  await p.locator('.pp-restore').first().waitFor({ timeout: waitMs }).catch(() => {});
  if (await p.locator('.pp-restore').count()) await p.locator('.pp-restore').getByRole('button', { name: 'Decide later' }).click();
}
/** Reloads and waits for the AI helper's note: it waits (one note at a time) while "Unsaved work found!" is up. */
async function reloadForAiNote(p) {
  await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => !!window.__projectIO);
  await closeCorner(p, 8000);
  try {
    await p.waitForSelector(AI_NOTE, { timeout: 30_000 });
  } catch (e) {
    const seen = await p.evaluate(() => [...document.querySelectorAll('[data-testid], .pp-restore, [role="dialog"], [role="alertdialog"]')].map((el) => (el.getAttribute('data-testid') ?? el.className) + ': ' + (el.textContent ?? '').replace(/\s+/g, ' ').slice(0, 120)).filter((x) => !/^(desk-|delete-fx|place-fx|blow-fx|history-)/.test(x))).catch(() => null);
    const health = await p.evaluate(async () => (await (await fetch('/api/health')).json()).previous_crash ?? null).catch((x) => String(x));
    const logTail = await p.evaluate(() => { const d = window.__gluesdayDiag; return d.formatLog(d.logger().entries(), d.session.currentSessionId()).split('\n').slice(-25).join('\n'); }).catch((x) => String(x));
    console.log(logTail);
    const dialog = await p.evaluate(() => window.__projectIO.store.useStore.getState().ui.dialog).catch(() => '?');
    console.log('   dialog open:', dialog);
    await p.screenshot({ path: join(SHOTS ?? dir, 'no-ai-note.png') }).catch(() => {});
    console.log('   [no AI helper note]', JSON.stringify({ seen, previous_crash: health && { at: health.at, reason: health.reason }, ack: await p.evaluate(() => localStorage.getItem('gluesday.backendCrashAck')) }, null, 1).slice(0, 3000));
    throw e;
  }
}

// --- the backend (only with --backend) ---------------------------------------------------------------------------------
let backendPid = null;
const backendDir = join(dir, 'backend');
const health = async () => {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/api/health`);
    return r.ok;
  } catch {
    return false;
  }
};
async function startBackend() {
  mkdirSync(join(backendDir, 'projects'), { recursive: true });
  mkdirSync(join(backendDir, 'logs'), { recursive: true });
  const out = openSync(join(backendDir, 'server.out'), 'a');
  const child = spawn(PYTHON, [join(REPO, 'backend', 'server.py')], {
    cwd: join(REPO, 'backend'),
    stdio: ['ignore', out, out],
    // not 'hand': a backend started by hand and killed is taken for a restart, not a crash (backend/applog.py)
    env: { ...process.env, CCC_PRELOAD: 'none', CCC_LAUNCHED_BY: 'crash-walk', CCC_PROJECTS_DIR: join(backendDir, 'projects'), CCC_LOG_DIR: join(backendDir, 'logs') },
  });
  backendPid = child.pid;
  for (let i = 0; i < 120; i++) {
    if (await health()) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('the backend did not start (see server.out in the temp folder)');
}
function killBackend() {
  if (backendPid) {
    try {
      process.kill(backendPid, 'SIGKILL');
    } catch {
      /* gone already */
    }
  }
  backendPid = null;
}

const saved = new Set();
try {
  if (PYTHON) {
    if (await health()) throw new Error(`something already answers on port ${PORT}: stop Gluesday first (--backend starts its own)`);
    await startBackend();
  }

  // ---------------------------------------------------------------------------------------------------------------------
  let p = await open();
  let t = '';
  let s = null;
  if (want('A')) {
    console.log('A. an unsaved card, the page killed in the middle of the work');
    await newCard(p, 'crash-walk A');
    await add(p, 3);
    await autosaved(p);
    await add(p, 1, 'heart'); // not autosaved yet when the page dies
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/while you were working on “crash-walk A”/.test(t) && /\(3 pieces\)/.test(t), 'the note names the card and what was autosaved', t);
    check(/The last thing you did was “Add Heart”/.test(t), 'it says what was done last', t);
    await shot(p, 'A-note');
    await click(p, CRASH_NOTE, 'Go back further…');
    await p.waitForSelector(PICKER);
    const rows = await p.locator(`${PICKER} input[type=radio]`).count();
    check(rows === 3, `Go back further lists only the steps before the last one (${rows})`, await flat(p.locator(PICKER)));
    await shot(p, 'A-picker');
    await click(p, PICKER, 'Back');
    await p.waitForSelector(CRASH_NOTE);
    check(true, 'Back returns to the note');
    await click(p, CRASH_NOTE, 'Go back further…');
    await p.locator(`${PICKER} input[type=radio]`).nth(1).check();
    await click(p, PICKER, 'Restore this step');
    await notNow(p);
    s = await state(p);
    check(s.pieces === 1 && s.future === 2, `Restore this step: one star, two steps in Redo (${s.pieces}, ${s.future})`, s);

    console.log('   Start fresh and Esc keep the autosave');
    await p.waitForTimeout(500);
    await newCard(p, 'crash-walk A2');
    await add(p, 2);
    await autosaved(p);
    p = await crashAndReopen(p);
    await click(p, CRASH_NOTE, 'Start fresh');
    await notNow(p);
    check((await details(p)).card?.name === 'crash-walk A2', 'Start fresh keeps the autosave');
    await p.close();
    p = await open();
    await p.waitForSelector('.pp-restore', { timeout: NOTE_TIMEOUT });
    check(/Unsaved work found! “crash-walk A2”/.test(await flat(p.locator('.pp-restore'))), 'the next start offers it with the corner note');
    await p.locator('.pp-restore').getByRole('button', { name: 'Restore', exact: true }).click();
    await p.waitForFunction(() => window.__projectIO.store.useStore.getState().project.name === 'crash-walk A2');
    await p.waitForTimeout(1000);
    p = await crashAndReopen(p);
    await p.keyboard.press('Escape');
    await notNow(p);
    check((await details(p)).card?.name === 'crash-walk A2' && (await state(p)).pieces === 0, 'Esc = Start fresh: the autosave is kept, nothing restored');
  }

  // ---------------------------------------------------------------------------------------------------------------------
  if (want('B')) {
    console.log('B. restored, then killed again within 90 s (the crash loop)');
    await newCard(p, 'crash-walk B');
    await add(p, 4);
    await autosaved(p);
    p = await crashAndReopen(p);
    await click(p, CRASH_NOTE, 'Restore my card');
    await notNow(p);
    check((await state(p)).pieces === 4, 'Restore my card brings the 4 pieces back');
    await p.waitForTimeout(1500);
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/Gluesday closed again soon after restoring “crash-walk B”/.test(t), 'the loop note', t);
    check(/It closed \d+ seconds? after the card was opened/.test(t) && !/go to/.test(t), 'it says the card was just opened (not "go to …")', t);
    const lead = await p.locator(`${CRASH_NOTE} .pk-btn-primary`).first().innerText();
    check(/Restore without the last change/.test(lead), `"Restore without the last change" leads (${lead.trim()})`);
    await shot(p, 'B-loop');
    await click(p, CRASH_NOTE, 'Restore without the last change');
    await notNow(p);
    s = await state(p);
    check(s.pieces === 3 && s.future === 1, `one step back, that step in Redo (${s.pieces} pieces, ${s.future} in Redo; was: an empty card)`, s);
    await p.waitForTimeout(1000);
    p = await crashAndReopen(p);
    check(/Restore anyway/.test(await noteText(p)), 'killed again: the loop note again');
    await click(p, CRASH_NOTE, 'Restore anyway');
    await notNow(p);
    s = await state(p);
    check(s.pieces === 3 && s.future === 1, `Restore anyway restores where the card was (${s.pieces}, ${s.future})`, s);
  }

  // ---------------------------------------------------------------------------------------------------------------------
  if (want('C')) {
    console.log('C. undo, then killed');
    await newCard(p, 'crash-walk C');
    await add(p, 2);
    await add(p, 1, 'heart');
    await p.evaluate(() => window.__projectIO.store.useStore.getState().undo());
    await autosaved(p);
    await p.evaluate(() => window.__projectIO.store.useStore.getState().setUi({ status: 'something else happens' }));
    await p.waitForTimeout(300);
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/The last thing you did was undo “Add Heart”/.test(t), 'the note says the last thing was the undo', t);
    await click(p, CRASH_NOTE, 'Restore without the last change');
    await notNow(p);
    s = await state(p);
    check(s.pieces === 3 && s.future === 0, `"without the last change" brings the undone heart back (${s.pieces})`, s);
  }

  // ---------------------------------------------------------------------------------------------------------------------
  if (want('D')) {
    console.log('D. Throw the autosave away (asked first); the earlier copy');
    await p.close();
    p = await open();
    await closeCorner(p);
    await newCard(p, 'crash-walk D');
    await add(p, 2);
    await autosaved(p);
    await add(p, 2, 'heart'); // the second write keeps the first as the earlier copy
    await autosaved(p);
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/Restore the earlier copy \(from \d\d:\d\d\)/.test(t), 'the earlier copy link names its time', t);
    await click(p, CRASH_NOTE, 'Throw the autosave away');
    check(/Throw the autosave away\? The autosaved “crash-walk D” and its earlier copy will be deleted/.test(await noteText(p)), 'asked first');
    await click(p, CRASH_NOTE, 'Keep it');
    await p.waitForTimeout(300);
    check(/Gluesday closed unexpectedly/.test(await noteText(p)), 'Keep it: back to the note');
    await click(p, CRASH_NOTE, /Restore the earlier copy/);
    await notNow(p);
    s = await state(p);
    check(s.pieces === 2, `the earlier copy is restored (${s.pieces})`, s);
    check((await details(p)).card?.layers === 4, 'the later card is kept for a later start');
    await p.waitForTimeout(1000);
    p = await crashAndReopen(p);
    await click(p, CRASH_NOTE, 'Throw the autosave away');
    await click(p, CRASH_NOTE, 'Throw it away');
    await notNow(p);
    const dd = await details(p);
    check(dd.card?.name !== 'crash-walk D' || dd.card?.layers === 4, 'Throw it away deletes the crashed card’s autosave', dd);
  }

  // ---------------------------------------------------------------------------------------------------------------------
  if (want('E')) {
    console.log('E. a new card killed before its first autosave');
    await p.close();
    p = await open();
    await closeCorner(p);
    await newCard(p, 'crash-walk E old');
    await add(p, 2);
    await autosaved(p);
    await newCard(p, 'crash-walk E new');
    await p.evaluate(() => {
      const { store, factory } = window.__projectIO;
      const st = store.useStore.getState();
      st.addLayer(factory.createShapeLayer(st.project, 'star', '#e8b23a'));
    });
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/while you were working on “crash-walk E new”, before it was autosaved/.test(t) && /“crash-walk E old” \(2 pieces\)/.test(t), 'the note names the new card and says the autosave is the one before it', t);
    await shot(p, 'E-new-card');
    await click(p, CRASH_NOTE, 'Restore “crash-walk E old”');
    await notNow(p);
    check((await state(p)).name === 'crash-walk E old', 'its button restores the card before it');
  }

  // ---------------------------------------------------------------------------------------------------------------------
  if (want('F')) {
    console.log('F. a saved card');
    await newCard(p, 'crash-walk F');
    await add(p, 3);
    await saveAs(p, 'crash-walk F');
    saved.add('crash-walk F');
    await autosaved(p);
    check(!(await state(p)).dirty, 'saved');
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/working on “crash-walk F”\. It was saved, so nothing was lost/.test(t), 'the saved note', t);
    await click(p, CRASH_NOTE, 'Open “crash-walk F” again');
    await notNow(p);
    s = await state(p);
    check(s.pieces === 3 && !s.dirty && s.savedName === 'crash-walk F', 'Open again: as saved', s);
    await p.waitForTimeout(500);
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/It closed \d+ seconds? after the card was opened/.test(t), 'killed right after opening: says so', t);
    check(/Open without the last change/.test(await p.locator(`${CRASH_NOTE} .pk-btn-primary`).first().innerText()), '"Open without the last change" leads');
    await click(p, CRASH_NOTE, 'Open without the last change');
    await notNow(p);
    s = await state(p);
    check(s.pieces === 2 && s.future === 1, `opened one step back (${s.pieces}, ${s.future} in Redo)`, s);
    await p.waitForTimeout(400);
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/working on “crash-walk F”/.test(t), 'the note names the card that was open (was: "My card")', t);
    check(!/The last thing you did was “Add Star”, 1 second/.test(t), 'nothing done is not called a change', t);
    await click(p, CRASH_NOTE, 'Go back further…');
    await p.waitForSelector(PICKER);
    // (Open this step; Restore this step when the opened card's autosave landed before the crash: the slow software renderer)
    await click(p, PICKER, /^(Open|Restore) this step$/);
    await notNow(p);
    s = await state(p);
    check(s.savedName === 'crash-walk F' && s.pieces < 3 && s.past + s.future === 3, `Go back further opens the saved card at an earlier step (${s.pieces})`, s);
  }

  // ---------------------------------------------------------------------------------------------------------------------
  if (want('G')) {
    console.log('G. an unsaved card, then a saved card opened and killed at once (the open guard case)');
    await newCard(p, 'crash-walk G unsaved');
    await add(p, 2);
    await autosaved(p);
    await openSaved(p, 'crash-walk F'); // killed at once: before the opened card's first autosave
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/working on “crash-walk F”/.test(t) && /Restore the unsaved “crash-walk G unsaved” instead/.test(t), 'the opened card leads; the unsaved one is beside it (was: the unsaved one, as if it was open)', t);
    await shot(p, 'G-opened-card');
    await click(p, CRASH_NOTE, 'Restore the unsaved “crash-walk G unsaved” instead');
    await notNow(p);
    s = await state(p);
    check(s.name === 'crash-walk G unsaved' && s.pieces === 2, 'Restore the unsaved … instead', s);
  }

  // ---------------------------------------------------------------------------------------------------------------------
  if (want('H')) {
    console.log('H. a card opened from a file');
    const file = join(dir, 'crash-walk H.gluesday');
    // a card of its own: the open guard is armed for crash-walk F (G left it unopened), and would ask about it here
    await newCard(p, 'crash-walk H');
    await add(p, 3);
    await saveAs(p, 'crash-walk H');
    saved.add('crash-walk H');
    await newCard(p, 'crash-walk H before');
    const b64 = await p.evaluate(async () => {
      const r = await fetch(`/api/projects/${encodeURIComponent('crash-walk H')}`);
      const b = new Uint8Array(await r.arrayBuffer());
      let s = '';
      for (const x of b) s += String.fromCharCode(x);
      return btoa(s);
    });
    writeFileSync(file, Buffer.from(b64, 'base64'));
    const openFile = (q) =>
      q.evaluate(async (b64) => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        // (never waits for a question it did not expect: the checks below say what is on screen)
        await Promise.race([window.__projectIO.io.openProjectFile(new File([bytes], 'crash-walk H.gluesday'), { skipConfirm: true }), new Promise((r) => setTimeout(r, 20_000))]);
      }, b64);
    await openFile(p);
    await p.waitForTimeout(800);
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/\(the file crash-walk H\.gluesday\)/.test(t) && /choose the file/.test(t), 'the file note', t);
    const chooser = p.waitForEvent('filechooser');
    await click(p, CRASH_NOTE, 'Choose the file…');
    await (await chooser).setFiles(file);
    await p.getByRole('button', { name: 'Open without the last change' }).click();
    await notNow(p);
    s = await state(p);
    check(s.pieces === 2 && s.future === 1, `Choose the file…, then the open guard: one step back (${s.pieces}, ${s.future})`, s);
    await openFile(p);
    await p.waitForTimeout(800);
    p = await crashAndReopen(p);
    await click(p, CRASH_NOTE, 'Start fresh');
    await notNow(p);
    check((await state(p)).pieces === 0, 'Start fresh');
    await closeCorner(p);
  }

  // ---------------------------------------------------------------------------------------------------------------------
  if (want('I')) {
    console.log('I. every piece deleted, then killed: only the earlier copy');
    await p.close();
    p = await open();
    await closeCorner(p);
    await newCard(p, 'crash-walk I');
    await add(p, 2);
    await autosaved(p);
    await add(p, 1);
    await autosaved(p);
    await p.evaluate(() => {
      const st = window.__projectIO.store.useStore.getState();
      st.removeLayers(st.project.layers.map((l) => l.id));
    });
    await autosaved(p);
    p = await crashAndReopen(p);
    t = await noteText(p);
    check(/An earlier autosave of the card was kept \(2 pieces\)/.test(t), 'the earlier-copy note', t);
    await click(p, CRASH_NOTE, /Restore the earlier copy/);
    await notNow(p);
    check((await state(p)).pieces === 2, 'Restore the earlier copy');
  }

  // ---------------------------------------------------------------------------------------------------------------------
  if (want('N')) {
    console.log('N. the backend killed in the middle of the work');
    if (!PYTHON) {
      skip('the backend steps', 'Run with --backend <python> to kill the backend too (stop Gluesday first).');
    } else {
      await newCard(p, 'crash-walk N');
      await add(p, 2);
      await saveAs(p, 'crash-walk N');
      saved.add('crash-walk N');
      await add(p, 2, 'heart');
      await autosaved(p);
      killBackend();
      await p.waitForTimeout(800);
      const dl = p.waitForEvent('download', { timeout: 20_000 }).catch(() => null);
      await p.evaluate(() => window.__projectIO.io.saveProject());
      check(((await dl)?.suggestedFilename() ?? '') === 'crash-walk N.gluesday', 'Save with the backend gone: the card goes to the downloads');
      s = await state(p);
      check(s.dirty && s.pieces === 4, 'and stays unsaved in Gluesday (was: marked saved)', s);
      await p.waitForTimeout(3500); // its autosave
      p = await crashAndReopen(p, { note: false });
      await startBackend();
      await p.waitForSelector(CRASH_NOTE, { timeout: NOTE_TIMEOUT });
      t = await noteText(p);
      check(/\(4 pieces\)/.test(t) && !/nothing was lost/.test(t), 'the page killed too: the note offers the 4 pieces (was: "It was saved", opening the 2 saved ones)', t);
      await click(p, CRASH_NOTE, 'Restore my card');
      await p.waitForSelector(ASK_LOG, { timeout: 20_000 });
      t = await flat(p.locator(ASK_LOG));
      check(/The AI helper stopped unexpectedly last time/.test(t) && /View its log/.test(t), 'step 2 also tells about the AI helper', t);
      check((await state(p)).pieces === 4, 'restored with every piece');
      await click(p, ASK_LOG, 'View its log');
      await p.waitForSelector('.dg-viewer', { timeout: 10_000 });
      check(true, 'View its log opens the viewer');
      await p.keyboard.press('Escape');
      await p.evaluate(() => window.__projectIO.io.saveProject());
      check(!(await state(p)).dirty, 'with the backend back, Ctrl+S saves it');

      console.log('   the backend gone and the page killed: the saved card cannot be read');
      killBackend();
      await p.waitForTimeout(500);
      p = await crashAndReopen(p);
      await click(p, CRASH_NOTE, 'Open “crash-walk N” again');
      await p.waitForTimeout(2500);
      check((await p.locator(CRASH_NOTE).count()) === 1, 'it could not be opened: the note comes back (was: gone, an empty card)');
      await startBackend();
      await click(p, CRASH_NOTE, 'Open “crash-walk N” again');
      await notNow(p);
      s = await state(p);
      check(s.pieces === 4 && !s.dirty, 'the backend back: Open again works', s);

      console.log('   only the backend killed: its own note');
      killBackend();
      await p.waitForTimeout(500);
      await startBackend();
      await reloadForAiNote(p);
      check(/The AI helper stopped unexpectedly last time/.test(await flat(p.locator(AI_NOTE))), 'the AI helper note');
      await click(p, AI_NOTE, 'View its log');
      await p.waitForSelector('.dg-viewer', { timeout: 10_000 });
      await p.keyboard.press('Escape');
      await p.reload({ waitUntil: 'load' });
      await p.waitForFunction(() => !!window.__projectIO);
      await closeCorner(p, 8000);
      await p.waitForTimeout(4000);
      check((await p.locator(AI_NOTE).count()) === 0, 'not asked twice about the same crash');
      killBackend();
      await p.waitForTimeout(500);
      await startBackend();
      await reloadForAiNote(p);
      await click(p, AI_NOTE, 'Not now');
      await p.waitForSelector(AI_NOTE, { state: 'detached', timeout: 10_000 });
      check(true, 'Not now');
    }
  }

  // the cards this walk saved (with --backend they are in its temporary folder, removed below)
  if (!PYTHON) for (const name of saved) await p.evaluate((n) => window.__projectIO.io.deleteBackendProject(n), name).catch(() => {});
} catch (e) {
  failures++;
  console.log('  FAIL exception', e.stack || e);
} finally {
  await ctx.close().catch(() => {});
  killBackend();
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {}
}
console.log(failures ? `${failures} FAILURE(S)${skips ? `, ${skips} skipped` : ''}` : `the crash walk passed${skips ? ` (${skips} skipped, see above)` : ''}`);
process.exit(failures ? 1 : 0);
