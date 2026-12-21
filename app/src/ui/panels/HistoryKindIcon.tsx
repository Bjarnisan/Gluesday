/**
 * A small mark for the kind of change a History step stands for (DOC-247). Not a control: the SVG is aria-hidden and the kind
 * is a visually hidden word after it ("Moved"), so a screen reader hears "Moved, Move" for the row. Drawn as plain strokes in
 * `currentColor` on a 24 grid; the tint and the little paper chip behind it come from theme tokens in history.css.
 *
 * (The kit's `Icon` set is multi-coloured paper cut-outs tied to its jitter seeds, and a test pins its last icon, so the
 * change kinds live here instead of being appended there.)
 */
import type { ReactNode } from 'react';
import { HISTORY_KIND_WORD, type HistoryKind } from './historyKind';

const G: Record<HistoryKind, ReactNode> = {
  move: <path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" />,
  resize: <path d="M5 19L19 5M13 5h6v6M11 19H5v-6" />,
  rotate: <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v5h-5" />,
  add: <path d="M12 5v14M5 12h14" />,
  delete: <path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6" />,
  duplicate: <path d="M9 9h11v11H9zM15 9V4H4v11h5" />,
  paste: <path d="M9 4.5h6V8H9zM7 6H5v15h14V6h-2M9 13h6M9 17h4" />,
  colour: <path d="M12 3c4 5 6.5 8 6.5 11.2a6.5 6.5 0 0 1-13 0C5.5 11 8 8 12 3z" />,
  text: <path d="M5 7V4.5h14V7M12 4.5V20M9 20h6" />,
  glue: <path d="M3.5 15c3-6 5 3 8.5-2s5 3 8.5-3M17 19.5h.01" />,
  cut: (
    <>
      <circle cx="6" cy="6.5" r="2.5" />
      <circle cx="6" cy="17.5" r="2.5" />
      <path d="M8 8l12 10M8 16L20 6" />
    </>
  ),
  style: <path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />,
  group: <path d="M3.5 8.5h10v10h-10zM10.5 5.5h10v10" />,
  order: <path d="M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4" />,
  visibility: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  lock: <path d="M6 11h12v9.5H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" />,
  mode: (
    <>
      <rect x="3" y="8" width="18" height="8" rx="4" />
      <circle cx="8.5" cy="12" r="1.6" />
    </>
  ),
  peel: <path d="M5 4.5h14V14l-5.5 5.5H5zM19 14h-5.5v5.5" />,
  import: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14" />,
  start: <path d="M6 21V4M6 5h12l-2.5 4 2.5 4H6" />,
  other: <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth={3} />,
};

/** The icon with its screen-reader word. `data-kind` names the kind (the stylesheet tints by it). */
export function HistoryKindIcon(props: { kind: HistoryKind; size?: number }) {
  const size = props.size ?? 16;
  return (
    <span className="hist-kind" data-kind={props.kind} data-testid="history-kind">
      <svg
        className="hist-kind-svg"
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        {G[props.kind]}
      </svg>
      <span className="hist-kind-word">{HISTORY_KIND_WORD[props.kind]}</span>
    </span>
  );
}
