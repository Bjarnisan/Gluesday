/**
 * Edge shadow harness scene (docs/EDGE_OCCLUSION.md, tests/edgeao). OWNER: renderer agent, lane E0.
 *   edgeao   the strip card (harness/edgeaoStrip.ts): a straight-edged piece of every paper, a printer piece on foam and a
 *            printer piece on a cardstock piece, on a light-grey card with no texture and no handling marks.
 *            style=<id> (default cutglue), preset=<scene preset id>, eao=<0..2> (the Edge shadow; default the style's),
 *            bg=<hex>, cardpaper=<paper id>, only=<piece keys, comma>, sweep=<n,n,..> (one render per eao value),
 *            plus every common render parameter (env, ev, rig=0, ...). Use scale=1 or more to see the rings.
 * window.__edgeao = { pieces, card, dpi } tells a script where every piece lies (mm on the card).
 */
import type { SceneFn } from '../main';
import type { PaperTypeId } from '../../model/types';
import { STRIP_CARD_MM, STRIP_DPI, STRIP_PIECES, buildStrip } from '../edgeaoStrip';
import { applySceneParams } from './render';

declare global {
  interface Window {
    __edgeao?: { pieces: typeof STRIP_PIECES; card: typeof STRIP_CARD_MM; dpi: number };
  }
}

const list = (v: string | null) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : null);

export const scenes: Record<string, SceneFn> = {
  edgeao(params) {
    window.__edgeao = { pieces: STRIP_PIECES, card: STRIP_CARD_MM, dpi: STRIP_DPI };
    const eaoParam = params.get('eao');
    const sweep = list(params.get('sweep'));
    const one = (eao: number | undefined, label: string) => {
      const p = buildStrip({
        style: params.get('style') ?? undefined,
        preset: params.get('preset') ?? undefined,
        eao,
        bg: params.get('bg') ?? undefined,
        cardPaper: (params.get('cardpaper') as PaperTypeId | null) ?? undefined,
        only: list(params.get('only')) ?? undefined,
      });
      applySceneParams(p, params);
      return { label, project: p };
    };
    if (sweep) return sweep.map((v) => one(Number(v), `eao ${v}`));
    const eao = eaoParam === null || eaoParam === '' ? undefined : Number(eaoParam);
    return [one(eao, eao === undefined ? 'edge shadow: style value' : `eao ${eao}`)];
  },
};
