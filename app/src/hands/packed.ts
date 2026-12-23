/**
 * The hands for a page that a receiver opens: pictures of the maker's own card hands, packed into the file. The page has no settings, so the
 * maker's choice goes with it: with View > Show hands off, nothing is packed and nothing is loaded.
 */
import type { Project } from '../model/types';
import type { CutHand } from './cut';
import { SIDE, type PoseId } from './shape';
import type { PackedHand, PackedHands } from './received';
import { useHands } from './settings';
import { whose } from './who';

/** Pixels per mm in the file: a hand on a phone or a screen is never larger. */
const FILE_PX = 2.5;

async function address(h: CutHand, px: number): Promise<string> {
  // (without the strip of edge colour at the side)
  const c = new OffscreenCanvas(Math.round(2 * SIDE * FILE_PX), Math.round((h.picture.height * FILE_PX) / px)), g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(h.picture, 0, 0, 2 * SIDE * px, h.picture.height, 0, 0, c.width, c.height);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.82 })).arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  // (a browser that cannot write WebP gives a PNG)
  return `data:image/${bytes[0] === 0x89 ? 'png' : 'webp'};base64,${btoa(s)}`;
}

export async function packHands(project: Project, pose: PoseId): Promise<PackedHands | undefined> {
  if (!useHands.getState().on) return undefined;
  const { handsOf, PX } = await import('./cut');
  const who = whose(project);
  const one = async (left: boolean): Promise<PackedHand> => {
    const all = handsOf(pose, left, project, who.skill, who.card);
    return { under: await address(all.find((h) => !h.over)!, PX), over: await address(all.find((h) => h.over)!, PX) };
  };
  return { left: who.left, pose, lead: await one(who.left), other: await one(!who.left) };
}

/** Every picture in it, for a page that lets nothing but pictures in. */
export const packedPictures = (h: PackedHands | undefined): string[] => (h ? [h.lead.under, h.lead.over, h.other.under, h.other.over] : []);
