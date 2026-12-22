/** EXPERIMENT (paper cat): cat.html, driven by a script: stills, the film, the pictures. */
import '../fonts/loadFonts';
import { film, frameAt, levels, nap, stills } from './film';

const url = (b: Blob): Promise<string> =>
  new Promise((res) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.readAsDataURL(b);
  });
const png = async (c: OffscreenCanvas): Promise<string> => url(await c.convertToBlob({ type: 'image/png' }));

const api = {
  stills: async (s: number[]) => png(await stills(s)),
  frame: async (s: number) => png(await frameAt(s)),
  levels: async () => png(await levels()),
  nap: async () => png(await nap()),
  film: async () => url(new Blob([(await film()) as BlobPart], { type: 'video/webm' })),
};
(window as unknown as { __cat: typeof api }).__cat = api;
