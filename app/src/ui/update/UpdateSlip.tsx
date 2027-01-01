/**
 * Under the version line, once there is a newer Gluesday (updates.ts): a slip "Version 1.1 is ready" with Update and Later.
 * After Later only a quiet line is left, for that version. It stands in the corner: nothing covers the card.
 */
import { APP_NAME } from '../kit';
import { later, readyWords, showAgain, startUpdate, useUpdates } from './updates';

export function UpdateSlip() {
  const { look, info, later: put, step, problem } = useUpdates();
  const to = info?.newer;
  if (!look || !to) return null;
  const words = readyWords(to);
  if (step !== 'idle') {
    return (
      <span className="pk-update" role="status">
        {step === 'saving' ? 'Saving your card…' : `Updating… ${APP_NAME} comes back by itself`}
      </span>
    );
  }
  if (put === to) {
    return (
      <button type="button" className="pk-version-btn pk-update-line" onClick={showAgain}>
        {words}
      </button>
    );
  }
  return (
    <span className="pk-update" role="status">
      <span>
        {words}
        {info.how === 'git' && ': double-click update.bat'}
        {info.how === 'download' && ': get the new setup file'}
        {problem && <span className="pk-update-problem">{problem}</span>}
      </span>
      {info.can && (
        <button type="button" className="pk-older-btn" onClick={() => void startUpdate()} title="Saves your card, fetches the new version and starts it">
          Update
        </button>
      )}
      <button type="button" className="pk-older-btn" onClick={later}>
        Later
      </button>
    </span>
  );
}
