/**
 * One line in the log per start: when each drawing program was ready. It does not say whether the browser had kept them from an earlier
 * start: a kept one comes late too when the graphics process is busy. (It once said so, from the time alone, and was wrong about it.)
 * tests/perf/programs.mjs sees it in the browser's own trace.
 */
export function programsLine(times: Readonly<Record<string, number>> | undefined): string | null {
  const all = Object.entries(times ?? {}).filter(([n]) => n.startsWith('render-')).sort((a, b) => b[1] - a[1]);
  if (!all.length) return null;
  return `Drawing programs ready, ms after the start (kept by the browser or made now: not known): ${all.map(([n, ms]) => `${n.slice(7)} ${Math.round(ms)}`).join(', ')}${times!.glue === undefined ? '' : `; glue and tape ${Math.round(times!.glue)}`}`;
}
