/** The needle tool on the card: a dab, a drawn line, a word, or a click on a piece to prick round it. */
import { createCraftLayer, craftSkill } from '../../craftbox/model';
import { aroundLines, gapMm, isPins, MOST_HOLES, NEEDLE_DEFAULT, pierce, pinWordLines, prickHoles, round, type Pierced } from '../../craftbox/pins';
import { engine, layerMatrix } from '../../engine/Engine';
import { groupIndex } from '../../model/groups';
import { candleLit } from '../../model/candle';
import type { Project, Vec2 } from '../../model/types';
import { mat3Apply, mat3Invert } from '../../render/glkit';
import { randomSeed } from '../../util/random';
import { useStore } from '../../state/store';
import { useToolPrefs } from '../panels/toolPrefs';
import { isStickable } from '../panels/holdState';
import { toast } from '../project/overlays';
import { setCandle } from '../candle/ops';
import { hitTestAll } from './geometry';

export const CANDLE_OFFER = 'A pin picture shows by candlelight.';
export const CANDLE_BUTTON = 'Light the candle to see it';

/** Pieces the pin can go through, as they lie now. */
export function piercedPieces(p: Project): Pierced[] {
  const gi = groupIndex(p);
  const out: Pierced[] = [];
  for (const l of p.layers) {
    if ((l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape') || !gi.visible(l) || l.behind) continue;
    const rings = engine.outlines(l.id);
    if (!rings.length) continue;
    const inv = mat3Invert(layerMatrix(l, null));
    out.push({ id: l.id, rings, scale: Math.abs(l.transform.scale), toLocal: (x, y) => mat3Apply(inv, x, y) as Vec2 });
  }
  return out;
}

const lengthPx = (points: readonly Vec2[]): number => points.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - points[i][0], q[1] - points[i][1]), 0);

/** What a press of the needle tool that went through `points` (canvas px) does. False: there was nothing to prick. */
export function prickAt(points: readonly Vec2[], zoom: number): boolean {
  const s = useStore.getState();
  const p = s.project;
  const prefs = useToolPrefs.getState();
  const size = prefs.craftSizes.pins ?? NEEDLE_DEFAULT;
  const k = p.canvas.dpi / 25.4;
  const skill = craftSkill(p, createCraftLayer('pins', 0, 0));
  const word = prefs.pinWord.trim();
  let gap = gapMm(prefs.pinClose, size);
  const mm = (q: Vec2): [number, number] => [q[0] / k, q[1] / k];
  let lines: [number, number][][];
  let room: number | undefined;
  if (word) {
    const [cx, cy] = mm(points[0]);
    lines = pinWordLines(word).map((l) => l.map(([x, y]) => [x + cx, y + cy]));
    // (letters are small and curved: holes any further apart and the word is not read)
    gap = Math.min(gap, Math.max(size * 1.35, 2.4));
    room = 14;
  } else if (lengthPx(points) >= 10 / zoom) lines = [points.map(mm)];
  else {
    const hit = hitTestAll(p, points[0][0], points[0][1], { tolPx: 3 / zoom });
    const l = p.layers.find((x) => x.id === hit);
    if (l && isStickable(l) && l.kind !== 'craft') {
      const rings = engine.outlines(l.id).map((r) => r.map(([x, y]) => mm([x, y])));
      lines = aroundLines(rings, prefs.pinThrough);
    } else lines = [[mm(points[0])]];
  }
  const holes = prickHoles({ lines, gap, size, skill, seed: randomSeed(), room }).map((v) => v * k);
  if (!holes.length) return false;

  const first = !p.layers.some(isPins);
  const pieces = piercedPieces(p);
  s.updateProject((d) => {
    const name = word ? `Pin holes "${word}"` : 'Pin holes';
    // one layer gathers what one needle pricks by hand (a word is a thing of its own)
    let into = word
      ? undefined
      : d.layers.filter(isPins).find((l) => l.name === 'Pin holes' && l.sizeMm === size && l.visible && !l.transform.rotation && l.transform.scale === 1 && !l.transform.flipX && (l.holes?.length ?? 0) + holes.length <= MOST_HOLES * 3); // own flag
    if (!into) {
      into = createCraftLayer('pins', holes[0], holes[1], { sizeMm: size, name, holes: [] });
      // at the bottom: holes in the card lie under everything that is glued on it
      d.layers.unshift(into);
      into = d.layers[0] as typeof into;
    }
    const { x, y } = into.transform;
    into.holes = [...(into.holes ?? []), ...holes.map((v, i) => round(i % 3 === 0 ? v - x : i % 3 === 1 ? v - y : v))];
    // the pin went through whatever is glued there
    for (const [id, own] of pierce(holes, pieces)) {
      const l = d.layers.find((q) => q.id === id);
      if (l) l.punctures = { ...l.punctures, [into.id]: [...(l.punctures?.[into.id] ?? []), ...own] };
    }
  }, { label: word ? 'Prick a word' : 'Prick holes' });
  s.setUi({ status: `Pricked ${holes.length / 3} ${holes.length === 3 ? 'hole' : 'holes'}` });
  if (first && !candleLit(p)) toast(CANDLE_OFFER, 'ok', 9000, { label: CANDLE_BUTTON, onClick: () => setCandle(true) });
  return true;
}
