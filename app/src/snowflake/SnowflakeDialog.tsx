/**
 * The snipping table: a sheet folds itself up, you snip pieces out of it with the mouse or a finger, and unfold it to see
 * what you got. Every snip can be taken back by itself. Loaded on first use.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { getStyle } from '../model/styles';
import { SHELF_PAPERS } from '../model/papers';
import { skillLabel } from '../model/skill';
import type { PaperTypeId } from '../model/types';
import { Button, CHRISTMAS_SWATCHES, ColorSwatch, Dialog, Select } from '../ui/kit';
import { cursorVar } from '../ui/craft/cursorWords';
import { cutStroke, MAX_SNIPS, packetPixels, wedgeMask, type Snip, type SnowRecipe, type Unfolded } from './geometry';
import { surpriseSnips } from './surprise';
import { unfoldSoon } from './unfoldSoon';
import { drawFolding, drawOpen, drawPacket, FOLD_SECONDS, offcuts, OPEN_SECONDS, packetScale, STAGE, toWedge } from './draw';
import { isSnipped, newRecipe, putFlake } from './ops';
import type { Vec2 } from '../model/types';
import { lazyHands, whose } from '../hands/who';
import './snowflake.css';

/** View > Show hands: they fold the sheet and open it out. */
const handsNow = lazyHands(() => import('./hands'));

const WHITE = '#f6f3ea';
/** Pale blue, for a snowflake that would not show on a white card. */
const ICE = '#b9d3ea';

/** White on a card that is not light; ice blue on one that is. */
function firstColour(card: string): string {
  const n = parseInt(/^#?([0-9a-f]{6})$/i.exec(card)?.[1] ?? 'ffffff', 16);
  const light = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  return light > 190 ? ICE : WHITE;
}

interface Table {
  recipe: SnowRecipe;
  color: string;
  paper?: PaperTypeId;
}

/** A sheet left on the table (closed without putting it on the card) is still there next time. */
let leftOut: { projectId: string; table: Table } | null = null;

function initialTable(from: string | undefined): { table: Table; reopened: boolean } {
  const s = useStore.getState();
  const layer = s.project.layers.find((l) => l.id === from);
  if (isSnipped(layer)) {
    const { part: _p, at: _a, ...recipe } = layer.snow;
    return { table: { recipe: { ...recipe }, color: layer.fill.kind === 'color' ? layer.fill.color : WHITE, paper: layer.look.paper?.type }, reopened: true };
  }
  if (leftOut?.projectId === s.project.id) return { table: leftOut.table, reopened: true };
  return { table: { recipe: newRecipe(s.project), color: firstColour(s.project.background.color) }, reopened: false };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function SnowflakeDialog() {
  const from = useStore((s) => s.ui.dialogArgs.layerId as string | undefined);
  const close = useStore((s) => s.closeDialog);
  const styleId = useStore((s) => s.project.styleId);
  const [start] = useState(() => initialTable(from));
  const [table, setTable] = useState<Table>(start.table);
  const [phase, setPhase] = useState<'fold' | 'snip' | 'open'>(start.reopened ? 'snip' : 'fold');
  const [flake, setFlake] = useState<Unfolded | null>(null);
  const [glow, setGlow] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const stroke = useRef<{ id: number; points: Vec2[] } | null>(null);
  const live = useRef<Snip | null>(null);
  const falling = useRef<((c: HTMLCanvasElement, t: number) => void) | null>(null);
  const raf = useRef(0);
  const surprises = useRef(0);
  const done = useRef(false);
  const { recipe, color } = table;
  const snips = recipe.snips;
  const mask = useMemo(() => wedgeMask(recipe.sizeMm, snips), [recipe.sizeMm, snips]);

  const setSnips = (next: Snip[]) => setTable((t) => ({ ...t, recipe: { ...t.recipe, snips: next } }));

  // keep the sheet for next time unless it went onto the card
  const latest = useRef(table);
  latest.current = table;
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      const id = useStore.getState().project.id;
      if (!from) leftOut = done.current || !latest.current.recipe.snips.length ? null : { projectId: id, table: latest.current };
    },
    [from],
  );

  const paint = () => {
    const c = canvas.current;
    if (!c) return;
    drawPacket(c, { recipe, color, mask, live: live.current, glow: glow === null ? null : snips[glow] });
  };

  // the picture for the state we are in
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(STAGE.w * dpr)) {
      c.width = Math.round(STAGE.w * dpr);
      c.height = Math.round(STAGE.h * dpr);
    }
    cancelAnimationFrame(raf.current);
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const animate = (seconds: number, frame: (t: number) => void, end?: () => void) => {
      const t0 = performance.now();
      const tick = (now: number) => {
        const t = still ? seconds : Math.min(seconds, (now - t0) / 1000);
        frame(t);
        if (t < seconds) raf.current = requestAnimationFrame(tick);
        else end?.();
      };
      tick(t0);
    };
    const who = whose();
    if (phase === 'fold') {
      const start = () => animate(FOLD_SECONDS, (t) => {
        drawFolding(c, recipe.sizeMm, color, t);
        const h = handsNow();
        h?.drawHands(c, who, h.foldingHands(recipe.sizeMm, t, who.left));
      }, () => setPhase('snip'));
      const coming = handsNow.ready();
      if (!coming) return start();
      // (the sheet lies there until the hands are cut)
      let gone = false;
      drawFolding(c, recipe.sizeMm, color, 0);
      void coming.then(() => gone || start());
      return () => void (gone = true);
    }
    if (phase === 'open' && flake) {
      // (with hands: they come first and leave after)
      const h = handsNow(), before = h?.BEFORE ?? 0;
      animate(before + OPEN_SECONDS + (h?.AFTER ?? 0), (t) => {
        drawOpen(c, recipe.sizeMm, color, flake, Math.min(1, Math.max(0, t - before) / OPEN_SECONDS));
        h?.drawHands(c, who, h.openingHands(t));
      });
    }
    else {
      const fall = falling.current;
      falling.current = null;
      if (fall) animate(0.55, (t) => (paint(), fall(c, t / 0.55)), paint);
      else paint();
    }
  }, [phase, flake, mask, color, glow]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Adds snips, lets the offcuts drop, and says so when something has come loose. */
  const addSnips = (next: Snip[]) => {
    const after = wedgeMask(recipe.sizeMm, next);
    falling.current = offcuts(mask, after, packetPixels(after, recipe.sizeMm / 2), color, recipe.sizeMm);
    setNote('');
    setSnips(next);
  };

  const at = (e: React.PointerEvent): Vec2 => {
    const r = e.currentTarget.getBoundingClientRect();
    return toWedge(((e.clientX - r.left) / r.width) * STAGE.w, ((e.clientY - r.top) / r.height) * STAGE.h, packetScale(recipe.sizeMm));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (phase === 'fold') return setPhase('snip');
    if (phase !== 'snip' || e.button !== 0) return;
    if (snips.length >= MAX_SNIPS) return setNote('That is a lot of snipping. Unfold it, or take some back.');
    e.currentTarget.setPointerCapture(e.pointerId);
    stroke.current = { id: e.pointerId, points: [at(e)] };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const g = stroke.current;
    if (!g || g.id !== e.pointerId) return;
    const p = at(e);
    const q = g.points[g.points.length - 1];
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) * packetScale(recipe.sizeMm) < 2) return;
    g.points.push(p);
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      if (!stroke.current) return;
      live.current = cutStroke(stroke.current.points, recipe.skill, recipe.sizeMm / 2);
      paint();
    });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const g = stroke.current;
    if (!g || g.id !== e.pointerId) return;
    stroke.current = null;
    live.current = null;
    cancelAnimationFrame(raf.current);
    const snip = e.type === 'pointercancel' ? null : cutStroke(g.points, recipe.skill, recipe.sizeMm / 2);
    if (snip) addSnips([...snips, snip]);
    else paint();
  };

  const takeBack = (i: number) => {
    setGlow(null);
    setNote('');
    setSnips(snips.filter((_, k) => k !== i));
    if (phase === 'open') setPhase('snip');
  };

  const surprise = () => {
    const seed = recipe.seed + ++surprises.current;
    setPhase('snip');
    addSnips(surpriseSnips(seed, recipe.sizeMm, recipe.skill));
  };

  const [busy, setBusy] = useState(false);
  const openUp = () => {
    setGlow(null);
    setBusy(true);
    const asked = recipe;
    void unfoldSoon(asked).then((out) => {
      setBusy(false);
      // (snipped again while it was opening: that sheet is not this one)
      if (latest.current.recipe !== asked) return;
      setFlake(out);
      setPhase('open');
    });
  };

  // Ctrl+Z takes back one snip while the table is up (the card's own undo waits behind it)
  const undoRef = useRef(() => {});
  undoRef.current = () => snips.length && takeBack(snips.length - 1);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.shiftKey) undoRef.current();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  const put = () => {
    done.current = true;
    leftOut = null;
    putFlake(recipe, { color, paper: table.paper }, from);
    close();
  };

  const pieces = flake?.parts.length ?? 0;
  const says =
    phase === 'fold'
      ? 'Folding the sheet: in half, in thirds, in half again…'
      : phase === 'snip'
        ? note || (snips.length ? 'Snip some more, or unfold it and see.' : 'Draw across the folded paper to snip. Start outside it, cut in, and come out again.')
        : !pieces
          ? 'Nothing left but crumbs. A bold design. Take a snip back and try again.'
          : !snips.length
            ? 'A very fine square. Not one snip in it.'
            : pieces === 1
              ? 'It held together!'
              : `Oh. It came apart into ${pieces} pieces. They all go on your card.`;

  const palette = [...new Set([WHITE, ICE, '#ffffff', ...getStyle(styleId).palette, ...CHRISTMAS_SWATCHES])];
  return (
    <Dialog
      title={from ? 'Snip it again' : 'Fold a snowflake'}
      onClose={close}
      width={920}
      className="snow-dialog"
      footer={
        <>
          <Button onClick={close}>Cancel</Button>
          {phase === 'open' ? (
            <>
              <Button onClick={() => setPhase('snip')}>Fold it and snip more</Button>
              <Button variant="primary" disabled={!pieces} onClick={put}>
                {from ? 'Put it back on my card' : 'Put it on my card'}
              </Button>
            </>
          ) : (
            <Button variant="primary" disabled={phase !== 'snip' || busy} onClick={openUp}>
              {busy ? 'Unfolding…' : 'Unfold it'}
            </Button>
          )}
        </>
      }
    >
      <div className="snow">
        <canvas
          ref={canvas}
          className="snow-stage"
          style={{ cursor: phase === 'snip' ? cursorVar('scissors') : undefined }}
          data-testid="snow-stage"
          data-phase={phase}
          aria-label={phase === 'open' ? 'The sheet opened out' : 'The folded paper: drag across it to snip'}
          role="img"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
        <div className="snow-side">
          <p className="snow-says" role="status">
            {says}
          </p>
          <div className="snow-row">
            <Button onClick={surprise}>Surprise me</Button>
            <Button onClick={() => takeBack(snips.length - 1)} disabled={!snips.length}>
              Take back a snip
            </Button>
          </div>
          {snips.length > 0 && (
            <div className="snow-snips" role="group" aria-label="Your snips">
              <span className="snow-sub">
                {plural(snips.length, 'snip')}. Click one to take just that one back.
              </span>
              <div className="snow-chips">
                {snips.map((_, i) => (
                  <Button
                    key={i}
                    size="sm"
                    variant="chip"
                    title={`Take back snip ${i + 1}`}
                    onClick={() => takeBack(i)}
                  >
                    <span onPointerEnter={() => phase === 'snip' && setGlow(i)} onPointerLeave={() => setGlow(null)}>
                      {i + 1} ✕
                    </span>
                  </Button>
                ))}
              </div>
              <Button size="sm" onClick={() => (setNote(''), setSnips([]), setPhase('snip'))}>
                Start again with a whole sheet
              </Button>
            </div>
          )}
          <div className="snow-paper">
            <span className="snow-sub">Paper colour</span>
            <ColorSwatch color={color} swatches={palette} label="Paper colour" onChange={(c) => setTable((t) => ({ ...t, color: c }))} />
          </div>
          <Select<PaperTypeId | ''>
            label="Kind of paper"
            value={table.paper ?? ''}
            options={[{ value: '' as const, label: "The card's usual paper" }, ...SHELF_PAPERS.map((p) => ({ value: p.id, label: p.name }))]}
            onChange={(v) => setTable((t) => ({ ...t, paper: v || undefined }))}
          />
          <p className="snow-hands">Scissors in the hands of: {skillLabel(recipe.skill)}</p>
        </div>
      </div>
    </Dialog>
  );
}
