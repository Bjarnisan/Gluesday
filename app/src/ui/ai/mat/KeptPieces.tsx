/**
 * The pieces kept so far ("Keep this, select another"), in the order they will lie on the card: the one on top first, as in
 * the Layers list. With two or more they can be put in another order, by dragging (mouse, finger or pen) or from the
 * keyboard: Alt+Up / Alt+Down, or ] and [ as for layers. OWNER: AI frontend agent.
 *
 * doc.items runs from underneath to on top (the order the layers are made in); only the list shows it the other way round.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { maskBBox } from '../../../ai/maskOps';
import { IconButton, PrintButton } from '../../kit';
import type { MatDoc } from './MatDoc';

/** A press that moves less than this is a click, not a drag. */
const DRAG_PX = 6;
/** Let go farther than this from the list, the piece goes back where it was. */
const AWAY_PX = 90;

interface Drag {
  pointer: number;
  item: Uint8Array;
  /** Place in the list as shown (0 = on top), and the place it would take if let go now (null: none, it stays). */
  from: number;
  to: number | null;
  moved: boolean;
  dx: number;
  dy: number;
}

/** A stable key per kept mask, so that a moved piece keeps its button (and the focus) instead of being redrawn. */
const keys = new WeakMap<Uint8Array, number>();
let nextKey = 1;
const keyOf = (it: Uint8Array): number => keys.get(it) ?? (keys.set(it, nextKey), nextKey++);

/** What is said after a move; `k` counts from underneath, like the numbers on the pieces. */
export function placeWords(k: number, n: number): string {
  return `${k} of ${n}${k === n ? ', on top' : k === 1 ? ', underneath' : ', counting from underneath'}`;
}

export function KeptPieces(props: {
  doc: MatDoc;
  /** Something is selected besides the kept pieces: it is cut too, and lies above them all, or in its own place when it was one of them. */
  selecting: boolean;
  onPick: (i: number) => void;
  onRemove: (i: number) => void;
  onMoved: () => void;
}) {
  const { doc, selecting } = props;
  const items = doc.items;
  const n = items.length;
  const many = n > 1;
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const update = (d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  };
  const start = useRef({ x: 0, y: 0, slots: [] as { x: number; y: number }[] });
  const noClick = useRef(false);
  const focusOn = useRef<Uint8Array | null>(null);
  const [said, setSaid] = useState('');
  const say = (t: string) => setSaid((old) => (old === t ? `${t}\u00a0` : t)); // (the same words twice are said twice)

  // the piece kept last lies on top: the top of the list is in view
  const count = useRef(0);
  useEffect(() => {
    if (n > count.current && listRef.current) listRef.current.scrollTop = 0;
    count.current = n;
  }, [n]);

  useLayoutEffect(() => {
    const want = focusOn.current;
    if (!want) return;
    focusOn.current = null;
    listRef.current?.querySelector<HTMLElement>(`[data-piece="${keyOf(want)}"]`)?.focus();
  });

  /** With the piece that is being changed, which keeps its place among them. */
  const total = () => doc.items.length + (selecting && doc.home !== null ? 1 : 0);

  /** Moves item `i` to place `to` of doc.items (0 = underneath). */
  const move = (i: number, to: number) => {
    const item = doc.items[i];
    if (!item) return;
    const end = Math.max(0, Math.min(doc.items.length - 1, to));
    focusOn.current = item;
    if (end === i) {
      say(`Piece ${doc.numberOf(i)} is already ${to > i ? 'on top of the kept pieces' : 'underneath'}.`);
      return;
    }
    doc.moveItem(i, end);
    props.onMoved();
    say(`Moved ${end > i ? 'up' : 'down'}. It is now piece ${placeWords(doc.numberOf(end), total())}.`);
  };

  /** Takes item `i` away; the keyboard goes on from the piece next to it. */
  const remove = (i: number) => {
    focusOn.current = doc.items[i - 1] ?? doc.items[i + 1] ?? null;
    props.onRemove(i);
  };

  // Escape puts a dragged piece back (and does not close the mat); a piece gone meanwhile (Ctrl+Z) ends the drag
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !dragRef.current?.moved) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      noClick.current = true;
      update(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  /** Where the places of the list are, in its own (scrolled) coordinates. */
  const measure = () => {
    const list = listRef.current!;
    const r = list.getBoundingClientRect();
    return [...list.querySelectorAll<HTMLElement>('.cm-item')].map((el) => {
      const b = el.getBoundingClientRect();
      return { x: b.left + b.width / 2 - r.left, y: b.top + b.height / 2 - r.top + list.scrollTop };
    });
  };

  const onPointerDown = (e: React.PointerEvent, item: Uint8Array, at: number) => {
    noClick.current = false;
    if (!many || e.button !== 0 || !e.isPrimary || dragRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    start.current = { x: e.clientX, y: e.clientY + listRef.current!.scrollTop, slots: measure() };
    update({ pointer: e.pointerId, item, from: at, to: null, moved: false, dx: 0, dy: 0 });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    const list = listRef.current;
    if (!d || !list || e.pointerId !== d.pointer) return;
    const r = list.getBoundingClientRect();
    const dx = e.clientX - start.current.x, dy = e.clientY + list.scrollTop - start.current.y;
    if (!d.moved && Math.hypot(dx, dy) < DRAG_PX) return;
    // a long list scrolls while a piece is held near its top or bottom
    if (e.clientY < r.top + 30) list.scrollTop -= 10;
    else if (e.clientY > r.bottom - 30) list.scrollTop += 10;
    const away = Math.max(r.left - e.clientX, e.clientX - r.right, r.top - e.clientY, e.clientY - r.bottom) > AWAY_PX;
    const px = e.clientX - r.left, py = e.clientY - r.top + list.scrollTop;
    let to: number | null = null, best = Infinity;
    if (!away)
      start.current.slots.forEach((s, j) => {
        const far = Math.hypot(s.x - px, s.y - py);
        if (far < best) (best = far), (to = j);
      });
    update({ ...d, moved: true, dx, dy, to: to === d.from ? null : to });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || e.pointerId !== d.pointer) return;
    update(null);
    if (!d.moved) return;
    noClick.current = true;
    const i = doc.items.indexOf(d.item);
    if (i >= 0 && d.to !== null) move(i, doc.items.length - 1 - d.to);
  };

  const onKeyDown = (e: React.KeyboardEvent, i: number) => {
    if (!many || e.ctrlKey || e.metaKey) return;
    const up = (e.altKey && e.key === 'ArrowUp') || (!e.altKey && e.key === ']');
    const down = (e.altKey && e.key === 'ArrowDown') || (!e.altKey && e.key === '[');
    if (!up && !down) return;
    e.preventDefault();
    e.stopPropagation();
    move(i, i + (up ? 1 : -1));
  };

  const dragging = drag?.moved && items.includes(drag.item) ? drag : null;
  const shown = items.map((it, i) => ({ it, i })).reverse();

  return (
    <>
      {n > 0 && (
        <div className={`cm-items${n > 3 ? ' cm-items-wide' : ''}${many ? ' can-order' : ''}${dragging ? ' is-dragging' : ''}`} role="group" aria-label="Pieces kept so far" ref={listRef}>
          <div className="cm-items-head">
            {many ? (
              <>
                <span className="cm-items-arrow" aria-hidden="true">▲</span> {!selecting ? 'On top · drag to reorder' : doc.home === null ? 'On top, below the selection' : `On top · the selection is piece ${doc.home + 1}`}
              </>
            ) : (
              'Kept pieces · click one to change it'
            )}
          </div>
          {shown.map(({ it, i }, at) => {
            const held = dragging?.item === it, no = doc.numberOf(i);
            const target = dragging && dragging.to === at ? (at < dragging.from ? ' drop-before' : ' drop-after') : '';
            return (
              <div key={keyOf(it)} className={`cm-item${held ? ' is-held' : ''}${target}`} style={held ? { transform: `translate(${dragging.dx}px, ${dragging.dy}px)` } : undefined}>
                <PrintButton
                  seed={no}
                  className={`cm-item-pick${drag?.item === it ? ' pk-no-tip' : ''}`} // (no hint note while it is held)
                  data-piece={keyOf(it)}
                  onClick={(e) => {
                    if (noClick.current && e.detail > 0) return; // (the end of a drag is not a click)
                    props.onPick(i);
                  }}
                  onPointerDown={(e) => onPointerDown(e, it, at)}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={() => update(null)}
                  onContextMenu={(e) => many && e.preventDefault()}
                  onKeyDown={(e) => onKeyDown(e, i)}
                  title={many ? `Change piece ${no}. Drag, or press Alt+Up / Alt+Down, to put it higher or lower` : `Change piece ${no}`}
                  aria-label={`Change piece ${no}`}
                  aria-describedby={many ? `cm-piece-place-${i}` : undefined}
                  aria-keyshortcuts={many ? 'Alt+ArrowUp Alt+ArrowDown ] [' : undefined}
                >
                  <ItemThumb doc={doc} data={it} />
                  <span className="cm-item-n">{no}</span>
                </PrintButton>
                {many && (
                  <span id={`cm-piece-place-${i}`} hidden>
                    Piece {placeWords(no, total())}. Alt+Up and Alt+Down change which lies on top.
                  </span>
                )}
                <IconButton icon="close" size="sm" className="cm-item-x" label={`Remove piece ${no}`} onClick={() => remove(i)} />
              </div>
            );
          })}
        </div>
      )}
      <span className="lv-sr-only cm-items-said" role="status">
        {said}
      </span>
    </>
  );
}

/** A kept item as a small paper cut-out: the photo where the item is selected, on its own. */
function ItemThumb({ doc, data }: { doc: MatDoc; data: Uint8Array }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const b = maskBBox({ width: doc.W, height: doc.H, data });
    if (!c || !b) return;
    const w = Math.max(1, b.x1 - b.x0), h = Math.max(1, b.y1 - b.y0);
    const k = 56 / Math.max(w, h);
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    const m = document.createElement('canvas');
    m.width = w;
    m.height = h;
    const mg = m.getContext('2d')!;
    const img = mg.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.data[(y * w + x) * 4 + 3] = data[(b.y0 + y) * doc.W + b.x0 + x];
    mg.putImageData(img, 0, 0);
    const g = c.getContext('2d')!;
    g.drawImage(m, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'source-in';
    g.drawImage(doc.bitmap, b.x0 / doc.k, b.y0 / doc.k, w / doc.k, h / doc.k, 0, 0, c.width, c.height);
  }, [doc, data]);
  return <canvas ref={ref} className="cm-item-thumb" aria-hidden="true" />;
}
