/** Scraps of paper with words in a felt pen. Drawn once, when the calendar is made; the page only shows the pictures. */
import { rng } from './layout';

export const REFUSALS = ['The glue is still wet.', 'Nice try.', 'I am not dressed yet!', 'Who is it?', 'Stop rattling me.', 'Still being cut out.'];
export const PEEK = 'If you really must…\nhold me down to peek';
export const PEEKED = 'PEEKED';

export const HAND = "'Patrick Hand', 'Kalam', cursive";
export const loadHand = (): Promise<unknown> => document.fonts.load(`48px 'Patrick Hand'`);

/** Lines of `text` no wider than `max`; a word longer than that is broken. */
export function wrapLines(text: string, max: number, width: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (width(joined) <= max) {
        line = joined;
        continue;
      }
      if (line) out.push(line);
      while (width(word) > max && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && width(word.slice(0, cut)) > max) cut--;
        out.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

/** A torn-edged scrap with `text` on it, filling `w` x `h` px of `g` around (cx, cy). The words are as big as fits. */
export function drawSlip(g: OffscreenCanvasRenderingContext2D, text: string, cx: number, cy: number, w: number, h: number, seed: number, o: { paper?: string; ink?: string; turn?: number; shadow?: boolean } = {}): void {
  const r = rng(seed);
  g.save();
  g.translate(cx, cy);
  g.rotate(o.turn ?? (r() - 0.5) * 0.09);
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
  // fibres: few, so that a scrap stays a small picture
  for (let i = 0; i < (w * h) / 420; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(120,95,60,.14)' : 'rgba(255,255,255,.3)';
    g.fillRect((r() - 0.5) * w, (r() - 0.5) * h, 1 + r() * 3, 1);
  }
  g.restore();
  const at = (size: number) => {
    g.font = `${size}px ${HAND}`;
    return wrapLines(text, w * 0.88, (s) => g.measureText(s).width);
  };
  let size = Math.min(w / 4, h * 0.6);
  let lines = at(size);
  while (size > 7 && lines.length * size * 1.12 > h * 0.86) lines = at((size *= 0.92));
  g.fillStyle = o.ink ?? '#2a2630';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, (r() - 0.5) * size * 0.1, (i - (lines.length - 1) / 2) * size * 1.12));
  g.restore();
}
