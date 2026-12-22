#!/usr/bin/env node
/**
 * MOCK-UPS of the minimal version (docs/MINIMAL_VERSION.md, section 2). Drawings, not a working program: only the cards inside
 * them are real, made by sample-cards.mjs with the existing app. Every picture carries the word "Mock-up".
 *
 *   node flow.mjs --app <worktree>/app --samples <folder from sample-cards.mjs> --out <folder>
 *
 * Needs the samples of: sample-cards.mjs --skill 0,0.25,0.5,0.75,1 | --set themes --lang en --tag -en --skill 0.5
 *                       | --only birthday --skill 0.5 --variant 1 --seed 21 | the same with --variant 2 --seed 35
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const APP = flag('app'), S = flag('samples'), OUT = flag('out', '.');
const { chromium } = createRequire(join(APP, 'package.json'))('playwright-core');
mkdirSync(OUT, { recursive: true });
const b64 = (f) => readFileSync(f).toString('base64');
const img = (n) => `data:image/png;base64,${b64(join(S, `${n}.png`))}`;
const font = (n) => `data:font/woff2;base64,${b64(join(APP, 'node_modules/@fontsource', n, 'files', `${n}-latin-400-normal.woff2`))}`;
const cache = {};
const pic = (n) => (cache[n] ??= img(n));

const css = `
@font-face{font-family:Hand;src:url(${font('patrick-hand')})} @font-face{font-family:Marker;src:url(${font('permanent-marker')})}
*{box-sizing:border-box} body{margin:0;width:1440px;height:900px;overflow:hidden;position:relative;font:21px Hand;color:#24180e;
background:repeating-linear-gradient(91deg,#0000 0 160px,#0003 161px 163px),repeating-linear-gradient(90deg,#5a3b24,#523420 90px,#5f4028 210px,#5a3b24 320px)}
.mock{position:absolute;right:0;bottom:0;background:#2a6fd6;color:#fff;font:15px 'Segoe UI';padding:4px 12px;z-index:9}
.top{position:absolute;inset:0 0 auto 0;height:62px;background:#c9a377;box-shadow:0 3px 8px #0006;display:flex;align-items:center;gap:22px;padding:0 24px}
.logo{display:flex;gap:2px}.logo b{font:26px Marker;background:#efe3c4;padding:0 5px;transform:rotate(-3deg)}.logo b:nth-child(even){background:#b5302a;color:#fff8ee;transform:rotate(4deg)}.logo b:nth-child(3n){background:#3d6b45;color:#fff8ee}
.link{border-bottom:2px dashed #57412c;font-size:20px}.sp{flex:1}
h1{font:38px Marker;margin:0;color:#fff8ee;background:#b5302a;display:inline-block;padding:4px 22px 8px;transform:rotate(-1deg);box-shadow:0 3px 6px #0006}
.card{position:absolute;box-shadow:0 14px 34px #000a,0 2px 5px #0008;display:block}
.sheet{position:absolute;background:#efe3c8;box-shadow:0 8px 20px #0008;padding:24px 26px}
.lab{font:24px Marker;margin:0 0 8px}.box{background:#fbf7ec;border:2px solid #57412c;padding:10px 14px;font-size:25px}
.drop{border:3px dashed #57412c;background:#fbf7ec;padding:16px;text-align:center;font-size:23px}
.lv{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}.lv figure{margin:0;background:#fbf7ec;padding:4px;text-align:center;font-size:16.5px;line-height:1.05;box-shadow:0 2px 4px #0005}
.lv .im{height:92px;background-size:128%;background-position:50% 11%;margin-bottom:4px}.lv .on{outline:4px solid #b5302a;background:#f9e27d}
.btn{background:#f1e6cc;box-shadow:0 3px 6px #0007;padding:11px 22px;font-size:25px;display:inline-block;white-space:nowrap}.red{background:#b5302a;color:#fff8ee}.green{background:#3d6b45;color:#fff8ee}
.row{position:absolute;display:flex;gap:16px}.small{font-size:18px;color:#57412c}
.tiles{position:absolute;left:92px;top:176px;display:grid;grid-template-columns:repeat(5,1fr);gap:20px 26px;width:1256px}
.tiles figure{margin:0;background:#fbf7ec;padding:9px 9px 5px;box-shadow:0 5px 12px #0008;text-align:center;font-size:23px;position:relative}
.tiles .im{height:270px;background-size:cover;background-position:50% 0}.tag{position:absolute;left:-8px;top:-10px;background:#f9e27d;padding:2px 12px;font-size:19px;transform:rotate(-4deg);box-shadow:0 2px 4px #0006}
.acts{position:absolute;background:#efe3c8;box-shadow:0 6px 16px #000a;padding:7px;display:flex;gap:7px}.acts span{background:#fbf7ec;padding:9px 15px;font-size:21px;box-shadow:0 1px 3px #0006;white-space:nowrap}
.sel{position:absolute;border:3px dashed #2a6fd6}.sel i{position:absolute;width:18px;height:18px;border-radius:9px;background:#fff;border:3px solid #2a6fd6}
.hist{position:absolute;display:flex;flex-direction:column;gap:14px;left:46px;top:128px}.hist img{width:148px;display:block;box-shadow:0 4px 10px #0009}.hist .on img{outline:4px solid #f9e27d}
.note{position:absolute;background:#f9e27d;padding:12px 18px;font-size:20px;box-shadow:0 5px 12px #0007;transform:rotate(-1.2deg)}`;

const top = (r) => `<div class="top"><div class="logo">${[...'Gluesday'].map((c) => `<b>${c}</b>`).join('')}</div><span class="sp"></span>${r}</div>`;
const LV = [['daycare', 'Daycare'], ['kindergarten', 'Kinder&shy;garten'], ['weekend', 'Weekend crafter'], ['master', 'Master paper artist'], ['godlike', 'God-like']];
const card = (n, x = 232, h = 742) => `<img class="card" src="${pic(n)}" style="left:${x}px;top:84px;height:${h}px">`;
const actions = (saved) => `<div class="row" style="left:232px;top:838px"><span class="btn">Another one</span><span class="btn">Undo</span></div>
  <div class="row" style="left:882px;top:790px"><span class="btn red">${saved ? 'Saved' : 'Save picture'}</span><span class="btn green">Print</span></div>`;
const side = ({ words, photo, lv = 2 }) => `<div class="sheet" style="left:856px;top:98px;width:532px;height:640px">
  <p class="lab">Your words</p><div class="box">${words}</div><p class="small" style="margin:6px 0 20px">Change them or leave them. Line breaks come by themselves.</p>
  <p class="lab">Your photo</p>${photo ? `<div class="box" style="display:flex;gap:16px;align-items:center"><div style="width:74px;height:74px;background:url(${pic('birthday-weekend')}) 47% 58%/420%"></div><div>dog.jpg<br><span class="link">Another photo</span> &nbsp; <span class="link">No photo</span></div></div>` : '<div class="drop">Drop a photo here, or <span class="link">choose one</span><br><span class="small">No photo? The card is fine without.</span></div>'}
  <p class="lab" style="margin-top:24px">Who made it?</p><div class="lv">${LV.map(([k, t], i) => `<figure class="${i === lv ? 'on' : ''}"><div class="im" style="background-image:url(${pic(`birthday-${k}`)})"></div>${t}</figure>`).join('')}</div></div>`;
const nav = '<span class="link">Other occasion</span><span class="link">Open in full Gluesday</span>';

const TILES = [['christmas', 'Christmas'], ['birthday', 'Birthday'], ['thanks', 'Thank you'], ['invitation', 'Invitation'], ['baby', 'New baby'], ['wedding', 'Wedding'], ['getwell', 'Get well'], ['congratulations', 'Congratulations'], ['thinking', 'Thinking of you'], ['justbecause', 'Just because']];
const SCREENS = {
  '1-pick-occasion': `${top('<span class="link">Cards I made</span><span class="link">Full Gluesday</span>')}<div style="position:absolute;left:92px;top:88px"><h1>What is the card for?</h1></div>
    <div class="tiles">${TILES.map(([k, t], i) => `<figure>${i ? '' : '<span class="tag">Soon</span>'}<div class="im" style="background-image:url(${pic(`${k}-weekend-words-en`)})"></div>${t}</figure>`).join('')}</div>`,
  '2-card-is-ready': `${top(nav)}${card('birthday-weekend-words-en')}${side({ words: 'Happy birthday', photo: false })}${actions()}`,
  '3-own-photo-and-words': `${top(nav)}${card('birthday-weekend')}${side({ words: 'Happy birthday Ella', photo: true })}${actions()}`,
  '4-other-skill': `${top(nav)}${card('birthday-daycare')}${side({ words: 'Happy birthday Ella', photo: true, lv: 0 })}${actions()}`,
  '5-fix-one-thing': `${top(nav)}${card('birthday-weekend')}<div class="sel" style="left:403px;top:395px;width:183px;height:423px"><i style="left:-10px;top:-10px"></i><i style="right:-10px;top:-10px"></i><i style="left:-10px;bottom:-10px"></i><i style="right:-10px;bottom:-10px"></i></div>
    <div class="acts" style="left:24px;top:330px;width:190px;flex-direction:column"><span>Another photo</span><span>Whole photo</span><span>Take off</span></div>
    ${side({ words: 'Happy birthday Ella', photo: true })}${actions()}<div class="note" style="left:28px;top:540px;width:186px">Drag to move. Pull a corner for bigger or smaller.</div>`,
  '6-another-one': `${top(nav)}<div class="hist"><div><img src="${pic('birthday-weekend')}"></div><div class="on"><img src="${pic('birthday-weekend-another1')}"></div><div><img src="${pic('birthday-weekend-another2')}"></div></div>${card('birthday-weekend-another1')}
    ${side({ words: 'Happy birthday Ella', photo: true })}${actions()}`,
  '7-saved': `${top(nav)}${card('birthday-weekend-another1')}<div class="sheet" style="left:856px;top:200px;width:532px"><p class="lab" style="font-size:34px">Your card is saved</p><p style="margin:0 0 6px">Happy birthday Ella.png, in Downloads.</p><p class="small" style="margin:0 0 22px">The card itself is kept too, under Cards I made.</p>
    <p style="margin:0 0 16px"><span class="btn green">Print</span></p><p style="margin:0 0 16px"><span class="btn">Make another card</span></p><p style="margin:0 0 8px"><span class="btn">Keep working in full Gluesday</span></p><p class="small" style="margin:0">Same card. Every piece can still be moved.</p></div>`,
};

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
for (const [name, html] of Object.entries(SCREENS)) {
  await page.setContent(`<!doctype html><html lang="en"><meta charset="utf-8"><style>${css}</style><body>${html}<div class="mock">Mock-up, not a working screen. The cards are real renders.</div></body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(OUT, `flow-${name}.png`) });
  const over = await page.evaluate(() => [...document.querySelectorAll('.sheet,.acts,.btn,.tiles')].filter((e) => { const r = e.getBoundingClientRect(); return r.right > 1440 || r.bottom > 900 || e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.className + ' ' + e.textContent.slice(0, 20)));
  console.log(`flow-${name}.png${over.length ? `  overflow: ${over.join('; ')}` : ''}`);
}
await browser.close();
