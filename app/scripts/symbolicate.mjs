#!/usr/bin/env node
// Gluesday: map the minified stack frames in a log back to source files and lines.
//
//   node scripts/symbolicate.mjs <app.log | -> [--dist <dir>] [--root <dir>] [--keep]
//
// Rewrites every frame of the production build, such as
//   at Rx (http://127.0.0.1:8765/assets/main-D849ZfZh.js:1:23456)     (Chrome / Edge)
//   Rx@http://127.0.0.1:8765/assets/main-D849ZfZh.js:1:23456           (Firefox)
// or a bare .../assets/x.js:line:col in a message, to
//   at Rx (src/project/autosave.ts:123:9)
// using the source maps next to the bundles in <dist>/assets (the build writes them: vite.config.ts has
// build.sourcemap). Prints the log with the frames rewritten to stdout and a summary to stderr.
// No dependencies: it has its own small base64 VLQ decoder.
//
//   --dist <dir>  the build the log came from (default: app/dist). The maps must be from the build that ran;
//                 the bundle names carry a content hash, so a frame of another build finds no map.
//   --root <dir>  show source paths relative to this folder (default: app/)
//   --keep        also keep the original frame: "src/x.ts:12:3 [main-D849ZfZh.js:1:23456]"
//   -             read the log from stdin
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(SCRIPT_DIR, '..');

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INDEX = new Int8Array(128).fill(-1);
for (let i = 0; i < B64.length; i++) B64_INDEX[B64.charCodeAt(i)] = i;

/**
 * Decodes a source map v3 "mappings" string.
 * Returns one array per generated line: flat [genCol, sourceIndex, srcLine, srcCol, nameIndex] groups of five,
 * sorted by genCol, all 0-based, -1 where a segment has no source or no name.
 */
export function decodeMappings(mappings) {
  const lines = [];
  let line = [];
  let genCol = 0;
  let src = 0;
  let srcLine = 0;
  let srcCol = 0;
  let name = 0;
  const vals = [];
  const n = mappings.length;
  let i = 0;
  while (i < n) {
    const c = mappings.charCodeAt(i);
    if (c === 59 /* ; */) {
      lines.push(line);
      line = [];
      genCol = 0;
      i++;
      continue;
    }
    if (c === 44 /* , */) {
      i++;
      continue;
    }
    vals.length = 0;
    while (i < n) {
      const ch = mappings.charCodeAt(i);
      if (ch === 44 || ch === 59) break;
      let value = 0;
      let shift = 0;
      let digit;
      do {
        if (i >= n) throw new Error('source map: mappings end inside a value');
        const code = mappings.charCodeAt(i++);
        digit = code < 128 ? B64_INDEX[code] : -1;
        if (digit < 0) throw new Error(`source map: bad character in mappings at ${i - 1}`);
        value += (digit & 31) * 2 ** shift;
        shift += 5;
      } while (digit & 32);
      vals.push(value % 2 === 1 ? -(value - 1) / 2 : value / 2);
    }
    genCol += vals[0];
    if (vals.length >= 4) {
      src += vals[1];
      srcLine += vals[2];
      srcCol += vals[3];
      if (vals.length >= 5) name += vals[4];
      line.push(genCol, src, srcLine, srcCol, vals.length >= 5 ? name : -1);
    } else {
      line.push(genCol, -1, -1, -1, -1);
    }
  }
  lines.push(line);
  for (let l = 0; l < lines.length; l++) lines[l] = sortedSegments(lines[l]);
  return lines;
}

function sortedSegments(flat) {
  for (let k = 5; k < flat.length; k += 5) {
    if (flat[k] < flat[k - 5]) {
      const groups = [];
      for (let j = 0; j < flat.length; j += 5) groups.push(flat.slice(j, j + 5));
      groups.sort((a, b) => a[0] - b[0]);
      return groups.flat();
    }
  }
  return flat;
}

/** The original position of 1-based generated line:column (as in a stack trace), or null. */
export function lookup(map, line1, col1) {
  if (map.sections) {
    // index map: the last section that starts at or before the position
    let hit = null;
    for (const s of map.sections) {
      const { line, column } = s.offset;
      if (line < line1 - 1 || (line === line1 - 1 && column <= col1 - 1)) hit = s;
    }
    if (!hit) return null;
    const l = line1 - hit.offset.line;
    const c = l === 1 ? col1 - hit.offset.column : col1;
    return lookup(hit.map, l, c);
  }
  const segs = map.decoded[line1 - 1];
  if (!segs || !segs.length) return null;
  const col0 = col1 - 1;
  let lo = 0;
  let hi = segs.length / 5 - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segs[mid * 5] <= col0) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (best < 0) return null;
  const k = best * 5;
  if (segs[k + 1] < 0) return null;
  return {
    source: map.resolvedSources[segs[k + 1]] ?? String(segs[k + 1]),
    line: segs[k + 2] + 1,
    column: segs[k + 3] + 1,
    name: segs[k + 4] >= 0 ? (map.names?.[segs[k + 4]] ?? null) : null,
  };
}

function resolveSource(src, sourceRoot, mapDir, root) {
  let p = (sourceRoot ? sourceRoot.replace(/\/?$/, '/') : '') + src;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(p) && !p.startsWith('file://')) return p; // e.g. webpack://, vite://
  if (p.startsWith('file://')) p = fileURLToPath(p);
  // Relative to the map's folder, as the spec says. Vite writes worker maps relative to the default
  // <root>/dist/assets whatever --outDir was, so a build kept elsewhere needs the other two tries.
  const tries = [path.resolve(mapDir, p), path.resolve(root, 'dist', 'assets', p), path.resolve(root, p.replace(/^(\.\.[\\/])+/, ''))];
  const abs = tries.find((t) => existsSync(t)) ?? tries[0];
  const rel = path.relative(root, abs);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
  return abs.split(path.sep).join('/');
}

/** Parses a source map (JSON text) read from mapFile; paths are shown relative to root. */
export function prepareMap(json, mapFile, root) {
  const map = typeof json === 'string' ? JSON.parse(json) : json;
  const mapDir = path.dirname(mapFile);
  if (map.sections) {
    return { sections: map.sections.map((s) => ({ offset: s.offset, map: prepareMap(s.map, mapFile, root) })) };
  }
  return {
    names: map.names || [],
    resolvedSources: (map.sources || []).map((s) => (s == null ? '?' : resolveSource(s, map.sourceRoot, mapDir, root))),
    decoded: decodeMappings(map.mappings || ''),
  };
}

// http(s)://host/assets/name.js:line:col, or a bare /assets/name.js:line:col; an optional ?query is dropped
const FRAME_RE = /((?:[a-z][a-z0-9+.-]*:\/\/[^\s()'"<>[\]]*?)?\/assets\/([\w.-]+?\.m?js))(?:\?[^\s:()'"<>]*)?:(\d+):(\d+)/gi;

/**
 * Rewrites the minified frames in text. Returns { text, mapped, unmapped, missing (bundle names without a map) }.
 * opts: { dist, root, keep, cache }
 */
export function symbolicate(text, opts = {}) {
  const dist = path.resolve(opts.dist || path.join(APP_DIR, 'dist'));
  const root = path.resolve(opts.root || APP_DIR);
  const cache = opts.cache || new Map();
  const stats = { mapped: 0, unmapped: 0, missing: new Set() };
  const mapFor = (bundle) => {
    if (cache.has(bundle)) return cache.get(bundle);
    let map = null;
    const js = path.join(dist, 'assets', bundle);
    let mapFile = js + '.map';
    if (!existsSync(mapFile) && existsSync(js)) {
      const m = /\/\/# sourceMappingURL=([^\s'"]+)\s*$/.exec(readFileSync(js, 'utf8').slice(-500));
      if (m && !m[1].startsWith('data:')) mapFile = path.resolve(path.dirname(js), decodeURI(m[1]));
    }
    if (existsSync(mapFile)) {
      try {
        map = prepareMap(readFileSync(mapFile, 'utf8'), mapFile, root);
      } catch (e) {
        process.stderr.write(`symbolicate: could not read ${mapFile}: ${e.message}\n`);
      }
    }
    cache.set(bundle, map);
    return map;
  };
  const out = text.replace(FRAME_RE, (whole, _url, bundle, line, col) => {
    const map = mapFor(bundle);
    if (!map) {
      stats.missing.add(bundle);
      stats.unmapped++;
      return whole;
    }
    const pos = lookup(map, Number(line), Number(col));
    if (!pos) {
      stats.unmapped++;
      return whole;
    }
    stats.mapped++;
    const mapped = `${pos.source}:${pos.line}:${pos.column}`;
    return opts.keep ? `${mapped} [${bundle}:${line}:${col}]` : mapped;
  });
  return { text: out, ...stats };
}

function usage() {
  process.stderr.write(
    'usage: node scripts/symbolicate.mjs <app.log | -> [--dist <dir>] [--root <dir>] [--keep]\n' +
      '  Rewrites minified frames (/assets/x.js:line:col) to source file:line:col using the build\'s .map files.\n',
  );
}

function main(argv) {
  let file = null;
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dist' || a === '--root') {
      if (i + 1 >= argv.length) return usage(), 2;
      opts[a.slice(2)] = argv[++i];
    } else if (a === '--keep') opts.keep = true;
    else if (a === '-h' || a === '--help') return usage(), 0;
    else if (file === null) file = a;
    else return usage(), 2;
  }
  if (file === null) return usage(), 2;
  const dist = path.resolve(opts.dist || path.join(APP_DIR, 'dist'));
  if (!existsSync(path.join(dist, 'assets'))) {
    process.stderr.write(`symbolicate: no ${path.join(dist, 'assets')} (build the app, or pass --dist)\n`);
    return 1;
  }
  let text;
  try {
    text = file === '-' ? readFileSync(0, 'utf8') : readFileSync(file, 'utf8');
  } catch (e) {
    process.stderr.write(`symbolicate: cannot read ${file}: ${e.message}\n`);
    return 1;
  }
  const r = symbolicate(text, opts);
  process.stdout.write(r.text);
  process.stderr.write(
    `symbolicate: ${r.mapped} frame(s) mapped, ${r.unmapped} not mapped` +
      (r.missing.size ? `; no source map in ${dist} for: ${[...r.missing].join(', ')} (log from another build?)` : '') +
      '\n',
  );
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = main(process.argv.slice(2));
}
