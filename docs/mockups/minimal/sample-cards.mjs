#!/usr/bin/env node
/**
 * SPEC PROTOTYPE, not app code (docs/MINIMAL_VERSION.md). It makes sample cards with the existing app and the rules of the
 * spec: theme + skill + content -> a finished card, no other input. It drives a running dev server headless, builds temporary
 * projects in memory only, and answers every write to /api/projects with 403, so nothing reaches a projects folder.
 *
 *   node sample-cards.mjs --app <worktree>/app --base http://localhost:5196 --out <folder> [--only birthday] [--skill 0.5]
 *                         [--seed 7] [--scale 0.6] [--set themes] [--lang en] [--text "..."] [--tag -name]
 *
 * --app is only used to find playwright-core. The corgi cut-out uses an outline traced by hand (below): it stands in for the
 * cut-out the AI helper or the plain-background finder gives. The cat photo is used as a whole print, the case without AI.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const flag = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const APP = flag('app'), BASE = flag('base', 'http://localhost:5196'), OUT = flag('out', '.');
const { chromium } = createRequire(join(APP, 'package.json'))('playwright-core');
mkdirSync(OUT, { recursive: true });

/** Three of the ten recipes of section 4, in the form the app would store them. Colours: [card], letters, shapes. */
const THEMES = {
  birthday: { base: 'cutglue', card: ['#fbf3df', 'cardstock'], letters: ['#c8102e', '#1d4e89', '#1f7a4d'], shapes: ['#e8413f', '#f2b51d', '#2f7fc1', '#3f9d5a', '#e86a92'], ground: '#7fb56b', decor: ['balloon', 'balloon', 'star', 'balloon', 'star', 'balloon'], bunting: true, others: [{ card: ['#bfe0ee', 'cardstock'], bunting: false, mirror: true, decor: ['balloon', 'star', 'balloon', 'balloon', 'star', 'balloon'], letters: ['#c8102e', '#1b2f5b'] }, { card: ['#f7c948', 'cardstock'], mirror: true, ground: '#3f8fc4', letters: ['#a3123a', '#1b2f5b', '#17603d'], shapes: ['#e8413f', '#ffffff', '#2f7fc1', '#3f9d5a', '#e86a92'], decor: ['star', 'balloon', 'star', 'balloon', 'balloon', 'star'] }], fonts: { child: 'kinder-wobble', adult: 'snip-block', master: 'pinked-block' }, scene: 'cutglue' },
  christmas: { base: 'cutglue', card: ['#1f4d37', 'cardstock'], letters: ['#f7efdc', '#f0c75e'], shapes: ['#f7efdc', '#f0c75e', '#f7efdc', '#5fa36f', '#f7efdc', '#f0c75e', '#f0c75e'], mat: '#c8242f', decor: ['snowflake', 'star', 'star', 'tree', 'snowflake', 'snowflake', 'star'], fonts: { child: 'kinder-wobble', adult: 'snip-block', master: 'stencil-cut' }, scene: 'cutglue' },
  thanks: { base: 'cutglue', card: ['#e9d5b3', 'kraft'], letters: ['#8c2f39', '#2f5d50'], shapes: ['#d9705a', '#4f8a6b', '#e9b44c', '#4f8a6b', '#f6ead2'], decor: ['flower', 'leaf', 'leaf', 'flower', 'leaf', 'leaf', 'flower', 'leaf'], fonts: { child: 'kinder-wobble', adult: 'snip-block', master: 'stencil-cut' }, scene: 'cutglue' },
};
// The other seven themes, and what every theme does with words alone. A solo piece is [shape, x mm, y mm, width mm, height mm, turn, colour].
const F3 = { child: 'kinder-wobble', adult: 'snip-block', master: 'stencil-cut' };
Object.assign(THEMES, {
  invitation: { base: 'cutglue', card: ['#1d3557', 'cardstock'], letters: ['#f4efe2', '#e8b23a'], shapes: ['#e8b23a', '#e8665a', '#f4efe2', '#8fb8e8'], fonts: { ...F3, master: 'origami-facet' }, bunting: true, scene: 'cutglue' },
  baby: { base: 'cutglue', card: ['#cfe3ea', 'cardstock'], letters: ['#2b5f7c', '#a8455c'], shapes: ['#fff9ec', '#f6cf63', '#f2a9b4', '#fff9ec'], fonts: F3, scene: 'cutglue' },
  wedding: { base: 'cutglue', card: ['#f8f3e8', 'watercolor'], letters: ['#4f6b57'], shapes: ['#d9b45b', '#e9c9c0', '#8ba888', '#6f9075'], fonts: { ...F3, master: 'origami-facet' }, scene: 'cutglue' },
  getwell: { base: 'cutglue', card: ['#fdeeb8', 'cardstock'], letters: ['#b8401c', '#2c6e49'], shapes: ['#f59f1e', '#e8665a', '#5aa469', '#ffffff'], fonts: F3, scene: 'cutglue' },
  congratulations: { base: 'cutglue', card: ['#125a5c', 'cardstock'], letters: ['#ffd166', '#fff6e0'], shapes: ['#ffd166', '#f26b5b', '#fff6e0', '#7ccac0'], fonts: { ...F3, master: 'pinked-block' }, scene: 'cutglue' },
  thinking: { base: 'cutglue', card: ['#e6e2d8', 'watercolor'], letters: ['#44546a'], shapes: ['#7f9a86', '#a9b9a6', '#b9a3b8', '#efe3c4'], fonts: F3, scene: 'cutglue' },
  justbecause: { base: 'matisse', card: ['#f5f1e6', 'watercolor'], letters: ['#1f3f99', '#c8321f'], shapes: ['#1f3f99', '#e0392b', '#f2c230', '#2e8b57', '#f7a6c1'], fonts: F3, scene: 'cutglue' },
});
const SOLO = {
  birthday: { zone: [10, 117, 28, 88], ground: 1, pieces: [['balloon', 28, 112, 24, 30, 0, 0], ['balloon', 98, 108, 25, 31, 0, 1], ['balloon', 63, 118, 28, 35, 0, 2], ['star', 45, 143, 12, 12, 0, 4], ['star', 83, 144, 13, 13, 0, 1]] },
  christmas: { zone: [10, 117, 118, 166], pieces: [['tree', 63.5, 62, 66, 88, 0, 3], ['snowflake', 20, 26, 19, 19, 0, 0], ['snowflake', 107, 34, 23, 23, 0, 0], ['snowflake', 18, 82, 16, 16, 0, 0], ['star', 109, 80, 12, 12, 0, 1], ['star', 24, 54, 10, 10, 0, 1]] },
  thanks: { zone: [12, 115, 62, 118] },
  invitation: { zone: [12, 115, 42, 122], pieces: [['circle', 20, 140, 9, 9, 0, 0], ['star', 40, 151, 15, 15, 0, 2], ['circle', 62, 141, 7, 7, 0, 1], ['circle', 76, 157, 10, 10, 0, 3], ['star', 95, 143, 17, 17, 0, 0], ['circle', 112, 157, 7, 7, 0, 1], ['circle', 21, 163, 6, 6, 0, 1], ['circle', 54, 165, 6, 6, 0, 0]] },
  baby: { zone: [10, 117, 88, 166], pieces: [['moon', 62, 44, 46, 46, -0.3, 1], ['star', 26, 28, 13, 13, 0, 0], ['star', 101, 24, 15, 15, 0, 0], ['cloud', 28, 66, 34, 19, 0, 0], ['cloud', 101, 58, 30, 17, 0, 3], ['heart', 76, 40, 11, 11, 0.1, 2]] },
  wedding: { zone: [14, 113, 98, 138], pieces: [['leaf', 34, 62, 11, 26, -1.1, 2], ['leaf', 93, 62, 11, 26, 1.1, 2], ['leaf', 40, 43, 10, 24, -0.6, 3], ['leaf', 87, 43, 10, 24, 0.6, 3], ['heart', 55, 56, 32, 31, -0.12, 1], ['heart', 73, 60, 32, 31, 0.14, 0], ['leaf', 50, 154, 7, 20, -1.45, 2], ['leaf', 77, 154, 7, 20, 1.45, 2], ['heart', 63.5, 153, 9, 9, 0, 0]] },
  getwell: { zone: [10, 117, 84, 124], pieces: [['sun', 63.5, 44, 56, 56, 0, 0], ['circle', 63.5, 44, 27, 27, 0, 3], ['cloud', 25, 62, 30, 17, 0, 3], ['leaf', 42, 157, 8, 24, -0.5, 2], ['leaf', 85, 157, 8, 24, 0.5, 2], ['flower', 63.5, 149, 30, 30, 0, 1], ['circle', 63.5, 149, 9, 9, 0, 0], ['flower', 26, 151, 18, 18, 0, 0], ['circle', 26, 151, 6, 6, 0, 1], ['flower', 102, 151, 18, 18, 0, 0], ['circle', 102, 151, 6, 6, 0, 1]] },
  congratulations: { zone: [10, 117, 96, 128], pieces: [['sun', 63.5, 53, 58, 58, 0, 1], ['circle', 63.5, 53, 38, 38, 0, 2], ['star', 63.5, 52, 28, 28, 0, 0], ['star', 20, 30, 14, 14, 0, 0], ['star', 107, 34, 16, 16, 0, 0], ['circle', 17, 74, 7, 7, 0, 3], ['circle', 110, 72, 8, 8, 0, 3], ['circle', 28, 146, 9, 9, 0, 1], ['star', 50, 155, 15, 15, 0, 0], ['circle', 71, 147, 7, 7, 0, 3], ['star', 95, 151, 17, 17, 0, 2]] },
  thinking: { zone: [14, 113, 106, 160], pieces: [['leaf', 42, 74, 9, 27, 0.9, 0], ['leaf', 52, 55, 10, 28, 0.55, 1], ['leaf', 80, 66, 10, 28, -0.9, 0], ['leaf', 86, 44, 9, 26, -0.6, 1], ['flower', 67, 35, 25, 25, 0, 2], ['circle', 67, 35, 8, 8, 0, 3]] },
  justbecause: { zone: [12, 115, 98, 142], pieces: [['leaf', 32, 48, 20, 48, -0.3, 0], ['sun', 95, 38, 34, 34, 0, 2], ['heart', 65, 60, 34, 34, 0.1, 1], ['leaf', 104, 76, 13, 34, 0.7, 3], ['leaf', 24, 157, 9, 26, 1.3, 3], ['circle', 50, 158, 11, 11, 0, 2], ['leaf', 78, 158, 9, 26, 1.7, 4], ['circle', 104, 157, 13, 13, 0, 0]] },
};
/** The greeting each theme starts with, in the language of the browser (6.6). */
const GREETING = { birthday: 'Gratulerer med dagen', christmas: 'God jul', thanks: 'Tusen takk', invitation: 'Du er invitert', baby: 'Velkommen til verden', wedding: 'Til brudeparet', getwell: 'God bedring', congratulations: 'Gratulerer', thinking: 'Vi tenker på deg', justbecause: 'Hei du' };
if (flag('lang', 'nb') === 'en') Object.assign(GREETING, { birthday: 'Happy birthday', christmas: 'Merry Christmas', thanks: 'Thank you', invitation: 'You are invited', baby: 'Hello little one', wedding: 'Just married', getwell: 'Get well soon', congratulations: 'Well done', thinking: 'Thinking of you', justbecause: 'Hello you' });
const CARDS = flag('set', 'photo') === 'themes' ? Object.keys(GREETING).map((theme) => ({ theme, text: GREETING[theme] })) : [
  { theme: 'birthday', text: 'Happy birthday Ella', photo: 'dog-corgi.jpg', outline: [[425,580],[450,573],[480,606],[560,590],[640,578],[680,505],[715,483],[750,503],[754,560],[747,650],[782,740],[802,830],[832,920],[852,1010],[872,1120],[890,1210],[924,1330],[920,1440],[942,1560],[946,1650],[912,1740],[898,1806],[800,1810],[780,1762],[620,1767],[590,1814],[498,1810],[494,1765],[528,1735],[516,1640],[523,1500],[558,1450],[538,1390],[523,1330],[498,1240],[468,1150],[438,1060],[423,960],[413,860],[423,770],[423,700],[433,650],[416,610]] },
  { theme: 'christmas', text: 'God jul fra Åse og Bjørn', photo: 'cat-tabby.jpg' },
  { theme: 'thanks', text: 'Tusen takk' },
];
const LEVELS = { 0: 'daycare', 0.25: 'kindergarten', 0.5: 'weekend', 0.75: 'master', 1: 'godlike' };

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
await ctx.routeWebSocket(/localhost:\d+/, () => {});
await ctx.route(/\/api\//, (r) => r.fulfill({ status: 403, contentType: 'application/json', body: '{"detail":"sample cards: no backend"}' }));
const page = await ctx.newPage();
page.setDefaultTimeout(180000);
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 400)));
await page.goto(`${BASE}/`, { waitUntil: 'load' });
await page.waitForFunction(() => !!window.__store && !!window.__projectIO?.engine);
await page.evaluate(() => window.__projectIO.engine.whenWarm());

const variant = Number(flag('variant', 0));
const only = flag('only', null), one = flag('skill', null);
for (const card of CARDS.filter((c) => !only || only.split(',').includes(c.theme))) {
  if (flag('text', null)) card.text = flag('text');
  for (const skill of one !== null ? one.split(',').map(Number) : [0, 0.5, 0.75]) {
    const res = await page.evaluate(makeCard, { card, theme: { ...THEMES[card.theme], solo: card.photo ? null : SOLO[card.theme] }, skill, seed: Number(flag('seed', 7)), scale: Number(flag('scale', 0.6)), variant });
    const file = join(OUT, `${card.theme}-${LEVELS[skill]}${flag('set', '') === 'themes' ? '-words' : ''}${flag('tag', '')}${variant ? `-another${variant}` : ''}.png`);
    writeFileSync(file, Buffer.from(res.png.split(',')[1], 'base64'));
    console.log(`${file}  ${res.ms} ms, ${res.pieces} pieces, letters ${res.caps[0].toFixed(1)} mm, ${res.lines.join(' | ')}, contrast ${res.contrast}, words to photo ${res.gap ?? '-'} mm, outside the card: ${res.outside.join(', ') || 'none'}`);
  }
}
await browser.close();

/** Runs in the page. The whole rule set of the prototype: section numbers are those of the spec. */
async function makeCard({ card, theme, skill, seed, scale, variant }) {
  if (variant) theme = { ...theme, ...theme.others?.[variant - 1] }; // 7: 'Another one' takes the next card colour, pattern and seed
  const t0 = performance.now();
  const { factory: F, engine: E, assets: A, styles: S } = window.__projectIO;
  let h = (seed * 2654435761 + 97) >>> 0;
  const rnd = () => { h = (h + 0x6d2b79f5) >>> 0; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.max(-1.8, Math.min(1.8, Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.28318 * rnd())));
  // 5: values at the five levels. Styles kindergarten / cutglue / diorama / silhouette are the anchors; SD rows are SKILL_MODEL D.1
  const at = (v) => { const x = Math.min(3.9999, skill * 4), i = Math.floor(x); return v[i] + (v[i + 1] - v[i]) * (x - i); };
  const K = {
    margin: at([4, 4, 1, 0.8, 0.8]), rough: at([0.5, 0.5, 0.12, 0.08, 0.02]), wrinkle: at([0.28, 0.28, 0.06, 0.02, 0]), mess: at([0.75, 0.75, 0.05, 0, 0]), lift: at([0.4, 0.4, 0.06, 0.05, 0.03]), amount: at([0.9, 0.9, 0.5, 0.5, 0.5]),
    turn: at([8.5, 6.7, 2, 0.5, 0]) * Math.PI / 180, slip: at([3.3, 2.6, 0.85, 0.3, 0]), jitter: at([1, 1, 0.36, 0.07, 0]), climb: at([0.05, 0.035, 0.006, 0.001, 0]),
  };
  const child = skill < 0.375, master = skill >= 0.625;
  const p = F.createProject({ styleId: theme.base, name: 'sample' });
  p.id = `sample_${card.theme}`; // the project id seeds the camera
  const mm = p.canvas.dpi / 25.4, W = 127, H = 177.8;
  p.pieceDefaults = { skill };
  p.editMode = 'dry-fit';
  p.finish = F.styleScene(theme.scene, skill).finish;
  p.background.color = theme.card[0];
  p.background.paper = { ...p.background.paper, type: theme.card[1], tint: theme.card[0] };
  const look = (over = {}) => ({ cut: { roughness: K.rough, ...over.cut }, paper: { wrinkle: K.wrinkle, ...over.paper }, glue: { amount: K.amount, mess: K.mess, lift: K.lift, ...over.glue } });
  let n = 0;
  const add = (l, x, y, rot = 0, loose = 1) => { l.seed = Math.floor(rnd() * 1e9); l.id = `l${n++}`; l.transform = { ...l.transform, x: (x + gauss() * K.slip * loose) * mm, y: (y + gauss() * K.slip * loose) * mm, rotation: rot + gauss() * K.turn * loose }; p.layers.push(l); return l; };
  const shapePaper = child ? 'construction' : 'cardstock';
  const shape = (kind, w, hh, color, over) => { const l = F.createShapeLayer(p, 'rect', color); l.width = w * mm; l.height = hh * mm; l.look = look({ paper: { type: shapePaper }, ...over }); const pts = POLY[kind]?.(w * mm, hh * mm); if (pts) { l.shape = 'polygon'; l.points = pts; } else l.shape = kind; return l; };
  // theme shapes the app does not have yet: plain outlines, cut by the app's own scissors
  const ring = (f, k = 48) => Array.from({ length: k }, (_, i) => f((i / k) * Math.PI * 2));
  const POLY = {
    balloon: (w, hh) => ring((a) => [Math.sin(a) * w / 2, -hh * 0.06 - Math.cos(a) * hh * 0.44], 40),
    knot: (w, hh) => [[0, -hh / 2], [w / 2, hh / 2], [-w / 2, hh / 2]],
    flower: (w, hh) => ring((a) => { const r = 0.36 + 0.14 * Math.abs(Math.cos(a * 2.5)) ** 0.6 * 1; return [Math.cos(a) * w * r, Math.sin(a) * hh * r]; }, 100),
    leaf: (w, hh) => [...Array.from({ length: 13 }, (_, i) => [Math.sin((i / 12) * Math.PI) * w * 0.5, (i / 12 - 0.5) * hh]), ...Array.from({ length: 11 }, (_, i) => [-Math.sin(((11 - i) / 12) * Math.PI) * w * 0.5, ((11 - i) / 12 - 0.5) * hh])],
    sun: (w, hh) => Array.from({ length: 32 }, (_, i) => { const a = (i / 32) * Math.PI * 2, r = i % 2 ? 0.36 : 0.5; return [Math.cos(a) * w * r, Math.sin(a) * hh * r]; }),
    cloud: (w, hh) => [...Array.from({ length: 41 }, (_, i) => { const a = Math.PI + (i / 40) * Math.PI, r = 0.8 + 0.2 * Math.abs(Math.sin(a * 3)); return [Math.cos(a) * w * 0.5 * (0.9 + 0.1 * r), hh * 0.4 + Math.sin(a) * hh * 0.9 * r]; }), [w * 0.42, hh * 0.5], [-w * 0.42, hh * 0.5]],
    pennant: (w, hh) => [[-w / 2, -hh / 2], [w / 2, -hh / 2], [0, hh / 2]],
    hill: (w, hh) => [...Array.from({ length: 21 }, (_, i) => [(i / 20 - 0.5) * w, -hh / 2 + hh * 0.35 * (1 - Math.sin((i / 20) * Math.PI))]), [w / 2, hh / 2], [-w / 2, hh / 2]],
  };
  // the real cut outlines (layerBounds is padded, so a fit on it comes out far too small)
  const boundsMm = (id) => { const q = E.outlines(id).flat(); if (!q.length) return null; const xs = q.map((v) => v[0] / mm), ys = q.map((v) => v[1] / mm); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };
  const build = async () => { E.setProject({ ...p, layers: p.layers.slice() }); await E.whenIdle(); };

  // 6: the zones, from the content
  // lower case comes out as small capitals, two thirds as high: from Weekend crafter up everything is set in capitals (6.4)
  const words = child ? card.text.trim() : card.text.trim().toLocaleUpperCase('nb');
  let zone, photoBox = null;
  if (card.outline) { zone = { x0: 10, x1: 117, y0: theme.bunting ? 25 : 11, y1: 72 }; photoBox = { x0: 30, x1: 97, y0: 77, y1: 175 }; }
  else if (card.photo) { photoBox = { x0: 25, x1: 102, y0: 13, y1: 106 }; zone = { x0: 10, x1: 117, y0: 119, y1: 169 }; }
  else { const [x0, x1, y0, y1] = theme.solo.zone; zone = { x0, x1, y0, y1 }; }

  // bottom of the stack: ground, bunting, then the decorations round the photo
  if ((card.outline || theme.solo?.ground) && theme.ground) add(shape('hill', 136, 34, theme.ground), W / 2, 169, 0, 0.3);
  if (theme.bunting) { const c = child ? 5 : 7, w = 118 / c; for (let i = 0; i < c; i++) add(shape('pennant', w * 0.86, child ? 18 : 15, theme.shapes[i % theme.shapes.length]), 4.5 + w * (i + 0.5), 12.5 + 3 * Math.sin((Math.PI * (i + 0.5)) / c), 0, 0.6); }
  const slots = card.outline ? [[20, 92, 1], [106, 99, 1], [27, 128, 0.72], [102, 136, 0.8], [15, 148, 0.7], [112, 80, 0.5]]
    : card.photo ? [[16, 24, 1.1], [110, 97, 1.25], [113, 27, 0.8], [15, 96, 1.3], [12, 60, 0.75], [114, 61, 0.7], [15, 117, 0.55]]
    : [[63.5, 33, 1.5], [38, 38, 1.2, -1.15], [89, 38, 1.2, 1.15], [40, 146, 1.15], [18, 141, 1, -2.0], [64, 151, 1.1, -1.5], [88, 145, 1.3], [110, 139, 1, 2.2]];
  if (theme.solo?.pieces) slots.length = 0;
  for (const [kind, x, y, w, hh, turn, c] of theme.solo?.pieces ?? []) {
    const over = !child && (kind === 'star' || (kind === 'heart' && theme.shapes[c] === '#d9b45b')) ? { paper: { type: master ? 'foil' : 'glitter' } } : {};
    add(shape(kind, w, hh, theme.shapes[c], over), x, y, turn, 0.7);
    if (kind === 'balloon') add(shape('knot', w * 0.3, w * 0.24, theme.shapes[c]), x, y + hh * 0.46, 0, 0.3);
  }
  const count = child ? Math.max(3, Math.round(slots.length * 0.7)) : slots.length;
  // the photo: a cut-out on its own, or a whole print on a coloured mat
  if (card.photo) {
    const image = await A.putAsset(await (await fetch(`/samples/${card.photo}`)).blob(), 'source', card.photo);
    p.assets[image.id] = image;
    let mask = null, crop;
    if (card.outline) {
      const c = new OffscreenCanvas(image.width, image.height), g = c.getContext('2d');
      g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.beginPath(); card.outline.forEach(([x, y]) => g.lineTo(x, y)); g.fill();
      const px = g.getImageData(0, 0, c.width, c.height).data, data = new Uint8Array(c.width * c.height);
      for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
      mask = await A.putAsset(await A.maskToPngBlob({ width: c.width, height: c.height, data }), 'mask', 'outline.png', { parentId: image.id });
      p.assets[mask.id] = mask;
      const xs = card.outline.map((q) => q[0]), ys = card.outline.map((q) => q[1]), m = 60;
      crop = { x: Math.max(0, Math.min(...xs) - m), y: Math.max(0, Math.min(...ys) - m) }; crop.w = Math.min(image.width, Math.max(...xs) + m) - crop.x; crop.h = Math.min(image.height, Math.max(...ys) + m) - crop.y;
    } else {
      // crop to the box's shape, the subject a little above the middle (the simple rule when no face is found)
      const a = (photoBox.x1 - photoBox.x0) / (photoBox.y1 - photoBox.y0), w = Math.min(image.width, image.height * a), hh = w / a;
      crop = { x: Math.round((image.width - w) / 2), y: Math.round((image.height - hh) * 0.35), w: Math.round(w), h: Math.round(hh) };
    }
    const l = F.createImageLayer(p, { sourceAssetId: image.id, maskAssetId: mask?.id ?? null, crop, name: 'Photo' });
    // the border a hand leaves is part of the piece: it comes off the box, or a child's cut runs into the words
    const edge = mask ? 2 * K.margin + (child ? 5 : 0) - (120 / crop.h) * (photoBox.y1 - photoBox.y0) : 0;
    l.sourceScale = Math.min(((photoBox.x1 - photoBox.x0 - edge) * mm) / crop.w, ((photoBox.y1 - photoBox.y0 - edge) * mm) / crop.h);
    l.look = look({ cut: { marginMm: mask ? K.margin : 0 }, paper: { type: child ? 'printer' : 'matte-photo', printMode: child ? 'inkjet' : 'photo' } });
    const cx = (photoBox.x0 + photoBox.x1) / 2, cy = (photoBox.y0 + photoBox.y1) / 2;
    const tilt = card.outline ? 0 : -0.012;
    if (!mask) add(shape('rect', photoBox.x1 - photoBox.x0 + 7, photoBox.y1 - photoBox.y0 + 7, theme.mat), cx, cy, tilt, 0.5);
    add(l, cx, cy, tilt, 0.6);
  }

  // decorations last: they may lie on the edge of the mat, never on the subject or the words
  slots.slice(0, count).forEach(([sx, y, k, turn], i) => {
    const x = theme.mirror ? W - sx : sx;
    const kind = theme.decor[i % theme.decor.length], big = child ? 1.15 : 1, w = 18 * k * big;
    const color = theme.shapes[i % theme.shapes.length];
    const over = kind === 'star' && !child ? { paper: { type: master ? 'foil' : 'glitter' } } : {};
    add(shape(kind, kind === 'leaf' ? w * 0.6 : w, kind === 'balloon' || kind === 'leaf' || kind === 'tree' ? w * 1.25 : w, color, over), x, y, turn ?? 0);
    if (kind === 'balloon') add(shape('knot', w * 0.3, w * 0.24, color), x, y + w * 0.57, 0, 0.3);
    if (kind === 'flower') add(shape('circle', w * 0.3, w * 0.3, theme.shapes[2]), x, y, 0, 0.4);
  });

  // the words: greeting first, then the names; every break that is possible is tried and the largest letters win
  const w = words.split(/\s+/), breaks = [];
  for (let b = 0; b < 1 << (w.length - 1); b++) { const lines = [[w[0]]]; for (let i = 1; i < w.length; i++) (b >> (i - 1)) & 1 ? lines.push([w[i]]) : lines[lines.length - 1].push(w[i]); if (lines.length <= 4) breaks.push(lines.map((q) => q.join(' '))); }
  // a ring, dots or an accent stand above the capital: such words get more room between the lines
  const zw = zone.x1 - zone.x0, zh = zone.y1 - zone.y0, line = /[ÅÄÖÜÉÈÊÓÒÔ]/i.test(words) ? 1.5 : 1.32;
  const small = /^(fra|from|til|to|og|and|med|with)$/i;
  const score = (ls) => { const cap = Math.min(zw / Math.max(...ls.map((s) => [...s].length * 0.98)), zh / (1 + (ls.length - 1) * line)); return cap * ls.reduce((q, s) => q * (small.test(s) ? 0.95 : small.test(s.split(' ').at(-1)) ? 0.75 : 1) * (s.length < 3 ? 0.8 : 1), 1); };
  // of the breaks that give nearly the largest letters (within 6 %), the one with the most even lines
  const best = Math.max(...breaks.map(score)), uneven = (ls) => Math.max(...ls.map((s) => s.length)) - Math.min(...ls.map((s) => s.length));
  const lines = breaks.filter((b) => score(b) >= best * 0.94).sort((a, b) => uneven(a) - uneven(b))[0];
  const ok = theme.letters.filter((c) => S.colourContrast(c, theme.card[0]) >= 3);
  const t = F.createTextLayer(p, lines.join('\n'), { balance: false });
  Object.assign(t, { fontId: child ? theme.fonts.child : master ? theme.fonts.master : theme.fonts.adult, lineSpacing: line, jitter: K.jitter, palette: ok, letterSpacing: child ? 0.04 : 0.08, sizeMm: Math.max(8, Math.min(22, score(lines) * 0.92)) });
  t.look = look({ paper: { type: child ? 'construction' : 'cardstock' }, cut: { marginMm: 0 } });
  add(t, (zone.x0 + zone.x1) / 2, (zone.y0 + zone.y1) / 2, -K.climb, 0.25);
  // measured, not guessed: letters are scaled until the real cut pieces fill the zone
  for (let i = 0; i < 3; i++) {
    await build();
    const b = boundsMm(t.id), f = Math.min(zw / (b.x1 - b.x0), zh / (b.y1 - b.y0));
    t.transform = { ...t.transform, x: t.transform.x + ((zone.x0 + zone.x1) / 2 - (b.x0 + b.x1) / 2) * mm, y: t.transform.y + ((zone.y0 + zone.y1) / 2 - (b.y0 + b.y1) / 2) * mm };
    if (Math.abs(f - 1) < 0.03 || (f > 1 && t.sizeMm >= 24)) break;
    p.layers[p.layers.length - 1] = Object.assign(t, { sizeMm: Math.min(24, Math.round(t.sizeMm * f * 0.985 * 2) / 2) });
  }
  // nothing outside the card (the ground is meant to run off the bottom edge)
  await build();
  const outside = [];
  for (const l of p.layers) { if (l.width > 130 * mm) continue; const b = boundsMm(l.id); if (!b) continue; const dx = Math.max(0, 2 - b.x0) - Math.max(0, b.x1 - (W - 2)), dy = Math.max(0, 2 - b.y0) - Math.max(0, b.y1 - (H - 2)); if (dx || dy) l.transform = { ...l.transform, x: l.transform.x + dx * mm, y: l.transform.y + dy * mm }; }
  await build();
  for (const l of p.layers) { const b = boundsMm(l.id); if (b && l.width !== 136 * mm && (b.x0 < 0 || b.y0 < 0 || b.x1 > W || b.y1 > H)) outside.push(l.kind); }
  const tb = boundsMm(t.id), photo = p.layers.find((l) => l.kind === 'image'), pb = photo && boundsMm(photo.id);
  const gap = pb ? Math.round(Math.max(pb.y0 - tb.y1, tb.y0 - pb.y1) * 10) / 10 : null; // mm between the words and the photo
  const contrast = Math.round(Math.min(...ok.map((c) => S.colourContrast(c, theme.card[0]))) * 10) / 10;
  const blob = await E.exportPng(scale), ms = Math.round(performance.now() - t0);
  const png = await new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
  return { png, ms, pieces: p.layers.length, caps: [t.sizeMm], outside, gap, contrast, lines };
}
