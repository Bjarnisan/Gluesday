/** Right side: tabs for Layers (+ properties), Style, Assets (AI), References. OWNER: panels/viewport agent. */
import { useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { Tabs } from '../kit';
import { AssetsPanel } from '../ai/AssetsPanel';
import { ReferencesPanel } from '../references/ReferencesPanel';
import { LayersPanel } from './LayersPanel';
import { PropertiesPanel } from './PropertiesPanel';
import { StylePanel } from './StylePanel';
import './panels.css';

type TabId = 'layers' | 'style' | 'assets' | 'references';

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

export function RightPanel() {
  const tab = (useStore((s) => s.ui.rightTab) || 'layers') as TabId;
  const setUi = useStore((s) => s.setUi);
  const [listH, setListH] = useState<number | null>(loadListH);
  const body = useRef<HTMLDivElement>(null);
  return (
    <div className="rightpanel rp">
      <div className="rp-tabs">
        <Tabs<TabId>
          tabs={[
            { id: 'layers', label: 'Layers', icon: 'layers' },
            { id: 'style', label: 'Style', icon: 'palette' },
            { id: 'assets', label: 'Assets', icon: 'image' },
            { id: 'references', label: 'References', icon: 'book' },
          ]}
          active={tab}
          onChange={(id) => setUi({ rightTab: id })}
        />
      </div>
      <div
        className="rp-body"
        data-tab={tab}
        ref={body}
        style={listH ? ({ ['--lp-list-h' as string]: `${listH}px` } as React.CSSProperties) : undefined}
      >
        {tab === 'layers' && (
          <>
            {/* the layer list stays put; only the properties below it scroll */}
            <div className="rp-layers">
              <LayersPanel />
            </div>
            <Splitter listH={listH} onChange={setListH} bodyRef={body} />
            <div className="rp-props">
              <PropertiesPanel />
            </div>
          </>
        )}
        {tab === 'style' && <StylePanel />}
        {tab === 'assets' && <AssetsPanel />}
        {tab === 'references' && <ReferencesPanel />}
      </div>
    </div>
  );
}
