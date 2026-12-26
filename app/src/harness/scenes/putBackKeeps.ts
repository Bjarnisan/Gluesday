/**
 * A piece thrown away For keeps and put back from the desk (desk/mend.ts), made the way the program makes it: the delete
 * with its peel marks and desk record, then "Put back on the card".
 *   put-back   kind=rip|half|ball|peel; rows: as before this work, and now; columns: Daycare, Weekend crafter, Master.
 *              one=<0..1> and old=1: a single card. Every common render parameter as in render.ts.
 */
import type { SceneFn } from '../main';
import type { Project } from '../../model/types';
import { skillName } from '../../model/skill';
import { createProject, createShapeLayer } from '../../model/factory';
import { engine } from '../../engine/Engine';
import { putBackScrap } from '../../desk/putBack';
import { recordDesk } from '../../desk/record';
import { deskScene } from '../../desk/scene';
import { tearOf } from '../../fx/tear';
import { withPeels } from '../../state/peel';
import { applySceneParams } from './render';

export type Case = 'rip' | 'half' | 'ball' | 'peel';

/** Puts one piece on the card `p`, throws it away and fetches every bit of it back. `old`: as For keeps did it before. */
export async function putBackCase(p: Project, kind: Case, skill: number, old = false): Promise<Project> {
  const ppm = p.canvas.dpi / 25.4;
  const l = createShapeLayer(p, kind === 'peel' ? 'rect' : kind === 'ball' ? 'rect' : 'heart', kind === 'half' ? '#2f7d4a' : kind === 'peel' ? '#e8b52c' : '#b3262b');
  l.width = Math.round(64 * ppm);
  l.height = Math.round((kind === 'peel' || kind === 'ball' ? 46 : 60) * ppm);
  l.transform = { ...l.transform, x: p.canvas.widthPx * 0.5, y: p.canvas.heightPx * 0.5, rotation: -0.05, scale: 1 };
  l.look = { ...l.look, cut: { ...l.look.cut, marginMm: 0 }, paper: { ...l.look.paper, type: 'construction' } };
  p.editMode = 'keeps';
  p.layers = [l];
  // (the same damage at every level: thrown away by a middle hand, mended by the one asked for)
  p.layers[0].look.cut = { ...l.look.cut, skill: 0.5 };
  for (let i = 0; ; i++) {
    l.id = `piece${i}`;
    l.seed = 60 + i;
    const t = tearOf(p, l, p.updatedAt);
    if (kind === 'rip' ? t?.kind === 'small' : kind === 'half' ? t?.kind === 'half' : !t) break;
    if (i > 2000) throw new Error(`no ${kind}`);
  }
  // (built first, as on the screen: the desk and the card's marks take the outline the scissors cut)
  const built = (await engine.builder.ensure(p, l))!;
  let d = JSON.parse(JSON.stringify(recordDesk(p, withPeels(p, { ...p, layers: [] }), { outlineOf: () => built }).project)) as Project;
  for (const e of d.desk!.events)
    if (e.k === 'discard') {
      e.src!.look.cut = { ...e.src!.look.cut, skill };
      e.how = kind === 'ball' ? 'ball' : e.how === 'ball' ? 'aside' : e.how;
    }
  d.editMode = old ? 'stuck' : 'keeps';
  // (a tear through a notch can make three bits: all of them come back)
  const total = deskScene(d).scraps.filter((s) => s.kind === 'half').length || 1;
  for (let n = 0; n < 6; n++) {
    d = JSON.parse(JSON.stringify(d)) as Project; // (the desk scene is kept by the object, as immer would change it)
    const all = deskScene(d).scraps.filter((s) => s.kind === 'piece' || s.kind === 'half' || s.kind === 'ball');
    if (!all.length) break;
    putBackScrap(d, { scrap: all[0], total, now: 0 });
  }
  d.editMode = 'keeps';
  delete d.desk;
  return d;
}

async function card(params: URLSearchParams, kind: Case, skill: number, old: boolean): Promise<Project> {
  const p = createProject({ styleId: params.get('style') ?? 'cutglue' });
  p.id = `put_back_${kind}`;
  const ppm = p.canvas.dpi / 25.4;
  p.canvas = { ...p.canvas, widthPx: Math.round(92 * ppm), heightPx: Math.round(82 * ppm) };
  const d = await putBackCase(p, kind, skill, old);
  applySceneParams(d, params);
  return d;
}

export const scenes: Record<string, SceneFn> = {
  async 'put-back'(params) {
    const kind = (params.get('kind') ?? 'rip') as Case;
    const one = params.get('one');
    if (one !== null) return card(params, kind, Number(one), params.get('old') === '1');
    const levels = [0, 0.5, 0.75].map((s) => [skillName(s), s] as const);
    const out = [];
    for (const old of [true, false]) for (const [name, s] of levels) out.push({ label: `${old ? 'before' : 'now'}: ${name}`, project: await card(params, kind, s, old) });
    return out;
  },
};
