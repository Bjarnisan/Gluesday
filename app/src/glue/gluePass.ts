/**
 * GPU passes for glue underlays, tape strips and painted glue. OWNER: glue/tape agent.
 * PLACEHOLDER: draws nothing.
 */
import type { GluePassApi } from '../render/contracts';
import type { GLKit } from '../render/glkit';

export function createGluePass(kit: GLKit): GluePassApi {
  void kit;
  return {
    drawGlueUnderlay() {},
    drawPieceOverlay() {},
    drawTapeLayer() {},
    drawGlueLayer() {},
    dispose() {},
  };
}
