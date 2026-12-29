/**
 * The requirements by number or word, without reading whole files (docs/requirements).
 *   node app/scripts/req.mjs NFR-191 GLU-128   rows, whole
 *   node app/scripts/req.mjs --find "yarn"     rows with these words (any order), one line each
 *   node app/scripts/req.mjs --count           how many rows, by area and state
 *   node app/scripts/req.mjs --next GLU        the next free number of an area
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DIR = fileURLToPath(new URL('../../docs/requirements/', import.meta.url));
const norm = (id) => id.toUpperCase().replace(/-0+(?=\d)/, '-');
/** Every row: from its bold number to the next one or a heading. */
export function rows() {
  const out = [];
  for (const file of readdirSync(DIR).filter((f) => /^[A-Z]+-/.test(f))) {
    let r = null;
    readFileSync(DIR + file, 'utf8').split(/\r?\n/).forEach((l, i) => {
      const m = l.match(/^\*\*([A-Z]{2,3}-(?:NEW-)?\d+)\s*[·-]\s*(.*?)\*\*\s*[—-]?\s*(?:\*([^*]+)\*)?/) ?? l.match(/^- \*\*([A-Z]{2,3}-\d+)(?:\*\*)? · (.*)/);
      if (m) out.push((r = { id: m[1], title: m[2], state: m[3] ?? (l[0] === '-' ? 'Superseded' : '?'), file, line: i + 1, text: [l] }));
      else if (/^#/.test(l)) r = null;
      else r?.text.push(l);
    });
  }
  return out;
}

const [a, ...more] = process.argv.slice(2), all = rows(), line = (r) => `${r.id} (${r.state}) ${r.title.slice(0, 110)}  docs/requirements/${r.file}:${r.line}`;
if (!a) console.log('node app/scripts/req.mjs <number> ... | --find <words> | --count | --next <area>');
else if (a === '--find') {
  const words = more.join(' ').toLowerCase().split(/\s+/).filter(Boolean), hit = all.filter((r) => { const t = r.text.join(' ').toLowerCase(); return words.every((w) => t.includes(w)); });
  const first = hit.filter((r) => words.every((w) => r.title.toLowerCase().includes(w))), rest = hit.filter((r) => !first.includes(r));
  console.log([...first, ...rest].slice(0, 25).map(line).join('\n') || 'nothing');
  if (hit.length > 25) console.log(`... and ${hit.length - 25} more: add a word`);
} else if (a === '--count') {
  const t = {};
  for (const r of all) ((t[r.id.split('-')[0]] ??= {})[r.state] ??= 0), t[r.id.split('-')[0]][r.state]++;
  for (const [k, s] of Object.entries(t)) console.log(k.padEnd(4), String(Object.values(s).reduce((x, y) => x + y, 0)).padStart(4), Object.entries(s).sort((x, y) => y[1] - x[1]).map(([n, c]) => `${n} ${c}`).join(', '));
  console.log('all ', all.length);
} else if (a === '--next') console.log(`${more[0].toUpperCase()}-${Math.max(0, ...all.filter((r) => r.id.startsWith(more[0].toUpperCase() + '-') && !r.id.includes('NEW')).map((r) => +r.id.split('-').pop())) + 1}`);
else for (const id of [a, ...more]) { const r = all.filter((x) => norm(x.id) === norm(id)); console.log(r.map((x) => `docs/requirements/${x.file}:${x.line}\n${x.text.join('\n').trim()}`).join('\n\n') || `${id}: no such row`); }
