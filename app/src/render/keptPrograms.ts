/**
 * One line in the log per start: how long the largest drawing program took, and whether the browser had kept it from an earlier
 * start (glkit.ts, parallel()). From those lines we learn on every computer whether the keeping works there.
 */

/** Made anew the large program takes seconds (7 to 12 s on the fast computer); kept it is there in about 0.1 s. */
const KEPT_UNDER_MS = 1000;

export function keptLine(times: Readonly<Record<string, number>> | undefined): string | null {
  let name = '';
  for (const n in times) if (n.startsWith('render-') && (!name || times[n] > times[name])) name = n;
  if (!name) return null;
  const ms = Math.round(times![name]);
  return `The slowest drawing program (${name}) was ready after ${ms} ms: ${ms < KEPT_UNDER_MS ? 'kept from an earlier start' : 'made at this start'}`;
}
