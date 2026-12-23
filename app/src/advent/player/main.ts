/**
 * The page a receiver opens: the card on brown paper, with its doors. Built into one self-contained file (adventPlugin.ts,
 * page.ts): it loads nothing from anywhere. The day comes from the receiver's own clock; it is never asked for and never sent.
 * It draws only while something moves. With "reduce motion" nothing swings, shakes or falls.
 */
import { daysUntil, doorDay, openOn, todayDay, type Day } from '../../model/advent';
import type { PageData, PageDoor } from '../page';
import { COME_MS, doorFinger, handFor, Holding, received, type Grab } from '../../hands/received';

type Pt = [number, number];
type Img = HTMLImageElement;

interface Leaf {
  o: Pt;
  U: Pt;
  V: Pt;
  L: number;
  H: number;
  face: HTMLCanvasElement;
  back: HTMLCanvasElement;
}
interface Door {
  d: PageDoor;
  leaves: Leaf[];
  /** Angle now, the speed it swings at, and where it is going. */
  a: number;
  va: number;
  to: number;
  opened: boolean;
  peeked: boolean;
  tries: number;
  /** Seconds until the hand is there, and whether a hand moves it at all. */
  wait: number;
  byHand: boolean;
  /** A running act: rattle, peek with eyes, peek. */
  act: null | { kind: 'rattle' | 'eyes' | 'peek'; t: number };
  slip: null | { pic: number; t: number };
  /** Intro: how much of the cut is made, and how far the number has dropped. */
  cut: number;
  drop: number;
  button: HTMLButtonElement;
}

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const load = (src: string) =>
  new Promise<Img>((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => fail(new Error('a picture did not load'));
    img.src = src;
  });
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const nth = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const long = (d: Day) => new Date(d[0], d[1] - 1, d[2]).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
const words = (s?: string) => (s ? new TextDecoder().decode(Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0))) : '');

function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EYE = 520; // how far away the eye is, mm
const BENT = 0.17; // a door that has been open never lies flat again
const TAP = 44; // no door is tapped smaller than about this, css px

async function start(): Promise<void> {
  const data = JSON.parse(el('data').textContent!) as PageData;
  const paintHand = data.hands && !matchMedia('(prefers-reduced-motion: reduce)').matches ? await received(data.hands).catch(() => null) : null;
  const holding = paintHand && new Holding(data.hands!.left, paintHand);
  const pics = await Promise.all(data.pics.map(load));
  const stage = el('stage');
  const canvas = el<HTMLCanvasElement>('c');
  const hint = el('hint');
  const said = el('said');
  const tell = (s: string) => (said.textContent = s);
  const ctx = canvas.getContext('2d')!;
  const { w: W, h: H } = data;
  const careless = Math.max(0, 1 - data.skill * 2);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // --- the day --------------------------------------------------------------------------------------------------------------------
  const N = data.doors.length;
  const due = () => openOn(data.date, N, todayDay());
  const KEY = `advent.${data.id}`;
  let kept: { open?: number[]; peeked?: number[]; seen?: boolean } = {};
  try {
    kept = JSON.parse(localStorage.getItem(KEY) ?? '{}') as typeof kept;
  } catch {
    /* a browser that keeps nothing: the doors are shut again next time */
  }

  // --- the doors ------------------------------------------------------------------------------------------------------------------
  const PPM = pics[data.front].naturalWidth / W;
  /** The back of a door: the card's own paper; the print showing through a little, and the glue that holds the number. */
  const paperBack = (face: HTMLCanvasElement, d: PageDoor, o: Pt, U: Pt, V: Pt, Hh: number) => {
    const c = document.createElement('canvas');
    c.width = face.width;
    c.height = face.height;
    const g = c.getContext('2d')!;
    const sheet = pics[data.back];
    const r = rng(d.day * 331);
    const sw = Math.min(sheet.naturalWidth, c.width);
    const sh = Math.min(sheet.naturalHeight, c.height);
    g.drawImage(sheet, r() * (sheet.naturalWidth - sw), r() * (sheet.naturalHeight - sh), sw, sh, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'multiply';
    g.globalAlpha = 0.1;
    g.drawImage(face, 0, 0);
    g.globalAlpha = 1;
    const k = c.height / Hh; // px per mm
    const [x0, y0, x1, y1] = d.num.box;
    const from: Pt = [(x0 + x1) / 2 - o[0], (y0 + y1) / 2 - o[1]];
    const gu = (from[0] * U[0] + from[1] * U[1]) * k;
    const gv = (from[0] * V[0] + from[1] * V[1] + Hh / 2) * k;
    // the paper has drunk the glue: a darker, uneven patch
    for (let i = 0; i < 9; i++) {
      const rad = (x1 - x0) * k * (0.14 + r() * 0.2);
      g.fillStyle = 'rgba(150,122,80,.11)';
      g.beginPath();
      g.ellipse(gu + (r() - 0.5) * (x1 - x0) * k * 0.55, gv + (r() - 0.5) * (y1 - y0) * k * 0.55, rad, rad * (0.55 + r() * 0.5), r() * 3, 0, 7);
      g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    return c;
  };
  const leaf = (d: PageDoor, o: Pt, U: Pt, V: Pt, L: number, Hh: number, poly: Pt[]): Leaf => {
    const face = document.createElement('canvas');
    face.width = Math.max(2, Math.round(L * PPM));
    face.height = Math.max(2, Math.round(Hh * PPM));
    const g = face.getContext('2d')!;
    g.setTransform(PPM * U[0], PPM * V[0], PPM * U[1], PPM * V[1], -PPM * (o[0] * U[0] + o[1] * U[1]), PPM * (-(o[0] * V[0] + o[1] * V[1]) + Hh / 2));
    g.beginPath();
    poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.clip();
    g.drawImage(pics[data.front], 0, 0, W, H);
    const [x0, y0, x1, y1] = d.num.box;
    g.drawImage(pics[d.num.pic], x0, y0, x1 - x0, y1 - y0);
    return { o, U, V, L, H: Hh, face, back: paperBack(face, d, o, U, V, Hh) };
  };
  const leavesOf = (d: PageDoor): Leaf[] => {
    const [p0, p1, p2, p3] = d.poly;
    const x0 = Math.min(p0[0], p3[0]);
    const x1 = Math.max(p1[0], p2[0]);
    const y0 = Math.min(p0[1], p1[1]);
    const y1 = Math.max(p2[1], p3[1]);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const all = d.poly as Pt[];
    switch (d.hinge) {
      case 'left':
        return [leaf(d, [x0, cy], [1, 0], [0, 1], x1 - x0, y1 - y0, all)];
      case 'right':
        return [leaf(d, [x1, cy], [-1, 0], [0, 1], x1 - x0, y1 - y0, all)];
      case 'top':
        return [leaf(d, [cx, y0], [0, 1], [1, 0], y1 - y0, x1 - x0, all)];
      case 'bottom':
        return [leaf(d, [cx, y1], [0, -1], [1, 0], y1 - y0, x1 - x0, all)];
      case 'double': {
        const a: Pt = [(p0[0] + p1[0]) / 2, p0[1]];
        const b: Pt = [(p2[0] + p3[0]) / 2, p2[1]];
        return [leaf(d, [x0, cy], [1, 0], [0, 1], cx - x0, y1 - y0, [p0 as Pt, a, b, p3 as Pt]), leaf(d, [x1, cy], [-1, 0], [0, 1], x1 - cx, y1 - y0, [a, p1 as Pt, p2 as Pt, b])];
      }
    }
  };

  // not flat back: it stands, so that it does not lie over the number next door
  const openAngle = (d: PageDoor) => (d.hinge === 'double' ? 2.25 : d.hinge === 'top' ? 2.6 : 1.9 + ((d.day * 7) % 10) * 0.025);
  const boxEl = el('doors');
  const doors: Door[] = data.doors.map((d) => {
    const opened = !!kept.open?.includes(d.day);
    const button = document.createElement('button');
    button.type = 'button';
    boxEl.append(button);
    const made = kept.seen || calm ? 1 : 0;
    return { d, leaves: leavesOf(d), a: opened ? openAngle(d) : 0, va: 0, to: opened ? openAngle(d) : 0, opened, peeked: !!kept.peeked?.includes(d.day), tries: 0, wait: 0, byHand: false, act: null, slip: null, cut: made, drop: made, button };
  });
  const keep = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ open: doors.filter((q) => q.opened).map((q) => q.d.day), peeked: doors.filter((q) => q.peeked).map((q) => q.d.day), seen: true }));
    } catch {
      /* see above */
    }
  };

  // --- what happens ---------------------------------------------------------------------------------------------------------------
  const INTRO = 2.4 + N * 0.05;
  let intro = kept.seen || calm ? -1 : 0;
  let lift: { q: Door; t: number; shut: boolean } | null = null;
  const isLast = (q: Door) => q.d.day === N;
  let evening = doors.some((q) => isLast(q) && q.opened) ? 1 : 0;
  let time = 0;
  /** Seconds left of what only decorates: the waiting door's twitch, candle flicker, falling snow. Then the page is still. */
  let life = calm ? 0 : 9;
  let autoLift: { q: Door; in: number } | null = null;

  const say = () => {
    const n = due();
    const today = doors.find((q) => q.d.day === n);
    const now = todayDay();
    if (intro >= 0 || doors.some((q) => isLast(q) && q.opened)) hint.textContent = '';
    else if (n === 0) hint.textContent = `The first door opens on ${long(doorDay(data.date, N, 1))}.`;
    else if (doors.every((q) => q.opened)) hint.textContent = 'All open.';
    else if (today && !today.opened) hint.textContent = n === N && daysUntil(data.date, now) === 0 ? 'Today is the day. The big door.' : `The ${nth(now[2])}. One door is waiting.`;
    else hint.textContent = n < N ? 'Come back tomorrow.' : 'There are doors you have not opened yet.';
  };
  const names = () => {
    const n = due();
    for (const q of doors) q.button.setAttribute('aria-label', `Door ${q.d.label}, ${q.opened ? 'open. Press Enter to look, Backspace to shut it' : q.d.day <= n ? 'ready to open' : `opens ${long(doorDay(data.date, N, q.d.day))}`}`);
  };

  /** An open door is pushed shut, or open again. */
  const push = (q: Door) => {
    q.to = q.to > 1 ? BENT : openAngle(q.d);
    q.byHand = true;
    q.wait = holding ? COME_MS / 1000 : 0;
  };
  const open = (q: Door) => {
    q.opened = true;
    q.to = openAngle(q.d);
    q.va = 2.2;
    // (the hand comes first)
    q.byHand = true;
    q.wait = holding ? COME_MS / 1000 : 0;
    q.slip = null;
    q.act = null;
    if (calm) q.a = q.to;
    else if (q.d.kind === 'candle') life = Math.max(life, 7);
    if (!calm && isLast(q)) life = Math.max(life, 16);
    if (q.d.big !== undefined) autoLift = { q, in: calm ? 0.05 : 1.1 };
    tell(`Door ${q.d.label} is open. ${words(q.d.say)}`);
    keep();
    names();
    say();
  };
  const notYet = (q: Door) => `Not yet. This door opens ${long(doorDay(data.date, N, q.d.day))}.`;
  const refuse = (q: Door) => {
    if (q.act) return;
    q.tries++;
    for (const o of doors) if (o !== q) o.slip = null;
    if (q.peeked || q.tries % 3 === 1) {
      q.act = { kind: 'rattle', t: 0 };
      q.slip = { pic: data.until[q.d.day - 1], t: 0 };
      tell(notYet(q));
    } else if (q.tries % 3 === 2) {
      q.act = { kind: 'eyes', t: 0 };
      q.slip = { pic: data.refusals[[3, 2, 0, 4][q.d.day % 4]], t: calm ? 0 : -0.55 };
      tell(`Somebody looks out. ${notYet(q)}`);
    } else {
      q.act = { kind: 'rattle', t: 0 };
      q.slip = { pic: data.peek, t: 0 };
      tell('If you really must, hold the door down to peek.');
    }
  };
  const peek = (q: Door) => {
    q.peeked = q.byHand = true;
    q.slip = null;
    q.act = { kind: 'peek', t: 0 };
    tell(`You peeked. ${words(q.d.say)}`);
    keep();
    run();
  };
  const mayPeek = (q: Door) => !q.opened && !q.peeked && q.d.day > due() && q.tries >= 3;
  const tap = (q: Door) => {
    if (lift) lift.shut = true;
    else if (q.opened) {
      lift = { q, t: calm ? 1 : 0, shut: false };
      q.to = openAngle(q.d);
      tell(words(q.d.say));
    } else if (q.d.day <= due()) open(q);
    else refuse(q);
    run();
  };

  // --- drawing --------------------------------------------------------------------------------------------------------------------
  let zoom = 1;
  let off: Pt = [0, 0];
  let size: Pt = [1, 1];
  // where doors would be too small for a finger, a tap comes closer first; then a drag slides the card about
  const smallest = Math.min(...data.doors.map((d) => Math.min(d.cell.box[2] - d.cell.box[0], d.cell.box[3] - d.cell.box[1])));
  const whole = el<HTMLButtonElement>('whole');
  const fit = () => Math.min((stage.clientWidth - 12) / (W * 1.02), (stage.clientHeight - 74) / (H * 1.02));
  /** The point of the card in the middle of the screen while closer, mm; null while the whole card shows. */
  let closer: Pt | null = null;
  /** A point of the card, `z` mm above it, on the screen (css px). */
  const at = (x: number, y: number, z = 0): Pt => {
    const f = EYE / (EYE - z);
    return [off[0] + (W / 2 + (x - W / 2) * f) * zoom, off[1] + (H / 2 + (y - H / 2) * f) * zoom];
  };
  const path = (pts: readonly Pt[]) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  };

  const STEPS = 18;
  /** The shape of a leaf held at angle `a`: along the door, how far out and how high. The paper bends a little. */
  function profile(lf: Leaf, a: number, curl: number): { u: number; x: number; z: number; c: number }[] {
    const out = [{ u: 0, x: 0, z: 0, c: Math.cos(a) }];
    let x = 0;
    let z = 0;
    const du = lf.L / STEPS;
    for (let i = 0; i < STEPS; i++) {
      const m = (i + 0.5) / STEPS;
      const th = a + curl * m * m;
      x += Math.cos(th) * du;
      z = Math.max(0, z + Math.sin(th) * du);
      out.push({ u: (i + 1) * du, x, z, c: Math.cos(th) });
    }
    return out;
  }
  const curlOf = (q: Door) => (q.a < 0.01 ? 0 : -0.5 * Math.min(1, q.a) * (q.opened || q.peeked ? 1 : 0.4) + (q.opened && q.to < 1 ? 0.55 : 0));
  const spot = (lf: Leaf, x: number, z: number, side: number): Pt => at(lf.o[0] + lf.U[0] * x + lf.V[0] * side, lf.o[1] + lf.U[1] * x + lf.V[1] * side, z);
  const outline = (q: Door, lf: Leaf): Pt[] => {
    const pr = profile(lf, q.a, curlOf(q));
    const h = lf.H / 2;
    return [...pr.map((s) => spot(lf, s.x, s.z, -h)), ...pr.map((s) => spot(lf, s.x, s.z, h)).reverse()];
  };

  function drawLeaf(q: Door, lf: Leaf, dpr: number) {
    const pr = profile(lf, q.a, curlOf(q));
    const ppm = lf.face.width / lf.L;
    const h = lf.H / 2;
    for (let i = 0; i < STEPS; i++) {
      const s = pr[i];
      const e = pr[i + 1];
      const A = spot(lf, s.x, s.z, -h);
      const B = spot(lf, e.x, e.z, -h);
      const E = spot(lf, s.x, s.z, h);
      const img = e.c >= 0 ? lf.face : lf.back;
      const sw = (e.u - s.u) * ppm;
      ctx.setTransform(((B[0] - A[0]) * dpr) / sw, ((B[1] - A[1]) * dpr) / sw, ((E[0] - A[0]) * dpr) / img.height, ((E[1] - A[1]) * dpr) / img.height, A[0] * dpr, A[1] * dpr);
      const sx = s.u * ppm;
      // (shade by brightness: a dark wash over each strip would leave stripes where strips meet)
      const lit = e.c >= 0 ? 0.34 * (1 - e.c) : 0.02 + 0.2 * (1 + e.c) + 0.08 * (i / STEPS);
      ctx.filter = `brightness(${(1 - lit - evening * 0.3).toFixed(3)})`;
      const take = Math.min(sw + 2, img.width - sx);
      ctx.drawImage(img, sx, 0, take, img.height, 0, 0, take, img.height);
    }
    ctx.filter = 'none';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the edge of the paper
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(0.8, 0.28 * zoom);
    ctx.strokeStyle = `rgba(255,250,236,${0.7 - 0.4 * evening})`;
    path(outline(q, lf));
    ctx.stroke();
  }

  function shadow(q: Door, lf: Leaf) {
    const pr = profile(lf, q.a, curlOf(q));
    const h = lf.H / 2;
    for (const [k, alpha] of [[0.34, 0.11], [0.26, 0.1], [0.18, 0.09]] as const) {
      const low = (x: number, z: number, side: number): Pt => at(lf.o[0] + lf.U[0] * x + lf.V[0] * side + z * k, lf.o[1] + lf.U[1] * x + lf.V[1] * side + z * k * 1.25);
      path([...pr.map((s) => low(s.x, s.z, -h)), ...pr.map((s) => low(s.x, s.z, h)).reverse()]);
      ctx.fillStyle = `rgba(30,16,6,${alpha})`;
      ctx.fill();
    }
  }

  /** The cuts of a door, on the card. */
  function cuts(q: Door, open01: number) {
    if (q.cut <= 0) return;
    const [p0, p1, p2, p3] = q.d.poly as Pt[];
    const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const lines: Pt[][] =
      q.d.hinge === 'left' ? [[p0, p1, p2, p3]] : q.d.hinge === 'right' ? [[p1, p0, p3, p2]] : q.d.hinge === 'top' ? [[p0, p3, p2, p1]] : q.d.hinge === 'bottom' ? [[p3, p0, p1, p2]] : [[p0, p1], [p3, p2], [mid(p0, p1), mid(p3, p2)]];
    const r = rng(q.d.day * 97);
    for (const line of lines) {
      // a careless knife wanders
      const pts: Pt[] = [line[0]];
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        const b = line[i];
        for (let j = 1; j <= 7; j++) {
          const wob = j === 7 ? 0 : (r() - 0.5) * (0.12 + 1.5 * careless);
          const nx = -(b[1] - a[1]);
          const ny = b[0] - a[0];
          const l = Math.hypot(nx, ny) || 1;
          pts.push([a[0] + ((b[0] - a[0]) * j) / 7 + (nx / l) * wob, a[1] + ((b[1] - a[1]) * j) / 7 + (ny / l) * wob]);
        }
      }
      let total = 0;
      for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      let left = total * q.cut;
      const drawn: Pt[] = [pts[0]];
      for (let i = 1; i < pts.length && left > 0; i++) {
        const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const t = Math.min(1, left / l);
        drawn.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]);
        left -= l;
      }
      const stroke = (dx: number, color: string, w: number) => {
        ctx.beginPath();
        drawn.forEach((p, i) => {
          const [x, y] = at(p[0] + dx, p[1] + dx);
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
        ctx.strokeStyle = color;
        ctx.lineWidth = w * zoom;
        ctx.stroke();
      };
      stroke(0.4, `rgba(255,250,236,${0.42 - 0.25 * evening})`, 0.38);
      stroke(0, `rgba(36,18,8,${0.62 - 0.2 * open01})`, 0.48);
    }
  }

  function number(q: Door) {
    if (q.drop <= 0) return;
    const [x0, y0, x1, y1] = q.d.num.box;
    const t = q.drop;
    // falls on, squashes, settles
    const s = t < 0.7 ? 1 + 1.1 * (1 - (t / 0.7) ** 2) : 1 - 0.07 * Math.sin(((t - 0.7) / 0.3) * Math.PI);
    const lifted = Math.max(0, s - 1);
    const [cx, cy] = at((x0 + x1) / 2, (y0 + y1) / 2);
    const w = (x1 - x0) * zoom * s;
    const h = (y1 - y0) * zoom * s;
    ctx.globalAlpha = Math.min(1, t * 3);
    // the shadow stays under its number, and is the softer and fainter the higher the number still is
    const [sx, sy, r] = [cx + (0.5 + lifted * 2.5) * zoom, cy + (0.8 + lifted * 3.5) * zoom, w * 0.46];
    const shade = ctx.createRadialGradient(sx, sy, r * Math.max(0, 0.82 - lifted), sx, sy, r);
    shade.addColorStop(0, `rgba(30,16,6,${(0.24 / (1 + 2 * lifted)).toFixed(3)})`);
    shade.addColorStop(1, 'rgba(30,16,6,0)');
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r, (r * h) / w, 0, 0, 7);
    ctx.fill();
    if (evening > 0) ctx.filter = `brightness(${1 - 0.26 * evening}) sepia(${0.3 * evening})`;
    ctx.drawImage(pics[q.d.num.pic], cx - w / 2, cy - h / 2, w, h);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
  }

  /** What shows through the doorway. */
  function doorway(q: Door) {
    const poly = (q.d.poly as Pt[]).map(([x, y]) => at(x, y));
    const [x0, y0, x1, y1] = q.d.cell.box;
    const A = at(x0, y0);
    const B = at(x1, y1);
    ctx.save();
    path(poly);
    ctx.clip();
    if (!q.opened && q.act?.kind !== 'peek') {
      ctx.fillStyle = '#17100c';
      ctx.fill();
    } else {
      ctx.drawImage(pics[q.d.cell.pic], A[0], A[1], B[0] - A[0], B[1] - A[1]);
      if (q.d.kind === 'candle') {
        const f = 0.13 + 0.05 * Math.sin(time * 9 + q.d.day) + 0.035 * Math.sin(time * 23 + q.d.day * 3);
        const g = ctx.createRadialGradient((A[0] + B[0]) / 2, (A[1] + B[1]) * 0.52, 1, (A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (B[0] - A[0]) * 0.62);
        g.addColorStop(0, `rgba(255,176,60,${f + 0.06})`);
        g.addColorStop(1, 'rgba(255,140,30,0)');
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = g;
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      } else if (evening > 0) {
        ctx.fillStyle = `rgba(28,14,30,${0.24 * evening})`;
        ctx.fill();
      }
    }
    // the card is thick: its edge throws a shadow into the hole
    ctx.lineJoin = 'miter';
    for (const [grow, alpha] of [[3.2, 0.1], [2, 0.13], [0.9, 0.22]] as const) {
      ctx.beginPath();
      ctx.moveTo(...poly[3]);
      ctx.lineTo(...poly[0]);
      ctx.lineTo(...poly[1]);
      ctx.strokeStyle = `rgba(20,10,4,${alpha})`;
      ctx.lineWidth = grow * zoom;
      ctx.stroke();
    }
    if (q.act?.kind === 'eyes') {
      const e = pics[data.eyes];
      const t = q.act.t;
      const lf = q.leaves[0];
      // in the part of the doorway the door has left, looking out
      const u = lf.L * 0.66;
      const [cx, cy] = at(lf.o[0] + lf.U[0] * u, lf.o[1] + lf.U[1] * u);
      const w = Math.min((x1 - x0) * 0.72, 22) * zoom * (isLast(q) ? 0.8 : 1);
      const blink = !calm && ((t > 1.12 && t < 1.22) || (t > 1.36 && t < 1.44)) ? 0.15 : 1;
      const look = !calm && t > 1.3 ? Math.sin((t - 1.3) * 12) * 0.04 * w : 0;
      const eh = (w * e.naturalHeight) / e.naturalWidth;
      ctx.drawImage(e, cx - w / 2 + look, cy - (eh / 2) * blink, w, eh * blink);
    }
    ctx.restore();
  }

  function slips() {
    for (const q of doors) {
      if (!q.slip || q.slip.t < 0) continue;
      const t = q.slip.t;
      const img = pics[q.slip.pic];
      const out = calm ? 1 : ease(clamp(t / 0.28, 0, 1)) * (1 - ease(clamp((t - 2.3) / 0.3, 0, 1)));
      const [x0, y0, x1, y1] = q.d.cell.box;
      const offer = q.slip.pic === data.peek;
      // big enough to read on a telephone
      const w = Math.min(size[0] - 16, Math.max((x1 - x0) * 1.55 * zoom, 36 * zoom, 190) * (offer ? 1.12 : 1));
      const h = (w * img.naturalHeight) / img.naturalWidth;
      // pushed out from under the door's lower edge; upwards when there is no room below
      const below = y1 < H - 20 ? 1 : -1;
      const [cx, cy] = at((x0 + x1) / 2, below > 0 ? y1 : y0);
      const x = clamp(cx, w / 2 + 6, size[0] - w / 2 - 6);
      ctx.save();
      ctx.translate(x, cy + below * h * 0.42 * out);
      ctx.rotate(((q.d.day % 5) - 2) * 0.035 + (1 - out) * 0.25);
      ctx.scale(0.35 + 0.65 * out, 0.35 + 0.65 * out);
      ctx.globalAlpha = clamp(out * 3, 0, 1);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  const flakes = Array.from({ length: 46 }, (_, i) => {
    const r = rng(i * 733 + 5);
    return { x: r(), y: r(), s: 0.35 + r() * r() * 1.1, v: 0.045 + r() * 0.05, p: r() * 7, turn: (r() - 0.5) * 1.6, pic: data.falling[i % data.falling.length] };
  });

  /** The picture behind a door, lifted out to be looked at. */
  function lifted() {
    if (!lift) return;
    const [sw, sh] = size;
    const t = ease(lift.t);
    const [x0, y0, x1, y1] = lift.q.d.cell.box;
    const A = at(x0, y0);
    const B = at(x1, y1);
    const img = pics[lift.q.d.big ?? lift.q.d.cell.pic];
    // the whole of it, as large as the screen allows
    let fit = Math.min((sw * 0.9) / img.naturalWidth, (sh * 0.74) / img.naturalHeight);
    fit = Math.min(fit, Math.max(640 / img.naturalWidth, (4.4 * (B[0] - A[0])) / img.naturalWidth));
    const w = (B[0] - A[0]) * (1 - t) + img.naturalWidth * fit * t;
    const h = (B[1] - A[1]) * (1 - t) + img.naturalHeight * fit * t;
    const cx = (A[0] + B[0]) / 2 + (sw / 2 - (A[0] + B[0]) / 2) * t;
    const cy = (A[1] + B[1]) / 2 + (sh * 0.47 - (A[1] + B[1]) / 2) * t;
    ctx.fillStyle = `rgba(16,9,4,${0.62 * t})`;
    ctx.fillRect(0, 0, sw, sh);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.02 * t);
    // a written scrap is its own piece of paper; anything else gets a white rim
    const written = lift.q.d.big !== undefined && (lift.q.d.kind === 'words' || lift.q.d.kind === 'joke');
    if (!written) {
      const b = Math.min(w * 0.035, 14) * t;
      for (const [grow, a] of [[18, 0.1], [10, 0.14], [4, 0.2]] as const) {
        ctx.fillStyle = `rgba(10,5,2,${a * t})`;
        ctx.fillRect(-w / 2 - b - grow * 0.4, -h / 2 - b + grow * 0.3, w + 2 * b + grow, h + 2 * b + grow);
      }
      ctx.fillStyle = '#f7f1e2';
      ctx.fillRect(-w / 2 - b, -h / 2 - b, w + 2 * b, h + 2 * b);
    }
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  const paint = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const sw = stage.clientWidth;
    const sh = stage.clientHeight;
    if (!sw || !sh) return;
    size = [sw, sh];
    const [cw, ch] = [Math.round(sw * dpr), Math.round(sh * dpr)];
    if (canvas.width !== cw || canvas.height !== ch) [canvas.width, canvas.height] = [cw, ch];
    zoom = fit();
    off = [(sw - W * zoom) / 2, (sh - 44 - H * zoom) / 2 + 4];
    if (closer) {
      zoom = Math.max(zoom, TAP / smallest);
      // no further than the edges of the card
      const along = (mid: number, card: number, room: number) => (card * zoom <= room ? (room - card * zoom) / 2 : clamp(room / 2 - mid * zoom, room - card * zoom - 8, 8));
      off = [along(closer[0], W, sw), along(closer[1], H, sh - 44)];
      closer = [(sw / 2 - off[0]) / zoom, ((sh - 44) / 2 - off[1]) / zoom];
    }
    whole.hidden = !closer;
    stage.style.touchAction = closer ? 'none' : 'manipulation';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const table = pics[data.table];
    const k = Math.max(sw / table.naturalWidth, sh / table.naturalHeight);
    ctx.drawImage(table, (sw - table.naturalWidth * k) / 2, (sh - table.naturalHeight * k) / 2, table.naturalWidth * k, table.naturalHeight * k);
    if (evening > 0) {
      ctx.fillStyle = `rgba(12,8,28,${0.55 * evening})`;
      ctx.fillRect(0, 0, sw, sh);
      const g = ctx.createRadialGradient(sw / 2, sh * 0.55, 10, sw / 2, sh * 0.55, H * zoom * 0.85);
      g.addColorStop(0, `rgba(255,160,70,${0.24 * evening})`);
      g.addColorStop(1, 'rgba(255,140,50,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, sw, sh);
    }
    for (const [grow, a] of [[2.6, 0.1], [1.5, 0.13], [0.5, 0.2]] as const) {
      ctx.fillStyle = `rgba(20,10,4,${a})`;
      ctx.fillRect(off[0] - grow * zoom * 0.6, off[1] - grow * zoom * 0.2, (W + grow * 1.6) * zoom, (H + grow * 1.8) * zoom);
    }
    ctx.drawImage(pics[data.front], off[0], off[1], W * zoom, H * zoom);
    if (evening > 0) {
      ctx.globalAlpha = 0.55 * ease(evening);
      ctx.drawImage(pics[data.evening], off[0], off[1], W * zoom, H * zoom);
      ctx.globalAlpha = 1;
    }
    const ajar = doors.filter((q) => q.a > 0.004);
    for (const q of doors) {
      if (q.a <= 0.004) {
        number(q);
        cuts(q, 0);
      }
    }
    for (const q of ajar) {
      doorway(q);
      cuts(q, 1);
    }
    for (const q of ajar) for (const lf of q.leaves) shadow(q, lf);
    // the ones that move lie over the ones that rest
    const moving = (q: Door) => (Math.abs(q.to - q.a) > 0.02 || q.act ? 1 : 0);
    for (const q of [...ajar].sort((a, b) => moving(a) - moving(b) || a.d.day - b.d.day)) for (const lf of q.leaves) drawLeaf(q, lf, dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // the light from behind spills out of the open windows
    for (const q of ajar) {
      if (q.d.kind !== 'candle' || !q.opened) continue;
      const [x0, y0, x1, y1] = q.d.cell.box;
      const [cx, cy] = at((x0 + x1) / 2, (y0 + y1) / 2);
      const far = (x1 - x0) * zoom * (isLast(q) ? 2.1 : 1.25);
      const strength = (0.05 + 0.2 * evening) * (1 + 0.12 * Math.sin(time * 9 + q.d.day));
      const g = ctx.createRadialGradient(cx, cy, far * 0.2, cx, cy, far);
      g.addColorStop(0, `rgba(255,170,60,${strength.toFixed(3)})`);
      g.addColorStop(1, 'rgba(255,140,30,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = g;
      ctx.fillRect(cx - far, cy - far, far * 2, far * 2);
      ctx.globalCompositeOperation = 'source-over';
    }
    // the tape on a door that was peeked behind
    for (const q of doors) {
      if (!q.peeked || q.opened || q.a > 0.02) continue;
      const img = pics[data.peeked];
      const [x0, y0, x1, y1] = q.d.cell.box;
      const w = (x1 - x0) * 1.18 * zoom;
      const [cx, cy] = at((x0 + x1) / 2, y1 - (y1 - y0) * 0.14);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.2);
      ctx.drawImage(img, -w / 2, (-w * img.naturalHeight) / img.naturalWidth / 2, w, (w * img.naturalHeight) / img.naturalWidth);
      ctx.restore();
    }
    if (evening > 0) {
      for (const s of flakes) {
        const f = pics[s.pic];
        const y = ((s.y + time * s.v) % 1.12) - 0.06;
        const x = s.x + Math.sin(time * 0.7 + s.p) * 0.012;
        const w = Math.max(5, 17 * s.s * zoom * 0.3);
        const h = (w * f.naturalHeight) / f.naturalWidth;
        ctx.save();
        ctx.translate(x * sw, y * sh);
        ctx.rotate(time * s.turn + s.p);
        ctx.scale(1, 0.55 + 0.45 * Math.abs(Math.cos(time * 1.3 + s.p)));
        ctx.globalAlpha = 0.95 * evening;
        ctx.drawImage(f, -w / 2, -h / 2, w, h);
        ctx.restore();
      }
      const m = pics[data.greeting];
      const w = Math.min(sw * 0.86, Math.max(W * zoom * 0.46, 260));
      const t = ease(clamp((evening - 0.55) / 0.45, 0, 1));
      if (t > 0) {
        ctx.save();
        ctx.translate(sw / 2, sh - (w * m.naturalHeight) / m.naturalWidth / 2 + 2 + (1 - t) * 90);
        ctx.rotate(-0.025);
        ctx.globalAlpha = t;
        ctx.drawImage(m, -w / 2, (-w * m.naturalHeight) / m.naturalWidth / 2, w, (w * m.naturalHeight) / m.naturalWidth);
        ctx.restore();
      }
    }
    slips();
    lifted();
    // the buttons lie over their doors
    for (const q of doors) {
      const [x0, y0, x1, y1] = q.d.cell.box;
      const A = at(x0, y0);
      const s = q.button.style;
      s.transform = `translate(${A[0].toFixed(1)}px, ${A[1].toFixed(1)}px)`;
      s.width = `${((x1 - x0) * zoom).toFixed(1)}px`;
      s.height = `${((y1 - y0) * zoom).toFixed(1)}px`;
    }
  };

  // --- time -----------------------------------------------------------------------------------------------------------------------
  const step = (dt: number) => {
    time += dt;
    life = Math.max(0, life - dt);
    if (intro >= 0) {
      intro += dt;
      doors.forEach((q, i) => {
        q.cut = clamp((intro - 0.45 - (i * 1.7) / N) / 0.2, 0, 1);
        const order = (i * 7) % N;
        q.drop = clamp((intro - 2.0 - order * 0.042) / 0.34, 0, 1);
      });
      if (intro > INTRO) {
        intro = -1;
        life = 9;
        for (const q of doors) q.cut = q.drop = 1;
        keep();
        say();
      }
    }
    const n = due();
    for (const q of doors) {
      if (q.slip) {
        q.slip.t += dt;
        if (q.slip.t > (q.slip.pic === data.peek ? 4.5 : 2.6)) q.slip = null;
        // the offer to peek waits a while
        else if (q.slip.pic === data.peek && q.slip.t > 2.25 && q.slip.t < 4.2) q.slip.t += calm ? 0 : -dt * 0.98;
      }
      if (q.act) {
        q.act.t += dt;
        const t = q.act.t;
        if (q.act.kind === 'rattle') {
          q.a = !calm && t < 0.6 ? Math.abs(Math.sin(t * 34)) * 0.34 * (1 - t / 0.6) : 0;
          q.to = q.a;
          if (t >= 0.6) q.act = null;
        } else {
          const eyes = q.act.kind === 'eyes';
          q.to = t < (eyes ? 1.7 : 2.6) ? (eyes ? 1.95 : 1.7) : 0;
          if (t > (eyes ? 2.05 : 3)) {
            q.act = null;
            q.a = 0;
          }
        }
      }
      // a door swings like a stiff bit of card: a spring with a little bounce; shutting is a slap
      if (q.wait > 0) q.wait -= dt;
      else if (calm) {
        q.a = q.to;
        q.va = 0;
      } else if (q.act?.kind !== 'rattle') {
        const stiff = q.to < q.a && q.act ? 340 : 62;
        q.va += ((q.to - q.a) * stiff - q.va * (stiff > 100 ? 30 : 9)) * dt;
        q.a += q.va * dt;
        if (q.a < 0) {
          q.a = 0;
          q.va = -q.va * 0.25;
        }
        if (Math.abs(q.a - q.to) < 0.004 && Math.abs(q.va) < 0.04) {
          q.a = q.to;
          q.va = 0;
        }
      }
      // today's door cannot keep quite still, for a while; without motion it stands a little ajar
      if (intro < 0 && !q.opened && !q.act && !q.peeked && q.d.day === n) {
        const c = time % 2.6;
        q.a = q.to = calm ? 0.14 : life > 0 && !lift && c < 0.5 ? Math.abs(Math.sin(c * 4 * Math.PI)) * 0.16 * (1 - c / 0.5) : 0;
      }
    }
    if (autoLift) {
      autoLift.in -= dt;
      if (autoLift.in <= 0) {
        lift = { q: autoLift.q, t: calm ? 1 : 0, shut: false };
        autoLift = null;
      }
    }
    if (lift) {
      lift.t = calm ? (lift.shut ? 0 : 1) : clamp(lift.t + (lift.shut ? -dt : dt) / 0.35, 0, 1);
      if (lift.shut && lift.t <= 0) lift = null;
    }
    const big = doors.find(isLast)!;
    if (big.opened && big.a > 1.6 && !lift && evening < 1) {
      evening = calm ? 1 : Math.min(1, evening + dt / 1.8);
      say();
    }
  };
  /** The hands at the doors that somebody opens or shuts: one finger, or one for each half of a double door. */
  const hands = (now: number, dpr: number): void => {
    if (!holding) return;
    // (the last one that was touched; the ones that rattle and look out do that by themselves)
    const q = doors.filter((o) => o.byHand && !lift && (o.act ? o.act.kind === 'peek' : Math.abs(o.to - o.a) > 0.12 || o.wait > 0)).pop();
    for (const o of doors) if (o !== q && !o.act) o.byHand = false;
    const does: Record<'lead' | 'other', Grab | null> = { lead: null, other: null }, px = (p: Pt): Pt => [p[0] * dpr, p[1] * dpr];
    const own = data.hands!.left, middle = q ? q.leaves.reduce((n, lf) => n + lf.o[0], 0) / q.leaves.length : 0;
    for (const lf of q?.leaves ?? []) {
      // (the halves of a double door are taken from below, at the lower end of the slit between them: beside each lies the other half)
      const two = q!.leaves.length > 1, side = two ? (lf.V[1] > 0 ? 0.42 : -0.42) * lf.H : 0;
      const end = profile(lf, q!.a, curlOf(q!))[STEPS], o = spot(lf, 0, 0, side), far = spot(lf, lf.L, 0, side);
      const g = doorFinger(px(o), px(spot(lf, end.x, end.z, side)), px([far[0] - o[0], far[1] - o[1]]), q!.to >= q!.a);
      if (!g) continue;
      const left = lf.o[0] < middle;
      if (two) does[left === own ? 'lead' : 'other'] = { ...g, out: [left ? -0.3 : 0.3, 1] };
      else does[handFor(g.out!, own)] = g;
    }
    for (const which of ['lead', 'other'] as const) holding.want(which, does[which], now, dpr);
    if (holding.over(now)) return;
    holding.draw(ctx, { w: canvas.width, h: canvas.height, dpr, mm: zoom * dpr, card: { x: off[0] * dpr, y: off[1] * dpr, w: W * zoom * dpr, h: H * zoom * dpr } }, now);
    handsAt = now;
  };
  let handsAt = -Infinity;
  /** Is anything still on its way? When not, nothing is drawn until somebody touches the page. */
  const busy = () => {
    const big = doors.find(isLast)!;
    return (
      intro >= 0 ||
      !!autoLift ||
      life > 0 ||
      (!!lift && (lift.shut || lift.t < 1)) ||
      (!lift && big.opened && evening < 1) ||
      doors.some((q) => q.act || q.slip || Math.abs(q.a - q.to) > 0.001 || Math.abs(q.va) > 0.001)
    );
  };

  let raf = 0;
  let last = 0;
  const frame = (now: number) => {
    step(Math.min(0.05, Math.max(0.001, (now - (last || now)) / 1000)));
    last = now;
    paint();
    hands(now, Math.min(2, window.devicePixelRatio || 1));
    if (busy() || now - handsAt < 60) raf = requestAnimationFrame(frame);
    else {
      raf = 0;
      last = 0;
    }
  };
  function run() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  // --- mouse, finger, keys ---------------------------------------------------------------------------------------------------------
  let press: { id: number; x: number; y: number; hit: { q: Door; leaf: boolean } | null; timer: number; done: boolean; from: Pt | null; slid: boolean } | null = null;
  const inQuad = (p: Pt, pts: Pt[]) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i];
      const [xj, yj] = pts[j];
      if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  /** The door under a point: a door still to be opened first (a neighbour standing over it must not be in the way), then an open
   * leaf, then a doorway. */
  const find = (p: Pt): { q: Door; leaf: boolean } | null => {
    const inDoor = (o: Door) => inQuad(p, (o.d.poly as Pt[]).map(([x, y]) => at(x, y)));
    const shut = doors.find((o) => !o.opened && o.a < 0.3 && inDoor(o));
    if (shut) return { q: shut, leaf: false };
    for (const q of [...doors].reverse()) {
      if (q.a < 0.3) continue;
      for (const lf of q.leaves) if (inQuad(p, outline(q, lf))) return { q, leaf: true };
    }
    const q = doors.find(inDoor);
    return q ? { q, leaf: false } : null;
  };
  const where = (e: PointerEvent): Pt => {
    const r = stage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const drop = () => {
    if (press) clearTimeout(press.timer);
    press = null;
  };
  // what a finger does counts when it lifts again where it came down; holding on peeks, once a door has offered it
  stage.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || press) return;
    if (e.target === whole) return;
    // a finger on doors too small for it comes closer instead of pressing one
    const tiny = e.pointerType === 'touch' && !closer && intro < 0 && !lift && smallest * fit() < 40;
    const hit = intro < 0 && !lift && !tiny ? find(where(e)) : null;
    const now = { id: e.pointerId, x: e.clientX, y: e.clientY, hit, timer: 0, done: false, from: closer, slid: false };
    press = now;
    if (hit && mayPeek(hit.q))
      now.timer = window.setTimeout(() => {
        now.done = true;
        peek(hit.q);
      }, 900);
  });
  stage.addEventListener('pointerup', (e) => {
    if (!press || press.id !== e.pointerId) return;
    const { hit, done, x, y, slid } = press;
    drop();
    if (done || slid || Math.hypot(e.clientX - x, e.clientY - y) > 14) return;
    const [px, py] = where(e);
    const mm: Pt = [(px - off[0]) / zoom, (py - off[1]) / zoom];
    if (intro >= 0) intro = INTRO;
    else if (lift) lift.shut = true;
    else if (e.pointerType === 'touch' && !closer && smallest * fit() < 40) {
      if (mm[0] >= 0 && mm[0] <= W && mm[1] >= 0 && mm[1] <= H) closer = mm;
      paint();
    } else if (hit) {
      // pushed shut again; it never lies quite flat
      if (hit.q.opened && hit.leaf) push(hit.q);
      else tap(hit.q);
    }
    run();
  });
  stage.addEventListener('pointercancel', drop);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') stage.style.cursor = lift || find(where(e)) ? 'pointer' : '';
    if (!press || press.id !== e.pointerId || !press.from || lift) return;
    const [dx, dy] = [e.clientX - press.x, e.clientY - press.y];
    if (!press.slid && Math.hypot(dx, dy) <= 14) return;
    press.slid = true;
    clearTimeout(press.timer);
    closer = [press.from[0] - dx / zoom, press.from[1] - dy / zoom];
    paint();
  });
  whole.addEventListener('click', () => {
    closer = null;
    paint();
  });
  for (const q of doors) {
    let held = 0;
    const release = () => {
      clearTimeout(held);
      held = 0;
    };
    q.button.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && lift) lift.shut = true;
      else if (e.key === 'Backspace' && q.opened) push(q);
      else if ((e.key === 'Enter' || e.key === ' ') && mayPeek(q)) {
        // holding the key peeks, like holding a finger on it
        e.preventDefault();
        if (!held && !e.repeat) held = window.setTimeout(() => peek(q), 900);
        return;
      } else return;
      e.preventDefault();
      run();
    });
    q.button.addEventListener('keyup', (e) => {
      if (!held || (e.key !== 'Enter' && e.key !== ' ')) return;
      release();
      if (!q.act) tap(q);
    });
    q.button.addEventListener('blur', release);
    q.button.addEventListener('focus', () => {
      if (!closer) return;
      const [x0, y0, x1, y1] = q.d.cell.box;
      closer = [(x0 + x1) / 2, (y0 + y1) / 2];
      paint();
    });
    // Enter, the space bar and a screen reader (a mouse and a finger are read above)
    q.button.addEventListener('click', (e) => {
      if (e.detail !== 0 || held) return;
      if (intro >= 0) intro = INTRO;
      tap(q);
    });
  }
  addEventListener('resize', () => {
    closer = null;
    paint();
    run();
  });
  names();
  say();
  paint();
  run();
}

start().catch(() => {
  // (the plain picture is better than an empty table)
  document.documentElement.className = '';
});
