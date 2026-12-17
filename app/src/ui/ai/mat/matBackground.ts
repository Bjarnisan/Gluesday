/**
 * Procedural green self-healing cutting mat: mottled rubber, 1 cm grid with bolder 5 cm lines,
 * edge rulers, 30/45/60° guide lines and healed knife scratches. Drawn once per size.
 * OWNER: AI frontend agent.
 */
import { mulberry32 } from '../../../util/random';

export const MAT_CM_PX = 38;

export function drawCuttingMat(c: HTMLCanvasElement, cssW: number, cssH: number, dpr: number, seed = 1225): void {
  const W = Math.max(1, Math.round(cssW * dpr));
  const H = Math.max(1, Math.round(cssH * dpr));
  if (c.width !== W) c.width = W;
  if (c.height !== H) c.height = H;
  const g = c.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rnd = mulberry32(seed);

  // Base rubber with a slow mottle.
  const base = g.createLinearGradient(0, 0, cssW, cssH);
  base.addColorStop(0, '#24644b');
  base.addColorStop(0.5, '#1f5c45');
  base.addColorStop(1, '#1b543f');
  g.fillStyle = base;
  g.fillRect(0, 0, cssW, cssH);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * cssW, y = rnd() * cssH, r = 80 + rnd() * 260;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const light = rnd() < 0.5;
    gr.addColorStop(0, light ? 'rgba(80,140,105,0.10)' : 'rgba(5,30,20,0.12)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Fine grain (rubber texture)
  const grain = document.createElement('canvas');
  grain.width = 128;
  grain.height = 128;
  const gg = grain.getContext('2d')!;
  const id = gg.createImageData(128, 128);
  for (let i = 0; i < id.data.length; i += 4) {
    const v = rnd();
    const on = v > 0.5;
    id.data[i] = on ? 255 : 0;
    id.data[i + 1] = on ? 255 : 0;
    id.data[i + 2] = on ? 255 : 0;
    id.data[i + 3] = Math.round(Math.abs(v - 0.5) * 2 * 22);
  }
  gg.putImageData(id, 0, 0);
  g.save();
  g.fillStyle = g.createPattern(grain, 'repeat')!;
  g.fillRect(0, 0, cssW, cssH);
  g.restore();

  const cm = MAT_CM_PX;
  const ox = 30, oy = 30; // ruler margin
  // Half-cm dotted lines
  g.save();
  g.strokeStyle = 'rgba(200,235,210,0.13)';
  g.lineWidth = 1;
  g.setLineDash([1, 3]);
  g.beginPath();
  for (let x = ox + cm / 2; x < cssW; x += cm) {
    g.moveTo(Math.round(x) + 0.5, oy);
    g.lineTo(Math.round(x) + 0.5, cssH);
  }
  for (let y = oy + cm / 2; y < cssH; y += cm) {
    g.moveTo(ox, Math.round(y) + 0.5);
    g.lineTo(cssW, Math.round(y) + 0.5);
  }
  g.stroke();
  g.restore();
  // 1 cm grid
  g.strokeStyle = 'rgba(205,240,214,0.30)';
  g.lineWidth = 1;
  g.beginPath();
  let n = 0;
  for (let x = ox; x < cssW; x += cm, n++) {
    if (n % 5 === 0) continue;
    g.moveTo(Math.round(x) + 0.5, oy - 6);
    g.lineTo(Math.round(x) + 0.5, cssH);
  }
  n = 0;
  for (let y = oy; y < cssH; y += cm, n++) {
    if (n % 5 === 0) continue;
    g.moveTo(ox - 6, Math.round(y) + 0.5);
    g.lineTo(cssW, Math.round(y) + 0.5);
  }
  g.stroke();
  // 5 cm lines
  g.strokeStyle = 'rgba(225,250,230,0.5)';
  g.lineWidth = 1.6;
  g.beginPath();
  for (let x = ox; x < cssW; x += cm * 5) {
    g.moveTo(Math.round(x) + 0.5, oy - 12);
    g.lineTo(Math.round(x) + 0.5, cssH);
  }
  for (let y = oy; y < cssH; y += cm * 5) {
    g.moveTo(ox - 12, Math.round(y) + 0.5);
    g.lineTo(cssW, Math.round(y) + 0.5);
  }
  g.stroke();
  // Angle guides from the bottom-left grid corner
  g.save();
  g.strokeStyle = 'rgba(225,250,230,0.22)';
  g.lineWidth = 1;
  g.setLineDash([10, 6]);
  const bx = ox, by = oy + Math.floor((cssH - oy) / cm) * cm;
  for (const deg of [30, 45, 60]) {
    const a = (deg * Math.PI) / 180;
    const L = Math.hypot(cssW, cssH) * 1.2;
    g.beginPath();
    g.moveTo(bx, by);
    g.lineTo(bx + Math.cos(a) * L, by - Math.sin(a) * L);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = 'rgba(225,250,230,0.45)';
    g.font = '10px "Segoe UI", sans-serif';
    g.fillText(`${deg}°`, bx + Math.cos(a) * 150 + 4, by - Math.sin(a) * 150);
    g.setLineDash([10, 6]);
  }
  g.restore();
  // Rulers: numbers along top and left
  g.fillStyle = 'rgba(232,252,236,0.72)';
  g.font = '10px "Segoe UI", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  n = 0;
  for (let x = ox; x < cssW - 10; x += cm, n++) g.fillText(String(n), x, 12);
  g.textAlign = 'right';
  n = 0;
  for (let y = oy; y < cssH - 6; y += cm, n++) if (n) g.fillText(String(n), 22, y);
  // Healed knife scratches: thin light lines, mostly along grid directions.
  g.save();
  g.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    const x = rnd() * cssW, y = rnd() * cssH;
    const along = rnd();
    let a = along < 0.35 ? 0 : along < 0.7 ? Math.PI / 2 : rnd() * Math.PI;
    a += (rnd() - 0.5) * 0.06;
    const len = 20 + rnd() * 180;
    g.strokeStyle = `rgba(160,205,175,${0.06 + rnd() * 0.12})`;
    g.lineWidth = 0.6 + rnd() * 0.6;
    g.beginPath();
    g.moveTo(x, y);
    const steps = 6;
    for (let s = 1; s <= steps; s++) g.lineTo(x + Math.cos(a) * (len * s) / steps + (rnd() - 0.5) * 0.8, y + Math.sin(a) * (len * s) / steps + (rnd() - 0.5) * 0.8);
    g.stroke();
  }
  // a few darker gouges / pencil marks
  for (let i = 0; i < 12; i++) {
    const x = rnd() * cssW, y = rnd() * cssH, a = rnd() * Math.PI, len = 6 + rnd() * 30;
    g.strokeStyle = `rgba(10,35,25,${0.15 + rnd() * 0.15})`;
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  g.restore();
  // Soft vignette / edge wear
  const vg = g.createRadialGradient(cssW / 2, cssH / 2, Math.min(cssW, cssH) * 0.35, cssW / 2, cssH / 2, Math.hypot(cssW, cssH) * 0.62);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,20,10,0.28)');
  g.fillStyle = vg;
  g.fillRect(0, 0, cssW, cssH);
}
