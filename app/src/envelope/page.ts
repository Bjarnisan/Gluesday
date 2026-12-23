/**
 * The one file the receiver gets: HTML with everything inside it. Pure (no DOM, no GL). It holds finished pictures and the
 * page's own script: nothing of the project, no names of files, nothing typed (a name on the envelope is part of its
 * picture). Its Content-Security-Policy allows nothing from outside, and no other script than this one.
 */
import type { EnvelopeConfig } from './config';

export interface PagePicture {
  /** Where it belongs on the card. */
  id: 'front' | 'inside' | 'back';
  /** data:image/jpeg;base64,... */
  src: string;
}

export interface PlayerText {
  script: string;
  style: string;
  scriptHash: string;
  styleHash: string;
}

/** The file's name, the same for everyone: a card's own name is not the receiver's business. */
export const ENVELOPE_FILE = 'A card for you.html';

const CAPTION: Record<PagePicture['id'], string> = { front: 'Front', inside: 'Inside', back: 'Back' };

/** Only what a canvas makes may go into the page. */
function picture(src: string): string {
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(src)) throw new Error('Not a picture');
  return src;
}

export function contentSecurityPolicy(p: Pick<PlayerText, 'scriptHash' | 'styleHash'>): string {
  return `default-src 'none'; script-src '${p.scriptHash}'; style-src '${p.styleHash}'; img-src data:; base-uri 'none'; form-action 'none'`;
}

export function buildPage(config: EnvelopeConfig, pictures: readonly PagePicture[], player: PlayerText): string {
  for (const src of Object.values(config.tex)) picture(src);
  if (config.hands) for (const h of [config.hands.lead, config.hands.other]) (picture(h.under), picture(h.over));
  // (a data block is not run; "<" escaped all the same)
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  const figures = pictures
    .map(({ id, src }) => `<figure id="p-${id}"><figcaption>${CAPTION[id]}</figcaption><img src="${picture(src)}" alt="${CAPTION[id]} of the card"><a class="save" download="card-${id}.${/^data:image\/(\w+)/.exec(src)![1].replace('jpeg', 'jpg')}" hidden>Save this picture</a></figure>`)
    .join('\n');
  // (the script comes after the page it works on; without scripts the pictures simply show)
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy(player)}">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>A card for you</title>
<style>${player.style}</style>
</head>
<body>
<div id="stage">
<canvas id="c" tabindex="0" role="img" aria-label="A closed envelope on a table. Press Enter to open it, the arrow keys to shake it, the space bar to turn it over."></canvas>
<div id="bar"><p id="hint" role="status" aria-live="polite"></p><div id="acts"></div></div>
</div>
<p class="note">Here is your card. To open it from its envelope, open this file in a web browser.</p>
<div id="pictures">
<div id="tabs"></div>
${figures}
<div id="after"><button type="button" id="again">Back to the envelope</button></div>
</div>
<script type="application/json" id="config">${json}</script>
<script>${player.script}</script>
</body>
</html>
`;
}
