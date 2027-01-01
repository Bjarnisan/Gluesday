/**
 * "Send error report": the text of a report, and the address that opens it as a filled-in issue on Gluesday's GitHub page.
 *
 * Nothing is sent from here. GitHub shows the filled-in report, and the user presses Create there. The page is public, so
 * scrub() takes out what could say who or where the user is: names in “…” (cards and files), the names of the cards this
 * browser knows, folders of the user, e-mail addresses. The user reads the whole text before it opens.
 */
import type { LogRecord } from './logSource';

export const ISSUES_URL = 'https://github.com/Bjarnisan/Gluesday/issues/new';
/** GitHub answers "too long" at about 8,000 characters, and signing in first wraps the address once more. */
export const MAX_URL = 5600;
/** The lines before an error that go along, and the most lines in all. */
const LINES = 25;
const MAX_ERRORS = 6;
const MAX_LINE = 400;
const MAX_STACK = 8;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Takes names, folders and addresses of the user out of a text. `names`: card names that may stand without quotes. */
export function scrub(text: string, names: readonly string[] = []): string {
  let t = text
    .replace(/“[^”\n]*”/g, '“…”')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '(e-mail)')
    .replace(/file:\/\/\/?[^\s"'<>|)]*/gi, '(file)')
    // C:\Users\Name\Any folder\file.py -> …\file.py (also with / or doubled \ as in JSON); a drive letter is not the s of https:
    .replace(/(?<![A-Za-z])[A-Za-z]:[\\/](?:[^\\/:*?"<>|\r\n]*[\\/])+/g, '…\\')
    .replace(/\\\\[\w.$-]+\\(?:[^\\/:*?"<>|\r\n]*\\)*/g, '…\\')
    .replace(/[^\s"'“”\\/]+\.(?:gluesday|xmascard)\b/gi, '(card).gluesday');
  for (const n of [...new Set(names.map((s) => s.trim()))].sort((a, b) => b.length - a.length)) {
    // (a name of one or two letters would tear up every word)
    if (n.length > 2) t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(n)}(?![\\p{L}\\p{N}])`, 'giu'), '(card)');
  }
  return t;
}

const isError = (r: LogRecord) => r.level === 'ERROR' || r.level === 'CRITICAL';
const cut = (s: string) => (s.length > MAX_LINE ? `${s.slice(0, MAX_LINE)}…` : s);

export interface ReportInput {
  /** The user's own words: they go along as written. */
  what: string;
  build: string;
  browser: string;
  /** Said when the browser rounds otherwise than those the cards were made in (rounding.ts). */
  rounding?: string | null;
  /** The error that brought the report up, if there is one (crash screen). */
  error?: string | null;
  stack?: string | null;
  records: readonly LogRecord[];
  /** Card names to take out. */
  names?: readonly string[];
}

/** What goes along with the user's words: the errors with their stacks, then the last lines of the log. Scrubbed. */
export function reportDetails(d: Omit<ReportInput, 'what'>): string {
  const errors = d.records.filter(isError).slice(-MAX_ERRORS);
  const block = (r: LogRecord) => [cut(r.head), ...r.rest.slice(0, MAX_STACK).map(cut)].join('\n');
  const out = [`Gluesday ${d.build}`, `Browser: ${d.browser}`, ...(d.rounding ? [d.rounding] : [])];
  if (d.error) out.push('', `Error: ${cut(d.error)}`, ...(d.stack ?? '').split(/\r?\n/).filter((l) => l.trim()).slice(0, MAX_STACK + 4).map(cut));
  if (errors.length) out.push('', 'Errors:', ...errors.map(block));
  const last = d.records.filter((r) => r.level !== 'DEBUG' && r.level !== 'HEADER' && !isError(r)).slice(-LINES);
  if (last.length) out.push('', 'Before that:', ...last.map((r) => cut(r.head)));
  return scrub(out.join('\n'), d.names);
}

/** A short title: the user's first line, else the error. */
export function reportTitle(what: string, details: string): string {
  const first = what.trim().split(/\r?\n/)[0] ?? '';
  const error = /^Error: (.+)$/m.exec(details)?.[1] ?? '';
  const t = first || error || 'Error report';
  return t.length > 80 ? `${t.slice(0, 79)}…` : t;
}

const body = (what: string, details: string) => `${what.trim() || '(nothing written)'}\n\n\`\`\`\n${details.replace(/```/g, "'''")}\n\`\`\`\n`;
const address = (title: string, text: string) => `${ISSUES_URL}?${new URLSearchParams({ title, body: text })}`;

/** The filled-in report on GitHub. Too much for an address: lines go from the end (the log's last lines), never the user's words first. */
export function reportUrl(what: string, details: string): string {
  const title = reportTitle(what, details);
  const lines = details.split('\n');
  let words = what;
  let url = address(title, body(words, details));
  while (url.length > MAX_URL && lines.length > 3) {
    lines.splice(-Math.max(1, Math.ceil(lines.length / 12)));
    url = address(title, body(words, `${lines.join('\n')}\n(shortened)`));
  }
  while (url.length > MAX_URL && words.length > 40) {
    // (Array.from: never half an emoji)
    words = `${Array.from(words).slice(0, Math.floor(Array.from(words).length * 0.85)).join('')}…`;
    url = address(title, body(words, `${lines.join('\n')}\n(shortened)`));
  }
  return url;
}

/** The same report as a text file, for someone without a GitHub account. */
export const reportText = (what: string, details: string): string => `${what.trim() || '(nothing written)'}\n\n${details}\n`;
