/** The one hook between the renderer choice (state/renderMode.ts) and the Engine. Mounted by the Viewport. */
import { useEffect } from 'react';
import { engine } from '../../engine/Engine';
import { renderModeDef } from '../../engine/renderModes';
import { useRenderMode } from '../../state/renderMode';
import { useStore } from '../../state/store';

const say = (status: string) => useStore.getState().setUi({ status });

/** Before `engine.attach` (first paint): the mode the page starts in, so no other renderer is built for nothing. */
export function primeRenderMode(): void {
  const { wanted } = useRenderMode.getState();
  if (wanted !== engine.getRenderMode()) void engine.setRenderMode(wanted);
}

export function useRenderModeSync(): void {
  const wanted = useRenderMode((s) => s.wanted);
  const orbit = useRenderMode((s) => s.orbit);
  const canOrbit = useRenderMode((s) => s.status.canOrbit);
  useEffect(() => {
    const push = () => useRenderMode.getState().report(engine.getModeStatus());
    const off = engine.onModeStatus(push);
    push();
    return off;
  }, []);
  useEffect(() => {
    const now = engine.getModeStatus();
    if ((now.pending ?? now.mode) === wanted) return;
    const name = renderModeDef(wanted)?.label ?? wanted;
    say(`Renderer: getting ${name} ready`);
    void engine.setRenderMode(wanted).then((r) => {
      if (r.ok) say(`Renderer: ${name}`);
      else if (engine.getModeStatus().error) say(`${name} cannot be used: ${r.reason}`);
    });
  }, [wanted]);
  useEffect(() => engine.setView({ orbit: orbit && canOrbit ? orbit : undefined }), [orbit, canOrbit]);
}
