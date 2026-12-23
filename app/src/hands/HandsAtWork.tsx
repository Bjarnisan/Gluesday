/** The place for a hand with a tool over the card. Nothing is loaded until View > Show hands is on. */
import { lazy, Suspense } from 'react';
import { useHands } from './settings';

const ToolHand = lazy(() => import('./ToolHand'));

export function HandsAtWork() {
  const on = useHands((h) => h.on);
  return on ? (
    <Suspense fallback={null}>
      <ToolHand />
    </Suspense>
  ) : null;
}
