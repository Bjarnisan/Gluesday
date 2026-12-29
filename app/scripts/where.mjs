/**
 * Where a name is made and every place that uses that very thing, not merely the same word (about 2 s, nothing to install: the
 * language server is part of the TypeScript in node_modules).
 *
 *   node scripts/where.mjs drawPiece                   every thing of that name: file:line and the line
 *   node scripts/where.mjs pageContent --uses          and all its uses, by file (tests last; --no-tests leaves them out)
 *   node scripts/where.mjs clamp@color/ rng@craftbox/canvas --uses    only the one made in a file whose path has `color/` in it, …
 *
 * Ask for all names in ONE call: the server starts once for all of them, and the start is nearly all of the time. For words in comments, texts and shaders use a plain search: those are no names here.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), names = [];
let uses = false, tests = true;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--uses') uses = true;
  else if (args[i] === '--no-tests') tests = false;
  else if (args[i].startsWith('--')) { console.error(`unknown: ${args[i]}`); process.exit(2); }
  else names.push(args[i]);
}
if (!names.length) {
  console.log('node scripts/where.mjs <name>[@part/of/its/path] [more, in the same call] [--uses] [--no-tests]');
  process.exit(2);
}

const { default: getExePath } = await import(pathToFileURL(join(app, 'node_modules/typescript/lib/getExePath.js')).href);
const server = spawn(getExePath(), ['--lsp', '--stdio'], { cwd: app, stdio: ['pipe', 'pipe', 'ignore'] });
const stop = (code, text) => { if (text) console.error(text); server.kill(); process.exit(code); };
setTimeout(() => stop(1, 'the language server gave no answer in 60 s'), 60_000).unref();
server.on('error', (e) => stop(1, `the language server does not start: ${e.message}`));

const waiting = new Map();
let last = 0, got = Buffer.alloc(0);
const send = (m) => { const s = JSON.stringify({ jsonrpc: '2.0', ...m }); server.stdin.write(`Content-Length: ${Buffer.byteLength(s)}\r\n\r\n${s}`); };
const tell = (method, params) => send({ method, params });
const ask = (method, params) => new Promise((done) => { waiting.set(++last, done); send({ id: last, method, params }); });
server.stdout.on('data', (d) => {
  got = Buffer.concat([got, d]);
  for (;;) {
    const head = got.indexOf('\r\n\r\n');
    if (head < 0) return;
    const n = +/Content-Length: (\d+)/i.exec(got.subarray(0, head).toString())[1];
    if (got.length < head + 4 + n) return;
    const m = JSON.parse(got.subarray(head + 4, head + 4 + n).toString());
    got = got.subarray(head + 4 + n);
    if (m.method && m.id !== undefined) send({ id: m.id, result: m.method === 'workspace/configuration' ? m.params.items.map(() => null) : null });
    else if (waiting.has(m.id)) {
      if (m.error) stop(1, `the language server: ${m.error.message}`);
      waiting.get(m.id)(m.result);
      waiting.delete(m.id);
    }
  }
});

const texts = new Map(), opened = new Set();
const linesOf = (uri) => { if (!texts.has(uri)) texts.set(uri, readFileSync(fileURLToPath(uri), 'utf8').split(/\r?\n/)); return texts.get(uri); };
const open = (uri) => {
  if (opened.has(uri)) return;
  opened.add(uri);
  tell('textDocument/didOpen', { textDocument: { uri, languageId: uri.endsWith('x') ? 'typescriptreact' : 'typescript', version: 1, text: linesOf(uri).join('\n') } });
};
const root = pathToFileURL(app).href;
const short = (uri) => relative(app, fileURLToPath(uri)).replaceAll('\\', '/');
const cut = (s) => { const t = s.trim(); return t.length > 150 ? t.slice(0, 149) + '…' : t; };
const isTest = (uri) => /__tests__|\.test\./.test(uri);

await ask('initialize', { processId: process.pid, rootUri: root, workspaceFolders: [{ uri: root, name: 'app' }], capabilities: { workspace: { symbol: {} } } });
tell('initialized', {});
open(pathToFileURL(join(app, 'src/main.tsx')).href); // (a file of the project, so that the server knows which project)

let none = 0;
for (const asked of names) {
  const [name, within = ''] = asked.split('@');
  const all = ((await ask('workspace/symbol', { query: name })) ?? []).filter((s) => !s.location.uri.includes('node_modules') && short(s.location.uri).includes(within));
  const made = all.filter((s) => s.name === name && (tests || !isTest(s.location.uri)));
  if (!made.length) {
    none++;
    const near = [...new Set(all.map((s) => s.name))].slice(0, 12);
    console.log(`${name}: nothing of that name${within ? ` in ${within}` : ''}${near.length ? `; near it: ${near.join(', ')}` : ''}`);
    continue;
  }
  if (made.length > 1) console.log(`${name}: ${made.length} different things${uses ? ', uses of each below (choose one with ${name}@part/of/its/path)' : ''}`);
  for (const s of made) {
    const { uri, range } = s.location, line = range.start.line, text = linesOf(uri)[line];
    console.log(`${short(uri)}:${line + 1}  ${cut(text)}`);
    if (!uses) continue;
    open(uri);
    const at = (await ask('textDocument/references', { textDocument: { uri }, position: { line, character: Math.max(range.start.character, text.indexOf(name, range.start.character)) }, context: { includeDeclaration: false } })) ?? [];
    const by = new Map();
    for (const r of at) if (tests || !isTest(r.uri)) by.set(r.uri, (by.get(r.uri) ?? new Set()).add(r.range.start.line));
    const files = [...by.keys()].sort((a, b) => isTest(a) - isTest(b) || (a < b ? -1 : 1));
    console.log(`  ${[...by.values()].reduce((n, l) => n + l.size, 0)} lines in ${files.length} files use it`);
    for (const f of files) {
      console.log(`  ${short(f)}`);
      for (const l of [...by.get(f)].sort((a, b) => a - b)) if (!/^\s*import\b/.test(linesOf(f)[l]) || by.get(f).size === 1) console.log(`    ${l + 1}  ${cut(linesOf(f)[l])}`);
    }
  }
}
stop(none === names.length ? 1 : 0);
