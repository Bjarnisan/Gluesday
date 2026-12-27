/**
 * Status bar: a paper strip along the bottom with the status message / busy spinner, the card
 * style and the AI helper indicator. The AI indicator reads the shared, polled AI status
 * (ai/status.ts via useAiStatus: fast polling while the helper is down or warming its models up,
 * slow once it is ready) and says "AI warming up" while the models load. Zoom lives in the
 * viewport's own view controls only (one zoom control). Only the message is a live
 * region, so the piece count and chips are not announced on every change.
 * OWNER: UI theme agent.
 */
import { useEffect } from 'react';
import { useStore } from '../../state/store';
import { getStyle } from '../../model/styles';
import { isWarming } from '../../ai/status';
import { useAiStatus } from '../ai/useAiStatus';
import { Icon, PaperSheet, Spinner } from '../kit';
import { useUiTheme } from '../theme/useUiTheme';
import { AI_PART_NAMES } from '../dialogs/AiStatusDialog';
import { aiSummary, listModels, useMenuUi } from './menuStore';
import * as A from './actions';
import { pickSummary } from './groupMenu';
import { cardMode } from '../panels/holdState';
import { useToolPrefs } from '../panels/toolPrefs';
import { getGlueType } from '../../model/glues';
import { storedMode } from '../../state/mode';
import { ModeSwitch } from './ModeSwitch';
import { useEngineStatus } from '../viewport/EngineStatus';
import { installStatusFeedback } from './statusFeedback';
import './menus.css';

const FINISHING_TEXT = 'Getting the paper effects ready…';

export function StatusBar() {
  const theme = useUiTheme();
  useEffect(installStatusFeedback, []);
  const status = useStore((s) => s.ui.status);
  const busy = useStore((s) => s.ui.busy);
  // a paper effect still on its way (Engine status): said in place of the last message, which comes back after
  const finishing = useEngineStatus().finishing === true;
  const styleId = useStore((s) => s.project.styleId);
  const layers = useStore((s) => s.project.layers.length);
  // what is picked, counted as a person sees it: a whole group is one thing (`Snowman (group of 4) picked`), not four
  const sel = useStore((s) => pickSummary(s.project, s.selection).units);
  const selText = useStore((s) => pickSummary(s.project, s.selection).text);
  // Dry fit / Stuck down / Gluing: derived from the pieces' glue and the tool in hand (panels/holdState.ts)
  const glueType = useToolPrefs((s) => s.glueType);
  const modeKey = useStore((s) => {
    const m = cardMode(s.project, s.ui.tool, getGlueType(glueType).name);
    return `${m.id}|${m.text}|${m.tip}`;
  });
  const [modeId, modeText, ...modeTipParts] = modeKey.split('|');
  // the part of the mode switch that is lit: the card's chosen mode, else the one the chip derives from the glue
  const shownMode = useStore((s) => storedMode(s.project)) ?? (modeId === 'dry-fit' ? 'dry-fit' : 'stuck');
  const aiStatus = useAiStatus();
  // undefined = not known yet, null = offline (the shapes aiSummary / the tooltip expect)
  const health = aiStatus.state === 'online' ? aiStatus.health : aiStatus.state === 'offline' ? null : undefined;
  const warming = isWarming(health);
  const ai = aiSummary(health);
  const style = getStyle(styleId);

  const models = listModels(health);
  // plain words, no model names: the raw names are in the AI dialog's Details
  const aiTip =
    health === undefined
      ? 'Checking the AI helper…'
      : health === null
        ? "The AI helper isn't running.\nRestart Gluesday to start it. Click for details."
        : health.ai === false
          ? 'The AI part is not installed on this computer.\nEverything else works. Click for details.'
          : [
            ...(warming ? ['The AI helper is getting ready (cut-out and edge cleaner): a moment'] : []),
            // (which one it is, is known when it is ready)
            ...(health.gpu || !warming ? [`Running on the ${health.gpu ? 'graphics card' : 'processor'}`] : []),
            ...models.map(([k, m]) => `${AI_PART_NAMES[k] ?? k}: ${m.available ? (m.loaded ? 'loaded' : m.warming ? 'getting ready' : 'ready') : 'not installed'}`),
            'Click for details',
          ].join('\n');

  return (
    <div className="statusbar pk-statusbar">
      <PaperSheet seed="statusbar-strip" edges={['torn', 'straight', 'straight', 'straight']} color={theme.colors.panel} amp={2.6} />
      <div className="pk-status-msg" role="status" aria-live="polite">
        {busy ? (
          <Spinner label={busy} />
        ) : (
          <>
            <Icon name="pin" className="pk-status-pin" />
            <span className="pk-status-text" title={finishing ? FINISHING_TEXT : status}>
              {finishing ? FINISHING_TEXT : status}
            </span>
          </>
        )}
      </div>
      <span className={`pk-status-mode pk-mode-${modeId}`} role="note" aria-label={`Mode: ${modeText}`} title={modeTipParts.join('|')} data-testid="mode-chip">
        {modeText}
      </span>
      <ModeSwitch shown={shownMode} />
      <span className="pk-status-count" title={`${layers} piece${layers === 1 ? '' : 's'} on the card${sel ? `, ${selText}` : ''}`}>
        <Icon name="layers" /> {layers}
        {sel ? <span className="pk-status-sel"> · {sel} sel.</span> : null}
      </span>
      <button type="button" className="pk-status-chip" title={`Card style: ${style.name}\n${style.description}\nClick to switch style`} onClick={() => useMenuUi.getState().setOpenMenu('style')}>
        <span className="pk-status-swatches" aria-hidden>
          {style.palette.slice(0, 4).map((c, i) => (
            <span key={i} style={{ background: c }} />
          ))}
        </span>
        {style.name}
      </button>
      <button type="button" className={`pk-status-chip pk-ai pk-ai-${ai.level}`} title={aiTip} onClick={A.aiStatus}>
        <span className="pk-ai-dot" aria-hidden />
        {ai.text}
      </button>
    </div>
  );
}
