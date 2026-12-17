/** React hook: live AI-helper status (polls while mounted). OWNER: AI frontend agent. */
import { useEffect, useSyncExternalStore } from 'react';
import { getAiStatus, subscribeAiStatus, watchAiStatus, type AiStatus } from '../../ai/status';

export function useAiStatus(poll = true): AiStatus {
  const s = useSyncExternalStore(subscribeAiStatus, getAiStatus, getAiStatus);
  useEffect(() => (poll ? watchAiStatus() : undefined), [poll]);
  return s;
}
