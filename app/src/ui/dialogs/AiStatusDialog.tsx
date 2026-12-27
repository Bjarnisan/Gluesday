/**
 * AI helper status (local modal of the menus module). It reads the one shared, polled AI status
 * (ai/status.ts), so this dialog, the status bar chip and the Assets footer always agree.
 * Friendly part names; the raw model names sit in a folded "Details" block. OWNER: UI theme agent.
 */
import { useEffect, useState } from 'react';
import { Button, Dialog, DialogCloseButton, Spinner, StickyNote } from '../kit';
import { isWarming, refreshAiStatus } from '../../ai/status';
import { useAiStatus } from '../ai/useAiStatus';
import { aiSummary, listModels, useMenuUi } from '../menus/menuStore';
import './dialogs.css';

/** What each AI part does, in plain words (the status bar tooltip uses these too). */
export const AI_PART_NAMES: Record<string, string> = {
  segment: 'Cut-out helper (click to select)',
  matting: 'Edge cleaner (soft edges, hair)',
  generate: 'Picture maker',
};

export function AiStatusDialog() {
  const close = () => useMenuUi.getState().setLocal(null);
  const ai = useAiStatus();
  // undefined = not known yet, null = offline (the shapes aiSummary expects)
  const health = ai.state === 'online' ? ai.health : ai.state === 'offline' ? null : undefined;
  const [checking, setChecking] = useState(false);
  const recheck = () => {
    setChecking(true);
    void refreshAiStatus().finally(() => setChecking(false));
  };
  useEffect(recheck, []);
  const sum = aiSummary(health);
  const models = listModels(health);
  // checkedAt is a performance.now() time: turn it into the wall clock for the footer
  const checkedAt = ai.checkedAt > 0 ? new Date(Date.now() - (performance.now() - ai.checkedAt)) : null;
  return (
    <Dialog
      title="AI server"
      icon="gear"
      onClose={close}
      width={560}
      footer={
        <>
          {checking ? <Spinner label="Checking…" /> : checkedAt ? <span className="pk-dlg-hint">Checked {checkedAt.toLocaleTimeString()}</span> : null}
          <Button icon="refresh" onClick={recheck} disabled={checking}>
            Check again
          </Button>
          <DialogCloseButton variant="primary">Done</DialogCloseButton>
        </>
      }
    >
      <div className={`pk-ai-head pk-ai-${sum.level}`}>
        <span className="pk-ai-dot" aria-hidden />
        <strong>{sum.text}</strong>
        {health && health.ai !== false && (health.gpu || !isWarming(health)) && <span className="pk-dlg-hint"> — running on the {health.gpu ? 'graphics card' : 'processor'}</span>}
      </div>
      {health === null && (
        <StickyNote seed="ai-off">
          The AI helper isn't running. Restart Gluesday to start it. Cutting, lettering, glue and everything else work without it; only the AI selection on the cutting mat and “Make a picture with AI” need it.
        </StickyNote>
      )}
      {health?.ai === false && (
        <StickyNote seed="ai-none">
          The AI part is not installed on this computer: it needs an NVIDIA graphics card. Cutting, lettering, glue, saving and everything else work without it; only the AI selection on the cutting mat and “Make a picture with AI” need it.
        </StickyNote>
      )}
      {models.length > 0 && health?.ai !== false && (
        <table className="pk-ai-table">
          <tbody>
            {models.map(([k, m]) => (
              <tr key={k}>
                <td>
                  <div className="pk-ai-model">{AI_PART_NAMES[k] ?? k}</div>
                </td>
                <td className="pk-ai-state">
                  <span className={`pk-ai-badge ${m.available ? (m.loaded ? 'is-loaded' : 'is-ready') : 'is-missing'}`}>{m.available ? (m.loaded ? 'loaded' : m.warming ? 'getting ready' : 'ready') : 'not installed'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {health && health.ai !== false && (
        <details className="pk-ai-details" data-level-chrome="details">
          <summary>Details for helpers</summary>
          <ul>
            {models.map(([k, m]) => (
              <li key={k}>
                <code>{k}</code>: {m.name}
                {m.note ? ` (${m.note})` : ''}
              </li>
            ))}
            <li>
              <code>device</code>: {health.gpu ?? (isWarming(health) ? 'not known yet' : health.device)}
            </li>
          </ul>
        </details>
      )}
      <p className="pk-dlg-hint">Everything runs on this computer — no pictures leave it. The AI parts load the first time they are used, which can take a little while.</p>
    </Dialog>
  );
}
