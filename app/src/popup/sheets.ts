/**
 * Pop-up card: what goes on the sheets. Pure layout in millimetres from each sheet's top-left corner (draw.ts draws it).
 * Every length is the solver's, times `scale` (1 unless the card does not fit the paper). Nothing here depends on the
 * maker's skill: what is printed can always be built.
 */
import { SHEETS, SHEET_MARGIN_MM, type SheetId } from '../export/fold';
import { stripKey, STRUT_TAB, TAB, type Layer, type Solution } from './solver';

/** The tab that joins the two halves of a card too long for one sheet. */
export const HINGE_TAB = 12;
/** Room at the top of every sheet for its title and the line that checks the printer's scale. */
export const HEAD_MM = 18;
export const CHECK_MM = 100;
/** Paper glued at the top of a post. */
export const POST_GLUE = 10;

export type LineKind = 'cut' | 'mountain' | 'valley';

export type Op =
  | { t: 'line'; kind: LineKind; x1: number; y1: number; x2: number; y2: number }
  | { t: 'glue'; x: number; y: number; w: number; h: number; n: number }
  | { t: 'text'; x: number; y: number; s: string; size?: number; bold?: boolean }
  /** The card's own face (the wall) or its plain paper (the floor). */
  | { t: 'face'; face: 'wall' | 'floor'; x: number; y: number; w: number; h: number }
  /** A piece as it is printed, its silhouette's box at x, y, with its cutting line. */
  | { t: 'art'; unit: string; x: number; y: number; k: number }
  /** The piece seen from behind, grey, to show where glue goes on its back. */
  | { t: 'back'; unit: string; x: number; y: number; k: number }
  /** A strip's colour, under its marks. */
  | { t: 'fill'; x: number; y: number; w: number; h: number; color: readonly number[] }
  /** The front or back page of the card, on the outside of the pop-up; `upsideDown`: turned half round. */
  | { t: 'cover'; side: 'front' | 'back'; x: number; y: number; w: number; h: number; upsideDown: boolean }
  /** A bit of a piece's picture (from `sx`, `sy` mm in its box), printed at x, y. */
  | { t: 'patch'; unit: string; sx: number; sy: number; x: number; y: number; w: number; h: number; k: number }
  /** The finished card, standing open: a picture for the guide. */
  | { t: 'view'; x: number; y: number; w: number; h: number };

/** A block of a sheet; `turned` = laid on its side: (u, v) goes to (x + h - v, y + u). `w`, `h` are its own, unturned. */
export interface Group {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  turned: boolean;
  ops: Op[];
}

export interface Page {
  title: string;
  groups: Group[];
  /** Printed afterwards, on the back of another page. */
  outside?: boolean;
}

export interface SheetLooks {
  /** The colour of each strip (scene.ts stripKey). */
  colors?: ReadonlyMap<string, readonly number[]>;
  /** The card has a front page (and a back page) of its own to print on the outside. */
  cover?: { front?: boolean; back?: boolean };
}

/** The room a group takes on its sheet. */
export const footprint = (g: Group): { x: number; y: number; w: number; h: number } => ({ x: g.x, y: g.y, w: g.turned ? g.h : g.w, h: g.turned ? g.w : g.h });

export type JointKind = 'hinge' | 'post' | 'foot' | 'wall' | 'onPiece' | 'strip';

/** One glued place: the same number on both faces that meet. */
export interface Joint {
  n: number;
  kind: JointKind;
  /** The piece that is being put up. */
  layer: number;
  /** foot: which tab; wall, onPiece, strip: which strip. */
  i: number;
}

export function joints(s: Solution, halves: boolean): Joint[] {
  const out: Joint[] = [];
  const add = (kind: JointKind, layer: number, i = 0) => void out.push({ n: out.length + 1, kind, layer, i });
  if (halves) add('hinge', -1);
  s.layers.forEach((l, k) => {
    if (l.post) add('post', k);
    l.tabs.forEach((_, i) => add('foot', k, i));
    l.struts.forEach((t, i) => {
      add('strip', k, i);
      add(t.back ? 'onPiece' : 'wall', k, i);
    });
  });
  return out;
}

export const letterOf = (i: number): string => String.fromCharCode(65 + (i % 26));

export interface SheetPlan {
  pages: Page[];
  joints: Joint[];
  /** 1 = true size. */
  scale: number;
  /** The card is printed as two halves joined at the fold. */
  halves: boolean;
  /** Each step of putting it together, in order. */
  steps: string[];
}

/** The longest words that fit on one line of the guide. */
const STEP_CHARS = 92;

function wrap(s: string, n: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of s.split(' ')) {
    if (line && line.length + 1 + word.length > n) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  return [...out, line];
}

const rectLines = (x: number, y: number, w: number, h: number, kind: LineKind = 'cut', skip: ('top' | 'right' | 'bottom' | 'left')[] = []): Op[] => {
  const all = [
    ['top', x, y, x + w, y],
    ['right', x + w, y, x + w, y + h],
    ['bottom', x + w, y + h, x, y + h],
    ['left', x, y + h, x, y],
  ] as const;
  return all.filter(([side]) => !skip.includes(side)).map(([, x1, y1, x2, y2]) => ({ t: 'line', kind, x1, y1, x2, y2 }));
};

export function legend(x: number, y: number): Op[] {
  const out: Op[] = [];
  const rows: [LineKind, string][] = [
    ['cut', 'cut'],
    ['mountain', 'mountain fold: fold away, printed side outwards'],
    ['valley', 'valley fold: fold towards you, printed side inwards'],
  ];
  rows.forEach(([kind, words], i) => {
    out.push({ t: 'line', kind, x1: x, y1: y + 6 * i, x2: x + 22, y2: y + 6 * i }, { t: 'text', x: x + 25, y: y + 6 * i + 1.2, s: words, size: 3.2 });
  });
  out.push({ t: 'glue', x, y: y + 15.5, w: 22, h: 6, n: 1 }, { t: 'text', x: x + 25, y: y + 20, s: 'glue: the two places with the same number go together', size: 3.2 });
  return out;
}

export function planSheets(s: Solution, names: ReadonlyMap<string, string>, sheet: SheetId, looks: SheetLooks = {}): SheetPlan {
  const { shortMm, longMm } = SHEETS[sheet];
  const aw = shortMm - 2 * SHEET_MARGIN_MM;
  const ah = longMm - 2 * SHEET_MARGIN_MM - HEAD_MM;
  const left = SHEET_MARGIN_MM, top = SHEET_MARGIN_MM + HEAD_MM;
  const { W, D } = s;

  // ---- how the card itself goes on paper
  const whole = W <= aw && 2 * D <= ah;
  const halves = !whole;
  let k = 1;
  if (halves && !(W <= aw && D + HINGE_TAB <= ah) && !(D + HINGE_TAB <= aw && W <= ah)) k = Math.min(1, aw / W, (ah - HINGE_TAB) / D);
  const js = joints(s, halves);
  const num = (kind: JointKind, layer: number, i = 0) => js.find((j) => j.kind === kind && j.layer === layer && j.i === i)!.n;
  const name = (l: Layer) => names.get(l.piece.id) ?? 'piece';

  /** Glue areas on the floor (the fold is its top edge). */
  const floorMarks = (): Op[] => {
    const out: Op[] = [];
    s.layers.forEach((l, li) => {
      l.tabs.forEach(([a, b], i) => {
        out.push({ t: 'glue', x: (l.piece.cx + a) * k, y: (l.a - TAB) * k, w: (b - a) * k, h: TAB * k, n: num('foot', li, i) });
      });
      out.push({ t: 'text', x: Math.min((W - 4) * k, Math.max(1, (l.piece.cx + Math.max(...l.tabs.map((t) => t[1])) + 1) * k)), y: l.a * k, s: letterOf(li), size: 3.4, bold: true });
    });
    return out;
  };
  const shifted = (ops: Op[], dx: number, dy: number): Op[] =>
    ops.map((o) => (o.t === 'line' ? { ...o, x1: o.x1 + dx, x2: o.x2 + dx, y1: o.y1 + dy, y2: o.y2 + dy } : { ...o, x: o.x + dx, y: o.y + dy }));
  /** Glue areas on the wall (its bottom edge is the fold). */
  const wallOps = (): Op[] => s.layers.flatMap((l, li) => l.struts.flatMap((t, i): Op[] => (t.back ? [] : [{ t: 'glue', x: t.x0 * k, y: (D - t.b) * k, w: (t.x1 - t.x0) * k, h: STRUT_TAB * k, n: num('wall', li, i) }])));

  const cardPages: Page[] = [];
  if (whole) {
    const ops: Op[] = [
      { t: 'face', face: 'wall', x: 0, y: 0, w: W, h: D },
      { t: 'face', face: 'floor', x: 0, y: D, w: W, h: D },
      ...wallOps(),
      ...shifted(floorMarks(), 0, D),
      ...rectLines(0, 0, W, 2 * D),
      { t: 'line', kind: 'valley', x1: 0, y1: D, x2: W, y2: D },
    ];
    cardPages.push({ title: 'The card', groups: [{ name: 'card', x: left + (aw - W) / 2, y: top + (ah - 2 * D) / 2, w: W, h: 2 * D, turned: false, ops }] });
  } else {
    const hinge = num('hinge', -1);
    const wall: Group = {
      name: 'wall', x: 0, y: 0, w: W * k, h: D * k, turned: false,
      ops: [{ t: 'face', face: 'wall', x: 0, y: 0, w: W * k, h: D * k }, ...wallOps(), ...rectLines(0, 0, W * k, D * k), { t: 'text', x: 3, y: D * k - 3, s: `WALL: glue tab ${hinge} behind this bottom edge`, size: 3 }],
    };
    const floor: Group = {
      name: 'floor', x: 0, y: 0, w: W * k, h: D * k + HINGE_TAB, turned: false,
      ops: [
        { t: 'glue', x: 0, y: 0, w: W * k, h: HINGE_TAB, n: hinge },
        { t: 'face', face: 'floor', x: 0, y: HINGE_TAB, w: W * k, h: D * k },
        ...shifted(floorMarks(), 0, HINGE_TAB),
        ...rectLines(0, 0, W * k, D * k + HINGE_TAB),
        { t: 'line', kind: 'valley', x1: 0, y1: HINGE_TAB, x2: W * k, y2: HINGE_TAB },
        { t: 'text', x: 3, y: D * k + HINGE_TAB - 3, s: 'FLOOR', size: 3 },
      ],
    };
    const both = [wall, floor];
    if (D * k + HINGE_TAB <= aw && 2 * W * k + 6 <= ah) {
      // side by side on one sheet, each laid on its side
      let y = top;
      for (const g of both) {
        g.turned = true;
        g.x = left + (aw - g.h) / 2;
        g.y = y;
        y += g.w + 6;
      }
      cardPages.push({ title: 'The card, in two halves', groups: both });
    } else
      for (const g of both) {
        g.turned = !(g.w <= aw && g.h <= ah);
        g.x = left + (aw - (g.turned ? g.h : g.w)) / 2;
        g.y = top;
        cardPages.push({ title: g === wall ? 'The card: wall half' : 'The card: floor half', groups: [g] });
      }
  }

  // ---- the parts
  const items: { name: string; w: number; h: number; ops: Op[] }[] = [];
  s.layers.forEach((l, li) => {
    const { w, h, id } = l.piece;
    const own = l.post ? [] : l.tabs;
    const ops: Op[] = [{ t: 'art', unit: id, x: 0, y: 0, k }];
    // strips from pieces in front that end on this one's face
    s.layers.forEach((f, fi) =>
      f.struts.forEach((t, i) => {
        if (t.back !== id) return;
        ops.push({ t: 'glue', x: (t.x0 - l.piece.cx + w / 2) * k, y: (h - t.b) * k, w: (t.x1 - t.x0) * k, h: STRUT_TAB * k, n: num('onPiece', fi, i) });
      }),
    );
    own.forEach(([a, b], i) => {
      const x = (a + w / 2) * k, width = (b - a) * k, y = h * k;
      ops.push({ t: 'glue', x, y, w: width, h: TAB * k, n: num('foot', li, i) }, ...rectLines(x, y, width, TAB * k, 'cut', ['top']), { t: 'line', kind: 'mountain', x1: x, y1: y, x2: x + width, y2: y });
    });
    const labelY = h * k + (own.length ? TAB * k : 0) + 4.5;
    ops.push({ t: 'text', x: 0, y: labelY, s: `${letterOf(li)}  ${name(l)}`.slice(0, 40), size: 3.4, bold: true });
    items.push({ name: id, w: Math.max(w * k, 28), h: labelY + 1, ops });

    // where glue goes on its back (true size, like everything else)
    const bk = k;
    const back: Op[] = [{ t: 'back', unit: id, x: 0, y: 0, k: bk }];
    const notes: string[] = [];
    const patch = (x0: number, x1: number, vTop: number, height: number, n: number) => back.push({ t: 'glue', x: (w / 2 - x1) * bk, y: (h - vTop) * bk, w: (x1 - x0) * bk, h: height * bk, n });
    if (l.post) {
      patch(l.post.x0, l.post.x1, l.post.v1, POST_GLUE, num('post', li));
      notes.push(`post ${num('post', li)}: top ${Math.round(l.post.v1 * k)} mm up, in the middle`);
    }
    l.struts.forEach((t, i) => {
      patch(t.x0 - l.piece.cx, t.x1 - l.piece.cx, t.b, STRUT_TAB, num('strip', li, i));
      const off = Math.round(Math.abs((t.x0 + t.x1) / 2 - l.piece.cx) * k);
      // (seen from behind, left and right change places)
      const side = off < 2 ? 'in the middle' : `${off} mm ${(t.x0 + t.x1) / 2 > l.piece.cx ? 'left' : 'right'} of middle`;
      notes.push(`strip ${num('strip', li, i)}: ${Math.round(t.b * k)} mm up, ${side}`);
    });
    const ny = h * bk + 5;
    back.push({ t: 'text', x: 0, y: ny, s: `${letterOf(li)} from behind`, size: 3, bold: true });
    notes.forEach((n, i) => back.push({ t: 'text', x: 0, y: ny + 4.2 * (i + 1), s: n, size: 2.8 }));
    items.push({ name: `${id} back`, w: Math.max(w * bk, 52), h: ny + 4.2 * notes.length + 1.5, ops: back });

    if (l.post) {
      const width = (l.post.x1 - l.post.x0) * k, up = l.post.v1 * k, foot = TAB * k;
      items.push({
        name: `${id} post`, w: Math.max(width, 16), h: up + foot + 5.5,
        ops: [
          { t: 'glue', x: 0, y: 0, w: width, h: POST_GLUE * k, n: num('post', li) },
          { t: 'glue', x: 0, y: up, w: width, h: foot, n: num('foot', li, 0) },
          ...rectLines(0, 0, width, up + foot),
          { t: 'line', kind: 'mountain', x1: 0, y1: up, x2: width, y2: up },
          { t: 'text', x: 0, y: up + foot + 4.5, s: `${letterOf(li)} post`, size: 3, bold: true },
        ],
      });
    }
    l.struts.forEach((t, i) => {
      const width = (t.x1 - t.x0) * k, tab = STRUT_TAB * k, span = (l.a - t.pBack) * k;
      const color = looks.colors?.get(stripKey(id, i));
      // an end glued on the front of a piece would show its bare back: a flap folded under it carries that piece's picture
      const on = t.back ? s.layers.find((q) => q.piece.id === t.back)!.piece : null;
      const flap = on ? tab : 0;
      const under: Op[] = on
        ? [
            { t: 'patch', unit: on.id, sx: t.x0 - on.cx + on.w / 2, sy: on.h - t.b, x: 0, y: 0, w: width, h: tab, k },
            ...rectLines(0, 0, width, tab, 'cut', ['bottom']),
            { t: 'line', kind: 'mountain', x1: 0, y1: tab, x2: width, y2: tab },
          ]
        : [];
      const strip: Op[] = [
        ...(color ? [{ t: 'fill' as const, x: 0, y: 0, w: width, h: 2 * tab + span, color }] : []),
        { t: 'glue', x: 0, y: 0, w: width, h: tab, n: num(t.back ? 'onPiece' : 'wall', li, i) },
        { t: 'glue', x: 0, y: tab + span, w: width, h: tab, n: num('strip', li, i) },
        ...rectLines(0, 0, width, 2 * tab + span, 'cut', on ? ['top'] : []),
        { t: 'line', kind: 'mountain', x1: 0, y1: tab, x2: width, y2: tab },
        { t: 'line', kind: 'mountain', x1: 0, y1: tab + span, x2: width, y2: tab + span },
        { t: 'text', x: width + 1.5, y: tab + span / 2 + 1, s: `${Math.round(span)} mm`, size: 2.8 },
        { t: 'text', x: 0, y: 2 * tab + span + 4.5, s: `${letterOf(li)} strip`, size: 3, bold: true },
      ];
      items.push({ name: `${id} strip ${i}`, w: Math.max(width + 12, 18), h: flap + 2 * tab + span + 5.5, ops: [...under, ...shifted(strip, 0, flap)] });
    });
  });
  items.sort((a, b) => b.h - a.h);
  const partPages: Page[] = [];
  let x = left, y = top, row = 0;
  for (const it of items) {
    if (x > left && x + it.w > left + aw) {
      x = left;
      y += row + 5;
      row = 0;
    }
    if (!partPages.length || (y > top && y + it.h > top + ah)) {
      partPages.push({ title: 'The parts', groups: [] });
      x = left;
      y = top;
      row = 0;
    }
    partPages[partPages.length - 1].groups.push({ name: it.name, x, y, w: it.w, h: it.h, turned: false, ops: it.ops });
    x += it.w + 6;
    row = Math.max(row, it.h);
  }

  // ---- the one page of words
  const steps: string[] = [];
  steps.push('Print at 100 % ("Actual size") on card of 160 to 220 g/m². Check the 10 cm line.');
  steps.push('Cut along the solid lines. Score every fold with an empty pen, then fold.');
  if (halves) steps.push(`Join the card: glue tab ${num('hinge', -1)} of the floor behind the bottom edge of the wall.`);
  if (s.moved.length) steps.push('The words that a standing piece would hide are printed on the floor, in front.');
  if (s.layers.some((l) => l.struts.some((t) => t.back))) steps.push('A strip with a picture on an end flap: first glue that flap flat under the end, picture out.');
  steps.push('Put the pieces up one at a time, the back one first:');
  s.layers.forEach((l, li) => {
    const bits: string[] = [];
    if (l.post) bits.push(`post behind it (${num('post', li)})`);
    bits.push(`foot on the floor (${l.tabs.map((_, i) => num('foot', li, i)).join(', ')})`);
    l.struts.forEach((t, i) => {
      const where = t.back ? `the front of ${letterOf(s.layers.findIndex((q) => q.piece.id === t.back))}` : 'the wall';
      bits.push(`strip on its back (${num('strip', li, i)}), other end on ${where} (${num(t.back ? 'onPiece' : 'wall', li, i)})`);
    });
    steps.push(`${letterOf(li)}  ${name(l)}: ${bits.join('; ')}.`);
  });
  steps.push('Before the glue dries, shut the card once and open it to a right angle. Let it dry open.');

  const guide: Op[] = [];
  let line = 0;
  for (const step of steps)
    for (const [i, words] of wrap(step, STEP_CHARS).entries()) {
      guide.push({ t: 'text', x: i ? 4 : 0, y: line, s: words, size: 3.3 });
      line += 5;
    }
  // the finished card under the words, as large as is left
  const picture = Math.min(95, ah - line - 42);
  const guidePage: Page = {
    title: 'How to put it together',
    groups: [
      { name: 'steps', x: left, y: top + 4, w: aw, h: line, turned: false, ops: guide },
      { name: 'legend', x: left, y: top + line + 10, w: aw, h: 24, turned: false, ops: legend(0, 2) },
      ...(picture > 30 ? [{ name: 'view', x: left, y: top + line + 40, w: aw, h: picture, turned: false, ops: [{ t: 'view', x: 0, y: 0, w: aw, h: picture } as Op] }] : []),
    ],
  };
  // ---- the outside: the same places, seen from the back of the card's sheets
  const outsidePages: Page[] = [];
  if (looks.cover?.front) {
    cardPages.forEach((p, pi) => {
      const groups = p.groups.map((g): Group => {
        const ops: Op[] = [];
        const add = (side: 'front' | 'back', y: number, h: number) => {
          if (looks.cover![side]) ops.push({ t: 'cover', side, x: 0, y, w: g.w, h, upsideDown: (side === 'front') !== g.turned });
        };
        if (g.name === 'card') {
          add('front', 0, D * k);
          add('back', D * k, D * k);
        } else if (g.name === 'wall') add('front', 0, g.h);
        // (laid on its side, the turned sheet has the hinge tab at the other end: v runs across the sheet)
        else add('back', g.turned ? 0 : HINGE_TAB, g.h - HINGE_TAB);
        // (turning the sheet over like a page changes left and right)
        return { ...g, name: `${g.name} outside`, x: shortMm - g.x - footprint(g).w, ops };
      });
      // (a half with nothing behind it is not fed through again)
      const printed = groups.filter((g) => g.ops.length);
      if (printed.length) outsidePages.push({ title: `Outside: on the back of page ${pi + 2}`, groups: printed, outside: true });
    });
    const first = cardPages.length + partPages.length + 2;
    const which = outsidePages.length > 1 ? `pages ${first} to ${first + outsidePages.length - 1}, each on its own sheet,` : `page ${first}`;
    const say = `The outside: print the other pages first. Put the card sheet back, turned over left to right like the page of a book (its top stays at the top), and print ${which} on its back. Try it on plain paper first.`;
    steps.push(say);
    for (const [i, words] of wrap(say, STEP_CHARS).entries()) {
      guide.push({ t: 'text', x: i ? 4 : 0, y: line, s: words, size: 3.3, bold: true });
      line += 5;
    }
    const [text, marks, view] = guidePage.groups;
    text.h = line;
    marks.y = top + line + 10;
    if (view) {
      view.y = top + line + 40;
      view.h = Math.min(view.h, ah - line - 42);
      view.ops = [{ t: 'view', x: 0, y: 0, w: aw, h: view.h }];
    }
  }
  return { pages: [guidePage, ...cardPages, ...partPages, ...outsidePages], joints: js, scale: k, halves, steps };
}
