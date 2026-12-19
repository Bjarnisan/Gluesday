/**
 * Edge fibres harness scene (docs/EDGE_FIBRES.md section 11.2, tests/fibres). OWNER: renderer agent, lane F0.
 *   fibres   the strip card (harness/fibresStrip.ts): a straight-edged piece for every tool on printer, the papers under torn and
 *            scissors, the five skill levels, a rotated, a mirrored, a shrunk and a stretched piece, on a dark card with no
 *            texture, no handling marks and no Edge shadow.
 *            style=<id> (default cutglue), preset=<scene preset id>, efib=<0..2> (the Edge fibres; default the style's),
 *            eao=<0..2> (the Edge shadow; default 0 here), bg=<hex>, cardpaper=<paper id>, only=<piece keys, comma>,
 *            sweep=<n,n,..> (one render per efib value), plus every common render parameter (env, ev, rig=0, ...).
 *            Use scale=4 or more to see the hairs; they do not exist before lane F1 (the shader).
 * window.__fibres = { pieces, card, dpi } tells a script where every piece lies (mm on the card).
 */
import type { SceneFn } from '../main';
import type { PaperTypeId } from '../../model/types';
import { FIBRES_CARD_MM, FIBRES_DPI, FIBRE_PIECES, buildFibresStrip } from '../fibresStrip';
import { applySceneParams } from './render';

declare global {
  interface Window {
    __fibres?: { pieces: typeof FIBRE_PIECES; card: typeof FIBRES_CARD_MM; dpi: number };
  }
}

const list = (v: string | null) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : null);

export const scenes: Record<string, SceneFn> = {
  fibres(params) {
    window.__fibres = { pieces: FIBRE_PIECES, card: FIBRES_CARD_MM, dpi: FIBRES_DPI };
    const efibParam = params.get('efib');
    const sweep = list(params.get('sweep'));
    const one = (efib: number | undefined, label: string) => {
      const p = buildFibresStrip({
        style: params.get('style') ?? undefined,
        preset: params.get('preset') ?? undefined,
        efib,
        bg: params.get('bg') ?? undefined,
        cardPaper: (params.get('cardpaper') as PaperTypeId | null) ?? undefined,
        only: list(params.get('only')) ?? undefined,
      });
      applySceneParams(p, params);
      return { label, project: p };
    };
    if (sweep) return sweep.map((v) => one(Number(v), `efib ${v}`));
    const efib = efibParam === null || efibParam === '' ? undefined : Number(efibParam);
    return [one(efib, efib === undefined ? 'edge fibres: style value' : `efib ${efib}`)];
  },
};
