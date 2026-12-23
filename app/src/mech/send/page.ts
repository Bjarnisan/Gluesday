/**
 * The one file the receiver of a moving card gets: HTML with everything inside it. Pure (no DOM, no GL). It holds finished pictures,
 * measures and the page's own script: nothing of the project, no names, nothing typed (words on the card are part of its picture).
 * Its Content-Security-Policy allows nothing from outside and no other script than this one. Made the same way as the envelope.
 */
import { packedPictures, type PackedHands } from '../../hands/received';
import type { PlayerConfig } from '../player';

export interface PageText {
  script: string;
  style: string;
  scriptHash: string;
  styleHash: string;
}

/** What the script finds in the page. `pics`: data addresses, in the order the player counts them. */
export interface PageData {
  config: PlayerConfig;
  pics: string[];
  /** The maker shows hands: pictures of theirs (View > Show hands). Absent: no hands. */
  hands?: PackedHands;
}

/** The file's name, the same for everyone: a card's own name is not the receiver's business. */
export const MOVING_FILE = 'A card that moves.html';

/** Only what a canvas makes may go into the page. */
function picture(src: string): string {
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(src)) throw new Error('Not a picture');
  return src;
}

const n = (v: number): number => Math.round(v * 1000) / 1000;

/** Only what the page needs, number by number: whatever else an object may carry stays behind. */
export function bareConfig(c: PlayerConfig): PlayerConfig {
  const mat = (m: readonly number[]) => m.map((v) => Math.round(v * 1e6) / 1e6) as PlayerConfig['parts'][number]['m'];
  const box = (b: readonly number[]) => b.map(n) as [number, number, number, number];
  return {
    v: 1,
    w: n(c.w),
    h: n(c.h),
    skill: n(c.skill),
    light: c.light.map(n) as [number, number, number],
    order: c.order.map((o) => ('part' in o ? { part: o.part } : { pic: o.pic, box: box(o.box) })),
    parts: c.parts.map((p) => ({ mech: p.mech, part: p.part, m: mat(p.m), box: box(p.box), pic: p.pic, ...(p.back === undefined ? {} : { back: p.back }) })),
    mechs: c.mechs.map((m) => ({ kind: m.kind, name: m.name, seed: m.seed % 100000, frame: mat(m.frame), len: n(m.len), wid: n(m.wid), travel: n(m.travel), stops: m.stops, up: 0, hold: [n(m.hold[0]), n(m.hold[1])] })),
  };
}

export function contentSecurityPolicy(p: Pick<PageText, 'scriptHash' | 'styleHash'>): string {
  return `default-src 'none'; script-src '${p.scriptHash}'; style-src '${p.styleHash}'; img-src data:; base-uri 'none'; form-action 'none'`;
}

/** `still`: the whole card at rest, for a reader that runs no scripts. */
export function buildMovingPage(config: PlayerConfig, pics: readonly string[], still: string, page: PageText, hands?: PackedHands): string {
  packedPictures(hands).forEach(picture);
  const data: PageData = { config: bareConfig(config), pics: pics.map(picture), ...(hands ? { hands } : {}) };
  // (a data block is not run; "<" escaped all the same)
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  // (the script comes after the page it works on; without scripts the picture simply shows)
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(page)}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>A card for you</title>
<style>${page.style}</style>
</head>
<body>
<div id="stage">
<canvas id="c" role="img" aria-label="A paper card with parts that move"></canvas>
<p id="hint" role="status" aria-live="polite"></p>
</div>
<div id="plain">
<p>This card has parts that move. To try them, save this file and open it in a web browser.</p>
<img src="${picture(still)}" alt="The card">
</div>
<script type="application/json" id="data">${json}</script>
<script>${page.script}</script>
</body>
</html>
`;
}
