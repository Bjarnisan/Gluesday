// "Make a card from a photo", as a person does it: menu, photo, window, sliders, clicks, card. Needs the AI helper behind --base.
//   node tests/ui/autocard.mjs --base http://localhost:5242 --out <dir> [--skill 0.5] [--count n] [--tool Scissors] <photo.jpg> ...
import { mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args.splice(i, 2)[1]; };
const base = opt('--base', 'http://localhost:5173'), out = opt('--out', 'autocard-out'), skill = opt('--skill', null), count = opt('--count', null), tool = opt('--tool', null), photos = args;
mkdirSync(out, { recursive: true });
let bad = 0;
const check = (name, ok, info = '') => { if (!ok) bad++; console.log(`${ok ? '  ok  ' : '  FAIL'} ${name}${info ? `  (${info})` : ''}`); };
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-angle=d3d11'] });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 950 } });
  page.on('pageerror', (e) => check('no error in the page', false, e.message));
  page.on('dialog', (d) => void d.accept());
  await page.goto(`${base}/?demo=1`);
  await page.waitForFunction(() => window.__engine?.getProject()?.layers.length > 0, null, { timeout: 90000 });
  for (const photo of photos) {
    const name = basename(photo).replace(/\.\w+$/, '');
    console.log(name);
    await page.getByRole('menuitem', { name: 'File', exact: true }).or(page.getByRole('button', { name: 'File', exact: true })).first().click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: /Make a card from a photo/ }).click();
    await (await chooser).setFiles(photo);
    const t0 = Date.now(), win = page.getByRole('dialog', { name: 'Make a card from a photo' });
    await win.waitFor();
    await win.locator('.pps-pic').waitFor({ timeout: 180000 });
    const seconds = (Date.now() - t0) / 1000, make = win.getByRole('button', { name: 'Make the card' });
    await page.waitForTimeout(500);
    const chips = win.locator('.pps-chip'), on = () => win.locator('.pps-chip.is-on').count(), start = await on();
    check('parts are found, and some are cut out from the start', start > 0, `${start} of ${await chips.count()}, ${seconds.toFixed(1)} s`);
    const slider = win.getByRole('slider', { name: 'Cut-outs' });
    const names = async () => win.locator('.pps-chip').evaluateAll((l) => l.map((b, i) => (b.getAttribute('aria-pressed') === 'true' ? i : -1)).filter((i) => i >= 0));
    if (start > 0 && (await chips.count()) > 1) {
      // more to the right: never one less, never another one
      await slider.focus();
      await page.keyboard.press('Home');
      let had = await names(), grows = true;
      for (let i = 1; i < Math.min(8, await chips.count()); i++) {
        await page.keyboard.press('ArrowRight');
        const now = await names();
        grows &&= now.length === had.length + 1 && had.every((x) => now.includes(x));
        had = now;
      }
      check('the slider only ever adds a piece', grows, `${had.length}`);
      // a part taken out by hand stays out, a click on the photo puts it back
      await chips.first().click();
      check('a click takes a part out', !(await names()).includes(0));
      await chips.first().click();
      check('and puts it back', (await names()).includes(0));
      await slider.focus();
      await page.keyboard.press('0');
      check('0 is back where it started', (await on()) === start, String(await on()));
    }
    if (count) {
      await slider.focus();
      await page.keyboard.press('Home');
      for (let i = 1; i < Number(count); i++) await page.keyboard.press('ArrowRight');
    }
    const way = (name) => win.getByRole('radio', { name, exact: true });
    check('ripped to start with, and eight ways to choose from', (await way('Torn').getAttribute('aria-checked')) === 'true' && (await win.getByRole('radio').count()) === 8);
    if (tool) {
      await way(tool).click();
      check(`${tool} can be chosen`, (await way(tool).getAttribute('aria-checked')) === 'true' && (await way('Torn').getAttribute('aria-checked')) === 'false');
    }
    check('a white border and a little out of place to start with', (await win.getByRole('slider', { name: 'Border' }).count()) === 1 && (await win.getByRole('slider', { name: 'Out of place' }).count()) === 1);
    if (skill !== null) {
      await win.getByRole('slider', { name: 'Skill' }).focus();
      await page.keyboard.press('Home');
      for (let i = 0; i < Math.round(Number(skill) * 10); i++) await page.keyboard.press('PageUp');
    }
    await page.mouse.move(5, 5);
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(out, `${name}-window.png`) });
    const wanted = await on(), t1 = Date.now();
    await make.click();
    const discard = page.getByRole('button', { name: /start a new card|Discard|Don.t save|without saving/i });
    await Promise.race([win.waitFor({ state: 'detached', timeout: 150000 }), discard.first().waitFor({ timeout: 150000 }).then(() => discard.first().click())]).catch(() => undefined);
    await win.waitFor({ state: 'detached', timeout: 150000 });
    await page.waitForFunction((n) => window.__engine.getProject().layers.length === n, wanted, { timeout: 150000 }).catch(() => undefined);
    await page.evaluate(() => window.__engine.whenIdle());
    // (the leftovers fall away after that)
    await page.getByText('cutting…').waitFor({ state: 'detached', timeout: 30000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
    const got = await page.evaluate(() => { const p = window.__engine.getProject(); return { layers: p.layers.map((l) => l.name), tools: [...new Set(p.layers.map((l) => l.look?.cut?.tool))].join(), border: p.layers.every((l) => l.look?.cut?.marginFill === 'white' && l.look.cut.marginMm > 0), printed: !!p.background.imageAssetId, skill: p.pieceDefaults?.skill, undo: window.__store?.getState().past.length }; });
    check('the card has the pieces, on the printed photo', got.layers.length === wanted && got.printed, `${((Date.now() - t1) / 1000).toFixed(1)} s, skill ${got.skill}, from the bottom: ${got.layers.join(', ')}`);
    check('every piece is cut out the way that was chosen', got.tools === ({ Knife: 'knife', Burned: 'burned' }[tool] ?? (tool ?? 'torn').toLowerCase()), got.tools);
    check('every piece has its border', got.border);
    await page.screenshot({ path: join(out, `${name}-card.png`) });
  }
} finally {
  await browser.close();
}
console.log(bad ? `${bad} wrong` : 'all right');
process.exit(bad ? 1 : 0);
