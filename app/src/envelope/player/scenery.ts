/** The envelope page: what it paints for itself (the table, plain paper, the fine noise). The envelope and card come as pictures. */
import { mulberry32 } from '../../util/random';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** Tileable noise: r fine fibres, g mottling, b fibre clumps, a height for the grain normal. */
export function noiseTexture(): HTMLCanvasElement {
  const N = 512;
  const [c, g] = canvas(N, N);
  const r = mulberry32(99);
  const layer = (cells: number) => {
    const v = Float32Array.from({ length: cells * cells }, () => r());
    return (x: number, y: number) => {
      const fx = (x / N) * cells, fy = (y / N) * cells;
      const i = Math.floor(fx), j = Math.floor(fy), a = fx - i, b = fy - j;
      const at = (p: number, q: number) => v[(q % cells) * cells + (p % cells)];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const a = layer(256), b = layer(64), d = layer(16), e = layer(128);
  const img = g.createImageData(N, N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 4;
      img.data[k] = 255 * (0.6 * a(x, y) + 0.4 * e(x, y));
      img.data[k + 1] = 255 * (0.6 * d(x, y) + 0.4 * b(x, y));
      img.data[k + 2] = 255 * (0.55 * e(x, y) + 0.45 * b(x, y));
      img.data[k + 3] = 255 * (0.5 * e(x, y) + 0.3 * b(x, y) + 0.2 * a(x, y));
    }
  }
  // (alpha is data here: keep colour channels unmultiplied by writing through ImageData only)
  g.putImageData(img, 0, 0);
  return c;
}

/** A sheet of one colour with coloured fibres in the pulp. */
export function solid(colour: string, seed = 1): HTMLCanvasElement {
  const [c, g] = canvas(512, 512);
  const r = mulberry32(seed);
  g.fillStyle = colour;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 2000; i++) {
    g.strokeStyle = r() < 0.5 ? 'rgba(80,55,30,.13)' : 'rgba(255,250,235,.16)';
    g.lineWidth = 0.6 + r() * 1.1;
    const x = r() * 512, y = r() * 512, a = r() * 7, l = 3 + r() * r() * 26;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 3, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c;
}

/** The kitchen table: planks. */
export function paintTable(): HTMLCanvasElement {
  const [c, g] = canvas(2048, 2048);
  const r = mulberry32(5);
  const rows = 9;
  for (let j = 0; j < rows; j++) {
    const y = (j * 2048) / rows, h = 2048 / rows;
    const l = 33 + r() * 6;
    g.fillStyle = `hsl(${25 + r() * 4},${38 + r() * 6}%,${l}%)`;
    g.fillRect(0, y, 2048, h);
    for (let i = 0; i < 150; i++) {
      const yy = y + r() * h, a = 0.04 + r() * 0.13;
      g.strokeStyle = r() < 0.72 ? `rgba(45,22,8,${a})` : `rgba(255,214,160,${a * 0.7})`;
      g.lineWidth = 0.6 + r() * r() * 5;
      const x0 = r() * 2048 - 400, len = 200 + r() * 900, ph = r() * 7;
      g.beginPath();
      for (let k = 0; k <= 20; k++) {
        const x = x0 + (len * k) / 20;
        g.lineTo(x, yy + Math.sin(x / 190 + ph) * 3 + Math.sin(x / 61 + ph) * 1.2);
      }
      g.stroke();
    }
    g.fillStyle = 'rgba(25,12,5,.55)';
    g.fillRect(0, y, 2048, 3);
    g.fillStyle = 'rgba(255,220,170,.16)';
    g.fillRect(0, y + 3, 2048, 2);
    g.fillStyle = 'rgba(25,12,5,.45)';
    g.fillRect(r() * 2048, y, 3, h);
  }
  return c;
}
