/**
 * Debug entry points for the AI UI (used by tests/screenshots). OWNER: AI frontend agent.
 *   ?mat=busy   cutting mat on a procedural ornament photo with a busy background
 *   ?mat=plain  cutting mat on a gingerbread man on a plain background
 *   ?mat=mask   cutting mat pre-filled with a mask (like an AI-generated cut-out)
 *   ?mat=edit   places a cut-out layer, then opens the mat to re-cut it
 *   ?mat=pick   the picture picker with a few project pictures
 *   ?mat=fx&img=<url>[&mask=<url>][&kind=generated][&open=0]  a real picture (served by the test runner)
 *   ?gen=1      the AI generator dialog
 *   ?assets=1   a few pictures in the project + the Assets tab
 * Development server and test build only (testSwitches.ts): the program people get has none of this.
 * window.__ai exposes handles for Playwright, there too.
 */
import { putAsset } from '../../assets/assetStore';
import type { AssetMeta } from '../../model/types';
import { useStore } from '../../state/store';
import { TEST_SWITCHES } from '../../testSwitches';

/** What the cutting mat notes down for the tests; reachable from the page only where the test switches are on. */
export const debugHandles: Record<string, unknown> = {};
if (TEST_SWITCHES) {
  (globalThis as unknown as { __ai: Record<string, unknown> }).__ai = debugHandles;
  debugHandles.store = useStore;
}

function register(...metas: AssetMeta[]) {
  useStore.getState().updateProject(
    (d) => {
      for (const m of metas) d.assets[m.id] = m;
    },
    { noHistory: true },
  );
}

export async function ornamentOnBusyBackground(size = 1400): Promise<{ image: AssetMeta; mask: AssetMeta }> {
  const W = size, H = Math.round(size * 0.75);
  const c = new OffscreenCanvas(W, H);
  const g = c.getContext('2d')!;
  // wooden table
  const wood = g.createLinearGradient(0, 0, 0, H);
  wood.addColorStop(0, '#5a3a22');
  wood.addColorStop(1, '#3a2414');
  g.fillStyle = wood;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(${120 + ((i * 37) % 60)},${70 + ((i * 17) % 40)},${30 + ((i * 7) % 20)},0.18)`;
    g.lineWidth = 1 + ((i * 13) % 5);
    g.beginPath();
    const y = (i / 90) * H;
    g.moveTo(0, y);
    for (let x = 0; x <= W; x += 40) g.lineTo(x, y + Math.sin(x / 90 + i) * 6);
    g.stroke();
  }
  // bokeh fairy lights
  for (let i = 0; i < 40; i++) {
    const x = (i * 211) % W, y = ((i * 137) % (H * 0.5)) + 10, r = 14 + ((i * 29) % 30);
    const b = g.createRadialGradient(x, y, 0, x, y, r);
    const hue = [45, 30, 0, 120][i % 4];
    b.addColorStop(0, `hsla(${hue},90%,75%,0.75)`);
    b.addColorStop(1, `hsla(${hue},90%,60%,0)`);
    g.fillStyle = b;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // pine branch
  g.strokeStyle = '#1f4a26';
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo(W * 0.02, H * 0.85);
  g.quadraticCurveTo(W * 0.3, H * 0.7, W * 0.45, H * 0.95);
  g.stroke();
  for (let i = 0; i < 70; i++) {
    const t = i / 70;
    const x = W * (0.02 + 0.43 * t), y = H * (0.85 - 0.15 * Math.sin(t * Math.PI)) + (t > 0.7 ? (t - 0.7) * H * 0.3 : 0);
    g.strokeStyle = i % 2 ? '#2c6b35' : '#174220';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(i) * 60, y + Math.sin(i * 1.7) * 50);
    g.stroke();
  }
  // ornament
  const cx = W * 0.6, cy = H * 0.55, r = H * 0.27;
  const ball = g.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.05, cx, cy, r);
  ball.addColorStop(0, '#ffe0e0');
  ball.addColorStop(0.22, '#e03030');
  ball.addColorStop(0.85, '#7a0d0d');
  ball.addColorStop(1, '#3d0505');
  g.fillStyle = ball;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#f2c94c';
  g.lineWidth = r * 0.09;
  g.beginPath();
  g.ellipse(cx, cy, r * 0.98, r * 0.24, 0, 0, Math.PI * 2);
  g.stroke();
  for (let i = 0; i < 9; i++) {
    g.fillStyle = '#fff6d0';
    g.beginPath();
    g.arc(cx - r * 0.8 + (i * r * 1.6) / 8, cy - r * 0.45 + Math.sin(i) * 6, r * 0.035, 0, Math.PI * 2);
    g.fill();
  }
  const capW = r * 0.42, capH = r * 0.24;
  const cap = g.createLinearGradient(cx - capW / 2, 0, cx + capW / 2, 0);
  cap.addColorStop(0, '#8a6a12');
  cap.addColorStop(0.4, '#f0d27a');
  cap.addColorStop(1, '#7a5a0a');
  g.fillStyle = cap;
  g.fillRect(cx - capW / 2, cy - r - capH * 0.75, capW, capH);
  g.strokeStyle = '#c9a227';
  g.lineWidth = r * 0.04;
  g.beginPath();
  g.arc(cx, cy - r - capH, r * 0.12, 0, Math.PI * 2);
  g.stroke();
  // soft shadow on the table under the ball
  const sh = g.createRadialGradient(cx + r * 0.2, cy + r * 1.0, 0, cx + r * 0.2, cy + r * 1.0, r * 0.9);
  sh.addColorStop(0, 'rgba(0,0,0,0.45)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = sh;
  g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'source-over';
  // sensor noise
  const id = g.getImageData(0, 0, W, H);
  let s = 12345;
  for (let i = 0; i < id.data.length; i += 4) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const n = ((s >> 16) % 13) - 6;
    id.data[i] += n;
    id.data[i + 1] += n;
    id.data[i + 2] += n;
  }
  g.putImageData(id, 0, 0);
  const image = await putAsset(await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 }), 'source', 'Red bauble on the table.jpg');
  // ground-truth-ish mask
  const m = new OffscreenCanvas(W, H);
  const mg = m.getContext('2d')!;
  mg.fillStyle = '#000';
  mg.fillRect(0, 0, W, H);
  mg.fillStyle = '#fff';
  mg.beginPath();
  mg.arc(cx, cy, r, 0, Math.PI * 2);
  mg.fill();
  mg.fillRect(cx - capW / 2, cy - r - capH * 0.75, capW, capH);
  const mask = await putAsset(await m.convertToBlob({ type: 'image/png' }), 'mask', 'bauble mask.png', { parentId: image.id });
  return { image, mask };
}

export async function gingerbreadOnPlain(size = 1100): Promise<AssetMeta> {
  const W = size, H = size;
  const c = new OffscreenCanvas(W, H);
  const g = c.getContext('2d')!;
  g.fillStyle = '#f7f5f0';
  g.fillRect(0, 0, W, H);
  const body = '#b5672a';
  g.fillStyle = body;
  const cx = W / 2;
  // head
  g.beginPath();
  g.arc(cx, H * 0.26, W * 0.12, 0, Math.PI * 2);
  g.fill();
  // body & limbs as thick round lines
  g.strokeStyle = body;
  g.lineCap = 'round';
  g.lineWidth = W * 0.13;
  g.beginPath();
  g.moveTo(cx, H * 0.35);
  g.lineTo(cx, H * 0.6);
  g.stroke();
  g.lineWidth = W * 0.09;
  g.beginPath();
  g.moveTo(cx - W * 0.22, H * 0.36);
  g.lineTo(cx + W * 0.22, H * 0.36);
  g.moveTo(cx - W * 0.04, H * 0.6);
  g.lineTo(cx - W * 0.16, H * 0.82);
  g.moveTo(cx + W * 0.04, H * 0.6);
  g.lineTo(cx + W * 0.16, H * 0.82);
  g.stroke();
  // icing
  g.strokeStyle = '#fff';
  g.lineWidth = W * 0.008;
  g.beginPath();
  g.arc(cx, H * 0.28, W * 0.05, 0.2, Math.PI - 0.2);
  g.stroke();
  for (const y of [0.42, 0.48, 0.54]) {
    g.fillStyle = ['#d62828', '#2a9d3c', '#d62828'][Math.round(y * 50) % 3];
    g.beginPath();
    g.arc(cx, H * y, W * 0.016, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#2b1a0e';
  g.beginPath();
  g.arc(cx - W * 0.04, H * 0.24, W * 0.012, 0, Math.PI * 2);
  g.arc(cx + W * 0.04, H * 0.24, W * 0.012, 0, Math.PI * 2);
  g.fill();
  // faint shadow
  g.globalCompositeOperation = 'multiply';
  const sh = g.createRadialGradient(cx, H * 0.9, 0, cx, H * 0.9, W * 0.3);
  sh.addColorStop(0, 'rgba(0,0,0,0.08)');
  sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh;
  g.fillRect(0, 0, W, H);
  return putAsset(await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 }), 'source', 'Gingerbread man.jpg');
}

async function run(params: URLSearchParams) {
  const st = useStore.getState();
  const mat = params.get('mat');
  const { openCuttingMat, openGenerate } = await import('./actions');
  if (mat) {
    if (mat === 'plain') {
      const a = await gingerbreadOnPlain();
      register(a);
      openCuttingMat({ assetId: a.id });
    } else if (mat === 'pick') {
      const a = await gingerbreadOnPlain();
      const b = await ornamentOnBusyBackground();
      register(a, b.image);
      openCuttingMat({});
    } else if (mat === 'mask') {
      const b = await ornamentOnBusyBackground();
      register(b.image, b.mask);
      openCuttingMat({ assetId: b.image.id, maskAssetId: b.mask.id });
    } else if (mat === 'fx') {
      // &img=<url>[&mask=<url>][&kind=generated]: a real picture served by the test runner
      const fetchBlob = async (u: string) => {
        const r = await fetch(u);
        if (!r.ok) throw new Error(`fixture ${u}: ${r.status}`);
        return r.blob();
      };
      const imgUrl = params.get('img') ?? '';
      const name = decodeURIComponent(imgUrl.split('/').pop() ?? 'fixture.png');
      const kind = params.get('kind') === 'generated' ? 'generated' : 'source';
      const image = await putAsset(await fetchBlob(imgUrl), kind, name);
      const maskUrl = params.get('mask');
      const mask = maskUrl ? await putAsset(await fetchBlob(maskUrl), 'mask', name.replace(/\.\w+$/, '') + ' mask.png', { parentId: image.id }) : null;
      register(image, ...(mask ? [mask] : []));
      if (params.get('open') !== '0') openCuttingMat({ assetId: image.id, maskAssetId: mask?.id });
    } else if (mat === 'edit') {
      const b = await ornamentOnBusyBackground();
      register(b.image, b.mask);
      const { createImageLayer } = await import('../../model/factory');
      const p = useStore.getState().project;
      const layer = createImageLayer(p, { sourceAssetId: b.image.id, maskAssetId: b.mask.id, crop: { x: 560, y: 180, w: 560, h: 700 }, name: 'Bauble' });
      st.addLayer(layer);
      openCuttingMat({ layerId: layer.id });
    } else {
      const b = await ornamentOnBusyBackground();
      register(b.image);
      openCuttingMat({ assetId: b.image.id });
    }
  }
  if (params.get('gen')) openGenerate({ prompt: params.get('prompt') ?? undefined });
  if (params.get('assets')) {
    const a = await gingerbreadOnPlain();
    const b = await ornamentOnBusyBackground();
    register(a, b.image);
    useStore.getState().setUi({ rightTab: 'assets' });
  }
}

if (TEST_SWITCHES && typeof location !== 'undefined') {
  const params = new URLSearchParams(location.search);
  // test-build smoke tests drive save / reopen and the mood board through the real modules
  debugHandles.projectIO = () => import('../../project/io');
  debugHandles.moodboard = () => import('../../project/moodboard');
  if (params.has('mat') || params.has('gen') || params.has('assets')) {
    // let the app mount first
    setTimeout(() => void run(params).catch((e) => console.error('ai debug', e)), 300);
  }
}
