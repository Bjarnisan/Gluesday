/** The words behind a door as pieces of a card: a slip of paper and handwriting on it. For photos of a calendar, and for the page of one made now. */
import type { AdventSettings } from '../model/advent';
import { createShapeLayer, createTextLayer } from '../model/factory';
import type { Layer, Project } from '../model/types';
import { rng } from './layout';
import { wrapLines } from './slips';

/** Letters smaller than this are not for a felt pen, mm. */
const SMALL_MM = 3.2;

/** A slip of paper with a few words in felt-tip, inside a box (canvas px). `s.written`: how a calendar made now is written; one from before keeps its pen. */
export function slipLayers(p: Project, s: Pick<AdventSettings, 'written'>, words: string, cx: number, cy: number, w: number, h: number, seed: number): Layer[] {
  const k = p.canvas.dpi / 25.4, r = rng(seed), turn = (r() - 0.5) * 0.09, paper = createShapeLayer(p, 'rect', '#f7f0dd'), text = createTextLayer(p, words, { balance: false });
  paper.id = `advent_slip_${seed}`;
  paper.seed = seed >>> 0;
  paper.width = Math.round(w);
  paper.height = Math.round(h);
  paper.transform = { ...paper.transform, x: cx, y: cy, rotation: turn, scale: 1 };
  // (a written letter takes about 0.8 of the height of a capital: fonts/handwriting)
  const [wide, tall] = [(w / k) * 0.86, (h / k) * 0.84];
  let size = Math.min(wide / 4, tall * 0.5), lines = [words];
  for (; size > 1.2; size *= 0.94) {
    lines = wrapLines(words, wide, (t) => t.length * 0.8 * size);
    if (lines.length * 1.6 * size <= tall) break;
  }
  // (a felt pen's tip fills such small letters: a long text on a small slip is written with a ballpoint)
  const tool = s.written && size < SMALL_MM ? 'ballpoint' : 'felt';
  Object.assign(text, { id: `advent_words_${seed}`, seed: (seed + 5) >>> 0, text: lines.join('\n'), written: { v: 1, tool, ...s.written }, sizeMm: size, lineSpacing: 1.6, colorMode: 'single', palette: ['#2a2630'], letterColors: [], backing: 'none' });
  delete text.wrap;
  text.transform = { ...text.transform, x: cx, y: cy, rotation: turn, scale: 1 };
  return [paper, text];
}
