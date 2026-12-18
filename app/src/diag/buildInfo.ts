/**
 * Build id from the Vite define `__GLUESDAY_BUILD__` (vite.config.ts): version, build time and the
 * short git hash when git was available. 'unknown' when the define is missing (vitest, node).
 */
export interface BuildInfo {
  version: string;
  time: string;
  git: string;
}

export function buildInfo(): BuildInfo {
  try {
    if (typeof __GLUESDAY_BUILD__ !== 'undefined' && __GLUESDAY_BUILD__ && typeof __GLUESDAY_BUILD__ === 'object') {
      const b = __GLUESDAY_BUILD__;
      return { version: String(b.version || 'unknown'), time: String(b.time || 'unknown'), git: String(b.git || 'unknown') };
    }
  } catch {
    /* not defined */
  }
  return { version: 'unknown', time: 'unknown', git: 'unknown' };
}

/** "0.1.0+abc1234 (2026-12-18 21:40)" */
export function buildId(b: BuildInfo = buildInfo()): string {
  const git = b.git && b.git !== 'unknown' ? `+${b.git}` : '';
  const time = b.time && b.time !== 'unknown' ? ` (${b.time})` : '';
  return `${b.version}${git}${time}`;
}

/** "Edge 143", "Chrome 143", "Firefox 140" from a user agent string. */
export function browserName(ua: string): string {
  const m = /\bEdg(?:e|A|iOS)?\/(\d+)/.exec(ua) ?? null;
  if (m) return `Edge ${m[1]}`;
  const o = /\bOPR\/(\d+)/.exec(ua);
  if (o) return `Opera ${o[1]}`;
  const f = /\bFirefox\/(\d+)/.exec(ua);
  if (f) return `Firefox ${f[1]}`;
  const c = /\b(?:Chrome|CriOS|HeadlessChrome)\/(\d+)/.exec(ua);
  if (c) return `${/HeadlessChrome/.test(ua) ? 'Headless Chrome' : 'Chrome'} ${c[1]}`;
  const s = /\bVersion\/(\d+).*Safari\//.exec(ua);
  if (s) return `Safari ${s[1]}`;
  return 'unknown browser';
}
