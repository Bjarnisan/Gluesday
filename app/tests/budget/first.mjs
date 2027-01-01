#!/usr/bin/env node
/**
 * How much program is read before something can be seen: a limit for each of the two parts of a start (docs/REQUIREMENTS.md NFR-207).
 *
 *   npm run build, then: node tests/budget/first.mjs [--dist <folder>]
 *
 *   first page   "How do you want to start?": what index.html runs itself (src/start.ts), src/main.tsx and its styles. Our ceiling for it is 350 KB packed
 *   the program  what the card view needs besides, src/program.tsx: read at the same time, so it counts by itself
 * Follows the files' own imports, not only the page's list: a file that is missing in that list would be asked for too late, and is an error.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

/** KB: as it is read by the browser, and packed (gzip). A little above what it was on the day it was set; only ever to be made smaller. */
const LIMITS = { 'first page': { js: 300, packed: 100, css: 70 }, 'the program': { js: 3300, packed: 1200, css: 165 } };

const i = process.argv.indexOf('--dist'), DIST = i > 0 ? path.resolve(process.argv[i + 1]) : fileURLToPath(new URL('../../dist/', import.meta.url));
if (!existsSync(path.join(DIST, 'index.html'))) { console.error(`no ${path.join(DIST, 'index.html')}; run npm run build`); process.exit(2); }
const html = readFileSync(path.join(DIST, 'index.html'), 'utf8'), text = (f) => readFileSync(path.join(DIST, 'assets', f), 'utf8');
const links = [...html.matchAll(/<(?:script|link)\b[^>]*>/g)].map(([tag]) => ({ tag, file: /(?:src|href)="\/assets\/([^"]+)"/.exec(tag)?.[1] })).filter((l) => l.file);
const entry = links.find((l) => /^<script/.test(l.tag)).file, listed = new Set(links.map((l) => l.file));
/** The files that `from` cannot run without. */
const all = (from) => { const s = new Set([from]); for (const f of s) for (const m of text(f).matchAll(/(?:^|[;}\n])\s*(?:import|export)\s*(?:[\w$*{][^'"();]*?from\s*)?["']\.\/([^"']+\.js)["']/g)) s.add(m[1]); return s; };
const named = (name) => links.find((l) => new RegExp(`^${name}-.*\\.js$`).test(l.file))?.file, page = named('first'), program = named('program');
const bad = links.filter((l) => l.file.endsWith('.css') && !/rel="stylesheet"/.test(l.tag)).map((l) => `${l.file} is not a style sheet of the page: the frame of the last start would be shown without it`);
if (!page || !program) bad.push('the first page or the program is not in the list of index.html (firstPlugin.ts)');
const first = new Set([...all(entry), ...(page ? all(page) : [])]), rest = new Set(program ? [...all(program)].filter((f) => !first.has(f)) : []);
for (const f of [...first, ...rest]) if (!listed.has(f)) bad.push(`${f} is needed for the start and not in the list of index.html`);
const css = links.filter((l) => l.file.endsWith('.css')), ownCss = (l) => l.file.startsWith('first-'), sum = (files, packed) => files.reduce((n, f) => n + (packed ? gzipSync(text(f), { level: 9 }).length : Buffer.byteLength(text(f))), 0) / 1024;
for (const [name, js, styles] of [['first page', [...first], css.filter(ownCss)], ['the program', [...rest], css.filter((l) => !ownCss(l))]]) {
  const is = { js: sum(js), packed: sum(js, true), css: sum(styles.map((l) => l.file)) };
  console.log(`${name.padEnd(12)} ${js.length} files  ${Object.entries(is).map(([k, v]) => `${k} ${v.toFixed(0)} KB (at most ${LIMITS[name][k]})`).join('   ')}`);
  for (const [k, v] of Object.entries(is)) if (v > LIMITS[name][k]) bad.push(`${name}: ${k} ${v.toFixed(1)} KB, at most ${LIMITS[name][k]}`);
}
console.log(bad.length ? `TOO MUCH:\n  ${bad.join('\n  ')}` : 'all right');
process.exit(bad.length ? 1 : 0);
