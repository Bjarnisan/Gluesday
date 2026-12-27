/**
 * A narrow window has no room for the side panel beside the card: it folds away, and a paper tab over the card opens it and
 * closes it again (app.css `.folds`). Open, it lies under the card in an upright window and beside it in a wide one, and the
 * card is fitted into the room that is left, so what a slider does is seen. Closing puts the view back.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useStore } from '../../state/store';
import { zoomToFit } from '../viewport/viewActions';
import { useToolPrefs } from './toolPrefs';

/** Below this the card would get less than half the window beside the tools and the panel. */
export const FOLD_QUERY = '(max-width: 819px)';

const list = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(FOLD_QUERY) : null);
const subscribe = (changed: () => void) => {
  const l = list();
  l?.addEventListener?.('change', changed);
  return () => l?.removeEventListener?.('change', changed);
};

export interface PanelFold {
  folds: boolean;
  open: boolean;
  setOpen: (open: boolean) => void;
}

export function usePanelFold(): PanelFold {
  const folds = useSyncExternalStore(subscribe, () => !!list()?.matches, () => false);
  const [wanted, setOpen] = useState(false);
  const open = folds && wanted;

  // something that sends the person to the panel (another tab of it, "type your text on the right") opens it
  const tab = useStore((s) => s.ui.rightTab);
  const text = useToolPrefs((s) => s.focusTextReq);
  const seen = useRef({ tab, text });
  useEffect(() => {
    if (seen.current.tab !== tab || seen.current.text !== text) setOpen(true);
    seen.current = { tab, text };
  }, [tab, text]);

  // the card moves into the room that is left, and back again (unless the person has moved the view meanwhile)
  const back = useRef<{ zoom: number; panX: number; panY: number; fitted?: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const { zoom, panX, panY } = useStore.getState().ui;
    back.current = { zoom, panX, panY };
    const frame = requestAnimationFrame(() => {
      zoomToFit(18);
      if (back.current) back.current.fitted = useStore.getState().ui.zoom;
    });
    return () => {
      cancelAnimationFrame(frame);
      const was = back.current;
      back.current = null;
      if (was && was.fitted === useStore.getState().ui.zoom) useStore.getState().setUi({ zoom: was.zoom, panX: was.panX, panY: was.panY });
    };
  }, [open]);

  // Escape inside the panel puts it away (a field keeps its own Escape)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const at = e.target as Element | null;
      if (e.key !== 'Escape' || !at?.closest?.('.rightpanel, .panel-tab') || at.closest('input, textarea, select, [role="listbox"], [role="dialog"]')) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      document.querySelector<HTMLElement>('.panel-tab')?.focus();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  return { folds, open, setOpen };
}

export function PanelTab({ fold }: { fold: PanelFold }) {
  if (!fold.folds) return null;
  return (
    <button type="button" className="panel-tab" aria-expanded={fold.open} aria-label={fold.open ? 'Close panel' : 'Open panel'} title={fold.open ? 'Put the panel away (Esc)' : 'Layers, style and the settings of the picked piece'} data-testid="panel-tab" onClick={() => fold.setOpen(!fold.open)}>
      {fold.open ? 'Close' : 'Open panel'} <span aria-hidden>{fold.open ? '✕' : '▴'}</span>
    </button>
  );
}
