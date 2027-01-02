/**
 * Right side: tabs for Layers (+ properties), Style, Render (render environment: lights, room,
 * mood, camera), Assets (pictures, AI), History. `?tab=<id>` opens a tab (read once on mount).
 * OWNER: panels/viewport agent.
 */
import { Activity, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { nextToWarm, registerSwap, swapDirection, type SwapClock } from '../kit/tabSwap';
import { engine } from '../../engine/Engine';
import { onItsWay } from '../../project/onItsWay';
import { useStore } from '../../state/store';
import { PaperSheet, Tabs } from '../kit';
import { useUiTheme } from '../theme/useUiTheme';
import { boardEdgeKind } from '../theme/themes';
import { LayersPanel } from './LayersPanel';
import { notLaidOut } from '../kit/sizeAtStart';
import { PaneActiveContext } from './paneActive';
import { PropertiesPanel, PropsPane } from './PropsPane';
import { warmPanel } from './panelPick';
import { noteSlotRef, toolSlotRef } from './panelSlots';
import { later, type Later } from '../../util/later';
import './panels.css';
import { outOfSight } from './outOfSight';

// (the panes that are closed at every start)
const StylePanel = later(() => import('./StylePanel').then((m) => m.StylePanel));
const ScenePanel = later(() => import('./scene/ScenePanel').then((m) => m.ScenePanel));
const AssetsPanel = later(() => import('../ai/AssetsPanel').then((m) => m.AssetsPanel));
const HistoryPanel = later(() => import('./HistoryPanel').then((m) => m.HistoryPanel));

type TabId = 'layers' | 'style' | 'scene' | 'assets' | 'history';
const TAB_IDS: TabId[] = ['layers', 'style', 'scene', 'assets', 'history'];
const isTab = (id: string | null): id is TabId => (TAB_IDS as (string | null)[]).includes(id);

const LATER: Partial<Record<TabId, Later>> = { style: StylePanel, scene: ScenePanel, assets: AssetsPanel, history: HistoryPanel };

const LIST_H_KEY = 'rp-list-h';

function loadListH(): number | null {
  try {
    const v = Number(localStorage.getItem(LIST_H_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

/**
 * Drag handle between the layer list and the properties: a fold line in the paper you can pull
 * up or down to give the list or the properties more room. Double-click resets.
 */
function Splitter(props: { listH: number | null; onChange: (h: number | null) => void; bodyRef: React.RefObject<HTMLDivElement | null> }) {
  const drag = useRef<{ y: number; h: number; max: number } | null>(null);
  return (
    <div
      className="rp-split"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Drag to resize the layer list"
      title="Drag to give the layer list more or less room (double-click resets)"
      onPointerDown={(e) => {
        const list = props.bodyRef.current?.querySelector('.lp-list') as HTMLElement | null;
        const body = props.bodyRef.current;
        if (!list || !body) return;
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        // no taller than the rows need (no dead zone), and leave room for the first properties section
        const max = Math.max(120, Math.min(list.scrollHeight + 2, body.clientHeight - 230));
        drag.current = { y: e.clientY, h: list.getBoundingClientRect().height, max };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        props.onChange(Math.round(Math.max(64, Math.min(d.max, d.h + e.clientY - d.y))));
      }}
      onPointerUp={(e) => {
        if (!drag.current) return;
        drag.current = null;
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
        try {
          if (props.listH) localStorage.setItem(LIST_H_KEY, String(props.listH));
        } catch {
          /* ignore */
        }
      }}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        const list = props.bodyRef.current?.querySelector('.lp-list') as HTMLElement | null;
        const body = props.bodyRef.current;
        if (!list || !body) return;
        e.preventDefault();
        const max = Math.max(120, Math.min(list.scrollHeight + 2, body.clientHeight - 230));
        const h = Math.round(Math.max(64, Math.min(max, list.getBoundingClientRect().height + (e.key === 'ArrowUp' ? -24 : 24))));
        props.onChange(h);
        try {
          localStorage.setItem(LIST_H_KEY, String(h));
        } catch {
          /* ignore */
        }
      }}
      onDoubleClick={() => {
        props.onChange(null);
        try {
          localStorage.removeItem(LIST_H_KEY);
        } catch {
          /* ignore */
        }
      }}
    >
      <span className="rp-split-grip" aria-hidden />
    </div>
  );
}

/** The closed panes are made in idle time once the card has been drawn; without a picture (no graphics) after this long. */
const WARM_AT_LAST_MS = 30_000;
/** So long they wait for what is still missing once the pieces are drawn: 1 s at most starts, half a minute at the first of a new version, and that is good quiet time to make them in. */
const WARM_AFTER_PIECES_MS = 3000;

/** (one and the same function at every drawing, or React would begin anew each time) */
const watchSight = (panel: HTMLDivElement | null): (() => void) | undefined => (panel ? outOfSight(panel) : undefined);

export function RightPanel() {
  const theme = useUiTheme();
  const asked = useStore((s) => s.ui.rightTab);
  const tab: TabId = isTab(asked) ? asked : 'layers'; // (a tab that is no longer there)
  const setUi = useStore((s) => s.setUi);
  const [listH, setListH] = useState<number | null>(loadListH);
  const body = useRef<HTMLDivElement>(null);
  // UI-23/30: motion only after a user switch, snapping when switches come < 90 ms apart; UI-28: keep each pane's scroll
  const clock = useRef<SwapClock>({ last: null });
  const motion = useRef<'on' | 'off'>('off');
  const scrolls = useRef<Partial<Record<TabId, number>>>({});
  const dir = useRef<'fwd' | 'back'>('fwd');
  // UI-27: panes mount on first visit and then stay mounted (hidden by <Activity>: state kept, effects and
  // listeners paused, display none); idle time mounts the rest one at a time so a first visit is warm too
  const [mounted, setMounted] = useState<ReadonlySet<TabId>>(() => new Set<TabId>([tab]));
  // the pane being warmed right now: shown (laid out, so its paper sheets measure their real size) and hidden again in the same task, no paint between
  const [warming, setWarming] = useState<TabId | null>(null);
  const mountedRef = useRef(mounted);
  mountedRef.current = mounted;
  useEffect(() => {
    setMounted((m) => (m.has(tab) ? m : new Set(m).add(tab)));
  }, [tab]);
  useEffect(() => {
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
      cancelIdleCallback?: (h: number) => void;
    };
    let h = 0;
    let late = 0;
    let down = false;
    const onDown = () => (down = true);
    const onUp = () => (down = false);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onUp, true);
    const schedule = () => {
      h = w.requestIdleCallback ? w.requestIdleCallback(run, { timeout: 2000 }) : window.setTimeout(run, 200);
    };
    const run = () => {
      // a drag in progress: try again later instead of competing with it
      if (down) return schedule();
      // (nor with a card that somebody waits for)
      if (onItsWay()) return void (late = window.setTimeout(schedule, 50));
      // (a piece is clicked sooner than another pane is opened. Its panel's program first: it is put together in one go here)
      if (!PropertiesPanel.there()) return void PropertiesPanel.load().then(schedule, () => {});
      if (warmPanel()) return schedule();
      const n = nextToWarm(TAB_IDS, mountedRef.current);
      if (!n) return;
      // (its program first: it is put together in one go here)
      const part = LATER[n];
      if (part && !part.there()) return void part.load().then(schedule, () => {});
      // A pane first mounted hidden (display: none) measures every PaperSheet as 0 x 0, so its first reveal re-measured and
      // re-drew each sheet one after the other (a forced layout per sheet: ~340 ms on Render). Mounting it visible for one
      // synchronous commit lets the sheets measure for real, and hiding it at once keeps that work out of the first reveal.
      flushSync(() => {
        setMounted((m) => new Set(m).add(n));
        setWarming(n);
      });
      flushSync(() => setWarming(null));
      schedule();
    };
    // not before the whole card is seen: the panes with a layout each took 0.3 s of the first second (a pane opened before that is made at the click)
    let begun = false;
    const begin = () => {
      if (begun) return;
      begun = true;
      stopListening();
      window.clearTimeout(first);
      window.clearTimeout(rest);
      schedule();
    };
    let rest = 0;
    const stopListening = engine.onFrame(() => {
      const s = engine.getStatus();
      if (s.warming || s.building) return;
      // (a few pieces wait for the next frame, or a drawing program is still on its way: glitter paper came 0.5 s later when the panes went first)
      if (s.finishing) rest ||= window.setTimeout(begin, WARM_AFTER_PIECES_MS);
      else begin();
    });
    const first = window.setTimeout(begin, WARM_AT_LAST_MS);
    return () => {
      begun = true;
      stopListening();
      window.clearTimeout(first);
      window.clearTimeout(rest);
      window.clearTimeout(late);
      if (w.cancelIdleCallback && w.requestIdleCallback) w.cancelIdleCallback(h);
      else window.clearTimeout(h);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onUp, true);
    };
  }, []);
  const pane = (id: TabId, node: React.ReactNode) =>
    mounted.has(id) || id === tab ? (
      <Activity mode={id === tab || id === warming ? 'visible' : 'hidden'} key={id}>
        <PaneActiveContext.Provider value={id === tab}>{node}</PaneActiveContext.Provider>
      </Activity>
    ) : null;
  const changeTab = (id: TabId) => {
    if (id === tab) return;
    scrolls.current[tab] = body.current?.scrollTop ?? 0;
    motion.current = registerSwap(clock.current, performance.now()) ? 'on' : 'off';
    dir.current = swapDirection(TAB_IDS, tab, id);
    setUi({ rightTab: id });
  };
  useLayoutEffect(() => {
    const to = scrolls.current[tab] ?? 0;
    if (body.current && (to || !notLaidOut())) body.current.scrollTop = to; // (to put it where it is makes the browser lay out the page all the same)
  }, [tab]);
  // dev / link parameter ?tab=scene (also accepts 'render'), read once
  useEffect(() => {
    try {
      const t = new URLSearchParams(window.location.search).get('tab');
      const id = t === 'render' ? 'scene' : t;
      if (isTab(id)) setUi({ rightTab: id });
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="rightpanel rp" ref={watchSight}>
      {/* a board lying on the work surface (the work surface is a different level, UI-94) */}
      <PaperSheet seed="rightpanel-board" className="bar-sheet bar-sheet-r" color="var(--ui-board)" edges={['straight', 'straight', 'straight', boardEdgeKind(theme)]} amp={theme.edges.amp} />
      <div className="rp-tabs">
        <Tabs<TabId>
          ariaLabel="Panels"
          tabs={[
            { id: 'layers', label: 'Layers', icon: 'layers', title: 'Layers and the selected piece' },
            { id: 'style', label: 'Style', icon: 'palette', title: 'Project style and the card' },
            { id: 'scene', label: 'Light', icon: 'light', title: 'Light, camera and table: lamps, room, mood, the camera and what the card lies on' },
            { id: 'assets', label: 'Assets', icon: 'image', title: 'Pictures: import and AI' },
            { id: 'history', label: 'History', icon: 'undo', title: 'Every step you made: click one to go there' },
          ]}
          active={tab}
          onChange={changeTab}
        />
      </div>
      <div className="rp-tool" ref={toolSlotRef} />
      <div
        className="rp-body"
        data-tab={tab}
        data-motion={motion.current}
        data-dir={dir.current}
        ref={body}
        style={listH ? ({ ['--lp-list-h' as string]: `${listH}px` } as React.CSSProperties) : undefined}
      >
        {pane(
          'layers',
          <>
            {/* the layer list stays put; only the properties below it scroll */}
            <div className="rp-layers">
              <LayersPanel />
            </div>
            <Splitter listH={listH} onChange={setListH} bodyRef={body} />
            <div className="rp-props">
              <PropsPane />
            </div>
          </>,
        )}
        {pane('style', <StylePanel />)}
        {pane('scene', <ScenePanel />)}
        {pane('assets', <AssetsPanel />)}
        {pane('history', <HistoryPanel />)}
      </div>
      <div className="rp-note" ref={noteSlotRef} />
    </div>
  );
}
