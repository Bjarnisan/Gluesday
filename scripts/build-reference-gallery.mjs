#!/usr/bin/env node
/**
 * Builds references/index.html — a static, dependency-free gallery of every reference photo, so
 * the owner can review the research without running the app.
 *
 *   node scripts/build-reference-gallery.mjs [referencesDir] [--out file.html] [--no-thumbs]
 *
 * Reads references/<category>/manifest.json (+ NOTES.md) and references/research/*.md. Robust
 * to missing, partial or invalid manifests: images on disk that no manifest lists are still shown
 * ("not in manifest"), manifest entries whose file is missing are reported.
 * Links are relative, so the page works from file:// and when served by the backend.
 *
 * Thumbnails: references/_thumbs/<category>__<file>.jpg (520 px wide, ~40 KB) are made with
 * Pillow from the backend's Python venv when it exists (incremental: only new/changed photos;
 * thumbnails of deleted photos are removed). The gallery page shows those instead of the multi-MB
 * originals and falls back to the original when a thumbnail is missing. Without Python the gallery
 * simply uses the originals. The backend shares the folder: GET /api/references/files/<cat>/<file>?w=520
 * serves the same file, other widths are cached in _thumbs/w<px>/ (left alone here); /api/references
 * does not list _thumbs (or any '_' / '.' folder) as a category.
 */
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync, mkdirSync, unlinkSync } from 'node:fs';
import { join, resolve, dirname, extname, basename, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outArg = outIdx >= 0 ? args.splice(outIdx, 2)[1] : null;
const noThumbs = args.includes('--no-thumbs');
const posArgs = args.filter((a) => !a.startsWith('--'));
const ROOT = resolve(posArgs[0] ?? join(here, '..', 'references'));
const OUT = resolve(outArg ?? join(ROOT, 'index.html'));
const OUT_DIR = dirname(OUT);
const THUMB_DIR = join(ROOT, '_thumbs');
const THUMB_W = 520;
const THUMB_H = 1040;
/** Thumbnail file name for a photo (flat folder: the backend serves references/<dir>/<file> only). */
const thumbName = (slug, file) => `${slug}__${file}.jpg`;

const IMG_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.bmp', '.tif', '.tiff', '.svg']);
const warnings = [];

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const str = (v) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');
const first = (o, keys) => {
  for (const k of keys) {
    const v = str(o?.[k]);
    if (v) return v;
  }
  return '';
};

function readText(p) {
  try {
    return readFileSync(p, 'utf8').replace(/^﻿/, '');
  } catch {
    return null;
  }
}

/** Relative URL from the output page to a file, with each segment encoded. */
function hrefTo(absPath) {
  return relative(OUT_DIR, absPath)
    .split(/[\\/]/)
    .map((s) => encodeURIComponent(s))
    .join('/');
}

function safeUrl(u) {
  const t = String(u ?? '').trim();
  if (!t || /^\s*(javascript|data|vbscript):/i.test(t)) return '';
  return t;
}

function titleFromSlug(slug) {
  const t = slug.replace(/^\d+[-_ ]*/, '').replace(/[-_]+/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : slug;
}

function titleFromFile(file) {
  const base = basename(file).replace(/\.[a-z0-9]+$/i, '');
  const parts = base.split('__').filter(Boolean);
  const mid = parts.length >= 3 ? parts.slice(1, -1).join(' ') : parts.length === 2 ? parts[1] : base;
  const t = mid.replace(/[-_]+/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : file;
}

function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// markdown (small, safe)
// ---------------------------------------------------------------------------

function inlineMd(text, resolveUrl) {
  let out = '';
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    let m;
    if (rest[0] === '\\' && rest.length > 1 && /[\\`*_{}[\]()#+\-.!|>~]/.test(rest[1])) {
      out += esc(rest[1]);
      i += 2;
    } else if ((m = rest.match(/^`([^`]+)`/))) {
      out += `<code>${esc(m[1])}</code>`;
      i += m[0].length;
    } else if ((m = rest.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/))) {
      const u = safeUrl(m[2]);
      if (u) out += `<img src="${esc(resolveUrl(u))}" alt="${esc(m[1])}" loading="lazy">`;
      i += m[0].length;
    } else if ((m = rest.match(/^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/))) {
      const u = safeUrl(m[2]);
      const inner = inlineMd(m[1], resolveUrl);
      out += u ? `<a href="${esc(/^https?:/i.test(u) ? u : resolveUrl(u))}" target="_blank" rel="noopener">${inner}</a>` : inner;
      i += m[0].length;
    } else if ((m = rest.match(/^<(https?:\/\/[^>\s]+)>/)) || (m = rest.match(/^(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/))) {
      out += `<a href="${esc(m[1])}" target="_blank" rel="noopener">${esc(m[1].replace(/^https?:\/\/(www\.)?/, '').slice(0, 70))}</a>`;
      i += m[0].length;
    } else if ((m = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1/))) {
      out += `<strong>${inlineMd(m[2], resolveUrl)}</strong>`;
      i += m[0].length;
    } else if ((m = rest.match(/^(\*|_)(?=\S)([\s\S]*?\S)\1(?![\w*])/)) && !(rest[0] === '_' && /\w/.test(text[i - 1] ?? ''))) {
      out += `<em>${inlineMd(m[2], resolveUrl)}</em>`;
      i += m[0].length;
    } else if ((m = rest.match(/^~~(?=\S)([\s\S]*?\S)~~/))) {
      out += `<del>${inlineMd(m[1], resolveUrl)}</del>`;
      i += m[0].length;
    } else {
      out += esc(rest[0]);
      i += 1;
    }
  }
  return out;
}

function splitRow(line) {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|')) t = t.slice(0, -1);
  return t.split(/(?<!\\)\|/).map((c) => c.trim());
}

function md(src, resolveUrl = (u) => u) {
  const lines = String(src ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const isBlockStart = (l) => /^(#{1,6}\s|```|~~~|>\s?|\s*([-*+]|\d+[.)])\s+|\s*(-{3,}|\*{3,}|_{3,})\s*$)/.test(l) || /^\s*\|.*\|\s*$/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    let m;
    if (!line.trim()) {
      i++;
      continue;
    }
    if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) {
      const lv = Math.min(6, m[1].length + 1);
      out.push(`<h${lv}>${inlineMd(m[2], resolveUrl)}</h${lv}>`);
      i++;
      continue;
    }
    if ((m = line.match(/^(```|~~~)/))) {
      const fence = m[1];
      const body = [];
      i++;
      while (i < lines.length && !lines[i].startsWith(fence)) body.push(lines[i++]);
      i++;
      out.push(`<pre><code>${esc(body.join('\n'))}</code></pre>`);
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const body = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) body.push(lines[i++].replace(/^>\s?/, ''));
      out.push(`<blockquote>${md(body.join('\n'), resolveUrl)}</blockquote>`);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(splitRow(lines[i++]));
      out.push(
        `<table><thead><tr>${head.map((h) => `<th>${inlineMd(h, resolveUrl)}</th>`).join('')}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${inlineMd(c, resolveUrl)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`,
      );
      continue;
    }
    if ((m = line.match(/^(\s*)([-*+]|\d+[.)])\s+/))) {
      const ordered = /\d/.test(m[2]);
      const base = m[1].length;
      const items = [];
      while (i < lines.length) {
        const l = lines[i];
        const im = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (im && im[1].length <= base + 1 && /\d/.test(im[2]) === ordered) {
          items.push([im[3]]);
          i++;
        } else if (items.length && l.trim() && (/^\s{2,}/.test(l) || (!isBlockStart(l) && (lines[i - 1] ?? '').trim()))) {
          items[items.length - 1].push(l.replace(/^\s{2,4}/, ''));
          i++;
        } else if (items.length && !l.trim() && /^\s{2,}\S/.test(lines[i + 1] ?? '')) {
          items[items.length - 1].push('');
          i++;
        } else break;
      }
      const tag = ordered ? 'ol' : 'ul';
      out.push(
        `<${tag}>${items
          .map(([f, ...more]) => {
            const nested = more.join('\n');
            const head = f.replace(/^\[( |x)\]\s+/i, (_, x) => (x.trim() ? '☑ ' : '☐ '));
            return `<li>${inlineMd(head, resolveUrl)}${nested.trim() ? md(nested, resolveUrl) : ''}</li>`;
          })
          .join('')}</${tag}>`,
      );
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !(para.length && isBlockStart(lines[i]))) para.push(lines[i++]);
    out.push(`<p>${inlineMd(para.join(' '), resolveUrl)}</p>`);
  }
  return out.join('\n');
}

// ---------------------------------------------------------------------------
// manifests
// ---------------------------------------------------------------------------

/** Accepts the many shapes a manifest may take; returns raw entry objects. */
function manifestEntries(json) {
  if (Array.isArray(json)) return json;
  if (!json || typeof json !== 'object') return [];
  for (const k of ['images', 'items', 'entries', 'files', 'photos', 'references']) if (Array.isArray(json[k])) return json[k];
  // object keyed by file name
  const vals = Object.entries(json).filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v));
  if (vals.length && vals.every(([k]) => IMG_EXT.has(extname(k).toLowerCase()))) return vals.map(([k, v]) => ({ file: k, ...v }));
  return [];
}

function normEntry(e) {
  if (typeof e === 'string') return { file: e };
  if (!e || typeof e !== 'object') return null;
  let file = first(e, ['file', 'filename', 'local_file', 'localFile', 'path', 'local', 'name']);
  file = file.replace(/^.*[\\/]/, '');
  if (!IMG_EXT.has(extname(file).toLowerCase())) file = '';
  return {
    file,
    subtopic: first(e, ['subtopic', 'topic', 'group', 'section', 'category']),
    title: first(e, ['title', 'caption_title', 'label']).replace(/\.(jpe?g|png|webp|gif|tiff?)$/i, '').replace(/_/g, ' '),
    description: first(e, ['description', 'caption', 'notes', 'note', 'why', 'relevance', 'what_to_learn', 'observations']),
    license: first(e, ['license', 'licence', 'license_short', 'licenseShortName', 'rights']),
    licenseUrl: first(e, ['license_url', 'licenseUrl', 'licence_url']),
    author: first(e, ['author', 'creator', 'artist', 'photographer', 'credit', 'attribution']),
    sourcePage: first(e, ['source_page', 'sourcePage', 'page_url', 'pageUrl', 'page', 'source', 'source_url', 'sourceUrl']),
    imageUrl: first(e, ['image_url', 'imageUrl', 'download_url', 'original_url', 'url']),
    tags: Array.isArray(e.tags) ? e.tags.map(str).filter(Boolean) : [],
  };
}

function loadCategory(dir, slug) {
  const abs = join(ROOT, dir);
  const files = readdirSync(abs).filter((f) => {
    try {
      return statSync(join(abs, f)).isFile();
    } catch {
      return false;
    }
  });
  const imageFiles = files.filter((f) => IMG_EXT.has(extname(f).toLowerCase()) && !/^thumb(s|nail)?[_-]/i.test(f));
  const notes = readText(join(abs, 'NOTES.md')) ?? readText(join(abs, 'notes.md')) ?? readText(join(abs, 'README.md')) ?? '';
  const problems = [];
  let entries = [];
  const mPath = join(abs, 'manifest.json');
  if (existsSync(mPath)) {
    const txt = readText(mPath);
    try {
      entries = manifestEntries(JSON.parse(txt)).map(normEntry).filter(Boolean);
    } catch (e) {
      problems.push(`manifest.json is not valid JSON (${e.message}) — showing the files on disk instead.`);
      warnings.push(`${slug}: invalid manifest.json (${e.message})`);
    }
  } else if (imageFiles.length) {
    problems.push('No manifest.json yet — captions, licences and sources are missing for these photos.');
  }
  const byFile = new Map(imageFiles.map((f) => [f.toLowerCase(), f]));
  const images = [];
  const seen = new Set();
  for (const en of entries) {
    if (!en.file) {
      if (en.imageUrl || en.title) problems.push(`Manifest entry without a local file: ${en.title || en.imageUrl}`);
      continue;
    }
    const real = byFile.get(en.file.toLowerCase());
    if (!real) {
      problems.push(`Listed in manifest but missing on disk: ${en.file}`);
      continue;
    }
    if (seen.has(real)) continue;
    seen.add(real);
    images.push({ ...en, file: real, listed: true });
  }
  for (const f of imageFiles) if (!seen.has(f)) images.push({ ...normEntry({ file: f }), file: f, listed: false });
  for (const im of images) {
    const st = statSync(join(abs, im.file));
    im.size = st.size;
    im.title = im.title || titleFromFile(im.file);
    im.href = hrefTo(join(abs, im.file));
  }
  return { slug, dir, title: titleFromSlug(slug), longTitle: titleFromNotes(notes) || titleFromSlug(slug), notes, images, problems, hasManifest: entries.length > 0 };
}

/** "# 03 - Hand-torn paper edges: reference notes" -> "Hand-torn paper edges" (same rule as the backend). */
function titleFromNotes(notes) {
  const m = String(notes ?? '').match(/^#\s+(.+?)\s*$/m);
  if (!m) return '';
  return m[1]
    .replace(/^\d+\s*[-.:)]\s*/, '')
    .replace(/\s*[:-]\s*reference notes\s*$/i, '')
    .trim();
}

// ---------------------------------------------------------------------------
// build
// ---------------------------------------------------------------------------

if (!existsSync(ROOT)) {
  console.error(`references folder not found: ${ROOT}`);
  process.exit(1);
}

const dirs = readdirSync(ROOT)
  .filter((d) => {
    try {
      return statSync(join(ROOT, d)).isDirectory() && !d.startsWith('.') && !d.startsWith('_');
    } catch {
      return false;
    }
  })
  .sort();

const research = [];
const categories = [];
for (const d of dirs) {
  if (d.toLowerCase() === 'research') {
    const abs = join(ROOT, d);
    for (const f of readdirSync(abs).filter((f) => /\.md$/i.test(f)).sort()) {
      research.push({ file: f, title: f.replace(/\.md$/i, '').replace(/[-_]+/g, ' '), md: readText(join(abs, f)) ?? '', href: hrefTo(join(abs, f)) });
    }
    // images in research/ (rare) are shown as a category too
    const imgs = readdirSync(abs).filter((f) => IMG_EXT.has(extname(f).toLowerCase()));
    if (imgs.length) categories.push(loadCategory(d, d));
    continue;
  }
  try {
    categories.push(loadCategory(d, d));
  } catch (e) {
    warnings.push(`${d}: ${e.message}`);
  }
}
// top-level NOTES/README
const topNotes = readText(join(ROOT, 'NOTES.md')) ?? readText(join(ROOT, 'README.md')) ?? '';

// ---------------------------------------------------------------------------
// thumbnails (Pillow from the backend venv; optional)
// ---------------------------------------------------------------------------

const PY_THUMBS = String.raw`
import json, os, sys
from PIL import Image, ImageOps
jobs = json.load(open(sys.argv[1], encoding='utf-8'))
W, H = int(sys.argv[2]), int(sys.argv[3])
ok, bad = 0, []
for src, dst in jobs:
    try:
        with Image.open(src) as im0:
            im0.draft('RGB', (W, W))  # JPEG: decode at a reduced size (fast)
            im = ImageOps.exif_transpose(im0)
            if im.mode in ('RGBA', 'LA', 'P', 'PA'):
                im = im.convert('RGBA')
                bg = Image.new('RGB', im.size, (251, 248, 240))
                bg.paste(im, mask=im.getchannel('A'))
                im = bg
            elif im.mode != 'RGB':
                im = im.convert('RGB')
            im.thumbnail((W, H), Image.LANCZOS)
            tmp = dst + '.tmp'
            im.save(tmp, 'JPEG', quality=80, optimize=True, progressive=True)
            os.replace(tmp, dst)
            ok += 1
    except Exception as e:
        bad.append(os.path.basename(src) + ': ' + str(e)[:160])
print(json.dumps({'ok': ok, 'bad': bad}))
`;

function findPython() {
  const candidates = [join(ROOT, '..', 'backend', '.venv', 'Scripts', 'python.exe'), join(ROOT, '..', 'backend', '.venv', 'bin', 'python')];
  return candidates.find((p) => existsSync(p)) ?? null;
}

const THUMB_RASTER = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.avif']);
const thumbStats = { made: 0, kept: 0, removed: 0, failed: 0, skipped: '' };

function buildThumbs() {
  const wanted = new Map(); // thumb file name -> source path
  for (const c of categories)
    for (const im of c.images) {
      if (!THUMB_RASTER.has(extname(im.file).toLowerCase()) || !im.size) continue;
      wanted.set(thumbName(c.slug, im.file), join(ROOT, c.dir, im.file));
    }
  if (noThumbs) {
    thumbStats.skipped = '--no-thumbs';
    return;
  }
  const py = findPython();
  if (!py) {
    thumbStats.skipped = 'no backend Python venv (backend/.venv) found';
    return;
  }
  mkdirSync(THUMB_DIR, { recursive: true });
  const readme = join(THUMB_DIR, 'README.txt');
  if (!existsSync(readme))
    writeFileSync(readme, 'Small preview copies of the reference photos (made by scripts/build-reference-gallery.mjs).\r\nSafe to delete: they are rebuilt the next time the script runs.\r\n', 'utf8');
  // remove thumbnails whose photo is gone
  for (const f of readdirSync(THUMB_DIR)) {
    if (!/\.jpg(\.tmp)?$/i.test(f) || wanted.has(f)) continue;
    try {
      unlinkSync(join(THUMB_DIR, f));
      thumbStats.removed++;
    } catch {
      /* ignore */
    }
  }
  const jobs = [];
  for (const [name, src] of wanted) {
    const dst = join(THUMB_DIR, name);
    try {
      if (existsSync(dst) && statSync(dst).mtimeMs >= statSync(src).mtimeMs && statSync(dst).size > 0) {
        thumbStats.kept++;
        continue;
      }
    } catch {
      /* rebuild */
    }
    jobs.push([src, dst]);
  }
  if (!jobs.length) return;
  const jobFile = join(tmpdir(), `ref-thumbs-${process.pid}.json`);
  writeFileSync(jobFile, JSON.stringify(jobs), 'utf8');
  process.stdout.write(`making ${jobs.length} thumbnail(s) with ${py} …\n`);
  const r = spawnSync(py, ['-I', '-c', PY_THUMBS, jobFile, String(THUMB_W), String(THUMB_H)], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 15 * 60 * 1000 });
  try {
    unlinkSync(jobFile);
  } catch {
    /* ignore */
  }
  if (r.status !== 0) {
    warnings.push(`thumbnails: Python failed (${(r.stderr || r.error?.message || '').trim().split('\n').pop()})`);
    thumbStats.failed = jobs.length;
    return;
  }
  try {
    const res = JSON.parse(r.stdout.trim().split('\n').pop());
    thumbStats.made = res.ok;
    thumbStats.failed = res.bad.length;
    for (const b of res.bad) warnings.push(`thumbnail: ${b}`);
  } catch {
    warnings.push('thumbnails: unexpected output from Python');
  }
}

buildThumbs();
for (const c of categories)
  for (const im of c.images) {
    const t = join(THUMB_DIR, thumbName(c.slug, im.file));
    if (existsSync(t)) im.thumbHref = hrefTo(t);
  }

const totalImages = categories.reduce((n, c) => n + c.images.length, 0);
const totalBytes = categories.reduce((n, c) => n + c.images.reduce((m, i) => m + (i.size || 0), 0), 0);
const licenceCount = new Map();
for (const c of categories) for (const im of c.images) {
  const l = (im.license || 'unknown').replace(/\s+/g, ' ');
  licenceCount.set(l, (licenceCount.get(l) ?? 0) + 1);
}

const tilt = (i) => ((((i * 53) % 9) - 4) * 0.4).toFixed(2);

function card(c, im, i, group = '') {
  const cap = [];
  if (group) cap.push(`<span class="grp">${esc(group)}</span>`);
  cap.push(`<strong>${esc(im.title)}</strong>`);
  if (im.description) cap.push(`<span class="desc">${inlineMd(im.description, (u) => u)}</span>`);
  const credit = [];
  if (im.author) credit.push(esc(im.author));
  if (im.license) credit.push(im.licenseUrl ? `<a href="${esc(safeUrl(im.licenseUrl))}" target="_blank" rel="noopener">${esc(im.license)}</a>` : esc(im.license));
  if (im.sourcePage && safeUrl(im.sourcePage)) credit.push(`<a href="${esc(safeUrl(im.sourcePage))}" target="_blank" rel="noopener">source ↗</a>`);
  if (credit.length) cap.push(`<span class="credit">${credit.join(' · ')}</span>`);
  const tags = im.tags?.length ? `<span class="tags">${im.tags.map((t) => `<i>${esc(t)}</i>`).join(' ')}</span>` : '';
  const flag = im.listed ? '' : '<span class="flag" title="This file has no manifest entry">not in manifest</span>';
  const search = [im.title, im.description, im.author, im.license, im.file, c.title, ...(im.tags ?? [])].join(' ').toLowerCase();
  return `<figure class="ref" style="--r:${tilt(i)}deg" data-search="${esc(search)}">
  ${i % 4 === 0 ? '<span class="tape" aria-hidden="true"></span>' : ''}${flag}
  <a class="img" href="${im.href}" data-full="${im.href}" data-title="${esc(im.title)}" data-cat="${esc(c.slug)}"><img src="${im.thumbHref ?? im.href}" alt="${esc(im.title)}" loading="lazy" decoding="async"${im.thumbHref ? ' data-fallback' : ''}></a>
  <figcaption>${cap.join('')}${tags}<span class="file">${esc(im.file)} · ${fmtBytes(im.size || 0)}</span></figcaption>
</figure>`;
}

/** Groups a category's images by manifest subtopic (else by the file-name prefix before "__"). */
function groupOf(im) {
  // "burned-books" -> "Burned books" (manifest subtopics that are already prose are kept)
  const g = im.subtopic || (im.file.includes('__') ? im.file.split('__')[0] : '');
  if (!g || /\s/.test(g)) return g;
  const t = g.replace(/[-_]+/g, ' ').trim();
  return t ? t[0].toUpperCase() + t.slice(1) : g;
}

function groups(c) {
  const map = new Map();
  for (const im of c.images) {
    const g = groupOf(im);
    if (!map.has(g)) map.set(g, []);
    map.get(g).push(im);
  }
  // Headings only when groups are meaningful (not a heading per photo); otherwise one grid, sorted, with tags.
  if (map.size <= 1 || map.size > 14 || c.images.length / map.size < 2.5) {
    const sorted = [...map.values()].flat();
    return `<div class="grid">${sorted.map((im, i) => card(c, im, i, map.size > 1 ? groupOf(im) : '')).join('\n')}</div>`;
  }
  let n = 0;
  return [...map.entries()]
    .map(
      ([g, ims]) =>
        `<div class="group" data-group><h3 class="sub">${esc(g || 'Other')} <span class="count">${ims.length}</span></h3><div class="grid">${ims.map((im) => card(c, im, n++)).join('\n')}</div></div>`,
    )
    .join('\n');
}

const nav = categories
  .map((c, i) => `<a class="tab" href="#${esc(c.slug)}" style="--r:${tilt(i + 3)}deg">${esc(c.title)} <b>${c.images.length}</b></a>`)
  .join('\n');

const sections = categories
  .map((c) => {
    const notesHtml = c.notes.trim() ? md(c.notes, (u) => (/^(https?:|\/|#)/.test(u) ? u : `${hrefTo(join(ROOT, c.dir))}/${u.replace(/^\.\//, '')}`)) : '';
    return `<section class="cat" id="${esc(c.slug)}">
  <header class="cat-head"><h2>${esc(c.longTitle || c.title)}</h2><span class="count">${c.images.length} photo${c.images.length === 1 ? '' : 's'} · <code>references\\${esc(c.dir)}\\</code></span></header>
  ${c.problems.length ? `<div class="note warn"><b>Review notes</b><ul>${c.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul></div>` : ''}
  ${notesHtml ? `<details class="notes"${c.images.length === 0 ? ' open' : ''}><summary>Research notes (NOTES.md)</summary><div class="md">${notesHtml}</div></details>` : ''}
  ${c.images.length ? groups(c) : '<p class="empty">No photos in this category yet.</p>'}
</section>`;
  })
  .join('\n');

const researchHtml = research.length
  ? `<section class="cat" id="research"><header class="cat-head"><h2>Research write-ups</h2><span class="count">${research.length} document(s) · <code>references\\research\\</code></span></header>
${research.map((r) => `<details class="notes"><summary>${esc(r.title)} <a href="${r.href}">(${esc(r.file)})</a></summary><div class="md">${md(r.md)}</div></details>`).join('\n')}</section>`
  : '';

const licTable = [...licenceCount.entries()]
  .sort((a, b) => b[1] - a[1])
  .map(([l, n]) => `<span class="lic">${esc(l)} <b>${n}</b></span>`)
  .join(' ');

const built = new Date();
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cut &amp; Paste Christmas — reference photos</title>
<style>
:root { --desk:#5a4a3c; --paper:#fbf8f0; --ink:#2b2119; --soft:#6b5a48; --accent:#b3202a; --green:#1f6b3a; --note:#fff6a8; }
* { box-sizing: border-box; }
body { margin:0; background:var(--desk); color:var(--ink); font: 15px/1.4 "Segoe Print","Comic Sans MS","Segoe UI",sans-serif;
  background-image: radial-gradient(rgba(255,255,255,.04) 1px, transparent 1px); background-size: 5px 5px; }
a { color: var(--accent); }
.top { position: sticky; top:0; z-index:10; background:#e9dcc3; box-shadow:0 3px 10px rgba(0,0,0,.35); padding:10px 18px 8px; }
.title { display:flex; flex-wrap:wrap; gap:3px; margin:0 0 6px; font: 30px "Segoe Print","Comic Sans MS",cursive; }
.title span { display:inline-block; padding:0 5px; background:var(--paper); box-shadow:0 1px 3px rgba(0,0,0,.35); }
.title span:nth-child(3n) { background:#b3202a; color:#fff; } .title span:nth-child(4n) { background:#1f6b3a; color:#fff; } .title span:nth-child(5n) { background:#111; color:#fff; }
.title span:nth-child(odd) { transform: rotate(-3deg); } .title span:nth-child(even) { transform: rotate(2.5deg) translateY(2px); }
.title .sp { background:none; box-shadow:none; width:.4em; }
.meta { color: var(--soft); font-size: 14px; }
.tabs { display:flex; flex-wrap:wrap; gap:6px 8px; margin-top:8px; align-items:center; }
.tab { text-decoration:none; color:var(--ink); background:var(--paper); padding:3px 10px; transform: rotate(var(--r)); box-shadow:0 1px 2px rgba(0,0,0,.25), 0 3px 6px rgba(0,0,0,.15);
  clip-path: polygon(0 4%, 3% 0, 97% 5%, 100% 0, 99% 96%, 100% 100%, 2% 97%, 0 100%); }
.tab:hover { background:#fff; } .tab b { font-family: Consolas, monospace; font-size:12px; color:var(--soft); }
#q { font: inherit; padding: 3px 8px; border:1px solid rgba(0,0,0,.25); background:#fffdf7; min-width: 220px; }
main { padding: 10px 22px 60px; }
.intro { background: var(--note); padding: 10px 16px; margin: 14px 0 6px; max-width: 1100px; transform: rotate(-.3deg); box-shadow: 0 2px 8px rgba(0,0,0,.3); }
.intro .lic { display:inline-block; background:rgba(0,0,0,.06); padding:0 6px; margin:2px; } .intro .lic b { font-family:Consolas,monospace; font-size:12px; }
.cat { margin: 26px 0; scroll-margin-top: calc(var(--top-h, 170px) + 10px); }
.cat-head { display:flex; align-items:baseline; gap:14px; flex-wrap:wrap; background:#e9dcc3; padding:6px 14px; box-shadow:0 2px 6px rgba(0,0,0,.3);
  clip-path: polygon(0 0, 100% 3%, 99.5% 100%, 0.4% 96%); }
.cat-head h2 { margin:0; font: 26px "Segoe Print","Comic Sans MS",cursive; }
.count { color: var(--soft); font-size: 14px; } code { font-family: Consolas, monospace; font-size: 12.5px; }
.note { background: var(--note); padding: 6px 14px; margin: 10px 0; box-shadow: 0 2px 6px rgba(0,0,0,.25); max-width: 1100px; }
.note ul { margin: 2px 0; padding-left: 20px; }
.notes { background: var(--paper); margin: 10px 0; padding: 6px 16px; box-shadow: 0 2px 6px rgba(0,0,0,.25); max-width: 1100px; }
.notes summary { cursor: pointer; font-weight: bold; padding: 4px 0; }
.md { font-family: "Segoe UI", sans-serif; font-size: 15px; line-height: 1.5; padding-bottom: 8px; }
.md table { border-collapse: collapse; margin: 8px 0; font-size: 13.5px; } .md th, .md td { border:1px solid rgba(0,0,0,.2); padding:3px 7px; vertical-align: top; text-align:left; }
.md pre { background: rgba(0,0,0,.06); padding: 8px; overflow-x: auto; } .md img { max-width: 100%; }
.md blockquote { margin: 6px 0; padding: 2px 12px; border-left: 4px solid rgba(0,0,0,.2); color: var(--soft); }
.grid { columns: 260px; column-gap: 24px; padding-top: 16px; }
.ref { break-inside: avoid; display:inline-block; width:100%; margin: 0 0 24px; padding: 8px 8px 7px; background: var(--paper); position: relative;
  transform: rotate(var(--r)); box-shadow: 0 1px 1px rgba(0,0,0,.22), 0 6px 14px rgba(0,0,0,.35); transition: transform .15s; }
.ref:hover { transform: rotate(0) scale(1.02); z-index: 2; }
.ref .img { display:block; background:#ddd5c4; cursor: zoom-in; } .ref img { display:block; width:100%; height:auto; min-height: 40px; }
.ref figcaption { font-family: "Segoe UI", sans-serif; font-size: 13.5px; padding-top: 6px; display:flex; flex-direction:column; gap:2px; }
.ref strong { font-size: 15px; } .desc { color: #4d4033; } .credit { color: var(--soft); font-size: 12.5px; } .file { color: #998a78; font-size: 11.5px; font-family: Consolas, monospace; word-break: break-all; }
.tags i { display:inline-block; font-style:normal; font-size: 11.5px; background: rgba(0,0,0,.07); padding: 0 5px; margin: 1px 2px 0 0; }
.flag { position:absolute; top:4px; left:4px; z-index:3; background:#c98a12; color:#fff; font: 11.5px "Segoe UI",sans-serif; padding:0 5px; transform: rotate(-3deg); }
.tape { position:absolute; z-index:3; top:-9px; left:50%; width:60px; height:18px; transform: translateX(-50%) rotate(-3deg); background: rgba(238,228,196,.8); box-shadow:0 1px 2px rgba(0,0,0,.2);
  clip-path: polygon(0 10%, 5% 0, 9% 14%, 13% 2%, 87% 0, 91% 12%, 96% 1%, 100% 9%, 97% 30%, 100% 52%, 96% 74%, 100% 92%, 94% 100%, 89% 88%, 84% 100%, 14% 100%, 9% 90%, 4% 100%, 0 90%, 3% 68%, 0 47%, 4% 27%); }
.empty { color: #e9dcc3; }
.sub { display: inline-block; margin: 18px 0 0; padding: 2px 12px; font: 18px "Segoe Print","Comic Sans MS",cursive; background: var(--note); transform: rotate(-.8deg); box-shadow: 0 2px 5px rgba(0,0,0,.3); }
.sub .count { font: 12px Consolas, monospace; }
.grp { align-self: flex-start; font-size: 11.5px; text-transform: uppercase; letter-spacing: .04em; color: #fff; background: var(--green); padding: 0 6px; }
.intro { font-family: "Segoe UI", sans-serif; }
.hidden { display: none !important; }
#lb { position: fixed; inset: 0; z-index: 50; background: rgba(12,9,6,.9); display: none; align-items: center; justify-content: center; flex-direction: column; padding: 16px 70px; }
#lb.open { display: flex; }
#lb .photo { background: var(--paper); padding: 10px 10px 12px; box-shadow: 0 20px 50px rgba(0,0,0,.6); max-width: 100%; }
#lb img { display:block; max-width: calc(100vw - 180px); max-height: calc(100vh - 170px); object-fit: contain; margin: 0 auto; }
#lb .cap { font-family: "Segoe UI", sans-serif; padding-top: 8px; max-width: min(900px, calc(100vw - 180px)); }
#lb .nav { position: absolute; top: 50%; transform: translateY(-50%); width: 52px; height: 52px; border-radius: 50%; border: none; font-size: 28px; cursor: pointer; background: var(--paper); }
#lb .prev { left: 10px; } #lb .next { right: 10px; } #lb .x { position:absolute; top: 8px; right: 16px; background:none; border:none; color:#fff; font-size: 34px; cursor:pointer; }
#lb .count { color: #ddd; margin-top: 8px; }
</style>
</head>
<body>
<div class="top">
  <h1 class="title" aria-label="Reference photos">${[...'Reference photos'].map((ch) => (ch === ' ' ? '<span class="sp"></span>' : `<span>${esc(ch)}</span>`)).join('')}</h1>
  <div class="meta">Cut &amp; Paste Christmas · ${categories.length} categories · ${totalImages} photos (${fmtBytes(totalBytes)}) · built ${esc(built.toLocaleString('en-GB'))} by <code>scripts/build-reference-gallery.mjs</code> — re-run it after adding photos.</div>
  <div class="tabs">${nav}${research.length ? `<a class="tab" href="#research" style="--r:1deg">Research write-ups <b>${research.length}</b></a>` : ''}
    <input id="q" type="search" placeholder="Filter photos (title, author, licence…)" aria-label="Filter photos"></div>
</div>
<main>
  <div class="intro">
    <b>What is this?</b> Real-world photos collected as visual references for the paper simulation (cut, torn and burned edges, folds, glue, tape, paper types, print, collage styles).
    Click a photo to enlarge it (← → to browse). Every photo keeps its author, licence and source link — please check licences before reusing a photo outside this project.
    The originals are in <code>${esc(ROOT)}\\&lt;category&gt;\\</code> (with <code>manifest.json</code> and <code>NOTES.md</code>); the grid shows small previews from <code>references\\_thumbs\\</code> (generated, safe to delete).
    ${licenceCount.size ? `<div style="margin-top:4px">Licences: ${licTable}</div>` : ''}
    ${warnings.length ? `<div style="margin-top:4px;color:#8a1c1c">Build warnings: ${warnings.map(esc).join(' · ')}</div>` : ''}
    ${topNotes.trim() ? `<details style="margin-top:6px"><summary>references/NOTES.md</summary><div class="md">${md(topNotes)}</div></details>` : ''}
  </div>
  ${sections}
  ${researchHtml}
</main>
<div id="lb" role="dialog" aria-modal="true">
  <button class="x" aria-label="Close">×</button>
  <button class="nav prev" aria-label="Previous">‹</button>
  <div class="photo"><img alt=""><div class="cap"></div></div>
  <div class="count"></div>
  <button class="nav next" aria-label="Next">›</button>
</div>
<script>
(() => {
  const lb = document.getElementById('lb'), img = lb.querySelector('img'), cap = lb.querySelector('.cap'), cnt = lb.querySelector('.count');
  let list = [], idx = 0;
  const visible = () => [...document.querySelectorAll('.ref:not(.hidden) a.img')];
  function show(i) {
    idx = Math.max(0, Math.min(list.length - 1, i));
    const a = list[idx];
    img.src = a.dataset.full; img.alt = a.dataset.title || '';
    cap.innerHTML = a.parentElement.querySelector('figcaption').innerHTML;
    cnt.textContent = (idx + 1) + ' / ' + list.length;
    lb.querySelector('.prev').disabled = idx === 0; lb.querySelector('.next').disabled = idx === list.length - 1;
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a.img');
    if (a && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); list = visible(); lb.classList.add('open'); show(list.indexOf(a)); }
  });
  lb.addEventListener('click', (e) => {
    if (e.target === lb || e.target.classList.contains('x')) lb.classList.remove('open');
    else if (e.target.classList.contains('prev')) show(idx - 1);
    else if (e.target.classList.contains('next')) show(idx + 1);
  });
  document.addEventListener('keydown', (e) => {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') lb.classList.remove('open');
    if (e.key === 'ArrowLeft') show(idx - 1);
    if (e.key === 'ArrowRight') show(idx + 1);
  });
  // category links land below the sticky header, whatever its height (tabs wrap on narrow windows)
  const top = document.querySelector('.top');
  const setTopH = () => document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px');
  setTopH();
  addEventListener('resize', setTopH);
  // a missing thumbnail falls back to the full photo
  document.addEventListener('error', (e) => {
    const t = e.target;
    if (t && t.tagName === 'IMG' && t.hasAttribute('data-fallback')) { t.removeAttribute('data-fallback'); t.src = t.parentElement.dataset.full; }
  }, true);
  const q = document.getElementById('q');
  q.addEventListener('input', () => {
    const t = q.value.trim().toLowerCase();
    document.querySelectorAll('.ref').forEach((f) => f.classList.toggle('hidden', !!t && !f.dataset.search.includes(t)));
    document.querySelectorAll('.group').forEach((g) => g.classList.toggle('hidden', !g.querySelector('.ref:not(.hidden)')));
    document.querySelectorAll('.cat').forEach((c) => c.classList.toggle('hidden', !!t && c.id !== 'research' && !c.querySelector('.ref:not(.hidden)')));
  });
})();
</script>
</body>
</html>
`;

writeFileSync(OUT, html, 'utf8');
console.log(`wrote ${OUT}`);
console.log(`  ${categories.length} categories, ${totalImages} images, ${research.length} research docs`);
console.log(
  thumbStats.skipped
    ? `  thumbnails skipped: ${thumbStats.skipped}`
    : `  thumbnails in ${THUMB_DIR}: ${thumbStats.made} made, ${thumbStats.kept} up to date, ${thumbStats.removed} removed${thumbStats.failed ? `, ${thumbStats.failed} failed` : ''}`,
);
for (const c of categories) console.log(`  ${c.slug.padEnd(28)} ${String(c.images.length).padStart(4)} images${c.hasManifest ? '' : '  (no manifest)'}${c.problems.length ? `  ${c.problems.length} note(s)` : ''}`);
if (warnings.length) console.log('warnings:\n  ' + warnings.join('\n  '));
