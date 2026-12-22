/**
 * Handmade paper on the desk: the one button that makes a sheet of the scraps (beside the brush), and the sheets lying
 * there. A click on a sheet asks what to do with it.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../ui/kit/useExit';
import { useStore } from '../../state/store';
import { useRenderMode } from '../../state/renderMode';
import { NotepadMenu, type MenuItem } from '../../ui/menus/NotepadMenu';
import { StickyNote } from '../../ui/kit';
import type { HandSheet } from '../../model/types';
import { makePaper, paperPieces, throwAway, cardFrom, cutFrom } from '../actions';
import { deckle, sheetMap, warmSheet } from '../maps';
import { sheetLabel, sheetsOf } from '../sheets';
import './paper.css';

/** A sheet as it lies on the desk, mm, and the pixels per mm of its picture. */
const W = 80, H = 58, RES = 4;
const NOTE_MS = 6000;

function paint(el: HTMLCanvasElement, sheet: HandSheet): void {
  const g = el.getContext('2d');
  const map = sheetMap(sheet, RES);
  if (!g || !map) return;
  el.width = W * RES;
  el.height = H * RES;
  const img = g.createImageData(el.width, el.height);
  for (let y = 0; y < el.height; y++) {
    for (let x = 0; x < el.width; x++) {
      const j = y * map.size + x, i = (y * el.width + x) * 4;
      // a low lamp from the top left shows the lumps
      const shade = 1 + Math.max(-0.16, Math.min(0.16, (map.height[j] - map.height[Math.max(0, j - map.size * 2 - 2)]) * 0.55));
      for (let c = 0; c < 3; c++) img.data[i + c] = map.data[j * 4 + c] * shade;
      img.data[i + 3] = 255;
    }
  }
  const tmp = new OffscreenCanvas(el.width, el.height);
  tmp.getContext('2d')!.putImageData(img, 0, 0);
  g.clearRect(0, 0, el.width, el.height);
  g.save();
  g.beginPath();
  for (const [x, y] of deckle(sheet, W, H)) g.lineTo(x * RES, y * RES);
  g.closePath();
  g.clip();
  g.drawImage(tmp, 0, 0);
  g.restore();
  // loose fibres standing out of the edge
  const out = deckle(sheet, W, H);
  g.strokeStyle = sheet.ground;
  g.lineWidth = 0.6;
  g.beginPath();
  out.forEach(([x, y], i) => {
    const a = Math.atan2(y - H / 2, x - W / 2) + Math.sin(i * 12.9898 + sheet.seed) * 0.9;
    const len = (0.4 + Math.abs(Math.sin(i * 78.233)) * 1.4) * RES;
    g.moveTo(x * RES, y * RES);
    g.lineTo(x * RES + Math.cos(a) * len, y * RES + Math.sin(a) * len);
  });
  g.stroke();
}

function Sheet({ sheet, index, fresh }: { sheet: HandSheet; index: number; fresh: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState(false);
  const zoom = useStore((s) => s.ui.zoom), panX = useStore((s) => s.ui.panX), panY = useStore((s) => s.ui.panY);
  const dpi = useStore((s) => s.project.canvas.dpi);
  const card = useStore((s) => (menu ? s.project : null));
  const selection = useStore((s) => (menu ? s.selection : null));
  useEffect(() => paint(canvas.current!, sheet), [sheet]);
  // where it lies: beside the card, never on it while there is desk to lie on, and always inside the window
  const cardW = useStore((s) => s.project.canvas.widthPx);
  useLayoutEffect(() => {
    const el = box.current!;
    const host = el.parentElement!;
    const k = zoom / (25.4 / dpi);
    const left = panX, right = panX + cardW * zoom;
    const onLeft = sheet.x * k < (cardW * zoom) / 2;
    const w = Math.max(96, Math.min(W * k, (onLeft ? left : host.clientWidth - right) - 16));
    const h = (w * H) / W;
    const x = onLeft ? Math.max(8, left - w - 8) : Math.min(host.clientWidth - w - 8, right + 8);
    const y = Math.min(host.clientHeight - h - 70, Math.max(56, panY + sheet.y * k - h / 2 + index * 22));
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  }, [zoom, panX, panY, dpi, cardW, sheet, index]);
  useEffect(() => {
    if (!menu) return;
    const down = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setMenu(false);
    window.addEventListener('pointerdown', down, true);
    return () => window.removeEventListener('pointerdown', down, true);
  }, [menu]);

  const name = sheetLabel(sheet);
  const items = (): MenuItem[] => {
    const picked = card && selection ? paperPieces(card, selection) : [];
    return [
      { id: 'pm-h', label: `${name} paper`, heading: true },
      { id: 'pm-card', label: 'Make the card of this paper', action: () => cardFrom(sheet.id), checked: card?.background.paper.sheetId === sheet.id },
      {
        id: 'pm-pieces', label: 'Cut the selected pieces from it', disabled: !picked.length, action: () => cutFrom(sheet.id, picked.map((l) => l.id)),
        description: picked.length ? undefined : 'Select a shape, letters or a photo first',
      },
      { id: 'pm-s', label: '', separator: true },
      { id: 'pm-bin', label: 'Throw this sheet away', icon: 'trash', action: () => throwAway(sheet.id) },
    ];
  };
  return (
    <div
      ref={box}
      className={`pm-sheet vp-ui ${fresh && !prefersReducedMotion() ? 'is-new' : ''}`}
      style={{ rotate: `${((sheet.seed % 90) - 45) / 12}deg`, zIndex: menu ? 9 : 4 }}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => (e.preventDefault(), e.stopPropagation(), setMenu(true))}
    >
      <button type="button" aria-label={`${name} paper: use it or throw it away`} title={`${name} paper. Click to use it`} aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)} data-testid="hand-sheet">
        <canvas ref={canvas} />
      </button>
      {menu && (
        <div className="pm-menu" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), setMenu(false))}>
          <NotepadMenu items={items()} seed="hand-sheet" onClose={() => setMenu(false)} autoFocus ariaLabel={`${name} paper`} />
        </div>
      )}
    </div>
  );
}

export const DeskPaper = memo(function DeskPaper() {
  const sheets = useStore((s) => s.project.sheets);
  // a tilted card: what lies on the flat desk would cover it, so the sheets step aside until it is straight again
  const tilted = useRenderMode((s) => !!s.orbit?.tiltDeg);
  useEffect(() => sheets?.list.slice(-2).forEach(warmSheet), [sheets]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState('');
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(''), NOTE_MS);
    return () => clearTimeout(t);
  }, [note]);
  const make = async () => {
    if (busy) return;
    setBusy(true);
    setNote('');
    try {
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
      const r = await makePaper();
      if ('why' in r) setNote(r.why);
      else {
        setFresh(r.sheet.id);
        const status = `A new sheet of ${sheetLabel(r.sheet).toLowerCase()} paper. Click it to use it.`;
        useStore.getState().setUi({ status });
        setNote(`${status} Undo brings the scraps back.`);
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {sheetsOf({ sheets }).map((s, i) => (
        !tilted && <Sheet key={s.id} sheet={s} index={i} fresh={s.id === fresh} />
      ))}
      <div className="pm-new vp-ui" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
        {note && (
          <div className="pm-note" role="status">
            <StickyNote seed="pm-note">{note}</StickyNote>
          </div>
        )}
        <button type="button" onClick={() => void make()} aria-busy={busy} title="Make a new sheet of paper out of the scraps on the desk" data-testid="new-paper">
          New paper
        </button>
      </div>
    </>
  );
});
