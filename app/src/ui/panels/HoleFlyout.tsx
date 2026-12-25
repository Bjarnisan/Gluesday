/** What opens beside the Holes tool: what to poke with, how big, how far apart in a row, and taking a hole away. */
import { ChoiceChips, Slider } from '../kit';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { GAP_MM, HOLE_TOOLS, holeTool } from '../../holes/make';
import type { PokeTool } from '../../model/pokes';
import { openPage } from '../../model/pages';
import { useStore } from '../../state/store';
import { CutChoice } from './CutChoice';
import { useToolPrefs } from './toolPrefs';

const mm1 = (v: number): string => `${v.toFixed(1)} mm`;

export function HoleFlyout() {
  const kind = useToolPrefs((s) => s.holeKind);
  const sizes = useToolPrefs((s) => s.holeSizes);
  const gap = useToolPrefs((s) => s.holeGapMm);
  const away = useToolPrefs((s) => s.holeAway);
  const set = useToolPrefs((s) => s.set);
  const tool = holeTool(kind);
  // (3D paper and photos of one page know nothing of the page behind it, burn/underPage.ts)
  const outside = useStore((s) => !!s.project.opening && (openPage(s.project) === 'front' || openPage(s.project) === 'back'));
  return (
    <LevelScope id="flyout:hole" title="Holes" level="simple" chip="none">
      <Setting level="simple">
        <CutChoice />
      </Setting>
      <Setting level="simple">
        <div className="pp-sub">Poke with</div>
        <ChoiceChips<PokeTool | 'away'>
          ariaLabel="What you poke with"
          value={away ? 'away' : kind}
          columns={2}
          options={[...HOLE_TOOLS.map((t) => ({ value: t.id, label: t.name, hint: t.hint })), { value: 'away' as const, label: 'Take away', hint: 'Click a hole, or drag over some: the paper is whole again' }]}
          onChange={(v) => set(v === 'away' ? { holeAway: true } : { holeAway: false, holeKind: v })}
        />
      </Setting>
      {away ? null : (
        <>
          <Setting level="simple">
            <Slider label="Size of the hole" fx="size" value={sizes[kind] ?? tool.size} min={tool.min} max={tool.max} step={0.1} format={mm1} onChange={(v) => set({ holeSizes: { ...sizes, [kind]: v } })} />
          </Setting>
          <Setting level="simple">
            <Slider label="Space in a row" fx="letterSpacing" value={gap} min={GAP_MM.min} max={GAP_MM.max} step={0.5} format={mm1} hint="How much paper stays between two holes when you drag" onChange={(v) => set({ holeGapMm: v })} />
          </Setting>
        </>
      )}
      <p className="tb-hint">{away ? 'Click a hole to take it away, or drag over several.' : 'Click for one hole, drag for a row. It goes through the pieces and the card. Skill decides how clean it is.'}</p>
      {outside && !away ? <p className="tb-hint">The inside page shows through the holes in the Standard view and on the folded card. 3D paper and photos of this page show the table there.</p> : null}
    </LevelScope>
  );
}
