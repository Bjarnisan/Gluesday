/**
 *   writing        one message at the five skill levels (tool=felt|crayon|pencil|poster, level=0..4 for one card)
 *   writing-chart  every character of the hand alphabet (skill=, tool=)
 */
import type { SceneFn } from '../main';
import { createProject, createTextLayer } from '../../model/factory';
import type { MarkTool } from '../../build/marks/types';
import type { Project, TextLayer } from '../../model/types';

const mm = (v: number) => Math.round((v * 300) / 25.4);
const NAMES = ['Daycare', 'Kindergarten', 'Weekend crafter', 'Master', 'God-like'];

function card(id: string, w: number, h: number): Project {
  const p = createProject({ styleId: 'cartoon' });
  p.canvas = { widthPx: mm(w), heightPx: mm(h), dpi: 300, presetId: 'custom' };
  p.id = `scene_${id}`;
  p.background = { ...p.background, color: '#f6f2e8', paper: { ...p.background.paper, type: 'cardstock', tint: null } };
  p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false };
  p.lighting = { ...p.lighting, azimuthDeg: 125, elevationDeg: 38, softness: 0.3, ambient: 0.4, intensity: 1 };
  delete p.lighting.rig;
  return p;
}

function write(p: Project, text: string, tool: MarkTool, color: string, sizeMm: number, x: number, y: number, skill: number): void {
  const l: TextLayer = createTextLayer(p, text);
  Object.assign(l, { id: `w${p.layers.length}`, seed: 41 + p.layers.length, written: { v: 1, tool }, sizeMm, colorMode: 'single', palette: [color], align: 'center' });
  l.transform = { ...l.transform, x: mm(x), y: mm(y), rotation: 0, scale: 1 };
  l.look = { ...l.look, cut: { ...l.look.cut, skill } };
  p.layers.push(l);
}

const CHART = 'ABCDEFGHIJKLM\nNOPQRSTUVWXYZ\nÆØÅ æøå\nabcdefghijklm\nnopqrstuvwxyz\n0123456789\n.,:;!?\'"-()/&+=*#%@€£$\néèêëáàâäñçüöšž ♥★☺';

export const scenes: Record<string, SceneFn> = {
  writing(q) {
    const tool = (q.get('tool') ?? 'felt') as MarkTool;
    const one = q.get('level');
    return [0, 1, 2, 3, 4]
      .filter((i) => one === null || +one === i)
      .map((i) => {
        const p = card(`writing_${i}`, 127, 88);
        write(p, 'Dear Grandma,\nmerry Christmas! Thank you for the warm socks.\nLove from Ole ♥', tool, q.get('color') ?? '#1c3f94', 7, 63.5, 44, i / 4);
        return { label: NAMES[i], project: p };
      });
  },
  'writing-chart'(q) {
    const tool = (q.get('tool') ?? 'felt') as MarkTool;
    const p = card('writing_chart', 140, 150);
    write(p, CHART, tool, '#1a1a1a', 7.5, 70, 75, parseFloat(q.get('skill') ?? '1'));
    return p;
  },
};
