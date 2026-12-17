/** AI server status (local modal of the menus module). OWNER: UI theme agent. */
import { useEffect } from 'react';
import { Button, Dialog, Spinner, StickyNote } from '../kit';
import { aiSummary, listModels, useAiHealth, useMenuUi } from '../menus/menuStore';
import './dialogs.css';

const MODEL_LABELS: Record<string, string> = {
  segment: 'Click-to-select (segmentation)',
  matting: 'Automatic cut-out (matting)',
  generate: 'Asset generator (image model)',
};

export function AiStatusDialog() {
  const close = () => useMenuUi.getState().setLocal(null);
  const health = useAiHealth((s) => s.health);
  const checking = useAiHealth((s) => s.checking);
  const checkedAt = useAiHealth((s) => s.checkedAt);
  const sum = aiSummary(health);
  useEffect(() => {
    void useAiHealth.getState().refresh();
  }, []);
  const models = listModels(health);
  return (
    <Dialog
      title="AI server"
      icon="gear"
      onClose={close}
      width={560}
      footer={
        <>
          {checking ? <Spinner label="Checking…" /> : checkedAt ? <span className="pk-dlg-hint">Checked {new Date(checkedAt).toLocaleTimeString()}</span> : null}
          <Button icon="refresh" onClick={() => void useAiHealth.getState().refresh()} disabled={checking}>
            Check again
          </Button>
          <Button variant="primary" onClick={close}>
            Done
          </Button>
        </>
      }
    >
      <div className={`pk-ai-head pk-ai-${sum.level}`}>
        <span className="pk-ai-dot" aria-hidden />
        <strong>{sum.text}</strong>
        {health && <span className="pk-dlg-hint"> — {health.gpu ? `${health.gpu} (${health.device})` : health.device}</span>}
      </div>
      {health === null && (
        <StickyNote seed="ai-off">
          The local AI server isn’t running. Start the app with <b>start.bat</b> in the project folder — it starts the AI server too. Cutting, lettering, glue and everything else work without it; only “Cut out a photo” selection and “Generate asset” need it.
        </StickyNote>
      )}
      {models.length > 0 && (
        <table className="pk-ai-table">
          <tbody>
            {models.map(([k, m]) => (
              <tr key={k}>
                <td>
                  <div className="pk-ai-model">{MODEL_LABELS[k] ?? k}</div>
                  <div className="pk-dlg-hint">{m.name}</div>
                  {m.note && <div className="pk-dlg-hint">{m.note}</div>}
                </td>
                <td className="pk-ai-state">
                  <span className={`pk-ai-badge ${m.available ? (m.loaded ? 'is-loaded' : 'is-ready') : 'is-missing'}`}>{m.available ? (m.loaded ? 'loaded' : 'ready') : 'missing'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="pk-dlg-hint">Everything runs on this computer — no pictures leave it. Models load the first time they are used, which can take a little while.</p>
    </Dialog>
  );
}
