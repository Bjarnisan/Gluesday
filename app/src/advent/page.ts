/**
 * The one file the receiver of an advent calendar gets: HTML with everything inside it. Pure. It holds finished pictures (the
 * card, and whatever the sender put behind the doors), measures and a day: nothing else of the project, no names, no paths. Its
 * Content-Security-Policy allows nothing from outside and no other script than this one. Made like the moving card
 * (mech/send/page.ts).
 */
import type { Day } from '../model/advent';
import type { PackedHands } from '../hands/received';
import type { Box, Hinge } from './layout';

export interface PageText {
  script: string;
  style: string;
  scriptHash: string;
  styleHash: string;
}

export interface PageDoor {
  /** 1..n, in the order they open. */
  day: number;
  label: number;
  hinge: Hinge;
  poly: [number, number][];
  /** The paper number: its picture and where it is glued, mm. */
  num: { pic: number; box: Box };
  /** What is behind, a picture of exactly the door's box. */
  cell: { pic: number; box: Box };
  kind: 'candle' | 'joke' | 'words' | 'photo' | 'thing';
  /** Seen when it is lifted out: the whole photo, or the words written large. */
  big?: number;
  /** What a screen reader says for it: UTF-8, base64 (so that it is not read in passing in the file). */
  say?: string;
}

export interface PageData {
  v: 1;
  w: number;
  h: number;
  skill: number;
  /** The day it counts down to; door n of n opens then. */
  date: Day;
  /** Christmas: snow and its greeting; any other day: confetti. */
  feast: boolean;
  /** A random mark, so that two calendars on one computer remember their own doors. */
  id: string;
  doors: PageDoor[];
  front: number;
  evening: number;
  table: number;
  /** The unprinted back of the card's paper, for the backs of the doors. */
  back: number;
  eyes: number;
  /** What falls on the day: snowflakes, each cut differently, or confetti. */
  falling: number[];
  /** Scraps: "not until ..." (by door - 1), then the other refusals, the peek offer, the tape, the greeting. */
  until: number[];
  refusals: number[];
  peek: number;
  peeked: number;
  greeting: number;
  pics: string[];
  /** The maker shows hands: pictures of theirs (View > Show hands). */
  hands?: PackedHands;
}

export const pageName = (feast: boolean): string => (feast ? 'An advent calendar for you.html' : 'A countdown for you.html');

function picture(src: string): string {
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(src)) throw new Error('Not a picture');
  return src;
}

export function contentSecurityPolicy(p: Pick<PageText, 'scriptHash' | 'styleHash'>): string {
  return `default-src 'none'; script-src '${p.scriptHash}'; style-src '${p.styleHash}'; img-src data:; base-uri 'none'; form-action 'none'`;
}

export function buildAdventPage(data: PageData, still: string, page: PageText): string {
  data.pics.forEach(picture);
  if (data.hands) for (const h of [data.hands.lead, data.hands.other]) (picture(h.under), picture(h.over));
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  const title = data.feast ? 'An advent calendar for you' : 'A countdown for you';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(page)}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${title}</title>
<style>${page.style}</style>
</head>
<body>
<main id="stage">
<canvas id="c" role="img" aria-label="A paper calendar with ${data.doors.length} doors"></canvas>
<div id="doors"></div>
<button id="whole" type="button" hidden>Whole card</button>
<p id="hint" role="status" aria-live="polite"></p>
<p id="said" aria-live="polite"></p>
</main>
<div id="plain">
<p>This calendar has doors that open. Save this file and open it in a web browser.</p>
<img src="${picture(still)}" alt="The calendar">
</div>
<script type="application/json" id="data">${json}</script>
<script>${page.script}</script>
</body>
</html>
`;
}
