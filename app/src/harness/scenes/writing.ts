/**
 *   writing        one message at the five skill levels (tool=felt|crayon|pencil|poster, level=0..4 for one card)
 *   writing-big    capitals drawn round and coloured in, at the five levels (tool=, text=, colours=1: some letters in others)
 *   writing-chart  every character of the hand alphabet (skill=, tool=)
 */
import type { SceneFn } from '../main';
import { createProject, createTextLayer } from '../../model/factory';
import type { MarkTool } from '../../build/marks/types';
import { WRITTEN_BITE, WRITTEN_BLOCK, WRITTEN_EDGE, WRITTEN_FLOW } from '../../model/newMarks';
import { SKILL_LADDER } from '../../model/skill';
import type { Project, TextLayer } from '../../model/types';

const mm = (v: number) => Math.round((v * 300) / 25.4);
const BIG_CAP_MM = 30;
const NAMES = SKILL_LADDER.map((s) => s.name);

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
        const p = card(`writing_${i}`, 127, 104);
        write(p, 'Dear Grandma,\nmerry Christmas! Thank you for the warm socks.\nLove from Ole ♥', tool, q.get('color') ?? '#1c3f94', 7, 63.5, 52, i / 4);
        return { label: NAMES[i], project: p };
      });
  },
  'writing-tools'(q) {
    const skill = parseFloat(q.get('skill') ?? '0.25');
    const pens: [MarkTool, string][] = [['felt', '#c01c6a'], ['crayon', '#c8202c'], ['pencil', '#1c4aa8'], ['poster', '#14632c']];
    return pens.map(([tool, color]) => {
      const p = card(`writing_${tool}`, 100, 62);
      write(p, 'God jul, Bestemor!\nKlem fra Åse', tool, color, 9, 50, 31, skill);
      return { label: tool, project: p };
    });
  },
  'writing-long'() {
    const long = 'Dear Grandma, merry Christmas! Thank you for the warm socks, I wear them every day, even in bed. We have a tree now and I made the star myself. Mum says you can come on Sunday and then we will bake gingerbread. Love from Ole ♥';
    return [0, 2, 4].map((i) => {
      const p = card(`writing_long_${i}`, 100, 100);
      write(p, long, 'felt', '#1c3f94', 7, 50, 80, i / 4);
      return { label: NAMES[i], project: p };
    });
  },
  'writing-big'(q) {
    const tool = (q.get('tool') ?? 'crayon') as MarkTool, text = q.get('text') ?? 'HAPPY\nMOTHER\'S\nDAY ♥';
    return [0, 1, 2, 3, 4].map((i) => {
      const p = card(`writing_big_${i}`, 148, 128);
      write(p, text, tool, '#c8202c', BIG_CAP_MM, 74, 64, i / 4);
      const l = p.layers[0] as TextLayer;
      l.written = { v: 1, tool, e: WRITTEN_EDGE, flow: WRITTEN_FLOW, bite: WRITTEN_BITE, block: WRITTEN_BLOCK };
      if (q.get('colours')) Object.assign(l, { colorMode: 'alternate', palette: ['#c8202c', '#14632c', '#1c4aa8'] });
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
