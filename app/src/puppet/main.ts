/** EXPERIMENT (puppet): puppet.html. scripts/puppet.mjs calls window.makePuppet. */
import '../fonts/loadFonts';
import { makePuppet, type PuppetResult } from './puppet';
import { check } from './check';

const b64 = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

declare global {
  interface Window {
    makePuppet: (o: Parameters<typeof makePuppet>[0]) => Promise<Omit<PuppetResult, 'webm' | 'wav'> & { webm: string; wav: string }>;
    checkPuppet: typeof check;
  }
}
window.makePuppet = async (o) => {
  const r = await makePuppet({ ...o, log: (s) => console.log(s) });
  return { ...r, webm: b64(r.webm), wav: b64(r.wav) };
};
window.checkPuppet = check;
