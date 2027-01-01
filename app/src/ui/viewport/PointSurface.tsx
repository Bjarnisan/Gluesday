/**
 * Pointing at things in a photo (GLU-191): while it is on, a click on the photo gives that thing, and all like it, glitter;
 * a click on a glittered one takes it off. What a click would take is tinted under the pointer. Escape or Done leaves.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { engine } from '../../engine/Engine';
import { useStore } from '../../state/store';
import { useShownView } from '../../state/shownView';
import { GLITTER_TEXT } from '../../glitter/text';
import { chosenOf, countOf, usePointing } from '../../glitter/spots/pointing';
import { layKind, peekThing, pointAt } from '../../glitter/spots/make';
import { placeOf, type SpotPlace } from '../../glitter/spots/record';
import { Button, ChoiceChips, Slider } from '../kit';
import './pointSurface.css';

/** Card px -> the photo's own px. */
function toPhoto(place: SpotPlace, x: number, y: number): [number, number] {
  const t = place.transform;
  const kx = t.scale * (t.aspect ?? 1) * (t.flipX ? -1 : 1), ky = t.scale;
  const cos = Math.cos(t.rotation), sin = Math.sin(t.rotation);
  const dx = x - t.x, dy = y - t.y;
  return [(cos * dx + sin * dy) / kx / place.k + place.cx, (-sin * dx + cos * dy) / ky / place.k + place.cy];
}

/** The SVG transform that takes photo px to the card. */
function fromPhoto(place: SpotPlace): string {
  const t = place.transform;
  const kx = t.scale * (t.aspect ?? 1) * (t.flipX ? -1 : 1), ky = t.scale;
  return `translate(${t.x} ${t.y}) rotate(${(t.rotation * 180) / Math.PI}) scale(${kx * place.k} ${ky * place.k}) translate(${-place.cx} ${-place.cy})`;
}

interface Peek {
  box: [number, number, number, number];
  url: string;
}

export function PointSurface() {
  const { of, only, kind, set } = usePointing();
  // the slider is being moved: the tint shows what it takes, the glitter is laid when it lets go
  const [moving, setMoving] = useState(false);
  const { zoom, panX, panY } = useShownView();
  const project = useStore((s) => (of ? s.project : null)); // (put away it asks nothing of the card: a drag never draws it)
  const [peek, setPeek] = useState<Peek | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<[number, number] | null>(null);
  const timer = useRef(0);
  const turn = useRef(0);
  const place = of && project ? placeOf(project, of) : null;
  const on = !!place;

  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      set({ of: null });
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [on, set]);
  // the flake program is made beside the page while the thing is looked for, or its first draw holds the page for up to 1 s
  useEffect(() => {
    if (on) engine.primeGlitter();
  }, [on]);
  useEffect(() => {
    setPeek(null);
    setNote(null);
    setMoving(false);
    window.clearTimeout(timer.current);
    turn.current++;
  }, [of]);
  // picking a tool or another photo's work ends it
  const tool = useStore((s) => s.ui.tool);
  useEffect(() => {
    if (tool !== 'select') set({ of: null });
  }, [tool, set]);

  if (!of || !place) return null;

  const mine = kind && kind.of === of && kind.list.length > 1 ? kind : null;
  const shownCount = mine ? chosenOf(mine).length : 0;
  const at = (e: ReactPointerEvent): [number, number] | null => {
    const r = e.currentTarget.getBoundingClientRect();
    const [x, y] = toPhoto(place, (e.clientX - r.left - panX) / zoom, (e.clientY - r.top - panY) / zoom);
    const p = place.part;
    return x >= p.x && y >= p.y && x <= p.x + p.w && y <= p.y + p.h ? [x, y] : null;
  };

  const hover = (e: ReactPointerEvent) => {
    const where = at(e);
    window.clearTimeout(timer.current);
    const mine = ++turn.current;
    if (!where || busy) return setPeek(null);
    timer.current = window.setTimeout(() => {
      void peekThing(of, where).then((found) => {
        if (mine === turn.current) setPeek(found);
      });
    }, 160);
  };

  const click = async (e: ReactPointerEvent) => {
    const where = at(e);
    if (!where || busy) return;
    const r = e.currentTarget.getBoundingClientRect();
    setBusy([e.clientX - r.left, e.clientY - r.top]);
    setPeek(null);
    window.clearTimeout(timer.current);
    turn.current++;
    setNote(only ? GLITTER_TEXT.point.lookingOne : GLITTER_TEXT.point.looking);
    const res = await pointAt(of, where, only);
    setBusy(null);
    const t = GLITTER_TEXT.point;
    setNote(res.did === 'added' ? (!res.all && !only ? t.onlyOne : t.added(res.count)) : res.did === 'removed' ? t.removed : res.did === 'nothing' ? t.nothing : res.did === 'noai' ? t.noai : res.did === 'failed' ? t.failed : null);
  };

  return (
    <>
      <svg
        className={`point-surface ${busy ? 'is-busy' : ''}`}
        data-testid="point-surface"
        onPointerDown={(e) => {
          if (e.button !== 0) return; // (the middle button still pans)
          e.stopPropagation();
          void click(e);
        }}
        onPointerMove={hover}
        onPointerLeave={() => {
          window.clearTimeout(timer.current);
          turn.current++;
          setPeek(null);
        }}
      >
        <g transform={`translate(${panX} ${panY}) scale(${zoom})`}>
          <g transform={fromPhoto(place)}>
            <rect className="point-photo" x={place.part.x} y={place.part.y} width={place.part.w} height={place.part.h} vectorEffect="non-scaling-stroke" />
            {moving && mine && chosenOf(mine).map((c) => <image key={c.url} href={c.url} x={c.mark.p!.x} y={c.mark.p!.y} width={c.mark.p!.w * c.mark.p!.s} height={c.mark.p!.h * c.mark.p!.s} preserveAspectRatio="none" />)}
            {peek && <image href={peek.url} x={peek.box[0]} y={peek.box[1]} width={peek.box[2] - peek.box[0]} height={peek.box[3] - peek.box[1]} preserveAspectRatio="none" />}
          </g>
        </g>
        {busy && <circle className="point-wait" cx={busy[0]} cy={busy[1]} r={14} />}
      </svg>
      <div className="point-bar" role="toolbar" aria-label={GLITTER_TEXT.point.button} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()}>
        <span className="point-note" role="status">
          {note ?? GLITTER_TEXT.point.title}
        </span>
        <ChoiceChips<'all' | 'one'>
          ariaLabel={GLITTER_TEXT.point.which}
          value={only ? 'one' : 'all'}
          columns={2}
          options={[
            { value: 'all', label: GLITTER_TEXT.point.all },
            { value: 'one', label: GLITTER_TEXT.point.one },
          ]}
          onChange={(v) => set({ only: v === 'one' })}
        />
        {mine && (
          <div className="point-many">
            <Slider
              label={GLITTER_TEXT.point.many}
              fx="count"
              value={mine.many}
              min={0}
              max={1}
              step={0.02}
              defaultValue={0.5}
              format={(v) => String(v === mine.many ? shownCount : countOf({ ...mine, many: v }))}
              hint={GLITTER_TEXT.point.manyHint}
              onChange={(many) => {
                setMoving(true);
                setPeek(null);
                setNote(null);
                set({ kind: { ...mine, many } });
              }}
              onCommit={() => void layKind().then(() => setMoving(false))}
            />
          </div>
        )}
        <Button size="sm" variant="primary" onClick={() => set({ of: null })}>
          {GLITTER_TEXT.point.done}
        </Button>
      </div>
    </>
  );
}
