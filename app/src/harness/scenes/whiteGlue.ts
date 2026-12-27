/**
 * White glue and glue stick on white card and on coloured paper (GLU-155). RENDERED pictures only.
 *   white-glue   a squeezed line, a dab and a brushed smear across the card and a blue piece (&g=stick: two swipes of the stick).
 *     &wet=1: still wet, &old=1: as a card saved before these looks, &skill=0..1, &seed, &candle=1: by candlelight,
 *     &as=standard|three|photo|low (low: a photo from low and close), &tilt, &yaw, &ax, &ay, &span, &px, &samples; &fine=1&x0&y0: a 1500 x 1000 part of the Very best photo
 */
import type { SceneFn } from '../main';
import { captureFinish, captureFor } from '../../model/capture';
import { createGlueLayer, createProject, createShapeLayer } from '../../model/factory';
import { getPaperType } from '../../model/papers';
import type { GlueLayer, Project, Vec2 } from '../../model/types';

const DPI = 300;
const mm = (v: number) => Math.round((v * DPI) / 25.4);
const num = (q: URLSearchParams, k: string, d: number): number => {
  const v = q.get(k);
  return v === null ? d : parseFloat(v);
};

export function whiteGlueCard(q: URLSearchParams): Project {
  const skill = num(q, 'skill', 0.5), stick = q.get('g') === 'stick', p = createProject({ styleId: 'kindergarten' });
  p.canvas = { widthPx: mm(90), heightPx: mm(60), dpi: DPI, presetId: 'custom' };
  p.id = 'scene_white_glue';
  p.background = { ...p.background, color: q.get('bgc') ?? getPaperType('cardstock').baseColor, imageAssetId: null, paper: { ...p.background.paper, type: 'cardstock', tint: null, wrinkle: 0, aging: 0 } };
  p.finish = captureFinish(captureFor('clean'), false);
  p.lighting = { ...p.lighting, azimuthDeg: 125, elevationDeg: num(q, 'el', 45), softness: 0.4, ambient: 0.4, intensity: 1 };
  const s = createShapeLayer(p, 'rect', q.get('col') ? `#${q.get('col')}` : '#2f6bb5');
  s.id = 'blue';
  s.width = mm(42);
  s.height = mm(54);
  s.seed = 11;
  s.transform = { ...s.transform, x: mm(66), y: mm(30), rotation: 0.02 };
  s.look = {
    cut: { ...s.look.cut, tool: 'scissors', skill: 0.75, marginMm: 0 },
    paper: { ...s.look.paper, type: 'construction', printMode: 'auto', wrinkle: 0, aging: 0 },
    glue: { ...s.look.glue, type: 'glue-stick', amount: 0.3, mess: 0 },
  };
  p.layers.push(s);
  const l = createGlueLayer(p) as GlueLayer, pt = (x: number, y: number): Vec2 => [mm(x), mm(y)];
  l.id = 'white-glue';
  l.glue = stick ? 'glue-stick' : 'pva';
  l.seed = num(q, 'seed', 46);
  if (q.get('wet') === '1') l.wet = true;
  l.laid = { v: 1, skill, ...(q.get('old') === '1' ? {} : NEW_MARKS) };
  const line = (pts: [number, number][], widthMm: number) => {
    const out: Vec2[] = [];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 1.5));
      for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push(pt(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n));
    }
    return { points: out, widthMm };
  };
  l.strokes = stick
    ? [line([[6, 15], [40, 13], [84, 17]], 14), line([[10, 46], [30, 36], [50, 48], [78, 40]], 12)]
    : [
        line([[8, 12], [20, 7], [32, 16], [46, 9], [60, 15], [80, 9]], 3.5),
        { points: [pt(20, 31)], widthMm: 9 },
        { points: [pt(66, 30)], widthMm: 9 },
        line([[10, 47], [40, 50], [80, 45]], 11),
      ];
  p.layers.push(l);
  if (q.get('candle') === '1') p.candle = { v: 1, on: true, light: 0.5 };
  return p;
}

const NEW_MARKS = { film: 1 as const };

export const scenes: Record<string, SceneFn> = {
  async 'white-glue'(q) {
    const as = q.get('as') ?? 'standard', p = whiteGlueCard(q), fine = q.get('fine') === '1';
    if (as !== 'photo' && as !== 'low') return [{ label: `RENDERED ${as}`, project: p }];
    const stage = document.getElementById('stage')!;
    const { openStudio } = await import('../../raytrace/photo/session');
    const { ANGLES } = await import('../../raytrace/photo/camera');
    const studio = await openStudio(p), width = Math.round(num(q, 'px', fine ? 8000 : 1350)), height = Math.round(width * (as === 'photo' ? 60 / 90 : 0.56));
    const close = { ...ANGLES.find((a) => a.id === 'close')!, yaw: num(q, 'yaw', -14), tilt: num(q, 'tilt', 55), at: [num(q, 'ax', 0.4), num(q, 'ay', 0.4)] as [number, number], span: num(q, 'span', 0.55), blur: 0.0008 };
    const px = await studio.take(as === 'photo' ? ANGLES.find((a) => a.id === 'card')! : close, { width, height, samples: Math.round(num(q, 'samples', 48)), ...(fine ? { fine, part: { x: Math.round(num(q, 'x0', 0.05) * width), y: Math.round(num(q, 'y0', 0.55) * height), width: 1500, height: 1000 } } : {}) }, {});
    studio.close();
    const c = document.createElement('canvas');
    c.width = px.width;
    c.height = px.height;
    c.id = 'photo';
    c.style.cssText = 'display:block;margin:10px';
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
    stage.appendChild(c);
    return [];
  },
};
