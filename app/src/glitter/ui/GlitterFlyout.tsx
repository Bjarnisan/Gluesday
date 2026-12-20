/**
 * The flyout of the glitter tool (docs/GLITTER.md 1.7): a checklist of three steps (Glue, Pour, Blow) that never moves on
 * by itself, then the controls of the open step.
 *
 *   Simple: the steps, then Brush size (Glue) / Colour, Amount and "Cover all glue" (Pour) / Blow (Blow).
 *   All adds: Flake size and Stream width (Pour), Blow strength (Blow).
 *
 * Every control declares its level. Words come from ../text.ts.
 */
import { useEffect } from 'react';
import { engine } from '../../engine/Engine';
import { useStore } from '../../state/store';
import { Button, ChoiceChips, Slider, type IconName } from '../../ui/kit';
import { LevelScope } from '../../ui/level/LevelScope';
import { Setting } from '../../ui/level/Setting';
import { mm } from '../../ui/panels/format';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { GLITTER_SIZES, GLITTER_STRENGTHS, MIX_SHARE_MAX, MIX_SHARE_MIN, normBlowAngle, normBlowDir, POUR_AMOUNT_MAX, POUR_AMOUNT_MIN, POUR_STREAM_MM_MAX, POUR_STREAM_MM_MIN, type GlitterSize, type GlitterStrength } from '../model';
import { blowGlitter, pourGlitter } from '../actions';
import { checklistKey, parseChecklistKey } from '../steps';
import { GLITTER_STEP_IDS, blowStepHintFor, GLITTER_TEXT, stepHint, type GlitterStep } from '../text';
import { effectiveDefault } from '../../state/pieceDefaults';
import { blowDirForSkill } from '../skill';
import { DirPad } from './DirPad';
import { InkPicker } from './InkPicker';
import './glitter.css';

export function GlitterFlyout() {
  // The glitter tool was chosen: compile the flake program now, so the first pour does not hitch (glitter-startup-cost)
  useEffect(() => {
    engine.primeGlitter();
  }, []);
  const step = useToolPrefs((s) => s.glitterStep);
  const ink = useToolPrefs((s) => s.glitterInk);
  const size = useToolPrefs((s) => s.glitterSize);
  const amount = useToolPrefs((s) => s.glitterAmount);
  const streamMm = useToolPrefs((s) => s.glitterStreamMm);
  const strength = useToolPrefs((s) => s.glitterStrength);
  const dir = useToolPrefs((s) => s.glitterDir);
  const mixShare = useToolPrefs((s) => s.glitterMixShare);
  const mixInk = useToolPrefs((s) => s.glitterMixInk);
  // At Daycare a blow never goes down the card: say so when a downward direction is picked
  const daycareDown = useStore((s) => blowDirForSkill(dir, effectiveDefault(s.project, 'skill')).changed);
  const busy = useToolPrefs((s) => s.glitterBusy);
  const set = useToolPrefs((s) => s.set);
  const brush = useStore((s) => s.ui.glueBrushMm);
  const setUi = useStore((s) => s.setUi);
  const done = parseChecklistKey(useStore((s) => checklistKey(s.project, s.selection)));
  const T = GLITTER_TEXT;

  return (
    <LevelScope id="flyout:glitter" title={T.title} level="simple" chip="none">
      <Setting level="simple">
        <div className="gl-steps">
          <ChoiceChips<GlitterStep>
            ariaLabel={T.stepsLabel}
            value={step}
            columns={3}
            options={GLITTER_STEP_IDS.map((id) => ({
              value: id,
              label: T.steps[id].label,
              icon: (done[id] ? 'check' : undefined) as IconName | undefined,
              hint: `${T.steps[id].hint} (${done[id] ? T.stepDone : T.stepTodo})`,
            }))}
            onChange={(v) => set({ glitterStep: v })}
          />
        </div>
      </Setting>

      {step === 'glue' && (
        <Setting level="simple">
          <Slider label={T.brush} fx="brush" value={brush} min={2} max={40} step={0.5} format={mm} hint={T.brushHint} onChange={(v) => setUi({ glueBrushMm: v })} />
        </Setting>
      )}

      {step === 'pour' && (
        <>
          <Setting level="simple">
            <div className="pp-sub">{T.colour}</div>
            <InkPicker value={ink} onChange={(id) => set({ glitterInk: id })} />
          </Setting>
          <Setting level="all">
            <div className="pp-sub">{T.size}</div>
            <ChoiceChips<GlitterSize>
              ariaLabel={T.size}
              value={size}
              columns={2}
              options={GLITTER_SIZES.map((s) => ({ value: s, label: T.sizes[s].label, hint: T.sizes[s].hint }))}
              onChange={(v) => set({ glitterSize: v })}
            />
          </Setting>
          <Setting level="all">
            <Slider
              label={T.mixShare}
              fx="count"
              value={mixShare}
              min={0}
              max={MIX_SHARE_MAX}
              step={0.05}
              format={(v) => (v < MIX_SHARE_MIN ? T.mixOff : T.mixPercent(v))}
              hint={T.mixShareHint}
              onChange={(v) => set({ glitterMixShare: v })}
            />
            {mixShare >= MIX_SHARE_MIN && (
              <>
                <div className="pp-sub">{T.mixColour}</div>
                <InkPicker ariaLabel={T.mixColour} value={mixInk} onChange={(id) => set({ glitterMixInk: id })} />
              </>
            )}
          </Setting>
          <Setting level="simple">
            <Slider label={T.amount} fx="count" value={amount} min={POUR_AMOUNT_MIN} max={POUR_AMOUNT_MAX} step={0.1} format={(v) => v.toFixed(1)} hint={T.amountHint} onChange={(v) => set({ glitterAmount: v })} />
          </Setting>
          <Setting level="all">
            <Slider label={T.stream} fx="width" value={streamMm} min={POUR_STREAM_MM_MIN} max={POUR_STREAM_MM_MAX} step={0.5} format={mm} hint={T.streamHint} onChange={(v) => set({ glitterStreamMm: v })} />
          </Setting>
          <Setting level="simple">
            <Button
              size="lg"
              className="gl-action"
              icon="glue"
              disabled={busy !== null}
              title={T.coverAllHint}
              onClick={() => {
                set({ glitterStep: 'pour' });
                void pourGlitter({ path: null });
              }}
            >
              {T.coverAll}
            </Button>
          </Setting>
        </>
      )}

      {step === 'blow' && (
        <>
          <Setting level="simple">
            <div className="pp-sub">{T.dir}</div>
            <DirPad value={normBlowDir(dir)} onChange={(d) => set({ glitterDir: d })} />
            {daycareDown && <p className="tb-hint">{T.daycareDirHint}</p>}
          </Setting>
          <Setting level="all">
            <Slider
              label={T.angle}
              fx="rotation"
              value={normBlowAngle(dir)}
              min={0}
              max={359}
              step={1}
              format={(v) => `${Math.round(v)}°`}
              hint={T.angleHint}
              onChange={(v) => set({ glitterDir: normBlowAngle(v) })}
            />
          </Setting>
          <Setting level="all">
            <div className="pp-sub">{T.strength}</div>
            <ChoiceChips<GlitterStrength>
              ariaLabel={T.strength}
              value={strength}
              columns={3}
              options={GLITTER_STRENGTHS.map((s) => ({ value: s, label: T.strengths[s].label, hint: T.strengths[s].hint }))}
              onChange={(v) => set({ glitterStrength: v })}
            />
          </Setting>
          <Setting level="simple">
            <Button
              size="lg"
              variant="primary"
              className="gl-action"
              icon="glitter"
              disabled={busy !== null}
              title={`${blowStepHintFor(dir).replace(/\.$/, '')} (B)`}
              onClick={() => {
                set({ glitterStep: 'blow' });
                void blowGlitter();
              }}
            >
              {done.blow ? T.blowAgain : T.blow}
            </Button>
          </Setting>
        </>
      )}

      <p className="tb-hint" role="status">
        {stepHint(step, busy, dir)}
      </p>
    </LevelScope>
  );
}
