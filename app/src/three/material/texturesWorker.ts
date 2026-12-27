/** Works out the shared detail textures off the page (textures.ts warmPaperTextures). Started, answers once, is ended. */
import { paperData } from './textures';

const d = paperData();
(self as unknown as { postMessage(m: unknown, t: ArrayBuffer[]): void }).postMessage(d, [d.fibre.buffer, d.tooth.buffer, d.form.buffer, d.crumple.buffer]);
