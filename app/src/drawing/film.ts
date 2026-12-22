/**
 * EXPERIMENT (drawing becomes paper): the film. The drawing on the table, scissors follow the child's line on coloured
 * paper, the pieces are glued on one by one (the cat's fifth leg last), then drawing and card side by side.
 * The paper pieces are cut out of the engine's own renders; table, cutting sheet and scissors are drawn here.
 */
import { engine } from '../engine/Engine';
import { videoSink } from '../film/sink';
import { pxPerMm } from '../model/units';
import type { Project, Vec2 } from '../model/types';
import { base64 } from './save';
import { DRAWINGS, PAPER, photograph } from './sampleDrawings';
import { read } from './scenes';
import { toProject, type Placed } from './toProject';

const W = 1280, H = 720, FPS = 24;
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const canvas = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

function table(): HTMLCanvasElement {
  const c = canvas(W, H), g = c.getContext('2d')!;
  g.fillStyle = '#7d5738';
  g.fillRect(0, 0, W, H);
  let s = 9;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 1100; i++) {
    g.strokeStyle = r() < 0.55 ? 'rgba(52,28,14,0.15)' : 'rgba(190,148,104,0.11)';
    g.lineWidth = 0.6 + r() * 3.5;
    const y = r() * H, x = r() * W - 260;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + 180, y + (r() - 0.5) * 14, x + 360, y + (r() - 0.5) * 14, x + 540, y + (r() - 0.5) * 8);
    g.stroke();
  }
  return c;
}

function grain(): HTMLCanvasElement {
  const c = canvas(256, 256), g = c.getContext('2d')!;
  const d = g.createImageData(256, 256);
  let s = 3;
  for (let i = 0; i < d.data.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const dark = s & 1;
    d.data.fill(dark ? 0 : 255, i, i + 3);
    d.data[i + 3] = (s >> 8) % 26;
  }
  g.putImageData(d, 0, 0);
  return c;
}

/** Child's scissors: tip at (0, 0), pointing right; `open` 0..1. */
function scissors(g: CanvasRenderingContext2D, x: number, y: number, angle: number, open: number) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(1.12, 1.12);
  for (const side of [-1, 1]) {
    g.save();
    g.translate(-62, 0);
    g.rotate(side * (0.03 + open * 0.24));
    g.shadowColor = 'rgba(20,10,4,0.4)';
    g.shadowBlur = 3;
    g.shadowOffsetX = 7;
    g.shadowOffsetY = 9;
    const steel = g.createLinearGradient(0, -9, 0, 9);
    steel.addColorStop(0, '#f1f2f4');
    steel.addColorStop(0.5, '#aeb3ba');
    steel.addColorStop(1, '#7d838c');
    g.fillStyle = steel;
    g.beginPath();
    g.moveTo(66, 0);
    g.quadraticCurveTo(40, side * 11, -6, side * 9);
    g.lineTo(-10, -side * 4);
    g.lineTo(62, -side * 1);
    g.closePath();
    g.fill();
    // the handle crosses over to the other side of the pivot, so the rings part as the blades open
    g.strokeStyle = '#e8731d';
    g.lineWidth = 12;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-8, -side * 3);
    g.quadraticCurveTo(-36, -side * 8, -48, -side * 17);
    g.stroke();
    g.beginPath();
    g.ellipse(-76, -side * 26, 28, 16, -side * 0.3, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }
  g.fillStyle = '#5b6068';
  g.beginPath();
  g.arc(-62, 0, 4.5, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

export async function filmScene(params: URLSearchParams): Promise<Project> {
  const name = params.get('d') || 'cat';
  const photo = photograph(name);
  const { drawing, small } = read(photo);
  const { project, placed } = toProject(drawing, parseFloat(params.get('skill') ?? '0.45'), name);
  const t0 = performance.now();

  const render = async (ids: Set<string>) => {
    engine.setProject({ ...project, layers: project.layers.map((l) => ({ ...l, visible: ids.has(l.id) })) });
    await engine.whenIdle();
    const bmp = await createImageBitmap(await engine.exportPng(0.5));
    const c = canvas(bmp.width, bmp.height);
    c.getContext('2d')!.drawImage(bmp, 0, 0);
    return c;
  };

  // the order of gluing: one of the legs (the middle one) waits until everyone thinks the cat is finished
  const legs = placed.filter((p) => p.item.kind === 'line' && p.pts.every((q) => q[1] > project.canvas.heightPx * 0.55) && Math.abs(p.pts[0][1] - p.pts[p.pts.length - 1][1]) > 60);
  legs.sort((a, b) => a.pts[0][0] - b.pts[0][0]);
  const last = legs[Math.floor(legs.length / 2)] ?? placed[placed.length - 1];
  const fills = placed.filter((p) => p.item.kind === 'fill');
  const others = placed.filter((p) => p.item.kind !== 'fill' && p !== last);
  const order = [...[...fills].sort((a, b) => b.item.area - a.item.area), ...others.filter((p) => p.item.kind === 'line'), ...others.filter((p) => p.item.kind === 'dot'), last];

  // glue smears come with their piece
  const withGlue = (p: Placed) => [p.layer.id, ...project.layers.filter((l) => l.kind === 'glue' && l.name === `glue under ${p.layer.name}`).map((l) => l.id)];
  const have = new Set<string>();
  const states = [await render(have)];
  const alone: HTMLCanvasElement[] = [];
  for (const p of order) {
    for (const id of withGlue(p)) have.add(id);
    states.push(await render(have));
    alone.push(await render(new Set([p.layer.id])));
  }
  const renderMs = Math.round(performance.now() - t0);

  const bg = table();
  const noise = grain();
  const cardW = 604, cardH = (cardW * states[0].height) / states[0].width;
  const k = cardW / project.canvas.widthPx;
  const ppm = pxPerMm(project.canvas.dpi);
  // the drawing as it lies in the photo: the sheet with a rim of table
  const u = photo.width / small.width, s = drawing.sheet;
  const crop = { x: (s.x0 - 14) * u, y: (s.y0 - 14) * u, w: (s.x1 - s.x0 + 28) * u, h: (s.y1 - s.y0 + 28) * u };

  const out = canvas(W, H), g = out.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  const sink = await videoSink(W, H, FPS, 'webm', 15);

  const shadowRect = (x: number, y: number, w: number, h: number) => {
    g.save();
    g.shadowColor = 'rgba(24,12,4,0.5)';
    g.shadowBlur = 8;
    g.shadowOffsetY = 5;
    g.fillStyle = '#ddd';
    g.fillRect(x + 1, y + 1, w - 2, h - 2);
    g.restore();
  };
  const turn = DRAWINGS[name].turn;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const px = (a * PAPER.w) / 2 - a * 2, py = (b * PAPER.h) / 2 - b * 2;
    return [photo.width / 2 + px * Math.cos(turn) - py * Math.sin(turn), photo.height / 2 + px * Math.sin(turn) + py * Math.cos(turn)];
  });
  const drawing_ = (x: number, y: number, w: number) => {
    const z = w / crop.w;
    const sheet = new Path2D();
    corners.forEach(([px, py], i) => (i ? sheet.lineTo(x + (px - crop.x) * z, y + (py - crop.y) * z) : sheet.moveTo(x + (px - crop.x) * z, y + (py - crop.y) * z)));
    sheet.closePath();
    g.save();
    g.shadowColor = 'rgba(24,12,4,0.5)';
    g.shadowBlur = 8;
    g.shadowOffsetY = 5;
    g.fillStyle = '#ddd';
    g.fill(sheet);
    g.shadowColor = 'transparent';
    g.clip(sheet);
    g.drawImage(photo, crop.x, crop.y, crop.w, crop.h, x, y, w, crop.h * z);
    g.restore();
  };
  const card = (img: HTMLCanvasElement, x: number, y: number, w: number) => {
    const h = (w * img.height) / img.width;
    shadowRect(x, y, w, h);
    g.drawImage(img, x, y, w, h);
  };
  const CARD = { x: 650, y: 34 };
  const stage = (n: number) => {
    g.drawImage(bg, 0, 0);
    drawing_(26, 34, 604);
    card(states[n], CARD.x, CARD.y, cardW);
  };

  /** A piece's own outline in film px on the card. */
  const onCard = (p: Placed): Vec2[] => p.pts.map(([x, y]) => [CARD.x + x * k, CARD.y + y * k]);
  /** Cuts one piece (image of it alone) out of the render and draws it moved: centre at (x, y), scaled and turned. */
  const sprite = (i: number, x: number, y: number, scale: number, turn: number, lift: number) => {
    const p = order[i], pts = onCard(p);
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const path = new Path2D();
    pts.forEach(([px, py], j) => (j ? path.lineTo(px - cx, py - cy) : path.moveTo(px - cx, py - cy)));
    const thick = p.layer.kind === 'craft' && p.layer.craft === 'yarn' ? p.layer.sizeMm * 0.95 * ppm * k : 0;
    const button = p.layer.kind === 'craft' && p.layer.craft === 'button';
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.scale(scale, scale);
    // its shadow on whatever is below
    g.save();
    g.translate(lift * 0.6, lift);
    g.fillStyle = g.strokeStyle = 'rgba(20,10,4,0.3)';
    if (thick) ((g.lineWidth = thick), (g.lineCap = 'round'), (g.lineJoin = 'round'), g.stroke(path));
    else g.fill(path);
    g.restore();
    if (thick) {
      // a string has no outline to clip by: stroke the render onto its own path
      const layer = canvas(W, H), lg = layer.getContext('2d')!;
      lg.translate(W / 2, H / 2);
      lg.lineWidth = thick;
      lg.lineCap = lg.lineJoin = 'round';
      lg.stroke(path);
      lg.setTransform(1, 0, 0, 1, 0, 0);
      lg.globalCompositeOperation = 'source-in';
      lg.drawImage(alone[i], W / 2 + CARD.x - cx, H / 2 + CARD.y - cy, cardW, cardH);
      g.drawImage(layer, -W / 2, -H / 2);
    } else {
      if (button) {
        const c = new Path2D();
        c.arc(0, 0, (Math.max(...xs) - Math.min(...xs)) / 2, 0, Math.PI * 2);
        g.clip(c);
      } else g.clip(path);
      g.drawImage(alone[i], CARD.x - cx, CARD.y - cy, cardW, cardH);
    }
    g.restore();
    return { cx, cy };
  };
  const centre = (p: Placed): Vec2 => {
    const pts = onCard(p);
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  };

  let frame = 0;
  const stillAt: Record<string, number> = {};
  const push = async () => {
    await sink.add(out);
    frame++;
  };
  const keep = (label: string) => (stillAt[label] = frame);
  const grabbed: Record<string, string> = {};
  const run = async (seconds: number, draw: (t: number) => void, still?: [string, number]) => {
    const n = Math.max(1, Math.round(seconds * FPS));
    for (let f = 0; f < n; f++) {
      draw((f + 1) / n);
      if (still && f === Math.floor(n * still[1])) (keep(still[0]), (grabbed[still[0]] = out.toDataURL('image/png')));
      await push();
    }
  };

  // 1. the drawing lies on the table
  const big = 940;
  const bigY = (H - (big * crop.h) / crop.w) / 2;
  await run(1.2, () => {
    g.drawImage(bg, 0, 0);
    drawing_((W - big) / 2, bigY, big);
  }, ['1-drawing', 0.5]);
  await run(0.7, (t) => {
    const e = ease(t);
    g.drawImage(bg, 0, 0);
    drawing_(mix((W - big) / 2, 26, e), mix(bigY, 34, e), mix(big, 604, e));
    card(states[0], mix(W + 20, CARD.x, e), CARD.y, cardW);
  });

  // 2. the big shapes: cut along the child's line, then glued
  const cutSeconds = [2.3, 1.7, 0.8, 0.8, 0.7, 0.7];
  let n = 0;
  for (; n < order.length && order[n].item.kind === 'fill'; n++) {
    const p = order[n], pts = onCard(p), [cx, cy] = centre(p);
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
    const zoom = Math.min(330 / bw, 190 / bh, 1.7);
    const sheet = { w: Math.max(230, bw * zoom + 110), h: Math.min(232, bh * zoom + 36) };
    const mid: Vec2 = [640, 594];
    const ring = pts.map(([x, y]) => [mid[0] + (x - cx) * zoom, mid[1] + (y - cy) * zoom] as Vec2);
    ring.push(ring[0]);
    const len = [0];
    for (let i = 1; i < ring.length; i++) len.push(len[i - 1] + Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]));
    const total = len[len.length - 1];
    const at = (d: number): Vec2 => {
      let i = 1;
      while (i < len.length - 1 && len[i] < d) i++;
      const t = (d - len[i - 1]) / (len[i] - len[i - 1] || 1);
      return [mix(ring[i - 1][0], ring[i][0], t), mix(ring[i - 1][1], ring[i][1], t)];
    };
    const trace = (to: number) => {
      g.beginPath();
      g.moveTo(...ring[0]);
      for (let i = 1; i < ring.length && len[i] <= to; i++) g.lineTo(...ring[i]);
      g.lineTo(...at(to));
    };
    const paper = (dy: number, hole: boolean) => {
      const x = mid[0] - sheet.w / 2, y = mid[1] - sheet.h / 2 + dy;
      const area = new Path2D();
      area.rect(x, y, sheet.w, sheet.h);
      if (hole) ring.forEach(([px, py], i) => (i ? area.lineTo(px, py + dy) : area.moveTo(px, py + dy)));
      g.save();
      g.shadowColor = 'rgba(24,12,4,0.45)';
      g.shadowBlur = 5;
      g.shadowOffsetY = 3;
      g.fillStyle = p.color;
      g.fill(area, 'evenodd');
      g.shadowColor = 'transparent';
      g.clip(area, 'evenodd');
      g.fillStyle = g.createPattern(noise, 'repeat')!;
      g.fillRect(x, y, sheet.w, sheet.h);
      g.restore();
    };
    const secs = cutSeconds[n] ?? 0.7;
    await run(secs * 0.72, (t) => {
      stage(n);
      const rise = 1 - ease(t * 6);
      paper(rise * 180, false);
      g.save();
      g.translate(0, rise * 180);
      // the child's line, traced onto the coloured paper
      g.strokeStyle = 'rgba(30,18,12,0.5)';
      g.lineWidth = 2.2;
      trace(total);
      g.stroke();
      const d = total * Math.max(0, (t - 0.1) / 0.9);
      if (d > 0) {
        g.strokeStyle = 'rgba(25,14,8,0.85)';
        g.lineWidth = 3.4;
        trace(d);
        g.stroke();
        const a = at(Math.max(0, d - 14)), b = at(Math.min(total, d + 14));
        scissors(g, at(d)[0], at(d)[1], Math.atan2(b[1] - a[1], b[0] - a[0]), 0.5 + 0.5 * Math.sin(d * 0.11));
      }
      g.restore();
    }, n === 0 ? ['2-cutting', 0.62] : undefined);
    await run(secs * 0.28, (t) => {
      const e = ease(t);
      stage(n);
      paper(ease(t * 1.3) * 260, true);
      sprite(n, mix(mid[0], cx, e), mix(mid[1], cy, e) - Math.sin(t * Math.PI) * 40, mix(zoom, 1, e), Math.sin(t * Math.PI) * 0.1, 4 + Math.sin(t * Math.PI) * 14);
    }, n === 0 ? ['3-lifted', 0.45] : undefined);
  }

  // 3. strings and buttons: they drop into place
  const rest = order.length - 1 - n;
  const each = Math.max(0.16, Math.min(0.34, 2.4 / Math.max(1, rest)));
  for (; n < order.length - 1; n++) {
    const [cx, cy] = centre(order[n]);
    await run(each, (t) => {
      const e = ease(t);
      stage(n);
      sprite(n, cx + (1 - e) * 26, cy - (1 - e) * 110, 1 + (1 - e) * 0.25, (1 - e) * 0.35, 3 + (1 - e) * 20);
    });
  }

  // 4. finished. Or is it.
  await run(0.7, () => stage(n), ['4-four-legs', 0.5]);
  const [lx, ly] = centre(order[n]);
  const hover: Vec2 = [lx + 70, ly + 190];
  await run(0.8, (t) => {
    const e = ease(t);
    stage(n);
    sprite(n, mix(W + 60, hover[0], e), mix(H - 40, hover[1], e), 1.7, mix(1.6, -0.5, e), 18);
  });
  await run(0.7, (t) => {
    stage(n);
    sprite(n, hover[0] + Math.sin(t * 19) * 7, hover[1] + Math.sin(t * 9) * 4, 1.7, -0.5 + Math.sin(t * 16) * 0.28, 18);
  }, ['5-fifth-leg', 0.4]);
  await run(0.35, (t) => {
    const e = t * t;
    stage(n);
    sprite(n, mix(hover[0], lx, e), mix(hover[1], ly, e), mix(1.7, 1, e), mix(-0.5, 0, e), mix(18, 2, e));
  });
  // slapped on: the card jumps a little and the leg settles
  await run(0.5, (t) => {
    const j = Math.sin(t * 22) * (1 - t) * 4;
    g.drawImage(bg, 0, 0);
    drawing_(26, 34, 604);
    card(states[states.length - 1], CARD.x, CARD.y + j, cardW);
  });

  // 5. side by side
  await run(0.8, (t) => {
    const e = ease(t);
    g.drawImage(bg, 0, 0);
    drawing_(mix(26, 14, e), mix(34, 140, e), mix(604, 620, e));
    card(states[states.length - 1], mix(CARD.x, 646, e), mix(CARD.y, 148, e), mix(cardW, 620, e));
  });
  await run(1.9, () => {}, ['6-side-by-side', 0.5]);

  const video = await sink.finish();
  window.__drawing = { webm: base64(video.bytes), stills: grabbed, renderMs, seconds: frame / FPS, pieces: order.length };
  console.log('film seconds', frame / FPS, 'pieces', order.length, 'legs', legs.length, 'at', JSON.stringify(stillAt));
  engine.setProject(project);
  return project;
}
