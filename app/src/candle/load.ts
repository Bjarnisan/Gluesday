/** The candle's drawing code is loaded when a card first needs it, so the app starts no slower. */
type PassModule = typeof import('./pass');

let mod: PassModule | null = null;
let loading: Promise<void> | null = null;

export const candleCode = (): PassModule | null => mod;
export function loadCandle(): Promise<void> {
  return (loading ??= import('./pass').then(
    (m) => void (mod = m),
    (e) => {
      loading = null; // (offline for a moment: the next edit tries again)
      console.error('the candle could not be loaded', e);
    },
  ));
}
