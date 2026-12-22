/**
 * A link inside a reason text that opens a scope's chip (docs/SIMPLE_INTERFACE.md section 4): "A Simple control is never
 * disabled or reshaped by a hidden control. If a reason text must name a hidden cause, the reason carries a link that opens
 * that scope's peek" (Render's Warmth: "The device decides the colour. (change in Mood)" opens `render:mood`).
 *
 * It is a real button written as a text link, so it is in the Tab order and named by its words. Opening the peek is
 * session-only, like the chip itself. The coverage runner recognises `data-level-peek-link` and then lets the reason name a
 * hidden setting. In All the cause is already on screen, so the link is not drawn there.
 */
import type { ReactNode } from 'react';
import { useLevel } from './levelStore';
import { useScopeInfo } from './scopeContext';
import { useInterfaceLevel } from './useInterfaceLevel';
import './level.css';

export function PeekLink(props: { scope: string; children: ReactNode }) {
  const { level } = useInterfaceLevel();
  const open = useLevel((s) => s.peeked.has(props.scope));
  const here = useScopeInfo();
  // the link is for a hidden cause: at All, once the chip is open, or when it is the section's only extra setting (then its
  // row is shown instead of a chip), the cause is on screen already
  if (level === 'all' || open) return null;
  if (here && here.id === props.scope && here.summary.lone && !here.showChip) return null;
  return (
    <button type="button" className="lv-peek-link" data-level-peek-link={props.scope} onClick={() => useLevel.getState().peek(props.scope, true)}>
      {props.children}
    </button>
  );
}
