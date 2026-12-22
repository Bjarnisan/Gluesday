/**
 * EXPERIMENT (little sibling): the paper hand, cut by the real renderer on a flat green card, so that scripts/sibling-hands.mjs
 * can key the green away and keep the paper (sprites in public/sibling/). Nothing in the app uses this scene.
 *   scene=siblingHands
 */
import type { SceneFn } from '../main';
import { createProject, createShapeLayer } from '../../model/factory';
import { captureFinish, captureFor } from '../../model/capture';
import type { Project } from '../../model/types';
import { HAND_CARD, handRings, SLEEVE, type HandPose } from '../../sibling/handShape';
import { mmToPx } from '../../model/units';

function handCard(pose: HandPose): Project {
  const p = createProject({ sizeMm: { w: HAND_CARD.w, h: HAND_CARD.h } });
  p.finish = captureFinish(captureFor('clean'), false);
  p.background = { ...p.background, color: '#00c040', edge: 'clean', surface: 'none', paper: { ...p.background.paper, type: 'cardstock', tint: null } };
  const piece = (ring: [number, number][], color: string, name: string, skill: number) => {
    const l = createShapeLayer(p, 'polygon', color);
    l.name = name;
    l.points = ring.map(([x, y]) => [mmToPx(x + HAND_CARD.ax - HAND_CARD.w / 2, p.canvas.dpi), mmToPx(y + HAND_CARD.ay - HAND_CARD.h / 2, p.canvas.dpi)]);
    l.width = l.height = 10;
    l.transform = { ...l.transform, rotation: 0 };
    l.elevationMm = 0.2;
    l.look = { cut: { tool: 'scissors', skill, marginMm: 0, roughness: 0 }, paper: { type: 'construction', printMode: 'none', wrinkle: 0.12 }, glue: { type: 'none' } };
    p.layers.push(l);
  };
  piece(handRings(pose), '#e9a875', 'hand', 0.45);
  piece(SLEEVE.ring, '#8548b8', 'sleeve', 0.3);
  for (const s of SLEEVE.stripes) piece(s, '#f4c430', 'stripe', 0.2);
  return p;
}

export const scenes: Record<string, SceneFn> = {
  async siblingHands() {
    return (['open', 'pinch', 'point'] as HandPose[]).map((pose) => ({ label: pose, project: handCard(pose) }));
  },
};
