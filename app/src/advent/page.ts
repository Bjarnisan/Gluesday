/**
 * The one file the receiver of an advent calendar gets: HTML with everything inside it. Pure. It holds finished pictures, measures
 * and fixed words: nothing of the project, no names, no paths. Its Content-Security-Policy allows nothing from outside and no
 * other script than this one. Made the same way as the moving card (mech/send/page.ts).
 */
import type { Box, Hinge } from './layout';

export interface PageText {
  script: string;
  style: string;
  scriptHash: string;
  styleHash: string;
}

export interface PageDoor {
  day: number;
  label: number;
  hinge: Hinge;
  poly: [number, number][];
  /** The paper number: its picture and where it is glued, mm. */
  num: { pic: number; box: Box };
  /** What is behind, a picture of exactly the door's box. */
  cell: { pic: number; box: Box };
  kind: 'candle' | 'joke' | 'thing';
}

export interface PageData {
  v: 1;
  w: number;
  h: number;
  skill: number;
  /** The December this calendar is for. */
  year: number;
  /** A random mark, so that two calendars on one computer remember their own doors. */
  id: string;
  doors: PageDoor[];
  front: number;
  evening: number;
  table: number;
  eyes: number;
  flake: number;
  /** Scraps: "not until the Nth" (by day - 1), then the other refusals, the peek offer, the tape, the greeting. */
  until: number[];
  refusals: number[];
  peek: number;
  peeked: number;
  merry: number;
  pics: string[];
}

export const ADVENT_FILE = 'An advent calendar for you.html';

function picture(src: string): string {
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(src)) throw new Error('Not a picture');
  return src;
}

export function contentSecurityPolicy(p: Pick<PageText, 'scriptHash' | 'styleHash'>): string {
  return `default-src 'none'; script-src '${p.scriptHash}'; style-src '${p.styleHash}'; img-src data:; base-uri 'none'; form-action 'none'`;
}

export function buildAdventPage(data: PageData, still: string, page: PageText): string {
  data.pics.forEach(picture);
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(page)}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>An advent calendar for you</title>
<style>${page.style}</style>
</head>
<body>
<div id="stage">
<canvas id="c" role="img" aria-label="An advent calendar made of paper, with 24 doors"></canvas>
<div id="doors"></div>
<p id="hint" role="status" aria-live="polite"></p>
</div>
<div id="plain">
<p>This is an advent calendar. To open its doors, save this file and open it in a web browser.</p>
<img src="${picture(still)}" alt="The calendar">
</div>
<script type="application/json" id="data">${json}</script>
<script>${page.script}</script>
</body>
</html>
`;
}
