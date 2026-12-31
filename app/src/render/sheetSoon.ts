/**
 * The bend of the card's own sheet for the picture on screen. In another hand (the skill of the card, its handling) the sheet that is there
 * stays until the new one has come from a worker (build/relief.ts); `wait` says that it is on its way, and when to draw again. The first
 * sheet of a card, one with creases, and whatever is not on screen are made at once.
 */
import { reliefSoon } from '../build/relief';
import type { Project } from '../model/types';
import { cardSheet, cardSheetSpec, cardPinches, type CardSheet } from '../sheet/card';
import { sheetAtRest, sheetKey, type SheetAtRest, type SheetSpec } from '../sheet/sheet';

/** The sheet itself, worked out only if somebody asks it something (what a picture needs came with it). */
function whenAsked(spec: SheetSpec): SheetAtRest {
  let own: SheetAtRest | null = null;
  const it = (): SheetAtRest => (own ??= sheetAtRest(spec));
  return { key: sheetKey(spec), w: spec.w, h: spec.h, height: (x, y) => it().height(x, y), slope: (x, y) => it().slope(x, y), tone: (x, y) => it().tone(x, y) };
}

export class SheetSoon {
  private shown: { sheet: CardSheet; of: string } | null = null;
  wait: Promise<void> | null = null;

  constructor(private readonly soon: typeof reliefSoon = reliefSoon) {}

  of(p: Project, underLid: boolean): CardSheet | null {
    const spec = cardSheetSpec(p, underLid), of = spec && !cardPinches(p) ? `${p.id}|${spec.w}|${spec.h}|${underLid}|${p.background.paper.type}` : null;
    if (!of) return (this.shown = null), cardSheet(p, underLid);
    const key = sheetKey(spec!), had = this.shown;
    if (had?.of === of) {
      if (had.sheet.key === key) return had.sheet;
      if (this.wait) return had.sheet;
      const made = this.soon({ what: 'sheet', spec: spec! });
      if (made) {
        const wait = (this.wait = made.then((r) => {
          if (this.wait === wait) this.wait = null;
          if (r?.what !== 'sheet' || this.shown?.of !== of) return;
          this.shown = { of, sheet: { key, rim: r.rim, corner: r.corner, slopes: r.slopes, map: () => r.map, sheet: whenAsked(spec!) } };
        }));
        return had.sheet;
      }
    }
    const sheet = cardSheet(p, underLid)!;
    this.shown = { sheet, of };
    return sheet;
  }
}
