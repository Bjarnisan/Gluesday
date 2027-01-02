/**
 * CSS backgrounds that hint at each paper / glue / tape material in choice chips.
 * OWNER: panels/viewport agent.
 */
import type { GlueTypeId, HandSheet, PaperTypeId } from '../../model/types';
import { getPaperType } from '../../model/papers';

const dots = (ink: string, size = 4) => `radial-gradient(circle, ${ink} 28%, transparent 32%) 0 0 / ${size}px ${size}px`;

/** A sheet of handmade paper: its pulp with its own bits in it. */
export function sheetSwatch(s: HandSheet): string {
  const at = [[30, 35], [68, 62], [55, 20], [22, 74]];
  const bits = at.map(([x, y], i) => `radial-gradient(circle at ${x}% ${y}%, ${s.flecks[i % Math.max(1, s.flecks.length)]?.c ?? s.ground} 0 2px, transparent 3px)`);
  return [...bits, s.ground].join(', ');
}

export function paperSwatch(id: PaperTypeId): string {
  const base = getPaperType(id).baseColor;
  switch (id) {
    case 'glossy-photo':
      return `linear-gradient(115deg, transparent 35%, rgba(255,255,255,.95) 45%, transparent 55%), linear-gradient(135deg, #3d6fa8, #d8523b 55%, #f1c24b)`;
    case 'matte-photo':
      return `linear-gradient(135deg, #5d7f9c, #c96a54 55%, #e8c070)`;
    case 'magazine':
      return `${dots('rgba(0,160,220,.85)', 4)}, ${dots('rgba(230,0,120,.7)', 5)}, ${base}`;
    case 'newspaper':
      return `${dots('rgba(30,30,30,.55)', 4)}, ${base}`;
    case 'cardboard':
      return `repeating-linear-gradient(90deg, rgba(0,0,0,.14) 0 2px, transparent 2px 5px), ${base}`;
    case 'kraft':
      return `repeating-linear-gradient(80deg, rgba(60,30,0,.12) 0 1px, transparent 1px 4px), ${base}`;
    case 'foil':
      return `linear-gradient(120deg, #8a6a24, #f7e08a 35%, #b8902f 50%, #fff2b8 65%, #9a7426)`;
    case 'glitter':
      return `radial-gradient(circle at 30% 40%, #fff 0 1px, transparent 2px) 0 0 / 6px 6px, radial-gradient(circle at 70% 70%, #ffd5d5 0 1px, transparent 2px) 0 0 / 5px 5px, ${base}`;
    case 'tissue':
      return `linear-gradient(160deg, rgba(255,255,255,.35), transparent 60%), ${base}`;
    case 'vellum':
      return `linear-gradient(160deg, rgba(255,255,255,.7), rgba(200,210,205,.6))`;
    case 'wrapping':
      // printed gift wrap: a shine, gold polka dots and little white stars on bold red-and-green candy stripes
      return [
        'linear-gradient(115deg, transparent 30%, rgba(255,255,255,.4) 42%, transparent 54%)',
        `radial-gradient(circle, #f3cf55 0 1.6px, rgba(120,80,0,.35) 1.9px, transparent 2.3px) 0 0 / 9px 9px`,
        `radial-gradient(circle, ${base} 0 1px, transparent 1.4px) 4.5px 4.5px / 9px 9px`,
        'repeating-linear-gradient(135deg, #c21f2e 0 5px, #1d6b3c 5px 7px, #c21f2e 7px 12px, #f4efe2 12px 14px)',
      ].join(', ');
    case 'watercolor':
      return `radial-gradient(circle at 40% 40%, rgba(0,0,0,.06) 0 2px, transparent 3px) 0 0 / 5px 5px, ${base}`;
    case 'parchment':
      return `radial-gradient(circle at 30% 30%, #f3e3c0, ${base} 60%, #d9bf8a)`;
    case 'recycled':
      return `radial-gradient(circle at 30% 35%, #4b443b 0 1px, transparent 1.6px) 0 0 / 11px 9px, radial-gradient(circle at 70% 65%, #f5f1e6 0 1px, transparent 1.7px) 0 0 / 9px 11px, radial-gradient(circle at 55% 20%, rgba(75,68,59,.6) 0 .6px, transparent 1.2px) 0 0 / 7px 8px, ${base}`;
    case 'crepe':
      return `repeating-linear-gradient(3deg, rgba(120,40,0,.42) 0 1px, transparent 1px 3px, rgba(255,235,200,.3) 3px 4px), ${base}`;
    case 'felt':
      return `radial-gradient(circle at 30% 40%, rgba(255,255,255,.16) 0 .7px, transparent 1.4px) 0 0 / 5px 4px, radial-gradient(circle at 70% 65%, rgba(0,0,0,.18) 0 .8px, transparent 1.5px) 0 0 / 4px 5px, ${base}`;
    case 'washi': {
      // long loose fibres
      const hairs = "<svg xmlns='http://www.w3.org/2000/svg' width='44' height='26' fill='none' stroke='#a88452' stroke-width='.8'><path d='M1 6Q14 1 27 9T43 7M3 20Q16 24 24 16T42 21M12 13Q20 8 31 14' opacity='.75'/><path d='M0 14Q12 9 22 20' stroke='#fff' stroke-width='1.2'/></svg>";
      return `url("data:image/svg+xml,${encodeURIComponent(hairs)}") 0 0 / 44px 26px, ${base}`;
    }
    case 'laid':
      return `linear-gradient(90deg, transparent 48%, rgba(120,100,60,.35) 50%, transparent 53%) 0 0 / 20px 100%, repeating-linear-gradient(0deg, rgba(120,100,60,.24) 0 1px, transparent 1px 3px), ${base}`;
    case 'cardstock-ribbed':
      return `repeating-linear-gradient(0deg, rgba(90,85,75,.2) 0 1px, rgba(255,255,255,.4) 1px 2px, transparent 2px 4px), ${base}`;
    case 'cardstock-canvas':
      return `repeating-linear-gradient(0deg, rgba(90,85,75,.18) 0 1px, transparent 1px 4px), repeating-linear-gradient(90deg, rgba(90,85,75,.18) 0 1px, transparent 1px 4px), ${base}`;
    case 'linen':
      return `repeating-linear-gradient(0deg, rgba(90,85,75,.2) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgba(90,85,75,.16) 0 1px, transparent 1px 3px), ${base}`;
    case 'greyboard':
      return `radial-gradient(circle at 30% 35%, rgba(235,233,226,.8) 0 .6px, transparent 1.2px) 0 0 / 9px 8px, radial-gradient(circle at 70% 60%, rgba(60,60,60,.45) 0 .6px, transparent 1.2px) 0 0 / 8px 9px, ${base}`;
    case 'construction':
      return `repeating-linear-gradient(20deg, rgba(0,0,0,.08) 0 1px, transparent 1px 3px), ${base}`;
    default:
      return base;
  }
}

export function glueSwatch(id: GlueTypeId): string {
  switch (id) {
    case 'none':
      return 'repeating-linear-gradient(45deg, rgba(0,0,0,.12) 0 2px, transparent 2px 6px)';
    case 'glue-stick':
      return 'linear-gradient(100deg, transparent 10%, rgba(255,255,255,.95) 20%, rgba(255,255,255,.4) 60%, transparent 85%), #d9cfbf';
    case 'pva':
      return 'radial-gradient(ellipse at 45% 50%, #ffffff 0 38%, rgba(255,255,255,.6) 45%, transparent 55%), #cfc5b4';
    case 'rubber-cement':
      return 'radial-gradient(ellipse at 50% 50%, rgba(214,160,60,.85) 0 40%, transparent 60%), #d9cfbf';
    case 'spray':
      return 'radial-gradient(circle, rgba(255,255,255,.95) 30%, transparent 40%) 0 0 / 4px 4px, #cfc5b4';
    case 'glitter-glue':
      return 'radial-gradient(circle, #fff6b0 25%, transparent 35%) 0 0 / 4px 4px, linear-gradient(90deg, #c0392b, #e8b23a)';
    case 'hot-glue':
      return 'radial-gradient(circle at 40% 40%, #fff 0 15%, rgba(240,240,230,.75) 25% 45%, transparent 55%), #c7bda9';
    case 'foam-pads':
      return 'linear-gradient(#fff, #fff) 3px 2px / 8px 8px no-repeat, linear-gradient(#fff, #fff) 15px 2px / 8px 8px no-repeat, #9a8f7c';
    case 'stitched':
      return 'repeating-linear-gradient(90deg, #b3262c 0 5px, transparent 5px 8px) center / 100% 3px no-repeat, #d9cfbf';
    case 'tape-corners':
      return 'linear-gradient(135deg, transparent 30%, rgba(242,234,208,.95) 30% 70%, transparent 70%), #cfc5b4';
  }
}

export function tapeSwatch(id: string, color: string): string {
  switch (id) {
    case 'clear':
      return `linear-gradient(115deg, transparent 30%, rgba(255,255,255,.9) 45%, transparent 60%), rgba(242,234,208,.6)`;
    case 'masking':
      return `repeating-linear-gradient(0deg, rgba(0,0,0,.06) 0 1px, transparent 1px 3px), ${color}`;
    case 'washi':
      return `radial-gradient(circle, #fff 22%, transparent 28%) 0 0 / 7px 7px, ${color}`;
    case 'duct':
      return `repeating-linear-gradient(90deg, rgba(0,0,0,.12) 0 1px, transparent 1px 3px), repeating-linear-gradient(0deg, rgba(255,255,255,.15) 0 1px, transparent 1px 3px), ${color}`;
    case 'glitter':
      return `radial-gradient(circle, rgba(255,255,255,.9) 14%, transparent 22%) 0 0 / 5px 5px, radial-gradient(circle, rgba(0,0,0,.3) 16%, transparent 26%) 2px 3px / 4px 6px, ${color}`;
    default:
      return `linear-gradient(110deg, transparent 40%, rgba(255,255,255,.35) 50%, transparent 60%), ${color}`;
  }
}
