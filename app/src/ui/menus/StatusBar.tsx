/**
 * Status bar: a paper strip along the bottom with the status message / busy spinner, the card
 * style, the AI server indicator (polls /api/health every 10 s) and zoom. OWNER: UI theme agent.
 */
import { useEffect } from 'react';
import { useStore } from '../../state/store';
import { getStyle } from '../../model/styles';
import { Icon, PaperSheet, Spinner } from '../kit';
import { useUiTheme } from '../theme/useUiTheme';
import { aiSummary, listModels, useAiHealth, useMenuUi } from './menuStore';
import * as A from './actions';
import './menus.css';

const POLL_MS = 10_000;

export function StatusBar() {
  const theme = useUiTheme();
  const status = useStore((s) => s.ui.status);
  const busy = useStore((s) => s.ui.busy);
  const zoom = useStore((s) => s.ui.zoom);
  const styleId = useStore((s) => s.project.styleId);
  const layers = useStore((s) => s.project.layers.length);
  const sel = useStore((s) => s.selection.length);
  const health = useAiHealth((s) => s.health);
  const ai = aiSummary(health);
  const style = getStyle(styleId);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void useAiHealth.getState().refresh();
    };
    refresh();
    const t = window.setInterval(refresh, POLL_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const models = listModels(health);
  const aiTip =
    health === undefined
      ? 'Checking the local AI server…'
      : health === null
        ? 'The local AI server is not running.\nStart it with start.bat — click for details.'
        : [`Device: ${health.gpu ?? health.device}`, ...models.map(([k, m]) => `${k}: ${m.available ? (m.loaded ? 'loaded' : 'ready') : 'not available'} (${m.name})`), 'Click for details'].join('\n');

  return (
    <div className="statusbar pk-statusbar" role="status" aria-live="polite">
      <PaperSheet seed="statusbar-strip" edges={['torn', 'straight', 'straight', 'straight']} color={theme.colors.panel} amp={2.6} />
      <div className="pk-status-msg">
        {busy ? (
          <Spinner label={busy} />
        ) : (
          <>
            <Icon name="pin" className="pk-status-pin" />
            <span className="pk-status-text">{status}</span>
          </>
        )}
      </div>
      <span className="pk-status-count" title={`${layers} piece${layers === 1 ? '' : 's'} on the card${sel ? `, ${sel} selected` : ''}`}>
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
      <span className="pk-status-zoom">
        <button type="button" className="pk-zoom-btn" onClick={() => A.zoomBy(0.8)} title="Zoom out (Ctrl+−)" aria-label="Zoom out">
          <Icon name="minus" />
        </button>
        <button type="button" className="pk-zoom-val" onClick={A.zoomFit} title="Fit the card (Ctrl+0)">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" className="pk-zoom-btn" onClick={() => A.zoomBy(1.25)} title="Zoom in (Ctrl++)" aria-label="Zoom in">
          <Icon name="plus" />
        </button>
      </span>
    </div>
  );
}
