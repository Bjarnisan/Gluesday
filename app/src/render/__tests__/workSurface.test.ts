import { describe, expect, it } from 'vitest';
import { CANVAS_PRESETS, canvasFromPreset } from '../../model/units';
import { UI_THEMES } from '../../ui/theme/themes';
import {
  A4_MAX_CARD_LONG_MM,
  CARD_SNAP_MM,
  CLEAR_ZONE_MIN_MM,
  LEGACY_STUDIO_GREY,
  LEGACY_VIEWPORT_DESK,
  MAT_BOLD_MM,
  MAT_LINE_MM,
  MAT_MARGIN_MM,
  MAT_RADIUS_MM,
  MAT_THICK_MM,
  PAN_MARGIN_MIN_MM,
  TABLE_PLANK_PITCH_MM,
  TABLE_SEAM_CLEAR_MM,
  WORK_FAMILIES,
  WORK_LOOKS,
  WORK_LOOK_PAIRING,
  WORK_MAT_RUNGS,
  WORK_MAT_STEP_MM,
  chooseMatRung,
  clampToPanLimit,
  clearZoneMm,
  inflateRect,
  legacyDeskFor,
  matLocal,
  matSdf,
  rectContains,
  requiredRoomMm,
  scrapLaneMm,
  showWholeDeskRect,
  surfaceAt,
  workLookOf,
  workMatRung,
  workSurfaceFor,
  workSurfaceForCanvas,
  type Handedness,
  type Rgb,
  type WorkSurface,
} from '../workSurface';

const HANDS: Handedness[] = ['right', 'left'];
const EPS = 1e-6;

/** Relative luminance of an sRGB-encoded colour (WCAG), for the mat against table contrast. */
function luminance(c: Rgb): number {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}

/** Every number anywhere in a value, recursively. */
function numbersIn(v: unknown, out: number[] = []): number[] {
  if (typeof v === 'number') out.push(v);
  else if (Array.isArray(v)) for (const x of v) numbersIn(x, out);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) numbersIn(x, out);
  return out;
}

/** The sizes (mm) of the deterministic card grid: tiny to very large, round and awkward. */
const GRID = [10, 25, 37, 60, 90, 105, 127, 135, 148, 177.8, 210, 297, 305, 420, 594, 800, 1200];

/** The room invariants every layout must satisfy. */
function expectRoom(s: WorkSurface, label: string): void {
  const { card, mat, clearZone: cz } = s;
  const lane = scrapLaneMm(card.w);
  expect(mat.w + EPS, `${label}: mat wider than the room`).toBeGreaterThanOrEqual(s.required.w);
  expect(mat.h + EPS, `${label}: mat taller than the room`).toBeGreaterThanOrEqual(s.required.h);
  expect(rectContains(mat, card), `${label}: mat holds the card`).toBe(true);
  expect(rectContains(mat, s.clearRect), `${label}: mat holds the clear zone`).toBe(true);
  expect(rectContains(s.inner, s.clearRect), `${label}: inner holds the clear zone`).toBe(true);
  const left = card.x - mat.x;
  const right = mat.x + mat.w - (card.x + card.w);
  const top = card.y - mat.y;
  const bottom = mat.y + mat.h - (card.y + card.h);
  const nonScrap = s.handed === 'right' ? left : right;
  const scrap = s.handed === 'right' ? right : left;
  expect(nonScrap + EPS, `${label}: non-scrap side margin`).toBeGreaterThanOrEqual(cz + MAT_MARGIN_MM);
  expect(top + EPS, `${label}: top margin`).toBeGreaterThanOrEqual(cz + MAT_MARGIN_MM);
  expect(bottom + EPS, `${label}: bottom margin`).toBeGreaterThanOrEqual(cz + MAT_MARGIN_MM);
  expect(scrap + EPS, `${label}: scrap side holds the clear zone and the lane`).toBeGreaterThanOrEqual(cz + lane);
  expect(s.scrapLane.rect.w + EPS, `${label}: lane width`).toBeGreaterThanOrEqual(lane);
  expect(rectContains(s.inner, s.scrapLane.rect), `${label}: lane inside the inner room`).toBe(true);
  // the lane starts where the clear zone ends: never over the card or its clear zone
  const lr = s.scrapLane.rect;
  if (s.handed === 'right') expect(lr.x).toBeCloseTo(s.clearRect.x + s.clearRect.w, 9);
  else expect(lr.x + lr.w).toBeCloseTo(s.clearRect.x, 9);
  // cardOnMat and the mat position agree
  expect(mat.x).toBeCloseTo(-s.cardOnMat.x, 9);
  expect(mat.y).toBeCloseTo(-s.cardOnMat.y, 9);
  expect(mat.cx).toBeCloseTo(mat.x + mat.w / 2, 9);
  expect(mat.cy).toBeCloseTo(mat.y + mat.h / 2, 9);
}

describe('mat ladder (design 3.7, amendment Z13 Q2)', () => {
  it('is A4 300x220, A3 450x300, A2 600x450, A1 900x600, A0 1200x900 in landscape', () => {
    expect(WORK_MAT_RUNGS.map((r) => [r.id, r.w, r.h])).toEqual([
      ['A4', 300, 220],
      ['A3', 450, 300],
      ['A2', 600, 450],
      ['A1', 900, 600],
      ['A0', 1200, 900],
    ]);
    for (const r of WORK_MAT_RUNGS) expect(workMatRung(r.index)).toEqual(r);
  });

  it('is strictly monotonic in width, height and area, also past A0 in 150 mm steps', () => {
    let prev = workMatRung(0);
    for (let i = 1; i < 60; i++) {
      const r = workMatRung(i);
      expect(r.index).toBe(i);
      expect(r.w).toBeGreaterThan(prev.w);
      expect(r.h).toBeGreaterThan(prev.h);
      expect(r.w * r.h).toBeGreaterThan(prev.w * prev.h);
      expect(r.w).toBeGreaterThanOrEqual(r.h);
      if (i >= WORK_MAT_RUNGS.length) {
        expect(r.w - prev.w).toBe(WORK_MAT_STEP_MM);
        expect(r.h - prev.h).toBe(WORK_MAT_STEP_MM);
      }
      prev = r;
    }
    expect(workMatRung(5)).toMatchObject({ id: 'A0+150', w: 1350, h: 1050 });
    expect(workMatRung(-3).id).toBe('A4');
  });

  it('every size is a multiple of 5 mm (the card snap and the printed half-lines stay on the mat grid)', () => {
    for (let i = 0; i < 60; i++) {
      const r = workMatRung(i);
      expect(r.w % CARD_SNAP_MM).toBe(0);
      expect(r.h % CARD_SNAP_MM).toBe(0);
    }
  });

  it('a card scaled up never gets a smaller rung', () => {
    let last = -1;
    for (let w = 30; w <= 1500; w += 7) {
      const idx = chooseMatRung(w, w * 1.4).rung.index;
      expect(idx, `5:7 card of width ${w}`).toBeGreaterThanOrEqual(last);
      last = idx;
    }
    let lastSq = -1;
    for (let s = 30; s <= 1500; s += 7) {
      const idx = chooseMatRung(s, s).rung.index;
      expect(idx, `square card of ${s}`).toBeGreaterThanOrEqual(lastSq);
      lastSq = idx;
    }
  });
});

describe('clear zone, lane and required room (DOC-192, DOC-196, design 3.7)', () => {
  it('clear zone is max(8, 0.09 x short side + 1): 12.4 mm on a 5x7, 8 mm on a tiny card', () => {
    expect(clearZoneMm(127, 177.8)).toBeCloseTo(12.43, 2);
    expect(clearZoneMm(177.8, 127)).toBeCloseTo(12.43, 2);
    expect(clearZoneMm(60, 90)).toBe(CLEAR_ZONE_MIN_MM);
    expect(clearZoneMm(500, 600)).toBeCloseTo(46, 9);
  });

  it('lane is 0.6 x the card width; the room adds the 25 mm margin on three sides only', () => {
    expect(scrapLaneMm(127)).toBeCloseTo(76.2, 9);
    const r = requiredRoomMm(127, 177.8);
    const cz = clearZoneMm(127, 177.8);
    expect(r.w).toBeCloseTo(25 + cz + 127 + cz + 76.2, 9);
    expect(r.h).toBeCloseTo(2 * (25 + cz) + 177.8, 9);
  });
});

describe('the mat for every canvas preset', () => {
  // Every preset gets A3 landscape: A4 is for tiny cards only (design 3.7: long side up to 135 mm) and the
  // smallest preset, A6, is 148 mm long. Without that rule A6 and 6x4 in would fit A4 geometrically (checked below).
  const EXPECT: Record<string, { rung: string; orientation: 'landscape' | 'portrait' }> = {
    '5x7-portrait': { rung: 'A3', orientation: 'landscape' },
    '5x7-landscape': { rung: 'A3', orientation: 'landscape' },
    'a6-portrait': { rung: 'A3', orientation: 'landscape' },
    'a6-landscape': { rung: 'A3', orientation: 'landscape' },
    'a5-portrait': { rung: 'A3', orientation: 'landscape' },
    'a5-landscape': { rung: 'A3', orientation: 'landscape' },
    'square-6': { rung: 'A3', orientation: 'landscape' },
    '4x6-landscape': { rung: 'A3', orientation: 'landscape' },
  };

  it('the expectation table covers exactly the presets that exist', () => {
    expect(Object.keys(EXPECT).sort()).toEqual(CANVAS_PRESETS.map((p) => p.id).sort());
  });

  for (const p of CANVAS_PRESETS) {
    for (const hand of HANDS) {
      it(`${p.id} (${hand}) gets ${EXPECT[p.id]?.rung} and the mat holds the card, its clear zone, the margins and the lane`, () => {
        const s = workSurfaceFor(p.widthMm, p.heightMm, hand, 'kraft');
        expect(s.rung.id).toBe(EXPECT[p.id].rung);
        expect(s.orientation).toBe(EXPECT[p.id].orientation);
        expect(s.mat.w).toBe(450);
        expect(s.mat.h).toBe(300);
        expect(s.card).toEqual({ x: 0, y: 0, w: p.widthMm, h: p.heightMm });
        expectRoom(s, `${p.id}/${hand}`);
      });
    }
  }

  it('the 5x7 gets A3 450x300 with the card at 115, 60 from the mat corner (centred vertically, leaning left)', () => {
    const s = workSurfaceFor(127, 177.8, 'right', 'kraft');
    expect(s.rung.id).toBe('A3');
    expect(s.mat).toMatchObject({ w: 450, h: 300, radius: MAT_RADIUS_MM, thick: MAT_THICK_MM });
    expect(s.cardOnMat).toEqual({ x: 115, y: 60 });
    expect(s.mat.x).toBe(-115);
    expect(s.mat.y).toBe(-60);
    expect(s.scrapLane.side).toBe('right');
    // about 61 mm of mat above and below (design 3.7 visibility note), more than the 25 mm margin plus the clear zone
    expect(s.cardOnMat.y).toBeGreaterThan(MAT_MARGIN_MM + s.clearZone);
    // the card leans to the non-scrap side: the left margin is smaller than the right free space
    expect(s.cardOnMat.x).toBeLessThan(s.mat.w - s.card.w - s.cardOnMat.x);
  });

  it('the canvas helper lands on the same rung for every preset at 300 dpi', () => {
    for (const p of CANVAS_PRESETS) {
      const s = workSurfaceForCanvas(canvasFromPreset(p.id), 'right', 'kraft');
      expect(s.rung.id, p.id).toBe(EXPECT[p.id].rung);
    }
  });

  it('A6 and 6x4 in would fit A4 by geometry alone: only the tiny-card rule keeps them on A3', () => {
    for (const id of ['a6-portrait', 'a6-landscape', '4x6-landscape']) {
      const p = CANVAS_PRESETS.find((c) => c.id === id)!;
      const need = requiredRoomMm(p.widthMm, p.heightMm);
      expect(need.w, id).toBeLessThanOrEqual(WORK_MAT_RUNGS[0].w);
      expect(need.h, id).toBeLessThanOrEqual(WORK_MAT_RUNGS[0].h);
      expect(Math.max(p.widthMm, p.heightMm), id).toBeGreaterThan(A4_MAX_CARD_LONG_MM);
    }
  });
});

describe('A4 and portrait mats', () => {
  it('A4 only when the card is tiny AND the room really fits', () => {
    const tiny: [number, number][] = [
      [100, 70],
      [70, 100],
      [135, 95],
      [120, 120],
      [60, 135],
      [135, 135],
      [10, 10],
    ];
    for (const [w, h] of tiny) {
      const s = workSurfaceFor(w, h, 'right', 'kraft');
      expect(s.rung.id, `${w}x${h}`).toBe('A4');
      expectRoom(s, `${w}x${h}`);
    }
  });

  it('every card up to the cap fits A4 (the cap is a safe sufficient rule: no tiny card ever needs a bigger rung)', () => {
    for (let w = 10; w <= A4_MAX_CARD_LONG_MM; w += 5) {
      for (let h = 10; h <= A4_MAX_CARD_LONG_MM; h += 5) {
        for (const hand of HANDS) {
          const s = workSurfaceFor(w, h, hand, 'midnight');
          expect(s.rung.id, `${w}x${h} ${hand}`).toBe('A4');
          expectRoom(s, `${w}x${h} ${hand}`);
        }
      }
    }
  });

  it('a card just over the cap goes to A3 although A4 would still hold it by geometry', () => {
    const w = A4_MAX_CARD_LONG_MM + 1;
    const h = 95;
    const need = requiredRoomMm(w, h);
    expect(need.w).toBeLessThanOrEqual(300);
    expect(need.h).toBeLessThanOrEqual(220);
    expect(workSurfaceFor(w, h, 'right', 'kraft').rung.id).toBe('A3');
  });

  it('portrait only when it fits a smaller rung than landscape', () => {
    // a tall narrow card: A2 landscape (450 high) is too short, A2 portrait (600 high) holds it, A1 landscape would be the next landscape fit
    const tall = workSurfaceFor(100, 420, 'right', 'kraft');
    expect(tall.orientation).toBe('portrait');
    expect(tall.rung.id).toBe('A2');
    expect(tall.mat.w).toBe(450);
    expect(tall.mat.h).toBe(600);
    expectRoom(tall, 'tall');
    // every portrait pick is a strictly smaller rung than the first landscape fit
    for (const w of GRID) {
      for (const h of GRID) {
        const pick = chooseMatRung(w, h);
        if (pick.orientation !== 'portrait') continue;
        const need = requiredRoomMm(w, h);
        for (let i = 0; i <= pick.rung.index; i++) {
          if (i === 0 && Math.max(w, h) > A4_MAX_CARD_LONG_MM) continue;
          const r = workMatRung(i);
          expect(r.w >= need.w - EPS && r.h >= need.h - EPS, `${w}x${h}: landscape rung ${r.id} must not fit`).toBe(false);
        }
      }
    }
    // and a wide card never turns portrait
    expect(workSurfaceFor(400, 100, 'right', 'kraft').orientation).toBe('landscape');
  });

  it('a card too big for A0 grows in 150 mm steps and the mat still holds the room', () => {
    const s = workSurfaceFor(1200, 1200, 'right', 'kraft');
    expect(s.rung.index).toBeGreaterThan(4);
    expect(s.rung.id.startsWith('A0+')).toBe(true);
    expectRoom(s, '1200 square');
  });
});

describe('the whole grid of card sizes', () => {
  it('holds the room, snaps to 5 mm, mirrors for the left hand and stays finite', () => {
    for (const w of GRID) {
      for (const h of GRID) {
        const r = workSurfaceFor(w, h, 'right', 'kraft');
        const l = workSurfaceFor(w, h, 'left', 'kraft');
        const label = `${w}x${h}`;
        expectRoom(r, `${label} right`);
        expectRoom(l, `${label} left`);
        for (const n of numbersIn(r).concat(numbersIn(l))) expect(Number.isFinite(n), label).toBe(true);
        // vertical snap: a multiple of 5 whenever the margins leave 5 mm of play
        const edge = MAT_MARGIN_MM + r.clearZone;
        const yLo = edge;
        const yHi = r.mat.h - h - edge;
        if (yHi - yLo >= CARD_SNAP_MM) expect(r.cardOnMat.y % CARD_SNAP_MM, `${label} y`).toBe(0);
        // horizontal snap: the distance to the mat edge on the non-scrap side
        const mLo = edge;
        const mHi = r.mat.w - w - r.clearZone - scrapLaneMm(w);
        const mr = r.cardOnMat.x;
        const ml = l.mat.w - w - l.cardOnMat.x;
        if (mHi - mLo >= CARD_SNAP_MM) {
          expect(mr % CARD_SNAP_MM, `${label} x right`).toBe(0);
          expect(ml % CARD_SNAP_MM, `${label} x left`).toBe(0);
        }
        // left is the exact mirror of right
        expect(l.rung.id).toBe(r.rung.id);
        expect(l.orientation).toBe(r.orientation);
        expect(l.cardOnMat.y).toBe(r.cardOnMat.y);
        expect(ml).toBe(mr);
      }
    }
  });
});

describe('left-handed mirrors the scrap lane (DOC-196)', () => {
  for (const p of CANVAS_PRESETS) {
    it(`${p.id}: lane, card offset and inner room are mirrored about the mat centre line`, () => {
      const r = workSurfaceFor(p.widthMm, p.heightMm, 'right', 'holiday');
      const l = workSurfaceFor(p.widthMm, p.heightMm, 'left', 'holiday');
      expect(r.scrapLane.side).toBe('right');
      expect(l.scrapLane.side).toBe('left');
      expect(l.mat.w).toBe(r.mat.w);
      expect(l.mat.h).toBe(r.mat.h);
      // card x on the mat mirrors
      expect(l.cardOnMat.x).toBeCloseTo(r.mat.w - r.card.w - r.cardOnMat.x, 9);
      expect(l.cardOnMat.y).toBe(r.cardOnMat.y);
      // lane rect: distance from its outer end to the mat edge is the same on each side
      const rr = r.scrapLane.rect;
      const ll = l.scrapLane.rect;
      expect(ll.w).toBeCloseTo(rr.w, 9);
      expect(ll.h).toBeCloseTo(rr.h, 9);
      expect(ll.y).toBeCloseTo(rr.y, 9);
      expect(ll.x - l.mat.x).toBeCloseTo(0, 9);
      expect(r.mat.x + r.mat.w - (rr.x + rr.w)).toBeCloseTo(0, 9);
      // the lane is on the opposite side of the card on each
      expect(rr.x).toBeGreaterThanOrEqual(r.card.x + r.card.w);
      expect(ll.x + ll.w).toBeLessThanOrEqual(l.card.x);
      // the margin-free side is the lane side
      expect(r.inner.x).toBeCloseTo(r.mat.x + MAT_MARGIN_MM, 9);
      expect(l.inner.x).toBeCloseTo(l.mat.x, 9);
      expect(l.inner.x + l.inner.w).toBeCloseTo(l.mat.x + l.mat.w - MAT_MARGIN_MM, 9);
      expect(r.inner.x + r.inner.w).toBeCloseTo(r.mat.x + r.mat.w, 9);
    });
  }

  it('anything other than left is the right hand', () => {
    expect(workSurfaceFor(127, 177.8, 'sideways' as Handedness, 'kraft')).toEqual(workSurfaceFor(127, 177.8, 'right', 'kraft'));
  });
});

describe('determinism (G12: constant seeds, no randomness, no clock)', () => {
  it('the same input gives the same output, for every look, hand and preset', () => {
    for (const look of WORK_LOOKS) {
      for (const hand of HANDS) {
        for (const p of CANVAS_PRESETS) {
          const a = workSurfaceFor(p.widthMm, p.heightMm, hand, look);
          const b = workSurfaceFor(p.widthMm, p.heightMm, hand, look);
          expect(JSON.stringify(a)).toBe(JSON.stringify(b));
          expect(a).toEqual(b);
          expect(a).not.toBe(b);
        }
      }
    }
  });

  it('the source uses no random numbers, no clock and imports nothing but types', () => {
    const sources = import.meta.glob<string>('../workSurface.ts', { query: '?raw', import: 'default', eager: true });
    const text = Object.values(sources)[0];
    expect(text).toBeTruthy();
    expect(text).not.toMatch(/Math\.random|Date\.now|new Date|performance\.now|crypto\./);
    const imports = text.split('\n').filter((line) => /^\s*import\b/.test(line));
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) expect(line, line).toMatch(/^import type .* from '\.\.\/model\/[a-z]+';$/);
  });
});

describe('the pan limit (Q4) and Show the whole desk (Q3)', () => {
  it('is the mat inflated by max(100 mm, half the short mat side) and contains the mat, the card and the clear zone', () => {
    for (const p of CANVAS_PRESETS) {
      for (const hand of HANDS) {
        const s = workSurfaceFor(p.widthMm, p.heightMm, hand, 'kraft');
        const d = Math.max(PAN_MARGIN_MIN_MM, 0.5 * Math.min(s.mat.w, s.mat.h));
        expect(s.panLimit.x).toBeCloseTo(s.mat.x - d, 9);
        expect(s.panLimit.y).toBeCloseTo(s.mat.y - d, 9);
        expect(s.panLimit.w).toBeCloseTo(s.mat.w + 2 * d, 9);
        expect(s.panLimit.h).toBeCloseTo(s.mat.h + 2 * d, 9);
        expect(rectContains(s.panLimit, s.mat)).toBe(true);
        expect(rectContains(s.panLimit, s.card)).toBe(true);
        expect(rectContains(s.panLimit, s.clearRect)).toBe(true);
      }
    }
    // A3: half the short side is 150 mm, more than 100
    expect(workSurfaceFor(127, 177.8, 'right', 'kraft').panLimit.w).toBe(450 + 300);
    // A4: half the short side is 110 mm, still more than 100
    const a4 = workSurfaceFor(100, 70, 'right', 'kraft');
    expect(a4.panLimit.w).toBe(300 + 220);
  });

  it('contains the mat for every size on the grid', () => {
    for (const w of GRID) {
      for (const h of GRID) {
        const s = workSurfaceFor(w, h, 'right', 'kraft');
        expect(rectContains(s.panLimit, s.mat), `${w}x${h}`).toBe(true);
        expect(s.panLimit.w).toBeGreaterThan(s.mat.w);
        expect(s.panLimit.h).toBeGreaterThan(s.mat.h);
      }
    }
  });

  it('clampToPanLimit keeps inside points and pulls outside points to the edge', () => {
    const s = workSurfaceFor(127, 177.8, 'right', 'kraft');
    expect(clampToPanLimit(s, { x: 60, y: 90 })).toEqual({ x: 60, y: 90 });
    const far = clampToPanLimit(s, { x: 1e6, y: -1e6 });
    expect(far).toEqual({ x: s.panLimit.x + s.panLimit.w, y: s.panLimit.y });
    const c = clampToPanLimit(s, { x: -1e6, y: 1e6 });
    expect(c).toEqual({ x: s.panLimit.x, y: s.panLimit.y + s.panLimit.h });
  });

  it('the fit view (card centre) and the whole-desk view are never blocked by the limit', () => {
    for (const p of CANVAS_PRESETS) {
      const s = workSurfaceFor(p.widthMm, p.heightMm, 'right', 'midnight');
      const centre = { x: s.card.w / 2, y: s.card.h / 2 };
      expect(clampToPanLimit(s, centre)).toEqual(centre);
      const whole = showWholeDeskRect(s);
      expect(rectContains(whole, s.mat)).toBe(true);
      expect(whole.w).toBeGreaterThan(s.mat.w);
      expect(rectContains(s.panLimit, whole)).toBe(true);
      const wc = { x: whole.x + whole.w / 2, y: whole.y + whole.h / 2 };
      expect(clampToPanLimit(s, wc)).toEqual(wc);
    }
  });
});

describe('looks: mat and table pairing (design 3.8, amendment Z14)', () => {
  it('the look list is exactly the UI themes', () => {
    expect([...WORK_LOOKS].sort()).toEqual(UI_THEMES.map((t) => t.id).sort());
    expect(Object.keys(WORK_LOOK_PAIRING).sort()).toEqual([...WORK_LOOKS].sort());
    expect(Object.keys(LEGACY_VIEWPORT_DESK).sort()).toEqual([...WORK_LOOKS].sort());
  });

  it('every look returns a table kind, a mat colour and a print colour, all finite and inside 0..1', () => {
    for (const look of WORK_LOOKS) {
      const s = workSurfaceFor(127, 177.8, 'right', look);
      expect(s.look).toBe(look);
      expect(['wood', 'laminate', 'bench']).toContain(s.table.kind);
      for (const c of [s.mat.colour, s.mat.ink, s.table.colour]) {
        expect(c).toHaveLength(3);
        for (const v of c) {
          expect(Number.isFinite(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
      expect(Number.isInteger(s.mat.seed) && s.mat.seed >= 0 && s.mat.seed <= 0xffff, `${look} mat seed`).toBe(true);
      expect(Number.isInteger(s.table.seed) && s.table.seed >= 0 && s.table.seed <= 0xffff, `${look} table seed`).toBe(true);
      expect(s.mat.lineMm).toBe(MAT_LINE_MM);
      expect(s.mat.boldMm).toBe(MAT_BOLD_MM);
    }
  });

  it('follows the pairing table: kraft green on laminate, construction green on oak, newsprint dark grey on grey laminate, holiday burgundy on oak, midnight black on a dark bench, corkboard sage on walnut', () => {
    const t = (look: string) => workSurfaceFor(127, 177.8, 'right', look).table;
    const m = (look: string) => workSurfaceFor(127, 177.8, 'right', look).mat.colour;
    expect(t('kraft')).toMatchObject({ kind: 'laminate', family: 'laminate' });
    expect(t('construction')).toMatchObject({ kind: 'wood', variant: 'oak', family: 'wood' });
    expect(t('newsprint')).toMatchObject({ kind: 'laminate', variant: 'melamine-grey' });
    expect(t('holiday')).toMatchObject({ kind: 'wood', variant: 'oak' });
    expect(t('midnight')).toMatchObject({ kind: 'bench', variant: 'bench-dark', family: 'paint' });
    expect(t('corkboard')).toMatchObject({ kind: 'wood', variant: 'walnut' });
    // Kraft is NOT wood (its chrome is walnut planks); the two green looks share the classic mat green
    expect(t('kraft').kind).not.toBe('wood');
    expect(m('kraft')).toEqual([0.17, 0.33, 0.28]);
    expect(m('construction')).toEqual([0.17, 0.33, 0.28]);
    // green looks: the red channel is the weakest; burgundy: red dominates; black: nearly black; sage and grey: in between
    const burg = m('holiday');
    expect(burg[0]).toBeGreaterThan(burg[1] * 2);
    expect(luminance(m('midnight'))).toBeLessThan(0.01);
    const lumNews = luminance(m('newsprint'));
    expect(lumNews).toBeGreaterThan(luminance(m('midnight')));
    expect(lumNews).toBeLessThan(luminance(m('corkboard')));
    // Newsprint had no work-surface texture (flat studio grey): the grey laminate keeps that grey as its mean colour
    expect(t('newsprint').colour).toEqual(LEGACY_STUDIO_GREY);
  });

  it('the mat never shares a family with its table, and families stay inside the known set', () => {
    for (const look of WORK_LOOKS) {
      const s = workSurfaceFor(127, 177.8, 'right', look);
      expect(s.mat.family).toBe('mat');
      expect(s.table.family).not.toBe('mat');
      expect(WORK_FAMILIES).toContain(s.mat.family);
      expect(WORK_FAMILIES).toContain(s.table.family);
    }
  });

  it('the mat reads against its table: relative luminance contrast of at least 1.3 in every look', () => {
    for (const look of WORK_LOOKS) {
      const s = workSurfaceFor(127, 177.8, 'right', look);
      const a = luminance(s.mat.colour) + 0.05;
      const b = luminance(s.table.colour) + 0.05;
      expect(Math.max(a, b) / Math.min(a, b), look).toBeGreaterThanOrEqual(1.3);
    }
  });

  it('the printed lines read against the mat in every look', () => {
    for (const look of WORK_LOOKS) {
      const s = workSurfaceFor(127, 177.8, 'right', look);
      const a = luminance(s.mat.ink) + 0.05;
      const b = luminance(s.mat.colour) + 0.05;
      expect(Math.max(a, b) / Math.min(a, b), look).toBeGreaterThanOrEqual(2);
    }
  });

  it('geometry does not depend on the look; only colours, kinds and seeds do', () => {
    const base = workSurfaceFor(148, 210, 'right', 'kraft');
    for (const look of WORK_LOOKS) {
      const s = workSurfaceFor(148, 210, 'right', look);
      expect(s.mat).toMatchObject({ x: base.mat.x, y: base.mat.y, w: base.mat.w, h: base.mat.h });
      expect(s.panLimit).toEqual(base.panLimit);
      expect(s.scrapLane).toEqual(base.scrapLane);
      expect(s.cardOnMat).toEqual(base.cardOnMat);
    }
  });

  it('an unknown look is kraft, like the old viewportDesk() fell back to the green mat', () => {
    expect(workLookOf('nope')).toBe('kraft');
    expect(workSurfaceFor(127, 177.8, 'right', '').look).toBe('kraft');
    expect(workSurfaceFor(127, 177.8, 'right', 'nope').mat.colour).toEqual(WORK_LOOK_PAIRING.kraft.mat.colour);
  });

  it('no plank seam row lies on a mat or card edge (the old table put a seam on the card edge)', () => {
    for (const look of WORK_LOOKS) {
      for (const p of CANVAS_PRESETS) {
        for (const hand of HANDS) {
          const s = workSurfaceFor(p.widthMm, p.heightMm, hand, look);
          const P = TABLE_PLANK_PITCH_MM;
          expect(s.table.plankPitch).toBe(P);
          // mat-local y (up from the lower-left corner) of the four horizontal edges
          const edges = [0, s.mat.h, s.mat.h - s.cardOnMat.y, s.mat.h - s.cardOnMat.y - s.card.h];
          for (const e of edges) {
            const r = (((e + s.table.offset.y) % P) + P) % P;
            expect(Math.min(r, P - r), `${look} ${p.id} ${hand} edge ${e}`).toBeGreaterThanOrEqual(TABLE_SEAM_CLEAR_MM);
          }
          expect(Number.isFinite(s.table.offset.x) && Number.isFinite(s.table.offset.y)).toBe(true);
        }
      }
    }
  });
});

describe('surfaceAt, matSdf and the print space', () => {
  const s = workSurfaceFor(127, 177.8, 'right', 'kraft');
  const { mat } = s;

  it('the card, the clear zone and the mat centre are on the mat; far away is table', () => {
    expect(surfaceAt(s, { x: 63, y: 88 })).toBe('mat');
    expect(surfaceAt(s, { x: 0, y: 0 })).toBe('mat');
    expect(surfaceAt(s, { x: mat.cx, y: mat.cy })).toBe('mat');
    expect(surfaceAt(s, { x: mat.x - 1, y: mat.cy })).toBe('table');
    expect(surfaceAt(s, { x: mat.cx, y: mat.y + mat.h + 0.5 })).toBe('table');
    expect(surfaceAt(s, { x: 1e5, y: -1e5 })).toBe('table');
    expect(surfaceAt(s, { x: Number.NaN, y: 0 })).toBe('table');
  });

  it('matSdf is negative inside, zero on the edge, positive outside, and the corner is rounded by 8 mm', () => {
    expect(matSdf(s, { x: mat.cx, y: mat.cy })).toBeCloseTo(-mat.h / 2, 9);
    expect(matSdf(s, { x: mat.x, y: mat.cy })).toBeCloseTo(0, 9);
    expect(matSdf(s, { x: mat.x + mat.w, y: mat.cy })).toBeCloseTo(0, 9);
    expect(matSdf(s, { x: mat.cx, y: mat.y })).toBeCloseTo(0, 9);
    expect(matSdf(s, { x: mat.cx, y: mat.y - 10 })).toBeCloseTo(10, 9);
    // the sharp corner is outside a rounded one by r (sqrt2 - 1)
    expect(matSdf(s, { x: mat.x, y: mat.y })).toBeCloseTo(MAT_RADIUS_MM * (Math.SQRT2 - 1), 9);
    expect(surfaceAt(s, { x: mat.x + 1, y: mat.y + 1 })).toBe('table');
    expect(surfaceAt(s, { x: mat.x + MAT_RADIUS_MM, y: mat.y + MAT_RADIUS_MM })).toBe('mat');
    // a point on the rounded arc itself is on the edge
    const k = MAT_RADIUS_MM * (1 - Math.SQRT1_2);
    expect(matSdf(s, { x: mat.x + k, y: mat.y + k })).toBeCloseTo(0, 9);
  });

  it('matSdf is 1-Lipschitz along a line (a true distance bound)', () => {
    let prev = matSdf(s, { x: mat.x - 50, y: mat.y - 50 });
    for (let i = 1; i <= 400; i++) {
      const p = { x: mat.x - 50 + i * 1.25, y: mat.y - 50 + i * 0.9 };
      const v = matSdf(s, p);
      expect(Math.abs(v - prev)).toBeLessThanOrEqual(Math.hypot(1.25, 0.9) + 1e-9);
      prev = v;
    }
  });

  it('the print origin is the lower-left corner: an A3 mat reads 0 to 450 mm across and 0 to 300 up', () => {
    expect(matLocal(s, { x: mat.x, y: mat.y + mat.h })).toEqual({ x: 0, y: 0 });
    expect(matLocal(s, { x: mat.x + mat.w, y: mat.y })).toEqual({ x: 450, y: 300 });
    expect(mat.origin).toEqual({ x: mat.x, y: mat.y + mat.h });
    // the card's top-left is 115 right and 240 up
    expect(matLocal(s, { x: 0, y: 0 })).toEqual({ x: 115, y: 240 });
  });
});

describe('every number is finite (no NaN anywhere)', () => {
  it('for bad inputs too: NaN, infinity, zero and negative sizes are made safe', () => {
    const bad = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -50, 1e9];
    for (const w of bad) {
      for (const h of [127, ...bad]) {
        for (const hand of HANDS) {
          const s = workSurfaceFor(w, h, hand, 'kraft');
          for (const n of numbersIn(s)) expect(Number.isFinite(n), `${w}x${h}`).toBe(true);
          expectRoom(s, `${w}x${h}`);
        }
      }
    }
  });

  it('for every look, preset and hand', () => {
    for (const look of WORK_LOOKS) {
      for (const p of CANVAS_PRESETS) {
        for (const hand of HANDS) {
          const s = workSurfaceFor(p.widthMm, p.heightMm, hand, look);
          for (const n of numbersIn(s)) expect(Number.isFinite(n), `${look} ${p.id} ${hand}`).toBe(true);
        }
      }
    }
  });

  it('rect helpers are exact', () => {
    const r = { x: 1, y: 2, w: 3, h: 4 };
    expect(inflateRect(r, 1)).toEqual({ x: 0, y: 1, w: 5, h: 6 });
    expect(rectContains(inflateRect(r, 1), r)).toBe(true);
    expect(rectContains(r, inflateRect(r, 1))).toBe(false);
  });
});

describe('constants of design 3.7', () => {
  it('match the spec', () => {
    expect(MAT_RADIUS_MM).toBe(8);
    expect(MAT_THICK_MM).toBe(3);
    expect(MAT_LINE_MM).toBe(0.3);
    expect(MAT_BOLD_MM).toBe(0.55);
    expect(MAT_MARGIN_MM).toBe(25);
    expect(CARD_SNAP_MM).toBe(5);
    expect(TABLE_PLANK_PITCH_MM).toBe(120);
    expect(TABLE_SEAM_CLEAR_MM).toBe(6);
  });

  it('snaps the card to the NEAREST 5 mm line, not the one below', () => {
    // vertical room (300 - 174.6) / 2 = 62.7 mm: the nearest multiple of 5 is 65 (a floor would give 60)
    const s = workSurfaceFor(127, 174.6, 'right', 'kraft');
    expect(s.rung.id).toBe('A3');
    expect(s.cardOnMat.y).toBe(65);
    expect(s.cardOnMat.x % CARD_SNAP_MM).toBe(0);
  });
});

describe('replacing today\'s desk (mapping from the old surface kinds)', () => {
  it('names the old desk kind of every look and falls back to the cutting mat', () => {
    expect(LEGACY_VIEWPORT_DESK).toEqual({
      kraft: 'cutting-mat',
      construction: 'cutting-mat',
      newsprint: 'none',
      holiday: 'linen',
      midnight: 'felt',
      corkboard: 'kraft-desk',
    });
    expect(legacyDeskFor('kraft')).toBe('cutting-mat');
    expect(legacyDeskFor('unknown')).toBe('cutting-mat');
  });

  it('looks that had the green cutting mat keep a green mat', () => {
    for (const look of WORK_LOOKS) {
      if (LEGACY_VIEWPORT_DESK[look] !== 'cutting-mat') continue;
      const c = workSurfaceFor(127, 177.8, 'right', look).mat.colour;
      expect(c[1], look).toBeGreaterThan(c[0]);
      expect(c[1], look).toBeGreaterThan(c[2]);
    }
  });

  it('equals Viewport.tsx VIEWPORT_DESK while that table still exists (retires itself when W1 deletes it)', () => {
    const sources = import.meta.glob<string>('../../ui/viewport/Viewport.tsx', { query: '?raw', import: 'default', eager: true });
    const text = Object.values(sources)[0] ?? '';
    const block = /const VIEWPORT_DESK[^=]*=\s*\{([^}]*)\}/.exec(text);
    if (!block) return; // W1 removed it: nothing left to drift from
    const found: Record<string, string> = {};
    for (const m of block[1].matchAll(/(\w+):\s*'([a-z-]+)'/g)) found[m[1]] = m[2];
    expect(found).toEqual(LEGACY_VIEWPORT_DESK);
  });
});

describe('custom card sizes (amendment Z8)', () => {
  // CANVAS_PRESETS tops out at A5 / 5x7 landscape and there is no custom-size path, so a 12 x 16 in card is not a
  // case today. The function itself is total (see the grid tests above); this checks the rule once sizes arrive.
  // Flip the flag when a custom-size path lands (and add the whole-frame frame-size cap that Z8 asks for first).
  const CUSTOM_CARD_SIZES_EXIST = false;
  it.skipIf(!CUSTOM_CARD_SIZES_EXIST)('Z8 (skipped: custom card sizes are not a case today): a 12 x 16 in card (304.8 x 406.4 mm) gets a mat of A2 or larger that holds it', () => {
    // The design text says A2; the stated formulas give A1 (the card needs 570 x 513 mm of room and A2 is 600 x 450),
    // so the check is "at least A2" and the exact rung is the owner's call when custom sizes land.
    const s = workSurfaceFor(304.8, 406.4, 'right', 'kraft');
    expect(s.rung.index).toBeGreaterThanOrEqual(2);
    expectRoom(s, '12x16 in');
  });
});
