/** Scraps of paper with words in a felt pen. Drawn once, when the calendar is made; the page only shows the pictures. */
import { rng } from './layout';

export const JOKES = [
  'What do you call an elf\nwho sings?\n\nA wrapper.',
  'What do you get from\na snowman and a dog?\n\nFrostbite.',
  'Why are Christmas trees\nbad at knitting?\n\nThey drop their needles.',
  'What do you call a cat\non a beach at Christmas?\n\nSandy claws.',
  'Why did the snowman\nlook through the carrots?\n\nHe was picking his nose.',
];
export const REFUSALS = ['The glue is still wet.', 'Nice try.', 'I am not dressed yet!', 'Who is it?', 'Stop rattling me.', 'Still being cut out.'];
export const PEEK = 'If you really must…\nhold me down to peek';
export const PEEKED = 'PEEKED';
export const MERRY = 'Merry Christmas!';
export const ordinal = (n: number): string => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;

export const HAND = "'Patrick Hand', 'Kalam', cursive";
export const loadHand = (): Promise<unknown> => document.fonts.load(`48px 'Patrick Hand'`);

/** A torn-edged scrap with `text` on it, filling `w` x `h` px of `g` around (cx, cy). */
export function drawSlip(g: OffscreenCanvasRenderingContext2D, text: string, cx: number, cy: number, w: number, h: number, seed: number, o: { paper?: string; ink?: string; turn?: number; shadow?: boolean } = {}): void {
  const r = rng(seed);
  g.save();
  g.translate(cx, cy);
  g.rotate(o.turn ?? (r() - 0.5) * 0.09);
  const path = () => {
    g.beginPath();
    const step = Math.max(6, w / 22);
    const rough = Math.max(1, w * 0.008);
    const side = (x0: number, y0: number, x1: number, y1: number) => {
      const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
      for (let i = 0; i < n; i++) g.lineTo(x0 + ((x1 - x0) * i) / n + (r() - 0.5) * rough, y0 + ((y1 - y0) * i) / n + (r() - 0.5) * rough);
    };
    side(-w / 2, -h / 2, w / 2, -h / 2);
    side(w / 2, -h / 2, w / 2, h / 2);
    side(w / 2, h / 2, -w / 2, h / 2);
    side(-w / 2, h / 2, -w / 2, -h / 2);
    g.closePath();
  };
  path();
  if (o.shadow !== false) {
    g.shadowColor = 'rgba(30,18,8,.4)';
    g.shadowBlur = w * 0.012;
    g.shadowOffsetX = w * 0.008;
    g.shadowOffsetY = w * 0.016;
  }
  g.fillStyle = o.paper ?? '#f7f0dd';
  g.fill();
  g.shadowColor = 'transparent';
  g.save();
  g.clip();
  for (let i = 0; i < (w * h) / 90; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(120,95,60,.13)' : 'rgba(255,255,255,.22)';
    g.fillRect((r() - 0.5) * w, (r() - 0.5) * h, 1 + r() * 3, 1);
  }
  g.restore();
  const lines = text.split('\n');
  let size = Math.min((h * 0.86) / (lines.length * 1.12), w / 4);
  g.font = `${size}px ${HAND}`;
  const longest = Math.max(...lines.map((l) => g.measureText(l).width));
  if (longest > w * 0.9) size *= (w * 0.9) / longest;
  g.font = `${size}px ${HAND}`;
  g.fillStyle = o.ink ?? '#2a2630';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, (r() - 0.5) * size * 0.1, (i - (lines.length - 1) / 2) * size * 1.12));
  g.restore();
}
