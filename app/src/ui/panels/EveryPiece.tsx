/**
 * Style tab, "Every piece": the card-wide default skill and "stuck down with" (docs/PIECE_DEFAULTS.md section 2 item 5;
 * ledger UI-99). Every piece follows these unless it has its own value on the piece (Follow default | Custom in the Cut
 * and Glue sections). Where a value comes from is said under each control ("The style's own" or "Set by you"), and, only
 * when some pieces have their own, a count with "Make them follow".
 *
 * Interface level: the section and both controls are basic (shown in Simple and in All settings).
 */
import { endCoalesce, useStore } from '../../state/store';
import { GLUE_TYPES } from '../../model/glues';
import { hasPieceDefaults, styleDefaultOf, styleDefaultVariesByKind } from '../../model/pieceDefaults';
import { formatSkill, SKILL_END_NAMES, SKILL_LADDER, SKILL_WORDS } from '../../model/skill';
import { getStyle } from '../../model/styles';
import type { Project } from '../../model/types';
import { effectiveDefault, makePiecesFollow, ownCount, setPieceDefault } from '../../state/pieceDefaults';
import { quickHandFollows } from '../../quick/hand';
import { Button, ChoiceChips, Slider } from '../kit';
import { Setting } from '../level/Setting';
import { ovrLabel, Section, Stops } from './controls';
import {
  DEFAULT_TITLE,
  DRY_START_NOTE,
  EVERY_PIECE_INTRO,
  EVERY_PIECE_RESET_HINT,
  EVERY_PIECE_TITLE,
  MAKE_FOLLOW,
  defaultSourceNote,
  defaultValueName,
  madeFollowStatus,
  makeFollowTitle,
  ownCountLine,
} from './defaultsText';
import { GLUE_SHORT, SKILL_STOPS } from './LookSections';
import { MaterialsNote } from './MaterialsNote';
import { TaskDiffLine, TaskFaders } from './TaskFaders';
import { glueSwatch } from './swatches';
import './defaults.css';

const st = () => useStore.getState();

/** Section reset: both defaults back to the style's own, one undo step. */
function resetDefaults(): void {
  if (!hasPieceDefaults(st().project.pieceDefaults)) return;
  st().updateProject(
    (d) => {
      const before = st().project;
      if (d.pieceDefaults?.dryStart) d.pieceDefaults = { dryStart: true };
      else delete d.pieceDefaults;
      quickHandFollows(before, d);
    },
    { label: "Default skill and attachment: the style's own" },
  );
}

/** "3 pieces have their own skill" and the button that clears them. */
function OwnLine(props: { field: 'skill' | 'glueType'; n: number }) {
  const { field, n } = props;
  return (
    <div className="sp-own">
      <span className="sp-own-text">{ownCountLine(field, n)}</span>
      <Button
        title={makeFollowTitle(field, n)}
        onClick={() => {
          const k = field === 'skill' ? makePiecesFollow('cut', 'skill') : makePiecesFollow('glue', 'type');
          if (k) st().setUi({ status: madeFollowStatus(field, k) });
        }}
      >
        {MAKE_FOLLOW}
      </Button>
    </div>
  );
}

export function EveryPieceSection(props: { project: Project }) {
  const { project } = props;
  const d = project.pieceDefaults;
  const style = getStyle(project.styleId);
  const skill = effectiveDefault(project, 'skill');
  const glue = effectiveDefault(project, 'glueType');
  const skillSet = d?.skill !== undefined;
  const glueSet = d?.glueType !== undefined;
  const skillOwn = ownCount(project, 'cut', 'skill');
  const glueOwn = ownCount(project, 'glue', 'type');
  const skillNote = defaultSourceNote({
    styleName: style.name,
    isSet: skillSet,
    styleValueName: defaultValueName('skill', styleDefaultOf(project.styleId, 'skill')),
    variesByKind: styleDefaultVariesByKind(project.styleId, 'skill'),
  });
  const glueNote = defaultSourceNote({
    styleName: style.name,
    isSet: glueSet,
    styleValueName: defaultValueName('glueType', styleDefaultOf(project.styleId, 'glueType')),
    variesByKind: styleDefaultVariesByKind(project.styleId, 'glueType'),
  });
  return (
    <Section
      title={EVERY_PIECE_TITLE}
      id="style-defaults"
      level="simple"
      collapsible
      className="sp-every"
      onReset={resetDefaults}
      canReset={hasPieceDefaults(d)}
      resetHint={EVERY_PIECE_RESET_HINT}
    >
      <p className="pp-desc sp-every-intro">{EVERY_PIECE_INTRO}</p>
      <Setting level="simple">
        {/* right = more skilled, like the title says; the five levels under it, as in the Cut section */}
        <Slider
          label={ovrLabel(DEFAULT_TITLE.skill, skillSet, () => setPieceDefault('skill', undefined), "Set by you: click to use the style's own again")}
          fx="skill"
          value={skill}
          min={0}
          max={1}
          step={0.01}
          ends={[SKILL_LADDER[0].name, SKILL_LADDER[SKILL_LADDER.length - 1].name]}
          format={formatSkill}
          valueText={formatSkill}
          hint={`Who cut the pieces that follow the default: ${SKILL_END_NAMES[0]} = wobbly, chunky, notched, uneven margins; ${SKILL_END_NAMES[1]} = no mistakes at all`}
          // one undo step for a whole drag: it ends when the pointer lets go
          onGesture={(on) => (on ? undefined : endCoalesce())}
          onChange={(v) => setPieceDefault('skill', v, { coalesce: true })}
        />
        <p className="pp-desc">{SKILL_WORDS}</p>
        <Stops stops={SKILL_STOPS} value={skill} onPick={(v) => setPieceDefault('skill', v)} />
        <p className="pp-desc sp-every-note">{skillNote}</p>
        <TaskDiffLine defaults={d} />
        <MaterialsNote skill={d?.tasks?.materials ?? skill} glue={d?.tasks?.gluing ?? skill} blades={d?.tasks?.cutting ?? skill} />
        {skillOwn > 0 && <OwnLine field="skill" n={skillOwn} />}
      </Setting>
      <Setting level="all">
        <TaskFaders defaults={d} overall={skill} />
      </Setting>
      <Setting level="simple">
        <div className="pp-sub sp-every-gap">{ovrLabel(DEFAULT_TITLE.glueType, glueSet, () => setPieceDefault('glueType', undefined), "Set by you: click to use the style's own again")}</div>
        <ChoiceChips
          value={glue}
          columns={3}
          ariaLabel={DEFAULT_TITLE.glueType}
          options={GLUE_TYPES.map((g) => ({ value: g.id, label: GLUE_SHORT[g.id], swatch: glueSwatch(g.id), hint: `${g.name}: ${g.description}` }))}
          onChange={(v) => setPieceDefault('glueType', v)}
        />
        <p className="pp-desc sp-every-note">{glueNote}{d?.dryStart && !glueSet ? ` ${DRY_START_NOTE}` : ''}</p>
        {glueOwn > 0 && <OwnLine field="glueType" n={glueOwn} />}
      </Setting>
    </Section>
  );
}
