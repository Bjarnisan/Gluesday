/**
 * Tiny, safe Markdown renderer for research NOTES.md (headings, paragraphs, lists, quotes, code,
 * tables, rules, links, images, bold/italic/code). Produces React elements — never raw HTML.
 */
import React from 'react';

type Node = React.ReactNode;

const SAFE_URL = /^(https?:|mailto:|\/|\.{0,2}\/|#|[\w-]+\.(png|jpe?g|webp|gif|md)$)/i;

function safeUrl(u: string): string | null {
  const t = u.trim().replace(/^<|>$/g, '');
  if (/^\s*(javascript|data|vbscript):/i.test(t)) return null;
  return SAFE_URL.test(t) || !/^[a-z]+:/i.test(t) ? t : null;
}

/** Inline markdown -> nodes. `resolve` maps relative image/link paths. */
export function inline(text: string, resolve: (u: string) => string, keyBase = 'i'): Node[] {
  const out: Node[] = [];
  let i = 0;
  let buf = '';
  let k = 0;
  const flush = () => {
    if (buf) out.push(buf);
    buf = '';
  };
  const key = () => `${keyBase}-${k++}`;
  while (i < text.length) {
    const rest = text.slice(i);
    let m: RegExpMatchArray | null;
    if (rest[0] === '\\' && rest.length > 1 && /[\\`*_{}[\]()#+\-.!|>~]/.test(rest[1])) {
      buf += rest[1];
      i += 2;
      continue;
    }
    if ((m = rest.match(/^`([^`]+)`/))) {
      flush();
      out.push(<code key={key()}>{m[1]}</code>);
      i += m[0].length;
      continue;
    }
    if ((m = rest.match(/^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/))) {
      flush();
      const u = safeUrl(m[2]);
      if (u) out.push(<img key={key()} src={resolve(u)} alt={m[1]} loading="lazy" />);
      i += m[0].length;
      continue;
    }
    if ((m = rest.match(/^\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/))) {
      flush();
      const u = safeUrl(m[2]);
      const kids = inline(m[1], resolve, key());
      out.push(
        u ? (
          <a key={key()} href={/^https?:/i.test(u) ? u : resolve(u)} target="_blank" rel="noopener noreferrer">
            {kids}
          </a>
        ) : (
          <span key={key()}>{kids}</span>
        ),
      );
      i += m[0].length;
      continue;
    }
    if ((m = rest.match(/^<(https?:\/\/[^>\s]+)>/)) || (m = rest.match(/^(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/))) {
      flush();
      out.push(
        <a key={key()} href={m[1]} target="_blank" rel="noopener noreferrer">
          {m[1].replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}
        </a>,
      );
      i += m[0].length;
      continue;
    }
    if ((m = rest.match(/^(\*\*|__)(?=\S)([\s\S]*?\S)\1/))) {
      flush();
      out.push(<strong key={key()}>{inline(m[2], resolve, key())}</strong>);
      i += m[0].length;
      continue;
    }
    if ((m = rest.match(/^(\*|_)(?=\S)([\s\S]*?\S)\1(?![\w*])/)) && !(rest[0] === '_' && /\w/.test(text[i - 1] ?? ''))) {
      flush();
      out.push(<em key={key()}>{inline(m[2], resolve, key())}</em>);
      i += m[0].length;
      continue;
    }
    if ((m = rest.match(/^~~(?=\S)([\s\S]*?\S)~~/))) {
      flush();
      out.push(<del key={key()}>{inline(m[1], resolve, key())}</del>);
      i += m[0].length;
      continue;
    }
    buf += rest[0];
    i += 1;
  }
  flush();
  return out;
}

function splitRow(line: string): string[] {
  let t = line.trim();
  if (t.startsWith('|')) t = t.slice(1);
  if (t.endsWith('|')) t = t.slice(0, -1);
  return t.split(/(?<!\\)\|/).map((c) => c.trim());
}

/** Block-level markdown -> nodes. */
export function renderMarkdown(md: string, resolve: (u: string) => string = (u) => u): Node[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const out: Node[] = [];
  let i = 0;
  let k = 0;
  const key = () => `b${k++}`;
  const isBlockStart = (l: string) => /^(#{1,6}\s|```|~~~|>\s?|\s*([-*+]|\d+[.)])\s+|\s*(-{3,}|\*{3,}|_{3,})\s*$)/.test(l) || /^\s*\|.*\|\s*$/.test(l);
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) {
      const level = Math.min(4, m[1].length);
      const Tag = `h${level}` as 'h1';
      out.push(<Tag key={key()}>{inline(m[2], resolve, key())}</Tag>);
      i++;
      continue;
    }
    if ((m = line.match(/^(```|~~~)/))) {
      const fence = m[1];
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith(fence)) body.push(lines[i++]);
      i++;
      out.push(
        <pre key={key()}>
          <code>{body.join('\n')}</code>
        </pre>,
      );
      continue;
    }
    if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push(<hr key={key()} />);
      i++;
      continue;
    }
    if (/^>\s?/.test(line)) {
      const body: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) body.push(lines[i++].replace(/^>\s?/, ''));
      out.push(<blockquote key={key()}>{renderMarkdown(body.join('\n'), resolve)}</blockquote>);
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const head = splitRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|?\s*$/.test(lines[i]) && lines[i].includes('|')) rows.push(splitRow(lines[i++]));
      out.push(
        <table key={key()}>
          <thead>
            <tr>
              {head.map((h, j) => (
                <th key={j}>{inline(h, resolve, `th${j}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri}>
                {r.map((c, j) => (
                  <td key={j}>{inline(c, resolve, `td${ri}-${j}`)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }
    if ((m = line.match(/^(\s*)([-*+]|\d+[.)])\s+/))) {
      const ordered = /\d/.test(m[2]);
      const items: string[][] = [];
      const baseIndent = m[1].length;
      while (i < lines.length) {
        const l = lines[i];
        const im = l.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (im && im[1].length <= baseIndent + 1 && /\d/.test(im[2]) === ordered) {
          items.push([im[3]]);
          i++;
        } else if (items.length && l.trim() && (/^\s{2,}/.test(l) || (!isBlockStart(l) && !/^\s*$/.test(lines[i - 1] ?? '')))) {
          items[items.length - 1].push(l.replace(/^\s{2,4}/, ''));
          i++;
        } else if (items.length && !l.trim() && /^\s{2,}\S/.test(lines[i + 1] ?? '')) {
          items[items.length - 1].push('');
          i++;
        } else break;
      }
      const ListTag = ordered ? 'ol' : 'ul';
      out.push(
        <ListTag key={key()}>
          {items.map((it, j) => {
            const [first, ...more] = it;
            const nested = more.join('\n');
            return (
              <li key={j}>
                {inline(first.replace(/^\[( |x)\]\s+/i, (_, x) => (x.trim() ? '☑ ' : '☐ ')), resolve, `li${j}`)}
                {nested.trim() && renderMarkdown(nested, resolve)}
              </li>
            );
          })}
        </ListTag>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !(para.length && isBlockStart(lines[i]))) para.push(lines[i++]);
    out.push(<p key={key()}>{inline(para.join(' '), resolve, key())}</p>);
  }
  return out;
}

export function Markdown(props: { source: string; resolve?: (u: string) => string; className?: string; collapsed?: boolean }) {
  return <div className={`pp-notes ${props.className ?? ''} ${props.collapsed ? 'is-collapsed' : ''}`}>{renderMarkdown(props.source, props.resolve)}</div>;
}
